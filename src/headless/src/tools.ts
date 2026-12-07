/**
 * agent が書くための道具: 引数 → GraphEvent (agent 段 3 M2, 設計 D4)
 *
 * 道具 1 回 = GraphEvent 1 つ = op の batch 1 つ。GraphEvent は `graphEventToOps` で既存の op に
 * 落ちる (UI と同じ経路、段 2 §5)。agent 専用の op は作らない (step3 D3)。
 *
 * 道具は**今の Sheet と、当たっている template を見て検める**。UI ができないことは道具もできない
 * (設計 §1.1: agent と人間を対等に扱う):
 *
 * - 種別は **node・edge を作るときにだけ**付ける。後から変えない (UI も作成時に決めて変えない)
 * - 種別プロパティと system の property (`app.conversensus.*`) は書き換えない
 * - edge の種別は、両端の種別から引く候補 (`edgeKindCandidates`) に従う。候補が 1 つなら自動、
 *   複数なら選ばせる、同じ template の要素どうしで候補が無ければ繋げない
 *
 * ここは純粋な関数である。読む (projection と template の解決) のと書く (`Headless.record`) のは
 * 呼ぶ側 (MCP server) が持つ。
 */

import type {
  GraphEvent,
  NodeAddedEvent,
} from '@conversensus/client/src/events/GraphEvent';
import {
  type ImageBlobRef,
  imagePropertiesOf,
  replaceImageProperties,
} from '@conversensus/client/src/images/imageBlob';
import {
  DEFAULT_NODE_STYLE,
  GROUP_PADDING,
  GROUP_TITLE_HEIGHT,
} from '@conversensus/client/src/nodeGeometry';
import {
  autoEdgeKind,
  copiedDefaultsOf,
  type EdgeId,
  edgeKindCandidates,
  GRAPH_NODE_LABEL,
  type GraphEdge,
  type GraphNode,
  hasAnyEnd,
  isFixedTemplateProperty,
  isKindProperty,
  isTemplateEdge,
  kindPropertyOf,
  type NodeId,
  type NodeLayout,
  nodeKindsOf,
  propertyCategory,
  SHEET_REF_PROPERTY,
  type Sheet,
  type SheetId,
  type SheetName,
  sheetRefOf,
  type Template,
} from '@conversensus/shared';

/**
 * 道具が見るもの: 書く先の Sheet (trunk の今)、そこに当たっている template、同じ File の Sheet の一覧
 * (参照の graph node が指せる先、#347)
 */
export type ToolContext = {
  sheet: Sheet;
  templates: readonly Template[];
  sheets: readonly { id: SheetId; name: SheetName }[];
};

/** 自動で置くときの、node と node の縦の間 */
const AUTO_PLACE_GAP = 40;

/** 道具が受け付けないとき。agent に理由を返す */
export class ToolError extends Error {}

function eventBase<C extends GraphEvent['category']>(category: C) {
  return { id: crypto.randomUUID(), timestamp: Date.now(), category };
}

function nodeOf(ctx: ToolContext, nodeId: string): GraphNode {
  const node = ctx.sheet.nodes.find((n) => n.id === nodeId);
  if (!node) throw new ToolError(`この Sheet に node ${nodeId} は無い`);
  return node;
}

function edgeOf(ctx: ToolContext, edgeId: string): GraphEdge {
  const edge = ctx.sheet.edges.find((e) => e.id === edgeId);
  if (!edge) throw new ToolError(`この Sheet に edge ${edgeId} は無い`);
  return edge;
}

/** agent が書いてよい property か。種別と system は本体・template のもの */
/**
 * template が値を決めている property (editable: false) は書かせない (template-update K8、T8)。UI ができない
 * ことは道具もできない (設計 §1.1)
 */
function assertNotFixed(
  ctx: ToolContext,
  element: 'node' | 'edge',
  properties: Record<string, unknown> | undefined,
  names: readonly string[],
): void {
  for (const name of names) {
    if (isFixedTemplateProperty(ctx.templates, element, properties, name)) {
      throw new ToolError(
        `${name} は template が値を決めていて (editable: false)、書き換えられない`,
      );
    }
  }
}

function assertWritable(name: string): void {
  if (isKindProperty(name)) {
    throw new ToolError(`${name} は種別で、作った後は変えられない`);
  }
  if (propertyCategory(name) === 'system') {
    throw new ToolError(`${name} は本体の property で、書き換えられない`);
  }
}

const heightOf = (layout: NodeLayout | undefined): number =>
  typeof layout?.height === 'number'
    ? layout.height
    : DEFAULT_NODE_STYLE.height;

/**
 * 位置が無いときに置く所: 同じ親の下の node のうち一番下のものの、さらに下。
 * group の中の位置は親からの相対なので、子は枠の内側から始める
 */
export function autoPlace(
  sheet: Sheet,
  parentId: NodeId | undefined,
): { x: number; y: number } {
  const layouts = new Map(sheet.layouts?.map((l) => [l.nodeId, l]));
  const start = parentId
    ? { x: GROUP_PADDING, y: GROUP_TITLE_HEIGHT + GROUP_PADDING }
    : { x: 0, y: 0 };
  const siblings = sheet.nodes
    .filter((n) => n.parentId === parentId)
    .map((n) => layouts.get(n.id))
    .filter((l): l is NodeLayout => typeof l?.y === 'number');
  if (siblings.length === 0) return start;
  const bottom = Math.max(
    ...siblings.map((l) => (l.y as number) + heightOf(l)),
  );
  const left = Math.min(
    ...siblings.map((l) => (typeof l.x === 'number' ? l.x : start.x)),
  );
  return { x: left, y: bottom + AUTO_PLACE_GAP };
}

export type AddNodeArgs = {
  /** 本文。参照の graph node では使わない (名前は指す Sheet から引く) */
  content?: string;
  /**
   * 参照の graph node にするときの、指す Sheet の id (同じ File の Sheet、#347)。種別とは一緒に使えない
   * (graph node は種別と独立)。agent から来た検める前の値なので `SheetId` ではない (`sheetRefTarget` が引く)
   */
  sheetRef?: string;
  /** 種別の id (encoding の `# template` の行にある)。省略は種別なし */
  kind?: string;
  properties?: Record<string, unknown>;
  /** 入れる group */
  parentId?: string;
  x?: number;
  y?: number;
};

/** node を足す (`node.add` + 位置の `node.setLayout`) */
export function addNode(
  ctx: ToolContext,
  args: AddNodeArgs,
): { event: NodeAddedEvent; nodeId: NodeId } {
  for (const name of Object.keys(args.properties ?? {})) assertWritable(name);
  let parentId: NodeId | undefined;
  if (args.parentId !== undefined) {
    const parent = nodeOf(ctx, args.parentId);
    if (parent.nodeType !== 'group') {
      throw new ToolError(`node ${args.parentId} は group ではない`);
    }
    parentId = parent.id;
  }
  const ref = sheetRefTarget(ctx, args);
  const kind =
    args.kind === undefined
      ? undefined
      : nodeKindsOf(ctx.templates).find((k) => k.kind.id === args.kind);
  if (args.kind !== undefined && !kind) {
    throw new ToolError(`この Sheet の template に種別 ${args.kind} は無い`);
  }
  const properties = {
    ...args.properties,
    // 種類の既定値を先に、種別を最後に置く (UI と同じ。既定値に種別の名前が紛れても種別が勝つ)
    ...(kind && {
      ...copiedDefaultsOf(kind.templateId, kind.kind),
      [kindPropertyOf(kind.templateId)]: kind.kind.id,
    }),
  };
  assertNotFixed(ctx, 'node', properties, Object.keys(args.properties ?? {}));
  const nodeId = crypto.randomUUID() as NodeId;
  const data: GraphNode = ref
    ? {
        id: nodeId,
        // 置いたときの名前を本文に残す。指す Sheet が消えたときに出る名前になる
        content: ref.name,
        label: GRAPH_NODE_LABEL,
        properties: { ...properties, [SHEET_REF_PROPERTY]: ref.id },
        ...(parentId && { parentId }),
      }
    : {
        id: nodeId,
        content: args.content ?? '',
        ...(kind && { label: kind.kind.label }),
        // 種類の見た目 (template-update K11)。group の種類は group node になる (#406)
        ...(kind?.kind.nodeType && { nodeType: kind.kind.nodeType }),
        ...(Object.keys(properties).length > 0 && { properties }),
        ...(parentId && { parentId }),
      };
  const at =
    args.x !== undefined && args.y !== undefined
      ? { x: args.x, y: args.y }
      : autoPlace(ctx.sheet, parentId);
  return {
    nodeId,
    event: {
      ...eventBase('structure'),
      type: 'NODE_ADDED',
      nodeId,
      data,
      layout: { nodeId, ...at, ...DEFAULT_NODE_STYLE },
    },
  };
}

/**
 * 画像の node を足す (#431)。中身は `addNode` と同じ (種別・group・位置) で、見た目を画像にし、画像の参照
 * (system の property、ATProto の blob ref) を載せる。
 *
 * **画像を置く前に検める**: 引数を検めてから、画像を受け取って event を作る関数を返す。画像の実体を手元へ
 * 置く (`Headless.storeImage`) のはその間で、断る引数のために blob が残ることがない
 */
export function prepareImageNode(
  ctx: ToolContext,
  args: Omit<AddNodeArgs, 'sheetRef'>,
): (image: ImageBlobRef) => { event: NodeAddedEvent; nodeId: NodeId } {
  // 画像の node は本文を持たなくてよい (キャプションは任意)
  const added = addNode(ctx, { ...args, content: args.content ?? '' });
  const { data } = added.event;
  if (data.nodeType === 'group') {
    throw new ToolError(
      `種別 ${args.kind} は group の種類で、画像の node にはできない`,
    );
  }
  return (image) => ({
    nodeId: added.nodeId,
    event: {
      ...added.event,
      data: {
        ...data,
        nodeType: 'image',
        properties: { ...data.properties, ...imagePropertiesOf(image) },
      },
    },
  });
}

/** 画像の node を足す: 検めて、すぐ画像を載せる (`prepareImageNode`) */
export function addImageNode(
  ctx: ToolContext,
  args: Omit<AddNodeArgs, 'sheetRef'> & { image: ImageBlobRef },
): { event: NodeAddedEvent; nodeId: NodeId } {
  const { image, ...rest } = args;
  return prepareImageNode(ctx, rest)(image);
}

/** 画像の node を引く。無いか、画像の node でなければ断る (画像を置く前に呼べるよう、差し替えと分けてある) */
export function imageNodeOf(ctx: ToolContext, nodeId: string): GraphNode {
  const node = nodeOf(ctx, nodeId);
  if (node.nodeType !== 'image') {
    throw new ToolError(`node ${nodeId} は画像の node ではない`);
  }
  return node;
}

/**
 * 画像の node の画像を差し替える (#431)。`properties` も**同じ event で**書く — 図のソース
 * (`diagram.source`) と画像が別の batch になると、片方だけが届いた間に食い違う。
 * 画面の差し替え (`replaceNodeImage`) と同じく、載せる形は `replaceImageProperties` が決める
 */
export function setNodeImage(
  ctx: ToolContext,
  args: {
    nodeId: string;
    image: ImageBlobRef;
    properties?: Record<string, unknown>;
  },
): GraphEvent {
  const node = imageNodeOf(ctx, args.nodeId);
  const names = Object.keys(args.properties ?? {});
  for (const name of names) assertWritable(name);
  assertNotFixed(ctx, 'node', node.properties, names);
  return {
    ...eventBase('content'),
    type: 'NODE_PROPERTIES_CHANGED',
    nodeId: node.id,
    from: node.properties ?? {},
    to: replaceImageProperties(
      { ...node.properties, ...args.properties },
      args.image,
    ),
  };
}

/**
 * 参照の graph node の指す先を検める。本文と種別は一緒に渡させない (本文は Sheet の名前から引き、graph node は
 * 種別と独立なので、渡されたものが黙って捨てられるより、断って理由を返す方が agent に分かる)
 */
function sheetRefTarget(
  ctx: ToolContext,
  args: AddNodeArgs,
): { id: SheetId; name: SheetName } | undefined {
  if (args.sheetRef === undefined) {
    if (args.content === undefined) {
      throw new ToolError('content か sheetRef のどちらかが要る');
    }
    return undefined;
  }
  if (args.kind !== undefined) {
    throw new ToolError(
      '参照の graph node (sheetRef) には種別を付けられない (graph node は種別と独立)',
    );
  }
  if (args.content !== undefined) {
    throw new ToolError(
      '参照の graph node (sheetRef) の本文は指す Sheet の名前から引くので、content は渡さない',
    );
  }
  const target = ctx.sheets.find((s) => s.id === args.sheetRef);
  if (!target) {
    throw new ToolError(
      `この File に Sheet ${args.sheetRef} は無い (指せるのは同じ File の Sheet だけ)`,
    );
  }
  return target;
}

/** node の本文を変える (`node.setContent`) */
export function setNodeContent(
  ctx: ToolContext,
  args: { nodeId: string; content: string },
): GraphEvent {
  const node = nodeOf(ctx, args.nodeId);
  // 参照の graph node (#347) の名前は、指す Sheet の名前から引く (畳み込みが上書きする)。書いても
  // 効かないのに成功と返すより、断って理由を返す
  if (sheetRefOf(node) !== undefined) {
    throw new ToolError(
      '参照の graph node の名前は、指す Sheet の名前から引く。名前を変えるには Sheet の名前を変える (画面で、人間に頼む)',
    );
  }
  return {
    ...eventBase('content'),
    type: 'NODE_CONTENT_CHANGED',
    nodeId: node.id,
    from: node.content,
    to: args.content,
  };
}

/** properties の 1 つを変える。value が無ければ消す */
function withProperty(
  properties: Record<string, unknown> | undefined,
  name: string,
  value: unknown,
): Record<string, unknown> {
  const { [name]: _, ...rest } = properties ?? {};
  return value === undefined ? rest : { ...rest, [name]: value };
}

/** node の property を 1 つ書く・消す (`node.setProperty`) */
export function setNodeProperty(
  ctx: ToolContext,
  args: { nodeId: string; name: string; value?: unknown },
): GraphEvent {
  assertWritable(args.name);
  const node = nodeOf(ctx, args.nodeId);
  assertNotFixed(ctx, 'node', node.properties, [args.name]);
  return {
    ...eventBase('content'),
    type: 'NODE_PROPERTIES_CHANGED',
    nodeId: node.id,
    from: node.properties ?? {},
    to: withProperty(node.properties, args.name, args.value),
  };
}

/** node を動かす (`node.setLayout`)。group の中では親からの相対 */
export function moveNode(
  ctx: ToolContext,
  args: { nodeId: string; x: number; y: number },
): GraphEvent {
  const node = nodeOf(ctx, args.nodeId);
  const layout = ctx.sheet.layouts?.find((l) => l.nodeId === node.id);
  return {
    ...eventBase('layout'),
    type: 'NODE_MOVED',
    nodeId: node.id,
    from: { x: layout?.x ?? 0, y: layout?.y ?? 0 },
    to: { x: args.x, y: args.y },
  };
}

/** node を消す (`node.remove`)。繋がった edge は畳み込みが一緒に消す (cascade) */
export function removeNode(
  ctx: ToolContext,
  args: { nodeId: string },
): GraphEvent {
  const node = nodeOf(ctx, args.nodeId);
  return {
    ...eventBase('structure'),
    type: 'NODE_DELETED',
    nodeId: node.id,
    data: node,
  };
}

export type AddEdgeArgs = {
  source: string;
  target: string;
  /**
   * edge の種別の id。候補が 1 つで両端が種別の種類なら省略してよい (自動で付く)。片端が「任意」の種類は
   * 省略するとラベルなしで繋ぐ (template-update K15)
   */
  kind?: string;
  /** 種別の無い edge の label */
  label?: string;
  properties?: Record<string, unknown>;
};

/** edge を足す (`edge.add`)。種別は両端の種別から引く (UI と同じ規則) */
export function addEdge(
  ctx: ToolContext,
  args: AddEdgeArgs,
): { event: GraphEvent; edgeId: EdgeId } {
  for (const name of Object.keys(args.properties ?? {})) assertWritable(name);
  const source = nodeOf(ctx, args.source);
  const target = nodeOf(ctx, args.target);
  const candidates = edgeKindCandidates(
    ctx.templates,
    source.properties,
    target.properties,
  );
  const listed = () =>
    candidates
      .map((c) => `${JSON.stringify(c.kind.label)}=${c.kind.id}`)
      .join(', ');
  let kind = candidates.find((c) => c.kind.id === args.kind);
  if (args.kind !== undefined && !kind) {
    throw new ToolError(
      `種別 ${args.kind} はこの両端に使えない。使えるのは: ${listed() || 'なし'}`,
    );
  }
  // 選ばせずに付けるのは、候補が 1 つで両端が種類のときだけ (UI と同じ、template-update K15)。
  // 片端が「任意」の種類が候補にあれば、種別を渡されない限りラベルなしで繋ぐ (引かなくてもよい種類)
  if (!kind) kind = autoEdgeKind(candidates);
  if (
    !kind &&
    candidates.length > 1 &&
    !candidates.some((c) => hasAnyEnd(c.kind))
  ) {
    throw new ToolError(`種別を選んでください: ${listed()}`);
  }
  if (
    !kind &&
    isTemplateEdge(ctx.templates, source.properties, target.properties)
  ) {
    throw new ToolError('この両端の種別の組は、template の規則で繋げない');
  }
  if (kind && args.label !== undefined) {
    throw new ToolError(
      '種別のある edge の label は種別の名前になる。label は渡さない',
    );
  }
  const properties = {
    ...args.properties,
    ...(kind && {
      ...copiedDefaultsOf(kind.templateId, kind.kind),
      [kindPropertyOf(kind.templateId)]: kind.kind.id,
    }),
  };
  assertNotFixed(ctx, 'edge', properties, Object.keys(args.properties ?? {}));
  const edgeId = crypto.randomUUID() as EdgeId;
  const label = kind ? kind.kind.label : args.label;
  const data: GraphEdge = {
    id: edgeId,
    source: source.id,
    target: target.id,
    ...(label !== undefined && label !== '' && { label }),
    ...(Object.keys(properties).length > 0 && { properties }),
  };
  return {
    edgeId,
    event: { ...eventBase('structure'), type: 'EDGE_ADDED', edgeId, data },
  };
}

/** 種別の無い edge の label を変える (`edge.setLabel`) */
export function setEdgeLabel(
  ctx: ToolContext,
  args: { edgeId: string; label: string },
): GraphEvent {
  const edge = edgeOf(ctx, args.edgeId);
  if (Object.keys(edge.properties ?? {}).some(isKindProperty)) {
    throw new ToolError(
      '種別のある edge の label は種別の名前で、変えられない',
    );
  }
  return {
    ...eventBase('content'),
    type: 'EDGE_RELABELED',
    edgeId: edge.id,
    from: edge.label ?? '',
    to: args.label,
  };
}

/** edge の property を 1 つ書く・消す (`edge.setProperty`) */
export function setEdgeProperty(
  ctx: ToolContext,
  args: { edgeId: string; name: string; value?: unknown },
): GraphEvent {
  assertWritable(args.name);
  const edge = edgeOf(ctx, args.edgeId);
  assertNotFixed(ctx, 'edge', edge.properties, [args.name]);
  return {
    ...eventBase('content'),
    type: 'EDGE_PROPERTIES_CHANGED',
    edgeId: edge.id,
    from: edge.properties ?? {},
    to: withProperty(edge.properties, args.name, args.value),
  };
}

/** edge を消す (`edge.remove`) */
export function removeEdge(
  ctx: ToolContext,
  args: { edgeId: string },
): GraphEvent {
  const edge = edgeOf(ctx, args.edgeId);
  return {
    ...eventBase('structure'),
    type: 'EDGE_DELETED',
    edgeId: edge.id,
    data: edge,
  };
}
