// 「質問する」の確かめ：答えの文（js/askdata.js）・聞き方の見本（js/askwords.js）・探す部品（js/ask.js）
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { measure } = require('./ask/measure.js');
require('../js/places.js');

const root = path.join(__dirname, '..');
const { LIST, GROUPS, SAY, KIN } = Tsuzuri.AskData;
const Ask = Tsuzuri.Ask;
const byId = (id) => LIST.find((e) => e.id === id);

// アプリのソース（答えの文そのものと、外から持ってきた部品は除く）。答えに書いたボタンの名前が、本当にあるかを確かめるのに使う
let src = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
(function walk(d) {
  for (const f of fs.readdirSync(d, { withFileTypes: true })) {
    const p = path.join(d, f.name);
    if (f.isDirectory()) { if (f.name !== 'vendor') walk(p); } else if (f.name.endsWith('.js') && !['askdata.js', 'askwords.js', 'ask.js', 'version.js'].includes(f.name)) src += '\n' + fs.readFileSync(p, 'utf8');
  }
})(path.join(root, 'js'));

test('質問する：答えの名前・組・開く所・つながり・レッスンが、どれも本当にある', () => {
  const ids = LIST.map((e) => e.id);
  assert.equal(new Set(ids).size, ids.length, '同じ名前の答えがある');
  assert.equal(new Set(LIST.map((e) => e.q)).size, ids.length, '同じ題の答えがある');
  assert.ok(LIST.length >= 190, `答えの数 ${LIST.length}`);
  const lessons = (fs.readFileSync(path.join(root, 'js/tour.js'), 'utf8').match(/const (?:TOURS_)?ORDER = \[[^\]]+\]/g) || []).flatMap((x) => [...x.matchAll(/'([^']+)'/g)].map((m) => m[1])).concat('first');
  assert.ok(lessons.length >= 11, 'レッスンの名前を読めた');
  for (const g of GROUPS) assert.ok(LIST.some((e) => e.group === g.id) && g.name && g.what && src.includes(`    ${g.icon}: '`), `組 ${g.id}`);
  for (const e of LIST) {
    assert.ok(e.at === null || e.at === 'feedback' || Tsuzuri.Places.LIST[e.at], `${e.id}：開く所「${e.at}」が無い`);
    assert.ok(e.has === null || ['yes', 'no', 'alt'].includes(e.has), `${e.id}：has`);
    assert.ok(!e.lesson || lessons.includes(e.lesson), `${e.id}：レッスン「${e.lesson}」が無い`);
    (e.more || []).forEach((x) => assert.ok(x !== e.id && ids.includes(x), `${e.id}：いっしょに見る答え「${x}」`));
    assert.ok((e.more || []).length <= 4, `${e.id}：いっしょに見る答えが多すぎる`);
  }
});

test('質問する：答えに書いたボタンは、アプリに本当にあり、同じ絵が付いている', () => {
  const bad = [];
  for (const e of LIST) for (const m of e.a.matchAll(/\{\{(?:([a-z0-9]+):)?([^{}]+)\}\}/g)) {
    const [, ic, label] = m;
    // 「AIに聞く」は「質問する」の画面（js/views/ask.js）と辞書にある
    let near = !ic; let at = -1; let any = false;
    while ((at = src.indexOf(label, at + 1)) >= 0) { any = true; if (ic && src.slice(Math.max(0, at - 260), at + label.length + 260).includes(`'${ic}'`)) { near = true; break; } }
    if (!any) bad.push(`${e.id}：ボタン「${label}」が無い`); else if (!near) bad.push(`${e.id}：「${label}」のそばに絵 ${ic} が無い`);
  }
  assert.deepEqual(bad, []);
});

test('質問する：答えの文は短い（1文100字まで・読点3つまで）。題は質問の形', () => {
  const bad = [];
  for (const e of LIST) {
    if (!/[？?）]$/.test(e.q) || e.q.length > 40) bad.push(`${e.id}：題「${e.q}」`);
    for (const line of e.a.split('\n')) {
      const plain = line.replace(/\{\{(?:[a-z0-9]+:)?([^{}]+)\}\}/g, '「$1」').replace(/\{nav\}/g, 'いちばん下の列').replace(/\{help\}/g, '「設定」の中の「使い方」');
      for (const s of plain.split(/(?<=。)/)) {
        const t = s.replace(/^(?:\d\. |・)/, '');
        if ([...t].length > 100) bad.push(`${e.id}：長い ${t}`);
        if ((t.replace(/「[^」]*」/g, '').match(/、/g) || []).length > 3) bad.push(`${e.id}：読点が多い ${t}`);
      }
    }
  }
  assert.deepEqual(bad, []);
});

test('質問する：聞き方の見本が、どの答えにもある。よその名前の見本はない', () => {
  for (const e of LIST) assert.ok((SAY[e.id] || []).length >= 8, `${e.id}：見本が ${(SAY[e.id] || []).length}`);
  for (const id of Object.keys(SAY)) assert.ok(id === '-' || byId(id), `見本「${id}」の答えが無い`);
  assert.ok(SAY['-'].length >= 100, '関係のない話の見本');
  assert.ok(Object.values(SAY).flat().every((x) => x.trim()), '空の見本がある');
  assert.ok(Object.values(KIN).every((l) => l.length >= 1 && l.every(Boolean)), '仲間の言葉');
});

test('質問する：答えの題や、書いてある見本で聞くと、その答えが出る', () => {
  const bad = [];
  for (const e of LIST) { const r = Ask.search(e.q); if (!r.list.length || r.list[0].entry.id !== e.id || r.level < 1) bad.push(`${e.q} → ${r.list.map((x) => x.entry.id)}（${r.level}）`); }
  assert.deepEqual(bad, []);
});

test('質問する：試験問題（1436問）に、正しく答える', () => {
  for (const name of ['dev', 'held', 'held2', 'held3', 'held4', 'skill', 'maintenance', 'notes', 'realmap', 'nations', 'zoom', 'lines', 'rights', 'terms', 'check', 'dateproof', 'penname', 'kuten', 'planet']) {
    const r = measure(name);
    assert.ok(r.first / r.total >= 0.99, `${name}：いちばん上 ${r.first}/${r.total}　${r.miss.slice(0, 5).map((m) => m[1])}`);
    assert.equal(r.wrong[2], 0, `${name}：はっきり、違う答えを出した`);
    assert.ok(r.offAt[2] <= 1, `${name}：関係のない質問に、はっきり答えた ${r.offAt[2]}`);
  }
});

test('質問する：見たことのない聞き方でも、だいたい答える（見本から抜いて測る）', () => {
  const sum = ['held2', 'held3'].map((n) => measure(n, true)).reduce((a, r) => ({ total: a.total + r.total, first: a.first + r.first, three: a.three + r.three, firm: a.firm + r.right[2], bad: a.bad + r.wrong[2], off: a.off + r.offAt[2] }), { total: 0, first: 0, three: 0, firm: 0, bad: 0, off: 0 });
  assert.ok(sum.first / sum.total >= 0.8, `いちばん上 ${sum.first}/${sum.total}`);
  assert.ok(sum.three / sum.total >= 0.93, `3つの中 ${sum.three}/${sum.total}`);
  assert.ok(sum.bad / (sum.firm + sum.bad) <= 0.05, `はっきり答えたのに違う ${sum.bad}/${sum.firm + sum.bad}`);
  assert.ok(sum.off <= 6, `関係のない40問に、はっきり答えた ${sum.off}`);
});

test('質問する：短い言葉・打ちまちがい・話し言葉・何もない言葉', () => {
  const first = (q) => { const r = Ask.search(q); return r.list[0] ? r.list[0].entry.id : ''; };
  assert.equal(first('ルビ'), 'ruby');
  assert.equal(first('地図'), 'map-new');
  assert.equal(first('縦書き'), 'vertical');
  assert.equal(first('プレビュゥ'), 'preview');
  assert.equal(first('インスト一ル'), 'install');
  for (const q of ['', '   ', '？', '。。。', '😀', 'あ', 'ラーメン', '天気', '犬']) assert.equal(Ask.search(q).list.length, 0, `「${q}」には何も出さない`);
  for (const q of ['消す', '章', '話']) { const r = Ask.search(q); assert.ok(r.list.length >= 3 && r.level === 0, `「${q}」は、近いものを並べる`); }
  // 変わった字でも止まらない・時間がかからない
  for (const q of ['(.*)+$', '<img src=x>', '\\', '|《》', 'ル'.repeat(200), 'ルビの付け方を教えてください'.repeat(14), '\u0000\uFFFF', '𠮷野家の本']) {
    const t = Date.now(); const r = Ask.search(q);
    assert.ok(Array.isArray(r.list) && Date.now() - t < 400, `「${q.slice(0, 12)}」${Date.now() - t}ms`);
  }
});

test('質問する：「あります」「できません」などの短い返事', () => {
  const b = (id, q) => { const r = Ask.badge(byId(id), q); return r ? r.text : ''; };
  assert.equal(b('dict', '辞書はある？'), 'あります');
  assert.equal(b('vertical', '縦書きで書ける？'), 'できます');
  assert.equal(b('collab', '友達と共同編集できる？'), 'できません');
  assert.equal(b('ads', '広告はある？'), 'ありません');
  assert.equal(b('ruby', 'ルビの付け方は？'), '');
  assert.equal(b('first', '何から始めればいい？'), '');
  assert.equal(b('lost', '作品がない'), '', '「ない」と困っている人に「ありません」と返さない');
  // 「ない」「別のやり方」の答えは、どう聞かれても、そう書く
  for (const e of LIST.filter((x) => x.has === 'no')) assert.match(b(e.id, 'ふつうの質問'), /ありません|できません/, e.id);
});

test('質問する：少しずつ用意しても、いっぺんに用意しても、同じ答え', async () => {
  const qs = ['ルビの付け方', '年表に月日を出したくない', 'スマホで使える？', '明日の天気'];
  const get = () => qs.map((q) => { const r = Ask.search(q); return [r.level, r.sure && r.sure.toFixed(6), r.list.map((x) => x.entry.id)]; });
  Ask.reset(); const a = get();
  Ask.reset(); await Ask.prepare(); const b = get();
  Ask.reset(); const p = Ask.prepare(); const c = get(); await p; const d = get(); // 用意の途中で聞かれた
  assert.deepEqual(b, a); assert.deepEqual(c, a); assert.deepEqual(d, a);
});
