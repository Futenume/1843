// 名前を「綴り」から「夢筆（ゆめふで）」に変えたことの確認（任意）。Playwright が必要です。
//   node tools/build.mjs のあとで python3 -m http.server 8765 &   （リポジトリ直下で）
//   node tests/e2e-rename.js
// ・ページの題・manifest の名前・ホームの見出しのルビ（ゆめふで）・左上の印・ファビコン・アイコンの大きさと透明な角
// ・はじめて開いた端末には「名前を変えました」を出さない。前から作品がある端末には一度だけ帯で知らせ、何も消さない
// ・はじめの案内を出す端末（前の版の案内を使っていた人）には、帯ではなく案内の中で知らせる
// ・保存場所の名前（データベース tsuzuri・tsuzuri.* の設定）とバックアップの形（.tsuzuri.json）は前のまま
const { chromium, devices } = require('playwright');
const fs = require('fs');
const path = require('path');
const BASE = process.env.BASE_URL || 'http://127.0.0.1:8765/index.html';
function ok(c, m) { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) process.exitCode = 1; }

async function open(browser, opts, init) {
  const ctx = await browser.newContext(opts || { viewport: { width: 1280, height: 820 } });
  if (init) await ctx.addInitScript(init);
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  return { ctx, page, errors };
}

/** 題・manifest・見出し・印・アイコン（はじめて開いた端末） */
async function names(browser) {
  console.log('名前とアイコン（はじめて開いた端末）');
  const { ctx, page, errors } = await open(browser, null, () => { try { localStorage.setItem('tsuzuri.tipsOff', 'true'); } catch (e) { /* なし */ } });
  await page.goto(BASE);
  await page.waitForFunction(() => window.Tsuzuri && Tsuzuri.App && Tsuzuri.App.route === 'home');
  const title = await page.title();
  ok(title.includes('夢筆') && title.includes('ゆめふで') && !title.includes('綴り'), 'ページの題は新しい名前と読み：' + title);
  const man = await page.evaluate(async () => (await fetch('manifest.webmanifest')).json());
  ok(man.name.includes('夢筆') && man.name.includes('ゆめふで') && man.short_name === '夢筆', 'manifest の名前：' + man.name + '／' + man.short_name);
  ok(man.start_url === './index.html' && man.scope === './', 'manifest の start_url・scope は前のまま（同じアプリのまま更新される）');
  ok(!JSON.stringify(man).includes('綴り'), 'manifest に前の名前が残っていない');
  const appleTitle = await page.locator('meta[name="apple-mobile-web-app-title"]').getAttribute('content');
  ok(appleTitle === '夢筆', 'iPhone のホーム画面の名前：' + appleTitle);
  // ホームの見出し：「夢筆」に読み（ゆめふで）のルビ
  const h1 = await page.evaluate(() => { const r = document.querySelector('.home h1 ruby, h1 ruby'); return r ? { base: r.firstChild && r.firstChild.textContent, rt: (r.querySelector('rt') || {}).textContent } : null; });
  ok(h1 && h1.base === '夢筆' && h1.rt === 'ゆめふで', 'ホームの見出しは「夢筆」に読み「ゆめふで」のルビ');
  // 左上の印とファビコン
  const brand = await page.evaluate(async () => {
    const img = document.querySelector('.brand img.brand-mark');
    if (img && !img.complete) await new Promise((r) => { img.onload = r; img.onerror = r; });
    return { src: img && img.getAttribute('src'), w: img && img.naturalWidth, name: (document.querySelector('.brand-name') || {}).textContent, tip: (document.querySelector('.brand') || {}).title };
  });
  ok(brand.src === 'icons/icon-small.png' && brand.w === 96 && brand.name === '夢筆' && /ゆめふで/.test(brand.tip), '左上の印はアイコンの小さな絵、名前は「夢筆」');
  const fav = await page.locator('link[rel="icon"]').getAttribute('href');
  ok(fav === 'icons/icon-small.png', 'ファビコンもアイコンの絵：' + fav);
  // アイコンの大きさ・角（ふつうのアイコンは角が透明・切り抜かれるアイコンは角まで塗る）
  const icons = await page.evaluate(async (list) => {
    const out = {};
    for (const src of list) {
      const img = new Image();
      img.src = src;
      await img.decode();
      const c = document.createElement('canvas');
      c.width = img.naturalWidth; c.height = img.naturalHeight;
      const g = c.getContext('2d');
      g.drawImage(img, 0, 0);
      const mid = Math.floor(img.naturalWidth / 2);
      out[src] = { w: img.naturalWidth, h: img.naturalHeight, corner: g.getImageData(0, 0, 1, 1).data[3], center: g.getImageData(mid, mid, 1, 1).data[3] };
    }
    return out;
  }, ['icons/icon-192.png', 'icons/icon-288.png', 'icons/icon-512.png', 'icons/icon-maskable-512.png', 'icons/apple-touch-icon.png', 'icons/icon-small.png']);
  const sz = (s, n) => icons[s].w === n && icons[s].h === n;
  ok(sz('icons/icon-192.png', 192) && sz('icons/icon-288.png', 288) && sz('icons/icon-512.png', 512) && sz('icons/icon-maskable-512.png', 512) && sz('icons/apple-touch-icon.png', 180) && sz('icons/icon-small.png', 96), 'アイコンの大きさ（192・288・512・切り抜き用512・iPhone 180・小 96）');
  ok(['icons/icon-192.png', 'icons/icon-288.png', 'icons/icon-512.png', 'icons/icon-small.png'].every((s) => icons[s].corner === 0 && icons[s].center === 255), 'ふつうのアイコンは角が透明で、絵は透けない');
  ok(icons['icons/icon-maskable-512.png'].corner === 255 && icons['icons/apple-touch-icon.png'].corner === 255, '切り抜かれるアイコンと iPhone 用は、角まで塗ってある');
  // manifest のアイコンの大きさが、実際の画像と合っている
  const fit = man.icons.every((i) => { const s = icons[i.src]; return s && i.sizes === s.w + 'x' + s.h; });
  ok(fit && man.icons.some((i) => i.purpose === 'maskable') && man.icons.some((i) => i.purpose === 'any'), 'manifest のアイコンの sizes が画像と合う（any と maskable の両方）');
  // はじめて開いた端末には「名前を変えました」を出さない（作品がまだない）
  await page.waitForTimeout(600);
  ok(await page.locator('#rename-bar').count() === 0 && await page.evaluate(() => localStorage.getItem('tsuzuri.renameNoticed') === 'true'), 'はじめて開いた端末には、名前を変えた知らせを出さない（次からも出さない）');
  // はじめて開いた端末には、はじめの案内が新しい名前で出る（名前を変えた知らせは入れない）。
  // 案内は画面全体を覆うので、このあとの確認の前に「あとで」で閉じる
  await page.waitForSelector('.tour-welcome-pop .tour-title', { timeout: 15000 });
  const welcome = await page.locator('.tour-welcome-pop .tour-title').textContent();
  ok(welcome === 'ようこそ「夢筆（ゆめふで）」へ' && await page.locator('.tour-welcome-pop .tour-renamed').count() === 0, 'はじめの案内の題は新しい名前：' + welcome);
  await page.locator('.tour-welcome-pop .btn', { hasText: 'あとで' }).click();
  await page.waitForSelector('.tour-layer', { state: 'detached', timeout: 5000 });
  // 保存場所の名前は前のまま
  await page.evaluate(async () => { await Tsuzuri.App.createProject('名前の確認'); await Tsuzuri.App.saveNow(); Tsuzuri.App.saveSettings(); });
  const store = await page.evaluate(async () => {
    const dbs = indexedDB.databases ? (await indexedDB.databases()).map((d) => d.name) : ['tsuzuri'];
    return { db: dbs.includes('tsuzuri') && !dbs.includes('yumefude'), settings: !!localStorage.getItem('tsuzuri.settings'), current: !!localStorage.getItem('tsuzuri.current') };
  });
  ok(store.db && store.settings && store.current, '保存場所の名前は前のまま（データベース tsuzuri・tsuzuri.settings など）');
  // バックアップの形は前のまま・ファイルの名前だけ新しい名前
  await page.evaluate(() => { Tsuzuri.App.exportAll(); }); // パスワードをかけるかを聞くので、待たない
  const plain = page.getByRole('button', { name: 'かけずに書き出す' });
  await plain.waitFor({ timeout: 5000 });
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 10000 }), plain.click()]);
  const fname = dl.suggestedFilename();
  const body = JSON.parse(fs.readFileSync(await dl.path(), 'utf8'));
  ok(/^yumefude_all_.*\.tsuzuri\.json$/.test(fname) && body.app === 'tsuzuri', 'すべての作品のバックアップ：' + fname + '（中身の形は前のまま app: tsuzuri）');
  ok((await page.locator('.modal', { hasText: 'バックアップを書き出しました' }).textContent()).includes(fname), '書き出したあとの画面にも、同じ名前が出る');
  ok(errors.length === 0, 'エラーなし ' + errors.join(' / '));
  await ctx.close();
}

/** 前から作品がある端末：一度だけ帯で知らせる。くわしく・閉じる。作品と設定は変わらない */
async function existing(browser, phone) {
  console.log('前から作品がある端末' + (phone ? '（スマートフォン）' : '（パソコン）'));
  const { ctx, page, errors } = await open(browser, phone ? Object.assign({}, devices['Pixel 7']) : null, () => {
    try { localStorage.setItem('tsuzuri.tourAutoStarted', 'true'); localStorage.setItem('tsuzuri.tutorialVer', '4'); localStorage.setItem('tsuzuri.tipsOff', 'true'); } catch (e) { /* なし */ }
  });
  await page.goto(BASE);
  await page.waitForFunction(() => window.Tsuzuri && Tsuzuri.App && Tsuzuri.App.route);
  // 前の名前のころの作品と設定を作り、名前を変えた知らせをまだ見ていない端末にする
  await page.evaluate(async () => {
    await Tsuzuri.App.createProject('前からの長編');
    Tsuzuri.App.project.chapters[0].body = '　雪が降っていた。';
    Tsuzuri.App.touch();
    await Tsuzuri.App.saveNow();
    Tsuzuri.App.settings.fontSize = 19;
    Tsuzuri.App.saveSettings();
    localStorage.removeItem('tsuzuri.renameNoticed');
  });
  const snap = () => page.evaluate(async () => {
    const list = await Tsuzuri.Store.listProjects();
    const p = await Tsuzuri.Store.loadProject(list[0].id);
    return JSON.stringify([list.length, p.title, p.chapters.map((c) => c.body), localStorage.getItem('tsuzuri.settings')]);
  });
  const before = await snap();
  await page.reload();
  const bar = page.locator('#rename-bar');
  await bar.waitFor({ timeout: 15000 });
  const text = await bar.textContent();
  ok(/夢筆（ゆめふで）/.test(text) && /前の名前は「綴り」/.test(text) && /そのまま/.test(text), '開くと一度だけ「名前を変えました・作品と設定はそのまま」の帯を出す');
  ok(await page.locator('.tour-welcome-pop').count() === 0, '案内は出さない（帯だけ）');
  const box = await bar.boundingBox();
  const vw = page.viewportSize().width;
  ok(box && box.x >= 0 && box.x + box.width <= vw + 0.5, '帯は画面の幅に収まる（幅 ' + Math.round(box.width) + 'px／画面 ' + vw + 'px）');
  // くわしく：変わること・変わらないこと
  await bar.locator('.btn', { hasText: 'くわしく' }).click();
  const dlg = page.locator('.modal', { hasText: '名前を「夢筆」に変えました' });
  await dlg.waitFor({ timeout: 5000 });
  const dtext = await dlg.textContent();
  ok(/ゆめふで/.test(dtext) && /そのまま/.test(dtext) && /Chrome/.test(dtext) && /綴り（アプリのロック）/.test(dtext), '「くわしく」で、変わること・変わらないこと（作品・ホーム画面のアプリ・保存したパスワード）を出す');
  await dlg.locator('.btn', { hasText: '閉じる' }).last().click();
  await page.waitForTimeout(300);
  ok(await bar.count() === 1, 'ダイアログを閉じても、帯は自分で閉じるまで残る');
  await bar.locator('.btn', { hasText: '閉じる' }).click();
  ok(await page.locator('#rename-bar').count() === 0, '「閉じる」で帯が消える');
  const after = await snap();
  ok(after === before, '作品と設定は変わらない');
  await page.reload();
  await page.waitForFunction(() => window.Tsuzuri && Tsuzuri.App && Tsuzuri.App.route);
  await page.waitForTimeout(800);
  ok(await page.locator('#rename-bar').count() === 0, '次に開いたときは、もう出さない');
  ok(errors.length === 0, 'エラーなし ' + errors.join(' / '));
  await ctx.close();
}

/** 前の版の案内を使っていた端末：はじめの案内（作り直した案内）の中で知らせ、帯は出さない */
async function withWelcome(browser) {
  console.log('前の版の案内を使っていた端末（案内の中で知らせる）');
  const { ctx, page, errors } = await open(browser, null, () => {
    if (!sessionStorage.getItem('seeded')) { try { localStorage.setItem('tsuzuri.tourAutoStarted', 'true'); localStorage.setItem('tsuzuri.tutorialVer', '4'); } catch (e) { /* なし */ } }
  });
  await page.goto(BASE);
  await page.waitForFunction(() => window.Tsuzuri && Tsuzuri.App && Tsuzuri.App.route);
  await page.evaluate(async () => {
    await Tsuzuri.App.createProject('前からの短編');
    await Tsuzuri.App.saveNow();
    localStorage.removeItem('tsuzuri.renameNoticed');
    localStorage.setItem('tsuzuri.tutorialVer', '2');
    localStorage.setItem('tsuzuri.toursDone', JSON.stringify(['intro']));
    sessionStorage.setItem('seeded', '1');
  });
  await page.reload();
  await page.waitForSelector('.tour-welcome-pop .tour-title', { timeout: 15000 });
  const title = await page.locator('.tour-welcome-pop .tour-title').textContent();
  const line = await page.locator('.tour-welcome-pop .tour-renamed').textContent().catch(() => '');
  ok(title === '名前と使い方の案内を新しくしました' && /夢筆/.test(line) && /ゆめふで/.test(line) && /そのまま/.test(line), '案内の題と中身で、名前を変えたことを知らせる：' + title);
  ok(await page.locator('#rename-bar').count() === 0, '案内を出すときは、帯を出さない（案内の邪魔をしない）');
  await page.locator('.tour-welcome-pop .btn', { hasText: 'あとで' }).click();
  await page.waitForTimeout(300);
  await page.reload();
  await page.waitForFunction(() => window.Tsuzuri && Tsuzuri.App && Tsuzuri.App.route);
  await page.waitForTimeout(800);
  ok(await page.locator('#rename-bar').count() === 0 && await page.locator('.tour-welcome-pop').count() === 0, '次に開いたときは、案内も帯も出さない');
  ok(errors.length === 0, 'エラーなし ' + errors.join(' / '));
  await ctx.close();
}

/** 1ファイル版（dist/tsuzuri.html）も新しい名前とアイコン */
async function single(browser) {
  console.log('1ファイル版');
  const file = path.join(__dirname, '..', 'dist', 'tsuzuri.html'); const html = fs.readFileSync(file, 'utf8');
  ok(/<title>夢筆（ゆめふで）/.test(html), '1ファイル版の題も新しい名前');
  ok(/<link rel="icon" href="data:image\/png;base64,/.test(html), '1ファイル版はファビコンを中に埋め込む');
  ok(/class="boot-icon"[^>]*src="data:image\/png;base64,/.test(html), '1ファイル版の読み込み画面のアイコンも中に埋め込む');
  // そのまま開いても、隣に無いファイルを読みに行かない（左上の印の絵が、抜けていないか）
  for (const [w, h] of [[1280, 820], [390, 780]]) {
    const ctx = await browser.newContext({ viewport: { width: w, height: h } }); const page = await ctx.newPage(); const miss = [];
    page.on('request', (r) => { if (/^file:/.test(r.url()) && !/\/dist\/tsuzuri\.html(#.*)?$/.test(r.url())) miss.push(r.url().split('/').slice(-2).join('/')); });
    await page.route(/^https?:/, (r) => r.abort());
    await page.goto('file://' + file); await page.waitForFunction(() => window.Tsuzuri && Tsuzuri.App && Tsuzuri.App.route && !document.getElementById('boot'));
    const img = await page.evaluate(() => { const i = document.querySelector('.brand img.brand-mark'); return { data: i.src.slice(0, 22), w: i.naturalWidth }; });
    ok(miss.length === 0 && img.w === 96 && img.data === 'data:image/png;base64,', `1ファイル版（幅${w}）：左上の印の絵も中に入っていて、隣に無いファイルを読みに行かない ${miss.join(' ')}`);
    await ctx.close();
  }
}

(async () => {
  const browser = await chromium.launch();
  try {
    await names(browser);
    await existing(browser, false);
    await existing(browser, true);
    await withWelcome(browser);
    await single(browser);
  } catch (e) {
    console.log('  ✗ 途中で止まりました：' + (e && e.message));
    process.exitCode = 1;
  }
  await browser.close();
  console.log(process.exitCode ? 'うまくいかない所があります' : 'すべて成功');
})();
