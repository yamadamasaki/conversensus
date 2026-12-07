import { describe, expect, test } from 'bun:test';
import type { GraphEvent } from '@conversensus/client/src/events/GraphEvent';
import { graphEventToOps } from '@conversensus/client/src/events/toUnified';
import {
  IMAGE_PROPERTY_KEY,
  type ImageBlobRef,
} from '@conversensus/client/src/images/imageBlob';
import { DEFAULT_NODE_STYLE } from '@conversensus/client/src/nodeGeometry';
import {
  GRAPH_NODE_LABEL,
  type NodeId,
  SHEET_REF_PROPERTY,
  type Sheet,
  type SheetId,
  type Template,
  TemplateSchema,
} from '@conversensus/shared';
import fc from 'fast-check';
import {
  addEdge,
  addImageNode,
  addNode,
  autoPlace,
  imageNodeOf,
  moveNode,
  prepareImageNode,
  removeEdge,
  removeNode,
  setEdgeLabel,
  setEdgeProperty,
  setNodeContent,
  setNodeImage,
  setNodeProperty,
  type ToolContext,
  ToolError,
} from './tools';

const SHEET = '11111111-1111-4111-8111-111111111111';
const CLAIM_NODE = '22222222-2222-4222-8222-222222222222';
const GROUND_NODE = '33333333-3333-4333-8333-333333333333';
const PLAIN_NODE = '44444444-4444-4444-8444-444444444444';
const GROUP_NODE = '55555555-5555-4555-8555-555555555555';
const PLAIN_EDGE = '66666666-6666-4666-8666-666666666666';
const KIND_EDGE = '77777777-7777-4777-8777-777777777777';
const MISSING = '88888888-8888-4888-8888-888888888888';

const TEMPLATE_ID = 'template.toulmin-sheet';
const KIND_PROPERTY = `${TEMPLATE_ID}.kind`;
const CLAIM = 'kind-claim';
const GROUND = 'kind-ground';
const SUPPORTS = 'kind-supports';
const REBUTS = 'kind-rebuts';
const DISCUSSION = 'kind-discussion';

/** 主張・根拠と、根拠 → 主張の edge 種別 (`extraEdge` で 2 つ目を足すと候補が複数になる) */
function toulmin(extraEdge = false): Template {
  return TemplateSchema.parse({
    id: TEMPLATE_ID,
    name: 'toulmin',
    nodeKinds: [
      { id: CLAIM, label: '主張', defaults: { strength: 'normal' } },
      { id: GROUND, label: '根拠' },
      { id: DISCUSSION, label: '議論', nodeType: 'group' },
    ],
    edgeKinds: [
      { id: SUPPORTS, label: '支える', from: [GROUND], to: [CLAIM] },
      ...(extraEdge
        ? [{ id: REBUTS, label: '反駁する', from: [GROUND], to: [CLAIM] }]
        : []),
    ],
  });
}

const sheet = {
  id: SHEET,
  name: '議論',
  nodes: [
    {
      id: CLAIM_NODE,
      content: '週休 3 日',
      label: '主張',
      properties: { [KIND_PROPERTY]: CLAIM },
    },
    {
      id: GROUND_NODE,
      content: '生産性',
      label: '根拠',
      properties: { [KIND_PROPERTY]: GROUND },
    },
    { id: PLAIN_NODE, content: 'メモ', properties: { priority: 'high' } },
    { id: GROUP_NODE, content: '束', nodeType: 'group' },
  ],
  edges: [
    { id: PLAIN_EDGE, source: PLAIN_NODE, target: CLAIM_NODE, label: '関係' },
    {
      id: KIND_EDGE,
      source: GROUND_NODE,
      target: CLAIM_NODE,
      label: '支える',
      properties: { [KIND_PROPERTY]: SUPPORTS },
    },
  ],
  layouts: [
    { nodeId: CLAIM_NODE, x: 0, y: 0, width: 160, height: 80 },
    { nodeId: GROUND_NODE, x: 200, y: 300, width: 160, height: 100 },
  ],
} as unknown as Sheet;

/** 同じ File のもう 1 枚の Sheet (参照の graph node が指す先、#347) */
const OTHER_SHEET = '99999999-9999-4999-8999-999999999999' as SheetId;

const ctx = (extraEdge = false): ToolContext => ({
  sheet,
  templates: [toulmin(extraEdge)],
  sheets: [
    { id: SHEET as SheetId, name: '議論' },
    { id: OTHER_SHEET, name: 'ATProto' },
  ],
});

/** 道具が出す op の種類 (道具 1 回 = GraphEvent 1 つ = batch 1 つ) */
const kinds = (event: GraphEvent) =>
  graphEventToOps(event).map((op) => op.kind);

describe('道具 → op (1 対 1)', () => {
  test('addNode は node.add と位置の node.setLayout', () => {
    const { event, nodeId } = addNode(ctx(), { content: 'x', x: 10, y: 20 });
    expect(kinds(event)).toEqual(['node.add', 'node.setLayout']);
    expect(graphEventToOps(event)[1]).toMatchObject({
      target: nodeId,
      x: 10,
      y: 20,
    });
  });

  test.each([
    [
      'setNodeContent',
      () => setNodeContent(ctx(), { nodeId: PLAIN_NODE, content: 'y' }),
      ['node.setContent'],
    ],
    [
      'setNodeProperty',
      () =>
        setNodeProperty(ctx(), {
          nodeId: PLAIN_NODE,
          name: 'due',
          value: '明日',
        }),
      ['node.setProperty'],
    ],
    [
      'moveNode',
      () => moveNode(ctx(), { nodeId: CLAIM_NODE, x: 5, y: 6 }),
      ['node.setLayout'],
    ],
    [
      'removeNode',
      () => removeNode(ctx(), { nodeId: PLAIN_NODE }),
      ['node.remove'],
    ],
    [
      'addEdge',
      () => addEdge(ctx(), { source: PLAIN_NODE, target: GROUP_NODE }).event,
      ['edge.add'],
    ],
    [
      'setEdgeLabel',
      () => setEdgeLabel(ctx(), { edgeId: PLAIN_EDGE, label: '新' }),
      ['edge.setLabel'],
    ],
    [
      'setEdgeProperty',
      () => setEdgeProperty(ctx(), { edgeId: PLAIN_EDGE, name: 'w', value: 1 }),
      ['edge.setProperty'],
    ],
    [
      'removeEdge',
      () => removeEdge(ctx(), { edgeId: PLAIN_EDGE }),
      ['edge.remove'],
    ],
  ] as const)('%s', (_, make, expected) => {
    expect(kinds(make())).toEqual([...expected]);
  });

  test('setNodeProperty は変えた 1 つだけを書き、他の property は触らない', () => {
    const ops = graphEventToOps(
      setNodeProperty(ctx(), {
        nodeId: PLAIN_NODE,
        name: 'due',
        value: '明日',
      }),
    );
    expect(ops).toEqual([
      {
        kind: 'node.setProperty',
        target: PLAIN_NODE as NodeId,
        name: 'due',
        value: '明日',
      },
    ]);
  });

  test('value を省くと property を消す', () => {
    const ops = graphEventToOps(
      setNodeProperty(ctx(), { nodeId: PLAIN_NODE, name: 'priority' }),
    );
    expect(ops).toEqual([
      {
        kind: 'node.setProperty',
        target: PLAIN_NODE as NodeId,
        name: 'priority',
      },
    ]);
  });
});

describe('種別', () => {
  test('種別を付けて node を足すと、label・種別プロパティ・種類の既定値が入る', () => {
    const { event } = addNode(ctx(), { content: '主張する', kind: CLAIM });
    expect(graphEventToOps(event)[0]).toMatchObject({
      kind: 'node.add',
      label: '主張',
      properties: { strength: 'normal', [KIND_PROPERTY]: CLAIM },
    });
  });

  test('見た目を持つ種類 (group) で足すと、その見た目の node になる (#406)', () => {
    const { event } = addNode(ctx(), { content: '', kind: DISCUSSION });
    expect(graphEventToOps(event)[0]).toMatchObject({
      kind: 'node.add',
      label: '議論',
      nodeType: 'group',
    });
  });

  test('template の名前空間の既定値は写さず、名前空間の外の既定値は写す (template-update K12)', () => {
    const t = TemplateSchema.parse({
      ...toulmin(),
      nodeKinds: [
        ...toulmin().nodeKinds.filter((k) => k.id !== CLAIM),
        {
          id: CLAIM,
          label: '主張',
          defaults: {
            [`${TEMPLATE_ID}.owner`]: 'alice',
            'app.conversensus.request.addressee': [],
          },
        },
      ],
    });
    const { event } = addNode(
      { ...ctx(), templates: [t] },
      {
        content: 'x',
        kind: CLAIM,
      },
    );
    expect(graphEventToOps(event)[0]).toMatchObject({
      properties: {
        'app.conversensus.request.addressee': [],
        [KIND_PROPERTY]: CLAIM,
      },
    });
    expect(
      (graphEventToOps(event)[0] as { properties: Record<string, unknown> })
        .properties,
    ).not.toHaveProperty(`${TEMPLATE_ID}.owner`);
  });

  test('template が値を決めている property (editable: false) は、足すときも書き換えるときも断る (T8)', () => {
    const fixed = `${TEMPLATE_ID}.owner`;
    const t = TemplateSchema.parse({
      ...toulmin(),
      nodeKinds: toulmin().nodeKinds.map((k) =>
        k.id === CLAIM
          ? {
              ...k,
              defaults: { [fixed]: 'alice' },
              schema: { [fixed]: { editable: false } },
            }
          : k,
      ),
    });
    const c: ToolContext = { ...ctx(), templates: [t] };
    expect(() =>
      setNodeProperty(c, { nodeId: CLAIM_NODE, name: fixed, value: 'bob' }),
    ).toThrow(/editable: false/);
    expect(() =>
      addNode(c, {
        content: 'x',
        kind: CLAIM,
        properties: { [fixed]: 'bob' },
      }),
    ).toThrow(/editable: false/);
    // 種類を持たない node なら、同じ名前でも書ける (template の制約の外)
    expect(() =>
      setNodeProperty(c, { nodeId: PLAIN_NODE, name: fixed, value: 'bob' }),
    ).not.toThrow();
  });

  test('知らない種別は断る', () => {
    expect(() =>
      addNode(ctx(), { content: 'x', kind: 'kind-unknown' }),
    ).toThrow(ToolError);
  });

  test('種別プロパティと system の property は書けない', () => {
    expect(() =>
      setNodeProperty(ctx(), {
        nodeId: CLAIM_NODE,
        name: KIND_PROPERTY,
        value: GROUND,
      }),
    ).toThrow(/種別/);
    expect(() =>
      setNodeProperty(ctx(), {
        nodeId: PLAIN_NODE,
        name: 'app.conversensus.image',
        value: 1,
      }),
    ).toThrow(/本体/);
    expect(() =>
      addNode(ctx(), { content: 'x', properties: { [KIND_PROPERTY]: CLAIM } }),
    ).toThrow(ToolError);
  });

  test('edge の種別の候補が 1 つなら自動で付く', () => {
    const { event } = addEdge(ctx(), {
      source: GROUND_NODE,
      target: CLAIM_NODE,
    });
    expect(graphEventToOps(event)[0]).toMatchObject({
      kind: 'edge.add',
      label: '支える',
      properties: { [KIND_PROPERTY]: SUPPORTS },
    });
  });

  test('候補が複数なら選ばせ、選べば付く', () => {
    expect(() =>
      addEdge(ctx(true), { source: GROUND_NODE, target: CLAIM_NODE }),
    ).toThrow(/選んで/);
    const { event } = addEdge(ctx(true), {
      source: GROUND_NODE,
      target: CLAIM_NODE,
      kind: REBUTS,
    });
    expect(graphEventToOps(event)[0]).toMatchObject({ label: '反駁する' });
  });

  test('片端が「任意」の種類は自動で付かず、kind を渡さなければラベルなしで繋ぐ (template-update K15)', () => {
    // 主張 → 任意の node の種類 (接地の慣習の external)
    const withExternal = TemplateSchema.parse({
      ...toulmin(),
      edgeKinds: [
        ...toulmin().edgeKinds,
        { id: 'kind-external', label: 'external', from: [CLAIM], to: ['*'] },
      ],
    });
    const c: ToolContext = { ...ctx(), templates: [withExternal] };
    const plain = addEdge(c, { source: CLAIM_NODE, target: PLAIN_NODE });
    expect(graphEventToOps(plain.event)[0]).toMatchObject({ kind: 'edge.add' });
    expect(graphEventToOps(plain.event)[0]).not.toHaveProperty('label');
    expect(graphEventToOps(plain.event)[0]).not.toHaveProperty('properties');
    // 渡せば付く
    const external = addEdge(c, {
      source: CLAIM_NODE,
      target: PLAIN_NODE,
      kind: 'kind-external',
    });
    expect(graphEventToOps(external.event)[0]).toMatchObject({
      label: 'external',
      properties: { [KIND_PROPERTY]: 'kind-external' },
    });
  });

  test('同じ template の要素どうしで候補が無ければ繋げない', () => {
    expect(() =>
      addEdge(ctx(), { source: CLAIM_NODE, target: GROUND_NODE }),
    ).toThrow(/繋げない/);
  });

  test('種別の無い node どうしは自由に繋げ、label も付けられる', () => {
    const { event } = addEdge(ctx(), {
      source: PLAIN_NODE,
      target: GROUP_NODE,
      label: '参照',
    });
    expect(graphEventToOps(event)[0]).toMatchObject({ label: '参照' });
    expect(graphEventToOps(event)[0]).not.toHaveProperty('properties');
  });

  test('種別のある edge の label は変えられない', () => {
    expect(() =>
      setEdgeLabel(ctx(), { edgeId: KIND_EDGE, label: '別' }),
    ).toThrow(ToolError);
  });
});

describe('検め', () => {
  test('無い node・edge を指すと断る', () => {
    expect(() =>
      setNodeContent(ctx(), { nodeId: MISSING, content: 'x' }),
    ).toThrow(/無い/);
    expect(() => removeEdge(ctx(), { edgeId: MISSING })).toThrow(/無い/);
    expect(() =>
      addEdge(ctx(), { source: MISSING, target: CLAIM_NODE }),
    ).toThrow(/無い/);
  });

  test('group でない node の中には入れない', () => {
    expect(() =>
      addNode(ctx(), { content: 'x', parentId: PLAIN_NODE }),
    ).toThrow(/group/);
  });
});

describe('参照の graph node (#347)', () => {
  test('sheetRef を渡すと、その Sheet を指す graph node を足す (本文は Sheet の名前、label は graph)', () => {
    const { event } = addNode(ctx(), { sheetRef: OTHER_SHEET });
    if (event.type !== 'NODE_ADDED') throw new Error('NODE_ADDED でない');
    expect(event.data.content).toBe('ATProto');
    expect(event.data.label).toBe(GRAPH_NODE_LABEL);
    expect(event.data.properties).toEqual({
      [SHEET_REF_PROPERTY]: OTHER_SHEET,
    });
    expect(kinds(event)).toEqual(['node.add', 'node.setLayout']);
  });

  test('自分の Sheet も指せる (目次に自身を載せる)', () => {
    const { event } = addNode(ctx(), { sheetRef: SHEET });
    if (event.type !== 'NODE_ADDED') throw new Error('NODE_ADDED でない');
    expect(event.data.content).toBe('議論');
  });

  test('同じ File に無い Sheet は指せない', () => {
    expect(() => addNode(ctx(), { sheetRef: MISSING })).toThrow(
      /同じ File の Sheet だけ/,
    );
  });

  test('種別・本文と一緒には渡せない (黙って捨てずに断る)', () => {
    expect(() =>
      addNode(ctx(), { sheetRef: OTHER_SHEET, kind: CLAIM }),
    ).toThrow(/種別を付けられない/);
    expect(() =>
      addNode(ctx(), { sheetRef: OTHER_SHEET, content: '別名' }),
    ).toThrow(/content は渡さない/);
  });

  test('content も sheetRef も無ければ断る', () => {
    expect(() => addNode(ctx(), {})).toThrow(/どちらかが要る/);
  });

  test('sheetRef を property で直に書くことはできない (system の property)', () => {
    expect(() =>
      addNode(ctx(), {
        content: 'x',
        properties: { [SHEET_REF_PROPERTY]: OTHER_SHEET },
      }),
    ).toThrow(/本体の property/);
  });

  test('🔴 参照の graph node の本文は set_node_content で変えられない (効かないのに成功と返さない)', () => {
    // 名前は畳み込みが指す Sheet の名前で上書きするので、書いても画面にも encoding にも出ない
    const { event } = addNode(ctx(), { sheetRef: OTHER_SHEET });
    const c: ToolContext = {
      ...ctx(),
      sheet: { ...sheet, nodes: [...sheet.nodes, event.data] },
    };
    expect(() =>
      setNodeContent(c, { nodeId: event.nodeId, content: '別名' }),
    ).toThrow(/Sheet の名前を変える/);
  });
});

describe('画像の node (#431)', () => {
  const image = (cid: string): ImageBlobRef => ({
    $type: 'blob',
    ref: { $link: cid as ImageBlobRef['ref']['$link'] },
    mimeType: 'image/png' as ImageBlobRef['mimeType'],
    size: 3,
  });

  test('addImageNode: 見た目が画像で、画像の参照を system の property に持つ node を足す。キャプションは任意', () => {
    const { event } = addImageNode(ctx(), {
      image: image('cid-1'),
      properties: {
        'diagram.source': 'graph TD; A-->B',
        'diagram.format': 'mermaid',
      },
    });
    if (event.type !== 'NODE_ADDED') throw new Error('NODE_ADDED でない');
    expect(event.data.nodeType).toBe('image');
    expect(event.data.content).toBe('');
    expect(event.data.properties).toEqual({
      'diagram.source': 'graph TD; A-->B',
      'diagram.format': 'mermaid',
      [IMAGE_PROPERTY_KEY]: image('cid-1'),
    });
    expect(kinds(event)).toEqual(['node.add', 'node.setLayout']);
  });

  test('🔴 prepareImageNode: 断る引数は、画像を受け取る前 (blob を置く前) に断る', () => {
    // 画像を先に置くと、断った呼び出しの blob が手元の正典に残る
    expect(() => prepareImageNode(ctx(), { kind: DISCUSSION })).toThrow(
      /group の種類/,
    );
    expect(() => prepareImageNode(ctx(), { kind: 'no-such-kind' })).toThrow(
      /種別/,
    );
    const { event } = prepareImageNode(ctx(), {})(image('c'));
    expect(event.data.nodeType).toBe('image');
  });

  test('addImageNode: 種別も付けられる (State Machine などの種別の node を図にする)。group の種別は断る', () => {
    const { event } = addImageNode(ctx(), { image: image('c'), kind: CLAIM });
    if (event.type !== 'NODE_ADDED') throw new Error('NODE_ADDED でない');
    expect(event.data.label).toBe('主張');
    expect(event.data.nodeType).toBe('image');
    expect(() =>
      addImageNode(ctx(), { image: image('c'), kind: DISCUSSION }),
    ).toThrow(/group の種類/);
  });

  test('setNodeImage: 画像の参照とソースを 1 つの event で差し替える (図とソースが食い違わない)', () => {
    const imageNode = '12121212-1212-4121-8121-121212121212';
    const c: ToolContext = {
      ...ctx(),
      sheet: {
        ...sheet,
        nodes: [
          ...sheet.nodes,
          {
            id: imageNode as NodeId,
            content: '状態遷移',
            nodeType: 'image',
            properties: {
              [IMAGE_PROPERTY_KEY]: image('old'),
              'diagram.source': '古い',
              keep: 1,
            },
          },
        ],
      },
    };
    const event = setNodeImage(c, {
      nodeId: imageNode,
      image: image('new'),
      properties: { 'diagram.source': '新しい' },
    });
    if (event.type !== 'NODE_PROPERTIES_CHANGED')
      throw new Error('NODE_PROPERTIES_CHANGED でない');
    expect(event.to).toEqual({
      [IMAGE_PROPERTY_KEY]: image('new'),
      'diagram.source': '新しい',
      keep: 1,
    });
    // 1 つの batch に乗る: 画像と source の 2 つの node.setProperty
    expect(kinds(event)).toEqual(['node.setProperty', 'node.setProperty']);
  });

  test('setNodeImage: 画像の node でないもの・system の property は断る', () => {
    expect(() =>
      setNodeImage(ctx(), { nodeId: PLAIN_NODE, image: image('x') }),
    ).toThrow(/画像の node ではない/);
    expect(() => imageNodeOf(ctx(), MISSING)).toThrow(/無い/);
  });
});

describe('自動で置く', () => {
  test('位置を省くと、同じ親の一番下の node の下に置く', () => {
    expect(autoPlace(sheet, undefined)).toEqual({ x: 0, y: 300 + 100 + 40 });
  });

  test('空の group の中は枠の内側から始める', () => {
    const at = autoPlace(sheet, GROUP_NODE as NodeId);
    expect(at.x).toBeGreaterThan(0);
    expect(at.y).toBeGreaterThan(0);
  });

  test('性質: どんな兄弟の並びでも、自動の位置の箱は兄弟の箱と重ならない', () => {
    const box = fc.record({
      x: fc.integer({ min: -2000, max: 2000 }),
      y: fc.integer({ min: -2000, max: 2000 }),
      width: fc.integer({ min: 1, max: 400 }),
      height: fc.oneof(fc.integer({ min: 1, max: 400 }), fc.constant('auto')),
    });
    fc.assert(
      fc.property(fc.array(box, { maxLength: 6 }), (boxes) => {
        const ids = boxes.map(() => crypto.randomUUID());
        const s = {
          ...sheet,
          nodes: ids.map((id) => ({ id, content: '' })),
          layouts: boxes.map((b, i) => ({ nodeId: ids[i], ...b })),
        } as unknown as Sheet;
        const at = autoPlace(s, undefined);
        for (const b of boxes) {
          const h =
            typeof b.height === 'number' ? b.height : DEFAULT_NODE_STYLE.height;
          // 縦に離れていれば重ならない (自動の位置は全員より下に置く)
          expect(
            at.y >= b.y + h || at.y + DEFAULT_NODE_STYLE.height <= b.y,
          ).toBe(true);
        }
      }),
    );
  });
});
