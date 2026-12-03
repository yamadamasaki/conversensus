import { describe, expect, test } from 'bun:test';
import { type EdgeEndForZIndex, edgeLabelZIndex } from './edgeLabelZIndex';

const top = (z = 0): EdgeEndForZIndex => ({ internals: { z } });
const child = (z: number, selected = false): EdgeEndForZIndex => ({
  parentId: 'group',
  selected,
  internals: { z },
});

describe('edgeLabelZIndex', () => {
  test('group の外どうしの edge は 0 (今までどおり node の下)', () => {
    expect(
      edgeLabelZIndex({
        source: top(),
        target: top(),
        selected: false,
        elevateOnSelect: true,
      }),
    ).toBe(0);
  });

  test('group の中の node に繋がる edge は、その node の重なり順まで上がる', () => {
    expect(
      edgeLabelZIndex({
        source: child(1),
        target: child(1),
        selected: false,
        elevateOnSelect: true,
      }),
    ).toBe(1);
  });

  test('片端だけが group の中でも上がる (深い方に合わせる)', () => {
    expect(
      edgeLabelZIndex({
        source: top(),
        target: child(2),
        selected: false,
        elevateOnSelect: true,
      }),
    ).toBe(2);
  });

  test('group の外の node の重なり順は、選ばれていなければ見ない', () => {
    expect(
      edgeLabelZIndex({
        source: top(5),
        target: top(),
        selected: false,
        elevateOnSelect: true,
      }),
    ).toBe(0);
  });

  test('選んだ edge は 1000 上がる', () => {
    expect(
      edgeLabelZIndex({
        source: child(1),
        target: child(1),
        selected: true,
        elevateOnSelect: true,
      }),
    ).toBe(1001);
  });

  test('選んだ node に繋がる edge は、その node の重なり順まで上がる', () => {
    expect(
      edgeLabelZIndex({
        source: { selected: true, internals: { z: 1000 } },
        target: top(),
        selected: false,
        elevateOnSelect: true,
      }),
    ).toBe(1000);
  });

  test('elevateOnSelect でなければ、選んでも上げない', () => {
    expect(
      edgeLabelZIndex({
        source: { ...child(1), selected: true },
        target: top(),
        selected: true,
        elevateOnSelect: false,
      }),
    ).toBe(1);
  });

  test('端の node がまだ測られていなければ 0', () => {
    expect(
      edgeLabelZIndex({
        source: undefined,
        target: undefined,
        selected: false,
        elevateOnSelect: true,
      }),
    ).toBe(0);
  });
});
