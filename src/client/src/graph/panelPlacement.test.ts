import { describe, expect, test } from 'bun:test';
import fc from 'fast-check';
import { PANEL_GAP, panelPlacement, VIEWPORT_MARGIN } from './panelPlacement';

const VIEW = { width: 1200, height: 800 };
const PANEL = { width: 420, height: 300 };

describe('panelPlacement (例)', () => {
  test('入るなら、押した点の右下に出す', () => {
    expect(panelPlacement({ x: 100, y: 100 }, PANEL, VIEW)).toEqual({
      x: 100,
      y: 100 + PANEL_GAP,
    });
  });

  test('右にはみ出すなら、左へ寄せて右端の余白を残す', () => {
    expect(panelPlacement({ x: 1100, y: 100 }, PANEL, VIEW).x).toBe(
      VIEW.width - VIEWPORT_MARGIN - PANEL.width,
    );
  });

  test('下に入らなければ、押した点の上に出す', () => {
    expect(panelPlacement({ x: 100, y: 700 }, PANEL, VIEW).y).toBe(
      700 - PANEL_GAP - PANEL.height,
    );
  });

  test('上にも下にも入らなければ、下端に揃えて画面に収める', () => {
    const tall = { width: 420, height: 600 };
    expect(panelPlacement({ x: 100, y: 400 }, tall, VIEW).y).toBe(
      VIEW.height - VIEWPORT_MARGIN - tall.height,
    );
  });

  test('画面の左上の端を押しても、余白を残す (性質のテストが見つけた形)', () => {
    expect(panelPlacement({ x: 0, y: 0 }, PANEL, VIEW)).toEqual({
      x: VIEWPORT_MARGIN,
      y: VIEWPORT_MARGIN,
    });
  });

  test('画面の下端すれすれを押しても、下の余白を残す (同じく性質が見つけた形)', () => {
    const small = { width: 1, height: 1 };
    expect(panelPlacement({ x: 0, y: 797 }, small, VIEW).y).toBe(
      VIEW.height - VIEWPORT_MARGIN - small.height,
    );
  });

  test('パネルが画面より大きければ、左上の余白を優先する', () => {
    const huge = { width: 2000, height: 2000 };
    expect(panelPlacement({ x: 500, y: 500 }, huge, VIEW)).toEqual({
      x: VIEWPORT_MARGIN,
      y: VIEWPORT_MARGIN,
    });
  });
});

describe('panelPlacement (性質)', () => {
  const caseArb = fc.record({
    at: fc.record({
      x: fc.integer({ min: 0, max: 1200 }),
      y: fc.integer({ min: 0, max: 800 }),
    }),
    panel: fc.record({
      width: fc.integer({ min: 1, max: 1200 - 2 * VIEWPORT_MARGIN }),
      height: fc.integer({ min: 1, max: 800 - 2 * VIEWPORT_MARGIN }),
    }),
  });

  test('画面に入る大きさなら、余白を残して画面の内側に収まる', () => {
    fc.assert(
      fc.property(caseArb, ({ at, panel }) => {
        const p = panelPlacement(at, panel, VIEW);
        expect(p.x).toBeGreaterThanOrEqual(VIEWPORT_MARGIN);
        expect(p.y).toBeGreaterThanOrEqual(VIEWPORT_MARGIN);
        expect(p.x + panel.width).toBeLessThanOrEqual(
          VIEW.width - VIEWPORT_MARGIN,
        );
        expect(p.y + panel.height).toBeLessThanOrEqual(
          VIEW.height - VIEWPORT_MARGIN,
        );
      }),
    );
  });

  test('上か下に入るなら、押した点を覆わない', () => {
    fc.assert(
      fc.property(caseArb, ({ at, panel }) => {
        const fitsBelow =
          at.y + PANEL_GAP + panel.height <= VIEW.height - VIEWPORT_MARGIN;
        const fitsAbove = at.y - PANEL_GAP - panel.height >= VIEWPORT_MARGIN;
        fc.pre(fitsBelow || fitsAbove);
        const p = panelPlacement(at, panel, VIEW);
        const covers = p.y <= at.y && at.y <= p.y + panel.height;
        expect(covers).toBe(false);
      }),
    );
  });
});
