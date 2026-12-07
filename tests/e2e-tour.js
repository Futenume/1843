// 使い方ツアーの確認（任意）。Playwright が必要です。
//   python3 -m http.server 8765 &   （リポジトリ直下で）
//   node tests/e2e-tour.js
// すべてのツアーの、すべての手順で、案内する場所が画面に見つかることを、パソコンとスマートフォンの幅で確かめる。
// スマートフォンでは、吹き出しが照らした所を隠さないこと・矢印がその所を指すこと・ボタンが指で押せる大きさ（44px）であること・
// パソコンだけの言い方（左の列・ホイールなど）が出ないことも確かめる。
const { chromium, devices } = require('playwright');

const BASE = process.env.BASE_URL || 'http://127.0.0.1:8765/index.html';
function assert(cond, msg) {
  if (!cond) throw new Error('確認失敗: ' + msg);
  console.log('  ✓ ' + msg);
}

// スマートフォンの案内に出てはいけない、パソコンだけの言い方（とその逆）
const PC_ONLY = ['左の列', '右のパネル', 'ホイール', 'Ctrl', 'クリック', 'ドラッグで順番'];
const PHONE_ONLY = ['いちばん下の列', '2本指', 'すべらせ'];

async function run(browser, label, ctxOpts) {
  console.log(label);
  const ctx = await browser.newContext(ctxOpts);
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
  await page.route(/wik(ipedia|tionary)\.org/, (r) => r.abort());
  await page.goto(BASE);
  const phone = await page.evaluate(() => matchMedia('(pointer: coarse)').matches);
  // はじめて開くと、何も押さなくても「ようこそ」のカードが出る（始めるかどうかを選べる）
  await page.waitForSelector('.tour-welcome-pop .tour-title', { timeout: 10000 });
  assert(!(await page.evaluate(() => Tsuzuri.Tour.isActive())) && !(await page.evaluate(() => Tsuzuri.App.project && /サンプル/.test(Tsuzuri.App.project.title))), 'はじめて開くと「ようこそ」のカードが出る（サンプル作品は、始めるまで開かない）');
  if (phone) {
    const sz = await page.evaluate(() => Array.from(document.querySelectorAll('.tour-welcome-pop .tour-actions .btn')).map((b) => b.getBoundingClientRect().height));
    assert(sz.length === 2 && sz.every((x) => x >= 44), '指で押すボタンは高さ44px以上 ' + sz.join(','));
  }
  await page.locator('.tour-welcome-pop .tour-next').click();
  await page.waitForSelector('.tour-pop:not(.tour-welcome-pop) .tour-title', { timeout: 10000 });
  assert(await page.evaluate(() => Tsuzuri.Tour.isActive() && /サンプル/.test(Tsuzuri.App.project.title)) && (await page.locator('.tour-count').textContent()).includes('はじめての方へ'), '「ツアーを始める」で、サンプル作品の上で使い方ツアーが始まる');
  const ids = await page.evaluate(() => Tsuzuri.Tour.ORDER);
  const wrongWords = [];
  for (const id of ids) {
    if (id !== 'intro') await page.evaluate((x) => Tsuzuri.Tour.start(x), id);
    const n = await page.evaluate((x) => Tsuzuri.Tour.TOURS[x].steps.length, id);
    const missing = [];
    const covered = [];
    const badArrow = [];
    const small = [];
    for (let i = 0; i < n; i++) {
      await page.waitForFunction(() => { const p = document.querySelector('.tour-pop'); return p && !p.classList.contains('loading') && document.querySelector('.tour-title'); }, null, { timeout: 8000 });
      await page.waitForTimeout(320); // 吹き出しが動き終わるまで
      const info = await page.evaluate(() => {
        const spot = document.querySelector('.tour-spot');
        const s = spot.getBoundingClientRect();
        const popEl = document.querySelector('.tour-pop');
        const pop = popEl.getBoundingClientRect();
        const ar = document.querySelector('.tour-arrow');
        const a = ar && !ar.hidden ? ar.getBoundingClientRect() : null;
        const ov = Math.max(0, Math.min(s.right, pop.right) - Math.max(s.left, pop.left)) * Math.max(0, Math.min(s.bottom, pop.bottom) - Math.max(s.top, pop.top));
        // 矢印が、吹き出しと照らした枠のあいだにあって、照らした所の幅（高さ）の中を指しているか
        let arrowOk = true;
        if (a) {
          const ax = (a.left + a.right) / 2; const ay = (a.top + a.bottom) / 2;
          if (ar.classList.contains('below')) arrowOk = ay < pop.top + 2 && ax >= s.left && ax <= s.right;
          else if (ar.classList.contains('above')) arrowOk = ay > pop.bottom - 2 && ax >= s.left && ax <= s.right;
          else if (ar.classList.contains('right')) arrowOk = ax < pop.left + 2 && ay >= s.top && ay <= s.bottom;
          else if (ar.classList.contains('left')) arrowOk = ax > pop.right - 2 && ay >= s.top && ay <= s.bottom;
        }
        const btns = Array.from(popEl.querySelectorAll('.tour-actions .btn, .tour-close')).map((b) => { const r = b.getBoundingClientRect(); return Math.min(r.width, r.height); });
        return {
          t: document.querySelector('.tour-title').textContent, text: popEl.querySelector('.tour-text').textContent,
          spot: !spot.hidden, inView: pop.left >= 0 && pop.top >= 0 && pop.right <= innerWidth + 1 && pop.bottom <= innerHeight + 1,
          covered: spot.hidden ? 0 : ov / Math.max(1, s.width * s.height), arrow: !!a, arrowOk, minBtn: Math.min(...btns),
        };
      });
      if (!info.spot || !info.inView) missing.push(`${i + 1}:${info.t}${info.inView ? '' : '（吹き出しが画面の外）'}`);
      if (phone && info.covered > 0.02) covered.push(`${i + 1}:${info.t}（${Math.round(info.covered * 100)}%）`);
      if (phone && !info.arrow) badArrow.push(`${i + 1}:${info.t}（矢印なし）`);
      if (!info.arrowOk) badArrow.push(`${i + 1}:${info.t}（矢印が照らした所を指していない）`);
      if (phone && info.minBtn < 44) small.push(`${i + 1}:${info.t}（${Math.round(info.minBtn)}px）`);
      for (const w of (phone ? PC_ONLY : PHONE_ONLY)) if (info.text.includes(w)) wrongWords.push(`${id}${i + 1}「${w}」`);
      await page.keyboard.press('ArrowRight');
    }
    await page.waitForTimeout(250);
    const title = await page.evaluate((x) => Tsuzuri.Tour.TOURS[x].title, id);
    assert(!missing.length && !(await page.evaluate(() => Tsuzuri.Tour.isActive())), `ツアー「${title}」：全${n}手順すべてで案内する場所を照らし、最後に閉じる${missing.length ? '（見つからない：' + missing.join('、') + '）' : ''}`);
    if (phone) assert(!covered.length && !small.length, `　スマートフォン：吹き出しが照らした所を隠さず、ボタンは44px以上${covered.length || small.length ? '（' + covered.concat(small).join('、') + '）' : ''}`);
    assert(!badArrow.length, `　吹き出しの矢印が照らした所を指す${badArrow.length ? '（' + badArrow.join('、') + '）' : ''}`);
  }
  assert(!wrongWords.length, (phone ? 'スマートフォンの案内に、パソコンだけの言い方（左の列・ホイール・Ctrl など）がない' : 'パソコンの案内に、スマートフォンだけの言い方がない') + (wrongWords.length ? '（' + wrongWords.join('、') + '）' : ''));
  assert((await page.evaluate(() => Tsuzuri.Tour.done().length)) === ids.length, '見終えたツアーに印が付く');
  // 戻る（← キー）・指で左右にすべらせて進む／戻る・吹き出しの外を押すと「次へ」がゆれる
  const count = () => page.evaluate(() => document.querySelector('.tour-num').textContent);
  const settle = () => page.waitForFunction(() => { const p = document.querySelector('.tour-pop'); return p && !p.classList.contains('loading'); }, null, { timeout: 8000 }).then(() => page.waitForTimeout(150));
  await page.evaluate(() => Tsuzuri.Tour.start('write'));
  await settle();
  await page.keyboard.press('ArrowRight'); await settle();
  await page.keyboard.press('ArrowRight'); await settle();
  await page.keyboard.press('ArrowLeft'); await settle();
  assert((await count()).startsWith('2 /'), '← キーで1つ前の手順に戻れる');
  const swipe = (dx) => page.evaluate((d) => {
    const pop = document.querySelector('.tour-pop .tour-title');
    const r = pop.getBoundingClientRect(); const x = r.left + r.width / 2; const y = r.top + r.height / 2;
    const ev = (type, cx) => pop.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerType: 'touch', pointerId: 9, isPrimary: true, clientX: cx, clientY: y }));
    ev('pointerdown', x); ev('pointerup', x + d);
  }, dx);
  await swipe(-120); await settle();
  assert((await count()).startsWith('3 /'), '吹き出しを左へすべらせると次の手順へ');
  await swipe(120); await settle();
  assert((await count()).startsWith('2 /'), '右へすべらせると前の手順へ');
  await page.evaluate(() => { const c = document.querySelector('.tour-catch'); c.dispatchEvent(new MouseEvent('click', { bubbles: true })); });
  assert(await page.locator('.tour-next.nudge').count() === 1, '吹き出しの外を押すと「次へ」を軽くゆらして知らせる');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(200);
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
  // 2回目からは自動で始まらない
  await page.reload();
  await page.waitForTimeout(1200);
  assert(!(await page.evaluate(() => Tsuzuri.Tour.isActive())) && await page.locator('.tour-layer').count() === 0, '2回目からは自動で始まらない');
  assert(errors.length === 0, 'エラーなし ' + errors.join(' / '));
  await ctx.close();
}

/** すでに作品を書いている人：初めて新しい版を開いたときも一度だけ始まり、途中で閉じると元の作品に戻れる */
async function existingUser(browser) {
  console.log('すでに作品がある端末');
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 820 } });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
  // 先に自分の作品を作っておく（ツアーはまだ出さない）
  await page.addInitScript(() => { if (!sessionStorage.getItem('second')) { localStorage.setItem('tsuzuri.tourAutoStarted', 'true'); sessionStorage.setItem('second', '1'); } });
  await page.goto(BASE);
  await page.waitForTimeout(400);
  await page.evaluate(async () => { await Tsuzuri.App.createProject('わたしの長編'); });
  await page.waitForSelector('.editor-input');
  await page.evaluate(() => localStorage.removeItem('tsuzuri.tourAutoStarted'));
  await page.reload();
  await page.waitForSelector('.tour-welcome-pop .tour-title', { timeout: 10000 });
  assert(await page.evaluate(() => Tsuzuri.App.project.title) === 'わたしの長編', '自分の作品を開いたまま「ようこそ」のカードが出る');
  await page.locator('.tour-welcome-pop .tour-next').click();
  await page.waitForSelector('.tour-pop:not(.tour-welcome-pop) .tour-title', { timeout: 10000 });
  assert(await page.evaluate(() => /サンプル/.test(Tsuzuri.App.project.title)) && await page.locator('.modal-overlay').count() === 0, '「ツアーを始める」で、確かめ直さずにサンプル作品でツアーが始まる');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
  const back = page.locator('#toast .toast-action', { hasText: '「わたしの長編」に戻る' });
  assert(await back.count() === 1, 'ツアーを閉じると、元の作品に戻るボタンが出る');
  await back.click();
  await page.waitForTimeout(500);
  assert(await page.evaluate(() => Tsuzuri.App.project.title) === 'わたしの長編', '元の作品に戻れる');
  assert(errors.length === 0, 'エラーなし ' + errors.join(' / '));
  await ctx.close();
}

/** 「ようこそ」で「あとで」を選んだ人：ツアーもサンプル作品も開かず、どこから見られるかを知らせる。次からは出さない */
async function later(browser) {
  console.log('「あとで」を選んだとき（スマートフォン）');
  const ctx = await browser.newContext(Object.assign({}, devices['Pixel 7']));
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
  await page.goto(BASE);
  await page.waitForSelector('.tour-welcome-pop .tour-title', { timeout: 10000 });
  await page.locator('.tour-welcome-pop .btn', { hasText: 'あとで' }).click();
  await page.waitForTimeout(300);
  const toastText = await page.locator('#toast').textContent();
  assert(await page.locator('.tour-layer').count() === 0 && !(await page.evaluate(() => Tsuzuri.App.project)) && /「設定」の中の「使い方」/.test(toastText), '「あとで」で閉じ、サンプル作品は開かず、使い方の場所（設定の中）を知らせる');
  await page.reload();
  await page.waitForTimeout(1200);
  assert(await page.locator('.tour-layer').count() === 0, '次に開いたときは、もう出ない');
  assert(errors.length === 0, 'エラーなし ' + errors.join(' / '));
  await ctx.close();
}

(async () => {
  const browser = await chromium.launch();
  try {
    await run(browser, 'パソコンの幅', { viewport: { width: 1366, height: 860 } });
    await run(browser, 'スマートフォンの幅', Object.assign({}, devices['iPhone 13']));
    await existingUser(browser);
    await later(browser);
    console.log('すべて成功');
  } catch (e) {
    console.error(e.message);
    process.exitCode = 1;
  } finally {
    await browser.close();
  }
})();
