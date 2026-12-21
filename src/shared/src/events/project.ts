/**
 * projection: 統一イベント (Batch[]) → グラフ状態 (導出ビュー)
 *
 * step1 §4 の「集約は projection」を実現する fold。現行 `applyEvent` の統一版。
 * Batch を (clock, timestamp, id) 昇順に整列し、Batch 内の Op を配列順に畳み込む。
 * → 決定論的な LWW (clock 大が後勝ち) が成立する。
 */

import type {
  EdgeId,
  EdgeLayout,
  FileId,
  GraphEdge,
  GraphFile,
  GraphNode,
  NodeId,
  NodeLayout,
  Sheet,
  SheetId,
  Style,
  TemplateRef,
} from '../schemas';
import { EdgePathTypeSchema } from '../schemas';
import { cascadeOfNodeRemoval, selfAndAncestors } from './cascade';
import {
  type DerivedNodes,
  derivedNodesFor,
  isDerivedNodeId,
} from './derivedNode';
import {
  applyPropertyChange,
  canonicalProperties,
  setOwnProperty,
} from './properties';
import { METAGRAPH_SHEET_KIND, sheetKindOf } from './sheetKind';
import { resolveSheetRefs } from './sheetRef';
import {
  type Batch,
  compareByClockActorId,
  copyKeyOf,
  type FileOp,
  type GraphOp,
  isFileOp,
  type PropertyName,
} from './unified';

/**
 * tombstone (Phase 3 T2)。**削除された要素を projection から消さずに分けて持つ。**
 *
 * 「判断を保留するなら情報を消さない方に倒す」(`spec/merging.md`)。競合の決着 (DtR) の
 * 前に対象が消えると、議論する物が無くなる。既定の表示からは外れる (`toSheet` は
 * live しか出さない) が、値は残っているので競合の通知や ghost 表示から引ける。
 */
export type RemovedGraph = {
  nodes: Map<NodeId, GraphNode>;
  edges: Map<EdgeId, GraphEdge>;
  nodeLayouts: Map<NodeId, NodeLayout>;
  edgeLayouts: Map<EdgeId, EdgeLayout>;
};

export type ProjectedGraph = {
  nodes: Map<NodeId, GraphNode>;
  edges: Map<EdgeId, GraphEdge>;
  nodeLayouts: Map<NodeId, NodeLayout>;
  edgeLayouts: Map<EdgeId, EdgeLayout>;
  /** presentation はローカル限定 (同期しない)。target ごとの style / label offset */
  presentation: Map<string, Style>;
  /** 削除された要素 (tombstone)。**live とは排他** */
  removed: RemovedGraph;
};

/**
 * 畳み込みの途中状態。**live と removed を分ける前**の全体を持つ。
 *
 * 分けるのを最後にするのは、**カスケードを状態ではなく導出にする**ためである。
 * 削除の時点で子孫まで消してしまうと、後から親の tombstone が解けても子孫は戻らない。
 * 直接の削除だけを覚えておき、live 集合は最後に一度求める。
 */
type FoldState = {
  nodes: Map<NodeId, GraphNode>;
  edges: Map<EdgeId, GraphEdge>;
  nodeLayouts: Map<NodeId, NodeLayout>;
  edgeLayouts: Map<EdgeId, EdgeLayout>;
  presentation: Map<string, Style>;
  /** **直接** remove された node。カスケードは `finalize` で当てる */
  tombstonedNodes: Set<NodeId>;
  /** **直接** remove された edge */
  tombstonedEdges: Set<EdgeId>;
};

function emptyState(): FoldState {
  return {
    nodes: new Map(),
    edges: new Map(),
    nodeLayouts: new Map(),
    edgeLayouts: new Map(),
    presentation: new Map(),
    tombstonedNodes: new Set(),
    tombstonedEdges: new Set(),
  };
}

/**
 * **この要素は在る**と主張する op が来たので、それを消している tombstone を解く
 * (add-wins, Phase 3 T2)。祖先まで遡るのは、子だけ戻すと孤児になるからである。
 *
 * 解く op と解かない op の線引きは `merge.ts` の `prerequisitesOf` と同じである —
 * **layout / presentation は解かない。**位置を動かすことは「在るべきだ」という主張では
 * ないし、layout の競合は「通知のみで DtR を起動しない」と決めた種別でもある。
 */
function reviveNode(s: FoldState, id: NodeId): void {
  for (const ancestor of selfAndAncestors(s, id)) {
    s.tombstonedNodes.delete(ancestor);
  }
}

/** edge を主張する op は、その edge と**両端の node** を戻す (端点が無い edge は在れない) */
function reviveEdge(s: FoldState, id: EdgeId): void {
  s.tombstonedEdges.delete(id);
  const edge = s.edges.get(id);
  if (!edge) return;
  reviveNode(s, edge.source);
  reviveNode(s, edge.target);
}

/**
 * 直接の tombstone にカスケードを当てて live / removed を分ける。
 *
 * ここで初めてカスケードを当てるので、**親の tombstone が解ければ子孫もまとめて戻る**。
 */
/**
 * @param derived metagraph の導出 node (D8)。**ふつうの sheet では undefined**
 */
function finalize(
  s: FoldState,
  derived: DerivedNodes | undefined,
): ProjectedGraph {
  const isDerived = (id: NodeId) =>
    derived !== undefined && isDerivedNodeId(derived, id);
  const removedNodes = new Set<NodeId>();
  const removedEdges = new Set<EdgeId>(s.tombstonedEdges);
  for (const id of s.tombstonedNodes) {
    // 導出 node は node.remove では消えない — 消すのは sheet.remove である (D8)
    if (isDerived(id)) continue;
    const cascade = cascadeOfNodeRemoval(s, id);
    for (const n of cascade.nodes) removedNodes.add(n);
    for (const e of cascade.edges) removedEdges.add(e);
  }

  const g: ProjectedGraph = {
    nodes: new Map(),
    edges: new Map(),
    nodeLayouts: new Map(),
    edgeLayouts: new Map(),
    presentation: s.presentation,
    removed: {
      nodes: new Map(),
      edges: new Map(),
      nodeLayouts: new Map(),
      edgeLayouts: new Map(),
    },
  };
  for (const [id, node] of s.nodes) {
    // 導出 node の id に node.add が来ても採らない。名前の正は sheet 側である (D8)
    if (isDerived(id)) continue;
    (removedNodes.has(id) ? g.removed.nodes : g.nodes).set(id, node);
  }
  for (const [id, node] of derived?.live ?? []) g.nodes.set(id, node);
  // **metagraph では、端点が live な node である edge だけを live にする。**導出 node の id は
  // SheetId から一方向に作るので、まだ届いていない sheet の導出 node は見分けられない —
  // 「sheet が在る限り受け付け、無ければ捨てる」を、在る側 (live な node) で判定する。
  // 消えた sheet の導出 node を端点にする edge も removed に回り、sheet が作り直されれば
  // 畳み直しで戻る。ふつうの sheet は今までどおり端点を問わない
  const hasEndpoint = (id: NodeId) => derived === undefined || g.nodes.has(id);
  for (const [id, edge] of s.edges) {
    const lostEndpoint = !hasEndpoint(edge.source) || !hasEndpoint(edge.target);
    (removedEdges.has(id) || lostEndpoint ? g.removed.edges : g.edges).set(
      id,
      edge,
    );
  }
  // layout は要素に従う。孤児 layout (対象が一度も add されていない) は live 側に残す —
  // 削除されたわけではないので tombstone ではない
  for (const [id, layout] of s.nodeLayouts) {
    // metagraph では layout も live な node に従う (上の edge と同じ理由)
    const gone = removedNodes.has(id) || !hasEndpoint(id);
    (gone ? g.removed.nodeLayouts : g.nodeLayouts).set(id, layout);
  }
  for (const [id, layout] of s.edgeLayouts) {
    // 端点の導出 node が消えて removed に回った edge の layout も従う
    const gone = removedEdges.has(id) || g.removed.edges.has(id);
    (gone ? g.removed.edgeLayouts : g.edgeLayouts).set(id, layout);
  }
  return g;
}

/**
 * Batch を決定論的な順序に整列する: clock → actor → id (Phase 4d-3, 設計 §3.2b)
 *
 * 第 2 キーが `timestamp` (端末のウォールクロック) だと、端末をまたぐ受信では
 * ずれ・巻き戻り・タイムゾーン設定ミスが順序を左右する。`actor` は端末一意の
 * 識別子 (4d-2, `did#deviceId`) なので、端末間でも安定した全順序になる。
 *
 * 単一 actor では退行しない: `LamportClock.tick()` は単調増加なので同一 actor 内で
 * clock は必ず一意であり、第 2 キーは発動しない (回帰テストで固定)。
 */
/**
 * 畳み込みの順に並べる (clock → actor → id)。
 *
 * **同じ元を指す merge の写しは、全順序で最初の 1 つだけを残す** (step3 Phase 1 D2)。
 * 2 人が並行に同じ branch を merge すると、同じ編集の写しが 2 つ trunk に載る。どちらを
 * 残すかを全順序で決めるので、届いた順に依らず誰の手元でも同じ写しが残る。
 */
export function orderBatches(batches: Batch[]): Batch[] {
  const sorted = [...batches].sort(compareByClockActorId);
  const seenCopies = new Set<string>();
  return sorted.filter((batch) => {
    if (!batch.copyOf) return true;
    const key = copyKeyOf(batch.copyOf);
    if (seenCopies.has(key)) return false;
    seenCopies.add(key);
    return true;
  });
}

/**
 * @param derived metagraph の導出 node (D8)。**ふつうの sheet では渡さない**
 */
export function projectBatches(
  batches: Batch[],
  derived?: DerivedNodes,
): ProjectedGraph {
  const s = emptyState();
  for (const batch of orderBatches(batches)) {
    for (const op of batch.ops) {
      // file 構造 op は projectFile が畳み込む。content projection では無視する。
      if (isFileOp(op)) continue;
      applyOp(s, op);
    }
  }
  return finalize(s, derived);
}

function applyOp(g: FoldState, op: GraphOp): void {
  switch (op.kind) {
    case 'node.add':
      g.nodes.set(op.target, {
        id: op.target,
        content: op.content,
        ...(op.label !== undefined && { label: op.label }),
        ...(op.properties && {
          properties: canonicalProperties(op.properties),
        }),
        ...(op.nodeType && { nodeType: op.nodeType }),
        ...(op.parentId !== undefined && { parentId: op.parentId }),
      });
      reviveNode(g, op.target);
      if (op.parentId !== undefined) reviveNode(g, op.parentId);
      break;
    case 'node.remove':
      // **消さずに tombstone を立てる** (add-wins, Phase 3 T2)。カスケード (子孫と
      // 端点を失うエッジ) はここでは当てない — `finalize` で導出することで、後から
      // 親の tombstone が解けたときに子孫もまとめて戻る
      g.tombstonedNodes.add(op.target);
      break;
    case 'node.setParent': {
      const node = g.nodes.get(op.target);
      if (node) {
        if (op.parentId === undefined) delete node.parentId;
        else node.parentId = op.parentId;
        reviveNode(g, op.target);
        if (op.parentId !== undefined) reviveNode(g, op.parentId);
      }
      break;
    }
    case 'edge.add':
      g.edges.set(op.target, {
        id: op.target,
        source: op.source,
        target: op.dest,
        ...(op.label !== undefined && { label: op.label }),
        ...(op.properties && {
          properties: canonicalProperties(op.properties),
        }),
      });
      // edge を張ることは「両端の node が在る」という主張でもある
      reviveEdge(g, op.target);
      break;
    case 'edge.remove':
      g.tombstonedEdges.add(op.target);
      break;
    case 'edge.reconnect': {
      const edge = g.edges.get(op.target);
      if (edge) {
        edge.source = op.source;
        edge.target = op.dest;
        reviveEdge(g, op.target);
        // 端の接続点も付け替えの一部 (#479)。**省略は「決めていない」= 表示のときに自動で決める**。
        // 前の接続点を残すと、別の node の辺を指したまま残る
        const {
          sourceHandle: _s,
          targetHandle: _t,
          ...rest
        } = g.edgeLayouts.get(op.target) ?? { edgeId: op.target };
        g.edgeLayouts.set(op.target, {
          ...rest,
          ...(op.sourceHandle !== undefined && {
            sourceHandle: op.sourceHandle,
          }),
          ...(op.targetHandle !== undefined && {
            targetHandle: op.targetHandle,
          }),
        });
      }
      break;
    }
    case 'node.setContent': {
      const node = g.nodes.get(op.target);
      if (node) {
        node.content = op.content;
        reviveNode(g, op.target);
      }
      break;
    }
    case 'node.setLabel': {
      const node = g.nodes.get(op.target);
      if (node) {
        node.label = op.label;
        reviveNode(g, op.target);
      }
      break;
    }
    case 'node.setProperty': {
      const node = g.nodes.get(op.target);
      if (node) {
        node.properties = applyPropertyChange(node.properties, op);
        reviveNode(g, op.target);
      }
      break;
    }
    case 'edge.setLabel': {
      const edge = g.edges.get(op.target);
      if (edge) {
        edge.label = op.label;
        reviveEdge(g, op.target);
      }
      break;
    }
    case 'edge.setProperty': {
      const edge = g.edges.get(op.target);
      if (edge) {
        edge.properties = applyPropertyChange(edge.properties, op);
        reviveEdge(g, op.target);
      }
      break;
    }
    // 旧形式 (置換)。既存の op-log に積まれているので読む。新規には発行しない (ANA-208)
    case 'node.setProperties': {
      const node = g.nodes.get(op.target);
      if (node) {
        node.properties = canonicalProperties(op.properties);
        reviveNode(g, op.target);
      }
      break;
    }
    case 'edge.setProperties': {
      const edge = g.edges.get(op.target);
      if (edge) {
        edge.properties = canonicalProperties(op.properties);
        reviveEdge(g, op.target);
      }
      break;
    }
    case 'node.setLayout': {
      // 部分更新: 移動 (x/y) と リサイズ (width/height) を独立に畳み込む
      const prev = g.nodeLayouts.get(op.target) ?? { nodeId: op.target };
      g.nodeLayouts.set(op.target, {
        ...prev,
        ...(op.x !== undefined && { x: op.x }),
        ...(op.y !== undefined && { y: op.y }),
        ...(op.width !== undefined && { width: op.width }),
        ...(op.height !== undefined && { height: op.height }),
      });
      break;
    }
    case 'edge.setLayout': {
      const prev = g.edgeLayouts.get(op.target) ?? { edgeId: op.target };
      g.edgeLayouts.set(op.target, {
        ...prev,
        ...(op.sourceHandle !== undefined && { sourceHandle: op.sourceHandle }),
        ...(op.targetHandle !== undefined && { targetHandle: op.targetHandle }),
        ...(op.pathType !== undefined && { pathType: op.pathType }),
      });
      break;
    }
    case 'edge.setStyle': {
      // 線種は edge.setLayout の pathType に書く (#409)。それ以前の画面は線種をここ (presentation) に
      // 書いていて、誰も読まずに読み直すと消えていた。手元の op-log に残っている選択は拾って戻す
      // (同期はされない — presentation は送らないので、相手の手元にはもともと無い)
      const pathType = EdgePathTypeSchema.safeParse(op.style.pathType);
      if (pathType.success) {
        const prev = g.edgeLayouts.get(op.target) ?? { edgeId: op.target };
        g.edgeLayouts.set(op.target, { ...prev, pathType: pathType.data });
      }
      const prev = g.presentation.get(op.target) ?? {};
      g.presentation.set(op.target, { ...prev, ...op.style });
      break;
    }
    case 'node.setStyle': {
      const prev = g.presentation.get(op.target) ?? {};
      g.presentation.set(op.target, { ...prev, ...op.style });
      break;
    }
    case 'edge.setLabelOffset': {
      // label の位置は layout (#409)。edge の layout に載せ、Sheet と画面に出す
      const prev = g.edgeLayouts.get(op.target) ?? { edgeId: op.target };
      g.edgeLayouts.set(op.target, {
        ...prev,
        labelOffsetX: op.offsetX,
        labelOffsetY: op.offsetY,
      });
      break;
    }
  }
}

/** projection を既存の `Sheet` 形式へ変換する (エディタ・エクスポート・入出力の受け口) */
export function toSheet(
  g: ProjectedGraph,
  meta: {
    id: SheetId;
    name: string;
    description?: string;
    templateIds?: TemplateRef[];
    properties?: Record<PropertyName, unknown>;
  },
): Sheet {
  return {
    id: meta.id,
    name: meta.name,
    ...(meta.description !== undefined && { description: meta.description }),
    ...(meta.templateIds !== undefined && { templateIds: meta.templateIds }),
    ...(meta.properties !== undefined && { properties: meta.properties }),
    nodes: [...g.nodes.values()],
    edges: [...g.edges.values()],
    layouts: [...g.nodeLayouts.values()],
    edgeLayouts: [...g.edgeLayouts.values()],
  };
}

// --- file projection (Batch[] → GraphFile, §3.3) ---

/** シート/ファイル構造の畳み込み状態。単純 LWW (single-actor 前提, critic H2-new) */
type FileStructure = {
  file: { name: string; description?: string };
  /**
   * ファイルが削除済みか (ANA-127)。**remove-wins で sticky** — 一度立つと後続の op で
   * 降りない。`sheet.remove` が add-wins (`sheet.create` で復活する) なのと非対称だが、
   * ファイルには「再作成」に相当する op が無いので add-wins にする意味が無い。
   */
  deleted: boolean;
  /** live シート: id → メタ + createClock (reorder reconcile の tiebreak) */
  sheets: Map<
    SheetId,
    {
      name: string;
      description?: string;
      /** 作成時に決まる template。`sheet.setName` 等では変わらない (設計 D1) */
      templateIds?: TemplateRef[];
      /**
       * シートのプロパティ (`sheet.setProperty`)。キーごとに全順序で後勝ち。
       * **作成し直すと空に戻る** — `sheet.create` はメタを丸ごと置き直す (add-wins)
       */
      properties?: Record<PropertyName, unknown>;
      createClock: number;
    }
  >;
  /**
   * 一度でも作られた sheet。metagraph で、消えた sheet の導出 node を見分けるのに使う
   * (その導出 node への layout と edge を removed に回す, D8)
   */
  created: Set<SheetId>;
  /** 最新の sheet.reorder の順序 (未指定なら null) */
  order: SheetId[] | null;
};

/** file カテゴリ op を畳み込んで構造 (ファイルメタ・live シート・順序) を導出する */
function foldFileStructure(orderedBatches: Batch[]): FileStructure {
  const s: FileStructure = {
    file: { name: '' },
    deleted: false,
    sheets: new Map(),
    order: null,
    created: new Set(),
  };
  for (const batch of orderedBatches) {
    for (const op of batch.ops) {
      if (isFileOp(op)) applyFileOp(s, op, batch.clock);
    }
  }
  return s;
}

function applyFileOp(s: FileStructure, op: FileOp, clock: number): void {
  switch (op.kind) {
    case 'sheet.create':
      // add-wins: create でシートを live 化する (再作成は tombstone を解除)
      s.sheets.set(op.target, {
        name: op.name,
        ...(op.description !== undefined && { description: op.description }),
        ...(op.templateIds !== undefined && { templateIds: op.templateIds }),
        createClock: clock,
      });
      s.created.add(op.target);
      break;
    case 'sheet.remove':
      // remove-wins: live 集合から外す。content は projection 時に無視される
      s.sheets.delete(op.target);
      break;
    case 'sheet.setName': {
      const meta = s.sheets.get(op.target);
      if (meta) meta.name = op.name;
      break;
    }
    case 'sheet.setDescription': {
      const meta = s.sheets.get(op.target);
      if (meta) {
        if (op.description === undefined) delete meta.description;
        else meta.description = op.description;
      }
      break;
    }
    case 'sheet.setProperty': {
      const meta = s.sheets.get(op.target);
      if (!meta) break;
      const properties = { ...meta.properties };
      if (op.value === undefined) delete properties[op.name];
      else setOwnProperty(properties, op.name, op.value); // #289
      if (Object.keys(properties).length === 0) delete meta.properties;
      else meta.properties = properties;
      break;
    }
    case 'sheet.reorder':
      s.order = op.order;
      break;
    case 'file.setName':
      s.file.name = op.name;
      break;
    case 'file.setDescription':
      if (op.description === undefined) delete s.file.description;
      else s.file.description = op.description;
      break;
    case 'file.remove':
      // sticky: 一度立ったら降ろさない (FileStructure.deleted のコメント参照)
      s.deleted = true;
      break;
  }
}

/**
 * シート順序を reconcile する (§3.3, レビュー H2)。
 * 最新 reorder の順に並べ、order に無い live シートを createClock 昇順で末尾に追加する。
 * 並行編集対応ではなく「孤立シートを表示から落とさない防御」。
 */
function reconcileOrder(s: FileStructure): SheetId[] {
  const live = s.sheets;
  const ordered = (s.order ?? []).filter((id) => live.has(id));
  const inOrder = new Set(ordered);
  const missing = [...live.keys()]
    .filter((id) => !inOrder.has(id))
    .sort((a, b) => {
      const ca = live.get(a)?.createClock ?? 0;
      const cb = live.get(b)?.createClock ?? 0;
      return ca - cb || (a as string).localeCompare(b as string);
    });
  return [...ordered, ...missing];
}

/**
 * その sheet が metagraph なら、File の sheet の一覧から導出 node を求める (D8)。
 *
 * **metagraph 自身も導出 node にする** (step3 Phase 4 Q4, 仕様: metagraph 自身も特殊な sheet として
 * metagraph に登場する)。Phase 1 では「一覧を見せる view であって一覧の中のグラフではない」として
 * 除いていたが、複数の metagraph が互いを指す (視点どうしの関係を書く) には、metagraph も node である
 * 必要がある
 */
function derivedNodesOf(
  structure: FileStructure,
  meta: { properties?: Record<PropertyName, unknown> } | undefined,
): DerivedNodes | undefined {
  if (meta === undefined || sheetKindOf(meta) !== METAGRAPH_SHEET_KIND) {
    return undefined;
  }
  const shown = [...structure.sheets].map(([id, m]) => ({ id, name: m.name }));
  return derivedNodesFor(shown, structure.created);
}

/**
 * 操作ログ (Batch[]) を `GraphFile` へ射影する (D4 の読み取り経路)。
 * file 構造 op でファイルメタ・シート集合・順序を畳み込み、
 * content batch を sheetId でグルーピングして各シートを `projectBatches` で fold する。
 */
export function projectFile(batches: Batch[], fileId: FileId): GraphFile {
  const ordered = orderBatches(batches);
  const structure = foldFileStructure(ordered);

  // content batch を sheetId でグルーピング (live シートのみ)
  const bySheet = new Map<SheetId, Batch[]>();
  for (const batch of ordered) {
    const sheetId = batch.sheetId;
    if (sheetId === undefined) continue; // file 構造 batch / scope 無し
    if (!structure.sheets.has(sheetId)) continue; // 削除済み・未作成シートの content は無視
    const arr = bySheet.get(sheetId);
    if (arr) arr.push(batch);
    else bySheet.set(sheetId, [batch]);
  }

  // 参照の graph node (#347) の名前を引く一覧。消えた sheet は載せない (消えた参照として残る)
  const liveSheets = [...structure.sheets].map(([id, m]) => ({
    id,
    name: m.name,
  }));
  const sheets: Sheet[] = reconcileOrder(structure).map((sheetId) => {
    const meta = structure.sheets.get(sheetId);
    const g = projectBatches(
      bySheet.get(sheetId) ?? [],
      derivedNodesOf(structure, meta),
    );
    return resolveSheetRefs(
      toSheet(g, {
        id: sheetId,
        name: meta?.name ?? '',
        ...(meta?.description !== undefined && {
          description: meta.description,
        }),
        ...(meta?.templateIds !== undefined && {
          templateIds: meta.templateIds,
        }),
        ...(meta?.properties !== undefined && { properties: meta.properties }),
      }),
      liveSheets,
    );
  });

  return {
    id: fileId,
    name: structure.file.name,
    ...(structure.file.description !== undefined && {
      description: structure.file.description,
    }),
    sheets,
  };
}

/**
 * op-log にファイル削除 (`file.remove`) が含まれるかを判定する (ANA-127)。
 *
 * `projectFile` と別の関数にしてあるのは、**判定したい側が projection を要らない**
 * からである。ローカルの一覧 (`listOplogFiles`) は projection と併用するが、
 * 受信側の discovery (`discoverRemoteFiles`) は「materialize するかどうか」を
 * 決めるだけで、中身を組み立てる必要が無い。`GraphFile` に削除フラグを足さないのも
 * 同じ理由による — 削除済みファイルは `GraphFile` として表に出てはいけない。
 *
 * **順序に依存しない** — remove-wins で sticky (`FileStructure.deleted`) なので、
 * 存在検査で足りる。したがって `orderBatches` を通す必要が無く、受信した生の
 * batch 列にもそのまま使える。
 */
export function isFileDeleted(batches: readonly Batch[]): boolean {
  return batches.some((batch) =>
    batch.ops.some((op) => op.kind === 'file.remove'),
  );
}
