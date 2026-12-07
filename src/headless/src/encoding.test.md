# encoding.test.ts — agent に読ませる完全な encoding のテスト仕様

## 何を

`encodeFile` (File の trunk の projection を行指向のテキストに落とす) を検証する。

## なぜ

agent は graph をこのテキストで読み、書く道具に node・edge の id を渡して編集する (設計 D4)。
**欠けると、agent は見えていないものを壊す** — 見えない property を上書きする、知らない node と
重ねて置く、など。人間向けの graphdown と違い、ここでは「欠けない」が要件そのものである。

## どのように

- **例**: id・本文・label・layout が行に出る / 改行を含む本文が 1 行に収まる (JSON の文字列) /
  template を渡すと種別の一覧・種別の名前・種別の説明 (種類ごとの指示、D13) を注釈に出す。見た目を持つ種類 (group・image) は一覧に見た目を添える (template-update K11。agent が group の種類で足すと group node になることを読めるように) /
  template を引けない種別プロパティ・system の property に注釈が付く / template は引けるが**種類が今の template に無い**種別プロパティは「template "…" に無い種類」と注釈する (「引けない」と言うと agent が template を読めないと誤解する、template-update D5) / **両端の組が種類の規則に合わない edge** には違反の注釈を付ける (画面の破線の印と同じ判定 `edgeViolationOf`。規則を満たす向きなら付けない) / template が配った property (`${templateId}.<名前>`、template-update K7) には template の名前と書いた名前を注釈する / 読むときに補った既定値・template が決めている値 (editable: false)・型に合わない値は**注釈で**言い、`prop` の行にはしない (補った値は File に無いので、書かれた値と区別できるように。T7) / 後から当てた template のプロパティ (#355) には、その template の名前 (引けなければ「引けない」) を注釈する / module の注釈 (依頼の状態など、
  `AnnotateNode`) は node の行の直後に `# ` を付けて出し、無ければ何も足さない (依頼の注釈そのものは依頼の
  module の `requestHeadless.test.ts` が見る、計画 node-actions-request-module.md B3) /
  例が読み戻せる
- **性質**: どんな File も、**注釈 (`#` の行) を除いた行から欠けなく復元できる**。「欠けない」は
  全称命題なので性質で書く
  - 読み戻しは**テストの中だけ**に書く。本体に逆向きは作らない (D4: 書くのは op)
  - 比べる前に揃えるもの: layout の並び (encoding は node の順に出す)、空の property と空の
    `templateIds` (どちらも「無い」と同じ意味で、書く行が無い)
  - 生成器: 文字列には改行・`"`・`\`・`#`・`->` を混ぜる (行の形を壊しうる文字)。property の名前は
    custom・system・extension・種別プロパティの 4 つの小さなプールから引き、値は任意の JSON。
    layout は node・edge の一部と、**対応する要素の無い layout** にも付ける (落としやすい所)。
    parent・edge の端は同じ sheet の node から引く
  - 確かめ: 対応の無い layout を出さないように壊すと、この性質が落ちる

## 参照の graph node の注釈 (#347)

参照の graph node は、本文を Sheet の名前から引くので、書き換えても効かない。指す Sheet が消えていることもある。
`prop` の行に指す先の id はあるが、それだけでは agent はこの 2 つに気づけないので、注釈で言う。

- 例: `read_file`・`read_sheet`・`read_node` のどれでも、指す Sheet (在る) と、消えていること (無い) を注釈に出す
- 例: 注釈を足しても、注釈を除いた行から欠けなく復元できる (指す先は `prop` の行にある)

## Sheet 1 枚と検索 (#439)

CS KnowledgeGraph は約 66 万字あり、`read_file` の出力が 1 回の文脈に入らなかった。agent が必要な所だけを
読めるように、Sheet 1 枚 (`encodeSheet`) と検索 (`encodeSearch`) の口を足した。

- `encodeSheet` (例): 指した Sheet の行だけを File の見出しと一緒に出す。template の注釈もその Sheet の分だけ。
  無い Sheet は undefined (道具の側で断る)
- `encodeSheet` (性質): **どの Sheet を読んでも**、注釈を除いた行から File の見出しとその Sheet が欠けなく
  復元できる。`encodeFile` の「欠けなく」(agent-actor D4) を、範囲を絞っても守ることを述べる命題である。
  生成器は `encodeFile` の性質と同じ `fileArb` で、Sheet の id が重なる File は除く (重なると「どの Sheet」が
  決まらない)
- `encodeSearch` (例): 当たった node・edge を `<種類> <id> sheet <sheetId> "<Sheet 名>" <欄> ["<property 名>"] "<抜粋>"`
  の 1 行で出す。行の id は `read_sheet` や書く道具にそのまま渡せる。改行を含む本文も 1 行に収まる。
  当て方は画面の検索 (`searchFiles`、shared に移した) と同じなので、system の property には当てない。
  上限で打ち切ったら見出しでそう言う (黙って欠けると、無いと誤解する)
- `encodeNode` (例、#439 `read_node`): 基点と近傍を、File と Sheet の見出し (template の注釈もその Sheet の分)
  の下に `read_file` と同じ行で出す。段数を超える node は出ない。node ごとに最も近い段を `# 段 k` の注釈で添える
  (行の順は木の順なので、段は注釈で言う)。node は Sheet をまたいで探し、無ければ undefined (道具の側で断る)
- `encodeNode` (性質): 注釈を除いた行は、基点と近傍の node・edge を、property・layout まで**欠けなく**
  復元する。どの node・edge を選ぶかは `neighborhood` (shared) の性質のテストが見るので、ここでは期待値を
  `neighborhood` から作り、「選んだものを `read_file` と同じだけ書いたか」に絞る。生成器は `fileArb`
  (自己ループ・端の無い edge・group の親子も出る) に段数 1〜3 を足し、node の id が Sheet をまたいで重なる File は
  除く (重なると基点の Sheet が決まらない)
