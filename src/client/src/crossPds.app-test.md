# crossPds.app-test.tsx

別の PDS の人と共同作業する一周 (#342 R6、計画 `deepse/plans/refine-342-cross-pds.md`)。

## 何を

偽の PDS を 2 つ立て (alice は 1 つ目、carol は 2 つ目)、画面の操作で次を通す。

1. alice が File を作り、carol を **DID で** 招待する (alice の PDS は carol のハンドルを引けない —
   開発用の 2 台目の PDS と同じ状況。本番では各 PDS が well-known で答える)
2. 招待中の carol の PDS にも、alice の流れが繋がる (`FakeLiveChannel.pdsUrls`)
3. carol が参加コードで参加する。名簿は alice の repo (1 つ目の PDS) から読む
4. carol が node を置いて送る。op-log と判断は **carol の PDS にだけ** 書かれる
5. alice が同期すると、carol の PDS から承認と編集を読み、node が描かれる

## なぜ

- 単体では、DID の解決 (`didResolver`)・読む口の向け先 (`agentToRead`)・名簿の規則 (`foldParticipation`)・
  招待の仕分け (`planInvitations`)・流れの繋ぎ先 (`useLivePdsUrls`) を別々に見ている。**どれか 1 つでも
  「全員が同じ PDS にいる」前提が残っていれば、ここで止まる** (例: 読む口が自分の PDS を向いたままなら
  5 で node が描かれない。名簿が別の PDS の招待を捨てれば 3 で参加できない)
- step2 からの App 結合はすべて 1 つの PDS で回っていたので、この前提の残りはどのテストにも見えなかった

## どのように

- `createAppWorld` の `pds2` と、偽の PLC (`fakePlc.ts`) を使う。DID 文書は本物の解決器を通る
- 端末は `activate(name, { pds })` で作り、ログインはその端末の PDS へパスワードで行う
- 境界の外へ出た通信が 0 件であること (`unhandled`) は、ほかの App 結合と同じく毎回見る
