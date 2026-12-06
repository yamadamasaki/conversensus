import { afterEach, beforeEach, describe, expect, it, mock } from 'bun:test';
import type { ReactNode } from 'react';

// bun では mock.module() はホイストされないため, await import() の前に呼ぶ
// **本物を再エクスポートし、差分だけを替える** (#265)。替えなかった名前 (`MarkerType` など) が
// 欠けると、この部品が間接に読むモジュールの読み込みが壊れる。差し替えはプロセス全体に効くので、
// このファイルは他のテストと別のプロセスで走らせる (`*.mock-test.tsx`, `bun run test:mock`)
const realReactFlow = await import('@xyflow/react');
const mockFitView = mock((_options: unknown) => Promise.resolve(true));
mock.module('@xyflow/react', () => ({
  ...realReactFlow,
  // biome-ignore lint/suspicious/noExplicitAny: テスト用スタブ
  NodeResizer: (_props: any) => null,
  // NodeToolbar は React Flow の store を読む。中身 (focus のボタン, #440) だけを描く
  NodeToolbar: ({ children }: { children: ReactNode }) => <>{children}</>,
  useReactFlow: () => ({ getNode: () => undefined, fitView: mockFitView }),
}));

const mockDispatch = mock((_event: unknown) => {});

mock.module('./EventDispatchContext', () => ({
  useEventDispatch: () => ({
    dispatch: mockDispatch,
    setDragging: mock((_dragging: boolean) => {}),
  }),
}));

const mockOpenNodeTypeMenu = mock(
  (_screenPos: { x: number; y: number }, _containerId?: string) => {},
);

mock.module('./NodeCreationContext', () => ({
  useNodeCreation: () => ({ openNodeTypeMenu: mockOpenNodeTypeMenu }),
}));

const { render, fireEvent, cleanup, screen } = await import(
  '@testing-library/react'
);
const { ja } = await import('./i18n/ja');
const { FOCUS_PADDING } = await import('./graph/NodeBottomBar');
const { GroupNode } = await import('./GroupNode');
const { ReadOnlyProvider } = await import('./readOnlyContext');

const GROUP_ID = 'group-1';

// biome-ignore lint/suspicious/noExplicitAny: テスト用 NodeProps スタブ
const makeProps = (): any => ({
  id: GROUP_ID,
  data: { content: 'グループ' },
  type: 'groupNode',
  isConnectable: true,
  selected: false,
  dragging: false,
  positionAbsoluteX: 100,
  positionAbsoluteY: 100,
  zIndex: 0,
});

/** 本体エリア (タイトルバーの下の, ダブルクリックで子を作る領域) */
function bodyArea(container: HTMLElement): HTMLElement {
  const body = container.querySelector('div > div > div:last-child');
  if (!body) throw new Error('グループ本体が見つからない');
  return body as HTMLElement;
}

describe('GroupNode', () => {
  beforeEach(() => {
    mockDispatch.mockClear();
    mockOpenNodeTypeMenu.mockClear();
  });
  afterEach(cleanup);

  // 設計 D5: 生成経路を 1 本化する。以前はここで直接 markdown ノードを
  // dispatch していたため, グループ内では markdown しか作れなかった (ANA-110)
  it('本体のダブルクリックでノード種類メニューを開く (直接生成しない)', () => {
    const { container } = render(<GroupNode {...makeProps()} />);

    fireEvent.doubleClick(bodyArea(container), { clientX: 250, clientY: 180 });

    expect(mockOpenNodeTypeMenu).toHaveBeenCalledTimes(1);
    expect(mockOpenNodeTypeMenu.mock.calls[0]).toEqual([
      { x: 250, y: 180 },
      GROUP_ID,
    ]);
    // 種類が選ばれるまでは何も作らない
    expect(mockDispatch).not.toHaveBeenCalled();
  });

  it('タイトルバーのダブルクリックではメニューを開かない (内容の編集)', () => {
    const { container, getByDisplayValue } = render(
      <GroupNode {...makeProps()} />,
    );
    const title = container.querySelector('div > div > div');
    if (!title) throw new Error('タイトルバーが見つからない');

    fireEvent.doubleClick(title);

    expect(mockOpenNodeTypeMenu).not.toHaveBeenCalled();
    expect(getByDisplayValue('グループ')).toBeDefined();
  });

  it('ghost 表示ではダブルクリックしてもメニューを開かない', () => {
    const props = makeProps();
    props.data = { ...props.data, ghost: true };
    const { container } = render(<GroupNode {...props} />);

    fireEvent.doubleClick(bodyArea(container), { clientX: 250, clientY: 180 });

    expect(mockOpenNodeTypeMenu).not.toHaveBeenCalled();
  });

  describe('label (#326)', () => {
    const withLabel = (label?: string, extra: Record<string, unknown> = {}) => {
      const props = makeProps();
      props.data = { ...props.data, ...(label ? { label } : {}), ...extra };
      return props;
    };

    it('label を描き、押すと編集に入り、確定すると NODE_LABEL_CHANGED を出す', () => {
      const { container, getByDisplayValue } = render(
        <GroupNode {...withLabel('論点')} />,
      );
      const chip = container.querySelector('[data-node-label]');
      expect(chip?.textContent).toBe('論点');

      fireEvent.click(chip as Element);
      const input = getByDisplayValue('論点');
      fireEvent.change(input, { target: { value: '争点' } });
      fireEvent.keyDown(input, { key: 'Enter' });

      expect(mockDispatch).toHaveBeenCalledTimes(1);
      expect(mockDispatch.mock.calls[0]?.[0]).toMatchObject({
        type: 'NODE_LABEL_CHANGED',
        nodeId: GROUP_ID,
        from: '論点',
        to: '争点',
      });
    });

    it('template の種別の label は変更できない (button にしない)', () => {
      const { container } = render(
        <GroupNode
          {...withLabel('主張', {
            properties: { 'template.tpl.kind': 'claim' },
          })}
        />,
      );
      const chip = container.querySelector('[data-node-label]');
      expect(chip?.textContent).toBe('主張');
      expect(chip?.tagName).toBe('DIV');
    });

    it('label の無い group は、選択中だけ付ける口を出す。読み取り専用の画面では出さない', () => {
      const unselected = render(<GroupNode {...withLabel()} />);
      expect(
        unselected.container.querySelector('[data-node-label]'),
      ).toBeNull();
      cleanup();

      const selected = { ...withLabel(), selected: true };
      const editable = render(<GroupNode {...selected} />);
      expect(
        editable.container.querySelector('[data-node-label]')?.textContent,
      ).toBe('label');
      cleanup();

      const readOnly = render(
        <ReadOnlyProvider value={true}>
          <GroupNode {...selected} />
        </ReadOnlyProvider>,
      );
      expect(readOnly.container.querySelector('[data-node-label]')).toBeNull();
    });
  });

  describe('focus (#440)', () => {
    const focusButton = () => screen.queryByTitle(ja.graph.focusGroupTitle);

    it('選んだときだけ focus のボタンを出す。読み取り専用でも出す (見るだけの操作)', () => {
      const { rerender } = render(<GroupNode {...makeProps()} />);
      expect(focusButton()).toBeNull();
      rerender(
        <ReadOnlyProvider value={true}>
          <GroupNode {...makeProps()} selected />
        </ReadOnlyProvider>,
      );
      expect(focusButton()).not.toBeNull();
    });

    it('押すと、その group だけを余白付きで画面に収める。event は出さない (undo は要らない)', () => {
      mockFitView.mockClear();
      render(<GroupNode {...makeProps()} selected />);
      fireEvent.click(focusButton() as HTMLElement);
      expect(mockFitView).toHaveBeenCalledWith(
        expect.objectContaining({
          nodes: [{ id: GROUP_ID }],
          padding: FOCUS_PADDING,
        }),
      );
      expect(mockDispatch).not.toHaveBeenCalled();
    });
  });
});
