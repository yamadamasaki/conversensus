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
 * 連合では、合図を受けたい repo がいる PDS それぞれに繋ぐ (`pdsUrls`)。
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
 * 合図。`key` に書き込みがあった。**`null` は「取りこぼしたかもしれない」** — 繋がった・切れたときに
 * 出す。繋がるまでの間の書き込みは流れに載らないので、受けた側は 1 度取りに行く
 */
export type LiveHint<K> = { key: K | null };

/** 受ける側 (`startLiveSync` など) が見る口 */
export interface LiveSignal<K> {
  /** どれかの PDS に繋がっているか。繋がっている間はポーリングの間隔を延ばす */
  isConnected(): boolean;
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
};

/** PDS 1 つぶんの接続 */
type Link = {
  url: string;
  socket: SocketLike | null;
  open: boolean;
  backoffMs: number;
  retry: ReturnType<typeof setTimeout> | undefined;
};

export class LiveChannel<K> implements LiveSignal<K> {
  private readonly deps: LiveChannelDeps<K>;
  private readonly links: Link[];
  private readonly listeners = new Set<(hint: LiveHint<K>) => void>();
  private stopped = true;

  constructor(deps: LiveChannelDeps<K>) {
    this.deps = deps;
    this.links = deps.pdsUrls.map((pdsUrl) => ({
      url: firehoseUrlOf(pdsUrl),
      socket: null,
      open: false,
      backoffMs: this.minBackoff(),
      retry: undefined,
    }));
  }

  private minBackoff(): number {
    return this.deps.reconnectMinMs ?? RECONNECT_MIN_MS;
  }

  isConnected(): boolean {
    return this.links.some((link) => link.open);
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
      for (const link of this.links) this.disconnect(link);
    };
  }

  /** 繋いでよいかに合わせて、繋ぐか切る */
  private follow(): void {
    const active = !this.stopped && this.deps.isActive();
    for (const link of this.links) {
      if (active && link.socket === null && link.retry === undefined)
        this.connect(link);
      if (!active) this.disconnect(link);
    }
  }

  private connect(link: Link): void {
    const socket = this.deps.createSocket(link.url, {
      onOpen: () => {
        link.open = true;
        link.backoffMs = this.minBackoff();
        this.emit({ key: null });
      },
      onMessage: (data) => this.receive(data),
      onClose: () => {
        if (link.socket !== socket) return; // 自分で切った後の知らせ
        const wasOpen = link.open;
        link.socket = null;
        link.open = false;
        // 繋がっていた間の間隔の延長をやめるため、受ける側に知らせる
        if (wasOpen) this.emit({ key: null });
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
    if (open) this.emit({ key: null });
  }

  private receive(data: ArrayBuffer): void {
    const commit = decodeFirehoseFrame(new Uint8Array(data));
    if (commit === null) return;
    // 1 つの commit に同じ鍵の書き込みが並んでも、合図は 1 つ
    for (const key of new Set(this.deps.keysOf(commit))) this.emit({ key });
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
