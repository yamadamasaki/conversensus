import { describe, expect, test } from 'bun:test';
import fc from 'fast-check';
import { byPosition, ROW_BAND_PX } from './position';
import { sheetOf } from './testing/sheet';

describe('byPosition', () => {
  test('上から下へ、同じ段は左から右へ', () => {
    const sheet = sheetOf([
      { id: 'right', at: [500, 30] },
      { id: 'left', at: [0, 0] },
      { id: 'below', at: [0, ROW_BAND_PX + 1] },
    ]);
    expect(byPosition(sheet.nodes, sheet).map((n) => String(n.id))).toEqual([
      'left',
      'right',
      'below',
    ]);
  });

  test('同じ位置なら id の順、位置の無い node は最後に id の順', () => {
    const sheet = sheetOf([
      { id: 'z' },
      { id: 'b', at: [0, 0] },
      { id: 'a', at: [0, 0] },
      { id: 'y' },
    ]);
    expect(byPosition(sheet.nodes, sheet).map((n) => String(n.id))).toEqual([
      'a',
      'b',
      'y',
      'z',
    ]);
  });

  test('性質: 入力の並びによらず同じ結果', () => {
    const arbAt = fc.option(
      fc.tuple(
        fc.constantFrom(0, 60, 99, 100, 101, 400),
        fc.constantFrom(0, 60, 101, 400),
      ),
      { nil: undefined },
    );
    fc.assert(
      fc.property(
        fc.array(arbAt, { minLength: 1, maxLength: 8 }),
        fc.func(fc.integer()),
        (ats, key) => {
          const sheet = sheetOf(
            ats.map((at, i) => ({ id: `n${i}`, ...(at && { at }) })),
          );
          const shuffled = [...sheet.nodes].sort(
            (a, b) => key(a.id) - key(b.id),
          );
          expect(byPosition(shuffled, sheet)).toEqual(
            byPosition(sheet.nodes, sheet),
          );
        },
      ),
    );
  });
});
