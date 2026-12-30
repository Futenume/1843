# 現実の地図のデータ（data/realmap.bin）の作り方

「新しい地図」→「現実の世界」で使う、国・都道府県・島・川・湖・町・地名・高さのデータです（約1.3MB）。
夢筆の画面では、「現実の世界」を初めて開いたときにだけ読み込みます。

```
bash tools/realmap/fetch.sh <集める先のフォルダ>     # 材料を集める（600MB ほど。最後に、小さな島の読み直しで13分ほどかかる）
node tools/realmap/build.mjs <集めたフォルダ>        # data/realmap.bin を作る（30秒ほど）
node tools/build.mjs                                  # 夢筆の版と1ファイル版を作り直す
node --test tests/realmap.test.js                     # 確かめる
```

## 材料と、使ってよい条件（2026-12-29 に、それぞれの公式の文を読んで確かめた）

| 材料 | 何に使うか | 条件 |
| --- | --- | --- |
| [Natural Earth](https://github.com/nvkelso/natural-earth-vector)（5.2.0-pre） | 国・都道府県・島の形、国境、町、川、湖、海や山脈の名前 | パブリックドメイン。[LICENSE.md](https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/LICENSE.md) に「Everything here is public domain.」「No permission is needed to use Natural Earth.」とある |
| [Terrain Tiles（Mapzen・AWS）](https://github.com/tilezen/joerd/blob/master/docs/attribution.md) | 陸の高さ、日本の川すじと湖の形、小さな島の海岸線と山 | 使ったタイルのもとは ETOPO1・GMTED2010・SRTM・3DEP（アメリカの政府機関）、EU-DEM（ヨーロッパの島）、CDEM（カナダの島）。どれも、出どころを書けば自由に使える。書くように求められている文を、js/vendor/THIRD_PARTY_LICENSES.txt に書いた。どのタイルが何から作られたかは、タイルを読むときの見出し `x-amz-meta-x-imagery-sources` で確かめた |
| Natural Earth II（[Cesium](https://github.com/CesiumGS/cesium) に入っている小さな絵） | 森・草地・砂漠・氷などの、おおよその広がり | パブリックドメイン（Cesium の LICENSE.md にもそう書いてある） |
| [localgovjp](https://github.com/code4fukui/localgovjp)（2026-12-30 に取ったもの） | 日本の市区町村（1,741の市町村と特別区、政令指定都市の区）の名前と、役所の位置。都道府県・日本の島の地図と、拡大したときに使う | [CC0](https://creativecommons.org/publicdomain/zero/1.0/)（README.md の「License」）。もとは国土地理院と地方公共団体情報システム機構だと、README にある |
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
| `prep.mjs` | 集めるタイルの一覧を作る（`lists`）・集めたタイルを1枚の高さの絵にする（`heights`）・日本の小さな島を読み直す（`isles` → `isles.json`）・外国の小さな島を読み直す（`isles-world` → `isles-world.json`。あとに国の記号を書くと、その国だけ） |
| `isles.mjs` | 小さな島の海岸線と山を、高さのタイルから取り出す部品 |
| `world-isles.txt`・`pick-isles.mjs` | 読み直す外国の島の一覧（国 経度 緯度 広さ マスの大きさ）と、それを選ぶ道具 |
| `ne2.py` | Natural Earth II の小さな絵を1枚にする |
| `build.mjs` | 全部をまとめて `data/realmap.bin` にする |
| `topo.mjs` | となりの国と同じ境の線を1本にまとめる・点を間引く・面積を測る |
| `ground.mjs` | 高さと、地面のようすの、あらい格子 |
| `world-rivers.mjs`・`japan-water.mjs` | 世界の川のつながり・日本の川と湖（高さのデータを水が流れる向きにたどる） |
| `names.mjs`・`japan.mjs` | 名前と読みがなの表・日本だけの表 |
| `pick-towns.mjs` → `japan-towns.txt` | 市区町村の一覧から、名前と位置の表を作る。もとの表（`japan.mjs`）にある町は、くわしい位置だけを足す。役場がよその市にある村（三島村・十島村・竹富町）と、避難していたころの位置のままの双葉町は、`FIX` で直してある |
| `png.mjs` | PNG を読む小さな部品 |
| `check-japan.mjs` | 日本の表の書きまちがいを確かめる（`peaks` 山の高さ・`towns` 町の位置・`isles` 島の都道府県と名前・`more` 市区町村の役所の位置） |

## 小さな島

Natural Earth は、小さな島の形がとても粗い（父島は14点）ので、日本の240あまりの島と、外国の500あまりの島（小さな島国と、島だけの地図がある所）を、
高さのタイル（1点 30〜60m）から読み直しています。

- 陸のかたまりを取り出して、そのふちを線にします。陸続きに見えるせまい海峡は、細い首で切るか、Natural Earth の形で分けます。
- **海と陸の見分け方**：タイルの海には、海底のあらいデータ（ETOPO1。1点 2km ほど）が、なめらかに引きのばして入っています。岸のそばではそれが 0m より上になるので、
  「0m より上」で切ると、島が大きくなりすぎます。陸が SRTM・GMTED の所は、陸の値だけがきっちり整数なので、整数の所を陸にします。
  陸がほかのデータの所（EU-DEM・3DEP・CDEM）は、4つの切り方をくらべて選びます（`isles.mjs` のはじめの説明と `trace`）。
  日本の島の広さは、国土地理院の広さの 1.00 倍（真ん中の値）になりました。
- Natural Earth の線は、場所が 1〜2km ずれていることがある（フェロー諸島など）ので、陸の絵に重なるように動かしてから、どの島かを決めます。
- 広さがもとの線と大きくちがう低い島（さんご礁の島や、干潟のある島）は、もとの線のままにします。
- 外国の島の名前は、`names.mjs` の `ISLE_WORLD`（ウィキペディア日本語版・Unicode CLDR・NEologd の辞書で、1つずつ確かめたものだけ）を先に使い、無ければ Natural Earth の名前を使います。
- Natural Earth では、奄美群島が沖縄県に入っているなど、都道府県がとなりになっている島があります。住所の一覧とくらべて見つけたものを、
  `japan.mjs` の `ISLE_PREF` で直しています。
- 読み直した線は、となりと境を分けあわないので、そのままのこまかさで `arcI` に入れています（ほかの線は間引く）。

## 地面の種類の直し

森・草地・砂漠などの広がりは、Natural Earth II の絵の色から決めています（0.25度ごと）。絵では、小さな島が海の色にまぎれて読めず、
緯度だけで決めると、乾いた島まで熱帯の林になります。砂漠の岸では、水の青がまざった色が林に見えます。そこで `ground.mjs` で、次のように直しています。

- 砂漠にかこまれた林は砂漠に、緑の土地の中のぽつんとした砂漠は乾いた草原に、まわりとくらべて直す。
- それでも合わない所は、`FIX` の表で直す。もとにした記事：
  [カーボベルデ](https://ja.wikipedia.org/wiki/カーボベルデ)（非常に乾燥。雨は年130〜300mm）、[ソコトラ島](https://ja.wikipedia.org/wiki/ソコトラ島)、[アルバ](https://ja.wikipedia.org/wiki/アルバ)、[ボネール島](https://ja.wikipedia.org/wiki/ボネール島)、
  [サンタ・クルス島](https://ja.wikipedia.org/wiki/サンタ・クルス島_(ガラパゴス))（ガラパゴス。低地は乾燥、高地は緑）、[フエルテベントゥラ島](https://ja.wikipedia.org/wiki/フエルテベントゥラ島)（砂漠と半砂漠）、
  [キクラデス諸島](https://ja.wikipedia.org/wiki/キクラデス諸島)（乾いた、やせた土地）、[アセンション島](https://en.wikipedia.org/wiki/Ascension_Island)、[セントヘレナの地理](https://en.wikipedia.org/wiki/Geography_of_Saint_Helena)、
  [オークニー諸島](https://ja.wikipedia.org/wiki/オークニー諸島)（自生した樹木を欠く）、[アウター・ヘブリディーズ](https://en.wikipedia.org/wiki/Outer_Hebrides)、[ケルゲレン諸島の動植物](https://en.wikipedia.org/wiki/Flora_and_fauna_of_the_Kerguelen_Islands)、
  [メセタ](https://ja.wikipedia.org/wiki/メセタ)（スペイン。中部と東部は亜熱帯ステップ）、[セネガル](https://ja.wikipedia.org/wiki/セネガル)、[カタールの地理](https://ja.wikipedia.org/wiki/カタールの地理)、[キプロス島](https://ja.wikipedia.org/wiki/キプロス島)（肥えたメサオリア平野）。
- 日本と北方四島は、森にしてから、地図に描くときに、平らな所の木を少なくする（`js/realmap.js` の `hilly`）。できた地図の森の広さは、日本全体で 67%、長野県で 78% で、
  [森林率](https://ja.wikipedia.org/wiki/森林率)の記事にある林野庁の数字（67%・79%）に近い。[西表島](https://ja.wikipedia.org/wiki/西表島)は 9割が亜熱帯の自然林、[北方四島](https://ja.wikipedia.org/wiki/北方地域)は北海道に近い針葉樹の林。
- マルタは、はっきり書いた記事が見つからなかったので、「まばらな林」にしています。

## 直すとき

- 名前や読みのまちがい：`names.mjs`（世界）か `japan.mjs`（日本）を直して、作り直します。
- 国の名前・首都・国境が変わったとき：外務省のページで確かめてから、`names.mjs` を直します。国境の形は、Natural Earth が直してから取り込みます。
- 地図に描くときの決まり（どの町を出すか・名前の置き方など）は、`js/realmap.js` にあります。
