# revealPoint.test.ts

## 何を

検索の結果を選んだときに画面の中央へ寄せる先 (`revealPointOf`) を求める関数。

## なぜ

#442: 検索の結果を選ぶと node は選択されるのに、画面の中央に出なかった。寄せ先を
`node.position` から計算していたのが原因である。React Flow では、group の中の node の
`position` は**親からの相対座標**なので、group の中の node では別の場所が中央に来ていた。
CS KnowledgeGraph のように node のほとんどが group の中にある File では、ほぼ毎回外れる。

## どのように

- 最上位の node: その中心 (左上 + 測った大きさの半分)
- **2 段の group の中の node**: 祖先の位置をすべて足した絶対座標の中心になる。これが #442 の回帰を防ぐ例
- edge: 座標を持たないので始点の node の中心。始点が group の中にあっても絶対座標になる
- まだ測られていない node: 大きさを 0 とみなして左上
- id が見つからない: undefined (呼び出し側は寄せない)

祖先をたどる計算そのものは `coords.test.ts` (`absolutePositionOf`) で確かめてある。
