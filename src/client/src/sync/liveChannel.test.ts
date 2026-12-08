import { describe, expect, test } from 'bun:test';
import type { Actor, FileId } from '@conversensus/shared';
import { batchRkey } from '../atproto/batchRkey';
import { NSID } from '../atproto/types';
import { fileHintKeys } from './liveChannel';

const FILE_A = '00000000-0000-4000-8000-00000000000a' as FileId;
const FILE_B = '00000000-0000-4000-8000-00000000000b' as FileId;
const rkey = (fileId: FileId) =>
  batchRkey(fileId, 'did:plc:bob#dev' as Actor, 1);

describe('fileHintKeys (#252・#310)', () => {
  test('グラフの op-log と判断ログの書き込みは、その File への合図の鍵にする', () => {
    expect(
      fileHintKeys({
        did: 'did:plc:bob',
        paths: [
          { collection: NSID.batch, rkey: rkey(FILE_A) },
          { collection: NSID.judgment, rkey: rkey(FILE_B) },
        ],
      }),
    ).toEqual([FILE_A, FILE_B]);
  });

  test('ほかの collection (Bluesky の投稿・Folder) と、File の id を含まない rkey は合図にしない', () => {
    expect(
      fileHintKeys({
        did: 'did:plc:bob',
        paths: [
          { collection: 'app.bsky.feed.post', rkey: '3l3qo2vutsw2b' },
          { collection: NSID.folder, rkey: rkey(FILE_A) },
          { collection: NSID.batch, rkey: 'not-a-batch-rkey' },
        ],
      }),
    ).toEqual([]);
  });
});
