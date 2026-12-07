import { describe, expect, test } from 'bun:test';
import {
  appliedTemplatePropertyOf,
  type EdgeId,
  type GraphFile,
  type NeighborStep,
  type NodeId,
  neighborhood,
  type Sheet,
  type SheetId,
  type Template,
  TemplateSchema,
} from '@conversensus/shared';
import fc from 'fast-check';
import { encodeFile, encodeNode, encodeSearch, encodeSheet } from './encoding';

// --- テスト専用の読み戻し -----------------------------------------------------------
// 本体には逆向きを作らない (設計 D4)。ここでは「注釈を除いた行から元が復元できる」ことを
// 確かめるためだけに読む。

/** `keyword rest` の rest を JSON として読む */
const json = (line: string, keyword: string): unknown =>
  JSON.parse(line.slice(line.indexOf(keyword) + keyword.length + 1));

function decode(text: string): GraphFile {
  let file: GraphFile | undefined;
  let sheet: Sheet | undefined;
  // 今書いている要素 (node か edge)。prop・layout はここに付く
  let current:
    | { kind: 'node' | 'edge'; el: Record<string, unknown> }
    | undefined;
  const props = (el: Record<string, unknown>) => {
    el.properties ??= {};
    return el.properties as Record<string, unknown>;
  };
  for (const raw of text.split('\n')) {
    const line = raw.trimStart();
    if (line.startsWith('#')) continue;
    const depth = (raw.length - line.length) / 2;
    const [keyword, ...words] = line.split(' ');
    if (depth === 0 && keyword === 'file') {
      file = { id: words[0], name: '', sheets: [] } as unknown as GraphFile;
      current = undefined;
    } else if (depth === 0 && keyword === 'sheet') {
      sheet = {
        id: words[0],
        name: '',
        nodes: [],
        edges: [],
      } as unknown as Sheet;
      file?.sheets.push(sheet);
      current = undefined;
    } else if (depth === 1 && keyword === 'node') {
      const node = { id: words[0], content: '' };
      sheet?.nodes.push(node as never);
      current = { kind: 'node', el: node };
    } else if (depth === 1 && keyword === 'edge') {
      const edge = { id: words[0], source: words[1], target: words[3] };
      sheet?.edges.push(edge as never);
      current = { kind: 'edge', el: edge };
    } else if (depth === 1 && sheet === undefined && file) {
      (file as Record<string, unknown>)[keyword as string] = json(
        line,
        keyword as string,
      );
    } else if (depth === 1 && sheet) {
      const s = sheet as Record<string, unknown>;
      if (keyword === 'template-ref') {
        s.templateIds = [
          ...((s.templateIds as unknown[]) ?? []),
          json(line, keyword),
        ];
      } else if (keyword === 'prop') {
        const [name, v] = JSON.parse(
          `[${line.slice('prop '.length).replace(/^("(?:[^"\\]|\\.)*") /, '$1,')}]`,
        );
        props(s)[name] = v;
      } else if (keyword === 'node-layout') {
        s.layouts = [...((s.layouts as unknown[]) ?? []), json(line, keyword)];
      } else if (keyword === 'edge-layout') {
        s.edgeLayouts = [
          ...((s.edgeLayouts as unknown[]) ?? []),
          json(line, keyword),
        ];
      } else {
        s[keyword as string] = json(line, keyword as string);
      }
    } else if (depth === 2 && current && sheet) {
      const { el, kind } = current;
      if (keyword === 'prop') {
        const [name, v] = JSON.parse(
          `[${line.slice('prop '.length).replace(/^("(?:[^"\\]|\\.)*") /, '$1,')}]`,
        );
        props(el)[name] = v;
      } else if (keyword === 'parent') {
        el.parentId = words[0];
      } else if (keyword === 'layout') {
        const layout = json(line, keyword) as Record<string, unknown>;
        if (kind === 'node') {
          sheet.layouts = [
            ...(sheet.layouts ?? []),
            { nodeId: el.id as NodeId, ...layout },
          ];
        } else {
          sheet.edgeLayouts = [
            ...(sheet.edgeLayouts ?? []),
            { edgeId: el.id as EdgeId, ...layout },
          ];
        }
      } else {
        el[keyword === 'type' ? 'nodeType' : (keyword as string)] = json(
          line,
          keyword as string,
        );
      }
    } else {
      throw new Error(`読めない行: ${raw}`);
    }
  }
  if (!file) throw new Error('file の行が無い');
  return file;
}

/**
 * 比べる前に揃える: layout の並び (encoding は node の順に出す) と、空の property・空の
 * `templateIds` (書く行が無い。どちらも「無い」と同じ意味)。
 * どちらも projection の意味を変えない
 */
function normalize(file: GraphFile): GraphFile {
  const byId =
    (key: string) => (a: Record<string, unknown>, b: Record<string, unknown>) =>
      String(a[key]).localeCompare(String(b[key]));
  const dropEmpty = <T extends { properties?: Record<string, unknown> }>(
    el: T,
  ): T => {
    if (el.properties && Object.keys(el.properties).length === 0) {
      const { properties: _, ...rest } = el;
      return rest as T;
    }
    return el;
  };
  return JSON.parse(
    JSON.stringify({
      ...file,
      sheets: file.sheets.map((s) => {
        const sheet = dropEmpty({
          ...s,
          nodes: s.nodes.map(dropEmpty),
          edges: s.edges.map(dropEmpty),
        });
        const { layouts, edgeLayouts, templateIds, ...rest } = sheet;
        return {
          ...rest,
          ...(templateIds?.length && { templateIds }),
          ...(layouts?.length && {
            layouts: [...layouts].sort(byId('nodeId')),
          }),
          ...(edgeLayouts?.length && {
            edgeLayouts: [...edgeLayouts].sort(byId('edgeId')),
          }),
        };
      }),
    }),
  );
}

// --- 生成器 ---------------------------------------------------------------------

/** 本文や名前: 改行・引用符・`#`・`->` など、行の形を壊しうる文字を混ぜる */
const text = fc.oneof(
  fc.string(),
  fc.constantFrom(
    '',
    ' ',
    '"',
    '\\',
    '\n',
    '# 注釈ではない',
    'a -> b',
    '主張\n根拠',
  ),
);
const propName = fc.constantFrom(
  'priority',
  'app.conversensus.image',
  'template.s.kind',
  'jp.example.memo',
);
const properties = fc.option(fc.dictionary(propName, fc.jsonValue()), {
  nil: undefined,
});

const sheetArb: fc.Arbitrary<Sheet> = fc
  .record({
    id: fc.uuid(),
    name: text,
    description: fc.option(text, { nil: undefined }),
    templateIds: fc.option(
      fc.array(fc.record({ sheet: fc.uuid(), at: fc.nat() }), { maxLength: 2 }),
      { nil: undefined },
    ),
    properties,
    nodeIds: fc.uniqueArray(fc.uuid(), { maxLength: 4 }),
    edgeIds: fc.uniqueArray(fc.uuid(), { maxLength: 3 }),
    orphanIds: fc.uniqueArray(fc.uuid(), { maxLength: 1 }),
  })
  .chain(({ nodeIds, edgeIds, orphanIds, ...sheet }) => {
    const ref = nodeIds.length ? fc.constantFrom(...nodeIds) : fc.uuid();
    return fc
      .record({
        nodes: fc.tuple(
          ...nodeIds.map((id) =>
            fc.record({
              id: fc.constant(id),
              content: text,
              label: fc.option(text, { nil: undefined }),
              properties,
              nodeType: fc.option(
                fc.constantFrom('group' as const, 'image' as const),
                {
                  nil: undefined,
                },
              ),
              parentId: fc.option(ref, { nil: undefined }),
            }),
          ),
        ),
        edges: fc.tuple(
          ...edgeIds.map((id) =>
            fc.record({
              id: fc.constant(id),
              source: ref,
              target: ref,
              label: fc.option(text, { nil: undefined }),
              properties,
            }),
          ),
        ),
        // layout は一部の node・edge に、加えて対応の無いもの (orphan) も
        layouts: fc.subarray([...nodeIds, ...orphanIds]).chain((ids) =>
          fc.tuple(
            ...ids.map((nodeId) =>
              fc.record({
                nodeId: fc.constant(nodeId),
                x: fc.integer(),
                y: fc.integer(),
              }),
            ),
          ),
        ),
        edgeLayouts: fc.subarray([...edgeIds, ...orphanIds]).chain((ids) =>
          fc.tuple(
            ...ids.map((edgeId) =>
              fc.record({
                edgeId: fc.constant(edgeId),
                pathType: fc.constantFrom('bezier' as const, 'step' as const),
              }),
            ),
          ),
        ),
      })
      .map((parts) => ({ ...sheet, ...parts }) as unknown as Sheet);
  });

const fileArb: fc.Arbitrary<GraphFile> = fc
  .record({
    id: fc.uuid(),
    name: text,
    description: fc.option(text, { nil: undefined }),
    sheets: fc.array(sheetArb, { maxLength: 3 }),
  })
  .map((f) => f as unknown as GraphFile);

/** JSON に載らないもの (undefined のキー) を落とす。projection は JSON から来るので同じ形 */
const plain = (file: GraphFile): GraphFile => JSON.parse(JSON.stringify(file));

// --- テスト ---------------------------------------------------------------------

const SHEET = '11111111-1111-4111-8111-111111111111';
const CLAIM = '22222222-2222-4222-8222-222222222222';
const GROUND = '33333333-3333-4333-8333-333333333333';
const EDGE = '44444444-4444-4444-8444-444444444444';
const FILE = '55555555-5555-4555-8555-555555555555';
const TEMPLATE_SHEET = '66666666-6666-4666-8666-666666666666';
const KIND_CLAIM = '77777777-7777-4777-8777-777777777777';
const TEMPLATE_ID = `template.${TEMPLATE_SHEET}`;
const KIND_PROPERTY = `${TEMPLATE_ID}.kind`;

const toulmin: Template = TemplateSchema.parse({
  id: TEMPLATE_ID,
  name: 'toulmin',
  nodeKinds: [{ id: KIND_CLAIM, label: '主張', description: '言いたいこと' }],
  edgeKinds: [],
});

const example = {
  id: FILE,
  name: '週休',
  sheets: [
    {
      id: SHEET,
      name: '議論',
      templateIds: [{ sheet: TEMPLATE_SHEET, at: 3 }],
      nodes: [
        {
          id: CLAIM,
          content: '週休 3 日にする',
          label: '主張',
          properties: {
            [KIND_PROPERTY]: KIND_CLAIM,
            'app.conversensus.image': { cid: 'x' },
          },
        },
        { id: GROUND, content: '生産性が\n落ちない' },
      ],
      edges: [{ id: EDGE, source: GROUND, target: CLAIM, label: '支える' }],
      layouts: [{ nodeId: CLAIM, x: 120, y: 80 }],
    },
  ],
} as unknown as GraphFile;

describe('encodeFile', () => {
  test('node・edge の id と本文・label・layout を行に出す', () => {
    const text = encodeFile(example);
    expect(text).toContain(`node ${CLAIM}`);
    expect(text).toContain('content "週休 3 日にする"');
    expect(text).toContain(`edge ${EDGE} ${GROUND} -> ${CLAIM}`);
    expect(text).toContain('label "支える"');
    expect(text).toContain('layout {"x":120,"y":80}');
  });

  test('改行を含む本文も 1 行に収まる (JSON の文字列)', () => {
    expect(encodeFile(example)).toContain('content "生産性が\\n落ちない"');
  });

  test('template を渡すと、種別の一覧と種別の名前と種別の説明を注釈に出す', () => {
    const text = encodeFile(example, () => [toulmin]);
    expect(text).toContain(
      `# template "toulmin" (${TEMPLATE_ID}): node 種別 "主張"=${KIND_CLAIM}`,
    );
    expect(text).toContain('#   "主張": "言いたいこと"');
    expect(text).toContain('# 種別: "主張" (template "toulmin")');
  });

  test('見た目を持つ種類は、種別の一覧に見た目を添える (template-update K11)', () => {
    const withGroup = TemplateSchema.parse({
      ...toulmin,
      nodeKinds: [
        ...toulmin.nodeKinds,
        { id: 'kind-discussion', label: '議論', nodeType: 'group' },
      ],
    });
    expect(encodeFile(example, () => [withGroup])).toContain(
      '"議論"=kind-discussion (group)',
    );
  });

  test('template が配った property は、template の名前と書いた名前を注釈する (template-update K7)', () => {
    const withProperty = {
      ...example,
      sheets: example.sheets.map((sheet) => ({
        ...sheet,
        nodes: sheet.nodes.map((n) =>
          n.id === CLAIM
            ? {
                ...n,
                properties: { ...n.properties, [`${TEMPLATE_ID}.期限`]: '' },
              }
            : n,
        ),
      })),
    } as GraphFile;
    expect(encodeFile(withProperty, () => [toulmin])).toContain(
      '# template "toulmin" の property "期限"',
    );
  });

  test('補った既定値・template が決めている値・型に合わない値を注釈で言う (prop の行にはしない、T7)', () => {
    const typed = TemplateSchema.parse({
      ...toulmin,
      nodeKinds: toulmin.nodeKinds.map((k) =>
        k.id === KIND_CLAIM
          ? {
              ...k,
              defaults: {
                [`${TEMPLATE_ID}.due`]: '2026-12-01',
                [`${TEMPLATE_ID}.owner`]: 'alice',
              },
              schema: {
                [`${TEMPLATE_ID}.owner`]: { editable: false },
                [`${TEMPLATE_ID}.n`]: { type: 'number?', editable: true },
              },
            }
          : k,
      ),
    });
    const withN = {
      ...example,
      sheets: example.sheets.map((sheet) => ({
        ...sheet,
        nodes: sheet.nodes.map((n) =>
          n.id === CLAIM
            ? {
                ...n,
                properties: { ...n.properties, [`${TEMPLATE_ID}.n`]: 'x' },
              }
            : n,
        ),
      })),
    } as GraphFile;
    const text = encodeFile(withN, () => [typed]);
    expect(text).toContain('の property "due"');
    expect(text).toContain('は既定値: "2026-12-01"');
    expect(text).toContain(
      'は template が値を決めている (変えられない): "alice"',
    );
    expect(text).toContain('の値は型 number? に合わない');
    expect(text).not.toContain(`prop "${TEMPLATE_ID}.due"`);
  });

  test('template を引けない種別プロパティは、そうと注釈する', () => {
    expect(encodeFile(example)).toContain('# 種別 (template を引けない)');
  });

  test('template は引けるが種類が無い種別プロパティは、そうと注釈する (template-update D5)', () => {
    const gone = {
      ...example,
      sheets: example.sheets.map((sh) => ({
        ...sh,
        nodes: sh.nodes.map((n) =>
          n.id === CLAIM
            ? { ...n, properties: { [KIND_PROPERTY]: 'deleted-kind' } }
            : n,
        ),
      })),
    } as GraphFile;
    const text = encodeFile(gone, () => [toulmin]);
    expect(text).toContain(
      '# 種別 (template "toulmin" に無い種類。この要素は消されずに残っている)',
    );
    expect(text).not.toContain('template を引けない');
  });

  test('両端の組が種類の規則に合わない edge には、違反の注釈を付ける (template-update D5)', () => {
    const KIND_GROUND = '88888888-8888-4888-8888-888888888888';
    const KIND_SUPPORTS = '99999999-9999-4999-8999-999999999999';
    const withEdgeKind: Template = TemplateSchema.parse({
      ...toulmin,
      nodeKinds: [...toulmin.nodeKinds, { id: KIND_GROUND, label: '根拠' }],
      // 主張 → 根拠 の向きだけ許す (例の edge は 根拠 → 主張)
      edgeKinds: [
        {
          id: KIND_SUPPORTS,
          label: '支える',
          from: [KIND_CLAIM],
          to: [KIND_GROUND],
        },
      ],
    });
    const file = (from: string) =>
      ({
        ...example,
        sheets: example.sheets.map((sh) => ({
          ...sh,
          nodes: sh.nodes.map((n) =>
            n.id === GROUND
              ? { ...n, properties: { [KIND_PROPERTY]: from } }
              : n,
          ),
          edges: sh.edges.map((e) => ({
            ...e,
            properties: { [KIND_PROPERTY]: KIND_SUPPORTS },
          })),
        })),
      }) as GraphFile;
    const NOTE = 'この両端の組に使えない (違反。消されずに残っている)';
    expect(encodeFile(file(KIND_GROUND), () => [withEdgeKind])).toContain(NOTE);
    // 規則を満たす向きの template なら注釈しない
    const reversed: Template = TemplateSchema.parse({
      ...withEdgeKind,
      edgeKinds: [
        {
          id: KIND_SUPPORTS,
          label: '支える',
          from: [KIND_GROUND],
          to: [KIND_CLAIM],
        },
      ],
    });
    expect(encodeFile(file(KIND_GROUND), () => [reversed])).not.toContain(NOTE);
  });

  test('後から当てた template (#355) のプロパティには、その template の名前を注釈する', () => {
    const sheet = example.sheets[0] as Sheet;
    const applied = {
      ...example,
      sheets: [
        {
          ...sheet,
          templateIds: undefined,
          properties: {
            [appliedTemplatePropertyOf(TEMPLATE_SHEET as SheetId)]: { at: {} },
          },
        },
      ],
    } as GraphFile;
    expect(encodeFile(applied, () => [toulmin])).toContain(
      '# 後から当てた template "toulmin"',
    );
    expect(encodeFile(applied)).toContain('# 後から当てた template (引けない)');
  });

  test('system の property には「書き換えない」と注釈する', () => {
    expect(encodeFile(example)).toContain(
      '# system (本体のもの。書き換えない)',
    );
  });

  test('例を読み戻すと元に戻る', () => {
    expect(normalize(decode(encodeFile(example)))).toEqual(
      normalize(plain(example)),
    );
  });

  test('性質: 注釈を除いた行から、どんな File も欠けなく復元できる', () => {
    fc.assert(
      fc.property(fileArb, (file) => {
        const templates = () => [toulmin];
        expect(normalize(decode(encodeFile(file, templates)))).toEqual(
          normalize(plain(file)),
        );
      }),
    );
  });

  test('module の注釈は node の行の直後に `# ` を付けて出す (注釈が無ければ何も足さない)', () => {
    const annotate = (node: { id: string }) =>
      node.id === CLAIM ? ['module の注釈'] : [];
    const text = encodeFile(example, () => [], annotate);
    const lines = text.split('\n');
    const at = lines.findIndex((l) => l.trim() === `node ${CLAIM}`);
    expect(lines[at + 1]?.trim()).toBe('# module の注釈');
    expect(text.match(/# module の注釈/g)).toHaveLength(1);
    expect(encodeFile(example)).not.toContain('# module の注釈');
  });
});

describe('参照の graph node の注釈 (#347)', () => {
  const OTHER = '88888888-8888-4888-8888-888888888888';
  const GONE = '99999999-9999-4999-8999-999999999999';
  const REF = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const LOST = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
  const withRefs = {
    ...example,
    sheets: [
      {
        ...example.sheets[0],
        nodes: [
          ...(example.sheets[0]?.nodes ?? []),
          {
            id: REF,
            content: 'ATProto',
            label: 'graph',
            properties: { 'app.conversensus.sheetRef': OTHER },
          },
          {
            id: LOST,
            content: '消えた',
            label: 'graph',
            properties: { 'app.conversensus.sheetRef': GONE },
          },
        ],
      },
      { id: OTHER, name: 'ATProto', nodes: [], edges: [] },
    ],
  } as unknown as GraphFile;

  test('read_file・read_sheet・read_node のどれでも、指す Sheet と、消えていることを注釈に出す', () => {
    for (const text of [
      encodeFile(withRefs),
      encodeSheet(withRefs, SHEET) ?? '',
      (encodeNode(withRefs, REF) ?? '') + (encodeNode(withRefs, LOST) ?? ''),
    ]) {
      expect(text).toContain(`# 参照の graph node: Sheet ${OTHER} を指す`);
      expect(text).toContain(
        `# 参照の graph node: 指す Sheet ${GONE} は消えている`,
      );
    }
  });

  test('注釈を除いた行からは、今までどおり欠けなく復元できる (指す先は prop の行にある)', () => {
    expect(normalize(decode(encodeFile(withRefs)))).toEqual(
      normalize(plain(withRefs)),
    );
  });
});

describe('encodeSheet (#439)', () => {
  const OTHER = '88888888-8888-4888-8888-888888888888';
  const twoSheets = {
    ...example,
    sheets: [
      ...example.sheets,
      { id: OTHER, name: '別の Sheet', nodes: [], edges: [] },
    ],
  } as unknown as GraphFile;

  test('指した Sheet の行だけを、File の見出しと一緒に出す (template の注釈もその Sheet の分だけ)', () => {
    const templates = (sheet: { id: string }) =>
      sheet.id === SHEET ? [toulmin] : [];
    const other = encodeSheet(twoSheets, OTHER, templates) ?? '';
    expect(other).toContain(`file ${FILE}`);
    expect(other).toContain(`sheet ${OTHER}`);
    expect(other).not.toContain(`sheet ${SHEET}`);
    expect(other).not.toContain('# template');
    expect(encodeSheet(twoSheets, SHEET, templates)).toContain('# template');
  });

  test('無い Sheet は undefined', () => {
    expect(encodeSheet(example, OTHER)).toBeUndefined();
  });

  test('性質: どの Sheet を読んでも、注釈を除いた行から File の見出しとその Sheet が欠けなく復元できる', () => {
    fc.assert(
      fc.property(fileArb, fc.nat(), (file, pick) => {
        const ids = file.sheets.map((s) => s.id);
        fc.pre(ids.length > 0 && new Set(ids).size === ids.length);
        const sheet = file.sheets[pick % file.sheets.length] as Sheet;
        const text = encodeSheet(file, sheet.id, () => [toulmin]) ?? '';
        expect(normalize(decode(text))).toEqual(
          normalize(plain({ ...file, sheets: [sheet] })),
        );
      }),
    );
  });
});

describe('encodeNode (#439 read_node)', () => {
  const THIRD = '99999999-9999-4999-8999-999999999999';
  const FAR_EDGE = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const OTHER = '88888888-8888-4888-8888-888888888888';
  const OTHER_NODE = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
  // GROUND -> CLAIM -> THIRD。別の Sheet に OTHER_NODE
  const chain = {
    ...example,
    sheets: [
      {
        ...example.sheets[0],
        nodes: [
          ...(example.sheets[0]?.nodes ?? []),
          { id: THIRD, content: '遠い' },
        ],
        edges: [
          ...(example.sheets[0]?.edges ?? []),
          { id: FAR_EDGE, source: CLAIM, target: THIRD },
        ],
      },
      {
        id: OTHER,
        name: '別の Sheet',
        nodes: [{ id: OTHER_NODE, content: '別' }],
        edges: [],
      },
    ],
  } as unknown as GraphFile;

  test('基点と 1 段の近傍を、File と Sheet の見出しの下に read_file と同じ行で出す', () => {
    const text = encodeNode(chain, GROUND, 1, () => [toulmin]) ?? '';
    expect(text).toContain(`file ${FILE}`);
    expect(text).toContain(`sheet ${SHEET}`);
    expect(text).toContain('# template');
    expect(text).toContain(
      `# 近傍: node ${GROUND} から 1 段 (node 1 個、edge 1 本)`,
    );
    expect(text).toContain(`node ${GROUND}`);
    expect(text).toContain(`node ${CLAIM}`);
    expect(text).toContain(`edge ${EDGE} ${GROUND} -> ${CLAIM}`);
    // 2 段目の node と、そこへの edge は出ない
    expect(text).not.toContain(THIRD);
    expect(text).not.toContain(OTHER);
  });

  test('node ごとに最も近い段を注釈で添える', () => {
    const lines = (encodeNode(chain, GROUND, 2) ?? '').split('\n');
    const levelAfter = (id: string) => lines[lines.indexOf(`  node ${id}`) + 1];
    expect(levelAfter(GROUND)).toBe('    # 段 0');
    expect(levelAfter(CLAIM)).toBe('    # 段 1');
    expect(levelAfter(THIRD)).toBe('    # 段 2');
  });

  test('node は Sheet をまたいで探す。無ければ undefined', () => {
    expect(encodeNode(chain, OTHER_NODE)).toContain(`sheet ${OTHER}`);
    expect(encodeNode(chain, THIRD.replace('9', '0'))).toBeUndefined();
  });

  test('性質: 注釈を除いた行は、基点と近傍の node・edge を欠けなく (property・layout も) 復元する', () => {
    fc.assert(
      fc.property(
        fileArb,
        fc.nat(),
        fc.nat(),
        fc.integer({ min: 1, max: 3 }),
        (file, pickSheet, pickNode, depth) => {
          const allIds = file.sheets.flatMap((s) => s.nodes.map((n) => n.id));
          fc.pre(new Set(allIds).size === allIds.length);
          const sheet =
            file.sheets[pickSheet % Math.max(1, file.sheets.length)];
          fc.pre(sheet !== undefined && sheet.nodes.length > 0);
          if (!sheet) return;
          const root = sheet.nodes[pickNode % sheet.nodes.length];
          if (!root) return;

          const steps = neighborhood(sheet, root.id as NodeId, depth);
          const flat = (ss: NeighborStep[]): NeighborStep[] =>
            ss.flatMap((x) => [x, ...flat(x.children)]);
          const nodeIds = new Set([
            root.id,
            ...flat(steps).map((x) => x.node.id),
          ]);
          const edgeIds = new Set(flat(steps).map((x) => x.edge.id));
          const byId = (a: { id: string }, b: { id: string }) =>
            a.id.localeCompare(b.id);
          const expected = plain({
            ...file,
            sheets: [
              {
                ...sheet,
                nodes: sheet.nodes.filter((n) => nodeIds.has(n.id)).sort(byId),
                edges: sheet.edges.filter((e) => edgeIds.has(e.id)).sort(byId),
                layouts: (sheet.layouts ?? []).filter((l) =>
                  nodeIds.has(l.nodeId),
                ),
                edgeLayouts: (sheet.edgeLayouts ?? []).filter((l) =>
                  edgeIds.has(l.edgeId),
                ),
              },
            ],
          });
          const decoded = decode(encodeNode(file, root.id, depth) ?? '');
          for (const s of decoded.sheets) {
            s.nodes.sort(byId);
            s.edges.sort(byId);
          }
          expect(normalize(decoded)).toEqual(normalize(expected));
        },
      ),
    );
  });
});

describe('encodeSearch (#439)', () => {
  test('当たった node・edge を、id・Sheet・欄・抜粋とともに 1 件 1 行で出す', () => {
    const text = encodeSearch(example, '支え');
    expect(text.split('\n')).toEqual([
      '# 当たり 1 件',
      `edge ${EDGE} sheet ${SHEET} "議論" label "支える"`,
    ]);
  });

  test('本文は改行を含んでも 1 行に収まり、大文字・小文字を区別しない。system の property には当てない', () => {
    expect(encodeSearch(example, '落ちない')).toContain(
      `node ${GROUND} sheet ${SHEET} "議論" content "生産性が\\n落ちない"`,
    );
    // app.conversensus.image の値 { cid: 'x' } には当たらない
    expect(encodeSearch(example, 'cid')).toBe('# 当たり 0 件');
  });

  test('上限で打ち切ったら見出しでそう言う', () => {
    // 「る」は本文 (週休 3 日にする) と edge の label (支える) の 2 件に当たる
    const lines = encodeSearch(example, 'る', 1).split('\n');
    expect(lines[0]).toContain('打ち切った (上限 1)');
    expect(lines).toHaveLength(2);
  });
});
