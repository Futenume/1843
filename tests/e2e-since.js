// 設定の「何話から」（話の途中で変わること）
//   python3 -m http.server 8765 &   （リポジトリ直下で） のあとに  node tests/e2e-since.js
//   E2E_ONLY=form,check,list,phone で、その組だけを動かす
// ・設定資料の「話の途中で変わること」で、欄・話・内容を決められる
// ・食い違いチェックが、その話の時点の設定とくらべる
// ・話を並べ替えても、ずれない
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
  const errs = [];
  const page = await ctx.newPage(); page.setDefaultTimeout(15000);
  page.on('pageerror', (e) => errs.push(e.message));
  await page.goto(BASE);
  await page.waitForFunction(() => window.Tsuzuri && Tsuzuri.App && Tsuzuri.App.openProject && !document.getElementById('boot'));
  return { ctx, page, errs };
}

/** 人物1人・話10個の作品を作って、設定資料で開く */
async function work(page) {
  const id = await page.evaluate(async () => {
    const p = Tsuzuri.Store.newProject('何話からの試し');
    for (let i = 0; i < 10; i++) {
      if (i) p.chapters.push({ id: 'ch' + (i + 1), title: '第' + (i + 1) + '話のなまえ', body: '' });
      else { p.chapters[0].id = 'ch1'; p.chapters[0].title = '第1話のなまえ'; }
    }
    p.entries.push({ id: 'rio', type: 'character', name: 'リオ・アルベイン', aliases: ['リオ'], fields: { hair: '黒髪', gender: '男' }, custom: [], relations: [] });
    Tsuzuri.Store.normalize(p); await Tsuzuri.Store.saveProject(p); await Tsuzuri.App.openProject(p.id, 'lore');
    return p.id;
  });
  await page.waitForTimeout(250);
  return id;
}
const entry = (page) => page.evaluate(() => (Tsuzuri.App.project.entries || []).find((e) => e.id === 'rio'));

async function main() {
  const browser = await chromium.launch();
  const run = (n) => !ONLY.length || ONLY.includes(n);

  if (run('form')) {
    console.log('■ 設定の画面で、「何話から」を足せる');
    const { ctx, page, errs } = await open(browser, PC);
    await work(page);
    await page.locator('.entry-item').first().click().catch(() => {});
    await page.waitForSelector('.since-box', { timeout: 15000 });
    ok(await page.locator('h3.form-section', { hasText: '話の途中で変わること' }).count() > 0, '「話の途中で変わること」の見出しがある');
    ok((await page.locator('.since-box').innerText()).includes('第1話からの内容'),
      '上の欄の内容が第1話からだと、書いてある');
    await page.locator('.since-box button', { hasText: '「何話から」を足す' }).click();
    await page.waitForSelector('.since-row');
    ok(await page.locator('.since-row').count() === 1, '行が1つできる');
    const sels = page.locator('.since-row select');
    ok(await sels.count() === 2, '「変わる欄」と「どの話から」の2つを選べる');
    await sels.nth(0).selectOption('hair');
    await sels.nth(1).selectOption('ch4');
    await page.locator('.since-row .since-text input').fill('銀髪');
    await page.locator('.since-row .since-text input').blur();
    await page.waitForTimeout(400);
    const e = await entry(page);
    ok(e.since && e.since.length === 1, '作品に書きとめられる');
    ok(e.since && e.since[0].field === 'hair' && e.since[0].ch === 'ch4' && e.since[0].text === '銀髪',
      '欄・話・内容が、そのとおりに入る：' + JSON.stringify(e.since && e.since[0]));
    ok(e.fields.hair === '黒髪', 'もとの欄は、そのまま（第1話からの内容）');
    // 欄のとなりに印が出る
    await page.evaluate(() => Tsuzuri.App.navigate('lore', { id: 'rio' }));
    await page.waitForSelector('.since-note');
    ok((await page.locator('.since-note').first().innerText()).includes('第4話から「銀髪」'),
      '欄の下に「第4話から「銀髪」」と出る');
    // 消せる
    await page.locator('.since-row button[title="この行を消す"]').click();
    await page.waitForTimeout(300);
    const e2 = await entry(page);
    ok(!e2.since || !e2.since.length, '行を消せる');
    ok(!errs.length, 'エラーなし' + (errs.length ? '：' + errs[0] : ''));
    await ctx.close();
  }

  if (run('check')) {
    console.log('■ 食い違いチェックが、その話の時点の設定とくらべる');
    const { ctx, page, errs } = await open(browser, PC);
    await work(page);
    await page.evaluate(() => Tsuzuri.Cross.load()); // 比べる部品は、使うときに読み込む
    const r = await page.evaluate(() => {
      const p = Tsuzuri.App.project; const e = p.entries.find((x) => x.id === 'rio');
      Tsuzuri.Since.add(e, { field: 'hair', ch: 'ch4', text: '銀髪' });
      const K = Tsuzuri.CrossCheck.compile(p);
      const hit = (no, t) => Tsuzuri.Consistency.check(t, { entries: p.entries, rules: p.rules, chapterNo: no, narrator: 'auto', enabled: {}, cross: { K } }).issues.length;
      const T = 'リオの銀色の髪が、風に揺れた。'; const B = 'リオの黒い髪が、風に揺れた。';
      return { t1: hit(1, T), t5: hit(5, T), b1: hit(1, B), b5: hit(5, B),
        items: K.items.filter((it) => it.field === 'hair').map((it) => [it.text, it.from || 0, it.until || 0]) };
    });
    ok(r.t1 > 0, '第1話の「銀色の髪」は、知らせる（まだ黒髪）');
    ok(r.t5 === 0, '第5話の「銀色の髪」は、知らせない（銀髪になった）');
    ok(r.b1 === 0, '第1話の「黒い髪」は、知らせない');
    ok(r.b5 > 0, '第5話の「黒い髪」は、知らせる（前の設定）');
    ok(JSON.stringify(r.items) === JSON.stringify([['黒髪', 0, 4], ['銀髪', 4, 0]]),
      '比べる形が、話の区切りで分かれる：' + JSON.stringify(r.items));
    // 話を並べ替えても、ずれない
    const r2 = await page.evaluate(() => {
      const p = Tsuzuri.App.project;
      const c = p.chapters.splice(3, 1)[0]; p.chapters.unshift(c); // 第4話を、いちばん前へ
      const K = Tsuzuri.CrossCheck.compile(p);
      const hit = (no, t) => Tsuzuri.Consistency.check(t, { entries: p.entries, rules: p.rules, chapterNo: no, narrator: 'auto', enabled: {}, cross: { K } }).issues.length;
      return { t1: hit(1, 'リオの銀色の髪が、風に揺れた。'), b2: hit(2, 'リオの黒い髪が、風に揺れた。') };
    });
    ok(r2.t1 === 0, '並べ替えたあと：その話（いまの第1話）からは、銀髪');
    ok(r2.b2 > 0, '並べ替えたあと：そのあとの話では、黒髪が前の設定になる');
    ok(!errs.length, 'エラーなし' + (errs.length ? '：' + errs[0] : ''));
    await ctx.close();
  }

  if (run('list')) {
    console.log('■ 食い違いの一覧に、どの話の分かを出す');
    const { ctx, page, errs } = await open(browser, PC);
    await work(page);
    await page.evaluate(async () => {
      const p = Tsuzuri.App.project; const e = p.entries.find((x) => x.id === 'rio');
      Tsuzuri.Since.add(e, { field: 'hair', ch: 'ch4', text: '銀髪' });
      p.chapters[0].body = 'リオの銀色の髪が、風に揺れた。\nリオは、王都へ歩き出した。';
      p.chapters[4].body = 'リオの銀色の髪が、風に揺れた。';
      await Tsuzuri.Store.saveProject(p);
      Tsuzuri.App.navigate('lore', { tab: 'check' });
    });
    await page.waitForSelector('.cross-row', { timeout: 30000 }).catch(() => {});
    await page.waitForTimeout(1200);
    const marks = await page.locator('.cross-row .since-mark').allInnerTexts();
    ok(marks.some((t) => /第1話〜第3話|第4話から/.test(t)), 'どの話の設定かを出す：' + JSON.stringify(marks));
    ok(!errs.length, 'エラーなし' + (errs.length ? '：' + errs[0] : ''));
    await ctx.close();
  }

  if (run('phone')) {
    console.log('■ スマホでも使える');
    const { ctx, page, errs } = await open(browser, PHONE);
    await work(page);
    await page.locator('.entry-item').first().click().catch(() => {});
    await page.waitForSelector('.since-box');
    await page.locator('.since-box button', { hasText: '「何話から」を足す' }).scrollIntoViewIfNeeded();
    await page.locator('.since-box button', { hasText: '「何話から」を足す' }).click();
    await page.waitForSelector('.since-row');
    const over = await page.evaluate(() => {
      const out = [];
      document.querySelectorAll('.since-row, .since-row select, .since-row input, .since-row .btn').forEach((el) => {
        const r = el.getBoundingClientRect();
        if (r.width && (r.left < -1 || r.right > window.innerWidth + 1)) out.push(el.className + ' ' + Math.round(r.left) + '〜' + Math.round(r.right));
      });
      return out;
    });
    ok(!over.length, '横にはみ出さない' + (over.length ? '：' + over[0] : ''));
    const sel = await page.locator('.since-row select').first().boundingBox();
    ok(sel && sel.height >= 40, '押す所の高さが 40px 以上（' + (sel ? Math.round(sel.height) : 0) + 'px）');
    const del = await page.locator('.since-row button[title="この行を消す"]').boundingBox();
    ok(del && del.height >= 44, '消すボタンが 44px 以上（' + (del ? Math.round(del.height) : 0) + 'px）');
    ok(!errs.length, 'エラーなし' + (errs.length ? '：' + errs[0] : ''));
    await ctx.close();
  }

  await browser.close();
  console.log(ng ? '\n✗ ' + ng + ' 件' : '\n✓ すべて通りました');
  process.exit(ng ? 1 : 0);
}
main().catch((e) => { console.error(e); process.exit(1); });
