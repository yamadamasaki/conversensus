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
 */

import type { LiveSignal } from './liveChannel';

/** `run` に渡す、溜まった契機 */
export type SyncTarget<K> = {
  /** 合図を受けた鍵 (`everything` のときも入っていることがある) */
  keys: ReadonlySet<K>;
  /** 全部を取りに行く (始めたとき・ポーリング・`null` の合図) */
  everything: boolean;
  /** 始めたときかポーリング。使う側が「取りに行く先を見つけ直す」などに使う */
  periodic: boolean;
};

export type LiveSyncDeps<K> = {
  /** 流れの合図。無ければポーリングだけ */
  live: LiveSignal<K> | null;
  /** 取りに行く。冪等であること。失敗は投げてよい (`onError` に渡して続ける) */
  run: (target: SyncTarget<K>) => Promise<void>;
  /** 流れに繋がっていないときのポーリングの間隔 (ミリ秒) */
  pollIntervalMs: number;
  /** 流れに繋がっている間のポーリングの間隔 (ミリ秒) */
  livePollIntervalMs: number;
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
  let running: Promise<void> | null = null;
  const pending = {
    everything: true,
    periodic: true,
    keys: new Set<K>(),
  };
  const isActive = () => deps.isActive?.() ?? true;
  const report = (error: unknown) =>
    (deps.onError ?? ((e) => console.warn('[live-sync]', e)))(error);
  const hasPending = () =>
    pending.everything || pending.periodic || pending.keys.size > 0;

  /** 溜まった契機を取り出して空にする */
  const take = (): SyncTarget<K> => {
    const target = {
      keys: new Set(pending.keys),
      everything: pending.everything,
      periodic: pending.periodic,
    };
    pending.everything = false;
    pending.periodic = false;
    pending.keys.clear();
    return target;
  };

  /** 溜まった契機が無くなるまで 1 本で回す */
  const kick = (): Promise<void> => {
    running ??= (async () => {
      while (!stopped && isActive() && hasPending()) {
        await deps.run(take()).catch(report);
      }
    })().finally(() => {
      running = null;
    });
    return running;
  };

  const interval = () =>
    deps.live?.isConnected() ? deps.livePollIntervalMs : deps.pollIntervalMs;
  const schedule = () => {
    clearTimeout(timer);
    if (stopped) return;
    timer = setTimeout(() => {
      pending.everything = true;
      pending.periodic = true;
      void kick().then(schedule);
    }, interval());
  };

  const unsubscribeLive = deps.live?.onHint(({ key }) => {
    if (key === null) {
      pending.everything = true;
      schedule(); // 繋がり方が変わったので間隔を決め直す
    } else {
      if (!(deps.accepts?.(key) ?? true)) return;
      pending.keys.add(key);
    }
    void kick();
  });
  // 回してよくなったら (画面に戻った・回線が戻った)、すぐ全部を取りに行く — 次のポーリングを待つと、
  // 最大で間隔ぶん古いものを見せることになる。その間の合図は流れが切れていて来ていない
  const unwatch = deps.watchActivity?.(() => {
    if (!isActive()) return;
    pending.everything = true;
    void kick();
  });

  void kick().then(schedule);

  return {
    stop: () => {
      stopped = true;
      clearTimeout(timer);
      unsubscribeLive?.();
      unwatch?.();
    },
    idle: async () => {
      while (running) await running;
    },
  };
}
