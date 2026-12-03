/**
 * edge の label の重なり順
 *
 * React Flow は edge の線 (svg) を、group の中の node に繋がるときに group より上へ持ち上げる
 * (`@xyflow/system` の `getElevatedEdgeZIndex`)。ところが label は `EdgeLabelRenderer` の別の層に
 * 描かれ、重なり順を持たない。そのため group の中の edge は、**線は見えるのに label は group の
 * 背景に隠れる**。label に線と同じ重なり順を付けてそろえる。
 *
 * 線の重なり順は edge の部品に渡されないので、同じ規則をここで計算する
 * (`zIndexMode` は既定の `'basic'`、edge 自身の `zIndex` は使っていないので 0)。
 */

/** 重なり順を決めるのに要る、端の node の性質 (`InternalNode` の一部) */
export type EdgeEndForZIndex = {
  parentId?: string;
  selected?: boolean;
  internals: { z: number };
};

/**
 * 選んだ edge を一番上に描くか (#410)。`<ReactFlow elevateEdgesOnSelect>` と label の計算の両方がこれを読む。
 * 片方だけ変えると、線と label の重なり順がずれる
 */
export const ELEVATE_EDGES_ON_SELECT = true;

/** 選んだ edge を持ち上げる量。React Flow と同じ値 */
const SELECTED_EDGE_ELEVATION = 1000;

/**
 * edge の線と同じ重なり順を返す。
 *
 * - 端が group の中の node (parentId を持つ) なら、その node の重なり順まで持ち上げる
 * - 選んでいれば (`elevateOnSelect` のとき) さらに上へ。選んだ node に繋がる edge も持ち上げる
 */
export function edgeLabelZIndex({
  source,
  target,
  selected,
  elevateOnSelect,
}: {
  source: EdgeEndForZIndex | undefined;
  target: EdgeEndForZIndex | undefined;
  selected: boolean;
  elevateOnSelect: boolean;
}): number {
  const edgeZ = elevateOnSelect && selected ? SELECTED_EDGE_ELEVATION : 0;
  const endZ = (end: EdgeEndForZIndex | undefined): number =>
    end && (end.parentId || (elevateOnSelect && end.selected))
      ? end.internals.z
      : 0;
  return edgeZ + Math.max(endZ(source), endZ(target));
}
