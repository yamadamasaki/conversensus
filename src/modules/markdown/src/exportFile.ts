/**
 * File 全体から文書の集まりを作る (#348 M4)
 *
 * どの Sheet の start node (`markdown.document` を持つ node) も、それぞれ 1 つの文書になる。ファイル名は文書の名前
 * から作る。文書をまたぐ link は、全文書の木を作ってから決める (`links.ts`)。
 * **同じファイル名になる文書が 2 つあれば作らない** — 黙って片方を上書きすると、消えたことに気づけない。
 */

import type {
  GraphFile,
  NodeId,
  Sheet,
  SheetId,
  Template,
} from '@conversensus/shared';
import { type ImageAsset, imageAssetOf, imageUrlOf } from './images';
import { linkOptionsFor, type PlacedDocument } from './links';
import {
  deriveOutline,
  type Outline,
  type OutlineEntry,
  startNodesOf,
} from './outline';
import { type RenderOptions, renderMarkdown } from './render';

const MARKDOWN_EXTENSION = '.md';
const FALLBACK_FILE_NAME = 'document';

export type ExportedDocument = {
  /** 書き出すファイル名 (`<文書の名前>.md`) */
  fileName: string;
  sheetId: SheetId;
  startId: NodeId;
  markdown: string;
  /** 文書が指す画像 (書き出す側が `images/` に置く)。同じ画像は 1 つだけ */
  images: ImageAsset[];
};

/** 文書に画像として書く node の画像 (block が `image` のものだけ) */
function imagesIn(outline: Outline): ImageAsset[] {
  const byPath = new Map<string, ImageAsset>();
  const visit = (entry: OutlineEntry): void => {
    if (entry.block === 'image') {
      const asset = imageAssetOf(entry.node);
      if (asset) byPath.set(asset.path, asset);
    }
    entry.children.forEach(visit);
  };
  outline.children.forEach(visit);
  return [...byPath.values()];
}

/** 文書の名前をファイル名にする。path の区切りや OS が嫌う文字は `-` に、先頭の `.` は外す */
export function fileNameOf(name: string): string {
  const safe = name
    .replace(/[/\\:*?"<>|\p{Cc}]/gu, '-')
    .trim()
    .replace(/^\.+/, '');
  return `${safe === '' ? FALLBACK_FILE_NAME : safe}${MARKDOWN_EXTENSION}`;
}

export function exportDocuments(
  file: GraphFile,
  templatesOf: (sheet: Sheet) => readonly Template[],
  options: RenderOptions = {},
): ExportedDocument[] {
  // 先に全文書の木を作る: 文書をまたぐ link の表に要る (M5)
  const placed = file.sheets.flatMap((sheet) => {
    const source = { sheet, templates: templatesOf(sheet) };
    return startNodesOf(source).map(
      (start): PlacedDocument & { startId: NodeId } => {
        const outline = deriveOutline(source, start.id);
        return {
          fileName: fileNameOf(outline.name),
          sheetId: sheet.id,
          startId: start.id,
          outline,
        };
      },
    );
  });
  const seen = new Map<string, number>();
  for (const d of placed) {
    seen.set(d.fileName, (seen.get(d.fileName) ?? 0) + 1);
  }
  const duplicated = [...seen].filter(([, n]) => n > 1).map(([name]) => name);
  if (duplicated.length > 0) {
    throw new Error(
      `[markdown] 同じファイル名になる文書がある: ${duplicated.join(', ')} (start node の markdown.document を変えてください)`,
    );
  }
  const linksFor = linkOptionsFor(file.id, placed);
  return placed.map(({ fileName, sheetId, startId, outline }, i) => ({
    fileName,
    sheetId,
    startId,
    markdown: renderMarkdown(outline, {
      imageUrlOf,
      ...linksFor(placed[i]),
      ...options,
    }),
    images: imagesIn(outline),
  }));
}
