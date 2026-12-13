/**
 * @conversensus/atproto-live — PDS の firehose を合図にする近リアルタイム同期 (#252、#310)
 *
 * conversensus の意味を持たない。使う側への条件は 1 つだけ: 何度読み直しても同じ結果になる取得の
 * 経路 (`startLiveSync` の `run`) を持っていること。合図の鍵 (`LiveChannel` の `keysOf`) も使う側が決める。
 *
 * 3 層: フレームを解く (`firehose`) → PDS に繋いで合図を配る (`LiveChannel`) → 合図で取りに行く
 * (`startLiveSync`)。繋ぐ先の PDS は参加者の DID から引く (`didResolver`、#342)
 */

export {
  createDidResolver,
  DID_RESOLUTION_TTL_MS,
  type Did,
  type DidResolver,
  type DidResolverDeps,
  type DidSummary,
  didDocumentUrl,
  isDidString,
  PLC_DIRECTORY_URL,
  pdsUrlsOf,
  summarizeDidDocument,
} from './didResolver';
export {
  type CommitPath,
  decodeFirehoseFrame,
  type FirehoseCommit,
  firehoseUrlOf,
  SUBSCRIBE_REPOS_PATH,
} from './firehose';
export {
  createHeavyPdsMemory,
  createWebSocket,
  HEAVY_PDS_TTL_MS,
  type HeavyPdsMemory,
  LiveChannel,
  type LiveChannelDeps,
  type LiveHint,
  type LiveSignal,
  RECONNECT_MAX_MS,
  RECONNECT_MIN_MS,
  type SocketHandlers,
  type SocketLike,
  WASTE_WINDOW_MS,
  WASTED_FRAMES_PER_WINDOW,
} from './liveChannel';
export {
  type LiveSync,
  type LiveSyncDeps,
  RETRY_MIN_MS,
  type RunOutcome,
  type SyncTarget,
  startLiveSync,
} from './liveSync';
