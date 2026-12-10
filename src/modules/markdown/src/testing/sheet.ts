/** テスト用の Sheet を短く書く */

import type {
  EdgeId,
  GraphEdge,
  GraphNode,
  NodeId,
  Sheet,
  SheetId,
} from '@conversensus/shared';
import { DOCUMENT_PROPERTY } from '../mapping';

export type NodeSpec = Partial<Omit<GraphNode, 'id'>> & {
  id: string;
  at?: [number, number];
};
export type EdgeSpec = Partial<Omit<GraphEdge, 'id' | 'source' | 'target'>> & {
  from: string;
  to: string;
};

export const START = 'start';

/** start node (`markdown.document` を持つ) */
export function startNode(
  properties: Record<string, unknown> = {},
  content = '# 文書',
): NodeSpec {
  return {
    id: START,
    content,
    at: [0, -1000],
    properties: { [DOCUMENT_PROPERTY]: 'doc', ...properties },
  };
}

export function sheetOf(nodes: NodeSpec[], edges: EdgeSpec[] = []): Sheet {
  return {
    id: 'sheet' as SheetId,
    name: 'Sheet',
    nodes: nodes.map(({ id, at: _at, ...rest }) => ({
      content: id,
      ...rest,
      id: id as NodeId,
    })),
    edges: edges.map(({ from, to, ...rest }, i) => ({
      ...rest,
      id: `e${i}` as EdgeId,
      source: from as NodeId,
      target: to as NodeId,
    })),
    layouts: nodes.flatMap(({ id, at }) =>
      at ? [{ nodeId: id as NodeId, x: at[0], y: at[1] }] : [],
    ),
  };
}
