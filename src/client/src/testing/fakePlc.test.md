# fakePlc.test.ts

App 結合テスト・headless の世界で使う偽の PLC directory (#342 R1)。

## 何を・なぜ

- 他の actor の repo は DID 文書が指す PDS へ読みに行く (`agentToRead`)。世界はその解決を
  **本物の解決器 (`didResolver.ts`) のまま**通したいので、偽の PLC は `fetch` の所で DID 文書を返す
- 偽の PDS が 2 つあるとき、DID ごとに**アカウントのある方**を指すこと。PDS をまたぐ共同作業の
  App 結合 (R6) は、これが正しくないと「同じ PDS に全員がいる」場合と区別できない
- どこにもいない DID は 404 にし、解決が null になること (読めない repo として扱われる)

## どのように

偽の PDS を 2 つ立て、片方ずつにアカウントを置く。本物の `createDidResolver` の `fetch` に
偽の PLC を渡して解決させる。
