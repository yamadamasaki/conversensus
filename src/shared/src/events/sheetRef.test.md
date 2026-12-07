# sheetRef.test.ts — 参照の graph node (#347)

## 何を

- `sheetRefOf`: node が参照の graph node なら、指す SheetId を読む
- `projectFile` (→ `resolveSheetRefs`): 畳み込みの後で、参照の graph node の名前と label を sheet から引く
- `isVanishedSheetRef`: 指す sheet が、いまの一覧に無いか
- `resolveSheetRefs`: 画面が sheet の一覧を変えた後に引き直す口

## なぜ

ふつうの sheet に graph node を置けるようにする (用途: CS KnowledgeGraph の Interaction を sub-aspect の sheet
への目次にする)。metagraph の graph node は sheet の一覧から**導出**するので、全 sheet が自動で出る。
ふつうの sheet では、置いた分だけ出す。

名前の正は sheet の 1 か所にする (metagraph と同じ)。そのため、node に保存した名前は使わず、畳み込みの
後で引き直す。壊れたときは、**名前が sheet と食い違う**・**消えた sheet への edge が黙って消える** という
形で現れ、画面を見ても気づきにくい。

## どのように

### 例

| テスト | 固定すること |
| --- | --- |
| `sheetRefOf` | 空文字・文字列でない値は参照にしない (開けない node を作らない) |
| 名前は指す sheet から、label は `graph` | 引き直しの本体 |
| sheet を改名すると参照の名前も変わる | 名前の正は sheet 側 |
| 🔴 setContent・setLabel は効かない | 引き直しが最後に上書きする。効くと名前が sheet と食い違う |
| 🔴 指す sheet が消えても node と edge は残る | metagraph と違う点。利用者が置いて edge を張ったものなので黙って消さない。名前は置いたときのもの (op-log の最後の値) |
| node.remove で消える。sheet は消えない | 消すのは参照だけ。metagraph では graph node を消すと sheet が消える (画面の読み替え) が、ここではそうしない |
| ふつうの node はそのまま | 引き直しが参照の graph node 以外に触れない |
| `isVanishedSheetRef` | 画面が「消えた sheet」の印を出す判定 |
| 参照が無ければ同じ sheet を返す | 画面のメモ化が同一性で描き直しを省ける |

### 性質

- **∀ 指す先の sheet への操作列 (改名・消す・作り直す)**: 参照の名前は、指す sheet が在ればその今の名前で、
  無ければ置いたときの名前。どちらでも node と edge は残り、label は `graph`
- **∀ 一覧**: 引き直しは冪等

生成器の判断: 指す先の sheet は **2 つのプール**、名前は 3 つのプールから引く。広くすると、同じ sheet を
消してから作り直す・改名してから消す、といった重なりを引かない。指す sheet (`T1`) と、指さない sheet (`T2`)
を混ぜて、関係のない sheet の操作が参照に効かないことも見る。

### 取り込み (`localStore.test.ts`)

File の取り込みは Sheet の id を振り直す。参照の graph node の `sheetRef` も付け替えないと、取り込んだ File の
目次が元の File の Sheet を指したまま、全部「消えた参照」になる。取り込んだ File に無い Sheet を指すもの
(書き出す前に消えていた) は、そのまま残す。
