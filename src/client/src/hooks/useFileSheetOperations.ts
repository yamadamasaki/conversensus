import {
  type Actor,
  appliedTemplatePropertyOf,
  appliedTemplateValueOf,
  type Batch,
  type BlobCid,
  CausalClock,
  type ConversensusFile,
  composeActor,
  type Did,
  type FileId,
  type ForkMeta,
  type GraphFile,
  type GraphFileListItem,
  isFileDeleted,
  type Lamport,
  LOCAL_DID,
  listItemOf,
  type Participation,
  participationGenesisBatch,
  projectFile,
  type SheetId,
  type VersionVector,
} from '@conversensus/shared';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  createFile,
  fetchBatches,
  fetchFiles,
  fetchLocalFileIds,
  listLocalActorBatches,
  pushReceivedBatches,
  renameActor,
} from '../api';
import { pdsOf } from '../atproto/client';
import { listJudgmentFileIds, putJudgment } from '../atproto/judgmentStore';
import type { RemoteSyncQueue } from '../atproto/remoteSyncQueue';
import { SYNC_POLL_INTERVAL_MS } from '../config';
import type { GraphEvent } from '../events/GraphEvent';
import { makeEventBase } from '../events/GraphEvent';
import { exportFile, importFile } from '../files/fileTransfer';
import { messages } from '../i18n/messages';
import {
  type BlobOrigins,
  collectBlobOrigins,
  NO_BLOB_ORIGINS,
  resolveBlobOrigin,
} from '../images/blobOrigins';
import { subscribeLocalChanges } from '../local/localChanges';
import type { NoticeDetectInput } from '../nodeActions/nodeAction';
import type { ArrivedNotice } from '../nodeActions/registry';
import type { PopupTarget } from '../SettingsPopup';
import { didFromActor } from '../sync/actor';
import { adoptLocalActors } from '../sync/adoptLocalActors';
import {
  bootstrapParticipation,
  hasParticipationBootstrapped,
  markParticipationBootstrapped,
} from '../sync/bootstrapParticipation';
import type { DetectedConflicts } from '../sync/conflicts';
import { discoverParticipatingFiles } from '../sync/discoverParticipatingFiles';
import { discoverRemoteFiles } from '../sync/discoverRemoteFiles';
import { deleteFileByTombstone } from '../sync/fileDeletion';
import { FileSession, providerFor } from '../sync/fileSession';
import { FileSessionPool, type SessionFactory } from '../sync/fileSessionPool';
import type { LiveSignal } from '../sync/liveChannel';
import {
  declineLocalOnly,
  isLocalOnlyFile,
  markLocalOnly,
  readLocalOnlyFiles,
  releaseLocalOnly,
} from '../sync/localOnlyFiles';
import type { DetectedOverwrites } from '../sync/overwrites';
import { recallOwnJudgmentPoint } from '../sync/ownJudgmentPoint';
import { collectParticipantBatches } from '../sync/receiveParticipantBatches';
import { reprojectAfterReceive } from '../sync/reprojectAfterReceive';
import type { RosterSource } from '../sync/rosterSource';
import { type FileSharing, fileSharing } from '../sync/rosterView';
import { rejoinObligation } from '../sync/syncObligation';
import type { ConflictNoticeState } from './useBranchOperations';
import {
  type ReceivedSummary,
  type TapHandle,
  useEventSyncTap,
} from './useEventSyncTap';

export type ConfirmState = {
  message: string;
  resolve: (ok: boolean) => void;
  /** 主のボタンの言葉。動詞で、何が起きるかを書く (visual language §6.2)。省くと「OK」 */
  confirmLabel?: string;
  /** 「キャンセル」の側の言葉。キャンセルにも働きがあるとき (この端末に残す, #253) */
  cancelLabel?: string;
  /** 取り消せない破壊的な操作 */
  danger?: boolean;
};

export type AlertState = {
  message: string;
  resolve: () => void;
};

export interface FileSheetOpsDeps {
  createFile: typeof createFile;
  exportFile: typeof exportFile;
  fetchBatches: typeof fetchBatches;
  fetchFiles: typeof fetchFiles;
  importFile: typeof importFile;
  /** 受信 batch の書き込み口 (marker 経路, Phase 4e-2b の materialize 用) */
  pushReceivedBatches: typeof pushReceivedBatches;
  /** この端末が op-log を持つ file_id の全集合 (削除済みを含む, ANA-127) */
  fetchLocalFileIds: typeof fetchLocalFileIds;
  /**
   * ファイル削除 = op-log への tombstone 追記 (ANA-127)。
   *
   * **tap ではなくここを通る**理由は `sync/fileDeletion.ts` の冒頭にある —
   * tap は activeFile に束ねられているが、削除は開いていないファイルにも掛かる。
   * 宛先 provider (local / ログイン中は fanout) はフック側が組み立てて渡す。
   */
  deleteFile: typeof deleteFileByTombstone;
  /**
   * 未ログインの batch を数える・付け替える (FPR 前 L-1)。**省けばログイン時の出し直しをしない**
   * (この 2 つを持たないテスト用の deps のため)
   */
  listLocalActorBatches?: typeof listLocalActorBatches;
  renameActor?: typeof renameActor;
}

/** セッションの置き場の持ち手 (`FileSessionPool.hold`)。前に出ている File と背後のタブ */
const FRONT_HOLDER = 'front';
const BACKGROUND_HOLDER = 'background';

export const defaultFileSheetOpsDeps: FileSheetOpsDeps = {
  listLocalActorBatches,
  renameActor,
  createFile,
  exportFile,
  fetchBatches,
  fetchFiles,
  importFile,
  pushReceivedBatches,
  fetchLocalFileIds,
  deleteFile: deleteFileByTombstone,
};

interface UseFileSheetOperationsParams {
  setConfirmState: (s: ConfirmState | null) => void;
  setAlertState: (s: AlertState | null) => void;
  /**
   * implicit merge で検出した競合を画面に届ける (step2 Phase 3 T5)。
   * **競合が 0 件のときは呼ばれない** — 定期サイクルが空で上書きすると、人が読んで
   * いる通知が消えるためである
   */
  setConflictNotice: (notice: ConflictNoticeState) => void;
  /**
   * 上書きの報告を画面へ渡す (step2 Phase 3 T8)。
   *
   * **競合と違って「溜める」ので、値ではなく更新関数を受け取る形にする** —
   * この報告は自動では出ない印なので、上書きすると人が見に行く前に消える。
   */
  onOverwrites: (fileId: FileId, detected: DetectedOverwrites) => void;
  /**
   * 相手が書いた fork (保留した競合) の到着を画面へ渡す (step2 Phase 3 T7-5)。
   * 上書きの報告と同じく**受け手が溜める**。省略すると通知しない
   */
  onForksArrived?: (forks: readonly ForkMeta[]) => void;
  /** File を削除した後に呼ぶ。その File の既読を消す (#259) */
  onFileDeleted?: (fileId: FileId) => void;
  /**
   * 背後のタブの File で検出した競合 (#260)。前に出ている File の分 (`setConflictNotice`) と分けて
   * 渡す — 受け手は File ごとに溜めてタブに印を付け、前に出したときに出す
   */
  onBackgroundConflicts?: (notice: ConflictNoticeState) => void;
  /** 背後のタブの File に届いた fork (#260)。受け手はタブに印を付ける */
  onBackgroundForks?: (fileId: FileId, forks: readonly ForkMeta[]) => void;
  /**
   * module の知らせ (届いた依頼など) が届いた (agent 段 4 R5)。**前の File でも背後のタブの File でも同じ口**で
   * 受ける — 依頼の通知は前に出ている File に限らない
   */
  onNoticesArrived?: (notices: readonly ArrivedNotice[]) => void;
  /**
   * 受信から module の知らせを見つける (`NodeActionRegistry.detectNotices`、計画 node-actions-request-module.md B1)。
   * **安定参照であること** (セッションの作り方に入る)
   */
  detectNotices?: (input: NoticeDetectInput) => ArrivedNotice[];
  deps?: FileSheetOpsDeps;
  /** ログインしている人の名前 (handle)。未ログインの編集を出し直すか訊くときに見せる (FPR 前 L-1) */
  accountLabel?: string;
  /**
   * テスト用: op-log tap の record を差し替える。未指定なら内部 tap (LocalServerSyncProvider)。
   * content 経路 (GraphEditor) は sheetId を渡し、structure 経路 (以下のハンドラ) は渡さない (W3c2)。
   */
  syncRecord?: (event: GraphEvent, sheetId?: SheetId) => void;
  /**
   * W3d5 remote 送信キュー (§3.4)。ATProto ログイン中のみ非 null (`useRemoteSyncQueue`)。
   * null なら tap は local-only = W3d と完全に同じ挙動 (退行なし)。
   */
  remoteQueue?: RemoteSyncQueue | null;
  /** 参加者の PDS の流れ (#252)。合図で取りに行き、繋がっている間はポーリングを延ばす */
  live?: LiveSignal | null;
  /** この端末の操作主体 `<did>#<deviceId>` (Phase 4d-2)。tap が batch の actor に使う */
  actor: Actor;
  /**
   * 名簿の供給元 (step2 Phase 2 S2)。**渡すと同期が他 actor の repo も読む**。
   * null なら自分の repo だけを見る step1 の挙動になる。
   */
  roster?: RosterSource | null;
  /**
   * 編集中 (ノードの inline editor / ドラッグ中) なら true を返す (Phase 4e-3, §3.3)。
   * 編集中の受信は activeFile 差し替えを保留し、次の受信契機で反映する。
   * **安定参照であること** (ref 経由を推奨)。未指定 = 常に編集中でない扱い。
   */
  isEditingActive?: () => boolean;
}

export function useFileSheetOperations({
  setConfirmState,
  setAlertState,
  setConflictNotice,
  onOverwrites,
  onForksArrived,
  onFileDeleted,
  onBackgroundConflicts,
  onBackgroundForks,
  onNoticesArrived,
  detectNotices,
  deps = defaultFileSheetOpsDeps,
  syncRecord: syncRecordOverride,
  remoteQueue = null,
  live = null,
  actor,
  roster = null,
  isEditingActive,
  accountLabel,
}: UseFileSheetOperationsParams) {
  const [files, setFiles] = useState<GraphFileListItem[]>([]);
  /**
   * 一覧を 1 度読み終えたか。読む前の空と「File が 1 つも無い」を分ける —
   * 分けないと、起動の一瞬に「File がありません」が出る (空の状態, visual language §9.1)
   */
  const [filesLoaded, setFilesLoaded] = useState(false);
  const [activeFile, setActiveFile] = useState<GraphFile | null>(null);
  const [activeSheetId, setActiveSheetId] = useState<SheetId | null>(null);
  const [expandedFileIds, setExpandedFileIds] = useState<Set<string>>(
    new Set(),
  );
  const [newFileName, setNewFileName] = useState('');
  const [popupTarget, setPopupTarget] = useState<PopupTarget | null>(null);

  const activeSheet = useMemo(
    () => activeFile?.sheets.find((s) => s.id === activeSheetId) ?? null,
    [activeFile, activeSheetId],
  );

  // handleReceived (安定参照) から最新の activeFile を読むための ref。
  // state を直接 dep に取ると受信 effect が activeFile 変化のたびに張り直される。
  //
  // **描画の中で写す** (step3 Phase 3 S3-3c)。effect で写すと、File を開いた直後の受信が
  // 写す前に着いて「開いていない File」として捨てられる。セッションを置き場から借りるように
  // なって、同期が描画のうちに始まるので実際に起きた
  const activeFileRef = useRef<GraphFile | null>(null);
  activeFileRef.current = activeFile;

  // 受信 swap の世代番号 (Phase 4e-4 実機で発見)。GraphEditor は React Flow の内部
  // state を file.id / activeSheetId の変化でしかリセットしないため、同一ファイルの
  // activeFile 差し替え (受信 swap) は画面に反映されない。swap のたびに増える本値を
  // GraphEditor の reset effect の依存に加えて再 seed を発火させる。
  const [receiveEpoch, setReceiveEpoch] = useState(0);

  // 開いている File の共有状態 (step2 Phase 2, 2026-09-05 実機で発覚)。
  //
  // **取り消されても File は手元に残る** — ローカル正典は自分の写しなので消さない。
  // しかし止まるのは取り込みであって表示ではないので、何も出さないと
  // 「もう同期されない File」が普通の File に見える。同期サイクルが毎回名簿を読むので、
  // その結果を受け取るだけで済む (表示のために読み直すとリクエストが倍になる)。
  const [sharing, setSharing] = useState<{
    fileId: FileId;
    state: FileSharing;
  } | null>(null);
  /**
   * 開いている File の参加者の DID (#381)。共有状態と同じく、同期サイクルが読んだ名簿を受け取る —
   * File を開いた後で参加した人も、次のサイクルで依頼の宛先の候補に出る。中身が変わったときだけ
   * 差し替える (毎サイクル新しい配列を渡すと、候補のハンドル名の解決が毎回走る)
   */
  const [participating, setParticipating] = useState<{
    fileId: FileId;
    dids: readonly Did[];
  } | null>(null);
  /**
   * 同期した File の参加者と招待中の人の DID (#342 R4)。**背後のタブの File も含む** — 流れはタブに 1 つで、
   * 背後のタブも同期を続けるので、その参加者の PDS にも繋ぐ。招待中の人を入れるのは、承認の書き込みを
   * 合図で受けるため。中身が変わったときだけ差し替える
   */
  const [rosterDids, setRosterDids] = useState<
    ReadonlyMap<FileId, readonly Did[]>
  >(new Map());
  /**
   * 画像 blob の由来 `cid → DID` (step2 Phase 2 S5)。**projection と同じ batch から
   * 導く**ので、projection を差し替える場所で必ず一緒に更新する。
   */
  const [blobOrigins, setBlobOrigins] = useState<BlobOrigins>(NO_BLOB_ORIGINS);
  /**
   * File の創設者 (名簿の `founder`)。genesis に載った画像はその repo にある (#333)。
   * 名簿は op-log の読み込みより後に届くので、由来とは別に持って引くときに合わせる
   */
  // 値の `null` は「名簿を読んだが創設者がいない」。キーが無いのは「まだ読んでいない」(`resolveBlobOrigin`)
  const [founders, setFounders] = useState<ReadonlyMap<FileId, Did | null>>(
    new Map(),
  );
  const activeFounder = activeFile ? founders.get(activeFile.id) : undefined;
  /** cid から由来を引く。**Map ではなく関数を降ろす** (`blobOriginContext`) */
  const originOf = useCallback(
    (cid: BlobCid) => resolveBlobOrigin(blobOrigins, cid, activeFounder),
    [blobOrigins, activeFounder],
  );
  /**
   * 果たしていない同期義務 (step2 Phase 2 S6)。**再参加した File を、同期が済むまで
   * 読み取り専用にする**ための状態である。
   */
  const [obligation, setObligation] = useState<{
    fileId: FileId;
    /** 最後に開いた参加期間の始点。**義務を果たしたかどうかの鍵** */
    since: Lamport;
  } | null>(null);
  /**
   * 果たし終えた義務 (File → その時の期間の始点)。
   *
   * **真偽値では足りない。**「一度同期した」だけを覚えると、その後もう一度離脱して
   * 再参加したときに義務が生まれない。期間の始点は再参加のたびに変わる
   */
  const dischargedRef = useRef(new Map<FileId, Lamport>());

  /**
   * implicit merge の競合を画面へ渡す (step2 Phase 3 T5)。
   *
   * explicit merge (`useBranchOperations`) と**同じ通知に載せる** — 人から見れば
   * どちらも「競合が起きた」であって、経路の違いは関心事ではない。
   */
  const handleConflicts = useCallback(
    (fileId: FileId, detected: DetectedConflicts, forkCount: number) => {
      setConflictNotice({
        conflicts: detected.conflicts,
        labels: detected.labels,
        forkCount,
        fileId,
      });
    },
    [setConflictNotice],
  );

  /**
   * 上書きの報告を画面へ渡す (step2 Phase 3 T8)。
   *
   * **競合の通知には載せない。**「競合しました」と「あなたの書いたものが変わりました」は
   * 言い方も扱いも別である、というのが T8 の決着そのものである。
   */
  const handleOverwrites = useCallback(
    (fileId: FileId, detected: DetectedOverwrites) => {
      onOverwrites(fileId, detected);
    },
    [onOverwrites],
  );

  /** 相手が保留した競合の到着を画面へ渡す (T7-5)。競合の通知に出るが、溜めるのは受け手 */
  const handleForksArrived = useCallback(
    (_fileId: FileId, forks: ForkMeta[]) => {
      onForksArrived?.(forks);
    },
    [onForksArrived],
  );

  const handleRoster = useCallback(
    (fileId: FileId, participation: Participation) => {
      const viewer = didFromActor(actor);
      setSharing({ fileId, state: fileSharing(participation, viewer) });
      const dids = [...participation.participating].sort();
      const involved = [
        ...new Set([...dids, ...participation.invited.keys()]),
      ].sort();
      setRosterDids((prev) => {
        const known = prev.get(fileId);
        return known && sameDids(known, involved)
          ? prev
          : new Map(prev).set(fileId, involved);
      });
      setParticipating((prev) =>
        prev?.fileId === fileId && sameDids(prev.dids, dids)
          ? prev
          : { fileId, dids },
      );
      const founder = participation.founder ?? null;
      setFounders((prev) =>
        prev.get(fileId) === founder
          ? prev
          : new Map(prev).set(fileId, founder),
      );

      const since = rejoinObligation(participation, viewer);
      setObligation(
        since !== null && dischargedRef.current.get(fileId) !== since
          ? { fileId, since }
          : null,
      );
    },
    [actor],
  );

  /**
   * 画面に出ている projection が含んでいた**他 actor の batch 数** (File ごと)。
   *
   * **「画面が古い」を測る物差し**である (#202)。自分の編集では増えないので、
   * 自分で描いている間に不要な差し替えが走らない。op-log は追記しかされないので
   * 単調に増え、増えていれば必ず画面に無いものが正典にある。
   */
  const projectedForeignRef = useRef(new Map<FileId, number>());
  const foreignCount = useCallback(
    (batches: readonly Batch[]) =>
      batches.filter((b) => b.actor !== actor).length,
    [actor],
  );

  // 受信着地後の画面反映 (Phase 4e-3, 4e 設計 §3.3)。tap のローカル drain を待ち、
  // pending が空のときだけ再 projection で activeFile を差し替える (未 flush 編集を
  // 失わない)。見送り (defer) は次の受信契機が拾う。
  /**
   * 差し替えが走っている File。
   *
   * **契機が 2 つある** (受信の着地 / 手元の正典が動いた) ので、同じサイクルで 2 回
   * 差し替えないための柵である。2 回走らせても結果は同じだが、`receiveEpoch` が
   * 2 つ進んで React Flow が二度 seed し直す (選択が落ちる)。
   */
  const swappingRef = useRef(new Set<FileId>());

  const swapProjection = useCallback(
    (fileId: FileId, tap: TapHandle) => {
      if (swappingRef.current.has(fileId)) return;
      swappingRef.current.add(fileId);
      /** 読んだ batch。**画面に入れたときだけ**由来と物差しを更新する (下の then) */
      let loaded: Batch[] = [];
      reprojectAfterReceive({
        settled: tap.settled,
        pendingCount: tap.pending,
        loadProjection: async () => {
          loaded = await deps.fetchBatches(fileId);
          // 承認を経ていない再 merge の写しは画面に出さない (D3)。**落とすのは読みで
          // あって書きではない** — 写しは trunk に載ったままで、承認が揃えば出てくる
          return projectFile(loaded, fileId);
        },
        ...(isEditingActive && { isEditing: isEditingActive }),
      })
        .then((result) => {
          if (result.kind !== 'swap') {
            console.info(`[sync] reprojection deferred: ${result.reason}`);
            return;
          }
          // 受信対象のファイルを開いたままのときだけ差し替える (再 projection 中に
          // ファイルを切り替えていたら何もしない)
          if (activeFileRef.current?.id !== fileId) return;
          // **受信後もここを通す。**他 actor が貼った画像は受信で初めて手元に来る
          // ので、由来を更新しないと「読み込んだときには無かった画像」が出ない。
          // 「画面が古い」の物差し (#202) も、**画面に入れたときにだけ**進める — 差し替えを
          // 見送ったのに進めると、次の確認 (`refreshIfStale`) が古い画面を新しいと見なす
          setBlobOrigins(collectBlobOrigins(loaded));
          projectedForeignRef.current.set(fileId, foreignCount(loaded));
          // branch を開いていても差し替えてよい (step3 Phase 3 S3-2)。`activeFile` は
          // trunk の姿だけを持ち、branch の中身は `useBranchOperations` が別に持つ。
          // 以前はここで branch 表示中を見送り、戻り先の控えを入れ直していた (2026-09-17)
          setActiveFile(result.file);
          // GraphEditor に React Flow の再 seed を伝える (同一 file.id の差し替えは
          // これが無いと画面に出ない — 4e-4 実機で発見)
          setReceiveEpoch((epoch) => epoch + 1);
          // 開いていたシートが受信で消えていたら先頭シートへ退避する
          setActiveSheetId((prev) =>
            prev !== null && result.file.sheets.some((s) => s.id === prev)
              ? prev
              : ((result.file.sheets[0]?.id ?? null) as SheetId | null),
          );
        })
        .catch((error) =>
          console.warn('[sync] reprojection after receive failed:', error),
        )
        .finally(() => swappingRef.current.delete(fileId));
    },
    [deps, isEditingActive, foreignCount],
  );

  const handleReceived = useCallback(
    (fileId: FileId, _result: ReceivedSummary, tap: TapHandle) =>
      swapProjection(fileId, tap),
    [swapProjection],
  );

  /**
   * 手元の正典に、画面へ出ていない他の actor の batch があれば差し替える (#202)。
   *
   * 契機は 2 つ: 同期のサイクルが最後まで走ったとき (`handleSynced`) と、**同じブラウザの
   * 別のタブ**が書いたとき (step3 Phase 2 D3)。タブごとに actor が別なので (D4)、
   * 別のタブの書き込みは「他の actor の batch」として数えられる
   */
  const refreshIfStale = useCallback(
    (fileId: FileId, tap: TapHandle) => {
      if (activeFileRef.current?.id !== fileId) return;
      // 受信の着地が既に差し替えを始めていれば、ここで測る意味は無い
      if (swappingRef.current.has(fileId)) return;
      deps
        .fetchBatches(fileId)
        .then((batches) => {
          const seen = projectedForeignRef.current.get(fileId);
          // **知らない File は測らない。**開いた時点で必ず記録されるので、
          // 未記録は「開いていない」を意味する
          if (seen === undefined || foreignCount(batches) <= seen) return;
          console.info(
            `[sync] ${fileId}: 手元の正典に画面へ出ていない batch がある。差し替える`,
          );
          swapProjection(fileId, tap);
        })
        .catch((error) =>
          console.warn('[sync] local canon check failed:', error),
        );
    },
    [deps, foreignCount, swapProjection],
  );

  /**
   * 受信のサイクルが最後まで走った。
   *
   * 1. **同期義務を解く** (S6)。果たしたことを覚えてから外す
   * 2. **画面が古くないか見る** (#202)
   *
   * 2 が要るのは、`onReceived` が「**このブラウザがローカル正典に追記したとき**」しか
   * 鳴らないからである。同じデーモンを共有する別の窓が書いた分は**もう正典に入って
   * いる**ので追記が 0 になり、画面だけが古いまま残る (2 つのブラウザで同じ
   * `localhost:5173` を開いた構成。2026-09-06 実機で発覚)。
   *
   * **古いのはローカル正典ではなく画面である。**だから remote ではなく手元を見る。
   */
  const handleSynced = useCallback(
    (fileId: FileId, tap: TapHandle) => {
      setObligation((prev) => {
        if (!prev || prev.fileId !== fileId) return prev;
        dischargedRef.current.set(fileId, prev.since);
        return null;
      });

      refreshIfStale(fileId, tap);
    },
    [refreshIfStale],
  );

  /**
   * 開いている File (タブ) のセッションの置き場 (step3 Phase 3 S3-3c)。前に出ている File も
   * 背後のタブの File も、ここから同じセッションと発番器を借りる。actor が変われば発番器も
   * 変わるので置き場ごと作り直す
   */
  const sessionPool = useMemo(
    () =>
      new FileSessionPool<FileSession>((fileId) => {
        const clock = new CausalClock(actor);
        // この端末が前に書いた判断の点を下限にする (#261 の窓 1)。判断ログはローカル正典に
        // 載らないので、入れないと開いてから最初の受信サイクルまでの編集が同じ点を振る
        const own = recallOwnJudgmentPoint(fileId, actor);
        if (own) clock.restore([{ ...own, deps: {} }]);
        return clock;
      }),
    [actor],
  );
  /**
   * 判断を書く File の発番器 (#261 の窓 2)。**開いていなくても**置き場の発番器を借り、その File の
   * ローカルの op-log から復元してから返す。`restore` は何度呼んでもよい (各値の最大を取るだけ)
   */
  const judgmentClockFor = useCallback(
    async (fileId: FileId) => {
      const clock = sessionPool.causalOf(fileId);
      clock.restore(await deps.fetchBatches(fileId));
      return clock;
    },
    [sessionPool, deps],
  );
  useEffect(() => () => sessionPool.dispose(), [sessionPool]);
  const sessionFactory = useMemo<SessionFactory<FileSession>>(
    () => (fileId, causal) =>
      new FileSession({
        fileId,
        // remote キューがあれば fanout (ローカル正典 + remote) になる (W3d5-5)
        provider: providerFor(fileId, remoteQueue),
        causal,
        actor,
        // 「読む順序は名簿 → グラフ」の前半 (step2 Phase 2 S2)
        remoteQueue,
        roster,
        // 受信 (a) の書き込み口も discovery (4e-2b) と同じ deps 抽象を通す
        appendReceived: deps.pushReceivedBatches,
        fetchLocal: deps.fetchBatches,
        pollIntervalMs: SYNC_POLL_INTERVAL_MS,
        ...(live && { live, pdsOf }),
        ...(detectNotices && { detectNotices }),
      }),
    [remoteQueue, live, roster, actor, deps, detectNotices],
  );
  // 描画の中で渡す — 下の tap がこの描画で借りるので、作り方が先に要る。同じ作り方なら何もしない
  sessionPool.setFactory(sessionFactory);
  const poolHold = useMemo(
    () => ({ pool: sessionPool, holder: FRONT_HOLDER }),
    [sessionPool],
  );

  // 操作ログ tap をファイル単位で保持する (W3c1)。content (GraphEditor) と
  // structure (以下の構造ハンドラ) の両方が単一の tap = 単一 Lamport 発番源を共有する。
  const {
    record: internalSyncRecord,
    causal: trunkCausal,
    settled: trunkSettled,
  } = useEventSyncTap(activeFile?.id ?? null, {
    pool: poolHold,
    remoteQueue,
    actor,
    // 「読む順序は名簿 → グラフ」の前半 (step2 Phase 2 S2)
    roster,
    // 受信 (a) の書き込み口も discovery (4e-2b) と同じ deps 抽象を通す。
    // 既定は api の pushReceivedBatches なので挙動は変わらない (deps は安定参照)。
    appendReceived: deps.pushReceivedBatches,
    fetchLocal: deps.fetchBatches,
    onReceived: handleReceived,
    onLocalChanged: refreshIfStale,
    onRoster: handleRoster,
    onConflicts: handleConflicts,
    onOverwrites: handleOverwrites,
    onForksArrived: handleForksArrived,
    onNoticesArrived: (_fileId, notices) => onNoticesArrived?.(notices),
    onSynced: handleSynced,
  });
  const syncRecord = syncRecordOverride ?? internalSyncRecord;

  /**
   * 「今すぐ同期」。**開いている File すべて** (背後のタブも) を引く — 背後のタブも同期を
   * 続けるので (Q4)、押したときだけ前の File に限る理由が無い
   */
  const syncNow = useCallback(
    () =>
      Promise.all(sessionPool.sessions().map((s) => s.syncNow())).then(
        () => undefined,
      ),
    [sessionPool],
  );

  /**
   * 背後のタブが参照する File を宣言する。そのセッションは同期を続ける (Q4)。
   *
   * **背後のセッションにも知らせを付ける** (#260)。付けないと、背後で検出した競合と上書きは
   * 捨てられる (fork だけは前に出したときに op-log から求め直せる)。前に出た File のセッションには
   * 前の tap が自分の知らせを付け直す — 呼び出し側 (App) の effect は tap の effect より後に走る
   */
  const holdBackground = useCallback(
    (fileIds: readonly FileId[]) => {
      sessionPool.hold(BACKGROUND_HOLDER, fileIds);
      for (const id of fileIds) {
        sessionPool.session(id)?.setListeners({
          onConflicts: (fileId, detected, forkCount) =>
            onBackgroundConflicts?.({
              conflicts: detected.conflicts,
              labels: detected.labels,
              forkCount,
              fileId,
            }),
          onOverwrites: handleOverwrites,
          onForksArrived: (fileId, forks) => onBackgroundForks?.(fileId, forks),
          onNoticesArrived: (_fileId, notices) => onNoticesArrived?.(notices),
        });
      }
    },
    [
      sessionPool,
      handleOverwrites,
      onBackgroundConflicts,
      onBackgroundForks,
      onNoticesArrived,
    ],
  );

  // trunk 読取 (Phase 6 p6-3 で op-log 単独へ, 設計 §3.6)。
  //
  // W3d は op-log を正典としつつ snapshot への dual-read フォールバックを残していたが、
  // p6-3 で snapshot への**書込を止めた**ため退避先として成立しなくなった (古い内容を
  // 見せる方が失敗するより悪い)。安全弁 `READ_FROM_OPLOG` もここで役目を終える。
  const loadFile = useCallback(
    async (id: string): Promise<GraphFile> => {
      const batches = await deps.fetchBatches(id as FileId);
      // 消した File は op-log に残っていて畳み込めてしまう。開くと画面に戻ってくるので断る (#476)
      if (isFileDeleted(batches)) throw new Error(`file is deleted: ${id}`);
      // 承認を経ていない再 merge の写しは画面に出さない (D3)
      const file = projectFile(batches, id as FileId);
      // 画像 blob の由来は **op-log にしか無い** (step2 Phase 2 S5)。projection の
      // 出力 (`GraphFile`) には載せないので、batch を読んだこの場で導いて持つ
      setBlobOrigins(collectBlobOrigins(batches));
      // 「画面が古い」を測る物差しの起点 (#202)
      projectedForeignRef.current.set(id as FileId, foreignCount(batches));
      // 有効な GraphFile は必ず 1 枚以上のシートを持つ (W3d-2 の読取失敗判定)。
      // 0 枚 = 欠損ファイル / 孤児 batch のみ。呼び出し側で alert に至らせる。
      if (file.sheets.length === 0) {
        throw new Error(`op-log projection has no sheets: ${id}`);
      }
      return file;
    },
    [deps, foreignCount],
  );

  /**
   * File を開く。開けたら File を、開けなければ null を返す。
   *
   * `sheetId` を渡すとそのシートに着く (タブのアドレスから開くとき, step3 Phase 3 S3-3)。
   * 無ければ (消されていれば) 先頭のシート。`quiet` は失敗を alert に出さない — 復元した
   * タブが消えた File を指していた、は利用者の操作の失敗ではないので、タブを閉じるだけにする
   */
  const openFile = useCallback(
    async (
      id: string,
      { sheetId, quiet = false }: { sheetId?: SheetId; quiet?: boolean } = {},
    ): Promise<GraphFile | null> => {
      try {
        const file = await loadFile(id);
        setActiveFile(file);
        const landing =
          file.sheets.find((s) => s.id === sheetId) ?? file.sheets[0];
        setActiveSheetId((landing?.id ?? null) as SheetId | null);
        setExpandedFileIds((prev) => new Set([...prev, id]));
        return file;
      } catch (err) {
        console.error('Failed to open file:', err);
        if (!quiet) {
          await new Promise<void>((resolve) => {
            setAlertState({
              message: messages().fileOps.openFailed,
              resolve,
            });
          });
        }
        return null;
      }
    },
    [loadFile, setAlertState],
  );

  /**
   * サイドバーの File の展開を切り替える。**開きはしない** — 開くのはサイドバーが先に呼ぶ
   * `onOpenFile` で、タブを作るのは App である (step3 Phase 3 S3-3)。以前はここでも開いて
   * いたので、閉じた File の行を押すと同じ File を 2 回読み込んでいた
   */
  const toggleExpand = useCallback((id: string) => {
    setExpandedFileIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  /**
   * 未ログインで作った File に「この端末だけ」の印を付ける (#253)。ログインした直後は、問いに
   * 答えるより先に開いている File の catch-up が走るので、作ったときに付けておく
   */
  const markIfSignedOut = useCallback(
    (fileId: FileId) => {
      if (didFromActor(actor) === LOCAL_DID)
        markLocalOnly(fileId, { state: 'pending' });
    },
    [actor],
  );

  const handleCreate = useCallback(async () => {
    try {
      const name = newFileName.trim() || '無題';
      const created = await deps.createFile(name);
      // 未ログインで作った File は、ログインして「送る」と答えるまでこの端末から出さない (#253)
      markIfSignedOut(created.id as FileId);
      setFiles((fs) => [...fs, listItemOf(created)]);
      // 作成直後も同じ op-log 経路で読み直し、projection を表示する (open との一貫性)。
      // `POST /files` が genesis を書いた後なので必ず読める (p6-1)。
      const file = await loadFile(created.id);
      setActiveFile(file);
      setActiveSheetId((file.sheets[0]?.id ?? null) as SheetId | null);
      setExpandedFileIds((prev) => new Set([...prev, created.id]));
      setNewFileName('');
      // 名簿の起点を置く (step2 Phase 1)。**作成のこの瞬間だけが「誰が作ったか」を
      // 知っている** — グラフの op-log に作成者は載らない (計画の事実 7)。起点が無い
      // File では招待が 1 件残らず pre 条件で捨てられ、名簿が永久に空になる。
      //
      // ログイン前は DID が無いので置けない。その File は次に名簿を開いたときに
      // `ensureOwnGenesis` が拾う。**失敗しても File の作成は成功として扱う** —
      // 同じ理由で拾い直せるので、ここで巻き戻す筋合いが無い
      if (didFromActor(actor) !== LOCAL_DID) {
        putJudgment(
          created.id as FileId,
          participationGenesisBatch(created.id, actor),
        ).catch((err) =>
          console.warn(
            '[participation] 起点を置けなかった (次に名簿を開いたとき置き直す):',
            err,
          ),
        );
      }
    } catch (err) {
      console.error('Failed to create file:', err);
    }
  }, [newFileName, deps, loadFile, actor, markIfSignedOut]);

  /**
   * 画面 state を進める (Phase 6 p6-3, 設計 §3.6)。**永続化はしない**。
   *
   * 旧 `persistFile` は「画面 state 更新」と「snapshot 書込 (`saveFile` +
   * `syncFileToAtproto`)」の二役だった。後者を消すと前者だけが残る — それがこの関数。
   * 状態の永続化は op-log tap (`syncRecord`) が唯一の書込口になった。
   *
   * ✅ Phase 5 の `isBranchActive` ガードはこの撤去で**構造ごと消えた** — 「branch 表示中は
   * snapshot へ書かない」というガードは、書込先が無ければ要らない。Phase 5 critic の
   * 「呼び出し側ごとのガードは必ず漏れる」への最終的な答え。
   */
  const updateFileState = useCallback((updated: GraphFile) => {
    setActiveFile(updated);
    // サイドバー一覧の名前・説明・Sheet の名前を追随させる
    setFiles((fs) =>
      fs.map((f) => (f.id === updated.id ? listItemOf(updated) : f)),
    );
  }, []);

  const handleSaveFileSettings = useCallback(
    (fileId: string, name: string, description: string) => {
      if (!activeFile || activeFile.id !== fileId) return;
      // op-log へ変化した項目のみ emit する (dual-write, 空 batch 回避)
      if (name !== activeFile.name) {
        syncRecord({ ...makeEventBase('file'), type: 'FILE_RENAMED', name });
      }
      const newDesc = description || undefined;
      if (newDesc !== activeFile.description) {
        syncRecord({
          ...makeEventBase('file'),
          type: 'FILE_DESCRIBED',
          ...(newDesc !== undefined && { description: newDesc }),
        });
      }
      updateFileState({
        ...activeFile,
        name,
        description: newDesc,
      });
    },
    [activeFile, updateFileState, syncRecord],
  );

  /**
   * 削除対象ファイルへの push 口を組み立てる (ANA-127)。
   *
   * tap (`useEventSyncTap`) と同じ組み方 — ローカル正典が成功条件で、ログイン中だけ
   * fanout で remote キューにも積む。tap を使わないのは、削除が **activeFile 以外にも
   * 掛かる**ためである (`sync/fileDeletion.ts` 冒頭)。
   */
  const pushToFile = useCallback(
    async (fileId: FileId, batches: Batch[]): Promise<void> => {
      await providerFor(fileId, remoteQueue).push(batches);
    },
    [remoteQueue],
  );

  /**
   * この端末だけの File をアカウントに保存する (#253)。ログインのときに「この端末に残す」と答えた
   * File を、後から送る口である。
   *
   * 1. 未ログインの batch が残っていれば、自分の新しい actor へ付け替える (出し直しと同じ。付け替えは
   *    保存全体に効くが、ほかのこの端末だけの File は印があるので送られない)
   * 2. 印を外す (branch ごと)
   * 3. File と branch ごとに catch-up で送る。名簿の起点は名簿を開いたとき `ensureOwnGenesis` が置く
   */
  const handleSaveToAccount = useCallback(
    async (fileId: FileId) => {
      if (!remoteQueue) return;
      const did = didFromActor(actor);
      const rows = (await deps.listLocalActorBatches?.()) ?? [];
      for (const from of new Set(rows.map((row) => row.actor))) {
        await deps.renameActor?.(
          from,
          composeActor(did as Did, crypto.randomUUID()),
        );
      }
      const targets = new Set<FileId>([fileId, ...releaseLocalOnly(fileId)]);
      for (const id of targets) {
        await remoteQueue
          .catchUp(await deps.fetchBatches(id), id)
          .catch((error: unknown) =>
            console.warn(
              '[local-only] 保存に失敗した (次の同期で送り直す):',
              error,
            ),
          );
      }
    },
    [remoteQueue, actor, deps],
  );

  const handleDeleteFile = useCallback(
    async (id: string) => {
      const target = files.find((f) => f.id === id);
      if (target) {
        const ok = await new Promise<boolean>((resolve) => {
          setConfirmState({
            message: messages().fileOps.confirmDelete(target.name),
            resolve,
            confirmLabel: messages().app.delete,
            danger: true,
          });
        });
        if (!ok) return;
      }
      try {
        // 削除 = op-log へ tombstone を追記する (ANA-127)。ローカル DB の行は消さない
        // — 消すと tombstone まで消え、次の discovery が「未知ファイル」と判定して
        // PDS から materialize し直す (設計 D1)。失敗したら UI からも消さない。
        await deps.deleteFile(id as FileId, actor, {
          fetchBatches: deps.fetchBatches,
          push: pushToFile,
        });
        setFiles((fs) => fs.filter((f) => f.id !== id));
        if (activeFile?.id === id) {
          setActiveFile(null);
          setActiveSheetId(null);
        }
        setExpandedFileIds((prev) => {
          const next = new Set(prev);
          next.delete(id);
          return next;
        });
        setPopupTarget(null);
        onFileDeleted?.(id as FileId);
      } catch (err) {
        console.error('Failed to delete file:', err);
      }
    },
    [
      activeFile,
      files,
      setConfirmState,
      deps,
      actor,
      pushToFile,
      onFileDeleted,
    ],
  );

  const handleSaveSheetSettings = useCallback(
    (sheetId: string, name: string, description: string) => {
      if (!activeFile) return;
      const sheet = activeFile.sheets.find((s) => s.id === sheetId);
      // op-log へ変化した項目のみ emit する (dual-write, 空 batch 回避)
      if (sheet && name !== sheet.name) {
        syncRecord({
          ...makeEventBase('file'),
          type: 'SHEET_RENAMED',
          sheetId: sheetId as SheetId,
          name,
        });
      }
      const newDesc = description || undefined;
      if (sheet && newDesc !== sheet.description) {
        syncRecord({
          ...makeEventBase('file'),
          type: 'SHEET_DESCRIBED',
          sheetId: sheetId as SheetId,
          ...(newDesc !== undefined && { description: newDesc }),
        });
      }
      updateFileState({
        ...activeFile,
        sheets: activeFile.sheets.map((s) =>
          s.id === sheetId ? { ...s, name, description: newDesc } : s,
        ),
      });
    },
    [activeFile, updateFileState, syncRecord],
  );

  /**
   * 既にある Sheet に template graph を後から当てる (#355)。template graph ごとに 1 つの Sheet の
   * プロパティを置く (`appliedTemplatePropertyOf`)。切断面 `at` は呼ぶ側が取る (書き込みが落ち切ってから
   * 手元の trunk の vector)。作るときと同じく undo の対象にしない (sheet の op は undo を通らない)
   */
  const handleApplyTemplates = useCallback(
    (
      sheetId: SheetId,
      templateSheetIds: readonly SheetId[],
      at: VersionVector,
    ) => {
      if (!activeFile || templateSheetIds.length === 0) return;
      const added = Object.fromEntries(
        templateSheetIds.map((t) => [
          appliedTemplatePropertyOf(t),
          appliedTemplateValueOf(at),
        ]),
      );
      for (const [name, value] of Object.entries(added)) {
        syncRecord({
          ...makeEventBase('file'),
          type: 'SHEET_PROPERTY_CHANGED',
          sheetId,
          name,
          value,
        });
      }
      updateFileState({
        ...activeFile,
        sheets: activeFile.sheets.map((s) =>
          s.id === sheetId
            ? { ...s, properties: { ...s.properties, ...added } }
            : s,
        ),
      });
    },
    [activeFile, updateFileState, syncRecord],
  );

  /**
   * 後から当てた template graph を外す (template-update D6、K4)。当てたときのプロパティを消す。作るときに
   * 当てたものは外せない (入口を出さない — `detachableTemplateSheets`)。要素が持つ種別の property は残る
   * (外した template の種類は引けなくなり、保存された label のまま出る)
   */
  const handleDetachTemplate = useCallback(
    (sheetId: SheetId, templateSheetId: SheetId) => {
      if (!activeFile) return;
      const name = appliedTemplatePropertyOf(templateSheetId);
      syncRecord({
        ...makeEventBase('file'),
        type: 'SHEET_PROPERTY_CHANGED',
        sheetId,
        name,
      });
      updateFileState({
        ...activeFile,
        sheets: activeFile.sheets.map((s) => {
          if (s.id !== sheetId || !s.properties) return s;
          const { [name]: _removed, ...rest } = s.properties;
          return Object.keys(rest).length === 0
            ? { ...s, properties: undefined }
            : { ...s, properties: rest };
        }),
      });
    },
    [activeFile, updateFileState, syncRecord],
  );

  const handleDeleteSheet = useCallback(
    async (sheetId: string) => {
      if (!activeFile) return;
      if (activeFile.sheets.length <= 1) {
        await new Promise<void>((resolve) => {
          setAlertState({
            message: messages().fileOps.lastSheet,
            resolve,
          });
        });
        return;
      }
      const updated: GraphFile = {
        ...activeFile,
        sheets: activeFile.sheets.filter((s) => s.id !== sheetId),
      };
      // op-log へ sheet.remove を emit する (dual-write)
      syncRecord({
        ...makeEventBase('file'),
        type: 'SHEET_REMOVED',
        sheetId: sheetId as SheetId,
      });
      if (activeSheetId === sheetId) {
        setActiveSheetId((updated.sheets[0]?.id ?? null) as SheetId | null);
      }
      setPopupTarget(null);
      updateFileState(updated);
    },
    [activeFile, activeSheetId, updateFileState, setAlertState, syncRecord],
  );

  const handleImportFile = useCallback(
    async (data: ConversensusFile) => {
      try {
        const file = await deps.importFile(data);
        markIfSignedOut(file.id as FileId);
        setFiles((fs) => [...fs, listItemOf(file)]);
        setActiveFile(file);
        setActiveSheetId((file.sheets[0]?.id ?? null) as SheetId | null);
        setExpandedFileIds((prev) => new Set([...prev, file.id]));
      } catch (err) {
        console.error('Failed to import file:', err);
        await new Promise<void>((resolve) => {
          setAlertState({
            message: messages().fileOps.importFailed,
            resolve,
          });
        });
      }
    },
    [deps, setAlertState, markIfSignedOut],
  );

  // 未オープンのファイルの書き出し元も op-log の projection にする (Phase 6 p6-3)。
  // 設計 §3.4 は「server に GraphFile を組み立てて返す責務を残さない」ために
  // `GET /files/:id` を消す判断をした (projection の第 2 実装を作らない)。その代わりが
  // これ — 読取は `loadFile` と同じ 1 本の経路に揃う。
  const handleExportFile = useCallback(
    async (fileId: string) => {
      try {
        const file =
          activeFile?.id === fileId ? activeFile : await loadFile(fileId);
        const { missingBlobs } = await deps.exportFile(file);
        // 同梱できなかった画像は**黙って落とさない** (ANA-116 D1)。実体がこの端末に
        // 無い画像 (他端末が作って未表示のもの) は書き出しに含められないので、
        // そのファイルを他の端末で開いてもその画像は出ない
        if (missingBlobs.length > 0) {
          await new Promise<void>((resolve) => {
            setAlertState({
              message: messages().fileOps.missingBlobs(missingBlobs.length),
              resolve,
            });
          });
        }
      } catch (err) {
        console.error('Failed to export file:', err);
      }
    },
    [activeFile, deps, loadFile, setAlertState],
  );

  // 初期ファイル読み込み
  useEffect(() => {
    deps
      .fetchFiles()
      .then(setFiles)
      .catch(console.error)
      .finally(() => setFilesLoaded(true));
  }, [deps]);

  // 別のタブが File を作った・書いたら一覧を読み直す (step3 Phase 2 D3)。開いている File の
  // 中身は tap の `onLocalChanged` が差し替える
  useEffect(
    () =>
      subscribeLocalChanges(() => {
        deps.fetchFiles().then(setFiles).catch(console.error);
      }),
    [deps],
  );

  // 参加を承認した File を手元に立ち上げる (step2 Phase 2 S3)。
  //
  // 承認しただけでは手元に File は無い — 判断ログには承認が載るが、グラフの batch は
  // 1 件も自分の repo に無いからである。**列挙の入口は自分の判断ログ**で、他 actor の
  // repo は 1 件も列挙しない (U6-P1: 回すとその actor の File が全部見える)。
  //
  // **名簿の起点 (bootstrap) の後に走らせる。**起点が無い File では名簿が空になり、
  // 「いま参加者か」を確かめられない。
  //
  // 契機は 2 つある。**起動時・`online`** (下の effect) と、**参加を承認した直後**
  // (App が呼ぶ)。後者が無いと、承認しても次に開き直すまでサイドバーに出てこない。
  const discoverParticipating = useCallback((): Promise<void> => {
    if (!roster || !remoteQueue) return Promise.resolve();
    const did = didFromActor(actor);
    return discoverParticipatingFiles({
      // **自分の repo だけを読む。**判断ログの rkey は batches と同じスキームなので、
      // 自分が関わった File の fileId がここから出る
      listJudgmentFileIds: () => listJudgmentFileIds(),
      listLocalFileIds: deps.fetchLocalFileIds,
      readRoster: (fileId) => roster.read(fileId),
      // 集めるだけで書かない。削除の判定 (remove-wins) を書く前に挟むため
      collectFromParticipants: (fileId, participation) =>
        collectParticipantBatches(fileId, participation, did, {
          pullRemoteForFile: (id, repo) =>
            remoteQueue.pullRemoteForFile(id, repo),
        }),
      appendReceived: deps.pushReceivedBatches,
      viewer: did,
    })
      .then((result) => {
        if (result.skippedDeletedFiles > 0) {
          console.info(
            `[participation] skipped ${result.skippedDeletedFiles} file(s) ` +
              'deleted by another participant',
          );
        }
        if (result.discovered.length === 0) return;
        console.info(
          `[participation] joined ${result.discovered.length} file(s), ` +
            `${result.appended} batch(es)`,
        );
        deps.fetchFiles().then(setFiles).catch(console.error);
      })
      .catch((error) =>
        console.warn('[participation] file discovery failed:', error),
      );
  }, [remoteQueue, deps, actor, roster]);

  // 未知ファイルの発見と materialize (Phase 4e-2b, 4e 設計 §3.2b)。
  // **リモートのファイル一覧を得る唯一の経路** (Phase 6 p6-4, 設計 §3.8)。以前は
  // `loadAtprotoFiles` (PDS の legacy file レコード一覧) が並走していたが、あちらは
  // snapshot 由来のメタデータしか持たず、op-log で作られたファイルは載らない。
  // remote の fileId を列挙し、ローカル正典に無いファイルの batch 群だけを marker 経路へ
  // 書く (Phase 7 p7-3 で「全件取得 → 既知分を捨てる」から変更)。契機は受信 (a) と同じ
  // 「起動時 + online + 手動は今すぐ同期に相乗り予定」(§3.4)。
  // `remoteQueue` はログイン中のみ非 null なので、撤去した `loadAtprotoFiles` の契機
  // (セッション確立時) もこの effect の再実行が引き取っている。
  // 発見したら一覧を読み直す — GET /files が op-log との和集合 (4e-2a) なので、
  // materialize されたファイルはこれだけで Sidebar に現れる。

  /** 未ログインの編集を出し直すか訊いた DID (FPR 前 L-1)。断られたら同じ DID には訊き直さない */
  const adoptionAskedRef = useRef<string | null>(null);

  useEffect(() => {
    if (!remoteQueue) {
      // ログアウトしたら、次にログインしたときにまた訊く
      adoptionAskedRef.current = null;
      return;
    }
    const did = didFromActor(actor);
    // **Promise を返す。**`finally` のコールバックが thenable を返したときだけ
    // 後段がそれを待つ。返さないと名簿の bootstrap が発見の完了前に走る
    const discover = () => {
      return discoverRemoteFiles({
        // 列挙 → 未知ファイルだけ取得 (Phase 7 p7-3)。既知ファイルの batch は落とさない。
        // 列挙は「remote 側で削除済みか」も返す (ANA-127 S3) ので、他端末で削除された
        // ファイルはここで弾かれ、この端末に materialize されない
        listRemoteFiles: () => remoteQueue.listRemoteFiles(),
        pullRemoteForFile: (fileId) => remoteQueue.pullRemoteForFile(fileId),
        // **一覧 (`fetchFiles`) ではなく全 file_id を既知集合にする** (ANA-127)。
        // 一覧は削除済みを隠すので、それを既知集合に使うと削除したファイルが
        // 「未知」に化けて PDS から materialize され、削除が取り消される。
        listLocalFileIds: deps.fetchLocalFileIds,
        appendReceived: deps.pushReceivedBatches,
      })
        .then((result) => {
          // 削除で materialize を見送った分は無言にしない (ANA-127 S3)。
          // 「PDS にはあるのに手元に出てこない」を後から説明できる唯一の記録である
          if (result.skippedDeletedFiles > 0) {
            console.info(
              `[sync] skipped ${result.skippedDeletedFiles} remote file(s) ` +
                'deleted elsewhere',
            );
          }
          if (result.discovered.length === 0) return;
          console.info(
            `[sync] discovered ${result.discovered.length} remote file(s), ` +
              `${result.appended} batch(es)`,
          );
          deps.fetchFiles().then(setFiles).catch(console.error);
        })
        .catch((error) =>
          console.warn('[sync] remote file discovery failed:', error),
        );
    };
    // 名簿の起点を既存 File に置く (step2 Phase 1)。
    //
    // **発見の後に走らせる。**発見が materialize した File にも起点が要るのに、
    // 先に走らせると marker が立って二度と拾えなくなる。step1 の発見は自分の repo
    // からしか拾わないので、materialize された File も自分のものである。
    //
    // 手続きはべき等 (genesis の id が fileId と actor から決まる) なので、
    // 失敗しても marker が立たず次の契機で再試行される。
    const bootstrap = () =>
      bootstrapParticipation({
        // この端末だけの File には名簿の起点も書かない (#253)。後で「アカウントに保存する」と、
        // 名簿を開いたときに `ensureOwnGenesis` が置く
        listLocalFileIds: async () =>
          (await deps.fetchLocalFileIds()).filter(
            (id) => !isLocalOnlyFile(id as FileId),
          ),
        fetchBatches: deps.fetchBatches,
        listJudgmentFileIds: () => listJudgmentFileIds(),
        putJudgment,
        actor,
        hasBootstrapped: () => hasParticipationBootstrapped(did),
        markBootstrapped: () => markParticipationBootstrapped(did),
      })
        .then((result) => {
          if (result.status === 'already-bootstrapped') return;
          // 無言で済ませない — 1 回きりなので記録が残る形で出す
          console.info(
            `[participation] bootstrap done: wrote ${result.wrote} genesis, ` +
              `skipped ${result.skippedExisting} existing / ` +
              `${result.skippedForeign} foreign / ` +
              `${result.skippedDeleted} deleted in ${result.elapsedMs}ms`,
          );
        })
        .catch((error) =>
          console.warn(
            '[participation] bootstrap failed (will retry on the next start):',
            error,
          ),
        );

    // 未ログインの編集を出し直す (FPR 前 L-1)。**発見より先に走らせる** — 付け替えた batch は
    // その後の catch-up と発見の既知集合にそのまま乗る
    const adopt = async () => {
      const { listLocalActorBatches: list, renameActor: rename } = deps;
      // 断られたら、この人のこのセッションの間は訊き直さない (次のログインでまた訊く)
      if (!list || !rename || adoptionAskedRef.current === did) return;
      adoptionAskedRef.current = did;
      const result = await adoptLocalActors(did as Did, {
        listLocalActorBatches: list,
        renameActor: rename,
        newDeviceId: () => crypto.randomUUID(),
        confirm: async ({ batches, fileIds, lastEditedAt }) => {
          const names = new Map(
            (await deps.fetchFiles()).map((f) => [f.id as string, f.name]),
          );
          const shown = fileIds
            .map((id) => names.get(id))
            .filter((name) => name !== undefined);
          return new Promise<boolean>((resolve) =>
            setConfirmState({
              message: localAdoptionMessage(
                batches,
                shown,
                accountLabel,
                lastEditedAt,
              ),
              resolve,
              // ログインのときの問いの主のボタン (#253)。キャンセルの側は File ごとこの端末に残す
              confirmLabel: messages().fileOps.adoptConfirm,
              cancelLabel: messages().fileOps.adoptCancel,
            }),
          );
        },
        catchUp: async (fileId) => {
          await remoteQueue.catchUp(await deps.fetchBatches(fileId), fileId);
        },
        localOnly: () => readLocalOnlyFiles(),
        release: (fileId) => releaseLocalOnly(fileId),
        decline: (fileIds) => declineLocalOnly(fileIds),
      });
      if (result.status === 'adopted') {
        adoptionAskedRef.current = null;
        console.info(
          `[adopt] sent ${result.batches} batch(es) written while signed out, ` +
            `in ${result.fileIds.length} file(s)`,
        );
        deps.fetchFiles().then(setFiles).catch(console.error);
      }
    };

    // 出し直し → 発見 → 名簿の起点 → 参加 File の発見 の順に走らせる。
    // 前段の成否によらず後段は必ず実行する
    const sync = () => {
      adopt()
        .catch((error) => console.warn('[adopt] failed:', error))
        .finally(discover)
        .finally(bootstrap)
        .finally(discoverParticipating);
    };
    sync();
    window.addEventListener('online', sync);
    return () => window.removeEventListener('online', sync);
  }, [
    remoteQueue,
    deps,
    actor,
    discoverParticipating,
    accountLabel,
    setConfirmState,
  ]);

  return {
    files,
    filesLoaded,
    /**
     * 画像 blob の由来を引く (step2 Phase 2 S5)。`BlobOriginProvider` に渡す。
     * **他 actor が貼った画像は自分の repo に無い**ので、これが無いと出ない
     */
    originOf,
    /**
     * 果たしていない同期義務 (step2 Phase 2 S6)。**この File は読み取り専用にする** —
     * 離脱中の他人の編集を取りこぼしたまま書くと、受け取った側でエラーになる
     */
    obligation,
    /**
     * 開いている File の共有状態 (step2 Phase 2)。**開いている File の分しか無い** —
     * 同期するのは開いている File だけなので、それ以外の共有状態は分からない
     * (知るには File の数だけ名簿を読むことになる)。
     */
    sharing,
    /** 開いている File の参加者の DID (#381)。**開いている File の分しか無い** (`sharing` と同じ) */
    participating,
    /** 同期した File (背後のタブも) の参加者と招待中の人 (#342 R4)。流れを繋ぐ PDS を決める */
    rosterDids,
    /**
     * 参加を承認した File を手元に立ち上げる (step2 Phase 2 S3)。
     * **承認の直後に呼ぶ** — 呼ばないと次に開き直すまでサイドバーに出てこない。
     */
    discoverParticipating,
    activeFile,
    activeSheetId,
    setActiveFile,
    setActiveSheetId,
    expandedFileIds,
    newFileName,
    setNewFileName,
    popupTarget,
    setPopupTarget,
    activeSheet,
    openFile,
    toggleExpand,
    handleCreate,
    updateFileState,
    handleSaveFileSettings,
    handleDeleteFile,
    handleSaveSheetSettings,
    handleApplyTemplates,
    handleDetachTemplate,
    handleDeleteSheet,
    handleImportFile,
    handleExportFile,
    syncRecord,
    /**
     * trunk の因果の発番器 (step3 Phase 1)。branch の tap・判断ログの書き込み・merge の写しが共有する
     * (File を開いていなければ null)
     */
    trunkCausal,
    judgmentClockFor,
    handleSaveToAccount,
    /**
     * trunk に record した event が op-log に落ち切るのを待つ (step3 Phase 4)。op-log を読み直して
     * 切断面を作る前 (template graph を当てるときなど) に待つ — 直前の編集が切断面から漏れないように
     */
    trunkSettled,
    receiveEpoch,
    // 「今すぐ同期」(SyncStatusIndicator) の口。開いている間に他所で起きた変更を
    // 取りに行く手段がこれしかない (GitHub #202)
    syncNow,
    holdBackground,
  };
}

/** 並べた DID の列が同じか */
function sameDids(a: readonly Did[], b: readonly Did[]): boolean {
  return a.length === b.length && a.every((did, i) => did === b[i]);
}

/** 未ログインの編集を出し直すか訊く文面 (FPR 前 L-1, 設計 Q1) */
/** 手元の時刻で `YYYY/MM/DD HH:mm` */
function formatDateTime(at: number): string {
  const d = new Date(at);
  const pad = (n: number) => String(n).padStart(2, '0');
  return (
    `${d.getFullYear()}/${pad(d.getMonth() + 1)}/${pad(d.getDate())} ` +
    `${pad(d.getHours())}:${pad(d.getMinutes())}`
  );
}

export function localAdoptionMessage(
  batches: number,
  fileNames: readonly string[],
  accountLabel?: string,
  lastEditedAt?: number,
): string {
  const t = messages().fileOps;
  const files =
    fileNames.length === 0
      ? ''
      : t.adoptFiles(fileNames.join(t.adoptNamesSeparator));
  // 共有の端末で、前の人の編集かどうかを見分ける手がかり (#288)
  const last =
    lastEditedAt === undefined
      ? ''
      : t.adoptLastEdit(formatDateTime(lastEditedAt));
  // 「送らない」の範囲を言う (#253): 名前も含めて何も送らない。後から保存する口も言う
  return t.adoptMessage(
    t.adoptEdits(batches),
    files,
    last,
    t.adoptWhose(accountLabel),
  );
}
