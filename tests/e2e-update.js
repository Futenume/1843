// 新しい版への更新と、起動の読み込み画面の確認（任意）。Playwright が必要です。
//   node tests/e2e-update.js
// リポジトリを一時フォルダに写し、GitHub Pages と同じく「10分間は保存してよい」（Cache-Control: max-age=600）で配る
// 小さなサーバーを立てる。ファイルを書き換えてビルドし直し、アプリが新しい版になるかを確かめる。
const { chromium } = require('playwright');
const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const REPO = path.join(__dirname, '..');
const PORT = +(process.env.PORT || 8791);
const BASE = `http://127.0.0.1:${PORT}/`;
let failed = 0;
function ok(c, m) { console.log((c ? '  ✓ ' : '  ✗ ') + m + (process.env.DEBUG ? '  @' + Date.now() : '')); if (!c) { failed++; process.exitCode = 1; } }

// ───── 一時フォルダのサイト ─────
const SITE = fs.mkdtempSync(path.join(os.tmpdir(), 'tsuzuri-update-'));
const PARTS = ['index.html', 'manifest.webmanifest', 'privacy.html', 'css', 'js', 'icons', 'data', 'dict', 'tools'];
function copyInto(dir) { PARTS.forEach((p) => fs.cpSync(path.join(REPO, p), path.join(dir, p), { recursive: true })); }
copyInto(SITE);
if (process.env.DEBUG) {
  // 調べるとき：更新の流れの分かれ目を記録する
  const f = path.join(SITE, 'js', 'update.js');
  let src = fs.readFileSync(f, 'utf8');
  const tap = (a, b) => { if (!src.includes(a)) throw new Error('DEBUG tap: ' + a); src = src.replace(a, b); };
  tap("    release();\n", "    release(); console.log('[dbg] launch result', result, U.state, reloadsTooOften(), sessionStorage.getItem(RELOAD_KEY));\n");
  tap("    if (!user && reloadsTooOften()) { showBar(); return; }", "    if (!user && reloadsTooOften()) { console.log('[dbg] apply: too often'); showBar(); return; }");
  tap("    location.reload();\n  }", "    console.log('[dbg] reloadNow counted=' + counted + ' at ' + Date.now()); location.reload();\n  }");
  tap("    if (!w && !U.stale) return;", "    if (!w && !U.stale) { console.log('[dbg] apply: nothing waiting'); return; }");
  fs.writeFileSync(f, src);
}
function build() { execFileSync('node', [path.join(SITE, 'tools', 'build.mjs')], { stdio: 'pipe' }); return siteVersion(); }
function siteVersion() { return /id: '([0-9a-f]+)'/.exec(fs.readFileSync(path.join(SITE, 'js', 'version.js'), 'utf8'))[1]; }
let bumps = 0;
/** ファイルを少し書き換える（中身が変わるだけ） */
function bump(rel) { fs.appendFileSync(path.join(SITE, rel), `\n/* 確かめ用の書き換え ${++bumps} */\n`); }

// ───── サーバー（GitHub Pages のように max-age=600 で配る） ─────
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.json': 'application/json', '.webmanifest': 'application/manifest+json' };
let log = [];
let root = SITE;
let delayV = 0; // 新しい版の取り込み（?v= の付いた取り寄せ）を遅らせる（回線が遅いとき）
const server = http.createServer(async (req, res) => {
  const u = new URL(req.url, BASE);
  log.push(u.pathname + u.search);
  if (delayV && /[?&]v=/.test(u.search)) await new Promise((r) => setTimeout(r, delayV));
  let p = decodeURIComponent(u.pathname);
  if (p.endsWith('/')) p += 'index.html';
  const f = path.join(root, p);
  if (!f.startsWith(root) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream', 'cache-control': 'max-age=600' });
  res.end(fs.readFileSync(f));
});

// ───── ページの様子 ─────
/** ページが入れ替わっている途中でも、条件がそろうまで待つ */
async function until(page, fn, arg, timeout) {
  const end = Date.now() + (timeout || 20000);
  while (Date.now() < end) {
    try { const v = await page.evaluate(fn, arg); if (v) return v; } catch (e) { /* 開き直している途中 */ }
    await page.waitForTimeout(120);
  }
  return null;
}
const appReady = () => !document.getElementById('boot') && window.Tsuzuri && window.Tsuzuri.VERSION && window.Tsuzuri.Update ? window.Tsuzuri.VERSION.id : null;
// 版の番号は読み込みの初めに決まるので、読み込みが終わったこと（Update も使えること）も確かめる
const onVersion = (page, v, timeout) => until(page, (want) => document.readyState === 'complete' && !document.getElementById('boot') && window.Tsuzuri && window.Tsuzuri.VERSION && window.Tsuzuri.Update && window.Tsuzuri.VERSION.id === want, v, timeout);
const state = (page) => page.evaluate(() => window.Tsuzuri.Update.state);
/** ほかのアプリへ移って、また戻ってきたことにする */
const resume = (page) => page.evaluate(() => {
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
  document.dispatchEvent(new Event('visibilitychange'));
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' });
  document.dispatchEvent(new Event('visibilitychange'));
});
const fetchedWithHash = () => log.filter((l) => /\?v=[0-9a-f]{16}$/.test(l)).map((l) => l.replace(/^\//, '').replace(/\?v=.*$/, '')).sort();

let browser = null;
(async () => {
  await new Promise((r) => server.listen(PORT, '127.0.0.1', r));
  const v1 = build();
  // Google Fonts には取りに行かない（この環境ではつながらないため、すぐ失敗するようにする）。
  // Playwright の通信の差し替え（route）は使わない：使うと Chrome が、開き直すたびに新しい版を取り込み終えるまで待ったり、
  // 同じ版を入れ直したりする（ふだんの利用では起きない）ため
  browser = await chromium.launch({ args: ['--host-resolver-rules=MAP fonts.googleapis.com 127.0.0.1:9, MAP fonts.gstatic.com 127.0.0.1:9'] });
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 820 } });
  await ctx.addInitScript(() => { try { localStorage.setItem('tsuzuri.tourAutoStarted', 'true'); localStorage.setItem('tsuzuri.tutorialVer', '4'); localStorage.setItem('tsuzuri.tipsOff', 'true'); } catch (e) { /* なし */ } });
  if (process.env.DEBUG) {
    await ctx.addInitScript(() => {
      const log = (...a) => console.log('[dbg]', Math.round(performance.now()), ...a);
      if (navigator.serviceWorker) navigator.serviceWorker.addEventListener('message', (e) => { if (e.data && e.data.type !== 'progress') log('msg', e.data.type); });
      addEventListener('DOMContentLoaded', () => { const T = window.Tsuzuri; if (T && T.Update) T.Update.on((u) => log('state', u.state)); log('loaded', T && T.VERSION && T.VERSION.id); });
    });
  }
  const page = await ctx.newPage();
  if (process.env.DEBUG) page.on('console', (m) => { if (m.text().startsWith('[dbg]')) console.log('      ', m.text()); });
  const errs = [];
  const watchErrors = (p, tag) => {
    p.on('pageerror', (e) => errs.push(tag + ' ' + e.message));
    p.on('console', (m) => { if (m.type() === 'error' && !/ERR_FAILED|ERR_INTERNET_DISCONNECTED|Failed to load resource|fonts|An unknown error occurred when fetching the script|Failed to update a ServiceWorker/.test(m.text())) errs.push(tag + ' ' + m.text()); });
  };
  watchErrors(page, '[1]');
  let navs = 0;
  page.on('framenavigated', (f) => { if (f === page.mainFrame()) navs++; });

  console.log('起動の読み込み画面');
  await page.goto(BASE + 'index.html', { waitUntil: 'commit' });
  ok(await until(page, () => !!document.getElementById('boot'), null, 5000), '開いてすぐ読み込み画面が出る');
  ok(await until(page, appReady) === v1, '用意ができたら読み込み画面が消える（版 ' + v1 + '）');
  ok(!(await page.evaluate(() => document.getElementById('app').hasAttribute('inert'))), '読み込み画面が消えたら、アプリに触れる');
  await until(page, () => !!(navigator.serviceWorker && navigator.serviceWorker.controller), null, 15000);
  await page.reload();
  ok(await until(page, appReady) === v1, 'サービスワーカーから開ける');
  ok(['latest', 'idle', 'checking'].includes(await state(page)), '新しい版がないときは何もしない（' + (await state(page)) + '）');

  console.log('開いたときに新しい版を取り込む');
  bump('js/views/ideas.js');
  const v2 = build();
  log = [];
  navs = 0;
  await page.reload();
  ok(await onVersion(page, v2), '開き直すと、読み込み画面のまま新しい版を取り込んで、新しい版で開く（' + v1 + ' → ' + v2 + '）');
  ok(navs >= 2, '自分で開き直した（' + navs + ' 回）');
  ok(await until(page, () => { const t = document.getElementById('toast'); return t && /新しい版.*になりました/.test(t.textContent) && t.className.includes('show'); }, null, 4000), '「新しい版になりました」と知らせる');
  ok(JSON.stringify(fetchedWithHash()) === JSON.stringify(['js/version.js', 'js/views/ideas.js']), '変わったファイルだけ取り寄せる：' + fetchedWithHash().join('、'));

  console.log('使っている途中の新しい版');
  bump('js/views/ideas.js');
  const v3 = build();
  await page.evaluate(() => window.Tsuzuri.Update.check());
  ok(await until(page, () => window.Tsuzuri.Update.state === 'ready', null, 15000), '取り込みが済む');
  ok(await until(page, () => { const b = document.querySelector('.update-bar'); return b && !b.hidden && /新しい版/.test(b.textContent); }, null, 3000), '書いている途中は開き直さず、下に「新しい版があります」を出す');
  ok(await page.evaluate(() => window.Tsuzuri.VERSION.id) === v2, 'その間は今の版のまま');
  {
    // 横にしたスマートフォンでも、知らせが画面の外にはみ出さず、左の列（画面を切り替える所）に重ならない
    const was = page.viewportSize(); const cdp = await page.context().newCDPSession(page); const bad = [];
    await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true });
    for (const [w, h] of [[640, 300], [740, 336], [780, 360], [844, 390], [915, 412], [360, 640], [1280, 800]]) {
      await page.setViewportSize({ width: w, height: h }); await page.waitForTimeout(80);
      const r = await page.evaluate(() => { const b = document.querySelector('.update-bar').getBoundingClientRect(); const s = document.querySelector('#sidebar').getBoundingClientRect(); return { in: b.left >= 0 && b.right <= innerWidth && b.top >= 0 && b.bottom <= innerHeight, apart: b.right <= s.left + 0.5 || b.left >= s.right - 0.5 || b.bottom <= s.top + 0.5 || b.top >= s.bottom - 0.5, x: [b.left, b.right, b.top, b.bottom].map(Math.round).join() }; });
      if (!r.in || !r.apart) bad.push(`${w}×${h}：${r.x}`);
    }
    ok(!bad.length, 'その知らせは、縦でも横でも、画面の中にぜんぶ見える' + (bad.length ? '：' + bad.join('／') : ''));
    await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: false }); await page.setViewportSize(was); await cdp.detach();
  }
  await resume(page);
  ok(await onVersion(page, v3), 'ほかのアプリから戻ってきたら、新しい版で開き直す（' + v3 + '）');

  console.log('ダイアログを開いているときは、自動では開き直さない');
  await page.locator('.nav-settings').click();
  await page.locator('.modal .tab', { hasText: 'データ' }).click();
  bump('css/app.css');
  const v4 = build();
  await page.evaluate(() => window.Tsuzuri.Update.check());
  ok(await until(page, () => window.Tsuzuri.Update.state === 'ready', null, 15000), '取り込みが済む');
  await resume(page);
  await page.waitForTimeout(1200);
  ok(await page.evaluate(() => window.Tsuzuri.VERSION.id) === v3 && await page.locator('.modal').count() === 1, '設定を開いている間は開き直さない');
  ok(await until(page, () => /準備ができました/.test((document.querySelector('.app-version') || {}).textContent || ''), null, 3000), '設定の「アプリの版と更新」に、新しい版の準備ができたと出る');
  await page.locator('.app-version .btn', { hasText: '今すぐ更新' }).click();
  ok(await onVersion(page, v4), '「今すぐ更新」で新しい版になる（' + v4 + '）');

  console.log('書きかけは保存してから開き直す');
  await page.getByRole('button', { name: 'サンプル作品を開く' }).click();
  await page.locator('.editor-input').waitFor({ timeout: 15000 });
  bump('js/views/ideas.js');
  const v5 = build();
  await page.evaluate(() => window.Tsuzuri.Update.check());
  ok(await until(page, () => window.Tsuzuri.Update.state === 'ready', null, 15000), '取り込みが済む');
  const mark = '更新の直前に書いた一文。';
  await page.locator('.editor-input').click();
  await page.keyboard.press('Control+End');
  await page.keyboard.insertText(mark);
  await page.locator('.update-bar .btn', { hasText: '今すぐ更新' }).click();
  ok(await onVersion(page, v5), '下の知らせの「今すぐ更新」で新しい版になる（' + v5 + '）');
  await page.locator('.editor-input').waitFor({ timeout: 15000 });
  ok((await page.locator('.editor-input').inputValue()).includes(mark), '直前に書いた文が残っている');

  console.log('中身が合わないファイルは取り込まない');
  bump('js/views/ideas.js');
  build();
  bump('js/views/ideas.js'); // sw.js に書いたハッシュと、配っている中身が違う状態（配信網に古い版が残っているときなど）
  await page.evaluate(() => window.Tsuzuri.Update.check());
  ok(await until(page, () => window.Tsuzuri.Update.state === 'failed', null, 15000), '取り込みをやめる（' + (await state(page)) + '）');
  ok(await page.evaluate(() => window.Tsuzuri.VERSION.id) === v5 && !(await page.locator('.update-bar:not([hidden])').count()), '今の版のまま使える');
  const v6 = build();
  await page.evaluate(() => window.Tsuzuri.Update.check());
  ok(await until(page, () => window.Tsuzuri.Update.state === 'ready', null, 15000), '直したら、次に確かめたときに取り込む');
  await page.locator('.update-bar .btn', { hasText: '今すぐ更新' }).click();
  ok(await onVersion(page, v6), '新しい版になる（' + v6 + '）');

  console.log('ほかのアプリから戻ってきたときに、新しい版を見つけたら');
  bump('js/views/ideas.js');
  const vR = build();
  await page.evaluate(() => { window.Tsuzuri.Update.lastCheck = 0; }); // 前に確かめてから1分たったことにする
  await resume(page);
  ok(await onVersion(page, vR), '触る前に取り込めたら、そのまま新しい版で開き直す（' + vR + '）');

  console.log('取り込みに時間がかかるとき（開いたとき）');
  delayV = 2500;
  ['js/views/ideas.js', 'js/views/lore.js', 'css/app.css'].forEach(bump);
  const vS = build();
  await page.reload({ waitUntil: 'commit' });
  ok(await until(page, () => { const b = document.getElementById('boot'); return !!(b && b.classList.contains('boot-determinate') && b.classList.contains('boot-show-msg') && /取り込んでいます/.test(b.textContent)); }, null, 6000), '読み込み画面に、取り込みの進み具合（棒と文字）が出る');
  ok(await onVersion(page, vS), '取り込み終えたら、新しい版で開く（' + vS + '）');
  delayV = 12000;
  bump('js/views/ideas.js');
  const vT = build();
  await page.reload({ waitUntil: 'commit' });
  const skip = page.locator('#boot .boot-action', { hasText: '今は更新しない' });
  ok(await skip.waitFor({ timeout: 9000 }).then(() => true, () => false), 'もっと時間がかかるときは「今は更新しない」を選べる');
  const tSkip = Date.now();
  await skip.click();
  ok(await until(page, () => !document.getElementById('boot') && window.Tsuzuri.VERSION.id, null, 3000) === vS, '選ぶと、今の版ですぐ使える（' + (Date.now() - tSkip) + 'ms）');
  ok(await until(page, () => { const b = document.querySelector('.update-bar'); return b && !b.hidden && /新しい版/.test(b.textContent); }, null, 25000), '取り込みが済んだら、下に「新しい版があります」を出す');
  delayV = 0;
  await page.locator('.update-bar .btn', { hasText: '今すぐ更新' }).click();
  ok(await onVersion(page, vT), '「今すぐ更新」で新しい版になる（' + vT + '）');

  console.log('同じ版のまま、自動の開き直しが続いているとき（繰り返しにしない）');
  await page.evaluate(() => { const n = Date.now(); const v = window.Tsuzuri.VERSION.id; sessionStorage.setItem('tsuzuri.updateReloads', JSON.stringify([{ t: n - 2000, v }, { t: n - 1000, v }])); });
  bump('js/views/ideas.js');
  const vL = build();
  await page.evaluate(() => { window.Tsuzuri.Update.lastCheck = 0; });
  await resume(page);
  ok(await until(page, () => { const b = document.querySelector('.update-bar'); return b && !b.hidden && /新しい版/.test(b.textContent); }, null, 15000) && await page.evaluate(() => window.Tsuzuri.VERSION.id) === vT, '自動では開き直さず、下に「新しい版があります」を出す');
  await page.locator('.update-bar .btn', { hasText: '今すぐ更新' }).click();
  ok(await onVersion(page, vL), '自分で「今すぐ更新」を押せば、新しい版になる（' + vL + '）');
  const cur = vL;

  console.log('ブラウザが同じ版をもう一度入れ直したとき');
  // 開発者ツールの「Update on reload」と同じく、開き直すたびにサービスワーカーを入れ直させる
  const cdp = await ctx.newCDPSession(page);
  await cdp.send('ServiceWorker.enable');
  let reinstalled = 0;
  const seenNew = new Set();
  cdp.on('ServiceWorker.workerVersionUpdated', (e) => e.versions.forEach((v) => { if (v.status === 'new' && !seenNew.has(v.versionId)) { seenNew.add(v.versionId); reinstalled++; } }));
  await cdp.send('ServiceWorker.setForceUpdateOnPageLoad', { forceUpdateOnPageLoad: true });
  log = [];
  await page.reload();
  ok(await onVersion(page, cur), '同じ版のまま開ける');
  await page.waitForTimeout(1500);
  await cdp.send('ServiceWorker.setForceUpdateOnPageLoad', { forceUpdateOnPageLoad: false });
  ok(reinstalled >= 1, 'ブラウザが入れ直した（' + reinstalled + ' 回）');
  ok(fetchedWithHash().length === 0, 'ファイルは取り寄せ直さない（' + fetchedWithHash().length + ' 件）');
  ok(['latest', 'idle', 'checking'].includes(await state(page)) && !(await page.locator('.update-bar:not([hidden])').count()), '「新しい版があります」とは出さない（' + (await state(page)) + '）');
  await cdp.detach();

  console.log('ネットにつながっていないとき');
  await ctx.setOffline(true);
  const t0 = Date.now();
  await page.reload();
  ok(await onVersion(page, cur, 8000), 'オフラインでも開ける');
  ok(Date.now() - t0 < 5000, '待たされない（' + (Date.now() - t0) + 'ms）');
  await ctx.setOffline(false);

  console.log('ほかの窓');
  const page2 = await ctx.newPage();
  watchErrors(page2, '[2]');
  await page2.goto(BASE + 'index.html');
  ok(await onVersion(page2, cur), '2つ目の窓も同じ版');
  bump('js/views/ideas.js');
  const v7 = build();
  await page.evaluate(() => window.Tsuzuri.Update.check());
  ok(await until(page, () => window.Tsuzuri.Update.state === 'ready', null, 15000), '1つ目の窓で取り込みが済む');
  await page.locator('.update-bar .btn', { hasText: '今すぐ更新' }).click();
  ok(await onVersion(page, v7), '1つ目の窓が新しい版になる');
  ok(await until(page2, () => { const b = document.querySelector('.update-bar'); return b && !b.hidden && /開き直すと使えます/.test(b.textContent); }, null, 8000), '2つ目の窓には「新しい版になりました。開き直すと使えます」と出る');
  ok(await page2.evaluate(() => window.Tsuzuri.VERSION.id) === cur, '2つ目の窓は勝手に開き直さない');
  await page2.locator('.update-bar .btn', { hasText: '今すぐ更新' }).click();
  ok(await onVersion(page2, v7), '2つ目の窓も新しい版になる');
  await page2.close();

  console.log('前の作りの版（サービスワーカーに一覧がない版）から');
  const OLD = fs.mkdtempSync(path.join(os.tmpdir(), 'tsuzuri-legacy-'));
  execFileSync('sh', ['-c', `git -C "${REPO}" archive ${process.env.LEGACY || 'a763d04'} index.html manifest.webmanifest css js icons sw.js | tar -x -C "${OLD}"`]);
  const ctx2 = await browser.newContext({ viewport: { width: 1280, height: 820 } });
  await ctx2.addInitScript(() => { try { localStorage.setItem('tsuzuri.tourAutoStarted', 'true'); localStorage.setItem('tsuzuri.tutorialVer', '4'); localStorage.setItem('tsuzuri.tipsOff', 'true'); } catch (e) { /* なし */ } });
  const p3 = await ctx2.newPage();
  watchErrors(p3, '[3]');
  root = OLD;
  await p3.goto(BASE + 'index.html');
  await until(p3, () => !!(navigator.serviceWorker && navigator.serviceWorker.controller), null, 15000);
  ok(await p3.evaluate(() => !window.Tsuzuri.VERSION && !!navigator.serviceWorker.controller), '前の作りの版で開いている');
  root = SITE; // サイトを新しい版にする
  await p3.reload();
  await p3.waitForTimeout(1500);
  ok(await until(p3, () => new Promise((res) => {
    const c = navigator.serviceWorker.controller;
    if (!c) { res(false); return; }
    const ch = new MessageChannel();
    ch.port1.onmessage = (e) => res(!!(e.data && e.data.version));
    c.postMessage({ type: 'VERSION' }, [ch.port2]);
    setTimeout(() => res(false), 800);
  }), null, 20000), '新しい作りのサービスワーカーに入れ替わる（前の版の画面は「入れ替えて」と頼めないので、自分で入れ替わる）');
  await p3.reload();
  ok(await onVersion(p3, v7), '次に開いたときは新しい版（読み込み画面つき）');
  await ctx2.close();

  ok(errs.length === 0, 'エラーなし ' + errs.join(' | '));
  await browser.close();
  server.close();
  fs.rmSync(SITE, { recursive: true, force: true });
  fs.rmSync(OLD, { recursive: true, force: true });
  console.log(failed ? `確認できなかった項目：${failed}` : 'すべて確認できました');
})().catch(async (e) => {
  console.error(e);
  process.exitCode = 1;
  if (browser) await browser.close().catch(() => {});
  server.close();
});
