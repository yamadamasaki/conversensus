/**
 * 文書の木を markdown にする (#348 M2、計画 refine-348-graph-to-markdown.md §2.1)
 *
 * 木の形はもう決まっている (`outline.ts`)。ここは block の種類ごとの書き方だけを持つ。
 *
 * - 文書: front matter → `# 題` (start node の本文の 1 行目、無ければ文書の名前) → start node の残りの本文
 * - `heading`: 本文の 1 行目を見出しに、残りを本文に。深さは見出しの入れ子で 1 つずつ下がる (最大 6)
 * - `paragraph`: 本文をそのまま (本文はもともと markdown)
 * - `list`: 本文の後に、子孫を入れ子の箇条書きにする
 * - `image`: 画像の URL が分かれば `![題](URL)` と、その下に残りの本文。分からなければ段落
 * - 関連: 中身の後に `- <edge の label> → [題](link)`。link が無い (先がどの文書にも無い) ものは書かない
 * - Sheet を指す node (参照の node・metagraph の導出 node): その Sheet の文書が分かれば、題をその文書への link にする
 *
 * 文書をまたぐ link (#348 M5) は書く側が渡す (`hrefOf`・`sheetHrefOf`・`rewrite`、作るのは `links.ts`)。
 * 渡さなければ、この文書の中のアンカーだけを使う。
 * どの node にも、前に `<a id="..."></a>` を置く。見出しでない node にも関連から飛べるようにするため。
 */

import {
  DERIVED_FROM_SHEET_PROPERTY,
  type GraphNode,
  type NodeId,
  type SheetId,
  sheetRefOf,
} from '@conversensus/shared';
import type { Outline, OutlineEntry, Relation } from './outline';

const MAX_HEADING_LEVEL = 6;
const DOCUMENT_LEVEL = 1;
const LIST_INDENT = '  ';
const RELATION_ARROW = '→';

export type RenderOptions = {
  /** image node の画像の URL (書き出した画像のファイルなど)。分からなければ undefined */
  imageUrlOf?: (node: GraphNode) => string | undefined;
  /** node のアンカー。既定は `n-<node id>` (`anchorOf`) */
  anchorOf?: (id: NodeId) => string;
  /** 関連の先への link。既定はこの文書に書いた node だけ `#<アンカー>` */
  hrefOf?: (id: NodeId) => string | undefined;
  /** Sheet の参照の node が指す Sheet の文書への link。無ければ参照の node は本文のまま */
  sheetHrefOf?: (sheetId: SheetId) => string | undefined;
  /** 本文の書き換え (Deep Link を文書の link に読み替える、など)。既定はそのまま */
  rewrite?: (content: string) => string;
};

/** node のアンカーの既定 */
export function anchorOf(id: NodeId): string {
  return `n-${id}`;
}

/** 本文の 1 行目を題にする。見出しの印 (`#`) と、行全体を囲む強調 (`**…**`・`__…__`) は外す */
export function titleOf(content: string): string {
  const first =
    content
      .split('\n')
      .map((l) => l.trim())
      .find((l) => l !== '') ?? '';
  const unheaded = first.replace(/^#+\s*/, '');
  const m = unheaded.match(/^(\*\*|__)(.+)\1$/);
  // 行全体を囲むときだけ外す (`**a** と **b**` は囲んでいない)
  return (m && !m[2].includes(m[1]) ? m[2] : unheaded).trim();
}

/** 本文の 1 行目より後 (前後の空行を除く) */
export function bodyOf(content: string): string {
  const lines = content.split('\n');
  const firstIndex = lines.findIndex((l) => l.trim() !== '');
  if (firstIndex < 0) return '';
  return lines
    .slice(firstIndex + 1)
    .join('\n')
    .trim();
}

function escapeLinkText(text: string): string {
  return text.replace(/([[\]\\])/g, '\\$1');
}

/** node が指す Sheet: 参照の node (`sheetRef`) と、metagraph の導出 node (Sheet そのものを表す) */
function sheetPointedBy(node: GraphNode): SheetId | undefined {
  const derived = node.properties?.[DERIVED_FROM_SHEET_PROPERTY];
  return (
    sheetRefOf(node) ??
    (typeof derived === 'string' && derived !== ''
      ? (derived as SheetId)
      : undefined)
  );
}

export function renderMarkdown(
  outline: Outline,
  options: RenderOptions = {},
): string {
  const anchor = options.anchorOf ?? anchorOf;
  const hrefOf =
    options.hrefOf ??
    ((id: NodeId) => (outline.written.has(id) ? `#${anchor(id)}` : undefined));
  const rewrite = options.rewrite ?? ((content: string) => content);
  const titleOfNode = (node: GraphNode): string =>
    titleOf(node.content) || node.id;

  /** node の本文 (書き換え済み)。Sheet を指す node は、文書が分かれば題をその文書への link に */
  const contentOf = (node: GraphNode): string => {
    const ref = sheetPointedBy(node);
    const href = ref && options.sheetHrefOf?.(ref);
    if (href) return `[${escapeLinkText(titleOfNode(node))}](${href})`;
    return rewrite(node.content).trim();
  };

  const relationLines = (relations: Relation[]): string[] =>
    relations.flatMap(({ edge, target }) => {
      const href = hrefOf(target.id);
      if (href === undefined) return [];
      const label = edge.label?.trim();
      const head = label ? `${label} ${RELATION_ARROW}` : RELATION_ARROW;
      return [`- ${head} [${escapeLinkText(titleOfNode(target))}](${href})`];
    });

  const imageOf = (node: GraphNode): string | undefined => {
    const url = options.imageUrlOf?.(node);
    return url === undefined
      ? undefined
      : `![${escapeLinkText(titleOf(node.content))}](${url})`;
  };

  /** 箇条書きの 1 項目 (と、その子孫) */
  const listItem = (entry: OutlineEntry, indent: string): string[] => {
    const text =
      (entry.block === 'image' ? imageOf(entry.node) : undefined) ??
      contentOf(entry.node);
    const [first = '', ...rest] = text.split('\n');
    return [
      `${indent}- <a id="${anchor(entry.node.id)}"></a>${first}`,
      ...rest.map((l) => `${indent}${LIST_INDENT}${l}`),
      ...entry.children.flatMap((c) => listItem(c, indent + LIST_INDENT)),
    ];
  };

  /** 1 つの node を block に。返すのは空行で区切る塊の列 */
  const blocks = (entry: OutlineEntry, level: number): string[] => {
    const { node } = entry;
    const tag = `<a id="${anchor(node.id)}"></a>`;
    const out: string[] = [];
    let childLevel = level;
    switch (entry.block) {
      case 'heading': {
        const depth = Math.min(level, MAX_HEADING_LEVEL);
        const content = contentOf(node);
        out.push(tag, `${'#'.repeat(depth)} ${titleOf(content) || node.id}`);
        const body = bodyOf(content);
        if (body) out.push(body);
        childLevel = level + 1;
        break;
      }
      case 'image': {
        // 画像の題は 1 行目 (alt)。残りの本文は説明として画像の下に置く
        const image = imageOf(node);
        if (image === undefined) {
          out.push(`${tag}\n${contentOf(node)}`);
          break;
        }
        out.push(`${tag}\n${image}`);
        const caption = bodyOf(contentOf(node));
        if (caption) out.push(caption);
        break;
      }
      case 'paragraph':
      case 'list':
        out.push(`${tag}\n${contentOf(node)}`);
        break;
    }
    const relations = relationLines(entry.relations);
    if (relations.length > 0) out.push(relations.join('\n'));
    if (entry.block === 'list') {
      if (entry.children.length > 0) {
        out.push(entry.children.flatMap((c) => listItem(c, '')).join('\n'));
      }
      return out;
    }
    return [...out, ...entry.children.flatMap((c) => blocks(c, childLevel))];
  };

  const head: string[] = [];
  if (outline.frontmatter !== undefined) {
    head.push(`---\n${outline.frontmatter.trim()}\n---`);
  }
  head.push(
    `${'#'.repeat(DOCUMENT_LEVEL)} ${titleOf(outline.start.content) || outline.name}`,
  );
  const startBody = bodyOf(rewrite(outline.start.content));
  if (startBody) head.push(startBody);
  const startRelations = relationLines(outline.relations);
  if (startRelations.length > 0) head.push(startRelations.join('\n'));

  const body = outline.children.flatMap((c) => blocks(c, DOCUMENT_LEVEL + 1));
  return `${[...head, ...body].join('\n\n')}\n`;
}
