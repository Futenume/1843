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
const VERSION = 'a0115f146ce3';
const DATE = '2027-01-02';
const CACHE = 'tsuzuri-app-' + VERSION;
const FONT_CACHE = 'tsuzuri-fonts';
/** 前の作りのサービスワーカーの保存の名前（ファイルの一覧を持たない） */
const LEGACY = /^tsuzuri-[0-9a-f]{12}$/;
/** アプリのファイルと、中身のハッシュ（SHA-256 の先頭16文字） */
const FILES = {
  "index.html": "afc3f158cd3ff908",
  "manifest.webmanifest": "353a179dac0f5948",
  "css/app.css": "54fa655b12a28f09",
  "js/version.js": "d288b6bb18eb913b",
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
  "js/worklang.js": "8be23a0ccd46aae8",
  "js/since.js": "222640bf96c0875f",
  "js/proofread.js": "57eed04a3688283e",
  "js/consistency.js": "5b4650291f74e2eb",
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
  "js/i18n.js": "dcb061795caf446a",
  "js/util.js": "48af1462a9e55624",
  "js/keyboard.js": "b66c2c7948457b61",
  "js/vendor/common-passwords.js": "b6838f8bd0ca050b",
  "js/secure.js": "ed9d5b19ccaf0736",
  "js/immersive.js": "9f548a38185bac33",
  "js/keepawake.js": "19e5f3eb6bcca6ef",
  "js/store.js": "467401d7d15f6109",
  "js/notes.js": "c3f5c51d61c5617d",
  "js/cross.js": "e30a228818f444e0",
  "js/passkey.js": "3d90f7f26db1be59",
  "js/lock.js": "15413465a2b4bbf7",
  "js/backupguide.js": "fbaaf38c33e08483",
  "js/places.js": "e36bb54138ea2b10",
  "js/rights.js": "fdf9ac7dd82a0d24",
  "js/penname.js": "11c021b14f3f656f",
  "js/dateproof.js": "e5b157958478ecc1",
  "js/proofbook.js": "345911e85e078423",
  "js/news.js": "a66fce7e458a0da1",
  "js/askdata.js": "3615d599076eb2a6",
  "js/askwords.js": "1ace389780e73160",
  "js/ask.js": "886726436cc122a5",
  "js/app.js": "6a64cd6314b1e255",
  "js/update.js": "2b49457c5848e379",
  "js/checkup.js": "232d953d91462d7d",
  "js/maintenance.js": "f009319cd58f5e99",
  "js/autobackup.js": "4f8705487add2648",
  "js/views/editor.js": "67b05e94517d68d3",
  "js/views/lore.js": "99e11c0a59909c4c",
  "js/views/people.js": "c17d8bcdeb4e72cb",
  "js/views/relmap.js": "cb0122aed0395490",
  "js/views/sigil.js": "1ff7167866dcdfeb",
  "js/views/ideas.js": "405f92c9b4c6cef0",
  "js/views/notes.js": "55c0addae676aa0d",
  "js/views/cross.js": "fb4b97004d855170",
  "js/views/map-real.js": "58261a910aeae36a",
  "js/views/map-photo.js": "de218840fcdd2a22",
  "js/views/map-shape.js": "4e3d1b29d438bbd5",
  "js/views/map-nation.js": "ead05817242f365e",
  "js/views/map-far.js": "efbe5d03856b2a19",
  "js/views/map-zoom.js": "676b87017b2492f4",
  "js/views/map-glide.js": "2f130d03989c7e8b",
  "js/views/map-land.js": "150dfa4053377d55",
  "js/views/map.js": "affb9f9ab6a37be4",
  "js/views/preview.js": "f2198c5e427c8622",
  "js/views/dict.js": "6dc6f835183fe1e4",
  "js/views/publish-dialog.js": "e036e1a3f74db6ad",
  "js/views/dateproof-dialog.js": "181e359d1be9b519",
  "js/views/import-dialog.js": "e3bbd75e0c39a15b",
  "js/views/manuscript.js": "224d132a429875c2",
  "js/views/prize-dialog.js": "58c439fefcfe77e7",
  "js/views/score.js": "b13804fac372dc09",
  "js/views/title-dialog.js": "9e165532ee12dcb4",
  "js/views/worklang-dialog.js": "1f492c7afcb559cc",
  "js/views/ask.js": "09167dee66f3eeeb",
  "js/aicost.js": "70130076e5874a45",
  "js/ai.js": "3af6427321b15570",
  "js/sample.js": "3071955e323d6abc",
  "js/wordcheck.js": "412bc2c1227e706d",
  "js/tour.js": "cdfbc41f825af8c6",
  "js/tips.js": "75a7c551d8b8ffb9",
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
  "js/lang-en.js": "1b71a2c36d9fb526",
  "js/lang-ko.js": "f2a8b9cfc33d96bc",
  "js/lang-zhs.js": "460b16b166bbfe77",
  "js/lang-zht.js": "badb8d3bfd41c0e0",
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
