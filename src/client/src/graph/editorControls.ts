/**
 * `GraphEditor` の外から呼べる口と、外へ知らせる選択 (step3 Phase 3 S3-4a)
 *
 * ヘッダ (undo・グループ化・PNG など) と右サイドバー (property editor) は `GraphEditor` の外にある
 * (仕様 design-language のヘッダ・右サイドバー)。どれも React Flow の state (nodes / edges / 選択) と
 * `useEventStore` に触れるので、中身は `GraphEditor` に残し、外へは口だけを出す。
 */

import type {
  EffectiveEntry,
  KindPropertyLabel,
  SearchHit,
  TemplatePropertyLabel,
} from '@conversensus/shared';
import type { GraphEvent } from '../events/GraphEvent';

/** 外から呼ぶ操作。`GraphEditor` が描かれている間だけ渡される */
export type GraphEditorControls = {
  undo: () => void;
  redo: () => void;
  groupSelected: () => void;
  ungroupSelected: () => void;
  /** 重なりを解く (#444「整える」)。2 つ以上選んでいればそれら、でなければ Sheet 全体 */
  arrange: () => void;
  exportPng: () => void;
  /**
   * 検索の結果 1 件をグラフで示す (選んで、そこへ寄せる)。**その要素がまだ描かれていなければ
   * false** — 開いた直後の Sheet では、React Flow が要素を受け取る前でありうる (#248)
   */
  reveal: (hit: SearchHit) => boolean;
  /** 選ばれている要素のプロパティを 1 つ設定する。値の省略 (undefined) は削除 */
  setProperty: (name: string, value: unknown) => void;
  /**
   * 選ばれている要素のプロパティを**いくつか同時に** (1 つの op で) 設定する。値が undefined のキーは削除。
   * template graph で、property とその宣言 (template-update K9) を一緒に消すときに使う。1 つずつ
   * `setProperty` を 2 回呼ぶと、2 回目が 1 回目の前の状態から組まれて 1 回目を打ち消しうる
   */
  setProperties: (changes: Readonly<Record<string, unknown>>) => void;
  /**
   * 要素を外から選ぶ (step3 Phase 5 S5-1b)。merger で、見るだけの pane で選んだ要素を merge 後でも
   * 選ばせる (Phase 3 U1: 選択の正は React Flow に置いたまま、外から選ばせる口を足す)
   */
  select: (ids: readonly string[]) => void;
  /**
   * event の列をこの canvas に dispatch する (step3 Phase 5 S5-1c)。merger の「取り込む」が使う。
   * dispatch を通すので undo / redo できる
   */
  apply: (events: readonly GraphEvent[]) => void;
};

/**
 * property editor の対象 (選ばれている要素)。**node を優先する** — 両方選ばれていることが
 * あり得るが、editor は 1 つの要素の表である。ゴーストは対象外
 */
export type PropertyTarget = {
  kind: 'node' | 'edge';
  id: string;
  /** 人が読める名前。**id をそのまま出さない** (UUID は読めない) */
  title: string;
  properties: Record<string, unknown> | undefined;
  /** 追加できる名前の候補 (template の宣言から)。候補は edge にしか無い */
  addable: readonly string[];
  /**
   * 種別の property の、人が読める名前 (#384)。読み取り専用の表示 (#357) で、名前と値を id のまま出さない。
   * 見る人の言語で引いてある (言語が変われば変わる)
   */
  kindLabels?: Readonly<Record<string, KindPropertyLabel>>;
  /**
   * template graph の要素か (template-update K9・Q4)。そうなら property の欄は、property ごとに型と editable の
   * 宣言を書ける形で出す
   */
  templateGraph?: boolean;
  /**
   * template が配った property (`${templateId}.<名前>`) の、人が読める名前 (template-update K7)。
   * 画面は prefix を外した名前と template の名前で出す
   */
  templateLabels?: Readonly<Record<string, TemplatePropertyLabel>>;
  /**
   * template が配った property の、読むときの姿 (template-update K8・K12)。既定値を補った値、editable: false の
   * 値、型の判定。`properties` は要素自身の値のまま (変更の from/to はそこから組む)
   */
  effective?: Readonly<Record<string, EffectiveEntry>>;
};

/**
 * 対象の同一性。**中身が同じなら同じ文字列になる** — 知らせるのは変わったときだけにする
 * (nodes はドラッグの間じゅう変わる)
 */
export function propertyTargetKey(target: PropertyTarget | undefined): string {
  if (!target) return '';
  return JSON.stringify([
    target.kind,
    target.id,
    target.title,
    target.properties ?? null,
    target.addable,
    target.kindLabels ?? null,
    target.templateGraph ?? false,
    target.templateLabels ?? null,
    target.effective ?? null,
  ]);
}
