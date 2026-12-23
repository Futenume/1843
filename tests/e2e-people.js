// 人物の「種族・民族・国籍」と「ギフト・特別な力」の確認（任意）。Playwright が必要です。
//   node tools/build.mjs のあとで python3 -m http.server 8765 &   （リポジトリ直下で）
//   node tests/e2e-people.js            E2E_ONLY=form,gifts,map,pc で、一部だけ
// ・form：5つの欄（種族・平均寿命・人種・民族・国籍）の見出しのとなりに、意味がいつも見える。札で選ぶ・もう一度押すと外れる。
//   ほかの人物と同じ平均寿命にする・年齢を人間にあてはめた目安・地図の国から国籍を選ぶ。3つの色あいで字がはっきり読める・44px 以上・横にはみ出さない
// ・gifts：力を足す・例から足す・たたむ・消して戻す・読み直しても残る。資料パネル・書き出し・印刷・検索・辞書の「作品の中」にも出る
// ・map：国籍の「地図で国を足す」→ 国を囲む → 名前を付ける → 国籍にして戻る。この国の人物・まとめて選ぶ・国の名前を変えると国籍も変わる。
//   ふつうに領域を描いたとき・「詳細」を閉じて描いたとき・地図が1枚もないとき・横画面
// ・pc：2列に並ぶ・キーボードで選べる・マウスで同じことができる
const { chromium } = require('playwright');
const ONLY = (process.env.E2E_ONLY || '').split(',').filter(Boolean);
const on = (g) => !ONLY.length || ONLY.includes(g);
function ok(c, m) { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) process.exitCode = 1; }
const BASE = process.env.BASE_URL || 'http://127.0.0.1:8765/index.html';
const PHONE = { viewport: { width: 360, height: 740 }, hasTouch: true, isMobile: true };
const SIDE = { viewport: { width: 780, height: 360 }, hasTouch: true, isMobile: true };

async function open(browser, options) {
  const ctx = await browser.newContext(options);
  await ctx.addInitScript(() => {
    if (!/^http/.test(location.protocol)) return;
    ['tourAutoStarted', 'tourOffered', 'tipsOff', 'renameNoticed'].forEach((k) => localStorage.setItem('tsuzuri.' + k, 'true'));
    localStorage.setItem('tsuzuri.tutorialVer', '4');
  });
  await ctx.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/ERR_FAILED|fonts/.test(m.text())) errs.push(m.text()); });
  await page.goto(BASE);
  await ready(page);
  await page.getByRole('button', { name: 'サンプル作品を開く' }).click();
  await page.waitForSelector('.editor-input');
  await page.waitForTimeout(300);
  const t = { ctx, page, errs, touch: !!options.hasTouch };
  t.press = async (loc) => { await loc.scrollIntoViewIfNeeded(); if (t.touch) await loc.tap(); else await loc.click(); await page.waitForTimeout(120); };
  return t;
}
const ready = (page) => page.waitForFunction(() => window.Tsuzuri && Tsuzuri.App && Tsuzuri.App.openProject && !document.querySelector('.boot'), null, { timeout: 20000 });
/** 人物・場所などを開く */
async function item(page, name) {
  await page.evaluate((n) => { const e = Tsuzuri.App.project.entries.find((x) => x.name.startsWith(n)); Tsuzuri.App.navigate('lore', { id: e.id }); }, name);
  await page.waitForFunction((n) => { const i = document.querySelector('.entry-name-input'); return i && i.value.startsWith(n); }, name);
  await page.waitForTimeout(200);
}
const fields = (page, name) => page.evaluate((n) => { const e = Tsuzuri.App.project.entries.find((x) => x.name.startsWith(n)); return Object.assign({}, e.fields, { gifts: e.gifts ? JSON.parse(JSON.stringify(e.gifts)) : null }); }, name);
const cell = (page, key) => page.locator(`.field-cell[data-field="${key}"]`);
const chip = (page, key, label) => cell(page, key).locator('.pick-chip', { hasText: label });
const chips = (page, key) => cell(page, key).locator('.pick-chip').evaluateAll((els) => els.filter((x) => x.offsetParent).map((x) => x.textContent + (x.getAttribute('aria-pressed') === 'true' ? '●' : '')));
const toastText = (page) => page.evaluate(() => { const t = document.querySelector('#toast.show'); return t ? t.textContent : ''; });
const hidden = (page) => page.waitForFunction(() => !document.querySelector('#toast.show'), null, { timeout: 9000 }).catch(() => {});
/** 字と、その後ろの色の濃さの比（読めるはっきりさ。4.5 以上） */
const contrast = (page, sel) => page.evaluate((sel) => {
  const rgb = (s) => (s.match(/[\d.]+/g) || []).map(Number);
  const lum = (c) => { const f = c.slice(0, 3).map((v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }); return 0.2126 * f[0] + 0.7152 * f[1] + 0.0722 * f[2]; };
  return [...document.querySelectorAll(sel)].filter((e) => e.offsetParent && e.textContent.trim()).map((e) => {
    let bg = [255, 255, 255];
    for (let x = e; x; x = x.parentElement) { const b = rgb(getComputedStyle(x).backgroundColor); if (b.length && (b.length < 4 || b[3] === 1)) { bg = b; break; } }
    const [a, b] = [lum(rgb(getComputedStyle(e).color)), lum(bg)].sort((x, y) => y - x);
    return (a + 0.05) / (b + 0.05);
  }).reduce((m, v) => Math.min(m, v), 99);
}, sel);
async function drag(t, pts) {
  const { page, ctx } = t;
  if (t.touch) {
    const cdp = await ctx.newCDPSession(page);
    const at = (q) => [{ x: q[0], y: q[1] }];
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: at(pts[0]) });
    for (const q of pts.slice(1)) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: at(q) }); await page.waitForTimeout(12); }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  } else {
    await page.mouse.move(...pts[0]); await page.mouse.down();
    for (const q of pts.slice(1)) { await page.mouse.move(...q); await page.waitForTimeout(8); }
    await page.mouse.up();
  }
  await page.waitForTimeout(350);
}
/** 地図の上に、丸く囲む線 */
async function ring(t, fx, fy, r) {
  const b = await t.page.evaluate(() => {
    const c = document.querySelector('.map-canvas').getBoundingClientRect();
    const i = document.querySelector('.map-inspector').getBoundingClientRect();
    return { x: c.left, y: c.top, w: c.width, h: (i.height && i.top > c.top + 80 && i.left <= c.left + 2 ? i.top : c.bottom) - c.top };
  });
  const cx = b.x + b.w * fx; const cy = b.y + b.h * fy;
  return Array.from({ length: 21 }, (_, k) => [cx + Math.cos((k / 20) * Math.PI * 2) * r, cy + Math.sin((k / 20) * Math.PI * 2) * r * 0.7]);
}
const mapReady = async (page) => { await page.waitForSelector('.map-canvas'); await page.waitForTimeout(1200); };
/** その物が、隠れずに画面に見えているか（「詳細」の下に切れていないか） */
const seen = (page, sel) => page.evaluate((sel) => {
  const el = document.querySelector(sel);
  if (!el) return false;
  const r = el.getBoundingClientRect();
  if (!(r.width && r.height)) return false;
  return [[r.left + 4, r.top + 4], [r.right - 4, r.bottom - 4], [(r.left + r.right) / 2, (r.top + r.bottom) / 2]].every(([x, y]) => { const e = document.elementFromPoint(x, y); return e && (el.contains(e) || e.contains(el)); });
}, sel);
/** 地図の領域の名前（サンプルには、はじめから生き物のすみかが1つある） */
const areas = (page) => page.evaluate(() => Tsuzuri.App.project.maps[0].areas.filter((a) => !a.creature).map((a) => a.name));
const nations = (page) => page.evaluate(() => Tsuzuri.App.project.entries.filter((e) => e.type === 'character').map((e) => e.fields.nation || ''));

async function form(browser) {
  console.log('スマートフォン：種族・平均寿命・人種・民族・国籍の欄');
  const t = await open(browser, PHONE);
  const { page, press } = t;
  await item(page, 'リオ');
  const heads = await page.$$eval('.entry-form .form-section', (els) => els.map((x) => x.firstChild.textContent));
  const i = heads.indexOf('種族・民族・国籍');
  ok(i > heads.indexOf('基本') && i < heads.indexOf('外見') && heads.indexOf('ギフト・特別な力') === heads.findIndex((x) => x.startsWith('出自')) + 1, `見出しの順（${heads.slice(0, 7).join('・')}）`);
  const toc = await page.$$eval('.form-toc-chip', (els) => els.map((x) => x.textContent));
  ok(toc.includes('種族・民族・国籍') && toc.includes('ギフト・特別な力'), '目次からも飛べる');
  const means = await page.$$eval('.field-cell[data-field]', (els) => els.map((x) => [x.querySelector('.field-word').textContent, x.querySelector('.field-mean').textContent, x.querySelector('.field-mean').offsetHeight > 0]));
  ok(means.map((m) => m[0]).join('・') === '種族・平均寿命・人種・民族・国籍' && means.every((m) => m[1].length >= 6 && m[2]), `5つの欄の見出しのとなりに、意味がいつも見える（${means.map((m) => m[0] + '＝' + m[1]).join('／')}）`);
  const help = page.locator('.word-help');
  ok(!(await help.evaluate((x) => x.open)), 'くわしい説明は、はじめはたたんである');
  await press(help.locator('summary'));
  const words = await help.locator('dt').allTextContents();
  ok(await help.evaluate((x) => x.open) && words.join('・') === '種族・人種・民族・国籍・平均寿命', `押すと、言葉のちがいが読める（${words.join('・')}）`);
  for (const theme of ['light', 'dark', 'sepia']) {
    await page.evaluate((x) => { document.documentElement.dataset.theme = x; }, theme);
    await page.waitForTimeout(350);
    const c = await contrast(page, '.field-word, .field-mean, .word-help summary, .word-list dt, .word-list dd, .word-ex, .pick-note, .pick-chip .pick-label, .gift-intro');
    ok(c >= 4.5, `${theme}：新しい所の字は、どれもはっきり読める（いちばん低い所で ${c.toFixed(1)}：1）`);
  }
  await page.evaluate(() => { document.documentElement.dataset.theme = 'light'; });
  await press(help.locator('summary'));

  console.log('スマートフォン：札で選ぶ');
  ok((await chips(page, 'race')).join('|') === '人間●|エルフ|ドワーフ|獣人|魔族', `種族の札（${(await chips(page, 'race')).join('・')}）。いま書いてあるものに色が付く`);
  await press(chip(page, 'race', 'エルフ'));
  ok((await fields(page, 'リオ')).race === 'エルフ' && await cell(page, 'race').locator('input').inputValue() === 'エルフ' && (await chips(page, 'race')).includes('エルフ●'), '押すと、欄に入る');
  ok(await page.evaluate(() => !/INPUT|TEXTAREA/.test(document.activeElement.tagName)), '札を押しても、欄に字を打つ状態にならない（キーボードが急に出ない）');
  await press(chip(page, 'race', 'エルフ'));
  ok((await fields(page, 'リオ')).race === '' && !(await chips(page, 'race')).some((x) => x.endsWith('●')), 'もう一度押すと、外れる');
  await cell(page, 'race').locator('input').fill('ドワーフ');
  ok((await chips(page, 'race')).includes('ドワーフ●'), '字で書いても、同じ札に色が付く');
  await press(chip(page, 'race', '人間'));
  ok((await chips(page, 'lifespan')).join('|') === '約84年（今の日本の人間）', '人間なら、今の日本の平均寿命を選べる');
  await item(page, 'セレナ');
  await cell(page, 'race').locator('input').fill('エルフ');
  await cell(page, 'lifespan').locator('input').fill('1000年');
  await cell(page, 'ethnic').locator('input').fill('森の民');
  await item(page, 'リオ');
  ok((await chips(page, 'ethnic')).join() === '森の民', 'ほかの人物に書いた民族を、札で選べる');
  await press(chip(page, 'race', 'エルフ'));
  ok((await chips(page, 'lifespan')).join() === '1000年（セレナ・ヴァルトと同じ）', '同じ種族の人物と、平均寿命をそろえられる');
  await press(chip(page, 'lifespan', '1000年'));
  const note = () => cell(page, 'lifespan').locator('.pick-note').textContent();
  ok((await fields(page, 'リオ')).lifespan === '1000年' && /人間なら1歳くらい/.test(await note()), `年齢（16歳）と合わせた目安が出る（${await note()}）`);
  const age = page.locator('.entry-form .field', { hasText: '年齢' }).first().locator('input');
  await age.fill('320');
  ok(/人間なら27歳くらい/.test(await note()), `年齢を直すと、目安もすぐ変わる（${await note()}）`);
  await age.fill('1200');
  ok(/平均寿命より上/.test(await note()), `平均寿命より上の年齢（${await note()}）`);
  await age.fill('16');

  console.log('スマートフォン：国籍');
  ok((await chips(page, 'nation')).join() === 'エルミナ王国●', '地図にある国が札に出る。いまの国籍に色が付く');
  await page.evaluate(() => {
    const m = Tsuzuri.App.project.maps[0];
    m.areas.push({ id: 'tA', name: 'ガラン帝国', color: '#5f4b8b', opacity: 0.2, points: [[10, 10], [40, 10], [40, 40]] }, { id: 'tB', name: '黒霧の森', color: '#335533', opacity: 0.2, points: [[50, 10], [80, 10], [80, 40]] });
    Tsuzuri.App.touch();
  });
  await item(page, 'セレナ'); await item(page, 'リオ');
  ok((await chips(page, 'nation')).join() === 'ガラン帝国,エルミナ王国●', '地図で国を足すと、すぐに選べる');
  await press(chip(page, 'nation', 'ガラン帝国'));
  ok((await fields(page, 'リオ')).nation === 'エルミナ王国／ガラン帝国', '2つ以上も選べる');
  await press(chip(page, 'nation', 'エルミナ王国'));
  ok((await fields(page, 'リオ')).nation === 'ガラン帝国', 'もう一度押した国だけ外れる');
  await press(cell(page, 'nation').locator('.btn', { hasText: 'ほか1件を見る' }));
  ok((await chips(page, 'nation')).join() === 'ガラン帝国●,エルミナ王国,黒霧の森', '国ではなさそうな地名は、押したら出る');
  const small = await page.evaluate(() => [...document.querySelectorAll('.field-cell button, .word-help > summary, .gifts button, .gift > summary')].filter((x) => x.offsetParent && x.getBoundingClientRect().height < 43.5).map((x) => x.textContent + Math.round(x.getBoundingClientRect().height)));
  ok(!small.length, `押す所は、どれも 44px 以上（${small.join('・') || 'なし'}）`);
  for (const w of [360, 320]) {
    await page.setViewportSize({ width: w, height: 640 });
    await page.waitForTimeout(250);
    const over = await page.evaluate(() => [document.scrollingElement.scrollWidth - document.documentElement.clientWidth, ...[...document.querySelectorAll('.field-cell, .gifts, .word-help')].map((x) => Math.round(x.getBoundingClientRect().right - document.documentElement.clientWidth))].reduce((a, b) => Math.max(a, b), -99));
    ok(over <= 0, `幅 ${w}px でも、横にはみ出さない（${over}）`);
  }
  await page.setViewportSize(PHONE.viewport);
  await page.evaluate(() => Tsuzuri.App.flush ? Tsuzuri.App.flush() : null);
  await page.waitForFunction(() => /保存済み/.test(document.body.textContent), null, { timeout: 8000 }).catch(() => {});
  await page.waitForTimeout(600);
  await page.reload();
  await ready(page);
  await page.waitForFunction(() => window.Tsuzuri.App.project, null, { timeout: 10000 });
  const f = await fields(page, 'リオ');
  ok(f.race === 'エルフ' && f.lifespan === '1000年' && f.nation === 'ガラン帝国', `読み直しても残っている（${f.race}・${f.lifespan}・${f.nation}）`);
  // 現代の日本が舞台のとき
  await page.evaluate(() => { Tsuzuri.App.project.rules.setting = Object.assign({}, Tsuzuri.App.project.rules.setting, { kind: 'japan' }); });
  await item(page, 'ガルド');
  ok(!(await chips(page, 'race')).includes('ドワーフ') && (await chips(page, 'nation')).includes('日本'), `現代の日本が舞台なら、種族の例は出さず、国籍に「日本」が出る（${(await chips(page, 'race')).join('・')}／${(await chips(page, 'nation')).join('・')}）`);
  ok(!t.errs.length, '画面のエラーなし ' + JSON.stringify(t.errs.slice(0, 3)));
  await t.ctx.close();
}

async function gifts(browser) {
  console.log('スマートフォン：ギフト・特別な力');
  const t = await open(browser, PHONE);
  const { page, press } = t;
  await item(page, 'リオ');
  const box = page.locator('.gifts');
  ok(/転生/.test(await box.locator('.gift-intro').textContent()) && !(await box.locator('.gift').count()), 'はじめは、何を書く所かの説明と「力を足す」だけ');
  await press(box.locator('.btn', { hasText: '力を足す' }));
  const card = box.locator('.gift').first();
  ok(await card.evaluate((x) => x.open) && await page.evaluate(() => document.activeElement.closest('.gift') && document.activeElement.placeholder === '例：鑑定'), '押すとカードが開き、「名前」から書ける');
  await page.keyboard.type('星の声');
  const field = (label) => card.locator('.field', { hasText: label }).locator('input, textarea').first();
  await field('できること').fill('遠くの星の声が\n聞こえる');
  await field('だれから・いつ').fill('生まれたとき');
  await field('強さ・ランク').fill('弱い');
  await field('使う条件').fill('夜だけ');
  await field('代償').fill('しばらく眠くなる');
  await press(card.locator('.pick-chip', { hasText: '生まれつきの力' }));
  ok(/生まれたときから持っている力/.test(await card.locator('.gift-mean').textContent()), '種類を選ぶと、その意味が出る');
  const g0 = (await fields(page, 'リオ')).gifts;
  ok(g0.length === 1 && g0[0].name === '星の声' && g0[0].kind === '生まれつきの力' && g0[0].limit === '夜だけ' && g0[0].cost === 'しばらく眠くなる', `書いたことが入る（${JSON.stringify(g0[0])}）`);
  await press(card.locator('summary'));
  ok(!(await card.evaluate((x) => x.open)) && await card.locator('.gift-kind').textContent() === '生まれつきの力' && await card.locator('.gift-name').textContent() === '星の声' && await card.locator('.gift-line').textContent() === '遠くの星の声が 聞こえる', 'たたむと、種類・名前・できることが1つの札に');
  await press(box.locator('.chip', { hasText: '＋鑑定' }));
  ok(await box.locator('.gift').count() === 2 && await box.locator('.gift[open] .gift-name').textContent() === '鑑定' && await page.evaluate(() => !/INPUT|TEXTAREA/.test(document.activeElement.tagName)), '例から足すと、できることも入る（キーボードは急に出ない）');
  ok(!(await box.locator('.gift-sugg').textContent()).includes('鑑定'), '足した例は、候補から消える');
  for (const theme of ['light', 'dark', 'sepia']) {
    await page.evaluate((x) => { document.documentElement.dataset.theme = x; }, theme);
    await page.waitForTimeout(350);
    const c = await contrast(page, '.gift-kind, .gift-name, .gift-line, .gift-mean, .gift .pick-note, .gift .pick-label, .gift .field-label');
    ok(c >= 4.5, `${theme}：カードの字がはっきり読める（${c.toFixed(1)}：1）`);
  }
  await page.evaluate(() => { document.documentElement.dataset.theme = 'light'; });
  const small = await page.evaluate(() => [...document.querySelectorAll('.gifts button, .gift > summary, .gifts .input')].filter((x) => x.offsetParent && x.getBoundingClientRect().height < 43.5).map((x) => x.textContent + Math.round(x.getBoundingClientRect().height)));
  ok(!small.length, `押す所と書く欄は、どれも 44px 以上（${small.join('・') || 'なし'}）`);
  await press(box.locator('.gift').nth(0).locator('summary'));
  await press(box.locator('.gift').nth(0).locator('.btn', { hasText: 'この力を削除' }));
  ok((await fields(page, 'リオ')).gifts.map((g) => g.name).join() === '鑑定' && /星の声.*削除しました/.test(await toastText(page)), `消すと知らせが出る（${await toastText(page)}）`);
  await page.locator('.toast-action').tap();
  await page.waitForTimeout(200);
  ok((await fields(page, 'リオ')).gifts.map((g) => g.name).join() === '星の声,鑑定' && await box.locator('.gift').count() === 2, '「元に戻す」で、もとの場所に戻る');
  await press(box.locator('.btn', { hasText: 'もう1つ足す' })); // 何も書かないカード
  ok(await box.locator('.gift').count() === 3, '何個でも足せる');
  const out = await page.evaluate(() => {
    const p = Tsuzuri.App.project; const e = p.entries.find((x) => x.name.startsWith('リオ'));
    return { panel: Tsuzuri.Lore.summaryList(e, p).textContent, lines: Tsuzuri.LoreFormat.entryLines(e, p).filter((x) => /ギフト|生まれつき|種族|国籍/.test(x)), book: Tsuzuri.Lore.bookRoot(p, { character: true }).textContent };
  });
  ok(/生まれつきの力「星の声」/.test(out.panel) && /ギフト「鑑定」/.test(out.panel) && /種族人間/.test(out.panel), '書く画面の資料パネルに出る');
  ok(out.lines.join('|') === '  - 種族: 人間|  - 国籍: エルミナ王国|  - 生まれつきの力「星の声」: 遠くの星の声が 聞こえる／だれから・いつ：生まれたとき／強さ・ランク：弱い／使う条件・できないこと：夜だけ／代償・弱点：しばらく眠くなる|  - ギフト「鑑定」: 見た人や物の、名前・性質・強さが分かる', `書き出しと AI にも渡る（${out.lines.length}行。何も書いていないカードは出さない）`);
  ok(/生まれつきの力「星の声」/.test(out.book) && /代償・弱点：しばらく眠くなる/.test(out.book), '印刷する設定資料集に出る');
  await page.waitForTimeout(1500);
  await page.reload();
  await ready(page);
  await page.waitForFunction(() => window.Tsuzuri.App.project, null, { timeout: 10000 });
  ok((await fields(page, 'リオ')).gifts.map((g) => g.name).join() === '星の声,鑑定', '読み直しても残る（何も書いていないカードは消える）');
  await page.evaluate(() => Tsuzuri.App.navigate('lore'));
  await page.waitForSelector('.lore-tab');
  await page.locator('.lore-tab', { hasText: '人物' }).first().tap();
  await page.waitForTimeout(250);
  await page.locator('.lore-list-pane input[type="search"], .lore-list-pane input').first().fill('夜だけ');
  await page.waitForTimeout(500);
  const found = await page.$$eval('.entry-list .entry-item', (els) => els.map((x) => x.textContent));
  ok(found.length === 1 && /リオ/.test(found[0]) && /生まれつきの力/.test(found[0]), `一覧の検索で、力の中身からも見つかる（${found.join('／')}）`);
  ok(!t.errs.length, '画面のエラーなし ' + JSON.stringify(t.errs.slice(0, 3)));
  await t.ctx.close();
}

async function mapFlow(browser, name, options) {
  console.log(`${name}：国籍の「地図で国を足す」から、国を描いて戻るまで`);
  const t = await open(browser, options);
  const { page, press } = t;
  await page.evaluate(() => { const k = 'tsuzuri.mapPref'; const v = JSON.parse(localStorage.getItem(k) || '{}'); v.tool = 'select'; localStorage.setItem(k, JSON.stringify(v)); });
  await page.reload(); await ready(page); await page.waitForFunction(() => window.Tsuzuri.App.project);
  await item(page, 'リオ');
  await press(cell(page, 'nation').locator('.btn', { hasText: '地図で国を足す' }));
  await mapReady(page);
  const tool = await page.evaluate(() => { const b = document.querySelector('.map-tool.active'); const r = b.getBoundingClientRect(); const e = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return [b.dataset.tool, b.contains(e)]; });
  ok(tool[0] === 'area' && tool[1], '国の形を囲む道具（領域）が選んである。道具の列も、そこが見える所まで動く');
  ok(await seen(page, '.errand p') && /リオ・アルベイン/.test(await page.locator('.errand p').textContent()), `だれのために何をするかが見える（${await page.locator('.errand p').textContent()}）`);
  ok(await seen(page, '.errand .btn'), '「人物に戻る」も見える');
  await drag(t, await ring(t, 0.4, 0.5, 46));
  await page.waitForSelector('.area-new', { timeout: 5000 }).catch(() => {});
  ok((await areas(page)).join('|') === '' && (await areas(page)).length === 1 && await seen(page, '.area-new input'), '囲むと、名前を付ける欄が見える所に出る');
  ok(!(await page.locator('.area-new .btn-primary').count()), '名前を書くまでは「国籍にして戻る」を出さない');
  await page.locator('.area-new input').fill('ガラン帝国');
  await page.waitForTimeout(150);
  ok(await seen(page, '.area-new .btn-primary') && /「ガラン帝国」を国籍にして戻る/.test(await page.locator('.area-new .btn-primary').textContent()), '名前を書くと、「国籍にして戻る」が見える所に出る');
  await press(page.locator('.area-new .btn-primary'));
  await page.waitForSelector('.field-cell[data-field="nation"]');
  await page.waitForTimeout(500);
  ok((await fields(page, 'リオ')).nation === 'エルミナ王国／ガラン帝国' && (await chips(page, 'nation')).join() === 'ガラン帝国●,エルミナ王国●', `人物に戻り、国籍に入っている（${(await fields(page, 'リオ')).nation}）`);
  ok(await seen(page, '.field-cell[data-field="nation"] input'), '国籍の欄が見える所に戻る');
  ok(await page.evaluate(() => JSON.parse(localStorage.getItem('tsuzuri.mapPref')).tool) === 'select', '地図の道具は、もとの道具（選択）に戻る');

  console.log(`${name}：この国の人物・名前を変える`);
  const openArea = async (n) => {
    await page.evaluate((n) => { const m = Tsuzuri.App.project.maps[0]; Tsuzuri.App.pendingMapFocus = { mapId: m.id, areaId: m.areas.find((a) => a.name === n).id }; Tsuzuri.App.navigate('map', { id: m.id }); }, n);
    await mapReady(page);
  };
  await openArea('ガラン帝国');
  const folk = () => page.$$eval('.residents .pick-chip', (els) => els.map((x) => x.textContent).join('・'));
  ok(await folk() === 'リオ・アルベイン' && !(await page.locator('.errand').count()), `国を選ぶと、この国の人物が出る（${await folk()}）`);
  await press(page.locator('.residents .btn', { hasText: '人物を選ぶ' }));
  await press(page.locator('.residents-list .check', { hasText: 'セレナ' }));
  await press(page.locator('.residents-list .check', { hasText: 'リオ' }));
  await press(page.locator('.modal-footer .btn-primary'));
  ok((await nations(page)).join('|') === 'エルミナ王国|エルミナ王国／ガラン帝国|エルミナ王国' && await folk() === 'セレナ・ヴァルト', `まとめて選び直せる（${(await nations(page)).join('｜')}）`);
  await page.locator('.toast-action').click();
  await page.waitForTimeout(200);
  ok((await nations(page)).join('|') === 'エルミナ王国／ガラン帝国|エルミナ王国|エルミナ王国' && await folk() === 'リオ・アルベイン', '「元に戻す」で、もとの国籍に戻る');
  await hidden(page);
  const nm = page.locator('.map-inspector input[data-focus]').first();
  await nm.scrollIntoViewIfNeeded();
  await nm.fill('新ガラン共和国');
  ok((await nations(page))[0] === 'エルミナ王国／ガラン帝国', '書いている途中では、国籍は変えない');
  await nm.press('Tab');
  await page.waitForTimeout(500);
  ok((await nations(page))[0] === 'エルミナ王国／新ガラン共和国' && /国籍もいっしょに直しました.*1人/.test(await toastText(page)), `書き終えると、国籍もいっしょに変わって知らせる（${await toastText(page)}）`);
  await page.locator('.toast-action').click();
  await page.waitForTimeout(200);
  ok((await nations(page))[0] === 'エルミナ王国／ガラン帝国', '国籍だけを元に戻せる');
  await page.evaluate(() => { Tsuzuri.App.project.entries.find((e) => e.name.startsWith('リオ')).fields.nation = '新ガラン共和国'; });
  // この国の人物を押すと、その人物へ
  await openArea('新ガラン共和国');
  await press(page.locator('.residents .pick-chip').first());
  await page.waitForSelector('.entry-name-input');
  ok((await page.locator('.entry-name-input').inputValue()).startsWith('リオ'), '人物の札を押すと、その人物が開く');
  ok(!t.errs.length, '画面のエラーなし ' + JSON.stringify(t.errs.slice(0, 3)));
  await t.ctx.close();
}

async function mapMore(browser) {
  console.log('スマートフォン：ふつうに領域を描いたとき');
  const t = await open(browser, PHONE);
  const { page, press } = t;
  await page.evaluate(() => Tsuzuri.App.navigate('map'));
  await mapReady(page);
  await page.locator('.map-tool[data-tool="area"]').scrollIntoViewIfNeeded();
  await page.locator('.map-tool[data-tool="area"]').tap();
  await page.waitForTimeout(300);
  ok(/囲むと、名前を付けられます/.test(await page.locator('.map-inspector').textContent()) && !(await page.locator('.errand').count()), '領域の道具に、名前を付けられることが書いてある');
  await drag(t, await ring(t, 0.42, 0.5, 44));
  const inp = page.locator('.area-new input');
  ok(await seen(page, '.area-new input'), '囲むと、名前の欄が出る');
  await inp.fill('砂の王国');
  await inp.press('Enter');
  await page.waitForTimeout(300);
  ok(/「砂の王国」を、人物の「国籍」で選べる/.test(await toastText(page)), `国らしい名前なら、国籍で選べると知らせる（${await toastText(page)}）`);
  await hidden(page);
  await page.locator('.map-topbar button[title^="元に戻す"]').tap();
  await page.waitForTimeout(400);
  ok((await areas(page)).join('|') === '' && (await areas(page)).length === 1 && await page.locator('.area-new input').inputValue() === '', '「元に戻す」で、名前を付ける前に戻る');
  await page.locator('.map-topbar button[title^="元に戻す"]').tap();
  await page.waitForTimeout(400);
  ok((await areas(page)).length === 0 && !(await page.locator('.area-new').count()), 'もう一度で、囲む前に戻る（名前の欄もしまう）');
  // 「詳細」を閉じて描いたとき
  await page.locator('.map-inspector button[title="パネルを閉じる"]').tap();
  await page.waitForTimeout(300);
  await drag(t, await ring(t, 0.42, 0.42, 44));
  ok(/領域を描きました/.test(await toastText(page)), '「詳細」を閉じて描いたときは、お知らせから名前を付けられる');
  await page.locator('.toast-action').tap();
  await page.waitForTimeout(400);
  ok(await seen(page, '.area-new input') && await page.evaluate(() => !!document.activeElement.closest('.area-new')), '押すと、名前の欄が開いて、すぐ書ける');
  await page.keyboard.type('黒い森');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(300);
  ok(!/国籍/.test(await toastText(page)), '国ではなさそうな名前では、国籍の知らせを出さない');
  await page.locator('.map-tool[data-tool="select"]').scrollIntoViewIfNeeded();
  await page.locator('.map-tool[data-tool="select"]').tap();
  await page.locator('.map-tool[data-tool="area"]').scrollIntoViewIfNeeded();
  await page.locator('.map-tool[data-tool="area"]').tap();
  await page.waitForTimeout(200);
  ok(!(await page.locator('.area-new').count()), 'ほかの道具に替えると、名前の欄はしまう');

  console.log('スマートフォン：場所・組織の国');
  await item(page, 'エルミナ王国');
  const links = () => page.$$eval('.backlinks', (els) => els.map((x) => x.textContent).join(' '));
  ok(/国籍がこの国の人物.*リオ.*セレナ.*ガルド/.test(await links()), '場所の「国」に、この国の人物が並ぶ');
  await page.locator('.entry-name-input').fill('エルミナ連邦');
  await page.locator('.entry-name-input').press('Tab');
  await page.waitForTimeout(300);
  ok((await nations(page)).every((x) => x === 'エルミナ王国'), '地図に同じ名前の国が残っているうちは、国籍を変えない');
  await page.evaluate(() => { const m = Tsuzuri.App.project.maps[0]; m.labels.find((l) => l.text === 'エルミナ王国').text = 'エルミナ連邦'; Tsuzuri.App.navigate('lore'); });
  await page.waitForTimeout(400);
  ok((await nations(page)).every((x) => x === 'エルミナ連邦'), `地図の国名も変わると、国籍も変わる（${(await nations(page)).join('・')}）`);
  await item(page, '王国騎士団');
  ok(!/国籍がこの国/.test(await links()), '国ではない組織には出さない');

  console.log('スマートフォン：地図が1枚もないとき');
  await page.evaluate(() => { const p = Tsuzuri.App.project; p.maps = []; p.lastMapId = null; Tsuzuri.App.touch(); });
  await item(page, 'リオ');
  await page.evaluate(() => { const p = Tsuzuri.App.project; p.entries = p.entries.filter((e) => e.type === 'character'); p.entries.forEach((e) => { e.fields.nation = ''; }); });
  await item(page, 'セレナ'); await item(page, 'リオ');
  ok(/地図で国に名前を付けると、ここから選べる/.test(await cell(page, 'nation').textContent()), '国が1つもないときは、どうすれば選べるかを書いておく');
  await press(cell(page, 'nation').locator('.btn', { hasText: '地図で国を足す' }));
  await page.waitForSelector('.map-empty');
  await press(page.locator('.map-empty .btn-primary'));
  await page.waitForSelector('.modal');
  await page.waitForTimeout(300);
  await press(page.locator('.modal-footer .btn-primary'));
  await mapReady(page);
  await page.waitForSelector('.errand', { timeout: 20000 }).catch(() => {});
  ok(await page.evaluate(() => (document.querySelector('.map-tool.active') || {}).dataset.tool) === 'area' && await page.locator('.errand').count() === 1, '新しい地図を作ると、続きから（国を囲む道具と、だれの国籍か）');
  // 寄り道をしたら、忘れる
  await item(page, 'リオ');
  await page.evaluate(() => { Tsuzuri.App.pendingMapFocus = { mapId: null, tool: 'area', person: 'x' }; Tsuzuri.App.navigate('write'); });
  await page.waitForTimeout(300);
  ok(await page.evaluate(() => Tsuzuri.App.pendingMapFocus) === null, '地図を開かずにほかの画面へ行ったら、頼みごとは忘れる');
  ok(!t.errs.length, '画面のエラーなし ' + JSON.stringify(t.errs.slice(0, 3)));
  await t.ctx.close();
}

async function pc(browser) {
  console.log('PC：欄の並び・キーボード');
  const t = await open(browser, { viewport: { width: 1280, height: 800 } });
  const { page } = t;
  await item(page, 'リオ');
  const r = await page.evaluate(() => Object.fromEntries([...document.querySelectorAll('.field-cell[data-field]')].map((x) => { const a = x.querySelector('input').getBoundingClientRect(); const l = x.querySelector('.field-label').getBoundingClientRect(); return [x.dataset.field, { x: Math.round(a.left), y: Math.round(a.top), w: Math.round(a.width), l: Math.round(l.top), lh: Math.round(l.height) }]; })));
  ok(r.race.y === r.lifespan.y && r.race.l === r.lifespan.l && r.humanRace.y === r.ethnic.y && r.race.x === r.humanRace.x && r.nation.w > r.race.w * 1.9, `2つずつ並び、高さがそろう。国籍は横いっぱい（${JSON.stringify(r)}）`);
  ok(Object.values(r).every((x) => x.lh < 26), '見出しと意味は1行に収まる');
  await chip(page, 'race', 'ドワーフ').focus();
  await page.keyboard.press('Enter');
  ok((await fields(page, 'リオ')).race === 'ドワーフ' && await chip(page, 'race', 'ドワーフ').getAttribute('aria-pressed') === 'true', 'キーボードでも選べる');
  await page.keyboard.press('Tab');
  const ring = await page.evaluate(() => { const a = document.activeElement; const s = getComputedStyle(a); return [a.className, s.outlineStyle, s.outlineWidth]; });
  ok(/pick-chip/.test(ring[0]) && ring[1] !== 'none', `いまの場所が分かる枠が出る（${ring.join(' ')}）`);
  const g = page.locator('.gifts');
  await g.locator('.chip', { hasText: '＋アイテムボックス' }).click();
  const pair = await page.evaluate(() => { const f = [...document.querySelectorAll('.gift[open] .gift-body .field-cell')].map((x) => x.querySelector('.input').getBoundingClientRect()); return [Math.round(f[0].top) === Math.round(f[1].top), Math.round(f[3].top) === Math.round(f[4].top), f[2].width > f[0].width * 1.9]; });
  ok(pair.every(Boolean), `カードの中も2列にそろう（${pair}）`);
  await t.ctx.close();
}

(async () => {
  const browser = await chromium.launch();
  if (on('form')) await form(browser);
  if (on('gifts')) await gifts(browser);
  if (on('map')) { await mapFlow(browser, 'スマートフォン', PHONE); await mapFlow(browser, '横画面', SIDE); await mapMore(browser); }
  if (on('pc')) { await pc(browser); await mapFlow(browser, 'PC', { viewport: { width: 1280, height: 800 } }); }
  await browser.close();
  console.log(process.exitCode ? '✗ 失敗があります' : '人物の欄とギフト：OK');
})().catch((e) => { console.error('確認失敗', e.message); process.exit(1); });
