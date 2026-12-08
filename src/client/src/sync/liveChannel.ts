/**
 * conversensus の流れの合図 (#252)。近リアルタイム同期の部品 (`@conversensus/atproto-live`、#310) に、
 * conversensus の意味を 2 つだけ入れる:
 *
 * - **合図を出す collection**: グラフの op-log と判断ログ (名簿)。どちらも File の受信を要る
 * - **合図の鍵**: rkey の中の File の id
 *
 * 合図は collection と rkey だけで絞り、DID では絞らない。参加者でない人の書き込みで合図が来ても、
 * 受信の検査が取り込まないので、名簿をここに持ち込まない。
 *
 * 繋ぐ先は今は自分の PDS 1 つ (全員がそこにいる)。連合では、開いている File の参加者の PDS を DID から
 * 解決して渡す。
 */

import {
  createWebSocket,
  type FirehoseCommit,
  type LiveHint as GenericLiveHint,
  type LiveSignal as GenericLiveSignal,
  LiveChannel,
} from '@conversensus/atproto-live';
import type { FileId } from '@conversensus/shared';
import { parseBatchRkey } from '../atproto/batchRkey';
import { NSID } from '../atproto/types';

/** 合図を出す collection。グラフの op-log と判断ログ (名簿) は、どちらも File の受信を要る */
const HINTED_COLLECTIONS: ReadonlySet<string> = new Set([
  NSID.batch,
  NSID.judgment,
]);

/** File への合図。`key` が `null` なら「取りこぼしたかもしれない」 */
export type LiveHint = GenericLiveHint<FileId>;
/** 受信の側 (`FileSession`・常駐の agent) が見る口 */
export type LiveSignal = GenericLiveSignal<FileId>;

/** commit 1 つから、書き込みのあった File を引く */
export function fileHintKeys(commit: FirehoseCommit): FileId[] {
  const files: FileId[] = [];
  for (const { collection, rkey } of commit.paths) {
    if (!HINTED_COLLECTIONS.has(collection)) continue;
    const parsed = parseBatchRkey(rkey);
    if (parsed) files.push(parsed.fileId);
  }
  return files;
}

/** 回してよいかの口。ブラウザは「画面を見ていて回線がある」とき */
export type Activity = {
  isActive: () => boolean;
  watchActivity: (onChange: () => void) => () => void;
};

/** 画面を見ていて回線があるときだけ繋ぐ・取りに行く */
export const browserActivity: Activity = {
  isActive: () => !document.hidden && navigator.onLine,
  watchActivity: (onChange) => {
    document.addEventListener('visibilitychange', onChange);
    window.addEventListener('online', onChange);
    window.addEventListener('offline', onChange);
    return () => {
      document.removeEventListener('visibilitychange', onChange);
      window.removeEventListener('online', onChange);
      window.removeEventListener('offline', onChange);
    };
  },
};

/** File への合図を配る流れを作る */
export function fileLiveChannel(
  pdsUrls: readonly string[],
  activity: Activity,
  options: { reconnectMinMs?: number; reconnectMaxMs?: number } = {},
): LiveChannel<FileId> {
  return new LiveChannel<FileId>({
    pdsUrls,
    keysOf: fileHintKeys,
    createSocket: createWebSocket,
    ...activity,
    ...options,
  });
}

/** ブラウザの口で作る。画面を見ていて回線があるときだけ繋ぐ */
export function browserLiveChannel(
  pdsUrls: readonly string[],
): LiveChannel<FileId> {
  return fileLiveChannel(pdsUrls, browserActivity);
}
