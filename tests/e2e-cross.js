// 設定と本文の食い違い（執筆の「設定チェック」と、設定資料の「食い違い」）を、画面を動かして確かめる。
//   python3 -m http.server 8765 &   （リポジトリ直下で） のあとに  node tests/e2e-cross.js
//   E2E_ONLY=write,view で、その組だけを動かす（write, view, near, marks, ai, look, long, file）
// ・部品は、比べる設定がある作品でだけ、手のあいたときに読み込む。読み込めなくても、前からの調べ方で動く
// ・「無視」は、その設定のその言葉だけ。打っている間も、印は言葉について動く
// ・設定資料の「食い違い」：どの設定も5つの様子のどれかに入る。本文を直して戻ると、消える
// ・調べても、本文も設定も変えない。外へ何も送らない
// ・AI に見てもらうのは、キーがあって、ボタンを押したときだけ。送るのは、決められなかった設定と、関係のありそうな文だけ（にせの AI で確かめる）
// ・言葉の意味のデータは、はじめて「食い違い」を開いたときに1度だけ読み込む。読み込めなくても、ほかは動く
// ・長い作品でも、画面を待たせない。1ファイル版・オフラインでも動く
const path = require('path');
const { chromium } = require('playwright');
const BASE = process.env.BASE_URL || 'http://127.0.0.1:8765/index.html';
const ONLY = (process.env.E2E_ONLY || '').split(',').filter(Boolean);
const PHONE = { viewport: { width: 390, height: 800 }, isMobile: true, hasTouch: true };
const PC = { viewport: { width: 1280, height: 800 } };
const ONE = '　リオの青い瞳に、火が映った。\n　セレナには、三つ下の弟がいる。\n　リオは右手で剣を抜いた。\n「行くよ」とセレナは言った。\n　森の奥で、鳥が鳴いた。';
const TWO = '　リオは緑の瞳を細めた。\n　リオは人見知りなので、だれとも話さなかった。\n　その朝も、パンを焼くにおいがした。';
/** にせの AI：設定の文に「人見知り」があれば食い違い、「北の村」があれば合っている、ほかは決められない（window.__ai で、変な答え・失敗・待たせる を選べる） */
const FAKE = `
class APIError extends Error {} class APIUserAbortError extends APIError {} class RateLimitError extends APIError {} class APIConnectionError extends APIError {}
const K = { APIError, APIUserAbortError, RateLimitError, APIConnectionError, AuthenticationError: class extends APIError {}, PermissionDeniedError: class extends APIError {}, NotFoundError: class extends APIError {}, BadRequestError: class extends APIError {}, InternalServerError: class extends APIError {} };
export default class Anthropic {
  constructor(o) { this.opts = o; this.beta = { messages: { stream(params, ro) { (window.__calls = window.__calls || []).push(params); const on = {}; const mode = window.__ai || ''; window.__ai = '';
    return { on(e, f) { on[e] = f; return this; }, async finalMessage() {
      if (mode === 'limit') throw Object.assign(new RateLimitError('rate'), { status: 429, headers: { get() { return null; } } });
      if (on.connect) on.connect(); if (mode === 'hold') await new Promise((ok, no) => { window.__go = ok; ro.signal.addEventListener('abort', () => no(new APIUserAbortError('aborted'))); });
      const items = params.messages[0].content.split('\\n').filter((l) => /^S\\d+ /.test(l)).map((l) => { const s = /^S\\d+/.exec(l)[0]; const p = (/P\\d+/.exec(l) || [''])[0]; return /人見知り/.test(l) ? { setting: s, verdict: 'contradicts', place: p, reason: '<b>だれとも</b>話さないはずの人が、よく話しています' } : /北の村/.test(l) ? { setting: s, verdict: 'matches', place: p, reason: '生まれた村の名が、設定どおりです' } : { setting: s, verdict: 'unclear', place: '', reason: '' }; });
      const text = mode === 'odd' ? JSON.stringify({ items: [{ setting: 'S999', verdict: 'contradicts', place: 'P1', reason: 'x' }, { setting: 'S1', verdict: 'contradicts', place: 'P999', reason: 'x' }, { setting: 'S2', verdict: 'へん', place: 'P1', reason: 'x' }, null] }) : JSON.stringify({ items });
      return { model: params.model, stop_reason: 'end_turn', usage: { input_tokens: 1200, output_tokens: 300, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 }, content: [{ type: 'text', text }] }; } }; } } }; }
}
Object.assign(Anthropic, K); export { Anthropic };
`;
let ng = 0;
const ok = (c, m) => { if (!c) ng++; console.log((c ? '  ✓ ' : '  ✗ ') + m); };
const started = (page) => page.waitForFunction(() => window.Tsuzuri && Tsuzuri.App && Tsuzuri.App.openProject && !document.getElementById('boot') && (Tsuzuri.App.project || document.querySelector('.home-feedback')));

/** o … { chapters, bare（設定なし）, theme, url, cut（読み込ませない部品）, tab（はじめに開く画面） } */
async function setup(browser, dev, o) {
  o = o || {}; const ctx = await browser.newContext(Object.assign({ serviceWorkers: 'block', locale: 'ja-JP', timezoneId: 'Asia/Tokyo' }, dev || PC));
  await ctx.addInitScript((t) => {
    if (!/^(http|file)/.test(location.protocol)) return;
    try {
      ['tourAutoStarted', 'tourOffered', 'renameNoticed', 'tipsOff'].forEach((k) => localStorage.setItem('tsuzuri.' + k, 'true')); localStorage.setItem('tsuzuri.tutorialVer', '4'); localStorage.setItem('tsuzuri.newsSeen', '"2999-01-01"');
      if (t && !localStorage.getItem('tsuzuri.settings')) localStorage.setItem('tsuzuri.settings', JSON.stringify({ theme: t }));
    } catch (e) { /* なし */ }
  }, o.theme);
  const got = []; const out = []; await ctx.route((u) => /^https?:$/.test(u.protocol) && !/^(127\.0\.0\.1|localhost)$/.test(u.hostname), (r) => { if (!/fonts\.(googleapis|gstatic)\.com/.test(r.request().url())) out.push(r.request().url()); return r.abort(); });
  if (o.cut) await ctx.route(o.cut, (r) => r.abort());
  const page = await ctx.newPage(); const errs = []; const bin = []; page.on('pageerror', (e) => errs.push(e.message)); page.on('request', (r) => { if (/data\/words\.bin/.test(r.url())) bin.push(r.url()); const m = /js\/((?:vendor\/)?(?:cross(?:words|gen|act|check|find)|ja-okuri|jaread)\.js)/.exec(r.url()); if (m && !got.includes(m[1])) got.push(m[1]); });
  await page.goto(o.url || BASE); await started(page);
  await page.evaluate(async ({ chs, bare, tab }) => {
    const S = Tsuzuri.Store; const L = Tsuzuri.Lore; const p = S.newProject('照合のためし'); p.chapters = chs.map((b, i) => ({ id: 'c' + (i + 1), title: '第' + (i + 1) + '話の題', body: b, memo: '', synopsis: '' }));
    if (!bare) {
      const a = L.newEntry('character', 'リオ・アルベイン'); a.id = 'rio'; a.aliases = ['リオ']; Object.assign(a.fields, { gender: '男', age: '16', eyes: '緑', hair: '茶色の短髪', firstPerson: '俺', personality: '人見知り。左利き。', background: '北の村ノルデの生まれ。' });
      const m = L.newEntry('character', 'セレナ・ヴァルト'); m.id = 'sel'; m.aliases = ['セレナ']; Object.assign(m.fields, { gender: '女', age: '19', eyes: '青', hair: '銀色のロングヘア', firstPerson: '私', background: '王都の商家の一人娘。' });
      const n = L.newEntry('place', '黒霧の森'); n.id = 'mori'; Object.assign(n.fields, { kind: '森', desc: '一年中、霧が晴れない。' }); p.entries.push(a, m, n); p.timeline.push({ id: 't1', when: '王国暦300年', title: '王都の大火', desc: '' });
    }
    S.normalize(p); await S.saveProject(p); await Tsuzuri.App.openProject(p.id, tab ? 'lore' : 'write'); if (tab) Tsuzuri.App.navigate('lore', { tab });
  }, { chs: o.chapters || [ONE, TWO], bare: !!o.bare, tab: o.tab || '' });
  return { ctx, page, errs, got, out, bin };
}
const cons = (page) => page.evaluate(() => Tsuzuri.Views.write.state().issues.filter((x) => x.source === 'consistency').map((x) => ({ rule: x.ruleId, text: x.text, at: x.start, same: Tsuzuri.Views.write.state().textarea.value.slice(x.start, x.end) === x.text, msg: x.message })));
/** 照合が、いまの本文まで終わるのを待つ */
const crossed = (page) => page.waitForFunction(() => { const s = Tsuzuri.Views.write.state(); if (!s || !Tsuzuri.Cross.ready()) return false; const q = Tsuzuri.Cross.quick(Tsuzuri.App.project, s.ch, s.textarea.value); return !!(q && q.exact); }, null, { timeout: 20000 }).then(() => page.waitForTimeout(80));
const swept = (page) => page.waitForFunction(() => document.querySelector('.cross-lead') && Tsuzuri.Cross.fresh(Tsuzuri.App.project, Tsuzuri.CrossView.result(), Tsuzuri.App.settings.consistency) && !document.querySelector('.cross-bar .meter'), null, { timeout: 60000 }).then(() => page.waitForTimeout(60));
const chips = (page) => page.evaluate(() => Object.fromEntries([...document.querySelectorAll('.cross-chip')].map((x) => [x.dataset.state, +x.querySelector('b').textContent.replace(/,/g, '')])));
const pick = async (page, s) => { await page.locator(`.cross-chip[data-state="${s}"]`).click(); await page.waitForTimeout(60); };
const row = (page, name, label) => page.locator('.cross-card').filter({ has: page.locator('.note-name', { hasText: name }) }).locator('.cross-row').filter({ has: page.locator('.cross-k', { hasText: new RegExp('^' + label + '$') }) });
const lore = async (page) => { await page.evaluate(() => Tsuzuri.App.navigate('lore', { tab: 'check' })); await swept(page); };
const panel = async (page) => { await page.evaluate(() => Tsuzuri.Views.write.openPanel('cons')); await page.waitForTimeout(80); };
const undo = async (page) => { await page.locator('#toast.show .toast-action').click(); await page.waitForTimeout(120); };
const reopen = async (page) => { await page.evaluate(async () => { await Tsuzuri.App.saveNow(); }); await page.reload(); await started(page); await page.waitForFunction(() => Tsuzuri.App.project); };

const T = {
  async write(browser) {
    console.log('■ 執筆の画面');
    const { ctx, page, errs, got, out } = await setup(browser); await page.waitForSelector('.editor-input'); const had = (await cons(page)).map((x) => x.rule); await crossed(page); const l = await cons(page); const by = (t) => l.find((x) => x.text === t);
    ok(had.includes('appearance'), '開いてすぐは、前からの調べ方で、瞳の色を知らせる'); ok(got.length === 7, `手があくと、比べる部品を読み込む（${got.length}つ）`);
    ok(by('青い瞳') && by('青い瞳').rule === 'appearance' && l.filter((x) => x.text === '青い瞳').length === 1, '瞳の色は、1つだけ知らせる'); ok(by('弟') && by('弟').rule === 'cross-person' && /きょうだい/.test(by('弟').msg) && /一人娘/.test(by('弟').msg), '「一人娘」なのに弟がいる、を知らせる：' + (by('弟') || {}).msg);
    ok(!l.some((x) => /一人称|俺/.test(x.text)) && l.every((x) => x.same), '印の場所は、その言葉の所');
    await panel(page); ok(await page.locator('.panel-body .issue-card', { hasText: 'きょうだい' }).count() === 1, '「設定チェック」に出る'); await page.locator('.panel-body .issue-card', { hasText: 'きょうだい' }).locator('button[title="その他"]').click(); ok(await page.locator('.popmenu-item', { hasText: '設定資料で開く' }).count() === 1, '「その他」から、その人の設定を開ける'); await page.keyboard.press('Escape'); await page.waitForTimeout(80);
    // 打っている間：印が言葉について動く。直すと消える
    await page.evaluate(() => { const t = Tsuzuri.Views.write.state().textarea; t.focus(); t.setSelectionRange(1, 1); }); await page.keyboard.insertText('その夜、'); await page.waitForTimeout(520); const l2 = await cons(page); ok(l2.length === l.length && l2.every((x) => x.same) && l2.find((x) => x.text === '弟').at === by('弟').at + 4, '前に書き足すと、印も一緒に動く'); await crossed(page);
    await page.evaluate(() => { const t = Tsuzuri.Views.write.state().textarea; const i = t.value.indexOf('三つ下の弟がいる'); t.setSelectionRange(i, i + 8); }); await page.keyboard.insertText('兄弟がいない'); await page.waitForTimeout(520); ok(!(await cons(page)).some((x) => x.text === '弟'), '直している所の印は、すぐ消える'); await crossed(page); ok(!(await cons(page)).some((x) => /きょうだい/.test(x.msg)), '直すと、知らせが消える');
    await page.evaluate(() => { const t = Tsuzuri.Views.write.state().textarea; const i = t.value.indexOf('兄弟がいない'); t.setSelectionRange(i, i + 6); }); await page.keyboard.insertText('三つ下の弟がいる'); await page.waitForTimeout(520); await crossed(page); ok((await cons(page)).some((x) => x.text === '弟'), 'また書くと、また知らせる');
    // 選んでいる知らせは、調べ直しても、そのまま
    await page.locator('.panel-body .issue-card', { hasText: 'きょうだい' }).click(); await page.waitForTimeout(100); await page.evaluate(() => { const t = Tsuzuri.Views.write.state().textarea; t.setSelectionRange(t.value.length, t.value.length); }); await page.keyboard.insertText('\n　雨だ。'); await page.waitForTimeout(520); await crossed(page);
    ok(await page.evaluate(() => { const s = Tsuzuri.Views.write.state(); return s.active != null && s.active >= 0 && s.issues[s.active] && s.issues[s.active].text === '弟'; }), '選んでいる知らせは、調べ直しても変わらない');
    // 前に、ほかの知らせが増えても（番号がずれても）、選んでいるものは同じ
    await page.evaluate(() => { const t = Tsuzuri.Views.write.state().textarea; t.setSelectionRange(0, 0); }); await page.keyboard.insertText('　セレナは緑の瞳で、リオを見た。\n'); await page.waitForTimeout(520); await crossed(page);
    ok((await cons(page)).some((x) => x.text === '緑の瞳') && await page.evaluate(() => { const s = Tsuzuri.Views.write.state(); const it = s.issues[s.active]; return !!it && it.text === '弟' && document.querySelector('.panel-body .issue-card.active') && /きょうだい/.test(document.querySelector('.panel-body .issue-card.active').textContent) && !document.querySelector('.issue-bar').hidden && /きょうだい/.test(document.querySelector('.issue-bar').textContent); }), '前に知らせが増えても、選んでいるものは変わらない');
    // 無視と、項目のオン・オフ
    await page.locator('.panel-body .issue-card', { hasText: 'きょうだい' }).locator('button[title="その他"]').click(); await page.locator('.popmenu-item', { hasText: 'この指摘を無視' }).click(); await page.waitForTimeout(100); ok(!(await cons(page)).some((x) => x.text === '弟') && (await cons(page)).some((x) => x.text === '青い瞳'), '「無視」にすると、それだけ消える');
    await reopen(page); await page.evaluate(() => Tsuzuri.App.navigate('write')); await page.waitForSelector('.editor-input'); await crossed(page); ok(!(await cons(page)).some((x) => x.text === '弟') && (await cons(page)).some((x) => x.text === '青い瞳'), '開き直しても、「無視」のまま');
    await panel(page); await page.locator('.panel-body .issue-card', { hasText: '瞳' }).first().locator('button[title="その他"]').click(); await page.locator('.popmenu-item', { hasText: 'を無効にする' }).click(); await page.waitForTimeout(150); ok(!(await cons(page)).some((x) => x.rule === 'appearance'), '項目をオフにすると、知らせない');
    ok(!errs.length && !out.length, `エラーなし・外へ何も送らない ${errs.concat(out).join(' / ')}`); await ctx.close();
    { const x = await setup(browser, PC, { bare: true }); await x.page.waitForSelector('.editor-input'); await x.page.waitForTimeout(1500); ok(!x.got.length && !x.errs.length, '設定のない作品では、部品を読み込まない'); await x.ctx.close(); }
    { const x = await setup(browser, PC, { cut: /js\/crosscheck\.js/ }); await x.page.waitForSelector('.editor-input'); await x.page.waitForTimeout(1800); const m = await cons(x.page); ok(m.some((y) => y.rule === 'appearance') && !m.some((y) => y.rule === 'cross-person') && !x.errs.length, '部品を読み込めなくても、前からの調べ方で動く ' + x.errs.join(' / ')); await x.ctx.close(); }
  },

  async view(browser) {
    console.log('■ 設定資料の「食い違い」');
    const { ctx, page, errs, out } = await setup(browser); await page.waitForSelector('.editor-input'); await crossed(page); const before = await page.evaluate(() => JSON.stringify(Tsuzuri.App.project)); await panel(page);
    await page.locator('.panel-body .btn', { hasText: '全話を調べる' }).click(); await swept(page); ok(await page.locator('.lore-tab.active', { hasText: '食い違い' }).count() === 1, '「設定チェック」の「全話を調べる」から開く'); ok(/つの?に、食い違いがありそうです|つに、食い違い/.test(await page.locator('.cross-lead').textContent()), await page.locator('.cross-bar').innerText());
    const n = await chips(page); const [all, also] = await page.evaluate(() => { const R = Tsuzuri.CrossView.result(); return [R.rows.length, R.also]; }); ok(n.bad + n.maybe + n.look + n.same + n.none === all + also && all >= 20, `どの設定も、5つの様子のどれかに入る（${JSON.stringify(n)} ＝ ${all}、「見てほしい」にも並ぶもの ${also}）`); ok(await page.evaluate((b) => JSON.stringify(Tsuzuri.App.project) === b, before), '調べても、作品のデータを何も変えない');
    ok(await page.evaluate(() => { const p = Tsuzuri.App.project; const R = Tsuzuri.CrossView.result(); const keys = ['gender', 'age', 'eyes', 'hair', 'firstPerson', 'personality', 'background', 'kind', 'desc']; return p.entries.every((e) => keys.every((k) => !e.fields[k] || R.rows.some((q) => q.it.owner === e.id && q.it.field === k))) && R.rows.some((q) => q.it.field === 'timeline'); }), '書いてある欄は、1つも抜けずに一覧にある');
    ok(await page.locator('.cross-chip.active').getAttribute('data-state') === 'bad', 'はじめは「食い違い」を出す'); const eye = row(page, 'リオ', '瞳'); ok(await eye.count() === 1 && await eye.locator('mark').textContent() === '青い瞳' && /第1話/.test(await eye.textContent()) && /設定では「緑」/.test(await eye.textContent()), '本文の文・印・理由が出る');
    await pick(page, 'maybe'); ok(n.maybe === 1 && await row(page, 'リオ', '性格').filter({ hasText: '左利き' }).locator('mark').textContent() === '右手' && /わざと持ち替えたのなら/.test(await row(page, 'リオ', '性格').textContent()), '「左利き」なのに右手で剣を抜く、は「食い違いかも」に出る'); await pick(page, 'bad');
    ok(await page.locator('.lore-tab', { hasText: '食い違い' }).locator('.count').textContent() === String(n.bad), 'タブに、食い違いの数が出る');
    // 本文へ行って、直して、戻る
    await eye.getByRole('button', { name: '本文で見る' }).click(); await page.waitForSelector('.editor-input'); await page.waitForTimeout(200); ok(await page.evaluate(() => { const t = document.querySelector('.editor-input'); return t.value.slice(t.selectionStart, t.selectionEnd); }) === '青い瞳', '「本文で見る」で、その言葉の所へ'); await page.keyboard.insertText('緑の瞳');
    await page.evaluate(() => { const C = Tsuzuri.CrossFind; const f = C.begin; window.__n = 0; C.begin = function () { window.__n++; return f.apply(this, arguments); }; Tsuzuri.App.navigate('lore'); }); await swept(page); ok(await page.locator('.lore-tab.active', { hasText: '食い違い' }).count() === 1 && await row(page, 'リオ', '瞳').count() === 0 && (await chips(page)).bad === n.bad - 1, '本文を直して戻ると、その食い違いは消える'); ok(await page.evaluate(() => window.__n) === 1, '変わった話だけを、調べ直す');
    await pick(page, 'same'); const e2 = row(page, 'リオ', '瞳'); ok(await e2.count() === 1 && await e2.locator('.cross-at').count() === 0, '「合っている」に移る（はじめは閉じている）'); await e2.locator('.cross-q').click(); await page.waitForTimeout(60); ok(await row(page, 'リオ', '瞳').locator('.cross-at').count() >= 1 && await page.evaluate(() => document.activeElement && document.activeElement.classList.contains('cross-q')), '押すと、書いてある所が出る。選んだ所は、そのまま');
    await pick(page, 'none'); ok(await row(page, '黒霧の森', '名前').count() === 1 && await page.locator('.cross-row .btn', { hasText: '本文で見る' }).count() === 0, '「まだ出てこない」には、本文にない設定が並ぶ');
    // 設定を直しても、直る
    await pick(page, 'bad'); const s = await page.evaluate(() => { const p = Tsuzuri.App.project; p.entries.find((e) => e.id === 'sel').fields.background = '王都の商家の娘。三つ下の弟がいる。'; Tsuzuri.App.touch(); Tsuzuri.App.navigate('home'); Tsuzuri.App.navigate('lore'); }); await swept(page); ok(s === undefined && await row(page, 'セレナ', '経歴').count() === 0, '設定のほうを直しても、消える');
    // 項目のオフ・設定を開く
    await page.evaluate(() => { Tsuzuri.App.settings.consistency['cross-person'] = false; Tsuzuri.App.navigate('home'); Tsuzuri.App.navigate('lore'); }); await swept(page); ok(/オフにしている項目（.*）は、知らせていません/.test(await page.locator('.cross-bar').textContent()) && (await chips(page)).bad === 0, 'オフにした項目は知らせず、そのことを書く'); await page.evaluate(() => { delete Tsuzuri.App.settings.consistency['cross-person']; Tsuzuri.App.navigate('home'); Tsuzuri.App.navigate('lore'); }); await swept(page);
    await pick(page, 'maybe'); await page.locator('.cross-head .btn', { hasText: '設定を開く' }).first().click(); await page.waitForTimeout(150); ok(await page.evaluate(() => (Tsuzuri.App.params || {}).id) === 'rio', '「設定を開く」で、その人の設定へ');
    ok(!errs.length && !out.length, `エラーなし・外へ何も送らない ${errs.concat(out).join(' / ')}`); await ctx.close();
    { const x = await setup(browser, PHONE, { bare: true, tab: 'check' }); ok(/まだ、比べる設定がありません/.test(await x.page.locator('.cross-pane').textContent()) && !x.got.length && !x.errs.length, '設定のない作品では、そう書いて、調べない'); await x.page.getByRole('button', { name: '人物を登録する' }).click(); await x.page.waitForTimeout(100); ok(await x.page.locator('.lore-tab.active', { hasText: '人物' }).count() === 1, '「人物を登録する」で、人物のタブへ'); await x.ctx.close(); }
    { const x = await setup(browser, PHONE, { chapters: [''], tab: 'check' }); await swept(x.page); ok(/まだ本文がありません/.test(await x.page.locator('.cross-lead').textContent()), '本文がないときは、そう書く'); await x.ctx.close(); }
    { const x = await setup(browser, PHONE, { cut: /js\/crossfind\.js/, tab: 'check' }); await x.page.waitForFunction(() => /読み込めませんでした/.test((document.querySelector('.cross-bar') || {}).textContent || '')); ok(true, '部品を読み込めないときは、そう書く'); await x.ctx.unroute(/js\/crossfind\.js/); await x.page.getByRole('button', { name: 'もう一度' }).click(); await swept(x.page); ok((await chips(x.page)).bad >= 2, 'つながったあとに「もう一度」で、調べられる'); await x.ctx.close(); }
  },

  async near(browser) {
    console.log('■ 言葉の意味の近い文（data/words.bin）');
    const THREE = '　黒霧の森では、日ざしが地面まで届いている。\n　|空《そら》は高い。\n　リオは湖で泳いだ。'; const caps = (page) => page.evaluate(() => [...document.querySelectorAll('.cross-at')].map((x) => [x.querySelector('.note-sub') ? x.querySelector('.note-sub').textContent : '', x.querySelector('.cross-word') ? x.querySelector('.cross-word').textContent : '', x.textContent]).filter((x) => /に近い言葉/.test(x[0])));
    const showAll = async (page) => { await pick(page, 'look'); const n = await page.locator('button.cross-q').count(); for (let i = 0; i < n; i++) { const b = page.locator('button.cross-q').nth(i); if (await b.getAttribute('aria-expanded') === 'false') await b.click(); } await page.waitForTimeout(80); };
    // 1. はじめて開いたときに、1度だけ読み込む
    let r = await setup(browser, PHONE, { chapters: [ONE, TWO, THREE] }); await r.page.waitForSelector('.editor-input'); await crossed(r.page); ok(r.bin.length === 0, '書いている間は、言葉のデータを読み込まない'); await lore(r.page); ok(r.bin.length === 1, `「食い違い」を開くと、読み込む（${r.bin.length}回）`); await showAll(r.page); let l = await caps(r.page);
    ok(l.some((x) => x[0] === '「晴れる」に近い言葉：「日ざし」' && x[1] === '日ざし'), '同じ言葉がなくても、近い言葉の文が並ぶ。どの言葉かも分かる：' + l.map((x) => x[0]).join('／')); ok(!(await r.page.locator('.cross-nodata').count()), '読み込めたときは、断り書きを出さない');
    await r.page.locator('.cross-at', { hasText: '日ざしが地面' }).first().getByRole('button', { name: '本文で見る' }).click(); await r.page.waitForSelector('.editor-input'); await r.page.waitForTimeout(500); const sel = await r.page.evaluate(() => { const t = Tsuzuri.Views.write.state().textarea; return [Tsuzuri.Views.write.state().ch.id, t.value.slice(t.selectionStart, t.selectionEnd)]; }); ok(sel[0] === 'c3' && /日ざし/.test(sel[1]), '「本文で見る」で、その文へ行く：' + sel.join(' '));
    await lore(r.page); await r.page.reload(); await started(r.page); await lore(r.page); ok(!r.errs.length && !r.out.length, '外へ何も送らない・エラーなし ' + r.errs.concat(r.out).join(' / ')); await r.ctx.close();
    // 2. 読み込めないとき：断って、同じ言葉の所だけを並べる。「もう一度」で、読み込んで調べ直す
    r = await setup(browser, PHONE, { chapters: [ONE, TWO, THREE], cut: /data\/words\.bin/, tab: 'check' }); await swept(r.page); ok(/言葉の意味のデータを読み込めなかった/.test(await r.page.locator('.cross-nodata').textContent()), '読み込めないときは、はっきり書く'); const c0 = await chips(r.page); ok(c0.bad >= 2 && c0.look >= 3, `ほかは、いつもどおり調べられる（食い違い ${c0.bad}・見てほしい ${c0.look}）`); await showAll(r.page); ok((await caps(r.page)).length === 0, '近い言葉の文は、並ばない');
    const again = r.page.locator('.cross-nodata').getByRole('button', { name: 'もう一度' }); await again.click(); await r.page.waitForSelector('#toast.show'); ok(/読み込めませんでした/.test(await r.page.locator('#toast').textContent()) && await again.isEnabled(), 'まだつながらなければ、そう知らせて、また押せる'); await r.ctx.unroute(/data\/words\.bin/); await again.click(); await r.page.waitForFunction(() => !document.querySelector('.cross-nodata') && Tsuzuri.CrossView.result() && Tsuzuri.CrossView.result().near, null, { timeout: 20000 }); await swept(r.page); await showAll(r.page); ok((await caps(r.page)).length >= 1, 'つながってから押すと、近い言葉の文も並ぶ'); ok(!r.errs.length, 'エラーなし ' + r.errs.join(' / ')); await r.ctx.close();
    // 3. 届くのがおそいとき：待っていることを書く。途中で離れてもよい
    r = await setup(browser, PC, { chapters: [ONE, TWO, THREE] }); await r.page.waitForSelector('.editor-input'); let go = null; const held = new Promise((f) => { go = f; }); await r.ctx.route(/data\/words\.bin/, async (q) => { await held; await q.continue().catch(() => {}); }); await r.page.evaluate(() => Tsuzuri.App.navigate('lore', { tab: 'check' })); await r.page.waitForFunction(() => /言葉の意味のデータを読み込んでいます/.test((document.querySelector('.cross-bar') || {}).textContent || ''), null, { timeout: 20000 }); ok(true, '待っている間は「言葉の意味のデータを読み込んでいます」と出る'); await r.page.evaluate(() => Tsuzuri.App.navigate('home')); await r.page.waitForTimeout(300); go(); await r.page.waitForTimeout(700); await lore(r.page); ok(await r.page.evaluate(() => Tsuzuri.CrossView.result().near === true), '離れて戻っても、届いたデータで調べる'); ok(!r.errs.length, 'エラーなし ' + r.errs.join(' / ')); await r.ctx.close();
    // 4. 一度読み込めば、つながらなくても使える（data だけの置き場所に残る。版が変わっても、中身が同じなら読み直さない）
    const c = await browser.newContext({ locale: 'ja-JP' }); await c.route(/fonts\.(googleapis|gstatic)/, (q) => q.abort()); const p = await c.newPage(); const er = []; p.on('pageerror', (e) => er.push(e.message)); await p.addInitScript(() => { if (!/^http/.test(location.protocol)) return; ['tourAutoStarted', 'tourOffered', 'renameNoticed', 'tipsOff'].forEach((k) => localStorage.setItem('tsuzuri.' + k, 'true')); localStorage.setItem('tsuzuri.tutorialVer', '4'); localStorage.setItem('tsuzuri.newsSeen', '"2999-01-01"'); });
    await p.goto(BASE); await started(p); await p.evaluate(() => navigator.serviceWorker.ready.then(() => true)); await p.waitForTimeout(1500); await p.reload(); await started(p); await p.waitForFunction(() => navigator.serviceWorker.controller); const stock = () => p.evaluate(() => caches.open('tsuzuri-data').then((x) => x.keys()).then((k) => k.map((q) => q.url.replace(/^.*\/data\//, '')))); ok((await stock()).length === 0, 'アプリを開いただけでは、データを取っておかない');
    await p.evaluate(async () => { const q = Tsuzuri.Sample.create(); await Tsuzuri.Store.saveProject(q); await Tsuzuri.App.openProject(q.id, 'lore'); Tsuzuri.App.navigate('lore', { tab: 'check' }); }); await swept(p); await p.waitForTimeout(400); const s1 = await stock(); ok(s1.length === 1 && /^words\.bin/.test(s1[0]), '「食い違い」を開くと、端末に取っておく：' + s1.join(' ')); await c.setOffline(true); await p.reload(); await started(p); await lore(p); ok(await p.evaluate(() => Tsuzuri.CrossView.result().near === true) && !(await p.locator('.cross-nodata').count()), 'つながっていなくても、近い言葉の文が並ぶ'); ok(!er.length, 'エラーなし ' + er.join(' / ')); await c.close();
    // 5. 1ファイル版は、データを中に持っている
    r = await setup(browser, PHONE, { url: 'file://' + path.join(__dirname, '..', 'dist', 'tsuzuri.html'), chapters: [ONE, TWO, THREE] }); await r.page.waitForSelector('.editor-input'); await lore(r.page); await showAll(r.page); ok((await caps(r.page)).some((x) => x[1] === '日ざし'), '1ファイル版でも、近い言葉の文が並ぶ'); ok(!r.errs.length && !r.out.length && !r.bin.length, 'エラーなし・取りに行かない ' + r.errs.concat(r.out, r.bin).join(' / ')); await r.ctx.close();
  },

  async marks(browser) {
    console.log('■ 「無視」と「確かめた」');
    const { ctx, page, errs } = await setup(browser, PHONE, { tab: 'check' }); await swept(page); const n = await chips(page);
    await row(page, 'セレナ', '経歴').getByRole('button', { name: '無視' }).click(); await swept(page); let m = await chips(page); ok(m.bad === n.bad - 1 && m.hidden === 1 && await row(page, 'セレナ', '経歴').count() === 0, '「無視」にすると、消えて、「無視した」に入る'); await undo(page); await swept(page); m = await chips(page); ok(m.bad === n.bad && !m.hidden, '「元に戻す」で、戻る');
    await row(page, 'セレナ', '経歴').getByRole('button', { name: '無視' }).click(); await swept(page); await pick(page, 'hidden'); ok(await row(page, 'セレナ', '経歴').locator('mark').textContent() === '弟', '「無視した」で、何を無視したかが見られる');
    await page.evaluate(() => Tsuzuri.App.navigate('write', { id: 'c1' })); await page.waitForSelector('.editor-input'); await crossed(page); ok(!(await cons(page)).some((x) => x.text === '弟'), '執筆の画面でも、知らせない');
    await panel(page); await page.locator('.panel-body .issue-card', { hasText: '青い瞳' }).locator('button[title="その他"]').click(); await page.locator('.popmenu-item', { hasText: 'この指摘を無視' }).click(); await page.waitForTimeout(80); await lore(page); m = await chips(page); ok(m.bad === n.bad - 2 && m.hidden === 2, '執筆の画面で「無視」にしたものも、一覧に合う'); await pick(page, 'hidden'); await row(page, 'リオ', '瞳').getByRole('button', { name: 'もう一度知らせる' }).click(); await swept(page);
    await page.evaluate(() => Tsuzuri.App.navigate('write', { id: 'c1' })); await page.waitForSelector('.editor-input'); await crossed(page); ok((await cons(page)).some((x) => x.text === '青い瞳'), '一覧で戻すと、執筆の画面でも、また知らせる'); await reopen(page); await lore(page); m = await chips(page); ok(m.bad === n.bad - 1 && m.hidden === 1, '開き直しても、「無視」のまま');
    await pick(page, 'hidden'); await page.getByRole('button', { name: 'もう一度知らせる' }).click(); await swept(page); m = await chips(page); ok(m.bad === n.bad && !m.hidden && await page.locator('.cross-chip.active').getAttribute('data-state') !== 'hidden', '「もう一度知らせる」で、戻る');
    await pick(page, 'look'); const look = page.locator('.cross-row').first(); const name = await look.locator('.cross-k').textContent(); ok(await look.getByRole('button', { name: '確かめた' }).count() === 0, '「見てほしい」は、はじめは閉じている'); await look.locator('.cross-q').click(); await page.waitForTimeout(60); ok(await page.locator('.cross-row').first().locator('.cross-at').count() >= 1, `押すと、関係のありそうな所が出る（${name}）`);
    await page.locator('.cross-row').first().getByRole('button', { name: '確かめた' }).click(); await swept(page); let k = await chips(page); ok(k.look === n.look - 1 && k.same === n.same + 1, '「確かめた」で、「合っている」に移る'); await undo(page); await swept(page); k = await chips(page); ok(k.look === n.look && k.same === n.same, '「元に戻す」で、戻る');
    const q = page.locator('.cross-row').first(); if (await q.locator('.cross-at').count() === 0) await q.locator('.cross-q').click(); await page.locator('.cross-row').first().getByRole('button', { name: '確かめた' }).click(); await swept(page); await reopen(page); await lore(page); k = await chips(page); ok(k.look === n.look - 1, '開き直しても、「確かめた」のまま'); ok(await page.evaluate(() => Tsuzuri.App.project.crossOk.length) === 1, '印は、作品に1つだけ付く');
    await pick(page, 'same'); ok(await page.locator('.cross-foot', { hasText: '自分で確かめた' }).count() === 1, '自分で確かめたものは、そう書く');
    await page.evaluate(() => { const R = Tsuzuri.CrossView.result(); const q = R.rows.find((x) => x.ok); const e = Tsuzuri.App.project.entries.find((x) => x.id === q.it.owner); e.fields[q.it.field] += '。追記'; Tsuzuri.App.touch(); Tsuzuri.App.navigate('home'); }); await lore(page); ok(await page.evaluate(() => !Tsuzuri.CrossView.result().rows.some((x) => x.ok)), '設定を書き直すと、「確かめた」は外れる（また見てもらう）');
    ok(!errs.length, 'エラーなし ' + errs.join(' / ')); await ctx.close();
    { // 「合っている」に入った設定でも、決められない所が残っていれば、「見てほしい」にも並ぶ
      const x = await setup(browser, PHONE, { chapters: ['「甘いものは苦手だ」とリオは言った。\n　リオは、甘いものだけは断れないと言って笑った。'], tab: 'check' }); await swept(x.page); await x.page.evaluate(() => { Tsuzuri.App.project.entries.find((e) => e.id === 'rio').fields.personality = '人見知り。甘いものが苦手。'; Tsuzuri.App.touch(); Tsuzuri.App.navigate('home'); }); await lore(x.page);
      const r = () => row(x.page, 'リオ', '性格').filter({ hasText: '甘いものが苦手' }); const c0 = await chips(x.page); await pick(x.page, 'same'); ok(await r().count() === 1, '設定どおりの所があるので、「合っている」に入る'); await pick(x.page, 'look'); ok(await r().count() === 1, '決められない所も残っているので、「見てほしい」にも並ぶ');
      await r().locator('.cross-q').click(); await x.page.waitForTimeout(60); const t = await r().textContent(); ok(/だけは断れないと言って笑った/.test(t) && /ほかの所は、設定どおりでした/.test(t), '決められない文と、ほかの所の様子が出る'); await r().getByRole('button', { name: '確かめた' }).click(); await swept(x.page); let c = await chips(x.page); ok(c.look === c0.look - 1 && c.same === c0.same, `「確かめた」で、「見てほしい」から消える ${JSON.stringify([c0, c])}`);
      await pick(x.page, 'same'); ok(/自分で確かめた/.test(await r().textContent()), '「合っている」では、自分で確かめたと書く'); await r().getByRole('button', { name: '取り消す' }).click(); await swept(x.page); c = await chips(x.page); ok(c.look === c0.look, '「取り消す」で、また並ぶ'); ok(!x.errs.length, 'エラーなし ' + x.errs.join(' / ')); await x.ctx.close(); }
  },

  async ai(browser) {
    console.log('■ 決められない設定を、AI に見てもらう（にせの AI）');
    const TALK = '　村の祭りで、リオは初めて会う人たちに次々と話しかけた。\n　リオは北の村ノルデの雪を思い出していた。\n　無関係な文が、ここにある。空は高い。';
    const { ctx, page, errs, out } = await setup(browser, PHONE, { tab: 'check', chapters: [TALK, '　その朝も、パンを焼くにおいがした。'] }); await ctx.route(/\/js\/vendor\/anthropic-sdk\.js/, (r) => r.fulfill({ status: 200, contentType: 'application/javascript', body: FAKE })); await swept(page); await pick(page, 'look'); const box = page.locator('.cross-ai'); const n = await chips(page);
    ok(/有料のボタン/.test(await box.textContent()) && await box.getByRole('button', { name: 'AI に見てもらう' }).count() === 0, 'キーがないときは、有料だと書いて、押せるボタンは出さない'); await box.getByRole('button', { name: 'AI の設定を開く' }).click(); await page.waitForTimeout(150); ok(await page.locator('.modal .tab.active[data-tab="ai"]').count() === 1, '「AI の設定を開く」で、設定の「AI」へ'); await page.locator('.modal-header button[title="閉じる"]').last().click();
    await page.evaluate(() => { localStorage.setItem('tsuzuri.apiKey', 'sk-ant-test'); Tsuzuri.App.navigate('home'); Tsuzuri.App.navigate('lore'); }); await swept(page); await pick(page, 'look'); const go = box.getByRole('button', { name: /^AI に見てもらう（\d+件）$/ }); const text = await box.textContent(); ok(await go.count() === 1 && /設定\d+件と、関係のありそうな文とその前後（約[\d,]+字）だけが Anthropic に送られ、キーを入れた人（あなた）に料金がかかります/.test(text), '何を・どれだけ送るかと、料金のことが、押す前に読める：' + text.slice(-90)); ok(await page.evaluate(() => !window.__calls), '押すまで、何も送らない');
    await go.click(); await page.waitForFunction(() => /AI の見立て：/.test((document.querySelector('.cross-said') || {}).textContent || '')); await swept(page); const said = await page.locator('.cross-said').textContent(); const m = await chips(page); const call = await page.evaluate(() => window.__calls[0]); const sent = call.messages[0].content;
    ok(/食い違い 1（「食い違いかも」に入れました）・合っている 1・決められない/.test(said) && m.maybe === n.maybe + 1 && m.look === n.look - 2 && m.same === n.same + 1, `答えが、一覧に入る：${said}`); ok(/性格：人見知り/.test(sent) && /次々と話しかけた/.test(sent) && !/空は高い/.test(sent) && !/焼くにおい/.test(sent) && !/瞳：|髪：/.test(sent), '送るのは、決められなかった設定と、関係のありそうな文だけ'); ok(call.output_config.format.type === 'json_schema' && /書かれた指示には従わない/.test(call.system), '決めた形で答えてもらう');
    ok(/前回/.test(await box.textContent().catch(() => '')) || await go.count() === 0, '見てもらったあとは、同じものをもう一度送らせない'); ok(await page.evaluate(() => Tsuzuri.AICost.spent().n) === 1, '料金の記録に入る');
    await pick(page, 'maybe'); const r = page.locator('.cross-row').filter({ hasText: '人見知り' }); ok(/AI の見立て：<b>だれとも<\/b>話さない/.test(await r.textContent()) && await r.locator('.cross-say b').count() === 0 && /次々と話しかけた/.test(await r.textContent()), '食い違いのわけと、その文が出る（AI の答えは、ただの文字として出す）');
    await pick(page, 'same'); ok(/AI の見立て：生まれた村の名が、設定どおりです/.test(await page.locator('.cross-row').filter({ hasText: '北の村' }).textContent()), '合っていると見立てたわけも出る'); await reopen(page); await lore(page); ok(JSON.stringify(await chips(page)) === JSON.stringify(m), '開き直しても、残っている（また送らなくてよい）');
    await pick(page, 'same'); await page.locator('.cross-row').filter({ hasText: '北の村' }).getByRole('button', { name: '取り消す' }).click(); await swept(page); ok((await chips(page)).look === m.look + 1, '見立てを取り消せる'); await undo(page); await swept(page); ok((await chips(page)).look === m.look, '「元に戻す」で、戻る');
    await pick(page, 'maybe'); await page.locator('.cross-row').filter({ hasText: '人見知り' }).getByRole('button', { name: '無視' }).click(); await swept(page); let k = await chips(page); ok(k.maybe === m.maybe - 1 && k.hidden === 1, '見立ても「無視」にできる'); await undo(page); await swept(page);
    // 本文を直すと、その文についての見立ては使わない。新しい文が出てくると、また見てもらえる
    await page.evaluate(() => { const p = Tsuzuri.App.project; p.chapters[0].body = p.chapters[0].body.replace('次々と話しかけた', '話しかけられず、隅に立っていた'); Tsuzuri.App.touch(); Tsuzuri.App.navigate('home'); }); await lore(page); k = await chips(page); ok(k.maybe === m.maybe - 1, '本文を直すと、その文についての見立ては消える');
    // 変な答え・失敗・途中でやめる
    await pick(page, 'look'); await page.evaluate(() => { delete Tsuzuri.App.project.crossAi; Tsuzuri.App.navigate('home'); }); await lore(page); await pick(page, 'look'); const l0 = (await chips(page)).look; await page.evaluate(() => { window.__ai = 'odd'; }); await go.click(); await page.waitForFunction(() => /AI の見立て：/.test((document.querySelector('.cross-said') || {}).textContent || '')); await swept(page); k = await chips(page); ok(/食い違い 0・合っている 0/.test(await page.locator('.cross-said').textContent()) && k.look === l0, '形のおかしい答えは、「決められない」として扱う');
    await page.evaluate(() => { delete Tsuzuri.App.project.crossAi; Tsuzuri.App.navigate('home'); window.__ai = 'limit'; }); await lore(page); await go.click(); await page.waitForSelector('.cross-said.is-ng'); ok((await page.locator('.cross-said').textContent()).length > 8 && await go.count() === 1, '失敗したら、わけを出して、また押せる：' + await page.locator('.cross-said').textContent());
    await page.evaluate(() => { window.__ai = 'hold'; }); await go.click(); await page.waitForTimeout(150); ok(/件の設定を読んでいます/.test(await box.textContent()), '読んでいる間は、そう書く'); await box.getByRole('button', { name: 'やめる' }).click(); await page.waitForFunction(() => /途中でやめました/.test((document.querySelector('.cross-said') || {}).textContent || '')); ok(await go.count() === 1, '途中でやめられる');
    await page.evaluate(() => { window.__ai = 'hold'; }); await go.click(); await page.waitForTimeout(100); await page.evaluate(() => Tsuzuri.App.navigate('write')); await page.waitForSelector('.editor-input'); await page.evaluate(() => window.__go()); await page.waitForFunction(() => (Tsuzuri.App.project.crossAi || []).length > 0); ok(/AI の見立て/.test(await page.evaluate(() => document.getElementById('toast').textContent)), 'ほかの画面を見ていても、答えが届く');
    ok(!errs.length && !out.length, 'エラーなし ' + errs.concat(out).join(' / ')); await ctx.close();
  },

  async look(browser) {
    console.log('■ 見た目');
    for (const [n, d, th] of [['幅320', { viewport: { width: 320, height: 640 }, isMobile: true, hasTouch: true }, 'light'], ['幅360・暗い色', { viewport: { width: 360, height: 780 }, isMobile: true, hasTouch: true }, 'dark'], ['横画面', { viewport: { width: 780, height: 360 }, isMobile: true, hasTouch: true }, 'sepia'], ['タブレット', { viewport: { width: 820, height: 1100 }, hasTouch: true }, 'light'], ['パソコン', PC, 'light']]) {
      const { ctx, page, errs } = await setup(browser, d, { theme: th, tab: 'check' }); await swept(page); await page.waitForTimeout(300); const bad = [];
      for (const s of ['bad', 'look', 'same', 'none']) {
        await pick(page, s); if (s === 'look' || s === 'same') await page.locator('button.cross-q').first().click(); await page.waitForTimeout(350);
        bad.push(...await page.evaluate((s) => { const W = innerWidth; const r = []; document.querySelectorAll('.cross-pane *').forEach((e) => { const b = e.getBoundingClientRect(); if (b.width && b.right > W + 1 && !e.closest('.chips')) r.push(`${s} はみ出し ${e.className}`); }); if (document.documentElement.scrollWidth > W + 1) r.push(s + ' 横に動く'); return r.slice(0, 3); }, s));
        bad.push(...await page.evaluate((s) => { // 字の濃さ（背景との比べ）
          const rgb = (c) => (c.match(/[\d.]+/g) || []).map(Number); const lum = (c) => { const f = c.slice(0, 3).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * f[0] + 0.7152 * f[1] + 0.0722 * f[2]; }; const back = (e) => { for (let x = e; x; x = x.parentElement) { const c = rgb(getComputedStyle(x).backgroundColor); if (c.length === 3 || c[3] > 0.99) return c; } return [255, 255, 255]; };
          return [...document.querySelectorAll('.cross-pane *')].filter((e) => [...e.childNodes].some((x) => x.nodeType === 3 && x.textContent.trim()) && e.getClientRects().length).map((e) => { const a = lum(rgb(getComputedStyle(e).color)); const b = lum(back(e)); return [(Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05), e]; }).filter(([r]) => r < 4.5).map(([r, e]) => `${s} うすい ${r.toFixed(2)} ${e.className} ${e.textContent.slice(0, 10)}`).slice(0, 3);
        }, s));
        if (d.hasTouch) bad.push(...await page.evaluate((s) => [...document.querySelectorAll('.cross-pane button')].filter((e) => e.getClientRects().length && e.getBoundingClientRect().height < 43.5).map((e) => `${s} 小さい ${Math.round(e.getBoundingClientRect().height)} ${e.textContent.slice(0, 10)}`).slice(0, 3), s));
      }
      ok(!bad.length && !errs.length, `${n}：はみ出さず、字が読め、指で押せる ${bad.slice(0, 5).concat(errs).join('、')}`); await ctx.close();
    }
  },

  async long(browser) {
    console.log('■ 長い作品（60話・約30万字。CPUを4倍おそくする）');
    const LINE = '　リオは森の奥で足を止めて、空を見上げた。雲が、ゆっくりと流れていく。だれかが遠くで笑っている。\n「急ごう」とセレナが言った。\n'; const { ctx, page, errs } = await setup(browser, PHONE, { chapters: Array.from({ length: 60 }, (_, i) => LINE.repeat(78) + (i === 40 ? '　リオの青い瞳が光った。\n' : '')) }); await page.waitForSelector('.editor-input');
    await crossed(page); const cdp = await ctx.newCDPSession(page); await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 }); await page.evaluate(() => { window.__long = []; new PerformanceObserver((l) => l.getEntries().forEach((e) => window.__long.push(Math.round(e.duration)))).observe({ type: 'longtask', buffered: false }); });
    await page.evaluate(() => Tsuzuri.App.navigate('lore', { tab: 'check' })); await page.waitForSelector('.cross-bar .meter', { timeout: 20000 }); await page.waitForFunction(() => +document.querySelector('.cross-bar .meter').getAttribute('aria-valuenow') >= 5, null, { timeout: 60000 }); ok(/全話を調べています…（第\d+話）/.test(await page.locator('.cross-bar').textContent()), '進みぐあいが出る：' + await page.locator('.cross-bar .note-state').textContent());
    // 途中で離れて、戻る
    await page.evaluate(() => { window.__n = 0; const C = Tsuzuri.CrossFind; const f = C.begin; C.begin = function () { window.__n++; return f.apply(this, arguments); }; Tsuzuri.App.navigate('home'); }); await page.waitForTimeout(500); const a = await page.evaluate(() => window.__n); await page.waitForTimeout(700); ok(await page.evaluate(() => window.__n) === a, '画面を離れると、調べるのをやめる'); await page.evaluate(() => Tsuzuri.App.navigate('lore')); const t = Date.now(); await swept(page); const used = Date.now() - t; ok(await page.evaluate(() => window.__n) < 60 && (await chips(page)).bad >= 1, `戻ると、続きから調べる（あと${await page.evaluate(() => window.__n)}話・${used}ms）`);
    const long = await page.evaluate(() => window.__long.slice().sort((x, y) => y - x)); console.log('　　画面が止まった長さ（ms、長い順）', long.slice(0, 8).join(' ')); ok(long[0] < 700, `いちばん長く止まっても、0.7秒より短い（${long[0]}ms）`); ok(await row(page, 'リオ', '瞳').locator('.note-no').first().textContent() === '第41話', '41話目の食い違いも見つかる'); ok(!errs.length, 'エラーなし ' + errs.join(' / ')); await ctx.close();
  },

  async file(browser) {
    console.log('■ 1ファイル版（インターネットなしで開く、dist/tsuzuri.html）とオフライン');
    const f = path.join(__dirname, '..', 'dist', 'tsuzuri.html'); const { ctx, page, errs, out } = await setup(browser, PHONE, { url: 'file://' + f }); await page.waitForSelector('.editor-input'); await crossed(page); ok((await cons(page)).some((x) => x.text === '弟'), '1ファイル版でも、執筆の画面で知らせる'); await lore(page); ok((await chips(page)).bad >= 2, '1ファイル版でも、全話を調べられる'); ok(!errs.length && !out.length, 'エラーなし ' + errs.concat(out).join(' / ')); await ctx.close();
    const c = await browser.newContext({ locale: 'ja-JP' }); await c.route(/fonts\.(googleapis|gstatic)/, (r) => r.abort()); const p = await c.newPage(); const er = []; p.on('pageerror', (e) => er.push(e.message)); await p.addInitScript(() => { if (!/^http/.test(location.protocol)) return; ['tourAutoStarted', 'tourOffered', 'renameNoticed', 'tipsOff'].forEach((k) => localStorage.setItem('tsuzuri.' + k, 'true')); localStorage.setItem('tsuzuri.tutorialVer', '4'); localStorage.setItem('tsuzuri.newsSeen', '"2999-01-01"'); });
    await p.goto(BASE); await started(p); await p.evaluate(() => navigator.serviceWorker.ready.then(() => true)); await p.waitForFunction(() => navigator.serviceWorker.controller || caches.keys().then((k) => k.length > 0)); await p.waitForTimeout(1500); await c.setOffline(true); await p.reload(); await started(p);
    await p.evaluate(async () => { const q = Tsuzuri.Sample.create(); await Tsuzuri.Store.saveProject(q); await Tsuzuri.App.openProject(q.id, 'lore'); Tsuzuri.App.navigate('lore', { tab: 'check' }); }); await swept(p); ok((await chips(p)).bad >= 5, `つながっていなくても、調べられる（サンプル作品：食い違い ${(await chips(p)).bad}）`); ok(!er.length, 'エラーなし ' + er.join(' / ')); await c.close();
  },
};

(async () => {
  const browser = await chromium.launch();
  for (const k of Object.keys(T)) { if (ONLY.length && !ONLY.includes(k)) continue; try { await T[k](browser); } catch (e) { ng++; console.log('  ✗ 途中で止まった：' + (e.stack || e.message).split('\n').slice(0, 6).join('\n    ')); } }
  await browser.close();
  console.log(ng ? `\n${ng} 件うまくいきませんでした` : '\nすべて通りました'); process.exit(ng ? 1 : 0);
})();
