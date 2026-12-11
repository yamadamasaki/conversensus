import { describe, expect, it } from 'bun:test';
import type {
  Actor,
  Batch,
  BranchMeta,
  Did,
  FileId,
  NodeId,
  Op,
  Participation,
  ParticipationEvent,
  SheetId,
} from '@conversensus/shared';
import { GENESIS_ACTOR } from '@conversensus/shared';
import type { RemoteBatch } from '../atproto/types';
import { graphEventToBatch } from '../events/toUnified';
import { branchMetaRecorder } from './branchMetaLog';
import {
  collectParticipantBatches,
  receiveParticipantBatches,
} from './receiveParticipantBatches';

const FILE = '11111111-1111-4111-8111-111111111111' as FileId;
const OTHER_FILE = '22222222-2222-4222-8222-222222222222' as FileId;
const ME = 'did:plc:alice' as Did;
const BOB = 'did:plc:bob' as Did;
const CAROL = 'did:plc:carol' as Did;

const addNode = (id: string): Op => ({
  kind: 'node.add',
  target: id as NodeId,
  content: 'ノード',
});

/** `deps` は**書いたときに見ていたもの**。競合か上書きかはこれで決まる (step3 Phase 1 D4) */
const batch = (
  actor: string,
  clock: number,
  ops: Op[] = [addNode(`n${clock}`)],
  sheetId?: SheetId,
  deps: Batch['deps'] = {},
): Batch => ({
  id: `${actor}-${clock}` as Batch['id'],
  actor,
  clock,
  seq: clock,
  deps,
  timestamp: 1_700_000_000_000 + clock,
  ops,
  ...(sheetId !== undefined && { sheetId }),
});

const NODE = 'aaaaaaaa-0000-4000-8000-000000000000' as NodeId;
const SHEET = 'ssssssss-0000-4000-8000-000000000000' as SheetId;
const removeNode = (): Op => ({ kind: 'node.remove', target: NODE });
const moveNode = (x: number, y: number): Op => ({
  kind: 'node.setLayout',
  target: NODE,
  x,
  y,
});
const setContent = (content: string): Op => ({
  kind: 'node.setContent',
  target: NODE,
  content,
});

/** 出来事。因果の点は `roster` が対象者ごとに埋める */
const event = (
  kind: ParticipationEvent['kind'],
  clock: number,
): Omit<ParticipationEvent, 'point'> => ({
  kind,
  clock,
  timestamp: clock,
  by: ME,
});

/**
 * 名簿。**出来事の因果の点を、対象者自身の点 (actor = DID, seq = clock) にする。**
 * この fixture の batch も actor = DID・seq = clock なので、期間の判定は同じ actor の
 * seq の比較になり、clock の区間と同じ結果になる。ここで見るのは受信の経路であって、
 * 期間判定の意味論 (取り消した人が見ていたか) は `participationFilter.test.ts` の担当である
 */
const roster = (
  history: Record<string, Omit<ParticipationEvent, 'point'>[]>,
  founder?: Did,
): Participation => ({
  ...(founder !== undefined && { founder }),
  participating: new Set(Object.keys(history) as Did[]),
  invited: new Map(),
  departed: new Map(),
  history: new Map(
    Object.entries(history).map(([did, events]) => [
      did as Did,
      events.map((e) => ({
        ...e,
        point: { actor: did, seq: e.clock, deps: {} },
      })),
    ]),
  ),
  rejected: [],
});

/**
 * repo ごとの op-log を持つ fake。読んだ repo を記録する。
 *
 * `local` は**受信前のローカル正典**である (step2 Phase 3 T5)。既定は空 = 何も知らない
 * 手元で、届いたものは全部「新着」になる。
 */
function fakeRemote(
  byRepo: Record<string, RemoteBatch[]>,
  local: Batch[] = [],
) {
  const readRepos: Did[] = [];
  /** 書かれた fork (= 保留の記録)。器は branch と同じである */
  const branches: BranchMeta[] = [];
  let idSeq = 0;
  const appended: { fileId: FileId; batches: Batch[] }[] = [];
  const observed: number[] = [];
  const failing = new Set<Did>();
  return {
    readRepos,
    appended,
    observed,
    branches,
    failFor(did: Did) {
      failing.add(did);
    },
    deps: {
      pullRemoteForFile: async (_fileId: FileId, repo: Did) => {
        if (failing.has(repo)) throw new Error(`${repo} の PDS が応答しない`);
        readRepos.push(repo);
        return byRepo[repo] ?? [];
      },
      fetchLocal: async (_fileId: FileId) => local,
      readBranches: async (_trunkFileId: FileId) => branches,
      recordBranchCreated: (meta: BranchMeta) => {
        branches.push(meta);
      },
      newId: () => {
        idSeq += 1;
        return `${idSeq.toString(16).padStart(8, '0')}-2222-4222-8222-222222222222`;
      },
      appendReceived: async (fileId: FileId, batches: Batch[]) => {
        appended.push({ fileId, batches });
        return batches.length;
      },
      // 観測した batch の clock の最大を記録する (受信規則が効くのはそこなので)
      observeRemote: (batches: readonly Batch[]) => {
        if (batches.length > 0)
          observed.push(Math.max(...batches.map((b) => b.clock)));
      },
    },
  };
}

const envelope = (fileId: FileId, b: Batch): RemoteBatch => ({
  fileId,
  batch: b,
});

describe('receiveParticipantBatches', () => {
  // 検出は**追記の前**に行う (step2 Phase 3 T5)。分岐点は受信前の手元の状態なので、
  // 書いてからでは「私が見ていたグラフ」が失われる
  describe('implicit merge の競合検出 (Phase 3 T5)', () => {
    const sharedWith = (did: Did) =>
      roster({ [ME]: [event('genesis', 1)], [did]: [event('accept', 2)] });

    it('新着が手元の編集を壊せば競合として返す', async () => {
      // 私が編集したノードを bob が消した (私の編集の clock が上 = bob は見ていない)
      const local = [
        batch(ME, 3, [addNode(NODE)]),
        batch(ME, 9, [setContent('私の編集')]),
      ];
      const remote = fakeRemote(
        { [BOB]: [envelope(FILE, batch(BOB, 8, [removeNode()]))] },
        local,
      );
      const result = await receiveParticipantBatches(
        FILE,
        sharedWith(BOB),
        ME,
        remote.deps,
      );

      expect(result.conflicts.conflicts).toHaveLength(1);
      expect(result.conflicts.conflicts[0]).toMatchObject({
        category: 'structure',
        kind: 'removeDependency',
      });
      // 消された対象の名前が分岐点から引けている
      expect(result.conflicts.labels.get(NODE)).toBe('私の編集');
      // **implicit merge は止めない。**競合があっても取り込みは続く
      expect(result.appended).toBeGreaterThan(0);
    });

    /**
     * **既読位置を持たない設計の帰結。**受信は毎回全件を読むので、新着に絞らないと
     * 同じ競合が毎サイクル通知される。「通知の畳み方」がここで効いている。
     */
    it('🔴 既に受け取った batch は新着に数えない (同じ競合を毎回通知しない)', async () => {
      const bobsRemoval = batch(BOB, 8, [removeNode()]);
      // 前のサイクルで bob の削除を取り込み済である
      const local = [
        batch(ME, 3, [addNode(NODE)]),
        batch(ME, 9, [setContent('私の編集')]),
        bobsRemoval,
      ];
      const remote = fakeRemote(
        { [BOB]: [envelope(FILE, bobsRemoval)] },
        local,
      );
      const result = await receiveParticipantBatches(
        FILE,
        sharedWith(BOB),
        ME,
        remote.deps,
      );

      expect(result.conflicts.conflicts).toEqual([]);
    });

    /**
     * fork は「この競合を保留した」という判断の記録である。書かないと同期のたびに
     * 再計算されて、ユーザが解決したはずの fork が毎回復活する。
     */
    it('🔴 人の判断が要る競合には fork を書く (Phase 3 T6)', async () => {
      const local = [
        batch(ME, 3, [addNode(NODE)], SHEET),
        batch(ME, 9, [setContent('私の編集')], SHEET),
      ];
      const remote = fakeRemote(
        { [BOB]: [envelope(FILE, batch(BOB, 8, [removeNode()], SHEET))] },
        local,
      );
      const result = await receiveParticipantBatches(
        FILE,
        sharedWith(BOB),
        ME,
        remote.deps,
      );

      expect(result.forks).toHaveLength(1);
      const fork = result.forks[0];
      // 器は branch と同じで, trunk と sheet にぶら下がる
      expect(fork).toMatchObject({ trunkFileId: FILE, sheetId: SHEET });
      // **理由が凍結されている** — 種別・対象の見える形・双方・分岐点
      expect(fork?.origin).toMatchObject({
        category: 'structure',
        kind: 'removeDependency',
        target: NODE,
        targetLabel: '私の編集',
        baseAt: 9,
      });
      expect(fork?.origin.ours.actor).toBe(ME);
      expect(fork?.origin.theirs.actor).toBe(BOB);
      // 実際に保存されている (返り値だけではない)
      expect(remote.branches).toHaveLength(1);
    });

    it('🔴 同じ競合に fork は 1 つだけ (毎回復活しない)', async () => {
      // 2 回続けて受信しても fork は増えない。**fork を書くと決めた理由そのもの**である
      const local = [
        batch(ME, 3, [addNode(NODE)], SHEET),
        batch(ME, 9, [setContent('私の編集')], SHEET),
      ];
      const bobs = batch(BOB, 8, [removeNode()], SHEET);
      const remote = fakeRemote({ [BOB]: [envelope(FILE, bobs)] }, local);

      await receiveParticipantBatches(FILE, sharedWith(BOB), ME, remote.deps);
      const second = await receiveParticipantBatches(
        FILE,
        sharedWith(BOB),
        ME,
        remote.deps,
      );

      expect(second.forks).toEqual([]);
      expect(remote.branches).toHaveLength(1);
    });

    it('🔴 layout の競合では fork を作らない (3 段の一番下)', async () => {
      // 通知のみで DtR graph を起動しない種別なので、保留する判断そのものが無い
      const local = [
        batch(ME, 3, [addNode(NODE)], SHEET),
        batch(ME, 9, [moveNode(1, 1)], SHEET),
      ];
      const remote = fakeRemote(
        { [BOB]: [envelope(FILE, batch(BOB, 8, [moveNode(9, 9)], SHEET))] },
        local,
      );
      const result = await receiveParticipantBatches(
        FILE,
        sharedWith(BOB),
        ME,
        remote.deps,
      );

      // 競合としては検出されるが…
      expect(result.conflicts.conflicts).toHaveLength(1);
      // …fork にはならない
      expect(result.forks).toEqual([]);
      expect(remote.branches).toEqual([]);
    });

    it('新着が無ければ検出しない', async () => {
      const remote = fakeRemote({});
      const result = await receiveParticipantBatches(
        FILE,
        sharedWith(BOB),
        ME,
        remote.deps,
      );
      expect(result.conflicts.conflicts).toEqual([]);
    });
  });

  /**
   * (Phase 3 T8 / step3 Phase 1 D4)。T5 は並行な組だけを拾うので、相手が**見た上で**
   * 私の編集を直したとき — 上書きされた側 — に届く系列をもう 1 本持つ。
   */
  describe('上書きの報告 (Phase 3 T8)', () => {
    const sharedWith = (did: Did) =>
      roster({ [ME]: [event('genesis', 1)], [did]: [event('accept', 2)] });

    it('🔴 競合が 0 件でも、自分の編集が上書きされていれば報告する', async () => {
      // bob は私の編集を見た上で直した (deps が私の seq 3 を含む) = 並行ではない
      const local = [
        batch(ME, 1, [addNode(NODE)]),
        batch(ME, 3, [setContent('私が書いた')]),
      ];
      const remote = fakeRemote(
        {
          [BOB]: [
            envelope(
              FILE,
              batch(BOB, 8, [setContent('bob が直した')], undefined, {
                [ME]: 3,
              }),
            ),
          ],
        },
        local,
      );
      const result = await receiveParticipantBatches(
        FILE,
        sharedWith(BOB),
        ME,
        remote.deps,
      );

      // T5 は沈黙する — 競合ではないので、ここで拾わないと上書きされた人が気づけない
      expect(result.conflicts.conflicts).toEqual([]);
      // T8 が拾う
      expect(result.overwrites.reports).toHaveLength(1);
      expect(result.overwrites.reports[0]).toMatchObject({
        target: NODE,
        category: 'content',
        by: BOB,
      });
      // 名前は分岐点から引けている (追記後は bob の値になっている)
      expect(result.overwrites.labels.get(NODE)).toBe('私が書いた');
    });

    it('🔴 競合として出る側では報告しない (2 つの系列は排他である)', async () => {
      // bob は私の編集を見ていない (deps が空) = 並行。clock の大小は関係しない
      const local = [
        batch(ME, 1, [addNode(NODE)]),
        batch(ME, 9, [setContent('私が書いた')]),
      ];
      const remote = fakeRemote(
        {
          [BOB]: [envelope(FILE, batch(BOB, 8, [setContent('bob が書いた')]))],
        },
        local,
      );
      const result = await receiveParticipantBatches(
        FILE,
        sharedWith(BOB),
        ME,
        remote.deps,
      );

      expect(result.conflicts.conflicts).toHaveLength(1);
      expect(result.overwrites.reports).toEqual([]);
    });

    it('🔴 layout も報告する (fork にならないので他に伝える道が無い)', async () => {
      const local = [
        batch(ME, 1, [addNode(NODE)], SHEET),
        batch(ME, 3, [moveNode(1, 1)], SHEET),
      ];
      const remote = fakeRemote(
        {
          [BOB]: [
            envelope(FILE, batch(BOB, 8, [moveNode(9, 9)], SHEET, { [ME]: 3 })),
          ],
        },
        local,
      );
      const result = await receiveParticipantBatches(
        FILE,
        sharedWith(BOB),
        ME,
        remote.deps,
      );

      expect(result.overwrites.reports).toHaveLength(1);
      expect(result.overwrites.reports[0]).toMatchObject({
        category: 'layout',
        aspect: 'position',
      });
      // 報告は fork を作らない。保留する判断ではなく事実の報告である
      expect(result.forks).toEqual([]);
    });

    it('新着が無ければ報告もしない', async () => {
      const remote = fakeRemote({});
      const result = await receiveParticipantBatches(
        FILE,
        sharedWith(BOB),
        ME,
        remote.deps,
      );
      expect(result.overwrites.reports).toEqual([]);
    });
  });

  describe('相手が保留した競合の到着 (Phase 3 T7-5)', () => {
    // fork の記述はスキーマで検証されるので、batch id は UUID にする
    // (`${actor}-${clock}` の形だと記述が落ちて普通の branch に化け、到着が見えなくなる)
    const ADD = '00000000-0000-4000-8000-0000000000a3';
    const REMOVE = '00000000-0000-4000-8000-0000000000a8';
    const EDIT = '00000000-0000-4000-8000-0000000000b9';
    const SHEET_ID = '00000000-0000-4000-8000-00000000005e' as SheetId;
    const withId = (id: string, b: Batch): Batch => ({
      ...b,
      id: id as Batch['id'],
    });
    const aliceAdd = withId(ADD, batch(ME, 3, [addNode(NODE)], SHEET_ID));
    const aliceRemove = withId(REMOVE, batch(ME, 8, [removeNode()], SHEET_ID));
    // bob は alice の追加を見て編集した。削除 (seq 8) は見ていない = 削除と並行
    const bobEdit = withId(
      EDIT,
      batch(BOB, 9, [setContent('bob の編集')], SHEET_ID, { [ME]: 3 }),
    );
    const both = roster({
      [ME]: [event('genesis', 1)],
      [BOB]: [event('accept', 2)],
    });
    const withCarol = roster({
      [ME]: [event('genesis', 1)],
      [BOB]: [event('accept', 2)],
      [CAROL]: [event('accept', 2)],
    });

    /** 勝った bob の手元: alice の削除を受け取り、競合を検出して fork を書く */
    const bobWritesFork = async () => {
      const bob = fakeRemote(
        { [ME]: [envelope(FILE, aliceAdd), envelope(FILE, aliceRemove)] },
        [aliceAdd, bobEdit],
      );
      const result = await receiveParticipantBatches(FILE, both, BOB, bob.deps);
      const [fork] = result.forks;
      if (!fork) throw new Error('bob が fork を書いていない');
      const batches: Batch[] = [];
      branchMetaRecorder((e) =>
        batches.push(
          graphEventToBatch(e, {
            clock: 10,
            seq: 10,
            // bob は自分の編集 (9) と alice の削除 (8) を受け取った後に fork を書く。
            // 承認 (2) もその因果の過去にあるので、参加期間の中に入る
            deps: { [BOB]: 9, [ME]: 8 },
            actor: `${BOB}#dev-b` as Actor,
          }),
        ),
      ).branchCreated(fork);
      return { fork, forkBatches: batches, bobResult: result };
    };

    /**
     * step2 では、clock の小さい側 (alice) は競合を検出せず、bob の fork の到着で知った。
     * 並行は対称に判定するので、**当事者は両方とも自分で検出する** (step3 Phase 1 D4)。
     * alice は同じ競合 = 同じ `conflictKey` の fork を書くので、bob の fork は到着ではない
     */
    it('🔴 当事者は自分でも検出するので、相手の fork を「届いた」とは数えない', async () => {
      const { fork, forkBatches, bobResult } = await bobWritesFork();
      // 書いた側は自分で書いたので、到着としては数えない
      expect(bobResult.arrivedForks).toEqual([]);

      const alice = fakeRemote(
        {
          [BOB]: [
            envelope(FILE, bobEdit),
            ...forkBatches.map((b) => envelope(FILE, b)),
          ],
        },
        [aliceAdd, aliceRemove],
      );
      const result = await receiveParticipantBatches(
        FILE,
        both,
        ME,
        alice.deps,
      );

      expect(result.conflicts.conflicts).toHaveLength(1);
      expect(result.forks.map((f) => f.conflictKey)).toEqual([
        fork.conflictKey,
      ]);
      expect(result.arrivedForks).toEqual([]);
    });

    /** 到着が意味を持つのは、自分では検出しなかった第三者である */
    it('🔴 対立の片側しか持たない第三者には、fork が「届いた」として返る', async () => {
      const { fork, forkBatches } = await bobWritesFork();

      // carol は alice の追加だけを受け取っていて、削除はまだ届いていない。
      // 手元に削除が無いので、bob の編集が届いても対立は見えない
      const carol = fakeRemote(
        {
          [BOB]: [
            envelope(FILE, bobEdit),
            ...forkBatches.map((b) => envelope(FILE, b)),
          ],
        },
        [aliceAdd],
      );
      const result = await receiveParticipantBatches(
        FILE,
        withCarol,
        CAROL,
        carol.deps,
      );

      expect(result.conflicts.conflicts).toEqual([]);
      expect(result.forks).toEqual([]);
      expect(result.arrivedForks.map((f) => f.conflictKey)).toEqual([
        fork.conflictKey,
      ]);
    });

    it('次のサイクルでは再び返さない (取り込み済み)', async () => {
      const { forkBatches } = await bobWritesFork();
      const alice = fakeRemote(
        {
          [BOB]: [
            envelope(FILE, bobEdit),
            ...forkBatches.map((b) => envelope(FILE, b)),
          ],
        },
        [aliceAdd, aliceRemove, bobEdit, ...forkBatches],
      );
      const result = await receiveParticipantBatches(
        FILE,
        both,
        ME,
        alice.deps,
      );
      expect(result.arrivedForks).toEqual([]);
    });
  });

  describe('誰の repo を読むか', () => {
    it('参加者から自分を除いた repo を読む', async () => {
      const remote = fakeRemote({
        [BOB]: [envelope(FILE, batch(BOB, 10))],
        [CAROL]: [envelope(FILE, batch(CAROL, 11))],
      });
      const p = roster({
        [ME]: [event('genesis', 1)],
        [BOB]: [event('accept', 5)],
        [CAROL]: [event('accept', 5)],
      });
      const result = await receiveParticipantBatches(FILE, p, ME, remote.deps);
      // 自分の repo は `receiveRemoteBatches` の担当なので読まない
      expect(result.readRepos).toEqual([BOB, CAROL]);
    });

    it('読む順序を名簿の反復順に依存させない (DID 昇順)', async () => {
      const remote = fakeRemote({});
      // 挿入順は carol → bob
      const p = roster({
        [CAROL]: [event('accept', 5)],
        [BOB]: [event('accept', 5)],
      });
      await receiveParticipantBatches(FILE, p, ME, remote.deps);
      expect(remote.readRepos).toEqual([BOB, CAROL]);
    });

    it('参加者が自分だけなら 1 件も読まない', async () => {
      const remote = fakeRemote({});
      const p = roster({ [ME]: [event('genesis', 1)] });
      const result = await receiveParticipantBatches(FILE, p, ME, remote.deps);
      expect(remote.readRepos).toEqual([]);
      expect(result.appended).toBe(0);
    });
  });

  describe('参加期間で絞る', () => {
    it('期間の中の batch だけを取り込む', async () => {
      const remote = fakeRemote({
        [BOB]: [
          envelope(FILE, batch(BOB, 3)), // 参加より前
          envelope(FILE, batch(BOB, 7)), // 参加中
          envelope(FILE, batch(BOB, 20)), // 取りやめ後
        ],
      });
      const p = roster({ [BOB]: [event('accept', 5), event('revoke', 15)] });
      const result = await receiveParticipantBatches(FILE, p, ME, remote.deps);

      expect(result.received).toBe(1);
      expect(result.outsidePeriod).toBe(2);
      expect(remote.appended[0]?.batches.map((b) => b.clock)).toEqual([7]);
    });

    it('全部が期間の外なら書き込みに行かない', async () => {
      const remote = fakeRemote({
        [BOB]: [envelope(FILE, batch(BOB, 20))],
      });
      const p = roster({ [BOB]: [event('accept', 5), event('revoke', 15)] });
      const result = await receiveParticipantBatches(FILE, p, ME, remote.deps);
      expect(result.outsidePeriod).toBe(1);
      expect(remote.appended).toEqual([]);
      // clock も進めない (取り込んでいないので「後」を騙らせない)
      expect(remote.observed).toEqual([]);
    });

    it('創設者の repo にある genesis は期間によらず取り込む', async () => {
      // 承認した側が起源を持たない op-log を畳むとシートが 1 枚も立ち上がらない
      const remote = fakeRemote({
        [BOB]: [envelope(FILE, batch(GENESIS_ACTOR, 0))],
      });
      const p = roster({ [BOB]: [event('accept', 5)] }, BOB);
      const result = await receiveParticipantBatches(FILE, p, ME, remote.deps);
      expect(result.received).toBe(1);
      expect(result.outsidePeriod).toBe(0);
    });
  });

  describe('書き手と repo の照合 (security review H1)', () => {
    it('創設者でない人の repo にある genesis 名義の batch は取り込まない', async () => {
      // genesis の id は ops の hash で、誰でも合わせられる。名義が genesis なら参加期間の
      // 検査も素通りするので、創設者の repo のものだけを起源として信じる
      const remote = fakeRemote({
        [BOB]: [envelope(FILE, batch(GENESIS_ACTOR, 0))],
      });
      const p = roster(
        { [BOB]: [event('accept', 5)], [CAROL]: [event('genesis', 0)] },
        CAROL,
      );
      const result = await receiveParticipantBatches(FILE, p, ME, remote.deps);
      expect(result.received).toBe(0);
      expect(result.notAuthored).toBe(1);
    });

    it('repo の持ち主ではない人の名前で書かれた batch は取り込まない', async () => {
      // BOB の repo に「CAROL の編集」を置いても、CAROL の編集にはならない
      const remote = fakeRemote({
        [BOB]: [envelope(FILE, batch(CAROL, 7)), envelope(FILE, batch(BOB, 8))],
      });
      const p = roster({
        [BOB]: [event('accept', 5)],
        [CAROL]: [event('accept', 5)],
      });
      const result = await receiveParticipantBatches(FILE, p, ME, remote.deps);
      expect(result.received).toBe(1);
      expect(result.notAuthored).toBe(1);
    });
  });

  describe('取り込み', () => {
    it('取り込んだ最大 clock で自端末 clock を進める', async () => {
      const remote = fakeRemote({
        [BOB]: [envelope(FILE, batch(BOB, 7)), envelope(FILE, batch(BOB, 12))],
      });
      const p = roster({ [BOB]: [event('accept', 5)] });
      await receiveParticipantBatches(FILE, p, ME, remote.deps);
      expect(remote.observed).toEqual([12]);
    });

    it('他ファイル宛の batch は落とす (rkey とボディの食い違いの検知器)', async () => {
      const remote = fakeRemote({
        [BOB]: [
          envelope(FILE, batch(BOB, 7)),
          envelope(OTHER_FILE, batch(BOB, 8)),
        ],
      });
      const p = roster({ [BOB]: [event('accept', 5)] });
      const result = await receiveParticipantBatches(FILE, p, ME, remote.deps);
      expect(result.skippedOtherFile).toBe(1);
      expect(remote.appended[0]?.batches.map((b) => b.clock)).toEqual([7]);
    });

    it('2 回呼んでも書き込みは同じ内容になる (べき等)', async () => {
      const remote = fakeRemote({
        [BOB]: [envelope(FILE, batch(BOB, 7))],
      });
      const p = roster({ [BOB]: [event('accept', 5)] });
      await receiveParticipantBatches(FILE, p, ME, remote.deps);
      await receiveParticipantBatches(FILE, p, ME, remote.deps);
      expect(remote.appended).toHaveLength(2);
      expect(remote.appended[0]?.batches).toEqual(
        remote.appended[1]?.batches as Batch[],
      );
    });
  });

  describe('1 人の失敗で全体を止めない', () => {
    it('読めなかった repo は理由とともに返し、残りは取り込む', async () => {
      const remote = fakeRemote({
        [CAROL]: [envelope(FILE, batch(CAROL, 9))],
      });
      remote.failFor(BOB);
      const p = roster({
        [BOB]: [event('accept', 5)],
        [CAROL]: [event('accept', 5)],
      });
      const result = await receiveParticipantBatches(FILE, p, ME, remote.deps);

      expect(result.unreadable.map((u) => u.did)).toEqual([BOB]);
      expect(result.readRepos).toEqual([CAROL]);
      expect(result.appended).toBe(1);
    });
  });
});

/** 手元に何も無い人が読む (#432 読むだけの画面) */
describe('collectParticipantBatches: 参加していない人が読む', () => {
  const remote = (actor: Did, clock: number): RemoteBatch => ({
    fileId: FILE,
    batch: batch(actor, clock),
  });
  /** ME が起点、BOB は参加中、CAROL は 3 で参加し 5 で取り消された */
  const withDeparted = (): Participation => {
    const p = roster({
      [ME]: [event('genesis', 1)],
      [BOB]: [event('accept', 2)],
      [CAROL]: [event('accept', 3), event('revoke', 5)],
    });
    const participating = new Set(p.participating);
    participating.delete(CAROL);
    return {
      ...p,
      participating,
      departed: new Map([[CAROL, 'revoked']]),
    };
  };
  const repos = {
    [ME]: [remote(ME, 2)],
    [BOB]: [remote(BOB, 3)],
    [CAROL]: [remote(CAROL, 4), remote(CAROL, 6)],
  };

  it('viewer が null なら誰も除かない (自分の repo を別に読む人がいない)', async () => {
    const { deps, readRepos } = fakeRemote(repos);
    const result = await collectParticipantBatches(
      FILE,
      withDeparted(),
      null,
      deps,
    );
    expect(readRepos).toEqual([ME, BOB]);
    expect(result.batches.map((b) => b.id as string).sort()).toEqual([
      `${ME}-2`,
      `${BOB}-3`,
    ]);
  });

  it('🔴 includeDeparted で離脱した人の参加期間の op も集める (期間の外は落とす)', async () => {
    const { deps, readRepos } = fakeRemote(repos);
    const result = await collectParticipantBatches(
      FILE,
      withDeparted(),
      null,
      deps,
      { includeDeparted: true },
    );
    expect(readRepos).toEqual([ME, BOB, CAROL]);
    expect(result.batches.map((b) => b.id as string).sort()).toEqual([
      `${ME}-2`,
      `${BOB}-3`,
      `${CAROL}-4`,
    ]);
    expect(result.outsidePeriod).toBe(1);
  });

  it('既定 (参加者の同期) では離脱した人を読まない — 取り込み済みなので', async () => {
    const { deps, readRepos } = fakeRemote(repos);
    await collectParticipantBatches(FILE, withDeparted(), ME, deps);
    expect(readRepos).toEqual([BOB]);
  });
});

/** 契機ごとに読む repo を絞る (#470) */
describe('collectParticipantBatches: 読む repo を絞る', () => {
  const remote = (actor: Did, clock: number): RemoteBatch => ({
    fileId: FILE,
    batch: batch(actor, clock),
  });
  const participation = (): Participation =>
    roster({
      [ME]: [event('genesis', 1)],
      [BOB]: [event('accept', 2)],
      [CAROL]: [event('accept', 3)],
    });
  const repos = {
    [ME]: [remote(ME, 2)],
    [BOB]: [remote(BOB, 4)],
    [CAROL]: [remote(CAROL, 5)],
  };

  it('includes が受けない repo は読まず、読めなかった repo にも数えない', async () => {
    const { deps, readRepos } = fakeRemote(repos);
    const result = await collectParticipantBatches(
      FILE,
      participation(),
      ME,
      deps,
      { includes: async (did) => did === CAROL },
    );
    expect(readRepos).toEqual([CAROL]);
    expect(result.readRepos).toEqual([CAROL]);
    expect(result.unreadable).toEqual([]);
    expect(result.batches.map((b) => b.actor)).toEqual([CAROL]);
  });
});
