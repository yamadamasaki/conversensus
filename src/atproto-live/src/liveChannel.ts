/**
 * PDS の firehose に繋ぎ、「ここに新しい書き込みがあった」という合図を配る (#252、#310 で切り出した)
 *
 * ## 合図だけを配る
 *
 * 流れは**合図**としてだけ使い、中身は使う側の取得の経路 (listRecords など、何度読み直しても同じ結果に
 * なるもの) で取る。正しさの経路は 1 本のままで、合図が抜けても壊れない — 間隔を延ばしたポーリングが
 * 拾う (`liveSync.ts`)。cursor も gap の処理も要らない。
 *
 * 合図の**鍵** (`K`) は使う側が決める。書き込みの場所 (DID・collection・rkey) から鍵を作る関数
 * (`keysOf`) を外から渡す。conversensus では、op-log と判断ログの collection の書き込みを、
 * rkey の中の File の id にする。
 *
 * ## 細いネットワークで無駄に受けない
 *
 * PDS の firehose には、その PDS の全員の書き込みが record の中身ごと流れる (絞り込みはこちらでしか
 * できない)。**繋いでよくないとき (`isActive`: 画面が背後・オフラインなど) は切る**。繋ぎ直しは
 * 間隔を延ばしながら試す。
 *
 * ## 繋ぐ先は PDS ごと
 *
 * 連合では、合図を受けたい repo がいる PDS それぞれに繋ぐ (`pdsUrls`)。繋ぐ先は後から替えられる
 * (`setPdsUrls`、#342)。参加者が分かるたびに増える。
 *
 * ## 流れの太い PDS は落とす (#342 Q3)
 *
 * 大きな PDS (bsky.social の PDS など) の流れは、合図にならない書き込みでほとんど占められる。
 * 参加者が 1 人でもそこにいれば、File を開いた全員がその流れ全体を受けることになる。
 * PDS の大小を見分ける API は無いので、**合図にならなかったフレームを短い窓ごとに数え**、上限を超えたら
 * その PDS を切って「太い」と覚える (`HeavyPdsMemory`、期限付き)。数えるのは捨てた量であって、
 * 書き込みの量ではない — 共同作業が活発な小さな PDS を落とさないため。
 * 落とした PDS の参加者の書き込みは、受ける側のポーリング (`liveSync.ts`) が拾う。
 *
 * **窓は短くする** (#470)。bsky.social の PDS の流れは 10 フレーム/秒ほどで、1 分に 300 の上限では
 * 判定に 30 秒かかり、その間ずっと他人の record を受けていた。判定が終わるまで、その PDS の参加者の
 * 書き込みは合図にも定期同期にも乗らない (繋がっている扱いだから) ので、30 秒がそのまま遅れになった
 *
 * ## 合図は出どころを持つ (#470)
 *
 * 書き込みの合図は**書いた repo** (`repo`) を、`null` の合図は**どの PDS の繋がりが変わったか** (`pds`)
 * を持つ。受ける側は、合図の出どころの repo だけを読み直せる — File の全参加者と自分の repo を毎回
 * 頭から読むと、大きな File では 1 回に数十ページになる。
 */

import {
  decodeFirehoseFrame,
  type FirehoseCommit,
  firehoseUrlOf,
} from './firehose';

/** 繋ぎ直しの間隔の最初と上限。切れるたびに倍にし、繋がったら最初に戻す */
export const RECONNECT_MIN_MS = 1_000;
export const RECONNECT_MAX_MS = 60_000;
/**
 * 窓 (`WASTE_WINDOW_MS`) あたりに捨ててよいフレームの数。超えたらその PDS は太いとみなして切る。
 * 数十人の PDS で合図にならない書き込み (profile の更新など) は 1 分に数件である。
 * bsky.social の PDS (10 フレーム/秒ほど、2026-12-10 に測った) は 5 秒ほどで超える (#470)
 *
 * **50 から 20 に下げた** (#475)。bsky の PDS のホスト 1 つ (`*.host.bsky.network`) を 2026-12-13 に
 * 測ると 10 秒あたり 55〜86 フレームで、50 はすれすれだった。空いている時間帯に下回ると切られずに
 * 繋がったままになり、`isConnected` が true になってポーリングが延びる (5 分)。その間に合図を 1 つ
 * 取りこぼすと 5 分届かない。20 なら、小さな PDS (1 分に数件) との間にも、bsky の PDS との間にも幅がある
 */
export const WASTED_FRAMES_PER_WINDOW = 20;
/** 捨てたフレームを数える窓 */
export const WASTE_WINDOW_MS = 10_000;
/** 太いと覚えておく期間。過ぎたら繋いで測り直す */
export const HEAVY_PDS_TTL_MS = 60 * 60_000;

/** 太いと分かった PDS の控え。流れを作り直しても (File を開き直しても) 測り直さないよう、外に置く */
export type HeavyPdsMemory = {
  isHeavy(url: string): boolean;
  mark(url: string): void;
};

/** 期限付きの控えを作る */
export function createHeavyPdsMemory({
  now = Date.now,
  ttlMs = HEAVY_PDS_TTL_MS,
}: {
  now?: () => number;
  ttlMs?: number;
} = {}): HeavyPdsMemory {
  const markedAt = new Map<string, number>();
  return {
    isHeavy: (url) => {
      const at = markedAt.get(url);
      if (at === undefined) return false;
      if (now() - at < ttlMs) return true;
      markedAt.delete(url);
      return false;
    },
    mark: (url) => {
      markedAt.set(url, now());
    },
  };
}

/** 既定の控え。プロセス (タブ) に 1 つ */
const sharedHeavyPds = createHeavyPdsMemory();

/**
 * 合図。`key` に書き込みがあった。**`null` は「取りこぼしたかもしれない」** — 繋がった・切れたときに
 * 出す。繋がるまでの間の書き込みは流れに載らないので、受けた側は 1 度取りに行く
 *
 * - `repo`: 書き込みの合図なら、書いた repo の DID
 * - `pds`: `null` の合図なら、繋がりの変わった PDS の URL (`setPdsUrls` に渡されたもの)
 *
 * どちらも省かれうる (出どころの分からない合図)。そのときは全部を取りに行く
 */
export type LiveHint<K> = { key: K | null; repo?: string; pds?: string };

/** 受ける側 (`startLiveSync` など) が見る口 */
export interface LiveSignal<K> {
  /**
   * 繋ぐべき PDS の**すべて**に繋がっているか。繋がっている間はポーリングの間隔を延ばす。
   * 1 つでも繋がっていなければ (太くて落とした PDS を含む) false — その PDS の参加者の書き込みは
   * ポーリングでしか拾えないので、間隔を延ばしてはいけない (#470)
   */
  isConnected(): boolean;
  /** その PDS に繋がっているか (合図が来るか)。受ける側が、ポーリングで読む repo を絞るのに使う */
  covers(pdsUrl: string): boolean;
  onHint(listener: (hint: LiveHint<K>) => void): () => void;
}

/** 接続の知らせ。エラーは閉じたことと同じに扱う (WebSocket はエラーの後に必ず閉じる) */
export type SocketHandlers = {
  onOpen: () => void;
  onMessage: (data: ArrayBuffer) => void;
  onClose: () => void;
};

/** 使う WebSocket の口だけ。テストで差し替える */
export type SocketLike = { close(): void };

export type LiveChannelDeps<K> = {
  /** 繋ぐ PDS の URL (http/https) */
  pdsUrls: readonly string[];
  /** commit 1 つから合図の鍵を作る。合図にしない書き込みは何も返さない。同じ鍵が並んでもよい */
  keysOf: (commit: FirehoseCommit) => Iterable<K>;
  createSocket: (url: string, handlers: SocketHandlers) => SocketLike;
  /** 繋いでよいか */
  isActive: () => boolean;
  /** `isActive` の答えが変わりうるときに呼ばれる口を張る。外す関数を返す */
  watchActivity: (onChange: () => void) => () => void;
  /** 繋ぎ直しの間隔の最初と上限 (テストが縮める)。既定 `RECONNECT_MIN_MS` / `RECONNECT_MAX_MS` */
  reconnectMinMs?: number;
  reconnectMaxMs?: number;
  /** 窓あたりに捨ててよいフレームの数。既定 `WASTED_FRAMES_PER_WINDOW` */
  wastedFramesPerWindow?: number;
  /** 太い PDS の控え。既定はタブに 1 つの控え */
  heavyPds?: HeavyPdsMemory;
  now?: () => number;
};

/** PDS 1 つぶんの接続 */
type Link = {
  /** firehose の URL */
  url: string;
  /** PDS の URL (渡されたまま)。`null` の合図に載せる */
  pdsUrl: string;
  socket: SocketLike | null;
  open: boolean;
  backoffMs: number;
  retry: ReturnType<typeof setTimeout> | undefined;
  /** 今の窓の始まりと、その間に捨てたフレームの数 */
  windowStart: number;
  wasted: number;
};

export class LiveChannel<K> implements LiveSignal<K> {
  private readonly deps: LiveChannelDeps<K>;
  /** firehose の URL → 接続 */
  private readonly links = new Map<string, Link>();
  private readonly listeners = new Set<(hint: LiveHint<K>) => void>();
  private stopped = true;

  constructor(deps: LiveChannelDeps<K>) {
    this.deps = deps;
    this.addLinks(deps.pdsUrls);
  }

  private minBackoff(): number {
    return this.deps.reconnectMinMs ?? RECONNECT_MIN_MS;
  }

  private now(): number {
    return (this.deps.now ?? Date.now)();
  }

  private heavyPds(): HeavyPdsMemory {
    return this.deps.heavyPds ?? sharedHeavyPds;
  }

  private addLinks(pdsUrls: readonly string[]): void {
    for (const pdsUrl of pdsUrls) {
      const url = firehoseUrlOf(pdsUrl);
      if (this.links.has(url)) continue;
      this.links.set(url, {
        url,
        pdsUrl,
        socket: null,
        open: false,
        backoffMs: this.minBackoff(),
        retry: undefined,
        windowStart: this.now(),
        wasted: 0,
      });
    }
  }

  /**
   * 繋ぐ先を替える (#342)。既に繋いでいる PDS はそのまま (繋ぎ直さない)、無くなった PDS は切り、
   * 増えた PDS には繋ぐ
   */
  setPdsUrls(pdsUrls: readonly string[]): void {
    const wanted = new Set(pdsUrls.map(firehoseUrlOf));
    for (const [url, link] of this.links) {
      if (wanted.has(url)) continue;
      this.disconnect(link);
      this.links.delete(url);
    }
    this.addLinks(pdsUrls);
    this.follow();
  }

  isConnected(): boolean {
    const links = [...this.links.values()];
    return links.length > 0 && links.every((link) => link.open);
  }

  covers(pdsUrl: string): boolean {
    return this.links.get(firehoseUrlOf(pdsUrl))?.open ?? false;
  }

  onHint(listener: (hint: LiveHint<K>) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /** 繋ぎ始める。止める関数を返す */
  start(): () => void {
    this.stopped = false;
    const unwatch = this.deps.watchActivity(() => this.follow());
    this.follow();
    return () => {
      this.stopped = true;
      unwatch();
      for (const link of this.links.values()) this.disconnect(link);
    };
  }

  /** 繋いでよいかに合わせて、繋ぐか切る */
  private follow(): void {
    const active = !this.stopped && this.deps.isActive();
    for (const link of this.links.values()) {
      const wanted = active && !this.heavyPds().isHeavy(link.url);
      if (wanted && link.socket === null && link.retry === undefined)
        this.connect(link);
      if (!wanted) this.disconnect(link);
    }
  }

  private connect(link: Link): void {
    const socket = this.deps.createSocket(link.url, {
      onOpen: () => {
        link.open = true;
        link.backoffMs = this.minBackoff();
        link.windowStart = this.now();
        link.wasted = 0;
        this.emit({ key: null, pds: link.pdsUrl });
      },
      onMessage: (data) => this.receive(link, data),
      onClose: () => {
        if (link.socket !== socket) return; // 自分で切った後の知らせ
        const wasOpen = link.open;
        link.socket = null;
        link.open = false;
        // 繋がっていた間の間隔の延長をやめるため、受ける側に知らせる
        if (wasOpen) this.emit({ key: null, pds: link.pdsUrl });
        this.scheduleRetry(link);
      },
    });
    link.socket = socket;
  }

  private scheduleRetry(link: Link): void {
    if (this.stopped || !this.deps.isActive()) return;
    link.retry = setTimeout(() => {
      link.retry = undefined;
      this.follow();
    }, link.backoffMs);
    link.backoffMs = Math.min(
      link.backoffMs * 2,
      this.deps.reconnectMaxMs ?? RECONNECT_MAX_MS,
    );
  }

  private disconnect(link: Link): void {
    clearTimeout(link.retry);
    link.retry = undefined;
    const { socket, open } = link;
    link.socket = null;
    link.open = false;
    socket?.close();
    if (open) this.emit({ key: null, pds: link.pdsUrl });
  }

  private receive(link: Link, data: ArrayBuffer): void {
    const commit = decodeFirehoseFrame(new Uint8Array(data));
    // 1 つの commit に同じ鍵の書き込みが並んでも、合図は 1 つ
    const keys = new Set(commit === null ? [] : this.deps.keysOf(commit));
    if (keys.size === 0) {
      this.countWaste(link);
      return;
    }
    for (const key of keys) this.emit({ key, repo: commit?.did });
  }

  /** 合図にならなかったフレームを数え、上限を超えたらその PDS を切って太いと覚える (冒頭) */
  private countWaste(link: Link): void {
    const now = this.now();
    if (now - link.windowStart >= WASTE_WINDOW_MS) {
      link.windowStart = now;
      link.wasted = 0;
    }
    link.wasted += 1;
    const limit = this.deps.wastedFramesPerWindow ?? WASTED_FRAMES_PER_WINDOW;
    if (link.wasted <= limit) return;
    this.heavyPds().mark(link.url);
    // 切れば「取りこぼしたかもしれない」を出す。受ける側は繋がっていない間の間隔に戻る
    this.disconnect(link);
  }

  private emit(hint: LiveHint<K>): void {
    for (const listener of this.listeners) listener(hint);
  }
}

/** 標準の `WebSocket` (ブラウザと bun にある) で繋ぐ口 */
export function createWebSocket(
  url: string,
  { onOpen, onMessage, onClose }: SocketHandlers,
): SocketLike {
  const socket = new WebSocket(url);
  socket.binaryType = 'arraybuffer';
  socket.onopen = onOpen;
  socket.onmessage = (event) => {
    if (event.data instanceof ArrayBuffer) onMessage(event.data);
  };
  socket.onclose = onClose;
  return socket;
}
