# useEdgeContextMenu のテスト

## 何をテストするか

edge の右クリックのメニューから両端を書き換える 2 つの操作。

- **向きを入れ替える** (#480): 同じ edge の id のまま source と target を入れ替える event を 1 つ出す。人が決めた
  接続点は node に付いて入れ替わる。対象に 1 本でも template の種類の規則で逆向きにできない edge があれば出さない
- **接続点を自動にする** (#479): 決めた接続点を持つ edge にだけ、接続点の無い両端を書く event を出す。
  もう自動の edge だけなら出さない

## なぜテストするか

向きを変えるのに削除して作り直すと、property と、その edge を指す Deep Link が失われる。**同じ id の付け替え**で
あることが要点なので、event の形で固定する。

## どのようにテストするか

フックを直接呼び、`dispatch` に渡った event を見る。event を op にする所と畳み込みは `toUnified`・`project` の
テストが、画面の state への反映は `applyEvent` のテストが見る。
