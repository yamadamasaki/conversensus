# liveChannel.test.ts — conversensus の合図の鍵のテスト仕様

## 何を

`fileHintKeys` (firehose の commit 1 つから、書き込みのあった File を引く) を検証する (#252)。
流れに繋ぐ・合図を配る部品そのものは `@conversensus/atproto-live` が持ち (#310)、その試験は
`src/atproto-live/src/liveChannel.test.ts` にある。ここは conversensus が部品に入れる意味だけを見る。

## なぜ

- 合図は**グラフの op-log と判断ログ (名簿)** の書き込みだけ。どちらも File の受信を要る。ほかの collection
  (Bluesky の投稿・Folder など) で取りに行けば、無駄な往復になる
- 鍵は rkey の中の File の id。rkey の形でないもの (`parseBatchRkey` が読めないもの) は合図にしない

## どのように

- batch と judgment の書き込みが、それぞれの File の id になる
- `app.bsky.*`・Folder・形の違う rkey は何も返さない (同じ File の重なりを 1 つにするのは部品の側)
