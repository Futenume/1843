// 夢筆 — サービスワーカー（オフラインでも使えるように、アプリのファイルを保存しておく）
// 作品のデータはブラウザの保存領域（IndexedDB）にあり、ここでは扱わない。
// AI（api.anthropic.com）や辞書（Wikipedia など）への通信は保存せず、そのまま通す。
//
// 新しい版の取り込み（tools/build.mjs が、版とファイルごとの中身のハッシュをここに書き込む）
//  ・ファイルは「?v=ハッシュ」を付けて取り寄せ、ブラウザや配信網に残っている古い版を使わない
//    （GitHub Pages はどのファイルも10分間の保存を許すため、そのまま取り寄せると古い版が混ざることがある）
//  ・取り寄せた中身のハッシュが合うことを確かめてから保存する。合わなければ取り込みをやめ、次に確かめるときにやり直す
//  ・前の版から変わっていないファイルは、取り寄せずに前の版の保存から写す（変わったファイルだけ取り寄せる）
//  ・取り込んだ版は、ページから「入れ替えて」と頼まれるまで待つ（開いている画面に古い版と新しい版を混ぜない）
//  ・アプリのファイルは、いつもこの版の保存から返す（ファイルごとに裏で取り直すことはしない）
const VERSION = 'a00cb515906a';
const DATE = '2027-01-03';
const CACHE = 'tsuzuri-app-' + VERSION;
const FONT_CACHE = 'tsuzuri-fonts';
/** 前の作りのサービスワーカーの保存の名前（ファイルの一覧を持たない） */
const LEGACY = /^tsuzuri-[0-9a-f]{12}$/;
/** アプリのファイルと、中身のハッシュ（SHA-256 の先頭16文字） */
const FILES = {
  "index.html": "edf6f15423a9f118",
  "manifest.webmanifest": "353a179dac0f5948",
  "css/app.css": "e2cf3aa32673c41a",
  "js/version.js": "436d4fbfc3ca52f6",
  "js/boot.js": "a119356eb4aaddf9",
  "js/shape.js": "c9ef093792d62f92",
  "js/hand.js": "06ef00a01e3ff749",
  "js/textstats.js": "58a2aab7ef175f39",
  "js/readings.js": "5007565fc6aa9c49",
  "js/dictdata.js": "2dda057a7e0660d9",
  "js/dictpacks.js": "691b2ab94f7bff59",
  "js/publish.js": "53c1ce9875a455d5",
  "js/diff.js": "36a1149263cecf03",
  "js/importtext.js": "b432d4a49796b50e",
  "js/epub.js": "27dd522dfb876dc2",
  "js/docx.js": "eae74902c6fdc255",
  "js/genko.js": "41fdc12fc631aed1",
  "js/prizes.js": "b5baa2cde12caf93",
  "js/names.js": "cbac57c0572a5167",
  "js/namehint.js": "45392f8b2b19043e",
  "js/planet.js": "19cbc50077f7d9a9",
  "js/worldrules.js": "e68d9e920e59034f",
  "js/timeline.js": "261c89eec4504bd2",
  "js/people.js": "c3731fa8df687fed",
  "js/creature.js": "68e09da111b5ddc3",
  "js/sigil.js": "cf685ccbebe3995a",
  "js/marks.js": "0977db1d11aea573",
  "js/tidy.js": "a37638692f44e2c6",
  "js/worklang.js": "7fdaee3340529ca0",
  "js/since.js": "222640bf96c0875f",
  "js/proofread.js": "57eed04a3688283e",
  "js/pov.js": "beb5291203a65df0",
  "js/consistency.js": "0b4a9253399f7ab5",
  "js/scoring-works.js": "f3af1e151938c8b2",
  "js/titlecheck.js": "535c7bca725e27f0",
  "js/scoring-voices.js": "6612382862acca79",
  "js/scoring.js": "6bc15dac3a65c8a4",
  "js/mapengine.js": "9b58885e89adb22e",
  "js/areas.js": "2be390ccbbfaf9a7",
  "js/mapassets.js": "767deaef8a0f7da7",
  "js/mapphoto.js": "9c069c7adaed8540",
  "js/mapshape.js": "5e19c4cd3aacccd6",
  "js/mapfull.js": "ba8ba3578dfe291e",
  "js/i18n.js": "a2904e559b740bb9",
  "js/util.js": "feaac1c3b0688b47",
  "js/keyboard.js": "b66c2c7948457b61",
  "js/vendor/common-passwords.js": "b6838f8bd0ca050b",
  "js/secure.js": "b2dbe62ccb9eee8a",
  "js/immersive.js": "9f548a38185bac33",
  "js/keepawake.js": "19e5f3eb6bcca6ef",
  "js/store.js": "a5d652c4802db259",
  "js/notes.js": "c3f5c51d61c5617d",
  "js/cross.js": "e30a228818f444e0",
  "js/passkey.js": "3d90f7f26db1be59",
  "js/lock.js": "0ef124b92e6869d5",
  "js/backupguide.js": "fbaaf38c33e08483",
  "js/places.js": "74879a2c6f4a60dd",
  "js/rights.js": "fdf9ac7dd82a0d24",
  "js/penname.js": "6c3b19d96ddb6648",
  "js/neta.js": "5b4b5b6016b42ebb",
  "js/dateproof.js": "e5b157958478ecc1",
  "js/proofbook.js": "345911e85e078423",
  "js/news.js": "3e353a686381b9ed",
  "js/askdata.js": "ff7f3cfb24dfbd27",
  "js/askwords.js": "8096a2b3cc7270d0",
  "js/ask.js": "886726436cc122a5",
  "js/app.js": "459ed0c91bf44115",
  "js/update.js": "00879ebd664d40d0",
  "js/checkup.js": "232d953d91462d7d",
  "js/maintenance.js": "4a8e0bf7fdb488cf",
  "js/autobackup.js": "4f8705487add2648",
  "js/views/editor.js": "13bf0c5c63515737",
  "js/views/lore.js": "ab5a963f69691bd3",
  "js/views/people.js": "8a05595ca2fafe95",
  "js/views/relmap.js": "88c64ee7c329ed2d",
  "js/views/sigil.js": "d5261c124077394b",
  "js/views/ideas.js": "70df6bea021a59ce",
  "js/views/notes.js": "55c0addae676aa0d",
  "js/views/neta.js": "ae0327da82c8cbf0",
  "js/views/cross.js": "c402071ee226891b",
  "js/views/map-real.js": "c9109a49349c838d",
  "js/views/map-photo.js": "de218840fcdd2a22",
  "js/views/map-shape.js": "f48fa7797e5446aa",
  "js/views/map-nation.js": "ead05817242f365e",
  "js/views/map-far.js": "efbe5d03856b2a19",
  "js/views/map-zoom.js": "676b87017b2492f4",
  "js/views/map-glide.js": "2f130d03989c7e8b",
  "js/views/map-land.js": "150dfa4053377d55",
  "js/views/map.js": "f4612abfeb7485a2",
  "js/views/preview.js": "87e0f39de48701d8",
  "js/views/dict.js": "60ad005a496ce1e6",
  "js/views/publish-dialog.js": "83b410be9e856be6",
  "js/views/dateproof-dialog.js": "f7bae1d42af7c933",
  "js/views/import-dialog.js": "73dc1ac18d33d537",
  "js/views/manuscript.js": "2b11acafd777f30a",
  "js/views/prize-dialog.js": "27ddbc00ca6a6504",
  "js/views/score.js": "97f340b74c3368f1",
  "js/views/title-dialog.js": "9a6b16f397553153",
  "js/views/worklang-dialog.js": "fa4e1742c6d0c71f",
  "js/views/ask.js": "0001b790694d6002",
  "js/aicost.js": "70130076e5874a45",
  "js/ai.js": "799f0882d0cd88dc",
  "js/sample.js": "3071955e323d6abc",
  "js/wordcheck.js": "412bc2c1227e706d",
  "js/tour.js": "b10a6d11896c70c3",
  "js/tips.js": "799c7c8ecbd7a3f7",
  "js/vendor/anthropic-sdk.js": "0f8149c41fa562f0",
  "js/vendor/ja-names.js": "f390c03a11cce87c",
  "js/vendor/ja-words.js": "3d08f341900a73fa",
  "js/jaread.js": "ca719b4bf70c2207",
  "js/gather-words.js": "1894dea76fd8fa7a",
  "js/gather.js": "234071a628c7e879",
  "js/gather-speak.js": "35c485cce8eb172c",
  "js/gather-facts.js": "804280c4f47d8eae",
  "js/vendor/ja-okuri.js": "bce7987c491d3ef7",
  "js/crosswords.js": "f8718bd91ff97047",
  "js/crossfolk.js": "ef6728ad6761614a",
  "js/crossgen.js": "116079e5faffce10",
  "js/crossact.js": "5286b54cfb14ca27",
  "js/crossmore.js": "8b34e72f7947c865",
  "js/crosslife.js": "4b50db6931b3ee05",
  "js/crosscheck.js": "70623ec12d157977",
  "js/crossfind.js": "75f0e3a46f45f89a",
  "js/wordnear.js": "6061fa280500df3b",
  "js/lang-en.js": "ea22c391d9aeff32",
  "js/lang-ko.js": "a61980992b06df23",
  "js/lang-zhs.js": "27a35da3dc2484c9",
  "js/lang-zht.js": "dba56ab9c0298750",
  "js/realmap.js": "0225580faa021877",
  "js/realzoom.js": "2560d9098769216c",
  "js/realwork.js": "030a0115bd599ca6",
  "privacy.html": "7a25a901e10a14e3",
  "js/vendor/THIRD_PARTY_LICENSES.txt": "9aad61a926775678",
  "icons/icon-192.png": "f607e8c4b492587a",
  "icons/icon-288.png": "5e30f2f28dcc97f0",
  "icons/icon-512.png": "0e0f13f282555297",
  "icons/icon-maskable-512.png": "45671865a64e6850",
  "icons/apple-touch-icon.png": "7463a4513248698d",
  "icons/icon-small.png": "532d676e70c8f6ab"
};
/**
 * 大きいので、入れるときには取り寄せないもの（現実の地図のデータ・言葉の意味のデータ）。はじめて使ったときに取り寄せて保存し、次からは保存から返す
 * （オフラインでも使える）。版が変わっても、中身が同じなら、取り寄せ直さない
 */
const LATER = {
  "data/realmap.bin": "2e9f5f3734c8ccaf",
  "data/words.bin": "6c14de045e73a64a",
  "dict/history.json": "3b11eee5dffaf047",
  "dict/legends.json": "39b7305c5b4e55e1",
  "dict/origins.json": "3fb180b1870064ab"
};
const DATA_CACHE = 'tsuzuri-data';
// 辞書のネット辞書の答え（js/dictpacks.js が出し入れする）。ここでは消さない
const DICT_NET_CACHE = 'tsuzuri-dict-net';
/** この版のファイルの一覧（次の版が、変わっていないファイルを見分けるのに使う） */
const LIST = '__files__.json';
const BASE = new URL('./', self.location.href).href;
const abs = (p) => new URL(p, BASE).href;
const SHELL = abs('index.html');
// アプリのほかに、この版の保存から返すページ（プライバシーポリシーと、ほかの人が作った部品の決まり）
const PAGES = ['privacy.html', 'js/vendor/THIRD_PARTY_LICENSES.txt'].map(abs);
const PARALLEL = 6;

async function hashOf(buf) {
  const d = new Uint8Array(await crypto.subtle.digest('SHA-256', buf));
  let s = '';
  for (let i = 0; i < 8; i++) s += d[i].toString(16).padStart(2, '0');
  return s;
}

/**
 * 前の版の保存（一覧があるもの）と、前の作りの保存があるか。
 * 保存は名前で見分け、開かずに読む（caches.open は、消している途中の保存を作り直してしまうため）
 */
async function previous() {
  const lists = [];
  let legacy = false;
  for (const name of await caches.keys()) {
    if (LEGACY.test(name)) { legacy = true; continue; }
    if (!name.startsWith('tsuzuri-app-') || name === CACHE) continue;
    const r = await caches.match(abs(LIST), { cacheName: name });
    if (!r) continue;
    try {
      const j = await r.json();
      if (j && j.files) lists.push({ name, files: j.files });
    } catch (e) { /* 読めない一覧は使わない */ }
  }
  return { lists, legacy };
}

/** ファイルを1つ用意する：前の版に同じ中身があれば写し、なければ取り寄せる。どちらも中身のハッシュを確かめる */
async function obtain(path, want, lists) {
  for (const o of lists) {
    if (o.files[path] !== want) continue;
    const r = await caches.match(abs(path), { cacheName: o.name });
    if (!r) continue;
    const buf = await r.arrayBuffer();
    if (await hashOf(buf) === want) return { buf, type: r.headers.get('content-type') };
  }
  const res = await fetch(new Request(abs(path) + '?v=' + want, { cache: 'reload', credentials: 'same-origin' }));
  if (!res.ok) throw new Error(path + ' を取り寄せられません（' + res.status + '）');
  const buf = await res.arrayBuffer();
  if (await hashOf(buf) !== want) throw new Error(path + ' の中身が版と合いません');
  return { buf, type: res.headers.get('content-type') };
}

/** この版をすでに取り込み終えているか（ブラウザが同じ版をもう一度入れるときは、取り寄せずにそのまま使う） */
async function alreadyComplete() {
  const r = await caches.match(abs(LIST), { cacheName: CACHE });
  if (!r) return false;
  try {
    const j = await r.json();
    if (!j || j.version !== VERSION) return false;
  } catch (e) { return false; }
  for (const p of Object.keys(FILES)) {
    if (!(await caches.match(abs(p), { cacheName: CACHE }))) return false;
  }
  return true;
}

/**
 * 水曜の点検（js/checkup.js）：この版のファイルがそろっていて、中身が合っているかを確かめ、だめなものだけ取り直す。
 * 取り直しても、合うものが来ないとき（サイトがもう次の版になっている など）は、そのままにして数だけ返す
 */
async function verify() {
  const cache = await caches.open(CACHE);
  const paths = Object.keys(FILES);
  let fixed = 0;
  let failed = 0;
  for (const p of paths) {
    let fine = false;
    try { const r = await cache.match(abs(p)); fine = !!r && await hashOf(await r.arrayBuffer()) === FILES[p]; } catch (e) { /* 読めないものは、こわれているのと同じ */ }
    if (fine) continue;
    try {
      const f = await obtain(p, FILES[p], []);
      await cache.put(abs(p), new Response(f.buf, { status: 200, headers: f.type ? { 'content-type': f.type } : {} }));
      fixed++;
    } catch (e) { failed++; }
  }
  // あとから取り寄せたデータは、こわれていたら消すだけ（次に使うときに、取り寄せ直す）
  if (await caches.has(DATA_CACHE)) {
    const data = await caches.open(DATA_CACHE);
    for (const p of Object.keys(LATER)) {
      const r = await data.match(laterKey(p));
      if (!r) continue;
      let fine = false;
      try { fine = await hashOf(await r.arrayBuffer()) === LATER[p]; } catch (e) { /* 読めない */ }
      if (!fine) { await data.delete(laterKey(p)); fixed++; }
    }
  }
  return { total: paths.length, fixed, failed };
}

const laterKey = (p) => abs(p) + '?v=' + LATER[p];
/** あとから取り寄せるもの：保存にあればそれを、なければ取り寄せて、中身を確かめてから保存する */
async function later(p, req) {
  const key = laterKey(p);
  const hit = await caches.match(key, { cacheName: DATA_CACHE });
  if (hit) return hit;
  try {
    const f = await obtain(p, LATER[p], []);
    const res = new Response(f.buf, { status: 200, headers: f.type ? { 'content-type': f.type } : {} });
    try { await (await caches.open(DATA_CACHE)).put(key, res.clone()); } catch (e) { /* 保存できなくても、使うことはできる */ }
    return res;
  } catch (e) {
    try { return await fetch(req); } catch (err) { return Response.error(); }
  }
}
/** もう使わないデータ（前の版の中身）を消す */
async function tidyLater() {
  if (!(await caches.has(DATA_CACHE))) return;
  const c = await caches.open(DATA_CACHE);
  const want = new Set(Object.keys(LATER).map(laterKey));
  await Promise.all((await c.keys()).filter((r) => !want.has(r.url)).map((r) => c.delete(r)));
}

/** 今回の取り込み（取り込みをやめたあとに、遅れて届く進み具合の知らせを、画面が見分けるため） */
let attempt = '';
let stopped = false;
async function tell(msg) {
  try {
    const list = await self.clients.matchAll({ includeUncontrolled: true, type: 'window' });
    if (stopped && msg.type === 'progress') return;
    list.forEach((c) => c.postMessage(Object.assign({ from: 'tsuzuri-sw', version: VERSION, date: DATE, attempt }, msg)));
  } catch (e) { /* 知らせられなくても続ける */ }
}

self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    if (await alreadyComplete()) return;
    attempt = Math.random().toString(36).slice(2);
    stopped = false;
    const hadCache = await caches.has(CACHE);
    const { lists, legacy } = await previous();
    const cache = await caches.open(CACHE);
    const paths = Object.keys(FILES);
    let next = 0;
    let done = 0;
    await tell({ type: 'progress', done, total: paths.length });
    const worker = async () => {
      while (next < paths.length && !stopped) {
        const p = paths[next++];
        const f = await obtain(p, FILES[p], lists);
        if (stopped) return;
        const headers = f.type ? { 'content-type': f.type } : {};
        await cache.put(abs(p), new Response(f.buf, { status: 200, headers }));
        done++;
        tell({ type: 'progress', done, total: paths.length });
      }
    };
    try {
      await Promise.all(Array.from({ length: PARALLEL }, worker));
      await cache.put(abs(LIST), new Response(JSON.stringify({ version: VERSION, date: DATE, files: FILES }), { headers: { 'content-type': 'application/json' } }));
    } catch (err) {
      stopped = true; // ほかのファイルの取り寄せもやめる
      // 途中まで取り込んだものは捨てる（次に確かめるときにやり直す）。前からあった保存は、使っている版のものなので残す
      if (!hadCache) await caches.delete(CACHE);
      await tell({ type: 'failed', message: String((err && err.message) || err) });
      throw err;
    }
    // 前の作りの版からは、今までどおりすぐ入れ替わる（前の作りの画面は「入れ替えて」と頼めないため）
    if (legacy) self.skipWaiting();
  })());
});

/** p が済むか ms 経つまで待つ */
const within = (p, ms) => Promise.race([Promise.resolve(p).catch(() => null), new Promise((r) => setTimeout(r, ms))]);

self.addEventListener('activate', (e) => {
  // 入れ替わっている間（activating）は、ブラウザがページを開くのを待たせるので、ここは短く済ませる
  // （web.dev「The service worker lifecycle」）。古い版の保存を消すのに時間がかかっても、3秒で先へ進む（消すのは続く）
  e.waitUntil((async () => {
    const cleanup = caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k.startsWith('tsuzuri-') && k !== CACHE && k !== FONT_CACHE && k !== DATA_CACHE && k !== DICT_NET_CACHE).map((k) => caches.delete(k)))).then(tidyLater);
    await within(cleanup, 3000);
    await within(self.clients.claim(), 3000);
  })());
});

self.addEventListener('message', (e) => {
  const d = e.data || {};
  if (d.type === 'SKIP_WAITING') self.skipWaiting();
  else if (d.type === 'VERSION' && e.ports && e.ports[0]) e.ports[0].postMessage({ version: VERSION, date: DATE });
  else if (d.type === 'VERIFY' && e.ports && e.ports[0]) e.waitUntil(verify().then((r) => e.ports[0].postMessage(r), () => e.ports[0].postMessage(null)));
});

async function fromCache(key, req) {
  const c = await caches.open(CACHE);
  const hit = await c.match(key);
  if (hit) return hit;
  // 保存が消えていたとき（ブラウザが容量のために消した など）は、取り寄せる
  try { return await fetch(req); } catch (err) { return Response.error(); }
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin === self.location.origin) {
    const path = url.origin + url.pathname;
    // アプリを開くとき（./ と ./index.html）は、この版の index.html を返す
    if (req.mode === 'navigate') {
      if (path === BASE || path === SHELL) e.respondWith(fromCache(SHELL, req));
      else if (PAGES.includes(path)) e.respondWith(fromCache(path, req)); // オフラインでも開ける
      return; // ほかのページ（1ファイル版など）は、ブラウザに任せる
    }
    if (path.startsWith(BASE)) {
      const rel = path.slice(BASE.length);
      if (Object.prototype.hasOwnProperty.call(FILES, rel)) e.respondWith(fromCache(abs(rel), req));
      else if (Object.prototype.hasOwnProperty.call(LATER, rel)) e.respondWith(later(rel, req));
    }
    return;
  }
  // Google Fonts：一度読んだら保存して、オフラインでも同じ書体で表示する
  if (url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com') {
    e.respondWith(caches.open(FONT_CACHE).then(async (c) => {
      const hit = await c.match(req);
      if (hit) return hit;
      try {
        const res = await fetch(req);
        if (res && (res.ok || res.type === 'opaque')) c.put(req, res.clone());
        return res;
      } catch (err) { return Response.error(); }
    }));
  }
  // それ以外（AI・辞書など）は何もしない（ブラウザに任せる）
});
