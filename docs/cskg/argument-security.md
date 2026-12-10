---
order: 12
---

# Argument: security

<a id="n-3843580e-3851-4748-bc7e-91eb18a8ca6b"></a>

## なぜ genesis は創設者の PDS から読んだかで決めるか

<a id="n-c5e4f3a0-c3a0-45d4-9d71-b20ef81074e1"></a>
ある DID の PDS の repo に書けるのは、その DID の持ち主だけ。どの PDS から読んだかは、受け手が自分で知っている

- 支える → [`genesis` 名義の batch は、創設者の PDS から読んだものだけを通す](#n-de3c321e-c5df-4c55-847e-b1dfbc939388)

<a id="n-de3c321e-c5df-4c55-847e-b1dfbc939388"></a>
**`genesis` 名義の batch は、創設者の PDS から読んだものだけを通す**

創設者は `findFounder` が招待の鎖を起点から辿って決める。編集・名簿の batch も、書き手 (`didFromActor(batch.actor)`) が読んだ PDS の DID と一致するものだけ

<a id="n-e8a3d3c6-4a3b-4ee6-90ff-0bce1e91d3b6"></a>
**採らなかった案: genesis の id を計算し直して照合する**

id は ops の hash なので、受け取った ops から計算し直して一致すれば本物とみなす

<a id="n-c0fbf8e8-96bb-44b0-b001-8b97c1e6227b"></a>
batch の中身 (actor の名乗りなど) は書き手が自由に書けるが、読んだ PDS は偽れない。だから「誰が書いたか」は読んだ PDS で決めるのが、書き手の認証になる

- 正当化する → [`genesis` 名義の batch は、創設者の PDS から読んだものだけを通す](#n-de3c321e-c5df-4c55-847e-b1dfbc939388)

<a id="n-8997d288-7daf-4c21-83cd-ac794dfa7754"></a>
誰でも自分の ops に合う id を作れる。**一致は形の検査であって、書き手の認証ではない**

- 切り崩す → [採らなかった案: genesis の id を計算し直して照合する](#n-e8a3d3c6-4a3b-4ee6-90ff-0bce1e91d3b6)
