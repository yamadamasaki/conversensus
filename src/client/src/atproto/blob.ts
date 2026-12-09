import type { Did } from '@conversensus/shared';
import { agentToRead, currentDid, getAgent } from './client';

/**
 * 表示してよい画像の形式 (security review M3)。**他人が書いた property が MIME を決める**ので、
 * そのまま Blob の type にすると、同じ origin の `blob:` URL に text/html や SVG (script を
 * 持てる) を作れる。`<img>` の中では動かないが、「画像を新しいタブで開く」で app の origin の
 * 文書として開かれうる。ラスタ形式だけを表示し、それ以外は中身を解釈させない型にする
 */
const DISPLAYABLE_IMAGE_TYPES: ReadonlySet<string> = new Set([
  'image/png',
  'image/jpeg',
  'image/gif',
  'image/webp',
]);
const OPAQUE_TYPE = 'application/octet-stream';

/** 表示に使う型。ラスタ形式でなければ中身を解釈させない型にする */
export function displayableImageType(mimeType: string): string {
  return DISPLAYABLE_IMAGE_TYPES.has(mimeType.toLowerCase())
    ? mimeType.toLowerCase()
    : OPAQUE_TYPE;
}

/**
 * `uploadBlob` の戻り値を畳んだ形。**op に載せる blob ref とは別物である** —
 * あちらは `{$type:'blob', ref:{$link}, …}` で, 名前を揃えると取り違える。
 *
 * とりわけ `{cid, mimeType}` の 2 キーの形は `@atproto/lexicon` の `ipldToLex` が
 * blob ref と誤認するので, **この形を op の properties へ置いてはならない**
 * (`images/imageBlob.ts` の `ImageBlobRef` を使う)。
 */
type UploadedBlob = {
  cid: string;
  mimeType: string;
  size: number;
};

export async function uploadImageBlob(
  bytes: Uint8Array,
  mimeType: string,
): Promise<UploadedBlob> {
  const res = await getAgent().api.com.atproto.repo.uploadBlob(bytes, {
    encoding: mimeType,
  });
  if (!res.success) {
    throw new Error('Blob upload failed');
  }
  const blob = res.data.blob;
  // ref は multiformats CID オブジェクト。toString() で文字列表現を取得する
  const cid = (blob.ref as { toString?: () => string }).toString?.() ?? '';
  return {
    cid,
    mimeType: blob.mimeType,
    size: blob.size as number,
  };
}

/**
 * 保存直後の画像を即時表示するためのキャッシュ (cid → Object URL)。
 *
 * **セッション中は捨てない。** content-addressed なので中身が古くなることは無く、
 * 表示中のノードがどれかをここでは知りようがないため (共有キャッシュの URL を
 * revoke すると、それを使っている別のノードの画像が壊れる)。
 * 上限を設けるなら「表示中の参照数」を持つ必要があり、それは別の設計になる。
 */
const imageCache = new Map<string, string>();

export function cacheBlobUrl(cid: string, bytes: Uint8Array, mimeType: string) {
  // **既にあるなら作り直さない。** cid が同じなら中身も同じなので新しい URL に
  // する意味が無く、作り直すと古い方が孤児になる (差し替えが日常操作になった
  // ANA-117 以降、画像を受け入れるたびに 1 つずつ増えていた)。
  // ここで古い方を revoke するのも誤り — 表示中の別ノードがその URL を使っている
  if (imageCache.has(cid)) return;
  // bytes のコピーを作成（元の ArrayBuffer が uploadBlob で消費される可能性があるため）
  const copy = bytes.slice();
  // 表示用の型に絞る (security review M3, `displayableImageType`)
  const url = URL.createObjectURL(
    new Blob([copy], { type: displayableImageType(mimeType) }),
  );
  imageCache.set(cid, url);
}

export function getCachedBlobUrl(cid: string): string | undefined {
  return imageCache.get(cid);
}

/**
 * PDS から blob の実体を取る (ANA-116 S3)。
 *
 * **URL ではなく `Blob` を返す。** 呼び出し元 (`images/imageBlob.ts`) が中身を
 * ローカル blob ストアへ書き戻せるようにするためである — URL だけ渡されると
 * 書き戻しのために取り直す羽目になる。
 */
export async function fetchRemoteBlob(
  did: Did,
  cid: string,
  mimeType: string,
): Promise<Blob> {
  // **他の経路へは落ちない** (#333)。以前は PDS の `/blob/<did>/<cid>` を試していたが、
  // そういう endpoint は PDS に無く (常に 404)、PDS の URL が `/` で終わると `//blob/` にも
  // なっていた。由来の誤りなどの本当の原因を 404 で隠すだけだった
  // 他の PDS の blob は、その DID の PDS から取る (#342 R1)
  const reader = await agentToRead(did);
  const res = await reader.api.com.atproto.sync.getBlob({ did, cid });
  if (!res.success) {
    throw new Error(`Failed to resolve blob ${cid} from ${did}`);
  }
  return new Blob([res.data], { type: mimeType });
}

/**
 * ログイン中なら DID を、未ログインなら `undefined` を返す。
 *
 * **記憶してはならない** — ログイン状態は実行中に変わる。ANA-116 で撤去した
 * `isBlobUploadEnabled` は初回の結果をキャッシュしており、未ログインで起動した
 * セッションではログイン後も false のままだった。
 */
export function loggedInDid(): Did | undefined {
  try {
    return currentDid();
  } catch {
    return undefined;
  }
}
