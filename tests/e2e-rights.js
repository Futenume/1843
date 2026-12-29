// 権利（© の表示と、使うときの決まり）
//   python3 -m http.server 8765 &   （リポジトリ直下で） のあとに  node tests/e2e-rights.js
// ・作品の一覧のいちばん下に © の文があり、「権利と、使うときの決まり」で、小さな画面が開く。設定の「データ」と「質問する」からも読める
// ・ほかの人が作った部品の決まりを読める（オフラインでも。1ファイル版では、中に入っている文を、その場で見せる）
// ・幅320pxのスマートフォンから、横画面・パソコンまで、はみ出さない・押しやすい・字の濃さが足りる
const { chromium } = require('playwright');
const { join } = require('node:path');
const { readFileSync } = require('node:fs');
const BASE = process.env.BASE_URL || 'http://127.0.0.1:8765/index.html';
const DIST = 'file://' + join(__dirname, '..', 'dist', 'tsuzuri.html');
const LICENCE = readFileSync(join(__dirname, '..', 'js', 'vendor', 'THIRD_PARTY_LICENSES.txt'), 'utf8');
const LINE = '© 2026 不貞腐ヌメラ 無断での複製・再配布はご遠慮ください';
const DUTY = '夢筆は、個人が無料で公開しているアプリです。気をつけて作っていますが、いつでも正しく動くことや、作品が消えないことは、お約束できません。作品はあなたの端末の中だけにあり、作者は写しを持っていません。大切な作品は、ときどきバックアップを書き出してください。わざとや大きな不注意があった場合を除き、作者は損害の責任を負いかねます。';
let ng = 0;
const ok = (c, m) => { if (!c) ng++; console.log((c ? '  ✓ ' : '  ✗ ') + m); };

async function open(browser, dev, theme, url = BASE, sw = 'block') {
  const ctx = await browser.newContext(Object.assign({ serviceWorkers: sw, locale: 'ja-JP', timezoneId: 'Asia/Tokyo' }, dev));
  await ctx.addInitScript((t) => {
    if (!/^(http|file)/.test(location.protocol)) return;
    try {
      ['tourAutoStarted', 'tourOffered', 'renameNoticed', 'tipsOff'].forEach((k) => localStorage.setItem('tsuzuri.' + k, 'true'));
      localStorage.setItem('tsuzuri.tutorialVer', '4'); localStorage.setItem('tsuzuri.newsSeen', '"2999-01-01"');
      if (t) localStorage.setItem('tsuzuri.settings', JSON.stringify({ theme: t }));
    } catch (e) { /* なし */ }
  }, theme);
  const page = await ctx.newPage(); const errs = []; const out = [];
  page.on('pageerror', (e) => errs.push(e.message));
  await page.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
  page.on('request', (r) => { if (/^https?:/.test(r.url()) && !/^(127\.0\.0\.1|localhost)$/.test(new URL(r.url()).hostname) && !/fonts\./.test(r.url())) out.push(r.url()); });
  await page.goto(url);
  await page.waitForFunction(() => window.Tsuzuri && Tsuzuri.App && Tsuzuri.App.openProject && document.querySelector('.home-feedback') && !document.getElementById('boot'));
  return { ctx, page, errs, out };
}
const title = (page) => page.evaluate(() => { const l = [...document.querySelectorAll('.modal-header h2')]; return l.length ? l[l.length - 1].textContent : ''; });
const shut = async (page) => { await page.evaluate(() => [...document.querySelectorAll('.modal-header button[title="閉じる"]')].pop().click()); await page.waitForTimeout(250); };

async function read(browser, name, dev) {
  console.log(`${name}：読める所`);
  const phone = !!dev.isMobile;
  const { ctx, page, errs, out } = await open(browser, dev);
  const press = (loc) => (phone ? loc.tap() : loc.click());
  const foot = page.locator('.home-rights');
  ok(await foot.count() === 1 && (await foot.locator('.rights-line').innerText()).replace(/\s+/g, ' ') === LINE, '作品の一覧のいちばん下に、© の文がある');
  ok(await page.evaluate(() => { const f = document.querySelector('.home-rights'); return f.parentElement.lastElementChild === f && f.previousElementSibling.classList.contains('home-feedback'); }), '「感想を送る」の下（いちばん最後）にある');
  await foot.scrollIntoViewIfNeeded();
  await press(foot.getByRole('button', { name: '権利と、使うときの決まり' }));
  await page.waitForSelector('.modal .rights-list');
  const heads = await page.locator('.modal .rights-list dt').allTextContents(); const text = await page.locator('.modal .rights-list').innerText();
  ok(await title(page) === '権利と、使うときの決まり' && heads.join('・') === 'あなたの作品・責任について・夢筆の写し・ほかの人が作った部品・投稿サイト', '「権利と、使うときの決まり」を押すと、5つの決まりが読める');
  const duty = page.locator('.modal .rights-list > div').nth(1).locator('dd');
  ok(await duty.textContent() === DUTY && await duty.locator('.rights-say').count() === 5, '「責任について」の文が、決めたとおりに、1文ずつ行を分けて出る');
  ok(/あなたのものです。投稿や販売に使うとき、夢筆への連絡や支払いは要りません/.test(text) && /自分の端末に取っておくのは、かまいません/.test(text) && /公式アプリではありません/.test(text) && /登録商標です/.test(text), '作品は書いた人のもの・自分で使う写しはかまわない・投稿サイトの公式アプリではない、と書いてある');
  // 部品の決まり
  const link = page.locator('.modal .rights-more a');
  const [pop] = await Promise.all([ctx.waitForEvent('page'), press(link)]);
  await pop.waitForLoadState();
  ok(/THIRD_PARTY_LICENSES\.txt$/.test(pop.url()) && (await pop.evaluate(() => document.body.innerText)).length > 20000 && !(await pop.evaluate(() => !!window.opener)), '「部品の決まりを読む」で、新しいタブに決まりの文が出る');
  await pop.close(); await page.bringToFront();
  // 閉じ方：Esc か、× で閉じて、元の所に戻る
  if (phone) await shut(page); else { await page.keyboard.press('Escape'); await page.waitForTimeout(250); }
  ok(await page.locator('.modal').count() === 0 && await page.evaluate(() => document.activeElement === document.querySelector('.home-rights .link-btn')), '閉じると、押したボタンに戻る');
  // 設定の「データ」
  await page.evaluate(() => Tsuzuri.App.openSettings('data'));
  await page.waitForSelector('.settings .rights-list');
  ok((await page.locator('.settings .rights .rights-line').innerText()).replace(/\s+/g, ' ') === LINE && await page.locator('.settings .rights h3').innerText() === '権利' && await page.locator('.settings .rights-list dt').count() === 5 && (await page.locator('.settings .rights-list').textContent()).includes(DUTY), '設定の「データ」にも、同じ決まりがある');
  await shut(page);
  await page.evaluate(() => Tsuzuri.AskView.open({ q: '作品が消えたら責任を取ってくれますか？' }));
  await page.waitForSelector('.ask-main .ask-card');
  const first = await page.locator('.ask-main .ask-card').first().innerText();
  ok(/作品が消えたときなどの責任は、どうなりますか？/.test(first) && DUTY.match(/[^。]+。/g).every((t) => first.includes(t)), '「質問する」でも、責任についての同じ文を答える');
  await shut(page);
  // 質問する
  await page.evaluate(() => Tsuzuri.AskView.open({ q: '書いた小説の著作権はだれのもの？' }));
  await page.waitForSelector('.ask-main .ask-card');
  const card = page.locator('.ask-main .ask-card').first();
  ok(/夢筆で書いた作品の権利は、だれのものですか？/.test(await card.innerText()) && /あなたのものです/.test(await card.innerText()), '「質問する」でも答える');
  await press(card.getByRole('button', { name: /「権利と、使うときの決まり」を開く/ }));
  await page.waitForTimeout(400);
  ok(await title(page) === '権利と、使うときの決まり', '答えから、決まりを開ける');
  ok(errs.length === 0 && out.length === 0, 'エラーなし・外には何もつながない ' + errs.concat(out).join(' / '));
  await ctx.close();
}

async function look(browser) {
  console.log('大きさと色');
  const lum = (c) => { const v = c.map((x) => { x /= 255; return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4); }); return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]; };
  const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
  for (const [w, h, theme] of [[320, 568, 'light'], [360, 740, 'dark'], [412, 860, 'sepia'], [740, 336, 'light'], [820, 1100, 'dark'], [1280, 760, 'sepia']]) {
    const phone = w < 1000;
    const { ctx, page } = await open(browser, { viewport: { width: w, height: h }, isMobile: phone, hasTouch: phone }, theme);
    await page.locator('.home-rights').scrollIntoViewIfNeeded(); await page.waitForTimeout(400);
    const see = (sel, back) => page.evaluate(([s, b]) => {
      const c = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
      const rgb = (v) => { c.clearRect(0, 0, 1, 1); c.fillStyle = v; c.fillRect(0, 0, 1, 1); return [...c.getImageData(0, 0, 1, 1).data].slice(0, 3); };
      const el = document.querySelector(s); const r = el.getBoundingClientRect(); const nav = document.querySelector('#sidebar'); const n = nav.getBoundingClientRect();
      const under = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      return { in: r.left >= -0.5 && r.right <= innerWidth + 0.5, bottom: Math.round(r.bottom), over: document.documentElement.scrollWidth - innerWidth, seen: !!under && el.contains(under), nav: Math.round(n.top),
        ink: [...el.querySelectorAll('p, button, a, dt, dd')].map((e) => rgb(getComputedStyle(e).color)), back: rgb(getComputedStyle(document.querySelector(b)).backgroundColor),
        small: [...el.querySelectorAll('button, a')].filter((e) => e.getBoundingClientRect().height < 43.5).length };
    }, [sel, back]);
    const a = await see('.home-rights', 'body');
    const pale = a.ink.map((x) => ratio(x, a.back)).filter((x) => x < 4.5);
    ok(a.in && a.over <= 0 && a.seen && (!phone || a.small === 0) && !pale.length, `${w}×${h}（${theme}）：一覧の下の © は、画面の中に収まり、読める${pale.length ? '・薄い ' + pale.map((x) => x.toFixed(2)) : ''}`);
    await page.evaluate(() => Tsuzuri.Rights.open()); await page.waitForSelector('.modal .rights-list'); await page.waitForTimeout(300);
    const b = await see('.modal .rights', '.modal'); const s = await page.evaluate(() => { const m = document.querySelector('.modal'); const r = m.getBoundingClientRect(); const x = m.querySelector('.modal-body'); return { fit: r.top >= 0 && r.bottom <= innerHeight + 0.5 && r.left >= 0 && r.right <= innerWidth + 0.5, over: x.scrollWidth - x.clientWidth, top: x.scrollTop, body: x.clientHeight }; });
    const pale2 = b.ink.map((x) => ratio(x, b.back)).filter((x) => x < 4.5);
    ok(s.fit && s.over <= 0 && s.top === 0 && s.body >= 150 && (!phone || b.small === 0) && !pale2.length, `${w}×${h}（${theme}）：決まりの画面が、はみ出さず、上から読める${pale2.length ? '・薄い ' + pale2.map((x) => x.toFixed(2)) : ''}`);
    await ctx.close();
  }
}

/** 1ファイル版（ファイルを直接開く）と、オフライン */
async function apart(browser) {
  console.log('1ファイル版・オフライン');
  const t = await open(browser, { viewport: { width: 1280, height: 800 } }, null, DIST);
  await t.page.locator('.home-rights button').click(); await t.page.waitForSelector('.modal .rights-list');
  await t.page.locator('.modal .rights-more button').click(); await t.page.waitForSelector('.rights-parts');
  const got = await t.page.locator('.rights-parts').textContent();
  ok(await title(t.page) === 'ほかの人が作った部品の決まり' && got === LICENCE.trim(), '1ファイル版：中に入っている決まりの文が、そのまま、全部読める');
  ok(await t.page.evaluate(() => { const b = document.querySelector('.rights-parts').closest('.modal-body'); return b.scrollWidth <= b.clientWidth && b.scrollHeight > b.clientHeight; }), '1ファイル版：長い文も、横にはみ出さず、下へ送って読める');
  ok(!t.errs.length && !t.out.length, '1ファイル版：エラーなし・外には何もつながない ' + t.errs.concat(t.out).join(' / '));
  await t.ctx.close();
  const s = await open(browser, { viewport: { width: 412, height: 860 }, isMobile: true, hasTouch: true }, null, BASE, 'allow');
  await s.page.waitForFunction(() => navigator.serviceWorker.controller || navigator.serviceWorker.ready.then((r) => !!r.active), null, { timeout: 60000 });
  await s.page.reload(); await s.page.waitForFunction(() => !!navigator.serviceWorker.controller && document.querySelector('.home-rights') && !document.getElementById('boot'), null, { timeout: 30000 });
  await s.ctx.setOffline(true);
  await s.page.locator('.home-rights').scrollIntoViewIfNeeded();
  await s.page.locator('.home-rights button').tap(); await s.page.waitForSelector('.modal .rights-list');
  const [pop] = await Promise.all([s.ctx.waitForEvent('page'), s.page.locator('.modal .rights-more a').tap()]);
  await pop.waitForLoadState();
  ok((await pop.evaluate(() => document.body.innerText)).length > 20000, 'オフラインでも、部品の決まりが読める');
  await s.ctx.close();
  // プライバシーポリシーのページ（スクリプトを使わない1枚のページ）
  const c = await browser.newContext({ javaScriptEnabled: false }); const p = await c.newPage();
  await p.goto(BASE.replace(/index\.html$/, 'privacy.html'));
  ok(await p.locator('p.rights').innerText() === LINE, 'プライバシーポリシーのページの下にも、© の文がある');
  await c.close();
}

(async () => {
  const browser = await chromium.launch();
  try {
    await read(browser, 'パソコン', { viewport: { width: 1280, height: 820 } });
    await read(browser, 'スマートフォン', { viewport: { width: 412, height: 860 }, isMobile: true, hasTouch: true });
    await look(browser);
    await apart(browser);
  } catch (e) { ng++; console.log('  ✗ 途中で止まりました：' + e.stack); }
  await browser.close();
  console.log(ng ? 'うまくいかない所があります' : 'すべて成功'); process.exit(ng ? 1 : 0);
})();
