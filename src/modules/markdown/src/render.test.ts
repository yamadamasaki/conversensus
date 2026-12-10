import { describe, expect, test } from 'bun:test';
import {
  GROUP_NODE_TYPE,
  IMAGE_NODE_TYPE,
  type NodeId,
} from '@conversensus/shared';
import { BLOCK_PROPERTY, FRONTMATTER_PROPERTY } from './mapping';
import { deriveOutline } from './outline';
import { bodyOf, renderMarkdown, titleOf } from './render';
import {
  type EdgeSpec,
  type NodeSpec,
  START,
  sheetOf,
  startNode,
} from './testing/sheet';

function render(
  nodes: NodeSpec[],
  edges: EdgeSpec[] = [],
  options: Parameters<typeof renderMarkdown>[1] = {},
): string {
  const outline = deriveOutline(
    { sheet: sheetOf(nodes, edges), templates: [] },
    START as NodeId,
  );
  return renderMarkdown(outline, { anchorOf: (id) => id, ...options });
}

describe('titleOf / bodyOf', () => {
  test('1 行目から見出しの印と、行全体を囲む強調を外す', () => {
    expect(titleOf('**op-log**\n\nFile の正典')).toBe('op-log');
    expect(titleOf('## 題')).toBe('題');
    expect(titleOf('\n\n  __x__  ')).toBe('x');
    expect(titleOf('**a** と **b**')).toBe('**a** と **b**');
    expect(titleOf('')).toBe('');
  });

  test('本文は 1 行目より後', () => {
    expect(bodyOf('**op-log**\n\nFile の正典\n続き')).toBe('File の正典\n続き');
    expect(bodyOf('題だけ')).toBe('');
  });
});

describe('renderMarkdown', () => {
  test('CSKG の形: 分類が見出し、概念は段落、link の node は概念の後、意味の edge は関連', () => {
    const md = render(
      [
        startNode({}, '# Abstraction\n\nconversensus の抽象'),
        {
          id: 'g',
          content: 'op / op-log',
          nodeType: GROUP_NODE_TYPE,
          at: [0, 0],
        },
        {
          id: 'oplog',
          content: '**op-log**\n\nFile の正典',
          parentId: 'g' as NodeId,
          at: [0, 50],
        },
        {
          id: 'batch',
          content: '**Batch**\n\n1 操作',
          parentId: 'g' as NodeId,
          at: [400, 50],
        },
        {
          id: 'code',
          content: '- [unified.ts](https://example/u)',
          at: [0, 2000],
        },
      ],
      [
        { from: 'batch', to: 'oplog', label: 'is-part-of' },
        { from: 'batch', to: 'code', label: 'refers-to' },
      ],
    );
    expect(md).toBe(
      [
        '# Abstraction',
        'conversensus の抽象',
        '<a id="g"></a>',
        '## op / op-log',
        '<a id="oplog"></a>\n**op-log**\n\nFile の正典',
        '<a id="batch"></a>\n**Batch**\n\n1 操作',
        '- is-part-of → [op-log](#oplog)',
        '<a id="code"></a>\n- [unified.ts](https://example/u)',
      ]
        .join('\n\n')
        .concat('\n'),
    );
  });

  test('見出しは入れ子で深くなり、段落の子は同じ深さに続く', () => {
    const md = render([
      startNode(),
      { id: 'g', content: 'G', nodeType: GROUP_NODE_TYPE, at: [0, 0] },
      {
        id: 'h',
        content: '**H**\n\n本文',
        parentId: 'g' as NodeId,
        at: [0, 0],
        properties: { [BLOCK_PROPERTY]: 'heading' },
      },
    ]);
    expect(md).toContain('## G');
    expect(md).toContain('### H\n\n本文');
  });

  test('見出しは 6 段で止まる', () => {
    const nodes: NodeSpec[] = [startNode()];
    for (let i = 0; i < 8; i++) {
      nodes.push({
        id: `g${i}`,
        content: `L${i}`,
        nodeType: GROUP_NODE_TYPE,
        ...(i > 0 && { parentId: `g${i - 1}` as NodeId }),
        at: [0, 0],
      });
    }
    const md = render(nodes);
    expect(md).toContain('###### L4');
    expect(md).toContain('###### L7');
    expect(md).not.toContain('#######');
  });

  test('list: 子孫を入れ子の箇条書きに', () => {
    const md = render(
      [
        startNode(),
        {
          id: 'l',
          content: '一覧',
          at: [0, 0],
          properties: { [BLOCK_PROPERTY]: 'list' },
        },
        { id: 'a', content: 'A\n2 行目', at: [0, 200] },
        { id: 'b', content: 'B', at: [0, 400] },
      ],
      [
        { from: 'l', to: 'a' },
        { from: 'a', to: 'b' },
      ],
    );
    expect(md).toContain(
      '<a id="l"></a>\n一覧\n\n- <a id="a"></a>A\n  2 行目\n  - <a id="b"></a>B',
    );
  });

  test('image: URL が分かれば画像、分からなければ段落', () => {
    const nodes: NodeSpec[] = [
      startNode(),
      { id: 'img', content: '図 1', nodeType: IMAGE_NODE_TYPE, at: [0, 0] },
    ];
    expect(render(nodes, [], { imageUrlOf: () => 'images/img.png' })).toContain(
      '![図 1](images/img.png)',
    );
    expect(render(nodes)).toContain('<a id="img"></a>\n図 1');
  });

  test('image: 1 行目は alt、残りの本文は画像の下の説明', () => {
    const nodes: NodeSpec[] = [
      startNode(),
      {
        id: 'img',
        content: '図 1\n\n説明の文',
        nodeType: IMAGE_NODE_TYPE,
        at: [0, 0],
      },
    ];
    expect(render(nodes, [], { imageUrlOf: () => 'images/img.png' })).toContain(
      '<a id="img"></a>\n![図 1](images/img.png)\n\n説明の文',
    );
  });

  test('front matter と、題の無い start node は文書の名前', () => {
    const md = render([
      startNode({ [FRONTMATTER_PROPERTY]: 'title: X\norder: 2' }, ''),
    ]);
    expect(md).toBe('---\ntitle: X\norder: 2\n---\n\n# doc\n');
  });

  test('関連の先が文書に無ければ書かない。link の題の [ ] は逃がす', () => {
    const md = render(
      [
        startNode(),
        { id: 'a', content: 'A', at: [0, 0] },
        {
          id: 'b',
          content: '[x]',
          at: [0, 200],
          properties: { [BLOCK_PROPERTY]: 'none' },
        },
        { id: 'c', content: '**[y]**', at: [0, 400] },
      ],
      [
        {
          from: 'a',
          to: 'b',
          label: 'r',
          properties: { 'markdown.edge': 'link' },
        },
        { from: 'a', to: 'c', properties: { 'markdown.edge': 'link' } },
      ],
    );
    expect(md).toContain('- → [\\[y\\]](#c)');
    expect(md).not.toContain('r →');
  });
});
