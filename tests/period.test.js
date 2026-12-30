/*
 * 夢筆 — 添削「句点の付け忘れ」のテスト
 * 書いておいた文（tests/period）と、ほんもののように書いた短い話（tests/gather。行の終わりの「。」を消して、見つかる割合を見る）で確かめる
 */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { lines, written, real } = require('./period/measure.js');
const NS = globalThis.Tsuzuri;
const of = (text, opts) => NS.Proofread.proofread(text, Object.assign({ rules: {} }, opts)).filter((x) => x.ruleId === 'period');

test('句点の付け忘れ：書いておいた文で、見落としもまちがいもない', () => {
  for (const name of ['dev', 'held']) {
    const r = written(name); assert.ok(r.ng >= 50 && r.ok >= 60);
    assert.deepEqual(r.extra, [], `${name}：付けてはいけない所に付けた`);
    assert.deepEqual(r.miss, [], `${name}：見落とした`);
  }
});

test('句点の付け忘れ：29の短い話で、そのままの本文には1つも付かず、「。」を消した行の97%より多くを見つける', () => {
  const files = [].concat(...['dev', 'held'].map((d) => fs.readdirSync(path.join(__dirname, 'gather', d)).filter((f) => /\.txt$/.test(f)).map((f) => path.join(__dirname, 'gather', d, f))));
  const r = real(files); assert.equal(files.length, 29); assert.ok(r.cut > 300);
  assert.deepEqual(r.marks, []);
  assert.ok(r.found / r.cut > 0.97, `${r.found}/${r.cut}`);
});

test('句点の付け忘れ：印は文の終わりだけに付き、直すと「。」が1つ足される（ルビ・行の終わりの空白があっても）', () => {
  const t = '空は黒かった。\n「まさか」\nリオは実は魔王だった';
  const [x] = of(t); assert.equal(of(t).length, 1);
  assert.equal(x.severity, 'warning'); assert.equal(x.category, '記号'); assert.equal(x.end, t.length); assert.ok(x.fixable);
  assert.equal(x.text, '魔王だった'); assert.equal(x.suggestion, '魔王だった。'); assert.match(x.message, /「。」がありません/);
  assert.equal(NS.Proofread.applyFixes(t, of(t)), t + '。');
  for (const [a, b] of [
    ['　わたしは｜魔女《まじょ》です　\n　夜が来た。', '　わたしは｜魔女《まじょ》です。　\n　夜が来た。'],
    ['森の奥には、一匹の｜竜《りゅう》', '森の奥には、一匹の｜竜《りゅう》。'],
    ['彼女が見たのは、赤い竜《りゅう》\n　雨だった。', '彼女が見たのは、赤い竜《りゅう》。\n　雨だった。'],
    ['《《絶対》》に、許さない', '《《絶対》》に、許さない。'],
  ]) assert.equal(NS.Proofread.applyFixes(a, of(a)), b);
});

test('句点の付け忘れ：同じ所にほかの直しがあっても、まとめて直すと、どちらも直る', () => {
  const all = (t, o) => NS.Proofread.applyFixes(t, NS.Proofread.proofread(t, Object.assign({ rules: {} }, o)).filter((x) => x.fixable && x.ruleId !== 'hyouki'));
  assert.equal(all('　やっと映画が見れた\n　夜になった'), '　やっと映画が見られた。\n　夜になった。');
  assert.equal(all('「わかった。」とサーバは言った', { styleRules: [{ from: 'サーバ', to: 'サーバー' }] }), '「わかった」とサーバーは言った。');
});

test('句点の付け忘れ：いま書いている行は待つ。ほかの行へ移ったら知らせる', () => {
  const t = '朝が来た\nリオは起き上がった'; const wait = []; const onWait = (from, to) => wait.push([from, to]);
  assert.deepEqual(lines(t, { writing: t.length, onWait }), [0]); assert.deepEqual(wait, [[5, t.length]]);
  assert.deepEqual(lines(t, { writing: 2, onWait }), [1]); assert.deepEqual(wait[1], [0, 4]);
  assert.deepEqual(lines(t, { writing: null, onWait }), [0, 1]); assert.equal(wait.length, 2);
  // 待つものがない行では、知らせない
  assert.deepEqual(lines('朝が来た。\nリオ', { writing: 8, onWait }), []); assert.equal(wait.length, 2);
});

test('句点の付け忘れ：話の題と同じ行・会話の続き・文の途中で変えた行には付けない', () => {
  assert.deepEqual(lines('少女は眠らない\n\n　夜が来た。', { title: '少女は眠らない' }), []);
  assert.deepEqual(lines('「今日はいい天気だ\nどこかへ行こう\nきっと楽しい」\n彼は笑った'), [3]);
  assert.deepEqual(lines('僕は\n昨日拾った\n猫と\n暮らしている。'), []);
  // 消した・無視した指摘は出ない
  const t = 'リオは走った\n　ミナも、いっしょに走った'; const [x] = of(t); const key = NS.Proofread.issueKey(x);
  assert.deepEqual(of(t, { ignore: new Set([key]) }).map((y) => y.start > 6), [true]); // 無視するのは、その文だけ
  assert.deepEqual(of(t, { rules: { period: false } }), []);
});

test('句点の付け忘れ：変わった本文でも止まらない', () => {
  for (const t of ['', '\n', '　', '。', '「', '」', '\n\n\n', 'た', 'る\n', '《》', '｜', '𠮷だった', '😀', 'あ'.repeat(50000), '雨が降る\n'.repeat(20000), '「あ\n'.repeat(5000), '\u0000た', null, undefined]) assert.ok(Array.isArray(NS.Proofread.proofread(t, {})));
  const t0 = Date.now(); lines('彼は歩いた\n　'.repeat(20000)); assert.ok(Date.now() - t0 < 4000);
});
