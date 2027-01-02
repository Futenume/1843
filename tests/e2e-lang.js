// 画面の言葉（英語・韓国語・中国語）と、作品の言葉
//   python3 -m http.server 8765 &   （リポジトリ直下で） のあとに  node tests/e2e-lang.js
//   E2E_ONLY=screen,work で、その組だけを動かす（screen, keep, work, proof, phone）
// ・画面の言葉を変えても、作品に書いた文・題名・設定資料の名前は、そのまま（訳さない）
// ・訳していない所は、日本語のまま出る（「全部訳してある」とは書かない）
// ・作品の言葉を英語にすると、日本語だけの添削ルールが出ない・縦書きのボタンが消える
const { chromium } = require('playwright');
const BASE = process.env.BASE_URL || 'http://127.0.0.1:8765/index.html';
const ONLY = (process.env.E2E_ONLY || '').split(',').filter(Boolean);
const PHONE = { viewport: { width: 360, height: 740 }, isMobile: true, hasTouch: true };
const PC = { viewport: { width: 1280, height: 820 } };
let ng = 0;
const ok = (c, m) => { if (!c) ng++; console.log((c ? '  ✓ ' : '  ✗ ') + m); };

async function open(browser, dev) {
  const ctx = await browser.newContext(Object.assign({ serviceWorkers: 'block', locale: 'ja-JP', timezoneId: 'Asia/Tokyo' }, dev));
  await ctx.addInitScript(() => {
    if (!/^(http|file)/.test(location.protocol)) return;
    try {
      ['tourAutoStarted', 'tourOffered', 'renameNoticed', 'tipsOff'].forEach((k) => localStorage.setItem('tsuzuri.' + k, 'true'));
      localStorage.setItem('tsuzuri.tutorialVer', '4'); localStorage.setItem('tsuzuri.newsSeen', '"2999-01-01"');
    } catch (e) { /* なし */ }
  });
  await ctx.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
  const errs = [], out = [];
  const page = await ctx.newPage(); page.setDefaultTimeout(15000);
  page.on('pageerror', (e) => errs.push(e.message));
  page.on('request', (r) => { if (/^https?:/.test(r.url())) { const n = new URL(r.url()).hostname; if (!/^(127\.0\.0\.1|localhost)$/.test(n) && !/^fonts\./.test(n)) out.push(r.url()); } });
  await page.goto(BASE);
  await page.waitForFunction(() => window.Tsuzuri && Tsuzuri.App && Tsuzuri.App.openProject && !document.getElementById('boot'));
  return { ctx, page, errs, out };
}

/** 作品を1つ作って開く */
async function work(page, title, body) {
  await page.evaluate(async (a) => {
    const p = Tsuzuri.Store.newProject(a.t);
    p.chapters[0].title = '第一話'; p.chapters[0].body = a.b;
    p.entries.push(Object.assign(Tsuzuri.Store.newEntry ? Tsuzuri.Store.newEntry('person') : { id: 'e1', kind: 'person' }, { name: '綾瀬菫' }));
    Tsuzuri.Store.normalize(p); await Tsuzuri.Store.saveProject(p); await Tsuzuri.App.openProject(p.id, 'write');
  }, { t: title, b: body });
  await page.waitForTimeout(250);
}

/** 画面の言葉を変える（設定を通さず、部品をそのまま動かす） */
const setLang = async (page, code) => {
  await page.evaluate(async (c) => { await Tsuzuri.I18N.set(c); Tsuzuri.App.navigate(Tsuzuri.App.route, Tsuzuri.App.params); }, code);
  await page.waitForTimeout(250);
};

async function main() {
  const browser = await chromium.launch();
  const run = (k) => !ONLY.length || ONLY.includes(k);

  if (run('screen')) {
    console.log('■ 画面の言葉を英語にする');
    const { ctx, page, errs, out } = await open(browser, PC);
    ok((await page.evaluate(() => Tsuzuri.I18N.now())) === 'ja', 'はじめは日本語');
    ok((await page.evaluate(() => Tsuzuri.I18N.size())) === 0, 'はじめは、表を1つも読み込んでいない');
    await setLang(page, 'en');
    ok((await page.evaluate(() => Tsuzuri.I18N.now())) === 'en', '英語にした');
    ok((await page.getAttribute('html', 'lang')) === 'en', '<html lang> が en になる');
    const nav = await page.locator('.nav-item').allInnerTexts();
    ok(nav.join('／').includes('Works') || nav.join('／').includes('Settings'), 'メニューが英語になる：' + nav.slice(0, 4).join('／'));
    ok(await page.locator('text=New work').first().isVisible().catch(() => false), '「新しい作品」が New work になる');
    ok((await page.evaluate(() => Tsuzuri.I18N.size())) >= 600, '英語の表を読み込んだ（' + (await page.evaluate(() => Tsuzuri.I18N.size())) + ' 語）');
    // 読み込むのは、選んだ1つだけ
    await setLang(page, 'ko');
    ok((await page.getAttribute('html', 'lang')) === 'ko', '韓国語にすると <html lang> が ko');
    ok(nav.length > 0 && (await page.locator('.nav-item').allInnerTexts()).join('').includes('설정'), 'メニューが韓国語になる');
    await setLang(page, 'zht');
    ok((await page.getAttribute('html', 'lang')) === 'zh-Hant', '繁体字にすると <html lang> が zh-Hant');
    await setLang(page, 'ja');
    ok((await page.locator('.nav-item').allInnerTexts()).join('').includes('設定'), '日本語に戻せる');
    ok(!out.length, '外へは何も送らない' + (out.length ? '：' + out[0] : ''));
    ok(!errs.length, 'エラーなし' + (errs.length ? '：' + errs[0] : ''));
    await ctx.close();
  }

  if (run('keep')) {
    console.log('■ 書いた人の言葉は、訳さない');
    const { ctx, page, errs } = await open(browser, PC);
    await work(page, '夜の図書館', '　灯がひとつ。彼は本を開いた。');
    await setLang(page, 'en');
    ok((await page.locator('.project-title-btn').innerText()).includes('夜の図書館'), '作品の題名は、そのまま');
    ok((await page.locator('textarea.editor-input').first().inputValue()).includes('灯がひとつ'), '本文は、そのまま');
    const chapters = (await page.locator('.chapter-name').allInnerTexts()).join('／');
    ok(chapters.includes('第一話'), '話の題も、そのまま：' + chapters);
    await page.evaluate(() => Tsuzuri.App.navigate('lore', { work: Tsuzuri.App.project.id }));
    await page.waitForTimeout(400);
    ok((await page.locator('body').innerText()).includes('綾瀬菫'), '設定資料に書いた名前も、そのまま');
    ok(!errs.length, 'エラーなし' + (errs.length ? '：' + errs[0] : ''));
    await ctx.close();
  }

  if (run('work')) {
    console.log('■ 作品の言葉');
    const { ctx, page, errs } = await open(browser, PC);
    await work(page, 'The Night Library', 'A single lamp in the night library. He opened the book.');
    ok((await page.evaluate(() => Tsuzuri.WorkLang.of(Tsuzuri.App.project))) === 'ja', 'はじめは日本語');
    // 画面の上の題名 →「作品の言葉」
    await page.locator('.project-title-btn').click();
    const items = await page.locator('.popmenu-item').allInnerTexts();
    ok(items.join('／').includes('作品の言葉'), 'メニューに「作品の言葉」がある：' + items.join('／'));
    await page.locator('.popmenu-item', { hasText: '作品の言葉' }).click();
    await page.waitForSelector('.modal .lang-picks');
    ok((await page.locator('.modal h2').innerText()) === '作品の言葉', '画面が開く');
    await page.locator('.lang-pick[data-v="en"]').click();
    const lines = (await page.locator('.wl-changes li').allInnerTexts()).join('／');
    ok(lines.includes('語数'), '何が変わるかを書いてある：' + lines.slice(0, 40));
    ok(lines.includes('字下げしません'), '字下げのことも書いてある');
    await page.locator('.modal-footer button', { hasText: 'この言葉にする' }).click();
    await page.waitForTimeout(400);
    ok((await page.evaluate(() => Tsuzuri.WorkLang.of(Tsuzuri.App.project))) === 'en', '作品の言葉が英語になった');
    ok(!(await page.locator('button[title*="縦書き"]').first().isVisible().catch(() => false)), '縦書きのボタンが出ない');
    // 統計（語数が出る・原稿用紙は出ない）
    await page.locator('.panel-tab, .tabs .tab', { hasText: '統計' }).first().click().catch(() => {});
    await page.waitForTimeout(400);
    const stats = await page.locator('.stat-grid').first().innerText().catch(() => '');
    ok(/語/.test(stats), '語数が出る');
    ok(!/原稿用紙/.test(stats), '原稿用紙換算は出ない');
    // 日本語に戻せる
    await page.evaluate(() => { Tsuzuri.WorkLang.set(Tsuzuri.App.project, 'ja'); Tsuzuri.App.touch(); });
    ok((await page.evaluate(() => Tsuzuri.App.project.lang === undefined)), '日本語に戻すと、しるしを消す');
    ok(!errs.length, 'エラーなし' + (errs.length ? '：' + errs[0] : ''));
    await ctx.close();
  }

  if (run('proof')) {
    console.log('■ 添削：作品の言葉で、見るルールを変える');
    const { ctx, page, errs } = await open(browser, PC);
    await work(page, 'Test', '　彼は部屋に入る。食べれるものを探した。');
    const ja = await page.evaluate(() => Tsuzuri.Proofread.proofread('　彼は部屋に入る。食べれるものを探した。', {}).map((x) => x.ruleId));
    const en = await page.evaluate(() => Tsuzuri.Proofread.proofread('　彼は部屋に入る。食べれるものを探した。', { lang: 'en' }).map((x) => x.ruleId));
    ok(ja.includes('ranuki'), '日本語の作品では「ら抜き言葉」を指摘する');
    ok(!en.includes('ranuki'), '英語の作品では指摘しない');
    const br = await page.evaluate(() => Tsuzuri.Proofread.proofread('「ここが閉じていない。', { lang: 'en' }).map((x) => x.ruleId));
    ok(br.includes('brackets'), 'かっこの対応は、どの言葉でも見る');
    ok(!errs.length, 'エラーなし' + (errs.length ? '：' + errs[0] : ''));
    await ctx.close();
  }

  if (run('phone')) {
    console.log('■ スマホで、画面の言葉を選ぶ');
    const { ctx, page, errs } = await open(browser, PHONE);
    await page.evaluate(() => Tsuzuri.App.openSettings('view'));
    await page.waitForSelector('.lang-picks');
    const picks = await page.locator('.lang-pick').count();
    ok(picks === 5, '5つの言葉から選べる（いま ' + picks + '）');
    const box = await page.locator('.lang-pick').first().boundingBox();
    ok(box && box.height >= 44, '押す所が 44px 以上（' + (box ? Math.round(box.height) : 0) + 'px）');
    ok((await page.locator('.lang-settings .field-hint').last().innerText()).includes('日本語のまま'),
      '訳していない所は日本語のままだと書いてある');
    await page.locator('.lang-pick[data-v="en"]').click();
    await page.waitForTimeout(700);
    ok((await page.evaluate(() => Tsuzuri.I18N.now())) === 'en', '選ぶと英語になる');
    ok(await page.locator('.settings .lang-picks').isVisible().catch(() => false), '設定の画面が開いたままになる');
    ok(!errs.length, 'エラーなし' + (errs.length ? '：' + errs[0] : ''));
    await ctx.close();
  }

  await browser.close();
  console.log(ng ? '\n✗ ' + ng + ' 件' : '\n✓ すべて通りました');
  process.exit(ng ? 1 : 0);
}
main().catch((e) => { console.error(e); process.exit(1); });
