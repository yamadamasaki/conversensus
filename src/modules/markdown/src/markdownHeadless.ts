/**
 * graph → markdown の headless の口 (#348 M4)
 *
 * MCP の道具 `export_markdown`: File を同期し、どの Sheet の start node も 1 つの文書にして、指定の
 * ディレクトリに `<文書の名前>.md` を書き出す。#433 (CSKG を文書のサイトに出す) はリリースごとにこれで作り直す。
 *
 * 書くのは手元のファイルだけで、File (graph) には何も書かない。書き出す先は絶対 path に限る (agent の
 * 作業ディレクトリによって行き先が変わらないように)。画像の書き出しはまだ無い (image node は本文の段落になる)。
 */

import { mkdir, writeFile } from 'node:fs/promises';
import { isAbsolute, join } from 'node:path';
import type { HeadlessModule } from '@conversensus/headless/src/headlessModule';
import { ToolError } from '@conversensus/headless/src/tools';
import {
  appliedTemplateRefs,
  type Batch,
  resolveTemplates,
} from '@conversensus/shared';
import { z } from 'zod';
import { exportDocuments } from './exportFile';
import { DOCUMENT_PROPERTY } from './mapping';

export const MARKDOWN_HEADLESS_MODULE: HeadlessModule = {
  id: 'markdown',
  instructions: `- **markdown に書き出す**: export_markdown で、File の start node (property \`${DOCUMENT_PROPERTY}\` を持つ node) ごとに文書を作り、指定のディレクトリに書き出します。どう写すかは property (\`markdown.*\`) と template の既定値が決めます`,
  registerTools: ({ server, headless, guarded, fileIdOf, where }) => {
    server.registerTool(
      'export_markdown',
      {
        description: `File を同期し、start node (property "${DOCUMENT_PROPERTY}" を持つ node) ごとに markdown の文書を作って、outDir に "<文書の名前>.md" を書き出す。同じ名前のファイルは上書きする。graph には何も書かない`,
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
          let documents: ReturnType<typeof exportDocuments>;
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
          return lines.join('\n');
        }),
    );
  },
};
