'use strict';
// 創作ノート（js/notes.js）のデータと、添削とのつながりの単体テスト。読み取りの当たり具合は tests/gather.test.js、画面は tests/e2e-notes.js
const test = require('node:test'); const assert = require('node:assert/strict'); const fs = require('node:fs'); const path = require('node:path');
const ls = new Map();
globalThis.window = globalThis;
globalThis.localStorage = { getItem: (k) => (ls.has(k) ? ls.get(k) : null), setItem: (k, v) => { ls.set(k, String(v)); }, removeItem: (k) => { ls.delete(k); }, key: (i) => [...ls.keys()][i] ?? null, get length() { return ls.size; } };
const { NS } = require('./gather/lib.js');
let seq = 0; NS.UI = { uid: (k) => `${k || 'id'}_${++seq}` };
['worldrules', 'timeline', 'people', 'proofread', 'store', 'notes'].forEach((f) => require(`../js/${f}.js`));
const N = NS.Notes; const Store = NS.Store; const root = path.join(__dirname, '..');

const STORY = ['　リオは十七歳になったばかりの、栗色の髪の少年だ。瞳は深い緑色をしている。\n　薬師のマルタに弟子入りして、三年になる。\n「俺、もう一人で行けるよ」とリオは言った。\n「だめよ、リオ。山には魔獣が出るの」\n　マルタは首を横に振った。リオはマルタの弟子だった。',
  '　リオは黒の森へ入った。黒の森は、昼でも暗い。\n　この国では、魔法を使えるのは貴族だけだ。\n「マルタさん、見てて」とリオは言った。'];
const work = (bodies, free, more) => Store.normalize(Object.assign({ id: 'p' + ++seq, title: '試し', chapters: (bodies || STORY).map((b, i) => ({ id: `c${i + 1}`, title: `第${i + 1}話`, body: b })), entries: [], free: Object.assign({ on: true }, free) }, more));
const sec = (p, type) => N.sections(p).find((s) => s.type === type); const all = (p) => N.sections(p).flatMap((s) => s.found.concat(s.names)).map((g) => g.name);
const lore = (type, name, more) => Object.assign({ id: 'e' + ++seq, type, name, reading: '', aliases: [], color: '', fields: {}, custom: [], relations: [], appear: {}, notes: '' }, more);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

test('保存の形：こわれたデータでも読め、書いたものは減らない', () => {
  const p = Store.normalize({ id: 'x1', title: 'a', chapters: [] }); assert.equal(p.free, undefined, '使っていない作品には、何も足さない');
  const bad = work(null, { on: 'yes', cards: [null, 3, 'x', { title: 5, rows: [null, { k: 1, v: 2 }, { k: '髪', v: '銀' }], body: { a: 1 }, color: 'red;}', from: ['x'], group: 'character', id: '../x' }], ignore: [{ a: 1 }, null, 'カップ', 'カップ', ' '], kinds: { リオ: 'character', 駅: 'へん', __proto__: { a: 'place' } }, same: { ルナ: 'セレネ', 空: '' }, hide: ['リオ\tage\t十七歳', 'x', 5], names: 'リオ' });
  const f = bad.free; assert.equal(f.on, false, '「true」のときだけオン'); assert.equal(f.cards.length, 1); assert.match(f.cards[0].id, /^[A-Za-z0-9_-]+$/); assert.equal(f.cards[0].color, ''); assert.deepEqual(f.cards[0].rows.at(-1), { k: '髪', v: '銀' });
  assert.deepEqual(f.ignore, ['カップ']); assert.deepEqual(f.kinds, { リオ: 'character' }); assert.deepEqual(f.same, { ルナ: 'セレネ' }); assert.deepEqual(f.hide, ['リオ\tage\t十七歳']); assert.deepEqual(f.names, []);
  [null, 5, 'x', [], [1]].forEach((v) => { const q = Store.normalize({ id: 'x2', title: 'a', chapters: [], free: v }); assert.ok(!q.free || Array.isArray(q.free.cards), JSON.stringify(v)); });
  const card = { id: 'k1', group: '合言葉', title: '門番の合言葉', reading: 'あいことば', rows: [{ k: 'いつ', v: '夜だけ\n二行目' }], body: '「月は」「まだ」', from: '', color: '#aa3344', pinned: true, createdAt: 5, updatedAt: 9 };
  const once = work(null, { cards: [card] }).free; assert.deepEqual(once.cards, [card]); assert.deepEqual(Store.normalize(JSON.parse(JSON.stringify(work(null, { cards: [card] })))).free, once, '保存して開いても、同じ');
});
test('オフの間は、本文を読まず、見つけた名前も渡さない。書いたカードは使える', async () => {
  const p = work(null, { on: false, cards: [{ id: 'k1', group: 'character', title: 'リオ', body: '自分で書いた' }], names: ['リオ'] });
  assert.equal(await N.read(p), null); assert.equal(N.result(p), null); assert.deepEqual(N.names(p, STORY[0]), []); assert.equal(N.skim(p, STORY[0]), null); assert.deepEqual(N.unsure(p), []);
  assert.deepEqual(sec(p, 'character').own.map((c) => c.title), ['リオ']); assert.deepEqual(all(p), []); assert.match(N.toText(p), /自分で書いた/);
  const q = Store.normalize({ id: 'x3', title: 'a', chapters: [] }); assert.equal(N.isOn(q), false); assert.equal(N.sections(q).reduce((a, s) => a + s.count, 0), 0); assert.equal(q.free, undefined, '見るだけでは、データを作らない');
});
test('オンにすると、人物・場所・決まりが、書いてある文つきで並ぶ', async () => {
  const p = work(); const V = await N.read(p); assert.equal(V.chapters, 2); assert.ok(N.fresh(p)); const g = sec(p, 'character').found.find((x) => x.name === 'リオ'); assert.ok(g, all(p).join('、'));
  const r = N.rows(p, g); const val = (k) => (r.find((x) => x.k === k) || { vals: [] }).vals.map((v) => v.text).join('、'); assert.equal(val('age'), '十七歳'); assert.match(val('hair'), /栗色/); assert.match(val('eyes'), /緑/); assert.match(val('rel'), /マルタ/);
  r.forEach((row) => row.vals.forEach((v) => v.at.forEach((q) => { const body = p.chapters[q.no].body; assert.equal(body.slice(q.s, q.e), q.raw); assert.ok(body.includes(q.text) || q.text.includes(' '), q.text); })));
  assert.deepEqual(g.chs, [0, 1]); assert.ok(sec(p, 'place').found.some((x) => x.name === '黒の森'), all(p).join('、')); assert.match(sec(p, 'world').world.map((q) => q.text).join(), /魔法を使えるのは貴族だけだ/); assert.ok(p.free.names.includes('リオ') && p.free.names.includes('マルタ'));
  p.chapters[0].body += '\n　リオは空を見た。'; assert.ok(!N.fresh(p), '書き直したら、読み直しがいる'); assert.ok(N.result(p), '読み直すまでは、前のものを出しておく'); await N.read(p); assert.ok(N.fresh(p));
});
test('直したこと（名前ではない・種類・同じ人・これはちがう）が、次に読んだときにも効く', async () => {
  const p = work(['　セレネは笑った。セレネの手は冷たい。セレネは十九歳だ。\n「おはよう」とセレネが言った。\n　ルナは黙っていた。「行こう」とルナが言った。ルナは走った。ルナの髪は黒い。\n　二人はミストラへ向かった。ミストラは港町だ。ミストラで船に乗る。']);
  await N.read(p); assert.ok(all(p).includes('セレネ') && all(p).includes('ルナ'), all(p).join('、'));
  p.free.ignore = ['ルナ']; assert.ok(!all(p).includes('ルナ'), '読み直す前から消える'); await N.read(p); assert.ok(!all(p).includes('ルナ')); assert.ok(!N.names(p).includes('ルナ'));
  p.free.ignore = []; p.free.same = { ルナ: 'セレネ' }; await N.read(p); const g = sec(p, 'character').found.find((x) => x.forms.includes('ルナ')); assert.ok(g.forms.includes('セレネ')); p.free.same = {};
  p.free.kinds = { セレネ: 'place' }; await N.read(p); assert.ok(sec(p, 'place').found.some((x) => x.name === 'セレネ')); assert.ok(!sec(p, 'character').found.some((x) => x.name === 'セレネ')); p.free.kinds = {};
  await N.read(p); const s = sec(p, 'character').found.find((x) => x.name === 'セレネ'); const age = N.rows(p, s).find((x) => x.k === 'age').vals[0]; p.free.hide = [N.factKey('セレネ', 'age', age.val)]; assert.ok(!N.rows(p, s).some((x) => x.k === 'age')); assert.ok(!N.toText(p).includes('十九歳'));
});
test('設定資料にある名前は、別名もまとめて見つける', async () => {
  const p = work(['　朝、少年は門の前に立っていた。\n「おはよう、銀の剣士」と門番が言った。\n　アルは手を振った。アルの剣が光る。\n「ありがとう」とアルは言った。'], {}, { entries: [lore('character', 'アルフレート', { aliases: ['アル', '銀の剣士'] })] });
  await N.read(p); const g = N.sections(p)[0].found.concat(N.sections(p)[0].names).find((x) => x.forms.includes('アル')); assert.ok(g, all(p).join('、')); assert.equal(N.entryOf(p, g).name, 'アルフレート');
});
test('書き足したカードがあると、見つけたほうは出さず、まだ書いていないことだけを知らせる', async () => {
  const p = work(null, { cards: [{ id: 'k1', group: 'character', title: 'リオ', from: 'リオ', rows: [{ k: '年齢', v: '十七歳' }], body: '' }] }); await N.read(p);
  assert.ok(!sec(p, 'character').found.some((x) => x.name === 'リオ')); const c = p.free.cards[0]; const add = N.news(p, c); assert.ok(add.some((x) => /栗色/.test(x.val)), JSON.stringify(add)); assert.ok(!add.some((x) => /十七/.test(x.val)), 'もう書いてあること'); assert.equal(N.cardOf(p, N.foundOf(p, c)).id, 'k1');
  p.free.cards = []; assert.ok(sec(p, 'character').found.some((x) => x.name === 'リオ'), '消したら、見つけたほうが戻る');
});
test('途中でやめられる。読んでいる間も、ほかの仕事が動く。別の作品の結果は出さない', async () => {
  const many = Array.from({ length: 40 }, (_, i) => STORY[i % 2].repeat(12)); const p = work(many); let seen = 0; const off = N.watch(() => { if (N.progress(p) != null) seen++; }); let ticks = 0; const t = setInterval(() => ticks++, 1);
  const r = N.read(p); assert.equal(N.read(p), r, '同じものを、2度は読まない'); await wait(30); N.stop(); assert.equal(await r, null); assert.equal(N.result(p), null);
  await N.read(p); clearInterval(t); off(); assert.ok(ticks > 3 && seen > 3, `${ticks} ${seen}`); const q = work(); assert.equal(N.result(q), null); assert.ok(N.result(p)); await N.read(q); assert.equal(N.result(p), null); N.forget(); assert.equal(N.result(q), null);
});
test('テキストで保存：自分で書いたものと、見つけたものが、種類ごとに入る', async () => {
  const p = work(null, { cards: [{ id: 'k1', group: '合言葉', title: '門番の合言葉', body: '月は\nまだ' }] }); await N.read(p); const s = N.toText(p);
  ['試し　創作ノート', '【人物】', '■ リオ', '年齢：十七歳', '【世界の決まり】', '【合言葉】', '■ 門番の合言葉', '月は\nまだ'].forEach((w) => assert.ok(s.includes(w), `${w}\n${s}`)); assert.ok(!/undefined|\[object|\n{3,}/.test(s), s);
});

const repeats = (text, opt) => NS.Proofread.proofread(text, Object.assign({ rules: {} }, opt)).filter((x) => x.ruleId === 'word-repeat').map((x) => text.slice(x.start, x.end));
test('添削：見つけた名前は「同じ語の近い繰り返し」にしない。ふつうの言葉は、いままでどおり知らせる', () => {
  const t = '　ヴァレンティンは窓を開けた。ヴァレンティンの髪を風がゆらした。\n　広場には果物の屋台が並んでいた。果物の甘いにおいがする。'; assert.deepEqual(repeats(t), ['ヴァレンティン', '果物']); assert.deepEqual(repeats(t, { found: ['ヴァレンティン'] }), ['果物']); assert.deepEqual(repeats(t, { found: [] }), repeats(t));
  assert.deepEqual(repeats('　赤シャツは笑った。それから赤シャツは帰った。', { found: ['赤シャツ'] }), []); assert.deepEqual(repeats('　シャツを脱いだ。脱いだシャツを、椅子にかけた。', { found: ['赤シャツ'] }), ['シャツ'], '名前の一部と同じでも、ただのシャツは知らせる');
  assert.deepEqual(repeats('　広田先生は黙った。広田先生の煙草が消えた。', { found: ['広田'] }), []); assert.deepEqual(repeats('　広田工場は古い。広田工場の煙突が見える。', { found: ['広田'] }).length, 1, '呼び方ではない言葉が続くときは、別の言葉');
  assert.deepEqual(repeats('　｜銀河《ぎんが》ステーションに着いた。｜銀河《ぎんが》ステーションは明るい。', { found: ['銀河ステーション'] }), [], 'ルビがはさまっても、同じ名前'); assert.deepEqual(repeats('　銀河を見上げた。銀河は白い。', { found: ['銀河ステーション'] }), ['銀河']);
});
test('添削：あとから名前が分かったときも、名前への知らせだけが消える', () => {
  const t = '　ヴァレンティンは窓を開けた。ヴァレンティンの髪を風がゆらした。\n　広場には果物の屋台が並んでいた。果物の甘いにおいがする。\n　｜銀河《ぎんが》ステーションに着いた。｜銀河《ぎんが》ステーションは明るい。'; const before = NS.Proofread.proofread(t, { rules: {} }); const found = ['ヴァレンティン', '銀河ステーション'];
  const key = (l) => l.map((x) => `${x.ruleId}|${x.start}|${x.end}`); assert.deepEqual(key(NS.Proofread.dropNames(t, before, found)), key(NS.Proofread.proofread(t, { rules: {}, found }))); assert.equal(NS.Proofread.dropNames(t, before, []), before); assert.equal(NS.Proofread.dropNames(t, before, null), before);
});
test('添削に渡す名前：はっきりしたものだけ。ふつうの言葉でもある名前は、人のあだ名として何度も出てくるときだけ', async () => {
  const p = work(['　大学は丘の上にある。リオは大学へ行く。大学で本を読む。\n「おはよう」とリオが言った。リオは笑った。']); await N.read(p); assert.ok(p.free.names.includes('リオ')); assert.ok(!N.names(p, p.chapters[0].body).includes('大学'), N.names(p).join('、'));
  p.free.kinds = { 大学: 'place' }; assert.ok(N.names(p).includes('大学'), '本人が決めたものは、名前として扱う'); p.free.ignore = ['リオ']; assert.ok(!N.names(p, p.chapters[0].body).includes('リオ'));
  const q = work(['　カッサンドラが来た。カッサンドラは笑う。「やあ」とカッサンドラが言った。']); assert.deepEqual(q.free.names, []); assert.ok(N.names(q, q.chapters[0].body).includes('カッサンドラ'), 'まだ創作ノートを開いていなくても、いまの話からひろう');
});
test('読み取りの部品は、はじめには読み込まれず、オフラインでも使えるように取ってある', () => {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8'); const sw = fs.readFileSync(path.join(root, 'sw.js'), 'utf8'); assert.equal(N.ENGINE.length, 7);
  N.ENGINE.forEach((f) => { assert.ok(fs.existsSync(path.join(root, f)), f); assert.ok(!html.includes(f), `${f} は、はじめに読み込まない`); assert.ok(sw.includes(f), `${f} が sw.js に無い`); });
  ['js/notes.js', 'js/views/notes.js'].forEach((f) => { assert.ok(html.includes(`src="${f}"`), f); assert.ok(!/\(\?<[=!]/.test(fs.readFileSync(path.join(root, f), 'utf8')), `${f}：古いブラウザーで読めない書き方`); });
});
