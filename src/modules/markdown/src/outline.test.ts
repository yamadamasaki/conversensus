import { describe, expect, test } from 'bun:test';
import {
  GROUP_NODE_TYPE,
  kindPropertyOf,
  type NodeId,
  type TemplateId,
  TemplateSchema,
} from '@conversensus/shared';
import fc from 'fast-check';
import {
  BLOCK_PROPERTY,
  BLOCKS,
  EDGE_PROPERTY,
  EDGE_ROLES,
  UNMAPPED_PROPERTY,
} from './mapping';
import {
  deriveOutline,
  type Outline,
  type OutlineEntry,
  startNodesOf,
} from './outline';
import {
  type EdgeSpec,
  type NodeSpec,
  START,
  sheetOf,
  startNode,
} from './testing/sheet';

const S = START as NodeId;

/** 木を `id(子, 子)` の文字列にして見比べやすくする */
function shape(entries: OutlineEntry[]): string {
  return entries
    .map((e) =>
      e.children.length > 0
        ? `${e.node.id}(${shape(e.children)})`
        : `${e.node.id}`,
    )
    .join(' ');
}

function relationsOf(outline: Outline, id: string): string[] {
  const find = (entries: OutlineEntry[]): OutlineEntry | undefined => {
    for (const e of entries) {
      if (e.node.id === id) return e;
      const hit = find(e.children);
      if (hit) return hit;
    }
    return undefined;
  };
  return (find(outline.children)?.relations ?? []).map((r) => r.target.id);
}

function outlineOf(nodes: NodeSpec[], edges: EdgeSpec[] = []) {
  return deriveOutline({ sheet: sheetOf(nodes, edges), templates: [] }, S);
}

describe('deriveOutline: group と edge', () => {
  test('group の要素は group の下に、位置の順 (上から、同じ段は左から)', () => {
    const o = outlineOf([
      startNode(),
      { id: 'g', nodeType: GROUP_NODE_TYPE, at: [0, 0] },
      { id: 'b', parentId: 'g' as NodeId, at: [300, 10] },
      { id: 'a', parentId: 'g' as NodeId, at: [0, 40] },
      { id: 'c', parentId: 'g' as NodeId, at: [0, 300] },
    ]);
    expect(shape(o.children)).toBe('g(a b c)');
    expect(o.children[0].block).toBe('heading');
  });

  test('edge は group に入っていない node だけを子として引く。group の要素への edge は関連になる', () => {
    // CSKG の形: 分類 (group) の中の概念、概念から refers-to で指された link の node (group の外)
    const o = outlineOf(
      [
        startNode(),
        { id: 'g', nodeType: GROUP_NODE_TYPE, at: [0, 0] },
        { id: 'concept', parentId: 'g' as NodeId, at: [0, 50] },
        { id: 'other', parentId: 'g' as NodeId, at: [400, 50] },
        { id: 'links', at: [0, 2000] },
      ],
      [
        { from: 'concept', to: 'links', label: 'refers-to' },
        { from: 'concept', to: 'other', label: 'is-part-of' },
      ],
    );
    expect(shape(o.children)).toBe('g(concept(links) other)');
    expect(relationsOf(o, 'concept')).toEqual(['other']);
  });

  test('2 回目に辿り着いた node は関連になる (親が複数・循環)', () => {
    const o = outlineOf(
      [
        startNode(),
        { id: 'a', at: [0, 0] },
        { id: 'b', at: [0, 200] },
        { id: 'c', at: [0, 400] },
      ],
      [
        { from: START, to: 'a' },
        { from: 'a', to: 'c' },
        { from: 'b', to: 'c' },
        { from: 'c', to: 'a' },
      ],
    );
    expect(shape(o.children)).toBe('a(c) b');
    expect(relationsOf(o, 'b')).toEqual(['c']);
    expect(relationsOf(o, 'c')).toEqual(['a']);
  });

  test('start node の子: start からの edge の先 → 根 (位置の順) → 循環だけで繋がった残り', () => {
    const o = outlineOf(
      [
        startNode(),
        { id: 'root2', at: [0, 100] },
        { id: 'root1', at: [0, 0] },
        { id: 'picked', at: [0, 900] },
        { id: 'x', at: [0, 500] },
        { id: 'y', at: [0, 600] },
      ],
      [
        { from: START, to: 'picked' },
        { from: 'x', to: 'y' },
        { from: 'y', to: 'x' },
      ],
    );
    expect(shape(o.children)).toBe('picked root1 root2 x(y)');
  });

  test('none の node は書かず、子を親へ持ち上げる', () => {
    const o = outlineOf([
      startNode(),
      {
        id: 'g',
        nodeType: GROUP_NODE_TYPE,
        at: [0, 0],
        properties: { [BLOCK_PROPERTY]: 'none' },
      },
      { id: 'a', parentId: 'g' as NodeId, at: [0, 0] },
    ]);
    expect(shape(o.children)).toBe('a');
    expect(o.written.has('g' as NodeId)).toBe(false);
  });

  test('edge の link は辿らず関連に、none は書かない', () => {
    const o = outlineOf(
      [startNode(), { id: 'a', at: [0, 0] }, { id: 'b', at: [0, 200] }],
      [
        { from: 'a', to: 'b', properties: { [EDGE_PROPERTY]: 'link' } },
        { from: 'b', to: 'a', properties: { [EDGE_PROPERTY]: 'none' } },
      ],
    );
    expect(shape(o.children)).toBe('a b');
    expect(relationsOf(o, 'a')).toEqual(['b']);
    expect(relationsOf(o, 'b')).toEqual([]);
  });
});

describe('deriveOutline: 対応付けの無いもの (Q4)', () => {
  const nodes = (policy?: string): NodeSpec[] => [
    startNode(policy ? { [UNMAPPED_PROPERTY]: policy } : {}),
    { id: 'mapped', at: [0, 0], properties: { [BLOCK_PROPERTY]: 'heading' } },
    { id: 'plain', at: [0, 200] },
  ];

  test('start node に書かれていなければ全部入れる (段落)', () => {
    const o = outlineOf(nodes());
    expect(shape(o.children)).toBe('mapped plain');
    expect(o.children.map((e) => e.block)).toEqual(['heading', 'paragraph']);
  });

  test('ignore なら対応付けのある node だけ', () => {
    expect(shape(outlineOf(nodes('ignore')).children)).toBe('mapped');
  });

  test('ignore なら対応付けの無い edge も辿らない', () => {
    const o = outlineOf(
      [
        startNode({ [UNMAPPED_PROPERTY]: 'ignore' }),
        { id: 'a', at: [0, 0], properties: { [BLOCK_PROPERTY]: 'paragraph' } },
        {
          id: 'b',
          at: [0, 200],
          properties: { [BLOCK_PROPERTY]: 'paragraph' },
        },
      ],
      [{ from: 'a', to: 'b' }],
    );
    expect(shape(o.children)).toBe('a b');
    expect(relationsOf(o, 'a')).toEqual([]);
  });
});

describe('deriveOutline: template の既定値 (Q6)', () => {
  const T = 'template.t' as TemplateId;
  const template = TemplateSchema.parse({
    id: T,
    name: 'T',
    nodeKinds: [
      {
        id: 'concept',
        label: '概念',
        defaults: { [`${T}.${BLOCK_PROPERTY}`]: 'heading' },
        schema: {},
      },
    ],
    edgeKinds: [],
  });
  const sheet = sheetOf([
    startNode(),
    {
      id: 'byKind',
      at: [0, 0],
      properties: { [kindPropertyOf(T)]: 'concept' },
    },
    {
      id: 'overridden',
      at: [0, 200],
      properties: {
        [kindPropertyOf(T)]: 'concept',
        [BLOCK_PROPERTY]: 'paragraph',
      },
    },
  ]);

  test('種別の既定値が効き、要素自身の値が勝つ', () => {
    const o = deriveOutline({ sheet, templates: [template] }, S);
    expect(o.children.map((e) => [String(e.node.id), e.block])).toEqual([
      ['byKind', 'heading'],
      ['overridden', 'paragraph'],
    ]);
  });
});

describe('startNodesOf / 文書の名前', () => {
  test('markdown.document を持つ node が start node。ほかの start node は範囲に入らない', () => {
    const source = {
      sheet: sheetOf([
        startNode(),
        { ...startNode(), id: 'start2', at: [0, 500] },
        { id: 'a', at: [0, 0] },
      ]),
      templates: [],
    };
    expect(startNodesOf(source).map((n) => String(n.id))).toEqual([
      START,
      'start2',
    ]);
    expect(shape(deriveOutline(source, S).children)).toBe('a');
  });

  test('start node でない node からは作らない', () => {
    expect(() => outlineOf([{ id: 'a' }])).toThrow();
  });
});

// --- 性質 ---

const POOL = ['a', 'b', 'c', 'd', 'e', 'f'];
const arbGraph = fc
  .record({
    // 各 node: group か、group に入るか (自分より前の node だけを親にして、入れ子の循環を作らない)
    nodes: fc.tuple(
      ...POOL.map((_, i) =>
        fc.record({
          group: fc.boolean(),
          parent: fc.option(fc.nat({ max: Math.max(i - 1, 0) }), {
            nil: undefined,
          }),
          block: fc.option(fc.constantFrom(...BLOCKS), { nil: undefined }),
          // 小さなプール: 同じ段・同じ位置に当てる
          at: fc.option(
            fc.tuple(fc.constantFrom(0, 50, 300), fc.constantFrom(0, 50, 300)),
            { nil: undefined },
          ),
        }),
      ),
    ),
    edges: fc.array(
      fc.record({
        from: fc.constantFrom(START, ...POOL),
        to: fc.constantFrom(...POOL),
        role: fc.option(fc.constantFrom(...EDGE_ROLES), { nil: undefined }),
      }),
      { maxLength: 12 },
    ),
    policy: fc.constantFrom(undefined, 'include', 'ignore'),
  })
  .map(({ nodes, edges, policy }) => {
    const specs: NodeSpec[] = [
      startNode(policy ? { [UNMAPPED_PROPERTY]: policy } : {}),
      ...nodes.map((n, i): NodeSpec => {
        const parent =
          i > 0 && n.parent !== undefined && nodes[n.parent].group
            ? (POOL[n.parent] as NodeId)
            : undefined;
        return {
          id: POOL[i],
          ...(n.group && { nodeType: GROUP_NODE_TYPE }),
          ...(parent && { parentId: parent }),
          ...(n.block && { properties: { [BLOCK_PROPERTY]: n.block } }),
          ...(n.at && { at: n.at }),
        };
      }),
    ];
    const edgeSpecs: EdgeSpec[] = edges.map((e) => ({
      from: e.from,
      to: e.to,
      ...(e.role && { properties: { [EDGE_PROPERTY]: e.role } }),
    }));
    return { sheet: sheetOf(specs, edgeSpecs), specs };
  });

function flatten(entries: OutlineEntry[]): OutlineEntry[] {
  return entries.flatMap((e) => [e, ...flatten(e.children)]);
}

describe('deriveOutline: 性質', () => {
  test('どんな graph (循環・自己ループ・複数の親を含む) でも止まり、どの node も中身を書くのは高々 1 回', () => {
    fc.assert(
      fc.property(arbGraph, ({ sheet }) => {
        const o = deriveOutline({ sheet, templates: [] }, S);
        const ids = flatten(o.children).map((e) => e.node.id);
        expect(new Set(ids).size).toBe(ids.length);
        expect(new Set(ids)).toEqual(new Set(o.written));
      }),
    );
  });

  test('none でない node は 1 つも落とさない (全部入れるなら範囲の全部、ignore なら対応付けのある全部)', () => {
    fc.assert(
      fc.property(arbGraph, ({ sheet }) => {
        const o = deriveOutline({ sheet, templates: [] }, S);
        const policy = sheet.nodes[0].properties?.[UNMAPPED_PROPERTY];
        const expected = sheet.nodes
          .filter((n) => n.id !== START)
          .filter((n) => {
            const block = n.properties?.[BLOCK_PROPERTY];
            if (block === 'none') return false;
            return block !== undefined || policy !== 'ignore';
          })
          .map((n) => n.id);
        expect(new Set(o.written)).toEqual(new Set(expected));
      }),
    );
  });

  test('group の要素は、group が書かれていれば必ずその直下にある (edge に引かれない)', () => {
    fc.assert(
      fc.property(arbGraph, ({ sheet }) => {
        const o = deriveOutline({ sheet, templates: [] }, S);
        // 要素と group が両方書かれていれば、要素は group の子に入っている (none の group は子を持ち上げる)
        const parentOf = new Map<NodeId, NodeId>();
        for (const e of flatten(o.children)) {
          for (const c of e.children) parentOf.set(c.node.id, e.node.id);
        }
        for (const n of sheet.nodes) {
          if (
            n.parentId !== undefined &&
            o.written.has(n.id) &&
            o.written.has(n.parentId)
          ) {
            expect(parentOf.get(n.id)).toBe(n.parentId);
          }
        }
      }),
    );
  });

  test('同じ graph からはいつも同じ木 (node と edge の並びを入れ替えても)', () => {
    fc.assert(
      fc.property(arbGraph, fc.integer(), ({ sheet }, seed) => {
        const shuffle = <T>(xs: T[]): T[] =>
          xs
            .map((x, i) => ({ x, k: (i * 7919 + seed) % 101 }))
            .sort((a, b) => a.k - b.k)
            .map(({ x }) => x);
        const a = deriveOutline({ sheet, templates: [] }, S);
        const b = deriveOutline(
          {
            sheet: { ...sheet, nodes: shuffle(sheet.nodes) },
            templates: [],
          },
          S,
        );
        expect(shape(b.children)).toBe(shape(a.children));
      }),
    );
  });
});
