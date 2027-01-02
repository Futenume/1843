// 三人称の視点人物（一元視点・多元視点）のチェックを、画面を動かして確かめる。
//   python3 -m http.server 8765 &   （リポジトリ直下で） のあとに  node tests/e2e-pov.js
//   E2E_ONLY=set,check で、その組だけを動かす（set, check, list, safe, phone）
// ・世界観ルールの「語り手」で「三人称・多元視点」を選べる
// ・執筆画面の「設定チェック」で、その話の視点人物を選べる
// ・視点人物以外の心の中が地の文にあると、指摘が出る。外から見た様子では出ない
// ・「話ごとの視点人物を調べる」で、話ごとの視点が一覧になる
// ・神視点・一人称では出ない。設定でオフにもできる
// ・幅360pxのスマートフォンでも、はみ出さない
const { chromium } = require('playwright');
const BASE = process.env.BASE_URL || 'http://127.0.0.1:8765/index.html';
const ONLY = (process.env.E2E_ONLY || '').split(',').filter(Boolean);
const PC = { viewport: { width: 1280, height: 820 } };
const PHONE = { viewport: { width: 360, height: 740 }, isMobile: true, hasTouch: true };
let ng = 0;
const ok = (c, m) => { if (!c) ng++; console.log((c ? '  ✓ ' : '  ✗ ') + m); };
const started = (page) => page.waitForFunction(() => window.Tsuzuri && Tsuzuri.App && Tsuzuri.App.openProject && !document.getElementById('boot'));

/** 三人称の本文。リオの視点で書いてあるが、3行目だけマルタの心の中に入ってしまっている */
const SLIP = [
  '　リオは門の前で立ち止まった。中からは、かすかに人の声が聞こえる。',
  '　だれかが待っているのだ、とリオは思った。',
  '　マルタは内心では、この門をくぐりたくなかった。',
].join('\n');
/** 外から見た様子だけで書いた本文（指摘が出てはいけない） */
const CLEAN = [
  '　リオは門の前で立ち止まった。中からは、かすかに人の声が聞こえる。',
  '　だれかが待っているのだ、とリオは思った。',
  '　マルタは不満そうに唇を曲げ、先に歩き出した。',
  '　マルタは驚いたように目を見開いた。',
  '　その背中を見て、リオは少しだけ安心した。',
].join('\n');

async function setup(browser, dev) {
  const ctx = await browser.newContext(Object.assign({ serviceWorkers: 'block', locale: 'ja-JP', timezoneId: 'Asia/Tokyo' }, dev || PC));
  await ctx.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
  await ctx.addInitScript(() => {
    if (!/^(http|file)/.test(location.protocol)) return;
    try {
      ['tourAutoStarted', 'tourOffered', 'renameNoticed', 'tipsOff'].forEach((k) => localStorage.setItem('tsuzuri.' + k, 'true'));
      localStorage.setItem('tsuzuri.tutorialVer', '4'); localStorage.setItem('tsuzuri.newsSeen', '"2999-01-01"');
      // 書く画面を開いたときから「設定チェック」のタブを出しておく
      localStorage.setItem('tsuzuri.editorPref', JSON.stringify({ panelTab: 'cons', hidePanel: false, typewriter: true }));
    } catch (e) { /* なし */ }
  });
  const page = await ctx.newPage(); const errs = []; page.on('pageerror', (e) => errs.push(e.message));
  await page.goto(BASE); await started(page);
  return { ctx, page, errs };
}

/**
 * 人物2人と本文1話を持つ作品を作って開く。
 * @param {string} nar 作品の語り手（'third' | 'multi' | 'omniscient' | 'first' | 'auto'）
 */
const makeWork = (page, body, nar, pov) => page.evaluate(async ([text, narrator, povId]) => {
  const S = Tsuzuri.Store;
  const p = S.newProject('視点のためし');
  S.normalize(p);
  p.entries = [
    { id: 'p-rio', type: 'character', name: 'リオ' },
    { id: 'p-mar', type: 'character', name: 'マルタ' },
  ];
  p.rules.narrator = narrator;
  p.chapters[0].title = '門';
  p.chapters[0].body = text;
  if (povId) p.chapters[0].pov = povId;
  S.normalize(p);
  await S.saveProject(p);
  await Tsuzuri.App.openProject(p.id, 'write');
  return p.id;
}, [body, nar, pov || '']);

/** 設定チェックのタブを開いて、語り手の箱を広げる */
async function openCons(page) {
  const tab = page.locator('.panel-tabs .tab[data-tab="cons"]');
  await tab.waitFor({ state: 'attached' });
  await tab.evaluate((el) => el.click());
  // スマートフォンでは引き出しなので、閉じていたら開く
  if (!(await page.locator('.narrator-box').first().isVisible())) {
    await page.getByRole('button', { name: '添削パネルを表示/隠す' }).first().click();
  }
  await page.waitForSelector('.narrator-box', { state: 'visible' });
  const box = page.locator('.narrator-box').first();
  if (!(await box.evaluate((el) => el.open))) await box.locator('summary').click();
  return box;
}
/** エンジンを直に呼んで、指摘だけを見る（画面の作りに左右されないように） */
const povIssues = (page, body, nar, pov) => page.evaluate(([text, narrator, povId]) => {
  const p = Tsuzuri.App.project;
  const res = Tsuzuri.Consistency.check(text, {
    entries: p.entries, rules: p.rules, chapterNo: 1, narrator, pov: povId, enabled: {},
  });
  return res.issues.filter((i) => i.ruleId === 'pov-inside' || i.ruleId === 'pov-scene')
    .map((i) => i.ruleId + '|' + i.text + '|' + i.message);
}, [body, nar, pov || '']);

async function groupSet(browser) {
  console.log('［語り手と視点人物を選ぶ］');
  const { ctx, page, errs } = await setup(browser);
  await makeWork(page, SLIP, 'multi');
  const box = await openCons(page);
  const sel = box.locator('select').first();
  const opts = await box.locator('select').first().locator('option').allTextContents();
  ok(opts.some((t) => /多元視点/.test(t)), '話の語り手に「三人称・多元視点」がある');
  const povSel = box.locator('select').nth(1);
  ok(await povSel.count() === 1, '「この話の視点人物」を選ぶ所が出る');
  const names = await povSel.locator('option').allTextContents();
  ok(names.some((t) => /リオ/.test(t)) && names.some((t) => /マルタ/.test(t)), '設定資料の人物が並ぶ');
  ok(names.some((t) => /自動/.test(t)), '「自動（本文から見当をつける）」も選べる');
  await povSel.selectOption({ label: 'リオ' });
  await page.waitForTimeout(1200);
  const saved = await page.evaluate(async () => {
    const p = await Tsuzuri.Store.loadProject(Tsuzuri.App.project.id);
    return p.chapters[0].pov;
  });
  ok(saved === 'p-rio', '選んだ視点人物が保存される');
  ok((await box.textContent()).indexOf('場面') >= 0, '読み取った場面の数が出る');
  await sel.selectOption('omniscient');
  await page.waitForTimeout(600);
  ok(await box.locator('select').nth(1).count() === 0, '神視点にすると、視点人物の欄は消える');
  ok(errs.length === 0, 'エラーは出ない' + (errs[0] || ''));
  await ctx.close();
}

async function groupCheck(browser) {
  console.log('［視点のブレを見つける］');
  const { ctx, page, errs } = await setup(browser);
  await makeWork(page, SLIP, 'multi', 'p-rio');
  const slip = await povIssues(page, SLIP, 'multi', 'p-rio');
  ok(slip.length >= 1, 'ほかの人の心の中を見つける');
  ok(slip.some((s) => /pov-inside\|内心/.test(s)), '「内心」を指摘する');
  ok(slip.some((s) => /マルタの心の中/.test(s)), 'だれの心の中かを、指摘の文に書く');
  ok(slip.some((s) => /リオの視点/.test(s)), 'この場面の視点人物も、指摘の文に書く');

  const clean = await povIssues(page, CLEAN, 'multi', 'p-rio');
  ok(clean.length === 0, '外から見た様子（そう・ように）では、指摘しない：' + clean.join('／'));

  const god = await povIssues(page, SLIP, 'omniscient', 'p-rio');
  ok(god.length === 0, '神視点では指摘しない');
  const first = await povIssues(page, SLIP, 'first', 'p-rio');
  ok(first.length === 0, '一人称では指摘しない');

  // 台詞の中の気持ちは、そのまま
  const talk = '　リオは黙っていた。\n　マルタは「うれしかった」と言った。';
  ok((await povIssues(page, talk, 'multi', 'p-rio')).length === 0, '台詞の中の気持ちは、指摘しない');

  // 一元視点で、話の中で視点が変わる
  const two = '　マルタは、もう戻れないと覚悟した。\n\n　リオは窓の外を見た。もう戻れない、と思った。';
  const oneEye = await povIssues(page, two, 'third', '');
  ok(oneEye.some((s) => /pov-scene/.test(s) && /一元視点/.test(s)), '一元視点で視点人物が変わると知らせる');
  ok((await povIssues(page, two, 'multi', '')).length === 0, '多元視点なら、場面ごとに変わってもよい');

  // 書く画面にも出る
  await page.waitForTimeout(1500);
  const shown = await page.evaluate(() => Array.from(document.querySelectorAll('.issue-msg')).map((e) => e.textContent).join('\n'));
  ok(/心の中/.test(shown), '書く画面の「設定チェック」にも出る');
  ok(errs.length === 0, 'エラーは出ない' + (errs[0] || ''));
  await ctx.close();
}

async function groupList(browser) {
  console.log('［話ごとの視点人物の一覧］');
  const { ctx, page, errs } = await setup(browser);
  await makeWork(page, SLIP, 'multi', 'p-rio');
  await page.evaluate(async () => {
    const p = Tsuzuri.App.project;
    p.chapters.push(Object.assign(Tsuzuri.Store.newChapter('地図'),
      { id: 'c2', body: '　マルタは地図を広げ、この道でいいと確信した。', pov: '' }));
    Tsuzuri.Store.normalize(p);
    await Tsuzuri.Store.saveProject(p);
    Tsuzuri.App.navigate('lore', { tab: 'rules' });
  });
  await page.waitForTimeout(400);
  const btn = page.getByRole('button', { name: '話ごとの視点人物を調べる' });
  ok(await btn.count() === 1, '世界観ルールに「話ごとの視点人物を調べる」がある');
  await btn.first().click();
  await page.waitForSelector('.pov-box .hit-row');
  const rows = await page.locator('.pov-box .hit-row').allTextContents();
  ok(rows.length === 2, '話の数だけ並ぶ（' + rows.length + '）');
  ok(/リオの視点/.test(rows[0]), '第1話はリオの視点');
  ok(/指定：リオ/.test(rows[0]), '指定した視点人物も出る');
  ok(/ほかの人の心の中/.test(rows[0]), 'ブレの数が出る');
  ok(/マルタの視点/.test(rows[1]), '指定のない話は、本文から見当をつける');
  const sum = await page.locator('.pov-box p').first().textContent();
  ok(/リオ\s*1話/.test(sum) && /マルタ\s*1話/.test(sum), 'だれの視点が何話あるかの合計が出る：' + sum);
  await page.locator('.pov-box .hit-row').first().click();
  await page.waitForTimeout(400);
  ok(await page.locator('textarea.editor-input').count() === 1, '押すと、その話へ移る');
  ok(errs.length === 0, 'エラーは出ない' + (errs[0] || ''));
  await ctx.close();
}

async function groupSafe(browser) {
  console.log('［守り・設定］');
  const { ctx, page, errs } = await setup(browser);
  await makeWork(page, SLIP, 'multi', 'p-rio');
  // 設定でオフにできる
  const off = await page.evaluate(() => {
    const p = Tsuzuri.App.project;
    const res = Tsuzuri.Consistency.check(p.chapters[0].body, {
      entries: p.entries, rules: p.rules, chapterNo: 1, narrator: 'multi', pov: 'p-rio',
      enabled: { 'pov-inside': false, 'pov-scene': false },
    });
    return res.issues.filter((i) => String(i.ruleId).indexOf('pov-') === 0).length;
  });
  ok(off === 0, '設定でオフにすると、指摘が出ない');
  // 設定画面に2つの項目が並ぶ
  const names = await page.evaluate(() => Tsuzuri.Consistency.RULES.map((r) => r.name));
  ok(names.indexOf('視点人物以外の心の中') >= 0, '設定の一覧に「視点人物以外の心の中」がある');
  ok(names.indexOf('場面ごとの視点人物') >= 0, '設定の一覧に「場面ごとの視点人物」がある');
  // 人物を登録していない作品でも落ちない
  const none = await page.evaluate(() => {
    const out = Tsuzuri.Consistency.check('　だれかが門の前に立っていた。不安だった。', {
      entries: [], rules: { ng: [] }, chapterNo: 1, narrator: 'multi', pov: '', enabled: {},
    });
    return out.issues.length;
  });
  ok(none === 0, '人物を登録していなくても、落ちない');
  // 長い本文でも遅くならない
  const ms = await page.evaluate(() => {
    const p = Tsuzuri.App.project;
    const body = ('　リオは門の前で立ち止まった。だれかが待っている、とリオは思った。\n　マルタは内心、帰りたかった。\n\n').repeat(400);
    const t0 = performance.now();
    Tsuzuri.Consistency.check(body, { entries: p.entries, rules: p.rules, chapterNo: 1, narrator: 'multi', pov: 'p-rio', enabled: {} });
    return Math.round(performance.now() - t0);
  });
  ok(ms < 3000, '約5万字でも、3秒より速い（' + ms + 'ミリ秒）');
  ok(errs.length === 0, 'エラーは出ない' + (errs[0] || ''));
  await ctx.close();
}

async function groupPhone(browser) {
  console.log('［スマートフォン］');
  const { ctx, page, errs } = await setup(browser, PHONE);
  await makeWork(page, SLIP, 'multi', 'p-rio');
  const box = await openCons(page);
  const over = await page.evaluate(() => {
    const el = document.querySelector('.narrator-box');
    return el ? el.scrollWidth > el.clientWidth + 2 : true;
  });
  ok(!over, '語り手の箱が、右へはみ出さない');
  ok(await box.locator('select').nth(1).count() === 1, 'スマートフォンでも視点人物を選べる');
  await page.evaluate(() => Tsuzuri.App.navigate('lore', { tab: 'rules' }));
  await page.waitForTimeout(400);
  await page.getByRole('button', { name: '話ごとの視点人物を調べる' }).first().click();
  await page.waitForSelector('.pov-box .hit-row');
  const wide = await page.evaluate(() => {
    const el = document.querySelector('.pov-box');
    return el ? el.scrollWidth > el.clientWidth + 2 : true;
  });
  ok(!wide, '視点人物の一覧も、はみ出さない');
  ok(errs.length === 0, 'エラーは出ない' + (errs[0] || ''));
  await ctx.close();
}

(async () => {
  const browser = await chromium.launch();
  const all = { set: groupSet, check: groupCheck, list: groupList, safe: groupSafe, phone: groupPhone };
  for (const k of Object.keys(all)) if (!ONLY.length || ONLY.indexOf(k) >= 0) await all[k](browser);
  await browser.close();
  console.log(ng ? `\nNG ${ng}件` : '\nすべて通りました');
  process.exit(ng ? 1 : 0);
})();
