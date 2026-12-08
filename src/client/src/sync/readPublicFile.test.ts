import { describe, expect, it } from 'bun:test';
import type {
  Batch,
  Did,
  FileId,
  NodeId,
  Op,
  Participation,
} from '@conversensus/shared';
import type { RemoteBatch } from '../atproto/types';
import { readPublicFile } from './readPublicFile';
import type { ReadRosterOptions, ReadRosterResult } from './readRoster';

const FILE = '11111111-1111-4111-8111-111111111111' as FileId;
const BRANCH_FILE = '33333333-3333-4333-8333-333333333333' as FileId;
const ALICE = 'did:plc:alice' as Did;
const BOB = 'did:plc:bob' as Did;
const CAROL = 'did:plc:carol' as Did;

const addNode = (clock: number): Op => ({
  kind: 'node.add',
  target: `n${clock}` as NodeId,
  content: 'ノード',
});

const batch = (actor: Did, clock: number, ops: Op[] = [addNode(clock)]) =>
  ({
    id: `${actor}-${clock}` as Batch['id'],
    actor,
    clock,
    seq: clock,
    deps: {},
    timestamp: clock,
    ops,
  }) satisfies Batch;

const remote = (fileId: FileId, b: Batch): RemoteBatch => ({
  fileId,
  batch: b,
});

/**
 * 名簿: ALICE が起点、BOB は参加中、CAROL は 3 で参加し 5 で離脱した。
 * 出来事の因果の点は本人の点 (actor = DID, seq = clock) にする (`receiveParticipantBatches.test.ts` と同じ)
 */
const participation = (): Participation => {
  const point = (did: Did, clock: number) => ({
    actor: did,
    seq: clock,
    deps: {},
  });
  const ev = (did: Did, kind: 'genesis' | 'accept' | 'resign', c: number) => ({
    kind,
    clock: c,
    timestamp: c,
    by: ALICE,
    point: point(did, c),
  });
  return {
    founder: ALICE,
    participating: new Set([ALICE, BOB]),
    invited: new Map(),
    departed: new Map([[CAROL, 'resigned']]),
    history: new Map([
      [ALICE, [ev(ALICE, 'genesis', 1)]],
      [BOB, [ev(BOB, 'accept', 2)]],
      [CAROL, [ev(CAROL, 'accept', 3), ev(CAROL, 'resign', 5)]],
    ]),
    rejected: [],
  };
};

const EMPTY_ROSTER: Participation = {
  participating: new Set(),
  invited: new Map(),
  departed: new Map(),
  history: new Map(),
  rejected: [],
};

/** repo ごとの op-log と名簿を持つ fake。何を読んだかを記録する */
function fakePds(
  repos: Record<Did, RemoteBatch[]>,
  roster: Participation = participation(),
) {
  const rosterCalls: ReadRosterOptions[] = [];
  const pulls: { fileId: FileId; repo: Did }[] = [];
  let failing = false;
  return {
    rosterCalls,
    pulls,
    failNext() {
      failing = true;
    },
    deps: {
      loadRoster: async (options: ReadRosterOptions) => {
        rosterCalls.push(options);
        return {
          participation: roster,
          batches: [],
          readRepos: [],
          unreadable: [],
          skipped: [],
        } satisfies ReadRosterResult;
      },
      pullRemoteForFile: async (fileId: FileId, repo: Did) => {
        if (failing) {
          failing = false;
          throw new Error('PDS が答えない');
        }
        pulls.push({ fileId, repo });
        return (repos[repo] ?? []).filter((r) => r.fileId === fileId);
      },
    },
  };
}

const ids = (batches: readonly Batch[]): string[] =>
  batches.map((b) => b.id as string).sort();

describe('readPublicFile (#432)', () => {
  it('名簿をリンクの by から広がりが止まるまで読む', async () => {
    const pds = fakePds({ [ALICE]: [remote(FILE, batch(ALICE, 2))] });
    await readPublicFile(FILE, BOB, pds.deps);
    expect(pds.rosterCalls).toEqual([
      { fileId: FILE, seed: BOB, passes: 'converge' },
    ]);
  });

  it('🔴 参加者と離脱した人の repo から、参加期間の中の op を集める', async () => {
    const pds = fakePds({
      [ALICE]: [remote(FILE, batch(ALICE, 2))],
      [BOB]: [remote(FILE, batch(BOB, 3))],
      [CAROL]: [remote(FILE, batch(CAROL, 4)), remote(FILE, batch(CAROL, 6))],
    });
    const result = await readPublicFile(FILE, ALICE, pds.deps);
    if (result.kind !== 'file') throw new Error(result.kind);
    expect(ids(result.file.trunk)).toEqual([
      `${ALICE}-2`,
      `${BOB}-3`,
      `${CAROL}-4`,
    ]);
    expect(result.file.unreadable).toEqual([]);
  });

  it('名簿に誰もいなければ notFound (リンクが違う・この PDS に無い)', async () => {
    const pds = fakePds({}, EMPTY_ROSTER);
    expect(await readPublicFile(FILE, ALICE, pds.deps)).toEqual({
      kind: 'notFound',
    });
    expect(pds.pulls).toEqual([]);
  });

  it('op-log が 1 つも無ければ notFound', async () => {
    const pds = fakePds({});
    expect((await readPublicFile(FILE, ALICE, pds.deps)).kind).toBe('notFound');
  });

  it('削除された File は deleted (remove-wins)', async () => {
    const pds = fakePds({
      [ALICE]: [
        remote(FILE, batch(ALICE, 2)),
        remote(FILE, batch(ALICE, 3, [{ kind: 'file.remove' }])),
      ],
    });
    expect((await readPublicFile(FILE, ALICE, pds.deps)).kind).toBe('deleted');
  });

  it('読めない repo があっても、読めた分で開く', async () => {
    const pds = fakePds({ [BOB]: [remote(FILE, batch(BOB, 3))] });
    pds.failNext(); // 最初に読む ALICE の PDS が答えない
    const result = await readPublicFile(FILE, BOB, pds.deps);
    if (result.kind !== 'file') throw new Error(result.kind);
    expect(ids(result.file.trunk)).toEqual([`${BOB}-3`]);
    expect(result.file.unreadable).toEqual([ALICE]);
  });

  describe('fetchBatches', () => {
    const repos = {
      [ALICE]: [
        remote(FILE, batch(ALICE, 2)),
        remote(BRANCH_FILE, batch(ALICE, 7)),
      ],
      [BOB]: [remote(BRANCH_FILE, batch(BOB, 8))],
    };

    it('trunk は読み直さずに返す', async () => {
      const pds = fakePds(repos);
      const result = await readPublicFile(FILE, ALICE, pds.deps);
      if (result.kind !== 'file') throw new Error(result.kind);
      const before = pds.pulls.length;
      expect(ids(await result.file.fetchBatches(FILE))).toEqual([`${ALICE}-2`]);
      expect(pds.pulls.length).toBe(before);
    });

    it('branch の op-log は同じ名簿で 1 度だけ集める', async () => {
      const pds = fakePds(repos);
      const result = await readPublicFile(FILE, ALICE, pds.deps);
      if (result.kind !== 'file') throw new Error(result.kind);
      const first = await result.file.fetchBatches(BRANCH_FILE);
      const second = await result.file.fetchBatches(BRANCH_FILE);
      expect(ids(first)).toEqual([`${ALICE}-7`, `${BOB}-8`]);
      expect(second).toBe(first);
      expect(
        pds.pulls.filter((p) => p.fileId === BRANCH_FILE).map((p) => p.repo),
      ).toEqual([ALICE, BOB, CAROL]);
      expect(pds.rosterCalls.length).toBe(1);
    });

    it('読めない repo があった結果は覚えず、次に読み直す', async () => {
      const pds = fakePds(repos);
      const result = await readPublicFile(FILE, ALICE, pds.deps);
      if (result.kind !== 'file') throw new Error(result.kind);
      pds.failNext(); // branch を読むとき、最初の ALICE の PDS が答えない
      expect(ids(await result.file.fetchBatches(BRANCH_FILE))).toEqual([
        `${BOB}-8`,
      ]);
      expect(ids(await result.file.fetchBatches(BRANCH_FILE))).toEqual([
        `${ALICE}-7`,
        `${BOB}-8`,
      ]);
    });
  });
});
