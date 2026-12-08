/**
 * headless の流れの口 (agent 段 5 S2)。ブラウザの `browserLiveChannel` と同じ流れを、画面の無いプロセス
 * 向けの口で作る。
 *
 * ブラウザは「画面が見えていて回線がある」ときだけ繋ぐ。常駐の agent は**いつも繋ぐ** — 見ている人は
 * いないが、合図を待つのが仕事である。切れたときの繋ぎ直し (間隔を延ばしながら) は `LiveChannel` が持つ。
 */

import type { LiveChannel } from '@conversensus/atproto-live';
import { fileLiveChannel } from '@conversensus/client/src/sync/liveChannel';
import type { FileId } from '@conversensus/shared';

export function headlessLiveChannel(
  pdsUrls: readonly string[],
  options: { reconnectMinMs?: number; reconnectMaxMs?: number } = {},
): LiveChannel<FileId> {
  return fileLiveChannel(
    pdsUrls,
    { isActive: () => true, watchActivity: () => () => {} },
    options,
  );
}
