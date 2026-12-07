import { describe, expect, test } from 'bun:test';
import fc from 'fast-check';
import {
  EdgeIdSchema,
  type FileId,
  FileIdSchema,
  NodeIdSchema,
  type Sheet,
  SheetIdSchema,
} from '../schemas';
import { GRAPH_NODE_LABEL } from './derivedNode';
import { projectFile } from './project';
import {
  isVanishedSheetRef,
  resolveSheetRefs,
  SHEET_REF_PROPERTY,
  sheetRefOf,
} from './sheetRef';
import { type Batch, BatchIdSchema, type Op } from './unified';

const FILE = FileIdSchema.parse(
  '00000000-0000-4000-8000-00000000f11e',
) as FileId;
/** 参照の graph node を置く sheet (目次) */
const INDEX = SheetIdSchema.parse('00000000-0000-4000-8000-0000000000aa');
/** 指す先の sheet のプール。**小さくする** — 作る・改名・消す・作り直すが同じ sheet に重なる */
const TARGETS = [
  SheetIdSchema.parse('00000000-0000-4000-8000-000000000001'),
  SheetIdSchema.parse('00000000-0000-4000-8000-000000000002'),
] as const;
const [T1, T2] = TARGETS;
const REF = NodeIdSchema.parse('00000000-0000-4000-8000-00000000a001');
const PLAIN = NodeIdSchema.parse('00000000-0000-4000-8000-00000000b001');
const EDGE = EdgeIdSchema.parse('00000000-0000-4000-8000-00000000e001');

let n = 0;
const nextId = () =>
  BatchIdSchema.parse(
    `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`,
  );
const fileBatch = (clock: number, ops: Op[]): Batch => ({
  id: nextId(),
  actor: 'a#dev',
  clock,
  seq: clock,
  deps: {},
  timestamp: clock,
  ops,
});
const inIndex = (clock: number, ops: Op[]): Batch => ({
  ...fileBatch(clock, ops),
  sheetId: INDEX,
});

/** 目次と指す先の sheet を作り、目次に T1 への参照と、それに繋がるふつうの node を置く (clock 1〜4) */
const base = (): Batch[] => [
  fileBatch(1, [{ kind: 'sheet.create', target: INDEX, name: '目次' }]),
  fileBatch(2, [{ kind: 'sheet.create', target: T1, name: '一' }]),
  inIndex(3, [
    {
      kind: 'node.add',
      target: REF,
      content: '一',
      properties: { [SHEET_REF_PROPERTY]: T1 },
    },
    { kind: 'node.add', target: PLAIN, content: 'メモ' },
  ]),
  inIndex(4, [{ kind: 'edge.add', target: EDGE, source: PLAIN, dest: REF }]),
];

const indexOf = (batches: Batch[]): Sheet => {
  const sheet = projectFile(batches, FILE).sheets.find((s) => s.id === INDEX);
  if (!sheet) throw new Error('目次が無い');
  return sheet;
};
const refOf = (sheet: Sheet) => sheet.nodes.find((node) => node.id === REF);

describe('sheetRefOf', () => {
  test('参照の graph node なら SheetId、そうでなければ undefined', () => {
    expect(sheetRefOf({ properties: { [SHEET_REF_PROPERTY]: T1 } })).toBe(T1);
    expect(sheetRefOf({ properties: {} })).toBeUndefined();
    expect(sheetRefOf({})).toBeUndefined();
    // 空文字と文字列でない値は参照にしない (壊れた値で開けない node を作らない)
    expect(sheetRefOf({ properties: { [SHEET_REF_PROPERTY]: '' } })).toBe(
      undefined,
    );
    expect(sheetRefOf({ properties: { [SHEET_REF_PROPERTY]: 1 } })).toBe(
      undefined,
    );
  });
});

describe('参照の graph node (projectFile)', () => {
  test('名前は指す sheet から引き、label は graph', () => {
    const ref = refOf(indexOf(base()));
    expect(ref?.content).toBe('一');
    expect(ref?.label).toBe(GRAPH_NODE_LABEL);
  });

  test('sheet を改名すると、参照の名前も変わる', () => {
    const ref = refOf(
      indexOf([
        ...base(),
        fileBatch(5, [{ kind: 'sheet.setName', target: T1, name: '改名' }]),
      ]),
    );
    expect(ref?.content).toBe('改名');
  });

  test('🔴 setContent・setLabel は効かない (名前の正は sheet の 1 か所)', () => {
    const ref = refOf(
      indexOf([
        ...base(),
        inIndex(5, [
          { kind: 'node.setContent', target: REF, content: '書き換え' },
          { kind: 'node.setLabel', target: REF, label: '別の種別' },
        ]),
      ]),
    );
    expect(ref?.content).toBe('一');
    expect(ref?.label).toBe(GRAPH_NODE_LABEL);
  });

  test('🔴 指す sheet が消えても、node と edge は残る (名前は置いたときのもの)', () => {
    const sheet = indexOf([
      ...base(),
      fileBatch(5, [{ kind: 'sheet.setName', target: T1, name: '改名' }]),
      fileBatch(6, [{ kind: 'sheet.remove', target: T1 }]),
    ]);
    expect(refOf(sheet)?.content).toBe('一');
    expect(sheet.edges.map((e) => e.id)).toEqual([EDGE]);
  });

  test('node.remove で消える (sheet は消えない — 消すのは参照だけ)', () => {
    const file = projectFile(
      [...base(), inIndex(5, [{ kind: 'node.remove', target: REF }])],
      FILE,
    );
    const sheet = file.sheets.find((s) => s.id === INDEX);
    expect(sheet && refOf(sheet)).toBeUndefined();
    expect(file.sheets.some((s) => s.id === T1)).toBe(true);
  });

  test('ふつうの node はそのまま (label も content も触らない)', () => {
    const plain = indexOf(base()).nodes.find((node) => node.id === PLAIN);
    expect(plain?.content).toBe('メモ');
    expect(plain?.label).toBeUndefined();
  });
});

describe('isVanishedSheetRef', () => {
  test('指す sheet が一覧に無いときだけ真。参照でない node は偽', () => {
    const ref = { properties: { [SHEET_REF_PROPERTY]: T1 } };
    expect(isVanishedSheetRef(ref, [{ id: T1 }])).toBe(false);
    expect(isVanishedSheetRef(ref, [{ id: T2 }])).toBe(true);
    expect(isVanishedSheetRef({}, [])).toBe(false);
  });
});

describe('resolveSheetRefs', () => {
  test('参照の graph node が無ければ、同じ sheet をそのまま返す (画面が同一性で描き直しを省ける)', () => {
    const sheet: Sheet = {
      id: INDEX,
      name: '目次',
      nodes: [{ id: PLAIN, content: 'メモ' }],
      edges: [],
    };
    expect(resolveSheetRefs(sheet, [{ id: T1, name: '一' }])).toBe(sheet);
  });
});

describe('性質', () => {
  /**
   * 指す先の sheet への操作の列。改名・消す・作り直すを、小さなプールの sheet に重ねる
   */
  const arbStep = fc.oneof(
    fc.record({
      kind: fc.constant('rename' as const),
      target: fc.constantFrom(...TARGETS),
      name: fc.constantFrom('一', '二', '三'),
    }),
    fc.record({
      kind: fc.constant('remove' as const),
      target: fc.constantFrom(...TARGETS),
    }),
    fc.record({
      kind: fc.constant('create' as const),
      target: fc.constantFrom(...TARGETS),
      name: fc.constantFrom('一', '二', '三'),
    }),
  );
  type Step = typeof arbStep extends fc.Arbitrary<infer S> ? S : never;
  const toOp = (step: Step): Op =>
    step.kind === 'rename'
      ? { kind: 'sheet.setName', target: step.target, name: step.name }
      : step.kind === 'remove'
        ? { kind: 'sheet.remove', target: step.target }
        : { kind: 'sheet.create', target: step.target, name: step.name };

  test('∀ sheet の操作列. 参照の名前は、指す sheet が在ればその今の名前で、無ければ node と edge が残る', () => {
    fc.assert(
      fc.property(fc.array(arbStep, { maxLength: 12 }), (steps) => {
        const batches = [
          ...base(),
          ...steps.map((step, i) => fileBatch(5 + i, [toOp(step)])),
        ];
        const file = projectFile(batches, FILE);
        const index = file.sheets.find((s) => s.id === INDEX);
        const ref = index && refOf(index);
        const target = file.sheets.find((s) => s.id === T1);
        expect(ref?.label).toBe(GRAPH_NODE_LABEL);
        if (target) expect(ref?.content).toBe(target.name);
        else expect(ref?.content).toBe('一');
        expect(index?.edges.map((e) => e.id)).toEqual([EDGE]);
      }),
    );
  });

  test('∀ 一覧. 解いた結果をもう一度解いても変わらない (冪等)', () => {
    fc.assert(
      fc.property(
        fc.subarray([...TARGETS]),
        fc.constantFrom('一', '二'),
        (present, name) => {
          const sheets = present.map((id) => ({ id, name }));
          const once = resolveSheetRefs(indexOf(base()), sheets);
          expect(resolveSheetRefs(once, sheets)).toEqual(once);
        },
      ),
    );
  });
});
