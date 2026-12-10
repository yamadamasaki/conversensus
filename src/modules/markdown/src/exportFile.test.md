# exportFile.test.ts

File 全体から文書の集まりを作る `exportDocuments` と、ファイル名 `fileNameOf` (#348 M4)。

## 何を

- どの Sheet の start node も 1 つの文書になり、start node の無い Sheet は文書にならない
- 文書の名前をファイル名にする: path の区切りや OS が嫌う文字は `-`、先頭の `.` は外す、空なら `document`
- 同じファイル名になる文書が 2 つあれば、作らずに理由を返す
- 文書に画像として書いた image node の画像を返し (同じ画像は 1 つ)、本文からは `images/<CID>.png` で指す。
  `markdown.block: none` で書かない image node の画像は返さない

## なぜ

- 文書の名前は利用者が property に書く (他の参加者が書いたデータでもある)。`../` などで書き出す先の外へ
  出られないようにする
- 同じ名前を黙って上書きすると、片方の文書が消えたことに気づけない (#433 はリリースごとに作り直すので、
  消えた文書は次のリリースまで見つからない)

## どのように

- Sheet は `testing/sheet.ts` で書き、template は空にする (対応付けの読み方は `outline.test.ts` が見る)
