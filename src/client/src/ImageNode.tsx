import {
  type BlobCid,
  type Did,
  hasTemplateKind,
  type NodeId,
} from '@conversensus/shared';
import {
  Handle,
  type NodeProps,
  NodeResizer,
  Position,
  useReactFlow,
} from '@xyflow/react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useEventDispatch } from './EventDispatchContext';
import { makeEventBase } from './events/GraphEvent';
import { AuthorAvatars, NODE_AVATAR_CORNER } from './graph/AuthorAvatars';
import { DiffMark } from './graph/DiffMark';
import { NodeBottomBar, useNodeFit } from './graph/NodeBottomBar';
import { FloatingNodeLabel, NodeLabel } from './graph/NodeLabel';
import { imageFitSize } from './graph/nodeFit';
import { useInlineEdit } from './hooks/useInlineEdit';
import { useMessages } from './i18n/messages';
import { useBlobOrigin } from './images/blobOriginContext';
import {
  IMAGE_MIME_PREFIX,
  IMAGE_URL_PROPERTY_KEY,
  LEGACY_DATA_URL_KEY,
  migrateLegacyImageProperties,
  readImageBlobLocation,
  resolveImageUrl,
} from './images/imageBlob';
import {
  imageErrorMessage,
  useReportImageError,
} from './images/imageErrorContext';
import { replaceNodeImage } from './images/replaceNodeImage';
import { useReadOnly } from './readOnlyContext';
import { color, font, monospace, radius } from './theme';

type ImageNodeData = {
  content: string;
  diffType?: 'add' | 'update';
  properties?: Record<string, unknown>;
  ghost?: boolean;
};

export function ImageNode({ id, data, selected }: NodeProps) {
  const t = useMessages();
  const nodeData = data as unknown as ImageNodeData;
  const { getNode } = useReactFlow();
  const { dispatch } = useEventDispatch();
  // 他 actor が貼った画像は自分の repo に無いので、どの repo から引くかを知る必要が
  // ある (step2 Phase 2 S5)。分からなければ自分に落ちる
  const originOf = useBlobOrigin();

  // 新名を読む。projection / reducer が `canonicalProperties` で寄せているので、
  // ここに旧名 (`imageUrl`) が現れることはない (#137)
  const imageUrl =
    (nodeData.properties?.[IMAGE_URL_PROPERTY_KEY] as string) ?? '';
  // 旧データの読み取り互換。新規には書かない (設計 D1 / §7)
  const imageDataUrl =
    (nodeData.properties?.[LEGACY_DATA_URL_KEY] as string) ?? '';
  // 新形式の blob ref と旧形式の flat なキーの両方をここで吸収する
  const location = readImageBlobLocation(nodeData.properties);
  // effect の依存は原始値にする — properties のオブジェクトは再レンダリングごとに
  // 同一性が変わりうるので、そのまま依存に置くと解決が回り続ける
  const blobCid = location?.cid ?? '';
  const blobMimeType = location?.mimeType ?? '';
  // 由来も原始値で持つ。**依存に入れる** — 名簿を読み直して由来が分かった時点で
  // 引き直せないと、先に「無い」と決めた画像がそのまま出ないままになる
  const origin = blobCid ? originOf(blobCid as BlobCid) : undefined;
  const blobOriginDid = origin?.kind === 'repo' ? origin.did : '';
  // 由来がまだ決まらない (名簿を待っている, #333) 間は PDS へ取りに行かず、読み込み中のまま待つ
  const awaitingOrigin = origin?.kind === 'awaiting';
  const content = String(nodeData.content ?? '');
  const diffType = nodeData.diffType as 'add' | 'update' | undefined;
  /**
   * LPG の label (#326)。markdown の node と同じく、template の種別なら・読み取り専用の画面なら変えられない。
   * 見出し (本文) を押し下げないよう、常に枠の上に浮かせる
   */
  const label = String(data.label ?? '');
  const readOnly = useReadOnly();
  const labelLocked =
    hasTemplateKind(data.properties as Record<string, unknown> | undefined) ||
    readOnly;
  const ghost = nodeData.ghost === true;

  const preSizeRef = useRef({ width: 0, height: 0 });

  /**
   * fit (#440): 画像の元の大きさにする。枠のうち画像でない分 (キャプションの帯・罫) は、枠と画像の領域の
   * 差で測る。画像がまだ読めていない (元の大きさが 0) なら何もしない
   */
  const frameRef = useRef<HTMLDivElement>(null);
  const imageAreaRef = useRef<HTMLDivElement>(null);
  const imgRef = useRef<HTMLImageElement>(null);
  const fit = useNodeFit(
    id,
    useCallback(() => {
      const frame = frameRef.current;
      const area = imageAreaRef.current;
      const img = imgRef.current;
      if (!frame || !area || !img || img.naturalWidth === 0) return undefined;
      return imageFitSize(
        { width: img.naturalWidth, height: img.naturalHeight },
        {
          width: frame.offsetWidth - area.clientWidth,
          height: frame.offsetHeight - area.clientHeight,
        },
      );
    }, []),
  );

  const onResizeStart = useCallback(() => {
    const node = getNode(id);
    if (node) {
      preSizeRef.current = {
        width: Number(node.measured?.width ?? node.style?.width ?? 0),
        height: Number(node.measured?.height ?? node.style?.height ?? 0),
      };
    }
  }, [getNode, id]);

  const onResizeEnd = useCallback(
    (_event: unknown, params: { width: number; height: number }) => {
      const from = preSizeRef.current;
      if (from.width !== params.width || from.height !== params.height) {
        dispatch({
          ...makeEventBase('layout'),
          type: 'NODE_RESIZED',
          nodeId: id as NodeId,
          from,
          to: { width: params.width, height: params.height },
        });
      }
    },
    [dispatch, id],
  );

  // blob の実体の解決 (設計 D4 の 1〜3)。順序そのものは images/imageBlob.ts が持つ
  const [resolvedUrl, setResolvedUrl] = useState<string | null>(null);
  /**
   * 解決が**空で終わった**か (ANA-116 レビュー §9 N4)。
   *
   * 実体がローカルにも PDS にも無い参照は永久に解決しない。これを持たないと
   * 「画像を読み込み中...」を出し続け, **待てばそのうち出るという嘘**になる。
   * `<img>` が生まれないので `onError` (= `imgError`) も来ない —
   * **失敗を伝える経路がここにしか無い**。
   */
  const [resolveFailed, setResolveFailed] = useState(false);
  // このノードが作った Object URL。共有キャッシュ由来のものは他のノードも
  // 表示に使っているので、ここに入れない (revoke すると相手の画像が壊れる)
  const ownedUrlRef = useRef<string | null>(null);

  useEffect(() => {
    // **参照が変わったら、解決できるより先に前の画像を捨てる。**
    // 残したままだと、解決に失敗したときや画像が消えたときに前の画像が描かれ続ける —
    // 「読めない」ではなく「別のものが正しく見える」形の不具合になる
    // (`deepse/reports/review_2026-08-11_ana116-image.md` R2)
    if (ownedUrlRef.current) {
      URL.revokeObjectURL(ownedUrlRef.current);
      ownedUrlRef.current = null;
    }
    setResolvedUrl(null);
    setResolveFailed(false);

    if (!blobCid || !blobMimeType) return;
    let cancelled = false;

    resolveImageUrl({
      cid: blobCid,
      mimeType: blobMimeType,
      ...(blobOriginDid && { originDid: blobOriginDid as Did }),
      ...(awaitingOrigin && { awaitingOrigin }),
    })
      .then((resolved) => {
        // 何も作っていないので片付けるものも無い。由来が決まれば依存が変わってやり直す
        if (resolved && 'awaiting' in resolved) return;
        if (cancelled) {
          if (resolved && !resolved.fromCache)
            URL.revokeObjectURL(resolved.url);
          return;
        }
        // どこにも無ければ旧データ (imageDataUrl / imageUrl) へ落ちる。
        // それも無ければ表示できるものが無いので, 失敗として記録する (N4)
        if (!resolved) {
          setResolveFailed(true);
          return;
        }
        ownedUrlRef.current = resolved.fromCache ? null : resolved.url;
        setResolvedUrl(resolved.url);
      })
      .catch((err) => {
        if (cancelled) return;
        console.error('[ImageNode] blob resolve failed:', err);
        setResolveFailed(true);
      });

    return () => {
      cancelled = true;
    };
  }, [blobCid, blobMimeType, blobOriginDid, awaitingOrigin]);

  // アンマウント時に自前の Object URL を解放する
  useEffect(() => {
    return () => {
      if (ownedUrlRef.current) URL.revokeObjectURL(ownedUrlRef.current);
    };
  }, []);

  // 既存ノードへの画像 drop (ANA-117 S6)。落とされた画像でこのノードを差し替える。
  //
  // **canvas の `onDrop` (新規ノード作成) と二重に発火させない** — 落とし先が
  // ノードの上なら差し替えが利用者の意図なので、ここで伝播を止める。
  const reportImageError = useReportImageError();
  const properties = nodeData.properties;

  const replaceImage = useCallback(
    (source: Blob) =>
      replaceNodeImage(id as NodeId, properties, source, {
        dispatch,
        reportError: reportImageError,
      }),
    [dispatch, id, properties, reportImageError],
  );

  const handleDragOver = useCallback((e: React.DragEvent) => {
    if (!e.dataTransfer.types.includes('Files')) return;
    // preventDefault しないとブラウザが drop を受け付けない。stopPropagation は
    // canvas 側の dragover と競合させないため
    e.preventDefault();
    e.stopPropagation();
    e.dataTransfer.dropEffect = 'copy';
  }, []);

  const handleDrop = useCallback(
    (e: React.DragEvent) => {
      const file = Array.from(e.dataTransfer.files).find((f) =>
        f.type.startsWith(IMAGE_MIME_PREFIX),
      );
      if (!file) return; // 画像でなければ canvas 側に任せる (伝播を止めない)
      e.preventDefault();
      e.stopPropagation();
      void replaceImage(file);
    },
    [replaceImage],
  );

  // URL 入力
  const [editingUrl, setEditingUrl] = useState(false);
  const [urlInput, setUrlInput] = useState(imageUrl);
  const showUrlInput = editingUrl || (!imageUrl && !blobCid && !imageDataUrl);

  const commitUrl = useCallback(() => {
    const trimmed = urlInput.trim();
    setEditingUrl(false);
    if (trimmed === imageUrl) return;
    // **差分ではなく全体を載せる** — `NODE_PROPERTIES_CHANGED` の from/to は全体を
    // 載せる契約で、op に落ちる差分はその差から採る (#208)。`{ imageUrl }` だけを
    // 載せると、他のキーが「削除された」と読まれて画像 blob 参照まで消える。
    // **旧形式の base64 を持つノードはここで blob へ移す** — 全体を載せる以上、
    // 移さないと base64 が op に乗ってレコード上限に当たる (レビュー R3)
    void migrateLegacyImageProperties(properties)
      .then((migrated) => {
        dispatch({
          ...makeEventBase('content'),
          type: 'NODE_PROPERTIES_CHANGED',
          nodeId: id as NodeId,
          from: { ...migrated },
          to: { ...migrated, [IMAGE_URL_PROPERTY_KEY]: trimmed },
        });
      })
      .catch((err) => reportImageError(imageErrorMessage(err)));
  }, [urlInput, imageUrl, properties, dispatch, id, reportImageError]);

  // キャプション編集
  const caption = useInlineEdit(content, (value) => {
    if (value !== content) {
      dispatch({
        ...makeEventBase('content'),
        type: 'NODE_CONTENT_CHANGED',
        nodeId: id as NodeId,
        from: content,
        to: value,
      });
    }
  });

  useEffect(() => {
    setUrlInput(imageUrl);
  }, [imageUrl]);

  // 画像の読み込みエラー処理
  const [imgError, setImgError] = useState(false);
  // 解決順序 (設計 D4): blob (1〜3) → 旧 imageDataUrl (4) → imageUrl (5)
  const displayUrl = resolvedUrl || imageDataUrl || imageUrl;
  // biome-ignore lint/correctness/useExhaustiveDependencies: 表示 URL 変更時にエラー状態をリセット
  useEffect(() => {
    setImgError(false);
  }, [displayUrl]);

  if (ghost) {
    // ghost のハンドルは ghost エッジの端点として座標を提供するだけで、
    // ここから新しいエッジを引くことはできない (ANA-121)
    return (
      <>
        <Handle
          type="source"
          position={Position.Top}
          id="source-top"
          isConnectable={false}
        />
        <div
          style={{
            width: '100%',
            height: '100%',
            borderRadius: radius.md,
            border: `1px dashed ${color.borderStrong}`,
            background: color.bgSubtle,
            boxSizing: 'border-box',
            display: 'flex',
            flexDirection: 'column',
            overflow: 'hidden',
          }}
        >
          <div
            style={{
              padding: '3px 8px',
              borderBottom: `1px solid ${color.borderSubtle}`,
              background: color.bgSubtle,
              borderRadius: `${radius.md}px ${radius.md}px 0 0`,
              fontSize: font.caption,
              color: color.textMuted,
              minHeight: 20,
              display: 'flex',
              alignItems: 'center',
              gap: 6,
            }}
          >
            <span style={{ textDecoration: 'line-through' }}>
              {content || ''}
            </span>
          </div>
          <div
            style={{
              flex: 1,
              background: color.bgSubtle,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <span style={{ fontSize: font.caption, color: color.textMuted }}>
              {t.image.placeholder}
            </span>
          </div>
        </div>
        <Handle
          type="source"
          position={Position.Bottom}
          id="source-bottom"
          isConnectable={false}
        />
        <Handle
          type="source"
          position={Position.Left}
          id="source-left"
          isConnectable={false}
        />
        <Handle
          type="source"
          position={Position.Right}
          id="source-right"
          isConnectable={false}
        />
      </>
    );
  }

  return (
    <>
      <NodeResizer
        isVisible={selected}
        minWidth={120}
        minHeight={80}
        onResizeStart={onResizeStart}
        onResizeEnd={onResizeEnd}
      />
      {selected && (
        <NodeBottomBar
          id={id}
          onFit={!readOnly && displayUrl && !imgError ? fit : undefined}
        />
      )}
      <Handle type="source" position={Position.Top} id="source-top" />
      {/* 書いた人 (#354)。右下の角に重ねる */}
      <AuthorAvatars elementId={id} style={NODE_AVATAR_CORNER} />
      <FloatingNodeLabel>
        <NodeLabel
          nodeId={id}
          label={label}
          selected={selected}
          locked={labelLocked}
          properties={data.properties as Record<string, unknown> | undefined}
        />
      </FloatingNodeLabel>
      {diffType && <DiffMark diffType={diffType} />}
      {/* biome-ignore lint/a11y/noStaticElementInteractions: drop to replace the image (ANA-117) */}
      <div
        ref={frameRef}
        data-node-frame
        onDragOver={handleDragOver}
        onDrop={handleDrop}
        style={{
          width: '100%',
          height: '100%',
          borderRadius: radius.md,
          border: diffType
            ? diffType === 'add'
              ? `2px solid ${color.diffAdd}`
              : `2px solid ${color.diffUpdate}`
            : `1px solid ${color.border}`,
          background: diffType
            ? diffType === 'add'
              ? color.diffAddBg
              : color.diffUpdateBg
            : color.bg,
          boxSizing: 'border-box',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
        }}
      >
        {/* キャプションヘッダ */}
        {/* biome-ignore lint/a11y/noStaticElementInteractions: double-click to edit caption */}
        <div
          style={{
            padding: '3px 8px',
            borderBottom: `1px solid ${color.borderSubtle}`,
            background: color.bgSubtle,
            borderRadius: `${radius.md}px ${radius.md}px 0 0`,
            cursor: 'default',
            fontSize: font.caption,
            color: color.textMuted,
            minHeight: 20,
            display: 'flex',
            alignItems: 'center',
          }}
          onDoubleClick={
            !caption.editing
              ? (e) => {
                  e.stopPropagation();
                  caption.startEdit();
                }
              : undefined
          }
        >
          {caption.editing ? (
            <input
              // biome-ignore lint/a11y/noAutofocus: needed for immediate caption entry
              autoFocus
              className="nodrag nopan"
              value={caption.inputValue}
              onChange={(e) => caption.setInputValue(e.target.value)}
              onBlur={caption.confirm}
              onCompositionStart={() => caption.setComposing(true)}
              onCompositionEnd={() => caption.setComposing(false)}
              onKeyDown={(e) => {
                if (caption.composingRef.current) return;
                if (e.key === 'Enter') caption.confirm();
                if (e.key === 'Escape') caption.cancel();
              }}
              style={{
                fontSize: font.caption,
                padding: '1px 3px',
                border: `1px solid ${color.primary}`,
                borderRadius: radius.sm,
                outline: 'none',
                width: '100%',
                boxSizing: 'border-box',
                background: color.bg,
              }}
            />
          ) : (
            <span>{content || ''}</span>
          )}
        </div>
        {/* 画像エリア */}
        {/* biome-ignore lint/a11y/noStaticElementInteractions: double-click to edit URL */}
        <div
          ref={imageAreaRef}
          style={{
            flex: 1,
            // flex の子は既定で中身より縮まない。0 にしないと、背の高い画像が枠を押し広げる
            minHeight: 0,
            background: color.bgSubtle,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            position: 'relative',
          }}
          onDoubleClick={() => {
            setUrlInput(imageUrl);
            setEditingUrl(true);
          }}
        >
          {showUrlInput ? (
            <div style={{ padding: '4px', width: '100%' }}>
              <input
                // biome-ignore lint/a11y/noAutofocus: needed for immediate URL entry
                autoFocus={editingUrl}
                className="nodrag nopan"
                placeholder={t.image.urlPlaceholder}
                value={urlInput}
                onChange={(e) => setUrlInput(e.target.value)}
                onBlur={commitUrl}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') commitUrl();
                  if (e.key === 'Escape') {
                    setUrlInput(imageUrl);
                    setEditingUrl(false);
                  }
                }}
                style={{
                  fontSize: font.caption,
                  padding: '4px 6px',
                  borderRadius: radius.sm,
                  border: `1px solid ${color.primary}`,
                  outline: 'none',
                  width: '100%',
                  boxSizing: 'border-box',
                  fontFamily: monospace,
                }}
              />
            </div>
          ) : /* 解決が空で終わった参照もここに来る (N4)。`<img>` が生まれないので
                `onError` は来ず, 分けておかないと「読み込み中」で止まる */
          imgError && displayUrl === imageUrl && imageUrl ? (
            /* 利用者が URL で指した画像。cross-origin isolation (COEP, step3 Phase 2 D8) の下では、
               相手が CORS / CORP を返さないと読めない (Q4 で受け入れた)。取れる手を案内する */
            <span style={{ fontSize: font.caption, color: color.textMuted }}>
              {/* 利用者が URL で指した画像が読めなかったときの案内 (step3 Phase 2 Q4)。PWA は cross-origin
                  isolation (COEP) の下で動くので、CORS / CORP を返さない画像は読めない */}
              {t.image.blocked}
            </span>
          ) : imgError || (!displayUrl && resolveFailed) ? (
            <span style={{ fontSize: font.caption, color: color.textMuted }}>
              {t.image.failed}
            </span>
          ) : blobCid && !displayUrl ? (
            <span style={{ fontSize: font.caption, color: color.textMuted }}>
              {t.image.loading}
            </span>
          ) : displayUrl ? (
            <img
              ref={imgRef}
              src={displayUrl}
              // CORS を返す外部の画像は COEP の下でも読める (blob の object URL には影響しない)
              crossOrigin="anonymous"
              alt={content}
              onError={() => setImgError(true)}
              style={{
                // **枠の中に全体を収める** (#332)。枠の縦横比が画像と違うと、以前は幅に合わせて
                // 下が切れていた。余白は出るが、どの大きさに resize しても画像の全体が見える
                width: '100%',
                height: '100%',
                objectFit: 'contain',
                display: 'block',
              }}
              draggable={false}
            />
          ) : null}
        </div>
      </div>
      <Handle type="source" position={Position.Bottom} id="source-bottom" />
      <Handle type="source" position={Position.Left} id="source-left" />
      <Handle type="source" position={Position.Right} id="source-right" />
    </>
  );
}
