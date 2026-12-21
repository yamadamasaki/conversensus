/**
 * node の上の印 (計画 node-actions-request-module.md N3)
 *
 * どの印を出すかは module が決め (`NodeModule.badge`)、描くのはここである。node の部品
 * (`EditableNode`) は module を名指しせず、これを置くだけになる。
 *
 * ## 描き直しを抑える
 *
 * 印は**すべての node について、canvas が変わるたびに**決め直す。React Flow の store から読む値は
 * **印の中身を文字列にしたもの**だけにし、edge が動いても印が変わらなければ描き直さない。
 * 出ていく edge は module が引いたときにだけ数える (`NodeBadgeContext.outgoing`) — 印を持たない node は
 * property を見るだけで済む。
 */

import type { GraphEdge, GraphNode } from '@conversensus/shared';
import { useStore } from '@xyflow/react';
import { type CSSProperties, useMemo } from 'react';
import { fromFlowEdges } from '../graphTransform';
import { useLocale } from '../i18n/messages';
import { color, font, radius } from '../theme';
import type { BadgeTone } from './nodeAction';
import type { ModuleBadge, NodeActionRegistry } from './registry';
import { useNodeActionRegistry } from './registryContext';

const TONE_COLOR: Record<BadgeTone, string> = {
  muted: color.textMuted,
  normal: color.text,
  primary: color.primary,
};

/**
 * 印を置く所: node の上辺に跨がせる右端 (#372)。書いた人の avatar が下辺に跨ぐのと同じ置き方。本文の中に置くと、狭い node で 2 行に折れて本文を隠した。
 * 押すものではないので、下にある接続点や node の操作を邪魔しないようポインタは通す
 */
const BADGES_CORNER: CSSProperties = {
  position: 'absolute',
  top: 0,
  right: 8,
  transform: 'translateY(-50%)',
  zIndex: 1,
  display: 'flex',
  gap: 4,
  whiteSpace: 'nowrap',
  pointerEvents: 'none',
};

type Props = {
  nodeId: string;
  content: string;
  properties: Record<string, unknown> | undefined;
};

/** 印を持つ module が無ければ何もしない (store も読まない) */
export function NodeBadges(props: Props) {
  const registry = useNodeActionRegistry();
  return registry.modules.some((m) => m.badge) ? (
    <BadgesOf {...props} registry={registry} />
  ) : null;
}

function BadgesOf({
  nodeId,
  content,
  properties,
  registry,
}: Props & { registry: NodeActionRegistry }) {
  const locale = useLocale();
  const node = useMemo(
    () => ({ id: nodeId, content, properties }) as GraphNode,
    [nodeId, content, properties],
  );
  // 印の中身を文字列で読む (同じなら描き直さない)
  const serialized = useStore((s) => {
    const outgoing = (): readonly GraphEdge[] =>
      fromFlowEdges(
        s.edges.filter((e) => e.source === nodeId && e.data?.ghost !== true),
      ).edges;
    return JSON.stringify(registry.badgesFor({ node, outgoing }));
  });
  const badges = JSON.parse(serialized) as ModuleBadge[];
  if (badges.length === 0) return null;
  return (
    <div style={BADGES_CORNER}>
      {badges.map(({ moduleId, badge }) => (
        <span
          key={moduleId}
          data-node-badge={moduleId}
          data-badge-value={badge.value}
          style={{
            fontSize: font.caption,
            color: TONE_COLOR[badge.tone],
            background: color.bg,
            border: `1px solid ${color.border}`,
            borderRadius: radius.sm,
            padding: '0 5px',
          }}
        >
          {badge.text[locale]}
        </span>
      ))}
    </div>
  );
}
