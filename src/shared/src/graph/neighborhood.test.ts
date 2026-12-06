import { describe, expect, test } from 'bun:test';
import fc from 'fast-check';
import {
  EdgeIdSchema,
  type GraphEdge,
  type GraphNode,
  type NodeId,
  NodeIdSchema,
  type Sheet,
  SheetIdSchema,
} from '../index';
import { type NeighborStep, neighborhood } from './neighborhood';

function node(content = ''): GraphNode {
  return { id: NodeIdSchema.parse(crypto.randomUUID()), content };
}

function edge(source: NodeId, target: NodeId, label?: string): GraphEdge {
  return {
    id: EdgeIdSchema.parse(crypto.randomUUID()),
    source,
    target,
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

/** 木を「段・向き・相手の本文」の行に平らにする (例を読みやすく書くため) */
function rows(steps: NeighborStep[], level = 1): string[] {
  return steps.flatMap((s) => [
    `${level} ${s.direction} ${s.node.content}`,
    ...rows(s.children, level + 1),
  ]);
}

/** 木のすべての行と、その親 (基点なら undefined) と段 */
function walk(
  steps: NeighborStep[],
  parent: GraphNode | undefined = undefined,
  level = 1,
): { step: NeighborStep; parent: GraphNode | undefined; level: number }[] {
  return steps.flatMap((step) => [
    { step, parent, level },
    ...walk(step.children, step.node, level + 1),
  ]);
}

describe('neighborhood (例)', () => {
  const a = node('A');
  const b = node('B');
  const c = node('C');
  const d = node('D');

  test('出る edge と入る edge を、向きを付けて 1 段目に出す', () => {
    const s = sheet([a, b, c], [edge(a.id, b.id), edge(c.id, a.id)]);
    expect(rows(neighborhood(s, a.id, 1))).toEqual(['1 out B', '1 in C']);
  });

  test('2 段目は 1 段目の node の下に出し、来た edge は重ねて出さない', () => {
    const s = sheet(
      [a, b, c, d],
      [edge(a.id, b.id), edge(b.id, c.id), edge(d.id, b.id)],
    );
    expect(rows(neighborhood(s, a.id, 2))).toEqual([
      '1 out B',
      '2 out C',
      '2 in D',
    ]);
  });

  test('段数を超える node は出すが展開しない', () => {
    const s = sheet([a, b, c], [edge(a.id, b.id), edge(b.id, c.id)]);
    expect(rows(neighborhood(s, a.id, 1))).toEqual(['1 out B']);
  });

  test('輪では、すでに出た node への edge を出し、その先は展開しない', () => {
    const s = sheet(
      [a, b, c],
      [edge(a.id, b.id), edge(b.id, c.id), edge(c.id, a.id)],
    );
    // C → A は A の 1 段目に「C から入る」として出て、C は 1 段目で展開済み。B → C は B の下に出る
    expect(rows(neighborhood(s, a.id, 3))).toEqual([
      '1 out B',
      '2 out C',
      '1 in C',
    ]);
  });

  test('すでに出た node へは、より深い段から edge が出ても展開しない (性質のテストが見つけた形)', () => {
    // 4 → 0 → 1 と 4 → 1。基点 0 から 1 は 1 段目、4 の下の 4 → 1 は 2 段目に出るが展開しない
    const e = node('E');
    const s = sheet(
      [a, b, e],
      [edge(e.id, a.id), edge(a.id, b.id), edge(e.id, b.id)],
    );
    expect(rows(neighborhood(s, a.id, 2))).toEqual([
      '1 in E',
      '2 out B',
      '1 out B',
    ]);
  });

  test('自己ループは 1 段目に基点そのものとして出し、展開しない', () => {
    const s = sheet([a, b], [edge(a.id, a.id, 'self'), edge(a.id, b.id)]);
    const steps = neighborhood(s, a.id, 2);
    expect(rows(steps)).toEqual(['1 out A', '1 out B']);
    expect(steps[0]?.edge.label).toBe('self');
  });

  test('基点が Sheet に無い・段数が 1 未満なら空', () => {
    const s = sheet([a, b], [edge(a.id, b.id)]);
    expect(neighborhood(s, node().id, 1)).toEqual([]);
    expect(neighborhood(s, a.id, 0)).toEqual([]);
  });

  test('端が Sheet に無い edge は飛ばす', () => {
    const s = sheet([a, b], [edge(a.id, node().id), edge(a.id, b.id)]);
    expect(rows(neighborhood(s, a.id, 1))).toEqual(['1 out B']);
  });

  test('group の親子はたどらない', () => {
    const group: GraphNode = { ...node('G'), nodeType: 'group' };
    const child: GraphNode = { ...node('子'), parentId: group.id };
    const s = sheet([group, child, a], [edge(child.id, a.id)]);
    expect(neighborhood(s, group.id, 3)).toEqual([]);
    expect(rows(neighborhood(s, child.id, 1))).toEqual(['1 out A']);
  });
});

/** 添字が範囲内であることをテストの前提として確かめて取る */
function at<T>(xs: T[], i: number): T {
  const x = xs[i];
  if (x === undefined) throw new Error(`添字 ${i} が範囲外`);
  return x;
}

/** 小さな node のプールと、その間の edge (自己ループ・平行な edge も引く) */
const POOL_SIZE = 6;
const graphArb = fc
  .array(
    fc.tuple(
      fc.integer({ min: 0, max: POOL_SIZE - 1 }),
      fc.integer({ min: 0, max: POOL_SIZE - 1 }),
    ),
    { maxLength: 14 },
  )
  .map((pairs) => {
    const nodes = Array.from({ length: POOL_SIZE }, (_, i) => node(`${i}`));
    const edges = pairs.map(([s, t]) => edge(at(nodes, s).id, at(nodes, t).id));
    return sheet(nodes, edges);
  });

/** 向きを無視した最短の段数 (基点は 0)。届かない node は入らない */
function distances(s: Sheet, from: NodeId): Map<NodeId, number> {
  const dist = new Map<NodeId, number>([[from, 0]]);
  let frontier = [from];
  while (frontier.length > 0) {
    const next: NodeId[] = [];
    for (const id of frontier) {
      for (const e of s.edges) {
        const other =
          e.source === id ? e.target : e.target === id ? e.source : undefined;
        if (other !== undefined && !dist.has(other)) {
          dist.set(other, (dist.get(id) ?? 0) + 1);
          next.push(other);
        }
      }
    }
    frontier = next;
  }
  return dist;
}

describe('neighborhood (性質)', () => {
  const caseArb = fc.tuple(
    graphArb,
    fc.integer({ min: 0, max: POOL_SIZE - 1 }),
    fc.integer({ min: 1, max: 4 }),
  );

  test('どの行も、親 (基点) に接する edge で、向きと相手が edge と合う', () => {
    fc.assert(
      fc.property(caseArb, ([s, rootIndex, depth]) => {
        const root = at(s.nodes, rootIndex);
        for (const { step, parent } of walk(neighborhood(s, root.id, depth))) {
          const from = (parent ?? root).id;
          const [near, far] =
            step.direction === 'out'
              ? [step.edge.source, step.edge.target]
              : [step.edge.target, step.edge.source];
          expect(near).toBe(from);
          expect(far).toBe(step.node.id);
        }
      }),
    );
  });

  test('edge は一度だけ出て、node は一度だけ展開され、基点は展開し直さない', () => {
    fc.assert(
      fc.property(caseArb, ([s, rootIndex, depth]) => {
        const root = at(s.nodes, rootIndex);
        const all = walk(neighborhood(s, root.id, depth));
        const edgeIds = all.map(({ step }) => step.edge.id);
        expect(new Set(edgeIds).size).toBe(edgeIds.length);
        const expanded = all
          .filter(({ step }) => step.children.length > 0)
          .map(({ step }) => step.node.id);
        expect(new Set(expanded).size).toBe(expanded.length);
        expect(expanded).not.toContain(root.id);
      }),
    );
  });

  test('出る node は段数以内のものすべてで、初めて出る段は最短の段数。出る edge は段数未満の node に接するものすべて', () => {
    fc.assert(
      fc.property(caseArb, ([s, rootIndex, depth]) => {
        const root = at(s.nodes, rootIndex);
        const dist = distances(s, root.id);
        const all = walk(neighborhood(s, root.id, depth));

        // walk は深さ優先なので、行の順ではなく段の最小を取る
        const firstLevel = new Map<NodeId, number>();
        for (const { step, level } of all) {
          const known = firstLevel.get(step.node.id);
          if (known === undefined || level < known)
            firstLevel.set(step.node.id, level);
        }
        firstLevel.delete(root.id);
        const within = [...dist].filter(
          ([id, d]) => id !== root.id && d <= depth,
        );
        expect(new Map(within)).toEqual(firstLevel);

        const expected = s.edges
          .filter(
            (e) =>
              (dist.get(e.source) ?? Infinity) < depth ||
              (dist.get(e.target) ?? Infinity) < depth,
          )
          .map((e) => e.id)
          .sort();
        expect(all.map(({ step }) => step.edge.id).sort()).toEqual(expected);
      }),
    );
  });

  test('木の深さは段数を超えない', () => {
    fc.assert(
      fc.property(caseArb, ([s, rootIndex, depth]) => {
        const root = at(s.nodes, rootIndex);
        for (const { level } of walk(neighborhood(s, root.id, depth))) {
          expect(level).toBeLessThanOrEqual(depth);
        }
      }),
    );
  });
});
