import { describe, expect, test } from 'bun:test';
import type { SyncTarget } from '@conversensus/atproto-live';
import type { Did, FileId } from '@conversensus/shared';
import fc from 'fast-check';
import type { LiveHint, LiveSignal } from './liveChannel';
import {
  ALL_REPOS,
  type RepoScope,
  repoScopeOf,
  scopeIncludes,
} from './repoScope';

const ME = 'did:plc:me' as Did;
const BOB = 'did:plc:bob' as Did;
const CAROL = 'did:plc:carol' as Did;
const STRANGER = 'did:plc:unknown' as Did;
const OUR_PDS = 'https://pds.example';
const BSKY_PDS = 'https://bsky.example';
const PDS_OF: Record<string, string> = {
  [ME]: OUR_PDS,
  [BOB]: OUR_PDS,
  [CAROL]: BSKY_PDS,
};
const pdsOf = async (did: Did) => PDS_OF[did] ?? null;

/** 合図の来る PDS を決められる流れ */
function liveCovering(covered: string[], connected = false): LiveSignal {
  return {
    isConnected: () => connected,
    covers: (url) => covered.includes(url),
    onHint: (_l: (h: LiveHint) => void) => () => {},
  };
}

function target(over: Partial<SyncTarget<FileId>> = {}): SyncTarget<FileId> {
  return {
    keys: new Set(),
    everything: false,
    periodic: false,
    full: false,
    repos: new Set(),
    pdss: new Set(),
    retry: false,
    ...over,
  };
}

/** 読む repo を並べる */
async function read(scope: RepoScope): Promise<Did[]> {
  const all = [ME, BOB, CAROL, STRANGER];
  const flags = await Promise.all(all.map((did) => scopeIncludes(scope, did)));
  return all.filter((_, i) => flags[i]);
}

describe('repoScopeOf (#470)', () => {
  test('出どころの分からない契機 (full) は、すべての repo を読む', () => {
    const live = liveCovering([OUR_PDS]);
    expect(repoScopeOf(target({ full: true }), { live, pdsOf })).toBe(
      ALL_REPOS,
    );
  });

  test('書き込みの合図は、書いた repo だけを読む', async () => {
    const live = liveCovering([OUR_PDS, BSKY_PDS], true);
    const scope = repoScopeOf(target({ repos: new Set([BOB]) }), {
      live,
      pdsOf,
    });
    expect(await read(scope)).toEqual([BOB]);
  });

  test('null の合図は、繋がりの変わった PDS の repo を読む (PDS の分からない repo は読まない)', async () => {
    const live = liveCovering([OUR_PDS]);
    const scope = repoScopeOf(
      target({ everything: true, pdss: new Set([BSKY_PDS]) }),
      {
        live,
        pdsOf,
      },
    );
    expect(await read(scope)).toEqual([CAROL]);
  });

  test('ポーリングは、合図の来ない PDS の repo と PDS の分からない repo を読む', async () => {
    // 自分たちの PDS には繋がっているが、bsky の PDS は落とした
    const live = liveCovering([OUR_PDS]);
    const scope = repoScopeOf(target({ everything: true, periodic: true }), {
      live,
      pdsOf,
    });
    expect(await read(scope)).toEqual([CAROL, STRANGER]);
  });

  test('すべての PDS から合図が来るなら、ポーリングは全部を読む (合図が抜けたときの保険)', () => {
    const live = liveCovering([OUR_PDS, BSKY_PDS], true);
    expect(
      repoScopeOf(target({ everything: true, periodic: true }), {
        live,
        pdsOf,
      }),
    ).toBe(ALL_REPOS);
  });

  test('流れが無ければ、ポーリングは全部を読む', () => {
    expect(
      repoScopeOf(target({ everything: true, periodic: true }), {
        live: null,
        pdsOf,
      }),
    ).toBe(ALL_REPOS);
  });

  test('PDS の URL の書き方 (末尾の /) が違っても同じ PDS として扱う', async () => {
    const live = liveCovering([OUR_PDS]);
    const scope = repoScopeOf(target({ pdss: new Set([`${BSKY_PDS}/`]) }), {
      live,
      pdsOf,
    });
    expect(await read(scope)).toEqual([CAROL]);
  });

  test('やり直し (#475) は、読めなかった repo だけを読む。repo が無ければ何も読まない', async () => {
    const live = liveCovering([OUR_PDS], true);
    const retryCarol = repoScopeOf(
      target({ retry: true, repos: new Set([CAROL]) }),
      { live, pdsOf },
    );
    expect(await read(retryCarol)).toEqual([CAROL]);
    const retryNothing = repoScopeOf(target({ retry: true }), {
      live,
      pdsOf,
    });
    expect(await read(retryNothing)).toEqual([]);
  });

  test('出どころの合図だけなら、PDS を引かない (合図の repo を読むだけ)', async () => {
    let lookups = 0;
    const counting = async (did: Did) => {
      lookups += 1;
      return pdsOf(did);
    };
    const scope = repoScopeOf(target({ repos: new Set([BOB]) }), {
      live: liveCovering([OUR_PDS]),
      pdsOf: counting,
    });
    await read(scope);
    expect(lookups).toBe(0);
  });
});

describe('repoScopeOf の性質 (#470)', () => {
  const dids = fc.constantFrom(ME, BOB, CAROL, STRANGER);
  const pdss = fc.constantFrom(OUR_PDS, BSKY_PDS, `${OUR_PDS}/`);
  const targets = fc.record({
    full: fc.boolean(),
    periodic: fc.boolean(),
    repos: fc.uniqueArray(dids),
    pdss: fc.uniqueArray(pdss),
  });
  const lives = fc.record({
    covered: fc.subarray([OUR_PDS, BSKY_PDS]),
    connected: fc.boolean(),
    present: fc.boolean(),
  });

  test('合図を出した repo と、繋がりの変わった PDS の repo は、どの契機でも読む', async () => {
    await fc.assert(
      fc.asyncProperty(targets, lives, async (t, l) => {
        const scope = repoScopeOf(
          target({
            full: t.full,
            periodic: t.periodic,
            everything: t.periodic || t.pdss.length > 0,
            repos: new Set(t.repos),
            pdss: new Set(t.pdss),
          }),
          {
            live: l.present ? liveCovering(l.covered, l.connected) : null,
            pdsOf,
          },
        );
        const reading = await read(scope);
        for (const did of t.repos) expect(reading).toContain(did);
        for (const did of [ME, BOB, CAROL]) {
          const pds = PDS_OF[did];
          if (t.pdss.some((p) => p.replace(/\/$/, '') === pds))
            expect(reading).toContain(did);
        }
      }),
    );
  });

  test('ポーリングは、合図の来ない repo を必ず読む', async () => {
    await fc.assert(
      fc.asyncProperty(lives, async (l) => {
        const live = l.present ? liveCovering(l.covered, l.connected) : null;
        const scope = repoScopeOf(
          target({ everything: true, periodic: true }),
          {
            live,
            pdsOf,
          },
        );
        const reading = await read(scope);
        for (const did of [ME, BOB, CAROL, STRANGER]) {
          const pds = PDS_OF[did];
          if (!live || pds === undefined || !live.covers(pds))
            expect(reading).toContain(did);
        }
      }),
    );
  });
});
