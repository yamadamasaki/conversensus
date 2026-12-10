/**
 * graph → markdown の headless の口 (#348 M4)
 *
 * MCP の道具 `export_markdown`: File を同期し、どの Sheet の start node も 1 つの文書にして、指定の
 * ディレクトリに `<文書の名前>.md` を書き出す。#433 (CSKG を文書のサイトに出す) はリリースごとにこれで作り直す。
 *
 * 書くのは手元のファイルだけで、File (graph) には何も書かない。書き出す先は絶対 path に限る (agent の
 * 作業ディレクトリによって行き先が変わらないように)。
 *
 * 画像は `<outDir>/images/<CID>.<拡張子>` に書く (`images.ts`)。手元の blob の store に無ければ、その画像を
 * 載せた参加者の repo (`resolveBlobOrigin`) の PDS から取る。取れなかった画像は書かずに、返事でそう言う —
 * 文書の中の画像は壊れた link になるので、黙らない。
 */

import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, isAbsolute, join } from 'node:path';
import { fetchRemoteBlob } from '@conversensus/client/src/atproto/blob';
import {
  collectBlobOrigins,
  resolveBlobOrigin,
} from '@conversensus/client/src/images/blobOrigins';
import type { Headless } from '@conversensus/headless/src/headless';
import type { HeadlessModule } from '@conversensus/headless/src/headlessModule';
import { ToolError } from '@conversensus/headless/src/tools';
import {
  appliedTemplateRefs,
  type Batch,
  type FileId,
  resolveTemplates,
} from '@conversensus/shared';
import { z } from 'zod';
import { type ExportedDocument, exportDocuments } from './exportFile';
import { IMAGE_DIR, type ImageAsset } from './images';
import { DOCUMENT_PROPERTY } from './mapping';

/** 画像の中身を取る。手元の store → 画像を載せた参加者の repo の順。取れなければ undefined */
async function imageBytes(
  headless: Headless,
  fileId: FileId,
  trunk: readonly Batch[],
  asset: ImageAsset,
): Promise<Uint8Array | undefined> {
  const local = await headless.backend.fetchBlob(asset.cid);
  if (local) return new Uint8Array(await local.arrayBuffer());
  const origin = resolveBlobOrigin(
    collectBlobOrigins(trunk),
    asset.cid,
    await headless.founder(fileId),
  );
  if (origin.kind === 'awaiting') return undefined;
  const did = origin.kind === 'repo' ? origin.did : headless.did;
  try {
    const remote = await fetchRemoteBlob(did, asset.cid, asset.mimeType);
    return new Uint8Array(await remote.arrayBuffer());
  } catch {
    return undefined;
  }
}

/** 文書たちが指す画像を書き出す。返すのは書けなかった画像の path */
async function writeImages(
  headless: Headless,
  fileId: FileId,
  trunk: readonly Batch[],
  outDir: string,
  documents: readonly ExportedDocument[],
): Promise<{ wrote: string[]; missing: string[] }> {
  const assets = new Map<string, ImageAsset>();
  for (const d of documents) for (const a of d.images) assets.set(a.path, a);
  const wrote: string[] = [];
  const missing: string[] = [];
  for (const asset of assets.values()) {
    const bytes = await imageBytes(headless, fileId, trunk, asset);
    const path = join(outDir, asset.path);
    if (bytes === undefined) {
      missing.push(path);
      continue;
    }
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, bytes);
    wrote.push(path);
  }
  return { wrote, missing };
}

export const MARKDOWN_HEADLESS_MODULE: HeadlessModule = {
  id: 'markdown',
  instructions: `- **markdown に書き出す**: export_markdown で、File の start node (property \`${DOCUMENT_PROPERTY}\` を持つ node) ごとに文書を作り、指定のディレクトリに書き出します。どう写すかは property (\`markdown.*\`) と template の既定値が決めます`,
  registerTools: ({ server, headless, guarded, fileIdOf, where }) => {
    server.registerTool(
      'export_markdown',
      {
        description: `File を同期し、start node (property "${DOCUMENT_PROPERTY}" を持つ node) ごとに markdown の文書を作って、outDir に "<文書の名前>.md" を、文書の画像を outDir/images/ に書き出す。同じ名前のファイルは上書きする。graph には何も書かない`,
        inputSchema: {
          fileId: where.fileId,
          outDir: z.string().describe('書き出す先のディレクトリ (絶対 path)'),
        },
      },
      ({ fileId, outDir }) =>
        guarded(async () => {
          if (!isAbsolute(outDir)) {
            throw new ToolError(`outDir は絶対 path にしてください: ${outDir}`);
          }
          const id = fileIdOf(fileId);
          await headless.sync(id);
          const trunk = headless.batches(id) as Batch[];
          const file = headless.read(id);
          let documents: ExportedDocument[];
          try {
            documents = exportDocuments(file, (sheet) =>
              resolveTemplates(appliedTemplateRefs(sheet), trunk, id),
            );
          } catch (e) {
            throw new ToolError(e instanceof Error ? e.message : String(e));
          }
          if (documents.length === 0) {
            return `(start node が無い: property "${DOCUMENT_PROPERTY}" を持つ node を置いてください)`;
          }
          await mkdir(outDir, { recursive: true });
          const lines: string[] = [];
          for (const d of documents) {
            const path = join(outDir, d.fileName);
            await writeFile(path, d.markdown);
            const sheet = file.sheets.find((s) => s.id === d.sheetId);
            lines.push(`wrote ${path} (sheet ${JSON.stringify(sheet?.name)})`);
          }
          const images = await writeImages(
            headless,
            id,
            trunk,
            outDir,
            documents,
          );
          if (images.wrote.length > 0) {
            lines.push(
              `wrote ${images.wrote.length} image(s) in ${join(outDir, IMAGE_DIR)}`,
            );
          }
          for (const path of images.missing) {
            lines.push(
              `could not fetch image ${path} (文書の中の画像の link は壊れている)`,
            );
          }
          return lines.join('\n');
        }),
    );
  },
};
