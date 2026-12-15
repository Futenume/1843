// 全画面（ゲームのアプリのように、スマホの下のボタンや上のバーを隠す）の確認（任意）。Playwright が必要です。
//   node tools/build.mjs のあとで python3 -m http.server 8765 &   （リポジトリ直下で）
//   node tests/e2e-immersive.js
const { chromium, devices } = require('playwright');
function ok(c, m) { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) process.exitCode = 1; }
const BASE = process.env.BASE_URL || 'http://127.0.0.1:8765/index.html';
const isFs = (page) => page.evaluate(() => !!document.fullscreenElement);
const waitFs = (page, want) => page.waitForFunction((w) => !!document.fullscreenElement === w, want, { timeout: 3000 }).catch(() => {});

async function open(browser, options) {
  const ctx = await browser.newContext(options);
  await ctx.addInitScript(() => {
    try { localStorage.setItem('tsuzuri.tourAutoStarted', 'true'); localStorage.setItem('tsuzuri.tutorialVer', '2'); } catch (e) { /* なし */ } // 初回のツアーは出さない
    window.__csp = [];
    document.addEventListener('securitypolicyviolation', (e) => window.__csp.push(e.violatedDirective + ' ' + e.blockedURI));
  });
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  await page.goto(BASE);
  await page.waitForFunction(() => !document.querySelector('.boot'), null, { timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(500);
  return { ctx, page, errs };
}
async function settingsView(page) {
  await page.evaluate(() => Tsuzuri.App.openSettings());
  await page.locator('.modal .tab[data-tab="view"]').click();
  await page.locator('.immersive-settings').waitFor();
}
const closeModal = (page) => page.locator('.modal-header button[title="閉じる"]').last().click();

(async () => {
  const browser = await chromium.launch();

  console.log('スマホ（Android の Chrome を想定）');
  {
    const { ctx, page, errs } = await open(browser, { ...devices['Pixel 7'] });
    ok(!(await isFs(page)), '開いただけでは全画面にしない（全画面は操作の中でしか頼めない）');
    ok(await page.evaluate(() => Tsuzuri.Immersive.wanted()), 'スマホでは全画面を使う（初めの設定）');
    await page.touchscreen.tap(30, 200);
    await waitFs(page, true);
    ok(await isFs(page), '画面に触れると全画面になる');
    // 印は fullscreenchange の知らせで付く（全画面になった直後の描画のときに届く。重いときは少し遅れる）
    await page.waitForFunction(() => document.documentElement.classList.contains('is-immersive'), null, { timeout: 3000 }).catch(() => {});
    ok(await page.evaluate(() => document.documentElement.classList.contains('is-immersive')), '全画面の印（is-immersive）が付く');
    ok(await page.evaluate(() => matchMedia('(display-mode: fullscreen)').matches), 'CSS の display-mode も fullscreen になる');
    await page.evaluate(() => document.exitFullscreen());
    // 印は fullscreenchange の知らせで外れる（全画面が解けた直後の描画のときに届く）
    await page.waitForFunction(() => !document.fullscreenElement && !document.documentElement.classList.contains('is-immersive'), null, { timeout: 3000 }).catch(() => {});
    ok(!(await isFs(page)) && !(await page.evaluate(() => document.documentElement.classList.contains('is-immersive'))), '戻る操作などで全画面が解ける（印も外れる）');
    await page.getByRole('button', { name: 'サンプル作品を開く' }).tap();
    await waitFs(page, true);
    await page.waitForTimeout(1200);
    ok(await isFs(page), '次に触れると、また全画面になる');
    ok(await page.locator('.editor-input').count() === 1, '触れたボタンの働き（サンプル作品を開く）も、そのまま動く');
    // 画面の大きさが変わっても、下のメニューと上のバーが画面の中に収まる
    const fit = await page.evaluate(() => {
      const r = (q) => document.querySelector(q).getBoundingClientRect();
      return { nav: r('#sidebar').bottom <= innerHeight + 0.5, top: r('#topbar').top >= 0, h: innerHeight };
    });
    ok(fit.nav && fit.top, '全画面でも、上のバーと下のメニューが画面に収まる（高さ ' + fit.h + 'px）');

    await settingsView(page);
    ok((await page.locator('.immersive-state').textContent()).includes('全画面で使っています'), '設定に、いまの状態が出る');
    ok(await page.locator('.immersive-settings button').count() === 0, 'スマホでは「今すぐ全画面にする」ボタンは出さない（触れれば全画面になる）');
    await page.locator('.immersive-settings input[type="checkbox"]').tap();
    await waitFs(page, false);
    ok(!(await isFs(page)), '設定を切ると、全画面を解く');
    ok(await page.evaluate(() => Tsuzuri.App.settings.immersive === false), '切った設定が保存される');
    ok((await page.locator('.immersive-state').textContent()).includes('全画面にはしていません'), '切ったときの説明が出る');
    await closeModal(page);
    await page.touchscreen.tap(200, 120);
    await page.waitForTimeout(500);
    ok(!(await isFs(page)), '設定を切っていれば、触れても全画面にしない');
    await page.reload();
    await page.waitForFunction(() => !document.querySelector('.boot'), null, { timeout: 15000 }).catch(() => {});
    await page.waitForTimeout(500);
    await page.touchscreen.tap(200, 120);
    await page.waitForTimeout(500);
    ok(!(await isFs(page)), '開き直しても、切った設定のまま');
    await settingsView(page);
    await page.locator('.immersive-settings input[type="checkbox"]').tap();
    await waitFs(page, true);
    ok(await isFs(page), '設定を入れ直すと、その場で全画面になる');
    await closeModal(page);
    const v = await page.evaluate(() => window.__csp);
    ok(v.length === 0, 'CSP の違反なし ' + v.join(' | '));
    ok(errs.length === 0, 'エラーなし ' + errs.join(' | '));
    await ctx.close();
  }

  console.log('パソコン');
  {
    const { ctx, page, errs } = await open(browser, { viewport: { width: 1280, height: 820 } });
    ok(!(await page.evaluate(() => Tsuzuri.Immersive.wanted())), 'パソコンでは全画面を自動では使わない');
    await page.mouse.click(400, 300);
    await page.waitForTimeout(400);
    ok(!(await isFs(page)), 'クリックしても勝手に全画面にしない');
    await settingsView(page);
    ok((await page.locator('.immersive-state').textContent()).includes('パソコンでは'), 'パソコン向けの説明が出る');
    await page.locator('.immersive-settings button', { hasText: '今すぐ全画面にする' }).click();
    await waitFs(page, true);
    ok(await isFs(page), '「今すぐ全画面にする」で全画面になる');
    await page.locator('.immersive-settings button', { hasText: '全画面をやめる' }).click();
    await waitFs(page, false);
    ok(!(await isFs(page)), '「全画面をやめる」で戻る');
    ok(errs.length === 0, 'エラーなし ' + errs.join(' | '));
    await ctx.close();
  }

  console.log('アプリとして入れたとき');
  {
    const { ctx, page } = await open(browser, { viewport: { width: 400, height: 800 } });
    const man = await page.evaluate(async () => (await fetch('manifest.webmanifest')).json());
    ok(man.display === 'fullscreen', 'manifest の display は fullscreen（Android では開いたときから全画面。パソコンはふつうの窓に下がる）');
    ok(!('display_override' in man) || !man.display_override.includes('standalone') || man.display_override[0] === 'fullscreen', 'display_override で全画面を打ち消していない');
    const vp = await page.evaluate(() => document.querySelector('meta[name="viewport"]').content);
    ok(/viewport-fit=cover/.test(vp), '画面の切り欠きまで使う（viewport-fit=cover）');
    const css = await page.evaluate(() => [...document.styleSheets].flatMap((s) => { try { return [...s.cssRules].map((r) => r.cssText); } catch (e) { return []; } }).join('\n'));
    ok(/#topbar[^{]*\{[^}]*safe-area-inset-top/.test(css), '上のバーは、切り欠きの分だけ下げる（safe-area-inset-top）');
    ok(/#sidebar[^{]*\{[^}]*safe-area-inset-bottom/.test(css), '下のメニューは、ホームバーの分だけ上げる（safe-area-inset-bottom）');
    await ctx.close();
  }
  await browser.close();
})();
