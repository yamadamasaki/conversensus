# links.test.ts

文書をまたぐ link (#348 M5、計画 `deepse/plans/refine-348-graph-to-markdown.md` §2.5)。`exportDocuments` を通して見る。

## 何を

- 本文の Deep Link (`https://…/#/v/<file>/<sheet>?n=<node>`):
  - node を書いた文書のアンカーへ (`b.md#n-<id>`)。同じ文書なら `#n-<id>` だけ
  - `n=` が無い、または表に無い node なら、その Sheet の文書へ
  - **そのまま残す**もの: 別の File、branch、過去の時点 (`at=`)、文書の無い Sheet、壊れた形、GitHub の permalink
- Sheet の参照の node: 題をその Sheet の文書への link に (同じ文書なら `#`)。文書の無い Sheet なら本文のまま
- metagraph の導出 node (`app.conversensus.derivedFromSheet`、Sheet そのもの) も同じく link に — metagraph の
  Sheet を目次の文書にすると、各 Sheet の文書へ飛べる (#433 の `index`)
- 関連の先が同じ Sheet の別の文書にだけあれば、その文書へ。両方にあれば今の文書を先に

## なぜ

- CSKG (#433) の観点をまたぐ参照 (toAbstraction・toComposition など) は、本文の Deep Link で書かれている。
  文書のサイトでは、アプリを開かずに文書の中で辿れなければ意味が薄い
- 読み替えてよいのは「この File の trunk の最新」を指すものだけである。branch や過去の時点を指す link を最新の
  文書へ読み替えると、書き手が指したものと違うものを見せてしまう。読み替えられないものは、アプリで開ける元の
  URL のまま残す方が正しい
- 変異で確かめた: branch と過去の時点の条件を外すと「そのまま残す」が落ちる

## どのように

- Deep Link の読み取り (`parseViewLink`) は id の形を検めるので、テストの File・Sheet・node は UUID の形にする
- 3 つの Sheet (文書 a・文書 b・文書の無い Sheet) の File を組み、書き出した markdown に link の文字列があるかを見る
