/**
 * metagraph の graph node の口 (step3 Phase 4 S4-2b)。`EditableNode` は React Flow が描くので
 * props が届かず、context で降ろす (`blobOriginContext` と同じ理由)
 *
 * - `openSheet`: graph node のダブルクリックで、そのシートを開く (Q6)
 * - `isVanished`: 参照の graph node (#347) の指す sheet が消えたか (metagraph では常に偽)
 * - `renameRequest`: 名前の変更を始める graph node (選んで Enter / F2)。ダブルクリックは開くに使うので、
 *   文字の編集の入口を別に持つ
 */

import type { NodeId, SheetId } from '@conversensus/shared';
import { createContext, useContext } from 'react';

export type GraphNodeHandlers = {
  openSheet: (sheetId: SheetId) => void;
  /** 参照の graph node (#347) が指す sheet が、もう無いか。消えた参照は開けない */
  isVanished: (sheetId: SheetId) => boolean;
  /** 指す sheet の今の名前。sheet の一覧を持たないか、消えていれば undefined */
  sheetNameOf: (sheetId: SheetId) => string | undefined;
  /** 名前を変える口を出すか (branch・merger の結果を見ている間は出さない。`GraphEditor` の `renamable`) */
  renamable: boolean;
  renameRequest: NodeId | null;
  clearRenameRequest: () => void;
};

/** 既定は metagraph でない (graph node の口が無い)。ダブルクリックは今までどおり文字の編集 */
const GraphNodeContext = createContext<GraphNodeHandlers | null>(null);

export const GraphNodeProvider = GraphNodeContext.Provider;

export function useGraphNodeHandlers(): GraphNodeHandlers | null {
  return useContext(GraphNodeContext);
}
