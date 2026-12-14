// アプリのロック（作品データの暗号化）のテスト。Node.js だけで動く。
//   node --test tests/vault.test.js
// js/store.js を、IndexedDB のない環境（localStorage を使う形）で読み込んで確かめる。
// 2回読み込むと、同じ保存場所を使う「2つのタブ」の代わりになる。
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

// ───── ブラウザの代わり（localStorage だけ） ─────
const ls = new Map();
globalThis.window = globalThis;
globalThis.localStorage = {
  getItem: (k) => (ls.has(k) ? ls.get(k) : null),
  setItem: (k, v) => { ls.set(k, String(v)); },
  removeItem: (k) => { ls.delete(k); },
  key: (i) => [...ls.keys()][i] ?? null,
  get length() { return ls.size; },
};
require('../js/secure.js');
const Secure = globalThis.Tsuzuri.Secure;
const STORE = path.join(__dirname, '..', 'js', 'store.js');
/** store.js をもう一度読み込んで、別のタブの Store を作る */
function newTab() {
  delete require.cache[require.resolve(STORE)];
  globalThis.Tsuzuri = { Secure };
  require(STORE);
  return globalThis.Tsuzuri.Store;
}
const PW = 'hoshi furu yoru ni kaku monogatari';
const PW2 = 'atarashii pasuwaado ni kaeta yo';
const raw = (k) => ls.get('tsuzuri.kv.' + k);
const code = async (p) => { try { await p; return 'ok'; } catch (e) { return e.code || e.message; } };

test('アプリのロック：かけると、保存してある作品はすべて暗号化され、中身が読めない', async () => {
  ls.clear();
  const A = newTab();
  assert.equal(await A.init(), 'ls');
  assert.equal(A.vault.on, false);
  assert.equal(A.vault.available, true);
  await A.set('projects', [{ id: 'p1', title: '王都の物語' }]);
  await A.set('project:p1', { id: 'p1', title: '王都の物語', chapters: [{ body: 'セレナは剣を抜いた。' }] });
  await A.set('autoBackupLock', { note: 'plain-key' });
  assert.ok(raw('project:p1').includes('セレナ'));
  await A.vault.enable(PW);
  assert.equal(A.vault.on, true);
  assert.equal(A.vault.unlocked, true);
  for (const [k, v] of ls) {
    if (!k.startsWith('tsuzuri.kv.')) continue;
    assert.ok(!v.includes('セレナ') && !v.includes('王都'), k + ' に平文が残っている');
  }
  assert.ok(JSON.parse(raw('project:p1')).$vault, '作品は暗号化した形');
  assert.equal(JSON.parse(raw('autoBackupLock')).note, 'plain-key', '自動バックアップの鍵などは、そのまま');
  assert.equal(JSON.parse(raw('vault')).format, 'tsuzuri-vault');
  // 読み書きは、これまでどおり
  assert.equal((await A.get('project:p1')).chapters[0].body, 'セレナは剣を抜いた。');
  await A.set('project:p1', { id: 'p1', title: '王都の物語', chapters: [{ body: '書き足した。' }] });
  assert.ok(!raw('project:p1').includes('書き足した'));
  assert.equal((await A.get('project:p1')).chapters[0].body, '書き足した。');
});

test('アプリのロック：書き換えたもの・入れ替えたものは開かない', async () => {
  const A = newTab();
  await A.init();
  await A.vault.unlock(PW);
  const rec = JSON.parse(raw('project:p1'));
  const d = rec.d;
  ls.set('tsuzuri.kv.project:p1', JSON.stringify(Object.assign({}, rec, { d: (d[5] === 'A' ? d.slice(0, 5) + 'B' : d.slice(0, 5) + 'A') + d.slice(6) })));
  assert.equal(await code(A.get('project:p1')), 'TAMPERED');
  // 一覧の暗号文を作品の場所へ入れ替える（AAD に保存の名前が入っているので見破る）
  ls.set('tsuzuri.kv.project:p1', raw('projects'));
  assert.equal(await code(A.get('project:p1')), 'TAMPERED');
  await A.set('project:p1', { id: 'p1', title: '王都の物語', chapters: [{ body: '戻した。' }] });
  assert.equal((await A.get('project:p1')).chapters[0].body, '戻した。');
});

test('アプリのロック：開き直すとロック中。違うパスワードでは開かず、読み書きもできない', async () => {
  const A = newTab();
  await A.init();
  assert.equal(A.vault.locked, true);
  assert.equal(await code(A.get('project:p1')), 'LOCKED');
  assert.equal(await code(A.set('project:p1', { id: 'p1', body: 'ロック中に書いた' })), 'LOCKED');
  assert.ok(!raw('project:p1').includes('ロック中に書いた'), 'ロック中に平文を書かない');
  assert.equal(await code(A.vault.unlock('chigau pasuwaado desu')), 'WRONG_PASSWORD');
  assert.equal(A.vault.locked, true);
  await A.vault.unlock(PW);
  assert.equal(A.vault.unlocked, true);
  assert.equal((await A.get('project:p1')).chapters[0].body, '戻した。');
  // lock() で鍵を捨てる
  A.vault.lock();
  assert.equal(await code(A.get('projects')), 'LOCKED');
});

test('アプリのロック：ほかのタブでかけたら、こちらのタブも平文で書かない（ロックを外せば続けられる）', async () => {
  ls.clear();
  const B = newTab();
  await B.init();
  await B.set('project:p2', { id: 'p2', body: 'タブBの作品' });
  const A = newTab();
  await A.init();
  await A.vault.enable(PW);
  // B はまだロックがかかったことを知らないが、書く前に読み直す
  assert.equal(await code(B.set('project:p2', { id: 'p2', body: 'タブBで書き足した' })), 'LOCKED');
  assert.ok(!raw('project:p2').includes('書き足した'));
  assert.equal(B.vault.locked, true);
  await B.vault.unlock(PW);
  await B.set('project:p2', { id: 'p2', body: 'タブBで書き足した' });
  assert.ok(!raw('project:p2').includes('書き足した'));
  assert.equal((await A.get('project:p2')).body, 'タブBで書き足した');
  // A でパスワードを変えても、B は開けた鍵のまま続けられる
  await A.vault.changePassword(PW, PW2);
  await B.set('project:p2', { id: 'p2', body: 'パスワードを変えたあと' });
  assert.equal((await A.get('project:p2')).body, 'パスワードを変えたあと');
  // A でロックをやめたら、B も平文で書く（読める）
  await A.vault.disable(PW2);
  await B.set('project:p3', { id: 'p3', body: 'やめたあと' });
  assert.ok(raw('project:p3').includes('やめたあと'));
  assert.equal(B.vault.on, false);
});

test('アプリのロック：パスワードを変える・やめる・途中で止まった分の暗号化・忘れたときの消去', async () => {
  ls.clear();
  const A = newTab();
  await A.init();
  await A.set('project:p1', { id: 'p1', body: '最初の作品' });
  await A.vault.enable(PW);
  assert.equal(await code(A.vault.changePassword('machigai no pasuwaado', PW2)), 'WRONG_PASSWORD');
  await A.vault.changePassword(PW, PW2);
  const T = newTab();
  await T.init();
  assert.equal(await code(T.vault.unlock(PW)), 'WRONG_PASSWORD', '前のパスワードでは開かない');
  await T.vault.unlock(PW2);
  assert.equal((await T.get('project:p1')).body, '最初の作品');
  // 途中で止まって平文のまま残った値は、次にロックを外したときに暗号化する
  ls.set('tsuzuri.kv.trash:p9', JSON.stringify({ id: 'p9', body: '残っていた平文' }));
  const U = newTab();
  await U.init();
  await U.vault.unlock(PW2);
  assert.ok(!raw('trash:p9').includes('残っていた平文'));
  assert.equal((await U.get('trash:p9')).body, '残っていた平文');
  // やめる：すべて元に戻してから、ロックの情報を消す
  assert.equal(await code(U.vault.disable(PW)), 'WRONG_PASSWORD');
  assert.equal(U.vault.on, true);
  await U.vault.disable(PW2);
  assert.equal(U.vault.on, false);
  assert.equal(raw('vault'), undefined);
  assert.ok(raw('project:p1').includes('最初の作品') && raw('trash:p9').includes('残っていた平文'));
  // 忘れたとき：消す（自動バックアップのフォルダの指定は残す）
  await U.vault.enable(PW);
  await U.set('autoBackupDir', { name: 'backup-folder' });
  await U.vault.reset();
  assert.deepEqual([...ls.keys()].filter((k) => k.startsWith('tsuzuri.kv.')).sort(), ['tsuzuri.kv.autoBackupDir']);
  assert.equal(U.vault.on, false);
});

test('アプリのロックで守る短い文字（AI の APIキー）：同じ鍵で開け、名前の違い・書き換え・ロックのかけ直しでは開かない', async () => {
  ls.clear();
  const A = newTab();
  await A.init();
  assert.equal(await code(A.vault.sealText('apikey', 'x')), 'LOCKED', 'ロックをかけていないときは暗号化しない');
  await A.vault.enable(PW);
  const KEY = 'sk-ant-api03-' + 'Q7w_'.repeat(23) + 'Zx9K';
  const box = await A.vault.sealText('apikey', KEY);
  assert.ok(Secure.vault.isSealed(box) && typeof box.d === 'string' && !JSON.stringify(box).includes('Q7w_'), '文字（base64）の形で、キーは読めない');
  assert.equal(box.$vault, A.vault.id);
  assert.equal(await A.vault.openText('apikey', box), KEY);
  assert.equal(await code(A.vault.openText('other', box)), 'TAMPERED', '別の名前では開かない（作品の保存の名前とも区別する）');
  assert.equal(await code(A.vault.openText('apikey', { ...box, d: box.d.slice(0, -4) + (box.d.endsWith('AAA=') ? 'BBB=' : 'AAA=') })), 'TAMPERED', '書き換えたものは開かない');
  // 開き直すと、ロックを外すまで開けない。外せば、パスワードを変えても開ける（鍵は同じ）
  const B = newTab();
  await B.init();
  assert.equal(await code(B.vault.openText('apikey', box)), 'LOCKED');
  await B.vault.unlock(PW);
  await B.vault.changePassword(PW, PW2);
  assert.equal(await B.vault.openText('apikey', box), KEY);
  // やめた・かけ直したあとは開けない（別のロックの鍵では、試しもしない）
  await B.vault.disable(PW2);
  assert.equal(await code(B.vault.openText('apikey', box)), 'NO_VAULT');
  await B.vault.enable(PW);
  assert.notEqual(B.vault.id, box.$vault);
  assert.equal(await code(B.vault.openText('apikey', box)), 'OTHER_VAULT');
});

test('打ち間違いの待ち時間：5回目から待たせ、だんだん長くする。正しく入れたら消える', () => {
  const th = Secure.throttle('test');
  th.clear();
  for (let i = 0; i < 4; i++) th.fail();
  assert.equal(th.wait(), 0);
  th.fail();
  assert.ok(th.wait() > 25000 && th.wait() <= 30000);
  th.fail();
  assert.ok(th.wait() > 55000 && th.wait() <= 60000);
  // 時計を戻されても、待ち時間はそれ以上長くならない
  ls.set('tsuzuri.fails.test', JSON.stringify({ n: 9, at: Date.now() + 365 * 86400000 }));
  assert.ok(th.wait() <= 900000);
  th.clear();
  assert.equal(th.wait(), 0);
  assert.equal(Secure.fmtWait(25000), '25秒');
  assert.equal(Secure.fmtWait(150000), '3分');
});
