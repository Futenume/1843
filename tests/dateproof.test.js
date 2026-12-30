// 「書いた日の証拠」（js/dateproof.js）のテスト。Node.js だけで動く。
//   node --test tests/dateproof.test.js
// tests/dateproof/official.json は、OpenTimestamps の公式の部品（python-opentimestamps 0.5.0）で作った、記録所の返事と証明。
// 記録所と台帳は、まね（tests/dateproof/recorder.js）を使う。ほんものには、何も送らない
const test = require('node:test');
const assert = require('node:assert/strict');
const { make, sha } = require('./dateproof/recorder.js');
globalThis.window = globalThis;
require('../js/textstats.js');
require('../js/dateproof.js');
const NS = globalThis.Tsuzuri, P = NS.DateProof, T = P._t;
let seq = 0;
NS.UI = { uid: (x) => x + (++seq).toString(36) + 'z' };

// ───── ブラウザの代わり：保存場所と、通信 ─────
const kv = new Map();
const copy = (v) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));
let quota = false;
NS.Store = {
  mode: 'idb',
  vault: { locked: false },
  get: async (k) => copy(kv.get(k)),
  set: async (k, v) => { if (quota) { const e = new Error('full'); e.name = 'QuotaExceededError'; throw e; } kv.set(k, copy(v)); },
  del: async (k) => { kv.delete(k); },
  care: {
    named: async (h) => [...kv.keys()].filter((k) => k.startsWith(h)),
    read: async (k) => ({ raw: copy(kv.get(k)), value: copy(kv.get(k)) }),
    swap: async (k, raw, v) => { if (JSON.stringify(kv.get(k)) !== JSON.stringify(raw)) return false; kv.set(k, copy(v)); return true; },
  },
};
let R = make();
console.info = () => {}; // 送れなかった・聞けなかったという、開発者向けの知らせ
globalThis.fetch = async (url, o) => {
  const a = R.answer(url, (o && o.method) || 'GET', o && o.body);
  R.log[R.log.length - 1].opts = o;
  if (!a) throw new TypeError('Failed to fetch');
  return new Response(a.body, { status: a.status });
};
const realNow = Date.now;
let clock = 0;
const at = (y, m, d, h, mi) => { clock = new Date(y, m - 1, d, h || 0, mi || 0).getTime(); Date.now = () => clock; };
const pass = (min) => { clock += min * 60000; };
const fresh = () => { kv.clear(); R = make(); quota = false; Object.assign(T.me, { works: null, open: '', fresh: false, looked: '', full: false, timer: 1 }); NS.App = {}; at(2027, 1, 12, 10, 0); };
const work = (o) => Object.assign({ id: 'w1', title: '星の図書館', author: '', updatedAt: clock, chapters: [{ title: '第一話　夜の扉', body: '|図書館《としょかん》の灯が、ひとつずつ消えていった。\n「まだ、いたんですか」' }, { title: '第二話', body: '朝になった。' }] }, o);
const doc = () => P.load('w1');

test('証拠：証拠にする本文のファイルの形（形1）は、いつまでも変わらない', async () => {
  // ここが変わると、前に残した証拠が、書き出した本文と合わなくなる。形を変えたいときは、形2 を足す（形1 は残す）
  const u8 = T.file1('星の図書館', '不貞腐ヌメラ', [['第一話　夜の扉', '|図書館《としょかん》の灯。\n「まだ、いたんですか」\r\n\r終わり'], ['第二話', '']]);
  assert.equal(new TextDecoder('utf-8', { ignoreBOM: true }).decode(u8),
    '\ufeff星の図書館\r\n作者：不貞腐ヌメラ\r\n\r\n\r\n第一話　夜の扉\r\n\r\n|図書館《としょかん》の灯。\r\n「まだ、いたんですか」\r\n\r\n終わり\r\n\r\n\r\n第二話\r\n\r\n\r\n');
  assert.equal(T.hex(await T.sha256(u8)), sha(Buffer.from(u8)).toString('hex'));
  assert.equal(T.hex(await T.sha256(u8)), '880ec6a8f8a170cee90bb871bfe6af0c9d8b818f7003441a79905174c40ec513');
  assert.ok(!Buffer.from(T.file1('題', '', [['一', 'あ']])).toString('utf8').includes('作者'), '作者の名前がなければ、作者の行は出さない');
});

test('証拠：公式の部品が作った返事と証明を、1バイトも違わずに組み立てられる', async () => {
  const cases = require('./dateproof/official.json');
  assert.ok(cases.length >= 5 && cases.some((c) => c.ups.length === 3));
  for (const c of cases) {
    const digest = T.unhex(c.digest);
    const { tree, leaf } = await T.plant(digest, T.unhex(c.nonce));
    assert.equal(T.hex(leaf.msg), c.commit, '送る記号');
    for (const r of c.replies) T.add(leaf, await T.fill(T.readReply(T.unhex(r)), leaf.msg));
    assert.equal(T.hex(T.writeFile(digest, tree)), c.sent, '送ったあとの証明');
    const f = T.readFile(T.unhex(c.sent)); await T.fill(f.tree, f.digest);
    assert.equal(T.hex(f.digest), c.digest);
    const { waits } = T.look(f.tree);
    assert.deepEqual(waits.map((w) => w.uri + T.hex(w.node.msg)).sort(), c.ups.map((u) => u[0] + u[1]).sort(), '続きを聞く所');
    for (const [uri, msg, up] of c.ups) { const w = waits.find((x) => x.uri === uri && T.hex(x.node.msg) === msg); T.add(w.node, await T.fill(T.readReply(T.unhex(up)), w.node.msg)); }
    assert.equal(T.hex(T.writeFile(digest, f.tree)), c.done, '確定した証明');
    const g = T.readFile(T.unhex(c.done)); await T.fill(g.tree, g.digest);
    assert.deepEqual(T.look(g.tree).blocks.map((b) => [b.height, T.hex(b.root)]), c.roots, 'ブロックの番号と、まとめた記号');
  }
});

test('証拠：形の正しくない証明は、読まずに止まる', async () => {
  const c = require('./dateproof/official.json')[2];
  const whole = T.unhex(c.done);
  for (let n = 0; n < whole.length; n += 1 + (n % 7)) assert.throws(() => T.readFile(whole.slice(0, n)), { code: 'BAD_PROOF' }, n + 'バイトで切れている');
  const more = new Uint8Array(whole.length + 1); more.set(whole);
  assert.throws(() => T.readFile(more), { code: 'BAD_PROOF' }, '終わりに余分がある');
  const magic = whole.slice(); magic[3] ^= 1; assert.throws(() => T.readFile(magic), /証明のファイルではありません/);
  const ver = whole.slice(); ver[31] = 2; assert.throws(() => T.readFile(ver), /新しすぎて/);
  assert.throws(() => T.readReply(Uint8Array.of(0x44)), /知らない計算/);
  assert.throws(() => T.readReply(new Uint8Array(600).fill(0x08)), /深すぎます/);
  assert.throws(() => T.readReply(Uint8Array.of(0xf0, 0)), { code: 'BAD_PROOF' }, '付けるものが空');
  assert.throws(() => T.readReply(Uint8Array.of(0xf0, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff)), { code: 'BAD_PROOF' }, '大きすぎる数');
  // 形はどうあれ、止まらずに終わる（例外は、証明の形の誤りだけ）
  for (let i = 0; i < 400; i++) {
    const u = whole.slice(); for (let k = 0; k < 3; k++) u[(i * 37 + k * 101) % u.length] = (i * 31 + k * 57) & 255;
    try { const f = T.readFile(u); await T.fill(f.tree, f.digest); T.look(f.tree); } catch (e) { assert.equal(e.code, 'BAD_PROOF', String(e.stack)); }
  }
});

test('証拠：外へ出るのは、送るたびに変わる32バイトだけ。本文も題名も、本文の記号そのものも出ない', async () => {
  fresh();
  const p = work();
  const r = await P.now(p);
  assert.equal(r.why, '');
  assert.equal(R.log.length, 3); assert.deepEqual(R.log.map((x) => x.url).sort(), R.POOLS.map((x) => x + '/digest').sort());
  const digest = r.item.digest;
  for (const x of R.log) {
    assert.equal(x.method, 'POST'); assert.equal(x.body.length, 32);
    assert.notEqual(x.body.toString('hex'), digest, '本文の記号そのものは送らない');
    assert.equal(x.body.toString('hex'), sha(Buffer.concat([Buffer.from(digest, 'hex'), Buffer.from(r.item.nonce, 'hex')])).toString('hex'));
    assert.equal(x.opts.credentials, 'omit'); assert.equal(x.opts.referrerPolicy, 'no-referrer');
    assert.deepEqual(Object.keys(x.opts.headers), ['Accept'], '余分な見出しを付けない');
  }
  // 同じ本文を、もう一度残そうとしたら、送らない
  assert.equal((await P.now(p)).why, 'same'); assert.equal(R.log.length, 3);
  // 別の作品に、同じ本文があっても、送る記号は違う
  await P.now(work({ id: 'w2' }));
  assert.notEqual(R.log[3].body.toString('hex'), R.log[0].body.toString('hex'));
  assert.equal((await P.now(work({ id: 'w3', chapters: [{ title: '一', body: ' \n　' }] }))).why, 'empty', '本文がなければ、残さない');
  assert.equal(R.log.length, 6);
});

test('証拠：送る → 待つ → 確定。書き出す2つのファイルは、公式の形で、本文と合う', async () => {
  fresh();
  const p = work({ author: 'ヌメラ' });
  await P.turn('w1', true);
  const { item } = await P.now(p);
  assert.equal(item.sent, clock); assert.deepEqual(item.from, [0, 1, 2]); assert.equal(item.block, 0); assert.equal(item.auto, false);
  assert.deepEqual(await P.follow('w1'), { done: 0, wait: 1, net: 0 }, 'まだブロックに入っていない');
  pass(300);
  const sec = Math.floor(clock / 1000) - 600;
  const height = R.confirm(sec);
  p.chapters[0].body = '書き直した。'; // 残したあとで本文を変えても、証拠は、その時の本文のまま
  assert.deepEqual(await P.follow('w1'), { done: 1, wait: 0, net: 0 });
  const it = (await doc()).items[0];
  assert.equal(it.block, height); assert.equal(it.blockAt, sec * 1000); assert.equal(it.seen, true);
  const got = await P.pair('w1', it);
  assert.ok(Buffer.from(got.text).toString('utf8').includes('図書館《としょかん》の灯が'));
  assert.equal(sha(Buffer.from(got.text)).toString('hex'), it.digest);
  const f = T.readFile(got.ots); assert.equal(T.hex(f.digest), it.digest); await T.fill(f.tree, f.digest);
  const b = T.look(f.tree).blocks[0];
  assert.equal(Buffer.from(b.root).toString('hex'), R.blocks.get(height).header.subarray(36, 68).toString('hex'), '道すじの行き先が、ブロックの記号と合う');
  // 保存してある本文が書き換わっていたら、書き出さない
  const k = [...kv.keys()].find((x) => x.startsWith('dateproofText:w1:')); kv.set(k, kv.get(k) + '。');
  assert.equal(await P.pair('w1', it), null);
});

test('証拠：台帳と合わない・台帳を読めない・知らない所のアドレス', async () => {
  // 台帳のブロックと合わない道すじが返っても、確定にしない
  fresh(); R.lie = true;
  await P.now(work()); pass(300); R.confirm(Math.floor(clock / 1000));
  const warn = console.warn; let warned = 0; console.warn = () => { warned++; };
  assert.deepEqual(await P.follow('w1'), { done: 0, wait: 1, net: 0 }); console.warn = warn;
  assert.ok(warned > 0); let it = (await doc()).items[0]; assert.equal(it.block, 0); assert.equal(it.seen, false);
  // 台帳が2つとも読めないとき：番号だけ入れて、あとで確かめる。1つ目だけ読めないときは、2つ目で確かめる
  fresh(); await P.now(work()); pass(300); const h = R.confirm(1800000000);
  R.BOOKS.forEach((x) => R.down.add(x));
  assert.deepEqual(await P.follow('w1'), { done: 0, wait: 0, net: 1 }); it = (await doc()).items[0]; assert.equal(it.block, h); assert.equal(it.seen, false); assert.equal(it.blockAt, 0);
  assert.equal(T.due(it, clock), false); assert.equal(T.due(it, clock + 11 * 60000), true);
  R.down.delete(R.BOOKS[1]); await P.follow('w1'); it = (await doc()).items[0]; assert.equal(it.seen, true); assert.equal(it.blockAt, 1800000000000);
  // 返事に書いてあるアドレスが、決めてある記録所でなければ、受け取らない（そこへ聞きに行くこともない）
  for (const uri of ['https://example.com', 'http://alice.btc.calendar.opentimestamps.org', 'https://alice.btc.calendar.opentimestamps.org.example.com', 'https://alice.btc.calendar.opentimestamps.org/x']) {
    fresh(); R.pendingUri = uri;
    assert.equal((await P.now(work())).why, 'net', uri); assert.equal((await doc()).items[0].sent, 0);
    await P.follow('w1'); assert.ok(R.log.every((x) => R.POOLS.some((y) => x.url.startsWith(y))), uri);
  }
  // ブロックの見出しが、名前と合わないとき
  await assert.rejects(T.readHeader('00'.repeat(32), new Uint8Array(80)), /名前と合いません/);
});

test('証拠：送れないときは、本文を取っておいて、あとで送る。2か所にそろうまで、残りにも送る', async () => {
  fresh(); R.POOLS.forEach((x) => R.down.add(x));
  const p = work(); NS.App = { project: p }; await P.turn('w1', true);
  const r = await P.now(p); assert.equal(r.why, 'net'); assert.equal(r.item.sent, 0); assert.equal((await doc()).items.length, 1);
  R.down.delete(R.POOLS[1]); pass(6); await P.tick();
  let it = (await doc()).items[0]; assert.deepEqual(it.from, [1]); assert.equal(it.sent, clock); const first = it.sent;
  // 残りがまだ止まっている間は、だんだん間をあける
  const n = () => R.log.length; let before = n(); await P.tick(); assert.equal(n(), before, 'すぐには送り直さない');
  pass(6); await P.tick(); assert.equal(n(), before + 2); before = n(); pass(6); await P.tick(); assert.equal(n(), before, '次は、30分あける');
  R.down.clear(); pass(30); await P.tick(); it = (await doc()).items[0]; assert.deepEqual(it.from, [0, 1, 2]); assert.equal(it.sent, first, '日時は、はじめに受け取ったとき');
  before = n(); pass(60); await P.tick(); assert.equal(n(), before, 'そろったら、もう送らない');
  // 自動で残すのをやめていても、自分で残した分は、あとで送り直す
  fresh(); R.POOLS.forEach((x) => R.down.add(x)); NS.App = { project: work() }; await P.now(work()); assert.equal((await doc()).on, false);
  R.down.clear(); pass(4); await P.tick(); assert.equal((await doc()).items[0].sent, 0); pass(30); await P.tick(); assert.equal((await doc()).items[0].sent, clock);
  // 記録所につながらないときは、つながらなかったと分かる
  R.HOMES.forEach((x) => R.down.add(x)); assert.deepEqual(await P.follow('w1'), { done: 0, wait: 0, net: 1 });
});

test('証拠：自動で残す。オフのとき・使っていない作品では、何もしない（通信もしない）', async () => {
  fresh();
  const p = work({ updatedAt: clock - 86400000 }); NS.App = { project: p };
  await P.tick(); await P.tick('leave'); assert.equal(R.log.length, 0); assert.equal(kv.size, 0);
  await P.turn('w1', true);
  p.updatedAt = clock - 5000; await P.tick(); assert.equal(R.log.length, 0, '打っている間は、しない');
  pass(1); await P.tick(); assert.equal((await doc()).items.length, 1, '開いたとき、手が止まっていたら'); assert.equal((await doc()).items[0].auto, true);
  const type = (s) => { p.chapters[1].body += s; p.updatedAt = clock; };
  type('一'); pass(5); await P.tick(); assert.equal((await doc()).items.length, 1, '10分止まるまで待つ');
  pass(6); await P.tick(); assert.equal((await doc()).items.length, 1, '前の記録から30分たつまで待つ');
  pass(20); await P.tick(); assert.equal((await doc()).items.length, 2);
  pass(60); await P.tick(); assert.equal((await doc()).items.length, 2, '変わっていなければ、増えない');
  type('二'); await P.tick('leave'); assert.equal((await doc()).items.length, 3, '画面を離れるときは、すぐ');
  await P.turn('w1', false); type('三'); pass(60); await P.tick(); await P.tick('leave'); assert.equal((await doc()).items.length, 3, 'やめたら、増えない');
  // やめても、待っている分の続きは聞く
  R.confirm(Math.floor(clock / 1000)); pass(61); await P.tick(); const d = await doc();
  assert.equal(d.items.filter((x) => x.block).length, d.items.length); assert.equal(d.items.length, 2, '同じ日の自動の記録は、確定したら、いちばん新しいものと、いちばん古いものだけ');
  // 別のタブで更新されて保存を止めているとき・ロック中・圏外のとき
  await P.turn('w1', true); type('四'); const n = R.log.length;
  NS.App.conflict = true; await P.tick('leave'); assert.equal(R.log.length, n); NS.App.conflict = false;
  NS.Store.vault.locked = true; await P.tick('leave'); assert.equal(R.log.length, n); NS.Store.vault.locked = false;
  await P.tick('leave'); assert.ok(R.log.length > n);
});

test('証拠：保存場所がいっぱいのときは、静かにやめる。作品のデータには触れない', async () => {
  fresh(); kv.set('project:w1', { id: 'w1' }); const p = work(); NS.App = { project: p }; await P.turn('w1', true);
  quota = true; const warn = console.warn; console.warn = () => {};
  await P.tick('leave'); console.warn = warn;
  assert.equal(P.full, true); assert.equal((await doc()).items.length, 0); assert.equal(R.log.length, 0); assert.deepEqual(kv.get('project:w1'), { id: 'w1' });
  quota = false; await P.tick('leave'); assert.equal((await doc()).items.length, 0, 'この画面では、もう自動で残さない');
  await P.turn('w1', true); assert.equal(P.full, false); p.updatedAt++; await P.tick('leave'); assert.equal((await doc()).items.length, 1, '始め直したら、また残す');
});

test('証拠：続きを聞くのは、間をあけて', () => {
  const H = 3600000, D = 24 * H, t = 1e12, it = (o) => Object.assign({ sent: t, asked: 0, block: 0, seen: false }, o);
  assert.equal(T.due(it({ sent: 0 }), t + D), false); assert.equal(T.due(it(), t + H), false); assert.equal(T.due(it(), t + 2 * H), true);
  assert.equal(T.due(it({ asked: t + 2 * H }), t + 2.5 * H), false); assert.equal(T.due(it({ asked: t + 2 * H }), t + 3 * H), true);
  assert.equal(T.due(it({ asked: t + 5 * D }), t + 5.4 * D), false); assert.equal(T.due(it({ asked: t + 5 * D }), t + 5.6 * D), true);
  assert.equal(T.due(it({ asked: t + 40 * D }), t + 46 * D), false); assert.equal(T.due(it({ asked: t + 40 * D }), t + 47 * D), true);
  assert.equal(T.due(it({ block: 5, seen: true }), t + 99 * D), false);
});

test('証拠：間引き。自分で残したもの・はじめ・いちばん新しいものは消さない。字数にも上限がある', () => {
  const D = 86400000; const now = new Date(2027, 5, 30, 12).getTime(); const key = (i) => String(i).padStart(32, '0'); let n = 0;
  const mk = (t, o) => Object.assign({ id: 'i' + (++n), at: t, auto: true, sent: t, block: 900000, parts: [['一', key(n)]] }, o);
  const list = [];
  for (let d = 800; d >= 0; d--) for (let k = 0; k < 3; k++) list.push(mk(now - d * D - k * 3600000)); // 800日間、毎日3回
  const mine = [mk(now - 500 * D - 60000, { auto: false }), mk(now - 3 * D - 90000000, { auto: false })];
  const all = list.concat(mine); const texts = {}; all.forEach((x) => { texts[x.parts[0][1]] = 1000; });
  const kept = T.thin(all, texts, now); const ids = new Set(kept.map((x) => x.id));
  assert.ok(mine.every((x) => ids.has(x.id))); assert.ok(ids.has(all.slice().sort((a, b) => a.at - b.at)[0].id)); assert.equal(kept[0].at, Math.max(...all.map((x) => x.at)));
  assert.ok(kept.length >= 30 + 47 + 14 && kept.length <= 31 + 49 + 17 + 3, String(kept.length));
  const near = kept.filter((x) => now - x.at <= 30 * D && x.auto); assert.equal(new Set(near.map((x) => T.dayOf(x.at))).size, near.length, '30日以内は、1日に1つ');
  assert.deepEqual(T.thin(kept, texts, now).map((x) => x.id), kept.map((x) => x.id), '2度かけても変わらない');
  // 確定を待っている間は、前のものも取っておく。送ってから3日たっても確定しなければ、新しいほうだけにする
  const t0 = new Date(2027, 5, 29, 9).getTime(); const w = [0, 1, 2, 3].map((k) => mk(t0 + k * 3600000, { block: 0 })); const tx = {};
  assert.equal(T.thin(w, tx, now).length, 4); w[3].block = 5; assert.equal(T.thin(w, tx, now).length, 2); w[3].block = 0; assert.equal(T.thin(w, tx, now + 4 * D).length, 2);
  w[1].block = 5; assert.deepEqual(T.thin(w, tx, now + 4 * D).map((x) => x.id), [w[3].id, w[1].id, w[0].id], '確定したものを、まだのもので消さない');
  w[2].sent = 0; assert.ok(T.thin(w, tx, now + 4 * D).some((x) => x.id === w[2].id), 'まだ送っていないものは、送るまで取っておく');
  // 字数の上限：はじめと、いちばん新しいものは残る
  const big = {}; const l2 = Array.from({ length: 20 }, (_, i) => mk(now - (20 - i) * D)); l2.forEach((x) => { big[x.parts[0][1]] = 1000000; });
  const k2 = T.thin(l2, big, now); assert.equal(k2.length, 6); assert.equal(k2[0].id, l2[19].id); assert.equal(k2[5].id, l2[0].id);
  l2.forEach((x) => { x.auto = false; }); assert.equal(T.thin(l2, big, now).length, 20, '自分で残したものは、上限でも消さない');
});

test('証拠：直した話の分だけ、本文が増える。消すと、使わなくなった本文も消える', async () => {
  fresh(); const p = work(); await P.now(p); const texts = () => [...kv.keys()].filter((k) => k.startsWith('dateproofText:w1:')).length;
  assert.equal(texts(), 2); p.chapters[1].body = '朝になった。鳥が鳴いた。'; pass(40); await P.now(p); assert.equal(texts(), 3);
  p.chapters[1].title = '第二話　朝'; pass(40); await P.now(p); assert.equal(texts(), 3, '題だけを変えたときは、本文は増えない');
  const d = await doc(); assert.equal(d.items.length, 3); assert.equal(d.items[2].chars, 36, '字数は、ルビの読みと空白を数えない（画面の字数と同じ数え方）');
  const hit = await P.find('w1', '鳥が\n 鳴いた'); assert.equal(hit.id, d.items[1].id, 'その文が入っている、いちばん古い記録'); assert.equal(await P.find('w1', 'どこにもない文'), null); assert.equal(await P.find('w1', ' '), null);
  assert.equal((await P.find('w1', '図書館の灯が')).id, d.items[2].id, 'ルビの記号があっても見つかる');
  await P.remove('w1', d.items[0].id); assert.equal(texts(), 3); await P.remove('w1', d.items[1].id); assert.equal(texts(), 2);
  await P.removeAll('w1'); assert.equal(texts(), 0); assert.equal((await doc()).items.length, 0); assert.equal((await doc()).on, false);
});

test('証拠：バックアップに入れて、別の作品に戻せる。書き換えられたものは、受け取らない', async () => {
  fresh(); const p = work(); await P.turn('w1', true); await P.now(p); pass(40); p.chapters[1].body = '昼になった。'; await P.now(p); pass(300); R.confirm(1800000000); await P.follow('w1');
  const box = copy(await P.pack(['w1', 'ない作品'])); assert.deepEqual(Object.keys(box), ['w1']); assert.equal(Object.keys(box.w1.texts).length, 3);
  assert.equal(await P.pack(['ない作品']), undefined, '使っていなければ、何も足さない');
  const src = copy(box.w1);
  assert.equal(await P.unpack('new1', src), 2); const d = await P.load('new1'); assert.equal(d.on, false, '自動で残すのは、オフのまま'); assert.equal(d.items.length, 2);
  for (const it of d.items) { assert.equal(it.block > 0 && it.seen, true); assert.ok(await P.pair('new1', it)); }
  assert.equal(await P.unpack('new1', src), 0, '同じものは、2度足さない');
  // 読み込んだだけの記録のことでは、通信しない（ボタンを押したときは、聞く）
  const wait = copy(src); wait.items.forEach((x) => { x.block = 0; x.seen = false; }); await P.unpack('new5', wait);
  const n = R.log.length; pass(600); await P.tick(); assert.equal(R.log.length, n); await P.follow('new5'); assert.ok(R.log.length > n);
  const bad = copy(src); const k = bad.items[0].parts[1][1]; bad.texts[k] = 'すり替えた本文'; assert.equal(await P.unpack('new2', bad), 1, '本文が合わない記録は、入れない');
  for (const x of [null, 1, 'x', [], {}, { items: 3 }, { items: [null, 1, {}, { id: '<b>', fmt: 1 }] }, { items: src.items }, { items: src.items, texts: null }]) assert.equal(await P.unpack('new3', x), 0);
  assert.equal(await P.load('new3'), null, '何も入らなければ、何も書かない');
  const odd = copy(src); odd.items[0] = Object.assign(odd.items[0], { ots: '<script>', title: 5, chars: -3, from: 'x', block: 'y' });
  assert.equal(await P.unpack('new4', odd), 2); const o = (await P.load('new4')).items[0]; assert.deepEqual([o.ots, o.title, o.chars, o.from, o.block, o.sent], ['', '', 0, [], 0, 0]);
});

test('証拠：つなぐ所は、通信の決まり（CSP）・プライバシーポリシー・README・設定の画面に、もれなく書いてある', () => {
  const read = (f) => require('node:fs').readFileSync(require('node:path').join(__dirname, '..', f), 'utf8');
  const csp = /connect-src ([^;"]+)/.exec(read('index.html'))[1].split(' ');
  const must = [...P.POOLS, ...P.BOOKS.map((x) => new URL(x).origin), 'https://*.calendar.opentimestamps.org', 'https://*.calendar.eternitywall.com'];
  assert.deepEqual(must.filter((x) => !csp.includes(x)), [], '通信の決まり');
  const rest = csp.filter((x) => !must.includes(x));
  assert.deepEqual(rest, ["'self'", 'https://api.anthropic.com', 'https://ja.wikipedia.org', 'https://ja.wiktionary.org'], 'ほかの所を、いっしょに増やしていない');
  const names = must.map((x) => x.replace('https://', '').replace('*.', ''));
  for (const f of ['privacy.html', 'README.md']) { const s = read(f); assert.deepEqual(names.filter((x) => !s.includes(x)), [], f); }
  const app = read('js/app.js'); for (const x of ['opentimestamps.org・eternitywall.com の記録所', 'blockstream.info・mempool.space']) assert.ok(app.includes(x), '設定の「セキュリティ」：' + x);
  // 記録所の返事に書いてあるアドレスは、CSP で許した形のものだけに、聞きに行く
  for (const [u, good] of [['https://alice.btc.calendar.opentimestamps.org', true], ['https://finney.calendar.eternitywall.com', true], ['https://calendar.opentimestamps.org', false], ['http://alice.btc.calendar.opentimestamps.org', false],
    ['https://alice.btc.calendar.opentimestamps.org.evil.example', false], ['https://alice.btc.calendar.opentimestamps.org/x', false], ['https://evil.example/.calendar.opentimestamps.org', false], ['https://ots.btc.catallaxy.com', false]]) assert.equal(T.HOMES.test(u), good, u);
});

test.after(() => { Date.now = realNow; });
