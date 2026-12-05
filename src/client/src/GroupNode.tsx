import { hasTemplateKind, type NodeId } from '@conversensus/shared';
import { type NodeProps, NodeResizer, useReactFlow } from '@xyflow/react';
import { useCallback, useRef } from 'react';
import { useEventDispatch } from './EventDispatchContext';
import { makeEventBase } from './events/GraphEvent';
import { DiffMark } from './graph/DiffMark';
import { NodeBottomBar, useGroupFocus } from './graph/NodeBottomBar';
import { FloatingNodeLabel, NodeLabel } from './graph/NodeLabel';
import { useInlineEdit } from './hooks/useInlineEdit';
import { useMessages } from './i18n/messages';
import { useNodeCreation } from './NodeCreationContext';
import { useReadOnly } from './readOnlyContext';
import { color, font, radius } from './theme';

export function GroupNode({ id, data, selected }: NodeProps) {
  const t = useMessages();
  const { getNode } = useReactFlow();
  const { dispatch } = useEventDispatch();
  const { openNodeTypeMenu } = useNodeCreation();
  const focus = useGroupFocus(id);

  // onResizeStart で現在のサイズを保存
  const preSizeRef = useRef({ width: 0, height: 0 });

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
          to: {
            width: params.width,
            height: params.height,
          },
        });
      }
    },
    [dispatch, id],
  );

  // 本体のダブルクリックは pane と同じ NodeTypeMenu を開く (設計 D5)。
  // このグループを生成先コンテナとして渡すので, 選ばれたノードは子として作られる
  const onBodyDoubleClick = useCallback(
    (e: React.MouseEvent) => {
      e.stopPropagation();
      openNodeTypeMenu({ x: e.clientX, y: e.clientY }, id as NodeId);
    },
    [id, openNodeTypeMenu],
  );
  const content = String(data.content ?? '');
  const diffType = data.diffType as 'add' | 'update' | undefined;
  /**
   * LPG の label (#326)。markdown の node と同じく、template の種別なら・読み取り専用の画面なら変えられない。
   * 見出し (本文) を押し下げないよう、常に枠の上に浮かせる
   */
  const label = String(data.label ?? '');
  const readOnly = useReadOnly();
  const labelLocked =
    hasTemplateKind(data.properties as Record<string, unknown> | undefined) ||
    readOnly;
  const ghost = data.ghost === true;

  const {
    editing,
    inputValue,
    setInputValue,
    composingRef,
    setComposing,
    startEdit,
    confirm,
    cancel,
  } = useInlineEdit(content, (value) => {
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

  if (ghost) {
    return (
      <div
        style={{
          width: '100%',
          height: '100%',
          borderRadius: radius.md,
          border: `2px dashed ${color.borderStrong}`,
          background: color.bgSubtle,
          boxSizing: 'border-box',
          display: 'flex',
          flexDirection: 'column',
        }}
      >
        <div
          style={{
            padding: '4px 10px',
            borderBottom: `1px solid ${color.border}`,
            background: color.bgSubtle,
            borderRadius: `${radius.md}px ${radius.md}px 0 0`,
            fontSize: font.body,
            fontWeight: 600,
            color: color.textMuted,
            minHeight: 26,
            display: 'flex',
            alignItems: 'center',
            gap: 6,
          }}
        >
          <span style={{ textDecoration: 'line-through' }}>
            {content || t.graph.groupDefault}
          </span>
        </div>
        <div style={{ flex: 1 }} />
      </div>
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
      {/* focus は見るだけの操作なので読み取り専用でも出す */}
      {selected && !editing && <NodeBottomBar id={id} onFocus={focus} />}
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
      <div
        data-node-frame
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
            : color.bgSubtle,
          boxSizing: 'border-box',
          display: 'flex',
          flexDirection: 'column',
        }}
      >
        {/* biome-ignore lint/a11y/noStaticElementInteractions: タイトルバーはダブルクリックで編集を開始する */}
        <div
          style={{
            padding: '4px 10px',
            borderBottom: `1px solid ${color.border}`,
            borderRadius: `${radius.md}px ${radius.md}px 0 0`,
            cursor: 'default',
            fontSize: font.body,
            fontWeight: 600,
            color: color.text,
            minHeight: 26,
            display: 'flex',
            alignItems: 'center',
          }}
          onDoubleClick={
            !editing
              ? (e) => {
                  e.stopPropagation();
                  startEdit();
                }
              : undefined
          }
        >
          {editing ? (
            <input
              // biome-ignore lint/a11y/noAutofocus: グループ名編集開始時に即座に入力できるよう autoFocus が必要
              autoFocus
              className="nodrag nopan"
              value={inputValue}
              onChange={(e) => setInputValue(e.target.value)}
              onBlur={confirm}
              onCompositionStart={() => setComposing(true)}
              onCompositionEnd={() => setComposing(false)}
              onKeyDown={(e) => {
                if (composingRef.current) return;
                if (e.key === 'Enter') confirm();
                if (e.key === 'Escape') cancel();
              }}
              style={{
                fontSize: font.body,
                fontWeight: 600,
                padding: '0 2px',
                border: `1px solid ${color.primary}`,
                borderRadius: radius.sm,
                outline: 'none',
                width: '100%',
                background: 'transparent',
                color: color.text,
              }}
            />
          ) : (
            <span>{content || t.graph.groupDefault}</span>
          )}
        </div>
        {/* biome-ignore lint/a11y/noStaticElementInteractions: 本体エリアはダブルクリックで子ノードを追加する */}
        <div style={{ flex: 1 }} onDoubleClick={onBodyDoubleClick} />
      </div>
    </>
  );
}
