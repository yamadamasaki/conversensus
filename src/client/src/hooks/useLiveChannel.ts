/**
 * useLiveChannel: 参加者の PDS の流れ (#252) をログインしている間だけ開く
 *
 * 流れは合図を受信の側 (`FileSession`) へ配るだけで、取りに行くのは受信の経路である。取りに行けるのは
 * ログインしている間だけ (remote キューが要る) なので、そのときだけ繋ぐ。
 *
 * 繋ぐ先は自分の PDS と、同期した File の参加者の PDS (#342 R4)。参加者は同期のたびに分かるので、
 * 流れを作り直さずに繋ぐ先だけを足す (`useLivePdsUrls`)。
 */

import type { Did, FileId } from '@conversensus/shared';
import { useEffect, useMemo } from 'react';
import { pdsUrl, pdsUrlsOf } from '../atproto/client';
import { browserLiveChannel, type LiveSignal } from '../sync/liveChannel';

/** 流れ。合図を配り、繋ぐ先を替えられる */
export type LiveChannelHandle = LiveSignal & {
  start(): () => void;
  setPdsUrls(pdsUrls: readonly string[]): void;
};

/** 流れの作り方。App 結合テストは WebSocket の代わりに合図を手で出す偽物を入れる */
export type LiveChannelFactory = (
  pdsUrls: readonly string[],
) => LiveChannelHandle;

let factory: LiveChannelFactory = browserLiveChannel;

/** 流れの作り方を差し替える (App 結合テスト)。null で既定 (WebSocket) に戻す */
export function setLiveChannelFactory(next: LiveChannelFactory | null): void {
  factory = next ?? browserLiveChannel;
}

/** 流れを作る。最初の繋ぐ先は自分の PDS (ログインしたアカウントの PDS。自分たちの PDS とは限らない) */
export function useLiveChannel(enabled: boolean): LiveChannelHandle | null {
  const channel = useMemo(
    () => (enabled ? factory([pdsUrl()]) : null),
    [enabled],
  );
  useEffect(() => channel?.start(), [channel]);
  return channel;
}

/**
 * 同期した File の参加者の PDS にも繋ぐ (#342 R4)。DID から PDS を引くのは非同期なので、引き終わったときに
 * 流れがまだ同じなら替える
 */
export function useLivePdsUrls(
  channel: LiveChannelHandle | null,
  rosterDids: ReadonlyMap<FileId, readonly Did[]>,
): void {
  const dids = useMemo(
    () => [...new Set([...rosterDids.values()].flat())].sort().join(' '),
    [rosterDids],
  );
  useEffect(() => {
    if (!channel) return;
    let cancelled = false;
    const own = pdsUrl();
    void pdsUrlsOf(dids === '' ? [] : (dids.split(' ') as Did[])).then(
      (urls) => {
        if (!cancelled) channel.setPdsUrls([...new Set([own, ...urls])]);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [channel, dids]);
}
