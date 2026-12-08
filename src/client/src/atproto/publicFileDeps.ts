/**
 * 参加していない人が File を読むときの口 (#432 R2, `readPublicFile` の deps)
 *
 * 参加者の同期と同じ読み方 (名簿は `loadRoster`、batch は rkey の範囲取得) だが、**書く経路を通さない**:
 * 起点の修復 (`ensureOwnGenesis`) も、送信の列 (`RemoteSyncQueue`) も無い。ログインしていなければ
 * `getAgent()` は自分たちの PDS への認証の無い Agent を返し、`listRecords` は誰でも読める
 */

import type { ReadPublicFileDeps } from '../sync/readPublicFile';
import { toRemoteBatches } from './atprotoSyncProvider';
import { batches } from './collections';
import { loadRoster } from './judgmentStore';

export const publicFileDeps: ReadPublicFileDeps = {
  loadRoster,
  pullRemoteForFile: async (fileId, repo) =>
    toRemoteBatches(await batches.listByFile(fileId, { repo })),
};
