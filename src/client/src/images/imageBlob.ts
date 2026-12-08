/**
 * 画像 blob の保存と解決 (ANA-116 S3)
 *
 * 「画像を受け取ってから op に載る参照になるまで」と「properties から画像の実体に
 * 戻るまで」の判断をここに集める。`GraphEditor` / `ImageNode` に残すのは配線と描画だけ
 * である (設計: `deepse/plans/step1-refinement-ana116-image.md` §5「S3 の設計」)。
 *
 * 書く形と読む形を 1 箇所で決めているのが要点である — この 2 つは同じ約束の裏表で、
 * 離して置くと片方だけが新形式になる (S3 で旧 S4 を統合した理由そのもの)。
 */

import {
  type BlobCid,
  type Did,
  IMAGE_PROPERTY_KEY,
  MAX_BLOB_SIZE,
  type MimeType,
  type Op,
  SYSTEM_PROPERTY_PREFIX,
} from '@conversensus/shared';
import { fetchBlob, putBlob, type StoredBlob } from '../api';
// 型だけ借りる。実装の向き (atproto/ は images/ を知らない) は変えない
import type { BlobUploader } from '../atproto/atprotoSyncProvider';
import {
  cacheBlobUrl,
  displayableImageType,
  fetchRemoteBlob,
  getCachedBlobUrl,
  loggedInDid,
  uploadImageBlob,
} from '../atproto/blob';
import { messages } from '../i18n/messages';

/**
 * op の properties に載せる画像の参照。**ATProto の blob ref そのもの**である (設計 D1/D2a)。
 *
 * この形で batch レコードの `ops` に埋めておくと、`ops` が lexicon 上 `unknown` でも
 * PDS はレコード書込時に blob を pin する (S1 で実測)。
 * **`{cid, mimeType}` の 2 キーだけの形にしてはならない** — `@atproto/lexicon` の
 * `ipldToLex` はレキシコン定義を見ずにツリーを歩くので、その形も blob ref と誤認する。
 */
export type ImageBlobRef = {
  $type: 'blob';
  ref: { $link: BlobCid };
  mimeType: MimeType;
  size: number;
};

/** 画像の参照を置く properties のキー (定義は shared の `blob.ts`) */
export { IMAGE_PROPERTY_KEY };

/**
 * 名前空間化する前の画像キー。**読み取りだけ**残す (#137)。
 *
 * projection と reducer は `canonicalProperties` で新名へ寄せるので、そこを通った
 * properties にこの名前は現れない。ここで見るのは、寄せる前の properties を渡され得る
 * 経路 (op を直に読む `imageRefsIn` など) のためである。
 */
const LEGACY_IMAGE_KEY = 'image';

/**
 * 画像の URL を置く properties のキー。`IMAGE_PROPERTY_KEY` (blob 参照) とは別物で、
 * 「外部の URL をそのまま指す」古典的な画像ノードのためのものである。
 * こちらもシステムのプロパティなので名前空間を持つ (#137)。
 */
export const IMAGE_URL_PROPERTY_KEY = `${SYSTEM_PROPERTY_PREFIX}imageUrl`;

// さらに古い形式 (step0 〜 step1 初期) の flat なキー。**読み取りだけ**残す (設計 §7)。
// こちらは 2 キーから 1 構造体への変換なので名前の付け替えでは吸収できず、#137 の
// 対応表にも載せていない
const LEGACY_CID_KEY = 'imageBlobCid';
const LEGACY_MIME_KEY = 'imageBlobMimeType';
/** 旧形式の base64 埋め込み。`ImageNode` の表示互換のためだけに読む (D4 の 4) */
export const LEGACY_DATA_URL_KEY = 'imageDataUrl';

/** 画像かどうかの判定に使う MIME の接頭辞。受け入れ経路が 4 つあるので 1 箇所で持つ */
export const IMAGE_MIME_PREFIX = 'image/';
const BYTES_PER_MIB = 1024 * 1024;
const MIB_FRACTION_DIGITS = 1;

/** blob の実体が置かれている場所。ローカル・PDS のどちらでも同じ識別子で引ける */
export type ImageBlobLocation = {
  cid: BlobCid;
  mimeType: MimeType;
  /**
   * その blob が**どの repo にあるか** (step2 Phase 2 S5)。省くと自分の repo。
   *
   * `cid` と `mimeType` は properties に書かれているが、**これは書かれていない** —
   * op-log から導く (`collectBlobOrigins`)。単一 actor の File では常に省かれる。
   */
  originDid?: Did;
  /**
   * **どの repo かがまだ決められない** (#333, `resolveBlobOrigin` の `awaiting`)。手元に無ければ PDS へ
   * 取りに行かずに `AWAITING_ORIGIN` を返す — 自分の repo に落ちると必ず `Blob not found` になる
   */
  awaitingOrigin?: boolean;
};

/**
 * 解決した画像。`fromCache` が true の URL は**共有キャッシュの持ち物**なので、
 * 受け取った側が `revokeObjectURL` してはならない (他のノードが表示中でも壊れる)。
 */
export type ResolvedImage = { url: string; fromCache: boolean };

/** 由来が決まるまで PDS へ取りに行かなかった (`ImageBlobLocation.awaitingOrigin`)。読み込み中のまま待つ */
export const AWAITING_ORIGIN = { awaiting: true } as const;

/**
 * 大きさの表示。**MiB とバイト数を併記する。**
 *
 * MiB だけだと上限ぎりぎりの画像で「5.0 MiB、上限は 5.0 MiB です」と出てしまい、
 * 同じ値に見えて理由が伝わらない (実機で確認)。
 */
function formatSize(bytes: number): string {
  const mib = (bytes / BYTES_PER_MIB).toFixed(MIB_FRACTION_DIGITS);
  return `${mib} MiB / ${messages().imageErrors.bytes(bytes.toLocaleString('en-US'))}`;
}

export function toImageBlobRef(stored: StoredBlob): ImageBlobRef {
  return {
    $type: 'blob',
    ref: { $link: stored.cid },
    mimeType: stored.mimeType,
    size: stored.size,
  };
}

function isImageBlobRef(value: unknown): value is ImageBlobRef {
  if (typeof value !== 'object' || value === null) return false;
  const ref = value as Record<string, unknown>;
  if (ref.$type !== 'blob' || typeof ref.mimeType !== 'string') return false;
  const link = (ref.ref as Record<string, unknown> | undefined)?.$link;
  return typeof link === 'string' && link.length > 0;
}

/**
 * properties から画像の場所を読む。新形式を優先し、無ければ旧形式の flat なキーを見る。
 *
 * 読み取りは書き込みより緩くしてある (`size` の有無を問わない) — 旧データや他端末が
 * 書いたものを開けなくする理由が無いためである。
 */
export function readImageBlobLocation(
  properties: Record<string, unknown> | undefined,
): ImageBlobLocation | undefined {
  if (!properties) return undefined;

  const ref = properties[IMAGE_PROPERTY_KEY] ?? properties[LEGACY_IMAGE_KEY];
  if (isImageBlobRef(ref)) {
    return { cid: ref.ref.$link, mimeType: ref.mimeType };
  }

  const cid = properties[LEGACY_CID_KEY];
  const mimeType = properties[LEGACY_MIME_KEY];
  if (
    typeof cid === 'string' &&
    cid &&
    typeof mimeType === 'string' &&
    mimeType
  )
    return { cid, mimeType };

  return undefined;
}

/** 参照を `NODE_ADDED` などに載せる properties の形にする */
export function imagePropertiesOf(ref: ImageBlobRef): Record<string, unknown> {
  return { [IMAGE_PROPERTY_KEY]: ref };
}

/**
 * 既存ノードの画像を差し替えたあとの properties を作る (ANA-117 / S6)。
 *
 * **差分ではなく置き換え後の全体を返す。** `NODE_PROPERTIES_CHANGED` の from/to は
 * 置き換え後の**全体**を載せる契約である (レビュー R4)。統一 op はキー単位に割られるが
 * (`node.setProperty`, #208)、その差分は from/to の差から採るので、ここが部分的な
 * properties を返すと「載っていないキー = 削除された」と読まれて他の properties が消える。
 *
 * **旧形式の画像キーは落とす。** 新しい画像が古いものを置き換えるので残す意味が無く、
 * とりわけ `imageDataUrl` (base64) を持ち回すと、差し替えのたびに base64 が新しい op へ
 * 載り直してレコード上限 (約 1 MB) に当たる — S3 で止めたことがここで復活してしまう。
 * 画像以外の properties (`imageUrl` など) はそのまま残す。
 */
export function replaceImageProperties(
  existing: Record<string, unknown> | undefined,
  ref: ImageBlobRef,
): Record<string, unknown> {
  const next = { ...existing };
  delete next[LEGACY_IMAGE_KEY];
  delete next[LEGACY_CID_KEY];
  delete next[LEGACY_MIME_KEY];
  delete next[LEGACY_DATA_URL_KEY];
  return { ...next, ...imagePropertiesOf(ref) };
}

/**
 * `data:` URL を `Blob` に戻す。読めない形なら `undefined`。
 *
 * 旧形式の `imageDataUrl` を blob へ移すためだけに使う (新規に作ることはない)。
 */
function parseImageDataUrl(dataUrl: string): Blob | undefined {
  const match = /^data:([^;,]+);base64,(.*)$/s.exec(dataUrl);
  if (!match) return undefined;
  const [, mimeType, base64] = match;
  try {
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
    return new Blob([bytes], { type: mimeType });
  } catch {
    // 壊れた base64。呼び出し元は「画像が無い」として扱う
    return undefined;
  }
}

export type MigrateLegacyImageDeps = { save?: typeof saveImageBlob };

/**
 * op に載せてよい形へ直す。**`imageDataUrl` (base64) を blob 参照へ移す。**
 *
 * op に base64 を載せてはならない (レコード上限 約 1 MB に当たる) が, 単に落とすと
 * 旧データのノードでは**画像そのものが失われる** — 旧形式には blob 参照が無いので
 * 復元する手掛かりが消える。そこで**触ったノードだけ**その場で移行する。
 * 設計 §7 の非目標は「旧データの**一括**移行」なので, これとは両立する
 * (`deepse/reports/review_2026-08-11_ana116-image.md` R3)。
 *
 * 移行しても実体はローカル blob ストアに入るだけで PDS は触らない (D5 のまま)。
 * cid はバイト列から決まるので, 旧形式が指していた cid と一致する。
 *
 * base64 が読めない場合は落とすだけにする — 表示できない値を op へ運ぶ理由が無い。
 */
export async function migrateLegacyImageProperties(
  properties: Record<string, unknown> | undefined,
  deps: MigrateLegacyImageDeps = {},
): Promise<Record<string, unknown>> {
  const next = { ...properties };
  const dataUrl = next[LEGACY_DATA_URL_KEY];
  if (typeof dataUrl !== 'string' || !dataUrl) return next;

  delete next[LEGACY_DATA_URL_KEY];
  // 新形式が既にあるなら base64 は表示にも使われない (D4 の解決順序)。捨てるだけでよい
  if (
    isImageBlobRef(next[IMAGE_PROPERTY_KEY]) ||
    isImageBlobRef(next[LEGACY_IMAGE_KEY])
  )
    return next;

  const source = parseImageDataUrl(dataUrl);
  if (!source) return next;

  const ref = await (deps.save ?? saveImageBlob)(source);
  return { ...next, ...imagePropertiesOf(ref) };
}

/**
 * 画像差し替えの `NODE_PROPERTIES_CHANGED` に載せる from / to。
 *
 * `from` は**差し替え前の全体**である。undo (`invertEvent`) は from と to を入れ替える
 * だけなので、片方が差分だと元に戻したときに properties が欠ける。
 *
 * **from も移行後の形にする。** 旧形式のまま載せると undo の op に base64 が乗り,
 * 落とすだけにすると undo で画像が失われる。移行した参照を両側に載せれば,
 * op-log に base64 は入らず undo でも画像が戻る。
 */
export async function imagePropertiesChange(
  existing: Record<string, unknown> | undefined,
  ref: ImageBlobRef,
  deps: MigrateLegacyImageDeps = {},
): Promise<{ from: Record<string, unknown>; to: Record<string, unknown> }> {
  const migrated = await migrateLegacyImageProperties(existing, deps);
  return { from: { ...migrated }, to: replaceImageProperties(migrated, ref) };
}

export type SaveImageDeps = {
  put: typeof putBlob;
  cache: typeof cacheBlobUrl;
};

const defaultSaveDeps: SaveImageDeps = { put: putBlob, cache: cacheBlobUrl };

/**
 * 画像をローカル blob ストアへ保存し、op に載せる参照を返す。
 *
 * **PDS は触らない** (設計 D5)。未ログインでも画像を使えることが要件であり、
 * PDS への `uploadBlob` は batch を push する経路の前段で行う (S5)。
 * blob CID はバイト列から決まるので、ここで作った参照は後から書き換えずに push できる。
 *
 * 失敗はユーザーに見せる前提の日本語メッセージで投げる — 旧実装のように
 * `console.error` で握り潰すと「落としたのに何も起きない」ように見える (設計 D7)。
 */
export async function saveImageBlob(
  source: Blob,
  deps: SaveImageDeps = defaultSaveDeps,
): Promise<ImageBlobRef> {
  const mimeType = source.type;
  if (!mimeType.startsWith(IMAGE_MIME_PREFIX)) {
    throw new Error(
      messages().imageErrors.notImage(
        mimeType || messages().imageErrors.unknownType,
      ),
    );
  }
  // 読み込む前に弾く。上限は PDS の実測値で、超えたものは送信時 (S5) に必ず失敗する
  if (source.size > MAX_BLOB_SIZE) {
    throw new Error(
      messages().imageErrors.tooLarge(
        formatSize(source.size),
        formatSize(MAX_BLOB_SIZE),
      ),
    );
  }

  const bytes = new Uint8Array(await source.arrayBuffer());
  const stored = await deps.put(bytes, mimeType);
  // 保存直後は GET せずに表示できるようにしておく (解決順序の 1)
  deps.cache(stored.cid, bytes, stored.mimeType);
  return toImageBlobRef(stored);
}

export type ResolveImageDeps = {
  cached: typeof getCachedBlobUrl;
  local: typeof fetchBlob;
  remote: typeof fetchRemoteBlob;
  put: typeof putBlob;
  did: typeof loggedInDid;
};

const defaultResolveDeps: ResolveImageDeps = {
  cached: getCachedBlobUrl,
  local: fetchBlob,
  remote: fetchRemoteBlob,
  put: putBlob,
  did: loggedInDid,
};

/** 表示用の Blob URL。**型は `displayableImageType` を通す** */
function displayUrl(blob: Blob, mimeType: string): string {
  return URL.createObjectURL(
    new Blob([blob], { type: displayableImageType(mimeType) }),
  );
}

/**
 * 画像の実体を表示できる URL に解決する (設計 D4 の 1〜3)。
 *
 * どこにも無ければ `undefined` を返す。呼び出し元はそこで旧データの `imageDataUrl` /
 * `imageUrl` (4〜5) へ落ちる — 「無い」は他端末が作った画像で普通に起こるので、
 * 例外にはしない。
 */
export async function resolveImageUrl(
  location: ImageBlobLocation,
  deps: ResolveImageDeps = defaultResolveDeps,
): Promise<ResolvedImage | typeof AWAITING_ORIGIN | undefined> {
  // 1. アップロード直後のメモリキャッシュ
  const cached = deps.cached(location.cid);
  if (cached) return { url: cached, fromCache: true };

  // 2. ローカル blob ストア (daemon)。ここで取れれば PDS もログインも要らない
  const local = await deps.local(location.cid);
  if (local)
    return { url: displayUrl(local, location.mimeType), fromCache: false };

  // 3. PDS。**引きに行く先は由来の DID** である (step2 Phase 2 S5)。他 actor が貼った画像は
  //    自分の repo には無い。由来が分からなければ自分に落ちる — 単一 actor の File はすべてこれである。
  //    由来が分かっていれば**ログインしていなくても引く** (#432 読むだけの画面)。`getBlob` は誰でも読める。
  //    由来も自分も無ければ触らない。未ログインで `currentDid()` を呼ぶと throw して表示が止まる
  //    (旧 ImageNode の不具合)
  const own = deps.did();
  const from = location.originDid ?? own;
  if (!from) return undefined;
  if (location.awaitingOrigin) return AWAITING_ORIGIN;

  const remote = await deps.remote(from, location.cid, location.mimeType);
  // ローカルへ書き戻す: 次回以降は PDS を触らずに、オフラインでも表示できる。
  // content-addressed で冪等なので安全であり、失敗しても表示は妨げない (best effort)。
  // ログインしていなければ書き戻さない — 読むだけの画面は手元に何も残さない (#432 Q3)
  if (own)
    void remote
      .arrayBuffer()
      .then((buf) => deps.put(new Uint8Array(buf), location.mimeType))
      .catch(() => {});
  return { url: displayUrl(remote, location.mimeType), fromCache: false };
}

// --- PDS への送り出し (ANA-116 S5) ---

/**
 * op 列が参照している画像 blob を集める (重複は cid で畳む)。
 *
 * **blob ref を持つ形式だけを集める** (新名 `app.conversensus.image` と、名前空間化
 * する前の `image` の両方)。さらに古い flat 形式
 * (`imageBlobCid`) は PDS から見ればただの文字列で pin の対象にならないので、
 * 送信前に upload する意味が無い (旧経路は作成時に upload 済でもある)。
 */
export function collectImageBlobRefs(ops: readonly Op[]): ImageBlobRef[] {
  const byCid = new Map<BlobCid, ImageBlobRef>();
  for (const op of ops) {
    for (const ref of imageRefsIn(op)) byCid.set(ref.ref.$link, ref);
  }
  return [...byCid.values()];
}

/**
 * 1 つの op が載せている画像参照。properties を丸ごと持つ op (`node.add` など) と、
 * プロパティ 1 つだけを持つ op (`node.setProperty`, ANA-208) の両方を見る。
 */
function imageRefsIn(op: Op): ImageBlobRef[] {
  const value =
    op.kind === 'node.setProperty' || op.kind === 'edge.setProperty'
      ? isImageName(op.name)
        ? op.value
        : undefined
      : 'properties' in op
        ? (op.properties?.[IMAGE_PROPERTY_KEY] ??
          op.properties?.[LEGACY_IMAGE_KEY])
        : undefined;
  return isImageBlobRef(value) ? [value] : [];
}

/**
 * 画像を指すプロパティ名か。**op を直に読むので新旧の両方を見る** (#137) —
 * 取り逃すと、旧名で書かれた画像が PDS へ送る前の upload から漏れて pin されない。
 */
function isImageName(name: string): boolean {
  return name === IMAGE_PROPERTY_KEY || name === LEGACY_IMAGE_KEY;
}

export type UploadImageBlobDeps = {
  local: typeof fetchBlob;
  upload: typeof uploadImageBlob;
};

const defaultUploadDeps: UploadImageBlobDeps = {
  local: fetchBlob,
  upload: uploadImageBlob,
};

/**
 * op が参照する画像 blob を **PDS へ先に上げる**関数を作る (設計 D5)。
 *
 * **順序が要件である。** blob を上げる前に blob ref を含むレコードを書こうとすると
 * PDS は `Could not find blob: <cid>` で拒否する (S1 で実測)。壊れたレコードが
 * できるより安全だが、順序を間違えるとその batch は再送し続けて outbox に詰まる。
 *
 * 上げ済みの cid をセッション内で覚える。ログイン単位で作り直す前提なので
 * (`useRemoteSyncQueue` が session ごとに provider ごと作り直す)、別 repo の
 * 上げ済みを引き継ぐことはない。
 *
 * **上げられなかった cid は `unavailable` で返す** (レビュー D2)。呼び出し側
 * (`AtprotoSyncProvider.pushRemote`) はそれを参照する batch を送らずに飛ばせるので、
 * 解決できない画像 1 つが他の batch の送信を止めずに済む。
 * 上げ済みの記憶は成功した cid だけなので、後から実体が届けば次回そのまま上がる。
 */
export function createPdsBlobUploader(
  deps: UploadImageBlobDeps = defaultUploadDeps,
): BlobUploader {
  const uploaded = new Set<BlobCid>();

  return async function uploadImageBlobsForOps(ops) {
    const unavailable: BlobCid[] = [];
    for (const ref of collectImageBlobRefs(ops)) {
      const cid = ref.ref.$link;
      if (uploaded.has(cid)) continue;

      const bytes = await deps.local(cid);
      if (!bytes) {
        // ローカルに実体が無い = この端末では上げられない。**数えずに黙って
        // 進む**のではなく呼び出し側へ返す: PDS に既にあれば書けるが、それを
        // ここでは判別できないので、送らない側に倒す判断は呼び出し側に委ねる
        console.warn(
          `[image] blob ${cid} is not in the local store; skipping upload. ` +
            'The record push will be skipped unless the PDS already has it.',
        );
        unavailable.push(cid);
        continue;
      }

      const stored = await deps.upload(
        new Uint8Array(await bytes.arrayBuffer()),
        ref.mimeType,
      );
      // CID はバイト列から決まる (S1 U2) ので、食い違いは「別の実体を上げた」ことを
      // 意味する。そのまま進むと参照先が pin されないレコードができるので止める
      if (stored.cid !== cid) {
        throw new Error(
          `Uploaded blob CID mismatch: expected ${cid}, PDS returned ${stored.cid}`,
        );
      }
      uploaded.add(cid);
    }
    return { unavailable };
  };
}
