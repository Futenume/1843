// 創作ノート（「アイデア」の中のタブ）を、画面を動かして確かめる。
//   python3 -m http.server 8765 &   （リポジトリ直下で） のあとに  node tests/e2e-notes.js
//   E2E_ONLY=read,fix で、その組だけを動かす（off, read, fix, own, lore, proof, look, file）
// ・はじめはオフ。オンにするまで、読み取りの部品も本文も読まない。オフでも、自分で書ける
// ・オンにすると、人物・場所・世界の決まりが出る。言葉を押すと、書いてある文が出て、本文のその場所へ行ける（ルビがあっても・書き直したあとでも）
// ・まちがいを直せて、どれも元に戻せる。直したことは、開き直しても残る
// ・自分で書いたカードは、書いたその場で保存される。オフにしても消えない
// ・設定資料に入れられる。もう書いてあることは変えない
// ・オンの間だけ、見つけた名前を、添削の「同じ語の近い繰り返し」で指摘しない
// ・幅320pxのスマートフォンから横画面・パソコンまで、はみ出さない。読み込めないとき・長い本文・1ファイル版でも動く
const path = require('path'); const fs = require('fs');
const { chromium } = require('playwright');
const BASE = process.env.BASE_URL || 'http://127.0.0.1:8765/index.html';
const ONLY = (process.env.E2E_ONLY || '').split(',').filter(Boolean);
const PHONE = { viewport: { width: 390, height: 800 }, isMobile: true, hasTouch: true };
const A = '　リオは十七歳になったばかりの、栗色の髪の少年だ。瞳は深い緑色をしている。\n　薬師のマルタに弟子入りして、三年になる。\n「俺、もう一人で行けるよ」とリオは言った。\n「だめよ、リオ。黒の森には魔獣が出るの」\n　マルタは首を横に振った。リオはマルタの弟子だった。\n　リオは、甘い果物が好きだ。';
const B = '　｜黒《くろ》の森は、昼でも暗い。リオは黒の森へ入った。\n　この国では、魔法を使えるのは貴族だけだ。\n「お前、何をしている」\n　声をかけてきたのは、｜銀髪《ぎんぱつ》の騎士だった。\n「私は｜玄司《げんじ》。王立騎士団の団長だ」と玄司が言った。\n「俺はリオ。薬草を取りに来たんだ」\n　玄司は笑った。玄司の剣が、木もれ日に光る。\n　リオは肩の力を抜いた。';
const C = '　朝、マルタは鍋をかき混ぜていた。\n「おかえり、リオ」とマルタが言った。\n　リオは薬草の束を机に置いた。オルガが、それを見ている。';
let ng = 0;
const ok = (c, m) => { if (!c) ng++; console.log((c ? '  ✓ ' : '  ✗ ') + m); };

async function setup(browser, dev, o) {
  o = o || {};
  const ctx = await browser.newContext(Object.assign({ serviceWorkers: 'block', locale: 'ja-JP', timezoneId: 'Asia/Tokyo', acceptDownloads: true }, dev || PHONE));
  await ctx.addInitScript((t) => {
    if (!/^(http|file)/.test(location.protocol)) return;
    try {
      ['tourAutoStarted', 'tourOffered', 'renameNoticed', 'tipsOff'].forEach((k) => localStorage.setItem('tsuzuri.' + k, 'true'));
      localStorage.setItem('tsuzuri.tutorialVer', '4'); localStorage.setItem('tsuzuri.newsSeen', '"2999-01-01"');
      if (t && !localStorage.getItem('tsuzuri.settings')) localStorage.setItem('tsuzuri.settings', JSON.stringify({ theme: t }));
    } catch (e) { /* なし */ }
  }, o.theme);
  const got = []; await ctx.route((u) => /^https?:$/.test(u.protocol) && !/^(127\.0\.0\.1|localhost)$/.test(u.hostname), (r) => { if (!/fonts\.(googleapis|gstatic)\.com/.test(r.request().url())) got.push('外へ：' + r.request().url()); return r.abort(); });
  const page = await ctx.newPage(); const errs = []; page.on('pageerror', (e) => errs.push(e.message)); page.on('request', (r) => { if (/gather|jaread|ja-words|ja-names/.test(r.url())) got.push(r.url().replace(/^.*\/js\//, '')); });
  await page.goto(o.url || BASE); await started(page);
  await page.evaluate(async (chs) => {
    const S = Tsuzuri.Store; const p = S.newProject('緑の弟子'); p.chapters = chs.map((b, i) => ({ id: 'c' + (i + 1), title: '第' + (i + 1) + '話の題', body: b, memo: '', synopsis: '' })); S.normalize(p); await S.saveProject(p); await Tsuzuri.App.openProject(p.id, 'ideas');
  }, o.chapters || [A, B, C]);
  await page.waitForSelector('.idea-mode');
  return { ctx, page, errs, got };
}
const started = (page) => page.waitForFunction(() => window.Tsuzuri && Tsuzuri.App && Tsuzuri.App.openProject && !document.getElementById('boot') && (Tsuzuri.App.project || document.querySelector('.home-feedback')));
const tab = async (page, id) => { await page.locator(`.idea-mode .tab[data-tab="${id}"]`).click(); await page.waitForTimeout(60); };
const read = (page) => page.waitForFunction(() => Tsuzuri.Notes.fresh(Tsuzuri.App.project) && !/読んでいます|読み直して/.test((document.querySelector('.note-state') || {}).textContent || ''));
const turnOn = async (page) => { await page.getByRole('button', { name: 'オンにする' }).click(); await read(page); await page.waitForTimeout(60); };
const card = (page, name) => page.locator('.note-card').filter({ has: page.locator('.note-name', { hasText: new RegExp('^' + name) }) }).first();
const names = (page) => page.locator('.note-card.is-found .note-name').allTextContents();
const free = (page) => page.evaluate(() => JSON.parse(JSON.stringify(Tsuzuri.App.project.free || null)));
const toastText = (page) => page.evaluate(() => (document.getElementById('toast') || {}).textContent || '');
const undo = async (page) => { await page.locator('#toast.show .toast-action').click(); await page.waitForTimeout(80); };
const menu = async (page, c, label) => { await c.locator('.note-head .btn').last().click(); await page.locator('.popmenu .popmenu-item', { hasText: label }).first().click(); await page.waitForTimeout(80); };
const saved = (page) => page.evaluate(async () => { await Tsuzuri.App.saveNow(); });
const again = async (page) => { await saved(page); await page.reload(); await started(page); await page.waitForFunction(() => Tsuzuri.App.project); await page.evaluate(() => Tsuzuri.App.navigate('ideas')); await page.waitForSelector('.idea-mode'); };
const wide = (page) => page.evaluate(() => { const W = innerWidth; const bad = []; document.querySelectorAll('.ideas *, .modal *').forEach((e) => { const r = e.getBoundingClientRect(); if (r.width && r.right > W + 1 && !e.closest('.chips') && getComputedStyle(e).position !== 'fixed') bad.push(e.className + ' ' + Math.round(r.right)); }); return (document.documentElement.scrollWidth > W + 1 ? ['横に動く'] : []).concat(bad.slice(0, 4)); });

const T = {
  async off(browser) {
    console.log('■ はじめはオフ');
    const { ctx, page, errs, got } = await setup(browser); ok(await page.locator('.idea-mode .tab[data-tab="memo"].active').count() === 1, '「アイデア」を開くと、はじめはアイデア帳'); await tab(page, 'notes');
    const text = await page.locator('.note-bar').textContent(); ok(/本文から自動で書き出す/.test(text) && /オンにするまで、本文は読みません/.test(text) && /料金はかかりません/.test(text) && /見落としやまちがい/.test(text) && /同じ語の近い繰り返し/.test(text), '何をするのか・料金・まちがいがあること・添削とのつながりが、オンにする前に読める');
    await page.waitForTimeout(700); ok(!got.length, `オンにするまで、読み取りの部品を読み込まない（${got.join('、') || 'なし'}）`); ok(await free(page) === null, '開いただけでは、作品のデータを変えない');
    await page.getByRole('button', { name: '自分で書く' }).click(); const m = page.locator('.modal'); await m.locator('.field', { hasText: '見出し' }).locator('input').first().fill('門番の合言葉'); await m.locator('.note-text').fill('「月は」「まだ」'); await page.getByRole('button', { name: 'できた' }).click();
    ok(await card(page, '門番の合言葉').count() === 1, 'オフでも、自分で書ける'); ok((await free(page)).on === false && !got.length, '書いても、オフのまま');
    await page.getByRole('button', { name: 'オンにする' }).click(); await read(page); ok(got.length === 14 || got.length === 7, `オンにすると、部品を読み込む（${got.length}）`); ok(!got.some((x) => /外へ/.test(x)), '外へは何も送らない'); ok((await names(page)).includes('リオ'), '人物が出る');
    await page.locator('.note-card.is-found .note-v').first().click(); ok(await page.locator('.note-at').count() === 1, '言葉を押すと、書いてある文が出る');
    await page.locator('.note-switch').click(); ok(/オフにしました/.test(await toastText(page)), '押すとオフに戻り、残ることを知らせる'); ok(!(await names(page)).length && await card(page, '門番の合言葉').count() === 1, '自動の分は消え、自分で書いたものは残る');
    await page.getByRole('button', { name: 'オンにする' }).click(); await read(page); ok((await names(page)).includes('リオ') && await page.locator('.note-at').count() === 0, 'もう一度オンにすると、カードは閉じた形から'); await page.locator('.note-switch').click();
    await again(page); ok(await page.locator('.idea-mode .tab[data-tab="notes"].active').count() === 1, '次に開くと、前に見ていたタブ'); ok(await card(page, '門番の合言葉').count() === 1 && await page.getByRole('button', { name: 'オンにする' }).count() === 1, '開き直しても、オフのまま・書いたものもある');
    ok(!errs.length, 'エラーなし ' + errs.join(' / ')); await ctx.close();
  },
  async read(browser) {
    console.log('■ 書き出したものを見る・本文へ行く');
    const { ctx, page, errs } = await setup(browser); await tab(page, 'notes'); await turnOn(page);
    ok(/3話・[\d,]+字を読みました/.test(await page.locator('.note-state').textContent()), '何話・何字を読んだか'); const got = await names(page); ok(['リオ', 'マルタ', '玄司', '黒の森'].every((w) => got.includes(w)), got.join('、'));
    const rio = card(page, 'リオ'); const t = await rio.textContent(); ok(/十七歳/.test(t) && /栗色/.test(t) && /緑色/.test(t) && /マルタの弟子/.test(t) && /俺/.test(t), 'リオの年齢・髪・瞳・つながり・一人称'); ok(/第1〜3話/.test(t), '出てくる話');
    ok(await page.locator('.note-sec[data-type="world"]').getByText('魔法を使えるのは貴族だけだ').count() === 1, '世界の決まり');
    await rio.locator('.note-v', { hasText: '十七歳' }).click(); ok(/第1話/.test(await rio.locator('.note-at').textContent()) && await rio.locator('.note-mark').textContent() === '十七歳', '押すと、書いてある文と、その言葉の印');
    await rio.locator('.note-v', { hasText: '十七歳' }).click(); ok(await rio.locator('.note-at').count() === 0, 'もう一度押すと、閉じる');
    // ルビのある話でも、その場所へ
    const g = card(page, '玄司'); await g.locator('.note-v', { hasText: '銀髪' }).click(); await g.scrollIntoViewIfNeeded(); const top = await page.evaluate(() => document.querySelector('.view').scrollTop); await g.locator('.note-at').getByRole('button', { name: '本文で見る' }).first().click();
    await page.waitForSelector('.editor-input'); await page.waitForTimeout(300); const sel = () => page.evaluate(() => { const e = document.querySelector('.editor-input'); return e.value.slice(e.selectionStart, e.selectionEnd); }); ok(/｜銀髪《ぎんぱつ》の騎士だった/.test(await sel()), `本文のその文が選ばれる（${(await sel()).slice(0, 24)}）`); ok(await page.evaluate(() => Tsuzuri.App.currentChapter().id) === 'c2', '第2話が開く');
    await page.locator('.nav-item[data-route="ideas"]').click(); await page.waitForSelector('.note-list'); await read(page); await page.waitForTimeout(120); ok(Math.abs(await page.evaluate(() => document.querySelector('.view').scrollTop) - top) < 40, '戻ると、見ていた所'); ok(await card(page, '玄司').locator('.note-at').count() === 1, '開いていた項目も、開いたまま');
    // 前のほうに書き足して、場所がずれても、その文へ行ける。消した文は、そう知らせる
    await page.evaluate(() => { Tsuzuri.App.navigate('write', { id: 'c2' }); }); await page.waitForSelector('.editor-input'); await page.evaluate(() => { const e = document.querySelector('.editor-input'); e.setRangeText('　雨が降っていた。\n', 0, 0); e.dispatchEvent(new Event('input', { bubbles: true })); });
    await page.waitForTimeout(80); await page.evaluate(() => { Tsuzuri.Notes.read = ((f) => (...a) => (window.__hold ? new Promise(() => {}) : f(...a)))(Tsuzuri.Notes.read); window.__hold = true; Tsuzuri.App.navigate('ideas'); }); await page.waitForSelector('.note-list'); await card(page, '玄司').locator('.note-at').getByRole('button', { name: '本文で見る' }).first().click(); await page.waitForSelector('.editor-input'); await page.waitForTimeout(300); ok(/銀髪《ぎんぱつ》の騎士だった/.test(await sel()), '本文がずれていても、その文へ');
    await page.evaluate(() => { const e = document.querySelector('.editor-input'); const k = e.value.indexOf('　声をかけてきた'); e.setRangeText('', k, e.value.indexOf('\n', k) + 1); e.dispatchEvent(new Event('input', { bubbles: true })); }); await page.waitForTimeout(80); await page.evaluate(() => Tsuzuri.App.navigate('ideas')); await page.waitForSelector('.note-list'); await page.evaluate(() => { window.__hold = false; });
    await card(page, '玄司').locator('.note-at').getByRole('button', { name: '本文で見る' }).first().click(); ok(/もう本文にありません/.test(await toastText(page)), '消した文は、もう無いと知らせる'); await read(page); await page.waitForTimeout(100); ok(!/銀髪/.test(await card(page, '玄司').textContent()), '読み直すと、消した文の項目も消える');
    ok(!errs.length, 'エラーなし ' + errs.join(' / ')); await ctx.close();
  },
  async fix(browser) {
    console.log('■ まちがいを直す・元に戻す');
    const { ctx, page, errs } = await setup(browser); await tab(page, 'notes'); await turnOn(page); let c = card(page, 'リオ');
    await c.locator('.note-v', { hasText: '甘い果物' }).click(); await c.getByRole('button', { name: 'これはちがう' }).click(); ok(!/甘い果物/.test(await card(page, 'リオ').textContent()), '「これはちがう」で消える'); await undo(page); ok(/甘い果物/.test(await card(page, 'リオ').textContent()), '元に戻せる');
    await menu(page, card(page, '玄司'), 'これは名前ではない'); await read(page); await page.waitForTimeout(80); ok(!(await names(page)).includes('玄司') && (await free(page)).ignore.includes('玄司'), '「これは名前ではない」で、出なくなる'); await undo(page); await read(page); await page.waitForTimeout(80); ok((await names(page)).includes('玄司'), '元に戻せる');
    await menu(page, card(page, '黒の森'), '種類を変える'); await page.locator('.popmenu .popmenu-item', { hasText: '用語・アイテム' }).click(); await read(page); await page.waitForTimeout(80); ok(await page.locator('.note-sec[data-type="term"] .note-name', { hasText: '黒の森' }).count() === 1, '種類を変えられる'); await undo(page); await read(page); await page.waitForTimeout(80); ok(await page.locator('.note-sec[data-type="place"] .note-name', { hasText: '黒の森' }).count() === 1, '元に戻せる');
    await menu(page, card(page, '玄司'), 'ほかの人と同じにする'); await page.locator('.modal select').selectOption('マルタ'); await page.getByRole('button', { name: 'まとめる' }).click(); await read(page); await page.waitForTimeout(80); ok(!(await names(page)).includes('玄司') && /ほかの呼び方：.*玄司|玄司/.test(await card(page, 'マルタ').textContent()), '同じ人にまとめられる'); await undo(page); await read(page); await page.waitForTimeout(80); ok((await names(page)).includes('玄司'), '元に戻せる');
    await page.getByRole('button', { name: /まだ分からない言葉/ }).click(); const m = page.locator('.modal'); ok(await m.getByLabel('「オルガ」の種類').count() === 1, 'はっきりしない言葉が並ぶ'); await m.getByLabel('「オルガ」の種類').selectOption('character'); await page.getByRole('button', { name: '決める' }).click(); await read(page); await page.waitForTimeout(80); ok(await page.locator('.note-sec[data-type="character"]').getByText('オルガ', { exact: true }).count() === 1, '決めると、人物に入る');
    await again(page); await read(page); await page.waitForTimeout(80); ok(await page.locator('.note-sec[data-type="character"]').getByText('オルガ', { exact: true }).count() === 1, '開き直しても、決めたことは残る');
    await page.locator('.note-top .btn').last().click(); await page.locator('.popmenu .popmenu-item', { hasText: '直したこと（1）' }).click(); ok(/「オルガ」は「人物」/.test(await page.locator('.modal').textContent()), '直したことの一覧'); await page.locator('.modal').getByRole('button', { name: '取り消す' }).click(); ok(/まだ、何も直していません/.test(await page.locator('.modal').textContent()), '取り消せる'); await page.locator('.modal-footer .btn').click(); await read(page); ok(!Object.keys((await free(page)).kinds).length, 'データからも消える');
    ok(!(await page.locator('.note-search').isVisible()), 'カードが少ないうちは、探す欄を出さない'); await page.evaluate(() => { const t = Date.now(); ['歌', '料理', 'ことわざ'].forEach((w, i) => Tsuzuri.App.project.free.cards.push({ id: 'k' + i, group: w, title: w + 'のカード', reading: '', rows: [], body: '', from: '', color: '', pinned: false, createdAt: t, updatedAt: t })); Tsuzuri.App.touch(); Tsuzuri.App.navigate('home'); Tsuzuri.App.navigate('ideas'); }); await read(page);
    await page.locator('.note-search').fill('マルタ'); await page.waitForTimeout(60); ok((await names(page)).every((n) => ['リオ', 'マルタ'].includes(n)) && (await names(page)).length === 2, '探すと、その言葉のあるカードだけ'); await page.locator('.note-search').fill(''); await page.waitForTimeout(60); await page.locator('.note-tools .chip[data-type="place"]').click(); ok((await names(page)).join() === '黒の森', '種類で絞れる');
    await page.locator('.note-top .btn').last().click(); const [dl] = await Promise.all([page.waitForEvent('download'), page.locator('.popmenu .popmenu-item', { hasText: 'テキストで保存' }).click()]); const f = await dl.path(); const s = fs.readFileSync(f, 'utf8'); ok(s[0] === '\ufeff' && /\r\n/.test(s) && /■ リオ/.test(s) && /年齢：十七歳/.test(s), 'テキストで保存できる'); ok(/緑の弟子_創作ノート\.txt$/.test(dl.suggestedFilename()), dl.suggestedFilename());
    ok(!errs.length, 'エラーなし ' + errs.join(' / ')); await ctx.close();
  },
  async own(browser) {
    console.log('■ 自分で書く');
    const { ctx, page, errs } = await setup(browser); await tab(page, 'notes'); await turnOn(page); const m = page.locator('.modal'); const f = (l) => m.locator('.field').filter({ has: page.locator('.field-label', { hasText: new RegExp('^' + l) }) }).first();
    await page.getByRole('button', { name: '自分で書く' }).click(); await page.waitForTimeout(80); await page.getByRole('button', { name: 'できた' }).click(); ok(await page.locator('.note-card.is-own').count() === 0 && !((await free(page)).cards.length), '何も書かなければ、カードはできない');
    await page.getByRole('button', { name: '自分で書く' }).click(); await f('見出し').locator('input').fill('星見の歌'); await f('種類').locator('select').selectOption({ label: '新しい種類を作る…' }); await m.getByPlaceholder('例：魔法の詠唱').fill('歌'); await m.getByRole('button', { name: '項目を足す' }).click(); await m.locator('.kv-row input').nth(0).fill('作った人'); await m.locator('.kv-row input').nth(1).fill('オルガ'); await m.locator('.note-text').fill('一番星よ、まだ早い。\n二番星よ、もう遅い。');
    await saved(page); await page.reload(); await started(page); await page.waitForFunction(() => Tsuzuri.App.project); const kept = (await free(page)).cards[0]; ok(kept && kept.title === '星見の歌' && kept.group === '歌' && kept.rows[0].v === 'オルガ' && /二番星/.test(kept.body), '「できた」を押す前に閉じても、書いたものは残る');
    await page.evaluate(() => Tsuzuri.App.navigate('ideas')); await page.waitForSelector('.note-list'); await read(page); let c = card(page, '星見の歌'); ok(/作った人/.test(await c.textContent()) && await page.locator('.note-h', { hasText: '歌' }).count() === 1, '新しい種類の見出しで並ぶ');
    await c.getByRole('button', { name: '直す', exact: true }).click(); await f('見出し').locator('input').fill('星見の子守歌'); await page.getByRole('button', { name: 'できた' }).click(); c = card(page, '星見の子守歌'); ok(await c.count() === 1, '直せる'); ok(await page.evaluate(() => (document.activeElement.closest('.note-card') || {}).textContent || '').then((t) => /星見の子守歌/.test(t)), '閉じると、そのカードに戻る');
    await menu(page, c, '消す'); await page.locator('.modal').getByRole('button', { name: '消す' }).click(); ok(await card(page, '星見の子守歌').count() === 0, '消せる'); await undo(page); ok(await card(page, '星見の子守歌').count() === 1, '元に戻せる');
    // 本文から見つかった人に、書き足す
    await card(page, 'リオ').getByRole('button', { name: '書き足す' }).click(); ok(/リオ.*書き足す/.test(await m.locator('h2').textContent()), '書き足す画面'); ok(await m.locator('.kv-row input').evaluateAll((l) => l.map((x) => x.value)).then((v) => v.includes('年齢') && v.includes('十七歳')), '本文から見つかったことが、はじめに入っている'); await m.locator('.note-text').fill('本当は王の子。'); await page.getByRole('button', { name: 'できた' }).click();
    c = card(page, 'リオ'); ok(/自分で書いた/.test(await c.textContent()) && await page.locator('.note-card.is-found .note-name', { hasText: /^リオ$/ }).count() === 0, 'リオのカードは1枚のまま');
    await page.evaluate(() => { Tsuzuri.App.project.chapters[2].body += '\n　リオは泳ぐのが苦手だ。'; Tsuzuri.App.touch(); Tsuzuri.App.navigate('home'); Tsuzuri.App.navigate('ideas'); }); await read(page); await page.waitForTimeout(100); await card(page, 'リオ').locator('.note-auto > summary').click(); ok(/まだ書いていないもの 1/.test(await card(page, 'リオ').textContent()), '本文に書き足したことを知らせる'); await card(page, 'リオ').getByRole('button', { name: 'まだ書いていないものを足す' }).click(); ok(/泳ぐ/.test(await card(page, 'リオ').locator('.note-rows').first().textContent()), '押すと、足せる');
    await page.locator('.note-switch').click(); ok(await page.locator('.note-card.is-own').count() === 2, 'オフにしても、書いた2枚は残る');
    ok(!errs.length, 'エラーなし ' + errs.join(' / ')); await ctx.close();
  },
  async lore(browser) {
    console.log('■ 設定資料に入れる');
    const { ctx, page, errs } = await setup(browser); await tab(page, 'notes'); await turnOn(page); const m = page.locator('.modal'); const lore = (n) => page.evaluate((w) => { const e = Tsuzuri.App.project.entries.find((x) => x.name === w); return e ? JSON.parse(JSON.stringify(e)) : null; }, n);
    await card(page, 'マルタ').getByRole('button', { name: '設定資料に入れる' }).click(); await page.getByRole('button', { name: '入れる', exact: true }).click(); const a = await lore('マルタ'); ok(a && a.type === 'character' && a.fields.role === '薬師', 'マルタを、人物に入れる'); await page.waitForTimeout(80); await read(page); ok(/設定資料にあり/.test(await card(page, 'マルタ').textContent()), '「設定資料にあり」と出る');
    await card(page, 'リオ').getByRole('button', { name: '設定資料に入れる' }).click(); const picks = await m.locator('.note-pick').allTextContents(); ok(picks.some((t) => /年齢17/.test(t.replace(/\s/g, ''))), `年齢は数で入る（${picks.join('｜')}）`); await page.getByRole('button', { name: '入れる', exact: true }).click(); const r = await lore('リオ'); ok(r.fields.age === '17' && /栗色/.test(r.fields.hair) && /緑/.test(r.fields.eyes) && r.fields.firstPerson === '俺', 'リオの年齢・髪・瞳・一人称'); ok(r.relations.length === 1 && r.relations[0].targetId === a.id, 'マルタとの関係は、相関図の線になる');
    // もう書いてあることは、変えない
    await page.evaluate(() => { const e = Tsuzuri.App.project.entries.find((x) => x.name === 'リオ'); e.fields.hair = '金'; e.fields.eyes = ''; e.fields.personality = 'がんこ'; Tsuzuri.App.touch(); }); await card(page, 'リオ').getByRole('button', { name: '設定資料に足す' }).click(); ok(/設定資料は「金」です（変えません）/.test(await m.textContent()), 'ちがうことが書いてあれば、変えないと知らせる'); await page.getByRole('button', { name: '足す', exact: true }).click(); let e = await lore('リオ'); ok(e.fields.hair === '金' && /緑/.test(e.fields.eyes) && /^がんこ\n好き：甘い果物$/.test(e.fields.personality), '空いている欄だけに入れ、長い文の欄には書き足す'); await undo(page); e = await lore('リオ'); ok(e.fields.eyes === '' && e.fields.personality === 'がんこ' && e.relations.length === 1, '元に戻せる');
    await page.locator('.note-world .note-qb').first().click(); await page.locator('.note-world').getByRole('button', { name: '設定資料に入れる' }).click(); await page.locator('.popmenu .popmenu-item', { hasText: '魔法' }).first().click(); ok(await page.evaluate(() => /貴族だけだ/.test(Tsuzuri.App.project.rules.bible.magic)), '世界の決まりを、世界観ルールの設定メモへ'); await undo(page); ok(await page.evaluate(() => !Tsuzuri.App.project.rules.bible.magic), '元に戻せる');
    await card(page, '黒の森').locator('.note-head .btn').last().click(); await page.locator('.popmenu .popmenu-item', { hasText: '設定資料に入れる' }).click(); await page.getByRole('button', { name: '入れる', exact: true }).click(); ok((await lore('黒の森') || {}).type === 'place', '場所も入れられる'); await page.locator('#toast.show .toast-action').click(); await page.waitForSelector('.view-lore, .lore-tabs'); ok(await page.evaluate(() => Tsuzuri.App.route === 'lore'), '「開く」で、設定資料が開く');
    await page.evaluate(() => Tsuzuri.Store.normalize(Tsuzuri.App.project)); ok(await page.evaluate(() => Tsuzuri.App.project.entries.length) === 3, '入れたものは、3つだけ');
    ok(!errs.length, 'エラーなし ' + errs.join(' / ')); await ctx.close();
  },
  async proof(browser) {
    console.log('■ 添削とのつながり・執筆の「資料」');
    const text = '　ヴァレンティンは窓を開けた。ヴァレンティンの髪は銀色で、その髪を朝の風がゆらした。\n「おはよう、ヴァレンティンさん」\n　広場では、果物の屋台が並んでいた。果物の甘いにおいがする。\n　ヴァレンティンは騎士団長だ。ヴァレンティンが剣を抜くと、みんなが黙った。\n';
    const { ctx, page, errs, got } = await setup(browser, PHONE, { chapters: [text] }); const hits = () => page.evaluate(() => Tsuzuri.Views.write.state().issues.filter((x) => x.ruleId === 'word-repeat').map((x) => x.text).join('、')); const others = () => page.evaluate(() => Tsuzuri.Views.write.state().issues.filter((x) => x.ruleId !== 'word-repeat').map((x) => x.ruleId + x.start).join());
    await page.evaluate(() => Tsuzuri.App.navigate('write')); await page.waitForSelector('.editor-input'); await page.waitForTimeout(900); ok(await hits() === 'ヴァレンティン、果物、ヴァレンティン' && !got.length, `オフなら、いままでと同じ（${await hits()}）`); const rest = await others();
    await page.evaluate(() => { Tsuzuri.Notes.data(Tsuzuri.App.project).on = true; Tsuzuri.App.navigate('home'); Tsuzuri.App.navigate('write'); }); await page.waitForFunction(() => Tsuzuri.Notes.ready() && Tsuzuri.Views.write.state().issues.filter((x) => x.ruleId === 'word-repeat').length === 1, null, { timeout: 15000 }).catch(() => {}); ok(await hits() === '果物', `オンにすると、名前は指摘しない。ふつうの言葉は指摘する（${await hits()}）`); ok(await others() === rest, 'ほかの指摘は、変わらない');
    await page.locator('.editor-input').click(); await page.keyboard.press('Control+End'); await page.keyboard.type('　カッサンドラが来た。カッサンドラは、カッサンドラさんと呼ばれると怒る。'); await page.waitForTimeout(1000); ok(await hits() === '果物', `いま書いた名前も、指摘しない（${await hits()}）`);
    await page.evaluate(() => Tsuzuri.Views.write.onSettingsChanged()); await page.waitForTimeout(150); ok(await hits() === '果物', `設定を変えて、確かめ直しても同じ（${await hits()}）`);
    await page.evaluate(() => Tsuzuri.App.navigate('ideas', { tab: 'notes' })); await read(page); await page.evaluate(() => { const f = Tsuzuri.App.project.free; f.cards.push({ id: 'k1', group: '合言葉', title: '門の合言葉', reading: '', rows: [], body: '月は、まだ。', from: '', color: '', pinned: false, createdAt: 1, updatedAt: 1 }); Tsuzuri.App.touch(); Tsuzuri.App.navigate('write'); }); await page.waitForSelector('.editor-input'); await page.locator('.editor-toolbar button[title="添削パネルを表示/隠す"]').click(); await page.locator('.panel-tabs .tab[data-tab="ref"]').click(); await page.locator('.note-box > summary').click(); const box = page.locator('.note-box'); ok(/ヴァレンティン/.test(await box.textContent()) && /門の合言葉/.test(await box.textContent()), '執筆の「資料」にも、創作ノートが出る');
    const n0 = await page.evaluate(() => Tsuzuri.Views.write.getText().length); await box.locator('.ref-item', { hasText: '門の合言葉' }).locator('summary').click(); await box.locator('.ref-item', { hasText: '門の合言葉' }).getByRole('button', { name: '本文に挿入' }).click(); await page.waitForTimeout(100); ok(await page.evaluate(() => Tsuzuri.Views.write.getText().length) === n0 + 5, '本文に入れられる');
    await page.evaluate(() => { if (document.querySelector('.write-layout.hide-panel')) document.querySelector('.editor-toolbar button[title="添削パネルを表示/隠す"]').click(); }); await page.waitForTimeout(100); await page.evaluate(() => { document.querySelectorAll('.note-box, .note-box .ref-item').forEach((d) => { d.open = true; }); }); await page.locator('.note-box .ref-item', { hasText: 'ヴァレンティン' }).first().getByRole('button', { name: '開く' }).click(); await page.waitForSelector('.note-list'); await read(page); ok(await page.locator('.note-search').inputValue() === 'ヴァレンティン' && (await names(page)).join() === 'ヴァレンティン', '「開く」で、創作ノートのその人が出る');
    await page.locator('.note-switch').click(); await page.evaluate(() => Tsuzuri.App.navigate('write')); await page.waitForSelector('.editor-input'); await page.waitForTimeout(700); ok(/ヴァレンティン/.test(await hits()), 'オフに戻すと、いままでどおり指摘する');
    ok(!errs.length, 'エラーなし ' + errs.join(' / ')); await ctx.close();
  },
  async look(browser) {
    console.log('■ 見た目・読み込めないとき・長い本文・使い方の練習');
    for (const [n, d, th] of [['幅320', { viewport: { width: 320, height: 640 }, isMobile: true, hasTouch: true }, 'light'], ['幅360・暗い色', { viewport: { width: 360, height: 780 }, isMobile: true, hasTouch: true }, 'dark'], ['横画面', { viewport: { width: 780, height: 360 }, isMobile: true, hasTouch: true }, 'sepia'], ['タブレット', { viewport: { width: 820, height: 1100 }, hasTouch: true }, 'light'], ['パソコン', { viewport: { width: 1280, height: 800 } }, 'dark']]) {
      const { ctx, page, errs } = await setup(browser, d, { theme: th }); await tab(page, 'notes'); const bad = await wide(page); await turnOn(page); const b2 = await wide(page); await card(page, 'リオ').locator('.note-v').first().click(); await page.locator('.note-world .note-qb').first().click(); const b3 = await wide(page); await page.getByRole('button', { name: '自分で書く' }).click(); await page.waitForTimeout(250); const b4 = await wide(page); await page.getByRole('button', { name: 'できた' }).click(); await page.getByRole('button', { name: /まだ分からない言葉/ }).click(); await page.waitForTimeout(250); const b5 = await wide(page); await page.locator('.modal-footer .btn').first().click(); await card(page, 'リオ').getByRole('button', { name: '設定資料に入れる' }).click(); await page.waitForTimeout(250); const b6 = await wide(page); const all = bad.concat(b2, b3, b4, b5, b6); ok(!all.length, `${n}：はみ出さない ${all.join(' / ')}`); await page.locator('.modal-footer .btn').first().click(); await page.waitForTimeout(120);
      const low = await page.evaluate(() => { const rgb = (s) => (s.match(/[\d.]+/g) || []).map(Number); const lum = (c) => { const f = c.slice(0, 3).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * f[0] + 0.7152 * f[1] + 0.0722 * f[2]; }; const back = (e) => { for (let x = e; x; x = x.parentElement) { const c = rgb(getComputedStyle(x).backgroundColor); if (c.length && (c[3] == null || c[3] > 0.9)) return c; } return [255, 255, 255]; }; const bad2 = []; document.querySelectorAll('.note-bar *, .note-card *, .note-tools *').forEach((e) => { if (![...e.childNodes].some((c) => c.nodeType === 3 && c.textContent.trim()) || !e.getClientRects().length) return; const s = getComputedStyle(e); const a = lum(rgb(s.color)); const b = lum(back(e)); const r = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05); if (r < 4.5) bad2.push(`${e.className || e.tagName} ${e.textContent.slice(0, 8)} ${r.toFixed(1)}`); }); return bad2.slice(0, 5); }); ok(!low.length, `${n}：字の濃さは4.5:1より上 ${low.join(' / ')}`);
      if (d.hasTouch) { const small = await page.evaluate(() => [...document.querySelectorAll('.note-bar button, .note-tools button, .note-card button')].filter((e) => e.getClientRects().length).map((e) => [e.textContent.trim().slice(0, 8) || e.title, Math.round(e.getBoundingClientRect().height)]).filter(([t, h]) => h < 40 && !/設定資料にあり/.test(t)).slice(0, 5)); ok(!small.length, `${n}：押す所は、指で押せる大きさ ${JSON.stringify(small)}`); }
      ok(!errs.length, `${n}：エラーなし ` + errs.join(' / ')); await ctx.close();
    }
    { // 部品を読み込めない（つながらない）とき
      const { ctx, page } = await setup(browser); await ctx.route(/js\/gather\.js/, (r) => (globalThis.__cut === false ? r.continue() : r.abort())); globalThis.__cut = true; await tab(page, 'notes'); await page.getByRole('button', { name: 'オンにする' }).click(); await page.waitForFunction(() => /読み込めませんでした/.test(document.querySelector('.note-state').textContent)); ok(true, '読み込めないときは、そう知らせる'); globalThis.__cut = false; await page.getByRole('button', { name: 'もう一度' }).click(); const good = await read(page).then(() => true, () => false); ok(good && (await names(page)).includes('リオ'), '「もう一度」で、読み込める'); await ctx.close();
    }
    { // 長い本文：読んでいる間も動き、画面を離れてもよい
      const { ctx, page, errs } = await setup(browser, PHONE, { chapters: Array.from({ length: 60 }, (_, i) => ([A, B, C][i % 3] + '\n').repeat(12)) }); await tab(page, 'notes'); await page.getByRole('button', { name: 'オンにする' }).click(); await page.waitForTimeout(150); await page.getByRole('button', { name: '自分で書く' }).click(); await page.locator('.modal .note-text').fill('読んでいる間に書く'); await read(page); ok(await page.locator('.modal .note-text').inputValue() === '読んでいる間に書く', '読み終わっても、書いている途中の字は消えない'); await page.getByRole('button', { name: 'できた' }).click(); ok(await page.locator('.note-card.is-own').count() === 1 && (await names(page)).includes('リオ'), '60話でも出る');
      await page.evaluate(() => { Tsuzuri.App.project.chapters[0].body += '\n　雨だ。'; Tsuzuri.App.navigate('home'); Tsuzuri.App.navigate('ideas'); }); await page.waitForTimeout(60); await page.evaluate(() => Tsuzuri.App.navigate('home')); await page.waitForTimeout(400); ok(await page.evaluate(() => Tsuzuri.Notes.progress(Tsuzuri.App.project)) === null, '画面を離れると、読むのをやめる'); ok(!errs.length, 'エラーなし ' + errs.join(' / ')); await ctx.close();
    }
    { // 前に創作ノートを開いていても、「使い方」の練習は、アイデア帳から始まる
      const { ctx, page, errs } = await setup(browser); await tab(page, 'notes'); await page.evaluate(() => Tsuzuri.Tour.start('ideas')); await page.waitForTimeout(1200); await page.evaluate(() => Tsuzuri.App.navigate('ideas')); await page.waitForTimeout(200); ok(await page.locator('.quick-add textarea').count() === 1, '練習の間は、アイデア帳が開く'); ok(!errs.length, 'エラーなし ' + errs.join(' / ')); await ctx.close();
    }
  },
  async file(browser) {
    console.log('■ 1ファイル版（インターネットなしで開く、dist/tsuzuri.html）');
    const f = path.join(__dirname, '..', 'dist', 'tsuzuri.html'); const { ctx, page, errs, got } = await setup(browser, PHONE, { url: 'file://' + f }); await tab(page, 'notes'); ok(await page.evaluate(() => !Tsuzuri.Notes.ready()), 'オンにするまで、部品は動かない'); await turnOn(page); ok((await names(page)).includes('リオ') && (await names(page)).includes('黒の森'), (await names(page)).join('、')); ok(!got.length, '外から何も取り寄せない'); ok(!errs.length, 'エラーなし ' + errs.join(' / ')); await ctx.close();
  },
};

(async () => {
  const browser = await chromium.launch();
  for (const k of Object.keys(T)) { if (ONLY.length && !ONLY.includes(k)) continue; try { await T[k](browser); } catch (e) { ng++; console.log('  ✗ 途中で止まった：' + (e.stack || e.message).split('\n').slice(0, 6).join('\n    ')); } }
  await browser.close();
  console.log(ng ? `\n${ng} 件うまくいきませんでした` : '\nすべて通りました'); process.exit(ng ? 1 : 0);
})();
