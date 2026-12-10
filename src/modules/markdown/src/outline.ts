/**
 * 文書の木を作る (#348 M1、計画 refine-348-graph-to-markdown.md §2.1〜§2.3)
 *
 * start node から辿り、何を子にし、どの順に並べ、どれを関連 (link) にするかを決める。markdown の構文は知らない
 * (書くのは `render.ts`)。難しい所 (循環・複数の親・group・順序) はここにだけある。
 *
 * 規則:
 *
 * 1. **group が要素の居場所を決める** (Q3、特別な has-a)。group の要素は、必ずその group の下に書く。
 *    edge が子として引けるのは、**居場所の決まっていない node (group に入っていない node) だけ**である。
 *    CSKG では、概念は分類 (group) の下に並び、概念から refers-to で指された link の node は概念の下に入り、
 *    概念どうしの意味の edge (is-part-of など) は関連になる
 * 2. 子の順: group の要素 → 子の edge の先。それぞれ図の上の位置の順 (`byPosition`)
 * 3. **最初に辿り着いた所で中身を書き、2 回目からは関連にする** (Q2)。辿っている途中の祖先に戻るのも同じで、
 *    循環はここで切れる
 * 4. start node の子: start node の要素と子の edge の先 → 根 (group に入っておらず、子の edge で指されていない
 *    node) → 残り (循環だけで繋がっていた node)。どれも位置の順。**範囲の node は 1 つも落とさない**
 * 5. `none` の node は書かず、その子を親へ持ち上げる。対応付けの無い node・edge は start node の方針 (Q4) で、
 *    `include` なら node は段落 (group は見出し、画像は画像)・edge は子、`ignore` なら `none`
 */

import type {
  GraphEdge,
  GraphNode,
  NodeId,
  Sheet,
  Template,
} from '@conversensus/shared';
import { GROUP_NODE_TYPE, IMAGE_NODE_TYPE } from '@conversensus/shared';
import {
  BLOCK_PROPERTY,
  BLOCKS,
  type Block,
  DEFAULT_UNMAPPED_POLICY,
  DOCUMENT_PROPERTY,
  EDGE_PROPERTY,
  EDGE_ROLES,
  type EdgeRole,
  FRONTMATTER_PROPERTY,
  mappingOf,
  oneOf,
  UNMAPPED_POLICIES,
  UNMAPPED_PROPERTY,
  type UnmappedPolicy,
} from './mapping';
import { byPosition } from './position';

/** 書く block の種類 (`none` は木に残らない) */
export type WrittenBlock = Exclude<Block, 'none'>;

/** 関連: 木の辺にならなかった edge。書く側は、先が文書の中 (や別の文書) にあれば link にする */
export type Relation = { edge: GraphEdge; target: GraphNode };

export type OutlineEntry = {
  node: GraphNode;
  block: WrittenBlock;
  children: OutlineEntry[];
  relations: Relation[];
};

export type Outline = {
  start: GraphNode;
  /** 文書の名前 (`markdown.document`) */
  name: string;
  frontmatter: string | undefined;
  children: OutlineEntry[];
  /** start node から出る関連 */
  relations: Relation[];
  /** 中身を書いた node (start node を除く)。関連の先がこの文書にあるかを書く側が引く */
  written: ReadonlySet<NodeId>;
};

export type OutlineSource = {
  sheet: Sheet;
  /** Sheet に当たっている template (`resolveTemplates`)。対応付けの既定値を引く */
  templates: readonly Template[];
};

/** Sheet の start node (`markdown.document` を持つ node)。位置の順 */
export function startNodesOf({ sheet, templates }: OutlineSource): GraphNode[] {
  return byPosition(
    sheet.nodes.filter((n) => documentNameOf(templates, n) !== undefined),
    sheet,
  );
}

function documentNameOf(
  templates: readonly Template[],
  node: GraphNode,
): string | undefined {
  const value = mappingOf(templates, 'node', node, DOCUMENT_PROPERTY);
  return typeof value === 'string' && value.trim() !== ''
    ? value.trim()
    : undefined;
}

export function deriveOutline(source: OutlineSource, startId: NodeId): Outline {
  const { sheet, templates } = source;
  const start = sheet.nodes.find((n) => n.id === startId);
  const name = start && documentNameOf(templates, start);
  if (!start || name === undefined) {
    throw new Error(`[markdown] start node ではない: ${startId}`);
  }
  const policy: UnmappedPolicy =
    oneOf(
      UNMAPPED_POLICIES,
      mappingOf(templates, 'node', start, UNMAPPED_PROPERTY),
    ) ?? DEFAULT_UNMAPPED_POLICY;
  const frontmatterValue = mappingOf(
    templates,
    'node',
    start,
    FRONTMATTER_PROPERTY,
  );

  // 範囲: Sheet の node から start node たちを除いたもの (start node は文書の印で、中身ではない)
  const starts = new Set(startNodesOf(source).map((n) => n.id));
  const inScope = new Map(
    sheet.nodes.filter((n) => !starts.has(n.id)).map((n) => [n.id, n]),
  );
  const ids = new Set(sheet.nodes.map((n) => n.id));

  const blockOf = (node: GraphNode): Block => {
    const mapped = oneOf(
      BLOCKS,
      mappingOf(templates, 'node', node, BLOCK_PROPERTY),
    );
    if (mapped) return mapped;
    if (policy === 'ignore') return 'none';
    if (node.nodeType === GROUP_NODE_TYPE) return 'heading';
    if (node.nodeType === IMAGE_NODE_TYPE) return 'image';
    return 'paragraph';
  };
  const roleOf = (edge: GraphEdge): EdgeRole =>
    oneOf(EDGE_ROLES, mappingOf(templates, 'edge', edge, EDGE_PROPERTY)) ??
    (policy === 'ignore' ? 'none' : 'child');

  /** group に入っている node は居場所が決まっている (規則 1) */
  const homed = (node: GraphNode): boolean =>
    node.parentId !== undefined && ids.has(node.parentId);

  const membersOf = new Map<NodeId, GraphNode[]>();
  for (const n of inScope.values()) {
    if (!homed(n)) continue;
    const parent = n.parentId as NodeId;
    membersOf.set(parent, [...(membersOf.get(parent) ?? []), n]);
  }
  const outgoing = new Map<NodeId, GraphEdge[]>();
  for (const e of sheet.edges) {
    if (!ids.has(e.source) || !ids.has(e.target)) continue;
    if (roleOf(e) === 'none') continue;
    outgoing.set(e.source, [...(outgoing.get(e.source) ?? []), e]);
  }
  /** 子の edge で指されている (根ではない) node */
  const pointed = new Set(
    [...outgoing.values()]
      .flat()
      .filter((e) => roleOf(e) === 'child' && e.source !== e.target)
      .map((e) => e.target),
  );

  const placed = new Set<NodeId>();
  const written = new Set<NodeId>();
  const treeEdges = new Set<GraphEdge['id']>();

  /** 子の候補: group の要素 → 子の edge が指す、居場所の決まっていない node。それぞれ位置の順 */
  const candidatesOf = (id: NodeId): { node: GraphNode; via?: GraphEdge }[] => {
    const members = byPosition(membersOf.get(id) ?? [], sheet).map((node) => ({
      node,
    }));
    // 同じ node を指す edge が複数あれば、最初の 1 本を辺にする (残りは関連になる)
    const firstEdge = new Map<NodeId, GraphEdge>();
    for (const edge of outgoing.get(id) ?? []) {
      const node = inScope.get(edge.target);
      if (roleOf(edge) !== 'child' || !node || homed(node)) continue;
      if (!firstEdge.has(node.id)) firstEdge.set(node.id, edge);
    }
    const pulled = byPosition(
      [...firstEdge.keys()].flatMap((t) => inScope.get(t) ?? []),
      sheet,
    ).map((node) => ({ node, via: firstEdge.get(node.id) }));
    return [...members, ...pulled];
  };

  /** 子たちを辿る。まだ置かれていないものだけを置き、辺にした edge を覚える */
  const visitAll = (
    candidates: { node: GraphNode; via?: GraphEdge }[],
  ): OutlineEntry[] =>
    candidates.flatMap(({ node, via }) => {
      if (placed.has(node.id)) return [];
      if (via) treeEdges.add(via.id);
      return visit(node);
    });

  const visit = (node: GraphNode): OutlineEntry[] => {
    placed.add(node.id);
    const children = visitAll(candidatesOf(node.id));
    const block = blockOf(node);
    // `none` は書かず、子を親へ持ち上げる (規則 5)
    if (block === 'none') return children;
    written.add(node.id);
    return [{ node, block, children, relations: [] }];
  };

  const roots = byPosition(
    [...inScope.values()].filter((n) => !homed(n) && !pointed.has(n.id)),
    sheet,
  );
  const children = [
    ...visitAll(candidatesOf(start.id)),
    ...visitAll(roots.map((node) => ({ node }))),
  ];
  // 残り: 循環だけで繋がっていた node (と、壊れた group の入れ子)。1 つも落とさない (規則 4)
  for (;;) {
    const unplaced = [...inScope.values()].filter((n) => !placed.has(n.id));
    if (unplaced.length === 0) break;
    // group の要素より先に、居場所の決まっていない node から (group を先に置けば要素はその下に入る)
    const free = unplaced.filter((n) => !homed(n));
    const rest = byPosition(free.length > 0 ? free : unplaced, sheet);
    children.push(...visitAll(rest.slice(0, 1).map((node) => ({ node }))));
  }

  // 関連: 書いた node から出る edge のうち、木の辺にならなかったもの (2 回目の訪問を含む、規則 3)
  const relationsOf = (id: NodeId): Relation[] =>
    (outgoing.get(id) ?? []).flatMap((edge) => {
      const target = inScope.get(edge.target);
      return !treeEdges.has(edge.id) && target ? [{ edge, target }] : [];
    });
  const attach = (entries: OutlineEntry[]): void => {
    for (const entry of entries) {
      entry.relations = relationsOf(entry.node.id);
      attach(entry.children);
    }
  };
  attach(children);

  return {
    start,
    name,
    frontmatter:
      typeof frontmatterValue === 'string' && frontmatterValue.trim() !== ''
        ? frontmatterValue
        : undefined,
    children,
    relations: relationsOf(start.id),
    written,
  };
}
