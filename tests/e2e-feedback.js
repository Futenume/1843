// 「感想を送る」：押すと、作者の Google フォームが新しいタブで開く。
//   python3 -m http.server 8765 &   （リポジトリ直下で） のあとに  node tests/e2e-feedback.js
// ・置く所は、作品の一覧のいちばん下・設定のいちばん上・「使い方」のいちばん下
// ・開くのは決まったアドレスだけ。作品の名前などを付けない・どこから来たか（リファラー）も送らない・押すまで何も読みに行かない
// ・新しいタブで開くことを、押す前に知らせる。書いている画面はそのまま
// ・インターネットにつながっていないときは、開かずに知らせる
// ・プライバシーポリシーにも書いてある
// （本物のフォームには何も送らない。docs.google.com への通信は、このテストの中で受け止める）
const { chromium, devices } = require('playwright');
const BASE = process.env.BASE_URL || 'http://127.0.0.1:8765/index.html';
const FORM = 'https://docs.google.com/forms/d/e/1FAIpQLSfTLJoTrgKlwA7m2_moVcFnbOiAeY6CLbxvWJYoSeCA3V-euw/viewform';
let ng = 0;
const ok = (c, m) => { if (!c) ng++; console.log((c ? '  ✓ ' : '  ✗ ') + m); };

async function run(browser, name, dev) {
  console.log(name);
  const phone = !!dev.isMobile;
  const ctx = await browser.newContext(Object.assign({ serviceWorkers: 'block' }, dev));
  await ctx.addInitScript(() => { try { ['tourAutoStarted', 'tourOffered', 'renameNoticed'].forEach((k) => localStorage.setItem('tsuzuri.' + k, 'true')); localStorage.setItem('tsuzuri.tutorialVer', '4'); localStorage.setItem('tsuzuri.tipsOff', 'true'); } catch (e) { /* なし */ } });
  const google = [];
  await ctx.route(/docs\.google\.com/, (r) => { google.push({ url: r.request().url(), method: r.request().method(), ref: r.request().headers().referer || '' }); r.fulfill({ status: 200, contentType: 'text/html', body: '<title>フォーム（テスト用）</title>' }); });
  await ctx.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
  const page = await ctx.newPage(); const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  await page.addInitScript(() => { window.__csp = []; document.addEventListener('securitypolicyviolation', (e) => window.__csp.push(e.violatedDirective + ' ' + e.blockedURI)); });
  await page.goto(BASE);
  await page.waitForSelector('.home-feedback .feedback-link');
  await page.evaluate(async () => { const p = Tsuzuri.Store.newProject('ひみつの題名'); await Tsuzuri.Store.saveProject(p); await Tsuzuri.App.openProject(p.id, 'write'); await Tsuzuri.App.saveNow(); Tsuzuri.App.navigate('home'); });
  await page.waitForSelector('.project-card');
  await page.waitForSelector('.home-feedback .feedback-link');

  const check = (sel) => page.evaluate((s) => {
    const a = document.querySelector(s); if (!a) return null;
    // 横に動かさないと見えない所に置いていないか（入れ物の幅からはみ出していないか）
    const clipped = (el) => { for (let p = el.parentElement; p; p = p.parentElement) { if (p.scrollWidth > p.clientWidth + 1 && getComputedStyle(p).overflowX !== 'visible') { const b = p.getBoundingClientRect(); const x = el.getBoundingClientRect(); if (x.right + p.scrollLeft > b.right + 1) return true; } } return false; };
    a.scrollIntoView({ block: 'center' }); const r = a.getBoundingClientRect();
    return { href: a.getAttribute('href'), target: a.target, rel: a.rel, name: a.textContent, h: Math.round(r.height), inside: r.left >= 0 && r.right <= innerWidth + 0.5 && !clipped(a), n: document.querySelectorAll(s).length };
  }, sel);
  const same = (x, where) => ok(x && x.n === 1 && x.href === FORM && x.target === '_blank' && /noopener/.test(x.rel) && /noreferrer/.test(x.rel) && /^感想を送る/.test(x.name) && /新しいタブで開きます/.test(x.name) && x.inside && (!phone || x.h >= 44),
    `${where}に「感想を送る」がある（決まったアドレスだけ・新しいタブで開くことを知らせる${phone ? '・高さ' + (x && x.h) + 'px' : ''}）`);

  const h = await check('.home-feedback .feedback-link');
  same(h, '作品の一覧のいちばん下');
  const home = await page.evaluate(() => { const s = document.querySelector('.home-feedback'); const n = s.nextElementSibling; return { last: !n || (n.matches('.home-rights') && !n.nextElementSibling), text: s.textContent, wide: document.documentElement.scrollWidth <= innerWidth + 1 }; });
  ok(home.last && /困った所/.test(home.text) && /作品の中身は送りません/.test(home.text) && home.wide, '画面の終わり（あとに来るのは © の行だけ）にあり、何のために聞くのかと、作品の中身は送らないことを書いている');
  ok(google.length === 0, '押すまでは、Google に何も読みに行かない');
  // 見えない文（読み上げだけの文）が、画面の外に場所を作って、画面ごと上へずれないこと
  const page0 = await page.evaluate(() => { document.querySelector('.home-feedback .feedback-link').scrollIntoView({ block: 'start' }); return { extra: document.documentElement.scrollHeight - innerHeight, y: scrollY + document.body.scrollTop }; });
  ok(page0.extra <= 0 && page0.y === 0, `画面の下に、余分な空きができない（${page0.extra}px）`);

  // 押す：新しいタブで、決まったアドレスだけが開く
  const [pop] = await Promise.all([ctx.waitForEvent('page'), phone ? page.locator('.home-feedback .feedback-link').tap() : page.locator('.home-feedback .feedback-link').click()]);
  await pop.waitForLoadState();
  ok(pop.url() === FORM && google.length === 1 && google[0].method === 'GET' && google[0].ref === '', '押すと、新しいタブでフォームが開く（作品の名前も、どこから来たかも付けない）');
  ok(!(await pop.evaluate(() => !!window.opener)) && await page.evaluate(() => Tsuzuri.App.route) === 'home', '開いたページから、夢筆の画面を触れない。夢筆の画面はそのまま');
  await pop.close();

  // つながっていないとき
  await ctx.setOffline(true);
  let opened = 0; ctx.on('page', () => { opened++; });
  await page.locator('.home-feedback .feedback-link').click(); await page.waitForTimeout(400);
  ok(opened === 0 && /つながっていない/.test(await page.evaluate(() => (document.getElementById('toast') || {}).textContent || '')), 'インターネットにつながっていないときは、開かずに知らせる');
  await ctx.setOffline(false);

  // 設定・使い方
  await page.evaluate(() => Tsuzuri.App.openSettings());
  same(await check('.settings .feedback-link'), '設定のいちばん上');
  await page.evaluate(() => { document.querySelectorAll('.modal-overlay').forEach((o) => o.remove()); Tsuzuri.Tour.menu(); });
  same(await check('.tour-feedback .feedback-link'), '「使い方」のいちばん下');

  // プライバシーポリシー
  const pol = await ctx.newPage(); await pol.goto(BASE.replace(/index\.html$/, '') + 'privacy.html');
  const t = await pol.locator('body').textContent();
  ok(/感想を送る/.test(t) && /Google フォーム/.test(t) && /作品や設定を付けて送ることはありません/.test(t), 'プライバシーポリシーに、感想のフォームのことを書いている');
  ok(errs.length === 0 && (await page.evaluate(() => window.__csp)).length === 0, 'エラーも、CSP の違反もない ' + errs.join(' / '));
  await ctx.close();
}

(async () => {
  const browser = await chromium.launch();
  try {
    await run(browser, 'パソコン', { viewport: { width: 1280, height: 820 } });
    await run(browser, 'スマートフォン', Object.assign({}, devices['Galaxy S9+']));
  } catch (e) { ng++; console.log('  ✗ 途中で止まりました：' + e.stack); }
  await browser.close();
  console.log(ng ? 'うまくいかない所があります' : 'すべて成功'); process.exit(ng ? 1 : 0);
})();
