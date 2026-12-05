/**
 * 左サイドバーのツリー (Folder・File・Sheet) の並べ替え (#443)
 *
 * 項目が増えたとき目当てに素早く届くように、**作成順か名前順か、それぞれ昇順か降順か**を選べる。
 * 選んだ並びは Folder・File・Sheet の**すべてに同じように**当て、Folder の中へも入れ子のまま当てる
 * (種類ごとに選ばせない、利用者の案)。
 *
 * ## 作成順の求め方
 *
 * - Folder は作成日時 (`createdAt`) を持つので、それで並べる
 * - File と Sheet は作成日時を持たない。**今の並び (一覧の順・File の中の順) が作った順**なので、
 *   その位置で並べる。記録の形は変えない
 *
 * ## 名前順
 *
 * 言語に合わせた照合 (`Intl.Collator`) で、数字は数として比べる (`Sheet 2` < `Sheet 10`)。
 * 大文字・小文字は区別しない。同じ名前どうしは元の並びを保つ (降順でも保つ — 入れ替わると
 * 押すたびに位置が揺れて見える)。
 *
 * 選んだ並びは**端末ごとの見え方の好み**なので `localStorage` に置き、共有しない
 * (利用者判断 2026-12-05、`useTreeOrder`)。
 */

import type { FileId } from '@conversensus/shared';
import { z } from 'zod';
import type { FolderNode, FolderTree } from './folderTree';

export const TREE_ORDER_KEYS = ['created', 'name'] as const;
export const TREE_ORDER_DIRECTIONS = ['asc', 'desc'] as const;

const TreeOrderSchema = z.object({
  key: z.enum(TREE_ORDER_KEYS),
  direction: z.enum(TREE_ORDER_DIRECTIONS),
});
export type TreeOrder = z.infer<typeof TreeOrderSchema>;

/** 既定は作成順の昇順。File と Sheet は今までと同じ並びになる */
export const DEFAULT_TREE_ORDER: TreeOrder = {
  key: 'created',
  direction: 'asc',
};

export const TREE_ORDER_STORAGE_KEY = 'conversensus.treeOrder';

const nameCollator = new Intl.Collator(undefined, {
  numeric: true,
  sensitivity: 'base',
});

/** 並べる項目の見方。作成日時を持たない項目 (File・Sheet) は `createdAt` を渡さない */
export type OrderAccessors<T> = {
  name: (item: T) => string;
  createdAt?: (item: T) => string;
};

/**
 * 項目を並べ替えた新しい配列を返す (元の配列は変えない)。
 * 同順位は元の並びを保つ
 */
export function orderItems<T>(
  items: readonly T[],
  order: TreeOrder,
  accessors: OrderAccessors<T>,
): T[] {
  const sign = order.direction === 'asc' ? 1 : -1;
  const compareKey = (a: T, ia: number, b: T, ib: number): number => {
    if (order.key === 'name')
      return nameCollator.compare(accessors.name(a), accessors.name(b));
    const createdAt = accessors.createdAt;
    if (createdAt === undefined) return ia - ib;
    const ca = createdAt(a);
    const cb = createdAt(b);
    return ca < cb ? -1 : ca > cb ? 1 : 0;
  };
  return items
    .map((item, index) => ({ item, index }))
    .sort(
      (a, b) =>
        sign * compareKey(a.item, a.index, b.item, b.index) ||
        a.index - b.index,
    )
    .map(({ item }) => item);
}

/** Folder の木を、入れ子の中まで同じ並びにする。File の名前は `fileNameOf` で引く */
export function orderTree<Tree extends Pick<FolderTree, 'folders' | 'files'>>(
  tree: Tree,
  order: TreeOrder,
  fileNameOf: (id: FileId) => string,
): Tree {
  const folderAccessors: OrderAccessors<FolderNode> = {
    name: (n) => n.name,
    createdAt: (n) => n.folder.createdAt,
  };
  const fileAccessors: OrderAccessors<FileId> = { name: fileNameOf };
  const orderFolder = (node: FolderNode): FolderNode => ({
    ...node,
    folders: orderItems(node.folders, order, folderAccessors).map(orderFolder),
    files: orderItems(node.files, order, fileAccessors),
  });
  return {
    ...tree,
    folders: orderItems(tree.folders, order, folderAccessors).map(orderFolder),
    files: orderItems(tree.files, order, fileAccessors),
  };
}

/** 読み戻す。読めなければ既定に戻す */
export function parseTreeOrder(raw: string | null): TreeOrder {
  if (raw === null) return DEFAULT_TREE_ORDER;
  try {
    const parsed = TreeOrderSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : DEFAULT_TREE_ORDER;
  } catch {
    return DEFAULT_TREE_ORDER;
  }
}

export function serializeTreeOrder(order: TreeOrder): string {
  return JSON.stringify(order);
}
