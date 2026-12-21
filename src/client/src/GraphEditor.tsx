import type {
  EdgeId,
  EdgeLayout,
  GraphEdge,
  GraphNode,
  NodeId,
  NodeKindRef,
  NodeLayout,
  SheetId,
  SheetName,
} from '@conversensus/shared';
import {
  autoEdgeKind,
  copiedDefaultsOf,
  DERIVED_FROM_SHEET_PROPERTY,
  displayKindLabel,
  type EdgeKindRef,
  effectiveTemplateProperties,
  isFixedTemplateProperty,
  kindDescriptionIn,
  kindPropertyLabels,
  kindPropertyOf,
  nodeKindIn,
  nodeKindsOf,
  sheetKindOf,
  sheetRefOf,
  TEMPLATE_SHEET_KIND,
  type Template,
  templatePropertyLabels,
} from '@conversensus/shared';
import {
  Background,
  type Connection,
  Controls,
  type Edge,
  type EdgeChange,
  MiniMap,
  type NodeChange,
  type OnConnect,
  type OnReconnect,
  Panel,
  ReactFlow,
  ReactFlowProvider,
  useEdgesState,
  useNodesState,
  useReactFlow,
  type Viewport,
} from '@xyflow/react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { color, font, radius, space } from './theme';
import '@xyflow/react/dist/style.css';
import type { FileId, SearchHit, Sheet } from '@conversensus/shared';
import { AlertDialog } from './AlertDialog';
import { EdgeContextMenu } from './EdgeContextMenu';
import { EdgeKindMenu } from './EdgeKindMenu';
import { EventDispatchContext } from './EventDispatchContext';
import { type GraphEvent, makeEventBase } from './events/GraphEvent';
import { arrangeNodes } from './graph/arrange';
import { ConnectionsPanel } from './graph/ConnectionsPanel';
import { contentOf, createChangeGate } from './graph/changeGate';
import { DuplicateKindsWarning } from './graph/DuplicateKindsWarning';
import { deletionTargets } from './graph/deletion';
import { ELEVATE_EDGES_ON_SELECT } from './graph/edgeLabelZIndex';
import {
  type GraphEditorControls,
  type PropertyTarget,
  propertyTargetKey,
} from './graph/editorControls';
import { exportPng } from './graph/exportPng';
import {
  handlesAfterReconnect,
  shapeOfInternalNode,
  withFacingHandles,
} from './graph/facingSides';
import {
  FLOW_CONNECTION_MODE,
  FLOW_EDGE_TYPES,
  FLOW_NODE_TYPES,
} from './graph/flowTypes';
import { GraphNodeProvider } from './graph/graphNodeContext';
import {
  type EdgeViolationOf,
  EdgeViolationProvider,
  type KindLabelOf,
  KindLabelProvider,
  type KindPlaceholderOf,
  KindPlaceholderProvider,
} from './graph/kindLabelContext';
import { NodeConnectionsContext } from './graph/NodeConnectionsContext';
import type { Point } from './graph/panelPlacement';
import { type RevealElementKind, revealPointOf } from './graph/revealPoint';
import {
  droppedSheet,
  droppedSheetId,
  endSheetDrag,
  isSheetDrag,
  SHEET_DRAG_EFFECT,
  sheetRefNodeEvent,
} from './graph/sheetRefDrop';
import {
  canConnectByTemplate,
  canReconnectByTemplate,
  edgeKindCandidatesFor,
  edgeViolationsIn,
} from './graph/templateEdge';
import {
  DEFAULT_EDGE_PATH_TYPE,
  DEFAULT_NODE_STYLE,
  fromFlowEdges,
  fromFlowNodes,
  GROUP_NODE_TYPE,
  IMAGE_NODE_TYPE,
  toFlowAndGhostEdges,
  toFlowAndGhostNodes,
} from './graphTransform';
import { useClipboard } from './hooks/useClipboard';
import { edgeEndsOf, useEdgeContextMenu } from './hooks/useEdgeContextMenu';
import {
  type DispatchOptions,
  type UndoState,
  useEventStore,
} from './hooks/useEventStore';
import { useFitOnResize } from './hooks/useFitOnResize';
import {
  type GroupAbility,
  groupAbilityOf,
  useGroupNodes,
} from './hooks/useGroupNodes';
import { useImageIntake } from './hooks/useImageIntake';
import { useNodeDragTracking } from './hooks/useNodeDragTracking';
import { useNodeTypeMenu } from './hooks/useNodeTypeMenu';
import { messages, useLocale, useMessages } from './i18n/messages';
import { ImageErrorProvider } from './images/imageErrorContext';
import { NodeCreationContext } from './NodeCreationContext';
import type { NodeTypeOption } from './NodeTypeMenu';
import { NodeTypeMenu } from './NodeTypeMenu';
import type { ActionEnv } from './nodeActions/flowContext';
import { NodeActionBar } from './nodeActions/NodeActionBar';
import { NodeActionDialog } from './nodeActions/NodeActionDialog';
import { NodeActionMenu } from './nodeActions/NodeActionMenu';
import { useNodeActions } from './nodeActions/useNodeActions';
import { addablePropertyNames } from './property/propertyRows';
import { useReadOnly } from './readOnlyContext';

/** 検索結果から要素へ寄せるときの拡大率 (step2 Phase 7) */
const REVEAL_ZOOM = 1.2;
/** 寄せるのにかける時間。一瞬で飛ぶと、どこからどこへ動いたのか分からない */
const REVEAL_DURATION_MS = 400;
type Props = {
  /**
   * 表示するシート (step3 Phase 3 S3-2)。**File 全体は受け取らない** — 以前は File を受け取り
   * File を返していたので、親は「開いている File の state」を 1 つ持つしかなく、branch を
   * 見るにもその state のシートを差し替えるしかなかった (設計 F1)
   */
  sheet: Sheet;
  /** 再 seed の契機と PNG のファイル名にだけ使う */
  fileId: FileId;
  fileName: string;
  /** canvas の中身が変わったときに、そのシートを返す */
  onSheetChange: (sheet: Sheet) => void;
  // ファイル単位の操作ログ tap (W3c1)。App から渡され content 編集を op-log へ流す。
  // sheetId は content batch へ付与される (W3c2)。
  syncRecord: (event: GraphEvent, sheetId?: SheetId) => void;
  addedNodeIds?: Set<string>;
  updatedNodeIds?: Set<string>;
  addedEdgeIds?: Set<string>;
  updatedEdgeIds?: Set<string>;
  deletedNodes?: GraphNode[];
  deletedEdges?: GraphEdge[];
  deletedNodeLayouts?: NodeLayout[];
  deletedEdgeLayouts?: EdgeLayout[];
  graphKey?: string;
  undoStateMap?: React.MutableRefObject<Map<string, UndoState>>;
  /**
   * 表示の位置と拡大を `graphKey` ごとに覚える所 (#405)。タブを切り替えるとこの部品は作り直されるので、
   * 覚えていないと戻るたびに全体表示 (fit) になり、拡大して見ていた所を見失う
   */
  viewportMap?: React.MutableRefObject<Map<string, Viewport>>;
  // 受信 swap の世代番号 (Phase 4e-3/4e-4)。同一 file.id のまま activeFile が受信で
  // 差し替わったとき、この値の増加を契機に React Flow の state を再 seed する。
  receiveEpoch?: number;
  /**
   * このシートに当てた template の実体 (step3 Phase 4 S4-1b)。**当たっていなければ空**で、空で
   * あることが「種別の段を出さない」「接続に制約をかけない」の両方の根拠になる (設計 D1/D3/D5)。
   * template graph の切断面の解決は op-log を読むので、外 (`useResolvedTemplates`) が行う
   */
  templates: readonly Template[];
  /**
   * dispatch の前の読み替え (step3 Phase 4 S4-2b)。null を返すと dispatch しない。metagraph の
   * graph node への操作をシートの操作に回すのに使う (`splitMetagraphEvent`)
   */
  transformEvent?: (event: GraphEvent) => GraphEvent | null;
  /**
   * graph node の口。graph node のダブルクリックでそのシートを開く。名前の変更は選んで Enter / F2
   *
   * - metagraph (step3 Phase 4 S4-2b): `onAdd` を渡すと、種類のメニューに「グラフ」が出る (シートを作って置く)
   * - ふつうの sheet の参照の graph node (#347): `sheets` (同じ File の sheet の一覧) を渡すと、サイドバーから
   *   落とした sheet を参照の graph node として置け、指す sheet が一覧に無い node は「消えた」と見せる
   */
  graphNodes?: {
    onOpen: (sheetId: SheetId) => void;
    onAdd?: (position: { x: number; y: number }) => void;
    sheets?: readonly { id: SheetId; name: SheetName }[];
    /**
     * graph node の名前を変えられるか (既定は真)。改名は sheet の改名で、trunk に直接書く。branch・merger の
     * 結果を見ている間は偽にする — branch の中の編集のつもりが trunk の sheet の名前を変えてしまう
     */
    renamable?: boolean;
  };
  /**
   * 外から呼べる口 (step3 Phase 3 S3-4a)。描かれている間は口を、外されるときは null を渡す。
   * ヘッダ (undo・グループ化・PNG) と検索・property editor はこの口を通して canvas に触れる
   */
  onControls?: (controls: GraphEditorControls | null) => void;
  /**
   * 選ばれている要素 (property editor の対象) が変わった (S3-4a)。**中身が変わったときだけ**
   * 呼ぶ。選択の正は React Flow にあり、これは写しである (設計 S3-4 の U1)
   */
  onSelectionChange?: (target: PropertyTarget | undefined) => void;
  /** ヘッダの「group にまとめる / 解く」を押せるか (#269)。変わったときだけ知らせる */
  onGroupAbilityChange?: (ability: GroupAbility) => void;
  /** map を出すか (ヘッダの on/off, #182)。既定は出す */
  showMap?: boolean;
  /**
   * 読み取り専用のときに canvas の上に出す理由。既定は再参加の後の同期待ち (step2 Phase 2 S6)。
   * null なら出さない — 読むだけの画面 (#432) は、理由をヘッダで言っている
   */
  readOnlyNotice?: string | null;
  /**
   * node の操作の文脈 (計画 node-actions-request-module.md N2): 操作する人と、引数の候補 (File の参加者)。
   * どの操作があるかは module が決める (`NodeActionsProvider`)。無ければ誰でもない・候補なし
   */
  actionEnv?: ActionEnv;
};

/** 読み取り専用のときの node の作り口。何もしない */
const INERT_CREATION = { openNodeTypeMenu: () => {} };

/** `actionEnv` が渡されないとき */
const NO_ACTION_ENV: ActionEnv = { me: undefined, participants: [] };

/**
 * 縮小の下限 (#250 無限キャンバス)。React Flow の既定は 0.5 で、大きなグラフは「全体を表示」でも
 * 一画面に収まらなかった。node の文字が読めなくなる所まで縮めても、形と置き場所は見える
 */
export const MIN_ZOOM = 0.05;

function GraphEditorInner({
  sheet: activeSheet,
  fileId,
  fileName,
  onSheetChange,
  syncRecord,
  addedNodeIds,
  updatedNodeIds,
  addedEdgeIds,
  updatedEdgeIds,
  deletedNodes,
  deletedEdges,
  deletedNodeLayouts,
  deletedEdgeLayouts,
  graphKey,
  undoStateMap,
  viewportMap,
  receiveEpoch,
  templates,
  transformEvent,
  graphNodes,
  onControls,
  onSelectionChange,
  onGroupAbilityChange,
  showMap = true,
  actionEnv = NO_ACTION_ENV,
  readOnlyNotice: givenReadOnlyNotice,
}: Props) {
  const t = useMessages();
  const readOnlyNotice =
    givenReadOnlyNotice === undefined
      ? t.graph.readOnlyCatchingUp
      : givenReadOnlyNotice;
  const {
    screenToFlowPosition,
    getNodes,
    getInternalNode,
    setCenter,
    fitView,
  } = useReactFlow();
  // キャンバスの大きさが変わったら表示を合わせ直す。自分で動かした後は動かさない (#257)
  // 前に見ていた表示 (#405)。あればそこから始め、全体表示にしない。戻した表示は利用者が選んだものなので、
  // キャンバスの大きさが変わっても合わせ直さない
  const [savedViewport] = useState(() =>
    graphKey ? viewportMap?.current.get(graphKey) : undefined,
  );
  const fitOnResize = useFitOnResize(fitView, {
    userMoved: savedViewport !== undefined,
  });
  const onMoveEnd = useCallback(
    (_event: unknown, viewport: Viewport) => {
      if (graphKey) viewportMap?.current.set(graphKey, viewport);
    },
    [graphKey, viewportMap],
  );
  // 再参加した後、同期が済むまでは編集させない (step2 Phase 2 S6)。
  // **props ではなく context で受ける** — 途中の層はこの値に用が無い
  const readOnly = useReadOnly();

  const nodeKinds = useMemo(() => nodeKindsOf(templates), [templates]);
  /** 種類の名前を見る人の言語で表示する (#356)。node・edge の部品へは context で渡す */
  const locale = useLocale();
  const kindLabelOf = useCallback<KindLabelOf>(
    (element, properties, label) =>
      displayKindLabel(templates, element, properties, label, locale),
    [templates, locale],
  );
  // 本文が空の node に、種類の content (template graph の本文) を薄く出す (template-update K13、#411)。
  // markdown の種類だけ — image の種類の content は適用先で使わない (template-update.md)
  const kindPlaceholderOf = useCallback<KindPlaceholderOf>(
    (properties) => {
      for (const t of templates) {
        const kind = nodeKindIn(t, properties);
        if (kind && kind.nodeType === undefined) {
          return kindDescriptionIn(kind, locale);
        }
      }
      return undefined;
    },
    [templates, locale],
  );

  const ghostDeletedNodeIds = useMemo(
    () => new Set((deletedNodes ?? []).map((n) => n.id)),
    [deletedNodes],
  );

  const [nodes, setNodes, onNodesChange] = useNodesState(
    toFlowAndGhostNodes(
      activeSheet?.nodes ?? [],
      activeSheet?.layouts ?? [],
      deletedNodes ?? [],
      deletedNodeLayouts ?? [],
      addedNodeIds,
      updatedNodeIds,
    ),
  );
  const [edges, setEdges, onEdgesChange] = useEdgesState(
    toFlowAndGhostEdges(
      activeSheet?.edges ?? [],
      activeSheet?.edgeLayouts ?? [],
      deletedEdges ?? [],
      deletedEdgeLayouts ?? [],
      ghostDeletedNodeIds,
      addedEdgeIds,
      updatedEdgeIds,
    ),
  );

  /**
   * 今の edge。**React Flow の `getEdges` を使わない** — あちらが返すのは表示のための接続点を当てた後の edge
   * (`shownEdges`) で、削除の undo や複製で保存すると、自動の端が固定されてしまう (#479)
   */
  const edgesRef = useRef(edges);
  edgesRef.current = edges;
  const getEdges = useCallback(() => edgesRef.current, []);

  // 種類の規則を外れた edge (template-update D5)。pull で template が変わると既にある edge が外れることが
  // あるが、消しも置き換えもせず、印で見せる (K2)
  const edgeViolations = useMemo(
    () => edgeViolationsIn(templates, nodes, edges),
    [templates, nodes, edges],
  );
  // 接続点を持たない端 (繋ぎ替えていない端) に、向かい合う辺の接続点を当てる (#256・#479)。
  // **表示だけ** — React Flow が線と付け替えのつかみ所を同じ所に描くため (段 2 の実機の確認 W7)。
  // nodes が変われば (測られた・動いた) 当て直す
  // biome-ignore lint/correctness/useExhaustiveDependencies: nodes は getInternalNode の中身が変わった合図
  const shownEdges = useMemo(
    () =>
      withFacingHandles(edges, (id) =>
        shapeOfInternalNode(getInternalNode(id)),
      ),
    [edges, nodes, getInternalNode],
  );
  const edgeViolationFor = useCallback<EdgeViolationOf>(
    (edgeId) => edgeViolations.get(edgeId),
    [edgeViolations],
  );

  // 画像の受け入れに失敗した理由 (上限超過・保存失敗)。App へ持ち上げず GraphEditor 内で
  // 出す — 既に 14 個ある GraphEditorProps をこのために増やす理由が無い
  const [imageError, setImageError] = useState<string | null>(null);

  // 常に最新の sheet / onSheetChange / deleted items を参照するための ref
  const sheetRef = useRef(activeSheet);
  sheetRef.current = activeSheet;
  const fileNameRef = useRef(fileName);
  fileNameRef.current = fileName;
  const onSheetChangeRef = useRef(onSheetChange);
  onSheetChangeRef.current = onSheetChange;
  const deletedNodesRef = useRef(deletedNodes);
  deletedNodesRef.current = deletedNodes;
  const deletedEdgesRef = useRef(deletedEdges);
  deletedEdgesRef.current = deletedEdges;
  const deletedNodeLayoutsRef = useRef(deletedNodeLayouts);
  deletedNodeLayoutsRef.current = deletedNodeLayouts;
  const deletedEdgeLayoutsRef = useRef(deletedEdgeLayouts);
  deletedEdgeLayoutsRef.current = deletedEdgeLayouts;

  // canvas の変化のうち中身が変わったものだけを親へ通す (寸法の計測・差分の色・選択は
  // 通さない)。**時刻や回数ではなく中身で見分ける** — 理由は `graph/changeGate.ts`
  const changeGate = useRef(createChangeGate()).current;

  /**
   * property editor が対象にしている要素 (step2 Phase 4 Q2)。
   *
   * **node を優先する。**両方選ばれていることがあり得るが、editor は 1 つの要素の
   * 表である。ゴーストは対象外 — 消された要素のプロパティを編集させても行き先が無い。
   * 選択の観測経路は React Flow の nodes/edges にしか無いので、そこから読む
   */
  const isTemplateGraph = sheetKindOf(activeSheet) === TEMPLATE_SHEET_KIND;
  const propertyTarget = useMemo((): PropertyTarget | undefined => {
    const node = nodes.find((n) => n.selected && !n.data?.ghost);
    if (node) {
      const properties = node.data?.properties as
        | Record<string, unknown>
        | undefined;
      return {
        kind: 'node',
        id: node.id,
        // **id をそのまま出さない** — UUID は人に読めない。本文か種別で呼ぶ
        title: String(node.data?.content || node.data?.label || 'node'),
        properties,
        addable: [],
        kindLabels: kindPropertyLabels(templates, 'node', properties, locale),
        ...templateTargetOf(templates, 'node', properties),
        ...(isTemplateGraph && { templateGraph: true }),
      };
    }
    const edge = edges.find((e) => e.selected && !e.data?.ghost);
    if (edge) {
      const properties = edge.data?.properties as
        | Record<string, unknown>
        | undefined;
      return {
        kind: 'edge',
        id: edge.id,
        title: String(edge.label || messages().graph.unnamedEdge),
        properties,
        // **候補は edge にしか無い** — 宣言を持つのは `EdgeKind` だけである
        addable: addablePropertyNames(templates, properties),
        kindLabels: kindPropertyLabels(templates, 'edge', properties, locale),
        ...templateTargetOf(templates, 'edge', properties),
        ...(isTemplateGraph && { templateGraph: true }),
      };
    }
    return undefined;
  }, [nodes, edges, templates, locale, isTemplateGraph]);

  // 選択の写しを外へ知らせる (S3-4a)。**中身が変わったときだけ** — nodes はドラッグの
  // 間じゅう変わるので、毎回知らせると App がドラッグの各フレームで描き直す
  const selectionKeyRef = useRef<string | null>(null);
  useEffect(() => {
    const key = propertyTargetKey(propertyTarget);
    if (selectionKeyRef.current === key) return;
    selectionKeyRef.current = key;
    onSelectionChange?.(propertyTarget);
  }, [propertyTarget, onSelectionChange]);

  const groupAbility = useMemo(() => groupAbilityOf(nodes), [nodes]);
  const { canGroup, canUngroup } = groupAbility;
  const canArrange = !readOnly;
  useEffect(() => {
    onGroupAbilityChange?.({ canGroup, canUngroup, canArrange });
  }, [canGroup, canUngroup, canArrange, onGroupAbilityChange]);

  // 結果の 1 件をグラフで示す (仕様「ダブル・クリックにより, グラフ内で対象を
  // ハイライト表示」)。**React Flow の選択に寄せる** — 差分の色 (diffType の緑/橙) と
  // 混ざらず、再 seed のたびにハイライトを塗り直す配線も要らない
  // つながりのダイアログ (#441) の行からも同じ寄せ方を使う
  const reveal = useCallback(
    (kind: RevealElementKind, id: string) => {
      const isNode = kind === 'node';
      setNodes((current) =>
        current.map((n) => ({ ...n, selected: isNode && n.id === id })),
      );
      setEdges((current) =>
        current.map((e) => ({ ...e, selected: !isNode && e.id === id })),
      );
      // 画面の外に居る要素を選んだだけでは、選んだことが見えないので中央に寄せる。
      // 寄せ先は group の中でも絶対座標で求める (#442)
      const point = revealPointOf(kind, id, getNodes(), getEdges());
      if (!point) return false;
      setCenter(point.x, point.y, {
        zoom: REVEAL_ZOOM,
        duration: REVEAL_DURATION_MS,
      });
      return true;
    },
    [getNodes, getEdges, setCenter, setNodes, setEdges],
  );
  const handleReveal = useCallback(
    (hit: SearchHit) => reveal(hit.elementKind, hit.id),
    [reveal],
  );

  // つながりのダイアログ (#441) で見ている node。Sheet を替えたら閉じる
  const [connectionsOf, setConnectionsOf] = useState<{
    nodeId: NodeId;
    at: Point;
  } | null>(null);
  const openConnections = useCallback(
    (nodeId: NodeId, at: Point) => setConnectionsOf({ nodeId, at }),
    [],
  );
  // biome-ignore lint/correctness/useExhaustiveDependencies: Sheet が替わったときだけ閉じる
  useEffect(() => {
    setConnectionsOf(null);
  }, [activeSheet.id]);
  const connectionsNodeExists =
    connectionsOf !== null &&
    activeSheet.nodes.some((n) => n.id === connectionsOf.nodeId);
  // 見ていた node が消えたら閉じる (隠すだけだと、undo で node が戻ったときにまた開く)
  useEffect(() => {
    if (connectionsOf && !connectionsNodeExists) setConnectionsOf(null);
  }, [connectionsOf, connectionsNodeExists]);
  const shownConnectionsOf = connectionsNodeExists ? connectionsOf : null;

  // fileId / シートが変わったとき、および受信 swap (receiveEpoch の増加,
  // Phase 4e-3) のとき React Flow の state をリセットする。受信 swap は file.id が
  // 同一のままファイル内容が差し替わるため、epoch を依存に入れないと画面に出ない
  // (4e-4 実機で発見)。swap は reprojectAfterReceive が「編集中でない・pending 0」を
  // 保証した後にしか起きないので、ここで無条件に再 seed してよい。
  // biome-ignore lint/correctness/useExhaustiveDependencies: fileId / シート / receiveEpoch の変化のみをトリガーにする意図的な設計
  useEffect(() => {
    const sheet = sheetRef.current;
    const seededNodes = toFlowAndGhostNodes(
      sheet.nodes,
      sheet.layouts ?? [],
      deletedNodesRef.current ?? [],
      deletedNodeLayoutsRef.current ?? [],
      addedNodeIds,
      updatedNodeIds,
    );
    const seededEdges = toFlowAndGhostEdges(
      sheet.edges,
      sheet.edgeLayouts ?? [],
      deletedEdgesRef.current ?? [],
      deletedEdgeLayoutsRef.current ?? [],
      new Set((deletedNodesRef.current ?? []).map((n) => n.id)),
      addedEdgeIds,
      updatedEdgeIds,
    );
    // 置き直した中身は親が既に知っているので、それ自体は変化として通さない
    changeGate.seed(contentOf(seededNodes, seededEdges));
    setNodes(seededNodes);
    setEdges(seededEdges);
  }, [fileId, activeSheet.id, receiveEpoch, setNodes, setEdges]);

  // コンフリクト状態が変わったらノード/エッジのスタイルだけ更新。
  // nodes/edges が変わるので onChange の effect は走るが、中身は変わらないので
  // changeGate が通さない
  useEffect(() => {
    setNodes((current) =>
      current.map((n) => {
        const dt: 'add' | 'update' | undefined = addedNodeIds?.has(n.id)
          ? 'add'
          : updatedNodeIds?.has(n.id)
            ? 'update'
            : undefined;
        return {
          ...n,
          data: { ...n.data, diffType: dt },
        };
      }),
    );
  }, [addedNodeIds, updatedNodeIds, setNodes]);

  useEffect(() => {
    setEdges((current) =>
      current.map((e) => {
        const added = addedEdgeIds?.has(e.id) ?? false;
        const updated = updatedEdgeIds?.has(e.id) ?? false;
        const dt: 'add' | 'update' | undefined = added
          ? 'add'
          : updated
            ? 'update'
            : undefined;
        return {
          ...e,
          style: dt
            ? {
                stroke: dt === 'add' ? color.diffAdd : color.diffUpdate,
                strokeWidth: 3,
              }
            : undefined,
          data: { ...e.data, diffType: dt },
        };
      }),
    );
  }, [addedEdgeIds, updatedEdgeIds, setEdges]);

  // 削除ノード/エッジが変わったらゴーストを同期
  useEffect(() => {
    setNodes((current) => {
      const active = current.filter((n) => !n.data?.ghost);
      const ghosts = toFlowAndGhostNodes(
        [],
        [],
        deletedNodes ?? [],
        deletedNodeLayouts ?? [],
      );
      return [...active, ...ghosts];
    });
  }, [deletedNodes, deletedNodeLayouts, setNodes]);

  useEffect(() => {
    const dnIds = new Set((deletedNodes ?? []).map((n) => n.id));
    setEdges((current) => {
      const active = current.filter((e) => !e.data?.ghost);
      const ghosts = toFlowAndGhostEdges(
        [],
        [],
        deletedEdges ?? [],
        deletedEdgeLayouts ?? [],
        dnIds,
      );
      return [...active, ...ghosts];
    });
  }, [deletedNodes, deletedEdges, deletedEdgeLayouts, setEdges]);

  // nodes/edges の中身が変わったら親に通知
  useEffect(() => {
    const content = contentOf(nodes, edges);
    if (!changeGate.admit(content)) return;
    const {
      nodes: graphNodes,
      layouts,
      edges: graphEdges,
      edgeLayouts,
    } = content;
    onSheetChangeRef.current({
      ...sheetRef.current,
      nodes: graphNodes,
      layouts,
      edges: graphEdges,
      edgeLayouts,
    });
  }, [nodes, edges, changeGate]);

  // --- Event store ---
  // dispatch された event を操作ログへ流す tap (W2)。tap はファイル単位で App が保持し
  // syncRecord として渡される (W3c1: content と structure が単一 tap を共有)。
  // content 編集はこの GraphEditor が表示する単一シートに属すため activeSheetId を付与する (W3c2)。
  const recordContent = useCallback(
    (event: GraphEvent) => syncRecord(event, activeSheet.id),
    [syncRecord, activeSheet.id],
  );
  const {
    dispatch: storeDispatch,
    undo,
    redo,
    setDragging,
    exportState,
    importState,
  } = useEventStore(nodes, edges, setNodes, setEdges, recordContent);
  /**
   * dispatch の前の読み替え (step3 Phase 4 S4-2b)。metagraph では graph node への削除・本文の変更を
   * シートの操作に回し (undo に入れない)、残りだけを dispatch する。読み替えが無ければそのまま
   */
  const transformEventRef = useRef(transformEvent);
  transformEventRef.current = transformEvent;
  const dispatch = useCallback(
    (event: GraphEvent, options?: DispatchOptions) => {
      // 読み取り専用なら書かない (#432)。**書く経路はすべてここを通る** ので、ここで止めれば
      // 入口 (Delete キー・画像の drop・子の部品の編集) ごとに止め忘れても書かれない。入口の側でも、
      // 書けない操作は出さないようにしてある (pane の node の種類のメニューなど)
      if (readOnly) return;
      const transform = transformEventRef.current;
      const rest = transform ? transform(event) : event;
      if (rest) storeDispatch(rest, options);
    },
    [storeDispatch, readOnly],
  );

  /**
   * プロパティ 1 つの変更を op へ流す (step2 Phase 4 Q2)。
   *
   * **ここが「全体を載せる」契約を守る唯一の場所である。**`NODE_PROPERTIES_CHANGED` /
   * `EDGE_PROPERTIES_CHANGED` の from/to は**置き換え後の全体**で、op に落ちる差分は
   * その差から採る (#208 / レビュー R4)。画面が差分だけを載せると、他のキーが
   * 「削除された」と読まれて消える (`ImageNode` が同じ約束を守っている)。
   *
   * **値の省略は削除**である (`diffProperties` の規則)。
   *
   * **`dispatch` より後ろに置く。**`propertyTarget` は nodes/edges だけに依るので
   * 前に置けるが、こちらは `useEventStore` の戻りを使う
   */
  /** プロパティをいくつか同時に (1 つの event で) 変える。値が undefined のキーは削除 */
  const applyPropertyChanges = useCallback(
    (changes: Readonly<Record<string, unknown>>) => {
      if (!propertyTarget) return;
      const from = { ...(propertyTarget.properties ?? {}) };
      const to = { ...from };
      for (const [name, value] of Object.entries(changes)) {
        // template が値を決めている property (editable: false) は書かせない (template-update K8・T8)。
        // 欄は編集させないが、書き込みの入口をここ 1 つで守る
        if (
          isFixedTemplateProperty(
            templates,
            propertyTarget.kind,
            propertyTarget.properties,
            name,
          )
        )
          continue;
        if (value === undefined) delete to[name];
        else to[name] = value;
      }
      if (JSON.stringify(from) === JSON.stringify(to)) return;
      dispatch(
        propertyTarget.kind === 'node'
          ? {
              ...makeEventBase('content'),
              type: 'NODE_PROPERTIES_CHANGED',
              nodeId: propertyTarget.id as NodeId,
              from,
              to,
            }
          : {
              ...makeEventBase('content'),
              type: 'EDGE_PROPERTIES_CHANGED',
              edgeId: propertyTarget.id as EdgeId,
              from,
              to,
            },
      );
    },
    [propertyTarget, dispatch, templates],
  );
  const applyPropertyChange = useCallback(
    (name: string, value: unknown) => applyPropertyChanges({ [name]: value }),
    [applyPropertyChanges],
  );

  // biome-ignore lint/correctness/useExhaustiveDependencies: mount/unmount のみ (React key 変更による再マウント)
  useEffect(() => {
    if (!graphKey || !undoStateMap) return;
    const key = graphKey;
    const saved = undoStateMap.current.get(key);
    if (saved) {
      importState(saved);
    }
    return () => {
      undoStateMap.current.set(key, exportState());
    };
  }, []);

  // reconnectEdge は元の UUID を破棄して xy-edge__... 形式の ID を生成するため,
  // 元の ID を保持したまま接続先のみ更新する独自実装を使用する
  const onReconnect: OnReconnect = useCallback(
    (oldEdge: Edge, newConnection: Connection) => {
      const stored = getEdges().find((e) => e.id === oldEdge.id);
      if (!stored) return;
      const handles = handlesAfterReconnect(stored, oldEdge, newConnection);
      if (!handles) return;
      dispatch({
        ...makeEventBase('structure'),
        type: 'EDGE_RECONNECTED',
        edgeId: stored.id as EdgeId,
        from: edgeEndsOf(stored),
        to: {
          source: newConnection.source as NodeId,
          target: newConnection.target as NodeId,
          ...handles,
        },
      });
    },
    [dispatch, getEdges],
  );

  /**
   * 両端の種別から edge の種類を決める (設計 D5)。**候補 1 のときだけ自動で当てる。**
   *
   * 候補 0 は「繋げない」だが、それを止めるのは `isValidConnection` の仕事である
   * (P6)。ここは既に繋がると決まったものに種類を与えるだけなので、**候補 1 以外は
   * 何もしない** — 候補が複数のときに選ばせる UI は step2 では作らない (D5)。
   */

  /**
   * template の規則に反する接続を**繋がせない** (設計 D5)。React Flow が繋ぐ前に
   * 訊いてくるので、**警告ではなく拒否**として実現できる。
   *
   * 拒否するのは **template の要素どうし**だけである。普通のノードが絡む接続は
   * 今までどおり自由に繋げる。
   */
  /**
   * いま繋ぎ替え中の edge。**`isValidConnection` の引数からは分からない** —
   * React Flow は `Connection` (source/target/handle) しか渡さないので、
   * 新規の接続と繋ぎ替えを区別できない。`onReconnectStart` で控えておく。
   */
  const reconnectingEdge = useRef<Edge | null>(null);
  const onReconnectStart = useCallback((_e: unknown, edge: Edge) => {
    reconnectingEdge.current = edge;
  }, []);
  const onReconnectEnd = useCallback(() => {
    reconnectingEdge.current = null;
  }, []);

  const isValidConnection = useCallback(
    (c: Connection | Edge) => {
      const nodes = getNodes();
      const source = c.source as string;
      const target = c.target as string;
      const editing = reconnectingEdge.current;
      // 繋ぎ替えは**種類が変わらない範囲でのみ**許す (仕様 OnMutation)。
      // 新規の接続とは規則が違うので、対象の edge が在るときはそちらを見る
      return editing
        ? canReconnectByTemplate(templates, nodes, editing, source, target)
        : canConnectByTemplate(templates, nodes, source, target);
    },
    [templates, getNodes],
  );

  /**
   * edge を作る。種類が決まっていれば label・種別・既定値を一緒に載せる (仕様 OnCreation の
   * `edge.label ← edge の種類名`。node と同じく **id が実体で label は表示**なので、両方を 1 つの
   * op に載せる。既定値は template 側の property の値, step3 Phase 4)
   */
  const createEdge = useCallback(
    (connection: Connection, kind: EdgeKindRef | undefined) => {
      const edgeId = crypto.randomUUID() as EdgeId;
      const graphEdge: GraphEdge = {
        id: edgeId,
        source: connection.source as NodeId,
        target: connection.target as NodeId,
        ...(kind
          ? {
              ...(kind.kind.label !== '' && { label: kind.kind.label }),
              properties: {
                ...copiedDefaultsOf(kind.templateId, kind.kind),
                [kindPropertyOf(kind.templateId)]: kind.kind.id,
              },
            }
          : {}),
      };
      const edgeLayout: EdgeLayout = {
        edgeId,
        // 接続点は保存しない — 表示のたびに向かい合う辺を選ぶ (#479)
        pathType: DEFAULT_EDGE_PATH_TYPE,
      };
      dispatch({
        ...makeEventBase('structure'),
        type: 'EDGE_ADDED',
        edgeId,
        data: graphEdge,
        edgeLayout,
      });
    },
    [dispatch],
  );

  /**
   * 種類の候補が複数ある接続 (step3 Phase 4 Q8)。**選ぶまで edge を作らない** — 作ってから種類を
   * 書き足すと、op が 2 つに割れ、undo も 2 回要る。メニューの位置は接続を終えた所 (`onConnectEnd`)
   */
  const [pendingEdge, setPendingEdge] = useState<{
    connection: Connection;
    candidates: EdgeKindRef[];
    position?: { x: number; y: number };
  } | null>(null);

  const onConnect: OnConnect = useCallback(
    (connection) => {
      const candidates = edgeKindCandidatesFor(
        templates,
        getNodes(),
        connection.source as string,
        connection.target as string,
      );
      // 選ばせずに付けてよいのは、候補が 1 つで両端が種類のときだけ。片端が「任意」の種類は
      // 1 つでも選ばせ、ラベルなしで繋ぐことも許す (template-update K15)
      const auto = autoEdgeKind(candidates);
      if (!auto && candidates.length > 0) {
        setPendingEdge({ connection, candidates });
        return;
      }
      createEdge(connection, auto);
    },
    [templates, getNodes, createEdge],
  );

  const onConnectEnd = useCallback((event: MouseEvent | TouchEvent) => {
    const point =
      'changedTouches' in event
        ? event.changedTouches[0]
        : (event as MouseEvent);
    if (!point) return;
    setPendingEdge((pending) =>
      pending && !pending.position
        ? { ...pending, position: { x: point.clientX, y: point.clientY } }
        : pending,
    );
  }, []);

  // **更新関数の中で edge を作らない** — StrictMode は更新関数を 2 度呼ぶので、edge が 2 本できる
  const resolvePendingEdge = useCallback(
    (kind: EdgeKindRef | undefined) => {
      if (pendingEdge) createEdge(pendingEdge.connection, kind);
      setPendingEdge(null);
    },
    [pendingEdge, createEdge],
  );

  const addNode = useCallback(
    (
      position?: { x: number; y: number },
      nodeType?: NodeTypeOption,
      properties?: Record<string, unknown>,
      // 作成時の種別 (Phase 5)。**作成時にしか決まらない** (設計 D3)
      kind?: NodeKindRef,
      // 生成先のグループ。指定時 position はそのグループから見た相対座標
      parentId?: NodeId,
    ) => {
      const nodeId = crypto.randomUUID() as NodeId;
      const pos = position ?? {
        x: 100 + Math.random() * 200,
        y: 100 + Math.random() * 200,
      };
      const graphNode: GraphNode = {
        id: nodeId,
        content: '',
        // 仕様 OnCreation の `node.label ← node の種類名` をそのまま写す。
        // **`kind` (id) が実体で `label` は表示**だが、通知や op-log を読むだけの側が
        // template を引かずに済むよう label も持つ。変更できないので食い違わない
        ...(kind ? { label: kind.kind.label } : {}),
        ...(nodeType === 'group' ? { nodeType: GROUP_NODE_TYPE } : {}),
        ...(nodeType === 'image' ? { nodeType: IMAGE_NODE_TYPE } : {}),
        ...(properties || kind
          ? {
              properties: {
                ...properties,
                // 種類の既定値のうち、module や system が配る名前空間付きのもの (依頼の宛先など)。
                // template の作者が書いた property は写さず、読むときに補う (template-update K12)。
                // 種別より前に置く — 既定値に種別の名前が紛れても、種別の方が勝つ
                ...(kind ? copiedDefaultsOf(kind.templateId, kind.kind) : {}),
                ...(kind
                  ? { [kindPropertyOf(kind.templateId)]: kind.kind.id }
                  : {}),
              },
            }
          : {}),
        ...(parentId ? { parentId } : {}),
      };
      const layout: NodeLayout = {
        nodeId,
        x: pos.x,
        y: pos.y,
        ...DEFAULT_NODE_STYLE,
      };
      dispatch({
        ...makeEventBase('structure'),
        type: 'NODE_ADDED',
        nodeId,
        data: graphNode,
        layout,
      });
    },
    [dispatch],
  );

  // Delete/Backspace で選択ノード・エッジを削除
  // React Flow の組み込み削除を無効化し, dispatch 経由で処理する
  const handleDeleteKey = useCallback(
    (e: KeyboardEvent) => {
      if (e.key !== 'Delete' && e.key !== 'Backspace') return;
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;

      const currentNodes = getNodes();
      const currentEdges = getEdges();
      const doomed = deletionTargets(currentNodes, currentEdges);
      if (doomed.nodes.length === 0 && doomed.edges.length === 0) return;

      // 1 イベントにまとめる。グループと子を別々のイベントで消すと,
      // undo の途中で親の居ない子が現れてしまう
      const { nodes: graphNodes, layouts } = fromFlowNodes(doomed.nodes);
      const { edges: graphEdges, edgeLayouts } = fromFlowEdges(doomed.edges);
      dispatch({
        ...makeEventBase('structure'),
        type: 'NODES_DELETED',
        nodeIds: doomed.nodes.map((n) => n.id as NodeId),
        edgeIds: doomed.edges.map((edge) => edge.id as EdgeId),
        nodes: graphNodes,
        layouts,
        edges: graphEdges,
        edgeLayouts,
      });
    },
    [getNodes, getEdges, dispatch],
  );

  useEffect(() => {
    window.addEventListener('keydown', handleDeleteKey);
    return () => window.removeEventListener('keydown', handleDeleteKey);
  }, [handleDeleteKey]);

  // remove タイプの変更は dispatch 経由で処理するためフィルタする
  const handleNodesChange = useCallback(
    (changes: NodeChange[]) => {
      onNodesChange(changes.filter((c) => c.type !== 'remove'));
    },
    [onNodesChange],
  );

  const handleEdgesChange = useCallback(
    (changes: EdgeChange[]) => {
      onEdgesChange(changes.filter((c) => c.type !== 'remove'));
    },
    [onEdgesChange],
  );

  // --- Custom hooks ---
  const { groupSelectedNodes, ungroupSelectedNodes } = useGroupNodes(
    getNodes,
    dispatch,
  );
  useClipboard(getNodes, getEdges, dispatch);
  /** 向きを入れ替えてよいか。繋ぎ替えと同じく、template の種類が変わらない範囲に限る */
  const canReverseEdge = useCallback(
    (edge: Edge) =>
      canReconnectByTemplate(
        templates,
        getNodes(),
        edge,
        edge.target,
        edge.source,
      ),
    [templates, getNodes],
  );
  const {
    contextMenu,
    onEdgeContextMenu,
    setEdgePathType,
    reverseEdges,
    releaseEdgeHandles,
  } = useEdgeContextMenu(getEdges, dispatch, canReverseEdge);
  const { onPaneClick, openNodeTypeMenu, nodeTypeMenu, clearNodeTypeMenu } =
    useNodeTypeMenu(screenToFlowPosition, getNodes);
  const { onNodeDragStart, onNodeDrag, onNodeDragStop } = useNodeDragTracking(
    getNodes,
    dispatch,
    screenToFlowPosition,
  );
  const { handleDragOver: handleImageDragOver, handleDrop: handleImageDrop } =
    useImageIntake({
      addNode,
      getNodes,
      screenToFlowPosition,
      dispatch,
      reportError: setImageError,
    });
  /**
   * サイドバーから落とした sheet を、参照の graph node として置く (#347)。置けるのは、ふつうの sheet
   * (`graphNodes.sheets` がある) で、見るだけでないときだけ。それ以外の drop は画像の受け取りに回す
   */
  const refSheets = readOnly ? undefined : graphNodes?.sheets;
  const handleDragOver = useCallback(
    (e: React.DragEvent) => {
      // 読み取り専用なら受け取らない。ただし既定の動作は止める — 止めないと、落としたファイルを
      // ブラウザが開いて画面を離れる
      if (readOnly) {
        e.preventDefault();
        e.dataTransfer.dropEffect = 'none';
        return;
      }
      if (refSheets && isSheetDrag([...e.dataTransfer.types])) {
        e.preventDefault();
        e.dataTransfer.dropEffect = SHEET_DRAG_EFFECT;
        return;
      }
      handleImageDragOver(e);
    },
    [readOnly, refSheets, handleImageDragOver],
  );
  const handleDrop = useCallback(
    (e: React.DragEvent) => {
      if (readOnly) {
        e.preventDefault();
        return;
      }
      if (refSheets && isSheetDrag([...e.dataTransfer.types])) {
        e.preventDefault();
        const target = droppedSheet(droppedSheetId(e.dataTransfer), refSheets);
        endSheetDrag();
        if (!target) return;
        dispatch(
          sheetRefNodeEvent(
            target,
            screenToFlowPosition({ x: e.clientX, y: e.clientY }),
          ),
        );
        return;
      }
      void handleImageDrop(e);
    },
    [readOnly, refSheets, dispatch, screenToFlowPosition, handleImageDrop],
  );

  // metagraph の graph node (step3 Phase 4 S4-2b)。名前の変更は選んで Enter / F2 で始める —
  // ダブルクリックはシートを開くのに使う (Q6)
  const [renameRequest, setRenameRequest] = useState<NodeId | null>(null);
  useEffect(() => {
    if (!graphNodes) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Enter' && e.key !== 'F2') return;
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      const selected = getNodes().filter((n) => n.selected);
      const only = selected.length === 1 ? selected[0] : undefined;
      const props = only?.data?.properties as
        | Record<string, unknown>
        | undefined;
      if (!only || readOnly || graphNodes.renamable === false) return;
      const refSheet = sheetRefOf({ properties: props });
      if (props?.[DERIVED_FROM_SHEET_PROPERTY] === undefined && !refSheet)
        return;
      // 消えた参照は改名しない (改名する sheet が無い)
      if (refSheet && graphNodes.sheets?.every((s) => s.id !== refSheet))
        return;
      e.preventDefault();
      setRenameRequest(only.id as NodeId);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [graphNodes, getNodes, readOnly]);
  const graphNodeHandlers = useMemo(
    () =>
      graphNodes
        ? {
            openSheet: graphNodes.onOpen,
            // metagraph の graph node は在る sheet から導くので、消えたものは出ない
            isVanished: (sheetId: SheetId) =>
              graphNodes.sheets !== undefined &&
              !graphNodes.sheets.some((s) => s.id === sheetId),
            sheetNameOf: (sheetId: SheetId) =>
              graphNodes.sheets?.find((s) => s.id === sheetId)?.name,
            renamable: graphNodes.renamable !== false,
            renameRequest,
            clearRenameRequest: () => setRenameRequest(null),
          }
        : null,
    [graphNodes, renameRequest],
  );

  /** 外から選ぶ (merger の選択の連動)。React Flow の選択を入れ替えるだけで、op は積まない */
  const selectIds = useCallback(
    (ids: readonly string[]) => {
      const chosen = new Set(ids);
      setNodes((current) =>
        current.map((n) => ({ ...n, selected: chosen.has(n.id) })),
      );
      setEdges((current) =>
        current.map((e) => ({ ...e, selected: chosen.has(e.id) })),
      );
    },
    [setNodes, setEdges],
  );

  /**
   * node の操作 (計画 N2): node のそば・右クリックのメニュー・引数の dialog。何が出るかは module が決め、
   * 判断は `nodeActions/registry.ts` にある。見るだけの所 (`readOnly`) では何も出さない
   */
  const nodeActions = useNodeActions({
    nodes,
    edges,
    getNodes,
    getEdges,
    env: actionEnv,
    readOnly,
    dispatch,
    select: selectIds,
  });

  /** 「整える」(#444): 2 つ以上選んでいればそれら、でなければ Sheet 全体の重なりを解く。undo は 1 回 */
  const arrangeOverlaps = useCallback(() => {
    if (readOnly) return;
    const ns = getNodes();
    const selected = new Set(ns.filter((n) => n.selected).map((n) => n.id));
    const boxes = arrangeNodes(ns, selected);
    if (boxes.length === 0) return;
    dispatch({ ...makeEventBase('layout'), type: 'NODES_ARRANGED', boxes });
  }, [readOnly, getNodes, dispatch]);

  const handleExportPng = useCallback(() => {
    void exportPng(getNodes(), fileNameRef.current, sheetRef.current.name);
  }, [getNodes]);

  // 外から呼べる口 (S3-4a)。**口は描かれている間ずっと同じもの**にし、中身は最新を呼ぶ —
  // 口が変わるたびに外へ知らせると、外 (App) が描き直すたびにまた口が変わる
  const latest = {
    undo,
    redo,
    groupSelectedNodes,
    ungroupSelectedNodes,
    arrangeOverlaps,
    handleExportPng,
    handleReveal,
    applyPropertyChange,
    applyPropertyChanges,
    selectIds,
    dispatch,
  };
  const latestRef = useRef(latest);
  latestRef.current = latest;
  // biome-ignore lint/correctness/useExhaustiveDependencies: 口は mount/unmount でだけ渡し直す (中身は latestRef)
  useEffect(() => {
    if (!onControls) return;
    onControls({
      undo: () => latestRef.current.undo(),
      redo: () => latestRef.current.redo(),
      groupSelected: () => latestRef.current.groupSelectedNodes(),
      ungroupSelected: () => latestRef.current.ungroupSelectedNodes(),
      arrange: () => latestRef.current.arrangeOverlaps(),
      exportPng: () => latestRef.current.handleExportPng(),
      reveal: (hit) => latestRef.current.handleReveal(hit),
      setProperty: (name, value) =>
        latestRef.current.applyPropertyChange(name, value),
      setProperties: (changes) =>
        latestRef.current.applyPropertyChanges(changes),
      select: (ids) => latestRef.current.selectIds(ids),
      apply: (events) => {
        for (const event of events) latestRef.current.dispatch(event);
      },
    });
    return () => onControls(null);
  }, []);

  return (
    <EventDispatchContext.Provider value={{ dispatch, setDragging }}>
      {/* 画像の失敗はここ 1 つのダイアログに集める。ImageNode は React Flow が
          描くので props を渡せず, context で降ろす (ANA-117 S6) */}
      <ImageErrorProvider value={setImageError}>
        <NodeCreationContext.Provider
          // 読み取り専用なら group のダブルクリックでも作らない (`GraphPreview` の INERT_CREATION と同じ)
          value={readOnly ? INERT_CREATION : { openNodeTypeMenu }}
        >
          <GraphNodeProvider value={graphNodeHandlers}>
            <KindLabelProvider value={kindLabelOf}>
              <KindPlaceholderProvider value={kindPlaceholderOf}>
                <EdgeViolationProvider value={edgeViolationFor}>
                  <NodeConnectionsContext.Provider value={openConnections}>
                    {/* biome-ignore lint/a11y/noStaticElementInteractions: drop target wrapper */}
                    <div
                      ref={fitOnResize.containerRef}
                      style={{ width: '100%', height: '100%' }}
                      onDragOver={handleDragOver}
                      onDrop={handleDrop}
                    >
                      <ReactFlow
                        nodes={nodes}
                        edges={shownEdges}
                        nodeTypes={FLOW_NODE_TYPES}
                        edgeTypes={FLOW_EDGE_TYPES}
                        onNodesChange={handleNodesChange}
                        onEdgesChange={handleEdgesChange}
                        connectionMode={FLOW_CONNECTION_MODE}
                        onConnect={onConnect}
                        onConnectEnd={onConnectEnd}
                        isValidConnection={isValidConnection}
                        onReconnect={onReconnect}
                        onReconnectStart={onReconnectStart}
                        onReconnectEnd={onReconnectEnd}
                        onNodeDragStart={onNodeDragStart}
                        onNodeDrag={onNodeDrag}
                        onNodeDragStop={onNodeDragStop}
                        // 読み取り専用のときは動かす・繋ぐ・繋ぎ替えるを止める
                        // (step2 Phase 2 S6)。**選択と拡大縮小は残す** — 読むための操作である
                        nodesDraggable={!readOnly}
                        nodesConnectable={!readOnly}
                        edgesReconnectable={!readOnly}
                        // 読み取り専用なら node の種類のメニューを出さない (作れないので)
                        onPaneClick={readOnly ? undefined : onPaneClick}
                        onMoveStart={fitOnResize.onMoveStart}
                        onMoveEnd={onMoveEnd}
                        // 読み取り専用なら、書く操作のメニューを出さない
                        onEdgeContextMenu={
                          readOnly ? undefined : onEdgeContextMenu
                        }
                        onNodeContextMenu={nodeActions.onNodeContextMenu}
                        zoomOnDoubleClick={false}
                        // 選んだ edge を一番上に描く (#410)。同じ接続点に繋がる edge が重なると、端を掴んで付け替える
                        // つまみ所は一番上の edge のものだった。線の途中や label で選んだ edge が上に来るので、
                        // 選んでから端を掴めば、その edge を付け替えられる
                        elevateEdgesOnSelect={ELEVATE_EDGES_ON_SELECT}
                        deleteKeyCode={null}
                        minZoom={MIN_ZOOM}
                        {...(savedViewport
                          ? { defaultViewport: savedViewport }
                          : { fitView: true })}
                      >
                        {readOnly && readOnlyNotice !== null && (
                          <Panel position="top-center">
                            {/* **なぜ編集できないかを出す。**出さないと「動かない」に見える */}
                            <div
                              role="status"
                              style={{
                                background: color.warningBg,
                                border: `1px solid ${color.warning}`,
                                color: color.warningText,
                                borderRadius: radius.sm,
                                padding: '4px 10px',
                                fontSize: font.body,
                              }}
                            >
                              {readOnlyNotice}
                            </div>
                          </Panel>
                        )}
                        {nodes.length === 0 && !readOnly && (
                          // 空の Sheet (visual language §9.1, #279): 何をすれば node ができるかを言う。
                          // 押す操作を邪魔しないよう、ポインタは下の pane へ通す
                          <div aria-live="polite" style={EMPTY_SHEET_HINT}>
                            <p style={{ margin: 0 }}>{t.graph.emptyHint}</p>
                            <p style={{ margin: 0, fontSize: font.caption }}>
                              {t.graph.emptyHintImage}
                            </p>
                          </div>
                        )}
                        {/* template graph では、名前の重なった種類を知らせる (template-update K6) */}
                        {isTemplateGraph && (
                          <DuplicateKindsWarning sheet={activeSheet} />
                        )}
                        {nodeActions.toolbar && (
                          <NodeActionBar
                            nodeId={nodeActions.toolbar.nodeId}
                            actions={nodeActions.toolbar.actions}
                            onPick={nodeActions.pick}
                          />
                        )}
                        {/* template graph は地を薄く色付けし、当てた先のグラフと取り違えないようにする (#404) */}
                        <Background
                          {...(isTemplateGraph && {
                            bgColor: color.templateBg,
                          })}
                        />
                        <Controls />
                        {/* map で見る範囲を動かす・拡大縮小する (#182) */}
                        {showMap && <MiniMap pannable zoomable />}
                      </ReactFlow>
                      {nodeTypeMenu && (
                        <NodeTypeMenu
                          position={nodeTypeMenu.screenPos}
                          nodeKinds={nodeKinds}
                          graphNodeOption={graphNodes?.onAdd !== undefined}
                          onSelect={(nodeType, kind) => {
                            if (nodeType === 'graph') {
                              graphNodes?.onAdd?.(nodeTypeMenu.position);
                              clearNodeTypeMenu();
                              return;
                            }
                            addNode(
                              nodeTypeMenu.position,
                              nodeType,
                              undefined,
                              kind,
                              nodeTypeMenu.containerId,
                            );
                            clearNodeTypeMenu();
                          }}
                        />
                      )}
                      {pendingEdge?.position && (
                        <EdgeKindMenu
                          position={pendingEdge.position}
                          candidates={pendingEdge.candidates}
                          templates={templates}
                          onSelect={resolvePendingEdge}
                        />
                      )}
                      {contextMenu && (
                        <EdgeContextMenu
                          contextMenu={contextMenu}
                          onSelect={setEdgePathType}
                          onReverse={reverseEdges}
                          onReleaseHandles={releaseEdgeHandles}
                        />
                      )}
                      {nodeActions.menu && (
                        <NodeActionMenu
                          menu={nodeActions.menu}
                          onPick={nodeActions.pick}
                        />
                      )}
                      {nodeActions.dialog && (
                        <NodeActionDialog
                          action={nodeActions.dialog.found.action}
                          initial={nodeActions.dialog.initial}
                          participants={actionEnv.participants}
                          onSubmit={nodeActions.submitDialog}
                          onCancel={nodeActions.closeDialog}
                        />
                      )}
                      {imageError && (
                        <AlertDialog
                          message={imageError}
                          onClose={() => setImageError(null)}
                        />
                      )}
                      {shownConnectionsOf && (
                        <ConnectionsPanel
                          // 別の node を開いたら段数などを初めからにする
                          key={shownConnectionsOf.nodeId}
                          sheet={activeSheet}
                          nodeId={shownConnectionsOf.nodeId}
                          at={shownConnectionsOf.at}
                          onReveal={(id) => reveal('node', id)}
                          onClose={() => setConnectionsOf(null)}
                        />
                      )}
                    </div>
                  </NodeConnectionsContext.Provider>
                </EdgeViolationProvider>
              </KindPlaceholderProvider>
            </KindLabelProvider>
          </GraphNodeProvider>
        </NodeCreationContext.Provider>
      </ImageErrorProvider>
    </EventDispatchContext.Provider>
  );
}

/**
 * property editor の対象のうち、template が配った property の部分 (template-update K7・K8・K12): 読むときの姿と、
 * 人が読める名前 (既定値を補っただけの property の名前も読めるように、補った名前も含めて引く)
 */
function templateTargetOf(
  templates: readonly Template[],
  element: 'node' | 'edge',
  properties: Record<string, unknown> | undefined,
): Pick<PropertyTarget, 'templateLabels' | 'effective'> {
  const effective = effectiveTemplateProperties(templates, element, properties);
  return {
    templateLabels: templatePropertyLabels(templates, {
      ...effective,
      ...properties,
    }),
    ...(Object.keys(effective).length > 0 && { effective }),
  };
}

/** 空の Sheet の案内。グラフの中央に置き、ポインタは下の pane へ通す */
const EMPTY_SHEET_HINT = {
  position: 'absolute',
  inset: 0,
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'center',
  justifyContent: 'center',
  gap: space[1],
  color: color.textMuted,
  fontSize: font.body,
  pointerEvents: 'none',
  zIndex: 1,
} as const;

export function GraphEditor(props: Props) {
  return (
    <ReactFlowProvider>
      <GraphEditorInner {...props} />
    </ReactFlowProvider>
  );
}

export type { Props as GraphEditorProps };
