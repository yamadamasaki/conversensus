/**
 * 読むだけの画面 (#432 R3): 参加していない File を、リンクから読むだけで開く
 *
 * 計画: `deepse/plans/refine-432-read-only-view.md`
 *
 * いつもの画面 (`App` の本体) とは別の画面にする。いつもの画面は「手元の正典にある File」を前提に、同期・通知・
 * タブ・サイドバーを束ねている。ここにはそのどれも要らない — **書けない人には競合・未読・依頼の知らせを出さない**
 * (issue の「考慮すること」)。描くのは同じ `GraphEditor` で、`ReadOnlyProvider` の下に置くので書く操作は出ない。
 *
 * - op-log はメモリにだけある (`usePublicFile`)。開いた時に 1 度読み、更新はしない
 * - Sheet はヘッダのタブと、参照の graph node のダブルクリックで移る
 * - 選んだ要素の property は読むだけで出す
 */

import {
  appliedTemplateRefs,
  type BlobCid,
  type Did,
  type FileId,
  type GraphViewAddress,
  HEAD_CUT,
  METAGRAPH_SHEET_KIND,
  placeDerivedNodes,
  refreshDerivedNodes,
  resolveSheetRefs,
  resolveTemplates,
  type Sheet,
  type SheetId,
  sheetKindOf,
} from '@conversensus/shared';
import { Eye, X } from 'lucide-react';
import { useCallback, useMemo, useState } from 'react';
import { BOUNDARY_LABELS, ErrorBoundary } from './ErrorBoundary';
import { GraphEditor } from './GraphEditor';
import type { PropertyTarget } from './graph/editorControls';
import { usePublicFile, usePublicSheet } from './hooks/usePublicFile';
import { useMessages } from './i18n/messages';
import { BlobOriginProvider } from './images/blobOriginContext';
import { collectBlobOrigins, resolveBlobOrigin } from './images/blobOrigins';
import { PropertyEditor } from './PropertyEditor';
import { propertyRowsOf } from './property/propertyRows';
import { useShowReadOnlyProperties } from './property/readOnlyToggle';
import { ReadOnlyProvider } from './readOnlyContext';
import type { PublicFile, ReadPublicFileDeps } from './sync/readPublicFile';
import { color, font, fontWeight, radius, space } from './theme';
import { IconButton } from './ui/Button';

const MESSAGE = {
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  height: '100%',
  padding: space[6],
  color: color.textMuted,
  fontSize: font.body,
  textAlign: 'center',
} as const;

/** 書かないので、canvas の変化と記録は捨てる */
const ignore = () => {};

type Props = {
  /** リンクが指していた view */
  address: GraphViewAddress;
  /** リンクを渡した人。名簿を読む起点 */
  by: Did;
  onClose: () => void;
  /** 読む口。テストが差し替える */
  deps?: ReadPublicFileDeps;
};

export function ReadOnlyFileView({
  address: linked,
  by,
  onClose,
  deps,
}: Props) {
  const t = useMessages();
  const state = usePublicFile(linked.fileId, by, deps);
  const [address, setAddress] = useState(linked);
  const file = state.kind === 'file' ? state.file : null;
  const sheetState = usePublicSheet(file, address);
  const graphFile = state.kind === 'file' ? state.graphFile : null;

  const openSheet = useCallback(
    (sheetId: SheetId) =>
      setAddress({
        fileId: linked.fileId,
        sheetId,
        branchId: null,
        cut: HEAD_CUT,
      }),
    [linked.fileId],
  );

  const body = (() => {
    switch (state.kind) {
      case 'loading':
        return <div style={MESSAGE}>{t.readOnlyView.loading}</div>;
      case 'notFound':
        return <div style={MESSAGE}>{t.readOnlyView.notFound}</div>;
      case 'deleted':
        return <div style={MESSAGE}>{t.readOnlyView.deleted}</div>;
      case 'failed':
        return <div style={MESSAGE}>{t.readOnlyView.failed}</div>;
    }
    if (sheetState.kind === 'loading')
      return <div style={MESSAGE}>{t.pane.loading}</div>;
    if (sheetState.kind === 'missing')
      return <div style={MESSAGE}>{t.pane.missing}</div>;
    return (
      <ReadOnlyCanvas
        key={`${address.sheetId}:${address.branchId ?? ''}`}
        fileId={linked.fileId}
        fileName={state.graphFile.name}
        sheet={sheetState.sheet}
        fileSheets={state.graphFile.sheets}
        file={state.file}
        onOpenSheet={openSheet}
      />
    );
  })();

  return (
    <div
      data-testid="read-only-view"
      style={{
        display: 'flex',
        flexDirection: 'column',
        height: '100%',
        background: color.bg,
      }}
    >
      <header
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: space[2],
          padding: `${space[1]}px ${space[3]}px`,
          borderBottom: `1px solid ${color.border}`,
          background: color.bgSubtle,
        }}
      >
        <strong style={{ fontSize: font.heading }}>
          {graphFile?.name ?? ''}
        </strong>
        <span
          title={t.readOnlyView.note}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: space[1],
            padding: `0 ${space[2]}px`,
            borderRadius: radius.sm,
            border: `1px solid ${color.border}`,
            color: color.textMuted,
            fontSize: font.caption,
          }}
        >
          <Eye size={12} aria-hidden />
          {t.readOnlyView.badge}
        </span>
        <span style={{ flex: 1 }} />
        <IconButton icon={X} label={t.readOnlyView.close} onClick={onClose} />
      </header>
      {graphFile && (
        <nav
          aria-label={t.readOnlyView.sheets}
          className="cs-tabbar"
          style={{
            display: 'flex',
            overflowX: 'auto',
            borderBottom: `1px solid ${color.border}`,
            background: color.bgSubtle,
          }}
        >
          {graphFile.sheets.map((s) => (
            <button
              key={s.id}
              type="button"
              className="cs-tab"
              data-active={s.id === address.sheetId}
              aria-current={s.id === address.sheetId ? 'page' : undefined}
              onClick={() => openSheet(s.id)}
              style={{
                border: 'none',
                padding: `${space[1]}px ${space[3]}px`,
                fontSize: font.body,
                fontWeight:
                  s.id === address.sheetId
                    ? fontWeight.strong
                    : fontWeight.normal,
                whiteSpace: 'nowrap',
                cursor: 'pointer',
              }}
            >
              {s.name}
            </button>
          ))}
        </nav>
      )}
      {file && file.unreadable.length > 0 && (
        <div
          role="status"
          style={{
            padding: `${space[1]}px ${space[3]}px`,
            background: color.warningBg,
            color: color.warningText,
            fontSize: font.caption,
          }}
        >
          {t.readOnlyView.unreadable(file.unreadable.length)}
        </div>
      )}
      <div style={{ flex: 1, position: 'relative', minHeight: 0 }}>{body}</div>
    </div>
  );
}

type CanvasProps = {
  fileId: FileId;
  fileName: string;
  sheet: Sheet;
  fileSheets: readonly Sheet[];
  file: PublicFile;
  onOpenSheet: (sheetId: SheetId) => void;
};

/** 読んだ Sheet を描く。いつもの画面と同じ下ごしらえ (導出 node・参照の名前・template・画像の持ち主) をする */
function ReadOnlyCanvas({
  fileId,
  fileName,
  sheet: shown,
  fileSheets,
  file,
  onOpenSheet,
}: CanvasProps) {
  const t = useMessages();
  const showReadOnly = useShowReadOnlyProperties();
  const [selection, setSelection] = useState<PropertyTarget | undefined>();
  const [propertyClosed, setPropertyClosed] = useState(false);

  // metagraph は graph node を Sheet の一覧で導き直し、参照の graph node は名前を引き直す (App と同じ)
  const sheet = useMemo(
    () =>
      sheetKindOf(shown) === METAGRAPH_SHEET_KIND
        ? placeDerivedNodes(refreshDerivedNodes(shown, [...fileSheets]))
        : resolveSheetRefs(shown, [...fileSheets]),
    [shown, fileSheets],
  );
  const templates = useMemo(
    () => resolveTemplates(appliedTemplateRefs(sheet), file.trunk, fileId),
    [sheet, file.trunk, fileId],
  );
  const origins = useMemo(() => collectBlobOrigins(file.trunk), [file.trunk]);
  const founder = file.participation.founder ?? null;
  const originOf = useCallback(
    (cid: BlobCid) => resolveBlobOrigin(origins, cid, founder),
    [origins, founder],
  );
  const graphNodes = useMemo(
    () => ({
      onOpen: onOpenSheet,
      sheets: fileSheets.map((s) => ({ id: s.id, name: s.name })),
      renamable: false,
    }),
    [onOpenSheet, fileSheets],
  );
  const onSelectionChange = useCallback(
    (target: PropertyTarget | undefined) => {
      setSelection(target);
      setPropertyClosed(false);
    },
    [],
  );

  return (
    <ErrorBoundary label={BOUNDARY_LABELS.graph}>
      <ReadOnlyProvider value={true}>
        <BlobOriginProvider value={originOf}>
          <GraphEditor
            sheet={sheet}
            fileId={fileId}
            fileName={fileName}
            onSheetChange={ignore}
            syncRecord={ignore}
            templates={templates}
            graphNodes={graphNodes}
            onSelectionChange={onSelectionChange}
            // 読むだけである理由はヘッダの印が言う。canvas の上の「同期待ち」は出さない
            readOnlyNotice={null}
          />
        </BlobOriginProvider>
      </ReadOnlyProvider>
      {selection && !propertyClosed && (
        <PropertyEditor
          title={selection.title || t.app.unnamedElement}
          rows={propertyRowsOf(selection, showReadOnly)}
          addable={[]}
          onSet={ignore}
          onRemove={ignore}
          readOnly
          onClose={() => setPropertyClosed(true)}
        />
      )}
    </ErrorBoundary>
  );
}
