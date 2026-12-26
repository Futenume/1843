// 全画面（ゲームのアプリのように、スマホの下のボタンや上のバーを隠す）の確認（任意）。Playwright が必要です。
//   node tools/build.mjs のあとで python3 -m http.server 8765 &   （リポジトリ直下で）
//   node tests/e2e-immersive.js
const { chromium, devices } = require('playwright');
function ok(c, m, more) { console.log((c ? '  ✓ ' : '  ✗ ') + m + (c || !more ? '' : ' … ' + (typeof more === 'string' ? more : JSON.stringify(more)))); if (!c) process.exitCode = 1; }
const BASE = process.env.BASE_URL || 'http://127.0.0.1:8765/index.html';
const isFs = (page) => page.evaluate(() => !!document.fullscreenElement);
const waitFs = (page, want) => page.waitForFunction((w) => !!document.fullscreenElement === w, want, { timeout: 3000 }).catch(() => {});

async function open(browser, options, media, settings) {
  const ctx = await browser.newContext(options);
  if (media) await fakeMedia(ctx, media);
  if (settings) await ctx.addInitScript((s) => {
    try { if (!localStorage.getItem('tsuzuri.settings')) localStorage.setItem('tsuzuri.settings', JSON.stringify(s)); } catch (e) { /* なし */ }
    // 向きを決めるしくみのまね（本物と同じく、全画面の間だけ）
    window.__locked = ''; const so = window.screen.orientation;
    Object.defineProperty(so, 'lock', { configurable: true, value: (t) => (document.fullscreenElement ? (window.__locked = t, Promise.resolve()) : Promise.reject(new DOMException('fullscreen', 'SecurityError'))) });
    Object.defineProperty(so, 'unlock', { configurable: true, value: () => { window.__locked = ''; } });
    document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement) window.__locked = ''; });
  }, settings);
  await ctx.addInitScript(() => {
    try { localStorage.setItem('tsuzuri.tourAutoStarted', 'true'); localStorage.setItem('tsuzuri.tutorialVer', '4'); localStorage.setItem('tsuzuri.tipsOff', 'true'); } catch (e) { /* なし */ } // 初回のツアーは出さない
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
// matchMedia の答えを差し替える（一部の Android で Chrome が (hover: hover)・(pointer: fine) と答える端末や、
// 前に入れたアプリ（display-mode: fullscreen）をまねる。DevTools の Emulation.setEmulatedMedia は hover・pointer を変えられない）
function fakeMedia(ctx, answers) {
  return ctx.addInitScript((a) => {
    const orig = window.matchMedia.bind(window);
    window.matchMedia = (q) => {
      for (const k of Object.keys(a)) {
        if (q.replace(/\s+/g, '').includes(k)) {
          const m = orig(q);
          const matches = k === '(display-mode:fullscreen)' ? a[k] && !document.fullscreenElement : a[k];
          return { matches, media: m.media, onchange: null, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, dispatchEvent() { return false; } };
        }
      }
      return orig(q);
    };
  }, answers);
}

(async () => {
  const browser = await chromium.launch();

  const mode = (page, t) => page.locator('.immersive-settings .chip', { hasText: t }).tap();
  const active = (page) => page.locator('.immersive-settings .chip.active').allTextContents();
  const state = (page) => page.locator('.immersive-state').textContent();
  const again = async (page) => { await page.reload(); await page.waitForFunction(() => window.Tsuzuri && window.Tsuzuri.App && !document.querySelector('.boot'), null, { timeout: 15000 }).catch(() => {}); await page.waitForTimeout(500); };
  /**
   * 画面の、ボタンでない所（見出しや余白）に触れる。作品一覧に置くものが増えても、ボタンを押してしまわないように、場所は、その場で探す
   * まわり18pxにも、ボタンがない所にする（ボタンのすぐ横に触れると、Chrome は、そのボタンを押したことにする）
   */
  const tapBlank = async (page) => {
    const at = await page.evaluate(() => {
      const free = (x, y) => { const e = document.elementFromPoint(x, y); return !!e && !e.closest('button, a, input, select, textarea, label, summary, [role="button"], .modal-overlay'); };
      const near = [-18, 0, 18];
      for (let y = 90; y < innerHeight - 90; y += 6) for (const x of [200, 30]) if (near.every((dy) => near.every((dx) => free(x + dx, y + dy)))) return [x, y];
      return null;
    });
    if (!at) throw new Error('確認失敗: 画面に、触れてよい余白がない');
    await page.touchscreen.tap(at[0], at[1]);
  };
  const touch = async (page) => { await tapBlank(page); await page.waitForTimeout(600); };

  console.log('スマホのブラウザで開いたとき（ほかのアプリの中のブラウザも）：自分からは全画面にしない');
  {
    const { ctx, page, errs } = await open(browser, { ...devices['Pixel 7'] });
    ok(!(await isFs(page)) && !(await page.evaluate(() => Tsuzuri.Immersive.wanted())), '開いただけでは、全画面にしない');
    await touch(page); ok(!(await isFs(page)), '画面に触れても、全画面にしない（ブラウザの「戻る」「閉じる」が隠れないように）');
    await page.getByRole('button', { name: 'サンプル作品を開く' }).tap(); await page.waitForTimeout(1000);
    ok(!(await isFs(page)) && await page.locator('.editor-input').count() === 1, '作品を開いても、全画面にしない');
    await settingsView(page);
    ok((await active(page)).join() === 'アプリで開いたとき' && (await state(page)).includes('ブラウザで開いているので'), '設定に、いまの決まりと、いまの様子が出る', await state(page));
    ok(await page.evaluate(() => { const a = document.querySelector('.shape-settings'); const b = document.querySelector('.immersive-settings'); return !!a && a.nextElementSibling === b; }), '「全画面」は、「画面の形と向き」のすぐ下にある');
    await page.locator('.immersive-settings button', { hasText: '今すぐ全画面にする' }).tap(); await waitFs(page, true);
    ok(await isFs(page) && (await state(page)).includes('全画面で使っています'), '「今すぐ全画面にする」で、全画面になる');
    await page.locator('.immersive-settings button', { hasText: '全画面をやめる' }).tap(); await waitFs(page, false);
    await closeModal(page); await touch(page); ok(!(await isFs(page)), '「全画面をやめる」で戻り、触れても、もう全画面にならない');
    // 集中モードは、前から全画面だったら、終えても全画面のまま
    await settingsView(page); await page.locator('.immersive-settings button', { hasText: '今すぐ全画面にする' }).tap(); await waitFs(page, true); await closeModal(page);
    await page.evaluate(() => document.querySelector('.editor-toolbar button[title^="集中モード"]').click()); await page.waitForTimeout(400); const inFocus = await isFs(page);
    await page.evaluate(() => document.querySelector('.focus-bar button[title^="集中モードを終える"]').click()); await page.waitForTimeout(500);
    ok(inFocus && await isFs(page), '全画面で使っているとき、集中モードを終えても、全画面のまま');
    await page.evaluate(() => document.exitFullscreen()); await waitFs(page, false);
    // いつも
    await settingsView(page); await mode(page, 'いつも'); await waitFs(page, true);
    ok(await isFs(page) && (await active(page)).join() === 'いつも', '「いつも」を選ぶと、その場で全画面になる');
    await closeModal(page); await again(page); ok(!(await isFs(page)), '（開き直した直後は、全画面でない）'); await touch(page);
    ok(await isFs(page), '「いつも」では、ブラウザで開き直しても、触れると全画面になる');
    // しない
    await settingsView(page); await mode(page, 'しない'); await waitFs(page, false);
    ok(!(await isFs(page)) && (await active(page)).join() === 'しない' && (await state(page)).includes('自分からは、全画面になりません'), '「しない」を選ぶと、その場で全画面をやめる');
    await closeModal(page); await touch(page); const a = await isFs(page); await again(page); await touch(page);
    ok(!a && !(await isFs(page)), '「しない」なら、触れても、開き直しても、全画面にしない');
    ok(errs.length === 0, 'エラーなし ' + errs.join(' | '));
    await ctx.close();
  }

  // 本人の報告（2026-12-23）：「最初から全画面になり、設定で変えても直らない」。画面の向きを選んだあとで起きていた
  console.log('画面の向きを選んだあとでも、設定の「全画面」が効く');
  for (const [name, media] of [['ブラウザ', null], ['ホーム画面のアプリ', { '(display-mode:standalone)': true }]]) for (const turn of ['横画面', '縦画面']) {
    const { ctx, page, errs } = await open(browser, { ...devices['Pixel 7'] }, media, { orient: turn === '横画面' ? 'landscape' : 'portrait' }); // 前に選んだ向きが残っている
    const lock = () => page.evaluate(() => window.__locked);
    await touch(page); const first = { fs: await isFs(page), lock: await lock() };
    ok(media ? first.fs && first.lock : !first.fs && !first.lock, `${name}：「${turn}」が残っているとき、${media ? '触れると全画面になり、その向きになる' : '触れても、全画面にしない（向きも変えない）'}`, first);
    await settingsView(page); await page.locator('.shape-settings .chip', { hasText: turn }).tap(); const full = turn === '横画面' || !!media; if (full) await waitFs(page, true); await page.waitForTimeout(300);
    ok(await isFs(page) === full && !!(await lock()) === full, full ? `${name}：設定で「${turn}」を押すと、その場で全画面になり、向きが決まる` : `${name}：縦に持っているときに「${turn}」を押しても、全画面にはしない`, [await isFs(page), await lock()]);
    await mode(page, 'しない'); await waitFs(page, false); await page.waitForTimeout(300);
    const off = { fs: await isFs(page), chips: await page.locator('.shape-settings .chip.active').allTextContents(), set: await page.evaluate(() => ({ i: Tsuzuri.App.settings.immersive, o: Tsuzuri.App.settings.orient, k: Tsuzuri.Shape.keep })) };
    ok(!off.fs && off.chips.includes('端末に合わせる') && off.set.i === false && !off.set.o && !off.set.k, `${name}：「しない」を選ぶと、その場で全画面をやめ、向きは「端末に合わせる」に戻る`, off);
    await closeModal(page); await touch(page); const t1 = await isFs(page); await again(page); await touch(page); const t2 = await isFs(page);
    ok(!t1 && !t2, `${name}：そのあとは、触れても、開き直しても、全画面にならない`, { t1, t2 });
    ok(errs.length === 0, 'エラーなし ' + errs.join(' | '));
    await ctx.close();
  }

  console.log('ほかのアプリの中のブラウザが、画面いっぱいに出しているとき（Android の WebView）');
  {
    const ua = devices['Pixel 7'].userAgent.replace(/\) AppleWebKit/, '; wv) AppleWebKit').replace('Chrome/', 'Version/4.0 Chrome/');
    const { ctx, page, errs } = await open(browser, { ...devices['Pixel 7'], userAgent: ua }, { '(display-mode:fullscreen)': true });
    ok(await page.evaluate(() => Tsuzuri.Shape.hostFull() && !Tsuzuri.App.standalone() && !Tsuzuri.App.oldInstall() && !Tsuzuri.Immersive.appFullscreen()), '前に入れたアプリと間違えない');
    await page.waitForTimeout(1200); ok(await page.locator('.modal h2', { hasText: '下の帯の色を直す' }).count() === 0, '「下の帯の色を直す」の案内を出さない');
    await touch(page); ok(!(await isFs(page)), '触れても、全画面 API を使わない');
    await settingsView(page); ok((await state(page)).includes('そのアプリが画面いっぱいに出しています') && await page.locator('.immersive-settings button').count() === 0, '設定に、夢筆の設定では変えられないことが出る（効かないボタンは出さない）', await state(page));
    ok(errs.length === 0, 'エラーなし ' + errs.join(' | '));
    await ctx.close();
  }

  console.log('スマホ：ホーム画面に入れたアプリ（standalone）で開いたとき');
  {
    const { ctx, page, errs } = await open(browser, { ...devices['Pixel 7'] }, { '(display-mode:standalone)': true });
    ok(!(await isFs(page)), '開いただけでは全画面にしない（全画面は操作の中でしか頼めない）');
    ok(await page.evaluate(() => Tsuzuri.Immersive.wanted()), 'アプリでは全画面を使う（初めの設定）');
    await tapBlank(page);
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
    // 文字を打つ欄に触れた指では切り替えない（全画面とキーボードが同時に来ると、画面の大きさが続けて変わり、打つ所が跳ねる）
    await page.evaluate(() => document.exitFullscreen());
    await waitFs(page, false);
    await page.locator('.editor-input').tap();
    await page.waitForTimeout(600);
    ok(!(await isFs(page)), '本文の欄に触れた指では、全画面に切り替えない');
    // キーボードが出ている間は切り替えないが、「完了」（キーボードをしまう）では全画面に戻す
    await page.evaluate(() => { window.__isUp = Tsuzuri.Keyboard.isUp; Tsuzuri.Keyboard.isUp = () => true; document.querySelector('.write-layout').classList.add('typing-body'); });
    await page.locator('.editor-toolbar .toolbar-group button').first().tap();
    await page.waitForTimeout(600);
    ok(!(await isFs(page)), 'キーボードが出ている間は、道具のボタンに触れても切り替えない');
    await page.locator('.kbd-close').tap();
    await waitFs(page, true);
    ok(await isFs(page), '「完了」でキーボードをしまうときは、全画面に戻す');
    await page.evaluate(() => { Tsuzuri.Keyboard.isUp = window.__isUp; document.querySelector('.write-layout').classList.remove('typing-body'); });

    await settingsView(page);
    ok((await page.locator('.immersive-state').textContent()).includes('全画面で使っています'), '設定に、いまの状態が出る');
    ok(await page.locator('.immersive-settings button', { hasText: '今すぐ全画面にする' }).count() === 0 && await page.locator('.immersive-settings button', { hasText: '全画面をやめる' }).count() === 0, 'アプリでは「今すぐ全画面にする」「全画面をやめる」のボタンは出さない（触れれば全画面になる）');
    await mode(page, 'しない');
    await waitFs(page, false);
    ok(!(await isFs(page)), '「しない」を選ぶと、全画面を解く');
    ok(await page.evaluate(() => Tsuzuri.App.settings.immersive === false), '選んだ設定が保存される');
    ok((await state(page)).includes('自分からは、全画面になりません'), '「しない」のときの説明が出る');
    await closeModal(page);
    await tapBlank(page);
    await page.waitForTimeout(500);
    ok(!(await isFs(page)), '「しない」なら、触れても全画面にしない');
    await page.reload();
    await page.waitForFunction(() => !document.querySelector('.boot'), null, { timeout: 15000 }).catch(() => {});
    await page.waitForTimeout(500);
    await tapBlank(page);
    await page.waitForTimeout(500);
    ok(!(await isFs(page)), '開き直しても、「しない」のまま');
    await settingsView(page);
    await mode(page, 'アプリで開いたとき');
    await waitFs(page, true);
    ok(await isFs(page), '「アプリで開いたとき」に戻すと、その場で全画面になる');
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

  console.log('Chrome が (hover: hover)・(pointer: fine) と答える Android（組み込みの部品を「マウス」として届ける端末など）');
  {
    const { ctx, page, errs } = await open(browser, { ...devices['Pixel 7'] }, { '(hover:hover)': true, '(hover:none)': false, '(pointer:coarse)': false, '(pointer:fine)': true, '(display-mode:standalone)': true });
    ok(await page.evaluate(() => matchMedia('(hover: hover)').matches && !matchMedia('(pointer: coarse)').matches), '（まね：マウスがあるように答える）');
    ok(await page.evaluate(() => Tsuzuri.Immersive.touchDevice() && Tsuzuri.Immersive.wanted()), '指で触れる Android は、スマホとして全画面を使う');
    await tapBlank(page);
    await waitFs(page, true);
    ok(await isFs(page), '画面に触れると全画面になる');
    ok(errs.length === 0, 'エラーなし ' + errs.join(' | '));
    await ctx.close();
  }

  console.log('タッチパネル付きのパソコン');
  {
    const ua = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36';
    const { ctx, page } = await open(browser, { viewport: { width: 1280, height: 820 }, hasTouch: true, userAgent: ua }, { '(hover:hover)': true, '(hover:none)': false, '(pointer:coarse)': false, '(pointer:fine)': true });
    ok(await page.evaluate(() => navigator.maxTouchPoints > 0 && !Tsuzuri.Immersive.touchDevice()), '指で触れても、Android でないパソコンは勝手に全画面にしない');
    await ctx.close();
  }

  console.log('前に入れたアプリ（manifest が fullscreen のまま）');
  {
    const { ctx, page, errs } = await open(browser, { ...devices['Pixel 7'], permissions: ['clipboard-read', 'clipboard-write'] }, { '(display-mode:fullscreen)': true });
    ok(await page.evaluate(() => Tsuzuri.Immersive.appFullscreen() && Tsuzuri.App.standalone() && Tsuzuri.App.oldInstall()), '（まね：Chrome の全画面アプリとして開いている）');
    // 開いたときに一度だけ、下の帯の色を直す方法（アプリの作り直し）を案内する
    const title = page.locator('.modal h2', { hasText: '下の帯の色を直す' });
    await title.waitFor({ timeout: 4000 }).catch(() => {});
    ok(await title.count() === 1, '開いたときに、下の帯の色を直す方法の案内が出る');
    const help = await page.locator('.modal .bar-help').textContent();
    ok(help.includes('chrome://webapks') && help.includes('Update') && help.includes('入れ直す'), '案内に、Chrome で更新する方法と、入れ直す方法が書いてある');
    ok(await page.locator('.modal .bar-help button', { hasText: 'すべての作品をバックアップ' }).count() === 1, '入れ直す前に、作品をすべて書き出すボタンがある');
    await page.locator('.modal .bar-help button', { hasText: 'コピー' }).first().tap();
    await page.waitForTimeout(300);
    ok(await page.evaluate(() => navigator.clipboard.readText()) === 'chrome://webapks', '「コピー」で chrome://webapks を写せる');
    await closeModal(page);
    await tapBlank(page);
    await page.waitForTimeout(700);
    ok(!(await isFs(page)), '全画面 API を重ねない（Chrome の没入モードと取り合いになり、出した帯がすぐ消えることがあるため）');
    await page.reload();
    await page.waitForFunction(() => !document.querySelector('.boot'), null, { timeout: 15000 }).catch(() => {});
    await page.waitForTimeout(1500);
    ok(await page.locator('.modal h2', { hasText: '下の帯の色を直す' }).count() === 0, '案内は一度だけ（開き直しても、もう出さない）');
    await settingsView(page);
    ok((await page.locator('.immersive-state').textContent()).includes('Chrome がアプリを作り直すと'), '設定に、Chrome がアプリを作り直すと変わることが出る');
    await page.locator('.immersive-settings button', { hasText: '下の帯の色を直す方法' }).tap();
    ok(await page.locator('.modal h2', { hasText: '下の帯の色を直す' }).count() === 1, '設定から、いつでも案内を出せる');
    ok(errs.length === 0, 'エラーなし ' + errs.join(' | '));
    await ctx.close();
  }

  console.log('ホーム画面に入れた今のアプリ（standalone）');
  {
    const { ctx, page, errs } = await open(browser, { ...devices['Pixel 7'] }, { '(display-mode:standalone)': true });
    ok(await page.evaluate(() => Tsuzuri.App.standalone() && !Tsuzuri.App.oldInstall() && Tsuzuri.App.androidApp()), '（まね：ホーム画面のアプリとして開いている）');
    await page.waitForTimeout(1200);
    ok(await page.locator('.modal h2', { hasText: '下の帯の色を直す' }).count() === 0, '今のアプリでは、帯の色を直す案内を出さない');
    await settingsView(page);
    const hint = await page.locator('.modal .field', { hasText: 'テーマ' }).first().locator('.field-hint').textContent().catch(() => '');
    ok(hint.includes('端末のライト・ダーク') && hint.includes('端末に合わせる'), 'テーマの下に、下の帯は端末のライト・ダークに合わせて変わることと、そろえ方が出る');
    ok(await page.locator('.immersive-settings button', { hasText: '下の帯の色を直す方法' }).count() === 0, '今のアプリでは、設定に「下の帯の色を直す方法」を出さない');
    ok(errs.length === 0, 'エラーなし ' + errs.join(' | '));
    await ctx.close();
  }

  console.log('パソコンのブラウザの全画面（F11 など）');
  {
    const { ctx, page } = await open(browser, { viewport: { width: 1280, height: 820 } }, { '(display-mode:fullscreen)': true });
    await page.waitForTimeout(1200);
    ok(!(await page.evaluate(() => Tsuzuri.App.oldInstall())) && await page.locator('.modal h2', { hasText: '下の帯の色を直す' }).count() === 0, 'パソコンでは、前に入れたアプリの案内を出さない');
    await settingsView(page);
    ok(await page.locator('.modal .field', { hasText: 'テーマ' }).first().locator('.field-hint').count() === 0, 'パソコンでは、テーマの下に下の帯の説明を出さない');
    await ctx.close();
  }

  console.log('アプリとして入れたとき');
  {
    const { ctx, page } = await open(browser, { viewport: { width: 400, height: 800 } });
    const man = await page.evaluate(async () => (await fetch('manifest.webmanifest')).json());
    ok(!('theme_color' in man), 'manifest に theme_color を書かない（入れたアプリの下の帯は Chrome の決まった色になり、端末のライト・ダークに合わせて変わる）');
    ok(man.display === 'standalone', 'manifest の display は standalone（ふつうのアプリの窓で開き、触れたら全画面 API で全画面にする）');
    ok(!('display_override' in man) || !man.display_override.includes('fullscreen'), 'display_override でも Chrome の全画面アプリ（帯が色付きで中身を押し上げて出る）にしない');
    const vp = await page.evaluate(() => document.querySelector('meta[name="viewport"]').content);
    ok(/viewport-fit=cover/.test(vp), '画面の切り欠きまで使う（viewport-fit=cover）');
    const css = await page.evaluate(() => [...document.styleSheets].flatMap((s) => { try { return [...s.cssRules].map((r) => r.cssText); } catch (e) { return []; } }).join('\n'));
    ok(/#topbar[^{]*\{[^}]*safe-area-inset-top/.test(css), '上のバーは、切り欠きの分だけ下げる（safe-area-inset-top）');
    ok(/#sidebar[^{]*\{[^}]*safe-area-inset-bottom/.test(css), '下のメニューは、ホームバーの分だけ上げる（safe-area-inset-bottom）');
    await ctx.close();
  }
  await browser.close();
})();
