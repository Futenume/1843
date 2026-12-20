// 綴り — サービスワーカー（オフラインでも使えるように、アプリのファイルを保存しておく）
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
const VERSION = '04b10a3c5756';
const DATE = '2026-12-21';
const CACHE = 'tsuzuri-app-' + VERSION;
const FONT_CACHE = 'tsuzuri-fonts';
/** 前の作りのサービスワーカーの保存の名前（ファイルの一覧を持たない） */
const LEGACY = /^tsuzuri-[0-9a-f]{12}$/;
/** アプリのファイルと、中身のハッシュ（SHA-256 の先頭16文字） */
const FILES = {
  "index.html": "8199410d322c0160",
  "manifest.webmanifest": "6a4335b96c0cb00f",
  "css/app.css": "4565a14fbaca9c34",
  "js/version.js": "3506ea6251b22842",
  "js/boot.js": "0822e9861e7b2d55",
  "js/textstats.js": "a07a38dcbadb036d",
  "js/readings.js": "421a0ddb4f487e5c",
  "js/dictdata.js": "a932cedee5564b6c",
  "js/publish.js": "0071150b8bee4cdb",
  "js/diff.js": "362bfa099dcd48db",
  "js/importtext.js": "71f5226203329b48",
  "js/epub.js": "82a3b44df2cd3582",
  "js/docx.js": "e017a5604bd9ecb8",
  "js/genko.js": "99254b1d754503bb",
  "js/names.js": "2ea1b8c902aa749f",
  "js/worldrules.js": "eacf45eabc42012b",
  "js/creature.js": "6c20d4aaf1e1fa57",
  "js/sigil.js": "fa0a89d24ec9f194",
  "js/proofread.js": "6a9c0eb0080cb44d",
  "js/consistency.js": "582eb92c29ef50bf",
  "js/scoring-works.js": "829bebbfb7cc53f3",
  "js/scoring-voices.js": "6c0fb048489877a8",
  "js/scoring.js": "41cda3ee2211d8f7",
  "js/mapengine.js": "21a98ca02c3d999c",
  "js/mapassets.js": "bd413225218f891c",
  "js/util.js": "03341085199d5583",
  "js/keyboard.js": "60be03b59583ec33",
  "js/vendor/common-passwords.js": "0571ed3ad5fafaf6",
  "js/secure.js": "79e67662953b7300",
  "js/immersive.js": "9091d793fd973b09",
  "js/keepawake.js": "8332700389a5c577",
  "js/store.js": "5758b2e7ff099a82",
  "js/lock.js": "4c5b781135935fd5",
  "js/app.js": "c83c30a482acc067",
  "js/update.js": "b778054b5682d2b3",
  "js/autobackup.js": "32457ce0fc882d5a",
  "js/views/editor.js": "65a78ce3f15e4eba",
  "js/views/lore.js": "b5b68604b5bb00a4",
  "js/views/relmap.js": "df17d01ba41d44b5",
  "js/views/sigil.js": "20cfcc17d323b189",
  "js/views/ideas.js": "e94156434036db24",
  "js/views/map.js": "0dcc0a8c36836eb4",
  "js/views/preview.js": "98d4fbb6561def7a",
  "js/views/dict.js": "90a1282ce5389451",
  "js/views/publish-dialog.js": "d85af2c320fc01ab",
  "js/views/import-dialog.js": "19ad5a97b207a59f",
  "js/views/manuscript.js": "16a4085da17693f1",
  "js/views/score.js": "1582763340af3eeb",
  "js/ai.js": "c376aabb44b1063d",
  "js/sample.js": "d743c4b0463ff3f9",
  "js/tour.js": "247068620285fde3",
  "js/tips.js": "406552f1170622f4",
  "js/vendor/anthropic-sdk.js": "0f8149c41fa562f0",
  "privacy.html": "c53ecc6dbbba0abe",
  "icons/icon-192.png": "a73f8fac7a947821",
  "icons/icon-288.png": "fd87b4d2ae570ae9",
  "icons/icon-512.png": "700469e61d698896",
  "icons/icon-maskable-512.png": "e1202e6859e0031e",
  "icons/apple-touch-icon.png": "eb545506d342e6e3"
};
/** この版のファイルの一覧（次の版が、変わっていないファイルを見分けるのに使う） */
const LIST = '__files__.json';
const BASE = new URL('./', self.location.href).href;
const abs = (p) => new URL(p, BASE).href;
const SHELL = abs('index.html');
const PRIVACY = abs('privacy.html');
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
      Promise.all(keys.filter((k) => k.startsWith('tsuzuri-') && k !== CACHE && k !== FONT_CACHE).map((k) => caches.delete(k))));
    await within(cleanup, 3000);
    await within(self.clients.claim(), 3000);
  })());
});

self.addEventListener('message', (e) => {
  const d = e.data || {};
  if (d.type === 'SKIP_WAITING') self.skipWaiting();
  else if (d.type === 'VERSION' && e.ports && e.ports[0]) e.ports[0].postMessage({ version: VERSION, date: DATE });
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
      // プライバシーポリシーのページも、この版の保存から返す（オフラインでも開ける）
      else if (path === PRIVACY) e.respondWith(fromCache(PRIVACY, req));
      return; // ほかのページ（1ファイル版など）は、ブラウザに任せる
    }
    if (path.startsWith(BASE)) {
      const rel = path.slice(BASE.length);
      if (Object.prototype.hasOwnProperty.call(FILES, rel)) e.respondWith(fromCache(abs(rel), req));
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
