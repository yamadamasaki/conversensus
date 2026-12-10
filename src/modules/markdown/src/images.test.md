# images.test.ts

文書に載せる画像 `imageAssetOf`・`imageUrlOf` (#348 M4 の残り)。

## 何を

- ラスタ形式 (png・jpeg・gif・webp) の blob を持つ image node は `images/<CID>.<拡張子>` に書く。MIME の大小文字は問わない
- 古い flat な形 (`imageBlobCid`・`imageBlobMimeType`) も読む
- SVG・text/html など、ラスタ形式でない型は書かない
- CID が英数字だけでなければ書かない
- image node でない・blob が無いなら書かない
- blob の無い古い画像は、http(s) の外の URL (`app.conversensus.imageUrl`) ならそのまま指し、それ以外 (`javascript:` など) は使わない

## なぜ

- MIME も CID も URL も、他の参加者が書いた property である。文書のサイトは公開されるので:
  - SVG は script を持てる。サイトの origin に置かせない
  - CID は書き出す先の path になる。`../` を混ぜて outDir の外へ書かせない
  - 画像の URL に `javascript:` を書かせない
- CID は中身から決まるので、ファイル名にすれば同じ画像は何度書き出しても同じファイルになる (リリースごとの
  作り直しで差分が出ない)

## どのように

- 例で書く。property は `imagePropertiesOf` (画面が書くのと同じ形) で作る
- 変異で確かめた: CID の形の検査を外すと、MIME の検査を外すと、それぞれ 🔴 のテストが落ちる
