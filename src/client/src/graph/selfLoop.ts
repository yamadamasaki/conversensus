/**
 * 自己ループ (始点と終点が同じ node) の edge の線 (#438)
 *
 * React Flow の線の形 (bezier など) は、両端が同じ node にあると node の内側を横切るか
 * 長さの無い線になり、**node の裏に隠れて見えない**。template graph では同じ種類どうしの
 * edge の種類 (`precedes` など) は自己ループでしか書けないので、見えないと「無い」と誤解して
 * 二重に足してしまう。
 *
 * そこで自己ループは、両端の接続点から**それぞれの辺の外向きへ**張り出す 3 次 bezier で描く。
 * 両端が同じ接続点なら、辺に沿って左右に開いてから張り出す。
 */

import { Position } from '@xyflow/react';

/**
 * 接続点から外へ張り出す長さの下限 (px)。両端が離れているとき (広い node の上辺の中点と
 * 右辺の中点など) は**両端の距離だけ**張り出す。短いと弧が node の角の内側を通って隠れる
 */
const MIN_LOOP_REACH = 48;
/** 両端が同じ接続点のとき、辺に沿って開く幅の半分 (px) */
const LOOP_SPREAD = 12;
/** これより近い両端は同じ接続点とみなす (px) */
const SAME_POINT_EPSILON = 1;

type Vec = { x: number; y: number };

const OUTWARD: Record<Position, Vec> = {
  [Position.Top]: { x: 0, y: -1 },
  [Position.Bottom]: { x: 0, y: 1 },
  [Position.Left]: { x: -1, y: 0 },
  [Position.Right]: { x: 1, y: 0 },
};

export type SelfLoopParams = {
  sourceX: number;
  sourceY: number;
  sourcePosition: Position;
  targetX: number;
  targetY: number;
  targetPosition: Position;
};

/** React Flow の getBezierPath と同じ形 `[path, labelX, labelY]` で返す */
export function selfLoopPath(p: SelfLoopParams): [string, number, number] {
  const outS = OUTWARD[p.sourcePosition];
  const outT = OUTWARD[p.targetPosition];
  let s: Vec = { x: p.sourceX, y: p.sourceY };
  let t: Vec = { x: p.targetX, y: p.targetY };
  if (Math.hypot(t.x - s.x, t.y - s.y) < SAME_POINT_EPSILON) {
    // 辺に沿う向き (外向きを 90 度回したもの) に開く
    const along = { x: -outS.y, y: outS.x };
    s = { x: s.x - along.x * LOOP_SPREAD, y: s.y - along.y * LOOP_SPREAD };
    t = { x: t.x + along.x * LOOP_SPREAD, y: t.y + along.y * LOOP_SPREAD };
  }
  const reach = Math.max(MIN_LOOP_REACH, Math.hypot(t.x - s.x, t.y - s.y));
  const c1 = { x: s.x + outS.x * reach, y: s.y + outS.y * reach };
  const c2 = { x: t.x + outT.x * reach, y: t.y + outT.y * reach };
  // label は曲線の真ん中 (t = 1/2 の点)
  const labelX = (s.x + 3 * c1.x + 3 * c2.x + t.x) / 8;
  const labelY = (s.y + 3 * c1.y + 3 * c2.y + t.y) / 8;
  const path = `M ${s.x},${s.y} C ${c1.x},${c1.y} ${c2.x},${c2.y} ${t.x},${t.y}`;
  return [path, labelX, labelY];
}
