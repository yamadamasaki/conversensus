import { describe, expect, test } from 'bun:test';
import type { FileId, FolderId } from '@conversensus/shared';
import fc from 'fast-check';
import type { FolderNode } from './folderTree';
import {
  DEFAULT_TREE_ORDER,
  orderItems,
  orderTree,
  parseTreeOrder,
  serializeTreeOrder,
  TREE_ORDER_DIRECTIONS,
  TREE_ORDER_KEYS,
  type TreeOrder,
} from './treeOrder';

type Item = { name: string; createdAt?: string };
const byName = { name: (i: Item) => i.name };
const byNameAndCreated = {
  name: (i: Item) => i.name,
  createdAt: (i: Item) => i.createdAt ?? '',
};
const names = (items: Item[]) => items.map((i) => i.name);

describe('orderItems: 例', () => {
  // 作った順 = 配列の順
  const sheets: Item[] = [
    { name: 'Sheet 10' },
    { name: 'b' },
    { name: 'Sheet 2' },
    { name: 'A' },
  ];

  test('作成日時を持たない項目 (File・Sheet) の作成順は、今の並び (昇順) とその逆 (降順)', () => {
    expect(
      names(orderItems(sheets, { key: 'created', direction: 'asc' }, byName)),
    ).toEqual(['Sheet 10', 'b', 'Sheet 2', 'A']);
    expect(
      names(orderItems(sheets, { key: 'created', direction: 'desc' }, byName)),
    ).toEqual(['A', 'Sheet 2', 'b', 'Sheet 10']);
  });

  test('名前順は大文字・小文字を区別せず、数字は数として比べる', () => {
    expect(
      names(orderItems(sheets, { key: 'name', direction: 'asc' }, byName)),
    ).toEqual(['A', 'b', 'Sheet 2', 'Sheet 10']);
    expect(
      names(orderItems(sheets, { key: 'name', direction: 'desc' }, byName)),
    ).toEqual(['Sheet 10', 'Sheet 2', 'b', 'A']);
  });

  test('作成日時を持つ項目 (Folder) は作成日時で並べる', () => {
    const folders: Item[] = [
      { name: 'x', createdAt: '2026-12-03T00:00:00Z' },
      { name: 'y', createdAt: '2026-12-01T00:00:00Z' },
      { name: 'z', createdAt: '2026-12-02T00:00:00Z' },
    ];
    expect(
      names(
        orderItems(
          folders,
          { key: 'created', direction: 'asc' },
          byNameAndCreated,
        ),
      ),
    ).toEqual(['y', 'z', 'x']);
  });

  test('同じ名前どうしは、降順でも元の並びを保つ', () => {
    const same: Item[] = [
      { name: 'a', createdAt: '1' },
      { name: 'a', createdAt: '2' },
    ];
    const out = orderItems(
      same,
      { key: 'name', direction: 'desc' },
      byNameAndCreated,
    );
    expect(out.map((i) => i.createdAt)).toEqual(['1', '2']);
  });
});

describe('orderItems: 性質', () => {
  const order = fc.record({
    key: fc.constantFrom(...TREE_ORDER_KEYS),
    direction: fc.constantFrom(...TREE_ORDER_DIRECTIONS),
  });
  // 名前は小さなプールから引く。広いと同じ名前を引かず、同順位の扱いを試せない
  const items = fc.array(
    fc.record({ name: fc.constantFrom('a', 'B', 'c 2', 'c 10', 'D') }),
    { maxLength: 8 },
  );

  test('並べ替えは項目を足しも欠きもしない (同じ項目の並べ替え)', () => {
    fc.assert(
      fc.property(items, order, (xs, o) => {
        const out = orderItems(xs, o, byName);
        return out.length === xs.length && xs.every((x) => out.includes(x));
      }),
    );
  });

  test('名前順は冪等: 並べた結果をもう一度並べても変わらない', () => {
    fc.assert(
      fc.property(
        items,
        fc.constantFrom(...TREE_ORDER_DIRECTIONS),
        (xs, direction) => {
          const o: TreeOrder = { key: 'name', direction };
          const once = orderItems(xs, o, byName);
          const twice = orderItems(once, o, byName);
          return twice.every((x, i) => x === once[i]);
        },
      ),
    );
  });

  // 作成日時を持たない項目の作成順は「渡された並びの位置」なので冪等ではない
  // (降順を 2 度かけると元に戻る。性質のテストが見つけた反例)。
  // そのため並べ替えは**毎回、元の並び (作った順) から**作る (Sidebar は描くたびに元から並べる)
  test('作成日時を持たない項目の作成順の降順は、昇順のちょうど逆', () => {
    fc.assert(
      fc.property(items, (xs) => {
        const asc = orderItems(
          xs,
          { key: 'created', direction: 'asc' },
          byName,
        );
        const desc = orderItems(
          xs,
          { key: 'created', direction: 'desc' },
          byName,
        );
        return desc.every((x, i) => x === asc[asc.length - 1 - i]);
      }),
    );
  });
});

describe('orderTree', () => {
  const folder = (
    id: string,
    name: string,
    createdAt: string,
    folders: FolderNode[],
    files: string[],
  ): FolderNode => ({
    folder: { id: id as FolderId, name, createdAt },
    name,
    folders,
    files: files as FileId[],
  });
  const fileNames: Record<string, string> = {
    f1: 'zeta',
    f2: 'alpha',
    f3: 'mu',
  };
  const tree = {
    folders: [
      folder(
        'A',
        'Beta',
        '2026-12-01',
        [
          folder('A2', 'z-inner', '2026-12-02', [], []),
          folder('A1', 'a-inner', '2026-12-03', [], []),
        ],
        ['f1', 'f2'],
      ),
      folder('B', 'Alpha', '2026-12-02', [], []),
    ],
    files: ['f3', 'f1'] as FileId[],
  };
  const nameOf = (id: FileId) => fileNames[id] ?? '';

  test('名前の昇順は、入れ子の Folder と File にも同じように当たる', () => {
    const out = orderTree(tree, { key: 'name', direction: 'asc' }, nameOf);
    expect(out.folders.map((f) => f.name)).toEqual(['Alpha', 'Beta']);
    const beta = out.folders[1];
    expect(beta?.folders.map((f) => f.name)).toEqual(['a-inner', 'z-inner']);
    expect(beta?.files).toEqual(['f2', 'f1'] as FileId[]);
    expect(out.files).toEqual(['f3', 'f1'] as FileId[]);
  });

  test('作成順の降順: Folder は作成日時の新しい方から、File は今の並びの逆', () => {
    const out = orderTree(tree, { key: 'created', direction: 'desc' }, nameOf);
    expect(out.folders.map((f) => f.name)).toEqual(['Alpha', 'Beta']);
    expect(out.folders[1]?.folders.map((f) => f.name)).toEqual([
      'a-inner',
      'z-inner',
    ]);
    expect(out.files).toEqual(['f1', 'f3'] as FileId[]);
  });
});

describe('parseTreeOrder', () => {
  test('書いたものは読み戻せる', () => {
    const order: TreeOrder = { key: 'name', direction: 'desc' };
    expect(parseTreeOrder(serializeTreeOrder(order))).toEqual(order);
  });

  test('無い・壊れている・知らない値は既定に戻す', () => {
    expect(parseTreeOrder(null)).toEqual(DEFAULT_TREE_ORDER);
    expect(parseTreeOrder('{not json')).toEqual(DEFAULT_TREE_ORDER);
    expect(parseTreeOrder('{"key":"size","direction":"asc"}')).toEqual(
      DEFAULT_TREE_ORDER,
    );
  });
});
