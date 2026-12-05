# ImageNode テスト仕様

## 何をテストするか

`ImageNode` カスタムノードの **ghost (削除予定表示) 分岐**。

`ImageNode` は blob 解決・URL 編集・リサイズなど広い責務を持つが、本ファイルが対象とするのは
ghost 分岐に限る。画像の読み込み経路は `atproto/blob` 側のテストで扱う。

## なぜテストするか

- ghost は「もう存在しないノード」である。そこからエッジを引けてしまうと、**存在しない
  ノードを指すエッジ (孤児エッジ) が trunk へ載りうる** (ANA-121)
- React Flow で接続を止めるのは `connectable` / `isConnectable` であって `selectable` では
  ない。`selectable: false` を見て「操作できない」と誤解しやすく、実際にこの取り違えが
  バグの原因だった
- ハンドルを**消す**修正では ghost エッジの端点の座標が失われる。「残したまま接続だけ止める」
  という微妙な要件なので、テストで固定しておかないと後から消されうる

## どのようにテストするか

### 隔離

`@testing-library/react` + `happy-dom` で DOM 環境を構築。`mock.module()` で以下をスタブ化する。

| モジュール | 理由 |
|---|---|
| `@xyflow/react` | `Handle` を **描画せず props を記録するスタブ**にする。`NodeResizer` / `useReactFlow` も無効化 |
| `./EventDispatchContext` | dispatch の呼び出し有無を検証するため |

接続可否は DOM のクラス名ではなく「`Handle` へ渡した `isConnectable`」で判定する —
React Flow の内部実装 (クラス名) にテストを縛らないためである。

**`./atproto/blob` と `./atproto/client` はモックしない。** bun の `mock.module()` は
テストファイルをまたいでグローバルに効くため, 部分的な差し替えが他のテスト
(`useBranchOperations.test.ts` / `useRemoteSyncQueue.test.ts`) の読み込みを壊した。
blob 解決の経路は `imageBlobCid && imageBlobMimeType` で閉じているので, テストで
それらを与えなければネットワークには到達しない。

### ケース設計

| テストケース | 検証内容 |
|---|---|
| ハンドルをすべて接続不可にする | ghost の全 `Handle` が `isConnectable={false}` を受け取る |
| ハンドル自体は消さない | 4 つのハンドル (top/bottom/left/right) が残る |
| キャプションを取り消し線付きで表示し画像は描画しない | ghost は内容ではなく「消えること」を見せる |
| ダブルクリックしても編集モードにならない | ghost 分岐は編集 UI を持たない |
| 通常のノードのハンドルは接続可能なまま | 通常分岐に `isConnectable` を渡していない (ghost 対策が漏れていない) |

## 対象外

`GroupNode` の ghost 分岐は **`Handle` を 1 つも描画しない**ため、同種の対策は不要である
(`GroupNode.tsx` は `Handle` を import すらしていない)。ノード単位の `connectable: false` は
`toFlowAndGhostNodes` が付けるので、そちらは `graphTransform.test.ts` で担保する。

## 画像を落として差し替える (ANA-117 S6)

既存の画像ノードへ画像を落とすと, **そのノードの画像が差し替わり, 新規ノードはできない**
(設計 D6)。ここは配線 (drop を受けて保存し op を出す) の検証であり, 保存や参照の形は
`images/imageBlob.test.ts` が持つ。

`images/imageBlob` はモジュールモックしない。bun の `mock.module` はテストファイルを
またいでグローバルに効くためで, 代わりに **`globalThis.fetch` を差し替えて**
ローカル blob ストアの応答だけを作る (このファイル内で元に戻せる)。
同じ理由で `@xyflow/react` のスタブには `MarkerType` も含めてある — 欠けると
同じ実行の中で `graphTransform` を読む別のテストが解決に失敗する。

- **落とした画像で properties を差し替える op を dispatch する** — `NODE_PROPERTIES_CHANGED`
  1 件だけであること (`NODE_ADDED` を出さない) と, 画像以外の properties が残ること。
  `from` は差し替え前の全体で, undo で欠けない
- **canvas 側の drop へ伝播させない** — 止めないと「差し替え」と「新規作成」が
  同時に起きる。伝播の停止そのものを, 親の `onDrop` が呼ばれないことで見る
- **画像でないファイルは受け取らず canvas へ通す** — ローカル blob ストアも触らない。
  ノードの上に落ちたからといって, 画像でないものまで奪わない
- **保存に失敗したら op を出さずに理由を伝える** — 設計 D7「握り潰さない」。
  エラーの表示口は context (`ImageErrorProvider`) なので, そこへ渡した関数が
  呼ばれることで見る。旧実装は `console.error` だけで, 上限超過は
  「落としたのに何も起きない」ようにしか見えなかった

## 旧形式 (base64) を持つノードの編集 (レビュー R3)

`imageDataUrl` を持つ step0 期のノードでは, **URL を編集しただけで base64 が op に
載り直す**穴があった (全体を載せる仕様なので, 移さないと復活する)。落とすだけだと
旧形式には blob 参照が無く画像が失われるため, **触った時点で blob へ移す**。

- **URL を編集しても op に base64 を載せない** — `from` / `to` の両方を見る。
  `from` に移行後の参照が入っていること (undo で画像が戻る) まで確かめる

移行の規則そのものは `images/imageBlob.test.ts` の `migrateLegacyImageProperties`
が持つ。ここで見るのは **`commitUrl` がその移行を通していること**である。

## 解決できない画像 (レビュー R2)

blob 参照が変わったのに実体を引けないとき, **前の画像を出し続けてはならない**。
「読めない」ではなく **「別のものが正しく見える」** 形の不具合になり, 気付けない。
他端末が差し替えた直後で実体がまだこの端末に無い場合に実際に起こる。

- **差し替え先が解決できないとき前の画像を出し続けない** — 参照を差し替えた後に
  `<img>` が消え, **「画像を読み込めません」**に落ちること
- **実体がどこにも無い画像は「読み込めません」を出す (N4)** — ローカルにも PDS にも
  実体が無い参照は**永久に解決しない**ので, 「読み込み中」で止めると
  **「待てばそのうち出る」という嘘**になる。しかも `<img>` が生まれないため
  `onError` は来ない — **失敗を伝える経路がこの状態しか無い**。
  だから「解決が空で終わった」を状態に持ち, 進行中と区別する
- **画像が消えた (参照が外れた) ときも残さない** — `properties` から画像キーごと
  落ちる経路 (remote が画像プロパティを消した場合など)。解決の effect は早期 return するので,
  **捨てる処理をその return より前に置く**ことが要点である

「読み込み中」と「読み込めません」を分ける判断は **`displayUrl` が無いときだけ**効かせる。
旧形式 (`imageDataUrl` / `imageUrl`) の画像を持つノードは blob の解決に失敗しても
そちらで表示できるので, 失敗を出すと嘘になる。

この describe だけ **専用の cid ベクタ**を使う。同じファイルの差し替えテストが
`cacheBlobUrl` で温めた共有キャッシュに当たると, daemon を見ずに解決してしまい
検証にならないため (キャッシュはモジュール全体で共有され, テスト間で消えない)。

## 利用者が URL で指した画像 (step3 Phase 2 Q4)

PWA は cross-origin isolation (COEP `require-corp`) の下で動く (SQLite-WASM の `opfs` VFS の前提)。
そのため、利用者が URL で指した外部の画像は、相手が CORS / CORP を返さないと読めない。
**これは受け入れた** (Q4)。代わりに:

- **CORS で読む** (`crossorigin="anonymous"`) — CORS を返す画像は COEP の下でも読める
- **🔴 読めなかったら、ドロップすれば保存されると案内する** — 「画像を読み込めません」だけでは
  利用者が取れる手が分からない。ドロップした画像は blob として保存され、COEP の影響を受けない

案内は `<img>` の `onError` で、表示していたのが `imageUrl` (利用者の URL) だったときだけ出す。
blob の画像が読めないときは従来どおり「画像を読み込めません」である。

## 別のプロセスで走らせる (#265)

`mock.module` はプロセス全体に効き、取り消せないので、このファイルは `*.mock-test.tsx` として他のテストと別の
プロセスで走らせる (`bun run test:mock`)。`@xyflow/react` は本物を再エクスポートして差分だけを替える — 名前が欠けると、
この部品が間接に読むモジュールの読み込みが壊れる (単独で走らせると `MarkerType` が見つからずに落ちていた)。

## label (#326)

markdown の node と同じ部品 (`graph/NodeLabel.tsx`) で LPG の label を描く。以前は画像の node が label を描かず、
label の付いた画像 (入門 1 章の図) を描けなかった。

- **label は本文 (キャプション) とは別に、枠の上に出る。**枠の中に置くとキャプションの見出しを押し下げる
- **template の種別の label は変更できない** (button ではなく div)。選択中の口と読み取り専用の扱いは
  `GroupNode.mock-test` と `EditableNode.mock-test` が見る (同じ部品)

## fit (#440)

選んだ image の node の下に fit のボタンを出し、押すと画像の元の大きさ (+ キャプションの帯と罫の分) へ
`NODE_RESIZED` を出す (undo できる)。

| テスト | 確かめること |
|---|---|
| 選んだときだけ fit のボタンを出す | 選ばなければ出ない |
| 押すと NODE_RESIZED を出す | `to` が画像の元の大きさ (`naturalWidth` / `naturalHeight`) |
| 画像がまだ読めていなければ何もしない | 元の大きさが 0 の間は大きさを変えない |

happy-dom は画像を読まないので、元の大きさは `<img>` に直に与える。枠の分は配置が計算されないので 0 になる
(足し方は `graph/nodeFit.test.ts`)。
