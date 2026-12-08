/**
 * usePublicFile: 参加していない File を読み、見ている Sheet を求める (#432 R3)
 *
 * 読むのは**開いた時に 1 度だけ** (Q4)。同期の仕組み (`FileSession`) にはつながない。
 * 見る Sheet・branch・時点を替えても PDS の trunk は読み直さない — branch の op-log だけを初めて開くときに
 * 読む (`readPublicFile` の `fetchBatches`)。
 */

import {
  addressKey,
  type Did,
  type FileId,
  type GraphFile,
  type GraphViewAddress,
  projectFile,
  type Sheet,
} from '@conversensus/shared';
import { useEffect, useRef, useState } from 'react';
import { publicFileDeps } from '../atproto/publicFileDeps';
import { loadAddressSheet } from '../sync/loadAddressSheet';
import {
  type PublicFile,
  type ReadPublicFileDeps,
  readPublicFile,
} from '../sync/readPublicFile';

export type PublicFileState =
  | { kind: 'loading' }
  /** 読めた。`graphFile` は trunk の最新の姿 (File の名前と Sheet の一覧に使う) */
  | { kind: 'file'; file: PublicFile; graphFile: GraphFile }
  | { kind: 'notFound' }
  | { kind: 'deleted' }
  /** PDS が答えない・名簿が読めないなど */
  | { kind: 'failed'; error: unknown };

export function usePublicFile(
  fileId: FileId,
  seed: Did,
  deps: ReadPublicFileDeps = publicFileDeps,
): PublicFileState {
  const [state, setState] = useState<PublicFileState>({ kind: 'loading' });
  useEffect(() => {
    let cancelled = false;
    setState({ kind: 'loading' });
    readPublicFile(fileId, seed, deps).then(
      (result) => {
        if (cancelled) return;
        setState(
          result.kind === 'file'
            ? {
                kind: 'file',
                file: result.file,
                graphFile: projectFile(result.file.trunk, fileId),
              }
            : result,
        );
      },
      (error: unknown) => {
        if (cancelled) return;
        console.warn('[readOnlyView] File を読めなかった:', error);
        setState({ kind: 'failed', error });
      },
    );
    return () => {
      cancelled = true;
    };
  }, [fileId, seed, deps]);
  return state;
}

export type PublicSheetState =
  | { kind: 'loading' }
  | { kind: 'sheet'; sheet: Sheet }
  /** その Sheet・branch が (その時点で) 無い */
  | { kind: 'missing' };

/**
 * アドレスが指す Sheet を、読んだ op-log から求める (`loadAddressSheet`)。
 * アドレスは**中身で比べる** (`addressKey`) — 描くたびに組み直したアドレスで求め直し続けないため
 */
export function usePublicSheet(
  file: PublicFile | null,
  address: GraphViewAddress,
): PublicSheetState {
  const key = addressKey(address);
  const [state, setState] = useState<{
    key: string;
    sheet: PublicSheetState;
  } | null>(null);
  const addressRef = useRef(address);
  addressRef.current = address;
  useEffect(() => {
    if (!file) return;
    let cancelled = false;
    loadAddressSheet(addressRef.current, file.fetchBatches).then(
      (result) => {
        if (cancelled) return;
        setState({
          key,
          sheet:
            result.kind === 'sheet'
              ? { kind: 'sheet', sheet: result.sheet }
              : { kind: 'missing' },
        });
      },
      (error: unknown) => {
        if (cancelled) return;
        console.warn('[readOnlyView] Sheet を求められなかった:', error);
        setState({ key, sheet: { kind: 'missing' } });
      },
    );
    return () => {
      cancelled = true;
    };
  }, [file, key]);
  // 前のアドレスの結果は見せない (Sheet を替えた直後の 1 回の描画)
  return state && state.key === key ? state.sheet : { kind: 'loading' };
}
