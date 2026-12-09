import { describe, expect, test } from 'bun:test';
import fc from 'fast-check';
import {
  createDidResolver,
  type Did,
  type DidSummary,
  didDocumentUrl,
  pdsUrlsOf,
  summarizeDidDocument,
} from './didResolver';

const CAROL = 'did:plc:i2n3rfytkyfc2s7gccs7zeip' as Did;
const PDS2 = 'http://localhost:3001';

function documentOf(did: Did, pds: string, handle = 'carol.pds2.test') {
  return {
    id: did,
    alsoKnownAs: [`at://${handle}`],
    service: [
      {
        id: '#atproto_pds',
        type: 'AtprotoPersonalDataServer',
        serviceEndpoint: pds,
      },
    ],
  };
}

describe('didDocumentUrl', () => {
  test('did:plc は plc.directory に引く', () => {
    expect(didDocumentUrl(CAROL)).toBe(`https://plc.directory/${CAROL}`);
    expect(didDocumentUrl(CAROL, 'http://plc.local/')).toBe(
      `http://plc.local/${CAROL}`,
    );
  });

  test('did:web はホストの /.well-known/did.json に引く。ポートは %3A', () => {
    expect(didDocumentUrl('did:web:example.com' as Did)).toBe(
      'https://example.com/.well-known/did.json',
    );
    expect(didDocumentUrl('did:web:localhost%3A3001' as Did)).toBe(
      'https://localhost:3001/.well-known/did.json',
    );
  });

  test('path 付きの did:web と、ほかの method は引かない', () => {
    expect(didDocumentUrl('did:web:example.com:user:alice' as Did)).toBeNull();
    expect(didDocumentUrl('did:web:' as Did)).toBeNull();
    expect(didDocumentUrl('did:key:z6Mk' as Did)).toBeNull();
    expect(didDocumentUrl('genesis' as Did)).toBeNull();
  });
});

describe('summarizeDidDocument', () => {
  test('PDS の向け先と、名乗っているハンドルを読む', () => {
    expect(summarizeDidDocument(CAROL, documentOf(CAROL, PDS2))).toEqual({
      pds: PDS2,
      claimedHandle: 'carol.pds2.test',
    });
  });

  test('service の id は <did>#atproto_pds の書き方も読む', () => {
    const doc = documentOf(CAROL, PDS2);
    doc.service[0].id = `${CAROL}#atproto_pds`;
    expect(summarizeDidDocument(CAROL, doc)?.pds).toBe(PDS2);
  });

  test('ハンドルを名乗っていなければ null', () => {
    const doc = { ...documentOf(CAROL, PDS2), alsoKnownAs: [] };
    expect(summarizeDidDocument(CAROL, doc)).toEqual({
      pds: PDS2,
      claimedHandle: null,
    });
  });

  test('⚠️ 別の DID の文書は使わない (向け先をすり替えられない)', () => {
    const other = 'did:plc:someoneelse' as Did;
    expect(summarizeDidDocument(CAROL, documentOf(other, PDS2))).toBeNull();
  });

  test('PDS の向け先が無い・URL でない・種類が違うなら null', () => {
    expect(summarizeDidDocument(CAROL, { id: CAROL })).toBeNull();
    expect(
      summarizeDidDocument(CAROL, documentOf(CAROL, 'javascript:alert(1)')),
    ).toBeNull();
    const doc = documentOf(CAROL, PDS2);
    doc.service[0].type = 'BskyFeedGenerator';
    expect(summarizeDidDocument(CAROL, doc)).toBeNull();
  });

  test('どんな値を渡しても投げない (他人が書いた文書を読む)', () => {
    fc.assert(
      fc.property(fc.anything(), (value) => {
        summarizeDidDocument(CAROL, value);
      }),
    );
  });
});

describe('createDidResolver', () => {
  function world(respond: (url: string) => Response | Promise<Response>) {
    const calls: string[] = [];
    let clock = 0;
    const resolve = createDidResolver({
      fetch: async (url) => {
        calls.push(url);
        return respond(url);
      },
      now: () => clock,
      ttlMs: 1000,
    });
    return {
      resolve,
      calls,
      advance: (ms: number) => {
        clock += ms;
      },
    };
  }

  test('引いた結果を期限の間は使い回し、同時に引いても問い合わせは 1 回', async () => {
    const w = world(() => Response.json(documentOf(CAROL, PDS2)));
    const [a, b] = await Promise.all([w.resolve(CAROL), w.resolve(CAROL)]);
    expect(a?.pds).toBe(PDS2);
    expect(b).toEqual(a);
    w.advance(999);
    await w.resolve(CAROL);
    expect(w.calls).toHaveLength(1);
  });

  test('期限が切れたら引き直す (PDS の引っ越しに追いつく)', async () => {
    let pds = PDS2;
    const w = world(() => Response.json(documentOf(CAROL, pds)));
    await w.resolve(CAROL);
    pds = 'https://moved.example';
    w.advance(1000);
    expect((await w.resolve(CAROL))?.pds).toBe('https://moved.example');
    expect(w.calls).toHaveLength(2);
  });

  test('引けなかったことは覚えず、次に引き直す', async () => {
    let up = false;
    const w = world(() =>
      up
        ? Response.json(documentOf(CAROL, PDS2))
        : new Response('down', { status: 503 }),
    );
    expect(await w.resolve(CAROL)).toBeNull();
    up = true;
    expect((await w.resolve(CAROL))?.pds).toBe(PDS2);
    expect(w.calls).toHaveLength(2);
  });

  test('通信が投げても null を返す', async () => {
    const w = world(() => {
      throw new TypeError('Failed to fetch');
    });
    expect(await w.resolve(CAROL)).toBeNull();
  });

  test('対応しない DID は問い合わせない', async () => {
    const w = world(() => Response.json({}));
    expect(await w.resolve('genesis' as Did)).toBeNull();
    expect(w.calls).toEqual([]);
  });
});

describe('pdsUrlsOf', () => {
  test('DID たちの PDS を重複なしで返し、分からない DID は落とす', async () => {
    const table: Record<Did, DidSummary | null> = {
      'did:plc:alice': { pds: 'http://pds1', claimedHandle: null },
      'did:plc:bob': { pds: 'http://pds1', claimedHandle: null },
      'did:plc:carol': { pds: 'http://pds2', claimedHandle: null },
      'did:plc:gone': null,
    };
    const asked: Did[] = [];
    const resolve = async (did: Did) => {
      asked.push(did);
      return table[did] ?? null;
    };
    const urls = await pdsUrlsOf(resolve, [
      'did:plc:alice',
      'did:plc:bob',
      'did:plc:carol',
      'did:plc:gone',
      'did:plc:alice',
    ]);
    expect(urls.sort()).toEqual(['http://pds1', 'http://pds2']);
    // 同じ DID は 1 回だけ引く
    expect(asked.filter((d) => d === 'did:plc:alice')).toHaveLength(1);
  });
});
