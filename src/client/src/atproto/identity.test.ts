import { describe, expect, test } from 'bun:test';
import type { Did } from '@conversensus/shared';
import { verifiedHandleOf } from './identity';

const CAROL = 'did:plc:carol' as Did;
const MALLORY = 'did:plc:mallory' as Did;

/** ハンドル → DID の表を引き直しに使う (自分たちの PDS の答えに当たる) */
function deps(claims: Record<string, string>, handles: Record<string, Did>) {
  const asked: string[] = [];
  return {
    asked,
    deps: {
      claimedHandle: async (did: Did) => claims[did] ?? null,
      resolveHandle: async (handle: string) => {
        asked.push(handle);
        return handles[handle] ?? null;
      },
    },
  };
}

describe('verifiedHandleOf (#342 R3)', () => {
  test('名乗ったハンドルが同じ DID に引き直せれば、そのハンドル', async () => {
    const w = deps({ [CAROL]: 'carol.example' }, { 'carol.example': CAROL });
    expect(await verifiedHandleOf(CAROL, w.deps)).toBe('carol.example');
  });

  test('⚠️ 他人のハンドルを名乗っても出さない (引き直すと別の DID)', async () => {
    const w = deps(
      { [MALLORY]: 'alice.conversensus.site' },
      { 'alice.conversensus.site': 'did:plc:alice' as Did },
    );
    expect(await verifiedHandleOf(MALLORY, w.deps)).toBeNull();
  });

  test('引き直せない・名乗っていないなら null (画面には DID が出る)', async () => {
    const w = deps({ [CAROL]: 'carol.pds2.test' }, {});
    expect(await verifiedHandleOf(CAROL, w.deps)).toBeNull();
    expect(await verifiedHandleOf(MALLORY, w.deps)).toBeNull();
  });

  test('DID でない書き手 (genesis・local) は問い合わせない', async () => {
    const w = deps({}, {});
    expect(await verifiedHandleOf('genesis' as Did, w.deps)).toBeNull();
    expect(await verifiedHandleOf('local' as Did, w.deps)).toBeNull();
    expect(w.asked).toEqual([]);
  });
});
