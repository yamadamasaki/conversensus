/**
 * 動いている App の版 (#456)。左サイドバーのいちばん下に置く
 *
 * 提供元が複数になると、reload しても最新の同じ版になるとは限らない。どの版が動いているかを利用者が
 * 見られるようにする (不具合を伝えるときにも要る)。文字は選んで写せる。印の全体 (build の時刻を含む) は
 * title に置く
 */

import { useMessages } from './i18n/messages';
import { color, font } from './theme';
import type { BuildId } from './update/appUpdate';
import { CURRENT_BUILD_ID } from './update/appUpdate';
import { versionLabelOf } from './update/appVersion';

export function AppVersion({
  buildId = CURRENT_BUILD_ID,
}: {
  /** 見せる build の印。既定はこのタブのもの (テストで替える) */
  buildId?: BuildId;
}) {
  const t = useMessages();
  return (
    <div
      title={buildId}
      style={{
        color: color.textMuted,
        fontSize: font.caption,
        padding: '2px 0',
        userSelect: 'text',
      }}
    >
      {t.sidebar.version(versionLabelOf(buildId))}
    </div>
  );
}
