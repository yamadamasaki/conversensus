---
order: 4
---

# User Interface

<a id="n-1fdf334c-4b3b-4cd4-ace6-a10d57589233"></a>

## container

<a id="n-0e12d9d0-c96c-4ac5-a804-9464e7ee1a50"></a>
**左サイドバー**

Folder・File・Sheet (と branch) のツリー。File / Sheet / Folder の作成・削除・名前・概要、Folder への移動、export / import、branch の作成。
並べ方 (v1.6.0、#443): 作成順か名前順か、昇順か降順かを選ぶと、Folder・File・Sheet のすべてに入れ子のまま同じく当たる。作成順は Folder なら作成日時、File と Sheet は今の並びの位置。名前順は数字を数として比べる。選んだ並びは端末ごとの見え方の好みなので localStorage に置き、op にしない (共有しない)。
制約: 中身のある Folder と File の最後の Sheet は削除できない。端末だけの File と同期していない File には印が出る

- triggers → [「+ Sheet を追加」/ ▾](#n-d65dc555-42e1-4a91-9aab-737b30fa187d)
- triggers → [Sheet をクリック / graph node をダブルクリック](#n-6d593af7-2dbc-41f0-80f7-1396ac31d13c)
- triggers → [Sheet の掴み手 (⋮⋮) を canvas へドラッグ](#n-2386803c-7059-4161-ae68-6983a41ad49b)
- refers-to → [**版の表示** (v1.8.0、#456)](#n-247606bf-cbe7-4115-b757-07e557c0813e)

<a id="n-718d2340-112d-46c2-afed-b78560919b35"></a>
**Abstraction: container**

- [File](abstraction.md#n-343eac22-a326-4fef-af6d-bee41af40fd1)
- [Sheet](abstraction.md#n-4e226edd-629b-4855-b159-1cf39ed6ae54)
- [Sheet の作成](abstraction.md#n-22e0cb43-451a-4a01-a37d-72e9e5f16e8f)
- [Metagraph](abstraction.md#n-7235335c-ef5a-40ba-aaf9-b42cec7f0b6a)
- [Folder](abstraction.md#n-528a47a0-c081-40ca-84c2-a8383d2dc069)

<a id="n-2669273f-71da-4a29-892e-5fd717cb8067"></a>
**container の画面**

- [Sidebar.tsx (左サイドバー)](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/client/src/Sidebar.tsx)
- [SearchPanel.tsx (⌘⇧F)](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/client/src/SearchPanel.tsx)
- [search/ (検索、v1.5.0)](https://github.com/yamadamasaki/conversensus/tree/v1.5.0/src/client/src/search)
- [folders/ (Folder)](https://github.com/yamadamasaki/conversensus/tree/v1.5.0/src/client/src/folders)
- [fileTransfer.ts (export / import)](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/client/src/files/fileTransfer.ts)
- [入門: グラフの置き場所](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/docs/introductory_guide_to_conversensus/ja/the_place_where_graph_lives.md)

v1.6.0 で変わったもの (v1.5.0 の後、#445):
- [folders/treeOrder.ts (ツリーの並べ方)](https://github.com/yamadamasaki/conversensus/blob/b17627abba46a8f6fdcb2129670e872a43a66689/src/client/src/folders/treeOrder.ts)
- [shared/src/search/ (検索の関数を shared へ移した、agent の search と共有)](https://github.com/yamadamasaki/conversensus/tree/b17627abba46a8f6fdcb2129670e872a43a66689/src/shared/src/search)

<a id="n-d65dc555-42e1-4a91-9aab-737b30fa187d"></a>
**「+ Sheet を追加」/ ▾**

- invokes → [Sheet を作る](#n-faea81ab-1296-4a85-ad68-6b1f41d0588f)

<a id="n-faea81ab-1296-4a85-ad68-6b1f41d0588f"></a>
**Sheet を作る**

sheet.create を書く。「+ Sheet を追加」では、File に template graph があれば当てるものを選べる (template はこのときだけ op に載る)。▾ からは metagraph・template graph・Toulmin model など特別な Sheet を作る。metagraph の graph node と Sheet は同期する

- affects → [左サイドバー](#n-0e12d9d0-c96c-4ac5-a804-9464e7ee1a50)
- affects → [metagraph の画面](#n-b590d785-3790-4d9a-ac6d-5f9841d3e9db)
- refers-to → [Abstraction: container](#n-718d2340-112d-46c2-afed-b78560919b35)

<a id="n-f5930541-7ea5-47b2-a6ea-1bde0e65777a"></a>
**File を export / import する**

.conversensus ファイルに書き出す・読み込む (形式は File System の Sheet)。import は id を振り直した新しい File になる

- affects → [左サイドバー](#n-0e12d9d0-c96c-4ac5-a804-9464e7ee1a50)
- refers-to → [container の画面](#n-2669273f-71da-4a29-892e-5fd717cb8067)

<a id="n-b590d785-3790-4d9a-ac6d-5f9841d3e9db"></a>
**metagraph の画面**

Sheet を graph node として並べる Sheet (File を作ると index ができる)。graph node を作る・消す・名前を変えると Sheet も作られ・消され (確認の後)・名前が変わる。graph node には変えられない label `graph` が付く

- triggers → [Sheet をクリック / graph node をダブルクリック](#n-6d593af7-2dbc-41f0-80f7-1396ac31d13c)
- refers-to → [Abstraction: container](#n-718d2340-112d-46c2-afed-b78560919b35)

<a id="n-6d593af7-2dbc-41f0-80f7-1396ac31d13c"></a>
**Sheet をクリック / graph node をダブルクリック**

- invokes → [Sheet をタブに開く](#n-db4cc3bf-667c-4f6a-80a3-c77110bd8dbc)

<a id="n-db4cc3bf-667c-4f6a-80a3-c77110bd8dbc"></a>
**Sheet をタブに開く**

アドレス (File・Sheet・branch) へ画面を移す。op は書かない (画面の状態だけを変える)

- affects → [タブ帯](#n-f741dc75-4a50-4f27-8157-fbd06ffb5795)

<a id="n-ce6b03b3-e857-4d11-8561-26bdc20710b2"></a>
**Folder に整理する**

Folder の作成・名前・階層化と、File の移動。Folder は actor ごとのもので op-log に載らず、他の参加者には見えない

- affects → [左サイドバー](#n-0e12d9d0-c96c-4ac5-a804-9464e7ee1a50)
- refers-to → [Abstraction: container](#n-718d2340-112d-46c2-afed-b78560919b35)
- refers-to → [container の画面](#n-2669273f-71da-4a29-892e-5fd717cb8067)

<a id="n-aae516ab-60f3-4fe1-8a9a-0d2c67006c53"></a>
**検索**

- 左サイドバーの検索欄: ツリーをその場で名前 (File・Sheet・Folder) で絞り込む
- ⌘⇧F のダイアログ: File をまたいで名前と node の中身を探す (trunk だけ)
- 結果を選ぶと、その node を画面の中央に寄せる。group の中の node も絶対座標で寄せる (v1.6.0、#442)
概要欄は対象外。Sheet 内・File をまたぐ検索の関数は shared にあり、agent の search と同じ

- triggers → [文字を入力 / ⌘⇧F](#n-f0e27019-b09f-4bce-b7ad-4e762b9294e0)
- is-part-of → [左サイドバー](#n-0e12d9d0-c96c-4ac5-a804-9464e7ee1a50)
- refers-to → [container の画面](#n-2669273f-71da-4a29-892e-5fd717cb8067)

<a id="n-2386803c-7059-4161-ae68-6983a41ad49b"></a>
**Sheet の掴み手 (⋮⋮) を canvas へドラッグ**

- invokes → [**参照の graph node を置く** (v1.7.0、#347)](#n-a480e8bd-a0d8-4c8c-88e8-eab20af9cf50)

<a id="n-a480e8bd-a0d8-4c8c-88e8-eab20af9cf50"></a>
**参照の graph node を置く** (v1.7.0、#347)

落とした所に、その Sheet を指す graph node を node.add で置く (undo 1 回で戻る)。大きさは Sheet の名前の字数から見積もる (幅は 320 まで、超えれば折り返して高くする。fit は DOM を測るので置く前には使えない)。
置けるのはふつうの Sheet で、見るだけのときは置けない。metagraph へは落とせない (導出の graph node と見分けが付かず、消したときの結果が違う)。
ダブルクリックで開き、「名前を変える」で Sheet の名前が変わる。消しても Sheet は消えない。指す Sheet が消えると破線の枠になり、開けず名前も変えられない。
掴み手は button ではなく span (Safari は button からドラッグを始めない)

- affects → [グラフの画面 (canvas)](#n-b345de5f-0cf7-4009-bed9-227b6dc5513c)

<a id="n-f45e138e-d566-4b5f-b06b-0bbf55f4cfbc"></a>
**Abstraction: 参照の graph node**

- [参照の graph node](abstraction.md#n-164e3bf5-b46b-4f80-b3d3-b0afa154fbe0)
- [Metagraph](abstraction.md#n-7235335c-ef5a-40ba-aaf9-b42cec7f0b6a)

<a id="n-dc0fcf25-be4a-4cfa-95c1-1195df64718f"></a>
**参照の graph node を置く画面** (v1.7.0、#347)

- [Sidebar.tsx (掴み手、L604-L617)](https://github.com/yamadamasaki/conversensus/blob/2412171e45c8371d1fa951c922dd02dde9645340/src/client/src/Sidebar.tsx#L604-L617)
- [graph/sheetRefDrop.ts (落とした Sheet → node.add)](https://github.com/yamadamasaki/conversensus/blob/2412171e45c8371d1fa951c922dd02dde9645340/src/client/src/graph/sheetRefDrop.ts)
- [GraphEditor.tsx (drop を受ける)](https://github.com/yamadamasaki/conversensus/blob/2412171e45c8371d1fa951c922dd02dde9645340/src/client/src/GraphEditor.tsx#L1029-L1062)
- [EditableNode.tsx (開く・名前を変える・消えた参照の破線)](https://github.com/yamadamasaki/conversensus/blob/2412171e45c8371d1fa951c922dd02dde9645340/src/client/src/EditableNode.tsx)
- [入門: graph の型 (ふつうの Sheet に graph node を置く)](https://github.com/yamadamasaki/conversensus/blob/main/docs/introductory_guide_to_conversensus/ja/graph_kata.md)

大きさの見積もり (sheetRefNodeSize) は v1.7.0 の準備で足した

<a id="n-9d9815cc-9667-4cf1-ae10-334617746190"></a>
**検索の結果**

当たった File・Sheet・Folder (・node) の一覧。選ぶとそこを開く

<a id="n-f0e27019-b09f-4bce-b7ad-4e762b9294e0"></a>
**文字を入力 / ⌘⇧F**

- invokes → [検索する](#n-b727f844-dba9-42a0-99e1-f99d50aefbbb)

<a id="n-b727f844-dba9-42a0-99e1-f99d50aefbbb"></a>
**検索する**

手元の projection を読むだけ

- returns → [検索の結果](#n-9d9815cc-9667-4cf1-ae10-334617746190)

<a id="n-247606bf-cbe7-4115-b757-07e557c0813e"></a>
**版の表示** (v1.8.0、#456)

左サイドバーのいちばん下に `版 v1.8.0 (<commit>)`。新しい版の知らせ (#262) と同じ build の印 (`__BUILD_ID__` = `<version>+<commit>.<時刻>`) から作るので、表示と知らせが比べる版が食い違わない。提供元が複数になると同じ版の名前でも中身が違いうるので commit まで見せる。印の全体は title に

- [AppVersion.tsx](https://github.com/yamadamasaki/conversensus/blob/main/src/client/src/AppVersion.tsx)
- [update/appVersion.ts](https://github.com/yamadamasaki/conversensus/blob/main/src/client/src/update/appVersion.ts)

<a id="n-1357c337-54a6-4996-bd63-68d4f39dcab7"></a>

## graph editor

<a id="n-b345de5f-0cf7-4009-bed9-227b6dc5513c"></a>
**グラフの画面 (canvas)**

タブの中で Sheet の graph を描き、編集する。左下に拡大・縮小 (下限 0.05)・fit・編集不可のボタン、右下に map。複数選択・削除・copy / paste は OS の作法

- triggers → [**空所をダブルクリック** (group の中なら子として)](#n-63fdf9cf-ccdc-4e8e-9d86-6a7b13baa4b4)
- triggers → [画像ファイルを drop](#n-032f2c2e-5bc8-4cd1-9e1e-fe448fbc14b9)
- triggers → [編集不可のボタン (左下)](#n-b3d8406b-fc01-4ba9-8706-fcb6eb31b746)

<a id="n-8da01f02-dfb0-4421-804c-a991323783bb"></a>
**graph editor の画面**

- [GraphEditor.tsx (canvas・接続の判断)](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/client/src/GraphEditor.tsx)
- [EditableNode.tsx・GroupNode.tsx・ImageNode.tsx (node)](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/client/src/EditableNode.tsx)
- [EditableLabelEdge.tsx (edge)](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/client/src/EditableLabelEdge.tsx)
- [NodeTypeMenu.tsx・EdgeKindMenu.tsx (種類のメニュー)](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/client/src/NodeTypeMenu.tsx)
- [GraphHeader.tsx (header)](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/client/src/GraphHeader.tsx)
- [invertEvent.ts (undo)](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/client/src/events/invertEvent.ts)
- [ConflictList.tsx (merger の衝突の一覧)](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/client/src/ConflictList.tsx)
- [入門: グラフで考える](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/docs/introductory_guide_to_conversensus/ja/thinking_with_graphs.md)

v1.6.0 で足したもの (v1.5.0 の後、#445 #446):
- [graph/NodeBottomBar.tsx (node の下の帯: fit・focus・つながり)](https://github.com/yamadamasaki/conversensus/blob/b17627abba46a8f6fdcb2129670e872a43a66689/src/client/src/graph/NodeBottomBar.tsx)
- [graph/nodeFit.ts (fit の大きさ)](https://github.com/yamadamasaki/conversensus/blob/b17627abba46a8f6fdcb2129670e872a43a66689/src/client/src/graph/nodeFit.ts)
- [graph/ConnectionsPanel.tsx (つながりのダイアログ)](https://github.com/yamadamasaki/conversensus/blob/b17627abba46a8f6fdcb2129670e872a43a66689/src/client/src/graph/ConnectionsPanel.tsx)
- [graph/panelPlacement.ts (押した所の近くに置く)](https://github.com/yamadamasaki/conversensus/blob/b17627abba46a8f6fdcb2129670e872a43a66689/src/client/src/graph/panelPlacement.ts)
- [graph/arrange.ts (整える)](https://github.com/yamadamasaki/conversensus/blob/b17627abba46a8f6fdcb2129670e872a43a66689/src/client/src/graph/arrange.ts)
- [graph/selfLoop.ts (自己ループの弧)](https://github.com/yamadamasaki/conversensus/blob/b17627abba46a8f6fdcb2129670e872a43a66689/src/client/src/graph/selfLoop.ts)
- [graph/revealPoint.ts (検索・つながりから中央に寄せる)](https://github.com/yamadamasaki/conversensus/blob/b17627abba46a8f6fdcb2129670e872a43a66689/src/client/src/graph/revealPoint.ts)
- [計画 cskg-tools-2.md](https://github.com/yamadamasaki/conversensus/blob/b17627abba46a8f6fdcb2129670e872a43a66689/deepse/plans/cskg-tools-2.md)

<a id="n-63fdf9cf-ccdc-4e8e-9d86-6a7b13baa4b4"></a>
**空所をダブルクリック** (group の中なら子として)

- invokes → [node を作る](#n-53aa1b87-003b-4a7f-887f-a4e54272a7a9)

<a id="n-107b89f2-0a42-4d45-b0af-dac3782150ce"></a>
**画像を置く**

画像そのものは blob に置き、op には参照だけを載せる (base64 を op に載せるとレコードの上限に当たる)

- affects → [node](#n-371054c8-8cf4-43ea-903e-003df2b9fe9a)

<a id="n-032f2c2e-5bc8-4cd1-9e1e-fe448fbc14b9"></a>
**画像ファイルを drop**

- invokes → [画像を置く](#n-107b89f2-0a42-4d45-b0af-dac3782150ce)

<a id="n-217d2e1a-8fe9-499b-aa31-11e1a8b8e47f"></a>
**node を drag / 枠や四隅を drag**

- invokes → [移動する・大きさを変える・group に出し入れする](#n-8eb5067c-7167-4ae5-b8fa-2161701c3736)

<a id="n-53aa1b87-003b-4a7f-887f-a4e54272a7a9"></a>
**node を作る**

種類のメニュー: 見た目 (markdown・group・画像) と、その下に字下げで当たっている template の種類。種類を選ぶと種別プロパティと module の既定値が付く。metagraph では「グラフ」も選べる (Sheet が作られる)

- affects → [node](#n-371054c8-8cf4-43ea-903e-003df2b9fe9a)

<a id="n-371054c8-8cf4-43ea-903e-003df2b9fe9a"></a>
**node**

markdown (簡易な markdown を整形)・group (見出しが本文、子を出し入れ)・画像 (URL か drop)。選ぶと上辺に label の口、下辺に帯 (v1.6.0): markdown と画像は **fit**、group は **focus**、どれにも **つながり**。四辺の白丸が接続点。右下に書いた人の avatar (先頭が作った人、agent は bot の印)。template の本文は空の間だけ薄く出る

- triggers → [**本文・label を編集する** (node をダブルクリック・label の口・edge をダブルクリック)](#n-4ede2b90-67a2-49c0-9231-2e374f3b108c)
- triggers → [接続点から drag して別の接続点に drop](#n-a469a76b-de17-4880-9630-965f9ae0cfad)
- triggers → [node を drag / 枠や四隅を drag](#n-217d2e1a-8fe9-499b-aa31-11e1a8b8e47f)
- is-part-of → [グラフの画面 (canvas)](#n-b345de5f-0cf7-4009-bed9-227b6dc5513c)
- refers-to → [graph editor の画面](#n-8da01f02-dfb0-4421-804c-a991323783bb)
- triggers → [**node の下の帯のボタンを押す** (fit・focus・つながり)](#n-9e4870be-ba22-41cc-893b-beeb76751911)

<a id="n-a2fb7095-9165-4979-a2cc-fee62ad91e05"></a>
**Abstraction: graph と merge**

- [Node](abstraction.md#n-2b881737-636e-4954-8943-794cd1892f87)
- [Edge](abstraction.md#n-55d9004b-c7a2-4f74-98a1-80ea970c5a3b)
- [Group](abstraction.md#n-e629cce3-d2b7-4eda-9d1f-bd531f39e569)
- [Image node](abstraction.md#n-b2b805be-e408-408c-93ee-61edfc23ecb9)
- [Layout](abstraction.md#n-ed271404-9efc-443e-8875-50abb4ad3edd)
- [グループ化 / 解除](abstraction.md#n-2f4234fb-1ead-468a-950c-0cdf74d0539b)
- [書いた人](abstraction.md#n-8bc43d00-e1b3-457b-a8b1-cbe7857196cf)
- [接続の規則で判断する](abstraction.md#n-81f196ca-0ba2-463f-8b76-fba6be059d43)
- [Merge (explicit)](abstraction.md#n-90172c1e-9189-49c0-9f11-a6fc6108cb54)

<a id="n-a469a76b-de17-4880-9630-965f9ae0cfad"></a>
**接続点から drag して別の接続点に drop**

- invokes → [edge を繋ぐ・繋ぎ替える](#n-212f7172-3bb4-40f6-a593-fce73d28c7d3)

<a id="n-47baeead-a54d-4341-a0b2-e4048f1c989a"></a>
**本文・label を書く**

op を出す。template が決めた label (種類の名前) は変えられない。書いた人に数えられる

- affects → [node](#n-371054c8-8cf4-43ea-903e-003df2b9fe9a)

<a id="n-212f7172-3bb4-40f6-a593-fce73d28c7d3"></a>
**edge を繋ぐ・繋ぎ替える**

template の要素どうしで規則に無い組は繋がせない。種類の候補が 1 つなら自動で付け、複数あるか「任意」の端があればメニューで選ぶ (「ラベルなしで繋ぐ」も)。両端の無い edge は存在できない

- affects → [edge](#n-a5bdb21b-bfec-405b-b4fe-16be5f102317)
- refers-to → [Abstraction: graph と merge](#n-a2fb7095-9165-4979-a2cc-fee62ad91e05)

<a id="n-9e4870be-ba22-41cc-893b-beeb76751911"></a>
**node の下の帯のボタンを押す** (fit・focus・つながり)

- invokes → [**fit する** (v1.6.0、#440)](#n-faa3cabc-f2cd-4016-a01c-b91aa61c7df3)
- invokes → [**group に focus する** (v1.6.0、#440)](#n-887d9de0-4a41-4818-896f-e828bdebe2c7)
- invokes → [**つながりを一覧にする** (v1.6.0、#441)](#n-08d1072a-b832-4059-8080-95750a70ea14)

<a id="n-8eb5067c-7167-4ae5-b8fa-2161701c3736"></a>
**移動する・大きさを変える・group に出し入れする**

layout の op を出す (書いた人には数えない)。group に入れると座標は親からの相対になり、子が外にはみ出すと group の枠が広がる

- affects → [node](#n-371054c8-8cf4-43ea-903e-003df2b9fe9a)
- refers-to → [Abstraction: graph と merge](#n-a2fb7095-9165-4979-a2cc-fee62ad91e05)

<a id="n-4ede2b90-67a2-49c0-9231-2e374f3b108c"></a>
**本文・label を編集する** (node をダブルクリック・label の口・edge をダブルクリック)

- invokes → [本文・label を書く](#n-47baeead-a54d-4341-a0b2-e4048f1c989a)

<a id="n-faa3cabc-f2cd-4016-a01c-b91aa61c7df3"></a>
**fit する** (v1.6.0、#440)

中身に合わせた大きさにする。markdown は本文がスクロール無しで全部見える大きさのうち黄金比 (横長) の最も小さいもの、画像は元の大きさに枠の分を足したもの (上限なし)。大きさの変更 (`NODE_RESIZED` → node.setLayout) なので undo できる。手で縮めた後の node にも効く

- affects → [node](#n-371054c8-8cf4-43ea-903e-003df2b9fe9a)

<a id="n-08d1072a-b832-4059-8080-95750a70ea14"></a>
**つながりを一覧にする** (v1.6.0、#441)

その node から edge (向きを問わない) で段数 (1〜3) までつながる node を、段ごとの木にする。幅優先で、node は最も近い段で 1 度だけ展開し、輪・平行な edge・自己ループは行に出すが先へは進まない。group の親子はたどらない。計算は shared の `neighborhood` (agent の read_node と同じ)

- affects → [**つながりのダイアログ** (v1.6.0、#441)](#n-740878ce-83f7-42e6-84ae-24614380e090)

<a id="n-887d9de0-4a41-4818-896f-e828bdebe2c7"></a>
**group に focus する** (v1.6.0、#440)

その group が画面いっぱいに入るよう拡大・移動する。見え方を変えるだけで op は出さない (group の大きさは変えない)。小さい group は拡大の上限で止まる

- affects → [グラフの画面 (canvas)](#n-b345de5f-0cf7-4009-bed9-227b6dc5513c)

<a id="n-a5bdb21b-bfec-405b-b4fe-16be5f102317"></a>
**edge**

label、選ぶとその下に書いた人。右クリックで線の種類 (曲線など)。template の規則を外れた edge は警告色の破線で、マウスを重ねると理由が出る。自己ループ (始点と終点が同じ node) は node の外を回る弧で描く (v1.6.0、#438。接続点の無いときは上辺から出て右辺へ戻る)。group の中の edge の label は group の背景に隠れない

- triggers → [**本文・label を編集する** (node をダブルクリック・label の口・edge をダブルクリック)](#n-4ede2b90-67a2-49c0-9231-2e374f3b108c)
- is-part-of → [グラフの画面 (canvas)](#n-b345de5f-0cf7-4009-bed9-227b6dc5513c)
- refers-to → [Abstraction: graph と merge](#n-a2fb7095-9165-4979-a2cc-fee62ad91e05)
- refers-to → [graph editor の画面](#n-8da01f02-dfb0-4421-804c-a991323783bb)

<a id="n-b3d8406b-fc01-4ba9-8706-fcb6eb31b746"></a>
**編集不可のボタン (左下)**

- invokes → [編集不可を切り替える](#n-bc4303ae-8c8b-49be-b5d0-6efd317e11bb)

<a id="n-bc4303ae-8c8b-49be-b5d0-6efd317e11bb"></a>
**編集不可を切り替える**

誤って動かさないための、手元だけの切り替え (op は書かない)

- changes → [読み取り専用](#n-33796c2e-2ae9-4964-98fe-c9b02c927759)

<a id="n-33796c2e-2ae9-4964-98fe-c9b02c927759"></a>
**読み取り専用**

graph を編集できない状態。理由: 編集不可のボタン・取り込み中 (再参加の同期)・過去の時点のタブ・merger の merge 元と merge 先・閉じた branch

<a id="n-7035a088-456d-4df8-ba5f-4d7d2773ce7c"></a>
**undo / redo**

自分の直前の操作の逆を、新しい op として書く (履歴は消さない)。積み上げは手元だけ。相手に届く行為 (依頼を送るなど) は積まない

- affects → [グラフの画面 (canvas)](#n-b345de5f-0cf7-4009-bed9-227b6dc5513c)
- refers-to → [graph editor の画面](#n-8da01f02-dfb0-4421-804c-a991323783bb)

<a id="n-e79afd57-c87b-4a16-90a5-29430d2d213e"></a>
**整える** (v1.6.0、#444)

重なった node を、大きさを変えずに右か下へ逃がす。
- 縦にも横にも重なる 2 つは、押す量の小さい方の軸で逃がす
- 押した node より右 (下) から始まる node も同じだけずらし、既存の間隔を保つ
- group は内側から解き、中身を包むよう広げてから外側の階層で 1 つの node として解く
- 2 つ以上選んでいればそれらだけ、そうでなければ Sheet 全体
1 回の操作 = `NODES_ARRANGED` = node.setLayout の 1 batch (undo 1 回)。読み取り専用では押せない

- affects → [node](#n-371054c8-8cf4-43ea-903e-003df2b9fe9a)

<a id="n-2ef1a635-2430-4a36-a3c9-c62b6e34881d"></a>
**header**

左に File 名・Sheet 名、右に操作: Sheet 内検索・property (右サイドバー)・map・avatar の表示・undo / redo・グループ化 / 解除・整える (v1.6.0)・png 書き出し・この view のリンクを写す・(branch では) commit / merge。幅が足りなければ畳む

- triggers → [header のボタンを押す](#n-e6c2a14e-209f-468e-80f0-59990ecf2db5)
- associates-with → [グラフの画面 (canvas)](#n-b345de5f-0cf7-4009-bed9-227b6dc5513c)
- refers-to → [graph editor の画面](#n-8da01f02-dfb0-4421-804c-a991323783bb)
- associates-with → [右サイドバー](#n-5bfdccc7-1de7-4061-825b-58f53db16fe2)

<a id="n-e6c2a14e-209f-468e-80f0-59990ecf2db5"></a>
**header のボタンを押す**

- invokes → [グループ化する / 解除する](#n-61ce8bc4-7bba-4375-8cf0-d2bd3c3cc28e)
- invokes → [undo / redo](#n-7035a088-456d-4df8-ba5f-4d7d2773ce7c)
- invokes → [png に書き出す](#n-d57b6add-a91a-4318-a0af-60817636b707)
- invokes → [この view のリンクを写す](#n-cd10a6a0-4f41-4a02-93d7-15b50a887c79)
- invokes → [**整える** (v1.6.0、#444)](#n-e79afd57-c87b-4a16-90a5-29430d2d213e)

<a id="n-61ce8bc4-7bba-4375-8cf0-d2bd3c3cc28e"></a>
**グループ化する / 解除する**

選んだ node を新しい group に入れる。解除すると子は外側の親へ移り、group は消える

- affects → [node](#n-371054c8-8cf4-43ea-903e-003df2b9fe9a)
- refers-to → [Abstraction: graph と merge](#n-a2fb7095-9165-4979-a2cc-fee62ad91e05)

<a id="n-d57b6add-a91a-4318-a0af-60817636b707"></a>
**png に書き出す**

いまの graph を画像にして保存する。op は書かない

- returns → [png 画像](#n-a2df559c-ed37-4302-a79a-9704475bf8f2)

<a id="n-a2df559c-ed37-4302-a79a-9704475bf8f2"></a>
**png 画像**

<a id="n-cd10a6a0-4f41-4a02-93d7-15b50a887c79"></a>
**この view のリンクを写す**

見ている view のアドレス (File・Sheet・branch・時点・強調) を Deep Link にしてクリップボードへ (文法は HTTP の Sheet)

- returns → [Deep Link](#n-54ed2ce1-2d2d-44a1-bea1-9d40d759a5dc)

<a id="n-54ed2ce1-2d2d-44a1-bea1-9d40d759a5dc"></a>
**Deep Link**

`https://app.conversensus.site/#/v/<file>/<sheet>[/<branch>]?n=…&e=…&at=…&by=…`

`by` はリンクを写した人の DID (v1.8.0 #432)。「この view のリンクを写す」でだけ載せる。手元に無い File を、`by` を名簿の起点にして読むだけの画面で開くのに使う

<a id="n-5be0baba-2991-4470-94fc-a89e1322ea76"></a>
**merger の画面**

上に merge 元 (branch の開いた時点の姿) と merge 先 (trunk)、下に merge 後と衝突の一覧 (conflict list)。編集できるのは merge 後だけ。内容・構造の衝突があるとき、または保留した衝突を決めるときに開く

- triggers → [要素を右クリック →「merge 後に取り込む」](#n-5326c516-5206-4e39-bbbd-c67907219fe6)
- triggers → [衝突をすべて確かめて理由を書き「merge」](#n-281ccd9a-e1e3-4203-9da9-37e74867565a)
- associates-with → [グラフの画面 (canvas)](#n-b345de5f-0cf7-4009-bed9-227b6dc5513c)
- refers-to → [graph editor の画面](#n-8da01f02-dfb0-4421-804c-a991323783bb)
- associates-with → [タブ帯](#n-f741dc75-4a50-4f27-8157-fbd06ffb5795)

<a id="n-5326c516-5206-4e39-bbbd-c67907219fe6"></a>
**要素を右クリック →「merge 後に取り込む」**

- invokes → [merge 後をその要素の姿に揃える](#n-9f214c50-6eff-412d-8d84-9b3db51d1e6c)

<a id="n-9f214c50-6eff-412d-8d84-9b3db51d1e6c"></a>
**merge 後をその要素の姿に揃える**

- affects → [merger の画面](#n-5be0baba-2991-4470-94fc-a89e1322ea76)

<a id="n-281ccd9a-e1e3-4203-9da9-37e74867565a"></a>
**衝突をすべて確かめて理由を書き「merge」**

- invokes → [merge する](#n-32ea24f4-0de3-4ab2-9ce2-080a27cfdd7a)

<a id="n-32ea24f4-0de3-4ab2-9ce2-080a27cfdd7a"></a>
**merge する**

merge 後の姿を trunk に取り込む (branch の batch の写しを trunk の先に足す)。branch は存続する

- affects → [グラフの画面 (canvas)](#n-b345de5f-0cf7-4009-bed9-227b6dc5513c)
- refers-to → [Abstraction: graph と merge](#n-a2fb7095-9165-4979-a2cc-fee62ad91e05)

<a id="n-740878ce-83f7-42e6-84ae-24614380e090"></a>
**つながりのダイアログ** (v1.6.0、#441)

「つながり」を押した所の近くに浮かぶ (はみ出すなら画面の内側へ寄せ、下に入らなければ上に出す)。覆いは敷かない。行は `→ label → 相手` (出る edge) か `← label ← 相手` (入る edge) で、段ごとに字下げ。相手は label と本文の先頭 (markdown の印を落とす)。中で段数 (1〜3) を選ぶ。Esc か × で閉じ、node が消えれば閉じる

- triggers → [ダイアログの行を押す](#n-91fe1639-e82f-41d1-9591-771a79638b75)
- refers-to → [graph editor の画面](#n-8da01f02-dfb0-4421-804c-a991323783bb)

<a id="n-91fe1639-e82f-41d1-9591-771a79638b75"></a>
**ダイアログの行を押す**

- invokes → [その node を選んで中央に寄せる](#n-50d5c587-c169-4c7a-95e8-4b78ea7625ef)

<a id="n-50d5c587-c169-4c7a-95e8-4b78ea7625ef"></a>
**その node を選んで中央に寄せる**

検索の結果を選んだときと同じ寄せ方 (group の中の node も絶対座標で)。ダイアログは開いたまま、位置も動かさない — 次々にたどれるように

- affects → [グラフの画面 (canvas)](#n-b345de5f-0cf7-4009-bed9-227b6dc5513c)

<a id="n-b0a8ccc3-e445-43cf-9b5d-f01b7cb986e0"></a>

## account

<a id="n-708969aa-fb6c-449d-a688-6d44776ef37f"></a>
**保存の警告の帯**

- 未ログインで、この端末にだけある編集の件数 (押すとログイン)
- この端末だけの File がブラウザに消されうる (保存の永続化を断られた端末だけ。閉じられない)
- プライベート・ブラウズなど「この窓では保存できません」

- triggers → [「ログイン」/ PDS から戻る](#n-e2e7c9b1-6d7e-4583-bd7e-4d179bf25fda)

<a id="n-9355017a-4f62-4d42-85e3-51e81f73b8aa"></a>
**account の画面**

- [AtprotoLoginDialog.tsx (ログイン)](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/client/src/AtprotoLoginDialog.tsx)
- [LocalOnlyBanner.tsx・StorageAtRiskBanner.tsx (保存の警告)](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/client/src/LocalOnlyBanner.tsx)
- [SyncStatusIndicator.tsx (同期の状態)](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/client/src/SyncStatusIndicator.tsx)
- [InvitationDialog.tsx (参加者一覧・参加依頼・agent の印)](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/client/src/InvitationDialog.tsx)
- [ParticipateDialog.tsx (参加コードを貼る)](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/client/src/ParticipateDialog.tsx)
- [AcceptInvitationDialog.tsx (確かめて承認)](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/client/src/AcceptInvitationDialog.tsx)
- [ParticipationHistoryDialog.tsx (参加履歴)](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/client/src/ParticipationHistoryDialog.tsx)
- [useParticipation.ts](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/client/src/hooks/useParticipation.ts)
- [入門: 始める](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/docs/introductory_guide_to_conversensus/ja/lets_get_started.md)
- [入門: グラフで対話する](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/docs/introductory_guide_to_conversensus/ja/interact_with_graphs.md)

<a id="n-9912eabd-d079-4236-bd77-cdb3de90235c"></a>
**ログインのダイアログ**

ハンドル (か PDS) を入れ、自分の PDS のページで OAuth のログインをして戻ってくる。ログアウトもここから

- triggers → [「ログイン」/ PDS から戻る](#n-e2e7c9b1-6d7e-4583-bd7e-4d179bf25fda)
- refers-to → [account の画面](#n-9355017a-4f62-4d42-85e3-51e81f73b8aa)

<a id="n-e2e7c9b1-6d7e-4583-bd7e-4d179bf25fda"></a>
**「ログイン」/ PDS から戻る**

- invokes → [ログインする](#n-0faae5e9-e57f-4492-b351-16493fe5f665)

<a id="n-0faae5e9-e57f-4492-b351-16493fe5f665"></a>
**ログインする**

session を得て、actor を `<DID>#<deviceId>` にする。参加している File を PDS から読み込む

- changes → [ログインの状態](#n-f0372429-2d2f-4af6-82fc-73b374883d92)
- affects → [端末だけの File を訊くダイアログ](#n-83b4ee09-3777-47b4-8c93-ff24cef98ee7)

<a id="n-10e00179-d1c3-4ec9-ac0e-fea610632510"></a>
**Abstraction: actor と participation**

- [Actor](abstraction.md#n-b21bc598-988a-4507-9a83-9a9f5896886e)
- [ログイン](abstraction.md#n-3c2f05d5-2a81-4330-8908-8d2d6ddc00b5)
- [未ログインの編集の出し直し](abstraction.md#n-660d5b4d-b448-454f-b320-99cae1d35774)
- [Agent の宣言と裏付け](abstraction.md#n-43413b44-c3f1-449b-aa59-ba231e2953b9)
- [名簿](abstraction.md#n-cb2f4f17-4d35-40b8-83a1-3ad780f0863b)
- [参加コード](abstraction.md#n-ce9f5d61-6f6f-4c8d-a83e-3f74013999e2)
- [招待](abstraction.md#n-c549d24c-c042-455c-bb73-e9c45a23cbf5)
- [承認](abstraction.md#n-2825844b-2cff-4ba8-9a1c-57927de3e99c)
- [取りやめ / 取り消し](abstraction.md#n-10925e0b-2581-4827-bf90-c515424fd1cb)
- [引き取り](abstraction.md#n-1eb444ad-03c7-4e44-a0ca-f7f8fdea4a9f)
- [再参加の同期](abstraction.md#n-bcf73351-c995-4391-ba54-832e3e648ca7)

<a id="n-f0372429-2d2f-4af6-82fc-73b374883d92"></a>
**ログインの状態**

未ログイン (actor は `local#<deviceId>`、編集はこの端末だけ) / ログイン中

<a id="n-83b4ee09-3777-47b4-8c93-ff24cef98ee7"></a>
**端末だけの File を訊くダイアログ**

ログインしたとき、未ログインで作った File ごとに「アカウントに保存する」か「この端末に残す」かを訊く。残した File も後で File の詳細から保存できる

- triggers → [「アカウントに保存する」を選ぶ](#n-03e55df3-1e77-4a63-890b-94f890447694)

<a id="n-03e55df3-1e77-4a63-890b-94f890447694"></a>
**「アカウントに保存する」を選ぶ**

- invokes → [未ログインの編集を出し直す](#n-52ef1f5a-8d88-4a4e-a568-08ad067e82ee)

<a id="n-52ef1f5a-8d88-4a4e-a568-08ad067e82ee"></a>
**未ログインの編集を出し直す**

`local#…` で書いた batch を自分の actor に書き換えて PDS に送る。「この端末に残す」なら名前も含めて何も送らない

- affects → [保存の警告の帯](#n-708969aa-fb6c-449d-a688-6d44776ef37f)
- refers-to → [Abstraction: actor と participation](#n-10e00179-d1c3-4ec9-ac0e-fea610632510)

<a id="n-f6c7aea7-9a88-4eac-9047-58be1aada30e"></a>
**同期の状態**

未送信の件数を見せる (送信は best-effort なので、失敗に気づけるように)。ログイン中は「今すぐ同期」を常に出す

- triggers → [「今すぐ同期」](#n-c4ef0a43-1bab-437f-ad85-7ab3d6e75194)
- refers-to → [account の画面](#n-9355017a-4f62-4d42-85e3-51e81f73b8aa)

<a id="n-c4ef0a43-1bab-437f-ad85-7ab3d6e75194"></a>
**「今すぐ同期」**

- invokes → [送信して受信する](#n-d7855496-dfa5-4931-a9d1-2bab629a550c)

<a id="n-d7855496-dfa5-4931-a9d1-2bab629a550c"></a>
**送信して受信する**

未送信の batch を送り、参加者の PDS から手元に無い batch を引く

- affects → [同期の状態](#n-f6c7aea7-9a88-4eac-9047-58be1aada30e)

<a id="n-a9fed14a-a034-4210-a4c4-1bfd4c674271"></a>
**参加依頼の欄**

参加者一覧のダイアログの中。ハンドル名を入れて参加を依頼し、参加コードをコピーして相手に渡す。依頼中の行からキャンセル (取り消し) する

- triggers → [ハンドル名を入れて「依頼」](#n-c5bc42cb-12a3-4bda-9074-0dfab400e052)
- triggers → [「参加を取りやめる」/ 依頼のキャンセル](#n-870f23ea-86af-4f55-81a3-d20ba450335e)
- is-part-of → [参加者一覧のダイアログ](#n-a894898f-0b64-452c-b5cc-c028be32332d)

<a id="n-c5bc42cb-12a3-4bda-9074-0dfab400e052"></a>
**ハンドル名を入れて「依頼」**

- invokes → [参加を依頼する](#n-b373a06f-25bc-469a-b2bb-53d8797b4308)

<a id="n-b373a06f-25bc-469a-b2bb-53d8797b4308"></a>
**参加を依頼する**

ハンドルを DID に解いて participation.invite を自分の repo に書き、参加コードを作る

- returns → [参加コード](#n-930e606e-5760-412c-bf1b-b3577fefcac0)
- changes → [依頼中](#n-4ce4b5e8-673e-4afb-896a-4ee23cb176d4)

<a id="n-930e606e-5760-412c-bf1b-b3577fefcac0"></a>
**参加コード**

`{v, f, i, t}` を base64url にした文字列 (秘密ではない)

- refers-to → [Abstraction: actor と participation](#n-10e00179-d1c3-4ec9-ac0e-fea610632510)

<a id="n-b775f2bd-7b9e-4602-b43b-22f9966da376"></a>
**参加のダイアログ**

受け取った参加コードを貼る。ここではまだ参加しない — コードを検めて、何に参加するのか (File・依頼した人) を見せてから承認する。貼り間違いと古いコードは理由を分けて出す

- triggers → [参加コードを入れて「参加」](#n-3d0723b8-4e7c-4d30-a2b5-b7301c4b2a08)
- refers-to → [account の画面](#n-9355017a-4f62-4d42-85e3-51e81f73b8aa)

<a id="n-3d0723b8-4e7c-4d30-a2b5-b7301c4b2a08"></a>
**参加コードを入れて「参加」**

- invokes → [参加する](#n-8dc59c2d-55f6-4f80-a944-6ef4f8ce34a3)

<a id="n-156ffe60-463f-4d77-916a-106e89afda31"></a>
**取りやめる / 取り消す**

participation.resign (自分) / revoke (他人の依頼・参加) を書く。手元の File は残るが同期は止まり、左サイドバーに「同期していません」

- changes → [離脱中](#n-1e50f8c1-bea9-48c6-87f0-7965b35031ab)

<a id="n-fefdc4e0-da62-4f90-bc24-397baea02c48"></a>
**「この File を引き取る」**

- invokes → [引き取る](#n-e5ea00f5-2b1c-43d4-8f45-0d7cd5b50efd)

<a id="n-4ce4b5e8-673e-4afb-896a-4ee23cb176d4"></a>
**依頼中**

participation.invite が書かれ、まだ承認されていない

<a id="n-d23ad8dd-f0ee-4bc3-ac05-cc2487efe84d"></a>
**参加 (名簿の上の 1 人)**

依頼中 —承認→ 参加中 —取りやめ / 取り消し→ 離脱中。依頼中に取り消されても離脱中。誰も参加していなければ —引き取り→ 参加中。状態は判断ログの畳み込みで決まる

- has-a → [依頼中](#n-4ce4b5e8-673e-4afb-896a-4ee23cb176d4)
- has-a → [参加中](#n-c42c8773-b4c8-46e0-b344-74cd6fa77073)
- has-a → [離脱中](#n-1e50f8c1-bea9-48c6-87f0-7965b35031ab)
- has-a → [ハンドル名を入れて「依頼」](#n-c5bc42cb-12a3-4bda-9074-0dfab400e052)
- has-a → [参加コードを入れて「参加」](#n-3d0723b8-4e7c-4d30-a2b5-b7301c4b2a08)
- has-a → [「参加を取りやめる」/ 依頼のキャンセル](#n-870f23ea-86af-4f55-81a3-d20ba450335e)
- has-a → [「この File を引き取る」](#n-fefdc4e0-da62-4f90-bc24-397baea02c48)
- refers-to → [Abstraction: actor と participation](#n-10e00179-d1c3-4ec9-ac0e-fea610632510)
- 図 → [参加 (状態遷移)](#n-38e30463-24d0-42a5-9d49-b0fea1a96b00)

<a id="n-8dc59c2d-55f6-4f80-a944-6ef4f8ce34a3"></a>
**参加する**

participation.accept を自分の repo に書き (依頼した人の DID を道しるべに持つ)、File を読み込む。取り込みが済むまで読み取り専用

- changes → [参加中](#n-c42c8773-b4c8-46e0-b344-74cd6fa77073)
- affects → [参加者一覧のダイアログ](#n-a894898f-0b64-452c-b5cc-c028be32332d)

<a id="n-c42c8773-b4c8-46e0-b344-74cd6fa77073"></a>
**参加中**

同期する。再参加の直後は取り込みが済むまで読み取り専用

<a id="n-870f23ea-86af-4f55-81a3-d20ba450335e"></a>
**「参加を取りやめる」/ 依頼のキャンセル**

- invokes → [取りやめる / 取り消す](#n-156ffe60-463f-4d77-916a-106e89afda31)

<a id="n-e5ea00f5-2b1c-43d4-8f45-0d7cd5b50efd"></a>
**引き取る**

誰も参加していない File に participation.reopen を書き、再び参加者になる

- changes → [参加中](#n-c42c8773-b4c8-46e0-b344-74cd6fa77073)

<a id="n-a894898f-0b64-452c-b5cc-c028be32332d"></a>
**参加者一覧のダイアログ**

参加者の行ごとに状態 (依頼中・参加中・離脱中。取りやめと取り消しは「離脱中」に畳む) と操作 (依頼のキャンセル・取りやめ・引き取り)。押せる操作は名簿の畳み込み (rosterView) が決め、画面はそれに従うだけ。agent の行には「agent (名乗りのみ / 裏付けあり)」と operator・model。
誰がやったかは別の「参加履歴」のダイアログに出る。画面では「招待」と言わず「参加依頼」と言う (PDS の招待コードと混同させないため)

- triggers → [「参加を取りやめる」/ 依頼のキャンセル](#n-870f23ea-86af-4f55-81a3-d20ba450335e)
- triggers → [「この File を引き取る」](#n-fefdc4e0-da62-4f90-bc24-397baea02c48)
- triggers → [「自分の agent と認める」/「認めるのをやめる」](#n-0c168646-3520-40f5-bc13-a32ddef3e6c7)
- refers-to → [account の画面](#n-9355017a-4f62-4d42-85e3-51e81f73b8aa)

<a id="n-0c168646-3520-40f5-bc13-a32ddef3e6c7"></a>
**「自分の agent と認める」/「認めるのをやめる」**

- invokes → [agent の裏付けを書く / 消す](#n-b7ec299a-5e25-45b4-bbbe-def5165daf0a)

<a id="n-b7ec299a-5e25-45b4-bbbe-def5165daf0a"></a>
**agent の裏付けを書く / 消す**

operator が自分の repo に裏付けを書く。表示の印 (名乗りのみ → 裏付けあり) が変わるだけで、agent にできることは変わらない

- affects → [参加者一覧のダイアログ](#n-a894898f-0b64-452c-b5cc-c028be32332d)
- refers-to → [Abstraction: actor と participation](#n-10e00179-d1c3-4ec9-ac0e-fea610632510)

<a id="n-1e50f8c1-bea9-48c6-87f0-7965b35031ab"></a>
**離脱中**

取りやめ・取り消しのどちらも。手元に残るが同期しない (左サイドバーに「同期していません」)

<a id="n-38e30463-24d0-42a5-9d49-b0fea1a96b00"></a>
![参加 (状態遷移)](images/bafkreib7apruzmokytajxk3lzl3n7ocsazj4jjq6bximcjk3wrv2xf4m7a.png)

<a id="n-462e9e7b-30d3-43b4-914e-57746db669a6"></a>

## tab

<a id="n-f741dc75-4a50-4f27-8157-fbd06ffb5795"></a>
**タブ帯**

画面中央の上に、開いているグラフのアドレスを並べる。並ぶ数に応じて縮み、溢れたら横へ送る (名前は tooltip)。別のタブの File で衝突が起きたら、そのタブに印が付く

- triggers → [タブを押す / サイドバーや検索から開く](#n-0e75233e-a9eb-4b44-bbbb-c4feca510e0f)
- triggers → [再読み込み / タブを開閉する](#n-c4f97490-0ba4-4c64-8318-e21b1fd00fd2)

<a id="n-e149859a-ebaa-4595-800c-d1f254d15264"></a>
**tab の画面**

- [TabBar.tsx (タブ帯)](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/client/src/TabBar.tsx)
- [tabs.ts (タブ = pane の並び)](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/client/src/tabs/tabs.ts)
- [navigation.ts (アドレスへ移る段)](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/client/src/tabs/navigation.ts)
- [tabStorage.ts (保存と復元)](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/client/src/tabs/tabStorage.ts)
- [viewLink.ts (Deep Link)](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/client/src/links/viewLink.ts)

<a id="n-0e75233e-a9eb-4b44-bbbb-c4feca510e0f"></a>
**タブを押す / サイドバーや検索から開く**

- invokes → [アドレスへ移る](#n-8a08f082-0b49-439f-a39d-3012e1485ae3)

<a id="n-8a08f082-0b49-439f-a39d-3012e1485ae3"></a>
**アドレスへ移る**

同じアドレスの (single の) タブがあればそこへ移り、無ければタブを足す (修飾キーなら常に新しいタブ)。画面は File → Sheet → branch の順に、段を 1 つずつ進める (段ごとに非同期の読み込みがあるため)

- changes → [タブ = pane の並び、pane = アドレス](#n-93f9aac9-5804-4ad5-a549-9a594739e341)
- affects → [タブ帯](#n-f741dc75-4a50-4f27-8157-fbd06ffb5795)
- affects → [グラフの画面 (canvas)](#n-b345de5f-0cf7-4009-bed9-227b6dc5513c)
- refers-to → [tab の画面](#n-e149859a-ebaa-4595-800c-d1f254d15264)

<a id="n-93f9aac9-5804-4ad5-a549-9a594739e341"></a>
**タブ = pane の並び、pane = アドレス**

タブは中身を持たない。アドレス (File・Sheet・branch・時点・強調) だけを持ち、中身は op-log から projection する。だから閉じても同じアドレスで開き直せば同じ姿が出る。
- single: pane 1 つ (ふつうのタブ)
- merger: merge 元・merge 先・merge 後の 3 つ (アクティブは常に merge 後)
- multiple: 複数の pane (今は開発用の入口だけ)
アクティブな pane だけが編集できる

- refers-to → [tab の画面](#n-e149859a-ebaa-4595-800c-d1f254d15264)

<a id="n-c6d1802b-92eb-41a4-9cbf-d98e0a4284e5"></a>
**Abstraction: version**

- [切断面 (cut)](abstraction.md#n-338e49b9-a811-4041-90e5-82a821130357)
- [Branch](abstraction.md#n-009de4b8-5a3d-40dd-a568-1de899bec7ea)
- [過去の時点を見る](abstraction.md#n-b8950412-6012-47d3-8986-aad7ea1bc914)
- [Projection](abstraction.md#n-b15fb489-af37-4c7b-9f7c-d243d269df34)

<a id="n-b068778d-2629-43f6-91f6-e579333a1fab"></a>
**過去の時点のタブ**

timeline の「その時点のグラフを開く」で開く、切断面つきのアドレスのタブ。読み取り専用

- is-part-of → [タブ帯](#n-f741dc75-4a50-4f27-8157-fbd06ffb5795)
- refers-to → [Abstraction: version](#n-c6d1802b-92eb-41a4-9cbf-d98e0a4284e5)

<a id="n-11c71be0-3ddc-4360-9faf-e239b70433cb"></a>
**Deep Link を開く**

- invokes → [Deep Link を読む](#n-45f45647-e2f9-4e1e-80d0-3a3882867d75)
- invokes → [アドレスへ移る](#n-8a08f082-0b49-439f-a39d-3012e1485ae3)
- 手元に無い File なら → [**読むだけの画面** (v1.8.0、#432)](#n-cee6ccc6-e34e-4dad-8d65-090d9f9601df)

<a id="n-45f45647-e2f9-4e1e-80d0-3a3882867d75"></a>
**Deep Link を読む**

URL の fragment からアドレスを読む。知らない query は読み飛ばす (古い版でも開ける)。OAuth の戻り (`#state=…`) とは頭で区別する

- returns → [アドレス (GraphViewAddress)](#n-1d61f478-3976-4505-b147-449d09357c02)
- refers-to → [tab の画面](#n-e149859a-ebaa-4595-800c-d1f254d15264)

<a id="n-1d61f478-3976-4505-b147-449d09357c02"></a>
**アドレス (GraphViewAddress)**

fileId・sheetId・branchId (無ければ trunk)・切断面 (無ければ最新)・強調する node / edge

- refers-to → [Abstraction: version](#n-c6d1802b-92eb-41a4-9cbf-d98e0a4284e5)

<a id="n-c4f97490-0ba4-4c64-8318-e21b1fd00fd2"></a>
**再読み込み / タブを開閉する**

- invokes → [タブの並びを保存・復元する](#n-10d6e77e-6c24-4f1a-9a58-a36d516d00d2)

<a id="n-10d6e77e-6c24-4f1a-9a58-a36d516d00d2"></a>
**タブの並びを保存・復元する**

localStorage に置く (端末で共通。ブラウザのタブごとには分けない)。置くのはアドレスの並びだけ。壊れた値・古い形の値はそのタブだけ捨て、手元から消えた File のタブは開くときに捨てる

- changes → [タブ = pane の並び、pane = アドレス](#n-93f9aac9-5804-4ad5-a549-9a594739e341)
- refers-to → [tab の画面](#n-e149859a-ebaa-4595-800c-d1f254d15264)

<a id="n-cee6ccc6-e34e-4dad-8d65-090d9f9601df"></a>
**読むだけの画面** (v1.8.0、#432)

手元に無い File の Deep Link を、`by` (リンクを写した人の DID) を名簿の起点にして開く。ログインしていなくても、参加していなくても開ける。名簿を `by` から広がりが止まるまで読み、参加者と離脱した人の repo から参加期間の中の batch を集めて**メモリにだけ**置く (一覧・検索・削除の伝播に混ぜない、手元に何も残さない)。開いた時に 1 度読むだけで、再読み込みで最新になる。File の名前・「読むだけ」の印・Sheet のタブ・読み取り専用の GraphEditor・読むだけの property。競合・未読・依頼の知らせは出さない。別の PDS の参加者の repo も読む (#342)

- [ReadOnlyFileView.tsx](https://github.com/yamadamasaki/conversensus/blob/main/src/client/src/ReadOnlyFileView.tsx)
- [sync/readPublicFile.ts](https://github.com/yamadamasaki/conversensus/blob/main/src/client/src/sync/readPublicFile.ts)

<a id="n-dceea941-9cfe-4a48-aff7-6a0606b2fdf7"></a>

## details (property・timeline・通知)

<a id="n-5bfdccc7-1de7-4061-825b-58f53db16fe2"></a>
**右サイドバー**

選ばれている node / edge の詳細。上の切り替えで property と timeline のどちらかを出す (幅が狭くても潰れないように)。header の property ボタンで開閉

<a id="n-24a83277-646c-45be-9dff-4a9cfaadef61"></a>
**details の画面**

- [RightSidebar.tsx (右サイドバー)](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/client/src/RightSidebar.tsx)
- [PropertyEditor.tsx (property の欄)](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/client/src/PropertyEditor.tsx)
- [TimelinePanel.tsx・VersionTree.tsx (timeline view)](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/client/src/timeline/TimelinePanel.tsx)
- [ConflictNotice.tsx (競合)](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/client/src/ConflictNotice.tsx)
- [OverwriteNotice.tsx (上書きの報告)](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/client/src/OverwriteNotice.tsx)
- [TemplateNotices.tsx (template の版)](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/client/src/TemplateNotices.tsx)
- [ArrivedNotices.tsx (module の知らせ)](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/src/client/src/ArrivedNotices.tsx)
- [入門: 成長するグラフ](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/docs/introductory_guide_to_conversensus/ja/evolving_graph.md)

<a id="n-c296b047-eb5c-46b4-afe1-8452a7b2ad4b"></a>
**property の欄**

名前 → 値。template の property は名前に template の名前が添えられ、既定値は薄く出る。型に合わない値・値の無い必須の property に印。選択肢の型は選んで入れる。editable: false と system の property は、「読み取り専用も表示」を入れたときだけ理由とともに出る (この設定は端末だけ・再読み込みでも覚える)

- is-part-of → [右サイドバー](#n-5bfdccc7-1de7-4061-825b-58f53db16fe2)
- triggers → [値を入れる / 行を足す・消す](#n-ff39942d-2adc-40f1-a2ac-3af67ec48dcc)
- refers-to → [details の画面](#n-24a83277-646c-45be-9dff-4a9cfaadef61)

<a id="n-875f13a0-ef33-497b-b335-06b6cc7188c0"></a>
**Abstraction: property・version・template・通知**

- [Property](abstraction.md#n-7ecdf892-da80-4577-acbe-d755c35a728e)
- [Template の property](abstraction.md#n-62e111d0-d54e-4b07-9ae9-3794a99d5a4a)
- [実効の property を読む](abstraction.md#n-23d29f65-bd63-440a-86d8-6e6b5a9981cb)
- [Batch](abstraction.md#n-817a2a8a-2a93-46d9-8757-62b66b9479b8)
- [Commit](abstraction.md#n-7ed566bd-ab2e-406a-9fe5-7dfe50d776c6)
- [過去の時点を見る](abstraction.md#n-b8950412-6012-47d3-8986-aad7ea1bc914)
- [新しい版を知らせ、版を進める](abstraction.md#n-fc484bbb-a8c5-419b-9b4a-9eb7c5be9e0c)
- [通知 (Notice)](abstraction.md#n-b5a7d575-6374-4b8b-bf56-65a6007606f0)
- [Fork (保留した競合)](abstraction.md#n-9d6dc8e0-bc7d-41fe-8dd2-7b5dd1ba20b0)

<a id="n-ff39942d-2adc-40f1-a2ac-3af67ec48dcc"></a>
**値を入れる / 行を足す・消す**

- invokes → [property を書く](#n-b517c14f-438b-4d52-8b38-544f0295ab66)

<a id="n-b517c14f-438b-4d52-8b38-544f0295ab66"></a>
**property を書く**

setProperty の op を出す (キーごとに後勝ち)。型に合わない値も落とさず書く (印が付くだけ)。system と種別の property は書けない

- affects → [property の欄](#n-c296b047-eb5c-46b4-afe1-8452a7b2ad4b)

<a id="n-4c175ab2-5ab2-4440-be02-4d40a6efc10c"></a>
**timeline view**

上に version tree (trunk と branch の分かれ方、commit・merge)、その下に batch ごとの変更。押した点の直下に inspector を 1 つ出す:
- operation inspector (branch・commit・merge): 種類・コメント・actor・時刻・関係する要素
- change inspector (batch): op の一覧・actor・時刻・関係する要素 (名前はその時点の姿から引く)

- is-part-of → [右サイドバー](#n-5bfdccc7-1de7-4061-825b-58f53db16fe2)
- triggers → [「その時点のグラフを開く」/ 要素を押す](#n-ee43f828-a2f5-4529-a213-99516f532db6)
- refers-to → [Abstraction: property・version・template・通知](#n-875f13a0-ef33-497b-b335-06b6cc7188c0)
- refers-to → [details の画面](#n-24a83277-646c-45be-9dff-4a9cfaadef61)

<a id="n-ee43f828-a2f5-4529-a213-99516f532db6"></a>
**「その時点のグラフを開く」/ 要素を押す**

- invokes → [その時点のグラフを開く](#n-8b1163b8-0dfe-42c9-b72d-b2c4cedbc826)

<a id="n-8b1163b8-0dfe-42c9-b72d-b2c4cedbc826"></a>
**その時点のグラフを開く**

切断面つきのアドレスで新しいタブを開く (要素を押したらそれを強調)。開いている間はボタンが「元のグラフに戻る」になり、押すとそのタブを閉じて元のタブへ戻る

- affects → [タブ帯](#n-f741dc75-4a50-4f27-8157-fbd06ffb5795)

<a id="n-f1fdd4c0-8888-48da-8246-14c415fb4048"></a>
**通知 (右下)**

開いている File の分だけ出る。非モーダル。
- 競合: 位置・大きさは結果の報告だけ。内容・構造はその場で決めるか「保留」(後で merger で決める)
- 上書きの報告: 常設の控えめな印に件数だけ。押したときだけ一覧が開く
- template の版: 新しい版がある / 削除された
- module の知らせ (届いた依頼など): 生きた領域。File ごとに数の上限があり、残りは「ほか n 件」に畳む

- triggers → [「最新の版にする」](#n-82edfbab-c942-485f-b2dd-f9bc58cf9bb2)
- triggers → [× で閉じる](#n-aafa59bd-0239-45dc-9855-9a826b350952)
- triggers → [「開く」(届いた依頼・保留した競合)](#n-418e415b-37f2-4216-b983-fb337cb37c68)
- refers-to → [Abstraction: property・version・template・通知](#n-875f13a0-ef33-497b-b335-06b6cc7188c0)
- refers-to → [details の画面](#n-24a83277-646c-45be-9dff-4a9cfaadef61)

<a id="n-82edfbab-c942-485f-b2dd-f9bc58cf9bb2"></a>
**「最新の版にする」**

- invokes → [template の版を進める](#n-e776c0c3-c28f-4505-bbec-7f59210aa138)

<a id="n-e776c0c3-c28f-4505-bbec-7f59210aa138"></a>
**template の版を進める**

Sheet の property `app.conversensus.appliedTemplate.…` の切断面を先端に進める。誰かが進めると、ほかの参加者の知らせも消える。agent は進めない (Sheet 全体に効く判断なので人が行う)

- affects → [通知 (右下)](#n-f1fdd4c0-8888-48da-8246-14c415fb4048)
- refers-to → [Abstraction: property・version・template・通知](#n-875f13a0-ef33-497b-b335-06b6cc7188c0)

<a id="n-aafa59bd-0239-45dc-9855-9a826b350952"></a>
**× で閉じる**

- invokes → [通知を閉じる (既読にする)](#n-3966d9e5-d6a0-41bf-b46a-7cb8537ca480)

<a id="n-3966d9e5-d6a0-41bf-b46a-7cb8537ca480"></a>
**通知を閉じる (既読にする)**

既読を自分の PDS に書く (他の端末にも効く)。template の版の知らせは、template graph がさらに変わるまで出ない

- affects → [通知 (右下)](#n-f1fdd4c0-8888-48da-8246-14c415fb4048)

<a id="n-418e415b-37f2-4216-b983-fb337cb37c68"></a>
**「開く」(届いた依頼・保留した競合)**

- invokes → [知らせの先を開く](#n-becca9e1-1e33-4a21-be2d-8a0f800ac6da)

<a id="n-becca9e1-1e33-4a21-be2d-8a0f800ac6da"></a>
**知らせの先を開く**

依頼なら、その node のある Sheet を開いて node へ寄せる。保留した競合なら merger を開く

- affects → [merger の画面](#n-5be0baba-2991-4470-94fc-a89e1322ea76)
- affects → [グラフの画面 (canvas)](#n-b345de5f-0cf7-4009-bed9-227b6dc5513c)
