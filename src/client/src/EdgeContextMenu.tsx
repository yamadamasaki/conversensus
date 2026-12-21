import type { EdgePathType } from '@conversensus/shared';
import { ArrowLeftRight, Check, Magnet } from 'lucide-react';
import type { CSSProperties } from 'react';
import { DEFAULT_EDGE_PATH_TYPE } from './graphTransform';
import type { EdgeContextMenuState } from './hooks/useEdgeContextMenu';
import { useMessages } from './i18n/messages';
import { color, font, radius, shadow } from './theme';
import { ICON_SIZE_SM } from './ui/Button';
import { DIALOG_Z_INDEX } from './ui/Dialog';

type Props = {
  contextMenu: NonNullable<EdgeContextMenuState>;
  onSelect: (targetEdgeIds: string[], pathType: EdgePathType) => void;
  /** 向き (source と target) を入れ替える (#480) */
  onReverse: (targetEdgeIds: string[]) => void;
  /** 人が決めた接続点をやめ、表示のたびに選ぶようにする (#479) */
  onReleaseHandles: (targetEdgeIds: string[]) => void;
};

const ITEM: CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 6,
  width: '100%',
  padding: '6px 14px',
  textAlign: 'left',
  background: 'none',
  border: 'none',
  fontSize: font.body,
  cursor: 'pointer',
};
const ITEM_DISABLED: CSSProperties = {
  ...ITEM,
  color: color.textDisabled,
  cursor: 'default',
};

export function EdgeContextMenu({
  contextMenu,
  onSelect,
  onReverse,
  onReleaseHandles,
}: Props) {
  const t = useMessages();
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: context menu uses mousedown to block propagation
    <div
      style={{
        position: 'fixed',
        top: contextMenu.y,
        left: contextMenu.x,
        background: color.bg,
        border: `1px solid ${color.border}`,
        borderRadius: radius.md,
        boxShadow: shadow.pop,
        zIndex: DIALOG_Z_INDEX,
        minWidth: 160,
        padding: '4px 0',
      }}
      onMouseDown={(e) => e.stopPropagation()}
    >
      <div
        style={{
          padding: '4px 14px 6px',
          fontSize: font.caption,
          color: color.textMuted,
          borderBottom: `1px solid ${color.borderSubtle}`,
          marginBottom: 4,
        }}
      >
        {contextMenu.targetEdgeIds.length === 1
          ? t.graph.edgeKind
          : t.graph.edgesToChange(contextMenu.targetEdgeIds.length)}
      </div>
      {(
        [
          [DEFAULT_EDGE_PATH_TYPE, t.graph.pathTypes.default],
          ['straight', t.graph.pathTypes.straight],
          ['step', t.graph.pathTypes.step],
          ['smoothstep', t.graph.pathTypes.smoothstep],
        ] as [EdgePathType, string][]
      ).map(([type, label]) => {
        const isCurrent = contextMenu.currentPathType === type;
        return (
          <button
            key={type}
            type="button"
            onClick={() => onSelect(contextMenu.targetEdgeIds, type)}
            style={{
              ...ITEM,
              fontWeight: isCurrent ? 'bold' : 'normal',
            }}
          >
            <span style={{ width: 12, flexShrink: 0 }}>
              {isCurrent ? <Check size={ICON_SIZE_SM} aria-hidden /> : null}
            </span>
            {label}
          </button>
        );
      })}
      <div
        style={{
          borderTop: `1px solid ${color.borderSubtle}`,
          marginTop: 4,
          paddingTop: 4,
        }}
      >
        <button
          type="button"
          disabled={!contextMenu.canReverse}
          title={
            contextMenu.canReverse ? undefined : t.graph.reverseEdgeForbidden
          }
          onClick={() => onReverse(contextMenu.targetEdgeIds)}
          style={contextMenu.canReverse ? ITEM : ITEM_DISABLED}
        >
          <ArrowLeftRight size={ICON_SIZE_SM} aria-hidden />
          {t.graph.reverseEdge}
        </button>
        <button
          type="button"
          disabled={!contextMenu.canReleaseHandles}
          title={t.graph.autoHandlesTitle}
          onClick={() => onReleaseHandles(contextMenu.targetEdgeIds)}
          style={contextMenu.canReleaseHandles ? ITEM : ITEM_DISABLED}
        >
          <Magnet size={ICON_SIZE_SM} aria-hidden />
          {t.graph.autoHandles}
        </button>
      </div>
    </div>
  );
}
