---
order: 1
---

# Abstraction

<a id="n-d5f46a47-46b1-484e-88c5-fa1bad7a6c23"></a>

## op / op-log

<a id="n-e8f97b97-6e04-4d97-9705-873d751c01c3"></a>
**op-log**

File の正典。batch の列で、File ごとに actor がそれぞれ自分の PDS に書く。画面のグラフ (projection) はここから導く。trunk・branch・判断ログが同じ因果の範囲を共有する

- participates-in → [畳み込み](#n-236cc4da-30b7-4028-b457-6d8058e5887f)

<a id="n-817a2a8a-2a93-46d9-8757-62b66b9479b8"></a>
**Batch**

利用者の 1 操作 = op の列 (1 件以上)。undo/redo の単位で、1 つの Sheet の中で完結する。
持つもの: id・actor・clock・seq・deps・timestamp (表示用。順序には使わない)・sheetId・ops。merge の写しなら copyOf (元の点)・mergedIn (merge の commit)

- is-part-of → [op-log](#n-e8f97b97-6e04-4d97-9705-873d751c01c3)
- participates-in → [発行](#n-5dddd672-8594-4e37-a0a7-565deb68a575)
- participates-in → [受信](#n-50026d89-8b0a-473a-99dd-6cdca9e23de4)
- participates-in → [未ログインの編集の出し直し](#n-660d5b4d-b448-454f-b320-99cae1d35774)

<a id="n-1f9e8f25-b3fe-44d2-9b10-363bd9492b80"></a>
**unified.ts** (op の語彙)

- [Batch](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/shared/src/events/unified.ts#L683-L720)
- [Op](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/shared/src/events/unified.ts#L220-L440)
- [Op の分類](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/shared/src/events/unified.ts#L106-L127)
- [全順序](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/shared/src/events/unified.ts#L84-L104)
- [知らない op](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/shared/src/events/unified.ts#L722-L770)

<a id="n-60d9ce98-edb9-4057-86f4-74ff051db4ad"></a>
**Op**

atomic な操作。`kind` で区別する。
node.add / remove / setParent / setContent / setLabel / setProperty / setLayout / setStyle、edge.add / remove / reconnect / setLabel / setProperty / setLayout / setStyle / setLabelOffset、sheet.create / remove / setName / setDescription / setProperty / reorder、file.setName / setDescription / remove、branch.create / setStatus / remove、commit.add。
property はキー 1 つが単位 (`*.setProperties` は読むが新しくは出さない)

- is-part-of → [Batch](#n-817a2a8a-2a93-46d9-8757-62b66b9479b8)
- associates-with → [Op の分類](#n-07a0fd87-8df4-43aa-a49d-6f6d207f7561)
- refers-to → [**unified.ts** (op の語彙)](#n-1f9e8f25-b3fe-44d2-9b10-363bd9492b80)

<a id="n-b15fb489-af37-4c7b-9f7c-d243d269df34"></a>
**Projection**

op-log を畳み込んだ結果のグラフ (File・Sheet・node・edge と property・位置)。保存はせず、いつでも op-log から導き直せる

- depends-on → [op-log](#n-e8f97b97-6e04-4d97-9705-873d751c01c3)
- participates-in → [畳み込み](#n-236cc4da-30b7-4028-b457-6d8058e5887f)

<a id="n-de0bc7e5-1cf7-4c8a-a48f-d6318cc964d9"></a>
**project.ts** (畳み込み)

- [orderBatches](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/shared/src/events/project.ts#L213)
- [projectBatches](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/shared/src/events/project.ts#L228)
- [projectFile](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/shared/src/events/project.ts#L586)

<a id="n-9135ce30-04dc-4cd7-b3e5-78b8c603cf95"></a>
**Lamport clock**

畳み込みの全順序の第 1 キー。全順序は clock → actor → id で比べる (端末の時計 timestamp は使わない)。グラフの op-log と判断ログが同じ規則で並ぶ

- is-part-of → [Batch](#n-817a2a8a-2a93-46d9-8757-62b66b9479b8)
- participates-in → [畳み込み](#n-236cc4da-30b7-4028-b457-6d8058e5887f)
- refers-to → [**unified.ts** (op の語彙)](#n-1f9e8f25-b3fe-44d2-9b10-363bd9492b80)

<a id="n-39179a6d-5f5a-4550-bfba-b201669a7e9d"></a>
**因果の点と deps**

点 (actor, seq): actor ごとの連番で、trunk の File (branch と判断ログを含む) の中で 1 から歯抜けなく振る。
deps: 書いた時点の因果の知識 (version vector)。自分の項目は載せない。前回からの差分で送る。
どちらも畳み込みの順序には使わない (順序は clock)

- is-part-of → [Batch](#n-817a2a8a-2a93-46d9-8757-62b66b9479b8)

<a id="n-827a7e62-9f4b-4eec-b6c9-a568d183fe71"></a>
**causalClock.ts / causality.ts** (因果)

- [発番器](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/shared/src/events/causalClock.ts)
- [version vector](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/shared/src/events/causality.ts)

<a id="n-07a0fd87-8df4-43aa-a49d-6f6d207f7561"></a>
**Op の分類**

3 つの層が 1 つの列挙に並んでいる。
- 基本語彙 (LPG): structure・content・layout は同期する。presentation は端末だけ (規則で導き直せる)
- 器: file (Sheet・File)
- 意味論 (拡張): semantic (branch・commit)

- refers-to → [**unified.ts** (op の語彙)](#n-1f9e8f25-b3fe-44d2-9b10-363bd9492b80)

<a id="n-4b368536-2142-4c26-97b9-415f218c1ce8"></a>
**知らない op の読み飛ばし**

知らない op を落としても、知っている op の並びは保たれる (FPR の完了基準 5)

- constrains → [Op](#n-60d9ce98-edb9-4057-86f4-74ff051db4ad)
- constrains → [畳み込み](#n-236cc4da-30b7-4028-b457-6d8058e5887f)

<a id="n-fcd9413c-bc3b-47ca-8cf7-fe60e7d14032"></a>
**op の語彙の性質テスト**

- [unified.test.ts](https://github.com/yamadamasaki/conversensus/blob/v1.6.0/src/shared/src/events/unified.test.ts)

<a id="n-218ca34c-0c0e-4346-b05e-1369d70b3669"></a>
**読み飛ばしを保証する設計**

- [template の定義と適用 × 収束 (op の語彙はコアが閉じる)](composition.md#n-75fc7663-45cc-44f7-a837-78f4a034ad6b)
- [module × 収束 (module は op を足さない)](composition.md#n-e5637b3b-17e8-4398-b6b4-6930f36b02fa)

<a id="n-acdd36ec-7537-4f9e-b5b9-24dc47b97310"></a>
**発番の一意性**

同じ因果の点 (actor, seq) は 2 度振られない

- constrains → [因果の点と deps](#n-39179a6d-5f5a-4550-bfba-b201669a7e9d)
- constrains → [発行](#n-5dddd672-8594-4e37-a0a7-565deb68a575)

<a id="n-ac344c67-f2eb-424a-a1c5-183d336404b4"></a>
**発番器の性質テスト**

- [causalClock.test.ts](https://github.com/yamadamasaki/conversensus/blob/v1.6.0/src/shared/src/events/causalClock.test.ts)

<a id="n-77e1be11-c3ca-4ad4-bb38-78755a63dccb"></a>
**発番の一意性を保証する設計**

- [因果の点の発番 × 収束](composition.md#n-e73b540c-d45d-4c86-8fd1-e7d11be5d094)

<a id="n-6b4991c8-ce60-4ef6-b7e0-bd5aa9957b5e"></a>
**収束**

同じ op の集合を見た 2 つの手元は、配送の順によらず同じ projection になる

- constrains → [Projection](#n-b15fb489-af37-4c7b-9f7c-d243d269df34)
- constrains → [畳み込み](#n-236cc4da-30b7-4028-b457-6d8058e5887f)

<a id="n-249a7ff8-0b00-4b33-ba45-5bfe97de8c75"></a>
**収束を保証する設計**

- [畳み込み × 収束 (順序と並行を分ける)](composition.md#n-758ccba8-3ab0-4c5d-9f8e-070dcc3e48a1)
- [収束 (品質属性)](composition.md#n-343d8d84-b508-4752-9eec-0aa1bc7b112f)

<a id="n-d12f020b-525c-4086-9ae3-af1eea8ee095"></a>
**収束の性質テスト**

- [convergence.test.ts](https://github.com/yamadamasaki/conversensus/blob/v1.6.0/src/client/src/sync/convergence.test.ts)

<a id="n-55c2b115-87da-4c79-8564-6a2bf1456438"></a>
**畳み込みの順序非依存と冪等**

batch の並びを入れ替えても、同じ batch が 2 回届いても、畳み込みの結果は変わらない

- constrains → [畳み込み](#n-236cc4da-30b7-4028-b457-6d8058e5887f)
- constrains → [受信](#n-50026d89-8b0a-473a-99dd-6cdca9e23de4)

<a id="n-4b976354-a0bc-417c-bc42-9ddedc9783f1"></a>
**畳み込みの性質テスト**

- [branchFold.test.ts](https://github.com/yamadamasaki/conversensus/blob/v1.6.0/src/shared/src/events/branchFold.test.ts)

<a id="n-6eb4b39b-4673-4969-b8d6-434218eeb23f"></a>
**順序非依存と冪等を保証する設計**

- [畳み込み × 収束 (順序と並行を分ける)](composition.md#n-758ccba8-3ab0-4c5d-9f8e-070dcc3e48a1)
- [受信の照合 × 収束 (1 件で全体を止めない)](composition.md#n-71a7f246-6eba-45cd-9525-2774cca24f01)

<a id="n-10c68bf3-ea59-4615-bae0-48963bc8fa80"></a>
**因果と全順序の整合**

a → b (a が b より前) なら、全順序でも a が先に並ぶ。vector clock は順序を置き換えない

- constrains → [Lamport clock](#n-9135ce30-04dc-4cd7-b3e5-78b8c603cf95)
- constrains → [因果の点と deps](#n-39179a6d-5f5a-4550-bfba-b201669a7e9d)

<a id="n-6ebfdd74-9b17-4c60-b545-2af610e29760"></a>
**因果の性質テスト**

- [causality.test.ts](https://github.com/yamadamasaki/conversensus/blob/v1.6.0/src/shared/src/events/causality.test.ts)

<a id="n-87be148e-21a5-4205-bd99-ea6011e570bb"></a>
**因果と全順序の整合を保証する設計**

- [畳み込み × 収束 (順序と並行を分ける)](composition.md#n-758ccba8-3ab0-4c5d-9f8e-070dcc3e48a1)
- [全順序の畳み込み (projectFile)](composition.md#n-fed3ab67-e2c5-4c4c-b31c-1ab94e1343fa)

<a id="n-7e1b080a-cf18-4af1-9677-1b4b7c8784bf"></a>
**因果の正しさ**

happenedBefore は実際の「見ていた」関係と一致する半順序。2 つの batch は「前・後・並行」のちょうど 1 つに当たる

- constrains → [因果の点と deps](#n-39179a6d-5f5a-4550-bfba-b201669a7e9d)
- verified-by → [因果の性質テスト](#n-6ebfdd74-9b17-4c60-b545-2af610e29760)

<a id="n-29353d22-1c74-4147-8839-03bc987526db"></a>
**因果の正しさを保証する設計**

- [因果の判定 (causality)](composition.md#n-c2c839b9-c87a-41ff-bbb2-6362d13e1bc0)

<a id="n-d7734fc4-ee03-40fd-b802-3c7dad3b60c5"></a>
**deps の差分**

どこで送れなくても、届いた分から全体の deps に戻せる

- constrains → [因果の点と deps](#n-39179a6d-5f5a-4550-bfba-b201669a7e9d)

<a id="n-2e3f97e3-4a4b-40b5-b4cb-8d663a03ce11"></a>
**deps の差分を保証する設計**

- [差分の deps (depsDelta)](composition.md#n-67ac81df-6d47-4b4c-ac57-d801295a4970)

<a id="n-28ec58a0-18aa-4573-a5f2-46b4d45c9a9d"></a>
**deps の差分の性質テスト**

- [depsDelta.test.ts](https://github.com/yamadamasaki/conversensus/blob/v1.6.0/src/client/src/atproto/depsDelta.test.ts)

<a id="n-5dddd672-8594-4e37-a0a7-565deb68a575"></a>
**発行**

利用者の操作を batch にし、発番器 (causal clock) で clock・seq・deps を押して、端末の op-log に積み、自分の PDS に書く

- precedes → [受信](#n-50026d89-8b0a-473a-99dd-6cdca9e23de4)
- refers-to → [**causalClock.ts / causality.ts** (因果)](#n-827a7e62-9f4b-4eec-b6c9-a568d183fe71)

<a id="n-50026d89-8b0a-473a-99dd-6cdca9e23de4"></a>
**受信**

参加者の PDS から、手元に無い batch だけを引く。同じ batch は id で一度だけ入る。
知らない種類の op は捨てずに保存し、読むときに読み飛ばす (更新したクライアントではその時から効く)。batch そのものは落とさない (点が歯抜けにならないように)

- precedes → [畳み込み](#n-236cc4da-30b7-4028-b457-6d8058e5887f)
- refers-to → [**unified.ts** (op の語彙)](#n-1f9e8f25-b3fe-44d2-9b10-363bd9492b80)

<a id="n-236cc4da-30b7-4028-b457-6d8058e5887f"></a>
**畳み込み**

batch を全順序 (clock → actor → id) に並べ、知っている op を順に当てて projection を作る。
同じ元を指す merge の写しは最初の 1 つだけを採る。競合は OR-Set (存在) と LWW (値は後勝ち) で解く

- refers-to → [**project.ts** (畳み込み)](#n-de0bc7e5-1cf7-4c8a-a48f-d6318cc964d9)

<a id="n-3ea62c8c-d343-493a-8821-8ff184eabec6"></a>

## graph

<a id="n-a67e3978-79cc-4694-a4d6-60f6c89999e5"></a>
**Graph**

Sheet の中身。node と edge の labelled property graph (LPG)。projection が Sheet ごとに組み立てる

- is-part-of → [Projection](#n-b15fb489-af37-4c7b-9f7c-d243d269df34)
- is-part-of → [Sheet](#n-4e226edd-629b-4855-b159-1cf39ed6ae54)

<a id="n-7483ce7a-461d-4975-9b4e-aebd83b98422"></a>
**schemas.ts** (graph の形)

- [Node](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/shared/src/schemas.ts#L109-L122)
- [Edge](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/shared/src/schemas.ts#L147-L153)
- [Node の layout](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/shared/src/schemas.ts#L95-L106)
- [Edge の layout](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/shared/src/schemas.ts#L124-L144)
- [Sheet](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/shared/src/schemas.ts#L155-L174)

<a id="n-2b881737-636e-4954-8943-794cd1892f87"></a>
**Node**

持つもの: id (UUID)・content (本文、markdown)・label (LPG の label。無くてもよい)・properties・nodeType (無し = 文字の node / group / image)・parentId (入っている group)。
本文は content であって label ではない。label には template などの拡張が意味 (種別名) を与える

- is-part-of → [Graph](#n-a67e3978-79cc-4694-a4d6-60f6c89999e5)
- is-part-of → [Group](#n-e629cce3-d2b7-4eda-9d1f-bd531f39e569)
- participates-in → [削除のカスケード](#n-10ba6254-6289-4c93-a317-b6107b0e7ea2)
- refers-to → [**schemas.ts** (graph の形)](#n-7483ce7a-461d-4975-9b4e-aebd83b98422)

<a id="n-55d9004b-c7a2-4f74-98a1-80ea970c5a3b"></a>
**Edge**

持つもの: id・source・target・label・properties。向きを持つ。
同じ Sheet の node どうしだけを結ぶ。端の node が消えれば edge も消える

- is-part-of → [Graph](#n-a67e3978-79cc-4694-a4d6-60f6c89999e5)
- depends-on → [Node](#n-2b881737-636e-4954-8943-794cd1892f87)
- participates-in → [削除のカスケード](#n-10ba6254-6289-4c93-a317-b6107b0e7ea2)
- refers-to → [**schemas.ts** (graph の形)](#n-7483ce7a-461d-4975-9b4e-aebd83b98422)

<a id="n-b2b805be-e408-408c-93ee-61edfc23ecb9"></a>
**Image node**

nodeType が image の node。画像そのものは blob で、property `app.conversensus.image` が blob の CID を指す。
CID はバイト列から決まる (CIDv1 / raw / sha-256) ので、未ログインでも先に確定でき、後から PDS へそのまま上げられる

- is-a → [Node](#n-2b881737-636e-4954-8943-794cd1892f87)

<a id="n-23e339da-699c-42e3-9aad-e55408b42b4c"></a>
**property の名前**

- [規約 (propertyEditor.md「名前」)](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/deepse/requirements/spec/propertyEditor.md#名前)
- [properties.ts](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/shared/src/events/properties.ts)
- [blob.ts (画像の参照)](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/shared/src/blob.ts)

<a id="n-e629cce3-d2b7-4eda-9d1f-bd531f39e569"></a>
**Group**

nodeType が group の node。子は parentId で group を指す (入れ子にできる)。子の位置は親からの相対。
content は見出しに出る。group を消すと子孫もまとめて消える

- is-a → [Node](#n-2b881737-636e-4954-8943-794cd1892f87)
- participates-in → [グループ化 / 解除](#n-2f4234fb-1ead-468a-950c-0cdf74d0539b)

<a id="n-7ecdf892-da80-4577-acbe-d755c35a728e"></a>
**Property**

名前 → 値 (JSON)。名前の規約は `.` を含むかどうかで決まる。
- system: `app.conversensus.*` (本体のもの。利用者は書き換えない)
- extension: 提供者のドメインの逆順 (template の種別は `template.<id>.kind`)
- custom: `.` を含まない名前 (共同作業者の間で共有する)
書き換えはキー 1 つが単位で、値は後勝ち

- is-part-of → [Node](#n-2b881737-636e-4954-8943-794cd1892f87)
- is-part-of → [Edge](#n-55d9004b-c7a2-4f74-98a1-80ea970c5a3b)
- refers-to → [property の名前](#n-23e339da-699c-42e3-9aad-e55408b42b4c)

<a id="n-ed271404-9efc-443e-8875-50abb4ad3edd"></a>
**Layout**

位置と形。参加者で共有する (layout の op)。
- node: x・y・width・height (group の中は親からの相対)
- edge: 接続点 (sourceHandle・targetHandle)・線の形 (bezier / straight / step / smoothstep)・label の位置のずれ
競合しても解かない (位置は「在るべき」という主張ではない)

- associates-with → [Node](#n-2b881737-636e-4954-8943-794cd1892f87)
- associates-with → [Edge](#n-55d9004b-c7a2-4f74-98a1-80ea970c5a3b)
- participates-in → [グループ化 / 解除](#n-2f4234fb-1ead-468a-950c-0cdf74d0539b)
- refers-to → [**schemas.ts** (graph の形)](#n-7483ce7a-461d-4975-9b4e-aebd83b98422)

<a id="n-e1ccd2ae-3766-43f5-a17d-fd319b616cff"></a>
**Style**

見た目 (presentation)。端末だけのもので、同期しない。規則から導き直せる

- associates-with → [Node](#n-2b881737-636e-4954-8943-794cd1892f87)

<a id="n-e6bba807-2b9c-4a61-88ed-759b2393e94d"></a>
**削除のカスケード**

node を消すと、規則が言う集合 (子孫の node と、端を失う edge) がちょうど消え、孤児は残らない

- constrains → [削除のカスケード](#n-10ba6254-6289-4c93-a317-b6107b0e7ea2)

<a id="n-d534fd7f-f469-4df8-ae39-2a3240b9cdb8"></a>
**削除のカスケードの性質テスト**

- [cascade.test.ts](https://github.com/yamadamasaki/conversensus/blob/v1.6.0/src/shared/src/events/cascade.test.ts)

<a id="n-e5b675b2-8be1-4f09-8328-60fc06453809"></a>
**property の往復**

`apply(from, diff(from, to)) = to`。差分に現れないキーは変わらない

- constrains → [Property](#n-7ecdf892-da80-4577-acbe-d755c35a728e)

<a id="n-6a54e696-a1c8-4fee-8123-b5a931ba7ccc"></a>
**property の性質テスト**

- [properties.test.ts](https://github.com/yamadamasaki/conversensus/blob/v1.6.0/src/shared/src/events/properties.test.ts)

<a id="n-bf7262fd-07de-4834-a292-a48a78ee4535"></a>
**property の往復を保証する設計**

- [graph editor × 収束 (property は 1 つずつ op にする)](composition.md#n-445a0af0-ea03-41c1-84a8-e1b3a9ea905a)

<a id="n-10ba6254-6289-4c93-a317-b6107b0e7ea2"></a>
**削除のカスケード**

node.remove は対象だけでなく、子孫の node と、端を失う edge も消す。
何が消えるかは op ではなくそのときの状態で決まるので、規則を 1 箇所に置き、projection と競合の検出が同じものを使う

<a id="n-c8a2c4c4-1cea-42c1-8ccf-2a0a4461e16c"></a>
**削除とグループ化**

- [cascade.ts](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/shared/src/events/cascade.ts)
- [グループ化 / 解除の op (toUnified.ts)](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/client/src/events/toUnified.ts#L146-L192)

<a id="n-2f4234fb-1ead-468a-950c-0cdf74d0539b"></a>
**グループ化 / 解除**

グループ化: group を足し (node.add)、選んだ node をその中へ移して (node.setParent)、位置を group からの相対に付け替える。
解除: 子を group の外側の親へ移し (一番外なら親なし)、位置を付け替え、group を消す (node.remove)。
どちらも 1 つの操作 = 1 つの batch

- refers-to → [削除とグループ化](#n-c8a2c4c4-1cea-42c1-8ccf-2a0a4461e16c)

<a id="n-db8ac564-d010-4df3-81a6-018461572ad0"></a>

## container

<a id="n-343eac22-a326-4fef-af6d-bee41af40fd1"></a>
**File**

共同作業の単位。持つもの: id・name・description・Sheet の列。
op-log・参加者の名簿・版 (branch) はどれも File ごと。File の姿は op-log から導く

- depends-on → [op-log](#n-e8f97b97-6e04-4d97-9705-873d751c01c3)
- participates-in → [File の削除](#n-b905203f-9c35-4c6b-ae01-bf525974c562)

<a id="n-045bcb98-7650-4a63-acae-9467cd58b806"></a>
**File と Sheet**

- [File (schemas.ts)](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/shared/src/schemas.ts#L176-L181)
- [Sheet (schemas.ts)](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/shared/src/schemas.ts#L155-L174)
- [sheetKind.ts](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/shared/src/events/sheetKind.ts)
- [derivedNode.ts (metagraph)](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/shared/src/events/derivedNode.ts)
- [isFileDeleted (project.ts)](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/shared/src/events/project.ts#L639-L643)

<a id="n-4e226edd-629b-4855-b159-1cf39ed6ae54"></a>
**Sheet**

File の中の 1 枚のグラフ。持つもの: id・name・description・templateIds (作るときに当てた template)・properties・node と edge と layout。
並び順は sheet.reorder で決める。content の batch は 1 つの Sheet の中で完結する

- is-part-of → [File](#n-343eac22-a326-4fef-af6d-bee41af40fd1)
- participates-in → [Sheet の作成](#n-22e0cb43-451a-4a01-a37d-72e9e5f16e8f)
- refers-to → [File と Sheet](#n-045bcb98-7650-4a63-acae-9467cd58b806)

<a id="n-a63154d6-e5cc-48ef-8791-0fc75e9c3ca3"></a>
**Sheet の種別**

Sheet の property `app.conversensus.sheetKind`。値は metagraph・template、無ければただの Sheet。
特殊なグラフを op の種類を足さずに表す (拡張が op を足すと、持たない相手が畳めず、同じ op-log から違う projection が出る)。知らない種別はただの Sheet として開く

- associates-with → [Sheet](#n-4e226edd-629b-4855-b159-1cf39ed6ae54)
- refers-to → [File と Sheet](#n-045bcb98-7650-4a63-acae-9467cd58b806)

<a id="n-528a47a0-c081-40ca-84c2-a8383d2dc069"></a>
**Folder**

File を並べる棚。actor ごとのもので op-log には載らず、他の参加者には関係しない (端末の間では共有する)。
自分の PDS に 1 Folder 1 record (`app.conversensus.v2.folder`)、File の置き場も 1 File 1 record (`filePlacement`)。項目ごとに後勝ち。置き場の無い File は一番上に出る

- associates-with → [File](#n-343eac22-a326-4fef-af6d-bee41af40fd1)

<a id="n-f0dc6b2f-f222-4385-8d3d-0c9e663c4b1a"></a>
**Folder と通知**

- [folders/types.ts](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/client/src/folders/types.ts)
- [notices/](https://github.com/yamadamasaki/conversensus/tree/v1.5.0/src/client/src/notices)
- [collection の NSID (atproto/types.ts)](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/client/src/atproto/types.ts#L32-L59)
- [設計 notification.md](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/deepse/architecture/step3/notification.md)

<a id="n-b5a7d575-6374-4b8b-bf56-65a6007606f0"></a>
**通知 (Notice)**

システムから利用者への知らせ (競合・当てた template の新しい版など)。内容は受信のたびに op-log から検出し直し、PDS には「閉じた」ことだけを置く (`noticeDismissal`)。
通知の鍵はどの端末で検出しても同じ値になるので、1 台で閉じれば他の端末でも出なくなる。前に出ていない File の競合は File ごとに控え、タブに印を付ける

- depends-on → [op-log](#n-e8f97b97-6e04-4d97-9705-873d751c01c3)
- associates-with → [File](#n-343eac22-a326-4fef-af6d-bee41af40fd1)
- participates-in → [通知を閉じる](#n-ef7a5bae-0143-434e-8ed6-f9aebc6599c8)
- refers-to → [Folder と通知](#n-f0dc6b2f-f222-4385-8d3d-0c9e663c4b1a)
- participates-in → [Implicit merge](#n-d093be35-a8ca-446a-a10c-85e18f68edfb)
- participates-in → [新しい版を知らせ、版を進める](#n-fc484bbb-a8c5-419b-9b4a-9eb7c5be9e0c)

<a id="n-7235335c-ef5a-40ba-aaf9-b42cec7f0b6a"></a>
**Metagraph**

File の Sheet の一覧を graph node として見せる Sheet。graph node は op として積まず、Sheet の一覧から導く (property `app.conversensus.derivedFromSheet` が元の Sheet を指す)。
graph node どうしの edge は普通に書ける (例: 「uses」で template との関係を書く)

- is-a → [Sheet](#n-4e226edd-629b-4855-b159-1cf39ed6ae54)
- depends-on → [File](#n-343eac22-a326-4fef-af6d-bee41af40fd1)
- refers-to → [File と Sheet](#n-045bcb98-7650-4a63-acae-9467cd58b806)

<a id="n-64d5ea83-0e87-4c8a-8d80-21827aa06031"></a>
**2 台の同時編集の収束 (Folder)**

どんな操作と同期の順でも、最後に送り合えば 2 台と PDS が揃う

- constrains → [Folder](#n-528a47a0-c081-40ca-84c2-a8383d2dc069)

<a id="n-6e9d0843-d262-4d5d-933f-a7212048bc04"></a>
**Folder の複製の性質テスト**

- [folderReplica.test.ts](https://github.com/yamadamasaki/conversensus/blob/v1.6.0/src/client/src/folders/folderReplica.test.ts)

<a id="n-4ef0b2f2-9802-4021-b8f3-52d04e1a3865"></a>
**Folder の木の決定性**

入力の並びによらず同じ木になる。改名を当てれば収束する

- constrains → [Folder](#n-528a47a0-c081-40ca-84c2-a8383d2dc069)

<a id="n-4b6b01c2-b1c0-4bee-8bbd-82e5b6b94fea"></a>
**Folder の木の性質テスト**

- [folderTree.test.ts](https://github.com/yamadamasaki/conversensus/blob/v1.6.0/src/client/src/folders/folderTree.test.ts)

<a id="n-164e3bf5-b46b-4f80-b3d3-b0afa154fbe0"></a>
**参照の graph node** (v1.7.0、#347)

ふつうの Sheet に、利用者が**置いた分だけ**出る graph node。同じ File の Sheet を指す (system property `app.conversensus.sheetRef`)。置くのは今の node.add で、op の種類は足さない。
名前 (content) と label `graph` は畳み込みの後で指す Sheet から引く (名前の正は Sheet の 1 か所。この node への setContent・setLabel は効かない)。
指す Sheet が消えても node と edge は残す (利用者が置いて edge を張ったものなので黙って消さない)。
metagraph の graph node (導出) とは印を分ける: `derivedFromSheet` を使い回すと、導き直しで消える。用途: sub-aspect の Sheet への目次

- depends-on → [Sheet](#n-4e226edd-629b-4855-b159-1cf39ed6ae54)
- associates-with → [Metagraph](#n-7235335c-ef5a-40ba-aaf9-b42cec7f0b6a)

<a id="n-11491789-3d6f-4899-a31d-9293cd6234f9"></a>
**参照の graph node** (v1.7.0、#347)

- [sheetRef.ts (印・名前を引く・消えた参照)](https://github.com/yamadamasaki/conversensus/blob/2412171e45c8371d1fa951c922dd02dde9645340/src/shared/src/events/sheetRef.ts)
- [project.ts (畳み込みの後で名前を引く)](https://github.com/yamadamasaki/conversensus/blob/2412171e45c8371d1fa951c922dd02dde9645340/src/shared/src/events/project.ts)
- [sheetRef.test.ts](https://github.com/yamadamasaki/conversensus/blob/2412171e45c8371d1fa951c922dd02dde9645340/src/shared/src/events/sheetRef.test.ts)

<a id="n-22e0cb43-451a-4a01-a37d-72e9e5f16e8f"></a>
**Sheet の作成**

sheet.create。template はこのときだけ op に載る (templateIds)。後から当てる template は op を足さず、Sheet の property (`app.conversensus.appliedTemplate.<template の Sheet>`) で表す

<a id="n-b905203f-9c35-4c6b-ae01-bf525974c562"></a>
**File の削除**

file.remove が op-log に 1 つでもあれば、その File は消えたものとして扱う (取り消しは無い)。受信した参加者の手元でも消える

- causes → [通知を閉じる](#n-ef7a5bae-0143-434e-8ed6-f9aebc6599c8)
- refers-to → [File と Sheet](#n-045bcb98-7650-4a63-acae-9467cd58b806)

<a id="n-ef7a5bae-0143-434e-8ed6-f9aebc6599c8"></a>
**通知を閉じる**

利用者が閉じると、`noticeDismissal` を自分の PDS に 1 件書く (足すだけの集合)。File を消すと、その File の既読も消す

- refers-to → [Folder と通知](#n-f0dc6b2f-f222-4385-8d3d-0c9e663c4b1a)

<a id="n-9af145e3-9dfd-46ea-9699-da6f64d375fa"></a>

## version

<a id="n-561e8803-dfbc-4d69-8af6-2f3c1595c27b"></a>
**Trunk**

File の本線。File の op-log そのもの。branch・commit・fork のメタも trunk の op-log に書くので、trunk を畳めば誰の手元でも同じ branch の一覧が出る

- is-a → [op-log](#n-e8f97b97-6e04-4d97-9705-873d751c01c3)
- participates-in → [Merge (explicit)](#n-90172c1e-9189-49c0-9f11-a6fc6108cb54)
- participates-in → [Implicit merge](#n-d093be35-a8ca-446a-a10c-85e18f68edfb)

<a id="n-ddb18d97-a012-4362-a79c-56b36d86885e"></a>
**branch と commit**

- [branch / commit の op (unified.ts)](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/shared/src/events/unified.ts#L140-L218)
- [branchLog.ts (Commit・Branch・batchesUpTo)](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/shared/src/events/branchLog.ts)
- [branchFold.ts (メタの畳み込み)](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/shared/src/events/branchFold.ts)
- [Deep Link の at= (viewLink.ts)](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/client/src/links/viewLink.ts)

<a id="n-009de4b8-5a3d-40dd-a568-1de899bec7ea"></a>
**Branch**

base の commit + その branch で書いた batch。1 つの Sheet を対象にし、batch は専用の file id (branchFileId) の op-log に貯める (File の一覧には出ない)。
branch の Sheet = base までの trunk の batch + branch の batch の projection。
status は creating / open / merged / closed (後勝ち)。branch.remove で消すと戻らない (remove-wins)

- depends-on → [Commit](#n-7ed566bd-ab2e-406a-9fe5-7dfe50d776c6)
- associates-with → [Sheet](#n-4e226edd-629b-4855-b159-1cf39ed6ae54)
- participates-in → [Branch の作成](#n-775e663e-3c4b-41a6-8ec7-4adec76b817c)
- participates-in → [Merge (explicit)](#n-90172c1e-9189-49c0-9f11-a6fc6108cb54)
- refers-to → [branch と commit](#n-ddb18d97-a012-4362-a79c-56b36d86885e)

<a id="n-7ed566bd-ab2e-406a-9fe5-7dfe50d776c6"></a>
**Commit**

op-log の上の名前付きの時点。持つもの: id・message・at (clock)・authorActor・kind (commit / merge)・vector (切断面)。merge なら取り込んだ branch とその位置 (sourceBranchId・sourceAt)。
commit.add で書く (branchId が無ければ trunk の commit)。merge も commit と一列に履歴に並ぶ

- is-part-of → [Trunk](#n-561e8803-dfbc-4d69-8af6-2f3c1595c27b)
- refers-to → [branch と commit](#n-ddb18d97-a012-4362-a79c-56b36d86885e)

<a id="n-9d6dc8e0-bc7d-41fe-8dd2-7b5dd1ba20b0"></a>
**Fork**

implicit merge が保留した競合を、branch として残す記録。
- 競合の原因 (origin: どちらの op か・何が対立したか) を**検出した時点で凍結して**書く。畳み直しても同じ競合が出るとは限らないため
- 参加者が同じ競合を別々に検出しても、conflictKey で 1 つに畳む (順序で最初のものが正、ほかは別名)
- 書かないと、解決したはずの fork が同期のたびに復活する

- is-a → [Branch](#n-009de4b8-5a3d-40dd-a568-1de899bec7ea)

<a id="n-336b23e3-b305-4286-bdd0-ee255a8b0a65"></a>
**merge と fork**

- [merge.ts (追記と対立の検出)](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/shared/src/events/merge.ts)
- [fork.ts](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/shared/src/events/fork.ts)
- [仕様 merging.md](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/deepse/requirements/spec/merging.md)

<a id="n-338e49b9-a811-4041-90e5-82a821130357"></a>
**切断面 (cut)**

actor ごとの最大の seq (version vector)。その時点に含まれる batch = 切断面に覆われる batch。
commit・merge・分岐点・過去の時点の表示がどれもこれで時点を指す。Deep Link では `at=<actor>@<seq>` を actor ごとに並べる (無ければ最新、値の無い `at=` は空の時点)

- is-part-of → [Commit](#n-7ed566bd-ab2e-406a-9fe5-7dfe50d776c6)
- depends-on → [因果の点と deps](#n-39179a6d-5f5a-4550-bfba-b201669a7e9d)
- participates-in → [過去の時点を見る](#n-b8950412-6012-47d3-8986-aad7ea1bc914)
- refers-to → [branch と commit](#n-ddb18d97-a012-4362-a79c-56b36d86885e)

<a id="n-6d4d81c4-bc30-4a26-842f-bc5fe116f88a"></a>
**fork の一意性**

同じ conflictKey の fork は高々 1 つ

- constrains → [Fork](#n-9d6dc8e0-bc7d-41fe-8dd2-7b5dd1ba20b0)
- verified-by → [畳み込みの性質テスト](#n-4b976354-a0bc-417c-bc42-9ddedc9783f1)

<a id="n-c1558a67-9792-48d1-837c-f1419db2e14c"></a>
**fork の一意性を保証する設計**

- [競合の鍵 (conflictKeyOf)](composition.md#n-e418cd3a-c0ed-4de5-bb92-6a6a827b96a9)
- [端末の控えと、op-log から求め直す fork](composition.md#n-6e505dec-d0eb-430e-b4fc-ad4554c0ae11)

<a id="n-d56057be-e303-4b5d-a065-8f946aa187f0"></a>
**写しの一意性**

同じ元を指す写しは、届く順によらず最初の 1 つだけが残る

- constrains → [Merge (explicit)](#n-90172c1e-9189-49c0-9f11-a6fc6108cb54)
- constrains → [畳み込み](#n-236cc4da-30b7-4028-b457-6d8058e5887f)

<a id="n-28dd4289-c53b-49f9-85fb-1f6cea10b7c0"></a>
**畳み込み (写し) の性質テスト**

- [project.test.ts](https://github.com/yamadamasaki/conversensus/blob/v1.6.0/src/shared/src/events/project.test.ts)

<a id="n-f01495a0-cb8e-490c-bd3f-82033d06b1a6"></a>
**写しの一意性を保証する設計**

- [merge の写し (copyOf)](composition.md#n-0b3d6e68-6740-497d-91ca-7f2115881a57)
- [分岐と合流 × 収束 (写しの名義)](composition.md#n-f23f9c05-b787-45eb-98a5-f2d54e0c20cd)

<a id="n-bcc87abd-29a2-4381-8d53-b70c50482669"></a>
**merge 後の姿**

merger の予測 = 実際に merge した後の trunk。続けて merge しても、写し済みのものは二重にならない

- constrains → [Merge (explicit)](#n-90172c1e-9189-49c0-9f11-a6fc6108cb54)

<a id="n-f92af64b-0b94-4cd0-9b33-19c52e763cfb"></a>
**merger の性質テスト**

- [merger.test.ts](https://github.com/yamadamasaki/conversensus/blob/v1.6.0/src/client/src/sync/merger.test.ts)

<a id="n-517f8068-bb6a-4455-97ec-49298c95d406"></a>
**merge 後の姿を保証する設計**

- [3 way merge の画面 × 収束 (解決の編集はどこに積むか)](composition.md#n-2c717a55-93a7-4584-9c3b-24149745a966)

<a id="n-04e1b422-fc97-43e9-ac40-b4bb776abcf3"></a>
**競合の境界**

競合か上書きかは因果で決まる。いまの値と並行な新着は必ず競合になる

- constrains → [Implicit merge](#n-d093be35-a8ca-446a-a10c-85e18f68edfb)
- constrains → [Fork](#n-9d6dc8e0-bc7d-41fe-8dd2-7b5dd1ba20b0)

<a id="n-aad91d9a-6e46-480a-8cb2-ea246e61beec"></a>
**競合の性質テスト**

- [conflicts.test.ts](https://github.com/yamadamasaki/conversensus/blob/v1.6.0/src/client/src/sync/conflicts.test.ts)

<a id="n-bb574e2d-4af2-4e81-8f8a-cf90e46d8095"></a>
**競合の境界を保証する設計**

- [競合と上書きの判定 × 収束](composition.md#n-99c9b5ba-a5af-4bc3-b773-ef3ac646736c)

<a id="n-cd4593a3-1a3e-432f-8ac9-226919e96371"></a>
**切断面**

切断面で切った姿は、その時点に実際にあった姿。分岐点より前では branch = trunk

- constrains → [切断面 (cut)](#n-338e49b9-a811-4041-90e5-82a821130357)
- constrains → [過去の時点を見る](#n-b8950412-6012-47d3-8986-aad7ea1bc914)

<a id="n-33307074-307a-435b-9c74-6cecfb0651dd"></a>
**切断面の性質テスト**

- [address.test.ts](https://github.com/yamadamasaki/conversensus/blob/v1.6.0/src/shared/src/events/address.test.ts)

<a id="n-daa9fefe-a9a7-49b5-9ad2-f2a54e573290"></a>
**切断面を保証する設計**

- [分岐と合流 × 収束 (分岐点)](composition.md#n-3eae5ec9-2976-4313-ac5d-133782a5c113)

<a id="n-775e663e-3c4b-41a6-8ec7-4adec76b817c"></a>
**Branch の作成**

branch.create を trunk に書く (名前・Sheet・専用の file id・base の commit)。最初の 1 回だけが効き、後から変える op は無い

- precedes → [Merge (explicit)](#n-90172c1e-9189-49c0-9f11-a6fc6108cb54)

<a id="n-b8950412-6012-47d3-8986-aad7ea1bc914"></a>
**過去の時点を見る**

切断面に覆われる batch だけを畳んで、その時点の Sheet を出す (読むだけ)。commit を選ぶ・Deep Link の at= で開く、のどちらでも同じ

- refers-to → [branch と commit](#n-ddb18d97-a012-4362-a79c-56b36d86885e)

<a id="n-90172c1e-9189-49c0-9f11-a6fc6108cb54"></a>
**Merge (explicit)**

branch の batch の写しを trunk の先端の後へ足し、merge の commit を書く。写しは merge した人の batch (新しい id・merge した人の点) で、copyOf に元の点、mergedIn に merge の commit を持つ。
対立の扱い: content は後勝ち + 並行の変更を対立として検出、layout は後勝ちだけ、structure は削除依存と並行の変更を検出 (property はキー 1 つが単位)

- refers-to → [merge と fork](#n-336b23e3-b305-4286-bdd0-ee255a8b0a65)

<a id="n-d093be35-a8ca-446a-a10c-85e18f68edfb"></a>
**Implicit merge**

参加者が trunk に並行に書いた op を、畳み込みが合わせること。冪等な導出なので op-log には書かない。
競合が見つかれば、通知し、fork として書く。決着するまでは add-wins (削除より追加を優先し、要素を消さない) で表示する — 判断を保留するなら情報を消さない方に倒す

- causes → [Merge (explicit)](#n-90172c1e-9189-49c0-9f11-a6fc6108cb54)
- is-part-of → [畳み込み](#n-236cc4da-30b7-4028-b457-6d8058e5887f)
- refers-to → [merge と fork](#n-336b23e3-b305-4286-bdd0-ee255a8b0a65)

<a id="n-e5c2eaf0-83d6-41a2-a6ed-d2060f1daa42"></a>

## actor / identity

<a id="n-090285f3-b967-4210-aac8-365e052dca4a"></a>
**DID**

ATProto のアカウントの識別子 (`did:plc:…`)。その人の repo (PDS) を指す。op-log・Folder・既読・agent の宣言はどれも自分の DID の repo に書く (他人の repo には書けない)。
handle (`<名前>.pds.conversensus.site` など) は表示用の名前で、DID から引く

<a id="n-b21bc598-988a-4507-9a83-9a9f5896886e"></a>
**Actor**

op を書く主体。`<DID>#<deviceId>`。未ログインなら `local#<deviceId>`。
DID だけでは同じ人の別の端末を区別できず (因果の順序と重複排除の単位にならない)、deviceId だけでは誰の編集かが失われるので、両方を組み合わせる

- depends-on → [DID](#n-090285f3-b967-4210-aac8-365e052dca4a)
- depends-on → [端末 (device)](#n-46ce92e3-2054-4540-b341-4825f7b76671)
- is-part-of → [Batch](#n-817a2a8a-2a93-46d9-8757-62b66b9479b8)
- participates-in → [ログイン](#n-3c2f05d5-2a81-4330-8908-8d2d6ddc00b5)

<a id="n-493a4d12-5c60-4fe9-8a2f-e1d1f1e7d1e9"></a>
**actor**

- [Actor の書式 (unified.ts)](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/shared/src/events/unified.ts#L46-L80)
- [sync/actor.ts (deviceId)](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/client/src/sync/actor.ts)
- [adoptLocalActors.ts (未ログインの編集の出し直し)](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/client/src/sync/adoptLocalActors.ts)
- [計画 pre-fpr-local-actor.md](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/deepse/plans/pre-fpr-local-actor.md)
- [authors.ts (書いた人)](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/shared/src/events/authors.ts)

<a id="n-46ce92e3-2054-4540-b341-4825f7b76671"></a>
**端末 (device)**

deviceId で識別する。ブラウザでは端末に保存した id、headless (agent) では置き場所 (data dir) が 1 つの端末にあたる (同時に 2 つの process で使わないよう lock を持つ)

- refers-to → [actor](#n-493a4d12-5c60-4fe9-8a2f-e1d1f1e7d1e9)

<a id="n-9333e231-95fa-4762-b61a-f923795f9bf6"></a>
**Agent**

言語モデルなどの agent も、人間と同じく自分の DID と repo を持つ actor として参加する (人間の repo に代わりに書く委任は採らない。委任すると op の由来が壊れ、op は他人の repo に永久に残るので後から直せない)。
agent ごとに DID を分け、作った人が operator。参加の手続き・競合・merge・通知はそのまま効く

- is-a → [Actor](#n-b21bc598-988a-4507-9a83-9a9f5896886e)

<a id="n-e6236c59-67c9-4a57-829e-15c942cedeb5"></a>
**agent**

- [設計 agent-actor.md](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/deepse/architecture/step4/agent-actor.md)
- [agentDeclaration.ts (宣言と裏付け)](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/shared/src/events/agentDeclaration.ts)
- [headless の cli.ts (login・profile)](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/headless/src/cli.ts)

<a id="n-43413b44-c3f1-449b-aa59-ba231e2953b9"></a>
**Agent の宣言と裏付け**

- 宣言: agent の repo の `app.conversensus.v2.agentProfile` (rkey `self`)。operator の DID・model・説明
- 裏付け: operator の repo の `app.conversensus.v2.operatedAgent` (rkey = agent の DID)
両方がそろい互いを指していれば「裏付けあり」、宣言だけなら「agent を名乗っている」。裏付けだけでは何でもない (名乗っていない DID を他人が agent と呼ぶことはできない)。
表示にだけ使い、振舞いは変えない。File をまたぐ話なので op-log には置かない

- associates-with → [Agent](#n-9333e231-95fa-4762-b61a-f923795f9bf6)
- participates-in → [Agent の宣言を書く](#n-a2ed739a-c1d1-4aa6-a36d-671b2fb0ba53)
- refers-to → [agent](#n-e6236c59-67c9-4a57-829e-15c942cedeb5)

<a id="n-8bc43d00-e1b3-457b-a8b1-cbe7857196cf"></a>
**書いた人 (author)**

node・edge の意味を変える op を出した actor 全員 (作成・本文・label・property・親の変更)。位置と見た目は数えない (並べ替えた人が全部の作者にならないように)。
op に既にあるので projection から導く (op は足さない)。作った人を先頭に、あとは最後に書いた順

- depends-on → [Actor](#n-b21bc598-988a-4507-9a83-9a9f5896886e)
- associates-with → [Node](#n-2b881737-636e-4954-8943-794cd1892f87)
- associates-with → [Edge](#n-55d9004b-c7a2-4f74-98a1-80ea970c5a3b)
- refers-to → [actor](#n-493a4d12-5c60-4fe9-8a2f-e1d1f1e7d1e9)

<a id="n-40b92d55-70a6-4a55-9288-d76bbff0787c"></a>
**actor の付け替え**

未ログインの log を自分の actor へ書き換えても projection は同じで、元の actor (`local#…`) は残らない

- constrains → [未ログインの編集の出し直し](#n-660d5b4d-b448-454f-b320-99cae1d35774)
- constrains → [Actor](#n-b21bc598-988a-4507-9a83-9a9f5896886e)

<a id="n-42f2b51c-143a-4437-9308-7bc643f47d3d"></a>
**eventStore の性質テスト**

- [eventStore.test.ts](https://github.com/yamadamasaki/conversensus/blob/v1.6.0/src/shared/src/store/eventStore.test.ts)

<a id="n-02a70417-b95c-42f5-9e7b-1acf7f2b172f"></a>
**作者**

要素の作者は、その要素に意味を変える op を出した人ちょうどで、batch の並びによらない

- constrains → [書いた人 (author)](#n-8bc43d00-e1b3-457b-a8b1-cbe7857196cf)

<a id="n-bc5153d3-b596-4582-9ec3-55421a3cea23"></a>
**作者の性質テスト**

- [authors.test.ts](https://github.com/yamadamasaki/conversensus/blob/v1.6.0/src/shared/src/events/authors.test.ts)

<a id="n-3c2f05d5-2a81-4330-8908-8d2d6ddc00b5"></a>
**ログイン**

PDS に OAuth でログインする (ブラウザ。headless は loopback redirect で、セッションは最長 2 週間)。常駐の agent は app password も使う。
ログインすると actor が `<DID>#<deviceId>` になる

- precedes → [未ログインの編集の出し直し](#n-660d5b4d-b448-454f-b320-99cae1d35774)
- precedes → [Agent の宣言を書く](#n-a2ed739a-c1d1-4aa6-a36d-671b2fb0ba53)
- refers-to → [agent](#n-e6236c59-67c9-4a57-829e-15c942cedeb5)

<a id="n-660d5b4d-b448-454f-b320-99cae1d35774"></a>
**未ログインの編集の出し直し**

未ログインで書いた編集 (`local#<deviceId>`) は、ログインしたときに自分の actor の batch へ書き換えて出し直すかを訊く。「この端末に残す」と答えた File は、名前も含めて何も送らない (#253)

- refers-to → [actor](#n-493a4d12-5c60-4fe9-8a2f-e1d1f1e7d1e9)

<a id="n-a2ed739a-c1d1-4aa6-a36d-671b2fb0ba53"></a>
**Agent の宣言を書く**

operator が agent の DID でログインし、宣言 (agentProfile) を書く。operator は App の参加者一覧で「自分の agent と認める」を押して裏付け (operatedAgent) を書く

- refers-to → [agent](#n-e6236c59-67c9-4a57-829e-15c942cedeb5)

<a id="n-d9343a25-ac6b-42f8-beec-83192930c0f9"></a>

## participation

<a id="n-cb2f4f17-4d35-40b8-83a1-3ad780f0863b"></a>
**名簿 (roster)**

File の参加者 (DID) と、それぞれの参加期間。判断ログを畳んで導く。
誰が書けて、誰に届くかはこれで決まる。読み出しは起点 (genesis) から招待の鎖で辿れる repo だけを訪ねる

- depends-on → [判断ログ (judgment log)](#n-075e6018-181a-4662-bf48-44bf99fa7a4f)
- associates-with → [File](#n-343eac22-a326-4fef-af6d-bee41af40fd1)
- associates-with → [DID](#n-090285f3-b967-4210-aac8-365e052dca4a)

<a id="n-0adfb079-ad48-447c-899b-5e477a11f6df"></a>
**名簿と判断ログ**

- [judgment.ts (判断 op)](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/shared/src/events/judgment.ts)
- [participation.ts (名簿の畳み込み・pre 条件)](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/shared/src/events/participation.ts)
- [仕様 participation.md](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/deepse/requirements/spec/participation.md)

<a id="n-075e6018-181a-4662-bf48-44bf99fa7a4f"></a>
**判断ログ (judgment log)**

グラフの op-log とは別の collection (`app.conversensus.v2.judgment`)。畳み込みの意味論が違うため — 判断の op は **pre 条件を検証して、満たさないものを捨てる** (グラフの op には「無効な op」が無い)。捨てた op も返し、画面に invalid と出す。
clock の空間はグラフの op-log と共有する (pre 条件が「この操作より前」を含むので、同じ物差しで並べる)。
判断 op: participation.genesis / invite / accept / resign / revoke / reopen

- depends-on → [Lamport clock](#n-9135ce30-04dc-4cd7-b3e5-78b8c603cf95)
- participates-in → [招待](#n-c549d24c-c042-455c-bb73-e9c45a23cbf5)
- participates-in → [承認](#n-2825844b-2cff-4ba8-9a1c-57927de3e99c)
- participates-in → [取りやめ / 取り消し](#n-10925e0b-2581-4827-bf90-c515424fd1cb)
- participates-in → [引き取り](#n-1eb444ad-03c7-4e44-a0ca-f7f8fdea4a9f)
- refers-to → [名簿と判断ログ](#n-0adfb079-ad48-447c-899b-5e477a11f6df)

<a id="n-50df889e-0acd-40c9-995a-f62f24c6f6af"></a>
**参加期間**

期間を開いた判断 (genesis / accept / reopen) の点から、閉じた判断 (resign / revoke) の点まで。閉じていなければ参加中。
期間の判定は因果の点で行う (別の actor の clock どうしを比べない)。clock の区間は鍵と表示にだけ残す

- is-part-of → [名簿 (roster)](#n-cb2f4f17-4d35-40b8-83a1-3ad780f0863b)
- depends-on → [因果の点と deps](#n-39179a6d-5f5a-4550-bfba-b201669a7e9d)
- participates-in → [期間外の batch を落とす](#n-97eeb13d-1dd7-44a3-89d4-b57bd341953b)
- refers-to → [名簿と判断ログ](#n-0adfb079-ad48-447c-899b-5e477a11f6df)

<a id="n-ce9f5d61-6f6f-4c8d-a83e-3f74013999e2"></a>
**参加コード**

招待した人の DID・招待された人の DID・File の id を JSON にし (`{v:1, f, i, t}`)、base64url にしたもの。
**秘密ではない** — 本人以外の承認は pre 条件で落ちるので、第三者が手に入れても参加できない。署名も要らない。base64url にするのは、手で壊したりコピペで崩れたりしにくくするため。
PDS のアカウントを作る「招待コード」とは別物

- participates-in → [招待](#n-c549d24c-c042-455c-bb73-e9c45a23cbf5)
- participates-in → [承認](#n-2825844b-2cff-4ba8-9a1c-57927de3e99c)

<a id="n-a56f5007-8d2c-4755-95e8-2823ac1fae45"></a>
**同期の側**

- [participationCode.ts (参加コード)](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/client/src/sync/participationCode.ts)
- [participationFilter.ts (期間外を落とす)](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/client/src/sync/participationFilter.ts)
- [syncObligation.ts (再参加の同期)](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/client/src/sync/syncObligation.ts)

<a id="n-7a499db7-3750-4cda-923a-c9d9b2bbc369"></a>
**創設者 (founder)**

File を作り、起点 (participation.genesis) を書いた人。最初の参加者は genesis だけで決まり、genesis は File に 1 つ (2 つ目は捨てる)。
起点は誰でも自分の repo に書けて、順序 (clock・actor) も書き手が選べるので、**創設者は順序ではなく招待の鎖から決め**、その人の起点だけを採る (招待されただけの人が偽の起点を先に並べて名簿を乗っ取れないように)

- is-part-of → [名簿 (roster)](#n-cb2f4f17-4d35-40b8-83a1-3ad780f0863b)
- refers-to → [名簿と判断ログ](#n-0adfb079-ad48-447c-899b-5e477a11f6df)

<a id="n-f3f7e1c8-061d-44ae-bb53-5852a3ad0be3"></a>
**名簿の収束**

同じ op 集合からは、配送の順・応答の順によらず同じ名簿になる

- constrains → [名簿 (roster)](#n-cb2f4f17-4d35-40b8-83a1-3ad780f0863b)
- constrains → [判断ログ (judgment log)](#n-075e6018-181a-4662-bf48-44bf99fa7a4f)
- verified-by → [収束の性質テスト](#n-d12f020b-525c-4086-9ae3-af1eea8ee095)

<a id="n-5b09d45a-0096-4dd2-b705-2902ab1055af"></a>
**参加の性質テスト**

- [participation.test.ts](https://github.com/yamadamasaki/conversensus/blob/v1.6.0/src/shared/src/events/participation.test.ts)

<a id="n-e359f618-ac2e-4ee1-aad3-d0f91550c417"></a>
**名簿の収束を保証する設計**

- [名簿 × 収束 (別の collection にする)](composition.md#n-e5e5ce21-e844-488b-899d-a16cc9c1b8a7)
- [app.conversensus.v2.judgment と名簿の畳み込み](composition.md#n-557e1110-c19d-454e-901d-b947573bd4aa)

<a id="n-79e8bc65-0e35-40b2-81e5-2ec5296d33d8"></a>
**名簿の読み取りの性質テスト**

- [readRoster.test.ts](https://github.com/yamadamasaki/conversensus/blob/v1.6.0/src/client/src/sync/readRoster.test.ts)

<a id="n-8a5d4027-bcc0-4226-8759-ef2b6df8b631"></a>
**参加期間の外の op は効かない**

参加期間の外の op を足しても、projection は変わらない

- constrains → [期間外の batch を落とす](#n-97eeb13d-1dd7-44a3-89d4-b57bd341953b)
- constrains → [参加期間](#n-50df889e-0acd-40c9-995a-f62f24c6f6af)
- verified-by → [収束の性質テスト](#n-d12f020b-525c-4086-9ae3-af1eea8ee095)

<a id="n-d22a2efc-9145-45d3-8b25-2ad38167fbae"></a>
**参加期間の外の op が効かないことを保証する設計**

- [参加期間の判定 × 収束 (因果で判定する)](composition.md#n-d82e4651-8697-4b2e-a42b-69f99c960185)
- [participationFilter (畳み込みの前に落とす)](composition.md#n-69ecf8cd-4d9f-414d-b9b6-90ea95b5f5d2)

<a id="n-bcf73351-c995-4391-ba54-832e3e648ca7"></a>
**再参加の同期**

離脱中は他の参加者の編集を受け取っていないので、そのまま書くと手元にしか無いものに依存した op ができる。再参加したら、同期が済むまでその File を読み取り専用にする (「同期してください」と頼む形にはしない。守られなかったときに壊れるのは相手なので)

- refers-to → [同期の側](#n-a56f5007-8d2c-4755-95e8-2823ac1fae45)

<a id="n-97eeb13d-1dd7-44a3-89d4-b57bd341953b"></a>
**期間外の batch を落とす**

受信の**前に**、batch の著者 (どの repo から読んだかではない) の参加期間の外の batch を落とす。手元に入れてから畳み込みで落とすのではない (後で名簿が変わっても消す手立てが無いので)。
File の起源 (genesis の batch) は誰の判断でもないので対象外

- is-part-of → [受信](#n-50026d89-8b0a-473a-99dd-6cdca9e23de4)
- refers-to → [同期の側](#n-a56f5007-8d2c-4755-95e8-2823ac1fae45)

<a id="n-1eb444ad-03c7-4e44-a0ca-f7f8fdea4a9f"></a>
**引き取り**

participation.reopen。誰も参加していなくなった File を引き取る (最後の 1 人が抜けると、誰も招待できない行き止まりになるため)。
グラフの op-log には触らない。引き取った後に呼ばれた人は著者の参加期間の中の op だけを受け取るので、空白期間の変更は届かない (projection が食い違うのは意図した動作)

- refers-to → [名簿と判断ログ](#n-0adfb079-ad48-447c-899b-5e477a11f6df)

<a id="n-10925e0b-2581-4827-bf90-c515424fd1cb"></a>
**取りやめ / 取り消し**

resign は自分の参加をやめる。revoke は他人の招待・参加を取り消す (承認の前後を問わず 1 つの op)。
取り消し合っても clock 順の pre 条件で誰の手元でも同じ結論になる。
離脱しても手元の File は消えないが、同期は止まる (他の repo を読まず、自分の編集は他の参加者が期間外として落とす)。画面に「同期していません」と出す

- precedes → [再参加の同期](#n-bcf73351-c995-4391-ba54-832e3e648ca7)

<a id="n-c549d24c-c042-455c-bb73-e9c45a23cbf5"></a>
**招待**

participation.invite (target)。次のときは捨てる: 招待した人が参加者でない・相手が既に参加している。
**相手は別の PDS の DID でもよい** (v1.8.0、#342。それまでの「同じ PDS に属さない招待は無効」(`targetForeignPds`) を外した。古い版はこの招待を無効と読むので、別の PDS の参加者が見えない)。
招待した人が参加コードを作って相手に渡す。招待を断る op は無い (承認しなければよい)

- precedes → [承認](#n-2825844b-2cff-4ba8-9a1c-57927de3e99c)

<a id="n-2825844b-2cff-4ba8-9a1c-57927de3e99c"></a>
**承認**

participation.accept を自分の repo に書く。招待されていなければ捨てる。
inviter は「どこを読めば招待が見つかるか」の道しるべで、pre 条件には使わない (genesis も invite も招待した人の repo にあるので、承認した側から辿る先が要る)

<a id="n-57f4915e-b82a-4e00-95c9-12177c6be15b"></a>

## template

<a id="n-7e8a39ca-4ff3-4829-8666-1e824fd5b410"></a>
**Template graph**

種別が template の Sheet。種類の定義を graph で書く (op の種類は足さない)。
適用先は template graph を `Template` に読み替えて使う。template の id は `template.<Sheet の id>` で、種別プロパティの名前空間を兼ねる

- is-a → [Sheet](#n-4e226edd-629b-4855-b159-1cf39ed6ae54)
- depends-on → [Sheet の種別](#n-a63154d6-e5cc-48ef-8791-0fc75e9c3ca3)

<a id="n-c2a7ac5e-f046-42d3-b2f7-5bd9ea1bcfad"></a>
**template graph の読み替え**

- [fromSheet.ts (読み替えの規則)](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/shared/src/template/fromSheet.ts)
- [types.ts (Template の形)](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/shared/src/template/types.ts)
- [kind.ts (種別プロパティ・接続の規則・違反)](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/shared/src/template/kind.ts)
- [fold.ts (複数 template の和)](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/shared/src/template/fold.ts)
- [seed.ts・registry.ts (種)](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/shared/src/template/seed.ts)

<a id="n-c367a534-fe06-4b6a-af3a-175ca95d4946"></a>
**Template (読み替えた種類の表)**

node の種類と edge の種類の一覧。メニュー・接続の可否・edge の種類の自動決定・property の候補は、どれもこれを受ける。
複数の template を当てたときは**和**で畳む (template は語彙を足すもので、狭めるものではない)

- depends-on → [Template graph](#n-7e8a39ca-4ff3-4829-8666-1e824fd5b410)
- participates-in → [接続の規則で判断する](#n-81f196ca-0ba2-463f-8b76-fba6be059d43)
- refers-to → [template graph の読み替え](#n-c2a7ac5e-f046-42d3-b2f7-5bd9ea1bcfad)

<a id="n-b232426a-e5d7-49bf-bff8-e71914caf081"></a>
**Node の種類**

template graph の **label のある node**。種類の id は NodeId、表示名は label、説明は本文、見た目は node の見た目 (nodeType が group なら group の種類)。
**label が重複した node は、どちらも種類にしない** (どちらを採るか根拠が無いため。template graph の画面で警告する)。
label の無い node は使い方の説明書きで、種類にならない

- is-part-of → [Template (読み替えた種類の表)](#n-c367a534-fe06-4b6a-af3a-175ca95d4946)
- refers-to → [template graph の読み替え](#n-c2a7ac5e-f046-42d3-b2f7-5bd9ea1bcfad)

<a id="n-8ae393a9-0ae2-44a8-ba26-0b4e4d431c1c"></a>
**Edge の種類**

template graph の、**少なくとも一方の端が種類である edge**。種類の id は EdgeId、端の組 (from / to) が接続の規則になる。種類でない端は「任意」(この template の種別を持たない node)。
**edge 1 本が 1 つの種類**なので、同じ label の edge が 2 本あれば別々の種類になる (例: Abstraction Template の is-part-of が 2 つ)。label の重複で無効になった node に繋がる edge は種類にしない

- is-part-of → [Template (読み替えた種類の表)](#n-c367a534-fe06-4b6a-af3a-175ca95d4946)
- depends-on → [Node の種類](#n-b232426a-e5d7-49bf-bff8-e71914caf081)
- refers-to → [template graph の読み替え](#n-c2a7ac5e-f046-42d3-b2f7-5bd9ea1bcfad)

<a id="n-f9cf6bc5-a9b0-4d85-b30d-5ea655a94fd8"></a>
**種別プロパティ**

要素がどの種類かを記録する property `<template の id>.kind` (値は種類の id)。nodeType (見た目) の軸ではなく意味の軸。
template ごとに名前空間が分かれるので、複数の template の種類を 1 つの要素が持っても衝突しない。作るときにだけ付き、書き換えられない

- is-a → [Property](#n-7ecdf892-da80-4577-acbe-d755c35a728e)
- associates-with → [Node の種類](#n-b232426a-e5d7-49bf-bff8-e71914caf081)
- refers-to → [template graph の読み替え](#n-c2a7ac5e-f046-42d3-b2f7-5bd9ea1bcfad)

<a id="n-62e111d0-d54e-4b07-9ae9-3794a99d5a4a"></a>
**Template の property**

種類の node / edge の property が、適用先の**既定値**になる。prefix の無い名前 (`期限`) は template の名前空間に入る (`<template の id>.期限`)。
宣言 `app.conversensus.propertySchema.<名前>` = `{type, editable}`:
- type は型の文法 (string・number・date・…)。合わない値は落とさず、印で見せる
- editable: false なら、値は常に template の既定値 (既定値が無いと書けない)
言語ごとの名前・説明は `label:<言語>`・`description:<言語>`

- is-a → [Property](#n-7ecdf892-da80-4577-acbe-d755c35a728e)
- is-part-of → [Template (読み替えた種類の表)](#n-c367a534-fe06-4b6a-af3a-175ca95d4946)
- participates-in → [実効の property を読む](#n-23d29f65-bd63-440a-86d8-6e6b5a9981cb)

<a id="n-a9ccd1ec-ad83-4ebf-bc1e-3b6fad9eb591"></a>
**当て方・property・版**

- [applied.ts (後から当てる)](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/shared/src/template/applied.ts)
- [propertySchema.ts (型と editable の宣言)](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/shared/src/template/propertySchema.ts)
- [effective.ts (実効の property)](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/shared/src/template/effective.ts)
- [version.ts (版の比較)](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/shared/src/template/version.ts)
- [計画 template-update.md](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/deepse/plans/template-update.md)

<a id="n-17f7dca5-7b43-43f4-b78d-f2fa41a07df8"></a>
**当てた template (の参照)**

Sheet が使う template graph と、その切断面 `at`。template は**当てた時点の版**で読む。
- 作るときに当てたもの: `sheet.create` の templateIds (外せない)
- 後から当てたもの: Sheet の property `app.conversensus.appliedTemplate.<template graph の Sheet の id>` = `{at}`。template ごとに別のキーなので、2 人が同時に別の template を当てても両方残る

- associates-with → [Template graph](#n-7e8a39ca-4ff3-4829-8666-1e824fd5b410)
- associates-with → [Sheet](#n-4e226edd-629b-4855-b159-1cf39ed6ae54)
- participates-in → [Template を当てる](#n-4a28b833-85d8-4de6-8635-288ae249b547)
- participates-in → [新しい版を知らせ、版を進める](#n-fc484bbb-a8c5-419b-9b4a-9eb7c5be9e0c)
- depends-on → [切断面 (cut)](#n-338e49b9-a811-4041-90e5-82a821130357)
- refers-to → [当て方・property・版](#n-a9ccd1ec-ad83-4ebf-bc1e-3b6fad9eb591)

<a id="n-1fb4f9f6-fe85-438f-bfd7-a81d38a076d9"></a>
**種 (seed)**

File に複製する template graph の元の表 (Toulmin model など core のものと、依頼・相談など module のもの)。実行時に引く先ではなく、当てた Sheet が参照するのは複製された template graph だけ。
種 → template graph → 種類の表は往復すると同じ種類に戻る

- associates-with → [Template graph](#n-7e8a39ca-4ff3-4829-8666-1e824fd5b410)
- refers-to → [template graph の読み替え](#n-c2a7ac5e-f046-42d3-b2f7-5bd9ea1bcfad)

<a id="n-3937371d-9e03-458d-bf20-6f3e07b44abd"></a>
**template graph の読み替え**

種 → template graph → 読み替え で同じ種類に戻る。読み替えた結果は参照整合性を満たす

- constrains → [Template graph](#n-7e8a39ca-4ff3-4829-8666-1e824fd5b410)
- constrains → [Template (読み替えた種類の表)](#n-c367a534-fe06-4b6a-af3a-175ca95d4946)
- constrains → [種 (seed)](#n-1fb4f9f6-fe85-438f-bfd7-a81d38a076d9)

<a id="n-fdd01d5c-37ac-440b-aa03-b16a84ec6557"></a>
**種の性質テスト**

- [seed.test.ts](https://github.com/yamadamasaki/conversensus/blob/v1.6.0/src/shared/src/template/seed.test.ts)

<a id="n-030c9fce-febd-4978-bfb4-6bcaff2d3035"></a>
**template graph の読み替えを保証する設計**

- [種別プロパティの Sheet と読み替え (fromSheet)](composition.md#n-979e2b54-a79c-4f3b-b848-a75681149d3f)

<a id="n-03b6d725-98b0-40cb-a947-5e9a84b70d17"></a>
**読み替えの性質テスト**

- [fromSheet.test.ts](https://github.com/yamadamasaki/conversensus/blob/v1.6.0/src/shared/src/template/fromSheet.test.ts)

<a id="n-142c2877-cff4-4d5d-b133-854857006a1e"></a>
**edge の種別の決まり方**

候補は「端の種類が合う種別」ちょうど。自動で付くのは、候補が 1 つで両端が種類のときちょうど

- constrains → [Edge の種類](#n-8ae393a9-0ae2-44a8-ba26-0b4e4d431c1c)
- constrains → [接続の規則で判断する](#n-81f196ca-0ba2-463f-8b76-fba6be059d43)
- guaranteed-by → [template graph の読み替えを保証する設計](#n-030c9fce-febd-4978-bfb4-6bcaff2d3035)
- verified-by → [読み替えの性質テスト](#n-03b6d725-98b0-40cb-a947-5e9a84b70d17)

<a id="n-a669874c-44a1-44af-be60-127da0b7e5c1"></a>
**種別の性質テスト**

- [kind.test.ts](https://github.com/yamadamasaki/conversensus/blob/v1.6.0/src/shared/src/template/kind.test.ts)

<a id="n-ce5abc79-af3c-4a4c-9ae4-1a666912c1b7"></a>
**当てた template の順序非依存**

property の並びによらず、同じ template の並びになる

- constrains → [当てた template (の参照)](#n-17f7dca5-7b43-43f4-b78d-f2fa41a07df8)

<a id="n-f1d7ecd7-7ac9-4478-8c24-d2c391ad1252"></a>
**当てた template の順序非依存を保証する設計**

- [版 = 切断面 `at` と、その pull](composition.md#n-39476c41-7deb-4ec0-97c0-09b4dd14a426)

<a id="n-a9a14dd9-9b30-4bce-a9a6-973ab060e829"></a>
**当てた template の性質テスト**

- [applied.test.ts](https://github.com/yamadamasaki/conversensus/blob/v1.6.0/src/shared/src/template/applied.test.ts)

<a id="n-4a28b833-85d8-4de6-8635-288ae249b547"></a>
**Template を当てる**

Sheet を作るとき (sheet.create に載る)、または後から (Sheet の「…」、property を書く) 当てる。値を消せば外れる (後から当てたものだけ)

- precedes → [接続の規則で判断する](#n-81f196ca-0ba2-463f-8b76-fba6be059d43)
- precedes → [実効の property を読む](#n-23d29f65-bd63-440a-86d8-6e6b5a9981cb)
- refers-to → [当て方・property・版](#n-a9ccd1ec-ad83-4ebf-bc1e-3b6fad9eb591)

<a id="n-81f196ca-0ba2-463f-8b76-fba6be059d43"></a>
**接続の規則で判断する**

template の要素どうしを繋ぐとき、規則に無い組は**繋がせない** (警告ではなく拒否)。候補が 1 つなら edge の種類を自動で付ける。普通の node が絡む接続は自由。
template が変わって既にある edge が規則を外れたら、**消しも置き換えもせず**破線の印で見せる (種類が消えた / 両端の組が合わない)

- refers-to → [template graph の読み替え](#n-c2a7ac5e-f046-42d3-b2f7-5bd9ea1bcfad)

<a id="n-23d29f65-bd63-440a-86d8-6e6b5a9981cb"></a>
**実効の property を読む**

template の既定値は作るときに写さず、**読むときに補う** (template を直せば、値を設定していない要素にも効く)。editable: false の値は常に template の既定値。型の判定を添える。
module が配る名前空間付きの値 (依頼の宛先など) は要素ごとの状態なので、今までどおり作るときに写す

- refers-to → [当て方・property・版](#n-a9ccd1ec-ad83-4ebf-bc1e-3b6fad9eb591)

<a id="n-fc484bbb-a8c5-419b-9b4a-9eb7c5be9e0c"></a>
**新しい版を知らせ、版を進める**

当てた切断面で読んだ種類と、trunk の先端で読んだ種類を比べる (template graph の op の有無ではない — node を動かしただけなら新しい版にしない)。違えば通知、先端に template graph が無ければ「削除された」(適用先は止めた版のまま動く)。
「最新の版にする」(pull) で切断面を進める。作るときに当てたものでも property に書く

- refers-to → [当て方・property・版](#n-a9ccd1ec-ad83-4ebf-bc1e-3b6fad9eb591)
