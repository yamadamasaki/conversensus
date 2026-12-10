---
order: 11
---

# Argument: グラフ保存

<a id="n-7be7d5c5-67e0-4f68-9f94-feee2de63fda"></a>

## なぜブラウザの正典は OPFS の SQLite か (spike S0-4)

<a id="n-c4bfa82d-407c-4e41-8257-2492f3fa6f41"></a>
spike S0-4 で確かめた: `opfs` VFS は、1 つ目のタブが接続を持ったままでも 2 つ目のタブから開ける。WebKit でも Chromium でも動く ([report](https://github.com/yamadamasaki/conversensus/blob/v1.5.0/deepse/spikes/step3-s0-4-opfs-report.md))

- 支える → [ブラウザの正典を SQLite-WASM + OPFS (`opfs` VFS) に置く](#n-8e5a737a-66fb-4610-86e4-d40872928838)

<a id="n-8e5a737a-66fb-4610-86e4-d40872928838"></a>
**ブラウザの正典を SQLite-WASM + OPFS (`opfs` VFS) に置く**

各タブが自分の dedicated Worker で同じ DB (`/conversensus.sqlite3`) に接続を持ち、他のタブの書き込みは BroadcastChannel で知らせる

<a id="n-084bc8d3-cc2b-4215-889f-4fcb2ced845b"></a>
**採らなかった案: `sahpool` VFS**

OPFS の同期 access handle をまとめて持つので速い

<a id="n-e841ff35-5acc-4970-a047-8164053e3aca"></a>
同じ File を複数のタブで開くのはふつうの使い方なので、タブごとに接続を持てることが要る。Safari が本命 (ANA-125) なので、WebKit で動くことも要る

- 正当化する → [ブラウザの正典を SQLite-WASM + OPFS (`opfs` VFS) に置く](#n-8e5a737a-66fb-4610-86e4-d40872928838)

<a id="n-cbfab014-b591-46bc-aa14-7946a0b555c8"></a>
成り立たない場合: 使い捨ての context では WebKit が OPFS を拒むので、プライベートブラウズでは開けない可能性が高い (→ D5)。ITP は保存領域を消しうる (→ D6、実機の確認は残した)

- 切り崩す → [ブラウザの正典を SQLite-WASM + OPFS (`opfs` VFS) に置く](#n-8e5a737a-66fb-4610-86e4-d40872928838)

<a id="n-77fe8eef-7a86-41bf-9500-0e93fd6cbb1b"></a>
1 つ目のタブが接続を持っている間、2 つ目のタブから開けない (S0-4)。複数のタブで開けなくなる

- 切り崩す → [採らなかった案: `sahpool` VFS](#n-084bc8d3-cc2b-4215-889f-4fcb2ced845b)
