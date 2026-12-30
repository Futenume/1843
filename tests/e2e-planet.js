// 舞台（別の惑星など）の数字と、「設定の確かめ」の画面
//   python3 -m http.server 8765 &   （リポジトリ直下で） のあとに  node tests/e2e-planet.js
//   E2E_ONLY=edit,kinds で、その組だけを動かす（edit, fine, kinds, people, look, file）
// ・気圧・大きさ・重力・気温を変えると、すぐ下のまとめ（酸素・標高・水が沸く温度）と知らせが、その数字に合わせて変わる
// ・知らせが勧める言葉を「舞台のメモ」に書くと、その知らせが消える。「これでよい」を押しても消えて、あとで、もう一度出せる
// ・「数字のめやす」「計算のもと」で、「質問する」の答えが開き、閉じると元の所に戻る
// 計算そのものは tests/planet.test.js
const { chromium } = require('playwright');
const { join } = require('node:path');
const BASE = process.env.BASE_URL || 'http://127.0.0.1:8765/index.html';
const DIST = 'file://' + join(__dirname, '..', 'dist', 'tsuzuri.html');
const ONLY = (process.env.E2E_ONLY || '').split(',').filter(Boolean);
const PHONE = { viewport: { width: 412, height: 860 }, isMobile: true, hasTouch: true };
const PC = { viewport: { width: 1280, height: 820 } };
let ng = 0;
const ok = (c, m) => { if (!c) ng++; console.log((c ? '  ✓ ' : '  ✗ ') + m); };

async function open(browser, dev, { theme, url = BASE } = {}) {
  const ctx = await browser.newContext(Object.assign({ serviceWorkers: 'block', locale: 'ja-JP', timezoneId: 'Asia/Tokyo' }, dev));
  await ctx.addInitScript((t) => {
    if (!/^(http|file)/.test(location.protocol)) return;
    try {
      ['tourAutoStarted', 'tourOffered', 'renameNoticed', 'tipsOff'].forEach((k) => localStorage.setItem('tsuzuri.' + k, 'true'));
      localStorage.setItem('tsuzuri.tutorialVer', '4'); localStorage.setItem('tsuzuri.newsSeen', '"2999-01-01"');
      if (t && !localStorage.getItem('tsuzuri.settings')) localStorage.setItem('tsuzuri.settings', JSON.stringify({ theme: t }));
    } catch (e) { /* なし */ }
  }, theme);
  const errs = [];
  await ctx.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
  const page = await ctx.newPage(); page.setDefaultTimeout(15000);
  page.on('pageerror', (e) => errs.push(e.message));
  await page.goto(url);
  await page.waitForFunction(() => window.Tsuzuri && Tsuzuri.App && Tsuzuri.App.openProject && document.querySelector('.home-feedback, .editor-input') && !document.getElementById('boot'), null, { timeout: 30000 });
  return { ctx, page, errs };
}
/** 人物2人（リオ・地球から体ごと来たユウト）と飛竜のいる作品を作り、世界観ルールを開く */
async function work(page, setting) {
  await page.evaluate(async (st) => {
    const q = Tsuzuri.Store.newProject('星の試し');
    const e = (t, n, f) => { const x = Tsuzuri.Lore.newEntry(t, n); Object.assign(x.fields, f || {}); q.entries.push(x); return x; };
    e('character', 'リオ'); e('character', 'ユウト', { origin: 'transfer' }); e('creature', '飛竜').figure = { preset: 'wyvern' };
    q.rules = q.rules || {}; q.rules.setting = Object.assign({ kind: 'planet' }, st);
    Tsuzuri.Store.normalize(q); await Tsuzuri.Store.saveProject(q); await Tsuzuri.App.openProject(q.id, 'lore'); Tsuzuri.App.navigate('lore', { tab: 'rules' });
  }, setting || {});
  await page.waitForSelector('.stage-body .field'); await page.waitForTimeout(250);
}
const press = (page, loc) => (page.viewportSize().width < 1000 ? loc.tap() : loc.click());
const field = (page, label) => page.locator('.stage-body .field', { has: page.locator('.field-label', { hasText: new RegExp('^' + label) }) }).first();
const put = async (page, label, v) => { const f = field(page, label).locator('input, textarea').first(); await f.scrollIntoViewIfNeeded(); await f.fill(String(v)); await page.waitForTimeout(450); };
const pick = async (page, label, v) => { await field(page, label).locator('select').first().selectOption(v); await page.waitForTimeout(450); };
const sum = (page) => page.locator('.stage-summary').innerText();
const list = (page) => page.$$eval('.stage-issue', (l) => l.map((x) => x.querySelector('.stage-lv').textContent + '：' + x.children[1].textContent));
const head = (page) => page.locator('.stage-issues-h').innerText();
const has = (l, re) => l.some((x) => re.test(x));

// ───────────────────────── 数字を変える ─────────────────────────
async function edit(browser) {
  for (const [name, dev] of [['スマートフォン', PHONE], ['パソコン', PC]]) {
    console.log(`数字を変える（${name}）`);
    const { ctx, page, errs } = await open(browser, dev); await work(page);
    ok(/酸素は地球の平地と同じ・水は約100℃で沸く/.test(await sum(page)), 'はじめは、地球と同じ空気と出る');
    ok(/食い違いは見つかりません/.test(await head(page)), 'はじめは、知らせがない');
    ok(/重力は地球と同じ/.test(await sum(page)), '重力が1倍のときは、「地球と同じ」とだけ出る');
    await put(page, '気圧', 0.5);
    ok(/酸素は地球の平地の約50%ぶん（標高 約5,500mと同じくらい）・水は約82℃で沸く/.test(await sum(page)), '気圧を0.5倍にすると、酸素の量・標高・水が沸く温度が出る');
    let l = await list(page); ok(has(l, /^注意：この星の酸素は、地球の平地の約50%ぶん/) && has(l, /^注意：.*ユウトは、慣れても/), '酸素が足りないことを、星の人と、地球から来た人物に分けて知らせる');
    await put(page, '気圧', 0.05); l = await list(page);
    ok(has(l, /^矛盾：この星の気圧は地球の0\.05倍しかなく/), '0.05倍では、宇宙服なしでは出られない（矛盾）'); ok(/水は約33℃で沸く/.test(await sum(page)), '水は約33℃で沸く');
    await put(page, '舞台のメモ', '人はドームの街に住む。'); ok(!has(await list(page), /宇宙服なしでは/), '「舞台のメモ」に理由を書くと、知らせが消える');
    await put(page, '舞台のメモ', ''); ok(has(await list(page), /宇宙服なしでは/), '理由を消すと、また出る');
    await put(page, '気圧', 1); await put(page, '大きさ', 0.5); l = await list(page);
    ok(has(l, /^注意：大きさ（地球の0\.5倍）に対して、重力（1倍）が強すぎます。.*約0\.82倍まで/), '小さい星に、強すぎる重力を知らせる');
    await put(page, '重力', 0.43); l = await list(page); ok(!has(l, /強すぎ|鉄でできた/), '勧めたくらいの重力にすると、その知らせが消える');
    ok(/重力は地球の0\.43倍（体重60kgの人が26kgぶんの重さに感じる）/.test(await sum(page)), '重力を変えると、体の重さの感じ方が出る');
    await put(page, '大きさ', 1); await put(page, '重力', 1); await put(page, '平均気温', -15);
    ok(has(await list(page), /^注意：この星の平均気温は−15℃ですが、液体の水の海があります/), '−15℃で、海が凍ることを知らせる');
    await put(page, '平均気温', 15); ok(/食い違いは見つかりません/.test(await head(page)), '元の数字に戻すと、知らせがなくなる');
    ok(await page.evaluate(() => { const s = Tsuzuri.App.project.rules.setting; return s.pressure === 1 && s.size === 1 && s.gravity === 1 && s.tempC === 15; }), '入れた数字は、そのまま作品に入る');
    ok(!errs.length, 'エラーなし ' + errs.join(' / ')); await ctx.close();
  }
}

// ───────────────────────── 「これでよい」で消す ─────────────────────────
async function fine(browser) {
  for (const [name, dev] of [['スマートフォン', PHONE], ['パソコン', PC]]) {
    console.log(`「これでよい」で、知らせを消す・もう一度出す（${name}）`);
    const { ctx, page, errs } = await open(browser, dev); await work(page, { pressure: 0.5, gravity: 2.2, size: 1.5 });
    const n0 = (await list(page)).length; const okBtn = (i) => page.locator('.stage-ok').nth(i); const back = page.locator('.stage-fine .btn'); const first = (await list(page))[0];
    ok(n0 === 5 && await page.locator('.stage-ok').count() === n0, `どの知らせにも「これでよい」がある（${n0}件）`);
    await okBtn(0).scrollIntoViewIfNeeded(); await press(page, okBtn(0)); await page.waitForTimeout(250);
    let l = await list(page); ok(l.length === n0 - 1 && !l.includes(first) && new RegExp(`設定の確かめ：${n0 - 1}件`).test(await head(page)), '押すと、その知らせだけが消える');
    ok(await page.evaluate(() => document.activeElement.matches('.stage-ok')), '次の知らせのボタンに移る');
    ok(/「これでよい」にした知らせ：1件/.test(await page.locator('.stage-fine').innerText()), 'いくつ消したかが、下に出る');
    await press(page, page.locator('#toast .toast-action')); await page.waitForTimeout(250); ok((await list(page)).includes(first) && !(await page.locator('.stage-fine').count()), '「元に戻す」で戻る');
    for (let i = 0; i < n0; i++) { await okBtn(0).scrollIntoViewIfNeeded(); await press(page, okBtn(0)); await page.waitForTimeout(150); }
    ok(!(await list(page)).length && /ほかに、食い違いは見つかりません/.test(await head(page)), '全部消すと、「ほかに、食い違いは見つかりません」と出る');
    ok(await page.evaluate(() => document.activeElement.matches('.stage-fine .btn')), '最後は「もう一度出す」に移る');
    await page.evaluate(() => Tsuzuri.App.saveNow()); await page.waitForTimeout(300); await page.reload(); await page.waitForFunction(() => window.Tsuzuri && Tsuzuri.App && Tsuzuri.App.project && document.querySelector('#view > *') && !document.getElementById('boot'), null, { timeout: 30000 });
    await page.evaluate(() => Tsuzuri.App.navigate('lore', { tab: 'rules' })); await page.waitForSelector('.stage-fine'); await page.waitForTimeout(250);
    ok(!(await list(page)).length, '開き直しても、消えたまま');
    await page.evaluate(() => { const p = Tsuzuri.App.project; Tsuzuri.App.navigate('lore', { id: p.entries.find((e) => e.name === 'ユウト').id }); }); await page.waitForSelector('.entry-name-input'); await page.waitForTimeout(300);
    ok(!(await page.locator('.stage-warn').count()), '人物の画面にも出ない');
    await page.evaluate(() => Tsuzuri.App.navigate('lore', { tab: 'rules' })); await page.waitForSelector('.stage-fine'); await page.waitForTimeout(250);
    await put(page, '気圧', 0.4); ok(has(await list(page), /約40%ぶん/), '数字を変えると、また確かめて知らせる'); await put(page, '気圧', 0.5); ok(!(await list(page)).length, '元の数字に戻すと、消したまま');
    await back.scrollIntoViewIfNeeded(); await press(page, back); await page.waitForTimeout(250); ok((await list(page)).length === n0 && !(await page.locator('.stage-fine').count()), '「もう一度出す」で、全部戻る');
    ok(!errs.length, 'エラーなし ' + errs.join(' / ')); await ctx.close();
  }
}

// ───────────────────────── 舞台・大気・水の種類 ─────────────────────────
async function kinds(browser) {
  console.log('舞台・大気・水の種類を変える');
  const { ctx, page, errs } = await open(browser, PHONE); await work(page);
  await pick(page, '大気', 'none'); ok(/空気がない（真空）。音は伝わらず、火も燃えない・水は液体でいられない/.test(await sum(page)), '真空：音・火・水のことが出る');
  let l = await list(page); ok(has(l, /^注意：大気がない（真空の）星では、液体の水は/) && has(l, /^矛盾：この星には大気がなく/) && has(l, /飛竜は翼で飛べません/), '真空：海・人・翼の食い違いを知らせる');
  await pick(page, '大気', 'rich'); ok(/酸素が地球より濃い.*火がつきやすく/.test(await sum(page)) && /食い違いは見つかりません/.test(await head(page)), '酸素が濃い：火のことだけが出る');
  await pick(page, '大気', 'earth'); await pick(page, '水', 'other'); await put(page, '海の液体', 'メタン');
  ok(has(await list(page), /^注意：.*メタンは約−161℃で気体になります。メタンの海にするなら、平均気温を−182℃〜−161℃に/), 'メタンの海：液体でいられる気温を知らせる');
  await put(page, '平均気温', -170); ok(!has(await list(page), /メタンは約/), 'その気温にすると消える');
  await put(page, '平均気温', 15); await put(page, '海の液体', '光る水'); ok(!has(await list(page), /気体|固まり/), '知らない液体には、何も言わない');
  await pick(page, '水', 'ice'); ok(has(await list(page), /^注意：この星の水は凍っている設定ですが、平均気温は15℃/), '凍った水と、暖かい気温の食い違い');
  await pick(page, '舞台', 'space'); ok(!/直径|地平線/.test(await sum(page)) && /酸素は/.test(await sum(page)), '宇宙船では、星の大きさは出さず、空気だけを出す');
  await pick(page, '舞台', 'japan'); ok(!(await sum(page)).trim() && !(await page.locator('.stage-help').isVisible()), '現代の日本では、星の数字も、めやすのボタンも出さない');
  await pick(page, '舞台', 'planet'); ok(/直径 約12,742km/.test(await sum(page)) && await page.locator('.stage-help').isVisible(), '別の惑星に戻すと、また出る');
  ok(!errs.length, 'エラーなし ' + errs.join(' / ')); await ctx.close();
}

// ───────────────────────── 人物・生物の画面 ─────────────────────────
async function people(browser) {
  console.log('人物・生物の画面に出る知らせ');
  const { ctx, page, errs } = await open(browser, PHONE); await work(page, { atmosphere: 'none', water: 'none' });
  await press(page, page.locator('.stage-issue', { hasText: '地球から体ごと来た' }).locator('.linkish')); await page.waitForSelector('.entry-name-input'); await page.waitForTimeout(300);
  ok(await page.locator('.entry-name-input').inputValue() === 'ユウト', '知らせの「ユウトを開く」で、その人物が開く');
  ok(/息ができません/.test(await page.locator('.stage-warn').innerText()), '人物の画面にも、息ができないことが出る');
  await page.evaluate(() => { const p = Tsuzuri.App.project; Tsuzuri.App.navigate('lore', { id: p.entries.find((e) => e.name === '飛竜').id }); }); await page.waitForFunction(() => document.querySelector('.entry-name-input') && document.querySelector('.entry-name-input').value === '飛竜');
  await page.waitForTimeout(300); const t = await page.locator('.stage-warn').innerText(); ok(/飛竜は息ができません/.test(t) && /翼で飛べません/.test(t), '生物の画面に、息と翼の食い違いが出る');
  ok(!errs.length, 'エラーなし ' + errs.join(' / ')); await ctx.close();
}

// ───────────────────────── 見やすさ・説明を開く ─────────────────────────
async function look(browser) {
  for (const [w, h, theme] of [[412, 860, 'light'], [360, 640, 'dark'], [320, 568, 'sepia'], [780, 360, 'light'], [1280, 820, 'dark']]) {
    const touch = w < 1000; console.log(`見やすさ：${w}×${h}・${theme}`);
    const { ctx, page, errs } = await open(browser, { viewport: { width: w, height: h }, isMobile: touch, hasTouch: touch }, { theme }); await work(page, { pressure: 0.5, size: 2, tempC: -15 });
    await press(page, page.locator('.stage-ok').first()); await page.waitForTimeout(250);
    await page.locator('.stage-help').scrollIntoViewIfNeeded(); await page.waitForTimeout(200);
    const r = await page.evaluate(() => {
      const L = (c) => { const v = (c.match(/[\d.]+/g) || []).map(Number); const f = v.slice(0, 3).map((x) => { x /= 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * f[0] + 0.7152 * f[1] + 0.0722 * f[2]; };
      const back = (e) => { for (let x = e; x; x = x.parentElement) { const c = getComputedStyle(x).backgroundColor; if (c && !/rgba\(0, 0, 0, 0\)|transparent/.test(c)) return c; } return 'rgb(255,255,255)'; };
      const ratio = (e) => { const a = L(getComputedStyle(e).color); const b = L(back(e)); return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05); };
      const all = [...document.querySelectorAll('.stage-summary > div, .stage-issue > span:nth-child(2), .stage-help .btn, .stage-ok, .stage-fine > span, .stage-fine .btn')];
      return { low: Math.min(...all.map(ratio)), small: Math.min(...all.map((e) => parseFloat(getComputedStyle(e).fontSize))), wide: document.documentElement.scrollWidth - innerWidth, out: all.filter((e) => { const q = e.getBoundingClientRect(); return q.width && (q.left < -1 || q.right > innerWidth + 1); }).length, btn: [...document.querySelectorAll('.stage-help .btn, .stage-ok, .stage-fine .btn')].map((e) => Math.round(e.getBoundingClientRect().height)) };
    });
    ok(r.low >= 4.5 && r.small >= 12.5, `文字が読める（いちばん低い濃さの差 ${r.low.toFixed(1)}・いちばん小さい字 ${r.small}px）`);
    ok(r.wide <= 0 && !r.out, '横にはみ出さない'); ok(r.btn.length > 4 && r.btn.every((x) => x >= (touch ? 44 : 26)), `ボタンの高さ ${r.btn}`);
    for (const [label, re] of [['数字のめやす', /星の大きさと重力は、どのくらいに/], ['計算のもと', /何をもとに計算していますか/]]) {
      const b = page.locator('.stage-help .btn', { hasText: label }); await press(page, b); await page.waitForSelector('.modal .ask-main'); await page.waitForTimeout(250);
      ok(re.test(await page.locator('.modal .ask-main').innerText()), `「${label}」で、その答えが開く`);
      await page.evaluate(() => [...document.querySelectorAll('.modal-header button[title="閉じる"]')].pop().click()); await page.waitForFunction(() => !document.querySelector('.modal')); await page.waitForTimeout(200);
      ok(await page.evaluate((t) => document.activeElement && document.activeElement.textContent.includes(t), label), '閉じると、押したボタンに戻る');
    }
    ok(!errs.length, 'エラーなし ' + errs.join(' / ')); await ctx.close();
  }
  console.log('めやすの答えから、もう1つの答えへ');
  const { ctx, page } = await open(browser, PHONE); await work(page); await press(page, page.locator('.stage-help .btn', { hasText: '数字のめやす' })); await page.waitForSelector('.modal .ask-main');
  await press(page, page.locator('.modal .ask-item', { hasText: '酸素・気圧・気温は' }).first()); await page.waitForTimeout(300);
  ok(/標高 約4,100mの山/.test(await page.locator('.modal .ask-main').innerText()), '「いっしょに見る」から、酸素・気圧・気温のめやすも開く'); await ctx.close();
}

// ───────────────────────── 1ファイル版 ─────────────────────────
async function file(browser) {
  console.log('1ファイル版（ファイルを直接開く）');
  const { ctx, page, errs } = await open(browser, PC, { url: DIST }); await work(page); await put(page, '気圧', 0.5);
  ok(/水は約82℃で沸く/.test(await sum(page)) && has(await list(page), /約50%ぶん/), '1ファイル版でも、同じ計算が出る'); ok(!errs.length, 'エラーなし ' + errs.join(' / ')); await ctx.close();
}

const ALL = { edit, fine, kinds, people, look, file };
(async () => {
  const browser = await chromium.launch();
  try { for (const k of Object.keys(ALL)) if (!ONLY.length || ONLY.includes(k)) await ALL[k](browser); } catch (e) { ng++; console.log('  ✗ 途中で止まりました：' + e.stack); }
  await browser.close();
  console.log(ng ? 'うまくいかない所があります' : 'すべて成功'); process.exit(ng ? 1 : 0);
})();
