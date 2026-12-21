import {
  applyPropertyChanges,
  diffProperties,
  type Properties,
} from '@conversensus/shared';
import type { Edge, Node } from '@xyflow/react';
import {
  applyLayoutFits,
  recalculateParentBounds,
  toFlowEdges,
  toFlowNodes,
  withNodeSize,
} from '../graphTransform';
import type { GraphEvent } from './GraphEvent';

type Ends = { source: string; target: string };

/** 両端の node の組が同じか (向きは問わない) */
function sameEnds(a: Ends, b: Ends): boolean {
  return (
    (a.source === b.source && a.target === b.target) ||
    (a.source === b.target && a.target === b.source)
  );
}

export function applyEvent(
  event: GraphEvent,
  nodes: Node[],
  edges: Edge[],
): { nodes: Node[]; edges: Edge[] } {
  switch (event.type) {
    case 'NODE_ADDED':
      return {
        nodes: [
          ...nodes,
          toFlowNodes([event.data], event.layout ? [event.layout] : [])[0],
        ],
        edges,
      };

    case 'NODE_DELETED':
      return {
        nodes: nodes.filter((n) => n.id !== event.nodeId),
        edges: edges.filter(
          (e) => e.source !== event.nodeId && e.target !== event.nodeId,
        ),
      };

    case 'EDGE_ADDED':
      return {
        nodes,
        edges: [
          ...edges,
          toFlowEdges(
            [event.data],
            event.edgeLayout ? [event.edgeLayout] : [],
          )[0],
        ],
      };

    case 'EDGE_DELETED':
      return {
        nodes,
        edges: edges.filter((e) => e.id !== event.edgeId),
      };

    case 'EDGE_RECONNECTED':
      return {
        nodes,
        edges: edges.map((e) =>
          e.id === event.edgeId
            ? {
                ...e,
                source: event.to.source,
                target: event.to.target,
                sourceHandle: event.to.sourceHandle ?? null,
                targetHandle: event.to.targetHandle ?? null,
                // 端の node が変わらない (向きの入れ替え・接続点だけの変更) なら、label の位置は保つ
                ...(!sameEnds(event.from, event.to) && {
                  data: { ...e.data, labelOffsetX: 0, labelOffsetY: 0 },
                }),
              }
            : e,
        ),
      };

    case 'NODE_REPARENTED': {
      // 親 group を広げた分 (#250) を先に当てる。無ければ (古い undo の履歴) 下の
      // recalculateParentBounds が広げる
      const withUpdated = applyLayoutFits(
        nodes.map((n) =>
          n.id !== event.nodeId
            ? n
            : {
                ...n,
                parentId: event.newParentId,
                position: event.newPosition,
              },
        ),
        event.fitted,
      );
      if (!event.newParentId) {
        return { nodes: recalculateParentBounds(withUpdated), edges };
      }
      const parentIdx = withUpdated.findIndex(
        (n) => n.id === event.newParentId,
      );
      const nodeIdx = withUpdated.findIndex((n) => n.id === event.nodeId);
      if (nodeIdx > parentIdx) {
        return { nodes: recalculateParentBounds(withUpdated), edges };
      }
      // ノードが親より前にある場合、親の直後に移動する
      const node = withUpdated[nodeIdx];
      const withoutNode = withUpdated.filter((n) => n.id !== event.nodeId);
      const newParentIdx = withoutNode.findIndex(
        (n) => n.id === event.newParentId,
      );
      withoutNode.splice(newParentIdx + 1, 0, node);
      return { nodes: recalculateParentBounds(withoutNode), edges };
    }

    case 'NODES_GROUPED': {
      const parentNode = toFlowNodes(
        [event.parentData],
        [event.parentLayout],
      )[0];
      const childMap = new Map(event.children.map((c) => [c.nodeId, c]));
      const updatedNodes = nodes.map((n) => {
        const child = childMap.get(n.id as typeof event.parentId);
        if (!child) return n;
        return {
          ...n,
          parentId: event.parentId,
          selected: false,
          position: child.innerPosition,
        };
      });
      const firstChildIdx = updatedNodes.findIndex((n) =>
        childMap.has(n.id as typeof event.parentId),
      );
      const insertAt = firstChildIdx >= 0 ? firstChildIdx : 0;
      return {
        nodes: [
          ...updatedNodes.slice(0, insertAt),
          parentNode,
          ...updatedNodes.slice(insertAt),
        ],
        edges,
      };
    }

    case 'NODES_UNGROUPED': {
      const childMap = new Map(event.children.map((c) => [c.nodeId, c]));
      const group = nodes.find((n) => n.id === event.parentId);
      return {
        nodes: nodes
          .filter((n) => n.id !== event.parentId)
          .map((n) => {
            const child = childMap.get(n.id as typeof event.parentId);
            if (child) {
              return {
                ...n,
                parentId: child.outerParentId,
                position: child.outerPosition,
              };
            }
            // 不変条件: 消えるグループを指したままのノード (孤児) を残さない。
            // イベントに載っていない子も, グループの位置ぶんずらして一段上へ移す
            if (!group || n.parentId !== event.parentId) return n;
            return {
              ...n,
              parentId: group.parentId,
              position: {
                x: n.position.x + group.position.x,
                y: n.position.y + group.position.y,
              },
            };
          }),
        edges,
      };
    }

    // 復元と貼り付けは「ノードとエッジをまとめて足す」点で同じ操作である
    case 'NODES_RESTORED':
    case 'NODES_PASTED': {
      const newNodes = toFlowNodes(event.nodes, event.layouts);
      const newEdges = toFlowEdges(event.edges, event.edgeLayouts);
      return {
        nodes: [...nodes.map((n) => ({ ...n, selected: false })), ...newNodes],
        edges: [...edges, ...newEdges],
      };
    }

    // 削除と貼り付けの取り消しは「指定した id をまとめて消す」点で同じ操作である
    case 'NODES_DELETED':
    case 'NODES_PASTED_UNDO': {
      const nodeIdSet = new Set(event.nodeIds as string[]);
      const edgeIdSet = new Set(event.edgeIds as string[]);
      return {
        nodes: nodes.filter((n) => !nodeIdSet.has(n.id)),
        edges: edges.filter((e) => !edgeIdSet.has(e.id)),
      };
    }

    case 'NODE_CONTENT_CHANGED':
      return {
        nodes: nodes.map((n) =>
          n.id === event.nodeId
            ? { ...n, data: { ...n.data, content: event.to } }
            : n,
        ),
        edges,
      };

    case 'NODE_LABEL_CHANGED':
      return {
        nodes: nodes.map((n) =>
          n.id === event.nodeId
            ? {
                ...n,
                data: {
                  ...n.data,
                  label: event.to,
                  ...(event.translation && {
                    properties: {
                      ...(n.data.properties as Properties | undefined),
                      [event.translation.name]: event.translation.to,
                    },
                  }),
                },
              }
            : n,
        ),
        edges,
      };

    case 'EDGE_RELABELED':
      return {
        nodes,
        edges: edges.map((e) =>
          e.id === event.edgeId
            ? {
                ...e,
                label: event.to,
                ...(event.translation && {
                  data: {
                    ...e.data,
                    properties: {
                      ...(e.data?.properties as Properties | undefined),
                      [event.translation.name]: event.translation.to,
                    },
                  },
                }),
              }
            : e,
        ),
      };

    case 'NODE_MOVED':
      // group の中で動かしてはみ出したら、親を広げる (#250)。以前は親を変えたときと
      // 大きさを変えたときだけ広げていた
      return {
        nodes: recalculateParentBounds(
          applyLayoutFits(
            nodes.map((n) =>
              n.id === event.nodeId ? { ...n, position: event.to } : n,
            ),
            event.fitted,
          ),
        ),
        edges,
      };

    case 'NODE_RESIZED':
      return {
        nodes: recalculateParentBounds(
          applyLayoutFits(
            nodes.map((n) =>
              n.id === event.nodeId ? withNodeSize(n, event.to) : n,
            ),
            event.fitted,
          ),
        ),
        edges,
      };

    case 'NODES_ARRANGED':
      return {
        nodes: recalculateParentBounds(applyLayoutFits(nodes, event.boxes)),
        edges,
      };

    case 'EDGE_STYLE_CHANGED':
      return {
        nodes,
        edges: edges.map((e) =>
          e.id === event.edgeId
            ? { ...e, data: { ...e.data, ...event.to } }
            : e,
        ),
      };

    case 'NODE_STYLE_CHANGED': {
      const { width, height } = event.to;
      return {
        nodes: nodes.map((n) =>
          n.id === event.nodeId
            ? {
                ...n,
                style: {
                  ...n.style,
                  ...(width !== undefined ? { width } : {}),
                  ...(height !== undefined ? { height } : {}),
                },
              }
            : n,
        ),
        edges,
      };
    }

    case 'EDGE_LABEL_MOVED':
      return {
        nodes,
        edges: edges.map((e) =>
          e.id === event.edgeId
            ? {
                ...e,
                data: {
                  ...e.data,
                  labelOffsetX: event.to.offsetX,
                  labelOffsetY: event.to.offsetY,
                },
              }
            : e,
        ),
      };

    // **from → to の差分を当てる (`to` で丸ごと置き換えない)。**
    //
    // ここと op-log の projection が違う畳み込みをすると、画面には残るのにリロードすると
    // 消える、という食い違いになる (`deepse/reports/review_2026-08-11_ana116-image.md` R4)。
    // op はプロパティ 1 つを単位にした `node.setProperty` に落ちるので (ANA-208)、
    // ローカルもキー単位で当てて揃える — **同じ `diffProperties` を通す**のがその担保である。
    //
    // `to` に**置き換え後の全体**を載せる発行元の約束は変わらない。差分はここで採る。
    case 'NODE_PROPERTIES_CHANGED':
      return {
        nodes: nodes.map((n) =>
          n.id === event.nodeId
            ? {
                ...n,
                data: {
                  ...n.data,
                  properties: applyPropertyChanges(
                    n.data.properties as Properties | undefined,
                    diffProperties(event.from, event.to),
                  ),
                },
              }
            : n,
        ),
        edges,
      };

    // node 側と**同じ規則で畳む** (step2 Phase 4 Q0)。ここが no-op だった間、edge の
    // プロパティ変更は op-log に載るのに画面へ出なかった — リロードすると現れる、という
    // 食い違いである (R4 が node 側で潰した不変条件の、edge 側の取りこぼし)。
    //
    // **step1 の設計段階で発見され、宣言されたまま落ちていた穴である**
    // (`deepse/spikes/o3-report.md` の「Phase 1 に引き継ぐ課題」4 — 他の 4 件は
    // 解決済み)。発行元が 1 つも無かったので誰も踏まずに残った。property editor が
    // edge のプロパティを編集可能にするので、ここで塞ぐ。
    case 'EDGE_PROPERTIES_CHANGED':
      return {
        nodes,
        edges: edges.map((e) =>
          e.id === event.edgeId
            ? {
                ...e,
                data: {
                  ...e.data,
                  properties: applyPropertyChanges(
                    e.data?.properties as Properties | undefined,
                    diffProperties(event.from, event.to),
                  ),
                },
              }
            : e,
        ),
      };

    default:
      return { nodes, edges };
  }
}
