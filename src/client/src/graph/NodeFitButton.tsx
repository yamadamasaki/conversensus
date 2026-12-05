/**
 * node の fit のボタン (#440)。選んだ node の下 (右寄せ) に出す。上は module の操作 (`NodeActionBar`) が使う。
 * `NodeToolbar` は既定で「その node だけを選んでいるとき」に出るので、複数を選んだときには出ない
 */

import type { NodeId } from '@conversensus/shared';
import { NodeToolbar, Position, useReactFlow } from '@xyflow/react';
import { Scan } from 'lucide-react';
import { useCallback } from 'react';
import { useEventDispatch } from '../EventDispatchContext';
import { makeEventBase } from '../events/GraphEvent';
import { useMessages } from '../i18n/messages';
import { Button } from '../ui/Button';
import type { FrameMeasure, Size } from './nodeFit';

/** node とボタンの間 */
const TOOLBAR_OFFSET = 6;

export function NodeFitButton({ onFit }: { onFit: () => void }) {
  const t = useMessages();
  return (
    <NodeToolbar position={Position.Bottom} align="end" offset={TOOLBAR_OFFSET}>
      {/* canvas の領域の中にあるので、押しただけで canvas が動かないよう nodrag・nopan を付ける */}
      <Button
        className="cs-btn--sm nodrag nopan"
        icon={Scan}
        title={t.graph.fitNodeTitle}
        onClick={onFit}
      >
        {t.graph.fitNode}
      </Button>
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
