import { describe, expect, test } from 'bun:test';
import type { FileId, GraphFile, SheetId } from '@conversensus/shared';
import { exportDocuments, fileNameOf } from './exportFile';
import { DOCUMENT_PROPERTY } from './mapping';
import { sheetOf, startNode } from './testing/sheet';

function fileOf(...sheets: ReturnType<typeof sheetOf>[]): GraphFile {
  return {
    id: 'file' as FileId,
    name: 'F',
    sheets: sheets.map((s, i) => ({ ...s, id: `sheet${i}` as SheetId })),
  };
}

describe('fileNameOf', () => {
  test('path の区切りや OS が嫌う文字は - に、先頭の . は外し、空なら document', () => {
    expect(fileNameOf('abstraction')).toBe('abstraction.md');
    expect(fileNameOf('a/b\\c:d')).toBe('a-b-c-d.md');
    expect(fileNameOf('../etc')).toBe('-etc.md');
    expect(fileNameOf('  ')).toBe('document.md');
  });
});

describe('exportDocuments', () => {
  test('どの Sheet の start node も 1 つの文書になる', () => {
    const docs = exportDocuments(
      fileOf(
        sheetOf([startNode({}, '# A'), { id: 'x', at: [0, 0] }]),
        sheetOf([{ id: 'plain', at: [0, 0] }]),
        sheetOf([
          {
            ...startNode({}, '# B'),
            properties: { [DOCUMENT_PROPERTY]: 'b' },
          },
        ]),
      ),
      () => [],
    );
    expect(docs.map((d) => [d.fileName, d.sheetId])).toEqual([
      ['doc.md', 'sheet0'],
      ['b.md', 'sheet2'],
    ]);
    expect(docs[0].markdown.startsWith('# A\n')).toBe(true);
  });

  test('⚠️ 同じファイル名になる文書が 2 つあれば作らない (黙って上書きしない)', () => {
    expect(() =>
      exportDocuments(
        fileOf(sheetOf([startNode()]), sheetOf([startNode()])),
        () => [],
      ),
    ).toThrow('doc.md');
  });
});
