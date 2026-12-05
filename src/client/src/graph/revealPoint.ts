import type { Edge, Node } from '@xyflow/react';
import { absolutePositionOf, type Position } from './coords';

export type RevealElementKind = 'node' | 'edge';

/**
 * 検索の結果の 1 件を画面の中央に寄せるときの、寄せ先 (flow の絶対座標) を求める。
 *
 * - node はその中心。group の中の node の `position` は**親からの相対座標**なので、
 *   祖先をたどって絶対座標に直す (#442: 相対座標のまま寄せて、別の場所が中央に出ていた)
 * - edge は座標を持たないので、**始点の node** の中心
 *
 * 見つからなければ undefined (寄せない)。
 */
export function revealPointOf(
  kind: RevealElementKind,
  id: string,
  nodes: Node[],
  edges: Edge[],
): Position | undefined {
  const nodeId = kind === 'node' ? id : edges.find((e) => e.id === id)?.source;
  const target = nodes.find((n) => n.id === nodeId);
  if (!target) return undefined;
  const { x, y } = absolutePositionOf(target, nodes);
  return {
    x: x + (target.measured?.width ?? 0) / 2,
    y: y + (target.measured?.height ?? 0) / 2,
  };
}
