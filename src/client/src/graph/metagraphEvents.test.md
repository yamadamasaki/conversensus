# splitMetagraphEvent のテスト

## 何を

`splitMetagraphEvent` — metagraph 上で `GraphEditor` が dispatch しようとした event を、シートの操作
(`intents`) と残りのふつうの操作 (`rest`) に分ける (step3 Phase 4 S4-2)。

## なぜ

graph node は sheet の一覧から導くもので、node の op では変わらない (畳み込みが無視する)。読み替えを
誤ると、**消したつもりの graph node が次に開くと戻っている** (シートは消えていない)、名前を書き換えても
シートの名前が変わらない、が静かに起きる。逆に、ふつうの node の操作まで飲み込むと編集が消える。

シートの操作を `rest` に混ぜない理由: シートの削除は undo の積み上げに入れない (中身ごと消えるので戻せない)。

## どのように

graph node 1 つ (シートを指す) と、ふつうの node 1 つ。

- **graph node の削除はシートの削除になり、ふつうの node の削除は残る** (残りの node・layout から graph node を外す)
- **graph node だけの削除は、残りが無い**。edge が一緒なら edge は残る
- **graph node の本文の書き換えはシートの名前の変更になる**。前後の空白を落とし、空の名前にはしない
- **graph node の label・プロパティの変更は捨てる**。ふつうの node の操作はそのまま

### 参照の graph node (#347, `removesSheet: false`)

ふつうの sheet に置いた参照の graph node は、利用者が置いた「参照」であって sheet そのものではない。

- **削除は sheet を消さず、node の削除のまま流す**。ここで sheet を消すと、目次から 1 項目を外したつもりで中身ごと消える
- **改名は metagraph と同じく sheet の改名になる** (名前の正は sheet の 1 か所)
- **property の変更は流す** (metagraph では捨てる)。参照は利用者が置いた node なので property を持てる。MCP の `set_node_property` も書けるので、画面だけ捨てると両者で書ける範囲が食い違う
