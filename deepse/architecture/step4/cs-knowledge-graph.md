# Conversensus Knowledge Graph Requirement

## CS KnowledgeGraph

- CS (ConverSensus) についての wikipedia のようなもの
- 対象読者は, CS の **内部** について知りたい human (end-user, engineer), LM agent
- レベルは, とりあえずこれを知れば, CS をゼロから再現できること
    - 振舞いと形式 (lexicon・op-log・ファイル形式・不変条件) はグラフだけで再現できる。実装の選択 (言語・ライブラリ・コードの構成) はリポジトリを参照する
    - 不変条件 (畳み込みの収束、往復、冪等など) もグラフの要素として書く (#429)
- ユースケース
    - リリースごとに更新する
    - 保守, 運用に活用する
    - 機能の変更, 追加の計画に活用する
- 含まれないもの
    - 開発の過程 (時系列) については, 以下を参照する
        - リポジトリの `deepse/` 以下の markdown 文書
        - github リポジトリ

## 構成

- 全体をひとつの File とする
- CS に対する以下の Aspect (視点) のそれぞれに対応して, それぞれ個別の Sheet とする
    - Abstraction
        - 抽象化の単位について記述する
        - いわゆる domain model や application ontology に相当する
    - Interaction
        - 外部との接続について記述する
        - CS ではさらに下部構造として, 以下がある
            - (これらの間の関係は少ないとおもわれるので, それぞれ別 sheet とする)
            - User Interface
            - ATProto
            - MCP
            - HTTP
            - File System
    - Composition
        - アーキテクチャについて記述する
    - Construction
        - 実装について記述する
        - この部分は, github リポジトリそのものとし, (少なくとも今は) グラフはない
            - 上の３つの aspect からの (github への) 参照 (hyperlink) はある
    - Operation
        - 運用について記述する
- 五つの aspect の関連する要素の間には, CS の deeplink, http の hyperlink を用いて, 参照関係を記述する
    - CS の Deep Link は node・edge まで指せる (`#/v/<file>/<sheet>[/<branch>]?n=<nodeId>&e=<edgeId>`)
    - GitHub への参照は、tag を固定した permalink にする (例: `https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/shared/src/template/fromSheet.ts`)。リリースごとに更新するので、`main` への参照は版とずれていく
- 拡張機能 (template, plugin) については, それぞれごとに, 五つの aspect と sheet の割り当ての仕方が異なっていてよい (一枚の sheet にまとめる, ある aspect は不要, など)
    - 別の aspect を付け加える必要がある場合もあるかも
- 一部 template を書いてみたが, 必要ならば随時追加/変更/削除をする

## Abstraction

Abstraction Template を用いる (→ 改善点があったら言って).

以下のようなカテゴリに分ける.

- op / op-log
    - op・batch・causal clock・projection。CS の正典は op-log なので、これが中心のカテゴリになる
- graph
- container
    - notice・folder もここに含める
- version
- actor / identity
    - DID・actor (did#端末)・agent。participation とは分ける
- participation
- template

依頼 (request) は module なので, §構成 の拡張機能として扱う.

カテゴリと, その下にそのカテゴリの要素 (node, edge, …) ごとに group 化するといいと思うのだが, 見た目としてはどうなるか, 試してみたい (別の sheet にするという手段もあるが, 直接のリンク (edge) がないのも残念だ). 他の aspect に関しても同様.

Interaction, Composition, Construction への参照を記述する.

## Interaction

UI/API を汎化して, 外部との接触点を interface とした Interaction Template を書いてみた. (→ どうですか?)

純粋関数的なものと副作用を持つものを分けている (とは言え CS ではほぼ副作用が重要).

そのカテゴリや必要に応じて group にする.

入門ガイドをより詳細に, より技術的にしたものになるかと思う.

Abstraction, Composition, Construction への参照を記述する.

### User Interface

ユーザが作業する場所と対象に基づいて, 以下のようなカテゴリに分ける.

- container
- graph editor
- account
- tab
- details
    - property
    - timeline

### ATProto

PDS との間の API を記述する (呼び出し部分が抽象化されているとして, その内部 API).

- lexicon (`app.conversensus.*` のレコード形式)
    - 永続化の形式なので、再現にはここが最重要。最初に書く
- 認証
- レコード
- firehose (ライブ同期の合図、#252)
- blob (画像)

firehose と blob は, CS が受け身になる接続点である.

### MCP

MCP Server との間の API を記述する (呼び出し部分が抽象化されているとして, その内部 API).

- 道具の一覧
- 道具は既存の op に 1 対 1 で対応する、という原則 (agent-actor D4)

### File System

(OS レベルの) ファイル・システムへの読み書きのインタフェイスについて記述する.

- 中心は `.conversensus` の形式 (export / import)
    - import で id を振り直す
    - template 参照を付け替える
    - 画像を base64 で同梱する
- OPFS はここではなく, Composition (グラフ保存) の側で扱う

### HTTP

Web からのアクセス (URI) について記述する.

- Deep Link の文法 (`#/v/<file>/<sheet>[/<branch>]?n=…&e=…&at=…`)
- COOP / COEP (配信の header)
- service worker の更新
- OAuth の戻り先 (redirect)

## Composition

機能性と品質属性を次元とする Template を作ってみた (→ どう?).

以下のような事柄を記述する.

- 全体アーキテクチャ
- アーキテクチャ選択の根拠
- アーキテクチャ・コンポネント
    - 仕様
- コンポネントの接続
    - シナリオ
- (→ 他にある?)

Abstraction, Interaction, Construction への参照を記述する.

領域として, 以下のようなものが考えられる. 領域ごとに group にする.

- authentication
- グラフ描画, 編集
- グラフ保存
    - local-first, OPFS, SQLite, PDS
- sync / live sync
    - range fetch、firehose。グラフ保存とは分ける
- offline / PWA
- versioning
- participation
- collaboration
- merger
- notice
- templating
- headless / agent
    - MCP server、常駐
- module 境界
    - core は module を import しない
- security
    - OAuth、COOP / COEP
- i18n

重なりやすい 3 つの領域は, 次のように分ける.

- versioning: 時間方向の分岐と合流 (trunk・branch・merge・過去の時点)
- participation: 誰が File に参加しているか (名簿・招待・参加期間)。誰が書けて、誰に届くか
- collaboration: 同時に書いた op がどう収束し、競合をどう見せるか (畳み込み・競合の扱い・通知)

品質属性の軸 (Point of View) のうち CS に固有のものは, local-first の可用性, 収束, 連合 (小さなサーバ・細い回線), security である.

## Construction

GitHub リポジトリ (場所など) への簡単な言及があればよい.

## Operation

以下の各サーバの運用 (リリースを含む) について必要な情報を網羅する.

- Conversensus (app)
- PDS
    - account
    - data
- MCP Server
- Document Server

これらをそれぞれ group にするといいと思う.

template はまだない.

グラフとしては, 以下のようなものになるだろうか.

- ワークフローやアクティビティ図
- 事象-対応-あるべき状態
- 手順 (前の状態 → 操作 → 確認)

template は #434 で書く.

## Appendix

- Toulmin Model
- metagraph
- 依頼・相談

## 実現方法

- 本番 PDS を利用する
    - 本番に直接書く。履歴と actor が残り, import で File・Sheet の id が振り直されてリンクが壊れることもない
- ClaudeCode から依頼し, MCP 経由で `CS KnowledgeGraph` ファイルに書いてもらう
    - template などはそこに置かれている
- (Conversensus の graph ではない) 図が必要な場合はどうするか?
    - excalidraw? mermaid? 専用の (editable な?) node があるとよい?
    - 当面は、画像にして image node として置き、元の文字列を property に残す (#431)
- template は, 必要に応じて議論の上で更新する
- 全部を一度にやらず, おおよそこのドキュメントの順に従って, 漸増的にやる
- 本番 PDS 向けの MCP の設定を用意する (#430)
- 念のため, 切りのいいところ (例えばリリース時) で .conversensus を github リポジトリに置くようにしよう

## その他

- CS KnowledgeGraph は, 当面 pds.conversensus.site で公開する
    - この File の DID を指定して, 直接 read-only で見られるようにする必要がある?
    - ATProto のレコードはもともと誰でも読める。足りないのは, 参加していない人が読むだけで開ける画面 (#432)
- グラフだけでは厳しいかもしれないので, (自動的に) markdown 化して, 入門ガイドと同じサイトに公開できるようにしたい
    - graphdown (人間向けの encoding) を出発点にする (#433)
