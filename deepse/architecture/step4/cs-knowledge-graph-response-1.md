# conversensus knowledge graph 構想 への review への response (1)

## 1. 「ゼロから再現できる」と「Construction はリポジトリそのもの」の関係

- この 2 つは、そのままだと少し食い違います。グラフだけで再現できるのか、リポジトリも込みなのかを一文で決めておくとよいと思います。案: 「振舞いと形式 (lexicon・op-log・ファイル形式・不変条件) はグラフだけで再現できる。実装の選択はリポジトリを参照する」。
- これに沿って、不変条件 (畳み込みの収束、往復、冪等など) を Abstraction か Composition の要素として持つことを提案します。CLAUDE.md の性質テストの方針 (「一般命題」) とそのまま対応します。

> その通りでいいと思います. cs-knoweldge-graph.md をそれに合わせて更新してください.
>
> 図への不変条件の追加は, issue として上げてください.

## 2. Abstraction のカテゴリ

- 5 つでおおむねよいと思いますが、op / op-log (op・batch・causal clock・projection) が抜けています。CS の正典は op-log なので、これが中心のカテゴリになるはずです。version の下に入れると、branch や merge と同じ段に並んでしまいます。ほかの候補:
  - actor / identity (DID・actor = did#端末・agent)。participation とは分けた方が明確です。
  - notice / folder (container の下でもよい)
  - 依頼 (request) は module なので、§拡張機能 の扱いでよいと思います。

> その通りでいいと思います. cs-knoweldge-graph.md をそれに合わせて更新してください.

## 3. Interaction の下部構造

- ATProto: XRPC の呼び出しより先に、lexicon (app.conversensus.* のレコード形式) を書くべきだと思います。永続化の形式なので、再現にはここが最重要です。加えて firehose (#252 のライブ同期の合図) と blob (画像) も、受け身の接続点としてここに入ります。
- File System: .conversensus の形式 (id の振り直し、template 参照の付け替え、画像の base64 同梱) が中心になります。OPFS は Composition (保存) の側だと思います。
- HTTP: Deep Link の文法 (#/v/<file>/<sheet>[/<branch>]?n=…&e=…&at=…) に加えて、COOP/COEP・service worker の更新・OAuth の戻り先 (redirect) も外から見える接触点です。
- MCP: 道具の一覧と、「op と 1 対 1 に対応する」という原則 (agent-actor D4) があれば足ります。

> その通りでいいと思います. cs-knoweldge-graph.md をそれに合わせて更新してください.

## 4. Composition の領域

- 候補の追加です。
  - sync / live sync (range fetch、firehose)。「グラフ保存」からは分けたいところです。
  - offline / PWA
  - merger、notice
  - headless / agent (MCP server、常駐)
  - module 境界 (core は module を import しない)
  - security (OAuth、COOP/COEP)
  - i18n
- participation・collaboration・versioning は境界が重なりやすいので、それぞれ何を扱うかを一行ずつ書いておくと、書き手 (agent を含む) が迷いません。品質属性の軸は、local-first の可用性、収束、連合 (小さなサーバ・細い回線)、security あたりが CS 固有だと思います。

> その通りでいいと思います. cs-knoweldge-graph.md をそれに合わせて更新してください.

## 5. 参照 (リンク) の安定性

- CS の Deep Link は n= / e= で node や edge まで指せるので、要素どうしのリンクは今の機能で書けます。ただし fileId と sheetId は import すると振り直されます。以前の方針は「開発用 PDS で下書き → 本番へ一度だけ import」でしたが、この文書は「本番 PDS を利用する」になっています。本番で直接書く方針に変えた、と理解してよいでしょうか。そうであればリンクは壊れません。そうでなければ、リンクは import の後に張る必要があります。
- GitHub へのリンクは、tag (v1.5.0) か commit を固定した permalink にすることを勧めます。「リリースごとに更新する」なら、main へのリンクは版とずれていきます。

> 本番にそのまま書く方針に変えました. 履歴や actor も残るし, リンクの問題も解消するので.
>
> GitHub へのリンクは tag を固定した permalink にするのがいいと思います. cs-knoweldge-graph.md に追記してください.

## 6. 実現方法・その他への回答

- 本番 PDS 向けの MCP 設定: 作ってください。開発用とは --data の置き場所を分けて (例: ~/.conversensus/agent-prod)、手元の SQLite が混ざらないようにします。agent の DID をこの File に招待する必要もあります。
- 図: 最初は、mermaid などから作った画像を image node として置き、元の文字列を property に残すのが安上がりです。編集できる専用の node は、使ってみて本当に要るかどうか分かってからで十分だと思います。
- read-only の公開: ATProto のレコードは もともと誰でも読めます。問題はアプリの画面で、ログインせず参加もしていない人がその File を開けるかどうかです。これは機能の追加 (issue) になります。
- markdown 化: graphdown (人間向けの encoding) がその出発点になります。
- Operation の template: 「事象 → 対応 → あるべき状態」の 3 種別に、「手順 (前の状態 → 操作 → 確認)」を加えることを提案します。元になる材料は、user-test-environment.md と各版のリリース確認手順書にすでにあります。

> それぞれを issue として上げてください.

## CS KnowledgeGraph へのレビュー

deepse/knowledge-graph/CS KnowledgeGraph.conversensus を読みました。template の読み替えの規則 (src/shared/src/template/fromSheet.ts) と突き合わせた結果です。中身が入っているのは、metagraph と template 3 枚です。aspect の 11 枚はまだ空です。

> それぞれを issue として上げました (これらは, もうすでに実装段階だとおもうので).
>
> この先の議論は, その issue 上で行いましょう.
