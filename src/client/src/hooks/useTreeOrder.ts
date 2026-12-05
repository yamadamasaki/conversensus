/**
 * useTreeOrder: 左サイドバーのツリーの並べ方 (#443) を state として持ち、`localStorage` に写す。
 * 端末ごとの見え方の好みなので共有しない。規則は `folders/treeOrder.ts` にある
 */

import { useEffect, useState } from 'react';
import {
  parseTreeOrder,
  serializeTreeOrder,
  TREE_ORDER_STORAGE_KEY,
  type TreeOrder,
} from '../folders/treeOrder';
import { safeLocalStorage } from '../sync/safeStorage';

function restore(): TreeOrder {
  try {
    return parseTreeOrder(
      safeLocalStorage()?.getItem(TREE_ORDER_STORAGE_KEY) ?? null,
    );
  } catch {
    return parseTreeOrder(null);
  }
}

export function useTreeOrder(): [TreeOrder, (order: TreeOrder) => void] {
  const [order, setOrder] = useState<TreeOrder>(restore);
  useEffect(() => {
    try {
      safeLocalStorage()?.setItem(
        TREE_ORDER_STORAGE_KEY,
        serializeTreeOrder(order),
      );
    } catch (error) {
      // 保存できなくても並べ替えは効く。再読み込みで既定に戻るだけである
      console.warn('[sidebar] ツリーの並べ方を保存できなかった:', error);
    }
  }, [order]);
  return [order, setOrder];
}
