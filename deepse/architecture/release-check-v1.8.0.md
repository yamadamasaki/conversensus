# v1.8.0 を出した後の確認

> リリース手順 ([release-procedure.md](./release-procedure.md)) の「リリース確認」の手順書。
> 一般の確認 (ヘッダ・`client-metadata.json`・PDS の `_health`・`version.json`・`crossOriginIsolated`・OAuth) は
> [user-test-environment.md](../requirements/user-test-environment.md) §11.2 に従い、ここでは **v1.8.0 で変わった所**だけを確かめる。

本番は `https://app.conversensus.site/`。service worker が前の版を持っているので、**開いたら一度再読み込みしてから**見る
(右下に「新しい版があります」が出ていれば押す)。

v1.8.0 の要は **別の PDS の人と一緒に書けること** (#342)。開発では PDS 2 台で確かめた (§5.14) が、本番の別の PDS
(他人が運用するもの) とは、DID の解決・ハンドルの確かめ・COEP の下の画像・合図の流れのどれもが実機でしか分からない。

アカウントは 2 つ使う:

- **A**: 本番の PDS (`pds.conversensus.site`) のアカウント
- **X**: **別の PDS** のアカウント (例: `bsky.social` のアカウント)。別のブラウザ (またはプライベートウィンドウ) で開く

> ⚠️ X でログインすると、conversensus の記録 (File の op-log) が **X の PDS に書かれる**。ATProto の記録は公開なので、
> 確かめ用の File には人に見られて困ることを書かない。確かめた後は File を削除する (C10)。

## 1. 版の表示 (#456)

| # | 手順 | 期待 |
| --- | --- | --- |
| C1 | A で開き、左サイドバーのいちばん下を見る | `版 v1.8.0 (<commit>)`。commit は `https://app.conversensus.site/version.json` の `build` の `+` と `.` の間と同じ |

## 2. 別の PDS の人と一緒に書く (#342)

| # | 手順 | 期待 |
| --- | --- | --- |
| C2 | X の窓で「ATProto ログイン」に X の**ハンドル**を入れる | X の PDS (bsky.social など) の同意の画面に移り、同意すると戻ってログインしている |
| C3 | A で File を作り、参加者一覧に X の**ハンドル**を入れて参加依頼する。参加コードを写して X に渡す | 理由が出ずに「依頼中」になる |
| C4 | X で参加コードから参加し、File を開く | A の書いた node が見える (A の repo を本番の PDS から読む) |
| C5 | X で node を置く | A の画面に、開き直さずに届く (A の流れが X の PDS にも繋がっている) |
| C6 | A で node を書き換える | X の画面に届く |
| C7 | X で画像を drop する | A の画面に画像が出る (他の PDS の blob を COEP の下で読める。計画 F6) |
| C8 | A の参加者一覧を見る | X は **ハンドル**で出る (DID 文書の `alsoKnownAs` を確かめられた)。DID で出たら、ハンドルの確かめが本番で効いていない |

C4〜C6 で届かなければ、DevTools の Network で X の PDS への `getRecord`・`listRecords` と、`plc.directory` への要求
(DID ごとに 1 回、10 分は使い回す) を見る。

## 3. 読むだけの画面 (#432)

| # | 手順 | 期待 |
| --- | --- | --- |
| C9 | A で上の File を開き、header の「この view のリンクを写す」。**ログインしていない**プライベートウィンドウでそのリンクを開く | 「読むだけ」の画面で、A と X の node・X の画像が両方見える。編集はできない。閉じると、そのウィンドウの一覧には何も残らない |
| C10 | 確かめた File を A で削除する | X の一覧からも消える |
| C11 | 本番の CS KnowledgeGraph の Sheet のリンクを (A で写して) ログインしていない窓で開く | 読むだけで開ける。Sheet のタブで他の Sheet も見られる |

## 4. 文書のサイト

文書のサイトは、main に入った時点で出ている (リリースの手順の外)。

| # | 手順 | 期待 |
| --- | --- | --- |
| C12 | `https://docs.conversensus.site/cskg/` を開く | 目次から各 Sheet の文書に移れる。Composition などの図が出る |
| C13 | 入門の「グラフで対話する」を開く | 「参加していない人に見せる」の節と、読むだけの画面の図がある |

見つけたことは issue にする。C2〜C8 が満たされないときは、別の PDS の人との共同作業は本番では使えないと Release の
説明に書く (A どうしの共同作業は v1.7.0 と同じに動くので、版を戻すほどではない)。
