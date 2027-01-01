// 創作辞典の「あとから読み込む辞典」と、辞書のデータを消すボタンのテスト
// （node --test tests/dictpacks.test.js）
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');

globalThis.location = { href: 'https://example.invalid/app/', protocol: 'https:' };
require('../js/dictdata.js');
require('../js/dictpacks.js');
const NS = globalThis.Tsuzuri;
const PK = NS.DictPacks;

/** 本物の代わりの Cache Storage。store は { 保存の名前: { アドレス: 中身 } } */
function fakeCaches(store) {
  const one = (n) => {
    store[n] = store[n] || {};
    const url = (req) => (typeof req === 'string' ? req : req.url);
    return {
      keys: async () => Object.keys(store[n]).map((u) => ({ url: u })),
      match: async (req) => (url(req) in store[n] ? new Response(store[n][url(req)]) : undefined),
      put: async (req, res) => { store[n][url(req)] = await res.text(); },
      delete: async (req) => { const had = url(req) in store[n]; delete store[n][url(req)]; return had; },
    };
  };
  return {
    has: async (n) => Object.prototype.hasOwnProperty.call(store, n),
    delete: async (n) => { const had = n in store; delete store[n]; return had; },
    open: async (n) => one(n),
    keys: async () => Object.keys(store),
  };
}

test('辞典の一覧は、名前も説明もそろっている', () => {
  assert.ok(PK.PACKS.length >= 3);
  PK.PACKS.forEach((p) => {
    assert.ok(p.id && p.label && p.about, p.id);
    assert.match(p.file, /^dict\/[a-z]+\.json$/);
  });
});

test('辞典のファイルは、どれも本当にあって、中身が読める', () => {
  PK.PACKS.forEach((p) => {
    const file = path.join(ROOT, p.file);
    assert.ok(fs.existsSync(file), p.file + ' がありません');
    const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
    const items = PK.clean(raw);
    assert.ok(items.length >= 1, p.file + ' が空です');
    items.forEach((it) => {
      assert.ok(it.w, p.file + ' に見出しのない項目があります');
      assert.ok(it.m, p.file + '：' + it.w + ' に説明がありません');
      assert.ok(it.src.length >= 1, p.file + '：' + it.w + ' に見た資料がありません');
      it.src.forEach((s) => assert.ok(s.t, p.file + '：' + it.w + ' の資料に名前がありません'));
    });
  });
});

test('辞典の中身は、形のおかしいものを入れない', () => {
  const got = PK.clean([
    { w: '自転車', r: 'じてんしゃ', m: '乗り物', steps: ['あ', 3], src: [{ t: '資料', u: 'https://example.com/a' }] },
    { w: '', m: '見出しがない' },
    'ただの文字列',
    null,
    { w: '危ないの', src: [{ t: 'わな', u: 'javascript:alert(1)' }, { t: 'ただの名前' }] },
  ]);
  assert.equal(got.length, 2);
  assert.deepEqual(got.find((x) => x.w === '自転車').steps, ['あ']);
  const bad = got.find((x) => x.w === '危ないの');
  assert.equal(bad.src.length, 2);
  assert.equal(bad.src[0].u, '', 'https でないアドレスは、空にします');
  assert.equal(bad.src[1].t, 'ただの名前');
});

test('辞書のデータかどうかを、正しく見分ける', () => {
  assert.equal(PK.isDictUrl('https://example.invalid/app/dict/origins.json'), true);
  assert.equal(PK.isDictUrl('https://example.invalid/app/dict/legends.json?v=abc'), true);
  // 地図と言葉のデータは、辞書ではない（消してはいけない）
  assert.equal(PK.isDictUrl('https://example.invalid/app/data/realmap.bin'), false);
  assert.equal(PK.isDictUrl('https://example.invalid/app/data/words.bin?v=abc'), false);
  assert.equal(PK.isDictUrl('https://example.invalid/app/index.html'), false);
  assert.equal(PK.isDictUrl('ばななです'), false);
});

test('大きさは、読みやすい形になる', () => {
  assert.equal(PK.size(0), '0 バイト');
  assert.equal(PK.size(900), '900 バイト');
  assert.equal(PK.size(2048), '2.0 KB');
  assert.equal(PK.size(300 * 1024), '300 KB');
  assert.equal(PK.size(3 * 1024 * 1024), '3.0 MB');
});

test('辞書のデータを消すと、辞書の分だけが消える', async () => {
  const store = {
    'tsuzuri-data': {
      'https://example.invalid/app/dict/origins.json?v=1': '[{"w":"紙"}]',
      'https://example.invalid/app/dict/legends.json?v=1': '[{"w":"竜"}]',
      'https://example.invalid/app/data/realmap.bin': 'ちずのデータ',
      'https://example.invalid/app/data/words.bin': 'ことばのデータ',
    },
    'tsuzuri-dict-net': { 'https://example.invalid/app/dict-net/%E7%AB%9C': '{"wp":null}' },
    'tsuzuri-app-abc': { 'https://example.invalid/app/index.html': '<html>' },
  };
  globalThis.caches = fakeCaches(store);

  const before = await PK.usage();
  assert.equal(before.files, 3, '辞書のデータは3つ（辞典2つ＋ネット辞書1つ）');
  assert.ok(before.bytes > 0);

  const got = await PK.clearCache();
  assert.equal(got.files, 3);
  assert.equal(got.kept, 2, '地図と言葉のデータは残す');

  // 辞書の分だけが消えている
  assert.deepEqual(Object.keys(store['tsuzuri-data']).sort(), [
    'https://example.invalid/app/data/realmap.bin',
    'https://example.invalid/app/data/words.bin',
  ]);
  // ネット辞書の保存は、まるごとなくなる
  assert.equal('tsuzuri-dict-net' in store, false);
  // 夢筆そのもの（アプリのファイル）には触れない
  assert.deepEqual(Object.keys(store['tsuzuri-app-abc']), ['https://example.invalid/app/index.html']);

  const after = await PK.usage();
  assert.equal(after.files, 0);
  assert.equal(after.bytes, 0);
  delete globalThis.caches;
});

test('何回消しても、何も壊れない', async () => {
  const store = { 'tsuzuri-data': { 'https://example.invalid/app/data/words.bin': 'ことば' } };
  globalThis.caches = fakeCaches(store);
  for (let i = 0; i < 5; i++) {
    const got = await PK.clearCache();
    assert.equal(got.files, 0, i + '回目');
    assert.equal(got.kept, 1, i + '回目');
  }
  assert.deepEqual(Object.keys(store['tsuzuri-data']), ['https://example.invalid/app/data/words.bin']);
  delete globalThis.caches;
});

test('保存が使えない端末でも、消すボタンは落ちない', async () => {
  delete globalThis.caches;
  const u = await PK.usage();
  assert.deepEqual(u, { files: 0, bytes: 0 });
  const got = await PK.clearCache();
  assert.equal(got.files, 0);
  assert.equal(got.kept, 0);
  assert.equal(await PK.netGet('竜'), null);
  assert.equal(await PK.netPut('竜', { wp: null }), false);
});

test('保存の途中で失敗しても、消すボタンは落ちない', async () => {
  globalThis.caches = {
    has: async () => true,
    delete: async () => { throw new Error('消せません'); },
    open: async () => { throw new Error('開けません'); },
  };
  const got = await PK.clearCache();
  assert.equal(got.files, 0);
  delete globalThis.caches;
});

test('ネット辞書の答えを、置いて取り出せる', async () => {
  const store = {};
  globalThis.caches = fakeCaches(store);
  assert.equal(await PK.netGet('アーサー王'), null);
  assert.equal(await PK.netPut('アーサー王', { wp: { title: 'アーサー王' }, wk: null }), true);
  const got = await PK.netGet('アーサー王');
  assert.equal(got.wp.title, 'アーサー王');
  await PK.clearCache();
  assert.equal(await PK.netGet('アーサー王'), null, '消したら、もう残らない');
  delete globalThis.caches;
});

test('読み込みずみの辞典から探せる', async () => {
  const file = path.join(ROOT, PK.PACKS[0].file);
  const items = PK.clean(JSON.parse(fs.readFileSync(file, 'utf8')));
  // fetch を使わずに、中身を入れた形にする
  globalThis.fetch = async () => ({ ok: true, json: async () => items });
  await PK.load(PK.PACKS[0].id);
  assert.equal(PK.isLoaded(PK.PACKS[0].id), true);
  const word = items[0].w;
  const hits = PK.search(word);
  assert.ok(hits.length >= 1, word + ' が見つかりません');
  assert.ok(hits[0].items.some((x) => x.w === word));
  // 読み込んでいない辞典は、探す先に入らない
  assert.ok(PK.search(word).every((x) => PK.isLoaded(x.pack.id)));
  assert.deepEqual(PK.search('   '), []);
  delete globalThis.fetch;
});

test('sw.js は、辞書のデータを先読みせず、ネット辞書の保存を消さない', () => {
  const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  const later = JSON.parse(sw.match(/const LATER = (\{[\s\S]*?\});/)[1]);
  PK.PACKS.forEach((p) => {
    assert.ok(Object.prototype.hasOwnProperty.call(later, p.file), p.file + ' が、あとから読み込む方に入っていません');
  });
  // 版を入れ替えるときの片づけで、ネット辞書の保存を消さない
  assert.match(sw, /DICT_NET_CACHE = 'tsuzuri-dict-net'/);
  const tidy = sw.match(/keys\.filter\(\(k\) => k\.startsWith\('tsuzuri-'\)[^)]*\)/);
  assert.ok(tidy && tidy[0].includes('DICT_NET_CACHE'), '版の入れ替えで tsuzuri-dict-net を消さないようにしてください');
});

test('index.html から js/dictpacks.js を読み込んでいる（sw.js の照合に入る）', () => {
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.match(html, /<script src="js\/dictpacks\.js"><\/script>/);
  const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  assert.match(sw, /"js\/dictpacks\.js"/);
});
