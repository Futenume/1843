# 現実の地図のデータ（data/realmap.bin）の作り方

「新しい地図」→「現実の世界」で使う、国・都道府県・島・川・湖・町・地名・高さのデータです（約1.2MB）。
夢筆の画面では、「現実の世界」を初めて開いたときにだけ読み込みます。

```
bash tools/realmap/fetch.sh <集める先のフォルダ>     # 材料を集める（300MB ほど。最後に、小さな島の読み直しで3分ほどかかる）
node tools/realmap/build.mjs <集めたフォルダ>        # data/realmap.bin を作る（15秒ほど）
node tools/build.mjs                                  # 夢筆の版と1ファイル版を作り直す
node --test tests/realmap.test.js                     # 確かめる
```

## 材料と、使ってよい条件（2026-12-29 に、それぞれの公式の文を読んで確かめた）

| 材料 | 何に使うか | 条件 |
| --- | --- | --- |
| [Natural Earth](https://github.com/nvkelso/natural-earth-vector)（5.2.0-pre） | 国・都道府県・島の形、国境、町、川、湖、海や山脈の名前 | パブリックドメイン。[LICENSE.md](https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/LICENSE.md) に「Everything here is public domain.」「No permission is needed to use Natural Earth.」とある |
| [Terrain Tiles（Mapzen・AWS）](https://github.com/tilezen/joerd/blob/master/docs/attribution.md) | 陸の高さ、日本の川すじと湖の形、日本の小さな島の海岸線と山 | 使ったタイルのもとは ETOPO1・GMTED2010・SRTM（アメリカの政府機関のデータ）。書くように求められている出どころの文を、js/vendor/THIRD_PARTY_LICENSES.txt に書いた |
| Natural Earth II（[Cesium](https://github.com/CesiumGS/cesium) に入っている小さな絵） | 森・草地・砂漠・氷などの、おおよその広がり | パブリックドメイン（Cesium の LICENSE.md にもそう書いてある） |
| 自分で書いた表（`japan.mjs`・`names.mjs`） | 日本の町・山・川・湖・島、読みがな、Natural Earth の日本語名の直し | 夢筆のもの |

- **国境は、日本から見たもの**：Natural Earth の「日本の見方」の版（`ne_10m_admin_0_countries_jpn`）を使っています。
  北方四島は北海道に、竹島は島根県に、尖閣諸島は沖縄県に入っています。
- 首都の名前は、外務省のサイトの「国・地域」のページと照らし合わせました。
- 位置の確かめに使った [Geolonia 住所データ](https://github.com/geolonia/japanese-addresses)（CC BY 4.0）は、くらべるためだけに使い、
  データには**入れていません**（`check-japan.mjs`）。

## ファイル

| ファイル | 役目 |
| --- | --- |
| `fetch.sh` | 材料を集める |
| `prep.mjs` | 集めるタイルの一覧を作る（`lists`）・集めたタイルを1枚の高さの絵にする（`heights`）・日本の小さな島を読み直す（`isles` → `isles.json`） |
| `isles.mjs` | 小さな島の海岸線と山を、高さのタイルから取り出す部品 |
| `ne2.py` | Natural Earth II の小さな絵を1枚にする |
| `build.mjs` | 全部をまとめて `data/realmap.bin` にする |
| `topo.mjs` | となりの国と同じ境の線を1本にまとめる・点を間引く・面積を測る |
| `ground.mjs` | 高さと、地面のようすの、あらい格子 |
| `world-rivers.mjs`・`japan-water.mjs` | 世界の川のつながり・日本の川と湖（高さのデータを水が流れる向きにたどる） |
| `names.mjs`・`japan.mjs` | 名前と読みがなの表・日本だけの表 |
| `png.mjs` | PNG を読む小さな部品 |
| `check-japan.mjs` | 日本の表の書きまちがいを確かめる（`peaks` 山の高さ・`towns` 町の位置・`isles` 島の都道府県と名前） |

## 日本の小さな島

Natural Earth は、小さな島の形がとても粗い（父島は14点）ので、240あまりの島を、高さのタイル（1点 30〜60m）から読み直しています。

- 海は 0m なので、高い所のある陸のかたまりを取り出して、そのふちを線にします。陸続きに見えるせまい海峡は、細い首で切るか、Natural Earth の形で分けます。
- Natural Earth では、奄美群島が沖縄県に入っているなど、都道府県がとなりになっている島があります。住所の一覧とくらべて見つけたものを、
  `japan.mjs` の `ISLE_PREF` で直しています。
- 読み直した線は、となりと境を分けあわないので、そのままのこまかさで `arcI` に入れています（ほかの線は間引く）。

## 直すとき

- 名前や読みのまちがい：`names.mjs`（世界）か `japan.mjs`（日本）を直して、作り直します。
- 国の名前・首都・国境が変わったとき：外務省のページで確かめてから、`names.mjs` を直します。国境の形は、Natural Earth が直してから取り込みます。
- 地図に描くときの決まり（どの町を出すか・名前の置き方など）は、`js/realmap.js` にあります。
