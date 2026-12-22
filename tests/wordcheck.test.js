// 使い方の練習：決めた言葉が書けたかを見分ける部品のテスト（npm test または node --test tests/wordcheck.test.js）
const test = require('node:test');
const assert = require('node:assert/strict');
require('../js/wordcheck.js');
const W = globalThis.Tsuzuri.WordCheck;

/** 本文に書いたときと同じ調べ方（書き始めの文 base → いまの文 text） */
const write = (spec, base, ...texts) => {
  const target = W.parse(spec);
  const tr = W.tracker(base);
  let r = null;
  texts.forEach((t) => { r = W.check(target, tr.update(t), { text: t, base: tr.base() }); });
  return r;
};

test('書く言葉：見せる形と、ほかの書き方を読む', () => {
  const p = W.parse('{朝|あさ}になった。');
  assert.equal(p.show, '朝になった。');
  assert.equal(p.cells.length, 6);
  assert.deepEqual(p.forms.map((f) => f.s), ['朝になった', 'あさになった']);
  assert.deepEqual(p.forms[1].at, [0, 0, 1, 2, 3, 4, 5], 'かなで書くと「朝」は、2字そろって明るくなる');
  assert.equal(W.parse('ミナ').show, 'ミナ');
  assert.equal(W.parse('{みなと|港}{町|まち|街}').forms.length, 6, '組み合わせの数だけ');
});

test('漢字・かな・全角半角・句読点・空白のちがいは、まちがいにしない', () => {
  for (const s of ['朝になった。', '朝になった', 'あさになった。', 'アサニナッタ', '　朝になった。', '朝 に なった 。', '朝になった！', '朝になった｡']) {
    assert.ok(write('{朝|あさ}になった。', '', s).done, `「${s}」`);
  }
  for (const s of ['18', '１８', '十八']) assert.ok(write('ミナは{18|十八}歳だった。', '', `ミナは${s}歳だった`).done, s);
  assert.ok(write('ミナ', '', 'みな').done, 'カタカナの名前を、ひらがなで');
  assert.ok(write('ミナ', '', 'ﾐﾅ').done, '半角カナ');
  assert.ok(write('「{おはよう|お早う}」', '', '『お早う』').done, '二重かぎかっこ');
});

test('前の版で反応しなかった書き方でも、反応する', () => {
  // 4文字以下の言葉
  assert.ok(write('おはよう', '', 'おはよう').done);
  assert.ok(write('ミナ', '', 'ミナ').done);
  // 前の文を消して、書き直した（文字の数は増えていない）
  assert.ok(write('{朝|あさ}になった。', '　空は高く、風は冷たかった。', '　空は高く', '　', '', '朝になった。').done);
  // 前と同じ言葉を、消してもう一度書いた
  assert.ok(write('{朝|あさ}になった。', '　朝になった。', '　朝になった', '　朝に', '　', '　朝', '　朝になった。').done);
  // 前と同じ言葉が残っていて、もう一度下に書いた
  assert.ok(write('{朝|あさ}になった。', '　朝になった。', '　朝になった。\n　朝になった。').done);
  // 前の文の頭に書き足した（同じ字「朝」で始まる文の前でも）
  assert.ok(write('{朝|あさ}になった。', '　朝、目が覚めた。', '　朝になった。朝、目が覚めた。').done);
});

test('前からある字だけでは、できたことにしない', () => {
  assert.ok(!write('{朝|あさ}になった。', '　朝になった。', '　朝になった。').done, '書く前から');
  assert.ok(!write('{朝|あさ}になった。', '　朝になった。', '　朝になった。\n').done, '改行しただけ');
  assert.ok(!write('{朝|あさ}になった。', '　朝になった。夜になった。', '　朝になった。').done, 'ほかの文を消しただけ');
  assert.ok(!write('{朝|あさ}になった。', '', '夜になった。').done, 'ちがう言葉');
});

test('書けたところまで、1字ずつ数える', () => {
  const at = (s) => write('{朝|あさ}になった。', '', s).n;
  assert.deepEqual(['', 'あ', 'あさ', '朝', '朝に', 'あさにな', '朝になっ', '朝になった', '朝になった。'].map(at), [0, 0, 1, 1, 2, 3, 4, 5, 6]);
  const r = write('{朝|あさ}になった。', '', '朝になつた');
  assert.equal(r.n, 3, 'ちがう字を書いても、書けた所は残す');
  assert.ok(r.wrong);
  assert.equal(r.next, 'っ', '次に書く字');
  assert.ok(!write('{朝|あさ}になった。', '', '朝になつた', '朝にな').wrong, 'ちがう字を消したら、まちがいではない');
  assert.ok(write('{朝|あさ}になった。', '', 'こんにちは').wrong);
  assert.ok(!write('{朝|あさ}になった。', '', 'こんにちは', 'こんにちは朝に').wrong, '続けて書き始めても、よい');
  assert.equal(write('{朝|あさ}になった。', '', '').wrong, false, '何も書いていない');
});

test('「」の中に書く：中に書けたら、できた。外に書いたら、まだ', () => {
  const spec = '「{おはよう|お早う}」';
  assert.ok(!write(spec, '　朝になった。\n', '　朝になった。\n「」').done);
  // 「」のボタンを押した直後と、中を書いている途中は、まちがいではない（閉じるかっこは、先に入っている）
  const open = write(spec, '　朝になった。\n', '　朝になった。\n「」');
  assert.equal(open.n, 1);
  assert.ok(!open.wrong);
  const half = write(spec, '　朝になった。\n', '　朝になった。\n「」', '　朝になった。\n「おは」');
  assert.equal(half.n, 3);
  assert.ok(!half.wrong);
  assert.equal(half.next, 'よ');
  assert.ok(write(spec, '　朝になった。\n', '　朝になった。\n「」', '　朝になった。\n「おはよう」').done);
  const out = write(spec, '', '「」', '「」おはよう');
  assert.ok(!out.done && out.wrong);
});

test('欄の中身ぜんぶで見る（名前など）：前からある字が残っていたら、まだ', () => {
  const t = W.parse('ミナ');
  assert.ok(W.check(t, 'ミナ', { whole: true }).done);
  assert.ok(W.check(t, ' みな ', { whole: true }).done);
  assert.ok(!W.check(t, '新しい人物ミナ', { whole: true }).done);
  assert.ok(W.check(W.parse('{旅立ち|旅だち|たびだち}'), '第二話　旅立ち').done, '話の名前は、「第二話」が残っていてもよい');
});

test('「できた」にするまでの待ち時間：変換の途中・「。」がまだのときは、長めに待つ', () => {
  const spec = '{朝|あさ}になった。';
  const ms = (s, composing) => W.restMs(write(spec, '', s), composing);
  assert.equal(ms('朝になった。', false), 500);
  assert.equal(ms('朝になった', false), 1500, '「。」をこれから打つかもしれない');
  assert.equal(ms('朝になった。', true), 1000, '見せた形のとおり');
  assert.equal(ms('朝になった', true), 1800);
  assert.equal(ms('あさになった', true), 3000, '読みがなのまま：漢字への変換を待つ');
  assert.equal(ms('あさになった。', false), 500, 'かなのまま決めたら、それでよい');
});

test('書いた字の取り出し：真ん中に入れた・一部を消した', () => {
  const tr = W.tracker('あいうえお');
  assert.equal(tr.update('あいXうえお'), 'X');
  assert.equal(tr.base(), 'あいうえお');
  assert.equal(tr.update('あいXえお'), 'X', '前からある「う」を消した');
  assert.equal(tr.base(), 'あいえお');
  assert.equal(tr.update('あいXうえお'), 'Xう', '消した字を書き直したら、書いた字になる');
  assert.equal(tr.update(''), '');
  assert.equal(tr.base(), '');
  assert.equal(tr.update('あいうえお'), 'あいうえお');
});
