import { describe, expect, test } from 'bun:test';
import {
  DERIVED_FROM_SHEET_PROPERTY,
  type FileId,
  type GraphFile,
  type NodeId,
  SHEET_REF_PROPERTY,
  type SheetId,
} from '@conversensus/shared';
import { exportDocuments } from './exportFile';
import { DOCUMENT_PROPERTY, EDGE_PROPERTY } from './mapping';
import { type NodeSpec, sheetOf } from './testing/sheet';

// Deep Link は id の形を検めるので、本物の形の UUID を使う
const FILE = '11111111-1111-4111-8111-111111111111' as FileId;
const SHEET_A = '22222222-2222-4222-8222-222222222222' as SheetId;
const SHEET_B = '33333333-3333-4333-8333-333333333333' as SheetId;
const SHEET_NO_DOC = '44444444-4444-4444-8444-444444444444' as SheetId;
const CONCEPT = '55555555-5555-4555-8555-555555555555';
const OTHER = '66666666-6666-4666-8666-666666666666';
const UNKNOWN = '77777777-7777-4777-8777-777777777777';
const OTHER_FILE = '88888888-8888-4888-8888-888888888888';

const ORIGIN = 'https://app.conversensus.site';
const link = (sheet: string, query = '') =>
  `${ORIGIN}/#/v/${FILE}/${sheet}${query}`;

function start(name: string): NodeSpec {
  return {
    id: `start-${name}`,
    content: `# ${name}`,
    at: [0, -1000],
    properties: { [DOCUMENT_PROPERTY]: name },
  };
}

function exportOf(sheetA: NodeSpec[], sheetB: NodeSpec[]) {
  const file: GraphFile = {
    id: FILE,
    name: 'F',
    sheets: [
      { ...sheetOf(sheetA), id: SHEET_A },
      { ...sheetOf(sheetB), id: SHEET_B },
      { ...sheetOf([{ id: 'x' }]), id: SHEET_NO_DOC },
    ],
  };
  const docs = exportDocuments(file, () => []);
  return Object.fromEntries(docs.map((d) => [d.fileName, d.markdown]));
}

describe('文書をまたぐ link (#348 M5)', () => {
  test('Deep Link: node を書いた文書のアンカーへ。同じ文書なら # だけ、n= が無ければ Sheet の文書へ', () => {
    const docs = exportOf(
      [
        start('a'),
        { id: CONCEPT, content: '**概念**', at: [0, 0] },
        {
          id: 'refs',
          content: [
            `- [別の文書の node](${link(SHEET_B, `?n=${OTHER}`)})`,
            `- [同じ文書の node](${link(SHEET_A, `?n=${CONCEPT}`)})`,
            `- [Sheet](${link(SHEET_B)})`,
          ].join('\n'),
          at: [0, 200],
        },
      ],
      [start('b'), { id: OTHER, content: '**他**', at: [0, 0] }],
    );
    expect(docs['a.md']).toContain(`[別の文書の node](b.md#n-${OTHER})`);
    expect(docs['a.md']).toContain(`[同じ文書の node](#n-${CONCEPT})`);
    expect(docs['a.md']).toContain('[Sheet](b.md)');
  });

  test('Deep Link: 別の File・branch・過去の時点・文書の無い Sheet・壊れた形はそのまま残す', () => {
    const kept = [
      `${ORIGIN}/#/v/${OTHER_FILE}/${SHEET_B}`,
      `${link(SHEET_B)}/${UNKNOWN}`,
      link(SHEET_B, '?at=did:plc:x@3'),
      link(SHEET_NO_DOC),
      `${ORIGIN}/#/v/not-a-uuid/${SHEET_B}`,
      'https://github.com/x/y/blob/v1.7.0/a.ts#L1',
    ];
    const docs = exportOf(
      [
        start('a'),
        {
          id: 'refs',
          content: kept.map((u) => `- [x](${u})`).join('\n'),
          at: [0, 0],
        },
      ],
      [start('b')],
    );
    for (const u of kept) expect(docs['a.md']).toContain(`(${u})`);
  });

  test('Deep Link: 表に無い node なら、その Sheet の文書へ', () => {
    const docs = exportOf(
      [
        start('a'),
        {
          id: 'refs',
          content: `[消えた node](${link(SHEET_B, `?n=${UNKNOWN}`)})`,
          at: [0, 0],
        },
      ],
      [start('b')],
    );
    expect(docs['a.md']).toContain('[消えた node](b.md)');
  });

  test('Sheet の参照の node: 題をその Sheet の文書への link に', () => {
    const docs = exportOf(
      [
        start('a'),
        {
          id: 'ref',
          content: 'B の Sheet',
          at: [0, 0],
          properties: { [SHEET_REF_PROPERTY]: SHEET_B },
        },
        {
          id: 'self',
          content: 'A 自身',
          at: [0, 200],
          properties: { [SHEET_REF_PROPERTY]: SHEET_A },
        },
        {
          id: 'nodoc',
          content: '文書の無い Sheet',
          at: [0, 400],
          properties: { [SHEET_REF_PROPERTY]: SHEET_NO_DOC },
        },
      ],
      [start('b')],
    );
    expect(docs['a.md']).toContain('[B の Sheet](b.md)');
    expect(docs['a.md']).toContain('[A 自身](#)');
    expect(docs['a.md']).toContain('<a id="n-nodoc"></a>\n文書の無い Sheet');
  });

  test('metagraph の導出 node (Sheet そのもの) も、その Sheet の文書への link に', () => {
    const docs = exportOf(
      [
        start('a'),
        {
          id: 'derived',
          content: 'B',
          at: [0, 0],
          properties: { [DERIVED_FROM_SHEET_PROPERTY]: SHEET_B },
        },
      ],
      [start('b')],
    );
    expect(docs['a.md']).toContain('[B](b.md)');
  });

  test('関連の先が同じ Sheet の別の文書にあれば、その文書へ', () => {
    // a は ignore で concept だけ、a2 は全部。concept → other の関連は a では a2.md へ
    const file: GraphFile = {
      id: FILE,
      name: 'F',
      sheets: [
        {
          ...sheetOf(
            [
              {
                ...start('a'),
                properties: {
                  [DOCUMENT_PROPERTY]: 'a',
                  'markdown.unmapped': 'ignore',
                },
              },
              {
                ...start('a2'),
                id: 'start-a2',
                at: [0, -900],
              },
              {
                id: CONCEPT,
                content: '**概念**',
                at: [0, 0],
                properties: { 'markdown.block': 'paragraph' },
              },
              { id: OTHER, content: '**他**', at: [0, 200] },
            ],
            [
              {
                from: CONCEPT,
                to: OTHER,
                label: 'r',
                properties: { [EDGE_PROPERTY]: 'link' },
              },
            ],
          ),
          id: SHEET_A,
        },
      ],
    };
    const docs = Object.fromEntries(
      exportDocuments(file, () => []).map((d) => [d.fileName, d.markdown]),
    );
    expect(docs['a.md']).toContain(`- r → [他](a2.md#n-${OTHER})`);
    expect(docs['a2.md']).toContain(`- r → [他](#n-${OTHER})`);
    expect(docs['a2.md']).not.toContain(`a.md#n-${CONCEPT as NodeId}`);
  });
});
