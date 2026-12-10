---
order: 6
---

# ATProto

<a id="n-2b9276b8-10fb-445d-b9eb-a6233627f1cc"></a>

## lexicon (app.conversensus.v2.*)

<a id="n-23f3dbb8-d850-4431-8ada-df6fa83a906e"></a>
**app.conversensus.v2.batch**

グラフの op-log。1 batch = 1 レコード。本文: id・fileId・actor・clock・seq・deps (と差分の基 depsBase)・timestamp・ops (JSON)・copyOf・mergedIn・sheetId・createdAt。
collection は repo 全体で 1 つなので、fileId を本文に必ず持つ。v1 (`app.conversensus.graph.*`) は読みも書きもしない (互換性を持たないと決めた)

<a id="n-54285839-71d8-4c90-8e87-fa4d6cc33382"></a>
**lexicon とレコード型**

- [lexicons/app/conversensus/v2/ (JSON)](https://github.com/yamadamasaki/conversensus/tree/v1.5.0/lexicons/app/conversensus/v2)
- [atproto/types.ts (NSID・レコード型)](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/client/src/atproto/types.ts)
- [batchRkey.ts (rkey)](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/client/src/atproto/batchRkey.ts)
- [batchMapper.ts・judgmentMapper.ts (レコード ⇄ batch)](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/client/src/atproto/batchMapper.ts)

<a id="n-098d76c6-c3ab-45b3-ad1a-4f4910fa987c"></a>
**Abstraction: 永続化されるもの**

- [Batch](abstraction.md#n-817a2a8a-2a93-46d9-8757-62b66b9479b8)
- [因果の点と deps](abstraction.md#n-39179a6d-5f5a-4550-bfba-b201669a7e9d)
- [判断ログ](abstraction.md#n-075e6018-181a-4662-bf48-44bf99fa7a4f)
- [Folder](abstraction.md#n-528a47a0-c081-40ca-84c2-a8383d2dc069)
- [通知 (Notice)](abstraction.md#n-b5a7d575-6374-4b8b-bf56-65a6007606f0)
- [Agent の宣言と裏付け](abstraction.md#n-43413b44-c3f1-449b-aa59-ba231e2953b9)

<a id="n-219f3885-c35f-4aae-8498-24e5b2efdd08"></a>
**app.conversensus.v2.judgment**

判断ログ (名簿)。batch と同じ形で sheetId を持たない (判断は File 単位)。clock と seq はグラフの op-log と同じ空間を共有する。rkey も同じスキーム (collection が違うので衝突しない) — 相手の repo から 1 File 分の名簿だけを prefix で取るため

- associates-with → [app.conversensus.v2.batch](#n-23f3dbb8-d850-4431-8ada-df6fa83a906e)
- refers-to → [lexicon とレコード型](#n-54285839-71d8-4c90-8e87-fa4d6cc33382)
- refers-to → [Abstraction: 永続化されるもの](#n-098d76c6-c3ab-45b3-ad1a-4f4910fa987c)

<a id="n-c1763a4a-efd5-41d4-8c8e-2d310dee3ce3"></a>
**batch の rkey**

`<fileId>~<actor の # を : にしたもの>~<seq を 12 桁ゼロ詰め>`
- fileId が先頭: 同じ File の rkey が辞書順で連続し、prefix で範囲取得できる
- 点 (actor, seq) で一意: batchId は rkey に入れず本文に持つ
- 決定論的: 同じ batch は必ず同じ rkey → putRecord がべき等 (再送してよい)

- refers-to → [lexicon とレコード型](#n-54285839-71d8-4c90-8e87-fa4d6cc33382)

<a id="n-bf0d601b-4087-428a-89bd-398925dc539b"></a>
**app.conversensus.v2.folder / filePlacement / noticeDismissal**

actor 固有の state で、**自分の repo だけを読む**。
- folder: 1 Folder 1 レコード (rkey = FolderId)
- filePlacement: File の置き場。1 File 1 レコード (rkey = FileId)
- noticeDismissal: 閉じた通知。足すだけの集合。rkey = `<fileId>~<鍵の SHA-256>` (鍵は rkey に使えない文字を含むので本文に持つ)

- refers-to → [lexicon とレコード型](#n-54285839-71d8-4c90-8e87-fa4d6cc33382)
- refers-to → [Abstraction: 永続化されるもの](#n-098d76c6-c3ab-45b3-ad1a-4f4910fa987c)

<a id="n-564df7ec-49ed-4fec-9ce1-fb4ba86d5f68"></a>
**app.conversensus.v2.agentProfile / operatedAgent**

- agentProfile: agent の宣言。agent の repo に 1 つ (rkey = `self`)。operator・model・説明
- operatedAgent: operator の裏付け。operator の repo に、自分の agent 1 つにつき 1 つ (rkey = agent の DID)
裏付けは宣言が指す operator の repo からだけ読む

- refers-to → [lexicon とレコード型](#n-54285839-71d8-4c90-8e87-fa4d6cc33382)
- refers-to → [Abstraction: 永続化されるもの](#n-098d76c6-c3ab-45b3-ad1a-4f4910fa987c)

<a id="n-4a9b7530-5d9b-48b6-8b0e-166cc6993d9a"></a>

## 認証と identity

<a id="n-16ce89f6-8185-48d0-ad47-b0186c41aee1"></a>
**ATProto OAuth (ブラウザ)**

scope は `atproto transition:generic` (自分の repo に書くため)。
- 本番: client metadata を配信元の `/client-metadata.json` から読む (client_id = その URL)
- 開発: loopback client。戻り先は `http://127.0.0.1:<port>/` (`localhost` で開くと origin が変わり、保存領域も別になる)
handle の解決は自分たちの PDS に頼む (Bluesky の公開サービスに handle と IP を渡さない)

- triggers → [handle を入れてログインする](#n-915427a5-8f24-4a0a-b21f-b2e2d6f3bbbf)
- triggers → [起動 / 同意から戻る](#n-1df21e04-a571-4f01-bd81-d43dab77811d)
- is-part-of → [認証の口 (AuthBackend)](#n-978e788d-edb7-4e78-9cfb-abb5012ded90)

<a id="n-d77ae1ad-fcfd-4700-b680-7c78f8cbb74f"></a>
**認証と identity**

- [auth.ts (認証の口)](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/client/src/atproto/auth.ts)
- [client.ts (窓口)](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/client/src/atproto/client.ts)
- [oauthAuth.ts (ブラウザの OAuth)](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/client/src/atproto/oauthAuth.ts)
- [passwordAuth.ts (app password・テスト)](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/client/src/atproto/passwordAuth.ts)
- [headless/oauthLoopback.ts (loopback client)](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/headless/src/oauthLoopback.ts)
- [identity.ts (handle と DID・所属)](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/client/src/atproto/identity.ts)

<a id="n-52bfdcf5-bbf1-46a1-bc63-3fc220d3abfb"></a>
**Abstraction: actor / identity**

- [ログイン](abstraction.md#n-3c2f05d5-2a81-4330-8908-8d2d6ddc00b5)
- [DID](abstraction.md#n-090285f3-b967-4210-aac8-365e052dca4a)
- [Actor](abstraction.md#n-b21bc598-988a-4507-9a83-9a9f5896886e)
- [Agent](abstraction.md#n-9333e231-95fa-4762-b61a-f923795f9bf6)
- [名簿 (roster)](abstraction.md#n-cb2f4f17-4d35-40b8-83a1-3ad780f0863b)

<a id="n-915427a5-8f24-4a0a-b21f-b2e2d6f3bbbf"></a>
**handle を入れてログインする**

- invokes → [signIn](#n-87eebaec-9e90-4a3b-ae38-ac84c1289692)

<a id="n-87eebaec-9e90-4a3b-ae38-ac84c1289692"></a>
**signIn**

PDS の同意画面へ移る (ここには戻らない)。同意すると戻り先で開き直し、次の「セッションを戻す」が受ける

- affects → [ATProto OAuth (ブラウザ)](#n-16ce89f6-8185-48d0-ad47-b0186c41aee1)

<a id="n-1df21e04-a571-4f01-bd81-d43dab77811d"></a>
**起動 / 同意から戻る**

- invokes → [セッションを戻す (resume)](#n-9ae4c28b-f58b-4698-bb34-b23acf6248c6)

<a id="n-9ae4c28b-f58b-4698-bb34-b23acf6248c6"></a>
**セッションを戻す (resume)**

OAuth client の `init` を 1 回だけ呼ぶ (StrictMode で 2 回 mount されても)。開発で `localhost` から開いたときは戻さない

- returns → [SignedIn](#n-7038704d-568d-4396-8cc8-2201c7cb74a5)
- affects → [ATProto OAuth (ブラウザ)](#n-16ce89f6-8185-48d0-ad47-b0186c41aee1)

<a id="n-7038704d-568d-4396-8cc8-2201c7cb74a5"></a>
**SignedIn**

agent (XRPC の窓口)・session (DID を含む)・自分の PDS の URL

<a id="n-978e788d-edb7-4e78-9cfb-abb5012ded90"></a>
**認証の口 (AuthBackend)**

`client.ts` の窓口 (getAgent・currentDid・login・resumeSession・logout) は形を変えず、中身を使う側が `setAuthBackend` で入れる:
- ブラウザ: OAuth
- headless: OAuth の loopback client か app password
- App 結合テスト: 偽の PDS にパスワード
ブラウザの OAuth の部品は headless でも読む `client.ts` から import しない

- refers-to → [認証と identity](#n-d77ae1ad-fcfd-4700-b680-7c78f8cbb74f)

<a id="n-189058d4-74b0-4347-bcdb-2eb63b8a5a37"></a>
**headless の認証**

- OAuth の loopback client: `http://127.0.0.1:<port>/callback` を開き、ブラウザで一度だけ同意する (`gh auth login` の形)。public client なのでセッションは最長 2 週間。DPoP の秘密鍵を含むセッションは置き場所の JSON (持ち主だけが読める)
- app password (`com.atproto.server.createSession`): 常駐の agent 用。取り消すまで失効しない

- is-part-of → [認証の口 (AuthBackend)](#n-978e788d-edb7-4e78-9cfb-abb5012ded90)
- refers-to → [認証と identity](#n-d77ae1ad-fcfd-4700-b680-7c78f8cbb74f)
- refers-to → [Abstraction: actor / identity](#n-52bfdcf5-bbf1-46a1-bc63-3fc220d3abfb)

<a id="n-0f6d84ee-e144-4180-8712-10968a2fb23b"></a>
**参加依頼の相手の handle を入れる**

- invokes → [handle → DID](#n-6328f90c-754a-462b-822d-6630eee34e67)

<a id="n-6328f90c-754a-462b-822d-6630eee34e67"></a>
**handle → DID**

`com.atproto.identity.resolveHandle` を自分たちの PDS に問う。解決できなければ null

- returns → [**DID** (`did:plc:…`)](#n-5bbd2251-ab4c-44b2-b638-0b9307549720)

<a id="n-5bbd2251-ab4c-44b2-b638-0b9307549720"></a>
**DID** (`did:plc:…`)

<a id="n-419de731-6b9e-4727-9b33-84d04794adad"></a>
**identity の解決**

UI の入力はハンドル名だが、参加コードと名簿に載るのは DID (ハンドルは付け替えられる)。`describeRepo` の結果は DID ごとに覚える

- associates-with → [ATProto OAuth (ブラウザ)](#n-16ce89f6-8185-48d0-ad47-b0186c41aee1)
- triggers → [参加依頼の相手の handle を入れる](#n-0f6d84ee-e144-4180-8712-10968a2fb23b)
- triggers → [名簿を畳む前](#n-19a82ea7-756a-4eac-b99f-873ab8c9bb74)
- refers-to → [認証と identity](#n-d77ae1ad-fcfd-4700-b680-7c78f8cbb74f)
- refers-to → [Abstraction: actor / identity](#n-52bfdcf5-bbf1-46a1-bc63-3fc220d3abfb)

<a id="n-19a82ea7-756a-4eac-b99f-873ab8c9bb74"></a>
**名簿を畳む前**

- invokes → [この PDS の DID か](#n-b6b95ad9-34cd-4ddc-9916-db22564f0670)

<a id="n-b6b95ad9-34cd-4ddc-9916-db22564f0670"></a>
**この PDS の DID か**

`com.atproto.repo.describeRepo` が答えればこの PDS に属する (DID の書式からは判定できない。他 PDS の実在の DID も RepoNotFound になる)。名簿を畳む**前に**まとめて解決し、確定した答えだけを畳み込みに渡す (決定論を保つため)。解決できなければ「属さない」として落とす

- returns → [**isLocalDid** (同期の述語)](#n-6ae45eb6-d1b0-40e4-a589-79403992dc08)

<a id="n-6ae45eb6-d1b0-40e4-a589-79403992dc08"></a>
**isLocalDid** (同期の述語)

<a id="n-948b3b5b-bdca-437d-810f-74fbc8c38928"></a>

## レコードの読み書き

<a id="n-42a5f997-5681-4192-98a4-e9470778edcf"></a>
**送信 (自分の repo へ)**

書き込みは 2 系統に配る: 手元の正典 (待つ。編集の唯一の成功条件) と remote の再送キュー (待たない)。PDS が落ちていても編集も undo も途切れない。
キューに積む前に落とすもの: presentation の op (端末だけ)・他の actor が書いた batch (自分の repo には自分の batch だけ)

- triggers → [batch が手元の正典に載る](#n-8832dfb1-d6ad-477a-98dc-4f76f6234a4d)
- associates-with → [同期のサイクル (File ごと)](#n-8598f8ee-5b78-4875-bbef-a701403ef692)

<a id="n-18ebc7d7-6cec-40a0-958d-6e04ea82a979"></a>
**レコードの読み書き**

- [fanoutSyncProvider.ts (2 系統へ配る)](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/client/src/atproto/fanoutSyncProvider.ts)
- [remoteSyncQueue.ts・remoteFilter.ts (再送キュー・落とすもの)](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/client/src/atproto/remoteSyncQueue.ts)
- [atprotoSyncProvider.ts (putRecord・範囲取得・列挙)](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/client/src/atproto/atprotoSyncProvider.ts)
- [rangeFetch.ts (prefix の範囲取得)](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/client/src/atproto/rangeFetch.ts)
- [depsDelta.ts (deps の差分)](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/client/src/atproto/depsDelta.ts)
- [sync/fileSession.ts (同期のサイクル)](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/client/src/sync/fileSession.ts)
- [sync/receiveRemoteBatches.ts・receiveParticipantBatches.ts (受信)](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/client/src/sync/receiveParticipantBatches.ts)
- [remoteBatchChecks.ts (検査)](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/client/src/atproto/remoteBatchChecks.ts)
- [sync/discoverRemoteFiles.ts (File の発見)](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/client/src/sync/discoverRemoteFiles.ts)
- [folderRemote.ts (Folder・置き場)](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/client/src/atproto/folderRemote.ts)

<a id="n-9a4fc5bf-566c-4262-b91a-b241c7e44e97"></a>
**Abstraction: 同期**

- [op-log](abstraction.md#n-e8f97b97-6e04-4d97-9705-873d751c01c3)
- [因果の点と deps](abstraction.md#n-39179a6d-5f5a-4550-bfba-b201669a7e9d)
- [受信](abstraction.md#n-50026d89-8b0a-473a-99dd-6cdca9e23de4)
- [期間外の batch を落とす](abstraction.md#n-97eeb13d-1dd7-44a3-89d4-b57bd341953b)
- [Style (同期しない)](abstraction.md#n-e1ccd2ae-3766-43f5-a17d-fd319b616cff)
- [File の削除](abstraction.md#n-b905203f-9c35-4c6b-ae01-bf525974c562)
- [Folder](abstraction.md#n-528a47a0-c081-40ca-84c2-a8383d2dc069)

<a id="n-8832dfb1-d6ad-477a-98dc-4f76f6234a4d"></a>
**batch が手元の正典に載る**

- invokes → [batch を putRecord](#n-7ec1df8f-1350-4537-9281-5a9c407afd58)
- invokes → [deps を差分にする](#n-9a93fe8c-812f-44bb-8878-1ca5d517bd14)
- invokes → [batch を送る前に blob を上げる (uploadBlob)](#n-fa604807-8ac0-4a17-95ea-ef74cacdb4f2)

<a id="n-7ec1df8f-1350-4537-9281-5a9c407afd58"></a>
**batch を putRecord**

`com.atproto.repo.putRecord` (collection = batch、rkey = 点から決まる)。rkey が決定論的なので、送れたか分からないものを送り直してよい。成功したらキューから除き、失敗したら残す (捨てない)

- changes → [未送信のキュー](#n-9597209a-2904-4da9-a41b-c041ff646e3d)
- affects → [送信 (自分の repo へ)](#n-42a5f997-5681-4192-98a4-e9470778edcf)

<a id="n-9597209a-2904-4da9-a41b-c041ff646e3d"></a>
**未送信のキュー**

送れていない batch。画面に「クラウド未同期: N 件」として出る

<a id="n-9a93fe8c-812f-44bb-8878-1ca5d517bd14"></a>
**deps を差分にする**

同じ File の、同じ actor のこの端末が送れた前の batch を基 (depsBase) に、基より大きい項目だけを送る。deps は増えるだけなので、受け手は actor ごとに seq の順に畳んで全体に戻せる。手元の正典と因果の判定は全体のまま

- returns → [差分の deps と depsBase](#n-dfb00ba4-7af8-48c7-82a0-9fab3fd0ff0f)

<a id="n-dfb00ba4-7af8-48c7-82a0-9fab3fd0ff0f"></a>
**差分の deps と depsBase**

<a id="n-8598f8ee-5b78-4875-bbef-a701403ef692"></a>
**同期のサイクル (File ごと)**

開いている File 1 つにつき 1 つ。送信の catch-up (remote に無い手元の batch を積み直す) と受信を、この順で回す: 自分の repo (別の端末の分) → 名簿 (判断ログ) → 参加者の repo。名簿が先 — 誰の repo を、いつからいつまで読むかは名簿しか答えられない

- triggers → [開いた・定期・再接続 (online)・可視に戻った・別のタブの書き込み・firehose の合図](#n-1478df21-ae11-4b2f-a24c-980b4b170890)
- associates-with → [app.conversensus.v2.batch](#n-23f3dbb8-d850-4431-8ada-df6fa83a906e)
- associates-with → [app.conversensus.v2.judgment](#n-219f3885-c35f-4aae-8498-24e5b2efdd08)
- associates-with → [identity の解決](#n-419de731-6b9e-4727-9b33-84d04794adad)
- refers-to → [レコードの読み書き](#n-18ebc7d7-6cec-40a0-958d-6e04ea82a979)
- refers-to → [Abstraction: 同期](#n-9a4fc5bf-566c-4262-b91a-b241c7e44e97)

<a id="n-1478df21-ae11-4b2f-a24c-980b4b170890"></a>
**開いた・定期・再接続 (online)・可視に戻った・別のタブの書き込み・firehose の合図**

- invokes → [1 File 分を範囲取得する](#n-142aae7f-c608-4a8a-b5ee-ccb6c7c73f7d)
- invokes → [検査して取り込む](#n-6bb44f15-19d8-4fc0-b42b-63c3e8fba8cf)
- invokes → [batch を putRecord](#n-7ec1df8f-1350-4537-9281-5a9c407afd58)

<a id="n-142aae7f-c608-4a8a-b5ee-ccb6c7c73f7d"></a>
**1 File 分を範囲取得する**

`com.atproto.repo.listRecords` の cursor だけを使い、rkey が `<fileId>~` で始まるものだけを読む。相手の repo は自分のより大きいのが普通なので、全部は読まない

- returns → [batch レコードの列](#n-3dde905b-e389-49d9-94a8-a6f34ec05083)

<a id="n-3dde905b-e389-49d9-94a8-a6f34ec05083"></a>
**batch レコードの列**

<a id="n-0d82d881-71f6-4732-9137-ae0f960bef63"></a>
**File の発見**

自分の repo にある File を列挙し (1 File 1 リクエスト・各 1 レコード)、手元に無いものだけを取得して作る。受信した genesis がそのまま File の起源になる。列挙の 1 レコードで削除済み (tombstone) かも分かる

- associates-with → [同期のサイクル (File ごと)](#n-8598f8ee-5b78-4875-bbef-a701403ef692)
- refers-to → [レコードの読み書き](#n-18ebc7d7-6cec-40a0-958d-6e04ea82a979)
- refers-to → [Abstraction: 同期](#n-9a4fc5bf-566c-4262-b91a-b241c7e44e97)

<a id="n-6bb44f15-19d8-4fc0-b42b-63c3e8fba8cf"></a>
**検査して取り込む**

- 本文の (fileId, actor, seq) が rkey と食い違えば読まない (本文が権威、rkey は索引)
- 語彙と clock の上限に合わないものは読まない
- 参加期間の外の batch を落とす (取り込む**前に**)
- 手元に無いものだけを追記 (べき等)。送信のキューは通さない (送り返さない)。自分の clock を観測で進める

- affects → [同期のサイクル (File ごと)](#n-8598f8ee-5b78-4875-bbef-a701403ef692)

<a id="n-00b5adea-83ac-49c6-a522-fe3ab4dcf3b6"></a>
**actor 固有の state の読み書き**

Folder・File の置き場・閉じた通知は自分の repo にだけ書き、自分の repo だけを読む。Folder と置き場は再送キューを通さず、項目ごとの最新値を送る (送れなかったものは写しが持ち続けて次に送り直す)。壊れたレコードは数えて警告し、読み飛ばす

- associates-with → [app.conversensus.v2.folder / filePlacement / noticeDismissal](#n-bf0d601b-4087-428a-89bd-398925dc539b)
- refers-to → [レコードの読み書き](#n-18ebc7d7-6cec-40a0-958d-6e04ea82a979)
- refers-to → [Abstraction: 同期](#n-9a4fc5bf-566c-4262-b91a-b241c7e44e97)

<a id="n-894041f9-1658-48e9-9e24-e1268565b96f"></a>

## firehose (ライブ同期の合図)

<a id="n-0f6b2067-827a-4911-b393-dd32147e6beb"></a>
**PDS の firehose (com.atproto.sync.subscribeRepos)**

参加者の PDS へ直接 WebSocket で繋ぐ (wss、cursor は付けない — 今から先だけ)。リレーや Jetstream は使わない: 小さなサーバがたくさん連合する前提で、全ネットワークを 1 か所に集めて配り直す形はそれと向きが逆。
PDS の全員の書き込みが record の中身ごと流れるので、絞り込みはこちらでしかできない

- triggers → [フレームが届く](#n-3ca70c9a-d525-4301-8829-1fe17a600d7f)
- triggers → [可視・回線の変化 (visibilitychange・online・offline)](#n-d1a36c19-5de3-49db-9433-4087d3cbd266)
- refers-to → [Abstraction: 同期](#n-9a4fc5bf-566c-4262-b91a-b241c7e44e97)

<a id="n-80b50ffd-82c5-4a32-92ec-b42383973b5e"></a>
**firehose**

- [atproto/firehose.ts (フレームを解く)](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/client/src/atproto/firehose.ts)
- [sync/liveChannel.ts (合図を配る・繋ぎ直し)](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/client/src/sync/liveChannel.ts)
- [config.ts (ポーリングの間隔)](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/client/src/config.ts)
- [headless resident/watch.ts (常駐の契機)](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/headless/src/resident/watch.ts)
- [headless resident/liveSocket.ts](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/headless/src/resident/liveSocket.ts)

<a id="n-3ca70c9a-d525-4301-8829-1fe17a600d7f"></a>
**フレームが届く**

- invokes → [フレームを解く](#n-0406d1d3-53bb-4de1-91c4-d87e2a0c9cdf)
- invokes → [合図を配る](#n-8be0e8f7-38fb-46aa-ae4f-9f802baaa585)

<a id="n-0406d1d3-53bb-4de1-91c4-d87e2a0c9cdf"></a>
**フレームを解く**

DAG-CBOR の値 2 つ (ヘッダ `{op, t}` と本文)。commit の `repo` (DID) と `ops[].path` (`<collection>/<rkey>`) だけを読み、record の中身 (blocks の CAR) は解かない。commit でないもの (#identity・#account・#sync・#info・エラー) や崩れた形は null (投げない)

<a id="n-8be0e8f7-38fb-46aa-ae4f-9f802baaa585"></a>
**合図を配る**

collection が batch か judgment のもの (どちらも File の受信を要る) を、rkey の中の fileId で絞って配る。DID では絞らない — 参加者でない人の書き込みで合図が来ても、受信の検査が取り込まないので、名簿をここに持ち込まない

- returns → [合図 (LiveSignal)](#n-5c746dae-6fd3-43c8-9b69-48597c240816)
- affects → [同期のサイクル (File ごと)](#n-8598f8ee-5b78-4875-bbef-a701403ef692)

<a id="n-5c746dae-6fd3-43c8-9b69-48597c240816"></a>
**合図 (LiveSignal)**

`fileId`: その File に書き込みがあった。`null`: 取りこぼしたかもしれない (繋がった・切れたときに出す。繋がるまでの間の書き込みは流れに載らない)。**中身は載せない** — 中身はいつもの受信の経路 (listRecords と検査) で取る

<a id="n-1e8c13f2-7fc3-482d-a962-3d2e0116877c"></a>
**流れへの接続**

ブラウザは画面が見えていて回線があるときだけ繋ぐ (細いネットワークで無駄に受けない)。常駐の agent はいつも繋ぐ (合図を待つのが仕事)

- has-a → [繋がっている](#n-0f344e75-a85e-4a26-b637-cc0cbe49da99)
- has-a → [切れている (背後のタブ・オフライン・失敗)](#n-9dbc927a-6d10-44c5-a555-eb81d51b8de4)
- has-a → [可視・回線の変化 (visibilitychange・online・offline)](#n-d1a36c19-5de3-49db-9433-4087d3cbd266)
- has-a → [繋ぐ / 切る](#n-4ef788c1-661d-46e1-b439-5c2687fb6e31)
- 図 → [流れへの接続 (状態遷移)](#n-7ecc5088-e790-44f8-8771-3d033f44abcf)

<a id="n-d1a36c19-5de3-49db-9433-4087d3cbd266"></a>
**可視・回線の変化 (visibilitychange・online・offline)**

- invokes → [繋ぐ / 切る](#n-4ef788c1-661d-46e1-b439-5c2687fb6e31)

<a id="n-0f344e75-a85e-4a26-b637-cc0cbe49da99"></a>
**繋がっている**

定期の同期は 5 分ごとに延ばす (合図が主、ポーリングは抜けを拾うだけ)

<a id="n-7ecc5088-e790-44f8-8771-3d033f44abcf"></a>
![流れへの接続 (状態遷移)](images/bafkreigwei4bgkybs35thbcfyvkf4ll7ozfpwto6wb3paln4xqfo3zmdkq.png)

<a id="n-4ef788c1-661d-46e1-b439-5c2687fb6e31"></a>
**繋ぐ / 切る**

- affects → [PDS の firehose (com.atproto.sync.subscribeRepos)](#n-0f6b2067-827a-4911-b393-dd32147e6beb)

<a id="n-9dbc927a-6d10-44c5-a555-eb81d51b8de4"></a>
**切れている (背後のタブ・オフライン・失敗)**

定期の同期は 30 秒ごと。失敗で切れたら間隔を延ばしながら繋ぎ直す (1 秒から倍々、上限 60 秒。繋がったら最初に戻す)

<a id="n-1fbde958-54da-4a5c-a6b9-19e8b18e2463"></a>
**常駐の agent の同期の契機**

始めたとき (参加している File を見つけて全部)・合図 (知らない File の合図なら見つけ直す、null なら全部)・遅いポーリング。同期は 1 本ずつ回し、溜まった契機はまとめる。同期の後に、届いた依頼を探す

- associates-with → [PDS の firehose (com.atproto.sync.subscribeRepos)](#n-0f6b2067-827a-4911-b393-dd32147e6beb)
- associates-with → [同期のサイクル (File ごと)](#n-8598f8ee-5b78-4875-bbef-a701403ef692)
- refers-to → [firehose](#n-80b50ffd-82c5-4a32-92ec-b42383973b5e)

<a id="n-8f6bfcc7-cccc-4aef-8f16-375e0e93b47b"></a>

## blob (画像)

<a id="n-f89360c2-3b1a-4fab-ad3a-12c45abe549c"></a>
**画像を drop / 貼る**

- invokes → [手元の blob ストアに保存する](#n-222dcfbe-fa61-4322-994c-71572434d7cc)

<a id="n-222dcfbe-fa61-4322-994c-71572434d7cc"></a>
**手元の blob ストアに保存する**

PDS は触らない (未ログインでも画像を使える)。CID はバイト列から決まるので、ここで作った参照は後から書き換えずに送れる

- returns → [blob ref](#n-53b379c8-e19f-4444-bfdd-ef58105e4f18)

<a id="n-53b379c8-e19f-4444-bfdd-ef58105e4f18"></a>
**blob ref**

<a id="n-38a0ee21-400a-4ead-b46c-ae676ea2adb5"></a>
**画像の blob**

画像は貼った人の repo の blob。node の property `app.conversensus.image` に **ATProto の blob ref そのもの** (`{$type:'blob', ref:{$link}, mimeType, size}`) を置く。batch の ops (lexicon 上は unknown) に埋めておけば、PDS はレコードを書くときに blob を pin する。
`{cid, mimeType}` の 2 キーだけの形を置いてはならない (lexicon の部品がそれも blob ref と誤認する)

- triggers → [画像を drop / 貼る](#n-f89360c2-3b1a-4fab-ad3a-12c45abe549c)
- triggers → [Image node を描く](#n-80caf695-ff11-4899-bd65-117c6c96091d)
- associates-with → [app.conversensus.v2.batch](#n-23f3dbb8-d850-4431-8ada-df6fa83a906e)

<a id="n-cde4d5bb-56e1-447c-bdb1-5bec59ca9edc"></a>
**blob**

- [atproto/blob.ts (uploadBlob・getBlob・表示の型)](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/client/src/atproto/blob.ts)
- [images/imageBlob.ts (保存・解決・先に上げる)](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/client/src/images/imageBlob.ts)

<a id="n-6178fa53-c287-4944-8a8b-bab6f587351b"></a>
**Abstraction: 画像**

- [Image node](abstraction.md#n-b2b805be-e408-408c-93ee-61edfc23ecb9)
- [DID](abstraction.md#n-090285f3-b967-4210-aac8-365e052dca4a)

<a id="n-fa604807-8ac0-4a17-95ea-ef74cacdb4f2"></a>
**batch を送る前に blob を上げる (uploadBlob)**

**順序が要件**: blob ref を含むレコードを先に書くと PDS が `Could not find blob` で拒む。上げ済みの cid はセッションの間覚える。手元に実体が無くて上げられない cid は返し、それを参照する batch だけを送らずに飛ばす (他の batch の送信を止めない)

- affects → [画像の blob](#n-38a0ee21-400a-4ead-b46c-ae676ea2adb5)

<a id="n-80caf695-ff11-4899-bd65-117c6c96091d"></a>
**Image node を描く**

- invokes → [画像の実体を解決する](#n-496fe212-6bb9-4657-ba4f-f6889baf72cd)

<a id="n-496fe212-6bb9-4657-ba4f-f6889baf72cd"></a>
**画像の実体を解決する**

1. 上げた直後のメモリ
2. 手元の blob ストア (PDS もログインも要らない)
3. PDS (`com.atproto.sync.getBlob`)。ログインしているときだけ。引きに行く先は**由来の DID** (他の人が貼った画像は自分の repo に無い)。取れたら手元へ書き戻す (次からオフラインでも出る)
どこにも無ければ無し (例外にしない — 他の端末が作った画像で普通に起こる)

- returns → [表示用の blob: URL](#n-c2739367-1f57-4e22-867d-e8f94dc9f88c)

<a id="n-c2739367-1f57-4e22-867d-e8f94dc9f88c"></a>
**表示用の blob: URL**

型はラスタ形式のときだけその MIME、それ以外は `application/octet-stream`。MIME は他人が書いた property が決めるので、そのままだと app の origin に text/html や SVG (script を持てる) の文書を作れてしまう
