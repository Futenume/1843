'use strict';
// 設定と本文の照合（食い違いのチェック）の単体テスト。比べる部品 js/crosscheck.js・全話の一覧 js/cross.js・AI に渡す文と、答えの入れ方。画面は tests/e2e-cross.js
const test = require('node:test'); const assert = require('node:assert/strict'); const fs = require('node:fs'); const path = require('node:path');
const ls = new Map();
globalThis.window = globalThis;
globalThis.localStorage = { getItem: (k) => (ls.has(k) ? ls.get(k) : null), setItem: (k, v) => { ls.set(k, String(v)); }, removeItem: (k) => { ls.delete(k); }, key: (i) => [...ls.keys()][i] ?? null, get length() { return ls.size; } };
const M = require('./crosscheck/measure.js'); const NS = globalThis.Tsuzuri;
let seq = 0; NS.UI = { uid: (k) => `${k || 'id'}_${++seq}`, lsGet: (k, d) => d, lsSet() {} };
['crossfind', 'cross', 'store'].forEach((f) => require(`../js/${f}.js`));
const X = NS.Cross; const root = path.join(__dirname, '..');

const person = (id, name, fields, more) => Object.assign({ id, type: 'character', name, aliases: [name.split('・')[0]], fields: fields || {}, custom: [], relations: [] }, more);
const RIO = { hair: '栗色の短髪', eyes: '緑', age: '16', personality: '人見知り', background: '北の村ノルデの生まれ。' };
/** 小さな作品（人物2人・場所1つ・年表1件） */
const work = (bodies, more) => NS.Store.normalize(Object.assign({ id: 'w' + ++seq, title: '試し', chapters: bodies.map((b, i) => ({ id: 'c' + (i + 1), title: '', body: b })),
  entries: [person('rio', 'リオ・アルベイン', Object.assign({}, RIO)), person('sel', 'セレナ・ヴァルト', { hair: '銀', gender: '女' }), { id: 'cap', type: 'place', name: '王都ルーネ', aliases: ['王都'], fields: { desc: '北の海に面した港町。' }, custom: [], relations: [] }],
  timeline: [{ id: 't1', when: '新暦412年', title: 'リオが騎士団に入る', desc: '' }], rules: {}, maps: [] }, more));
const sweep = (p, enabled) => X.sweep(p, { enabled: enabled || {} }); const row = (R, label, owner) => R.rows.find((q) => q.it.label === label && (!owner || q.it.owner === owner)); const say = (R) => R.rows.map((q) => `${q.state} ${q.it.name}/${q.it.label}:${q.it.text}`).join('\n');
const TALK = '　村の祭りで、リオは初めて会う人たちに次々と話しかけた。\n　リオは北の村ノルデの雪を思い出していた。\n　無関係な文が、ここにある。空は高い。';

test('試験の文：見つける数は減らず、合っている文には知らせない（tests/crosscheck/）', () => {
  // どの組も、作ったあとの直しに使っている。はじめて見た文での数は、docs/requests.md と README に書いた
  [['dev', 275, 263], ['held', 215, 181], ['held2', 192, 170], ['more', 111, 85], ['more2', 119, 102], ['held3', 232, 211], ['held4', 60, 48], ['held5', 131, 86], ['more3', 63, 48], ['held6', 41, 31], ['held7', 64, 51]].forEach(([set, found, firm]) => { const r = M.measure(set); assert.ok(r.found >= found && r.firm >= firm, `${set}：${r.found}（はっきり ${r.firm}）\n${r.miss.join('\n').slice(0, 600)}`); assert.equal(r.alarm, 0, r.alarms.join('\n')); assert.equal(r.soft, 0, r.softs.join('\n')); });
});
test('世界の決まり：あてはまる人・時・場所・場合の外の文には、知らせない（tests/crosscheck/rules.txt）', () => {
  const r = require('./crosscheck/rules.js').measureRules(); assert.ok(r.ok >= 322 && r.bad >= 85, `${r.ok}・${r.bad}`); assert.deepEqual(r.wrong, [], '「平民は魔法を使えない」を、貴族にあてはめない'); assert.ok(r.miss.length <= 7, r.miss.join('\n')); assert.deepEqual(r.twice, [], '1つの決まりから、同じ所に2つ出さない');
});
test('だれの話か：設定に登録していない人（名前・役目・家族）のことを、近くにいる登録した人の食い違いにしない（tests/crosscheck/swap.js）', () => {
  // 食い違う文の人を、カイル・看護婦・老人などに置きかえて、もとの人をすぐ近くに出しておく（ぜんぶで約9,800文。ここでは3つに1つ）
  const r = require('./crosscheck/swap.js').swap({ step: 3 }); assert.ok(r.n >= 3000, String(r.n)); assert.ok(r.wrong.length <= 1, r.wrong.slice(0, 12).join('\n'));
  const p = M.worlds.BB; const K = NS.CrossCheck.compile(p); const hits = (t) => NS.Consistency.check(t, { entries: p.entries, rules: p.rules, chapterNo: 1, narrator: 'auto', cross: { K } }).issues.map((i) => i.text);
  ['黒い髪の給仕が、ヴィオレットに皿を渡した。', 'ヴィオレットを見た料理人の黒い瞳が、大きく開いた。', 'ヴィオレットは、黒い髪の商人に会った。', '商人の娘は、ヴィオレットより背が高く、黒い髪をしていた。'].forEach((t) => assert.deepEqual(hits(t), [], t)); assert.ok(hits('ヴィオレットの黒い髪が、風に揺れた。').length, '本人のことなら、知らせる');
});
test('だれの話か：登録していない人がすぐ近くにいても、本人の食い違いは見のがさない（tests/crosscheck/swap.js の keep）', () => {
  const r = require('./crosscheck/swap.js').keep({ step: 3 }); assert.ok(r.n >= 2500, String(r.n)); assert.ok(r.found / r.n >= 0.985, `${r.found}/${r.n}\n${r.missed.slice(0, 12).join('\n')}`);
});
test('続きものの文：登録していない人の様子が続いても取りちがえず、本人の食い違いは見つける（tests/crosscheck/passages.txt）', () => {
  const rows = fs.readFileSync(path.join(__dirname, 'crosscheck', 'passages.txt'), 'utf8').split('\n').filter((l) => l && l[0] !== '#').map((l) => l.split('｜')); const wrong = []; const missed = []; let ok = 0; let bad = 0;
  rows.forEach(([w, kind, text, marks]) => {
    const r = M.check(w.replace(/\d+$/, ''), Number(/\d+$/.exec(w)[0]), text).filter((i) => i.crossed);
    if (kind === 'ok') { ok++; if (r.length) wrong.push(`${w}｜${text}　→　${r.map((i) => i.text).join(' / ')}`); return; }
    bad++; if (!r.some((i) => marks.split('・').some((x) => { const p = text.indexOf(x); return p >= 0 && i.start < p + x.length && i.end > p; }))) missed.push(`${w}｜${text}`);
  });
  assert.ok(ok >= 60 && bad >= 18, `${ok} ${bad}`); assert.deepEqual(wrong, []); assert.deepEqual(missed, []);
});
test('言い方の組：同じ意味の言い方（「酒は一滴も飲めない」と「下戸だ」）を食い違いと言わず、逆の意味は知らせる（tests/crosscheck/pairs.js）', () => {
  const r = require('./crosscheck/pairs.js').pairs(); assert.ok(r.same >= 777, String(r.same)); assert.deepEqual(r.wrong, []); assert.ok(r.found / r.other >= 0.85, `${r.found}/${r.other}`);
});
test('人らしい言葉の見分け：登録していない名前と役目は人、ふつうの言葉は人ではない（js/crossfolk.js）', () => {
  const F = NS.CrossFolk; const who = (t) => NS.JaRead.chunk(t, 0, [], { nouns: true }).filter((c) => F.other(c)).map((c) => c.c);
  for (const w of ['カイル', 'アンナ', '健太', '莉子', '佐藤', '田中', '山本先生', 'お七', '王明', 'さくら', '看護婦', '店長', '将校', '取り上げ婆', '木こり', '新入り', '坊っちゃん', '運転手', '老人', '少年', '隊長', '魔女', 'エルフ']) assert.ok(who(`${w}が来た。`).length, w);
  for (const w of ['朝', '雨', '部屋', '自由', '勇気', '一緒', '様子', '帽子', '大丈夫', '声', '春', '希望', '未来', '光', '旅', '音楽', '電車', 'パン', 'コーヒー', 'テーブル', 'ドア', '桜', '海', '心', '時間', '馬鹿', '隣', '一行', '月', '空']) assert.deepEqual(who(`${w}が来た。`), [], w);
});
test('どの設定も、かならずどれか1つの様子に入る（黙って落とさない）', async () => {
  for (const w of Object.keys(M.worlds)) {
    const p = NS.Store.normalize(Object.assign(JSON.parse(JSON.stringify(M.worlds[w])), { id: 'x' + w, chapters: [{ id: 'c1', title: '', body: '　空は青かった。' }] })); const before = JSON.stringify(p); const R = await sweep(p);
    assert.equal(JSON.stringify(p), before, `${w}：調べるだけでは、作品を書き換えない`); const ids = new Set(R.rows.map((q) => q.it.id)); X.book().K.items.forEach((it) => assert.ok(ids.has(it.id), `${w}：${it.name}/${it.label}:${it.text}`)); p.entries.forEach((e) => assert.ok(ids.has('name:' + e.id), e.name));
    assert.equal(R.rows.length, ids.size, '同じ設定が2つ出ない'); assert.equal(Object.values(R.counts).reduce((a, b) => a + b, 0), R.rows.length); R.rows.forEach((q) => assert.ok(X.STATES.includes(q.state), q.state));
  }
});
test('様子の分け方：食い違い・合っている・見てほしい・まだ出てこない', async () => {
  const p = work(['　リオは青い瞳で空を見上げた。\n　リオの栗色の髪が風に揺れる。\n　リオは北の村ノルデの雪を思い出していた。', '　空は高い。']); const R = await sweep(p);
  assert.equal(row(R, '瞳', 'rio').state, 'bad', say(R)); assert.match(row(R, '瞳', 'rio').bad[0].say, /緑/); assert.equal(row(R, '髪', 'rio').state, 'same'); assert.equal(row(R, '経歴', 'rio').state, 'look'); assert.equal(row(R, '年齢', 'rio').state, 'none');
  R.rows.forEach((q) => q.bad.concat(q.maybe, q.same, q.looks).forEach((x) => { const body = p.chapters.find((c) => c.id === x.c).body; assert.equal(body.slice(x.s, x.e), x.raw, '本文の、その場所の言葉'); }));
  assert.equal((await sweep(work(['']))).counts.bad, 0); assert.ok(X.fresh(p, R, {})); p.chapters[1].body += '\n　雨だ。'; assert.ok(!X.fresh(p, R, {}), '本文を直したら、調べ直しがいる');
});
test('年表：亡くなったあと・生まれる前・亡くなった年齢とわけ', async () => {
  const TL = [['新暦390年', 'セレナが生まれる'], ['新暦415年', 'セレナが病で亡くなる'], ['新暦418年', '王都が陥落する'], ['新暦421年', 'リオの母が亡くなる']].map(([when, title], i) => ({ id: 't' + i, when, title, desc: '' }));
  const hits = async (body, more) => (await sweep(work([body], Object.assign({ timeline: TL }, more)))).rows.flatMap((q) => q.bad.concat(q.maybe)).filter((x) => /deadat|bornat|died/.test(x.key)); const one = async (body, more) => { const l = await hits(body, more); assert.equal(l.length, 1, `${body}：${l.map((x) => x.say).join('／')}`); return l[0].say; };
  assert.match(await one('　新暦四百十八年の春、セレナは市場でパンを買った。'), /新暦415年 セレナが病で亡くなる」（この文は「新暦四百十八年の春」のことで、亡くなったあとになります）/);
  for (const t of ['　新暦420年。\n　セレナは窓辺で笑っていた。', '　セレナは新暦418年に王都へ戻った。', '　王都が陥落した夜、セレナは城壁の上に立っていた。', '　新暦420年の春、リオはセレナと踊った。', '　新暦380年、セレナは森で狼を追っていた。', '　セレナは四十歳になっていた。', '　セレナは三十五歳で亡くなった。', '　セレナは戦で命を落とした。']) await one(t);
  for (const t of ['　新暦414年の春、セレナは市場でパンを買った。', '　新暦418年、セレナの墓の前に、リオは立っていた。', '　新暦418年、セレナが建てた学校は、子どもたちの声でにぎわっていた。', '　新暦425年、セレナが生きていれば三十五歳になっていた。', '　新暦420年の春、リオは思い出していた。あの夜、セレナは笑っていた。', '　新暦422年、リオは砦へ向かった。', '　セレナは、戦で死んだ兄の剣を抱いていた。', '　セレナは二十五歳で亡くなった。', '「新暦420年に、セレナを見たよ」と老人は言った。']) assert.deepEqual((await hits(t)).map((x) => x.say), [], t);
  // 年表の続きで生きている人・幽霊などの設定の人は、知らせない。設定の欄に書いた年でも分かる
  assert.equal((await hits('　新暦420年、セレナは市場でパンを買った。', { timeline: TL.concat({ id: 't9', when: '新暦419年', title: 'セレナが王都に帰ってくる', desc: '' }) })).length, 0);
  const E = (fields, custom) => ({ timeline: [], entries: [person('rio', 'リオ・アルベイン', Object.assign({}, RIO)), person('sel', 'セレナ・ヴァルト', fields, { custom: custom || [] })] });
  assert.equal((await hits('　新暦420年、セレナは市場でパンを買った。', { entries: E({ race: '吸血鬼' }).entries })).length, 0); assert.match(await one('　新暦420年、セレナは市場でパンを買った。', E({ background: '新暦415年、流行り病で亡くなった。' })), /亡くなった時期が、設定（経歴）と違うようです/);
  assert.match(await one('　新暦420年、セレナは市場でパンを買った。', E({}, [{ k: '没年', v: '新暦415年' }])), /没年/); assert.equal((await hits('　新暦420年、セレナは市場でパンを買った。', E({ background: '新暦415年、母が流行り病で亡くなった。' }))).length, 0);
});
test('途中でやめる・オフの項目・「無視」の印', async () => {
  const p = work(['　リオは青い瞳で空を見上げた。', '　リオは青い瞳を閉じた。']); assert.equal(await X.sweep(p, { live: () => false }), null, 'やめたら、何も返さない');
  let R = await sweep(p, { appearance: false }); assert.equal(R.counts.bad, 0); assert.ok(R.off.includes('appearance'), 'オフにしている項目は、画面に書く'); R = await sweep(p); let q = row(R, '瞳', 'rio'); assert.equal(q.bad.length, 2);
  p.chapters[0].ignored.push(q.bad[0].key); assert.ok(!X.fresh(p, R, {}), '印を付けたら、一覧も作り直す'); q = row(await sweep(p), '瞳', 'rio'); assert.equal(q.bad.length, 1); assert.equal(q.hid.length, 1); p.chapters[1].ignored.push(`appearance|${q.bad[0].raw}`); q = row(await sweep(p), '瞳', 'rio'); assert.equal(q.hid.length, 2, '前の形の「無視」も、数に出る'); assert.notEqual(q.state, 'bad');
});
test('「確かめた」：同じ所はもう出さず、新しく出てきた所だけを、もう一度見てもらう', async () => {
  const p = work([TALK]); let q = row(await sweep(p), '経歴', 'rio'); assert.equal(q.state, 'look'); X.confirm(p, q, true); q = row(await sweep(p), '経歴', 'rio'); assert.equal(q.state, 'same'); assert.ok(q.ok && !q.looks.length);
  p.chapters[0].body += '\n　リオは故郷の北の村に、手紙を書いた。'; q = row(await sweep(p), '経歴', 'rio'); assert.equal(q.state, 'look'); assert.ok(q.again); assert.deepEqual(q.looks.map((x) => x.raw), ['リオは故郷の北の村に、手紙を書いた。']); X.confirm(p, q, true); assert.equal(row(await sweep(p), '経歴', 'rio').state, 'same'); assert.equal(p.crossOk.length, 1, '印は、設定1つに1つ');
  p.entries[0].fields.background = '南の村ノルデの生まれ。'; assert.equal(row(await sweep(p), '経歴', 'rio').state, 'look', '設定を直したら、また見てもらう'); X.confirm(p, Object.assign(row(await sweep(p), '経歴', 'rio')), true); const again = JSON.parse(JSON.stringify(p)); NS.Store.normalize(again); assert.deepEqual(again.crossOk, p.crossOk, '保存しても、残る');
  X.confirm(p, row(await sweep(p), '経歴', 'rio'), false); assert.equal(row(await sweep(p), '経歴', 'rio').state, 'look', '取り消せる');
});
test('ほかの所で合っていた設定でも、決められない所が残っていれば、「見てほしい」にも並べる', async () => {
  const p = work(['「甘いものは苦手だ」とリオは言った。\n　リオは、甘いものだけは断れないと言って笑った。']); p.entries[0].fields.personality = '甘いものが苦手'; const get = async () => { const R = await sweep(p); return [row(R, '性格', 'rio'), R]; };
  let [q, R] = await get(); assert.equal(q.state, 'same', say(R)); assert.ok(q.also); assert.deepEqual(q.looks.map((x) => x.raw), ['リオは、甘いものだけは断れないと言って笑った。']); assert.equal(R.also, R.rows.filter((x) => x.also).length); assert.ok(R.rows.every((x) => x.state === 'look' ? !x.also : x.also ? x.looks.length : !x.looks.length)); assert.ok(X.askable(R.rows).includes(q));
  X.confirm(p, q, true); [q, R] = await get(); assert.ok(q.state === 'same' && q.ok && !q.also && !q.looks.length); p.chapters[0].body += '\n　リオは、甘いものの話になると目をそらす。'; [q] = await get(); assert.ok(q.also && q.again && q.looks.length === 1, '新しく出てきた所だけを、また並べる');
});
test('AI に渡すのは、決められなかった設定と、関係のありそうな文と、その前後だけ', async () => {
  const p = work([TALK, '　パン屋の朝は早い。\n　窓の外では、雨が降っている。']); const R = await sweep(p); const list = X.askable(R.rows); assert.deepEqual(list.map((q) => q.state).filter((s) => s !== 'look'), []); const ask = X.askFor(p, list);
  assert.match(ask.text, /S\d+ リオ・アルベイン（人物。別の呼び方：リオ）／性格：人見知り　→ 見る文：P\d+/); assert.match(ask.text, /P\d+［第1話］.*【村の祭りで、リオは初めて会う人たちに次々と話しかけた。】/); ['空は高い', 'パン屋', '雨が降って', '栗色', '試し'].forEach((w) => assert.ok(!ask.text.includes(w), `送らない：${w}\n${ask.text}`));
  // 多いときは、上限まで
  const big = work(Array.from({ length: 30 }, (_, i) => `　リオは北の村ノルデの雪を思い出していた。その${i}度目の冬だった。${'長い長い道が、どこまでも続いている'.repeat(12)}。\n`.repeat(20))); for (let i = 0; i < 70; i++) big.entries[0].custom.push({ k: `メモ${i}`, v: `北の村ノルデの、${i}番目の思い出` }); NS.Store.normalize(big);
  const B = await sweep(big); const l = X.askable(B.rows); assert.ok(l.length > X.ASK.rows, String(l.length)); const a = X.askFor(big, l); assert.ok(a.rows.length <= X.ASK.rows && a.chars <= X.ASK.chars + 2500, `${a.rows.length}件・${a.chars}字`); l.forEach((q) => assert.ok(q.looks.length <= X.LOOK.most)); a.text.split('\n').filter((s) => /^P/.test(s)).forEach((s) => assert.ok(s.length < 420, String(s.length)));
});
test('AI の答えの入れ方：わけと場所のあるものだけを使う。文か設定を直したら、使わない', async () => {
  const p = work([TALK]); let R = await sweep(p); const ask = X.askFor(p, X.askable(R.rows)); const no = (label) => ask.rows.findIndex((q) => q.it.label === label) + 1; const pl = (label) => 'P' + (ask.places.findIndex((x) => x.raw === row(R, label, 'rio').looks[0].raw) + 1); const s = no('性格'); const b = no('経歴'); assert.ok(s && b, ask.text);
  const items = [{ setting: `S${s}`, verdict: 'contradicts', place: pl('性格'), reason: '人見知りのはずが、\n次々と話しかけています' }, { setting: `S${b}`, verdict: 'matches', place: pl('経歴'), reason: '村の名が合っています' }]; assert.deepEqual(X.askTake(p, ask, items), { x: 1, o: 1, q: ask.rows.length - 2 });
  R = await sweep(p); let q = row(R, '性格', 'rio'); assert.equal(q.state, 'maybe', 'AI の「食い違い」は「食い違いかも」に入れる'); assert.equal(q.maybe[0].say, 'AI の見立て：人見知りのはずが、 次々と話しかけています'); assert.equal(row(R, '経歴', 'rio').state, 'same'); assert.deepEqual(X.askable(R.rows), [], '同じものを、もう一度送らせない');
  p.chapters[0].ignored.push(q.maybe[0].key); q = row(await sweep(p), '性格', 'rio'); assert.notEqual(q.state, 'maybe'); assert.equal(q.hid.length, 1); p.chapters[0].ignored = [];
  p.chapters[0].body = p.chapters[0].body.replace('次々と話しかけた', '話しかけられなかった'); assert.notEqual(row(await sweep(p), '性格', 'rio').state, 'maybe', 'もとの文が無くなったら、使わない'); p.entries[0].fields.background += '六歳で村を出た。'; assert.equal(row(await sweep(p), '経歴', 'rio').state, 'same', '文を書き足しただけなら、前の文の見立ては残る'); p.entries[0].fields.background = '南の村ノルデの生まれ。'; assert.equal(row(await sweep(p), '経歴', 'rio').state, 'look', 'その設定の文を直したら、使わない');
  // おかしな答え
  [null, undefined, 'x', {}, [null], [{ setting: 'S999', verdict: 'contradicts', place: 'P1', reason: 'あ' }], [{ setting: 'S1', verdict: 'contradicts', place: 'P999', reason: 'あ' }], [{ setting: 'S1', verdict: 'contradicts', place: 'P1', reason: '  ' }], [{ setting: 'S1', verdict: 'へん', place: 'P1', reason: 'あ' }], [{ setting: { a: 1 }, verdict: ['matches'], place: 3, reason: [] }]].forEach((x) => { const t = work([TALK]); t.id = p.id; const n = X.askTake(t, ask, x); assert.deepEqual(n, { x: 0, o: 0, q: ask.rows.length }, JSON.stringify(x)); NS.Store.normalize(t); });
});
test('こわれた印や、変わった設定でも、止まらない', async () => {
  const p = work(['　リオは青い瞳で空を見上げた。'], { crossOk: [1, null, 'x', 'rio|abc 1.2.3', { a: 1 }], crossAi: [null, 5, { k: 'a', v: 'へん' }, { k: 5, v: 'x', c: 'c1', t: 'あ', w: '', h: '' }, { k: 'rio|zzz', v: 'x', c: 'なし', t: '空', w: 'わけ', h: '1' }] }); const R = await sweep(p); assert.equal(row(R, '瞳', 'rio').state, 'bad'); (p.crossAi || []).forEach((x) => assert.ok(['x', 'o', 'q'].includes(x.v) && typeof x.k === 'string'));
  const q = work(['　リオは走った。']); q.entries.push({ id: 'z', type: 'character', name: '', fields: { hair: '（）', age: '？？', background: '。。。\n\n、' }, custom: [{ k: '', v: '' }, { k: '（', v: '）' }], relations: [{ targetId: 'nobody', note: '兄' }, null] }, { id: 'y', type: 'へん', name: 'なぞ' }); q.timeline.push({ id: 't9' }, { id: 't8', when: '？', title: '（', desc: null }, null); NS.Store.normalize(q); assert.ok((await sweep(q)).rows.length > 5);
});
test('同じ字がどこまでも続く本文や設定でも、すぐ終わる', async () => {
  const long = ['あ', 'リオの', '「', '」', 'の', '、', '（', '髪', '十', '12', 'リオは青い瞳', 'ア', ' ', '…'].map((x) => x.repeat(Math.ceil(9000 / x.length))); const p = work(long); const t0 = process.hrtime.bigint(); await sweep(p); const ms = Number(process.hrtime.bigint() - t0) / 1e6; assert.ok(ms < 12000, `${Math.round(ms)}ms`);
  const q = work(['　リオは走った。']); ['あ', 'の', '、', '「', '十', '髪が'].forEach((x, i) => q.entries.push(person('l' + i, `長い${i}`, { background: x.repeat(3000), personality: x.repeat(1500) }))); NS.Store.normalize(q); const t1 = process.hrtime.bigint(); await sweep(q); const m2 = Number(process.hrtime.bigint() - t1) / 1e6; assert.ok(m2 < 12000, `${Math.round(m2)}ms`);
});
test('部品の一覧：読み込む順に、ファイルがそろっている。画面の外でも使える作り', () => {
  X.ENGINE.forEach((f) => assert.ok(fs.existsSync(path.join(root, f)), f)); const sw = fs.readFileSync(path.join(root, 'sw.js'), 'utf8'); X.ENGINE.concat('js/cross.js', 'js/views/cross.js').forEach((f) => assert.ok(sw.includes(f), `オフラインでも使える：${f}`));
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8'); X.ENGINE.forEach((f) => assert.ok(!html.includes(f), `はじめからは読み込まない：${f}`)); assert.ok(!/fetch\(|XMLHttpRequest|sendBeacon/.test(X.ENGINE.filter((f) => f !== 'js/wordnear.js').concat('js/cross.js').map((f) => fs.readFileSync(path.join(root, f), 'utf8')).join('')), '調べる部品は、通信しない（js/wordnear.js は、同じ置き場所の data/words.bin を読むだけ。tests/wordnear.test.js）');
});
