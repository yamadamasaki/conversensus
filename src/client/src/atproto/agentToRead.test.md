# agentToRead.test.ts

`client.ts` の `agentToRead(repo)` — repo を読む Agent の向け先 (#342 R1、計画 `refine-342-cross-pds.md` F2)。

## 何を・なぜ

- **他の PDS の repo は、その DID の PDS へ読みに行く。**PDS は自分がホストしていない repo を返さない
  (開発用 PDS で確かめた) ので、ここを間違えると別の PDS の参加者の op-log が一切届かない
- **ログインしていなくても読める。**#432 の読むだけの画面は未ログインで他人の repo を読む
- **自分の repo はセッションの Agent で読み、DID を解決しない。**自分の repo を読むたびに plc.directory へ
  問い合わせない (ログインの後に増える通信を 0 に保つ)
- 解決できない DID は `RepoUnreachableError` にする。呼び出し側 (#432 の `unreadable` など) が
  「その repo は読めない」として扱える

## どのように

偽の PDS を 2 つ (:3000 に alice、:3001 に carol) と偽の PLC (`fakePlc.ts`) を立て、`fetch` の所で振り分ける。
読みに行った先は、`describeRepo` に**その PDS だけが知るハンドル**を答えさせて確かめる (別の PDS に
行けば答えられない)。あわせて、届いた要求の origin を記録して見る。
