# didResolver.test.ts

DID → PDS の解決 (#342 R1、計画 `deepse/plans/refine-342-cross-pds.md`)。#310 で client から
このパッケージへ移した (流れに繋ぐ先を決める部品なので)。

## 何を

- `didDocumentUrl`: DID から DID 文書の URL を作る。did:plc は plc.directory、did:web はホストの
  `/.well-known/did.json`。path 付きの did:web とほかの method は引かない
- `summarizeDidDocument`: DID 文書から PDS の向け先とハンドルの主張を読む
- `createDidResolver`: 期限付きのキャッシュ、同時の問い合わせの束ね、失敗を覚えないこと
- `pdsUrlsOf`: 参加者の DID たちから、流れに繋ぐ PDS の集合を作る。重複を除き、分からない DID は落とす

## なぜ

- 他の actor の repo はその actor の PDS にしか無く、自分の PDS は返さない。読む口の向け先がここで決まる
- **DID 文書は他人が書いたデータである。**どんな値でも投げないこと (性質: `fc.anything()`)、
  別の DID の文書・URL でない向け先 (`javascript:` など) を使わないことを見る。
  向け先をすり替えられると、他人の repo の代わりに偽の op-log を読まされる
- 引けなかったことを覚えると、plc.directory の一時的な失敗でその参加者の repo を期限まで読めなくなる
- 分からない DID を落とすのは、繋げないだけで壊れないからである。その人の書き込みは定期の取り直しが拾う
- 期限切れで引き直すのは、PDS の引っ越しに追いつく唯一の手段である (それ以上は範囲の外)

## どのように

- 本物の `fetch` は使わない。URL を記録し、応答を返す関数を渡す。時刻も渡して進める
- 性質のテストの生成器は `fc.anything()` (配列・入れ子・null・数値など何でも)。ここで見たいのは
  「形が違えば null を返し、例外を出さない」なので、広い生成器が合う
