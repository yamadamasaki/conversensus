/**
 * node の近傍 (#441・#439): ある node から何段かの edge でつながる node を、段ごとの木で返す。
 *
 * 画面のつながりのダイアログ (#441) と agent の `read_node` (#439) が同じものを求めるので、
 * ここに 1 つだけ置く (計画 `deepse/plans/cskg-tools-2.md` §1)。
 *
 * - edge は**向きを問わず**たどり、向き (出る `out`・入る `in`) を結果に残す
 * - 幅優先にたどるので、node は**最も近い段**で展開される。一度展開した node は二度展開しない (輪で止まる)
 * - edge は**一度だけ**出す。A → B を A の下に出したら、B の下に「A から入る」を重ねて出さない
 * - すでに出た node への edge (輪・平行な edge・自己ループ) は行として出すが、その先は展開しない
 * - group の親子は edge ではないのでたどらない。group の中の node も普通の node として出る
 */

import type { EdgeId, GraphEdge, GraphNode, NodeId, Sheet } from '../schemas';

/** edge をどちら向きにたどったか。`out` は基点から出る edge、`in` は基点へ入る edge */
export type NeighborDirection = 'out' | 'in';

/** 近傍の木の 1 行: 親 (または基点) から `edge` でつながる `node` と、その先 */
export type NeighborStep = {
  edge: GraphEdge;
  direction: NeighborDirection;
  /** edge の相手。自己ループなら基点そのもの */
  node: GraphNode;
  /** `node` から先の段。展開しない行 (すでに出た node・最後の段) では空 */
  children: NeighborStep[];
};

/**
 * `sheet` の中で `nodeId` から `depth` 段までの近傍。基点が Sheet に無い・`depth` が 1 未満なら空。
 * 端が Sheet に無い edge (壊れた edge) は飛ばす。行の並びは Sheet の edge の並びに従う
 */
export function neighborhood(
  sheet: Sheet,
  nodeId: NodeId,
  depth: number,
): NeighborStep[] {
  const nodes = new Map(sheet.nodes.map((n) => [n.id, n]));
  if (!nodes.has(nodeId) || depth < 1) return [];

  const roots: NeighborStep[] = [];
  const seen = new Set<NodeId>([nodeId]);
  const usedEdges = new Set<EdgeId>();
  /** この段で展開する node と、その行を足す先 */
  let frontier: { id: NodeId; steps: NeighborStep[] }[] = [
    { id: nodeId, steps: roots },
  ];

  for (let level = 1; level <= depth && frontier.length > 0; level++) {
    const next: typeof frontier = [];
    for (const { id, steps } of frontier) {
      for (const edge of sheet.edges) {
        if (usedEdges.has(edge.id)) continue;
        const direction: NeighborDirection | undefined =
          edge.source === id ? 'out' : edge.target === id ? 'in' : undefined;
        if (!direction) continue;
        const partnerId = direction === 'out' ? edge.target : edge.source;
        const partner = nodes.get(partnerId);
        if (!partner) continue;
        usedEdges.add(edge.id);
        const step: NeighborStep = {
          edge,
          direction,
          node: partner,
          children: [],
        };
        steps.push(step);
        // 初めて出た node だけを次の段で展開する (最後の段の node は展開しない)
        if (!seen.has(partnerId)) {
          seen.add(partnerId);
          if (level < depth) next.push({ id: partnerId, steps: step.children });
        }
      }
    }
    frontier = next;
  }
  return roots;
}
