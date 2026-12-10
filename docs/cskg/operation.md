---
order: 5
---

# Operation

<a id="n-8562814c-757f-4426-a509-bde87adad50c"></a>

## Conversensus (app) — app.conversensus.site の静的配信

<a id="n-03473a6c-05ac-4e76-82df-314f673ed471"></a>
**VPS と Caddy**

Hetzner の VPS (Ubuntu)。リポジトリの置き場は `/opt/conversensus`。Caddy がホストの systemd で動き、`/var/www/conversensus` を配り、PDS (`127.0.0.1:2583`) へ渡す。配信の設定は `infra/caddy/Caddyfile` が正 (COOP/COEP をここで付ける)

<a id="n-41740882-310a-4020-8656-1898ac905523"></a>
**app の配信とリリース**

- [.github/workflows/deploy.yml](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/.github/workflows/deploy.yml)
- [infra/caddy/Caddyfile](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/infra/caddy/Caddyfile)
- [deepse/architecture/release-procedure.md (リリース手順)](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/deepse/architecture/release-procedure.md)
- [user-test-environment.md §11 (本番へ出す)](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/deepse/requirements/user-test-environment.md)

<a id="n-72379b24-954b-4348-89ec-ab6e0e83b003"></a>
**Composition: 配信に関わるもの**

- [service worker (sw.js) と manifest](composition.md#n-aa10d3d7-9c08-4ef2-a250-d259fe1ae4c0)
- [version.json と build の印](composition.md#n-dc80d74b-4e50-4eb5-a186-8c958c4d76ed)
- [securityHeaders.ts と Caddy](composition.md#n-257d413b-6ac1-4463-aac3-0e51031e2c91)

<a id="n-b434832b-5534-40ae-bd40-6c86ee404a43"></a>
**リリース**

版を決めて main を本番に出し、確かめてから tag と Release を作る。MAJOR / MINOR のときはこの順に従う (PATCH は必ずしも従わなくてよい)。事前に、レビュー・入門の更新・CS Knowledge Graph の更新 (v1.6.0 から)・確認の手順書を済ませておく

<a id="n-5c8ee6f4-ac63-466b-b6af-d6e2e281735f"></a>
**1. 版を決める**

**前の状態**: 説明できるまとまった変更が main にある

**操作**: 前の tag からの変更を見て選ぶ — op-log や lexicon の形式を壊すなら MAJOR、機能や op の種類を足すなら MINOR (古い版は知らない op を保存して読み飛ばす)、直すだけなら PATCH

**確認**: `vX.Y.Z` が決まっている

- precedes → [2. 版を上げる PR (`chore/vX.Y.Z`)](#n-b50732be-f18a-4cf2-addf-335ccdca403c)
- is-part-of → [リリース](#n-b434832b-5534-40ae-bd40-6c86ee404a43)

<a id="n-220004fd-6e35-4755-af41-70d13942f16c"></a>
**出した直後に前の版の画面が出る**

新しい版を出したのに、開くと前の版の画面になっている

<a id="n-09c1bf8d-a4d5-40e1-b43c-fe53982ec1e5"></a>
**再読み込みする**

service worker が前の版を持っているため。画面と `sw.js` は `no-cache` で配っているので、再読み込みすれば新しい版になる。開いていたタブには、戻ったとき (または 10 分ごと) に右下へ「新しい版があります」が出る (#262)

- responds-to → [出した直後に前の版の画面が出る](#n-220004fd-6e35-4755-af41-70d13942f16c)
- restores → [画面の版が配信の版と同じ](#n-fc5394d2-8856-4a0a-ad16-8facf2e8b58c)
- operates-on → [VPS と Caddy](#n-03473a6c-05ac-4e76-82df-314f673ed471)

<a id="n-fc5394d2-8856-4a0a-ad16-8facf2e8b58c"></a>
**画面の版が配信の版と同じ**

`curl -s https://app.conversensus.site/version.json` の `build` と、読み込んだ画面の版が一致する

<a id="n-48cafd72-f8d7-4064-9467-1c846bcc0c19"></a>
**GitHub Actions `deploy.yml` と `release` ブランチ**

`release` へ push すると、SSH でサーバの上の手順を走らせる (deploy ユーザー、ホスト鍵を固定)。`release` は main を進めるだけのブランチ

<a id="n-b50732be-f18a-4cf2-addf-335ccdca403c"></a>
**2. 版を上げる PR (`chore/vX.Y.Z`)**

**前の状態**: 版が決まっている

**操作**: `src/client/package.json` と `src/shared/package.json` の `version` を同じ数にし、`bun install` で `bun.lock` も更新する。同じ PR で版の表 (user-test-environment §11.5) に行を足す (commit は後で埋める)

**確認**: PR が merge されている

- precedes → [3. main で検査する](#n-3ae1c474-c7e0-4bc6-8bf1-b787a71598ff)
- is-part-of → [リリース](#n-b434832b-5534-40ae-bd40-6c86ee404a43)

<a id="n-7300fcdf-e8ed-4320-982b-d5d4fd87d477"></a>
**全員が「この窓では保存できません」になる**

どのブラウザでも保存できない

<a id="n-497c5301-1c30-4336-98b5-a1f8152f4b8a"></a>
**配信の設定をリポジトリのものに戻す**

COOP/COEP が付いていないと、保存領域の SQLite-WASM が要る SharedArrayBuffer が使えない。サーバの Caddyfile を手で変えていないかを見て、`infra/caddy/Caddyfile` を出し直す (deploy が `caddy validate` を通してから置く)

- responds-to → [全員が「この窓では保存できません」になる](#n-7300fcdf-e8ed-4320-982b-d5d4fd87d477)
- restores → [cross-origin isolated で配られている](#n-1a4c054a-50cf-48ad-93fc-ef260fb7ad0e)
- operates-on → [VPS と Caddy](#n-03473a6c-05ac-4e76-82df-314f673ed471)

<a id="n-1a4c054a-50cf-48ad-93fc-ef260fb7ad0e"></a>
**cross-origin isolated で配られている**

`curl -sI https://app.conversensus.site/ | grep -i cross-origin` が COOP と COEP の 2 行を返し、ブラウザのコンソールで `crossOriginIsolated` が `true`

<a id="n-3ae1c474-c7e0-4bc6-8bf1-b787a71598ff"></a>
**3. main で検査する**

**前の状態**: 版を上げる PR が merge されている

**操作**:
```shell
git switch main && git pull
git status          # clean であること
bun run lint && bun run typecheck && bun run test
```
WebKit の実機に効く変更があれば `bun run test:e2e` も

**確認**: すべて通る

- precedes → [4. 出す](#n-a4be1484-a3f6-4432-a4af-6b58b233ca94)
- is-part-of → [リリース](#n-b434832b-5534-40ae-bd40-6c86ee404a43)

<a id="n-a4be1484-a3f6-4432-a4af-6b58b233ca94"></a>
**4. 出す**

**前の状態**: main の検査が通っている

**操作**:
```shell
git push origin main:release
gh run watch <run id> --exit-status
```
workflow はサーバの上で: `release` を checkout → `bun install --frozen-lockfile` → クライアントをビルド (**失敗したらここで止まり、配信も設定も触らない**) → Caddyfile を `caddy validate` に通して置き reload → `rsync --delete` で `/var/www/conversensus` を入れ替える

**確認**: run が成功している

- precedes → [5. 出した後に確かめる](#n-0aa33481-ac27-4017-a479-72acf696b670)
- is-part-of → [リリース](#n-b434832b-5534-40ae-bd40-6c86ee404a43)
- operates-on → [GitHub Actions `deploy.yml` と `release` ブランチ](#n-48cafd72-f8d7-4064-9467-1c846bcc0c19)
- operates-on → [VPS と Caddy](#n-03473a6c-05ac-4e76-82df-314f673ed471)

<a id="n-0aa33481-ac27-4017-a479-72acf696b670"></a>
**5. 出した後に確かめる**

**前の状態**: deploy が成功している

**操作**:
```shell
curl -sI https://app.conversensus.site/ | grep -i cross-origin   # COOP と COEP の 2 行
curl -s https://app.conversensus.site/client-metadata.json        # JSON
curl -s https://pds.conversensus.site/xrpc/_health                # {"version":"..."}
curl -s https://app.conversensus.site/version.json                # {"build":"<版>+<commit>.<時刻>"}
```
ブラウザで開き (service worker が前の版を持っているので再読み込みしてから)、コンソールで `crossOriginIsolated` が `true`

**確認**: 本番のアカウントで OAuth でログインでき (Safari を含む)、File を作ると左下が「アカウントに保存済み」。確認の手順書があればそれに従う

- precedes → [6. tag と GitHub Release](#n-095650eb-dc79-46b5-b08d-7aa4625bec11)
- is-part-of → [リリース](#n-b434832b-5534-40ae-bd40-6c86ee404a43)
- operates-on → [VPS と Caddy](#n-03473a6c-05ac-4e76-82df-314f673ed471)

<a id="n-095650eb-dc79-46b5-b08d-7aa4625bec11"></a>
**6. tag と GitHub Release**

**前の状態**: 本番に出して確かめてある (**出す前に tag を打たない**)

**操作**:
```shell
git tag -a vX.Y.Z <出した commit> -m "vX.Y.Z — 一言"
git push origin vX.Y.Z
gh release create vX.Y.Z --title "..." --notes-file <説明> --verify-tag
```
説明は「足したもの / 直したもの / 文書」の見出しで、issue・PR の番号を添える (これがリリース・ノート)

**確認**: Release が公開されている

- precedes → [7. 版の表を埋める](#n-1aa14c4e-2dd5-4abf-8b90-90d14da3e11e)
- is-part-of → [リリース](#n-b434832b-5534-40ae-bd40-6c86ee404a43)

<a id="n-1aa14c4e-2dd5-4abf-8b90-90d14da3e11e"></a>
**7. 版の表を埋める**

**前の状態**: tag と Release がある

**操作**: user-test-environment §11.5 の表に、出した commit と内容を書く (docs の PR で足りる)

**確認**: 表の行に commit が入っている

- is-part-of → [リリース](#n-b434832b-5534-40ae-bd40-6c86ee404a43)

<a id="n-e6b5ac78-c3cf-42cd-b20a-55dff3c2f125"></a>
**戻す**

出した版に問題が出たとき。履歴は書き換えない。PDS の設定を変えたリリースは PDS 側も戻す

<a id="n-d501a46d-d612-42b0-a3fd-b7bfcb57f50d"></a>
**revert して出し直す**

**前の状態**: 本番に問題が出て、原因の commit が分かっている

**操作**: 原因の commit を revert した PR を main に入れ、もう一度 `git push origin main:release`。急ぐときだけ、確かめ済みの前の commit を `git push --force-with-lease origin <前の commit>:release` で出し直してよい (Actions は同じ手順で前の版を配る)

**確認**: 「出した後に確かめる」が通る

- is-part-of → [戻す](#n-e6b5ac78-c3cf-42cd-b20a-55dff3c2f125)
- operates-on → [GitHub Actions `deploy.yml` と `release` ブランチ](#n-48cafd72-f8d7-4064-9467-1c846bcc0c19)

<a id="n-2eae3f1e-6745-4a8b-914f-8aa039ed2165"></a>

## PDS — pds.conversensus.site (account・data)

<a id="n-4dea9470-b568-4bca-874f-e62fa298c461"></a>
**PDS の container**

ATProto PDS を Docker で動かす (`infra/pds/docker-compose.prod.yml`、サーバの compose ファイルはリポジトリの写し)。image は版の tag で固定する (`latest` だといつ上がるかが決まらない、#286)。設定は `/opt/conversensus/infra/pds/.env` (git の外、秘密を含む)。登録は閉じてある (`PDS_INVITE_REQUIRED=true`)。handle は `*.pds.conversensus.site` に限る

<a id="n-0b975f1f-91d9-441b-afd3-455f7a769db2"></a>
**PDS の運用**

- [infra/pds/docker-compose.prod.yml](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/infra/pds/docker-compose.prod.yml)
- [user-test-environment.md §11.3 (PDS のアカウント・PDS を上げる)・§11.6 (脆弱性への対処)](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/deepse/requirements/user-test-environment.md)

<a id="n-6756fa67-46c7-49c9-9bc9-248118031f44"></a>
**Composition: PDS に頼るもの**

- [共有の置き場所 (PDS の repo)](composition.md#n-02b83e6f-efd7-4dbb-bd48-327b96594e0c)
- [ATProto OAuth](composition.md#n-e1b7b74c-6b95-454b-af49-03df5fdec2bc)
- [handle の解決を自分たちの PDS に頼む](composition.md#n-3c24c067-222d-4a89-8371-a85c4cda5a5b)

<a id="n-c6c1a3bb-bb74-4cf6-83d6-a94344178b3c"></a>
**アカウントを足す**

登録は閉じてあるので、招待コードを発行して作る (開け直さない)

<a id="n-c6374020-354f-4cbf-95b2-82e7d9dcf79d"></a>
**招待コードを発行する**

**前の状態**: サーバに入れる

**操作** (サーバの上で):
```shell
cd /opt/conversensus/infra/pds
PW=$(grep '^PDS_ADMIN_PASSWORD=' .env | cut -d= -f2-)
curl -s -u "admin:$PW" -H 'Content-Type: application/json' \
  -d '{"useCount":1}' http://127.0.0.1:2583/xrpc/com.atproto.server.createInviteCode
```

**確認**: `{"code":"pds-conversensus-site-…"}` が返る

- precedes → [アカウントを作る](#n-fb047e13-4fcb-4afb-b6cb-47416a724e8c)
- is-part-of → [アカウントを足す](#n-c6c1a3bb-bb74-4cf6-83d6-a94344178b3c)
- operates-on → [PDS の container](#n-4dea9470-b568-4bca-874f-e62fa298c461)

<a id="n-2b6743fa-d4e6-4d2b-b1ce-ef7360424088"></a>
**OAuth でパスワードを入れた後に止まる**

「何らかのエラーが発生しました」。コンソールに `Forbidden sec-fetch-site header "same-site"` (2026-10-05、PDS 0.4.219)

<a id="n-744ff6df-be9f-4518-9eaa-6fe3483f350c"></a>
**same-site を受け付ける版へ PDS を上げる**

app と PDS が同じ site にあるので、`/oauth/authorize` は `Sec-Fetch-Site: same-site` で来る。古い oauth-provider はこれを断る。「PDS を上げる」の手順で上げる

- responds-to → [OAuth でパスワードを入れた後に止まる](#n-2b6743fa-d4e6-4d2b-b1ce-ef7360424088)
- restores → [本番のアカウントで OAuth でログインできる](#n-cfa170b1-2c03-43b9-a34c-9dc8760eb0e4)
- operates-on → [PDS の container](#n-4dea9470-b568-4bca-874f-e62fa298c461)

<a id="n-cfa170b1-2c03-43b9-a34c-9dc8760eb0e4"></a>
**本番のアカウントで OAuth でログインできる**

Safari を含む。File を作ると左下が「アカウントに保存済み」

<a id="n-0e87f483-889c-45ce-8a1e-3ef8e1e731be"></a>
**PDS のデータと控え**

データは Docker の volume `pds-data` にあり、container を作り直しても残る。控えは `/root/pds-backups/` (volume の tar と `.env` の写し)。DB の移行は戻せないので、上げる前に必ず控える

<a id="n-fb047e13-4fcb-4afb-b6cb-47416a724e8c"></a>
**アカウントを作る**

**前の状態**: 招待コードがある

**操作**:
```shell
curl -s -H 'Content-Type: application/json' -d '{
  "handle": "<名前>.pds.conversensus.site", "email": "<メール>",
  "password": "<パスワード>", "inviteCode": "<コード>"
}' http://127.0.0.1:2583/xrpc/com.atproto.server.createAccount
```

**確認**: 一覧に出る (ログイン無しで見られる)
```shell
curl -s 'https://pds.conversensus.site/xrpc/com.atproto.sync.listRepos?limit=100'
```

- is-part-of → [アカウントを足す](#n-c6c1a3bb-bb74-4cf6-83d6-a94344178b3c)
- operates-on → [PDS の container](#n-4dea9470-b568-4bca-874f-e62fa298c461)
- precedes → [agent としてログインする](#n-a4c7c2c1-3a38-45e8-823c-9cbdb9f43908)
- is-part-of → [本番で agent を使えるようにする (一度だけ)](#n-0c832765-1c71-4298-9ec1-a38d29b25aa1)

<a id="n-4cc1e77e-1db8-41a0-bfda-1f9d84ac7c93"></a>
**誰のものでもないアカウントが増える**

登録を開けていた間に 38 個作られ、Bluesky の like や follow に使われていた (2026-10-05)

<a id="n-927e5cf7-0be5-4ca0-9493-1c3bbe53ee12"></a>
**登録を閉じ、作られたアカウントを消す**

`.env` に `PDS_INVITE_REQUIRED=true` を入れて container を作り直す。以後、アカウントは招待コードで作る。開け直さない

- responds-to → [誰のものでもないアカウントが増える](#n-4cc1e77e-1db8-41a0-bfda-1f9d84ac7c93)
- restores → [知っているアカウントだけがある](#n-576bab7d-7857-4c74-8822-e8626fd7e953)
- operates-on → [PDS の container](#n-4dea9470-b568-4bca-874f-e62fa298c461)

<a id="n-576bab7d-7857-4c74-8822-e8626fd7e953"></a>
**知っているアカウントだけがある**

`curl -s 'https://pds.conversensus.site/xrpc/com.atproto.sync.listRepos?limit=100'` に、作った覚えのあるアカウントだけが出る

<a id="n-8ecf377e-d86f-4030-a813-437c6d165e42"></a>
**PDS を上げる**

image の tag を上げる。app と PDS が同じ site (`*.conversensus.site`) にあるので、PDS の OAuth は `same-site` を受け付ける版でなければならない。tag の一覧は bluesky-social/pds の container の packages

<a id="n-da1a254e-a8c3-40b0-ba93-7f4ad576493b"></a>
**compose ファイルの tag を上げて出す**

**前の状態**: 上げる版が決まっている

**操作**: リポジトリの 2 つの compose ファイルの image の tag を PR で上げ、merge して `git push origin main:release` で出す (サーバの compose ファイルはリポジトリの写し)

**確認** (サーバの上で): `grep image: docker-compose.prod.yml` が上げた版

- precedes → [止めて控えを取る](#n-21f02014-89ba-40ee-b6df-5e4d8aeea436)
- is-part-of → [PDS を上げる](#n-8ecf377e-d86f-4030-a813-437c6d165e42)
- is-part-of → [公表された脆弱性への対処](#n-caf0cb60-621f-4299-9456-9595e4fa5591)
- operates-on → [PDS の container](#n-4dea9470-b568-4bca-874f-e62fa298c461)

<a id="n-21f02014-89ba-40ee-b6df-5e4d8aeea436"></a>
**止めて控えを取る**

**前の状態**: サーバの compose ファイルが上げた版になっている

**操作**:
```shell
cd /opt/conversensus/infra/pds
docker compose -f docker-compose.prod.yml stop
tar -czf /root/pds-backups/pds-data-$(date +%Y%m%d).tgz -C /var/lib/docker/volumes/pds_pds-data _data
cp -p .env /root/pds-backups/env-$(date +%Y%m%d)
```

**確認**: `/root/pds-backups/` に今日の日付の 2 つがある

- precedes → [新しい image で作り直す](#n-e300a8ee-e429-4ba3-940b-e46d4f2573f9)
- is-part-of → [PDS を上げる](#n-8ecf377e-d86f-4030-a813-437c6d165e42)
- operates-on → [PDS のデータと控え](#n-0e87f483-889c-45ce-8a1e-3ef8e1e731be)

<a id="n-e300a8ee-e429-4ba3-940b-e46d4f2573f9"></a>
**新しい image で作り直す**

**前の状態**: 控えがある

**操作**:
```shell
docker compose -f docker-compose.prod.yml pull
docker compose -f docker-compose.prod.yml up -d --force-recreate
```

**確認**:
```shell
curl -s https://pds.conversensus.site/xrpc/_health        # 上げた版
docker compose -f docker-compose.prod.yml exec pds node -v  # image の Node の版
```
app から OAuth でログインできる

- is-part-of → [PDS を上げる](#n-8ecf377e-d86f-4030-a813-437c6d165e42)
- operates-on → [PDS の container](#n-4dea9470-b568-4bca-874f-e62fa298c461)

<a id="n-caf0cb60-621f-4299-9456-9595e4fa5591"></a>
**公表された脆弱性への対処**

upstream (bluesky-social/pds) の対処は公式の `compose.yaml` と `pdsadmin update` を前提にしている。ここは compose ファイルを自前で持ち Caddy をホストで動かしているので、`pdsadmin update` では入らない。upstream の commit を見て、同じことを手で取り込む

<a id="n-ccc6dcb8-d002-46c3-af15-7153a0e962f5"></a>
**Caddy の Multipath TCP を止める (CVE-2026-98432)**

**前の状態**: Caddy が既定で MPTCP で待ち受けている (Go 1.24 以上でビルドした Caddy)

**操作** (upstream #392 と同じものを systemd の drop-in で):
```shell
mkdir -p /etc/systemd/system/caddy.service.d
printf '[Service]\nEnvironment=GODEBUG=multipathtcp=0\n' > /etc/systemd/system/caddy.service.d/mptcp.conf
systemctl daemon-reload && systemctl restart caddy
```

**確認**: `ss -Mlnp` が見出しの行だけ (`-t` を付けない — 種類の option は和になり、普通の TCP も出る)。これは入口を狭めるだけで、本当の対処は直った kernel に上げて再起動すること

- precedes → [kernel を上げて再起動する](#n-6a4ea69b-ac3a-4947-8b55-d9b41c2319ea)
- is-part-of → [公表された脆弱性への対処](#n-caf0cb60-621f-4299-9456-9595e4fa5591)
- operates-on → [VPS と Caddy](#n-03473a6c-05ac-4e76-82df-314f673ed471)

<a id="n-6a4ea69b-ac3a-4947-8b55-d9b41c2319ea"></a>
**kernel を上げて再起動する**

**前の状態**: 直った kernel が配られている

**操作**: `apt upgrade` の後 `reboot` (`/var/run/reboot-required` があれば再起動待ち)

**確認**: `/var/run/reboot-required` が無く、app と PDS の確認 (`_health`・ヘッダ) が通る

- is-part-of → [公表された脆弱性への対処](#n-caf0cb60-621f-4299-9456-9595e4fa5591)
- operates-on → [VPS と Caddy](#n-03473a6c-05ac-4e76-82df-314f673ed471)

<a id="n-2ba4a308-cfc7-45f8-9378-2e399d736f92"></a>

## MCP Server — 本番の agent (conversensus-prod)

<a id="n-43198471-70c6-40f4-90cc-5666b78a6c50"></a>
**置き場所 `~/.conversensus/agent-prod`**

1 つの端末 (actor) で、手元の SQLite に参加している File の op と、ログインを持つ。開発用 (`~/.conversensus/agent`) と分ける — 同じにすると 2 つの PDS の op とログインが混ざる。MCP server が動いている間は lock を持ち、同じ置き場所で CLI を使えない

<a id="n-0fee5c30-2105-481c-a472-82702ef2bc26"></a>
**本番の MCP Server**

- [user-test-environment.md §11.7 (本番で agent を使う)](https://github.com/yamadamasaki/conversensus/blob/2e4b5f0fbd87dbbb0934621d2763d2dc126e85b1/deepse/requirements/user-test-environment.md)
- [headless cli.ts](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/headless/src/cli.ts)
- [headless mcp.ts](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/headless/src/mcp.ts)
- [headless dataDirLock.ts](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/headless/src/dataDirLock.ts)
- [release-procedure.md (リリースの準備に CS Knowledge Graph の更新、v1.6.0 から)](https://github.com/yamadamasaki/conversensus/blob/80710a80129ad36b1906a9190cb2dbfe65bda765/deepse/architecture/release-procedure.md)

<a id="n-9d227a4f-dee4-47c7-9815-7700c64db8f1"></a>
**Composition: headless / agent**

- [headless の置き場所 (`--data`) と lock](composition.md#n-13986082-6c58-446b-9416-b4018b3d3347)
- [headless client (`Headless`)](composition.md#n-859fc95a-4fc4-476f-a555-c60558f31084)
- [MCP server (stdio / 常駐の HTTP)](composition.md#n-ea3d4f8d-5940-4fe0-917b-f95b394b70bd)
- [headless の認証](composition.md#n-b34bf28f-8752-4cdb-a582-f7188b476033)

<a id="n-0c832765-1c71-4298-9ec1-a38d29b25aa1"></a>
**本番で agent を使えるようにする (一度だけ)**

Claude Code から本番 PDS の File (`CS KnowledgeGraph`) に agent として読み書きする。仕組みは開発用と同じで、PDS と置き場所だけを変えた別の MCP server として登録する (#430)

<a id="n-a4c7c2c1-3a38-45e8-823c-9cbdb9f43908"></a>
**agent としてログインする**

**前の状態**: agent 用のアカウントが本番 PDS にある (PDS の「アカウントを作る」)

**操作**:
```bash
bun run src/headless/src/cli.ts --pds https://pds.conversensus.site \
  --data ~/.conversensus/agent-prod login <agent の handle>
```
PDS の同意のページがブラウザで開くので、agent のパスワードを入れて許可する

**確認**: CLI がログインできたと言う

- precedes → [agent であることを宣言する](#n-2fff799e-636f-4008-978b-334a99fa567b)
- is-part-of → [本番で agent を使えるようにする (一度だけ)](#n-0c832765-1c71-4298-9ec1-a38d29b25aa1)
- operates-on → [置き場所 `~/.conversensus/agent-prod`](#n-43198471-70c6-40f4-90cc-5666b78a6c50)

<a id="n-e02327ae-16ce-43e2-b6bc-7d6a062b34fb"></a>
**ログインし直す**

**前の状態**: ログインが切れた (public client の OAuth は最長 2 週間)

**操作**: Claude Code を閉じて MCP server を止め (置き場所の lock を外す)、「agent としてログインする」をし直す

**確認**: Claude Code を起動し直し、`whoami` が agent の DID を返す

- operates-on → [置き場所 `~/.conversensus/agent-prod`](#n-43198471-70c6-40f4-90cc-5666b78a6c50)
- operates-on → [Claude Code の MCP server `conversensus-prod`](#n-f0375596-7189-4040-bcb1-179ccab8701f)

<a id="n-f0375596-7189-4040-bcb1-179ccab8701f"></a>
**Claude Code の MCP server `conversensus-prod`**

`src/headless/src/mcp.ts` を `--pds https://pds.conversensus.site --data ~/.conversensus/agent-prod` で起動する stdio の server。開発用の `conversensus` と並べて登録できる

<a id="n-2fff799e-636f-4008-978b-334a99fa567b"></a>
**agent であることを宣言する**

**前の状態**: ログインしてある

**操作** (operator は自分のハンドル名):
```bash
bun run src/headless/src/cli.ts --pds https://pds.conversensus.site \
  --data ~/.conversensus/agent-prod profile <自分の handle> --model claude
```

**確認**: App の参加者一覧で、その agent に「自分の agent と認める」が押せる

- precedes → [File に agent を招く](#n-291a87a8-3d39-4aff-bd6a-58c2a6b9ae5b)
- is-part-of → [本番で agent を使えるようにする (一度だけ)](#n-0c832765-1c71-4298-9ec1-a38d29b25aa1)
- operates-on → [置き場所 `~/.conversensus/agent-prod`](#n-43198471-70c6-40f4-90cc-5666b78a6c50)

<a id="n-bc9e0ab2-cebe-41dc-9b32-8df9d10a1843"></a>
**外す**

**前の状態**: `conversensus-prod` が登録されている

**操作**: `claude mcp remove conversensus-prod`

**確認**: `claude mcp list` に出ない

- operates-on → [Claude Code の MCP server `conversensus-prod`](#n-f0375596-7189-4040-bcb1-179ccab8701f)

<a id="n-291a87a8-3d39-4aff-bd6a-58c2a6b9ae5b"></a>
**File に agent を招く**

**前の状態**: agent が宣言してある

**操作**: App (`https://app.conversensus.site`) で、`CS KnowledgeGraph` の参加者に agent を依頼し、参加コードを受け取る。参加者一覧で「自分の agent と認める」も押す

**確認**: 参加コードが手元にある

- precedes → [Claude Code に登録して参加する](#n-48696377-6450-484a-8913-f1af2376d25e)
- is-part-of → [本番で agent を使えるようにする (一度だけ)](#n-0c832765-1c71-4298-9ec1-a38d29b25aa1)

<a id="n-763aa5a3-8c9f-4354-9dbf-79f8a9b3e346"></a>
**CLI が置き場所を使えない**

`[headless] この置き場所 (…) は別のプロセス (pid …) が使っている。`

<a id="n-5396ff93-70a0-4052-96f6-1472d9baae1e"></a>
**MCP server を止めてから CLI を使う**

置き場所は 1 つの端末なので、同時に 1 つのプロセスしか開けない。Claude Code を閉じて (MCP server が止まる) から CLI を使う

- responds-to → [CLI が置き場所を使えない](#n-763aa5a3-8c9f-4354-9dbf-79f8a9b3e346)
- restores → [CLI と MCP server が交互に使える](#n-80b1ffc5-235a-4c2d-97fd-12d55d4651cb)
- operates-on → [置き場所 `~/.conversensus/agent-prod`](#n-43198471-70c6-40f4-90cc-5666b78a6c50)

<a id="n-80b1ffc5-235a-4c2d-97fd-12d55d4651cb"></a>
**CLI と MCP server が交互に使える**

CLI の操作が済み、Claude Code を起動し直すと `whoami` が agent の DID を返す

<a id="n-48696377-6450-484a-8913-f1af2376d25e"></a>
**Claude Code に登録して参加する**

**前の状態**: 参加コードがある

**操作** (リポジトリの置き場所は絶対パスで):
```bash
claude mcp add conversensus-prod -- bun run <repo>/src/headless/src/mcp.ts \
  --pds https://pds.conversensus.site --data "$HOME/.conversensus/agent-prod"
```
Claude Code を起動し直し、道具 `accept_invitation` に参加コードを渡す (CLI の `accept` でもよい)

**確認**: `whoami` が agent の DID を返し、`list_files` に `CS KnowledgeGraph` が出て `read_file` で読める。開発用の `conversensus` はこれまでどおり動く

- is-part-of → [本番で agent を使えるようにする (一度だけ)](#n-0c832765-1c71-4298-9ec1-a38d29b25aa1)
- operates-on → [Claude Code の MCP server `conversensus-prod`](#n-f0375596-7189-4040-bcb1-179ccab8701f)

<a id="n-67f9fefc-7204-4c7f-95c6-44ebf7727815"></a>
**CS Knowledge Graph を更新する** (v1.6.0 から)

前のリリースから CS の構成や振る舞いが変わったときに、リリースの準備として行う。書くのは agent (`conversensus-prod`)、確かめるのは利用者

- refers-to → [本番の MCP Server](#n-0fee5c30-2105-481c-a472-82702ef2bc26)
- 次に → [**文書のサイトの CS KnowledgeGraph を作り直す** (v1.8.0 から)](#n-d719d0cb-2b5b-4bd9-a3fa-666be4db1e01)

<a id="n-fc4a0241-e794-40c5-9b6c-fa581e125130"></a>
**agent が本番の File に書き足す**

**前の状態**: `conversensus-prod` が File (CS KnowledgeGraph) に参加している (`whoami` が答える)。前の tag からの変更が main にある

**操作**: 何を書くかは前の tag からの commit と issue から拾う (`git log --oneline v<前の版>..main`)。書く前に既存の node を `search` と `read_node` (近傍) で探し、同じものを 2 つ作らない。大きな Sheet は `read_sheet` で読む。新しいファイルへの permalink は、tag がまだ無いので merge commit の SHA で固定する。id は仮置きせず、読んだ id をそのまま渡す

**確認**: 利用者が画面で確かめる。足した node に種別があり、template の規則を外れた edge (警告色の破線) が無い。Deep Link の先の Sheet にその node がある

- is-part-of → [**CS Knowledge Graph を更新する** (v1.6.0 から)](#n-67f9fefc-7204-4c7f-95c6-44ebf7727815)
- precedes → [export を git に置く](#n-e72ce636-eb7d-4d9c-a615-c1c467a4c6cc)
- operates-on → [Claude Code の MCP server `conversensus-prod`](#n-f0375596-7189-4040-bcb1-179ccab8701f)

<a id="n-e72ce636-eb7d-4d9c-a615-c1c467a4c6cc"></a>
**export を git に置く**

**前の状態**: 利用者が画面で確かめた (node の大きさ・位置は MCP では整えきれないので、利用者が画面で fit・整えるを使う)

**操作**: File を export して `deepse/knowledge-graph/CS KnowledgeGraph.conversensus` に置き、リリース準備の branch に commit する

**確認**: 準備の PR に export が入っている

- is-part-of → [**CS Knowledge Graph を更新する** (v1.6.0 から)](#n-67f9fefc-7204-4c7f-95c6-44ebf7727815)

<a id="n-d719d0cb-2b5b-4bd9-a3fa-666be4db1e01"></a>
**文書のサイトの CS KnowledgeGraph を作り直す** (v1.8.0 から)

**前の状態**: CS KnowledgeGraph を更新し終えた

**操作**: `docs/cskg/` を空にしてから、本番の MCP の `export_markdown` に CS KnowledgeGraph の fileId と `docs/cskg/` の絶対 path を渡す。`bun run docs:build` が通ることを確かめ、準備の branch に commit する

**後の状態**: Sheet ごとの文書 (start node を持つ Sheet だけ、目次は metagraph) と画像がある。返事に `could not fetch image` が無い

- [release-procedure.md](https://github.com/yamadamasaki/conversensus/blob/main/deepse/architecture/release-procedure.md)

<a id="n-353acc54-6ce6-410e-b5bb-bd4cdc78b0e4"></a>

## Document Server — docs.conversensus.site (入門)

<a id="n-e8fc390f-1c3d-4c1e-8ff8-7d3e1f43c3be"></a>
**GitHub Pages と DNS**

VitePress で作ったサイトを GitHub Pages で配る (VPS の運用を増やさない)。独自ドメイン `docs.conversensus.site` (`docs/public/CNAME`)、DNS に `docs.conversensus.site` → `yamadamasaki.github.io` の CNAME。原稿は `docs/introductory_guide_to_conversensus/<言語>/`

<a id="n-f80f8e61-9a05-4f38-b5cf-93b6b58b783a"></a>
**文書のサイト**

- [.github/workflows/docs.yml](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/.github/workflows/docs.yml)
- [deepse/architecture/step4/docs-site.md (決めたこと)](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/deepse/architecture/step4/docs-site.md)
- [docs/.vitepress/config.mts](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/docs/.vitepress/config.mts)

<a id="n-ace29e52-5d15-40f3-898d-c03801505fed"></a>
**入門を更新して出す**

機能が足されたり変わったりしたリリースの準備として行う (リリースの手順には含めない)

<a id="n-249f77bb-4945-4b55-98e3-077a1d68a3ea"></a>
**原稿と図を直す**

**前の状態**: 前の版から機能が変わっている

**操作**: 日本語と英語の原稿を直す。図は撮り直す — `bun run docs:shots` (日本語と英語の画面で撮り、WebP にする)。手元で見る: `bun run docs:dev`

**確認**: `bun run docs:build` が通る (リンク切れがあると落ちる)

- precedes → [PR を出して merge する](#n-e1cd3e0e-5cb1-4a25-8dd8-baf151b03263)
- is-part-of → [入門を更新して出す](#n-ace29e52-5d15-40f3-898d-c03801505fed)

<a id="n-b367c85e-af5c-4186-b6fa-a1ef67147462"></a>
**サイトを置く (一度だけ、済み)**

**前の状態**: リポジトリに `docs.yml` と `docs/public/CNAME` がある

**操作**: Settings → Pages の Source を「GitHub Actions」に、Custom domain に `docs.conversensus.site` を入れる。DNS に CNAME を足す。証明書が出たら「Enforce HTTPS」を入れる

**確認**: `https://docs.conversensus.site/` が https で開く

- operates-on → [GitHub Pages と DNS](#n-e8fc390f-1c3d-4c1e-8ff8-7d3e1f43c3be)

<a id="n-1bbc584a-26fb-4799-81f9-0cc647f5feb8"></a>
**GitHub Actions `docs.yml`**

PR では作るだけ (VitePress はリンク切れがあると作れないので、merge の前に気づける)。`docs/**` が main に入ったら作って出す。アプリのリリースとは別に動く

<a id="n-e1cd3e0e-5cb1-4a25-8dd8-baf151b03263"></a>
**PR を出して merge する**

**前の状態**: 手元で作れる

**操作**: PR を出す (`docs.yml` が作るだけ走る)。approve の後に merge すると、`docs.yml` が作って GitHub Pages に出す

**確認**: `https://docs.conversensus.site/` の入門を日本語・英語で開き、直した節と図が出る

- precedes → [1. 版を決める](#n-5c8ee6f4-ac63-466b-b6af-d6e2e281735f)
- is-part-of → [入門を更新して出す](#n-ace29e52-5d15-40f3-898d-c03801505fed)
- operates-on → [GitHub Actions `docs.yml`](#n-1bbc584a-26fb-4799-81f9-0cc647f5feb8)
- operates-on → [GitHub Pages と DNS](#n-e8fc390f-1c3d-4c1e-8ff8-7d3e1f43c3be)
