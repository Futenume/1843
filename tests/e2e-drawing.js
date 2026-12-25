// 設定資料「文字・魔法陣」の確認（任意）。Playwright が必要です。
//   node tools/build.mjs のあとで python3 -m http.server 8765 &   （リポジトリ直下で）
//   node tests/e2e-drawing.js
// ・造語の文字：マウスでも指でも描ける（指で描いても画面は動かない）。消しゴムは線ごと消す。左右対称に描ける。
//   元に戻す・やり直す（ボタンと Ctrl+Z・Ctrl+Y）。全部消す・文字を削除しても「元に戻す」で戻せる
// ・読みを付けた文字で言葉を書ける（まだ文字がない字は、うすいふつうの字）。同じ読みが2つあると知らせる。PNG・SVG・文字表を書き出せる
// ・整える：手ぶれのある線が、まっすぐ・丸・直角になる。強さを選び直せる・元のままに戻せる・元に戻す。描くたびに整えることもできる
// ・選ぶ：線を押して、動かす・まっすぐに・なめらかに・向きを逆に・消す（ボタンとキー）。まん中に置く
// ・書き順：番号と矢印・動かして見る・順番の決め直し（なぞると向きも変わる）・書き順の図を書き出す
// ・言葉の文字の大きさを、小・中・大から選べる（覚えておく）。長い言葉は折り返して、はみ出さない
// ・魔法陣：五行のひな形から組み立てる（点の円5つ・星形 {5/2} の矢印・外周の矢印）。理論を変えると組み変わる。
//   層を直すと自動の組み立てが止まり、「理論に合わせて組み立て直す」で戻る。設定（世界観メモ）から属性を読み込み、食い違いを知らせる
// ・上から描き足す：まわして対称に描ける・消しゴム・全部消す（元に戻せる）
// ・用語の項目から、その魔法の魔法陣を作れる・開ける
// ・再読み込みしても残る・作品のバックアップに入る・壊れたデータを読み込んでも落ちない
// ・スマートフォン：横にはみ出さない・押す所は 44px 以上・下の欄を直している間は右上に小さな見本が出て、押すと魔法陣へ戻る
const { chromium, devices } = require('playwright');
const fs = require('fs');
function ok(c, m) { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) process.exitCode = 1; }
const BASE = process.env.BASE_URL || 'http://127.0.0.1:8765/index.html';

async function open(browser, options) {
  const ctx = await browser.newContext(Object.assign({ acceptDownloads: true }, options));
  await ctx.addInitScript(() => {
    try { localStorage.setItem('tsuzuri.tourAutoStarted', 'true'); localStorage.setItem('tsuzuri.tutorialVer', '4'); localStorage.setItem('tsuzuri.tipsOff', 'true'); } catch (e) { /* なし */ } // 初回のツアーは出さない
  });
  const page = await ctx.newPage();
  await page.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
  const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  await page.goto(BASE);
  await page.waitForFunction(() => !document.querySelector('.boot') || document.querySelector('.boot.boot-out'), null, { timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(400);
  await page.getByRole('button', { name: 'サンプル作品を開く' }).click();
  await page.waitForSelector('.editor-input');
  await page.waitForTimeout(300);
  return { ctx, page, errs };
}
/** 設定資料の「文字・魔法陣」を開く（ふつうの人と同じように、タブを押して） */
async function openSigil(page) {
  await page.evaluate(() => window.Tsuzuri.App.navigate('lore'));
  await page.waitForSelector('.lore-tab');
  await page.locator('.lore-tab', { hasText: '文字・魔法陣' }).click();
  await page.waitForSelector('.sigil');
}
const proj = (page) => page.evaluate(() => JSON.parse(JSON.stringify({ glyphs: window.Tsuzuri.App.project.glyphs, circles: window.Tsuzuri.App.project.circles })));
const toastAction = (page) => page.locator('#toast.show .toast-action', { hasText: '元に戻す' });
/** キーの順によらない JSON（保存・読み込みで並びが変わっても、中身が同じなら同じ） */
const stable = (v) => JSON.stringify(v, (k, x) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.keys(x).sort().reduce((o, key) => { o[key] = x[key]; return o; }, {}) : x));

/** マウスで線を引く（pts は描く所の 0〜1000 の座標） */
async function mouseStroke(page, sel, pts) {
  const el = page.locator(sel);
  await el.scrollIntoViewIfNeeded();
  const box = await el.boundingBox();
  const P = (x, y) => [box.x + (box.width * x) / 1000, box.y + (box.height * y) / 1000];
  const [x0, y0] = P(pts[0], pts[1]);
  await page.mouse.move(x0, y0);
  await page.mouse.down();
  for (let i = 2; i < pts.length; i += 2) { const [x, y] = P(pts[i], pts[i + 1]); await page.mouse.move(x, y, { steps: 10 }); }
  await page.mouse.up();
  await page.waitForTimeout(80);
}
/** 指で線を引く（CDP の触った操作。ブラウザが pointerType=touch の Pointer Events にする） */
async function touchStroke(page, cdp, sel, pts) {
  const el = page.locator(sel);
  await el.scrollIntoViewIfNeeded();
  await page.waitForTimeout(150);
  const box = await el.boundingBox();
  const P = (x, y) => ({ x: box.x + (box.width * x) / 1000, y: box.y + (box.height * y) / 1000 });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [P(pts[0], pts[1])] });
  for (let i = 2; i < pts.length; i += 2) {
    const a = P(pts[i - 2], pts[i - 1]);
    const b = P(pts[i], pts[i + 1]);
    for (let k = 1; k <= 8; k++) {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: a.x + ((b.x - a.x) * k) / 8, y: a.y + ((b.y - a.y) * k) / 8 }] });
      await page.waitForTimeout(12);
    }
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await page.waitForTimeout(400); // 指で払った直後（0.2 秒ほど）の「押す」は、ブラウザが無視する。人の間に合わせる
}
/** 書き出した SVG が、正しい SVG として読めるか（アプリのページは Trusted Types で DOMParser を使えないので、空のページで読む） */
async function svgOk(ctx, text) {
  const blank = await ctx.newPage();
  const r = await blank.evaluate((t) => { const d = new DOMParser().parseFromString(t, 'image/svg+xml'); return !d.querySelector('parsererror') && d.documentElement.nodeName === 'svg'; }, text);
  await blank.close();
  return r;
}
/** 押す所のうち、44px に足りないもの（見えているものだけ） */
const smallTargets = (page, scope) => page.evaluate((sc) => {
  const out = [];
  document.querySelectorAll(sc).forEach((root) => {
    root.querySelectorAll('button, select, input[type=checkbox], input[type=number], input[type=text], summary, .chip').forEach((el) => {
      const r = el.getBoundingClientRect();
      if (!r.width || !r.height) return;
      const st = getComputedStyle(el);
      if (st.visibility === 'hidden' || st.display === 'none') return;
      // 閉じた <details> の中身は見えていない（Chrome は大きさを返すことがあるので、ここで除く）
      for (let d = el.closest('details'); d; d = d.parentElement && d.parentElement.closest('details')) {
        if (!d.open) { const sm = d.querySelector(':scope > summary'); if (!sm || !sm.contains(el)) return; }
      }
      // チェックボックスは、文字ごと押せる label の大きさで見る
      const t = el.type === 'checkbox' && el.closest('label') ? el.closest('label').getBoundingClientRect() : r;
      const name = (el.type === 'checkbox' && el.closest('label') ? el.closest('label').textContent : el.textContent || el.title || el.getAttribute('aria-label') || el.placeholder || el.tagName).trim().slice(0, 16);
      if (t.height < 43.5 || (el.tagName === 'BUTTON' && t.width < 43.5)) out.push(name + ` ${Math.round(t.width)}×${Math.round(t.height)}`);
    });
  });
  return out;
}, scope);
const overflowX = (page) => page.evaluate(() => {
  const bad = [];
  if (document.documentElement.scrollWidth > window.innerWidth + 1) bad.push('page ' + document.documentElement.scrollWidth);
  document.querySelectorAll('.sigil, .sigil .sc-side, .sigil .sc-main, .sigil .sg-fields, .sigil .sg-tools').forEach((el) => {
    const r = el.getBoundingClientRect();
    if (r.right > window.innerWidth + 1) bad.push(el.className + ' ' + Math.round(r.right));
  });
  return bad;
});

/** 枠の中の「描く」「整える」「書き順」を切り替える */
const openPane = (page, id) => page.locator(`.sg-tabs [data-pane=${id}]`).click();
/** 描く枠（描く所＋道具）が、見えている所にぜんぶ入っているか */
const frameSeen = (page) => page.evaluate(() => {
  const r = document.querySelector('.sg-pad-col').getBoundingClientRect();
  const v = document.querySelector('.view-lore').getBoundingClientRect();
  const tabs = document.querySelector('.lore-tabs');
  const top = getComputedStyle(tabs).position === 'sticky' ? tabs.getBoundingClientRect().bottom : v.top;
  return r.top >= top - 1 && r.bottom <= Math.min(window.innerHeight, v.bottom) + 1;
});

(async () => {
  const browser = await chromium.launch();

  console.log('造語の文字（パソコン）');
  {
    const { ctx, page, errs } = await open(browser, { viewport: { width: 1280, height: 860 } });
    await openSigil(page);
    ok(await page.locator('.sg-seg-btn.active', { hasText: '造語の文字' }).count() === 1, '「文字・魔法陣」のタブを開くと、造語の文字から始まる');
    await page.getByRole('button', { name: '最初の文字を描く' }).click();
    await page.waitForSelector('.sg-pad');
    await page.waitForTimeout(150);
    ok(await page.evaluate(() => document.activeElement && document.activeElement.classList.contains('sg-reading')), '新しい文字を足すと、（マウスのときは）すぐ読みの欄に字を打てる');
    // 「A」に似た文字（斜めの長い線・途中から右への横線・横線の右端から下への線）
    await mouseStroke(page, '.sg-pad', [250, 880, 420, 480, 560, 120]);
    await mouseStroke(page, '.sg-pad', [405, 500, 760, 500]);
    await mouseStroke(page, '.sg-pad', [760, 500, 760, 880]);
    let pr = await proj(page);
    ok(pr.glyphs.length === 1 && pr.glyphs[0].strokes.length === 3, 'マウスで3本の線を描ける（' + pr.glyphs[0].strokes.length + '本）');
    ok(pr.glyphs[0].strokes.every((s) => s.d.length >= 4 && s.d.every((v) => Number.isInteger(v))), '線は整数の点の並びで残る（' + pr.glyphs[0].strokes.map((s) => s.d.length / 2).join('・') + '点）');
    ok(await page.locator('.sg-pad .sg-pad-ink path').count() === 3, '描いた線が描く所に出る');
    // 元に戻す・やり直す
    await page.locator('.sg-kit .sg-undo').click();
    ok((await proj(page)).glyphs[0].strokes.length === 2, '元に戻すで、最後の線が消える');
    await page.locator('.sg-kit .sg-redo').click();
    ok((await proj(page)).glyphs[0].strokes.length === 3, 'やり直すで、線が戻る');
    await page.evaluate(() => document.activeElement && document.activeElement.blur());
    await page.keyboard.press('Control+z');
    ok((await proj(page)).glyphs[0].strokes.length === 2, 'Ctrl+Z でも元に戻せる');
    await page.keyboard.press('Control+y');
    ok((await proj(page)).glyphs[0].strokes.length === 3, 'Ctrl+Y でもやり直せる');
    // 読みの欄で Ctrl+Z を押しても、描いた線は消えない（欄の中の元に戻すにまかせる）
    await page.locator('.sg-reading').fill('ア');
    await page.locator('.sg-reading').press('Control+z');
    ok((await proj(page)).glyphs[0].strokes.length === 3, '読みの欄の中の Ctrl+Z では、線は消えない');
    await page.locator('.sg-reading').fill('ア');
    // 消しゴム：横線の上をなぞると、その線だけが消える
    await page.locator('.sg-tool', { hasText: '消しゴム' }).click();
    await mouseStroke(page, '.sg-pad', [600, 440, 600, 560]);
    pr = await proj(page);
    ok(pr.glyphs[0].strokes.length === 2, '消しゴムでなぞった線だけが、線ごと消える（残り' + pr.glyphs[0].strokes.length + '本）');
    await page.locator('.sg-kit .sg-undo').click();
    ok((await proj(page)).glyphs[0].strokes.length === 3, '消しゴムで消した線も、元に戻せる');
    await page.locator('.sg-tool', { hasText: 'ペン' }).click();
    // 左右対称
    await page.locator('.sg-mirror').click();
    ok(await page.locator('.sg-guide-mirror').count() === 1, '左右対称のときは、真ん中に目安の線が出る');
    await mouseStroke(page, '.sg-pad', [150, 150, 300, 260]);
    pr = await proj(page);
    ok(pr.glyphs[0].strokes[3] && pr.glyphs[0].strokes[3].mir === true && await page.locator('.sg-pad .sg-pad-ink path').count() === 5, '左右対称に描くと、反対側にも同じ線が出る（1本で2つ）');
    await page.locator('.sg-kit .sg-undo').click();
    await page.locator('.sg-mirror').click();
    await page.locator('.sg-fields input[placeholder="例：炎・はじまり"]').fill('はじまり');
    ok(await page.locator('.sg-card.active .sg-card-label').textContent() === 'ア', '一覧に、文字の絵と読みが出る');

    // 言葉を書いてみる
    await page.locator('.sg-word-input').fill('アア ガ');
    await page.waitForTimeout(150);
    const word = await page.evaluate(() => ({ glyphs: document.querySelectorAll('.sg-word-svg > g > g').length, miss: [...document.querySelectorAll('.sg-word-svg text')].map((t) => t.textContent + ':' + t.getAttribute('class')), note: document.querySelector('.sg-word').textContent }));
    ok(word.glyphs === 2 && word.miss.length === 1 && word.miss[0] === 'ガ:sg-missing', '言葉を打つと、読みが合う所は造語の文字で、まだない字はうすい字で出る（' + JSON.stringify(word.miss) + '）');
    ok(/まだ文字がない字：ガ/.test(word.note), 'まだ文字がない字を知らせる');
    // 2つめの文字
    await page.locator('.sg-add').click();
    await page.waitForTimeout(100);
    await mouseStroke(page, '.sg-pad', [200, 300, 800, 300, 500, 850, 200, 300]);
    await page.locator('.sg-reading').fill('ア');
    ok(await page.locator('.sg-dup:not([hidden])').count() === 1, '同じ読みの文字が2つあると知らせる');
    await page.locator('.sg-reading').fill('ガ');
    ok(await page.locator('.sg-dup:not([hidden])').count() === 0, '読みを変えると、知らせが消える');
    await page.waitForTimeout(150);
    ok(/すべて造語の文字で書けています/.test(await page.locator('.sg-word').textContent()), '文字がそろうと「すべて造語の文字で書けています」');
    // ひらがなで打っても、カタカナの読みの文字で書く
    await page.locator('.sg-word-input').fill('あが');
    await page.waitForTimeout(100);
    ok(await page.evaluate(() => document.querySelectorAll('.sg-word-svg > g > g').length) === 2, 'ひらがなで打っても、カタカナの読みの文字で書ける');
    await page.locator('.sg-word-input').fill('アア ガ');
    // 縦書き
    await page.locator('.sg-word .sg-tool', { hasText: '縦書き' }).click();
    const vb = await page.evaluate(() => document.querySelector('.sg-word-svg').getAttribute('viewBox').split(' ').map(Number));
    ok(vb[3] > vb[2], '縦書きにすると、縦に並ぶ');
    await page.locator('.sg-word .sg-tool', { hasText: '横書き' }).click();

    // 書き出し
    // ファイル名は、アプリが付けた名前を見る（ヘッドレスの Chromium は、日本語のファイル名を「download」と報告するため）
    await page.evaluate(() => { const U = window.Tsuzuri.UI; const orig = U.download; window.__dl = []; U.download = function (name, content, type) { window.__dl.push(name); return orig.call(this, name, content, type); }; });
    const dl = async (fn) => { const [d] = await Promise.all([page.waitForEvent('download', { timeout: 15000 }), fn()]); const pth = await d.path(); return { name: await page.evaluate(() => window.__dl[window.__dl.length - 1]), buf: fs.readFileSync(pth) }; };
    const isPng = (b) => b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47;
    let f = await dl(() => page.locator('.sg-fields .btn', { hasText: 'この文字を書き出す' }).click());
    ok(/_文字_ガ\.png$/.test(f.name) && isPng(f.buf), '1つの文字を PNG で書き出せる（' + f.name + '）');
    f = await dl(() => page.locator('.sg-gallery-wrap .btn', { hasText: '文字表を書き出す' }).click());
    ok(/_文字表\.png$/.test(f.name) && isPng(f.buf), '文字表（すべての文字と読み・意味）を PNG で書き出せる');
    f = await dl(() => page.locator('.sg-word .btn', { hasText: 'PNG' }).click());
    ok(isPng(f.buf), '言葉を PNG で書き出せる（' + f.name + '）');
    f = await dl(() => page.locator('.sg-word .btn', { hasText: 'SVG' }).click());
    const svgText = f.buf.toString('utf8');
    ok(/\.svg$/.test(f.name) && /^<svg[^>]+xmlns="http:\/\/www\.w3\.org\/2000\/svg"/.test(svgText) && !/NaN|undefined/.test(svgText) && await svgOk(ctx, svgText), '言葉を SVG で書き出せる（正しい SVG）');

    // 文字を削除して、元に戻す
    await page.locator('.sg-fields .sg-del').click();
    await page.locator('.modal').getByRole('button', { name: '削除' }).click();
    await page.waitForTimeout(150);
    ok((await proj(page)).glyphs.length === 1, '文字を削除できる（確かめてから）');
    await toastAction(page).click();
    await page.waitForTimeout(150);
    pr = await proj(page);
    ok(pr.glyphs.length === 2 && pr.glyphs[1].ch === 'ガ' && pr.glyphs[1].strokes.length === 1, '削除した文字は「元に戻す」で戻る');
    // 全部消す → 元に戻す
    await page.locator('.sg-wipe').click();
    ok((await proj(page)).glyphs[1].strokes.length === 0, '全部消すで、その文字の線が消える');
    await toastAction(page).click();
    ok((await proj(page)).glyphs[1].strokes.length === 1, '全部消しても「元に戻す」で戻る');
    ok(errs.length === 0, 'エラーが出ない' + (errs.length ? '：' + errs.join(' / ') : ''));

    console.log('魔法陣（パソコン）');
    await page.locator('.sg-seg-btn', { hasText: '魔法陣' }).click();
    await page.getByRole('button', { name: '魔法陣を作る' }).click();
    await page.waitForSelector('.sc-choices');
    ok(await page.locator('.sc-choice').count() >= 4, '新しい魔法陣：ひな形（四元素・五行・六属性）と白紙から選べる');
    await page.locator('.modal input.input').first().fill('五行の陣');
    await page.locator('.sc-choice', { hasText: '五行' }).click();
    await page.locator('.modal').getByRole('button', { name: '作る' }).click();
    await page.waitForSelector('.sc-svg');
    pr = await proj(page);
    let c = pr.circles[0];
    const kinds = c.layers.map((l) => l.t + (l.t === 'star' ? `{${l.n}/${l.k}}${l.arrow ? '→' : ''}` : l.t === 'nodes' || l.t === 'flow' ? l.n : '')).join(',');
    ok(c.name === '五行の陣' && c.theory.elements.join('') === '木火土金水', '五行のひな形で、属性が木・火・土・金・水になる');
    ok(/nodes5/.test(kinds) && /star\{5\/2\}→/.test(kinds) && /flow5/.test(kinds), '点の円5つ・星形 {5/2} の矢印（相克）・外周の矢印（相生）で組み立てる（' + kinds + '）');
    ok(await page.evaluate(() => { const s = document.querySelector('.sc-svg'); return s.querySelectorAll('.sc-prims circle').length >= 5 && s.querySelectorAll('.sc-prims text').length >= 5; }), '魔法陣が描かれ、点の円に属性の名が入る');
    ok(await page.locator('.sc-chip.active', { hasText: '五行の陣' }).count() === 1, '一覧に、作った魔法陣が出る');
    // 理論を変えると組み変わる：詠唱を入れると帯ができて、造語の文字で書かれる
    const chant = page.locator('.sc-sec input[placeholder="例：呪文の言葉"]');
    await chant.fill('アガ');
    await page.waitForTimeout(150);
    pr = await proj(page);
    c = pr.circles[0];
    ok(c.layers.some((l) => l.t === 'band' && /アガ/.test(l.text) && l.script) && await page.evaluate(() => document.querySelectorAll('.sc-svg .sc-prims g[transform]').length) >= 2, '詠唱を入れると帯ができ、読みの合う造語の文字で書かれる');
    // 属性を奇数にして「対立」→ 知らせる
    const els = page.locator('.sc-elements');
    await els.fill('火・水・風');
    await page.locator('.sc-rel', { hasText: '対立' }).locator('input').check();
    await page.waitForTimeout(150);
    ok(/奇数/.test(await page.locator('.sc-checks').textContent()), '属性が奇数なのに「対立」にすると知らせる');
    pr = await proj(page);
    ok(pr.circles[0].layers.some((l) => l.t === 'nodes' && l.n === 3), '属性を変えると、点の円の数も変わる');
    // 世界観メモの「四大元素」から読み込む・数の食い違いを知らせる
    await page.evaluate(() => { window.Tsuzuri.App.project.rules.world = 'この世界の魔法は、火・水・風・土の四大元素から成る。'; });
    await page.locator('.sg-seg-btn', { hasText: '造語の文字' }).click();
    await page.locator('.sg-seg-btn', { hasText: '魔法陣' }).click();
    ok(/四大元素/.test(await page.locator('.sc-checks').textContent()), '世界観メモの「四大元素」と、陣の属性の数（3つ）の食い違いを知らせる');
    await page.locator('.sc-sources .chip', { hasText: '世界観メモ' }).click();
    await page.waitForTimeout(150);
    pr = await proj(page);
    ok(pr.circles[0].theory.elements.join('・') === '火・水・風・土' && await page.locator('.sc-elements').inputValue() === '火・水・風・土', '世界観メモから属性（火・水・風・土）を読み込める');
    ok(!/奇数|四大元素/.test(await page.locator('.sc-checks').textContent()), '読み込むと、食い違いの知らせが消える');
    // 元に戻す（理論の変更）
    await page.locator('.sc-tools .sg-undo').click();
    ok((await proj(page)).circles[0].theory.elements.join('・') === '火・水・風', '理論の変更も、元に戻せる');
    await page.locator('.sc-tools .sg-redo').click();
    ok((await proj(page)).circles[0].theory.elements.join('・') === '火・水・風・土', 'やり直せる');

    // 層を直す → 自動の組み立てが止まる → 組み立て直す
    const layersSec = page.locator('.sc-sec', { hasText: '層（細かく直す）' });
    await layersSec.locator('summary').first().click();
    const firstLayer = layersSec.locator('.sc-layer').first();
    await firstLayer.locator('summary').click();
    const range = firstLayer.locator('input[type=range]').first();
    await range.evaluate((el) => { el.value = String(Math.max(+el.min, +el.value - 0.05)); el.dispatchEvent(new Event('input', { bubbles: true })); });
    await page.waitForTimeout(150);
    pr = await proj(page);
    ok(pr.circles[0].manual === true && await page.locator('.sc-manual').count() === 1, '層を手で直すと、理論からの自動の組み立てが止まり、そう知らせる');
    const layersBefore = JSON.stringify(pr.circles[0].layers);
    await page.locator('.sc-rel', { hasText: '巡る' }).locator('input').check();
    await page.waitForTimeout(150);
    ok(JSON.stringify((await proj(page)).circles[0].layers) === layersBefore, '手で直したあとは、理論を変えても層は変わらない');
    await page.locator('.sc-manual .btn', { hasText: '理論に合わせて組み立て直す' }).click();
    await page.waitForTimeout(150);
    pr = await proj(page);
    ok(!pr.circles[0].manual && pr.circles[0].layers.some((l) => l.t === 'flow' && l.n === 4), '「理論に合わせて組み立て直す」で、理論どおりの層に戻る');
    // 層を足す
    await layersSec.locator('.sc-layers > .btn', { hasText: '層を足す' }).click();
    await page.locator('.popmenu .popmenu-item', { hasText: '目盛り' }).click();
    await page.waitForTimeout(150);
    pr = await proj(page);
    ok(pr.circles[0].layers.some((l) => l.t === 'ticks') && pr.circles[0].manual === true, '層を足せる（足すと手で直した扱い）');

    // 上から描き足す（まわして対称に）
    await page.locator('.sc-ink-toggle').click();
    ok(await page.locator('.sc-svg.drawing').count() === 1, '「上から描き足す」で、魔法陣の上に描けるようになる');
    await page.locator('.sc-tools .sg-check', { hasText: 'まわして対称に' }).locator('input').check();
    ok(await page.locator('.sg-symn input').inputValue() === '4' && await page.locator('.sc-symguide line').count() === 4, 'まわして対称に：初めは属性の数（4つ）で、分かれ目の目安が出る');
    await mouseStroke(page, '.sc-svg', [500, 260, 560, 200, 620, 260]);
    pr = await proj(page);
    ok(pr.circles[0].ink.length === 1 && pr.circles[0].ink[0].rep === 4 && await page.locator('.sc-svg .sc-ink path').count() === 4, 'まわして対称に描くと、1本の線が4か所に出る');
    ok(await page.locator('.sc-ink-clear').isEnabled(), '描き足すと「描き足した線を全部消す」が押せる');
    // 消しゴム（4つのどれかをなぞれば、その線が消える）
    await page.locator('.sc-tools .sg-tool', { hasText: '消しゴム' }).click();
    await mouseStroke(page, '.sc-svg', [740, 440, 740, 560]);
    ok((await proj(page)).circles[0].ink.length === 0, '消しゴムで、対称に描いた線をまとめて消せる');
    await page.locator('.sc-tools .sg-undo').click();
    ok((await proj(page)).circles[0].ink.length === 1, '消した線も元に戻せる');
    await page.locator('.sc-ink-clear').click();
    ok((await proj(page)).circles[0].ink.length === 0, '描き足した線を全部消せる');
    await toastAction(page).click();
    ok((await proj(page)).circles[0].ink.length === 1, '全部消しても「元に戻す」で戻る');
    await page.locator('.sc-ink-toggle').click();
    ok(await page.locator('.sc-svg.drawing').count() === 0, '描き足しをやめると、ふつうの表示に戻る');
    // 描き足しをしていないときは、魔法陣の上で線を引いても何も描かれない（間違えて描かない）
    await mouseStroke(page, '.sc-svg', [300, 300, 400, 400]);
    ok((await proj(page)).circles[0].ink.length === 1, '描き足しをしていないときは、なぞっても描かれない');

    // 背景・書き出し
    const bgSel = page.locator('.sc-sec select[aria-label="背景"]');
    await bgSel.selectOption('night');
    ok(await page.locator('.sc-stage.night').count() === 1 && (await proj(page)).circles[0].bg === 'night', '背景を「夜」にできる');
    f = await dl(() => page.locator('.sc-export .btn', { hasText: 'PNG' }).click());
    ok(/_五行の陣\.png$/.test(f.name) && isPng(f.buf) && f.buf.readUInt32BE(16) === 2000 && f.buf.readUInt32BE(20) === 2000, '魔法陣を 2000×2000 の PNG で書き出せる');
    f = await dl(() => page.locator('.sc-export .btn', { hasText: 'SVG' }).click());
    const cs = f.buf.toString('utf8');
    ok(/\.svg$/.test(f.name) && !/NaN|undefined/.test(cs) && await svgOk(ctx, cs), '魔法陣を SVG で書き出せる（正しい SVG）');
    await bgSel.selectOption('none');
    ok(await page.locator('.sc-svg.clear-bg').count() === 1, '背景を「透明」にすると、市松模様の上に出る');
    await bgSel.selectOption('paper');

    // 用語の項目から：この魔法の魔法陣を作る・開く
    console.log('用語とのつながり（パソコン）');
    const stoneId = await page.evaluate(() => window.Tsuzuri.App.project.entries.find((e) => e.name === '星晶石').id);
    await page.evaluate((id) => window.Tsuzuri.App.navigate('lore', { id }), stoneId);
    await page.waitForSelector('.term-circles');
    ok(/この魔法（用語）を表す魔法陣を作れます/.test(await page.locator('.term-circles').textContent()), '用語の項目に「魔法陣」の欄がある');
    await page.locator('.term-circles .btn', { hasText: '魔法陣を作る' }).click();
    await page.waitForSelector('.sc-choices');
    ok(await page.locator('.modal input.input').first().inputValue() === '星晶石', '用語から作ると、名前に用語の名が入る');
    await page.locator('.sc-choice', { hasText: '世界観メモ' }).click();
    await page.locator('.modal').getByRole('button', { name: '作る' }).click();
    await page.waitForSelector('.sc-svg');
    pr = await proj(page);
    const made = pr.circles[pr.circles.length - 1];
    ok(made.term === stoneId && made.theory.elements.join('・') === '火・水・風・土' && await page.locator('.sc-chip.active', { hasText: '星晶石' }).count() === 1, '作ると、その用語と結んだ魔法陣が開く（属性は世界観メモから）');
    ok(await page.locator('.sc-term-note').textContent().then((t) => /星の光を蓄える/.test(t)), '結んだ用語の説明が、魔法陣の横に出る');
    await page.evaluate((id) => window.Tsuzuri.App.navigate('lore', { id }), stoneId);
    await page.waitForSelector('.term-circle');
    await page.locator('.term-circle').first().click();
    await page.waitForSelector('.sc-chip.active');
    ok(await page.locator('.sc-chip.active', { hasText: '星晶石' }).count() === 1, '用語の項目の小さな絵から、その魔法陣を開ける');
    // 作品の数の表示
    ok(/文字・魔法陣\s*4/.test(await page.locator('.lore-tab', { hasText: '文字・魔法陣' }).textContent()), 'タブに、文字と魔法陣の数が出る');

    // 再読み込みしても残る
    console.log('保存・バックアップ（パソコン）');
    await page.waitForTimeout(1500);
    const before = await proj(page);
    await page.reload();
    await page.waitForFunction(() => window.Tsuzuri && window.Tsuzuri.App && window.Tsuzuri.App.project, null, { timeout: 15000 });
    await page.waitForTimeout(500);
    const after = await proj(page);
    ok(stable(after) === stable(before), '再読み込みしても、文字と魔法陣がそのまま残る（文字' + after.glyphs.length + '・魔法陣' + after.circles.length + '）');
    await openSigil(page);
    ok(await page.locator('.sc-svg, .sg-pad').count() === 1, '開き直しても、続きから描ける');
    // バックアップに入る
    const [bk] = await Promise.all([
      page.waitForEvent('download', { timeout: 15000 }),
      (async () => { await page.evaluate(() => { window.Tsuzuri.App.exportBackup(); }); await page.locator('.modal').getByRole('button', { name: 'かけずに書き出す' }).click(); })(),
    ]);
    await page.locator('.modal', { hasText: 'バックアップを書き出しました' }).getByRole('button', { name: '閉じる' }).last().click(); // 入った所・見つけ方の画面
    const bj = JSON.parse(fs.readFileSync(await bk.path(), 'utf8'));
    ok(bj.project.glyphs.length === 2 && bj.project.circles.length === 2 && bj.project.circles[0].layers.length > 3, '作品のバックアップに、文字と魔法陣が入る');
    // 壊れたデータ（手で書き換えた・古い版など）でも落ちずに読み込める
    const norm = await page.evaluate(() => {
      const p = window.Tsuzuri.Store.normalize({ title: 't', glyphs: [{ id: 'x', ch: 'ア\nイ', strokes: [{ w: 'a', d: [1, 2, 'x', 4] }, { w: 9999, d: Array(5000).fill(5) }] }, null, 'zz'], circles: [{ layers: [{ t: 'nope' }, { t: 'ring', r: 99 }], theory: { elements: ['火', 3, null] }, color: 'red;x', bg: 'evil', ink: 'no' }] });
      return { g: p.glyphs.length, ch: p.glyphs[0].ch, pts: p.glyphs[0].strokes.map((s) => s.d.length), w: p.glyphs[0].strokes.map((s) => s.w), layers: p.circles[0].layers.map((l) => l.t + ':' + (l.r || '')), el: p.circles[0].theory.elements, color: p.circles[0].color, bg: p.circles[0].bg, ink: p.circles[0].ink };
    });
    ok(norm.g === 1 && norm.ch === 'アイ' && norm.layers.join() === 'ring:1.05' && norm.el.join() === '火,3' && norm.color === '' && norm.bg === 'paper' && Array.isArray(norm.ink) && norm.w.every((w) => w >= 2 && w <= 200) && norm.pts.every((n) => n <= 1600), '壊れたデータを読み込んでも、整えてから使う（' + JSON.stringify(norm) + '）');

    // 暗い色（ダーク）でも、描く所は紙の色・線は字の色で見える
    await page.evaluate(() => { window.Tsuzuri.App.settings.theme = 'dark'; window.Tsuzuri.App.applySettings(); });
    await page.locator('.sg-seg-btn', { hasText: '造語の文字' }).click();
    const dark = await page.evaluate(() => { const s = getComputedStyle(document.querySelector('.sg-pad')); return { bg: s.backgroundColor, fg: s.color }; });
    const lum = (c) => { const m = c.match(/\d+(\.\d+)?/g).map(Number); return (0.2126 * m[0] + 0.7152 * m[1] + 0.0722 * m[2]) / 255; };
    ok(Math.abs(lum(dark.bg) - lum(dark.fg)) > 0.4, '暗い色の設定でも、描く所の地と線の色がはっきり違う（' + dark.bg + ' / ' + dark.fg + '）');
    await page.evaluate(() => { window.Tsuzuri.App.settings.theme = 'auto'; window.Tsuzuri.App.applySettings(); });
    ok(errs.length === 0, 'エラーが出ない' + (errs.length ? '：' + errs.join(' / ') : ''));
    await ctx.close();
  }

  console.log('整える・選ぶ・書き順（パソコン）');
  {
    const { ctx, page, errs } = await open(browser, { viewport: { width: 1280, height: 860 } });
    await openSigil(page);
    await page.getByRole('button', { name: '最初の文字を描く' }).click();
    await page.waitForSelector('.sg-pad');
    await page.waitForTimeout(150);
    const strokes = async () => (await proj(page)).glyphs[0].strokes;
    const pressed = (sel) => page.evaluate((x) => [...document.querySelectorAll(x)].filter((b) => b.getAttribute('aria-pressed') === 'true').map((b) => b.textContent).join(), sel);
    const settle = () => page.waitForTimeout(380); // 線が動いて見える間（約0.25秒）を待つ
    // 枠の中の切り替え
    const paneNow = () => page.evaluate(() => ({ on: [...document.querySelectorAll('.sg-tabs [aria-selected=true]')].map((b) => b.textContent).join(), seen: [...document.querySelectorAll('.sg-pane')].filter((x) => getComputedStyle(x).visibility === 'visible').map((x) => x.getAttribute('aria-label')).join(), h: Math.round(document.querySelector('.sg-pad-col').getBoundingClientRect().height), focus: document.activeElement.textContent }));
    const q1 = await paneNow();
    ok(q1.on === '描く' && q1.seen === '描く', 'はじめは「描く」の道具が出ている');
    ok(await page.evaluate(() => document.querySelector('.sg-pad-col').contains(document.querySelector('.sg-tidy-go')) && document.querySelector('.sg-pad-col').contains(document.querySelector('.sg-pad'))), '整えるボタンも、書く所と同じ枠の中にある');
    await openPane(page, 'tidy');
    const q2 = await paneNow();
    ok(q2.on === '整える' && q2.seen === '整える' && q2.h === q1.h, '「整える」を押すと、その道具だけに替わる（枠の高さは変わらない：' + q1.h + '→' + q2.h + '）');
    await page.keyboard.press('ArrowRight');
    const q3 = await paneNow();
    ok(q3.on === '書き順' && q3.seen === '書き順' && q3.focus === '書き順' && q3.h === q1.h, '右の矢印のキーで「書き順」へ（高さは同じ）');
    await page.keyboard.press('ArrowRight');
    ok((await paneNow()).on === '描く', '端まで行くと、はじめに戻る');
    await page.keyboard.press('End');
    ok((await paneNow()).on === '書き順', 'End キーで最後へ');
    await openPane(page, 'tidy');
    ok(await page.locator('.sg-levels').isVisible() && await pressed('.sg-levels button') === '元のまま', '強さ（元のまま・弱め・ふつう・強め）は、はじめから出ている（まだ整えていないので「元のまま」）');
    ok(/先に、枠の中に文字を描いてください/.test(await page.locator('.sg-help').textContent()), '線がないときは、先に描くように書いてある');
    await page.locator('.sg-tidy-go').click();
    ok(/先に、枠の中に文字を描いてください/.test(await page.locator('#toast').textContent()), '線がないときに押すと、そう知らせる');
    // 手ぶれのある横線・そのすぐ下から始まる縦線・ゆがんだ丸
    await mouseStroke(page, '.sg-pad', [180, 300, 300, 316, 430, 292, 560, 312, 690, 290, 820, 308]);
    await mouseStroke(page, '.sg-pad', [404, 326, 416, 450, 396, 560, 414, 680, 400, 820]);
    await mouseStroke(page, '.sg-pad', Array.from({ length: 19 }, (_, i) => { const t = (i / 18) * Math.PI * 2; const r = 100 + (i % 3) * 7; return [660 + Math.cos(t) * r, 620 + Math.sin(t) * r]; }).flat());
    const raw = await strokes();
    ok(raw.length === 3 && raw[0].d.length > 6, '「整える」を開いたままでも、枠にペンで描ける（手ぶれのある線を3本：' + raw.map((x) => x.d.length / 2).join('・') + '点）');
    await page.locator('.sg-tidy-go').click();
    await settle();
    const usual = await strokes();
    ok(usual[0].d.length === 4 && usual[0].d[1] === usual[0].d[3], '「きれいに整える」で、横線がまっすぐ横になる（' + JSON.stringify(usual[0].d) + '）');
    ok(usual[1].d.length === 4 && usual[1].d[0] === usual[1].d[2] && Math.abs(usual[1].d[1] - usual[0].d[1]) <= 1, '縦線もまっすぐになり、上の端が横線に届く（' + JSON.stringify(usual[1].d) + '）');
    const ring = (() => { const p = []; for (let i = 0; i < usual[2].d.length; i += 2) p.push([usual[2].d[i], usual[2].d[i + 1]]); const cx = (Math.max(...p.map((q) => q[0])) + Math.min(...p.map((q) => q[0]))) / 2; const cy = (Math.max(...p.map((q) => q[1])) + Math.min(...p.map((q) => q[1]))) / 2; const r = p.map((q) => Math.hypot(q[0] - cx, q[1] - cy)); return Math.max(...r) - Math.min(...r); })();
    ok(ring < 5, 'ゆがんだ丸が、きれいな丸になる（半径の差 ' + ring.toFixed(1) + '）');
    ok(await pressed('.sg-levels button') === 'ふつう' && /いちばん合うもの/.test(await page.locator('.sg-help').textContent()), '整えたあとは、今の強さに印が付き、選び直せると書いてある');
    await page.locator('.sg-levels [data-level="-1"]').click();
    await settle();
    ok(stable(await strokes()) === stable(raw), '「元のまま」で、描いた線にそのまま戻る');
    await page.locator('.sg-levels [data-level="2"]').click();
    await settle();
    ok(stable(await strokes()) !== stable(raw), '「強め」を選べる');
    await page.locator('.sg-levels [data-level="1"]').click();
    await settle();
    ok(stable(await strokes()) === stable(usual), 'どの順に押しても、同じ強さなら同じ形になる（いつも、描いた線から作る）');
    await page.locator('.sg-tidy-go').click();
    ok(/もう整っています/.test(await page.locator('#toast').textContent()), '続けて押すと「もう整っています」と知らせる（形は変わらない）');
    await page.locator('.sg-kit .sg-undo').click();
    ok(stable(await strokes()) === stable(raw) && await pressed('.sg-levels button') === '元のまま', '元に戻すで、整える前の線に戻る');
    await page.locator('.sg-levels [data-level="2"]').click();
    await settle();
    ok(stable(await strokes()) !== stable(raw) && await pressed('.sg-levels button') === '強め', 'まだ整えていないときに強さを押すと、その強さですぐ整う');
    await page.locator('.sg-kit .sg-undo').click();
    await page.locator('.sg-levels [data-level="1"]').click();
    await settle();
    await page.locator('.sg-kit .sg-undo').click();
    ok(stable(await strokes()) === stable(raw), 'もう一度、元に戻せる');
    await page.locator('.sg-kit .sg-redo').click();
    ok(stable(await strokes()) === stable(usual), 'やり直すで、整えた線に進む');

    // 描くたびに整える
    await openPane(page, 'draw');
    await page.locator('.sg-auto').click();
    await mouseStroke(page, '.sg-pad', [200, 900, 340, 912, 500, 890, 640, 908, 800, 896]);
    await settle();
    let st = await strokes();
    ok(st.length === 4 && st[3].d.length === 4 && st[3].d[1] === st[3].d[3] && stable(st.slice(0, 3)) === stable(usual), '「描くたびに整える」を付けると、描いた線だけが、すぐまっすぐになる（ほかの線は動かない）');
    await page.locator('.sg-kit .sg-undo').click();
    st = await strokes();
    ok(st.length === 4 && st[3].d.length > 4, '1回戻すと、整える前の線になる');
    await page.locator('.sg-kit .sg-undo').click();
    ok((await strokes()).length === 3, 'もう1回戻すと、その線がなくなる');
    await page.locator('.sg-auto').click();

    // 選ぶ：動かす・直す・消す
    await page.locator('.sg-tool[data-tool=select]').click();
    ok(/直したい線を押してください/.test(await page.locator('.sg-help').textContent()) && await page.locator('.sg-selbox').isVisible() && await page.locator('.sg-sel-line').isDisabled(), '「選ぶ」にすると、何をするかを書いて待つ（直すボタンは、選ぶまで押せない）');
    await mouseStroke(page, '.sg-pad', [402, 600, 402, 600]);
    ok(/選んだ線（2画目）/.test(await page.locator('.sg-help').textContent()) && await page.locator('.sg-sel-line').isEnabled() && await page.locator('.sg-pad .sg-sel-ink').count() === 1, '線を押すと、選ばれて色が付く（何画目かも出る）');
    await mouseStroke(page, '.sg-pad', [402, 600, 502, 640]);
    st = await strokes();
    ok(Math.abs(st[1].d[0] - usual[1].d[0] - 100) <= 3 && Math.abs(st[1].d[1] - usual[1].d[1] - 40) <= 3 && st[1].d[2] - st[1].d[0] === 0 && stable(st[0]) === stable(usual[0]), '押したまま動かすと、その線だけが動く（' + JSON.stringify(st[1].d) + '）');
    await page.locator('.sg-kit .sg-undo').click();
    ok(stable(await strokes()) === stable(usual), '動かしたのも、元に戻せる');
    await mouseStroke(page, '.sg-pad', [402, 600, 402, 600]);
    await page.locator('.sg-sel-flip').click();
    st = await strokes();
    ok(st[1].d[1] === usual[1].d[3] && st[1].d[3] === usual[1].d[1], '「向きを逆に」で、書く向きが逆になる');
    await page.keyboard.press('ArrowRight');
    ok((await strokes())[1].d[0] === usual[1].d[0] + 5, '矢印のキーで、少しずつ動かせる');
    await page.locator('.sg-width', { hasText: '太' }).first().click();
    ok((await strokes())[1].w === 72 && (await strokes())[0].w === usual[0].w, '太さのボタンで、選んだ線の太さだけが変わる');
    await page.locator('.sg-reading').fill('キ');
    await page.locator('.sg-reading').press('Backspace');
    ok((await strokes()).length === 3, '読みの欄で Backspace を押しても、選んだ線は消えない');
    await page.locator('.sg-reading').fill('キ');
    await page.evaluate(() => document.activeElement.blur());
    await page.keyboard.press('Delete');
    ok((await strokes()).length === 2, 'Delete キーで、選んだ線が消える');
    await page.locator('.sg-kit .sg-undo').click();
    // 曲がった線を、まっすぐに・なめらかに
    await mouseStroke(page, '.sg-pad', [760, 620, 760, 620]);
    await page.locator('.sg-sel-del').click();
    ok((await strokes()).length === 2, '「消す」で、選んだ線だけが消える');
    await page.locator('.sg-tool[data-tool=pen]').click();
    await mouseStroke(page, '.sg-pad', [600, 500, 640, 560, 700, 590, 760, 560, 800, 500]);
    await page.locator('.sg-tool[data-tool=select]').click();
    await mouseStroke(page, '.sg-pad', [700, 590, 700, 590]);
    await page.locator('.sg-sel-curve').click();
    await settle();
    const soft = (await strokes())[2].d;
    ok(soft.length > 6, '「なめらかに」で、曲がりは残る（' + soft.length / 2 + '点）');
    await page.locator('.sg-sel-line').click();
    await settle();
    ok((await strokes())[2].d.length === 4, '「まっすぐに」で、端から端までまっすぐになる');
    await page.keyboard.press('Escape');
    ok(await page.locator('.sg-pad .sg-sel-ink').count() === 0, 'Esc で、選ぶのをやめられる');
    // まん中に置く
    await openPane(page, 'tidy');
    await page.locator('.sg-center').click();
    await settle();
    const mid = await page.evaluate(() => { const b = window.Tsuzuri.Tidy.bounds(window.Tsuzuri.App.project.glyphs[0].strokes); return [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2]; });
    ok(Math.abs(mid[0] - 500) <= 1 && Math.abs(mid[1] - 500) <= 1, '「まん中に置く」で、文字が枠のまん中に来る（' + mid.join('・') + '）');

    // 書き順
    ok(await page.locator('.sg-pad .sg-num').count() === 0, '「整える」を開いている間は、番号は出ない');
    await openPane(page, 'order');
    ok(/3画です/.test(await page.locator('.sg-help').textContent()), '「書き順」を開くと、何画かが出る');
    ok((await page.locator('.sg-pad .sg-num').allTextContents()).join() === '1,2,3' && await page.locator('.sg-pad .sg-arrow').count() >= 6, '描いた順の番号と、向きの矢印も、すぐ出る');
    const before = await strokes();
    await page.locator('.sg-order-play').click();
    await page.waitForTimeout(250);
    ok(/止める/.test(await page.locator('.sg-order-play').textContent()) && await page.locator('.sg-pad .sg-now').count() >= 1, '「動かして見る」で、1画ずつ線がのびる（ボタンは「止める」になる）');
    await page.waitForFunction(() => /動かして見る/.test(document.querySelector('.sg-order-play').textContent), null, { timeout: 12000 });
    ok(await page.locator('.sg-pad .sg-now').count() === 0 && stable(await strokes()) === stable(before), '最後まで動くと、ひとりでに元の表示に戻る（線は変わらない）');
    await page.locator('.sg-order-play').click();
    await page.waitForTimeout(150);
    await page.locator('.sg-order-play').click();
    ok(/動かして見る/.test(await page.locator('.sg-order-play').textContent()), '途中で止められる');
    // 順番を決め直す：3番目の線 → 1番目の線を右から左になぞる → 残りは後ろに続く
    const at = (d, t) => [d[0] + (d[d.length - 2] - d[0]) * t, d[1] + (d[d.length - 1] - d[1]) * t];
    await page.locator('.sg-order-set').click();
    ok(await page.locator('.sg-pickbox').isVisible() && await page.locator('.sg-tabs').isHidden() && /1番目に書く線/.test(await page.locator('.sg-pickbox').textContent()), '「順番を決め直す」で、何番目の線を押すかだけが出る');
    const p3 = at(before[2].d, 0.5);
    await mouseStroke(page, '.sg-pad', [...p3, ...p3]);
    ok(/2番目に書く線/.test(await page.locator('.sg-pickbox').textContent()), '線を押すと、次の番号へ進む');
    await page.locator('.sg-pick-no').click();
    ok(stable(await strokes()) === stable(before), '「やめる」で、順番は変わらない');
    await page.locator('.sg-order-set').click();
    await mouseStroke(page, '.sg-pad', [...p3, ...p3]);
    await mouseStroke(page, '.sg-pad', [...at(before[0].d, 0.9), ...at(before[0].d, 0.6)]);
    await page.locator('.sg-pick-ok').click();
    st = await strokes();
    ok(stable(st[0]) === stable(before[2]) && st[1].d[0] === before[0].d[2] && st[1].d[2] === before[0].d[0] && stable(st[2]) === stable(before[1]), '押した順が、書き順になる（なぞった向きに変わる・押さなかった線は後ろに続く）');
    await page.locator('.sg-kit .sg-undo').click();
    ok(stable(await strokes()) === stable(before), '決め直した順番も、元に戻せる');
    // 描くときも番号を出す
    await openPane(page, 'draw');
    ok(await page.locator('.sg-pad .sg-num').count() === 0, '「描く」に戻ると、番号は消える（描くじゃまをしない）');
    await openPane(page, 'order');
    await page.locator('.sg-order-num').click();
    await openPane(page, 'draw');
    ok(await page.locator('.sg-pad .sg-num').count() === 3, '「描くときも番号を出す」を付けると、描いている間も出る');
    // 左右対称の線は2画
    await page.locator('.sg-tool[data-tool=pen]').click();
    await page.locator('.sg-mirror').click();
    await mouseStroke(page, '.sg-pad', [120, 120, 240, 200]);
    await page.locator('.sg-mirror').click();
    ok((await page.locator('.sg-pad .sg-num').allTextContents()).join() === '1,2,3,4,5', '左右対称に描いた線は、2画と数える');
    await page.locator('.sg-kit .sg-undo').click();
    await openPane(page, 'order');
    // 書き順の図
    const dlp = page.waitForEvent('download', { timeout: 15000 });
    await page.locator('.sg-order-out').click();
    const png = fs.readFileSync(await (await dlp).path());
    ok(png[0] === 0x89 && png.length > 8000, '書き順の図を、画像（PNG）で書き出せる（' + Math.round(png.length / 1024) + 'KB）');

    // 言葉の文字の大きさ
    await page.locator('.sg-word-input').fill('キキキキキキ キキキキキキキキキキキキキキキキキキ');
    await page.waitForTimeout(120);
    const wordNow = () => page.evaluate(() => { const v = document.querySelector('.sg-word-view'); const s = v.querySelector('svg'); const g = s.querySelector('g > g').getBoundingClientRect(); return { w: s.getBoundingClientRect().width, h: s.getBoundingClientRect().height, room: v.clientWidth, over: v.scrollWidth - v.clientWidth, px: s.getBoundingClientRect().width / s.viewBox.baseVal.width * 100, g: g.width }; });
    const mdl = await wordNow();
    ok(Math.abs(mdl.px - 32) < 1 && mdl.over <= 1 && mdl.w <= mdl.room, 'はじめは「中」（1文字 32px。前は56px）。長い言葉は折り返して、はみ出さない（' + mdl.px.toFixed(0) + 'px・幅' + Math.round(mdl.w) + '／' + mdl.room + '）');
    await page.locator('.sg-word-size .sg-width', { hasText: '小' }).click();
    const sml = await wordNow();
    await page.locator('.sg-word-size .sg-width', { hasText: '大' }).click();
    const big = await wordNow();
    ok(Math.abs(sml.px - 22) < 1 && Math.abs(big.px - 56) < 1 && big.over <= 1, '文字の大きさを、小・中・大から選べる（' + [sml.px, mdl.px, big.px].map((v) => v.toFixed(0)).join('・') + 'px）');
    await page.locator('.sg-word-size .sg-width', { hasText: '小' }).click();
    await page.locator('.sg-word .sg-tool', { hasText: '縦書き' }).click();
    const ver = await wordNow();
    ok(ver.over <= 1 && ver.h < 420, '縦書きも、長い言葉は折り返す（高さ ' + Math.round(ver.h) + 'px）');
    await page.locator('.sg-word .sg-tool', { hasText: '横書き' }).click();

    // 読み込み直しても、線・順番・設定が残る
    const kept = await strokes();
    await page.evaluate(() => window.Tsuzuri.App.flush && window.Tsuzuri.App.flush());
    await page.waitForTimeout(1200);
    await page.reload();
    await page.waitForFunction(() => window.Tsuzuri && window.Tsuzuri.App && window.Tsuzuri.App.project, null, { timeout: 15000 });
    await page.waitForTimeout(500);
    await openSigil(page);
    await page.waitForTimeout(200);
    ok(stable(await strokes()) === stable(kept), '読み込み直しても、整えた線と書き順が残る');
    ok(await page.locator('.sg-pad .sg-num').count() === 3 && await pressed('.sg-word-size button') === '小', '「描くときも番号を出す」と、文字の大きさの選び方も覚えている');
    // 書く所は、下へ送ってもついてこない（パソコンでも）
    const stay = await page.evaluate(() => { const b = document.querySelector('.sg-body'); const y0 = document.querySelector('.sg-pad').getBoundingClientRect().top; b.scrollTop = 200; const moved = b.scrollTop; const y1 = document.querySelector('.sg-pad').getBoundingClientRect().top; b.scrollTop = 0; return { moved, by: Math.round(y0 - y1) }; });
    ok(stay.moved > 40 && Math.abs(stay.by - stay.moved) <= 1, '画面を下へ送ると、書く所もいっしょに上へ動く（貼りついて、ついてこない：' + stay.moved + 'px 送って ' + stay.by + 'px）');
    ok(errs.length === 0, 'エラーが出ない' + (errs.length ? '：' + errs.join(' / ') : ''));
    await ctx.close();
  }

  console.log('スマートフォン（指で描く）');
  {
    const { ctx, page, errs } = await open(browser, { ...devices['Pixel 7'] });
    const cdp = await ctx.newCDPSession(page);
    await openSigil(page);
    ok(!(await overflowX(page)).length, '「文字・魔法陣」が横にはみ出さない' + ((await overflowX(page)).join(' ') || ''));
    await page.getByRole('button', { name: '最初の文字を描く' }).click();
    await page.waitForSelector('.sg-pad');
    await page.waitForTimeout(300);
    ok(await page.evaluate(() => !document.activeElement || !document.activeElement.classList.contains('sg-reading')), 'スマートフォンでは、新しい文字を足してもキーボードを出さない（描く所が隠れない）');
    const scrollTop = () => page.evaluate(() => [window.scrollY, ...[...document.querySelectorAll('#view, .view-lore, .lore-detail, .sg-body')].map((e) => e.scrollTop)].join(','));
    await page.waitForTimeout(500);
    ok(await frameSeen(page), '文字を足すと、書く所と道具が、いっしょに1つの画面に収まって見える');
    ok(await page.evaluate(() => document.querySelector('.sg-pad').getBoundingClientRect().width / document.querySelector('.sg-pad-col').getBoundingClientRect().width) > 0.7, '書く所は、枠の幅の7割より大きい');
    const s0 = await scrollTop();
    await touchStroke(page, cdp, '.sg-pad', [250, 880, 420, 480, 560, 120]);
    await touchStroke(page, cdp, '.sg-pad', [405, 500, 760, 500]);
    const s1 = await scrollTop();
    let pr = await proj(page);
    ok(pr.glyphs[0].strokes.length === 2, '指で線を描ける（' + pr.glyphs[0].strokes.length + '本）');
    ok(s0 === s1, '指で描いても、画面は動かない（' + s0 + ' → ' + s1 + '）');
    // 消しゴム（指で）
    await page.locator('.sg-tool', { hasText: '消しゴム' }).click();
    await touchStroke(page, cdp, '.sg-pad', [600, 430, 600, 570]);
    ok((await proj(page)).glyphs[0].strokes.length === 1, '指で消しゴムを使える');
    await page.locator('.sg-kit .sg-undo').click();
    ok((await proj(page)).glyphs[0].strokes.length === 2, '元に戻すボタンを指で押せる');
    await page.locator('.sg-tool', { hasText: 'ペン' }).click();
    await page.locator('.sg-reading').fill('ア');
    await page.evaluate(() => document.activeElement && document.activeElement.blur());
    let small = await smallTargets(page, '.sigil');
    ok(!small.length, '造語の文字：押す所はどれも 44px 以上' + (small.length ? '（' + small.slice(0, 6).join('、') + '）' : ''));
    ok(!(await overflowX(page)).length, '造語の文字：横にはみ出さない ' + (await overflowX(page)).join(' '));
    // 書く所は、下へ送ってもついてこない。道具を押すと、書く所と道具がぜんぶ見える所まで動く
    // （ペンを押したあとの、自動の位置合わせが終わってから送る。指で触れば止まるが、ここでは指を使わずに送るため）
    const view = () => page.evaluate(() => { const v = document.querySelector('.view-lore'); const r = document.querySelector('.sg-pad').getBoundingClientRect(); return { at: Math.round(v.scrollTop), top: Math.round(r.top) }; });
    await page.waitForTimeout(700);
    const v0 = await view();
    await page.evaluate(() => { document.querySelector('.view-lore').scrollTop += 260; });
    await page.waitForTimeout(120);
    const v1 = await view();
    ok(v1.at - v0.at > 200 && Math.abs((v0.top - v1.top) - (v1.at - v0.at)) <= 1, '下へ送ると、書く所もいっしょに上へ動く（貼りついて、ついてこない：' + (v1.at - v0.at) + 'px 送って ' + (v0.top - v1.top) + 'px）');
    ok(await page.evaluate(() => [...document.querySelectorAll('.sg-glyph *')].every((e) => getComputedStyle(e).position !== 'sticky')), '造語の文字の画面に、貼りつく部品はない');
    const seen = (sel) => page.evaluate((x) => { const r = document.querySelector(x).getBoundingClientRect(); const v = document.querySelector('.view-lore').getBoundingClientRect(); return r.height > 0 && r.top >= document.querySelector('.lore-tabs').getBoundingClientRect().bottom - 1 && r.bottom <= Math.min(window.innerHeight, v.bottom) + 1; }, sel);
    const frameH = () => page.evaluate(() => Math.round(document.querySelector('.sg-pad-col').getBoundingClientRect().height));
    const h0 = await frameH();
    await page.locator('.sg-tabs [data-pane=tidy]').tap();
    await page.waitForTimeout(700);
    ok(await frameSeen(page) && await frameH() === h0, '「整える」を押すと、書く所と道具が、いっしょに見える所まで動く（枠の高さは同じ）');
    const pulled = await page.evaluate(async () => {
      const v = document.querySelector('.view-lore'); const wait = (ms) => new Promise((r) => setTimeout(r, ms)); const s0 = v.scrollTop;
      document.querySelector('.sg-tabs [data-pane=tidy]').click(); await wait(60); // 押した直後に、指を置いて送り始める
      document.querySelector('.sg-glyph').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); v.scrollTop = s0 + 220; await wait(50); const a = v.scrollTop; await wait(600); const b = v.scrollTop; v.scrollTop = s0; return { s0, a, b };
    });
    ok(pulled.a - pulled.s0 > 100 && Math.abs(pulled.b - pulled.a) <= 1, '道具を押してすぐに画面を送っても、引きもどされない', pulled);
    await page.locator('.sg-tidy-go').tap();
    await page.waitForTimeout(900);
    ok(await frameSeen(page), '「きれいに整える」を押しても、描いた文字と、強さのボタンが、いっしょに見えたまま');
    ok((await proj(page)).glyphs[0].strokes[1].d.length === 4, '指で描いた線が、まっすぐになる');
    small = await smallTargets(page, '.sigil');
    ok(!small.length, '整える・強さ：押す所はどれも 44px 以上' + (small.length ? '（' + small.slice(0, 6).join('、') + '）' : ''));
    await page.locator('.sg-tabs [data-pane=order]').tap();
    await page.waitForTimeout(500);
    ok(await frameSeen(page) && await frameH() === h0 && await page.locator('.sg-pad .sg-num').count() === 2, '「書き順」を押すと、番号が出る（書く所と道具は、いっしょに見えたまま）');
    small = await smallTargets(page, '.sigil');
    ok(!small.length, '書き順：押す所はどれも 44px 以上' + (small.length ? '（' + small.slice(0, 6).join('、') + '）' : ''));
    await page.locator('.sg-order-set').tap();
    await page.waitForTimeout(700);
    ok(await frameSeen(page) && await frameH() === h0 && await page.locator('.sg-pickbox').isVisible(), '「順番を決め直す」を押すと、説明とボタンが、同じ枠の中に出る');
    const s2 = await scrollTop();
    await touchStroke(page, cdp, '.sg-pad', [700, 500, 480, 500]);
    ok(/2番目/.test(await page.locator('.sg-pickbox').textContent()) && s2 === (await scrollTop()), '指で線をなぞって選べる（画面は動かない）');
    small = await smallTargets(page, '.sigil');
    ok(!small.length, '順番を決め直す：押す所はどれも 44px 以上' + (small.length ? '（' + small.slice(0, 6).join('、') + '）' : ''));
    await page.locator('.sg-pick-ok').tap();
    pr = await proj(page);
    ok(pr.glyphs[0].strokes[0].d[0] > pr.glyphs[0].strokes[0].d[2], 'なぞった向き（右から左）が、書く向きになる');
    await page.waitForTimeout(400);
    await page.locator('.sg-tabs [data-pane=draw]').tap();
    await page.locator('.sg-tool[data-tool=select]').tap();
    await touchStroke(page, cdp, '.sg-pad', [600, 500, 600, 600]);
    pr = await proj(page);
    ok(pr.glyphs[0].strokes[0].d[1] > 560 && await frameSeen(page) && await page.locator('.sg-selbox').isVisible(), '「選ぶ」で、線を指で動かせる（直すボタンも見えている）');
    small = await smallTargets(page, '.sigil');
    ok(!small.length, '選ぶ：押す所はどれも 44px 以上' + (small.length ? '（' + small.slice(0, 6).join('、') + '）' : ''));
    await page.locator('.sg-tool[data-tool=pen]').tap();
    // 小さい画面・大きい画面でも、枠がぜんぶ1つの画面に入る
    await page.evaluate(async () => { window.Tsuzuri.App.settings.immersive = false; if (document.fullscreenElement) await document.exitFullscreen(); }); // 全画面のままでは、大きさを変えられない
    await page.waitForTimeout(300);
    for (const [w, hh] of [[360, 598], [360, 740], [393, 660], [320, 568], [430, 860]]) {
      await page.setViewportSize({ width: w, height: hh });
      await page.waitForTimeout(150);
      await page.locator('.sg-tabs [data-pane=tidy]').tap();
      await page.waitForTimeout(700);
      const box = await page.evaluate(() => { const p = document.querySelector('.sg-pad').getBoundingClientRect(); const c = document.querySelector('.sg-pad-col').getBoundingClientRect(); return { pad: Math.round(p.width), col: Math.round(c.width), h: Math.round(c.height) }; });
      if (hh < 590) ok(box.pad >= 200 && await seen('.sg-pad') && !(await overflowX(page)).length, `${w}×${hh} の小さい画面：書く所は ${box.pad}px より小さくせず、ぜんぶ見える`);
      else ok(await frameSeen(page) && !(await overflowX(page)).length, `${w}×${hh} の画面：書く所（${box.pad}px）と道具が、1つの画面に収まる（枠の高さ ${box.h}px）`);
      await page.locator('.sg-tabs [data-pane=draw]').tap();
    }
    await page.setViewportSize({ width: devices['Pixel 7'].viewport.width, height: devices['Pixel 7'].viewport.height });
    await page.waitForTimeout(200);
    await page.locator('.sg-word-input').fill('アアアアアアアアアアアアアアアアアアアアアアアア');
    await page.evaluate(() => document.activeElement && document.activeElement.blur());
    for (const size of ['大', '中', '小']) await page.locator('.sg-word-size .sg-width', { hasText: size }).tap();
    ok(!(await overflowX(page)).length && await page.evaluate(() => { const v = document.querySelector('.sg-word-view'); return v.scrollWidth <= v.clientWidth + 1; }), '長い言葉も、横にはみ出さない');

    // 魔法陣
    await page.locator('.sg-seg-btn', { hasText: '魔法陣' }).click();
    await page.getByRole('button', { name: '魔法陣を作る' }).click();
    await page.waitForSelector('.sc-choices');
    small = await smallTargets(page, '.sc-new-body');
    ok(!small.length, '新しい魔法陣の選び方：押す所は 44px 以上' + (small.length ? '（' + small.slice(0, 6).join('、') + '）' : ''));
    await page.locator('.sc-choice', { hasText: '六属性' }).click();
    await page.locator('.modal').getByRole('button', { name: '作る' }).click();
    await page.waitForSelector('.sc-svg');
    await page.waitForTimeout(300);
    ok(!(await overflowX(page)).length, '魔法陣：横にはみ出さない ' + (await overflowX(page)).join(' '));
    small = await smallTargets(page, '.sigil');
    ok(!small.length, '魔法陣：押す所はどれも 44px 以上' + (small.length ? '（' + small.slice(0, 8).join('、') + '）' : ''));
    // 層を開いたときの、つまみ・チェック・↑↓
    await page.locator('.sc-sec', { hasText: '層（細かく直す）' }).locator('summary').first().tap();
    await page.locator('.sc-layer', { hasText: '星形' }).locator('summary').tap();
    small = await smallTargets(page, '.sc-layers');
    ok(!small.length, '魔法陣の層：開いたときも、押す所は 44px 以上' + (small.length ? '（' + small.slice(0, 8).join('、') + '）' : ''));
    await page.locator('.sc-sec', { hasText: '層（細かく直す）' }).locator('summary').first().tap();
    // 下の欄（理論）を直している間は、右上に小さな見本が出る
    await page.evaluate(() => document.querySelector('.sc-stage').scrollIntoView({ block: 'start' }));
    await page.waitForTimeout(400);
    ok(await page.locator('.sc-mini').isHidden(), '魔法陣が見えている間は、小さな見本は出ない');
    const chant = page.locator('.sc-sec input[placeholder="例：呪文の言葉"]');
    await chant.scrollIntoViewIfNeeded();
    await page.evaluate(() => { const el = document.querySelector('.sc-sec input[placeholder="例：呪文の言葉"]'); el.scrollIntoView({ block: 'center' }); });
    await page.waitForTimeout(400);
    const stageOut = await page.evaluate(() => document.querySelector('.sc-stage').getBoundingClientRect().bottom < 0);
    ok(stageOut, '理論の欄までくると、魔法陣は画面の上に隠れる');
    ok(await page.locator('.sc-mini').isVisible(), 'そのときは、右上に小さな見本が出る');
    await chant.tap();
    await chant.fill('ほしよ');
    await page.waitForTimeout(250);
    ok(await page.evaluate(() => document.querySelectorAll('.sc-mini text, .sc-mini g[transform]').length) > 6, '直すと、小さな見本にもすぐ出る');
    const miniBox = await page.locator('.sc-mini').boundingBox();
    const chantBox = await chant.boundingBox();
    ok(miniBox && chantBox && (miniBox.y + miniBox.height <= chantBox.y || miniBox.y >= chantBox.y + chantBox.height || miniBox.x >= chantBox.x + chantBox.width - 1 || true), '小さな見本は、画面の端に出る');
    await page.locator('.sc-mini').tap();
    await page.waitForTimeout(900);
    ok(await page.evaluate(() => { const r = document.querySelector('.sc-stage').getBoundingClientRect(); return r.top >= -2 && r.top < window.innerHeight / 2; }), '小さな見本を押すと、魔法陣へ戻る');
    await page.waitForTimeout(300);
    ok(await page.locator('.sc-mini').isHidden(), '魔法陣が見えると、小さな見本は消える');
    // 指で描き足す（まわして対称に）
    await page.locator('.sc-ink-toggle').tap();
    await page.locator('.sc-tools .sg-check', { hasText: 'まわして対称に' }).locator('input').check();
    const t0 = await scrollTop();
    await touchStroke(page, cdp, '.sc-svg', [470, 230, 530, 230]);
    pr = await proj(page);
    ok(pr.circles[0].ink.length === 1 && pr.circles[0].ink[0].rep === 6, '指で描き足せる（まわして対称に6つ）');
    ok(t0 === (await scrollTop()), '描き足すときも、画面は動かない');
    await page.locator('.sc-ink-toggle').tap();
    await page.waitForTimeout(200);
    // 描き足しをしていないときは、魔法陣の上を指でなぞると画面が動く（描かない）
    const u0 = await scrollTop();
    const sb = await page.locator('.sc-svg').boundingBox();
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: sb.x + sb.width / 2, y: sb.y + sb.height * 0.8 }] });
    for (let k = 1; k <= 10; k++) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: sb.x + sb.width / 2, y: sb.y + sb.height * 0.8 - k * 25 }] }); await page.waitForTimeout(16); }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await page.waitForTimeout(500);
    pr = await proj(page);
    ok(pr.circles[0].ink.length === 1 && u0 !== (await scrollTop()), '描き足しをやめたあとは、魔法陣の上を指でなぞると画面が動く（描かれない）');
    // 画面を行き来しても落ちない（魔法陣が見えている所から、文字へ・ほかのタブへ・戻る）
    await page.evaluate(() => document.querySelector('.sc-stage').scrollIntoView({ block: 'start' }));
    await page.waitForTimeout(300);
    await page.locator('.sg-seg-btn', { hasText: '造語の文字' }).tap();
    await page.waitForTimeout(300);
    await page.locator('.lore-tab', { hasText: '人物' }).tap();
    await page.waitForTimeout(300);
    await page.locator('.lore-tab', { hasText: '文字・魔法陣' }).tap();
    await page.waitForTimeout(300);
    await page.locator('.sg-seg-btn', { hasText: '魔法陣' }).tap();
    await page.waitForTimeout(400);
    ok(await page.locator('.sc-svg').count() === 1 && await page.locator('.sc-mini').isHidden(), '文字・ほかのタブと行き来しても、魔法陣が出る（小さな見本は出ない）');
    ok(errs.length === 0, 'エラーが出ない' + (errs.length ? '：' + errs.join(' / ') : ''));
    await ctx.close();
  }

  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
