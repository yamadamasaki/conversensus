import type {
  EdgeId,
  EdgeLayout,
  EdgePathType,
  GraphEdge,
  GraphNode,
  NodeId,
  NodeLayout,
} from '@conversensus/shared';
import { type Edge, MarkerType, type Node } from '@xyflow/react';
import {
  DEFAULT_NODE_STYLE,
  GROUP_PADDING,
  GROUP_TITLE_HEIGHT,
} from './nodeGeometry';
import { color } from './theme';

export { DEFAULT_NODE_STYLE, GROUP_PADDING, GROUP_TITLE_HEIGHT };
export const GROUP_NODE_TYPE = 'group' as const; // GraphNode.nodeType (データモデル)
export const IMAGE_NODE_TYPE = 'image' as const;
export const RF_GROUP_NODE_TYPE = 'groupNode' as const; // React Flow の node.type
export const RF_IMAGE_NODE_TYPE = 'imageNode' as const;
export const PNG_EXPORT_WIDTH = 1920;
export const PNG_EXPORT_HEIGHT = 1080;
export const PNG_EXPORT_MIN_ZOOM = 0.5;
export const PNG_EXPORT_MAX_ZOOM = 2;
export const PNG_EXPORT_PADDING = 0.1;
export const DEFAULT_EDGE_PATH_TYPE = 'bezier' as const;

export function toFlowNodes(
  nodes: GraphNode[],
  layouts: NodeLayout[] = [],
  addedNodeIds?: Set<string>,
  updatedNodeIds?: Set<string>,
): Node[] {
  const layoutMap = new Map(layouts.map((l) => [l.nodeId as string, l]));
  const result = nodes.map((n) => {
    const layout = layoutMap.get(n.id) ?? {
      nodeId: n.id as NodeId,
      x: 0,
      y: 0,
    };
    const diffType: 'add' | 'update' | undefined = addedNodeIds?.has(n.id)
      ? 'add'
      : updatedNodeIds?.has(n.id)
        ? 'update'
        : undefined;
    return {
      id: n.id,
      position: {
        x: layout.x ?? 0,
        y: layout.y ?? 0,
      },
      data: {
        // **React Flow の data のキーは `content` である** (step2 Phase 5 P0)。
        // かつて `label` だったが、入っているのは最初から本文だった。Phase 5 で
        // node に本物の label (template の種別名) が入るので、語を空けてある
        content: n.content,
        // **`label` は種別名である** (Phase 5)。P0 で本文を `content` に移し、
        // ここが空いた。template が当たっていないシートでは undefined のまま
        ...(n.label !== undefined ? { label: n.label } : {}),
        diffType,
        ...(n.properties ? { properties: n.properties } : {}),
      },
      type:
        n.nodeType === GROUP_NODE_TYPE
          ? RF_GROUP_NODE_TYPE
          : n.nodeType === IMAGE_NODE_TYPE
            ? RF_IMAGE_NODE_TYPE
            : 'editableNode',
      parentId: n.parentId,
      style:
        layout.width !== undefined || layout.height !== undefined
          ? { width: layout.width, height: layout.height }
          : DEFAULT_NODE_STYLE,
    };
  });

  // ReactFlow は親ノードが子ノードより前方に並ぶことを要求するためトポロジカルソート
  const sorted: Node[] = [];
  const remaining = new Map(result.map((n) => [n.id, n]));
  const placed = new Set<string>();

  for (const n of result) {
    if (!n.parentId) {
      sorted.push(n);
      placed.add(n.id);
      remaining.delete(n.id);
    }
  }

  let progress = true;
  while (remaining.size > 0 && progress) {
    progress = false;
    for (const [id, n] of remaining) {
      if (n.parentId && placed.has(n.parentId)) {
        sorted.push(n);
        placed.add(id);
        remaining.delete(id);
        progress = true;
      }
    }
  }
  sorted.push(...remaining.values()); // 循環参照などで残ったものを末尾に追加

  return sorted;
}

export function toFlowEdges(
  edges: GraphEdge[],
  edgeLayouts: EdgeLayout[] = [],
  addedEdgeIds?: Set<string>,
  updatedEdgeIds?: Set<string>,
): Edge[] {
  const layoutMap = new Map(edgeLayouts.map((l) => [l.edgeId as string, l]));
  return edges.map((e) => {
    const layout = layoutMap.get(e.id);
    const added = addedEdgeIds?.has(e.id) ?? false;
    const updated = updatedEdgeIds?.has(e.id) ?? false;
    const diffType: 'add' | 'update' | undefined = added
      ? 'add'
      : updated
        ? 'update'
        : undefined;
    return {
      id: e.id,
      source: e.source,
      target: e.target,
      sourceHandle: layout?.sourceHandle,
      targetHandle: layout?.targetHandle,
      label: e.label,
      type: 'editableLabel',
      markerEnd: { type: MarkerType.ArrowClosed },
      style: diffType
        ? {
            stroke: diffType === 'add' ? color.diffAdd : color.diffUpdate,
            strokeWidth: 3,
          }
        : undefined,
      data: {
        pathType: layout?.pathType ?? DEFAULT_EDGE_PATH_TYPE,
        labelOffsetX: layout?.labelOffsetX ?? 0,
        labelOffsetY: layout?.labelOffsetY ?? 0,
        // template の種別 (Phase 5)。**label の編集を止める根拠**になる —
        // toulmin の edge は種類もラベルも変更できない (仕様 OnMutation)
        ...(e.properties ? { properties: e.properties } : {}),
        diffType,
      },
    };
  });
}

// React Flow boundary: ids are plain strings, cast to branded types
export function fromFlowNodes(nodes: Node[]): {
  nodes: GraphNode[];
  layouts: NodeLayout[];
} {
  const graphNodes: GraphNode[] = nodes.map((n) => ({
    id: n.id as NodeId,
    content: String(n.data.content ?? ''),
    ...(n.data.label !== undefined ? { label: String(n.data.label) } : {}),
    ...(n.type === RF_GROUP_NODE_TYPE ? { nodeType: GROUP_NODE_TYPE } : {}),
    ...(n.type === RF_IMAGE_NODE_TYPE ? { nodeType: IMAGE_NODE_TYPE } : {}),
    ...(n.parentId ? { parentId: n.parentId as NodeId } : {}),
    ...(n.data?.properties
      ? { properties: n.data.properties as Record<string, unknown> }
      : {}),
  }));

  const layouts: NodeLayout[] = nodes.map((n) => ({
    nodeId: n.id as NodeId,
    x: n.position.x,
    y: n.position.y,
    width: n.style?.width as number | string | undefined,
    height: n.style?.height as number | string | undefined,
  }));

  return { nodes: graphNodes, layouts };
}

/**
 * node の大きさを替える。大きさは **`style` だけ**に持たせる (op-log から組み直した node と同じ形)。
 *
 * React Flow の `NodeResizer` は手で縮めると node の `width`/`height` を直に書き、そちらが `style` より
 * 優先される。残すと、後から `style` で替えた大きさ (fit・undo・group の広がり) が画面に出ず、
 * 再読み込みするまで手で変えた大きさのままになる (#440 の実機で発覚)。だからここで消す
 */
export function withNodeSize(
  node: Node,
  size: { width?: number; height?: number },
): Node {
  const { width: _width, height: _height, ...rest } = node;
  return {
    ...rest,
    style: { ...node.style, width: size.width, height: size.height },
  };
}

/**
 * 親 group を広げた分 (#250, `LayoutFit`) を node に当てる。置き場所はそのまま、大きさは
 * 持っているときだけ替える
 */
export function applyLayoutFits(
  nodes: Node[],
  fits:
    | readonly {
        nodeId: string;
        to: { x: number; y: number; width?: number; height?: number };
      }[]
    | undefined,
): Node[] {
  if (!fits || fits.length === 0) return nodes;
  const byId = new Map(fits.map((f) => [f.nodeId, f.to]));
  return nodes.map((node) => {
    const box = byId.get(node.id);
    if (!box) return node;
    const moved = { ...node, position: { x: box.x, y: box.y } };
    return box.width !== undefined || box.height !== undefined
      ? withNodeSize(moved, box)
      : moved;
  });
}

// 子ノードが親ノードの境界をはみ出している場合, 親を拡大して全ての子を包む
export function recalculateParentBounds(nodes: Node[]): Node[] {
  const childrenByParent = new Map<string, Node[]>();
  for (const node of nodes) {
    if (node.parentId) {
      const list = childrenByParent.get(node.parentId) ?? [];
      list.push(node);
      childrenByParent.set(node.parentId, list);
    }
  }

  type Adjustment = {
    dx: number;
    dy: number;
    newWidth: number;
    newHeight: number;
  };
  const adjustments = new Map<string, Adjustment>();

  for (const [parentId, children] of childrenByParent) {
    const parent = nodes.find((n) => n.id === parentId);
    if (!parent) continue;

    const parentWidth = Math.max(
      Number(parent.style?.width ?? 0),
      Number(parent.measured?.width ?? 0),
    );
    const parentHeight = Math.max(
      Number(parent.style?.height ?? 0),
      Number(parent.measured?.height ?? 0),
    );

    const minChildX = Math.min(...children.map((c) => c.position.x));
    const minChildY = Math.min(...children.map((c) => c.position.y));
    const maxChildX = Math.max(
      ...children.map(
        (c) =>
          c.position.x +
          Number(
            c.measured?.width ?? c.style?.width ?? DEFAULT_NODE_STYLE.width,
          ),
      ),
    );
    const maxChildY = Math.max(
      ...children.map(
        (c) =>
          c.position.y +
          Number(
            c.measured?.height ?? c.style?.height ?? DEFAULT_NODE_STYLE.height,
          ),
      ),
    );

    const leftOverflow = Math.max(0, GROUP_PADDING - minChildX);
    const topOverflow = Math.max(
      0,
      GROUP_TITLE_HEIGHT + GROUP_PADDING - minChildY,
    );
    const newWidth = Math.max(
      parentWidth,
      maxChildX + GROUP_PADDING + leftOverflow,
    );
    const newHeight = Math.max(
      parentHeight,
      maxChildY + GROUP_PADDING + topOverflow,
    );

    if (
      leftOverflow === 0 &&
      topOverflow === 0 &&
      newWidth === parentWidth &&
      newHeight === parentHeight
    )
      continue;

    adjustments.set(parentId, {
      dx: leftOverflow,
      dy: topOverflow,
      newWidth,
      newHeight,
    });
  }

  if (adjustments.size === 0) return nodes;

  return nodes.map((node) => {
    const adj = adjustments.get(node.id);
    if (adj) {
      return withNodeSize(
        {
          ...node,
          position: {
            x: node.position.x - adj.dx,
            y: node.position.y - adj.dy,
          },
        },
        { width: adj.newWidth, height: adj.newHeight },
      );
    }
    if (node.parentId) {
      const padj = adjustments.get(node.parentId);
      if (padj) {
        return {
          ...node,
          position: {
            x: node.position.x + padj.dx,
            y: node.position.y + padj.dy,
          },
        };
      }
    }
    return node;
  });
}

// 選択ノードと、それら間のエッジを収集する
// グループノードが選択されている場合, 子孫ノードも再帰的に含める
export function collectCopyData(
  nodes: Node[],
  edges: Edge[],
): { nodes: Node[]; edges: Edge[] } {
  const selected = nodes.filter((n) => n.selected);
  if (selected.length === 0) return { nodes: [], edges: [] };

  const includedIds = new Set(selected.map((n) => n.id));

  const addDescendants = (parentId: string) => {
    for (const node of nodes) {
      if (node.parentId === parentId && !includedIds.has(node.id)) {
        includedIds.add(node.id);
        addDescendants(node.id);
      }
    }
  };

  for (const node of selected) {
    if (node.type === RF_GROUP_NODE_TYPE) {
      addDescendants(node.id);
    }
  }

  const includedNodes = nodes.filter((n) => includedIds.has(n.id));
  const relatedEdges = edges.filter(
    (e) => includedIds.has(e.source) && includedIds.has(e.target),
  );
  return { nodes: includedNodes, edges: relatedEdges };
}

// クリップボードのノード/エッジから新しい UUID・オフセット位置でペーストデータを生成する
export function buildPastedData(
  clipboard: { nodes: Node[]; edges: Edge[] },
  offset: number,
): { nodes: Node[]; edges: Edge[] } {
  const idMap = new Map<string, string>(
    clipboard.nodes.map((n) => [n.id, crypto.randomUUID()]),
  );

  const mappedNodes: Node[] = clipboard.nodes.map((n) => {
    const newParentId = n.parentId ? idMap.get(n.parentId) : undefined;
    // 親がコピーセット内にある子ノードは相対座標のままオフセット不要
    const applyOffset = !newParentId;
    return {
      ...n,
      id: idMap.get(n.id) as string,
      parentId: newParentId,
      selected: true,
      position: {
        x: n.position.x + (applyOffset ? offset : 0),
        y: n.position.y + (applyOffset ? offset : 0),
      },
    };
  });

  // React Flow は親ノードを子ノードより前に並べる必要があるため,
  // parentId が解決済みの順にトポロジカルソートする
  const sorted: Node[] = [];
  const remaining = [...mappedNodes];
  const addedIds = new Set<string>();
  while (remaining.length > 0) {
    const idx = remaining.findIndex(
      (n) => !n.parentId || addedIds.has(n.parentId),
    );
    if (idx === -1) break; // 循環がある場合は残りをそのまま追加
    const [node] = remaining.splice(idx, 1);
    sorted.push(node);
    addedIds.add(node.id);
  }
  sorted.push(...remaining);

  const edges: Edge[] = clipboard.edges.map((e) => ({
    ...e,
    id: crypto.randomUUID(),
    source: idMap.get(e.source) as string,
    target: idMap.get(e.target) as string,
  }));

  return { nodes: sorted, edges };
}

export function fromFlowEdges(edges: Edge[]): {
  edges: GraphEdge[];
  edgeLayouts: EdgeLayout[];
} {
  const graphEdges: GraphEdge[] = edges.map((e) => ({
    id: e.id as EdgeId,
    source: e.source as NodeId,
    target: e.target as NodeId,
    label: typeof e.label === 'string' ? e.label : undefined,
    ...(e.data?.properties
      ? { properties: e.data.properties as Record<string, unknown> }
      : {}),
  }));

  const edgeLayouts: EdgeLayout[] = edges.map((e) => ({
    edgeId: e.id as EdgeId,
    sourceHandle: e.sourceHandle ?? undefined,
    targetHandle: e.targetHandle ?? undefined,
    pathType: (e.data?.pathType as EdgePathType | undefined) ?? undefined,
    labelOffsetX: (e.data?.labelOffsetX as number | undefined) || undefined,
    labelOffsetY: (e.data?.labelOffsetY as number | undefined) || undefined,
  }));

  return { edges: graphEdges, edgeLayouts };
}

// --- ゴーストノード/エッジ変換（削除予定表示用） ---

const GHOST_OPACITY = 0.55;

export function toFlowAndGhostNodes(
  nodes: GraphNode[],
  layouts: NodeLayout[],
  deletedNodes: GraphNode[],
  deletedLayouts: NodeLayout[],
  addedNodeIds?: Set<string>,
  updatedNodeIds?: Set<string>,
): Node[] {
  const active = toFlowNodes(nodes, layouts, addedNodeIds, updatedNodeIds);
  const ghosts = toFlowNodes(deletedNodes, deletedLayouts).map((n) => ({
    ...n,
    id: `ghost-${n.id}`,
    data: { ...n.data, ghost: true },
    style: { ...n.style, opacity: GHOST_OPACITY },
    draggable: false,
    selectable: false,
    // ghost は「もう存在しないノード」なので、ここを端点にエッジを引かせない。
    // React Flow で接続を止めるのは connectable であって selectable ではない。
    // ハンドル自体は消さない — ghost エッジの端点として座標が要るため (ANA-121)。
    connectable: false,
  }));
  return [...active, ...ghosts];
}

export function toFlowAndGhostEdges(
  edges: GraphEdge[],
  edgeLayouts: EdgeLayout[],
  deletedEdges: GraphEdge[],
  deletedLayouts: EdgeLayout[],
  deletedNodeIds: Set<string>,
  addedEdgeIds?: Set<string>,
  updatedEdgeIds?: Set<string>,
): Edge[] {
  const active = toFlowEdges(edges, edgeLayouts, addedEdgeIds, updatedEdgeIds);
  const ghosts = toFlowEdges(deletedEdges, deletedLayouts).map((e) => ({
    ...e,
    id: `ghost-${e.id}`,
    source: deletedNodeIds.has(e.source) ? `ghost-${e.source}` : e.source,
    target: deletedNodeIds.has(e.target) ? `ghost-${e.target}` : e.target,
    data: { ...e.data, ghost: true },
    style: {
      ...e.style,
      stroke: color.borderStrong,
      strokeDasharray: '5 5',
      opacity: GHOST_OPACITY,
    },
    markerEnd: undefined,
    selectable: false,
    focusable: false,
    deletable: false,
    reconnectable: false,
  }));
  return [...active, ...ghosts];
}
