import { afterEach, describe, expect, mock, test } from 'bun:test';
import { act, cleanup, renderHook } from '@testing-library/react';
import type { Edge } from '@xyflow/react';
import type { MouseEvent } from 'react';
import type { GraphEvent } from '../events/GraphEvent';
import { useEdgeContextMenu } from './useEdgeContextMenu';

afterEach(cleanup);

const PINNED: Edge = {
  id: 'pinned',
  source: 'a',
  target: 'b',
  sourceHandle: 'source-top',
  selected: true,
};
const AUTO: Edge = { id: 'auto', source: 'b', target: 'c', selected: true };

const click = { preventDefault: () => {}, clientX: 0, clientY: 0 };

function open(edges: Edge[], canReverse: (e: Edge) => boolean = () => true) {
  const dispatch = mock((_event: GraphEvent) => {});
  const { result } = renderHook(() =>
    useEdgeContextMenu(() => edges, dispatch, canReverse),
  );
  act(() =>
    result.current.onEdgeContextMenu(
      click as unknown as MouseEvent,
      edges[0] as Edge,
    ),
  );
  return {
    result,
    dispatch,
    events: () => dispatch.mock.calls.map(([e]) => e),
  };
}

describe('useEdgeContextMenu: 向きの入れ替え (#480)', () => {
  test('同じ edge の両端を入れ替える event を出す。接続点は node に付いて入れ替わる', () => {
    const { result, events } = open([PINNED]);
    act(() => result.current.reverseEdges(['pinned']));
    expect(events()).toMatchObject([
      {
        type: 'EDGE_RECONNECTED',
        edgeId: 'pinned',
        from: { source: 'a', target: 'b', sourceHandle: 'source-top' },
        to: { source: 'b', target: 'a', targetHandle: 'source-top' },
      },
    ]);
    expect(result.current.contextMenu).toBeNull();
  });

  test('対象に 1 本でも入れ替えられない edge があれば、入れ替えを出さない', () => {
    const { result } = open([PINNED, AUTO], (e) => e.id !== 'auto');
    expect(result.current.contextMenu?.canReverse).toBe(false);
  });
});

describe('useEdgeContextMenu: 接続点を自動にする (#479)', () => {
  test('決めた接続点を外す event を、それを持つ edge にだけ出す', () => {
    const { result, events } = open([PINNED, AUTO]);
    expect(result.current.contextMenu?.canReleaseHandles).toBe(true);
    act(() => result.current.releaseEdgeHandles(['pinned', 'auto']));
    expect(events()).toHaveLength(1);
    const [event] = events();
    expect(event).toMatchObject({ edgeId: 'pinned' });
    expect(event?.type === 'EDGE_RECONNECTED' && event.to).toEqual({
      source: 'a',
      target: 'b',
    } as never);
  });

  test('もう自動の edge だけなら出さない', () => {
    const { result } = open([AUTO]);
    expect(result.current.contextMenu?.canReleaseHandles).toBe(false);
  });
});
