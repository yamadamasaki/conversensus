/**
 * 「整える」: 重なった node を、大きさを変えずに右か下へ逃がす (#444、計画 cskg-tools-2 §4)
 *
 * 決めたこと (利用者 2026-12-05):
 * - **どちらへ逃がすか**: 縦にも横にも重なっている 2 つは、**押す量の小さい方の軸**で逃がす
 *   (右へ押す量が小さければ右へ、下へ押す量が小さければ下へ)。動く量が最小で、元の並びを崩しにくい
 * - **既存の間隔を保つ**: node を右 (下) へ d だけ押すとき、**その node より右 (下) から始まる node も
 *   すべて同じ d だけずらす**。押された側の並びの間隔はそのまま保たれる。押した後の余白は `ARRANGE_MARGIN`
 * - **group は内側から解く**: group の中の node どうしを解き、group は中身を包むよう広がる (#250 と同じ
 *   `recalculateParentBounds`)。次に外側の階層で、広がった group を 1 つの node として解く
 * - **対象**: 2 つ以上選んでいればそれらだけ (同じ親の中どうしで解く)。そうでなければ Sheet 全体
 *
 * 止まること: 右 (下) へ押すと、押された側と押されなかった側の組は、横 (縦) の重なりが減ることはあっても
 * 増えない (押されなかった側の左端は押された側の左端より左にあるので)。だから 1 回の押しで重なった組が
 * 少なくとも 1 つ減り、新しい重なりは生まれない。重なった組の数だけ押せば止まる。
 */

import type { Node } from '@xyflow/react';
import type { LayoutFit } from '../events/GraphEvent';
import { recalculateParentBounds } from '../graphTransform';
import { DEFAULT_NODE_STYLE } from '../nodeGeometry';
import { boxOf, sameBox, sizeOf } from './parentFit';

/** 押した後に空ける余白 (px) */
export const ARRANGE_MARGIN = 16;

/**
 * 入れ子の group を外へ向かって広げる回数の上限 (`withParentFit` と同じ)。
 * `recalculateParentBounds` は 1 回で 1 段だけ広げる
 */
const MAX_FIT_PASSES = 16;

/** 重なりを解く単位。大きさは正 (幅・高さ 0 の node は描かれない) */
export type ArrangeBox = {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
};

type Axis = 'x' | 'y';
type Push = { anchor: ArrangeBox; mover: ArrangeBox; axis: Axis; d: number };

const sizeKey = { x: 'width', y: 'height' } as const;
const otherAxis = { x: 'y', y: 'x' } as const;

/** 2 つの区間が、端の接しを除いて重なるか */
function overlapsOn(a: ArrangeBox, b: ArrangeBox, axis: Axis): boolean {
  const size = sizeKey[axis];
  return a[axis] < b[axis] + b[size] && b[axis] < a[axis] + a[size];
}

function overlaps(a: ArrangeBox, b: ArrangeBox): boolean {
  return overlapsOn(a, b, 'x') && overlapsOn(a, b, 'y');
}

/**
 * その軸で押すときの、動かない側 (anchor) と押される側 (mover) と押す量。押されるのはその軸で後ろから
 * 始まる方。同じなら他の軸で後ろの方、それも同じなら並びで後の方 (`b`)
 */
function pushOn(a: ArrangeBox, b: ArrangeBox, axis: Axis): Push {
  const other = otherAxis[axis];
  const bMoves = b[axis] !== a[axis] ? b[axis] > a[axis] : b[other] >= a[other];
  const [anchor, mover] = bMoves ? [a, b] : [b, a];
  const d = anchor[axis] + anchor[sizeKey[axis]] + ARRANGE_MARGIN - mover[axis];
  return { anchor, mover, axis, d };
}

/**
 * 重なりを解いた後の位置。どの box も右か下へしか動かない。入力の並びの順に、最初に見つかった重なりから
 * 解く (結果が並びの順に依存するのは、同じ入力に同じ結果を返すためである)
 */
export function resolveOverlaps(
  boxes: readonly ArrangeBox[],
): Map<string, { x: number; y: number }> {
  const current = boxes.map((b) => ({ ...b }));
  for (;;) {
    const push = firstPush(current);
    if (!push) break;
    const { anchor, mover, axis, d } = push;
    const from = mover[axis];
    for (const box of current) {
      if (box !== anchor && box[axis] >= from) box[axis] += d;
    }
  }
  return new Map(current.map((b) => [b.id, { x: b.x, y: b.y }]));
}

function firstPush(boxes: readonly ArrangeBox[]): Push | undefined {
  for (let i = 0; i < boxes.length; i++) {
    for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i];
      const b = boxes[j];
      if (!a || !b || !overlaps(a, b)) continue;
      const right = pushOn(a, b, 'x');
      const down = pushOn(a, b, 'y');
      return down.d < right.d ? down : right;
    }
  }
  return undefined;
}

/** 画面が測った大きさ (無ければ指定、それも無ければ既定) */
function arrangeBoxOf(node: Node): ArrangeBox {
  const width =
    sizeOf(
      node.style?.width as number | string | undefined,
      node.measured?.width,
    ) ?? DEFAULT_NODE_STYLE.width;
  const height =
    sizeOf(
      node.style?.height as number | string | undefined,
      node.measured?.height,
    ) ?? DEFAULT_NODE_STYLE.height;
  return { id: node.id, x: node.position.x, y: node.position.y, width, height };
}

/** group を外へ向かって広げきる */
function fitParents(nodes: Node[]): Node[] {
  let after = nodes;
  for (let i = 0; i < MAX_FIT_PASSES; i++) {
    const next = recalculateParentBounds(after);
    if (next === after) break;
    after = next;
  }
  return after;
}

/** 親をたどった深さ (根が 0) */
function depthOf(
  id: string,
  parentOf: Map<string, string | undefined>,
): number {
  let depth = 0;
  for (let p = parentOf.get(id); p !== undefined; p = parentOf.get(p)) depth++;
  return depth;
}

/**
 * 解く単位 (同じ親の node の組) を、内側から順に並べる。選んでいればその中で同じ親のものどうし
 */
function levelsOf(nodes: readonly Node[], selected: ReadonlySet<string>) {
  const parentOf = new Map(nodes.map((n) => [n.id, n.parentId]));
  const targets =
    selected.size >= 2 ? nodes.filter((n) => selected.has(n.id)) : nodes;
  const byParent = new Map<string | undefined, string[]>();
  for (const n of targets) {
    byParent.set(n.parentId, [...(byParent.get(n.parentId) ?? []), n.id]);
  }
  const level = (parent: string | undefined) =>
    parent === undefined ? -1 : depthOf(parent, parentOf);
  return [...byParent]
    .sort(([p], [q]) => level(q) - level(p))
    .map(([, ids]) => ids);
}

/**
 * 「整える」で動く node の、前と後の置き場所 (`NODES_ARRANGED` に載せる)。動くものが無ければ空。
 * 広がった group は大きさも載る (`boxOf`)。ghost (消した node の影) は対象にしない
 */
export function arrangeNodes(
  nodes: readonly Node[],
  selected: ReadonlySet<string> = new Set(),
): LayoutFit[] {
  const live = nodes.filter((n) => !n.data?.ghost);
  let current: Node[] = [...live];
  for (const ids of levelsOf(live, selected)) {
    const members = new Set(ids);
    const positions = resolveOverlaps(
      current.filter((n) => members.has(n.id)).map(arrangeBoxOf),
    );
    current = fitParents(
      current.map((n) => {
        const to = positions.get(n.id);
        return to && (to.x !== n.position.x || to.y !== n.position.y)
          ? { ...n, position: to }
          : n;
      }),
    );
  }
  const before = new Map(live.map((n) => [n.id, n]));
  return current.flatMap((n) => {
    const prior = before.get(n.id);
    if (!prior) return [];
    const from = boxOf(prior);
    const to = boxOf(n);
    return sameBox(from, to)
      ? []
      : [{ nodeId: n.id as LayoutFit['nodeId'], from, to }];
  });
}
