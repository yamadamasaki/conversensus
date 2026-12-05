import type { RenamedTranslation } from '@conversensus/shared';
import type { GraphEvent, LayoutFit } from './GraphEvent';
import { makeEventBase } from './GraphEvent';

/** 一緒に書き換えた訳を逆にする (label の変更と一緒に戻す) */
function invertTranslation(t: RenamedTranslation): RenamedTranslation {
  return { name: t.name, from: t.to, to: t.from };
}

export function invertEvent(event: GraphEvent): GraphEvent {
  const base = makeEventBase(event.category);
  switch (event.type) {
    case 'NODE_ADDED':
      return {
        ...base,
        type: 'NODE_DELETED',
        category: 'structure',
        nodeId: event.nodeId,
        data: event.data,
        layout: event.layout,
      };
    case 'NODE_DELETED':
      return {
        ...base,
        type: 'NODE_ADDED',
        category: 'structure',
        nodeId: event.nodeId,
        data: event.data,
        layout: event.layout,
      };
    case 'EDGE_ADDED':
      return {
        ...base,
        type: 'EDGE_DELETED',
        category: 'structure',
        edgeId: event.edgeId,
        data: event.data,
        edgeLayout: event.edgeLayout,
      };
    case 'EDGE_DELETED':
      return {
        ...base,
        type: 'EDGE_ADDED',
        category: 'structure',
        edgeId: event.edgeId,
        data: event.data,
        edgeLayout: event.edgeLayout,
      };
    case 'EDGE_RECONNECTED':
      return {
        ...base,
        type: 'EDGE_RECONNECTED',
        category: 'structure',
        edgeId: event.edgeId,
        from: event.to,
        to: event.from,
      };
    case 'NODE_REPARENTED':
      return {
        ...base,
        type: 'NODE_REPARENTED',
        category: 'structure',
        nodeId: event.nodeId,
        oldParentId: event.newParentId,
        newParentId: event.oldParentId,
        oldPosition: event.newPosition,
        newPosition: event.oldPosition,
        ...invertFitted(event.fitted),
      };
    case 'NODES_GROUPED':
      return {
        ...base,
        type: 'NODES_UNGROUPED',
        category: 'structure',
        parentId: event.parentId,
        parentData: event.parentData,
        parentLayout: event.parentLayout,
        children: event.children,
      };
    case 'NODES_UNGROUPED':
      return {
        ...base,
        type: 'NODES_GROUPED',
        category: 'structure',
        parentId: event.parentId,
        parentData: event.parentData,
        parentLayout: event.parentLayout,
        children: event.children,
      };
    case 'NODES_DELETED':
      return {
        ...base,
        type: 'NODES_RESTORED',
        category: 'structure',
        nodes: event.nodes,
        layouts: event.layouts,
        edges: event.edges,
        edgeLayouts: event.edgeLayouts,
      };
    case 'NODES_RESTORED':
      return {
        ...base,
        type: 'NODES_DELETED',
        category: 'structure',
        nodeIds: event.nodes.map((n) => n.id),
        edgeIds: event.edges.map((e) => e.id),
        nodes: event.nodes,
        layouts: event.layouts,
        edges: event.edges,
        edgeLayouts: event.edgeLayouts,
      };
    case 'NODES_PASTED':
      return {
        ...base,
        type: 'NODES_PASTED_UNDO',
        category: 'structure',
        nodeIds: event.nodes.map((n) => n.id),
        edgeIds: event.edges.map((e) => e.id),
        nodes: event.nodes,
        layouts: event.layouts,
        edges: event.edges,
        edgeLayouts: event.edgeLayouts,
      };
    case 'NODES_PASTED_UNDO':
      return {
        ...base,
        type: 'NODES_PASTED',
        category: 'structure',
        nodes: event.nodes,
        layouts: event.layouts,
        edges: event.edges,
        edgeLayouts: event.edgeLayouts,
      };
    case 'NODE_CONTENT_CHANGED':
      return {
        ...base,
        type: 'NODE_CONTENT_CHANGED',
        category: 'content',
        nodeId: event.nodeId,
        from: event.to,
        to: event.from,
      };
    case 'NODE_LABEL_CHANGED':
      return {
        ...base,
        type: 'NODE_LABEL_CHANGED',
        category: 'content',
        nodeId: event.nodeId,
        from: event.to,
        to: event.from,
        ...(event.translation && {
          translation: invertTranslation(event.translation),
        }),
      };
    case 'EDGE_RELABELED':
      return {
        ...base,
        type: 'EDGE_RELABELED',
        category: 'content',
        edgeId: event.edgeId,
        from: event.to,
        to: event.from,
        ...(event.translation && {
          translation: invertTranslation(event.translation),
        }),
      };
    case 'NODE_MOVED':
      return {
        ...base,
        type: 'NODE_MOVED',
        category: 'layout',
        nodeId: event.nodeId,
        from: event.to,
        to: event.from,
        ...invertFitted(event.fitted),
      };
    case 'NODE_RESIZED':
      return {
        ...base,
        type: 'NODE_RESIZED',
        category: 'layout',
        nodeId: event.nodeId,
        from: event.to,
        to: event.from,
        ...invertFitted(event.fitted),
      };
    case 'NODES_ARRANGED':
      return {
        ...base,
        type: 'NODES_ARRANGED',
        category: 'layout',
        boxes: invertFitted(event.boxes).fitted ?? [],
      };
    case 'EDGE_STYLE_CHANGED':
      return {
        ...base,
        type: 'EDGE_STYLE_CHANGED',
        category: 'layout',
        edgeId: event.edgeId,
        from: event.to,
        to: event.from,
      };
    case 'NODE_STYLE_CHANGED':
      return {
        ...base,
        type: 'NODE_STYLE_CHANGED',
        category: 'presentation',
        nodeId: event.nodeId,
        from: event.to,
        to: event.from,
      };
    case 'EDGE_LABEL_MOVED':
      return {
        ...base,
        type: 'EDGE_LABEL_MOVED',
        category: 'layout',
        edgeId: event.edgeId,
        from: event.to,
        to: event.from,
      };
    case 'NODE_PROPERTIES_CHANGED':
      return {
        ...base,
        type: 'NODE_PROPERTIES_CHANGED',
        category: 'content',
        nodeId: event.nodeId,
        from: event.to,
        to: event.from,
      };
    case 'EDGE_PROPERTIES_CHANGED':
      return {
        ...base,
        type: 'EDGE_PROPERTIES_CHANGED',
        category: 'content',
        edgeId: event.edgeId,
        from: event.to,
        to: event.from,
      };
    // file 構造イベント (W3c1) は dispatch/undo を通さず syncRecord で直接 op-log へ流す。
    // ここへ来るのは配線ミス。step1 では構造操作は undo 対象外 (反転不可)。
    case 'SHEET_CREATED':
    case 'SHEET_REMOVED':
    case 'SHEET_RENAMED':
    case 'SHEET_DESCRIBED':
    case 'SHEET_PROPERTY_CHANGED':
    case 'FILE_RENAMED':
    case 'FILE_DESCRIBED':
    case 'FILE_DELETED':
    // branch / commit のメタ (step2 Phase 3 T7) も同じく trunk の tap へ直接流す
    case 'BRANCH_CREATED':
    case 'BRANCH_STATUS_CHANGED':
    case 'BRANCH_REMOVED':
    case 'COMMIT_ADDED':
      throw new Error(
        `invertEvent: 構造イベントは反転不可 (undo 対象外): ${event.type}`,
      );
  }
}

/** 親 group を広げた分を逆向きにする (#250)。無ければ項目ごと付けない */
function invertFitted(fitted: LayoutFit[] | undefined): {
  fitted?: LayoutFit[];
} {
  return fitted
    ? {
        fitted: fitted.map((f) => ({
          nodeId: f.nodeId,
          from: f.to,
          to: f.from,
        })),
      }
    : {};
}
