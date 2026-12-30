// 地図の「領域」（国や領地の範囲）を、画面を動かして確かめる。計算だけの確かめは tests/areas.test.js
//   python3 -m http.server 8765 &   （リポジトリ直下で） のあとに  node tests/e2e-nations.js
//   E2E_ONLY=see,edit で、その組だけを動かす（see, edit, make, over, era, old, tip, side）
// ・新しい地図は、はじめから国の範囲が色で分かる。国の中か名前を押すと、その範囲が光る。見ているだけでは、地図は何も変わらない
// ・広げる・けずる・分ける・まとめる・なくす・新しく作る。どれも、元に戻すと、すっかり元どおりになる
// ・国の上に重ねた領域・生き物のすみか・ほかの時代の国には、手を出さない
// ・前に作った地図は、塗り方も中身も、そのまま
const { chromium } = require('playwright');
const BASE = process.env.BASE_URL || 'http://127.0.0.1:8765/index.html';
const ONLY = (process.env.E2E_ONLY || '').split(',').filter(Boolean);
const PC = { viewport: { width: 1280, height: 800 } };
const PHONE = { viewport: { width: 360, height: 740 }, isMobile: true, hasTouch: true };
const SIDE = { viewport: { width: 740, height: 336 }, isMobile: true, hasTouch: true };
let ng = 0;
const ok = (c, m) => { if (!c) ng++; console.log((c ? '  ✓ ' : '  ✗ ') + m); };
const LAND = { preset: 'continent', size: 'm', seed: 5, countries: true, towns: true, names: true };

/**
 * 作品を1つ作って、地図の画面を開く。
 * o.maps：空想の地図（newMap に渡すもの）／ o.kind：'sample'＝サンプル作品、'over'＝国の上に領域を重ねた地図、'old'＝前の版で作った地図（塗り方を決めていない）／ o.keys：はじめから入れておく設定
 */
async function setup(browser, dev, o) {
  o = o || {};
  const ctx = await browser.newContext(Object.assign({ serviceWorkers: 'block', locale: 'ja-JP', timezoneId: 'Asia/Tokyo' }, dev || PHONE));
  await ctx.addInitScript((seed) => {
    if (!/^http/.test(location.protocol)) return;
    try {
      Object.entries(Object.assign({ tourAutoStarted: 'true', tourOffered: 'true', renameNoticed: 'true', tipsOff: 'true', tutorialVer: '4', newsSeen: '"2999-01-01"' }, seed)).forEach(([k, v]) => { if (v !== null && localStorage.getItem('tsuzuri.' + k) === null) localStorage.setItem('tsuzuri.' + k, v); });
    } catch (e) { /* なし */ }
  }, o.keys || {});
  await ctx.route((u) => /^https?:$/.test(u.protocol) && !/^(127\.0\.0\.1|localhost)$/.test(u.hostname), (r) => r.abort());
  const page = await ctx.newPage(); const errs = []; page.on('pageerror', (e) => errs.push(e.message));
  const phone = !!(dev || PHONE).hasTouch;
  const started = () => page.waitForFunction(() => window.Tsuzuri && Tsuzuri.App && Tsuzuri.App.openProject && !document.getElementById('boot') && (Tsuzuri.App.project || document.querySelector('.home-feedback')));
  await page.goto(BASE); await started();
  await page.evaluate(async ({ maps, kind }) => {
    const T = Tsuzuri; const S = T.Store; let p;
    if (kind === 'sample') p = T.Sample.create();
    else {
      p = S.newProject('領域の確かめ'); p.maps = (maps || []).map((q) => T.MapEngine.newMap('試しの地図', q)); p.maps.forEach((m) => { if (m.areas.length && kind !== 'old') m.style.areaStyle = 'fill'; });
      if (kind === 'over') { const m = p.maps[0]; const l = m.labels.find((x) => x.id === m.areas[0].nameLabel); m.areas.push({ id: 'ov1', points: Array.from({ length: 24 }, (_, i) => [l.x + Math.cos(i / 24 * 6.283) * 70, l.y + 40 + Math.sin(i / 24 * 6.283) * 50]), color: '#2a9d8f', opacity: 0.4, name: '交易の範囲', land: true }); }
    }
    S.normalize(p); await S.saveProject(p); await T.App.openProject(p.id, 'map');
  }, { maps: o.maps, kind: o.kind });
  const tools = () => page.evaluate(() => {
    const T = Tsuzuri; window.cur = () => T.Views.map.current();
    window.tab = () => { const m = cur(); return T.Areas.table(m, T.MapEngine.decodeHeights(m.height, m.gw * m.gh)); };
    window.cells = () => { const t = tab(); const n = T.Areas.counts(t); return Object.fromEntries(t.list.map((g, i) => [g.name || g.key, n[i]])); };
    window.shape = () => JSON.stringify([cur().areas, cur().lines, cur().labels, cur().stamps]);
    window.look = (key) => JSON.stringify(cur().areas.filter((a) => (a.group || a.id) === key));
  });
  await tools();
  const cdp = phone ? await ctx.newCDPSession(page) : null;
  const t = {
    ctx, page, errs, phone, started, tools,
    /** 地図が描き終わるまで */
    drawn: async () => { await page.waitForSelector('.map-stage canvas'); await page.waitForFunction(() => { const q = document.querySelector('.map-progress'); return (!q || q.hidden) && !Tsuzuri.Views.map.nation().paint; }, null, { timeout: 20000 }); await page.waitForTimeout(300); },
    press: async (sel) => { const l = typeof sel === 'string' ? page.locator(sel).first() : sel.first(); await l.scrollIntoViewIfNeeded(); if (phone) await l.tap(); else await l.click(); await page.waitForTimeout(300); },
    tap: async (q) => { if (phone) await page.touchscreen.tap(q[0], q[1]); else await page.mouse.click(q[0], q[1]); await page.waitForTimeout(380); },
    /** 地図の座標 → 画面の座標（離れた2つの素材の、置いた点の画面での場所から） */
    at: (x, y) => page.evaluate(([a, b]) => { const V = Tsuzuri.Views.map; const s = V.current().stamps.filter((q) => V.stampRect(q.id)); let far = s[1]; for (const q of s) if (Math.hypot(q.x - s[0].x, q.y - s[0].y) > Math.hypot(far.x - s[0].x, far.y - s[0].y)) far = q; const p = V.stampRect(s[0].id); const r = V.stampRect(far.id); const k = Math.hypot(r.cx - p.cx, r.cy - p.cy) / Math.hypot(far.x - s[0].x, far.y - s[0].y); return [p.cx + (a - s[0].x) * k, p.cy + (b - s[0].y) * k]; }, [x, y]),
    /** 画面の点の並びを、指かマウスでなぞる */
    drag: async (pts, hold) => {
      const P = (q) => [{ x: q[0], y: q[1] }]; const send = (type, l) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: l });
      if (phone) { await send('touchStart', P(pts[0])); for (const q of pts.slice(1)) { await send('touchMove', P(q)); await page.waitForTimeout(14); } if (hold) await hold(); await send('touchEnd', []); } else { await page.mouse.move(...pts[0]); await page.mouse.down(); for (const q of pts.slice(1)) { await page.mouse.move(...q); await page.waitForTimeout(12); } if (hold) await hold(); await page.mouse.up(); }
      await page.waitForTimeout(120); await t.drawn();
    },
    line: (a, b, n = 14) => Array.from({ length: n + 1 }, (_, i) => [a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n]),
    cells: () => page.evaluate(() => cells()), shape: () => page.evaluate(() => shape()), nation: () => page.evaluate(() => Tsuzuri.Views.map.nation()),
    title: () => page.evaluate(() => (document.querySelector('.nat-title strong') || {}).textContent || ''),
    undo: async () => { await t.press('.map-topbar button[title^="元に戻す"]'); await t.drawn(); },
    openTab: async (id) => { await t.press('.map-topbar .map-set'); await t.press(`.insp-tabs .tab[data-tab="${id}"]`); },
    say: () => page.evaluate(() => { const e = document.querySelector('#toast'); return e && e.classList.contains('show') ? e.textContent : ''; }),
    /** いちばん大きい国 a と、となりの国 b の、境の真ん中あたり。a の奥（deep） */
    border: () => page.evaluate(() => {
      const A = Tsuzuri.Areas; const t = tab(); const cn = A.counts(t); const r = cn.indexOf(Math.max(...cn)); const L = (x, y) => (t.land[y * t.w + x] === 1 ? t.lab[y * t.w + x] : -9); let best = null;
      for (const nb of A.neighbors(t, r)) for (let y = 8; y < t.h - 8; y++) for (let x = 30; x < t.w - 30; x++) for (const s of [1, -1]) {
        if (L(x, y) !== r || L(x + s, y) !== nb) continue; let n = 0; for (let j = -6; j <= 6; j += 3) for (let i = 2; i <= 26; i += 2) { if (L(x - s * i, y + j) === r) n++; if (L(x + s * (1 + i), y + j) === nb) n++; }
        const v = n - Math.abs(y - t.h / 2) * 0.1 - Math.abs(x - t.w / 2) * 0.05; if (!best || v > best.v) best = { v, s, x: x * t.px, y: y * t.px, a: t.list[r].name, b: t.list[nb].name, key: t.list[r].key, keyB: t.list[nb].key };
      }
      let deep = null; for (let y = 6; y < t.h - 6; y += 2) for (let x = 6; x < t.w - 6; x += 2) { if (L(x, y) !== r) continue; let R = 0; for (; R < 40; R += 2) { let all = true; for (let i = 0; i < 16; i++) { const a = i / 16 * 6.283; const X = Math.round(x + Math.cos(a) * (R + 2)); const Y = Math.round(y + Math.sin(a) * (R + 2)); if (X < 0 || Y < 0 || X >= t.w || Y >= t.h || L(X, Y) !== r) { all = false; break; } } if (!all) break; } if (!deep || R > deep.R) deep = { R, x: x * t.px, y: y * t.px }; }
      return Object.assign(best, { deep: { x: deep.x, y: deep.y, r: deep.R * t.px } });
    }),
    /** 国 key の中で、町や名前の文字がなく、地図が見えている所（画面の座標）。near に近い所から選ぶ */
    free: async (key, near) => {
      const l = await page.evaluate(([k, q, finger]) => { const t = tab(); const r = t.list.findIndex((g) => g.key === k); const V = Tsuzuri.Views.map; const o = []; for (let y = 4; y < t.h - 4; y += 3) for (let x = 4; x < t.w - 4; x += 3) { let all = true; for (let i = 0; i < 9 && all; i++) { const j = (y + (Math.floor(i / 3) - 1) * 4) * t.w + x + (i % 3 - 1) * 4; all = t.lab[j] === r && t.land[j] === 1; } if (all) o.push([x * t.px, y * t.px]); } o.sort((a, b) => Math.hypot(a[0] - q[0], a[1] - q[1]) - Math.hypot(b[0] - q[0], b[1] - q[1])); return o.filter(([x, y]) => { const h = V.hitAt(x, y, finger); return h && h.k === 'area'; }).slice(0, 40); }, [key, near, phone]);
      for (const q of l) { const v = await t.at(...q); if (await page.evaluate(([x, y]) => { const e = document.elementFromPoint(x, y); return !!e && e.tagName === 'CANVAS'; }, v)) return { map: q, at: v }; }
      throw new Error('国の中に、何もない所が見つからない');
    },
    /** 低い「詳細」を閉じる（スマートフォン） */
    shut: async () => { const x = page.locator('.map-inspector button[title="パネルを閉じる"]'); if (phone && await x.isVisible()) await t.press(x); },
    done: async (who) => { const l = [!errs.length, (who ? who + '：' : '') + 'エラーなし ' + errs.join(' / ')]; await ctx.close(); return l; },
  };
  if (o.maps || o.kind) await t.drawn();
  return t;
}
const brief = (e) => (e.stack || e.message).replace(/\u001b\[\d+m/g, '').split('\n').map((l) => l.trim()).filter(Boolean).filter((l, i) => i < 6 || /e2e-nations/.test(l)).join(' ｜ ');
/** 同じ確かめを、スマートフォンとパソコンで並べて行う */
const both = async (browser, o, run) => {
  const all = await Promise.all([[PHONE, 'スマートフォン'], [PC, 'パソコン']].map(async ([dev, who]) => { const say = []; const t = await setup(browser, dev, o); try { await run(t, (c, m) => { say.push([c, who + '：' + m]); return c; }); } catch (e) { say.push([false, who + '：途中で止まった ' + brief(e)]); } say.push(await t.done(who)); return say; }));
  all.flat().forEach(([c, m]) => ok(c, m));
};

const T = {
  async see(browser) {
    console.log('■ 新しい地図で、国の範囲を見る');
    await both(browser, {}, async (t, o) => {
      const { page, press } = t;
      // 画面から、国のある地図を作る
      await press('.map-empty-btns .btn-primary'); await page.waitForSelector('.gen-kind'); const c = page.locator('.modal label.check', { hasText: '国に分ける' }).locator('input'); if (!(await c.isChecked())) await press(page.locator('.modal label.check', { hasText: '国に分ける' })); await page.locator('.modal .field', { hasText: 'シード' }).locator('input').fill(t.phone ? '4321' : '1234'); await press('.modal-footer .btn-primary'); await page.waitForSelector('.modal', { state: 'detached', timeout: 60000 }); await t.drawn();
      const m = await page.evaluate(() => ({ look: cur().style.areaStyle, n: new Set(cur().areas.map((a) => a.group)).size })); o(m.look === 'fill' && m.n > 2, `新しい地図は、はじめから国の中まで色が付く（${m.n}か国）`); await page.waitForTimeout(200);
      const s0 = await t.shape(); const st0 = await page.evaluate(() => JSON.stringify(cur().style)); const b = await t.border();
      // 国の中を押す。画面が変わるのは、その国の外（暗くなる）と、ふち（光る）
      const bright = () => page.evaluate((key) => {
        // 国の中・外の陸の、画面の明るさの平均（それぞれ200か所ほど）
        const V = Tsuzuri.Views.map; const l = V.current().stamps.filter((q) => V.stampRect(q.id)); let far = l[1]; for (const q of l) if (Math.hypot(q.x - l[0].x, q.y - l[0].y) > Math.hypot(far.x - l[0].x, far.y - l[0].y)) far = q; const p = V.stampRect(l[0].id); const e = V.stampRect(far.id); const k = Math.hypot(e.cx - p.cx, e.cy - p.cy) / Math.hypot(far.x - l[0].x, far.y - l[0].y);
        const tb = tab(); const r = tb.list.findIndex((g) => g.key === key); const cv = document.querySelector('.map-stage canvas'); const cr = cv.getBoundingClientRect(); const d = cv.width / cr.width; const g = cv.getContext('2d'); const sum = [[0, 0], [0, 0]]; const step = Math.ceil(Math.sqrt(tb.w * tb.h / 1500));
        for (let y = 2; y < tb.h; y += step) for (let x = 2; x < tb.w; x += step) { const i = y * tb.w + x; if (tb.land[i] !== 1 || tb.lab[i] < 0) continue; const X = p.cx + (x * tb.px - l[0].x) * k; const Y = p.cy + (y * tb.px - l[0].y) * k; const at = document.elementFromPoint(X, Y); if (at !== cv) continue; const c = g.getImageData(Math.round((X - cr.left) * d), Math.round((Y - cr.top) * d), 1, 1).data; const w = tb.lab[i] === r ? 0 : 1; sum[w][0] += c[0] + c[1] + c[2]; sum[w][1]++; }
        return [Math.round(sum[0][0] / sum[0][1] / 3), Math.round(sum[1][0] / sum[1][1] / 3), sum[0][1], sum[1][1]];
      }, b.key);
      const spot = await t.free(b.key, [b.x - b.s * 40, b.y]); const v0 = await bright();
      await t.tap(spot.at); o((await t.nation()).lit === b.key && await t.title() === b.a, `国の中を押すと、その国が選ばれる（${b.a}）`);
      const v1 = await bright(); o(v1[0] > v0[0] - 8 && v1[1] < v0[1] * 0.8 && v0[2] > 20, `その国は暗くならず（ふちが白く光る）、ほかの国は暗くなる（中 ${v0[0]}→${v1[0]}・外 ${v0[1]}→${v1[1]}）`);
      const lit = await page.locator('.nat-lit').first().textContent(); o(/光っている所が範囲です/.test(lit) && /約.+km².*日本の約/.test(lit), '広さが出る：' + lit); o((await page.locator('.nat-tile').allTextContents()).join() === '広げる,けずる,分ける,まとめる', '直すボタンが出る');
      // 名前を押す
      await page.keyboard.press('Escape'); await page.waitForTimeout(200); o(!(await t.nation()).lit, 'Esc で、光が消える');
      const nm = await page.evaluate((k) => { const a = cur().areas.find((x) => x.group === k && x.nameLabel); const l = cur().labels.find((x) => x.id === a.nameLabel); return [l.x, l.y]; }, b.keyB); await t.shut(); await t.tap(await t.at(...nm)); o((await t.nation()).lit === b.keyB && await t.title() === b.b, `国の名前を押しても、範囲が光る（${b.b}）`);
      // 海・山脈・川などの名前は、真ん中（字が偶数だと、字と字のすき間）を押しても選べる
      const names = await page.evaluate(() => { const V = Tsuzuri.Views.map; const l = cur().labels; return { n: l.length, even: l.filter((q) => q.style !== 'region' && Array.from(q.text).length % 2 === 0).length, miss: l.filter((q) => { const h = V.hitAt(q.x, q.y, true); return !h || h.k !== 'label'; }).map((q) => q.text) }; }); o(names.even > 0 && !names.miss.length, `どの名前も、真ん中を押すと選べる（${names.n}・字が偶数 ${names.even}）` + names.miss.join('・'));
      // 一覧
      await press('.nat-back'); const rows = await page.locator('.nat-row .nat-name').allTextContents(); const km = (await page.locator('.nat-row .nat-km').allTextContents()).map((x) => parseFloat(x.replace(/[^\d.万億]/g, '')) * (/億/.test(x) ? 1e8 : /万/.test(x) ? 1e4 : 1)); o(rows.length === m.n && km.every((v, i) => v > 0 && (!i || v <= km[i - 1])), `一覧に、国が大きい順にならぶ（${rows.length}・${Math.round(km[0])}〜${Math.round(km[km.length - 1])} km²）`);
      const third = rows[2]; await press(page.locator('.nat-row').nth(2)); await page.waitForTimeout(400); o(await t.title() === third && !!(await t.nation()).lit, `一覧から選んでも光る（${third}）`);
      const vis = await page.evaluate(() => { const V = Tsuzuri.Views.map; const k = V.nation().lit; const l = cur().labels.find((x) => x.group === k); return [l.x, l.y]; }); const vq = await t.at(...vis); const free = await page.evaluate(([X, Y]) => { const e = document.elementFromPoint(X, Y); return !!e && e.tagName === 'CANVAS'; }, vq); o(free, '選んだ国が、「詳細」にかくれていない');
      // 地図の設定・タブ・塗り方
      await t.openTab('nation'); const set = page.locator('.map-topbar .map-set'); o(await set.isVisible() && /地図の設定/.test(await set.textContent()), '上の段に「地図の設定」が、名前つきで見えている');
      o((await page.locator('.insp-tabs .tab').allTextContents()).join() === '国・領域,地名,地図の設定', '「詳細」は、3つに分かれている');
      o(await t.shape() === s0 && await page.evaluate(() => JSON.stringify(cur().style)) === st0, '見ているだけでは、地図は何も変わらない');
      await press('.nat-pick[data-look="edge"]'); await t.drawn(); o(await page.evaluate(() => cur().style.areaStyle) === 'edge' && await page.locator('.nat-pick[data-look="edge"]').getAttribute('aria-pressed') === 'true', '「ふちだけ塗る」に替えられる'); await t.undo(); o(await page.evaluate(() => JSON.stringify(cur().style)) === st0, '元に戻せる');
      // はじめての説明は、「わかった」を押すまで
      await t.shut(); await press('.map-tool[data-tool="area"]'); o(await page.locator('.nat-intro').count() === 1 && /国や領地の範囲/.test(await page.locator('.nat-intro').textContent()), '道具「領域」を初めて開くと、短い説明が出る'); await press('.nat-intro button'); o(!(await page.locator('.nat-intro').count()), '「わかった」で消える');
      await page.evaluate(() => Tsuzuri.App.saveNow()); await page.reload(); await t.started(); await t.tools(); await t.drawn(); await press('.map-tool[data-tool="area"]'); o(!(await page.locator('.nat-intro').count()) && await page.locator('.nat-mode').count() === 4, '開き直しても、もう出ない'); o(await page.evaluate(() => cur().style.areaStyle) === 'fill' && await t.shape() === s0, '塗り方も国も、残っている');
    });
  },

  async edit(browser) {
    console.log('■ 国の範囲を直す');
    await both(browser, { maps: [LAND], keys: { 'map.areaIntro': 'true' } }, async (t, o) => {
      const { page, press } = t; const b = await t.border(); const n0 = await t.cells(); const s0 = await t.shape(); const near = (a, c, v = 0.01) => Math.abs(a - c) <= Math.max(16, c * v);
      await press('.map-tool[data-tool="area"]'); o(await page.locator('.nat-mode.active').getAttribute('data-mode') === 'grow', '国のある地図では、道具「領域」は「広げる」から始まる');
      // 広げる
      await t.drag(t.line(await t.at(b.x - b.s * 24, b.y), await t.at(b.x + b.s * 80, b.y - 20))); let n = await t.cells(); o(n[b.a] > n0[b.a] && n[b.b] < n0[b.b] && (await t.nation()).key === b.key, `広げる：なぞり始めた国が広がり、となりが減る（${b.a} ${n0[b.a]}→${n[b.a]}・${b.b} ${n0[b.b]}→${n[b.b]}）`);
      await t.undo(); o(await t.shape() === s0, '広げる：元に戻すと、すっかり元どおり');
      // けずる
      await press('.nat-mode[data-mode="cut"]'); await t.drag(t.line(await t.at(b.x - b.s * 50, b.y + 16), await t.at(b.x + b.s * 10, b.y + 16))); n = await t.cells(); o(n[b.a] < n0[b.a] && near(n[b.b], n0[b.b]), `けずる：その国だけが減る（${n0[b.a]}→${n[b.a]}）`); await t.undo(); o(await t.shape() === s0, 'けずる：元に戻すと、すっかり元どおり');
      // 分ける → 名前 → まとめる
      await press('.nat-mode[data-mode="split"]'); const box = await page.evaluate((k) => { const l = cur().areas.filter((a) => (a.group || a.id) === k).flatMap((a) => a.points); const xs = l.map((q) => q[0]); const ys = l.map((q) => q[1]); return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]; }, b.key); const my = (box[1] + box[3]) / 2;
      await t.drag(t.line(await t.at(box[0] - 5, my), await t.at(box[2] + 5, my + 10))); n = await t.cells(); o(n['新しい国'] > 0 && near(n[b.a] + n['新しい国'], n0[b.a]), `分ける：2つになる（${n[b.a]}＋${n['新しい国']}）`);
      const clash = await page.evaluate(() => { const e = document.querySelector('#toast'); const i = document.querySelector('.area-new'); if (!i) return '欄がない'; if (!e.classList.contains('show')) return ''; const a = e.getBoundingClientRect(); const r = i.getBoundingClientRect(); return a.bottom <= r.top + 1 || a.top >= r.bottom - 1 || a.right <= r.left || a.left >= r.right ? '' : '重なっている'; }); o(clash === '', '分けたあとの名前の欄に、知らせが重ならない ' + clash);
      await page.locator('.area-new input').first().fill('月の国'); await page.locator('.area-new input').first().press('Enter'); await page.waitForTimeout(250); const mt = await page.evaluate(() => { const a = cur().areas.find((x) => x.name === '月の国'); const l = a && cur().labels.find((x) => x.id === a.nameLabel); return l && l.text; }); o(mt === '月の国', '付けた名前が、地図の文字にもなる');
      await press('.nat-acts button:has-text("まとめる")'); await press(page.locator('.nat-chip', { hasText: b.a })); await t.drawn(); n = await t.cells(); o(near(n['月の国'], n0[b.a]) && !(b.a in n), `まとめる：1つの国になる（${n['月の国']}）`); o(await page.evaluate((x) => !cur().labels.some((l) => l.text === x), b.a), 'なくなった国の名前は、地図から消える');
      for (let i = 0; i < 3; i++) await t.undo(); o(await t.shape() === s0, 'まとめる・名前・分ける：3回元に戻すと、すっかり元どおり');
      await t.press('.map-topbar button[title^="やり直す"]'); await t.drawn(); o('新しい国' in await t.cells(), 'やり直すと、もう一度分かれる'); await t.undo();
      // なくす
      await press('.map-tool[data-tool="select"]'); await t.shut(); await t.tap((await t.free(b.key, [b.deep.x, b.deep.y])).at); await press('.map-inspector button:has-text("この国をなくす")'); await t.drawn(); n = await t.cells(); const say = await t.say(); o(!(b.a in n) && near(n[b.b], n0[b.b]) && say.includes(b.a), 'この国をなくす：' + say); const st = await page.evaluate(() => cur().stamps.length); o(st > 500, '町や山は残る'); await t.undo(); o(await t.shape() === s0, 'なくす：元に戻すと、すっかり元どおり');
      // 寄って見ているとき
      await press('.map-tool[data-tool="area"]'); await press('.nat-mode[data-mode="grow"]'); const z = await t.at(b.x, b.y); if (t.phone) { const cdp = await t.ctx.newCDPSession(page); const two = (r) => [{ x: z[0] - r, y: z[1], id: 0 }, { x: z[0] + r, y: z[1], id: 1 }]; await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: two(18) }); for (let r = 18; r <= 90; r += 6) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: two(r) }); await page.waitForTimeout(16); } await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); } else { await page.mouse.move(...z); for (let i = 0; i < 8; i++) { await page.mouse.wheel(0, -120); await page.waitForTimeout(40); } }
      await page.waitForTimeout(600); o(await t.shape() === s0, '2本の指（ホイール）で大きくしても、範囲は変わらない'); await t.tap(await t.at(b.x - b.s * 12, b.y)); const c0 = await t.at(b.x - b.s * 12, b.y); await t.drag(t.line(c0, [c0[0] + b.s * 90, c0[1] - 30])); n = await t.cells(); o(n[b.b] < n0[b.b], `寄って見ているときも、広げられる（${b.b} ${n0[b.b]}→${n[b.b]}）`); await t.undo(); o(await t.shape() === s0, '元に戻せる');
    });
  },

  async make(browser) {
    console.log('■ 国を作る（国のない地図から）');
    await both(browser, { maps: [{ preset: 'island', size: 's', seed: 5, towns: true, names: true }], keys: { 'map.areaIntro': 'true' } }, async (t, o) => {
      const { page, press } = t; const land = await page.evaluate(() => { const E = Tsuzuri.MapEngine; const m = cur(); const H = E.decodeHeights(m.height, m.gw * m.gh); let b = null; for (let y = 12; y < m.gh - 12; y += 2) for (let x = 12; x < m.gw - 12; x += 2) { let r = 0; for (; r < 40; r++) { let all = true; for (let i = 0; i < 12; i++) { const X = Math.round(x + Math.cos(i / 12 * 6.283) * r); const Y = Math.round(y + Math.sin(i / 12 * 6.283) * r); if (X < 0 || Y < 0 || X >= m.gw || Y >= m.gh || H[Y * m.gw + X] <= 0) { all = false; break; } } if (!all) break; } if (!b || r > b.r) b = { r, x: x * m.cell, y: y * m.cell }; } return { x: b.x, y: b.y, r: b.r * m.cell }; });
      const ring = async (dx, dy, r) => { const l = []; for (let i = 0; i <= 20; i++) { const a = i / 20 * Math.PI * 1.96; l.push(await t.at(land.x + dx + Math.cos(a) * r, land.y + dy + Math.sin(a) * r * 0.8)); } return l; };
      await t.openTab('nation'); o(/まだ国や領域がありません/.test(await page.locator('.map-inspector').textContent()) && await page.locator('.map-inspector button:has-text("自動で国に分ける")').isVisible(), '国がないときは、作り方のボタンが出る');
      await press('.map-inspector button:has-text("新しく作る")'); o(await page.locator('.nat-mode.active').getAttribute('data-mode') === 'new', '「新しく作る」で、囲んで描く道具になる'); if (t.phone) await page.waitForTimeout(300);
      await t.drag(await ring(0, 0, land.r * 0.7)); o(await page.evaluate(() => cur().areas.length) === 1 && await page.locator('.area-new input').count() === 1 && await page.evaluate(() => cur().style.areaStyle) === 'fill', '囲むと、国ができて、名前の欄が出る。中まで色が付く');
      await page.locator('.area-new input').first().fill('陽の国'); await page.locator('.area-new input').first().press('Enter'); await page.waitForTimeout(250); o(await page.evaluate(() => Tsuzuri.People.countries(Tsuzuri.App.project).some((c) => c.name === '陽の国')), '付けた名前が、人物の「国籍」にも出る'); const s1 = await t.shape();
      // 国の上に、もう1つ
      if (await page.locator('.nat-mode.active').getAttribute('data-mode') !== 'new') await press('.nat-mode[data-mode="new"]'); await t.drag(await ring(0, 0, land.r * 0.3)); o(await page.locator('.area-new-cut button').count() === 2, '国の上に描くと、「独立した国にする」「重ねたままにする」が出る'); const n1 = await t.cells(); await press(page.locator('.area-new-cut button', { hasText: '独立' })); await t.drawn(); const n2 = await t.cells(); o(n2['陽の国'] < n1['陽の国'] && Object.keys(n2).length === 2, `独立した国にすると、下の国がその分へる（${n1['陽の国']}→${n2['陽の国']}）`);
      await t.tap(await t.at(land.x, land.y)); await press('.map-tool[data-tool="select"]'); await t.shut(); const hit = await page.evaluate(([x, y]) => { const t1 = Tsuzuri.Areas.at(tab(), x, y); return t1 && t1.key; }, [land.x, land.y]); const big = await page.evaluate(() => { const a = cur().areas.find((x) => x.name === '陽の国'); return a.group || a.id; }); o(hit && hit !== big, '中の国の所は、中の国として選べる');
      await t.undo(); await t.undo(); o(await t.shape() === s1, '2回元に戻すと、描く前に戻る');
      // 自動で分ける（自分で描いた国は、そのまま）
      await t.openTab('nation'); await press('.map-inspector button:has-text("自動で国に分ける")'); await page.waitForSelector('.modal'); await page.waitForTimeout(500); await press('.modal-footer .btn-primary'); await page.waitForSelector('.modal', { state: 'detached' }); await t.drawn(); const na = await page.evaluate(() => [cur().areas.filter((a) => a.gen === 'country').length, cur().areas.some((a) => a.name === '陽の国')]); o(na[0] >= 2 && na[1], `自動で国に分けても、自分で描いた国は残る（自動 ${na[0]}）`);
    });
  },

  async over(browser) {
    console.log('■ 生き物のすみか・国の上に重ねた領域');
    { const t = await setup(browser, PHONE, { kind: 'sample', keys: { 'map.areaIntro': 'true' } }); const { page, press } = t;
      await t.openTab('nation'); await press('.nat-row'); const h = await page.evaluate(() => { const a = cur().areas.find((x) => x.creature); const xs = a.points.map((q) => q[0]); const ys = a.points.map((q) => q[1]); return { key: a.group || a.id, creature: a.creature, x: (Math.min(...xs) + Math.max(...xs)) / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2, x1: Math.max(...xs) }; }); ok((await t.nation()).lit === h.key, 'すみかも、一覧から選ぶと光る：' + await t.title()); await press('.nat-tile'); const s0 = await t.shape(); await t.drag(t.line(await t.at(h.x, h.y), await t.at(h.x1 + 60, h.y)));
      const q = await page.evaluate(() => { const l = cur().areas.filter((x) => x.creature); return [Math.max(...l.flatMap((a) => a.points.map((p) => p[0]))), l.every((a) => a.creature === l[0].creature) && l[0].creature]; }); ok(q[0] > h.x1 + 30 && q[1] === h.creature, `すみかを広げられる。生き物はそのまま（右の端 ${Math.round(h.x1)}→${Math.round(q[0])}）`); await t.undo(); ok(await t.shape() === s0, '元に戻すと、すっかり元どおり'); ok(...await t.done('すみか')); }
    { const t = await setup(browser, PC, { maps: [LAND], kind: 'over', keys: { 'map.areaIntro': 'true' } }); const { page, press } = t; const n0 = JSON.stringify(await t.cells()); await t.openTab('nation'); await press(page.locator('.nat-row', { hasText: '交易の範囲' })); ok(await t.title() === '交易の範囲' && !(await page.locator('.nat-tile', { hasText: 'まとめる' }).count()), '重ねた領域では、「まとめる」を出さない');
      const ov = await page.evaluate(() => { const a = cur().areas.find((x) => x.id === 'ov1'); const xs = a.points.map((q) => q[0]); const ys = a.points.map((q) => q[1]); return { x: (Math.min(...xs) + Math.max(...xs)) / 2, x1: Math.max(...xs), y: (Math.min(...ys) + Math.max(...ys)) / 2 }; }); const l0 = await page.evaluate(() => look('ov1')); await press('.nat-tile'); await t.drag(t.line(await t.at(ov.x, ov.y), await t.at(ov.x1 + 70, ov.y))); ok(await page.evaluate(() => look('ov1')) !== l0 && JSON.stringify(await t.cells()) === n0, '重ねた領域だけが広がり、下の国は変わらない'); await t.undo(); ok(await page.evaluate(() => look('ov1')) === l0, '元に戻せる'); ok(...await t.done('重ねた領域')); }
  },

  async era(browser) {
    console.log('■ 名前の文字を動かす・時代をしぼる');
    await both(browser, { maps: [LAND], keys: { 'map.areaIntro': 'true' } }, async (t, o) => {
      const { page, press } = t; const lb = await page.evaluate(() => { const a = cur().areas[0]; const l = cur().labels.find((x) => x.id === a.nameLabel); return { id: l.id, x: l.x, y: l.y, key: a.group }; });
      await t.tap(await t.at(lb.x, lb.y)); const s = await page.evaluate(() => JSON.stringify([cur().areas, cur().lines])); const q = await t.at(lb.x, lb.y); await t.drag(t.line(q, [q[0] + 26, q[1] + 14])); const l2 = await page.evaluate((id) => { const l = cur().labels.find((x) => x.id === id); return [l.x, l.y]; }, lb.id); o(Math.hypot(l2[0] - lb.x, l2[1] - lb.y) > 8 && await page.evaluate(() => JSON.stringify([cur().areas, cur().lines])) === s && (await t.nation()).lit === lb.key, '範囲が光ったまま、名前の文字だけを動かせる');
      // 2番目に大きい国を「300年から」にして、250年を見る
      await t.openTab('nation'); await press(page.locator('.nat-row').nth(1)); await press('.life-pane summary'); await page.locator('.life-pane input').first().fill('王国暦300年'); await page.waitForTimeout(450); await t.openTab('map'); const y = page.locator('.era-pane input[type=text]'); await y.scrollIntoViewIfNeeded(); await y.fill('王国暦250年'); await y.press('Enter'); await page.waitForTimeout(300); await t.drawn();
      const hid = await page.evaluate(() => { const a = cur().areas.find((x) => x.from); const l = cur().labels.find((z) => z.id === a.nameLabel); return { name: a.name, key: a.group, both: l.from === a.from, x: l.x, y: l.y, json: look(a.group), n: new Set(cur().areas.map((b) => b.name)).size }; }); await press('.insp-tabs .tab[data-tab="nation"]'); const rows = await page.locator('.nat-row .nat-name').allTextContents(); o(hid.both && !rows.includes(hid.name) && rows.length === hid.n - 1, `その時代にない国（${hid.name}）は、一覧に出ない`);
      if (t.phone) await press('.map-inspector button[title="パネルを閉じる"]'); await t.tap(await t.at(hid.x, hid.y)); o((await t.nation()).lit !== hid.key, 'その国のあった所を押しても、選ばれない'); await page.keyboard.press('Escape'); await press('.map-tool[data-tool="area"]');
      const e = await page.evaluate((key) => { const t1 = tab(); const hi = t1.list.findIndex((g) => g.key === key); let best = null; for (let yy = 6; yy < t1.h - 6; yy++) for (let x = 20; x < t1.w - 20; x++) for (const s1 of [1, -1]) { const k = yy * t1.w + x; const a = t1.lab[k]; if (t1.land[k] !== 1 || a < 0 || a === hi || t1.lab[k + s1] !== hi || t1.land[k + s1] !== 1) continue; let n = 0; for (let i = 2; i < 18; i++) { if (t1.lab[k - s1 * i] === a) n++; if (t1.lab[k + s1 * (1 + i)] === hi) n++; } if (!best || n > best.n) best = { n, s: s1, x: x * t1.px, y: yy * t1.px, name: t1.list[a].name, key: t1.list[a].key }; } return best; }, hid.key);
      const l0 = await page.evaluate((k) => look(k), e.key); await t.drag(t.line(await t.at(e.x - e.s * 24, e.y), await t.at(e.x + e.s * 60, e.y))); o(await page.evaluate((k) => look(k), hid.key) === hid.json && await page.evaluate((k) => look(k), e.key) !== l0, `となりの国（${e.name}）を広げても、かくれている国の形は変わらない`); await t.undo(); o(await page.evaluate((k) => look(k), e.key) === l0, '元に戻せる');
    });
  },

  async old(browser) {
    console.log('■ 前に作った地図・前の道具の設定');
    const t = await setup(browser, PHONE, { maps: [Object.assign({ palette: 'teal' }, LAND)], kind: 'old', keys: { 'map.areaIntro': 'true', mapPref: JSON.stringify({ tool: 'pan', area: { color: '#c1666b', opacity: 0.3 } }) } }); const { page, press } = t;
    const s0 = await page.evaluate(() => JSON.stringify(cur())); ok(await page.evaluate(() => !cur().style.areaStyle), '前に作った地図の塗り方は、変えない'); await t.openTab('nation'); ok(await page.locator('.nat-pick[data-look="edge"]').getAttribute('aria-pressed') === 'true', '「ふちだけ塗る」のままだと、画面で分かる'); await press('.nat-row'); await page.waitForTimeout(300); ok(!!(await t.nation()).lit, '前の地図でも、国を選ぶと光る');
    await page.evaluate(() => Tsuzuri.App.saveNow()); const strip = (s) => { const m = JSON.parse(s); delete m.updatedAt; return JSON.stringify(m); }; ok(strip(await page.evaluate(() => JSON.stringify(cur()))) === strip(s0), '見ただけでは、地図のデータは1文字も変わらない');
    await press('.nat-tile'); const b = await t.border(); await press('.nat-back, .map-tool[data-tool="area"]'); await press('.map-tool[data-tool="area"]'); const n0 = await t.cells(); await t.drag(t.line(await t.at(b.x - b.s * 24, b.y), await t.at(b.x + b.s * 70, b.y))); const n1 = await t.cells(); ok(n1[b.a] > n0[b.a], `前の道具の設定が残っていても、筆が使える（${n0[b.a]}→${n1[b.a]}）`); ok(await page.evaluate(() => !cur().style.areaStyle), '範囲を直しても、塗り方は変わらない'); ok(...await t.done());
  },

  async tip(browser) {
    console.log('■ ヒント「国の範囲を見る」');
    const t = await setup(browser, PHONE, { maps: [LAND], keys: { tipsOff: null } }); const { page } = t; /* 混み合っていると、「作品」の一覧にいる間に別のヒントが先に出る（ヒントは3分に1つまで）。記録を全部もどしてから確かめる */ await page.evaluate(() => { Tsuzuri.Tips.hide(); Tsuzuri.Tips.reset(); }); const id = await page.evaluate(() => Tsuzuri.Tips.checkNow()); ok(id === 'map-nation', '国のある地図では、国を押すと範囲が光ることを、1回だけ知らせる：' + id);
    const txt = await page.evaluate(() => { const e = document.querySelector('.tip-pop'); return e ? e.textContent : ''; }); ok(/国を押すと、その国の範囲が光ります/.test(txt), '説明の文：' + txt.trim().slice(0, 60)); await page.evaluate(() => Tsuzuri.Tips.hide()); await page.waitForTimeout(300);
    ok(...await t.done());
    const u = await setup(browser, PHONE, { maps: [LAND], keys: { tipsOff: null } }); const lb = await u.page.evaluate(() => { const l = cur().labels.find((x) => x.group); return [l.x, l.y]; }); await u.tap(await u.at(...lb)); ok(!!(await u.nation()).lit && await u.page.evaluate(() => Tsuzuri.UI.lsGet('tsuzuri.map.lit', false)) === true, '自分で光らせた'); const id2 = await u.page.evaluate(() => Tsuzuri.Tips.checkNow()); ok(id2 !== 'map-nation', 'もう知っている人には、出さない：' + id2); ok(...await u.done());
  },

  async side(browser) {
    console.log('■ 横にしたスマートフォン');
    const t = await setup(browser, SIDE, { maps: [LAND], keys: { 'map.areaIntro': 'true' } }); const { page, press } = t; const out = () => page.evaluate(() => { const l = []; document.querySelectorAll('.map-topbar .map-set, .map-inspector .nat-mode, .map-inspector .nat-tile, .map-inspector .nat-pick, .insp-tabs .tab').forEach((e) => { const r = e.getBoundingClientRect(); if (r.width && (r.right > innerWidth + 1 || r.left < 0)) l.push(e.textContent + ' ' + Math.round(r.right)); }); return l; });
    await t.openTab('nation'); ok(!(await out()).length, '「国・領域」の一覧：横にはみ出さない ' + (await out()).join()); await press(page.locator('.nat-row').nth(1)); ok(!!(await t.nation()).lit && !(await out()).length, '国を選んだところも、はみ出さない'); const v = await page.evaluate(() => { const h = document.querySelector('.map-hint'); return !h || getComputedStyle(h).display === 'none'; }); ok(v, '光っている範囲の上に、案内の文を重ねない');
    await press('.nat-tile'); const m = await page.evaluate(() => [...document.querySelectorAll('.nat-mode')].map((e) => { const r = e.getBoundingClientRect(); return [Math.round(r.height), Math.round(r.top), Math.round(r.bottom)]; })); ok(m.length === 4 && m.every((x) => x[0] >= 40 && x[2] <= 336) && !(await out()).length, '4つの直し方が、全部見えていて押せる ' + JSON.stringify(m)); ok(...await t.done());
  },
};

(async () => {
  const browser = await chromium.launch();
  for (const k of Object.keys(T)) { if (ONLY.length && !ONLY.includes(k)) continue; try { await T[k](browser); } catch (e) { ng++; console.log('  ✗ ' + k + ' が途中で止まった：' + brief(e)); } }
  await browser.close();
  console.log(ng ? `✗ ${ng}` : 'すべて成功'); process.exit(ng ? 1 : 0);
})();
