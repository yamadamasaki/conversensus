/**
 * GraphEvent → 統一イベント (Batch) のエンコーダ
 *
 * 現行 client 語彙 `GraphEvent` (19 種) が統一語彙の部分集合であることを示す。
 * 複合イベント (NODES_GROUPED / NODES_PASTED / NODE_REPARENTED 等) は
 * バッチモデルに従い、複数の基本 Op から成る 1 Batch に分解される。
 *
 * **NODE_PROPERTIES_CHANGED の from/to は置換 (full) である** — 発行元は差分ではなく
 * 置き換え後の全体を載せること (レビュー R4, `deepse/reports/review_2026-08-11_ana116-image.md`)。
 *
 * 一方で統一 op は**プロパティ 1 つ**を単位にする (`node.setProperty`, ANA-208)。
 * 全体を置換する op だと、別々のプロパティを触っただけの二人が競合になり、負けた側の
 * プロパティが丸ごと消えるためである。したがって全体 → 差分の変換をここで行う。
 * ローカル reducer (`applyEvent`) も同じ `diffProperties` を通すので、画面の状態と
 * op-log の projection はずれない (R4 で揃えた不変条件はそのまま維持される)。
 *
 * 既知の制約 (Phase 2 の配線で解消):
 *   - NODE_STYLE_CHANGED は現状 presentation 分類だが、実体は width/height の変更なので
 *     統一語彙では layout (`node.setLayout`) に正規化する (D7 の整理)。
 */

import type {
  Actor,
  CausalStamp,
  EdgeId,
  EdgeLayout,
  NodeId,
  NodeLayout,
  SheetId,
} from '@conversensus/shared';
import {
  type Batch,
  BatchIdSchema,
  diffProperties,
  edgeSetLabelOffsetOp,
  isFork,
  nodeSetLayoutOp,
  type Op,
} from '@conversensus/shared';
import type { GraphEvent, LayoutFit } from './GraphEvent';

/**
 * `node.setLayout` op の生成は **shared の `nodeSetLayoutOp` に一本化してある** (ANA-125 S4)。
 *
 * 整数化 (ATProto に float 型が無い) をそこに集約しており、ここで op を直接組むと
 * 丸めが抜ける。かつてこのファイルにも同じ生成口があり、genesis 側と 2 つに分かれていた
 * ために genesis だけ丸め漏れが残っていた。
 */
function nodeLayoutOp(nodeId: NodeId, layout: NodeLayout | undefined): Op[] {
  if (!layout) return [];
  const { x, y, width, height } = layout;
  if (
    x === undefined &&
    y === undefined &&
    width === undefined &&
    height === undefined
  )
    return [];
  return [nodeSetLayoutOp(nodeId, { x, y, width, height })];
}

function edgeLayoutOp(edgeId: EdgeId, layout: EdgeLayout | undefined): Op[] {
  if (!layout) return [];
  const { sourceHandle, targetHandle, pathType } = layout;
  if (
    sourceHandle === undefined &&
    targetHandle === undefined &&
    pathType === undefined
  )
    return [];
  return [
    {
      kind: 'edge.setLayout',
      target: edgeId,
      ...(sourceHandle !== undefined && { sourceHandle }),
      ...(targetHandle !== undefined && { targetHandle }),
      ...(pathType !== undefined && { pathType }),
    },
  ];
}

/** GraphEvent を、それを構成する基本 Op 列へ分解する */
export function graphEventToOps(event: GraphEvent): Op[] {
  switch (event.type) {
    case 'NODE_ADDED':
      return [
        {
          kind: 'node.add',
          target: event.data.id,
          content: event.data.content,
          ...(event.data.label !== undefined && { label: event.data.label }),
          ...(event.data.properties && { properties: event.data.properties }),
          ...(event.data.nodeType && { nodeType: event.data.nodeType }),
          ...(event.data.parentId !== undefined && {
            parentId: event.data.parentId,
          }),
        },
        ...nodeLayoutOp(event.nodeId, event.layout),
      ];
    case 'NODE_DELETED':
      return [{ kind: 'node.remove', target: event.nodeId }];
    case 'EDGE_ADDED':
      return [
        {
          kind: 'edge.add',
          target: event.data.id,
          source: event.data.source,
          dest: event.data.target,
          ...(event.data.label !== undefined && { label: event.data.label }),
          ...(event.data.properties && { properties: event.data.properties }),
        },
        ...edgeLayoutOp(event.edgeId, event.edgeLayout),
      ];
    case 'EDGE_DELETED':
      return [{ kind: 'edge.remove', target: event.edgeId }];
    case 'EDGE_RECONNECTED':
      return [
        {
          kind: 'edge.reconnect',
          target: event.edgeId,
          source: event.to.source,
          dest: event.to.target,
          ...(event.to.sourceHandle !== undefined && {
            sourceHandle: event.to.sourceHandle,
          }),
          ...(event.to.targetHandle !== undefined && {
            targetHandle: event.to.targetHandle,
          }),
        },
      ];
    case 'NODE_REPARENTED':
      return [
        {
          kind: 'node.setParent',
          target: event.nodeId,
          ...(event.newParentId !== undefined && {
            parentId: event.newParentId,
          }),
        },
        nodeSetLayoutOp(event.nodeId, {
          x: event.newPosition.x,
          y: event.newPosition.y,
        }),
        ...fittedOps(event.fitted),
      ];
    case 'NODES_GROUPED': {
      const ops: Op[] = [
        {
          kind: 'node.add',
          target: event.parentId,
          content: event.parentData.content,
          ...(event.parentData.nodeType && {
            nodeType: event.parentData.nodeType,
          }),
        },
        ...nodeLayoutOp(event.parentId, event.parentLayout),
      ];
      for (const child of event.children) {
        ops.push({
          kind: 'node.setParent',
          target: child.nodeId,
          parentId: event.parentId,
        });
        ops.push(
          nodeSetLayoutOp(child.nodeId, {
            x: child.innerPosition.x,
            y: child.innerPosition.y,
          }),
        );
      }
      return ops;
    }
    case 'NODES_UNGROUPED': {
      const ops: Op[] = [];
      for (const child of event.children) {
        ops.push({
          kind: 'node.setParent',
          target: child.nodeId,
          ...(child.outerParentId !== undefined && {
            parentId: child.outerParentId,
          }),
        });
        ops.push(
          nodeSetLayoutOp(child.nodeId, {
            x: child.outerPosition.x,
            y: child.outerPosition.y,
          }),
        );
      }
      ops.push({ kind: 'node.remove', target: event.parentId });
      return ops;
    }
    case 'NODES_RESTORED':
    case 'NODES_PASTED': {
      const ops: Op[] = [];
      event.nodes.forEach((node, i) => {
        ops.push({
          kind: 'node.add',
          target: node.id,
          content: node.content,
          ...(node.properties && { properties: node.properties }),
          ...(node.nodeType && { nodeType: node.nodeType }),
          ...(node.parentId !== undefined && { parentId: node.parentId }),
        });
        ops.push(...nodeLayoutOp(node.id, event.layouts[i]));
      });
      event.edges.forEach((edge, i) => {
        ops.push({
          kind: 'edge.add',
          target: edge.id,
          source: edge.source,
          dest: edge.target,
          ...(edge.label !== undefined && { label: edge.label }),
          ...(edge.properties && { properties: edge.properties }),
        });
        ops.push(...edgeLayoutOp(edge.id, event.edgeLayouts[i]));
      });
      return ops;
    }
    case 'NODES_DELETED':
    case 'NODES_PASTED_UNDO': {
      const ops: Op[] = [];
      for (const edgeId of event.edgeIds)
        ops.push({ kind: 'edge.remove', target: edgeId });
      for (const nodeId of event.nodeIds)
        ops.push({ kind: 'node.remove', target: nodeId });
      return ops;
    }
    case 'NODE_CONTENT_CHANGED':
      return [
        { kind: 'node.setContent', target: event.nodeId, content: event.to },
      ];
    case 'NODE_LABEL_CHANGED':
      return [
        { kind: 'node.setLabel', target: event.nodeId, label: event.to },
        ...(event.translation
          ? [
              {
                kind: 'node.setProperty' as const,
                target: event.nodeId,
                name: event.translation.name,
                value: event.translation.to,
              },
            ]
          : []),
      ];
    case 'EDGE_RELABELED':
      return [
        { kind: 'edge.setLabel', target: event.edgeId, label: event.to },
        ...(event.translation
          ? [
              {
                kind: 'edge.setProperty' as const,
                target: event.edgeId,
                name: event.translation.name,
                value: event.translation.to,
              },
            ]
          : []),
      ];
    case 'NODE_PROPERTIES_CHANGED':
      return diffProperties(event.from, event.to).map((change) => ({
        kind: 'node.setProperty',
        target: event.nodeId,
        name: change.name,
        ...(change.value !== undefined && { value: change.value }),
      }));
    case 'EDGE_PROPERTIES_CHANGED':
      return diffProperties(event.from, event.to).map((change) => ({
        kind: 'edge.setProperty',
        target: event.edgeId,
        name: change.name,
        ...(change.value !== undefined && { value: change.value }),
      }));
    case 'NODE_MOVED':
      return [
        nodeSetLayoutOp(event.nodeId, { x: event.to.x, y: event.to.y }),
        ...fittedOps(event.fitted),
      ];
    case 'NODE_RESIZED':
      return [
        nodeSetLayoutOp(event.nodeId, {
          width: event.to.width,
          height: event.to.height,
        }),
        ...fittedOps(event.fitted),
      ];
    case 'NODES_ARRANGED':
      return fittedOps(event.boxes);
    case 'NODE_STYLE_CHANGED': {
      // 実体は width/height の変更 → layout に正規化する
      const ops: Op[] = [];
      const { width, height } = event.to;
      if (width !== undefined || height !== undefined)
        ops.push(nodeSetLayoutOp(event.nodeId, { width, height }));
      return ops;
    }
    case 'EDGE_STYLE_CHANGED': // 線種は layout (edge.setLayout の pathType) に書き、共有する (#409)。edge.setStyle (presentation) に
      // 書くと、送られず、projection も読まず、読み直すと消えていた
      // 線種のほかの見た目 (presentation) は、今までどおり端末ごと
      {
        const { pathType, ...style } = event.to;
        return [
          ...(pathType !== undefined
            ? [
                {
                  kind: 'edge.setLayout' as const,
                  target: event.edgeId,
                  pathType,
                },
              ]
            : []),
          ...(Object.keys(style).length > 0
            ? [{ kind: 'edge.setStyle' as const, target: event.edgeId, style }]
            : []),
        ];
      }
    case 'EDGE_LABEL_MOVED':
      // 整数へ丸める生成口を通す (#409 — 小数は PDS が断り、同期が止まる)
      return [
        edgeSetLabelOffsetOp(event.edgeId, event.to.offsetX, event.to.offsetY),
      ];
    // file 構造 (W3c1): シート/ファイル構造イベント → file op
    case 'SHEET_CREATED':
      return [
        {
          kind: 'sheet.create',
          target: event.sheetId,
          name: event.name,
          ...(event.description !== undefined && {
            description: event.description,
          }),
          ...(event.templateIds !== undefined && {
            templateIds: event.templateIds,
          }),
        },
        // 種別などのプロパティは作成と同じ batch に続けて置く (event の注)
        ...Object.entries(event.properties ?? {}).map(
          ([name, value]): Op => ({
            kind: 'sheet.setProperty',
            target: event.sheetId,
            name,
            value,
          }),
        ),
      ];
    case 'SHEET_REMOVED':
      return [{ kind: 'sheet.remove', target: event.sheetId }];
    case 'SHEET_RENAMED':
      return [
        { kind: 'sheet.setName', target: event.sheetId, name: event.name },
      ];
    case 'SHEET_DESCRIBED':
      return [
        {
          kind: 'sheet.setDescription',
          target: event.sheetId,
          ...(event.description !== undefined && {
            description: event.description,
          }),
        },
      ];
    case 'SHEET_PROPERTY_CHANGED':
      return [
        {
          kind: 'sheet.setProperty',
          target: event.sheetId,
          name: event.name,
          ...(event.value !== undefined && { value: event.value }),
        },
      ];
    case 'FILE_RENAMED':
      return [{ kind: 'file.setName', name: event.name }];
    case 'FILE_DESCRIBED':
      return [
        {
          kind: 'file.setDescription',
          ...(event.description !== undefined && {
            description: event.description,
          }),
        },
      ];
    case 'FILE_DELETED':
      return [{ kind: 'file.remove' }];
    // branch / commit のメタ (step2 Phase 3 T7)
    case 'BRANCH_CREATED': {
      const { meta } = event;
      return [
        {
          kind: 'branch.create',
          target: meta.id,
          name: meta.name,
          sheetId: meta.sheetId,
          branchFileId: meta.branchFileId,
          base: meta.base,
          // fork の同一性と理由も載せる。以前は保存の時点で失われていた (設計 事実 G)
          ...(isFork(meta) && {
            conflictKey: meta.conflictKey,
            origin: meta.origin,
          }),
        },
      ];
    }
    case 'BRANCH_STATUS_CHANGED':
      return [
        {
          kind: 'branch.setStatus',
          target: event.branchId,
          status: event.status,
        },
      ];
    case 'BRANCH_REMOVED':
      return [{ kind: 'branch.remove', target: event.branchId }];
    case 'COMMIT_ADDED':
      return [
        {
          kind: 'commit.add',
          commit: event.commit,
          ...(event.branchId !== undefined && { branchId: event.branchId }),
        },
      ];
    default:
      return [];
  }
}

/**
 * GraphEvent を 1 つの Batch へ変換する (1 ユーザー操作 = 1 Batch)。
 * content 経路は `sheetId` (発生元シート) を渡し、structure (file) 経路は渡さない。
 * → file-level batch は sheetId を持たない (W3c2 §2.1)。
 *
 * `actor` は同期層 (`EventSyncTap`) が与える (Phase 4d-2)。actor は「誰が編集したか」の
 * UI 上の属性ではなく、**Lamport の因果順序と重複排除の単位を識別する同期層の識別子**
 * だからである (設計 §1.1 / §3.1)。
 */
export function graphEventToBatch(
  event: GraphEvent,
  {
    clock,
    seq,
    deps,
    actor,
    sheetId,
  }: CausalStamp & { actor: Actor; sheetId?: SheetId },
): Batch {
  return {
    id: BatchIdSchema.parse(event.id),
    actor,
    clock,
    seq,
    deps,
    timestamp: event.timestamp,
    ops: graphEventToOps(event),
    ...(sheetId !== undefined && { sheetId }),
  };
}

/** 親 group を広げた分 (#250) を、元の操作と同じ batch の layout op にする */
function fittedOps(fitted: LayoutFit[] | undefined): Op[] {
  return (fitted ?? []).map((f) => nodeSetLayoutOp(f.nodeId, f.to));
}
