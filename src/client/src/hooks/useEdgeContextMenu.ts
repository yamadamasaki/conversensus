import type { EdgeId, EdgePathType, NodeId } from '@conversensus/shared';
import type { Edge } from '@xyflow/react';
import type { MouseEvent } from 'react';
import { useCallback, useEffect, useState } from 'react';
import type { EdgeReconnectedEvent, GraphEvent } from '../events/GraphEvent';
import { makeEventBase } from '../events/GraphEvent';
import { DEFAULT_EDGE_PATH_TYPE } from '../graphTransform';

const CONTEXT_MENU_WIDTH = 160;
const CONTEXT_MENU_HEIGHT = 255; // header + 線の種類 4 つ + 操作 2 つの概算

type EdgeEnds = EdgeReconnectedEvent['from'];

/** edge の両端と、保存されている接続点 */
export function edgeEndsOf(edge: Edge): EdgeEnds {
  return {
    source: edge.source as NodeId,
    target: edge.target as NodeId,
    sourceHandle: edge.sourceHandle ?? undefined,
    targetHandle: edge.targetHandle ?? undefined,
  };
}

/** 向きを入れ替えた両端 (#480)。接続点も node に付いて入れ替わる */
function reversed(ends: EdgeEnds): EdgeEnds {
  return {
    source: ends.target,
    target: ends.source,
    sourceHandle: ends.targetHandle,
    targetHandle: ends.sourceHandle,
  };
}

/** 接続点を決めていない両端 (#479)。表示のたびに向かい合う辺を選ぶ */
function released({ source, target }: EdgeEnds): EdgeEnds {
  return { source, target };
}

const hasHandles = (edge: Edge) =>
  edge.sourceHandle != null || edge.targetHandle != null;

export type EdgeContextMenuState = {
  targetEdgeIds: string[];
  // 対象が全て同じ種類なら表示, 混在の場合は null
  currentPathType: EdgePathType | null;
  /** 対象のすべてで向きを入れ替えられるか (template の種類の規則) */
  canReverse: boolean;
  /** 人が決めた接続点を持つ edge が対象にあるか (無ければ、もう自動である) */
  canReleaseHandles: boolean;
  x: number;
  y: number;
} | null;

export function useEdgeContextMenu(
  getEdges: () => Edge[],
  dispatch: (event: GraphEvent) => void,
  canReverseEdge: (edge: Edge) => boolean,
): {
  contextMenu: EdgeContextMenuState;
  onEdgeContextMenu: (e: MouseEvent, edge: Edge) => void;
  setEdgePathType: (targetEdgeIds: string[], pathType: EdgePathType) => void;
  reverseEdges: (targetEdgeIds: string[]) => void;
  releaseEdgeHandles: (targetEdgeIds: string[]) => void;
} {
  const [contextMenu, setContextMenu] = useState<EdgeContextMenuState>(null);

  const onEdgeContextMenu = useCallback(
    (e: MouseEvent, edge: Edge) => {
      e.preventDefault();
      const currentEdges = getEdges();
      const targets = edge.selected
        ? currentEdges.filter((ed) => ed.selected)
        : [edge];
      const targetEdgeIds = targets.map((ed) => ed.id);

      const types = targets.map(
        (ed) =>
          (ed.data?.pathType as EdgePathType | undefined) ??
          DEFAULT_EDGE_PATH_TYPE,
      );
      const currentPathType = types.every((t) => t === types[0])
        ? types[0]
        : null;

      const x = Math.min(e.clientX, window.innerWidth - CONTEXT_MENU_WIDTH - 8);
      const y = Math.min(
        e.clientY,
        window.innerHeight - CONTEXT_MENU_HEIGHT - 8,
      );
      setContextMenu({
        targetEdgeIds,
        currentPathType,
        canReverse: targets.every(canReverseEdge),
        canReleaseHandles: targets.some(hasHandles),
        x,
        y,
      });
    },
    [getEdges, canReverseEdge],
  );

  const setEdgePathType = useCallback(
    (targetEdgeIds: string[], pathType: EdgePathType) => {
      const currentEdges = getEdges();
      for (const edgeId of targetEdgeIds) {
        const edge = currentEdges.find((e) => e.id === edgeId);
        const fromPathType =
          (edge?.data?.pathType as EdgePathType | undefined) ??
          DEFAULT_EDGE_PATH_TYPE;
        dispatch({
          ...makeEventBase('layout'),
          type: 'EDGE_STYLE_CHANGED',
          edgeId: edgeId as EdgeId,
          from: { pathType: fromPathType },
          to: { pathType },
        });
      }
      setContextMenu(null);
    },
    [getEdges, dispatch],
  );

  /**
   * 両端を書き換える (id・property・label は変わらない)。**削除して作り直さない**のが #480 の要点 —
   * property も、edge を指す Deep Link も残る
   */
  const rewriteEnds = useCallback(
    (targetEdgeIds: string[], rewrite: (ends: EdgeEnds) => EdgeEnds) => {
      for (const edge of getEdges()) {
        if (!targetEdgeIds.includes(edge.id)) continue;
        const from = edgeEndsOf(edge);
        dispatch({
          ...makeEventBase('structure'),
          type: 'EDGE_RECONNECTED',
          edgeId: edge.id as EdgeId,
          from,
          to: rewrite(from),
        });
      }
      setContextMenu(null);
    },
    [getEdges, dispatch],
  );
  const reverseEdges = useCallback(
    (ids: string[]) => rewriteEnds(ids, reversed),
    [rewriteEnds],
  );
  const releaseEdgeHandles = useCallback(
    (ids: string[]) =>
      rewriteEnds(
        // もう自動の edge には何も書かない
        getEdges()
          .filter((e) => ids.includes(e.id) && hasHandles(e))
          .map((e) => e.id),
        released,
      ),
    [rewriteEnds, getEdges],
  );

  // コンテキストメニュー外クリック / ESC で閉じる
  useEffect(() => {
    if (!contextMenu) return;
    const onMouseDown = () => setContextMenu(null);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setContextMenu(null);
    };
    window.addEventListener('mousedown', onMouseDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [contextMenu]);

  return {
    contextMenu,
    onEdgeContextMenu,
    setEdgePathType,
    reverseEdges,
    releaseEdgeHandles,
  };
}
