# #342 異なる PDS の actor どうしで共同作業する — 計画

> issue #342。連合の「書く半分」。#432 (読むだけ) は自分たちの PDS の中で閉じた (`refine-432-read-only-view.md` F4)。
> ここで **DID → PDS の解決** と **名簿の規則** を変え、別の PDS のアカウントを招待し、一緒に書けるようにする。
> 前提は `project_federation_premise`: 小さなサーバ (数十人) がたくさん連合する。中央の中継に頼らず参加者の PDS へ直接行く。

## 0. 決めること

| # | 問い | 状態 |
| --- | --- | --- |
| Q1 | DID → PDS の解決をどこに頼むか | **ブラウザ (と headless) から直接引く。**did:plc は plc.directory、did:web は `/.well-known/did.json`。ログインと同じ経路で新しい依存は無い。did:web は相手が CORS を許すときだけ引ける (利用者, 2026-12-09) |
| Q2 | 名簿の規則 (`targetForeignPds`) をどう変えるか | **外す: どの PDS の DID も招待できる** (利用者, 2026-12-09) |
| Q3 | 流れの太い PDS (bsky.social など) の参加者の合図 | **量を測って落とす。**繋いで 1 分あたりのイベント数を測り、閾値を超えたらその PDS は切って遅いポーリングへ。相談の経緯は §4 (利用者, 2026-12-09) |
| Q4 | 開発環境 | **開発用 PDS を 2 台目 (:3001) として compose に足す** (利用者, 2026-12-09) |

## 1. 調べたこと

🔵 = 事実 (2026-12-09 に開発用 PDS 0.4.5009 で確かめた)、⚪ = そこからの帰結。

### F1: 書く側はもう PDS をまたげる

🔵 書くのは常に自分の repo で、送る前に自分の batch だけに絞っている (`filterBatchesForRemote`)。
🔵 OAuth のセッションは自分の PDS を `token.aud` から知り、`getAgent()` はそこへ書く (`oauthAuth.ts` `signedIn`)。
scope は `atproto transition:generic`。
🔵 ハンドル → DID の解決は自分たちの PDS に頼んでいる (`handleResolver: PDS_URL`)。開発用 PDS は
**他の PDS のハンドルも解決する** (`resolveHandle?handle=bsky.app` → DID)。
⚪ 別の PDS のアカウントでも、ログインして自分の repo へ書くところまでは今のままで通るはず。
実機で確かめるのは R0 (下記)。record は `app.conversensus.*` の lexicon で、相手の PDS が知らない lexicon を
受け付けるか (`validate` を付けていないか) も R0 で見る。

### F2: 読む側は「全員が自分の PDS にいる」前提で、他の repo を読めない

🔵 他の actor の repo を読む口はすべて `getAgent()` を通る — `listRecords` / `getRecord` (`collections.ts`)、
`getBlob` (`blob.ts`)、`describeRepo` (`identity.ts`)。向け先はログインしていれば自分の PDS、していなければ PDS_URL。
🔵 **PDS は自分がホストしていない repo を返さない** (`listRecords?repo=<bsky.app の DID>` → `Could not find repo`)。
🔵 開発用 PDS は DID の解決を持たない (`com.atproto.identity.resolveDid` / `resolveIdentity` →
`No service configured`。AppView へ代理するだけの口)。
🔵 plc.directory は `access-control-allow-origin: *` を返す。開発用・本番の PDS とも DID は plc.directory に
登録している (`PDS_DID_PLC_URL`)。
⚪ 読む口を **DID ごとに、その DID の PDS へ向ける** 必要がある (R1)。DID 文書は plc.directory から
ブラウザで直接引ける (Q1)。headless も `client/src/atproto` の同じ口を使うので、ここを直せば両方に効く。

### F3: 名簿は他の PDS の DID の招待を落とす

🔵 畳み込みは招待の対象が「この PDS に属する」ことを pre 条件にしている (`participation.ts` `targetForeignPds`)。
述語は畳む前に `describeRepo` の成否で作る (`buildLocalDidPredicate`)。仕様の根拠は `spec-step2.md` の
「特定の一つの PDS に属している…それ以外のアカウントの招待は無効とする (不特定の PDS → step 3)」。
🔵 招待の画面も事前に同じ判定をして「別の PDS のアカウント」と断る (`planInvitations.ts`)。
⚪ Q2 の決定で述語ごと外せる。畳み込みは同期のまま (ネットワークに依らない) なので決定論は変わらない。
⚪ 過去に `targetForeignPds` で落ちた招待は、畳み直すと有効になる。今の運用 (単一 PDS) では
落ちた招待は無いはずだが、R2 で本番の名簿を読んで確かめる。

### F4: 表示名 (ハンドル) も自分の PDS に頼っている

🔵 `handleLabels` は `describeRepo` でハンドルを引く。他の PDS の DID には答えが無い。
⚪ DID 文書の `alsoKnownAs` (`at://<handle>`) から引く。偽れるので、ハンドル → DID の逆引きが一致したものだけ出す
(atproto の双方向の確認)。一致しなければ DID を出す。

### F5: 合図 (firehose) は繋ぐ先を 1 つに固定している

🔵 `useLiveChannel` は `factory([PDS_URL])`。`atproto-live` の `LiveChannel` は `pdsUrls` を複数受け取れる (#310 段 1)。
⚪ 開いている File の参加者の DID を PDS に解決し、重複を除いて渡す (R4)。
⚪ `subscribeRepos` は **その PDS の全 repo** を流す。数十人の PDS なら細いが、bsky.social の PDS
(数十万の repo) に繋ぐと回線を食う (Q3)。

### F6: 画像

🔵 他の actor の画像は `getBlob(did, cid)` で、`fetch` (CORS) で取り blob URL にしている。`<img>` に PDS の URL を
直接書いていない。
⚪ COEP `require-corp` は no-cors の読み込みにだけ CORP を要求するので、CORS の `fetch` なら他の PDS の blob も
読めるはず。R1 で向け先を直した後、実機で確かめる (R0 と一緒)。

## 2. 作るもの

各 R は 1 コミット以上、テストと `.test.md` を添える。

- **R0 調べる (コードを書かない)**: 別の PDS (Q4 の 2 台目) のアカウントで OAuth ログインし、自分の repo に
  `app.conversensus.*` を書けるか、他の PDS の blob を COEP の下で読めるかを実機で確かめる
- **R1 DID → PDS の解決と、読む口の向け先**:
  - `atproto/didResolver.ts`: DID 文書を引き、`#atproto_pds` の `serviceEndpoint` とハンドルの候補を返す。
    did:plc は plc.directory、did:web は `https://<host>/.well-known/did.json`。結果はメモリに持つ (期限付き)
  - `getAgent()` を「自分の repo を書く Agent」と「DID の repo を読む Agent (`readerFor(did)`)」に分ける。
    読む Agent は認証無しで、その DID の PDS を向く。`collections.ts` / `blob.ts` / `rangeFetch` の
    他の repo を読む所を `readerFor` に替える
  - 解決できない DID は「その repo を読めない」として扱う (#432 の `unreadable` に載る)
- **R2 名簿の規則**: `targetForeignPds` の pre 条件を外す (Q2)。`buildLocalDidPredicate` /
  `isDidOnThisPds` を消し、`planInvitations` の「別の PDS」の仕分けを「DID が PDS に解決できない」に替える。
  `spec-step2.md` の該当文に step 4 で外したと注記する
- **R3 ハンドルの表示**: `handleLabels` を DID 文書 + 逆引きの確認に替える (F4)
- **R4 合図を参加者の PDS へ**: 開いている File の参加者の PDS の集合を `useLiveChannel` に渡す
- **R4b 流れの太い PDS を落とす** (Q3): `atproto-live` の接続ごとに 1 分あたりのイベント数を数え、閾値を超えたら
  その PDS を切って「太い」と覚え (端末のメモリ、期限付き)、その PDS の参加者は遅いポーリングで取る。
  閾値・ポーリングの間隔は名前付き定数にし、値は R0 で小さな PDS の実測を見て決める
- **R5 #432 の読むだけを PDS をまたいで**: `readPublicFile` は R1 の向け先で自然に他の PDS を読む。
  `refine-432-read-only-view.md` の Q2 の制限を外したと記す
- **R6 開発環境と手順**: 2 台目の開発用 PDS、`user-test-environment.md` に 2 台で試す手順を足す。
  App 結合テストの偽 PDS を 2 つに増やし、「別の PDS の人を招待し、互いの op が届く」を一周させる

## 2.1 進み具合 (2026-12-09)

| R | 状態 |
| --- | --- |
| R0 | **実機待ち** (利用者)。手順は `user-test-environment.md` §5.14 |
| R1 | 済。`didResolver.ts` (#310 で `src/atproto-live` へ移した)・`agentToRead` (client.ts)。偽の PLC (`testing/fakePlc.ts`) |
| R2 | 済。招待の入力に DID も入れられる (開発用の 2 台目の PDS のハンドルは 1 台目から引けないため) |
| R3 | 済。DID 文書の `alsoKnownAs` を自分たちの PDS で引き直して確かめる。開発環境では carol は DID で出る |
| R4・R4b | 済。数えるのは**合図にならなかったフレーム** (書き込みの量ではない)。上限 300/分、控えの期限 1 時間 |
| R5 | 済 (読む口が R1 で替わったので、コードは変えていない) |
| R6 | 済。2 台目の開発用 PDS (:3001, carol)、App 結合 `crossPds.app-test.tsx` |

## 3. 範囲の外

- PDS の引っ越し (DID の PDS が途中で変わる) への追随。解決の結果の期限切れで再解決するところまでは R1 でやる
- did:plc / did:web 以外の DID
- 招待の通知 (別の PDS の相手へ届ける手段)。今と同じく参加コードを人づてに渡す
- npm での配布 (#310 段 2、この後)
- 常駐の agent (headless) の流れは、自分の PDS (`--pds`) だけに繋いだまま。別の PDS の参加者の書き込みは
  遅いポーリングで拾う。読む口 (R1) は画面と共通なので、読むことはできる

## 4. 相談の記録

### Q1: 「中継」は relay のことか

違う。relay は **多くの PDS の firehose を 1 本に集めて配り直す** もの (#252 で採らなかった)。DID の解決とは別の役目である。
案 (b) で言ったのは、自分たちのサーバ (pds.conversensus.site の前の Caddy など) に **DID 文書を代わりに引く小さな口** を置くこと。

🔵 OAuth のログインは今もブラウザから plc.directory を引いている (`@atproto-labs/did-resolver` の既定、
did:web は `/.well-known/did.json`)。

| | (a) ブラウザから直接 | (b) 自分たちのサーバの口 |
| --- | --- | --- |
| 新しい依存 | 無い (ログインが既に plc.directory を引く) | 口を作って運用する。連合する各サーバにも同じ口が要る |
| 止まると | plc.directory が落ちれば解決できない。ただしその間は PDS もログインも同じく困る | 自分たちのサーバが落ちれば解決できない (plc.directory への依存も残る) |
| did:web | 相手のホストが CORS を許さなければ引けない | サーバ側で引くので CORS に縛られない |
| 誰に何が見えるか | plc.directory に、利用者の IP とどの DID を引いたかが見える | plc.directory にはサーバしか見えない。代わりに自分たちのサーバに見える |
| キャッシュ | 端末ごと | 利用者の間で共有できる |

### Q3: PDS の大小の見分け方、大きな PDS どうしでも起きるか

- **見分ける API は無い。**手段は 3 つ:
  1. 既知のホストの一覧 (`*.host.bsky.network` など)。簡単だが、知らない大きな PDS を見逃す
  2. `com.atproto.sync.listRepos` を数ページ読み、repo が N を超えたら大きいとみなす。問い合わせが増える
  3. **流れの量を測る**: 繋いでみて、1 分あたりのイベント数が閾値を超えたら切り、ポーリングへ落とす。
     困るのは repo の数ではなく回線の量なので、これが問題そのものを測る
- **大きな PDS どうしでも起きる。**問題は「誰と共同作業するか」ではなく **「どの PDS の流れに繋ぐか」** にある。
  参加者が 1 人でも大きな PDS にいれば、その File を開いた全員がその PDS の流れ全体を受ける。
  両方が大きな PDS にいれば、両方の流れを受ける。今の本番 (全員が小さな自前の PDS) では起きない
- 流れを絞る手段として Jetstream (DID と collection で絞れる) があるが、relay の後ろにある中央のサービスで、
  #252 の前提 (中央の中継に頼らない) と合わない。大きな PDS の参加者に限って使う、という折衷はありうる
