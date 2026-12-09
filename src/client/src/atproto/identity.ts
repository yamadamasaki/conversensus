/**
 * ハンドル名と DID の解決 (step2 Phase 1、#342 で PDS をまたぐ形に)
 *
 * UI の入力は**ハンドル名**だが、参加コードに載るのも名簿に載るのも **DID** である。
 * ハンドルは付け替えられるが DID は変わらないので、記録に残すのは DID でなければならない。
 *
 * step2 はここで「その DID がこの PDS に属するか」も判定し、名簿の pre 条件にしていた
 * (他の PDS のアカウントの招待は無効)。#342 で外した (計画 `refine-342-cross-pds.md` Q2)。
 */

import type { Did } from '@conversensus/shared';
import { createLabelCache } from '../display/labelCache';
import { claimedHandleOf, getAgent } from './client';

export type VerifyHandleDeps = {
  /** DID 文書が名乗るハンドル */
  claimedHandle: (did: Did) => Promise<string | null>;
  /** ハンドル → DID */
  resolveHandle: (handle: string) => Promise<Did | null>;
};

/**
 * DID のハンドルを、**双方向に確かめてから**返す。確かめられなければ null。
 *
 * DID 文書の `alsoKnownAs` は DID の持ち主が書いた主張で、誰のドメインでも名乗れる。
 * 名乗ったハンドルを引き直して同じ DID に戻れば、そのドメインの持ち主も認めている
 * (atproto の双方向の確認)。引き直しは自分たちの PDS に頼む (`resolveHandle`)。
 * **名乗る側の PDS には頼まない** — 他の PDS は偽れる。
 *
 * 以前は自分の PDS の `describeRepo` でハンドルを引いていたが、PDS はホストしていない repo に
 * 答えない (#342 F4)。
 */
export async function verifiedHandleOf(
  did: Did,
  deps: VerifyHandleDeps,
): Promise<string | null> {
  // DID でないもの (import した File の書き手 `genesis`、未ログインの `local`) は問い合わせない (#382)
  if (!did.startsWith('did:')) return null;
  const claimed = await deps.claimedHandle(did);
  if (!claimed) return null;
  return (await deps.resolveHandle(claimed)) === did ? claimed : null;
}

/**
 * DID → ハンドル名。
 *
 * 名簿が持つのは DID だが、画面に出すのはハンドル名である
 * (`deepse/requirements/spec/participation.md` の図)。**記録にハンドル名を持たない**のは、
 * 付け替えられた瞬間に記録が嘘になるからで、だから見せる直前に引く。
 * 確かめられないハンドルは出さず、DID を出す (`labelCache` の既定)。
 */
export const handleLabels = createLabelCache<Did>({
  what: 'ハンドル名',
  fetch: async (dids) => {
    const found = new Map<Did, string>();
    await Promise.all(
      dids.map(async (did) => {
        const handle = await verifiedHandleOf(did, {
          claimedHandle: claimedHandleOf,
          resolveHandle,
        });
        if (handle) found.set(did, handle);
      }),
    );
    return found;
  },
});

/**
 * ハンドル名から DID を引く。解決できなければ `null`。
 *
 * 自分たちの PDS に頼む。PDS は自分のハンドルは自分の DB で、他のハンドルは DNS か
 * `https://<handle>/.well-known/atproto-did` で引く (開発用 PDS で確かめた)。
 */
export async function resolveHandle(handle: string): Promise<Did | null> {
  try {
    const res = await getAgent().api.com.atproto.identity.resolveHandle({
      handle,
    });
    return res.data.did;
  } catch {
    // 存在しないハンドルは 400 で返る。呼び出し側は「見つからない」として扱えばよい
    return null;
  }
}
