# #348 graph から markdown へ — 計画

> issue #348 (汎用の仕組み)。最初の使い手は #433 (CS KnowledgeGraph を markdown にして文書のサイトに出す)。
> 仕様案は利用者の #348 のコメント (2026-12-09)。**汎用の変換器と、分野ごとの手直し**に分ける:
> 変換器は「property に書かれた対応付け」を読むだけで、分野 (CSKG など) は template を通してその property を配る。
> 前例: `deepse/architecture/step4/graphdown.md` (入門を graph にしようとして延期。説得的な文章は graph に向かない、
> ontology の方が向く — それが #433)。

## 0. 決めること

| # | 問い | 状態 |
| --- | --- | --- |
| Q1 | 向き | **graph → markdown だけ。**markdown → graph と往復は今は考えない (利用者, 2026-12-09)。markdown は毎回作り直す派生物で、手で直さない |
| Q2 | 循環と、親が複数ある node | **最初に辿り着いた所で中身を書き、2 回目からは link だけにする。循環はそこで切れる** (利用者, 2026-12-09) |
| Q3 | group | **group と要素の node の間は「特別な」has-a 関係とみなす** (利用者, 2026-12-09)。細部は §2.3 の案 |
| Q4 | 対応付けの property が node にも edge にも無いとき | **start node の property で「無視する」か「全部入れる」かを決める** (利用者, 2026-12-09)。start node にも無いときの既定は **全部入れる** (提案どおり、利用者 2026-12-09) (node は paragraph)。黙って中身が消えると気づけない |
| Q5 | 構造の edge (下位項目) と参照の edge (関連) の区別 | **提案どおり** (利用者, 2026-12-09)。edge の property で `child` / `link` / `none`。property の無い edge は Q4 の方針に従い、「全部入れる」なら `child` (親が複数になった分は Q2 で link になる) |
| Q6 | 変換器が読む property の名前 | **提案どおり** (利用者, 2026-12-09)。§2.4。要素自身の `markdown.*` を先に、無ければ template の既定値 (`<templateId>.markdown.*`、K7・K12) を、Sheet の `templateIds` の順で |
| Q7 | 兄弟の順序 | **提案どおり** (利用者, 2026-12-09)。**図の上の位置**。上から下、同じ段 (縦の差が閾値以内) は左から右、それでも並べば node id。必ず同じ結果になる。明示の順序 (edge label の引数など) は要ると分かってから |
| Q8 | どこで動かすか | **提案どおり** (利用者, 2026-12-09)。**純粋な関数 `(File, start node) → 文書` を module (`src/modules/markdown`) に置き、先に headless から (#433 はリリースごとに作り直すのでボタンが要らない)。画面のボタンは後** |
| Q9 | start node の印 | **提案どおり** (利用者, 2026-12-09)。property `markdown.document` (値は文書の名前、ファイル名の元)。start node を持つ template を module が配る (利用者の案)。front matter は本文ではなく property (`markdown.frontmatter`、YAML の文字列) — 本文は図の上に見える題なので |
| Q10 | block の種類 (最初の語彙) | **提案どおり** (利用者, 2026-12-09)。`heading`・`paragraph`・`list`・`image`・`none`。定義リストなど CommonMark に無いものは #433 で要ると分かってから |

## 1. 調べたこと

🔵 = 事実 (2026-12-09 にコードで確かめた)、⚪ = そこからの帰結。

### F1: node と edge が持てるもの

🔵 node は `content` (本文)・`label` (LPG の label、template の種別名)・`properties`・`nodeType` (`group` / `image`)・
`parentId` (入っている group) を持つ。edge は `source`・`target`・`label`・`properties` (`shared/src/schemas.ts`)。
🔵 位置は Sheet の `layouts` にあり、**group の中の node は親からの相対座標**である (`client/src/graph/coords.ts`)。
⚪ 兄弟の順序 (Q7) を位置で決めるとき、兄弟は同じ親を持つので相対座標のまま比べてよい。edge の子 (別の group にいる
ことがある) は絶対座標で比べる (`absolutePositionOf` は client にある。shared へ下ろすか、同じ計算を持つ)。

### F2: template の既定値は「読むときに補う」形がもうある

🔵 template-update の K12 で、template の既定値は作成時に写さず、**読むときに補う**。要素自身の値があればそれが勝つ。
計算は `shared/src/template/effective.ts` (`effectiveTemplateProperties`)。
🔵 template の作者が書いた property は名前空間 `<templateId>.<名前>` に入る (K7)。複数の template の値は保存の上では
ぶつからない。
⚪ 利用者の案「template の値が引き継がれ、上書きもできる」は、この上に載る。残るのは「変換器はどの名前を読むか」と
「複数の template が同じ名前を配ったときの順」だけ (Q6)。

### F3: node の操作の口はあるが、出力の種類が違う

🔵 依頼は ad hoc ではなく、node の操作の拡張点 (`NodeModule`・`NodeAction`、`client/src/nodeActions/nodeAction.ts`、
PR #363・#364) に載っている。操作は宣言と純粋な関数で、**GraphEvent (graph への書き込み) を返す**。
🔵 core (shared・client・headless) は module を import しない。どれを使うかは入口が決める (CLAUDE.md 規約 4)。
⚪ markdown の生成は graph の外 (download・ファイル) に出す。ボタンにするには、操作の結果に「出力」という新しい種類が
要る。#433 はボタンを要らないので、変換の芯を純粋な関数にしておけば、ボタンは後で足せる (Q8)。

### F4: 参照と画像

🔵 Sheet を指す参照の node がある (`shared/src/events/sheetRef.ts`)。image node は画像を blob で持つ。
⚪ 参照の node は「別の文書 (その Sheet の start node の文書) への link」、image node は画像の埋め込みに写せる。
文書をまたぐ link には「どの node がどの文書のどこに書かれたか」の表が要る (§2.5)。

## 2. 形

### 2.1 2 段に分ける

1. **木を作る** (`deriveOutline`): start node から辿り、文書の木 (outline) を作る。何を子にし、どの順に並べ、
   2 回目の訪問を link にするかはここで決まる。markdown の構文は知らない
2. **書く** (`renderMarkdown`): 木の節を、その block の種類に従って markdown にする

分ける理由: 循環・複数の親・group・順序という難しい所は 1 にだけあり、性質のテストで「どんな graph でも止まり、
どの node も中身を書くのは高々 1 回」と言える。2 は例のテストで足りる。後で別の出力 (HTML など) を足すときも 2 だけを替える。

### 2.2 辿り方

- start node の子: start node から出る構造の edge の target (Q5)
- node の子: その node から出る構造の edge の target と、group ならその要素 (§2.3)
- 一度中身を書いた node に再び辿り着いたら、link の節にする (Q2)。辿っている途中の祖先に戻るのも同じ扱いで、循環はここで切れる
- 対応付けの無い node・edge は、start node の方針 (Q4) で「無視」なら辿らない、「全部入れる」なら paragraph と child として扱う
- `none` の node は書かないが、その子は辿る (親を飛ばして持ち上げる) — 「見出しにだけ要る中継の node」を消せる

### 2.3 group (Q3)

- group と要素の間は has-a。**edge と同じ「子」だが、edge より先に並べる**案 (group の中身がその group の本体)
- group 自身の本文 (名前) は、group に対応付けが無ければ `heading` として扱う案 (#433 は group を見出しにしたい)
- 入れ子の group は見出しの深さを 1 つずつ下げる
- 要素の順序は Q7 (相対座標)
- **edge が子として引けるのは、group に入っていない node だけ** (実装で具体化、2026-12-09)。group の要素は必ず group の下に
  書き、要素を指す edge は関連になる。CSKG の Abstraction で確かめた形: 概念は分類 (group) の下、概念から `refers-to` で
  指された link の node (group の外) は概念の下、概念どうしの意味の edge (`is-part-of` は部分 → 全体) は関連。
  group を優先しないと、意味の edge が概念を別の分類の下へ引きずり込む

### 2.4 property の名前 (Q6 の案)

| 名前 | 置く所 | 値 |
| --- | --- | --- |
| `markdown.document` | start node | 文書の名前 (ファイル名の元)。これがある node が start node |
| `markdown.unmapped` | start node | `include` / `ignore` (Q4) |
| `markdown.frontmatter` | start node | YAML の文字列 |
| `markdown.block` | node | `heading` / `paragraph` / `list` / `image` / `none` |
| `markdown.edge` | edge | `child` / `link` / `none` |

読む順: 要素自身の `markdown.<名前>` → template の既定値 `<templateId>.markdown.<名前>` (Sheet の `templateIds` の順で最初)。
分野ごとの手直しは、template の種別の既定値に `markdown.block` を書くこと (例: CSKG の「概念」は `heading`) になる。

### 2.5 文書をまたぐ link (#433 の段)

- 変換を「File 全体 → 文書の集まり」で回し、先に全文書の木を作って「node → (文書, アンカー)」の表を作り、それから書く
- 参照の node・本文の Deep Link (`#/v/<file>/<sheet>`) は、表に当たれば文書の中のアンカーへ、当たらなければ残す
- GitHub の permalink はそのまま (#433)

## 3. 進め方

| 段 | 中身 | 状態 |
| --- | --- | --- |
| M0 | この計画で Q4〜Q10 を決める | 済 (2026-12-09)。§2.3・§2.4 も提案どおり。**目標: CSKG ができるだけ少ない手間でうまく変換できること** |
| M1 | `src/modules/markdown` を作り、`deriveOutline` (辿り方・group・順序・循環) を性質のテストつきで | 済。本番 CSKG の Abstraction (157 node・255 edge) を**対応付け無しで**通し、分類が `##`・概念が段落・関連が link の文書 (1200 行) になることを確かめた |
| M2 | `renderMarkdown` (Q10 の語彙)、front matter | 済 |
| M3 | start node を持つ template を module が配る (種別の既定値に `markdown.*`) | 後回し (2026-12-09): CSKG は start node を Sheet ごとに 1 つ手で置けば足りる。種別の既定値 (`<templateId>.markdown.block`) は今の template graph の property でも書ける |
| M4 | headless の入口 (MCP の道具 `export_markdown`、または script) — 文書と画像をファイルに書き出す | 済。MCP の道具 `export_markdown(fileId, outDir)`、同じファイル名の文書は作らない。画像は `outDir/images/<CID>.<拡張子>` (ラスタ形式だけ、手元の store → 載せた参加者の PDS の順に取る、取れなければ返事で言う)。image node の 1 行目は alt、残りは画像の下の説明 |
| M5 | 文書をまたぐ link (§2.5) | 済。本番 CSKG の Abstraction と Composition を一緒に通し、互いへの Deep Link がすべて文書の中の link になり、書き出していない Sheet への link だけがアプリの URL のまま残ることを確かめた |
| M6 | #433 に当てる: CSKG の template に対応付けを入れ、`docs/` に置き、リリースの手順に作り直しを入れる (#433 側で計画) | サイト側は済: `docs/cskg/` (nav「CS KnowledgeGraph」、目次は置いた文書から作る・順は front matter の `order`、graph の本文を Vue の template として読ませないようページを `v-pre` で包む)、リリースの手順に作り直しを足した。metagraph の導出 node も Sheet の文書への link にした (metagraph の Sheet を目次 `index` にする)。対応付けは要らなかった (template は触らない)。残り: 本番 CSKG の各 Sheet に start node を置き、`export_markdown` で書き出して commit |
| 後 | 画面のボタン (node の操作に「出力」の種類を足す、F3) | |

## 4. 範囲の外

- markdown → graph、往復 (Q1)
- 定義リスト・表・注釈など CommonMark の外の構文 (Q10、要ると分かってから)
- 明示の順序 (edge label の引数・property) (Q7、位置で困ってから)
- graph としての i18n (graphdown.md の問い。文書の言語は今は graph の言語のまま)
