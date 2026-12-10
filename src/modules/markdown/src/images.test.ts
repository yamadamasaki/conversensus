import { describe, expect, test } from 'bun:test';
import {
  IMAGE_URL_PROPERTY_KEY,
  imagePropertiesOf,
} from '@conversensus/client/src/images/imageBlob';
import {
  type GraphNode,
  IMAGE_NODE_TYPE,
  type NodeId,
} from '@conversensus/shared';
import { imageAssetOf, imageUrlOf } from './images';

function imageNode(properties: Record<string, unknown>): GraphNode {
  return {
    id: 'img' as NodeId,
    content: '図',
    nodeType: IMAGE_NODE_TYPE,
    properties,
  };
}

function blob(cid: string, mimeType: string) {
  return imagePropertiesOf({
    $type: 'blob',
    ref: { $link: cid },
    mimeType,
    size: 1,
  });
}

describe('imageAssetOf', () => {
  test('ラスタ形式の blob は images/<CID>.<拡張子> に書く', () => {
    expect(imageAssetOf(imageNode(blob('bafkreiabc', 'image/png')))).toEqual({
      cid: 'bafkreiabc',
      mimeType: 'image/png',
      path: 'images/bafkreiabc.png',
    });
    expect(imageAssetOf(imageNode(blob('bafy', 'IMAGE/JPEG')))?.path).toBe(
      'images/bafy.jpg',
    );
  });

  test('古い flat な形 (imageBlobCid・imageBlobMimeType) も読む', () => {
    expect(
      imageAssetOf(
        imageNode({ imageBlobCid: 'bafy', imageBlobMimeType: 'image/webp' }),
      )?.path,
    ).toBe('images/bafy.webp');
  });

  test('🔴 SVG など表示できるラスタ形式でない型は書かない (他の参加者が書いた MIME)', () => {
    expect(
      imageAssetOf(imageNode(blob('bafy', 'image/svg+xml'))),
    ).toBeUndefined();
    expect(imageAssetOf(imageNode(blob('bafy', 'text/html')))).toBeUndefined();
  });

  test('🔴 CID が英数字だけでなければ書かない (書き出す先の外へ出させない)', () => {
    expect(
      imageAssetOf(imageNode(blob('../../etc/x', 'image/png'))),
    ).toBeUndefined();
    expect(imageAssetOf(imageNode(blob('a/b', 'image/png')))).toBeUndefined();
  });

  test('image node でない・blob が無いなら undefined', () => {
    const { nodeType: _, ...plain } = imageNode(blob('bafy', 'image/png'));
    expect(imageAssetOf(plain)).toBeUndefined();
    expect(imageAssetOf(imageNode({}))).toBeUndefined();
  });
});

describe('imageUrlOf', () => {
  test('書き出す画像は相対 path、無ければ外の http(s) の URL', () => {
    expect(imageUrlOf(imageNode(blob('bafy', 'image/gif')))).toBe(
      'images/bafy.gif',
    );
    expect(
      imageUrlOf(
        imageNode({ [IMAGE_URL_PROPERTY_KEY]: 'https://example.com/a.png' }),
      ),
    ).toBe('https://example.com/a.png');
  });

  test('🔴 http(s) でない URL (javascript: など) は使わない', () => {
    expect(
      imageUrlOf(
        imageNode({ [IMAGE_URL_PROPERTY_KEY]: 'javascript:alert(1)' }),
      ),
    ).toBeUndefined();
  });
});
