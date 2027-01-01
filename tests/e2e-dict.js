// 創作辞典の「あとから読み込む辞典」と「辞書のデータを消す」の確認。Playwright が必要です。
//   python3 -m http.server 8765 &   （リポジトリ直下で） のあとに  node tests/e2e-dict.js
// ・夢筆を開くだけでは、辞典（dict/*.json）を取りに行かない（書く画面を重くしない）
// ・辞典の札を押しても、まだ取りに行かない。「この辞典を読み込む」を押したときだけ取ってくる
// ・項目には、いつ・その前は・大きな段階・諸説・見た資料が出る。資料のリンクは https で、別のタブで開く
// ・「辞書のデータ」に、取ってある大きさが出る
// ・消す前に確認を出す。キャンセルしたら消えない
// ・消えるのは辞書の分だけ。作品・設定資料・練習帳・設定・地図のデータ・言葉のデータには触れない
// ・何回押しても、保存が使えなくても、保存が一杯でも、途中でつながらなくなっても落ちない
const { chromium, devices } = require('playwright');
const BASE = process.env.BASE_URL || 'http://127.0.0.1:8765/index.html';
let ng = 0;
const ok = (c, m) => { if (!c) ng++; console.log((c ? '  ✓ ' : '  ✗ ') + m); };

const CLEAR = '辞書のデータを消す';

async function open(browser, dev) {
  const ctx = await browser.newContext(Object.assign({ serviceWorkers: 'block' }, dev));
  await ctx.addInitScript(() => {
    try {
      ['tourAutoStarted', 'tourOffered', 'renameNoticed'].forEach((k) => localStorage.setItem('tsuzuri.' + k, 'true'));
      localStorage.setItem('tsuzuri.tutorialVer', '4');
      localStorage.setItem('tsuzuri.tipsOff', 'true');
    } catch (e) { /* なし */ }
  });
  await ctx.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
  return ctx;
}

/** 辞書を開き直す（前のものは閉じる） */
async function openDict(page) {
  await page.evaluate(() => {
    document.querySelectorAll('.modal-overlay').forEach((o) => o.remove());
    Tsuzuri.Dict.openModal('');
  });
  await page.waitForSelector('.dict-data', { timeout: 5000 });
}

async function usage(page) {
  return page.evaluate(() => Tsuzuri.DictPacks.usage());
}

/** 確認の出る「消す」を押す。yes が false ならキャンセル */
async function pressClear(page, yes) {
  await page.locator('button', { hasText: CLEAR }).first().click();
  await page.waitForTimeout(250);
  const box = page.locator('.modal').last();
  await box.locator('button', { hasText: yes ? '消す' : 'キャンセル' }).first().click();
  await page.waitForTimeout(500);
}

async function run(browser, name, dev) {
  console.log(name);
  const ctx = await open(browser, dev);
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  await page.addInitScript(() => {
    window.__csp = [];
    document.addEventListener('securitypolicyviolation', (e) => window.__csp.push(e.violatedDirective + ' ' + e.blockedURI));
  });
  // 取りに行った辞典のファイルを数える
  const got = [];
  page.on('request', (r) => { if (/\/dict\/[a-z]+\.json/.test(r.url())) got.push(r.url()); });

  await page.goto(BASE);
  await page.waitForSelector('.project-card, .home');
  await page.waitForTimeout(400);
  ok(got.length === 0, '夢筆を開くだけでは、辞典を取りに行かない');

  // 作品・設定資料・練習帳を作っておく（消しても残ることを、あとで確かめる）
  await page.evaluate(async () => {
    const p = Tsuzuri.Store.newProject('消えては困る題名');
    p.lore = p.lore || [];
    p.lore.push({ id: 'l1', type: 'term', name: '大事な用語', body: '消えては困る中身' });
    await Tsuzuri.Store.saveProject(p);
    localStorage.setItem('tsuzuri.dictTestMark', 'のこる');
  });
  const before = await page.evaluate(() => Object.keys(localStorage).filter((k) => k.indexOf('tsuzuri.') === 0).sort());

  // 地図のデータ・言葉のデータを、保存に置いておく（消えないことを確かめる）
  await page.evaluate(async () => {
    const c = await caches.open('tsuzuri-data');
    await c.put(new URL('data/realmap.bin', location.href).href, new Response('ちずのデータ'));
    await c.put(new URL('data/words.bin', location.href).href, new Response('ことばのデータ'));
  });

  await openDict(page);
  const chips = await page.locator('.chips button').allInnerTexts();
  ok(chips.includes('ものの始まり') && chips.includes('伝説・神話') && chips.includes('歴史の出来事'), '辞書に、3つの辞典の札が出る');
  const first = await usage(page);
  ok(first.files === 0, '辞典は、まだ取っていない（' + first.files + ' 個）');
  ok(/まだ取っていません/.test(await page.locator('.dict-data').first().innerText()), '「まだ取っていません」と書いてある');
  ok(/重くなったら/.test(await page.locator('.dict-data').first().innerText()), '「重くなったら押してください」と書いてある');
  ok(/作品.*消えません/s.test(await page.locator('.dict-data').first().innerText()), '「消しても作品は消えません」と書いてある');
  ok(/また取ってきます/.test(await page.locator('.dict-data').first().innerText()), '「次に辞典を開くと、また取ってきます」と書いてある');

  // 札を押すだけでは、取りに行かない
  await page.locator('.chips button', { hasText: 'ものの始まり' }).first().click();
  await page.waitForTimeout(500);
  ok(got.length === 0, '札を押すだけでは、まだ取りに行かない');
  ok(await page.locator('button', { hasText: 'この辞典を読み込む' }).first().isVisible(), '「この辞典を読み込む」のボタンが出る');

  // 読み込む
  await page.locator('button', { hasText: 'この辞典を読み込む' }).first().click();
  await page.waitForSelector('.dict-pack-item', { timeout: 10000 });
  ok(got.length === 1, '押したときに、はじめて取りに行く（' + got.length + ' 回）');
  const n = await page.locator('.dict-pack-item').count();
  ok(n >= 3, '項目が ' + n + ' 件、出ている');

  // 中身を開く
  await page.locator('.dict-pack-item > summary').first().click();
  await page.waitForTimeout(250);
  const body = await page.locator('.dict-pack-body').first().innerText();
  ok(/いつ/.test(body), '「いつ」が出ている');
  ok(/その前は/.test(body), '「その前は」が出ている');
  ok(/見た資料/.test(body), '「見た資料」が出ている');
  const links = await page.locator('.dict-pack-body .dict-src a').all();
  let linkOk = links.length > 0;
  for (const a of links) {
    const href = await a.getAttribute('href');
    const rel = (await a.getAttribute('rel')) || '';
    const tgt = (await a.getAttribute('target')) || '';
    if (!/^https:\/\//.test(href) || !/noopener/.test(rel) || tgt !== '_blank') linkOk = false;
  }
  ok(linkOk, '資料のリンクは https で、別のタブで安全に開く（' + links.length + ' 本）');

  // 大きさが出る
  const used = await usage(page);
  ok(used.files === 1 && used.bytes > 1000, '取ってあるデータの大きさが分かる（' + used.files + ' 個・' + used.bytes + ' バイト）');
  ok(/いま 1 個/.test(await page.locator('.dict-data').first().innerText()), '画面にも「いま 1 個」と出る');

  // 調べると、読み込んだ辞典からも見つかる
  const word = await page.evaluate(() => Tsuzuri.DictPacks.items('origins')[0].w);
  await page.fill('.dict input[type="search"], .dict input[type="text"]', word).catch(() => {});
  const hits = await page.evaluate((w) => Tsuzuri.DictPacks.search(w).length, word);
  ok(hits >= 1, '読み込んだ辞典の中から、言葉が見つかる（' + word + '）');

  // キャンセルでは消えない
  await openDict(page);
  await pressClear(page, false);
  ok((await usage(page)).files === 1, 'キャンセルしたら、消えない');

  // 消す
  await openDict(page);
  await pressClear(page, true);
  const after = await usage(page);
  ok(after.files === 0 && after.bytes === 0, '押すと、辞書のデータが消える');
  const toast = await page.evaluate(() => (document.getElementById('toast') || {}).textContent || '');
  ok(/消しました/.test(toast), '消したことを知らせる（' + toast + '）');

  // 作品・設定資料・設定は残っている
  const keys = await page.evaluate(() => Object.keys(localStorage).filter((k) => k.indexOf('tsuzuri.') === 0).sort());
  ok(JSON.stringify(keys) === JSON.stringify(before), '作品・設定資料・設定は、1つも消えていない');
  const alive = await page.evaluate(async () => {
    const list = await Tsuzuri.Store.listProjects();
    const p = list.find((x) => x.title === '消えては困る題名');
    if (!p) return 'ない';
    const full = await Tsuzuri.Store.loadProject(p.id);
    return (full.lore || []).some((l) => l.name === '大事な用語') ? 'ある' : '設定資料がない';
  });
  ok(alive === 'ある', '作品と、その中の設定資料が残っている（' + alive + '）');

  // 地図のデータ・言葉のデータは残っている
  const kept = await page.evaluate(async () => {
    const c = await caches.open('tsuzuri-data');
    const k = (await c.keys()).map((r) => r.url);
    return k.filter((u) => /data\/(realmap|words)\.bin/.test(u)).length;
  });
  ok(kept === 2, '地図のデータと言葉のデータは、消えずに残っている（' + kept + ' 個）');

  // 何回押しても落ちない
  await openDict(page);
  for (let i = 0; i < 5; i++) await pressClear(page, true);
  ok((await usage(page)).files === 0, '5回つづけて押しても、落ちない');
  ok(errs.length === 0, 'そこまででエラーが出ていない ' + errs.join(' / '));

  // 消したあと、もう一度開くと、また取ってくる
  got.length = 0;
  await openDict(page);
  await page.locator('.chips button', { hasText: 'ものの始まり' }).first().click();
  await page.waitForTimeout(300);
  await page.locator('button', { hasText: 'この辞典を読み込む' }).first().click();
  await page.waitForSelector('.dict-pack-item', { timeout: 10000 });
  ok(got.length === 1, '消したあと、もう一度開くと、また取ってくる');
  ok((await usage(page)).files === 1, 'また取ってあるようになる');

  ok((await page.evaluate(() => window.__csp)).length === 0, 'CSP の違反もない');
  await ctx.close();
}

/** うまくいかない状態での確かめ */
async function rough(browser, dev) {
  console.log('うまくいかない状態');
  const ctx = await open(browser, dev);
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  await page.goto(BASE);
  await page.waitForTimeout(300);

  // 1. つながらないとき
  await openDict(page);
  await page.locator('.chips button', { hasText: '伝説・神話' }).first().click();
  await page.waitForTimeout(250);
  await ctx.setOffline(true);
  await page.locator('button', { hasText: 'この辞典を読み込む' }).first().click();
  await page.waitForTimeout(1200);
  const msg = await page.locator('.dict-list').first().innerText();
  ok(/読み込めませんでした/.test(msg), 'つながらないときは「読み込めませんでした」と出る');
  ok(await page.locator('button', { hasText: 'もう一度' }).first().isVisible(), '「もう一度」のボタンが出る');
  await ctx.setOffline(false);
  await page.locator('button', { hasText: 'もう一度' }).first().click();
  await page.waitForSelector('.dict-pack-item', { timeout: 10000 });
  ok((await page.locator('.dict-pack-item').count()) >= 1, 'つながったら、もう一度で読み込める');

  // 2. 保存が一杯のとき（put が失敗する）
  await page.evaluate(() => {
    window.__openReal = caches.open.bind(caches);
    caches.open = (n) => window.__openReal(n).then((c) => Object.assign(Object.create(c), {
      keys: () => c.keys(), match: (r) => c.match(r), delete: (r) => c.delete(r),
      put: () => Promise.reject(new DOMException('Quota exceeded', 'QuotaExceededError')),
    }));
    Tsuzuri.DictPacks.clearCache();
  });
  await page.waitForTimeout(300);
  await openDict(page);
  await page.locator('.chips button', { hasText: '歴史の出来事' }).first().click();
  await page.waitForTimeout(250);
  await page.locator('button', { hasText: 'この辞典を読み込む' }).first().click();
  await page.waitForSelector('.dict-pack-item', { timeout: 10000 });
  ok((await page.locator('.dict-pack-item').count()) >= 1, '保存が一杯でも、辞典は読める（保存できないだけ）');
  await openDict(page);
  await pressClear(page, true);
  ok(true, '保存が一杯でも、消すボタンで落ちない');
  await page.evaluate(() => { caches.open = window.__openReal; });

  // 3. 保存そのものが使えないブラウザ
  await page.evaluate(() => { window.__caches = window.caches; delete window.caches; });
  await openDict(page);
  const u = await usage(page);
  ok(u.files === 0 && u.bytes === 0, '保存が使えない端末でも、大きさは 0 と出る');
  await pressClear(page, true);
  ok(true, '保存が使えない端末でも、消すボタンで落ちない');
  await page.evaluate(() => { window.caches = window.__caches; });

  // 4. 中身が壊れているファイルを返されたとき
  await ctx.route(/\/dict\/legends\.json/, (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{"だめ":1}' }));
  const broke = await page.evaluate(() => {
    Tsuzuri.DictPacks.clearCache();
    delete Tsuzuri.DictPacks.byId('legends').__x;
    return null;
  });
  void broke;
  await page.reload();
  await page.waitForTimeout(400);
  const bad = await page.evaluate(() => Tsuzuri.DictPacks.load('legends').then(() => 'よみこめた', (e) => 'ことわった：' + e.message));
  ok(/ことわった/.test(bad), '中身の形がおかしいファイルは、受け取らない（' + bad + '）');

  ok(errs.length === 0, 'うまくいかない状態でも、エラーは出ていない ' + errs.join(' / '));
  await ctx.close();
}

(async () => {
  const browser = await chromium.launch();
  try {
    await run(browser, 'パソコン', { viewport: { width: 1280, height: 820 } });
    await run(browser, 'スマートフォン', Object.assign({}, devices['Galaxy S9+']));
    await rough(browser, { viewport: { width: 1280, height: 820 } });
  } catch (e) { ng++; console.log('  ✗ 途中で止まりました：' + e.stack); }
  await browser.close();
  console.log(ng ? 'うまくいかない所があります（ng=' + ng + '）' : 'すべて成功');
  process.exit(ng ? 1 : 0);
})();
