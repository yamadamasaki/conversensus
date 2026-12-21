import { describe, expect, test } from 'bun:test';
import fc from 'fast-check';
import {
  type EdgeId,
  EdgeIdSchema,
  type FileId,
  FileIdSchema,
  type NodeId,
  NodeIdSchema,
  type SheetId,
  SheetIdSchema,
  TemplateIdSchema,
} from '../schemas';
import {
  isFileDeleted,
  orderBatches,
  projectBatches,
  projectFile,
  toSheet,
} from './project';
import { SYSTEM_PROPERTY_PREFIX } from './properties';
import {
  type Batch,
  BatchIdSchema,
  isFileOp,
  type Op,
  OpSchema,
} from './unified';

const nid = (): NodeId => NodeIdSchema.parse(crypto.randomUUID());
const eid = (): EdgeId => EdgeIdSchema.parse(crypto.randomUUID());
const sid = (): SheetId => SheetIdSchema.parse(crypto.randomUUID());
const fid = (): FileId => FileIdSchema.parse(crypto.randomUUID());

const IMAGE = `${SYSTEM_PROPERTY_PREFIX}image`;
const IMAGE_URL = `${SYSTEM_PROPERTY_PREFIX}imageUrl`;

function batch(clock: number, ops: Op[], timestamp = clock): Batch {
  return {
    id: BatchIdSchema.parse(crypto.randomUUID()),
    actor: 'local',
    clock,
    seq: clock,
    deps: {},
    timestamp,
    ops,
  };
}

/** sheetId 付きの content batch (グラフ内容 op) */
function contentBatch(clock: number, sheetId: SheetId, ops: Op[]): Batch {
  return { ...batch(clock, ops), sheetId };
}

/** actor を指定した batch (Phase 4d-3 の順序規則テスト用) */
function actorBatch(
  clock: number,
  actor: string,
  ops: Op[],
  timestamp = clock,
): Batch {
  return { ...batch(clock, ops, timestamp), actor };
}

describe('projectBatches', () => {
  test('node.add / edge.add で状態を構築する', () => {
    const a = nid();
    const b = nid();
    const e = eid();
    const g = projectBatches([
      batch(1, [
        { kind: 'node.add', target: a, content: 'A' },
        { kind: 'node.add', target: b, content: 'B' },
        { kind: 'edge.add', target: e, source: a, dest: b },
      ]),
    ]);
    expect(g.nodes.get(a)?.content).toBe('A');
    expect(g.edges.get(e)).toMatchObject({ source: a, target: b });
  });

  test('content は clock 昇順の畳み込みで LWW になる (投入順に依存しない)', () => {
    const a = nid();
    const older = batch(1, [
      { kind: 'node.setContent', target: a, content: 'old' },
    ]);
    const newer = batch(2, [
      { kind: 'node.setContent', target: a, content: 'new' },
    ]);
    const seed = batch(0, [{ kind: 'node.add', target: a, content: 'init' }]);
    // 投入順を入れ替えても clock 順に解決される
    const g = projectBatches([newer, seed, older]);
    expect(g.nodes.get(a)?.content).toBe('new');
  });

  test('node.remove は接続エッジをカスケード削除する', () => {
    const a = nid();
    const b = nid();
    const e = eid();
    const g = projectBatches([
      batch(1, [
        { kind: 'node.add', target: a, content: 'A' },
        { kind: 'node.add', target: b, content: 'B' },
        { kind: 'edge.add', target: e, source: a, dest: b },
      ]),
      batch(2, [{ kind: 'node.remove', target: a }]),
    ]);
    expect(g.nodes.has(a)).toBe(false);
    expect(g.edges.has(e)).toBe(false);
  });

  test('node.remove は子孫もカスケード削除する (孤児を残さない)', () => {
    const group = nid();
    const child = nid();
    const grandchild = nid();
    const outsider = nid();
    const inside = eid();
    const g = projectBatches([
      batch(1, [
        { kind: 'node.add', target: group, content: 'G' },
        { kind: 'node.add', target: child, content: 'C', parentId: group },
        {
          kind: 'node.add',
          target: grandchild,
          content: 'GC',
          parentId: child,
        },
        { kind: 'node.add', target: outsider, content: 'O' },
        {
          kind: 'edge.add',
          target: inside,
          source: grandchild,
          dest: outsider,
        },
      ]),
      batch(2, [{ kind: 'node.remove', target: group }]),
    ]);

    expect(g.nodes.has(child)).toBe(false);
    expect(g.nodes.has(grandchild)).toBe(false);
    expect(g.nodes.has(outsider)).toBe(true);
    // 端点を失うエッジも消える
    expect(g.edges.has(inside)).toBe(false);
  });

  // --- add-wins / tombstone (Phase 3 T2) ---
  //
  // 「判断を保留するなら情報を消さない方に倒す」(`spec/merging.md`)。競合の決着 (DtR) の
  // 前に対象が消えると議論する物が無くなるので、削除は **tombstone** にする。

  test('削除した要素は removed に残る (projection から消えるのではない)', () => {
    const a = nid();
    const g = projectBatches([
      batch(1, [{ kind: 'node.add', target: a, content: 'A' }]),
      batch(2, [{ kind: 'node.remove', target: a }]),
    ]);
    // 既定の表示からは外れる (toSheet は live しか出さない)
    expect(g.nodes.has(a)).toBe(false);
    // が、値は残っている — 競合の通知や ghost 表示から引ける
    expect(g.removed.nodes.get(a)?.content).toBe('A');
  });

  test('🔴 削除の後の編集は tombstone を解く (add-wins)', () => {
    // これが add-wins の中身である。clock-LWW のままだと編集が無言の no-op になり、
    // 「消えた上に編集も失われた」になる
    const a = nid();
    const g = projectBatches([
      batch(1, [{ kind: 'node.add', target: a, content: 'A' }]),
      batch(2, [{ kind: 'node.remove', target: a }]),
      batch(3, [{ kind: 'node.setContent', target: a, content: '編集' }]),
    ]);
    expect(g.nodes.get(a)?.content).toBe('編集');
    expect(g.removed.nodes.has(a)).toBe(false);
  });

  test("🔴 グループを消した後に子を編集すると、親ごと戻る (S2')", () => {
    // 子だけ戻すと親の居ない孤児になる。**存在の主張は祖先まで遡って効く**
    const group = nid();
    const child = nid();
    const g = projectBatches([
      batch(1, [
        { kind: 'node.add', target: group, content: 'G' },
        { kind: 'node.add', target: child, content: 'C', parentId: group },
      ]),
      batch(2, [{ kind: 'node.remove', target: group }]),
      batch(3, [{ kind: 'node.setContent', target: child, content: '編集' }]),
    ]);
    expect(g.nodes.has(group)).toBe(true);
    expect(g.nodes.get(child)?.content).toBe('編集');
    expect(g.removed.nodes.size).toBe(0);
  });

  test('編集の後の削除は消える (削除が効かなくなるわけではない)', () => {
    // add-wins は「削除を無効にする」ことではない。**後から来た主張が勝つ**だけで、
    // 誰も触っていない削除はそのまま通る — でなければ何も消せなくなる
    const a = nid();
    const g = projectBatches([
      batch(1, [{ kind: 'node.add', target: a, content: 'A' }]),
      batch(2, [{ kind: 'node.setContent', target: a, content: '編集' }]),
      batch(3, [{ kind: 'node.remove', target: a }]),
    ]);
    expect(g.nodes.has(a)).toBe(false);
    expect(g.removed.nodes.get(a)?.content).toBe('編集');
  });

  test('layout / style は tombstone を解かない', () => {
    // 位置を動かすことは「在るべきだ」という主張ではない。layout の競合は
    // 「通知のみで DtR を起動しない」種別でもある (`prerequisitesOf` と同じ線引き)
    const a = nid();
    const g = projectBatches([
      batch(1, [{ kind: 'node.add', target: a, content: 'A' }]),
      batch(2, [{ kind: 'node.remove', target: a }]),
      batch(3, [{ kind: 'node.setLayout', target: a, x: 1, y: 2 }]),
      batch(4, [
        { kind: 'node.setStyle', target: a, style: { stroke: '#f00' } },
      ]),
    ]);
    expect(g.nodes.has(a)).toBe(false);
    expect(g.removed.nodes.has(a)).toBe(true);
  });

  test('エッジを張り直すと、両端のノードも戻る (端点の無いエッジは在れない)', () => {
    const a = nid();
    const b = nid();
    const e = eid();
    const g = projectBatches([
      batch(1, [
        { kind: 'node.add', target: a, content: 'A' },
        { kind: 'node.add', target: b, content: 'B' },
      ]),
      batch(2, [{ kind: 'node.remove', target: a }]),
      batch(3, [{ kind: 'edge.add', target: e, source: a, dest: b }]),
    ]);
    expect(g.nodes.has(a)).toBe(true);
    expect(g.edges.has(e)).toBe(true);
  });

  test('カスケードで消えた要素も removed に残る', () => {
    const group = nid();
    const child = nid();
    const e = eid();
    const outsider = nid();
    const g = projectBatches([
      batch(1, [
        { kind: 'node.add', target: group, content: 'G' },
        { kind: 'node.add', target: child, content: 'C', parentId: group },
        { kind: 'node.add', target: outsider, content: 'O' },
        { kind: 'edge.add', target: e, source: child, dest: outsider },
      ]),
      batch(2, [{ kind: 'node.remove', target: group }]),
    ]);
    expect([...g.removed.nodes.keys()].sort()).toEqual([group, child].sort());
    expect([...g.removed.edges.keys()]).toEqual([e]);
    expect(g.nodes.has(outsider)).toBe(true);
  });

  test('file.remove は add-wins にしない (remove-wins で sticky のまま)', () => {
    // File の削除には「再作成」に相当する op が無いので add-wins にする意味が無い
    // (ANA-127)。ここを一緒に倒さないことを固定する
    const f = fid();
    const s = sid();
    const a = nid();
    const batches = [
      batch(1, [{ kind: 'sheet.create', target: s, name: 'S' }]),
      contentBatch(2, s, [{ kind: 'node.add', target: a, content: 'A' }]),
      batch(3, [{ kind: 'file.remove' }]),
      contentBatch(4, s, [
        { kind: 'node.setContent', target: a, content: '後から編集' },
      ]),
    ];
    expect(isFileDeleted(batches)).toBe(true);
    // グラフ側の編集は file の削除を取り消さない
    expect(projectFile(batches, f).sheets).toHaveLength(1);
  });

  test('子が親より後に node.add されていても子孫を取りこぼさない', () => {
    const group = nid();
    const child = nid();
    const g = projectBatches([
      // 子を先に作り、後から setParent で group にぶら下げる
      batch(1, [
        { kind: 'node.add', target: child, content: 'C' },
        { kind: 'node.add', target: group, content: 'G' },
        { kind: 'node.setParent', target: child, parentId: group },
      ]),
      batch(2, [{ kind: 'node.remove', target: group }]),
    ]);

    expect(g.nodes.has(child)).toBe(false);
  });

  test('node.setLayout は移動 (x/y) と リサイズ (width/height) を部分更新で合成する', () => {
    const a = nid();
    const g = projectBatches([
      batch(1, [{ kind: 'node.add', target: a, content: 'A' }]),
      batch(2, [{ kind: 'node.setLayout', target: a, x: 10, y: 20 }]),
      batch(3, [{ kind: 'node.setLayout', target: a, width: 100, height: 50 }]),
    ]);
    expect(g.nodeLayouts.get(a)).toMatchObject({
      x: 10,
      y: 20,
      width: 100,
      height: 50,
    });
  });

  test('node.setProperty は触ったプロパティだけを畳み込む (#208)', () => {
    const a = nid();
    const g = projectBatches([
      batch(1, [
        { kind: 'node.add', target: a, content: 'A', properties: { keep: 1 } },
      ]),
      batch(2, [
        { kind: 'node.setProperty', target: a, name: 'foo', value: 2 },
      ]),
      batch(3, [
        { kind: 'node.setProperty', target: a, name: 'foo', value: 3 },
      ]),
    ]);
    expect(g.nodes.get(a)?.properties).toEqual({ keep: 1, foo: 3 });
  });

  test('node.setProperty の値の省略はそのプロパティの削除である', () => {
    const a = nid();
    const g = projectBatches([
      batch(1, [
        {
          kind: 'node.add',
          target: a,
          content: 'A',
          properties: { keep: 1, gone: 2 },
        },
      ]),
      batch(2, [{ kind: 'node.setProperty', target: a, name: 'gone' }]),
    ]);
    expect(g.nodes.get(a)?.properties).toEqual({ keep: 1 });
  });

  test('旧名のプロパティは projection で新名へ寄る (#137)', () => {
    // op-log は書き換えられないので、旧名の op はログに残り続ける。読む側で寄せることで
    // projection されたグラフには新名しか現れない
    const a = nid();
    const g = projectBatches([
      batch(1, [
        {
          kind: 'node.add',
          target: a,
          content: 'A',
          properties: { image: 'blob-ref', 期限: '明日' },
        },
      ]),
      batch(2, [
        { kind: 'node.setProperty', target: a, name: 'imageUrl', value: 'u' },
      ]),
    ]);
    expect(g.nodes.get(a)?.properties).toEqual({
      [IMAGE]: 'blob-ref',
      [IMAGE_URL]: 'u',
      期限: '明日',
    });
  });

  test('旧名の op が新名で書かれたプロパティを上書きする (#137)', () => {
    // 移行期には端末ごとに新旧の名前が混じる。別プロパティと見なすと、片方の編集が
    // 相手から見えないまま両方が残ってしまう
    const a = nid();
    const g = projectBatches([
      batch(1, [{ kind: 'node.add', target: a, content: 'A' }]),
      batch(2, [
        { kind: 'node.setProperty', target: a, name: IMAGE_URL, value: 'new' },
      ]),
      batch(3, [
        { kind: 'node.setProperty', target: a, name: 'imageUrl', value: 'old' },
      ]),
    ]);
    expect(g.nodes.get(a)?.properties).toEqual({ [IMAGE_URL]: 'old' });
  });

  test('旧形式の node.setProperties も読む (置換のまま)', () => {
    // 既存の op-log には置換の op が積まれている。新規には発行しないが、読めなくなると
    // 過去のグラフが再現できない (#208)
    const a = nid();
    const g = projectBatches([
      batch(1, [
        { kind: 'node.add', target: a, content: 'A', properties: { old: 1 } },
      ]),
      batch(2, [
        { kind: 'node.setProperties', target: a, properties: { new: 2 } },
      ]),
      batch(3, [
        { kind: 'node.setProperty', target: a, name: 'added', value: 3 },
      ]),
    ]);
    expect(g.nodes.get(a)?.properties).toEqual({ new: 2, added: 3 });
  });

  test('edge.setProperty も同じ規則で畳み込む', () => {
    const a = nid();
    const b = nid();
    const e = eid();
    const g = projectBatches([
      batch(1, [
        { kind: 'node.add', target: a, content: 'A' },
        { kind: 'node.add', target: b, content: 'B' },
        {
          kind: 'edge.add',
          target: e,
          source: a,
          dest: b,
          properties: { keep: 1 },
        },
      ]),
      batch(2, [
        { kind: 'edge.setProperty', target: e, name: 'foo', value: 2 },
      ]),
    ]);
    expect(g.edges.get(e)?.properties).toEqual({ keep: 1, foo: 2 });
  });

  test('presentation op は presentation マップに入り、意味的な状態に影響しない', () => {
    const e = eid();
    const a = nid();
    const b = nid();
    const g = projectBatches([
      batch(1, [
        { kind: 'node.add', target: a, content: 'A' },
        { kind: 'node.add', target: b, content: 'B' },
        { kind: 'edge.add', target: e, source: a, dest: b },
        { kind: 'edge.setStyle', target: e, style: { stroke: 'red' } },
      ]),
    ]);
    expect(g.presentation.get(e)).toEqual({ stroke: 'red' });
    expect(g.edges.get(e)?.properties).toBeUndefined();
  });

  test('label の位置 (edge.setLabelOffset) は edge の layout に載る (#409)', () => {
    // 以前は presentation マップにだけ入り、誰も読まずに読み直すと消えていた
    const e = eid();
    const g = projectBatches([
      batch(1, [
        { kind: 'edge.setLabelOffset', target: e, offsetX: 40, offsetY: -12 },
      ]),
    ]);
    expect(g.edgeLayouts.get(e)).toEqual({
      edgeId: e,
      labelOffsetX: 40,
      labelOffsetY: -12,
    });
  });

  test('付け替え (edge.reconnect) の接続点は layout に載り、省いた端は決めていない状態に戻る (#479)', () => {
    // 以前は接続点を捨てていて、付け替えても読み直すと最初の接続点に戻っていた
    const [a, b, c] = [nid(), nid(), nid()];
    const e = eid();
    const g = projectBatches([
      batch(1, [
        { kind: 'node.add', target: a, content: 'A' },
        { kind: 'node.add', target: b, content: 'B' },
        { kind: 'node.add', target: c, content: 'C' },
        { kind: 'edge.add', target: e, source: a, dest: b },
        {
          kind: 'edge.setLayout',
          target: e,
          sourceHandle: 'source-top',
          targetHandle: 'source-top',
          pathType: 'step',
        },
      ]),
      batch(2, [
        {
          kind: 'edge.reconnect',
          target: e,
          source: a,
          dest: c,
          targetHandle: 'source-left',
        },
      ]),
    ]);
    expect(g.edges.get(e)).toMatchObject({ source: a, target: c });
    expect(g.edgeLayouts.get(e)).toEqual({
      edgeId: e,
      targetHandle: 'source-left',
      pathType: 'step',
    });
  });

  test('手元に残った edge.setStyle の線種を拾う。後の edge.setLayout が勝つ (#409)', () => {
    // #409 より前の画面は線種を edge.setStyle に書いていた。手元の op-log の選択は戻す。
    // 読めない値は拾わない (presentation の style は何でも入りうる)
    const e = eid();
    const f = eid();
    const g = projectBatches([
      batch(1, [
        { kind: 'edge.setLayout', target: e, sourceHandle: 'source-top' },
        { kind: 'edge.setStyle', target: e, style: { pathType: 'step' } },
        { kind: 'edge.setStyle', target: f, style: { pathType: 'zigzag' } },
      ]),
    ]);
    expect(g.edgeLayouts.get(e)).toEqual({
      edgeId: e,
      sourceHandle: 'source-top',
      pathType: 'step',
    });
    expect(g.edgeLayouts.get(f)).toBeUndefined();

    const later = projectBatches([
      batch(1, [
        { kind: 'edge.setStyle', target: e, style: { pathType: 'step' } },
      ]),
      batch(2, [{ kind: 'edge.setLayout', target: e, pathType: 'straight' }]),
    ]);
    expect(later.edgeLayouts.get(e)?.pathType).toBe('straight');
  });

  test('toSheet は projection を Sheet 形式へ変換する', () => {
    const a = nid();
    const sheetId: SheetId = SheetIdSchema.parse(crypto.randomUUID());
    const g = projectBatches([
      batch(1, [
        { kind: 'node.add', target: a, content: 'A' },
        { kind: 'node.setLayout', target: a, x: 1, y: 2 },
      ]),
    ]);
    const sheet = toSheet(g, { id: sheetId, name: 'S' });
    expect(sheet.name).toBe('S');
    expect(sheet.nodes).toHaveLength(1);
    expect(sheet.layouts?.[0]).toMatchObject({ x: 1, y: 2 });
  });
});

describe('projectFile', () => {
  test('file メタ + sheet.create + content を GraphFile へ射影する', () => {
    const fileId = fid();
    const s1 = sid();
    const a = nid();
    const file = projectFile(
      [
        batch(1, [{ kind: 'file.setName', name: 'F' }]),
        batch(2, [{ kind: 'sheet.create', target: s1, name: 'S1' }]),
        contentBatch(3, s1, [{ kind: 'node.add', target: a, content: 'A' }]),
      ],
      fileId,
    );
    expect(file.id).toBe(fileId);
    expect(file.name).toBe('F');
    expect(file.sheets).toHaveLength(1);
    expect(file.sheets[0].name).toBe('S1');
    expect(file.sheets[0].nodes[0].content).toBe('A');
  });

  test('content は sheetId でグルーピングされる', () => {
    const s1 = sid();
    const s2 = sid();
    const a = nid();
    const b = nid();
    const file = projectFile(
      [
        batch(1, [{ kind: 'sheet.create', target: s1, name: 'S1' }]),
        batch(2, [{ kind: 'sheet.create', target: s2, name: 'S2' }]),
        contentBatch(3, s1, [{ kind: 'node.add', target: a, content: 'A' }]),
        contentBatch(4, s2, [{ kind: 'node.add', target: b, content: 'B' }]),
      ],
      fid(),
    );
    const sheet1 = file.sheets.find((s) => s.id === s1);
    const sheet2 = file.sheets.find((s) => s.id === s2);
    expect(sheet1?.nodes.map((n) => n.content)).toEqual(['A']);
    expect(sheet2?.nodes.map((n) => n.content)).toEqual(['B']);
  });

  test('sheet.remove でシートと content が射影から消える', () => {
    const s1 = sid();
    const a = nid();
    const file = projectFile(
      [
        batch(1, [{ kind: 'sheet.create', target: s1, name: 'S1' }]),
        contentBatch(2, s1, [{ kind: 'node.add', target: a, content: 'A' }]),
        batch(3, [{ kind: 'sheet.remove', target: s1 }]),
      ],
      fid(),
    );
    expect(file.sheets).toHaveLength(0);
  });

  test('sheet.reorder が順序を決め、order 外の live シートは createClock 昇順で末尾', () => {
    const s1 = sid();
    const s2 = sid();
    const s3 = sid();
    const file = projectFile(
      [
        batch(1, [{ kind: 'sheet.create', target: s1, name: 'S1' }]),
        batch(2, [{ kind: 'sheet.create', target: s2, name: 'S2' }]),
        batch(3, [{ kind: 'sheet.create', target: s3, name: 'S3' }]),
        // reorder は s3, s1 のみ指定 (s2 は order 外)
        batch(4, [{ kind: 'sheet.reorder', order: [s3, s1] }]),
      ],
      fid(),
    );
    // order 内 (s3, s1) の後に、order 外 live の s2 が createClock 昇順で追加
    expect(file.sheets.map((s) => s.id)).toEqual([s3, s1, s2]);
  });

  test('未作成シートの content batch は無視される (防御)', () => {
    const s1 = sid();
    const ghost = sid();
    const a = nid();
    const b = nid();
    const file = projectFile(
      [
        batch(1, [{ kind: 'sheet.create', target: s1, name: 'S1' }]),
        contentBatch(2, s1, [{ kind: 'node.add', target: a, content: 'A' }]),
        contentBatch(3, ghost, [{ kind: 'node.add', target: b, content: 'B' }]),
      ],
      fid(),
    );
    expect(file.sheets).toHaveLength(1);
    expect(file.sheets[0].nodes.map((n) => n.content)).toEqual(['A']);
  });

  test('sheet.setName / file.setDescription を LWW で反映する', () => {
    const s1 = sid();
    const file = projectFile(
      [
        batch(1, [{ kind: 'file.setName', name: 'F' }]),
        batch(2, [{ kind: 'sheet.create', target: s1, name: 'old' }]),
        batch(3, [{ kind: 'sheet.setName', target: s1, name: 'new' }]),
        batch(4, [{ kind: 'file.setDescription', description: 'desc' }]),
      ],
      fid(),
    );
    expect(file.description).toBe('desc');
    expect(file.sheets[0].name).toBe('new');
  });
});

describe('orderBatches の順序規則 (Phase 4d-3, 設計 §3.2b)', () => {
  test('単一 actor では timestamp を入れ替えても順序が変わらない (退行なしの固定)', () => {
    const a = nid();
    // clock は一意 (tick() の単調増加より同一 actor 内で必ずそうなる) なので
    // 第 2 キーは発動しない。timestamp を逆順にしても clock 順に解決される。
    const g = projectBatches([
      actorBatch(
        3,
        'local',
        [{ kind: 'node.setContent', target: a, content: '3rd' }],
        100,
      ),
      actorBatch(
        1,
        'local',
        [{ kind: 'node.add', target: a, content: '1st' }],
        300,
      ),
      actorBatch(
        2,
        'local',
        [{ kind: 'node.setContent', target: a, content: '2nd' }],
        200,
      ),
    ]);
    expect(g.nodes.get(a)?.content).toBe('3rd');
  });

  test('同一 clock で actor が異なるとき timestamp ではなく actor が順序を決める', () => {
    const a = nid();
    // 端末 A/B が同じ clock を発番する状況は構造的に起きる (設計 §1.1: 同一 snapshot から
    // genesis した端末は同じ連番 clock を seed する)。ここで timestamp を第 2 キーにすると
    // 端末のウォールクロックのずれが順序を左右してしまう。
    const seed = actorBatch(1, 'did:x#dev-a', [
      { kind: 'node.add', target: a, content: 'init' },
    ]);
    // timestamp は dev-b の方が古いが、順序は actor 昇順 (dev-a → dev-b) で決まるので
    // 最後に適用される dev-b が勝つ。
    const fromA = actorBatch(
      2,
      'did:x#dev-a',
      [{ kind: 'node.setContent', target: a, content: 'A' }],
      999,
    );
    const fromB = actorBatch(
      2,
      'did:x#dev-b',
      [{ kind: 'node.setContent', target: a, content: 'B' }],
      1,
    );

    expect(projectBatches([seed, fromA, fromB]).nodes.get(a)?.content).toBe(
      'B',
    );
    // 投入順を入れ替えても同じ結果 (決定論的な全順序)
    expect(projectBatches([fromB, seed, fromA]).nodes.get(a)?.content).toBe(
      'B',
    );
  });

  test('clock も actor も同じときは id が順序を決める', () => {
    const a = nid();
    const seed = actorBatch(1, 'dev', [
      { kind: 'node.add', target: a, content: 'init' },
    ]);
    const x = actorBatch(2, 'dev', [
      { kind: 'node.setContent', target: a, content: 'X' },
    ]);
    const y = actorBatch(2, 'dev', [
      { kind: 'node.setContent', target: a, content: 'Y' },
    ]);
    // id (UUID) の辞書順で後になる方が最後に適用され勝つ
    const expected = x.id.localeCompare(y.id) < 0 ? 'Y' : 'X';
    expect(projectBatches([seed, x, y]).nodes.get(a)?.content).toBe(expected);
    expect(projectBatches([y, x, seed]).nodes.get(a)?.content).toBe(expected);
  });
});

describe('foldFileStructure の現挙動の固定 (Phase 4d-3, 設計 §3.2 / §1.4)', () => {
  // 4d では foldFileStructure を変更しない。順序規則の変更が構造の畳み込みへ
  // どう波及するかを固定し、4e で改善するときの回帰検出点にする。

  test('sheet.setName は比較なしの逐次上書き — 「整列後の最終適用」が勝つ', () => {
    const s1 = sid();
    // clock 比較による LWW ではなく、orderBatches の整列結果で最後に来た op が勝つ。
    // 同一 clock では actor 昇順なので dev-b が勝つ。
    const file = projectFile(
      [
        actorBatch(1, 'dev-a', [
          { kind: 'sheet.create', target: s1, name: 'S' },
        ]),
        actorBatch(
          2,
          'dev-b',
          [{ kind: 'sheet.setName', target: s1, name: 'from-b' }],
          1,
        ),
        actorBatch(
          2,
          'dev-a',
          [{ kind: 'sheet.setName', target: s1, name: 'from-a' }],
          999,
        ),
      ],
      fid(),
    );
    expect(file.sheets[0].name).toBe('from-b');
  });

  test('sheet.reorder は最新が丸ごと勝つ (並行編集で片方の並べ替えが捨てられる)', () => {
    const s1 = sid();
    const s2 = sid();
    // 4e で見直す対象。現時点では「マージせず後勝ち」であることを固定する。
    const file = projectFile(
      [
        actorBatch(1, 'dev-a', [
          { kind: 'sheet.create', target: s1, name: 'S1' },
        ]),
        actorBatch(2, 'dev-a', [
          { kind: 'sheet.create', target: s2, name: 'S2' },
        ]),
        actorBatch(3, 'dev-a', [{ kind: 'sheet.reorder', order: [s2, s1] }]),
        actorBatch(3, 'dev-b', [{ kind: 'sheet.reorder', order: [s1, s2] }]),
      ],
      fid(),
    );
    // 同一 clock なので actor 昇順で dev-b が後、その order が全面採用される
    expect(file.sheets.map((s) => s.id)).toEqual([s1, s2]);
  });
});

describe('isFileDeleted (ANA-127)', () => {
  const live = (s1: SheetId): Batch[] => [
    batch(1, [{ kind: 'file.setName', name: 'F' }]),
    batch(2, [{ kind: 'sheet.create', target: s1, name: 'S1' }]),
  ];

  test('file.remove が無ければ false', () => {
    expect(isFileDeleted(live(sid()))).toBe(false);
  });

  test('空の op-log は false (削除ではなく「まだ何も無い」)', () => {
    expect(isFileDeleted([])).toBe(false);
  });

  test('file.remove があれば true', () => {
    const s1 = sid();
    expect(
      isFileDeleted([...live(s1), batch(3, [{ kind: 'file.remove' }])]),
    ).toBe(true);
  });

  test('他の op と同じ batch に混ざっていても検出する', () => {
    const s1 = sid();
    expect(
      isFileDeleted([
        ...live(s1),
        batch(3, [
          { kind: 'file.setName', name: 'F2' },
          { kind: 'file.remove' },
        ]),
      ]),
    ).toBe(true);
  });

  // remove-wins (sticky)。並行編集で削除より大きい clock の batch が後から来ても
  // 復活させない — ファイルには「再作成」に相当する op が無いため (設計 D1)。
  test('file.remove より後の op があっても true のまま (remove-wins)', () => {
    const s1 = sid();
    const s2 = sid();
    expect(
      isFileDeleted([
        ...live(s1),
        batch(3, [{ kind: 'file.remove' }]),
        batch(4, [{ kind: 'sheet.create', target: s2, name: 'S2' }]),
        batch(5, [{ kind: 'file.setName', name: 'まだ編集されている' }]),
      ]),
    ).toBe(true);
  });

  // 順序非依存であること = orderBatches を通さない生の受信列にも使える (設計 §4 D1 層 2)。
  test('batch の並び順に依存しない', () => {
    const s1 = sid();
    const deleted = batch(3, [{ kind: 'file.remove' }]);
    expect(isFileDeleted([deleted, ...live(s1)])).toBe(true);
  });

  // 削除済みでも projectFile 自体は従来通り射影する。隠すのは呼び出し側の責務で、
  // ここを変えると「削除したファイルを復元する」経路まで塞いでしまう。
  test('projectFile は削除済みでも中身を射影する (隠すのは呼び出し側)', () => {
    const s1 = sid();
    const file = projectFile(
      [...live(s1), batch(3, [{ kind: 'file.remove' }])],
      fid(),
    );
    expect(file.name).toBe('F');
    expect(file.sheets).toHaveLength(1);
  });
});

describe('node.add の label (Phase 5 P4)', () => {
  test('作成時の種別をそのまま持つ', () => {
    const a = nid();
    const g = projectBatches([
      batch(1, [{ kind: 'node.add', target: a, content: '', label: '主張' }]),
    ]);
    expect(g.nodes.get(a)?.label).toBe('主張');
  });

  test('種別なしで作れば label を持たない', () => {
    const a = nid();
    const g = projectBatches([
      batch(1, [{ kind: 'node.add', target: a, content: '' }]),
    ]);
    expect(g.nodes.get(a)?.label).toBeUndefined();
  });

  test('後から node.setLabel で上書きできる', () => {
    const a = nid();
    const g = projectBatches([
      batch(1, [{ kind: 'node.add', target: a, content: '', label: '主張' }]),
      batch(2, [{ kind: 'node.setLabel', target: a, label: '反論' }]),
    ]);
    expect(g.nodes.get(a)?.label).toBe('反論');
  });

  test('空文字を載せると種別が外れる', () => {
    const a = nid();
    const g = projectBatches([
      batch(1, [{ kind: 'node.add', target: a, content: '', label: '主張' }]),
      batch(2, [{ kind: 'node.setLabel', target: a, label: '' }]),
    ]);
    expect(g.nodes.get(a)?.label).toBe('');
  });
});

describe('node.setLabel (Phase 5 P1)', () => {
  test('種別名を node.label に書き、本文 (content) は触らない', () => {
    const a = nid();
    const g = projectBatches([
      batch(1, [{ kind: 'node.add', target: a, content: '本文' }]),
      batch(2, [{ kind: 'node.setLabel', target: a, label: '主張' }]),
    ]);
    expect(g.nodes.get(a)?.label).toBe('主張');
    expect(g.nodes.get(a)?.content).toBe('本文');
  });

  test('label と content は互いを消さない (別のフィールドである)', () => {
    const a = nid();
    const g = projectBatches([
      batch(1, [{ kind: 'node.add', target: a, content: '初期' }]),
      batch(2, [{ kind: 'node.setLabel', target: a, label: '反論' }]),
      batch(3, [{ kind: 'node.setContent', target: a, content: '書き直した' }]),
    ]);
    expect(g.nodes.get(a)?.label).toBe('反論');
    expect(g.nodes.get(a)?.content).toBe('書き直した');
  });

  test('label は clock 昇順の畳み込みで LWW になる (投入順に依存しない)', () => {
    const a = nid();
    const seed = batch(0, [{ kind: 'node.add', target: a, content: 'init' }]);
    const older = batch(1, [{ kind: 'node.setLabel', target: a, label: '旧' }]);
    const newer = batch(2, [{ kind: 'node.setLabel', target: a, label: '新' }]);
    const g = projectBatches([newer, seed, older]);
    expect(g.nodes.get(a)?.label).toBe('新');
  });

  test('既存ノードは label を持たない (種別は空でよい)', () => {
    const a = nid();
    const g = projectBatches([
      batch(1, [{ kind: 'node.add', target: a, content: 'A' }]),
    ]);
    expect(g.nodes.get(a)?.label).toBeUndefined();
  });

  test('対象が居なければ no-op (node を作らない)', () => {
    const g = projectBatches([
      batch(1, [{ kind: 'node.setLabel', target: nid(), label: '主張' }]),
    ]);
    expect(g.nodes.size).toBe(0);
  });

  test('削除済みノードへの setLabel は node.setContent と同じく復活させる', () => {
    const a = nid();
    const g = projectBatches([
      batch(1, [{ kind: 'node.add', target: a, content: 'A' }]),
      batch(2, [{ kind: 'node.remove', target: a }]),
      batch(3, [{ kind: 'node.setLabel', target: a, label: '主張' }]),
    ]);
    expect(g.nodes.get(a)?.label).toBe('主張');
  });

  test('toSheet は label を持ち出す', () => {
    const a = nid();
    const s = sid();
    const g = projectBatches([
      batch(1, [{ kind: 'node.add', target: a, content: 'A' }]),
      batch(2, [{ kind: 'node.setLabel', target: a, label: 'データ' }]),
    ]);
    const sheet = toSheet(g, { id: s, name: 'S' });
    expect(sheet.nodes[0]?.label).toBe('データ');
  });
});

describe('sheet.create の templateIds (Phase 5 P3)', () => {
  test('紐づけを projection から Sheet まで運ぶ', () => {
    const f = fid();
    const s = sid();
    const file = projectFile(
      [
        batch(1, [
          {
            kind: 'sheet.create',
            target: s,
            name: 'DtR',
            templateIds: [TemplateIdSchema.parse('jp.co.metabolics.toulmin')],
          },
        ]),
      ],
      f,
    );
    expect(file.sheets[0]?.templateIds).toEqual([
      TemplateIdSchema.parse('jp.co.metabolics.toulmin'),
    ]);
  });

  test('templateIds を持たない既存の op-log はそのまま通る (移行は要らない)', () => {
    const f = fid();
    const s = sid();
    const file = projectFile(
      [batch(1, [{ kind: 'sheet.create', target: s, name: 'S1' }])],
      f,
    );
    expect(file.sheets[0]?.name).toBe('S1');
    expect(file.sheets[0]?.templateIds).toBeUndefined();
  });

  test('sheet.setName では紐づけが変わらない (作成時にしか持たない, D1)', () => {
    const f = fid();
    const s = sid();
    const file = projectFile(
      [
        batch(1, [
          {
            kind: 'sheet.create',
            target: s,
            name: 'DtR',
            templateIds: [TemplateIdSchema.parse('jp.co.metabolics.toulmin')],
          },
        ]),
        batch(2, [{ kind: 'sheet.setName', target: s, name: '改名' }]),
      ],
      f,
    );
    expect(file.sheets[0]?.name).toBe('改名');
    expect(file.sheets[0]?.templateIds).toEqual([
      TemplateIdSchema.parse('jp.co.metabolics.toulmin'),
    ]);
  });

  test('シートを消して作り直すと紐づけも作り直される (add-wins の帰結)', () => {
    const f = fid();
    const s = sid();
    const file = projectFile(
      [
        batch(1, [
          {
            kind: 'sheet.create',
            target: s,
            name: 'DtR',
            templateIds: [TemplateIdSchema.parse('jp.co.metabolics.toulmin')],
          },
        ]),
        batch(2, [{ kind: 'sheet.remove', target: s }]),
        batch(3, [{ kind: 'sheet.create', target: s, name: '再作成' }]),
      ],
      f,
    );
    expect(file.sheets[0]?.templateIds).toBeUndefined();
  });
});

describe('sheet.create の templateIds は TemplateRef の配列 (step3 Phase 1 D7)', () => {
  test('template graph の切断面を指す参照も運ぶ', () => {
    const f = fid();
    const s = sid();
    const graphRef = { sheet: sid(), at: { 'did:plc:alice#dev': 3 } };
    const file = projectFile(
      [
        batch(1, [
          {
            kind: 'sheet.create',
            target: s,
            name: 'S',
            templateIds: [
              TemplateIdSchema.parse('jp.co.metabolics.toulmin'),
              graphRef,
            ],
          },
        ]),
      ],
      f,
    );
    expect(file.sheets[0]?.templateIds).toEqual([
      TemplateIdSchema.parse('jp.co.metabolics.toulmin'),
      graphRef,
    ]);
  });

  test('スキーマは作り込みの id と切断面の両方を受け、形の違うものは拒む', () => {
    const create = (templateIds: unknown) =>
      OpSchema.safeParse({
        kind: 'sheet.create',
        target: sid(),
        name: 'S',
        templateIds,
      }).success;
    // 既に op-log に載っている形 (作り込みの id の配列) はそのまま読める
    expect(create(['jp.co.metabolics.toulmin'])).toBe(true);
    expect(create([{ sheet: sid(), at: { 'did:plc:alice#dev': 3 } }])).toBe(
      true,
    );
    expect(create([{ sheet: 'not-a-uuid', at: {} }])).toBe(false);
    expect(create([{ sheet: sid() }])).toBe(false); // 切断面の無い参照は受けない
  });
});

describe('sheet.setProperty (step3 Phase 1 D7)', () => {
  const KIND = 'app.conversensus.sheetKind';

  test('シートにプロパティを置き、Sheet まで運ぶ', () => {
    const f = fid();
    const s = sid();
    const file = projectFile(
      [
        batch(1, [{ kind: 'sheet.create', target: s, name: 'S' }]),
        batch(2, [
          { kind: 'sheet.setProperty', target: s, name: KIND, value: 'x' },
        ]),
      ],
      f,
    );
    expect(file.sheets[0]?.properties).toEqual({ [KIND]: 'x' });
  });

  test('同じプロパティは全順序で後の値が勝つ。別のプロパティは独立に残る', () => {
    const f = fid();
    const s = sid();
    const file = projectFile(
      [
        batch(1, [{ kind: 'sheet.create', target: s, name: 'S' }]),
        // 配列の並びではなく clock で決まることを見るため、後の値を先に置く
        batch(3, [
          { kind: 'sheet.setProperty', target: s, name: KIND, value: '後' },
        ]),
        batch(2, [
          { kind: 'sheet.setProperty', target: s, name: KIND, value: '先' },
          {
            kind: 'sheet.setProperty',
            target: s,
            name: 'com.example.other',
            value: 1,
          },
        ]),
      ],
      f,
    );
    expect(file.sheets[0]?.properties).toEqual({
      [KIND]: '後',
      'com.example.other': 1,
    });
  });

  test('名前が `__proto__` でも自分のキーとして置き、prototype を差し替えない (#289)', () => {
    const f = fid();
    const s = sid();
    const file = projectFile(
      [
        batch(1, [{ kind: 'sheet.create', target: s, name: 'S' }]),
        batch(2, [
          {
            kind: 'sheet.setProperty',
            target: s,
            name: '__proto__',
            value: { polluted: true },
          },
        ]),
      ],
      f,
    );
    const properties = file.sheets[0]?.properties ?? {};
    expect(Object.keys(properties)).toEqual(['__proto__']);
    expect(Object.getPrototypeOf(properties)).toBe(Object.prototype);
  });

  test('値を省けばそのプロパティを消す。全部消えれば properties 自体を持たない', () => {
    const f = fid();
    const s = sid();
    const file = projectFile(
      [
        batch(1, [{ kind: 'sheet.create', target: s, name: 'S' }]),
        batch(2, [
          { kind: 'sheet.setProperty', target: s, name: KIND, value: 'x' },
        ]),
        batch(3, [{ kind: 'sheet.setProperty', target: s, name: KIND }]),
      ],
      f,
    );
    expect(file.sheets[0]?.properties).toBeUndefined();
  });

  test('知らないプロパティも運ぶ (持たない相手も保存して運び、無視できる)', () => {
    // architecture step3 §3.3 D3 — 拡張が足すのはプロパティなので、その拡張を持たない
    // 手元でも畳み込みは値を落とさない。見せるかどうかは導出の側が決める
    const f = fid();
    const s = sid();
    const value = { nested: [1, 2], flag: true };
    const file = projectFile(
      [
        batch(1, [{ kind: 'sheet.create', target: s, name: 'S' }]),
        batch(2, [
          {
            kind: 'sheet.setProperty',
            target: s,
            name: 'org.unknown.extension',
            value,
          },
        ]),
      ],
      f,
    );
    expect(file.sheets[0]?.properties).toEqual({
      'org.unknown.extension': value,
    });
  });

  test('まだ作られていないシートへの setProperty は捨てる (setName と同じ)', () => {
    const f = fid();
    const s = sid();
    const file = projectFile(
      [
        batch(1, [
          { kind: 'sheet.setProperty', target: s, name: KIND, value: 'x' },
        ]),
        batch(2, [{ kind: 'sheet.create', target: s, name: 'S' }]),
      ],
      f,
    );
    expect(file.sheets[0]?.properties).toBeUndefined();
  });

  test('シートを消して作り直すとプロパティも空に戻る (add-wins の帰結)', () => {
    const f = fid();
    const s = sid();
    const file = projectFile(
      [
        batch(1, [{ kind: 'sheet.create', target: s, name: 'S' }]),
        batch(2, [
          { kind: 'sheet.setProperty', target: s, name: KIND, value: 'x' },
        ]),
        batch(3, [{ kind: 'sheet.remove', target: s }]),
        batch(4, [{ kind: 'sheet.create', target: s, name: '再作成' }]),
      ],
      f,
    );
    expect(file.sheets[0]?.properties).toBeUndefined();
  });

  test('グラフの畳み込みには入らない (器の op)', () => {
    expect(
      isFileOp({ kind: 'sheet.setProperty', target: sid(), name: KIND }),
    ).toBe(true);
  });
});

/**
 * merge の写しの重複 (step3 Phase 1 D2)。2 人が並行に同じ branch を merge すると、同じ元を
 * 指す写しが 2 つ trunk に載る。畳み込みは全順序で最初の 1 つだけを採る。
 * (step2 では同じ id の写しの位置を保存側で置き換えていたが、写しが merge した人自身の
 * batch になったので、ここへ移った)
 */
describe('orderBatches: 同じ元を指す写しは全順序で最初の 1 つだけを残す', () => {
  const NODE = '11111111-1111-4111-8111-111111111111';
  const copy = (
    id: string,
    clock: number,
    actor: string,
    text: string,
  ): Batch => ({
    id: id as Batch['id'],
    actor,
    clock,
    seq: 1,
    deps: {},
    timestamp: 0,
    ops: [{ kind: 'node.setContent', target: NODE as never, content: text }],
    copyOf: { actor: 'did:plc:alice#dev-a', seq: 3 },
  });

  test('clock が小さい写しを残す', () => {
    const early = copy('c-bob', 18, 'did:plc:bob#dev-b', 'bob の写し');
    const late = copy('c-carol', 20, 'did:plc:carol#dev-c', 'carol の写し');
    expect(orderBatches([late, early]).map((b) => b.id)).toEqual([early.id]);
  });

  /**
   * 重複除去が効くのは、2 つの写しの間に別の編集が挟まったときである。除かないと、
   * 後ろの写しが元の値を再び書き、間の編集を**巻き戻す**。同じ編集を 2 回当てるだけなら
   * 結果は変わらないので、これを確かめるにはこの筋書きが要る
   */
  test('2 つの写しの間に入った編集を、後ろの写しが巻き戻さない', () => {
    const add: Batch = {
      id: 'add' as Batch['id'],
      actor: 'did:plc:alice#dev-a',
      clock: 1,
      seq: 1,
      deps: {},
      timestamp: 0,
      ops: [{ kind: 'node.add', target: NODE as never, content: '' }],
    };
    const bobCopy = copy('c-bob', 5, 'did:plc:bob#dev-b', '案');
    const edit: Batch = {
      id: 'edit' as Batch['id'],
      actor: 'did:plc:carol#dev-c',
      clock: 6,
      seq: 1,
      deps: {},
      timestamp: 0,
      ops: [
        { kind: 'node.setContent', target: NODE as never, content: '後の編集' },
      ],
    };
    const aliceCopy = copy('c-alice', 7, 'did:plc:alice#dev-a', '案');
    const graph = projectBatches([add, bobCopy, edit, aliceCopy]);
    expect(graph.nodes.get(NODE as never)?.content).toBe('後の編集');
  });

  test('写しでない batch には何もしない', () => {
    const plain = { ...copy('p', 1, 'x', 't'), copyOf: undefined };
    expect(
      orderBatches([plain, { ...plain, id: 'q' as Batch['id'] }]),
    ).toHaveLength(2);
  });

  /**
   * 生成器は小さなプールにする — clock も actor も重なる場面 (同点) を引かないと
   * 全順序の第 2・第 3 キーに当たらない。元も 2 つに絞り、同じ元の写しが並ぶようにする
   */
  test('性質: どの順で届いても、残る写しの集合は同じである', () => {
    const arbCopy = fc
      .record({
        n: fc.integer({ min: 0, max: 999 }),
        clock: fc.integer({ min: 1, max: 3 }),
        actor: fc.constantFrom('did:plc:bob#dev-b', 'did:plc:carol#dev-c'),
        origin: fc.constantFrom(3, 4),
      })
      .map(({ n, clock, actor, origin }) => ({
        ...copy(`c-${n}`, clock, actor, `${actor}@${clock}`),
        copyOf: { actor: 'did:plc:alice#dev-a', seq: origin },
      }));
    fc.assert(
      fc.property(
        fc.uniqueArray(arbCopy, { selector: (b) => b.id, maxLength: 6 }),
        fc.func(fc.integer()),
        (copies, key) => {
          const shuffled = [...copies].sort((a, b) => key(a.id) - key(b.id));
          const kept = (bs: Batch[]) =>
            orderBatches(bs)
              .map((b) => b.id)
              .sort();
          expect(kept(shuffled)).toEqual(kept(copies));
          // 元ごとにちょうど 1 つ
          const origins = new Set(copies.map((b) => b.copyOf?.seq));
          expect(orderBatches(copies)).toHaveLength(origins.size);
        },
      ),
    );
  });
});
