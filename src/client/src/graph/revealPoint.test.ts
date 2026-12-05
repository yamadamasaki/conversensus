import { describe, expect, test } from 'bun:test';
import type { Edge, Node } from '@xyflow/react';
import { revealPointOf } from './revealPoint';

const node = (id: string, x: number, y: number, parentId?: string): Node => ({
  id,
  position: { x, y },
  data: {},
  measured: { width: 100, height: 40 },
  ...(parentId ? { parentId } : {}),
});

const nodes: Node[] = [
  node('outer', 1000, 2000),
  node('inner', 500, 300, 'outer'),
  node('child', 10, 20, 'inner'),
  node('top', 50, 60),
];
const edges: Edge[] = [{ id: 'e1', source: 'child', target: 'top' }];

describe('revealPointOf', () => {
  test('最上位の node は、その中心', () => {
    expect(revealPointOf('node', 'top', nodes, edges)).toEqual({
      x: 100,
      y: 80,
    });
  });

  test('入れ子の group の中の node は、祖先の位置を足した絶対座標の中心 (#442)', () => {
    expect(revealPointOf('node', 'child', nodes, edges)).toEqual({
      x: 1000 + 500 + 10 + 50,
      y: 2000 + 300 + 20 + 20,
    });
  });

  test('edge は始点の node の中心 (始点が group の中でも絶対座標)', () => {
    expect(revealPointOf('edge', 'e1', nodes, edges)).toEqual(
      revealPointOf('node', 'child', nodes, edges),
    );
  });

  test('測られていない node は左上', () => {
    const unmeasured: Node = { id: 'u', position: { x: 7, y: 8 }, data: {} };
    expect(revealPointOf('node', 'u', [unmeasured], [])).toEqual({
      x: 7,
      y: 8,
    });
  });

  test('見つからなければ undefined', () => {
    expect(revealPointOf('node', 'none', nodes, edges)).toBeUndefined();
    expect(revealPointOf('edge', 'none', nodes, edges)).toBeUndefined();
  });
});
