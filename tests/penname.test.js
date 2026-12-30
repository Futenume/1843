// ペンネーム（js/penname.js）と、残した証拠をまとめて見せる一覧（js/proofbook.js）のテスト。Node.js だけで動く。
//   node --test tests/penname.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const zlib = require('node:zlib');
process.env.TZ = 'Asia/Tokyo';
const { make, sha } = require('./dateproof/recorder.js');
globalThis.window = globalThis;
require('../js/textstats.js');
require('../js/penname.js');
require('../js/dateproof.js');
require('../js/proofbook.js');
const NS = globalThis.Tsuzuri, N = NS.PenName, P = NS.DateProof, T = P._t, B = NS.ProofBook;
let seq = 0;
NS.UI = { uid: (x) => x + (++seq).toString(36) + 'z' };
require('../js/epub.js');

// ───── ブラウザの代わり：保存場所と、通信（tests/dateproof.test.js と同じ） ─────
const kv = new Map(); const copy = (v) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));
let locked = false, touched = 0;
NS.Store = {
  mode: 'idb', vault: { locked: false },
  get: async (k) => { if (locked) { const e = new Error('locked'); e.code = 'LOCKED'; throw e; } return copy(kv.get(k)); },
  set: async (k, v) => { kv.set(k, copy(v)); }, del: async (k) => { kv.delete(k); },
  care: { named: async (h) => [...kv.keys()].filter((k) => k.startsWith(h)), read: async (k) => ({ raw: copy(kv.get(k)), value: copy(kv.get(k)) }), swap: async (k, raw, v) => { kv.set(k, copy(v)); return true; } },
};
NS.App = { touch() { touched++; } };
let R = make();
console.info = () => {};
globalThis.fetch = async (url, o) => { const a = R.answer(url, (o && o.method) || 'GET', o && o.body); if (!a) throw new TypeError('Failed to fetch'); return new Response(a.body, { status: a.status }); };
let clock = 0; const realNow = Date.now;
const at = (y, m, d, h, mi) => { clock = new Date(y, m - 1, d, h || 0, mi || 0).getTime(); Date.now = () => clock; };
const fresh = async () => { kv.clear(); locked = false; touched = 0; R = make(); await N.set(''); Object.assign(T.me, { works: null, open: '', fresh: false, looked: '', full: false, timer: 1 }); at(2027, 1, 12, 10, 0); };
const work = (o) => Object.assign({ id: 'w1', title: '星の図書館', author: '', updatedAt: clock, chapters: [{ title: '第一話', body: '灯が、ひとつずつ消えていく。' }] }, o);
const fileText = async (it) => { const got = await P.pair('w1', it); return got && new TextDecoder().decode(got.text); };
test.after(() => { Date.now = realNow; });

// ───── ペンネーム ─────
test('ペンネーム：1行の名前にそろえる', () => {
  assert.equal(N.clean('  夜野\nことり\t '), '夜野 ことり');
  assert.equal(N.clean('夜野\u202eことり\u2066'), '夜野ことり', '文字の向きを変える、見えない記号は入れない');
  assert.equal(N.clean('　夜野　ことり　'), '夜野　ことり', '間の空白は、そのまま');
  for (const x of [null, undefined, 3, {}, ['夜']]) assert.equal(N.clean(x), '');
  const long = '𠮷'.repeat(150); assert.equal([...N.clean(long)].length, N.MAX); assert.ok(!/[\ud800-\udbff]$/.test(N.clean(long)), '長すぎるときも、1つの字を半分に切らない');
});

test('ペンネーム：保存して、読み直せる。空にすると、保存した名前も消える', async () => {
  await fresh(); let told = 0; const stop = N.listen(() => told++);
  await N.set(' 夜野ことり '); assert.equal(N.value, '夜野ことり'); assert.deepEqual(kv.get('penName'), { v: 1, name: '夜野ことり' }); assert.equal(told, 1);
  kv.set('penName', { v: 1, name: '別のタブの名前' }); assert.equal(await N.load(), '別のタブの名前'); assert.equal(told, 2);
  await N.load(); assert.equal(told, 2, '変わっていなければ、知らせない');
  locked = true; assert.equal(await N.load(), '別のタブの名前', 'ロック中は、読めなくても止まらない'); locked = false;
  for (const x of ['文字だけ', 5, null, { name: 7 }, { v: 1 }]) { kv.set('penName', x); assert.equal(await N.load(), ''); }
  await N.set('夜野ことり'); await N.set('  '); assert.equal(N.value, ''); assert.ok(!kv.has('penName')); stop();
});

test('ペンネーム：作品だけの名前があれば、そちらを使う。書き出しで入れた名前の覚え方', async () => {
  await fresh(); const p = work();
  assert.equal(N.of(p), ''); assert.equal(N.of(null), ''); await N.set('夜野ことり'); assert.equal(N.of(p), '夜野ことり'); assert.equal(N.of(null), '夜野ことり');
  N.learn(p, '夜野ことり'); assert.equal(p.author, '', 'ペンネームと同じなら、作品には書かない（あとでペンネームを変えたとき、いっしょに変わるように）'); assert.equal(touched, 0);
  N.learn(p, '別の名義'); assert.equal(p.author, '別の名義'); assert.equal(touched, 1); assert.equal(N.of(p), '別の名義'); assert.equal(N.own(p), '別の名義');
  N.learn(p, 'もう1つの名前'); assert.equal(p.author, '別の名義', '決めてある作品の名前は、書き換えない'); N.learn(p, ''); N.learn(null, 'あ'); assert.equal(touched, 1);
});

test('ペンネーム：証拠の本文に、その時の名前が入る。名前を変えても、前の証拠は、そのまま確かめられる', async () => {
  await fresh(); const p = work();
  await P.now(p); let d = await P.load('w1'); assert.equal(d.items[0].author, ''); assert.ok(!(await fileText(d.items[0])).includes('作者'));
  await N.set('夜野ことり'); at(2027, 1, 13, 10, 0);
  assert.equal((await P.now(p)).why, '', '名前を決めると、同じ本文でも、名前の入った証拠を残せる');
  d = await P.load('w1'); assert.deepEqual(d.items.map((x) => x.author), ['夜野ことり', '']);
  assert.equal(await fileText(d.items[0]), '星の図書館\r\n作者：夜野ことり\r\n\r\n\r\n第一話\r\n\r\n灯が、ひとつずつ消えていく。\r\n');
  assert.equal((await P.now(p)).why, 'same', '名前も本文も同じなら、くり返し送らない');
  await N.set('朝野すずめ'); at(2027, 1, 14, 10, 0); await P.now(p); d = await P.load('w1');
  assert.deepEqual(d.items.map((x) => x.author), ['朝野すずめ', '夜野ことり', '']);
  for (const it of d.items) { const got = await P.pair('w1', it); assert.ok(got && got.ots, '前の証拠も、本文と証明が合う'); assert.equal(sha(Buffer.from(got.text)).toString('hex'), it.digest); }
  p.author = '別の名義'; at(2027, 1, 15, 10, 0); await P.now(p); assert.equal((await P.load('w1')).items[0].author, '別の名義', '作品だけの名前があれば、そちらが入る');
  // 外へ出たもの：32バイトの記号だけ
  const posts = R.log.filter((x) => x.method === 'POST'); assert.ok(posts.length >= 12 && posts.every((x) => x.body.length === 32));
  // バックアップから戻しても、その時の名前のまま
  const data = copy((await P.pack(['w1'])).w1); await P.unpack('w2', data);
  assert.deepEqual((await P.load('w2')).items.map((x) => x.author), ['別の名義', '朝野すずめ', '夜野ことり', '']);
});

test('ペンネーム：別のタブで変えた名前も、残すときに読み直す', async () => {
  await fresh(); await N.set('前の名前'); kv.set('penName', { v: 1, name: '別のタブで変えた名前' }); await P.now(work());
  assert.equal((await P.load('w1')).items[0].author, '別のタブで変えた名前');
});

// ───── まとめて見せる ─────
const item = (y, m, d, h, mi, chars, o) => Object.assign({ id: `i${++seq}`, at: new Date(y, m - 1, d, h, mi).getTime(), auto: true, title: '星の図書館', author: '夜野ことり', chars, sent: 1, seen: true, block: 930001, blockAt: new Date(y, m - 1, d, h + 3, 5).getTime() }, o);
const LIST = [item(2027, 1, 4, 21, 7, 5120, { seen: false, block: 0, blockAt: 0 }), item(2026, 12, 20, 9, 15, 776), item(2026, 12, 21, 22, 40, 3482), item(2026, 12, 21, 23, 50, 3400)];

test('まとめて見せる：古い順に並べ、前より何文字増えたかを出す', () => {
  const l = B.rows(LIST);
  assert.deepEqual(l.map((r) => [r.no, r.chars, r.diff, r.state]), [[1, 776, null, 'done'], [2, 3482, 2706, 'done'], [3, 3400, -82, 'done'], [4, 5120, 1720, 'sent']]);
  assert.deepEqual(l.map((r) => r.dir), ['01_2026-12-20_776字', '02_2026-12-21_3482字', '03_2026-12-21_3400字', '04_2027-01-04_5120字']);
  assert.equal(LIST[0].chars, 5120, '元の並びは変えない');
  const s = B.sum(l); assert.deepEqual([s.n, s.days, s.chars, s.top, s.done, s.title, s.name], [4, 3, 5120, 5120, 3, '星の図書館', '夜野ことり']);
  assert.equal(B.span(s), '2026年12月20日から2027年1月4日まで・3日分・4件'); assert.equal(B.span(B.sum(B.rows(LIST.slice(1)))), '2026年12月20日から12月21日まで・2日分・3件'); assert.equal(B.span(B.sum(B.rows([LIST[1]]))), '2026年12月20日・1日分・1件');
  assert.deepEqual([1638, -581, 0, 1234567].map(B.gain), ['＋1,638', '−581', '±0', '＋1,234,567']);
  assert.equal(new Set(B.rows(Array.from({ length: 120 }, (_, i) => item(2026, 1, 1, 0, i, 10))).map((r) => r.dir)).size, 120, 'フォルダの名前は、重ならない'); assert.match(B.rows(Array.from({ length: 120 }, (_, i) => item(2026, 1, 1, 0, i, 10)))[8].dir, /^009_/);
});

test('まとめて見せる：題名や名前が途中で変わっていたら、その時のものを書く', () => {
  const l = B.rows([item(2026, 12, 1, 9, 0, 10, { title: '仮の題', author: '' }), item(2026, 12, 2, 9, 0, 20), item(2026, 12, 3, 9, 0, 30)]);
  assert.deepEqual(l.map((r) => r.note), ['題名：仮の題・名前：なし', '', '']); assert.match(B.page(l), /題名：仮の題・名前：なし/); assert.match(B.readme(l), /題名：仮の題・名前：なし/);
});

test('まとめて見せる：いっしょに渡す説明と、一覧のページ', () => {
  const l = B.rows(LIST), t = B.readme(l), h = B.page(l);
  assert.ok(t.startsWith('\ufeff') && !/[^\r]\n/.test(t), 'メモ帳でも読める形');
  for (const x of ['作品：星の図書館', '名前：夜野ことり（書いた人が、自分で入れた名前です）', '記録：2026年12月20日から2027年1月4日まで・3日分・4件', '時刻は UTC+9', '02　2026-12-21 22:40　3,482字（＋2,706）　確定した日時：2026-12-22 01:05 ごろ', '04　2027-01-04 21:07　5,120字（＋1,720）　確定した日時：確定待ち', 'https://opentimestamps.org/']) assert.ok(t.includes(x), x);
  for (const x of [t, h]) { assert.ok(x.includes(B.LIMIT), 'できないことも書いてある'); assert.ok(!/本人の証明|証明できます|必ず|裁判で使え|null|undefined|NaN/.test(x)); }
  assert.ok(!B.readme(B.rows([item(2026, 12, 1, 9, 0, 10, { author: '' })])).includes('名前：'), '名前がなければ、名前の行は出さない'); assert.ok(!B.page(B.rows([item(2026, 12, 1, 9, 0, 10, { author: '' })])).includes('名前'));
  assert.equal((h.match(/<tr>/g) || []).length, 5); assert.match(h, /width:100\.0%/); assert.match(h, /width:15\.2%/);
  // 外から何も読み込まず、動く部品も入れない（外へのつながりは、公式サイトへの案内だけ）
  assert.ok(!/<script|<link|<img|<iframe|@import|url\(|\son\w+=/i.test(h)); assert.deepEqual(h.match(/https?:\/\/[^"'<\s]+/g), ['https://opentimestamps.org/']);
});

test('まとめて見せる：題名や名前に入れた記号は、ただの文字として出る', () => {
  const bad = '<script>alert(1)</script>"\'&<img src=x onerror=alert(1)>'; const h = B.page(B.rows([item(2026, 12, 1, 9, 0, 10, { title: bad + '旧', author: bad }), item(2026, 12, 2, 9, 0, 20, { title: bad, author: bad + '2' })]));
  assert.ok(!/<script|<img/i.test(h)); assert.equal((h.match(/&lt;script&gt;alert\(1\)&lt;\/script&gt;&quot;&#39;&amp;&lt;img/g) || []).length, 5, '題（見出しとタブの2か所）・名前・前の題と前の名前');
});

test('まとめて見せる：zip は、縮めても、中身が変わらない。電子書籍などの、縮めない zip は、これまでと同じ', () => {
  const Z = NS.Epub.zip, d = new Date(2027, 0, 4, 21, 7, 0), text = new TextEncoder().encode('　灯が、ひとつずつ消えていく。\r\n'.repeat(400));
  const read = (u8) => { const b = Buffer.from(u8); const out = {}; let e = b.length - 22; assert.equal(b.readUInt32LE(e), 0x06054b50); let p = b.readUInt32LE(e + 16); for (let i = 0; i < b.readUInt16LE(e + 10); i++) { assert.equal(b.readUInt32LE(p), 0x02014b50); const m = b.readUInt16LE(p + 10), crc = b.readUInt32LE(p + 16), cs = b.readUInt32LE(p + 20), us = b.readUInt32LE(p + 24), n = b.readUInt16LE(p + 28), from = b.readUInt32LE(p + 42); const name = b.subarray(p + 46, p + 46 + n).toString('utf8'); assert.equal(b.readUInt32LE(from), 0x04034b50); assert.deepEqual([b.readUInt16LE(from + 8), b.readUInt32LE(from + 14), b.readUInt32LE(from + 18), b.readUInt32LE(from + 22)], [m, crc, cs, us]); const raw = b.subarray(from + 30 + n, from + 30 + n + cs); const body = m === 8 ? zlib.inflateRawSync(raw) : raw; assert.equal(body.length, us); assert.equal(zlib.crc32 ? zlib.crc32(body) : crc, crc); out[name] = { m, body }; p += 46 + n; } return out; };
  const both = read(Z([{ name: '01/本文.txt', data: text, packed: new Uint8Array(zlib.deflateRawSync(text)) }, { name: '01/本文.txt.ots', data: new Uint8Array([1, 2, 3]) }, { name: 'あ.txt', data: 'い' }], d));
  assert.equal(both['01/本文.txt'].m, 8); assert.ok(both['01/本文.txt'].body.equals(Buffer.from(text))); assert.equal(both['01/本文.txt.ots'].m, 0); assert.deepEqual([...both['01/本文.txt.ots'].body], [1, 2, 3]); assert.equal(both['あ.txt'].body.toString(), 'い');
  // 縮めない zip は、前の版と1バイトも違わない（公開中の版の js/epub.js で作ったもの）
  assert.equal(sha(Buffer.from(Z([{ name: 'mimetype', data: 'application/epub+zip' }, { name: '本文.txt', data: '灯が、消えていく。' }], d))).toString('hex'), 'cd722bcaa6d9d4b0594785785d23332f82fd4c18ccfa3917b21a5ca4bc630a3b');
});
