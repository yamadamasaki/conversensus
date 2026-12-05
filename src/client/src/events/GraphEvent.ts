import type {
  BranchId,
  BranchMeta,
  BranchStatus,
  Commit,
  EdgeId,
  EdgeLayout,
  EdgePathType,
  GraphEdge,
  GraphNode,
  NodeId,
  NodeLayout,
  PropertyName,
  RenamedTranslation,
  SheetId,
  TemplateRef,
} from '@conversensus/shared';

type Position = { x: number; y: number };
type Size = { width: number; height: number };
type EdgeStyle = { pathType?: EdgePathType } & Record<string, unknown>;

/** node の置き場所と大きさ。大きさは group の枠だけが持つ (#250) */
export type NodeBox = { x: number; y: number; width?: number; height?: number };

/**
 * 親 group を中身に合わせて広げた分 (#250)。動かした・大きさを変えた node がはみ出すと、親の
 * 枠が広がり、左・上へはみ出したなら兄弟の相対座標もずれる。**その変化を元の操作に載せる** —
 * 同じ batch で op-log に書き (再読み込み・他の端末でも同じ枠になる)、undo で一緒に戻す。
 * 付けるのは dispatch の入口 (`withParentFit`)
 */
export type LayoutFit = { nodeId: NodeId; from: NodeBox; to: NodeBox };

type EventBase = {
  id: string; // crypto.randomUUID()
  timestamp: number; // Date.now()
  category: 'structure' | 'content' | 'layout' | 'presentation' | 'file';
};

// --- Structure ---
export type NodeAddedEvent = EventBase & {
  category: 'structure';
  type: 'NODE_ADDED';
  nodeId: NodeId;
  data: GraphNode;
  layout?: NodeLayout;
};
export type NodeDeletedEvent = EventBase & {
  category: 'structure';
  type: 'NODE_DELETED';
  nodeId: NodeId;
  data: GraphNode;
  layout?: NodeLayout;
};
export type EdgeAddedEvent = EventBase & {
  category: 'structure';
  type: 'EDGE_ADDED';
  edgeId: EdgeId;
  data: GraphEdge;
  edgeLayout?: EdgeLayout;
};
export type EdgeDeletedEvent = EventBase & {
  category: 'structure';
  type: 'EDGE_DELETED';
  edgeId: EdgeId;
  data: GraphEdge;
  edgeLayout?: EdgeLayout;
};
export type EdgeReconnectedEvent = EventBase & {
  category: 'structure';
  type: 'EDGE_RECONNECTED';
  edgeId: EdgeId;
  from: {
    source: NodeId;
    target: NodeId;
    sourceHandle?: string;
    targetHandle?: string;
  };
  to: {
    source: NodeId;
    target: NodeId;
    sourceHandle?: string;
    targetHandle?: string;
  };
};
export type NodeReparentedEvent = EventBase & {
  category: 'structure';
  type: 'NODE_REPARENTED';
  nodeId: NodeId;
  oldParentId: NodeId | undefined;
  newParentId: NodeId | undefined;
  oldPosition: Position;
  newPosition: Position;
  /** 親 group を広げた分 (#250) */
  fitted?: LayoutFit[];
};
/**
 * グループ化 / 解除で動く子ノードの配置。
 *
 * `outer*` はグループの**外**にいるときの状態 (グループ化する前、解除した後) を表す。
 * `outerPosition` は `outerParentId` から見た相対座標で、親が無ければ絶対座標。
 * `innerPosition` はグループの子としての位置 (グループから見た相対座標)。
 *
 * グループ化はこの子を outer → inner へ、解除は inner → outer へ動かす。
 * どちらの向きにも同じ組を使うので、名前は操作の向きに依存しない。
 */
export type GroupChildPlacement = {
  nodeId: NodeId;
  outerParentId: NodeId | undefined;
  outerPosition: Position;
  innerPosition: Position;
};
export type NodesGroupedEvent = EventBase & {
  category: 'structure';
  type: 'NODES_GROUPED';
  parentId: NodeId;
  parentData: GraphNode;
  parentLayout: NodeLayout;
  children: GroupChildPlacement[];
};
export type NodesUngroupedEvent = EventBase & {
  category: 'structure';
  type: 'NODES_UNGROUPED';
  parentId: NodeId;
  parentData: GraphNode;
  parentLayout: NodeLayout;
  children: GroupChildPlacement[];
};
/**
 * 選択したノードとその子孫、および巻き込まれるエッジをまとめて削除する。
 *
 * 1 ノード 1 イベントにしないのは、undo を 1 回で戻すためである。
 * グループとその子を別々のイベントで消すと、undo の途中で「親がまだ復元されて
 * いないのに子だけ居る」状態 (孤児) が現れてしまう。
 */
export type NodesDeletedEvent = EventBase & {
  category: 'structure';
  type: 'NODES_DELETED';
  nodeIds: NodeId[];
  edgeIds: EdgeId[];
  nodes: GraphNode[];
  layouts: NodeLayout[];
  edges: GraphEdge[];
  edgeLayouts: EdgeLayout[];
};
/** `NODES_DELETED` の逆。削除したノード・エッジを位置ごと復元する */
export type NodesRestoredEvent = EventBase & {
  category: 'structure';
  type: 'NODES_RESTORED';
  nodes: GraphNode[];
  layouts: NodeLayout[];
  edges: GraphEdge[];
  edgeLayouts: EdgeLayout[];
};
export type NodesPastedEvent = EventBase & {
  category: 'structure';
  type: 'NODES_PASTED';
  nodes: GraphNode[];
  layouts: NodeLayout[];
  edges: GraphEdge[];
  edgeLayouts: EdgeLayout[];
};
export type NodesPastedUndoEvent = EventBase & {
  category: 'structure';
  type: 'NODES_PASTED_UNDO';
  nodeIds: NodeId[];
  edgeIds: EdgeId[];
  nodes: GraphNode[];
  layouts: NodeLayout[];
  edges: GraphEdge[];
  edgeLayouts: EdgeLayout[];
};

// --- Content ---
/**
 * ノードの本文 (markdown) の編集。
 *
 * **かつて `NODE_RELABELED` という名前だった** (step2 Phase 5 P0 で改称)。写る先は
 * `node.setContent` で、実体は最初から本文の編集だった — 「ラベルを変えた」という名前が
 * 嘘をついていた。**Phase 5 で node に本物の label (種別名) が入る**ので、
 * その前に語を空けてある。`edge.setLabel` の label は本物なのでそのままである。
 */
export type NodeContentChangedEvent = EventBase & {
  category: 'content';
  type: 'NODE_CONTENT_CHANGED';
  nodeId: NodeId;
  from: string;
  to: string;
};
/**
 * ノードの**種別**を変えた (Phase 5 P4)。本文の編集は `NODE_CONTENT_CHANGED` で、
 * こちらは template が与える種別名 (`主張` など) を付け替える。
 * `EDGE_RELABELED` と対になる — edge 側は最初から label が本物だった。
 *
 * **空いた `NODE_RELABELED` の名は再利用しない。**かつてその名で本文を指していたので、
 * 同じ綴りを別の意味に付け替えると、過去のコードや記録を読むたびにどちらの意味か
 * 判断することになる。`NODE_CONTENT_CHANGED` と対の綴りにしてある。
 */
export type NodeLabelChangedEvent = EventBase & {
  category: 'content';
  type: 'NODE_LABEL_CHANGED';
  nodeId: NodeId;
  /** 種別を外すときは空文字。undefined は「変えない」ではなく使わない */
  from: string;
  to: string;
  /**
   * 一緒に書き換える、変えた人の言語の訳 (`renamedTranslation`)。template graph で種類の名前を変えたとき。
   * **同じ batch に書き、undo で一緒に戻す** (label と訳が食い違わないように)
   */
  translation?: RenamedTranslation;
};
export type EdgeRelabeledEvent = EventBase & {
  category: 'content';
  type: 'EDGE_RELABELED';
  edgeId: EdgeId;
  from: string;
  to: string;
  /** 一緒に書き換える訳 (`NodeLabelChangedEvent.translation` と同じ) */
  translation?: RenamedTranslation;
};
export type NodePropertiesChangedEvent = EventBase & {
  category: 'content';
  type: 'NODE_PROPERTIES_CHANGED';
  nodeId: NodeId;
  from: Record<string, unknown>;
  to: Record<string, unknown>;
};
export type EdgePropertiesChangedEvent = EventBase & {
  category: 'content';
  type: 'EDGE_PROPERTIES_CHANGED';
  edgeId: EdgeId;
  from: Record<string, unknown>;
  to: Record<string, unknown>;
};

// --- Layout ---
export type NodeMovedEvent = EventBase & {
  category: 'layout';
  type: 'NODE_MOVED';
  nodeId: NodeId;
  from: Position;
  to: Position;
  /** 親 group を広げた分 (#250) */
  fitted?: LayoutFit[];
};
export type NodeResizedEvent = EventBase & {
  category: 'layout';
  type: 'NODE_RESIZED';
  nodeId: NodeId;
  from: Size;
  to: Size;
  /** 親 group を広げた分 (#250) */
  fitted?: LayoutFit[];
};
/**
 * 「整える」(#444)。重なりを解くために動かした node と、広がった group の、前と後の置き場所。
 * **1 つの event にまとめて undo を 1 回にする** — node ごとの `NODE_MOVED` に割ると、戻すのに押した数だけ
 * undo が要る。op-log には node ごとの layout op として 1 つの batch に書く (op の種類は増やさない)
 */
export type NodesArrangedEvent = EventBase & {
  category: 'layout';
  type: 'NODES_ARRANGED';
  boxes: LayoutFit[];
};

// --- 線種と label の位置は layout (共有する、#409)。node の大きさは presentation の名前のまま ---
export type EdgeStyleChangedEvent = EventBase & {
  category: 'layout';
  type: 'EDGE_STYLE_CHANGED';
  edgeId: EdgeId;
  from: Partial<EdgeStyle>;
  to: Partial<EdgeStyle>;
};
export type NodeStyleChangedEvent = EventBase & {
  category: 'presentation';
  type: 'NODE_STYLE_CHANGED';
  nodeId: NodeId;
  from: NodeLayout;
  to: NodeLayout;
};
export type EdgeLabelMovedEvent = EventBase & {
  category: 'layout';
  type: 'EDGE_LABEL_MOVED';
  edgeId: EdgeId;
  from: { offsetX: number; offsetY: number };
  to: { offsetX: number; offsetY: number };
};

// --- File / Sheet structure (op-log 化, W3c1) ---
// これらは undo を通さず syncRecord (tap.record) で直接 op-log へ流す。
// dispatch (useEventStore) を経由しないため applyEvent/invertEvent は関与しない。
export type SheetCreatedEvent = EventBase & {
  category: 'file';
  type: 'SHEET_CREATED';
  sheetId: SheetId;
  name: string;
  description?: string;
  /**
   * 作成時に当てる template (Phase 5 D1)。後から変える口は無い。作り込みの id か、
   * template graph の切断面 (`{ sheet, at }`, step3 Phase 4)
   */
  templateIds?: TemplateRef[];
  /**
   * 作成時に置くシートのプロパティ (step3 Phase 4 S4-0)。特殊なグラフ (template graph・metagraph) の
   * 種別はここに載る。**作成と同じ batch で置く** — 別の batch に割ると、種別の無いシートが
   * 一瞬存在し、その間に届いた相手の画面にはただのシートとして出る
   */
  properties?: Record<PropertyName, unknown>;
};
export type SheetRemovedEvent = EventBase & {
  category: 'file';
  type: 'SHEET_REMOVED';
  sheetId: SheetId;
};
export type SheetRenamedEvent = EventBase & {
  category: 'file';
  type: 'SHEET_RENAMED';
  sheetId: SheetId;
  name: string;
};
export type SheetDescribedEvent = EventBase & {
  category: 'file';
  type: 'SHEET_DESCRIBED';
  sheetId: SheetId;
  description?: string;
};
/**
 * シートのプロパティを 1 つ置く (step3 Phase 4 S4-0)。`value` の省略はそのプロパティの削除
 * (`sheet.setProperty` と同じ規則)
 */
export type SheetPropertyChangedEvent = EventBase & {
  category: 'file';
  type: 'SHEET_PROPERTY_CHANGED';
  sheetId: SheetId;
  name: PropertyName;
  value?: unknown;
};
export type FileRenamedEvent = EventBase & {
  category: 'file';
  type: 'FILE_RENAMED';
  name: string;
};
export type FileDescribedEvent = EventBase & {
  category: 'file';
  type: 'FILE_DESCRIBED';
  description?: string;
};
/**
 * ファイルの削除 (ANA-127)。**どのファイルかは持たない** — op-log は fileId 単位に
 * 束ねられているので、この event が流れる先の op-log がそのまま対象になる。
 * undo スタックには載せない (設計 §7 の非目標)。
 */
export type FileDeletedEvent = EventBase & {
  category: 'file';
  type: 'FILE_DELETED';
};

// --- branch / commit (step2 Phase 3 T7) ---
// file / sheet 構造と同じく **undo を通さず** trunk の tap (`syncRecord`) で直接 op-log へ流す。
// branch のメタを daemon の SQLite ではなく trunk の op-log に書くことで、**相手に届く**。
// どの trunk かは持たない — この event が流れる先の op-log がそのまま対象になる。

/** branch を切った。fork なら `meta` が `conflictKey` / `origin` を持つ */
export type BranchCreatedEvent = EventBase & {
  category: 'file';
  type: 'BRANCH_CREATED';
  meta: BranchMeta;
};
export type BranchStatusChangedEvent = EventBase & {
  category: 'file';
  type: 'BRANCH_STATUS_CHANGED';
  branchId: BranchId;
  status: BranchStatus;
};
/** branch を削除した。一度消したら戻らない (`branch.remove`) */
export type BranchRemovedEvent = EventBase & {
  category: 'file';
  type: 'BRANCH_REMOVED';
  branchId: BranchId;
};
/** コミットを記録した。`branchId` が無ければ trunk のコミット (merge を含む) */
export type CommitAddedEvent = EventBase & {
  category: 'file';
  type: 'COMMIT_ADDED';
  commit: Commit;
  branchId?: BranchId;
};

export type GraphEvent =
  | NodeAddedEvent
  | NodeDeletedEvent
  | NodeReparentedEvent
  | EdgeAddedEvent
  | EdgeDeletedEvent
  | EdgeReconnectedEvent
  | NodesGroupedEvent
  | NodesUngroupedEvent
  | NodesDeletedEvent
  | NodesRestoredEvent
  | NodesPastedEvent
  | NodesPastedUndoEvent
  | NodeContentChangedEvent
  | NodeLabelChangedEvent
  | EdgeRelabeledEvent
  | NodePropertiesChangedEvent
  | EdgePropertiesChangedEvent
  | NodeMovedEvent
  | NodeResizedEvent
  | NodesArrangedEvent
  | EdgeStyleChangedEvent
  | NodeStyleChangedEvent
  | EdgeLabelMovedEvent
  | SheetCreatedEvent
  | SheetRemovedEvent
  | SheetRenamedEvent
  | SheetDescribedEvent
  | SheetPropertyChangedEvent
  | FileRenamedEvent
  | FileDescribedEvent
  | FileDeletedEvent
  | BranchCreatedEvent
  | BranchStatusChangedEvent
  | BranchRemovedEvent
  | CommitAddedEvent;

export function makeEventBase<C extends GraphEvent['category']>(
  category: C,
): EventBase & { category: C } {
  return {
    id: crypto.randomUUID(),
    timestamp: Date.now(),
    category,
  };
}
