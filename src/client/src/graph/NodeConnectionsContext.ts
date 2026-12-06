/**
 * つながりのダイアログ (#441) を開く口。node の部品は React Flow が描くので props を渡せず、context で降ろす
 * (`ImageErrorProvider` と同じ)。口が無い (null) ところでは、つながりのボタンを出さない
 */

import type { NodeId } from '@conversensus/shared';
import { createContext, useContext } from 'react';
import type { Point } from './panelPlacement';

/** `at` は押した所 (画面座標)。ダイアログはその近くに出る */
export type OpenConnections = (nodeId: NodeId, at: Point) => void;

export const NodeConnectionsContext = createContext<OpenConnections | null>(
  null,
);

export function useOpenConnections(): OpenConnections | null {
  return useContext(NodeConnectionsContext);
}
