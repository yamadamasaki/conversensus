import { afterEach, beforeEach, describe, expect, it, mock } from 'bun:test';
import type { ReactNode } from 'react';

// bun では mock.module() はホイストされないため, await import() の前に呼ぶことで
// EditableLabelEdge が @xyflow/react を読み込む前にモックを登録できる
const mockSetEdges = mock((_updater: unknown) => {});
/** 端の node (`useInternalNode`)。既定は未測定。group の中の重なり順のテストで差し替える */
// biome-ignore lint/suspicious/noExplicitAny: テスト用 InternalNode スタブ
const mockInternalNode = mock((_id: string): any => undefined);

// **本物を再エクスポートし、差分だけを替える** (#265)。替えなかった名前 (`MarkerType` など) が
// 欠けると、この部品が間接に読むモジュールの読み込みが壊れる。差し替えはプロセス全体に効くので、
// このファイルは他のテストと別のプロセスで走らせる (`*.mock-test.tsx`, `bun run test:mock`)
const realReactFlow = await import('@xyflow/react');
mock.module('@xyflow/react', () => ({
  ...realReactFlow,
  BaseEdge: () => null,
  // EdgeLabelRenderer はポータルで描画するため, テスト用に children を直接レンダリング
  EdgeLabelRenderer: ({ children }: { children: ReactNode }) => <>{children}</>,
  getBezierPath: () => ['M0,0 L100,100', 50, 50],
  getSmoothStepPath: () => ['M0,0 L100,100', 50, 50],
  getStraightPath: () => ['M0,0 L100,100', 50, 50],
  useReactFlow: () => ({ setEdges: mockSetEdges }),
  useInternalNode: (id: string) => mockInternalNode(id),
}));

const mockDispatch = mock((_event: unknown) => {});
const mockSetDragging = mock((_dragging: boolean) => {});

mock.module('./EventDispatchContext', () => ({
  useEventDispatch: () => ({
    dispatch: mockDispatch,
    setDragging: mockSetDragging,
  }),
}));

const { render, screen, fireEvent, cleanup } = await import(
  '@testing-library/react'
);
const { EditableLabelEdge } = await import('./EditableLabelEdge');
const { selfLoopPath } = await import('./graph/selfLoop');
const { EdgeViolationProvider, KindLabelProvider } = await import(
  './graph/kindLabelContext'
);

// EdgeProps の最小スタブ
// biome-ignore lint/suspicious/noExplicitAny: テスト用 EdgeProps スタブ
type TestEdgeProps = any;
const makeProps = (label?: string): TestEdgeProps => ({
  id: 'edge-1',
  source: 'node-a',
  target: 'node-b',
  label,
  sourceX: 0,
  sourceY: 0,
  targetX: 100,
  targetY: 100,
  sourcePosition: 'bottom',
  targetPosition: 'top',
  markerEnd: undefined,
  style: undefined,
});

describe('EditableLabelEdge', () => {
  beforeEach(() => {
    mockSetEdges.mockClear();
    mockDispatch.mockClear();
    mockSetDragging.mockClear();
    mockInternalNode.mockImplementation(() => undefined);
  });

  afterEach(() => {
    cleanup();
  });

  it('ラベルを表示する', () => {
    render(<EditableLabelEdge {...makeProps('テストラベル')} />);
    expect(screen.getByText('テストラベル')).toBeDefined();
  });

  it('ラベルが空/未定義の場合は span を表示しない', () => {
    render(<EditableLabelEdge {...makeProps()} />);
    expect(screen.queryByRole('textbox')).toBeNull();
    // ラベルテキストが存在しないことを確認 (button 自体は描画される)
    expect(screen.getByRole('button').textContent).toBe('');
  });

  it('ラベルをダブルクリックで編集モードに切り替わる', () => {
    render(<EditableLabelEdge {...makeProps('テストラベル')} />);
    fireEvent.dblClick(screen.getByText('テストラベル'));
    const input = screen.getByRole('textbox') as HTMLInputElement;
    expect(input).toBeDefined();
    expect(input.value).toBe('テストラベル');
  });

  it('ラベルなしでもボタンのダブルクリックで編集モードに切り替わる', () => {
    render(<EditableLabelEdge {...makeProps()} />);
    fireEvent.dblClick(screen.getByRole('button'));
    const input = screen.getByRole('textbox') as HTMLInputElement;
    expect(input).toBeDefined();
    expect(input.value).toBe('');
  });

  it('編集中の入力は中央寄せで、label のときより上に重なる (#478)', () => {
    render(<EditableLabelEdge {...makeProps('テストラベル')} />);
    const holder = screen.getByRole('button');
    const before = Number(holder.style.zIndex);
    fireEvent.dblClick(screen.getByText('テストラベル'));
    expect(screen.getByRole('textbox').style.textAlign).toBe('center');
    expect(Number(holder.style.zIndex)).toBeGreaterThan(before);
  });

  describe('template の種類を持つ edge (Phase 5)', () => {
    const KIND = 'jp.co.metabolics.toulmin.kind';
    const fromTemplate = (): TestEdgeProps => ({
      ...makeProps('支える'),
      data: { properties: { [KIND]: 'supports' } },
    });

    it('ラベルは出すが、ダブルクリックしても編集に入らない', () => {
      // 種類は両端の node から決まるものなので、人が名前を付けるものではない
      // (仕様 OnMutation: label は変更できない)
      render(<EditableLabelEdge {...fromTemplate()} />);

      fireEvent.dblClick(screen.getByText('支える'));

      expect(screen.queryByRole('textbox')).toBeNull();
    });

    it('label は context の訳で出す (#356)。種類を持つことと元の label を渡す', () => {
      const seen: unknown[] = [];
      render(
        <KindLabelProvider
          value={(element, properties, label) => {
            seen.push([element, properties, label]);
            return 'supports';
          }}
        >
          <EditableLabelEdge {...fromTemplate()} />
        </KindLabelProvider>,
      );

      expect(screen.getByText('supports')).toBeDefined();
      expect(screen.queryByText('支える')).toBeNull();
      expect(seen[0]).toEqual(['edge', { [KIND]: 'supports' }, '支える']);
    });

    it('エッジの線をダブルクリックしても編集に入らない', () => {
      // 入口が 2 つある (ラベルと線) ので、片方だけ塞いでも意味が無い
      const { container } = render(<EditableLabelEdge {...fromTemplate()} />);
      const path = container.querySelector('path[stroke="transparent"]');
      if (!path) throw new Error('当たり判定の path が無い');

      fireEvent.dblClick(path);

      expect(screen.queryByRole('textbox')).toBeNull();
    });

    it('種類を持たない edge は今までどおり編集できる', () => {
      // toulmin でない node が絡む edge は自由である (仕様)
      render(<EditableLabelEdge {...makeProps('つながり')} />);

      fireEvent.dblClick(screen.getByText('つながり'));

      expect(screen.getByRole('textbox')).toBeDefined();
    });
  });

  it('Enter で確定し EDGE_RELABELED を dispatch する', () => {
    render(<EditableLabelEdge {...makeProps('テストラベル')} />);
    fireEvent.dblClick(screen.getByText('テストラベル'));
    const input = screen.getByRole('textbox') as HTMLInputElement;
    fireEvent.change(input, { target: { value: '新しいラベル' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(mockDispatch).toHaveBeenCalledTimes(1);
    expect((mockDispatch.mock.calls[0][0] as { type: string }).type).toBe(
      'EDGE_RELABELED',
    );
    expect(screen.queryByRole('textbox')).toBeNull();
  });

  it('画面の言語の訳 (label:ja) があれば、label と一緒に書き換える', () => {
    render(
      <EditableLabelEdge
        {...makeProps('支える')}
        data={{ properties: { 'label:ja': '支える' } }}
      />,
    );
    fireEvent.dblClick(screen.getByText('支える'));
    const input = screen.getByRole('textbox') as HTMLInputElement;
    fireEvent.change(input, { target: { value: '裏付ける' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(mockDispatch.mock.calls[0]?.[0]).toMatchObject({
      type: 'EDGE_RELABELED',
      to: '裏付ける',
      translation: { name: 'label:ja', from: '支える', to: '裏付ける' },
    });
  });

  describe('種類の規則を外れた edge (template-update D5)', () => {
    it('外れていれば線に印を付け、hover で理由を出す。label の枠にも同じ理由', () => {
      const { container } = render(
        // React Flow と同じく svg の中に描く (svg の外の <title> は React が document の head へ移す)
        <svg>
          <title>edge</title>
          <EdgeViolationProvider
            value={(edgeId) => (edgeId === 'edge-1' ? 'ends' : undefined)}
          >
            <EditableLabelEdge {...makeProps('支える')} />
          </EdgeViolationProvider>
        </svg>,
      );
      const marked = container.querySelector('[data-edge-violation]');
      expect(marked?.getAttribute('data-edge-violation')).toBe('ends');
      const reason =
        'この edge の種類は、今の template ではこの両端の組に使えません';
      expect(marked?.querySelector('title')?.textContent).toBe(reason);
      expect(screen.getByText('支える').getAttribute('title')).toBe(reason);
    });

    it('外れていなければ印も理由も無い', () => {
      const { container } = render(
        <EditableLabelEdge {...makeProps('支える')} />,
      );
      expect(container.querySelector('[data-edge-violation]')).toBeNull();
      expect(container.querySelector('title')).toBeNull();
      expect(screen.getByText('支える').getAttribute('title')).toBeNull();
    });
  });

  it('Escape でキャンセルし dispatch を呼ばない', () => {
    render(<EditableLabelEdge {...makeProps('テストラベル')} />);
    fireEvent.dblClick(screen.getByText('テストラベル'));
    const input = screen.getByRole('textbox') as HTMLInputElement;
    fireEvent.change(input, { target: { value: '変更しない' } });
    fireEvent.keyDown(input, { key: 'Escape' });
    expect(mockDispatch).not.toHaveBeenCalled();
    expect(screen.queryByRole('textbox')).toBeNull();
  });

  it('onBlur で確定し EDGE_RELABELED を dispatch する', () => {
    render(<EditableLabelEdge {...makeProps('テストラベル')} />);
    fireEvent.dblClick(screen.getByText('テストラベル'));
    const input = screen.getByRole('textbox') as HTMLInputElement;
    fireEvent.change(input, { target: { value: '変更内容' } });
    fireEvent.blur(input);
    expect(mockDispatch).toHaveBeenCalledTimes(1);
    expect((mockDispatch.mock.calls[0][0] as { type: string }).type).toBe(
      'EDGE_RELABELED',
    );
    expect(screen.queryByRole('textbox')).toBeNull();
  });

  it('IME 変換中 (compositionStart 後) は Enter で確定しない', () => {
    render(<EditableLabelEdge {...makeProps('テストラベル')} />);
    fireEvent.dblClick(screen.getByText('テストラベル'));
    const input = screen.getByRole('textbox') as HTMLInputElement;
    fireEvent.compositionStart(input);
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(mockDispatch).not.toHaveBeenCalled();
    expect(screen.getByRole('textbox')).toBeDefined(); // まだ編集中
  });

  it('compositionEnd 後は Enter で確定できる', () => {
    render(<EditableLabelEdge {...makeProps('テストラベル')} />);
    fireEvent.dblClick(screen.getByText('テストラベル'));
    const input = screen.getByRole('textbox') as HTMLInputElement;
    fireEvent.compositionStart(input);
    fireEvent.change(input, { target: { value: '変換後テキスト' } });
    fireEvent.compositionEnd(input);
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(mockDispatch).toHaveBeenCalledTimes(1);
    expect((mockDispatch.mock.calls[0][0] as { type: string }).type).toBe(
      'EDGE_RELABELED',
    );
  });

  it('group の中の node を繋ぐ edge の label は、線と同じ重なり順で group の上に出る', () => {
    mockInternalNode.mockImplementation(() => ({
      parentId: 'group-1',
      selected: false,
      internals: { z: 1 },
    }));
    render(<EditableLabelEdge {...makeProps('is-part-of')} />);
    const button = screen.getByText('is-part-of').closest('button');
    expect(button?.style.zIndex).toBe('1');
  });

  it('自己ループは線の種類によらず node の外を回る弧で描き、label もその弧の上に置く (#438)', () => {
    const props = {
      ...makeProps('precedes'),
      target: 'node-a',
      sourceX: 100,
      sourceY: 0,
      sourcePosition: 'top',
      targetX: 200,
      targetY: 50,
      targetPosition: 'right',
    };
    render(<EditableLabelEdge {...props} />);
    const [, x, y] = selfLoopPath(props);
    const button = screen.getByText('precedes').closest('button');
    // 既定の線 (getBezierPath の差し替えは (50, 50)) ではなく、弧の真ん中に label が来る
    expect(button?.style.transform).toContain(`translate(${x}px,${y}px)`);
  });

  it('group の外どうしの edge の label は重なり順 0 (node の下)', () => {
    render(<EditableLabelEdge {...makeProps('テストラベル')} />);
    const button = screen.getByText('テストラベル').closest('button');
    expect(button?.style.zIndex).toBe('0');
  });
});
