import { describe, expect, test } from 'bun:test';
import {
  type Batch,
  type Did,
  type FileId,
  type GraphViewAddress,
  HEAD_CUT,
  type NodeId,
  type Op,
  type Participation,
  type SheetId,
} from '@conversensus/shared';
import { renderHook, waitFor } from '@testing-library/react';
import type { RemoteBatch } from '../atproto/types';
import type { ReadPublicFileDeps } from '../sync/readPublicFile';
import type { ReadRosterResult } from '../sync/readRoster';
import { usePublicFile, usePublicSheet } from './usePublicFile';

const FILE = '11111111-1111-4111-8111-111111111111' as FileId;
const SHEET_A = 'aaaaaaaa-1111-4111-8111-111111111111' as SheetId;
const SHEET_B = 'bbbbbbbb-1111-4111-8111-111111111111' as SheetId;
const ALICE = 'did:plc:alice' as Did;

const batch = (clock: number, ops: Op[], sheetId?: SheetId): Batch => ({
  id: `${ALICE}-${clock}` as Batch['id'],
  actor: ALICE,
  clock,
  seq: clock,
  deps: {},
  timestamp: clock,
  ops,
  ...(sheetId !== undefined && { sheetId }),
});

/** File「公開」に Sheet A (node 1 つ) と Sheet B */
const LOG: Batch[] = [
  batch(2, [
    { kind: 'file.setName', name: '公開' },
    { kind: 'sheet.create', target: SHEET_A, name: 'A' },
    { kind: 'sheet.create', target: SHEET_B, name: 'B' },
  ]),
  batch(
    3,
    [{ kind: 'node.add', target: 'n1' as NodeId, content: 'こんにちは' }],
    SHEET_A,
  ),
];

const roster: Participation = {
  founder: ALICE,
  participating: new Set([ALICE]),
  invited: new Map(),
  departed: new Map(),
  history: new Map([
    [
      ALICE,
      [
        {
          kind: 'genesis',
          clock: 1,
          timestamp: 1,
          by: ALICE,
          point: { actor: ALICE, seq: 1, deps: {} },
        },
      ],
    ],
  ]),
  rejected: [],
};

function deps(
  log: Batch[] = LOG,
  options: { failRoster?: boolean } = {},
): ReadPublicFileDeps {
  return {
    loadRoster: async () => {
      if (options.failRoster) throw new Error('PDS が答えない');
      return {
        participation: roster,
        batches: [],
        readRepos: [ALICE],
        unreadable: [],
        skipped: [],
      } satisfies ReadRosterResult;
    },
    pullRemoteForFile: async (fileId) =>
      log.map((b): RemoteBatch => ({ fileId, batch: b })),
  };
}

const at = (sheetId: SheetId): GraphViewAddress => ({
  fileId: FILE,
  sheetId,
  branchId: null,
  cut: HEAD_CUT,
});

describe('usePublicFile (#432)', () => {
  test('読み終えるまで loading、読めたら File の名前と Sheet の一覧', async () => {
    const d = deps();
    const { result } = renderHook(() => usePublicFile(FILE, ALICE, d));
    expect(result.current.kind).toBe('loading');
    await waitFor(() => expect(result.current.kind).toBe('file'));
    if (result.current.kind !== 'file') throw new Error();
    expect(result.current.graphFile.name).toBe('公開');
    expect(result.current.graphFile.sheets.map((s) => s.name)).toEqual([
      'A',
      'B',
    ]);
  });

  test('読めない理由をそのまま返す (削除された)', async () => {
    const d = deps([...LOG, batch(4, [{ kind: 'file.remove' }])]);
    const { result } = renderHook(() => usePublicFile(FILE, ALICE, d));
    await waitFor(() => expect(result.current.kind).toBe('deleted'));
  });

  test('名簿が読めなければ failed (投げない)', async () => {
    const d = deps(LOG, { failRoster: true });
    const { result } = renderHook(() => usePublicFile(FILE, ALICE, d));
    await waitFor(() => expect(result.current.kind).toBe('failed'));
  });
});

describe('usePublicSheet (#432)', () => {
  async function readFile() {
    const d = deps();
    const { result } = renderHook(() => usePublicFile(FILE, ALICE, d));
    await waitFor(() => expect(result.current.kind).toBe('file'));
    if (result.current.kind !== 'file') throw new Error();
    return result.current.file;
  }

  test('アドレスの Sheet を求め、アドレスを替えると前の Sheet を見せない', async () => {
    const file = await readFile();
    const { result, rerender } = renderHook(
      ({ address }) => usePublicSheet(file, address),
      { initialProps: { address: at(SHEET_A) } },
    );
    await waitFor(() => expect(result.current.kind).toBe('sheet'));
    if (result.current.kind !== 'sheet') throw new Error();
    expect(result.current.sheet.nodes.map((n) => n.content)).toEqual([
      'こんにちは',
    ]);

    rerender({ address: at(SHEET_B) });
    // 替えた直後の描画で A を出さない。上の絞り込み (`kind === 'sheet'`) を持ち越さないよう、読み直して比べる
    const current = () => result.current;
    expect(current().kind).toBe('loading');
    await waitFor(() => expect(current().kind).toBe('sheet'));
    const after = current();
    if (after.kind !== 'sheet') throw new Error();
    expect(after.sheet.name).toBe('B');
  });

  test('無い Sheet は missing', async () => {
    const file = await readFile();
    const { result } = renderHook(() =>
      usePublicSheet(
        file,
        at('cccccccc-1111-4111-8111-111111111111' as SheetId),
      ),
    );
    await waitFor(() => expect(result.current.kind).toBe('missing'));
  });

  test('File がまだ無ければ loading のまま', () => {
    const { result } = renderHook(() => usePublicSheet(null, at(SHEET_A)));
    expect(result.current.kind).toBe('loading');
  });
});
