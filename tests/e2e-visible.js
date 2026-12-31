// 見えるはずの物が見えるか・送れるはずの所が送れるかの確認（任意）。Playwright が必要です。
//   node tools/build.mjs のあとで python3 -m http.server 8765 &   （リポジトリ直下で）
//   node tests/e2e-visible.js            （環境変数 E2E_ONLY=outline,colors,write,rows,steady,stray,kbd で、その組だけ）
// ・プロットの「構成表」は、話が多くても、最後の話まで動かせる（パソコン・スマートフォン）
// ・構成表の話の題・作品の一覧の締切のペース・「照合」のリンクの字が、どのテーマでも読める（地と同じ色にならない）
// ・執筆：話の一覧を隠しても、隠したまま窓を広げても・端末を回しても、本文が見える
// ・新しい魔法陣の、選ぶ行の字が重ならない。採点の一覧の行の頭がそろう
// ・「作品の採点」を開いた瞬間から、「閉じる」が同じ場所にある（結果が出たときに動かない）
// ・採点の画面に、「null」などの余計な文字が出ない（題材を読み取れない短い作品でも）
// ・設定資料・アイデア・構成表などの欄を押すと、打っている行が、画面のキーボードに隠れない
const { chromium } = require('playwright');
const path = require('path');
function ok(c, m, more) { console.log((c ? '  ✓ ' : '  ✗ ') + m + (c || !more ? '' : ' … ' + (typeof more === 'string' ? more : JSON.stringify(more)))); if (!c) process.exitCode = 1; }
const BASE = process.env.BASE_URL || 'http://127.0.0.1:8765/index.html';
const phone = (width, height) => ({ viewport: { width, height }, screen: { width, height }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
const desk = (width, height) => ({ viewport: { width, height } });

async function open(browser, options, o) {
  const ctx = await browser.newContext(Object.assign({ locale: 'ja-JP', serviceWorkers: 'block' }, options));
  await ctx.addInitScript(() => {
    try {
      for (const [k, v] of Object.entries({ tourAutoStarted: 'true', tutorialVer: '4', tipsOff: 'true', renameNoticed: 'true', tourOffered: 'true' })) localStorage.setItem('tsuzuri.' + k, v);
      if (!localStorage.getItem('tsuzuri.settings')) localStorage.setItem('tsuzuri.settings', JSON.stringify({ immersive: false }));
    } catch (e) { /* なし */ }
  });
  if (o && o.kbd) await ctx.addInitScript({ path: path.join(__dirname, 'fake-keyboard.js') });
  const page = await ctx.newPage();
  await page.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
  const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  await page.goto(BASE);
  await page.waitForFunction(() => window.Tsuzuri && window.Tsuzuri.App && window.Tsuzuri.App.openProject && document.querySelector('.home-feedback'));
  await page.waitForFunction(() => !document.querySelector('.boot') || document.querySelector('.boot.boot-out'), null, { timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(300);
  return { ctx, page, errs };
}
const sample = async (page) => {
  await page.getByRole('button', { name: /サンプル作品を開く/ }).first().click();
  await page.waitForSelector('.editor-input');
  await page.waitForTimeout(300);
};
const nav = async (page, route, params) => { await page.evaluate(([r, p]) => window.Tsuzuri.App.navigate(r, p), [route, params || {}]); await page.waitForTimeout(260); };
const rect = (page, sel) => page.evaluate((s) => { const e = [...document.querySelectorAll(s)].find((x) => x.getClientRects().length); if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height, r: r.right, b: r.bottom }; }, sel);
/** 字と地の明るさの比（WCAG の数え方）。明るい・暗い・セピアの順 */
async function contrasts(page, sel) {
  const out = [];
  for (const t of ['light', 'dark', 'sepia']) {
    await page.evaluate((x) => { document.documentElement.dataset.theme = x; }, t);
    out.push(await page.evaluate((s) => {
      const e = [...document.querySelectorAll(s)].find((x) => x.getClientRects().length); if (!e) return 0;
      const cv = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
      const rgb = (c, under) => { cv.clearRect(0, 0, 1, 1); if (under) { cv.fillStyle = `rgb(${under.join()})`; cv.fillRect(0, 0, 1, 1); } cv.fillStyle = c; cv.fillRect(0, 0, 1, 1); return [...cv.getImageData(0, 0, 1, 1).data]; };
      const chain = []; for (let p = e; p; p = p.parentElement) chain.unshift(getComputedStyle(p).backgroundColor);
      let bg = [255, 255, 255]; chain.forEach((c) => { bg = rgb(c, bg).slice(0, 3); });
      const fg = rgb(getComputedStyle(e).color, bg).slice(0, 3);
      const L = (c) => { const f = c.map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * f[0] + 0.7152 * f[1] + 0.0722 * f[2]; };
      const [a, b] = [L(fg), L(bg)].sort((x, y) => y - x); return +((a + 0.05) / (b + 0.05)).toFixed(2);
    }, sel));
  }
  await page.evaluate(() => { document.documentElement.dataset.theme = 'light'; });
  return out;
}
const long = (page) => page.evaluate(async () => {
  const S = window.Tsuzuri.Store; const q = S.newProject('長い作品'); const one = q.chapters[0];
  q.chapters = Array.from({ length: 26 }, (_, i) => Object.assign({}, one, { id: 'c' + i, title: `第${i + 1}話　題${i + 1}`, text: 'あ。'.repeat(40) }));
  await S.saveProject(q); await window.Tsuzuri.App.openProject(q.id, 'plot');
});

(async () => {
  const browser = await chromium.launch();
  const only = (process.env.E2E_ONLY || '').split(',').filter(Boolean);
  const run = (g) => !only.length || only.includes(g);

  if (run('outline')) for (const [name, o] of [['パソコン', desk(1280, 800)], ['スマートフォン', phone(360, 740)]]) {
    console.log(`プロットの「構成表」（${name}・26話）`);
    const { ctx, page, errs } = await open(browser, o);
    await long(page); await page.waitForTimeout(400);
    await page.locator('.plot-mode button, .plot-head .tab', { hasText: '構成表' }).first().click(); await page.waitForTimeout(300);
    const box = await rect(page, '#view');
    // ふつうの人と同じように、表の上でホイールを回す・指で送る
    if (o.hasTouch) {
      const cdp = await ctx.newCDPSession(page);
      for (let i = 0; i < 40; i++) await cdp.send('Input.synthesizeScrollGesture', { x: Math.round(box.x + box.w / 2), y: Math.round(box.b - 160), yDistance: -500, speed: 4000 });
    } else { await page.mouse.move(box.x + box.w / 2, box.y + box.h / 2); for (let i = 0; i < 40; i++) { await page.mouse.wheel(0, 500); await page.waitForTimeout(15); } }
    await page.waitForTimeout(300);
    const l = await page.evaluate(() => { const r = [...document.querySelectorAll('.outline-row')]; const b = r[r.length - 1].getBoundingClientRect(); const v = document.getElementById('view').getBoundingClientRect(); const t = r[r.length - 1].querySelector('.outline-title').getBoundingClientRect(); const hit = document.elementFromPoint(t.left + 20, (t.top + t.bottom) / 2); return { n: r.length, top: b.top, bottom: b.bottom, view: [v.top, v.bottom], hit: !!hit && !!hit.closest('.outline-title') }; });
    ok(l.n === 26 && l.bottom <= l.view[1] + 1 && l.top >= l.view[0] && l.hit, `${name}：最後の話（26話）まで動かせて、題を押せる`, l);
    ok(!errs.length, 'エラーが出ない', errs.slice(0, 3));
    await ctx.close();
  }

  if (run('colors')) {
    console.log('字の色（地との明るさの比。4.5 以上で読みやすい：WCAG 1.4.3）');
    const { ctx, page, errs } = await open(browser, desk(1280, 800));
    await long(page); await page.waitForTimeout(300);
    await page.locator('.plot-mode button, .plot-head .tab', { hasText: '構成表' }).first().click(); await page.waitForTimeout(250);
    const t = await contrasts(page, '.outline-title');
    ok(t.every((x) => x >= 4.5), `構成表の話の題（明るい ${t[0]}・暗い ${t[1]}・セピア ${t[2]}）`, t);
    await page.evaluate(async () => { const p = window.Tsuzuri.App.project; p.deadline = new Date(Date.now() + 20 * 864e5).toISOString().slice(0, 10); p.goal = 100000; p.goalChars = 100000; await window.Tsuzuri.Store.saveProject(p); });
    await nav(page, 'home');
    // 締切のペースが出ていないときも、同じ書き方の見本で色を確かめる
    await page.evaluate(() => { if (!document.querySelector('.project-card-pace')) { const c = document.querySelector('.project-card'); const d = document.createElement('div'); d.className = 'project-card-pace'; d.textContent = '締切まで 20日'; (c || document.getElementById('view')).appendChild(d); } });
    const p = await contrasts(page, '.project-card-pace');
    ok(p.every((x) => x >= 4.5), `作品の一覧の、締切のペース（明るい ${p[0]}・暗い ${p[1]}・セピア ${p[2]}）`, p);
    for (const [name, cls] of [['世界観ルールの「舞台」の食い違い', 'stage-issue'], ['物語の足どり', 'journey-places']]) {
      await page.evaluate((c) => { document.querySelectorAll('.__probe').forEach((x) => x.remove()); const d = document.createElement('div'); d.className = c + ' __probe'; const b = document.createElement('button'); b.className = 'linkish'; b.textContent = '項目を開く'; d.appendChild(b); document.getElementById('view').appendChild(d); }, cls);
      const q = await contrasts(page, `.${cls}.__probe .linkish`);
      ok(q.every((x) => x >= 4.5), `${name}のリンク（明るい ${q[0]}・暗い ${q[1]}・セピア ${q[2]}）`, q);
    }
    ok(!errs.length, 'エラーが出ない', errs.slice(0, 3));
    await ctx.close();
  }

  if (run('write')) {
    console.log('執筆：話の一覧を隠しても、本文が見える');
    const chapters = (page) => page.locator('.editor-toolbar button[title*="話の一覧"], .editor-toolbar button[aria-label*="話の一覧"]').first();
    for (const [name, o] of [['パソコン 1280px', desk(1280, 800)], ['タブレットの横 1280px', phone(1280, 800)], ['960px の窓', desk(960, 700)]]) {
      const { ctx, page, errs } = await open(browser, o); await sample(page);
      const a = await rect(page, '.editor-main'); await chapters(page).click(); await page.waitForTimeout(250);
      const b = await rect(page, '.editor-main'); const text = await rect(page, '.editor-input');
      ok(b.w > a.w && text && text.w > 300, `${name}：話の一覧を隠すと、本文が広がる（${Math.round(a.w)}px → ${Math.round(b.w)}px）`, { a, b, text });
      await chapters(page).click(); await page.waitForTimeout(250);
      const c = await rect(page, '.editor-main'); const ch = await rect(page, '.chapters');
      ok(Math.abs(c.w - a.w) < 2 && ch && c.x >= ch.r - 1, `${name}：戻すと、元の並び`, { a, c, ch });
      ok(!errs.length, 'エラーが出ない', errs.slice(0, 3)); await ctx.close();
    }
    const g = await open(browser, desk(800, 900)); await sample(g.page);
    for (const w of [900, 1300, 800, 1000]) { await g.page.setViewportSize({ width: w, height: 800 }); await g.page.waitForTimeout(250); const m = await rect(g.page, '.editor-main'); ok(m.w > w * 0.6, `話の一覧を隠したまま、窓の幅を ${w}px にしても、本文が見える（${Math.round(m.w)}px）`, m); }
    // 集中モード
    await g.page.setViewportSize({ width: 1280, height: 800 }); await g.page.evaluate(() => { document.documentElement.requestFullscreen = () => Promise.reject(new Error('なし')); });
    await g.page.locator('.editor-toolbar button[title*="集中モード"], .editor-toolbar button[aria-label*="集中モード"]').first().click(); await g.page.waitForTimeout(300);
    const f = await rect(g.page, '.editor-main'); ok(f.w > 600, `集中モードでも、本文が見える（${Math.round(f.w)}px）`, f);
    await g.ctx.close();
  }

  if (run('rows')) {
    console.log('一覧の行');
    for (const [name, o] of [['スマートフォン', phone(360, 740)], ['パソコン', desk(1280, 800)]]) {
      const { ctx, page } = await open(browser, o); await sample(page);
      await nav(page, 'lore', { tab: 'sigil' });
      await page.locator('.sg-top button', { hasText: '魔法陣' }).click(); await page.waitForTimeout(200);
      await page.locator('.sc-new, .sg-empty button', { hasText: '魔法陣' }).first().click(); await page.waitForTimeout(300);
      const rows = await page.evaluate(() => [...document.querySelectorAll('.sc-choice')].map((e) => { const r = e.getBoundingClientRect(); return { h: e.clientHeight, sh: e.scrollHeight, y: Math.round(r.top), b: Math.round(r.bottom) }; }));
      ok(rows.length >= 4 && rows.every((x, i) => x.sh <= x.h + 1 && (!i || x.y >= rows[i - 1].b - 1)), `${name}：新しい魔法陣の、選ぶ行（${rows.length}行）の字が重ならない`, rows);
      await page.locator('.modal-footer button', { hasText: '作る' }).click(); await page.waitForTimeout(300);
      const list = await page.evaluate(() => { const e = document.querySelector('.sc-circles'); return e ? getComputedStyle(e).flexDirection : ''; });
      ok(list === 'row', `${name}：魔法陣の一覧は、横に並ぶ`, list);
      await page.evaluate(() => [...document.querySelectorAll('#top-actions button')].find((x) => /採点/.test(x.title + x.textContent + (x.getAttribute('aria-label') || ''))).click()); await page.waitForTimeout(500);
      const xs = await page.evaluate(() => [...document.querySelectorAll('ul.sc-list')].map((u) => [...u.children].map((l) => Math.round(l.getBoundingClientRect().left))).filter((a) => a.length > 1));
      ok(xs.length > 0 && xs.every((a) => a.every((x) => x === a[0])), `${name}：採点の一覧の、行の頭がそろう`, xs);
      await ctx.close();
    }
  }

  if (run('steady')) {
    console.log('「作品の採点」を開いた瞬間から、「閉じる」が動かない（遅い端末のまね）');
    for (const [name, o] of [['スマートフォン', phone(360, 740)], ['タブレット', phone(768, 1024)], ['パソコン', desk(1280, 800)]]) {
      const { ctx, page, errs } = await open(browser, o); await sample(page);
      const cdp = await ctx.newCDPSession(page); await cdp.send('Emulation.setCPUThrottlingRate', { rate: 6 });
      await page.evaluate(() => {
        window.__at = [];
        const tick = () => { const m = [...document.querySelectorAll('.modal')].pop(); const x = m && [...m.querySelectorAll('.modal-header button')].pop(); if (x) { const r = x.getBoundingClientRect(); const s = `${Math.round(r.left)},${Math.round(r.top)}`; const l = window.__at; if (l[l.length - 1] !== s) l.push(s); } requestAnimationFrame(tick); };
        tick();
      });
      const press = (l) => (o.hasTouch ? l.tap() : l.click());
      await press(page.locator('.score-btn').first()); await page.waitForSelector('.sc-cards', { timeout: 15000 }); await page.waitForTimeout(400);
      const one = await page.evaluate(() => window.__at.slice());
      await press(page.locator('.sc-scope .chip', { hasText: '表示中の話' })); await page.waitForTimeout(100); await page.waitForSelector('.sc-cards', { timeout: 15000 }); await page.waitForTimeout(400);
      const two = await page.evaluate(() => window.__at.slice());
      ok(one.length === 1 && two.length === 1 && !errs.length, `${name}：開いた瞬間から結果が出るまで・範囲を変えても、「閉じる」は同じ場所`, [one, two, errs]);
      await ctx.close();
    }
  }

  if (run('stray')) {
    console.log('採点の画面に、「null」などの余計な文字が出ない（題材を読み取れない短い作品）');
    const { ctx, page, errs } = await open(browser, desk(1280, 800));
    // 題材を読み取れない、短い作品を作る（「題材が近い人気作」の欄が出ない形）
    await page.evaluate(async () => {
      const S = window.Tsuzuri.Store;
      const p = S.newProject('灯台守のリツ（確認用）');
      p.chapters = [
        'リツは灯台の階段をのぼった。今日も海は静かだ。灯りをともすと、夜の色が少しだけやわらぐ。',
        '朝、戸をあけると潮のにおいがした。階段を下り、港まで歩く。船はまだ戻っていない。',
        '夜は長い。灯りを見つめながら、リツは父の言葉を思い出していた。海は待つものだ、と。',
      ].map((t, i) => S.newChapter('第' + (i + 1) + '話', t));
      await S.saveProject(p);
      await window.Tsuzuri.App.openProject(p.id);
    });
    await page.waitForSelector('.editor-input');
    await page.waitForTimeout(300);
    await page.locator('.score-btn').first().click();
    await page.waitForSelector('.sc-quick .sc-cards', { timeout: 15000 });
    await page.waitForTimeout(500);
    const r = await page.evaluate(() => {
      const box = document.querySelector('.modal') || document.body;
      const walk = document.createTreeWalker(box, NodeFilter.SHOW_TEXT);
      const bad = [];
      for (let n = walk.nextNode(); n; n = walk.nextNode()) {
        const t = n.nodeValue.trim();
        if (t === 'null' || t === 'undefined' || t === 'NaN' || t === 'false' || t === '[object Object]') {
          bad.push(t + '（' + (n.parentElement ? n.parentElement.className || n.parentElement.tagName : '?') + '）');
        }
      }
      return {
        bad,
        heads: [...document.querySelectorAll('.sc-quick h4')].map((h) => h.textContent),
        cards: document.querySelectorAll('.sc-quick .sc-card').length,
      };
    });
    ok(!r.bad.length, '採点の画面に、余計な文字（null など）が出ない', r.bad.slice(0, 4));
    ok(!r.heads.includes('題材が近い人気作') && r.heads.includes('参考になりそうな作家'),
      '題材を読み取れないときは「題材が近い人気作」を出さず、「参考になりそうな作家」は出す', r.heads);
    ok(r.cards >= 3 && !errs.length, '点の札は出ていて、エラーも出ない', [r.cards, errs.slice(0, 2)]);
    await ctx.close();
  }

  if (run('kbd')) {
    console.log('画面のキーボードを出したとき（縦のスマートフォン 360×740）');
    const { ctx, page, errs } = await open(browser, phone(360, 740), { kbd: true });
    await sample(page);
    const PAGES = [
      ['人物', () => window.Tsuzuri.App.navigate('lore', { tab: 'character' }), '.entry-item', '.entry-form', 40],
      ['世界観ルール', () => window.Tsuzuri.App.navigate('lore', { tab: 'rules' }), null, '.lore-detail', 14],
      ['年表', () => window.Tsuzuri.App.navigate('lore', { tab: 'timeline' }), null, '.lore-detail', 8],
      ['アイデア', () => window.Tsuzuri.App.navigate('ideas'), null, '#view', 6],
      ['構成表', () => window.Tsuzuri.App.navigate('plot'), '.plot-mode button:has-text("構成表"), .plot-head .tab:has-text("構成表")', '.plot', 3],
      ['設定', () => window.Tsuzuri.App.openSettings(), null, '.modal-body', 6],
    ];
    let all = 0; const hid = [];
    for (const [pn, go, first, scope, n] of PAGES) {
      await page.evaluate(go); await page.waitForTimeout(350);
      if (first) { await page.locator(first).first().tap(); await page.waitForTimeout(300); }
      const l = page.locator(`${scope} input.input:visible, ${scope} textarea:visible`); const count = Math.min(await l.count(), n);
      for (let i = 0; i < count; i++) {
        const el = l.nth(i);
        if (!(await el.evaluate((x) => (/^(text|search|number|)$/.test(x.type || '') || x.tagName === 'TEXTAREA') && !x.disabled && !x.readOnly))) continue;
        await el.evaluate((x) => x.scrollIntoView({ block: 'end' })); await page.waitForTimeout(40);
        try { await el.tap({ timeout: 1500 }); } catch (x) { hid.push(`${pn} ${i + 1}つ目：押せない`); continue; }
        await page.waitForTimeout(380);
        const r = await page.evaluate(() => { const k = window.__kbd; const c = k.caret(); const top = k.pan(); const bottom = top + window.innerHeight - (k.isOpen() ? k.height() : 0); let head = top; document.querySelectorAll('.lore-tabs, .modal-header, .plot-head').forEach((x) => { const cs = getComputedStyle(x); const b = x.getBoundingClientRect(); if ((cs.position === 'sticky' || x.matches('.modal-header')) && b.height && b.top <= top + 8) head = Math.max(head, b.bottom); }); return { open: k.isOpen(), c, head, bottom }; });
        all++;
        if (!(r.open && r.c && r.c.top >= r.head - 2 && r.c.bottom <= r.bottom + 2)) hid.push(`${pn} ${i + 1}つ目 ${JSON.stringify(r)}`);
        await page.evaluate(() => window.__kbd.close()); await page.waitForTimeout(200);
      }
      if (pn === '設定') await page.keyboard.press('Escape');
    }
    ok(all >= 30 && !hid.length, `欄を順に押すと、${all}個ぜんぶで、打つ所がキーボードに隠れない`, hid.slice(0, 5));
    ok(!errs.length, 'エラーが出ない', errs.slice(0, 3));
    await ctx.close();
  }
  for (const [name, dev] of [['縦のスマートフォン 360×740', phone(360, 740)], ['横にしたスマートフォン 780×360', phone(780, 360)], ['パソコン 1280×800', desk(1280, 800)]]) {
    console.log('「資料」から本文に入れた言葉が、見える所に出る（' + name + '）');
    const { ctx, page, errs } = await open(browser, dev, { kbd: !!dev.isMobile });
    await sample(page);
    const press = (l) => (dev.isMobile ? l.tap() : l.click());
    const WAYS = [
      ['技名', '|流星斬《ながれぼし》', async () => { const b = page.locator('.skill-box'); if (!(await b.evaluate((x) => x.open))) await press(b.locator('summary')); return b.locator('.reading-row').first(); }],
      ['読み方', '', async () => { const b = page.locator('.panel-body .sub-section', { hasText: '登録した読み方' }).last(); if (!(await b.evaluate((x) => x.open))) await press(b.locator('summary')); return b.locator('.reading-row').first(); }],
      ['人物の名前', 'リオ・アルベイン', async () => { const b = page.locator('.panel-body .ref-item').first(); if (!(await b.evaluate((x) => x.open))) await press(b.locator('summary')); return b.locator('.btn', { hasText: '本文に挿入' }); }],
    ];
    for (const [way, word, get] of WAYS) {
      // 長い話の、まん中あたりにカーソルを置いてから、画面を先頭に戻しておく（入れる所は、いま見えていない）
      const at = await page.evaluate(() => {
        const t = document.querySelector('.editor-input'); const fill = Array.from({ length: 60 }, (_, i) => `　${i + 1}行め。街道は、どこまでもまっすぐに続いている。`).join('\n');
        t.setRangeText(fill, 0, t.value.length, 'end'); t.dispatchEvent(new Event('input', { bubbles: true })); const i = t.value.indexOf('　40行め') + 6; t.focus({ preventScroll: true }); t.setSelectionRange(i, i); return i;
      });
      await page.waitForTimeout(500);
      await page.evaluate(() => { document.activeElement.blur(); if (window.__kbd) window.__kbd.close(); document.querySelector('.editor-scroll').scrollTop = 0; }); await page.waitForTimeout(250);
      if (!(await page.locator('.panel-tabs .tab[data-tab="ref"]').isVisible()) || await page.evaluate(() => { const r = document.querySelector('.panel-tabs .tab[data-tab="ref"]').getBoundingClientRect(); return r.left > innerWidth - 10 || r.right < 10; })) { await press(page.locator('.editor-toolbar button[title="添削パネルを表示/隠す"]')); await page.waitForTimeout(350); }
      await press(page.locator('.panel-tabs .tab[data-tab="ref"]')); await page.waitForTimeout(150);
      const b = await get(); await b.scrollIntoViewIfNeeded(); await press(b); await page.waitForTimeout(700);
      const r = await page.evaluate((i) => {
        const t = document.querySelector('.editor-input'); const k = window.__kbd; const end = t.selectionStart; const put = t.value.slice(i, end);
        const c = k ? k.caret() : null; const s = document.querySelector('.editor-scroll').getBoundingClientRect(); const p = document.querySelector('.side-panel'); const pr = p && p.getClientRects().length ? p.getBoundingClientRect() : null;
        const bottom = k ? k.pan() + innerHeight - (k.isOpen() ? k.height() : 0) : innerHeight; const x = (s.left + s.right) / 2; const y = c ? (c.top + c.bottom) / 2 : 0;
        const top = c ? document.elementFromPoint(x, y) : null;
        return { put, focus: document.activeElement === t, seen: !c || (c.top >= s.top - 2 && c.bottom <= Math.min(s.bottom, bottom) + 2), over: !!(top && top.closest('.side-panel')), panel: pr ? pr.left < innerWidth - 10 : false };
      }, at);
      ok((word ? r.put === word : /^\|.+《.+》$/.test(r.put)) && r.focus && r.seen && !r.over && r.panel === !dev.isMobile, `${way}：カーソルの所に入り、${dev.isMobile ? 'パネルがしまわれて、入った所が、キーボードの上に見える' : 'パネルは開いたまま'}`, r);
    }
    ok(!errs.length, 'エラーが出ない', errs.slice(0, 3));
    await ctx.close();
  }
  await browser.close();
  console.log(process.exitCode ? '失敗があります' : 'すべて通りました');
})().catch((e) => { console.error('失敗:', e); process.exit(1); });
