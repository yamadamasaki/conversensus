import { afterEach, beforeEach, describe, expect, it, mock } from 'bun:test';
import type { ReactNode } from 'react';
import { IMAGE_PROPERTY_KEY, IMAGE_URL_PROPERTY_KEY } from './images/imageBlob';
import type { LocalBackend } from './local/backend';

// bun では mock.module() はホイストされないため, await import() の前に呼ぶことで
// ImageNode が依存モジュールを読み込む前にモックを登録できる
const mockGetNode = mock((_id: string) => undefined);

// Handle は描画せず, 受け取った props だけを記録する。ghost の接続可否 (ANA-121) は
// DOM ではなく Handle へ渡した isConnectable で判定する
// biome-ignore lint/suspicious/noExplicitAny: テスト用スタブ
const mockHandle = mock((_props: any) => null);

// **本物を再エクスポートし、差分だけを替える** (#265)。替えなかった名前 (`MarkerType` など) が
// 欠けると、この部品が間接に読むモジュールの読み込みが壊れる。差し替えはプロセス全体に効くので、
// このファイルは他のテストと別のプロセスで走らせる (`*.mock-test.tsx`, `bun run test:mock`)
const realReactFlow = await import('@xyflow/react');
mock.module('@xyflow/react', () => ({
  ...realReactFlow,
  Handle: mockHandle,
  // biome-ignore lint/suspicious/noExplicitAny: テスト用スタブ
  NodeResizer: (_props: any) => null,
  // NodeToolbar は React Flow の store を読む。中身 (fit のボタン, #440) だけを描く
  NodeToolbar: ({ children }: { children: ReactNode }) => <>{children}</>,
  Position: { Top: 'top', Bottom: 'bottom', Left: 'left', Right: 'right' },
  useReactFlow: () => ({ getNode: mockGetNode }),
}));

const mockDispatch = mock((_event: unknown) => {});

mock.module('./EventDispatchContext', () => ({
  useEventDispatch: () => ({
    dispatch: mockDispatch,
    setDragging: mock((_dragging: boolean) => {}),
  }),
}));

// atproto/blob と atproto/client はモックしない。bun の mock.module はテストファイルを
// またいでグローバルに効くため, 部分的な差し替えが他のテストを壊す。blob 解決の経路は
// `imageBlobCid && imageBlobMimeType` で閉じているので, それを与えなければ呼ばれない
const { render, screen, fireEvent, cleanup, waitFor } = await import(
  '@testing-library/react'
);
const { ImageNode } = await import('./ImageNode');
const { messages } = await import('./i18n/messages');
const EXTERNAL_IMAGE_BLOCKED = messages().image.blocked;
const { ImageErrorProvider } = await import('./images/imageErrorContext');
const { setLocalBackend } = await import('./api');

// 実在の CID ベクタ ( `[1,2,3]` の CID)。daemon の応答として返す
const STORED_CID =
  'bafkreiadsbmmn4waznesyuz3bjgrj33xzqhxrk6mz3ksq7meugrachh3qe';

/**
 * ローカル正典の blob の格納だけを差し替える (`setLocalBackend`)。**モジュールモックは使わない** —
 * bun の `mock.module` はテストファイルをまたいで効くため、`images/imageBlob` を差し替えると
 * 他のテストが巻き添えになる。バックエンドは各 describe の後で戻す。
 */
function stubBlobStore(): { calls: number } {
  const state = { calls: 0 };
  setLocalBackend({
    putBlob: async () => {
      state.calls += 1;
      return { cid: STORED_CID, mimeType: 'image/png', size: 3 };
    },
  } as unknown as LocalBackend);
  URL.createObjectURL = () => 'blob:stub/1';
  return state;
}

function imageFile(type = 'image/png'): File {
  return new File([new Uint8Array([1, 2, 3])], 'a.png', { type });
}

/** drop の DataTransfer スタブ (happy-dom の DataTransfer は files を作れない) */
function dropWith(files: File[]) {
  return { dataTransfer: { files, types: ['Files'] } };
}

// NodeProps の最小スタブ
// biome-ignore lint/suspicious/noExplicitAny: テスト用 NodeProps スタブ
type TestNodeProps = any;
const makeProps = (content = '画像ノード'): TestNodeProps => ({
  id: 'node-1',
  data: {
    content,
    properties: { [IMAGE_URL_PROPERTY_KEY]: 'https://example.com/a.png' },
  },
  type: 'imageNode',
  isConnectable: true,
  selected: false,
  dragging: false,
  positionAbsoluteX: 0,
  positionAbsoluteY: 0,
  zIndex: 0,
});

const makeGhostProps = (content = '削除予定の画像'): TestNodeProps => ({
  ...makeProps(content),
  data: {
    content,
    ghost: true,
    properties: { [IMAGE_URL_PROPERTY_KEY]: 'https://example.com/a.png' },
  },
});

describe('ImageNode', () => {
  describe('利用者が URL で指した画像 (step3 Phase 2 Q4)', () => {
    it('CORS で読む (crossorigin="anonymous")', () => {
      // COEP (require-corp) の下でも、CORS を返す外部の画像は読める
      render(<ImageNode {...makeProps()} />);
      expect(screen.getByRole('img').getAttribute('crossorigin')).toBe(
        'anonymous',
      );
    });

    it('🔴 読めなかったら、ドロップすれば保存されると案内する', async () => {
      // CORS / CORP を返さない画像は COEP の下で読めない (受け入れた)。「読み込めません」だけでは
      // 利用者が取れる手が分からない
      render(<ImageNode {...makeProps()} />);
      fireEvent.error(screen.getByRole('img'));
      await waitFor(() =>
        expect(screen.getByText(EXTERNAL_IMAGE_BLOCKED)).toBeDefined(),
      );
    });
  });

  beforeEach(() => {
    cleanup();
    mockGetNode.mockReset();
    mockDispatch.mockClear();
    mockHandle.mockClear();
  });

  describe('fit (#440)', () => {
    const fitButton = () => screen.queryByTitle(messages().graph.fitNodeTitle);
    /** 画像が読めた (元の大きさが分かった) ことにする。happy-dom は画像を読まない */
    const loaded = (width: number, height: number) => {
      const img = screen.getByRole('img');
      Object.defineProperty(img, 'naturalWidth', { value: width });
      Object.defineProperty(img, 'naturalHeight', { value: height });
    };

    it('選んだときだけ fit のボタンを出す', () => {
      const { rerender } = render(<ImageNode {...makeProps()} />);
      expect(fitButton()).toBeNull();
      rerender(<ImageNode {...makeProps()} selected />);
      expect(fitButton()).not.toBeNull();
    });

    it('押すと、画像の元の大きさ (+ 枠の分) への NODE_RESIZED を出す', () => {
      // biome-ignore lint/suspicious/noExplicitAny: テスト用 Node スタブ
      mockGetNode.mockImplementation((): any => ({
        measured: { width: 200, height: 150 },
      }));
      render(<ImageNode {...makeProps()} selected />);
      loaded(640, 480);
      fireEvent.click(fitButton() as HTMLElement);
      // happy-dom は配置を計算しないので枠の分は 0。足し方は nodeFit.test.ts
      expect(mockDispatch).toHaveBeenCalledWith(
        expect.objectContaining({
          type: 'NODE_RESIZED',
          from: { width: 200, height: 150 },
          to: { width: 640, height: 480 },
        }),
      );
    });

    it('画像がまだ読めていなければ何もしない', () => {
      // biome-ignore lint/suspicious/noExplicitAny: テスト用 Node スタブ
      mockGetNode.mockImplementation((): any => ({
        measured: { width: 200, height: 150 },
      }));
      render(<ImageNode {...makeProps()} selected />);
      fireEvent.click(fitButton() as HTMLElement);
      expect(mockDispatch).not.toHaveBeenCalled();
    });
  });

  describe('ghost (削除予定表示)', () => {
    it('ハンドルをすべて接続不可にする', () => {
      render(<ImageNode {...makeGhostProps()} />);
      // ghost からエッジを引けてしまうと, 存在しないノードを指すエッジが
      // trunk へ載りうる (孤児エッジ)
      expect(mockHandle).toHaveBeenCalled();
      for (const [props] of mockHandle.mock.calls) {
        expect(props.isConnectable).toBe(false);
      }
    });

    it('ハンドル自体は消さない (ghost エッジの端点として座標が要る)', () => {
      render(<ImageNode {...makeGhostProps()} />);
      const ids = mockHandle.mock.calls.map(([props]) => props.id);
      expect(ids).toEqual([
        'source-top',
        'source-bottom',
        'source-left',
        'source-right',
      ]);
    });

    it('キャプションを取り消し線付きで表示し, 画像は描画しない', () => {
      render(<ImageNode {...makeGhostProps()} />);
      expect(screen.getByText('削除予定の画像')).toBeDefined();
      expect(screen.queryByRole('img')).toBeNull();
    });

    it('ダブルクリックしても編集モードにならない', () => {
      render(<ImageNode {...makeGhostProps()} />);
      fireEvent.dblClick(screen.getByText('削除予定の画像'));
      expect(screen.queryByRole('textbox')).toBeNull();
      expect(mockDispatch).not.toHaveBeenCalled();
    });
  });

  describe('通常のノード', () => {
    it('ハンドルは接続可能なまま', () => {
      render(<ImageNode {...makeProps()} />);
      expect(mockHandle).toHaveBeenCalled();
      for (const [props] of mockHandle.mock.calls) {
        expect(props.isConnectable).toBeUndefined();
      }
    });
  });

  describe('画像を落として差し替える (ANA-117 S6)', () => {
    const originalFetch = globalThis.fetch;

    afterEach(() => {
      globalThis.fetch = originalFetch;
      setLocalBackend(null);
    });

    /** ノードの本体 (drop を受ける要素) */
    const nodeBody = (container: HTMLElement) =>
      container.querySelector('[data-node-frame]') as HTMLElement;

    it('落とした画像で properties を差し替える op を dispatch する', async () => {
      stubBlobStore();
      const { container } = render(<ImageNode {...makeProps()} />);

      fireEvent.drop(nodeBody(container), dropWith([imageFile()]));

      await waitFor(() => expect(mockDispatch).toHaveBeenCalled());
      const event = mockDispatch.mock.calls[0][0] as {
        type: string;
        nodeId: string;
        from: Record<string, unknown>;
        to: Record<string, unknown>;
      };
      expect(event.type).toBe('NODE_PROPERTIES_CHANGED');
      expect(event.nodeId).toBe('node-1');
      // 差し替えなので新規ノードは作らない (NODE_ADDED を出さない)
      expect(mockDispatch).toHaveBeenCalledTimes(1);
      expect(event.to[IMAGE_PROPERTY_KEY]).toEqual({
        $type: 'blob',
        ref: { $link: STORED_CID },
        mimeType: 'image/png',
        size: 3,
      });
      // 画像以外の properties は残る (from/to は全体を載せる契約)
      expect(event.to[IMAGE_URL_PROPERTY_KEY]).toBe(
        'https://example.com/a.png',
      );
      expect(event.from).toEqual({
        [IMAGE_URL_PROPERTY_KEY]: 'https://example.com/a.png',
      });
    });

    it('canvas 側の drop へ伝播させない (新規ノードとの二重作成を防ぐ)', async () => {
      stubBlobStore();
      const onParentDrop = mock((_e: unknown) => {});
      const { container } = render(
        // biome-ignore lint/a11y/noStaticElementInteractions: canvas 側の drop を模す
        <div onDrop={onParentDrop}>
          <ImageNode {...makeProps()} />
        </div>,
      );

      fireEvent.drop(nodeBody(container), dropWith([imageFile()]));

      await waitFor(() => expect(mockDispatch).toHaveBeenCalled());
      expect(onParentDrop).not.toHaveBeenCalled();
    });

    it('保存に失敗したら op を出さずに理由を伝える', async () => {
      // 設計 D7「握り潰さない」。旧実装は console.error だけで、上限超過は
      // 「落としたのに何も起きない」ようにしか見えなかった
      setLocalBackend({
        putBlob: async () => {
          throw new Error(
            'Failed to store blob: Blob too large (max 5242880 bytes)',
          );
        },
      } as unknown as LocalBackend);
      const reportError = mock((_message: string) => {});
      const { container } = render(
        <ImageErrorProvider value={reportError}>
          <ImageNode {...makeProps()} />
        </ImageErrorProvider>,
      );

      fireEvent.drop(nodeBody(container), dropWith([imageFile()]));

      await waitFor(() => expect(reportError).toHaveBeenCalled());
      expect(mockDispatch).not.toHaveBeenCalled();
      // 断った理由 (上限超過) がそのまま伝わる
      expect(reportError.mock.calls[0][0]).toContain('Blob too large');
    });

    it('画像でないファイルは受け取らず canvas へ通す', async () => {
      const store = stubBlobStore();
      const onParentDrop = mock((_e: unknown) => {});
      const { container } = render(
        // biome-ignore lint/a11y/noStaticElementInteractions: canvas 側の drop を模す
        <div onDrop={onParentDrop}>
          <ImageNode {...makeProps()} />
        </div>,
      );

      fireEvent.drop(
        nodeBody(container),
        dropWith([new File(['x'], 'a.txt', { type: 'text/plain' })]),
      );

      expect(mockDispatch).not.toHaveBeenCalled();
      expect(store.calls).toBe(0); // ローカル blob ストアも触らない
      expect(onParentDrop).toHaveBeenCalled(); // 伝播は止めない
    });
  });

  describe('旧形式 (base64) を持つノードの編集 (レビュー R3)', () => {
    const originalFetch = globalThis.fetch;

    afterEach(() => {
      globalThis.fetch = originalFetch;
      setLocalBackend(null);
    });

    /** `imageDataUrl` だけを持つ step0 期のノード */
    const legacyProps = (): TestNodeProps => ({
      ...makeProps(),
      data: {
        content: '画像ノード',
        properties: { imageDataUrl: 'data:image/png;base64,AAECAw==' },
      },
    });

    it('URL を編集しても op に base64 を載せない', async () => {
      // 全体を載せる仕様なので、移さないと base64 が op に復活して
      // レコード上限 (約 1 MB) に当たる
      stubBlobStore();
      render(<ImageNode {...legacyProps()} />);

      // 画像があるノードでは URL 入力はダブルクリックで開く
      fireEvent.dblClick(screen.getByRole('img'));
      const input = screen.getByPlaceholderText('画像URLを入力');
      fireEvent.change(input, {
        target: { value: 'https://example.com/new.png' },
      });
      fireEvent.keyDown(input, { key: 'Enter' });

      await waitFor(() => expect(mockDispatch).toHaveBeenCalled());
      const event = mockDispatch.mock.calls[0][0] as {
        from: Record<string, unknown>;
        to: Record<string, unknown>;
      };
      expect(JSON.stringify(event)).not.toContain('base64');
      // 落とすだけだと画像が失われるので、blob 参照へ移してから載せる
      expect(event.from[IMAGE_PROPERTY_KEY]).toEqual({
        $type: 'blob',
        ref: { $link: STORED_CID },
        mimeType: 'image/png',
        size: 3,
      });
      expect(event.to[IMAGE_URL_PROPERTY_KEY]).toBe(
        'https://example.com/new.png',
      );
      expect(event.to[IMAGE_PROPERTY_KEY]).toEqual(
        event.from[IMAGE_PROPERTY_KEY],
      );
    });
  });

  describe('解決できない画像 (レビュー R2)', () => {
    const originalFetch = globalThis.fetch;

    afterEach(() => {
      globalThis.fetch = originalFetch;
      setLocalBackend(null);
    });

    /** `properties.image` だけを持つノード (旧データの imageUrl は持たせない) */
    const withBlob = (cid: string): TestNodeProps => ({
      ...makeProps(),
      data: {
        content: '画像ノード',
        properties: {
          [IMAGE_PROPERTY_KEY]: {
            $type: 'blob',
            ref: { $link: cid },
            mimeType: 'image/png',
            size: 3,
          },
        },
      },
    });

    /** 指定した cid だけ実体を返し、他は 404 にする `GET /blobs/:cid` */
    function stubBlobFetch(availableCid: string) {
      // ローカル正典には `availableCid` だけがある
      setLocalBackend({
        fetchBlob: async (cid: string) =>
          cid === availableCid
            ? new Blob([new Uint8Array([1, 2, 3])])
            : undefined,
      } as unknown as LocalBackend);
      // ローカルに無ければ PDS へ取りに行く。PDS にも無い (404) ことにする
      globalThis.fetch = (async () => ({
        ok: false,
        status: 404,
        text: async () => '',
      })) as unknown as typeof fetch;
      URL.createObjectURL = () => 'blob:stub/resolved';
      URL.revokeObjectURL = () => undefined;
    }

    // **この describe だけで使う cid**。差し替えテストで `STORED_CID` を使うと、
    // 同じファイルの前のテストが `cacheBlobUrl` で温めた共有キャッシュに当たり、
    // daemon を見ずに解決してしまう (実在の CID ベクタ: [9,9,9] と [7,7,7,7])
    const AVAILABLE_CID =
      'bafkreihhictpv4w3mx2ykmki25ozum25prfzjkyqn7s7en54gt647r2fqq';
    const MISSING_CID =
      'bafkreifukhmkptdn57pjzmc2bpoawe7jyamgar45q36opw2nbe7ape5tje';

    it('差し替え先が解決できないとき前の画像を出し続けない', async () => {
      // 「読めない」ではなく「別のものが正しく見える」形の不具合になるので、
      // 参照が変わった時点で前の画像を捨てる
      stubBlobFetch(AVAILABLE_CID);
      const { rerender } = render(<ImageNode {...withBlob(AVAILABLE_CID)} />);
      await waitFor(() =>
        expect(screen.getByRole('img').getAttribute('src')).toBe(
          'blob:stub/resolved',
        ),
      );

      // 他端末が差し替えた直後など、実体がまだこの端末に無い参照へ変わる
      rerender(<ImageNode {...withBlob(MISSING_CID)} />);

      await waitFor(() => expect(screen.queryByRole('img')).toBeNull());
      // **「読み込み中」で止めない** (N4)。実体がどこにも無い参照は永久に解決しないので,
      // 進行中に見せると「待てばそのうち出る」という嘘になる
      await waitFor(() =>
        expect(screen.getByText('画像を読み込めません')).toBeDefined(),
      );
    });

    it('実体がどこにも無い画像は「読み込めません」を出す (N4)', async () => {
      // 実体がローカルにも PDS にも無いと解決は空で終わる。`<img>` は生まれないので
      // `onError` も来ない = **失敗を伝える経路がここにしか無い**
      stubBlobFetch(AVAILABLE_CID);

      render(<ImageNode {...withBlob(MISSING_CID)} />);

      await waitFor(() =>
        expect(screen.getByText('画像を読み込めません')).toBeDefined(),
      );
      expect(screen.queryByText('画像を読み込み中...')).toBeNull();
      expect(screen.queryByRole('img')).toBeNull();
    });

    it('画像が消えたとき (参照が外れたとき) も残さない', async () => {
      stubBlobFetch(AVAILABLE_CID);
      const { rerender } = render(<ImageNode {...withBlob(AVAILABLE_CID)} />);
      await waitFor(() => expect(screen.getByRole('img')).toBeDefined());

      // 画像キーごと落ちた properties へ差し替わる (remote の削除など)
      rerender(
        <ImageNode
          {...makeProps()}
          data={{ content: '画像ノード', properties: {} }}
        />,
      );

      await waitFor(() => expect(screen.queryByRole('img')).toBeNull());
    });
  });

  describe('label (#326)', () => {
    it('label を描く。本文 (キャプション) とは別に、枠の上に出る', () => {
      const props = makeProps('表紙');
      props.data = { ...props.data, label: '出典' };
      const { container } = render(<ImageNode {...props} />);
      const chip = container.querySelector('[data-node-label]');
      expect(chip?.textContent).toBe('出典');
      // 枠 (キャプションの見出しを含む) の外にある — 見出しを押し下げない
      expect(
        container.querySelector('[data-node-frame]')?.contains(chip as Node),
      ).toBe(false);
    });

    it('template の種別の label は変更できない (button にしない)', () => {
      const props = makeProps();
      props.data = {
        ...props.data,
        label: 'データ',
        properties: {
          ...(props.data as { properties: Record<string, unknown> }).properties,
          'template.tpl.kind': 'data',
        },
      };
      const { container } = render(<ImageNode {...props} />);
      expect(container.querySelector('[data-node-label]')?.tagName).toBe('DIV');
    });
  });
});
