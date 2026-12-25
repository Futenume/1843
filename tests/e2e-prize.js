// 「新人賞に応募する」：賞の一覧 → 決まりを確かめる → その賞の形のファイルを作る → 公式ページを開く。
//   python3 -m http.server 8765 &   （リポジトリ直下で） のあとに  node tests/e2e-prize.js
//   組だけを動かすとき：E2E_ONLY=list,make,send,print,look node tests/e2e-prize.js
// ・list  … 締切の近い順・受付中と次の回・ジャンル・長さに合う賞だけ・日がたったときの知らせ・芥川賞の説明
// ・make  … 賞の形の Word・テキスト（題・ペンネーム・あらすじ・字下げ・ルビ）。本名や住所は、ファイルに入るだけで残さない。あらすじは、作品のものを書きかえない
// ・send  … 公式ページだけが新しいタブで開く。投稿サイトから応募する賞。どこにも送らない
// ・print … 印刷：Android の Chrome は、印刷の画面を出してすぐ afterprint を送り、あとからページを取りに来る。それでも中身が消えない（プレビュー・設定資料集も）
// ・look  … 幅320pxのスマートフォンから横画面・パソコンまで、はみ出さない・押しやすい大きさ・読める濃さ
// （本物のサイトには何も送らない。外への通信は、このテストの中で受け止める）
const { chromium } = require('playwright');
const fs = require('fs');
const BASE = process.env.BASE_URL || 'http://127.0.0.1:8765/index.html';
const ONLY = (process.env.E2E_ONLY || '').split(',').filter(Boolean);
const want = (g) => !ONLY.length || ONLY.includes(g);
let ng = 0;
const ok = (c, m, x) => { if (!c) ng++; console.log((c ? '  ✓ ' : '  ✗ ') + m + (c || x === undefined ? '' : '　→ ' + JSON.stringify(x))); };
const MENU = '新人賞に応募する（公募の一覧・応募の形）';
const PC = { viewport: { width: 1280, height: 820 } };
const PHONE = { viewport: { width: 412, height: 860 }, isMobile: true, hasTouch: true };
const ANDROID = 'Mozilla/5.0 (Linux; Android 14; SM-S911Q) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36';

/** day … 今日の日付（決めると、時計を止める。締切の並びが、いつ試しても同じになるように） */
async function setup(browser, dev, { theme, day, work } = {}) {
  const ctx = await browser.newContext(Object.assign({ serviceWorkers: 'block', locale: 'ja-JP', timezoneId: 'Asia/Tokyo', permissions: ['clipboard-read', 'clipboard-write'], acceptDownloads: true }, dev));
  await ctx.addInitScript((t) => {
    if (!/^http/.test(location.protocol)) return;
    try {
      ['tourAutoStarted', 'tourOffered', 'renameNoticed', 'tipsOff'].forEach((k) => localStorage.setItem('tsuzuri.' + k, 'true'));
      localStorage.setItem('tsuzuri.tutorialVer', '4'); localStorage.setItem('tsuzuri.newsSeen', '"2999-01-01"');
      if (t) localStorage.setItem('tsuzuri.settings', JSON.stringify({ theme: t }));
    } catch (e) { /* なし */ }
  }, theme);
  const out = [];
  await ctx.route((u) => !/^(127\.0\.0\.1|localhost)$/.test(u.hostname), (r) => {
    const q = r.request();
    if (/fonts\.(googleapis|gstatic)\.com/.test(q.url())) return r.abort();
    out.push({ url: q.url(), method: q.method(), ref: q.headers().referer || '' });
    return r.fulfill({ status: 200, contentType: 'text/html', body: '<title>外のページ（テスト用）</title>' });
  });
  const page = await ctx.newPage(); const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  await page.addInitScript(() => { window.__csp = []; document.addEventListener('securitypolicyviolation', (e) => window.__csp.push(e.violatedDirective + ' ' + e.blockedURI)); });
  if (day) await page.clock.setFixedTime(new Date(day + 'T10:00:00+09:00'));
  await page.goto(BASE);
  await page.waitForFunction(() => window.Tsuzuri && Tsuzuri.App && Tsuzuri.App.openProject && document.querySelector('.home-feedback') && !document.getElementById('boot'));
  if (work !== null) {
    await page.evaluate(async (w) => {
      const S = Tsuzuri.Store; const p = S.newProject('ひみつの題名'); const line = '　|星晶石《せいしょうせき》を、《《決して》》手放すな。\n「行こう！」\n　彼は、3日後に旅立った。\n';
      p.chapters[0].title = '一の話'; p.chapters[0].body = line.repeat(w.n || 40);
      p.chapters.push(Object.assign({}, p.chapters[0], { id: 'ch-two', title: '二の話', body: '　二つめの話です。\n'.repeat(30) }));
      if (w.net) p.chapters.forEach((c) => { c.body = c.body.replace(/^　/gm, ''); });
      p.synopsis = w.syn == null ? '星の石を拾った少年が、旅に出る。' : w.syn;
      p.author = w.author || '';
      await S.saveProject(p); await Tsuzuri.App.openProject(p.id, w.route || 'write');
    }, work || {});
    await page.waitForFunction(() => document.querySelector('.editor-input, .view-lore, .home'));
  }
  return { ctx, page, out, errs, press: (loc) => (dev.isMobile ? loc.tap() : loc.click()) };
}
const clip = (page) => page.evaluate(() => navigator.clipboard.readText());
const toastText = (page) => page.evaluate(() => (document.getElementById('toast') || {}).textContent || '');
const project = (page) => page.evaluate(() => JSON.parse(JSON.stringify(Tsuzuri.App.project)));
const openList = async (page, id) => {
  await page.evaluate((x) => { document.querySelectorAll('.modal-overlay').forEach((o) => o.querySelector('.modal-header button[title="閉じる"]').click()); Tsuzuri.PrizeDialog.open(x ? { id: x } : undefined); }, id);
  await page.waitForSelector(id ? '.prize-one' : '.prize-list');
};
/** 見本とページ数が出るまで待つ */
const ready = (page) => page.waitForFunction(() => { const c = document.querySelector('.prize-one .prize-count b'); return c && c.textContent; });
const rows = (page) => page.evaluate(() => [...document.querySelectorAll('.prize-groups > *')].map((g) => ({ name: (g.querySelector('h3, summary') || g).textContent, ids: [...g.querySelectorAll('.prize-item')].map((b) => b.dataset.id) })));
const save = async (page, act) => { const [d] = await Promise.all([page.waitForEvent('download'), act()]); return { name: d.suggestedFilename(), data: fs.readFileSync(await d.path()) }; };
/** Word の中の、文章だけを取り出す（夢筆の Word は、圧縮しないで入れてある） */
const wordText = (buf) => { const s = buf.toString('utf8'); const i = s.indexOf('<w:body>'); return s.slice(i, s.indexOf('</w:body>', i)).replace(/<w:rt>[\s\S]*?<\/w:rt>/g, '').replace(/<\/w:p>/g, '\n').replace(/<[^>]+>/g, ''); };

async function list(browser, name, dev) {
  console.log('一覧（' + name + '）');
  const { ctx, page, out, errs, press } = await setup(browser, dev, { day: '2026-12-26', work: {} });
  await press(page.locator('#top-actions button[title="書き出し・バックアップ"]'));
  await press(page.getByText(MENU));
  await page.waitForSelector('.prize-list');
  let s = await page.evaluate(() => ({ title: document.querySelector('.modal-header h2').textContent, lead: document.querySelector('.prize-lead').textContent, focus: document.activeElement.className, top: document.querySelector('.modal-body').scrollTop }));
  await page.waitForFunction(() => document.activeElement && document.activeElement.classList.contains('prize-lead'));
  ok(s.title === '新人賞に応募する' && /送るのは、賞の公式ページから、自分で行います。夢筆からは、どこにも送りません。/.test(s.lead) && s.top === 0, '書き出しのメニューから開く。はじめに「どこにも送らない」と書いてある', s);
  const data = await page.evaluate(() => Object.fromEntries(Tsuzuri.Prizes.LIST.map((z) => [z.id, Object.assign({ g: z.g }, Tsuzuri.Prizes.state(z, '2026-12-26'))])));
  let g = await rows(page);
  const now = g[0].ids; const due = now.map((id) => data[id].due || '9999');
  ok(/^いま応募できる賞（\d+）$/.test(g[0].name) && now.length > 20 && now.every((id) => ['open', 'always'].includes(data[id].kind)) && due.every((d, i) => !i || due[i - 1] <= d), `いま応募できる賞が、締切の近い順に並ぶ（${now.length}）`, g[0]);
  ok(/これから受付が始まる賞/.test(g[1].name) && g[1].ids.every((id) => data[id].kind === 'soon') && /次の回を待つ賞/.test(g[2].name) && g.flatMap((x) => x.ids).length === Object.keys(data).length && new Set(g.flatMap((x) => x.ids)).size === Object.keys(data).length, 'これから始まる賞・次の回を待つ賞も、分けて全部出す', g.map((x) => x.name + x.ids.length));
  s = await page.evaluate(() => [...document.querySelectorAll('.prize-group:first-child .prize-item')].slice(0, 6).map((b) => ({ when: b.querySelector('.prize-when').textContent, near: !!b.querySelector('.is-near'), fit: (b.querySelector('.prize-fit') || {}).textContent, len: (b.querySelector('.prize-len') || {}).textContent })));
  ok(s[0].when === '締切：2026年12月31日（木） あと5日' && s[0].near && /足りません（いま\d+ページ）/.test(s[0].fit) && /字×\d+行で/.test(s[0].len), '締切・のこりの日数・長さの決まり・この作品に合うかが、一目で分かる', s[0]);
  // ジャンル
  await page.locator('.prize-filters select').selectOption('lit');
  g = await rows(page);
  ok(g.flatMap((x) => x.ids).length > 5 && g.flatMap((x) => x.ids).every((id) => data[id].g.split(' ').includes('lit')), 'ジャンルで選べる', g);
  await page.keyboard.press('Escape'); await page.waitForFunction(() => !document.querySelector('.prize')); await openList(page);
  ok((await page.locator('.prize-filters select').inputValue()) === 'lit', '選んだジャンルを覚えている');
  // 芥川賞
  await press(page.locator('.prize-famous > summary'));
  s = await page.locator('.prize-famous .prize-more-in').innerText();
  ok(/応募はできません。/.test(s) && /芥川賞は雑誌にのった純文学から、直木賞は本になったエンタメ小説から/.test(s) && /ハンチバック/.test(s), '芥川賞・直木賞には応募できないことと、めざす道を書いてある', s);
  await page.locator('.prize-filters select').selectOption('');
  await press(page.locator('.prize-lit'));
  g = await rows(page);
  ok((await page.locator('.prize-filters select').inputValue()) === 'lit' && g[0].ids.every((id) => data[id].g.split(' ').includes('lit')) && await page.evaluate(() => !document.querySelector('.prize-famous').open), '「純文学・文芸の賞を見る」で、その一覧になる');
  await page.locator('.prize-filters select').selectOption('');
  // 長さ：1話だけにすると、短い賞に合う
  const lenOf = () => page.locator('.prize-now').textContent();
  const before = await lenOf();
  await press(page.locator('.prize-only input'));
  s = await page.evaluate(() => [...document.querySelectorAll('.prize-item .prize-fit')].map((e) => e.className + e.textContent));
  ok(s.length > 0 && s.every((x) => /is-ok/.test(x)), `「この長さに合う賞だけ」で、合う賞だけになる（${s.length}）`, s);
  await page.locator('.prize-work select').selectOption('ch-two');
  ok((await lenOf()) !== before && /いまの長さ：240字（400字詰めの原稿用紙で、2枚）/.test(await lenOf()), '応募する話を選ぶと、その話の長さで比べ直す', await lenOf());
  await press(page.locator('.prize-only input')); await page.locator('.prize-work select').selectOption('');
  // 賞を開いて、戻る：押した所へ
  const row = page.locator('.prize-item[data-id="rampo"]'); await row.scrollIntoViewIfNeeded(); await page.waitForTimeout(80);
  const top = await page.evaluate(() => document.querySelector('.modal-body').scrollTop);
  await press(row); await page.waitForSelector('.prize-one[data-id="rampo"]');
  s = await page.evaluate(() => { const o = [...document.querySelectorAll('.modal-overlay')]; return { n: o.length, title: o[1].querySelector('h2').textContent, top: o[1].querySelector('.modal-body').scrollTop, steps: [...o[1].querySelectorAll('.prize-step > h3')].map((x) => x.textContent) }; });
  ok(s.n === 2 && s.title === '江戸川乱歩賞' && s.top === 0 && s.steps.join('／') === '1公式ページで、決まりを確かめる／2この賞の形のファイルを作る／3公式ページから、自分で送る', '賞を押すと、3つの手順の画面が重なって出る', s);
  await page.evaluate(() => { const o = [...document.querySelectorAll('.modal-overlay')].pop(); if (o._closeWatcher) o._closeWatcher.requestClose(); else o.querySelector('.modal-header button[title="閉じる"]').click(); });
  await page.waitForFunction(() => document.querySelectorAll('.modal-overlay').length === 1);
  s = await page.evaluate(() => ({ top: document.querySelector('.modal-body').scrollTop, focus: document.activeElement && document.activeElement.dataset.id }));
  ok(Math.abs(s.top - top) < 2 && s.focus === 'rampo', '「戻る」ボタンで、一覧の押した所へ戻る', [s, top]);
  await press(page.locator('.modal-footer .btn', { hasText: '閉じる' })); await page.waitForFunction(() => !document.querySelector('.modal-overlay'));
  ok(out.length === 0 && errs.length === 0 && (await page.evaluate(() => window.__csp)).length === 0, 'どこにもつながない。エラーも、CSP の違反もない', [out, errs]);
  await ctx.close();

  // 日がたったとき・作品を開いていないとき・本文がないとき
  const b = await setup(browser, dev, { day: '2027-04-20', work: null });
  await openList(b.page);
  s = await b.page.evaluate(() => ({ old: document.querySelector('.prize-fresh').className + document.querySelector('.prize-fresh').textContent, work: !!document.querySelector('.prize-work'), only: !!document.querySelector('.prize-only'), lead: document.querySelector('.prize-lead').textContent }));
  ok(/is-old/.test(s.old) && /それから3か月たっているので、変わっているかもしれません/.test(s.old), '決まりを確かめた日から日がたつと、強く知らせる', s.old);
  g = await rows(b.page);
  ok(!g[0].ids.includes('overlap') && g[2].ids.includes('overlap') && g[1].ids.includes('mfj') && /第24回.*受付：2027年8月1日（日）から/.test(await b.page.locator('.prize-item[data-id="mfj"]').textContent()), '締切のすぎた賞は「次の回を待つ賞」に移る。次の回の日がもう分かっている賞は「これから受付が始まる賞」に出す', g);
  ok(!s.work && !s.only && /作品を開いてから使うと/.test(s.lead), '作品を開いていなくても、賞と決まりは見られる');
  await openList(b.page, 'dengeki');
  ok(/作品を開いてから、もう一度この画面を開くと/.test(await b.page.locator('.prize-step[data-step="2"]').textContent()) && (await b.page.locator('.prize-goal').count()) === 0, '作品がないときは、ファイルを作る所に、どうすればよいかが出る');
  await b.page.evaluate(async () => { const S = Tsuzuri.Store; const p = S.newProject('まだ'); await S.saveProject(p); await Tsuzuri.App.openProject(p.id, 'write'); });
  await openList(b.page);
  ok(/まだ本文がありません/.test(await b.page.locator('.prize-now').textContent()) && (await b.page.locator('.prize-fit').count()) === 0, '本文がないときは、長さを比べない');
  await openList(b.page, 'dengeki');
  ok(/まだ本文がありません。本文を書くと/.test(await b.page.locator('.prize-step[data-step="2"]').textContent()), '本文がないときは、ファイルを作るボタンを出さない');
  ok(b.errs.length === 0 && b.out.length === 0, 'エラーも、外への通信もない', b.errs);
  await b.ctx.close();
}

async function make(browser, name, dev) {
  console.log('ファイルを作る（' + name + '）');
  const { ctx, page, out, errs, press } = await setup(browser, dev, { day: '2026-12-26', work: {} });
  const btn = (sel) => page.locator('.prize-one ' + sel);
  await openList(page, 'dengeki'); await ready(page);
  let s = await page.evaluate(() => ({ count: document.querySelector('.prize-count').textContent, pages: document.querySelectorAll('.prize-one .genko-thumb').length, first: document.querySelector('.prize-one .genko-thumb').textContent.replace(/\s/g, ''), outs: [...document.querySelectorAll('.prize-make')].map((b) => b.textContent), left: (() => { const b = document.querySelector('.prize-one .genko-preview'); const t = b.querySelector('.genko-thumb').getBoundingClientRect(); const r = b.getBoundingClientRect(); return t.left >= r.left && t.right <= r.right; })() }));
  ok(/^全部で6ページ（1ページ 42字×34行。見本は、はじめの3ページ）$/.test(s.count) && s.pages === 3 && /^ひみつの題名星の石を拾った少年が、旅に出る。$/.test(s.first) && s.left, '電撃小説大賞：1ページ目に題とあらすじの入った見本と、ページ数が出る', s);
  ok(s.outs.join() === 'Word で保存,テキストで保存,PDF にする', '作れる形は、賞が受け付けるものだけ', s.outs);
  await btn('.prize-names input').nth(1).fill('星野 灯');
  await page.waitForTimeout(500);
  let f = await save(page, () => press(btn('[data-make="docx"]')));
  let t = wordText(f.data);
  ok(f.name === 'ひみつの題名.docx' && /^ひみつの題名\n/.test(t.trim() + '\n') && t.includes('星の石を拾った少年が、旅に出る。') && t.includes('手放すな。') && t.includes('二つめの話です。') && t.indexOf('星の石を拾った') < t.indexOf('手放すな'), 'Word：題とあらすじのあとに、本文が全話入る', [f.name, t.slice(0, 80)]);
  const xml = f.data.toString('utf8');
  ok(/w:linePitch=/.test(xml) && /w:textDirection w:val="tbRl"/.test(xml) && /<w:ruby>/.test(xml) && /w:em w:val="dot"|w:em w:val="comma"/.test(xml), 'Word：縦書き・行の決まり・ルビ・傍点が、Word の形で入る');
  s = await page.evaluate(() => ({ done: document.querySelector('.prize-done').textContent, where: !document.querySelector('.prize-where').hidden, author: Tsuzuri.App.project.author }));
  ok(s.done === '「ひみつの題名.docx」を保存しました。つぎは、下の 3 です。' && s.where && s.author === '星野 灯', '保存した名前・どこにあるか・次にすることが出る。空だったペンネームは、作品の作者名になる', s);
  f = await save(page, () => press(btn('[data-make="txt"]')));
  t = f.data.toString('utf8');
  ok(f.name === 'ひみつの題名.txt' && f.data[0] === 0xef && f.data[1] === 0xbb && f.data[2] === 0xbf && !/[^\r]\n/.test(t) && t.includes('星晶石（せいしょうせき）を、決して手放すな。') && !/[《》｜|]/.test(t), 'テキスト：UTF-8（印つき）・改行は CRLF・ルビは（ ）', [f.name, t.slice(0, 60)]);
  // 細かい形
  await press(btn('.prize-shape > summary'));
  await btn('.prize-shape select').selectOption('none');
  await press(btn('.prize-shape [data-k="titles"]'));
  f = await save(page, () => press(btn('[data-make="txt"]'))); t = f.data.toString('utf8');
  ok(t.includes('星晶石を、決して手放すな。') && !t.includes('一の話'), 'ルビを外す・話の題を入れない、を選べる');

  // あらすじ：この賞だけのものとして残し、作品のあらすじは変えない
  await btn('.prize-syn').fill('あ'.repeat(812));
  ok(/いま812字（決まりは、800字まで）。12字多いです/.test(await btn('.prize-synlen').textContent()) && await btn('.prize-synlen.is-off').count() === 1, 'あらすじの長さを、その賞の決まりと比べる', await btn('.prize-synlen').textContent());
  await btn('.prize-syn').fill('電撃のために直したあらすじ。');
  let p = await project(page);
  ok(p.synopsis === '星の石を拾った少年が、旅に出る。' && p.prizes.dengeki.syn === '電撃のために直したあらすじ。', '直したあらすじは、この賞のものとして残る。作品のあらすじは、そのまま', [p.synopsis, p.prizes]);
  await openList(page, 'orange'); await ready(page);
  ok((await btn('.prize-syn').inputValue()) === '星の石を拾った少年が、旅に出る。', 'ほかの賞には、作品のあらすじが入っている');
  f = await save(page, () => press(btn('[data-syn="docx"]')));
  ok(f.name === 'ひみつの題名_あらすじ.docx' && wordText(f.data).trim() === '星の石を拾った少年が、旅に出る。', 'あらすじが別のファイルの賞では、あらすじだけの Word も作れる', [f.name, wordText(f.data)]);
  await openList(page, 'dengeki'); await ready(page);
  ok((await btn('.prize-syn').inputValue()) === '電撃のために直したあらすじ。', '開き直しても、直したあらすじが残っている');
  await press(btn('.prize-synback')); await press(page.locator('.modal-overlay').last().locator('.btn', { hasText: '戻す' }));
  await page.waitForFunction(() => document.querySelector('.prize-syn').value === '星の石を拾った少年が、旅に出る。');
  ok((await project(page)).prizes === undefined, '「作品のあらすじに戻す」で、賞ごとの分だけが消える');
  // AI を使ったときの説明
  await press(btn('.prize-ai > summary')); await btn('.prize-ai textarea').fill('誤字の確認に、AI を使いました。');
  f = await save(page, () => press(btn('[data-make="txt"]'))); t = f.data.toString('utf8').trim();
  ok(t.endsWith('誤字の確認に、AI を使いました。') && (await project(page)).prizes.dengeki.ai === '誤字の確認に、AI を使いました。', 'AI を使った説明は、賞の決めた所（電撃は、作品の終わり）に入る', t.slice(-40));

  // 本名や住所：ファイルに入るだけで、どこにも残さない
  await openList(page, 'shincho'); await ready(page);
  await press(btn('.prize-private > summary'));
  const labels = await page.evaluate(() => [...document.querySelectorAll('.prize-blanks .field > :first-child')].map((x) => x.textContent));
  ok(['本名', '住所', '電話番号'].every((x) => labels.includes(x)), '新潮新人賞：1ページ目に書く本名や住所の欄がある', labels);
  await page.getByLabel('本名').fill('ひみつの本名'); await page.getByLabel('住所').fill('ひみつの住所1-2-3');
  await page.waitForTimeout(600);
  f = await save(page, () => press(btn('[data-make="docx"]')));
  t = wordText(f.data).normalize('NFKC'); // 縦書きの数字は、全角になっている
  ok(t.includes('ひみつの本名') && t.includes('ひみつの住所1-2-3') && t.indexOf('ひみつの住所') < t.indexOf('手放すな'), '書いたことは、作るファイルの1ページ目に入る');
  await page.evaluate(() => { document.querySelectorAll('.modal-overlay').forEach((o) => o.querySelector('.modal-header button[title="閉じる"]').click()); });
  await page.waitForTimeout(1500); // 自動の保存を待つ
  s = await page.evaluate(async () => {
    const all = [JSON.stringify(localStorage), JSON.stringify(sessionStorage)];
    for (const d of await indexedDB.databases()) {
      const db = await new Promise((ok2, no) => { const r = indexedDB.open(d.name); r.onsuccess = () => ok2(r.result); r.onerror = no; });
      for (const st of db.objectStoreNames) all.push(await new Promise((ok2) => { const r = db.transaction(st).objectStore(st).getAll(); r.onsuccess = () => ok2(JSON.stringify(r.result)); r.onerror = () => ok2(''); }));
      db.close();
    }
    return { left: /ひみつの本名|ひみつの住所/.test(all.join('') + document.documentElement.outerHTML), saved: all.join('').includes('ひみつの題名') };
  });
  ok(!s.left && s.saved, '本名や住所は、作品にも、端末の中のどこにも残っていない', s);
  await openList(page, 'shincho');
  ok((await page.evaluate(() => [...document.querySelectorAll('.prize-blanks input, .prize-blanks textarea')].every((x) => !x.value))), '開き直すと、欄は空になっている');

  // 締め切り
  await openList(page, 'dengeki');
  await press(btn('.prize-goal .btn'));
  ok((await project(page)).goal.deadline === '2027-04-10' && /残りの日数が、執筆の画面の下と、作品の一覧に出ます/.test(await btn('.prize-goal').textContent()) && /「締め切り」にしました/.test(await toastText(page)), '賞の締切を、作品の「締め切り」にできる');
  await openList(page, 'rampo');
  await press(btn('.prize-goal .btn'));
  await page.waitForFunction(() => document.querySelectorAll('.modal-overlay').length === 3);
  s = await page.locator('.modal-overlay').last().textContent();
  await press(page.locator('.modal-overlay').last().locator('.btn', { hasText: 'キャンセル' }));
  ok(/いま2027年4月10日（土）です。2027年1月31日（日）に変えますか？/.test(s) && (await project(page)).goal.deadline === '2027-04-10', 'もう決めてあるときは、変える前に聞く。やめると、そのまま', s);
  await page.evaluate(() => { document.querySelectorAll('.modal-overlay').forEach((o) => o.querySelector('.modal-header button[title="閉じる"]').click()); });
  s = await page.evaluate(() => document.querySelector('.view-write, #view').textContent);
  ok(/締切まで106日・1日[\d,]+字/.test(s), '閉じると、執筆の画面の下に、残りの日数と1日の字数が出ている', s.slice(-160));
  await page.evaluate(() => { Tsuzuri.App.project.goal.total = 0; Tsuzuri.Views.write.refreshStatus(); });
  s = await page.evaluate(() => document.querySelector('.view-write, #view').textContent);
  ok(/締切まで106日/.test(s) && !/達成|届き/.test(s), '目標の字数を決めていない作品でも、日数だけを出す（「達成」とは出さない）', s.slice(-160));
  ok(errs.length === 0 && out.length === 0 && (await page.evaluate(() => window.__csp)).length === 0, 'エラーも、外への通信もない', [errs, out]);
  await ctx.close();

  const n = await setup(browser, dev, { day: '2026-12-26', work: { net: true, syn: '', author: '決めた名前' } });
  await openList(n.page, 'ayukawa');
  await n.page.waitForSelector('.prize-one .prize-count b');
  ok(await n.page.evaluate(() => { const c = document.querySelector('.prize-one [data-k="indent"]'); return c.checked && !c.closest('details'); }), '段落のはじめが下がっていない作品では、「1字下げる」が見える所にあり、印が付いている');
  await n.page.locator('.prize-names input').nth(1).fill('この賞だけの名前');
  await n.page.locator('.prize-syn').fill('はじめて書いたあらすじ。');
  f = await save(n.page, () => n.press(n.page.locator('.prize-one [data-make="txt"]'))); t = f.data.toString('utf8').replace(/\r/g, '');
  ok(f.name === 'ひみつの題名_この賞だけの名前.txt' && t.includes('\n　｜星晶石《せいしょうせき》を、決して［＃「決して」に傍点］手放すな。') && t.includes('\n「行こう！」') && t.trim().endsWith('はじめて書いたあらすじ。'), '鮎川哲也賞：青空文庫の形のルビと傍点・1字下げ・ファイルの名前・終わりにあらすじ', [f.name, t.slice(0, 120)]);
  p = await project(n.page);
  ok(p.synopsis === 'はじめて書いたあらすじ。' && p.prizes === undefined && p.author === '決めた名前' && !/^　/m.test(p.chapters[0].body), 'あらすじがまだない作品では、書いた文が作品のあらすじになる。作者名と本文は、変えない', [p.synopsis, p.author]);
  // 1話だけ
  await openList(n.page); await n.page.locator('.prize-work select').selectOption('ch-two');
  await n.press(n.page.locator('.prize-item[data-id="hoshi"]').first()).catch(() => null);
  if (!(await n.page.locator('.prize-one').count())) { await n.press(n.page.locator('.prize-rest > summary')); await n.press(n.page.locator('.prize-item[data-id="hoshi"]')); }
  await ready(n.page);
  f = await save(n.page, () => n.press(n.page.locator('.prize-one [data-make="txt"]'))); t = f.data.toString('utf8').replace(/\r/g, '');
  ok(f.name.startsWith('二の話') && t.includes('二つめの話です。') && !t.includes('手放すな') && /＜了＞\n?$/.test(t), '1話だけを応募できる（題は話の題・星新一賞は、終わりに＜了＞）', [f.name, t.slice(-30)]);
  ok(n.errs.length === 0 && n.out.length === 0, 'エラーも、外への通信もない', n.errs);
  await n.ctx.close();
}

async function send(browser, name, dev) {
  console.log('公式ページと、投稿サイト（' + name + '）');
  const { ctx, page, out, errs, press } = await setup(browser, dev, { day: '2026-12-26', work: {} });
  await openList(page, 'dengeki'); await ready(page);
  const url = await page.evaluate(() => Tsuzuri.Prizes.byId('dengeki').url);
  for (const i of [0, 1]) {
    const n0 = out.length; const loc = page.locator('.prize-one .prize-official').nth(i);
    const [pop] = await Promise.all([ctx.waitForEvent('page'), press(loc)]); await pop.waitForLoadState();
    ok(pop.url() === url && out.length === n0 + 1 && out[n0].url === url && out[n0].method === 'GET' && out[n0].ref === '' && !(await pop.evaluate(() => !!window.opener)), `公式ページだけが、新しいタブで開く（${i + 1}つめのボタン。どこから来たかも、作品のことも付けない）`, out.slice(n0));
    await pop.close(); await page.bringToFront();
  }
  const links = await page.evaluate(() => { const P = Tsuzuri.Prizes; const bad = []; P.LIST.forEach((z) => { [z.url, ...(z.more || []).map((m) => m[1])].forEach((u) => { if (!/^https:\/\/[a-z0-9.-]+\//.test(u)) bad.push(u); }); }); return bad; });
  ok(links.join() === 'http://www.kadokawaharuki.co.jp/newcomer/', 'のせているリンクは、https だけ（角川春樹事務所のページだけは、http で公開されている）', links);
  const all = await page.evaluate(() => [...document.querySelectorAll('.prize a')].every((a) => a.target === '_blank' && /noopener/.test(a.rel) && /noreferrer/.test(a.rel) && /新しいタブで開きます/.test(a.textContent)));
  ok(all, 'リンクは、どれも新しいタブで開き、そのことを読み上げでも知らせる');
  // 投稿サイトから応募する賞
  await openList(page, 'hj');
  let s = await page.evaluate(() => [...document.querySelectorAll('.prize-one .prize-step > h3')].map((x) => x.textContent).join('／'));
  ok(s === '1公式ページで、決まりを確かめる／2ノベルアップ＋に公開して、応募する' && (await page.locator('.prize-one .prize-make').count()) === 0, '投稿サイトから応募する賞には、ファイルを作る手順を出さない', s);
  await press(page.locator('.prize-one .prize-word'));
  ok((await clip(page)) === (await page.evaluate(() => Tsuzuri.Prizes.byId('hj').word)), '付けることばを、コピーできる');
  await press(page.locator('.prize-one .prize-publish')); await page.waitForSelector('.publish-out');
  s = await page.evaluate(() => { const o = [...document.querySelectorAll('.modal-overlay')].pop(); return { title: o.querySelector('h2').textContent, chips: o.querySelectorAll('.publish .chip').length, go: o.querySelectorAll('.publish-go').length, main: [...o.querySelectorAll('.modal-footer .btn-primary')].map((x) => x.textContent).join(), text: o.querySelector('.publish-out').value }; });
  ok(s.title === 'ノベルアップ＋用に書き出す' && s.chips === 0 && s.go === 0 && s.main === 'コピー' && s.text.includes('星晶石'), 'その投稿サイト用の書き出しが、すぐに開く', s);
  await page.keyboard.press('Escape'); await page.waitForFunction(() => !document.querySelector('.publish-out'));
  ok((await page.locator('.prize-one').count()) === 1, '閉じると、賞の画面に戻る');
  await openList(page, 'kakuyomu'); await press(page.locator('.prize-one .prize-publish')); await page.waitForSelector('.publish-out');
  s = await page.evaluate(() => { const o = [...document.querySelectorAll('.modal-overlay')].pop(); return { on: (o.querySelector('.publish .chip.active') || {}).textContent, go: (o.querySelector('.publish-go') || {}).href, pref: localStorage.getItem('tsuzuri.publishPref') }; });
  ok(s.on === 'カクヨム' && s.go === 'https://kakuyomu.jp/my', 'カクヨムの賞では、カクヨムを選んだ書き出しが開く', s);
  // あらすじのコピー（応募フォームにはりつける賞）
  await openList(page, 'rampo'); await ready(page);
  await press(page.locator('.prize-one [data-syn="copy"]')); await page.waitForTimeout(100);
  ok((await clip(page)) === '星の石を拾った少年が、旅に出る。' && /応募フォームの欄に、はりつけてください/.test(await toastText(page)), 'フォームに入れるあらすじは、コピーできる');
  await page.locator('.prize-syn').fill('');
  await press(page.locator('.prize-one [data-syn="copy"]')); await page.waitForTimeout(100);
  ok(/あらすじが、まだ書いてありません/.test(await toastText(page)) && await page.evaluate(() => document.activeElement.classList.contains('prize-syn')), 'あらすじが空のときは、コピーせずに、書く欄へ移る');
  // ほかの画面からの行き方
  await page.evaluate(() => { document.querySelectorAll('.modal-overlay').forEach((o) => o.querySelector('.modal-header button[title="閉じる"]').click()); Tsuzuri.PublishDialog.openDocx({}); });
  await press(page.locator('.to-prize .btn')); await page.waitForSelector('.prize-list');
  ok((await page.locator('.modal-overlay').count()) === 1, '「Word で書き出す」から、新人賞の画面へ移れる');
  await page.evaluate(() => { document.querySelectorAll('.modal-overlay').forEach((o) => o.querySelector('.modal-header button[title="閉じる"]').click()); Tsuzuri.AskView.open({ id: 'prize' }); });
  await press(page.locator('.modal-overlay .btn', { hasText: '新人賞に応募する' })); await page.waitForSelector('.prize-list');
  ok(true, '「質問する」の答えから、新人賞の画面を開ける');
  ok(out.length === 2 && errs.length === 0 && (await page.evaluate(() => window.__csp)).length === 0, '開いた公式ページのほかには、どこにもつながない', [out, errs]);
  await ctx.close();
}

/** PDF のページ数 */
const pdfPages = (buf) => (buf.toString('latin1').match(/\/Type\s*\/Page(?![s\w])/g) || []).length;
async function print(browser) {
  console.log('印刷');
  for (const [name, dev, phone] of [['Android の Chrome', Object.assign({ userAgent: ANDROID }, PHONE), true], ['パソコン', PC, false]]) {
    const { ctx, page, errs, press } = await setup(browser, dev, { work: { author: '星野 灯' } });
    // 印刷の画面のかわり。Android の Chrome（143 まで）と同じに、開いてすぐ afterprint を送る
    await page.evaluate(() => { window.__prints = 0; window.__titles = []; window.print = () => { window.__prints++; window.__titles.push(document.title); window.dispatchEvent(new Event('beforeprint')); window.dispatchEvent(new Event('afterprint')); }; });
    const closeAll = () => page.evaluate(() => { document.querySelectorAll('.modal-overlay, .pv-overlay').forEach((o) => o.querySelector('button[title^="閉じる"]').click()); });
    const last = (text) => page.locator('.modal-overlay').last().locator('.modal-footer .btn', { hasText: text });
    const jobs = [
      ['新人賞の原稿', async () => { await openList(page, 'dengeki'); await ready(page); await press(page.locator('.prize-one [data-make="pdf"]')); }, 6],
      ['原稿用紙の印刷', async () => { await page.evaluate(() => Tsuzuri.Manuscript.open({})); await press(last('印刷・PDF')); }, 0],
      ['設定資料集', async () => {
        await page.evaluate(() => { const p = Tsuzuri.App.project; p.entries.push({ id: 'e1', type: 'character', name: '星野ミオ' }); Tsuzuri.Store.normalize(p); Tsuzuri.Lore.printBook(); });
        await press(last('印刷する'));
      }, 0],
      ['プレビュー', async () => { await page.evaluate(() => Tsuzuri.Preview.open()); await press(page.locator('.pv-overlay button', { hasText: '印刷・PDF' })); await press(last('全話')); }, 0],
    ];
    for (const [what, go, pages] of jobs) {
      const n0 = await page.evaluate(() => window.__prints);
      await go();
      await page.waitForFunction((n) => window.__prints === n + 1, n0, { timeout: 12000 });
      await page.waitForTimeout(2000);
      const s = await page.evaluate(() => ({ cls: [...document.body.classList].filter((c) => /^printing/.test(c)).join(' '), title: document.title }));
      if (phone) {
        const pdf = await page.pdf({ preferCSSPageSize: true });
        const n = pdfPages(pdf);
        ok(s.cls && (pages ? n === pages : n >= 1) && pdf.length > 8000, `${name}・${what}：2秒あとにページを取りに来ても、中身がある（${n}ページ）`, [s, n, pdf.length]);
        await page.touchscreen.tap(200, 5); await page.waitForTimeout(80);
        const a = await page.evaluate(() => [...document.body.classList].filter((c) => /^printing/.test(c)).length);
        ok(a === 0, `${name}・${what}：戻って画面に触ると、印刷用の中身は片付く`);
      } else {
        ok(!s.cls, `${name}・${what}：印刷が終わると、すぐに片付く`, s);
      }
      await closeAll();
    }
    const t = await page.evaluate(() => ({ titles: window.__titles, now: document.title }));
    ok(t.titles[0] === 'ひみつの題名' && t.now !== 'ひみつの題名', `${name}：PDF のはじめの名前は、賞の決まりに合わせた名前。終わると、ページの題は元に戻る`, t);
    ok(errs.length === 0, 'エラーがない', errs);
    await ctx.close();
  }
}

/** 字と背景の濃さの差・押す所の大きさ・はみ出し */
const inspect = (page) => page.evaluate(() => {
  const cv = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  const over = (css, under) => { cv.clearRect(0, 0, 1, 1); cv.fillStyle = css; cv.fillRect(0, 0, 1, 1); const [r, g, b, a] = cv.getImageData(0, 0, 1, 1).data; const k = a / 255; return [r, g, b].map((c, i) => c * k + under[i] * (1 - k)); };
  const ground = (e) => { const chain = []; for (let q = e; q; q = q.parentElement) chain.unshift(getComputedStyle(q).backgroundColor); return chain.reduce((c, css) => over(css, c), [255, 255, 255]); };
  const lum = (c) => { const [r, g, b] = c.map((x) => { x /= 255; return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
  const o = [...document.querySelectorAll('.modal-overlay')].pop(); const body = o.querySelector('.modal-body'); const box = o.querySelector('.modal').getBoundingClientRect();
  o.querySelectorAll('details').forEach((d) => { d.open = true; });
  const pale = []; let n = 0;
  const w = document.createTreeWalker(body, NodeFilter.SHOW_TEXT);
  while (w.nextNode()) {
    const e = w.currentNode.parentElement;
    if (!w.currentNode.data.trim() || e.closest('.genko-preview, .visually-hidden, option, [disabled]') || !e.getClientRects().length || getComputedStyle(e).visibility === 'hidden') continue;
    n++; const g = ground(e); const r = ratio(over(getComputedStyle(e).color, g), g); if (r < 4.5) pale.push([e.className || e.tagName, w.currentNode.data.trim().slice(0, 10), +r.toFixed(2)]);
  }
  const wide = [...body.querySelectorAll('*')].filter((e) => !e.closest('.genko-preview') && !e.closest('.visually-hidden') && e.getClientRects().length).filter((e) => { const r = e.getBoundingClientRect(); return r.right > box.right + 0.5 || r.left < box.left - 0.5; }).slice(0, 4).map((e) => e.className || e.tagName);
  const coarse = matchMedia('(pointer: coarse)').matches;
  const small = coarse ? [...o.querySelectorAll('.prize button, .prize a, .prize summary, .prize .check')].filter((e) => e.getClientRects().length && e.getBoundingClientRect().height < 43.5).map((e) => e.textContent.slice(0, 14) + Math.round(e.getBoundingClientRect().height)) : [];
  return { n, pale: pale.slice(0, 5), over: body.scrollWidth - body.clientWidth, page: document.documentElement.scrollWidth - innerWidth, wide, small };
});
async function look(browser) {
  console.log('大きさと色');
  for (const [w, h, theme] of [[320, 568, 'light'], [360, 740, 'dark'], [412, 860, 'sepia'], [640, 300, 'dark'], [780, 360, 'light'], [820, 1100, 'sepia'], [1280, 760, 'dark']]) {
    const phone = w < 1000;
    const { ctx, page, errs } = await setup(browser, { viewport: { width: w, height: h }, isMobile: phone, hasTouch: phone }, { theme, day: '2026-12-26', work: {} });
    const bad = []; let n = 0;
    for (const id of ['', 'dengeki', 'yokomizo', 'shincho', 'hj', 'christie', 'ga', 'fukuyama', 'mfj', 'kitanihon']) {
      await openList(page, id);
      if (id && id !== 'hj') await ready(page);
      await page.waitForTimeout(id ? 60 : 350);
      const s = await inspect(page); n += s.n;
      if (s.pale.length || s.over > 0 || s.page > 0 || s.wide.length || s.small.length) bad.push([id || '一覧', s]);
    }
    // 見本の1ページ目が、枠の中にちょうど見えている（前からある「原稿用紙・応募書式で印刷」の画面も）
    const seen = () => page.evaluate(() => { const o = [...document.querySelectorAll('.modal-overlay')].pop(); const b = o.querySelector('.genko-preview').getBoundingClientRect(); const t = o.querySelector('.genko-thumb').getBoundingClientRect(); return t.left >= b.left && t.right <= b.right && t.width > 180; });
    await openList(page, 'dengeki'); await ready(page); const one = await seen();
    await page.evaluate(() => { document.querySelectorAll('.modal-overlay').forEach((o) => o.querySelector('.modal-header button[title="閉じる"]').click()); Tsuzuri.Manuscript.open({}); });
    await page.waitForSelector('.genko-thumb'); await page.waitForTimeout(60); const two = await seen();
    await page.setViewportSize({ width: h, height: w }); await page.waitForTimeout(250); const turned = await seen();
    ok(one && two && turned, `${w}×${h}：見本の1ページ目が、枠の中にちょうど見える（新人賞・原稿用紙の印刷・端末の向きを変えたあと）`, [one, two, turned]);
    ok(bad.length === 0 && errs.length === 0, `${w}×${h}（${theme}）：一覧と9つの賞で、はみ出さない・押す所が小さくない・字が読める濃さ（${n}か所）`, [bad, errs]);
    await ctx.close();
  }
}

(async () => {
  // 日本語のファイルの名前を受け取れるように（言葉の決まっていない環境では、Chromium が名前を「download」にしてしまう）
  const browser = await chromium.launch({ env: Object.assign({}, process.env, { LANG: 'C.UTF-8', LC_ALL: 'C.UTF-8' }) });
  for (const [g, f] of [
    ['list', async () => { await list(browser, 'パソコン', PC); await list(browser, 'スマートフォン', PHONE); }],
    ['make', async () => { await make(browser, 'パソコン', PC); await make(browser, 'スマートフォン', PHONE); }],
    ['send', async () => { await send(browser, 'パソコン', PC); await send(browser, 'スマートフォン', PHONE); }],
    ['print', () => print(browser)], ['look', () => look(browser)]]) {
    if (!want(g)) continue;
    try { await f(); } catch (e) { ng++; console.log(`  ✗ ${g}：途中で止まりました：` + e.stack); }
  }
  await browser.close();
  console.log(ng ? 'うまくいかない所があります' : 'すべて成功'); process.exit(ng ? 1 : 0);
})();
