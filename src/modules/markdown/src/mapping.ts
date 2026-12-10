/**
 * markdown への対応付けの property (#348、計画 refine-348-graph-to-markdown.md §2.4)
 *
 * 変換器は「property に書かれた対応付け」を読むだけで、分野の知識は持たない。分野 (CSKG など) は template の
 * 種別の既定値として `<templateId>.markdown.*` を配る — 種別ごとに「見出しにする」などを決めるのが分野ごとの手直し。
 *
 * 読む順 (Q6): 要素自身の `markdown.<名前>` → template の既定値 `<templateId>.markdown.<名前>` (Sheet の
 * `templateIds` の順で最初)。template の既定値は読むときに補う (template-update K12、`effectiveProperties`)。
 */

import {
  effectiveProperties,
  type GraphEdge,
  type GraphNode,
  type Template,
} from '@conversensus/shared';

/** start node の印。値は文書の名前 (ファイル名の元) */
export const DOCUMENT_PROPERTY = 'markdown.document';
/** start node: 対応付けの無い node・edge を入れるか (`include`) 無視するか (`ignore`) (Q4) */
export const UNMAPPED_PROPERTY = 'markdown.unmapped';
/** start node: front matter (YAML の文字列) (Q9) */
export const FRONTMATTER_PROPERTY = 'markdown.frontmatter';
/** node: block の種類 (Q10) */
export const BLOCK_PROPERTY = 'markdown.block';
/** edge: 構造 (下位項目) か参照か (Q5) */
export const EDGE_PROPERTY = 'markdown.edge';

export const BLOCKS = [
  'heading',
  'paragraph',
  'list',
  'image',
  'none',
] as const;
export type Block = (typeof BLOCKS)[number];

/** `child`: 下位項目として辿る / `link`: 関連として link を書く / `none`: 書かない */
export const EDGE_ROLES = ['child', 'link', 'none'] as const;
export type EdgeRole = (typeof EDGE_ROLES)[number];

export const UNMAPPED_POLICIES = ['include', 'ignore'] as const;
export type UnmappedPolicy = (typeof UNMAPPED_POLICIES)[number];
/** start node にも書かれていないとき (Q4): 黙って中身が消えると気づけないので、入れる */
export const DEFAULT_UNMAPPED_POLICY: UnmappedPolicy = 'include';

/** 要素の対応付けの値 (読む順は冒頭)。無ければ undefined */
export function mappingOf(
  templates: readonly Template[],
  element: 'node' | 'edge',
  item: Pick<GraphNode | GraphEdge, 'properties'>,
  name: string,
): unknown {
  const own = item.properties?.[name];
  if (own !== undefined) return own;
  if (templates.length === 0) return undefined;
  const effective = effectiveProperties(templates, element, item.properties);
  for (const t of templates) {
    const value = effective[`${t.id}.${name}`];
    if (value !== undefined) return value;
  }
  return undefined;
}

/** 決まった語彙の中の値か。語彙の外 (書き間違い) は「対応付けが無い」と同じに扱う */
export function oneOf<T extends string>(
  vocabulary: readonly T[],
  value: unknown,
): T | undefined {
  return vocabulary.find((v) => v === value);
}
