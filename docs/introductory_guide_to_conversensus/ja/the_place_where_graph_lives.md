# グラフの置き場所

conversensus では, グラフを描く一枚の画面を Sheet (シート) と呼びます.

Sheet には, 名前を付けることができます.

関連する Sheet を集めたものを File (ファイル) と呼びます.

File には, 名前を付けることができます.

File を Folder (フォルダ) に入れて整理することもできます.

Folder は, Linux, macOS, Windows などの皆さんが利用している OS のファイル・システムと同じように, 名前を付けて, 階層化することができ, Folder の間で File を移動することができます.

これらは, 画面左側の左サイドバーに表示されます.

<figure>
	<img src="../images/ja/the_place_where_graph_lives-sidebar.webp" alt="左サイドバー">
	<figcaption>左サイドバー</figcaption>
</figure>

Sheet をクリックすると, その Sheet に描かれたグラフが, 画面中央のタブに表示されます.

「+ Sheet を追加」の横の ▾ からは, metagraph や template graph などの特別な Sheet を追加することができます. File に template graph があれば, 「+ Sheet を追加」のときに, 新しい Sheet に当てる template graph を選ぶこともできます (「グラフのカタ」参照).

左サイドバーの検索欄の横の選択欄で, Folder・File・Sheet の並べ方 (作った順・新しい順・名前順・名前の逆順) を選ぶことができます. 選んだ並べ方は Folder の中にも同じように当てられ, あなたの端末に覚えられます (他の参加者の画面には関わりません).

左サイドバーの検索欄では, File, Sheet, Folder の名前で絞り込むことができます. また, ⌘⇧F (Windows などでは Ctrl+Shift+F) で開く検索では, File をまたいで, 名前と node の中身を探すことができます. どちらも概要欄の内容は検索の対象になりません.

なお, 中身のある Folder は削除できません. また, File の最後の Sheet は削除できません.

左サイドバーのいちばん下には, いま動いている conversensus の版 (例えば `版 v1.8.0 (a4b6026)`) が表示されます. 括弧の中は, その版のソース・コードの commit です. 不具合を伝えるときなどに使ってください.

---

## ここにあるもの

- File
- Sheet
- Folder

## ここでできること

- File
  - 作成する
  - 削除する
  - 名前を付ける/変える
  - 概要を記述する
  - .conversensus ファイルとして export する
  - .conversensus ファイルを import する
  - 既にある Folder に移動する
- Sheet
  - 作成する (template graph を当てることもできる)
  - metagraph や template graph などの特別な Sheet を作成する
  - 削除する (最後の Sheet は削除できない)
  - 名前を付ける/変える
  - 概要を記述する
  - グラフを表示する
  - 別の Sheet に, その Sheet を指す graph node として置く (掴み手を canvas へドラッグ)
- File/Sheet/Folder
  - 名前で絞り込む (左サイドバー)
  - 名前と node の中身で File をまたいで検索する (⌘⇧F)
  - 作った順・名前順などで並べ替える (左サイドバー)
- Folder
  - 作成する
  - 削除する (空の Folder だけ)
  - 名前を付ける/変える
- conversensus
  - いま動いている版を見る (左サイドバーのいちばん下)
