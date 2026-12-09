# markdownHeadless.test.ts

MCP の道具 `export_markdown` (#348 M4)。

## 何を

- File を同期し、start node ごとの文書を `outDir` に `<文書の名前>.md` として書き出す
- `outDir` が絶対 path でなければ断る

## なぜ

- #433 (CSKG を文書のサイトに出す) は、agent がこの道具でリリースごとに作り直す。PDS から読んだ File が、
  手元のファイルになるまでを一周させる (木と書き方の中身は `outline.test.ts`・`render.test.ts` が見る)
- 相対 path は agent の作業ディレクトリで行き先が変わる。思わぬ所へ書かないように断る

## どのように

- 偽の PDS の世界 (`createHeadlessWorld`) で alice が File を作り、start node (`markdown.document` を持つ node) と
  node を 1 つ書いて同期する。その Headless にこの module だけを載せた MCP server を in-memory でつなぐ
- 書き出す先は OS の一時ディレクトリに作り、テストごとに消す
