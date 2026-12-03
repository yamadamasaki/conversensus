# edgeLabelZIndex のテスト

## 何を

edge の label に付ける重なり順が、React Flow が線 (svg) に付ける重なり順と同じになること。

## なぜ

React Flow は group の中の node に繋がる edge の線を group より上へ持ち上げる。一方、label は
`EdgeLabelRenderer` の別の層に描かれ、重なり順を持たない。そのため group の中の edge は、線は見えるのに
label が group の背景に隠れていた (CS KnowledgeGraph の Abstraction で見つかった)。

線の重なり順は edge の部品に渡されないので、`@xyflow/system` の `getElevatedEdgeZIndex` と同じ規則を
自前で計算している。**規則が React Flow とずれていないこと**がこのテストの主張である。

## どのように

端の node を `parentId`・`selected`・`internals.z` だけの値で作り、次を確かめる。

- group の外どうしは 0 (今までどおり node の下に描かれる)
- group の中の node に繋がれば、その node の重なり順まで上がる。片端だけでも、深い方に合わせる
- group の外の node の重なり順は、選ばれていなければ見ない
- 選んだ edge は 1000 上がる (`elevateEdgesOnSelect`、#410)。選んだ node に繋がる edge も持ち上がる
- `elevateOnSelect` が偽なら、選んでいても上げない
- 端の node がまだ測られていない (`useInternalNode` が `undefined`) ときは 0
