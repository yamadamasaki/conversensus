# markdownHeadless.test.ts

MCP の道具 `export_markdown` (#348 M4)。

## 何を

- File を同期し、start node ごとの文書を `outDir` に `<文書の名前>.md` として書き出す
- 画像を `outDir/images/<CID>.png` に書き出し、文書から相対 path で指す。画像の下に残りの本文 (説明) を置く
- 取れない画像は書かずに、返事で `could not fetch image <path>` と言う。文書は書く
- `outDir` が絶対 path でなければ断る

## なぜ

- #433 (CSKG を文書のサイトに出す) は、agent がこの道具でリリースごとに作り直す。PDS から読んだ File が、
  手元のファイルになるまでを一周させる (木と書き方の中身は `outline.test.ts`・`render.test.ts` が見る)
- 相対 path は agent の作業ディレクトリで行き先が変わる。思わぬ所へ書かないように断る
- 取れない画像があると、文書の中の画像は壊れた link になる。黙ると、サイトに出てから気づく

## どのように

- 偽の PDS の世界 (`createHeadlessWorld`) で alice が File を作り、start node (`markdown.document` を持つ node) と
  node を 1 つ書いて同期する。その Headless にこの module だけを載せた MCP server を in-memory でつなぐ
- 書き出す先は OS の一時ディレクトリに作り、テストごとに消す
- 画像は `storeImage` で手元の store に置く (PNG の先頭 10 byte)。偽の PDS は `getBlob` を持たないので、
  PDS から取る経路は「取れない」側でだけ通る (どの store にも無い CID を property に書く)
