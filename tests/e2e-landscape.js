// 横画面のスマートフォン・「パソコンの形」・画面の向きの確認（任意）。Playwright が必要です。
//   node tools/build.mjs のあとで python3 -m http.server 8765 &   （リポジトリ直下で）
//   node tests/e2e-landscape.js
// ・横にしたスマートフォン（4つの大きさ）：全部の画面で横にはみ出さない・画面を切り替える列は左に7つとも見えて押せる・中身が高さの大部分を使う
// ・横にしてキーボードを出しても、本文が2行以上見える。設定資料などの欄は、縦でも横でも、打っている行がキーボードに隠れない
// ・文字を描く枠・魔法陣は、作った直後に、画面にぜんぶ見える
// ・その場のヒントは、説明している所に重ならない
// ・プロットの「構成表」は、最後の話まで動かせる。題の字が、どのテーマでも読める
// ・設定の「画面の形」：「パソコンの形」にすると、縦でも横でもパソコンの並べ方になり、開き直しても続く。「スマホの形」で戻る。Chrome の「PC版サイト」でも崩れない
// ・設定の「画面の向き」：全画面の間だけ向きを決める・開き直しても続く・「端末に合わせる」で任せる
// ・設定で「横画面」を選ぶと、どの状態から（全画面でない・パソコンの形・全画面を切っている）でも、その場で横になり、ほかの画面へ行っても続く
// ・自分から全画面にならない開き方では、「縦画面」に戻すと全画面も終わる。印と「いまは…画面です」は、押したらすぐ、いまの向きに合う（年表のボタンで変えたとき・本体を回したときも）
//   （環境変数 E2E_ONLY=land,tips,outline,kbd,form,site,turn,keep,other で、その組だけ）
// ・縦向きのスマートフォン・タブレット・パソコンの並べ方は変わらない。話の一覧を隠したまま幅が広くなっても、本文が見える
const { chromium } = require('playwright');
const path = require('path');
function ok(c, m, more) { console.log((c ? '  ✓ ' : '  ✗ ') + m + (c || !more ? '' : ' … ' + (typeof more === 'string' ? more : JSON.stringify(more)))); if (!c) process.exitCode = 1; }
const BASE = process.env.BASE_URL || 'http://127.0.0.1:8765/index.html';
const UA = 'Mozilla/5.0 (Linux; Android 14; SM-S921B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36';
const phone = (width, height, more) => Object.assign({ viewport: { width, height }, screen: { width, height }, hasTouch: true, isMobile: true, userAgent: UA, deviceScaleFactor: 2 }, more);
const desk = (width, height) => ({ viewport: { width, height } });
const NAV = ['作品', '執筆', '設定資料', 'アイデア', 'プロット', '地図', '設定'];

/** ホーム画面に入れたアプリのまね（全画面 API で全画面にしている間は、本物と同じく fullscreen と答える） */
const asApp = () => {
  const real = window.matchMedia.bind(window);
  window.matchMedia = (q) => { const m = real(q); if (!/display-mode:\s*standalone/.test(q)) return m; return new Proxy(m, { get: (t, k) => { if (k === 'matches') return !document.fullscreenElement; const v = t[k]; return typeof v === 'function' ? v.bind(t) : v; } }); };
};
async function open(browser, options, o) {
  o = o || {};
  const ctx = await browser.newContext(Object.assign({ locale: 'ja-JP', serviceWorkers: 'block' }, options));
  if (o.full) await ctx.addInitScript(asApp);
  await ctx.addInitScript((settings) => {
    try {
      for (const [k, v] of Object.entries({ tourAutoStarted: 'true', tutorialVer: '4', tipsOff: 'true', renameNoticed: 'true', tourOffered: 'true' })) localStorage.setItem('tsuzuri.' + k, v);
      if (!localStorage.getItem('tsuzuri.settings')) localStorage.setItem('tsuzuri.settings', JSON.stringify(settings));
    } catch (e) { /* なし */ }
    // 向きを決めるしくみのまね（頼まれたことを書き留める）。全画面でないときは、本物と同じく断る
    window.__turn = [];
    const so = window.screen.orientation;
    if (so) {
      Object.defineProperty(so, 'lock', { configurable: true, value: (t) => (document.fullscreenElement ? (window.__turn.push(t), Promise.resolve()) : Promise.reject(new DOMException('fullscreen', 'SecurityError'))) });
      Object.defineProperty(so, 'unlock', { configurable: true, value: () => { window.__turn.push('-'); } });
    }
  }, Object.assign({ immersive: !!o.full }, o.settings));
  if (o.kbd) await ctx.addInitScript({ path: path.join(__dirname, 'fake-keyboard.js') });
  const page = await ctx.newPage();
  await page.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
  await page.route(/wik(ipedia|tionary)\.org/, (r) => r.abort());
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
const nav = async (page, route, params) => { await page.evaluate(([r, p]) => window.Tsuzuri.App.navigate(r, p), [route, params || {}]); await page.waitForTimeout(route === 'map' ? 900 : 260); };
const rect = (page, sel) => page.evaluate((s) => { const e = [...document.querySelectorAll(s)].find((x) => x.getClientRects().length); if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height, r: r.right, b: r.bottom }; }, sel);
const shape = (page) => page.evaluate(() => { const S = window.Tsuzuri.Shape; return { low: S.low(), drawers: S.drawers(), navBottom: S.navBottom(), asPc: S.asPc(), canPc: S.canPc(), canTurn: S.canTurn(), w: document.documentElement.clientWidth, pc: document.documentElement.classList.contains('pc-form') }; });
/** はみ出し・画面を切り替える列・中身の高さ */
const layout = (page) => page.evaluate(() => {
  const root = document.documentElement; const vw = root.clientWidth; const vh = window.innerHeight;
  const items = [...document.querySelectorAll('#sidebar .nav-item')].filter((e) => e.getClientRects().length).map((e) => { const r = e.getBoundingClientRect(); const top = document.elementFromPoint((r.left + r.right) / 2, (r.top + r.bottom) / 2); return { t: e.textContent.trim(), h: r.height, w: r.width, in: r.left >= -1 && r.right <= vw + 1 && r.top >= -1 && r.bottom <= vh + 1, hit: !!top && e.contains(top) }; });
  const v = document.getElementById('view').getBoundingClientRect();
  // 横に送る列（overflow-x: auto・scroll）の外で、画面の右にはみ出している物
  const out = [];
  document.querySelectorAll('#main *, .modal *').forEach((e) => {
    const r = e.getBoundingClientRect();
    if (!r.width || !r.height || r.right <= vw + 1.5 || getComputedStyle(e).visibility === 'hidden') return;
    for (let p = e.parentElement; p; p = p.parentElement) { const cs = getComputedStyle(p); if (cs.overflowX !== 'visible' || cs.position === 'fixed') { if (/auto|scroll|hidden|clip/.test(cs.overflowX)) return; } }
    out.push(e.className && e.className.baseVal === undefined ? e.tagName + '.' + e.className : e.tagName);
  });
  return { over: Math.max(root.scrollWidth, document.body.scrollWidth) - vw, items, view: v.height, vh, out: out.slice(0, 4) };
});
/** 字と地の明るさの比（WCAG の数え方） */
const contrast = (page, sel) => page.evaluate((s) => {
  const e = [...document.querySelectorAll(s)].find((x) => x.getClientRects().length); if (!e) return 0;
  const cv = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  const rgb = (c, under) => { cv.clearRect(0, 0, 1, 1); if (under) { cv.fillStyle = `rgb(${under.join()})`; cv.fillRect(0, 0, 1, 1); } cv.fillStyle = c; cv.fillRect(0, 0, 1, 1); return [...cv.getImageData(0, 0, 1, 1).data]; };
  const chain = []; for (let p = e; p; p = p.parentElement) chain.unshift(getComputedStyle(p).backgroundColor);
  let bg = [255, 255, 255]; chain.forEach((c) => { bg = rgb(c, bg).slice(0, 3); });
  const fg = rgb(getComputedStyle(e).color, bg).slice(0, 3);
  const L = (c) => { const f = c.map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * f[0] + 0.7152 * f[1] + 0.0722 * f[2]; };
  const [a, b] = [L(fg), L(bg)].sort((x, y) => y - x); return +((a + 0.05) / (b + 0.05)).toFixed(2);
}, sel);

(async () => {
  const browser = await chromium.launch();
  const only = (process.env.E2E_ONLY || '').split(',').filter(Boolean);
  const run = (g) => !only.length || only.includes(g);

  // ───── 横にしたスマートフォン ─────
  if (run('land')) for (const [w, hh] of [[640, 300], [740, 336], [844, 390], [915, 412]]) {
    console.log(`横にしたスマートフォン ${w}×${hh}`);
    const { ctx, page, errs } = await open(browser, phone(w, hh));
    await sample(page);
    const s = await shape(page);
    ok(s.low && s.drawers && !s.navBottom && !s.asPc, '横向きのスマートフォンの並べ方になる', s);
    const bad = []; let least = 1; let navs = true; let navInfo = null;
    const look = async (name) => {
      const m = await layout(page);
      if (m.over > 0 || m.out.length) bad.push(`${name}（${m.over}px ${m.out.join('、')}）`);
      least = Math.min(least, m.view / m.vh);
      const good = NAV.every((t) => m.items.some((i) => i.t === t && i.in && i.h >= 40 && i.w >= 44));
      if (!good) { navs = false; navInfo = { name, items: m.items }; }
      return m;
    };
    const SCREENS = [['作品', 'home'], ['執筆', 'write'], ['人物', 'lore', { tab: 'character' }], ['生物', 'lore', { tab: 'creature' }], ['相関図', 'lore', { tab: 'relmap' }], ['文字・魔法陣', 'lore', { tab: 'sigil' }], ['世界観ルール', 'lore', { tab: 'rules' }],
      ['年表', 'lore', { tab: 'timeline' }], ['出番表', 'lore', { tab: 'cast' }], ['アイデア', 'ideas'], ['プロット', 'plot'], ['地図', 'map']];
    for (const [name, r, p] of SCREENS) { await nav(page, r, p); await look(name); }
    await nav(page, 'lore', { tab: 'character' }); await page.locator('.entry-item').first().tap(); await page.waitForTimeout(250); await look('人物の項目');
    ok(!bad.length, `全部の画面（${SCREENS.length + 1}）で、横にはみ出さない`, bad);
    ok(navs, '画面を切り替える列は左にあり、7つとも画面の中に見える（高さ 40px 以上）', navInfo);
    ok(least >= 0.8, `中身が、画面の高さの ${Math.round(least * 100)}% を使う（80% 以上）`);
    // 押して動く
    for (const [t, sel] of [['執筆', '.editor-input'], ['プロット', '.plot'], ['地図', '.map-stage'], ['作品', '.home-feedback']]) { await page.locator('#sidebar .nav-item', { hasText: t }).first().tap(); await page.waitForTimeout(t === '地図' ? 700 : 250); if (!(await rect(page, sel))) { ok(false, `「${t}」を押すと開く`); } }
    // 執筆：本文が広い。話の一覧・パネルは重ねて開き、閉じると本文に戻る
    await nav(page, 'write');
    const sheet = await page.evaluate(() => { const r = document.querySelector('.editor-scroll').getBoundingClientRect(); const lh = parseFloat(getComputedStyle(document.querySelector('.editor-input')).lineHeight); return { part: r.height / window.innerHeight, lines: r.height / lh }; });
    ok(sheet.part >= 0.55 && sheet.lines >= 5, `執筆：本文の所が高さの ${Math.round(sheet.part * 100)}%・${sheet.lines.toFixed(1)}行ぶん`, sheet);
    await page.locator('.editor-toolbar button[title*="話の一覧"], .editor-toolbar button[aria-label*="話の一覧"]').first().tap(); await page.waitForTimeout(250);
    const ch = await rect(page, '.chapters'); const main1 = await rect(page, '.editor-main');
    ok(!!ch && ch.w <= w * 0.55 && main1.w > w * 0.6, '話の一覧は、本文の上に重ねて開く（本文の幅は変わらない）', { ch, main1 });
    await page.locator('.chapters button[title*="閉じる"], .chapters button[aria-label*="閉じる"]').first().tap(); await page.waitForTimeout(250);
    ok(!(await rect(page, '.chapters')), '話の一覧を閉じられる');
    // ダイアログ：見出しとボタンの段がいつも見え、中身を送れる
    await page.evaluate(() => window.Tsuzuri.App.openSettings()); await page.waitForTimeout(300);
    const dlg = await page.evaluate(() => { const m = document.querySelector('.modal').getBoundingClientRect(); const b = document.querySelector('.modal-body'); return { top: m.top, bottom: m.bottom, vh: window.innerHeight, body: b.clientHeight, more: b.scrollHeight > b.clientHeight }; });
    ok(dlg.top >= 0 && dlg.bottom <= dlg.vh && dlg.body >= dlg.vh * 0.6, `設定のダイアログ：画面に収まり、中身が高さの ${Math.round(dlg.body / dlg.vh * 100)}% を使う`, dlg);
    await page.keyboard.press('Escape'); await page.waitForTimeout(200);
    // 文字を描く枠と魔法陣：作った直後に、ぜんぶ見える
    await nav(page, 'lore', { tab: 'sigil' });
    await page.locator('.sg-add').first().tap(); await page.waitForTimeout(700);
    const pad = await rect(page, '.sg-pad'); const pen = await rect(page, '.sg-tool[data-tool=pen]'); const kit = await rect(page, '.sg-kit'); const box = await rect(page, '.sg-pad-col');
    ok(!!pad && pad.y >= 43 && pad.b <= hh + 1 && pad.h >= hh * 0.6 && Math.abs(pad.w - pad.h) < 2, `文字を足すと、書く枠がぜんぶ見える（${Math.round(pad.w)}×${Math.round(pad.h)}）`, pad);
    ok(!!pen && pen.x >= pad.r && pen.y >= 0 && pen.b <= hh, 'ペンなどの道具は、描く所の右に見える', pen);
    ok(!!kit && !!box && kit.x >= pad.r && box.b <= hh + 1 && kit.b <= hh + 1, '描く所と道具が、1つの枠に入って、いっしょに見える', { kit, box });
    const away = await page.evaluate(async () => { const v = document.querySelector('.sg-pad').closest('.view-lore'); const y0 = document.querySelector('.sg-pad').getBoundingClientRect().top; const s0 = v.scrollTop; v.scrollTop = s0 + 150; await new Promise((r) => setTimeout(r, 80)); const y1 = document.querySelector('.sg-pad').getBoundingClientRect().top; const moved = v.scrollTop - s0; v.scrollTop = s0; return { moved, went: Math.round(y0 - y1) }; });
    ok(away.moved > 60 && Math.abs(away.went - away.moved) <= 1, '下へ送ると、描く所もいっしょに流れていく（ついてこない）', away);
    await page.locator('.sg-top button', { hasText: '魔法陣' }).tap(); await page.waitForTimeout(200);
    await page.locator('.sc-new, .sg-empty button', { hasText: '魔法陣' }).first().tap(); await page.waitForTimeout(300);
    const rows = await page.evaluate(() => [...document.querySelectorAll('.sc-choice')].map((e) => ({ h: e.clientHeight, sh: e.scrollHeight })));
    ok(rows.length >= 4 && rows.every((x) => x.sh <= x.h + 1), '新しい魔法陣：選ぶ行の字が、下の行に重ならない', rows);
    await page.locator('.modal-footer button', { hasText: '作る' }).tap(); await page.waitForTimeout(500);
    const st = await rect(page, '.sc-stage');
    ok(!!st && st.y >= 43 && st.b <= hh + 1 && st.h >= hh * 0.6, `魔法陣は、作った直後に、ぜんぶ見える（${Math.round(st.w)}×${Math.round(st.h)}）`, st);
    // 地図：道具は左、「パネル」は右に開いて、地図も見える
    await nav(page, 'map');
    await page.locator('.map-topbar button[title*="パネル"], .map-topbar button[aria-label*="パネル"]').first().tap(); await page.waitForTimeout(350);
    const mp = { stage: await rect(page, '.map-stage'), side: await rect(page, '.map-inspector'), tools: await rect(page, '.map-tools') };
    ok(mp.tools.h > hh * 0.6 && mp.side.x >= mp.stage.r - 2 && mp.stage.w >= w * 0.4 && mp.stage.h >= hh * 0.6, '地図：道具は左に縦、詳細は右に開き、地図が見えたまま', mp);
    ok(!errs.length, 'エラーが出ない', errs.slice(0, 3));
    await ctx.close();
  }

  // ───── その場のヒント（説明している所に、重ならない） ─────
  if (run('tips')) for (const [w, hh] of [[640, 300], [740, 336]]) {
    console.log(`その場のヒント（横にしたスマートフォン ${w}×${hh}）`);
    const { ctx, page, errs } = await open(browser, phone(w, hh));
    await page.evaluate(async () => { localStorage.setItem('tsuzuri.tipsOff', 'false'); const S = window.Tsuzuri.Store; const q = S.newProject('ヒントを見る話'); await S.saveProject(q); await window.Tsuzuri.App.openProject(q.id, 'write'); });
    await page.waitForTimeout(400);
    const bad = []; const seen = [];
    for (const [r, p] of [['lore', { tab: 'character' }], ['plot'], ['ideas'], ['map']]) {
      await nav(page, r, p);
      const id = await page.evaluate(() => { localStorage.removeItem('tsuzuri.tipsLast'); return window.Tsuzuri.Tips.checkNow(); });
      await page.waitForTimeout(250);
      const t = await page.evaluate((x) => {
        const tip = window.Tsuzuri.Tips.TIPS.find((k) => k.id === x); const pop = document.querySelector('.tip-pop'); if (!tip || !pop) return null;
        const a = tip.at().getBoundingClientRect(); const b = pop.getBoundingClientRect(); const nav7 = document.getElementById('sidebar').getBoundingClientRect();
        return { over: Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top)), inside: b.left >= nav7.right && b.right <= window.innerWidth && b.top >= 0 && b.bottom <= window.innerHeight };
      }, id);
      if (t) seen.push(id);
      if (!t || t.over > 0 || !t.inside) bad.push({ r, id, t });
      const okBtn = page.locator('.tip-ok'); if (await okBtn.count()) await okBtn.tap();
      await page.waitForTimeout(150);
    }
    ok(seen.length === 4 && !bad.length, `4つのヒントが、画面の中に出て、説明している所と、切り替えの列に重ならない（${seen.join('・')}）`, bad);
    ok(!errs.length, 'エラーが出ない', errs.slice(0, 3));
    await ctx.close();
  }

  // ───── 構成表（話が多い作品） ─────
  if (run('outline')) for (const [name, o] of [['横にしたスマートフォン', phone(740, 336)], ['縦のスマートフォン', phone(360, 740)], ['パソコン', desk(1280, 800)]]) {
    console.log(`プロットの「構成表」（${name}）`);
    const { ctx, page, errs } = await open(browser, o);
    await page.evaluate(async () => {
      const S = window.Tsuzuri.Store; const q = S.newProject('長い作品'); const one = q.chapters[0];
      q.chapters = Array.from({ length: 26 }, (_, i) => Object.assign({}, one, { id: 'c' + i, title: `第${i + 1}話　題${i + 1}`, text: 'あ。'.repeat(40) }));
      await S.saveProject(q); await window.Tsuzuri.App.openProject(q.id, 'plot');
    });
    await page.waitForTimeout(400);
    await page.locator('.plot-mode button, .plot-head .tab', { hasText: '構成表' }).first().click(); await page.waitForTimeout(300);
    const list = await page.evaluate(() => { const r = [...document.querySelectorAll('.outline-row')]; const last = r[r.length - 1]; const box = document.querySelector('.plot.outline'); box.scrollTop = box.scrollHeight; const b = last.getBoundingClientRect(); const v = document.getElementById('view').getBoundingClientRect(); return { n: r.length, bottom: b.bottom, top: b.top, view: v.bottom }; });
    ok(list.n === 26 && list.bottom <= list.view + 1 && list.top < list.view, `${name}：26話の最後まで動かせる`, list);
    const c = [];
    for (const t of ['light', 'dark', 'sepia']) { await page.evaluate((x) => { document.documentElement.dataset.theme = x; }, t); c.push(await contrast(page, '.outline-title')); }
    ok(c.every((x) => x >= 4.5), `${name}：話の題が読める（字と地の明るさの比 明るい ${c[0]}・暗い ${c[1]}・セピア ${c[2]}）`, c);
    ok(!errs.length, 'エラーが出ない', errs.slice(0, 3));
    await ctx.close();
  }

  // ───── キーボード ─────
  if (run('kbd')) for (const [w, hh, name] of [[740, 336, '横にして'], [360, 740, '縦のまま']]) {
    console.log(`${name}キーボードを出す ${w}×${hh}`);
    const { ctx, page, errs } = await open(browser, phone(w, hh), { kbd: true });
    await sample(page);
    await page.locator('.editor-input').tap({ position: { x: 120, y: 60 } }); await page.waitForTimeout(600);
    const e = await page.evaluate(() => { const k = window.__kbd; const top = k.pan(); const bottom = top + window.innerHeight - k.height(); const s = document.querySelector('.editor-scroll').getBoundingClientRect(); const lh = parseFloat(getComputedStyle(document.querySelector('.editor-input')).lineHeight); const c = k.caret(); return { open: k.isOpen(), lines: (Math.min(bottom, s.bottom) - Math.max(top, s.top)) / lh, caret: c && c.top >= Math.max(top, s.top) - 1 && c.bottom <= bottom + 1, up: document.documentElement.classList.contains('kbd-up') }; });
    ok(e.open && e.up && e.caret && e.lines >= 2, `執筆：打っている行が見え、本文が ${e.lines.toFixed(1)}行ぶん見える`, e);
    await page.evaluate(() => window.__kbd.close()); await page.waitForTimeout(300);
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

  // ───── 画面の形（パソコンの形） ─────
  if (run('form')) for (const [w, hh, name] of [[360, 740, '縦'], [740, 336, '横']]) {
    console.log(`設定の「画面の形」（${name} ${w}×${hh}）`);
    const { ctx, page, errs } = await open(browser, phone(w, hh), { full: true });
    await sample(page);
    await page.evaluate(() => window.Tsuzuri.App.openSettings()); await page.waitForTimeout(300);
    const before = await shape(page);
    ok(before.canPc && !before.pc, 'はじめは「スマホの形」', before);
    await page.locator('.shape-settings .chip', { hasText: 'パソコンの形' }).tap();
    await page.waitForFunction(() => document.documentElement.clientWidth === 980, null, { timeout: 5000 }).catch(() => {});
    await page.waitForTimeout(500);
    const s = await shape(page);
    ok(s.w === 980 && s.pc && s.asPc && !s.low && !s.drawers && !s.navBottom, '「パソコンの形」にすると、幅 980px の、パソコンの並べ方になる', s);
    ok(await page.evaluate(() => !document.fullscreenElement && !window.Tsuzuri.Immersive.wanted()), 'その間は、全画面にしない（全画面にすると、スマホの形に戻ってしまうため）');
    ok((await page.locator('.shape-settings .chip.active').allTextContents()).join('・') === 'パソコンの形・端末に合わせる' && await page.locator('.shape-settings .field-hint', { hasText: 'スマホの形に戻ります' }).count() === 1, '選んだ形に印が付く。向きは「端末に合わせる」で、選ぶとスマホの形に戻ると書いてある', await page.locator('.shape-settings .chip.active').allTextContents());
    await page.keyboard.press('Escape'); await page.waitForTimeout(300);
    await nav(page, 'write');
    const side = { ch: await rect(page, '.chapters'), main: await rect(page, '.editor-main') };
    ok(!!side.ch && side.main.x >= side.ch.r - 1 && side.main.w > 400, '執筆：話の一覧と本文が、横に並ぶ', side);
    await page.locator('.editor-toolbar button[title*="話の一覧"], .editor-toolbar button[aria-label*="話の一覧"]').first().tap(); await page.waitForTimeout(200);
    const alone = await rect(page, '.editor-main');
    ok(alone.w > 800, '話の一覧を隠すと、本文が広がる（消えない）', alone);
    await page.locator('.editor-toolbar button[title*="話の一覧"], .editor-toolbar button[aria-label*="話の一覧"]').first().tap();
    await nav(page, 'lore', { tab: 'character' });
    const lore = { list: await rect(page, '.lore-list-pane, .lore-side'), detail: await rect(page, '.lore-detail') };
    ok(!!lore.list && !!lore.detail && lore.detail.x >= lore.list.r - 1, '設定資料：一覧と中身が、横に並ぶ', lore);
    const m = await layout(page);
    ok(NAV.every((t) => m.items.some((i) => i.t === t && i.in)) && m.items.some((i) => i.t === '使い方' && i.in), '左の列の「使い方」「設定」まで見える', m.items);
    await page.waitForTimeout(700);
    await page.reload(); await page.waitForFunction(() => window.Tsuzuri && window.Tsuzuri.App && window.Tsuzuri.App.project); await page.waitForTimeout(400);
    ok((await shape(page)).w === 980, '開き直しても、パソコンの形のまま');
    await page.locator('#sidebar .nav-item', { hasText: /^設定$/ }).tap(); await page.waitForTimeout(300);
    await page.locator('.shape-settings .chip', { hasText: 'スマホの形' }).tap();
    await page.waitForFunction((x) => document.documentElement.clientWidth === x, w, { timeout: 5000 }).catch(() => {});
    await page.waitForTimeout(400);
    const back = await shape(page);
    ok(back.w === w && !back.pc && back.drawers && back.low === (name === '横'), '「スマホの形」で、元に戻る', back);
    ok(!errs.length, 'エラーが出ない', errs.slice(0, 3));
    await ctx.close();
  }

  // ───── Chrome の「PC版サイト」（ページの幅が 980px になる。設定はスマホの形のまま） ─────
  if (run('site')) for (const [name, view, screen] of [['縦', { width: 980, height: 2014 }, { width: 360, height: 740 }], ['横', { width: 980, height: 445 }, { width: 740, height: 336 }]]) {
    console.log(`Chrome の「PC版サイト」（${name}）`);
    const { ctx, page, errs } = await open(browser, phone(980, view.height, { viewport: view, screen }), { full: true });
    await sample(page);
    const s = await shape(page); const side = { ch: await rect(page, '.chapters'), main: await rect(page, '.editor-main') };
    ok(s.asPc && !s.low && !s.drawers && !!side.ch && side.main.x >= side.ch.r - 1, `${name}：パソコンの並べ方で開く`, { s, side });
    ok(await page.evaluate(() => !document.fullscreenElement), `${name}：触れても、全画面にしない（パソコンの並べ方のまま）`);
    const m = await layout(page); ok(m.over <= 0 && !m.out.length, `${name}：横にはみ出さない`, m);
    ok(!errs.length, 'エラーが出ない', errs.slice(0, 3));
    await ctx.close();
  }

  // ───── 画面の向き ─────
  if (run('turn')) {
    console.log('設定の「画面の向き」');
    const { ctx, page, errs } = await open(browser, phone(360, 740), { full: true });
    await sample(page);
    const turns = () => page.evaluate(() => window.__turn.slice());
    await page.locator('#topbar').tap(); await page.waitForTimeout(400);
    ok(await page.evaluate(() => !!document.fullscreenElement) && !(await turns()).length, '触れると全画面になる。向きは、決めていなければ頼まない', await turns());
    await page.evaluate(() => window.Tsuzuri.App.openSettings()); await page.waitForTimeout(300);
    await page.locator('.shape-settings .chip', { hasText: '横画面' }).tap(); await page.waitForTimeout(200);
    ok((await turns()).join() === 'landscape', '「横画面」で、すぐに横にする', await turns());
    await page.locator('.shape-settings .chip', { hasText: '縦画面' }).tap(); await page.waitForTimeout(200);
    ok((await turns()).join() === 'landscape,portrait', '「縦画面」で、縦にする', await turns());
    await page.waitForTimeout(700); await page.reload(); await page.waitForFunction(() => window.Tsuzuri && window.Tsuzuri.App && window.Tsuzuri.App.project); await page.waitForTimeout(400);
    ok(!(await turns()).length, '開き直した直後（全画面の前）は、まだ頼まない', await turns());
    await page.locator('#topbar').tap(); await page.waitForTimeout(400);
    ok((await turns()).join() === 'portrait', '触れて全画面になると、決めた向きにする', await turns());
    await page.evaluate(() => window.Tsuzuri.App.openSettings()); await page.waitForTimeout(300);
    await page.locator('.shape-settings .chip', { hasText: '端末に合わせる' }).tap(); await page.waitForTimeout(200);
    ok((await turns()).pop() === '-', '「端末に合わせる」で、端末に任せる', await turns());
    // ボタンで横にする（年表の「横画面で見る」などで使う部品）
    await page.keyboard.press('Escape'); await page.waitForTimeout(200);
    const t = await page.evaluate(async () => { const S = window.Tsuzuri.Shape; const r = await S.turn('landscape'); const on = S.turned; S.release(); return { r, on, off: S.turned, log: window.__turn.slice(-2), full: !!document.fullscreenElement }; });
    ok(t.r && t.on === 'landscape' && !t.off && t.log.join() === 'landscape,-' && t.full, 'ボタンで横にして、やめると元に戻る（全画面はそのまま）', t);
    ok(!errs.length, 'エラーが出ない', errs.slice(0, 3));
    await ctx.close();
    // 全画面を切っている人が、ボタンで横にしたとき：そのときだけ全画面にして、やめたら全画面もやめる
    const b = await open(browser, phone(360, 740)); await sample(b.page);
    await b.page.evaluate(() => { const x = document.createElement('button'); x.id = 'try'; x.textContent = '横'; Object.assign(x.style, { position: 'fixed', left: '100px', top: '200px', zIndex: 999, padding: '20px' }); x.onclick = async () => { window.__r = await window.Tsuzuri.Shape.turn('landscape'); }; document.body.appendChild(x); });
    await b.page.locator('#try').tap(); await b.page.waitForTimeout(400);
    const on = await b.page.evaluate(() => ({ r: window.__r, full: !!document.fullscreenElement, log: window.__turn.join() }));
    await b.page.evaluate(() => window.Tsuzuri.Shape.release()); await b.page.waitForTimeout(400);
    const off = await b.page.evaluate(() => ({ full: !!document.fullscreenElement, turned: window.Tsuzuri.Shape.turned }));
    ok(on.r && on.full && on.log === 'landscape' && !off.full && !off.turned, '全画面を切っている人でも、ボタンの間だけ全画面にして横にし、やめると元に戻す', { on, off });
    await b.ctx.close();
  }

  // ───── 設定で横画面を選ぶ（画面が本当に回る、まねのスマートフォンで） ─────
  if (run('keep')) {
    console.log('設定で「横画面」を選ぶと、その場で横画面になる');
    /**
     * held … 手で持っている向き（自動回転を入れているとき）、locked … ページが決めた向き。全画面にできるのは、押した操作の中だけ。
     * 本物の Android の Chrome と同じく、画面は頼んでから少したって回り、lock() の返事は、回り終わってから来る
     * （Chromium の screen_orientation_provider.cc の OnOrientationChange）。別の lock()・unlock()・全画面の終わりで、待っている lock() は AbortError になる。
     * o.silent … 画面は回るが、lock() の返事が来ない端末、o.stuck … 返事も来ず、画面も回らない端末
     */
    const fake = async (o) => {
      o = o || {};
      const st = { held: 'portrait', locked: '' };
      const ctx = await browser.newContext(Object.assign({ locale: 'ja-JP', serviceWorkers: 'block' }, phone(360, 780)));
      if (!o.browser) await ctx.addInitScript(asApp);
      const page = await ctx.newPage(); const errs = []; page.on('pageerror', (e) => errs.push(e.message));
      await page.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
      const turn = async () => { const wide = (st.locked || st.held) === 'landscape'; await page.setViewportSize(wide ? { width: 780, height: 360 } : { width: 360, height: 780 }); };
      await page.exposeFunction('__lock', async (to) => { st.locked = to; if (!o.stuck) setTimeout(() => turn().catch(() => {}), 300); });
      await ctx.addInitScript(([settings, lockable, silent]) => {
        try {
          for (const [k, v] of Object.entries({ tourAutoStarted: 'true', tutorialVer: '4', tipsOff: 'true', renameNoticed: 'true', tourOffered: 'true' })) localStorage.setItem('tsuzuri.' + k, v);
          if (!localStorage.getItem('tsuzuri.settings')) localStorage.setItem('tsuzuri.settings', JSON.stringify(settings));
        } catch (e) { /* なし */ }
        let full = null; let wait = null; const say = () => document.dispatchEvent(new Event('fullscreenchange'));
        const drop = () => { if (wait) { const w = wait; wait = null; w.ng(new DOMException('canceled', 'AbortError')); } };
        const side = () => (window.matchMedia('(orientation: landscape)').matches ? 'landscape' : 'portrait');
        Object.defineProperty(Document.prototype, 'fullscreenElement', { configurable: true, get: () => full });
        Element.prototype.requestFullscreen = function () { if (!navigator.userActivation.isActive) return Promise.reject(new TypeError('Permissions check failed')); return new Promise((ok) => setTimeout(() => { full = this; say(); ok(); }, 50)); };
        Document.prototype.exitFullscreen = function () { return new Promise((ok) => setTimeout(() => { full = null; drop(); window.__lock(''); say(); ok(); }, 50)); };
        const so = window.screen.orientation; const set = (k, value) => Object.defineProperty(so, k, { configurable: true, value });
        set('lock', (to) => {
          drop();
          if (!full) return Promise.reject(new DOMException('fullscreen', 'SecurityError'));
          if (!lockable) return Promise.reject(new DOMException('no', 'NotSupportedError'));
          window.__lock(to);
          if (side() === to && !silent) return Promise.resolve();
          return new Promise((ok, ng) => { wait = { to, ok, ng }; });
        });
        set('unlock', () => { drop(); window.__lock(''); });
        window.matchMedia('(orientation: landscape)').addEventListener('change', () => { if (wait && wait.to === side() && !silent) { const w = wait; wait = null; w.ok(); } });
      }, [o.settings || {}, o.lock !== false, !!(o.silent || o.stuck)]);
      await page.goto(BASE); await page.waitForSelector('.home-feedback'); await page.waitForTimeout(500);
      await sample(page);
      return { ctx, page, errs, st, turn };
    };
    const now = (page) => page.evaluate(() => ({ wide: innerWidth > innerHeight, w: document.documentElement.clientWidth, full: !!document.fullscreenElement, set: (({ pcForm, orient }) => ({ pcForm: !!pcForm, orient: orient || '' }))(JSON.parse(localStorage.getItem('tsuzuri.settings'))), on: [...document.querySelectorAll('.shape-settings .chip.active')].map((c) => c.textContent).join('・'), press: [...document.querySelectorAll('.shape-settings .chip[aria-pressed="true"]')].map((c) => c.textContent).join('・'), say: (document.querySelector('.shape-now') || {}).textContent, dlg: !!document.querySelector('.shape-settings') }));
    const settings = async (page) => { await page.evaluate(() => window.Tsuzuri.App.openSettings()); await page.waitForSelector('.shape-settings'); await page.waitForTimeout(150); };
    /** 押して、すぐあと（画面が回る前）と、落ち着いたあとの様子を見る */
    const choose = async (page, t, wait) => { await page.locator('.shape-settings .chip', { hasText: t }).tap(); await page.waitForTimeout(40); const soon = await now(page); await page.waitForTimeout(wait || 900); return { soon, then: await now(page) }; };
    const shut = async (page) => { await page.locator('.modal-header .btn').last().tap(); await page.waitForSelector('.modal-overlay', { state: 'detached' }); await page.waitForTimeout(200); };
    const back = async (page) => { await page.evaluate(() => document.exitFullscreen()); await page.waitForTimeout(700); }; // 戻る操作で、全画面が解ける
    const touch = async (page) => { await page.locator('#topbar').tap(); await page.waitForTimeout(700); };

    let f = await fake(); let { page } = f;
    await settings(page); await back(page); let v = await now(page);
    ok(!v.full && !v.wide, '（はじめは、全画面でない・縦）', v);
    let c = await choose(page, '横画面'); v = c.then;
    ok(v.wide && v.full && v.on.endsWith('横画面') && v.set.orient === 'landscape' && f.st.held === 'portrait', '全画面でなくても、「横画面」を押したその場で、横画面になる（端末は縦に持ったまま）', v);
    ok(!c.soon.wide && c.soon.on.endsWith('横画面') && c.soon.press === c.soon.on, '印は、画面が回り終わるのを待たずに、押したらすぐ付く', c.soon);
    ok(v.say === 'いまは横画面です（本体を回しても、横画面のままです）。', 'いまの向きが、言葉でも書いてある', v.say);
    let chip = await page.evaluate(() => { const r = [...document.querySelectorAll('.shape-settings .chip')].find((c) => c.textContent === '横画面').getBoundingClientRect(); const b = document.querySelector('.modal-body').getBoundingClientRect(); return r.top >= b.top - 1 && r.bottom <= Math.min(b.bottom, innerHeight) + 1; });
    ok(v.dlg && chip, '設定の画面は開いたままで、押した所が見えている', chip);
    await shut(page); v = await now(page); ok(v.wide && v.full, '設定を閉じても、横画面のまま', v);
    for (const [r, p] of [['write'], ['lore', { tab: 'timeline' }], ['map'], ['home']]) await nav(page, r, p);
    v = await now(page); ok(v.wide && v.full, 'ほかの画面へ行っても、横画面のまま', v);
    await back(page); v = await now(page); await touch(page); const w2 = await now(page);
    ok(!v.wide && w2.wide && w2.full, '戻る操作で全画面が解けても、次に画面に触れると、また横になる', [v, w2]);
    await settings(page); await back(page); v = await now(page);
    ok(!v.wide && v.on.endsWith('横画面') && v.say === 'いまは縦画面です（画面に触れて全画面になると、横画面になります）。', '全画面が解けて縦に戻っているときは、どうすると横画面になるかを書く', v);
    v = (await choose(page, '横画面')).then;
    ok(v.wide && v.full, 'もう選んである「横画面」を押しても、横になる', v);
    c = await choose(page, '縦画面'); v = c.then; f.st.held = 'landscape'; await f.turn(); await page.waitForTimeout(300); let u = await now(page);
    ok(c.soon.wide && c.soon.on.endsWith('縦画面') && !v.wide && v.full && !u.wide && u.set.orient === 'portrait' && u.on.endsWith('縦画面'), '「縦画面」を押すと、すぐ印が付いて、縦になる（本体を横にしても、縦のまま。全画面で使う設定なので、全画面は続く）', [c.soon, v, u]);
    v = (await choose(page, '端末に合わせる')).then; f.st.held = 'portrait'; await f.turn(); await page.waitForTimeout(300); u = await now(page);
    ok(v.wide && !u.wide && u.full && !u.set.orient, '「端末に合わせる」で、持っている向きになる（全画面はそのまま）', [v, u]);
    // パソコンの形から
    await choose(page, 'パソコンの形'); v = await now(page);
    ok(v.w >= 900 && !v.full && v.set.pcForm && v.on === 'パソコンの形・端末に合わせる', '「パソコンの形」にすると、向きは「端末に合わせる」になる', v);
    v = (await choose(page, '横画面')).then;
    ok(v.wide && v.full && v.w === 780 && !v.set.pcForm && v.set.orient === 'landscape' && v.on === 'スマホの形・横画面' && await page.locator('#toast.show', { hasText: '横画面にしました' }).count() === 1, 'パソコンの形で見ているときも、「横画面」を押したその場で横画面になる（スマホの形に戻し、そう知らせる）', v);
    await choose(page, 'パソコンの形'); v = await now(page);
    ok(!v.wide && v.w >= 900 && v.set.pcForm && !v.set.orient && !f.st.locked, '横画面から「パソコンの形」にすると、向きは端末に任せる', v);
    await choose(page, 'スマホの形'); await choose(page, '横画面'); v = await now(page);
    ok(v.wide && v.full && v.w === 780, 'パソコンの形を試してから、スマホの形に戻したあとでも、その場で横になる', v);
    await page.waitForTimeout(700); await page.reload(); await page.waitForFunction(() => window.Tsuzuri && window.Tsuzuri.App && window.Tsuzuri.App.project); await page.waitForTimeout(400);
    await back(page); v = await now(page); await touch(page); u = await now(page);
    ok(!v.wide && u.wide && u.set.orient === 'landscape', '開き直しても、画面に触れると横になる', [v, u]);
    ok(!f.errs.length, 'エラーが出ない', f.errs.slice(0, 3)); await f.ctx.close();
    // 自分からは全画面にならないとき（ブラウザで開いた・設定の「全画面」が「しない」）。本人の報告（2026-12-23）：「横画面から縦画面に変更すると全画面になってしまう」
    // 「ボタンを押すと、設定のボタンがそのままになってます」。横画面の間だけ全画面にし、縦に戻したら、全画面も終わる
    const nav2 = async (page) => { await page.evaluate(async () => { const S = Tsuzuri.Store, U = Tsuzuri.UI; const q = S.newProject('年表の例'); q.timeline = [['2020年4月', '高校に入る'], ['2023年3月', '卒業する']].map(([when, title]) => ({ id: U.uid('t'), when, title, desc: '' })); q.timelineRows = [{ id: 'a', name: '現代' }, { id: 'b', name: '異世界' }]; await S.saveProject(q); await Tsuzuri.App.openProject(q.id, 'lore'); Tsuzuri.App.navigate('lore', { tab: 'timeline' }); }); await page.waitForSelector('.tl-turn', { state: 'attached' }); await page.waitForTimeout(600); };
    for (const [name, o] of [['ブラウザで開いたとき', { browser: true }], ['「全画面」が「しない」のとき', { settings: { immersive: false } }], ['lock() の返事が来ない端末', { browser: true, silent: true }]]) {
      f = await fake(o); page = f.page; await settings(page); v = await now(page);
      const hint = await page.locator('.shape-settings .field-hint').last().textContent();
      ok(v.on.endsWith('端末に合わせる') && v.say === 'いまは縦画面です（端末の向きに合わせています）。' && hint.includes('「縦画面」に戻すと、全画面も終わります'), `${name}：はじめは「端末に合わせる」。横画面の間だけ全画面になると書いてある`, [v, hint]);
      c = await choose(page, '横画面'); v = c.then;
      ok(c.soon.on.endsWith('横画面') && v.wide && v.full && v.on.endsWith('横画面') && !v.set.orient, `${name}：「横画面」を押すと、すぐ印が付いて、その場で横画面になる（全画面）`, c);
      c = await choose(page, '縦画面'); v = c.then;
      ok(c.soon.wide && c.soon.on.endsWith('縦画面') && !v.wide && !v.full && v.on.endsWith('縦画面') && v.say.startsWith('いまは縦画面です'), `${name}：「縦画面」に戻すと、すぐ印が付いて、縦になり、全画面も終わる`, c);
      await shut(page); await touch(page); v = await now(page); ok(!v.full && !v.wide, `${name}：そのあと触れても、全画面にはならない`, v);
      await settings(page); v = (await choose(page, '横画面')).then; ok(v.wide && v.full && v.on.endsWith('横画面'), `${name}：もう一度「横画面」にできる`, v);
      c = await choose(page, '端末に合わせる'); v = c.then; ok(c.soon.on.endsWith('端末に合わせる') && !v.wide && !v.full && v.on.endsWith('端末に合わせる'), `${name}：「端末に合わせる」でも、元の向きに戻り、全画面も終わる`, c);
      // 続けて押しても、さいごに押したものになる
      for (const t of ['横画面', '縦画面', '横画面', '縦画面']) { await page.locator('.shape-settings .chip', { hasText: t }).tap(); await page.waitForTimeout(120); }
      await page.waitForTimeout(1200); v = await now(page); ok(!v.wide && !v.full && v.on.endsWith('縦画面'), `${name}：続けて押しても、さいごに押した「縦画面」になる`, v);
      for (const t of ['横画面', '縦画面', '横画面']) { await page.locator('.shape-settings .chip', { hasText: t }).tap(); await page.waitForTimeout(120); }
      await page.waitForTimeout(1200); v = await now(page); ok(v.wide && v.full && v.on.endsWith('横画面'), `${name}：続けて押しても、さいごに押した「横画面」になる`, v);
      await shut(page); for (const [r, p] of [['write'], ['lore', { tab: 'timeline' }], ['home']]) await nav(page, r, p);
      v = await now(page); ok(v.wide && v.full, `${name}：ほかの画面へ行っても、横画面のまま`, v);
      await back(page); v = await now(page); await touch(page); u = await now(page);
      ok(!v.wide && !v.full && !u.wide && !u.full, `${name}：戻る操作でやめると、元に戻り、触れても、また全画面にはならない`, [v, u]);
      await settings(page); v = await now(page); ok(v.on.endsWith('端末に合わせる') && !v.set.orient, `${name}：設定の印も、「端末に合わせる」に戻っている`, v); await shut(page);
      // 年表のボタンで変えたとき
      await nav2(page); await page.locator('.tl-turn').tap(); await page.waitForTimeout(900); await settings(page); v = await now(page);
      ok(v.wide && v.full && v.on.endsWith('横画面') && v.say === 'いまは横画面です（年表や地図の「横画面」のボタンで、横にしています）。', `${name}：年表の「横画面」で横にすると、設定の印も「横画面」になる`, v);
      v = (await choose(page, '縦画面')).then; ok(!v.wide && !v.full && v.on.endsWith('縦画面'), `${name}：年表のボタンで横にしたあと、設定の「縦画面」で、縦に戻る（全画面も終わる）`, v); await shut(page);
      await page.locator('.tl-turn').tap(); await page.waitForTimeout(900); u = await now(page); await page.locator('.tlb-back').tap(); await page.waitForTimeout(900); await settings(page); v = await now(page);
      ok(u.wide && u.full && !v.wide && !v.full && v.on.endsWith('端末に合わせる'), `${name}：年表の「縦に戻す」で、縦に戻り、全画面も終わる。設定の印も合っている`, [u, v]);
      // 設定で横画面にしたときも、年表の「縦に戻す」で戻せる
      await choose(page, '横画面'); await shut(page); u = await page.locator('.tlb-back').isVisible(); await page.locator('.tlb-back').tap(); await page.waitForTimeout(900); await settings(page); v = await now(page);
      ok(u && !v.wide && !v.full && v.on.endsWith('端末に合わせる') && !v.set.orient, `${name}：設定で「横画面」にしたときも、年表に「縦に戻す」が出て、戻せる`, [u, v]);
      // 本体を回したとき（端末の自動回転が入っている）
      await choose(page, '縦画面'); f.st.held = 'landscape'; await f.turn(); await page.waitForTimeout(400); v = await now(page);
      ok(v.wide && v.on.endsWith('端末に合わせる') && v.say.startsWith('いまは横画面です'), `${name}：本体を横にして横になったら、印も「端末に合わせる」に変わる`, v);
      c = await choose(page, '縦画面', 2600); ok(c.then.wide && !c.then.full && c.then.on.endsWith('端末に合わせる') && await page.locator('#toast.show', { hasText: '本体を縦に持つと' }).count() === 1, `${name}：本体が横を向いていて縦にできないときは、そう知らせる（全画面にはしない）`, c.then);
      f.st.held = 'portrait'; await f.turn(); await page.waitForTimeout(400); v = await now(page); ok(!v.wide && v.say === 'いまは縦画面です（端末の向きに合わせています）。' && !f.errs.length, `${name}：本体を縦に持つと、縦画面になる`, [v, f.errs]);
      await f.ctx.close();
    }
    // 自分で全画面にしているとき（「今すぐ全画面にする」）は、縦に戻しても、全画面は続ける（本人が選んだものなので）
    f = await fake({ browser: true }); page = f.page; await settings(page); await page.locator('.immersive-settings button', { hasText: '今すぐ全画面にする' }).tap(); await page.waitForTimeout(400);
    v = (await choose(page, '横画面')).then; u = (await choose(page, '縦画面')).then; ok(v.wide && v.full && !u.wide && u.full && u.on.endsWith('縦画面'), '自分で全画面にしていたときは、「横画面」から「縦画面」に戻しても、全画面は続く', [v, u]); await f.ctx.close();
    // 年表の「縦に戻す」は、アプリで（全画面で使う設定で）「横画面」を選んであるときも、縦に戻す
    f = await fake(); page = f.page; await settings(page); await choose(page, '横画面'); await shut(page); await nav2(page); await back(page); await page.locator('.tl-turn').tap(); await page.waitForTimeout(900); u = await now(page);
    await page.locator('.tlb-back').tap(); await page.waitForTimeout(900); await settings(page); v = await now(page);
    ok(u.wide && !v.wide && v.full && v.on.endsWith('端末に合わせる') && !v.set.orient, 'アプリで「横画面」を選んであっても、年表の「縦に戻す」で縦に戻り、設定の印も合っている', [u, v]); await f.ctx.close();
    // アプリで選んである向きは、ブラウザで開いても、消えない（同じ設定を使うため）
    f = await fake({ browser: true, settings: { orient: 'landscape' } }); page = f.page; await touch(page); await settings(page); v = await now(page);
    ok(!v.full && !v.wide && v.on.endsWith('端末に合わせる') && v.set.orient === 'landscape', 'アプリで選んだ向きは、ブラウザでは使わないが、設定からは消えない', v); await f.ctx.close();
    // 返事も来ず、画面も回らない端末：待ち続けずに、できなかったと知らせて、元に戻す
    f = await fake({ browser: true, stuck: true }); page = f.page; await settings(page); c = await choose(page, '横画面', 4600);
    ok(c.soon.say === '横画面に変えています…' && !c.then.wide && !c.then.full && c.then.on.endsWith('端末に合わせる') && await page.locator('#toast.show', { hasText: '自動回転' }).count() === 1 && !f.errs.length, '画面が回らない端末では、待ち続けずに、そう知らせて、全画面もやめ、印も元に戻す', c); await f.ctx.close();
    // 向きを変えられない端末
    f = await fake({ settings: { immersive: false }, lock: false }); page = f.page; await settings(page); v = (await choose(page, '横画面')).then;
    ok(!v.wide && !v.full && !v.set.orient && v.on.endsWith('端末に合わせる') && await page.locator('#toast.show', { hasText: '自動回転' }).count() === 1 && !f.errs.length, 'できない端末では、そう知らせて、設定は元のまま', v); await f.ctx.close();
  }

  // ───── ほかの大きさは、これまでどおり ─────
  if (run('other')) {
    console.log('ほかの大きさは、これまでどおり');
    const v = await open(browser, phone(360, 740)); await sample(v.page);
    const s = await shape(v.page); const bar = await rect(v.page, '#sidebar');
    ok(!s.low && s.navBottom && bar.y > 740 * 0.8, '縦のスマートフォン：画面を切り替える列は、いちばん下', { s, bar });
    await v.ctx.close();
    const k = await open(browser, phone(412, 480)); const ks = await shape(k.page); // キーボードが画面を縮める機器で、縦のまま高さが減ったとき
    ok(!ks.low && ks.navBottom, '縦のまま高さが減っても、横画面と間違えない', ks); await k.ctx.close();
    for (const [name, o] of [['タブレットの横', phone(1280, 800)], ['パソコン', desk(1280, 800)], ['パソコンの低い窓', desk(1200, 480)]]) {
      const x = await open(browser, o); await sample(x.page); const q = await shape(x.page); const c = await rect(x.page, '.chapters'); const mm = await rect(x.page, '.editor-main');
      ok(!q.low && !q.drawers && !!c && mm.x >= c.r - 1, `${name}：話の一覧と本文が横に並ぶ`, { q, c, mm });
      const mset = await layout(x.page); ok(NAV.every((t) => mset.items.some((i) => i.t === t && i.in)), `${name}：左の列がぜんぶ見える`, mset.items);
      if (name === 'パソコン') {
        await x.page.evaluate(() => window.Tsuzuri.App.openSettings()); await x.page.waitForTimeout(250);
        ok(await x.page.locator('.shape-settings').count() === 0, 'パソコンの設定には、画面の形・向きの欄を出さない'); await x.page.keyboard.press('Escape');
      }
      await x.ctx.close();
    }
    // 狭い窓で開いて（話の一覧は隠れている）、広げたとき
    const g = await open(browser, desk(800, 800)); await sample(g.page); await g.page.setViewportSize({ width: 1300, height: 800 }); await g.page.waitForTimeout(300);
    const wide = await rect(g.page, '.editor-main'); ok(wide.w > 1000, '話の一覧を隠したまま窓を広げても、本文が見える', wide); await g.ctx.close();
    // 採点の一覧は、行の頭がそろう
    const sc = await open(browser, desk(1280, 800)); await sample(sc.page);
    await sc.page.evaluate(() => [...document.querySelectorAll('#top-actions button')].find((x) => /採点/.test(x.title + x.textContent + (x.getAttribute('aria-label') || ''))).click()); await sc.page.waitForTimeout(500);
    const xs = await sc.page.evaluate(() => [...document.querySelectorAll('ul.sc-list')].map((u) => [...u.children].map((l) => Math.round(l.getBoundingClientRect().left))).filter((a) => a.length > 1));
    ok(xs.length > 0 && xs.every((a) => a.every((x) => x === a[0])), '採点：「伸ばすとよい所」などの行の頭がそろう', xs); await sc.ctx.close();
  }
  await browser.close();
  console.log(process.exitCode ? '失敗があります' : 'すべて通りました');
})().catch((e) => { console.error('失敗:', e); process.exit(1); });
