# 言葉の意味の近さのデータ（data/words.bin）の作り方

「設定資料 → 食い違い」の「見てほしい」に、設定と**同じ言葉を使っていないけれど、同じ事について書いた文**を並べるためのデータです（32,694語・1,037KB）。
たとえば、設定が「早起き」のとき、本文の「寝坊した」を見つけるのに使います。使う所は `js/wordnear.js`・`js/crossfind.js`・`js/cross.js` です。

夢筆の画面では、「食い違い」を初めて開いたときにだけ読み込みます。読み込んだあとは端末に残るので、つながらない所でも使えます。
調べるのは端末の中だけで、本文も設定も、どこにも送りません。

```
bash tools/words/fetch.sh <集める先のフォルダ>     # 材料を集める（620MB ほど）
node tools/words/build.mjs <集めたフォルダ>        # data/words.bin を作る（10秒ほど。いつ作っても、同じものができる）
node tools/build.mjs                                # 夢筆の版と1ファイル版を作り直す
node --test tests/wordnear.test.js                  # 確かめる
```

## 材料と、使ってよい条件（2026-12-30 に、それぞれの公式の文を読んで確かめた）

| 材料 | 何に使うか | 条件 |
| --- | --- | --- |
| [chiVe](https://github.com/WorksApplications/chiVe) 1.3（mc90） | 言葉の意味を、300この数で表したもの | Apache License 2.0。[README](https://raw.githubusercontent.com/WorksApplications/chiVe/master/README.md) に「Copyright (c) 2024 Works Applications Co., Ltd. All rights reserved.」とある |
| [SudachiDict](https://github.com/WorksApplications/SudachiDict)（2024-07-16）の `small_lex.csv` | 品詞・活用の種類と、ほかの書き方（「昇る」「登る」＝「上る」、「綺麗」「きれい」＝「奇麗」） | Apache License 2.0。UniDic の一部を含む（BSD ライセンス。[LEGAL](https://raw.githubusercontent.com/WorksApplications/SudachiDict/develop/LEGAL)） |
| [IPA辞書（mecab-ipadic）](https://github.com/taku910/mecab)の名詞 | 「自転車」のように、1つの名詞とみる文字の並び（SudachiDict の small では「自転」と「車」に分かれるため） | [COPYING](https://raw.githubusercontent.com/taku910/mecab/master/mecab-ipadic/COPYING)（著作権の表示と条件の文を付ければ、使う・直す・配ることができる） |
| `more.txt` | 順位は低くても、小説によく出る言葉（剣・魔法・暮らしの道具など） | 夢筆のもの |

`more.txt` のほかは、著作権の表示と、変えた所を、`js/vendor/THIRD_PARTY_LICENSES.txt` に書いてあります（アプリの「権利と、使うときの決まり」からも読めます）。

## 作り方のあらまし（`build.mjs`）

1. chiVe の、よく使われる順に15万語までを見て、名詞・副詞は4万位まで、動詞・形容詞はぜんぶ、それに `more.txt` の言葉を選びます。
   「ある」「する」「こと」のように、文を組み立てるだけの語は入れません。
2. どの語にも共通する向きを引き、残った中で大きくちがう64の向きだけを残して、1つを16段階の粗い数にします。
   300この数のままで比べたときと、見つかる文の数は、ほとんど変わりませんでした。
3. 本文の中で言葉を見つけるための、活用の種類と、ほかの書き方を付けます。いまの小説に出てきそうにない、むずかしい字の書き方は入れません。
   ひらがなだけの書き方は、助詞や活用の並びとも読めるもの（「しない」＝竹刀、「ないと」＝ナイト）を入れません。まちがえて拾うと、かかわりのない文が並ぶためです。
4. gzip で縮めます。ブラウザは `DecompressionStream` で元に戻します。

## できないこと

- **反対の意味の言葉も「近い」になります**（早起きと寝坊、好きと嫌い）。同じ事について書いた文を探すためのもので、合っているか、ちがっているかは決められません。
  だから、波線の知らせには使わず、「見てほしい」に文を並べるのにだけ使います。
- 名前・数・決まった呼び方（年齢・一人称・月の名前・値段など）は、意味の近さでは比べられないので、使いません（`js/cross.js` の `EXACT`）。
- 1つの言葉に意味がいくつもあるとき（「上る」と「登る」、「張る」と「貼る」）は、分けられません。
- 作った言葉（物語だけの地名や道具の名前）は、入っていません。
