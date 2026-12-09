import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import type { Did } from '@conversensus/shared';
import { createFakePds, type FakeAccount } from '../testing/fakePds';
import { createFakePlc } from '../testing/fakePlc';
import {
  agentToRead,
  login,
  logout,
  RepoUnreachableError,
  setAuthBackend,
  setDidResolver,
} from './client';
import { passwordAuth } from './passwordAuth';

const PDS1 = 'http://localhost:3000';
const PDS2 = 'http://localhost:3001';
const ALICE: FakeAccount = {
  did: 'did:plc:alice000000000000000000' as Did,
  handle: 'alice.test',
  password: 'pw',
};
const CAROL: FakeAccount = {
  did: 'did:plc:carol000000000000000000' as Did,
  handle: 'carol.pds2.test',
  password: 'pw',
};

/** 他の repo の持ち主を、その repo を読みに行った先の PDS に答えさせる */
async function handleSeenThrough(did: Did): Promise<string> {
  const reader = await agentToRead(did);
  const res = await reader.com.atproto.repo.describeRepo({ repo: did });
  return res.data.handle;
}

describe('agentToRead (#342 R1)', () => {
  const realFetch = globalThis.fetch;
  const requested: string[] = [];

  beforeEach(() => {
    const pds1 = createFakePds(PDS1);
    const pds2 = createFakePds(PDS2);
    pds1.addAccount(ALICE);
    pds2.addAccount(CAROL);
    const plc = createFakePlc([pds1, pds2]);
    requested.length = 0;
    globalThis.fetch = (async (
      input: RequestInfo | URL,
      init?: RequestInit,
    ) => {
      const request = new Request(input, init);
      const url = new URL(request.url);
      requested.push(url.origin);
      if (plc.handles(url)) return plc.fetch(request);
      if (pds1.handles(url)) return pds1.fetch(request);
      if (pds2.handles(url)) return pds2.fetch(request);
      return new Response('unhandled', { status: 599 });
    }) as typeof fetch;
    setDidResolver(null);
    setAuthBackend(passwordAuth(PDS1));
  });

  afterEach(async () => {
    await logout();
    setAuthBackend(null);
    setDidResolver(null);
    globalThis.fetch = realFetch;
  });

  test('他の PDS の repo は、その DID の PDS へ読みに行く', async () => {
    await login(ALICE.handle, ALICE.password);
    expect(await handleSeenThrough(CAROL.did)).toBe('carol.pds2.test');
    expect(requested).toContain(PDS2);
  });

  test('ログインしていなくても読める (読む口は認証が要らない)', async () => {
    expect(await handleSeenThrough(CAROL.did)).toBe('carol.pds2.test');
    expect(await handleSeenThrough(ALICE.did)).toBe('alice.test');
  });

  test('自分の repo はセッションの Agent で読み、DID を解決しない', async () => {
    await login(ALICE.handle, ALICE.password);
    requested.length = 0;
    expect(await handleSeenThrough(ALICE.did)).toBe('alice.test');
    expect(requested).not.toContain('https://plc.directory');
  });

  test('DID を解決できなければ RepoUnreachableError', async () => {
    const nobody = 'did:plc:nobody0000000000000000' as Did;
    const error = await agentToRead(nobody).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(RepoUnreachableError);
    expect((error as RepoUnreachableError).did).toBe(nobody);
  });
});
