---
order: 8
---

# HTTP

<a id="n-021488ff-2f9e-405c-a6ca-7b7ce920dcd5"></a>

## Deep Link

<a id="n-0f0a8211-4008-40b4-99cf-af5ffe61d61c"></a>
**URL の fragment (view のリンク)**

グラフ view のアドレスを `#` の後ろに置く。fragment はサーバへ送られないので、File の id が配信のログに残らない。PWA は独自のスキーム (`conversensus://`) を登録できないので https の URL にした

- triggers → [起動する / fragment が書き換えられる (hashchange)](#n-5ca99ac4-1d60-490e-94fa-cff9a9db5b2e)
- triggers → [アクティブな view が動く](#n-a1c1b0e6-bb54-4d22-8929-373ce1dda072)

<a id="n-e70e9e27-d15b-452d-b6d7-e82a40d9b1cf"></a>
**Deep Link**

- [links/viewLink.ts (文法・読む・書く)](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/client/src/links/viewLink.ts)
- [links/useViewLink.ts (起動・hashchange・追随)](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/client/src/links/useViewLink.ts)

<a id="n-5fb342fc-f94e-4a42-8908-27c124c2d3ec"></a>
**Abstraction: アドレスが指すもの**

- [File](abstraction.md#n-343eac22-a326-4fef-af6d-bee41af40fd1)
- [Sheet](abstraction.md#n-4e226edd-629b-4855-b159-1cf39ed6ae54)
- [Branch](abstraction.md#n-009de4b8-5a3d-40dd-a568-1de899bec7ea)
- [切断面 (cut)](abstraction.md#n-338e49b9-a811-4041-90e5-82a821130357)
- [過去の時点を見る](abstraction.md#n-b8950412-6012-47d3-8986-aad7ea1bc914)

<a id="n-d69119d1-98d7-4f9a-a012-e801ec55adb5"></a>
**User Interface: タブとアドレス**

- [Deep Link](user-interface.md#n-54ed2ce1-2d2d-44a1-bea1-9d40d759a5dc)
- [Deep Link を読む](user-interface.md#n-45f45647-e2f9-4e1e-80d0-3a3882867d75)
- [この view のリンクを写す](user-interface.md#n-cd10a6a0-4f41-4a02-93d7-15b50a887c79)
- [Sheet をタブに開く](user-interface.md#n-db4cc3bf-667c-4f6a-80a3-c77110bd8dbc)
- [アドレス (GraphViewAddress)](user-interface.md#n-1d61f478-3976-4505-b147-449d09357c02)
- [アドレスへ移る](user-interface.md#n-8a08f082-0b49-439f-a39d-3012e1485ae3)
- [タブ = pane の並び、pane = アドレス](user-interface.md#n-93f9aac9-5804-4ad5-a549-9a594739e341)

<a id="n-89821237-0ed8-45bb-8bd4-6e1b7cdebd4a"></a>
**Deep Link の文法**

```
https://<origin>/#/v/<fileId>/<sheetId>[/<branchId>][?<query>]
query:  at=<actor>@<seq>   (actor ごとに繰り返す。切断面。seq は 1 から)
        n=<nodeId> / e=<edgeId>   (強調する要素ごとに繰り返す)
        by=<DID>   (リンクを写した人。v1.8.0)
```
- `at` が無ければ最新、値の無い `at=` だけなら空の切断面。seq は数字なので最後の `@` で分ける
- `by` は DID の形だけを通す。形が違えば `by` だけを捨て、アドレスは開く
- 知らない query は読み飛ばす (後で項目を足しても古い版で開ける — `by` もこれで v1.7.0 で開ける)
- ログインの戻り (`#state=…&code=…`) は `#/` で始まらないので取り違えない

<a id="n-5ca99ac4-1d60-490e-94fa-cff9a9db5b2e"></a>
**起動する / fragment が書き換えられる (hashchange)**

開いている PWA にリンクを貼った、など

- invokes → [fragment を読む](#n-1e37699e-e1e6-4080-941d-9e691b37cea1)
- invokes → [アドレスを開く](#n-c78f59c0-7af3-40bc-a809-23646dff95ee)

<a id="n-1e37699e-e1e6-4080-941d-9e691b37cea1"></a>
**fragment を読む**

外から来た値なので検める — id の形が違うもの・読めない切断面は開かない。view のリンクでなければ (空・ログインの戻り・壊れた値) 無し

- returns → [**アドレス (GraphViewAddress)** (fileId・sheetId・branch・切断面・強調)](#n-cc592d45-50dc-498f-9461-3b40f201a912)

<a id="n-cc592d45-50dc-498f-9461-3b40f201a912"></a>
**アドレス (GraphViewAddress)** (fileId・sheetId・branch・切断面・強調)

<a id="n-c78f59c0-7af3-40bc-a809-23646dff95ee"></a>
**アドレスを開く**

File の一覧を読み終えるまで待ち、手元に無い File なら開かずに知らせる (タブの側は開けない File のタブを黙って閉じるので、ここで先に断る)

- affects → [URL の fragment (view のリンク)](#n-0f0a8211-4008-40b4-99cf-af5ffe61d61c)

<a id="n-a1c1b0e6-bb54-4d22-8929-373ce1dda072"></a>
**アクティブな view が動く**

- invokes → [fragment を追随させる](#n-baad6768-adcb-4a7f-a3f7-7ce2b238af97)

<a id="n-baad6768-adcb-4a7f-a3f7-7ce2b238af97"></a>
**fragment を追随させる**

`history.replaceState` で fragment をそのアドレスにする (履歴は積まない)。ログインの戻りが fragment を読み終えるまでは書かない — 先に書くとログインが壊れる

- affects → [URL の fragment (view のリンク)](#n-0f0a8211-4008-40b4-99cf-af5ffe61d61c)

<a id="n-3007ebd1-52d8-495d-ac01-388f026c6d02"></a>

## 配信とヘッダ (COOP/COEP・CSP・キャッシュ)

<a id="n-447a8fac-002c-4384-a17a-b4cb70affe0b"></a>
**app.conversensus.site の配信 (Caddy)**

静的なファイルを配り、知らない path は `index.html` に落とす。付けるヘッダ:
- **COOP `same-origin` / COEP `require-corp`** (cross-origin isolation): 手元の正典の SQLite-WASM を OPFS で開くのに SharedArrayBuffer が要る。付け忘れると全員「この窓では保存できません」になる。開発 (vite) と preview にも付ける
- **セキュリティのヘッダ**: CSP (`script-src 'self' 'wasm-unsafe-eval'`・`connect-src https: wss:` は参加者の PDS が利用者次第だから・`frame-ancestors 'none'` など)・nosniff・no-referrer・HSTS。値は `securityHeaders.ts` と同じで、テストが一致を見る
- **キャッシュ**: `/sw.js`・`/index.html` は no-cache (新しい版が届くように)、`/assets/*` は名前に hash が入るので immutable

- triggers → [ブラウザが画面を要求する](#n-0c17c58c-f151-4bd2-a20a-32d7a93e765e)

<a id="n-9681fc3e-25ab-4831-84bb-e07f79089354"></a>
**配信とヘッダ**

- [infra/caddy/Caddyfile (本番の配信)](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/infra/caddy/Caddyfile)
- [securityHeaders.ts (ヘッダの値と理由)](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/client/src/securityHeaders.ts)
- [vite.config.mjs (開発・preview のヘッダ)](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/client/vite.config.mjs)

<a id="n-85680848-bc5d-4ee5-a6ce-0fdeb473477b"></a>
**Abstraction: 手元の正典**

- [op-log (File の正典)](abstraction.md#n-e8f97b97-6e04-4d97-9705-873d751c01c3)

<a id="n-8b65cb0d-1955-48f4-8ee2-2d676e77aafd"></a>
**User Interface: 保存**

- [保存の警告の帯 (この窓では保存できません)](user-interface.md#n-708969aa-fb6c-449d-a688-6d44776ef37f)

<a id="n-0c17c58c-f151-4bd2-a20a-32d7a93e765e"></a>
**ブラウザが画面を要求する**

- invokes → [ヘッダを付けて返す](#n-f648eb49-71a4-446b-83b0-561c8cadf37a)

<a id="n-f648eb49-71a4-446b-83b0-561c8cadf37a"></a>
**ヘッダを付けて返す**

COOP/COEP・セキュリティのヘッダ・path ごとのキャッシュの指定を付ける

- returns → [**cross-origin isolated な画面** (SharedArrayBuffer が使え、SQLite-WASM を OPFS で開ける)](#n-2748017c-ad2e-46e3-a7d8-dda63937175e)

<a id="n-2748017c-ad2e-46e3-a7d8-dda63937175e"></a>
**cross-origin isolated な画面** (SharedArrayBuffer が使え、SQLite-WASM を OPFS で開ける)

<a id="n-5341f7b5-f358-49f9-ae76-0462c5f6b8ae"></a>
**pds.conversensus.site**

PDS (127.0.0.1:2583) への reverse proxy。管理の口 (`com.atproto.admin.*`・招待コードを作る口) は外に出さず 404 を返す。HSTS を付ける

- refers-to → [配信とヘッダ](#n-9681fc3e-25ab-4831-84bb-e07f79089354)
- associates-with → [app.conversensus.site の配信 (Caddy)](#n-447a8fac-002c-4384-a17a-b4cb70affe0b)

<a id="n-08e0b35e-2d78-4828-a648-6efb75c387f5"></a>

## service worker と新しい版

<a id="n-df4585f0-f587-45d4-aa2a-b73b64ce5e69"></a>
**service worker (sw.js)**

オフラインで起動するためだけのもの。本番ビルドでだけ登録する。
- 画面 (navigation): ネットワークを先に、繋がらなければ最後に取れた画面
- 同じ origin のそれ以外の GET (ビルドの成果物・Worker・.wasm): キャッシュを先に (名前に hash が入るので中身は変わらない)
- 別の origin (PDS など) には触らない (古い応答を返すと受信が壊れる)
- `version.json` は握らない (古い印を見て新しい版に気付けなくなる)
保存した応答はヘッダごと残るので、オフラインの画面にも COOP/COEP が付いたまま

- triggers → [fetch (同じ origin の GET)](#n-b6f7705e-f95d-4790-b987-bb9d409b3952)
- associates-with → [app.conversensus.site の配信 (Caddy)](#n-447a8fac-002c-4384-a17a-b4cb70affe0b)

<a id="n-3e3f3f27-26ac-4f71-afa7-8ca6aab234cc"></a>
**service worker と新しい版**

- [public/sw.js](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/client/public/sw.js)
- [update/appUpdate.ts (印を見比べる)](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/client/src/update/appUpdate.ts)
- [update/useAppUpdate.ts (10 分ごと・可視)](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/client/src/update/useAppUpdate.ts)
- [update/UpdateNotice.tsx (知らせ)](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/client/src/update/UpdateNotice.tsx)
- [tests/offline.spec.ts (オフラインの E2E)](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/tests/offline.spec.ts)

<a id="n-b6f7705e-f95d-4790-b987-bb9d409b3952"></a>
**fetch (同じ origin の GET)**

- invokes → [応答を選んでキャッシュする](#n-6eb825a6-a1b4-4dd3-a7cd-cb62631abda3)

<a id="n-6eb825a6-a1b4-4dd3-a7cd-cb62631abda3"></a>
**応答を選んでキャッシュする**

画面はネットワーク優先、成果物はキャッシュ優先。取れた応答はキャッシュに置く

- affects → [service worker (sw.js)](#n-df4585f0-f587-45d4-aa2a-b73b64ce5e69)

<a id="n-ecac6604-601a-4d30-9d6f-fbe7692326c5"></a>
**新しい版の知らせ**

service worker の更新には頼らない (`sw.js` は build をまたいで変わらないので、ブラウザは気付かない)。build ごとの印 `/version.json` を配り、このタブの build の印 (`__BUILD_ID__`) と見比べる。違えば「新しい版があります。再読み込みすると切り替わります」と出す (「あとで」/「再読み込み」)。**勝手に読み直さない** — 編集の途中で読み直すと書きかけが消える。古い版のままでも壊れない (知らない op は保存して読み飛ばす)

- triggers → [10 分ごと / 画面が見えるようになる](#n-073de2e0-687e-4665-80d3-47d76aebe4b8)
- triggers → [「再読み込み」を押す](#n-5f8850d7-89d0-4af7-b973-e12d9636e576)
- associates-with → [service worker (sw.js)](#n-df4585f0-f587-45d4-aa2a-b73b64ce5e69)
- refers-to → [service worker と新しい版](#n-3e3f3f27-26ac-4f71-afa7-8ca6aab234cc)

<a id="n-073de2e0-687e-4665-80d3-47d76aebe4b8"></a>
**10 分ごと / 画面が見えるようになる**

- invokes → [配信の印を読む](#n-bd3f363a-8ca9-4b8b-b127-a2abbf49c868)

<a id="n-bd3f363a-8ca9-4b8b-b127-a2abbf49c868"></a>
**配信の印を読む**

`/version.json` をネットワークから読む。読めなければ (オフライン・配信の入れ替え中・開発サーバ) 新しい版は無いと扱う — 誤って出すより出し損ねる方がよい

- changes → [**新しい版がある** (印がこのタブの build と違う)](#n-fe3aeadd-f34f-4f25-8d1e-2bacd7127d54)

<a id="n-5f8850d7-89d0-4af7-b973-e12d9636e576"></a>
**「再読み込み」を押す**

- invokes → [読み直す](#n-ca0bb2da-da14-4353-9d6b-d14981892992)

<a id="n-ca0bb2da-da14-4353-9d6b-d14981892992"></a>
**読み直す**

画面はネットワークを先に取るので、読み直せば新しい版になる

- affects → [新しい版の知らせ](#n-ecac6604-601a-4d30-9d6f-fbe7692326c5)

<a id="n-fe3aeadd-f34f-4f25-8d1e-2bacd7127d54"></a>
**新しい版がある** (印がこのタブの build と違う)

<a id="n-b6b90ba0-a395-4dc2-93fc-104bbdee2832"></a>

## OAuth の戻り先

<a id="n-f1941c4b-fe97-457b-a02b-5b1e2ae5bb1c"></a>
**戻り先の URL**

本番は `https://app.conversensus.site/`。開発は loopback client で `http://127.0.0.1:<port>/` (vite もそこで開く。`localhost` では origin が変わり、保存領域も別になる。macOS の vite の既定は localhost なので host を指定している)。認可サーバは結果を fragment (`#state=…&code=…`) に載せて戻す

- triggers → [PDS の同意画面から戻ってくる](#n-647917de-2ada-4733-9261-fa203095fc4d)
- associates-with → [URL の fragment (view のリンク)](#n-0f0a8211-4008-40b4-99cf-af5ffe61d61c)

<a id="n-fecbe3b8-084d-4093-9349-a67984e3f6db"></a>
**OAuth の戻り先**

- [public/client-metadata.json](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/client/public/client-metadata.json)
- [atproto/oauthAuth.ts](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/client/src/atproto/oauthAuth.ts)
- [vite.config.mjs (開発の host 127.0.0.1)](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/client/vite.config.mjs)

<a id="n-2c752978-7daa-469f-b32d-517500c76ff0"></a>
**ログイン (User Interface・ATProto)**

- [「ログイン」/ PDS から戻る (User Interface)](user-interface.md#n-e2e7c9b1-6d7e-4583-bd7e-4d179bf25fda)
- [ログインする (User Interface)](user-interface.md#n-0faae5e9-e57f-4492-b351-16493fe5f665)
- [ATProto OAuth (ブラウザ)](atproto.md#n-16ce89f6-8185-48d0-ad47-b0186c41aee1)
- [セッションを戻す (ATProto)](atproto.md#n-9ae4c28b-f58b-4698-bb34-b23acf6248c6)

<a id="n-e47df618-63dc-4e00-becd-3c8f9c438006"></a>
**client metadata (`/client-metadata.json`)**

- `client_id`: その URL そのもの (`https://app.conversensus.site/client-metadata.json`)
- `redirect_uris`: `https://app.conversensus.site/`
- `scope`: `atproto transition:generic`
- `grant_types`: authorization_code・refresh_token / `response_types`: code
- `token_endpoint_auth_method`: none (public client)・`dpop_bound_access_tokens`: true
配信元ごとに 1 つのファイルを置く

<a id="n-647917de-2ada-4733-9261-fa203095fc4d"></a>
**PDS の同意画面から戻ってくる**

- invokes → [戻りの fragment を読んで session を得る](#n-f33c941f-7bc0-4dcd-a3a0-5e3e1c0427f0)

<a id="n-f33c941f-7bc0-4dcd-a3a0-5e3e1c0427f0"></a>
**戻りの fragment を読んで session を得る**

OAuth client の `init` が fragment を読む。これが済むまで、view のリンクは fragment を書き換えない (先に書くとログインが壊れる)。済んだら view のアドレスで fragment を書き直す

- affects → [URL の fragment (view のリンク)](#n-0f0a8211-4008-40b4-99cf-af5ffe61d61c)
