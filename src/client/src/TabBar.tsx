import { ChevronDown, X } from 'lucide-react';
import { FLOATING_UI_Z_INDEX } from './SettingsPopup';
import { color, font, fontWeight, radius, shadow } from './theme';
import { ICON_SIZE_SM, IconButton } from './ui/Button';
/**
 * タブ帯 (step3 Phase 3 S3-3)。ボディの上に、開いているグラフのアドレスを並べる。
 *
 * 中身を持たない — タブはアドレスだけを持ち、押すと App が画面をそのアドレスへ持っていく。
 * 名前は呼び出し側が引く (`labelOf`)。id で持ち、見せる直前に名前を引く (`display/labelCache`
 * と同じ考え方)。
 */

import {
  type RefObject,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { useMessages } from './i18n/messages';
import type { Tab, TabId } from './tabs/tabs';

export const TAB_BAR_HEIGHT = 32;
/**
 * タブは並ぶ数に応じて縮む (#277)。この幅までは縮めて全部を見せ、それでも溢れたら横へ送る。
 * 名前が省略されたら全体は tooltip で読む。溢れたら右端に一覧の口を出し、全名を縦に並べて選ばせる (#371)
 */
const TAB_MAX_WIDTH = 200;
const TAB_MIN_WIDTH = 140;

type Props = {
  tabs: readonly Tab[];
  activeId: TabId | null;
  labelOf: (tab: Tab) => string;
  onActivate: (id: TabId) => void;
  onClose: (id: TabId) => void;
  /**
   * 前に出ていない File に、判断の要る通知 (競合・届いた fork) があるか (#260)。あれば印を付ける。
   * 中身はそのタブを前に出したときに右下に出る
   */
  hasNotice?: (tab: Tab) => boolean;
};

const NOTICE_DOT_SIZE = 8;

export function TabBar({
  tabs,
  activeId,
  labelOf,
  onActivate,
  onClose,
  hasNotice,
}: Props) {
  const t = useMessages();
  const activeRef = useRef<HTMLDivElement>(null);
  // アクティブなタブが帯の外に送られていたら見える所まで寄せる (溢れたとき)
  // biome-ignore lint/correctness/useExhaustiveDependencies: activeId が変わったときだけ寄せる
  useEffect(() => {
    activeRef.current?.scrollIntoView?.({
      block: 'nearest',
      inline: 'nearest',
    });
  }, [activeId]);

  const barRef = useRef<HTMLDivElement>(null);
  const overflowing = useOverflowing(barRef, tabs.length);

  if (tabs.length === 0) return null;
  return (
    <div
      ref={barRef}
      style={{
        display: 'flex',
        height: TAB_BAR_HEIGHT,
        flexShrink: 0,
        borderBottom: `1px solid ${color.border}`,
        background: color.bgSubtle,
      }}
    >
      <div
        role="tablist"
        aria-label={t.tabs.bar}
        className="cs-tabbar"
        // マウスのホイールは縦にしか回らない。溢れた帯を横へ送れるよう、縦の回転を横に読み替える
        onWheel={(e) => {
          if (e.deltaX !== 0 || e.deltaY === 0) return;
          e.currentTarget.scrollLeft += e.deltaY;
        }}
        style={{
          display: 'flex',
          flex: 1,
          minWidth: 0,
          overflowX: 'auto',
        }}
      >
        {tabs.map((tab) => {
          const active = tab.id === activeId;
          const label = labelOf(tab);
          return (
            <div
              key={tab.id}
              ref={active ? activeRef : undefined}
              className="cs-tab"
              data-active={active}
              style={{
                display: 'flex',
                alignItems: 'center',
                flex: `0 1 ${TAB_MAX_WIDTH}px`,
                minWidth: TAB_MIN_WIDTH,
                borderRight: `1px solid ${color.border}`,
              }}
            >
              <button
                type="button"
                role="tab"
                aria-selected={active}
                title={label}
                onClick={() => onActivate(tab.id)}
                style={{
                  flex: 1,
                  minWidth: 0,
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                  fontSize: font.body,
                  padding: '0 8px',
                  height: '100%',
                  background: 'none',
                  border: 'none',
                  cursor: 'pointer',
                  color: 'inherit',
                  fontWeight: active ? fontWeight.strong : fontWeight.normal,
                }}
              >
                {label}
              </button>
              {hasNotice?.(tab) && (
                <span
                  role="img"
                  // 通知の印の名前。タブの名前 (button の中身) には入れない — タブの名前で引く検査を変えない
                  aria-label={t.tabs.unconfirmedConflict}
                  title={t.tabs.unconfirmedConflict}
                  style={{
                    flexShrink: 0,
                    width: NOTICE_DOT_SIZE,
                    height: NOTICE_DOT_SIZE,
                    borderRadius: '50%',
                    background: color.conflict,
                    marginRight: 2,
                  }}
                />
              )}
              <button
                type="button"
                aria-label={t.tabs.close(label)}
                onClick={() => onClose(tab.id)}
                className="cs-btn cs-btn--icon cs-btn--sm"
              >
                <X size={ICON_SIZE_SM} aria-hidden />
              </button>
            </div>
          );
        })}
      </div>
      {overflowing && (
        <TabList
          tabs={tabs}
          activeId={activeId}
          labelOf={labelOf}
          onActivate={onActivate}
        />
      )}
    </div>
  );
}

/**
 * 下限まで縮めても帯に入りきらないか。**枚数と帯の幅だけで決める** — 並びの実際のはみ出しで決めると、
 * 一覧の口を出した分だけ狭くなり、出す・消すが行き来しうる
 */
function useOverflowing(
  barRef: RefObject<HTMLDivElement | null>,
  count: number,
): boolean {
  const [overflowing, setOverflowing] = useState(false);
  useLayoutEffect(() => {
    const bar = barRef.current;
    if (!bar) return;
    const measure = () =>
      setOverflowing(count * TAB_MIN_WIDTH > bar.clientWidth);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(bar);
    return () => observer.disconnect();
  }, [barRef, count]);
  return overflowing;
}

/** 開いているタブの一覧。全名を縦に並べ、選ぶとそのタブへ移る (#371) */
function TabList({
  tabs,
  activeId,
  labelOf,
  onActivate,
}: Pick<Props, 'tabs' | 'activeId' | 'labelOf' | 'onActivate'>) {
  const t = useMessages();
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  // 外を押すか Escape で閉じる
  useEffect(() => {
    if (!open) return;
    const onMouseDown = (e: MouseEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onMouseDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onMouseDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  return (
    <div
      ref={rootRef}
      style={{
        position: 'relative',
        flexShrink: 0,
        display: 'flex',
        alignItems: 'center',
        borderLeft: `1px solid ${color.border}`,
      }}
    >
      <IconButton
        icon={ChevronDown}
        label={t.tabs.list}
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
      />
      {open && (
        <div
          role="menu"
          aria-label={t.tabs.list}
          style={{
            position: 'absolute',
            top: '100%',
            right: 0,
            zIndex: FLOATING_UI_Z_INDEX,
            width: 'max-content',
            maxHeight: '60vh',
            maxWidth: '60vw',
            overflowY: 'auto',
            padding: 4,
            background: color.bg,
            border: `1px solid ${color.border}`,
            borderRadius: radius.md,
            boxShadow: shadow.pop,
          }}
        >
          {tabs.map((tab) => {
            const active = tab.id === activeId;
            return (
              <button
                key={tab.id}
                type="button"
                role="menuitemradio"
                aria-checked={active}
                onClick={() => {
                  onActivate(tab.id);
                  setOpen(false);
                }}
                style={{
                  display: 'block',
                  width: '100%',
                  padding: '6px 10px',
                  textAlign: 'left',
                  border: 'none',
                  borderRadius: radius.sm,
                  background: active ? color.selectionBg : 'none',
                  color: 'inherit',
                  fontSize: font.body,
                  fontWeight: active ? fontWeight.strong : fontWeight.normal,
                  cursor: 'pointer',
                }}
              >
                {labelOf(tab)}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
