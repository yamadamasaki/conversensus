import { afterEach, describe, expect, test } from 'bun:test';
import { act, render, screen } from '@testing-library/react';
import { AppVersion } from './AppVersion';
import { LOCALE_STORAGE_KEY, setLocale } from './i18n/locale';

const BUILD = '1.7.0+a4b6026.mabc123';

afterEach(() => {
  setLocale('ja');
  localStorage.removeItem(LOCALE_STORAGE_KEY);
});

describe('AppVersion', () => {
  test('版と commit を見せ、印の全体は title に置く', () => {
    setLocale('ja');
    render(<AppVersion buildId={BUILD} />);
    const shown = screen.getByText('版 v1.7.0 (a4b6026)');
    expect(shown.getAttribute('title')).toBe(BUILD);
  });

  test('言語を替えると見出しの言葉も替わる', () => {
    setLocale('ja');
    render(<AppVersion buildId={BUILD} />);
    act(() => setLocale('en'));
    expect(screen.getByText('Version v1.7.0 (a4b6026)')).toBeTruthy();
  });

  test('既定はこのタブの印 (テストでは埋められていないので dev)', () => {
    setLocale('ja');
    render(<AppVersion />);
    expect(screen.getByText('版 dev')).toBeTruthy();
  });
});
