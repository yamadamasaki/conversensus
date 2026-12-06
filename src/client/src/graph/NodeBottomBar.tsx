/**
 * 選んだ node の下 (右寄せ) に出す操作: fit・group の focus (#440) と つながり (#441)。上は module の操作 (`NodeActionBar`) が使う。
 * `NodeToolbar` は既定で「その node だけを選んでいるとき」に出るので、複数を選んだときには出ない
 */

import type { NodeId } from '@conversensus/shared';
import { NodeToolbar, Position, useReactFlow } from '@xyflow/react';
import { Focus, Network, Scan } from 'lucide-react';
import { useCallback } from 'react';
import { useEventDispatch } from '../EventDispatchContext';
import { makeEventBase } from '../events/GraphEvent';
import { useMessages } from '../i18n/messages';
import { Button } from '../ui/Button';
import { useOpenConnections } from './NodeConnectionsContext';
import type { FrameMeasure, Size } from './nodeFit';

/** node とボタンの間 */
const TOOLBAR_OFFSET = 6;

/** group の focus の余白 (表示域に対する割合)。周りが少し見えるように */
export const FOCUS_PADDING = 0.15;
const FOCUS_DURATION_MS = 400;

/**
 * `onFit` を渡したときだけ fit を、`onFocus` を渡したときだけ focus (group) を出す (読むだけのときや、測れないときは渡さない)。
 * つながりは読むだけの操作なので、開く口 (`NodeConnectionsContext`) があればいつも出す
 */
export function NodeBottomBar({
  id,
  onFit,
  onFocus,
}: {
  id: string;
  onFit?: () => void;
  onFocus?: () => void;
}) {
  const t = useMessages();
  const openConnections = useOpenConnections();
  if (!onFit && !onFocus && !openConnections) return null;
  return (
    <NodeToolbar position={Position.Bottom} align="end" offset={TOOLBAR_OFFSET}>
      {/* canvas の領域の中にあるので、押しただけで canvas が動かないよう nodrag・nopan を付ける */}
      <div style={{ display: 'flex', gap: 4 }}>
        {openConnections && (
          <Button
            className="cs-btn--sm nodrag nopan"
            icon={Network}
            title={t.graph.connectionsTitle}
            onClick={(e) =>
              openConnections(id as NodeId, { x: e.clientX, y: e.clientY })
            }
          >
            {t.graph.connections}
          </Button>
        )}
        {onFocus && (
          <Button
            className="cs-btn--sm nodrag nopan"
            icon={Focus}
            title={t.graph.focusGroupTitle}
            onClick={onFocus}
          >
            {t.graph.focusGroup}
          </Button>
        )}
        {onFit && (
          <Button
            className="cs-btn--sm nodrag nopan"
            icon={Scan}
            title={t.graph.fitNodeTitle}
            onClick={onFit}
          >
            {t.graph.fitNode}
          </Button>
        )}
      </div>
    </NodeToolbar>
  );
}

/**
 * node の枠を幅 `width` で描いたときの高さと横のはみ出しを測る関数を返す。
 *
 * 枠の幅を一時的に変え、高さを `auto` にして読み、すぐ戻す。読み取りは同期の再計算 (reflow) で、
 * 戻すまでに描かれないので画面はちらつかない。CSS の px で測るので、canvas の拡大縮小に依らない。
 * 本文の中の画像がまだ読めていなければ高さ 0 で測られ、小さめに出る (読めた後にもう一度押せば合う)
 */
export function frameMeasurer(
  frame: HTMLElement,
): (width: number) => FrameMeasure {
  return (width) => {
    const { width: prevWidth, height: prevHeight } = frame.style;
    frame.style.width = `${width}px`;
    frame.style.height = 'auto';
    const measure = {
      height: frame.offsetHeight,
      overflowsX: frame.scrollWidth > frame.clientWidth,
    };
    frame.style.width = prevWidth;
    frame.style.height = prevHeight;
    return measure;
  };
}

/**
 * fit を行う関数を返す。`fitSize` が求めた大きさが今と違えば `NODE_RESIZED` を出す
 * (手で縮めたときと同じ event なので undo できる・親 group も広がる)。求められなければ何もしない
 */
export function useNodeFit(
  id: string,
  fitSize: () => Size | undefined,
): () => void {
  const { getNode } = useReactFlow();
  const { dispatch } = useEventDispatch();
  return useCallback(() => {
    const node = getNode(id);
    const to = fitSize();
    if (!node || !to) return;
    const from = {
      width: Number(node.measured?.width ?? node.style?.width ?? 0),
      height: Number(node.measured?.height ?? node.style?.height ?? 0),
    };
    if (from.width === to.width && from.height === to.height) return;
    dispatch({
      ...makeEventBase('layout'),
      type: 'NODE_RESIZED',
      nodeId: id as NodeId,
      from,
      to,
    });
  }, [getNode, dispatch, id, fitSize]);
}

/**
 * group の focus (#440): group が画面いっぱいに入るよう拡大縮小する。大きさも位置も変えないので event は出さない
 * (undo は要らない)
 */
export function useGroupFocus(id: string): () => void {
  const { fitView } = useReactFlow();
  return useCallback(() => {
    void fitView({
      nodes: [{ id }],
      padding: FOCUS_PADDING,
      duration: FOCUS_DURATION_MS,
    });
  }, [fitView, id]);
}
