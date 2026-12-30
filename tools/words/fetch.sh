#!/bin/bash
# fetch.sh <集める先のフォルダ> … data/words.bin の材料を集める（合わせて約620MB）
set -u
out="$1"; mkdir -p "$out"; at=https://sudachi.s3-ap-northeast-1.amazonaws.com
echo 'chiVe 1.3（mc90）の、よく使われる順に15万語まで（はじめの約170MBを読んだら、そこでやめる）'
curl -sS "$at/chive/chive-1.3-mc90.tar.gz" 2>/dev/null | tar -xzO --wildcards '*.txt' 2>/dev/null | head -n 150001 > "$out/chive-head.txt"
echo 'SudachiDict（2024-07-16）の small_lex.csv'
curl -sS -o "$out/small_lex.zip" "$at/sudachidict-raw/20240716/small_lex.zip" && unzip -p "$out/small_lex.zip" small_lex.csv > "$out/small_lex.csv"
echo 'IPA辞書（mecab-ipadic）の名詞'
mkdir -p "$out/ipadic"; for f in Noun Noun.verbal Noun.adjv Noun.adverbal; do curl -sS -o "$out/ipadic/$f.csv" "https://raw.githubusercontent.com/taku910/mecab/master/mecab-ipadic/$f.csv"; done
wc -l "$out/chive-head.txt" "$out/small_lex.csv"
