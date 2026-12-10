import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { GraphEvent } from '@conversensus/client/src/events/GraphEvent';
import { imagePropertiesOf } from '@conversensus/client/src/images/imageBlob';
import { Headless } from '@conversensus/headless/src/headless';
import {
  ALICE,
  createHeadlessWorld,
  type HeadlessWorld,
} from '@conversensus/headless/src/testing/headlessWorld';
import {
  connectMcp,
  type McpTestClient,
} from '@conversensus/headless/src/testing/mcpClient';
import {
  type FileId,
  IMAGE_NODE_TYPE,
  type NodeId,
  type SheetId,
} from '@conversensus/shared';
import { DOCUMENT_PROPERTY } from './mapping';
import { MARKDOWN_HEADLESS_MODULE } from './markdownHeadless';

let world: HeadlessWorld;
let alice: Headless | null = null;
let client: McpTestClient | null = null;
let outRoot: string;

/** PNG の先頭 (`checkImageBytes` が画像と認める最小) */
const PNG = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x01,
]);

function added(
  content: string,
  properties?: Record<string, unknown>,
  nodeType?: typeof IMAGE_NODE_TYPE,
): GraphEvent {
  const nodeId = crypto.randomUUID() as NodeId;
  return {
    id: crypto.randomUUID(),
    timestamp: Date.now(),
    category: 'structure',
    type: 'NODE_ADDED',
    nodeId,
    data: {
      id: nodeId,
      content,
      ...(properties && { properties }),
      ...(nodeType && { nodeType }),
    },
  };
}

/** alice が File を作り、start node と node を 1 つ書く */
async function fileWithDocument(): Promise<FileId> {
  alice = await Headless.open(world.options(world.newDataDir()));
  await alice.signIn(ALICE.handle, ALICE.password);
  const fileId = await alice.createFile('例題');
  const sheetId = alice.read(fileId).sheets[0]?.id as SheetId;
  alice.record(
    fileId,
    sheetId,
    added('# 例題の文書', { [DOCUMENT_PROPERTY]: 'example' }),
  );
  alice.record(fileId, sheetId, added('**概念**\n\n説明'));
  await alice.sync(fileId);
  return fileId;
}

async function call(name: string, args: Record<string, unknown>) {
  const result = await (client as McpTestClient).client.callTool({
    name,
    arguments: args,
  });
  const content = result.content as { text: string }[];
  return { text: content[0]?.text ?? '', isError: result.isError === true };
}

beforeEach(() => {
  world = createHeadlessWorld();
  outRoot = mkdtempSync(join(tmpdir(), 'markdown-export-'));
});
afterEach(async () => {
  await client?.close();
  client = null;
  await alice?.close();
  alice = null;
  world.dispose();
  rmSync(outRoot, { recursive: true, force: true });
});

describe('MCP: export_markdown (#348 M4)', () => {
  it('start node ごとに文書を書き出す', async () => {
    const fileId = await fileWithDocument();
    client = await connectMcp(alice as Headless, [MARKDOWN_HEADLESS_MODULE]);
    const outDir = join(outRoot, 'docs');
    const { text, isError } = await call('export_markdown', { fileId, outDir });
    expect(isError).toBe(false);
    expect(text).toContain(join(outDir, 'example.md'));
    const md = readFileSync(join(outDir, 'example.md'), 'utf8');
    expect(md.startsWith('# 例題の文書\n')).toBe(true);
    expect(md).toContain('**概念**\n\n説明');
  });

  it('画像を images/<CID>.png に書き出し、文書から相対 path で指す', async () => {
    const fileId = await fileWithDocument();
    const a = alice as Headless;
    const png = join(world.newDataDir(), 'figure.png');
    await writeFile(png, PNG);
    const ref = await a.storeImage(png);
    const sheetId = a.read(fileId).sheets[0]?.id as SheetId;
    a.record(
      fileId,
      sheetId,
      added('構成の図\n\n図の説明', imagePropertiesOf(ref), IMAGE_NODE_TYPE),
    );
    await a.sync(fileId);
    client = await connectMcp(a, [MARKDOWN_HEADLESS_MODULE]);
    const outDir = join(outRoot, 'docs');
    const { text, isError } = await call('export_markdown', { fileId, outDir });
    expect(isError).toBe(false);
    const path = `images/${ref.ref.$link}.png`;
    expect(text).toContain('wrote 1 image(s)');
    expect(new Uint8Array(readFileSync(join(outDir, path)))).toEqual(PNG);
    const md = readFileSync(join(outDir, 'example.md'), 'utf8');
    expect(md).toContain(`![構成の図](${path})\n\n図の説明`);
  });

  it('取れない画像は書かず、返事でそう言う (文書は書く)', async () => {
    const fileId = await fileWithDocument();
    const a = alice as Headless;
    const sheetId = a.read(fileId).sheets[0]?.id as SheetId;
    const cid = 'bafkreinowhere';
    a.record(
      fileId,
      sheetId,
      added(
        '無い図',
        imagePropertiesOf({
          $type: 'blob',
          ref: { $link: cid },
          mimeType: 'image/png',
          size: 1,
        }),
        IMAGE_NODE_TYPE,
      ),
    );
    await a.sync(fileId);
    client = await connectMcp(a, [MARKDOWN_HEADLESS_MODULE]);
    const outDir = join(outRoot, 'docs');
    const { text, isError } = await call('export_markdown', { fileId, outDir });
    expect(isError).toBe(false);
    expect(text).toContain(
      `could not fetch image ${join(outDir, 'images', `${cid}.png`)}`,
    );
    expect(existsSync(join(outDir, 'images', `${cid}.png`))).toBe(false);
    expect(existsSync(join(outDir, 'example.md'))).toBe(true);
  });

  it('outDir が絶対 path でなければ断る', async () => {
    const fileId = await fileWithDocument();
    client = await connectMcp(alice as Headless, [MARKDOWN_HEADLESS_MODULE]);
    const { text, isError } = await call('export_markdown', {
      fileId,
      outDir: 'relative/docs',
    });
    expect(isError).toBe(true);
    expect(text).toContain('絶対 path');
  });
});
