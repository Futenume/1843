// 「質問する」（使い方や「こんな機能はある？」に答える画面）の確認（任意）。Playwright が必要です。
//   node tools/build.mjs のあとで python3 -m http.server 8765 &   （リポジトリ直下で）
//   node tests/e2e-ask.js            E2E_ONLY=find,places,entry,ai,look で、一部だけ
// ・find：打つ間の候補・答え・「あります／できません」・近いもの・「見つかりませんでした」・一覧・戻る・さっき見た答え。
//   どこにも送らず、端末にも何も書き残さない
// ・places：答えの「〇〇を開く」を全部押して、書いてある所が本当に開く。作品を開いていないときは、ある所だけを書く。練習が始まる
// ・entry：入り口（パソコンの左の列・スマホの作品の一覧と設定・「使い方」）。「よくある質問」は、同じ答えを使う
// ・ai：キーがないときは動かない（0円）。キーがあるときは、押す前に、だれが・多くてもいくら払うか・何を送るかを読める。
//   送るのは、質問と夢筆の説明の文だけ。結果・やめる・誤り・閉じたとき
// ・look：字がはっきり読める（3つの色あい）・指で押す所は 44px 以上・横にはみ出さない・キーボードだけで使える・キーボードを勝手に出さない
const { chromium } = require('playwright');
const ONLY = (process.env.E2E_ONLY || '').split(',').filter(Boolean);
const on = (g) => !ONLY.length || ONLY.includes(g);
function ok(c, m) { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) process.exitCode = 1; }
const BASE = process.env.BASE_URL || 'http://127.0.0.1:8765/index.html';
const PHONE = { viewport: { width: 360, height: 740 }, hasTouch: true, isMobile: true };
const SIDE = { viewport: { width: 780, height: 360 }, hasTouch: true, isMobile: true };
const PC = { viewport: { width: 1280, height: 800 } };

// AI の部品のかわり。送られた中身を window.__aiCalls に残し、決めた答えを返す
const FAKE = `
class APIError extends Error {}
class AuthenticationError extends APIError {}
class APIUserAbortError extends APIError {}
class PermissionDeniedError extends APIError {}
class NotFoundError extends APIError {}
class RateLimitError extends APIError {}
class BadRequestError extends APIError {}
class InternalServerError extends APIError {}
class APIConnectionError extends APIError {}
export default class Anthropic {
  constructor(opts) { this.opts = opts; window.__aiCalls = window.__aiCalls || [];
    this.beta = { messages: { stream(params, ro) { window.__aiCalls.push(JSON.parse(JSON.stringify(params)));
      const handlers = {};
      return { on(ev, fn) { handlers[ev] = fn; return this; },
        async finalMessage() {
          const s = window.__ai || {}; window.__ai = null;
          if (s.fail != null) throw Object.assign(new { 400: BadRequestError, 401: AuthenticationError, 429: RateLimitError, 0: APIConnectionError }[s.fail](s.message || 'x'), { status: s.fail });
          if (handlers.connect) handlers.connect();
          if (s.hold) await new Promise((ok, ng) => { window.__aiGo = ok; ro.signal.addEventListener('abort', () => { window.__aiAborted = (window.__aiAborted || 0) + 1; ng(new APIUserAbortError('Request was aborted.')); }); });
          const text = s.text || JSON.stringify(Object.assign({ found: true, answer: 'ルビは、執筆の画面の「ルビ」を押すと付けられます。', items: ['ruby', 'boten'] }, s.reply));
          return Object.assign({ model: params.model, stop_reason: 'end_turn', usage: { input_tokens: 9000, output_tokens: 300, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 }, content: [{ type: 'text', text }] }, s.more);
        } };
    } } };
  }
}
Object.assign(Anthropic, { APIError, AuthenticationError, APIUserAbortError, PermissionDeniedError, NotFoundError, RateLimitError, BadRequestError, InternalServerError, APIConnectionError });
export { Anthropic };
`;

async function open(browser, options, { store = {}, key = false } = {}) {
  const ctx = await browser.newContext(Object.assign({ serviceWorkers: 'block' }, options));
  const first = Object.assign({ tourAutoStarted: 'true', tourOffered: 'true', tipsOff: 'true', renameNoticed: 'true', tutorialVer: '4', newsSeen: '"2999-01-01"' }, key ? { apiKey: 'sk-ant-test' } : {}, store);
  await ctx.addInitScript((first) => {
    if (!/^http/.test(location.protocol) || localStorage.getItem('test.set')) return;
    localStorage.setItem('test.set', '1');
    for (const k in first) localStorage.setItem('tsuzuri.' + k, first[k]);
  }, first);
  const sent = []; // 自分のサイトの外へ出ようとした通信
  await ctx.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
  await ctx.route(/\/js\/vendor\/anthropic-sdk\.js/, (r) => { t.sdk++; return r.fulfill({ status: 200, contentType: 'application/javascript', body: FAKE }); });
  const page = await ctx.newPage();
  const t = { ctx, page, errs: [], touch: !!options.hasTouch, sent, sdk: 0 };
  page.on('request', (r) => { if (!r.url().startsWith(new URL('.', BASE).href) && !/fonts\.|^data:|^blob:/.test(r.url())) sent.push(r.url()); });
  page.on('pageerror', (e) => t.errs.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/ERR_FAILED|fonts/.test(m.text())) t.errs.push(m.text()); });
  await page.goto(BASE);
  await page.waitForFunction(() => window.Tsuzuri && Tsuzuri.App && Tsuzuri.App.openProject && document.querySelector('.home-feedback, .editor-input') && !document.getElementById('boot'), null, { timeout: 20000 });
  t.press = async (loc) => { await loc.scrollIntoViewIfNeeded(); if (t.touch) await loc.tap(); else await loc.click(); await page.waitForTimeout(120); };
  t.shut = async () => { await t.press(page.locator('.modal-header button[title="閉じる"]').last()); };
  t.clean = () => page.evaluate(() => { document.querySelectorAll('.modal-overlay, .popmenu').forEach((o) => o.remove()); });
  t.show = async (opts) => { await page.evaluate((o) => { Tsuzuri.AskView.open(o); }, opts || {}); await page.waitForSelector('.ask'); await page.waitForTimeout(80); };
  t.ask = async (q) => { await page.locator('.ask-input').fill(q); await t.press(page.locator('.ask-submit')); await page.waitForSelector('.ask-head'); };
  t.view = () => page.evaluate(() => {
    const T = (s) => { const e = document.querySelector(s); return e ? e.textContent : ''; };
    return {
      asked: T('.ask-asked'), card: (document.querySelector('.ask-main > .ask-card') || { dataset: {} }).dataset.id || '', title: T('.ask-main > .ask-card .ask-title > span:last-child'), badge: T('.ask-main > .ask-card .ask-badge'), text: T('.ask-main > .ask-card .ask-text'),
      maybe: T('.ask-maybe'), none: T('.ask-none'), heads: [...document.querySelectorAll('.ask-main .ask-h')].map((x) => x.textContent), near: [...document.querySelectorAll('.ask-main > .ask-list .ask-item')].map((x) => x.dataset.id),
      hints: [...document.querySelectorAll('.ask-hints .ask-item')].map((x) => x.dataset.id), examples: [...document.querySelectorAll('.ask-examples .ask-item')].map((x) => x.dataset.id), status: T('.ask > [role="status"]'),
      focus: (document.activeElement || {}).className || '', ai: !!document.querySelector('.ask-ai'), aiFold: (document.querySelector('details.ask-ai') || {}).open, go: T('.ask-main > .ask-card .place-go'), where: T('.ask-main > .ask-card .ask-where'),
    };
  });
  return t;
}
const dialogs = (page) => page.locator('.modal-overlay').count();
const keys = (page) => page.evaluate(() => JSON.stringify([Object.keys(localStorage).sort().map((k) => [k, localStorage.getItem(k)]), Object.keys(sessionStorage).sort().map((k) => [k, sessionStorage.getItem(k)])]));
const work = (page) => page.evaluate(async () => {
  const p = Tsuzuri.Store.newProject('質問の確認'); p.chapters[0].body = 'リオは、門の前で足を止めた。ひみつの一文。';
  p.entries.push({ id: 'c1', type: 'character', name: 'リオ', fields: { appearance: 'ひみつの設定' } });
  await Tsuzuri.Store.saveProject(p); await Tsuzuri.App.openProject(p.id, 'write');
});
const wide = (page) => page.evaluate(() => { const b = document.querySelector('.modal-body'); return document.documentElement.scrollWidth <= innerWidth && b.scrollWidth <= b.clientWidth + 1; });

// ───────────────────────────────── 探す ─────────────────────────────────
async function find(browser, options, name) {
  console.log(`質問して、答えを読む（${name}）：`);
  const t = await open(browser, options); const { page } = t;
  await work(page); await page.waitForSelector('.editor-input'); await page.evaluate(() => Tsuzuri.App.saveNow()); await page.waitForTimeout(300);
  const before = await keys(page);
  await t.show();
  let v = await t.view();
  ok(v.examples.length === 6 && v.examples[0] === 'ruby' && !v.hints.length, `開くと、質問の例が並ぶ。執筆の画面では、書くことの例（${v.examples.join('・')}）`);
  ok(/答えは無料です。/.test(await page.locator('.ask-lead').textContent()), 'はじめに「答えは無料です」と書いてある');
  ok(t.touch ? !/ask-input/.test(v.focus) : /ask-input/.test(v.focus), t.touch ? 'スマートフォンでは、勝手にキーボードを出さない' : 'パソコンでは、すぐに打てる');
  // 打つ間の候補
  await page.locator('.ask-input').focus();
  await page.locator('.ask-input').pressSequentially('縦書き', { delay: 30 });
  await page.waitForSelector('.ask-hints');
  v = await t.view();
  ok(v.hints[0] === 'vertical' && v.hints.length <= 5 && !v.card, `打っている間に、候補が出る（${v.hints.join('・')}）`);
  await t.press(page.locator('.ask-hints .ask-item').first());
  v = await t.view();
  ok(v.card === 'vertical' && /ask-head/.test(v.focus) && v.status === v.title, '候補を押すと、その答えが出る。読み上げの位置も、答えの頭へ移る');
  // 聞いて、答えを読む
  await t.ask('縦書きで書ける？');
  v = await t.view();
  ok(v.card === 'vertical' && v.badge === 'できます' && v.asked === '「縦書きで書ける？」の答え' && !v.maybe && /答えが見つかりました/.test(v.status), `「縦書きで書ける？」→「${v.badge}」${v.title}`);
  ok(await page.locator('.ask-main > .ask-card .tour-chip').count() > 0 && !/\{\{|\}\}|\{nav\}|\{help\}/.test(v.text), '答えの中のボタンは、画面と同じ絵で出る（印の字が残っていない）');
  ok(!t.touch || !/ask-input/.test(v.focus), '調べると、キーボードをしまう');
  const box = await page.evaluate(() => { const a = document.querySelector('.ask-card .ask-title').getBoundingClientRect(); const b = document.querySelector('.modal-body').getBoundingClientRect(); return a.top >= b.top && a.bottom <= b.bottom; });
  ok(box, '答えの題が、画面の中に見えている');
  await t.ask('友だちといっしょに書ける？');
  v = await t.view(); ok(v.card === 'collab' && v.badge === 'できません', `「友だちといっしょに書ける？」→「${v.badge}」（ないものは、ないと書く）`);
  await t.ask('広告ってあるの？');
  v = await t.view(); ok(v.card === 'ads' && v.badge === 'ありません', `「広告ってあるの？」→「${v.badge}」`);
  await t.ask('ルビの付け方は？');
  v = await t.view(); ok(v.card === 'ruby' && !v.badge && /ルビ/.test(v.text), '「ルビの付け方は？」→ やり方（「あります」などの札は付けない）');
  // いっしょに見る答え・戻る
  ok(v.heads.includes('いっしょに見るとよい答え'), '関係のある答えも、下に並ぶ');
  await t.press(page.locator('.ask-main .ask-block .ask-item').first());
  v = await t.view(); ok(v.card === 'boten' && v.asked === '選んだ質問の答え', '押すと、その答えに変わる');
  await t.press(page.locator('.ask-back'));
  v = await t.view(); ok(v.card === 'ruby' && v.asked === '「ルビの付け方は？」の答え', '「戻る」で、前の答えに戻る');
  await t.press(page.locator('.ask-back'));
  v = await t.view(); ok(v.card === 'ads' && v.asked === '「広告ってあるの？」の答え' && await page.locator('.ask-input').inputValue() === '広告ってあるの？', 'もう一度「戻る」と、その前の質問に戻る（質問の欄のことばも戻る）');
  await page.locator('.ask-input').fill(''); await page.waitForSelector('.ask-examples');
  v = await t.view(); ok(!v.card && v.examples.length === 6 && v.heads[0] === 'さっき見た答え', '質問の欄を空にすると、はじめの形に戻る。「さっき見た答え」も並ぶ');
  // 近いもの・見つからない
  await t.ask('消す');
  v = await t.view(); ok(!v.card && v.near.length >= 3 && /ぴったりの答えは、見つかりませんでした。近いものは、こちらです。/.test(v.none), `「消す」→ 近いものを並べる（${v.near.join('・')}）`);
  await t.ask('明日の天気を教えて');
  v = await t.view(); ok(!v.card && !v.near.length && /^見つかりませんでした。/.test(v.none) && await page.locator('.ask-tell .feedback-link').count() === 1, '「明日の天気を教えて」→「見つかりませんでした」と正直に書き、作者に伝えるボタンを出す');
  await t.ask('<img src=x onerror="window.__xss=1">');
  ok(!(await page.evaluate(() => window.__xss)) && /<img src=x/.test((await t.view()).asked), '質問の字は、そのままの字として出す');
  // 一覧から選ぶ
  const n = await page.evaluate(() => ({ n: Tsuzuri.AskData.LIST.length, sum: [...document.querySelectorAll('.ask-group-n')].reduce((a, x) => a + Number(x.textContent), 0), groups: document.querySelectorAll('.ask-group').length, items: document.querySelectorAll('.ask-group .ask-item').length }));
  ok(n.sum === n.n && n.groups === 10 && !n.items, `「一覧から選ぶ」に、${n.n}の答えが${n.groups}つに分かれて並ぶ（開くまでは、たたんである）`);
  const g = page.locator('.ask-group').nth(5);
  await t.press(g.locator('summary'));
  const item = g.locator('.ask-item').nth(3); const id = await item.getAttribute('data-id');
  await t.press(item);
  v = await t.view(); ok(v.card === id && !v.ai, `一覧の題を押すと、その答えが上に出る（${v.title}）`);
  await t.press(page.locator('.ask-back'));
  ok(await page.evaluate((id) => document.activeElement.dataset.id === id && !!document.activeElement.closest('.ask-group'), id), '「戻る」で、一覧の、押した所へ戻る');
  // 何も打たずに「調べる」
  await page.locator('.ask-input').fill(''); await page.waitForSelector('.ask-examples'); await t.press(page.locator('.ask-submit'));
  ok(await page.locator('.ask-examples').count() === 1 && await page.locator('.ask-head').count() === 0, '何も打たずに「調べる」を押しても、何も変わらない');
  // 打った字があっても、外側に触れれば閉じる（書きかけの作品ではないので）
  if (!t.touch) { await page.locator('.ask-input').fill('あ'); await page.mouse.click(10, 400); ok(await dialogs(page) === 0, '外側を押すと閉じる'); } else await t.shut();
  ok(await dialogs(page) === 0 && await keys(page) === before, '端末には、何も書き残さない（質問も、見た答えも）');
  ok(!t.sent.length && !t.sdk, 'どこにも送らない。AI の部品も読み込まない');
  ok(await page.evaluate(() => Tsuzuri.App.project.chapters[0].body) === 'リオは、門の前で足を止めた。ひみつの一文。', '本文は変わらない');
  ok(!t.errs.length, 'エラーなし ' + t.errs.join(' / '));
  await t.ctx.close();
}

// ───────────────────────────────── 〇〇を開く ─────────────────────────────────
const H2 = (re) => `[...document.querySelectorAll('.modal-header h2')].some((x) => ${re}.test(x.textContent))`;
const TAB = (re) => `${re}.test((document.querySelector('.settings .tab.active') || {}).textContent || '')`;
const PANEL = (id) => `Tsuzuri.App.route === 'write' && (() => { const x = document.querySelector('.panel-tabs .tab[data-tab="${id}"]'); if (!x || !x.classList.contains('active')) return false; const r = x.getBoundingClientRect(); return r.width > 0 && r.left >= 0 && r.right <= innerWidth + 1; })()`;
const LORE = (re) => `Tsuzuri.App.route === 'lore' && ${re}.test((document.querySelector('.lore-tabs .active') || {}).textContent || '')`;
const SEEN = (sel) => `(() => { const x = document.querySelector('${sel}'); if (!x) return false; const r = x.getBoundingClientRect(); return r.width > 0 && r.height > 0 && r.left >= -1 && r.left < innerWidth && r.top < innerHeight; })()`;
const AT = {
  marks: H2('/^かっこ・記号と読点の使い方$/'), commaspot: H2('/^かっこ・記号と読点の使い方$/'),
  home: `Tsuzuri.App.route === 'home'`, news: `!!document.querySelector('.news')`, help: H2('/^使い方$/'), rights: `${H2('/^権利と、使うときの決まり$/')} && !!document.querySelector('.rights-list')`, rename: H2('/夢筆|名前/'), import: H2('/テキストを取り込む/'),
  write: `Tsuzuri.App.route === 'write' && ${SEEN('.editor-input')}`, chapters: `Tsuzuri.App.route === 'write' && ${SEEN('.chapters .chapter-item')}`, find: `Tsuzuri.App.route === 'write' && ${SEEN('.findbar input')}`, history: `Tsuzuri.App.route === 'write' && ${H2('/版/')}`,
  proof: PANEL('proof'), cons: PANEL('cons'), aipanel: PANEL('ai'), refpanel: PANEL('ref'), stats: PANEL('stats'), preview: SEEN('.pv-overlay'), dict: `${PANEL('dict')} || ${H2('/^辞書$/')}`,
  neta: SEEN('.neta'),
  lore: `Tsuzuri.App.route === 'lore'`, person: `Tsuzuri.App.route === 'lore' && (document.querySelector('.entry-name-input') || {}).value === 'リオ'`, place: LORE('/場所/'), term: LORE('/用語/'), org: LORE('/組織/'), creature: LORE('/生物/'), relmap: LORE('/相関図/'), glyph: LORE('/文字・魔法陣/'), rules: LORE('/世界観ルール/'), timeline: LORE('/年表/'), cast: LORE('/出番表/'), names: `Tsuzuri.App.route === 'lore' && ${H2('/名前/')}`,
  check: `Tsuzuri.App.route === 'lore' && ${SEEN('.cross-pane')}`,
  ideas: `Tsuzuri.App.route === 'ideas' && ${SEEN('.quick-add textarea')}`, notes: `Tsuzuri.App.route === 'ideas' && ${SEEN('.note-bar')}`, plot: `Tsuzuri.App.route === 'plot'`, map: `Tsuzuri.App.route === 'map'`, score: H2('/採点/'), titlecheck: H2('/^題名を調べる$/'), worklang: SEEN('.lang-picks .lang-pick'), since: SEEN('.since-box'),
  export: `/投稿サイト用に書き出す/.test((document.querySelector('.popmenu') || {}).textContent || '')`, publish: H2('/投稿サイト用/'), docx: H2('/Word/'), epub: H2('/EPUB/'), manuscript: H2('/原稿用紙/'), prize: H2('/^新人賞に応募する$/'), dateproof: H2('/^書いた日の証拠$/'), penname: `${SEEN('.settings .pen-name .pen-go')} && ${TAB('/データ/')}`,
  view: TAB('/表示・入力/'), shape: `(() => { const b = document.querySelector('.settings .shape-settings'); if (!b) return matchMedia('(pointer: fine)').matches && !!document.querySelector('.settings'); const r = b.getBoundingClientRect(); return r.top >= 0 && r.top < innerHeight * 0.7; })()`, proofset: TAB('/添削ルール/'), consset: TAB('/設定チェック/'), ai: TAB('/^AI$/'), security: TAB('/セキュリティ/'), data: TAB('/データ/'),
};
// 文字のままだと、ページの決まり（CSP）で止まるので、関数にして渡す
Object.keys(AT).forEach((k) => { AT[k] = new Function(`return (${AT[k]});`); });
async function places(browser, options, name) {
  console.log(`答えの「〇〇を開く」（${name}）：`);
  const t = await open(browser, options); const { page } = t;
  const need = await page.evaluate(() => { const L = Tsuzuri.AskData.LIST; const P = Tsuzuri.Places.LIST; return [...new Set(L.map((e) => e.at).filter(Boolean))].map((at) => ({ at, id: L.find((e) => e.at === at).id, work: !!(P[at] && P[at].work) })); });
  // 作品を開いていないとき
  const bad = [];
  for (const x of need) {
    await t.show({ id: x.id }); const v = await t.view();
    const fine = x.at === 'feedback' ? await page.locator('.ask-main > .ask-card .feedback-link').count() === 1 : x.work ? !v.go && /^ある所：.+（作品を開くと使えます）$/.test(v.where) : /を開く$|くわしく$/.test(v.go) && !v.where;
    if (!fine) bad.push(`${x.at}（${v.go}・${v.where}）`);
    await t.clean();
  }
  ok(!bad.length, '作品を開いていないときは、作品の中の所は、ある所だけを書く（押しても何も起きないボタンを出さない）' + bad.join('、'));
  await work(page); await page.waitForSelector('.editor-input');
  const miss = need.filter((x) => x.at !== 'feedback' && !AT[x.at]).map((x) => x.at);
  ok(!miss.length, '開く先は、全部このテストで確かめる ' + miss);
  // 執筆の画面からと、ほかの画面から。設定の中から開いたときも
  for (const from of ['write', 'map']) {
    const wrong = [];
    for (const x of need.filter((x) => AT[x.at])) {
      await t.clean(); await page.evaluate((r) => { document.querySelectorAll('.pv-overlay').forEach((o) => o.remove()); Tsuzuri.App.navigate(r); }, from); await page.waitForTimeout(60);
      if (from === 'map') await page.evaluate(() => Tsuzuri.App.openSettings());
      await t.show({ id: x.id });
      await t.press(page.locator('.ask-main > .ask-card .place-go'));
      const there = await page.waitForFunction(AT[x.at], null, { timeout: 6000 }).then(() => true, () => false);
      await page.waitForTimeout(150);
      const still = await page.evaluate(AT[x.at]); const left = await page.locator('.ask').count(); const set = await page.locator('.settings').count();
      if (!there || !still || left || set > 1) wrong.push(`${x.at}（開いた ${there}・開いたまま ${still}・質問の画面 ${left}・設定 ${set}）`);
      if (x.at === 'preview') { await page.keyboard.press('Escape'); await page.waitForTimeout(80); }
    }
    ok(!wrong.length, `${need.length - 1}か所の「〇〇を開く」を全部押して、そこが開いた（${from === 'write' ? '執筆の画面から' : '地図の画面で、設定の中から'}）` + wrong.join('、'));
  }
  // 集中モードの間に開いたとき
  await t.clean(); await page.evaluate(() => Tsuzuri.App.navigate('write'));
  const focusBtn = page.locator('.editor-toolbar button[title^="集中モード"]');
  if (await focusBtn.isVisible().catch(() => false)) {
    await t.press(focusBtn); await page.waitForTimeout(150);
    await t.show({ id: 'typo' }); await t.press(page.locator('.ask-main > .ask-card .place-go')); await page.waitForTimeout(250);
    ok(await page.evaluate(AT.proof) && await page.evaluate(() => !document.documentElement.classList.contains('focus-writing')), '集中モードの間でも、もとの画面に戻して、添削を開く');
  }
  // 練習
  await t.clean(); await t.show({ id: 'ruby' });
  ok(/^練習してみる（約\d分）$/.test(await page.locator('.ask-lesson').textContent()), '練習できることには「練習してみる」が付く');
  await t.press(page.locator('.ask-lesson'));
  ok(await page.waitForFunction(() => Tsuzuri.Tour.isActive() && Tsuzuri.Tour.state().id === 'basics', null, { timeout: 8000 }).then(() => true, () => false) && await page.locator('.ask').count() === 0, '押すと、ルビの練習が始まる');
  ok(!t.errs.length, 'エラーなし ' + t.errs.join(' / '));
  await t.ctx.close();
}

// ───────────────────────────────── 入り口 ─────────────────────────────────
async function entry(browser) {
  console.log('入り口（パソコン）：');
  let t = await open(browser, PC); let { page } = t;
  await work(page);
  const order = [];
  for (const r of ['home', 'write', 'lore', 'ideas', 'plot', 'map']) {
    await page.evaluate((r) => Tsuzuri.App.navigate(r), r); await page.waitForTimeout(80);
    order.push(await page.evaluate(() => { const a = document.querySelector('.nav-ask').getBoundingClientRect(); const b = document.querySelector('.nav-help').getBoundingClientRect(); return [Math.round(a.top), a.height > 0 && a.top < b.top && b.top - a.bottom < 20 && b.bottom <= innerHeight].join(); }));
  }
  ok(new Set(order).size === 1 && /true$/.test(order[0]), `左の列の「質問」は、どの画面でも「使い方」のすぐ上の、同じ所にある（${order[0]}）`);
  await t.press(page.locator('.nav-ask'));
  ok(await page.locator('.ask').count() === 1, '押すと、質問の画面が開く');
  await page.keyboard.press('Escape'); await page.waitForTimeout(80);
  ok(await dialogs(page) === 0, 'Esc で閉じる');
  await page.evaluate(() => Tsuzuri.App.navigate('home')); await page.waitForSelector('.home-ask');
  ok(!t.errs.length, 'エラーなし ' + t.errs.join(' / '));
  await t.ctx.close();

  for (const [name, options] of [['スマートフォン', PHONE], ['横向きのスマートフォン', SIDE]]) {
    console.log(`入り口（${name}）：`);
    t = await open(browser, options); ({ page } = t);
    const nav = await page.evaluate(() => [...document.querySelectorAll('#sidebar .nav-item')].filter((x) => x.getBoundingClientRect().height > 0).map((x) => x.textContent));
    ok(nav.length === 7 && !nav.includes('質問'), `画面を切り替える列は、7つのまま（${nav.join('・')}）`);
    if (options === PHONE) {
      const cut = [];
      for (const w of [320, 340, 360, 412]) { await page.setViewportSize({ width: w, height: 640 }); await page.waitForTimeout(60); cut.push(...await page.evaluate(() => [...document.querySelectorAll('#sidebar .nav-item')].filter((x) => x.getClientRects().length).filter((x) => { const r = x.getBoundingClientRect(); const t = x.querySelector('span:last-child').getBoundingClientRect(); return r.left < 0 || r.right > innerWidth + 0.5 || r.width < 44 || t.width > r.width + 0.5; }).map((x) => `${innerWidth}:${x.textContent}`))); }
      ok(!cut.length, '幅320px でも、7つとも切れずに並ぶ（字も、はみ出さない） ' + cut.join('、')); await page.setViewportSize(PHONE.viewport); await page.waitForTimeout(60);
    }
    await t.press(page.locator('.home-ask'));
    ok(await page.locator('.ask').count() === 1, '作品の一覧の「質問する」で開く');
    await t.shut();
    await page.evaluate(() => Tsuzuri.App.openSettings()); await page.waitForSelector('.settings');
    const first = await page.evaluate(() => document.querySelector('.settings .settings-help .btn').textContent);
    await t.press(page.locator('.settings-ask'));
    ok(first === '質問する' && await page.locator('.ask').count() === 1 && await dialogs(page) === 1, '設定のいちばん上の「質問する」で開く（設定は閉じる）');
    await t.shut();
    await page.evaluate(() => Tsuzuri.Tour.menu()); await page.waitForSelector('.tour-ask-top');
    await t.press(page.locator('.tour-ask-top'));
    ok(await page.locator('.ask').count() === 1 && await dialogs(page) === 1, '「使い方」のいちばん上の「質問する」で開く');
    ok(await wide(page), '横にはみ出さない');
    ok(!t.errs.length, 'エラーなし ' + t.errs.join(' / '));
    await t.ctx.close();
  }

  console.log('「よくある質問」・ロック：');
  t = await open(browser, PHONE); ({ page } = t);
  await page.evaluate(() => Tsuzuri.Tour.menu()); await page.waitForSelector('.tour-faq');
  const faq = await page.evaluate(() => [...document.querySelectorAll('.tour-faq details')].map((d) => { const e = Tsuzuri.AskData.LIST.find((x) => x.id === d.dataset.id); return { id: d.dataset.id, same: !!e && d.querySelector('summary').textContent === e.q && d.querySelector('.tour-faq-a').textContent === Tsuzuri.AskView.answer(e).map((n) => n.textContent).join('') }; }));
  ok(faq.length >= 15 && faq.every((x) => x.same), `「使い方」の、よくある質問（${faq.length}）は、「質問する」と同じ答え`);
  await t.press(page.locator('.tour-ask-more'));
  ok(await page.locator('.ask').count() === 1, 'その下の「ほかのことを質問する」でも開く');
  await t.clean();
  await page.evaluate(async () => { await Tsuzuri.Store.vault.enable('ひみつの合言葉-9'); });
  await page.reload(); await page.waitForSelector('.lock-screen, .lock');
  ok(await page.locator('.nav-ask:visible, .home-ask:visible').count() === 0, 'ロックしている間は、出さない');
  await t.ctx.close();
}

// ───────────────────────────────── AI に聞く ─────────────────────────────────
async function ai(browser, options, name) {
  console.log(`AI に聞く（${name}・キーがないとき）：`);
  let t = await open(browser, options); let { page } = t;
  await t.show(); await t.ask('いい感じの設定ってどうやって考えるの');
  const text = () => page.locator('.ask-ai').textContent();
  let v = await t.view();
  ok(v.ai && v.aiFold === false && /AI にも聞けます（キーを入れた人だけ。お金がかかります）/.test(await page.locator('.ask-ai > summary').textContent()), 'キーがないときは、題だけにたたんでおく');
  await t.press(page.locator('.ask-ai > summary'));
  let s = await text();
  ok(/いまはAI は動きません。0円です。/.test(s) && /キーを入れた人が、Anthropic（AI の会社）に払います/.test(s) && await page.locator('.ask-ai-go').count() === 0, '開くと「いまはAI は動きません。0円です。」。「AIに聞く」のボタンは出さない');
  await t.press(page.locator('.ask-ai .place-go'));
  ok(await page.evaluate(AT.ai) && !t.sdk, '設定の「AI」を開くボタンがある');
  await t.ctx.close();

  console.log(`AI に聞く（${name}・キーがあるとき）：`);
  t = await open(browser, options, { key: true }); ({ page } = t);
  await work(page); await page.waitForSelector('.editor-input');
  await t.show(); await t.ask('明日の天気を教えて');
  s = await text();
  const row = await page.evaluate(() => { const g = document.querySelector('.ask-ai-go').getBoundingClientRect(); const f = document.querySelector('.ask-ai-fee').getBoundingClientRect(); return { above: f.bottom <= g.top, gap: Math.round(g.top - f.top) }; });
  ok(/押すと、お金がかかります。1回で、多くても約\d+円です。/.test(s) && row.above, `ボタンの上に「${(s.match(/押すと、お金がかかります。[^。]+。/) || [''])[0]}」と書いてある`);
  ok(/払うのはAPIキーを入れた人（あなた）です。/.test(s) && /押さなければ、0円です。/.test(s) && /作品や設定資料は送りません。/.test(s) && /AI の答えは、まちがうことがあります。/.test(s) && /使う AI は Claude Opus 5\.5 です/.test(s) && /今月 0円（まだ使っていません）/.test(s), 'だれが払うか・押さなければ0円・何を送るか・まちがうこと・使う AI・今月の分も、押す前に読める');
  ok(!t.sdk && !(await page.evaluate(() => window.__aiCalls)), '押すまでは、何も送らない（AI の部品も読み込まない）');
  await t.ask('ルビの付け方は？');
  v = await t.view(); ok(v.aiFold === false, '答えが見つかったときは、AI のことはたたんでおく');
  await t.press(page.locator('.ask-ai > summary'));
  const most = Number((await text()).match(/多くても約([\d,]+)円/)[1].replace(/,/g, ''));
  // 押す
  await page.evaluate(() => { window.__ai = { hold: true }; });
  await t.press(page.locator('.ask-ai-go'));
  await page.waitForFunction(() => window.__aiGo);
  await page.locator('.ask-input').pressSequentially('と', { delay: 20 }); await page.waitForTimeout(350);
  ok(await page.locator('.ask-ai-stop').count() === 1 && await page.locator('.ask-hints').count() === 0, '待っている間に字を打っても、画面は入れかわらない（払った答えを、のがさない）');
  ok(/AI に聞いています…/.test(await page.locator('.ask-ai-state').textContent()) && await page.locator('.ask-ai-stop').count() === 1 && await page.locator('.ask-ai-go').count() === 0 && await page.evaluate(() => Tsuzuri.AI.busy()), '押すと「AI に聞いています…」。二重には押せない。「やめる」が出る');
  await page.evaluate(() => window.__aiGo()); await page.waitForSelector('.ask-ai-answer');
  s = await page.locator('.ask-ai-out').textContent();
  ok(/AI が作った文です。まちがうことがあります。/.test(s) && /ルビは、執筆の画面の「ルビ」を押すと付けられます。/.test(s), '答えには「AI が作った文です。まちがうことがあります」と付く');
  ok(await page.locator('.ask-ai-out .ask-card').count() === 2 && await page.locator('.ask-ai-out .ask-card').first().getAttribute('data-id') === 'ruby', 'もとにした、夢筆の説明の全文も並ぶ');
  const real = await page.evaluate(() => Math.ceil(Tsuzuri.AICost.spent().usd * 160));
  ok(/前回 約7円・今月 約7円（1回）/.test(await page.locator('.ask-ai-now').textContent()), `使った分が、前回と今月に出る（${await page.locator('.ask-ai-now').textContent()}）`);
  ok(real <= most, `「多くても」（約${most}円）を、こえていない（${real}円）`);
  ok(/ask-ai-answer/.test((await t.view()).focus) && await page.locator('.ask-ai-go').count() === 1 && !(await page.evaluate(() => Tsuzuri.AI.busy())), '読み上げの位置は、答えへ移る。もう一度聞くこともできる');
  // 送った中身
  const c = await page.evaluate(() => window.__aiCalls);
  const p = c[0]; const all = JSON.stringify(p);
  ok(c.length === 1 && !/ひみつ|リオ|質問の確認/.test(all), '送ったのは1回。本文・設定・作品の名前は、入っていない');
  ok(p.messages.length === 1 && p.messages[0].content.endsWith('<question>\nルビの付け方は？\n</question>') && p.messages[0].content.startsWith('<docs>'), '説明の文を先に、質問をいちばん後ろに置く');
  ok(p.output_config.effort === 'low' && p.output_config.format.type === 'json_schema' && p.max_tokens === 4000 && !p.fallbacks && !p.betas, '考える深さは「軽め」。ほかの AI に送り直す仕組みは使わない（1回分をこえない）');
  const doc = await page.evaluate((s) => ({ all: Tsuzuri.AskData.LIST.every((e) => s.includes(`${e.id}：${e.q}`)), n: (s.match(/<entry id=/g) || []).length, mark: /\{\{|\}\}|\{nav\}|\{help\}/.test(s), no: s.includes('collab：ほかの人と、いっしょに書けますか？（この機能はない）'), btn: s.includes('「ルビ」 を押します') }), p.messages[0].content);
  ok(doc.all && doc.n === 10 && !doc.mark && doc.no && doc.btn, `渡すのは、全部の題（ある・ないの印つき）と、近い答え${doc.n}個の全文。ボタンは「」で書く`);
  const max = await page.evaluate((p) => { const bytes = new TextEncoder().encode(p.system + p.messages[0].content).length; const { in: i, out } = Tsuzuri.AICost.PRICE['claude-opus-5-5']; return Math.ceil(((bytes + 1500) * i + p.max_tokens * out) / 1e6 * 160); }, p);
  ok(max === most, `「多くても約${most}円」は、送る文のバイト数と、答えの長さの上限から計算したもの（${max}円）`);

  // 答えが分からないとき・変な答え
  await page.evaluate(() => { window.__ai = { reply: { found: false, answer: '夢筆の説明には、見つかりませんでした。', items: ['ない名前', 'ruby', 'ruby', 'boten', 'preview', 'find'] } }; });
  await t.press(page.locator('.ask-ai-go')); await page.waitForFunction(() => /見つかりませんでした/.test((document.querySelector('.ask-ai-text') || {}).textContent || ''));
  ok(await page.evaluate(() => [...document.querySelectorAll('.ask-ai-out .ask-card')].map((x) => x.dataset.id).join()) === 'ruby,boten,preview', '知らない名前や、同じ名前は除いて、3つまで出す');
  await page.evaluate(() => { window.__ai = { reply: { answer: '<b onclick=alert(1)>太字</b>\n二行目', items: [] } }; });
  await t.press(page.locator('.ask-ai-go')); await page.waitForFunction(() => /二行目/.test((document.querySelector('.ask-ai-out') || {}).textContent || ''));
  ok(await page.evaluate(() => document.querySelectorAll('.ask-ai-text').length === 2 && !document.querySelector('.ask-ai-text b')), '答えの字は、そのままの字として出す');
  // 誤り
  const errs = [];
  for (const [set, re] of [[{ fail: 401 }, /キー/], [{ fail: 429 }, /./], [{ fail: 0 }, /./], [{ text: 'こわれた' }, /読み取れませんでした/], [{ text: '{"found":true,"answer":"","items":[]}' }, /読み取れませんでした/], [{ more: { stop_reason: 'max_tokens' } }, /質問を短くして/], [{ more: { stop_reason: 'refusal', content: [] } }, /応じませんでした/]]) {
    await page.evaluate((s) => { window.__ai = s; }, set);
    await t.press(page.locator('.ask-ai-go')); await page.waitForFunction(() => document.querySelector('.ask-ai-go')); await page.waitForTimeout(60);
    const m = await page.locator('.ask-ai-state').textContent();
    if (!re.test(m) || /選択範囲/.test(m) || !/二行目/.test(await page.locator('.ask-ai-answer').textContent())) errs.push(`${JSON.stringify(set)}→${m}`);
  }
  ok(!errs.length, '誤りのときは、わけを書いて、もう一度押せる。前にもらった答えは、残っている ' + errs.join(' / '));
  // やめる・閉じる・別の質問
  await page.evaluate(() => { window.__aiAborted = 0; window.__aiGo = null; window.__ai = { hold: true }; });
  await t.press(page.locator('.ask-ai-go')); await page.waitForFunction(() => window.__aiGo); await t.press(page.locator('.ask-ai-stop')); await page.waitForSelector('.ask-ai-go');
  ok(await page.evaluate(() => window.__aiAborted) === 1 && !(await page.evaluate(() => Tsuzuri.AI.busy())), `「やめる」で止まる（${await page.locator('.ask-ai-state').textContent()}）`);
  await page.evaluate(() => { window.__aiGo = null; window.__ai = { hold: true }; });
  await t.press(page.locator('.ask-ai-go')); await page.waitForFunction(() => window.__aiGo); await t.ask('地図を作るには？'); await page.waitForTimeout(100);
  ok(await page.evaluate(() => window.__aiAborted) === 2 && (await t.view()).card === 'map-new', '別の質問をすると、前の AI は止まる');
  await t.press(page.locator('.ask-ai > summary')); await page.evaluate(() => { window.__aiGo = null; window.__ai = { hold: true }; });
  await t.press(page.locator('.ask-ai-go')); await page.waitForFunction(() => window.__aiGo); await t.shut(); await page.waitForTimeout(100);
  ok(await page.evaluate(() => window.__aiAborted) === 3 && !(await page.evaluate(() => Tsuzuri.AI.busy())), '画面を閉じても、止まる');
  // 払った答えは、画面を閉じても、もう一度見られる
  const n0 = await page.evaluate(() => window.__aiCalls.length);
  await t.show(); v = await t.view();
  ok(v.heads[0] === 'さっきの AI の答え（見直しは無料）' && await page.locator('.ask-item[data-q]').count() === 1, 'もう一度開くと、「さっきの AI の答え」が並ぶ');
  await t.press(page.locator('.ask-item[data-q="ルビの付け方は？"]')); v = await t.view();
  ok(v.aiFold === undefined && /二行目/.test(await page.locator('.ask-ai-answer').textContent()) && /見直すだけなら、お金はかかりません。/.test(await page.locator('.ask-ai-state').textContent()) && await page.evaluate(() => window.__aiCalls.length) === n0, '押すと、払った答えがそのまま出る。新しく送らない（お金はかからない）');
  ok(!/二行目/.test(await page.evaluate(() => JSON.stringify(localStorage) + JSON.stringify(sessionStorage))), '端末には残さない（夢筆を閉じるまで）');
  await t.shut();
  // 30日保存する AI・安い AI
  const fee = {};
  for (const [m, re] of [['claude-opus-5-6', /送った文は、30日間、Anthropic に保存されます。/], ['claude-haiku-5-5', /使う AI は Claude Haiku 5\.5 です/]]) {
    await page.evaluate((m) => { Tsuzuri.App.settings.aiModel = m; }, m); await t.show({ q: '明日の天気を教えて' });
    s = await text(); fee[m] = s.match(/多くても約\d+円/)[0];
    ok(re.test(s) && (m === 'claude-opus-5-6' || !/30日間/.test(s)), `${m === 'claude-opus-5-6' ? 'Opus 5.6 を選んでいるときは、30日保存されることも書く' : 'Haiku を選んでいるときは、その料金で書く'}（${fee[m]}）`);
    await t.shut();
  }
  ok(!t.sent.length, 'ほかの所には、何も送らない');
  ok(!t.errs.length, 'エラーなし ' + t.errs.join(' / '));
  await t.ctx.close();
}

// ───────────────────────────────── 見た目 ─────────────────────────────────
const contrast = (page, sel) => page.evaluate((sel) => {
  const rgb = (s) => (s.match(/[\d.]+/g) || []).map(Number);
  const lum = (c) => { const f = c.slice(0, 3).map((v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }); return 0.2126 * f[0] + 0.7152 * f[1] + 0.0722 * f[2]; };
  return [...document.querySelectorAll(sel)].filter((e) => e.offsetParent && e.textContent.trim() && [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())).map((e) => {
    let bg = [255, 255, 255];
    for (let x = e; x; x = x.parentElement) { const b = rgb(getComputedStyle(x).backgroundColor); if (b.length && (b.length < 4 || b[3] === 1)) { bg = b; break; } }
    const [a, b] = [lum(rgb(getComputedStyle(e).color)), lum(bg)].sort((x, y) => y - x);
    return { r: Math.round((a + 0.05) / (b + 0.05) * 100) / 100, c: `${e.tagName}.${e.className} 「${e.textContent.slice(0, 12)}」` };
  }).reduce((m, v) => (v.r < m.r ? v : m), { r: 99, c: '' });
}, sel);
async function look(browser) {
  console.log('見た目と、使いやすさ：');
  for (const [name, options] of [['スマートフォン', PHONE], ['小さなスマートフォン', { viewport: { width: 320, height: 568 }, hasTouch: true, isMobile: true }], ['横向き', SIDE], ['パソコン', PC]]) {
    const t = await open(browser, options, { key: true }); const { page } = t;
    await work(page); await page.waitForSelector('.editor-input');
    let min = 99; let over = 0;
    for (const o of [{}, { q: 'ルビの付け方は？' }, { q: '消す' }, { q: '明日の天気を教えて' }, { id: 'where-saved' }]) {
      await t.show(o); await page.evaluate(() => { document.querySelectorAll('.ask details').forEach((d, i) => { if (i < 4) d.open = true; }); }); await page.waitForTimeout(60);
      if (!(await wide(page))) { over++; console.log('   はみ出し：' + JSON.stringify(o) + await page.evaluate(() => { const b = document.querySelector('.modal-body'); const R = b.getBoundingClientRect().left + b.clientWidth; return ` 画面${document.documentElement.scrollWidth}/${innerWidth} 中身${b.scrollWidth}/${b.clientWidth} ` + [...b.querySelectorAll('*')].filter((x) => x.getBoundingClientRect().right > R + 0.5).slice(0, 4).map((x) => x.className || x.tagName).join('・'); })); }
      if (t.touch) min = Math.min(min, await page.evaluate(() => Math.min(...[...document.querySelectorAll('.ask :is(button, a.btn, summary, input)')].filter((x) => x.offsetParent).map((x) => x.getBoundingClientRect().height))));
      await t.clean();
    }
    ok(!over && (!t.touch || min >= 43.9), `${name}：横にはみ出さない${t.touch ? `・押す所は、どれも高さ44px以上（${min}px）` : ''}`);
    if (name === '横向き') { await t.show({ q: 'ルビの付け方は？' }); await page.waitForTimeout(80); ok(await page.evaluate(() => { const a = document.querySelector('.ask-card').getBoundingClientRect(); const b = document.querySelector('.modal-body').getBoundingClientRect(); return a.top < b.top + b.height * 0.5; }), '横向きでも、調べると、答えがすぐ見える所に出る'); }
    ok(!t.errs.length, 'エラーなし ' + t.errs.join(' / '));
    await t.ctx.close();
  }
  for (const theme of ['light', 'sepia', 'dark']) {
    const t = await open(browser, PHONE, { key: true, store: { settings: JSON.stringify({ theme }) } }); const { page } = t;
    let worst = { r: 99, c: '' };
    for (const o of [{}, { q: '友だちといっしょに書ける？' }, { q: '消す' }, { q: '明日の天気を教えて' }]) {
      await t.show(o); await page.evaluate(() => { document.querySelectorAll('.ask details').forEach((d, i) => { if (i < 4) d.open = true; }); });
      if (o.q === '明日の天気を教えて') { await t.press(page.locator('.ask-ai-go')); await page.waitForSelector('.ask-ai-answer'); }
      await page.waitForTimeout(400);
      const c = await contrast(page, '.ask *'); if (c.r < worst.r) worst = c;
      await t.clean();
    }
    ok(worst.r >= 4.5, `${{ light: '白', sepia: 'セピア', dark: '黒' }[theme]}：字と背景の差は 4.5 以上（いちばん低い所 ${worst.r}：${worst.c}）`);
    await t.ctx.close();
  }
  // キーボードだけで
  const t = await open(browser, PC); const { page } = t;
  await page.locator('.nav-ask').focus(); await page.keyboard.press('Enter'); await page.waitForSelector('.ask'); await page.waitForTimeout(80);
  await page.keyboard.type('地図に町を置きたい'); await page.keyboard.press('Enter'); await page.waitForSelector('.ask-card');
  let v = await t.view(); ok(v.card === 'map-stamp' && /ask-head/.test(v.focus), 'キーボードだけで、聞いて、答えへ移れる');
  await page.keyboard.press('Tab'); ok(/ask-back/.test((await t.view()).focus), 'Tab で「戻る」へ'); await page.keyboard.press('Enter'); await page.waitForTimeout(60);
  ok((await t.view()).examples.length === 6, 'Enter で、はじめの形に戻る');
  await page.keyboard.press('Escape'); await page.waitForTimeout(80);
  ok(await dialogs(page) === 0 && /nav-ask/.test((await t.view()).focus), 'Esc で閉じて、もとの所へ戻る');
  // 用意と、探す速さ（遅い端末のかわりに、4倍遅くして）
  const cdp = await t.ctx.newCDPSession(page); await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  const ms = await page.evaluate(async () => {
    Tsuzuri.Ask.reset(); let long = 0; let last = performance.now(); let run = true;
    const tick = () => { const n = performance.now(); long = Math.max(long, n - last); last = n; if (run) setTimeout(tick, 0); }; tick();
    const t0 = performance.now(); await Tsuzuri.Ask.prepare(); const all = performance.now() - t0; run = false;
    const t1 = performance.now(); Tsuzuri.Ask.search('ルビの付け方は？'); return { all: Math.round(all), long: Math.round(long), one: Math.round(performance.now() - t1) };
  });
  ok(ms.long <= 120 && ms.one <= 120, `4倍遅い端末でも、用意の間に画面が止まらない（全部で${ms.all}ミリ秒・いちばん長い区切り${ms.long}ミリ秒・1回の質問${ms.one}ミリ秒）`);
  ok(!t.errs.length, 'エラーなし ' + t.errs.join(' / '));
  await t.ctx.close();
}

(async () => {
  const browser = await chromium.launch();
  try {
    if (on('find')) { await find(browser, PHONE, 'スマートフォン'); await find(browser, PC, 'パソコン'); }
    if (on('places')) { await places(browser, PHONE, 'スマートフォン'); await places(browser, PC, 'パソコン'); await places(browser, SIDE, '横向き'); }
    if (on('entry')) await entry(browser);
    if (on('ai')) { await ai(browser, PHONE, 'スマートフォン'); await ai(browser, PC, 'パソコン'); }
    if (on('look')) await look(browser);
  } finally { await browser.close(); }
})().catch((e) => { console.error(e); process.exit(1); });
