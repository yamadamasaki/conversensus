import { describe, expect, it } from 'bun:test';
import { Position } from '@xyflow/react';
import fc from 'fast-check';
import {
  facingAnchors,
  handlesAfterReconnect,
  type NodeShape,
  type Rect,
  withFacingHandles,
} from './facingSides';

const box = (x: number, y: number): Rect => ({ x, y, width: 160, height: 80 });

describe('facingAnchors: 例', () => {
  it('右にある node へは、右辺から左辺へ', () => {
    const { source, target } = facingAnchors(box(0, 0), box(480, 0));
    expect(source).toEqual({ x: 160, y: 40, position: Position.Right });
    expect(target).toEqual({ x: 480, y: 40, position: Position.Left });
  });

  it('上にある node へは、上辺から下辺へ', () => {
    const { source, target } = facingAnchors(box(0, 400), box(0, 0));
    expect(source).toEqual({ x: 80, y: 400, position: Position.Top });
    expect(target).toEqual({ x: 80, y: 80, position: Position.Bottom });
  });

  it('横並びの 2 本は上辺を回らない (#256 の Toulmin の上の段)', () => {
    // 以前は両端とも上辺 (最初の接続点) で、上の外を回って label が重なった
    const { source, target } = facingAnchors(box(240, 0), box(0, 0));
    expect(source.position).toBe(Position.Left);
    expect(target.position).toBe(Position.Right);
  });
});

const rect = fc.record({
  x: fc.integer({ min: -2000, max: 2000 }),
  y: fc.integer({ min: -2000, max: 2000 }),
  width: fc.integer({ min: 20, max: 400 }),
  height: fc.integer({ min: 20, max: 400 }),
});

const onBoundary = (r: Rect, p: { x: number; y: number }) =>
  ((p.x === r.x || p.x === r.x + r.width) &&
    p.y >= r.y &&
    p.y <= r.y + r.height) ||
  ((p.y === r.y || p.y === r.y + r.height) &&
    p.x >= r.x &&
    p.x <= r.x + r.width);

const OPPOSITE = {
  [Position.Left]: Position.Right,
  [Position.Right]: Position.Left,
  [Position.Top]: Position.Bottom,
  [Position.Bottom]: Position.Top,
};

describe('facingAnchors: 性質', () => {
  it('端はどちらも自分の node の辺の上にあり、両端の辺は向かい合う', () => {
    fc.assert(
      fc.property(rect, rect, (s, t) => {
        const a = facingAnchors(s, t);
        return (
          onBoundary(s, a.source) &&
          onBoundary(t, a.target) &&
          OPPOSITE[a.source.position] === a.target.position
        );
      }),
    );
  });

  it('向きを逆にすると、同じ 2 辺を入れ替えて使う', () => {
    fc.assert(
      fc.property(rect, rect, (s, t) => {
        const ab = facingAnchors(s, t);
        const ba = facingAnchors(t, s);
        // 中心が重なる・軸が同点のときは向きが決まらないので除く
        fc.pre(
          Math.abs(s.x + s.width / 2 - (t.x + t.width / 2)) !==
            Math.abs(s.y + s.height / 2 - (t.y + t.height / 2)),
        );
        return (
          ab.source.position === ba.target.position &&
          ab.target.position === ba.source.position
        );
      }),
    );
  });
});

describe('withFacingHandles (表示だけの接続点、段 2 の実機の確認 W7)', () => {
  const ALL = new Set([
    'source-top',
    'source-bottom',
    'source-left',
    'source-right',
  ]);
  const shapes: Record<string, NodeShape> = {
    left: { rect: box(0, 0), handleIds: ALL },
    right: { rect: box(480, 0), handleIds: ALL },
    below: { rect: box(0, 400), handleIds: ALL },
    group: { rect: box(480, 400), handleIds: new Set() },
  };
  const shapeOf = (id: string) => shapes[id];

  it('両端とも接続点を持たない edge に、向かい合う辺の接続点を当てる', () => {
    const [sideways, vertical] = withFacingHandles(
      [
        { source: 'left', target: 'right' },
        { source: 'below', target: 'left' },
      ],
      shapeOf,
    );
    expect(sideways).toMatchObject({
      sourceHandle: 'source-right',
      targetHandle: 'source-left',
    });
    expect(vertical).toMatchObject({
      sourceHandle: 'source-top',
      targetHandle: 'source-bottom',
    });
  });

  it('自己ループには上辺 → 右辺を当てる (向かい合う辺が無い、#438)', () => {
    const [loop] = withFacingHandles(
      [{ source: 'left', target: 'left' }],
      shapeOf,
    );
    expect(loop).toMatchObject({
      sourceHandle: 'source-top',
      targetHandle: 'source-right',
    });
  });

  it('片方だけ接続点を持つ edge は、その端を残し、もう一方だけを自動で決める (#479)', () => {
    const [e] = withFacingHandles(
      [{ source: 'left', target: 'right', sourceHandle: 'source-top' }],
      shapeOf,
    );
    expect(e).toMatchObject({
      sourceHandle: 'source-top',
      targetHandle: 'source-left',
    });
  });

  it('自己ループで片方の端が決まっていても、両端は別の辺になる', () => {
    const loops = withFacingHandles(
      [
        { source: 'left', target: 'left', sourceHandle: 'source-right' },
        { source: 'left', target: 'left', targetHandle: 'source-top' },
      ],
      shapeOf,
    );
    expect(loops[0]).toMatchObject({
      sourceHandle: 'source-right',
      targetHandle: 'source-top',
    });
    expect(loops[1]).toMatchObject({
      sourceHandle: 'source-right',
      targetHandle: 'source-top',
    });
  });

  it('両端とも決まっている edge・測られていない node・接続点の無い node (group) は、そのままのオブジェクトを返す', () => {
    const chosen = {
      source: 'left',
      target: 'right',
      sourceHandle: 'source-top',
      targetHandle: 'source-top',
    };
    const unmeasured = { source: 'left', target: 'nowhere' };
    const toGroup = { source: 'left', target: 'group' };
    const out = withFacingHandles([chosen, unmeasured, toGroup], shapeOf);
    expect(out[0]).toBe(chosen);
    expect(out[1]).toBe(unmeasured);
    expect(out[2]).toBe(toGroup);
  });
});

describe('handlesAfterReconnect: 保存するのは動かした端だけ (#479)', () => {
  const stored = { source: 'a', target: 'b' };
  const shown = {
    ...stored,
    sourceHandle: 'source-right',
    targetHandle: 'source-left',
  };

  it('target を別の node へ動かすと、target の接続点だけが決まる (source は自動のまま)', () => {
    expect(
      handlesAfterReconnect(stored, shown, {
        ...shown,
        target: 'c',
        targetHandle: 'source-top',
      }),
    ).toEqual({ targetHandle: 'source-top' });
  });

  it('同じ node の別の辺へ動かしても決まる。前に決めた反対の端は残る', () => {
    const pinned = { ...stored, targetHandle: 'source-bottom' };
    expect(
      handlesAfterReconnect(
        pinned,
        { ...shown, targetHandle: 'source-bottom' },
        {
          ...stored,
          sourceHandle: 'source-top',
          targetHandle: 'source-bottom',
        },
      ),
    ).toEqual({ sourceHandle: 'source-top', targetHandle: 'source-bottom' });
  });

  it('元の所に落としたら何も変わらない', () => {
    expect(handlesAfterReconnect(stored, shown, { ...shown })).toBeUndefined();
  });
});
