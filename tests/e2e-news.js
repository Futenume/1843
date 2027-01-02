// お知らせ（更新で変わったこと）の確認（任意）。Playwright が必要です。
//   node tools/build.mjs のあとで python3 -m http.server 8765 &   （リポジトリ直下で）
//   node tests/e2e-news.js            E2E_ONLY=read,go,update,look で、一部だけ
// ・read：作品の一覧のいちばん上に入り口がある。勝手には開かない。前から使っている端末でだけ「新着」・はじめての人には出さない・
//   開くと、読んでいないものだけが開いた形で並び、閉じると「新着」が消える（読み込み直しても出ない）。
//   端末に覚えるのは tsuzuri.newsSeen だけ（作品・設定・ほかの記録は、1文字も変わらない）
// ・go：「…を開く」を、全部押す。書いてある所が本当に開く。作品を開いていないときは、ある所だけを書く
// ・update：新しい版になったときの知らせから開ける（読んでいないものがあるときだけ）・設定から開ける・「使い方」の質問にも書いてある・ロックしていても
// ・look：字がはっきり読める（3つの色あい）・指で押す所は 44px 以上・横にはみ出さない・キーボードだけで使える
const { chromium } = require('playwright');
const ONLY = (process.env.E2E_ONLY || '').split(',').filter(Boolean);
const on = (g) => !ONLY.length || ONLY.includes(g);
function ok(c, m) { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) process.exitCode = 1; }
const BASE = process.env.BASE_URL || 'http://127.0.0.1:8765/index.html';
const PHONE = { viewport: { width: 360, height: 740 }, hasTouch: true, isMobile: true };
const SIDE = { viewport: { width: 780, height: 360 }, hasTouch: true, isMobile: true };
const PC = { viewport: { width: 1280, height: 800 } };

/** 開く。store … はじめから入れておく記録（tsuzuri. は付けない）。used:false … はじめて使う端末 */
async function open(browser, options, { used = true, store = {}, session = {}, wait = true } = {}) {
  const ctx = await browser.newContext(options);
  const first = Object.assign(used ? { tourAutoStarted: 'true', tourOffered: 'true', tipsOff: 'true', renameNoticed: 'true', tutorialVer: '4' } : {}, store);
  await ctx.addInitScript(({ first, session }) => {
    if (!/^http/.test(location.protocol) || localStorage.getItem('test.set')) return;
    localStorage.setItem('test.set', '1');
    for (const k in first) localStorage.setItem('tsuzuri.' + k, first[k]);
    for (const k in session) sessionStorage.setItem(k, session[k]);
  }, { first, session });
  await ctx.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
  const page = await ctx.newPage();
  const t = { ctx, page, errs: [], touch: !!options.hasTouch };
  page.on('pageerror', (e) => t.errs.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/ERR_FAILED|fonts/.test(m.text())) t.errs.push(m.text()); });
  await page.goto(BASE);
  if (wait) await ready(page);
  t.press = async (loc) => { await loc.scrollIntoViewIfNeeded(); if (t.touch) await loc.tap(); else await loc.click(); await page.waitForTimeout(150); };
  return t;
}
const ready = (page) => page.waitForFunction(() => window.Tsuzuri && Tsuzuri.App && Tsuzuri.App.openProject && document.querySelector('.home-feedback, .editor-input') && !document.querySelector('.boot'), null, { timeout: 20000 });
const keys = (page) => page.evaluate(() => Object.fromEntries(Object.keys(localStorage).sort().map((k) => [k, localStorage.getItem(k)])));
/** 作品のデータ（IndexedDB）を、そのままの文字で */
const works = (page) => page.evaluate(async () => { const list = await Tsuzuri.Store.listProjects(); const out = []; for (const x of list) out.push(JSON.stringify(await Tsuzuri.Store.loadProject(x.id))); return out.sort().join('\n'); });
const strip = (page) => page.evaluate(() => {
  const el = document.querySelector('.home-news'); if (!el) return null;
  const r = el.getBoundingClientRect();
  return { top: el === document.querySelector('.home').firstElementChild, isNew: el.classList.contains('is-new'), tag: !!el.querySelector('.news-new'), text: el.textContent, h: Math.round(r.height), y: Math.round(r.top), wide: document.documentElement.scrollWidth <= innerWidth };
});
const list = (page) => page.evaluate(() => [...document.querySelectorAll('.news-entry')].map((d) => ({ id: d.dataset.news, open: d.open, isNew: d.classList.contains('is-new'), tag: !!d.querySelector('summary .news-new'), title: d.querySelector('.news-title').textContent })));
const dialogs = (page) => page.locator('.modal-overlay').count();
const shut = async (t) => { await t.press(t.page.locator('.modal-header button[title="閉じる"]').last()); };
const NEWS = (page) => page.evaluate(() => Tsuzuri.News.NEWS.map((e) => ({ id: e.id, title: e.title, topics: e.topics.map((x) => ({ name: x.name, at: x.at || '', n: x.lines.length })) })));
const work = (page) => page.evaluate(async () => {
  const p = Tsuzuri.Store.newProject('お知らせの確認');
  p.chapters[0].body = 'リオは、門の前で足を止めた。';
  p.entries.push({ id: 'c1', type: 'character', name: 'リオ', fields: {} });
  await Tsuzuri.Store.saveProject(p); await Tsuzuri.App.openProject(p.id, 'write');
});
const toast = (page) => page.evaluate(() => { const x = document.querySelector('#toast.show'); return x ? { text: x.textContent, act: (x.querySelector('.toast-action') || {}).textContent || '' } : null; });
const contrast = (page, sel) => page.evaluate((sel) => {
  const rgb = (s) => (s.match(/[\d.]+/g) || []).map(Number);
  const lum = (c) => { const f = c.slice(0, 3).map((v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }); return 0.2126 * f[0] + 0.7152 * f[1] + 0.0722 * f[2]; };
  return [...document.querySelectorAll(sel)].filter((e) => e.offsetParent && e.textContent.trim()).map((e) => {
    let bg = [255, 255, 255];
    for (let x = e; x; x = x.parentElement) { const b = rgb(getComputedStyle(x).backgroundColor); if (b.length && (b.length < 4 || b[3] === 1)) { bg = b; break; } }
    const [a, b] = [lum(rgb(getComputedStyle(e).color)), lum(bg)].sort((x, y) => y - x);
    return { r: (a + 0.05) / (b + 0.05), c: e.className };
  }).reduce((m, v) => (v.r < m.r ? v : m), { r: 99, c: '' });
}, sel);

async function read(browser) {
  console.log('はじめて使う人：');
  let t = await open(browser, PHONE, { used: false });
  await t.page.waitForTimeout(600);
  let s = await strip(t.page);
  ok(s && s.top && !s.isNew && !s.tag, '作品の一覧のいちばん上に入り口がある。はじめからあるものなので「新着」は出ない');
  ok(await t.page.locator('.news').count() === 0, '勝手には開かない（はじめの案内の邪魔をしない）');
  ok((await keys(t.page))['tsuzuri.newsSeen'] === JSON.stringify((await NEWS(t.page))[0].id), 'いちばん新しいものまで、読んだことにしてある');
  ok(!t.errs.length, 'エラーなし ' + t.errs.join(' / '));
  await t.ctx.close();

  console.log('前から使っている人：');
  t = await open(browser, PHONE);
  const { page } = t;
  const all = await NEWS(page);
  s = await strip(page);
  ok(s.top && s.isNew && s.tag && s.text.includes(all[0].title) && /^お知らせ新着(\d+年)?\d+月\d+日/.test(s.text), `いちばん上に「新着」と、新しいものの題が出る（${s.text}）`);
  ok(s.h >= 44 && s.y >= 0 && s.y + s.h < 740 && s.wide, `開いてすぐ見える所にあり、指で押せる大きさ（高さ${s.h}px）`);
  ok(await dialogs(page) === 0, '勝手には開かない');
  await work(page); await page.waitForSelector('.editor-input'); await page.evaluate(() => Tsuzuri.App.saveNow());
  await page.evaluate(() => Tsuzuri.App.navigate('home')); await page.waitForSelector('.home-news');
  const k0 = await keys(page), w0 = await works(page);
  await t.press(page.locator('.home-news'));
  let l = await list(page);
  ok(l.length === all.length && l.every((x, i) => x.id === all[i].id && x.title === all[i].title), `押すと、${l.length}回ぶんが、新しい順に並ぶ`);
  ok(l.every((x, i) => x.isNew === i < 2 && x.tag === i < 2 && x.open === i < 2), '読んでいない2つだけが、開いた形で出る。ほかは、たたんである');
  const n = await page.evaluate(() => [...document.querySelectorAll('.news-entry')].map((d) => [...d.querySelectorAll('.news-topic')].map((x) => [x.querySelector('h4').textContent, x.querySelectorAll('li').length])));
  ok(JSON.stringify(n) === JSON.stringify(all.map((e) => e.topics.map((x) => [x.name, x.n]))), '変わった所ごとに、全部の文が出る');
  ok(await page.evaluate(() => [...document.querySelectorAll('.news-kind')].every((x) => ['追加', '変更', '修正'].includes(x.textContent))), 'どの文にも「追加」「変更」「修正」が付く');
  await t.press(page.locator('.news-entry').nth(3).locator('summary'));
  ok(await page.locator('.news-entry').nth(3).evaluate((d) => d.open), '前のものも、押すと開く');
  await shut(t);
  s = await strip(page);
  ok(await dialogs(page) === 0 && !s.isNew && !s.tag, '閉じると、「新着」が消えている');
  const k1 = await keys(page);
  const diff = Object.keys(Object.assign({}, k0, k1)).filter((k) => k0[k] !== k1[k]);
  ok(diff.join() === 'tsuzuri.newsSeen' && await works(page) === w0, `変わった記録は「どこまで読んだか」だけ（${diff.join('・')}）。作品も設定も、1文字も変わらない`);
  await page.reload(); await ready(page); await page.evaluate(() => Tsuzuri.App.navigate('home')); await page.waitForSelector('.home-news');
  ok(!(await strip(page)).isNew, '開き直しても、もう「新着」は出ない');
  await t.press(page.locator('.home-news'));
  l = await list(page);
  ok(l[0].open && !l.slice(1).some((x) => x.open) && !l.some((x) => x.isNew), 'もう一度開くと、いちばん新しいものだけが開いている');
  await page.keyboard.press('Escape'); await page.waitForTimeout(100);
  ok(await dialogs(page) === 0, 'Esc でも閉じる');
  ok(!t.errs.length, 'エラーなし ' + t.errs.join(' / '));
  await t.ctx.close();

  console.log('間をあけて開いた人・記録がこわれた人：');
  t = await open(browser, PHONE, { store: { newsSeen: JSON.stringify(all[4].id) } });
  await t.press(t.page.locator('.home-news'));
  l = await list(t.page);
  ok(l.filter((x) => x.isNew && x.open).length === 4 && !l[4].open, '読んでいない4つが、全部開いた形で出る');
  await t.ctx.close();
  for (const bad of ['{こわれた', '42', 'null', '{"a":1}']) {
    t = await open(browser, PHONE, { store: { newsSeen: bad } });
    s = await strip(t.page);
    ok(s && s.isNew && !t.errs.length, `記録が「${bad}」でも、止まらずに出る ${t.errs.join(' / ')}`);
    await t.ctx.close();
  }
  // 練習の印が無くても、作品があれば、前から使っている人（別の端末からバックアップを移した人など）
  t = await open(browser, PC);
  await work(t.page); await t.page.evaluate(() => Tsuzuri.App.saveNow());
  await t.page.evaluate(() => { ['newsSeen', 'tourAutoStarted', 'current'].forEach((k) => localStorage.removeItem('tsuzuri.' + k)); });
  await t.page.reload(); await t.page.waitForFunction(() => window.Tsuzuri && Tsuzuri.News && Tsuzuri.News.started());
  ok(await t.page.evaluate(() => Tsuzuri.News.unread().length) === 2, '案内の記録が無くても、作品があれば「新着」を出す');
  await t.ctx.close();
}

// 行き先ごとの、開いたかどうかの確かめ
const AT = {
  dict: () => [...document.querySelectorAll('.modal .dict-data')].length > 0,
  marks: () => [...document.querySelectorAll('.modal-header h2')].some((x) => /^かっこ・記号と読点の使い方$/.test(x.textContent)),
  write: () => Tsuzuri.App.route === 'write' && !!document.querySelector('.editor-input'),
  ideas: () => Tsuzuri.App.route === 'ideas' && !!document.querySelector('.quick-add'),
  notes: () => Tsuzuri.App.route === 'ideas' && !!document.querySelector('.note-bar'),
  proof: () => Tsuzuri.App.route === 'write' && !!document.querySelector('.panel-tabs .tab[data-tab="proof"].active, .panel-tabs .tab[data-tab="proof"][aria-selected="true"]'),
  rules: () => Tsuzuri.App.route === 'lore' && /世界観ルール/.test((document.querySelector('.lore-tabs .active, .lore-tabs [aria-selected="true"]') || {}).textContent || ''),
  refpanel: () => Tsuzuri.App.route === 'write' && !!document.querySelector('.panel-tabs .tab[data-tab="ref"].active, .panel-tabs .tab[data-tab="ref"][aria-selected="true"]'),
  lore: () => Tsuzuri.App.route === 'lore' && !!document.querySelector('.lore-tabs'),
  since: () => Tsuzuri.App.route === 'lore' && !!document.querySelector('.since-box'),
  person: () => Tsuzuri.App.route === 'lore' && (document.querySelector('.entry-name-input') || {}).value === 'リオ',
  names: () => Tsuzuri.App.route === 'lore' && !!document.querySelector('.names-dlg'),
  timeline: () => Tsuzuri.App.route === 'lore' && /年表/.test((document.querySelector('.lore-tabs .active, .lore-tabs [aria-selected="true"]') || {}).textContent || ''),
  glyph: () => Tsuzuri.App.route === 'lore' && !!document.querySelector('.sg-top'),
  score: () => [...document.querySelectorAll('.modal-header h2')].some((x) => /採点/.test(x.textContent)),
  shape: () => { const b = document.querySelector('.settings .shape-settings'); if (!b) return matchMedia('(pointer: fine)').matches && !!document.querySelector('.settings'); const r = b.getBoundingClientRect(); return r.top >= 0 && r.top < innerHeight * 0.6; },
  security: () => /セキュリティ/.test((document.querySelector('.settings .tab.active, .settings [aria-selected="true"]') || {}).textContent || ''),
  data: () => !!document.querySelector('.settings .app-version'),
  ai: () => /AI/.test((document.querySelector('.settings .tab.active, .settings [aria-selected="true"]') || {}).textContent || ''),
  help: () => [...document.querySelectorAll('.modal-header h2')].some((x) => /使い方/.test(x.textContent)),
  ask: () => [...document.querySelectorAll('.modal-header h2')].some((x) => /質問する/.test(x.textContent)) && !!document.querySelector('.ask-input'),
  prize: () => [...document.querySelectorAll('.modal-header h2')].some((x) => /^新人賞に応募する$/.test(x.textContent)) && document.querySelectorAll('.prize-item').length > 40,
  publish: () => [...document.querySelectorAll('.modal-header h2')].some((x) => /投稿サイト用/.test(x.textContent)),
  dateproof: () => [...document.querySelectorAll('.modal-header h2')].some((x) => /^書いた日の証拠$/.test(x.textContent)),
  penname: () => { const b = document.querySelector('.settings .pen-name .pen-go'); if (!b) return false; const r = b.getBoundingClientRect(); return r.height > 0 && r.top >= 0 && r.bottom <= innerHeight; },
  map: () => Tsuzuri.App.route === 'map',
  home: () => Tsuzuri.App.route === 'home',
  view: () => /表示・入力/.test((document.querySelector('.settings .tab.active, .settings [aria-selected="true"]') || {}).textContent || ''),
  titlecheck: () => [...document.querySelectorAll('.modal-header h2')].some((x) => /^題名を調べる$/.test(x.textContent)),
  worklang: () => document.querySelectorAll('.lang-picks .lang-pick').length > 0,
  check: () => Tsuzuri.App.route === 'lore' && /食い違い/.test((document.querySelector('.lore-tabs .active, .lore-tabs [aria-selected="true"]') || {}).textContent || ''),
  rename: () => [...document.querySelectorAll('.modal-header h2')].some((x) => /夢筆|名前/.test(x.textContent)),
  rights: () => [...document.querySelectorAll('.modal-header h2')].some((x) => /^権利と、使うときの決まり$/.test(x.textContent)) && !!document.querySelector('.rights-list'),
};

async function go(browser, options, name) {
  console.log(`「…を開く」（${name}）：`);
  let t = await open(browser, options);
  const { page } = t;
  const all = await NEWS(page);
  // 作品を開いていないとき
  await t.press(page.locator('.home-news'));
  const none = await page.evaluate(() => [...document.querySelectorAll('.news-topic')].map((x) => ({ name: x.querySelector('h4').textContent, go: (x.querySelector('.news-go') || {}).textContent || '', where: (x.querySelector('.news-where') || {}).textContent || '' })));
  const need = await page.evaluate(() => Object.keys(Tsuzuri.Places.LIST).filter((k) => Tsuzuri.Places.LIST[k].work));
  const flat = all.flatMap((e) => e.topics);
  ok(none.length === flat.length && none.every((x, i) => (need.includes(flat[i].at) ? !x.go && /^ある所：.+（作品を開くと使えます）$/.test(x.where) : flat[i].at ? x.go && !x.where : !x.go && !x.where)), '作品を開いていないときは、作品の中の所は、ある所だけを書く（押しても何も起きないボタンを出さない）');
  await shut(t);
  await work(page); await page.waitForSelector('.editor-input');
  const places = [...new Set(flat.map((x) => x.at).filter(Boolean))];
  const seen = [];
  for (const at of places) {
    await page.evaluate(() => { document.querySelectorAll('.modal-overlay').forEach((o) => o.remove()); Tsuzuri.App.navigate('home'); });
    await page.waitForSelector('.home-news');
    await t.press(page.locator('.home-news'));
    const [i, j] = all.reduce((r, e, i) => r || (e.topics.findIndex((x) => x.at === at) >= 0 ? [i, e.topics.findIndex((x) => x.at === at)] : null), null);
    const entry = page.locator('.news-entry').nth(i);
    if (!(await entry.evaluate((d) => d.open))) await t.press(entry.locator('summary'));
    const b = entry.locator('.news-topic').nth(j).locator('.news-go');
    const label = await b.textContent();
    await t.press(b);
    const there = await page.waitForFunction(AT[at], null, { timeout: 6000 }).then(() => true, () => false);
    await page.waitForTimeout(120);
    const still = await page.evaluate(AT[at]);
    ok(there && still && await page.locator('.news').count() === 0, `「${label}」で、そこが開く（お知らせは閉じる）`);
    seen.push(at);
  }
  ok(seen.length >= 10, `${seen.length}か所ぜんぶ押した`);
  // 人物が1人もいないとき
  await page.evaluate(() => { document.querySelectorAll('.modal-overlay').forEach((o) => o.remove()); Tsuzuri.App.project.entries = []; Tsuzuri.App.navigate('home'); });
  await page.waitForSelector('.home-news'); await t.press(page.locator('.home-news'));
  await page.evaluate(() => { document.querySelectorAll('.news-entry').forEach((d) => { d.open = true; }); });
  await t.press(page.locator('.news-go', { hasText: '「人物」を開く' }).first());
  ok(await page.evaluate(() => Tsuzuri.App.route === 'lore' && !!document.querySelector('.lore-tabs')), '人物がいないときは、「人物」の一覧を開く');
  ok(!t.errs.length, 'エラーなし ' + t.errs.join(' / '));
  await t.ctx.close();
}

async function update(browser) {
  console.log('新しい版になったとき・設定・使い方・ロック：');
  const src = await (await fetch(new URL('js/version.js', BASE))).text();
  const ver = /id: '([0-9a-f]+)'/.exec(src)[1];
  const session = { 'tsuzuri.updated': JSON.stringify({ from: 'まえの版', to: ver, date: '2026-12-24' }) };
  let t = await open(browser, PHONE, { session });
  await t.page.waitForSelector('#toast.show');
  let x = await toast(t.page);
  ok(/新しい版（.+）になりました/.test(x.text) && x.act === '変わったこと', `新しい版になった知らせに「変わったこと」が付く（${x.text}）`);
  await t.press(t.page.locator('#toast.show .toast-action'));
  ok((await list(t.page)).filter((e) => e.isNew && e.open).length === 2 && !(await strip(t.page)).isNew, '押すと、変わったことが開く');
  await t.ctx.close();
  t = await open(browser, PHONE, { session, store: { newsSeen: JSON.stringify('2999-01-01') } });
  await t.page.waitForSelector('#toast.show');
  x = await toast(t.page);
  ok(/新しい版（.+）になりました/.test(x.text) && !x.act, '新しいお知らせが無い更新（小さな直しだけ）では、版が変わったことだけを知らせる');
  await t.ctx.close();

  t = await open(browser, PHONE);
  const { page } = t;
  await page.evaluate(() => Tsuzuri.App.openSettings('data'));
  const b = page.locator('.app-version .update-news');
  ok(await b.count() === 1 && /お知らせ（変わったこと）/.test(await b.textContent()) && (await b.boundingBox()).height >= 44, '設定の「データ」の「アプリの版と更新」に、お知らせのボタンがある（44px以上）');
  await t.press(b);
  ok(await dialogs(page) === 2 && (await list(page)).length > 5, '押すと、お知らせが開く');
  await shut(t);
  ok(await dialogs(page) === 1 && await page.locator('.settings .app-version').count() === 1, '閉じると、設定に戻る');
  await t.press(b);
  await page.evaluate(() => { document.querySelectorAll('.news-entry').forEach((d) => { d.open = true; }); });
  await t.press(page.locator('.news-go', { hasText: '「セキュリティ」を開く' }).first());
  ok(await dialogs(page) === 1 && await page.evaluate(AT.security), '設定から開いて、ほかの所へ行くと、設定が二重に重ならない');
  await page.evaluate(() => { document.querySelectorAll('.modal-overlay').forEach((o) => o.remove()); Tsuzuri.Tour.menu(); });
  const faq = await page.evaluate(() => { const q = [...document.querySelectorAll('.modal-body details')].find((d) => /前と変わった所は/.test(d.textContent)); return q ? q.textContent : ''; });
  ok(/作品の一覧のいちばん上/.test(faq) && /アプリの版と更新/.test(faq), '「使い方」の、よくある質問にも書いてある');
  await page.evaluate(() => document.querySelectorAll('.modal-overlay').forEach((o) => o.remove()));
  ok(!t.errs.length, 'エラーなし ' + t.errs.join(' / '));

  // ロックしているとき：開くまで、作品の題もお知らせも出さない
  await page.evaluate(async () => { localStorage.removeItem('tsuzuri.newsSeen'); await Tsuzuri.Store.vault.enable('ひみつの合言葉-9'); });
  await page.reload();
  await page.waitForSelector('.lock-screen input[type="password"]');
  ok(await page.locator('.home-news').count() === 0 && !(await keys(page))['tsuzuri.newsSeen'], 'ロックを開けるまでは、何も出さない・何も書かない');
  await page.locator('.lock-screen input[type="password"]').fill('ひみつの合言葉-9');
  await page.keyboard.press('Enter');
  await page.waitForSelector('.home-news', { timeout: 20000 });
  await page.waitForFunction(() => !document.querySelector('.lock-screen'));
  ok((await strip(page)).isNew, 'ロックを開けると、「新着」が出る');
  await t.ctx.close();
}

async function look(browser, options, name) {
  console.log(`見た目（${name}）：`);
  const t = await open(browser, options);
  const { page } = t;
  await work(page); await page.evaluate(() => Tsuzuri.App.navigate('home')); await page.waitForSelector('.home-news');
  for (const theme of ['light', 'dark', 'sepia']) {
    await page.evaluate((v) => { localStorage.removeItem('tsuzuri.newsSeen'); Tsuzuri.App.settings.theme = v; Tsuzuri.App.applySettings(); }, theme);
    await page.reload(); await ready(page);
    await page.evaluate((v) => { Tsuzuri.App.settings.theme = v; Tsuzuri.App.applySettings(); Tsuzuri.App.navigate('home'); }, theme);
    await page.waitForSelector('.home-news.is-new'); await page.waitForTimeout(400);
    const a = await contrast(page, '.home-news-name strong, .home-news-head, .home-news-day, .news-new');
    await t.press(page.locator('.home-news'));
    await page.evaluate(() => { document.querySelectorAll('.news-entry').forEach((d) => { d.open = true; }); });
    await page.waitForTimeout(400);
    const b = await contrast(page, '.news-lead, .news-day, .news-new, .news-title, .news-topic h4, .news-kind, .news-lines li > span, .news-go, .news-where');
    const c = await contrast(page, '.home-news-head, .home-news-day');
    ok(Math.min(a.r, b.r, c.r) >= 4.5, `${theme}：どの字もはっきり読める（いちばん低い所で ${Math.min(a.r, b.r, c.r).toFixed(1)}：1 ${[a, b, c].sort((x, y) => x.r - y.r)[0].c}）`);
    await shut(t);
  }
  await t.press(page.locator('.home-news'));
  await page.evaluate(() => { document.querySelectorAll('.news-entry').forEach((d) => { d.open = true; }); });
  const m = await page.evaluate(() => {
    const box = document.querySelector('.modal-body'), b = box.getBoundingClientRect();
    const out = [...box.querySelectorAll('.news-entry, .news-entry *')].filter((e) => e.offsetParent && (e.getBoundingClientRect().right > b.right + 0.5 || e.getBoundingClientRect().left < b.left - 0.5)).map((e) => e.className || e.tagName);
    const low = (sel) => Math.min(...[...box.querySelectorAll(sel)].map((e) => e.getBoundingClientRect().height));
    return { out, wide: box.scrollWidth <= box.clientWidth + 1 && document.documentElement.scrollWidth <= innerWidth, sum: Math.round(low('summary')), go: Math.round(low('.news-go')), tall: document.querySelector('.modal').getBoundingClientRect().bottom <= innerHeight + 0.5 };
  });
  ok(!m.out.length && m.wide && m.tall, `横にも縦にもはみ出さない ${m.out.slice(0, 3).join()}`);
  ok(m.sum >= 44 && (!t.touch || m.go >= 44), `押す所の高さ：題 ${m.sum}px・ボタン ${m.go}px`);
  await shut(t);
  if (!t.touch) {
    // キーボードだけ：入り口 → 開く → 題で開け閉め → 閉じると入り口へ戻る
    await page.evaluate(() => { localStorage.removeItem('tsuzuri.newsSeen'); });
    await page.reload(); await ready(page); await page.evaluate(() => Tsuzuri.App.navigate('home')); await page.waitForSelector('.home-news.is-new');
    await page.locator('.home-news').focus(); await page.keyboard.press('Enter'); await page.waitForTimeout(150);
    ok(await page.evaluate(() => document.activeElement.classList.contains('news-lead') && document.querySelector('.modal-body').scrollTop === 0), 'キーボードで開くと、いちばん上から読める');
    for (let i = 0; i < 30 && !(await page.evaluate(() => document.activeElement === document.querySelectorAll('.news-entry')[2].querySelector('summary'))); i++) await page.keyboard.press('Tab');
    await page.keyboard.press('Enter');
    ok(await page.locator('.news-entry').nth(2).evaluate((d) => d.open), 'Tab と Enter で、前のものを開ける');
    await page.keyboard.press('Escape'); await page.waitForTimeout(100);
    ok(await page.evaluate(() => document.activeElement.classList.contains('home-news') && !document.activeElement.classList.contains('is-new')), '閉じると、入り口に戻る');
  }
  ok(!t.errs.length, 'エラーなし ' + t.errs.join(' / '));
  await t.ctx.close();
}

(async () => {
  const browser = await chromium.launch();
  if (on('read')) await read(browser);
  if (on('go')) { await go(browser, PHONE, 'スマートフォン'); await go(browser, PC, 'PC'); }
  if (on('update')) await update(browser);
  if (on('look')) { await look(browser, PHONE, 'スマートフォン・縦'); await look(browser, SIDE, 'スマートフォン・横'); await look(browser, PC, 'PC'); }
  await browser.close();
  console.log(process.exitCode ? '✗ 失敗があります' : '✓ すべて通りました');
})().catch((e) => { console.error(e); process.exit(1); });
