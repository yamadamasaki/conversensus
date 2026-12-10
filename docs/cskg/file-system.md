---
order: 9
---

# File System

<a id="n-185b8709-9a9d-49a1-b263-70c7b06c932e"></a>

## .conversensus の形式と書き出し

<a id="n-2ea9a189-d82e-45cc-9fee-6ad5481a2ce3"></a>
**ダウンロード (書き出し)**

ブラウザに `<File の名前>.conversensus` として保存させる (OS をまたいで使えない文字 `/ \ : * ? " < > |` は `_` に)

- triggers → [File の「export」を選ぶ](#n-efd2a990-646f-4526-841e-71f3c1f20c24)

<a id="n-13958661-fc7c-4837-86bf-e30d4770f5ed"></a>
**.conversensus**

- [files/fileTransfer.ts (書き出し・画像の同梱と復元)](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/client/src/files/fileTransfer.ts)
- [files/readImportFile.ts (選んだファイルを読む)](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/client/src/files/readImportFile.ts)
- [shared schemas.ts (ConversensusFileSchema・ExportedBlob)](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/shared/src/schemas.ts)
- [shared migrations.ts (旧版の解釈)](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/shared/src/migrations.ts)
- [shared store/localStore.ts (importFile)](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/shared/src/store/localStore.ts)
- [shared store/importTemplateRefs.ts (template の参照の付け替え)](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/shared/src/store/importTemplateRefs.ts)
- [shared events/genesis.ts (姿 → genesis の batch)](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/shared/src/events/genesis.ts)

<a id="n-ecffe625-a74d-4ab8-9975-a564172ec860"></a>
**Abstraction: File と、それが持つもの**

- [File](abstraction.md#n-343eac22-a326-4fef-af6d-bee41af40fd1)
- [op-log](abstraction.md#n-e8f97b97-6e04-4d97-9705-873d751c01c3)
- [Image node](abstraction.md#n-b2b805be-e408-408c-93ee-61edfc23ecb9)
- [Metagraph](abstraction.md#n-7235335c-ef5a-40ba-aaf9-b42cec7f0b6a)
- [Template を当てる](abstraction.md#n-4a28b833-85d8-4de6-8635-288ae249b547)
- [種別プロパティ](abstraction.md#n-f9cf6bc5-a9b0-4d85-b30d-5ea655a94fd8)
- [切断面 (cut)](abstraction.md#n-338e49b9-a811-4041-90e5-82a821130357)

<a id="n-b7dd5bbb-6344-4995-9612-5296957ebed3"></a>
**User Interface と ATProto**

- [File を export / import する (User Interface)](user-interface.md#n-f5930541-7ea5-47b2-a6ea-1bde0e65777a)
- [保存の警告の帯 (User Interface)](user-interface.md#n-708969aa-fb6c-449d-a688-6d44776ef37f)
- [画像の blob (ATProto)](atproto.md#n-38a0ee21-400a-4ead-b46c-ae676ea2adb5)

<a id="n-5c3e9c65-115b-488c-adfa-dbcd8d5f3a90"></a>
**画像の実体を集めて書き出す**

node が参照する画像を cid で重複なく集め、手元の blob ストアから読んで base64 にする (大きい画像でも引数の上限に当たらないよう分けて変換)。**手元に無いものは飛ばして返す** — 他の端末が作って一度も表示していない画像は無いのが普通。黙って落とすと開いた先で画像が消えるので、呼び出し側が知らせる

- returns → [.conversensus の形式 (version "5")](#n-bdd1f313-a6b8-4671-92a5-fd88f06d14bb)
- returns → [同梱できなかった cid (missingBlobs)](#n-aaddb019-13b1-4249-b3cf-cdcd60078590)
- affects → [ダウンロード (書き出し)](#n-2ea9a189-d82e-45cc-9fee-6ad5481a2ce3)

<a id="n-bdd1f313-a6b8-4671-92a5-fd88f06d14bb"></a>
**.conversensus の形式 (version "5")**

File の trunk の姿 (GraphFile: Sheet・node・edge・layout・property) の JSON に、`version` と、省略可の `blobs` を足したもの。op-log (履歴) は載らない — 載っているのは最後の姿。
- `blobs`: `[{cid, mimeType, data}]`。node が参照する画像の実体を base64 で同梱する。cid はバイト列から決まるので、取り込む側が検証できる
- 画像の無い File には `blobs` を付けない

<a id="n-efd2a990-646f-4526-841e-71f3c1f20c24"></a>
**File の「export」を選ぶ**

- invokes → [画像の実体を集めて書き出す](#n-5c3e9c65-115b-488c-adfa-dbcd8d5f3a90)

<a id="n-aaddb019-13b1-4249-b3cf-cdcd60078590"></a>
**同梱できなかった cid (missingBlobs)**

<a id="n-3fc9952d-13c4-426a-9bc4-1aadbebe3498"></a>

## .conversensus の取り込み

<a id="n-f9362f13-4481-4cb4-b19f-12103c10126a"></a>
**import (左サイドバー・File が 1 つも無いときの空の状態)**

選ばれた `.conversensus` を読む。どちらの入口も結果を人に言うので、失敗の理由は文として返す (出し方は呼び出し側が決める)

- triggers → [ファイルを選ぶ](#n-c46369c3-0a6b-4491-946e-ed856a295b13)
- associates-with → [ダウンロード (書き出し)](#n-2ea9a189-d82e-45cc-9fee-6ad5481a2ce3)
- refers-to → [.conversensus](#n-13958661-fc7c-4837-86bf-e30d4770f5ed)
- refers-to → [Abstraction: File と、それが持つもの](#n-ecffe625-a74d-4ab8-9975-a564172ec860)
- refers-to → [User Interface と ATProto](#n-b7dd5bbb-6344-4995-9612-5296957ebed3)

<a id="n-c46369c3-0a6b-4491-946e-ed856a295b13"></a>
**ファイルを選ぶ**

- invokes → [最新の形式として解釈する](#n-17e9d07e-b62f-4e61-a3ac-3503f55077d1)
- invokes → [同梱の画像を手元へ戻す](#n-c9974b27-5d8d-4919-9c93-3fa2e8aea537)
- invokes → [新しい File として取り込む](#n-b9c60faf-7f1e-452a-bbde-860661bb508c)

<a id="n-17e9d07e-b62f-4e61-a3ac-3503f55077d1"></a>
**最新の形式として解釈する**

旧版なら移行の階段を辿る (解釈は shared の 1 か所に置く)。読めなければ最新の形式のエラーを返す (旧版として読めなかった理由を並べても助けにならない)

- returns → [**ConversensusFile** (最新の形式)](#n-6c4fb4b1-14d3-4743-b82d-d9d07134de7d)

<a id="n-6c4fb4b1-14d3-4743-b82d-d9d07134de7d"></a>
**ConversensusFile** (最新の形式)

<a id="n-c9974b27-5d8d-4919-9c93-3fa2e8aea537"></a>
**同梱の画像を手元へ戻す**

base64 を戻して手元の blob ストアに入れる。content-addressed なので何度入れても同じ (べき等)。戻した cid がファイルの cid と食い違えば警告する。1 つの失敗で取り込み全体を落とさない (その画像が出ないだけで、グラフは読める方がよい)

<a id="n-b9c60faf-7f1e-452a-bbde-860661bb508c"></a>
**新しい File として取り込む**

1. **id をすべて振り直す** (Sheet・node・edge・layout と、その参照)。同じファイルを 2 回取り込めば別の File になる
2. metagraph の graph node は取り込まない (Sheet の一覧から導くもの)。その id を新しい Sheet の導出 node の id に付け替える — graph node に張った edge と置き場所はそのまま付く
3. template への参照を付け替える (4 か所)
4. 姿を genesis の batch にして op-log を書く。書き手は actor `genesis`。同梱の blob は落とす (op-log に base64 を持ち込まない)

- returns → [template への参照 (付け替える 4 か所)](#n-20be9f0c-dec6-4232-ad2d-ee668e9d40e6)
- returns → [genesis の batch](#n-a9293f99-2879-4613-93e2-a7c87be0aa1b)
- affects → [import (左サイドバー・File が 1 つも無いときの空の状態)](#n-f9362f13-4481-4cb4-b19f-12103c10126a)

<a id="n-20be9f0c-dec6-4232-ad2d-ee668e9d40e6"></a>
**template への参照 (付け替える 4 か所)**

1. Sheet の `templateIds` の `{ sheet, at }`
2. 種別の property の**名前** `template.<template graph の Sheet の id>.kind`
3. 種別の property の**値** (template graph の node / edge の id)
4. 後から当てた template の Sheet の property `app.conversensus.appliedTemplate.<Sheet の id>` = `{ at }`
**切断面は genesis 全体にする** — 元の切断面は元の File の actor を指し、取り込んだ File では何も含まない (template が黙って落ちる)。ファイルに載っているのは template graph の最後の姿なので、それを含む切断面が当てた時点に最も近い

<a id="n-a9293f99-2879-4613-93e2-a7c87be0aa1b"></a>
**genesis の batch**

姿から決定論的に作る: batch id は ops の中身だけから導く (actor・時刻・clock を含めない)、node・edge・property の並びはソートして安定させる。同じ姿から作れば id が一致する
