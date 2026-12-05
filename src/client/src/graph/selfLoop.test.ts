import { describe, expect, test } from 'bun:test';
import { Position } from '@xyflow/react';
import fc from 'fast-check';
import { selfLoopPath } from './selfLoop';

/** path 文字列から 4 つの点 (始点・制御点 2 つ・終点) を取り出す */
function pointsOf(path: string): { x: number; y: number }[] {
  const nums = path.match(/-?\d+(\.\d+)?/g)?.map(Number) ?? [];
  const pts = [];
  for (let i = 0; i < nums.length; i += 2)
    pts.push({ x: nums[i] as number, y: nums[i + 1] as number });
  return pts;
}

// node は (0,0)-(200,100)。上辺の中点と右辺の中点
const TOP = { x: 100, y: 0 };
const RIGHT = { x: 200, y: 50 };

describe('selfLoopPath', () => {
  test('上辺 → 右辺: 両端は接続点のまま、制御点はそれぞれの辺の外 (node の外を回る)', () => {
    const [path] = selfLoopPath({
      sourceX: TOP.x,
      sourceY: TOP.y,
      sourcePosition: Position.Top,
      targetX: RIGHT.x,
      targetY: RIGHT.y,
      targetPosition: Position.Right,
    });
    const [s, c1, c2, t] = pointsOf(path);
    expect(s).toEqual(TOP);
    expect(t).toEqual(RIGHT);
    expect(c1?.y).toBeLessThan(0); // 上辺より上
    expect(c2?.x).toBeGreaterThan(200); // 右辺より右
  });

  test('label は node の外 (右上) に来る', () => {
    const [, labelX, labelY] = selfLoopPath({
      sourceX: TOP.x,
      sourceY: TOP.y,
      sourcePosition: Position.Top,
      targetX: RIGHT.x,
      targetY: RIGHT.y,
      targetPosition: Position.Right,
    });
    const inside = labelX > 0 && labelX < 200 && labelY > 0 && labelY < 100;
    expect(inside).toBe(false);
  });

  test('両端が同じ接続点なら、辺に沿って開いて長さのある輪にする', () => {
    const [path] = selfLoopPath({
      sourceX: RIGHT.x,
      sourceY: RIGHT.y,
      sourcePosition: Position.Right,
      targetX: RIGHT.x,
      targetY: RIGHT.y,
      targetPosition: Position.Right,
    });
    const [s, , , t] = pointsOf(path);
    expect(s?.x).toBe(200);
    expect(t?.x).toBe(200);
    expect(s?.y).not.toBe(t?.y);
  });

  test('性質: どの辺の組でも、制御点は接続点からそれぞれの辺の外向きにある', () => {
    const positions = fc.constantFrom(
      Position.Top,
      Position.Bottom,
      Position.Left,
      Position.Right,
    );
    const anchor = {
      Top: TOP,
      Right: RIGHT,
      Bottom: { x: 100, y: 100 },
      Left: { x: 0, y: 50 },
    };
    const outward = {
      top: { x: 0, y: -1 },
      bottom: { x: 0, y: 1 },
      left: { x: -1, y: 0 },
      right: { x: 1, y: 0 },
    } as const;
    const key = (p: Position) =>
      (p.charAt(0).toUpperCase() + p.slice(1)) as keyof typeof anchor;
    fc.assert(
      fc.property(positions, positions, (sp, tp) => {
        const a = anchor[key(sp)];
        const b = anchor[key(tp)];
        const [path] = selfLoopPath({
          sourceX: a.x,
          sourceY: a.y,
          sourcePosition: sp,
          targetX: b.x,
          targetY: b.y,
          targetPosition: tp,
        });
        const [s, c1, c2, t] = pointsOf(path);
        if (!s || !c1 || !c2 || !t) return false;
        const os = outward[sp];
        const ot = outward[tp];
        // 外向きの成分が正 = 辺の外へ張り出している
        return (
          (c1.x - s.x) * os.x + (c1.y - s.y) * os.y > 0 &&
          (c2.x - t.x) * ot.x + (c2.y - t.y) * ot.y > 0
        );
      }),
    );
  });
});
