# EditableLabelEdge テスト仕様

## 何をテストするか

`EditableLabelEdge` カスタム edge コンポーネントのインタラクション動作。

## なぜテストするか

- ダブルクリック→インライン編集→確定/キャンセルの状態遷移は UI の核心機能
- IME (日本語入力) の Enter 誤確定バグは発生しやすく, 回帰しやすい
- `setEdges` の呼び出し有無でビジネスロジック（永続化フロー）の正確性を担保する

## どのようにテストするか

`@testing-library/react` + `happy-dom` で DOM 環境を構築。
`@xyflow/react` を `mock.module()` でスタブ化し, `useReactFlow().setEdges` の呼び出しを検証。
`EdgeLabelRenderer` はポータルをバイパスして children を直接レンダリングするスタブに差し替える。

| テストケース | 検証内容 |
|---|---|
| ラベルを表示する | `label` が span として描画される |
| ラベルが空/未定義の場合は span を表示しない | 空の button が描画されるが textbox は現れない |
| ラベルをダブルクリックで編集モードに切り替わる | dblclick 後に textbox が出現し value が現在のラベル |
| ラベルなしでもボタンのダブルクリックで編集モードに切り替わる | 空ラベルでも button をクリックすれば編集できる |
| Enter で確定し setEdges を呼び出す | `setEdges` が 1 回呼ばれ, input が消える |
| Escape でキャンセルし setEdges を呼ばない | `setEdges` が呼ばれず, input が消える |
| onBlur で確定し setEdges を呼び出す | blur 時に `setEdges` が呼ばれ, input が消える |
| IME 変換中は Enter で確定しない | `compositionStart` 後の Enter は無視される |
| compositionEnd 後は Enter で確定できる | `compositionEnd` 後の Enter で `setEdges` が呼ばれる |

## 編集中の label (#478)

入力は label と同じく中央寄せにし、編集中は node よりも上に重ねる。左寄せで node の下に隠れ、打っている字が
見えないことが多かった。

## label の重なり順

label は `EdgeLabelRenderer` の別の層に描かれ、React Flow が線に付ける重なり順を持たない。そのため
group の中の edge の label が group の背景に隠れていた。この部品は端の node を `useInternalNode` で読み、
線と同じ重なり順 (`graph/edgeLabelZIndex.ts`、規則のテストはそちら) を label に付ける。ここでは
**計算した値が label の button に届くこと**だけを見る。`useInternalNode` はスタブにし、既定は未測定
(`undefined`) とする。

| テストケース | 検証内容 |
|---|---|
| group の中の node を繋ぐ edge の label は、線と同じ重なり順で group の上に出る | 端が `parentId` と `internals.z = 1` を持てば、button の `zIndex` が 1 |
| group の外どうしの edge の label は重なり順 0 | 端が未測定なら `zIndex` が 0 (今までどおり node の下) |

## 向かい合う辺 (#256)

端の接続点を持たない edge の向かい合う辺は、**この部品ではなく GraphEditor が接続点として渡す**
(`graph/facingSides.ts` の `withFacingHandles`、テストもそちら)。以前はこの部品が `useInternalNode` で
node を測って線の端だけをずらしていたが、付け替えのつかみ所は React Flow が別に描くので、線の端と
つかみ所がずれて付け替えられなかった (template-update 段 2 の実機の確認 W7)。この部品は渡された端を
そのまま使う。

## 自己ループ (#438)

始点と終点が同じ node の edge は、線の種類 (bezier・straight など) によらず `graph/selfLoop.ts` の弧で描く。
既定の線は node の裏に隠れて見えなかった。弧の形のテストは `selfLoop.test.ts` にあり、ここでは
**この部品が自己ループを見分けて弧に切り替えること**だけを見る。

| テスト | 確かめること |
|---|---|
| 自己ループは node の外を回る弧で描き、label もその弧の上に置く | `source === target` のとき、label の位置が差し替えた既定の線の (50, 50) ではなく `selfLoopPath` の弧の真ん中 |

## 別のプロセスで走らせる (#265)

`mock.module` はプロセス全体に効き、取り消せないので、このファイルは `*.mock-test.tsx` として他のテストと別の
プロセスで走らせる (`bun run test:mock`)。`@xyflow/react` は本物を再エクスポートして差分だけを替える — 名前が欠けると、
この部品が間接に読むモジュールの読み込みが壊れる (単独で走らせると `MarkerType` が見つからずに落ちていた)。

## 種類の名前を見る人の言語で出す (#356)

- **label は context (`KindLabelProvider`) の訳で出す**。context には edge であること・edge の property・元の label を
  渡す。訳すかどうか (種類の名前か、書き換えた label か) は shared の `displayKindLabel` が決める
  (`kindLocale.test.md`)。ここでは部品が context を通して描くことと、渡すものを固める

## 名前を変えたときの訳 (template-update D4 の後)

- **画面の言語の訳 (`label:ja`) があれば、label と一緒に書き換える**。template graph で edge の種類の名前を
  変えても、種の訳が残っていると表示は訳が勝つ。`EDGE_RELABELED` の `translation` に載せる (node の label と同じ、
  `renamedTranslation`)

## 種類の規則を外れた edge (template-update D5)

pull で template が変わり、既にある edge が種類の規則を外れたとき (種類が消された・端の組が許されなくなった)、
消しも置き換えもせず印で見せる (計画 K2、Q6 案 A)。判定は GraphEditor が `edgeViolationOf` で行い、
`EdgeViolationProvider` で渡す。

- **外れていれば線に印 (`data-edge-violation`、警告色の破線) を付け、hover で理由を出す** (線の当たり判定の
  path の `<title>`)。label の枠にも同じ理由を `title` で付ける — 線は細くて hover しにくい
- **外れていなければ印も理由も無い** (context の既定は「外れていない」)
