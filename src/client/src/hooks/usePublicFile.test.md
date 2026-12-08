# usePublicFile / usePublicSheet のテスト

## 何をテストするか

読むだけの画面 (#432) の状態を持つ 2 つのフック。

- `usePublicFile`: 参加していない File を `readPublicFile` で 1 度読み、`loading` → `file` (File の名前と Sheet の
  一覧つき) / `notFound` / `deleted` / `failed` のどれかにする
- `usePublicSheet`: 読んだ op-log から、アドレスが指す Sheet を求める (`loadAddressSheet`)。アドレスを替えた直後は
  前の Sheet を見せずに `loading` にし、無い Sheet は `missing`

## なぜテストするか

- 読むだけの画面が利用者に出す理由 (見つからない・削除された・読めない) は、この状態の区別そのものである。
  名簿が読めないときに投げると画面ごと落ちる
- Sheet を替えた直後に前の Sheet の中身を新しい Sheet として描くと、`GraphEditor` が前の中身で seed される
- **アドレスは中身で比べる。**最初の実装は参照で比べていたので、描くたびに組み直したアドレスを渡すと求め直しが
  終わらず `loading` のままだった (このテストの「無い Sheet」の例で見つかった。呼び出しの式の中で `at(...)` を
  組んでいる)

## どのようにテストするか

- `readPublicFile` の deps (名簿と repo の読み) を fake にする。File は ALICE 1 人の op-log で組む: 名前「公開」、
  Sheet A (node 1 つ) と Sheet B
- `renderHook` で描き、非同期の読みは `waitFor` で待つ
- Sheet の切り替えは `rerender` でアドレスを替え、替えた直後の値が `loading` であることを見る
