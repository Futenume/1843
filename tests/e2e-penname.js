// ペンネーム（設定の「データ」で、1つ決めておく名前）
//   python3 -m http.server 8765 &   （リポジトリ直下で） のあとに  node tests/e2e-penname.js
//   E2E_ONLY=set,use で、その組だけを動かす（set, use, back, lock, look, file）
// ・決める・変える・やめる。開き直しても残る。この端末の中だけに置く（外へ送らない）
// ・電子書籍・Word・原稿用紙・新人賞の応募・印刷に入る。作品だけの名前があれば、そちら
// ・全部の作品のバックアップには入り、1つの作品のファイルには入らない。読み込むときは、聞いてから使う
// ・アプリのロックをかけると、暗号にして置く
// 「書いた日の証拠」に入る名前は、tests/e2e-dateproof.js の name
const { chromium } = require('playwright');
const { join } = require('node:path');
const fs = require('node:fs');
const { inflateRawSync } = require('node:zlib');
const BASE = process.env.BASE_URL || 'http://127.0.0.1:8765/index.html';
const DIST = 'file://' + join(__dirname, '..', 'dist', 'tsuzuri.html');
const ONLY = (process.env.E2E_ONLY || '').split(',').filter(Boolean);
const PHONE = { viewport: { width: 412, height: 860 }, isMobile: true, hasTouch: true };
const PC = { viewport: { width: 1280, height: 820 } };
let ng = 0;
const ok = (c, m) => { if (!c) ng++; console.log((c ? '  ✓ ' : '  ✗ ') + m); };

async function open(browser, dev, { theme, url = BASE } = {}) {
  const ctx = await browser.newContext(Object.assign({ serviceWorkers: 'block', locale: 'ja-JP', timezoneId: 'Asia/Tokyo', acceptDownloads: true }, dev));
  await ctx.addInitScript((t) => {
    if (!/^(http|file)/.test(location.protocol)) return;
    try {
      ['tourAutoStarted', 'tourOffered', 'renameNoticed', 'tipsOff'].forEach((k) => localStorage.setItem('tsuzuri.' + k, 'true'));
      localStorage.setItem('tsuzuri.tutorialVer', '4'); localStorage.setItem('tsuzuri.newsSeen', '"2999-01-01"');
      if (t && !localStorage.getItem('tsuzuri.settings')) localStorage.setItem('tsuzuri.settings', JSON.stringify({ theme: t }));
    } catch (e) { /* なし */ }
  }, theme);
  const errs = [], out = [];
  await ctx.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
  const page = await ctx.newPage(); page.setDefaultTimeout(15000);
  page.on('pageerror', (e) => errs.push(e.message));
  page.on('request', (r) => { if (/^https?:/.test(r.url())) { const n = new URL(r.url()).hostname; if (!/^(127\.0\.0\.1|localhost)$/.test(n) && !/^fonts\./.test(n)) out.push(r.url()); } });
  await page.goto(url); await ready(page);
  return { ctx, page, errs, out };
}
const ready = (page) => page.waitForFunction(() => window.Tsuzuri && Tsuzuri.App && Tsuzuri.App.openProject && document.querySelector('.home-feedback, .editor-input') && !document.getElementById('boot'), null, { timeout: 30000 });
async function work(page, o) {
  await page.evaluate(async (x) => {
    const p = Tsuzuri.Store.newProject(x.title); p.author = x.author || '';
    p.chapters[0].title = '第一話　夜の扉'; p.chapters[0].body = '　|図書館《としょかん》の灯が、ひとつずつ消えていく。\n「まだ、いたんですか」';
    Tsuzuri.Store.normalize(p); await Tsuzuri.Store.saveProject(p); await Tsuzuri.App.openProject(p.id, 'write');
  }, o);
  await page.waitForSelector('.editor-input'); await page.waitForTimeout(250);
  return page.evaluate(() => Tsuzuri.App.project.id);
}
const press = (page, loc) => (page.viewportSize().width < 1000 ? loc.tap() : loc.click());
const top = (page) => page.locator('.modal').last();
const shut = async (page) => { await page.evaluate(() => { const b = [...document.querySelectorAll('.modal-header button[title="閉じる"]')].pop(); if (b) b.click(); }); await page.waitForTimeout(250); };
const toast = (page) => page.evaluate(() => { const t = document.getElementById('toast'); return t && t.classList.contains('show') ? t.textContent : ''; });
const pref = async (page) => { await page.evaluate(() => Tsuzuri.App.openSettings('data')); await page.waitForSelector('.settings .pen-name'); await page.locator('.pen-go').scrollIntoViewIfNeeded(); };
const now = (page) => page.locator('.settings .pen-now').innerText();
const edit = async (page) => { await press(page, page.locator('.settings .pen-go')); await page.waitForSelector('.pen-edit'); };
const field = (page) => page.locator('.pen-edit input[type=text]');
const decide = async (page, v) => { await field(page).fill(v); await press(page, top(page).locator('.btn-primary')); await page.waitForFunction(() => !document.querySelector('.pen-edit')); };
/** 保存場所にあるペンネームを、アプリの部品を通さずに読む */
const raw = (page) => page.evaluate(async () => {
  const db = await new Promise((r, j) => { const q = indexedDB.open('tsuzuri'); q.onsuccess = () => r(q.result); q.onerror = () => j(q.error); });
  const v = await new Promise((r) => { const q = db.transaction('kv').objectStore('kv').get('penName'); q.onsuccess = () => r(q.result); q.onerror = () => r('読めない'); });
  db.close(); return v === undefined ? null : v && v.$vault ? { sealed: true, text: JSON.stringify(v, (k, x) => (x instanceof Uint8Array ? 'bytes' : x)) } : v;
});
async function grab(page, go) { const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 20000 }), go()]); return { name: dl.suggestedFilename(), data: fs.readFileSync(await dl.path()) }; }
function unzip(b) {
  let e = b.length - 22; while (e >= 0 && b.readUInt32LE(e) !== 0x06054b50) e--;
  const files = {}; let at = b.readUInt32LE(e + 16);
  for (let i = 0; i < b.readUInt16LE(e + 10); i++) {
    const n = b.readUInt16LE(at + 28), x = b.readUInt16LE(at + 30), c = b.readUInt16LE(at + 32), method = b.readUInt16LE(at + 10), size = b.readUInt32LE(at + 20), from = b.readUInt32LE(at + 42);
    const name = b.subarray(at + 46, at + 46 + n).toString('utf8'), s = from + 30 + b.readUInt16LE(from + 26) + b.readUInt16LE(from + 28), body = b.subarray(s, s + size);
    files[name] = (method ? inflateRawSync(body) : Buffer.from(body)).toString('utf8'); at += 46 + n + x + c;
  }
  return files;
}

// ───────────────────────── 決める・変える・やめる ─────────────────────────
async function set(browser) {
  console.log('決める・変える・やめる（スマートフォン）');
  const { ctx, page, errs, out } = await open(browser, PHONE);
  await pref(page);
  ok(await now(page) === 'まだ決めていません' && /ペンネームを決める/.test(await page.locator('.pen-go').innerText()) && await raw(page) === null, '設定の「データ」に「ペンネーム」がある。はじめは空');
  await edit(page); const ready2 = await page.waitForFunction(() => document.activeElement.matches('.pen-edit input[type=text]'), null, { timeout: 3000 }).then(() => true, () => false);
  ok(await page.locator('.pen-edit input[type=checkbox]').count() === 0 && ready2, '作品を開いていないときは、「この作品だけ」は出さない。すぐ打てる');
  await field(page).fill('消える名前'); await press(page, top(page).locator('.btn', { hasText: 'キャンセル' })); await page.waitForFunction(() => !document.querySelector('.pen-edit'));
  ok(await now(page) === 'まだ決めていません' && await raw(page) === null, 'キャンセルすると、何も残らない');
  await edit(page); await decide(page, '  夜野ことり ');
  ok(await now(page) === '夜野ことり' && JSON.stringify(await raw(page)) === '{"v":1,"name":"夜野ことり"}' && await toast(page) === 'ペンネームを「夜野ことり」にしました' && /変える/.test(await page.locator('.pen-go').innerText()), '決めると、すぐ出て、端末の中に残る（前後の空白は取る）');
  await page.reload(); await ready(page); await pref(page);
  ok(await now(page) === '夜野ことり', '開き直しても残っている');
  await edit(page); ok(await field(page).inputValue() === '夜野ことり', '変えるときは、いまの名前が入っている');
  await field(page).fill('朝野すずめ'); await field(page).press('Enter'); await page.waitForFunction(() => !document.querySelector('.pen-edit'));
  ok(await now(page) === '朝野すずめ', 'Enter でも決められる');
  await edit(page); await field(page).evaluate((el) => el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', isComposing: true, bubbles: true }))); await page.waitForTimeout(200);
  ok(await page.locator('.pen-edit').count() === 1, '日本語の変換を決める Enter では、閉じない');
  await decide(page, '夜'.repeat(140)); ok([...await now(page)].length === 100 && await page.evaluate(() => { const b = document.querySelector('.settings .pen-now').getBoundingClientRect(); return b.right <= innerWidth && document.documentElement.scrollWidth <= innerWidth; }), '長すぎる名前は100字まで。長くても、はみ出さない');
  await edit(page); await decide(page, '<b onclick=alert(1)>灯</b>&"'); ok(await now(page) === '<b onclick=alert(1)>灯</b>&"' && await page.locator('.settings .pen-now b').count() === 0, '記号は、ただの文字として出る');
  await edit(page); await decide(page, '   ');
  ok(await now(page) === 'まだ決めていません' && await raw(page) === null && await toast(page) === 'ペンネームを消しました', '空にして決めると、名前をやめられる（保存した名前も消える）');
  // 作品を開いているとき
  await edit(page); await decide(page, '夜野ことり'); await shut(page);
  await work(page, { title: '星の図書館', author: '前からの名前' }); await pref(page);
  ok(/いま開いている「星の図書館」には、この作品だけの名前「前からの名前」が入ります/.test(await page.locator('.pen-name').innerText()) && await now(page) === '夜野ことり', '前から作品に書いてあった名前は、そのまま使う。設定にも、そう出る');
  // 別のタブで変えたとき
  const two = await ctx.newPage(); await two.goto(BASE); await ready(two); await two.evaluate(() => Tsuzuri.PenName.set('別のタブで決めた名前')); await two.close();
  await page.bringToFront(); await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await page.waitForFunction(() => document.querySelector('.settings .pen-now').textContent === '別のタブで決めた名前', null, { timeout: 5000 }).catch(() => {});
  ok(await now(page) === '別のタブで決めた名前', '別のタブで変えた名前も、戻ってきたときに出る');
  ok(!errs.length && !out.length, 'エラーなし・外への通信なし ' + errs.concat(out).join(' / '));
  await ctx.close();
}

// ───────────────────────── 使う ─────────────────────────
async function use(browser) {
  console.log('書き出しに入る（パソコン）');
  const { ctx, page, errs, out } = await open(browser, PC);
  const a = await work(page, { title: '星の図書館' });
  const author = () => page.evaluate(() => Tsuzuri.App.project.author);
  const epub = async (v) => { await page.evaluate(() => Tsuzuri.PublishDialog.openEpub({})); const f = page.locator('input[aria-label="著者名"]'); const was = await f.inputValue(), hint = /「ペンネーム」を決めておくと/.test(await top(page).innerText()); if (v !== undefined) await f.fill(v); const z = unzip((await grab(page, () => top(page).locator('.btn-primary').click())).data); const opf = z[Object.keys(z).find((x) => x.endsWith('.opf'))]; return { was, hint, name: (/<dc:creator[^>]*>([^<]*)</.exec(opf) || [])[1] || '' }; };
  let r = await epub();
  ok(r.was === '' && r.hint && r.name === '' && await author() === '', '決めていないとき：著者名は空で、「ペンネーム」を決めておけることを知らせる');
  await page.evaluate(() => Tsuzuri.PenName.set('夜野ことり'));
  r = await epub();
  ok(r.was === '夜野ことり' && !r.hint && r.name === '夜野ことり' && await author() === '', '電子書籍：著者名に、はじめから入っている。作品には書き足さない');
  await page.evaluate(() => Tsuzuri.PublishDialog.openDocx({})); const wn = page.locator('input[aria-label="名前"]'); const was = await wn.inputValue();
  const z = unzip((await grab(page, () => top(page).locator('.btn-primary').click())).data);
  ok(was === '夜野ことり' && Object.keys(z).some((x) => /\.xml$/.test(x) && z[x].includes('夜野ことり')), 'Word：名前に、はじめから入っている');
  while (await page.locator('.modal').count()) await shut(page);
  // 原稿用紙・印刷：印刷の画面を開かずに、紙の中身だけを見る
  await page.evaluate(() => { window.__paper = []; window.print = () => { window.__paper.push([...document.body.children].slice(-3).map((x) => x.textContent).join('')); window.dispatchEvent(new Event('afterprint')); }; });
  const paper = async (go) => { await page.evaluate(() => { window.__paper = []; }); await go(); await page.waitForFunction(() => window.__paper.length > 0); return page.evaluate(() => window.__paper[0].replace(/\s/g, '')); };
  await page.evaluate(() => Tsuzuri.Manuscript.open()); await page.waitForSelector('.genko-preview');
  const genko = await paper(() => top(page).locator('.btn-primary').click());
  ok(genko.includes('夜野ことり'), '原稿用紙：題の次に、名前が入る'); while (await page.locator('.modal').count()) await shut(page);
  await page.evaluate(() => Tsuzuri.Preview.open()); await page.waitForSelector('.pv-overlay');
  const book = await paper(async () => { await page.locator('.pv-overlay .btn', { hasText: '印刷・PDF' }).click(); await page.waitForTimeout(300); const m = page.locator('.popmenu-item, .modal .btn-primary'); if (await m.count()) await m.first().click(); });
  ok(book.includes('夜野ことり'), 'プレビューの印刷：扉に、名前が入る'); await page.evaluate(() => Tsuzuri.Preview.close());
  // 書き出しの画面で、別の名前にしたとき
  r = await epub('別の名義'); ok(r.name === '別の名義' && await author() === '別の名義' && await page.evaluate(() => Tsuzuri.PenName.value) === '夜野ことり', '書き出しの画面で別の名前にすると、その作品だけの名前として覚える');
  r = await epub('このときだけ'); ok(r.was === '別の名義' && r.name === 'このときだけ' && await author() === '別の名義', '作品だけの名前があれば、そちらが先に入る。そのとき打ちかえた名前では、書きかえない');
  await work(page, { title: 'ほかの作品' }); r = await epub(); ok(r.was === '夜野ことり', 'ほかの作品では、いつものペンネーム');
  // 新人賞の応募：名前の欄
  await page.evaluate(() => Tsuzuri.PrizeDialog.open()); await page.waitForSelector('.prize-item'); await page.locator('.prize-item').first().click(); await page.waitForTimeout(500);
  const pens = await page.evaluate(() => [...document.querySelectorAll('.modal input')].map((x) => x.value).filter((v) => v === '夜野ことり').length);
  const step = page.locator('.modal .btn', { hasText: /応募の形|つくる|作る/ }).first(); if (!pens && await step.count()) { await step.click(); await page.waitForTimeout(500); }
  ok(await page.evaluate(() => [...document.querySelectorAll('.modal input')].some((x) => x.value === '夜野ことり')), '新人賞の応募：ペンネームの欄に、はじめから入っている');
  while (await page.locator('.modal').count()) await shut(page);
  ok(a && !errs.length && !out.length, 'エラーなし・外への通信なし ' + errs.concat(out).join(' / '));
  await ctx.close();
}

// ───────────────────────── バックアップ ─────────────────────────
async function back(browser) {
  console.log('バックアップ');
  const { ctx, page, errs } = await open(browser, PC);
  const pid = await work(page, { title: '星の図書館' }); await page.evaluate(() => Tsuzuri.PenName.set('夜野ことり'));
  const save = async (all) => { page.evaluate((x) => { if (x) Tsuzuri.App.exportAll(); else Tsuzuri.App.exportBackup(); }, all).catch(() => {}); const f = await grab(page, () => top(page).locator('.btn', { hasText: 'かけずに書き出す' }).click()); await page.waitForSelector('.modal .bk-done'); await shut(page); return f; };
  const one = await save(false), all = await save(true);
  const j1 = JSON.parse(one.data.toString('utf8')), j2 = JSON.parse(all.data.toString('utf8'));
  ok(!('penName' in j1) && !one.data.toString('utf8').includes('夜野ことり'), '1つの作品のファイルには、ペンネームを入れない（人に渡すことがあるため）');
  ok(j2.penName === '夜野ことり' && j2.projects.length === 1 && j2.projects[0].id === pid, '全部の作品のバックアップには、ペンネームも入る');
  await ctx.close();
  const load = async (pg, f) => { const [ch] = await Promise.all([pg.waitForEvent('filechooser'), pg.evaluate(() => { Tsuzuri.App.importBackup(); })]); await ch.setFiles({ name: f.name, mimeType: 'application/json', buffer: f.data }); };
  for (const [label, dev, had, answer, want] of [['「使う」を押す', PHONE, '', '使う', '夜野ことり'], ['キャンセルを押す', PC, '', 'キャンセル', ''], ['もう名前を決めてある端末', PHONE, 'この端末の名前', null, 'この端末の名前']]) {
    const b = await open(browser, dev); if (had) await b.page.evaluate((v) => Tsuzuri.PenName.set(v), had);
    await load(b.page, all);
    if (answer) { await b.page.waitForFunction(() => /このバックアップには、ペンネーム「夜野ことり」が入っています/.test((document.querySelector('.modal') || {}).textContent || '')); await press(b.page, top(b.page).locator('.btn', { hasText: answer })); }
    await b.page.waitForSelector('.editor-input'); await b.page.waitForTimeout(200);
    const got = await b.page.evaluate(() => [Tsuzuri.PenName.value, Tsuzuri.App.project.title, document.querySelectorAll('.modal').length]);
    ok(got[0] === want && got[1] === '星の図書館' && got[2] === 0, `読み込む：${label} → ${want || '名前なし'}のまま。作品は、どれも読み込める` ); if (label === '「使う」を押す') { await b.page.reload(); await ready(b.page); ok(await b.page.evaluate(() => Tsuzuri.PenName.load()) === '夜野ことり', '使うことにした名前は、開き直しても残る'); }
    if (!had) { await load(b.page, one); await b.page.waitForTimeout(900); ok(await b.page.evaluate((w) => Tsuzuri.PenName.value === w && !/ペンネーム/.test((document.querySelector('.modal') || {}).textContent || ''), want), '名前の入っていないファイルでは、何も聞かない'); }
    // おかしな中身
    if (answer === 'キャンセル') { const bad = Object.assign({}, j2, { penName: { name: 5 } }); await load(b.page, { name: 'bad.json', data: Buffer.from(JSON.stringify(bad)) }); await b.page.waitForTimeout(900); ok(await b.page.evaluate(() => Tsuzuri.PenName.value === '' && Tsuzuri.App.route === 'write'), '名前の所がおかしなファイルでも、作品は読み込める'); }
    ok(!b.errs.length, 'エラーなし ' + b.errs.join(' / ')); await b.ctx.close();
  }
  ok(!errs.length, 'エラーなし ' + errs.join(' / '));
}

// ───────────────────────── アプリのロック ─────────────────────────
async function lock(browser) {
  console.log('アプリのロック');
  const PW = 'hoshi furu yoru ni kaku monogatari'; const { ctx, page, errs } = await open(browser, PC);
  await work(page, { title: '星の図書館' }); await page.evaluate(() => Tsuzuri.PenName.set('夜野ことり'));
  await page.evaluate((pw) => Tsuzuri.Store.vault.enable(pw), PW); let r = await raw(page);
  ok(r && r.sealed && !/ことり/.test(r.text), 'ロックをかけると、ペンネームも暗号にして置く');
  await page.reload(); await page.waitForSelector('.lock-screen input[autocomplete="current-password"]', { timeout: 30000 });
  ok(await page.evaluate(async () => { document.dispatchEvent(new Event('visibilitychange')); await new Promise((k) => setTimeout(k, 300)); return Tsuzuri.PenName.value === '' && !/ことり/.test(document.body.textContent) && !Object.keys(localStorage).some((k) => /ことり/.test(localStorage.getItem(k))); }), 'ロックの画面の間は、名前がどこにも出ない');
  await page.locator('.lock-screen input[autocomplete="current-password"]').fill(PW); await page.locator('.lock-screen button[type=submit]').click(); await ready(page);
  await page.waitForFunction(() => Tsuzuri.PenName.value === '夜野ことり', null, { timeout: 8000 }).catch(() => {});
  ok(await page.evaluate(() => Tsuzuri.PenName.value) === '夜野ことり', 'ロックを外すと、また使える');
  await page.evaluate(() => Tsuzuri.PenName.set('朝野すずめ')); r = await raw(page); ok(r && r.sealed && !/すずめ/.test(r.text), 'ロックをかけたまま変えた名前も、暗号にして置く');
  await page.evaluate((pw) => Tsuzuri.Store.vault.disable(pw), PW); ok(JSON.stringify(await raw(page)) === '{"v":1,"name":"朝野すずめ"}', 'ロックをやめると、元の形に戻る');
  ok(!errs.length, 'エラーなし ' + errs.join(' / ')); await ctx.close();
}

// ───────────────────────── 大きさと色 ─────────────────────────
async function look(browser) {
  console.log('大きさと色');
  const lum = (c) => { const v = c.map((x) => { x /= 255; return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4); }); return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]; };
  const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
  const see = (page, sel) => page.evaluate((s) => {
    const c = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
    const rgba = (v) => { c.clearRect(0, 0, 1, 1); c.fillStyle = v; c.fillRect(0, 0, 1, 1); return [...c.getImageData(0, 0, 1, 1).data]; };
    const under = (el) => { for (let e = el; e; e = e.parentElement) { const b = rgba(getComputedStyle(e).backgroundColor); if (b[3] > 250) return b.slice(0, 3); } return [255, 255, 255]; };
    const m = [...document.querySelectorAll('.modal')].pop(), r = m.getBoundingClientRect(), box = m.querySelector(s), o = box.getBoundingClientRect(), b = m.querySelector('.modal-body');
    const words = [...box.querySelectorAll('p, li, strong, span, h3, label, .field-label')].filter((e) => [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()) && e.getClientRects().length);
    return { fit: r.top >= 0 && r.bottom <= innerHeight + 0.5 && r.left >= 0 && r.right <= innerWidth + 0.5, over: b.scrollWidth - b.clientWidth, cut: words.filter((e) => { const q = e.getBoundingClientRect(); return q.left < o.left - 0.5 || q.right > o.right + 0.5; }).length,
      ink: words.map((e) => [e.textContent.trim().slice(0, 12), rgba(getComputedStyle(e).color).slice(0, 3), under(e)]), tiny: words.filter((e) => parseFloat(getComputedStyle(e).fontSize) < 12).length,
      small: [...box.querySelectorAll('button, label.check, input[type=text]')].filter((e) => { const q = e.getBoundingClientRect(); return q.height && q.height < 43.5; }).map((e) => (e.textContent.trim() || e.type).slice(0, 10)) };
  }, sel);
  for (const [w, h, theme] of [[320, 568, 'light'], [360, 740, 'dark'], [412, 860, 'sepia'], [740, 336, 'dark'], [820, 1100, 'light'], [1280, 760, 'sepia']]) {
    const touch = w < 1000; const { ctx, page, errs } = await open(browser, { viewport: { width: w, height: h }, isMobile: touch, hasTouch: touch }, { theme });
    await work(page, { title: 'とても長い題名の、星が降る夜に閉まる図書館と返らない本の物語' });
    const judge = async (what, sel) => { await page.waitForTimeout(350); const s = await see(page, sel); const pale = s.ink.map(([t, a, b]) => [t, ratio(a, b)]).filter((x) => x[1] < 4.5);
      ok(s.fit && s.over <= 0 && !s.cut && !s.tiny && (!touch || !s.small.length) && !pale.length, `${w}×${h}（${theme}）：${what}が、はみ出さず、押しやすく、読める` + (pale.length ? '・薄い ' + pale.slice(0, 4).map((x) => x[0] + x[1].toFixed(2)) : '') + (touch && s.small.length ? '・小さい ' + s.small.slice(0, 5) : '') + (s.over > 0 || s.cut || !s.fit ? `・はみ出し ${s.over} ${s.cut} ${s.fit}` : '')); };
    await pref(page); await judge('設定の「ペンネーム」', '.pen-name'); await edit(page); await judge('決める画面', '.pen-edit');
    await decide(page, 'とても長いペンネームの夜野ことり・朝野すずめ・昼野つばめ連名'); await judge('長い名前を決めたあと', '.pen-name');
    ok(!errs.length, `${w}×${h}：エラーなし ` + errs.join(' / ')); await ctx.close();
  }
  // キーボードだけで
  const { ctx, page } = await open(browser, PC); await pref(page); await page.locator('.pen-go').focus(); await page.keyboard.press('Enter'); await page.waitForFunction(() => document.activeElement.matches('.pen-edit input[type=text]'));
  await page.keyboard.insertText('夜野ことり'); await page.keyboard.press('Enter'); await page.waitForFunction(() => !document.querySelector('.pen-edit'));
  ok(await now(page) === '夜野ことり' && await page.evaluate(() => document.activeElement.matches('.pen-go')), 'キーボードだけで決められ、元のボタンに戻る'); await ctx.close();
}

// ───────────────────────── 1ファイル版 ─────────────────────────
async function file(browser) {
  console.log('1ファイル版（ファイルを直接開く）');
  const { ctx, page, errs, out } = await open(browser, PC, { url: DIST });
  await pref(page); await edit(page); await decide(page, '夜野ことり'); await page.reload(); await ready(page); await pref(page);
  ok(await now(page) === '夜野ことり', '決めた名前が、開き直しても残る'); ok(!errs.length && !out.length, 'エラーなし・外への通信なし ' + errs.concat(out).join(' / '));
  await ctx.close();
}

const ALL = { set, use, back, lock, look, file };
(async () => {
  const browser = await chromium.launch();
  try { for (const k of Object.keys(ALL)) if (!ONLY.length || ONLY.includes(k)) await ALL[k](browser); } catch (e) { ng++; console.log('  ✗ 途中で止まりました：' + e.stack); }
  await browser.close();
  console.log(ng ? 'うまくいかない所があります' : 'すべて成功'); process.exit(ng ? 1 : 0);
})();
