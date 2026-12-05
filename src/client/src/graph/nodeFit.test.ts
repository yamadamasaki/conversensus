import { describe, expect, test } from 'bun:test';
import fc from 'fast-check';
import {
  type FrameMeasure,
  GOLDEN_RATIO,
  goldenFit,
  imageFitSize,
} from './nodeFit';

const BOUNDS = { minWidth: 80, maxWidth: 960, minHeight: 40 };

/**
 * 本文の模型: 文字の幅の合計 `textWidth` を、幅 W (余白 `pad` を除く) で折り返した行数 × 行の高さ。
 * 折り返せない最も長い語 `longestWord` より狭いと横にはみ出す
 */
function textModel(
  textWidth: number,
  longestWord: number,
  lineHeight = 22,
  pad = 24,
): (width: number) => FrameMeasure {
  return (width) => {
    const inner = width - pad;
    const lines = Math.max(1, Math.ceil(textWidth / Math.max(1, inner)));
    return {
      height: lines * lineHeight + pad,
      overflowsX: longestWord > inner,
    };
  };
}

describe('goldenFit: 例', () => {
  test('短い本文は下限の幅に収まる', () => {
    const size = goldenFit(textModel(30, 30), BOUNDS);
    expect(size.width).toBe(80);
    expect(size.height).toBe(Math.max(40, Math.ceil(80 / GOLDEN_RATIO)));
  });

  test('最大の幅でも収まらない長い本文は、最大の幅で高さを中身に合わせる (スクロールを出さない)', () => {
    const measure = textModel(200_000, 50);
    const size = goldenFit(measure, BOUNDS);
    expect(size.width).toBe(960);
    expect(size.height).toBe(measure(960).height);
  });

  test('折り返せない語が最大の幅より広くても、最大の幅で止める', () => {
    const size = goldenFit(textModel(100, 2000), BOUNDS);
    expect(size.width).toBe(960);
  });
});

describe('goldenFit: 性質', () => {
  const model = fc.record({
    textWidth: fc.integer({ min: 1, max: 60_000 }),
    longestWord: fc.integer({ min: 1, max: 400 }),
  });

  test('結果では中身がスクロール無しで収まる (横にはみ出さず、高さが足りる)', () => {
    fc.assert(
      fc.property(model, ({ textWidth, longestWord }) => {
        const measure = textModel(textWidth, longestWord);
        const size = goldenFit(measure, BOUNDS);
        const m = measure(size.width);
        return !m.overflowsX && m.height <= size.height;
      }),
    );
  });

  test('最大の幅より狭く収まるなら、比は黄金比で、それより 1px 狭いと収まらない (最も小さい)', () => {
    fc.assert(
      fc.property(model, ({ textWidth, longestWord }) => {
        const measure = textModel(textWidth, longestWord);
        const size = goldenFit(measure, BOUNDS);
        if (size.width >= BOUNDS.maxWidth) return true;
        const heightFor = (w: number) =>
          Math.max(BOUNDS.minHeight, Math.ceil(w / GOLDEN_RATIO));
        const goldenShape = size.height === heightFor(size.width);
        if (size.width === BOUNDS.minWidth) return goldenShape;
        const narrower = measure(size.width - 1);
        const fitsNarrower =
          !narrower.overflowsX && narrower.height <= heightFor(size.width - 1);
        return goldenShape && !fitsNarrower;
      }),
    );
  });
});

describe('imageFitSize', () => {
  test('画像の元の大きさに枠の分を足す', () => {
    expect(
      imageFitSize({ width: 640, height: 480 }, { width: 2, height: 29.5 }),
    ).toEqual({ width: 642, height: 510 });
  });
});
