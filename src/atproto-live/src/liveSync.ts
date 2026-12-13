/**
 * 合図で取りに行く scheduler (#310)
 *
 * 流れ (`LiveSignal`) の合図と、遅いポーリングを契機に、使う側の取得の関数 (`run`) を回す。
 * 正しさは `run` が冪等であることに置く (何度回しても同じ結果になる)。ここが持つのは**契機だけ**:
 *
 * 1. **始めたとき**と**ポーリング**: 全部を取りに行く (`everything`・`periodic`)
 * 2. **鍵の合図**: その鍵を取りに行く。`null` の合図 (繋がった・切れた — 取りこぼしたかもしれない) は全部
 * 3. **回してよくなったとき** (`watchActivity`): 全部を取りに行く
 *
 * ## 1 本ずつ回し、溜まった契機はまとめる
 *
 * `run` は同時に 1 つしか走らない。走っている間に来た契機は溜めて、**終わった後にもう 1 回だけ**回す。
 * 走っている回に相乗りすると、それが読み終えた後に書かれた分を取りこぼす。契機が続けて来ても、
 * 後に回すのは 1 回で、溜まった鍵をまとめて渡す。
 *
 * ## ポーリング
 *
 * 「前回の完了から N ミリ秒」で回す (`setInterval` にすると遅い PDS で要求が積み上がる)。流れに
 * 繋がっている間は間隔を延ばす — 合図が来るので、ポーリングは合図が抜けたときの保険でよい。
 * 繋がり方が変わると `null` の合図が来るので、そこで次の回を決め直す。
 *
 * 回してよくないとき (`isActive`: 画面が背後・オフラインなど) は回さずに溜めておく。タイマーは回し続け、
 * 回してよくなったら溜まった分を回す。
 *
 * ## 契機の出どころを渡す (#470)
 *
 * 使う側が読む先を絞れるよう、合図の出どころを `run` に渡す: 書き込みの合図の repo (`repos`)、`null` の
 * 合図の PDS (`pdss`)。**出どころの分からない契機** (始めたとき・回してよくなったとき・出どころを持たない
 * 合図) は `full` で、使う側は全部を読む。ポーリングは `full` ではない — 何を読むかは使う側が決める
 * (合図の来ない repo だけを読む、など)。
 *
 * ## やり直し (#475)
 *
 * 合図は 1 度しか来ない。それで回した `run` が読み損ねると、次の契機 (流れに繋がっている間は延ばした
 * ポーリング = 5 分) まで読み直されない。そこで**読み損ねた分を短い間隔でやり直す**:
 *
 * - `run` が投げた: その回の契機をまるごとやり直す
 * - `run` が `{ incomplete }` を返した: 読めなかった repo (`incomplete.repos`) だけをやり直す。空でもよい
 *   (読む repo は無いが、送り残しなど、使う側にもう 1 度回してほしい)。やり直しの回は `retry` が立つ
 *
 * やり直しは溜まった契機と**別に**持ち、間隔が来たら溜まった契機に混ぜる (すぐ混ぜると読み損ね続ける
 * repo を休みなく叩く)。間隔は `retryMinMs` から倍にし、`pollIntervalMs` で頭打ち。読み損ねの無い回で
 * 最初に戻す。
 *
 * ## `null` の合図はポーリングを先へ延ばさない (#475)
 *
 * `null` の合図で間隔を決め直すのは、**縮めるため** (繋がっていた間の長い間隔をやめる)。そのたびに
 * 張り直すと、繋がりが間隔より短い周期で切れては繋がる間、ポーリングが 1 度も来ない。
 */

import type { LiveSignal } from './liveChannel';

/** `run` に渡す、溜まった契機 */
export type SyncTarget<K> = {
  /** 合図を受けた鍵 (`everything` のときも入っていることがある) */
  keys: ReadonlySet<K>;
  /** 全部の鍵を取りに行く (始めたとき・ポーリング・`null` の合図・回してよくなったとき) */
  everything: boolean;
  /** 始めたときかポーリング。使う側が「取りに行く先を見つけ直す」などに使う */
  periodic: boolean;
  /**
   * 出どころの分からない契機を含む: 始めたとき・回してよくなったとき・出どころを持たない合図。
   * 使う側はすべての repo を読む
   */
  full: boolean;
  /** 書き込みの合図を出した repo (受けた鍵のもの) */
  repos: ReadonlySet<string>;
  /** 繋がりの変わった PDS (`null` の合図の出どころ)。その PDS の repo は取りこぼしたかもしれない */
  pdss: ReadonlySet<string>;
  /** 前の回の読み損ねのやり直しを含む (#475)。読み損ねた repo は `repos` に入っている */
  retry: boolean;
};

/**
 * `run` の結果。読み損ねがあれば `incomplete` を返す (#475、冒頭の「やり直し」)。
 * `repos` は読めなかった repo。空なら repo は読まずにもう 1 度回してほしい
 */
// biome-ignore lint/suspicious/noConfusingVoidType: 何も返さない run (`async () => {}`) をそのまま受けるため
export type RunOutcome = void | { incomplete: { repos: Iterable<string> } };

/** やり直しの間隔の最初。`pollIntervalMs` まで倍にしていく */
export const RETRY_MIN_MS = 5_000;

export type LiveSyncDeps<K> = {
  /** 流れの合図。無ければポーリングだけ */
  live: LiveSignal<K> | null;
  /**
   * 取りに行く。冪等であること。失敗は投げてよい (`onError` に渡し、その回をやり直す)。
   * 読み損ねた repo があれば `{ incomplete }` で返す (#475)
   */
  run: (target: SyncTarget<K>) => Promise<RunOutcome>;
  /** 流れに繋がっていないときのポーリングの間隔 (ミリ秒) */
  pollIntervalMs: number;
  /** 流れに繋がっている間のポーリングの間隔 (ミリ秒) */
  livePollIntervalMs: number;
  /** やり直しの間隔の最初 (ミリ秒)。既定 `RETRY_MIN_MS` */
  retryMinMs?: number;
  /** この鍵の合図を受けるか。既定はすべて */
  accepts?: (key: K) => boolean;
  /** 回してよいか。既定はいつも */
  isActive?: () => boolean;
  /** `isActive` の答えが変わりうるときに呼ばれる口を張る。外す関数を返す */
  watchActivity?: (onChange: () => void) => () => void;
  onError?: (error: unknown) => void;
};

export type LiveSync = {
  /** 止める。走っている `run` は止めない */
  stop: () => void;
  /** 今溜まっている契機を回し終えるのを待つ */
  idle: () => Promise<void>;
};

/** 回し始める。始めたときの 1 回 (全部) を溜めてすぐ回す */
export function startLiveSync<K>(deps: LiveSyncDeps<K>): LiveSync {
  let stopped = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  /** 次のポーリングの時刻 (`timer` があるとき) */
  let dueAt = 0;
  let running: Promise<void> | null = null;
  const pending = {
    everything: true,
    periodic: true,
    full: true,
    retry: false,
    keys: new Set<K>(),
    repos: new Set<string>(),
    pdss: new Set<string>(),
  };
  /** やり直しを待つ契機 (冒頭の「やり直し」)。間隔が来たら `pending` に混ぜる */
  const retryMinMs = deps.retryMinMs ?? RETRY_MIN_MS;
  let retryDelay = retryMinMs;
  let retryTimer: ReturnType<typeof setTimeout> | undefined;
  const deferred = {
    everything: false,
    periodic: false,
    full: false,
    keys: new Set<K>(),
    repos: new Set<string>(),
    pdss: new Set<string>(),
  };
  const isActive = () => deps.isActive?.() ?? true;
  const report = (error: unknown) =>
    (deps.onError ?? ((e) => console.warn('[live-sync]', e)))(error);
  const hasPending = () =>
    pending.everything ||
    pending.periodic ||
    pending.full ||
    pending.retry ||
    pending.keys.size > 0;

  /** 溜まった契機を取り出して空にする */
  const take = (): SyncTarget<K> => {
    const target = {
      keys: new Set(pending.keys),
      everything: pending.everything,
      periodic: pending.periodic,
      full: pending.full,
      repos: new Set(pending.repos),
      pdss: new Set(pending.pdss),
      retry: pending.retry,
    };
    pending.everything = false;
    pending.periodic = false;
    pending.full = false;
    pending.retry = false;
    pending.keys.clear();
    pending.repos.clear();
    pending.pdss.clear();
    return target;
  };

  /** 読み損ねた契機を、やり直しに回す。`whole` はその回の契機をまるごと */
  const defer = (
    target: SyncTarget<K>,
    whole: boolean,
    repos: Iterable<string>,
  ) => {
    for (const key of target.keys) deferred.keys.add(key);
    for (const repo of repos) deferred.repos.add(repo);
    if (whole) {
      deferred.everything ||= target.everything;
      deferred.periodic ||= target.periodic;
      deferred.full ||= target.full;
      for (const repo of target.repos) deferred.repos.add(repo);
      for (const pds of target.pdss) deferred.pdss.add(pds);
    }
    if (retryTimer !== undefined || stopped) return;
    retryTimer = setTimeout(() => {
      retryTimer = undefined;
      pending.retry = true;
      pending.everything ||= deferred.everything;
      pending.periodic ||= deferred.periodic;
      pending.full ||= deferred.full;
      for (const key of deferred.keys) pending.keys.add(key);
      for (const repo of deferred.repos) pending.repos.add(repo);
      for (const pds of deferred.pdss) pending.pdss.add(pds);
      deferred.everything = false;
      deferred.periodic = false;
      deferred.full = false;
      deferred.keys.clear();
      deferred.repos.clear();
      deferred.pdss.clear();
      void kick();
    }, retryDelay);
    retryDelay = Math.min(
      retryDelay * 2,
      Math.max(deps.pollIntervalMs, retryMinMs),
    );
  };

  /** 1 回回す。読み損ねはやり直しに回す */
  const runOnce = async (target: SyncTarget<K>): Promise<void> => {
    let outcome: RunOutcome;
    try {
      outcome = await deps.run(target);
    } catch (error) {
      report(error);
      defer(target, true, []);
      return;
    }
    if (outcome) {
      defer(target, false, outcome.incomplete.repos);
      return;
    }
    // やり直しの回が読み終え、次のやり直しも待っていなければ、読み損ねは解けている。やり直しを含まない回の
    // 成功では戻さない — 読み損ねた repo を読んでいないので、解けたかは分からない
    if (target.retry && retryTimer === undefined) retryDelay = retryMinMs;
  };

  /**
   * 溜まった契機が無くなるまで 1 本で回す。読み損ねた契機は `pending` に戻さない (やり直しは別に持つ)
   * ので、続けて回しても読み損ね続ける repo を休みなく叩くことはない
   */
  const kick = (): Promise<void> => {
    running ??= (async () => {
      while (!stopped && isActive() && hasPending()) {
        await runOnce(take());
      }
    })().finally(() => {
      running = null;
    });
    return running;
  };

  const interval = () =>
    deps.live?.isConnected() ? deps.livePollIntervalMs : deps.pollIntervalMs;
  /**
   * 次のポーリングを張る。`earlierOnly` なら、今の予定より早いときだけ張り直す (`null` の合図、冒頭)
   */
  const schedule = ({ earlierOnly = false } = {}) => {
    if (stopped) return;
    const delay = interval();
    if (earlierOnly && timer !== undefined && dueAt <= Date.now() + delay)
      return;
    clearTimeout(timer);
    dueAt = Date.now() + delay;
    timer = setTimeout(() => {
      timer = undefined;
      pending.everything = true;
      pending.periodic = true;
      void kick().then(() => schedule());
    }, delay);
  };

  const unsubscribeLive = deps.live?.onHint(({ key, repo, pds }) => {
    if (key === null) {
      pending.everything = true;
      if (pds === undefined) pending.full = true;
      else pending.pdss.add(pds);
      // 繋がり方が変わったので間隔を決め直す。縮めるだけ — 延ばすのは次の回の後 (冒頭)
      schedule({ earlierOnly: true });
    } else {
      if (!(deps.accepts?.(key) ?? true)) return;
      pending.keys.add(key);
      if (repo === undefined) pending.full = true;
      else pending.repos.add(repo);
    }
    void kick();
  });
  // 回してよくなったら (画面に戻った・回線が戻った)、すぐ全部を取りに行く — 次のポーリングを待つと、
  // 最大で間隔ぶん古いものを見せることになる。その間の合図は流れが切れていて来ていない
  const unwatch = deps.watchActivity?.(() => {
    if (!isActive()) return;
    pending.everything = true;
    pending.full = true;
    void kick();
  });

  void kick().then(() => schedule());

  return {
    stop: () => {
      stopped = true;
      clearTimeout(timer);
      clearTimeout(retryTimer);
      unsubscribeLive?.();
      unwatch?.();
    },
    idle: async () => {
      while (running) await running;
    },
  };
}
