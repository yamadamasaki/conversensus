/**
 * ATProto の窓口 (step1 以来の形を保つ)
 *
 * `getAgent` / `currentDid` / `login` / `resumeSession` / `logout` の形は変えず、中身を認証の口
 * (`auth.ts`) に委ねる (step3 Phase 2 D7)。口は使う側が `setAuthBackend` で入れる: ブラウザは
 * ATProto OAuth (`oauthAuth.ts`, `main.tsx` が入れる)、App 結合テストはパスワードの実装、headless は
 * 自分の実装。
 *
 * **ここで `oauthAuth` を import しない** (agent 段 2 H0)。`@atproto/oauth-client-browser` は読み込んだ
 * だけで警告を出し、bun のプロセスを終わらせなくする。ブラウザの外 (headless) でも読むモジュールなので、
 * ブラウザ専用の実装はブラウザの入口に置く。
 */

import { type Agent, AtpAgent } from '@atproto/api';
import {
  createDidResolver,
  type DidResolver,
  pdsUrlsOf as pdsUrlsVia,
} from '@conversensus/atproto-live';
import type { Did } from '@conversensus/shared';
import type { AtprotoSession, AuthBackend, SignedIn } from './auth';

export type { AtprotoSession } from './auth';

/**
 * 自分たちの PDS。handle の解決もここに頼む (`oauthAuth.ts`)。開発用 PDS は :3000 で公開する
 * (アカウントの DID 文書がそこを指している, infra/pds/docker-compose.yml)
 */
export const PDS_URL =
  import.meta.env.VITE_ATPROTO_PDS_URL ?? 'http://localhost:3000';

let backend: AuthBackend | null = null;
let current: SignedIn | null = null;
/** React StrictMode の二重呼び出しで 2 回ログインしない */
let loginPromise: Promise<AtprotoSession> | null = null;

/**
 * 口が入れられていないとき。未ログインの Agent が向く先だけを持ち、ログインはできない。
 * ブラウザでは描画の前に `main.tsx` が OAuth を入れるので、ここに来るのはテストだけである
 */
const UNCONFIGURED: AuthBackend = {
  pdsUrl: PDS_URL,
  needsPassword: false,
  resume: async () => null,
  signIn: async () => {
    throw new Error('[atproto] 認証の口が入れられていない (setAuthBackend)');
  },
  signOut: async () => {},
};

function auth(): AuthBackend {
  return backend ?? UNCONFIGURED;
}

/** 認証の口を入れる。null で「入れていない」に戻す */
export function setAuthBackend(next: AuthBackend | null): void {
  backend = next;
  current = null;
  loginPromise = null;
}

/** ログインにパスワードを要るか (ログインのダイアログがパスワード欄を出すかを決める) */
export function authNeedsPassword(): boolean {
  return auth().needsPassword;
}

/** ログインしていれば、そのセッションの Agent。していなければ認証の無い Agent */
export function getAgent(): Agent {
  return current?.agent ?? new AtpAgent({ service: pdsUrl() });
}

/** DID → PDS の解決の既定。`fetch` は呼ぶときに引く (App 結合テストが後から差し替える) */
function defaultDidResolver(): DidResolver {
  return createDidResolver({ fetch: (url) => globalThis.fetch(url) });
}
let resolveDid: DidResolver = defaultDidResolver();
/** 読む Agent は PDS ごとに 1 つ */
const readers = new Map<string, Agent>();

/**
 * DID の解決を差し替える (テスト)。null で既定 (plc.directory と did:web) を新しく作る。
 * **どちらでも、覚えた解決と読む Agent を捨てる** — Agent は作った時点の `fetch` を握るので、
 * テストの世界を作り直したら作り直す
 */
export function setDidResolver(next: DidResolver | null): void {
  resolveDid = next ?? defaultDidResolver();
  readers.clear();
}

/** その DID の PDS が分からない (DID 文書を引けない・向け先が無い) */
export class RepoUnreachableError extends Error {
  readonly did: Did;
  constructor(did: Did) {
    super(`[atproto] ${did} の PDS が分からない`);
    this.name = 'RepoUnreachableError';
    this.did = did;
  }
}

/**
 * `repo` を読む Agent (#342 R1)。
 *
 * 自分の repo はセッションの Agent で読む。**他の repo はその DID の PDS へ、認証無しで**読む —
 * PDS は自分がホストしていない repo を返さないので、全員が同じ PDS にいる前提では読めない
 * (計画 `refine-342-cross-pds.md` F2)。`listRecords`・`getRecord`・`getBlob`・`describeRepo` は
 * 誰でも読めるので、認証は要らない。
 *
 * @throws RepoUnreachableError DID 文書を引けない
 */
export async function agentToRead(repo: Did): Promise<Agent> {
  if (current && current.session.did === repo) return current.agent;
  const summary = await resolveDid(repo);
  if (!summary) throw new RepoUnreachableError(repo);
  let reader = readers.get(summary.pds);
  if (!reader) {
    reader = new AtpAgent({ service: summary.pds });
    readers.set(summary.pds, reader);
  }
  return reader;
}

/** DID たちの PDS の URL (重複を除く、分からない DID は落とす)。流れに繋ぐ先 */
export function pdsUrlsOf(dids: Iterable<Did>): Promise<string[]> {
  return pdsUrlsVia(resolveDid, dids);
}

/** その DID の PDS が分かるか (DID 文書を引けるか)。招待の前に確かめる */
export async function isDidReachable(did: Did): Promise<boolean> {
  return (await resolveDid(did)) !== null;
}

/** DID 文書が名乗るハンドル (確かめていない。`identity.ts` が逆引きで確かめる) */
export async function claimedHandleOf(did: Did): Promise<string | null> {
  return (await resolveDid(did))?.claimedHandle ?? null;
}

/**
 * DID の PDS の URL。分からなければ null。**自分は自分の PDS の URL** (流れに繋ぐ先と同じもの、
 * `useLiveChannel`) — 受信が、合図の来る repo かを流れに訊くのに使う (#470)
 */
export async function pdsOf(did: Did): Promise<string | null> {
  if (current && current.session.did === did) return pdsUrl();
  return (await resolveDid(did))?.pds ?? null;
}

/** 自分の PDS の URL */
export function pdsUrl(): string {
  return current?.pdsUrl ?? auth().pdsUrl;
}

export async function login(
  identifier: string,
  password?: string,
): Promise<AtprotoSession> {
  if (loginPromise) return loginPromise;
  loginPromise = auth()
    .signIn(identifier, password)
    .then((signed) => {
      current = signed;
      return signed.session;
    });
  try {
    return await loginPromise;
    // 成功したら保持する → 以降の呼び出しは同じセッションを返す
  } catch (err) {
    loginPromise = null; // 失敗したときだけ戻して、やり直せるようにする
    throw err;
  }
}

/**
 * 保存したセッションを戻す。**戻せなければ、前のログインの結果も捨てる** — 捨てないと、次の `login` が
 * 失効したセッションを返し、ログインし直せない (常駐の agent が失効の後に入り直す、agent 段 5 S1)
 */
export async function resumeSession(): Promise<AtprotoSession | null> {
  try {
    current = await auth().resume();
  } catch (error) {
    console.warn('[atproto] セッションを戻せなかった:', error);
    current = null;
  }
  if (!current) loginPromise = null;
  return current?.session ?? null;
}

export async function logout(): Promise<void> {
  try {
    await auth().signOut();
  } catch {
    // ネットワークエラーでもローカルのセッションは捨てる
  }
  current = null;
  loginPromise = null;
}

export function currentDid(): Did {
  const did = current?.session.did;
  if (!did)
    throw new Error('ATProto session not initialized. Call login() first.');
  return did;
}
