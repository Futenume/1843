// 検索に出す準備の確認（任意）。Playwright が必要です。
//   node tools/build.mjs のあとで python3 -m http.server 8765 &   （リポジトリ直下で）
//   node tests/e2e-search.js
// ・アプリのページ：題・説明文・正式なアドレス（canonical）・OGP（必ず書く4つ og:title・og:type・og:image・og:url と、画像の大きさ・説明）
// ・プライバシーポリシーのページ：正式なアドレス・OGP。外のサービスには何も取りに行かない
// ・サイトマップ（sitemap.xml）：sitemaps.org の形。載せたアドレスのページが実際にあり、各ページの正式なアドレスと合う
// ・どのページにも noindex（検索に載せない）が無い。1ファイル版にも本体の正式なアドレスが入る
// 根拠：docs/search-console.md の「参考にした資料」（Lighthouse の SEO の検査・The Open Graph protocol・jekyll-sitemap など）
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const BASE = process.env.BASE_URL || 'http://127.0.0.1:8765/index.html';
const ROOT = new URL('./', BASE).href;
const SITE = 'https://futenume.github.io/1843/';
const SITEMAP_NS = 'http://www.sitemaps.org/schemas/sitemap/0.9';
function ok(c, m) { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) process.exitCode = 1; }
/** 公開中のサイトのアドレスを、手元のサーバーのファイルに置きかえる（…/1843/ → index.html） */
const local = (u) => new URL(u).pathname.replace(/^\/1843\//, '') || 'index.html';

async function open(browser, url) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 820 } });
  // はじめの案内は出さない（ここでは頭の情報だけを見る）
  await ctx.addInitScript(() => { try { localStorage.setItem('tsuzuri.tourAutoStarted', 'true'); localStorage.setItem('tsuzuri.tutorialVer', '3'); localStorage.setItem('tsuzuri.tipsOff', 'true'); } catch (e) { /* なし */ } });
  const page = await ctx.newPage();
  const errors = [];
  const requests = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('request', (r) => requests.push(r.url()));
  await page.goto(url);
  return { ctx, page, errors, requests };
}

/** ページの頭の、検索と共有のための情報 */
function head(page) {
  return page.evaluate(() => {
    const og = {};
    document.querySelectorAll('meta[property^="og:"]').forEach((m) => { og[m.getAttribute('property')] = m.getAttribute('content'); });
    return {
      lang: document.documentElement.lang,
      title: document.title,
      description: (document.querySelector('meta[name="description"]') || {}).content || '',
      canonicals: [...document.querySelectorAll('link[rel="canonical"]')].map((l) => l.getAttribute('href')),
      robots: [...document.querySelectorAll('meta[name="robots"], meta[name="googlebot"]')].map((m) => m.content),
      csp: (document.querySelector('meta[http-equiv="Content-Security-Policy"]') || {}).content || '',
      og,
    };
  });
}

/** OGP：必ず書く4つ・型・正式なアドレスと同じ og:url・画像（実際にあって、書いた大きさと合う）・画像の説明・言語 */
async function checkOgp(page, h, canonical, name) {
  const og = h.og;
  ok(['og:title', 'og:type', 'og:image', 'og:url'].every((k) => og[k]), name + '：OGP の必ず書く4つ（og:title・og:type・og:image・og:url）');
  ok(og['og:type'] === 'website' && og['og:url'] === canonical && /夢筆/.test(og['og:site_name'] || ''), name + '：型は website、og:url は正式なアドレスと同じ、サイトの名前は夢筆');
  ok(og['og:description'] === h.description, name + '：OGP の説明は、ページの説明文と同じ');
  ok(og['og:locale'] === 'ja_JP' && h.lang === 'ja', name + '：言語は日本語（og:locale ja_JP・html lang ja）');
  const img = og['og:image'] || '';
  ok(img.startsWith(SITE), name + '：OGP の画像は公開中のサイトの絶対アドレス：' + img);
  const size = await page.evaluate(async (src) => {
    const im = new Image();
    im.src = src;
    try { await im.decode(); } catch (e) { return null; }
    return { w: im.naturalWidth, h: im.naturalHeight };
  }, ROOT + local(img));
  ok(!!size && String(size.w) === og['og:image:width'] && String(size.h) === og['og:image:height'] && og['og:image:type'] === 'image/png', name + '：OGP の画像が実際にあり、書いた大きさ（' + og['og:image:width'] + '×' + og['og:image:height'] + '）と合う');
  ok((og['og:image:alt'] || '').length > 0, name + '：OGP の画像に説明（og:image:alt）がある');
}

/** 正式なアドレス：ひとつだけ・絶対のアドレス・ドメインのいちばん上を指さない（Lighthouse の canonical の検査と同じ決まり） */
function checkCanonical(h, want, name) {
  ok(h.canonicals.length === 1 && h.canonicals[0] === want, name + '：正式なアドレスはひとつ：' + h.canonicals.join(', '));
  let abs = false;
  try { abs = new URL(h.canonicals[0]).href === h.canonicals[0]; } catch (e) { abs = false; }
  ok(abs && new URL(want).pathname !== '/', name + '：正式なアドレスは絶対のアドレスで、ドメインのいちばん上ではない');
  ok(!h.robots.some((c) => /noindex|none/i.test(c)), name + '：検索に載せない設定（noindex）が無い');
}

async function app(browser) {
  console.log('アプリのページ');
  const { ctx, page, errors } = await open(browser, BASE);
  await page.waitForFunction(() => window.Tsuzuri && Tsuzuri.App && Tsuzuri.App.route);
  const h = await head(page);
  ok(h.title === '夢筆（ゆめふで）— 小説執筆スタジオ', 'ページの題：' + h.title);
  ok(/夢筆/.test(h.description) && /ゆめふで/.test(h.description) && /小説/.test(h.description) && h.description.split('。').filter(Boolean).length <= 2, '説明文は、名前と読みと何のアプリかを2文以内で：' + h.description);
  checkCanonical(h, SITE, 'アプリ');
  await checkOgp(page, h, SITE, 'アプリ');
  // Search Console の持ち主の確認：はじめに開くページ（index.html）の頭に、本人が出した 1 行がひとつだけある（docs/search-console.md の手順 4）
  const verify = await page.evaluate(() => [...document.querySelectorAll('meta[name="google-site-verification"]')].map((m) => ({ inHead: m.parentElement === document.head, content: m.content })));
  ok(verify.length === 1 && verify[0].inHead && verify[0].content === '8PT3gu--5tWUeFvXh3RUiN653QMe79wCYgH4nUIrKOs', 'Search Console の持ち主の確認の 1 行が、ページの頭にひとつだけある');
  ok(errors.length === 0, 'エラーなし ' + errors.join(' / '));
  await ctx.close();
}

async function privacy(browser) {
  console.log('プライバシーポリシーのページ');
  const { ctx, page, errors, requests } = await open(browser, ROOT + 'privacy.html');
  await page.waitForLoadState('load');
  const h = await head(page);
  ok(/プライバシーポリシー/.test(h.title) && /夢筆/.test(h.description), 'ページの題と説明文：' + h.title);
  checkCanonical(h, SITE + 'privacy.html', 'プライバシーポリシー');
  await checkOgp(page, h, SITE + 'privacy.html', 'プライバシーポリシー');
  // 通信の決まり：スクリプトは動かない（default-src 'none'）。同じサイトの中だけ読める（検査ツールが robots.txt を読めるように）
  ok(/default-src 'none'/.test(h.csp) && !/script-src/.test(h.csp) && /connect-src 'self'/.test(h.csp), '通信の決まり：スクリプトは動かず、読めるのは同じサイトの中だけ');
  const outside = requests.filter((u) => !u.startsWith(ROOT));
  ok(outside.length === 0, '外のサービスには何も取りに行かない ' + outside.join(' '));
  ok(errors.length === 0, 'エラーなし ' + errors.join(' / '));
  await ctx.close();
}

async function sitemap(browser) {
  console.log('サイトマップ（sitemap.xml）');
  // ページの通信の決まりに左右されないように、ブラウザの外（Playwright の request）で読み、XML として読むのだけをページで行う
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  const res = await ctx.request.get(ROOT + 'sitemap.xml');
  const sm = await page.evaluate(([text, ns]) => {
    const doc = new DOMParser().parseFromString(text, 'application/xml');
    const root = doc.documentElement;
    return {
      error: !!doc.querySelector('parsererror'),
      root: root.localName, ns: root.namespaceURI,
      locs: [...doc.getElementsByTagNameNS(ns, 'url')].map((u) => (u.getElementsByTagNameNS(ns, 'loc')[0] || {}).textContent || ''),
    };
  }, [await res.text(), SITEMAP_NS]);
  ok(res.status() === 200 && !sm.error && sm.root === 'urlset' && sm.ns === SITEMAP_NS, 'sitemaps.org の形（urlset・名前空間 ' + SITEMAP_NS + '）');
  ok(sm.locs.length > 0 && sm.locs.every((l) => l.startsWith(SITE)) && new Set(sm.locs).size === sm.locs.length, '載せたアドレスは公開中のサイトの絶対アドレスで、重なりなし：' + sm.locs.join(' '));
  // 各ページの正式なアドレスと合う（アプリ・プライバシーポリシー。1ファイル版は写しなので載せない）
  ok(JSON.stringify([...sm.locs].sort()) === JSON.stringify([SITE, SITE + 'privacy.html'].sort()), 'アプリとプライバシーポリシーの正式なアドレスを載せる（1ファイル版は載せない）');
  for (const l of sm.locs) {
    const status = (await ctx.request.get(ROOT + local(l))).status();
    ok(status === 200, '載せたページが実際にある：' + l + ' → ' + local(l));
  }
  await ctx.close();
}

/** 1ファイル版と、どのページにも noindex が無いこと（ファイルを直接読む） */
function files() {
  console.log('ファイル');
  const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
  const single = read('dist/tsuzuri.html');
  ok(single.includes('<link rel="canonical" href="' + SITE + '">') && single.includes('<meta property="og:url" content="' + SITE + '">'), '1ファイル版の正式なアドレスは本体のページ');
  for (const f of ['index.html', 'privacy.html', 'dist/tsuzuri.html']) {
    ok(!/<meta[^>]+name="(robots|googlebot)"[^>]*noindex/i.test(read(f)), f + '：noindex が無い');
  }
}

(async () => {
  const browser = await chromium.launch();
  try {
    await app(browser);
    await privacy(browser);
    await sitemap(browser);
    files();
  } catch (e) {
    console.log('  ✗ 途中で止まりました：' + (e && e.message));
    process.exitCode = 1;
  }
  await browser.close();
  console.log(process.exitCode ? 'うまくいかない所があります' : 'すべて成功');
})();
