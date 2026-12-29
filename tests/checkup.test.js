'use strict';
// 水曜の点検（js/checkup.js）と、一覧の書き換え（js/store.js の care）の単体テスト。画面は tests/e2e-maintenance.js
//   node --test tests/checkup.test.js
// いちばん大事なこと：点検は、作品・ごみ箱の中身・書いた文章を、消さない・書き換えない。
// 保存の途中で止まった状態を、書き込み1回ごとに全部作って確かめる（IndexedDB のない環境の localStorage で動かす。本物の IndexedDB では e2e で確かめる）
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

// ───── ブラウザの代わり ─────
const ls = new Map();
let budget = Infinity; // あと何回書けるか（0 になったら、アプリが止まったことにする）
let full = false; // 空きがない
const STOP = 'ここで止まった';
const spend = () => { if (budget <= 0) throw new Error(STOP); budget--; };
globalThis.window = globalThis;
globalThis.localStorage = {
  getItem: (k) => (ls.has(k) ? ls.get(k) : null),
  setItem: (k, v) => { spend(); if (full) { const e = new Error('The quota has been exceeded.'); e.name = 'QuotaExceededError'; throw e; } ls.set(k, String(v)); },
  removeItem: (k) => { spend(); ls.delete(k); },
  key: (i) => [...ls.keys()][i] ?? null,
  get length() { return ls.size; },
};
require('../js/vendor/common-passwords.js');
require('../js/secure.js');
const Secure = globalThis.Tsuzuri.Secure;
let seq = 0;
const uid = (k) => `${k || 'id'}n${++seq}`;
const MODS = ['textstats', 'worldrules', 'timeline', 'people', 'store', 'checkup'].map((f) => path.join(__dirname, '..', 'js', f + '.js'));
/** アプリをもう1つ開く（同じ保存場所を使う、別のタブの代わり） */
async function newTab() {
  MODS.forEach((f) => { delete require.cache[require.resolve(f)]; });
  const NS = globalThis.Tsuzuri = { Secure, UI: { uid } };
  MODS.forEach((f) => require(f));
  await NS.Store.init();
  return NS;
}
/** そのタブとして、続ける（モジュールは NS を覚えているので、そのまま呼べばよい） */
const PRE = 'tsuzuri.kv.';
const raw = (k) => ls.get(PRE + k);
const put = (k, v) => ls.set(PRE + k, typeof v === 'string' && v.startsWith('こわれ') ? v : JSON.stringify(v));
const val = (k) => JSON.parse(raw(k));
const shot = () => new Map(ls);
const same = (a, b, keep) => { for (const [k, v] of a) if (!keep || keep(k)) assert.equal(b.get(k), v, k + ' が変わった'); };
const isWork = (k) => /^tsuzuri\.kv\.(project|trash):/.test(k);
const fresh = () => { ls.clear(); budget = Infinity; full = false; };
const BODY = '　リオは空を見た。\n「行こう」とリオは言った。';
async function make(NS, title, more) {
  const p = NS.Store.newProject(title);
  p.chapters = [{ id: uid('ch'), title: '第一話', body: BODY + title }, { id: uid('ch'), title: '第二話', body: '　つづき。' + title.repeat(3) }];
  NS.Store.normalize(Object.assign(p, more));
  await NS.Store.saveProject(p);
  return p;
}
const quiet = console.warn;
test.beforeEach(() => { console.warn = () => {}; });
test.afterEach(() => { console.warn = quiet; });
const codes = (r) => r.fixed.map((x) => x.c).sort();
const asks = (r) => r.todo.map((x) => x.c).sort();

test('おかしな所がなければ、何も書き換えない（試し書きも残さない）', async () => {
  fresh();
  const NS = await newTab();
  for (const t of ['星の王国', '海の底', '雨']) await make(NS, t);
  const gone = await make(NS, '捨てた作品');
  await NS.Store.deleteProject(gone.id);
  const before = shot();
  const r = await NS.Checkup.run();
  assert.deepEqual([r.works, r.trash, r.fixed, r.todo], [3, 1, [], []]);
  assert.ok(r.chars > 60);
  assert.deepEqual([...shot()], [...before], '1文字も変わらない');
  assert.equal(NS.Checkup.words(r).head, '直す所は、ありませんでした');
});

test('一覧から抜けた作品を戻す・題や字数を中身に合わせる・2つ並んだ行を1つにする。作品には触れない', async () => {
  fresh();
  const NS = await newTab();
  const a = await make(NS, '星の王国'); const b = await make(NS, '海の底'); const c = await make(NS, '雨');
  const rows = val('projects');
  const good = JSON.parse(JSON.stringify(rows));
  put('projects', [Object.assign({}, rows[0], { title: '前の題', chars: 3, updatedAt: rows[0].updatedAt - 5000 }), rows[1], Object.assign({}, rows[1], { title: '古い行', updatedAt: 1 })]);
  const before = shot();
  const r = await NS.Checkup.run();
  assert.deepEqual(codes(r), ['row-lost', 'row-twice', 'row-wrong']);
  assert.deepEqual(asks(r), []);
  same(before, ls, isWork);
  const now = val('projects');
  assert.deepEqual(now.map((x) => x.id), [a.id, b.id, c.id]);
  now.forEach((x) => { const g = good.find((y) => y.id === x.id); ['title', 'chars', 'chapters', 'goal', 'deadline', 'updatedAt'].forEach((k) => assert.equal(x[k], g[k], k)); });
  const w = NS.Checkup.words(r);
  assert.equal(w.head, '3つ直しました');
  assert.ok(w.fixed.some((s) => s.includes('「雨」')) && w.fixed.some((s) => s.includes('「星の王国」')), w.fixed.join('\n'));
  const again = await NS.Checkup.run();
  assert.deepEqual([again.fixed, again.todo], [[], []], '2回目は、直す所がない');
});

test('一覧がまるごと消えていても、作品から作り直す', async () => {
  fresh();
  const NS = await newTab();
  const a = await make(NS, '星の王国'); const b = await make(NS, '海の底');
  ls.delete(PRE + 'projects');
  const r = await NS.Checkup.run();
  assert.deepEqual(codes(r), ['row-lost', 'row-lost']);
  assert.deepEqual(val('projects').map((x) => x.id).sort(), [a.id, b.id].sort());
  assert.equal((await NS.Store.loadProject(a.id)).chapters[0].body, BODY + '星の王国');
});

test('前の版の、欄の足りない行は、知らせずに足す', async () => {
  fresh();
  const NS = await newTab();
  await make(NS, '星の王国', { goal: { daily: 500, total: 90000, deadline: '2027-03-31' } });
  const rows = val('projects');
  put('projects', rows.map(({ goal, deadline, ...x }) => x));
  const r = await NS.Checkup.run();
  assert.deepEqual([r.fixed, r.todo], [[], []]);
  assert.deepEqual(val('projects'), rows);
});

/** 今ある状態から、書き込みを1回ずつ増やしながら fn を途中で止め、そのたびに check(NS, 何回目) を呼ぶ */
async function everyStop(setup, fn, check) {
  for (let n = 0; n < 40; n++) {
    fresh();
    const NS = await newTab();
    const ctx = await setup(NS);
    const before = shot();
    budget = n;
    let stopped = false;
    try { await fn(NS, ctx); } catch (e) { assert.equal(e.message, STOP); stopped = true; }
    budget = Infinity;
    const cut = shot();
    const next = await newTab(); // 開き直した
    const r = await next.Checkup.run();
    // どこで止まっても、点検は作品とごみ箱の中身を減らさない・変えない
    same(cut, ls, isWork);
    await check(next, ctx, r, { n, before, stopped });
    const again = await next.Checkup.run();
    assert.deepEqual([again.fixed, again.todo], [[], []], `${n}回目で止めたあと、2度目の点検で直す所が残った`);
    if (!stopped) return n;
  }
  throw new Error('終わらない');
}
/** 一覧とごみ箱の行が、中身とぴったり合っているか */
function tidy() {
  const ids = (p) => [...ls.keys()].filter((k) => k.startsWith(PRE + p)).map((k) => k.slice((PRE + p).length)).sort();
  assert.deepEqual((raw('projects') ? val('projects') : []).map((x) => x.id).sort(), ids('project:'));
  assert.deepEqual((raw('trashProjects') ? val('trashProjects') : []).map((x) => x.id).sort(), ids('trash:'));
}

test('保存の途中で止まっても、点検で一覧がそろう（新しい作品・書き足した作品）', async () => {
  const n = await everyStop(async (NS) => { await make(NS, '海の底'); return {}; }, async (NS, c) => { c.p = NS.Store.newProject('星の王国'); c.p.chapters[0].body = BODY; await NS.Store.saveProject(c.p); }, async (NS, c, r) => {
    tidy();
    if (raw('project:' + c.p.id)) assert.ok(val('projects').some((x) => x.id === c.p.id && x.title === '星の王国'));
  });
  assert.equal(n, 2, '作品と一覧の、2回書く');
  await everyStop(async (NS) => ({ p: await make(NS, '星の王国'), q: await make(NS, '海の底') }), async (NS, c) => { c.p.title = '星の王国・改'; c.p.chapters[0].body += '書き足した。'; await NS.Store.saveProject(c.p); }, async (NS, c, r) => {
    tidy();
    const data = val('project:' + c.p.id); const row = val('projects').find((x) => x.id === c.p.id);
    assert.equal(row.title, data.title); assert.equal(row.updatedAt, data.updatedAt); assert.equal(row.chars, NS.Store.totalChars(data));
  });
});

test('消す途中・戻す途中・ごみ箱から消す途中で止まっても、作品はどこかに必ず残り、開ける', async () => {
  await everyStop(async (NS) => ({ p: await make(NS, '星の王国'), q: await make(NS, '海の底') }), (NS, c) => NS.Store.deleteProject(c.p.id), async (NS, c, r, s) => {
    tidy();
    const here = !!raw('project:' + c.p.id); const there = !!raw('trash:' + c.p.id);
    assert.ok(here || there, `${s.n}回目：作品がなくなった`);
    if (!here) { const q = await NS.Store.restoreProject(c.p.id); assert.equal(q.chapters[0].body, BODY + '星の王国'); }
    assert.ok((await NS.Store.listProjects()).some((x) => x.title === '星の王国'));
  });
  await everyStop(async (NS) => { const p = await make(NS, '星の王国'); await make(NS, '海の底'); await NS.Store.deleteProject(p.id); return { p }; }, (NS, c) => NS.Store.restoreProject(c.p.id), async (NS, c, r, s) => {
    tidy();
    assert.ok(raw('project:' + c.p.id) || raw('trash:' + c.p.id), `${s.n}回目：作品がなくなった`);
  });
  await everyStop(async (NS) => { const p = await make(NS, '星の王国'); await make(NS, '海の底'); await NS.Store.deleteProject(p.id); return { p }; }, (NS, c) => NS.Store.purgeProject(c.p.id), async (NS, c, r, s) => {
    tidy();
    assert.equal((await NS.Store.listProjects()).length, 1, 'ごみ箱から消した作品が、一覧に戻ることはない');
  });
});

test('ごみ箱の一覧から抜けた作品は、日を数え直してごみ箱に出す（すぐには消えない）', async () => {
  fresh();
  const NS = await newTab();
  const p = await make(NS, '星の王国'); await NS.Store.deleteProject(p.id);
  put('trashProjects', []);
  const r = await NS.Checkup.run();
  assert.deepEqual(codes(r), ['trash-lost']);
  const [row] = await NS.Store.listTrash();
  assert.equal(row.title, '星の王国'); assert.ok(Date.now() - row.deletedAt < 5000);
  assert.equal((await NS.Store.restoreProject(p.id)).chapters[0].body, BODY + '星の王国');
});

test('重なった番号は、あとのほうに新しい番号を付ける。中身と並びは変えない', async () => {
  fresh();
  const NS = await newTab();
  const p = await make(NS, '星の王国');
  const w = val('project:' + p.id);
  const id = w.chapters[0].id;
  w.chapters[1].id = id; w.chapters.push({ id, title: '第三話', body: '三つ目' });
  w.ideas = [{ id: 'i1', body: 'あ' }, { id: 'i1', body: 'い' }, { id: 'i2', body: 'う' }];
  w.entries = [{ id: 'e1', type: 'character', name: 'リオ' }, { id: 'e1', type: 'place', name: '森' }];
  w.timeline = [{ id: 't1', title: '一' }, { id: 't1', title: '二' }, { title: '番号なし' }];
  w.plot.cards = [{ id: 'c1', title: 'A' }, { id: 'c1', title: 'B' }];
  w.maps = [{ id: 'm1', name: '北' }, { id: 'm1', name: '南' }];
  put('project:' + p.id, w);
  const r = await NS.Checkup.run();
  assert.deepEqual(codes(r), ['twins', 'row-wrong'].sort());
  assert.deepEqual(r.fixed.find((x) => x.c === 'twins').n, [['話', 2], ['設定資料', 1], ['年表の出来事', 1], ['アイデア', 1], ['プロットのカード', 1], ['地図', 1]]);
  const q = val('project:' + p.id);
  const strip = (o) => JSON.parse(JSON.stringify(o, (k, v) => (k === 'id' ? undefined : v)));
  assert.deepEqual(strip(q), strip(w), '番号のほかは、同じ');
  assert.equal(q.updatedAt, w.updatedAt, '直した日付にはしない（書いた日のまま）');
  assert.equal(q.chapters[0].id, id, '先のほうは、そのまま');
  [q.chapters, q.ideas, q.entries, q.plot.cards, q.maps].forEach((l) => assert.equal(new Set(l.map((x) => x.id)).size, l.length));
  assert.equal(q.timeline[2].id, undefined);
  assert.deepEqual((await NS.Checkup.run()).fixed, []);
});

test('読めない作品には触れず、題とともに知らせる。ほかの作品の点検は続ける', async () => {
  fresh();
  const NS = await newTab();
  const a = await make(NS, '星の王国'); const b = await make(NS, '海の底'); const c = await make(NS, '雨');
  put('project:' + a.id, 'こわれた文字{');
  for (const bad of [5, 'ただの文字', [1, 2], true, null]) {
    put('project:' + b.id, bad);
    const rows = val('projects').map((x) => (x.id === c.id ? Object.assign({}, x, { title: '前の題' }) : x));
    put('projects', rows);
    const before = shot();
    const r = await NS.Checkup.run();
    assert.deepEqual(asks(r), ['unread', 'unread'], JSON.stringify(bad));
    assert.deepEqual(r.todo.map((x) => x.t).sort(), ['星の王国', '海の底'].sort());
    assert.deepEqual(codes(r), ['row-wrong']);
    same(before, ls, isWork);
    assert.deepEqual(val('projects').map((x) => x.id), [a.id, b.id, c.id], '読めない作品の行も、消さない');
    const w = NS.Checkup.words(r);
    assert.equal(w.head, '1つ直しました。お願いが2つあります');
    assert.ok(w.todo.every((x) => x.go.includes('restore')));
  }
  const r2 = await NS.Checkup.run();
  assert.equal(NS.Checkup.words(r2).head, 'お願いが2つあります', '読めない作品があるのに「直す所はない」と言わない');
});

test('行があるのに中身がどこにもない作品は、行を消さずに知らせる', async () => {
  fresh();
  const NS = await newTab();
  const a = await make(NS, '星の王国'); await make(NS, '海の底');
  ls.delete(PRE + 'project:' + a.id);
  const before = shot();
  const r = await NS.Checkup.run();
  assert.deepEqual([codes(r), asks(r)], [[], ['gone']]);
  assert.equal(r.todo[0].t, '星の王国');
  assert.deepEqual([...shot()], [...before]);
});

test('読めなくなった作品を、いま開いているときは、画面の内容で保存し直す', async () => {
  fresh();
  const NS = await newTab();
  const a = await make(NS, '星の王国');
  let saves = 0;
  NS.App = { project: a, saveState: 'saved', saveNow: async () => { saves++; await NS.Store.saveProject(a); } };
  put('project:' + a.id, 'こわれた文字{');
  // localStorage では、こわれた値は「なし」として読めるので、読めない例外を作る（IndexedDB の NotReadableError と同じ）
  const read = NS.Store.care.read;
  NS.Store.care.read = async (k) => { if (k === 'project:' + a.id && raw(k) === 'こわれた文字{') { const e = new Error('Data lost'); e.name = 'NotReadableError'; throw e; } return read(k); };
  const r = await NS.Checkup.run();
  assert.equal(saves, 1);
  assert.deepEqual([codes(r), asks(r)], [['resaved'], []]);
  assert.equal(val('project:' + a.id).chapters[0].body, BODY + '星の王国');
  // 開いていない作品・食い違いが出ているときは、書かない
  for (const app of [{ project: { id: 'ほか' }, saveNow: async () => { saves++; } }, { project: a, conflict: true, saveNow: async () => { saves++; } }]) {
    put('project:' + a.id, 'こわれた文字{');
    NS.App = app;
    const q = await NS.Checkup.run();
    assert.deepEqual(asks(q), ['unread']); assert.equal(raw('project:' + a.id), 'こわれた文字{');
  }
  assert.equal(saves, 1);
  // 空きメモリが足りないときなどの、次は読めるかもしれない失敗
  NS.App = undefined;
  NS.Store.care.read = async (k) => { if (k === 'project:' + a.id) { const e = new Error('low memory'); e.name = 'UnknownError'; throw e; } return read(k); };
  assert.deepEqual(asks(await NS.Checkup.run()), ['unread-now']);
  // 1回目だけ読めなかったときは、もう一度読んで、何も言わない
  put('project:' + a.id, a); let once = true;
  NS.Store.care.read = async (k) => { if (once && k === 'project:' + a.id) { once = false; const e = new Error('x'); e.name = 'UnknownError'; throw e; } return read(k); };
  const calm = await NS.Checkup.run(); assert.deepEqual([calm.todo, calm.works], [[], 1]);
});

test('ロック中は、何もせずにやめる。外したあとは、暗号化したまま直す', async () => {
  fresh();
  const PW = 'hoshi furu yoru ni kaku monogatari';
  const A = await newTab();
  const a = await make(A, '星の王国'); const b = await make(A, '海の底');
  await A.Store.vault.enable(PW);
  const B = await newTab(); // 開き直した（鍵はない）
  const before = shot();
  await assert.rejects(B.Checkup.run(), (e) => e.code === 'LOCKED');
  assert.deepEqual([...shot()], [...before]);
  // 鍵のあるほうで：一覧から抜けた行を戻す
  const list = await A.Store.get('projects');
  await A.Store.set('projects', list.filter((x) => x.id !== a.id));
  const w = await A.Store.get('project:' + b.id); w.chapters[1].id = w.chapters[0].id; await A.Store.set('project:' + b.id, w);
  const cut = shot();
  const r = await A.Checkup.run();
  assert.deepEqual(codes(r), ['row-lost', 'twins']);
  assert.equal(ls.get(PRE + 'project:' + a.id), cut.get(PRE + 'project:' + a.id), '直さない作品は、書き直さない');
  for (const [k, v] of ls) if (/project|trash/.test(k)) assert.ok(JSON.parse(v).$vault && !/星の王国|海の底|リオ/.test(v), k + ' に平文が残っている');
  assert.deepEqual((await A.Store.listProjects()).map((x) => x.title).sort(), ['星の王国', '海の底'].sort());
  // 値が入れ替えられた・壊れた（暗号が合わない）
  const v = val('project:' + a.id); put('project:' + a.id, Object.assign({}, v, { d: v.d.slice(0, 40) + (v.d[40] === 'A' ? 'B' : 'A') + v.d.slice(41) }));
  const q = await A.Checkup.run(); assert.deepEqual([asks(q), q.todo[0].t], [['unread'], '星の王国']);
});

test('ほかのタブが先に書いたら、点検は書かない（少し前の内容に戻さない）', async () => {
  fresh();
  const A = await newTab(); const B = await newTab();
  const a = await make(A, '星の王国');
  const w = val('project:' + a.id); w.chapters[1].id = w.chapters[0].id; put('project:' + a.id, w);
  // 点検が読んだあと・書く前に、もう1つのタブが書き足して保存した
  const swap = A.Store.care.swap; let done = false;
  A.Store.care.swap = async (k, r, v) => {
    // 作ったときと同じミリ秒に保存すると、一覧の行がどちらの版のものか分からない（まねの環境は速すぎるので、少しだけ待つ）
    if (!done && k.startsWith('project:')) { done = true; await new Promise((ok) => setTimeout(ok, 3)); const p = await B.Store.loadProject(a.id); p.chapters[0].body += 'もう1つのタブで書いた。'; await B.Store.saveProject(p); }
    return swap(k, r, v);
  };
  const r = await A.Checkup.run();
  assert.ok(done); assert.ok(!codes(r).includes('twins'), '直していないのに、直したと言わない');
  assert.ok(val('project:' + a.id).chapters[0].body.endsWith('もう1つのタブで書いた。'));
  A.Store.care.swap = swap;
  assert.deepEqual(codes(await A.Checkup.run()), ['twins']);
  assert.ok(val('project:' + a.id).chapters[0].body.endsWith('もう1つのタブで書いた。'));
});

test('点検のあいだに、作る・消す・書き足すをしても、消した作品が戻ったり、作った作品が消えたりしない', async () => {
  for (const at of ['works', 'list', 'trash', 'write']) {
    for (const what of ['delete', 'new', 'edit', 'purge', 'restore']) {
      fresh();
      const A = await newTab(); const B = await newTab();
      const a = await make(A, '星の王国'); const b = await make(A, '海の底'); const c = await make(A, '雨'); await A.Store.deleteProject(c.id);
      let done = false; let made = null;
      const act = async () => {
        if (what === 'delete') await B.Store.deleteProject(a.id);
        else if (what === 'new') made = await make(B, '新しい作品');
        else if (what === 'edit') { const p = await B.Store.loadProject(b.id); p.title = '海の底・改'; p.chapters[0].body += '足した'; await B.Store.saveProject(p); }
        else if (what === 'purge') await B.Store.purgeProject(c.id);
        else await B.Store.restoreProject(c.id);
      };
      const read = A.Store.care.read; let stage = '';
      A.Store.care.read = async (k) => { const v = await read(k); if (!done && stage === at) { done = true; await act(); } return v; };
      const r = await A.Checkup.run({ onStep: (s) => { stage = s; } });
      A.Store.care.read = read;
      if (!done) await act();
      const name = `${at}・${what}`;
      const again = await A.Checkup.run();
      assert.deepEqual([again.fixed, again.todo], [[], []], name);
      tidy();
      const titles = val('projects').map((x) => x.title).sort();
      const want = { delete: ['海の底'], new: ['星の王国', '海の底', '新しい作品'], edit: ['星の王国', '海の底・改'], purge: ['星の王国', '海の底'], restore: ['星の王国', '海の底', '雨'] }[what];
      assert.deepEqual(titles, want.sort(), name);
      assert.ok(!r.todo.length, name + JSON.stringify(r.todo));
    }
  }
});

test('空きがないときは、何も失わずに、保存できないことを知らせる', async () => {
  fresh();
  const NS = await newTab();
  const a = await make(NS, '星の王国'); await make(NS, '海の底');
  put('projects', val('projects').filter((x) => x.id !== a.id));
  const before = shot();
  full = true;
  const r = await NS.Checkup.run();
  full = false;
  assert.deepEqual([codes(r), asks(r)], [[], ['nowrite']]);
  assert.equal(r.todo[0].full, true);
  assert.deepEqual([...shot()], [...before]);
  assert.match(NS.Checkup.words(r).todo[0].text, /空き/);
  assert.deepEqual(codes(await NS.Checkup.run()), ['row-lost'], '空きができたら、直せる');
});

test('空き・バックアップ・フォルダ・夢筆のファイルの知らせ', async () => {
  fresh();
  const NS = await newTab();
  await make(NS, '星の王国'); await make(NS, '海の底');
  const nav = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  const with_ = (v) => Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { storage: { estimate: v } } });
  try {
    with_(async () => ({ usage: 85, quota: 100 })); assert.deepEqual((await NS.Checkup.run()).todo, [{ c: 'space', n: 85 }]);
    with_(async () => ({ usage: 5, quota: 100 })); assert.deepEqual((await NS.Checkup.run()).todo, []);
    with_(async () => { throw new Error('x'); }); assert.deepEqual((await NS.Checkup.run()).todo, []);
    with_(async () => ({})); assert.deepEqual((await NS.Checkup.run()).todo, []);
  } finally { Object.defineProperty(globalThis, 'navigator', nav); }
  NS.App = { backupDue: (r) => (r.title === '海の底' ? { days: 9 } : null) }; NS.AutoBackup = { state: 'need-permission', folder: '原稿' };
  const r = await NS.Checkup.run();
  assert.deepEqual(r.todo, [{ c: 'backup', n: 1 }, { c: 'folder', t: '原稿' }]);
  assert.equal(NS.Checkup.words(r).head, '直す所は、ありませんでした。お願いが2つあります');
  NS.App = NS.AutoBackup = undefined;
  const f = async (v) => { const x = await NS.Checkup.run({ files: async () => v }); return [x.files, x.fixed, x.todo]; };
  assert.deepEqual(await f({ total: 85, fixed: 0, failed: 0 }), [85, [], []]);
  assert.deepEqual(await f({ total: 85, fixed: 2, failed: 0 }), [85, [{ c: 'files', n: 2 }], []]);
  assert.deepEqual(await f({ total: 85, fixed: 1, failed: 1 }), [85, [{ c: 'files', n: 1 }], [{ c: 'files', n: 1 }]]);
  assert.deepEqual(await f(null), [0, [], []]);
  const boom = await NS.Checkup.run({ files: async () => { throw new Error('x'); } }); assert.deepEqual([boom.files, boom.todo], [0, []]);
});

test('結果の文：どの記録も言葉になり、知らない記録やこわれた記録では、何も出さずに済む', async () => {
  fresh();
  const NS = await newTab(); const C = NS.Checkup;
  const x = { t: '星の王国', n: 2, id: 'p1' };
  Object.keys(C.FIXED).forEach((c) => { const s = C.words({ fixed: [Object.assign({ c }, x, c === 'twins' ? { n: [['話', 2]] } : {})] }).fixed; assert.equal(s.length, 1, c); assert.match(s[0], /。$/); assert.ok(!/undefined|null|NaN|\[object/.test(s[0]), s[0]); });
  Object.keys(C.TODO).forEach((c) => { const s = C.words({ todo: [Object.assign({ c }, x)] }).todo; assert.equal(s.length, 1, c); assert.match(s[0].text, /。$/); assert.ok(!/undefined|null|NaN|\[object/.test(s[0].text), s[0].text); });
  ['resaved', 'twins', 'row-lost', 'trash-lost'].forEach((c) => assert.match(C.words({ fixed: [{ c, n: [] }] }).fixed[0], /題の分からない作品/));
  [null, undefined, 5, 'x', [], {}, { fixed: 'x', todo: 3 }, { fixed: [null, 5, { c: 'なし' }, { c: 'constructor' }, { c: '__proto__' }], todo: [null, { c: 'toString' }] }].forEach((v) => assert.deepEqual(C.words(v), { head: '直す所は、ありませんでした', fixed: [], todo: [] }));
});

test('2つのタブで同時に保存しても、作品の一覧の行は消えない', async () => {
  fresh();
  const A = await newTab(); const B = await newTab();
  const a = await make(A, '星の王国');
  await Promise.all([make(A, '二つ目'), make(B, '三つ目'), make(A, '四つ目'), make(B, '五つ目'), (async () => { a.title = '星の王国・改'; await A.Store.saveProject(a); })()]);
  assert.deepEqual(val('projects').map((x) => x.title).sort(), ['二つ目', '三つ目', '四つ目', '五つ目', '星の王国・改'].sort());
  tidy();
  const ids = val('projects').map((x) => x.id);
  await Promise.all([A.Store.deleteProject(ids[1]), B.Store.deleteProject(ids[2]), make(A, '六つ目'), B.Store.deleteProject(ids[3])]);
  tidy();
  assert.equal(val('projects').length, 3); assert.equal(val('trashProjects').length, 3);
  assert.deepEqual((await A.Checkup.run()).fixed, []);
});

test('でたらめにこわした状態を、たくさん試す：作品とごみ箱の中身は減らず、2度目の点検では直す所がない', async () => {
  let s = 7; const rnd = () => { s = (s * 48271) % 2147483647; return s / 2147483647; }; const pick = (l) => l[Math.floor(rnd() * l.length)];
  for (let round = 0; round < 120; round++) {
    fresh();
    let NS = await newTab();
    const works = []; for (let i = 0; i < 1 + Math.floor(rnd() * 4); i++) works.push(await make(NS, '作品' + i));
    for (let i = 0; i < 6; i++) {
      budget = rnd() < 0.5 ? Math.floor(rnd() * 5) : Infinity;
      const p = pick(works);
      try {
        const w = rnd();
        if (w < 0.3) await NS.Store.deleteProject(p.id); else if (w < 0.5) await NS.Store.restoreProject(p.id); else if (w < 0.6) await NS.Store.purgeProject(p.id);
        else if (w < 0.8) { const q = await NS.Store.loadProject(p.id); if (q) { q.chapters[0].body += '足した'; await NS.Store.saveProject(q); } } else works.push(await make(NS, '作品' + works.length));
      } catch (e) { assert.ok([STOP, 'ごみ箱に見つかりません'].includes(e.message), e.message); }
      budget = Infinity;
      NS = await newTab();
      if (raw('projects') && rnd() < 0.3) { const l = val('projects'); const x = rnd(); if (l.length) put('projects', x < 0.3 ? l.slice(1) : x < 0.6 ? l.concat([l[0]]) : x < 0.8 ? [null, 5, ...l] : l.map((y) => Object.assign({}, y, { chars: 0 }))); }
      if (raw('trashProjects') && rnd() < 0.3) { const l = val('trashProjects'); put('trashProjects', rnd() < 0.5 ? l.slice(1) : l.concat(l)); }
    }
    const before = shot();
    const r = await NS.Checkup.run();
    same(before, ls, isWork);
    assert.deepEqual([...ls.keys()].filter(isWork).sort(), [...before.keys()].filter(isWork).sort());
    assert.ok(r.todo.every((x) => x.c === 'gone'), JSON.stringify(r.todo));
    if (!r.todo.length) tidy();
    assert.deepEqual((await NS.Checkup.run()).fixed, [], '2度目に直す所が残った');
  }
});
