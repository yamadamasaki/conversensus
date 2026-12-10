/**
 * 文書に載せる画像 (#348 M4 の残り)
 *
 * image node の画像は blob (CID) で持たれている。文書と一緒に `images/<CID>.<拡張子>` へ書き出し、文書からは
 * その相対 path で指す。CID は中身から決まるので、同じ画像は何度書いても同じファイルになる。
 *
 * - 書き出すのは表示できるラスタ形式だけ (`EXTENSION_OF`)。それ以外の型は画像にせず段落のまま —
 *   MIME は他の参加者が書いた property なので、SVG (script を持てる) などを文書のサイトに置かない
 * - CID も他の参加者が書いた値なので、形を検めてから path にする (`../` を混ぜて書き出す先を外させない)
 * - blob を持たず外の URL (`app.conversensus.imageUrl`) を指す古い画像は、http(s) ならその URL のまま
 */

import {
  IMAGE_URL_PROPERTY_KEY,
  readImageBlobLocation,
} from '@conversensus/client/src/images/imageBlob';
import {
  type BlobCid,
  type GraphNode,
  IMAGE_NODE_TYPE,
  type MimeType,
} from '@conversensus/shared';

/** 画像を書き出すディレクトリ (文書のディレクトリからの相対) */
export const IMAGE_DIR = 'images';

/** 書き出す画像の型と拡張子 */
const EXTENSION_OF: Readonly<Record<string, string>> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/gif': 'gif',
  'image/webp': 'webp',
};

/** CID の形 (multibase の base32 / base58btc)。path に使うので、英数字以外を含むものは断る */
const CID_SHAPE = /^[A-Za-z0-9]+$/;
const EXTERNAL_URL = /^https?:\/\//;

/** 書き出す画像の 1 つ */
export type ImageAsset = {
  cid: BlobCid;
  mimeType: MimeType;
  /** 文書のディレクトリからの相対 path (`images/<CID>.<拡張子>`) */
  path: string;
};

/** image node の画像を書き出すなら、その中身。書き出せない (blob が無い・型が違う・CID の形が変) なら undefined */
export function imageAssetOf(node: GraphNode): ImageAsset | undefined {
  if (node.nodeType !== IMAGE_NODE_TYPE) return undefined;
  const location = readImageBlobLocation(node.properties);
  if (!location || !CID_SHAPE.test(location.cid)) return undefined;
  const extension = EXTENSION_OF[location.mimeType.toLowerCase()];
  if (extension === undefined) return undefined;
  return {
    cid: location.cid,
    mimeType: location.mimeType,
    path: `${IMAGE_DIR}/${location.cid}.${extension}`,
  };
}

/** 文書から画像を指す URL: 書き出す画像の相対 path、無ければ外の http(s) の URL */
export function imageUrlOf(node: GraphNode): string | undefined {
  const asset = imageAssetOf(node);
  if (asset) return asset.path;
  if (node.nodeType !== IMAGE_NODE_TYPE) return undefined;
  const url = node.properties?.[IMAGE_URL_PROPERTY_KEY];
  return typeof url === 'string' && EXTERNAL_URL.test(url) ? url : undefined;
}
