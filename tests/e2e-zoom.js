// 「現実の世界」から作った地図の拡大：拡大した所が、くわしい地図（町・川・山・海岸・地名）に替わることを、画面を動かして確かめる。
//   python3 -m http.server 8765 &   （リポジトリ直下で） のあとに  node tests/e2e-zoom.js
//   E2E_ONLY=phone,edit で、その組だけを動かす（phone, look, edit, names, copy, base, jump, world, old, plain, light, glide, side, lines, again, during, fail, file, offline）
// ・指2本・ホイールで拡大すると、少しおいて、くわしい地図に替わる。縮小すると、もとの地図に戻る。部品とデータは、いるときに読む
// ・拡大したまま、選ぶ・動かす・名前を変える・消す・置く・写して貼る・元に戻す、ができて、もとの地図に残る。保存されるのは、もとの地図だけ
// ・本人が変えた所（足した陸・消した物・動かした町）は、拡大しても、もとのデータで上書きされない
// ・もとの地図に描く道具（陸・消す・距離・到達圏など）や、レイヤー・書き出しは、もとの地図に戻って使う
// ・空想の地図は、今までどおり。計算をする所（Worker）が動かないとき・1ファイル版では、画面の中で計算する。オフラインでも使える
// ・拡大したまま横へ動かしても、もとの地図の大きな絵（巨大な地名や木）は出ない：まわりの絵を先に用意し、間に合わない所は、地形だけの絵にする
// ・緯度と経度の線は、はじめは出さない。「地図の設定」の「地図に重ねる線」で出すと、何の線かの説明が出る。枠や題名を残して、線だけを消せる。前からある地図は、変えない
// ・軽さ：細かい地形は、どの地図でも画面の裏で描く。動かすたびに同じ絵を描き直さない。動かし始めに、隠れている「詳細」を作り直さない
const path = require('path');
const { chromium } = require('playwright');
const BASE = process.env.BASE_URL || 'http://127.0.0.1:8765/index.html';
const ONLY = (process.env.E2E_ONLY || '').split(',').filter(Boolean);
const PC = { viewport: { width: 1280, height: 820 } };
const PHONE = { viewport: { width: 390, height: 780 }, isMobile: true, hasTouch: true };
const LAND = { viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true };
let ng = 0;
const ok = (c, m) => { if (!c) ng++; console.log((c ? '  ✓ ' : '  ✗ ') + m); };
const started = (page) => page.waitForFunction(() => window.Tsuzuri && Tsuzuri.App && Tsuzuri.App.openProject && !document.getElementById('boot') && (Tsuzuri.App.project || document.querySelector('.home-feedback')));
const drawn = async (page) => { await page.waitForSelector('.map-stage canvas'); await page.waitForFunction(() => { const q = document.querySelector('.map-progress'); return !q || q.hidden; }); await page.waitForTimeout(250); };
const ready = (page) => page.waitForFunction(() => { const V = Tsuzuri.Views.map; return V.current() && (!V.current().real || (V.zoomed() && V.zoomed().ready)); });

/** o.sw：サービスワーカーを使う。o.block：止めておくファイル。o.keep：はじめての知らせも出す */
async function setup(browser, dev, o) {
  o = o || {};
  const ctx = await browser.newContext(Object.assign({ serviceWorkers: o.sw ? 'allow' : 'block', locale: 'ja-JP', timezoneId: 'Asia/Tokyo', acceptDownloads: true }, dev || PC));
  await ctx.addInitScript(([theme, keep]) => {
    if (!/^(http|file)/.test(location.protocol)) return;
    try {
      ['tourAutoStarted', 'tourOffered', 'renameNoticed', 'tipsOff'].concat(keep ? [] : ['map.zoomSeen']).forEach((k) => localStorage.setItem('tsuzuri.' + k, 'true'));
      localStorage.setItem('tsuzuri.tutorialVer', '4'); localStorage.setItem('tsuzuri.newsSeen', '"2999-01-01"');
      if (theme && !localStorage.getItem('tsuzuri.settings')) localStorage.setItem('tsuzuri.settings', JSON.stringify({ theme }));
    } catch (e) { /* なし */ }
  }, [o.theme, o.keep]);
  await ctx.route((u) => /^https?:$/.test(u.protocol) && !/^(127\.0\.0\.1|localhost)$/.test(u.hostname), (r) => r.abort());
  const gate = { block: o.block || null }; if (!o.sw) await ctx.route(/real(map|zoom|work)\.(js|bin)/, async (r) => { const u = r.request().url(); if (gate.hold && /\.bin/.test(u)) await gate.hold; return gate.block && gate.block.test(u) ? r.abort() : r.continue(); });
  const page = await ctx.newPage(); const errs = []; const got = [];
  page.on('pageerror', (e) => errs.push(e.message)); ctx.on('request', (r) => { const m = /(real(?:map|zoom|work)\.(?:js|bin))/.exec(r.url()); if (m) got.push(m[1]); });
  await page.goto(o.url || BASE); await started(page); const phone = !!(dev || PC).hasTouch;
  let cdp = null; const touch = async (type, pts) => { if (!cdp) cdp = await ctx.newCDPSession(page); await cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y], i) => ({ x, y, id: i + 1 })) }); };
  const state = () => page.evaluate(() => Tsuzuri.Views.map.zoomed() || {});
  /** 経度・緯度 → 画面の場所 */
  const at = (lon, lat) => page.evaluate(([lo, la]) => { const V = Tsuzuri.Views.map; const q = [0, 0]; Tsuzuri.RealZoom.ground(V.current()).to(lo, la, q); return V.toScreen(q[0] * 4, q[1] * 4); }, [lon, lat]);
  const T = {
    ctx, page, errs, got, gate, phone, state, at, touch,
    /** 現実の世界の地図を1枚作って、開く */
    async make(id, opts) {
      await page.evaluate(async ([it, op]) => {
        await Tsuzuri.MapReal.load(); const r = await Tsuzuri.RealMap.makeSoftly(it, Object.assign({ seed: 5 }, op), { wait: () => new Promise((k) => setTimeout(k, 0)), say: () => {}, stop: () => false });
        const p = Tsuzuri.Store.newProject('拡大の確かめ'); p.maps = [r.map || r]; Tsuzuri.Store.normalize(p); await Tsuzuri.Store.saveProject(p); await Tsuzuri.App.openProject(p.id, 'map');
      }, [id, opts || {}]);
      await drawn(page); await ready(page); await page.waitForTimeout(400);
    },
    /** 新しい紙（くわしい地図）が出るまで待つ。出ないと決まったら、そのまま */
    async settle(no0) { let s; for (let i = 0, quiet = 0; i < 900 && quiet <= 40; i++) { s = await state(); if (!s.waiting && s.sheet && s.sheet.no !== no0) break; quiet = s.waiting ? 0 : quiet + 1; await page.waitForTimeout(45); } await page.waitForTimeout(300); return state(); },
    /** もとの地図に戻るまで待つ */
    async plain() { for (let i = 0; i < 120; i++) { if (!(await state()).sheet) break; await page.waitForTimeout(50); } await page.waitForTimeout(150); return state(); },
    async drag(x0, y0, x1, y1) { await touch('touchStart', [[x0, y0]]); for (let i = 1; i <= 10; i++) { await touch('touchMove', [[x0 + (x1 - x0) * i / 10, y0 + (y1 - y0) * i / 10]]); await page.waitForTimeout(15); } await touch('touchEnd', []); await page.waitForTimeout(250); },
    /** 指2本で、(x, y) を中心に f 倍 */
    async pinch(x, y, f) { const d0 = f > 1 ? 30 : 30 / f; await touch('touchStart', [[x - d0, y]]); await touch('touchStart', [[x - d0, y], [x + d0, y]]); for (let i = 1; i <= 10; i++) { const d = d0 * (1 + (f - 1) * i / 10); await touch('touchMove', [[x - d, y], [x + d, y]]); await page.waitForTimeout(22); } await touch('touchEnd', [[x + d0 * f, y]]); await touch('touchEnd', []); await page.waitForTimeout(60); },
    /** 経度・緯度の所を、f 倍に（パソコンはホイール、スマートフォンは指2本） */
    async zoom(lon, lat, f) {
      const s0 = await state(); const no = s0.sheet && s0.sheet.no;
      if (!phone) { const [x, y] = await at(lon, lat); await page.mouse.move(x, y); const n = Math.ceil(Math.abs(Math.log(f)) / 0.4); for (let i = 0; i < n; i++) { await page.mouse.wheel(0, -Math.log(f) / n / 0.0015); await page.waitForTimeout(20); } return T.settle(no); }
      const r = await page.evaluate(() => { const b = document.querySelector('.map-stage canvas').getBoundingClientRect(); return [b.left, b.top, b.right, b.bottom]; }); const cx = (r[0] + r[2]) / 2; const cy = (r[1] + r[3]) / 2;
      for (let left = f; Math.abs(Math.log(left)) > 0.01;) {
        for (let i = 0; i < 6; i++) { const [x, y] = await at(lon, lat); if (Math.hypot(x - cx, y - cy) < 24) break; await T.drag(cx, cy, cx + Math.max(r[0] + 30 - cx, Math.min(r[2] - 30 - cx, cx - x)), cy + Math.max(r[1] + 30 - cy, Math.min(r[3] - 60 - cy, cy - y))); }
        const k = Math.max(0.25, Math.min(4, left)); await T.pinch(cx, cy, k); left /= k;
      }
      return T.settle(no);
    },
    /** いま見せている地図の物を、名前でさがす → 画面の場所 */
    find: (name) => page.evaluate((n) => { const V = Tsuzuri.Views.map; const s = V.shown().stamps.find((q) => q.name === n); const r = s && V.stampRect(s.id); return r ? { id: s.id, x: r.cx, y: r.cy } : null; }, name),
    /** もとの地図の物を、名前でさがす */
    base: (name) => page.evaluate((n) => { const q = Tsuzuri.Views.map.current().stamps.find((s) => s.name === n); return q ? { id: q.id, x: q.x, y: q.y } : null; }, name),
    count: () => page.evaluate(() => { const m = Tsuzuri.Views.map.current(); return [m.stamps.length, m.lines.length, m.areas.length, m.labels.length]; }),
    sel: () => page.evaluate(() => { const V = Tsuzuri.Views.map; const m = V.shown(); return V.selection().map((q) => q.k + ':' + ((m[{ stamp: 'stamps', label: 'labels', path: 'lines', area: 'areas' }[q.k]].find((o) => o.id === q.id) || {}).name || (m.labels.find((o) => o.id === q.id) || {}).text || '')); }),
    async click(x, y) { if (phone) { await touch('touchStart', [[x, y]]); await page.waitForTimeout(40); await touch('touchEnd', []); } else await page.mouse.click(x, y); await page.waitForTimeout(300); },
    async press(sel) { const l = typeof sel === 'string' ? page.locator(sel).first() : sel.first(); await l.scrollIntoViewIfNeeded(); if (phone) await l.tap(); else await l.click(); await page.waitForTimeout(120); },
    field: (t) => page.locator('.map-inspector .field:visible', { has: page.locator('.field-label', { hasText: t }) }).locator('input, select, textarea').first(),
    async undo() { await T.press('.map-topbar button[title^="元に戻す"]'); await page.waitForTimeout(450); },
    async end() { ok(!errs.length, 'エラーなし ' + errs.join(' / ')); await ctx.close(); },
  };
  return T;
}

/** 絵が落ち着くまで待って、地図の画面の色を、粗く拾う */
const look = async (page) => { let was = ''; let now = null; for (let i = 0; i < 40; i++) { await page.waitForTimeout(350); now = await page.evaluate(() => { const c = document.querySelector('.map-stage canvas'); const o = document.createElement('canvas'); o.width = c.width; o.height = c.height; const g = o.getContext('2d'); g.drawImage(c, 0, 0); const d = g.getImageData(0, 0, o.width, o.height).data; const out = []; for (let y = 20; y < o.height - 260; y += 9) for (let x = 5; x < o.width; x += 9) { const k = (y * o.width + x) * 4; out.push(d[k], d[k + 1], d[k + 2]); } return out; }); const k = now.join(); if (i > 3 && k === was) break; was = k; } return now; };

const G = {
  async phone(browser) {
    console.log('■ 指2本で拡大する（スマートフォン）');
    const t = await setup(browser, PHONE, { keep: true }); const { page, got } = t; await t.make('c:JPN'); let s = await t.state(); ok(!s.sheet && !s.waiting, 'はじめは、もとの地図の全体'); const bins = got.filter((q) => q === 'realmap.bin').length;
    const seen = page.evaluate(() => new Promise((done) => { const el = document.querySelector('.zoom-say'); const o = new MutationObserver(() => { if (el.textContent) { o.disconnect(); done(el.textContent); } }); o.observe(el, { childList: true, characterData: true, subtree: true }); setTimeout(() => done(''), 15000); }));
    s = await t.zoom(138.6, 36.4, 9); ok(!!s.sheet, `拡大すると、くわしい地図に替わる（${s.sheet && s.sheet.k}段目）`); ok(await seen === 'くわしい地図を作っています…', '作っている間は、そう知らせる'); ok(got.includes('realwork.js'), '計算は、画面の裏で');
    ok(/くわしい地図に替わりました/.test(await page.locator('#toast').textContent()), 'はじめての時だけ、何が起きたかを知らせる'); ok(/^\d+ (km|m)$/.test(await page.locator('.zoom-len').textContent()) && await page.locator('.map-zoombar').isVisible(), '今の大きさの目盛り：' + await page.locator('.zoom-len').textContent());
    const n = await page.evaluate(() => { const V = Tsuzuri.Views.map; const base = new Set(V.current().stamps.filter((q) => q.name).map((q) => q.name)); const all = V.shown().stamps.filter((q) => q.name).map((q) => q.name); return { add: all.filter((q) => !base.has(q)), rivers: V.shown().lines.filter((l) => l.kind === 'river' || l.kind === 'stream').length }; });
    ok(n.add.includes('前橋') && n.add.length >= 10 && n.rivers >= 5, `もとの地図にない町が出る（${n.add.length}：${n.add.slice(0, 6).join('・')}…）`);
    const a = await t.find('前橋'); await t.click(a.x, a.y); ok((await t.sel()).join() === 'stamp:前橋', '町を、指で押して選べる'); ok((await t.state()).sheet.no === s.sheet.no, '選んでも、くわしい地図のまま'); ok(await page.locator('.map-inspector').isVisible() && await t.field(/^名前/).inputValue() === '前橋', '下の「詳細」に、その町が出る'); if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT + '-phone.png' }); await t.press('.map-inspector button[title="パネルを閉じる"]'); s = await t.settle(s.sheet.no);
    // なぞって動かすと、足りない所の紙が出る
    const no1 = (await t.state()).sheet.no; for (let i = 0; i < 4; i++) await t.drag(300, 420, 110, 420); s = await t.settle(no1); ok(s.sheet && s.sheet.no !== no1, 'なぞって動かした先も、くわしい地図になる');
    for (let i = 0; i < 3 && (await t.state()).sheet; i++) { await t.pinch(195, 400, 0.3); await t.plain(); } s = await t.state(); ok(!s.sheet && await page.locator('.map-zoombar').isHidden(), '縮小すると、もとの地図に戻る（目盛りも消える）');
    await page.evaluate(() => Tsuzuri.UI.hideToast && Tsuzuri.UI.hideToast()); s = await t.zoom(138.6, 36.4, 5); ok(!!s.sheet && !(await page.locator('#toast.show').count()), '2回目からは、知らせを出さない'); void bins; await t.end();
  },

  async look(browser) {
    console.log('■ 横画面・色のテーマ・マス目');
    let t = await setup(browser, LAND); await t.make('c:JPN'); let s = await t.zoom(138.2, 36.2, 10); ok(!!s.sheet, '横に持っても、くわしい地図'); const n = await t.page.evaluate(() => Tsuzuri.Views.map.shown().stamps.filter((q) => q.gen === 'town').length); ok(n >= 20, `横画面でも、町が出る（${n}）`);
    const r = await t.page.evaluate(() => { const b = document.querySelector('.map-zoombar').getBoundingClientRect(); const c = document.querySelector('.map-stage').getBoundingClientRect(); return b.left >= c.left && b.top >= c.top && b.right <= c.right; }); ok(r, '目盛りは、地図の中におさまる'); await t.end();
    for (const theme of ['dark', 'sepia']) { t = await setup(browser, PC, { theme }); await t.make('c:JPN'); await t.zoom(139.7, 35.9, 6); const c = await t.page.evaluate(() => { const lum = (v) => { const full = /^color\(/.test(v) ? 1 : 255; const q = v.replace(/^color\(\S+/, '').match(/[\d.]+/g).slice(0, 3).map((x) => { const k = x / full; return k <= 0.03928 ? k / 12.92 : ((k + 0.055) / 1.055) ** 2.4; }); return 0.2126 * q[0] + 0.7152 * q[1] + 0.0722 * q[2]; }; const e = document.querySelector('.zoom-rule'); const a = lum(getComputedStyle(e).color); const b = lum(getComputedStyle(e).backgroundColor); return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05); }); ok(c > 4.5, `目盛りが読める（${theme}：明るさの比 ${c.toFixed(1)}）`); await t.end(); }
    t = await setup(browser, PC); await t.make('c:JPN'); await t.page.evaluate(async () => { const m = Tsuzuri.Views.map.current(); Object.assign(m.style, { grid: 'square', gridSize: 24, gridLabels: true }); await Tsuzuri.App.navigate('map', { id: m.id }); }); await drawn(t.page); await ready(t.page); s = await t.zoom(139.7, 35.9, 6); ok(!!s.sheet, 'マス目を付けた地図でも、くわしい地図になる'); await t.end();
  },

  async edit(browser) {
    console.log('■ 拡大したまま直す');
    const t = await setup(browser, PC); const { page } = t; await t.make('c:JPN'); let s = await t.zoom(139.7, 35.9, 6); const no = s.sheet.no; let q = await t.find('前橋'); ok(q && !(await t.base('前橋')), '前橋は、拡大したときだけ出る町'); const n0 = await t.count();
    await t.click(q.x, q.y); ok((await t.sel()).join() === 'stamp:前橋', '押すと選べる'); const name = t.field(/^名前/); await name.fill('霧の前橋'); await name.press('Enter'); await page.waitForTimeout(300); s = await t.state(); ok(await t.find('霧の前橋') && s.sheet.no === no, '名前を変えられる（地図は作り直さない）');
    ok((await t.count()).join() === n0.join(), 'もとの地図の町は、増えない（拡大したときだけの町のまま）'); await page.keyboard.press('Escape'); await t.zoom(139.7, 35.9, 1 / 6); await t.plain(); s = await t.zoom(139.7, 35.9, 6); ok(await t.find('霧の前橋') && !(await t.find('前橋')), '縮小して、また拡大しても、変えた名前');
    q = await t.find('さいたま'); await t.click(q.x, q.y); await page.keyboard.press('Delete'); await page.waitForTimeout(350); ok(!(await t.find('さいたま')), '消せる'); await t.undo(); ok(await t.find('さいたま'), '元に戻せる'); await t.press('.map-topbar button[title^="やり直す"]'); await page.waitForTimeout(400); ok(!(await t.find('さいたま')), 'やり直せる');
    q = await t.find('水戸'); const m0 = await t.base('水戸'); await page.mouse.move(q.x, q.y); await page.mouse.down(); await page.mouse.move(q.x + 34, q.y + 22, { steps: 5 }); await page.mouse.up(); await page.waitForTimeout(350); const m1 = await t.base('水戸'); ok(m1 && m1.id === m0.id && m1.x - m0.x > 3 && m1.y - m0.y > 2, `もとの地図にもある町を動かすと、もとの地図でも動く（${(m1.x - m0.x).toFixed(1)}, ${(m1.y - m0.y).toFixed(1)}）`);
    await page.keyboard.press('Escape'); await t.press('.map-tool[data-tool="stamp"]'); await page.waitForTimeout(300); ok(!!(await t.state()).sheet, '「素材」の道具でも、くわしい地図のまま'); const c0 = await t.count(); await page.mouse.click(520, 660); await page.waitForTimeout(400); ok((await t.count())[0] === c0[0] + 1, '置いた物が、もとの地図に入る');
    await t.press('.map-tool[data-tool="erase"]'); s = await t.plain(); ok(!s.sheet && /もとの地図に描きます/.test(await page.locator('.map-hint').textContent()), '「消す」では、もとの地図に戻り、そう書いてある'); await t.press('.map-tool[data-tool="select"]'); s = await t.settle(); ok(!!s.sheet && await t.find('霧の前橋') && !(await t.find('さいたま')), '「選択」にすると、くわしい地図に戻る（直したことも、そのまま）');
    // 出し方
    q = await t.find('水戸'); await t.click(q.x, q.y); const how = t.field(/^出し方/); ok(await how.count() === 1 && await how.inputValue() === '0', '「出し方」：もとの地図にある町は「いつも出す」'); await how.selectOption('1'); await page.waitForTimeout(400); ok(!(await t.base('水戸')) && await t.find('水戸'), '「拡大したときだけ出す」にすると、もとの地図には出ない'); await t.field(/^出し方/).selectOption('0'); await page.waitForTimeout(400); ok(!!(await t.base('水戸')), '「いつも出す」に戻せる'); await t.end();
  },

  async names(browser) {
    console.log('■ 国・地名の文字・塗り方・地図の設定（フランス）');
    const t = await setup(browser, PC); const { page } = t; await t.make('c:FRA'); let s = await t.zoom(2.35, 47.6, 5); ok(!!s.sheet, 'フランスの真ん中を拡大'); let [x, y] = await t.at(1.2, 46.9);
    const spot = await page.evaluate(([a, b]) => { const V = Tsuzuri.Views.map; const c = document.querySelector('.map-stage canvas').getBoundingClientRect(); for (let r = 0; r < 160; r += 9) for (let d = 0; d < 12; d++) { const p = [a + Math.cos(d) * r, b + Math.sin(d) * r]; if (p[0] < c.left + 40 || p[1] < c.top + 40 || p[0] > c.right - 40 || p[1] > c.bottom - 60) continue; const z = V.zoomed().sheet; const o = V.toScreen(0, 0); const w = (V.toScreen(100, 0)[0] - o[0]) / 100 / 2 ** z.k; const h = V.hitAt((p[0] - o[0]) / w - z.X0 * 4, (p[1] - o[1]) / w - z.Y0 * 4); if (!h || h.k === 'area') return p; } return [a, b]; }, [x, y]);
    await t.click(spot[0], spot[1]); const lit = await page.evaluate(() => Tsuzuri.Views.map.nation()); ok(!!lit.lit && !!(await t.state()).sheet && /フランス/.test(await page.locator('.map-inspector').textContent()), '国を押すと、その範囲が光り、「詳細」に出る（くわしい地図のまま）'); await page.keyboard.press('Escape'); await page.waitForTimeout(200);
    // 地名の文字
    const lb = await page.evaluate(() => { const V = Tsuzuri.Views.map; const z = V.zoomed().sheet; const c = document.querySelector('.map-stage canvas').getBoundingClientRect(); const o = V.toScreen(0, 0); const w = (V.toScreen(100, 0)[0] - o[0]) / 100 / 2 ** z.k; return V.shown().labels.filter((l) => l.style !== 'region' && l.style !== 'sea').map((l) => ({ id: l.id, text: l.text, x: o[0] + (l.x + z.X0 * 4) * w, y: o[1] + (l.y + z.Y0 * 4) * w })).find((q) => q.x > c.left + 60 && q.x < c.right - 60 && q.y > c.top + 60 && q.y < c.bottom - 80 && (V.hitAt((q.x - o[0]) / w - z.X0 * 4, (q.y - o[1]) / w - z.Y0 * 4) || {}).id === q.id); });
    ok(!!lb, '地名の文字：' + (lb && lb.text)); await t.click(lb.x, lb.y); ok((await t.sel()).join() === 'label:' + lb.text, '文字を選べる'); const f = t.field(/^文字$/); await f.fill('わたしの平野'); await f.press('Tab'); await page.waitForTimeout(350); const has = (w) => page.evaluate((q) => Tsuzuri.Views.map.shown().labels.filter((l) => l.text === q).length, w); ok(await has('わたしの平野') > 0 && !(await has(lb.text)), '文字を変えられる'); await t.undo(); ok(await has(lb.text) > 0 && !(await has('わたしの平野')), '元に戻せる');
    // 境の線：もとの地図にもある線は、拡大した所で消すと、もとの地図からも消える
    await page.keyboard.press('Escape'); await t.press(page.locator('.map-topbar button', { hasText: '全体' })); await t.plain(); s = await t.zoom(7.2, 48.9, 7); await page.waitForTimeout(300); const borders = () => page.evaluate(() => { const V = Tsuzuri.Views.map; const n = (m) => m.lines.filter((l) => l.kind === 'border').length; return [n(V.current()), n(V.shown())]; });
    const edge = await page.evaluate(() => { const V = Tsuzuri.Views.map; const z = V.zoomed().sheet; const c = document.querySelector('.map-stage canvas').getBoundingClientRect(); const o = V.toScreen(0, 0); const w = (V.toScreen(100, 0)[0] - o[0]) / 100 / 2 ** z.k; for (const l of V.shown().lines) if (l.kind === 'border') for (const [x, y] of l.points) { const p = [o[0] + (x + z.X0 * 4) * w, o[1] + (y + z.Y0 * 4) * w]; if (p[0] < c.left + 80 || p[0] > c.right - 80 || p[1] < c.top + 80 || p[1] > c.bottom - 90) continue; const h = V.hitAt(x, y); if (h && h.k === 'path' && h.id === l.id) return p; } return null; });
    ok(!!s.sheet && !!edge, '国境の線を、拡大した所で押せる'); const b0 = await borders(); await t.click(edge[0], edge[1]); ok(/国境・境界/.test(await page.locator('.map-inspector').textContent()), '線を選べる'); await page.keyboard.press('Delete'); await page.waitForTimeout(400); const b1 = await borders(); ok(b1[0] === b0[0] - 1 && b1[1] < b0[1], `消すと、もとの地図からも消える（${b0[0]}→${b1[0]}）`); await t.undo(); await page.waitForTimeout(300); await t.settle(); const b2 = await borders(); ok(b2.join() === b0.join(), '元に戻せる');
    // 時代：この年に無い町は、くわしい地図にも出ない
    const town = await page.evaluate(() => { const V = Tsuzuri.Views.map; const q = V.current().stamps.find((e) => e.gen === 'town' && e.name && V.shown().stamps.some((z) => { const h = z.name === e.name && V.hitAt(z.x, z.y); return h && h.id === z.id; })); q.until = '王国暦300年'; Tsuzuri.App.touch(); return q.name; });
    const there = () => page.evaluate((name) => { const V = Tsuzuri.Views.map; const q = V.shown().stamps.find((e) => e.name === name); const h = q && V.hitAt(q.x, q.y); return !!h && h.id === q.id; }, town);
    let nn = (await t.state()).sheet.no; await t.press('.insp-tabs .tab[data-tab="map"]'); const era = page.locator('.map-inspector .field', { hasText: '時代（この年の姿で表示）' }).locator('input.input').first(); const age = async (v) => { nn = (await t.settle()).sheet.no; await era.fill(v); await era.press('Enter'); await t.settle(nn); await page.waitForTimeout(250); return there(); };
    ok(await age('王国暦250年') && !(await age('王国暦312年')) && await age(''), `時代を変えると、くわしい地図の町も、その年の姿になる（${town}）`); await t.press('.insp-tabs .tab[data-tab="nation"]'); await page.waitForTimeout(250);
    // 塗り方・色あい（もとの地図の設定）
    await page.keyboard.press('Escape'); await page.waitForTimeout(200); let no = (await t.settle()).sheet.no; await t.press(page.locator('.map-inspector button', { hasText: '中まで塗る' })); s = await t.settle(no); ok(s.sheet && s.sheet.no !== no && await page.evaluate(() => Tsuzuri.Views.map.current().style.areaStyle) === 'fill', '塗り方を変えると、くわしい地図も作り直す');
    await t.press('.insp-tabs .tab[data-tab="map"]'); await page.waitForTimeout(250); no = s.sheet.no; const pal = page.locator('.map-inspector select:visible').first(); const v0 = await pal.inputValue(); await pal.selectOption(await pal.evaluate((e) => [...e.options].map((o) => o.value).find((v) => v !== e.value))); s = await t.settle(no); ok(s.sheet && s.sheet.no !== no && await page.evaluate(() => Tsuzuri.Views.map.shown().style.palette) !== v0, '色あいを変えても、くわしい地図に出る');
    // レイヤー・全体・書き出し
    await t.press(page.locator('.map-topbar button', { hasText: 'レイヤー' })); s = await t.plain(); ok(!s.sheet && await page.locator('.popover').count() === 1, 'レイヤーは、もとの地図で'); await page.keyboard.press('Escape'); await page.mouse.click(620, 16); s = await t.settle(); ok(!!s.sheet, '閉じると、くわしい地図へ');
    await t.press('.map-topbar button[title^="地図を、画像"]'); const px = await page.locator('.modal').textContent(); ok(/1倍/.test(px) && !(await t.state()).sheet, '画像で保存するのは、もとの地図の全体'); await page.keyboard.press('Escape'); await t.settle(); await t.press(page.locator('.map-topbar button', { hasText: '全体' })); s = await t.plain(); ok(!s.sheet, '「全体」で、もとの地図の全体に戻る'); void y; await t.end();
  },

  async copy(browser) {
    console.log('■ 川・写して貼る・ほかの画面へ行く・保存する');
    const t = await setup(browser, PC); const { page } = t; await t.make('c:JPN'); let s = await t.zoom(139.7, 35.9, 6);
    const river = await page.evaluate(() => { const V = Tsuzuri.Views.map; const z = V.zoomed().sheet; const c = document.querySelector('.map-stage canvas').getBoundingClientRect(); const o = V.toScreen(0, 0); const w = (V.toScreen(100, 0)[0] - o[0]) / 100 / 2 ** z.k; for (const l of V.shown().lines) if (l.name && (l.kind === 'river' || l.kind === 'stream')) for (const [x, y] of l.points) { const p = [o[0] + (x + z.X0 * 4) * w, o[1] + (y + z.Y0 * 4) * w]; if (p[0] > c.left + 80 && p[0] < c.right - 80 && p[1] > c.top + 80 && p[1] < c.bottom - 90 && (V.hitAt(x, y) || {}).id === l.id) return { id: l.id, name: l.name, x: p[0], y: p[1] }; } return null; });
    ok(!!river, '川：' + (river && river.name)); await t.click(river.x, river.y); ok((await t.sel()).join() === 'path:' + river.name, '川を選べる'); ok(/もとのデータから描いた線です/.test(await page.locator('.map-inspector').textContent()), 'データの川は、形をその場では直せないと書いてある'); const f = t.field(/^名前/); await f.fill('ひみつの川'); await f.press('Enter'); await page.waitForTimeout(400); const named = () => page.evaluate(() => Tsuzuri.Views.map.shown().lines.filter((l) => l.name === 'ひみつの川').length); ok(await named() > 0, '川の名前を変えられる'); await page.keyboard.press('Escape');
    const mito = () => page.evaluate(() => Tsuzuri.Views.map.current().stamps.filter((q) => q.name === '水戸').map((q) => [q.x, q.y])); const far = (l) => Math.hypot(l[l.length - 1][0] - l[0][0], l[l.length - 1][1] - l[0][1]); let q = await t.find('水戸'); await t.click(q.x, q.y); await page.keyboard.press('Control+c'); await page.keyboard.press('Control+v'); await page.waitForTimeout(350); let l = await mito(); ok(l.length === 2 && far(l) < 20, `拡大したまま写して貼れる（もとの町から ${far(l).toFixed(1)}）`);
    await t.press(page.locator('.map-topbar button', { hasText: '全体' })); await t.plain(); await page.keyboard.press('Control+v'); await page.waitForTimeout(350); l = await mito(); ok(l.length === 3 && far(l) < 40, `もとの地図に戻って貼っても、近い所（${far(l).toFixed(1)}）`); await page.keyboard.press('Control+c'); s = await t.zoom(140.4, 36.4, 7); await page.keyboard.press('Control+v'); await page.waitForTimeout(350); l = await mito(); ok(!!s.sheet && l.length === 4 && far(l) < 60, `もとの地図で写して、くわしい地図に貼れる（${far(l).toFixed(1)}）`);
    // ほかの画面へ
    await page.evaluate(() => Tsuzuri.App.navigate('lore', {})); await page.waitForTimeout(500); await page.evaluate(() => Tsuzuri.App.saveNow()); const saved = await page.evaluate(async () => { const g = await Tsuzuri.Store.get('project:' + Tsuzuri.App.project.id); const m = g.maps[0]; return { n: g.maps.length, gw: m.gw, keys: Object.keys(m), z: m.stamps.filter((x) => /^zn/.test(x.id)).length, mito: m.stamps.filter((x) => x.name === '水戸').length }; });
    ok(saved.n === 1 && saved.gw === 296 && !saved.keys.some((k) => ['sheet', 'H', 'B', 'region'].includes(k)) && !saved.z && saved.mito === 4, '保存されるのは、もとの地図だけ（直したことは入っている）'); await page.evaluate(() => Tsuzuri.App.navigate('map', {})); await drawn(page); await ready(page); await page.waitForTimeout(300); ok(!(await t.state()).sheet, '戻ると、もとの地図から'); await t.zoom(139.7, 35.9, 6); ok(await named() > 0, 'また拡大すると、変えた川の名前');
    await page.reload(); await started(page); await drawn(page); await ready(page); await page.waitForTimeout(300); s = await t.zoom(139.7, 35.9, 6); ok(!!s.sheet && await named() > 0, 'アプリを開き直しても、残っている'); await t.end();
  },

  async base(browser) {
    console.log('■ 本人が変えた所は、そのまま（足した陸・木を消した所・元に戻す・到達圏・置き直す）');
    const t = await setup(browser, PC); const { page } = t; await t.make('c:JPN'); await t.press('.map-tool[data-tool="land"]'); let [x, y] = await t.at(136.2, 38.6); await page.mouse.move(x, y); await page.mouse.down(); for (let i = 0; i < 12; i++) { await page.mouse.move(x + i * 3, y + Math.sin(i) * 6); await page.waitForTimeout(16); } await page.mouse.up(); await page.waitForTimeout(700); await t.press('.map-tool[data-tool="select"]');
    const land = () => page.evaluate(([lo, la]) => { const V = Tsuzuri.Views.map; const q = [0, 0]; Tsuzuri.RealZoom.ground(V.current()).to(lo, la, q); const p = V.toScreen(q[0] * 4, q[1] * 4); const c = document.querySelector('.map-stage canvas'); const r = c.getBoundingClientRect(); const k = c.width / r.width; const d = c.getContext('2d').getImageData(Math.round((p[0] - r.left) * k) - 6, Math.round((p[1] - r.top) * k) - 6, 13, 13).data; let a = 0; let b = 0; for (let i = 0; i < d.length; i += 4) { a += d[i]; b += d[i + 2]; } return a > b; }, [136.5, 38.6]);
    ok(await land(), '日本海に、陸を足した'); let s = await t.zoom(136.4, 38.6, 9); ok(!!s.sheet && await land(), '拡大しても、足した陸がある'); const wood = await page.evaluate(() => Tsuzuri.Views.map.shown().stamps.length); ok(wood > 0, `足した陸にも、草木が生える（${wood}）`);
    // 拡大して消して、縮小してから元に戻す
    await t.zoom(136.4, 38.6, 1 / 9); await t.plain(); await t.zoom(140, 36.2, 9); let q = await t.find('水戸'); await t.click(q.x, q.y); await page.keyboard.press('Delete'); await page.waitForTimeout(350); ok(!(await t.base('水戸')), '拡大して町を消すと、もとの地図からも消える'); await t.zoom(140, 36.2, 1 / 9); await t.plain(); await t.undo(); ok(!!(await t.base('水戸')) && !(await t.state()).sheet, '縮小してから、元に戻せる');
    // 到達圏
    q = await t.find('東京'); await t.click(q.x, q.y); await t.press(page.locator('.map-inspector button', { hasText: '到達圏を表示' })); await page.waitForTimeout(900); s = await t.zoom(139.7, 35.7, 8); ok(!s.sheet, '到達圏を見せている間は、もとの地図のまま'); await t.press(page.locator('.map-inspector button', { hasText: '到達圏を消す' })); s = await t.settle(); ok(!!s.sheet, '消すと、くわしい地図になる'); await page.keyboard.press('Escape');
    // 置き直す
    await t.press('.map-topbar .map-set'); await t.press('.insp-tabs .tab[data-tab="map"]'); await t.press(page.locator('.map-inspector button', { hasText: '山・森を置き直す' })); await page.locator('.modal input[type="checkbox"]').nth(1).check(); await t.press(page.locator('.modal-footer button', { hasText: '置き直す' })); await page.waitForTimeout(500); s = await t.settle(); const w = await page.evaluate(() => { const V = Tsuzuri.Views.map; const K = Tsuzuri.RealMap.KIT; const m = V.current(); return { wild: m.stamps.filter((o) => K.isWild(o)).length, all: m.stamps.length, zn: V.shown().stamps.filter((o) => /^zn/.test(o.id)).length, n: V.shown().stamps.length }; });
    ok(w.wild > w.all * 0.9 && !!s.sheet && w.zn > w.n * 0.5, `山と森を置き直しても、拡大した所はこまかく植え直す（${w.wild}/${w.all}、${w.zn}/${w.n}）`);
    // 森を消す
    await t.press(page.locator('.map-topbar button', { hasText: '全体' })); await t.plain(); await page.evaluate(() => { const V = Tsuzuri.Views.map; const m = V.current(); const q0 = [0, 0]; Tsuzuri.RealZoom.ground(m).to(142.7, 43.4, q0); m.stamps = m.stamps.filter((o) => !(Math.hypot(o.x / 4 - q0[0], o.y / 4 - q0[1]) < 16 && !o.name)); return Tsuzuri.App.navigate('map', { id: m.id }); }); await drawn(page); await ready(page); await page.waitForTimeout(300); s = await t.zoom(142.7, 43.4, 9); const trees = await page.evaluate(() => { const V = Tsuzuri.Views.map; const z = V.zoomed().sheet; const q0 = [0, 0]; Tsuzuri.RealZoom.ground(V.current()).to(142.7, 43.4, q0); return V.shown().stamps.filter((o) => /^zn/.test(o.id) && Math.hypot((o.x / 4 + z.X0) / 2 ** z.k - q0[0], (o.y / 4 + z.Y0) / 2 ** z.k - q0[1]) < 9).length; }); ok(!!s.sheet && trees < 6, `木を消した所は、拡大しても、木が生えない（${trees}）`); await t.end();
  },

  async jump(browser) {
    console.log('■ 設定資料との行き来・別の地図・地図の削除');
    const t = await setup(browser, PC); const { page } = t; await t.make('c:JPN'); const ids = await page.evaluate(async () => { const p = Tsuzuri.App.project; const a = Tsuzuri.Lore.newEntry('place', '高岡の寺'); const b = Tsuzuri.Lore.newEntry('creature', '竜'); p.entries.push(a, b); await Tsuzuri.Store.saveProject(p); return [a.id, b.id]; }); let s = await t.zoom(137, 36.7, 9); let q = await t.find('高岡'); await t.click(q.x, q.y); await t.field(/^設定資料とつなぐ/).selectOption({ label: '高岡の寺' }); await page.waitForTimeout(500);
    ok(await page.evaluate((id) => Tsuzuri.Views.map.current().stamps.some((o) => o.name === '高岡' && o.entryId === id), ids[0]), '拡大した所の町を、設定資料とつなげる（いつも出る町になる）'); const open = async (tab, id) => { await page.evaluate(([k, i]) => Tsuzuri.App.navigate('lore', { tab: k, id: i }), [tab, id]); await page.waitForSelector('.entry-head'); await page.waitForTimeout(200); };
    await open('place', ids[0]); await t.press(page.locator('button', { hasText: '日本で表示' })); await drawn(page); await t.settle(); ok((await t.sel()).join() === 'stamp:高岡', '設定資料の「日本で表示」で、その町を選んで開く');
    await page.evaluate((id) => { const m = Tsuzuri.Views.map.current(); const o = m.stamps.find((v) => v.name === '仙台'); const d = m.real.deep || (m.real.deep = {}); (d.stamps || (d.stamps = [])).push({ id: 'stcr1', a: 'creature:' + id, name: '竜のねぐら', x: o.x - 20, y: o.y + 12, s: 1.4, r: 0, f: false, v: 0, lv: 2 }); }, ids[1]); await open('creature', ids[1]); await t.press(page.locator('button', { hasText: '日本で表示' })); await drawn(page); s = await t.settle(); ok(s.sheet && s.sheet.k >= 2 && (await t.sel()).join() === 'stamp:竜のねぐら', '拡大したときだけ出る生物も、出てくる倍率まで寄って選ぶ');
    const deep = () => page.evaluate(() => Tsuzuri.App.project.maps[0].real.deep.stamps.filter((o) => /^creature/.test(o.a)).length); await open('creature', ids[1]); await t.press(page.locator('.entry-head button').last()); await t.press(page.locator('.popmenu-item', { hasText: '削除（ごみ箱へ）' })); await page.waitForTimeout(300); const d1 = await deep(); await t.press('#toast .toast-action'); await page.waitForTimeout(300); ok(d1 === 0 && await deep() === 1, '生物を消すと、拡大したときだけ出る絵も消え、元に戻すと戻る');
    await page.evaluate(async () => { const p = Tsuzuri.App.project; p.maps.push(Tsuzuri.MapEngine.newMap('空想の国', { size: 's', preset: 'island', seed: 7 })); await Tsuzuri.Store.saveProject(p); await Tsuzuri.App.navigate('map', { id: p.maps[0].id }); }); await drawn(page); await ready(page); await page.waitForTimeout(300); await t.zoom(139.7, 35.7, 9); await page.selectOption('.map-topbar select', { label: '空想の国' }); await page.waitForTimeout(400); await drawn(page); ok(await page.evaluate(() => Tsuzuri.Views.map.current().name === '空想の国' && !Tsuzuri.Views.map.zoomed()), '拡大したまま、空想の地図に替えられる'); await page.selectOption('.map-topbar select', { label: '日本' }); await page.waitForTimeout(400); await drawn(page); await ready(page); await page.waitForTimeout(300); s = await t.zoom(139.7, 35.7, 9); ok(!!s.sheet, '戻って、また拡大できる');
    await t.press('.map-topbar .map-set'); await t.press('.insp-tabs .tab[data-tab="map"]'); await t.press(page.locator('.map-inspector button', { hasText: '地図を削除' })); await t.press(page.locator('.modal-footer button', { hasText: '削除' })); await page.waitForTimeout(700); ok(await page.evaluate(() => Tsuzuri.App.project.maps.length === 1 && Tsuzuri.Views.map.current().name === '空想の国'), '拡大したまま地図を削除しても、次の地図が開く'); await t.end();
  },

  async world(browser) {
    console.log('■ 世界の地図から、町の大きさまで');
    const t = await setup(browser, PC); const { page } = t; await t.make('world'); const towns = () => page.evaluate(() => Tsuzuri.Views.map.shown().stamps.filter((q) => q.gen === 'town').map((q) => q.name)); const steps = []; for (const f of [6, 3, 4]) { const s = await t.zoom(2.35, 48.86, f); steps.push([s.sheet && s.sheet.k, await towns()]); }
    ok(steps.every((q) => q[0]) && steps[2][0] > steps[0][0], '拡大するほど、こまかい段になる：' + steps.map((q) => q[0]).join(' → ')); ok(steps.every((q) => q[1].includes('パリ')) && steps[2][1].includes('ルーアン'), 'パリのまわりの町が出る：' + steps[2][1].slice(0, 8).join('・')); const nat = await page.evaluate(() => Tsuzuri.Views.map.shown().areas.map((a) => a.name)); ok(nat.includes('フランス'), '国の範囲も出る：' + nat.join('・'));
    const rule = await page.locator('.zoom-len').textContent(); ok(/^(5|10|20|50|100) km$/.test(rule), '目盛り：' + rule); await t.press(page.locator('.map-topbar button', { hasText: '全体' })); await t.plain(); let s = await t.zoom(-150, 0, 12); ok(!!s.sheet, '海ばかりの所を拡大しても、止まらない'); await t.press(page.locator('.map-topbar button', { hasText: '全体' })); await t.plain();
    // 国の名前と、範囲を変える
    await page.evaluate(() => { const m = Tsuzuri.Views.map.current(); m.areas.forEach((a) => { if (a.name === 'フランス') a.name = '霧の国'; }); m.labels.forEach((l) => { if (l.text === 'フランス') l.text = '霧の国'; }); return Tsuzuri.App.navigate('map', { id: m.id }); }); await drawn(page); await ready(page); await page.waitForTimeout(300); s = await t.zoom(2.35, 47, 14); const txt = await page.evaluate(() => { const m = Tsuzuri.Views.map.shown(); return { a: m.areas.map((q) => q.name), l: m.labels.map((q) => q.text) }; }); ok(txt.a.includes('霧の国') && !txt.a.includes('フランス') && !txt.l.includes('フランス'), '変えた国の名前は、拡大しても、変えたまま'); await t.end();
  },

  async old(browser) {
    console.log('■ この仕組みより前に作った地図');
    const t = await setup(browser, PC); const { page } = t; await t.make('c:JPN'); await page.evaluate(async () => { const p = Tsuzuri.App.project; const m = p.maps[0]; ['own', 'wild', 'opts'].forEach((k) => delete m.real[k]); let i = 0; m.stamps.forEach((s) => { if (/^n/.test(s.id)) s.id = 's' + (i++).toString(36); }); const q = m.stamps.find((s) => s.name === '水戸'); q.name = 'むかしの水戸'; await Tsuzuri.Store.saveProject(p); }); await page.reload(); await started(page); await drawn(page); await ready(page); await page.waitForTimeout(300); const n0 = await t.count(); let s = await t.zoom(139.7, 35.9, 6);
    const w = await page.evaluate(() => { const m = Tsuzuri.Views.map.current(); return { own: Object.keys(m.real.own || {}).length, wild: m.stamps.filter((q) => Tsuzuri.RealMap.KIT.isWild(q)).length }; }); ok(!!s.sheet && w.own > 50 && w.wild > 2000, `拡大すると、くわしい地図になる（控え ${w.own}・木や山 ${w.wild}）`); ok((await t.count()).join() === n0.join(), 'もとの地図の物は、増えも減りもしない'); ok(await t.find('むかしの水戸') && !(await t.find('水戸')), '変えてあった名前は、そのまま'); await t.end();
  },

  async plain(browser) {
    console.log('■ 空想の地図は、今までどおり・いるときだけ読み込む');
    const t = await setup(browser, PC); const { page, got } = t; await page.evaluate(async () => { const p = Tsuzuri.Store.newProject('空想'); p.maps = [Tsuzuri.MapEngine.newMap('空想の国', { size: 'm', preset: 'continent', seed: 7 })]; await Tsuzuri.Store.saveProject(p); await Tsuzuri.App.openProject(p.id, 'map'); }); await drawn(page); await page.mouse.move(600, 420); for (let i = 0; i < 6; i++) { await page.mouse.wheel(0, -300); await page.waitForTimeout(60); } await page.waitForTimeout(900); ok(!got.some((f) => f !== 'realwork.js') && await page.evaluate(() => !Tsuzuri.Views.map.zoomed() && !Tsuzuri.RealMap) && await page.locator('.map-zoombar').isHidden(), '空想の地図では、現実の地図の部品もデータも読み込まない（細かい地形を描く作業場だけ）');
    // 前に作って保存してある、現実の地図を開く
    await t.make('p:13'); await page.evaluate(() => Tsuzuri.App.saveNow()); got.length = 0; const times = () => got.filter((f) => f === 'realmap.bin').length; let free; t.gate.hold = new Promise((k) => { free = k; }); await page.reload(); await started(page); ok(await drawn(page).then(() => true, () => false), '開くのに、大きなデータを待たない（届かなくても、地図が出る）'); await page.waitForTimeout(300); free(); t.gate.hold = null; for (let i = 0; i < 100 && !times(); i++) await page.waitForTimeout(100); await page.waitForTimeout(600); ok(times() === 1 && await page.evaluate(() => !Tsuzuri.Views.map.zoomed().sheet), '地図が出て、手が止まっている間に、画面の裏で先に読んでおく（広げるまで、地図は替わらない）'); const s = await t.zoom(139.4, 35.7, 8); ok(!!s.sheet && times() === 1, `拡大したときは、もう読み終わっている（読んだのは ${times()}回）`); await t.end();
  },

  async light(browser) {
    console.log('■ 軽さ：細かい地形は画面の裏で。同じ絵を描き直さない');
    const BIG = { viewport: { width: 412, height: 860 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2.625 }; let json = ''; const shots = [];
    // 画面の側で地形を描いた回数、裏に頼んだ絵の数と、裏から届いた物（1枚の絵は、横長の帯に分かれて届く）、国の縁の絵（地図の1単位を0.75画素で描く）に線を引いた回数、「詳細」を作り直した回数
    const spy = () => {
      const N = window.__n = { ground: 0, paint: 0, got: [], soft: 0, pane: 0 }; const L = Tsuzuri.MapLand; const p0 = L.paint; L.paint = function (...a) { N.paint++; return p0.apply(L, a); }; const E = Tsuzuri.MapEngine; const r0 = E.renderTerrain; E.renderTerrain = function (...a) { N.ground++; return r0.apply(E, a); };
      const W = window.Worker; window.Worker = class extends W { constructor(u, o) { super(u, o); this.addEventListener('message', (e) => N.got.push([e.data.t, e.data.sheet ? 1 : 0, !!(e.data.img && e.data.img.close)].join())); } };
      const P = CanvasRenderingContext2D.prototype; const s0 = P.stroke; P.stroke = function (...a) { const m = Tsuzuri.Views.map.current(); if (m && this.canvas.width === Math.ceil(m.gw * m.cell * 0.75) && this.canvas.height === Math.ceil(m.gh * m.cell * 0.75)) N.soft++; return s0.apply(this, a); };
    };
    const zero = (page) => page.evaluate(() => { const N = window.__n; N.ground = 0; N.paint = 0; N.soft = 0; N.pane = 0; N.got.length = 0; }); const seen = (page) => page.evaluate(() => window.__n);
    for (const block of [null, /realwork\.js/]) {
      const t = await setup(browser, BIG, { block }); const { page } = t; await page.evaluate(spy);
      json = await page.evaluate(async (j) => { const p = Tsuzuri.Store.newProject('空想'); p.maps = [j ? JSON.parse(j) : Tsuzuri.MapEngine.newMap('空想の国', { size: 'large', preset: 'continent', seed: 7, countries: 6, towns: 20, names: true })]; Tsuzuri.Store.normalize(p); await Tsuzuri.Store.saveProject(p); await Tsuzuri.App.openProject(p.id, 'map'); return JSON.stringify(Tsuzuri.Views.map.current()); }, json);
      await drawn(page); const d = await page.evaluate(() => { const c = document.querySelector('.map-stage canvas'); return c.width / c.getBoundingClientRect().width; }); if (!block) ok(d > 1.9 && d <= 2.05, `画面の細かい端末でも、地図の絵は1点を2画素まで（${d.toFixed(2)}）`);
      await zero(page); await t.pinch(206, 400, 4.5); await t.drag(206, 400, 150, 330); const a = await look(page); let n = await seen(page); shots.push(a);
      if (!block) ok(n.ground === 0 && n.got.length > 2 && n.got.every((q) => q === 'base,0,true'), `空想の地図を拡大しても、画面の側では地形を計算しない（裏に ${n.paint}枚、届いた帯 ${n.got.length}）`);
      else { ok(n.ground > 0, '裏で計算できないときは、画面の側で、少しずつ描く'); const df = shots[0].reduce((q, v, i) => q + Math.abs(v - shots[1][i]), 0) / shots[0].length; ok(df < 1.2, `どちらで描いても、同じ絵になる（色のちがい 平均 ${df.toFixed(2)}／255）`); }
      // 筆：裏から届いた細かい地形の上でも、塗った所だけがすぐ変わり、手を止めると、細かい地形もそろう
      await zero(page); await page.evaluate(() => { const b = document.querySelector('.map-tool[data-tool="water"]'); b.click(); }); await page.waitForTimeout(500); await page.evaluate(() => { const b = document.querySelector('.map-inspector button[title="パネルを閉じる"]'); if (b && b.getBoundingClientRect().height) b.click(); }); await page.waitForTimeout(500);
      const w0 = await look(page); await t.drag(120, 300, 290, 300); const w1 = await look(page); const ch = w0.reduce((q, v, i) => q + (Math.abs(v - w1[i]) > 12 ? 1 : 0), 0) / w0.length; const sea = await page.evaluate(([x, y]) => { const c = document.querySelector('.map-stage canvas'); const r = c.getBoundingClientRect(); const o = document.createElement('canvas'); o.width = 1; o.height = 1; const g = o.getContext('2d'); g.drawImage(c, (x - r.left) * c.width / r.width, (y - r.top) * c.height / r.height, 1, 1, 0, 0, 1, 1); return [...g.getImageData(0, 0, 1, 1).data]; }, [205, 300]);
      ok(ch > 0.03 && ch < 0.8 && sea[2] > sea[0], `筆で海にした所が変わり、ほかはそのまま（${(ch * 100).toFixed(0)}％・${sea.slice(0, 3)}）`); await t.undo(); const w2 = await look(page); const back = w0.reduce((q, v, i) => q + Math.abs(v - w2[i]), 0) / w0.length; ok(back < 1.2, `元に戻すと、絵も元どおり（${back.toFixed(2)}）`); await t.end();
    }
    const t = await setup(browser, BIG); const { page } = t; await page.evaluate(spy); await t.make('c:JPN'); await page.evaluate(() => { new MutationObserver(() => { window.__n.pane++; }).observe(document.querySelector('.map-inspector'), { childList: true }); });
    // 中くらいの拡大（まだ、くわしい地図に替わらない大きさ）で、動かす
    await t.zoom(138.5, 36, 3.4); await look(page); await zero(page); await t.drag(206, 420, 90, 260); await look(page); let n = await seen(page); ok(!(await t.state()).sheet && n.ground === 0 && n.paint === 1 && n.got.length > 0 && n.got.every((q) => q === 'base,0,true'), `日本の地図を動かしたとき、画面の側では地形を計算しない（裏に ${n.paint}枚、届いた帯 ${n.got.length}）`); ok(n.soft === 0, '国の縁のやわらかい色は、動かすたびに描き直さない'); ok(n.pane === 0, '動かしただけでは、隠れている「詳細」を作り直さない');
    const s = await t.zoom(138.5, 36, 2.4); await look(page); await zero(page); await t.drag(206, 420, 180, 390); await look(page); n = await seen(page); ok(!!s.sheet && n.ground === 0 && n.pane === 0, `くわしい地図を動かしたときも、同じ（画面の側の地形の計算 ${n.ground}回・「詳細」の作り直し ${n.pane}回）`);
    // 押して国を選べば、「詳細」は今までどおり出る
    await t.press('.map-topbar button[title*="全体"]'); await t.plain(); await page.waitForTimeout(600); await zero(page); const o = await t.at(138.2, 36.2); await t.click(...o); await page.waitForTimeout(500); n = await seen(page); ok(n.pane > 0 && (await t.sel()).length === 1, '押して選ぶと、「詳細」は今までどおり出る'); await t.end();
  },

  // ───── 動かしている間・開き直すとき・描いている途中 ─────
  async glide(browser) {
    console.log('■ 動かしている間・広げている間は、描いてある絵をずらす・のばすだけにする');
    // 1こまごとに、描き直した回数・ずらした回数・下に敷いた絵の数と、「ずらした絵の中の町」と「計算した町の場所」の離れ方を控える
    const spy = () => { const V = Tsuzuri.Views.map; const c = document.querySelector('.map-stage .map-canvas'); const st = document.querySelector('.map-stage'); const P = V.current().stamps.filter((s) => s.name).slice(0, 40).filter((s, i) => i % 13 === 0); let at = null; let was = -1; window.__g = [];
      // 測るのは、そのこまの絵が決まったあと（requestAnimationFrame の仕事が全部すんでから呼ばれる ResizeObserver の中）
      const tick = document.createElement('div'); tick.style.cssText = 'position:fixed;left:-9px;top:0;height:1px;width:1px'; document.body.append(tick);
      const f = () => { const g = V.glided(); if (!g) return; const r = st.getBoundingClientRect(); const now = P.map((s) => V.toScreen(s.x, s.y)); if (g.drew !== was) { was = g.drew; at = now; } const b = c.getBoundingClientRect(); const k = b.width / r.width; const far = Math.max(...now.map((q, i) => Math.hypot(b.left + (at[i][0] - r.left) * k - q[0], b.top + (at[i][1] - r.top) * k - q[1]))); window.__g.push({ on: g.on, moved: g.moved, drew: g.drew, under: st.querySelectorAll('.map-under').length, pad: !st.querySelector('.map-pad').hidden, far, k }); }; new ResizeObserver(f).observe(tick); const beat = () => { tick.style.width = tick.style.width === '1px' ? '2px' : '1px'; if (V.glided()) requestAnimationFrame(beat); }; requestAnimationFrame(beat); };
    const take = (page) => page.evaluate(() => { const a = window.__g.splice(0); const on = a.filter((q) => q.on); const e = a[a.length - 1] || {}; return { n: on.length, moved: e.moved - a[0].moved, drew: on.length ? on[on.length - 1].drew - on[0].drew : 0, all: e.drew - a[0].drew, under: Math.max(0, ...on.map((q) => q.under)), pad: on.length > 0 && on.every((q) => q.pad), far: Math.max(0, ...on.map((q) => q.far)), end: { on: e.on, under: e.under, pad: e.pad, k: e.k } }; });
    const span = (page) => page.evaluate(() => { const V = Tsuzuri.Views.map; const a = V.toScreen(0, 0); const b = V.toScreen(1000, 0); return b[0] - a[0]; });
    const still = (e) => !e.on && !e.under && !e.pad && Math.abs(e.k - 1) < 1e-6;
    for (const real of [false, true]) {
      const t = await setup(browser, PHONE); const { page } = t; if (real) await t.make('c:JPN'); else { await page.evaluate(async () => { const p = Tsuzuri.Store.newProject('空想'); p.maps = [Tsuzuri.MapEngine.newMap('空想の国', { size: 'm', preset: 'continent', seed: 7, countries: 5, towns: 18, names: true })]; Tsuzuri.Store.normalize(p); await Tsuzuri.Store.saveProject(p); await Tsuzuri.App.openProject(p.id, 'map'); }); await drawn(page); }
      const w = real ? '日本の地図' : '空想の地図'; await look(page); await page.evaluate(spy); await page.waitForTimeout(100); await take(page);
      await t.pinch(195, 380, 2.4); await page.waitForTimeout(500); let g = await take(page); ok(g.moved >= 6 && g.drew <= 1 && g.under === 0 && g.far < 1, `${w}：広げている間は、のばすだけ（のばした ${g.moved}回・描き直した ${g.drew}回・下に敷いた絵 ${g.under}・ずれ ${g.far.toFixed(2)}）`); ok(g.all >= 1 && still(g.end), '指を離すと、その場所で描き直して、元の置き方に戻る');
      await look(page); await take(page); await t.drag(195, 380, 95, 270); await page.waitForTimeout(300); g = await take(page); ok(g.moved >= 6 && g.drew <= 1 && g.under >= 1 && g.far < 1, `${w}：動かしている間は、ずらすだけ（ずらした ${g.moved}回・描き直した ${g.drew}回・下に敷いた絵 ${g.under}・ずれ ${g.far.toFixed(2)}）`); ok(still(g.end), '指を離すと、敷いた絵は片づく');
      // 縮めている間：絵の外にあいた所にも、指を置ける
      await look(page); await take(page); const z0 = await span(page); await t.touch('touchStart', [[75, 380]]); await t.touch('touchStart', [[75, 380], [315, 380]]); for (let i = 1; i <= 8; i++) { await t.touch('touchMove', [[75 + i * 9, 380], [315 - i * 9, 380]]); await page.waitForTimeout(16); } const z1 = await span(page); await t.touch('touchEnd', [[147, 380]]); await t.touch('touchStart', [[15, 180], [243, 380]]); const out = await page.evaluate(() => (document.elementFromPoint(15, 180) || {}).className); for (let i = 1; i <= 5; i++) { await t.touch('touchMove', [[15 + i * 16, 180 + i * 14], [243, 380]]); await page.waitForTimeout(16); } const z2 = await span(page); await t.touch('touchEnd', [[95, 250]]); await t.touch('touchEnd', []); await page.waitForTimeout(500);
      g = await take(page); ok(z1 < z0 * 0.55 && g.pad && g.under >= 1 && g.far < 1.5, `${w}：縮めている間も、まわりに地図が見える（敷いた絵 ${g.under}・ずれ ${g.far.toFixed(2)}）`); ok(out === 'map-pad' && z2 < z1 * 0.8, `縮めた絵の外に置いた指でも、続けて縮められる（${(z2 / z1).toFixed(2)}倍）`); ok(still(g.end), '終わると、元の置き方に戻る');
      await t.end();
    }
    const t = await setup(browser, PC); const { page } = t; await t.make('c:JPN'); await look(page); await page.evaluate(spy); await page.waitForTimeout(100); await take(page); await page.mouse.move(600, 420); for (let i = 0; i < 8; i++) { await page.mouse.wheel(0, i < 4 ? -120 : 120); await page.waitForTimeout(30); } await page.waitForTimeout(600); const g = await take(page); ok(g.moved >= 5 && g.far < 1.5 && still(g.end), `パソコンのホイールでも、同じ（ずらした ${g.moved}回・ずれ ${g.far.toFixed(2)}）`);
    await page.mouse.move(640, 430); await page.mouse.down({ button: 'middle' }); for (let i = 1; i <= 6; i++) { await page.mouse.move(640 + i * 22, 430 + i * 9); await page.waitForTimeout(16); } await page.mouse.up({ button: 'middle' }); await page.waitForTimeout(500); const g2 = await take(page); ok(still(g2.end) && g2.far < 1.5, `真ん中のボタンで動かしたあとも、元の置き方に戻る（ずらした ${g2.moved}回）`); await t.end();
  },

  /** 緯度と経度の線 */
  async lines(browser) {
    console.log('■ 緯度と経度の線：はじめは出さない・何の線かの説明・線だけを消せる');
    const grid = (page) => page.evaluate(() => Tsuzuri.Views.map.current().style.grid); const pick = (t) => t.field(/^地図に重ねる線$/); const key = (page) => page.locator('.line-key');
    const open = async (t) => { await t.press('.map-topbar button.map-set'); await t.page.waitForTimeout(500); }; const shut = async (t) => { await t.page.locator('.map-inspector button[title="パネルを閉じる"]').first().tap(); await t.page.waitForTimeout(600); };
    /** 地図の絵を取っておく（a・b）。くらべるのは、線の上の点と、線から離れた点で、どれだけ変わったか */
    const shot = async (page, name) => { await look(page); await page.evaluate((n) => { const c = document.querySelector('.map-stage .map-canvas'); const o = document.createElement('canvas'); o.width = c.width; o.height = c.height; const g = o.getContext('2d'); g.drawImage(c, 0, 0); window['__' + n] = g.getImageData(0, 0, o.width, o.height); }, name); };
    const change = (page, pts) => page.evaluate((list) => { const r = document.querySelector('.map-stage .map-canvas').getBoundingClientRect(); const A = window.__a; const B = window.__b; const k = A.width / r.width; let sum = 0; let n = 0; for (const [x, y] of list) { let most = 0; for (let b = -2; b <= 2; b++) for (let a = -2; a <= 2; a++) { const px = Math.round((x - r.left) * k) + a; const py = Math.round((y - r.top) * k) + b; if (px < 0 || py < 0 || px >= A.width || py >= A.height) continue; const i = (py * A.width + px) * 4; most = Math.max(most, Math.abs(A.data[i] - B.data[i]) + Math.abs(A.data[i + 1] - B.data[i + 1]) + Math.abs(A.data[i + 2] - B.data[i + 2])); } sum += most; n++; } return n ? sum / n : 0; }, pts);
    const pts = async (t, list) => { const out = []; for (const [lo, la] of list) out.push(await t.at(lo, la)); return out; };

    let t = await setup(browser, PHONE); let page = t.page; await t.make('world'); ok(await grid(page) === 'none', '新しく作った世界地図には、線が無い'); await shot(page, 'a');
    await open(t); ok(await pick(t).inputValue() === 'none' && !(await key(page).count()), '「地図に重ねる線」は「なし」'); ok(/緯度と経度の線や、マス目を/.test(await page.locator('.map-inspector').innerText()), '何を重ねられるかが、書いてある'); ok(/「方位線」の印を外すと消えます/.test(await page.locator('.map-inspector').innerText()), '海に広がる飾りの線（方位線）の消し方も、書いてある'); ok(!(await page.locator('.map-inspector .field-label', { hasText: 'マスの大きさ' }).count()), 'マス目を出していない間は、「マスの大きさ」を出さない');
    await pick(t).selectOption({ label: '緯度と経度の線' }); await page.waitForTimeout(400); const said = await key(page).innerText(); ok(/緯度と経度の線です。地球の上の位置を表す目印で、国境や道ではありません。/.test(said), '線を出すと、何の線かの説明が出る');
    ok(/太い線：赤道/.test(said) && /点線：北回帰線・南回帰線（夏至や冬至の日に、太陽が真上に来る所）/.test(said) && /点線：北極圏・南極圏の境目/.test(said), '太い線と、点線の意味も分かる'); ok(/「30°N」は北緯30度/.test(said) && /消すときは、上の欄で「なし」/.test(said), '数字の読み方と、消し方');
    const box = await key(page).evaluate((e) => [e.scrollWidth <= e.clientWidth + 1, Math.min(...[...e.querySelectorAll('p, li span')].map((q) => parseFloat(getComputedStyle(q).fontSize))), e.querySelectorAll('.line-look').length]); ok(box[0] && box[1] >= 12 && box[2] === 4, '画面からはみ出さず、読める大きさ：' + box.join('・'));
    await shut(t); await shot(page, 'b'); const on = await pts(t, [[-30, 0], [-40, 30], [80, -30], [-150, -10], [-150, 12], [-30, -12]]); const off = await pts(t, [[-20, -12], [-45, 12], [75, -12], [-140, -12], [-165, 44], [-45, 44]]); const v = [await change(page, on), await change(page, off)]; ok(v[0] > 25 && v[1] < 6, '赤道・緯度30度・経度150度の所に、線が出る：' + v.map((q) => q.toFixed(1)).join('・'));
    const was = await page.evaluate(() => { const s = Tsuzuri.Views.map.current().style; return [s.frame, s.title, s.scale].join(); }); await open(t); await pick(t).selectOption({ label: 'なし' }); await page.waitForTimeout(300); ok(!(await key(page).count()), '「なし」にすると、説明も消える'); await shut(t); await shot(page, 'b');
    ok(await change(page, on) < 6 && await page.evaluate(() => { const s = Tsuzuri.Views.map.current().style; return [s.frame, s.title, s.scale].join(); }) === was, '線だけが消えて、枠・題名・縮尺は残る'); await t.undo(); ok(await grid(page) === 'latlon', '元に戻せる');
    // 前からある、線の出ている地図
    await page.evaluate(() => Tsuzuri.App.saveNow()); await page.reload(); await started(page); await drawn(page); await ready(page); ok(await grid(page) === 'latlon', '前からある、線の出ている地図は、そのまま'); await open(t); ok(await key(page).count() === 1, 'そこでも、何の線かの説明が出る'); await t.end();

    // 国の地図：正しい所に、曲がった線。拡大しても、同じ所
    t = await setup(browser, PC); page = t.page; await t.make('c:JPN'); ok(await grid(page) === 'none', '日本の地図も、はじめは線が無い'); await shot(page, 'a'); await open(t); const list = await pick(t).evaluate((e) => [...e.options].map((o) => o.textContent)); ok(list.join('/') === 'なし/緯度と経度の線/方眼（四角いマス目）/六角形のマス目（ヘックス）', '選べるもの：' + list.join('・'));
    await pick(t).selectOption({ label: '緯度と経度の線' }); await page.waitForTimeout(300); ok(/線は少し曲がります/.test(await key(page).innerText()) && !/赤道/.test(await key(page).innerText()), '説明は、その地図に出ている線のことだけ'); await shot(page, 'b');
    const sea = [[143, 35], [133, 40], [136, 40], [144, 30], [145, 33], [135, 31], [140, 31]]; let a = await pts(t, sea); let r = [await change(page, a), await change(page, a.map(([x, y]) => [x + 8, y + 8]))]; ok(r[0] > 25 && r[1] < 8, '日本の地図では、北緯35度・東経135度などの、本当の場所に線が出る：' + r.map((q) => q.toFixed(1)).join('・'));
    ok(await page.evaluate(() => !Tsuzuri.MapEngine.mapGeo(Tsuzuri.Views.map.current())), '距離の測り方は、世界全体の地図にはならない');
    let s = await t.zoom(136, 38.5, 5); ok(!!s.sheet, '拡大する'); await shot(page, 'b'); await page.evaluate(() => { const m = Tsuzuri.Views.map.current(); m.style.grid = 'none'; }); await open(t); await pick(t).selectOption('hex'); await pick(t).selectOption('none'); s = await t.settle(s.sheet.no); await shot(page, 'a');
    const zs = await page.evaluate(() => { const V = Tsuzuri.Views.map; const E = Tsuzuri.MapEngine; const m = V.shown(); return [m.style.grid, V.current().style.grid, !!V.zoomed().sheet]; }); ok(zs.join() === 'none,none,true', '拡大している間に消しても、すぐに消える：' + zs.join('・')); a = await pts(t, [[135, 38], [135.2, 38], [136, 39], [135.6, 38]]); r = await change(page, a); ok(r > 20, '拡大した所でも、同じ場所に線が出ていた：' + r.toFixed(1)); await t.end();

    // 空想の世界地図：作り直しても、線を勝手に出さない
    t = await setup(browser, PC); page = t.page; await page.evaluate(async () => { const p = Tsuzuri.Store.newProject('空想の世界'); p.maps = [Tsuzuri.MapEngine.newMap('空想の世界', { preset: 'world', size: 'w', seed: 11 })]; Tsuzuri.Store.normalize(p); await Tsuzuri.Store.saveProject(p); await Tsuzuri.App.openProject(p.id, 'map'); }); await drawn(page); ok(await grid(page) === 'none', '空想の世界地図も、はじめは線が無い');
    await open(t); await t.press(page.locator('.map-inspector button', { hasText: '地形を作り直す' })); await page.waitForSelector('.modal-overlay'); await page.waitForTimeout(400); await page.locator('.modal-overlay .field', { has: page.locator('.field-label', { hasText: /^地形/ }) }).locator('select').first().selectOption('world'); await t.press(page.locator('.modal-footer button').last()); await page.waitForTimeout(600); await drawn(page); ok(await grid(page) === 'none' && await page.evaluate(() => !!Tsuzuri.Views.map.current().style.ice), '世界地図に作り直しても、線は出ない');
    await open(t); await pick(t).selectOption({ label: '緯度と経度の線' }); await page.waitForTimeout(300); const fan = await key(page).innerText(); ok(/緯度と経度の線です。世界の中の位置を表す/.test(fan) && !/地球の上/.test(fan) && /地球と同じくらい傾いた星/.test(fan), '空想の世界地図でも、線を出せる（「地球の上」とは書かない）'); await pick(t).selectOption('square'); await page.waitForTimeout(200); ok(!(await key(page).count()) && await t.field(/^マスの大きさ$/).isVisible() && await page.locator('.map-inspector label.check', { hasText: 'マス目に番地' }).isVisible(), '方眼にすると、マスの大きさと番地が選べる'); await t.end();
  },

  async side(browser) {
    console.log('■ 拡大したまま横へ動かしても、もとの地図の大きな絵（巨大な地名や木）は出ない');
    const far = (a, b) => a.reduce((q, v, i) => q + Math.abs(v - b[i]), 0) / a.length;
    /** 地図の画面の、左から x0〜x1 の帯：[粗く拾った色, こまかさ（となりの画素との明るさの差の平均。文字や木があると大きい）] */
    const strip = (page, x0, x1) => page.evaluate(([a, b]) => { const c = document.querySelector('.map-stage .map-canvas'); const r = c.getBoundingClientRect(); const k = c.width / r.width; const o = document.createElement('canvas'); o.width = c.width; o.height = c.height; const g = o.getContext('2d'); g.drawImage(c, 0, 0); const X0 = Math.round(a * k); const w = Math.round((b - a) * k); const y0 = Math.round(90 * k); const hh = Math.round((r.height - 180) * k); const d = g.getImageData(X0, y0, w, hh).data; const lum = (i) => d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11; const out = []; const n = 12; for (let y = 0; y + n <= hh; y += n) for (let x = 0; x + n <= w; x += n) { const s = [0, 0, 0]; for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) for (let q = 0; q < 3; q++) s[q] += d[((y + j) * w + x + i) * 4 + q]; out.push(...s.map((v) => v / n / n)); } let e = 0; for (let y = 0; y < hh; y++) for (let x = 1; x < w; x++) e += Math.abs(lum((y * w + x) * 4) - lum((y * w + x - 1) * 4)); return [out, e / hh / (w - 1)]; }, [x0, x1]);
    /** 地形の絵を、合図があるまで描き始めない（遅い端末の代わり）。'main' … くわしい地図の分、'far' … まわりの下絵の分 */
    const slow = () => { const L = Tsuzuri.MapLand; const p0 = L.paint; const q = []; window.__hold = ''; L.paint = (o, on) => { if (!window.__hold.includes(o.later ? 'far' : 'main')) return p0.call(L, o, on); let dead = false; let stop = null; q.push(() => { if (!dead) stop = p0.call(L, o, on); }); return () => { dead = true; if (stop) stop(); }; }; window.__go = () => { window.__hold = ''; q.splice(0).forEach((f) => f()); }; };
    const hold = (page, v) => page.evaluate((q) => { window.__hold = q; }, v); const go = (page) => page.evaluate(() => window.__go());
    /** まわりの下絵ができて、手が空くまで待つ */
    const rest = async (t, ms) => { let s; for (let i = 0; i < (ms || 15000) / 60; i++) { s = await t.state(); if (s.sheet && !s.waiting && s.far.ready && s.far.ready.k === s.sheet.k && !s.far.step) break; await t.page.waitForTimeout(60); } return s; };
    /** いま見せているくわしい地図の、左のはしの場所（そこより左が、くわしい地図のない所） */
    const edge = (page) => page.evaluate(() => { const V = Tsuzuri.Views.map; const q = V.zoomed().sheet; const g = 2 ** q.k; return V.toScreen(q.X0 / g * 4, q.Y0 / g * 4)[0] - document.querySelector('.map-stage .map-canvas').getBoundingClientRect().left - 12; });
    /** くわしい地図の左のはしが、画面の 160 の所に来るまで、地図を右へ動かす（くわしい地図の広さは、頼んだ時の見え方で少し変わる） */
    const swipe = async (t) => { for (let i = 0; i < 5; i++) { const d = Math.min(280, 148 - await edge(t.page)); if (d < 14) break; if (t.phone) await t.drag(60, 380, 60 + d, 380); else { await t.page.mouse.move(420, 430); await t.page.mouse.down({ button: 'middle' }); for (let q = 1; q <= 10; q++) { await t.page.mouse.move(420 + d * q / 10, 430); await t.page.waitForTimeout(16); } await t.page.mouse.up({ button: 'middle' }); } } await t.page.waitForTimeout(500); };
    const said = (page) => page.evaluate(() => { const e = document.querySelector('.zoom-say'); return e && !e.hidden ? e.textContent : ''; });
    let t = await setup(browser, PHONE); let { page } = t; await t.make('world'); await page.evaluate(slow); let s; for (let i = 0; i < 100; i++) { s = await t.state(); if (s.far.plain) break; await page.waitForTimeout(100); } ok(s.far.plain && !s.sheet, '拡大する前に、手のあいたときに、地形だけの絵を作っておく（はじめて替わるときに、まとめて作って止まらないように）');
    s = await t.zoom(2, 11, 11); s = await rest(t); const { sheet, far: { ready } } = s;
    ok(!!ready && ready.k === sheet.k && ready.X0 < sheet.X0 && ready.X0 + ready.gw > sheet.X0 + sheet.gw && ready.gw > sheet.gw * 1.4 && ready.gh > sheet.gh * 1.25, `くわしい地図を出したら、続けて、まわりの絵も用意する（くわしい地図 ${sheet.gw}×${sheet.gh}・まわりの絵 ${ready && ready.gw}×${ready && ready.gh}）`);
    // 横へ大きく動かす。くわしい地図は、まだ届かないことにする
    await hold(page, 'main'); await swipe(t); s = await t.state(); const quiet = await said(page); const x1 = await edge(page); const a = await strip(page, 0, x1); await page.waitForTimeout(1500); const told = await said(page); await go(page); await t.settle(sheet.no); await look(page); const b = await strip(page, 0, x1);
    ok(s.waiting && s.sheet.no === sheet.no && x1 > 60 && far(a[0], b[0]) < 9 && a[1] > b[1] * 0.45, `すぐに、くわしい地図とほとんど同じ絵が見える（色のちがい 平均 ${far(a[0], b[0]).toFixed(1)}・こまかさ ${a[1].toFixed(2)} と ${b[1].toFixed(2)}）`);
    ok(!quiet && told === 'くわしい地図を作っています…', `まわりの絵が見えている間は、「作っています」は、長くかかるときだけ出す（すぐ「${quiet}」・2秒ほど後「${told}」）`);
    s = await rest(t); ok(!!s.far.ready && s.far.ready.X0 < ready.X0, '動かした先でも、まわりの絵を用意しなおす');
    // さらに広げて、まわりの絵が間に合わないうちに動かす：巨大な文字ではなく、地形だけの絵
    await hold(page, 'far'); s = await t.zoom(-3, 9, 2.3); const n1 = s.sheet.no; ok(!s.far.ready || s.far.ready.k < s.sheet.k, `広げた直後は、まだ用意できていない（${s.sheet.k}段目）`); await page.waitForTimeout(400); await hold(page, 'far main');
    await swipe(t); s = await t.state(); const x2 = await edge(page); const c = await strip(page, 0, x2); await go(page); await t.settle(n1); await look(page); const d = await strip(page, 0, x2);
    ok(s.sheet.no === n1 && x2 > 60 && c[1] < d[1] * 0.42 && far(c[0], d[0]) < 16, `間に合わない所は、文字や木のない、地形だけの絵（こまかさ ${c[1].toFixed(2)}・あとで出る地図 ${d[1].toFixed(2)}・色のちがい ${far(c[0], d[0]).toFixed(1)}）`);
    // 直した後：直す前の絵は見せない。直している間は、直すたびに作り直さない
    s = await rest(t); const town = await page.evaluate(() => { const V = Tsuzuri.Views.map; const c0 = document.querySelector('.map-stage canvas').getBoundingClientRect(); const q = V.shown().stamps.find((o) => { if (!o.name) return false; const r = V.stampRect(o.id); return r && r.cx > 90 && r.cx < c0.right - 90 && r.cy > c0.top + 110 && r.cy < c0.bottom - 260; }); const r = V.stampRect(q.id); return { name: q.name, x: r.cx, y: r.cy }; });
    await t.click(town.x, town.y); await page.evaluate(() => { const b0 = document.querySelector('.map-inspector button[title="パネルを閉じる"]'); if (b0 && b0.getBoundingClientRect().height) b0.click(); }); await page.waitForTimeout(400); await t.drag(town.x, town.y, town.x + 26, town.y + 18); await page.waitForTimeout(900); s = await t.state(); const e0 = s.far.ready; const st0 = s.far.step; await page.waitForTimeout(1200); s = await t.state(); ok(!e0 && !st0 && !s.far.ready && !s.far.step, `直したら（${town.name}を動かした）、前の絵は使わず、すぐには作り直さない`); s = await rest(t); ok(!!s.far.ready && s.far.ready.k === s.sheet.k, '手が止まってしばらくすると、直した後の姿で用意する');
    // もとの地図に戻ると、手放す
    await t.press('.map-topbar button[title*="全体"]'); await t.plain(); s = await t.state(); ok(!s.sheet && !s.far.ready && !s.far.step, 'もとの地図に戻ると、大きな絵は手放す');
    // 配色を変えても、地形だけの絵は、新しい配色になる
    await t.press('.map-topbar button.map-set'); await page.waitForTimeout(400); await page.evaluate(() => { const q = [...document.querySelectorAll('.map-inspector select')].find((x) => [...x.options].some((o) => o.value === 'atlas')); q.value = 'atlas'; q.dispatchEvent(new Event('change', { bubbles: true })); }); await page.waitForTimeout(300); await page.evaluate(() => document.querySelector('.map-inspector button[title="パネルを閉じる"]').click()); await drawn(page);
    await page.evaluate(() => { const L = Tsuzuri.MapLand; const p1 = L.paint; window.__go(); L.paint = (o, on) => { if (o.later) { setTimeout(() => on.fail('試し'), 0); return () => {}; } return p1(o, on); }; window.__free = () => { L.paint = p1; }; }); s = await t.zoom(2, 11, 11); const n2 = s.sheet.no; await page.waitForTimeout(500); await hold(page, 'main'); await swipe(t); s = await t.state(); const x3 = await edge(page); const e = await strip(page, 0, x3); await go(page); await t.settle(n2); await look(page); const f = await strip(page, 0, x3);
    ok(!s.far.ready && x3 > 60 && e[1] < f[1] * 0.42 && far(e[0], f[0]) < 18, `配色を変えた後も、間に合わない所は、その配色の地形だけの絵（こまかさ ${e[1].toFixed(2)} と ${f[1].toFixed(2)}・色のちがい ${far(e[0], f[0]).toFixed(1)}）`); await t.end();
    // パソコン：真ん中のボタンで動かす
    t = await setup(browser, PC); ({ page } = t); await t.make('c:JPN'); await page.evaluate(slow); s = await t.zoom(136, 35.3, 6); s = await rest(t); const g = s.sheet; ok(!!s.far.ready && s.far.ready.gw > g.gw * 1.3, `パソコンでも用意する（くわしい地図 ${g.gw}×${g.gh}・まわりの絵 ${s.far.ready && s.far.ready.gw}×${s.far.ready && s.far.ready.gh}）`); await hold(page, 'main'); await swipe(t); s = await t.state(); const x4 = await edge(page); const h = await strip(page, 0, x4); await go(page); await t.settle(g.no); await look(page); const j = await strip(page, 0, x4); ok(s.waiting && x4 > 60 && far(h[0], j[0]) < 9 && h[1] > j[1] * 0.45, `パソコンでも、すぐに同じ絵が見える（色のちがい ${far(h[0], j[0]).toFixed(1)}・こまかさ ${h[1].toFixed(2)} と ${j[1].toFixed(2)}）`); await t.end();
    // 力の弱い端末：まわりの絵は作らず、地形だけの絵で間に合わせる
    t = await setup(browser, PHONE); ({ page } = t); await page.evaluate(() => Object.defineProperty(navigator, 'hardwareConcurrency', { get: () => 2, configurable: true })); await t.make('c:JPN'); await page.evaluate(slow); s = await t.zoom(136, 35.3, 8); await page.waitForTimeout(1500); s = await t.state(); const n3 = s.sheet.no; const none = !s.far.ready && !s.far.step; await hold(page, 'main'); await swipe(t); const x5 = await edge(page); const l = await strip(page, 0, x5); await go(page); await t.settle(n3); await look(page); const m = await strip(page, 0, x5); ok(none && x5 > 60 && l[1] < m[1] * 0.45, `力の弱い端末では作らず、地形だけの絵で間に合わせる（こまかさ ${l[1].toFixed(2)} と ${m[1].toFixed(2)}）`); await t.end();
  },

  async again(browser) {
    console.log('■ 閉じた地図を、もう一度開く');
    const t = await setup(browser, PHONE); const { page } = t;
    await page.evaluate(() => { window.__paint = 0; const L = Tsuzuri.MapLand; const p0 = L.paint; L.paint = function (...a) { window.__paint++; return p0.apply(L, a); }; });
    await page.evaluate(async () => { const p = Tsuzuri.Store.newProject('行き来'); const E = Tsuzuri.MapEngine; p.maps = [E.newMap('一つ目', { size: 'm', preset: 'continent', seed: 7, countries: 5, towns: 18, names: true }), E.newMap('二つ目', { size: 'm', preset: 'archipelago', seed: 11, countries: 3, towns: 8, names: true })]; Tsuzuri.Store.normalize(p); await Tsuzuri.Store.saveProject(p); await Tsuzuri.App.openProject(p.id, 'map', { id: p.maps[0].id }); });
    const go = async (id) => { await page.evaluate((q) => { const p = Tsuzuri.App.project; Tsuzuri.App.navigate('map', { id: p.maps[q].id }); }, id); await page.waitForSelector('.map-stage canvas'); }; const away = async () => { await page.evaluate(() => Tsuzuri.App.navigate('write')); await page.waitForSelector('.editor-input'); }; const paints = () => page.evaluate(() => window.__paint);
    const far = (a, b) => a.reduce((q, v, i) => q + Math.abs(v - b[i]), 0) / a.length;
    await go(0); await drawn(page); const a = await look(page); const n0 = await paints();
    await away(); const quick = await page.evaluate(async () => { const p = Tsuzuri.App.project; const t0 = performance.now(); Tsuzuri.App.navigate('map', { id: p.maps[0].id }); for (let i = 0; i < 400; i++) { const q = document.querySelector('.map-progress'); if (q && q.hidden && document.querySelector('.map-stage canvas')) return performance.now() - t0; await new Promise((k) => requestAnimationFrame(k)); } return -1; }); ok(quick >= 0 && await paints() === n0, `すぐ出る（地形を描き直さない。${Math.round(quick)}ミリ秒）`); const b = await look(page); ok(far(a, b) < 1.2, `前と同じ絵になる（色のちがい 平均 ${far(a, b).toFixed(2)}）`);
    // ほかの画面で名前を変えた：開き直すと、新しい名前になっている
    const town = await page.evaluate(() => { const V = Tsuzuri.Views.map; const c = document.querySelector('.map-stage canvas').getBoundingClientRect(); const s = V.current().stamps.find((q) => { if (!q.name || q.entryId) return false; const r = V.stampRect(q.id); return r && r.cx > 80 && r.cx < c.right - 90 && r.cy > c.top + 60 && r.cy < c.bottom - 260; }); const r = V.stampRect(s.id); return { id: s.id, name: s.name, x: r.cx, y: r.cy }; }); await away(); await page.evaluate((q) => { Tsuzuri.App.project.maps[0].stamps.find((s) => s.id === q).name = 'あたらしい都の名前'; Tsuzuri.App.touch(); }, town.id); await go(0); const c = await look(page); ok(await paints() === n0 && far(b, c) > 0.02, `ほかの画面で名前を変えても、開き直すと直っている（${town.name} → あたらしい都の名前・絵のちがい ${far(b, c).toFixed(2)}）`);
    // 地形が、ほかの所で変わった（バックアップを読み込んだなど）：描き直す
    await away(); await page.evaluate(() => { const E = Tsuzuri.MapEngine; const m = Tsuzuri.App.project.maps[0]; const H = E.decodeHeights(m.height, m.gw * m.gh); for (let y = 0; y < m.gh; y++) for (let x = 0; x < m.gw; x++) if (Math.hypot(x - m.gw / 2, y - m.gh / 2) < m.gh / 3) H[y * m.gw + x] = -60; m.height = E.encodeHeights(H); }); await go(0); await drawn(page); const d = await look(page); ok(await paints() === n0 + 1 && far(c, d) > 1, `地形が変わっていたら、描き直す（描き直し ${await paints() - n0}回・絵のちがい ${far(c, d).toFixed(1)}）`);
    // ほかの地図をはさむ：絵が混ざらない
    await go(1); await drawn(page); const e = await look(page); ok(await paints() === n0 + 2 && far(d, e) > 2, 'ほかの地図を開くと、その地図の絵になる'); await go(0); await drawn(page); const f = await look(page); ok(await paints() === n0 + 3 && far(d, f) < 1.2, `戻ると、もとの地図の絵になる（色のちがい 平均 ${far(d, f).toFixed(2)}）`);
    // ほかのアプリに移ったら、忘れる（メモリを空ける）
    await away(); await page.evaluate(() => { Object.defineProperty(document, 'hidden', { get: () => true, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); delete document.hidden; }); await go(0); await drawn(page); const g = await look(page); ok(await paints() === n0 + 4 && far(d, g) < 1.2, `ほかのアプリに移ったあとは、描き直す（色のちがい 平均 ${far(d, g).toFixed(2)}）`); await t.end();
  },

  async during(browser) {
    console.log('■ 地形を裏で描いてもらっている途中に、さわる・替える');
    const t = await setup(browser, PHONE); const { page } = t; const far = (a, b) => a.reduce((q, v, i) => q + Math.abs(v - b[i]), 0) / a.length;
    // 裏から届いた絵を、合図があるまで渡さない（遅い端末の代わり）
    await page.evaluate(() => { const L = Tsuzuri.MapLand; const p0 = L.paint; const q = []; window.__hold = false; window.__held = () => q.length; L.paint = (o, on) => { let dead = false; const late = (f) => (...a) => { const run = () => { if (!dead) f(...a); }; if (window.__hold) q.push(run); else run(); }; const stop = p0.call(L, o, { band: late(on.band), done: late(on.done), fail: late(on.fail) }); return stop && (() => { dead = true; stop(); }); }; window.__go = () => { window.__hold = false; q.splice(0).forEach((f) => f()); }; });
    await page.evaluate(async () => { const p = Tsuzuri.Store.newProject('途中'); const E = Tsuzuri.MapEngine; p.maps = [E.newMap('一つ目', { size: 'm', preset: 'continent', seed: 7, countries: 5, towns: 18, names: true }), E.newMap('二つ目', { size: 'm', preset: 'archipelago', seed: 11, countries: 3, towns: 8, names: true })]; Tsuzuri.Store.normalize(p); await Tsuzuri.Store.saveProject(p); window.__hold = true; await Tsuzuri.App.openProject(p.id, 'map', { id: p.maps[0].id }); });
    const open = async (i, hold) => { await page.evaluate(([q, h]) => { window.__hold = h; const p = Tsuzuri.App.project; Tsuzuri.App.navigate('map', { id: p.maps[q].id }); }, [i, hold]); await page.waitForSelector('.map-stage canvas'); }; const go = () => page.evaluate(() => window.__go()); const held = async () => { for (let i = 0; i < 100; i++) { if (await page.evaluate(() => window.__held()) > 3) break; await page.waitForTimeout(50); } await page.waitForTimeout(400); };
    /** 覚えている絵を忘れさせて、開き直した絵（はじめから描いた、正しい絵） */
    const fresh = async (i) => { await page.evaluate(() => Tsuzuri.App.navigate('write')); await page.waitForSelector('.editor-input'); await page.evaluate(() => { Object.defineProperty(document, 'hidden', { get: () => true, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); delete document.hidden; }); await open(i, false); await drawn(page); return look(page); };
    await page.waitForSelector('.map-stage canvas'); await held(); const tool = async (k) => { await page.evaluate((q) => document.querySelector(`.map-tool[data-tool="${q}"]`).click(), k); await page.waitForTimeout(300); await page.evaluate(() => { const b = document.querySelector('.map-inspector button[title="パネルを閉じる"]'); if (b && b.getBoundingClientRect().height) b.click(); }); await page.waitForTimeout(300); };
    ok(await page.evaluate(() => !document.querySelector('.map-progress').hidden), '描いている間は、そう知らせている'); await t.pinch(195, 380, 1.5); await t.drag(195, 380, 175, 360); ok(!t.errs.length, '描いている途中に、広げたり動かしたりできる');
    await tool('water'); const h0 = await page.evaluate(() => Tsuzuri.Views.map.current().height); await t.drag(110, 330, 280, 330); await page.waitForTimeout(400); await go(); await drawn(page); await page.waitForTimeout(600); const h1 = await page.evaluate(() => Tsuzuri.Views.map.current().height);
    ok(h0 !== h1, '途中で塗っても、地図に残る'); await t.press('.map-topbar button[title*="全体"]'); await page.waitForTimeout(500); const b1 = await look(page); const c = await fresh(0); ok(far(b1, c) < 1.2, `塗った所まで、正しい絵になる（開き直した絵とのちがい ${far(b1, c).toFixed(2)}）`);
    // 途中で、別の地図に替える：前の地図の絵が、あとから混ざらない
    const two = await fresh(1); await fresh(0); await page.evaluate(() => { Object.defineProperty(document, 'hidden', { get: () => true, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); delete document.hidden; }); await open(1, true); await held(); await open(0, true); await held(); await open(1, true); await held(); await go(); await drawn(page); const d = await look(page); ok(far(two, d) < 1.2, `途中で地図を替えても、混ざらない（ちがい ${far(two, d).toFixed(2)}）`);
    // 途中で、見た目（色づかい）を変える：あとの見た目になる
    const style = async (v) => page.evaluate(async (q) => { const V = Tsuzuri.Views.map; const s = [...document.querySelectorAll('.map-inspector select')].find((x) => [...x.options].some((o) => o.value === q)); if (!s) return false; s.value = q; s.dispatchEvent(new Event('change', { bubbles: true })); return !!V.current(); }, v);
const c0 = await fresh(0); await page.evaluate(() => { Object.defineProperty(document, 'hidden', { get: () => true, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); delete document.hidden; }); await open(1, false); await drawn(page); await open(0, true); await held(); await t.press('.map-topbar button.map-set'); await page.waitForTimeout(400); const did = await style('atlas'); await held(); await page.evaluate(() => document.querySelector('.map-inspector button[title="パネルを閉じる"]').click()); await page.waitForTimeout(500); await go(); await drawn(page); await t.press('.map-topbar button[title*="全体"]'); await page.waitForTimeout(500); const e = await look(page); const f = await fresh(0); ok(did && far(c0, e) > 3 && far(e, f) < 1.2, `途中で配色を変えると、あとの配色になる（前とのちがい ${far(c0, e).toFixed(1)}・開き直した絵とのちがい ${far(e, f).toFixed(2)}）`); await t.end();
  },

  async fail(browser) {
    console.log('■ 計算をする所が動かない・データを読めない');
    let t = await setup(browser, PC, { block: /realwork\.js/ }); await t.make('c:JPN'); let s = await t.zoom(139.7, 35.9, 6); ok(!!s.sheet && s.slow, '画面の裏で計算できないときは、画面の中で計算する'); await t.end();
    t = await setup(browser, PHONE); await t.make('c:JPN'); await t.page.evaluate(() => Tsuzuri.App.saveNow()); t.gate.block = /realmap\.bin/; await t.page.reload(); await started(t.page); await drawn(t.page); await ready(t.page); await t.page.waitForTimeout(300); const told = t.page.evaluate(() => new Promise((done) => { const el = document.querySelector('.zoom-say'); const o = new MutationObserver(() => { if (/作れませんでした|通信できる所で/.test(el.textContent)) { o.disconnect(); done(el.textContent); } }); o.observe(el, { childList: true, characterData: true, subtree: true }); setTimeout(() => done(''), 20000); }));
    await t.zoom(139.7, 35.9, 6); ok(/くわしい地図/.test(await told), '読めないときは、そう知らせる：' + await told); s = await t.state(); ok(!s.sheet && !!(await t.find('東京')), 'もとの地図は、そのまま使える'); const q = await t.find('東京'); await t.click(q.x, q.y); ok((await t.sel()).join() === 'stamp:東京', '選ぶこともできる'); t.gate.block = null; await t.page.evaluate(() => window.dispatchEvent(new Event('online'))); s = await t.settle(); ok(!!s.sheet, '通信が戻ると、くわしい地図になる'); await t.end();
  },

  async bands(browser) {
    console.log('■ 前に作った地図：引いて見たときの国の帯が、新しい形に取りかわる');
    const t = await setup(browser, PC); const { page, errs } = t; await t.make('c:DZA');
    // 前の版（12/31 より前）で作った地図のまね：作り方の番号を消し、自動で作った帯の形をずらして、控えもその形に合わせる
    const was = await page.evaluate(async () => {
      const V = Tsuzuri.Views.map; const m = V.current(); const K = Tsuzuri.RealMap.KIT; const own = m.real.own;
      const key = (a) => (own[a.id] || [''])[0]; const band = m.areas.filter((a) => key(a)[0] === 'c');
      const sig = band.map((a) => K.sig(a.points)).sort(); const names = band.map((a) => a.name);
      delete m.real.ver;
      band.forEach((a) => { a.points = a.points.map(([x, y]) => [x + 0.8, y - 0.5]); own[a.id][1] = K.sig(a.points); });
      band[0].name = 'ゆめの国'; // 名前を変えた国（形は変えていない）
      m.areas.push({ id: 'mine1', points: [[6, 6], [14, 6], [14, 14]], color: '#ff0000', opacity: 0.4, name: 'わたしの国' });
      m.labels.push({ id: 'mine2', x: 10, y: 16, text: 'わたしの町', size: 14 });
      const p = Tsuzuri.App.project; await Tsuzuri.Store.saveProject(p);
      return { id: p.id, sig, names, bands: band.length, areas: m.areas.length, lines: JSON.stringify(m.lines) };
    });
    // 開き直す（地図を開いて手が止まったら、画面とは別の作業場で取りかえる）
    await page.evaluate((id) => Tsuzuri.App.openProject(id, 'map'), was.id); await drawn(page); await ready(page);
    const done = await page.waitForFunction(() => ((Tsuzuri.Views.map.current().real.ver || 0) >= 2 ? 1 : 0), null, { timeout: 90000 }).then(() => true).catch(() => false);
    ok(done, '地図を開くと、国の帯が取りかえられる（作り方の番号が付く）');
    const now = await page.evaluate(() => {
      const m = Tsuzuri.Views.map.current(); const K = Tsuzuri.RealMap.KIT; const own = m.real.own;
      const key = (a) => (own[a.id] || [''])[0]; const band = m.areas.filter((a) => key(a)[0] === 'c');
      return { sig: band.map((a) => K.sig(a.points)).sort(), names: band.map((a) => a.name), bands: band.length, areas: m.areas.length,
        lines: JSON.stringify(m.lines), mine: JSON.stringify(m.areas.find((a) => a.id === 'mine1')), label: !!m.labels.find((l) => l.id === 'mine2'),
        signed: band.every((a) => K.sig(a.points) === own[a.id][1]) };
    });
    ok(JSON.stringify(now.sig) === JSON.stringify(was.sig), '帯の形が、新しく作った地図と同じになる（' + now.bands + '枚）');
    ok(now.signed, '控えの形も、新しい形に書きかわる');
    ok(now.names.includes('ゆめの国'), '自分で変えた名前は、そのまま残る');
    ok(/"mine1"/.test(now.mine) && /わたしの国/.test(now.mine) && now.label, '自分で描き足した領域と札は、そのまま残る');
    ok(now.lines === was.lines, '国境の点線には、さわらない');
    // 保存されていて、もう一度開いても、やり直さない
    const saved = await page.evaluate(async (id) => { // 700ミリ秒ごとの自動保存を待つ
      for (let i = 0; i < 40; i++) { const p = await Tsuzuri.Store.loadProject(id); const m = p.maps[0]; if ((m.real.ver || 0) >= 2) return { ver: m.real.ver, bands: m.areas.filter((a) => ((m.real.own[a.id] || [''])[0])[0] === 'c').length, sig: m.areas.filter((a) => ((m.real.own[a.id] || [''])[0])[0] === 'c').map((a) => Tsuzuri.RealMap.KIT.sig(a.points)).sort() }; await new Promise((k) => setTimeout(k, 150)); }
      const p = await Tsuzuri.Store.loadProject(id); return { ver: p.maps[0].real.ver || 0, bands: 0, sig: [] }; }, was.id);
    ok(saved.ver >= 2 && saved.bands === now.bands && JSON.stringify(saved.sig) === JSON.stringify(now.sig), '取りかえた形が、そのまま保存される（版 ' + saved.ver + '・' + saved.bands + '枚）');
    ok(!errs.length, 'エラーなし' + (errs.length ? '：' + errs[0] : ''));
    await t.ctx.close();
  },

  async file(browser) {
    console.log('■ 1ファイル版（dist/tsuzuri.html）');
    const t = await setup(browser, PHONE, { url: 'file://' + path.join(__dirname, '..', 'dist', 'tsuzuri.html') }); await t.ctx.setOffline(true); await t.make('c:JPN'); const s = await t.zoom(139.7, 35.9, 9); ok(!!s.sheet && s.slow && !t.got.length, '部品もデータも中に入っていて、拡大すると、くわしい地図になる'); const q = await t.find('前橋') || await t.find('川越'); ok(!!q, '町も出る'); await t.end();
  },

  async offline(browser) {
    console.log('■ いちど使ったら、オフラインでも（サービスワーカー）');
    const t = await setup(browser, PHONE, { sw: true }); const { page, ctx } = t; await page.waitForFunction(() => navigator.serviceWorker && navigator.serviceWorker.controller, null, { timeout: 20000 }).catch(() => {}); if (!(await page.evaluate(() => !!navigator.serviceWorker.controller))) { await page.reload(); await started(page); } await t.make('c:JPN'); await page.evaluate(() => Tsuzuri.App.saveNow()); await page.waitForTimeout(800);
    await ctx.setOffline(true); await page.reload(); await started(page); await drawn(page); await ready(page); await page.waitForTimeout(400); const s = await t.zoom(139.7, 35.9, 9); ok(!!s.sheet && !s.slow, '通信のない所で開き直しても、くわしい地図になる（計算は画面の裏で）'); await t.end();
  },
};

(async () => {
  const browser = await chromium.launch();
  for (const k of Object.keys(G)) if (!ONLY.length || ONLY.includes(k)) { try { await G[k](browser); } catch (e) { ok(false, k + ' が止まった：' + e.message.split('\n').slice(0, 3).join(' ')); } }
  await browser.close(); console.log(ng ? `\n${ng} 件の失敗` : '\nすべて成功'); if (ng) process.exitCode = 1;
})();
