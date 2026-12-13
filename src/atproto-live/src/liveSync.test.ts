import { afterEach, describe, expect, test } from 'bun:test';
import fc from 'fast-check';
import type { LiveHint, LiveSignal } from './liveChannel';
import {
  type LiveSync,
  type RunOutcome,
  type SyncTarget,
  startLiveSync,
} from './liveSync';

/** 長すぎて試験の間には来ないポーリング */
const NEVER = 60 * 60_000;

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** 手で合図を出す流れ */
function fakeLive(connected = true) {
  const listeners = new Set<(h: LiveHint<string>) => void>();
  const live: LiveSignal<string> & {
    connected: boolean;
    hint: (
      key: string | null,
      origin?: { repo?: string; pds?: string },
    ) => void;
  } = {
    connected,
    isConnected: () => live.connected,
    covers: () => live.connected,
    onHint: (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    hint: (key, origin = {}) => {
      for (const l of listeners) l({ key, ...origin });
    },
  };
  return live;
}

/** run に渡った契機を、鍵を並べ替えた形で残す */
type Seen = { keys: string[]; everything: boolean; periodic: boolean };
const seen = (t: SyncTarget<string>): Seen => ({
  keys: [...t.keys].sort(),
  everything: t.everything,
  periodic: t.periodic,
});

const syncs: LiveSync[] = [];
afterEach(() => {
  for (const s of syncs.splice(0)) s.stop();
});

function setup(
  options: {
    connected?: boolean;
    pollIntervalMs?: number;
    livePollIntervalMs?: number;
    accepts?: (key: string) => boolean;
    run?: (t: SyncTarget<string>) => Promise<RunOutcome>;
    active?: boolean;
    retryMinMs?: number;
  } = {},
) {
  const live = fakeLive(options.connected ?? true);
  const runs: Seen[] = [];
  /** run に渡った契機そのまま (出どころ・やり直しの印を見る試験用) */
  const targets: SyncTarget<string>[] = [];
  const errors: unknown[] = [];
  let active = options.active ?? true;
  let onActivity = () => {};
  const sync = startLiveSync<string>({
    live,
    run: async (t) => {
      runs.push(seen(t));
      targets.push(t);
      return options.run?.(t);
    },
    pollIntervalMs: options.pollIntervalMs ?? NEVER,
    livePollIntervalMs: options.livePollIntervalMs ?? NEVER,
    retryMinMs: options.retryMinMs ?? NEVER,
    accepts: options.accepts,
    isActive: () => active,
    watchActivity: (onChange) => {
      onActivity = onChange;
      return () => {};
    },
    onError: (e) => errors.push(e),
  });
  syncs.push(sync);
  return {
    live,
    runs,
    targets,
    errors,
    sync,
    setActive: (next: boolean) => {
      active = next;
      onActivity();
    },
  };
}

describe('startLiveSync (#310)', () => {
  test('始めると、全部を 1 回取りに行く (始めたときはポーリングと同じく periodic)', async () => {
    const { runs, sync } = setup();
    await sync.idle();
    expect(runs).toEqual([{ keys: [], everything: true, periodic: true }]);
  });

  test('鍵の合図は、その鍵だけを取りに行く', async () => {
    const { live, runs, sync } = setup();
    await sync.idle();
    runs.length = 0;
    live.hint('a');
    await sync.idle();
    expect(runs).toEqual([{ keys: ['a'], everything: false, periodic: false }]);
  });

  test('accepts が受けない鍵の合図では取りに行かない', async () => {
    const { live, runs, sync } = setup({ accepts: (k) => k === 'mine' });
    await sync.idle();
    runs.length = 0;
    live.hint('other');
    await sync.idle();
    expect(runs).toEqual([]);
    live.hint('mine');
    await sync.idle();
    expect(runs).toEqual([
      { keys: ['mine'], everything: false, periodic: false },
    ]);
  });

  test('null の合図 (取りこぼしたかもしれない) は全部を取りに行く。periodic ではない', async () => {
    const { live, runs, sync } = setup();
    await sync.idle();
    runs.length = 0;
    live.hint(null);
    await sync.idle();
    expect(runs).toEqual([{ keys: [], everything: true, periodic: false }]);
  });

  test('🔴 走っている間に来た合図は溜めて、終わった後にもう 1 回だけ、まとめて回す (相乗りしない)', async () => {
    let release = () => {};
    let first = true;
    const { live, runs, sync } = setup({
      run: async () => {
        if (!first) return;
        first = false;
        await new Promise<void>((r) => {
          release = r;
        });
      },
    });
    // 始めたときの回が止まっている間に、合図が 3 つ続けて来る
    live.hint('a');
    live.hint('b');
    live.hint('a');
    release();
    await sync.idle();
    expect(runs).toEqual([
      { keys: [], everything: true, periodic: true },
      { keys: ['a', 'b'], everything: false, periodic: false },
    ]);
  });

  test('ポーリングは全部を取りに行き (periodic)、繋がっていない間は元の間隔で回る', async () => {
    const { runs } = setup({ connected: false, pollIntervalMs: 5 });
    await wait(40);
    expect(runs.length).toBeGreaterThan(2);
    expect(runs.every((r) => r.everything && r.periodic)).toBe(true);
  });

  test('繋がっている間は延ばした間隔で回り、切れたら (null の合図で) 元の間隔に戻る', async () => {
    const { live, runs, sync } = setup({
      connected: true,
      pollIntervalMs: 5,
      livePollIntervalMs: NEVER,
    });
    await sync.idle();
    await wait(30);
    expect(runs).toHaveLength(1); // 延ばした間隔は来ない

    live.connected = false;
    live.hint(null); // 切れた知らせで次の回を決め直す
    await wait(40);
    expect(runs.length).toBeGreaterThan(3);
  });

  test('回してよくない間は回さず、よくなったらすぐ全部を取りに行く', async () => {
    const { live, runs, sync, setActive } = setup({ active: false });
    live.hint('a');
    await sync.idle();
    expect(runs).toEqual([]);

    setActive(true);
    await sync.idle();
    // 溜まっていた鍵も一緒に渡る
    expect(runs).toEqual([{ keys: ['a'], everything: true, periodic: true }]);

    runs.length = 0;
    setActive(false);
    setActive(true);
    await sync.idle();
    expect(runs).toEqual([{ keys: [], everything: true, periodic: false }]);
  });

  test('run が失敗しても onError に渡し、次の契機でまた回す', async () => {
    const { live, runs, errors, sync } = setup({
      run: async () => {
        throw new Error('PDS が落ちている');
      },
    });
    await sync.idle();
    live.hint('a');
    await sync.idle();
    expect(runs).toHaveLength(2);
    expect(errors).toHaveLength(2);
  });

  test('止めた後は合図でもポーリングでも回さない', async () => {
    const { live, runs, sync } = setup({ connected: false, pollIntervalMs: 5 });
    await sync.idle();
    sync.stop();
    const count = runs.length;
    live.hint('a');
    await wait(30);
    expect(runs).toHaveLength(count);
  });

  test('性質: どんな合図の並びでも、run は 1 本ずつで、合図を受けた鍵はすべて後の run に渡る', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.array(
          fc.record({
            key: fc.constantFrom<string | null>('a', 'b', 'c', null),
            // 合図の間に run の途中を挟むか (走っている間に来る合図を作る)
            yieldBefore: fc.boolean(),
          }),
          { maxLength: 12 },
        ),
        async (hints) => {
          let inFlight = 0;
          let maxInFlight = 0;
          const { live, runs, sync } = setup({
            run: async () => {
              inFlight++;
              maxInFlight = Math.max(maxInFlight, inFlight);
              await Promise.resolve();
              await Promise.resolve();
              inFlight--;
            },
          });
          await sync.idle();
          runs.length = 0;
          for (const { key, yieldBefore } of hints) {
            if (yieldBefore) await Promise.resolve();
            live.hint(key);
          }
          await sync.idle();
          sync.stop();
          expect(maxInFlight).toBe(1);
          for (const { key } of hints) {
            const covered = runs.some((r) =>
              key === null
                ? r.everything
                : r.everything || r.keys.includes(key),
            );
            expect(covered).toBe(true);
          }
        },
      ),
    );
  });
});

/** 契機の出どころ (#470) */
type Origin = { full: boolean; repos: string[]; pdss: string[] };
const originOf = (t: SyncTarget<string>): Origin => ({
  full: t.full,
  repos: [...t.repos].sort(),
  pdss: [...t.pdss].sort(),
});

describe('契機の出どころを渡す (#470)', () => {
  function originSetup(options: { active?: boolean } = {}) {
    const origins: Origin[] = [];
    const world = setup({
      ...options,
      run: async (t) => {
        origins.push(originOf(t));
      },
    });
    return { ...world, origins };
  }

  test('始めたときは出どころが分からない (full)', async () => {
    const { origins, sync } = originSetup();
    await sync.idle();
    expect(origins).toEqual([{ full: true, repos: [], pdss: [] }]);
  });

  test('書き込みの合図は書いた repo を、null の合図は繋がりの変わった PDS を渡す', async () => {
    const { live, origins, sync } = originSetup();
    await sync.idle();
    origins.length = 0;
    live.hint('a', { repo: 'did:plc:bob' });
    await sync.idle();
    live.hint(null, { pds: 'https://pds2.example' });
    await sync.idle();
    expect(origins).toEqual([
      { full: false, repos: ['did:plc:bob'], pdss: [] },
      { full: false, repos: [], pdss: ['https://pds2.example'] },
    ]);
  });

  test('出どころを持たない合図は full', async () => {
    const { live, origins, sync } = originSetup();
    await sync.idle();
    origins.length = 0;
    live.hint('a');
    await sync.idle();
    live.hint(null);
    await sync.idle();
    expect(origins).toEqual([
      { full: true, repos: [], pdss: [] },
      { full: true, repos: [], pdss: [] },
    ]);
  });

  test('ポーリングは full ではない (何を読むかは使う側が決める)', async () => {
    const origins: Origin[] = [];
    setup({
      connected: false,
      pollIntervalMs: 5,
      run: async (t) => {
        origins.push(originOf(t));
      },
    });
    await wait(30);
    expect(origins.length).toBeGreaterThan(2);
    expect(origins.slice(1).every((o) => !o.full)).toBe(true);
  });

  test('回してよくなったときは full (見ていない間の合図は来ていない)', async () => {
    const { origins, sync, setActive } = originSetup();
    await sync.idle();
    origins.length = 0;
    setActive(false);
    setActive(true);
    await sync.idle();
    expect(origins).toEqual([{ full: true, repos: [], pdss: [] }]);
  });

  test('溜まった出どころはまとめて渡し、渡した後は空にする', async () => {
    let release = () => {};
    let first = true;
    const origins: Origin[] = [];
    const { live, sync } = setup({
      run: async (t) => {
        origins.push(originOf(t));
        if (!first) return;
        first = false;
        await new Promise<void>((r) => {
          release = r;
        });
      },
    });
    live.hint('a', { repo: 'did:plc:bob' });
    live.hint('a', { repo: 'did:plc:carol' });
    live.hint(null, { pds: 'https://pds2.example' });
    release();
    await sync.idle();
    expect(origins).toEqual([
      { full: true, repos: [], pdss: [] },
      {
        full: false,
        repos: ['did:plc:bob', 'did:plc:carol'],
        pdss: ['https://pds2.example'],
      },
    ]);
  });
});

describe('やり直し (#475)', () => {
  test('run が投げたら、その回の契機をまるごと、間隔を置いてやり直す', async () => {
    let fail = true;
    const { live, targets, errors, sync } = setup({
      retryMinMs: 10,
      run: async () => {
        if (fail) throw new Error('PDS が落ちている');
      },
    });
    await sync.idle();
    targets.length = 0;
    live.hint('a', { repo: 'did:bob' });
    await sync.idle();
    fail = false;
    expect(targets).toHaveLength(1);
    await wait(40);
    await sync.idle();
    // 始めたときの回と合図の回の両方がやり直しに混ざる
    const retried = targets.slice(1);
    expect(retried.length).toBeGreaterThan(0);
    expect(retried[0]?.retry).toBe(true);
    expect(retried[0]?.full).toBe(true);
    expect([...(retried[0]?.repos ?? [])]).toContain('did:bob');
    expect(errors.length).toBeGreaterThanOrEqual(2);
  });

  test('読めなかった repo を返したら、その repo だけを間隔を置いてやり直す', async () => {
    let unread: string[] = ['did:bob'];
    const { targets, sync } = setup({
      retryMinMs: 10,
      run: async () => {
        const repos = unread;
        unread = [];
        return repos.length > 0 ? { incomplete: { repos } } : undefined;
      },
    });
    await sync.idle();
    expect(targets).toHaveLength(1); // すぐにはやり直さない
    await wait(40);
    await sync.idle();
    expect(targets).toHaveLength(2);
    const retried = targets[1];
    expect(retried?.retry).toBe(true);
    expect(retried?.full).toBe(false);
    expect(retried?.everything).toBe(false);
    expect([...(retried?.repos ?? [])]).toEqual(['did:bob']);
    // 読めたら、それ以上やり直さない
    await wait(40);
    expect(targets).toHaveLength(2);
  });

  test('読めない repo が空でも、もう 1 度回す (送り残しなど)', async () => {
    let first = true;
    const { targets, sync } = setup({
      retryMinMs: 10,
      run: async () => {
        if (!first) return;
        first = false;
        return { incomplete: { repos: [] } };
      },
    });
    await sync.idle();
    await wait(40);
    await sync.idle();
    expect(targets).toHaveLength(2);
    expect(targets[1]?.retry).toBe(true);
    expect(targets[1]?.repos.size).toBe(0);
  });

  test('読み損ね続けると、やり直しの間隔を延ばす (ポーリングの間隔で頭打ち)', async () => {
    const at: number[] = [];
    const start = Date.now();
    const { sync } = setup({
      retryMinMs: 10,
      pollIntervalMs: 40,
      connected: true, // ポーリングは延ばした間隔 (来ない) — やり直しだけを数える
      run: async () => {
        at.push(Date.now() - start);
        return { incomplete: { repos: ['did:bob'] } };
      },
    });
    await wait(150);
    sync.stop();
    // 10, 20, 40, 40... の間隔。休みなく叩かない
    expect(at.length).toBeGreaterThanOrEqual(4);
    expect(at.length).toBeLessThanOrEqual(6);
    const gaps = at.slice(1).map((t, i) => t - (at[i] ?? 0));
    expect(gaps[1] ?? 0).toBeGreaterThan(gaps[0] ?? 0);
  });

  test('やり直しを待つ間に走っていた別の回が成功しても、間隔を最初に戻さない', async () => {
    // やり直しの時刻が、合図の回 (やり直しを含まない) の最中に来る場面を作る。その回の成功で間隔を
    // 戻すと、読み損ね続ける repo を最初の間隔で叩き続ける
    const retryAt: number[] = [];
    let first = true;
    const { live, sync } = setup({
      retryMinMs: 10,
      pollIntervalMs: 1000,
      run: async (t) => {
        if (first) {
          first = false;
          return { incomplete: { repos: ['did:bob'] } }; // 10ms 後にやり直し、次は 20ms
        }
        if (t.retry) {
          retryAt.push(Date.now());
          return { incomplete: { repos: ['did:bob'] } };
        }
        await wait(30); // この間にやり直しの時刻が来る
      },
    });
    await sync.idle();
    live.hint('a', { repo: 'did:carol' });
    await wait(100);
    sync.stop();
    expect(retryAt.length).toBeGreaterThanOrEqual(2);
    // 1 回目のやり直しの後の間隔は 20ms (倍にしたまま)。戻していれば 10ms
    expect((retryAt[1] ?? 0) - (retryAt[0] ?? 0)).toBeGreaterThanOrEqual(17);
  });

  test('やり直しの回が読み終えたら、間隔を最初に戻す', async () => {
    const at: number[] = [];
    let calls = 0;
    const { live, sync } = setup({
      retryMinMs: 10,
      pollIntervalMs: 1000,
      run: async () => {
        calls += 1;
        at.push(Date.now());
        // 1: 失敗 (10ms 後、次は 20ms) / 2 (やり直し): 成功 → 戻す / 3 (合図): 失敗 → 10ms 後
        if (calls === 1 || calls === 3) return { incomplete: { repos: ['x'] } };
      },
    });
    await sync.idle();
    await wait(25);
    expect(calls).toBe(2);
    live.hint('a', { repo: 'did:carol' });
    await wait(60);
    sync.stop();
    expect(calls).toBe(4);
    // 戻していなければ 20ms
    expect((at[3] ?? 0) - (at[2] ?? 0)).toBeLessThan(17);
  });

  test('止めた後はやり直さない', async () => {
    const { targets, sync } = setup({
      retryMinMs: 10,
      run: async () => ({ incomplete: { repos: ['did:bob'] } }),
    });
    await sync.idle();
    sync.stop();
    await wait(40);
    expect(targets).toHaveLength(1);
  });

  test('読み損ねた後でも、走っている間に来た合図はすぐ回す', async () => {
    let release = () => {};
    let calls = 0;
    const { live, targets, sync } = setup({
      run: async () => {
        calls += 1;
        if (calls === 2) {
          await new Promise<void>((r) => {
            release = r;
          });
          return { incomplete: { repos: ['did:bob'] } };
        }
      },
    });
    await sync.idle();
    live.hint('a', { repo: 'did:bob' });
    await wait(0);
    live.hint('b', { repo: 'did:carol' });
    release();
    await sync.idle();
    expect(targets.map((t) => [...t.keys])).toEqual([[], ['a'], ['b']]);
  });
});

describe('null の合図はポーリングを先へ延ばさない (#475)', () => {
  test('繋がりが間隔より短い周期で切れては繋がっても、ポーリングは来る', async () => {
    const { live, runs, sync } = setup({
      connected: false,
      pollIntervalMs: 30,
    });
    await sync.idle();
    runs.length = 0;
    for (let i = 0; i < 8; i++) {
      await wait(15);
      live.hint(null, { pds: 'https://flaky.example' });
    }
    await sync.idle();
    expect(runs.some((r) => r.periodic)).toBe(true);
  });

  test('延ばした間隔から元の間隔へは縮める (切れた知らせ)', async () => {
    const { live, runs, sync } = setup({
      connected: true,
      pollIntervalMs: 5,
      livePollIntervalMs: NEVER,
    });
    await sync.idle();
    live.connected = false;
    live.hint(null, { pds: 'https://a.example' });
    await wait(30);
    expect(runs.filter((r) => r.periodic).length).toBeGreaterThan(1);
  });
});
