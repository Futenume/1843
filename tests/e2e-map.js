// 空想地図の消し方：消したい物によって道具がちがうことが、その場で分かるか
//   python3 -m http.server 8765 &   （リポジトリ直下で） のあとに  node tests/e2e-map.js
// （本人の声 2026-12-25：「地図機能で、陸とかって消せなくなってません？」「その場合、説明で書いてくれると嬉しいです」）
// ・「消す」を選ぶと、陸は消えないこと・陸は「海・湖」でなぞることが、いつも見える所に出る
// ・陸や道を「消す」でなぞって何も消えなかったら、どの道具なら消えるかを知らせる（消えたとき・海の上・続けて何度もは、知らせない）
// ・知らせは、案内した道具の列を隠さない。押すと、その道具に替わる
// ・「海・湖」でなぞると本当に陸が消え、残った山や木は「消す」で消える
// ・「詳細」の「ほかの物を消すとき」を押すと、その道具に替わる
const { chromium } = require('playwright');
const BASE = process.env.BASE_URL || 'http://127.0.0.1:8765/index.html';
let ng = 0;
const ok = (c, m) => { if (!c) ng++; console.log((c ? '  ✓ ' : '  ✗ ') + m); };
const until = async (page, fn, arg) => { try { await page.waitForFunction(fn, arg, { timeout: 8000 }); return true; } catch (e) { return false; } };

async function setup(browser, dev, theme) {
  const ctx = await browser.newContext(Object.assign({ serviceWorkers: 'block', locale: 'ja-JP', timezoneId: 'Asia/Tokyo' }, dev));
  await ctx.route((u) => !/^(127\.0\.0\.1|localhost)$/.test(u.hostname), (r) => r.abort());
  await ctx.addInitScript((t) => {
    if (!/^http/.test(location.protocol)) return;
    ['tourAutoStarted', 'tourOffered', 'renameNoticed', 'tipsOff'].forEach((k) => localStorage.setItem('tsuzuri.' + k, 'true'));
    localStorage.setItem('tsuzuri.tutorialVer', '4'); localStorage.setItem('tsuzuri.newsSeen', '"2999-01-01"');
    if (t) localStorage.setItem('tsuzuri.settings', JSON.stringify({ theme: t }));
  }, theme);
  const page = await ctx.newPage(); const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  await page.goto(BASE);
  await page.waitForFunction(() => window.Tsuzuri && Tsuzuri.App && Tsuzuri.App.openProject && document.querySelector('.home-feedback') && !document.getElementById('boot'));
  // 島の地図：何もない陸の所を探して控え、離れた所に道を1本引いておく
  await page.evaluate(async () => {
    const E = Tsuzuri.MapEngine; const S = Tsuzuri.Store;
    const m = E.newMap('試し', { preset: 'island', size: 's', seed: 5 });
    const H = E.decodeHeights(m.height, m.gw * m.gh);
    const bare = (skip) => {
      let best = null;
      for (let y = 10; y < m.gh - 10; y += 2) for (let x = 10; x < m.gw - 10; x += 2) {
        if (H[y * m.gw + x] < 0.05) continue;
        const wx = (x + 0.5) * m.cell; const wy = (y + 0.5) * m.cell;
        let d = Infinity;
        m.stamps.forEach((s) => { d = Math.min(d, Math.hypot(s.x - wx, s.y - wy)); });
        m.lines.forEach((l) => l.points.forEach((q) => { d = Math.min(d, Math.hypot(q[0] - wx, q[1] - wy)); }));
        for (let k = -9; k <= 9; k++) for (let j = -9; j <= 9; j++) if (H[(y + k) * m.gw + x + j] <= 0) d = Math.min(d, Math.hypot(k, j) * m.cell);
        (skip || []).forEach((p) => { d = Math.min(d, Math.hypot(p.x - wx, p.y - wy) - 40); });
        if (!best || d > best.d) best = { d, x: wx, y: wy };
      }
      return best;
    };
    const land = bare(); const road = bare([land]);
    m.lines.push({ id: 'road-t', kind: 'road', points: [[road.x - 26, road.y], [road.x, road.y], [road.x + 26, road.y]], w: 1 });
    const p = S.newProject('地図の確かめ'); p.maps = [m];
    await S.saveProject(p); await Tsuzuri.App.openProject(p.id, 'map');
    window.T = {
      land, road,
      map: () => Tsuzuri.Views.map.current(),
      height: (x, y) => { const q = T.map(); return E.sampleH(E.decodeHeights(q.height, q.gw * q.gh), q.gw, q.gh, q.cell, x, y); },
      near: (x, y, r) => T.map().stamps.filter((s) => Math.hypot(s.x - x, s.y - y) < r).length,
      // 地図の座標 → 画面の座標（離れた2つの素材の、画面での場所から）
      at: (x, y) => { const V = Tsuzuri.Views.map; const l = T.map().stamps.slice().sort((a, b) => a.x - b.x); const a = l[0]; const z = l[l.length - 1]; const ra = V.stampRect(a.id); const k = (V.stampRect(z.id).cx - ra.cx) / (z.x - a.x); return { x: ra.cx + (x - a.x) * k, y: ra.cy + (y - a.y) * k, k }; },
      tool: () => [...document.querySelectorAll('.map-tool[aria-pressed="true"]')].map((b) => b.dataset.tool).join(),
      toast: () => { const t = document.getElementById('toast'); if (!t || !/\bshow\b/.test(t.className)) return null; const r = t.getBoundingClientRect(); return { text: t.textContent, act: (t.querySelector('.toast-action') || {}).textContent || '', l: r.left, t: r.top, r: r.right, b: r.bottom }; },
      hideToast: () => { const t = document.getElementById('toast'); if (t) t.className = ''; },
    };
  });
  await page.waitForSelector('.map-stage canvas');
  await page.waitForFunction(() => { const m = document.querySelector('.map-progress'); return !m || m.hidden || getComputedStyle(m).display === 'none'; });
  await page.waitForTimeout(500);
  return { ctx, page, errs };
}

async function run(browser, name, dev) {
  console.log(name);
  const phone = !!dev.hasTouch;
  const { ctx, page, errs } = await setup(browser, dev);
  const cdp = await ctx.newCDPSession(page);
  const press = (loc) => (phone ? loc.tap() : loc.click());
  const pick = async (id) => { await press(page.locator(`.map-tool[data-tool="${id}"]`)); await page.waitForTimeout(150); };
  const closeSheet = async () => { if (phone) { await page.evaluate(() => { const l = document.querySelector('.map-layout'); if (l.classList.contains('sheet-open')) document.querySelector('.map-inspector button[title="パネルを閉じる"]').click(); }); await page.waitForTimeout(350); } };
  // 地図の座標で (x0,y0) から (x1,y1) までなぞる
  const stroke = async (x0, y0, x1, y1) => {
    const [a, b] = await page.evaluate(([p, q, r, s]) => [T.at(p, q), T.at(r, s)], [x0, y0, x1, y1]);
    const n = 12; const pt = (i) => ({ x: a.x + (b.x - a.x) * i / n, y: a.y + (b.y - a.y) * i / n });
    if (phone) {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [pt(0)] });
      for (let i = 1; i <= n; i++) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [pt(i)] }); await page.waitForTimeout(12); }
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    } else {
      await page.mouse.move(a.x, a.y); await page.mouse.down();
      for (let i = 1; i <= n; i++) { const q = pt(i); await page.mouse.move(q.x, q.y); await page.waitForTimeout(12); }
      await page.mouse.up();
    }
    await page.waitForTimeout(260);
  };
  const later = () => page.evaluate(() => { const now = Date.now.bind(Date); const add = 61000; Date.now = () => now() + add; T.hideToast(); }); // 1分あとにする
  const { land, road } = await page.evaluate(() => ({ land: T.land, road: T.road }));

  // 1. 「消す」を選ぶと、いつも見える案内に書いてある
  await pick('erase');
  const hint = await page.evaluate(() => { const e = document.querySelector('.map-hint'); const r = e.getBoundingClientRect(); const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return { text: e.textContent, seen: r.width > 0 && r.bottom <= innerHeight && !!top && !top.closest('.map-inspector, .map-tools, #sidebar'), title: document.querySelector('.map-tool[data-tool="erase"]').title }; });
  ok(/陸は消えません。陸を消すときは「海・湖」でなぞります/.test(hint.text) && hint.seen, '「消す」を選ぶと、陸は「海・湖」で消すことが、地図の下にいつも出ている');
  ok(/陸は消えません/.test(hint.title), '道具のボタンの説明（マウスを乗せたとき・読み上げ）にも、同じことが書いてある');

  // 2. 何もない陸を「消す」でなぞる → 何も変わらず、どの道具なら消えるかを知らせる
  const n0 = await page.evaluate(() => T.map().stamps.length);
  await stroke(land.x - 10, land.y, land.x + 10, land.y);
  const t1 = await page.evaluate(() => T.toast());
  const same = await page.evaluate((l) => ({ n: T.map().stamps.length, h: T.height(l.x, l.y) }), land);
  ok(t1 && t1.text === '陸は「消す」では消えません。「海・湖」でなぞると消えます「海・湖」にする' && same.n === n0 && same.h > 0, '陸を「消す」でなぞると、「海・湖」でなぞると消えることを知らせる（地図は変わらない）');
  const boxes = await page.evaluate(() => ['.map-tools', '#sidebar'].map((q) => { const e = document.querySelector(q); const r = e.getBoundingClientRect(); return { q, l: r.left, t: r.top, r: r.right, b: r.bottom, shown: r.width > 0 && getComputedStyle(e).display !== 'none' }; }));
  ok(t1 && boxes.every((b) => !b.shown || t1.r <= b.l + 0.5 || t1.l >= b.r - 0.5 || t1.b <= b.t + 0.5 || t1.t >= b.b - 0.5) && t1.l >= 0 && t1.r <= dev.viewport.width, `知らせは、道具の列にも、画面を切り替える列にも重ならない（${t1 ? Math.round(t1.t) + '〜' + Math.round(t1.b) : '出ない'}）`);

  // 3. 押すと「海・湖」に替わり、なぞると本当に陸が消える
  await press(page.locator('#toast .toast-action')); await page.waitForTimeout(200);
  ok(await page.evaluate(() => T.tool()) === 'water' && !(await page.evaluate(() => T.toast())), '知らせの「「海・湖」にする」を押すと、その道具に替わる');
  await closeSheet();
  await stroke(land.x - 14, land.y, land.x + 14, land.y); await stroke(land.x + 14, land.y, land.x - 14, land.y);
  ok(await until(page, (l) => T.height(l.x, l.y) < 0, land), '「海・湖」でなぞった所は、陸でなくなる');
  await press(page.locator('.map-topbar button[title^="元に戻す"]')); await press(page.locator('.map-topbar button[title^="元に戻す"]'));
  ok(await until(page, (l) => T.height(l.x, l.y) > 0, land), '「元に戻す」で、陸に戻る');

  // 4. 続けて何度も知らせない（1分たつと、また知らせる）。道の上では「選択」を案内する
  await pick('erase'); await page.evaluate(() => T.hideToast());
  await stroke(land.x - 8, land.y, land.x + 8, land.y);
  ok(!(await page.evaluate(() => T.toast())), 'すぐにもう1度なぞっても、同じ知らせを続けて出さない');
  await later();
  await stroke(road.x - 6, road.y, road.x + 6, road.y);
  const t2 = await page.evaluate(() => T.toast());
  ok(t2 && t2.text === '道・川・文字は「消す」では消えません。「選択」で選んで削除します「選択」にする' && (await page.evaluate(() => T.map().lines.some((l) => l.id === 'road-t'))), '道を「消す」でなぞると、「選択」で消すことを知らせる（道はそのまま）');
  await press(page.locator('#toast .toast-action')); await page.waitForTimeout(200);
  ok(await page.evaluate(() => T.tool()) === 'select', '知らせの「「選択」にする」を押すと、その道具に替わる');
  const mid = await page.evaluate((r) => T.at(r.x, r.y), road);
  if (phone) await page.touchscreen.tap(mid.x, mid.y); else await page.mouse.click(mid.x, mid.y);
  await page.waitForTimeout(300);
  await page.evaluate(() => { const i = document.querySelector('.map-layout'); if (!i.classList.contains('sheet-open')) document.querySelector('.map-topbar button[title="パネルを表示/隠す"]').click(); });
  const del = page.locator('.map-inspector button', { hasText: /^削除$/ });
  await del.scrollIntoViewIfNeeded(); await press(del);
  ok(await until(page, () => !T.map().lines.some((l) => l.id === 'road-t')), '案内のとおり「選択」で道を押して「削除」を押すと、道が消える');

  // 5. 海の上・素材が消えたときは、知らせない
  await pick('erase'); await closeSheet(); await later();
  await stroke(20, 20, 40, 24);
  ok(!(await page.evaluate(() => T.toast())), '海の上をなぞっても、知らせは出ない');
  const wood = await page.evaluate(() => { // 陸の木や山が、いちばん集まっている所
    let best = null; T.map().stamps.forEach((s) => { if (T.height(s.x, s.y) <= 0) return; const n = T.near(s.x, s.y, 30); if (!best || n > best.n) best = { n, x: s.x, y: s.y }; }); return best;
  });
  await stroke(wood.x - 12, wood.y, wood.x + 12, wood.y);
  const less = await page.evaluate((w) => ({ n: T.map().stamps.length, t: T.toast() }), wood);
  ok(less.n < n0 && !less.t, `山や木は、「消す」で消える（${n0} → ${less.n}）。消えたときは、知らせを出さない`);

  // 6. 陸を海にしたあとに残った山や木も、「消す」で消える
  await pick('water'); await closeSheet();
  const rest = await page.evaluate((w) => { let best = null; T.map().stamps.forEach((s) => { if (T.height(s.x, s.y) <= 0 || Math.hypot(s.x - w.x, s.y - w.y) < 60) return; const n = T.near(s.x, s.y, 14); if (!best || n > best.n) best = { n, x: s.x, y: s.y }; }); return best; }, wood);
  await stroke(rest.x - 20, rest.y, rest.x + 20, rest.y); await stroke(rest.x + 20, rest.y, rest.x - 20, rest.y);
  const sunk = await until(page, (r) => T.height(r.x, r.y) < 0, rest);
  const left = await page.evaluate((r) => T.near(r.x, r.y, 14), rest);
  await pick('erase'); await stroke(rest.x - 14, rest.y, rest.x + 14, rest.y);
  const gone = await page.evaluate((r) => T.near(r.x, r.y, 14), rest);
  ok(sunk && left > 0 && gone === 0, `陸を海にしたあとに残った山や木（${left}）は、「消す」で消える`);

  // 7. 「詳細」の「ほかの物を消すとき」
  await page.evaluate(() => { T.hideToast(); const i = document.querySelector('.map-layout'); if (!i.classList.contains('sheet-open')) document.querySelector('.map-topbar button[title="パネルを表示/隠す"]').click(); });
  await page.waitForTimeout(250);
  if (phone && await page.locator('.sheet-grow').isVisible()) { await press(page.locator('.sheet-grow')); await page.waitForTimeout(250); }
  const rows = await page.evaluate(() => {
    const box = document.querySelector('.erase-ways'); const p = document.querySelector('.map-inspector').getBoundingClientRect();
    return { head: box.querySelector('p').textContent, rows: [...box.querySelectorAll('li')].map((l) => { const b = l.querySelector('button').getBoundingClientRect(); return { t: l.textContent, h: Math.round(b.height), in: b.left >= p.left && b.right <= p.right + 0.5 }; }) };
  });
  ok(rows.head === 'ほかの物を消すとき' && rows.rows.map((r) => r.t).join('／') === '陸海・湖でなぞる／海・湖陸でなぞる／道・川・文字など選択して削除／地面の色草原でなぞる' && rows.rows.every((r) => r.in && (!phone || r.h >= 44)), `「詳細」に、ほかの物の消し方が4つ並ぶ（ボタンの高さ ${rows.rows.map((r) => r.h)}）`);
  for (const [label, id] of [['海・湖でなぞる', 'water'], ['陸でなぞる', 'land'], ['選択して削除', 'select'], ['草原でなぞる', 'ground']]) {
    await pick('erase');
    await page.evaluate(() => { const i = document.querySelector('.map-layout'); if (!i.classList.contains('sheet-open')) document.querySelector('.map-topbar button[title="パネルを表示/隠す"]').click(); });
    const b = page.locator('.erase-ways button', { hasText: new RegExp('^' + label + '$') });
    await b.scrollIntoViewIfNeeded(); await press(b); await page.waitForTimeout(150);
    const now = await page.evaluate(() => ({ tool: T.tool(), swatch: [...document.querySelectorAll('.map-inspector .swatch-btn.active')].map((x) => x.textContent).join() }));
    ok(now.tool === id && (id !== 'ground' || now.swatch === '草原'), `「${label}」を押すと、その道具に替わる${id === 'ground' ? '（「草原」が選ばれている）' : ''}`);
  }
  // 地図を離れると、知らせの場所は元に戻る
  await page.evaluate(() => Tsuzuri.App.navigate('ideas')); await page.waitForTimeout(150);
  ok(!(await page.evaluate(() => document.documentElement.classList.contains('on-map'))), 'ほかの画面へ移ると、知らせの場所は元に戻る');
  ok(errs.length === 0, 'エラーが出ていない' + (errs.length ? '：' + errs.slice(0, 3).join(' / ') : ''));
  await ctx.close();
}

/** 字の濃さ：案内・「詳細」の説明・消し方の一覧 */
async function faint(browser, theme) {
  const { ctx, page } = await setup(browser, { viewport: { width: 1280, height: 820 } }, theme);
  await page.locator('.map-tool[data-tool="erase"]').click(); await page.waitForTimeout(400);
  const low = await page.evaluate(() => {
    const cv = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
    const rgba = (c) => { cv.clearRect(0, 0, 1, 1); cv.fillStyle = c; cv.fillRect(0, 0, 1, 1); const d = cv.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], d[3] / 255]; };
    const over = (a, b) => [0, 1, 2].map((i) => a[i] * a[3] + b[i] * (1 - a[3])).concat(1);
    const lum = (c) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]); };
    const bad = [];
    document.querySelectorAll('.map-inspector .tool-hint, .erase-ways p, .erase-ways li > span, .erase-ways .btn, .map-hint').forEach((el) => {
      let bg = null; const stack = []; for (let e = el; e; e = e.parentElement) { const c = rgba(getComputedStyle(e).backgroundColor); if (c[3] > 0) stack.push(c); if (c[3] >= 0.999) break; }
      bg = stack.reverse().reduce((b, c) => over(c, b), [255, 255, 255, 1]);
      const fg = over(rgba(getComputedStyle(el).color), bg); const [a, b] = [lum(fg), lum(bg)]; const r = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
      if (r < 4.5) bad.push(`${el.className || el.tagName} ${r.toFixed(2)}`);
    });
    return bad;
  });
  ok(low.length === 0, `${{ light: '明るい', dark: '暗い', sepia: 'セピア' }[theme]}色でも、説明の字が読みやすい濃さ${low.length ? '：' + low.join(' / ') : ''}`);
  await ctx.close();
}

(async () => {
  const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
  await run(browser, '■ パソコン', { viewport: { width: 1280, height: 820 } });
  await run(browser, '■ スマートフォン（縦）', { viewport: { width: 412, height: 860 }, isMobile: true, hasTouch: true });
  await run(browser, '■ 小さなスマートフォン', { viewport: { width: 320, height: 640 }, isMobile: true, hasTouch: true });
  await run(browser, '■ 横にしたスマートフォン', { viewport: { width: 780, height: 360 }, isMobile: true, hasTouch: true });
  await run(browser, '■ タブレット（縦）', { viewport: { width: 820, height: 1100 }, isMobile: true, hasTouch: true });
  console.log('■ 字の濃さ');
  for (const t of ['light', 'dark', 'sepia']) await faint(browser, t);
  await browser.close();
  console.log(ng ? `\n失敗 ${ng} 件` : '\nすべて成功');
  process.exit(ng ? 1 : 0);
})();
