# appVersion.test.ts

build の印から、利用者に見せる版の文字を作る `versionLabelOf` (#456)。

## 何を

- 印 `<version>+<commit>.<時刻>` から `v<version> (<commit>)` を作る。時刻は見せない (性質)
- いまの `package.json` の版で作った印も読める
- 形の違う印 (開発・テストの `dev` など) は印のまま見せる

## なぜ

- 版は新しい版の知らせ (#262) と同じ印から作る。印の形は `vite.config.mjs` の `buildIdOf` が決めるので、
  そこで作られうる形の**全体**を読めることが要る。だから例でなく性質で書く
- 提供元が複数になると、同じ版の名前でも中身が違いうる。commit まで見せれば、どの source かを辿れる
- 形が違うときに空や例外にすると、版を見せる所が消える。印のまま見せる方が手がかりになる

## どのように

- 生成器: 版は `0〜99` の 3 つ組と、pre-release を付けたもの (`-rc.1` など、小さなプール)。commit は
  `git rev-parse --short` の形 (16 進 7〜12 桁) と、git の無い所の `nogit`。時刻は任意の自然数を 36 進にする
  (`vite.config.mjs` と同じ)
- 印を作る関数は `vite.config.mjs` の `buildIdOf` と同じ形にテストの中で書く (config は build のときに git を
  呼ぶので import しない)
- いまの版が読めることは、`package.json` を読んで例で確かめる (版を上げたときに形が崩れていないか)
