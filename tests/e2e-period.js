// 添削「句点の付け忘れ」を、画面で確かめる。
//   python3 -m http.server 8765 &   （リポジトリ直下で） のあとに  node tests/e2e-period.js   （E2E_ONLY=pc / phone で片方だけ）
// ・かぎかっこの外の文が「。」のないまま行の終わりに来ていると、波線が付く。押すと直し方の案が出て、「。」を足せる
// ・いま書いている行には付けない。次の行へ移る・ほかの行を押す・本文の欄から離れると、付く
// ・「！」「？」「……」「――」で終わる行、見出し、場面の区切り、会話には付けない。まとめて直しても、そこは変わらない
// ・「無視」は、その文だけ。設定の「添削ルール」で止められる。書いた文は消えない・勝手に変わらない
const { chromium } = require('playwright');
const path = require('path');
const BASE = process.env.BASE_URL || 'http://127.0.0.1:8765/index.html';
const ONLY = (process.env.E2E_ONLY || '').split(',').filter(Boolean);
let ng = 0;
const ok = (c, m) => { if (!c) ng++; console.log((c ? '  ✓ ' : '  ✗ ') + m); };
const DEV = {
  phone: { viewport: { width: 384, height: 832 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 },
  pc: { viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 },
};
const BODY = '　空は黒かった。\n「まさか、そんな……」\n　リオは実は魔王だった';

async function open(browser, dev, body, settings) {
  const ctx = await browser.newContext(Object.assign({ serviceWorkers: 'block', locale: 'ja-JP', timezoneId: 'Asia/Tokyo' }, dev));
  await ctx.addInitScript((st) => {
    if (!/^http/.test(location.protocol)) return;
    try {
      ['tourAutoStarted', 'tourOffered', 'renameNoticed', 'tipsOff'].forEach((k) => localStorage.setItem('tsuzuri.' + k, 'true'));
      localStorage.setItem('tsuzuri.tutorialVer', '4'); localStorage.setItem('tsuzuri.newsSeen', '"2999-01-01"');
      if (st && !localStorage.getItem('tsuzuri.settings')) localStorage.setItem('tsuzuri.settings', JSON.stringify(st));
    } catch (e) { /* なし */ }
  }, settings || null);
  await ctx.route((u) => !/^(127\.0\.0\.1|localhost)$/.test(u.hostname), (r) => r.abort());
  const page = await ctx.newPage(); const errs = []; page.on('pageerror', (e) => errs.push(e.message));
  if (dev.isMobile) await page.addInitScript({ path: path.join(__dirname, 'fake-keyboard.js') });
  await page.goto(BASE);
  await page.waitForFunction(() => window.Tsuzuri && Tsuzuri.App && Tsuzuri.App.openProject && document.querySelector('.home-feedback') && !document.getElementById('boot'));
  await page.evaluate(async (t) => {
    const S = Tsuzuri.Store; const p = S.newProject('句点の話'); p.chapters[0].title = '第一話　黒い空'; p.chapters[0].body = t; await S.saveProject(p); await Tsuzuri.App.openProject(p.id, 'write');
  }, body);
  await page.waitForSelector('.editor-input'); await page.waitForTimeout(700);
  return { ctx, page, errs };
}
/** 「句点の付け忘れ」の印が付いた所の言葉 */
const marks = (page) => page.evaluate(() => Tsuzuri.Views.write.state().issues.filter((x) => x.ruleId === 'period').map((x) => x.text));
const until = async (page, want, ms = 4000) => { const t0 = Date.now(); let now; do { now = await marks(page); if (JSON.stringify(now) === JSON.stringify(want)) return now; await page.waitForTimeout(60); } while (Date.now() - t0 < ms); return now; };
const text = (page) => page.evaluate(() => document.querySelector('.editor-input').value);
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

async function run(browser, name) {
  const dev = DEV[name]; const phone = !!dev.isMobile; console.log(phone ? 'スマートフォン' : 'パソコン');
  const { ctx, page, errs } = await open(browser, dev, BODY); const press = (l) => (phone ? l.tap() : l.click());
  /** 本文の、at 文字目の所を押す（写しの中の、同じ字の位置から） */
  const pressText = async (at) => {
    const q = await page.evaluate((n) => {
      const el = document.querySelector('.editor-backdrop') || Tsuzuri.Views.write.state().backdrop; const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT); let left = n; let node;
      while ((node = w.nextNode())) { if (left < node.length) { const r = document.createRange(); r.setStart(node, left); r.setEnd(node, left + 1); const b = r.getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; } left -= node.length; } return null;
    }, at);
    if (phone) await page.touchscreen.tap(q.x, q.y); else await page.mouse.click(q.x, q.y);
  };

  ok(same(await until(page, ['魔王だった']), ['魔王だった']), '開いたときに、「。」のない最後の行「リオは実は魔王だった」にだけ、印が付く（会話・「……」の行には付かない）');
  const look = await page.evaluate(() => { const m = [...Tsuzuri.Views.write.state().backdrop.querySelectorAll('.mk')].find((x) => x.textContent === '魔王だった'); return m && { cls: m.className, line: getComputedStyle(m).textDecorationLine + ' ' + getComputedStyle(m).backgroundImage.slice(0, 20) + getComputedStyle(m).borderBottomStyle }; });
  ok(look && /warning/.test(look.cls), `本文のその言葉に、波線（注意の色）が付いている（${look && look.cls}）`);

  // 波線を押すと、直し方の案が出る。押すと「。」が足される
  await pressText(BODY.length - 2); await page.waitForSelector('.issue-bar:not([hidden])');
  const bar = await page.evaluate(() => document.querySelector('.issue-bar').textContent.replace(/\s+/g, ' '));
  ok(/句点の付け忘れ/.test(bar) && /文の終わりに、句点（。）がありません/.test(bar) && /「魔王だった。」にする/.test(bar), `波線を押すと、理由と直し方の案が出る（${bar.slice(0, 60)}）`);
  await press(page.locator('.issue-bar button', { hasText: '「魔王だった。」にする' })); await until(page, []);
  ok((await text(page)) === BODY + '。' && !(await marks(page)).length, '案を押すと、その行の終わりに「。」が1つ足されて、印が消える。ほかの字は変わらない');

  // 書いている途中の行には、付けない
  await press(page.locator('.editor-input')); await page.evaluate(() => { const t = document.querySelector('.editor-input'); t.focus(); t.setSelectionRange(t.value.length, t.value.length); });
  await page.keyboard.insertText('\n　ミナは息をのんだ'); await page.waitForTimeout(1300);
  ok(!(await marks(page)).length, '書いている途中の行には、手を止めても印を付けない');
  await page.keyboard.insertText('\n'); ok(same(await until(page, ['息をのんだ']), ['息をのんだ']), '改行して次の行へ移ると、その行に印が付く');
  await page.keyboard.insertText('　風が止まる'); await page.waitForTimeout(1300);
  ok(same(await marks(page), ['息をのんだ']), '次の行を書いている間も、書いている行には付けない');
  await pressText(4); ok(same(await until(page, ['息をのんだ', '風が止まる']), ['息をのんだ', '風が止まる']), 'ほかの行を押して移ると、書き終えた行にも印が付く');
  await page.evaluate(() => { const t = document.querySelector('.editor-input'); t.focus(); t.setSelectionRange(t.value.length, t.value.length); }); await page.keyboard.insertText('音だけが'); await page.waitForTimeout(1200);
  await page.keyboard.insertText('残った'); await page.waitForTimeout(1200); const held = await marks(page);
  await page.evaluate(() => document.querySelector('.editor-input').blur());
  ok(same(held, ['息をのんだ']) && (await until(page, ['息をのんだ', '止まる音だけが残った'], 3000)).length === 2, `本文の欄から離れると、書いていた行にも印が付く（${(await marks(page)).join('・')}）`);

  // パネル：理由・無視・まとめて直す
  const FULL = '第二話　北の塔\n\n　夜が来た\n「行こう」\n　ふたりは歩き出した\n\n◇　◇　◇\n\n　塔は、まだ遠い\n　まさか――\n　本当に？\n『立入禁止』\n　扉には鍵がなかった。';
  await page.evaluate((t) => { const el = document.querySelector('.editor-input'); el.focus(); el.setRangeText(t, 0, el.value.length, 'end'); el.dispatchEvent(new Event('input', { bubbles: true })); el.blur(); }, FULL);
  const three = ['　夜が来た', '　ふたりは歩き出した', '　塔は、まだ遠い'].map((x) => x.trim());
  const got = await until(page, ['夜が来た', '歩き出した', 'まだ遠い']);
  ok(got.length === 3 && three.every((x, i) => x.endsWith(got[i])), `付け忘れた3つの行にだけ付く（${got.join('・')}）。見出し・「◇　◇　◇」・会話・「――」・「？」・『』の行には付かない`);
  if (phone) await press(page.locator('.editor-toolbar button[title="添削パネルを表示/隠す"]'));
  await press(page.locator('.panel-tabs .tab[data-tab="proof"]')); await page.waitForSelector('.issue-card');
  const card = page.locator('.issue-card', { hasText: '歩き出した' }).first();
  ok(/句点の付け忘れ/.test(await card.textContent()) && /記号/.test(await card.textContent()), '「添削」の一覧にも、「記号」の指摘として並ぶ');
  await press(card.locator('button[title="その他"]')); await press(page.locator('.popmenu-item', { hasText: 'この指摘を無視' }));
  ok((await until(page, ['夜が来た', 'まだ遠い'])).length === 2, '「無視」を押すと、その文の印だけが消える（ほかの付け忘れは残る）');
  const all = page.locator('.side-panel button', { hasText: '記号・表記をまとめて修正' }); await press(all); await press(page.locator('.modal-footer button', { hasText: /^修正$/ })); await until(page, []);
  const after = await text(page); const want = FULL.replace('夜が来た\n', '夜が来た。\n').replace('まだ遠い\n', 'まだ遠い。\n');
  const flat = (x) => x.replace(/^　/gm, ''); // 字下げの直し（ほかの決まり）は、ここでは見ない
  ok(flat(after) === flat(want), '「まとめて修正」では、残りの2つの行に「。」が足される。無視した行・見出し・区切り・会話は、そのまま');
  const hist = await page.evaluate(() => Tsuzuri.Views.write.state().ch.snapshots.map((x) => x.body)); ok(hist.includes(FULL), '直す前の本文は、版の履歴に残る');

  // 設定で止める
  await page.evaluate(() => document.querySelectorAll('.modal-overlay').forEach((x) => x.remove()));
  await page.evaluate((t) => { const el = document.querySelector('.editor-input'); el.setRangeText(t, 0, el.value.length, 'end'); el.dispatchEvent(new Event('input', { bubbles: true })); el.blur(); }, '　朝が来た'); await until(page, ['朝が来た']);
  await page.evaluate(() => { Tsuzuri.App.openSettings('rules'); }); await page.waitForSelector('.modal .rule-row');
  const row = page.locator('.modal .rule-row', { hasText: '句点の付け忘れ' }); const t = (await row.textContent()).replace(/\s+/g, ' ');
  ok((await row.count()) === 1 && /かぎかっこの外の文/.test(t), `設定の「添削ルール」に「句点の付け忘れ」がある（${t.slice(0, 40)}…）`);
  await row.locator('input[type=checkbox]').evaluate((el) => el.scrollIntoView({ block: 'center' })); await press(row.locator('input[type=checkbox]'));
  await press(page.locator('.modal-header button[title="閉じる"]').last()); ok(!(await until(page, [])).length, 'オフにすると、印が出なくなる');
  ok((await text(page)) === '　朝が来た', '本文は、勝手に変わらない');
  await page.evaluate(() => Tsuzuri.App.saveNow());
  ok((await page.evaluate(async () => { const id = Tsuzuri.App.project.id; const p = await Tsuzuri.Store.loadProject(id); return p.chapters[0].body; })) === '　朝が来た', '書いた文は、そのまま保存されている');
  ok(!errs.length, 'エラーは出ない' + (errs.length ? '：' + errs.join(' / ') : ''));
  await ctx.close();
}

(async () => {
  const browser = await chromium.launch();
  for (const name of ['phone', 'pc']) if (!ONLY.length || ONLY.includes(name)) await run(browser, name);
  await browser.close();
  console.log(ng ? `✗ ${ng}件` : 'すべて確認しました'); process.exit(ng ? 1 : 0);
})().catch((e) => { console.error('確認失敗:', e.message); process.exit(1); });
