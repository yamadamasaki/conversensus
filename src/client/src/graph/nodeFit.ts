/**
 * node の fit (#440): 中身に合わせた大きさを求める。**計算だけ**で、測るのは node の部品
 * (`EditableNode`・`ImageNode`)、変えるのは `NODE_RESIZED` (undo できる)。
 *
 * - markdown の node: 本文が**スクロール無しで全部見える**大きさのうち、**黄金比** (横長) の最も小さいもの。
 *   その後の調整は利用者に任せる (利用者の案)
 * - image の node: 画像の**元の大きさ**に、枠 (キャプションと罫) の分を足したもの。**上限は設けない**
 *   (利用者の求めが「オリジナルの大きさ」なので。大きな写真は大きな node になる)
 *
 * group の fit (focus) は拡大縮小だけで大きさを変えないので、ここには無い (`NodeBottomBar` の `useGroupFocus`)。
 */

export type Size = { width: number; height: number };

/** 黄金比。横 : 縦 = φ : 1 */
export const GOLDEN_RATIO = (1 + Math.sqrt(5)) / 2;

/** 幅 `width` で描いたときの枠の高さと、横にはみ出すか */
export type FrameMeasure = { height: number; overflowsX: boolean };

export type GoldenFitBounds = {
  minWidth: number;
  maxWidth: number;
  minHeight: number;
};

/**
 * 黄金比で、中身がスクロール無しで収まる最も小さい大きさ。
 *
 * 幅を広げると折り返しが減るので、**高さは幅について増えない** (単調) と見なして幅を二分探索する。
 * 幅 W で「横にはみ出さず、高さが W/φ 以下」なら収まる。
 *
 * 最大の幅でも収まらない (本文が長い・横に広い表など) ときは、最大の幅で、高さを中身に合わせる
 * (比は崩れるがスクロールは出ない。横にはみ出す分は避けられない)。
 */
export function goldenFit(
  measureAt: (width: number) => FrameMeasure,
  bounds: GoldenFitBounds,
): Size {
  const heightFor = (width: number) =>
    Math.max(bounds.minHeight, Math.ceil(width / GOLDEN_RATIO));
  const fits = (width: number) => {
    const m = measureAt(width);
    return !m.overflowsX && m.height <= heightFor(width);
  };
  if (!fits(bounds.maxWidth)) {
    const m = measureAt(bounds.maxWidth);
    return {
      width: bounds.maxWidth,
      height: Math.max(bounds.minHeight, Math.ceil(m.height)),
    };
  }
  // 収まる最小の整数の幅を探す (lo は収まらないか下限、hi は収まる)
  let lo = bounds.minWidth;
  let hi = bounds.maxWidth;
  if (fits(lo)) hi = lo;
  while (hi - lo > 1) {
    const mid = Math.floor((lo + hi) / 2);
    if (fits(mid)) hi = mid;
    else lo = mid;
  }
  return { width: hi, height: heightFor(hi) };
}

/**
 * image の node の、画像の元の大きさに合わせた大きさ。`chrome` は枠のうち画像でない分
 * (キャプションの帯・罫) で、node の大きさから画像の領域の大きさを引いたもの
 */
export function imageFitSize(natural: Size, chrome: Size): Size {
  return {
    width: Math.round(natural.width + chrome.width),
    height: Math.round(natural.height + chrome.height),
  };
}

/** markdown の node の fit の範囲。下限は手で縮められる下限 (`NodeResizer`) と同じ */
export const MARKDOWN_FIT_BOUNDS: GoldenFitBounds = {
  minWidth: 80,
  maxWidth: 960,
  minHeight: 40,
};
