import { afterEach, describe, expect, it } from 'bun:test';
import {
  type Actor,
  type Batch,
  CausalClock,
  type FileId,
  type NodeId,
} from '@conversensus/shared';
import { FanoutSyncProvider } from '../atproto/fanoutSyncProvider';
import {
  type RemoteBatchTarget,
  RemoteSyncQueue,
} from '../atproto/remoteSyncQueue';
import type { RemoteBatch, RemoteFileEntry } from '../atproto/types';
import { FileSession } from './fileSession';
import type { LiveHint, LiveSignal } from './liveChannel';
import type { RosterSource } from './rosterSource';
import type { Cursor, PullResult, SyncProvider } from './syncProvider';

const MY_DID = 'did:plc:alice';
const MY_ACTOR = `${MY_DID}#dev-test` as Actor;
const FILE_A = '00000000-0000-4000-8000-00000000000a' as FileId;
const FILE_B = '00000000-0000-4000-8000-00000000000b' as FileId;
/** テスト中に定期同期が発火しない間隔 */
const NEVER_MS = 60_000;

const batch = (id: string): Batch => ({
  id: id as Batch['id'],
  actor: MY_ACTOR,
  clock: 1,
  seq: 1,
  deps: {},
  timestamp: 1_700_000_000_000,
  ops: [{ kind: 'node.add', target: id as NodeId, content: id }],
});

/** ローカル正典の代役。何も持たない (受信の書き込みは `appendReceived` が受ける) */
class EmptyLocal implements SyncProvider {
  async push(): Promise<void> {}
  async pull(_since: Cursor): Promise<PullResult> {
    return { batches: [], cursor: '' };
  }
}

/** 自分の repo の代役。File ごとに batch を持ち、読まれた File を記録する */
class FakeRepo implements RemoteBatchTarget {
  byFile = new Map<FileId, Batch[]>();
  pulledFor: FileId[] = [];
  async pushRemote(_entries: readonly RemoteBatch[]): Promise<void> {}
  async pullRemoteForFile(fileId: FileId): Promise<RemoteBatch[]> {
    this.pulledFor.push(fileId);
    return (this.byFile.get(fileId) ?? []).map((b) => ({ fileId, batch: b }));
  }
  async listRemoteFiles(): Promise<RemoteFileEntry[]> {
    return [...this.byFile.keys()].map((fileId) => ({
      fileId,
      deleted: false,
    }));
  }
}

const written: Array<{ fileId: FileId; ids: string[] }> = [];
const appendReceived = async (fileId: FileId, batches: Batch[]) => {
  written.push({ fileId, ids: batches.map((b) => b.id as string) });
  return batches.length;
};

const stops: Array<() => void> = [];
afterEach(() => {
  for (const stop of stops.splice(0)) stop();
  written.length = 0;
});

function makeSession(
  fileId: FileId,
  repo: FakeRepo,
  extra: {
    live?: LiveSignal;
    livePollIntervalMs?: number;
    pollIntervalMs?: number;
    pdsOf?: (did: string) => Promise<string | null>;
    roster?: RosterSource;
    retryMinMs?: number;
  } = {},
) {
  const remoteQueue = new RemoteSyncQueue({ provider: repo, did: MY_DID });
  return new FileSession({
    fileId,
    provider: new FanoutSyncProvider({
      local: new EmptyLocal(),
      remoteQueue,
      fileId,
    }),
    causal: new CausalClock(MY_ACTOR),
    actor: MY_ACTOR,
    remoteQueue,
    roster: null,
    appendReceived,
    fetchLocal: async () => [],
    pollIntervalMs: NEVER_MS,
    retryMinMs: NEVER_MS,
    ...extra,
  });
}

/** 非同期の連鎖 (起動時の同期) が落ち着くまで待つ */
const flush = () => new Promise((r) => setTimeout(r, 0));

describe('FileSession (step3 Phase 3 S3-0)', () => {
  it('2 つの File のセッションは、それぞれ自分の File だけを同期する', async () => {
    const repo = new FakeRepo();
    repo.byFile.set(FILE_A, [batch('a1')]);
    repo.byFile.set(FILE_B, [batch('b1')]);
    const received: FileId[] = [];
    const a = makeSession(FILE_A, repo);
    const b = makeSession(FILE_B, repo);
    for (const s of [a, b]) {
      s.setListeners({ onReceived: (fileId) => received.push(fileId) });
      stops.push(s.start());
    }
    await flush();

    // 宛先が混ざらない — タブで別々の File を開く前提そのもの
    expect(written).toContainEqual({ fileId: FILE_A, ids: ['a1'] });
    expect(written).toContainEqual({ fileId: FILE_B, ids: ['b1'] });
    expect(written).toHaveLength(2);
    expect(received.sort()).toEqual([FILE_A, FILE_B]);
  });

  it('知らせを差し替えても同期を走らせ直さず、以後は新しい知らせに届く', async () => {
    const repo = new FakeRepo();
    const session = makeSession(FILE_A, repo);
    const oldSynced: FileId[] = [];
    const newSynced: FileId[] = [];
    session.setListeners({ onSynced: (fileId) => oldSynced.push(fileId) });
    stops.push(session.start());
    await flush();
    const pullsAfterOpen = repo.pulledFor.length;

    session.setListeners({ onSynced: (fileId) => newSynced.push(fileId) });
    await flush();
    // フックは毎レンダー差し替える。そのたびに PDS を読み直してはならない
    expect(repo.pulledFor).toHaveLength(pullsAfterOpen);

    await session.syncNow();
    expect(oldSynced).toEqual([FILE_A]);
    expect(newSynced).toEqual([FILE_A]);
  });

  it('止めた後は再接続 (online) でも同期しない', async () => {
    const repo = new FakeRepo();
    const session = makeSession(FILE_A, repo);
    const stop = session.start();
    await flush();
    const pullsAfterOpen = repo.pulledFor.length;

    stop();
    window.dispatchEvent(new Event('online'));
    await flush();
    // タブを閉じたセッションが裏で PDS を読み続けない
    expect(repo.pulledFor).toHaveLength(pullsAfterOpen);
  });
});

/** 流れの代役 (#252)。合図は手で出す */
class ManualLive implements LiveSignal {
  connected = false;
  /** 合図の来る PDS */
  covered = new Set<string>();
  private listeners = new Set<(hint: LiveHint) => void>();
  isConnected() {
    return this.connected;
  }
  covers(pdsUrl: string) {
    return this.covered.has(pdsUrl);
  }
  onHint(listener: (hint: LiveHint) => void) {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }
  hint(key: FileId | null, origin: { repo?: string; pds?: string } = {}) {
    for (const listener of this.listeners) listener({ key, ...origin });
  }
}

/** `open` するまで読みを止める repo。開いた後は止めない */
class GatedRepo extends FakeRepo {
  private opened: Promise<void>;
  open: () => void = () => {};
  constructor() {
    super();
    this.opened = new Promise<void>((resolve) => {
      this.open = resolve;
    });
  }
  override async pullRemoteForFile(fileId: FileId): Promise<RemoteBatch[]> {
    await this.opened;
    return super.pullRemoteForFile(fileId);
  }
}

describe('FileSession: 流れの合図 (#252)', () => {
  it('この File への合図で取りに行き、他の File への合図では取りに行かない', async () => {
    const repo = new FakeRepo();
    const live = new ManualLive();
    const session = makeSession(FILE_A, repo, { live });
    stops.push(session.start());
    await flush();
    const pullsAfterOpen = repo.pulledFor.length;

    live.hint(FILE_B);
    await flush();
    expect(repo.pulledFor).toHaveLength(pullsAfterOpen);

    repo.byFile.set(FILE_A, [batch('a1')]);
    live.hint(FILE_A);
    await flush();
    expect(written).toContainEqual({ fileId: FILE_A, ids: ['a1'] });
  });

  it('同期の最中に来た合図は、その後にもう 1 度だけ回す (相乗りすると、読み終えた後の書き込みを落とす)', async () => {
    const repo = new GatedRepo();
    const live = new ManualLive();
    const session = makeSession(FILE_A, repo, { live });
    let cycles = 0;
    session.setListeners({ onSynced: () => cycles++ });
    stops.push(session.start());
    await flush();
    // 開いたときの同期が読みかけで止まっている間に、合図が 2 つ続けて来る
    live.hint(FILE_A);
    live.hint(FILE_A);
    repo.open();
    await new Promise((r) => setTimeout(r, 20));
    // 開いたときの 1 回と、後に回した 1 回。合図の数だけ回さない
    expect(cycles).toBe(2);
  });

  it('繋がっている間は延ばした間隔で、切れたら元の間隔で定期同期する', async () => {
    const repo = new FakeRepo();
    const live = new ManualLive();
    // 元の間隔は鳴らない長さ、延ばした間隔は短くして、どちらが効いているかを見分ける
    const session = makeSession(FILE_A, repo, { live, livePollIntervalMs: 10 });
    stops.push(session.start());
    await flush();
    const pullsAfterOpen = repo.pulledFor.length;
    await new Promise((r) => setTimeout(r, 50));
    expect(repo.pulledFor).toHaveLength(pullsAfterOpen);

    // 繋がった (合図 null)。次の tick を決め直す
    live.connected = true;
    live.hint(null);
    await new Promise((r) => setTimeout(r, 60));
    const pullsWhileConnected = repo.pulledFor.length;
    expect(pullsWhileConnected).toBeGreaterThan(pullsAfterOpen + 1);

    // 切れた。元の (鳴らない) 間隔に戻る
    live.connected = false;
    live.hint(null);
    await new Promise((r) => setTimeout(r, 20));
    const pullsAfterDrop = repo.pulledFor.length;
    await new Promise((r) => setTimeout(r, 50));
    expect(repo.pulledFor).toHaveLength(pullsAfterDrop);
  });

  it('止めた後は合図でも取りに行かない', async () => {
    const repo = new FakeRepo();
    const live = new ManualLive();
    const session = makeSession(FILE_A, repo, { live });
    const stop = session.start();
    await flush();
    const pullsAfterOpen = repo.pulledFor.length;
    stop();
    live.hint(FILE_A);
    await flush();
    expect(repo.pulledFor).toHaveLength(pullsAfterOpen);
  });
});

describe('FileSession: 契機ごとに読む repo を絞る (#470)', () => {
  const MY_PDS = 'https://pds.example';
  const OTHER_PDS = 'https://other.example';
  const pdsOf = async (did: string) => (did === MY_DID ? MY_PDS : OTHER_PDS);

  it('開いたときは自分の repo を 1 回だけ読む (送り漏れの回収と受信が読みを分け合う)', async () => {
    const repo = new FakeRepo();
    const session = makeSession(FILE_A, repo);
    stops.push(session.start());
    await flush();
    expect(repo.pulledFor).toEqual([FILE_A]);
  });

  it('他の repo の書き込みの合図では、自分の repo を読まない', async () => {
    const repo = new FakeRepo();
    const live = new ManualLive();
    const session = makeSession(FILE_A, repo, { live, pdsOf });
    stops.push(session.start());
    await flush();
    const pullsAfterOpen = repo.pulledFor.length;

    live.hint(FILE_A, { repo: 'did:plc:bob' });
    await flush();
    expect(repo.pulledFor).toHaveLength(pullsAfterOpen);

    repo.byFile.set(FILE_A, [batch('a1')]);
    live.hint(FILE_A, { repo: MY_DID });
    await flush();
    expect(written).toContainEqual({ fileId: FILE_A, ids: ['a1'] });
  });

  it('繋がりの変わった PDS が自分の PDS のときだけ、自分の repo を読み直す', async () => {
    const repo = new FakeRepo();
    const live = new ManualLive();
    const session = makeSession(FILE_A, repo, { live, pdsOf });
    stops.push(session.start());
    await flush();
    const pullsAfterOpen = repo.pulledFor.length;

    live.hint(null, { pds: OTHER_PDS });
    await flush();
    expect(repo.pulledFor).toHaveLength(pullsAfterOpen);

    // URL の書き方の違い (末尾の /) は同じ PDS
    live.hint(null, { pds: `${MY_PDS}/` });
    await flush();
    expect(repo.pulledFor).toHaveLength(pullsAfterOpen + 1);
  });

  it('合図の来ない PDS があるとき、ポーリングは合図の来る PDS の repo (自分) を読まない', async () => {
    const repo = new FakeRepo();
    const live = new ManualLive();
    // 自分の PDS からは合図が来るが、他の PDS には繋がっていない (connected = false)
    live.covered.add(MY_PDS);
    const session = makeSession(FILE_A, repo, {
      live,
      pdsOf,
      pollIntervalMs: 10,
    });
    stops.push(session.start());
    await flush();
    const pullsAfterOpen = repo.pulledFor.length;
    await new Promise((r) => setTimeout(r, 50));
    expect(repo.pulledFor).toHaveLength(pullsAfterOpen);
  });

  it('すべての PDS から合図が来るとき、ポーリングは全部を読む (合図が抜けたときの保険)', async () => {
    const repo = new FakeRepo();
    const live = new ManualLive();
    live.covered.add(MY_PDS);
    live.connected = true;
    const session = makeSession(FILE_A, repo, {
      live,
      pdsOf,
      livePollIntervalMs: 10,
    });
    stops.push(session.start());
    await flush();
    const pullsAfterOpen = repo.pulledFor.length;
    await new Promise((r) => setTimeout(r, 50));
    expect(repo.pulledFor.length).toBeGreaterThan(pullsAfterOpen);
  });

  it('「今すぐ同期」は、絞ったサイクルの最中でも、その後に全部を読む', async () => {
    const repo = new GatedRepo();
    const live = new ManualLive();
    const session = makeSession(FILE_A, repo, { live, pdsOf });
    stops.push(session.start());
    repo.open();
    await flush();
    const pullsAfterOpen = repo.pulledFor.length;
    // 他の repo の合図で絞ったサイクルが走っている間に「今すぐ同期」
    live.hint(FILE_A, { repo: 'did:plc:bob' });
    await session.syncNow();
    expect(repo.pulledFor).toHaveLength(pullsAfterOpen + 1);
  });
});

describe('FileSession: 読み損ね・送り残しのやり直し (#475)', () => {
  const BOB = 'did:plc:bob';
  const bobBatch: Batch = { ...batch('b1'), actor: `${BOB}#dev` as Actor };

  /** 自分と bob が参加している名簿。`bobUnreadable` 回だけ bob の判断ログが読めない (bob を数えない) */
  const rosterOfMeAndBob = (
    counter: { bobUnreadable: number; reads: number } = {
      bobUnreadable: 0,
      reads: 0,
    },
  ): RosterSource => {
    const read = async () => {
      counter.reads += 1;
      if (counter.bobUnreadable > 0) {
        counter.bobUnreadable -= 1;
        return {
          ...result,
          participation: {
            ...result.participation,
            participating: new Set([MY_DID]),
          },
          unreadable: [{ did: BOB, error: new Error('429') }],
        };
      }
      return result;
    };
    const result = {
      participation: {
        participating: new Set([MY_DID, BOB]),
        invited: new Map(),
        departed: new Map(),
        history: new Map(),
        rejected: [],
      },
      batches: [],
      readRepos: [],
      unreadable: [],
      // biome-ignore lint/suspicious/noExplicitAny: テスト用の最小の名簿
    } as any;
    return { read, readFresh: read };
  };

  /** bob の repo を、`failBob` の回数だけ読めなくする */
  class FlakyRepos extends FakeRepo {
    failBob = 0;
    bobReads = 0;
    override async pullRemoteForFile(
      fileId: FileId,
      repo?: string,
    ): Promise<RemoteBatch[]> {
      if (repo !== BOB) return super.pullRemoteForFile(fileId);
      this.bobReads += 1;
      if (this.failBob > 0) {
        this.failBob -= 1;
        throw new Error('bob の PDS が 429 を返した');
      }
      return [{ fileId, batch: bobBatch }];
    }
  }

  it('読めなかった参加者の repo は、次のポーリングを待たずにやり直して読む', async () => {
    const repo = new FlakyRepos();
    repo.failBob = 1;
    const live = new ManualLive();
    live.connected = true; // 繋がっている間のポーリングは来ない (延ばした間隔)
    const session = makeSession(FILE_A, repo, {
      live,
      roster: rosterOfMeAndBob(),
      retryMinMs: 10,
    });
    stops.push(session.start());
    await flush();
    expect(repo.bobReads).toBe(1);

    const ownReads = repo.pulledFor.length;
    await new Promise((r) => setTimeout(r, 40));
    // 取り込みの可否は名簿の期間が決める (ここでは見ない)。見るのは読み直したこと
    expect(repo.bobReads).toBe(2);
    // やり直しは bob の repo だけ (自分の repo は読み直さない)
    expect(repo.pulledFor).toHaveLength(ownReads);
    // 読めたら、それ以上やり直さない
    await new Promise((r) => setTimeout(r, 40));
    expect(repo.bobReads).toBe(2);
  });

  it('送り残しは、自分の repo を読まない回でも送り直し、残ればやり直す', async () => {
    const repo = new FakeRepo();
    let failPush = 2;
    const pushed: string[] = [];
    repo.pushRemote = async (entries) => {
      if (failPush > 0) {
        failPush -= 1;
        throw new Error('PDS が落ちている');
      }
      pushed.push(...entries.map((e) => e.batch.id as string));
    };
    const live = new ManualLive();
    live.connected = true;
    const session = makeSession(FILE_A, repo, { live, retryMinMs: 10 });
    stops.push(session.start());
    await flush();

    // 書いた直後の送りが落ちた (1 回目の失敗)
    const queue = (
      session as unknown as { deps: { remoteQueue: RemoteSyncQueue } }
    ).deps.remoteQueue;
    queue.enqueue([batch('mine')], FILE_A);
    await queue.flush();
    expect(pushed).toEqual([]);

    // 他人の合図の回 (自分の repo は読まない) でも送り直す (2 回目の失敗) → やり直しで送れる
    live.hint(FILE_A, { repo: BOB });
    await new Promise((r) => setTimeout(r, 40));
    expect(pushed).toEqual(['mine']);
    expect(queue.pendingCount).toBe(0);
  });

  it('名簿で判断ログを読めなかった参加者も、やり直して読む (読めないと参加者に数えられず、repo も読まれない)', async () => {
    const repo = new FlakyRepos();
    const live = new ManualLive();
    live.connected = true;
    const counter = { bobUnreadable: 1, reads: 0 };
    const session = makeSession(FILE_A, repo, {
      live,
      roster: rosterOfMeAndBob(counter),
      retryMinMs: 10,
    });
    stops.push(session.start());
    await flush();
    expect(repo.bobReads).toBe(0); // bob を参加者に数えなかった
    await new Promise((r) => setTimeout(r, 40));
    expect(repo.bobReads).toBe(1);
  });

  it('他の File の送り残しでは、この File の同期をやり直さない (キューは File をまたいで共有)', async () => {
    const repo = new FakeRepo();
    let pushes = 0;
    repo.pushRemote = async () => {
      pushes += 1;
      throw new Error('PDS が落ちている');
    };
    const live = new ManualLive();
    live.connected = true;
    const session = makeSession(FILE_A, repo, { live, retryMinMs: 10 });
    stops.push(session.start());
    await flush();
    const queue = (
      session as unknown as { deps: { remoteQueue: RemoteSyncQueue } }
    ).deps.remoteQueue;
    queue.enqueue([batch('other')], FILE_B);
    live.hint(FILE_A, { repo: BOB });
    await new Promise((r) => setTimeout(r, 40));
    // FILE_A の回は FILE_B の分を見ないので送りに行かず、やり直しも無い
    expect(pushes).toBe(0);
  });

  it('送り残しだけのやり直しは、送るだけで名簿を読まない', async () => {
    const repo = new FakeRepo();
    let failPush = 2;
    repo.pushRemote = async () => {
      if (failPush > 0) {
        failPush -= 1;
        throw new Error('PDS が落ちている');
      }
    };
    const live = new ManualLive();
    live.connected = true;
    const counter = { bobUnreadable: 0, reads: 0 };
    const session = makeSession(FILE_A, repo, {
      live,
      roster: rosterOfMeAndBob(counter),
      retryMinMs: 30,
    });
    stops.push(session.start());
    await flush();
    const queue = (
      session as unknown as { deps: { remoteQueue: RemoteSyncQueue } }
    ).deps.remoteQueue;
    queue.enqueue([batch('mine')], FILE_A);
    await queue.flush(); // 1 回目の失敗
    live.hint(FILE_A, { repo: BOB }); // この回の送り直しも失敗 → 送り残しだけのやり直し
    await new Promise((r) => setTimeout(r, 10));
    const readsBeforeRetry = counter.reads;
    await new Promise((r) => setTimeout(r, 60));
    expect(queue.pendingCount).toBe(0);
    expect(counter.reads).toBe(readsBeforeRetry);
  });
});
