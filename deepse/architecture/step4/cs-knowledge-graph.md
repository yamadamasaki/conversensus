# Conversensus Knowledge Graph Requirement

## CS KnowledgeGraph

- CS (ConverSensus) についての wikipedia のようなもの
- 対象読者は, CS の **内部** について知りたい human (end-user, engineer), LM agent
- レベルは, とりあえずこれを知れば, CS をゼロから再現できること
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
- 拡張機能 (template, plugin) については, それぞれごとに, 五つの aspect と sheet の割り当ての仕方が異なっていてよい (一枚の sheet にまとめる, ある aspect は不要, など)
    - 別の aspect を付け加える必要がある場合もあるかも
- 一部 template を書いてみたが, 必要ならば随時追加/変更/削除をする

## Abstraction

Abstraction Template を用いる (→ 改善点があったら言って).

以下のようなカテゴリに分ける.

- graph
- container
- version
- participation
- template
- (→ こんな感じでよい?)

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

- 認証
- レコード

### MCP

MCP Server との間の API を記述する (呼び出し部分が抽象化されているとして, その内部 API).

### File System

(OS レベルの) ファイル・システムへの読み書きのインタフェイスについて記述する.

### HTTP

Web からのアクセス (URI) について記述する.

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
- versioning
- participation
- collaboration
- templating
- (→ 他にある?)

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

## Appendix

- Toulmin Model
- metagraph
- 依頼・相談

## 実現方法

- 本番 PDS を利用する
- ClaudeCode から依頼し, MCP 経由で `CS KnowledgeGraph` ファイルに書いてもらう
    - template などはそこに置かれている
- (Conversensus の graph ではない) 図が必要な場合はどうするか?
    - excalidraw? mermaid? 専用の (editable な?) node があるとよい?
- template は, 必要に応じて議論の上で更新する
- 全部を一度にやらず, おおよそこのドキュメントの順に従って, 漸増的にやる
- 本番 PDS 向けの MCP の設定を用意する?
- 念のため, 切りのいいところ (例えばリリース時) で .conversensus を github リポジトリに置くようにしよう

## その他

- CS KnowledgeGraph は, 当面 pds.conversensus.site で公開する
    - この File の DID を指定して, 直接 read-only で見られるようにする必要がある?
- グラフだけでは厳しいかもしれないので, (自動的に) markdown 化して, 入門ガイドと同じサイトに公開できるようにしたい
