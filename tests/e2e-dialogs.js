// ダイアログ・メニューの閉じ方の確認（任意）。Playwright が必要です。
//   node tools/build.mjs のあとで python3 -m http.server 8765 &   （リポジトリ直下で）
//   node tests/e2e-dialogs.js
// ・Android の戻るボタンで、いちばん上のダイアログ・メニューから 1 つずつ閉じる（CloseWatcher。テストでは戻るボタンのまねをする）
// ・Esc は、いちばん上のダイアログだけを閉じる。日本語の変換中の Esc では閉じない
// ・字を打ったダイアログは、外側に触れただけでは閉じない（×・キャンセル・戻るボタンでは閉じる）
const { chromium, devices } = require('playwright');
function ok(c, m) { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) process.exitCode = 1; }
const BASE = process.env.BASE_URL || 'http://127.0.0.1:8765/index.html';

async function open(browser, options, fakeBack) {
  const ctx = await browser.newContext(options);
  await ctx.addInitScript(() => {
    try { localStorage.setItem('tsuzuri.tourAutoStarted', 'true'); localStorage.setItem('tsuzuri.tutorialVer', '4'); localStorage.setItem('tsuzuri.tipsOff', 'true'); } catch (e) { /* なし */ } // 初回のツアーは出さない
  });
  if (fakeBack) {
    // Android の戻るボタンのまね。Chrome は戻るボタンを、ページの CloseWatcher（新しいものから）→ 履歴を戻る、の順に渡す
    await ctx.addInitScript(() => {
      const list = [];
      window.CloseWatcher = class {
        constructor() { this.active = true; this.onclose = null; list.push(this); }
        destroy() { this.active = false; }
        close() { if (!this.active) return; this.active = false; if (this.onclose) this.onclose(new Event('close')); }
        requestClose() { this.close(); }
        addEventListener() {}
        removeEventListener() {}
      };
      window.__back = () => {
        for (let i = list.length - 1; i >= 0; i--) if (list[i].active) { list[i].close(); return 'closed'; }
        history.back();
        return 'history';
      };
      window.__watchers = () => list.filter((w) => w.active).length;
    });
  }
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  await page.goto(BASE);
  await page.waitForFunction(() => !document.querySelector('.boot'), null, { timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(500);
  return { ctx, page, errs };
}
const overlays = (page) => page.locator('.modal-overlay').count();
const titles = (page) => page.evaluate(() => [...document.querySelectorAll('.modal h2')].map((x) => x.textContent));
const toastText = (page) => page.evaluate(() => { const t = document.querySelector('#toast.show'); return t ? t.textContent : ''; });

(async () => {
  const browser = await chromium.launch();

  console.log('スマホ：戻るボタンで、出ているダイアログ・メニューを閉じる');
  {
    const { ctx, page, errs } = await open(browser, { ...devices['Pixel 7'] }, true);
    const hash0 = await page.evaluate(() => location.hash);
    const len0 = await page.evaluate(() => history.length);
    await page.evaluate(() => Tsuzuri.App.openSettings());
    await page.locator('.modal').waitFor();
    ok(await page.evaluate(() => window.__back()) === 'closed' && await overlays(page) === 0, '設定を開いて戻るボタン → 設定だけが閉じる');
    ok(await page.evaluate(() => location.hash) === hash0 && await page.evaluate(() => history.length) === len0, '裏の画面は替わらず、履歴も増えない（アプリも閉じない）');

    await page.evaluate(() => { Tsuzuri.App.openSettings(); Tsuzuri.UI.confirm('テストの確認'); });
    ok(await overlays(page) === 2, '（設定の上に確認を重ねる）');
    await page.evaluate(() => window.__back());
    const t1 = await titles(page);
    ok(t1.length === 1 && t1[0] !== '確認', '戻るボタン 1 回目：上の確認だけが閉じる');
    await page.evaluate(() => window.__back());
    ok(await overlays(page) === 0, '戻るボタン 2 回目：下の設定も閉じる');

    await page.evaluate(() => Tsuzuri.App.openSettings());
    await page.locator('.modal-header button[title="閉じる"]').last().tap();
    await page.waitForTimeout(50);
    ok(await page.evaluate(() => window.__watchers()) === 0, '× で閉じたら、戻るボタンの見張りもやめる（次の戻るボタンは、今までどおり前の画面に戻る）');

    await page.evaluate(() => Tsuzuri.UI.menu(document.querySelector('button'), [{ label: 'テスト', onClick() {} }]));
    ok(await page.locator('.popmenu').count() === 1, '（メニューを開く）');
    await page.evaluate(() => window.__back());
    ok(await page.locator('.popmenu').count() === 0, '戻るボタンで、開いているメニューも閉じる');
    await page.evaluate(() => Tsuzuri.UI.menu(document.querySelector('button'), [{ label: 'テスト', onClick() {} }]));
    await page.evaluate(() => document.querySelectorAll('.popmenu').forEach((m) => m.remove()));
    await page.waitForTimeout(50);
    ok(await page.evaluate(() => window.__watchers()) === 0, 'ほかの所から外したメニューも、見張りをやめる');
    ok(errs.length === 0, 'エラーなし ' + errs.join(' | '));
    await ctx.close();
  }

  console.log('スマホ：字を打ったダイアログは、外側に触れても閉じない');
  {
    const { ctx, page, errs } = await open(browser, { ...devices['Pixel 7'] }, false);
    const vp = page.viewportSize();
    await page.evaluate(() => { window.__r = 'pending'; Tsuzuri.UI.prompt('名前を入れる', '').then((v) => { window.__r = v; }); });
    const input = page.locator('.modal input');
    await input.waitFor();
    await input.fill('あいう');
    await page.touchscreen.tap(Math.round(vp.width / 2), vp.height - 20);
    await page.waitForTimeout(300);
    ok(await overlays(page) === 1, '字を打ったあとに外側に触れても、閉じない');
    ok((await toastText(page)).includes('書きかけ'), '閉じなかったわけを知らせる');
    ok(await input.inputValue() === 'あいう', '打った字はそのまま残る');
    await page.locator('.modal-header button[title="閉じる"]').last().tap();
    await page.waitForTimeout(100);
    ok(await overlays(page) === 0 && await page.evaluate(() => window.__r) === null, '× では閉じる');

    await page.evaluate(() => { Tsuzuri.UI.prompt('名前を入れる', ''); });
    await page.locator('.modal input').waitFor();
    await page.touchscreen.tap(Math.round(vp.width / 2), vp.height - 20);
    await page.waitForTimeout(300);
    ok(await overlays(page) === 0, '何も打っていないときは、外側に触れると閉じる（今までどおり）');
    ok(errs.length === 0, 'エラーなし ' + errs.join(' | '));
    await ctx.close();
  }

  console.log('パソコン：Esc と外側のクリック');
  {
    const { ctx, page, errs } = await open(browser, { viewport: { width: 1280, height: 820 } }, false);
    ok(await page.evaluate(() => typeof CloseWatcher === 'function'), '（このブラウザは CloseWatcher に対応している）');
    await page.evaluate(() => Tsuzuri.App.openSettings());
    await page.evaluate(() => document.querySelector('.modal-overlay')._closeWatcher.requestClose());
    await page.waitForTimeout(100);
    ok(await overlays(page) === 0, 'ブラウザの「閉じる要求」（Android では戻るボタン）で、ダイアログが閉じる');
    await page.evaluate(() => { window.__n = 0; Tsuzuri.App.openSettings(); Tsuzuri.UI.confirm('テストの確認').then(() => { window.__n++; }); });
    ok(await overlays(page) === 2, '（設定の上に確認を重ねる）');
    await page.keyboard.press('Escape');
    await page.waitForTimeout(150);
    const t = await titles(page);
    ok(t.length === 1 && t[0] !== '確認', 'Esc 1 回目：上の確認だけが閉じる（下の設定は残る）');
    ok(await page.evaluate(() => window.__n) === 1, '閉じたときの処理は 1 度だけ');
    await page.keyboard.press('Escape');
    await page.waitForTimeout(150);
    ok(await overlays(page) === 0, 'Esc 2 回目：設定も閉じる');

    await page.evaluate(() => { Tsuzuri.UI.prompt('名前を入れる', ''); });
    await page.locator('.modal input').waitFor();
    await page.evaluate(() => document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', isComposing: true, bubbles: true, cancelable: true })));
    await page.waitForTimeout(150);
    ok(await overlays(page) === 1, '日本語の変換中の Esc（変換の取り消し）では、ダイアログを閉じない');
    await page.keyboard.press('Escape');
    await page.waitForTimeout(150);
    ok(await overlays(page) === 0, '変換していないときの Esc では閉じる');

    await page.evaluate(() => { const cb = document.createElement('input'); cb.type = 'checkbox'; cb.id = 'test-cb'; Tsuzuri.UI.modal({ title: 'チェックだけ', body: cb }); });
    await page.locator('#test-cb').click();
    await page.mouse.click(10, 10);
    await page.waitForTimeout(150);
    ok(await overlays(page) === 0, 'チェックや選ぶ欄だけを変えたダイアログは、外側のクリックで閉じる（今までどおり）');

    await page.evaluate(() => { Tsuzuri.UI.prompt('名前を入れる', ''); });
    await page.locator('.modal input').fill('かきかけ');
    await page.mouse.click(10, 10);
    await page.waitForTimeout(150);
    ok(await overlays(page) === 1, '字を打ったダイアログは、外側をクリックしても閉じない');
    await page.keyboard.press('Escape');
    await page.waitForTimeout(150);
    ok(await overlays(page) === 0, '（Esc では閉じる）');
    ok(errs.length === 0, 'エラーなし ' + errs.join(' | '));
    await ctx.close();
  }

  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
