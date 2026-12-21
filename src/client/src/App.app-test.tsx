import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import {
  appliedTemplatePropertyOf,
  type Batch,
  type Did,
  type EdgeId,
  type FileId,
  GRAPH_NODE_LABEL,
  kindPropertyOf,
  type NodeId,
  type Op,
  projectFile,
  SHEET_REF_PROPERTY,
  type SheetId,
  sheetKindOf,
  TEMPLATE_SHEET_KIND,
  templateIdOf,
} from '@conversensus/shared';
import {
  act,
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
import { setLocale } from './i18n/locale';
import { LOCAL_CHANGES_CHANNEL } from './local/localChanges';
import {
  requestPersistence,
  resetPersistenceStateForTest,
} from './local/storagePersistence';
import { noticeCacheKey } from './notices/noticeCache';
import {
  addNode,
  branchLabel,
  commitBranch,
  createBranch,
  createFile,
  invite,
  login,
  mergeOpenBranch,
  openBranch,
  openFileNamed,
  participate,
  renderedNodeCount,
  selectFirstNode,
  syncNow,
  WIRING_TIMEOUT,
  waitForResumedSession,
} from './testing/appDriver';
import { type AppWorld, createAppWorld } from './testing/appWorld';
import type { FakeAccount } from './testing/fakePds';
import { color } from './theme';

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
const FILE_NAME = '共有ファイル';
/** 未ログインの端末の DID (別のタブの actor を作るのに使う) */
const LOCAL_TEST_ACTOR = 'local';
/** 「何も起きないこと」を見る前に、描画と計測が落ち着くのを待つ時間 */
const SETTLE_MS = 500;
/**
 * merger の件の時間の上限。File・branch・コミット・merge を画面の操作で積むので手数が多く、既定の
 * 5 秒では足りない (失敗ではなく時間切れになる)
 */
const MERGER_TEST_MS = 15_000;
const BRANCH_NAME = 'b1';

let world: AppWorld;
/** 一度ログインした端末。2 回目からはセッションが復元される */
let signedInDevices: Set<string>;

beforeEach(async () => {
  world = await createAppWorld();
  signedInDevices = new Set();
  world.pds.addAccount(ALICE);
  world.pds.addAccount(BOB);
});

afterEach(async () => {
  cleanup();
  // 境界の外へ出ようとした通信は、どのテストでも 0 件でなければならない
  expect(world.unhandled).toEqual([]);
  await world.dispose();
});

/** ヘッダの未 commit の変更の数「N 変更」 (#276) */
function pendingLabel(count: number): RegExp {
  return new RegExp(`^${count} 変更$`);
}

/** 端末を切り替えて App を描き、ログインした状態にする */
async function startOn(deviceName: string, account: FakeAccount) {
  cleanup();
  await world.activate(deviceName);
  render(<App />);
  const user = userEvent.setup();
  if (signedInDevices.has(deviceName)) {
    await waitForResumedSession(account);
  } else {
    await login(user, account);
    signedInDevices.add(deviceName);
  }
  return user;
}

/** alice が File を作って bob を招待し、bob が参加して File を開くまで */
async function aliceSharesFileWithBob(): Promise<{ code: string }> {
  const user = await startOn('alice', ALICE);
  await createFile(user, FILE_NAME);
  const code = await invite(user, BOB);
  await syncNow(user);
  return { code };
}

describe('App 結合: 受信した変更が画面まで届く (step2 T7-3 の実機の失敗)', () => {
  test('bob が branch を開いている間に届いた alice の編集が、canvas に描かれる', async () => {
    const { code } = await aliceSharesFileWithBob();

    // alice: branch を切って 1 つ目のノードを置き、送る
    let user = await startOn('alice', ALICE);
    await openFileNamed(user, FILE_NAME);
    await createBranch(user, BRANCH_NAME);
    await openBranch(user, BRANCH_NAME);
    await addNode(user);
    await waitFor(() => expect(renderedNodeCount()).toBe(1), WIRING_TIMEOUT);
    await syncNow(user);

    // alice: 2 つ目のノードは**まだ届かない**ように保留して送る
    world.pds.withhold(ALICE.did);
    await addNode(user);
    await waitFor(() => expect(renderedNodeCount()).toBe(2), WIRING_TIMEOUT);
    await syncNow(user);

    // bob: 参加して branch を開く。この時点で見えるのは 1 つ目だけ
    user = await startOn('bob', BOB);
    await participate(user, code, FILE_NAME);
    await syncNow(user);
    await openBranch(user, BRANCH_NAME);
    await waitFor(() => expect(renderedNodeCount()).toBe(1), WIRING_TIMEOUT);

    // 2 つ目が届く。bob は branch を開いたまま同期する
    world.pds.release(ALICE.did);
    await syncNow(user);

    // **op-log に入るだけでなく、画面に描かれること**。step2 ではここが
    // 「op-log は正しいのに画面が古い」で落ちていた (GraphEditor の再 seed の契機が無かった)
    await waitFor(() => expect(renderedNodeCount()).toBe(2), WIRING_TIMEOUT);
  });

  test('bob が trunk を開いている間に alice が切った branch が、サイドバーの一覧に出る', async () => {
    const { code } = await aliceSharesFileWithBob();

    // alice: branch を切るが、まだ届かないように保留する
    let user = await startOn('alice', ALICE);
    await openFileNamed(user, FILE_NAME);
    world.pds.withhold(ALICE.did);
    await createBranch(user, BRANCH_NAME);
    await syncNow(user);

    // bob: 参加して trunk を開いている。branch はまだ無い
    user = await startOn('bob', BOB);
    await participate(user, code, FILE_NAME);
    await syncNow(user);
    expect(screen.queryByText(branchLabel(BRANCH_NAME))).toBeNull();

    // branch が届く。**シートを切り替えずに**一覧に出ること。step2 では一覧を
    // シートの切り替えでしか読み直しておらず、受信では出なかった
    world.pds.release(ALICE.did);
    await syncNow(user);
    await screen.findByText(branchLabel(BRANCH_NAME), {}, WIRING_TIMEOUT);
  });
});

describe('App 結合: canvas の編集が「N 変更」に数えられる (step2 T7-7 の実機の失敗)', () => {
  /** 1 端末・未ログインで File と branch を作り、その branch を開く */
  async function openFreshBranch() {
    await world.activate('solo');
    render(<App />);
    const user = userEvent.setup();
    await createFile(user, FILE_NAME);
    await createBranch(user, BRANCH_NAME);
    await openBranch(user, BRANCH_NAME);
    return user;
  }

  test('branch を開いた直後に置いたノードも、変更として数えられる', async () => {
    const user = await openFreshBranch();

    // **開いてすぐ置く。**以前は再 seed の後 150ms の間 canvas の変化を時間で捨てていたので、
    // ノードは描かれるのに activeFile に届かず、コミットできなかった
    await addNode(user);

    await waitFor(() => expect(renderedNodeCount()).toBe(1), WIRING_TIMEOUT);
    await screen.findByText(pendingLabel(1), {}, WIRING_TIMEOUT);
  });

  test('branch を開いただけでは、変更は数えられない', async () => {
    await openFreshBranch();

    // 寸法の計測や差分の色で canvas の nodes/edges は変わるが、中身は変わらない。
    // 描画が落ち着くまで待ってから、変更が 0 のままであることを見る
    await waitFor(
      () => expect(document.querySelector('.react-flow__pane')).not.toBeNull(),
      WIRING_TIMEOUT,
    );
    await new Promise((resolve) => setTimeout(resolve, SETTLE_MS));
    expect(screen.queryByText(/変更\)/)).toBeNull();
    expect(screen.getByRole('button', { name: 'commit' })).toHaveProperty(
      'disabled',
      true,
    );
  });
});

describe('App 結合: 因果の点が端末をまたいで載る (step3 Phase 1)', () => {
  /** PDS に届いた batch レコード (v2) の本文 */
  type StoredBatch = {
    actor: string;
    seq: number;
    deps: Record<string, number>;
  };
  const storedBatches = (did: Did) =>
    world.pds.records(did, NSID.batch).map((r) => r.value as StoredBatch);

  test('bob が開いている間に届いた alice の編集は、bob が次に書く batch の deps に入る', async () => {
    const { code } = await aliceSharesFileWithBob();
    // alice の編集は、bob の tap が復元を済ませた**後**に届くよう保留する。復元より前に
    // 届くと、手元のログからの復元で知識に入ってしまい、受信の経路を検証できない
    let user = await startOn('alice', ALICE);
    await openFileNamed(user, FILE_NAME);
    world.pds.withhold(ALICE.did);
    await addNode(user);
    await waitFor(() => expect(renderedNodeCount()).toBe(1), WIRING_TIMEOUT);
    await syncNow(user);

    user = await startOn('bob', BOB);
    await participate(user, code, FILE_NAME);
    await syncNow(user);
    // tap の復元は最初に書いたときに走る。ここで 1 つ書いて済ませておく
    await addNode(user);
    await waitFor(() => expect(renderedNodeCount()).toBe(1), WIRING_TIMEOUT);
    await syncNow(user);

    world.pds.release(ALICE.did);
    const aliceActor = storedBatches(ALICE.did).find(
      (b) => b.actor !== 'genesis',
    )?.actor;
    const aliceMaxSeq = Math.max(
      ...storedBatches(ALICE.did)
        .filter((b) => b.actor === aliceActor)
        .map((b) => b.seq),
    );
    await syncNow(user);
    await waitFor(() => expect(renderedNodeCount()).toBe(2), WIRING_TIMEOUT);
    await addNode(user);
    await waitFor(() => expect(renderedNodeCount()).toBe(3), WIRING_TIMEOUT);
    await syncNow(user);

    const bobLatest = storedBatches(BOB.did)
      .filter((b) => b.actor.startsWith(BOB.did))
      .sort((a, b) => a.seq - b.seq)
      .at(-1);
    if (!aliceActor || !bobLatest) throw new Error('batch が PDS に無い');
    expect(bobLatest.deps[aliceActor]).toBeGreaterThanOrEqual(aliceMaxSeq);
  });

  test('trunk と branch で書いた点は、同じ連番から重複なく振られる', async () => {
    const user = await startOn('alice', ALICE);
    await createFile(user, FILE_NAME);
    await addNode(user);
    await waitFor(() => expect(renderedNodeCount()).toBe(1), WIRING_TIMEOUT);
    await createBranch(user, BRANCH_NAME);
    await openBranch(user, BRANCH_NAME);
    await addNode(user);
    await waitFor(() => expect(renderedNodeCount()).toBe(2), WIRING_TIMEOUT);
    await syncNow(user);

    // trunk の batch も branch の batch も同じ collection に載る (fileId が違うだけ)
    const seqs = storedBatches(ALICE.did)
      .filter((b) => b.actor.startsWith(ALICE.did))
      .map((b) => b.seq)
      .sort((a, b) => a - b);
    expect(seqs.length).toBeGreaterThan(2);
    // **同じ点を 2 回使っていない。**別々の発番器だと trunk と branch がそれぞれ 1 から振る
    expect(new Set(seqs).size).toBe(seqs.length);
  });
});

describe('App 結合: 同じ branch を 2 人が並行に merge しても収束する (step3 Phase 1 S1-4)', () => {
  test('写しが 2 組できても、両者の画面は同じグラフになる', async () => {
    const { code } = await aliceSharesFileWithBob();

    // alice: branch を切ってノードを置き、コミットして送る
    let user = await startOn('alice', ALICE);
    await openFileNamed(user, FILE_NAME);
    await createBranch(user, BRANCH_NAME);
    await openBranch(user, BRANCH_NAME);
    await addNode(user);
    await waitFor(() => expect(renderedNodeCount()).toBe(1), WIRING_TIMEOUT);
    await commitBranch(user, '案');
    await syncNow(user);

    // bob: 参加して同じ branch を開き、merge する。まだ届かないよう保留する
    user = await startOn('bob', BOB);
    await participate(user, code, FILE_NAME);
    await syncNow(user);
    await openBranch(user, BRANCH_NAME);
    await waitFor(() => expect(renderedNodeCount()).toBe(1), WIRING_TIMEOUT);
    world.pds.withhold(BOB.did);
    await mergeOpenBranch(user, 'bob が取り込む');
    await syncNow(user);

    // alice: bob の merge を知らずに、同じ branch を merge する
    user = await startOn('alice', ALICE);
    await openFileNamed(user, FILE_NAME);
    await openBranch(user, BRANCH_NAME);
    await mergeOpenBranch(user, 'alice が取り込む');
    await syncNow(user);

    // 互いの merge が届く。写しは 2 組あるが、畳み込みは同じ元の写しを 1 つだけ採る
    world.pds.release(BOB.did);
    await syncNow(user);
    await openFileNamed(user, FILE_NAME);
    await waitFor(() => expect(renderedNodeCount()).toBe(1), WIRING_TIMEOUT);

    user = await startOn('bob', BOB);
    await syncNow(user);
    await openFileNamed(user, FILE_NAME);
    await waitFor(() => expect(renderedNodeCount()).toBe(1), WIRING_TIMEOUT);

    // PDS には写しが 2 組ある (両方とも書かれている) ことを確かめておく — 重複除去が
    // 無ければ、ここで同じ編集が二重に畳まれる
    const copies = [ALICE.did, BOB.did].flatMap((did) =>
      world.pds
        .records(did, NSID.batch)
        .map((r) => r.value as { copyOf?: { actor: string; seq: number } })
        .filter((v) => v.copyOf),
    );
    const origins = new Set(
      copies.map((v) => `${v.copyOf?.actor}#${v.copyOf?.seq}`),
    );
    expect(copies.length).toBe(origins.size * 2);
  });
});

describe('App 結合: 同じブラウザの別のタブの書き込み (step3 Phase 2 S2-4)', () => {
  /**
   * 別のタブは、同じ DB に別の actor (= 別の deviceId, D4) で書き、BroadcastChannel で知らせる。
   * ここでは**別のタブの書き込みを直接 DB に入れ、知らせを送る**ことで再現する — 同じ
   * プロセスに App を 2 つは立てられないので (`appWorld` の注)
   */
  test('🔴 別のタブの編集は画面に出て、次に書く batch の deps に入る', async () => {
    const user = await startOn('alice', ALICE);
    await createFile(user, FILE_NAME);
    // tap の因果の復元は最初の書き込みで走る。先に済ませ、別のタブの点が復元ではなく
    // **知らせの経路**で知識に入ることを見る
    await addNode(user);
    await waitFor(() => expect(renderedNodeCount()).toBe(1), WIRING_TIMEOUT);

    const store = world.localStore();
    const fileId = store.listFiles()[0]?.id as FileId;
    const sheetId = projectFile(store.getBatches(fileId), fileId).sheets[0]?.id;
    const otherTab = `${ALICE.did}#other-tab`;
    const fromOtherTab: Batch = {
      id: crypto.randomUUID() as Batch['id'],
      actor: otherTab,
      clock: 1000,
      seq: 7,
      deps: {},
      timestamp: Date.now(),
      sheetId,
      ops: [
        {
          kind: 'node.add',
          target: crypto.randomUUID() as never,
          content: '別のタブ',
        },
      ],
    };
    store.appendBatches(fileId, [fromOtherTab]);
    const channel = new BroadcastChannel(LOCAL_CHANGES_CHANNEL);
    channel.postMessage({ fileId });
    channel.close();

    await waitFor(() => expect(renderedNodeCount()).toBe(2), WIRING_TIMEOUT);

    await addNode(user);
    await waitFor(() => expect(renderedNodeCount()).toBe(3), WIRING_TIMEOUT);
    // **見た上で書いた**ので、deps に別のタブの点が入る。入らないと並行と判定され、
    // 同じものを触れば偽の競合になる (step3 Phase 1 D4)
    await waitFor(() => {
      const mine = store
        .getBatches(fileId)
        .filter((b) => b.actor.startsWith(ALICE.did) && b.actor !== otherTab)
        .sort((a, b) => a.seq - b.seq)
        .at(-1);
      expect(mine?.deps[otherTab]).toBe(7);
    }, WIRING_TIMEOUT);
  });
});

/**
 * step3 Phase 3 S3-2 の網。branch を開くと、以前は `activeFile` のシートを branch の中身で
 * 差し替え、trunk を退避して戻るときに復元していた (設計 F1)。S3-2 でこの「化け」を撤去する
 * ので、**撤去の前に**、それが守っていた振る舞いを画面の側から固定しておく
 */
describe('App 結合: branch の出入りで trunk と branch が混ざらない (step3 Phase 3 S3-2)', () => {
  const TRUNK_SHEET = 'Sheet 1';

  /** 1 端末・未ログインで File と branch を作り、branch を開いてノードを 1 つ置く */
  async function branchWithOneNode() {
    await world.activate('solo');
    render(<App />);
    const user = userEvent.setup();
    await createFile(user, FILE_NAME);
    await createBranch(user, BRANCH_NAME);
    await openBranch(user, BRANCH_NAME);
    await addNode(user);
    await waitFor(() => expect(renderedNodeCount()).toBe(1), WIRING_TIMEOUT);
    return user;
  }

  test('trunk に戻ると branch のノードは出ず、branch を開き直すと出る', async () => {
    const user = await branchWithOneNode();

    await user.click(screen.getByRole('button', { name: TRUNK_SHEET }));
    await waitFor(() => expect(renderedNodeCount()).toBe(0), WIRING_TIMEOUT);

    await openBranch(user, BRANCH_NAME);
    await waitFor(() => expect(renderedNodeCount()).toBe(1), WIRING_TIMEOUT);
  });

  test('branch を開いたままシートを足しても、branch の中身は trunk に移らない', async () => {
    const user = await branchWithOneNode();

    await user.click(screen.getByText('+ Sheet を追加'));
    await screen.findByRole('button', { name: 'Sheet 2' }, WIRING_TIMEOUT);
    await waitFor(() => expect(renderedNodeCount()).toBe(0), WIRING_TIMEOUT);

    // 元のシートの trunk にも出ない (画面と op-log の両方)
    await user.click(screen.getByRole('button', { name: TRUNK_SHEET }));
    await waitFor(() => expect(renderedNodeCount()).toBe(0), WIRING_TIMEOUT);
    const fileId = world.localStore().listFiles()[0]?.id as FileId;
    const trunk = projectFile(world.localStore().getBatches(fileId), fileId);
    // ふつうのシートだけを見る (index は sheet の一覧を graph node として持つ, step3 Phase 4)
    expect(
      trunk.sheets
        .filter((s) => sheetKindOf(s) === undefined)
        .map((s) => s.nodes.length),
    ).toEqual([0, 0]);
  });

  test('branch を開いている間に届いた trunk の編集は、trunk に戻ると見える', async () => {
    const { code } = await aliceSharesFileWithBob();

    // bob: 参加して branch を切り、開いておく
    let user = await startOn('bob', BOB);
    await participate(user, code, FILE_NAME);
    await syncNow(user);
    await createBranch(user, BRANCH_NAME);
    await openBranch(user, BRANCH_NAME);
    await syncNow(user);

    // alice: trunk にノードを置いて送る
    user = await startOn('alice', ALICE);
    await openFileNamed(user, FILE_NAME);
    await addNode(user);
    await waitFor(() => expect(renderedNodeCount()).toBe(1), WIRING_TIMEOUT);
    await syncNow(user);

    // bob: branch を開いたまま受信し、branch には出ない
    user = await startOn('bob', BOB);
    await openFileNamed(user, FILE_NAME);
    await openBranch(user, BRANCH_NAME);
    await syncNow(user);
    await new Promise((resolve) => setTimeout(resolve, SETTLE_MS));
    expect(renderedNodeCount()).toBe(0);

    // trunk に戻ると見える (以前は戻り先の控えを受信で入れ直す必要があった)
    await user.click(screen.getByRole('button', { name: TRUNK_SHEET }));
    await waitFor(() => expect(renderedNodeCount()).toBe(1), WIRING_TIMEOUT);
  });
});

describe('App 結合: タブ (step3 Phase 3 S3-3)', () => {
  /** タブの帯の並び (名前) */
  const tabLabels = () =>
    screen.queryAllByRole('tab').map((t) => t.textContent ?? '');
  const selectedTab = () =>
    screen
      .getAllByRole('tab')
      .find((t) => t.getAttribute('aria-selected') === 'true');

  /**
   * 1 端末・未ログインで File を作り、Sheet 1 に 1 つ、branch b1 に 2 つ置く。
   * タブは Sheet 1 (trunk) と b1 の 2 枚になる
   */
  async function fileWithTrunkAndBranch() {
    await world.activate('solo');
    render(<App />);
    const user = userEvent.setup();
    await createFile(user, FILE_NAME);
    await addNode(user);
    await waitFor(() => expect(renderedNodeCount()).toBe(1), WIRING_TIMEOUT);
    await createBranch(user, BRANCH_NAME);
    await openBranch(user, BRANCH_NAME);
    await addNode(user);
    await waitFor(() => expect(renderedNodeCount()).toBe(2), WIRING_TIMEOUT);
    return user;
  }

  test('シートと branch はそれぞれのタブで開き、タブを切り替えるとその中身が出る', async () => {
    const user = await fileWithTrunkAndBranch();
    expect(tabLabels()).toEqual([
      `${FILE_NAME} / Sheet 1`,
      `${FILE_NAME} / Sheet 1 (⎇ ${BRANCH_NAME})`,
    ]);

    await user.click(
      screen.getByRole('tab', { name: `${FILE_NAME} / Sheet 1` }),
    );
    await waitFor(() => expect(renderedNodeCount()).toBe(1), WIRING_TIMEOUT);
    await user.click(
      screen.getByRole('tab', {
        name: `${FILE_NAME} / Sheet 1 (⎇ ${BRANCH_NAME})`,
      }),
    );
    await waitFor(() => expect(renderedNodeCount()).toBe(2), WIRING_TIMEOUT);
  });

  test('既に開いているアドレスをサイドバーから開くと、そのタブへ移る (Q2)', async () => {
    const user = await fileWithTrunkAndBranch();

    await user.click(screen.getByRole('button', { name: 'Sheet 1' }));
    await waitFor(() => expect(renderedNodeCount()).toBe(1), WIRING_TIMEOUT);
    expect(tabLabels()).toHaveLength(2);
    expect(selectedTab()?.textContent).toBe(`${FILE_NAME} / Sheet 1`);
  });

  test('File を削除すると、その File を指すタブがすべて閉じる (#476)', async () => {
    const user = await fileWithTrunkAndBranch();
    expect(tabLabels()).toHaveLength(2);

    const [fileDetails] = screen.getAllByRole('button', { name: '詳細' });
    if (!fileDetails) throw new Error('File の詳細が無い');
    await user.click(fileDetails);
    await user.click(
      await screen.findByRole('button', { name: 'File を削除' }),
    );
    const confirm = await screen.findByRole('dialog', {}, WIRING_TIMEOUT);
    await user.click(within(confirm).getByRole('button', { name: '削除' }));

    await waitFor(() => expect(tabLabels()).toEqual([]), WIRING_TIMEOUT);
    // 隣のタブへ移った拍子に、消した File を開き直していない
    expect(document.querySelector('.react-flow')).toBeNull();
  });

  test('タブを閉じると隣のタブの中身が出る', async () => {
    const user = await fileWithTrunkAndBranch();

    await user.click(
      screen.getByRole('button', {
        name: `${FILE_NAME} / Sheet 1 (⎇ ${BRANCH_NAME}) を閉じる`,
      }),
    );
    await waitFor(() => expect(renderedNodeCount()).toBe(1), WIRING_TIMEOUT);
    expect(tabLabels()).toEqual([`${FILE_NAME} / Sheet 1`]);
  });

  test('再読み込みしてもタブが並び、アクティブなタブ (branch) の中身が出る (Q3)', async () => {
    await fileWithTrunkAndBranch();

    cleanup();
    await world.activate('solo');
    render(<App />);
    await waitFor(() => expect(renderedNodeCount()).toBe(2), WIRING_TIMEOUT);
    await screen.findByRole('button', { name: 'commit' }, WIRING_TIMEOUT);
    expect(tabLabels()).toHaveLength(2);
  });

  test('別の File を作ると新しいタブで開き、元の File のタブへ戻れる', async () => {
    const user = await fileWithTrunkAndBranch();
    const OTHER = '別のファイル';

    await createFile(user, OTHER);
    await waitFor(() => expect(renderedNodeCount()).toBe(0), WIRING_TIMEOUT);
    expect(tabLabels()).toEqual([
      `${FILE_NAME} / Sheet 1`,
      `${FILE_NAME} / Sheet 1 (⎇ ${BRANCH_NAME})`,
      `${OTHER} / Sheet 1`,
    ]);

    await user.click(
      screen.getByRole('tab', { name: `${FILE_NAME} / Sheet 1` }),
    );
    await waitFor(() => expect(renderedNodeCount()).toBe(1), WIRING_TIMEOUT);
  });

  test('背後のタブの File も同期を続け、切り替えたときには届いている (Q4)', async () => {
    const OTHER = '別のファイル';
    const { code } = await aliceSharesFileWithBob();

    // bob: 参加し、自分の File も作る。共有の File のタブは背後に回る
    let user = await startOn('bob', BOB);
    await participate(user, code, FILE_NAME);
    await syncNow(user);
    await createFile(user, OTHER);

    // alice: 共有の File にノードを置いて送る
    user = await startOn('alice', ALICE);
    await openFileNamed(user, FILE_NAME);
    await addNode(user);
    await waitFor(() => expect(renderedNodeCount()).toBe(1), WIRING_TIMEOUT);
    await syncNow(user);

    // bob: 自分の File を前に出したまま同期する
    user = await startOn('bob', BOB);
    await waitFor(
      () => expect(selectedTab()?.textContent).toStartWith(OTHER),
      WIRING_TIMEOUT,
    );
    await syncNow(user);

    // **切り替える前に**手元の正典に入っている (開いたときの同期で取りに行ったのではない)
    const shared = world
      .localStore()
      .listFiles()
      .find((f) => f.name === FILE_NAME)?.id as FileId;
    await waitFor(() => {
      const trunk = projectFile(world.localStore().getBatches(shared), shared);
      expect(trunk.sheets[0]?.nodes).toHaveLength(1);
    }, WIRING_TIMEOUT);

    await user.click(
      screen.getByRole('tab', { name: new RegExp(`^${FILE_NAME}`) }),
    );
    await waitFor(() => expect(renderedNodeCount()).toBe(1), WIRING_TIMEOUT);
  });
});

describe('App 結合: ヘッダ (step3 Phase 3 S3-4a)', () => {
  async function soloFileWithOneNode() {
    await world.activate('solo');
    render(<App />);
    const user = userEvent.setup();
    await createFile(user, FILE_NAME);
    await addNode(user);
    await waitFor(() => expect(renderedNodeCount()).toBe(1), WIRING_TIMEOUT);
    return user;
  }
  const header = () => screen.getByRole('toolbar', { name: 'グラフの操作' });

  test('ヘッダの Undo で置いたノードが消え、Redo で戻る', async () => {
    const user = await soloFileWithOneNode();
    await user.click(
      within(header()).getByRole('button', { name: '元に戻す' }),
    );
    await waitFor(() => expect(renderedNodeCount()).toBe(0), WIRING_TIMEOUT);
    await user.click(
      within(header()).getByRole('button', { name: 'やり直す' }),
    );
    await waitFor(() => expect(renderedNodeCount()).toBe(1), WIRING_TIMEOUT);
  });

  test('🏷 を on にしてノードを選ぶと property editor が出て、足したプロパティが op-log に載る', async () => {
    const user = await soloFileWithOneNode();
    await user.click(within(header()).getByTitle('property'));
    selectFirstNode();
    const editor = await screen.findByRole(
      'region',
      { name: 'property' },
      WIRING_TIMEOUT,
    );
    await user.type(
      within(editor).getByLabelText('追加する property の名前'),
      'owner',
    );
    await user.type(
      within(editor).getByLabelText('追加する property の値'),
      'alice',
    );
    await user.click(within(editor).getByRole('button', { name: '追加' }));

    const fileId = world.localStore().listFiles()[0]?.id as FileId;
    await waitFor(() => {
      const file = projectFile(world.localStore().getBatches(fileId), fileId);
      expect(file.sheets[0]?.nodes[0]?.properties).toEqual({ owner: 'alice' });
    }, WIRING_TIMEOUT);
  });

  test('検索の窓は、別の view (タブ) へ移ると閉じる', async () => {
    const user = await soloFileWithOneNode();
    await user.click(screen.getByText('+ Sheet を追加'));
    await screen.findByRole('button', { name: 'Sheet 2' }, WIRING_TIMEOUT);
    await user.click(within(header()).getByTitle('この Sheet を検索'));
    await screen.findByRole('region', { name: '検索' });

    await user.click(
      screen.getByRole('tab', { name: `${FILE_NAME} / Sheet 1` }),
    );
    await waitFor(() => expect(renderedNodeCount()).toBe(1), WIRING_TIMEOUT);
    // 要素そのものを toBeNull に渡さない — 落ちたとき bun が DOM 全体を差分に出そうとして膨れる
    expect(screen.queryByRole('region', { name: '検索' }) === null).toBe(true);
  });
});

describe('App 結合: 右サイドバー (step3 Phase 3 S3-4b)', () => {
  test('右サイドバーの property editor で足したプロパティが op-log に載り、ボディ内のものにも出る', async () => {
    await world.activate('solo');
    render(<App />);
    const user = userEvent.setup();
    await createFile(user, FILE_NAME);
    await addNode(user);
    await waitFor(() => expect(renderedNodeCount()).toBe(1), WIRING_TIMEOUT);

    await user.click(
      screen.getByRole('button', { name: '右サイドバーを広げる' }),
    );
    selectFirstNode();
    const docked = await screen.findByRole(
      'region',
      { name: '詳細の property' },
      WIRING_TIMEOUT,
    );
    await user.type(
      within(docked).getByLabelText('追加する property の名前'),
      'owner',
    );
    await user.type(
      within(docked).getByLabelText('追加する property の値'),
      'alice',
    );
    await user.click(within(docked).getByRole('button', { name: '追加' }));

    const fileId = world.localStore().listFiles()[0]?.id as FileId;
    await waitFor(() => {
      const file = projectFile(world.localStore().getBatches(fileId), fileId);
      expect(file.sheets[0]?.nodes[0]?.properties).toEqual({ owner: 'alice' });
    }, WIRING_TIMEOUT);

    // 併用: ボディ内の property editor も同じ選択の同じ値を出す
    await user.click(
      within(screen.getByRole('toolbar', { name: 'グラフの操作' })).getByTitle(
        'property',
      ),
    );
    const floating = await screen.findByRole('region', { name: 'property' });
    await waitFor(
      () =>
        expect(within(floating).getByLabelText('owner の値')).toHaveProperty(
          'value',
          'alice',
        ),
      WIRING_TIMEOUT,
    );
  });
});

describe('App 結合: 別のタブで開く明示の操作 (step3 Phase 3 S3-4c)', () => {
  const tabLabels = () =>
    screen.queryAllByRole('tab').map((t) => t.textContent ?? '');

  /** ⌘ を押しながら押す (Ctrl も同じ扱い。どちらか片方を見れば足りる) */
  async function metaClick(
    user: ReturnType<typeof userEvent.setup>,
    el: Element,
  ) {
    await user.keyboard('{Meta>}');
    await user.click(el);
    await user.keyboard('{/Meta}');
  }

  test('⌘ を押しながらシートを選ぶと、同じアドレスでも新しいタブで開く (Q2)', async () => {
    await world.activate('solo');
    render(<App />);
    const user = userEvent.setup();
    await createFile(user, FILE_NAME);
    expect(tabLabels()).toEqual([`${FILE_NAME} / Sheet 1`]);

    await metaClick(user, screen.getByRole('button', { name: 'Sheet 1' }));
    await waitFor(
      () =>
        expect(tabLabels()).toEqual([
          `${FILE_NAME} / Sheet 1`,
          `${FILE_NAME} / Sheet 1`,
        ]),
      WIRING_TIMEOUT,
    );
    // 押さずに選ぶと、これまでどおり既存のタブへ移る (増えない)
    await user.click(screen.getByRole('button', { name: 'Sheet 1' }));
    expect(tabLabels()).toHaveLength(2);
  });

  test('⌘ を押しながら開いている branch を選ぶと、trunk に戻らずその branch を別のタブで開く', async () => {
    await world.activate('solo');
    render(<App />);
    const user = userEvent.setup();
    await createFile(user, FILE_NAME);
    await createBranch(user, BRANCH_NAME);
    await openBranch(user, BRANCH_NAME);

    // 文字で引くと、ヘッダの branch の状態 (⎇ b1) にも当たる。サイドバーの行はボタンである
    await metaClick(
      user,
      screen.getByRole('button', { name: branchLabel(BRANCH_NAME) }),
    );
    await waitFor(
      () =>
        expect(
          tabLabels().filter((l) => l.endsWith(`(⎇ ${BRANCH_NAME})`)),
        ).toHaveLength(2),
      WIRING_TIMEOUT,
    );
    await screen.findByRole('button', { name: 'commit' }, WIRING_TIMEOUT);
  });
});

describe('App 結合: multiple モード (step3 Phase 3 S3-5)', () => {
  const TRUNK_LABEL = `${FILE_NAME} / Sheet 1`;
  const BRANCH_LABEL = `${TRUNK_LABEL} (⎇ ${BRANCH_NAME})`;
  /** pane の中に描かれているノードの数 */
  const nodesInPane = (label: string) =>
    screen
      .getByRole('region', { name: `pane: ${label}` })
      .querySelectorAll('.react-flow__node').length;

  beforeEach(() => {
    // 開発用の入口を開ける (Q6: 利用者の入口は作らない)。`devPanesEnabled` は描画のたびに読む
    process.env.VITE_DEV_PANES = 'true';
  });
  afterEach(() => {
    delete process.env.VITE_DEV_PANES;
  });

  /** trunk に 1 つ、branch b1 に 1 つ足して commit し、b1 のタブに trunk を並べる */
  async function branchBesideTrunk() {
    await world.activate('solo');
    render(<App />);
    const user = userEvent.setup();
    await createFile(user, FILE_NAME);
    await addNode(user);
    await waitFor(() => expect(renderedNodeCount()).toBe(1), WIRING_TIMEOUT);
    await createBranch(user, BRANCH_NAME);
    await openBranch(user, BRANCH_NAME);
    await addNode(user);
    await waitFor(() => expect(renderedNodeCount()).toBe(2), WIRING_TIMEOUT);
    await commitBranch(user, '案');

    await user.click(screen.getByTitle('並べる (開発用)'));
    await user.click(screen.getByRole('menuitem', { name: TRUNK_LABEL }));
    await screen.findByRole('region', { name: `pane: ${TRUNK_LABEL}` });
    return user;
  }

  test('他のタブを並べると、アクティブな pane は編集のまま、並べた pane はその姿を見せる', async () => {
    await branchBesideTrunk();
    await waitFor(() => {
      expect(nodesInPane(BRANCH_LABEL)).toBe(2);
      expect(nodesInPane(TRUNK_LABEL)).toBe(1);
    }, WIRING_TIMEOUT);
    // ヘッダの branch の操作は、アクティブな pane (b1) を対象にしている
    expect(screen.getByRole('button', { name: 'commit' })).toBeTruthy();
  });

  test('アクティブな pane で merge すると、並べた trunk の pane が読み直して merge 後の姿になる', async () => {
    const user = await branchBesideTrunk();
    await waitFor(
      () => expect(nodesInPane(TRUNK_LABEL)).toBe(1),
      WIRING_TIMEOUT,
    );
    await mergeOpenBranch(user, '取り込む');
    // 同じタブの中の書き込みの知らせ (BroadcastChannel は送り手自身に届かない) で読み直す
    await waitFor(
      () => expect(nodesInPane(TRUNK_LABEL)).toBe(2),
      WIRING_TIMEOUT,
    );
  });

  test('前に出すとアクティブが入れ替わり、pane を閉じると single に戻る', async () => {
    const user = await branchBesideTrunk();
    const trunkPane = screen.getByRole('region', {
      name: `pane: ${TRUNK_LABEL}`,
    });
    await user.click(
      within(trunkPane).getByRole('button', { name: '前に出す' }),
    );
    // 画面の仕組みが trunk へ移る: branch の操作がヘッダから消え、b1 は見るだけになる
    await waitFor(
      () =>
        expect(screen.queryByRole('button', { name: 'commit' }) === null).toBe(
          true,
        ),
      WIRING_TIMEOUT,
    );
    await waitFor(() => {
      expect(nodesInPane(TRUNK_LABEL)).toBe(1);
      expect(nodesInPane(BRANCH_LABEL)).toBe(2);
    }, WIRING_TIMEOUT);

    await user.click(
      screen.getByRole('button', { name: `${BRANCH_LABEL} の pane を閉じる` }),
    );
    await waitFor(
      () =>
        expect(
          screen.queryByRole('region', { name: `pane: ${TRUNK_LABEL}` }) ===
            null,
        ).toBe(true),
      WIRING_TIMEOUT,
    );
    expect(renderedNodeCount()).toBe(1);
  });

  test('開発用の入口が閉じていれば「⧉」は出ない (利用者の入口は作らない, Q6)', async () => {
    delete process.env.VITE_DEV_PANES;
    await world.activate('solo');
    render(<App />);
    const user = userEvent.setup();
    await createFile(user, FILE_NAME);
    expect(screen.queryByTitle('並べる (開発用)') === null).toBe(true);
  });
});

describe('App 結合: template graph (step3 Phase 4 S4-1b)', () => {
  /** 開いている File の中の、種別 template のシート */
  const templateSheetOf = (fileId: FileId) =>
    projectFile(world.localStore().getBatches(fileId), fileId).sheets.find(
      (s) => sheetKindOf(s) === TEMPLATE_SHEET_KIND,
    );

  test('template graph の label の node が、当てたシートの種類のメニューに出て、作った node は種別を持つ (既定値は写さない)', async () => {
    await world.activate('solo');
    render(<App />);
    const user = userEvent.setup();
    await createFile(user, FILE_NAME);

    // template graph を作る。branch は切れない (「+ branch」が出ない)
    await user.click(
      screen.getByRole('button', { name: 'template 付きで Sheet を追加' }),
    );
    await user.click(screen.getByRole('button', { name: '+ template graph' }));
    await screen.findByTitle('template graph', {}, WIRING_TIMEOUT);
    expect(screen.queryByRole('button', { name: '+ branch' }) === null).toBe(
      true,
    );

    // template graph に「主張」(既定値 owner = '') を置く。文字の入力は React Flow の中で扱いにくいので、
    // 別のタブが書いたものとして正典に入れて知らせる (S2-4 と同じ手)
    const store = world.localStore();
    const fileId = store.listFiles()[0]?.id as FileId;
    const templateSheet = templateSheetOf(fileId);
    if (!templateSheet) throw new Error('template graph が正典に無い');
    const claim = crypto.randomUUID() as NodeId;
    store.appendBatches(fileId, [
      {
        id: crypto.randomUUID() as Batch['id'],
        actor: `${LOCAL_TEST_ACTOR}#other-tab`,
        clock: 1000,
        seq: 1,
        deps: {},
        timestamp: Date.now(),
        sheetId: templateSheet.id,
        ops: [
          { kind: 'node.add', target: claim, content: '結論' },
          { kind: 'node.setLabel', target: claim, label: '主張' },
          { kind: 'node.setProperty', target: claim, name: 'owner', value: '' },
        ],
      },
    ]);
    const channel = new BroadcastChannel(LOCAL_CHANGES_CHANNEL);
    channel.postMessage({ fileId });
    channel.close();
    await waitFor(() => expect(renderedNodeCount()).toBe(1), WIRING_TIMEOUT);

    // 当ててシートを足す (Q7: チェックボックスのダイアログ)
    await user.click(screen.getByText('+ Sheet を追加'));
    const dialog = await screen.findByRole('dialog', { name: 'Sheet を追加' });
    await user.click(within(dialog).getByRole('checkbox'));
    await user.click(
      within(dialog).getByRole('button', { name: 'Sheet を追加' }),
    );
    await waitFor(() => expect(renderedNodeCount()).toBe(0), WIRING_TIMEOUT);

    // 種類のメニューに「主張」が出て、作った node は種別・label・既定値を持つ
    await addNode(user, '主張');
    await waitFor(() => {
      const applied = projectFile(store.getBatches(fileId), fileId).sheets.find(
        (s) => s.templateIds?.length,
      );
      const node = applied?.nodes[0];
      expect(node?.label).toBe('主張');
      // 既定値は写さない (読むときに補う、template-update K12)。node が持つのは種別だけ
      const templateId = templateIdOf(templateSheet.id);
      expect(node?.properties).toEqual({
        [kindPropertyOf(templateId)]: claim,
      });
    }, WIRING_TIMEOUT);
  });

  test('Toulmin model を追加すると種から template graph ができ、当てたシートで Toulmin の種類を使える (Q1)', async () => {
    await world.activate('solo');
    render(<App />);
    const user = userEvent.setup();
    await createFile(user, FILE_NAME);

    await user.click(
      screen.getByRole('button', { name: 'template 付きで Sheet を追加' }),
    );
    await user.click(
      screen.getByRole('button', { name: '+ Toulmin model を追加' }),
    );
    // 種の 5 つの種類が node として並ぶ (ふつうの template graph として描かれる)
    await waitFor(() => expect(renderedNodeCount()).toBe(5), WIRING_TIMEOUT);
    await screen.findByTitle('template graph', {}, WIRING_TIMEOUT);

    await user.click(screen.getByText('+ Sheet を追加'));
    const dialog = await screen.findByRole('dialog', { name: 'Sheet を追加' });
    await user.click(
      within(dialog).getByRole('checkbox', { name: 'Toulmin model' }),
    );
    await user.click(
      within(dialog).getByRole('button', { name: 'Sheet を追加' }),
    );
    await waitFor(() => expect(renderedNodeCount()).toBe(0), WIRING_TIMEOUT);

    await addNode(user, '主張');
    const store = world.localStore();
    const fileId = store.listFiles()[0]?.id as FileId;
    await waitFor(() => {
      const file = projectFile(store.getBatches(fileId), fileId);
      const toulmin = file.sheets.find(
        (s) => sheetKindOf(s) === TEMPLATE_SHEET_KIND,
      );
      const applied = file.sheets.find((s) => s.templateIds?.length);
      const claim = toulmin?.nodes.find((n) => n.label === '主張');
      const node = applied?.nodes[0];
      // 種類の id は複製された template graph の node の id、名前空間はその template graph
      expect(node?.label).toBe('主張');
      expect(
        node?.properties?.[kindPropertyOf(templateIdOf(toulmin?.id ?? ''))],
      ).toBe(claim?.id);
    }, WIRING_TIMEOUT);
  });
});

describe('App 結合: 種類の名前を見る人の言語で出す (#356)', () => {
  afterEach(() => setLocale('ja'));

  test('日本語で複製した Toulmin の「主張」は、英語の参加者には Claim と出る。保存されている label は変わらない', async () => {
    await world.activate('solo');
    render(<App />);
    const user = userEvent.setup();
    await createFile(user, FILE_NAME);

    await user.click(
      screen.getByRole('button', { name: 'template 付きで Sheet を追加' }),
    );
    await user.click(
      screen.getByRole('button', { name: '+ Toulmin model を追加' }),
    );
    await waitFor(() => expect(renderedNodeCount()).toBe(5), WIRING_TIMEOUT);
    await user.click(screen.getByText('+ Sheet を追加'));
    const dialog = await screen.findByRole('dialog', { name: 'Sheet を追加' });
    await user.click(
      within(dialog).getByRole('checkbox', { name: 'Toulmin model' }),
    );
    await user.click(
      within(dialog).getByRole('button', { name: 'Sheet を追加' }),
    );
    await waitFor(() => expect(renderedNodeCount()).toBe(0), WIRING_TIMEOUT);
    await addNode(user, '主張');

    const chip = () =>
      document.querySelector('.react-flow__node [data-node-label]')
        ?.textContent;
    await waitFor(() => expect(chip()).toBe('主張'), WIRING_TIMEOUT);

    act(() => setLocale('en'));
    await waitFor(() => expect(chip()).toBe('Claim'), WIRING_TIMEOUT);

    // 訳すのは表示だけ。op-log の label は種類の名前 (複製した人の言語) のまま
    const store = world.localStore();
    const fileId = store.listFiles()[0]?.id as FileId;
    const applied = projectFile(store.getBatches(fileId), fileId).sheets.find(
      (s) => s.templateIds?.length,
    );
    expect(applied?.nodes[0]?.label).toBe('主張');
  });
});

describe('App 結合: 既にあるシートに template を後から当てる (#355)', () => {
  /**
   * サイドバーの、そのシートの行の「詳細」(…) を開く。行は本文がシートの名前に一致するボタンで探す
   * (template graph の行は種別の印の分だけ accessible name がずれる)
   */
  async function openSheetDetails(
    user: ReturnType<typeof userEvent.setup>,
    name: string,
  ) {
    const row = screen
      .getAllByRole('button')
      .find((b) => b.textContent === name)?.parentElement;
    if (!row) throw new Error(`シート「${name}」の行が無い`);
    await user.click(within(row).getByRole('button', { name: '詳細' }));
  }

  test('sheet の「…」から Toulmin model を当てると、そのシートで Toulmin の種類を使える。当てた後は入口が消える', async () => {
    await world.activate('solo');
    render(<App />);
    const user = userEvent.setup();
    await createFile(user, FILE_NAME);

    // template graph が無いうちは入口を出さない
    await openSheetDetails(user, 'Sheet 1');
    expect(
      screen.queryByRole('button', { name: 'template を当てる' }) === null,
    ).toBe(true);
    await user.keyboard('{Escape}');

    await user.click(
      screen.getByRole('button', { name: 'template 付きで Sheet を追加' }),
    );
    await user.click(
      screen.getByRole('button', { name: '+ Toulmin model を追加' }),
    );
    await waitFor(() => expect(renderedNodeCount()).toBe(5), WIRING_TIMEOUT);

    // template graph のシート自身には当てない
    await openSheetDetails(user, 'Toulmin model');
    expect(
      screen.queryByRole('button', { name: 'template を当てる' }) === null,
    ).toBe(true);
    await user.keyboard('{Escape}');

    // 既にある Sheet 1 を開き、「…」から当てる
    await user.click(screen.getByRole('button', { name: 'Sheet 1' }));
    await waitFor(() => expect(renderedNodeCount()).toBe(0), WIRING_TIMEOUT);
    await openSheetDetails(user, 'Sheet 1');
    await user.click(screen.getByRole('button', { name: 'template を当てる' }));
    const dialog = await screen.findByRole('dialog', {
      name: 'template を当てる',
    });
    const submit = within(dialog).getByRole('button', { name: '当てる' });
    // 何も選ばなければ当てられない
    expect((submit as HTMLButtonElement).disabled).toBe(true);
    await user.click(
      within(dialog).getByRole('checkbox', { name: 'Toulmin model' }),
    );
    await user.click(submit);

    // 種類のメニューに Toulmin の「主張」が出て、作った node は種別を持つ
    await addNode(user, '主張');
    const store = world.localStore();
    const fileId = store.listFiles()[0]?.id as FileId;
    await waitFor(() => {
      const file = projectFile(store.getBatches(fileId), fileId);
      const toulmin = file.sheets.find(
        (s) => sheetKindOf(s) === TEMPLATE_SHEET_KIND,
      );
      const sheet1 = file.sheets.find((s) => s.name === 'Sheet 1');
      const claim = toulmin?.nodes.find((n) => n.label === '主張');
      const node = sheet1?.nodes[0];
      // 作るときの template は無く、後から当てたものだけがある
      expect(sheet1?.templateIds).toBeUndefined();
      expect(node?.label).toBe('主張');
      expect(
        node?.properties?.[kindPropertyOf(templateIdOf(toulmin?.id ?? ''))],
      ).toBe(claim?.id);
    }, WIRING_TIMEOUT);

    // 当たっているものは候補に出ないので、当てられるものが無くなった Sheet 1 には入口が無い
    await openSheetDetails(user, 'Sheet 1');
    expect(
      screen.queryByRole('button', { name: 'template を当てる' }) === null,
    ).toBe(true);
  });
});

describe('App 結合: 当てた template の新しい版 (template-update D2・D3)', () => {
  /** サイドバーの、そのシートの行の「詳細」(…) を開く (#355 の describe と同じ) */
  async function openSheetDetails(
    user: ReturnType<typeof userEvent.setup>,
    name: string,
  ) {
    const row = screen
      .getAllByRole('button')
      .find((b) => b.textContent === name)?.parentElement;
    if (!row) throw new Error(`シート「${name}」の行が無い`);
    await user.click(within(row).getByRole('button', { name: '詳細' }));
  }
  const PULL = '「Toulmin model」を最新の版にする';
  /** 右下の template の版の通知の欄 */
  const templateRegion = () =>
    screen.queryByRole('status', { name: 'template の版' });
  /** 「出ない」ことを見る前に、通知の読み直しが終わるのを待つ */
  const settle = () => new Promise((r) => setTimeout(r, 600));

  /** Toulmin model を追加し、それを作るときに当てた Sheet を足す */
  async function setupApplied() {
    await world.activate('solo');
    render(<App />);
    const user = userEvent.setup();
    await createFile(user, FILE_NAME);
    await user.click(
      screen.getByRole('button', { name: 'template 付きで Sheet を追加' }),
    );
    await user.click(
      screen.getByRole('button', { name: '+ Toulmin model を追加' }),
    );
    await waitFor(() => expect(renderedNodeCount()).toBe(5), WIRING_TIMEOUT);
    await user.click(screen.getByText('+ Sheet を追加'));
    const dialog = await screen.findByRole('dialog', { name: 'Sheet を追加' });
    await user.click(
      within(dialog).getByRole('checkbox', { name: 'Toulmin model' }),
    );
    await user.click(
      within(dialog).getByRole('button', { name: 'Sheet を追加' }),
    );
    await waitFor(() => expect(renderedNodeCount()).toBe(0), WIRING_TIMEOUT);
    const store = world.localStore();
    const fileId = store.listFiles()[0]?.id as FileId;
    const applied = () =>
      projectFile(store.getBatches(fileId), fileId).sheets.find(
        (s) => s.templateIds?.length,
      );
    const toulmin = projectFile(store.getBatches(fileId), fileId).sheets.find(
      (s) => sheetKindOf(s) === TEMPLATE_SHEET_KIND,
    );
    if (!toulmin) throw new Error('template graph が正典に無い');
    let seq = 0;
    /** template graph への op を、別のタブが書いたものとして正典に入れて知らせる */
    const writeElsewhere = (ops: Op[], sheetId?: SheetId) => {
      seq += 1;
      store.appendBatches(fileId, [
        {
          id: crypto.randomUUID() as Batch['id'],
          actor: `${LOCAL_TEST_ACTOR}#other-tab`,
          clock: 1000 + seq,
          seq,
          deps: {},
          timestamp: Date.now(),
          ...(sheetId && { sheetId }),
          ops,
        },
      ]);
      const channel = new BroadcastChannel(LOCAL_CHANGES_CHANNEL);
      channel.postMessage({ fileId });
      channel.close();
    };
    /** template graph に種類を 1 つ足す */
    const addKind = (label: string) => {
      const id = crypto.randomUUID() as NodeId;
      writeElsewhere(
        [
          { kind: 'node.add', target: id, content: '' },
          { kind: 'node.setLabel', target: id, label },
        ],
        toulmin.id,
      );
      return id;
    };
    return {
      user,
      applied,
      appliedName: applied()?.name ?? '',
      toulmin,
      addKind,
      writeElsewhere,
    };
  }

  test('D2: template graph を直すと「…」に入口が出て、押すと新しい種類が使える。入口は消える', async () => {
    const { user, applied, appliedName, toulmin, addKind } =
      await setupApplied();

    // 当てたばかりなので入口は無い (開いて読み終えるのを待ってから見る)
    await openSheetDetails(user, appliedName);
    await new Promise((r) => setTimeout(r, 200));
    expect(screen.queryByRole('button', { name: PULL }) === null).toBe(true);
    await user.keyboard('{Escape}');

    const rebuttal = addKind('反証');

    // 「…」に入口が出る。押すと、作るときの template でもプロパティに書く (K3)
    await waitFor(async () => {
      await openSheetDetails(user, appliedName);
      await screen.findByRole('button', { name: PULL }, { timeout: 500 });
    }, WIRING_TIMEOUT);
    await user.click(screen.getByRole('button', { name: PULL }));
    await waitFor(() => {
      expect(
        applied()?.properties?.[appliedTemplatePropertyOf(toulmin.id)],
      ).toBeDefined();
    }, WIRING_TIMEOUT);

    // 新しい種類がメニューに出て、作った node は種別を持つ
    await addNode(user, '反証');
    await waitFor(() => {
      const node = applied()?.nodes[0];
      expect(node?.label).toBe('反証');
      expect(node?.properties?.[kindPropertyOf(templateIdOf(toulmin.id))]).toBe(
        rebuttal,
      );
    }, WIRING_TIMEOUT);

    // 最新になったので入口は消える
    await openSheetDetails(user, appliedName);
    await new Promise((r) => setTimeout(r, 200));
    expect(screen.queryByRole('button', { name: PULL }) === null).toBe(true);
  });

  test('D3: 新しい版を右下に知らせ、そこから最新の版にすると通知は消える', async () => {
    const { user, applied, appliedName, toulmin, addKind } =
      await setupApplied();
    await settle();
    expect(templateRegion()).toBeNull();

    addKind('反証');
    const region = await screen.findByRole(
      'status',
      { name: 'template の版' },
      WIRING_TIMEOUT,
    );
    expect(region.textContent).toContain(
      `「${appliedName}」に当てた「Toulmin model」に新しい版があります`,
    );
    await user.click(
      within(region).getByRole('button', { name: '最新の版にする' }),
    );
    // 先に普通に待つ: waitFor で待つ間は、この直前に積まれた通知の state の更新が描かれなかった
    // (state は 1 秒ほどで空になっていたのに、描かれたのは waitFor の時間切れの後。bun + act の環境で観測)
    await settle();
    await waitFor(() => {
      expect(
        applied()?.properties?.[appliedTemplatePropertyOf(toulmin.id)],
      ).toBeDefined();
      expect(templateRegion()).toBeNull();
    }, WIRING_TIMEOUT);
  });

  test('D3: 閉じた通知は、template graph がさらに変わるまで出ない', async () => {
    const { user, appliedName, addKind } = await setupApplied();
    addKind('反証');
    await screen.findByRole(
      'status',
      { name: 'template の版' },
      WIRING_TIMEOUT,
    );
    await user.click(
      screen.getByRole('button', {
        name: `「${appliedName}」の「Toulmin model」の知らせを閉じる`,
      }),
    );
    expect(templateRegion()).toBeNull();

    // 関係のない編集 (別の Sheet) では読み直しても出ない
    await user.click(screen.getByRole('button', { name: 'Sheet 1' }));
    await settle();
    expect(templateRegion()).toBeNull();

    // template graph がさらに変われば、また出る
    addKind('限定');
    await screen.findByRole(
      'status',
      { name: 'template の版' },
      WIRING_TIMEOUT,
    );
  });

  test('D4: template graph で種類の名前を変えて最新の版にすると、既にある node の表示も新しい名前になる', async () => {
    // 訳を持たない template graph で見る。Toulmin の種は言語ごとの訳 (`label:ja`) を持ち、日本語では訳が勝つ。
    // ここでは名前を op で直に変えるので、画面の編集が訳も書き換える所 (`renamedTranslation`) は通らない
    await world.activate('solo');
    render(<App />);
    const user = userEvent.setup();
    await createFile(user, FILE_NAME);
    await user.click(
      screen.getByRole('button', { name: 'template 付きで Sheet を追加' }),
    );
    await user.click(screen.getByRole('button', { name: '+ template graph' }));
    await screen.findByTitle('template graph', {}, WIRING_TIMEOUT);
    const store = world.localStore();
    const fileId = store.listFiles()[0]?.id as FileId;
    const file = () => projectFile(store.getBatches(fileId), fileId);
    const templateSheet = file().sheets.find(
      (s) => sheetKindOf(s) === TEMPLATE_SHEET_KIND,
    );
    if (!templateSheet) throw new Error('template graph が正典に無い');
    const claim = crypto.randomUUID() as NodeId;
    let seq = 0;
    const writeElsewhere = (ops: Op[]) => {
      seq += 1;
      store.appendBatches(fileId, [
        {
          id: crypto.randomUUID() as Batch['id'],
          actor: `${LOCAL_TEST_ACTOR}#other-tab`,
          clock: 1000 + seq,
          seq,
          deps: {},
          timestamp: Date.now(),
          sheetId: templateSheet.id,
          ops,
        },
      ]);
      const channel = new BroadcastChannel(LOCAL_CHANGES_CHANNEL);
      channel.postMessage({ fileId });
      channel.close();
    };
    writeElsewhere([
      { kind: 'node.add', target: claim, content: '' },
      { kind: 'node.setLabel', target: claim, label: '主張' },
    ]);
    await waitFor(() => expect(renderedNodeCount()).toBe(1), WIRING_TIMEOUT);

    // 当てて Sheet を足し、「主張」の node を作る
    await user.click(screen.getByText('+ Sheet を追加'));
    const dialog = await screen.findByRole('dialog', { name: 'Sheet を追加' });
    await user.click(within(dialog).getByRole('checkbox'));
    await user.click(
      within(dialog).getByRole('button', { name: 'Sheet を追加' }),
    );
    await waitFor(() => expect(renderedNodeCount()).toBe(0), WIRING_TIMEOUT);
    await addNode(user, '主張');
    const chip = () =>
      document.querySelector('.react-flow__node [data-node-label]')
        ?.textContent;
    await waitFor(() => expect(chip()).toBe('主張'), WIRING_TIMEOUT);

    // template graph で名前を変える。最新の版にするまでは、当てた版の名前のまま
    writeElsewhere([{ kind: 'node.setLabel', target: claim, label: '結論' }]);
    const region = await screen.findByRole(
      'status',
      { name: 'template の版' },
      WIRING_TIMEOUT,
    );
    expect(chip()).toBe('主張');
    await user.click(
      within(region).getByRole('button', { name: '最新の版にする' }),
    );
    await settle();
    await waitFor(() => expect(chip()).toBe('結論'), WIRING_TIMEOUT);
    // 変わるのは表示だけ。op-log の label は作ったときの名前のまま
    const applied = file().sheets.find((s) => s.templateIds?.length);
    expect(applied?.nodes[0]?.label).toBe('主張');
  });

  test('D5: template graph から edge の種類を消して最新の版にしても、既にある edge は消さない (印は単体で見る)', async () => {
    await world.activate('solo');
    render(<App />);
    const user = userEvent.setup();
    await createFile(user, FILE_NAME);
    await user.click(
      screen.getByRole('button', { name: 'template 付きで Sheet を追加' }),
    );
    await user.click(screen.getByRole('button', { name: '+ template graph' }));
    await screen.findByTitle('template graph', {}, WIRING_TIMEOUT);
    const store = world.localStore();
    const fileId = store.listFiles()[0]?.id as FileId;
    const file = () => projectFile(store.getBatches(fileId), fileId);
    const templateSheet = file().sheets.find(
      (s) => sheetKindOf(s) === TEMPLATE_SHEET_KIND,
    );
    if (!templateSheet) throw new Error('template graph が正典に無い');
    let seq = 0;
    const writeElsewhere = (sheetId: SheetId, ops: Op[]) => {
      seq += 1;
      store.appendBatches(fileId, [
        {
          id: crypto.randomUUID() as Batch['id'],
          actor: `${LOCAL_TEST_ACTOR}#other-tab`,
          clock: 1000 + seq,
          seq,
          deps: {},
          timestamp: Date.now(),
          sheetId,
          ops,
        },
      ]);
      const channel = new BroadcastChannel(LOCAL_CHANGES_CHANNEL);
      channel.postMessage({ fileId });
      channel.close();
    };
    // template graph: 根拠 --支える--> 主張
    const [claim, ground, supports] = [
      crypto.randomUUID() as NodeId,
      crypto.randomUUID() as NodeId,
      crypto.randomUUID() as EdgeId,
    ];
    writeElsewhere(templateSheet.id, [
      { kind: 'node.add', target: claim, content: '' },
      { kind: 'node.setLabel', target: claim, label: '主張' },
      { kind: 'node.add', target: ground, content: '' },
      { kind: 'node.setLabel', target: ground, label: '根拠' },
      {
        kind: 'edge.add',
        target: supports,
        source: ground,
        dest: claim,
        label: '支える',
      },
    ]);
    await waitFor(() => expect(renderedNodeCount()).toBe(2), WIRING_TIMEOUT);

    // 当てた Sheet に、種類を持つ node 2 つと「支える」の edge を置く
    await user.click(screen.getByText('+ Sheet を追加'));
    const dialog = await screen.findByRole('dialog', { name: 'Sheet を追加' });
    await user.click(within(dialog).getByRole('checkbox'));
    await user.click(
      within(dialog).getByRole('button', { name: 'Sheet を追加' }),
    );
    await waitFor(() => expect(renderedNodeCount()).toBe(0), WIRING_TIMEOUT);
    const applied = () => file().sheets.find((s) => s.templateIds?.length);
    const appliedId = applied()?.id;
    if (!appliedId) throw new Error('当てた Sheet が無い');
    const kindProperty = kindPropertyOf(templateIdOf(templateSheet.id));
    const [a, b, e] = [
      crypto.randomUUID() as NodeId,
      crypto.randomUUID() as NodeId,
      crypto.randomUUID() as EdgeId,
    ];
    writeElsewhere(appliedId, [
      { kind: 'node.add', target: a, content: 'データ' },
      { kind: 'node.setLabel', target: a, label: '根拠' },
      {
        kind: 'node.setProperty',
        target: a,
        name: kindProperty,
        value: ground,
      },
      { kind: 'node.add', target: b, content: '結論' },
      { kind: 'node.setLabel', target: b, label: '主張' },
      { kind: 'node.setProperty', target: b, name: kindProperty, value: claim },
      {
        kind: 'edge.add',
        target: e,
        source: a,
        dest: b,
        label: '支える',
        properties: { [kindProperty]: supports },
      },
    ]);
    await waitFor(() => expect(renderedNodeCount()).toBe(2), WIRING_TIMEOUT);

    // template graph から「支える」を消して、最新の版にする
    writeElsewhere(templateSheet.id, [
      { kind: 'edge.remove', target: supports },
    ]);
    const region = await screen.findByRole(
      'status',
      { name: 'template の版' },
      WIRING_TIMEOUT,
    );
    await user.click(
      within(region).getByRole('button', { name: '最新の版にする' }),
    );
    await settle();
    await waitFor(() => expect(templateRegion()).toBeNull(), WIRING_TIMEOUT);
    // 消しも置き換えもしない (K2)。印は happy-dom では edge が描かれないので単体で見る
    // (`graph/templateEdge.test.ts`・`EditableLabelEdge.mock-test.tsx`)
    const edgeNow = applied()?.edges.find((x) => x.id === e);
    expect(edgeNow?.label).toBe('支える');
    expect(edgeNow?.properties?.[kindProperty]).toBe(supports);
  });

  test('D6: 後から当てた template は「…」から外せる。作るときに当てたものには入口が無い', async () => {
    const { user, appliedName } = await setupApplied();
    const DETACH = '「Toulmin model」を外す';

    // 作るときに当てたものは外せない
    await openSheetDetails(user, appliedName);
    expect(screen.queryByRole('button', { name: DETACH }) === null).toBe(true);
    await user.keyboard('{Escape}');

    // Sheet 1 に後から当てると、外す入口が出る
    await user.click(screen.getByRole('button', { name: 'Sheet 1' }));
    await openSheetDetails(user, 'Sheet 1');
    await user.click(screen.getByRole('button', { name: 'template を当てる' }));
    const dialog = await screen.findByRole('dialog', {
      name: 'template を当てる',
    });
    await user.click(
      within(dialog).getByRole('checkbox', { name: 'Toulmin model' }),
    );
    await user.click(within(dialog).getByRole('button', { name: '当てる' }));
    const store = world.localStore();
    const fileId = store.listFiles()[0]?.id as FileId;
    const sheet1 = () =>
      projectFile(store.getBatches(fileId), fileId).sheets.find(
        (s) => s.name === 'Sheet 1',
      );
    await waitFor(
      () => expect(sheet1()?.properties).toBeDefined(),
      WIRING_TIMEOUT,
    );
    await openSheetDetails(user, 'Sheet 1');
    await user.click(await screen.findByRole('button', { name: DETACH }));

    // 外すとプロパティが消え、また当てられるようになる
    await waitFor(
      () => expect(sheet1()?.properties).toBeUndefined(),
      WIRING_TIMEOUT,
    );
    await openSheetDetails(user, 'Sheet 1');
    expect(screen.queryByRole('button', { name: DETACH }) === null).toBe(true);
    expect(
      screen.getByRole('button', { name: 'template を当てる' }),
    ).toBeDefined();
  });

  test('D3: template graph を削除すると、削除を知らせる (pull の入口は無い)', async () => {
    const { toulmin, appliedName, writeElsewhere } = await setupApplied();
    writeElsewhere([{ kind: 'sheet.remove', target: toulmin.id }]);
    const region = await screen.findByRole(
      'status',
      { name: 'template の版' },
      WIRING_TIMEOUT,
    );
    expect(region.textContent).toContain(
      `「${appliedName}」に当てた「Toulmin model」は削除されました`,
    );
    expect(
      within(region).queryByRole('button', { name: '最新の版にする' }) === null,
    ).toBe(true);
  });
});

describe('App 結合: metagraph (step3 Phase 4 S4-2b)', () => {
  /** graph node (導出 node) の DOM。本文 (= シートの名前) で探す */
  const graphNode = (name: string) => {
    const node = [...document.querySelectorAll('.react-flow__node')].find((n) =>
      n.textContent?.includes(name),
    );
    if (!node) throw new Error(`graph node「${name}」が描かれていない`);
    return node as HTMLElement;
  };
  const sheetNames = () => {
    const store = world.localStore();
    const fileId = store.listFiles()[0]?.id as FileId;
    return projectFile(store.getBatches(fileId), fileId).sheets.map(
      (s) => s.name,
    );
  };

  /** File を作り、index を開く */
  async function openIndex() {
    await world.activate('solo');
    render(<App />);
    const user = userEvent.setup();
    await createFile(user, FILE_NAME);
    await user.click(screen.getByRole('button', { name: /^index/ }));
    // Sheet 1 と index 自身 (Q4) が graph node として並ぶ
    await waitFor(() => expect(renderedNodeCount()).toBe(2), WIRING_TIMEOUT);
    return user;
  }

  test('File を作ると index があり、Sheet 1 と index 自身が graph node として並ぶ', async () => {
    await openIndex();
    expect(sheetNames()).toEqual(['Sheet 1', 'index']);
    graphNode('Sheet 1');
    graphNode('index');
  });

  test('「グラフ」で graph node を足すとシートが増え、metagraph に留まったまま graph node が出る', async () => {
    const user = await openIndex();
    await addNode(user, 'グラフ');
    await waitFor(() => expect(renderedNodeCount()).toBe(3), WIRING_TIMEOUT);
    expect(sheetNames()).toEqual(['Sheet 1', 'index', 'Sheet 2']);
    // 足したシートは開かない (index のタブのまま)
    expect(
      screen
        .getAllByRole('tab')
        .find((t) => t.getAttribute('aria-selected') === 'true')?.textContent,
    ).toBe(`${FILE_NAME} / index`);
    graphNode('Sheet 2');
  });

  test('graph node を消すと、確認の後にシートが消える。断れば消えない', async () => {
    const user = await openIndex();
    await addNode(user, 'グラフ');
    await waitFor(() => expect(renderedNodeCount()).toBe(3), WIRING_TIMEOUT);

    fireEvent.click(graphNode('Sheet 2'));
    fireEvent.keyDown(window, { key: 'Delete' });
    await user.click(await screen.findByRole('button', { name: 'キャンセル' }));
    expect(sheetNames()).toContain('Sheet 2');

    fireEvent.click(graphNode('Sheet 2'));
    fireEvent.keyDown(window, { key: 'Delete' });
    await user.click(await screen.findByRole('button', { name: '削除' }));
    await waitFor(
      () => expect(sheetNames()).not.toContain('Sheet 2'),
      WIRING_TIMEOUT,
    );
    await waitFor(() => expect(renderedNodeCount()).toBe(2), WIRING_TIMEOUT);
  });

  test('graph node を選んで F2 で名前を変えると、シートの名前が変わる', async () => {
    const user = await openIndex();
    fireEvent.click(graphNode('Sheet 1'));
    fireEvent.keyDown(window, { key: 'F2' });
    const input = await waitFor(() => {
      const el = graphNode('Sheet 1').querySelector('textarea');
      if (!el) throw new Error('名前の編集が始まらない');
      return el;
    }, WIRING_TIMEOUT);
    await user.clear(input);
    await user.type(input, '本論');
    fireEvent.blur(input);
    await waitFor(
      () => expect(sheetNames()).toEqual(['本論', 'index']),
      WIRING_TIMEOUT,
    );
    await screen.findByRole('button', { name: '本論' }, WIRING_TIMEOUT);
  });

  test('graph node をダブルクリックすると、そのシートを新しいタブで開く (Q6)', async () => {
    await openIndex();
    // ダブルクリックの受け手は本文の要素 (React Flow の外枠ではない)
    const body = graphNode('Sheet 1').querySelector('[data-node-body]');
    if (!body) throw new Error('graph node の本文が無い');
    fireEvent.doubleClick(body);
    await waitFor(
      () =>
        expect(
          screen
            .getAllByRole('tab')
            .find((t) => t.getAttribute('aria-selected') === 'true')
            ?.textContent,
        ).toBe(`${FILE_NAME} / Sheet 1`),
      WIRING_TIMEOUT,
    );
  });
});

describe('App 結合: 参照の graph node (#347)', () => {
  const nodeNamed = (name: string) =>
    [...document.querySelectorAll('.react-flow__node')].find((n) =>
      n.textContent?.includes(name),
    ) as HTMLElement | undefined;
  const fileNow = () => {
    const store = world.localStore();
    const fileId = store.listFiles()[0]?.id as FileId;
    return projectFile(store.getBatches(fileId), fileId);
  };

  /** サイドバーの sheet を、開いている canvas へドラッグして落とす */
  function dragSheetToCanvas(sheetButton: HTMLElement) {
    const data = new Map<string, string>();
    const dataTransfer = {
      setData: (type: string, value: string) => data.set(type, value),
      getData: (type: string) => data.get(type) ?? '',
      get types() {
        return [...data.keys()];
      },
      effectAllowed: 'all',
      dropEffect: 'none',
      files: [],
    };
    // 掴むのは名前の button ではなく、同じ行の掴み手 (Safari は button からドラッグを始めない)
    const handle =
      sheetButton.parentElement?.querySelector('[draggable="true"]');
    if (!handle) throw new Error('sheet の掴み手が無い');
    fireEvent.dragStart(handle, { dataTransfer });
    const target = document.querySelector('.react-flow')?.parentElement;
    if (!target) throw new Error('canvas が描かれていない');
    fireEvent.dragOver(target, { dataTransfer, clientX: 50, clientY: 50 });
    fireEvent.drop(target, { dataTransfer, clientX: 50, clientY: 50 });
  }

  /** File を作り、Sheet 1 に index を指す参照の graph node を置く */
  async function placeIndexRef() {
    await world.activate('solo');
    render(<App />);
    const user = userEvent.setup();
    await createFile(user, FILE_NAME);
    await waitFor(() => expect(renderedNodeCount()).toBe(0), WIRING_TIMEOUT);
    dragSheetToCanvas(screen.getByRole('button', { name: /^index/ }));
    await waitFor(
      () => expect(nodeNamed('index')).toBeDefined(),
      WIRING_TIMEOUT,
    );
    return user;
  }

  test('サイドバーの sheet を落とすと、その sheet を指す graph node が置かれ、op-log に載る', async () => {
    await placeIndexRef();
    const file = fileNow();
    const index = file.sheets.find((s) => s.name === 'index');
    const ref = file.sheets.find((s) => s.name === 'Sheet 1')?.nodes[0];
    expect(ref?.properties?.[SHEET_REF_PROPERTY]).toBe(index?.id);
    expect(ref?.label).toBe(GRAPH_NODE_LABEL);
  });

  test('ダブルクリックすると、指す sheet を開く', async () => {
    await placeIndexRef();
    const body = nodeNamed('index')?.querySelector('[data-node-body]');
    if (!body) throw new Error('参照の graph node の本文が無い');
    fireEvent.doubleClick(body);
    await waitFor(
      () =>
        expect(
          screen
            .getAllByRole('tab')
            .find((t) => t.getAttribute('aria-selected') === 'true')
            ?.textContent,
        ).toBe(`${FILE_NAME} / index`),
      WIRING_TIMEOUT,
    );
  });

  test('🔴 選んで F2 で名前を変えると sheet の名前が変わり、参照もその名前で出る', async () => {
    const user = await placeIndexRef();
    const node = nodeNamed('index');
    if (!node) throw new Error('参照の graph node が無い');
    fireEvent.click(node);
    fireEvent.keyDown(window, { key: 'F2' });
    const input = await waitFor(() => {
      const el = nodeNamed('index')?.querySelector('textarea');
      if (!el) throw new Error('名前の編集が始まらない');
      return el;
    }, WIRING_TIMEOUT);
    await user.clear(input);
    await user.type(input, '目次');
    fireEvent.blur(input);
    await waitFor(
      () => expect(fileNow().sheets.map((s) => s.name)).toContain('目次'),
      WIRING_TIMEOUT,
    );
    // 名前の正は sheet の 1 か所。参照の node は op-log の本文ではなく sheet の名前で出る
    await waitFor(
      () => expect(nodeNamed('目次')).toBeDefined(),
      WIRING_TIMEOUT,
    );
  });

  test('🔴 消すと参照だけが消え、指していた sheet は残る (metagraph とは違う)', async () => {
    await placeIndexRef();
    const node = nodeNamed('index');
    if (!node) throw new Error('参照の graph node が無い');
    fireEvent.click(node);
    fireEvent.keyDown(window, { key: 'Delete' });
    await waitFor(() => expect(renderedNodeCount()).toBe(0), WIRING_TIMEOUT);
    // 確認のダイアログ (sheet の削除) は出ない
    expect(screen.queryByRole('button', { name: '削除' })).toBeNull();
    expect(fileNow().sheets.map((s) => s.name)).toEqual(['Sheet 1', 'index']);
  });
});

/** 描かれている唯一の node の本文を書き換える (本文のダブルクリック → 入力 → 外す) */
async function editOnlyNode(
  user: ReturnType<typeof userEvent.setup>,
  text: string,
  root: ParentNode = document,
) {
  // 本文を持つ node を優先する (足しただけの空の node より、書き換えたい node を選ぶ)
  const nodes = [...root.querySelectorAll('.react-flow__node')];
  const written = (n: Element) =>
    !(n.textContent ?? '').includes('ダブルクリックで編集');
  const node = nodes.find(written) ?? nodes[0];
  const body = node?.querySelector('[data-node-body]');
  if (!body) throw new Error('node が描かれていない');
  fireEvent.doubleClick(body);
  const input = await waitFor(() => {
    const el = node?.querySelector('textarea');
    if (!el) throw new Error('本文の編集が始まらない');
    return el as HTMLTextAreaElement;
  }, WIRING_TIMEOUT);
  await user.clear(input);
  await user.type(input, text);
  fireEvent.blur(input);
}
/** trunk の Sheet 1 の、本文を持つ node の本文 (足しただけの空の node は数えない) */
const trunkContent = () => {
  const store = world.localStore();
  const fileId = store.listFiles()[0]?.id as FileId;
  return projectFile(store.getBatches(fileId), fileId)
    .sheets.find((s) => s.name === 'Sheet 1')
    ?.nodes.find((n) => n.content !== '')?.content;
};

describe('App 結合: merger (step3 Phase 5 S5-1a)', () => {
  const TRUNK_TAB = `${FILE_NAME} / Sheet 1`;
  const BRANCH_TAB = `${TRUNK_TAB} (⎇ ${BRANCH_NAME})`;

  /** 同じ node の本文を branch (コミット済み) と trunk で書き換え、branch から merge を押す */
  async function conflictingMerge() {
    await world.activate('solo');
    render(<App />);
    const user = userEvent.setup();
    await createFile(user, FILE_NAME);
    await addNode(user);
    await waitFor(() => expect(renderedNodeCount()).toBe(1), WIRING_TIMEOUT);
    await editOnlyNode(user, 'もと');
    await waitFor(() => expect(trunkContent()).toBe('もと'), WIRING_TIMEOUT);

    await createBranch(user, BRANCH_NAME);
    await openBranch(user, BRANCH_NAME);
    await editOnlyNode(user, 'branch 案');
    await commitBranch(user, '案');

    await user.click(screen.getByRole('tab', { name: TRUNK_TAB }));
    await waitFor(() => expect(renderedNodeCount()).toBe(1), WIRING_TIMEOUT);
    await editOnlyNode(user, 'trunk 案');
    await waitFor(
      () => expect(trunkContent()).toBe('trunk 案'),
      WIRING_TIMEOUT,
    );
    // trunk にだけある node。merge 後 (trunk の最新 + branch) には出て、branch 自身の姿には出ない
    await addNode(user);
    await waitFor(() => expect(renderedNodeCount()).toBe(2), WIRING_TIMEOUT);

    await user.click(screen.getByRole('tab', { name: BRANCH_TAB }));
    await screen.findByRole('button', { name: 'commit' }, WIRING_TIMEOUT);
    const mergeButton = screen.getByRole('button', { name: 'merge' });
    await waitFor(
      () => expect(mergeButton).toHaveProperty('disabled', false),
      WIRING_TIMEOUT,
    );
    await user.click(mergeButton);
    return user;
  }

  test(
    '競合があると merger が新しいタブで開き、merge 後は branch の値、conflict list に競合が出る',
    async () => {
      await conflictingMerge();
      await waitFor(
        () =>
          expect(
            screen
              .getAllByRole('tab')
              .find((t) => t.getAttribute('aria-selected') === 'true')
              ?.textContent,
          ).toBe(`merge: ${BRANCH_TAB}`),
        WIRING_TIMEOUT,
      );
      const list = await screen.findByRole('region', { name: 'conflict list' });
      await waitFor(
        () => expect(within(list).getAllByRole('checkbox')).toHaveLength(1),
        WIRING_TIMEOUT,
      );
      const result = screen.getByRole('region', { name: 'pane: merge 後' });
      await waitFor(() => {
        expect(result.textContent).toContain('branch 案');
        // trunk の最新の上に重ねた姿 (branch 自身の姿なら node は 1 つ)
        expect(result.querySelectorAll('.react-flow__node')).toHaveLength(2);
      }, WIRING_TIMEOUT);
      // 確認のダイアログは出ない (merger が引き取った)
      expect(
        screen.queryByRole('button', { name: 'merge する' }) === null,
      ).toBe(true);
      // まだ trunk には載っていない
      expect(trunkContent()).toBe('trunk 案');
    },
    MERGER_TEST_MS,
  );

  test(
    'チェックとコメントが揃うまで merge は押せず、merge すると trunk に載ってタブが閉じる',
    async () => {
      const user = await conflictingMerge();
      const list = await screen.findByRole(
        'region',
        { name: 'conflict list' },
        WIRING_TIMEOUT,
      );
      const merge = () => within(list).getByRole('button', { name: 'merge' });
      await waitFor(
        () => expect(within(list).getAllByRole('checkbox')).toHaveLength(1),
        WIRING_TIMEOUT,
      );
      expect(merge()).toHaveProperty('disabled', true);
      await user.click(within(list).getByRole('checkbox'));
      expect(merge()).toHaveProperty('disabled', true);
      await user.type(
        within(list).getByLabelText('merge のコメント'),
        'branch 案を採る',
      );
      expect(merge()).toHaveProperty('disabled', false);

      // 解決の編集: merge 後で本文を直す。branch の op-log に積まれ (Q1)、未コミットなので merge の前に
      // コメントでコミットされ (Q3)、merge で trunk に載る
      await editOnlyNode(
        user,
        'まとめ案',
        screen.getByRole('region', { name: 'pane: merge 後' }),
      );
      await user.click(merge());
      await waitFor(
        () => expect(trunkContent()).toBe('まとめ案'),
        WIRING_TIMEOUT,
      );
      await waitFor(
        () =>
          expect(
            screen
              .queryAllByRole('tab')
              .some((t) => t.textContent?.startsWith('merge:')),
          ).toBe(false),
        WIRING_TIMEOUT,
      );
      // merger で決めた競合を「LWW で確定した」と知らせない
      expect(screen.queryByRole('status', { name: '競合の通知' })).toBeNull();
      // 戻った branch の画面にも解決の編集が出る。merger と branch のタブは同じ branch を指すので
      // タブを移っても branch は選び直されず、merger を開いた時の姿のまま残っていた (実機で発覚)
      await waitFor(() => {
        const nodes = [...document.querySelectorAll('.react-flow__node')];
        expect(nodes.some((n) => n.textContent?.includes('まとめ案'))).toBe(
          true,
        );
        expect(nodes.some((n) => n.textContent?.includes('branch 案'))).toBe(
          false,
        );
      }, WIRING_TIMEOUT);
    },
    MERGER_TEST_MS,
  );
  /** pane の中の node。本文で探す */
  const nodeIn = (pane: string, text: string) => {
    // pane の名前は「pane: merge 元: … (開いた時点)」のように続くので先頭で探す
    const region = screen.getByRole('region', {
      name: new RegExp(`^pane: ${pane}`),
    });
    const node = [...region.querySelectorAll('.react-flow__node')].find((n) =>
      n.textContent?.includes(text),
    );
    if (!node) throw new Error(`${pane} に「${text}」が無い`);
    return node as HTMLElement;
  };

  test(
    '元・先の両方で競合している node が点線で囲まれ、先では trunk にだけある node が追加の色になる (S5-1b)',
    async () => {
      await conflictingMerge();
      await waitFor(() => {
        expect(nodeIn('merge 元', 'branch 案').style.outlineStyle).toBe(
          'dashed',
        );
        expect(nodeIn('merge 先', 'trunk 案').style.outlineStyle).toBe(
          'dashed',
        );
      }, WIRING_TIMEOUT);
      // 先 (trunk) の空の node は、元 (branch を開いた時点) に無いので追加の色
      const target = screen.getByRole('region', { name: /^pane: merge 先/ });
      const added = [
        ...target.querySelectorAll('.react-flow__node [data-node-body]'),
      ]
        .map((b) => (b as HTMLElement).style.background)
        .filter((bg) => bg === color.diffAddBg);
      expect(added).toHaveLength(1);
    },
    MERGER_TEST_MS,
  );

  test(
    '元の pane で node を押すと、merge 後の同じ node も選ばれる (選択の連動, S5-1b)',
    async () => {
      await conflictingMerge();
      const source = await waitFor(
        () => nodeIn('merge 元', 'branch 案'),
        WIRING_TIMEOUT,
      );
      fireEvent.click(source);
      await waitFor(
        () =>
          expect(
            nodeIn('merge 後', 'branch 案').classList.contains('selected'),
          ).toBe(true),
        WIRING_TIMEOUT,
      );
      // 先の同じ node も選ばれた見た目になる
      expect(
        nodeIn('merge 先', 'trunk 案').classList.contains('selected'),
      ).toBe(true);
    },
    MERGER_TEST_MS,
  );
  test(
    '先の pane で右クリックして取り込むと、merge 後がその姿になり、Undo で戻る (S5-1c)',
    async () => {
      const user = await conflictingMerge();
      const target = await waitFor(
        () => nodeIn('merge 先', 'trunk 案'),
        WIRING_TIMEOUT,
      );
      fireEvent.contextMenu(target);
      await user.click(
        await screen.findByRole('menuitem', { name: /merge 後に取り込む/ }),
      );
      await waitFor(
        () => expect(nodeIn('merge 後', 'trunk 案')).toBeTruthy(),
        WIRING_TIMEOUT,
      );
      await user.click(
        within(screen.getByRole('toolbar', { name: 'グラフの操作' })).getByRole(
          'button',
          { name: '元に戻す' },
        ),
      );
      await waitFor(
        () => expect(nodeIn('merge 後', 'branch 案')).toBeTruthy(),
        WIRING_TIMEOUT,
      );
    },
    MERGER_TEST_MS,
  );
  test(
    'merger を開いている間に merge 先が進むと、先が更新されてチェックが外れ、チェックし直すと merge できる (S5-2, O3)',
    async () => {
      const user = await conflictingMerge();
      const list = await screen.findByRole(
        'region',
        { name: 'conflict list' },
        WIRING_TIMEOUT,
      );
      await waitFor(
        () => expect(within(list).getAllByRole('checkbox')).toHaveLength(1),
        WIRING_TIMEOUT,
      );
      await user.click(within(list).getByRole('checkbox'));
      await user.type(within(list).getByLabelText('merge のコメント'), '採る');
      const merge = () => within(list).getByRole('button', { name: 'merge' });
      expect(merge()).toHaveProperty('disabled', false);

      // 別のタブが trunk の同じ node を書き換える (S2-4 と同じ手: 正典に入れて知らせる)
      const store = world.localStore();
      const fileId = store.listFiles()[0]?.id as FileId;
      const trunk = projectFile(store.getBatches(fileId), fileId);
      const sheet = trunk.sheets.find((s) => s.name === 'Sheet 1');
      const node = sheet?.nodes.find((n) => n.content === 'trunk 案');
      if (!sheet || !node) throw new Error('trunk に競合の node が無い');
      store.appendBatches(fileId, [
        {
          id: crypto.randomUUID() as Batch['id'],
          actor: `${LOCAL_TEST_ACTOR}#other-tab`,
          clock: 5000,
          seq: 1,
          deps: {},
          timestamp: Date.now(),
          sheetId: sheet.id,
          ops: [
            { kind: 'node.setContent', target: node.id, content: 'trunk 更に' },
          ],
        },
      ]);
      const channel = new BroadcastChannel(LOCAL_CHANGES_CHANNEL);
      channel.postMessage({ fileId });
      channel.close();

      // 先が更新され、競合の trunk 側が新しくなったのでチェックが外れ、merge は押せなくなる
      await waitFor(
        () => expect(nodeIn('merge 先', 'trunk 更に')).toBeTruthy(),
        WIRING_TIMEOUT,
      );
      await waitFor(() => {
        expect(within(list).getByRole('checkbox')).toHaveProperty(
          'checked',
          false,
        );
        expect(merge()).toHaveProperty('disabled', true);
      }, WIRING_TIMEOUT);
      // チェックし直すと merge できる。merge 後は branch の勝ち
      await user.click(within(list).getByRole('checkbox'));
      expect(merge()).toHaveProperty('disabled', false);
      await user.click(merge());
      await waitFor(
        () => expect(trunkContent()).toBe('branch 案'),
        WIRING_TIMEOUT,
      );
    },
    MERGER_TEST_MS,
  );

  test(
    'implicit merge が保留した競合 (fork) を merge すると merger が開き、凍結した競合を決めて trunk に載せる (S5-3)',
    async () => {
      const { code } = await aliceSharesFileWithBob();
      let user = await startOn('alice', ALICE);
      await openFileNamed(user, FILE_NAME);
      await addNode(user);
      await waitFor(() => expect(renderedNodeCount()).toBe(1), WIRING_TIMEOUT);
      await editOnlyNode(user, 'もと');
      await waitFor(() => expect(trunkContent()).toBe('もと'), WIRING_TIMEOUT);
      await syncNow(user);

      // bob: 参加して同じ node を書き換える (alice の次の編集はまだ知らない)
      user = await startOn('bob', BOB);
      await participate(user, code, FILE_NAME);
      await syncNow(user);
      await waitFor(() => expect(trunkContent()).toBe('もと'), WIRING_TIMEOUT);
      // bob の編集は alice に届かないよう保留する。届くと alice は見た上で書き換えたことになり、
      // 競合ではなく上書きの報告になる
      world.pds.withhold(BOB.did);
      await editOnlyNode(user, 'bob 案');
      await waitFor(
        () => expect(trunkContent()).toBe('bob 案'),
        WIRING_TIMEOUT,
      );

      // alice: 並行に同じ node を書き換えて送る
      user = await startOn('alice', ALICE);
      await openFileNamed(user, FILE_NAME);
      await editOnlyNode(user, 'alice 案');
      await waitFor(
        () => expect(trunkContent()).toBe('alice 案'),
        WIRING_TIMEOUT,
      );
      await syncNow(user);

      // bob: 受け取ると implicit merge が競合を保留し、fork を記録する
      user = await startOn('bob', BOB);
      await openFileNamed(user, FILE_NAME);
      await syncNow(user);
      await screen.findByText(/件を保留として記録しました/, {}, WIRING_TIMEOUT);
      // fork の名前は対象の分岐点 (検出時点の手元) での本文から付く
      await openBranch(user, '競合: .+ の内容');
      await user.click(screen.getByRole('button', { name: 'merge' }));

      // 確認のダイアログではなく merger が開き、fork に凍結した競合が conflict list に出る
      const list = await screen.findByRole(
        'region',
        { name: 'conflict list' },
        WIRING_TIMEOUT,
      );
      await waitFor(
        () => expect(within(list).getAllByRole('checkbox')).toHaveLength(1),
        WIRING_TIMEOUT,
      );
      // 元は fork の分岐点 = 検出した bob の手元 (bob の案)。届いた alice の案はどの pane にも無く、
      // conflict list が両側を書いた人の名前で示す
      expect(nodeIn('merge 元', 'bob 案')).toBeTruthy();
      // (名前はこの世界では handle に解けず DID のまま出る。上書きの報告と同じ)
      expect(list.textContent).toContain(`${BOB.did}: 本文「bob 案」`);
      expect(list.textContent).toContain(`${ALICE.did}: 本文「alice 案」`);
      await user.click(within(list).getByRole('checkbox'));
      await user.type(
        within(list).getByLabelText('merge のコメント'),
        '両案をまとめる',
      );
      await editOnlyNode(
        user,
        'まとめ案',
        screen.getByRole('region', { name: 'pane: merge 後' }),
      );
      await user.click(within(list).getByRole('button', { name: 'merge' }));
      await waitFor(
        () => expect(trunkContent()).toBe('まとめ案'),
        WIRING_TIMEOUT,
      );
    },
    MERGER_TEST_MS * 2,
  );
});

describe('App 結合: 通知の既読 (step3 Phase 6 S6-1a)', () => {
  test(
    '競合の通知を 1 台で閉じると、同じ人の別の端末には同じ競合 (fork) の到着が出ない',
    async () => {
      const { code } = await aliceSharesFileWithBob();
      let user = await startOn('alice', ALICE);
      await openFileNamed(user, FILE_NAME);
      await addNode(user);
      await waitFor(() => expect(renderedNodeCount()).toBe(1), WIRING_TIMEOUT);
      await editOnlyNode(user, 'もと');
      await waitFor(() => expect(trunkContent()).toBe('もと'), WIRING_TIMEOUT);
      await syncNow(user);

      // bob の 2 台目: 競合の前に File を持っておく (届く batch が「新着」になる側)
      user = await startOn('bob-2', BOB);
      await participate(user, code, FILE_NAME);
      await syncNow(user);
      await waitFor(() => expect(trunkContent()).toBe('もと'), WIRING_TIMEOUT);

      // bob の 1 台目: 同じ node を書き換える。alice に届かないよう保留する
      user = await startOn('bob', BOB);
      await openFileNamed(user, FILE_NAME);
      await syncNow(user);
      await waitFor(() => expect(trunkContent()).toBe('もと'), WIRING_TIMEOUT);
      world.pds.withhold(BOB.did);
      await editOnlyNode(user, 'bob 案');
      await waitFor(
        () => expect(trunkContent()).toBe('bob 案'),
        WIRING_TIMEOUT,
      );

      // alice: 並行に同じ node を書き換えて送る
      user = await startOn('alice', ALICE);
      await openFileNamed(user, FILE_NAME);
      await editOnlyNode(user, 'alice 案');
      await waitFor(
        () => expect(trunkContent()).toBe('alice 案'),
        WIRING_TIMEOUT,
      );
      await syncNow(user);

      // bob の 1 台目: 受け取ると競合を検出して fork を書く。通知を閉じる
      user = await startOn('bob', BOB);
      world.pds.release(BOB.did);
      await openFileNamed(user, FILE_NAME);
      await syncNow(user);
      await screen.findByText(/件を保留として記録しました/, {}, WIRING_TIMEOUT);
      await user.click(
        screen.getByRole('button', { name: '競合の通知を閉じる' }),
      );
      // 閉じたことが自分の PDS に載る
      await waitFor(
        () =>
          expect(
            world.pds.records(BOB.did, NSID.noticeDismissal).length,
          ).toBeGreaterThan(0),
        WIRING_TIMEOUT,
      );

      // bob の 2 台目: bob の編集・alice の編集・fork が届く。2 台目も同じ競合を自分で検出する
      // (同じ鍵になる) が、1 台目で閉じたので出ない。fork の branch が一覧に出るまで待つ
      // のは、受信が済んだことの印である
      user = await startOn('bob-2', BOB);
      await openFileNamed(user, FILE_NAME);
      await syncNow(user);
      await openBranch(user, '競合: .+ の内容');
      await new Promise((r) => setTimeout(r, SETTLE_MS));
      // 失敗したときに DOM 全体を出力させない (textContent で比べる)
      expect(
        screen.queryByRole('status', { name: '競合の通知' })?.textContent ??
          null,
      ).toBeNull();
    },
    MERGER_TEST_MS * 2,
  );
});

describe('App 結合: 閉じていない通知の控え (step3 Phase 6 S6-1b)', () => {
  /** alice と bob が同じ node を並行に書き換え、bob が受信して競合を検出し fork を書くまで */
  async function bobDetectsConflict() {
    const { code } = await aliceSharesFileWithBob();
    let user = await startOn('alice', ALICE);
    await openFileNamed(user, FILE_NAME);
    await addNode(user);
    await waitFor(() => expect(renderedNodeCount()).toBe(1), WIRING_TIMEOUT);
    await editOnlyNode(user, 'もと');
    await waitFor(() => expect(trunkContent()).toBe('もと'), WIRING_TIMEOUT);
    await syncNow(user);

    user = await startOn('bob', BOB);
    await participate(user, code, FILE_NAME);
    await syncNow(user);
    await waitFor(() => expect(trunkContent()).toBe('もと'), WIRING_TIMEOUT);
    world.pds.withhold(BOB.did);
    await editOnlyNode(user, 'bob 案');
    await waitFor(() => expect(trunkContent()).toBe('bob 案'), WIRING_TIMEOUT);

    user = await startOn('alice', ALICE);
    await openFileNamed(user, FILE_NAME);
    await editOnlyNode(user, 'alice 案');
    await waitFor(
      () => expect(trunkContent()).toBe('alice 案'),
      WIRING_TIMEOUT,
    );
    await syncNow(user);

    user = await startOn('bob', BOB);
    // ここからの bob の書き込み (fork・既読) は PDS に載せる
    world.pds.release(BOB.did);
    await openFileNamed(user, FILE_NAME);
    await syncNow(user);
    await screen.findByText(/件を保留として記録しました/, {}, WIRING_TIMEOUT);
    return user;
  }

  /** 競合の通知の文面 (無ければ null)。要素を比べると失敗時に DOM 全体が出力される */
  const noticeText = () =>
    screen.queryByRole('status', { name: '競合の通知' })?.textContent ?? null;

  test(
    'File を削除すると、その File の既読の record も PDS から消える (#259)',
    async () => {
      const user = await bobDetectsConflict();
      await user.click(
        screen.getByRole('button', { name: '競合の通知を閉じる' }),
      );
      const dismissals = () =>
        world.pds.records(BOB.did, NSID.noticeDismissal).length;
      await waitFor(
        () => expect(dismissals()).toBeGreaterThan(0),
        WIRING_TIMEOUT,
      );

      // 最初の「詳細」は File の行のもの
      const [fileDetails] = screen.getAllByRole('button', { name: '詳細' });
      if (!fileDetails) throw new Error('File の詳細が無い');
      await user.click(fileDetails);
      await user.click(
        await screen.findByRole('button', { name: 'File を削除' }),
      );
      const confirm = await screen.findByRole('dialog', {}, WIRING_TIMEOUT);
      await user.click(within(confirm).getByRole('button', { name: '削除' }));

      await waitFor(() => expect(dismissals()).toBe(0), WIRING_TIMEOUT);
    },
    MERGER_TEST_MS,
  );

  test(
    '閉じる前に再読み込みしても競合の通知が残り、同じ競合の fork は重ねない。閉じた後は出ない',
    async () => {
      await bobDetectsConflict();

      // 再読み込み: 受信はもう新着ではないので検出し直されない。控えから戻る
      let user = await startOn('bob', BOB);
      await waitFor(
        () => expect(noticeText()).toContain('件の競合を検出しました'),
        WIRING_TIMEOUT,
      );
      // File を開くと未決着の fork を op-log から求めるが、通知に出ている競合と同じなので重ねない
      await openFileNamed(user, FILE_NAME);
      await screen.findAllByText(/競合: .+ の内容/, {}, WIRING_TIMEOUT);
      await new Promise((r) => setTimeout(r, SETTLE_MS));
      expect(noticeText()).not.toContain('相手が保留した競合');

      await user.click(
        screen.getByRole('button', { name: '競合の通知を閉じる' }),
      );
      // 既読が PDS に載るのを待つ (書き終える前に再読み込みすると、既読は失われる)
      await waitFor(
        () =>
          expect(
            world.pds.records(BOB.did, NSID.noticeDismissal).length,
          ).toBeGreaterThan(0),
        WIRING_TIMEOUT,
      );
      user = await startOn('bob', BOB);
      await openFileNamed(user, FILE_NAME);
      await screen.findAllByText(/競合: .+ の内容/, {}, WIRING_TIMEOUT);
      await new Promise((r) => setTimeout(r, SETTLE_MS));
      expect(noticeText()).toBeNull();
    },
    MERGER_TEST_MS * 2,
  );

  test(
    '通知の控えが無くても、まだ決着していない fork は File を開くと出る',
    async () => {
      await bobDetectsConflict();
      // 控えを失った端末 (閉じずに localStorage を消した、など)。activate の前に消すと、
      // 端末の localStorage の控えにも載らない
      cleanup();
      localStorage.removeItem(noticeCacheKey(BOB.did));

      const user = await startOn('bob', BOB);
      await openFileNamed(user, FILE_NAME);
      await waitFor(
        () => expect(noticeText()).toContain('保留した競合 1 件'),
        WIRING_TIMEOUT,
      );
    },
    MERGER_TEST_MS * 2,
  );
});

describe('App 結合: Folder (step3 Phase 6 S6-2c)', () => {
  /** Folder を作る (トップ・レベル、または `parent` の中) */
  async function createFolder(
    user: ReturnType<typeof userEvent.setup>,
    name: string,
    parent?: string,
  ) {
    await user.click(
      screen.getByRole('button', {
        name:
          parent === undefined
            ? 'Folder を作る'
            : `${parent} の中に Folder を作る`,
      }),
    );
    const dialog = await screen.findByLabelText('入力');
    await user.type(within(dialog).getByRole('textbox'), name);
    await user.click(within(dialog).getByRole('button', { name: 'OK' }));
  }

  /** Folder の行を含む `<li>` (中身の File もここに描かれる) */
  const folderItem = (name: string) =>
    screen
      .getByRole('button', { name: `${name} の名前を変える` })
      .closest('li') as HTMLElement;

  /** 表示されている Folder の名前 (並び順) */
  const folderNames = () =>
    screen
      .queryAllByRole('button', { name: /の名前を変える$/ })
      .map((b) =>
        (b.getAttribute('aria-label') ?? '').replace(/ の名前を変える$/, ''),
      );

  test(
    'File を Folder に移すと Folder の中に出て、同じ人の別の端末でも同じ Folder の中に出る',
    async () => {
      const user = await startOn('alice', ALICE);
      await createFile(user, FILE_NAME);
      await createFolder(user, '研究');
      await screen.findByRole('button', { name: '研究 の名前を変える' });

      await user.click(
        screen.getByRole('button', { name: `${FILE_NAME} を Folder へ移す` }),
      );
      await user.click(screen.getByRole('button', { name: '→ 研究' }));
      await waitFor(
        () =>
          expect(within(folderItem('研究')).getByText(FILE_NAME)).toBeTruthy(),
        WIRING_TIMEOUT,
      );
      // 中身のある Folder は削除できない (仕様)
      expect(
        screen.getByRole('button', { name: '研究 を削除' }),
      ).toHaveProperty('disabled', true);
      // 自分の PDS に Folder と置き場が載る
      await waitFor(() => {
        expect(world.pds.records(ALICE.did, NSID.folder)).toHaveLength(1);
        expect(world.pds.records(ALICE.did, NSID.filePlacement)).toHaveLength(
          1,
        );
      }, WIRING_TIMEOUT);

      // 別の端末: File を見つけ、Folder の中に出す
      const user2 = await startOn('alice-2', ALICE);
      await syncNow(user2);
      await waitFor(
        () =>
          expect(within(folderItem('研究')).getByText(FILE_NAME)).toBeTruthy(),
        WIRING_TIMEOUT,
      );

      // トップ・レベルに戻すと Folder は空になり、削除できる
      await user2.click(
        screen.getByRole('button', { name: `${FILE_NAME} を Folder へ移す` }),
      );
      await user2.click(
        screen.getByRole('button', { name: '→ トップ・レベル' }),
      );
      await waitFor(
        () =>
          expect(
            screen.getByRole('button', { name: '研究 を削除' }),
          ).toHaveProperty('disabled', false),
        WIRING_TIMEOUT,
      );
      await user2.click(screen.getByRole('button', { name: '研究 を削除' }));
      await waitFor(
        () => expect(world.pds.records(ALICE.did, NSID.folder)).toHaveLength(0),
        WIRING_TIMEOUT,
      );
    },
    MERGER_TEST_MS * 2,
  );

  test(
    '同じ階層に同じ名前の Folder は作れない',
    async () => {
      const user = await startOn('alice', ALICE);
      await createFolder(user, '研究');
      await screen.findByRole('button', { name: '研究 の名前を変える' });
      await createFolder(user, '研究');
      await screen.findByText('同じ階層に「研究」という Folder があります');
      await user.click(screen.getByRole('button', { name: 'OK' }));
      // 別の階層なら同じ名前でよい
      await createFolder(user, '研究', '研究');
      await waitFor(
        () => expect(folderNames()).toEqual(['研究', '研究']),
        WIRING_TIMEOUT,
      );
    },
    MERGER_TEST_MS,
  );

  test(
    '2 台が互いを知らずに同じ名前の Folder を作ると、同期の後で後の方が「名前 (2)」に揃う',
    async () => {
      await startOn('alice-2', ALICE);
      // 2 台とも、相手の Folder を読めない間に作る (保留している書き込みは本人の読みにも出ない)
      world.pds.withhold(ALICE.did);
      let user = await startOn('alice', ALICE);
      await createFolder(user, '研究');
      await screen.findByRole('button', { name: '研究 の名前を変える' });
      user = await startOn('alice-2', ALICE);
      await createFolder(user, '研究');
      await screen.findByRole('button', { name: '研究 の名前を変える' });
      world.pds.release(ALICE.did);

      // 同期すると両方が見え、どちらの端末も同じ改名を書く
      await syncNow(user);
      await waitFor(
        () => expect(folderNames()).toEqual(['研究', '研究 (2)']),
        WIRING_TIMEOUT,
      );
      user = await startOn('alice', ALICE);
      await syncNow(user);
      await waitFor(
        () => expect(folderNames()).toEqual(['研究', '研究 (2)']),
        WIRING_TIMEOUT,
      );
      const names = world.pds
        .records(ALICE.did, NSID.folder)
        .map((r) => (r.value as { name: string }).name)
        .sort();
      expect(names).toEqual(['研究', '研究 (2)']);
    },
    MERGER_TEST_MS * 2,
  );
});

describe('App 結合: 知らない種類の op (step3 FPR の確認 §5.3)', () => {
  test(
    '新しい版が書いた知らない op を受け取っても受信は止まらず、同じ batch の知っている op も効く',
    async () => {
      const { code } = await aliceSharesFileWithBob();
      let user = await startOn('bob', BOB);
      await participate(user, code, FILE_NAME);
      await syncNow(user);

      // alice: node を置いて本文を書く。書いた record に、まだ無い種類の op を混ぜる
      // (FPR の後で op を足した新しい版の alice、を表す)
      user = await startOn('alice', ALICE);
      await openFileNamed(user, FILE_NAME);
      const before = new Set(
        world.pds.records(ALICE.did, NSID.batch).map((r) => r.rkey),
      );
      world.pds.withhold(ALICE.did);
      await addNode(user);
      await waitFor(() => expect(renderedNodeCount()).toBe(1), WIRING_TIMEOUT);
      await editOnlyNode(user, '新しい版から');
      await waitFor(
        () => expect(trunkContent()).toBe('新しい版から'),
        WIRING_TIMEOUT,
      );
      world.pds.release(ALICE.did);
      await syncNow(user);
      const written = world.pds
        .records(ALICE.did, NSID.batch)
        .filter((r) => !before.has(r.rkey));
      expect(written.length).toBeGreaterThan(0);
      for (const record of written) {
        (record.value as { ops: unknown[] }).ops.push({
          kind: 'node.futureThing',
          target: 'x',
        });
      }

      // bob: 受け取ると、知っている op (node の追加と本文) が効く
      user = await startOn('bob', BOB);
      await openFileNamed(user, FILE_NAME);
      await syncNow(user);
      await waitFor(
        () => expect(trunkContent()).toBe('新しい版から'),
        WIRING_TIMEOUT,
      );
      // 読み出しには知らない op が出てこない (保存の JSON には残る — eventStore の単体で見ている)
      const stored = world
        .localStore()
        .getBatches(world.localStore().listFiles()[0]?.id as FileId);
      expect(
        stored.some((b) =>
          (b.ops as { kind: string }[]).some(
            (op) => op.kind === 'node.futureThing',
          ),
        ),
      ).toBe(false);

      // その後の編集も届き続ける (受信が止まっていない)
      user = await startOn('alice', ALICE);
      await openFileNamed(user, FILE_NAME);
      await editOnlyNode(user, 'その後の編集');
      await waitFor(
        () => expect(trunkContent()).toBe('その後の編集'),
        WIRING_TIMEOUT,
      );
      await syncNow(user);
      user = await startOn('bob', BOB);
      await openFileNamed(user, FILE_NAME);
      await syncNow(user);
      await waitFor(
        () => expect(trunkContent()).toBe('その後の編集'),
        WIRING_TIMEOUT,
      );
    },
    MERGER_TEST_MS * 2,
  );
});

describe('App 結合: 未ログインの編集を出し直す (FPR 前 L-1)', () => {
  /** ログインせずに File を作って node を置き、本文を書いてからログインする */
  async function drawSignedOutThenLogin() {
    cleanup();
    await world.activate('alice');
    render(<App />);
    const user = userEvent.setup();
    await createFile(user, FILE_NAME);
    await addNode(user);
    await waitFor(() => expect(renderedNodeCount()).toBe(1), WIRING_TIMEOUT);
    await editOnlyNode(user, 'ログイン前');
    await waitFor(
      () => expect(trunkContent()).toBe('ログイン前'),
      WIRING_TIMEOUT,
    );
    // ログインしていない間は、この端末にだけある編集があることを知らせる (L-3)
    const banner = await screen.findByRole(
      'button',
      { name: '未ログインの編集' },
      WIRING_TIMEOUT,
    );
    expect(banner.textContent).toMatch(/この端末にだけ \d+ 件の編集があります/);
    await login(user, ALICE);
    signedInDevices.add('alice');
    return { user };
  }

  /** alice の PDS にある、この File の batch (File の起源 genesis を含む) */
  const remoteFileRecords = () => {
    const fileId = world.localStore().listFiles()[0]?.id as string;
    return world.pds
      .records(ALICE.did, NSID.batch)
      .filter((r) => r.rkey.startsWith(fileId));
  };
  /** そのうち編集 (genesis を除く) の数 */
  const remoteEditCount = () =>
    remoteFileRecords().filter(
      (r) => (r.value as { actor: string }).actor !== 'genesis',
    ).length;
  const QUESTION =
    /ログインしていない間にこの端末で作った・編集した File があります/;

  test(
    '未ログインで描いたものは、ログインして送ると答えると、同じ人の別の端末に届く',
    async () => {
      const { user } = await drawSignedOutThenLogin();
      await screen.findByText(QUESTION, {}, WIRING_TIMEOUT);
      expect(
        screen.getByText(new RegExp(`@${ALICE.handle} のアカウントに保存`)),
      ).toBeTruthy();
      await user.click(
        screen.getByRole('button', { name: 'アカウントに保存する' }),
      );
      // 付け替えた batch が自分の repo に載る
      await waitFor(
        () => expect(remoteEditCount()).toBeGreaterThan(0),
        WIRING_TIMEOUT,
      );
      // 手元に未ログインの actor は残らない
      expect(world.localStore().listLocalActorBatches()).toEqual([]);

      // 別の端末: 同じ File が見つかり、ログイン前の本文が出る
      const user2 = await startOn('alice-2', ALICE);
      await syncNow(user2);
      await openFileNamed(user2, FILE_NAME);
      await waitFor(
        () => expect(trunkContent()).toBe('ログイン前'),
        WIRING_TIMEOUT,
      );
    },
    MERGER_TEST_MS * 2,
  );

  test(
    '「この端末に残す」と答えたら、File ごと (起源の名前も) PDS に載らず、後から詳細で保存できる (#253)',
    async () => {
      const { user } = await drawSignedOutThenLogin();
      await screen.findByText(QUESTION, {}, WIRING_TIMEOUT);
      await user.click(screen.getByRole('button', { name: 'この端末に残す' }));
      // ログインした後の編集も送らない
      await editOnlyNode(user, 'ログイン後');
      await syncNow(user);
      await new Promise((r) => setTimeout(r, SETTLE_MS));
      // 以前は File の起源 (genesis: 名前・最初の Sheet) がログインで送られた (#253)
      expect(remoteFileRecords()).toEqual([]);
      expect(world.localStore().listLocalActorBatches().length).toBeGreaterThan(
        0,
      );
      // 印が出て、共有の口 (参加者一覧) は出ない
      expect(
        screen.getByRole('img', { name: /この端末だけの File/ }),
      ).toBeTruthy();
      expect(screen.queryByTitle(/参加者一覧/)).toBeNull();

      // 後から File の詳細で「アカウントに保存する」と、起源と編集が載る
      // 最初の「詳細」は File の行のもの (その下に Sheet の行が並ぶ)
      const [fileDetails] = screen.getAllByRole('button', { name: '詳細' });
      if (!fileDetails) throw new Error('File の詳細が無い');
      await user.click(fileDetails);
      await user.click(
        screen.getByRole('button', { name: 'アカウントに保存する' }),
      );
      await waitFor(
        () => expect(remoteEditCount()).toBeGreaterThan(0),
        WIRING_TIMEOUT,
      );
      expect(
        remoteFileRecords().some(
          (r) => (r.value as { actor: string }).actor === 'genesis',
        ),
      ).toBe(true);
      expect(world.localStore().listLocalActorBatches()).toEqual([]);
      expect(
        screen.queryByRole('img', { name: /この端末だけの File/ }),
      ).toBeNull();
    },
    MERGER_TEST_MS * 2,
  );
});

describe('App 結合: 壊れた batch (security review M1)', () => {
  test(
    '参加者の repo に壊れた batch が 1 件あっても、受信は止まらず、その後の編集は届く',
    async () => {
      const { code } = await aliceSharesFileWithBob();
      let user = await startOn('bob', BOB);
      await participate(user, code, FILE_NAME);
      await syncNow(user);

      // alice: node を置いて書いた record を、既知の op の項目が欠けた形に壊す
      user = await startOn('alice', ALICE);
      await openFileNamed(user, FILE_NAME);
      const before = new Set(
        world.pds.records(ALICE.did, NSID.batch).map((r) => r.rkey),
      );
      world.pds.withhold(ALICE.did);
      await addNode(user);
      await waitFor(() => expect(renderedNodeCount()).toBe(1), WIRING_TIMEOUT);
      world.pds.release(ALICE.did);
      await syncNow(user);
      for (const record of world.pds
        .records(ALICE.did, NSID.batch)
        .filter((r) => !before.has(r.rkey))) {
        (record.value as { ops: unknown[] }).ops.push({ kind: 'node.add' });
      }
      // その後の正しい編集
      await editOnlyNode(user, '壊れた後の編集');
      await waitFor(
        () => expect(trunkContent()).toBe('壊れた後の編集'),
        WIRING_TIMEOUT,
      );
      await syncNow(user);

      // bob: 壊れた batch は落とし、その後の編集は受け取る
      user = await startOn('bob', BOB);
      await openFileNamed(user, FILE_NAME);
      await syncNow(user);
      await waitFor(
        () => expect(trunkContent()).toBe('壊れた後の編集'),
        WIRING_TIMEOUT,
      );
    },
    MERGER_TEST_MS * 2,
  );
});

describe('App 結合: 左サイドバーの名前の検索 (#249)', () => {
  /** 選ばれているタブの名前 */
  const selectedTab = () =>
    screen
      .queryAllByRole('tab')
      .find((t) => t.getAttribute('aria-selected') === 'true')?.textContent ??
    '';

  test('打つたびにツリーを絞り、開いていない File の Sheet も名前で引いて開ける', async () => {
    cleanup();
    await world.activate('alice');
    render(<App />);
    const user = userEvent.setup();
    await createFile(user, '議事録');
    await createFile(user, '設計');
    await waitFor(
      () => expect(selectedTab()).toContain('設計'),
      WIRING_TIMEOUT,
    );

    const box = screen.getByRole('searchbox', {
      name: 'File・Sheet・Folder を名前で探す',
    });
    // File の名前で絞る
    await user.type(box, '議事');
    expect(screen.getByRole('button', { name: '議事録' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: '設計' })).toBeNull();

    // Sheet の名前で絞る。開いていない File (議事録) の Sheet も行に出る
    await user.clear(box);
    await user.type(box, 'sheet 1');
    const matched = screen.getByRole('list', {
      name: '議事録 の当たった Sheet',
    });
    await user.click(within(matched).getByRole('button', { name: 'Sheet 1' }));
    await waitFor(
      () => expect(selectedTab()).toBe('議事録 / Sheet 1'),
      WIRING_TIMEOUT,
    );

    // 当たらなければそう言い、Esc で空にすれば元のツリーに戻る
    await user.clear(box);
    await user.type(box, '存在しない');
    expect(
      screen.getByText('「存在しない」に当たる名前はありません'),
    ).toBeTruthy();
    await user.type(box, '{Escape}');
    expect(screen.getByRole('button', { name: '議事録' })).toBeTruthy();
    expect(screen.getByRole('button', { name: '設計' })).toBeTruthy();
  });
});

describe('App 結合: 背後のタブの File の通知 (#260)', () => {
  test(
    '背後のタブの File で検出した競合は、そのタブに印を付け、前に出すと通知に出る',
    async () => {
      const { code } = await aliceSharesFileWithBob();
      let user = await startOn('alice', ALICE);
      await openFileNamed(user, FILE_NAME);
      await addNode(user);
      await waitFor(() => expect(renderedNodeCount()).toBe(1), WIRING_TIMEOUT);
      await editOnlyNode(user, 'もと');
      await waitFor(() => expect(trunkContent()).toBe('もと'), WIRING_TIMEOUT);
      await syncNow(user);

      // bob: 参加して同じ node を書き換える。alice に届かないよう保留する
      user = await startOn('bob', BOB);
      await participate(user, code, FILE_NAME);
      await syncNow(user);
      await waitFor(() => expect(trunkContent()).toBe('もと'), WIRING_TIMEOUT);
      world.pds.withhold(BOB.did);
      await editOnlyNode(user, 'bob 案');
      await waitFor(
        () => expect(trunkContent()).toBe('bob 案'),
        WIRING_TIMEOUT,
      );

      // alice: 並行に書き換えて送る。bob が別の File へ移るまで届かないよう保留する
      user = await startOn('alice', ALICE);
      world.pds.release(BOB.did);
      world.pds.withhold(ALICE.did);
      await openFileNamed(user, FILE_NAME);
      await editOnlyNode(user, 'alice 案');
      await waitFor(
        () => expect(trunkContent()).toBe('alice 案'),
        WIRING_TIMEOUT,
      );
      await syncNow(user);

      // bob: 別の File を作る (新しいタブで開く)。共有の File は背後のタブになる
      user = await startOn('bob', BOB);
      await openFileNamed(user, FILE_NAME);
      await createFile(user, '別の File');
      const tabNamed = (name: string) =>
        screen
          .getAllByRole('tab')
          .find((t) => (t.textContent ?? '').startsWith(name));
      await waitFor(
        () =>
          expect(tabNamed('別の File')?.getAttribute('aria-selected')).toBe(
            'true',
          ),
        WIRING_TIMEOUT,
      );

      // alice の編集が届く。背後のタブの File の受信が競合を検出する
      world.pds.release(ALICE.did);
      await syncNow(user);
      const mark = await screen.findByRole(
        'img',
        { name: '確かめていない競合があります' },
        WIRING_TIMEOUT,
      );
      // 印は共有の File のタブに付き、前の File には通知を出さない
      expect(mark.parentElement?.textContent).toContain(FILE_NAME);
      expect(
        screen.queryByRole('status', { name: '競合の通知' })?.textContent ??
          null,
      ).toBeNull();

      // そのタブを前に出すと、通知に出て印が消える
      const sharedTab = tabNamed(FILE_NAME);
      if (!sharedTab) throw new Error('共有の File のタブが無い');
      await user.click(sharedTab);
      await screen.findByText(/件を保留として記録しました/, {}, WIRING_TIMEOUT);
      expect(
        screen.queryByRole('img', { name: '確かめていない競合があります' }),
      ).toBeNull();

      // 別の File へ戻ると、出ていた通知は控えに戻り、また印になる
      const otherTab = tabNamed('別の File');
      if (!otherTab) throw new Error('別の File のタブが無い');
      await user.click(otherTab);
      await screen.findByRole(
        'img',
        { name: '確かめていない競合があります' },
        WIRING_TIMEOUT,
      );
      expect(
        screen.queryByRole('status', { name: '競合の通知' })?.textContent ??
          null,
      ).toBeNull();
    },
    MERGER_TEST_MS * 2,
  );
});

describe('App 結合: 参加者の PDS の流れの合図 (#252)', () => {
  test(
    '相手の書き込みの合図が来たら、定期同期を待たずに取りに行き、画面に描く',
    async () => {
      const { code } = await aliceSharesFileWithBob();

      // bob: 参加して node を置き、送る。まだ届かないよう保留する
      let user = await startOn('bob', BOB);
      await participate(user, code, FILE_NAME);
      await syncNow(user);
      world.pds.withhold(BOB.did);
      await addNode(user);
      await waitFor(() => expect(renderedNodeCount()).toBe(1), WIRING_TIMEOUT);
      await syncNow(user);

      // alice: 開いた時点では bob の node は届いていない (開いたときの受信は済んでいる)
      user = await startOn('alice', ALICE);
      await openFileNamed(user, FILE_NAME);
      await new Promise((r) => setTimeout(r, SETTLE_MS));
      expect(renderedNodeCount()).toBe(0);

      // bob の書き込みが PDS に出る。定期同期 (30 秒) を待たなければ、まだ見えない
      world.pds.release(BOB.did);
      await new Promise((r) => setTimeout(r, SETTLE_MS));
      expect(renderedNodeCount()).toBe(0);

      // 流れの合図が来ると、その File を取りに行って描く
      const fileId = world.localStore().listFiles()[0]?.id as FileId;
      world.live.hint(fileId);
      await waitFor(() => expect(renderedNodeCount()).toBe(1), WIRING_TIMEOUT);
    },
    MERGER_TEST_MS,
  );
});

describe('App 結合: File をまたいで探す (#248)', () => {
  const selectedTab = () =>
    screen
      .queryAllByRole('tab')
      .find((t) => t.getAttribute('aria-selected') === 'true')?.textContent ??
    '';

  test(
    '⌘⇧F で開き、開いていない File の node の本文を引いて、押すとその Sheet を開いて選ぶ',
    async () => {
      cleanup();
      await world.activate('alice');
      render(<App />);
      const user = userEvent.setup();
      await createFile(user, '議事録');
      await addNode(user);
      await waitFor(() => expect(renderedNodeCount()).toBe(1), WIRING_TIMEOUT);
      await editOnlyNode(user, '合意した');
      await createFile(user, '設計');
      await waitFor(
        () => expect(selectedTab()).toContain('設計'),
        WIRING_TIMEOUT,
      );

      fireEvent.keyDown(window, { key: 'F', metaKey: true, shiftKey: true });
      const dialog = await screen.findByRole(
        'dialog',
        { name: 'File をまたいで探す' },
        WIRING_TIMEOUT,
      );
      await user.type(within(dialog).getByRole('searchbox'), '合意');
      const content = await within(dialog).findByRole(
        'region',
        { name: '中身の当たり' },
        WIRING_TIMEOUT,
      );
      expect(content.textContent).toContain('議事録 / Sheet 1');
      await user.click(within(content).getByRole('button'));

      // ダイアログが閉じ、議事録の Sheet が開いて、当たった node が選ばれる
      expect(
        screen.queryByRole('dialog', { name: 'File をまたいで探す' }),
      ).toBeNull();
      await waitFor(
        () => expect(selectedTab()).toBe('議事録 / Sheet 1'),
        WIRING_TIMEOUT,
      );
      await waitFor(
        () =>
          expect(
            document.querySelector('.react-flow__node.selected')?.textContent,
          ).toContain('合意した'),
        WIRING_TIMEOUT,
      );
    },
    MERGER_TEST_MS,
  );
});

describe('App 結合: 端末だけの File が消えるおそれ (#263)', () => {
  afterEach(resetPersistenceStateForTest);

  test(
    '保存領域が守られていない端末では、端末だけの File がある間だけ注意を出し、保存すれば消える',
    async () => {
      // ブラウザが persist() を断った (Safari の ITP)
      await requestPersistence({
        persisted: async () => false,
        persist: async () => false,
      });
      cleanup();
      await world.activate('alice');
      render(<App />);
      const user = userEvent.setup();
      const atRisk = () =>
        screen.queryByRole('note', { name: '端末だけの File が消えるおそれ' });
      // File が無いうちは出さない
      await screen.findByPlaceholderText(
        '新しい File の名前',
        {},
        WIRING_TIMEOUT,
      );
      expect(atRisk()).toBeNull();

      await createFile(user, FILE_NAME);
      await waitFor(() => expect(atRisk()).not.toBeNull(), WIRING_TIMEOUT);
      expect(atRisk()?.textContent).toContain('1 件');
      expect(atRisk()?.textContent).toContain('ログインして');

      await login(user, ALICE);
      signedInDevices.add('alice');
      await user.click(
        await screen.findByRole(
          'button',
          { name: 'アカウントに保存する' },
          WIRING_TIMEOUT,
        ),
      );
      await waitFor(() => expect(atRisk()).toBeNull(), WIRING_TIMEOUT);
    },
    MERGER_TEST_MS * 2,
  );
});

describe('App 結合: 空の状態 (visual language §9.1, #279)', () => {
  test('File が 1 つも無ければそう言い、「File を作る」から空の Sheet の案内まで進める', async () => {
    const user = await startOn('alice', ALICE);
    const empty = await screen.findByRole(
      'region',
      { name: 'File がありません' },
      WIRING_TIMEOUT,
    );
    // ログインしていれば参加の口も出る
    expect(
      within(empty).getByRole('button', { name: '参加コードで参加する' }),
    ).toBeTruthy();

    await user.click(
      within(empty).getByRole('button', { name: 'File を作る' }),
    );
    // 名前を入れずに作れば「無題」になる (サイドバーの「+」と同じ)
    await screen.findByText('無題', {}, WIRING_TIMEOUT);
    expect(
      await screen.findByText(
        'ダブルクリックで node を作る',
        {},
        WIRING_TIMEOUT,
      ),
    ).toBeTruthy();
    expect(
      screen.queryByRole('region', { name: 'File がありません' }),
    ).toBeNull();

    // node が 1 つでもできれば案内は消える
    await addNode(user);
    await waitFor(
      () =>
        expect(screen.queryByText('ダブルクリックで node を作る')).toBeNull(),
      WIRING_TIMEOUT,
    );
  });
});

describe('App 結合: Deep Link (#251)', () => {
  /**
   * happy-dom の既定の URL (`about:blank`) では fragment を書けない。この describe の間だけ
   * http の URL で開く
   */
  const happyDOM = (
    globalThis as unknown as { happyDOM: { setURL(url: string): void } }
  ).happyDOM;
  beforeEach(() => happyDOM.setURL('http://127.0.0.1:5173/'));
  afterEach(() => happyDOM.setURL('about:blank'));

  const MISSING_FILE_ID = '00000000-0000-4000-8000-0000000000ff';
  const MISSING_SHEET_ID = '00000000-0000-4000-8000-0000000000fe';

  test(
    'URL は見ている view に追随し、その URL で開き直すと同じ view (branch) が出る',
    async () => {
      await world.activate('solo');
      render(<App />);
      const user = userEvent.setup();
      await createFile(user, FILE_NAME);
      await addNode(user);
      await waitFor(() => expect(renderedNodeCount()).toBe(1), WIRING_TIMEOUT);
      await waitFor(() =>
        expect(location.hash).toMatch(/^#\/v\/[^/]+\/[^/]+$/),
      );
      const trunkHash = location.hash;
      await createBranch(user, BRANCH_NAME);
      await openBranch(user, BRANCH_NAME);
      await addNode(user);
      await waitFor(() => expect(renderedNodeCount()).toBe(2), WIRING_TIMEOUT);
      await waitFor(() => expect(location.hash).toMatch(/^#\/v\/.+\/.+\/.+$/));
      const branchHash = location.hash;
      expect(branchHash.startsWith(`${trunkHash}/`)).toBe(true);

      // ヘッダから写すリンクも同じ view を指す
      await user.click(
        screen.getByRole('button', { name: 'この view のリンクを写す' }),
      );
      expect(await navigator.clipboard.readText()).toBe(
        `http://127.0.0.1:5173/${branchHash}`,
      );
      await screen.findByRole('button', { name: 'リンクを写しました' });

      // branch のタブを閉じて trunk だけにし、branch のリンクで開き直す
      await user.click(
        screen.getByRole('button', {
          name: `${FILE_NAME} / Sheet 1 (⎇ ${BRANCH_NAME}) を閉じる`,
        }),
      );
      await waitFor(() => expect(location.hash).toBe(trunkHash));
      cleanup();
      await world.activate('solo');
      history.replaceState(null, '', `/${branchHash}`);
      render(<App />);
      await waitFor(() => expect(renderedNodeCount()).toBe(2), WIRING_TIMEOUT);
      await screen.findByRole('button', { name: 'commit' }, WIRING_TIMEOUT);
      expect(location.hash).toBe(branchHash);
    },
    MERGER_TEST_MS,
  );

  test(
    '過去の時点のリンクは新しいタブで見るだけで開き、その時点の姿を出す (#73)',
    async () => {
      await world.activate('solo');
      render(<App />);
      const user = userEvent.setup();
      await createFile(user, FILE_NAME);
      await addNode(user);
      await waitFor(() => expect(renderedNodeCount()).toBe(1), WIRING_TIMEOUT);
      await waitFor(() =>
        expect(location.hash).toMatch(/^#\/v\/[^/]+\/[^/?]+$/),
      );
      const headHash = location.hash;

      // 1 つ目の node を置いた batch の時点
      const fileId = world.localStore().listFiles()[0]?.id as FileId;
      const placed = world
        .localStore()
        .getBatches(fileId)
        .filter((b) => b.ops.some((op) => op.kind === 'node.add'))
        .at(-1);
      if (!placed) throw new Error('node を置いた batch が無い');
      const firstNode = placed.ops.find((op) => op.kind === 'node.add')
        ?.target as NodeId;
      await addNode(user);
      await waitFor(() => expect(renderedNodeCount()).toBe(2), WIRING_TIMEOUT);

      const pastHash = `${headHash}?${new URLSearchParams([
        ...Object.entries({ ...placed.deps, [placed.actor]: placed.seq }).map(
          ([actor, seq]) => ['at', `${actor}@${seq}`],
        ),
        ['n', firstNode],
      ]).toString()}`;
      act(() => {
        history.replaceState(null, '', `/${pastHash}`);
        window.dispatchEvent(new HashChangeEvent('hashchange'));
      });

      await screen.findByText('過去の時点 · 読み取り専用', {}, WIRING_TIMEOUT);
      await waitFor(() => expect(renderedNodeCount()).toBe(1), WIRING_TIMEOUT);
      expect(
        screen.getByRole('tab', { name: `${FILE_NAME} / Sheet 1 · 時点` }),
      ).toBeTruthy();
      // 見るだけ: 編集の口は押せない
      expect(
        screen
          .getByRole('button', { name: '元に戻す' })
          .hasAttribute('disabled'),
      ).toBe(true);
      // URL はその時点のタブを指したまま
      expect(location.hash).toContain('?at=');

      // 最新のタブへ戻ると 2 つ
      await user.click(
        screen.getByRole('tab', { name: `${FILE_NAME} / Sheet 1` }),
      );
      await waitFor(() => expect(renderedNodeCount()).toBe(2), WIRING_TIMEOUT);
      expect(location.hash).toBe(headHash);
    },
    MERGER_TEST_MS,
  );

  test('手元に無い File のリンクは開かずに知らせる', async () => {
    // activate は端末の fragment を戻すので、リンクはその後に置く
    await world.activate('solo');
    history.replaceState(
      null,
      '',
      `/#/v/${MISSING_FILE_ID}/${MISSING_SHEET_ID}`,
    );
    render(<App />);
    await screen.findByText(/リンクの File はこの端末にありません/);
    expect(screen.queryAllByRole('tab')).toHaveLength(0);
  });
});

describe('App 結合: map の on/off (#182)', () => {
  const minimap = () => document.querySelector('.react-flow__minimap');

  test('ヘッダの map で消し、再読み込みの後も消えたまま、押せばまた出る', async () => {
    await world.activate('solo');
    render(<App />);
    const user = userEvent.setup();
    await createFile(user, FILE_NAME);
    await waitFor(() => expect(minimap()).not.toBeNull(), WIRING_TIMEOUT);

    await user.click(screen.getByRole('button', { name: 'map' }));
    await waitFor(() => expect(minimap()).toBeNull());

    cleanup();
    await world.activate('solo');
    render(<App />);
    const again = await screen.findByRole(
      'button',
      { name: 'map' },
      WIRING_TIMEOUT,
    );
    expect(again.getAttribute('aria-pressed')).toBe('false');
    expect(minimap()).toBeNull();

    await userEvent.setup().click(again);
    await waitFor(() => expect(minimap()).not.toBeNull());
  });
});

describe('App 結合: timeline view (#73)', () => {
  // 強調が URL に載ることも見るので、fragment を書ける URL で開く (Deep Link の describe と同じ)
  const happyDOM = (
    globalThis as unknown as { happyDOM: { setURL(url: string): void } }
  ).happyDOM;
  beforeEach(() => happyDOM.setURL('http://127.0.0.1:5173/'));
  afterEach(() => happyDOM.setURL('about:blank'));

  test(
    'version tree に trunk と branch の点が並び、inspector からその時点のグラフを新しいタブで見る',
    async () => {
      await world.activate('solo');
      render(<App />);
      const user = userEvent.setup();
      await createFile(user, FILE_NAME);
      await addNode(user);
      await waitFor(() => expect(renderedNodeCount()).toBe(1), WIRING_TIMEOUT);
      await createBranch(user, BRANCH_NAME);
      await openBranch(user, BRANCH_NAME);
      await addNode(user);
      await waitFor(() => expect(renderedNodeCount()).toBe(2), WIRING_TIMEOUT);
      await commitBranch(user, '最初の commit');

      await user.click(
        screen.getByRole('button', { name: '右サイドバーを広げる' }),
      );
      await user.click(screen.getByRole('tab', { name: 'timeline' }));
      const tree = await screen.findByRole(
        'region',
        { name: 'version tree' },
        WIRING_TIMEOUT,
      );
      // trunk の上に分岐、branch の上に commit
      await within(tree).findByRole(
        'button',
        { name: `branch ${BRANCH_NAME}` },
        WIRING_TIMEOUT,
      );
      await user.click(
        await within(tree).findByRole(
          'button',
          { name: '最初の commit' },
          WIRING_TIMEOUT,
        ),
      );

      // operation inspector: commit の詳細と、関係する要素 (branch で置いた node)
      const operation = await screen.findByRole('region', {
        name: 'operation inspector',
      });
      expect(within(operation).getByText('commit')).toBeTruthy();
      // 名前はその時点の姿から引く (読み込んでから出る)
      expect(
        await within(operation).findAllByText(/^node \S/, {}, WIRING_TIMEOUT),
      ).toHaveLength(1);
      const tabsBefore = screen.getAllByRole('tab', { name: /Sheet 1/ }).length;
      await user.click(
        within(operation).getByRole('button', {
          name: 'その時点のグラフを開く',
        }),
      );
      await screen.findByText('過去の時点 · 読み取り専用', {}, WIRING_TIMEOUT);
      await waitFor(() => expect(renderedNodeCount()).toBe(2), WIRING_TIMEOUT);
      expect(screen.getAllByRole('tab', { name: /Sheet 1/ })).toHaveLength(
        tabsBefore + 1,
      );

      // 開いている間は「元のグラフに戻る」になり、押すと時点のタブを閉じて開く前のタブ (b1) へ戻る
      await user.click(
        within(operation).getByRole('button', { name: '元のグラフに戻る' }),
      );
      await waitFor(() =>
        expect(screen.getAllByRole('tab', { name: /Sheet 1/ })).toHaveLength(
          tabsBefore,
        ),
      );
      expect(screen.queryByText('過去の時点 · 読み取り専用')).toBeNull();
      await screen.findByRole('button', { name: 'commit' }, WIRING_TIMEOUT);
      expect(
        within(operation).getByRole('button', {
          name: 'その時点のグラフを開く',
        }),
      ).toBeTruthy();
      // 同じ点をもう一度押すと inspector を閉じる
      await user.click(
        within(tree).getByRole('button', { name: '最初の commit' }),
      );
      expect(
        screen.queryByRole('region', { name: 'operation inspector' }),
      ).toBeNull();

      // trunk の最初の変更 (node を置いた) を広げて選ぶと change inspector
      const firstRun = within(tree).getAllByRole('button', {
        name: /件の変更$/,
      })[0] as HTMLElement;
      await user.click(firstRun);
      expect(firstRun.getAttribute('aria-expanded')).toBe('true');
      const changes = within(tree).getAllByRole('button', { pressed: false });
      const nodeAdded = changes.find((b) =>
        /\d{1,2}:\d{2}/.test(b.textContent ?? ''),
      );
      if (!nodeAdded) throw new Error('change point が出ていない');
      await user.click(nodeAdded);
      const change = await screen.findByRole('region', {
        name: 'change inspector',
      });
      expect(
        within(change).getAllByText(/^node を追加/).length,
      ).toBeGreaterThan(0);

      // 関係する要素を押すと、その要素を強調してその時点 (node 1 つ) を新しいタブで開く
      await user.click(
        await within(change).findByRole(
          'button',
          { name: /^node \S/ },
          WIRING_TIMEOUT,
        ),
      );
      await waitFor(() => expect(renderedNodeCount()).toBe(1), WIRING_TIMEOUT);
      await waitFor(() => expect(location.hash).toContain('&n='));
    },
    MERGER_TEST_MS,
  );

  test('actor は DID ではなく handle で出る', async () => {
    const user = await startOn('alice', ALICE);
    await createFile(user, FILE_NAME);
    await addNode(user);
    await waitFor(() => expect(renderedNodeCount()).toBe(1), WIRING_TIMEOUT);
    await user.click(
      screen.getByRole('button', { name: '右サイドバーを広げる' }),
    );
    await user.click(screen.getByRole('tab', { name: 'timeline' }));
    const tree = await screen.findByRole(
      'region',
      { name: 'version tree' },
      WIRING_TIMEOUT,
    );
    await user.click(
      await within(tree).findByRole(
        'button',
        { name: /件の変更$/ },
        WIRING_TIMEOUT,
      ),
    );
    await waitFor(
      () =>
        expect(
          within(tree).getAllByText(new RegExp(ALICE.handle)).length,
        ).toBeGreaterThan(0),
      WIRING_TIMEOUT,
    );
    expect(within(tree).queryByText(/did:plc:/)).toBeNull();
  });
});

describe('App 結合: ツリーの並べ方 (#443)', () => {
  /** サイドバーに出ている File の名前を、画面の上から順に */
  const fileOrder = (names: string[]) =>
    names
      .map((name) => ({ name, el: screen.getByText(name, { exact: true }) }))
      .sort((a, b) =>
        a.el.compareDocumentPosition(b.el) & Node.DOCUMENT_POSITION_FOLLOWING
          ? -1
          : 1,
      )
      .map(({ name }) => name);

  test('名前順に切り替えると File が名前で並び、再読み込みしても端末が覚えている', async () => {
    await world.activate('solo');
    render(<App />);
    const user = userEvent.setup();
    await createFile(user, 'beta');
    await createFile(user, 'alpha');
    // 既定は作った順
    expect(fileOrder(['beta', 'alpha'])).toEqual(['beta', 'alpha']);

    await user.selectOptions(
      screen.getByLabelText('Folder・File・Sheet の並べ方'),
      'name-asc',
    );
    expect(fileOrder(['beta', 'alpha'])).toEqual(['alpha', 'beta']);

    cleanup();
    await world.activate('solo');
    render(<App />);
    await screen.findByText('beta', { exact: true }, WIRING_TIMEOUT);
    expect(fileOrder(['beta', 'alpha'])).toEqual(['alpha', 'beta']);
  });
});
