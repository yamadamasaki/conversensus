/**
 * DID → PDS の解決 (#342 R1、#310 でこのパッケージへ)
 *
 * 流れに繋ぐ先 (参加者の PDS) と、参加者の repo を読む先は、どちらも DID から引く。
 *
 * 他の actor の repo は、その actor の PDS にしか無い。自分の PDS はホストしていない repo を返さず
 * (`Could not find repo`)、DID の解決 (`com.atproto.identity.resolveDid`) も持たない
 * (計画 `deepse/plans/refine-342-cross-pds.md` F2)。なので DID 文書を自分で引き、
 * `#atproto_pds` の向け先を読む。
 *
 * **ブラウザから直接引く** (Q1)。did:plc は plc.directory、did:web は `https://<host>/.well-known/did.json`。
 * OAuth のログインも同じ経路で引いている (`@atproto-labs/did-resolver` の既定) ので、新しい依存ではない。
 * did:web は相手のホストが CORS を許すときだけ引ける。
 *
 * 引いたものはメモリに期限付きで持つ。PDS の引っ越しには期限切れの再解決で追いつく (それ以上は追わない)。
 * **引けなかったことは覚えない。**一時的な失敗で、その repo を期限まで読めなくしないためである。
 */

/** DID (`did:<method>:<id>`) */
export type Did = string;

/** did:plc の DID 文書の置き場 */
export const PLC_DIRECTORY_URL = 'https://plc.directory';
/** 引いた DID 文書を使い回す期間 */
export const DID_RESOLUTION_TTL_MS = 10 * 60 * 1000;

const PDS_SERVICE_ID = '#atproto_pds';
const PDS_SERVICE_TYPE = 'AtprotoPersonalDataServer';
const HANDLE_PREFIX = 'at://';
const DID_PLC_PREFIX = 'did:plc:';
const DID_WEB_PREFIX = 'did:web:';
const DID_WEB_DOCUMENT_PATH = '/.well-known/did.json';
/** did:web が指してよいもの: ホスト名と、あればポート */
const DID_WEB_HOST = /^[A-Za-z0-9.-]+(:\d+)?$/;

/** DID の書式 (`did:<method>:<id>`, W3C DID Core の構文) */
const DID_PATTERN = /^did:[a-z0-9]+:[A-Za-z0-9._:%-]+$/;

/** DID の書式か。ハンドルの代わりに DID を入れられる所 (招待・リンク) が使う */
export function isDidString(value: string): value is Did {
  return DID_PATTERN.test(value);
}

/** DID 文書のうち、同期に使う所 */
export type DidSummary = {
  /** repo を持つ PDS の URL */
  pds: string;
  /**
   * DID 文書が名乗るハンドル (`alsoKnownAs` の最初の `at://`)。**DID の持ち主が書いた主張で、
   * 確かめていない** — 表示に使う前にハンドル → DID の逆引きで確かめること
   */
  claimedHandle: string | null;
};

/** DID を解決する。引けない・形が違うときは null */
export type DidResolver = (did: Did) => Promise<DidSummary | null>;

/**
 * DID 文書の URL。対応しない DID は null。
 *
 * did:web は atproto の規則どおり、ホスト名 (とポート) だけを許す。`:` で続く path は使わない。
 * ポートは `%3A` で書かれる (`did:web:localhost%3A3001`)。
 */
export function didDocumentUrl(
  did: Did,
  plcUrl: string = PLC_DIRECTORY_URL,
): string | null {
  if (did.startsWith(DID_PLC_PREFIX)) {
    return `${plcUrl.replace(/\/+$/, '')}/${did}`;
  }
  if (did.startsWith(DID_WEB_PREFIX)) {
    const host = decodeURIComponent(did.slice(DID_WEB_PREFIX.length));
    if (!DID_WEB_HOST.test(host)) return null;
    return `https://${host}${DID_WEB_DOCUMENT_PATH}`;
  }
  return null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isHttpUrl(value: string): boolean {
  try {
    const { protocol } = new URL(value);
    return protocol === 'https:' || protocol === 'http:';
  } catch {
    return false;
  }
}

/**
 * DID 文書から PDS とハンドルの主張を読む。文書が別の DID のもの・PDS の向け先が無いときは null。
 *
 * service の `id` は `#atproto_pds` と `<did>#atproto_pds` のどちらの書き方もある。
 */
export function summarizeDidDocument(
  did: Did,
  document: unknown,
): DidSummary | null {
  if (!isRecord(document) || document.id !== did) return null;
  const services = Array.isArray(document.service) ? document.service : [];
  const pds = services.find(
    (s): s is Record<string, unknown> =>
      isRecord(s) &&
      (s.id === PDS_SERVICE_ID || s.id === `${did}${PDS_SERVICE_ID}`) &&
      s.type === PDS_SERVICE_TYPE &&
      typeof s.serviceEndpoint === 'string' &&
      isHttpUrl(s.serviceEndpoint),
  );
  if (!pds) return null;
  const aliases = Array.isArray(document.alsoKnownAs)
    ? document.alsoKnownAs
    : [];
  const alias = aliases.find(
    (a): a is string => typeof a === 'string' && a.startsWith(HANDLE_PREFIX),
  );
  return {
    pds: pds.serviceEndpoint as string,
    claimedHandle: alias ? alias.slice(HANDLE_PREFIX.length) : null,
  };
}

export type DidResolverDeps = {
  fetch: (url: string) => Promise<Response>;
  now?: () => number;
  plcUrl?: string;
  ttlMs?: number;
};

/** 期限付きのキャッシュを持つ解決器を作る。同じ DID を同時に引いても、問い合わせは 1 回 */
export function createDidResolver({
  fetch,
  now = Date.now,
  plcUrl = PLC_DIRECTORY_URL,
  ttlMs = DID_RESOLUTION_TTL_MS,
}: DidResolverDeps): DidResolver {
  const cache = new Map<
    Did,
    { at: number; summary: Promise<DidSummary | null> }
  >();

  const lookup = async (did: Did): Promise<DidSummary | null> => {
    const url = didDocumentUrl(did, plcUrl);
    if (!url) return null;
    try {
      const res = await fetch(url);
      if (!res.ok) return null;
      return summarizeDidDocument(did, await res.json());
    } catch {
      return null;
    }
  };

  return (did) => {
    const hit = cache.get(did);
    if (hit && now() - hit.at < ttlMs) return hit.summary;
    const summary = lookup(did);
    const entry = { at: now(), summary };
    cache.set(did, entry);
    // 引けなかったことは覚えない (冒頭)。その間に新しく引き直されていたら触らない
    void summary.then((s) => {
      if (s === null && cache.get(did) === entry) cache.delete(did);
    });
    return summary;
  };
}

/**
 * DID たちの PDS の URL (重複を除く)。PDS が分からない DID は落とす — 流れに繋げないだけで、
 * その人の書き込みは定期の取り直しが拾う
 */
export async function pdsUrlsOf(
  resolve: DidResolver,
  dids: Iterable<Did>,
): Promise<string[]> {
  const found = await Promise.all([...new Set(dids)].map(resolve));
  return [
    ...new Set(found.flatMap((summary) => (summary ? [summary.pds] : []))),
  ];
}
