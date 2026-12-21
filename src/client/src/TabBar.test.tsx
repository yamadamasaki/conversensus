import { afterEach, describe, expect, mock, test } from 'bun:test';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { messages } from './i18n/messages';
import { TabBar } from './TabBar';

const TAB_NOTICE_LABEL = messages().tabs.unconfirmedConflict;

import type { Tab, TabId } from './tabs/tabs';

let barWidth = 0;
let restoreWidth: (() => void) | undefined;

/** すべての要素の `clientWidth` を差し替え、戻す関数を返す */
function overrideClientWidth(get: () => number): () => void {
  const original = Object.getOwnPropertyDescriptor(
    HTMLElement.prototype,
    'clientWidth',
  );
  Object.defineProperty(HTMLElement.prototype, 'clientWidth', {
    configurable: true,
    get,
  });
  return () => {
    if (original)
      Object.defineProperty(HTMLElement.prototype, 'clientWidth', original);
    else Reflect.deleteProperty(HTMLElement.prototype, 'clientWidth');
  };
}

afterEach(() => {
  cleanup();
  restoreWidth?.();
  restoreWidth = undefined;
});

const tab = (id: string): Tab => ({ id: id as TabId, panes: [], active: 0 });
const TABS = [tab('a'), tab('b')];
const LABELS: Record<string, string> = {
  a: '研究 / Sheet 1',
  b: '研究 / Sheet 2',
};
const noop = () => {};

function renderBar(activeId = 'b' as TabId) {
  return render(
    <TabBar
      tabs={TABS}
      activeId={activeId}
      labelOf={(t) => LABELS[t.id] ?? ''}
      onActivate={noop}
      onClose={noop}
    />,
  );
}

describe('TabBar (#277)', () => {
  test('アクティブなタブだけが選ばれていると読まれ、見た目の印を持つ', () => {
    renderBar();
    const active = screen.getByRole('tab', { name: '研究 / Sheet 2' });
    expect(active.getAttribute('aria-selected')).toBe('true');
    expect(active.parentElement?.dataset.active).toBe('true');
    const other = screen.getByRole('tab', { name: '研究 / Sheet 1' });
    expect(other.parentElement?.dataset.active).toBe('false');
  });

  test('名前の全体を tooltip に持つ (縮んで省略されても読める)', () => {
    renderBar();
    expect(
      screen.getByRole('tab', { name: '研究 / Sheet 1' }).getAttribute('title'),
    ).toBe('研究 / Sheet 1');
  });

  test('タブは縮むが、下限の幅を持つ', () => {
    renderBar();
    const frame = screen.getByRole('tab', { name: '研究 / Sheet 1' })
      .parentElement as HTMLElement;
    expect(frame.style.flex).toBe('0 1 200px');
    expect(frame.style.minWidth).toBe('140px');
  });

  /**
   * 帯の幅を決めて描く (happy-dom は配置を計算しない)。差し替えはテストの終わりまで保つ —
   * `ResizeObserver` は描いた後にも測る
   */
  function renderWithWidth(
    width: number,
    onActivate: (id: TabId) => void = noop,
  ) {
    restoreWidth ??= overrideClientWidth(() => barWidth);
    barWidth = width;
    render(
      <TabBar
        tabs={TABS}
        activeId={'b' as TabId}
        labelOf={(t) => LABELS[t.id] ?? ''}
        onActivate={onActivate}
        onClose={noop}
      />,
    );
  }
  const LIST = messages().tabs.list;

  test('入りきらないときだけ一覧の口を出す (#371)', () => {
    renderWithWidth(280);
    expect(screen.queryByRole('button', { name: LIST })).toBeNull();
    cleanup();
    renderWithWidth(279);
    expect(screen.getByRole('button', { name: LIST })).toBeDefined();
  });

  test('一覧は全名を並べ、選ぶとそのタブへ移って閉じる (#371)', () => {
    const onActivate = mock((_id: TabId) => {});
    renderWithWidth(100, onActivate);
    fireEvent.click(screen.getByRole('button', { name: LIST }));
    const items = screen.getAllByRole('menuitemradio');
    expect(items.map((i) => i.textContent)).toEqual([
      '研究 / Sheet 1',
      '研究 / Sheet 2',
    ]);
    expect(items.map((i) => i.getAttribute('aria-checked'))).toEqual([
      'false',
      'true',
    ]);
    fireEvent.click(items[0] as HTMLElement);
    expect(onActivate.mock.calls).toEqual([['a' as TabId]]);
    expect(screen.queryByRole('menu')).toBeNull();
  });

  test('縦のホイールを横の送りに読み替える', () => {
    renderBar();
    const bar = screen.getByRole('tablist');
    fireEvent.wheel(bar, { deltaY: 40 });
    expect(bar.scrollLeft).toBe(40);
  });

  test('アクティブなタブが変わると見える所まで寄せる', () => {
    const scrolled = mock(noop);
    const original = HTMLElement.prototype.scrollIntoView;
    HTMLElement.prototype.scrollIntoView = scrolled;
    try {
      const { rerender } = renderBar('a' as TabId);
      scrolled.mockClear();
      rerender(
        <TabBar
          tabs={TABS}
          activeId={'b' as TabId}
          labelOf={(t) => LABELS[t.id] ?? ''}
          onActivate={noop}
          onClose={noop}
        />,
      );
      expect(scrolled).toHaveBeenCalledTimes(1);
    } finally {
      HTMLElement.prototype.scrollIntoView = original;
    }
  });
});

describe('TabBar: 通知の印 (#260)', () => {
  test('印を求められたタブにだけ付け、タブの名前 (押す口の名前) は変えない', () => {
    render(
      <TabBar
        tabs={TABS}
        activeId={'b' as TabId}
        labelOf={(t) => LABELS[t.id] ?? ''}
        onActivate={noop}
        onClose={noop}
        hasNotice={(t) => t.id === 'a'}
      />,
    );
    const marks = screen.getAllByRole('img', { name: TAB_NOTICE_LABEL });
    expect(marks).toHaveLength(1);
    expect(marks[0]?.parentElement?.textContent).toContain('研究 / Sheet 1');
    // タブの名前で引く口はそのまま
    expect(
      screen.getByRole('tab', { name: '研究 / Sheet 1' }).textContent,
    ).toBe('研究 / Sheet 1');
  });

  test('求めなければ印を付けない', () => {
    renderBar();
    expect(screen.queryByRole('img', { name: TAB_NOTICE_LABEL })).toBeNull();
  });
});
