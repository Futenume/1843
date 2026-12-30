#!/bin/bash
# fetch.sh <集める先のフォルダ> … data/words.bin の材料を集める（chiVe の、よく使われる順の15万語だけ。はじめの約170MBを読んだら、そこでやめる）
set -u
out="$1"; mkdir -p "$out/ipadic"
echo 'chiVe（ワークスアプリケーションズ、Apache-2.0）'
curl -sS https://sudachi.s3-ap-northeast-1.amazonaws.com/chive/chive-1.3-mc90.tar.gz 2>/dev/null | tar -xzO --wildcards '*.txt' 2>/dev/null | head -n 150001 > "$out/chive-head.txt"
echo 'IPA辞書（mecab-ipadic）'
for f in Verb Adj Adverb Noun Noun.adjv Noun.verbal Noun.adverbal; do curl -sS -o "$out/ipadic/$f.csv" "https://raw.githubusercontent.com/taku910/mecab/master/mecab-ipadic/$f.csv"; done
wc -l "$out/chive-head.txt"; ls -la "$out/ipadic"
