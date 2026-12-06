import { describe, expect, test } from 'bun:test';
import type { NodeId } from '@conversensus/shared';
import type { Node } from '@xyflow/react';
import fc from 'fast-check';
import { applyEvent } from '../events/applyEvent';
import { makeEventBase, type NodesArrangedEvent } from '../events/GraphEvent';
import { invertEvent } from '../events/invertEvent';
import { graphEventToOps } from '../events/toUnified';
import { GROUP_PADDING } from '../nodeGeometry';
import {
  ARRANGE_MARGIN,
  type ArrangeBox,
  arrangeNodes,
  resolveOverlaps,
} from './arrange';

const W = 160;
const H = 80;

function node(
  id: string,
  x: number,
  y: number,
  parentId?: string,
  extra: Partial<Node> = {},
): Node {
  return {
    id,
    position: { x, y },
    data: {},
    style: { width: W, height: H },
    ...(parentId && { parentId }),
    ...extra,
  };
}

function group(id: string, x: number, y: number, w: number, h: number): Node {
  return {
    id,
    type: 'groupNode',
    position: { x, y },
    data: {},
    style: { width: w, height: h },
  };
}

/** 動いた node の、後の置き場所だけ */
function moves(nodes: Node[], selected: string[] = []) {
  return Object.fromEntries(
    arrangeNodes(nodes, new Set(selected)).map((f) => [f.nodeId, f.to]),
  );
}

describe('arrangeNodes (例)', () => {
  test('横のめり込みが浅ければ右へ、余白を空けて逃がす', () => {
    // a の右端 160 に b の左端 120 がめり込む (横 40、縦 80)
    expect(moves([node('a', 0, 0), node('b', 120, 0)])).toEqual({
      b: { x: W + ARRANGE_MARGIN, y: 0 },
    });
  });

  test('縦のめり込みが浅ければ下へ逃がす', () => {
    expect(moves([node('a', 0, 0), node('b', 0, 60)])).toEqual({
      b: { x: 0, y: H + ARRANGE_MARGIN },
    });
  });

  test('押した node より右から始まる node も同じだけずらし、間隔を保つ', () => {
    // b を 56 押す。c は b より右から始まるので、重なっていなくても 56 ずれる
    const d = W + ARRANGE_MARGIN - 120;
    expect(
      moves([node('a', 0, 0), node('b', 120, 0), node('c', 400, 0)]),
    ).toEqual({
      b: { x: 120 + d, y: 0 },
      c: { x: 400 + d, y: 0 },
    });
  });

  test('重なりが無ければ何も動かさない', () => {
    expect(arrangeNodes([node('a', 0, 0), node('b', W, 0)])).toEqual([]);
  });

  test('group は内側から解き、広がった group を外側で 1 つの node として解く', () => {
    // g の中で c1・c2 が重なる。解くと g が右へ広がり、右隣の top にめり込む
    const g = group('g', 0, 0, 400, 200);
    const c1 = node('c1', 20, 50, 'g');
    const c2 = node('c2', 200, 50, 'g');
    const c3 = node('c3', 300, 50, 'g');
    const top = node('top', 420, 0);
    const result = moves([g, c1, c2, c3, top]);
    // c2 と c3 が重なる (c2 の右端 360 > 300) ので c3 を右へ
    const c3x = 200 + W + ARRANGE_MARGIN;
    expect(result.c3).toEqual({ x: c3x, y: 50 });
    const grown = c3x + W + GROUP_PADDING;
    expect(result.g).toEqual({ x: 0, y: 0, width: grown, height: 200 });
    expect(result.top).toEqual({ x: grown + ARRANGE_MARGIN, y: 0 });
  });

  test('2 つ以上選んでいれば、それらの中だけで解く', () => {
    const nodes = [node('a', 0, 0), node('b', 120, 0), node('c', 130, 10)];
    expect(Object.keys(moves(nodes, ['a', 'b']))).toEqual(['b']);
  });

  test('選んだのが 1 つなら Sheet 全体を解く', () => {
    const nodes = [node('a', 0, 0), node('b', 120, 0)];
    expect(Object.keys(moves(nodes, ['a']))).toEqual(['b']);
  });

  test('消した node の影 (ghost) は動かさず、重なりの相手にもしない', () => {
    const ghost = node('ghost-x', 100, 0, undefined, {
      data: { ghost: true },
    });
    expect(arrangeNodes([node('a', 0, 0), ghost])).toEqual([]);
  });
});

describe('NODES_ARRANGED', () => {
  const nodes = [node('a', 0, 0), node('b', 120, 0), node('c', 400, 0)];
  const event: NodesArrangedEvent = {
    ...makeEventBase('layout'),
    type: 'NODES_ARRANGED',
    boxes: arrangeNodes(nodes),
  };
  const positions = (ns: Node[]) => ns.map((n) => [n.id, n.position]);

  test('当てると動き、逆の event で 1 回で元に戻る', () => {
    const after = applyEvent(event, nodes, []).nodes;
    expect(positions(after)).toEqual([
      ['a', { x: 0, y: 0 }],
      ['b', { x: W + ARRANGE_MARGIN, y: 0 }],
      ['c', { x: 400 + W + ARRANGE_MARGIN - 120, y: 0 }],
    ]);
    const back = applyEvent(invertEvent(event), after, []).nodes;
    expect(positions(back)).toEqual(positions(nodes));
  });

  test('op-log には動いた node ごとの layout op として書く (op の種類は増やさない)', () => {
    const ops = graphEventToOps(event);
    expect(
      ops.map((op): unknown[] => [
        op.kind,
        'target' in op ? op.target : undefined,
      ]),
    ).toEqual([
      ['node.setLayout', 'b'],
      ['node.setLayout', 'c'],
    ]);
  });
});

describe('NODES_ARRANGED (group が広がるとき)', () => {
  // g の中で c1・c2 が重なり、解くと c2 が g の右端からはみ出すので g が広がる
  const nodes = [
    group('g', 0, 0, 300, 200),
    node('c1', 20, 50, 'g'),
    node('c2', 120, 50, 'g'),
  ];
  const event: NodesArrangedEvent = {
    ...makeEventBase('layout'),
    type: 'NODES_ARRANGED',
    boxes: arrangeNodes(nodes),
  };
  const shape = (ns: Node[]) =>
    ns.map((n) => [n.id, n.position, n.style?.width, n.style?.height]);

  test('group の大きさも載り、undo で中身の位置と group の大きさが元に戻る', () => {
    const grown = 20 + W + ARRANGE_MARGIN + W + GROUP_PADDING;
    expect(event.boxes.find((b) => b.nodeId === 'g')?.to).toEqual({
      x: 0,
      y: 0,
      width: grown,
      height: 200,
    });
    const after = applyEvent(event, nodes, []).nodes;
    expect(after.find((n) => n.id === 'g')?.style?.width).toBe(grown);
    const back = applyEvent(invertEvent(event), after, []).nodes;
    expect(shape(back)).toEqual(shape(nodes));
    // redo でも同じ姿になる (当て直しで広がりが二重にならない)
    expect(shape(applyEvent(event, back, []).nodes)).toEqual(shape(after));
  });

  test('op-log には group の大きさを持つ node.setLayout が入る', () => {
    const grown = 20 + W + ARRANGE_MARGIN + W + GROUP_PADDING;
    expect(graphEventToOps(event)).toEqual([
      {
        kind: 'node.setLayout',
        target: 'g' as NodeId,
        x: 0,
        y: 0,
        width: grown,
        height: 200,
      },
      {
        kind: 'node.setLayout',
        target: 'c2' as NodeId,
        x: 20 + W + ARRANGE_MARGIN,
        y: 50,
      },
    ]);
  });
});

/** 位置と大きさを小さなプールから引く。同じ値を引きやすく、接し・同じ左端・包含の境界に当たる */
const boxArb = (id: string) =>
  fc.record({
    id: fc.constant(id),
    x: fc.integer({ min: 0, max: 15 }).map((v) => v * 20),
    y: fc.integer({ min: 0, max: 15 }).map((v) => v * 20),
    width: fc.constantFrom(40, 80, 160),
    height: fc.constantFrom(40, 80, 160),
  });
const boxesArb = fc
  .integer({ min: 0, max: 8 })
  .chain((n) =>
    fc.tuple(...Array.from({ length: n }, (_, i) => boxArb(`n${i}`))),
  );

function moved(boxes: ArrangeBox[]): ArrangeBox[] {
  const to = resolveOverlaps(boxes);
  return boxes.map((b) => ({ ...b, ...to.get(b.id) }));
}

function overlap(a: ArrangeBox, b: ArrangeBox): boolean {
  return (
    a.x < b.x + b.width &&
    b.x < a.x + a.width &&
    a.y < b.y + b.height &&
    b.y < a.y + a.height
  );
}

/** その軸で a が b より前 (左・上) にあって離れている間隔。離れていなければ undefined */
function gapOn(a: ArrangeBox, b: ArrangeBox, axis: 'x' | 'y') {
  const size = axis === 'x' ? 'width' : 'height';
  const gap = b[axis] - (a[axis] + a[size]);
  return gap >= 0 ? gap : undefined;
}

function pairs<T>(xs: T[]): [T, T, number, number][] {
  return xs.flatMap((a, i) =>
    xs.flatMap((b, j) =>
      i === j ? [] : [[a, b, i, j] as [T, T, number, number]],
    ),
  );
}

describe('resolveOverlaps (性質)', () => {
  test('結果に重なりは無い', () => {
    fc.assert(
      fc.property(boxesArb, (boxes) => {
        for (const [a, b] of pairs(moved(boxes))) {
          expect(overlap(a, b)).toBe(false);
        }
      }),
    );
  });

  test('どの node も右か下へしか動かない', () => {
    fc.assert(
      fc.property(boxesArb, (boxes) => {
        const after = moved(boxes);
        boxes.forEach((b, i) => {
          expect(after[i]?.x).toBeGreaterThanOrEqual(b.x);
          expect(after[i]?.y).toBeGreaterThanOrEqual(b.y);
        });
      }),
    );
  });

  test('ある軸で離れていた組は、その軸で離れたままで、間隔は縮まない', () => {
    fc.assert(
      fc.property(boxesArb, (boxes) => {
        const after = moved(boxes);
        for (const [a, b, i, j] of pairs(boxes)) {
          for (const axis of ['x', 'y'] as const) {
            const before = gapOn(a, b, axis);
            if (before === undefined) continue;
            const a2 = after[i];
            const b2 = after[j];
            if (!a2 || !b2) throw new Error('添字が範囲外');
            expect(gapOn(a2, b2, axis)).toBeGreaterThanOrEqual(before);
          }
        }
      }),
    );
  });

  test('解いた結果をもう一度解いても動かない', () => {
    fc.assert(
      fc.property(boxesArb, (boxes) => {
        const once = moved(boxes);
        expect(moved(once)).toEqual(once);
      }),
    );
  });
});
