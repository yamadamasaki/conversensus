# project.test.ts — projection のテスト仕様

## 何を

`project.ts` の `projectBatches` (統一イベント → グラフ状態の fold)、`toSheet`、`projectFile` (Batch[] → `GraphFile`, W3 読み取り経路) を検証する。

## なぜ

projection は step1 §4 の「集約は projection (導出ビュー)」を実現する要。エディタ・エクスポート・拡張エンジンがすべてこの導出結果を読むため、畳み込みの意味論 (LWW・カスケード削除・layout の部分更新) を正確に固定する必要がある。`projectFile` は複数シート + ファイルメタを op-log から導出する読み取り経路 (D4) の中核で、content/構造の分離とシート順序の reconcile が正しいことを固定する。

## どのように

- **状態構築**: node.add / edge.add から nodes / edges マップが構築されることを確認する。
- **LWW (投入順非依存)**: 同一ノードへの content 変更を、投入順を入れ替えて渡しても clock 昇順で解決され、clock 最大が勝つことを確認する。決定論的なマージの土台。
- **カスケード削除**: node.remove が接続エッジも削除する (現行 `applyEvent` の NODE_DELETED と同じ挙動) ことを確認する。
- **layout の部分更新**: 移動 (x/y) と リサイズ (width/height) を別々の setLayout で与えても合成されることを確認する。滑らかな移動・リサイズを独立イベントとして扱うため。
- **プロパティのキー単位の畳み込み (#208)**: `node.setProperty` / `edge.setProperty` が触ったプロパティだけを書き換え、他は残すことを確認する。全体を置換していた頃は、別のプロパティを触っただけで他が消えていた (`spec/merging.md`「op の粒度」)。値を省いた op がそのプロパティの削除になることも固定する — 削除の表現はこれ一つしかないので、ここが崩れると「消したのに残る」になる。
- **プロパティ名の正規化 (#137)**: `image` / `imageUrl` のような名前空間化する前のシステム・プロパティが、projection 後のグラフでは新名 (`app.conversensus.*`) になっていることを確認する。op-log は書き換えられないので旧名の op は残り続けるが、**グラフに現れるのは新名だけ**という不変条件がここで決まる。旧名の op が新名で書かれたプロパティを上書きできることも固定する — 移行期は端末ごとに綴りが混じるので、別プロパティと見なすと片方の編集が相手から見えないまま両方が残る。
- **旧形式 (`setProperties`) も読む**: 既存の op-log には置換の op が積まれている。新規には発行しないが、読めなくなると過去のグラフが再現できない。旧形式の置換の後にキー単位の op が重なる順序まで確認する。
- **presentation の分離**: presentation op (edge.setStyle 等) は presentation マップに入り、意味的な状態 (edges の properties 等) に影響しないことを確認する (D7: presentation はローカル限定)。
- **線種と label の位置は edge の layout (#409)**: `edge.setLabelOffset` は edge の layout (`labelOffsetX/Y`) に載る。#409 より前の画面が `edge.setStyle` に書いた線種は、読める値だけ layout の `pathType` として拾い、後の `edge.setLayout` が勝つ。以前はどちらも presentation マップにだけ入って誰も読まず、読み直すと消えていた。
- **付け替えの接続点 (#479)**: `edge.reconnect` の接続点は edge の layout に載り、省いた端は「決めていない」に戻る (表示のときに自動で選ぶ)。線種などほかの layout は残る。以前は接続点を捨てていて、付け替えても読み直すと最初の接続点に戻っていた。
- **toSheet**: projection が既存の `Sheet` 形式へ変換されることを確認する (現行資産との接続点)。

### add-wins / tombstone (Phase 3 T2)

削除の意味論を変えた。「判断を保留するなら情報を消さない方に倒す」(`spec/merging.md`) —
競合の決着 (DtR) の前に対象が消えると、議論する物が無くなる。

**規則は 3 つである。**

1. **削除は消滅ではなく tombstone。**`node.remove` / `edge.remove` は要素を
   `removed` へ移すだけで、値は残る。`nodes` / `edges` (= `toSheet` が出す既定の表示) からは
   外れるので、**利用者から見た挙動は変わらない**。
2. **後から来た「在る」という主張が tombstone を解く** (add-wins の本体)。
   削除の後の `setContent` は、以前は無言の no-op だった — 消えた上に編集も失われていた。
3. **主張は祖先まで遡って効く。**子だけ戻すと親の居ない孤児になるので、
   グループの削除の後に子を編集すると**親ごと戻る** (仕様の S2')。

| 例 | 何を守るか |
| --- | --- |
| 削除した要素が `removed` に残る | 消滅ではないこと。ghost 表示と競合の通知はここから引く |
| 🔴 削除 → 編集で戻る | **add-wins の中身。**LWW のままなら編集が無言で捨てられる |
| 🔴 グループ削除 → 子を編集すると親ごと戻る | S2'。子だけ戻すと孤児になる |
| 編集 → 削除は消える | **add-wins は「削除を無効にする」ことではない。**誰も触っていない削除はそのまま通る — でなければ何も消せない |
| layout / style は tombstone を解かない | 位置を動かすことは「在るべきだ」という主張ではない。layout の競合は「通知のみで DtR を起動しない」種別でもあり、`merge.ts` の `prerequisitesOf` と同じ線引きである |
| エッジを張り直すと両端のノードも戻る | 端点の無いエッジは在れない |
| カスケードで消えた要素も `removed` に残る | 巻き添えも tombstone。**カスケードは畳み込みの最後に導出する**ので、親が戻れば子孫もまとめて戻る |
| `file.remove` は remove-wins のまま | File の削除には「再作成」に相当する op が無いので add-wins にする意味が無い (ANA-127)。**ここを一緒に倒さない** |

**限界を 1 つ残している。**「削除が後に来た」場合は tombstone のままである
(上表 4 行目)。真の add-wins (CRDT の OR-Set) は「その削除が観測していない追加は生き残る」
だが、判定には**因果**が要る。手元の clock は Lamport のスカラで、`a < b` は
「b が a を見た」を意味しない。**因果を持たない畳み込みに決められるのは全順序の中の
前後だけ**なので、ここが上限である。

実務上はこれで足りる: explicit merge は branch の batch の写しを trunk 先端の後へ載せる
(`mergeBranch.ts`) ので、**branch の編集は必ず trunk の削除より後に来る** — 仕様が名指しする
S2 / S2' はこの規則で拾える。順序が逆になる implicit merge でも、要素は `removed` に
残っているので情報は失われない (T4 の通知と fork がそこから引く)。

### projectFile (W3 読み取り経路, §3.3)

- **基本射影**: `file.setName` + `sheet.create` + content batch から `GraphFile` (id・name・シート) が導出されることを確認する。
- **content のグルーピング**: content batch が `sheetId` で正しいシートへ振り分けられることを確認する。1 ユーザー操作 = 1 シート内完結の前提 (§3.1) を固定する。
- **sheet.remove**: 削除されたシートとその content が射影から消えることを確認する (remove-wins + 削除シートの content は射影時に無視, critic H2-new)。
- **順序の reconcile**: 最新 `sheet.reorder` の順に並べ、order に無い live シートを createClock 昇順で末尾に追加することを確認する (レビュー H2, 孤立シートを表示から落とさない防御)。
- **未作成シートの防御**: 存在しないシートを指す content batch は無視されることを確認する (壊れた入力でも落ちない)。
- **メタの LWW**: `sheet.setName` / `file.setDescription` が後勝ちで反映されることを確認する。

### orderBatches の順序規則 (Phase 4d-3, 設計 §3.2b)

tiebreak を **`clock → timestamp → id` から `clock → actor → id` へ変更**した。

**なぜ**: 第 2 キーの `timestamp` は端末のウォールクロックであり、端末間では信頼できない
(ずれ・巻き戻り・タイムゾーン設定ミス)。単一端末では clock が一意なので実質使われない
キーだが、**受信では常時 tiebreak の主役になる**。同一 clock の衝突は偶然ではなく構造的に
起きる — 同一 snapshot から genesis した端末は同じ連番 clock を seed し、同じ値から発番を
始める (設計 §1.1)。`actor` は端末一意の識別子 (4d-2, `did#deviceId`) なので端末間でも安定する。

**退行しないことは構造的に言える**: `LamportClock.tick()` は単調増加なので同一 actor 内で
clock は必ず一意であり、単一 actor では第 2 キーが発動しない。これをテストで機械的に固定する。

- **単一 actor での退行なし**: 同一 actor・一意 clock の batch を timestamp 逆順で与えても、
  clock 昇順で解決されることを確認する。timestamp が順序に影響しないことの直接の証拠。
- **同一 clock・異なる actor**: timestamp を逆にしても actor 昇順で順序が決まること、
  かつ投入順を入れ替えても同じ結果になること (決定論的な全順序) を確認する。
- **clock も actor も同一**: id (UUID) の辞書順で決まることを確認する。最終の tiebreak。

### foldFileStructure の現挙動の固定 (Phase 4d-3, 設計 §3.2 / §1.4)

**4d では `foldFileStructure` を変更しない。** 順序規則の変更が構造の畳み込みへどう波及するかを
固定し、4e で改善するときの回帰検出点にする。ここを 4d で触ると 4d-3 のスコープが破裂する。

`applyFileOp` は `clock` を引数に取りながら `sheet.create` の `createClock` にしか使わず、
`file.setName` / `sheet.setName` / `sheet.reorder` は**比較なしの逐次上書き**である。つまり
「LWW」ではなく「**整列後の最終適用が勝つ**」— `orderBatches` の順序を変えれば挙動が直接変わる。

- **`sheet.setName` の逐次上書き**: 同一 clock で actor の異なる 2 つの setName を与え、
  timestamp ではなく actor 昇順で後になった方が勝つことを確認する。
- **`sheet.reorder` の後勝ち**: 並行する 2 つの reorder をマージせず、順序で後になった方の
  order が丸ごと採用されることを確認する (片方の並べ替えが捨てられる。4e で見直す対象)。

### isFileDeleted (ANA-127)

ファイル削除を op-log の `file.remove` として伝播させるにあたり、**「削除済みか」の判定を
`projectFile` から独立させた**。判定したい側が projection を必要としないためである —
ローカルの一覧 (`listOplogFiles`) は projection と併用するが、受信側の discovery は
「materialize するかどうか」を決めるだけで中身を組み立てる必要が無い。

`GraphFile` に削除フラグを足さなかったのも同じ理由による。削除済みファイルは `GraphFile`
として表に出てはいけないので、フラグ付きの `GraphFile` は「表に出てよい削除済みファイル」
という矛盾した値を作ってしまう。

固定するのは以下である。

- **無ければ false / 空 op-log も false**: 「まだ何も無い」を削除と混同しない。
  空 op-log を削除扱いすると、genesis 到着前のファイルが永久に materialize されなくなる。
- **他の op と同じ batch に混ざっていても検出する**: 1 ユーザー操作 = 1 batch なので通常は
  単独だが、batch 内の位置に依存しないことを明示する。
- **remove-wins (sticky)**: `file.remove` より後の op があっても true のままであることを
  確認する。`sheet.remove` が add-wins (`sheet.create` で復活する) なのと非対称だが、
  ファイルには「再作成」に相当する op が無いので add-wins にする意味が無い。並行編集で
  削除より大きい clock の batch が後から来ても復活しないことがここで担保される。
- **順序非依存**: batch の並びを変えても結果が変わらないことを確認する。これが成り立つので
  `orderBatches` を通していない生の受信列にもそのまま使える (discovery が依存する性質)。
- **`projectFile` は削除済みでも中身を射影する**: 隠すのは呼び出し側の責務であることを
  固定する。ここで射影を止めると、削除したファイルを復元する経路まで塞いでしまう。

### node.setLabel (Phase 5 P1)

node に**種別名** (`label`) を与える op。`edge.setLabel` と同じ概念で、template
(主張 / データ / 論拠 / 反論 / 裏付け) が候補を与える。

**なぜ本文と別のフィールドなのか。** Phase 5 P0 の直前まで、`label` という語は node の
**本文**の意味で使われていた (`NODE_RELABELED` が `node.setContent` に写り、React Flow の
`data.label` にも本文が入っていた)。P0 で語を空けたので、ここで本来の意味の `label` を
入れる。したがってこのテスト群が固定したいのは「新しい機能が動くこと」ではなく、
**2 つのフィールドが互いに干渉しないこと**である。

- **種別名を `label` に書き、`content` は触らない**: 逆も同様。P0 で分けた語が
  実装でも分かれていることの確認で、ここが崩れると P0 の作業が無に帰す。
- **`label` は clock 昇順の LWW**: 投入順を入れ替えても結果が変わらないこと。content と
  同じ規則であることを、content の同名テストと対にして固定する。
- **既存ノードは `label` を持たない**: 仕様が「既存のノードのラベルは空でよい」と言うので、
  `node.add` だけのノードは `undefined` である。既定値 (「主張」など) を勝手に入れない。
- **対象が居なければ no-op**: `applyOp` の `if (node)` に守られていること。ノードを
  作ってしまうと、削除済みノードへの setter がゾンビを生む。
- **削除済みノードへの setLabel は復活させる**: `node.setContent` と同じ add-wins。
  種別付けだけ別扱いにする理由が無く、揃っていないと「本文を直せば戻るが種別を付けても
  戻らない」という説明できない差になる。
- **`toSheet` は `label` を持ち出す**: projection の内部表現で止まらず、外に出る形
  (`GraphNode`) まで届くこと。UI (P4-P6) が読むのはこちら側である。

### sheet.create の templateIds (Phase 5 P3)

シートに当てる template を **`sheet.create` が作成時に持つ** (設計 D1)。後から変える op は
作らない — 外したときに既存ノードの種別をどう扱うかを、答える材料の無いうちに決めることに
なるためである (step3)。

固定するのは以下である。

- **projection から `Sheet` まで運ぶ**: `FileStructure` の中で止まらず、UI が読む形まで
  届くこと。種別メニューを出すか出さないかの判断はこの値だけを見る。
- **`templateIds` を持たない既存の op-log はそのまま通る**: フィールドが optional なので
  **移行が要らない**ことを固定する。op を足すのにマイグレーションが要らないのは Phase 3 で
  確かめた性質だが、外に出る型 (`Sheet`) が変わるのはここが初めてなので改めて見る。
- **`sheet.setName` では紐づけが変わらない**: 紐づけを持つのは `sheet.create` だけである。
  他の sheet op がメタを上書きする実装だと、改名しただけで template が外れる。
- **消して作り直すと紐づけも作り直される**: `sheet.create` は add-wins (再作成が tombstone を
  解除する) なので、**再作成の op に載っている値が新しい紐づけになる**。古い紐づけが
  生き残らないことを固定する — 生き残ると「外す道が無い」はずの設計に、消して作り直すという
  抜け道が中途半端な形で開く。

### templateIds は TemplateRef の配列 (step3 Phase 1 D7)

`templateIds` の要素は **作り込みの id か、template graph の sheet の切断面** (`{ sheet, at }`) に
なった。template graph が後から編集されても、当てた時点の定義で解釈し続けるために切断面を持つ。

- **切断面を指す参照も `Sheet` まで運ぶ**: 解決は後の Phase だが、畳み込みが落とさないこと
- **スキーマは両方を受け、形の違うものは拒む**: 既に op-log に載っている形 (id の文字列) が
  そのまま読めること (型を広げただけで移行が要らない)。切断面の無い参照・UUID でない sheet は拒む

### sheet.setProperty (step3 Phase 1 D7)

特殊なグラフ (metagraph、template graph) は **種別プロパティが特別な値を持つ sheet** として表す
(architecture step3 §3.3 D3: 拡張が足してよいのは名前空間付きのプロパティと導出だけ)。
そのための汎用の op を 1 つだけ足した。`node.setProperty` と同じ形で、値の省略は削除である。

- **Sheet まで運ぶ**: 種別の読み出し (`sheetKindOf`) はこの値だけを見る
- **同じプロパティは全順序で後の値が勝ち、別のプロパティは独立**: 配列の並びではなく clock で
  決まることを見るため、後の値の batch を先に置いてある
- **値を省けば消し、全部消えれば `properties` 自体を持たない**: 「プロパティが無い」の表し方を
  1 つにする (空のオブジェクトと undefined の 2 通りにしない)
- **知らないプロパティも運ぶ**: D3 の要点 — その拡張を持たない手元でも畳み込みは値を落とさない。
  落とすと、持たない人が触った後のログから持つ人が違う projection を得る
- **作られていないシートへの setProperty は捨てる**: `sheet.setName` と同じ扱い
- **名前が `__proto__` でも自分のキーとして置く** (#289): 名前は他人が書ける。代入で置くと prototype が差し替わり
  キーが消える。代入に戻すとこの件が落ちる
- **消して作り直すと空に戻る**: `sheet.create` はメタを丸ごと置き直す (add-wins)。template の
  紐づけと同じ帰結である
- **器の op である**: グラフの畳み込みには入らない (`isFileOp`)

### node.add の label (Phase 5 P4)

作成時の種別を `node.add` が持つ。**`properties` と同じ立場**である。

後から `node.setLabel` で変えられるのだから作成時は要らない、とはならない。
**作成時に決まっているものを別 op に割ると「1 ユーザー操作 = 1 batch」が崩れ、
undo が 2 段になる** — 種別を選んで作ったノードを 1 回 undo すると、種別だけ消えて
ノードが残る。

- **作成時の種別をそのまま持つ / 種別なしで作れば持たない**: 省略が「種別なし」であること。
- **後から `node.setLabel` で上書きできる**: 2 つの経路が同じフィールドに落ちること。
- **空文字を載せると種別が外れる**: 外すことと「最初から無い」ことは、値としては
  空文字と `undefined` で分かれる。projection は空文字を保つ (op に載った事実を消さない)。

## merge の写しの重複 (step3 Phase 1 D2)

2 人が並行に同じ branch を merge すると、同じ元を指す写しが 2 つ trunk に載る (写しは merge した人
自身の batch で、id が違う)。`orderBatches` は**全順序で最初の 1 つだけ**を残す。step2 ではこれを
保存側 (`EventStore` の `compareCopies`) が同じ id の写しの位置を置き換えることで行っていたが、
写しの id が分かれたので畳み込みへ移った。

| テスト | 固定すること |
| --- | --- |
| clock が小さい写しを残す | 全順序で最初 |
| **2 つの写しの間に入った編集を、後ろの写しが巻き戻さない** | 重複除去が**効く場面**。同じ編集を 2 回当てるだけなら結果は変わらないので、除去を外しても他のテストは落ちない。この筋書きが要る |
| 写しでない batch には何もしない | |
| 性質: どの順で届いても、残る写しの集合は同じで、元ごとにちょうど 1 つ | 収束 |

**生成器の判断**: clock は 1〜3、actor は 2 人、元は 2 つの小さなプール。同点 (clock も actor も同じ) を
引かないと、全順序の第 2・第 3 キーに当たらない。並べ替えは `fc.func` で任意の順を作る。

