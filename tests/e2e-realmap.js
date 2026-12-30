// 現実の世界の地図（「新しい地図」の中の「現実の世界」）と、領域の選び方を、画面を動かして確かめる。
//   python3 -m http.server 8765 &   （リポジトリ直下で） のあとに  node tests/e2e-realmap.js
//   E2E_ONLY=choose,make で、その組だけを動かす（choose, make, edit, stop, inside, fantasy, look, file, offline）
// ・データと部品は、「現実の世界」を開くまで読み込まない。いちど読んだら、オフラインでも使える。1ファイル版には、はじめから入っている
// ・名前（ひらがな・別の呼び方・町の名前）でさがせる。地域の一覧からも選べる。キーボードだけでも選べる
// ・作った地図は、ほかの地図と同じように直せる（地名を書きかえる・消す・陸を足す・元に戻す）。開き直しても残る
// ・とちゅうでやめると、何も増えない。読み込めなかったら「もう一度」
// ・いままでの地図には触れない。空想の地図の作り方・「地形を作り直す」も、今までどおり
// ・国の中を押すと選べて、広さが出る。中をなぞっても、範囲は動かない（ふちをつかんだときだけ動く）
const path = require('path');
const { chromium } = require('playwright');
const BASE = process.env.BASE_URL || 'http://127.0.0.1:8765/index.html';
const ONLY = (process.env.E2E_ONLY || '').split(',').filter(Boolean);
const PC = { viewport: { width: 1280, height: 820 } };
const PHONE = { viewport: { width: 390, height: 780 }, isMobile: true, hasTouch: true };
let ng = 0;
const ok = (c, m) => { if (!c) ng++; console.log((c ? '  ✓ ' : '  ✗ ') + m); };
const started = (page) => page.waitForFunction(() => window.Tsuzuri && Tsuzuri.App && Tsuzuri.App.openProject && !document.getElementById('boot') && (Tsuzuri.App.project || document.querySelector('.home-feedback')));
const drawn = async (page) => { await page.waitForSelector('.map-stage canvas'); await page.waitForFunction(() => { const q = document.querySelector('.map-progress'); return !q || q.hidden; }); await page.waitForTimeout(250); };

/** o.maps：はじめから入れておく空想の地図（newMap に渡すもの）。o.sw：サービスワーカーを使う。o.block：最初に止めておくファイル */
async function setup(browser, dev, o) {
  o = o || {};
  const ctx = await browser.newContext(Object.assign({ serviceWorkers: o.sw ? 'allow' : 'block', locale: 'ja-JP', timezoneId: 'Asia/Tokyo', acceptDownloads: true }, dev || PHONE));
  await ctx.addInitScript((t) => {
    if (!/^(http|file)/.test(location.protocol)) return;
    try {
      ['tourAutoStarted', 'tourOffered', 'renameNoticed', 'tipsOff'].forEach((k) => localStorage.setItem('tsuzuri.' + k, 'true'));
      localStorage.setItem('tsuzuri.tutorialVer', '4'); localStorage.setItem('tsuzuri.newsSeen', '"2999-01-01"');
      if (t && !localStorage.getItem('tsuzuri.settings')) localStorage.setItem('tsuzuri.settings', JSON.stringify({ theme: t }));
    } catch (e) { /* なし */ }
  }, o.theme);
  const out = []; await ctx.route((u) => /^https?:$/.test(u.protocol) && !/^(127\.0\.0\.1|localhost)$/.test(u.hostname), (r) => { if (!/fonts\.(googleapis|gstatic)\.com/.test(r.request().url())) out.push(r.request().url()); r.abort(); });
  const gate = { block: null }; if (!o.sw) await ctx.route(/realmap\.(js|bin)/, (r) => (gate.block && gate.block.test(r.request().url()) ? r.abort() : r.continue()));
  const page = await ctx.newPage(); const errs = []; const got = [];
  page.on('pageerror', (e) => errs.push(e.message)); page.on('request', (r) => { if (/realmap\.(js|bin)/.test(r.url())) got.push(r.url().replace(/^.*\//, '').replace(/\?.*/, '')); });
  await page.goto(o.url || BASE); await started(page);
  await page.evaluate(async (maps) => {
    const S = Tsuzuri.Store; const p = S.newProject('地図の確かめ'); p.maps = (maps || []).map(([name, q]) => Tsuzuri.MapEngine.newMap(name, q));
    await S.saveProject(p); await Tsuzuri.App.openProject(p.id, 'map');
  }, o.maps || null);
  if (o.maps && o.maps.length) await drawn(page); else await page.waitForSelector('.map-empty');
  const phone = !!(dev || PHONE).hasTouch;
  const press = async (sel) => { const l = typeof sel === 'string' ? page.locator(sel).first() : sel.first(); await l.scrollIntoViewIfNeeded(); if (phone) await l.tap(); else await l.click(); await page.waitForTimeout(90); };
  return { ctx, page, errs, got, out, gate, phone, press };
}
const openReal = async (page, press) => { await press('.map-empty-btns .btn:has-text("現実の世界から作る")'); await page.waitForSelector('.rm-results .rm-place'); };
const look = async (page, word) => { await page.fill('.rm-find', word); await page.waitForTimeout(260); return page.locator('.rm-results .rm-place').evaluateAll((l) => l.map((b) => b.firstChild.textContent)); };
const choose = async (page, press, id) => { await page.evaluate(() => { const i = document.querySelector('.rm-find'); i.value = ''; i.dispatchEvent(new Event('input')); }); await page.waitForTimeout(260); const g = await page.evaluate((k) => Tsuzuri.RealMap.item(k).g, id); if (!(await page.locator(`.rm-results > .chips .rm-place[data-place="${id}"]`).count())) await press(`.rm-group[data-group="${g}"] summary`); await press(`.rm-place[data-place="${id}"]`); await page.waitForSelector('.rm-settle'); };
const create = async (page, press) => { await press('.modal-footer .btn-primary'); await page.waitForSelector('.modal', { state: 'detached', timeout: 60000 }); await drawn(page); };
const map = (page) => page.evaluate(() => { const m = Tsuzuri.Views.map.current(); return { id: m.id, name: m.name, real: m.real, areas: m.areas.map((a) => a.name), labels: m.labels.map((l) => l.text), towns: m.stamps.filter((s) => s.name).map((s) => s.name), lines: m.lines.map((l) => l.kind), stamps: m.stamps.length, height: m.height, maps: Tsuzuri.App.project.maps.length }; });
const count = (page) => page.evaluate(() => Tsuzuri.App.project.maps.length);
/** 地図の座標 → 画面の座標（離れた2つの素材の、画面での場所から） */
const at = (page, x, y) => page.evaluate(([a, b]) => { const V = Tsuzuri.Views.map; const s = V.current().stamps.filter((q) => V.stampRect(q.id)); const mid = (q) => { const r = V.stampRect(q.id); return [r.left + r.width / 2, r.top + r.height / 2]; }; let far = s[0]; s.forEach((q) => { if (Math.hypot(q.x - s[0].x, q.y - s[0].y) > Math.hypot(far.x - s[0].x, far.y - s[0].y)) far = q; }); const A = mid(far); const B = mid(s[0]); const k = Math.hypot(A[0] - B[0], A[1] - B[1]) / Math.hypot(far.x - s[0].x, far.y - s[0].y); return { x: B[0] + (a - s[0].x) * k, y: B[1] + (b - s[0].y) * k, k }; }, [x, y]);
const settings = async (page) => { await page.evaluate(() => { const b = document.querySelector('.map-topbar .map-set'); if (b) b.click(); }); await page.waitForSelector('.insp-tabs .tab[data-tab="map"][aria-selected="true"]'); await page.waitForTimeout(150); };

const T = {
  async choose(browser) {
    console.log('■ 場所を選ぶ（スマートフォン）');
    const { ctx, page, errs, got, out, press } = await setup(browser);
    ok(/日本・ヨーロッパ・北海道など、現実の国や島の形/.test(await page.locator('.map-empty').textContent()), '地図がまだ無い画面に、現実の形からも始められると書いてある');
    await press('.map-empty-btns .btn-primary'); ok(await page.locator('.gen-kind-btn[data-kind="fantasy"][aria-selected="true"]').count() === 1 && await page.locator('#gen-real').isHidden(), '「新しい地図」は、空想の地形から始まる'); ok(!got.length, '開いただけでは、現実の地図のデータを読み込まない');
    await press('.gen-kind-btn[data-kind="real"]'); await page.waitForSelector('.rm-results .rm-place'); ok(got.includes('realmap.js') && got.includes('realmap.bin') && got.length === 2, `「現実の世界」を開くと、読み込む（${got.join('、')}）`);
    ok(await page.locator('#gen-fantasy').isHidden() && await page.locator('.modal-footer .btn-primary').isHidden(), '場所を選ぶまでは、「作成」を出さない');
    const quick = await page.locator('.rm-results > .chips .rm-place').allTextContents(); ok(['日本', '世界', 'ヨーロッパ', '北海道'].every((n) => quick.includes(n)), 'よく使う場所：' + quick.join('・'));
    ok(await page.locator('.rm-group').count() === 10, '地域の一覧は10'); await press('.rm-group[data-group="jp"] summary'); const jp = await page.locator('.rm-group[data-group="jp"] .rm-place').allTextContents(); ok(jp.length === 55 && jp.includes('長野県') && jp.includes('関東地方'), `日本・地方・都道府県は ${jp.length}か所`);
    await press('.rm-group[data-group="eu"] summary'); const eu = await page.locator('.rm-group[data-group="eu"] .rm-place').allTextContents(); ok(eu.indexOf('アイスランド') < eu.indexOf('フランス') && eu.indexOf('フランス') < eu.indexOf('ルーマニア'), '国は、50音の順');
    ok((await look(page, 'ふらんす'))[0] === 'フランス', 'ひらがなでも見つかる'); ok((await look(page, '英国'))[0] === 'イギリス', '別の呼び方でも見つかる'); ok((await look(page, 'ほっかいどう'))[0] === '北海道', '読みがなでも見つかる');
    await look(page, 'ロンドン'); ok(/イギリス/.test(await page.locator('.rm-results').textContent()) && /ロンドンのある所/.test(await page.locator('.rm-results').textContent()), '町の名前から、国が見つかる');
    ok((await look(page, 'エルミナ王国')).length === 0 && /「エルミナ王国」は見つかりませんでした/.test(await page.locator('.rm-none').textContent()), '見つからないときは、そう書く');
    await page.fill('.rm-find', 'スイス'); await page.waitForTimeout(260); await page.locator('.rm-find').press('Enter'); ok(await page.evaluate(() => document.activeElement.dataset.place) === 'c:CHE', 'Enter で、いちばん合う場所へ移る'); await page.keyboard.press('Enter'); await page.waitForSelector('.rm-settle');
    ok(await page.locator('.rm-title').textContent() === 'スイス' && await page.locator('.modal-footer .btn-primary').isVisible(), 'もう一度 Enter で選べて、「作成」が出る');
    const boxes = () => page.locator('.rm-check:visible').allTextContents(); ok(!(await boxes()).some((t) => /都道府県/.test(t)), '外国では、都道府県の欄を出さない');
    await press('.rm-back'); ok(await page.locator('.rm-choose').count() === 1 && await page.locator('.modal-footer .btn-primary').isHidden() && await page.evaluate(() => document.activeElement.dataset.place) === 'c:CHE', '「場所を選び直す」で、さっきの場所に戻る');
    await choose(page, press, 'p:20'); ok((await boxes()).some((t) => /都道府県/.test(t)) && await page.locator('[data-opt="prefs"]').isChecked(), '都道府県では、境の欄が出て、はじめから付いている');
    const all = (await boxes()).join(); await press('.rm-kind[data-plain="true"]'); const few = await boxes(); ok(few.length === 2 && /まわり/.test(few[0]) && /川/.test(few[1]), '「形だけにする」では、名前の欄をかくす：' + few.join('・'));
    await press('.rm-kind[data-plain="false"]'); ok((await boxes()).join() === all && all.split(',').length > 3 && await page.locator('[data-opt="towns"]').isChecked(), '「地名も入れる」に戻すと、もとの選び方に戻る');
    await press('.gen-kind-btn[data-kind="fantasy"]'); ok(await page.locator('#gen-fantasy').isVisible() && await page.locator('.modal-footer .btn-primary').isVisible(), '空想の地形へも、いつでも戻れる'); await press('.gen-kind-btn[data-kind="real"]'); ok(await page.locator('.rm-settle .rm-title').textContent() === '長野県', '選びかけの場所は、残っている');
    await press('.modal-footer .btn-ghost'); ok(await count(page) === 0 && await page.locator('.map-empty').count() === 1, 'キャンセルすると、何も増えない');
    ok(!out.length, '外へは何も送らない・取りに行かない ' + out.join('、')); ok(!errs.length, 'エラーなし ' + errs.join(' / ')); await ctx.close();
  },

  async make(browser) {
    console.log('■ 作る・残る（スマートフォンとパソコン）');
    await Promise.all([[PHONE, 'スマートフォン'], [PC, 'パソコン']].map(async ([dev, who]) => {
      const say = []; const o = (c, m) => say.push([c, who + '：' + m]); const { ctx, page, errs, press } = await setup(browser, dev, { maps: [['むかしの地図', { preset: 'island', size: 's', seed: 5 }]] });
      const before = await page.evaluate(() => JSON.stringify(Tsuzuri.App.project.maps[0]));
      await press('.map-tool[data-tool="land"]'); await page.waitForSelector('.map-tool[data-tool="land"][aria-pressed="true"]');
      await page.selectOption('.map-topbar select', '__new'); await page.waitForSelector('.gen-kind'); await press('.gen-kind-btn[data-kind="real"]'); await page.waitForSelector('.rm-results .rm-place');
      await choose(page, press, 'c:JPN'); o(await page.locator('.rm-form input[type="text"]').inputValue() === '日本', '地図の名前は、場所の名前から始まる'); o(/日本の形の見本/.test(await page.locator('.rm-sketch').getAttribute('aria-label')), '形の見本が出る');
      const paint = () => page.evaluate(() => { const c = document.querySelector('.rm-sketch'); const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let h = 0; for (let i = 0; i < d.length; i += 28) h = (h * 31 + d[i] + d[i + 1] * 3) >>> 0; return h; }); const h0 = await paint(); await press('.rm-check:has([data-opt="rivers"])'); const h1 = await paint(); o(h0 !== h1, '入れるものを変えると、見本も変わる'); await press('.rm-check:has([data-opt="rivers"])'); o(await paint() === h0, '戻すと、元の見本に戻る');
      await create(page, press); const m = await map(page); o(m.name === '日本' && m.real && m.real.id === 'c:JPN' && m.maps === 2, '作ると、その地図が開く'); o(await page.locator('.map-tool[data-tool="select"]').getAttribute('aria-pressed') === 'true', '前に「陸」を使っていても、新しい地図は「選択」から始まる'); o(['北海道', '本州', '四国', '九州', '日本海', '太平洋'].every((n) => m.labels.includes(n)) && ['東京', '札幌', '那覇', '京都'].every((n) => m.towns.includes(n)), `島・海・町の名前が入っている（町 ${m.towns.length}）`);
      o(m.areas.includes('日本') && m.lines.includes('river') && m.stamps > 500, `国の範囲・川・山や森がある（素材 ${m.stamps}）`); o(/日本/.test(await page.evaluate(() => (document.getElementById('toast') || {}).textContent || '')), '作ったことを知らせる');
      o(await page.evaluate(() => JSON.stringify(Tsuzuri.App.project.maps[0])) === before, 'いままでの地図は、そのまま');
      await page.evaluate(() => Tsuzuri.App.saveNow()); await page.reload(); await started(page); await drawn(page); const n = await map(page); o(n.id === m.id && n.stamps === m.stamps && n.height === m.height && JSON.stringify(n.labels) === JSON.stringify(m.labels), '開き直しても、同じ地図が残っている'); o(await page.evaluate(() => Tsuzuri.App.project.maps.find((q) => q.name === 'むかしの地図').stamps.length) === JSON.parse(before).stamps.length, 'いままでの地図も、残っている');
      // 形だけ
      await page.selectOption('.map-topbar select', '__new'); await page.waitForSelector('.gen-kind'); await press('.gen-kind-btn[data-kind="real"]'); await page.waitForSelector('.rm-results .rm-place'); await choose(page, press, 'c:GBR'); await press('.rm-kind[data-plain="true"]'); await page.fill('.rm-form input[type="text"]', '霧の王国'); await create(page, press); const g = await map(page);
      o(g.name === '霧の王国' && !g.labels.length && !g.areas.length && !g.towns.length && g.lines.every((k) => k === 'river' || k === 'stream'), '「形だけ」では、名前も国も町も入らず、付けた名前の地図になる'); o(g.stamps > 100, `山や森は入っている（${g.stamps}）`);
      say.push([!errs.length, who + '：エラーなし ' + errs.join(' / ')]); await ctx.close(); return say;
    })).then((l) => l.flat().forEach(([c, m]) => ok(c, m)));
  },

  async edit(browser) {
    console.log('■ 作ったあとで直す');
    const { ctx, page, errs, press } = await setup(browser, PC); await openReal(page, press); await choose(page, press, 'c:CHE'); await create(page, press);
    const lb = await page.evaluate(() => { const m = Tsuzuri.Views.map.current(); const l = m.labels.find((q) => q.text === 'アルプス山脈') || m.labels.find((q) => q.style === 'range') || m.labels[0]; return { id: l.id, text: l.text, x: l.x, y: l.y }; });
    const label = (id) => page.evaluate((k) => { const l = Tsuzuri.Views.map.current().labels.find((q) => q.id === k); return l && { text: l.text, x: l.x, y: l.y }; }, id);
    let p = await at(page, lb.x, lb.y); await page.mouse.click(p.x, p.y); await page.waitForTimeout(250); const sel = () => page.evaluate(() => Tsuzuri.Views.map.selection().map((q) => q.k + ':' + q.id).join(','));
    ok(await sel() === 'label:' + lb.id, `地名「${lb.text}」を押すと、選べる`);
    const gap = await page.evaluate((k) => { const V = Tsuzuri.Views.map; const l = V.current().labels.find((q) => q.id === k); const g = Tsuzuri.MapEngine.labelGlyphs(l); V.selectStamps([]); const h = V.hitAt((g[0][0] + g[1][0]) / 2, (g[0][1] + g[1][1]) / 2); return { wide: Math.hypot(g[1][0] - g[0][0], g[1][1] - g[0][1]) / l.size, k: h ? h.k : '' }; }, lb.id); ok(gap.wide > 1.7 && gap.k !== 'label', `字の間が広い名前の、はしのすき間を押すと、下にあるものを選ぶ（${gap.k}）`); await page.mouse.click(p.x, p.y); await page.waitForTimeout(250); ok(await sel() === 'label:' + lb.id, '真ん中を押し直すと、また名前を選べる');
    await page.locator('.map-inspector .field:has(.field-label:text-is("文字")) input').fill('竜の背骨'); await page.waitForTimeout(150); ok((await label(lb.id)).text === '竜の背骨', '地名を書きかえられる');
    await page.mouse.move(p.x, p.y); await page.mouse.down(); await page.mouse.move(p.x + 30, p.y + 20, { steps: 6 }); await page.mouse.up(); await page.waitForTimeout(300); const mv = await label(lb.id); ok(Math.abs(mv.x - lb.x) > 5, '地名を動かせる');
    await page.keyboard.press('Delete'); await page.waitForTimeout(250); ok(!(await label(lb.id)), '地名を消せる'); await page.click('.map-topbar button[title^="元に戻す"]'); await page.waitForTimeout(400); ok((await label(lb.id) || {}).text === '竜の背骨', '元に戻せる');
    // 国の範囲を選んで、名前を変える・消す
    const ar = await page.evaluate(() => { const m = Tsuzuri.Views.map.current(); return m.areas.filter((a) => a.gen === 'country').map((a) => a.name); }); ok(ar.includes('スイス') && ar.includes('オーストリア'), '国の範囲が入っている：' + ar.join('・'));
    // 陸を足す（湖を陸でなぞる）・海にする
    const lake = await page.evaluate(() => { const m = Tsuzuri.Views.map.current(); const E = Tsuzuri.MapEngine; const H = E.decodeHeights(m.height, m.gw * m.gh); let b = null; for (let y = 20; y < m.gh - 20; y++) for (let x = 20; x < m.gw - 20; x++) if (H[y * m.gw + x] < 0) { let n = 0; for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) if (H[(y + j) * m.gw + x + i] < 0) n++; if (!b || n > b.n) b = { n, x: (x + 0.5) * m.cell, y: (y + 0.5) * m.cell }; } return b; });
    const depth = () => page.evaluate(([x, y]) => { const m = Tsuzuri.Views.map.current(); const E = Tsuzuri.MapEngine; return E.sampleH(E.decodeHeights(m.height, m.gw * m.gh), m.gw, m.gh, m.cell, x, y); }, [lake.x, lake.y]);
    ok(await depth() < 0, '湖は、水になっている'); await page.click('.map-tool[data-tool="land"]'); p = await at(page, lake.x, lake.y); await page.mouse.move(p.x - 12, p.y); await page.mouse.down(); for (let i = 0; i < 6; i++) await page.mouse.move(p.x + (i % 2 ? -14 : 14), p.y + (i - 3) * 3, { steps: 4 }); await page.mouse.up(); await page.waitForTimeout(500); ok(await depth() > 0, '「陸」でなぞると、陸になる'); await page.click('.map-topbar button[title^="元に戻す"]'); await page.waitForTimeout(500); ok(await depth() < 0, '元に戻すと、湖に戻る');
    // 地図の設定
    await page.click('.map-tool[data-tool="select"]'); await page.keyboard.press('Escape'); await page.waitForTimeout(200); await settings(page); const t = await page.locator('.map-inspector').textContent(); ok(/現実の世界の形から作った地図です/.test(t) && !/地形を作り直す/.test(t), '地図の設定に、もとのデータの説明がある。「地形を作り直す」は出さない');
    const n0 = (await map(page)).stamps; await page.locator('.map-inspector .btn:has-text("山・森を置き直す")').click(); const dlg = page.locator('.modal'); await dlg.waitFor(); await dlg.locator('.modal-footer .btn-primary, .modal-footer .btn-danger').last().click(); await page.waitForTimeout(900); const n1 = await map(page); ok(n1.stamps > n0 * 0.6 && n1.stamps < 11000 && n1.towns.includes('ベルン'), `「山・森を置き直す」でも、町は残り、数は多すぎない（${n0} → ${n1.stamps}）`);
    ok(!errs.length, 'エラーなし ' + errs.join(' / ')); await ctx.close();
  },

  async stop(browser) {
    console.log('■ とちゅうでやめる・読み込めない');
    const { ctx, page, errs, gate, got, press } = await setup(browser);
    gate.block = /realmap\.bin/; await press('.map-empty-btns .btn:has-text("現実の世界から作る")'); await page.waitForSelector('.rm-wait .btn'); ok(/読み込めませんでした。通信できる所で、もう一度/.test(await page.locator('.rm-wait').textContent()), '読み込めないときは、そう書いて「もう一度」を出す'); ok(await page.locator('.modal-footer .btn-primary').isHidden(), 'そのとき、「作成」は出さない');
    await press('.gen-kind-btn[data-kind="fantasy"]'); ok(await page.locator('.modal-footer .btn-primary').isVisible(), '空想の地形は、そのときも作れる'); await press('.gen-kind-btn[data-kind="real"]');
    gate.block = null; await press('.rm-wait .btn'); await page.waitForSelector('.rm-results .rm-place'); ok(got.filter((f) => f === 'realmap.bin').length === 2, '「もう一度」で、読み込み直せる');
    // 「川と湖を描いています…」が出たとたんに、キャンセルを押す
    await choose(page, press, 'world'); await page.evaluate(() => { window.__steps = []; const o = new MutationObserver(() => { const t = document.querySelector('.rm-progress-text'); if (!t || !t.textContent || window.__steps[window.__steps.length - 1] === t.textContent) return; window.__steps.push(t.textContent); if (/川と湖/.test(t.textContent)) { o.disconnect(); document.querySelector('.modal-footer .btn-ghost').click(); } }); o.observe(document.querySelector('.rm-progress'), { childList: true, subtree: true, characterData: true }); });
    await press('.modal-footer .btn-primary'); await page.waitForSelector('.modal', { state: 'detached' }); await page.waitForTimeout(3000); const steps = await page.evaluate(() => window.__steps); ok(steps[0] === '海岸線を描いています…' && steps.length > 1, 'どこまで進んだかが出る：' + steps.join(' '));
    ok(await count(page) === 0 && await page.locator('.map-empty').count() === 1, '作っている間にやめると、何も増えない');
    await openReal(page, press); await choose(page, press, 'p:13'); await create(page, press); ok((await map(page)).name === '東京都' && await count(page) === 1, 'そのあとも、ふつうに作れる');
    ok(!errs.length, 'エラーなし ' + errs.join(' / ')); await ctx.close();
  },

  async inside(browser) {
    console.log('■ 国の中を押す・なぞる（空想の地図）');
    await Promise.all([[PC, 'マウス'], [PHONE, '指']].map(async ([dev, who]) => {
      const say = []; const o = (c, m) => say.push([c, who + '：' + m]); const { ctx, page, errs, phone } = await setup(browser, dev, { maps: [['国の地図', { preset: 'continent', size: 'm', seed: 5, countries: true, towns: true, names: true }]] }); await page.waitForTimeout(400);
      // 国の中で、町・名前・道・ふちから離れた所
      const a = await page.evaluate(() => { const m = Tsuzuri.Views.map.current(); const E = Tsuzuri.MapEngine; const H = E.decodeHeights(m.height, m.gw * m.gh); const ins = (x, y, r) => { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) if ((r[i][1] > y) !== (r[j][1] > y) && x < (r[j][0] - r[i][0]) * (y - r[i][1]) / (r[j][1] - r[i][1]) + r[i][0]) c = !c; return c; }; let best = null; m.areas.filter((q) => q.gen === 'country').forEach((q) => { for (let gy = 6; gy < m.gh - 6; gy += 3) for (let gx = 6; gx < m.gw - 6; gx += 3) { const x = gx * 4; const y = gy * 4; if (!ins(x, y, q.points) || E.sampleH(H, m.gw, m.gh, 4, x, y) <= 0) continue; let d = 1e9; m.stamps.forEach((t) => { d = Math.min(d, Math.hypot(t.x - x, t.y - y)); }); m.labels.forEach((t) => E.labelGlyphs(t).forEach((r) => { d = Math.min(d, Math.hypot(r[0] - x, r[1] - y) - (t.size || 16) * 1.2); })); m.lines.forEach((l) => l.points.forEach((r) => { d = Math.min(d, Math.hypot(r[0] - x, r[1] - y)); })); q.points.forEach((r) => { d = Math.min(d, Math.hypot(r[0] - x, r[1] - y)); }); if (!best || d > best.d) best = { id: q.id, name: q.name, x, y, d, pts: JSON.stringify(q.points) }; } }); return best; });
      const sel = () => page.evaluate(() => Tsuzuri.Views.map.selection().map((q) => q.k + ':' + q.id).join(',')); const pts = () => page.evaluate((id) => JSON.stringify(Tsuzuri.Views.map.current().areas.find((q) => q.id === id).points), a.id); const shut = () => page.evaluate(() => { const b = document.querySelector('.map-inspector button[title="パネルを閉じる"]'); if (b) b.click(); });
      const cdp = await ctx.newCDPSession(page); const drag = async (x, y, dx, dy) => { if (phone) { const P = (i) => [{ x: x + dx * i, y: y + dy * i, id: 1 }]; await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: P(0) }); for (let i = 1; i <= 8; i++) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: P(i / 8) }); await page.waitForTimeout(16); } await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); } else { await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x + dx, y + dy, { steps: 8 }); await page.mouse.up(); } await page.waitForTimeout(500); };
      let q = await at(page, a.x, a.y); if (phone) await page.touchscreen.tap(q.x, q.y); else await page.mouse.click(q.x, q.y); await page.waitForTimeout(450); o(await sel() === 'area:' + a.id, `国の中を押すと、その国（${a.name}）が選べる`);
      const t = await page.locator('.map-inspector').textContent(); const size = await page.locator('.map-inspector .nat-size').textContent().catch(() => ''); o(/光っている所が範囲です/.test(t) && /^約[1-9][\d.,]*万? km²（.+）$/.test(size), '国の広さが出る：' + size);
      if (phone) { await shut(); await page.waitForTimeout(450); } q = await at(page, a.x, a.y); await drag(q.x, q.y, 60, 50); o(await pts() === a.pts, '選んだ国の中をなぞっても、範囲は動かない');
      if (phone) { const r = await at(page, a.x, a.y); o(Math.abs(r.x - q.x - 60) < 8 && Math.abs(r.y - q.y - 50) < 8, '地図の方が動く'); }
      say.push([!errs.length, who + '：エラーなし ' + errs.join(' / ')]); await ctx.close(); return say;
    })).then((l) => l.flat().forEach(([c, m]) => ok(c, m)));
  },

  async fantasy(browser) {
    console.log('■ 空想の地図は、今までどおり');
    const { ctx, page, errs, got, press } = await setup(browser, PC); await press('.map-empty-btns .btn-primary'); await page.fill('#gen-fantasy input[type="text"]', '翠の島'); await page.selectOption('#gen-fantasy select >> nth=0', 'island'); await page.waitForTimeout(400); await page.click('.modal-footer .btn-primary'); await page.waitForSelector('.modal', { state: 'detached' }); await drawn(page); const m = await map(page); ok(m.name === '翠の島' && !m.real && m.stamps > 50 && m.maps === 1, `空想の地図を作れる（素材 ${m.stamps}）`);
    const seed = await page.evaluate(() => Tsuzuri.Views.map.current().seed); const towns = m.towns.length; await settings(page); await page.locator('.map-inspector .btn:has-text("地形を作り直す")').click(); await page.waitForSelector('.modal'); ok(await page.locator('.modal .gen-kind').count() === 0 && await page.locator('.modal h2').textContent() === '地形を作り直す', '「地形を作り直す」は、空想の地形だけ'); await page.locator('.modal .field:has(.field-label:text-matches("^シード")) input').fill(String(seed + 7)); await page.waitForTimeout(300); await page.locator('.modal-footer .btn-primary').click(); await page.waitForSelector('.modal', { state: 'detached' }); await page.waitForTimeout(1200);
    const n = await map(page); ok(n.height !== m.height && n.id === m.id && n.maps === 1, '地形が変わる'); ok(n.towns.length === towns, `町は残る（${towns}）`); await page.click('.map-topbar button[title^="元に戻す"]'); await page.waitForTimeout(900); ok((await map(page)).height === m.height, '元に戻せる'); ok(!got.length, '現実の地図のデータは、読み込まない'); ok(!errs.length, 'エラーなし ' + errs.join(' / ')); await ctx.close();
  },

  async look(browser) {
    console.log('■ はみ出さない・押しやすい・読める（大きさと色）');
    const S = [['320×640', { viewport: { width: 320, height: 640 }, isMobile: true, hasTouch: true }, 'light'], ['390×780・暗い色', PHONE, 'dark'], ['横 640×300', { viewport: { width: 640, height: 300 }, isMobile: true, hasTouch: true }, 'light'], ['横 844×390・セピア', { viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true }, 'sepia'], ['パソコン・暗い色', PC, 'dark']];
    const look1 = async ([name, dev, theme]) => {
      const say = []; const o = (c, m) => say.push([c, name + '：' + m]); const { ctx, page, errs, press, phone } = await setup(browser, dev, { theme });
      const check = (what) => page.evaluate(async ([w, coarse]) => {
        await new Promise((r) => setTimeout(r, 350)); const bad = []; const md = document.querySelector('.modal'); const M = md.getBoundingClientRect(); const body = md.querySelector('.modal-body').getBoundingClientRect(); if (M.right > innerWidth + 1 || M.left < -1 || M.bottom > innerHeight + 1) bad.push('窓がはみ出す');
        const lum = (c) => { const v = c.map((x) => { x /= 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]; }; const rgb = (s) => { const m = s.match(/[\d.]+/g).map(Number); return m.length < 4 ? m.concat(1) : m; };
        const back = (e) => { for (let q = e; q; q = q.parentElement) { const c = rgb(getComputedStyle(q).backgroundColor); if (c[3] > 0.95) return c; } return [255, 255, 255, 1]; };
        md.querySelectorAll('.gen-kind-btn, .rm *').forEach((e) => { const r = e.getBoundingClientRect(); if (!r.width || !r.height || getComputedStyle(e).visibility === 'hidden' || e.closest('.visually-hidden') || e.closest('details:not([open]) > :not(summary)')) return; if (r.right > body.right + 1 || r.left < body.left - 1) bad.push('横にはみ出す ' + (e.className || e.tagName));
          if (coarse && e.matches('button, summary, .rm-check, input[type="text"], select, input[type="search"]') && r.height < 40) bad.push('低い ' + Math.round(r.height) + ' ' + (e.className || e.tagName)); const own = [...e.childNodes].some((n) => n.nodeType === 3 && n.data.trim()); if (own && !e.closest('canvas')) { const f = rgb(getComputedStyle(e).color); const b = back(e); const L = [lum(f), lum(b)].sort((x, y) => y - x); const c = (L[0] + 0.05) / (L[1] + 0.05); if (c < 4.5) bad.push('字がうすい ' + c.toFixed(1) + ' ' + e.textContent.trim().slice(0, 12)); if (parseFloat(getComputedStyle(e).fontSize) < 11) bad.push('字が小さい ' + e.textContent.trim().slice(0, 12)); } });
        return w + '：' + ([...new Set(bad)].slice(0, 5).join('、') || 'よい');
      }, [what, phone]);
      await openReal(page, press); let r = await check('選ぶ'); o(/よい$/.test(r), r); await press('.rm-group[data-group="wi"] summary'); r = await check('島の一覧'); o(/よい$/.test(r), r); await look(page, 'さん'); r = await check('さがす'); o(/よい$/.test(r), r); await choose(page, press, 'p:46'); r = await check('入れるもの'); o(/よい$/.test(r), r);
      const seen = await page.evaluate(() => { const v = (q) => { const e = document.querySelector(q); const r = e.getBoundingClientRect(); const b = document.querySelector('.modal-body').getBoundingClientRect(); return Math.min(r.bottom, b.bottom, innerHeight) - Math.max(r.top, b.top); }; const f = document.querySelector('.modal-footer .btn-primary').getBoundingClientRect(); return { sketch: Math.round(v('.rm-sketch')), kinds: Math.round(v('.rm-kinds')), go: f.top >= 0 && f.bottom <= innerHeight }; }); o(seen.sketch > 70 && seen.go, `開いた最初から、形の見本と「作成」が見える（見本 ${seen.sketch}px）`);
      say.push([!errs.length, name + '：エラーなし ' + errs.join(' / ')]); await ctx.close(); return say;
    };
    for (const part of [S.slice(0, 3), S.slice(3)]) (await Promise.all(part.map(look1))).flat().forEach(([c, m]) => ok(c, m));
  },

  async file(browser) {
    console.log('■ 1ファイル版（インターネットなしで開く、dist/tsuzuri.html）');
    const { ctx, page, errs, got, out, press } = await setup(browser, PHONE, { url: 'file://' + path.join(__dirname, '..', 'dist', 'tsuzuri.html') }); await ctx.setOffline(true); await openReal(page, press); ok(!got.length, '部品もデータも、ファイルの中から読む'); ok((await look(page, 'ハワイ')).length > 0, 'さがせる'); await choose(page, press, 'p:47'); await create(page, press); const m = await map(page); ok(m.name === '沖縄県' && m.towns.includes('那覇') && m.labels.includes('東シナ海'), `作れる（町 ${m.towns.join('・')}）`); ok(!out.length && !errs.length, 'エラーなし ' + errs.concat(out).join(' / ')); await ctx.close();
  },

  async offline(browser) {
    console.log('■ いちど開いたら、オフラインでも使える（サービスワーカー）');
    const { ctx, page, errs, press } = await setup(browser, PHONE, { sw: true }); const kept = () => page.evaluate(async () => { const n = []; for (const k of await caches.keys()) for (const r of await (await caches.open(k)).keys()) if (/realmap/.test(r.url)) n.push(k.replace(/-.*/, '') + ':' + r.url.replace(/^.*\//, '').replace(/\?.*/, '')); return n.sort(); });
    await page.waitForFunction(() => navigator.serviceWorker && navigator.serviceWorker.controller, null, { timeout: 20000 }).catch(() => {}); if (!(await page.evaluate(() => !!navigator.serviceWorker.controller))) { await page.reload(); await started(page); await page.waitForTimeout(800); } ok(await page.evaluate(() => !!navigator.serviceWorker.controller), 'サービスワーカーが動いている');
    const k0 = await kept(); ok(k0.some((x) => /realmap\.js$/.test(x)) && !k0.some((x) => /realmap\.bin$/.test(x)), `使う前は、データを取っておかない（${k0.join('、')}）`); await page.waitForSelector('.map-empty'); await openReal(page, press); const k1 = await kept(); ok(k1.some((x) => /realmap\.bin$/.test(x)), `いちど開くと、取っておく（${k1.join('、')}）`);
    await press('.modal-footer .btn-ghost'); await ctx.setOffline(true); await page.reload(); await started(page); await page.waitForSelector('.map-empty'); await openReal(page, press); await choose(page, press, 'p:20'); await create(page, press); const m = await map(page); ok(m.name === '長野県' && m.towns.includes('松本'), 'オフラインで開き直しても、作れる'); await ctx.setOffline(false); ok(!errs.length, 'エラーなし ' + errs.join(' / ')); await ctx.close();
  },
};

(async () => {
  const browser = await chromium.launch();
  for (const k of Object.keys(T)) if (!ONLY.length || ONLY.includes(k)) { try { await T[k](browser); } catch (e) { ok(false, k + ' が止まった：' + e.message.split('\n').slice(0, 3).join(' ')); } }
  await browser.close(); console.log(ng ? `\n${ng} 件の失敗` : '\nすべて成功'); if (ng) process.exitCode = 1;
})();
