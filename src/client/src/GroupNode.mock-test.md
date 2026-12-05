# GroupNode.mock-test.tsx — テスト仕様

## 何をテストするか

`GroupNode` — グループ・ノードの見た目と、ダブルクリックの振り分け。
タイトルバーは内容の編集、本体はノード生成。

## なぜテストするか

ANA-107 S4 (設計 D5) で、本体のダブルクリックの意味を変えた。
以前はここで直接 markdown ノードの `NODE_ADDED` を dispatch していたため、
グループ内では markdown しか作れなかった (ANA-110)。今は pane と同じ
`NodeTypeMenu` を開き、種類が選ばれてから生成する。

「直接作らなくなった」ことは画面を見ても分かりにくい (メニューが一瞬で
閉じれば同じに見える) ので、**dispatch していないこと**を明示的に張る。

## どのようにテストするか

`@xyflow/react` と 2 つの context をモジュール単位でモックし、React Flow の
実体なしにコンポーネント単体をレンダリングする (`EditableNode.mock-test.tsx` と
同じ方式)。生成先コンテナがメニューに正しく渡るかを、モックした
`openNodeTypeMenu` の引数で見る。

### 観点ごとの意図

- **本体のダブルクリック**: `openNodeTypeMenu` が「クリックした画面座標」と
  「このグループの id」で呼ばれる。id を渡さない実装だと、選んだノードが
  グループの子にならずトップレベルに出てしまう。あわせて
  **その場では dispatch しない**ことを見る。
- **タイトルバーのダブルクリック**: メニューではなく内容の編集が始まる。
  同じ要素の中で意味が分かれるので、取り違えを固定する。
- **ghost 表示**: 差分表示の抜け殻ではノードを作らせない。

座標をコンテナ相対に直す処理は `hooks/useNodeTypeMenu.test.ts` が担当する。

## 別のプロセスで走らせる (#265)

`mock.module` はプロセス全体に効き、取り消せないので、このファイルは `*.mock-test.tsx` として他のテストと別の
プロセスで走らせる (`bun run test:mock`)。`@xyflow/react` は本物を再エクスポートして差分だけを替える — 名前が欠けると、
この部品が間接に読むモジュールの読み込みが壊れる (単独で走らせると `MarkerType` が見つからずに落ちていた)。

### label (#326)

markdown の node と同じ部品 (`graph/NodeLabel.tsx`) で LPG の label を描く。以前は group が label を描かず、
label の付いた group (入門 1 章の図) を描けなかった。

- **label を描き、押すと編集に入り、確定すると `NODE_LABEL_CHANGED` を出す**
- **template の種別の label は変更できない。**押せそうに見えて押せない要素にしないため、button ではなく div にする
  (仕様 OnMutation)
- **label の無い group は選択中だけ付ける口を出し、読み取り専用の画面では出さない。**常に出すと label を使わない
  グラフが賑やかになる。見るだけの pane では押しても何も起きない

### focus (#440)

選んだ group の下の帯 (`graph/NodeBottomBar.tsx`) に「focus」を出し、押すと group が画面いっぱいに入るよう拡大縮小する。

- **選んだときだけ出し、読み取り専用でも出す。**大きさも位置も変えない、見るだけの操作だから
- **押すと `fitView` を、その group だけ (`nodes: [{ id }]`) と余白 `FOCUS_PADDING` (15%) で呼ぶ。event は出さない。**
  graph を変えないので op-log にも undo にも積まない

`NodeToolbar` は React Flow の store を読むので中身だけを描き、`fitView` は mock で受ける。実際に拡大縮小される
ことは実機で見る。
