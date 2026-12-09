import { describe, expect, test } from 'bun:test';
import { createDidResolver } from '@conversensus/atproto-live';
import type { Did } from '@conversensus/shared';
import { createFakePds } from './fakePds';
import { createFakePlc } from './fakePlc';

const ALICE = {
  did: 'did:plc:alice' as Did,
  handle: 'alice.test',
  password: 'p',
};
const CAROL = {
  did: 'did:plc:carol' as Did,
  handle: 'carol.pds2.test',
  password: 'p',
};

describe('createFakePlc', () => {
  const pds1 = createFakePds('http://localhost:3000');
  const pds2 = createFakePds('http://localhost:3001');
  pds1.addAccount(ALICE);
  pds2.addAccount(CAROL);
  const plc = createFakePlc([pds1, pds2]);
  const resolve = createDidResolver({
    fetch: async (url) => plc.fetch(new Request(url)),
  });

  test('本物の解決器を通すと、DID ごとにアカウントのある PDS を指す', async () => {
    expect(await resolve(ALICE.did)).toEqual({
      pds: 'http://localhost:3000',
      claimedHandle: 'alice.test',
    });
    expect((await resolve(CAROL.did))?.pds).toBe('http://localhost:3001');
  });

  test('どの PDS にもいない DID は 404 (解決は null)', async () => {
    expect(await resolve('did:plc:nobody' as Did)).toBeNull();
  });

  test('plc.directory 宛ての URL だけを受ける', () => {
    expect(plc.handles(new URL('https://plc.directory/did:plc:alice'))).toBe(
      true,
    );
    expect(plc.handles(new URL('http://localhost:3000/xrpc/x'))).toBe(false);
  });
});
