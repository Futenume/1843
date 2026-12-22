// 書く画面で、画面を暗くしない（Screen Wake Lock）の確認（任意）。Playwright が必要です。
//   node tools/build.mjs のあとで python3 -m http.server 8765 &   （リポジトリ直下で）
//   node tests/e2e-keepawake.js
// ・書く画面を開く・打つ・触れると、画面をつけておく（navigator.wakeLock.request('screen')）
// ・触れないまま決まった時間（本番は 5 分。テストでは短くする）がたつと手放す。触れると、また取る
// ・裏に回ると端末が手放すので、表に戻ったときに時間内なら取り直す（時間を過ぎていたら取らない）
// ・ほかの画面へ移る・ロックの画面が出る・設定で切ると手放す
// ・断られても（電池の節約中など）エラーにしない。使えないブラウザでは、設定の欄を押せなくして理由を書く
// 本物の画面の明かりは変えられないので、navigator.wakeLock をまねたもので「取った・手放した」を数える
const { chromium, devices } = require('playwright');
function ok(c, m) { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) process.exitCode = 1; }
const BASE = process.env.BASE_URL || 'http://127.0.0.1:8765/index.html';
const LABEL = '書く画面では、画面を暗くしない';

async function open(browser, options, mode) {
  const ctx = await browser.newContext(options);
  await ctx.addInitScript(() => {
    try { localStorage.setItem('tsuzuri.tourAutoStarted', 'true'); localStorage.setItem('tsuzuri.tutorialVer', '4'); localStorage.setItem('tsuzuri.tipsOff', 'true'); } catch (e) { /* なし */ } // 初回のツアーは出さない
  });
  await ctx.addInitScript((m) => {
    if (m === 'none') {
      // Wake Lock の無いブラウザ
      Object.defineProperty(Navigator.prototype, 'wakeLock', { configurable: true, get: () => undefined });
      return;
    }
    const W = window.__wl = { log: [], held: 0, reject: false, last: null };
    class Sentinel extends EventTarget {
      constructor() { super(); this.type = 'screen'; this.released = false; }
      release() {
        if (!this.released) { this.released = true; W.held--; W.log.push('release'); this.dispatchEvent(new Event('release')); }
        return Promise.resolve();
      }
    }
    // 端末の側から手放す（仕様：ページが裏に回ると、自動で手放す）
    W.systemRelease = () => {
      const s = W.last;
      if (s && !s.released) { s.released = true; W.held--; W.log.push('system'); s.dispatchEvent(new Event('release')); }
    };
    W.requests = () => W.log.filter((x) => x.startsWith('request')).length;
    const wakeLock = {
      request(type) {
        W.log.push('request:' + type);
        if (W.reject) return Promise.reject(new DOMException('Wake Lock permission request denied', 'NotAllowedError'));
        const s = new Sentinel();
        W.held++;
        W.last = s;
        return Promise.resolve(s);
      },
    };
    Object.defineProperty(Navigator.prototype, 'wakeLock', { configurable: true, get: () => wakeLock });
  }, mode);
  const page = await ctx.newPage();
  await page.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
  const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  await page.goto(BASE);
  await page.waitForFunction(() => !document.querySelector('.boot'), null, { timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(300);
  return { ctx, page, errs };
}
const wl = (page) => page.evaluate(() => ({ held: window.__wl.held, req: window.__wl.requests(), log: window.__wl.log.slice() }));
// 裏に回る・表に戻る（裏に回ると、端末が手放す）
const setVisible = (page, visible) => page.evaluate((v) => {
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => (v ? 'visible' : 'hidden') });
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => !v });
  if (!v) window.__wl.systemRelease();
  document.dispatchEvent(new Event('visibilitychange'));
}, visible);
const checkbox = (page) => page.locator('label.rule-row', { hasText: LABEL }).locator('input[type=checkbox]');
const closeSettings = async (page) => { await page.locator('.modal-header button[title="閉じる"]').last().click(); await page.waitForTimeout(100); };

(async () => {
  const browser = await chromium.launch();

  console.log('スマホ：書く画面では、画面をつけておく');
  {
    const { ctx, page, errs } = await open(browser, { ...devices['Pixel 7'] }, 'fake');
    ok(await page.evaluate(() => Tsuzuri.App.settings.keepAwake) === true, '最初から「' + LABEL + '」が入っている');
    await page.evaluate(() => { Tsuzuri.KeepAwake.idleMs = 2000; Tsuzuri.KeepAwake.retryMs = 600; });
    let w = await wl(page);
    ok(w.req === 0 && w.held === 0, '作品の一覧では、画面をつけておかない');
    await page.getByRole('button', { name: 'サンプル作品を開く' }).click();
    await page.waitForSelector('.editor-input');
    await page.waitForTimeout(200);
    w = await wl(page);
    ok(w.held === 1 && w.log.includes('request:screen'), '書く画面を開くと、画面をつけておく（request("screen")）');

    await page.waitForTimeout(1200);
    await page.locator('.editor-input').tap();
    await page.keyboard.type('あ');
    const typedAt = Date.now();
    await page.waitForTimeout(1300); // 開いてから 2.5 秒：打たなければ、手放している頃
    w = await wl(page);
    ok(w.held === 1 && w.req === 1, '触れる・打つたびに時間が延びる（取り直さず、つけたまま）');
    await page.waitForFunction(() => window.__wl.held === 0, null, { timeout: 6000 }).catch(() => {});
    const idleFor = Date.now() - typedAt;
    w = await wl(page);
    ok(w.held === 0 && w.log[w.log.length - 1] === 'release' && idleFor >= 1800, `触れないまま時間がたつと、手放す（最後に打ってから約 ${(idleFor / 1000).toFixed(1)} 秒。本番は 5 分）`);

    await page.locator('.editor-input').tap();
    await page.waitForTimeout(100);
    w = await wl(page);
    ok(w.held === 1 && w.req === 2, '手放したあとで触れると、また画面をつけておく');

    await setVisible(page, false);
    await page.waitForTimeout(100);
    ok((await wl(page)).held === 0, '（裏に回ると、端末が手放す）');
    await setVisible(page, true);
    await page.waitForTimeout(100);
    w = await wl(page);
    ok(w.held === 1 && w.req === 3, '時間内に表へ戻ると、取り直す');

    await setVisible(page, false);
    await page.waitForTimeout(2300);
    await setVisible(page, true);
    await page.waitForTimeout(150);
    w = await wl(page);
    ok(w.held === 0 && w.req === 3, '時間を過ぎてから表へ戻ったときは、取らない（触れるまで、ふだんどおり暗くなる）');

    await page.locator('.editor-input').tap();
    await page.waitForTimeout(100);
    ok((await wl(page)).held === 1, '（触れて、また画面をつけておく）');
    await page.evaluate(() => document.documentElement.classList.add('is-locked'));
    await page.keyboard.press('Shift');
    await page.waitForTimeout(100);
    w = await wl(page);
    ok(w.held === 0 && w.req === 4, 'アプリのロックの画面が出ているときは、手放す（打っても、つけておかない）');
    await page.evaluate(() => document.documentElement.classList.remove('is-locked'));

    await page.locator('.editor-input').tap();
    await page.waitForTimeout(100);
    ok((await wl(page)).held === 1, '（書く画面で触れて、画面をつけておく）');
    await page.evaluate(() => Tsuzuri.App.navigate('lore'));
    await page.waitForTimeout(200);
    const r0 = (await wl(page)).req;
    await page.keyboard.press('Shift');
    await page.evaluate(() => document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })));
    await page.waitForTimeout(100);
    w = await wl(page);
    ok(w.held === 0 && w.req === r0, 'ほかの画面（設定資料）へ移ると手放す。そこで触れても、画面をつけておかない');
    await page.evaluate(() => Tsuzuri.App.navigate('write', { id: Tsuzuri.App.project.chapters[0].id }));
    await page.waitForSelector('.editor-input');
    await page.waitForTimeout(150);
    ok((await wl(page)).held === 1, '書く画面に戻ると、また画面をつけておく');

    await page.evaluate(() => Tsuzuri.App.openSettings('view'));
    await page.locator('.modal').waitFor();
    const box = checkbox(page);
    ok(await box.count() === 1 && await box.isChecked() && !(await box.isDisabled()), '設定の「表示・入力」に「' + LABEL + '」があり、入っている');
    await box.click();
    await page.waitForTimeout(150);
    w = await wl(page);
    const saved = await page.evaluate(() => Tsuzuri.App.settings.keepAwake === false && JSON.parse(localStorage.getItem('tsuzuri.settings') || '{}').keepAwake === false);
    ok(w.held === 0 && saved, '切ると、すぐに手放し、設定として残る');
    await closeSettings(page);
    const r1 = (await wl(page)).req;
    await page.locator('.editor-input').tap();
    await page.keyboard.type('い');
    await page.waitForTimeout(150);
    w = await wl(page);
    ok(w.held === 0 && w.req === r1, '切っているときは、書く画面で打っても、画面をつけておかない（端末の設定どおりに暗くなる）');
    await page.evaluate(() => Tsuzuri.App.openSettings('view'));
    await page.locator('.modal').waitFor();
    await checkbox(page).click();
    await page.waitForTimeout(150);
    ok((await wl(page)).held === 1 && await page.evaluate(() => Tsuzuri.App.settings.keepAwake === true), '入れ直すと、書く画面では、また画面をつけておく');
    await closeSettings(page);

    await page.evaluate(() => { Tsuzuri.KeepAwake.release(); window.__wl.reject = true; });
    const r2 = (await wl(page)).req;
    await page.locator('.editor-input').tap();
    await page.keyboard.type('う');
    await page.waitForTimeout(100);
    await page.keyboard.type('え');
    await page.waitForTimeout(100);
    w = await wl(page);
    ok(w.held === 0 && w.req === r2 + 1 && errs.length === 0, '断られても（電池の節約中など）エラーにせず、打つたびには聞き直さない');
    await page.evaluate(() => { window.__wl.reject = false; });
    await page.waitForTimeout(600);
    await page.keyboard.type('お');
    await page.waitForTimeout(100);
    ok((await wl(page)).held === 1, '少したってから打つと、また取りにいく');

    ok(errs.length === 0, 'エラーが出ない' + (errs.length ? '：' + errs.join(' / ') : ''));
    await ctx.close();
  }

  console.log('パソコン：同じように動く');
  {
    const { ctx, page, errs } = await open(browser, { viewport: { width: 1280, height: 800 } }, 'fake');
    await page.getByRole('button', { name: 'サンプル作品を開く' }).click();
    await page.waitForSelector('.editor-input');
    await page.waitForTimeout(200);
    ok((await wl(page)).held === 1, '書く画面を開くと、画面をつけておく');
    await page.evaluate(() => Tsuzuri.App.navigate('home'));
    await page.waitForTimeout(200);
    ok((await wl(page)).held === 0, '作品の一覧へ戻ると手放す');
    ok(errs.length === 0, 'エラーが出ない' + (errs.length ? '：' + errs.join(' / ') : ''));
    await ctx.close();
  }

  console.log('Wake Lock の無いブラウザ');
  {
    const { ctx, page, errs } = await open(browser, { ...devices['Pixel 7'] }, 'none');
    await page.getByRole('button', { name: 'サンプル作品を開く' }).click();
    await page.waitForSelector('.editor-input');
    await page.locator('.editor-input').tap();
    await page.keyboard.type('あ');
    await page.evaluate(() => Tsuzuri.App.openSettings('view'));
    await page.locator('.modal').waitFor();
    const row = page.locator('label.rule-row', { hasText: LABEL });
    ok(await checkbox(page).isDisabled() && (await row.textContent()).includes('このブラウザでは使えません'), '設定の欄は押せなくし、「このブラウザでは使えません」と書く');
    ok(errs.length === 0, 'エラーが出ない' + (errs.length ? '：' + errs.join(' / ') : ''));
    await ctx.close();
  }

  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
