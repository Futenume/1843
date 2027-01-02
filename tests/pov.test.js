// 視点人物（三人称の一元視点・多元視点）のテスト（node --test tests/pov.test.js）
const test = require('node:test');
const assert = require('node:assert/strict');
require('../js/textstats.js');
require('../js/pov.js');
require('../js/consistency.js');
const { Text, Pov, Consistency } = globalThis.Tsuzuri;

const ENTRIES = [
  { id: 'r', type: 'character', name: 'リオ' },
  { id: 'm', type: 'character', name: 'マルタ' },
  { id: 'k', type: 'character', name: '黒鉄' },
];
const INDEX = Consistency.buildNameIndex(ENTRIES);

/** 本文を読み取る（指定した視点人物つき） */
function read(text, pov) {
  const a = Text.analyze(text);
  const mentions = Consistency.findMentions(a.masked, INDEX);
  return Pov.read(text, { analysis: a, mentions, index: INDEX, pov: pov || '' });
}
/** 指摘だけを取り出す */
function issues(text, opt) {
  const o = opt || {};
  return Consistency.check(text, {
    entries: ENTRIES, rules: { ng: [], narrator: o.narrator || 'third' },
    narrator: o.narrator || 'third', pov: o.pov || '', chapterNo: 1, enabled: {},
  }).issues.filter((i) => i.ruleId === 'pov-inside' || i.ruleId === 'pov-scene');
}
const words = (r) => r.scenes.reduce((a, s) => a.concat(s.others.map((x) => x.word)), []);

test('視点人物以外の心の中を見つける', () => {
  const t = ['リオは門の前で立ち止まった。だれかが待っている、とリオは思った。',
    'マルタは内心では、この門をくぐりたくなかった。'].join('\n');
  const r = read(t, 'r');
  assert.equal(r.scenes.length, 1);
  assert.equal(r.scenes[0].povId, 'r');
  assert.deepEqual(words(r), ['内心']);
});

test('外から見た様子は、視点のブレにしない', () => {
  const t = ['リオはマルタの顔をうかがった。',
    'マルタは嬉しそうだった。',
    'マルタは驚いたように目を見開いた。',
    'マルタは安心したらしい。',
    '黒鉄は、うれしそうに笑った。',
    'マルタは不満げに唇を曲げた。'].join('\n');
  assert.deepEqual(words(read(t, 'r')), []);
});

test('視点人物自身の心の中は、指摘しない', () => {
  const t = 'リオは唇を噛んだ。悔しかった。もう一度だけ試そう、とリオは決めた。';
  assert.deepEqual(words(read(t, 'r')), []);
});

test('「と思った」の主語は、文の先頭の「は」で決まる', () => {
  // 「マルタが」は文の中の主語なので、「思った」のはリオ
  const t = 'リオは、マルタが来るだろうと思った。';
  assert.deepEqual(words(read(t, 'r')), []);
});

test('場面が変われば、視点人物が変わってもよい', () => {
  const t = ['マルタは地図を広げ、この道でいいはずだと確信した。', '',
    'リオは焚き火を見つめた。明日には着く。そう思うと、少し怖かった。'].join('\n');
  const r = read(t);
  assert.equal(r.scenes.length, 2);
  assert.equal(r.scenes[0].povId, 'm');
  assert.equal(r.scenes[1].povId, 'r');
  assert.deepEqual(words(r), []);
});

test('段落ごとに1行あける作品は、1行あきを場面の区切りにしない', () => {
  const lines = ['リオは門の前で立ち止まった。', '', '中からは人の声が聞こえる。', '',
    'だれかが待っている、とリオは思った。', '', 'マルタは内心、帰りたかった。', ''];
  const r = read(lines.join('\n'), 'r');
  assert.equal(r.scenes.length, 1);
  assert.deepEqual(words(r), ['内心', '帰りたかった']);
});

test('記号だけの行は、場面の区切りになる', () => {
  const t = ['マルタは、もう戻れないと覚悟した。', '◆', 'リオは窓の外を見た。夜だ、と思った。'].join('\n');
  const r = read(t);
  assert.equal(r.scenes.length, 2);
  assert.deepEqual(words(r), []);
});

test('台詞の中の気持ちは、視点のブレにしない', () => {
  const t = ['リオは黙っていた。', 'マルタは「うれしかった」と言った。',
    '黒鉄は「内心では怖かったんだ」と打ち明けた。'].join('\n');
  assert.deepEqual(words(read(t, 'r')), []);
});

test('指摘の文には、だれの心の中かと、この場面の視点人物が入る', () => {
  const t = 'リオは門を見上げた。そうするしかない、とリオは思った。\nマルタは内心、帰りたかった。';
  const got = issues(t, { narrator: 'third', pov: 'r' }).filter((i) => i.ruleId === 'pov-inside');
  assert.ok(got.length >= 1);
  assert.match(got[0].message, /マルタの心の中/);
  assert.match(got[0].message, /リオの視点/);
});

test('一元視点で話の中の視点が変わると、知らせる', () => {
  const t = ['マルタは、もう戻れないと覚悟した。', '',
    'リオは窓の外を見た。もう戻れない、と思った。'].join('\n');
  const got = issues(t, { narrator: 'third' }).filter((i) => i.ruleId === 'pov-scene');
  assert.equal(got.length, 1);
  assert.match(got[0].message, /一元視点/);
});

test('多元視点なら、場面ごとに視点が変わっても知らせない', () => {
  const t = ['マルタは、もう戻れないと覚悟した。', '',
    'リオは窓の外を見た。もう戻れない、と思った。'].join('\n');
  assert.deepEqual(issues(t, { narrator: 'multi' }), []);
});

test('神視点と一人称では、視点のブレを調べない', () => {
  const t = 'リオは門を見上げた。\nマルタは内心、帰りたかった。';
  assert.deepEqual(issues(t, { narrator: 'omniscient' }), []);
  assert.deepEqual(issues(t, { narrator: 'first' }), []);
});

test('指定した視点人物が場面に出てこないときは、場面ごとに1回だけ知らせる', () => {
  const t = 'マルタは地図を広げた。この道でいい、とマルタは確信した。黒鉄は嬉しかった。';
  const got = issues(t, { narrator: 'multi', pov: 'r' });
  const scene = got.filter((i) => i.ruleId === 'pov-scene');
  assert.equal(scene.length, 1);
  assert.match(scene[0].message, /マルタの視点/);
  assert.match(scene[0].message, /リオ/);
});

test('話ごとの一覧（survey）が、視点人物とブレの数を返す', () => {
  const chapters = [
    { id: 'c1', title: '門', body: 'リオは門を見上げた。そうするしかない、とリオは思った。\nマルタは内心、帰りたかった。', pov: 'r' },
    { id: 'c2', title: '地図', body: 'マルタは地図を広げ、この道でいいと確信した。', pov: '' },
  ];
  const rows = Pov.survey(chapters, { index: INDEX });
  assert.equal(rows.length, 2);
  assert.equal(rows[0].povId, 'r');
  assert.equal(rows[0].set, 'r');
  assert.equal(rows[0].others, 2);
  assert.equal(rows[1].povId, 'm');
  assert.equal(rows[1].others, 0);
});

test('人物を1人も登録していなくても、落ちない', () => {
  const idx = Consistency.buildNameIndex([]);
  const a = Text.analyze('だれかが門の前に立っていた。');
  const r = Pov.read('だれかが門の前に立っていた。', { analysis: a, mentions: [], index: idx });
  assert.equal(r.scenes.length, 1);
  assert.equal(r.povId, '');
});

test('空の本文でも、落ちない', () => {
  const r = read('');
  assert.ok(Array.isArray(r.scenes));
  assert.deepEqual(words(r), []);
});
