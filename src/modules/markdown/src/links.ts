/**
 * 文書をまたぐ link (#348 M5、計画 refine-348-graph-to-markdown.md §2.5)
 *
 * 先に File の全文書の木を作り、「node → どの文書に書いたか」「Sheet → その Sheet の文書」の表を作る。
 * 書くときは、この表で link を決める:
 *
 * - 関連の先: 同じ文書に書いたなら `#<アンカー>`、別の文書なら `<文書>.md#<アンカー>`、どこにも無ければ書かない
 * - Sheet の参照の node: その Sheet の (最初の) 文書へ
 * - 本文の Deep Link (`https://…/#/v/<file>/<sheet>?n=<node>`): **この File の trunk の最新**を指すものだけ、
 *   node を書いた文書のアンカー (`n=` が無ければ Sheet の文書) へ読み替える。branch・過去の時点・別の File・
 *   表に無いものは、そのまま残す (アプリで開けば見える)
 * - GitHub の permalink などそれ以外の URL は触らない
 *
 * 同じ node が同じ Sheet の複数の文書に書かれたときは、今の文書を先に、無ければ最初の文書を指す。
 */

import { parseViewLink } from '@conversensus/client/src/links/viewLink';
import {
  type FileId,
  HEAD_CUT,
  type NodeId,
  type SheetId,
} from '@conversensus/shared';
import type { Outline } from './outline';
import { anchorOf, type RenderOptions } from './render';

/** 本文の中の Deep Link。fragment (`#/v/…`) を持つ http(s) の URL */
const DEEP_LINK = /https?:\/\/[^\s)<>\]"']*?(#\/v\/[^\s)<>\]"']+)/g;

export type PlacedDocument = {
  fileName: string;
  sheetId: SheetId;
  outline: Outline;
};

/** 文書ごとの link の決め方 (`renderMarkdown` の options) を作る */
export function linkOptionsFor(
  fileId: FileId,
  documents: readonly PlacedDocument[],
): (document: PlacedDocument) => RenderOptions {
  const docsOfNode = new Map<NodeId, string[]>();
  const docOfSheet = new Map<SheetId, string>();
  for (const d of documents) {
    if (!docOfSheet.has(d.sheetId)) docOfSheet.set(d.sheetId, d.fileName);
    for (const id of d.outline.written) {
      docsOfNode.set(id, [...(docsOfNode.get(id) ?? []), d.fileName]);
    }
  }

  return (current) => {
    const at = (fileName: string, fragment: string): string =>
      fileName === current.fileName ? fragment : `${fileName}${fragment}`;
    const hrefOf = (id: NodeId): string | undefined => {
      const docs = docsOfNode.get(id);
      if (!docs) return undefined;
      const doc = docs.includes(current.fileName) ? current.fileName : docs[0];
      return at(doc, `#${anchorOf(id)}`);
    };
    const sheetHrefOf = (sheetId: SheetId): string | undefined => {
      const doc = docOfSheet.get(sheetId);
      if (doc === undefined) return undefined;
      // 同じ文書の Sheet 自体なら、文書の頭へ
      return doc === current.fileName ? '#' : doc;
    };
    const rewrite = (content: string): string =>
      content.replace(DEEP_LINK, (url: string, hash: string) => {
        const link = parseViewLink(hash);
        const address = link?.address;
        if (
          !address ||
          address.fileId !== fileId ||
          address.branchId !== null ||
          address.cut !== HEAD_CUT
        ) {
          return url;
        }
        const node = address.highlight?.nodeIds[0];
        const href = (node && hrefOf(node)) ?? sheetHrefOf(address.sheetId);
        return href ?? url;
      });
    return { hrefOf, sheetHrefOf, rewrite };
  };
}
