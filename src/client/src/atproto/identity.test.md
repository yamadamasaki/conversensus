# identity.test.ts

DID → ハンドル名の表示 (`verifiedHandleOf`、#342 R3、計画 `refine-342-cross-pds.md` F4)。

## 何を・なぜ

- 以前は自分の PDS の `describeRepo` でハンドルを引いていたが、PDS はホストしていない repo に答えない。
  別の PDS の参加者のハンドルは DID 文書 (`alsoKnownAs`) から取る
- **DID 文書のハンドルは持ち主の主張にすぎない。**誰のドメインでも名乗れるので、ハンドル → DID を
  自分たちの PDS に引き直し、同じ DID に戻るものだけを出す (atproto の双方向の確認)。
  確かめないと、別の PDS の誰かが `alice.conversensus.site` を名乗って名簿や avatar に紛れ込める
- 確かめられないときは null。画面には DID が出る (`labelCache` の既定)
- DID でない書き手 (`genesis`・`local`) は問い合わせない (#382: 余計な 400 をコンソールに出さない)

## どのように

主張 (DID → ハンドル) と引き直し (ハンドル → DID) を表で渡す。本物の通信は `agentToRead.test.ts`・
App 結合が見る。

以前ここにあった `collectInviteTargets` / `buildLocalDidPredicate` (名簿の pre 条件「この PDS に属するか」)
は #342 Q2 で規則ごと外した。
