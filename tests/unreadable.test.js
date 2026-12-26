'use strict';
// 端末の中で作品が1つ読めなくなったとき（js/store.js）：ほかの作品・ロック・バックアップからの読み込みが、いつもどおり動くこと
//   node --test tests/unreadable.test.js
// ブラウザの保存場所（IndexedDB）の代わりを作り、決めた名前を読むと、Chrome と同じ名前の失敗を返す。
// 本物の Chromium で保存ファイルを消したときの動きは、tests/e2e-maintenance.js で確かめる
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

// ───── ブラウザの代わり ─────
const data = new Map(); // 保存してある値
const bad = new Map(); // 読むと失敗する名前 → 失敗の名前
function transaction() {
  const t = { error: null };
  const jobs = [];
  let ended = false;
  const ask = (fn) => {
    const r = {};
    jobs.push(() => {
      try { r.result = fn(); } catch (e) { r.error = e; ended = true; if (t.onerror) t.onerror({ target: r }); return; }
      if (r.onsuccess) r.onsuccess({ target: r });
    });
    return r;
  };
  setImmediate(() => { while (jobs.length && !ended) jobs.shift()(); if (!ended && t.oncomplete) t.oncomplete(); });
  t.objectStore = () => ({
    get: (k) => ask(() => { if (bad.has(k)) throw Object.assign(new Error('Data lost'), { name: bad.get(k) }); return data.has(k) ? structuredClone(data.get(k)) : undefined; }),
    put: (v, k) => ask(() => { data.set(k, structuredClone(v)); bad.delete(k); return k; }),
    delete: (k) => ask(() => { data.delete(k); bad.delete(k); }),
    getAllKeys: () => ask(() => [...data.keys()].sort()),
  });
  return t;
}
globalThis.window = globalThis;
globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {}, key: () => null, length: 0 };
globalThis.indexedDB = { open() { const req = {}; setImmediate(() => { req.result = { transaction }; req.onsuccess(); }); return req; } };
require('../js/vendor/common-passwords.js');
require('../js/secure.js');
const Secure = globalThis.Tsuzuri.Secure;
let seq = 0;
const MODS = ['textstats', 'worldrules', 'timeline', 'people', 'store', 'checkup'].map((f) => path.join(__dirname, '..', 'js', f + '.js'));
async function newTab() {
  MODS.forEach((f) => { delete require.cache[require.resolve(f)]; });
  const NS = globalThis.Tsuzuri = { Secure, UI: { uid: (k) => `${k || 'id'}n${++seq}` } };
  MODS.forEach((f) => require(f));
  assert.equal(await NS.Store.init(), 'idb');
  return NS;
}
/** 作品を3つ作る。戻り値は、その番号 */
async function three() {
  data.clear(); bad.clear();
  const NS = await newTab();
  const ids = [];
  for (const t of ['星の王国', '海の底', '雨の町']) { const p = NS.Store.newProject(t); p.chapters[0].body = '　空を見た。' + t; await NS.Store.saveProject(p); ids.push(p.id); }
  return { NS, S: NS.Store, ids };
}
const bodyOf = async (S, id) => (await S.loadProject(id)).chapters[0].body;
const names = async (S) => (await S.listProjects()).map((x) => x.title).sort();
const PW = 'hoshi furu yoru ni kaku monogatari';
const quiet = console.warn;
test.beforeEach(() => { console.warn = () => {}; });
test.afterEach(() => { console.warn = quiet; });

test('もう読めないか、いまだけ読めないかを、ブラウザの失敗の名前で見分ける', async () => {
  const { S, ids } = await three();
  const [a, b] = ids;
  assert.equal(await S.isGone(a), false, '読める作品');
  for (const [name, gone, kind] of [['NotReadableError', true, 'lost'], ['NotFoundError', true, 'lost'], ['UnknownError', false, 'later'], ['DataError', false, 'later'], ['Error', false, '']]) {
    bad.set('project:' + a, name);
    assert.equal(await S.isGone(a), gone, name);
    assert.equal(await S.loadProject(a).then(() => 'ok', (e) => S.trouble(e)), kind, name);
  }
  data.delete('project:' + b);
  assert.equal(await S.isGone(b), true, '一覧にだけ残っている作品');
});

test('一覧から外せるのは、中身がもうない作品だけ。ほかの作品には触れない', async () => {
  const { S, ids } = await three();
  const [a, b, c] = ids;
  assert.equal(await S.dropGone(a), false);
  bad.set('project:' + a, 'UnknownError');
  assert.equal(await S.dropGone(a), false, 'いまだけ読めない作品は、外さない');
  assert.ok(data.has('project:' + a));
  assert.equal((await S.listProjects()).length, 3);
  bad.set('project:' + a, 'NotReadableError');
  await assert.rejects(S.deleteProject(a), (e) => S.trouble(e) === 'lost', 'ごみ箱へは移せない');
  assert.ok(data.has('project:' + a) && (await S.listProjects()).length === 3, '移せなかったときは、何も消えない');
  const before = structuredClone([data.get('project:' + b), data.get('project:' + c)]);
  assert.equal(await S.dropGone(a), true);
  assert.deepEqual(await names(S), ['海の底', '雨の町'].sort());
  assert.deepEqual([data.get('project:' + b), data.get('project:' + c)], before);
  assert.deepEqual(await S.listTrash(), []);
});

test('バックアップから読み込む：もう読めない作品は、元の場所に戻る。読める作品・いまだけ読めない作品は、別の作品として足す', async () => {
  const { S, ids } = await three();
  const [a, b, c] = ids;
  const file = JSON.parse(JSON.stringify(await Promise.all(ids.map((id) => S.loadProject(id)))));
  bad.set('project:' + a, 'NotReadableError');
  bad.set('project:' + b, 'UnknownError');
  for (const p of file) await S.importProject(p);
  assert.deepEqual(await names(S), ['星の王国', '海の底', '海の底（読み込み）', '雨の町', '雨の町（読み込み）'].sort());
  assert.equal(await bodyOf(S, a), '　空を見た。星の王国');
  assert.equal(await bodyOf(S, c), '　空を見た。雨の町');
  bad.clear();
  assert.equal(await bodyOf(S, b), '　空を見た。海の底', 'いまだけ読めなかった作品は、そのまま残っている');
});

test('ごみ箱から戻す：一覧に残った、中身のない行と重なるときは、元の番号で戻る', async () => {
  const { S, ids } = await three();
  const p = await S.loadProject(ids[0]);
  await S.deleteProject(ids[0]);
  await S.care.amend('projects', (list) => list.concat([S.metaOf(p)]));
  const back = await S.restoreProject(ids[0]);
  assert.deepEqual([back.id, back.title], [ids[0], '星の王国']);
  assert.equal((await S.listProjects()).length, 3);
});

test('読めない作品があっても、ロックをかけられ、ほかの作品はすべて暗号化される。やめることもできる', async () => {
  const { S, ids } = await three();
  const lost = [...ids].sort()[0]; // 番号の順で先に来る作品を壊す（あとの作品まで進むことを確かめる）
  bad.set('project:' + lost, 'NotReadableError');
  await S.vault.enable(PW);
  const left = ids.filter((x) => x !== lost);
  for (const id of left) assert.ok(data.get('project:' + id).$vault, '読める形のまま残っている');
  assert.ok(data.get('projects').$vault);
  const B = (await newTab()).Store;
  assert.equal(B.vault.locked, true);
  await B.vault.unlock(PW);
  for (const id of left) assert.ok((await bodyOf(B, id)).startsWith('　空を見た。'));
  await B.vault.disable(PW);
  assert.equal(B.vault.on, false);
  for (const id of left) assert.ok(data.get('project:' + id).chapters);
  assert.equal((await B.listProjects()).length, 3, '読めない作品の行も、残っている');
});

test('いまだけ読めない作品があるとき：ロックをかけると、失敗を知らせる。ほかの作品は暗号化され、残りは次に開けたときに暗号化される', async () => {
  const { S, ids } = await three();
  const late = [...ids].sort()[0];
  bad.set('project:' + late, 'UnknownError');
  await assert.rejects(S.vault.enable(PW), (e) => e.name === 'UnknownError');
  for (const id of ids) assert.equal(!!data.get('project:' + id).$vault, id !== late);
  // やめるときは、1つでも戻せない作品があれば、ロックを残す（鍵を消すと、暗号化した作品が開けなくなるため）
  await assert.rejects(S.vault.disable(PW));
  assert.ok(data.has('vault'));
  bad.clear();
  const B = (await newTab()).Store;
  await B.vault.unlock(PW);
  for (const id of ids) assert.ok(data.get('project:' + id).$vault);
  assert.equal(await bodyOf(B, late), '　空を見た。' + (await B.listProjects()).find((x) => x.id === late).title);
});

test('起動に失敗したときの書き出し：読めた作品だけを渡し、読めなかった数を知らせる', async () => {
  const { S, ids } = await three();
  bad.set('project:' + ids[1], 'NotReadableError');
  const all = await S.rawProjects();
  assert.deepEqual([all.length, all.missed], [2, 1]);
  assert.ok(!JSON.stringify({ projects: all }).includes('missed'), 'バックアップのファイルには、数を書かない');
});

test('点検：もう読めない作品と、いまだけ読めない作品を分けて知らせる。何も書き換えない', async () => {
  const { NS, S, ids } = await three();
  bad.set('project:' + ids[0], 'NotReadableError');
  bad.set('project:' + ids[1], 'UnknownError');
  const before = structuredClone([...data]);
  const r = await NS.Checkup.run();
  assert.deepEqual(r.todo.map((x) => [x.c, x.t]).sort(), [['unread', '星の王国'], ['unread-now', '海の底']].sort());
  assert.deepEqual([r.works, r.fixed], [1, []]);
  assert.deepEqual([...data], before);
  assert.equal((await S.listProjects()).length, 3);
});
