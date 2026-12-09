import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { GraphEvent } from '@conversensus/client/src/events/GraphEvent';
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
import type { FileId, NodeId, SheetId } from '@conversensus/shared';
import { DOCUMENT_PROPERTY } from './mapping';
import { MARKDOWN_HEADLESS_MODULE } from './markdownHeadless';

let world: HeadlessWorld;
let alice: Headless | null = null;
let client: McpTestClient | null = null;
let outRoot: string;

function added(
  content: string,
  properties?: Record<string, unknown>,
): GraphEvent {
  const nodeId = crypto.randomUUID() as NodeId;
  return {
    id: crypto.randomUUID(),
    timestamp: Date.now(),
    category: 'structure',
    type: 'NODE_ADDED',
    nodeId,
    data: { id: nodeId, content, ...(properties && { properties }) },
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
