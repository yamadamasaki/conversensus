import { describe, expect, test } from 'bun:test';
import {
  EdgeIdSchema,
  type GraphEdge,
  type GraphNode,
  NodeIdSchema,
  neighborhood,
  type Sheet,
  SheetIdSchema,
} from '@conversensus/shared';
import fc from 'fast-check';
import { connectionRows, SUMMARY_MAX_CHARS, summaryOf } from './connectionRows';

function node(content: string, label?: string): GraphNode {
  return {
    id: NodeIdSchema.parse(crypto.randomUUID()),
    content,
    ...(label === undefined ? {} : { label }),
  };
}

function edge(source: GraphNode, target: GraphNode, label?: string): GraphEdge {
  return {
    id: EdgeIdSchema.parse(crypto.randomUUID()),
    source: source.id,
    target: target.id,
    ...(label === undefined ? {} : { label }),
  };
}

function sheet(nodes: GraphNode[], edges: GraphEdge[]): Sheet {
  return {
    id: SheetIdSchema.parse(crypto.randomUUID()),
    name: 'シート',
    nodes,
    edges,
  };
}

describe('summaryOf', () => {
  test('最初の空でない行を出し、markdown の見出し・箇条・引用の印を落とす', () => {
    expect(summaryOf('\n\n## 見出し\n本文')).toBe('見出し');
    expect(summaryOf('- 箇条')).toBe('箇条');
    expect(summaryOf('> 引用')).toBe('引用');
    expect(summaryOf('')).toBe('');
  });

  test('行の中の強調・打ち消し・コードの印を落とし、リンクは文字だけ残す (入門の図で見つけた形)', () => {
    expect(summaryOf('社会は **他者への危害** を防ぐ')).toBe(
      '社会は 他者への危害 を防ぐ',
    );
    expect(summaryOf('*斜体* と ~~消した~~ と `code`')).toBe(
      '斜体 と 消した と code',
    );
    expect(summaryOf('[自由論](https://example.com) を読む')).toBe(
      '自由論 を読む',
    );
    expect(summaryOf('read_node と __強調__')).toBe('read_node と 強調');
  });

  test('長い行は上限の文字数で切って省略記号を付ける', () => {
    const long = 'あ'.repeat(SUMMARY_MAX_CHARS + 5);
    expect(summaryOf(long)).toBe(`${'あ'.repeat(SUMMARY_MAX_CHARS)}…`);
  });

  test('性質: 結果は 1 行で、上限 + 省略記号 1 文字を超えない', () => {
    fc.assert(
      fc.property(fc.string({ unit: 'grapheme', maxLength: 200 }), (s) => {
        const out = summaryOf(s);
        expect(out).not.toContain('\n');
        expect([...out].length).toBeLessThanOrEqual(SUMMARY_MAX_CHARS + 1);
      }),
    );
  });
});

describe('connectionRows', () => {
  test('木を深さ優先に平らにし、段・向き・edge の label・相手の label と本文の先頭を行に載せる', () => {
    const a = node('A');
    const b = node('# B の本文\n続き', '主張');
    const c = node('C');
    const s = sheet([a, b, c], [edge(a, b, '支える'), edge(c, b)]);
    const rows = connectionRows(neighborhood(s, a.id, 2));
    expect(
      rows.map(({ level, direction, edgeLabel, nodeLabel, summary }) => ({
        level,
        direction,
        edgeLabel,
        nodeLabel,
        summary,
      })),
    ).toEqual([
      {
        level: 1,
        direction: 'out',
        edgeLabel: '支える',
        nodeLabel: '主張',
        summary: 'B の本文',
      },
      {
        level: 2,
        direction: 'in',
        edgeLabel: undefined,
        nodeLabel: undefined,
        summary: 'C',
      },
    ]);
    expect(rows[1]?.nodeId).toBe(c.id);
  });

  test('空の label は無いものとして扱う', () => {
    const a = node('A', '');
    const b = node('B', '');
    const rows = connectionRows(
      neighborhood(sheet([a, b], [edge(a, b, '')]), a.id, 1),
    );
    expect(rows[0]?.edgeLabel).toBeUndefined();
    expect(rows[0]?.nodeLabel).toBeUndefined();
  });
});

describe('画像の node (#452)', () => {
  test('相手が画像なら印を付ける (本文が無いので、画面は「(画像)」と出す)', () => {
    const text = node('本文');
    const image: GraphNode = { ...node(''), nodeType: 'image' };
    const s = sheet([text, image], [edge(text, image)]);
    const [toImage] = connectionRows(neighborhood(s, text.id, 1));
    expect(toImage).toMatchObject({ summary: '', isImage: true });
    const [toText] = connectionRows(neighborhood(s, image.id, 1));
    expect(toText).toMatchObject({ summary: '本文', isImage: false });
  });
});
