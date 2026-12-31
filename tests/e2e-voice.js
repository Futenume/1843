// 読み上げ（台詞を人物ごとの声で読む）を、画面を動かして確かめる。
//   python3 -m http.server 8765 &   （リポジトリ直下で） のあとに  node tests/e2e-voice.js
//   E2E_ONLY=cast,fix で、その組だけを動かす（cast, fix, one, set, phone）
// ・台詞は人物ごとの声、地の文は落ち着いた声、だれの台詞か分からないものは共通の声で読む
// ・いま読んでいる人の名前が帯に出て、「ちがう人」で直せる。直した分は、開き直しても残る
// ・「ひとつの声」に切り替えると、前のとおり同じ声で読む
// ・「声の割りあて」で、人物ごとの高さ・速さ・声を選べる。「ためす」で聞ける
// 端末の声は出せないので、speechSynthesis をまねたもので「どんな声で読んだか」を数える
const { chromium } = require('playwright');
const BASE = process.env.BASE_URL || 'http://127.0.0.1:8765/index.html';
const ONLY = (process.env.E2E_ONLY || '').split(',').filter(Boolean);
const PHONE = { viewport: { width: 390, height: 800 }, isMobile: true, hasTouch: true };
const PC = { viewport: { width: 1280, height: 900 } };
let ng = 0;
const ok = (c, m) => { if (!c) ng++; console.log((c ? '  ✓ ' : '  ✗ ') + m); };
const run = (name) => !ONLY.length || ONLY.includes(name);

// 本文：話し手がはっきり分かるもの・分からないものを混ぜる
const BODY = [
  '　太郎は窓の外を見た。',
  '「おはよう、花子」',
  '　花子は振り返った。「おはよう。今日は早いのね」',
  '「……うん」と太郎は小さく答えた。',
  '　どこかで、だれかが笑った。',
  '「だれかいるの」',
  '　返事はなかった。',
].join('\n');

const started = (page) => page.waitForFunction(() => window.Tsuzuri && Tsuzuri.App && Tsuzuri.App.openProject && !document.getElementById('boot') && (Tsuzuri.App.project || document.querySelector('.home-feedback')));

async function setup(browser, dev) {
  const ctx = await browser.newContext(Object.assign({ serviceWorkers: 'block', locale: 'ja-JP', timezoneId: 'Asia/Tokyo' }, dev || PC));
  await ctx.addInitScript(() => {
    if (!/^(http|file)/.test(location.protocol)) return;
    try {
      ['tourAutoStarted', 'tourOffered', 'renameNoticed', 'tipsOff'].forEach((k) => localStorage.setItem('tsuzuri.' + k, 'true'));
      localStorage.setItem('tsuzuri.tutorialVer', '4'); localStorage.setItem('tsuzuri.newsSeen', '"2999-01-01"');
    } catch (e) { /* なし */ }
  });
  // 端末の読み上げのまね（どんな声で読んだかを覚える。本物の音は出さない）
  // 読み終わりは、テストから window.__sp.end() で進める（画面が動いている途中で押さずにすむように）
  await ctx.addInitScript(() => {
    const V = window.__sp = { said: [], cur: null, paused: false, voices: [{ name: 'ja-A', lang: 'ja-JP', localService: true, default: true }, { name: 'ja-B', lang: 'ja-JP', localService: true }] };
    class U extends EventTarget {
      constructor(text) { super(); this.text = text; this.lang = 'ja-JP'; this.rate = 1; this.pitch = 1; this.voice = null; this.onend = null; this.onerror = null; }
    }
    Object.defineProperty(window, 'SpeechSynthesisUtterance', { configurable: true, writable: true, value: U });
    V.end = (n) => { for (let i = 0; i < (n || 1); i++) { const u = V.cur; V.cur = null; if (u && u.onend) u.onend({}); } return V.said.length; };
    const fake = {
      getVoices: () => V.voices,
      speak(u) {
        V.said.push({ text: u.text, rate: Math.round(u.rate * 1000) / 1000, pitch: Math.round(u.pitch * 1000) / 1000, voice: u.voice ? u.voice.name : '' });
        V.cur = u;
      },
      cancel() { V.cur = null; },
      pause() { V.paused = true; },
      resume() { V.paused = false; },
      addEventListener() {},
      removeEventListener() {},
      get speaking() { return !!V.cur; },
      get paused() { return !!V.paused; },
    };
    Object.defineProperty(window, 'speechSynthesis', { configurable: true, get: () => fake });
  });
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  await ctx.route((u) => /^https?:$/.test(u.protocol) && !/^(127\.0\.0\.1|localhost)$/.test(u.hostname), (r) => r.abort());
  await page.goto(BASE);
  await started(page);
  await page.evaluate(async (body) => {
    const S = Tsuzuri.Store; const L = Tsuzuri.Lore;
    const p = S.newProject('声のためし');
    p.chapters = [{ id: 'c1', title: '第1話', body, memo: '', synopsis: '' }];
    const a = L.newEntry('character', '佐倉太郎'); a.id = 'taro'; a.aliases = ['太郎']; Object.assign(a.fields, { gender: '男', age: '17' });
    const b = L.newEntry('character', '東花子'); b.id = 'hana'; b.aliases = ['花子']; Object.assign(b.fields, { gender: '女', age: '16' });
    p.entries.push(a, b);
    S.normalize(p); await S.saveProject(p); await Tsuzuri.App.openProject(p.id, 'write');
  }, BODY);
  await page.waitForSelector('.editor-input');
  await page.waitForTimeout(200);
  return { ctx, page, errs };
}

const said = (page) => page.evaluate(() => window.__sp.said.slice());
const clearSaid = (page) => page.evaluate(() => { window.__sp.said.length = 0; });
/** 読み終わりを n 回進める（まねの読み上げ） */
const step = async (page, n) => { await page.evaluate((k) => window.__sp.end(k), n || 1); await page.waitForTimeout(60); };
/** 読み上げを始める（text を渡すと、その文から） */
async function start(page, text) {
  await page.evaluate((t) => {
    const s = Tsuzuri.Views.write.state();
    const at = t ? s.textarea.value.indexOf(t) : 0;
    s.textarea.focus();
    s.textarea.setSelectionRange(Math.max(0, at), Math.max(0, at));
  }, text || '');
  await page.locator('button[title^="読み上げ"]').click();
  await page.waitForSelector('.speak-bar:not([hidden])');
  await page.waitForTimeout(80);
}
const stop = async (page) => { await page.getByRole('button', { name: '止める' }).click(); await page.waitForTimeout(60); };

(async () => {
  const browser = await chromium.launch();

  if (run('cast')) {
    console.log('人物ごとの声で読む');
    const { ctx, page, errs } = await setup(browser);
    await start(page);
    await step(page, 8); // 9つ目を読んでいるところで止めて、帯を見る
    const list = await said(page);
    const find = (t) => list.find((x) => x.text.indexOf(t) >= 0) || {};
    const narr = find('太郎は窓の外を見た');
    const taro = find('おはよう、花子');
    const hana = find('今日は早いのね');
    const any = find('だれかいるの');
    ok(!!narr.text && !!taro.text && !!hana.text, '地の文も台詞も読む（' + list.length + 'つ読んだ）');
    ok(hana.pitch > taro.pitch, '女性の台詞のほうが高い（花子 ' + hana.pitch + '／太郎 ' + taro.pitch + '）');
    ok(narr.pitch < 1 && narr.rate < 1, '地の文は落ち着いた声（高さ ' + narr.pitch + '・速さ ' + narr.rate + '）');
    ok(!!any.text && any.pitch !== taro.pitch && any.pitch !== hana.pitch, 'だれの台詞か分からないものは、共通の声（高さ ' + any.pitch + '）');
    const chip = page.locator('.speak-who');
    ok(await chip.count() === 1, '帯に、いま読んでいる人が出る');
    await stop(page);
    ok(await page.locator('.speak-bar[hidden]').count() === 1, '「止める」で帯が消える');
    await start(page);
    await step(page, 9);
    ok(await page.locator('.speak-bar[hidden]').count() === 1, '最後まで読むと、帯が消える');
    ok(!errs.length, 'エラーなし ' + errs.join(' / '));
    await ctx.close();
  }

  if (run('fix')) {
    console.log('話し手を直す');
    const { ctx, page, errs } = await setup(browser);
    await start(page, '「だれかいるの」');
    const before = await page.locator('.speak-who').textContent();
    ok(/分からない/.test(before), '分からない台詞は「だれの台詞か分からないとき」と出る（' + before + '）');
    await clearSaid(page);
    await page.getByRole('button', { name: 'ちがう人' }).click();
    await page.waitForSelector('.modal');
    ok(await page.locator('.modal').getByRole('button', { name: '東花子' }).count() === 1, '人物の一覧から選べる');
    await page.locator('.modal').getByRole('button', { name: '東花子' }).click();
    await page.waitForTimeout(400);
    const after = await page.locator('.speak-who').textContent();
    const list = await said(page);
    ok(/東花子/.test(after), '選んだ人の名前になる（' + after + '）');
    ok(list.length && list[0].text.indexOf('だれかいるの') >= 0, '選んだ人の声で、その台詞から読み直す');
    const hana = await page.evaluate(() => Tsuzuri.Voice.cast([{ id: 'hana', name: '東花子', gender: '女', age: '16' }], window.__sp.voices, {}).hana.pitch);
    ok(list[0].pitch === hana, '声の高さが、その人のものになる（' + list[0].pitch + '）');
    await stop(page);
    // 開き直しても覚えている
    await page.reload();
    await started(page);
    await page.waitForSelector('.editor-input');
    await page.waitForTimeout(200);
    const kept = await page.evaluate(() => {
      const s = Tsuzuri.Views.write.state();
      const a = Tsuzuri.Text.analyze(s.textarea.value);
      const segs = Tsuzuri.Voice.plan(s.textarea.value, a, Tsuzuri.App.project.entries, JSON.parse(JSON.stringify(Object.fromEntries(Object.entries(Tsuzuri.UI.lsGet('tsuzuri.editorPref', {}).speakFix || {}).map(([k, v]) => [k.split('|').slice(2).join('|'), String(v.i || '')])))));
      const line = segs.find((x) => x.kind === 'line' && x.key.indexOf('だれかいるの') === 0);
      return line ? line.who : null;
    });
    ok(kept === 'hana', '開き直しても、直した話し手を覚えている');
    ok(!errs.length, 'エラーなし ' + errs.join(' / '));
    await ctx.close();
  }

  if (run('one')) {
    console.log('ひとつの声に戻す');
    const { ctx, page, errs } = await setup(browser);
    await start(page);
    await page.getByRole('button', { name: '人物ごとの声' }).click();
    await page.waitForTimeout(150);
    await clearSaid(page);
    await step(page, 3);
    const list = await said(page);
    ok(list.length >= 3 && list.every((x) => x.pitch === list[0].pitch && x.rate === list[0].rate), 'どの文も同じ声で読む（高さ ' + list[0].pitch + '）');
    ok(await page.locator('.speak-who').count() === 0, '話し手の名前は出ない');
    ok(await page.getByRole('button', { name: 'ひとつの声' }).count() === 1, 'ボタンが「ひとつの声」になる');
    await page.getByRole('button', { name: 'ひとつの声' }).click();
    await page.waitForTimeout(150);
    ok(await page.getByRole('button', { name: '人物ごとの声' }).count() === 1, 'もう一度押すと、人物ごとの声に戻る');
    await stop(page);
    ok(!errs.length, 'エラーなし ' + errs.join(' / '));
    await ctx.close();
  }

  if (run('set')) {
    console.log('声の割りあてを変える');
    const { ctx, page, errs } = await setup(browser);
    await start(page);
    await page.getByRole('button', { name: '声の割りあて' }).click();
    await page.waitForSelector('.voice-rows');
    const rows = await page.locator('.voice-row').count();
    ok(rows === 4, '人物2人＋地の文＋分からないときの、4つが並ぶ（' + rows + '）');
    const row = page.locator('.voice-row', { hasText: '佐倉太郎' });
    await clearSaid(page);
    await row.getByRole('button', { name: 'ためす' }).click();
    await page.waitForTimeout(100);
    let list = await said(page);
    ok(list.length === 1 && /佐倉太郎/.test(list[0].text), '「ためす」で、その人の声で読む');
    await row.locator('select').first().selectOption('1.3');
    await page.waitForTimeout(100);
    await clearSaid(page);
    await row.getByRole('button', { name: 'ためす' }).click();
    await page.waitForTimeout(100);
    list = await said(page);
    ok(list.length === 1 && list[0].pitch === 1.3, '高さを選ぶと、その高さになる（' + list[0].pitch + '）');
    ok(await row.getByRole('button', { name: '自動に戻す' }).count() === 1, '「自動に戻す」が出る');
    await row.getByRole('button', { name: '自動に戻す' }).click();
    await page.waitForTimeout(100);
    await clearSaid(page);
    await row.getByRole('button', { name: 'ためす' }).click();
    await page.waitForTimeout(100);
    list = await said(page);
    ok(list.length === 1 && list[0].pitch !== 1.3, '「自動に戻す」で、もとの高さに戻る（' + list[0].pitch + '）');
    await page.locator('.modal-header button[title="閉じる"]').last().click();
    await page.waitForTimeout(100);
    await stop(page);
    ok(!errs.length, 'エラーなし ' + errs.join(' / '));
    await ctx.close();
  }

  if (run('phone')) {
    console.log('スマートフォン');
    const { ctx, page, errs } = await setup(browser, PHONE);
    await start(page);
    const box = await page.locator('.speak-bar').boundingBox();
    ok(box && box.width <= 390 + 1, '帯が画面からはみ出さない（幅 ' + (box ? Math.round(box.width) : '?') + '）');
    const over = await page.evaluate(() => {
      const b = document.querySelector('.speak-bar');
      return Array.from(b.children).some((c) => c.getBoundingClientRect().right > window.innerWidth + 1);
    });
    ok(!over, '帯の中のボタンも、はみ出さない');
    await page.getByRole('button', { name: '声の割りあて' }).click();
    await page.waitForSelector('.voice-rows');
    const wide = await page.evaluate(() => {
      const r = document.querySelector('.voice-row');
      return r ? r.scrollWidth > r.clientWidth + 2 : true;
    });
    ok(!wide, '声の割りあても、横にはみ出さない');
    await page.locator('.modal-header button[title="閉じる"]').last().click();
    await stop(page);
    ok(!errs.length, 'エラーなし ' + errs.join(' / '));
    await ctx.close();
  }

  await browser.close();
  console.log(ng ? '✗ ' + ng + ' 件' : '✓ すべて通りました');
  process.exit(ng ? 1 : 0);
})();
