import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import type { Did } from '@conversensus/shared';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import App from './App';
import { NSID } from './atproto/types';
import {
  addNode,
  createFile,
  invite,
  login,
  openFileNamed,
  participate,
  renderedNodeCount,
  syncNow,
  WIRING_TIMEOUT,
  waitForResumedSession,
} from './testing/appDriver';
import {
  type AppWorld,
  createAppWorld,
  PDS_ORIGIN,
  PDS2_ORIGIN,
} from './testing/appWorld';
import type { FakeAccount, FakePds } from './testing/fakePds';

/** 1 つ目の PDS のアカウント */
const ALICE: FakeAccount = {
  did: 'did:plc:alice000000000000000000' as Did,
  handle: 'alice.test',
  password: 'alice-pw',
};
/** 2 つ目の PDS のアカウント */
const CAROL: FakeAccount = {
  did: 'did:plc:carol000000000000000000' as Did,
  handle: 'carol.pds2.test',
  password: 'carol-pw',
};
const FILE_NAME = 'PDS をまたぐ File';

let world: AppWorld;
let signedInDevices: Set<string>;

beforeEach(async () => {
  world = await createAppWorld();
  signedInDevices = new Set();
  world.pds.addAccount(ALICE);
  world.pds2.addAccount(CAROL);
});

afterEach(async () => {
  cleanup();
  expect(world.unhandled).toEqual([]);
  await world.dispose();
});

/** 端末を切り替えて App を描き、その端末の PDS にログインした状態にする */
async function startOn(account: FakeAccount, pds: FakePds) {
  cleanup();
  await world.activate(account.handle, { pds });
  render(<App />);
  const user = userEvent.setup();
  if (signedInDevices.has(account.handle)) {
    await waitForResumedSession(account);
  } else {
    await login(user, account);
    signedInDevices.add(account.handle);
  }
  return user;
}

describe('App 結合: 別の PDS の人と共同作業する (#342 R6)', () => {
  test('alice (PDS 1) が carol (PDS 2) を DID で招待し、carol の編集が alice の画面に届く', async () => {
    // alice: File を作り、carol を **DID で** 招待する。alice の PDS は carol のハンドルを引けない
    // (開発用の 2 台目の PDS と同じ。本番では各 PDS が well-known で答える)
    let user = await startOn(ALICE, world.pds);
    await createFile(user, FILE_NAME);
    const code = await invite(user, { ...CAROL, handle: CAROL.did });
    await syncNow(user);

    // 招待中の carol の PDS にも流れを繋ぐ (承認の書き込みを合図で受けるため)
    await waitFor(
      () => expect(world.live.pdsUrls).toEqual([PDS_ORIGIN, PDS2_ORIGIN]),
      WIRING_TIMEOUT,
    );

    // carol: 参加コードで参加する。名簿は alice の repo (PDS 1) から読む
    user = await startOn(CAROL, world.pds2);
    await participate(user, code, FILE_NAME);
    await addNode(user);
    await waitFor(() => expect(renderedNodeCount()).toBe(1), WIRING_TIMEOUT);
    await syncNow(user);

    // carol の op-log と判断は **carol の PDS にだけ** 書かれる
    await waitFor(
      () =>
        expect(
          world.pds2.records(CAROL.did, NSID.batch).length,
        ).toBeGreaterThan(0),
      WIRING_TIMEOUT,
    );
    expect(world.pds.records(CAROL.did, NSID.batch)).toEqual([]);
    expect(world.pds2.records(CAROL.did, NSID.judgment).length).toBeGreaterThan(
      0,
    );

    // alice: 同期すると、carol の PDS から carol の承認と編集を読み、node が描かれる
    user = await startOn(ALICE, world.pds);
    await openFileNamed(user, FILE_NAME);
    await syncNow(user);
    await waitFor(() => expect(renderedNodeCount()).toBe(1), WIRING_TIMEOUT);
    expect(screen.queryByText(/見つからない|PDS が分からない/)).toBeNull();
  });
});
