import { describe, expect, it } from 'bun:test';
import type {
  EdgeId,
  GraphEdge,
  GraphNode,
  NodeId,
  NodeLayout,
} from '@conversensus/shared';
import { type Edge, MarkerType, type Node } from '@xyflow/react';
import { applyEvent } from './applyEvent';
import type { GraphEvent } from './GraphEvent';
import { invertEvent } from './invertEvent';

// テスト用イベントベース (id/timestamp は固定値)
const base = { id: 'evt', timestamp: 0 } as const;

// --- フィクスチャ ---

const n1: Node = {
  id: 'n1',
  position: { x: 10, y: 20 },
  data: { content: 'ノード1' },
  type: 'editableNode',
};
const n2: Node = {
  id: 'n2',
  position: { x: 100, y: 200 },
  data: { content: 'ノード2' },
  type: 'editableNode',
};
const e1: Edge = {
  id: 'e1',
  source: 'n1',
  target: 'n2',
  type: 'editableLabel',
  data: { pathType: 'bezier', labelOffsetX: 5, labelOffsetY: 10 },
};

const graphNode: GraphNode = {
  id: 'n3' as NodeId,
  content: 'ノード3',
};
const graphNodeLayout: NodeLayout = {
  nodeId: 'n3' as NodeId,
  x: 50,
  y: 60,
};
const graphEdge: GraphEdge = {
  id: 'e2' as EdgeId,
  source: 'n1' as NodeId,
  target: 'n2' as NodeId,
  label: 'ラベル',
};

// --- structure イベント ---

describe('NODE_ADDED', () => {
  it('ノードを末尾に追加する', () => {
    const event: GraphEvent = {
      ...base,
      category: 'structure',
      type: 'NODE_ADDED',
      nodeId: graphNode.id,
      data: graphNode,
      layout: graphNodeLayout,
    };
    const { nodes, edges } = applyEvent(event, [n1, n2], [e1]);
    expect(nodes).toHaveLength(3);
    expect(nodes[2]).toMatchObject({
      id: 'n3',
      position: { x: 50, y: 60 },
      data: { content: 'ノード3' },
    });
    expect(edges).toHaveLength(1);
  });
});

describe('NODE_DELETED', () => {
  it('ノードと接続するエッジを削除する', () => {
    const event: GraphEvent = {
      ...base,
      category: 'structure',
      type: 'NODE_DELETED',
      nodeId: 'n1' as NodeId,
      data: graphNode,
    };
    const { nodes, edges } = applyEvent(event, [n1, n2], [e1]);
    expect(nodes).toHaveLength(1);
    expect(nodes[0].id).toBe('n2');
    // n1 に接続する e1 も削除される
    expect(edges).toHaveLength(0);
  });

  it('接続のないノードを削除してもエッジは残る', () => {
    const e2: Edge = {
      id: 'e2',
      source: 'n2',
      target: 'n2',
      type: 'editableLabel',
      data: {},
    };
    const event: GraphEvent = {
      ...base,
      category: 'structure',
      type: 'NODE_DELETED',
      nodeId: 'n1' as NodeId,
      data: graphNode,
    };
    const { edges } = applyEvent(event, [n1, n2], [e2]);
    expect(edges).toHaveLength(1);
  });
});

describe('EDGE_ADDED', () => {
  it('エッジを末尾に追加する', () => {
    const event: GraphEvent = {
      ...base,
      category: 'structure',
      type: 'EDGE_ADDED',
      edgeId: graphEdge.id,
      data: graphEdge,
    };
    const { nodes, edges } = applyEvent(event, [n1, n2], [e1]);
    expect(edges).toHaveLength(2);
    expect(edges[1]).toMatchObject({
      id: 'e2',
      source: 'n1',
      target: 'n2',
      label: 'ラベル',
      markerEnd: { type: MarkerType.ArrowClosed },
    });
    expect(nodes).toHaveLength(2);
  });
});

describe('EDGE_DELETED', () => {
  it('指定エッジを削除する', () => {
    const event: GraphEvent = {
      ...base,
      category: 'structure',
      type: 'EDGE_DELETED',
      edgeId: 'e1' as EdgeId,
      data: graphEdge,
    };
    const { nodes, edges } = applyEvent(event, [n1, n2], [e1]);
    expect(edges).toHaveLength(0);
    expect(nodes).toHaveLength(2);
  });
});

describe('EDGE_RECONNECTED', () => {
  it('別の node へ繋ぎ替えると、接続先を更新し labelOffset をリセットする', () => {
    const event: GraphEvent = {
      ...base,
      category: 'structure',
      type: 'EDGE_RECONNECTED',
      edgeId: 'e1' as EdgeId,
      from: { source: 'n1' as NodeId, target: 'n2' as NodeId },
      to: {
        source: 'n1' as NodeId,
        target: 'n3' as NodeId,
        sourceHandle: 'source-top',
      },
    };
    const { edges } = applyEvent(event, [n1, n2], [e1]);
    expect(edges[0]).toMatchObject({
      source: 'n1',
      target: 'n3',
      sourceHandle: 'source-top',
      data: { labelOffsetX: 0, labelOffsetY: 0 },
    });
  });

  it('向きの入れ替え (#480) では、property も label の位置も保つ', () => {
    const edge = {
      ...e1,
      data: {
        ...e1.data,
        labelOffsetX: 30,
        labelOffsetY: -10,
        properties: { note: 'x' },
      },
    };
    const event: GraphEvent = {
      ...base,
      category: 'structure',
      type: 'EDGE_RECONNECTED',
      edgeId: 'e1' as EdgeId,
      from: { source: 'n1' as NodeId, target: 'n2' as NodeId },
      to: { source: 'n2' as NodeId, target: 'n1' as NodeId },
    };
    const { edges } = applyEvent(event, [n1, n2], [edge]);
    expect(edges[0]).toMatchObject({
      id: 'e1',
      source: 'n2',
      target: 'n1',
      data: {
        labelOffsetX: 30,
        labelOffsetY: -10,
        properties: { note: 'x' },
      },
    });
  });
});

describe('NODES_GROUPED', () => {
  it('親ノードを挿入し子ノードの parentId と位置を更新する', () => {
    const parentData: GraphNode = {
      id: 'parent' as NodeId,
      content: 'グループ',
      nodeType: 'group',
    };
    const parentLayout: NodeLayout = {
      nodeId: 'parent' as NodeId,
      x: 0,
      y: 0,
      width: 200,
      height: 200,
    };
    const event: GraphEvent = {
      ...base,
      category: 'structure',
      type: 'NODES_GROUPED',
      parentId: 'parent' as NodeId,
      parentData,
      parentLayout,
      children: [
        {
          nodeId: 'n1' as NodeId,
          outerParentId: undefined,
          outerPosition: { x: 10, y: 20 },
          innerPosition: { x: 30, y: 40 },
        },
      ],
    };
    const { nodes } = applyEvent(event, [n1, n2], []);
    // 親が n1 の前に挿入される
    expect(nodes[0].id).toBe('parent');
    const child = nodes.find((n) => n.id === 'n1');
    expect(child?.parentId).toBe('parent');
    expect(child?.position).toEqual({ x: 30, y: 40 });
    expect(child?.selected).toBe(false);
  });
});

describe('NODES_UNGROUPED', () => {
  it('親ノードを削除し子ノードの位置と parentId を元に戻す', () => {
    const parentNode: Node = {
      id: 'parent',
      position: { x: 0, y: 0 },
      data: { content: 'グループ' },
      type: 'groupNode',
    };
    const childNode: Node = {
      ...n1,
      parentId: 'parent',
      position: { x: 30, y: 40 },
    };
    const parentData: GraphNode = {
      id: 'parent' as NodeId,
      content: 'グループ',
      nodeType: 'group',
    };
    const parentLayout: NodeLayout = {
      nodeId: 'parent' as NodeId,
      x: 0,
      y: 0,
    };
    const event: GraphEvent = {
      ...base,
      category: 'structure',
      type: 'NODES_UNGROUPED',
      parentId: 'parent' as NodeId,
      parentData,
      parentLayout,
      children: [
        {
          nodeId: 'n1' as NodeId,
          outerParentId: undefined,
          outerPosition: { x: 10, y: 20 },
          innerPosition: { x: 30, y: 40 },
        },
      ],
    };
    const { nodes } = applyEvent(event, [parentNode, childNode, n2], []);
    expect(nodes.find((n) => n.id === 'parent')).toBeUndefined();
    const restored = nodes.find((n) => n.id === 'n1');
    expect(restored?.parentId).toBeUndefined();
    expect(restored?.position).toEqual({ x: 10, y: 20 });
  });

  // グループの位置を (0,0) にしないのは, 相対座標と絶対座標を取り違える実装が
  // (0,0) では両者が一致してしまい, テストをすり抜けるためである
  it('解除 → undo → redo で子の parentId と位置が往復して一致する', () => {
    const parentNode: Node = {
      id: 'parent',
      position: { x: 500, y: 500 },
      data: { content: 'グループ' },
      type: 'groupNode',
    };
    const childNode: Node = {
      ...n1,
      parentId: 'parent',
      position: { x: 30, y: 40 },
    };
    const event: GraphEvent = {
      ...base,
      category: 'structure',
      type: 'NODES_UNGROUPED',
      parentId: 'parent' as NodeId,
      parentData: {
        id: 'parent' as NodeId,
        content: 'グループ',
        nodeType: 'group',
      },
      parentLayout: { nodeId: 'parent' as NodeId, x: 500, y: 500 },
      children: [
        {
          nodeId: 'n1' as NodeId,
          outerParentId: undefined,
          // 子の絶対座標 = グループ (500,500) + 相対 (30,40)
          outerPosition: { x: 530, y: 540 },
          innerPosition: { x: 30, y: 40 },
        },
      ],
    };

    const ungrouped = applyEvent(event, [parentNode, childNode], []);
    const undone = applyEvent(invertEvent(event), ungrouped.nodes, []);
    const redone = applyEvent(
      invertEvent(invertEvent(event)),
      undone.nodes,
      [],
    );

    // undo: グループが戻り, 子はグループから見た相対座標に戻る
    const afterUndo = undone.nodes.find((n) => n.id === 'n1');
    expect(afterUndo?.parentId).toBe('parent');
    expect(afterUndo?.position).toEqual({ x: 30, y: 40 });
    expect(undone.nodes.find((n) => n.id === 'parent')?.position).toEqual({
      x: 500,
      y: 500,
    });

    // redo: 解除直後と同じ状態に戻る
    const afterRedo = redone.nodes.find((n) => n.id === 'n1');
    expect(afterRedo?.parentId).toBeUndefined();
    expect(afterRedo?.position).toEqual({ x: 530, y: 540 });
    expect(redone.nodes.find((n) => n.id === 'parent')).toBeUndefined();
  });

  // 不変条件: 消えた親を指したままのノード (孤児) を残さない。
  // 孤児の相対座標は React Flow では未定義動作で, ANA-111 / ANA-112 の原因である
  it('children に載っていない子が居ても孤児を残さない', () => {
    const parentNode: Node = {
      id: 'parent',
      position: { x: 0, y: 0 },
      data: { content: 'グループ' },
      type: 'groupNode',
    };
    const listed: Node = {
      ...n1,
      parentId: 'parent',
      position: { x: 5, y: 5 },
    };
    const unlisted: Node = {
      ...n2,
      parentId: 'parent',
      position: { x: 7, y: 7 },
    };
    const event: GraphEvent = {
      ...base,
      category: 'structure',
      type: 'NODES_UNGROUPED',
      parentId: 'parent' as NodeId,
      parentData: {
        id: 'parent' as NodeId,
        content: 'グループ',
        nodeType: 'group',
      },
      parentLayout: { nodeId: 'parent' as NodeId, x: 0, y: 0 },
      children: [
        {
          nodeId: 'n1' as NodeId,
          outerParentId: undefined,
          outerPosition: { x: 5, y: 5 },
          innerPosition: { x: 5, y: 5 },
        },
      ],
    };

    const { nodes } = applyEvent(event, [parentNode, listed, unlisted], []);

    const ids = new Set(nodes.map((n) => n.id));
    for (const n of nodes) {
      expect(n.parentId === undefined || ids.has(n.parentId)).toBe(true);
    }
  });
});

describe('NODE_REPARENTED', () => {
  const groupNode: Node = {
    id: 'group1',
    position: { x: 0, y: 0 },
    data: { content: 'グループ' },
    type: 'groupNode',
  };

  it('グループに入れる: parentId と position を更新し、親の後ろに並び替える', () => {
    // n1 (index 0) がグループ (index 1) より前にある状態でグループに入れる
    const event: GraphEvent = {
      ...base,
      category: 'structure',
      type: 'NODE_REPARENTED',
      nodeId: 'n1' as NodeId,
      oldParentId: undefined,
      newParentId: 'group1' as NodeId,
      oldPosition: { x: 10, y: 20 },
      // GROUP_PADDING=20, GROUP_TITLE_HEIGHT=30 のため x>=20, y>=50 の範囲で指定
      newPosition: { x: 30, y: 60 },
    };
    const { nodes } = applyEvent(event, [n1, groupNode], []);
    const updated = nodes.find((n) => n.id === 'n1');
    expect(updated?.parentId).toBe('group1');
    expect(updated?.position).toEqual({ x: 30, y: 60 });
    // 親 (group1) の後ろに n1 が来ること
    const groupIdx = nodes.findIndex((n) => n.id === 'group1');
    const nodeIdx = nodes.findIndex((n) => n.id === 'n1');
    expect(nodeIdx).toBeGreaterThan(groupIdx);
  });

  it('グループから出す: parentId を undefined に、position を絶対座標に更新する', () => {
    const childNode: Node = {
      ...n1,
      parentId: 'group1',
      position: { x: 15, y: 25 },
    };
    const event: GraphEvent = {
      ...base,
      category: 'structure',
      type: 'NODE_REPARENTED',
      nodeId: 'n1' as NodeId,
      oldParentId: 'group1' as NodeId,
      newParentId: undefined,
      oldPosition: { x: 15, y: 25 },
      newPosition: { x: 200, y: 300 },
    };
    const { nodes } = applyEvent(event, [groupNode, childNode], []);
    const updated = nodes.find((n) => n.id === 'n1');
    expect(updated?.parentId).toBeUndefined();
    expect(updated?.position).toEqual({ x: 200, y: 300 });
  });

  it('既にグループ内の場合は順序を変えない', () => {
    // groupNode (index 0) → n1 (index 1, parentId=group1) の順は正しい
    const childNode: Node = {
      ...n1,
      parentId: 'group1',
      position: { x: 5, y: 5 },
    };
    const anotherGroup: Node = {
      id: 'group2',
      position: { x: 200, y: 200 },
      data: { content: 'グループ2' },
      type: 'groupNode',
    };
    const event: GraphEvent = {
      ...base,
      category: 'structure',
      type: 'NODE_REPARENTED',
      nodeId: 'n1' as NodeId,
      oldParentId: 'group1' as NodeId,
      newParentId: 'group2' as NodeId,
      oldPosition: { x: 5, y: 5 },
      newPosition: { x: 10, y: 10 },
    };
    const { nodes } = applyEvent(
      event,
      [groupNode, childNode, anotherGroup],
      [],
    );
    const updated = nodes.find((n) => n.id === 'n1');
    expect(updated?.parentId).toBe('group2');
    const group2Idx = nodes.findIndex((n) => n.id === 'group2');
    const nodeIdx = nodes.findIndex((n) => n.id === 'n1');
    expect(nodeIdx).toBeGreaterThan(group2Idx);
  });
});

describe('NODES_DELETED / NODES_RESTORED', () => {
  const groupNode: Node = {
    id: 'group',
    position: { x: 100, y: 100 },
    data: { content: 'グループ' },
    type: 'groupNode',
    style: { width: 200, height: 200 },
  };
  const childNode: Node = {
    ...n1,
    parentId: 'group',
    position: { x: 5, y: 5 },
  };
  const edgeToChild: Edge = {
    id: 'e-child',
    source: 'n1',
    target: 'n2',
    type: 'editableLabel',
    data: {},
  };
  const event: GraphEvent = {
    ...base,
    category: 'structure',
    type: 'NODES_DELETED',
    nodeIds: ['group' as NodeId, 'n1' as NodeId],
    edgeIds: ['e-child' as EdgeId],
    nodes: [
      { id: 'group' as NodeId, content: 'グループ', nodeType: 'group' },
      { id: 'n1' as NodeId, content: 'ノード1', parentId: 'group' as NodeId },
    ],
    layouts: [
      { nodeId: 'group' as NodeId, x: 100, y: 100, width: 200, height: 200 },
      { nodeId: 'n1' as NodeId, x: 5, y: 5 },
    ],
    edges: [
      {
        id: 'e-child' as EdgeId,
        source: 'n1' as NodeId,
        target: 'n2' as NodeId,
      },
    ],
    edgeLayouts: [],
  };

  it('指定したノードとエッジをまとめて削除する', () => {
    const { nodes, edges } = applyEvent(
      event,
      [groupNode, childNode, n2],
      [edgeToChild],
    );

    expect(nodes.map((n) => n.id)).toEqual(['n2']);
    expect(edges).toHaveLength(0);
  });

  // 1 イベントにまとめているので undo も 1 回で済む。グループと子を別々のイベントに
  // すると、undo の途中で親の居ない子 (孤児) が現れてしまう
  it('undo で子とその親子関係・位置が 1 回で戻る', () => {
    const after = applyEvent(event, [groupNode, childNode, n2], [edgeToChild]);
    const restored = applyEvent(invertEvent(event), after.nodes, after.edges);

    const child = restored.nodes.find((n) => n.id === 'n1');
    expect(child?.parentId).toBe('group');
    expect(child?.position).toEqual({ x: 5, y: 5 });
    expect(restored.nodes.find((n) => n.id === 'group')?.position).toEqual({
      x: 100,
      y: 100,
    });
    expect(restored.edges.map((e) => e.id)).toEqual(['e-child']);

    const ids = new Set(restored.nodes.map((n) => n.id));
    for (const n of restored.nodes) {
      expect(n.parentId === undefined || ids.has(n.parentId)).toBe(true);
    }
  });
});

describe('NODES_PASTED', () => {
  it('既存ノードを非選択にして新規ノード/エッジを追加する', () => {
    const selectedN1: Node = { ...n1, selected: true };
    const event: GraphEvent = {
      ...base,
      category: 'structure',
      type: 'NODES_PASTED',
      nodes: [graphNode],
      layouts: [graphNodeLayout],
      edges: [graphEdge],
      edgeLayouts: [],
    };
    const { nodes, edges } = applyEvent(event, [selectedN1, n2], [e1]);
    expect(nodes).toHaveLength(3);
    expect(nodes[0].selected).toBe(false);
    expect(nodes[1].selected).toBe(false);
    expect(nodes[2].id).toBe('n3');
    expect(edges).toHaveLength(2);
  });
});

describe('NODES_PASTED_UNDO', () => {
  it('指定 ID のノード/エッジを削除する', () => {
    const event: GraphEvent = {
      ...base,
      category: 'structure',
      type: 'NODES_PASTED_UNDO',
      nodeIds: ['n2' as NodeId],
      edgeIds: ['e1' as EdgeId],
      nodes: [],
      layouts: [],
      edges: [],
      edgeLayouts: [],
    };
    const { nodes, edges } = applyEvent(event, [n1, n2], [e1]);
    expect(nodes).toHaveLength(1);
    expect(nodes[0].id).toBe('n1');
    expect(edges).toHaveLength(0);
  });
});

// --- content イベント ---

describe('NODE_CONTENT_CHANGED', () => {
  it('ノードの data.content を更新する', () => {
    const event: GraphEvent = {
      ...base,
      category: 'content',
      type: 'NODE_CONTENT_CHANGED',
      nodeId: 'n1' as NodeId,
      from: 'ノード1',
      to: '新しいラベル',
    };
    const { nodes } = applyEvent(event, [n1, n2], []);
    expect(nodes[0].data.content).toBe('新しいラベル');
    expect(nodes[1].data.content).toBe('ノード2');
  });
});

describe('NODE_LABEL_CHANGED (Phase 5 P4)', () => {
  it('ノードの data.label を更新し、data.content は触らない', () => {
    const event: GraphEvent = {
      ...base,
      category: 'content',
      type: 'NODE_LABEL_CHANGED',
      nodeId: 'n1' as NodeId,
      from: '',
      to: '主張',
    };
    const { nodes } = applyEvent(event, [n1, n2], []);
    expect(nodes[0].data.label).toBe('主張');
    expect(nodes[0].data.content).toBe('ノード1');
    expect(nodes[1].data.label).toBeUndefined();
  });

  it('一緒に書き換える訳があれば、その property も書き換える (ほかの property は残す)', () => {
    const withTranslations = {
      ...n1,
      data: {
        ...n1.data,
        label: '主張',
        properties: { 'label:ja': '主張', 'label:en': 'Claim' },
      },
    };
    const event: GraphEvent = {
      ...base,
      category: 'content',
      type: 'NODE_LABEL_CHANGED',
      nodeId: 'n1' as NodeId,
      from: '主張',
      to: '結論',
      translation: { name: 'label:ja', from: '主張', to: '結論' },
    };
    const { nodes } = applyEvent(event, [withTranslations, n2], []);
    expect(nodes[0].data.label).toBe('結論');
    expect(nodes[0].data.properties).toEqual({
      'label:ja': '結論',
      'label:en': 'Claim',
    });
  });
});

describe('EDGE_RELABELED', () => {
  it('エッジの label を更新する', () => {
    const event: GraphEvent = {
      ...base,
      category: 'content',
      type: 'EDGE_RELABELED',
      edgeId: 'e1' as EdgeId,
      from: '',
      to: 'エッジラベル',
    };
    const { edges } = applyEvent(event, [], [e1]);
    expect(edges[0].label).toBe('エッジラベル');
  });

  it('一緒に書き換える訳があれば、その property も書き換える', () => {
    const withTranslation = {
      ...e1,
      label: '支える',
      data: { properties: { 'label:ja': '支える', other: 1 } },
    };
    const event: GraphEvent = {
      ...base,
      category: 'content',
      type: 'EDGE_RELABELED',
      edgeId: 'e1' as EdgeId,
      from: '支える',
      to: '裏付ける',
      translation: { name: 'label:ja', from: '支える', to: '裏付ける' },
    };
    const { edges } = applyEvent(event, [], [withTranslation]);
    expect(edges[0].label).toBe('裏付ける');
    expect(edges[0].data?.properties).toEqual({
      'label:ja': '裏付ける',
      other: 1,
    });
  });
});

describe('NODE_PROPERTIES_CHANGED', () => {
  it('ノードの properties を更新する', () => {
    const event: GraphEvent = {
      ...base,
      category: 'content',
      type: 'NODE_PROPERTIES_CHANGED',
      nodeId: 'n1' as NodeId,
      from: {},
      to: { key: 'value' },
    };
    const { nodes } = applyEvent(event, [n1], []);
    expect(nodes[0].data.properties).toEqual({ key: 'value' });
    expect(nodes[0].data.content).toBe('ノード1'); // 他の data は保持
  });

  it('from が現在の properties と一致していれば to のとおりになる', () => {
    // 発行元は from/to に置き換え後の全体を載せる約束なので、通常はこの経路になる
    const n: Node = {
      ...n1,
      data: { ...n1.data, properties: { existing: true } },
    };
    const event: GraphEvent = {
      ...base,
      category: 'content',
      type: 'NODE_PROPERTIES_CHANGED',
      nodeId: 'n1' as NodeId,
      from: { existing: true },
      to: { added: 'yes' },
    };
    const { nodes } = applyEvent(event, [n], []);
    expect(nodes[0].data.properties).toEqual({ added: 'yes' });
  });

  it('from が知らないプロパティは残る (#208)', () => {
    // op は `node.setProperty` に落ちるので、projection は from が知らないプロパティを
    // 保つ。ここが `to` での丸ごと置換だと**ローカルでだけ消える**ことになり、
    // R4 で揃えた「画面と projection が一致する」不変条件が逆向きに破れる
    const n: Node = {
      ...n1,
      data: { ...n1.data, properties: { mine: 1, theirs: 2 } },
    };
    const event: GraphEvent = {
      ...base,
      category: 'content',
      type: 'NODE_PROPERTIES_CHANGED',
      nodeId: 'n1' as NodeId,
      from: { mine: 1 },
      to: { mine: 5 },
    };
    const { nodes } = applyEvent(event, [n], []);
    expect(nodes[0].data.properties).toEqual({ mine: 5, theirs: 2 });
  });

  it('to が空なら from にあったプロパティが消える (undo で効く)', () => {
    // 画像を貼った直後の undo は `to: {}` になる。差分が削除にならないと no-op になり、
    // 画面から画像が消えない
    const n: Node = {
      ...n1,
      data: { ...n1.data, properties: { image: { $type: 'blob' } } },
    };
    const event: GraphEvent = {
      ...base,
      category: 'content',
      type: 'NODE_PROPERTIES_CHANGED',
      nodeId: 'n1' as NodeId,
      from: { image: { $type: 'blob' } },
      to: {},
    };
    const { nodes } = applyEvent(event, [n], []);
    expect(nodes[0].data.properties).toEqual({});
  });
});

// --- layout イベント ---

describe('NODE_MOVED', () => {
  it('ノードの position を更新する', () => {
    const event: GraphEvent = {
      ...base,
      category: 'layout',
      type: 'NODE_MOVED',
      nodeId: 'n1' as NodeId,
      from: { x: 10, y: 20 },
      to: { x: 50, y: 60 },
    };
    const { nodes } = applyEvent(event, [n1, n2], []);
    expect(nodes[0].position).toEqual({ x: 50, y: 60 });
    expect(nodes[1].position).toEqual({ x: 100, y: 200 });
  });

  it('group の中で動かしてはみ出したら、親を広げる (#250)', () => {
    const g = {
      id: 'g',
      type: 'groupNode',
      position: { x: 0, y: 0 },
      data: {},
      style: { width: 300, height: 200 },
    };
    const c = {
      id: 'c',
      parentId: 'g',
      position: { x: 20, y: 50 },
      data: {},
      style: { width: 160, height: 80 },
    };
    const event: GraphEvent = {
      ...base,
      category: 'layout',
      type: 'NODE_MOVED',
      nodeId: 'c' as NodeId,
      from: { x: 20, y: 50 },
      to: { x: 400, y: 50 },
    };
    const { nodes } = applyEvent(event, [g, c], []);
    expect(Number(nodes[0].style?.width)).toBeGreaterThanOrEqual(400 + 160);
  });

  it('載っている広げた分 (fitted) を当てる (#250)', () => {
    const event: GraphEvent = {
      ...base,
      category: 'layout',
      type: 'NODE_MOVED',
      nodeId: 'n1' as NodeId,
      from: { x: 10, y: 20 },
      to: { x: 50, y: 60 },
      fitted: [
        {
          nodeId: 'n2' as NodeId,
          from: { x: 100, y: 200 },
          to: { x: 130, y: 200 },
        },
      ],
    };
    const { nodes } = applyEvent(event, [n1, n2], []);
    expect(nodes[1].position).toEqual({ x: 130, y: 200 });
  });
});

describe('NODE_RESIZED', () => {
  it('ノードの style の width/height を更新する', () => {
    const event: GraphEvent = {
      ...base,
      category: 'layout',
      type: 'NODE_RESIZED',
      nodeId: 'n1' as NodeId,
      from: { width: 160, height: 80 },
      to: { width: 240, height: 120 },
    };
    const { nodes } = applyEvent(event, [n1, n2], []);
    expect(nodes[0].style).toMatchObject({ width: 240, height: 120 });
    expect(nodes[1].style).toBeUndefined();
  });

  it('手で縮めた後の node (NodeResizer が width/height を直に書いた) にも効く (#440)', () => {
    // React Flow は node の width/height を style より優先する。残すと替えた大きさが画面に出ない
    const resizedByHand = { ...n1, width: 300, height: 200 };
    const event: GraphEvent = {
      ...base,
      category: 'layout',
      type: 'NODE_RESIZED',
      nodeId: 'n1' as NodeId,
      from: { width: 300, height: 200 },
      to: { width: 240, height: 120 },
    };
    const { nodes } = applyEvent(event, [resizedByHand, n2], []);
    expect(nodes[0].style).toMatchObject({ width: 240, height: 120 });
    expect(nodes[0].width).toBeUndefined();
    expect(nodes[0].height).toBeUndefined();
  });
});

// --- presentation イベント ---

describe('EDGE_STYLE_CHANGED', () => {
  it('エッジの data に style プロパティをマージする', () => {
    const event: GraphEvent = {
      ...base,
      category: 'layout',
      type: 'EDGE_STYLE_CHANGED',
      edgeId: 'e1' as EdgeId,
      from: { pathType: 'bezier' },
      to: { pathType: 'straight' },
    };
    const { edges } = applyEvent(event, [], [e1]);
    expect(edges[0].data?.pathType).toBe('straight');
    // 既存の data フィールドは保持される
    expect(edges[0].data?.labelOffsetX).toBe(5);
  });
});

describe('NODE_STYLE_CHANGED', () => {
  it('ノードの style にプロパティをマージする', () => {
    const styledNode: Node = { ...n1, style: { width: 160, height: 80 } };
    const event: GraphEvent = {
      ...base,
      category: 'presentation',
      type: 'NODE_STYLE_CHANGED',
      nodeId: 'n1' as NodeId,
      from: { nodeId: 'n1' as NodeId },
      to: { nodeId: 'n1' as NodeId, width: 200 },
    };
    const { nodes } = applyEvent(event, [styledNode], []);
    expect(nodes[0].style).toMatchObject({
      width: 200,
      height: 80,
    });
  });
});

describe('EDGE_LABEL_MOVED', () => {
  it('エッジの labelOffsetX/Y を更新する', () => {
    const event: GraphEvent = {
      ...base,
      category: 'layout',
      type: 'EDGE_LABEL_MOVED',
      edgeId: 'e1' as EdgeId,
      from: { offsetX: 5, offsetY: 10 },
      to: { offsetX: 30, offsetY: 40 },
    };
    const { edges } = applyEvent(event, [], [e1]);
    expect(edges[0].data?.labelOffsetX).toBe(30);
    expect(edges[0].data?.labelOffsetY).toBe(40);
  });
});

// --- ラウンドトリップ ---

describe('round-trip: apply → invert → apply = 元の状態', () => {
  it('NODE_MOVED', () => {
    const event: GraphEvent = {
      ...base,
      category: 'layout',
      type: 'NODE_MOVED',
      nodeId: 'n1' as NodeId,
      from: { x: 10, y: 20 },
      to: { x: 50, y: 60 },
    };
    const { nodes: after } = applyEvent(event, [n1, n2], []);
    const { nodes: restored } = applyEvent(invertEvent(event), after, []);
    expect(restored[0].position).toEqual(n1.position);
  });

  it('NODE_CONTENT_CHANGED', () => {
    const event: GraphEvent = {
      ...base,
      category: 'content',
      type: 'NODE_CONTENT_CHANGED',
      nodeId: 'n1' as NodeId,
      from: 'ノード1',
      to: '変更後',
    };
    const { nodes: after } = applyEvent(event, [n1], []);
    const { nodes: restored } = applyEvent(invertEvent(event), after, []);
    expect(restored[0].data.content).toBe('ノード1');
  });

  it('NODE_ADDED → NODE_DELETED (undo) = 元の状態', () => {
    const event: GraphEvent = {
      ...base,
      category: 'structure',
      type: 'NODE_ADDED',
      nodeId: graphNode.id,
      data: graphNode,
      layout: graphNodeLayout,
    };
    const { nodes: after } = applyEvent(event, [n1, n2], []);
    expect(after).toHaveLength(3);
    const { nodes: restored } = applyEvent(invertEvent(event), after, []);
    expect(restored).toHaveLength(2);
    expect(restored.map((n) => n.id)).toEqual(['n1', 'n2']);
  });

  it('NODE_ADDED → undo → redo でレイアウトが保持される', () => {
    const event: GraphEvent = {
      ...base,
      category: 'structure',
      type: 'NODE_ADDED',
      nodeId: graphNode.id,
      data: graphNode,
      layout: graphNodeLayout,
    };
    const { nodes: after } = applyEvent(event, [n1, n2], []);
    const undoEvent = invertEvent(event); // NODE_DELETED with layout
    const { nodes: undone } = applyEvent(undoEvent, after, []);
    expect(undone).toHaveLength(2);
    const redoEvent = invertEvent(undoEvent); // NODE_ADDED with layout
    const { nodes: redone } = applyEvent(redoEvent, undone, []);
    expect(redone).toHaveLength(3);
    const readdedNode = redone.find((n) => n.id === graphNode.id);
    expect(readdedNode?.position).toEqual({
      x: graphNodeLayout.x as number,
      y: graphNodeLayout.y as number,
    });
  });

  it('EDGE_STYLE_CHANGED', () => {
    const event: GraphEvent = {
      ...base,
      category: 'layout',
      type: 'EDGE_STYLE_CHANGED',
      edgeId: 'e1' as EdgeId,
      from: { pathType: 'bezier' },
      to: { pathType: 'step' },
    };
    const { edges: after } = applyEvent(event, [], [e1]);
    const { edges: restored } = applyEvent(invertEvent(event), [], after);
    expect(restored[0].data?.pathType).toBe('bezier');
  });

  // --- EDGE_PROPERTIES_CHANGED (step2 Phase 4 Q0) ---
  //
  // **このイベントは、このファイルに一度も現れていなかった。**20 種を扱いながら
  // これだけが抜けており、`applyEvent` の側も no-op のまま残っていた
  // (step1 の `o3-report.md` が「統一時に実装を補う」と書いたまま落ちた穴)。
  // 網羅から漏れたものは、実装からも漏れる。

  const edgeProps = (edges: Edge[]) =>
    edges[0].data?.properties as Record<string, unknown> | undefined;

  it('EDGE_PROPERTIES_CHANGED — 触ったキーだけが変わり、知らないキーは残る', () => {
    // 全体置換だと、他者が並行して足したキーが消える (#208 がキー単位にした理由)。
    //
    // **手元にしかないキー (`出典`) を必ず混ぜる。**`from`/`to` の両方に同じ値で
    // 載せてしまうと、差分を採っても `to` を全体代入しても結果が一致し、
    // **置換の意味論へ戻す変異が生き残る** (実際に生き残った)。
    // 発行元が知らないキーこそが、キー単位化で守りたいものである
    const withProps: Edge = {
      ...e1,
      data: {
        ...e1.data,
        properties: { 期限: '2026-09-20', 出典: '甲', 他者のキー: '乙' },
      },
    };
    const event: GraphEvent = {
      ...base,
      category: 'content',
      type: 'EDGE_PROPERTIES_CHANGED',
      edgeId: 'e1' as EdgeId,
      // **from/to は置き換え後の全体**である (node 側と同じ契約)。差分は reducer が採る。
      // 発行元は `他者のキー` を知らないので、どちらにも載せない
      from: { 期限: '2026-09-20', 出典: '甲' },
      to: { 期限: '2026-12-31' },
    };
    const { edges: after } = applyEvent(event, [], [withProps]);
    expect(edgeProps(after)).toEqual({
      期限: '2026-12-31',
      // `to` から消えたので削除される
      // (出典 は無い)
      他者のキー: '乙',
    });
  });

  it('EDGE_PROPERTIES_CHANGED — 追加と削除', () => {
    const add: GraphEvent = {
      ...base,
      category: 'content',
      type: 'EDGE_PROPERTIES_CHANGED',
      edgeId: 'e1' as EdgeId,
      from: {},
      to: { 優先度: 3 },
    };
    const { edges: added } = applyEvent(add, [], [e1]);
    expect(edgeProps(added)).toEqual({ 優先度: 3 });

    // `to` から消えたキーは削除になる (値を省いた変更として落ちる)
    const remove: GraphEvent = {
      ...base,
      category: 'content',
      type: 'EDGE_PROPERTIES_CHANGED',
      edgeId: 'e1' as EdgeId,
      from: { 優先度: 3 },
      to: {},
    };
    const { edges: removed } = applyEvent(remove, [], added);
    expect(edgeProps(removed)).toEqual({});
  });

  it('EDGE_PROPERTIES_CHANGED — 他の data と他の edge は触らない', () => {
    // **他の edge には既に別の値を入れておく。**空のままだと、対象で絞らない変異を
    // 当てても「undefined が {期限} になる」ではなく「元から無いものが増える」形に
    // なり、見る側が `toBeUndefined()` だと弱い。既存の値が**書き換わらない**ことを
    // 見る方が、絞りの欠落を確実に捕まえる
    const other: Edge = {
      ...e1,
      id: 'e2',
      data: { ...e1.data, properties: { 期限: '別の値' } },
    };
    const event: GraphEvent = {
      ...base,
      category: 'content',
      type: 'EDGE_PROPERTIES_CHANGED',
      edgeId: 'e1' as EdgeId,
      from: {},
      to: { 期限: '2026-09-20' },
    };
    const { edges: after } = applyEvent(event, [], [e1, other]);
    // 経路やラベル位置を巻き込まない (data を丸ごと置き換えていないこと)
    expect(after[0].data?.pathType).toBe('bezier');
    expect(after[0].data?.labelOffsetX).toBe(5);
    expect(after[0].data?.properties).toEqual({ 期限: '2026-09-20' });
    // **対象外の edge は元のまま**である
    expect(after[1].data?.properties).toEqual({ 期限: '別の値' });
  });

  it('EDGE_PROPERTIES_CHANGED — undo で戻る', () => {
    // `invertEvent` は先に実装されていた。**reducer だけが欠けていた**ので、
    // 往復が成り立つことでその対応を固定する
    const event: GraphEvent = {
      ...base,
      category: 'content',
      type: 'EDGE_PROPERTIES_CHANGED',
      edgeId: 'e1' as EdgeId,
      from: { 期限: '2026-09-20' },
      to: { 期限: '2026-12-31' },
    };
    const start: Edge = {
      ...e1,
      data: { ...e1.data, properties: { 期限: '2026-09-20' } },
    };
    const { edges: after } = applyEvent(event, [], [start]);
    expect(edgeProps(after)).toEqual({ 期限: '2026-12-31' });
    const { edges: undone } = applyEvent(invertEvent(event), [], after);
    expect(edgeProps(undone)).toEqual({ 期限: '2026-09-20' });
  });
});
