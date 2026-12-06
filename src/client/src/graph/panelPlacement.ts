/**
 * 浮かぶパネルを、押した所の近くに置く (#441 の利用者コメント: 画面の隅に出ると視点を動かすのが負担)。
 * 押した点の右下に出し、画面からはみ出すなら内側へ寄せる。下に入らなければ押した点の上に出す。
 * 計算だけで、測るのは `ConnectionsPanel`
 */

export type Point = { x: number; y: number };
export type Extent = { width: number; height: number };

/** 押した点とパネルの間 (px) */
export const PANEL_GAP = 8;
/** 画面の端とパネルの間 (px) */
export const VIEWPORT_MARGIN = 12;

/** パネルの左上 (画面座標)。パネルが画面より大きければ、左上の余白を優先する */
export function panelPlacement(
  at: Point,
  panel: Extent,
  viewport: Extent,
): Point {
  const maxLeft = viewport.width - VIEWPORT_MARGIN - panel.width;
  const maxTop = viewport.height - VIEWPORT_MARGIN - panel.height;
  const below = at.y + PANEL_GAP;
  const above = at.y - PANEL_GAP - panel.height;
  const preferred =
    below <= maxTop ? below : above >= VIEWPORT_MARGIN ? above : maxTop;
  // 端すれすれを押したときも余白は残す。収まらなければ左上を優先する (見出しと閉じるボタンの側)
  const left = Math.max(VIEWPORT_MARGIN, Math.min(at.x, maxLeft));
  const top = Math.max(VIEWPORT_MARGIN, Math.min(preferred, maxTop));
  return { x: left, y: top };
}
