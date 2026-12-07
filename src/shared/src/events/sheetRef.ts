/**
 * 参照の graph node (#347)
 *
 * metagraph の graph node は File の sheet の一覧から**導出**する (`derivedNode.ts`)。全 sheet が
 * 自動で出る作りなので、ふつうの sheet にそのまま持ち込むと、どの sheet にも全 sheet が並ぶ。
 * ふつうの sheet では、利用者が**置いた分だけ**出る graph node を使う (用途: sub-aspect の sheet への目次)。
 *
 * - 置くのは今の `node.add`。指す先を system property {@link SHEET_REF_PROPERTY} に持つ。op の種類は足さない
 * - **名前 (content) と label は畳み込みの後で sheet から引く** ({@link resolveSheetRefs})。名前の正は
 *   sheet の 1 か所。この node への `node.setContent`・`node.setLabel` は効かない
 * - 指す sheet が消えたら、node と edge は残す。利用者が置いて edge を張ったものなので、黙って消さない。
 *   content は op-log にある最後の値 (置いたときの名前) のまま
 *
 * 印に `DERIVED_FROM_SHEET_PROPERTY` を使い回さないのは、metagraph の導き直し (`refreshDerivedNodes`)・
 * 並べ (`placeDerivedNodes`)・取り込み (`localStore.importFile`) がそれを「導出 node」の意味で読むからである。
 * 使い回すと、置いた node が導き直しで消える
 */

import type { GraphNode, Sheet, SheetId } from '../schemas';
import { GRAPH_NODE_LABEL } from './derivedNode';
import { SYSTEM_PROPERTY_PREFIX } from './properties';
import type { PropertyName } from './unified';

/** 参照の graph node が指す sheet (同じ File の SheetId) を載せるプロパティ */
export const SHEET_REF_PROPERTY: PropertyName = `${SYSTEM_PROPERTY_PREFIX}sheetRef`;

/** 参照の graph node なら指す SheetId、そうでなければ undefined */
export function sheetRefOf(
  node: Pick<GraphNode, 'properties'>,
): SheetId | undefined {
  const value = node.properties?.[SHEET_REF_PROPERTY];
  return typeof value === 'string' && value !== ''
    ? (value as SheetId)
    : undefined;
}

/**
 * 参照の graph node の名前と label を、**いまの sheet の一覧**から引き直す。
 *
 * 畳み込み (`projectFile`) の後と、画面が sheet の一覧を変えた後 (自分の書き込みでは projection
 * し直さない) の両方で呼ぶ。参照の graph node が無ければ同じ sheet をそのまま返す。
 *
 * - 指す sheet が在れば: content = その名前、label = `graph`
 * - 消えていれば: label = `graph`、content は今の値のまま (置いたときの名前)
 */
export function resolveSheetRefs(
  sheet: Sheet,
  sheets: readonly { id: SheetId; name: string }[],
): Sheet {
  if (!sheet.nodes.some((n) => sheetRefOf(n) !== undefined)) return sheet;
  const nameOf = new Map(sheets.map((s) => [s.id, s.name]));
  return {
    ...sheet,
    nodes: sheet.nodes.map((node) => {
      const ref = sheetRefOf(node);
      if (ref === undefined) return node;
      return {
        ...node,
        label: GRAPH_NODE_LABEL,
        content: nameOf.get(ref) ?? node.content,
      };
    }),
  };
}

/** 参照の graph node が指す sheet が、いまの一覧に無いか */
export function isVanishedSheetRef(
  node: Pick<GraphNode, 'properties'>,
  sheets: readonly { id: SheetId }[],
): boolean {
  const ref = sheetRefOf(node);
  return ref !== undefined && !sheets.some((s) => s.id === ref);
}
