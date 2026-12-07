import { describe, expect, test } from 'bun:test';
import { MAX_BLOB_SIZE } from '@conversensus/shared';
import fc from 'fast-check';
import {
  checkImageBytes,
  checkImageSize,
  ImageFileError,
  sniffImageType,
} from './imageFile';

const bytes = (...values: number[]) => new Uint8Array(values);
const text = (s: string) => new TextEncoder().encode(s);
const concat = (...parts: Uint8Array[]) =>
  new Uint8Array(parts.flatMap((p) => [...p]));

/** 受け付ける型ごとの先頭のバイト */
const HEADS: readonly [string, Uint8Array][] = [
  ['image/png', bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)],
  ['image/jpeg', bytes(0xff, 0xd8, 0xff)],
  ['image/gif', text('GIF89a')],
  ['image/gif', text('GIF87a')],
  ['image/webp', concat(text('RIFF'), bytes(0, 0, 0, 0), text('WEBP'))],
];

describe('sniffImageType', () => {
  test.each(HEADS)('%s の先頭のバイトなら、その型', (mimeType, head) => {
    expect(sniffImageType(concat(head, bytes(1, 2, 3)))).toBe(
      mimeType as never,
    );
  });

  test('🔴 拡張子や中身の見た目でなく先頭のバイトで決める: SVG・テキスト・鍵は画像でない', () => {
    // パスを受け取る道具なので、画像でないファイルを公開の PDS へ上げる経路を塞ぐ
    expect(
      sniffImageType(text('<svg xmlns="http://www.w3.org/2000/svg"/>')),
    ).toBe(undefined);
    expect(sniffImageType(text('-----BEGIN OPENSSH PRIVATE KEY-----'))).toBe(
      undefined,
    );
    expect(sniffImageType(text('RIFF....WAVE'))).toBeUndefined();
    expect(sniffImageType(bytes())).toBeUndefined();
  });

  /** 受け付ける型の先頭のバイトの、最初の 1 バイト (png・jpeg・gif・webp) */
  const FIRST_BYTES = new Set(HEADS.map(([, head]) => head[0]));

  test('∀ バイト列. 受け付ける型の先頭を付ければその型、どの先頭とも始まりが違えば undefined', () => {
    fc.assert(
      fc.property(fc.uint8Array({ maxLength: 16 }), (tail) => {
        for (const [mimeType, head] of HEADS) {
          expect(sniffImageType(concat(head, tail))).toBe(mimeType as never);
        }
        if (!FIRST_BYTES.has(tail[0])) {
          expect(sniffImageType(tail)).toBeUndefined();
        }
      }),
    );
  });
});

describe('checkImageSize / checkImageBytes', () => {
  test('空と上限を超えるものは断る。上限ちょうどは受ける', () => {
    expect(() => checkImageSize(0)).toThrow(ImageFileError);
    expect(() => checkImageSize(MAX_BLOB_SIZE + 1)).toThrow(/大きすぎる/);
    expect(() => checkImageSize(MAX_BLOB_SIZE)).not.toThrow();
  });

  test('画像なら型を返し、画像でなければ理由 (受け付ける型と、SVG を PNG にすること) を添えて断る', () => {
    expect(checkImageBytes(concat(HEADS[0]?.[1] ?? bytes(), bytes(0)))).toBe(
      'image/png' as never,
    );
    expect(() => checkImageBytes(text('<svg/>'))).toThrow(/PNG にする/);
  });
});
