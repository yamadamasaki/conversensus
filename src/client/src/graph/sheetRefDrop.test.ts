import { describe, expect, test } from 'bun:test';
import {
  GRAPH_NODE_LABEL,
  SHEET_REF_PROPERTY,
  type SheetId,
} from '@conversensus/shared';
import { graphEventToOps } from '../events/toUnified';
import {
  beginSheetDrag,
  droppedSheet,
  droppedSheetId,
  endSheetDrag,
  isSheetDrag,
  SHEET_DRAG_EFFECT,
  SHEET_DRAG_MIME,
  sheetRefNodeEvent,
} from './sheetRefDrop';

const ONE = '00000000-0000-4000-8000-000000000001' as SheetId;
const TWO = '00000000-0000-4000-8000-000000000002' as SheetId;
const SHEETS = [
  { id: ONE, name: 'User Interface' },
  { id: TWO, name: 'ATProto' },
];

describe('isSheetDrag', () => {
  test('sheet の型を運んでいるときだけ真 (画像のファイルの drop と取り違えない)', () => {
    expect(isSheetDrag([SHEET_DRAG_MIME])).toBe(true);
    expect(isSheetDrag(['Files'])).toBe(false);
    expect(isSheetDrag([])).toBe(false);
  });

  test('🔴 型が見えなくても、サイドバーが掴んだ控えで sheet と分かる (Safari)。ファイルの drop は奪わない', () => {
    // Safari は独自の型を dragover の types に出さないことがあり、canvas が drop を受け付けずに戻った
    const dataTransfer = { setData: () => {}, effectAllowed: 'all' };
    beginSheetDrag(dataTransfer as unknown as DataTransfer, ONE);
    expect(dataTransfer.effectAllowed).toBe(SHEET_DRAG_EFFECT);
    expect(isSheetDrag([])).toBe(true);
    expect(droppedSheetId({ getData: () => '' })).toBe(ONE);
    expect(isSheetDrag(['Files'])).toBe(false);
    endSheetDrag();
    expect(isSheetDrag([])).toBe(false);
    expect(droppedSheetId({ getData: () => '' })).toBe('');
  });
});

describe('droppedSheet', () => {
  test('今の File の sheet の一覧で引く。無ければ undefined (別の File の sheet は指せない)', () => {
    expect(droppedSheet(TWO, SHEETS)).toEqual({ id: TWO, name: 'ATProto' });
    expect(droppedSheet(` ${ONE}\n`, SHEETS)?.id).toBe(ONE);
    expect(
      droppedSheet('99999999-9999-4999-8999-999999999999', SHEETS),
    ).toBeUndefined();
    expect(droppedSheet('', SHEETS)).toBeUndefined();
  });
});

describe('sheetRefNodeEvent', () => {
  test('指す sheet を system の property に持ち、置いたときの名前と label graph の node を、落とした所に足す', () => {
    const event = sheetRefNodeEvent(
      { id: TWO, name: 'ATProto' },
      { x: 10, y: 20 },
    );
    if (event.type !== 'NODE_ADDED') throw new Error('NODE_ADDED でない');
    expect(event.data).toMatchObject({
      content: 'ATProto',
      label: GRAPH_NODE_LABEL,
      properties: { [SHEET_REF_PROPERTY]: TWO },
    });
    expect(event.layout).toMatchObject({ x: 10, y: 20 });
  });

  test('op は node.add と位置の node.setLayout の 2 つ (新しい op の種類は足さない)', () => {
    const event = sheetRefNodeEvent(
      { id: ONE, name: 'User Interface' },
      { x: 0, y: 0 },
    );
    expect(graphEventToOps(event).map((op) => op.kind)).toEqual([
      'node.add',
      'node.setLayout',
    ]);
  });

  test('🔴 座標が数でなければ原点に置く (NaN の位置の op は batch ごと送れなくなる)', () => {
    const event = sheetRefNodeEvent(
      { id: ONE, name: 'User Interface' },
      { x: Number.NaN, y: Number.POSITIVE_INFINITY },
    );
    if (event.type !== 'NODE_ADDED') throw new Error('NODE_ADDED でない');
    expect(event.layout).toMatchObject({ x: 0, y: 0 });
  });
});
