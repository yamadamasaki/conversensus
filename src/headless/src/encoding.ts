/**
 * agent に読ませる、graph の完全な encoding (agent 段 3 M1, 設計 D4)
 *
 * File の trunk の projection (`GraphFile`) を、**欠けなく**行指向のテキストに落とす。
 * 人間が読むための graphdown とは目的が違う — こちらは id を残し、property も layout も落とさない。
 * agent は書く道具に id を渡して、ここに書かれた node・edge を指す。
 *
 * ## 形
 *
 * ```text
 * file <fileId>
 *   name "File の名前"
 * sheet <sheetId>
 *   name "議論"
 *   template-ref {"sheet":"…","at":12}
 *   # template "toulmin" (template.…): node 種別 "主張"=<kindId> …
 *   node <nodeId>
 *     content "週休 3 日にする"
 *     # 種別: "主張" (template "toulmin")
 *     prop "template.….kind" "<kindId>"
 *     layout {"x":120,"y":80}
 *   edge <edgeId> <sourceId> -> <targetId>
 *     label "支える"
 * ```
 *
 * - **値は JSON で書く** (文字列は JSON の文字列)。改行や `"` を含む本文でも行が崩れず、
 *   読み戻しが一意になる
 * - **`#` で始まる行は注釈**である。template の種別の一覧・種別の名前・property の種類 (system は
 *   書き換えない) など、graph から導けるものを読みやすく添える。情報は持たない — 注釈を除いた
 *   行だけから元の `GraphFile` が復元できる (`encoding.test.ts` の性質)
 * - 逆向き (テキスト → graph) は作らない。書くのは op である (D4)
 */

import {
  appliedTemplateSheetOf,
  EDGE_VIOLATION,
  edgeViolationOf,
  effectiveTemplateProperties,
  type GraphEdge,
  type GraphFile,
  type GraphNode,
  isKindProperty,
  isVanishedSheetRef,
  kindPropertyOf,
  type NeighborStep,
  type NodeId,
  neighborhood,
  propertyCategory,
  type Sheet,
  searchFiles,
  sheetRefOf,
  type Template,
  templateIdOf,
  templatePropertyLabels,
} from '@conversensus/shared';

/** sheet に当たっている template の実体 (種別の名前を引くため)。解決は呼ぶ側が持つ */
export type TemplatesOf = (sheet: Sheet) => readonly Template[];

/** 入れ子 1 段の字下げ */
const INDENT = '  ';
/** 値を書く (JSON。文字列は引用符と escape が付く) */
const value = (v: unknown): string => JSON.stringify(v);

/** property の種類ごとの注釈。system は本体のもので、agent が書き換えるものではない */
const CATEGORY_NOTE = {
  system: 'system (本体のもの。書き換えない)',
  extension: 'extension',
  custom: 'custom',
} as const;

function propertyLines(
  properties: Record<string, unknown> | undefined,
  depth: string,
  templates: readonly Template[],
): string[] {
  const lines: string[] = [];
  for (const [name, v] of Object.entries(properties ?? {})) {
    lines.push(`${depth}# ${noteOf(name, v, templates)}`);
    lines.push(`${depth}prop ${value(name)} ${value(v)}`);
  }
  return lines;
}

/**
 * template が配った property の、読むときの姿の注釈 (template-update K8・K9・K12)。
 *
 * 既定値は作成時に写さず読むときに補うので、`prop` の行 (要素自身の値) には出ない。**注釈として**出す — encoding は
 * File の完全な写しであり、補った値は File に無いので、`prop` の行にすると書かれた値と区別できなくなる。
 * editable: false の値と、宣言した型に合わない値もここで言う
 */
function effectiveLines(
  element: 'node' | 'edge',
  properties: Record<string, unknown> | undefined,
  depth: string,
  templates: readonly Template[],
): string[] {
  const lines: string[] = [];
  const entries = effectiveTemplateProperties(templates, element, properties);
  for (const [name, entry] of Object.entries(entries)) {
    const label = templatePropertyLabels(templates, { [name]: entry.value })[
      name
    ];
    const what = label
      ? `template ${value(label.template)} の property ${value(label.name)} (${value(name)})`
      : value(name);
    if (entry.source === 'fixed') {
      lines.push(
        `${depth}# ${what} は template が値を決めている (変えられない): ${value(entry.value ?? null)}`,
      );
    } else if (entry.source === 'default' && entry.value !== undefined) {
      lines.push(`${depth}# ${what} は既定値: ${value(entry.value)}`);
    }
    if (entry.check === 'mismatch') {
      lines.push(`${depth}# ${what} の値は型 ${entry.type} に合わない`);
    } else if (entry.check === 'missing') {
      lines.push(`${depth}# ${what} は型 ${entry.type} で必須だが値が無い`);
    }
  }
  return lines;
}

/** property の注釈: 種別プロパティなら種別の名前、そうでなければ property の種類 */
function noteOf(
  name: string,
  v: unknown,
  templates: readonly Template[],
): string {
  if (isKindProperty(name)) {
    for (const t of templates) {
      if (kindPropertyOf(t.id) !== name) continue;
      const kind =
        t.nodeKinds.find((k) => k.id === v) ??
        t.edgeKinds.find((k) => k.id === v);
      if (kind) return `種別: ${value(kind.label)} (template ${value(t.name)})`;
      // template は引けるが、その種類が今の template に無い (template graph で消された、template-update D5)
      return `種別 (template ${value(t.name)} に無い種類。この要素は消されずに残っている)`;
    }
    return '種別 (template を引けない)';
  }
  // 後から当てた template (#355)。種別の一覧は sheet の注釈に出ている
  const applied = appliedTemplateSheetOf(name);
  if (applied !== undefined) {
    const t = templates.find((t) => t.id === templateIdOf(applied));
    return t
      ? `後から当てた template ${value(t.name)}`
      : '後から当てた template (引けない)';
  }
  // template が配った property (template-update K7): 名前は template の名前空間に入っている
  const templated = templatePropertyLabels(templates, { [name]: v })[name];
  if (templated) {
    return `template ${value(templated.template)} の property ${value(templated.name)}`;
  }
  return CATEGORY_NOTE[propertyCategory(name)];
}

/** layout から、どの要素のものかを示す id を除いたもの。空なら書かない */
function layoutLine(
  layout: Record<string, unknown> | undefined,
  idKey: 'nodeId' | 'edgeId',
  depth: string,
): string[] {
  if (!layout) return [];
  const { [idKey]: _, ...rest } = layout;
  return Object.keys(rest).length === 0
    ? []
    : [`${depth}layout ${value(rest)}`];
}

function templateNote(t: Template): string {
  // 見た目を持つ種類は見た目を添える (template-update K11)。無ければ markdown
  const nodes = t.nodeKinds
    .map(
      (k) => `${value(k.label)}=${k.id}${k.nodeType ? ` (${k.nodeType})` : ''}`,
    )
    .join(', ');
  const edges = t.edgeKinds.map((k) => `${value(k.label)}=${k.id}`).join(', ');
  return `# template ${value(t.name)} (${t.id}): node 種別 ${nodes || 'なし'} / edge 種別 ${edges || 'なし'}`;
}

/** template の種別の説明 (template graph の本文)。agent への種類ごとの指示になる (D13) */
function kindDescriptionNotes(t: Template, depth: string): string[] {
  return t.nodeKinds
    .filter((k) => k.description)
    .map((k) => `${depth}#   ${value(k.label)}: ${value(k.description)}`);
}

/** node に添える注釈 (module が出す、計画 node-actions-request-module.md B3)。行頭の `# ` は付けない */
export type AnnotateNode = (
  node: GraphNode,
  edges: readonly GraphEdge[],
) => string[];

function nodeLines(
  node: GraphNode,
  layout: Record<string, unknown> | undefined,
  templates: readonly Template[],
  edges: readonly GraphEdge[],
  annotate: AnnotateNode,
): string[] {
  const depth = INDENT.repeat(2);
  return [
    `${INDENT}node ${node.id}`,
    ...annotate(node, edges).map((note) => `${depth}# ${note}`),
    `${depth}content ${value(node.content)}`,
    ...(node.label !== undefined ? [`${depth}label ${value(node.label)}`] : []),
    ...(node.nodeType ? [`${depth}type ${value(node.nodeType)}`] : []),
    ...(node.parentId ? [`${depth}parent ${node.parentId}`] : []),
    ...propertyLines(node.properties, depth, templates),
    ...effectiveLines('node', node.properties, depth, templates),
    ...layoutLine(layout, 'nodeId', depth),
  ];
}

/**
 * 種類の規則を外れた edge の注釈 (template-update D5)。種類が template に無いことは種別の注釈 (`noteOf`) が
 * 言うので、ここは**両端の組が合わない**ときだけ言う。画面の破線の印と同じ判定 (`edgeViolationOf`)
 */
function edgeViolationLines(
  edge: GraphEdge,
  nodes: readonly GraphNode[],
  templates: readonly Template[],
  depth: string,
): string[] {
  const propertiesOf = (id: string) =>
    nodes.find((n) => n.id === id)?.properties;
  const violation = edgeViolationOf(
    templates,
    edge.properties,
    propertiesOf(edge.source),
    propertiesOf(edge.target),
  );
  return violation === EDGE_VIOLATION.ENDS
    ? [
        `${depth}# この edge の種類は、今の template ではこの両端の組に使えない (違反。消されずに残っている)`,
      ]
    : [];
}

function edgeLines(
  edge: GraphEdge,
  layout: Record<string, unknown> | undefined,
  templates: readonly Template[],
  nodes: readonly GraphNode[],
): string[] {
  const depth = INDENT.repeat(2);
  return [
    `${INDENT}edge ${edge.id} ${edge.source} -> ${edge.target}`,
    ...(edge.label !== undefined ? [`${depth}label ${value(edge.label)}`] : []),
    ...propertyLines(edge.properties, depth, templates),
    ...edgeViolationLines(edge, nodes, templates, depth),
    ...effectiveLines('edge', edge.properties, depth, templates),
    ...layoutLine(layout, 'edgeId', depth),
  ];
}

/** Sheet の見出しの行 (id・名前・説明・template とその注釈・Sheet の property) */
function sheetHeaderLines(
  sheet: Sheet,
  templates: readonly Template[],
): string[] {
  return [
    `sheet ${sheet.id}`,
    `${INDENT}name ${value(sheet.name)}`,
    ...(sheet.description !== undefined
      ? [`${INDENT}description ${value(sheet.description)}`]
      : []),
    ...(sheet.templateIds ?? []).map(
      (ref) => `${INDENT}template-ref ${value(ref)}`,
    ),
    ...templates.flatMap((t) => [
      `${INDENT}${templateNote(t)}`,
      ...kindDescriptionNotes(t, INDENT),
    ]),
    ...propertyLines(sheet.properties, INDENT, templates),
  ];
}

function sheetLines(
  sheet: Sheet,
  templates: readonly Template[],
  annotate: AnnotateNode,
): string[] {
  const nodeLayouts = new Map(sheet.layouts?.map((l) => [l.nodeId, l]));
  const edgeLayouts = new Map(sheet.edgeLayouts?.map((l) => [l.edgeId, l]));
  // 対応する node・edge の無い layout も落とさない (欠けなく、のため)
  const orphanNodeLayouts = (sheet.layouts ?? []).filter(
    (l) => !sheet.nodes.some((n) => n.id === l.nodeId),
  );
  const orphanEdgeLayouts = (sheet.edgeLayouts ?? []).filter(
    (l) => !sheet.edges.some((e) => e.id === l.edgeId),
  );
  return [
    ...sheetHeaderLines(sheet, templates),
    ...sheet.nodes.flatMap((n) =>
      nodeLines(n, nodeLayouts.get(n.id), templates, sheet.edges, annotate),
    ),
    ...sheet.edges.flatMap((e) =>
      edgeLines(e, edgeLayouts.get(e.id), templates, sheet.nodes),
    ),
    ...orphanNodeLayouts.map((l) => `${INDENT}node-layout ${value(l)}`),
    ...orphanEdgeLayouts.map((l) => `${INDENT}edge-layout ${value(l)}`),
  ];
}

/** 注釈を添えない */
const NO_NOTES: AnnotateNode = () => [];

/**
 * 参照の graph node (#347) に、指す Sheet の注釈を足す。本文は Sheet の名前から引くので書き換えても
 * 効かないこと、指す Sheet が消えていることを、agent が読んで分かるようにする
 */
function withSheetRefNote(
  file: GraphFile,
  annotate: AnnotateNode,
): AnnotateNode {
  return (node, edges) => {
    const ref = sheetRefOf(node);
    if (ref === undefined) return annotate(node, edges);
    const note = isVanishedSheetRef(node, file.sheets)
      ? `参照の graph node: 指す Sheet ${ref} は消えている`
      : `参照の graph node: Sheet ${ref} を指す (本文は Sheet の名前。書き換えても効かない)`;
    return [note, ...annotate(node, edges)];
  };
}

/** File の見出しの行 (id・名前・説明) */
function fileHeaderLines(file: GraphFile): string[] {
  return [
    `file ${file.id}`,
    `${INDENT}name ${value(file.name)}`,
    ...(file.description !== undefined
      ? [`${INDENT}description ${value(file.description)}`]
      : []),
  ];
}

/** File を完全な encoding に落とす。`annotate` は node に添える module の注釈 */
export function encodeFile(
  file: GraphFile,
  templatesOf: TemplatesOf = () => [],
  annotate: AnnotateNode = NO_NOTES,
): string {
  return [
    ...fileHeaderLines(file),
    ...file.sheets.flatMap((s) =>
      sheetLines(s, templatesOf(s), withSheetRefNote(file, annotate)),
    ),
  ].join('\n');
}

/**
 * Sheet 1 枚だけを、`encodeFile` と同じ形で落とす (#439)。File の見出しと、その Sheet の行
 * (template の注釈もその Sheet の分だけ) を、**欠けなく**出す。Sheet が無ければ undefined
 */
export function encodeSheet(
  file: GraphFile,
  sheetId: string,
  templatesOf: TemplatesOf = () => [],
  annotate: AnnotateNode = NO_NOTES,
): string | undefined {
  const sheet = file.sheets.find((s) => s.id === sheetId);
  if (!sheet) return undefined;
  return [
    ...fileHeaderLines(file),
    ...sheetLines(sheet, templatesOf(sheet), withSheetRefNote(file, annotate)),
  ].join('\n');
}

/** `read_node` の段数の既定と上限 (#439)。画面のつながりのダイアログ (#441) と同じ 1〜3 */
export const NODE_NEIGHBORHOOD_DEFAULT_DEPTH = 1;
export const NODE_NEIGHBORHOOD_MAX_DEPTH = 3;

/**
 * node 1 つとその近傍 (`neighborhood`) を、`encodeFile` と同じ形の行で落とす (#439 `read_node`)。
 * node は File の Sheet をまたいで id で探す。無ければ undefined。
 *
 * ```text
 * file <fileId>
 *   name "…"
 * sheet <sheetId>              (その Sheet の見出しと template の注釈)
 *   # 近傍: node <id> から 1 段 (node 3 個、edge 2 本)
 *   node <id>                  (基点。# 段 0)
 *   node <id>                  (近傍の node。# 段 k は最も近い段)
 *   edge <id> <source> -> <target>
 * ```
 *
 * node と edge の行は `read_file` と同じなので、id をそのまま書く道具に渡せる。出る edge は、
 * 段数未満の node に接するものすべて (段数ちょうどの node どうしの edge は出ない)。
 * 他の Sheet への Deep Link はたどらない
 */
export function encodeNode(
  file: GraphFile,
  nodeId: string,
  depth = NODE_NEIGHBORHOOD_DEFAULT_DEPTH,
  templatesOf: TemplatesOf = () => [],
  annotate: AnnotateNode = NO_NOTES,
): string | undefined {
  const sheet = file.sheets.find((s) => s.nodes.some((n) => n.id === nodeId));
  const root = sheet?.nodes.find((n) => n.id === nodeId);
  if (!sheet || !root) return undefined;
  const templates = templatesOf(sheet);
  const noted = withSheetRefNote(file, annotate);
  const steps = neighborhood(sheet, root.id as NodeId, depth);

  // node は最も近い段で 1 度だけ、edge は木の順に出す
  const level = new Map<string, number>([[root.id, 0]]);
  const nodes: GraphNode[] = [root];
  const edges: GraphEdge[] = [];
  const visit = (ss: NeighborStep[], k: number) => {
    for (const step of ss) {
      edges.push(step.edge);
      const known = level.get(step.node.id);
      if (known === undefined) nodes.push(step.node);
      if (known === undefined || k < known) level.set(step.node.id, k);
      visit(step.children, k + 1);
    }
  };
  visit(steps, 1);

  const nodeLayouts = new Map(sheet.layouts?.map((l) => [l.nodeId, l]));
  const edgeLayouts = new Map(sheet.edgeLayouts?.map((l) => [l.edgeId, l]));
  return [
    ...fileHeaderLines(file),
    ...sheetHeaderLines(sheet, templates),
    `${INDENT}# 近傍: node ${root.id} から ${depth} 段 (node ${nodes.length - 1} 個、edge ${edges.length} 本)`,
    ...nodes.flatMap((n) =>
      nodeLines(n, nodeLayouts.get(n.id), templates, sheet.edges, (m, es) => [
        `段 ${level.get(m.id)}`,
        ...noted(m, es),
      ]),
    ),
    ...edges.flatMap((e) =>
      edgeLines(e, edgeLayouts.get(e.id), templates, sheet.nodes),
    ),
  ].join('\n');
}

/** 検索で当てる件数の上限 (#439)。1 文字の検索語は File の大半に当たり、文脈を埋める */
export const SEARCH_HIT_LIMIT = 100;

/**
 * File の中を検索し、当たった node・edge を 1 件 1 行で返す (#439)。当て方は画面の検索 (`searchFiles`) と
 * 同じ (本文・label・property、system の property は除く、大文字・小文字は区別しない)。
 *
 * ```text
 * # 当たり 2 件
 * node <nodeId> sheet <sheetId> "Sheet の名前" content "…抜粋…"
 * edge <edgeId> sheet <sheetId> "Sheet の名前" property "priority" "…抜粋…"
 * ```
 *
 * 行の id は `read_sheet` や書く道具にそのまま渡せる。上限で打ち切ったら見出しでそう言う
 */
export function encodeSearch(
  file: GraphFile,
  query: string,
  limit = SEARCH_HIT_LIMIT,
): string {
  const { hits, truncated } = searchFiles([file], query, {}, limit);
  const heading = truncated
    ? `# 当たり ${hits.length} 件で打ち切った (上限 ${limit})。語を絞ると残りも出る`
    : `# 当たり ${hits.length} 件`;
  return [
    heading,
    ...hits.map((h) =>
      [
        `${h.elementKind} ${h.id} sheet ${h.sheetId} ${value(h.sheetName)}`,
        h.field,
        ...(h.propertyName !== undefined ? [value(h.propertyName)] : []),
        value(h.snippet),
      ].join(' '),
    ),
  ].join('\n');
}
