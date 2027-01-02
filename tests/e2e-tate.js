// 縦書きで書くとき、カーソルが見失われないこと
//   python3 -m http.server 8765 &   （リポジトリ直下で） のあとに  node tests/e2e-tate.js
//   E2E_ONLY=edge,mark,keys,yoko,phone で、その組だけを動かす
// ・打っている間、カーソルが見える所のふち（左右の端）に張りつかない
// ・いま書いている列に帯が出て、カーソルの場所に太い印が出る
// ・矢印キー・Home・End でも、カーソルが見える所に残る
// ・横書きでは、帯も印も出ない
const { chromium } = require('playwright');
const BASE = process.env.BASE_URL || 'http://127.0.0.1:8765/index.html';
const ONLY = (process.env.E2E_ONLY || '').split(',').filter(Boolean);
const PHONE = { viewport: { width: 360, height: 740 }, isMobile: true, hasTouch: true };
const PAD = { viewport: { width: 1024, height: 768 } }; // タブレット＋外づけキーボード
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

/** 本文の長い作品を開いて、縦書きにする */
async function tate(page) {
  await page.evaluate(async () => {
    const p = Tsuzuri.Store.newProject('縦書きの試し');
    p.chapters[0].body = '';
    Tsuzuri.Store.normalize(p); await Tsuzuri.Store.saveProject(p); await Tsuzuri.App.openProject(p.id, 'write');
  });
  await page.waitForSelector('textarea.editor-input');
  const btn = page.locator('button[title^="縦書きで書く"]');
  await btn.click();
  await page.waitForTimeout(300);
  return page.evaluate(() => document.querySelector('.editor-scroll').classList.contains('vertical'));
}

/** 1画面を超えるまで本文を打つ */
async function fill(page, lines) {
  await page.locator('textarea.editor-input').click();
  for (let i = 0; i < lines; i++) await page.keyboard.insertText('夜の図書館に、灯がひとつ。だれもいない廊下を、足音だけが歩いていく。\n');
  await page.keyboard.type('ここ');
  await page.waitForTimeout(400);
}

/** カーソルが、見える所の左右のふちから何 px 内側にいるか */
const where = (page) => page.evaluate(() => {
  const sc = document.querySelector('.editor-scroll');
  const ta = document.querySelector('textarea.editor-input');
  const bd = document.querySelector('.editor-backdrop');
  const box = sc.getBoundingClientRect();
  const w = document.createTreeWalker(bd, NodeFilter.SHOW_TEXT);
  let acc = 0; let node; let r = null; const pos = ta.selectionEnd;
  while ((node = w.nextNode())) {
    const len = node.nodeValue.length;
    if (pos < acc + len) {
      const rg = document.createRange();
      rg.setStart(node, pos - acc); rg.setEnd(node, pos - acc + 1);
      const rs = rg.getClientRects(); r = rs.length ? rs[rs.length - 1] : rg.getBoundingClientRect();
      break;
    }
    acc += len;
  }
  if (!r) return null;
  return { left: Math.round(r.left - box.left), right: Math.round(box.right - r.right) };
});
const inView = async (page, least) => {
  const m = await where(page);
  if (!m) return { pass: false, say: 'カーソルの場所が測れません' };
  const near = Math.min(m.left, m.right);
  return { pass: near >= least, say: 'ふちから ' + near + 'px（' + least + 'px 以上あけたい）' };
};
const marks = (page) => page.evaluate(() => {
  const c = document.querySelector('.caret-col'); const b = document.querySelector('.caret-bar');
  const sh = document.querySelector('.editor-sheet');
  if (!c || !b || !sh) return { col: false, bar: false };
  const cr = c.getBoundingClientRect(); const br = b.getBoundingClientRect(); const sr = sh.getBoundingClientRect();
  return {
    col: !c.hidden, bar: !b.hidden,
    colW: Math.round(cr.width), colH: Math.round(cr.height), barH: Math.round(br.height),
    sameX: Math.abs(cr.left - br.left) < 2, tall: cr.height > sr.height * 0.8,
    hit: getComputedStyle(c).pointerEvents === 'none' && getComputedStyle(b).pointerEvents === 'none',
  };
});

async function main() {
  const browser = await chromium.launch();
  const run = (n) => !ONLY.length || ONLY.includes(n);
  const LEAST = 40; // ふちから最低これだけはあける（1列ぶん）

  if (run('edge')) {
    console.log('■ タブレット：打っても、カーソルがふちに張りつかない');
    const { ctx, page, errs } = await open(browser, PAD);
    ok(await tate(page), '縦書きになる');
    await fill(page, 30);
    let v = await inView(page, LEAST);
    ok(v.pass, '打ったあと、カーソルが見える所の中にある：' + v.say);
    // さらに打ち続けても張りつかない
    await page.keyboard.insertText('さらに書き足します。'.repeat(8) + '\n');
    await page.waitForTimeout(300);
    v = await inView(page, LEAST);
    ok(v.pass, '書き足しても、張りつかない：' + v.say);
    ok(!errs.length, 'エラーなし' + (errs.length ? '：' + errs[0] : ''));
    await ctx.close();
  }

  if (run('mark')) {
    console.log('■ いま書いている列の帯と、カーソルの印');
    const { ctx, page, errs } = await open(browser, PAD);
    await tate(page);
    await fill(page, 12);
    const m = await marks(page);
    ok(m.col, 'いま書いている列に帯が出る');
    ok(m.bar, 'カーソルの場所に印が出る');
    ok(m.tall, '帯は、紙の上から下までとどく（高さ ' + m.colH + 'px）');
    ok(m.colW >= 16 && m.colW <= 80, '帯の幅は1列ぶん（' + m.colW + 'px）');
    ok(m.barH >= 2 && m.barH <= 6, '印は細い線（高さ ' + m.barH + 'px）');
    ok(m.sameX, '帯と印は、同じ列にそろっている');
    ok(m.hit, '帯も印も、指やマウスの邪魔をしない');
    // 本文から離れたら消える
    await page.locator('.editor-title-input, input.title-input, .editor-main input').first().click().catch(async () => { await page.keyboard.press('Tab'); });
    await page.waitForTimeout(300);
    const off = await marks(page);
    ok(!off.col && !off.bar, '本文から離れたら、帯も印も消える');
    ok(!errs.length, 'エラーなし' + (errs.length ? '：' + errs[0] : ''));
    await ctx.close();
  }

  if (run('keys')) {
    console.log('■ 矢印キー・Home・End でも見失わない（外づけキーボード）');
    const { ctx, page, errs } = await open(browser, PAD);
    await tate(page);
    await fill(page, 30);
    const steps = [
      ['←を40回', async () => { for (let i = 0; i < 40; i++) await page.keyboard.press('ArrowLeft'); }],
      ['→を80回', async () => { for (let i = 0; i < 80; i++) await page.keyboard.press('ArrowRight'); }],
      ['Ctrl+Home', async () => page.keyboard.press('Control+Home')],
      ['Ctrl+End', async () => page.keyboard.press('Control+End')],
      ['↑', async () => page.keyboard.press('ArrowUp')],
      ['↓', async () => page.keyboard.press('ArrowDown')],
    ];
    for (const [name, act] of steps) {
      await act();
      await page.waitForTimeout(250);
      const v = await inView(page, LEAST);
      ok(v.pass, name + ' のあと、カーソルが見える所にある：' + v.say);
    }
    // 手でスクロールして離れても、打てば戻ってくる
    await page.evaluate(() => { const sc = document.querySelector('.editor-scroll'); sc.scrollLeft -= 900; });
    await page.waitForTimeout(250);
    await page.keyboard.type('あ');
    await page.waitForTimeout(300);
    const back = await inView(page, LEAST);
    ok(back.pass, '手でずらしたあと1文字打つと、カーソルの所へ戻る：' + back.say);
    ok(!errs.length, 'エラーなし' + (errs.length ? '：' + errs[0] : ''));
    await ctx.close();
  }

  if (run('yoko')) {
    console.log('■ 横書きでは、帯も印も出ない');
    const { ctx, page, errs } = await open(browser, PC);
    await page.evaluate(async () => {
      const p = Tsuzuri.Store.newProject('横書きの試し');
      Tsuzuri.Store.normalize(p); await Tsuzuri.Store.saveProject(p); await Tsuzuri.App.openProject(p.id, 'write');
    });
    await page.waitForSelector('textarea.editor-input');
    await fill(page, 20);
    const yoko = await page.evaluate(() => document.querySelector('.editor-scroll').classList.contains('vertical'));
    ok(!yoko, '横書きのまま');
    const m = await marks(page);
    ok(!m.col && !m.bar, '帯も印も出ない');
    // 縦書きに切り替えると出て、戻すと消える
    await page.locator('button[title^="縦書きで書く"]').click();
    await page.waitForTimeout(400);
    const on = await marks(page);
    ok(on.col && on.bar, '縦書きにすると出る');
    await page.locator('button[title^="縦書きで書く"]').click();
    await page.waitForTimeout(400);
    const back = await marks(page);
    ok(!back.col && !back.bar, '横書きに戻すと消える');
    ok(!errs.length, 'エラーなし' + (errs.length ? '：' + errs[0] : ''));
    await ctx.close();
  }

  if (run('phone')) {
    console.log('■ スマートフォンの縦書き');
    const { ctx, page, errs } = await open(browser, PHONE);
    const on = await tate(page);
    ok(on, 'スマートフォンでも縦書きにできる');
    await fill(page, 20);
    const v = await inView(page, 24); // 画面が狭いので、あける幅も小さめ
    ok(v.pass, 'カーソルが画面の中にある：' + v.say);
    const m = await marks(page);
    ok(m.col && m.bar, '帯と印が出る');
    const over = await page.evaluate(() => {
      const out = [];
      ['.caret-col', '.caret-bar'].forEach((s) => {
        const el = document.querySelector(s);
        if (!el || el.hidden) return;
        const r = el.getBoundingClientRect();
        if (r.width > window.innerWidth + 1) out.push(s + ' が画面より広い');
      });
      return out;
    });
    ok(!over.length, '帯が画面からはみ出さない' + (over.length ? '：' + over[0] : ''));
    ok(!errs.length, 'エラーなし' + (errs.length ? '：' + errs[0] : ''));
    await ctx.close();
  }

  await browser.close();
  console.log(ng ? '\n✗ ' + ng + ' 件' : '\n✓ すべて通りました');
  process.exit(ng ? 1 : 0);
}
main().catch((e) => { console.error(e); process.exit(1); });
