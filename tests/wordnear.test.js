'use strict';
// 言葉の意味の近さ（js/wordnear.js・data/words.bin）の単体テスト。作り方は tools/words/README.md。画面は tests/e2e-cross.js
const test = require('node:test'); const assert = require('node:assert/strict'); const fs = require('node:fs'); const path = require('node:path'); const zlib = require('node:zlib');
globalThis.window = globalThis; const root = path.join(__dirname, '..');
globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {}, key: () => null, length: 0 };
const M = require('./crosscheck/measure.js'); const NS = globalThis.Tsuzuri; let seq = 0; NS.UI = { uid: (k) => `${k || 'id'}_${++seq}`, lsGet: (k, d) => d, lsSet() {} };
['crossfind', 'cross', 'store', 'wordnear'].forEach((f) => require(`../js/${f}.js`));
const W = NS.WordNear; const X = NS.Cross; const DATA = fs.readFileSync(path.join(root, W.DATA)); const raw = zlib.gunzipSync(DATA);
const found = (s) => { const l = W.words(s); const o = []; for (let i = 0; i < l.length; i += 3) o.push(`${s.slice(l[i + 1], l[i + 2])}:${W.word(l[i])}`); return o; };
const near = (a, b) => { const [x, y] = [W.find(a), W.find(b)]; assert.ok(x >= 0 && y >= 0, `${a}・${b} が、データにある`); return W.row(x, [y])[0]; };

test('壊れたデータ・ちがうデータ・途中で切れたデータは、はっきり断る。前からあるものは、そのまま使える', async () => {
  assert.equal(W.ready(), false); await assert.rejects(W.open(Buffer.from('これは言葉のデータではありません。ほんとうに。')), /形がちがいます/); await assert.rejects(W.open(raw.subarray(0, raw.length - 40)), /切れています/); await assert.rejects(W.open(new Uint8Array(3)), /形がちがいます/); assert.equal(W.ready(), false);
  await W.open(DATA); assert.ok(W.ready()); const n = W.size(); assert.ok(n > 30000, `${n} 語`); await assert.rejects(W.open(raw.subarray(0, 5000)), /切れています/); await assert.rejects(W.open(DATA.subarray(0, DATA.length >> 1))); assert.equal(W.size(), n); assert.ok(near('早起き', '寝坊') > 0.5, '読み直しに失敗しても、前のデータのまま');
  await W.open(new Uint8Array(raw)); assert.equal(W.size(), n, '縮めていない形でも読める'); assert.ok(DATA.length < 1200 * 1024, `${DATA.length} バイト（はじめて開くときに読み込むので、大きくしない）`);
});
test('文の中の言葉を見つける：活用・ほかの書き方・ひとまとまりの名詞', () => {
  for (const [s, ...want] of [['彼は毎朝、寝坊してばかりいる', '寝坊:寝坊'], ['扉が開かない', '扉:扉', '開:開く'], ['坂を登る', '登:上る'], ['空に昇った', '昇:上る'], ['そっと訊いた', '訊:聞く'], ['自転車で坂を下る', '自転車:自転車'], ['静かな湖', '静か:静か', '湖:湖']]) { const l = found(s); want.forEach((w) => assert.ok(l.includes(w), `${s}：${w} がない（${l.join('　')}）`)); }
  assert.equal(W.form(W.find('聞く'), '訊'), '訊く', '画面には、本文の書き方で出す'); assert.equal(W.form(W.find('自転車'), '自転車'), '自転車');
});
test('ひらがなの読みちがい・数のあとの1字・長い言葉の切れはしは、拾わない', () => {
  for (const [s, no] of [['もうしないと決めた', '竹刀'], ['早くしないと遅れる', 'ナイト'], ['少し高いところに立った', '従兄弟'], ['目をふさいでいた', '夫妻'], ['三本の矢', '本'], ['洋風の家', '風'], ['マントルピースの前', 'マント'], ['スイッチバックの駅', 'スイッチ']]) assert.ok(!found(s).some((x) => x.endsWith(':' + no)), `${s}：${found(s).join('　')}`);
});
test('近さ：同じ事についての言葉は近く、かかわりのない言葉は遠い（反対の意味の言葉も「近い」になる）', () => {
  for (const [a, b] of [['早起き', '寝坊'], ['敬語', '返事'], ['猫', '犬'], ['病気', '医者'], ['海', '船'], ['剣', '刀'], ['怒る', '泣く'], ['寒い', '雪'], ['料理', '包丁'], ['泳ぐ', '溺れる']]) assert.ok(near(a, b) >= X.LOOK.near, `${a}・${b}：${near(a, b).toFixed(2)}`);
  for (const [a, b] of [['早起き', '硬貨'], ['猫', '裁判'], ['料理', '戦争'], ['海', '帳簿'], ['病気', '太鼓'], ['寒い', '投票']]) assert.ok(near(a, b) < 0.15, `${a}・${b}：${near(a, b).toFixed(2)}`);
  const all = Array.from({ length: 200 }, (_, i) => i * 150); const r = W.row(W.find('猫'), all); assert.equal(r.length, all.length); assert.ok(r.every((v) => v >= -1.001 && v <= 1.001)); assert.ok(Math.abs(W.row(all[3], [all[3]])[0] - 1) < 1e-5, 'その語どうしは 1');
});
/** 人物1人・1話だけの小さな作品（personality … 性格の欄の文） */
const work = (id, personality, body) => NS.Store.normalize({ id, title: '試し', chapters: [{ id: 'c1', title: '', body }], entries: [{ id: 'kana', type: 'character', name: 'カナ', aliases: [], fields: { personality }, custom: [], relations: [] }], timeline: [], rules: {}, maps: [] });
test('一覧：同じ言葉がなくても、意味の近い文が「見てほしい」に並ぶ。位置と言葉は、本文のまま', async () => {
  const p = work('w1', '天気に詳しい', '　カナは|雲《くも》を見て、午後は雨だと言った。\n　窓の外を、鳥が飛んでいく。\n　市場の屋台で、カナは銅貨を数えた。'); const before = JSON.stringify(p); const R = await X.sweep(p, {}); assert.equal(JSON.stringify(p), before, '調べるだけでは、書き換えない'); assert.equal(R.near, true);
  const q = R.rows.find((x) => x.it.text === '天気に詳しい'); assert.equal(q.state, 'look'); assert.equal(q.looks.length, 1, JSON.stringify(q.looks)); const [x] = q.looks; const body = p.chapters[0].body;
  assert.equal(x.mine, '天気'); assert.equal(x.word, '雨'); assert.equal(body.slice(x.w[0], x.w[1]), '雨', 'ルビがあっても、本文の位置'); assert.equal(body.slice(x.s, x.e), x.raw); assert.match(x.raw, /午後は雨だ/); assert.ok(x.near >= X.LOOK.near);
  assert.ok(!R.rows.flatMap((r) => r.looks).some((y) => /鳥が飛んで/.test(y.raw)), 'かかわりのない文は、並べない'); assert.ok(X.fresh(p, R, {}));
});
test('「確かめた」は、近い言葉で並んだ文も覚える。新しく近い文が増えたら、また見てもらう', async () => {
  const p = work('w2', '天気に詳しい', '　カナは雲を見て、午後は雨だと言った。'); const one = async () => (await X.sweep(p, {})).rows.find((x) => x.it.text === '天気に詳しい');
  let q = await one(); assert.equal(q.looks.length, 1); X.confirm(p, q, true); q = await one(); assert.equal(q.state, 'same'); assert.equal(q.looks.length, 0);
  p.chapters[0].body += '\n　カナは、台風の進む道を言い当てた。'; q = await one(); assert.equal(q.state, 'look'); assert.deepEqual(q.looks.map((x) => x.raw), ['カナは、台風の進む道を言い当てた。']); assert.ok(q.again);
});
test('はっきりした知らせ（波線）には、言葉の近さを使わない', () => {
  const src = fs.readFileSync(path.join(root, 'js/crosscheck.js'), 'utf8') + fs.readFileSync(path.join(root, 'js/consistency.js'), 'utf8') + fs.readFileSync(path.join(root, 'js/views/editor.js'), 'utf8'); assert.ok(!/WordNear/.test(src)); assert.equal(M.measure('held5').alarm, 0);
});
test('データは、はじめて使うときに、この夢筆の置き場所から1つだけ読み込む。使用条件を書いてある', () => {
  const src = fs.readFileSync(path.join(root, 'js/wordnear.js'), 'utf8'); assert.equal((src.match(/fetch\(/g) || []).length, 1); assert.match(src, /fetch\(new URL\(DATA, location\.href\)/); assert.ok(!/https?:\/\//.test(src), 'よその置き場所を持たない');
  const sw = fs.readFileSync(path.join(root, 'sw.js'), 'utf8'); const later = JSON.parse(/const LATER = (\{[^;]*\});/.exec(sw)[1]); assert.ok(later[W.DATA], 'あとで取りに行くものの一覧にある'); assert.ok(!JSON.parse(/const FILES = (\{[^;]*\});/.exec(sw)[1])[W.DATA], 'はじめの読み込みには入れない');
  const t = fs.readFileSync(path.join(root, 'js/vendor/THIRD_PARTY_LICENSES.txt'), 'utf8'); for (const w of ['chiVe 1.3', 'SudachiDict', 'UniDic Consortium', 'mecab-ipadic']) assert.ok(t.includes(w), w); assert.match(t, /mecab-ipadic[^\n]*data\/words\.bin/); const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8'); assert.ok(!html.includes('words.bin') && !html.includes('wordnear'), 'アプリを開くだけでは、読み込まない');
});
