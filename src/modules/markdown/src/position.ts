/**
 * 兄弟の順序: 図の上の位置 (#348 Q7)
 *
 * 上から下へ、同じ段 (段の最初の node との縦の差が `ROW_BAND_PX` 以内) は左から右へ、それでも並べば node id。
 * **必ず同じ結果になる** (同じ graph からはいつも同じ文書)。位置の無い node は最後に id の順。
 *
 * 比べるのは兄弟どうしだけである。group の要素は親からの相対座標だが、兄弟は同じ親を持つのでそのまま比べてよい。
 * edge で引く子は group に入っていない node (`outline.ts` の規則 1) なので、座標は Sheet の上の絶対座標になる。
 */

import type { GraphNode, NodeId, Sheet } from '@conversensus/shared';

/** 同じ段とみなす縦の差。node の高さ (CSKG で 180 前後) より小さく、手で揃えたずれ (数十) より大きく */
export const ROW_BAND_PX = 100;

type Point = { x: number; y: number };

function compareId(a: NodeId, b: NodeId): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

export function byPosition(
  nodes: readonly GraphNode[],
  sheet: Pick<Sheet, 'layouts'>,
): GraphNode[] {
  const pointOf = new Map<NodeId, Point>();
  for (const l of sheet.layouts ?? []) {
    if (typeof l.x === 'number' && typeof l.y === 'number') {
      pointOf.set(l.nodeId, { x: l.x, y: l.y });
    }
  }
  const placed = nodes
    .flatMap((node) => {
      const p = pointOf.get(node.id);
      return p ? [{ node, p }] : [];
    })
    .sort((a, b) => a.p.y - b.p.y || compareId(a.node.id, b.node.id));
  const unplaced = nodes
    .filter((n) => !pointOf.has(n.id))
    .sort((a, b) => compareId(a.id, b.id));

  // 段に分ける: 上から順に、段の最初の node から ROW_BAND_PX 以内を同じ段に
  const rows: (typeof placed)[] = [];
  for (const item of placed) {
    const row = rows.at(-1);
    if (row && item.p.y - row[0].p.y <= ROW_BAND_PX) row.push(item);
    else rows.push([item]);
  }
  return [
    ...rows.flatMap((row) =>
      row
        .sort((a, b) => a.p.x - b.p.x || compareId(a.node.id, b.node.id))
        .map((item) => item.node),
    ),
    ...unplaced,
  ];
}
