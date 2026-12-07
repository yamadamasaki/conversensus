/**
 * 参照の graph node を置く: サイドバーの sheet を canvas へドラッグする (#347)
 *
 * サイドバーが載せるのは sheet の id だけ。落とした側は、**今開いている File の sheet の一覧**で引き直し、
 * 無ければ置かない。別の File の sheet を落とされても、指せるのは同じ File の sheet だけである
 * (指す先は SheetId だけで、File を持たない)。
 */

import {
  GRAPH_NODE_LABEL,
  type NodeId,
  SHEET_REF_PROPERTY,
  type SheetId,
  type SheetName,
} from '@conversensus/shared';
import { type GraphEvent, makeEventBase } from '../events/GraphEvent';
import { DEFAULT_NODE_STYLE } from '../nodeGeometry';
import { font } from '../theme';

/** ドラッグで運ぶ型。ほかの drop (画像のファイル) と取り違えない専用の型にする */
export const SHEET_DRAG_MIME = 'application/x-conversensus-sheet';

/**
 * ドラッグの効果。`link` は使わない — Safari で、落としても受け付けられずに戻った (実機)。
 * 掴む側 (`effectAllowed`) と落とす側 (`dropEffect`) で同じ値にする
 */
export const SHEET_DRAG_EFFECT = 'copy';

/**
 * いまドラッグしている sheet。ドラッグは同じページの中で終わるので、dataTransfer に頼らずここにも控える —
 * Safari は独自の型を dragover の `types` に出さないことがあり、型だけでは sheet のドラッグと分からない
 */
let draggingSheet: SheetId | null = null;

/** サイドバーが掴んだときに呼ぶ */
export function beginSheetDrag(dataTransfer: DataTransfer, id: SheetId): void {
  draggingSheet = id;
  dataTransfer.setData(SHEET_DRAG_MIME, id);
  dataTransfer.effectAllowed = SHEET_DRAG_EFFECT;
}

/** ドラッグが終わったとき (落とした・やめた) に呼ぶ */
export function endSheetDrag(): void {
  draggingSheet = null;
}

/**
 * ドラッグしているのが sheet か (dragover では中身を読めないので、型か控えで見る)。ファイルを運んでいれば
 * 控えがあっても sheet とみなさない — dragend が来ずに控えが残っても、画像の drop を奪わない
 */
export function isSheetDrag(types: readonly string[]): boolean {
  if (types.includes(SHEET_DRAG_MIME)) return true;
  return draggingSheet !== null && !types.includes('Files');
}

/** 落とされた sheet の id。dataTransfer に無ければ控えから */
export function droppedSheetId(
  dataTransfer: Pick<DataTransfer, 'getData'>,
): string {
  return dataTransfer.getData(SHEET_DRAG_MIME) || (draggingSheet ?? '');
}

/** 落とされた sheet を、今の File の sheet の一覧で引く。一覧に無ければ undefined */
export function droppedSheet<S extends { id: SheetId }>(
  raw: string,
  sheets: readonly S[],
): S | undefined {
  return sheets.find((s) => s.id === raw.trim());
}

/**
 * 参照の graph node を足す event。本文には置いたときの名前を入れる — 畳み込みは sheet の名前で
 * 引き直すが、指す sheet が消えたときと、この機能を知らない版で開いたときに出る名前になる
 */
/** 名前を 1 行に収めるとき、node を広げてよい上限。これより長い名前は折り返し、その分だけ高くする */
const SHEET_REF_MAX_WIDTH = 320;
/** node の枠の左右の余白 (padding 12 × 2) と、見積もりの誤差の分 */
const SHEET_REF_CHROME_X = 32;
/** 本文 1 行の高さ (本文の字の大きさ × 行の高さ 1.5) */
const SHEET_REF_LINE_HEIGHT = Math.ceil(font.body * 1.5);
/** 全角の字 (CJK など) の幅。本文の字の大きさと同じ */
const WIDE_CHAR_WIDTH = font.body;
/** 半角の字の幅。proportional の字の平均より少し広く見積もる (切れるより余る方がよい) */
const NARROW_CHAR_WIDTH = font.body * 0.6;
/** これ以上の code point を全角と見なす (CJK の記号・かな・漢字・全角形) */
const WIDE_CODE_POINT = 0x2e80;

/**
 * 参照の graph node を置くときの大きさ (#347、UI レビュー v1.7.0 §2.1)。既定の大きさのままだと、
 * 長い Sheet の名前が切れて何を指すか分からない。
 *
 * fit (#440) は描いた DOM を測るが、置く前には DOM が無い。落とした後に fit すると event が 2 つになり、
 * undo を 2 回しないと置く前に戻らない。そこで**名前の字数から幅を見積もって**、置く event 1 つで決める。
 * 見積もりなので、ずれたら fit で合わせ直せる
 */
export function sheetRefNodeSize(name: SheetName): {
  width: number;
  height: number;
} {
  let textWidth = 0;
  for (const ch of name) {
    textWidth +=
      (ch.codePointAt(0) ?? 0) >= WIDE_CODE_POINT
        ? WIDE_CHAR_WIDTH
        : NARROW_CHAR_WIDTH;
  }
  const wanted = Math.ceil(textWidth) + SHEET_REF_CHROME_X;
  const width = Math.min(
    SHEET_REF_MAX_WIDTH,
    Math.max(DEFAULT_NODE_STYLE.width, wanted),
  );
  const lines = Math.max(
    1,
    Math.ceil(textWidth / (width - SHEET_REF_CHROME_X)),
  );
  return {
    width,
    height: DEFAULT_NODE_STYLE.height + (lines - 1) * SHEET_REF_LINE_HEIGHT,
  };
}

export function sheetRefNodeEvent(
  target: { id: SheetId; name: SheetName },
  position: { x: number; y: number },
): GraphEvent {
  const nodeId = crypto.randomUUID() as NodeId;
  // 座標が数でなければ原点に置く。React Flow が寸法を測れていないと、画面の座標からの変換が NaN を返し、
  // NaN の位置の op は検査で batch ごと送れなくなる (変更が失われる)
  const at =
    Number.isFinite(position.x) && Number.isFinite(position.y)
      ? position
      : { x: 0, y: 0 };
  return {
    ...makeEventBase('structure'),
    type: 'NODE_ADDED',
    nodeId,
    data: {
      id: nodeId,
      content: target.name,
      label: GRAPH_NODE_LABEL,
      properties: { [SHEET_REF_PROPERTY]: target.id },
    },
    layout: { nodeId, ...at, ...sheetRefNodeSize(target.name) },
  };
}
