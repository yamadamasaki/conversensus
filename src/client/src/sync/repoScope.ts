/**
 * 同期の 1 回で、どの repo を読むか (#470)
 *
 * 受信は既読位置を持たず、読む repo ごとにその File の op-log を頭から読む (`receiveParticipantBatches`
 * 冒頭)。大きな File では 1 つの repo が数十ページになるので、**契機ごとに読む先を絞る**:
 *
 * | 契機 | 読む repo |
 * | --- | --- |
 * | 始めたとき・画面に戻ったとき・出どころの分からない合図 (`full`) | すべて |
 * | 書き込みの合図 | 書いた repo |
 * | `null` の合図 (PDS への繋がりが変わった) | その PDS の repo |
 * | ポーリング (合図の来ない PDS がある) | 合図の来ない PDS の repo |
 * | ポーリング (すべての PDS から合図が来る・流れが無い) | すべて (合図が抜けたときの保険) |
 * | やり直し (#475、前の回で読めなかった repo) | その repo (`repos` に入っている) |
 *
 * **PDS の分からない repo は合図が来ない repo として扱う** — 繋ぐ先にできないので、ポーリングでしか拾えない。
 */

import { firehoseUrlOf, type SyncTarget } from '@conversensus/atproto-live';
import type { Did, FileId } from '@conversensus/shared';
import type { LiveSignal } from './liveChannel';

/** 読む repo。`all` でなければ、repo ごとに `includes` で決める */
export type RepoScope =
  | { all: true }
  | { all: false; includes: (did: Did) => Promise<boolean> };

export const ALL_REPOS: RepoScope = { all: true };

/** 読むか。`all` なら PDS を引かない */
export function scopeIncludes(scope: RepoScope, did: Did): Promise<boolean> {
  return scope.all ? Promise.resolve(true) : scope.includes(did);
}

/** 同じ PDS か。URL の書き方 (末尾の `/` など) の違いを均す */
function samePds(a: string, b: string): boolean {
  return firehoseUrlOf(a) === firehoseUrlOf(b);
}

export type RepoScopeDeps = {
  /** 流れ。無ければ合図は来ない */
  live: LiveSignal | null;
  /** DID の PDS の URL。分からなければ null */
  pdsOf: (did: Did) => Promise<string | null>;
};

/** 契機から、読む repo を決める (冒頭の表) */
export function repoScopeOf(
  target: SyncTarget<FileId>,
  { live, pdsOf }: RepoScopeDeps,
): RepoScope {
  if (target.full) return ALL_REPOS;
  if (target.periodic && (!live || live.isConnected())) return ALL_REPOS;
  const pdss = [...target.pdss];
  return {
    all: false,
    includes: async (did) => {
      if (target.repos.has(did)) return true;
      if (pdss.length === 0 && !target.periodic) return false;
      const pds = await pdsOf(did);
      if (pds !== null && pdss.some((changed) => samePds(changed, pds)))
        return true;
      // ここに来るポーリングは、合図の来ない PDS があるとき (流れがあり、すべてには繋がっていない)
      return target.periodic && (pds === null || !live?.covers(pds));
    },
  };
}
