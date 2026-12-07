/**
 * agent が置く画像の検め (#431)
 *
 * `add_image_node`・`set_node_image` は**手元のファイルのパス**を受け取る。File の本文は他の参加者が書いた
 * データなので、その中の指示に乗せられて、画像でないファイル (鍵・設定など) を公開の PDS へ上げる経路に
 * なりうる。そこで、型を**拡張子ではなく先頭のバイト**で決め、表示できる画像 (png・jpeg・gif・webp) で
 * なければ断る。SVG は受けない — 画面が表示しない型である (security review M3、`displayableImageType`)。
 *
 * ここは純粋な関数で、ファイルを読むのは呼ぶ側 (`Headless`) である。
 */

import { MAX_BLOB_SIZE, type MimeType } from '@conversensus/shared';

/** 受け付ける画像の型と、その先頭のバイト */
const SIGNATURES: readonly {
  mimeType: MimeType;
  matches: (bytes: Uint8Array) => boolean;
}[] = [
  {
    mimeType: 'image/png' as MimeType,
    matches: (b) =>
      startsWith(b, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  },
  {
    mimeType: 'image/jpeg' as MimeType,
    matches: (b) => startsWith(b, [0xff, 0xd8, 0xff]),
  },
  {
    mimeType: 'image/gif' as MimeType,
    matches: (b) => ascii(b, 0, 'GIF87a') || ascii(b, 0, 'GIF89a'),
  },
  {
    mimeType: 'image/webp' as MimeType,
    matches: (b) => ascii(b, 0, 'RIFF') && ascii(b, 8, 'WEBP'),
  },
];

function startsWith(bytes: Uint8Array, prefix: readonly number[]): boolean {
  return prefix.every((value, i) => bytes[i] === value);
}

function ascii(bytes: Uint8Array, offset: number, text: string): boolean {
  return [...text].every((c, i) => bytes[offset + i] === c.charCodeAt(0));
}

/** 先頭のバイトから画像の型を決める。受け付ける型でなければ undefined */
export function sniffImageType(bytes: Uint8Array): MimeType | undefined {
  return SIGNATURES.find((s) => s.matches(bytes))?.mimeType;
}

/** 受け付けない理由。agent に返す */
export class ImageFileError extends Error {}

/**
 * 画像として受け付けられるかを検め、型を返す。大きさは読む前にも見られるよう `size` を別に受ける
 * (呼ぶ側は、上限を超えるファイルを読まずに断れる)
 */
export function checkImageSize(size: number): void {
  if (size === 0) throw new ImageFileError('画像のファイルが空');
  if (size > MAX_BLOB_SIZE) {
    throw new ImageFileError(
      `画像が大きすぎる (${size} バイト、上限 ${MAX_BLOB_SIZE} バイト)`,
    );
  }
}

/** 読んだバイト列を検め、型を返す */
export function checkImageBytes(bytes: Uint8Array): MimeType {
  checkImageSize(bytes.byteLength);
  const mimeType = sniffImageType(bytes);
  if (!mimeType) {
    throw new ImageFileError(
      '画像として読めない。受け付けるのは png・jpeg・gif・webp だけ (SVG は表示しないので受けない。PNG にする)',
    );
  }
  return mimeType;
}
