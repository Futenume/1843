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
require('../js/vendor/common-passwords.js'); // アプリと同じく、よく使われるパスワードの一覧を先に読み込む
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

// ───── メールアドレスとパスワードのログイン ─────
const MAIL = 'Taro.Yamada@Example.com';
const LOGIN = { email: MAIL, password: PW };

test('ログイン：メールアドレスの形・そろえ方・一部だけの形', () => {
  assert.equal(Secure.normEmail('  Ｔａｒｏ＠Ｅｘａｍｐｌｅ．ｃｏｍ　'), 'taro@example.com', '全角・大文字・前後の空白をそろえる');
  assert.equal(Secure.checkEmail(MAIL).ok, true);
  assert.equal(Secure.checkEmail(MAIL).email, 'taro.yamada@example.com');
  assert.equal(Secure.checkEmail('taro@gmail. com').email, 'taro@gmail.com', 'スマートフォンの予測変換で入った空白も取る');
  for (const bad of ['', 'taro', 'taro@', '@example.com', 'taro@example', 'taro@@example.com', 'taro@example.c', 'taro@-example.com', 'taro@exa_mple.com', 'a'.repeat(65) + '@example.com']) {
    assert.equal(Secure.checkEmail(bad).ok, false, bad + ' は断る');
  }
  for (const good of ['a@b.jp', 'hanako+novel@mail.example.co.jp', 'yuki_99@sub-domain.example.org', 'taro@例え.jp', 'TARO@EXAMPLE.COM']) {
    assert.equal(Secure.checkEmail(good).ok, true, good + ' は使える');
  }
  assert.equal(Secure.maskEmail('taro@gmail.com'), 't•••@g•••.com');
  assert.equal(Secure.maskEmail(MAIL), 't•••@e•••.com');
  assert.equal(Secure.maskEmail('hanako@mail.example.co.jp'), 'h•••@m•••.jp');
  assert.equal(Secure.maskEmail('nope'), '');
});

test('ログイン：パスワードに、メールアドレスやその一部は使えない（ほかの決まりはこれまでどおり）', () => {
  assert.equal(Secure.checkPassword(PW, { user: MAIL }).ok, true);
  assert.equal(Secure.checkPassword('taro.yamada no himitsu no heya', { user: MAIL }).ok, false, 'メールアドレスの @ の前を含む');
  assert.match(Secure.checkPassword('Taro.Yamada@Example.com 2026 desu', { user: MAIL }).msg, /メールアドレス/);
  assert.equal(Secure.checkPassword('ab kara hajimaru nagai monogatari', { user: 'ab@example.com' }).ok, true, '3文字以下の @ の前だけなら、含んでいても使える');
  assert.equal(Secure.checkPassword('tsuzuri12345678', { user: MAIL }).ok, false, 'よくある・アプリの名前のパスワードは、これまでどおり断る');
});

test('ログイン：メールアドレスとパスワードで鍵を作り、どちらかが違えば開かない。メールアドレスはそのままの形では保存しない', async () => {
  ls.clear();
  const A = newTab();
  await A.init();
  await A.set('project:p1', { id: 'p1', body: 'ログインで守る作品' });
  await A.vault.enable(LOGIN);
  assert.deepEqual(A.vault.login, { type: 'email', hint: 't•••@e•••.com' });
  const meta = JSON.parse(raw('vault'));
  assert.deepEqual(meta.login, { type: 'email', hint: 't•••@e•••.com' });
  const everything = [...ls.values()].join('\n').toLowerCase();
  assert.ok(!everything.includes('taro') && !everything.includes('yamada') && !everything.includes('example') && !everything.includes('hoshi'), 'メールアドレス・パスワードは、そのままの形でどこにも残らない');
  assert.ok(!raw('project:p1').includes('ログインで守る'));
  // 開き直す（別のタブ）
  const B = newTab();
  await B.init();
  assert.equal(B.vault.locked, true);
  assert.deepEqual(B.vault.login, { type: 'email', hint: 't•••@e•••.com' });
  const wrongMail = await B.vault.unlock({ email: 'jiro@example.com', password: PW }).catch((e) => e);
  const wrongPw = await B.vault.unlock({ email: MAIL, password: PW2 }).catch((e) => e);
  assert.equal(wrongMail.code, 'WRONG_PASSWORD');
  assert.equal(wrongPw.code, 'WRONG_PASSWORD');
  assert.equal(wrongMail.message, 'メールアドレスかパスワードが違います', 'どちらが違うのかは言わない');
  assert.equal(wrongPw.message, wrongMail.message, 'メールアドレスが違うときも、パスワードが違うときも、同じ知らせ');
  assert.equal(await code(B.vault.unlock(PW)), 'LOGIN_CHANGED', 'パスワードだけでは開かない（ログインのしかたが違う）');
  assert.equal(B.vault.locked, true);
  // 大文字・小文字、全角、前後の空白の違いでは開けなくならない
  await B.vault.unlock({ email: '  ＴＡＲＯ.yamada＠example.COM ', password: PW });
  assert.equal(B.vault.unlocked, true);
  assert.equal((await B.get('project:p1')).body, 'ログインで守る作品');
});

test('ログイン：パスワードだけのロックからメールアドレスのログインへ変える・メールアドレスを変える・やめる', async () => {
  ls.clear();
  const A = newTab();
  await A.init();
  await A.set('project:p1', { id: 'p1', body: '前からの作品' });
  await A.vault.enable(PW);
  const id = A.vault.id;
  const box = await A.vault.sealText('apikey', 'sk-ant-api03-' + 'Q7w_'.repeat(23) + 'Zx9K');
  const seen = [];
  const B = newTab();
  await B.init();
  B.vault.listen((what) => seen.push(what));
  await B.vault.unlock(PW);
  // パスワードだけ → メールアドレスのログイン（作品は暗号化し直さない：鍵は同じ）
  assert.equal(await code(A.vault.changePassword('machigai no pasuwaado', LOGIN)), 'WRONG_PASSWORD');
  assert.equal(A.vault.login, null);
  await A.vault.changePassword(PW, LOGIN);
  assert.deepEqual(A.vault.login, { type: 'email', hint: 't•••@e•••.com' });
  assert.equal(A.vault.id, id, 'ロックの見分けはそのまま（作品・APIキーはそのまま開ける）');
  assert.ok(raw('project:p1') && !raw('project:p1').includes('前からの作品'));
  // ほかのタブ：読み直すと「ログインのしかたが変わった」と知らせる（ロックの画面の欄を出し直すため）。開けた鍵はそのまま使える
  await B.vault.refresh();
  assert.ok(seen.includes('login'));
  assert.deepEqual(B.vault.login, { type: 'email', hint: 't•••@e•••.com' });
  assert.equal((await B.get('project:p1')).body, '前からの作品');
  assert.equal(await B.vault.openText('apikey', box), 'sk-ant-api03-' + 'Q7w_'.repeat(23) + 'Zx9K');
  // 前のパスワードだけでは、もう開かない
  const C = newTab();
  await C.init();
  assert.equal(await code(C.vault.unlock(PW)), 'LOGIN_CHANGED');
  await C.vault.unlock(LOGIN);
  // メールアドレスを変える（パスワードは同じ）
  const NEW = { email: 'hanako@mail.example.jp', password: PW };
  await C.vault.changePassword(LOGIN, NEW);
  assert.deepEqual(C.vault.login, { type: 'email', hint: 'h•••@m•••.jp' });
  const D = newTab();
  await D.init();
  assert.equal(await code(D.vault.unlock(LOGIN)), 'WRONG_PASSWORD', '前のメールアドレスでは開かない');
  await D.vault.unlock(NEW);
  assert.equal((await D.get('project:p1')).body, '前からの作品');
  // やめる：メールアドレスとパスワードを入れて、すべて元に戻す
  assert.equal(await code(D.vault.disable({ email: NEW.email, password: PW2 })), 'WRONG_PASSWORD');
  await D.vault.disable(NEW);
  assert.equal(D.vault.on, false);
  assert.equal(raw('vault'), undefined);
  assert.ok(raw('project:p1').includes('前からの作品'));
});

test('ログイン：メールアドレスのログインから、同じパスワードだけのロックに変える（作品もAPIキーもそのまま・メールアドレスの一部も残さない）', async () => {
  ls.clear();
  const KEY = 'sk-ant-api03-' + 'Q7w_'.repeat(23) + 'Zx9K';
  const A = newTab();
  await A.init();
  await A.set('project:p1', { id: 'p1', body: 'メールアドレスありで書いた作品' });
  await A.vault.enable(LOGIN);
  const id = A.vault.id;
  const box = await A.vault.sealText('apikey', KEY);
  const work = raw('project:p1');
  const seen = [];
  const B = newTab();
  await B.init();
  B.vault.listen((what) => seen.push(what));
  await B.vault.unlock(LOGIN);
  // 違うパスワードでは変わらない
  assert.equal(await code(A.vault.changePassword({ email: LOGIN.email, password: PW2 }, PW2)), 'WRONG_PASSWORD');
  assert.equal(A.vault.login.type, 'email');
  await A.vault.changePassword(LOGIN, LOGIN.password);
  assert.equal(A.vault.login, null, 'パスワードだけのロックになる');
  assert.equal(A.vault.id, id);
  assert.equal(raw('project:p1'), work, '作品は書き換えない（鍵を包み直すだけ）');
  assert.ok(!/•|taro|yamada|example/i.test(raw('vault')), 'メールアドレスの一部も、ロックの情報に残らない');
  // ほかのタブ：開けた鍵はそのまま使え、ログインのしかたが変わったことを知る
  await B.vault.refresh();
  assert.ok(seen.includes('login'));
  assert.equal(B.vault.login, null);
  assert.equal((await B.get('project:p1')).body, 'メールアドレスありで書いた作品');
  assert.equal(await B.vault.openText('apikey', box), KEY);
  // 開き直す：メールアドレスを入れても開かず（しかたが違うと知らせる）、パスワードだけで開く
  const C = newTab();
  await C.init();
  assert.equal(await code(C.vault.unlock(LOGIN)), 'LOGIN_CHANGED');
  await C.vault.unlock(LOGIN.password);
  assert.equal((await C.get('project:p1')).body, 'メールアドレスありで書いた作品');
  assert.equal(await C.vault.openText('apikey', box), KEY);
});

test('ログイン：壊れた・新しすぎるログインの情報は開かない', async () => {
  const made = await Secure.vault.create(LOGIN);
  assert.equal(made.meta.login.type, 'email');
  await Secure.vault.open(made.meta, LOGIN);
  assert.equal(await code(Secure.vault.open({ ...made.meta, login: { type: 'passkey' } }, LOGIN)), 'BAD_FORMAT');
  assert.match(await Secure.vault.open({ ...made.meta, login: { type: 'passkey' } }, LOGIN).catch((e) => e.message), /新しい形式/);
  assert.equal(await code(Secure.vault.open({ ...made.meta, login: 'email' }, LOGIN)), 'BAD_FORMAT');
  assert.equal(await code(Secure.vault.open({ ...made.meta, login: { type: 'email', hint: 5 } }, LOGIN)), 'BAD_FORMAT');
  // ログインの印を消しても、パスワードだけでは開かない（鍵の材料にメールアドレスが入っている）
  const { login, ...noLogin } = made.meta;
  assert.equal(login.hint, 't•••@e•••.com');
  assert.equal(await code(Secure.vault.open(noLogin, PW)), 'WRONG_PASSWORD');
});
