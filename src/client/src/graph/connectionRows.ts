/**
 * つながりのダイアログ (#441) の行。近傍の木 (`neighborhood`、shared) を、字下げの段を持つ行の並びに平らにする。
 * 計算だけで、描くのは `ConnectionsPanel`
 */

import type {
  EdgeId,
  GraphNode,
  NeighborDirection,
  NeighborStep,
  NodeId,
} from '@conversensus/shared';
import { IMAGE_NODE_TYPE } from '../graphTransform';

/** 相手の本文の先頭を何文字まで出すか。CS KnowledgeGraph の node は本文が長いので先頭だけ */
export const SUMMARY_MAX_CHARS = 40;

const ELLIPSIS = '…';

export type ConnectionRow = {
  /** 行の key。edge は一度しか出ないので edge の id で足りる */
  key: EdgeId;
  /** 字下げの段 (1 段目が 1) */
  level: number;
  direction: NeighborDirection;
  edgeLabel: string | undefined;
  nodeId: NodeId;
  /** 相手の label (種別の名前など)。無ければ undefined */
  nodeLabel: string | undefined;
  /** 相手の本文の先頭 1 行 (`summaryOf`) */
  summary: string;
  /** 相手が画像の node か。本文は無いのが普通なので、画面は「(画像)」と出す (#452) */
  isImage: boolean;
};

/**
 * 行の中の markdown の印を落とす: 強調 (`**`・`*`・`__`)・打ち消し (`~~`)・コード (`` ` ``)、リンクは文字だけ残す。
 * `_` 1 つは落とさない (snake_case の名前が本文によく出るので)
 */
function plainInline(line: string): string {
  return line
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\*+|__|~~|`/g, '');
}

/**
 * 本文の先頭の、空でない 1 行。markdown の見出し・箇条・引用の印と、行の中の強調などの印は落とし、
 * 長ければ切って省略記号を付ける
 */
export function summaryOf(content: string): string {
  const first =
    content
      .split('\n')
      .map((line) =>
        plainInline(line.replace(/^\s*(#{1,6}\s+|[-*+]\s+|>\s*)/, '')).trim(),
      )
      .find((line) => line.length > 0) ?? '';
  const chars = [...first];
  return chars.length > SUMMARY_MAX_CHARS
    ? `${chars.slice(0, SUMMARY_MAX_CHARS).join('')}${ELLIPSIS}`
    : first;
}

/** 近傍の木を、深さ優先 (木の順) の行に平らにする */
export function connectionRows(
  steps: readonly NeighborStep[],
  level = 1,
): ConnectionRow[] {
  return steps.flatMap((step) => [
    rowOf(step, level),
    ...connectionRows(step.children, level + 1),
  ]);
}

function rowOf(step: NeighborStep, level: number): ConnectionRow {
  const node: GraphNode = step.node;
  return {
    key: step.edge.id,
    level,
    direction: step.direction,
    edgeLabel: step.edge.label || undefined,
    nodeId: node.id,
    nodeLabel: node.label || undefined,
    summary: summaryOf(node.content),
    isImage: node.nodeType === IMAGE_NODE_TYPE,
  };
}
