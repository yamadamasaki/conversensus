import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import type { Did } from '@conversensus/shared';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import App from './App';
import { NSID } from './atproto/types';
import {
  addNode,
  createFile,
  login,
  renderedNodeCount,
  selectFirstNode,
  syncNow,
  WIRING_TIMEOUT,
  waitForResumedSession,
} from './testing/appDriver';
import { type AppWorld, createAppWorld } from './testing/appWorld';
import type { FakeAccount } from './testing/fakePds';

const ALICE: FakeAccount = {
  did: 'did:plc:alice000000000000000000' as Did,
  handle: 'alice.test',
  password: 'alice-pw',
};
const BOB: FakeAccount = {
  did: 'did:plc:bob00000000000000000000' as Did,
  handle: 'bob.test',
  password: 'bob-pw',
};
const FILE_NAME = '公開する File';

/** happy-dom の既定の URL (`about:blank`) では fragment を書けないので、http の URL で開く */
const happyDOM = (
  globalThis as unknown as { happyDOM: { setURL(url: string): void } }
).happyDOM;

let world: AppWorld;
beforeEach(async () => {
  happyDOM.setURL('http://127.0.0.1:5173/');
  world = await createAppWorld();
  world.pds.addAccount(ALICE);
  world.pds.addAccount(BOB);
});
afterEach(async () => {
  cleanup();
  expect(world.unhandled).toEqual([]);
  await world.dispose();
  happyDOM.setURL('about:blank');
});

/**
 * alice が File を作り node を 1 つ置いて PDS へ送り、ヘッダから view のリンクを写す。
 * @returns 写したリンクの fragment
 */
async function aliceSharesLink(): Promise<string> {
  await world.activate('alice');
  render(<App />);
  const user = userEvent.setup();
  await login(user, ALICE);
  await createFile(user, FILE_NAME);
  await addNode(user);
  await waitFor(() => expect(renderedNodeCount()).toBe(1), WIRING_TIMEOUT);
  await syncNow(user);
  // 名簿 (起点の判断) と op-log の両方が PDS に載るまで待つ
  await waitFor(() => {
    expect(world.pds.records(ALICE.did, NSID.judgment).length).toBeGreaterThan(
      0,
    );
    expect(world.pds.records(ALICE.did, NSID.batch).length).toBeGreaterThan(0);
  }, WIRING_TIMEOUT);
  await user.click(
    screen.getByRole('button', { name: 'この view のリンクを写す' }),
  );
  const url = new URL(await navigator.clipboard.readText());
  cleanup();
  return url.hash;
}

/** 読むだけの画面が File を描き終えるまで待つ */
async function readOnlyViewShown() {
  const view = await screen.findByTestId('read-only-view', {}, WIRING_TIMEOUT);
  await within(view).findByText(FILE_NAME, {}, WIRING_TIMEOUT);
  await waitFor(() => expect(renderedNodeCount()).toBe(1), WIRING_TIMEOUT);
  return view;
}

describe('App 結合: 参加していない人が File を読むだけで開く (#432)', () => {
  test('🔴 リンクには写した人の DID が載り、ログインしていない人がそのリンクで読むだけで開ける', async () => {
    const hash = await aliceSharesLink();
    expect(new URLSearchParams(hash.split('?')[1]).get('by')).toBe(ALICE.did);

    await world.activate('guest');
    history.replaceState(null, '', hash);
    render(<App />);
    const view = await readOnlyViewShown();

    expect(within(view).getByText('読むだけ')).not.toBeNull();
    expect(
      within(view)
        .getByRole('button', { name: 'Sheet 1' })
        .getAttribute('aria-current'),
    ).toBe('page');
    // いつもの画面の操作 (ヘッダの編集・同期) は出ない
    expect(screen.queryByRole('toolbar', { name: 'グラフの操作' })).toBeNull();
    expect(screen.queryByRole('button', { name: '今すぐ同期' })).toBeNull();
    // pane のダブルクリックで node の種類のメニューが出ない (書く操作を出さない)
    const pane = view.querySelector('.react-flow__pane');
    if (!pane) throw new Error('pane が無い');
    fireEvent.click(pane, { clientX: 100, clientY: 100 });
    fireEvent.click(pane, { clientX: 100, clientY: 100 });
    expect(screen.queryByRole('button', { name: 'Markdown' })).toBeNull();
    // 選んだ node を Delete キーで消せない (書く経路は dispatch で止まる)
    selectFirstNode();
    fireEvent.keyDown(window, { key: 'Delete' });
    await new Promise((r) => setTimeout(r, 50));
    expect(renderedNodeCount()).toBe(1);
    // 再読み込みで開き直せるよう、リンクは URL に残る
    expect(location.hash).toBe(hash);
    // 手元には何も残さない (Q3)
    expect(world.localStore().listFiles()).toEqual([]);

    // 閉じるといつもの画面に戻り、リンクは URL から外れる
    const user = userEvent.setup();
    await user.click(within(view).getByRole('button', { name: '閉じる' }));
    await waitFor(() =>
      expect(screen.queryByTestId('read-only-view')).toBeNull(),
    );
    await waitFor(() => expect(location.hash).toBe(''));
  });

  test('🔴 ログインしていても、参加していない File は読むだけで開く', async () => {
    const hash = await aliceSharesLink();

    await world.activate('bob');
    render(<App />);
    await login(userEvent.setup(), BOB);
    cleanup();
    history.replaceState(null, '', hash);
    render(<App />);
    await waitForResumedSession(BOB);
    await readOnlyViewShown();
  });

  test('by の無いリンクは今まで通り「この端末にありません」と知らせる', async () => {
    const hash = (await aliceSharesLink()).split('?')[0] ?? '';

    await world.activate('guest');
    history.replaceState(null, '', hash);
    render(<App />);
    await screen.findByText(/リンクの File はこの端末にありません/);
    expect(screen.queryByTestId('read-only-view')).toBeNull();
  });
});
