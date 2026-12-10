/**
 * 利用者に見せる版 (#456)
 *
 * 版は build の印 (`__BUILD_ID__`、`vite.config.mjs`) から読む。新しい版の知らせ (#262) と同じ印から作るので、
 * 「表示の版」と「知らせが比べる版」が食い違わない。印の形は `<package.json の version>+<commit>.<時刻>`。
 *
 * 見せるのは版と commit (`v1.7.0 (a4b6026)`)。提供元が複数になると、同じ版の名前でも中身が違いうる
 * (main から版の間に build したもの、など)。commit があれば、どの source かまで辿れる。
 * 時刻は見せない (同じ commit の build し直しを見分けるためのもので、利用者には要らない)。
 */

import { type BuildId, CURRENT_BUILD_ID } from './appUpdate';

/** 画面に出す版の文字 */
export type VersionLabel = string;

/** `<version>+<commit>.<時刻>`。version は semver (pre-release を含みうる) */
const BUILD_ID_SHAPE =
  /^(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?)\+([^.]+)\.[0-9a-z]+$/;

/** build の印を見せる形にする。形が違えば (開発の `dev` など) 印のまま */
export function versionLabelOf(buildId: BuildId): VersionLabel {
  const m = buildId.match(BUILD_ID_SHAPE);
  return m ? `v${m[1]} (${m[2]})` : buildId;
}

/** このタブの版 */
export const CURRENT_VERSION_LABEL: VersionLabel =
  versionLabelOf(CURRENT_BUILD_ID);
