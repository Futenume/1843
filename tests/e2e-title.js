// 題名を調べる（同じ・似た題名が、もうあるか）
//   python3 -m http.server 8765 &   （リポジトリ直下で） のあとに  node tests/e2e-title.js
//   E2E_ONLY=open,hit で、その組だけを動かす（open, hit, links, home, phone）
// ・調べるのは端末の中だけ（採点の基準の人気作と、自分の作品）。外への通信はしない
// ・外の検索は、押したときだけ開く。押す前に「題名だけが送られる」と画面に書いてある
// ・見つからないときは「見つかりませんでした」。「どこにもない」とは書かない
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
async function work(page, title) {
  await page.evaluate(async (t) => {
    const p = Tsuzuri.Store.newProject(t);
    p.chapters[0].title = '第一話'; p.chapters[0].body = '　夜の図書館に、灯がひとつ。';
    Tsuzuri.Store.normalize(p); await Tsuzuri.Store.saveProject(p); await Tsuzuri.App.openProject(p.id, 'write');
  }, title);
  await page.waitForSelector('.editor-input'); await page.waitForTimeout(200);
}

/** 画面の上の題名 →「題名を調べる」 */
async function openDialog(page) {
  await page.click('.project-title-btn');
  await page.getByRole('menuitem', { name: /題名を調べる/ }).click().catch(async () => {
    await page.getByText('題名を調べる（同じ題名がないか）').click();
  });
  await page.waitForSelector('.tt-body');
}

// ───────────────────────── 開く ─────────────────────────
async function openTest(browser) {
  console.log('開く（端末の中だけで調べる）');
  const { ctx, page, errs, out } = await open(browser, PC);
  await work(page, 'あおいろの筆箱と、ねむらない街');
  await openDialog(page);
  const val = await page.inputValue('.tt-input');
  ok(val === 'あおいろの筆箱と、ねむらない街', '作品の題名が、最初から入っている');
  const sum = await page.textContent('.tt-sum');
  ok(/見つかりませんでした/.test(sum), '見つからないときは「見つかりませんでした」と出る：' + sum.trim().slice(0, 40));
  const all = await page.textContent('.tt-body');
  ok(!/どこにもない/.test(all) || /という意味ではありません/.test(all), '「どこにもない」とは言い切らない');
  ok(/559|作と、あなたの作品/.test(all), '何を調べたかを書いてある');
  ok(!out.length, '外への通信なし ' + out.join(' '));
  ok(!errs.length, 'エラーなし ' + errs.join(' / '));
  await ctx.close();
}

// ───────────────────────── 見つかるとき ─────────────────────────
async function hit(browser) {
  console.log('同じ題名・近い題名が見つかるとき');
  const { ctx, page, errs } = await open(browser, PC);
  await work(page, 'ためしの題名');
  await openDialog(page);
  // 採点の基準の人気作から、1つ借りて試す
  const known = await page.evaluate(() => Tsuzuri.ScoringWorks.WORKS[0].title);
  await page.fill('.tt-input', known);
  await page.waitForFunction(() => /ありました/.test((document.querySelector('.tt-sum') || {}).textContent || ''));
  ok(await page.locator('.tt-same').count() >= 1, `「${known}」と同じ題名の本が出る`);
  ok(/あります|ありました/.test(await page.textContent('.tt-sum')), 'まとめの文で、件数を知らせる');
  ok(await page.locator('.tt-advice').count() === 1, '「どうするか」の案内が出る');
  // 記号・かなのちがいは、同じものとして数える
  await page.fill('.tt-input', known + '。');
  await page.waitForTimeout(400);
  ok(await page.locator('.tt-same').count() >= 1, '句点をつけても、同じ題名として見つかる');
  // からのときは、注意だけ
  await page.fill('.tt-input', '');
  await page.waitForTimeout(400);
  ok(/題名を入れて/.test(await page.textContent('.tt-out')), 'からのときは、入れてくださいと出る');
  ok(!errs.length, 'エラーなし ' + errs.join(' / '));
  await ctx.close();
}

// ───────────────────────── 外の検索 ─────────────────────────
async function links(browser) {
  console.log('外の検索（押したときだけ開く）');
  const { ctx, page, errs, out } = await open(browser, PC);
  await work(page, '星をかぞえる夜');
  await openDialog(page);
  const warn = await page.textContent('.tt-warn');
  ok(/題名だけ/.test(warn) && /本文/.test(warn), '押す前に、何が送られるかを書いてある：' + warn.trim().slice(0, 40));
  const hrefs = await page.$$eval('.tt-link', (as) => as.map((a) => ({ href: a.getAttribute('href'), t: a.getAttribute('target'), r: a.getAttribute('rel') })));
  ok(hrefs.length >= 5, '検索のボタンが5つ以上ある（' + hrefs.length + '）');
  ok(hrefs.every((x) => /^https:\/\//.test(x.href)), 'すべて https');
  ok(hrefs.every((x) => x.t === '_blank' && /noopener/.test(x.r || '')), '新しいタブで、安全に開く');
  ok(hrefs.every((x) => x.href.includes(encodeURIComponent('星をかぞえる夜'))), 'アドレスに題名が入る');
  ok(!hrefs.some((x) => x.href.includes(encodeURIComponent('夜の図書館'))), '本文はアドレスに入らない');
  // 題名を変えると、アドレスも変わる
  await page.fill('.tt-input', '雪の降る町で');
  await page.waitForTimeout(400);
  const after = await page.$$eval('.tt-link', (as) => as.map((a) => a.getAttribute('href')));
  ok(after.every((h) => h.includes(encodeURIComponent('雪の降る町で'))), '題名を変えると、検索のアドレスも変わる');
  ok(!out.length, '開く前は、外への通信なし ' + out.join(' '));
  ok(!errs.length, 'エラーなし ' + errs.join(' / '));
  await ctx.close();
}

// ───────────────────────── 作品一覧から ─────────────────────────
async function home(browser) {
  console.log('作品一覧の「その他の操作」から');
  const { ctx, page, errs } = await open(browser, PC);
  await work(page, '同じ名前の作品');
  await page.evaluate(async () => {
    const p = Tsuzuri.Store.newProject('同じ名前の作品');
    Tsuzuri.Store.normalize(p); await Tsuzuri.Store.saveProject(p);
    Tsuzuri.App.navigate('home', {});
  });
  await page.waitForSelector('.project-card, .project-row, #view .empty', { timeout: 10000 }).catch(() => {});
  await page.locator('[title="その他の操作"]').first().click();
  await page.getByText('題名を調べる', { exact: true }).click();
  await page.waitForSelector('.tt-body');
  ok(await page.locator('.tt-mine').count() >= 1, '自分の作品の中の、同じ題名を知らせる');
  ok(!errs.length, 'エラーなし ' + errs.join(' / '));
  await ctx.close();
}

// ───────────────────────── スマートフォン ─────────────────────────
async function phone(browser) {
  console.log('スマートフォン（360px）');
  const { ctx, page, errs } = await open(browser, PHONE);
  await work(page, '銀河の図書係');
  await openDialog(page);
  const box = await page.evaluate(() => {
    const w = document.documentElement.clientWidth;
    const bad = [];
    document.querySelectorAll('.tt-body *').forEach((el) => {
      const r = el.getBoundingClientRect();
      if (r.width && (r.left < -1 || r.right > w + 1)) bad.push((el.className || el.tagName) + ':' + Math.round(r.right));
    });
    const input = document.querySelector('.tt-input').getBoundingClientRect();
    return { bad: bad.slice(0, 5), w, inputW: Math.round(input.width), inputH: Math.round(input.height) };
  });
  ok(!box.bad.length, '画面からはみ出さない ' + box.bad.join(' '));
  ok(box.inputW > 150 && box.inputH >= 36, '題名の欄が、指で押せる大きさ（' + box.inputW + '×' + box.inputH + '）');
  const tap = await page.evaluate(() => {
    const bad = [];
    document.querySelectorAll('.tt-link, .modal-body button').forEach((el) => { const r = el.getBoundingClientRect(); if (r.height && r.height < 28) bad.push(el.textContent.trim().slice(0, 8) + ':' + Math.round(r.height)); });
    return bad.slice(0, 5);
  });
  ok(!tap.length, 'ボタンの高さが足りている ' + tap.join(' '));
  ok(!errs.length, 'エラーなし ' + errs.join(' / '));
  await ctx.close();
}

const ALL = { open: openTest, hit, links, home, phone };
(async () => {
  const browser = await chromium.launch();
  try { for (const k of Object.keys(ALL)) if (!ONLY.length || ONLY.includes(k)) await ALL[k](browser); } catch (e) { ng++; console.log('  ✗ 途中で止まりました：' + e.message); }
  await browser.close();
  console.log(ng ? 'うまくいかない所があります' : 'すべて成功'); process.exit(ng ? 1 : 0);
})();
