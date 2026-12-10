import { afterEach, describe, expect, test } from 'bun:test';
import fc from 'fast-check';
import type { LiveHint, LiveSignal } from './liveChannel';
import { type LiveSync, type SyncTarget, startLiveSync } from './liveSync';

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
    run?: (t: SyncTarget<string>) => Promise<void>;
    active?: boolean;
  } = {},
) {
  const live = fakeLive(options.connected ?? true);
  const runs: Seen[] = [];
  const errors: unknown[] = [];
  let active = options.active ?? true;
  let onActivity = () => {};
  const sync = startLiveSync<string>({
    live,
    run: async (t) => {
      runs.push(seen(t));
      await options.run?.(t);
    },
    pollIntervalMs: options.pollIntervalMs ?? NEVER,
    livePollIntervalMs: options.livePollIntervalMs ?? NEVER,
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
