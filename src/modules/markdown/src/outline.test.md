# outline.test.ts

文書の木を作る `deriveOutline` (#348 M1、計画 `deepse/plans/refine-348-graph-to-markdown.md` §2.2・§2.3)。

## 何を

- **group が要素の居場所を決める** (Q3、特別な has-a)。要素は group の下に位置の順で並び、edge は group に
  入っていない node だけを子として引く。group の要素への edge は関連になる
- 2 回目に辿り着いた node (親が複数・循環) は関連になる (Q2)
- start node の子の順: start からの edge の先 → 根 → 循環だけで繋がった残り
- `none` の node は書かず子を持ち上げる。edge の `link` は関連、`none` は書かない
- 対応付けの無いもの (Q4): 既定は全部入れる (段落、group は見出し)、`ignore` なら対応付けのあるものだけ
- template の種別の既定値 (`<templateId>.markdown.block`) が効き、要素自身の値が勝つ (Q6)
- start node は `markdown.document` を持つ node で、ほかの start node は範囲に入らない

## なぜ

- 最初の使い手 CSKG (#433) の形がそのまま例になっている: 分類 (group) の中の概念、概念から `refers-to` で
  指された link の node (group の外)、概念どうしの意味の edge。**対応付けを 1 つも書かずに**読める文書になることが
  目標 (利用者, 2026-12-09: できるだけ少ない手間で)。group を優先しないと、意味の edge (`is-part-of` は部分 → 全体)
  が概念を別の分類の下へ引きずり込む
- 循環・複数の親・group の入れ子は、例では網羅できない。**どんな graph でも**止まること、中身を書くのが高々 1 回で
  あること、黙って node を落とさないことは全称命題なので性質で書く

## どのように

- Sheet は `testing/sheet.ts` で短く書く。木は `id(子 子)` の文字列にして比べる
- 性質の生成器 (`arbGraph`):
  - node は 6 個の小さなプール。group にするか、自分より**前の** group に入るかを引く (group の入れ子は作るが、
    親子の循環は作らない — 実際のデータに無いので)
  - edge は start node を含む任意の 2 点 (自己ループ・往復・同じ組の重複も引く)。役割 (`child`/`link`/`none`/無し)
    と block (`BLOCKS`/無し)、start node の方針 (無し/`include`/`ignore`) も引く
  - 位置は 3 値 × 3 値の小さなプールで、同じ段・同じ位置に当てる (順序の決め方の境界)
- 性質:
  - 止まり、どの node も木に高々 1 回、木の node = `written`
  - `none` でない node は 1 つも落とさない (方針ごとの期待の集合と一致)
  - 要素と group が両方書かれていれば、要素は group の直下
  - node の並びを入れ替えても同じ木 (同じ graph からいつも同じ文書)
- 変異で確かめた: 「edge は group の要素を引かない」を外すと例と性質の両方が落ち、「残りを拾う」を外すと
  例と「落とさない」性質が落ちる
