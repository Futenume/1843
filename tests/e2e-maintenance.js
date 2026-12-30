// 水曜のメンテナンス（js/maintenance.js・js/checkup.js）の確認（任意）。Playwright が必要です。
//   python3 -m http.server 8765 &   （リポジトリ直下で）のあとに
//   node tests/e2e-maintenance.js
//   E2E_ONLY=launch,writing node tests/e2e-maintenance.js   … その組だけ
// 組：launch（その時間に開く）writing（書いている途中）skip（先に使う）later（あとから裏で）hand（設定から）none（作品がない）
//     repair（一覧のずれを直す）lost（読めなくなった作品）lock（ロック）tabs（2つのタブ）update（新しい版・夢筆のファイル）file（1ファイル版）look（大きさ・色）
// 時計は偽物（page.clock）。水曜の何時にするかは js/maintenance.js の PLAN から読むので、時間を変えても、そのまま使える
process.env.TZ = 'Asia/Tokyo'; // 時間の書き方を、ブラウザと同じにする
const { chromium } = require('playwright');
const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const REPO = path.join(__dirname, '..');
const BASE = process.env.BASE_URL || 'http://127.0.0.1:8765/index.html';
const ONLY = (process.env.E2E_ONLY || '').split(',').filter(Boolean);
function ok(c, m) { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) process.exitCode = 1; return !!c; }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ───── 時間 ─────
globalThis.window = globalThis;
globalThis.Tsuzuri = {};
require('../js/maintenance.js');
const M = globalThis.Tsuzuri.Maintenance;
const MIN = 60000, HOUR = 60 * MIN, DAY = 24 * HOUR;
const { from: FROM, to: TO } = M.slot(Date.parse('2026-12-30T14:59:00Z')); // 2026年12月30日（水）の回
const at = (ms) => new Date(ms);

// ───── ブラウザ ─────
// Google Fonts には取りに行かない。通信の差し替え（route）は、サービスワーカーの動きを変えるので使わない
const ARGS = ['--host-resolver-rules=MAP fonts.googleapis.com 127.0.0.1:9, MAP fonts.gstatic.com 127.0.0.1:9'];
const PHONE = { viewport: { width: 360, height: 740 }, hasTouch: true, isMobile: true };
const PC = { viewport: { width: 1280, height: 800 } };
const COMMON = { timezoneId: 'Asia/Tokyo', locale: 'ja-JP', acceptDownloads: true };
const errs = [];
function seed(more) {
  if (!/^(http|file)/.test(location.protocol)) return;
  const s = (k, v) => { try { if (localStorage.getItem(k) == null) localStorage.setItem(k, v); } catch (e) { /* なし */ } };
  s('tsuzuri.tourAutoStarted', 'true'); s('tsuzuri.tutorialVer', '4'); s('tsuzuri.tipsOff', 'true'); s('tsuzuri.renameNoticed', 'true');
  s('tsuzuri.tourOffered', 'true'); s('tsuzuri.newsSeen', '"2999-01-01"');
  Object.entries(more || {}).forEach(([k, v]) => s(k, v));
}
function watch(page) {
  page.on('pageerror', (e) => errs.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/ERR_|Failed to load resource|fonts/.test(m.text())) errs.push(m.text()); });
  return page;
}
let browser = null;
/** 新しい端末。戻り値の page は、まだ何も開いていない。偽の時計は time から始まる */
async function device(opts, time, seeds) {
  const ctx = await browser.newContext(Object.assign({ serviceWorkers: 'block' }, COMMON, opts || PHONE));
  await ctx.addInitScript(seed, seeds || {});
  const page = watch(await ctx.newPage());
  await page.clock.install({ time: at(time == null ? FROM - 4 * DAY : time) });
  return { ctx, page };
}
/** 時計を進めながら、条件がそろうまで待つ（そろったらその値。だめなら null） */
async function until(page, fn, arg, o) {
  const { step, max, real } = Object.assign({ step: 200, max: 40000, real: 12 }, o);
  for (let t = 0; t <= max; t += step) {
    let v = null;
    try { v = await page.evaluate(fn, arg); } catch (e) { /* 開き直している途中 */ }
    if (v) return v;
    try { await page.clock.runFor(step); } catch (e) { /* 開き直している途中 */ }
    await sleep(real);
  }
  return null;
}
/** 時計を ms だけ進める */
const pass = async (page, ms, o) => { await until(page, () => false, null, Object.assign({ max: ms - 1 }, o)); };
const ready = () => !!(window.Tsuzuri && Tsuzuri.App && Tsuzuri.App.openProject && !document.getElementById('boot') && (document.querySelector('.home-feedback') || document.querySelector('.editor-input')));
async function go(page, time, url) {
  if (time != null) await page.clock.setSystemTime(at(time));
  await page.goto(url || BASE);
  return until(page, ready);
}
const WORKS = [['星の王国', 300], ['海の底', 400], ['雨の日の手紙', 20]]; // 3,000字より短く（長いと、バックアップのお願いが出る）
/** 作品を作る。戻り値は番号 */
const addWorks = (page, list) => page.evaluate(async (l) => {
  const out = [];
  for (const [t, n] of l) { const q = Tsuzuri.Store.newProject(t); q.chapters[0].body = '　空を見た。'.repeat(n) + t; await Tsuzuri.Store.saveProject(q); out.push(q.id); }
  return out;
}, list || WORKS);
/** 作品とごみ箱の中身（保存してある形のまま） */
const contents = (page) => page.evaluate(async () => {
  const db = await new Promise((r, j) => { const q = indexedDB.open('tsuzuri'); q.onsuccess = () => r(q.result); q.onerror = () => j(q.error); });
  const out = {};
  await new Promise((r) => { const st = db.transaction('kv').objectStore('kv'); const c = st.openCursor(); c.onsuccess = () => { const x = c.result; if (!x) { r(); return; } if (/^(project|trash):/.test(x.key)) out[x.key] = JSON.stringify(x.value); x.continue(); }; });
  db.close();
  return out;
});
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
/** 「メンテナンス中」の画面の様子（出ていなければ null） */
const screen = () => {
  const e = document.querySelector('.mt-screen');
  if (!e) return null;
  return {
    title: e.querySelector('.mt-title').textContent, over: e.classList.contains('is-over'), time: e.querySelector('.mt-time').textContent, lead: e.querySelector('.mt-lead').textContent,
    steps: [...e.querySelectorAll('.mt-step')].map((x) => [x.dataset.step, x.classList.contains('is-done') ? 'done' : x.classList.contains('is-now') ? 'now' : '', x.querySelector('.mt-note').textContent]),
    result: [...e.querySelectorAll('.mt-list li')].map((x) => x.firstChild.textContent), buttons: [...e.querySelectorAll('button')].map((x) => x.textContent),
  };
};
const isOver = () => !!document.querySelector('.mt-screen.is-over');
const noScreen = () => !document.querySelector('.mt-screen');
/** 画面が閉じたあと、下の画面を触れるか */
const usable = () => ![...document.body.children].some((x) => x.inert || x.classList.contains('mt-under'));
const toast = (page) => page.evaluate(() => { const t = document.getElementById('toast'); return t && t.classList.contains('show') ? t.textContent : ''; });
const report = (page) => page.evaluate(() => Tsuzuri.Store.get('checkup'));
const strip = (page) => page.evaluate(() => (document.querySelector('.mt-strip') || {}).textContent || '');
const bar = (page) => page.evaluate(() => (document.querySelector('.mt-bar') || {}).textContent || '');
const touch = (page) => page.keyboard.press('Shift');
async function type(page, text) { await page.evaluate(() => { const t = document.querySelector('.editor-input'); t.focus(); t.setSelectionRange(t.value.length, t.value.length); }); await page.keyboard.insertText(text); }
const openWork = async (page, id) => { await page.evaluate((x) => Tsuzuri.App.openProject(x, 'write'), id); await until(page, () => !!document.querySelector('.editor-input')); };
const savedBody = (page, id) => page.evaluate(async (x) => (await Tsuzuri.Store.loadProject(x)).chapters[0].body, id);

const T = {};

T.launch = async () => {
  console.log('その時間に開いたとき：「メンテナンス中」の画面から始まり、終わると開く');
  const { ctx, page } = await device(Object.assign({}, PHONE, { serviceWorkers: 'allow' }));
  await go(page);
  await addWorks(page);
  await go(page); // 2回目から、サービスワーカーが受け持つ
  await until(page, () => !!navigator.serviceWorker.controller);
  ok(!(await strip(page)), '4日前には、何も出ていない');
  const before = await contents(page);
  await page.addInitScript(() => {
    // 読み込み画面が消えた瞬間に、書く画面・一覧が見えていないか
    window.__bare = [];
    new MutationObserver((list) => list.forEach((m) => m.removedNodes.forEach((n) => { if (n.id === 'boot') window.__bare.push(!document.querySelector('.mt-screen')); }))).observe(document, { childList: true, subtree: true });
  });
  await page.clock.setSystemTime(at(FROM + MIN));
  await page.goto(BASE);
  const first = await until(page, screen);
  ok(first && first.title === 'メンテナンス中', '「メンテナンス中」の画面が出る');
  ok(first && first.time.includes(M.span(FROM)) && first.time.includes('毎週水曜'), `時間が書いてある（${first && first.time}）`);
  ok(first && /終わりしだい/.test(first.lead) && !/書きかけ/.test(first.lead), '終わりしだい開くと書いてある（開いたところなので、書きかけのことは書かない）');
  ok(first && first.steps.map((x) => x[0]).join() === 'update,works,files', 'していることが並ぶ（新しい版・作品・夢筆のファイル）');
  ok(await page.evaluate(() => [...document.body.children].filter((x) => !['boot', 'toast', 'maintenance'].includes(x.id)).every((x) => x.inert)), '下の画面は、触れないようにしてある');
  const end = await until(page, () => (document.querySelector('.mt-screen.is-over') ? true : null));
  const s = await page.evaluate(screen);
  ok(end && s.title === 'メンテナンスが終わりました', '終わったと書く');
  ok(same(await page.evaluate(() => window.__bare), [false]), '読み込み画面が消えたとき、下の画面をちらっと見せない');
  ok(s.steps.every((x) => x[1] === 'done') && s.steps[0][2] === '最新です' && s.steps[1][2] === '3作' && /^\d+個$/.test(s.steps[2][2]), `したことと数が書いてある（${s.steps.map((x) => x[2]).join('・')}）`);
  ok(s.lead === '直す所は、ありませんでした。', '結果を、ひとことで書く');
  ok(await page.evaluate(() => document.querySelector('.mt-actions').inert), '出た直後のボタンは、押し間違えないように、少しの間は効かない');
  await pass(page, 1000);
  ok(await page.evaluate(() => !document.querySelector('.mt-actions').inert), 'すぐに押せるようになる');
  await pass(page, 5000);
  ok(!(await page.evaluate(noScreen)), '読む間は、出したままにする');
  const y0 = await page.evaluate(() => Math.round(document.querySelector('.home .section-title').getBoundingClientRect().top));
  ok(await until(page, noScreen, null, { step: 50, max: 6000 }), '直した所もお願いもなければ、ひとりで閉じる');
  ok(!(await page.evaluate(usable)), '閉じた瞬間の指が、下の画面のボタンに当たらない');
  await pass(page, 600);
  ok(await page.evaluate(usable), '下の画面を、いつもどおり使える');
  const y1 = await page.evaluate(() => Math.round(document.querySelector('.home .section-title').getBoundingClientRect().top));
  ok(/水曜の点検/.test(await strip(page)) && /直す所は、ありませんでした/.test(await strip(page)), '作品の一覧の上に、結果が残る');
  ok(Math.abs(y1 - y0) < 80 && y1 === await page.evaluate(() => Math.round(document.querySelector('.home .section-title').getBoundingClientRect().top)), '閉じたあとに、一覧がずれない');
  ok(same(await contents(page), before), '作品の中身は、1文字も変わらない');
  const r = await report(page);
  ok(r && r.how === 'window' && r.works === 3 && r.files > 60 && r.fixed.length === 0, '結果を、この端末に残す');
  await go(page, FROM + 5 * MIN);
  ok(await page.evaluate(noScreen), '同じ週にもう一度開いても、出ない');
  await go(page, FROM + 7 * DAY + MIN, BASE).catch(() => null);
  ok(await until(page, isOver), '次の週には、また出る');
  await page.locator('.mt-go').click({ timeout: 3000 }).catch(() => {});
  await pass(page, 1000);
  await until(page, isOver, null, { max: 200 });
  await page.evaluate(() => { const b = document.querySelector('.mt-go'); if (b) b.click(); });
  ok(await until(page, noScreen) && await page.evaluate(usable), '「夢筆を使う」で、すぐに閉じる');

  console.log('書く画面を開いたまま、読み込み直されたとき');
  await page.locator('.project-card', { hasText: '星の王国' }).click();
  await until(page, () => !!document.querySelector('.editor-input'));
  await page.clock.setSystemTime(at(FROM + 14 * DAY + MIN));
  await page.reload();
  ok(await until(page, isOver), '画面が出て、終わる');
  await pass(page, 9500);
  ok(await page.evaluate(noScreen) && await page.evaluate(usable) && await page.evaluate(() => !!document.querySelector('.editor-input')), 'ひとりで閉じると、前の続きが開いている');
  await type(page, '　続きを書いた。');
  await pass(page, 1500);
  ok((await page.evaluate(async () => (await Tsuzuri.Store.loadProject(Tsuzuri.App.project.id)).chapters[0].body)).endsWith('　続きを書いた。'), 'そのまま書けて、保存される');
  await ctx.close();
};

T.writing = async () => {
  console.log('書いている途中に、その時間になったとき：覆わずに、下に小さく知らせる');
  const { ctx, page } = await device(PHONE);
  await go(page);
  const [id] = await addWorks(page);
  await go(page, FROM - 11 * MIN);
  await openWork(page, id);
  await type(page, '　風が吹いた。');
  await pass(page, 6000);
  ok(!(await bar(page)), '11分前には、まだ出ない');
  await page.clock.setSystemTime(at(FROM - 9 * MIN));
  await type(page, '　鳥が鳴いた。');
  await pass(page, 6000);
  ok((await bar(page)).includes(`${M.span(FROM).split('〜')[0]}から、水曜のメンテナンスです`), `10分前から、下に知らせる（${await bar(page)}）`);
  ok(await page.evaluate(() => document.activeElement === document.querySelector('.editor-input')), '打っている欄から、カーソルが離れない');
  const box = await page.evaluate(() => { const b = document.querySelector('.mt-bar').getBoundingClientRect(); return { l: b.left, r: innerWidth - b.right, h: b.height, x: document.querySelector('.mt-bar .btn-icon, .mt-bar button').getBoundingClientRect().height }; });
  ok(box.l >= 0 && box.r >= 0 && box.h < 90 && box.x >= 44, `画面からはみ出さず、ボタンは押しやすい大きさ（${Math.round(box.h)}・${Math.round(box.x)}）`);
  await page.locator('.mt-bar button').click();
  await pass(page, 12000);
  ok(!(await bar(page)), '閉じたら、もう出ない');

  await page.clock.setSystemTime(at(FROM + MIN));
  await type(page, '　日が暮れた。');
  await pass(page, 6000);
  ok(/メンテナンスの時間です/.test(await bar(page)) && await page.evaluate(noScreen), '時間になっても、書いている途中なら、画面を覆わない');
  await type(page, '　まだ保存していない。');
  const was = await page.evaluate(() => Tsuzuri.App.saveState);
  await page.locator('.mt-bar .btn-primary').click();
  const s = await until(page, screen);
  ok(was !== 'saved' && s && s.steps[0][0] === 'save' && s.steps[0][1] === 'done' && /書きかけは、保存しました/.test(s.lead), '「始める」を押すと、書きかけを保存してから始める');
  ok((await savedBody(page, id)).endsWith('　まだ保存していない。'), '画面を出したときには、もう保存してある');
  ok(await until(page, isOver), '終わる');
  await pass(page, 700);
  await page.locator('.mt-go').click();
  await pass(page, 300);
  ok(await page.evaluate(usable) && (await page.evaluate(() => document.querySelector('.editor-input').value)).endsWith('　まだ保存していない。'), '閉じると、続きから書ける');
  await type(page, '　続き。');
  await pass(page, 2000);
  ok((await savedBody(page, id)).endsWith('　続き。'), '続きも、保存される');
  ok(!(await bar(page)), '済んだら、下の知らせも出ない');
  await ctx.close();

  console.log('「あとで」・手を止めて3分・ダイアログの途中・保存できないとき・練習の途中');
  {
    const { ctx: c2, page: p } = await device(PHONE);
    await go(p);
    const [a] = await addWorks(p);
    await go(p, FROM + MIN - 20000);
    await until(p, isOver); // 開いたところでは出るので、済ませずに、この週の印だけ外す
    await p.evaluate(() => { localStorage.setItem('tsuzuri.checkupKey', '"2000-01-05"'); document.querySelector('.mt-go') && document.querySelector('.mt-go').click(); });
    await until(p, noScreen); await pass(p, 600);
    await openWork(p, a);
    await type(p, '　書いている。');
    await pass(p, 6000);
    ok(/時間です/.test(await bar(p)), '（書いている途中に知らせが出ている）');
    await p.locator('.mt-bar button', { hasText: 'あとで' }).click();
    await pass(p, 2000);
    ok(!(await bar(p)) && await p.evaluate(noScreen), '「あとで」：知らせが消え、画面も出ない');
    ok(await until(p, async () => { const r = await Tsuzuri.Store.get('checkup'); return r && r.how === 'later'; }, null, { max: 60000 }), '「あとで」：手の空いたときに、裏で点検する');
    ok(await p.evaluate(noScreen), '「あとで」：裏の点検では、画面を出さない');

    await p.evaluate(() => { localStorage.setItem('tsuzuri.checkupKey', '"2000-01-05"'); localStorage.removeItem('tsuzuri.checkupSkip'); });
    await type(p, '　手を止める前の文。');
    await p.evaluate(() => Tsuzuri.App.openSettings('view'));
    await pass(p, 4 * MIN, { step: 1000, real: 6 });
    ok(await p.evaluate(noScreen), 'ダイアログを開いている間は、始めない');
    await p.evaluate(() => document.querySelector('.modal-overlay .modal-header button[title="閉じる"]').click());
    ok(await until(p, screen, null, { max: 12000 }), '手を止めて3分たっていれば、ダイアログを閉じたあと、ひとりで始まる');
    ok((await savedBody(p, a)).endsWith('　手を止める前の文。'), '書きかけは、保存してある');
    await until(p, isOver); await pass(p, 700); await p.locator('.mt-go').click(); await pass(p, 300);

    await p.evaluate(() => { localStorage.setItem('tsuzuri.checkupKey', '"2000-01-05"'); window.__save = Tsuzuri.Store.saveProject; Tsuzuri.Store.saveProject = async () => { throw new Error('テスト用：保存できない'); }; });
    await type(p, '　保存できない文。');
    await pass(p, 4 * MIN, { step: 1000, real: 6 });
    ok(await p.evaluate(noScreen) && (await p.evaluate(() => document.querySelector('.editor-input').value)).endsWith('　保存できない文。'), '書きかけを保存できないときは、始めない（書いたものは画面に残っている）');
    errs.length = 0; // 保存できないことの記録（わざと起こしたもの）
    await p.evaluate(() => { Tsuzuri.Store.saveProject = window.__save; });
    await type(p, '　保存できた文。');
    ok(await until(p, screen, null, { max: 5 * MIN, step: 1000 }), '保存できるようになったら、始まる');
    await until(p, isOver); await pass(p, 700); await p.locator('.mt-go').click(); await pass(p, 300);
    ok((await savedBody(p, a)).endsWith('　保存できた文。'), '書いたものは、すべて保存されている');

    await p.evaluate(() => { localStorage.setItem('tsuzuri.checkupKey', '"2000-01-05"'); Tsuzuri.Tour.start('basics'); });
    await until(p, () => Tsuzuri.Tour.isActive());
    await pass(p, 4 * MIN, { step: 1000, real: 6 });
    ok(await p.evaluate(() => Tsuzuri.Tour.isActive()) && await p.evaluate(noScreen) && !(await bar(p)), '使い方の練習の途中では、画面も知らせも出さない');
    await c2.close();
  }
};

T.skip = async () => {
  console.log('「先に使う」・戻るボタン');
  for (const how of ['先に使う', '戻るボタン']) {
    const { ctx, page } = await device(PHONE);
    await go(page);
    await addWorks(page, Array.from({ length: 12 }, (_, i) => ['作品' + (i + 1), 200]));
    await page.clock.setSystemTime(at(FROM + MIN));
    await page.goto(BASE);
    await until(page, () => !!document.querySelector('.mt-screen') && !document.getElementById('boot'), null, { step: 40, real: 4 });
    ok(!(await page.evaluate(isOver)), `（${how}：点検の途中）`);
    if (how === '先に使う') await page.locator('.mt-skip').click(); else await page.keyboard.press('Escape');
    await pass(page, 300, { step: 50 });
    ok(await page.evaluate(noScreen) && await page.evaluate(usable), `${how}：すぐに閉じて、使える`);
    ok(/残りの点検は、裏で済ませます/.test(await toast(page)), `${how}：残りは裏で済ませると知らせる`);
    ok(await until(page, async () => !!(await Tsuzuri.Store.get('checkup')), null, { max: 60000 }), `${how}：残りの点検も、終わりまで進む`);
    const r = await report(page);
    ok(r.works === 12 && r.how === 'window', `${how}：全部の作品を確かめている`);
    ok(await until(page, () => { const t = document.getElementById('toast'); return t && t.classList.contains('show') && /メンテナンスが終わりました/.test(t.textContent); }, null, { max: 5000 }), `${how}：終わったら、下に短く知らせる`);
    await page.reload(); await until(page, ready);
    ok(await page.evaluate(noScreen), `${how}：開き直しても、もう出ない`);
    await ctx.close();
  }
};

T.later = async () => {
  console.log('その時間に開いていなかったとき：次に開いたときに、裏で点検する');
  const { ctx, page } = await device(PHONE);
  await go(page);
  const [id] = await addWorks(page);
  await go(page, FROM + 30 * HOUR);
  ok(await page.evaluate(noScreen) && !(await bar(page)) && !(await strip(page)), '開いたところでは、何も出さない');
  await openWork(page, id);
  let started = false;
  for (let i = 0; i < 20; i++) { await type(page, '　書く。'); await pass(page, 3000); started = started || !!(await report(page)); }
  ok(!started, '書いている間（1分）は、始めない');
  const text = await page.evaluate(() => document.querySelector('.editor-input').value);
  ok(await until(page, async () => { const r = await Tsuzuri.Store.get('checkup'); return !!r; }, null, { max: 30000 }), '手を止めると、始まって終わる');
  const said = await until(page, () => { const t = document.getElementById('toast'); return t && t.classList.contains('show') && /今週の点検が終わりました。直す所は、ありませんでした/.test(t.textContent) ? t.textContent : null; }, null, { max: 3000 });
  ok(said, '下に、短く知らせる');
  ok(await page.evaluate(() => document.querySelector('.editor-input').value) === text && await page.evaluate(noScreen), '書いている画面は、そのまま');
  await page.locator('.toast-action').click();
  await pass(page, 300);
  const dlg = await page.evaluate(() => (document.querySelector('.modal') || {}).textContent || '');
  ok(/水曜の点検の結果/.test(dlg) && /開いたあとに点検しました/.test(dlg) && /作品 3つ/.test(dlg), '「くわしく」で、いつ・何を確かめたかが読める');
  await page.evaluate(() => document.querySelector('.modal-header button[title="閉じる"]').click());
  await go(page, FROM + 31 * HOUR);
  await pass(page, 40000, { step: 1000 });
  ok((await report(page)).at < FROM + 31 * HOUR, '同じ週には、もう点検しない');

  console.log('作品の一覧の帯：始まる前・結果・閉じる');
  await page.evaluate(() => { Tsuzuri.App.project = null; Tsuzuri.UI.lsSet('tsuzuri.current', null); });
  await go(page, FROM + 7 * DAY - 6 * HOUR);
  ok(/水曜のメンテナンス/.test(await strip(page)), `半日前から、作品の一覧の上に出る（${await strip(page)}）`);
  await page.locator('.mt-strip-main').click(); await pass(page, 300);
  ok(/書いた文章は、消したり書き換えたりしません/.test(await page.evaluate(() => document.querySelector('.modal').textContent)), '押すと、何をするのかが読める');
  await page.evaluate(() => document.querySelector('.modal-header button[title="閉じる"]').click());
  await go(page, FROM + 7 * DAY + 3 * HOUR);
  const res = { v: 1, how: 'later', works: 3, chars: 9000, trash: 0, files: 0, fixed: [], todo: [] };
  await page.evaluate(async (r) => { localStorage.setItem('tsuzuri.checkupKey', JSON.stringify(Tsuzuri.Maintenance.slot(Date.now()).key)); await Tsuzuri.Store.set('checkup', Object.assign({ at: Date.now() }, r)); }, res);
  await go(page, FROM + 7 * DAY + 4 * HOUR);
  ok(/直す所は、ありませんでした/.test(await strip(page)), '結果が出る');
  await go(page, FROM + 9 * DAY + 5 * HOUR);
  ok(!(await strip(page)), '何もなかった結果は、2日たつと出なくなる');
  await page.evaluate(async (r) => { await Tsuzuri.Store.set('checkup', Object.assign({ at: Date.now() - 3 * 86400000 }, r, { todo: [{ c: 'backup', n: 2 }] })); }, res);
  await go(page, FROM + 9 * DAY + 5 * HOUR);
  ok(/お願いが1つあります/.test(await strip(page)), 'お願いがある結果は、閉じるまで出ている');
  await page.locator('.mt-strip-x').click();
  ok(!(await strip(page)), '× で消える');
  await go(page, FROM + 9 * DAY + 6 * HOUR);
  ok(!(await strip(page)), '開き直しても、消えたまま');
  await ctx.close();
};

T.hand = async () => {
  console.log('設定の「データ」から、自分で点検する');
  const { ctx, page } = await device(PC);
  await go(page);
  await addWorks(page, [['長い作品', 900], ['短い作品', 10]]);
  await go(page, FROM - DAY);
  await page.evaluate(() => Tsuzuri.App.openSettings('data'));
  await pass(page, 300);
  const sec = await page.evaluate(() => document.querySelector('.mt-section').textContent);
  ok(sec.includes('毎週水曜の ' + M.span(FROM)) && /まだ点検していません/.test(sec), '時間と、していることが書いてある');
  await page.locator('.mt-now').click();
  ok(await until(page, () => [...document.querySelectorAll('.modal h2')].some((x) => x.textContent === '水曜の点検の結果')), '「今すぐ点検する」で、結果が出る');
  const top = () => page.evaluate(() => { const all = document.querySelectorAll('.modal'); return all[all.length - 1].textContent; });
  ok(/「今すぐ点検する」で点検しました/.test(await top()) && /しばらくバックアップしていない作品が、1つあります/.test(await top()), '長い作品のバックアップを、すすめる');
  await page.locator('.mt-report .mt-do', { hasText: 'すべての作品をバックアップ' }).click();
  ok(await until(page, () => { const all = document.querySelectorAll('.modal'); return /バックアップ/.test(all[all.length - 1].querySelector('h2').textContent) && /パスワード/.test(all[all.length - 1].textContent); }), 'その場で、バックアップへ進める');
  const got = page.waitForEvent('download');
  await page.locator('.modal-footer button', { hasText: 'かけずに' }).last().click();
  const file = await got;
  const data = JSON.parse(fs.readFileSync(await file.path(), 'utf8'));
  ok(data.projects.length === 2, 'バックアップに、全部の作品が入っている');
  await pass(page, 500);
  await page.evaluate(() => document.querySelectorAll('.modal-overlay').forEach((x) => x.remove()));
  await page.evaluate(() => Tsuzuri.App.openSettings('data')); await pass(page, 300);
  await page.locator('.mt-now').click();
  ok(await until(page, () => { const all = document.querySelectorAll('.modal'); return /直す所は、ありませんでした/.test(all[all.length - 1].textContent); }), 'バックアップしたあとは、お願いが出ない');
  ok(await page.locator('.mt-prev').count() === 1, '前の結果を、あとから見られる');
  await ctx.close();
};

T.none = async () => {
  console.log('作品がまだないとき・はじめて開いたとき');
  const { ctx, page } = await device(PHONE);
  await go(page, FROM + MIN);
  await pass(page, 4 * MIN, { step: 1000, real: 6 });
  ok(await page.evaluate(noScreen) && !(await bar(page)) && !(await strip(page)) && !(await report(page)), '何も出さず、点検もしない');
  await addWorks(page);
  await go(page, FROM + 6 * MIN);
  await pass(page, 40000, { step: 1000 });
  ok(await page.evaluate(noScreen) && !(await report(page)), '作ったばかりの作品を、その週に点検することもない');
  await go(page, FROM + 7 * DAY - HOUR);
  ok(/あと|きょう|水曜のメンテナンス/.test(await strip(page)), '次の週からは、始まる前に知らせる');
  await ctx.close();
  {
    // はじめての人（案内が始まる）
    const c = await browser.newContext(Object.assign({ serviceWorkers: 'block' }, COMMON, PHONE));
    const p = watch(await c.newPage());
    await p.clock.install({ time: at(FROM + MIN) });
    await p.goto(BASE);
    ok(await until(p, () => !!document.querySelector('.tour-layer') || (window.Tsuzuri && Tsuzuri.Tour && Tsuzuri.Tour.isActive && Tsuzuri.Tour.isActive())), '（はじめて開くと、案内が始まる）');
    await pass(p, 4 * MIN, { step: 1000, real: 6 });
    ok(await p.evaluate(noScreen) && !(await bar(p)), 'はじめての案内の途中に、メンテナンスの画面は出ない');
    await c.close();
  }
};

T.repair = async () => {
  console.log('本物の保存場所で、一覧のずれを直す');
  const { ctx, page } = await device(PHONE);
  await go(page);
  const ids = await addWorks(page, [['星の王国', 300], ['海の底', 40], ['雨の日の手紙', 20], ['捨てた作品', 5]]);
  await page.evaluate(async (l) => {
    const S = Tsuzuri.Store;
    await S.deleteProject(l[3]);
    const list = await S.get('projects');
    // 「星の王国」の行が抜け、「海の底」の題が古く、ごみ箱の一覧も消えている。「雨の日の手紙」は、2つの話の番号が同じ
    await S.set('projects', list.filter((x) => x.id !== l[0]).map((x) => (x.id === l[1] ? Object.assign({}, x, { title: '古い題', chars: 1 }) : x)));
    await S.set('trashProjects', []);
    const p = await S.get('project:' + l[2]);
    p.chapters.push(Object.assign({}, p.chapters[0], { title: '第二話', body: '　二つめの話。' }));
    await S.set('project:' + l[2], p);
  }, ids);
  const before = await contents(page);
  await go(page, FROM - 2 * DAY);
  ok(!(await page.evaluate(() => document.querySelector('.project-grid').textContent)).includes('星の王国'), '（抜けた作品は、一覧に出ていない）');
  await page.clock.setSystemTime(at(FROM + MIN));
  await page.goto(BASE);
  ok(await until(page, isOver), '点検が終わる');
  const s = await page.evaluate(screen);
  ok(s.result.length === 4 && /4つ直しました/.test(s.lead), `直したものが並ぶ（${s.result.join(' ／ ')}）`);
  await pass(page, 12000);
  ok(!(await page.evaluate(noScreen)), '直したものがあるときは、読んで押すまで閉じない');
  await page.locator('.mt-go').click();
  await until(page, noScreen); await pass(page, 600);
  const cards = await page.evaluate(() => [...document.querySelectorAll('.project-card h3')].map((x) => x.textContent).sort());
  ok(same(cards, ['星の王国', '海の底', '雨の日の手紙'].sort()), '閉じると、一覧に全部そろっている');
  ok(/ごみ箱（1）/.test(await page.evaluate(() => (document.querySelector('.home-trash') || {}).textContent || '')), 'ごみ箱の作品も、また出ている');
  const after = await contents(page);
  const diff = Object.keys(before).filter((k) => before[k] !== after[k]);
  ok(same(Object.keys(before).sort(), Object.keys(after).sort()) && same(diff, ['project:' + ids[2]]), '書き換えたのは、番号の重なった作品だけ');
  const strip2 = (t) => { const o = JSON.parse(t); o.chapters.forEach((c) => { delete c.id; }); return JSON.stringify(o); };
  ok(strip2(before[diff[0]]) === strip2(after[diff[0]]), 'その作品も、変わったのは番号だけ（題も本文もそのまま）');
  await page.evaluate((x) => Tsuzuri.App.openProject(x, 'write'), ids[2]);
  await until(page, () => !!document.querySelector('.editor-input'));
  const two = await page.evaluate(async () => { const p = Tsuzuri.App.project; const out = []; for (const c of p.chapters) { Tsuzuri.App.navigate('write', { id: c.id }); await new Promise((r) => setTimeout(r, 0)); out.push(document.querySelector('.editor-input').value); } return out; });
  ok(two.length === 2 && two[0] !== two[1] && two[1] === '　二つめの話。', '2つめの話も、開けるようになった');
  await ctx.close();
};

/** ブラウザの保存ファイル（大きな値は別のファイルになる）を消す。戻り値は消した数 */
function loseBlobs(dir) {
  let n = 0;
  const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).forEach((e) => { const f = path.join(d, e.name); if (e.isDirectory()) walk(f); else if (/indexeddb\.blob/.test(f)) { fs.unlinkSync(f); n++; } });
  walk(path.join(dir, 'Default', 'IndexedDB'));
  return n;
}
T.lost = async () => {
  console.log('端末の中で、作品が1つ読めなくなったとき（ブラウザの保存ファイルを、本当に消す）');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'yumefude-lost-'));
  const start = async (time) => {
    const c = await chromium.launchPersistentContext(dir, Object.assign({ args: ARGS, serviceWorkers: 'block' }, COMMON, PHONE));
    await c.addInitScript(seed, {});
    const p = watch(await c.newPage());
    await p.clock.install({ time: at(time) });
    return [c, p];
  };
  try {
    let [c, p] = await start(FROM - 4 * DAY);
    await go(p);
    const ids = await addWorks(p, [['短い話', 100], ['雨の日の手紙', 30]]);
    // 縮められない長い文にして、別のファイルに入るようにする
    const big = await p.evaluate(async () => {
      let x = 7;
      const ch = () => { x = (x * 1103515245 + 12345) % 2147483648; return String.fromCharCode(0x4e00 + (x >> 8) % 20000); };
      const q = Tsuzuri.Store.newProject('長い話');
      q.chapters[0].body = Array.from({ length: 200000 }, ch).join('');
      await Tsuzuri.Store.saveProject(q);
      Tsuzuri.UI.lsSet('tsuzuri.current', q.id);
      return { id: q.id, file: JSON.stringify({ app: 'tsuzuri', version: 1, project: await Tsuzuri.Store.loadProject(q.id) }) };
    });
    const backup = path.join(dir, '長い話.tsuzuri.json');
    fs.writeFileSync(backup, big.file);
    await sleep(1200);
    await c.close();
    ok(loseBlobs(dir) >= 1, '（保存ファイルを消した）');

    [c, p] = await start(FROM - 3 * DAY);
    await go(p);
    await until(p, () => !!document.querySelector('.modal'), null, { max: 5000 });
    const said = await p.evaluate(() => (document.querySelector('.modal') || {}).textContent || '');
    ok(await p.locator('#rescue').count() === 0 && await p.locator('.home-feedback').count() === 1, '前に開いていた作品が読めなくても、作品の一覧から始まる');
    ok(/「長い話」を読めません/.test(said) && /バックアップのファイルがあれば、元に戻せます/.test(said) && /ほかの作品は、いままでどおり使えます/.test(said), 'どの作品が読めないか、何ができるかを知らせる');
    await p.evaluate(() => document.querySelector('.modal-footer .btn-primary').click());
    await p.locator('.project-card', { hasText: '長い話' }).click(); await pass(p, 1500);
    ok(/作品を読めませんでした/.test(await p.evaluate(() => (document.querySelector('.modal') || {}).textContent || '')), '一覧から押しても、わけを知らせる（黙って何も起きない、ではない）');
    await p.evaluate(() => document.querySelector('.modal-footer .btn-primary').click());
    await p.locator('.project-card', { hasText: '短い話' }).click();
    ok(await until(p, () => !!document.querySelector('.editor-input')), 'ほかの作品は、開ける');
    await go(p, FROM - 2 * DAY);
    ok(await p.locator('.modal').count() === 0, '次に開いたときは、もう読めない作品を開こうとしない');

    const got = p.waitForEvent('download');
    p.evaluate(() => { Tsuzuri.App.exportAll(); });
    await until(p, () => /パスワード/.test((document.querySelector('.modal') || {}).textContent || ''));
    await p.locator('.modal-footer button', { hasText: 'かけずに' }).click();
    const data = JSON.parse(fs.readFileSync(await (await got).path(), 'utf8'));
    ok(same(data.projects.map((x) => x.title).sort(), ['短い話', '雨の日の手紙'].sort()), '「すべての作品をバックアップ」は、読める作品を全部書き出す（1つ読めなくても止まらない）');
    ok(await until(p, () => /読めなかったので、入っていない作品：「長い話」/.test((document.querySelector('.bk-dialog') || {}).textContent || '')), '入っていない作品を、知らせる');
    await p.evaluate(() => document.querySelectorAll('.modal-overlay').forEach((x) => x.remove()));

    await p.clock.setSystemTime(at(FROM + MIN));
    await p.goto(BASE);
    ok(await until(p, isOver), '水曜の点検も、最後まで進む');
    const s = await p.evaluate(screen);
    ok(s.result.some((x) => /「長い話」を読めません/.test(x)) && !/直す所は、ありませんでした/.test(s.lead), 'お願いとして、知らせる');
    await pass(p, 700);
    const pick = p.waitForEvent('filechooser');
    await p.locator('.mt-screen .mt-do', { hasText: 'バックアップから読み込む' }).click();
    await until(p, noScreen, null, { max: 4000 });
    await (await pick).setFiles(backup);
    ok(await until(p, (id) => Tsuzuri.App.project && Tsuzuri.App.project.id === id, big.id), 'その場で、バックアップから読み込める');
    const back = await p.evaluate(async (id) => { const l = await Tsuzuri.Store.listProjects(); const q = await Tsuzuri.Store.loadProject(id); return [l.map((x) => x.title).sort(), JSON.stringify({ app: 'tsuzuri', version: 1, project: q })]; }, big.id);
    const plain = (t) => { const o = JSON.parse(t); delete o.project.updatedAt; return JSON.stringify(o); };
    ok(same(back[0], ['長い話', '短い話', '雨の日の手紙'].sort()), '「（読み込み）」の付いた2つめは、できない');
    ok(plain(back[1]) === plain(big.file), '中身も、バックアップしたときのとおり');
    await sleep(1200);
    await c.close();

    // もう一度なくす → ロックをかける・一覧から外す
    ok(loseBlobs(dir) >= 1, '（もう一度、保存ファイルを消した）');
    [c, p] = await start(FROM + DAY);
    await go(p);
    await p.evaluate(() => document.querySelectorAll('.modal-overlay').forEach((x) => x.remove()));
    const locked = await p.evaluate(async () => { try { await Tsuzuri.Store.vault.enable('hoshi furu yoru ni kaku monogatari'); return 'ok'; } catch (e) { return e.name + e.message; } });
    const raw = await p.evaluate(async (l) => { const db = await new Promise((r) => { const q = indexedDB.open('tsuzuri'); q.onsuccess = () => r(q.result); }); const out = []; for (const id of l) out.push(await new Promise((r) => { const q = db.transaction('kv').objectStore('kv').get('project:' + id); q.onsuccess = () => r(!!(q.result && q.result.$vault)); q.onerror = () => r('読めない'); })); db.close(); return out; }, ids);
    ok(locked === 'ok' && same(raw, [true, true]), 'ロックをかけると、ほかの作品は全部、暗号化される');
    const off = await p.evaluate(async () => { try { await Tsuzuri.Store.vault.disable('hoshi furu yoru ni kaku monogatari'); return Tsuzuri.Store.vault.on; } catch (e) { return e.name + e.message; } });
    ok(off === false, 'ロックを、やめることもできる');
    await go(p, FROM + DAY + HOUR);
    await p.evaluate(() => document.querySelectorAll('.modal-overlay').forEach((x) => x.remove()));
    await p.locator('.project-card', { hasText: '長い話' }).locator('button').first().click(); await pass(p, 200);
    await p.locator('.popmenu-item', { hasText: '削除' }).click();
    ok(await until(p, () => /データがなくなっていて、読めません。一覧から外しますか/.test((document.querySelector('.modal') || {}).textContent || '')), '消すときは、ごみ箱に入らないことを伝えて、確かめる');
    await p.locator('.modal-footer button', { hasText: '一覧から外す' }).click();
    ok(await until(p, () => document.querySelectorAll('.project-card').length === 2), '一覧から外れる');
    ok((await savedBody(p, ids[0])).endsWith('短い話') && (await savedBody(p, ids[1])).endsWith('雨の日の手紙'), 'ほかの作品は、そのまま');
    await c.close();
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
};

T.lock = async () => {
  console.log('ロックをかけているとき');
  const PW = 'hoshi furu yoru ni kaku monogatari';
  const { ctx, page } = await device(PHONE);
  await go(page);
  const [id] = await addWorks(page);
  await page.evaluate((pw) => Tsuzuri.Store.vault.enable(pw), PW);
  await page.clock.setSystemTime(at(FROM + MIN));
  await page.goto(BASE);
  ok(await until(page, () => !!document.querySelector('.lock-screen input[autocomplete="current-password"]')), 'まず、パスワードを聞く');
  await pass(page, 4 * MIN, { step: 1000, real: 6 });
  ok(await page.evaluate(noScreen) && !(await bar(page)), 'ロック中は、メンテナンスの画面を出さない');
  ok(!(await page.evaluate(() => document.body.textContent)).includes('星の王国'), 'ロック中は、作品の題も見えない');
  await page.locator('.lock-screen input[autocomplete="current-password"]').fill(PW);
  await page.locator('.lock-screen button[type=submit]').click();
  ok(await until(page, screen), 'ロックを外すと、メンテナンスの画面から始まる');
  ok(await until(page, isOver), '終わる');
  await pass(page, 700); await page.locator('.mt-go').click();
  await until(page, noScreen); await pass(page, 600);
  ok(await page.evaluate(usable) && await page.evaluate(() => ![...document.body.children].some((x) => x.classList.contains('lock-under'))), '閉じると、いつもどおり使える（触れない所が残らない）');
  await page.locator('.project-card', { hasText: '星の王国' }).click();
  ok(await until(page, () => !!document.querySelector('.editor-input')), '作品を開ける');
  const kept = await page.evaluate(async () => { const db = await new Promise((r) => { const q = indexedDB.open('tsuzuri'); q.onsuccess = () => r(q.result); }); const v = await new Promise((r) => { const q = db.transaction('kv').objectStore('kv').get('checkup'); q.onsuccess = () => r(q.result); }); db.close(); return [!!(v && v.$vault), Object.keys(localStorage).filter((k) => /checkup/.test(k)).map((k) => localStorage.getItem(k)).join()]; });
  ok(kept[0] && !/星|海|雨/.test(kept[1]), '結果も、暗号化して残す（作品の題を、読める形で残さない）');
  // 途中でロックした
  await page.evaluate(() => { localStorage.setItem('tsuzuri.checkupKey', '"2000-01-05"'); });
  await type(page, '　書きかけ。');
  await pass(page, 1500);
  await page.evaluate(() => Tsuzuri.Lock.lockNow('manual'));
  ok(await until(page, () => !!document.querySelector('.lock-screen input[autocomplete="current-password"]')), '（途中でロックした）');
  await pass(page, 4 * MIN, { step: 1000, real: 6 });
  ok(await page.evaluate(noScreen) && !(await bar(page)), 'ロックしたあとは、始まらない');
  await page.locator('.lock-screen input[autocomplete="current-password"]').fill(PW);
  await page.locator('.lock-screen button[type=submit]').click();
  await until(page, isOver);
  ok((await savedBody(page, id)).endsWith('　書きかけ。'), '書きかけは、保存されている');
  await ctx.close();
};

T.tabs = async () => {
  console.log('2つのタブで開いているとき：点検するのは、どちらか1つだけ');
  const { ctx, page: a } = await device(PC);
  await go(a);
  await addWorks(a);
  await go(a, FROM - 2 * MIN);
  const b = watch(await ctx.newPage());
  await b.clock.install({ time: at(FROM - 2 * MIN) });
  await go(b);
  ok(/水曜のメンテナンス/.test(await strip(a)) && /水曜のメンテナンス/.test(await strip(b)), '（どちらにも、始まる前の知らせが出ている）');
  await a.evaluate(() => { window.__runs = 0; const f = Tsuzuri.Checkup.run; Tsuzuri.Checkup.run = (o) => { window.__runs++; return f(o); }; });
  await b.evaluate(() => { window.__runs = 0; const f = Tsuzuri.Checkup.run; Tsuzuri.Checkup.run = (o) => { window.__runs++; return f(o); }; });
  await a.clock.setSystemTime(at(FROM + MIN)); await b.clock.setSystemTime(at(FROM + MIN));
  for (let i = 0; i < 80; i++) { await Promise.all([a.clock.runFor(500), b.clock.runFor(500)]); await sleep(25); }
  const runs = [await a.evaluate(() => window.__runs), await b.evaluate(() => window.__runs)];
  ok(runs[0] + runs[1] === 1, `点検は、合わせて1回（${runs.join('・')}）`);
  ok(await a.evaluate(noScreen) && await b.evaluate(noScreen) && await a.evaluate(usable) && await b.evaluate(usable), 'どちらのタブも、使える');
  ok(/水曜の点検/.test(await strip(a)) && /水曜の点検/.test(await strip(b)), 'どちらの一覧にも、結果が出る');
  await a.locator('.mt-strip-x').click();
  ok(await until(b, () => !document.querySelector('.mt-strip'), null, { max: 3000 }), '片方で閉じると、もう片方でも消える');
  await ctx.close();
};

T.file = async () => {
  console.log('1ファイル版（dist/tsuzuri.html を、そのまま開く）');
  const { ctx, page } = await device(PC);
  const url = 'file://' + path.join(REPO, 'dist', 'tsuzuri.html');
  await go(page, null, url);
  await addWorks(page);
  await page.clock.setSystemTime(at(FROM + MIN));
  await page.goto(url);
  const s = await until(page, screen);
  ok(s && same(s.steps.map((x) => x[0]), ['works']), '作品だけを点検する（更新と夢筆のファイルは、サイトから開いたときだけ）');
  ok(await until(page, isOver) && (await page.evaluate(screen)).steps[0][2] === '3作', '終わる');
  await pass(page, 700); await page.locator('.mt-go').click(); await until(page, noScreen); await pass(page, 500);
  ok(await page.evaluate(usable) && !(await strip(page)), 'いつもどおり使える（「夢筆を使う」で読み終えた結果は、一覧には出さない）');
  await page.locator('.project-card', { hasText: '海の底' }).click();
  ok(await until(page, () => !!document.querySelector('.editor-input')), '作品を開ける');
  await ctx.close();
};

T.look = async () => {
  console.log('画面の大きさ・色');
  const many = [{ c: 'unread', id: 'a', t: 'とても長い題の付いた作品：星の降る丘でもう一度きみに会うための七つの約束' }, { c: 'unread-now', id: 'b', t: '海の底' }, { c: 'gone', id: 'c', t: '雨' }, { c: 'nowrite', full: true }, { c: 'space', n: 91 }, { c: 'backup', n: 3 }, { c: 'folder', t: '小説' }, { c: 'files', n: 4 }];
  const fixed = [{ c: 'row-lost', t: '星の王国' }, { c: 'twins', t: '海の底', n: [['話', 1], ['設定資料', 2]] }, { c: 'row-junk', n: 2 }, { c: 'files', n: 3 }];
  for (const [w, h, theme, touchy] of [[360, 640, 'light', 1], [320, 568, 'dark', 1], [640, 300, 'sepia', 1], [740, 336, 'light', 1], [915, 412, 'dark', 1], [1280, 800, 'light', 0], [768, 1024, 'sepia', 1]]) {
    const { ctx, page } = await device({ viewport: { width: w, height: h }, hasTouch: !!touchy, isMobile: !!touchy }, null, { 'tsuzuri.settings': JSON.stringify({ theme }) });
    await go(page);
    await addWorks(page);
    await page.clock.setSystemTime(at(FROM + MIN));
    await page.goto(BASE);
    await until(page, () => !!document.querySelector('.mt-screen') && !document.getElementById('boot'), null, { step: 40, real: 4 });
    await pass(page, 300, { step: 100 });
    const fit = () => page.evaluate(() => {
      const vis = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.left >= -0.5 && r.right <= innerWidth + 0.5 && r.top >= -0.5 && r.bottom <= innerHeight + 0.5; };
      const e = document.querySelector('.mt-screen');
      const lum = (c) => { const [r, g, b] = c.match(/[\d.]+/g).map(Number).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
      const bgOf = (x) => { for (let y = x; y; y = y.parentElement) { const c = getComputedStyle(y).backgroundColor; if (!/, 0\)$|transparent/.test(c)) return c; } return 'rgb(255,255,255)'; };
      const low = [...e.querySelectorAll('h2 span, .mt-time span, .mt-lead, .mt-name, .mt-note, .mt-list li, h3, button')].filter((x) => x.textContent.trim() && x.getBoundingClientRect().width).map((x) => { const a = lum(getComputedStyle(x).color), b = lum(bgOf(x)); return [Math.round((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05) * 10) / 10, x.className || x.tagName]; }).filter((x) => x[0] < 4.5);
      return { main: [...e.querySelectorAll('.mt-title, .mt-actions button')].every(vis), wide: e.scrollWidth <= innerWidth + 1 && [...e.querySelectorAll('*')].every((x) => { const r = x.getBoundingClientRect(); return !r.width || (r.left >= -0.5 && r.right <= innerWidth + 0.5); }), btn: Math.min(...[...e.querySelectorAll('button')].map((x) => x.getBoundingClientRect().height)), low };
    });
    const a = await fit();
    ok(a.main && a.wide && a.btn >= (touchy ? 44 : 30) && !a.low.length, `${w}×${h}・${theme}：題と「先に使う」が、送らずに見える（ボタン ${Math.round(a.btn)}px${a.low.length ? '・薄い字 ' + JSON.stringify(a.low) : ''}）`);
    await until(page, isOver);
    // 直したもの・お願いが、いちばん多いとき
    await page.evaluate(([f, t]) => { const w0 = Tsuzuri.Checkup.words({ fixed: f, todo: t }); window.__all = w0.fixed.length + w0.todo.length; }, [fixed, many]);
    await page.evaluate(() => { const b = document.querySelector('.mt-go'); document.querySelector('.mt-actions').inert = false; b.click(); });
    await until(page, noScreen);
    await page.evaluate(([f, t]) => { localStorage.setItem('tsuzuri.checkupKey', '"2000-01-05"'); const run = Tsuzuri.Checkup.run; Tsuzuri.Checkup.run = async (o) => Object.assign(await run(o), { fixed: f, todo: t }); }, [fixed, many]);
    await pass(page, 1000);
    page.evaluate(() => { Tsuzuri.Maintenance.begin(false); });
    await until(page, isOver);
    await pass(page, 700);
    const b = await fit();
    ok(b.wide && b.btn >= (touchy ? 44 : 28) && !b.low.length, `${w}×${h}：お願いがたくさんあっても、横にはみ出さない${b.low.length ? '（薄い字 ' + JSON.stringify(b.low) + '）' : ''}`);
    await page.locator('.mt-go').scrollIntoViewIfNeeded();
    await page.locator('.mt-go').click({ timeout: 3000 });
    ok(await until(page, noScreen, null, { max: 2000 }), `${w}×${h}：送れば「夢筆を使う」まで届く`);
    // 書いている途中に出る、下の知らせ（始まる前・その時間）
    await page.evaluate(async () => { const l = await Tsuzuri.Store.listProjects(); await Tsuzuri.App.openProject(l[0].id, 'write'); });
    await until(page, () => !!document.querySelector('.editor-input'));
    const bars = [];
    for (const [name, min] of [['まもなく', -5], ['その時間', 2]]) {
      await page.clock.setSystemTime(at(FROM + min * MIN));
      await page.evaluate(() => { localStorage.setItem('tsuzuri.checkupKey', '"2000-01-05"'); localStorage.removeItem('tsuzuri.checkupSkip'); window.dispatchEvent(new Event('input')); Tsuzuri.Maintenance.tick(); });
      await pass(page, 400, { step: 100 });
      bars.push(await page.evaluate((n) => {
        const e = document.querySelector('.mt-bar'); if (!e) return n + '：出ていない';
        const b = e.getBoundingClientRect(); const s = document.querySelector('#sidebar').getBoundingClientRect();
        const inside = [e, ...e.querySelectorAll('button, .update-bar-text')].every((x) => { const r = x.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight; });
        const apart = b.right <= s.left + 0.5 || b.left >= s.right - 0.5 || b.bottom <= s.top + 0.5 || b.top >= s.bottom - 0.5;
        return inside && apart ? '' : `${n}：${[b.left, b.right, b.top, b.bottom].map(Math.round).join()}`;
      }, name));
    }
    ok(bars.every((x) => !x), `${w}×${h}：書いているときの下の知らせが、画面の中にぜんぶ見える ${bars.filter(Boolean).join('／')}`);
    await ctx.close();
  }
};

// ───── 新しい版・夢筆のファイル（tests/e2e-update.js と同じく、写しを配る自前のサーバーで） ─────
T.update = async () => {
  const PORT = +(process.env.PORT || 8793);
  const URL0 = `http://127.0.0.1:${PORT}/`;
  const SITE = fs.mkdtempSync(path.join(os.tmpdir(), 'yumefude-mnt-'));
  ['index.html', 'manifest.webmanifest', 'privacy.html', 'css', 'js', 'icons', 'data', 'tools'].forEach((p) => fs.cpSync(path.join(REPO, p), path.join(SITE, p), { recursive: true }));
  const version = () => /id: '([0-9a-f]+)'/.exec(fs.readFileSync(path.join(SITE, 'js', 'version.js'), 'utf8'))[1];
  const build = () => { execFileSync('node', [path.join(SITE, 'tools', 'build.mjs')], { stdio: 'pipe' }); return version(); };
  let bumps = 0;
  const bump = (rel) => fs.appendFileSync(path.join(SITE, rel), `\n/* 確かめ用の書き換え ${++bumps} */\n`);
  const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.json': 'application/json', '.webmanifest': 'application/manifest+json' };
  let slow = 0;
  const server = http.createServer(async (req, res) => {
    const u = new URL(req.url, URL0);
    if (slow && /[?&]v=/.test(u.search)) await sleep(slow);
    const f = path.join(SITE, decodeURIComponent(u.pathname).replace(/\/$/, '/index.html'));
    if (!f.startsWith(SITE) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream', 'cache-control': 'max-age=600' });
    res.end(fs.readFileSync(f));
  });
  await new Promise((r) => server.listen(PORT, '127.0.0.1', r));
  const onVersion = (page, v, max) => until(page, (want) => document.readyState === 'complete' && window.Tsuzuri && Tsuzuri.VERSION && Tsuzuri.VERSION.id === want, v, { max: max || 60000, real: 30 });
  try {
    let v = build();
    console.log('開いているときに、新しい版が出た：メンテナンスの時間に入れて、続きから点検する');
    const { ctx, page } = await device(Object.assign({}, PHONE, { serviceWorkers: 'allow' }), FROM - 4 * DAY);
    await go(page, null, URL0 + 'index.html');
    await addWorks(page);
    await until(page, () => !!navigator.serviceWorker.controller, null, { real: 40 });
    await go(page, FROM - MIN, URL0 + 'index.html');
    await until(page, () => Tsuzuri.Update.state === 'latest', null, { max: 10000, real: 40 });
    bump('css/app.css'); bump('js/map.js'.replace('map.js', 'news.js'));
    const v2 = build();
    let seen = [];
    await page.clock.setSystemTime(at(FROM + MIN));
    // 手を触れずに待つ → 始まる → 新しい版を入れて開き直す
    ok(await until(page, screen, null, { max: 5 * MIN, step: 1000, real: 20 }), '手を触れていなければ、ひとりで始まる');
    for (let i = 0; i < 400 && !(await page.evaluate((x) => window.Tsuzuri && Tsuzuri.VERSION && Tsuzuri.VERSION.id === x, v2).catch(() => false)); i++) {
      const s = await page.evaluate(screen).catch(() => null);
      if (s) { const u = s.steps.find((x) => x[0] === 'update'); if (u && u[2]) seen.push(u[2]); }
      await page.clock.runFor(100).catch(() => {}); await sleep(30);
    }
    ok(await onVersion(page, v2), `新しい版に入れ替わる（途中の知らせ：${[...new Set(seen)].slice(0, 3).join('、') || 'なし'}）`);
    const s = await until(page, screen, null, { real: 30 });
    ok(!!s, '開き直したあとも、メンテナンスの画面から続ける');
    ok(await until(page, isOver, null, { real: 30 }), '終わる');
    const e = await page.evaluate(screen);
    ok(/月\d+日の版を入れました/.test(e.steps[0][2]) && e.steps[1][2] === '3作', `入れた版と、作品の数が書いてある（${e.steps.map((x) => x[2]).join('・')}）`);
    ok(!/新しい版/.test(await toast(page)), '同じことを、二重に知らせない');
    ok(!!(await report(page)).version, '結果にも、入れた版が残る');
    await pass(page, 700); await page.locator('.mt-go').click(); await until(page, noScreen);
    v = v2;

    console.log('夢筆のファイルが、端末の中でこわれた・なくなった');
    const broke = await page.evaluate(async (id) => {
      const c = await caches.open('tsuzuri-app-' + id);
      const keys = await c.keys();
      const of = (t) => keys.find((k) => k.url.endsWith(t));
      await c.put(of('css/app.css'), new Response('/* こわれた */', { headers: { 'content-type': 'text/css' } }));
      await c.delete(of('js/views/map.js'));
      return keys.length;
    }, v);
    await page.evaluate(() => Tsuzuri.App.openSettings('data')); await pass(page, 400);
    await page.locator('.mt-now').click();
    ok(await until(page, () => /こわれていた夢筆のファイル 2個を、取り直しました/.test([...document.querySelectorAll('.modal')].map((x) => x.textContent).join()), null, { real: 40 }), 'こわれた2個だけを見つけて、取り直す');
    const good = await page.evaluate(async (id) => {
      const c = await caches.open('tsuzuri-app-' + id);
      const get = async (t) => { const k = (await c.keys()).find((x) => x.url.endsWith(t)); return k ? (await (await c.match(k)).text()) : ''; };
      return [await get('css/app.css'), await get('js/views/map.js'), (await c.keys()).length];
    }, v);
    ok(good[0] === fs.readFileSync(path.join(SITE, 'css', 'app.css'), 'utf8') && good[1] === fs.readFileSync(path.join(SITE, 'js', 'views', 'map.js'), 'utf8') && good[2] === broke, '中身も数も、元どおり');
    await page.evaluate(() => document.querySelectorAll('.modal-overlay').forEach((x) => x.remove()));

    console.log('つながっていないとき');
    await page.evaluate(async (id) => { const c = await caches.open('tsuzuri-app-' + id); const k = (await c.keys()).find((x) => x.url.endsWith('js/views/map.js')); await c.delete(k); localStorage.setItem('tsuzuri.checkupKey', '"2000-01-05"'); }, v);
    await ctx.setOffline(true);
    await new Promise((r) => server.close(r)); server.closeAllConnections && server.closeAllConnections();
    await go(page, FROM + 10 * MIN, URL0 + 'index.html').catch(() => null);
    ok(await until(page, isOver, null, { real: 40, max: 90000 }), 'つながっていなくても、終わりまで進む');
    const o = await page.evaluate(screen);
    ok(o.result.some((x) => /取り直せませんでした。ネットにつながっているときに/.test(x)) && o.steps.find((x) => x[0] === 'works')[2] === '3作', '取り直せなかったことを、お願いとして知らせる。作品の点検は済む');
    await pass(page, 700); await page.locator('.mt-go').click(); await until(page, noScreen);
    ok(await page.evaluate(usable), 'いつもどおり使える');
    await ctx.setOffline(false);
    await ctx.close();
  } finally { try { server.close(); } catch (e) { /* 止めてある */ } fs.rmSync(SITE, { recursive: true, force: true }); }
};

T.updatelock = async () => {
  console.log('ロックを外して使っているときは、新しい版が出ていても、開き直さない（パスワードを、もう一度聞かない）');
  const { ctx, page } = await device(PHONE);
  await go(page);
  await addWorks(page);
  await page.evaluate(() => Tsuzuri.Store.vault.enable('hoshi furu yoru ni kaku monogatari'));
  // 新しい版の用意ができている形を作る（取り込みの流れそのものは update の組で確かめる）
  await page.evaluate(() => {
    let took = 0;
    window.__took = () => took;
    Object.defineProperty(navigator.serviceWorker || {}, 'controller', { configurable: true, get: () => ({ postMessage: (m, ports) => { if (m && m.type === 'VERIFY') ports[0].postMessage({ total: 78, fixed: 0, failed: 0 }); } }) });
    const U = Tsuzuri.Update;
    Object.defineProperty(U, 'supported', { configurable: true, value: true });
    U.state = 'ready';
    U.takeNow = async () => { took++; return false; };
    localStorage.setItem('tsuzuri.checkupKey', '"2000-01-05"');
  });
  await page.clock.setSystemTime(at(FROM + MIN));
  page.evaluate(() => { Tsuzuri.Maintenance.begin(false); });
  ok(await until(page, isOver), '終わる');
  const s = await page.evaluate(screen);
  const u = s.steps.find((x) => x[0] === 'update');
  ok(u && u[2] === '次に開いたときに入ります' && await page.evaluate(() => window.__took()) === 0, `開き直さずに、次に入ると知らせる（${u && u[2]}）`);
  await ctx.close();
};

(async () => {
  browser = await chromium.launch({ args: ARGS });
  const list = Object.keys(T).filter((k) => !ONLY.length || ONLY.includes(k));
  for (const k of list) {
    errs.length = 0;
    try { await T[k](); } catch (e) { ok(false, `${k}：途中で止まった（${e.stack || e}）`); }
    ok(errs.length === 0, `${k}：エラーが出ていない${errs.length ? '（' + errs.slice(0, 4).join(' ／ ').slice(0, 600) + '）' : ''}`);
  }
  await browser.close();
  console.log(process.exitCode ? '失敗した項目があります' : 'すべて通りました');
})().catch((e) => { console.error(e); process.exit(1); });
