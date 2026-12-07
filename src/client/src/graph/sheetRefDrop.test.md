# sheetRefDrop.test.ts — サイドバーの sheet を落として参照の graph node を置く (#347)

## 何を

- `isSheetDrag`: ドラッグしているのが sheet か (dragover では中身を読めないので型だけで見る)
- `droppedSheet`: 落とされた sheet の id を、今の File の sheet の一覧で引く
- `sheetRefNodeEvent`: 参照の graph node を足す event
- `sheetRefNodeSize`: 置くときの大きさを、Sheet の名前の字数から見積もる

## なぜ

参照の graph node は、指せるのが**同じ File の sheet だけ** (指す先は SheetId だけで File を持たない)。
サイドバーは File をまたいで並ぶので、別の File の sheet を落とされても置かないことを、一覧で引き直して守る。

canvas の drop は画像のファイルの受け取りにも使う。型を取り違えると、sheet の drop が画像として扱われる
(何も起きない) か、その逆になる。

## どのように

例で書く (どれも具体的な振る舞いの固定)。

| テスト | 固定すること |
| --- | --- |
| `isSheetDrag` | 専用の型のときだけ真。画像の drop (`Files`) は偽 |
| 🔴 掴んだ控え (`beginSheetDrag`・`endSheetDrag`) | 型が見えなくても控えで sheet と分かり、落とした id も控えから引ける。ファイルを運んでいれば控えがあっても偽 (dragend が来ずに残っても画像の drop を奪わない)。効果は `copy` (`link` は Safari で落としても戻った)。Safari は独自の型を dragover の `types` に出さないことがある (実機で、落とすと戻った) |
| `droppedSheet` | 一覧にある id だけを引く (前後の空白は落とす)。一覧に無い id・空は undefined |
| `sheetRefNodeEvent`: 中身 | 指す先は system の property、本文は置いたときの名前 (指す sheet が消えたときと、この機能を知らない版で出る名前)、label は `graph`、位置は落とした所 |
| 🔴 `sheetRefNodeEvent`: 座標が数でない | 原点に置く。React Flow が寸法を測れていないと画面の座標からの変換が NaN を返し、NaN の位置の op は検査で batch ごと送れなくなる (App 結合のテストで発覚) |
| `sheetRefNodeSize`: 例 | 短い名前は既定の大きさ。既定の幅に収まらない名前は 1 行に収まるまで広げる (「第 2 章 思想と言論の自由」— UI レビュー v1.7.0 §2.1 で切れていた)。上限 (320) でも収まらなければ上限の幅で折り返し、行の分だけ高くする |
| `sheetRefNodeSize`: 性質 | どんな名前でも、幅は既定と上限の間、高さは既定以上。名前を伸ばしても幅も高さも縮まない (伸ばした名前が切れる向きに動かない)。生成器は任意の文字列 (全角・半角・空を含む) |
| `sheetRefNodeEvent`: 大きさ | 置く event の大きさは見積もった大きさ。fit (#440) は DOM を測るので置く前には使えず、置いた後に fit すると event が 2 つになり undo が 2 回要る。見積もりなら置く event 1 つで済む |
| `sheetRefNodeEvent`: op | `node.add` と `node.setLayout` だけ。新しい op の種類を足さない (op の語彙はコアが閉じる) |

落としてから画面に出るまでの一周 (App の配線・名前の引き直し) は `App.app-test.tsx` (仕様は `App.app-test.md` の「参照の graph node」) が見る。
