# #432 参加していない人が File を読むだけで開く — 計画

> issue #432 / 要求 `deepse/architecture/step4/cs-knowledge-graph.md` §その他。
> 目的は CS KnowledgeGraph を pds.conversensus.site で公開できるようにすること。
> 連合の「読む半分」だが、PDS をまたぐ読み取りは #342 と切り離せない (F4) ので、ここでは自分たちの PDS の中で完結させる。

## 0. 決めたこと (利用者, 2026-12-08)

| # | 問い | 決定 |
| --- | --- | --- |
| Q1 | 入口のリンクの形 | **今の Deep Link に `by=<DID>` を足す。**`#/v/<file>/<sheet>[/<branch>]?by=did:…`。リンクをコピーするとき、ログインしていれば自分の DID を載せる。手元にその File があれば今まで通り開き、無ければ `by` の DID を名簿の起点にして読むだけで開く |
| Q2 | 読む範囲と DID → PDS の解決 | **今は自分たちの PDS だけ。**ログインせずに PDS_URL を読む。DID → PDS の解決 (plc.directory を使うか) は #342 で決める → **#342 で外した** (各 repo を DID の PDS へ読みに行く、`refine-342-cross-pds.md` R5) |
| Q3 | 手元に保存するか | **その場限り (メモリ)。**一覧・検索・削除の伝播に混ぜない。オフラインでは開けない |
| Q4 | 最新に保つか | **開いた時に読むだけ。**firehose の合図もポーリングもしない。再読み込みで最新になる |

## 1. 調べたこと

🔵 = 事実、⚪ = そこからの帰結。

### F1: 読む部品は揃っていて、どれも書かない

🔵 `loadRoster({ fileId, seed, passes: 'converge' })` は名簿を **任意の DID を起点に** 収束するまで広げて読む。
起点は参加者の誰でもよい。
🔵 `collectParticipantBatches(fileId, participation, viewer, deps)` は名簿の参加者の repo から、
取り込んでよい batch (持ち主が書いた・参加期間の中・その File 宛) を集める。**書き込まない。**
引数の `viewer` は「自分の repo は別に読むので除く」ためだけに使う。
🔵 `getAgent()` はログインしていなければ PDS_URL への認証の無い Agent を返す。
`listRecords` は誰でも読める。

⚪ 読むだけの File は **名簿 → batch の収集 → projection** を、ローカル正典を通さずにメモリの中で組める。
参加者の同期 (`FileSession`) には入れない。

### F2: 読むだけの画面もほぼ揃っている

🔵 `GraphEditor` は `ReadOnlyProvider` の下では、書く操作 (node の追加・改名・依頼など) を出さない。
今は再参加の後の同期待ちに使っている。
🔵 `loadAddressSheet(address, fetchBatches)` はアドレスと op-log の読み口だけからシートを求める。
branch のアドレス・過去の時点 (`at=`) も扱える。
🔵 template は `resolveTemplates(refs, trunk, fileId)`、画像の持ち主は `collectBlobOrigins(batches)` で、
どちらも op-log から純関数で求まる。

⚪ 読むだけの画面は、**メモリの op-log を `fetchBatches` として渡す** だけで既存の projection と描画を使える。

### F3: 今の Deep Link は手元の File を前提にしている

🔵 `useViewLink` は File の一覧を読み終えてから、手元に無い File なら `onMissing` で
「その File はありません」と知らせる。
🔵 `parseViewHash` は知らない query を読み飛ばす。

⚪ `by` を足しても古い版は今まで通り開く (読むだけの画面は出ない)。`onMissing` の所で `by` があれば読むだけの画面へ回す。

### F4: PDS をまたぐ読み取りは #342 の範囲

🔵 名簿の畳み込みは、この PDS にいない DID の招待を無効とする (`buildLocalDidPredicate`, step2 の仕様)。
🔵 DID → PDS の解決は実装されていない。client の向け先は PDS_URL 1 つ。

⚪ DID → PDS を解決しても、他の PDS の参加者は名簿で落ちる。#432 では解決を入れない (Q2)。

## 2. 作るもの

### R1: リンクに `by` を載せる

- `viewLink.ts`: `parseViewLink(hash) → { address, by: Did | null } | null`、`viewHash(address, { by })`。
  `by` は DID の形 (`did:` で始まる) だけを受ける。`parseViewHash` は残す (アドレスだけ使う所のため)
- `useViewLink`: `onMissing(address, by)` に `by` を渡す
- App の「リンクをコピー」: ログインしていれば自分の DID を `by` に載せる。**URL の fragment に追随させて書く方には載せない**
  (見ている間に URL が変わり続けるのを避ける。載せるのはコピーするときだけ)

### R2: 公開の File を読む (`sync/readPublicFile.ts`)

- `readPublicFile({ fileId, seed }, deps) → PublicFile`
  - 名簿を `seed` から読む (`loadRoster`)。参加者がいなければ「読めない」
  - trunk の batch を集める (`collectParticipantBatches`、viewer は除かない)
  - op-log に File の削除 (`file.remove`) があれば「削除された」
  - branch の op-log は要るときに同じ名簿で集める (`fetchBatches(fileId)` を返す。結果はメモリに覚える)
- `collectParticipantBatches` の `viewer` を `Did | null` にする (null は誰も除かない)
- 単体テストは deps を差し替えて書く。名簿の起点・参加期間の外の batch が落ちること・読めない repo があっても残りで開くこと

### R3: 読むだけの画面 (`ReadOnlyFileView.tsx`)

- ヘッダ: File の名前、「読むだけ」の印、Sheet のタブ、閉じる
- 中身: `GraphEditor` を `ReadOnlyProvider value={true}` の下で描く。`onSheetChange`・`syncRecord` は何もしない。
  template と画像の持ち主は op-log から求める。graph node のダブルクリックでその Sheet へ移る
- 右に property を読むだけで出す (既存の `PropertyEditor` の readOnly)
- 競合・未読・依頼などの通知は出さない (この画面はそれらの仕組みにつながない)
- 読めないとき (名簿が空・PDS が答えない・削除された) は理由を出す

### R4: App に組み込む

- `onMissing(address, by)` で `by` があれば、読むだけの画面を開く。無ければ今まで通り知らせる
- ログインしていなくても、参加していない File でも開く。手元にある File は今まで通り
- 閉じると、いつもの画面に戻る。fragment は消す
- App 結合テスト (`readOnlyView.app-test.tsx`): alice の File を、ログインしていない人と、参加していない bob が開ける。
  書く操作が出ない。`by` の無いリンクは今まで通り「ありません」

### R5: 実機で確かめる

- 開発用 PDS: alice が File を作って bob を招き、リンクをコピー → ログインしていない窓と carol の窓で開く
- Safari でも開く (ログインせずに PDS を読むので、OAuth は通らない)
- 本番の CSKG はリリースの後に確かめる

## 3. やらないこと

- PDS をまたぐ読み取り、DID → PDS の解決 (#342)
- 読むだけの画面を最新に保つこと (Q4)
- 読むだけの画面からの「参加を頼む」
- 公開してよいかの印 (ATProto のレコードはもともと誰でも読める。リンクを渡すかどうかが公開の判断になる)
