// 使い方ツアーの確認（任意）。Playwright が必要です。
//   python3 -m http.server 8765 &   （リポジトリ直下で）
//   node tests/e2e-tour.js
// すべてのツアーの、すべての手順で、案内する場所が画面に見つかることを、パソコンとスマートフォンの幅で確かめる。
const { chromium, devices } = require('playwright');

const BASE = process.env.BASE_URL || 'http://127.0.0.1:8765/index.html';
function assert(cond, msg) {
  if (!cond) throw new Error('確認失敗: ' + msg);
  console.log('  ✓ ' + msg);
}

async function run(browser, label, ctxOpts) {
  console.log(label);
  const ctx = await browser.newContext(ctxOpts);
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
  await page.route(/wik(ipedia|tionary)\.org/, (r) => r.abort());
  await page.goto(BASE);
  await page.waitForTimeout(400);
  // はじめて開いたときのおすすめから始める
  assert(await page.locator('.tour-welcome').count() === 1, 'はじめて開くと、ツアーのおすすめが出る');
  await page.getByRole('button', { name: 'ツアーを始める' }).click();
  const ids = await page.evaluate(() => Tsuzuri.Tour.ORDER);
  for (const id of ids) {
    if (id !== 'intro') await page.evaluate((x) => Tsuzuri.Tour.start(x), id);
    const n = await page.evaluate((x) => Tsuzuri.Tour.TOURS[x].steps.length, id);
    const missing = [];
    for (let i = 0; i < n; i++) {
      await page.waitForFunction(() => { const p = document.querySelector('.tour-pop'); return p && !p.classList.contains('loading') && document.querySelector('.tour-title'); }, null, { timeout: 8000 });
      await page.waitForTimeout(320); // 吹き出しが動き終わるまで
      const info = await page.evaluate(() => {
        const spot = document.querySelector('.tour-spot');
        const pop = document.querySelector('.tour-pop').getBoundingClientRect();
        return { t: document.querySelector('.tour-title').textContent, spot: !spot.hidden, inView: pop.left >= 0 && pop.top >= 0 && pop.right <= innerWidth + 1 && pop.bottom <= innerHeight + 1 };
      });
      if (!info.spot || !info.inView) missing.push(`${i + 1}:${info.t}${info.inView ? '' : '（吹き出しが画面の外）'}`);
      await page.keyboard.press('ArrowRight');
    }
    await page.waitForTimeout(250);
    const title = await page.evaluate((x) => Tsuzuri.Tour.TOURS[x].title, id);
    assert(!missing.length && !(await page.evaluate(() => Tsuzuri.Tour.isActive())), `ツアー「${title}」：全${n}手順すべてで案内する場所を照らし、最後に閉じる${missing.length ? '（見つからない：' + missing.join('、') + '）' : ''}`);
  }
  assert((await page.evaluate(() => Tsuzuri.Tour.done().length)) === ids.length, '見終えたツアーに印が付く');
  // 「使い方」から開き、Esc で途中で終える
  // パソコンは左の列の「使い方」、スマートフォンは「設定」の中から開く
  if (await page.locator('.nav-help').isVisible()) await page.locator('.nav-help').click();
  else { await page.locator('.nav-settings').click(); await page.getByRole('button', { name: /使い方（ツアー/ }).click(); }
  await page.waitForTimeout(200);
  assert(await page.locator('.modal .tour-item').count() === ids.length && await page.locator('.modal .tour-faq details').count() >= 3, '「使い方」にツアーの一覧とよくある質問が出る');
  await page.locator('.modal .tour-item').nth(1).click();
  await page.waitForSelector('.tour-pop .tour-title');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(150);
  assert(!(await page.evaluate(() => Tsuzuri.Tour.isActive())) && await page.locator('.tour-layer').count() === 0, 'Esc でツアーを途中で終えられる');
  assert(await page.evaluate(() => Tsuzuri.App.project.entries.length > 5 && /サンプル/.test(Tsuzuri.App.project.title)), 'ツアーはサンプル作品の上で行う');
  assert(errors.length === 0, 'エラーなし ' + errors.join(' / '));
  await ctx.close();
}

(async () => {
  const browser = await chromium.launch();
  try {
    await run(browser, 'パソコンの幅', { viewport: { width: 1366, height: 860 } });
    await run(browser, 'スマートフォンの幅', Object.assign({}, devices['iPhone 13']));
    console.log('すべて成功');
  } catch (e) {
    console.error(e.message);
    process.exitCode = 1;
  } finally {
    await browser.close();
  }
})();
