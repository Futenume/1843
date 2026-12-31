// AI の声（js/voiceai.js）のテスト。Node.js だけで動く（画面は使わない）。
//   node --test tests/voiceai.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync, statSync } = require('node:fs');
const { join } = require('node:path');
globalThis.window = globalThis;
require('../js/textstats.js');
require('../js/consistency.js');
require('../js/voice.js');
require('../js/voiceai.js');
const NS = globalThis.Tsuzuri;
const A = NS.VoiceAI;
const root = join(__dirname, '..');
const read = (f) => readFileSync(join(root, f), 'utf8');

/** 置き場所が返してくる形（ZONOS3 の /v2/speakers） */
const SERVER = [
  { id: 's1', label: 'Cillian' }, { id: 's2', label: 'Imogen' }, { id: 's3', label: 'Jett' },
  { id: 's4', label: 'Morgana' }, { id: 's5', label: 'Rupert' }, { id: 's6', label: 'Sakura' },
  { id: 's7', label: 'Savannah' }, { id: 's8', label: 'Thaddeus' }, { id: 's9', label: 'Willow' },
  { id: 's10', label: 'Wyatt' }, { id: 's11', label: 'American Female' }, { id: 's12', label: 'American Male' },
  { id: 's13', label: 'British Female' },
];
const person = (id, name, gender, age) => ({ id, name, gender, age });

test('声の一覧：夢筆に入れた声だけを使い、知らない声（実在の人の名前など）は使わない', () => {
  const list = A.match(SERVER.concat([
    { id: 'x1', label: 'Taylor Swift' }, { id: 'x2', label: '有名な人' }, { id: 'x3', label: '' }, { id: 'x4' },
  ]));
  assert.equal(list.length, SERVER.length, '知らない声は落とす');
  list.forEach((v) => {
    assert.ok(A.CATALOG.some((c) => c.key === v.key), v.key + ' は夢筆の一覧にある');
    assert.ok(v.name && v.note, v.key + ' に日本語の名前と説明がある');
    assert.ok(v.sex === 'm' || v.sex === 'f', v.key + ' に男女がある');
  });
  // 同じ声が2つ返ってきても、1つにする
  assert.equal(A.match([{ id: 'a', label: 'Cillian' }, { id: 'b', label: 'cillian ' }]).length, 1);
  // 一覧が空・おかしな形でも、落ちない
  assert.deepEqual(A.match(null), []);
  assert.deepEqual(A.match([{ label: '名前だけで id が無い' }]), []);
});

test('声の一覧：実在の人の名前や、有名人の名前を入れていない', () => {
  const src = read('js/voiceai.js');
  A.CATALOG.forEach((c) => {
    assert.ok(/^[A-Za-z][A-Za-z ]*$/.test(c.key), c.key + ' は公式の一覧の名前');
    assert.ok(c.name.length <= 14, c.name + ' は短い');
  });
  // 公式の一覧（ZONOS3-Mini の assets/default_voices）にある名前だけを使う
  const OFFICIAL = ['AmericanFemale', 'AmericanMale', 'BritishFemale',
    'Cillian', 'Imogen', 'Jett', 'Morgana', 'Rupert', 'Sakura', 'Savannah', 'Thaddeus', 'Willow', 'Wyatt'];
  A.CATALOG.forEach((c) => assert.ok(OFFICIAL.includes(c.key.replace(/ /g, '')), c.key + ' は公式の一覧にある'));
  assert.ok(src.length > 1000, 'js/voiceai.js がある');
  assert.equal(new Set(A.CATALOG.map((c) => c.key)).size, A.CATALOG.length, '同じ名前が2つない');
});

test('声の割りあて：女の人には女の人の声、男の人には男の人の声', () => {
  const list = A.match(SERVER);
  const C = A.assign([
    person('a', '太郎', '男', '17'), person('b', '花子', '女', '16'),
    person('c', '次郎', '男', '40'), person('d', '桜', '女性', '30'),
  ], list, {});
  assert.equal(C.a.sex, 'm');
  assert.equal(C.c.sex, 'm');
  assert.equal(C.b.sex, 'f');
  assert.equal(C.d.sex, 'f');
  assert.ok(C.narration && C.unknown, '地の文と、分からないときの声もある');
});

test('声の割りあて：人物どうし・地の文と、同じ声にしない（声が変わったと分かるように）', () => {
  const list = A.match(SERVER);
  const C = A.assign([
    person('a', 'ア', '男'), person('b', 'イ', '女'), person('c', 'ウ', '男'),
    person('d', 'エ', '女'), person('e', 'オ', '男'), person('f', 'カ', '女'),
  ], list, {});
  const ids = ['a', 'b', 'c', 'd', 'e', 'f', 'narration', 'unknown'].map((k) => C[k].id);
  assert.equal(new Set(ids).size, ids.length, '8人ぶん、全部ちがう声');
});

test('声の割りあて：声より人数が多いときも、決まった形で割りあてる（落ちない）', () => {
  const few = A.match([{ id: 's1', label: 'Cillian' }, { id: 's2', label: 'Imogen' }]);
  const people = [];
  for (let i = 0; i < 12; i++) people.push(person('p' + i, '人' + i, i % 2 ? '女' : '男'));
  const C = A.assign(people, few, {});
  people.forEach((p) => {
    assert.ok(C[p.id] && C[p.id].id, p.id + ' に声がある');
    assert.equal(C[p.id].sex, p.gender === '女' ? 'f' : 'm', p.id + ' は男女が合っている');
  });
});

test('声の割りあて：自分で選び直した声が、いちばん強い', () => {
  const list = A.match(SERVER);
  const sakura = list.find((v) => v.key === 'Sakura');
  const C = A.assign([person('a', '太郎', '男', '17')], list, { a: sakura.id, narration: 'ない声' });
  assert.equal(C.a.id, sakura.id, '選んだ声になる');
  assert.ok(C.narration, '無い声を選んでいても、地の文の声は決まる');
});

test('声の割りあて：声が無いときは、何も返さない（端末の声に戻す）', () => {
  assert.deepEqual(A.assign([person('a', '太郎', '男')], [], {}), {});
  assert.deepEqual(A.assign(null, [], {}), {});
});

test('どの声で読むか：地の文・台詞・だれの台詞か分からないとき', () => {
  const list = A.match(SERVER);
  const C = A.assign([person('a', '太郎', '男')], list, {});
  assert.equal(A.voiceFor({ kind: 'narr' }, C).id, C.narration.id);
  assert.equal(A.voiceFor({ kind: 'line', who: 'a' }, C).id, C.a.id);
  assert.equal(A.voiceFor({ kind: 'line', who: null }, C).id, C.unknown.id);
  assert.equal(A.voiceFor({ kind: 'line', who: 'いない人' }, C).id, C.unknown.id);
  assert.equal(A.voiceFor({ kind: 'narr' }, null), null);
});

test('読み込みの失敗を、日本語で知らせる', () => {
  assert.match(A.jp(new Error('WebGPU is not available in this browser')), /対応していません/);
  assert.match(A.jp(new Error('No WebGPU adapter found')), /画面の部品/);
  assert.match(A.jp(new Error('Failed to fetch')), /受け取れませんでした/);
  assert.match(A.jp(new Error('QuotaExceededError: quota')), /空きが足りない/);
  assert.equal(A.jp(''), '読み込めませんでした。');
  // 英語のままの文が、そのまま画面に出ない（知らない失敗は、その文を出す）
  assert.equal(A.jp(new Error('なにかの失敗')), 'なにかの失敗');
});

test('AI の本体は、押したときだけ読み込む（入れるときには取り寄せない）', () => {
  const sw = read('sw.js');
  const files = JSON.parse(sw.match(/const FILES = (\{[\s\S]*?\n\});/)[1]);
  const later = JSON.parse(sw.match(/const LATER = (\{[\s\S]*?\n\});/)[1]);
  A.CATALOG.forEach(() => { /* 声そのものは、夢筆に入れない（置き場所から受け取る） */ });
  ['js/vendor/zonos/engine.js', 'js/vendor/zonos/worker.js', 'js/vendor/zonos/codec-worker.js'].forEach((f) => {
    assert.ok(!files[f], f + ' は、入れるときには取り寄せない');
    assert.ok(later[f], f + ' は、はじめて使ったときに保存する');
    assert.ok(statSync(join(root, f)).size > 1000, f + ' がある');
  });
  assert.ok(read('index.html').includes('<script src="js/voiceai.js"></script>'), 'js/voiceai.js を読み込んでいる');
  assert.ok(files['js/voiceai.js'], 'js/voiceai.js は、ふだんどおり保存する');
});

test('権利：読み上げの AI の決まりと出典を、権利の画面と README に書いてある', () => {
  require('../js/publish.js');
  require('../js/rights.js');
  const row = NS.Rights.RULES.find((r) => r[0] === '読み上げの AI');
  assert.ok(row, '権利の画面に、読み上げの AI の行がある');
  assert.match(row[1], /ZONOS3-Mini/);
  assert.match(row[1], /MIT/);
  assert.match(row[1], /Apache License 2\.0/);
  assert.match(row[1], /実在の人の声は入れていません/);
  assert.ok(read('README.md').includes('- **読み上げの AI**：' + row[1]), 'README にも同じ文');
  const parts = read('js/vendor/THIRD_PARTY_LICENSES.txt');
  assert.ok(parts.includes('ZONOS3-Mini'), '部品の決まりに ZONOS3-Mini がある');
  assert.ok(parts.includes('Copyright (c) 2026 Zyphra, Inc.'), '公式の MIT の文がそのまま入っている');
});

test('読み上げの画面：AI の声でも、端末の声でも、同じ所で選べる', () => {
  const ed = read('js/views/editor.js');
  assert.ok(ed.includes('aiOn()'), 'AI の声を使うかを見ている');
  assert.ok(/約1GB|V\.SIZE|VoiceAI\.SIZE/.test(ed) || ed.includes('V.SIZE'), '大きさを先に出す');
  assert.ok(ed.includes('Wi-Fi'), 'Wi-Fi がおすすめ、と先に出す');
  assert.ok(ed.includes('speakAi('), 'AI の声で読む所がある');
  assert.ok(ed.includes('端末の声で読みます'), '読めないときは端末の声に戻す');
  assert.ok(ed.includes('testAi('), '見本を聴ける');
  assert.equal(A.SIZE, '約1GB');
  assert.ok(A.SAMPLE.length >= 10 && A.SAMPLE.length <= 40, '見本の文が短い');
});
