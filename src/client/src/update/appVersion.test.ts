import { describe, expect, test } from 'bun:test';
import fc from 'fast-check';
import packageJson from '../../package.json' with { type: 'json' };
import { versionLabelOf } from './appVersion';

/** `vite.config.mjs` の `buildIdOf` と同じ形で印を作る */
function buildIdOf(version: string, commit: string, time: number): string {
  return `${version}+${commit}.${time.toString(36)}`;
}

describe('versionLabelOf', () => {
  test('版と commit を見せ、時刻は見せない (性質)', () => {
    const semver = fc
      .tuple(fc.nat(99), fc.nat(99), fc.nat(99))
      .map((v) => v.join('.'));
    const version = fc.oneof(
      semver,
      // pre-release (`1.8.0-rc.1`) も版の一部
      fc
        .tuple(semver, fc.constantFrom('rc.1', 'beta', 'alpha.2'))
        .map(([v, pre]) => `${v}-${pre}`),
    );
    const commit = fc.oneof(
      fc.stringMatching(/^[0-9a-f]{7,12}$/),
      fc.constant('nogit'),
    );
    fc.assert(
      fc.property(version, commit, fc.nat(), (v, c, time) => {
        expect(versionLabelOf(buildIdOf(v, c, time))).toBe(`v${v} (${c})`);
      }),
    );
  });

  test('いまの package.json の版で作った印も読める', () => {
    expect(versionLabelOf(buildIdOf(packageJson.version, 'a4b6026', 1))).toBe(
      `v${packageJson.version} (a4b6026)`,
    );
  });

  test('形の違う印 (開発・テストの dev など) は印のまま', () => {
    expect(versionLabelOf('dev')).toBe('dev');
    expect(versionLabelOf('1.7.0')).toBe('1.7.0');
    expect(versionLabelOf('x+y.z')).toBe('x+y.z');
  });
});
