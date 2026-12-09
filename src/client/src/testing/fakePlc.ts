/**
 * App 結合テスト用の PLC directory (#342 R1)。
 *
 * 他の actor の repo は、DID 文書が指す PDS へ読みに行く (`atproto/client.ts` の `agentToRead`)。
 * 本物の解決 (`didResolver.ts`) を通すため、`https://plc.directory/<did>` を `fetch` の所で受け、
 * 偽の PDS たちのアカウントから DID 文書を返す。PDS が 2 つあれば、DID ごとに別の PDS を指す。
 */

import { PLC_DIRECTORY_URL } from '@conversensus/atproto-live';
import type { Did } from '@conversensus/shared';
import type { FakePds } from './fakePds';

export type FakePlc = {
  handles: (url: URL) => boolean;
  fetch: (request: Request) => Response;
};

export function createFakePlc(pdses: readonly FakePds[]): FakePlc {
  const origin = new URL(PLC_DIRECTORY_URL).origin;
  return {
    handles: (url) => url.origin === origin,
    fetch: (request) => {
      const did = decodeURIComponent(
        new URL(request.url).pathname.slice(1),
      ) as Did;
      for (const pds of pdses) {
        const document = pds.didDocument(did);
        if (document) return Response.json(document);
      }
      return new Response('DID not registered', { status: 404 });
    },
  };
}
