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
const VERSION = '1de6f5df5d18';
const DATE = '2026-12-31';
const CACHE = 'tsuzuri-app-' + VERSION;
const FONT_CACHE = 'tsuzuri-fonts';
/** 前の作りのサービスワーカーの保存の名前（ファイルの一覧を持たない） */
const LEGACY = /^tsuzuri-[0-9a-f]{12}$/;
/** アプリのファイルと、中身のハッシュ（SHA-256 の先頭16文字） */
const FILES = {
  "index.html": "129f8cc8770ca178",
  "manifest.webmanifest": "353a179dac0f5948",
  "css/app.css": "0a05c2055d28d5d4",
  "js/version.js": "6a067da12d03a435",
  "js/boot.js": "a119356eb4aaddf9",
  "js/shape.js": "c9ef093792d62f92",
  "js/textstats.js": "58a2aab7ef175f39",
  "js/readings.js": "5007565fc6aa9c49",
  "js/dictdata.js": "2dda057a7e0660d9",
  "js/publish.js": "fa0f30c1c33f4fe1",
  "js/diff.js": "36a1149263cecf03",
  "js/importtext.js": "b432d4a49796b50e",
  "js/epub.js": "c25c6990093b7a86",
  "js/docx.js": "3bfd80b28a3357d2",
  "js/genko.js": "41fdc12fc631aed1",
  "js/prizes.js": "dd4674edac1ff82d",
  "js/names.js": "cbac57c0572a5167",
  "js/planet.js": "19cbc50077f7d9a9",
  "js/worldrules.js": "e68d9e920e59034f",
  "js/timeline.js": "261c89eec4504bd2",
  "js/people.js": "c3731fa8df687fed",
  "js/creature.js": "68e09da111b5ddc3",
  "js/sigil.js": "cf685ccbebe3995a",
  "js/tidy.js": "a37638692f44e2c6",
  "js/proofread.js": "859a75951b403dc0",
  "js/consistency.js": "5b4650291f74e2eb",
  "js/voice.js": "bf5b3fd41142c1db",
  "js/voiceai.js": "a608eaa276c38622",
  "js/scoring-works.js": "dc34c835ba2ee482",
  "js/scoring-voices.js": "6612382862acca79",
  "js/scoring.js": "972c44b127f78c86",
  "js/mapengine.js": "9b5121a9ac57e9a5",
  "js/areas.js": "2be390ccbbfaf9a7",
  "js/mapassets.js": "767deaef8a0f7da7",
  "js/util.js": "d4f327aab58098ae",
  "js/keyboard.js": "b66c2c7948457b61",
  "js/vendor/common-passwords.js": "b6838f8bd0ca050b",
  "js/secure.js": "ce23590c3c30d8ad",
  "js/immersive.js": "9f548a38185bac33",
  "js/keepawake.js": "19e5f3eb6bcca6ef",
  "js/store.js": "fa27b8ff2c67405c",
  "js/notes.js": "1d8447b0e7af1807",
  "js/cross.js": "12cfb58cc0baddaf",
  "js/lock.js": "29e657e0019154f2",
  "js/backupguide.js": "120a497450d91660",
  "js/places.js": "66a80a954b44711e",
  "js/rights.js": "d17fcb4451b782e4",
  "js/penname.js": "11c021b14f3f656f",
  "js/dateproof.js": "cd619a002951c402",
  "js/proofbook.js": "345911e85e078423",
  "js/news.js": "716705725693e978",
  "js/askdata.js": "272d8771959a49aa",
  "js/askwords.js": "b4a23b1a16b3bf5d",
  "js/ask.js": "c265467cd712ba77",
  "js/app.js": "d44b7fa332669321",
  "js/update.js": "2b49457c5848e379",
  "js/checkup.js": "be49cba1418c389a",
  "js/maintenance.js": "42d879e7efb78189",
  "js/autobackup.js": "4f8705487add2648",
  "js/views/editor.js": "97c4c94ea501261a",
  "js/views/lore.js": "16904b2d91fa6bdd",
  "js/views/people.js": "c17d8bcdeb4e72cb",
  "js/views/relmap.js": "cb0122aed0395490",
  "js/views/sigil.js": "7d5ad58d70b12a79",
  "js/views/ideas.js": "c9eac2eaf759abf8",
  "js/views/notes.js": "4a1307b37cb00633",
  "js/views/cross.js": "3db06281dae1cf02",
  "js/views/map-real.js": "98e30bf0bdd4007c",
  "js/views/map-nation.js": "f2523166e24b2613",
  "js/views/map-far.js": "efbe5d03856b2a19",
  "js/views/map-zoom.js": "ca9fec7751cb27bc",
  "js/views/map-glide.js": "2f130d03989c7e8b",
  "js/views/map-land.js": "150dfa4053377d55",
  "js/views/map.js": "908f8a9a62c76613",
  "js/views/preview.js": "f2198c5e427c8622",
  "js/views/dict.js": "a97454b65d84061a",
  "js/views/publish-dialog.js": "d5549ee03371b2a6",
  "js/views/dateproof-dialog.js": "7f34770c07fd1a72",
  "js/views/import-dialog.js": "d9a1812998af1fa5",
  "js/views/manuscript.js": "224d132a429875c2",
  "js/views/prize-dialog.js": "661ef63d1dd17de5",
  "js/views/score.js": "4a23d360ca42f8a6",
  "js/views/ask.js": "cd55d0c28de12c3e",
  "js/aicost.js": "e173200317f69184",
  "js/ai.js": "cb4fa6977cc018dd",
  "js/sample.js": "3071955e323d6abc",
  "js/wordcheck.js": "412bc2c1227e706d",
  "js/tour.js": "a8726b367aae22ff",
  "js/tips.js": "4c5e7834806b3aa6",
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
  "js/crossact.js": "a958a92642822282",
  "js/crossmore.js": "8ddef4c7ebe00d0d",
  "js/crosslife.js": "4b50db6931b3ee05",
  "js/crosscheck.js": "cdd842f26147dd44",
  "js/crossfind.js": "74a6ae96c242966f",
  "js/wordnear.js": "6061fa280500df3b",
  "js/realmap.js": "0225580faa021877",
  "js/realzoom.js": "2560d9098769216c",
  "js/realwork.js": "030a0115bd599ca6",
  "privacy.html": "7a25a901e10a14e3",
  "js/vendor/THIRD_PARTY_LICENSES.txt": "5a6e4a33bc7433ce",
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
  "js/vendor/zonos/engine.js": "c412183bd7c86b13",
  "js/vendor/zonos/worker.js": "fd9c2a0530b7d689",
  "js/vendor/zonos/codec-worker.js": "20f39823214985fd"
};
const DATA_CACHE = 'tsuzuri-data';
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
      Promise.all(keys.filter((k) => k.startsWith('tsuzuri-') && k !== CACHE && k !== FONT_CACHE && k !== DATA_CACHE).map((k) => caches.delete(k)))).then(tidyLater);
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
