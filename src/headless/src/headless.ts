/**
 * headless の client (agent 段 2)
 *
 * ブラウザの外 (bun のプロセス) で、1 つの DID として conversensus の File を同期する。
 * 設計: `deepse/architecture/step4/agent-actor.md` D3、計画: `deepse/plans/agent-stage2-headless.md`。
 *
 * **新しいロジックは持たない。**client の部品 (正典・remote キュー・名簿・発番器・`FileSession`・
 * 判断の書き込み) を組み立てるだけである。ブラウザでは同じ組み立てが hooks
 * (`useFileSheetOperations`・`useRosterSource`・`useRemoteSyncQueue`・`useParticipation`) に
 * 散っている。組み立てを 2 つ持つことになるが、部品が同じなので同期の振る舞いは同じになる。
 *
 * **1 プロセス = 1 agent** (計画 F8)。client の正典と認証の口 (`setLocalBackend`・`setAuthBackend`) と
 * `localStorage` はプロセスに 1 つなので、同時に開けるのは 1 つだけである。
 *
 * `dataDir` に置くもの:
 *
 * | file | 中身 |
 * | --- | --- |
 * | `store.sqlite` | ローカル正典 (op-log と blob)。ブラウザの OPFS 上の SQLite と同じ schema |
 * | `storage.json` | `localStorage` の代わり (端末の id・セッション・参加の初期化の印) |
 */

import { readFile, realpath, stat } from 'node:fs/promises';
import { isAbsolute, join } from 'node:path';
import { setLocalBackend } from '@conversensus/client/src/api';
import { readAgentDeclaration } from '@conversensus/client/src/atproto/agentDeclarations';
import { AtprotoSyncProvider } from '@conversensus/client/src/atproto/atprotoSyncProvider';
import type { AuthBackend } from '@conversensus/client/src/atproto/auth';
import {
  login,
  logout,
  resumeSession,
  setAuthBackend,
} from '@conversensus/client/src/atproto/client';
import {
  agentRecords,
  batches,
} from '@conversensus/client/src/atproto/collections';
import {
  handleLabels,
  resolveHandle,
} from '@conversensus/client/src/atproto/identity';
import {
  listJudgmentFileIds,
  loadRoster,
  putJudgment,
} from '@conversensus/client/src/atproto/judgmentStore';
import { RemoteSyncQueue } from '@conversensus/client/src/atproto/remoteSyncQueue';
import type { GraphEvent } from '@conversensus/client/src/events/GraphEvent';
import {
  createPdsBlobUploader,
  type ImageBlobRef,
  toImageBlobRef,
} from '@conversensus/client/src/images/imageBlob';
import type { LocalBackend } from '@conversensus/client/src/local/backend';
import { storeBackend } from '@conversensus/client/src/local/storeBackend';
import { getDeviceId } from '@conversensus/client/src/sync/actor';
import { appendJudgment } from '@conversensus/client/src/sync/appendJudgment';
import { discoverParticipatingFiles } from '@conversensus/client/src/sync/discoverParticipatingFiles';
import { discoverRemoteFiles } from '@conversensus/client/src/sync/discoverRemoteFiles';
import { ensureOwnGenesis } from '@conversensus/client/src/sync/ensureOwnGenesis';
import {
  FileSession,
  providerFor,
} from '@conversensus/client/src/sync/fileSession';
import {
  recallOwnJudgmentPoint,
  rememberOwnJudgmentPoint,
} from '@conversensus/client/src/sync/ownJudgmentPoint';
import {
  decodeParticipationCode,
  encodeParticipationCode,
} from '@conversensus/client/src/sync/participationCode';
import { collectParticipantBatches } from '@conversensus/client/src/sync/receiveParticipantBatches';
import {
  createRosterSource,
  type RosterSource,
} from '@conversensus/client/src/sync/rosterSource';
import {
  type Actor,
  type AgentDeclaration,
  type AgentProfile,
  AgentProfileSchema,
  appliedTemplateRefs,
  type Batch,
  type BatchId,
  CausalClock,
  type Did,
  EventStore,
  type FileId,
  type GraphFile,
  type GraphFileListItem,
  type JudgmentBatch,
  type JudgmentOp,
  LocalStore,
  METAGRAPH_SHEET_KIND,
  projectFile,
  resolveTemplates,
  type SheetId,
  sheetKindOf,
} from '@conversensus/shared';
import { BunSqliteDriver } from '@conversensus/shared/src/store/bunSqliteDriver';
import { lockDataDir } from './dataDirLock';
import {
  type AnnotateNode,
  encodeFile,
  encodeNode,
  encodeSearch,
  encodeSheet,
} from './encoding';
import { FileStorage } from './fileStorage';
import { checkImageBytes, checkImageSize, ImageFileError } from './imageFile';
import { type ToolContext, ToolError } from './tools';

/** `dataDir` の中の file の名前 */
const STORE_FILE = 'store.sqlite';
const STORAGE_FILE = 'storage.json';

export type HeadlessOptions = {
  /** ローカル正典と `localStorage` の代わりを置く directory (無ければ作らない。呼ぶ側が用意する) */
  dataDir: string;
  /** 認証の口。本番は OAuth (H4)、テストは偽の PDS へのパスワード */
  auth: AuthBackend;
};

/**
 * ログインしている間だけ存在するもの。DID が変われば別の repo への送信・別の名簿になるので、
 * まとめて作り直す (`useRemoteSyncQueue`・`useRosterSource` と同じ単位)
 */
type Connection = {
  did: Did;
  actor: Actor;
  remoteQueue: RemoteSyncQueue;
  roster: RosterSource;
};

/** 発見 (`discover`) の結果 */
export type DiscoverResult = {
  /** 自分の repo から見つけた File (別の端末で作ったもの) */
  own: FileId[];
  /** 参加を承認した、他の actor の File */
  participating: FileId[];
};

/** 定期の契機は使わない (段 2 は `sync` が呼ばれたときだけ同期する。常駐は段 5) */
const NO_POLLING_MS = Number.POSITIVE_INFINITY;

/** 開いている headless。プロセスに 1 つ */
let opened: Headless | null = null;

export class Headless {
  readonly store: LocalStore;
  readonly backend: LocalBackend;
  /** 入れる前の `localStorage` の定義。閉じるときに戻す */
  private readonly previousStorage: PropertyDescriptor | undefined;
  private connection: Connection | null = null;
  private readonly clocks = new Map<FileId, CausalClock>();
  private readonly sessions = new Map<FileId, FileSession>();
  /** 置き場所の lock を放す */
  private readonly unlock: () => void;

  private constructor(options: HeadlessOptions) {
    // **何より先に取る。**別のプロセスが同じ置き場所を握っていれば、何も触らずに断る
    this.unlock = lockDataDir(options.dataDir);
    this.previousStorage = Object.getOwnPropertyDescriptor(
      globalThis,
      'localStorage',
    );
    // **client の部品より先に入れる。**`safeStorage` は使うたびに `globalThis.localStorage` を読むので、
    // 呼ばれる前であればよい。代入ではなく定義する — DOM のある環境 (テストの happy-dom) では
    // 読み取り専用の getter だからである
    Object.defineProperty(globalThis, 'localStorage', {
      value: new FileStorage(join(options.dataDir, STORAGE_FILE)),
      configurable: true,
      writable: true,
    });
    this.store = new LocalStore(
      new EventStore(new BunSqliteDriver(join(options.dataDir, STORE_FILE))),
    );
    this.backend = storeBackend(this.store);
    setLocalBackend(this.backend);
    setAuthBackend(options.auth);
  }

  /** 開く。前のセッションが `dataDir` に残っていれば戻す (戻せなければ未ログイン) */
  static async open(options: HeadlessOptions): Promise<Headless> {
    if (opened) {
      throw new Error('[headless] 既に開いている (1 プロセス = 1 agent)');
    }
    const headless = new Headless(options);
    opened = headless;
    const session = await resumeSession();
    if (session) headless.connect(session.did);
    return headless;
  }

  /**
   * ログインする。OAuth では `auth` の実装がブラウザでの同意を待つ (H4)。
   * **同じ DID で入り直したときは接続を保つ** — actor (`did#deviceId`) が変わらないので、発番器と
   * 同期のセッションはそのまま使える (PDS への要求は、そのつど今のセッションの Agent を引く)
   */
  async signIn(handle: string, password?: string): Promise<Did> {
    const session = await login(handle, password);
    if (this.connection?.did !== session.did) this.connect(session.did);
    return session.did;
  }

  /**
   * ログインを保つ (常駐の agent、段 5 S1)。今のセッションが PDS で生きていれば何もしない。
   * 戻せなければ (refresh も失効した) **パスワードでログインし直す**。app password は失効しないので、
   * 人の手なしに続く (A2')
   * @returns ログインし直したか
   */
  async ensureSignedIn(handle: string, password: string): Promise<boolean> {
    const session = await resumeSession();
    if (session && session.did === this.connection?.did) return false;
    await this.signIn(handle, password);
    return true;
  }

  /** ログインしている DID。していなければ例外 */
  get did(): Did {
    return this.requireConnection().did;
  }

  /** この端末の actor (`did#deviceId`)。端末の id は `dataDir` に残るので、起動をまたいで同じ */
  get actor(): Actor {
    return this.requireConnection().actor;
  }

  /**
   * File の発番器。**File ごとに 1 つ**で、セッションより長く生きる (`FileSessionPool` と同じ理由)。
   * この端末が前に書いた判断の点を下限に入れる (#261 の窓 1)
   */
  clockOf(fileId: FileId): CausalClock {
    let clock = this.clocks.get(fileId);
    if (!clock) {
      clock = new CausalClock(this.actor);
      const own = recallOwnJudgmentPoint(fileId, this.actor);
      if (own) clock.restore([{ ...own, deps: {} }]);
      this.clocks.set(fileId, clock);
    }
    return clock;
  }

  /** 手元の File の一覧 (削除済み・0 シートを除く) */
  files(): Promise<GraphFileListItem[]> {
    return this.backend.fetchFiles();
  }

  /** File を作る (genesis まで書く)。PDS へは次の `sync` で送る */
  async createFile(name: string): Promise<FileId> {
    const file = await this.backend.createFile(name);
    return file.id as FileId;
  }

  /**
   * File の trunk を読む (手元の正典の op-log を畳んだもの)。最新にしたければ先に `sync` を呼ぶ
   */
  read(fileId: FileId): GraphFile {
    return projectFile(this.store.events.getBatches(fileId), fileId);
  }

  /**
   * File の trunk を、agent に読ませる完全な encoding で出す (設計 D4)。sheet に当たっている
   * template を引いて、種別の名前と説明を注釈に添える
   */
  encode(fileId: FileId, annotate?: AnnotateNode): string {
    const trunk = this.store.events.getBatches(fileId);
    return encodeFile(
      projectFile(trunk, fileId),
      (sheet) => resolveTemplates(appliedTemplateRefs(sheet), trunk, fileId),
      annotate,
    );
  }

  /**
   * trunk の Sheet 1 枚だけを `encode` と同じ形で出す (#439)。大きな File を文脈に入れずに読むため。
   * Sheet が無ければ `ToolError`
   */
  encodeSheet(
    fileId: FileId,
    sheetId: string,
    annotate?: AnnotateNode,
  ): string {
    const trunk = this.store.events.getBatches(fileId);
    const text = encodeSheet(
      projectFile(trunk, fileId),
      sheetId,
      (sheet) => resolveTemplates(appliedTemplateRefs(sheet), trunk, fileId),
      annotate,
    );
    if (text === undefined)
      throw new ToolError(`File ${fileId} に Sheet ${sheetId} は無い`);
    return text;
  }

  /**
   * trunk の node 1 つと、edge で `depth` 段までつながる近傍を `encode` と同じ形で出す (#439 `read_node`)。
   * node は Sheet をまたいで id で探す。無ければ `ToolError`
   */
  encodeNode(
    fileId: FileId,
    nodeId: string,
    depth?: number,
    annotate?: AnnotateNode,
  ): string {
    const trunk = this.store.events.getBatches(fileId);
    const text = encodeNode(
      projectFile(trunk, fileId),
      nodeId,
      depth,
      (sheet) => resolveTemplates(appliedTemplateRefs(sheet), trunk, fileId),
      annotate,
    );
    if (text === undefined)
      throw new ToolError(`File ${fileId} に node ${nodeId} は無い`);
    return text;
  }

  /** trunk を検索し、当たった node・edge を 1 件 1 行で出す (#439) */
  search(fileId: FileId, query: string): string {
    return encodeSearch(this.read(fileId), query);
  }

  /**
   * File の参加者 (DID とハンドル名)。依頼の宛先を選ぶのに使う (agent 段 4 R6)
   */
  async participants(fileId: FileId): Promise<{ did: Did; handle: string }[]> {
    const { roster } = this.requireConnection();
    const { participation } = await roster.read(fileId);
    const dids = [...participation.participating];
    const labelOf = await handleLabels.resolve(dids);
    return dids.map((did) => ({ did, handle: labelOf(did) }));
  }

  /**
   * File の創設者 (名簿の founder)。genesis に載った画像はその repo にある (#333)。分からなければ undefined
   */
  async founder(fileId: FileId): Promise<Did | undefined> {
    const { roster } = this.requireConnection();
    const { participation } = await roster.read(fileId);
    return participation.founder ?? undefined;
  }

  /**
   * 自分が agent であると宣言する (設計 agent-actor.md D2)。operator はハンドル名か DID で受ける。
   * 宣言を置き換える (前の宣言は残らない)。operator が App の参加者一覧で認めると「裏付けあり」になる
   */
  async declareAgent(profile: {
    operator: string;
    model?: string;
    description?: string;
  }): Promise<AgentProfile> {
    this.requireConnection();
    const operator = profile.operator.startsWith('did:')
      ? (profile.operator as Did)
      : await resolveHandle(profile.operator);
    if (!operator) {
      throw new ToolError(`operator が見つからない: ${profile.operator}`);
    }
    const candidate = {
      operator,
      ...(profile.model !== undefined && { model: profile.model }),
      ...(profile.description !== undefined && {
        description: profile.description,
      }),
    };
    // 読む側が「無い」として扱う形 (DID でない operator・長すぎる model と説明) は書かない (#392)
    const parsed = AgentProfileSchema.safeParse(candidate);
    if (!parsed.success) {
      throw new ToolError(
        `宣言の形が違う: ${parsed.error.issues.map((i) => `${i.path.join('.')} ${i.message}`).join('; ')}`,
      );
    }
    const declared: AgentProfile = parsed.data;
    await agentRecords.putProfile(declared);
    return declared;
  }

  /** DID が agent であるか (宣言と、operator の裏付け)。省けば自分 */
  agentDeclaration(did?: Did): Promise<AgentDeclaration> {
    return readAgentDeclaration(did ?? this.requireConnection().did);
  }

  /** File の trunk の op-log (手元の正典)。module が自分の規則で読む (依頼を送った人など) */
  batches(fileId: FileId): readonly Batch[] {
    return this.store.events.getBatches(fileId);
  }

  /**
   * 手元の画像のファイルを読み、手元の正典に blob として置く (#431)。PDS へ上げるのは送信の経路
   * (`createPdsBlobUploader`) で、op に画像の参照が載ったときに上がる。
   *
   * 型は先頭のバイトで決め、表示できる画像でなければ断る (`imageFile.ts`)。大きすぎるものは読む前に断る。
   * パスは絶対パスに限り、symlink を解いた先がふつうのファイルであることを確かめる — 相対パスは MCP の
   * サーバの起動した場所に依り、agent が思った所と別のファイルを読みうる
   */
  async storeImage(path: string): Promise<ImageBlobRef> {
    if (!isAbsolute(path)) {
      throw new ToolError(`画像のファイルは絶対パスで渡す (${path})`);
    }
    try {
      const real = await realpath(path);
      const info = await stat(real);
      if (!info.isFile()) {
        throw new ToolError(`${path} はふつうのファイルではない`);
      }
      checkImageSize(info.size);
      const bytes = new Uint8Array(await readFile(real));
      const mimeType = checkImageBytes(bytes);
      return toImageBlobRef(await this.backend.putBlob(bytes, mimeType));
    } catch (error) {
      if (error instanceof ImageFileError) throw new ToolError(error.message);
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
        throw new ToolError(`画像のファイル ${path} が無い`);
      }
      throw error;
    }
  }

  /**
   * 書く道具 (`tools.ts`) が見るもの: trunk の今の Sheet と、そこに当たっている template。
   * `record` したものが正典に入ってから読むこと (`settled`)
   *
   * metagraph (`index`) には書かせない。画面は metagraph の編集を別の op に読み替えて
   * (`metagraphTransform`) いて、道具はその読み替えを持たないからである
   */
  toolContext(fileId: FileId, sheetId: string): ToolContext {
    const trunk = this.store.events.getBatches(fileId);
    const file = projectFile(trunk, fileId);
    const sheet = file.sheets.find((s) => s.id === sheetId);
    if (!sheet) throw new ToolError(`この File に Sheet ${sheetId} は無い`);
    if (sheetKindOf(sheet) === METAGRAPH_SHEET_KIND) {
      throw new ToolError(
        'metagraph (index) の Sheet には書けない。読むだけにする',
      );
    }
    return {
      sheet,
      templates: resolveTemplates(appliedTemplateRefs(sheet), trunk, fileId),
      sheets: file.sheets.map((s) => ({ id: s.id, name: s.name })),
    };
  }

  /**
   * File に書く。**UI と同じ GraphEvent の経路**を通す (`EventSyncTap` が op に落とす)。op を直に組む
   * 口は作らない — 書く経路を 2 つにすると、手元の状態と op-log の projection が食い違いうる
   * (計画 §5)。`sheetId` は書く先の Sheet (UI の「開いている Sheet」に当たる)。
   *
   * 正典への書き込みは非同期に進む。読む前・送る前に `settled` を待つ
   */
  record(fileId: FileId, sheetId: SheetId, event: GraphEvent): void {
    this.sessionOf(fileId).record(event, sheetId);
  }

  /** `record` した書き込みが正典に入るのを待つ */
  async settled(fileId: FileId): Promise<void> {
    await this.sessionOf(fileId).settled();
  }

  /**
   * File の同期を 1 回する: 送信の catch-up と受信 (自分の repo → 名簿 → 参加者の repo)。
   * 名簿の起点が無ければ置く (`ensureOwnGenesis`)。中身は `FileSession.syncNow` である
   */
  async sync(fileId: FileId): Promise<void> {
    const session = this.sessionOf(fileId);
    // 書いたものが正典に入ってから同期する。入る前に送信の catch-up が走ると、次の同期まで残る
    await session.settled();
    await session.syncNow();
  }

  /**
   * 手元に無い File を見つけて立ち上げる。**列挙の入口は自分の repo だけ** (U6-P1):
   *
   * 1. 自分の repo のグラフの op-log (同じ DID の別の端末で作った File)
   * 2. 自分の repo の判断ログ (参加を承認した File)。名簿で「いま参加者か」を確かめてから読む
   *
   * App では 1 の後に 2 を走らせる (`useFileSheetOperations`)。順も同じにする
   */
  async discover(): Promise<DiscoverResult> {
    const { did, remoteQueue, roster } = this.requireConnection();
    const own = await discoverRemoteFiles({
      listRemoteFiles: () => remoteQueue.listRemoteFiles(),
      pullRemoteForFile: (fileId) => remoteQueue.pullRemoteForFile(fileId),
      listLocalFileIds: this.backend.fetchLocalFileIds,
      appendReceived: this.backend.pushReceivedBatches,
    });
    const participating = await discoverParticipatingFiles({
      listJudgmentFileIds: () => listJudgmentFileIds(),
      listLocalFileIds: this.backend.fetchLocalFileIds,
      readRoster: (fileId) => roster.read(fileId),
      collectFromParticipants: (fileId, participation) =>
        collectParticipantBatches(fileId, participation, did, {
          pullRemoteForFile: (id, repo) =>
            remoteQueue.pullRemoteForFile(id, repo),
        }),
      appendReceived: this.backend.pushReceivedBatches,
      viewer: did,
    });
    return { own: own.discovered, participating: participating.discovered };
  }

  /**
   * File に参加を依頼する。**DID で依頼する** — ハンドル名の解決は呼ぶ側の仕事である。
   * @returns 相手に渡す参加コード
   */
  async invite(fileId: FileId, target: Did): Promise<string> {
    const { did } = this.requireConnection();
    // 書く前に名簿を genesis まで読む。直前に読んだ判断ログを発番の seed に渡さないと、
    // 判断ログの方が進んでいるときに同じ点を振る (`useParticipation` の `write` と同じ理由)
    const seen = await loadRoster({ fileId, seed: did, passes: 'converge' });
    await this.judge(
      fileId,
      [{ kind: 'participation.invite', target }],
      seen.batches,
    );
    return encodeParticipationCode({ fileId, inviter: did, invitee: target });
  }

  /**
   * 参加コードで参加を承認し、その File を手元に立ち上げる。
   *
   * **書く前に依頼の実在を確かめる** (`useParticipation` の `previewCode` と同じ)。依頼が無ければ
   * 承認は名簿の畳み込みで捨てられる — 捨てられると分かっているものを書かない
   */
  async accept(code: string): Promise<FileId> {
    const { did } = this.requireConnection();
    const decoded = decodeParticipationCode(code);
    if (!decoded.ok) {
      throw new Error(`[headless] 参加コードを読めない: ${decoded.reason}`);
    }
    const { inviter, invitee } = decoded.payload;
    const fileId = decoded.payload.fileId as FileId;
    if (invitee !== did) {
      throw new Error(`[headless] このコードは ${invitee} 宛てである`);
    }
    // 起点は自分ではなく依頼者。自分はまだ名簿に載っていない。genesis に届くまで広げる
    const seen = await loadRoster({
      fileId,
      seed: inviter,
      passes: 'converge',
    });
    if (seen.participation.invited.get(did) !== inviter) {
      throw new Error('[headless] 依頼が見つからない');
    }
    await this.judge(
      fileId,
      [{ kind: 'participation.accept', inviter }],
      seen.batches,
    );
    await this.discover();
    return fileId;
  }

  /**
   * 閉じる。**ログアウトはしない** — セッションは `dataDir` に残り、次に開いたときに戻る。
   * 入れた大域 (正典・認証の口・`localStorage`) を元に戻し、DB を閉じる
   */
  async close(): Promise<void> {
    if (opened !== this) return;
    setLocalBackend(null);
    setAuthBackend(null);
    if (this.previousStorage) {
      Object.defineProperty(globalThis, 'localStorage', this.previousStorage);
    } else {
      delete (globalThis as { localStorage?: Storage }).localStorage;
    }
    this.store.events.close();
    this.unlock();
    opened = null;
  }

  /** ログアウトして閉じる。セッションの記録も `dataDir` から消える */
  async signOutAndClose(): Promise<void> {
    await logout();
    await this.close();
  }

  /** ログインした DID の部品を作る */
  private connect(did: Did): void {
    const actor = `${did}#${getDeviceId()}` as Actor;
    const fetchBatches = this.backend.fetchBatches;
    this.connection = {
      did,
      actor,
      remoteQueue: new RemoteSyncQueue({
        provider: new AtprotoSyncProvider({
          batches,
          uploadBlobs: createPdsBlobUploader(),
        }),
        // 送るのは自分が書いた batch だけ (受信した他の actor の batch を送り返さない)
        did,
        // 「この端末だけの File」(#253) は headless では作らない
        isLocalOnly: () => false,
      }),
      roster: createRosterSource({
        loadRoster,
        ensureOwnGenesis: (fileId: FileId, known: readonly JudgmentBatch[]) =>
          ensureOwnGenesis({ fetchBatches, putJudgment, actor }, fileId, known),
        viewer: did,
      }),
    };
    // 発番器とセッションは actor に紐づくので、前の接続のものは使わない
    this.clocks.clear();
    this.sessions.clear();
  }

  private requireConnection(): Connection {
    if (!this.connection) throw new Error('[headless] ログインしていない');
    return this.connection;
  }

  /** File のセッション。File ごとに 1 つ (同期が 2 本走ると outbox が割れる) */
  private sessionOf(fileId: FileId): FileSession {
    let session = this.sessions.get(fileId);
    if (!session) {
      const { actor, remoteQueue, roster } = this.requireConnection();
      session = new FileSession({
        fileId,
        // ローカル正典 + remote へ fanout する
        provider: providerFor(fileId, remoteQueue),
        causal: this.clockOf(fileId),
        actor,
        remoteQueue,
        roster,
        appendReceived: this.backend.pushReceivedBatches,
        fetchLocal: this.backend.fetchBatches,
        pollIntervalMs: NO_POLLING_MS,
      });
      this.sessions.set(fileId, session);
    }
    return session;
  }

  /** 判断を書く。発番器はその File のグラフと同じもの (`appendJudgment` の約束) */
  private async judge(
    fileId: FileId,
    ops: JudgmentOp[],
    known: readonly JudgmentBatch[],
  ): Promise<void> {
    const { actor } = this.requireConnection();
    await appendJudgment(
      {
        clockFor: async (id) => {
          const clock = this.clockOf(id);
          clock.restore(await this.backend.fetchBatches(id));
          return clock;
        },
        // 振った点を覚える。判断ログはローカル正典に載らないので、覚えないと
        // 再起動の後に同じ点を振る (#261 の窓 1)
        rememberPoint: rememberOwnJudgmentPoint,
        actor,
        putJudgment,
        newBatchId: () => crypto.randomUUID() as BatchId,
      },
      fileId,
      ops,
      known,
    );
  }
}
