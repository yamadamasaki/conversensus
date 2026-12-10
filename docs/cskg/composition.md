---
order: 3
---

# Composition

<a id="n-1b3961ec-b21d-41c5-bd52-2d5ded52a3f8"></a>

## 品質属性 (Point of View) とシナリオ

<a id="n-39fd585e-924d-4b04-8677-56a55cb25fa4"></a>
**local-first の可用性**

回線も PDS も無くても、開いて読んで書ける。端末の手元が正典で、PDS は共有のための複製先。保存できない窓では編集を始めさせない (黙ってメモリに落とすと閉じた瞬間に消える)

- is-valued → [オフラインで書き、回線が戻ったら送る](#n-1df3480b-c513-41d4-87f6-1eca21d509c2)

<a id="n-b464a8a2-7c76-4210-a4b6-d3e124efc4f5"></a>
**品質属性の出どころ**

- [cs-knowledge-graph.md (Composition の領域と品質属性の軸)](https://github.com/yamadamasaki/conversensus/blob/2e4b5f0fbd87dbbb0934621d2763d2dc126e85b1/deepse/architecture/step4/cs-knowledge-graph.md) (v1.5.0 の後に足された文書なので merge commit で固定)
- [step3.md (D4: op-log は追記のみ)](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/deepse/architecture/step3.md)
- [step2-phase2-sync.md (同期の 1 サイクル・参加期間フィルタ・収束の性質)](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/deepse/plans/step2-phase2-sync.md)

<a id="n-343d8d84-b508-4752-9eec-0aa1bc7b112f"></a>
**収束**

同じ op の集合を受け取った端末は、受け取った順に依らず同じ姿になる (畳み込みが決定論的で、同じ batch を何度受けても変わらない)。因果の点 (actor, seq) が端末をまたいで重ならないことが前提

- is-valued → [2 人が同時に書き、どちらの端末でも同じ姿になる](#n-1b9badcb-d4fe-4d1e-b204-b2a7d011a31f)
- is-valued → [branch で書き、競合を確かめて merge する](#n-6db2c8f3-1807-414e-bac0-5b4f87bc3f4d)

<a id="n-81684f43-5ad2-4b47-a585-fec89bc5316b"></a>
**連合 (小さなサーバ・細い回線)**

数十人の小さな PDS がたくさん連合する前提。中央の中継 (relay・AppView) に頼らず、参加者の PDS へ直接読みに行く。細い回線もありうるので、取るのは要る File の分だけ、流れ (firehose) は合図に留める

- is-valued → [相手の編集が、定期同期を待たずに届く](#n-52001200-1af0-45be-b297-621b53fd4e36)
- is-valued → [agent に依頼し、答えが届く](#n-b1c23cb4-7cae-4faa-9aa1-56a7fdc95ca0)

<a id="n-8f94c3b9-b02c-4c67-9f28-286f9ce318c5"></a>
**security**

秘密 (セッション・鍵) を外に出さない、権限を最小にする。ATProto のレコードは誰でも読めることを前提に、書けるのは自分の repo だけ・取り込むのは名簿と参加期間に適うものだけ

- is-valued → [agent に依頼し、答えが届く](#n-b1c23cb4-7cae-4faa-9aa1-56a7fdc95ca0)

<a id="n-1df3480b-c513-41d4-87f6-1eca21d509c2"></a>
**オフラインで書き、回線が戻ったら送る**

1. 回線の無いまま編集する — 手元の正典に追記され、画面はすぐ変わる
2. 送れていない batch は未送信のキューに残り、同期の状態に件数が出る
3. `online` で送信が再開し、PDS に載る

<a id="n-1b9badcb-d4fe-4d1e-b204-b2a7d011a31f"></a>
**2 人が同時に書き、どちらの端末でも同じ姿になる**

1. A と B がそれぞれ自分の repo に batch を書く
2. 互いに相手の repo から範囲取得し、検査して取り込む
3. 畳み込むと両方の端末で同じグラフになる (競合は消さずに見せる)

<a id="n-52001200-1af0-45be-b297-621b53fd4e36"></a>
**相手の編集が、定期同期を待たずに届く**

1. B が書くと、B の PDS の firehose にフレームが流れる
2. A の画面は collection と rkey の中の fileId だけを見て、開いている File の合図にする
3. 合図を受けた File だけを範囲取得する (合図が抜けても、間隔を延ばした定期同期が拾う)

<a id="n-6db2c8f3-1807-414e-bac0-5b4f87bc3f4d"></a>
**branch で書き、競合を確かめて merge する**

1. branch を切って書く (trunk はその間も進む)
2. merge しようとすると競合が見つかり、merger が新しいタブで開く
3. merge 後の姿を直し、競合をすべて確かめて理由を書き、merge する

<a id="n-b1c23cb4-7cae-4faa-9aa1-56a7fdc95ca0"></a>
**agent に依頼し、答えが届く**

1. 人が依頼の node を書き、宛先に agent を選んで送る
2. 常駐の agent が firehose の合図で気付き、範囲を絞った token で言語モデルを起動する
3. 言語モデルが File を読み、答えの node を自分の repo に書く — 依頼した人の画面に届く

<a id="n-a532a92c-5150-4b43-9370-4bfa45e0da2b"></a>

## グラフ保存 (local-first・OPFS・SQLite・PDS)

<a id="n-260f00a5-4add-4871-b2ff-6975aa87f6ec"></a>
**ローカル正典**

File ごとの op-log を追記だけで持ち、畳み込んだ姿を返す。作成・取り込み・一覧・受信した batch の追記・blob も持つ (かつてのサーバの経路のロジックを集めた `LocalStore`)。画面も headless も同じものを使う

<a id="n-a0e31bd2-496a-4867-a645-0cb925b51fe0"></a>
**ローカル正典 × local-first の可用性**

正典をブラウザの中に置く。IndexedDB ではなく SQLite-WASM + OPFS — 既存の SQL のスキーマとロジックをそのまま活かせる (step3 O5、spike S0-4 で複数接続と WebKit を確認)

- dimension → [ローカル正典](#n-260f00a5-4add-4871-b2ff-6975aa87f6ec)
- dimension → [local-first の可用性](#n-39fd585e-924d-4b04-8677-56a55cb25fa4)
- decision → [SQLite-WASM + OPFS (dedicated Worker)](#n-b3a21771-9f16-4c85-abbb-afec175ad81f)
- decision → [SQL ドライバの口 (bun:sqlite / SQLite-WASM)](#n-630fc54a-f78c-49b0-9361-758002ac2d61)

<a id="n-b3a21771-9f16-4c85-abbb-afec175ad81f"></a>
**SQLite-WASM + OPFS (dedicated Worker)**

ブラウザの正典 `/conversensus.sqlite3`。`opfs` VFS は同期 OPFS を使うので Worker の中だけで動き、各タブが自分の Worker で同じ DB に接続を持つ。他のタブの書き込みは BroadcastChannel で知らせる。cross-origin isolation (COOP/COEP) が要る

- participates-in → [オフラインで書き、回線が戻ったら送る](#n-1df3480b-c513-41d4-87f6-1eca21d509c2)

<a id="n-630fc54a-f78c-49b0-9361-758002ac2d61"></a>
**SQL ドライバの口 (bun:sqlite / SQLite-WASM)**

`EventStore` は SQL を組み立てて型に戻すだけで、DB の呼び方だけをドライバに閉じ込める。同じ契約 (`sqlDriverContract`) を両方に当てる — テストが bun で通したロジックとブラウザで動くロジックが同じコードになる

<a id="n-757f756f-64b7-45f0-9d18-55552967f017"></a>
**因果の点の発番 (端末)**

actor = `<DID>#<deviceId>`。seq を出す単位で、同じ actor を 2 か所が同時に名乗ると点が重なり、PDS の rkey で互いを上書きする

<a id="n-e73b540c-d45d-4c86-8fd1-e7d11be5d094"></a>
**因果の点の発番 × 収束**

同じ origin のタブが同じ deviceId を使うと点が重なる → deviceId を「端末に 1 つ」から「同時に開いているタブに 1 つ」にする (step3 Phase 2 D4)。headless は置き場所の lock で同じことを守る

- dimension → [因果の点の発番 (端末)](#n-757f756f-64b7-45f0-9d18-55552967f017)
- dimension → [収束](#n-343d8d84-b508-4752-9eec-0aa1bc7b112f)
- decision → [deviceId の溜まりと Web Locks (タブごとの actor)](#n-c41dc51b-36c9-4717-831d-a49f78be1a98)
- decision → [headless の置き場所 (`--data`) と lock](#n-13986082-6c58-446b-9416-b4018b3d3347)

<a id="n-c41dc51b-36c9-4717-831d-a49f78be1a98"></a>
**deviceId の溜まりと Web Locks (タブごとの actor)**

localStorage に deviceId の溜まりを持ち、タブは Web Locks で 1 つを借りる。同時に 2 つのタブが同じ id を持つことは無く、actor の数は同時に開いたタブの最大数で頭打ち

- participates-in → [2 人が同時に書き、どちらの端末でも同じ姿になる](#n-1b9badcb-d4fe-4d1e-b204-b2a7d011a31f)

<a id="n-13986082-6c58-446b-9416-b4018b3d3347"></a>
**headless の置き場所 (`--data`) と lock**

1 つの置き場所 = 1 つの端末 (actor)。bun:sqlite の正典・`storage.json` (localStorage の代わり、一時 file から rename)・OAuth のセッション・`lock`。lock は pid を排他 (`wx`) で書き、落ちたプロセスの lock は取り直しの lock を持つ 1 つだけが取り直す

<a id="n-02b83e6f-efd7-4dbb-bd48-327b96594e0c"></a>
**共有の置き場所 (PDS の repo)**

各 actor の batch は、その人の PDS の repo に載る (書けるのは自分の repo だけ)。手元の正典の複製先で、他の参加者はここから読む

<a id="n-75f2f8af-0674-4db1-8f26-bb0d5df744f0"></a>
**ローカル正典 × local-first の可用性 (消える危険)**

Safari (特に iOS) はしばらく使われないサイトの保存領域を消すことがある (ITP)。黙って失わないよう、保存できない窓では編集させず、守りを求め、未送信を見せる (step3 Phase 2 D5・D6)

- dimension → [ローカル正典](#n-260f00a5-4add-4871-b2ff-6975aa87f6ec)
- dimension → [local-first の可用性](#n-39fd585e-924d-4b04-8677-56a55cb25fa4)
- decision → [保存できないときは編集させない・保存領域の守り](#n-80c7c290-2b0b-45ad-affe-2a0d678507f8)

<a id="n-80c7c290-2b0b-45ad-affe-2a0d678507f8"></a>
**保存できないときは編集させない・保存領域の守り**

OPFS が開けない (プライベートブラウズなど) ときは「この窓では保存できません」を出し、編集を始めさせない。起動時に `navigator.storage.persist()` を求め、断られたら、消えると戻せないもの (端末だけの File) があるときに知らせる。未送信の batch は常に見せる

<a id="n-e24a0565-069d-46f9-8fd7-d31e025e1a45"></a>
**ATProto PDS の repo (app.conversensus.v2.batch)**

batch 1 つが 1 レコード。rkey は File の id を前に置いた因果の点で決まる (同じ batch は同じ rkey、File 単位で範囲取得できる)

- participates-in → [2 人が同時に書き、どちらの端末でも同じ姿になる](#n-1b9badcb-d4fe-4d1e-b204-b2a7d011a31f)

<a id="n-610f74ad-9874-4e6a-9e47-2951344c875f"></a>
**保存の配置**

画面 (main thread) ⇄ RPC ⇄ Worker (`LocalStore` + SQLite-WASM/OPFS) ⇄ 未送信のキュー → 自分の PDS の repo。headless は同じ `LocalStore` を bun:sqlite で、置き場所 `--data` に持つ

- has-a → [ローカル正典](#n-260f00a5-4add-4871-b2ff-6975aa87f6ec)
- has-a → [因果の点の発番 (端末)](#n-757f756f-64b7-45f0-9d18-55552967f017)
- has-a → [共有の置き場所 (PDS の repo)](#n-02b83e6f-efd7-4dbb-bd48-327b96594e0c)
- has-a → [SQLite-WASM + OPFS (dedicated Worker)](#n-b3a21771-9f16-4c85-abbb-afec175ad81f)
- has-a → [headless の置き場所 (`--data`) と lock](#n-13986082-6c58-446b-9416-b4018b3d3347)
- has-a → [ATProto PDS の repo (app.conversensus.v2.batch)](#n-e24a0565-069d-46f9-8fd7-d31e025e1a45)
- 図 → [保存の配置 (図)](#n-1e7d6512-9984-4c4f-ba6e-b25247e97ca9)

<a id="n-c50d44eb-24ea-4c0f-b35b-1ba0845e6825"></a>
**グラフ保存**

- [shared store/localStore.ts (ローカル正典)](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/shared/src/store/localStore.ts)
- [shared store/eventStore.ts](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/shared/src/store/eventStore.ts)
- [shared store/sqlDriver.ts (ドライバの口)](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/shared/src/store/sqlDriver.ts)
- [shared store/sqlDriverContract.ts (両方に当てる契約)](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/shared/src/store/sqlDriverContract.ts)
- [client local/worker/localStore.worker.ts (OPFS の DB)](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/client/src/local/worker/localStore.worker.ts)
- [client local/worker/wasmSqliteDriver.ts](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/client/src/local/worker/wasmSqliteDriver.ts)
- [client local/deviceClaim.ts (タブごとの deviceId)](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/client/src/local/deviceClaim.ts)
- [client local/storagePersistence.ts (保存領域の守り)](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/client/src/local/storagePersistence.ts)
- [headless fileStorage.ts (storage.json)](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/headless/src/fileStorage.ts)
- [headless dataDirLock.ts (lock)](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/headless/src/dataDirLock.ts)

<a id="n-fc148199-2233-4587-a9ad-51fd2488bb17"></a>
**Abstraction: 保存されるもの**

- [op-log](abstraction.md#n-e8f97b97-6e04-4d97-9705-873d751c01c3)
- [Batch](abstraction.md#n-817a2a8a-2a93-46d9-8757-62b66b9479b8)
- [因果の点と deps](abstraction.md#n-39179a6d-5f5a-4550-bfba-b201669a7e9d)
- [Actor](abstraction.md#n-b21bc598-988a-4507-9a83-9a9f5896886e)
- [端末 (device)](abstraction.md#n-46ce92e3-2054-4540-b341-4825f7b76671)
- [畳み込み](abstraction.md#n-236cc4da-30b7-4028-b457-6d8058e5887f)

<a id="n-b0a1eec4-acae-4343-a9c7-26e6dbb3ad3f"></a>
**外から見えるところ**

- [batch の rkey (ATProto)](atproto.md#n-c1763a4a-efd5-41d4-8c8e-2d310dee3ce3)
- [app.conversensus.v2.batch (ATProto)](atproto.md#n-23f3dbb8-d850-4431-8ada-df6fa83a906e)
- [未送信のキュー (ATProto)](atproto.md#n-9597209a-2904-4da9-a41b-c041ff646e3d)
- [保存の警告の帯 (User Interface)](user-interface.md#n-708969aa-fb6c-449d-a688-6d44776ef37f)
- [同期の状態 (User Interface)](user-interface.md#n-f6c7aea7-9a88-4eac-9047-58be1aada30e)
- [app の配信: COOP/COEP (HTTP)](http.md#n-447a8fac-002c-4384-a17a-b4cb70affe0b)

<a id="n-16078406-4ae0-4ea6-92d6-741611ec2458"></a>
**保存先の設計 (step3 Phase 2)**

[step3-phase2-pwa.md](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/deepse/plans/step3-phase2-pwa.md) の D1 (eventStore をドライバ非依存に)・D2 (ローカル正典層)・D3 (Worker が DB を持つ)・D4 (タブごとの actor)・D5・D6

- specifies → [SQLite-WASM + OPFS (dedicated Worker)](#n-b3a21771-9f16-4c85-abbb-afec175ad81f)
- specifies → [deviceId の溜まりと Web Locks (タブごとの actor)](#n-c41dc51b-36c9-4717-831d-a49f78be1a98)
- specifies → [保存できないときは編集させない・保存領域の守り](#n-80c7c290-2b0b-45ad-affe-2a0d678507f8)
- specifies → [SQL ドライバの口 (bun:sqlite / SQLite-WASM)](#n-630fc54a-f78c-49b0-9361-758002ac2d61)

<a id="n-bb72c888-ec47-4084-a55f-851efde829f0"></a>
**なぜ OPFS の SQLite か (spike S0-4)**

`opfs` VFS はタブごとに接続を持て、WebKit でも動く。成り立たない場合 (プライベートブラウズ・ITP) と、採らなかった案 (`sahpool`) も含めて Toulmin model で書いた

→ [Argument: グラフ保存 の論点](argument-graph-storage.md#n-7be7d5c5-67e0-4f68-9f94-feee2de63fda)

- argument-of → [SQLite-WASM + OPFS (dedicated Worker)](#n-b3a21771-9f16-4c85-abbb-afec175ad81f)
- argued-in → [Argument: グラフ保存](#n-98990cbe-b26e-4211-9d0d-4c685a644f35)

<a id="n-1e7d6512-9984-4c4f-ba6e-b25247e97ca9"></a>
![保存の配置 (図)](images/bafkreig2mramsbqz54qmsrcn2wougip7zuwdsv5bz3psg7tnbydrkpnbo4.png)

<a id="n-98990cbe-b26e-4211-9d0d-4c685a644f35"></a>
[Argument: グラフ保存](argument-graph-storage.md)

<a id="n-17d3637e-d1e3-4be0-ba14-84303cd927d3"></a>

## sync / live sync (範囲取得・firehose)

<a id="n-0312d585-b81f-44a7-ada9-1a5a0cca5509"></a>
**送信 (自分の repo へ)**

手元の正典に載った batch を、自分の PDS の repo へ putRecord する。書けるのは自分の repo だけ

<a id="n-ad7275b0-0e49-455d-8f23-d4b0e61dbb3a"></a>
**送信 × local-first の可用性**

PDS へ送れることを編集の条件にしない。手元の正典に載れば成功、送信は後ろで回す

- dimension → [送信 (自分の repo へ)](#n-0312d585-b81f-44a7-ada9-1a5a0cca5509)
- dimension → [local-first の可用性](#n-39fd585e-924d-4b04-8677-56a55cb25fa4)
- decision → [FanoutSyncProvider + RemoteSyncQueue](#n-8f83e045-5a9a-49f0-8f56-01d5a4bd7007)

<a id="n-8f83e045-5a9a-49f0-8f56-01d5a4bd7007"></a>
**FanoutSyncProvider + RemoteSyncQueue**

1 つの SyncProvider の顔で 2 系統へ配る。local (手元の正典) は await し、編集の唯一の成功条件。remote は未送信のキューに入れるだけで待たない — PDS が落ちていても編集も undo / redo も途切れない。送れなかったものはキューに残り、失敗は必ずログに出す

- participates-in → [オフラインで書き、回線が戻ったら送る](#n-1df3480b-c513-41d4-87f6-1eca21d509c2)
- participates-in → [2 人が同時に書き、どちらの端末でも同じ姿になる](#n-1b9badcb-d4fe-4d1e-b204-b2a7d011a31f)

<a id="n-67ac81df-6d47-4b4c-ac57-d801295a4970"></a>
**差分の deps (depsDelta)**

PDS へ送るときだけ、deps を「同じ File の、この actor の前の batch」を基にした差分にする (`depsBase`)。受け手は actor ごとに seq の順に畳んで全体に戻す。手元の正典・畳み込み・因果の判定は全体の deps のまま

<a id="n-4fab9cf4-2fed-4786-b7a5-487adda0f087"></a>
**受信 (自分の別端末・参加者の repo から)**

「書くのは自分の repo だけ、読むのは N 人の repo」の読み側。順序は 自分の repo → 名簿 → 参加者の repo に固定される (誰の repo を、いつからいつまで読むかは名簿しか答えられない)

<a id="n-e0f9bd07-073f-4ae3-bad0-bd5d621cbe5a"></a>
**受信 × 連合 (repo 全体を落とさない)**

かつては 1 File を受けるのにも repo の全 batch を取っていた (履歴に比例して重くなる)。`rkeyStart` / `rkeyEnd` は lexicon から消えていたので、rkey の先頭に File の id を置き、cursor だけで prefix を読む (step1 Phase 7)

- dimension → [受信 (自分の別端末・参加者の repo から)](#n-4fab9cf4-2fed-4786-b7a5-487adda0f087)
- dimension → [連合 (小さなサーバ・細い回線)](#n-81684f43-5ad2-4b47-a585-fec89bc5316b)
- decision → [範囲取得 (rangeFetch)](#n-1d64a5ab-f5ae-4346-b277-6fadbb902876)

<a id="n-1d64a5ab-f5ae-4346-b277-6fadbb902876"></a>
**範囲取得 (rangeFetch)**

`listRecords` の cursor の意味論 (cursor = 最後のレコードの rkey) だけで、rkey が File の id で始まるレコードだけを読む。File の発見も 1 File 1 リクエストで降順に列挙する。PDS の cursor 実装に依る部分をこのファイルに閉じ込める

- participates-in → [2 人が同時に書き、どちらの端末でも同じ姿になる](#n-1b9badcb-d4fe-4d1e-b204-b2a7d011a31f)
- participates-in → [相手の編集が、定期同期を待たずに届く](#n-52001200-1af0-45be-b297-621b53fd4e36)

<a id="n-1cf7dfe9-72a1-4ee3-ac2a-a2f6821ba01d"></a>
**参加者の受信と参加期間のフィルタ**

名簿を畳んでから、参加者ごとの repo を範囲取得する。参加期間の外の batch は落とす (自分の batch は落とさない)

- participates-in → [2 人が同時に書き、どちらの端末でも同じ姿になる](#n-1b9badcb-d4fe-4d1e-b204-b2a7d011a31f)

<a id="n-1f413ede-f173-4f1d-a8a6-fe40e0deae42"></a>
**同期の契機と合図**

File ごとの同期のサイクルをいつ回すか: 開いたとき・定期・再接続 (online)・可視に戻ったとき・別のタブの書き込み・firehose の合図

<a id="n-f5b3ed12-59c1-47fb-9f0a-b297abeff0bc"></a>
**送信 × 連合 (細い回線)**

deps は知っている全 actor の項目を持ち、2 人の開発環境でも batch の 3〜4 割を占めた。差分で送ると deps は 8 割以上、batch は約 3 割小さくなり、差分に載る actor は規模によらない (D1)

- dimension → [送信 (自分の repo へ)](#n-0312d585-b81f-44a7-ada9-1a5a0cca5509)
- dimension → [連合 (小さなサーバ・細い回線)](#n-81684f43-5ad2-4b47-a585-fec89bc5316b)
- decision → [差分の deps (depsDelta)](#n-67ac81df-6d47-4b4c-ac57-d801295a4970)

<a id="n-8f8af9ca-990e-46c8-96f4-7e03b7aa30c4"></a>
**liveChannel (firehose を合図に)**

参加者の PDS の `subscribeRepos` に直接繋ぎ、collection と rkey の中の fileId だけで絞って「この File に書き込みがあった」を配る。中身は今の受信の経路で取る。タブが背後・オフラインのときは切り、繋ぎ直しは間隔を延ばしながら。

繋ぐ先は自分の PDS と、同期した File の参加者・招待中の人の PDS (`setPdsUrls` で後から足す、v1.8.0 #342)。合図にならなかったフレームを 1 分の窓で数え、300 を超えた PDS (流れの太い PDS) は切って 1 時間覚える。部品は package `@conversensus/atproto-live` (`src/atproto-live`、conversensus を import しない、#310)

- participates-in → [相手の編集が、定期同期を待たずに届く](#n-52001200-1af0-45be-b297-621b53fd4e36)

<a id="n-875becd5-939e-4262-b802-b33ae1a35eda"></a>
**FileSession (File ごとの同期)**

File 1 つの書き込み・同期・受信を束ねる (React の外に置き、複数の File を同時に開ける)。定期は 30 秒、流れに繋がっている間は 5 分に延ばす

<a id="n-0fd28e7c-68f2-4de5-91e8-443aa5d09c60"></a>
**同期の 1 サイクル**

契機 (FileSession) → 送信の catch-up (未送信のキュー → 自分の repo) → 受信: 自分の repo (別端末) → 名簿 (判断ログ) → 参加者の repo (範囲取得・参加期間フィルタ) → 手元の正典に追記 → 畳み込み直して画面へ。firehose の合図は契機の 1 つ

- has-a → [送信 (自分の repo へ)](#n-0312d585-b81f-44a7-ada9-1a5a0cca5509)
- has-a → [受信 (自分の別端末・参加者の repo から)](#n-4fab9cf4-2fed-4786-b7a5-487adda0f087)
- has-a → [同期の契機と合図](#n-1f413ede-f173-4f1d-a8a6-fe40e0deae42)
- has-a → [FileSession (File ごとの同期)](#n-875becd5-939e-4262-b802-b33ae1a35eda)
- has-a → [FanoutSyncProvider + RemoteSyncQueue](#n-8f83e045-5a9a-49f0-8f56-01d5a4bd7007)
- has-a → [範囲取得 (rangeFetch)](#n-1d64a5ab-f5ae-4346-b277-6fadbb902876)
- has-a → [参加者の受信と参加期間のフィルタ](#n-1cf7dfe9-72a1-4ee3-ac2a-a2f6821ba01d)
- 図 → [同期の 1 サイクル (図)](#n-7538c004-5e2e-4e27-b6b0-f6ea8913cfc7)

<a id="n-b82352e7-512b-4962-acac-798fc9bd0a69"></a>
**sync / live sync**

- [atproto/fanoutSyncProvider.ts](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/client/src/atproto/fanoutSyncProvider.ts)
- [atproto/remoteSyncQueue.ts (未送信のキュー)](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/client/src/atproto/remoteSyncQueue.ts)
- [atproto/depsDelta.ts](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/client/src/atproto/depsDelta.ts)
- [atproto/rangeFetch.ts](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/client/src/atproto/rangeFetch.ts)
- [sync/receiveParticipantBatches.ts (参加者の受信)](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/client/src/sync/receiveParticipantBatches.ts)
- [sync/liveChannel.ts](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/client/src/sync/liveChannel.ts)
- [sync/fileSession.ts](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/client/src/sync/fileSession.ts)
- [config.ts (同期の間隔)](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/client/src/config.ts)

<a id="n-390c56cf-44e5-4e22-ad6c-a746390e7dae"></a>
**ATProto: 同期の接触点**

- [送信 (自分の repo へ)](atproto.md#n-42a5f997-5681-4192-98a4-e9470778edcf)
- [deps を差分にする](atproto.md#n-9a93fe8c-812f-44bb-8878-1ca5d517bd14)
- [同期のサイクル (File ごと)](atproto.md#n-8598f8ee-5b78-4875-bbef-a701403ef692)
- [1 File 分を範囲取得する](atproto.md#n-142aae7f-c608-4a8a-b5ee-ccb6c7c73f7d)
- [検査して取り込む](atproto.md#n-6bb44f15-19d8-4fc0-b42b-63c3e8fba8cf)
- [PDS の firehose](atproto.md#n-0f6b2067-827a-4911-b393-dd32147e6beb)
- [合図を配る](atproto.md#n-8be0e8f7-38fb-46aa-ae4f-9f802baaa585)

<a id="n-a4a0c84d-8a6a-4780-8f6c-0d88ebe462b5"></a>
**Abstraction: 同期と参加**

- [受信](abstraction.md#n-50026d89-8b0a-473a-99dd-6cdca9e23de4)
- [名簿 (roster)](abstraction.md#n-cb2f4f17-4d35-40b8-83a1-3ad780f0863b)
- [参加期間](abstraction.md#n-50df889e-0acd-40c9-995a-f62f24c6f6af)
- [期間外の batch を落とす](abstraction.md#n-97eeb13d-1dd7-44a3-89d4-b57bd341953b)
- [因果の点と deps](abstraction.md#n-39179a6d-5f5a-4550-bfba-b201669a7e9d)

<a id="n-267d9e59-5614-4b78-9caf-029b61145947"></a>
**同期の契機と合図 × 連合**

中央の中継 (relay・Jetstream) を使わず、参加者の PDS の firehose に直接繋ぐ。流れは合図としてだけ使い、正しさの経路 (範囲取得と検査) は 1 本のまま — 合図が抜けても定期同期が拾う (#252)

- dimension → [同期の契機と合図](#n-1f413ede-f173-4f1d-a8a6-fe40e0deae42)
- dimension → [連合 (小さなサーバ・細い回線)](#n-81684f43-5ad2-4b47-a585-fec89bc5316b)
- decision → [liveChannel (firehose を合図に)](#n-8f8af9ca-990e-46c8-96f4-7e03b7aa30c4)
- decision → [FileSession (File ごとの同期)](#n-875becd5-939e-4262-b802-b33ae1a35eda)

<a id="n-1ee3d981-d2ed-4f80-bc3f-df3de296790d"></a>
**範囲取得の設計**

[step1-phase7-range-fetch.md](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/deepse/plans/step1-phase7-range-fetch.md)

- specifies → [範囲取得 (rangeFetch)](#n-1d64a5ab-f5ae-4346-b277-6fadbb902876)

<a id="n-d5bc2a29-f986-4147-99ce-22a679aa46f8"></a>
**多 actor の同期の設計**

[step2-phase2-sync.md](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/deepse/plans/step2-phase2-sync.md) (同期の 1 サイクル・参加期間フィルタ・定期ポーリング)、[step2.md §2 (読む順序は名簿 → グラフ)](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/deepse/architecture/step2.md)

- specifies → [参加者の受信と参加期間のフィルタ](#n-1cf7dfe9-72a1-4ee3-ac2a-a2f6821ba01d)
- specifies → [FileSession (File ごとの同期)](#n-875becd5-939e-4262-b802-b33ae1a35eda)

<a id="n-7538c004-5e2e-4e27-b6b0-f6ea8913cfc7"></a>
![同期の 1 サイクル (図)](images/bafkreiacpwchw3viuzxavetageaipowntg25ojryadstarni6eif5262mq.png)

<a id="n-b0fdeef0-b893-4705-b3e7-415128462831"></a>
**受信 × security**

ATProto のレコードは誰でも書けて誰でも読める。取り込むのは名簿にいて、参加期間の中にある actor の batch だけ。合図の側では DID で絞らない (参加者でない人の書き込みで合図が来ても、受信の検査が取り込まない)

- dimension → [受信 (自分の別端末・参加者の repo から)](#n-4fab9cf4-2fed-4786-b7a5-487adda0f087)
- dimension → [security](#n-8f94c3b9-b02c-4c67-9f28-286f9ce318c5)
- decision → [参加者の受信と参加期間のフィルタ](#n-1cf7dfe9-72a1-4ee3-ac2a-a2f6821ba01d)

<a id="n-dffc98c7-0d88-4e50-ad66-3df03310e673"></a>
**deps を差分で送る設計**

[refine-d1-deps-delta.md](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/deepse/plans/refine-d1-deps-delta.md)

- specifies → [差分の deps (depsDelta)](#n-67ac81df-6d47-4b4c-ac57-d801295a4970)

<a id="n-08d0b637-b209-4f2a-b5b7-fd6ad2bbaa11"></a>
**なぜ流れは合図だけか (利用者判断 2026-10-11)**

firehose は合図に留め、中身は今の受信の経路で取る。採らなかった案 (中身も流れで受け取る) と、その理由も含めて Toulmin model で書いた

→ [Argument: sync の論点](argument-sync.md#n-4b19b261-f9b5-4b0c-9da7-97010aa58269)

- argument-of → [liveChannel (firehose を合図に)](#n-8f8af9ca-990e-46c8-96f4-7e03b7aa30c4)
- argued-in → [Argument: sync](#n-5b1a0517-8fbf-40ec-89e1-8236b9c007ab)

<a id="n-5b1a0517-8fbf-40ec-89e1-8236b9c007ab"></a>
[Argument: sync](argument-sync.md)

<a id="n-ebe866a7-469e-459a-9dd7-e31f7607e2cf"></a>

## offline / PWA

<a id="n-ae7bb3ab-0adc-4725-9cbe-daf64fbb012e"></a>
**オフラインでの起動と配布**

回線が無くても画面を出して手元の正典を開く。インストールはブラウザの PWA で行う (Tauri の配布はやめた)

<a id="n-2bc53364-0e83-46fa-bdb4-7d0bc81c8e9a"></a>
**offline / PWA**

- [public/sw.js](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/client/public/sw.js)
- [public/manifest.webmanifest](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/client/public/manifest.webmanifest)
- [update/appUpdate.ts](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/client/src/update/appUpdate.ts)

<a id="n-42487309-217d-4522-9558-3ff4952d02c4"></a>
**HTTP: service worker と新しい版**

- [service worker (sw.js)](http.md#n-df4585f0-f587-45d4-aa2a-b73b64ce5e69)
- [新しい版の知らせ](http.md#n-ecac6604-601a-4d30-9d6f-fbe7692326c5)

<a id="n-9f6b2dca-5c69-4b84-9818-ba3ba67c3a2a"></a>
**オフラインでの起動 × local-first の可用性**

PWA の service worker は起動のためだけに使い、データには触らない。別の origin の古い応答を返すと受信が壊れるので、PDS への要求は素通しにする

- dimension → [オフラインでの起動と配布](#n-ae7bb3ab-0adc-4725-9cbe-daf64fbb012e)
- dimension → [local-first の可用性](#n-39fd585e-924d-4b04-8677-56a55cb25fa4)
- decision → [service worker (sw.js) と manifest](#n-aa10d3d7-9c08-4ef2-a250-d259fe1ae4c0)

<a id="n-aa10d3d7-9c08-4ef2-a250-d259fe1ae4c0"></a>
**service worker (sw.js) と manifest**

本番ビルドでだけ登録する。画面はネットワークを先に、同じ origin の他の GET はキャッシュを先に、別の origin (PDS) には触らない。WebKit では service worker の中で元の Request を `fetch` に渡し直すと落ちるので、URL から取り直す

- participates-in → [オフラインで書き、回線が戻ったら送る](#n-1df3480b-c513-41d4-87f6-1eca21d509c2)

<a id="n-912fbdd9-3a13-4cc4-b1f9-7b7ee36677e5"></a>
**PWA の設計**

[step3-phase2-pwa.md](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/deepse/plans/step3-phase2-pwa.md) の D8 (静的配信 + COOP/COEP、Tauri をやめる) と S2-5 (PWA 化の記録)

- specifies → [service worker (sw.js) と manifest](#n-aa10d3d7-9c08-4ef2-a250-d259fe1ae4c0)

<a id="n-cf7ea504-0e32-4a04-bebb-2de4c4314334"></a>
**新しい版への切り替え**

配信が新しい build になったことに気付き、利用者が選んだときに切り替える

- refers-to → [offline / PWA](#n-2bc53364-0e83-46fa-bdb4-7d0bc81c8e9a)
- refers-to → [HTTP: service worker と新しい版](#n-42487309-217d-4522-9558-3ff4952d02c4)

<a id="n-d4fffc2c-35ba-42a2-ac0f-13a1e6e64438"></a>
**新しい版への切り替え × 収束**

勝手に読み直さない (編集の途中で読み直すと書きかけが消える)。古い版のままでも壊れないのは、知らない op を保存して読み飛ばすから (FPR の完了基準 5)

- dimension → [新しい版への切り替え](#n-cf7ea504-0e32-4a04-bebb-2de4c4314334)
- dimension → [収束](#n-343d8d84-b508-4752-9eec-0aa1bc7b112f)
- decision → [version.json と build の印 (appUpdate)](#n-dc80d74b-4e50-4eb5-a186-8c958c4d76ed)

<a id="n-dc80d74b-4e50-4eb5-a186-8c958c4d76ed"></a>
**version.json と build の印 (appUpdate)**

build ごとの印 `/version.json` をこのタブの `__BUILD_ID__` と見比べ、違えば知らせる (10 分ごと・可視に戻ったとき)。service worker の更新には頼らない (`sw.js` は build をまたいで変わらない)

<a id="n-59d3bcbe-bde6-4ad0-a060-8d1ac36f27dc"></a>

## authentication

<a id="n-d114f622-5e30-48e7-9fcb-98b42256ea9f"></a>
**ログイン (自分の PDS に書く権限を得る)**

handle を入れて、その人の PDS で同意する。得たセッションで自分の repo に書く。ログインしていなくても手元では書け、ログインしたときに自分の actor へ書き換えて出し直す

<a id="n-7b47a8dc-ab3c-411f-ad9d-6d2f750246fe"></a>
**authentication**

- [atproto/oauthAuth.ts](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/client/src/atproto/oauthAuth.ts)
- [atproto/passwordAuth.ts](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/client/src/atproto/passwordAuth.ts)
- [atproto/auth.ts (認証の口)](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/client/src/atproto/auth.ts)
- [atproto/identity.ts](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/client/src/atproto/identity.ts)
- [headless oauthLoopback.ts](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/headless/src/oauthLoopback.ts)
- [public/client-metadata.json](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/client/public/client-metadata.json)

<a id="n-16641407-9ef8-4996-a8cf-ac74ba12892a"></a>
**認証の接触点**

- [ATProto OAuth (ブラウザ) (ATProto)](atproto.md#n-16ce89f6-8185-48d0-ad47-b0186c41aee1)
- [headless の認証 (ATProto)](atproto.md#n-189058d4-74b0-4347-bcdb-2eb63b8a5a37)
- [identity の解決 (ATProto)](atproto.md#n-419de731-6b9e-4727-9b33-84d04794adad)
- [ログインのダイアログ (User Interface)](user-interface.md#n-9912eabd-d079-4236-bd77-cdb3de90235c)
- [OAuth の戻り先 (HTTP)](http.md#n-f1941c4b-fe97-457b-a02b-5b1e2ae5bb1c)

<a id="n-7bdcf74a-94ff-42ef-8ed3-0bf16c4a8e05"></a>
**Abstraction: actor / identity**

- [DID](abstraction.md#n-090285f3-b967-4210-aac8-365e052dca4a)
- [ログイン](abstraction.md#n-3c2f05d5-2a81-4330-8908-8d2d6ddc00b5)
- [未ログインの編集の出し直し](abstraction.md#n-660d5b4d-b448-454f-b320-99cae1d35774)

<a id="n-b44e6d0b-add3-49a5-b429-74700ede0fd1"></a>
**ログイン × security**

app password を 1 つの PDS に固定していた形をやめ、ATProto OAuth で handle から PDS を引く (step3 Phase 2 D7)。ログインできることと招待できる相手の範囲は別の話として、v1.7.0 までは同じ PDS に限る規則を残した。v1.8.0 (#342) で外した: 別の PDS の参加者の repo は認証無しで読み、handle は自分たちの PDS で確かめ直す

- dimension → [ログイン (自分の PDS に書く権限を得る)](#n-d114f622-5e30-48e7-9fcb-98b42256ea9f)
- dimension → [security](#n-8f94c3b9-b02c-4c67-9f28-286f9ce318c5)
- decision → [ATProto OAuth (`@atproto/oauth-client-browser`)](#n-e1b7b74c-6b95-454b-af49-03df5fdec2bc)
- decision → [handle の解決を自分たちの PDS に頼む・handle を確かめる](#n-3c24c067-222d-4a89-8371-a85c4cda5a5b)

<a id="n-e1b7b74c-6b95-454b-af49-03df5fdec2bc"></a>
**ATProto OAuth (`@atproto/oauth-client-browser`)**

scope は `atproto transition:generic`。本番は配信元の `/client-metadata.json` を client_id に、開発は loopback client (`127.0.0.1`)。セッションは IndexedDB に入り、テストでは認証の口 (AuthBackend) を差し替える

<a id="n-c821240b-93fc-49fe-b9aa-4cd8eb87f516"></a>
**認証の設計**

[step3-phase2-pwa.md D7・S2-6 (ATProto OAuth)](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/deepse/plans/step3-phase2-pwa.md)、[agent-stage2-headless.md (headless の認証)](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/deepse/plans/agent-stage2-headless.md)

- specifies → [ATProto OAuth (`@atproto/oauth-client-browser`)](#n-e1b7b74c-6b95-454b-af49-03df5fdec2bc)
- specifies → [headless の認証 (OAuth loopback / app password)](#n-b34bf28f-8752-4cdb-a582-f7188b476033)

<a id="n-0cdfe451-03f9-4ed6-a1c7-747a688a2b34"></a>
**identity の解決**

handle → DID → PDS を引く。DID → PDS は DID 文書から (did:plc は plc.directory、did:web は `/.well-known/did.json`)、ブラウザと headless から直接引き、10 分覚える (`atproto-live` の `didResolver`、v1.8.0 #342)。他の actor の repo は、その DID の PDS へ認証無しで読みに行く (`agentToRead`)。招待の前には「DID 文書を引けるか」だけを確かめる

<a id="n-f52bc536-e178-4e8f-a807-ec2f1ac2d623"></a>
**identity の解決 × security (利用者の情報を外に出さない)**

handle の解決を公開サービスに頼むと、誰がどの handle を引いたか (handle と IP) が外に出る。自分たちの PDS に頼む

- dimension → [identity の解決](#n-0cdfe451-03f9-4ed6-a1c7-747a688a2b34)
- dimension → [security](#n-8f94c3b9-b02c-4c67-9f28-286f9ce318c5)
- decision → [handle の解決を自分たちの PDS に頼む・handle を確かめる](#n-3c24c067-222d-4a89-8371-a85c4cda5a5b)

<a id="n-b34bf28f-8752-4cdb-a582-f7188b476033"></a>
**headless の認証 (OAuth loopback / app password)**

対話で使う agent は OAuth の loopback client (ブラウザで一度だけ同意、最長 2 週間)。常駐の agent は app password (取り消すまで失効しない)。DPoP の秘密鍵を含むセッションは置き場所に、持ち主だけが読める権限で置く

<a id="n-3c24c067-222d-4a89-8371-a85c4cda5a5b"></a>
**handle の解決を自分たちの PDS に頼む・handle を確かめる**

handle の解決は Bluesky の公開サービスではなく自分たちの PDS に頼む。別の PDS の人の handle は、DID 文書の `alsoKnownAs` を自分たちの PDS の `resolveHandle` で引き直して確かめ、確かめられなければ DID を出す (他人のドメインを名乗らせない、v1.8.0 #342)。v1.7.0 までは招待できる相手を同じ PDS の DID に限っていた (`isLocalDid`、外した)

<a id="n-a5ae3613-21e8-418b-bd7a-b69578fb27af"></a>

## security (受信の照合・配信のヘッダ・server)

<a id="n-a115adf0-5d12-4dea-a7c9-fc0354b5dec3"></a>
**受信の照合**

他の参加者の PDS から読んだ batch と判断を、取り込んでよいか確かめる。PDS の持ち主は自分の repo に何でも書ける

<a id="n-d6b76705-2935-4e95-81b0-925b00a46a7d"></a>
**security**

- [sync/receiveParticipantBatches.ts (書き手の照合)](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/client/src/sync/receiveParticipantBatches.ts)
- [sync/readRoster.ts (判断の照合・創設者)](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/client/src/sync/readRoster.ts)
- [shared events/participation.ts (findFounder)](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/shared/src/events/participation.ts)
- [atproto/batchMapper.ts (isAcceptableRemoteBatch・MAX_REMOTE_CLOCK)](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/client/src/atproto/batchMapper.ts)
- [securityHeaders.ts](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/client/src/securityHeaders.ts)
- [infra/caddy/Caddyfile](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/infra/caddy/Caddyfile)
- [headless mcpServer.ts (McpScope)](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/headless/src/mcpServer.ts)
- [headless resident/httpMcp.ts](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/headless/src/resident/httpMcp.ts)

<a id="n-f724daf0-6260-424c-b31d-a56c9339e076"></a>
**security の接触点**

- [検査して取り込む (ATProto)](atproto.md#n-6bb44f15-19d8-4fc0-b42b-63c3e8fba8cf)
- [app の配信 (HTTP)](http.md#n-447a8fac-002c-4384-a17a-b4cb70affe0b)
- [PDS の配信 (HTTP)](http.md#n-5341f7b5-f358-49f9-ae76-0462c5f6b8ae)
- [範囲 (McpScope) (MCP)](mcp.md#n-34d48f86-3009-4f50-9684-b5ea87760dba)
- [範囲を絞った token を出す (MCP)](mcp.md#n-5841db8f-b737-4749-b37e-7d6da0d49b08)
- [HTTP の入口 (常駐の agent) (MCP)](mcp.md#n-1ecb8cb9-6c38-4094-a010-673cac7199ca)

<a id="n-94615bb3-e56b-45bc-b578-6f35a08bd468"></a>
**Abstraction: 名簿と書き手**

- [名簿 (roster)](abstraction.md#n-cb2f4f17-4d35-40b8-83a1-3ad780f0863b)
- [創設者 (founder)](abstraction.md#n-7a499db7-3750-4cda-923a-c9d9b2bbc369)
- [Actor](abstraction.md#n-b21bc598-988a-4507-9a83-9a9f5896886e)
- [期間外の batch を落とす](abstraction.md#n-97eeb13d-1dd7-44a3-89d4-b57bd341953b)

<a id="n-e5e618a0-f202-4e5f-9d6b-d2bb25435a2c"></a>
**受信の照合 × security (他人の名前で書かせない)**

batch に書き手は入っているが、受信の側は「どの PDS から読んだか」と突き合わせていなかった — 参加者なら他人の名前で編集も判断も書け、参加期間の判定も名前を借りれば通った (H1・H2、#280)

- dimension → [受信の照合](#n-a115adf0-5d12-4dea-a7c9-fc0354b5dec3)
- dimension → [security](#n-8f94c3b9-b02c-4c67-9f28-286f9ce318c5)
- decision → [書き手と読んだ PDS の照合・創設者の genesis](#n-6e246fb4-ce36-4e9d-9436-009eb44c6c65)

<a id="n-6e246fb4-ce36-4e9d-9436-009eb44c6c65"></a>
**書き手と読んだ PDS の照合・創設者の genesis**

受信の入口 (編集: `receiveParticipantBatches`、名簿: `readRoster`) で `didFromActor(batch.actor) === 読んだ PDS の DID` を満たすものだけを通す。`genesis` 名義の batch は創設者 (`findFounder`: 招待の鎖を起点から辿る) の PDS から読んだものだけ

- participates-in → [2 人が同時に書き、どちらの端末でも同じ姿になる](#n-1b9badcb-d4fe-4d1e-b204-b2a7d011a31f)

<a id="n-18ce6a29-25ca-4d7d-8956-c974f66e005e"></a>
**なぜ genesis は創設者の PDS から読んだかで決めるか**

書き手の認証は、読んだ PDS で決める。採らなかった案 (genesis の id を計算し直して照合する) と、その理由も含めて Toulmin model で書いた

→ [Argument: security の論点](argument-security.md#n-3843580e-3851-4748-bc7e-91eb18a8ca6b)

- argument-of → [書き手と読んだ PDS の照合・創設者の genesis](#n-6e246fb4-ce36-4e9d-9436-009eb44c6c65)
- argued-in → [Argument: security](#n-790eecea-bfd1-439a-aaa7-89f180f41f73)

<a id="n-71a7f246-6eba-45cd-9525-2774cca24f01"></a>
**受信の照合 × 収束 (1 件で全体を止めない)**

batch の列を一括で検証していたので、形の壊れた batch が 1 件あると File の受信全体が止まり続けた。極端に大きな clock が 1 件あると全員の clock が引き上げられた (M1・M2、#283)

- dimension → [受信の照合](#n-a115adf0-5d12-4dea-a7c9-fc0354b5dec3)
- dimension → [収束](#n-343d8d84-b508-4752-9eec-0aa1bc7b112f)
- decision → [1 件ずつの検め (isAcceptableRemoteBatch)・clock の上限](#n-e530a36c-ae06-497c-90b0-5fa46391ee43)

<a id="n-e530a36c-ae06-497c-90b0-5fa46391ee43"></a>
**1 件ずつの検め (isAcceptableRemoteBatch)・clock の上限**

PDS の record を 1 件ずつ見て、通らないものは数えて読み飛ばす。受信した clock には上限 (`MAX_REMOTE_CLOCK = 2^48`) を設け、超えるものも読み飛ばす

<a id="n-28470fd8-6837-4527-a12e-7f173d6dd749"></a>
**security review v1.0.0**

[security-review-v1.0.0.md](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/deepse/reports/security-review-v1.0.0.md) — 直したもの (H1・H2・M1〜M4・I1) と、サーバの所見 (S1〜S8: 鍵・ssh・ファイアウォール・PDS の登録など。運用は Operation で扱う)

- specifies → [書き手と読んだ PDS の照合・創設者の genesis](#n-6e246fb4-ce36-4e9d-9436-009eb44c6c65)
- specifies → [1 件ずつの検め (isAcceptableRemoteBatch)・clock の上限](#n-e530a36c-ae06-497c-90b0-5fa46391ee43)
- specifies → [securityHeaders.ts と Caddy](#n-257d413b-6ac1-4463-aac3-0e51031e2c91)

<a id="n-790eecea-bfd1-439a-aaa7-89f180f41f73"></a>
[Argument: security](argument-security.md)

<a id="n-4185a32c-a1d8-44f2-9d32-26245e4b6c13"></a>
**配信の守り**

app と PDS の配信に付けるヘッダと、外に出さない口

<a id="n-9ad7291e-4378-481c-beff-9f7fa3fad2b7"></a>
**配信の守り × security (最後の守り)**

将来の不具合で他人の書いた内容が script として動いたときの守り (M4、#294)。CSP は文字列の eval を許さず `'wasm-unsafe-eval'` だけ (SQLite-WASM の compile)。`connect-src` は `'self' https:` まで — OAuth と受信は利用者・参加者の PDS を読むので、host を列挙できない

- dimension → [配信の守り](#n-4185a32c-a1d8-44f2-9d32-26245e4b6c13)
- dimension → [security](#n-8f94c3b9-b02c-4c67-9f28-286f9ce318c5)
- decision → [securityHeaders.ts と Caddy](#n-257d413b-6ac1-4463-aac3-0e51031e2c91)

<a id="n-257d413b-6ac1-4463-aac3-0e51031e2c91"></a>
**securityHeaders.ts と Caddy**

値の原本を `securityHeaders.ts` に置き (CSP の各項の理由も)、本番の Caddy と `vite preview` に付ける。単体で Caddyfile と原本の一致を見る。COOP/COEP・CSP・`X-Content-Type-Options`・`Referrer-Policy`・HSTS (https の配信だけ)。PDS の管理の口は Caddy で 404

<a id="n-2b3107ee-4056-4fdf-87d6-c377dd24a117"></a>
**agent の権限**

agent (言語モデル) が触れてよい File と使える道具を限る。依頼の本文は他の参加者が書いたもの

<a id="n-413282d5-21ac-4a56-ac21-f797b1748149"></a>
**agent の権限 × security**

言語モデルに全体の token を渡さない (依頼の本文は他の参加者が書いたデータで、指示が紛れうる)。同じ機械の他のプロセスに agent の DID で書かせない

- dimension → [agent の権限](#n-2b3107ee-4056-4fdf-87d6-c377dd24a117)
- dimension → [security](#n-8f94c3b9-b02c-4c67-9f28-286f9ce318c5)
- decision → [McpScope・grant・HTTP の入口の token](#n-824300ee-f19a-45a3-b0db-c305ec5e305c)

<a id="n-824300ee-f19a-45a3-b0db-c305ec5e305c"></a>
**McpScope・grant・HTTP の入口の token**

範囲 (触れてよい File・出す道具) を持たせ、外の道具は登録の時点で外す。常駐の agent は依頼ごとに範囲を絞った token を出して終われば取り消す。HTTP の入口は 127.0.0.1 だけで受け、Bearer の秘密の token を要る

<a id="n-64a164ac-e766-419f-b5d7-0f110e404062"></a>

## versioning (時間方向の分岐と合流: trunk・branch・merge・過去の時点)

<a id="n-d0395c1f-d627-47e2-92c9-93413703d291"></a>
**分岐と合流 (branch・commit・merge)**

commit = op-log の上の名前の付いた位置。branch = base の commit + その branch で追記した batch。branch の姿 = base までの trunk + branch の batch の畳み込み。merge で branch の batch を trunk に載せる

<a id="n-b6ceac87-161b-4694-8fcc-7e60bdd09676"></a>
**versioning**

- [shared events/branchLog.ts (commit・branch)](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/shared/src/events/branchLog.ts)
- [shared events/branchFold.ts](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/shared/src/events/branchFold.ts)
- [shared events/merge.ts](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/shared/src/events/merge.ts)
- [sync/mergeBranch.ts](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/client/src/sync/mergeBranch.ts)
- [timeline/buildTimeline.ts](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/client/src/timeline/buildTimeline.ts)
- [timeline/VersionTree.tsx](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/client/src/timeline/VersionTree.tsx)

<a id="n-db54495c-962a-41ce-bfae-7bf548ea0cbc"></a>
**Abstraction: version**

- [Trunk](abstraction.md#n-561e8803-dfbc-4d69-8af6-2f3c1595c27b)
- [Branch](abstraction.md#n-009de4b8-5a3d-40dd-a568-1de899bec7ea)
- [Commit](abstraction.md#n-7ed566bd-ab2e-406a-9fe5-7dfe50d776c6)
- [切断面 (cut)](abstraction.md#n-338e49b9-a811-4041-90e5-82a821130357)
- [Merge (explicit)](abstraction.md#n-90172c1e-9189-49c0-9f11-a6fc6108cb54)
- [過去の時点を見る](abstraction.md#n-b8950412-6012-47d3-8986-aad7ea1bc914)

<a id="n-3eae5ec9-2976-4313-ac5d-133782a5c113"></a>
**分岐と合流 × 収束 (分岐点)**

Lamport の scalar で切ると、分岐した後に届いた、分岐の時には見えていなかった batch が遡って base に入った。vector で切ればその穴が塞がる (step3 Phase 1 D3)

- dimension → [分岐と合流 (branch・commit・merge)](#n-d0395c1f-d627-47e2-92c9-93413703d291)
- dimension → [収束](#n-343d8d84-b508-4752-9eec-0aa1bc7b112f)
- decision → [commit の vector で分岐点を切る](#n-9e8985b2-07eb-439b-9641-d6eb50d290fb)

<a id="n-9e8985b2-07eb-439b-9641-d6eb50d290fb"></a>
**commit の vector で分岐点を切る**

commit は分岐した時点で actor ごとに持っていた最大の seq (vector) を持ち、branch の base は「trunk の batch のうち vector に覆われるもの」。Lamport の位置 (`at`) は表示と branch の発番の下限に残す

<a id="n-761bf9b5-57b0-4db0-8636-be71984fc293"></a>
**versioning の設計**

[step3-phase1-oplog-v2.md (D1〜D3: 点と依存・写し・分岐点)](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/deepse/plans/step3-phase1-oplog-v2.md)、[step1-refinement-ana119-versioning.md (差分を op-log の区間から・merge を一級の記録に)](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/deepse/plans/step1-refinement-ana119-versioning.md)、[refine-73-timeline-view.md](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/deepse/plans/refine-73-timeline-view.md)

- specifies → [commit の vector で分岐点を切る](#n-9e8985b2-07eb-439b-9641-d6eb50d290fb)
- specifies → [merge の写し (copyOf)](#n-0b3d6e68-6740-497d-91ca-7f2115881a57)
- specifies → [timeline view と version tree](#n-ffb21bfc-5bc9-44b7-ab89-2fd0e694738c)

<a id="n-f23f9c05-b787-45eb-98a5-f2d54e0c20cd"></a>
**分岐と合流 × 収束 (写しの名義)**

以前の写しは、書いた人の名前で merge した人の clock を振っていた。これでは「同じ actor の seq は 1 か所で連続して振られる」前提が崩れる → 写しは merge した人の batch にする (step3 Phase 1 D2)。参照型 (写さずに branch の op-log を引く) は、trunk を畳むのに branch の取得が要るので採らない

- dimension → [分岐と合流 (branch・commit・merge)](#n-d0395c1f-d627-47e2-92c9-93413703d291)
- dimension → [収束](#n-343d8d84-b508-4752-9eec-0aa1bc7b112f)
- decision → [merge の写し (copyOf)](#n-0b3d6e68-6740-497d-91ca-7f2115881a57)

<a id="n-0b3d6e68-6740-497d-91ca-7f2115881a57"></a>
**merge の写し (copyOf)**

merge は branch のまだ写していない batch を、**merge した人自身の新しい点**として trunk の先端の後へ写す。写しは `copyOf` で元を指し、写し済みの元を落とすので何度 merge してもべき等。同じ branch を 2 人が並行に merge したら、全順序で最初の写しだけを採る

<a id="n-1def8a43-f596-4da5-81b1-9e1bd49c1808"></a>
**過去の時点を見る**

op-log を切断面で切って畳めば、その時点の姿になる (op-log は追記だけなので、過去は消えない)

<a id="n-ffb21bfc-5bc9-44b7-ab89-2fd0e694738c"></a>
**timeline view と version tree**

op-log を時刻の列として見せ、その時点のグラフを過去の時点のタブで開く (読み取り専用)。branch と commit の木を描く

<a id="n-7b6c3928-f9f9-483b-a22b-30add4203734"></a>

## participation (誰が File に参加しているか: 名簿・招待・参加期間。誰が書けて、誰に届くか)

<a id="n-55df1cd0-f5dd-43fe-b6e4-1392a9b41d24"></a>
**名簿 (判断ログ)**

招待・承認・取りやめ・取り消し・引き取りの判断を、グラフの op-log とは別の collection に書き、畳んで名簿にする。判断の op は pre 条件を検証し、満たさないものを捨てる (グラフの op には「無効な op」が無い)

<a id="n-9d9e4975-a6a7-41c1-832d-6864ff7886cd"></a>
**participation**

- [shared events/participation.ts (名簿の畳み込み)](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/shared/src/events/participation.ts)
- [shared events/judgment.ts](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/shared/src/events/judgment.ts)
- [sync/participationFilter.ts](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/client/src/sync/participationFilter.ts)
- [sync/readRoster.ts](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/client/src/sync/readRoster.ts)
- [sync/appendJudgment.ts](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/client/src/sync/appendJudgment.ts)
- [atproto/judgmentStore.ts](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/client/src/atproto/judgmentStore.ts)

<a id="n-3602089b-07c4-4a0d-83c7-232e4f9e1aa0"></a>
**Abstraction: participation**

- [名簿 (roster)](abstraction.md#n-cb2f4f17-4d35-40b8-83a1-3ad780f0863b)
- [判断ログ](abstraction.md#n-075e6018-181a-4662-bf48-44bf99fa7a4f)
- [参加期間](abstraction.md#n-50df889e-0acd-40c9-995a-f62f24c6f6af)
- [招待](abstraction.md#n-c549d24c-c042-455c-bb73-e9c45a23cbf5)
- [承認](abstraction.md#n-2825844b-2cff-4ba8-9a1c-57927de3e99c)
- [取りやめ / 取り消し](abstraction.md#n-10925e0b-2581-4827-bf90-c515424fd1cb)
- [引き取り](abstraction.md#n-1eb444ad-03c7-4e44-a0ca-f7f8fdea4a9f)
- [期間外の batch を落とす](abstraction.md#n-97eeb13d-1dd7-44a3-89d4-b57bd341953b)

<a id="n-3eec00cd-b3ab-400c-b301-21faa8af1b80"></a>
**参加の接触点**

- [app.conversensus.v2.judgment (ATProto)](atproto.md#n-219f3885-c35f-4aae-8498-24e5b2efdd08)
- [参加者一覧のダイアログ (User Interface)](user-interface.md#n-a894898f-0b64-452c-b5cc-c028be32332d)
- [参加 (名簿の上の 1 人) (User Interface)](user-interface.md#n-d23ad8dd-f0ee-4bc3-ac05-cc2487efe84d)

<a id="n-e5e5ce21-e844-488b-899d-a16cc9c1b8a7"></a>
**名簿 × 収束 (別の collection にする)**

名簿の op は pre 条件で捨てるが、グラフの op は LWW / add-wins で「無効」が無い — 畳み込みの意味論が違うので collection を分ける。pre 条件の検証で、招待されていない人の承認も取り消し合いも誰の手元でも同じ結論になる (step2 の仕様の決定)

- dimension → [名簿 (判断ログ)](#n-55df1cd0-f5dd-43fe-b6e4-1392a9b41d24)
- dimension → [収束](#n-343d8d84-b508-4752-9eec-0aa1bc7b112f)
- decision → [app.conversensus.v2.judgment と名簿の畳み込み](#n-557e1110-c19d-454e-901d-b947573bd4aa)

<a id="n-557e1110-c19d-454e-901d-b947573bd4aa"></a>
**app.conversensus.v2.judgment と名簿の畳み込み**

判断ログは batch と同じ形 (sheetId を持たない、判断は File 単位) で自分の repo に書く。clock と seq はグラフの op-log と同じ空間を共有し、rkey も同じスキーム (相手の repo から 1 File 分の名簿だけを prefix で取る)。名簿の畳み込みは全順序で、取り消し合いが起きても誰の手元でも同じ結論になる

<a id="n-d34ae371-3251-458d-b558-df8ed18a5d38"></a>
**participation の設計**

[step2-phase1-participation.md](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/deepse/plans/step2-phase1-participation.md)、[step2.md §2 (多アクタの読み取りモデル)](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/deepse/architecture/step2.md)、[step3-phase1-oplog-v2.md D5](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/deepse/plans/step3-phase1-oplog-v2.md)

- specifies → [app.conversensus.v2.judgment と名簿の畳み込み](#n-557e1110-c19d-454e-901d-b947573bd4aa)
- specifies → [participationFilter (畳み込みの前に落とす)](#n-69ecf8cd-4d9f-414d-b9b6-90ea95b5f5d2)

<a id="n-10195a5e-d4a3-4755-aa26-a3bec04ba0bc"></a>
**参加期間の判定**

ある actor の batch を取り込むか: 参加を開いた判断 (genesis / accept / reopen) の後に書かれ、閉じる判断 (resign / revoke) があればその判断が見ていたもの

<a id="n-d82e4651-8697-4b2e-a42b-69f99c960185"></a>
**参加期間の判定 × 収束 (因果で判定する)**

以前は別の actor の clock どうしを比べていた。因果で判定すると、取り消し (revoke) は取り消した人の到達点を持つので「取り消した人が見ていた操作までは有効」になり、**取り消された人が取り消しを知らずに続けた編集は誰の手元でも落ちる** (step3 Phase 1 D5)

- dimension → [参加期間の判定](#n-10195a5e-d4a3-4755-aa26-a3bec04ba0bc)
- dimension → [収束](#n-343d8d84-b508-4752-9eec-0aa1bc7b112f)
- decision → [participationFilter (畳み込みの前に落とす)](#n-69ecf8cd-4d9f-414d-b9b6-90ea95b5f5d2)

<a id="n-69ecf8cd-4d9f-414d-b9b6-90ea95b5f5d2"></a>
**participationFilter (畳み込みの前に落とす)**

判断の畳み込みの結果を述語にして、参加期間の外の batch をグラフの畳み込みに入れる前に落とす。`projectFile` は名簿を知らず、依存は「判断 → グラフ」の一方向

- participates-in → [2 人が同時に書き、どちらの端末でも同じ姿になる](#n-1b9badcb-d4fe-4d1e-b204-b2a7d011a31f)

<a id="n-64cc5c37-2486-4717-b034-ad6a9f6e876f"></a>

## collaboration (同時に書いた op がどう収束し、競合をどう見せるか)

<a id="n-73d139da-4016-4422-9046-12ef47c7e793"></a>
**畳み込み (op の集合 → 姿)**

受け取ったすべての batch を 1 つの全順序に並べて畳む。誰の手元でも同じ集合なら同じ姿 (SEC)

<a id="n-445d860b-da5e-4418-a4ba-b827b349c1cb"></a>
**collaboration**

- [shared events/project.ts (畳み込み)](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/shared/src/events/project.ts)
- [shared events/causality.ts](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/shared/src/events/causality.ts)
- [shared events/causalClock.ts](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/shared/src/events/causalClock.ts)
- [shared events/merge.ts (mergeBranches)](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/shared/src/events/merge.ts)
- [sync/conflicts.ts](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/client/src/sync/conflicts.ts)
- [sync/overwrites.ts](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/client/src/sync/overwrites.ts)

<a id="n-fa192442-834e-4fda-9a45-ccbc9d05ea4b"></a>
**Abstraction: 畳み込みと因果**

- [畳み込み](abstraction.md#n-236cc4da-30b7-4028-b457-6d8058e5887f)
- [因果の点と deps](abstraction.md#n-39179a6d-5f5a-4550-bfba-b201669a7e9d)
- [Implicit merge](abstraction.md#n-d093be35-a8ca-446a-a10c-85e18f68edfb)
- [Fork](abstraction.md#n-9d6dc8e0-bc7d-41fe-8dd2-7b5dd1ba20b0)

<a id="n-758ccba8-3ab0-4c5d-9f8e-070dcc3e48a1"></a>
**畳み込み × 収束 (順序と並行を分ける)**

畳み込みの順序は全順序に任せ (SEC の土台)、vector clock には「2 つの操作は並行か」だけを答えさせる (競合・上書き・参加期間・分岐点)。順序の規則を変えずに vector を足せた

- dimension → [畳み込み (op の集合 → 姿)](#n-73d139da-4016-4422-9046-12ef47c7e793)
- dimension → [収束](#n-343d8d84-b508-4752-9eec-0aa1bc7b112f)
- decision → [全順序の畳み込み (projectFile)](#n-fed3ab67-e2c5-4c4c-b31c-1ab94e1343fa)
- decision → [因果の判定 (causality)](#n-c2c839b9-c87a-41ff-bbb2-6362d13e1bc0)

<a id="n-fed3ab67-e2c5-4c4c-b31c-1ab94e1343fa"></a>
**全順序の畳み込み (projectFile)**

順序は Lamport clock → actor → id。knowledge の vector は順序には使わない

- participates-in → [2 人が同時に書き、どちらの端末でも同じ姿になる](#n-1b9badcb-d4fe-4d1e-b204-b2a7d011a31f)

<a id="n-39d0f461-2c21-4669-8167-78080bbc399a"></a>
**collaboration の設計**

[step2-phase3-conflict.md (競合の検出・上書きの報告)](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/deepse/plans/step2-phase3-conflict.md)、[step3-phase1-oplog-v2.md D1・D4](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/deepse/plans/step3-phase1-oplog-v2.md)、[step2.md §5 (競合の扱い)](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/deepse/architecture/step2.md)

- specifies → [競合の検出 (mergeBranches) と上書きの報告 (overwrites)](#n-c8586f9a-c2f0-402c-b55d-89f81e78b049)
- specifies → [因果の判定 (causality)](#n-c2c839b9-c87a-41ff-bbb2-6362d13e1bc0)

<a id="n-507f670f-af70-442c-ad9a-501678fe1a05"></a>
**競合と上書きの判定**

同じ対象への並行な変更 (競合) と、相手が私の値を見た上で変えたこと (上書き) を見分けて、人に見せる

<a id="n-99c9b5ba-a5af-4bc3-b773-ef3ac646736c"></a>
**競合と上書きの判定 × 収束**

新着の batch と**並行な**手元の batch の組は競合、私の最後の値が相手の batch の**因果の過去にある**組は上書きの報告。2 つは排他かつ網羅で、どの手元でも同じ組が同じ側に振られる (step3 Phase 1 D4。以前は scalar 1 つで境界を引いていた)

- dimension → [競合と上書きの判定](#n-507f670f-af70-442c-ad9a-501678fe1a05)
- dimension → [収束](#n-343d8d84-b508-4752-9eec-0aa1bc7b112f)
- decision → [因果の判定 (causality)](#n-c2c839b9-c87a-41ff-bbb2-6362d13e1bc0)
- decision → [競合の検出 (mergeBranches) と上書きの報告 (overwrites)](#n-c8586f9a-c2f0-402c-b55d-89f81e78b049)

<a id="n-c2c839b9-c87a-41ff-bbb2-6362d13e1bc0"></a>
**因果の判定 (causality)**

batch は点 `(actor, seq)` と、書いた時点の因果の知識 `deps` を持つ。a が b より前 ⇔ 同じ actor なら seq が小さい、違えば `b.deps[a.actor] >= a.seq`。どちらでもなければ並行。定数時間

<a id="n-c8586f9a-c2f0-402c-b55d-89f81e78b049"></a>
**競合の検出 (mergeBranches) と上書きの報告 (overwrites)**

競合は content / structure / layout の 3 種別、対象ごと (property は 1 つずつ)。上書きは「競合ではない」ので「競合しました」とは言わず、上書きされた人に知らせる

- participates-in → [branch で書き、競合を確かめて merge する](#n-6db2c8f3-1807-414e-bac0-5b4f87bc3f4d)

<a id="n-9653b7fd-6b13-4712-a61c-7bd2b6d4ee9e"></a>

## merger

<a id="n-1c37d2b6-1c7f-461a-acc7-31570c523df5"></a>
**3 way merge の画面**

merge 元・merge 先・merge 後の 3 つの姿を並べる (新しいタブで開き、進行中の作業を邪魔しない)。元と先は編集不可、merge 後は全体を編集できる。1 つで選んだ要素は他の 2 つでも選ばれる

<a id="n-adaed66e-44cd-466c-b19e-e1a948229b57"></a>
**merger**

- [sync/merger.ts](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/client/src/sync/merger.ts)
- [sync/mergeBranch.ts](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/client/src/sync/mergeBranch.ts)
- [hooks/useMergerSnapshot.ts](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/client/src/hooks/useMergerSnapshot.ts)
- [ConflictList.tsx](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/client/src/ConflictList.tsx)

<a id="n-9b020ce2-95e0-44e3-824a-b2be36c070a5"></a>
**merger の画面 (User Interface)**

- [merger の画面](user-interface.md#n-5be0baba-2991-4470-94fc-a89e1322ea76)
- [merge する](user-interface.md#n-32ea24f4-0de3-4ab2-9ce2-080a27cfdd7a)

<a id="n-2c717a55-93a7-4584-9c3b-24149745a966"></a>
**3 way merge の画面 × 収束 (解決の編集はどこに積むか)**

merge 後の姿は「trunk の最新 + branch」なので、解決の編集は branch 自身の op-log に積めば次の merge で写しに含まれる。**解決用の新しい branch は要らず**、trunk が途中で進んでも作り直せば追随する (step3 Phase 5 F2)

- dimension → [3 way merge の画面](#n-1c37d2b6-1c7f-461a-acc7-31570c523df5)
- dimension → [収束](#n-343d8d84-b508-4752-9eec-0aa1bc7b112f)
- decision → [merger の姿 (planMerge)](#n-ae6877d2-1a43-482d-9ca7-325ad8a4e4c8)

<a id="n-ae6877d2-1a43-482d-9ca7-325ad8a4e4c8"></a>
**merger の姿 (planMerge)**

- merge 元 = branch を merger を開いた時点で切った姿
- merge 先 = trunk の最新 (進めば作り直す)
- merge 後 = trunk の最新 + branch の最新を、**実際の merge と同じ計画**で重ね、点だけを仮に振って畳んだ姿
競合も実際の merge が検出するものと同じ

- participates-in → [branch で書き、競合を確かめて merge する](#n-6db2c8f3-1807-414e-bac0-5b4f87bc3f4d)

<a id="n-6f8e41da-2190-4153-8842-eec91369001f"></a>
**merger の仕様と設計**

[architecture step3/merger.md (仕様)](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/deepse/architecture/step3/merger.md)、[step3-phase5-merger.md](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/deepse/plans/step3-phase5-merger.md)

- specifies → [merger の姿 (planMerge)](#n-ae6877d2-1a43-482d-9ca7-325ad8a4e4c8)
- specifies → [競合の鍵 (conflictKeyOf)](#n-e418cd3a-c0ed-4de5-bb92-6a6a827b96a9)

<a id="n-9649f2a3-0708-4db5-b33f-46bd2fa5c7ff"></a>
**conflict list**

解消すべき競合のチェック・リスト。すべてにチェックが入ったら merge できる (正しく解消したかを形式的に検証するのは難しいので、人が確かめる)

<a id="n-e418cd3a-c0ed-4de5-bb92-6a6a827b96a9"></a>
**競合の鍵 (conflictKeyOf)**

種別・対象・揉めた単位・対立した 2 つの batchId (整列済み)。チェック状態をこの鍵で持つので、merge 先が進んで一覧を作り直しても、解決済みのチェックは残り新しい競合だけが増える。implicit merge で全員が独立に同じ競合を見つけても同じ鍵になる

- participates-in → [branch で書き、競合を確かめて merge する](#n-6db2c8f3-1807-414e-bac0-5b4f87bc3f4d)

<a id="n-d9718c56-a100-40bd-bad5-066554bcf31a"></a>

## notice

<a id="n-3c48ef78-640d-4843-92ac-53d89ffc6403"></a>
**通知**

システムから利用者への知らせ: 競合・上書き・fork の到着・template の新しい版・依頼。内容は受信の瞬間に検出する (他の利用者からの通知は、他人の repo に書けないので扱わない)

<a id="n-b01ab3d8-5271-4158-a62c-2af8409b8e42"></a>
**notice**

- [notices/noticeDismissals.ts](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/client/src/notices/noticeDismissals.ts)
- [notices/noticeKeys.ts](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/client/src/notices/noticeKeys.ts)
- [notices/pendingNotices.ts (端末の控え)](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/client/src/notices/pendingNotices.ts)
- [atproto/noticeDismissalMapper.ts (rkey)](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/client/src/atproto/noticeDismissalMapper.ts)
- [hooks/useNoticeInbox.ts](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/client/src/hooks/useNoticeInbox.ts)

<a id="n-291f5fe4-ebe5-420a-86e7-6e64a795d539"></a>
**通知の接触点**

- [通知 (右下) (User Interface)](user-interface.md#n-f1fdd4c0-8888-48da-8246-14c415fb4048)
- [通知を閉じる (既読にする) (User Interface)](user-interface.md#n-3966d9e5-d6a0-41bf-b46a-7cb8537ca480)
- [app.conversensus.v2.folder / filePlacement / noticeDismissal (ATProto)](atproto.md#n-bf0d601b-4087-428a-89bd-398925dc539b)

<a id="n-c763c23f-07d0-4bf9-b5ed-94568ded64ac"></a>
**Abstraction: 通知と fork**

- [通知 (Notice)](abstraction.md#n-b5a7d575-6374-4b8b-bf56-65a6007606f0)
- [通知を閉じる](abstraction.md#n-ef7a5bae-0143-434e-8ed6-f9aebc6599c8)
- [Fork](abstraction.md#n-9d6dc8e0-bc7d-41fe-8dd2-7b5dd1ba20b0)
- [Merge (explicit)](abstraction.md#n-90172c1e-9189-49c0-9f11-a6fc6108cb54)

<a id="n-6e505dec-d0eb-430e-b4fc-ad4554c0ae11"></a>
**端末の控えと、op-log から求め直す fork**

閉じていない通知は端末に控える (localStorage、File ごと)。fork は控えなくても op-log から求め直せるので、「まだ merge されていない fork で閉じていないもの」を出す。未ログインのときは端末の控えだけで動く

<a id="n-a639ac75-6dd5-4602-9423-deb2a150f487"></a>
**notice の仕様と設計**

[architecture step3/notification.md (仕様)](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/deepse/architecture/step3/notification.md)、[step3-phase6-notice-folder.md §2.1](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/deepse/plans/step3-phase6-notice-folder.md)

- specifies → [app.conversensus.v2.noticeDismissal](#n-afea741d-b317-4c10-96ee-13cff83a430a)
- specifies → [端末の控えと、op-log から求め直す fork](#n-6e505dec-d0eb-430e-b4fc-ad4554c0ae11)

<a id="n-68325b38-4166-425f-9d77-e8a34e2fbfa4"></a>
**既読**

閉じた通知を、再読み込みしても別の端末でも出さない

<a id="n-e61e1064-9c54-4c29-8f35-f5bdcedf3add"></a>
**既読 × 収束**

既読は足すだけの集合 (grow-only set) なので、2 台が同時に別の通知を閉じても両方残る

- dimension → [既読](#n-68325b38-4166-425f-9d77-e8a34e2fbfa4)
- dimension → [収束](#n-343d8d84-b508-4752-9eec-0aa1bc7b112f)
- decision → [app.conversensus.v2.noticeDismissal](#n-afea741d-b317-4c10-96ee-13cff83a430a)

<a id="n-afea741d-b317-4c10-96ee-13cff83a430a"></a>
**app.conversensus.v2.noticeDismissal**

1 件の「閉じた」が 1 record。rkey は `<fileId>~<鍵の SHA-256>` — 1 File 分を prefix で取れ、同じ通知を 2 台が閉じても同じ rkey で 1 つに畳まれる。File を削除したら既読も消す

<a id="n-ee91506d-0732-47d3-8a61-957c30fc1cac"></a>
**既読 × security (PDS に置くと公開される)**

PDS のレコードは誰でも読める。仕様の案 (repo に通知のキューを作る) では通知の内容が公開される → 内容は受信で検出し直し、PDS には「閉じた」ことだけを鍵の hash で置く (step3 Phase 6 Q4)

- dimension → [既読](#n-68325b38-4166-425f-9d77-e8a34e2fbfa4)
- dimension → [security](#n-8f94c3b9-b02c-4c67-9f28-286f9ce318c5)
- decision → [app.conversensus.v2.noticeDismissal](#n-afea741d-b317-4c10-96ee-13cff83a430a)

<a id="n-7bc25b2b-3f3a-4498-b4a7-a27f62495867"></a>

## templating

<a id="n-91a7b50b-c576-405c-8980-f91c3ad92127"></a>
**template の定義と適用**

template graph (種別プロパティが template の Sheet) の node・edge の label を、適用先の種類として読み替える。property は既定値、接続の規則で edge の種類を決める

<a id="n-4a76e4c1-f9d1-4193-89ba-9aef52db8bc0"></a>
**templating**

- [shared template/fromSheet.ts (読み替え)](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/shared/src/template/fromSheet.ts)
- [shared template/applied.ts (後から当てる)](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/shared/src/template/applied.ts)
- [shared template/version.ts](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/shared/src/template/version.ts)
- [shared template/effective.ts (実効の property)](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/shared/src/template/effective.ts)
- [shared template/propertySchema.ts](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/shared/src/template/propertySchema.ts)
- [shared template/registry.ts](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/shared/src/template/registry.ts)

<a id="n-03aa3f82-55db-4347-b7b5-aa016eadf757"></a>
**Abstraction: template**

- [Template graph](abstraction.md#n-7e8a39ca-4ff3-4829-8666-1e824fd5b410)
- [Template を当てる](abstraction.md#n-4a28b833-85d8-4de6-8635-288ae249b547)
- [接続の規則で判断する](abstraction.md#n-81f196ca-0ba2-463f-8b76-fba6be059d43)
- [Template の property](abstraction.md#n-62e111d0-d54e-4b07-9ae9-3794a99d5a4a)
- [新しい版を知らせ、版を進める](abstraction.md#n-fc484bbb-a8c5-419b-9b4a-9eb7c5be9e0c)

<a id="n-75fc7663-45cc-44f7-a837-78f4a034ad6b"></a>
**template の定義と適用 × 収束 (op の語彙はコアが閉じる)**

拡張が足してよいのは、名前空間付きの property と導出だけ。op の種類を足すと、それを持たない相手が畳めず同じログから違う姿が出る。未知の property なら保存して運び、無視でき、「ただの Sheet」へ連続的に劣化する (step3 §3.3 D3)

- dimension → [template の定義と適用](#n-91a7b50b-c576-405c-8980-f91c3ad92127)
- dimension → [収束](#n-343d8d84-b508-4752-9eec-0aa1bc7b112f)
- decision → [種別プロパティの Sheet と読み替え (fromSheet)](#n-979e2b54-a79c-4f3b-b848-a75681149d3f)

<a id="n-979e2b54-a79c-4f3b-b848-a75681149d3f"></a>
**種別プロパティの Sheet と読み替え (fromSheet)**

専用の op を持たない。template graph は同じ File の Sheet で、適用先は `TemplateRef` (template の Sheet と切断面) で指す。作るときに当てるものは `sheet.create.templateIds`、後から当てるものは Sheet の property `app.conversensus.appliedTemplate.<id>`

<a id="n-e426e06b-e21e-4e51-bbc2-a503c297c8c2"></a>
**templating の仕様と設計**

[architecture step3/template-graph.md](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/deepse/architecture/step3/template-graph.md)、[step3.md §3.3・§3.4](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/deepse/architecture/step3.md)、[architecture step4/template-update.md](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/deepse/architecture/step4/template-update.md)、[plans/template-update.md (K1〜K16)](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/deepse/plans/template-update.md)

- specifies → [種別プロパティの Sheet と読み替え (fromSheet)](#n-979e2b54-a79c-4f3b-b848-a75681149d3f)
- specifies → [版 = 切断面 `at` と、その pull](#n-39476c41-7deb-4ec0-97c0-09b4dd14a426)

<a id="n-6e724970-49a6-43e9-ac5e-2a14901d577e"></a>
**template の版**

template graph が変わったとき、適用先がどの版を使うか、新しい版をどう知らせ、どう進めるか

<a id="n-8bcff2a9-7289-4dd5-b36a-11df97d7078f"></a>
**template の版 × 収束 (読むときに導けるものは書かない)**

再適用で op を書かない。違反 (接続の規則・型) は削除も置換もせず、違反として見せる。既定値も写さず読むときに補う (既に写された値はそのまま)。template graph が削除されたら、止めた版のまま動く (template-update K2・K5・K12)

- dimension → [template の版](#n-6e724970-49a6-43e9-ac5e-2a14901d577e)
- dimension → [収束](#n-343d8d84-b508-4752-9eec-0aa1bc7b112f)
- decision → [版 = 切断面 `at` と、その pull](#n-39476c41-7deb-4ec0-97c0-09b4dd14a426)

<a id="n-39476c41-7deb-4ec0-97c0-09b4dd14a426"></a>
**版 = 切断面 `at` と、その pull**

template graph は branch を切らず、版は template graph の trunk の切断面。再適用は `at` を進めることで、pull は常に Sheet の property に書く (`sheet.create` より勝つ)。後から当てたものは外せ、作るときに当てたものは外せない

<a id="n-a935e65f-d063-4d2e-8eb7-fd73f8c594da"></a>

## headless / agent (MCP server・常駐)

<a id="n-56a08578-685d-4b6d-b8a3-aa604102d9c0"></a>
**agent を actor として参加させる**

言語モデルなどの agent が、人間と同じく自分の DID と repo を持つ actor として File に参加し、読み書きし、依頼に答える

<a id="n-07517f48-a93b-4e2e-a7d7-d3bed8eedd14"></a>
**headless / agent**

- [headless headless.ts](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/headless/src/headless.ts)
- [headless mcpServer.ts](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/headless/src/mcpServer.ts)
- [headless tools.ts (道具 → GraphEvent)](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/headless/src/tools.ts)
- [headless encoding.ts (完全な encoding)](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/headless/src/encoding.ts)
- [headless resident/resident.ts](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/headless/src/resident/resident.ts)
- [headless resident/claudeRunner.ts](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/headless/src/resident/claudeRunner.ts)

<a id="n-5baa6c3d-ec5f-486e-8eff-fa2749e66a56"></a>
**Abstraction: agent**

- [Agent](abstraction.md#n-9333e231-95fa-4762-b61a-f923795f9bf6)
- [Agent の宣言と裏付け](abstraction.md#n-43413b44-c3f1-449b-aa59-ba231e2953b9)
- [Actor](abstraction.md#n-b21bc598-988a-4507-9a83-9a9f5896886e)

<a id="n-5b32c9d7-b16e-488c-9836-2ddea0566c74"></a>
**agent を actor にする × 収束 (委任ではなく自分の repo)**

agent が自分の DID と op-log を持てば、vector clock・競合・merge・通知・参加期間がそのまま効き、agent 用の経路が要らない。人間の repo に代わりに書く (委任) と op の作者が人間になって由来が壊れ、op は他人の repo に永久に残るので後から直せない (agent-actor D1)

- dimension → [agent を actor として参加させる](#n-56a08578-685d-4b6d-b8a3-aa604102d9c0)
- dimension → [収束](#n-343d8d84-b508-4752-9eec-0aa1bc7b112f)
- decision → [headless client (`Headless`)](#n-859fc95a-4fc4-476f-a555-c60558f31084)

<a id="n-859fc95a-4fc4-476f-a555-c60558f31084"></a>
**headless client (`Headless`)**

画面を外した client。shared (op・畳み込み・参加の判定・保存) と、client の sync (PDS への読み書き・firehose・範囲取得) をそのまま bun で動かす。保存は bun:sqlite で同じ schema

<a id="n-57766a29-101b-4276-8a7d-02dd60e018fc"></a>
**agent の設計**

[agent-actor.md (D1〜D13)](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/deepse/architecture/step4/agent-actor.md)、[agent-stage2-headless.md](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/deepse/plans/agent-stage2-headless.md)、[agent-stage3-mcp.md](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/deepse/plans/agent-stage3-mcp.md)、[agent-stage5-resident.md](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/deepse/plans/agent-stage5-resident.md)

- specifies → [headless client (`Headless`)](#n-859fc95a-4fc4-476f-a555-c60558f31084)
- specifies → [MCP server (stdio / 常駐の HTTP)](#n-ea3d4f8d-5940-4fe0-917b-f95b394b70bd)
- specifies → [常駐の agent (resident)](#n-a8d1fef9-ebe8-48f7-84ae-aa211c988eb4)

<a id="n-ff6f894d-1bb3-4ee4-b396-3857d158cecf"></a>
**agent が読み書きする口**

agent に File を読ませ、op を書かせる道具 (MCP)

<a id="n-7a24a540-b97d-4cb0-ad4b-3721f188cf6a"></a>
**MCP の接触点**

- [MCP server (conversensus)](mcp.md#n-bc3306aa-8cbf-42e6-ad31-8cb1dc691ef8)
- [完全な encoding](mcp.md#n-1e273dc0-ecea-4ea3-9be7-df542d126904)
- [引数を GraphEvent にする (検める)](mcp.md#n-d31aeb13-0355-4457-8030-71e60de37b3e)
- [依頼に答えるために言語モデルを起動する](mcp.md#n-e228f63a-5e5c-45e8-b1c9-83058b6e36c8)

<a id="n-ef88a097-f488-4285-a534-a00fff86d4bf"></a>
**agent が読み書きする口 × 収束 (op で書かせる)**

「テキストを書き換えて差分を op にする」形は採らない — 差分の推定が静かに違う答えを出す。agent 専用の op も作らない (agent-actor D4、step3 D3)

- dimension → [agent が読み書きする口](#n-ff6f894d-1bb3-4ee4-b396-3857d158cecf)
- dimension → [収束](#n-343d8d84-b508-4752-9eec-0aa1bc7b112f)
- decision → [MCP server (stdio / 常駐の HTTP)](#n-ea3d4f8d-5940-4fe0-917b-f95b394b70bd)

<a id="n-ea3d4f8d-5940-4fe0-917b-f95b394b70bd"></a>
**MCP server (stdio / 常駐の HTTP)**

読む道具は完全な encoding (id・本文・property・位置を欠けなく) を返し、書く道具は既存の op に 1 対 1 で対応する。対話の agent は stdio、常駐の agent は 1 つのプロセスが `Headless` を持ち Streamable HTTP で出す

- participates-in → [agent に依頼し、答えが届く](#n-b1c23cb4-7cae-4faa-9aa1-56a7fdc95ca0)

<a id="n-a8d1fef9-ebe8-48f7-84ae-aa211c988eb4"></a>
**常駐の agent (resident)**

参加している File すべてを firehose と遅いポーリングで見張り、自分宛ての依頼が来たら、範囲を絞った token を渡して言語モデル (`claude -p`) を起動し、答えさせる

- participates-in → [agent に依頼し、答えが届く](#n-b1c23cb4-7cae-4faa-9aa1-56a7fdc95ca0)

<a id="n-f8420150-c597-4cd7-8f37-fa285fb1cfbf"></a>

## module 境界 (core は module を import しない)

<a id="n-2edb4b15-f2de-4fb2-b2d0-4948ea92ff20"></a>
**node の操作の拡張点 (module)**

core は「node に操作・印・知らせ・種がある」ことだけを知り、どんな操作があるかは module が登録する。依頼・相談が最初の module

<a id="n-d7962866-b1e2-45e3-a6b4-29b7f24bf60c"></a>
**module 境界**

- [client nodeActions/nodeAction.ts (NodeModule)](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/client/src/nodeActions/nodeAction.ts)
- [headless headlessModule.ts (HeadlessModule)](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/headless/src/headlessModule.ts)
- [client main.tsx (画面の入口)](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/client/src/main.tsx)
- [headless mcp.ts (headless の入口)](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/headless/src/mcp.ts)
- [modules/request requestModule.ts](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/modules/request/src/requestModule.ts)
- [biome.json (noRestrictedImports)](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/biome.json)

<a id="n-e5637b3b-17e8-4398-b6b4-6930f36b02fa"></a>
**module × 収束 (module は op を足さない)**

module の操作は既存の op で書き (GraphEvent を返す)、状態は property から導く。module を持たない相手も同じログを畳めて、違いは view にしか出ない (step3 §3.3 D3)

- dimension → [node の操作の拡張点 (module)](#n-2edb4b15-f2de-4fb2-b2d0-4948ea92ff20)
- dimension → [収束](#n-343d8d84-b508-4752-9eec-0aa1bc7b112f)
- decision → [`NodeModule` と `HeadlessModule`](#n-35367861-068c-4639-ba0e-5f9920750af5)

<a id="n-35367861-068c-4639-ba0e-5f9920750af5"></a>
**`NodeModule` と `HeadlessModule`**

- 画面の口 `NodeModule`: 操作 (`available`・引数の宣言・`run` → GraphEvent 1 つ)、印、受信から知らせを見つける純粋な関数、template の種
- headless の口 `HeadlessModule`: MCP の道具・`instructions`・encoding の注釈・常駐の振る舞い
module は React Flow も store も触らず、渡された値を読んで GraphEvent を返すだけ — だから同じ module が headless でも動く

<a id="n-2a1abf47-0eb7-42dd-9b69-08b3379e5bb7"></a>
**module 境界の設計**

[node-actions-request-module.md (§3.2・段 B)](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/deepse/plans/node-actions-request-module.md)、[agent-actor.md D6 (依頼は module が知る)](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/deepse/architecture/step4/agent-actor.md)

- specifies → [`NodeModule` と `HeadlessModule`](#n-35367861-068c-4639-ba0e-5f9920750af5)
- specifies → [入口だけが module を選ぶ (向きは lint で守る)](#n-e0e1ad86-23d2-4d4b-b114-3fd329db828c)

<a id="n-e0e1ad86-23d2-4d4b-b114-3fd329db828c"></a>
**入口だけが module を選ぶ (向きは lint で守る)**

module は `src/modules/<名前>` の workspace package。core (shared・client・headless) は module を import せず、使う module は入口が決める — 画面は `main.tsx`、headless は `mcp.ts` (`HEADLESS_MODULES`)。biome の `noRestrictedImports` が向きを機械的に確かめる

- 例 → [**module markdown (graph → markdown)** (v1.8.0、#348)](#n-22ea450a-8907-4b1c-a739-e7c3e399424e)

<a id="n-22ea450a-8907-4b1c-a739-e7c3e399424e"></a>
**module markdown (graph → markdown)** (v1.8.0、#348)

`src/modules/markdown`。2 段: `deriveOutline` (graph → 文書の木) → `renderMarkdown` (木 → markdown)。
- 木: group が居場所を決め、edge は group に入っていない node だけを子として引く。2 回目の訪問は link (循環)。対応付けの無いものは start node の `markdown.unmapped` (include / ignore) で
- 対応付けは property `markdown.block` (node)・`markdown.edge` (edge)、template の既定値 `<templateId>.markdown.*` でも
- 文書をまたぐ link: この File の trunk の最新を指す Deep Link だけを文書のアンカーに読み替える
- 入口は headless (`HEADLESS_MODULES`、MCP の export_markdown)。画面の口はまだ無い (#464)

- [計画 refine-348-graph-to-markdown.md](https://github.com/yamadamasaki/conversensus/blob/main/deepse/plans/refine-348-graph-to-markdown.md)
- [outline.ts](https://github.com/yamadamasaki/conversensus/blob/main/src/modules/markdown/src/outline.ts)

<a id="n-2675c246-860e-47ac-9731-c1a44c18cb2e"></a>

## i18n

<a id="n-5de885ab-b3be-4db2-a104-d087285fdc81"></a>
**画面の文言**

ブラウザの言語に従い (辞書に無ければ en)、左サイドバーで切り替えられる。訳すのは画面の文言だけで、コンソールの記録と op-log に書くデータは訳さない

<a id="n-327b68af-7594-4910-aff9-a223e99e366f"></a>
**i18n**

- [client i18n/messages.ts](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/client/src/i18n/messages.ts)
- [client i18n/ja.ts (正)](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/client/src/i18n/ja.ts)
- [client i18n/locale.ts](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/client/src/i18n/locale.ts)
- [shared template/kindLocale.ts](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/shared/src/template/kindLocale.ts)

<a id="n-98510d1e-e338-469f-88d9-1c0e143e98e7"></a>
**型付きの自前の辞書**

依存を増やさない。キーは意味の名前 (`t.header.copyLink`)。ja を正とし、辞書の型は ja から求める — 他の言語は同じ形を満たさなければならず、訳し忘れや引数の形の違いは typecheck で捕まる

<a id="n-72335956-2c7a-40cf-992c-373edbfbdf78"></a>
**i18n の設計**

[refine-50-i18n.md (Q1〜Q4)](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/deepse/plans/refine-50-i18n.md)、[kind-i18n-356.md](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/deepse/plans/kind-i18n-356.md)

- specifies → [型付きの自前の辞書](#n-98510d1e-e338-469f-88d9-1c0e143e98e7)
- specifies → [訳は種類の隣の property (`label:<言語>`・`description:<言語>`)](#n-4608ed65-7e4f-4d86-a4b4-c5681969d7e1)

<a id="n-fdc9570f-f1de-4a23-94fe-ac3c888f26a4"></a>
**種類の名前の訳**

template の種類の名前と説明を、見る人の言語で表示する

<a id="n-bb16265b-94e5-4046-8a1b-988024e5b92e"></a>
**Abstraction: 種類**

- [Node の種類](abstraction.md#n-b232426a-e5d7-49bf-bff8-e71914caf081)

<a id="n-f0ad190e-9da9-4d9a-9d6b-285033d817b9"></a>
**種類の名前の訳 × 収束 (データは変えない)**

node・edge に書く label は今までどおり種類の名前で、訳すのは表示だけ。同じ File を、言語の違う参加者がそれぞれの言語で読む (#356、#330 案 B を改めた)

- dimension → [種類の名前の訳](#n-fdc9570f-f1de-4a23-94fe-ac3c888f26a4)
- dimension → [収束](#n-343d8d84-b508-4752-9eec-0aa1bc7b112f)
- decision → [訳は種類の隣の property (`label:<言語>`・`description:<言語>`)](#n-4608ed65-7e4f-4d86-a4b4-c5681969d7e1)

<a id="n-4608ed65-7e4f-4d86-a4b4-c5681969d7e1"></a>
**訳は種類の隣の property (`label:<言語>`・`description:<言語>`)**

template graph の種類の node・edge に置く。利用者が property を足せば訳が増える (コードを変えずに多言語の template が作れる)。種を File に複製すると、種が持つすべての訳が property として入る

<a id="n-15696541-424f-4e00-8eb9-8b228ac6f32d"></a>

## グラフ描画と編集

<a id="n-9ff2af81-a6d7-4fa2-9ae7-a10c3aa82b6b"></a>
**graph editor (canvas)**

Sheet の姿を描き、利用者の操作を受けて GraphEvent にする (React Flow の上)

<a id="n-9df4561a-babd-4c4b-b602-2f0fc744f1ad"></a>
**グラフ描画と編集**

- [client GraphEditor.tsx](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/client/src/GraphEditor.tsx)
- [client EditableNode.tsx](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/client/src/EditableNode.tsx)
- [client events/toUnified.ts](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/client/src/events/toUnified.ts)
- [client events/applyEvent.ts](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/client/src/events/applyEvent.ts)
- [client events/invertEvent.ts](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/client/src/events/invertEvent.ts)
- [client hooks/useEventStore.ts (undo の stack)](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/client/src/hooks/useEventStore.ts)

v1.6.0 で足したもの (v1.5.0 の後、#445 #446):
- [shared graph/neighborhood.ts (近傍)](https://github.com/yamadamasaki/conversensus/blob/b17627abba46a8f6fdcb2129670e872a43a66689/src/shared/src/graph/neighborhood.ts)
- [shared search/searchSheet.ts](https://github.com/yamadamasaki/conversensus/blob/b17627abba46a8f6fdcb2129670e872a43a66689/src/shared/src/search/searchSheet.ts)
- [shared search/searchFiles.ts](https://github.com/yamadamasaki/conversensus/blob/b17627abba46a8f6fdcb2129670e872a43a66689/src/shared/src/search/searchFiles.ts)
- [client graph/arrange.ts (整える、NODES_ARRANGED)](https://github.com/yamadamasaki/conversensus/blob/b17627abba46a8f6fdcb2129670e872a43a66689/src/client/src/graph/arrange.ts)
- [計画 cskg-tools-2.md](https://github.com/yamadamasaki/conversensus/blob/b17627abba46a8f6fdcb2129670e872a43a66689/deepse/plans/cskg-tools-2.md)

<a id="n-539a4076-8776-474d-add4-e7bcb53d4467"></a>
**graph editor の接触点 (User Interface)**

- [graph editor の画面](user-interface.md#n-8da01f02-dfb0-4421-804c-a991323783bb)
- [node を作る](user-interface.md#n-53aa1b87-003b-4a7f-887f-a4e54272a7a9)
- [undo / redo](user-interface.md#n-7035a088-456d-4df8-ba5f-4d7d2773ce7c)

<a id="n-07f3fb04-8757-4620-b120-06e160da627a"></a>
**Abstraction: graph と batch**

- [Graph](abstraction.md#n-a67e3978-79cc-4694-a4d6-60f6c89999e5)
- [Node](abstraction.md#n-2b881737-636e-4954-8943-794cd1892f87)
- [Group](abstraction.md#n-e629cce3-d2b7-4eda-9d1f-bd531f39e569)
- [Layout](abstraction.md#n-ed271404-9efc-443e-8875-50abb4ad3edd)
- [Batch](abstraction.md#n-817a2a8a-2a93-46d9-8757-62b66b9479b8)

<a id="n-445a0af0-ea03-41c1-84a8-e1b3a9ea905a"></a>
**graph editor × 収束 (property は 1 つずつ op にする)**

画面は property を全体で置き換えて載せるが、op は property 1 つを単位にする (`node.setProperty`)。全体を置き換える op だと、別々の property を触っただけの 2 人が競合になり、負けた側の property が丸ごと消える。全体 → 差分の変換を toUnified で行い、手元の reducer も同じ差分を通すので画面と projection はずれない

- dimension → [graph editor (canvas)](#n-9ff2af81-a6d7-4fa2-9ae7-a10c3aa82b6b)
- dimension → [収束](#n-343d8d84-b508-4752-9eec-0aa1bc7b112f)
- decision → [GraphEvent → batch (toUnified)](#n-94ad6b1f-4e8d-4d9c-adf8-db73973c2d90)

<a id="n-94ad6b1f-4e8d-4d9c-adf8-db73973c2d90"></a>
**GraphEvent → batch (toUnified)**

画面の語彙 `GraphEvent` は統一の op の部分集合。複合の操作 (グループ化・貼り付け・親の付け替え) は複数の op から成る 1 batch に分ける。1 操作 = 1 batch = undo 1 回

<a id="n-ec213921-020a-44a8-a9a0-21945f6a4169"></a>
**undo / redo**

自分の直前の操作を取り消し、やり直す

<a id="n-bc03cc8b-40e1-4e47-a62e-629605a208e6"></a>
**undo / redo × 収束 (取り消しも op)**

op は他人の repo に届いた後は消せない。だから undo は過去の op を消すのではなく、逆の op を足す。他の参加者にとっては、ただの新しい編集として畳まれる

- dimension → [undo / redo](#n-ec213921-020a-44a8-a9a0-21945f6a4169)
- dimension → [収束](#n-343d8d84-b508-4752-9eec-0aa1bc7b112f)
- decision → [逆の GraphEvent を新しい op として書く (invertEvent)](#n-4f579158-a813-4ed6-b70c-a0a0669b3e0e)

<a id="n-4f579158-a813-4ed6-b70c-a0a0669b3e0e"></a>
**逆の GraphEvent を新しい op として書く (invertEvent)**

undo は履歴を消さず、直前の操作の逆を新しい batch として書く。積み上げ (undo / redo の stack) は手元だけで、アドレス (File・Sheet・branch) ごとに持つ

<a id="n-ea78799b-4373-475f-90d3-fd1f9d2ebd5e"></a>
**graph editor × agent が読み書きする口 (同じ問いには同じ答え)**

人間が画面で「この node は何とつながっているか」「どこに書いてあるか」を引くのと、agent が MCP で引くのとで、答えがずれてはいけない (agent と人間を対等に扱う)。画面と MCP で別々に書くとずれるので、計算を shared に 1 つだけ置いて両方から呼ぶ (計画 cskg-tools-2 §1)

- dimension → [graph editor (canvas)](#n-9ff2af81-a6d7-4fa2-9ae7-a10c3aa82b6b)
- dimension → [agent が読み書きする口](#n-ff6f894d-1bb3-4ee4-b396-3857d158cecf)
- decision → [**近傍と検索を shared に 1 つ (`neighborhood`・`searchSheet`・`searchFiles`)** (v1.6.0)](#n-a7059f05-75c1-4ae2-8551-64acbb73818e)

<a id="n-a7059f05-75c1-4ae2-8551-64acbb73818e"></a>
**近傍と検索を shared に 1 つ (`neighborhood`・`searchSheet`・`searchFiles`)** (v1.6.0)

node の近傍 (edge で何段かつながる node の木) と、Sheet 内・File をまたぐ検索を shared に置く。画面 (つながりのダイアログ・Sheet 内検索・⌘⇧F) と headless (read_node・search) が同じ関数を呼ぶ

- refers-to → [グラフ描画と編集](#n-9df4561a-babd-4c4b-b602-2f0fc744f1ad)
