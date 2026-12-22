// バックアップの説明（どこに入るか・どこへも送らないこと・見つけ方・戻し方）の確認（任意）。Playwright が必要です。
//   node tools/build.mjs のあとで python3 -m http.server 8765 &   （リポジトリ直下で）
//   node tests/e2e-backup.js
// ・書き出す前の画面と、書き出したあとの画面に、「入る所」「夢筆からは、どこにも送りません」「見つけ方」が出る
// ・その言葉が本当か：書き出す間に、ブラウザが外へ何も送らないこと（通信が1つも無いこと）を確かめる
// ・端末に合わせて見つけ方が変わる（スマートフォンの Chrome・アプリとして開いたとき・iPhone・パソコン）
// ・設定の「データ」・作品の一覧のお知らせ・「使い方」のよくある質問でも読める
// ・「今ある作品は消えません」「（読み込み）が付いて加わります」も、本当にそうなるかを確かめる
const { chromium, devices } = require('playwright');
const fs = require('fs');
function ok(c, m) { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) process.exitCode = 1; }
const BASE = process.env.BASE_URL || 'http://127.0.0.1:8765/index.html';
const NOWHERE = '夢筆からは、どこにも送';

async function open(browser, options, more) {
  const ctx = await browser.newContext(Object.assign({ acceptDownloads: true, serviceWorkers: 'block' }, options));
  await ctx.addInitScript((app) => {
    try { localStorage.setItem('tsuzuri.tourAutoStarted', 'true'); localStorage.setItem('tsuzuri.tutorialVer', '4'); localStorage.setItem('tsuzuri.tipsOff', 'true'); } catch (e) { /* なし */ } // 初回のツアーは出さない
    if (app) { // ホーム画面のアプリとして開いているとき
      const orig = window.matchMedia.bind(window);
      window.matchMedia = (q) => (/display-mode: standalone/.test(q) ? { matches: true, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} } : orig(q));
    }
  }, !!(more && more.app));
  const page = await ctx.newPage();
  await page.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
  const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  await page.goto(BASE);
  await page.waitForFunction(() => window.Tsuzuri && window.Tsuzuri.App && !document.querySelector('.boot'), null, { timeout: 15000 }).catch(() => {});
  // アプリが付けたファイル名を見る（ヘッドレスの Chromium は、日本語のファイル名を「download」と報告するため）
  await page.evaluate(() => { const U = Tsuzuri.UI; const orig = U.download; window.__dl = []; U.download = function (name, content, type) { window.__dl.push(name); return orig.call(this, name, content, type); }; });
  await page.getByRole('button', { name: 'サンプル作品を開く' }).click();
  await page.waitForSelector('.editor-input');
  await page.waitForTimeout(300);
  return { ctx, page, errs };
}
const last = (page) => page.locator('.modal').last();
/** 画面の中に、はみ出し・小さすぎる字・小さすぎる押す所が無いか */
const looks = (page) => page.evaluate(() => {
  const m = [...document.querySelectorAll('.modal')].pop();
  const bd = m.querySelector('.modal-body');
  const seen = (e) => e.getClientRects().length > 0;
  const small = [...bd.querySelectorAll('.bk-dialog p, .bk-dialog li, .bk-guide p, .bk-guide li, .bk-where p, .bk-line')].filter((e) => seen(e) && parseFloat(getComputedStyle(e).fontSize) < 12.4).length;
  const taps = matchMedia('(pointer: coarse)').matches ? [...bd.querySelectorAll('summary')].filter((e) => seen(e) && e.getBoundingClientRect().height < 43.5).map((e) => e.textContent.slice(0, 12)) : [];
  return { side: bd.scrollWidth - bd.clientWidth, small, taps };
});

/** 1つの作品を書き出す：前の画面 → 書き出す → 終わった画面。kind：端末の種類 */
async function one(browser, name, options, want, more) {
  console.log(name);
  const { ctx, page, errs } = await open(browser, options, more);
  await page.locator('#top-actions button[title="書き出し・バックアップ"]').click();
  await page.locator('.popmenu-item', { hasText: '作品のバックアップ（.json）' }).click();
  await last(page).getByRole('button', { name: 'かけずに書き出す' }).waitFor();
  const before = await last(page).textContent();
  ok(before.includes(want.place) && before.includes(NOWHERE + 'りません'), `書き出す前の画面に、入る所（${want.place}）と「どこにも送りません」が出る`);
  // 書き出す間の通信を数える（blob: は、ページの中で作ったファイル）
  const net = [];
  const onReq = (r) => { if (!/^(blob|data):/.test(r.url())) net.push(r.method() + ' ' + r.url()); };
  page.on('request', onReq);
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 15000 }), last(page).getByRole('button', { name: 'かけずに書き出す' }).click()]);
  await last(page).getByText('バックアップを書き出しました').waitFor();
  await page.waitForTimeout(600);
  page.off('request', onReq);
  ok(net.length === 0, '書き出す間に、外へは何も送らない（通信 ' + net.length + ' 件）' + net.join(' '));
  const file = await page.evaluate(() => window.__dl[window.__dl.length - 1]);
  const done = await last(page).textContent();
  ok(/^星降る王国の見習い騎士.*_\d{4}-\d{2}-\d{2}\.tsuzuri\.json$/.test(file) && done.includes(file), 'できたファイルの名前が、画面に出る（' + file + '）');
  ok(done.includes(want.place) && done.includes('送った先：なし') && done.includes(NOWHERE + 'っていません'), '書き出したあとの画面に、入った所と「どこにも送っていません」が出る');
  ok(want.find.every((s) => done.includes(s)) && want.not.every((s) => !done.includes(s)), '見つけ方が、この端末に合っている（' + want.find.join('・') + '）');
  ok(done.includes('パスワードをかけていないので') && done.includes('人に渡さないでください'), 'パスワードなしのファイルは、だれでも読めることと、人に渡さないことを書く');
  ok(want.cloud ? done.includes(want.cloud) && done.includes('夢筆が送るのではありません') : !done.includes('夢筆が送るのではありません'), want.cloud ? '端末の設定でクラウドに写ることがあるのも、隠さずに書く（' + want.cloud + '）' : 'クラウドへ写す働きの無いパソコンでは、その話を出さない');
  const l = await looks(page);
  ok(l.side <= 0 && !l.small && !l.taps.length, '横にはみ出さず、字も押す所も小さすぎない ' + JSON.stringify(l));
  ok(await page.evaluate(() => { const m = [...document.querySelectorAll('.modal')].pop(); const a = document.activeElement; return m.contains(a) && a.textContent.trim() === '閉じる'; }), '終わった画面の「閉じる」に移る（キーボードでも、すぐ閉じられる）');
  await page.keyboard.press('Escape');
  ok(await page.locator('.modal').count() === 0, 'Esc で閉じて、書く画面に戻る');
  ok(errs.length === 0, 'エラーなし ' + errs.join(' / '));
  const file2 = await dl.path();
  return { ctx, page, errs, file: file2 };
}

(async () => {
  const browser = await chromium.launch();
  const phone = devices['Galaxy S24'] || devices['Galaxy S9+'];

  // ── スマートフォン（Chrome のタブ）
  const a = await one(browser, 'スマートフォンの Chrome', phone, { place: 'この端末の「ダウンロード」フォルダ', find: ['Chrome で見る', '右上の ︙ を押します', 'マイファイル'], not: ['ホーム画面から'], cloud: '自分の Google ドライブ' });
  {
    const page = a.page;
    // パスワードをかけたとき
    await page.evaluate(() => { Tsuzuri.App.exportBackup(); });
    await last(page).getByRole('button', { name: 'パスワードをかけて書き出す' }).click();
    await page.waitForSelector('.pw-form');
    const pw = 'hoshi furu yoru ni kaku monogatari';
    const i = last(page).locator('input[autocomplete="new-password"]');
    await i.nth(0).fill(pw); await i.nth(1).fill(pw);
    const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }), last(page).locator('button[type="submit"]').click()]);
    await last(page).getByText('バックアップを書き出しました').waitFor();
    const t = await last(page).textContent();
    const name = await page.evaluate(() => window.__dl[window.__dl.length - 1]);
    ok(/_パスワード付き\.tsuzuri\.json$/.test(name) && t.includes(name), 'パスワードをかけると、名前に「パスワード付き」が付く（' + name + '）');
    ok(t.includes('いま決めたパスワードがいります') && !t.includes('パスワードをかけていない'), '開くにはパスワードがいることを書く');
    ok(!fs.readFileSync(await dl.path(), 'utf8').includes('王都'), 'そのファイルは、中身が読めない');
    await last(page).getByRole('button', { name: '閉じる' }).last().click();

    // 戻し方：同じ作品を読み込んでも、今ある作品は消えない・「（読み込み）」が付いて加わる
    const before = await page.evaluate(async () => { await Tsuzuri.App.saveNow(); const list = await Tsuzuri.Store.listProjects(); return { n: list.length, body: Tsuzuri.App.project.chapters.map((c) => c.body).join('|'), id: Tsuzuri.App.project.id }; });
    const [fc] = await Promise.all([page.waitForEvent('filechooser'), page.evaluate(() => { Tsuzuri.App.importBackup(); })]);
    await fc.setFiles({ name: 'b.tsuzuri.json', mimeType: 'application/json', buffer: fs.readFileSync(a.file) });
    await page.evaluate(async (n) => { for (let i = 0; i < 100 && (await Tsuzuri.Store.listProjects()).length <= n; i++) await new Promise((r) => setTimeout(r, 100)); }, before.n); // 読み込み終わるまで
    const after = await page.evaluate(async (id) => { const list = await Tsuzuri.Store.listProjects(); const p = await Tsuzuri.Store.loadProject(id); return { titles: list.map((x) => x.title), body: p.chapters.map((c) => c.body).join('|') }; }, before.id);
    ok(after.titles.length === before.n + 1 && after.titles.filter((x) => /（読み込み）$/.test(x)).length === 1 && after.body === before.body, '説明のとおり、読み込んでも今ある作品はそのまま。「（読み込み）」が付いて加わる（' + after.titles.join('・') + '）');

    // 作品の一覧のお知らせの「くわしく」
    await page.evaluate(async () => {
      const p = await Tsuzuri.App.createProject('長い作品');
      Tsuzuri.App.project.chapters[0].body = '　朝になった。'.repeat(600);
      await Tsuzuri.App.saveNow();
      Tsuzuri.App.navigate('home');
      return !!p;
    });
    const notice = page.locator('.backup-notice', { hasText: 'バックアップ' });
    await notice.waitFor({ timeout: 10000 }).catch(() => {}); // 一覧は、作品を読み終えてから出る
    if (await notice.count()) {
      await notice.getByRole('button', { name: 'くわしく' }).click();
      const g = await last(page).textContent();
      ok(['作り方', '見つけ方', '戻し方', '気をつけること', '送り先：なし'].every((s) => g.includes(s)), '作品の一覧のお知らせの「くわしく」で、説明が開く');
      const l = await looks(page);
      ok(l.side <= 0 && !l.small && !l.taps.length, '説明の画面も、横にはみ出さず、字も押す所も小さすぎない ' + JSON.stringify(l));
      await page.keyboard.press('Escape');
    } else ok(false, '作品の一覧にバックアップのお知らせが出る');

    // 設定の「データ」：入る所と送り先は、開いてすぐ見える。作り方などは、たたんである
    await page.evaluate(() => Tsuzuri.App.openSettings('data'));
    const s = last(page);
    ok(await s.locator('.bk-where').isVisible() && (await s.locator('.bk-where').textContent()).includes(NOWHERE + 'りません'), '設定の「データ」に、入る所と「どこにも送りません」が、いつも出ている');
    ok(!(await s.locator('.bk-guide').isVisible()), '作り方・見つけ方・戻し方は、はじめはたたんである');
    await s.locator('.bk-more > summary').first().click();
    ok(await s.locator('.bk-guide').isVisible() && await s.locator('.bk-guide .bk-chip').count() >= 2, '押すと開き、画面と同じボタンの絵と名前で説明する');
    const l = await looks(page);
    ok(l.side <= 0 && !l.small && !l.taps.length, '設定の画面も、横にはみ出さず、字も押す所も小さすぎない ' + JSON.stringify(l));
    // すべての作品をまとめて
    const [all] = await Promise.all([page.waitForEvent('download', { timeout: 15000 }), (async () => { await s.getByRole('button', { name: 'すべての作品をバックアップ' }).click(); await last(page).getByRole('button', { name: 'かけずに書き出す' }).click(); })()]);
    await last(page).getByText('バックアップを書き出しました').waitFor();
    const n = JSON.parse(fs.readFileSync(await all.path(), 'utf8')).projects.length;
    ok(n === 3 && (await last(page).textContent()).includes(`（${n}作品）`), 'まとめて書き出すと、作品の数も出る（' + n + '作品）');
    await page.keyboard.press('Escape');
    ok(await page.locator('.modal').count() === 1, 'Esc で閉じるのは、上の画面だけ（設定は開いたまま）');
    await page.keyboard.press('Escape');

    // 「使い方」のよくある質問
    await page.evaluate(() => Tsuzuri.Tour.menu());
    const q = page.locator('.tour-faq details', { hasText: 'バックアップは、どこに送られますか？' });
    await q.locator('summary').click();
    const qa = await q.locator('.tour-faq-a').textContent();
    ok(qa.startsWith('どこにも送りません。') && qa.includes('右上の ︙') && await q.locator('.tour-steps li').count() >= 2, '「使い方」のよくある質問でも、送り先と見つけ方が読める');
    ok(a.errs.length === 0, 'エラーなし ' + a.errs.join(' / '));
  }
  await a.ctx.close();

  // ── スマートフォン（ホーム画面のアプリ）：ブラウザのメニューが無いので、先に Chrome を開く
  const b = await one(browser, 'スマートフォンのアプリとして', phone, { place: 'この端末の「ダウンロード」フォルダ', find: ['ホーム画面から、Chrome を開きます', '右上の ︙ を押します'], not: [], cloud: '自分の Google ドライブ' }, { app: true });
  await b.ctx.close();

  // ── iPhone（Chromium に iPhone の名乗りをさせて、言葉だけを見る）
  const iphone = Object.assign({}, devices['iPhone 15'] || devices['iPhone 13']);
  delete iphone.defaultBrowserType;
  const c = await one(browser, 'iPhone', iphone, { place: 'この端末の「ダウンロード」フォルダ', find: ['「ファイル」アプリを開きます', 'iCloud Drive'], not: ['︙', 'マイファイル'], cloud: '自分の iCloud' });
  await c.ctx.close();

  // ── パソコン
  const d = await one(browser, 'パソコン', { viewport: { width: 1280, height: 860 }, userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36' }, { place: 'このパソコンの「ダウンロード」フォルダ', find: ['「ダウンロード」フォルダを開きます', 'Ctrl ＋ J'], not: ['︙', 'マイファイル'], cloud: '' });
  await d.ctx.close();
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
