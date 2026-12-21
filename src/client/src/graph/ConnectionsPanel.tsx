/**
 * つながりのダイアログ (#441 案 2)。選んだ node と edge でつながる node を、段ごとに字下げして一覧する。
 *
 * - 行は `→ label → 相手` (出る edge) か `← label ← 相手` (入る edge)。相手は label (種別の名前など) と本文の先頭
 * - 段数 (1〜3) はダイアログの中で選ぶ
 * - 行を押すと、その node を選んで画面の中央に寄せる。**ダイアログは開いたまま** — 次々にたどれるように
 *
 * 検索 (`SearchPanel`) と同じく**覆いを敷かずに浮かべる**。寄せた先が覆いで隠れないためである。
 * 置き場所は**「つながり」を押した所の近く** (`panelPlacement`、利用者の指摘: 隅だと視点の移動が負担)。
 * 行を押して画面が寄っても、パネルは動かさない — 目で追う先は押した所のままにする
 * 近傍の計算は shared の `neighborhood` (agent の `read_node` と同じ)。
 */

import { type NodeId, neighborhood, type Sheet } from '@conversensus/shared';
import { X } from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { IMAGE_NODE_TYPE } from '../graphTransform';
import { useMessages } from '../i18n/messages';
import { color, font, radius, shadow } from '../theme';
import { ICON_SIZE_SM } from '../ui/Button';
import { connectionRows, summaryOf } from './connectionRows';
import { type Point, panelPlacement } from './panelPlacement';

/** 重なり順。検索 (800) と同じ層 (並んで開くことは少なく、開けば後から開いた方が上に来る) */
export const CONNECTIONS_Z_INDEX = 800;

/** 選べる段数 */
export const CONNECTION_DEPTHS = [1, 2, 3] as const;
export type ConnectionDepth = (typeof CONNECTION_DEPTHS)[number];

const PANEL_WIDTH = 420;
const LIST_MAX_HEIGHT = '50vh';
/** 1 段の字下げ (px) */
const INDENT_PX = 16;

type Props = {
  sheet: Sheet;
  nodeId: NodeId;
  /** 「つながり」を押した所 (画面座標)。その近くに出す */
  at: Point;
  /** 行の node を選んで中央に寄せる */
  onReveal: (nodeId: NodeId) => void;
  onClose: () => void;
};

export function ConnectionsPanel({
  sheet,
  nodeId,
  at,
  onReveal,
  onClose,
}: Props) {
  const t = useMessages();
  const [depth, setDepth] = useState<ConnectionDepth>(1);
  const ref = useRef<HTMLElement>(null);
  // 測る前は押した点の右下に置き、描いた大きさを測って画面の内側に収める (段数で高さが変わるので測り直す)
  const [place, setPlace] = useState<Point>(at);
  // biome-ignore lint/correctness/useExhaustiveDependencies: 段数が変われば高さが変わる
  useLayoutEffect(() => {
    const rect = ref.current?.getBoundingClientRect();
    if (!rect) return;
    setPlace(
      panelPlacement(
        at,
        { width: rect.width, height: rect.height },
        { width: window.innerWidth, height: window.innerHeight },
      ),
    );
  }, [at, depth]);
  // 開いたらパネルにフォーカスを移す。でないと Esc がパネルの中を一度押すまで効かない
  useEffect(() => {
    ref.current?.focus();
  }, []);
  /** 本文の無い相手の見せ方。画像の node は画像だと分かるようにする (#452) */
  const noContentText = (isImage: boolean) =>
    isImage ? t.graph.connectionsImage : t.graph.connectionsEmptyContent;
  const root = sheet.nodes.find((n) => n.id === nodeId);
  const rows = connectionRows(neighborhood(sheet, nodeId, depth));
  const rootSummary = root ? summaryOf(root.content) : '';

  return (
    <section
      ref={ref}
      tabIndex={-1}
      aria-label={t.graph.connectionsRegion}
      // canvas の上に浮かぶので、キー操作 (Delete など) を canvas へ流さない
      onKeyDown={(e) => {
        if (e.key === 'Escape') onClose();
        e.stopPropagation();
      }}
      style={{
        position: 'fixed',
        // フォーカスはキーを受けるためだけに持つので、枠は描かない
        outline: 'none',
        top: place.y,
        left: place.x,
        width: PANEL_WIDTH,
        maxWidth: 'calc(100% - 24px)',
        background: color.bg,
        border: `1px solid ${color.border}`,
        borderRadius: radius.md,
        boxShadow: shadow.dialog,
        zIndex: CONNECTIONS_Z_INDEX,
        fontSize: font.body,
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 8,
          padding: 12,
          borderBottom: `1px solid ${color.borderSubtle}`,
        }}
      >
        <strong
          style={{
            flex: 1,
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
          }}
        >
          {root?.label ? `[${root.label}] ` : ''}
          {rootSummary || noContentText(root?.nodeType === IMAGE_NODE_TYPE)}
        </strong>
        <label style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
          {t.graph.connectionsDepth}
          <select
            value={depth}
            onChange={(e) =>
              setDepth(Number(e.target.value) as ConnectionDepth)
            }
          >
            {CONNECTION_DEPTHS.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>
        </label>
        <button
          type="button"
          onClick={onClose}
          aria-label={t.graph.connectionsClose}
          className="cs-btn cs-btn--icon cs-btn--sm"
        >
          <X size={ICON_SIZE_SM} aria-hidden />
        </button>
      </div>
      <div style={{ maxHeight: LIST_MAX_HEIGHT, overflowY: 'auto' }}>
        {rows.length === 0 ? (
          <p style={{ margin: 0, padding: 12, color: color.textMuted }}>
            {t.graph.connectionsNone}
          </p>
        ) : (
          <ul style={{ margin: 0, padding: 0, listStyle: 'none' }}>
            {rows.map((row) => {
              const arrow = row.direction === 'out' ? '→' : '←';
              return (
                <li key={row.key}>
                  <button
                    type="button"
                    onClick={() => onReveal(row.nodeId)}
                    style={{
                      display: 'block',
                      width: '100%',
                      textAlign: 'left',
                      padding: '6px 12px',
                      paddingLeft: 12 + (row.level - 1) * INDENT_PX,
                      border: 'none',
                      borderBottom: `1px solid ${color.borderSubtle}`,
                      background: 'none',
                      cursor: 'pointer',
                      fontSize: font.body,
                      lineHeight: 1.6,
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    <span style={{ color: color.textMuted }}>
                      {arrow}
                      {row.edgeLabel ? ` ${row.edgeLabel} ${arrow}` : ''}{' '}
                    </span>
                    {row.nodeLabel && (
                      <span style={{ color: color.textMuted }}>
                        [{row.nodeLabel}]{' '}
                      </span>
                    )}
                    {row.summary || noContentText(row.isImage)}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </section>
  );
}
