/**
 * readPublicFile: 参加していない人が File を読む (#432)
 *
 * 計画: `deepse/plans/refine-432-read-only-view.md` R2
 *
 * 参加者の同期 (`FileSession`) と同じ順序 — **名簿 → グラフ** — で読むが、ローカル正典を通さず
 * **メモリに置くだけ**にする (Q3)。何も書かない: 判断ログ (起点の修復など) も、手元の op-log も。
 *
 * - 名簿はリンクを渡した人 (`by`) を起点に、広がりが止まるまで読む。起点は参加者の誰でもよい
 * - batch は名簿の全員と、**離脱した人**の repo から集める。手元に何も無いので、離脱した人の参加期間の
 *   op は自分で読まないと欠ける (`collectParticipantBatches` の `includeDeparted`)
 * - branch の op-log は、開くときに同じ名簿で集める。1 度読んだ File は覚えておく (Q4: 開いた時に読むだけ)
 *
 * 参加者が別々の PDS にいても読める (#342 R5)。各 repo はその DID の PDS へ読みに行く (`agentToRead`)。
 * #432 の時点 (自分たちの PDS だけ、計画 Q2) の制限は外れた。
 */

import {
  type Batch,
  type Did,
  type FileId,
  isFileDeleted,
  type Participation,
} from '@conversensus/shared';
import type { RemoteBatch } from '../atproto/types';
import type { ReadRosterOptions, ReadRosterResult } from './readRoster';
import { collectParticipantBatches } from './receiveParticipantBatches';

export type ReadPublicFileDeps = {
  /** 名簿を読む (`judgmentStore.loadRoster`)。**書かない** — 起点の修復 (`ensureOwnGenesis`) は通さない */
  loadRoster: (options: ReadRosterOptions) => Promise<ReadRosterResult>;
  /** その repo から、その File 分の batch を読む */
  pullRemoteForFile: (fileId: FileId, repo: Did) => Promise<RemoteBatch[]>;
};

/** 読めた File。op-log はメモリにだけある */
export type PublicFile = {
  participation: Participation;
  /** trunk の op-log (参加期間の中・書き手の repo にあったもの) */
  trunk: Batch[];
  /** 読めなかった repo。**読めた分で開く** — 1 人の PDS の不調で全体を見せないことはしない */
  unreadable: Did[];
  /**
   * op-log を読む口 (`loadAddressSheet` に渡す)。trunk はすでに読んだものを返し、branch の op-log は
   * 初めて求められたときに同じ名簿で集めて覚える (読めない repo があった結果は覚えない)
   */
  fetchBatches: (fileId: FileId) => Promise<Batch[]>;
};

export type ReadPublicFileResult =
  | { kind: 'file'; file: PublicFile }
  /** 名簿に誰もいない・op-log が無い。リンクが違うか、この PDS に無い File である */
  | { kind: 'notFound' }
  /** File が削除されている (`file.remove`、remove-wins) */
  | { kind: 'deleted' };

export async function readPublicFile(
  fileId: FileId,
  seed: Did,
  deps: ReadPublicFileDeps,
): Promise<ReadPublicFileResult> {
  const { participation } = await deps.loadRoster({
    fileId,
    seed,
    passes: 'converge',
  });
  if (participation.participating.size === 0) return { kind: 'notFound' };

  const collect = (id: FileId) =>
    collectParticipantBatches(id, participation, null, deps, {
      includeDeparted: true,
    });
  const trunk = await collect(fileId);
  if (isFileDeleted(trunk.batches)) return { kind: 'deleted' };
  if (trunk.batches.length === 0) return { kind: 'notFound' };

  const cache = new Map<FileId, Promise<Batch[]>>([
    [fileId, Promise.resolve(trunk.batches)],
  ]);
  const fetchBatches = (id: FileId): Promise<Batch[]> => {
    let pending = cache.get(id);
    if (!pending) {
      const reading = collect(id).then((r) => {
        // 読めない repo があった結果は覚えない。次に開くときに読み直す
        if (r.unreadable.length > 0) cache.delete(id);
        return r.batches;
      });
      reading.catch(() => cache.delete(id));
      cache.set(id, reading);
      pending = reading;
    }
    return pending;
  };

  return {
    kind: 'file',
    file: {
      participation,
      trunk: trunk.batches,
      unreadable: trunk.unreadable.map((u) => u.did),
      fetchBatches,
    },
  };
}
