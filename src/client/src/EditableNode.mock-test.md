# EditableNode テスト仕様

## 何をテストするか

`EditableNode` カスタムノードコンポーネントのインタラクション動作。

## なぜテストするか

- ダブルクリック→インライン編集→確定/キャンセルの状態遷移は UI の核心機能
- textarea による複数行入力に変更したため、Enter キーの確定動作が排除された
- `setNodes` の呼び出し有無でビジネスロジック（永続化フロー）の正確性を担保する
- ghost (削除予定表示) は「もう存在しないノード」なので、そこからエッジを引けてしまうと
  存在しないノードを指すエッジ (孤児エッジ) が trunk へ載りうる (ANA-121)。
  React Flow で接続を止めるのは `connectable` / `isConnectable` であって `selectable` では
  ないため、**見た目は操作できなさそうなのに実は繋げる**という取り違えが起きやすい

## どのようにテストするか

`@testing-library/react` + `happy-dom` で DOM 環境を構築。
`@xyflow/react` を `mock.module()` でスタブ化し、`useReactFlow().setNodes` の呼び出しを検証。
`react-markdown` と `remark-gfm` もスタブ化して DOM テストを簡略化。スタブは受け取った props を記録するので、
本文の描き方 (`MARKDOWN_COMPONENTS` — 画像をリンクに、リンクを新しいタブで, #287) が渡ることはそこで見る。
部品そのものは `markdownComponents.test.tsx`。

`Handle` は **描画せず props を記録するスタブ**にしてある。接続可否は DOM のクラス名では
なく「`Handle` へ渡した `isConnectable`」で判定する — React Flow の内部実装 (クラス名) に
テストを縛らないためである。

| テストケース | 検証内容 |
|---|---|
| 内容を表示する | `data.content` が描画される |
| 内容が空なら編集促進テキストを表示する | 空のとき「ダブルクリックで編集」が表示される |
| ダブルクリックで編集モードに切り替わる | dblclick 後に textarea が出現し value が現在の内容 |
| onBlur で確定し setNodes を呼び出す | blur 時に `setNodes` が呼ばれ、textarea が消える |
| Escape でキャンセルし setNodes を呼ばない | `setNodes` が呼ばれず、textarea が消える |
| Enter キーは改行のみで確定しない | textarea の自然な動作として Enter は確定せず編集継続 |

### ghost (削除予定表示)

| テストケース | 検証内容 |
|---|---|
| ハンドルをすべて接続不可にする | ghost の全 `Handle` が `isConnectable={false}` を受け取る |
| ハンドル自体は消さない | 4 つのハンドル (top/bottom/left/right) が残る — ghost エッジの端点として座標が要る |
| 通常のノードのハンドルは接続可能なまま | 通常分岐の `Handle` に `isConnectable` を渡していない (ghost 対策が漏れていない) |
| ダブルクリックしても編集モードにならない | ghost 分岐は編集 UI を持たない (既存の振る舞いの回帰) |

### ラベル (Phase 5)

node の**ラベル**を出し、条件付きで編集させる。`content` (markdown の本文) と `label`
(ラベル) は別物で、P0 で語を分けた 2 つがここで初めて**同時に画面に出る**。

**編集できるかは 2 つに分かれる** (仕様 `template semantics`)。

| | ラベル | 編集 |
| --- | --- | --- |
| template の種別を持つ node | 種類名 (`主張` など) | **できない** (OnMutation) |
| その他の node | 自由 | **できる** (「自由に付け、変更することができる」) |

- **template の種別は `div`、その他は `button`**: 要素そのものを変える。変更できない
  ラベルを `button` にすると、**押せそうに見えて押せない要素**になる。
- **ラベルが無く選択もされていなければ何も出さない**: 常に出すと、ラベルを使わない
  普通のグラフが賑やかになる。
- **ラベルを持たない node には、選択中だけ付ける口を出す**: 「label」という破線の枠。
- **template の種別を持つ node では、選択中でも付ける口を出さない**: 既に種別があり、
  しかも変更できないので、足す口があってはいけない。
- **クリック 1 回で編集に入る**: 本文のダブルクリックと違うのは、これが
  「ラベルを付ける」と書かれた**明示的な口**だからである。加えて、ラベルの無い node では
  **選択中しか出ない**ので、ダブルクリックの途中で選択が外れると口ごと消えてしまう
  (実機で踏んだ)。
- **画面の言語の訳 (`label:ja`) があれば、label と一緒に書き換える**: template graph で種類の名前を変えた
  とき、種 (Toulmin など) の訳が残っていると、表示は訳が勝つので古い名前が出続ける。同じイベントの
  `translation` に載せ、1 つの batch で書いて 1 回で取り消せるようにする (`renamedTranslation`)
- **値が変わらなければ op-log に積まない**: 開いて閉じただけで op が飛ぶと、他の参加者に
  無意味な LWW 上書きが届く。

## 読み取り専用の画面 (step3 Phase 5)

`ReadOnlyProvider` の下 (merger の見るだけの pane、同期待ちの File) では、選択中でもラベルを付ける口を出さず、
あるラベルも編集の口 (button) ではなく div で出し、本文のダブルクリックでも編集に入らない。merger の見るだけの
pane は選択が連動するので、選択中にだけ出る「label」の口が、押しても何も起きない形で現れていた (実機で発覚)。

## label の口の置き場と差分の印 (visual language §8, #272, step4)

- **label の無い node を選ぶと、口は本文 (`[data-node-body]`) の外に出る。**v1.0.0 では選ぶと本文の中に
  「label」の口が現れ、本文が下へずれた (UI/UX review §2.4)。口は node の上辺の上に浮かせる
- **label があれば本文の中に置く。**選択で出たり消えたりしないので、ずれは起きない
- **metagraph の graph node は label `graph` (`GRAPH_NODE_LABEL`) を見せるが、編集の口にしない** (step4)。
  graph node とふつうの node を見分ける印である。label は content と同じく導出で保存しないので、変えても効かない。
  graph node であることは `DERIVED_FROM_SHEET_PROPERTY` を持つことで決まる。#258 では「label を付ける意味が無い」として
  口を出さなかったが、見分けにくさ (入門のドラフトで発覚) を受けて、決まった label を見せる方に変えた
- **差分の node には形の印 (`[data-diff-mark]`) を添える。**追加と変更は枠の色だけが違うので、色に頼らない区別が要る
  (visual language §1.3)。印の名前 (`aria-label`) で種類を見る

接続点を hover / 選択のときだけ出すこと・選択を外側の輪で示すことは CSS (`index.css`) が受け持ち、happy-dom では
検査できない。実機で見る。

## 別のプロセスで走らせる (#265)

`mock.module` はプロセス全体に効き、取り消せないので、このファイルは `*.mock-test.tsx` として他のテストと別の
プロセスで走らせる (`bun run test:mock`)。`@xyflow/react` は本物を再エクスポートして差分だけを替える — 名前が欠けると、
この部品が間接に読むモジュールの読み込みが壊れる (単独で走らせると `MarkerType` が見つからずに落ちていた)。

## graph node の名前を変える口 (#402)

graph node のダブルクリックは Sheet を開くので、名前 (本文) の変え方が「選んで Enter / F2」しか無く、見つけられなかった。

- **選んだときだけ「名前を変える」を出し、押すと本文の編集に入る**。選んでいないときは出さない (画面が騒がしくならない)
- **hover で開き方と名前の変え方を出す** (本文の枠の `title`)
- **読み取り専用の画面では出さない** (押しても何も起きない口を作らない)

## 参照の graph node (#347)

ふつうの sheet に置いた、同じ File の sheet を指す graph node。指す先は `app.conversensus.sheetRef` にある。

- **ダブルクリックで指す sheet を開き、名前を変える口を出す** (metagraph の graph node と同じ振る舞い)
- 🔴 **指す sheet が消えていれば、開かず、名前を変える口も出さず、消えたことを hover で出す**。開くと無い sheet の
  タブができ、改名は変える先が無い。消えたかどうかは context の `isVanished` (sheet の一覧で引く) で受け取る
- 🔴 **branch・merger の結果を見ている間 (`renamable: false`) は名前を変える口を出さない**。改名は trunk の sheet に
  直接書くので、branch の中の編集のつもりで trunk の名前が変わる
- 🔴 **本文は node に残る名前ではなく、指す sheet の今の名前 (`sheetNameOf`) を出す**。undo で戻した node は
  消したときの名前を持っていて、描き直しまで古い名前が出ていた

## fit (#440)

選んだ node の下に fit のボタンを出し、押すと本文がスクロール無しで全部見える黄金比の大きさへ
`NODE_RESIZED` を出す。手で大きさを変えたときと同じ event なので、undo できて親 group も広がる。
幅の探し方は `graph/nodeFit.test.ts` で見るので、ここでは**つなぎ**だけを見る。

| テスト | 確かめること |
|---|---|
| 選んだときだけ fit のボタンを出す | 選ばなければ出ない。読み取り専用の画面では選んでも出ない |
| 押すと NODE_RESIZED を出す | `from` は今の大きさ (`getNode` の `measured`)、`to` は計算した大きさ |
| すでにその大きさなら何も出さない | 変わらない event を op-log と undo に積まない |

happy-dom は配置を計算しない (高さが 0) ので、`to` は最も狭い幅 (80 × 50) になる。本物の本文の高さを
測る部分 (`frameMeasurer`) は実機で確かめる。`NodeToolbar` は React Flow の store を読むので、中身だけを描く
差し替えにしてある。

### つながり (#441)

fit と同じ node の下の帯 (`graph/NodeBottomBar.tsx`) に出る。ダイアログの中身は `graph/ConnectionsPanel.test.tsx` で見るので、
ここでは**ボタンを出す条件と口の呼び方**だけを見る。

| テスト | 確かめること |
|---|---|
| 開く口があれば、選んだときにボタンを出す | 口 (`NodeConnectionsContext`) が無い・選んでいないときは出ない。読み取り専用でも出る (読むだけの操作)。そのとき fit は出ない |
| 押すと、その node の id と押した所で口を呼ぶ | 開く node と、ダイアログを出す場所 (押した点の近く) を GraphEditor に伝える |
