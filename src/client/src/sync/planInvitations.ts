/**
 * 参加依頼を書く前に、通る分と通らない分を仕分ける (step2)
 *
 * 仕様: `deepse/requirements/spec/participation.md`
 * 「依頼相手が見つからなかったり, すでに参加中であったりする場合には, その旨をダイアログで知らせる」
 *
 * **書いても畳み込みが捨てるもの・届かないものを書かない。**見つからないハンドル・既に参加している人は
 * 判断ログに書いたところで pre 条件で落ちる。PDS が分からない DID は、書いても相手の repo を読めない。
 * それらを書かず、その場で理由を返す。
 *
 * **ハンドルの代わりに DID も入れられる** (#342)。ハンドルを引けない相手 (開発用の 2 台目の PDS、
 * 自分の PDS がハンドルを引けない場合) でも DID が分かれば招待できる。
 *
 * **通る分は書く。**5 人中 1 人が見つからないときに 4 人分を捨てると打ち直しになる。
 * 仕分けであって、可否の判定ではない。
 *
 * 依頼を出す UI から切り離してあるのは、**ネットワークの口を差し替えて確かめられる
 * ようにする**ためである (hook は具体のモジュールを直接束ねているので単体で触れない)。
 */

import { isDidString } from '@conversensus/atproto-live';
import type { Did } from '@conversensus/shared';
import { messages } from '../i18n/messages';

export type PlanInvitationsDeps = {
  /** ハンドル名から DID を引く。解決できなければ `null` */
  resolveHandle: (handle: string) => Promise<Did | null>;
  /**
   * その DID の PDS が分かるか (DID 文書を引けるか)。#342 で「この PDS に属するか」から替えた —
   * 別の PDS の人も招待できるが、PDS が分からなければその人の repo を読めない
   */
  isReachable: (did: Did) => Promise<boolean>;
  /** その DID が既に参加者か。名簿から見る (ネットワークは要らない) */
  isParticipating: (did: Did) => boolean;
  /**
   * 依頼を出す本人の DID。**自分自身への依頼を止めるために要る。**
   *
   * `isParticipating` では止まらない — **自分が離脱中のときに素通りする**。
   * 畳み込みは自分への依頼を必ず捨てるが (参加中なら `targetAlreadyParticipating`、
   * 離脱中なら `issuerNotParticipating`)、捨てられた op は判断ログに永久に残る
   * (2026-09-05 実機で 1 件書かれた)。
   */
  viewer: Did;
};

export type InvitationPlan = {
  /** 依頼を書く相手 */
  targets: Did[];
  /** 書かなかった相手と理由。**そのまま画面に出せる文にする** */
  problems: string[];
};

export async function planInvitations(
  deps: PlanInvitationsDeps,
  handles: readonly string[],
): Promise<InvitationPlan> {
  // 同じハンドルを 2 度書いても畳み込みの結果は同じだが、op が無駄に増える
  const unique = [...new Set(handles.map((h) => h.trim()).filter(Boolean))];
  const resolved = await Promise.all(
    unique.map(
      async (handle) =>
        [
          handle,
          isDidString(handle) ? handle : await deps.resolveHandle(handle),
        ] as const,
    ),
  );

  const targets: Did[] = [];
  const problems: string[] = [];
  for (const [handle, did] of resolved) {
    if (!did) {
      problems.push(messages().participation.notFound(handle));
      continue;
    }
    if (did === deps.viewer) {
      // **参加中かどうかの前に見る。**離脱中の自分は `isParticipating` を抜ける
      problems.push(messages().participation.self(handle));
      continue;
    }
    if (deps.isParticipating(did)) {
      problems.push(messages().participation.alreadyParticipating(handle));
      continue;
    }
    if (!(await deps.isReachable(did))) {
      // 畳み込みは通すが、相手の repo を読めないので承認が届かない。ここで止めれば理由が画面に出る
      problems.push(messages().participation.unreachable(handle));
      continue;
    }
    // **既に依頼済でも通す。**参加コードの再発行は正当な操作で、畳み込みも
    // 「既に招待済でも捨てない」と決めている (依頼者を上書きする)
    targets.push(did);
  }
  return { targets, problems };
}
