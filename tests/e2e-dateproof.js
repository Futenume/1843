// 書いた日の証拠（「この日に、この文章があった」ことを残す）
//   python3 -m http.server 8765 &   （リポジトリ直下で） のあとに  node tests/e2e-dateproof.js
//   E2E_ONLY=off,keep で、その組だけを動かす（off, keep, auto, net, name, book, back, lock, look, file）
// ・はじめはオフ。「この作品で始める」を押すまで、何も残さず、何も送らない
// ・送るのは、32バイトの記号だけ（本文・題名・ペンネームも、同じ文章かどうかも、相手には分からない）
// ・確定・書き出し（本文と証明と説明が1つの zip）・見る・文でさがす・消す
// ・書いている間、自動で残す。書く画面のじゃまをしない。やめられる。ほかの作品には働かない
// ・つながらない・記録所が止まっている・記録所がうそを言う
// ・証拠に入る名前（ペンネーム）。変えても、前の証拠はそのまま使える
// ・まとめて見せる（「何日に何文字」の一覧と、1つの zip）
// ・バックアップ・ごみ箱・アプリのロック。作品のデータには、何も足さない
// 記録所と台帳は、まね（tests/dateproof/recorder.js）を使う。ほんものには、何も送らない
const { chromium } = require('playwright');
const { join } = require('node:path');
const fs = require('node:fs');
const { inflateRawSync } = require('node:zlib');
const { make, sha } = require('./dateproof/recorder.js');
const BASE = process.env.BASE_URL || 'http://127.0.0.1:8765/index.html';
const DIST = 'file://' + join(__dirname, '..', 'dist', 'tsuzuri.html');
const ONLY = (process.env.E2E_ONLY || '').split(',').filter(Boolean);
const PHONE = { viewport: { width: 412, height: 860 }, isMobile: true, hasTouch: true };
const PC = { viewport: { width: 1280, height: 820 } };
const LIMIT = 'この日に、この文章があったことを示すものです。だれが書いたかの証明や、裁判での保証ではありません。';
const MINE = '夢筆のサンプル作品では、使わないでください。自分で書いた作品で使ってください。';
const HOUR = 3600000;
let ng = 0;
const ok = (c, m) => { if (!c) ng++; console.log((c ? '  ✓ ' : '  ✗ ') + m); };

async function open(browser, dev, { theme, url = BASE, R = make() } = {}) {
  const ctx = await browser.newContext(Object.assign({ serviceWorkers: 'block', locale: 'ja-JP', timezoneId: 'Asia/Tokyo', acceptDownloads: true }, dev));
  await ctx.addInitScript((t) => {
    if (!/^(http|file)/.test(location.protocol)) return;
    // 時計を進められるようにする（window.__ahead ミリ秒）。開き直しても続くように、sessionStorage にも置く
    const real = Date.now.bind(Date);
    try { window.__ahead = Number(sessionStorage.getItem('__ahead')) || 0; } catch (e) { window.__ahead = 0; }
    Date.now = () => real() + window.__ahead;
    window.__later = (ms) => { window.__ahead += ms; try { sessionStorage.setItem('__ahead', String(window.__ahead)); } catch (e) { /* なし */ } };
    document.addEventListener('securitypolicyviolation', (e) => console.warn('[csp] ' + e.violatedDirective + ' ' + (e.blockedURI || '')));
    try {
      ['tourAutoStarted', 'tourOffered', 'renameNoticed', 'tipsOff'].forEach((k) => localStorage.setItem('tsuzuri.' + k, 'true'));
      localStorage.setItem('tsuzuri.tutorialVer', '4'); localStorage.setItem('tsuzuri.newsSeen', '"2999-01-01"');
      if (t && !localStorage.getItem('tsuzuri.settings')) localStorage.setItem('tsuzuri.settings', JSON.stringify({ theme: t }));
    } catch (e) { /* なし */ }
  }, theme);
  const errs = [], csp = [], out = [];
  const seen = []; // 送ったものの、見出し（ヘッダー）と中身
  await ctx.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
  for (const host of [...R.POOLS, ...R.HOMES, ...R.BOOKS]) {
    await ctx.route((u) => u.href.startsWith(host + '/'), async (route) => {
      const q = route.request();
      if (R.slow) await new Promise((r) => setTimeout(r, R.slow));
      const a = R.answer(q.url(), q.method(), q.postDataBuffer());
      seen.push({ url: q.url(), method: q.method(), headers: await q.allHeaders().catch(() => ({})), body: q.postDataBuffer() });
      if (!a) return route.abort().catch(() => {});
      return route.fulfill({ status: a.status, body: a.body, headers: { 'Access-Control-Allow-Origin': '*', 'Content-Type': 'application/octet-stream' } }).catch(() => {});
    });
  }
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errs.push(e.message));
  page.on('console', (m) => { if (m.text().startsWith('[csp] ')) csp.push(m.text()); });
  const mine = new Set([...R.POOLS, ...R.HOMES, ...R.BOOKS].map((x) => new URL(x).hostname));
  page.on('request', (r) => { if (/^https?:/.test(r.url())) { const n = new URL(r.url()).hostname; if (!/^(127\.0\.0\.1|localhost)$/.test(n) && !/^fonts\./.test(n) && !mine.has(n)) out.push(r.url()); } });
  await page.goto(url);
  await ready(page);
  return { ctx, page, errs, csp, out, R, seen };
}
const ready = (page) => page.waitForFunction(() => window.Tsuzuri && Tsuzuri.App && Tsuzuri.App.openProject && document.querySelector('.home-feedback, .editor-input') && !document.getElementById('boot'), null, { timeout: 30000 });
/** 作品を1つ作って開く */
async function work(page, o) {
  await page.evaluate(async (x) => {
    const p = Tsuzuri.Store.newProject(x.title);
    p.author = x.author || ''; p.chapters = x.chapters.map(([title, body], i) => Object.assign({}, p.chapters[0], { id: 'c' + i, title, body, snapshots: [] }));
    Tsuzuri.Store.normalize(p); await Tsuzuri.Store.saveProject(p); await Tsuzuri.App.openProject(p.id, 'write');
  }, o);
  await page.waitForSelector('.editor-input'); await page.waitForTimeout(300);
  return page.evaluate(() => Tsuzuri.App.project.id);
}
const STORY = { title: '星の図書館', author: '夜野ことり', chapters: [['第一話　夜の扉', '　|図書館《としょかん》の灯が、ひとつずつ消えていく。\n「まだ、いたんですか」'], ['第二話　返らない本', '　三年前に貸した本が、窓辺に戻っていた。']] };
/** 証拠にする本文のファイル。アプリの部品を使わずに、ここで別に組み立てる */
const fileOf = (o) => Buffer.from('\ufeff' + (([o.title].concat(o.author ? ['作者：' + o.author] : [])).join('\n') + '\n' + o.chapters.map(([t, b]) => `\n\n${t}\n\n${b}\n`).join('')).replace(/\n/g, '\r\n'), 'utf8');
/** 本文の終わりに書き足す（キーボードと同じ道を通る） */
const type = (page, s) => page.evaluate((t) => { const el = document.querySelector('.editor-input'); el.focus(); el.setRangeText(t, el.value.length, el.value.length, 'end'); el.dispatchEvent(new Event('input', { bubbles: true })); }, s);
const saved = (page) => page.waitForFunction(() => Tsuzuri.App.saveState === 'saved', null, { timeout: 15000 });
const toast = (page) => page.evaluate(() => { const t = document.getElementById('toast'); return t && t.classList.contains('show') ? t.textContent : ''; });
const top = (page) => page.locator('.modal').last();
const press = (page, loc) => (page.viewportSize().width < 1000 ? loc.tap() : loc.click());
const button = (page, name) => page.locator('.dp .btn', { hasText: name }).first();
const shut = async (page) => { await page.evaluate(() => { const b = [...document.querySelectorAll('.modal-header button[title="閉じる"]')].pop(); if (b) b.click(); }); await page.waitForTimeout(250); };
const doc = (page, id) => page.evaluate((x) => Tsuzuri.DateProof.load(x || Tsuzuri.App.project.id), id);
/** 保存場所にある、この機能の名前（keys）を、そのまま数える */
const raw = (page) => page.evaluate(async () => {
  const db = await new Promise((r, j) => { const q = indexedDB.open('tsuzuri'); q.onsuccess = () => r(q.result); q.onerror = () => j(q.error); });
  const got = await new Promise((r) => { const t = db.transaction('kv').objectStore('kv'); const k = t.getAllKeys(), v = t.getAll(); t.transaction.oncomplete = () => r(k.result.map((x, i) => [x, v.result[i]])); });
  db.close();
  return got.filter(([k]) => String(k).startsWith('dateproof')).map(([k, v]) => ({ k, sealed: !!(v && v.$vault), text: JSON.stringify(v, (kk, x) => (x instanceof Uint8Array ? 'bytes' : x)) }));
});
async function start(page) {
  await page.evaluate(() => Tsuzuri.DateProofDialog.open()); await page.waitForSelector('.dp-lead');
  await press(page, button(page, 'この作品で始める')); await page.waitForSelector('.dp-item');
}
const chips = (page) => page.locator('.dp-chip').allTextContents();

/** 圧縮しない zip も、圧縮した zip も読む（zip の終わりの一覧から） */
function unzip(b) {
  let e = b.length - 22; while (e >= 0 && b.readUInt32LE(e) !== 0x06054b50) e--;
  const files = {}; let at = b.readUInt32LE(e + 16);
  for (let i = 0; i < b.readUInt16LE(e + 10); i++) {
    const n = b.readUInt16LE(at + 28), x = b.readUInt16LE(at + 30), c = b.readUInt16LE(at + 32), method = b.readUInt16LE(at + 10), size = b.readUInt32LE(at + 20), from = b.readUInt32LE(at + 42);
    const name = b.subarray(at + 46, at + 46 + n).toString('utf8'); const s = from + 30 + b.readUInt16LE(from + 26) + b.readUInt16LE(from + 28);
    const body = b.subarray(s, s + size); files[name] = method ? inflateRawSync(body) : Buffer.from(body); at += 46 + n + x + c;
  }
  return files;
}
async function grab(page, go) {
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 20000 }), go()]);
  return { name: dl.suggestedFilename(), data: fs.readFileSync(await dl.path()) };
}

// ───────────────────────── はじめはオフ ─────────────────────────
async function off(browser) {
  console.log('はじめはオフ');
  const { ctx, page, errs, csp, seen } = await open(browser, PHONE);
  await work(page, STORY);
  await type(page, '\n　書き足した。'); await saved(page);
  await page.evaluate(async () => { window.__later(HOURS(3)); function HOURS(n) { return n * 3600000; } await Tsuzuri.DateProof.tick(); await Tsuzuri.DateProof.tick('leave'); });
  ok(seen.length === 0 && (await raw(page)).length === 0, '始めていないとき：書いても、時間がたっても、画面を閉じても、何も残さず、何も送らない');
  await page.locator('#top-actions button[title="書き出し・バックアップ"]').tap();
  await page.locator('.popmenu-item', { hasText: '書いた日の証拠' }).tap();
  await page.waitForSelector('.dp-lead');
  const t = await top(page).innerText();
  ok(t.replace(/\s/g, '').includes(LIMIT.replace(/\s/g, '')) && /その記号だけを、外の記録所へ送ります/.test(t.replace(/\s/g, '')) && /本文・題名・ペンネームは送りません/.test(t.replace(/\s/g, '')), '「書き出し・バックアップ」から開くと、何が送られるか・何を示せないかを、先に読める');
  const mine = await page.evaluate(() => { const p = document.querySelector('.modal .dp-mine'); const go = [...document.querySelectorAll('.modal button')].find((b) => /この作品で始める/.test(b.textContent)); return { text: p.textContent, before: !!(p.compareDocumentPosition(go) & 4), gap: go.getBoundingClientRect().top - p.getBoundingClientRect().bottom, n: document.querySelectorAll('.modal .dp-mine').length }; });
  ok(mine.text === MINE && mine.before && mine.gap >= 0 && mine.gap < 40 && mine.n === 1, '始めるボタンのすぐ上に、「夢筆のサンプル作品では、使わないでください」と書いてある');
  ok(/前に書いた文章も、証拠の日付は、残した日になります/.test(t.replace(/\s/g, '')) && /数時間から、長いと1日ほど/.test(t.replace(/\s/g, '')), '日付は残した日になること・かかる時間も、先に読める');
  await page.locator('.dp details summary').tap();
  const d = (await page.locator('.dp details').innerText()).replace(/\s/g, '');
  ok(/OpenTimestamps/.test(d) && /ビットコインの台帳/.test(d) && /IPアドレス/.test(d) && /あとから消せません/.test(d) && /公式アプリではありません/.test(d), '送る先・IPアドレスが伝わること・あとから消せないことを、開いて読める');
  const link = page.locator('.dp details a');
  ok(await link.getAttribute('href') === 'https://opentimestamps.org/' && /noopener/.test(await link.getAttribute('rel')) && /noreferrer/.test(await link.getAttribute('rel')) && /新しいタブ/.test(await link.innerText() + await link.textContent()), '公式サイトは、新しいタブで開くことを知らせて開く');
  await shut(page);
  ok(seen.length === 0 && (await raw(page)).length === 0, '説明を読んで閉じただけでは、何も残さず、何も送らない');
  // ほかの入り口
  await page.evaluate(() => Tsuzuri.Views.write.openHistory()); await page.waitForSelector('.dp-from');
  await page.locator('.dp-from .link-btn').tap(); await page.waitForSelector('.dp-lead');
  ok(true, '「版の保存と履歴」からも開ける'); await shut(page); await shut(page);
  await page.evaluate(() => Tsuzuri.App.openSettings('data'));
  await page.locator('.modal .btn', { hasText: '書いた日の証拠を開く' }).scrollIntoViewIfNeeded();
  await page.locator('.modal .btn', { hasText: '書いた日の証拠を開く' }).tap(); await page.waitForSelector('.dp-lead');
  ok(true, '設定の「データ」からも開ける'); await shut(page); await shut(page);
  await page.evaluate(() => Tsuzuri.App.openSettings('security'));
  const s = await top(page).innerText();
  ok(/opentimestamps\.org/.test(s) && /eternitywall\.com/.test(s) && /blockstream\.info/.test(s) && /mempool\.space/.test(s), '設定の「セキュリティ」の、つながる先の一覧にも書いてある');
  await shut(page);
  // 作品を開いていないとき
  await page.evaluate(() => Tsuzuri.App.navigate('home')); await page.waitForSelector('.home-feedback');
  await page.evaluate(() => { Tsuzuri.App.closeProject && Tsuzuri.App.closeProject(); });
  ok(!errs.length && !csp.length, 'エラーなし ' + errs.concat(csp).join(' / '));
  await ctx.close();
}

// ───────────────────────── 残す・確定・書き出し ─────────────────────────
async function keep(browser, name, dev) {
  console.log(`${name}：残す・確定・書き出し`);
  const { ctx, page, errs, csp, out, R, seen } = await open(browser, dev);
  const pid = await work(page, STORY);
  const before = await page.evaluate(async (id) => JSON.stringify(Object.assign({}, await Tsuzuri.Store.get('project:' + id), { updatedAt: 0 })), pid);
  R.slow = 250;
  await page.evaluate(() => Tsuzuri.DateProofDialog.open()); await page.waitForSelector('.dp-lead');
  const go = page.locator('.dp-go .btn');
  await page.evaluate(() => { const b = document.querySelector('.modal-body'); b.scrollTop = b.scrollHeight; });
  await press(page, go); await page.waitForTimeout(60);
  ok(await go.isDisabled() && /送っています/.test(await go.innerText()), '押すと「送っています…」になり、もう一度は押せない');
  await page.waitForSelector('.dp-item'); R.slow = 0;
  ok(await page.evaluate(() => document.querySelector('.modal-body').scrollTop) === 0, '一覧に変わったら、いちばん上から見える');
  // 送ったもの
  const posts = seen.filter((x) => x.method === 'POST');
  ok(posts.length === 3 && seen.length === 3 && posts.every((x) => x.body && x.body.length === 32) && new Set(posts.map((x) => x.url)).size === 3, '3つの記録所へ、32バイトの記号だけを、1回ずつ送る');
  const digest = sha(fileOf(STORY));
  ok(posts.every((x) => x.body.equals(posts[0].body)) && !posts[0].body.equals(digest), '送る記号は、本文の記号そのものではない（同じ文章かどうかも、相手には分からない）');
  ok(posts.every((x) => !x.headers.cookie && !x.headers.referer && x.headers.accept === 'application/vnd.opentimestamps.v1' && !x.headers['content-type']), 'クッキーも、開いていたページのアドレスも付けない');
  ok(/残しました。数時間から、長いと1日ほどで確定します/.test(await toast(page)), '「残しました」と、確定するまでの時間を知らせる');
  let d = await doc(page);
  ok(d.on && d.items.length === 1 && d.items[0].digest === digest.toString('hex') && !d.items[0].auto && d.items[0].title === STORY.title && d.items[0].author === STORY.author, '題名・作者名・本文を、決まった形のファイルにした記号を残す（別に作ったものと同じ）');
  ok((await chips(page)).join() === '確定待ち' && await page.locator('.dp-auto input').isChecked(), '一覧に「確定待ち」で出て、自動で残すのも始まる');
  // 作品のデータには、何も足さない
  const after = await page.evaluate(async (id) => JSON.stringify(Object.assign({}, await Tsuzuri.Store.get('project:' + id), { updatedAt: 0 })), pid);
  ok(before === after, '作品のデータは、1文字も変わらない');
  // 同じ本文
  ok(await page.evaluate((s) => { const p = document.querySelector('.modal .dp-mine'); const b = [...document.querySelectorAll('.modal button')].find((x) => /いま残す/.test(x.textContent)); return !!p && p.textContent === s && !!(p.compareDocumentPosition(b) & 4) && p.closest('.dp-box') === b.closest('.dp-box'); }, MINE), '始めたあとも、「いま残す」のすぐ上に、同じお願いが出ている');
  await press(page, button(page, 'いま残す')); await page.waitForTimeout(500);
  ok(/変わっていません/.test(await toast(page)) && seen.length === 3 && (await doc(page)).items.length === 1, '本文が変わっていなければ、もう一度は送らない');
  // まだ確定していないとき
  await press(page, button(page, '確定したか、確かめる')); await page.waitForTimeout(600);
  const gets = seen.slice(3);
  ok(gets.length === 3 && gets.every((x) => x.method === 'GET' && /^https:\/\/(alice\.btc|bob\.btc)\.calendar\.opentimestamps\.org\/timestamp\/[0-9a-f]+$|^https:\/\/finney\.calendar\.eternitywall\.com\/timestamp\/[0-9a-f]+$/.test(x.url)) && /まだ確定していません/.test(await toast(page)), 'まだのときは、「まだ確定していません」と、かかる時間を知らせる');
  // 書き足して、もう1つ
  await shut(page);
  const more = '\n　司書のミナは、本の背をなでた。'; await type(page, more);
  await page.evaluate(() => { window.__later(60000); });
  await page.evaluate(() => Tsuzuri.DateProofDialog.open()); await page.waitForSelector('.dp-item');
  await press(page, button(page, 'いま残す')); await page.waitForFunction(() => document.querySelectorAll('.dp-item').length === 2);
  const second = { title: STORY.title, author: STORY.author, chapters: [[STORY.chapters[0][0], STORY.chapters[0][1] + more], STORY.chapters[1]] };
  d = await doc(page);
  ok(d.items[0].digest === sha(fileOf(second)).toString('hex') && Object.keys(d.texts).length === 3, '書いている途中でも、いま画面にある本文が残る。変わっていない話の本文は、2つ持たない');
  // 確定
  const t0 = Math.floor(Date.now() / 1000) - 1200; const height = R.confirm(t0);
  await press(page, button(page, '確定したか、確かめる')); await page.waitForFunction(() => document.querySelectorAll('.dp-chip.is-done').length === 2);
  const say = await page.locator('.dp-item').first().innerText();
  const jst = new Date(t0 * 1000 + 9 * HOUR).toISOString().slice(0, 16).replace(/-/g, '/').replace('T', ' ');
  ok(/2件が確定しました/.test(await toast(page)) && say.replace(/\s+/g, ' ').includes(jst) && say.includes(`第${height}番`), 'ブロックに入ると「確定」になり、公開の記録の日時と番号が出る');
  ok(await button(page, '確定したか、確かめる').count() === 0, '全部確定したら、「確かめる」のボタンは出さない');
  // 書き出し
  const zip = await grab(page, () => press(page, page.locator('.dp-item').first().locator('.btn', { hasText: '書き出す' })));
  const files = unzip(zip.data);
  ok(/^星の図書館_証拠_\d{4}-\d{2}-\d{2}\.zip$/.test(zip.name) && Object.keys(files).join('・') === '本文.txt・本文.txt.ots・読んでください.txt', `1つの zip に、本文・証明・説明が入る（${zip.name}）`);
  ok(files['本文.txt'].equals(fileOf(second)), '本文.txt は、残した時の本文と、1バイトも違わない');
  const ots = files['本文.txt.ots'];
  ok(ots.subarray(0, 31).toString('hex') === '004f70656e54696d657374616d7073000050726f6f6600bf89e2e884e89294' && ots[31] === 1 && ots[32] === 8 && ots.subarray(33, 65).equals(sha(files['本文.txt'])), '証明のファイルは OpenTimestamps の形で、本文.txt の記号が入っている');
  ok(ots.includes(Buffer.from('0588960d73d71901', 'hex')), '証明のファイルに、公開の記録に入った印がある');
  const readme = files['読んでください.txt'].toString('utf8');
  ok(readme.startsWith('\ufeff') && !/[^\r]\n/.test(readme) && readme.includes('https://opentimestamps.org/') && readme.includes('だれが書いたかの証明や、裁判での保証ではありません') && readme.includes(`第${height}番`), '説明の文に、確かめ方・示せないこと・公開の記録の番号が書いてある（メモ帳でも読める形）');
  // 見る・さがす
  await press(page, page.locator('.dp-item').nth(1).locator('.btn', { hasText: '見る' })); await page.waitForSelector('.modal .snapshot-text');
  ok(await page.locator('.modal .snapshot-text').textContent() === fileOf(STORY).toString('utf8').replace('\ufeff', '').trim(), '「見る」で、その時の本文を読める'); await shut(page);
  await press(page, button(page, '文でさがす')); await page.waitForSelector('.modal input[type="text"], .modal input:not([type])');
  await top(page).locator('input').fill('図書館の灯が'); await press(page, top(page).locator('.modal-footer .btn', { hasText: 'さがす' }));
  await page.waitForSelector('.dp-item.is-hit');
  ok(await page.evaluate(() => [...document.querySelectorAll('.dp-item')].findIndex((x) => x.classList.contains('is-hit'))) === 1 && /いちばん古いのは/.test(await toast(page)), '「文でさがす」で、その文が入った、いちばん古い証拠が分かる（ルビがあっても見つかる）');
  // 使い方
  await press(page, button(page, '証拠の使い方')); await page.waitForSelector('.dp-guide');
  const g = (await page.locator('.dp-guide').innerText()).replace(/\s/g, '');
  ok(/いつもいっしょに取っておきます/.test(g) && /上書き保存はしないでください/.test(g) && /公証役場/.test(g) && /1件700円/.test(g), '使い方に、いっしょに取っておくこと・上書きしないこと・公証役場のことが書いてある'); await shut(page);
  // 消す
  await press(page, page.locator('.dp-item').first().locator('button[title="この証拠を消す"]'));
  ok(/元に戻せません/.test(await top(page).innerText()) && /作品は、そのままです/.test(await top(page).innerText()), '消す前に、元に戻せないこと・作品はそのままなことを知らせる');
  await press(page, top(page).locator('.modal-footer .btn', { hasText: '消す' })); await page.waitForFunction(() => document.querySelectorAll('.dp-item').length === 1);
  ok((await raw(page)).filter((x) => x.k.startsWith('dateproofText:')).length === 2, '消した証拠だけが使っていた本文も、いっしょに片づく');
  await press(page, page.locator('.dp details summary', { hasText: '全部消す' }));
  await press(page, button(page, '証拠を全部消す')); await press(page, top(page).locator('.modal-footer .btn', { hasText: '全部消す' }));
  await page.waitForSelector('.dp-lead');
  ok((await raw(page)).every((x) => !x.k.startsWith('dateproofText:')) && (await doc(page)).items.length === 0 && !(await doc(page)).on, '全部消すと、本文も残らず、はじめの説明に戻る（自動で残すのも止まる）');
  await shut(page); await saved(page);
  ok(await page.evaluate(() => document.querySelector('.editor-input').value) === second.chapters[0][1], '作品の本文は、そのまま');
  ok(!errs.length && !csp.length && !out.length, 'エラーなし・通信の決まり（CSP）に止められない・ほかの所へはつながない ' + errs.concat(csp, out).join(' / '));
  await ctx.close();
}

// ───────────────────────── 自動で残す ─────────────────────────
async function auto(browser) {
  console.log('書いている間、自動で残す');
  const { ctx, page, errs, R, seen } = await open(browser, PHONE);
  const other = await work(page, { title: 'ほかの作品', chapters: [['一', 'まだ何も起きない。']] });
  const pid = await work(page, STORY);
  await start(page); await shut(page);
  const posts = () => seen.filter((x) => x.method === 'POST').length;
  const later = (ms) => page.evaluate((n) => window.__later(n), ms);
  const tick = (why) => page.evaluate((w) => Tsuzuri.DateProof.tick(w), why);
  await type(page, '\n　一行目。'); await saved(page); await tick();
  ok(posts() === 3, '書いた直後は、まだ残さない（書く手が止まるのを待つ）');
  const look = () => page.evaluate(() => { const el = document.querySelector('.editor-input'); return [document.activeElement === el, el.selectionStart, el.scrollTop, document.querySelectorAll('.modal').length, (document.getElementById('toast') || { classList: { contains: () => false } }).classList.contains('show')]; });
  await page.waitForFunction(() => !document.querySelector('#toast.show'), null, { timeout: 10000 });
  const was = await look();
  await later(40 * 60000); await tick();
  let d = await doc(page, pid);
  ok(posts() === 6 && d.items.length === 2 && d.items[0].auto && d.items[0].sent > 0, '書く手が止まると、自動で残す');
  ok(JSON.stringify(await look()) === JSON.stringify(was), '書く画面では、何も出さず、カーソルも動かさない');
  await type(page, '\n　二行目。'); await saved(page); await later(11 * 60000); await tick();
  ok(posts() === 6, '前に残してから30分たっていなければ、待つ');
  await later(25 * 60000); await tick();
  d = await doc(page, pid);
  ok(posts() === 9 && d.items.length === 3, '30分たつと、また残す');
  await tick(); await later(HOUR); await tick();
  ok(posts() === 9, '本文が変わらなければ、何度見ても送らない');
  // 画面を閉じるとき
  await type(page, '\n　三行目。'); // まだ保存していない
  await page.evaluate(() => { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' }); document.dispatchEvent(new Event('visibilitychange')); });
  // （waitForFunction は、async の関数の答えを待たずに進むので、ここで待つ）
  for (let i = 0; i < 40; i++) { d = await doc(page, pid); if (d.items.length === 4 && d.items[0].sent) break; await page.waitForTimeout(200); }
  const now3 = { title: STORY.title, author: STORY.author, chapters: [[STORY.chapters[0][0], STORY.chapters[0][1] + '\n　一行目。\n　二行目。\n　三行目。'], STORY.chapters[1]] };
  ok(d.items.length === 4 && d.items[0].digest === sha(fileOf(now3)).toString('hex'), '画面を閉じるとき（ほかのアプリに移るとき）は、書いたばかりの行まで残す');
  await page.evaluate(() => { delete document.visibilityState; document.dispatchEvent(new Event('visibilitychange')); });
  // 1日に1つにまとめる（確定したあと）
  R.confirm(Math.floor(Date.now() / 1000)); await later(3 * HOUR); await tick();
  d = await doc(page, pid);
  const kept = d.items.map((x) => (x.auto ? '自' : '手') + (x.seen ? '○' : '…')).join('');
  ok(d.items.every((x) => x.seen) && d.items.filter((x) => x.auto).length <= 2 && d.items.some((x) => !x.auto), `確定すると、自動で残したものは1日に1つにまとまり、自分で残したものは消えない（${kept}）`);
  ok(d.items[0].digest === sha(fileOf(now3)).toString('hex'), 'まとめても、いちばん新しいものは残る');
  // ほかの作品には働かない
  const n = posts();
  await page.evaluate((id) => Tsuzuri.App.openProject(id, 'write'), other); await page.waitForFunction((id) => Tsuzuri.App.project.id === id && document.querySelector('.editor-input'), other);
  await type(page, '\n　こちらも書く。'); await saved(page); await later(2 * HOUR); await tick(); await tick('leave');
  ok(posts() === n && !(await doc(page, other)), '始めていない、ほかの作品は、残さない・送らない');
  // やめる
  await page.evaluate((id) => Tsuzuri.App.openProject(id, 'write'), pid); await page.waitForFunction((id) => Tsuzuri.App.project.id === id && document.querySelector('.editor-input'), pid);
  await page.evaluate(() => Tsuzuri.DateProofDialog.open()); await page.waitForSelector('.dp-auto');
  await page.locator('.dp-auto').tap(); await page.waitForTimeout(400);
  ok(/やめました。残した証拠は、そのままです/.test(await toast(page)) && !(await page.locator('.dp-auto input').isChecked()) && await page.locator('.dp-item').count() >= 2, 'チェックを外すと、やめられる。残した証拠は、そのまま'); await shut(page);
  await type(page, '\n　四行目。'); await saved(page); await later(2 * HOUR); await tick(); await tick('leave');
  ok(posts() === n, 'やめたあとは、書いても残さない・送らない');
  // 開き直したあと、待っている分を自動で確かめる
  await page.evaluate(() => Tsuzuri.DateProofDialog.open()); await page.waitForSelector('.dp-item'); await page.locator('.dp .btn', { hasText: 'いま残す' }).tap();
  await page.waitForFunction(() => document.querySelector('.dp-chip.is-sent')); await shut(page);
  R.confirm(Math.floor(Date.now() / 1000)); await later(3 * HOUR);
  await page.reload(); await ready(page); await tick();
  d = await doc(page, pid);
  ok(d.items.every((x) => x.seen), '自動をやめていても、待っている分は、開き直したときに確かめて「確定」にする');
  ok(!errs.length, 'エラーなし ' + errs.join(' / '));
  await ctx.close();
}

// ───────────────────────── つながらない・止まっている・うそ ─────────────────────────
async function net(browser) {
  console.log('つながらない・記録所が止まっている・記録所がうそを言う');
  const { ctx, page, errs, R, seen } = await open(browser, PHONE);
  const pid = await work(page, STORY);
  await ctx.setOffline(true); R.POOLS.forEach((x) => R.down.add(x));
  await start(page);
  ok((await chips(page)).join() === 'まだ送れていません' && /いまは送れませんでした。本文は取っておいたので、つながったときに送ります/.test(await toast(page)), 'つながっていないときに始めても、本文は取っておき、「まだ送れていません」と知らせる');
  await page.locator('.dp .btn', { hasText: 'もう一度送る' }).tap(); await page.waitForTimeout(300);
  ok(/インターネットにつながっていません/.test(await toast(page)), 'つながっていないときに「もう一度送る」を押すと、そのことを知らせる');
  R.down.clear(); await ctx.setOffline(false);
  await page.waitForFunction(() => { const c = document.querySelector('.dp-chip'); return c && c.textContent === '確定待ち'; }, null, { timeout: 15000 }).catch(() => {});
  ok((await chips(page)).join() === '確定待ち', 'つながると、何もしなくても送り、一覧も新しくなる');
  await shut(page);
  // 1か所・2か所が止まっている
  R.down.add(R.POOLS[0]); await type(page, '\n　一。'); await page.evaluate(() => Tsuzuri.DateProof.now(Tsuzuri.App.project));
  let d = await doc(page, pid);
  ok(d.items[0].sent > 0 && d.items[0].from.join() === '1,2', '1か所が止まっていても、ほかの2か所で残せる');
  R.down.add(R.POOLS[1]); await type(page, '\n　二。'); await page.evaluate(() => Tsuzuri.DateProof.now(Tsuzuri.App.project));
  d = await doc(page, pid);
  ok(d.items[0].sent > 0 && d.items[0].from.join() === '2', '2か所が止まっていても、残りの1か所で残せる');
  R.down.clear(); await page.evaluate(async () => { window.__later(3600000); await Tsuzuri.DateProof.tick(); });
  d = await doc(page, pid);
  ok(d.items[0].from.length === 3, '足りない分は、あとで、残りの記録所にも送る');
  // 記録所が、台帳と合わない記号を返す
  R.lie = true; R.confirm(Math.floor(Date.now() / 1000)); R.lie = false;
  await page.evaluate(() => Tsuzuri.DateProofDialog.open()); await page.waitForSelector('.dp-item');
  await page.locator('.dp .btn', { hasText: '確定したか、確かめる' }).tap(); await page.waitForTimeout(1200);
  ok(!(await chips(page)).includes('確定') && (await doc(page, pid)).items.every((x) => !x.seen), '公開の台帳と合わないときは、記録所が「入った」と言っても、「確定」にしない');
  await shut(page);
  // 台帳を読めないとき：1つ目が止まっていれば、2つ目で確かめる。どちらも止まっていれば、あとで確かめる
  await type(page, '\n　三。'); await page.evaluate(() => Tsuzuri.DateProof.now(Tsuzuri.App.project)); R.confirm(Math.floor(Date.now() / 1000));
  R.BOOKS.forEach((x) => R.down.add(x));
  await page.evaluate(() => Tsuzuri.DateProof.follow(Tsuzuri.App.project.id));
  d = await doc(page, pid);
  ok(d.items[0].block > 0 && !d.items[0].seen, '台帳を読めないときは、「確定待ち」のまま、番号だけを覚える');
  R.down.delete(R.BOOKS[1]); await page.evaluate(async () => { window.__later(11 * 60000); await Tsuzuri.DateProof.tick(); });
  d = await doc(page, pid);
  ok(d.items[0].seen && d.items[0].blockAt > 0 && seen.some((x) => x.url.startsWith(R.BOOKS[1])), '2つ目の台帳が読めれば、それで確かめて「確定」にする');
  // 変な返事
  R.down.clear(); await type(page, '\n　四。'); R.pendingUri = 'https://evil.example.com';
  const n = seen.length; await page.evaluate(() => Tsuzuri.DateProof.now(Tsuzuri.App.project)); d = await doc(page, pid);
  ok(!d.items[0].sent && seen.length === n + 3, '知らないアドレスが書いてある返事は、受け取らない（そこへは、つなぎに行かない）');
  ok(!errs.length, 'エラーなし ' + errs.join(' / '));
  await ctx.close();
}

// ───────────────────────── バックアップ・ごみ箱 ─────────────────────────
async function back(browser) {
  console.log('バックアップ・ごみ箱');
  const R = make();
  const a = await open(browser, PC, { R }); const { page } = a;
  const pid = await work(page, STORY);
  await start(page); await shut(page);
  await type(page, '\n　続きを書いた。'); await page.evaluate(() => Tsuzuri.DateProof.now(Tsuzuri.App.project)); await saved(page);
  R.confirm(Math.floor(Date.now() / 1000)); await page.evaluate(() => Tsuzuri.DateProof.follow(Tsuzuri.App.project.id));
  const mine = await doc(page, pid);
  // 書き出し
  await page.evaluate(() => { Tsuzuri.App.exportBackup(); });
  const file = await grab(page, () => top(page).locator('.btn', { hasText: 'かけずに書き出す' }).click());
  const json = JSON.parse(file.data.toString('utf8'));
  ok(json.proofs && json.proofs[pid] && json.proofs[pid].items.length === 2 && Object.values(json.proofs[pid].texts).every((x) => typeof x === 'string') && Object.keys(json.proofs[pid].texts).length === 3, '作品のバックアップに、証拠と、その時の本文が入る');
  ok(!JSON.stringify(json.project || json.projects || json.chapters).includes('dateproof') && !JSON.stringify(json.project || {}).includes(mine.items[0].nonce), '作品の部分には、何も足さない');
  await page.waitForSelector('.modal .bk-done'); await shut(page); // 「書き出しました」の画面は、少しあとに出る
  // ほかの端末で読み込む
  const b = await open(browser, PHONE, { R }); const q = b.page; const n = b.seen.length;
  const load = async (pg, data, name) => { const [ch] = await Promise.all([pg.waitForEvent('filechooser'), pg.evaluate(() => { Tsuzuri.App.importBackup(); })]); await ch.setFiles({ name, mimeType: 'application/json', buffer: data }); };
  await load(q, file.data, file.name); await q.waitForSelector('.editor-input');
  ok(/1件の作品を読み込みました（書いた日の証拠 2件も）/.test(await toast(q)), '読み込むと、作品といっしょに、証拠も戻ったことを知らせる');
  const got = await doc(q);
  ok(!got.on && got.items.length === 2 && JSON.stringify(got.items) === JSON.stringify(mine.items), '証拠は、残した日時も証明も、そのまま');
  await q.evaluate(async () => { window.__later(5 * 3600000); await Tsuzuri.DateProof.tick(); await Tsuzuri.DateProof.tick('leave'); });
  ok(b.seen.length === n, '読み込んだ端末では、自分で始めるまで、何も送らない');
  await q.evaluate(() => Tsuzuri.DateProofDialog.open()); await q.waitForSelector('.dp-item');
  const zip = await grab(q, () => q.locator('.dp-item').first().locator('.btn', { hasText: '書き出す' }).tap()); const f = unzip(zip.data);
  ok(f['本文.txt.ots'].subarray(33, 65).equals(sha(f['本文.txt'])) && f['本文.txt.ots'].includes(Buffer.from('0588960d73d71901', 'hex')), '読み込んだ端末からも、合っている本文と証明を書き出せる'); await shut(q);
  // 直されたバックアップ：合わない本文は、受け取らない
  const bad = JSON.parse(JSON.stringify(json)); const tx = bad.proofs[pid].texts; tx[Object.keys(tx)[0]] += '書きかえ';
  await load(q, Buffer.from(JSON.stringify(bad)), 'bad.json'); await q.waitForTimeout(900);
  const m = await q.evaluate(async () => { const d = await Tsuzuri.DateProof.load(Tsuzuri.App.project.id); if (!d) return 0; let k = 0; for (const it of d.items) if (await Tsuzuri.DateProof.pair(Tsuzuri.App.project.id, it)) k++; return [d.items.length, k]; });
  ok(m === 0 || m[0] === m[1], `書きかえられたバックアップからは、本文と合う証拠だけを受け取る（${m}）`);
  ok(!b.errs.length, '読み込んだ端末でも、エラーなし ' + b.errs.join(' / ')); await b.ctx.close();
  // すべての作品のバックアップ・一覧のカードのバックアップにも
  const all = await page.evaluate(async () => { const x = await Tsuzuri.App.backupOf({ projects: [] }, [Tsuzuri.App.project.id]); return x.proofs ? Object.keys(x.proofs).length : 0; });
  ok(all === 1, 'すべての作品のバックアップにも入る');
  // ごみ箱：入れても、戻しても、証拠は残る。完全に消すと、いっしょに消える
  await page.evaluate(() => Tsuzuri.App.navigate('home')); await page.waitForSelector('.home-feedback');
  const card = page.locator('.project-card', { hasText: STORY.title }).first();
  const bin = async () => {
    await card.locator('button').last().click(); await page.locator('.popmenu-item', { hasText: '削除（ごみ箱へ）' }).click(); await page.waitForSelector('.modal');
    await top(page).locator('.modal-footer .btn').last().click(); await page.waitForSelector('.home-trash');
  };
  await bin();
  ok((await raw(page)).length === 4, 'ごみ箱に入れても、証拠は残っている');
  await page.locator('.home-trash summary').click(); await page.locator('.home-trash .btn', { hasText: '戻す' }).click(); await card.waitFor();
  ok((await doc(page, pid)).items.length === 2 && (await raw(page)).length === 4, 'ごみ箱から戻すと、証拠もそのまま使える');
  await bin(); await page.locator('.home-trash summary').click(); await page.locator('.home-trash button[title="完全に削除"]').click(); await page.waitForSelector('.modal');
  const warn = await top(page).innerText();
  ok(/書いた日の証拠/.test(warn) && /2件/.test(warn), '完全に消す前に、証拠もいっしょに消えることを知らせる：' + warn.replace(/\s+/g, ' ').slice(0, 120));
  await top(page).locator('.modal-footer .btn-danger, .modal-footer .btn-primary').last().click(); await page.waitForTimeout(700);
  ok((await raw(page)).length === 0, '完全に消すと、証拠も、取っておいた本文も残らない');
  ok(!a.errs.length, 'エラーなし ' + a.errs.join(' / '));
  await a.ctx.close();
}

// ───────────────────────── アプリのロック ─────────────────────────
async function lock(browser) {
  console.log('アプリのロック');
  const PW = 'hoshi furu yoru ni kaku monogatari';
  const { ctx, page, errs, R, seen } = await open(browser, PC);
  const pid = await work(page, STORY);
  await start(page); await shut(page);
  await page.evaluate((pw) => Tsuzuri.Store.vault.enable(pw), PW);
  let r = await raw(page);
  ok(r.length === 3 && r.every((x) => x.sealed && !/図書館|夜野|星の/.test(x.text)), 'ロックをかけると、証拠の一覧も、取っておいた本文も、暗号化される');
  await type(page, '\n　ロックのあとに書いた。'); await page.evaluate(() => Tsuzuri.DateProof.now(Tsuzuri.App.project));
  r = await raw(page);
  ok(r.length === 4 && r.every((x) => x.sealed), 'ロックをかけたあとに残した分も、暗号化される');
  R.confirm(Math.floor(Date.now() / 1000)); const n = seen.length;
  await saved(page);
  await page.evaluate(() => window.__later(5 * 3600000));
  await page.reload(); await page.waitForSelector('.lock-screen input[autocomplete="current-password"]', { timeout: 30000 });
  await page.evaluate(async () => { await Tsuzuri.DateProof.tick(); await Tsuzuri.DateProof.tick('leave'); }); await page.waitForTimeout(500);
  ok(seen.length === n, 'ロックの画面の間は、何も送らない・聞かない');
  await page.locator('.lock-screen input[autocomplete="current-password"]').fill(PW); await page.locator('.lock-screen button[type=submit]').click();
  await page.waitForFunction(() => window.Tsuzuri.App.project || document.querySelector('.home-feedback'), null, { timeout: 30000 });
  await page.evaluate((id) => Tsuzuri.App.openProject(id, 'write'), pid); await page.waitForSelector('.editor-input');
  await page.evaluate(() => Tsuzuri.DateProof.tick());
  const d = await doc(page, pid);
  ok(d.items.length === 2 && d.items.every((x) => x.seen), 'ロックを外すと、続きを確かめて「確定」になる');
  const good = () => page.evaluate(async (id) => { const x = await Tsuzuri.DateProof.load(id); let k = 0; for (const it of x.items) if (await Tsuzuri.DateProof.pair(id, it)) k++; return k; }, pid);
  ok(await good() === 2, 'どの証拠も、取っておいた本文と合っている');
  await page.evaluate((pw) => Tsuzuri.Store.vault.disable(pw), PW);
  r = await raw(page);
  ok(r.length === 4 && r.every((x) => !x.sealed) && await good() === 2, 'ロックをやめると、元の形に戻り、そのまま使える');
  ok(!errs.length, 'エラーなし ' + errs.join(' / '));
  await ctx.close();
}

// ───────────────────────── 大きさと色 ─────────────────────────
async function look(browser) {
  console.log('大きさと色');
  const lum = (c) => { const v = c.map((x) => { x /= 255; return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4); }); return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]; };
  const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
  const see = (page) => page.evaluate(() => {
    const c = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
    const rgba = (v) => { c.clearRect(0, 0, 1, 1); c.fillStyle = v; c.fillRect(0, 0, 1, 1); return [...c.getImageData(0, 0, 1, 1).data]; };
    const under = (el) => { for (let e = el; e; e = e.parentElement) { const b = rgba(getComputedStyle(e).backgroundColor); if (b[3] > 250) return b.slice(0, 3); } return [255, 255, 255]; };
    const m = [...document.querySelectorAll('.modal')].pop(); const b = m.querySelector('.modal-body'); const r = m.getBoundingClientRect();
    m.querySelectorAll('details').forEach((x) => { x.open = true; });
    const words = [...b.querySelectorAll('p, li, strong, span, h3, h4, summary, a')].filter((e) => [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()) && e.getClientRects().length && !e.closest('.visually-hidden, [disabled]'));
    const cut = words.filter((e) => { const q = e.getBoundingClientRect(); const o = b.getBoundingClientRect(); return q.left < o.left - 0.5 || q.right > o.right + 0.5; }).length;
    return { fit: r.top >= 0 && r.bottom <= innerHeight + 0.5 && r.left >= 0 && r.right <= innerWidth + 0.5, over: b.scrollWidth - b.clientWidth, page: document.documentElement.scrollWidth - innerWidth, cut,
      ink: words.map((e) => [e.textContent.trim().slice(0, 12), rgba(getComputedStyle(e).color).slice(0, 3), under(e)]), tiny: words.filter((e) => parseFloat(getComputedStyle(e).fontSize) < 12).length,
      small: [...b.querySelectorAll('button, a, summary, label')].filter((e) => { const q = e.getBoundingClientRect(); return q.height && (q.height < 43.5 || q.width < 43.5); }).map((e) => e.textContent.trim().slice(0, 10) + '/' + (e.title || '')) };
  });
  for (const [w, h, theme] of [[320, 568, 'light'], [360, 740, 'dark'], [412, 860, 'sepia'], [740, 336, 'light'], [820, 1100, 'dark'], [1280, 760, 'sepia']]) {
    const touch = w < 1000;
    const { ctx, page, R, errs } = await open(browser, { viewport: { width: w, height: h }, isMobile: touch, hasTouch: touch }, { theme });
    await work(page, STORY);
    const judge = async (what) => {
      await page.waitForTimeout(350); const s = await see(page);
      const pale = s.ink.map(([t, a, b]) => [t, ratio(a, b)]).filter((x) => x[1] < 4.5);
      ok(s.fit && s.over <= 0 && s.page <= 0 && !s.cut && !s.tiny && (!touch || !s.small.length) && !pale.length, `${w}×${h}（${theme}）：${what}が、はみ出さず、押しやすく、読める` + (pale.length ? '・薄い ' + pale.slice(0, 4).map((x) => x[0] + x[1].toFixed(2)) : '') + (touch && s.small.length ? '・小さい ' + s.small.slice(0, 5) : '') + (s.over > 0 || s.cut || !s.fit ? `・はみ出し ${s.over} ${s.cut} ${s.fit}` : ''));
    };
    await page.evaluate(() => Tsuzuri.DateProofDialog.open()); await page.waitForSelector('.dp-lead'); await judge('はじめの説明');
    await press(page, button(page, 'この作品で始める')); await page.waitForSelector('.dp-item');
    R.confirm(Math.floor(Date.now() / 1000)); await page.evaluate(() => Tsuzuri.DateProof.follow(Tsuzuri.App.project.id));
    R.POOLS.forEach((x) => R.down.add(x));
    await page.evaluate(async () => { Tsuzuri.App.project.chapters[0].body += '\n　もう一行。'; await Tsuzuri.DateProof.now(Tsuzuri.App.project); });
    R.down.clear();
    await page.evaluate(async () => { Tsuzuri.App.project.chapters[0].body += '\n　さらに一行。'; await Tsuzuri.DateProof.now(Tsuzuri.App.project); });
    await page.waitForFunction(() => document.querySelectorAll('.dp-item').length === 3 && document.querySelector('.is-done') && document.querySelector('.is-wait') && document.querySelector('.is-sent'));
    await judge('一覧（確定・確定待ち・まだ送れていません）');
    await press(page, button(page, '並べて見る')); await page.waitForSelector('.dp-bars'); await judge('まとめて見せる一覧'); await shut(page);
    await press(page, button(page, '証拠の使い方')); await page.waitForSelector('.dp-guide'); await judge('使い方'); await shut(page); await shut(page);
    await page.evaluate(() => Tsuzuri.Views.write.openHistory()); await page.waitForSelector('.dp-from');
    ok(await page.evaluate((t) => { const b = document.querySelector('.dp-from .link-btn'); const r = b.getBoundingClientRect(); const m = b.closest('.modal-body'); return m.scrollWidth <= m.clientWidth && (!t || r.height >= 43.5) && b.scrollWidth <= b.clientWidth + 1; }, touch), `${w}×${h}（${theme}）：「版の保存と履歴」の入り口も、はみ出さず、押しやすい`);
    ok(!errs.length, `${w}×${h}：エラーなし ` + errs.join(' / '));
    await ctx.close();
  }
  // キーボードだけで（パソコン）
  const { ctx, page } = await open(browser, PC); await work(page, STORY);
  await page.locator('#top-actions button[title="書き出し・バックアップ"]').focus(); await page.keyboard.press('Enter');
  await page.locator('.popmenu-item', { hasText: '書いた日の証拠' }).focus(); await page.keyboard.press('Enter'); await page.waitForSelector('.dp-lead');
  let on = false; for (let i = 0; i < 12 && !on; i++) { await page.keyboard.press('Tab'); on = await page.evaluate(() => /この作品で始める/.test(document.activeElement.textContent)); }
  await page.keyboard.press('Enter'); await page.waitForSelector('.dp-item');
  await page.locator('.dp-pen').focus(); await page.keyboard.press('Enter'); await page.waitForFunction(() => document.activeElement.matches('.pen-edit input[type=text]')); await page.keyboard.press('Control+A'); await page.keyboard.insertText('朝野すずめ'); await page.keyboard.press('Enter');
  await page.waitForFunction(() => !document.querySelector('.pen-edit') && document.querySelector('.dp-who strong').textContent === '朝野すずめ'); await page.waitForTimeout(100);
  ok(await page.evaluate(() => document.activeElement.matches('.dp-pen')), 'キーボードだけで名前を変えて、元のボタンに戻る');
  await page.keyboard.press('Escape'); await page.waitForTimeout(300);
  ok(on && await page.locator('.modal').count() === 0, 'キーボードだけで、始めて、Esc で閉じられる');
  await ctx.close();
}

// ───────────────────────── 証拠に入る名前（ペンネーム） ─────────────────────────
async function name(browser) {
  console.log('証拠に入る名前（ペンネーム）');
  const { ctx, page, errs, csp, R, seen } = await open(browser, PHONE);
  const NONE = Object.assign({}, STORY, { author: '' });
  const pid = await work(page, NONE);
  const who = () => page.locator('.modal .dp-who').last().innerText().then((t) => t.replace(/\s+/g, ' '));
  const decide = async (v, only) => {
    await page.locator('.modal .dp-pen').last().tap(); await page.waitForSelector('.pen-edit');
    if (only !== undefined) await page.locator('.pen-edit input[type=checkbox]').setChecked(only);
    await page.locator('.pen-edit input[type=text]').fill(v); await top(page).locator('.btn-primary').tap(); await page.waitForFunction((x) => !document.querySelector('.pen-edit') && document.querySelector('.dp-who strong').textContent === x, v);
  };
  const items = async () => (await doc(page, pid)).items;
  const now = async () => { await press(page, button(page, 'いま残す')); await page.waitForTimeout(500); };
  await page.evaluate(() => Tsuzuri.DateProofDialog.open()); await page.waitForSelector('.dp-lead');
  ok(/証拠に入る名前：まだ決めていません/.test(await who()) && /名前がなくても残せます/.test(await who()), '始める前に、証拠に入る名前がまだないことと、なくても残せることが分かる');
  await press(page, button(page, 'この作品で始める')); await page.waitForSelector('.dp-item');
  ok((await items())[0].author === '' && !/名前：/.test(await page.locator('.dp-item').first().innerText()), '名前がなくても残せる。一覧に、空の名前は出さない');
  // 決める
  await page.locator('.modal .dp-pen').last().tap(); await page.waitForSelector('.pen-edit');
  const t = (await top(page).innerText()).replace(/\s/g, '');
  ok(/だれが書いたかの証明にはなりません/.test(t) && /この端末の中だけに置きます。外へは送りません/.test(t) && /投稿サイトやXと同じ名前にすると/.test(t) && !/本人の証明/.test(t), '決める画面に、証明にはならないこと・外へ送らないことが書いてある');
  await top(page).locator('.btn', { hasText: 'キャンセル' }).tap(); await page.waitForFunction(() => !document.querySelector('.pen-edit'));
  ok(/まだ決めていません/.test(await who()), 'キャンセルすると、何も変わらない');
  await decide('夜野ことり');
  ok(/証拠に入る名前：夜野ことり/.test(await who()) && /ペンネームを「夜野ことり」にしました/.test(await toast(page)), '決めると、証拠の画面にすぐ出る');
  await now(); let l = await items();
  ok(l.length === 2 && l[0].author === '夜野ことり' && l[0].digest === sha(fileOf(STORY)).toString('hex') && l[1].author === '' && l[1].digest === sha(fileOf(NONE)).toString('hex'), '次に残す証拠から、名前が入る。前の証拠は、そのまま');
  ok(/名前：夜野ことり/.test(await page.locator('.dp-item').first().innerText()) && !/名前：/.test(await page.locator('.dp-item').nth(1).innerText()), '一覧の1件ずつにも、その時の名前が出る');
  // 変える
  await decide('朝野すずめ'); await now(); l = await items();
  ok(l.length === 3 && l.map((x) => x.author).join('/') === '朝野すずめ/夜野ことり/', '名前を変えて残すと、新しい名前で残る（' + l.map((x) => x.author || 'なし').join('/') + '）');
  R.confirm(Math.floor(Date.now() / 1000)); await press(page, button(page, '確定したか、確かめる')); await page.waitForFunction(() => document.querySelectorAll('.dp-chip.is-done').length === 3);
  for (const [i, who2] of [[0, '朝野すずめ'], [1, '夜野ことり'], [2, '']]) {
    const z = unzip((await grab(page, () => page.locator('.dp-item').nth(i).locator('.btn', { hasText: '書き出す' }).tap())).data); const r = z['読んでください.txt'].toString('utf8');
    ok(z['本文.txt'].equals(fileOf(Object.assign({}, STORY, { author: who2 }))) && z['本文.txt.ots'].subarray(33, 65).equals(sha(z['本文.txt'])) && (who2 ? r.includes(`名前：${who2}（書いた人が、自分で入れた名前です）`) : !/名前：/.test(r)) && !/null|undefined/.test(r), `前の証拠も、本文・証明・名前が合ったまま書き出せる（${who2 || '名前なし'}）`);
  }
  // この作品だけの名前
  await decide('別の名義', true);
  ok(/証拠に入る名前：別の名義（この作品だけの名前）/.test(await who()) && await page.evaluate(() => Tsuzuri.App.project.author === '別の名義' && Tsuzuri.PenName.value === '朝野すずめ'), '1つの作品だけ、別の名前にできる');
  await now(); ok((await items())[0].author === '別の名義', 'その作品の証拠には、その名前が入る');
  await shut(page); const other = await work(page, { title: 'ほかの作品', chapters: [['一', 'まだ何も起きない。']] });
  await page.evaluate(() => Tsuzuri.DateProofDialog.open()); await page.waitForSelector('.dp-who'); ok(/証拠に入る名前：朝野すずめ/.test(await who()) && !/この作品だけ/.test(await who()), 'ほかの作品では、いつものペンネーム'); await shut(page);
  await page.evaluate((id) => Tsuzuri.App.openProject(id, 'write'), pid); await page.waitForSelector('.editor-input'); await page.evaluate(() => Tsuzuri.DateProofDialog.open()); await page.waitForSelector('.dp-who');
  ok(/別の名義/.test(await who()), '作品だけの名前は、作品に残る');
  await page.locator('.modal .dp-pen').last().tap(); await page.waitForSelector('.pen-edit'); const box = page.locator('.pen-edit input[type=checkbox]');
  ok(await box.isChecked() && await page.locator('.pen-edit input[type=text]').inputValue() === '別の名義', '決める画面を開くと、この作品だけの名前が入っていて、印も付いている');
  await box.setChecked(false); ok(await page.locator('.pen-edit input[type=text]').inputValue() === '朝野すずめ', '印を外すと、欄の中が、いつものペンネームに替わる');
  await top(page).locator('.btn-primary').tap(); await page.waitForFunction(() => !document.querySelector('.pen-edit') && document.querySelector('.dp-who strong').textContent === '朝野すずめ', null, { timeout: 5000 }).catch(() => {});
  ok(/証拠に入る名前：朝野すずめ/.test(await who()) && await page.evaluate(() => Tsuzuri.App.project.author === ''), '決めると、いつものペンネームに戻る');
  const sent = seen.filter((x) => x.method === 'POST');
  ok(sent.length >= 12 && sent.every((x) => x.body.length === 32) && !seen.some((x) => /ことり|すずめ|名義/.test(decodeURIComponent(x.url) + JSON.stringify(x.headers))), '名前は、外へ送らない（送ったのは、32バイトの記号だけ）');
  ok(other && !errs.length && !csp.length, 'エラーなし ' + errs.concat(csp).join(' / '));
  await ctx.close();
}

// ───────────────────────── まとめて見せる ─────────────────────────
async function book(browser, label, dev, title) {
  console.log(`まとめて見せる（${label}）`);
  const DAY = 24 * HOUR, R = make(), T = Object.assign({}, STORY, { title });
  const { ctx, page, errs, csp, out, seen } = await open(browser, dev, { R });
  const pid = await work(page, T);
  await start(page);
  ok(await page.locator('.dp .btn', { hasText: '並べて見る' }).count() === 0, '証拠が1つだけのときは、「まとめて見せる」を出さない');
  const bodies = [T.chapters[0][1]], when = [];
  const stamp = (h) => page.evaluate((x) => Math.floor(Date.now() / 1000) + x * 3600, h);
  const add = async (text) => { await type(page, text); await saved(page); bodies.push(bodies[bodies.length - 1] + text); await page.evaluate(() => Tsuzuri.DateProof.now(Tsuzuri.App.project)); await page.waitForTimeout(150); };
  const settle = async () => { R.confirm(await stamp(3)); await page.evaluate(() => window.__later(5 * 3600000)); await page.evaluate(() => Tsuzuri.DateProof.follow(Tsuzuri.App.project.id)); };
  await settle(); await page.evaluate((d) => window.__later(d), DAY);
  await add('\n　廊下の奥で、ページをめくる音がした。'.repeat(6)); await settle(); await page.evaluate((d) => window.__later(d), 2 * DAY);
  await add('\n「返してください」と、声がした。'.repeat(9)); // 確定待ちのまま
  await page.evaluate((d) => window.__later(d), DAY); R.POOLS.forEach((x) => R.down.add(x)); await add('\n　灯りが、また1つ消えた。'); // 送れないまま
  const d = await doc(page, pid); d.items.slice().reverse().forEach((x) => when.push(x.at));
  ok(d.items.length === 4 && d.items.map((x) => (x.seen ? '確' : x.sent ? '待' : '未')).join('') === '未待確確', '（用意）確定2つ・確定待ち1つ・まだ送れていないもの1つ');
  await page.waitForSelector('.dp .btn:has-text("並べて見る")'); const net0 = seen.length + out.length;
  await press(page, button(page, '並べて見る')); await page.waitForSelector('.dp-bars');
  const s = await page.evaluate(() => { const m = [...document.querySelectorAll('.modal')].pop(), b = m.querySelector('.modal-body'); return { title: m.querySelector('.modal-header h2').textContent, head: m.querySelector('.dp-lead').textContent + '|' + m.querySelector('.dp-lead + p').textContent, over: b.scrollWidth - b.clientWidth,
    rows: [...m.querySelectorAll('.dp-bar')].map((li) => ({ day: li.querySelector('.dp-bar-day').textContent, n: li.querySelector('.dp-bar-n').textContent, gain: li.querySelector('.dp-bar-gain').textContent, state: li.querySelector('.dp-bar-state').textContent, w: li.querySelector('.dp-bar-line > span').getBoundingClientRect().width / li.querySelector('.dp-bar-line').getBoundingClientRect().width })), text: b.textContent }; });
  const count = (b) => [...(b + T.chapters[1][1]).replace(/[|｜]([^《]*)《[^》]*》/g, '$1').replace(/\s/g, '')].length; const ns = bodies.map(count), num = (n) => String(n).replace(/\B(?=(\d{3})+$)/g, ',');
  ok(s.title === '書き進めた記録' && s.head.includes(title) && s.head.includes('名前：' + T.author) && /・4日分・4件$/.test(s.head), '題名・名前・何日分・何件かが、いちばん上に出る：' + s.head);
  ok(s.rows.map((r) => r.n).join() === ns.map((n) => num(n) + '字').join() && s.rows.map((r) => r.gain).join() === ns.map((n, i) => (i ? '＋' + num(n - ns[i - 1]) : '')).join(), '古い順に、その日の文字数と、前より増えた字数が並ぶ（' + s.rows.map((r) => r.n + r.gain).join(' ') + '）');
  ok(s.rows.every((r, i) => Math.abs(r.w - ns[i] / Math.max(...ns)) < 0.02) && s.rows.map((r) => r.state).join() === '確定,確定,確定待ち,未送信', '線の長さは、文字数のとおり。確定したかどうかも出る');
  ok(s.over <= 0 && /だれが書いたかの証明や、裁判での保証ではありません/.test(s.text) && /どこにも送りません/.test(s.text) && /2件は、まだ確定していません/.test(s.text), '横にはみ出さない。できないこと・まだ確定していないものの数も書いてある');
  // 1つにまとめる。まだ送れていないものと、本文と合わないものは入れない
  const got = await grab(page, () => press(page, top(page).locator('.btn-primary'))); const f = unzip(got.data), names = Object.keys(f);
  ok(/_書き進めた記録_\d{4}-\d\d-\d\d\.zip$/.test(got.name) && !/[\\/:*?"<>|]/.test(got.name), 'ファイルの名前に、題名と日付が入る：' + got.name);
  await page.waitForFunction(() => /まとめました/.test(document.getElementById('toast').textContent), null, { timeout: 5000 });
  ok(/^3件を、1つの zip にまとめました。1件は、まだ送れていないか、本文と合わないので、入れていません/.test(await toast(page)), '入れなかった数を知らせる：' + await toast(page));
  const dirs = [...new Set(names.filter((x) => x.includes('/')).map((x) => x.split('/')[0]))];
  ok(names[0] === '読んでください.txt' && names[1] === '記録の一覧.html' && names.length === 8 && dirs.length === 3 && dirs.every((x, i) => new RegExp(`^0${i + 1}_\\d{4}-\\d\\d-\\d\\d_${ns[i]}字$`).test(x)), '説明・一覧と、番号・日付・字数の付いたフォルダが入る：' + dirs.join(' '));
  ok(dirs.every((x, i) => f[`${x}/本文.txt`].equals(fileOf({ title, author: T.author, chapters: [[T.chapters[0][0], bodies[i]], T.chapters[1]] })) && f[`${x}/本文.txt.ots`].subarray(33, 65).equals(sha(f[`${x}/本文.txt`]))), 'どのフォルダの本文も、その日のもの。証明も合っている');
  ok(f[`${dirs[1]}/本文.txt.ots`].includes(Buffer.from('0588960d73d71901', 'hex')) && !f[`${dirs[2]}/本文.txt.ots`].includes(Buffer.from('0588960d73d71901', 'hex')), '確定したものの証明には、台帳の番号が入っている');
  const txt = f['読んでください.txt'].toString('utf8');
  ok(txt.startsWith('\ufeff') && txt.includes('作品：' + title + '\r\n') && txt.includes(`名前：${T.author}（書いた人が、自分で入れた名前です）`) && /・3日分・3件\r\n/.test(txt) && /確定した日時：\d{4}-\d\d-\d\d \d\d:\d\d ごろ/.test(txt) && /確定した日時：確定待ち/.test(txt), '説明に、題名・名前・記録の一覧と、確かめ方が書いてある');
  ok(seen.length + out.length === net0, 'まとめる間、どこにも送らない');
  // 一覧のページ：ほかの人が、つながっていない所で開いても読める
  const dir = fs.mkdtempSync(join(require('node:os').tmpdir(), 'book-')); fs.writeFileSync(join(dir, '記録の一覧.html'), f['記録の一覧.html']);
  for (const [w, h, mobile] of [[390, 780, true], [1100, 800, false]]) {
    const c = await browser.newContext({ viewport: { width: w, height: h }, isMobile: mobile, offline: true }); const q = await c.newPage(); const asked = [], bad = []; q.on('request', (r) => { if (!r.url().startsWith('file:')) asked.push(r.url()); }); q.on('pageerror', (e) => bad.push(e.message)); q.on('dialog', (x) => { bad.push('dialog'); x.dismiss(); });
    await q.goto('file://' + join(dir, '記録の一覧.html')); await q.waitForTimeout(150);
    const v = await q.evaluate(() => ({ over: document.documentElement.scrollWidth - innerWidth, rows: [...document.querySelectorAll('tbody tr')].map((r) => r.innerText.replace(/\s+/g, ' ')), h: document.querySelector('.who b').textContent, active: document.querySelectorAll('script, img, iframe, link').length, bars: [...document.querySelectorAll('.bar')].map((x) => Math.round(x.getBoundingClientRect().width)), text: document.body.innerText }));
    ok(v.over <= 0 && !v.active && !asked.length && !bad.length && v.h === title && v.rows.length === 3 && v.bars[0] < v.bars[1] && v.bars[1] < v.bars[2] && v.rows.every((r, i) => r.includes(num(ns[i]) + '字')) && /だれが書いたかの証明や、裁判での保証ではありません/.test(v.text), `一覧のページ（幅 ${w}）：はみ出さず、何も読み込まず、題名はただの文字として出る（${v.rows[1]}）`);
    if (!mobile) { await q.emulateMedia({ media: 'print' }); ok(await q.evaluate(() => document.documentElement.scrollWidth - innerWidth) <= 0, '印刷の形でも、はみ出さない'); }
    await c.close();
  }
  fs.rmSync(join(dir, '記録の一覧.html')); fs.rmdirSync(dir);
  // 本文を取っておいた所が、こわれていたとき
  await page.evaluate(async (id) => { const S = Tsuzuri.Store, k = (await S.care.named('dateproofText:' + id))[0], v = await S.get(k); const t = typeof v === 'string' ? v + '書きかえ' : Object.assign({}, v, { t: 'こわれた', text: 'こわれた', b: 'こわれた' }); await S.set(k, t); }, pid);
  const again = grab(page, () => press(page, top(page).locator('.btn-primary'))).catch(() => null); await page.waitForTimeout(1500);
  const say = await toast(page); const z = await Promise.race([again, page.waitForTimeout(3000).then(() => null)]);
  const left = z ? unzip(z.data) : {}; const fine = Object.keys(left).filter((x) => x.endsWith('本文.txt')).every((x) => left[x + '.ots'].subarray(33, 65).equals(sha(left[x])));
  ok(fine && /入れていません|書き出せる証拠が、まだありません/.test(say), '取っておいた本文がこわれていたら、その証拠は入れず、数を知らせる：' + say);
  await page.keyboard.press('Escape'); await page.waitForTimeout(250); ok(await page.locator('.dp-bars').count() === 0 && await page.locator('.dp-item').count() === 4, '閉じると、証拠の画面に戻る');
  ok(!errs.length && !csp.length, 'エラーなし・通信の決まり（CSP）に止められない ' + errs.concat(csp).join(' / '));
  await ctx.close();
}

// ───────────────────────── 1ファイル版 ─────────────────────────
async function file(browser) {
  console.log('1ファイル版（ファイルを直接開く）');
  const { ctx, page, errs, csp, R, seen } = await open(browser, PC, { url: DIST });
  await work(page, STORY);
  await start(page);
  ok(seen.length === 3 && seen.every((x) => x.body.length === 32), '残せる（送るのは、32バイトの記号だけ）');
  R.confirm(Math.floor(Date.now() / 1000)); await button(page, '確定したか、確かめる').click(); await page.waitForSelector('.dp-chip.is-done');
  const zip = await grab(page, () => page.locator('.dp-item .btn', { hasText: '書き出す' }).click()); const f = unzip(zip.data);
  ok(f['本文.txt'].equals(fileOf(STORY)) && f['本文.txt.ots'].subarray(33, 65).equals(sha(f['本文.txt'])), '確定して、合っている本文と証明を書き出せる');
  ok(!errs.length && !csp.length, 'エラーなし・通信の決まり（CSP）に止められない ' + errs.concat(csp).join(' / '));
  await ctx.close();
}

const ALL = { off, keep: async (b) => { await keep(b, 'スマートフォン', PHONE); await keep(b, 'パソコン', PC); }, auto, net, name, book: async (b) => { await book(b, 'スマートフォン', PHONE, '星の図書館'); await book(b, 'パソコン・記号の入った題名', PC, '灯/<img src=x onerror=alert(1)> & "夜"'); }, back, lock, look, file };
(async () => {
  const browser = await chromium.launch();
  try { for (const k of Object.keys(ALL)) if (!ONLY.length || ONLY.includes(k)) await ALL[k](browser); } catch (e) { ng++; console.log('  ✗ 途中で止まりました：' + e.stack); }
  await browser.close();
  console.log(ng ? 'うまくいかない所があります' : 'すべて成功'); process.exit(ng ? 1 : 0);
})();
