// AI機能の結合テスト（任意）。SDK を模擬モジュールに差し替え、APIキーなしで送信内容と画面の動きを確認する。
//   python3 -m http.server 8765 &   （リポジトリ直下で）
//   node tests/e2e-ai-mock.js
const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');
const OUT = path.join(__dirname, '..', 'screenshots') + '/';
fs.mkdirSync(OUT, { recursive: true });
const BASE = process.env.BASE_URL || 'http://127.0.0.1:8765/index.html';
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
  constructor(opts) { this.opts = opts; window.__aiCalls = window.__aiCalls || []; const self = this;
    this.beta = { messages: { stream(params, ro) { window.__aiCalls.push({ params, opts: self.opts });
      const isCons = params.system.includes('整合性');
      const isAsk = !params.output_config.format;
      const isCreature = params.system.includes('幻想生物');
      const isEco = params.system.includes('生態を考える');
      const isScore = params.system.includes('「売れるか」');
      const isSyn = !isScore && params.system.includes('あらすじ');
      const payload = isScore ? JSON.stringify({ fun: { score: 6.83, reason: '冒頭の異変で引きつけ、師匠を失う場面で感情が動く。' }, novelty: { score: 4.2, reason: '王道の騎士ものに、星晶石の決まりが少し新しい。' }, market: { score: 5.4, reason: 'ファンタジーの読者は多いが、未完なので割り引いた。' },
        logline: '見習い騎士が師匠を失い、星降りの夜の真実を追う。', strengths: ['会話のテンポがよい'], weaknesses: ['設定の説明が少ない'], advice: ['第二話の戦いに、リオの迷いを一文足す'],
        similar: [{ title: '86―エイティシックス―', why: '若い兵士の喪失' }, { title: '存在しない作品', why: 'x' }], target: 'ライトノベルの新人賞', confidence: 'low', note: '短いので確かさは低い。' }) : isEco ? JSON.stringify({ active: '霧の濃い夜明け前', social: '母と子の小さな群れ', breed: '春に二頭を産む', growth: '', season: '冬は谷へ下りる', voice: '低い遠吠え', chain: '若い個体は大鷲に狙われる', body: '湿った毛で霧を集める' }) : isSyn ? '王都ルーネの見習い騎士リオは、黒霧の森の異変を追い、師匠ガルドを失う。リオは幼なじみのセレナとともに真相を探り、星降りの夜の秘密にたどり着く。' : isCreature ? JSON.stringify({ preset: 'wyvern', neck: 0.7, tail: 0.8, legs: 0.4, bulk: 0.3, head: 0.6, wing: 0.9, horns: 'ram', wings: 'bat', ridge: 'spikes', tailTip: 'spade', color: '#8a2f2a', belly: '#d9c27a', length: '20m' }) : isAsk ? '展開には無理がありません。ラスト案：1. ……' : JSON.stringify(isCons
        ? { summary: 'セレナの髪色に食い違いがあります。', items: [{ quote: 'セレナの金色の髪', problem: '髪色が設定と違います', setting: '銀色のロングヘア', suggestion: 'セレナの銀色の髪', severity: 'warning' }] }
        : { summary: 'テンポのよい導入です。', items: [{ quote: '違和感を感じたのは', suggestion: '違和感を覚えたのは', reason: '「違和感」と「感じる」が重複', category: '表現', severity: 'warning' }, { quote: '存在しない引用', suggestion: '', reason: 'テスト', category: 'その他', severity: 'info' }] });
      const handlers = {};
      return { on(ev, fn) { handlers[ev] = fn; return this; },
        async finalMessage() { if (window.__aiFail) { const f = window.__aiFail; window.__aiFail = null; const E = { 400: BadRequestError, 402: APIError, 429: RateLimitError, 0: APIConnectionError }[f.status]; throw Object.assign(new E(f.message), { status: f.status }, f.code ? { errorCode: f.code } : {}); }
          if (handlers.connect) handlers.connect();
          if (window.__aiCut) { window.__aiCut = null; throw new Error('terminated'); } // 答えの途中で、つながりが切れた（本物の SDK は、APIError ではない誤りで知らせる）
          if (window.__aiHold) { window.__aiHold = null; await new Promise((ok, ng) => ro.signal.addEventListener('abort', () => ng(new APIUserAbortError('Request was aborted.')))); }
          if (handlers.text) handlers.text(payload.slice(0, 10), payload);
          const more = window.__aiReply || {}; window.__aiReply = null;
          return Object.assign({ model: params.model, stop_reason: 'end_turn', usage: { input_tokens: 6200, output_tokens: 1450, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 }, content: [{ type: 'text', text: payload }] }, more); } };
    } } };
  }
}
Object.assign(Anthropic, { APIError, AuthenticationError, APIUserAbortError, PermissionDeniedError, NotFoundError, RateLimitError, BadRequestError, InternalServerError, APIConnectionError });
export { Anthropic };
`;
function assert(c, m) { if (!c) throw new Error('FAIL: ' + m); console.log('  ✓ ' + m); }
(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
  await page.addInitScript(() => { try { localStorage.setItem('tsuzuri.tourAutoStarted', 'true'); localStorage.setItem('tsuzuri.tutorialVer', '4'); localStorage.setItem('tsuzuri.tipsOff', 'true'); } catch (e) { /* なし */ } }); // 初回のツアーは出さない
  const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  await page.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
  await page.route(/cdn\.jsdelivr\.net\/npm\/@anthropic-ai\/sdk@1\.7\.0\/\+esm|\/js\/vendor\/anthropic-sdk\.js/, (r) => r.fulfill({ status: 200, contentType: 'application/javascript', headers: { 'access-control-allow-origin': '*' }, body: FAKE }));
  await page.goto(BASE);
  await page.evaluate(() => localStorage.setItem('tsuzuri.apiKey', 'sk-ant-test'));
  await page.getByRole('button', { name: 'サンプル作品を開く' }).click();
  await page.waitForTimeout(800);
  await page.locator('.panel-tabs .tab[data-tab="ai"]').click();
  await page.getByRole('button', { name: 'AIで添削' }).click();
  await page.waitForSelector('.ai-summary');
  const calls = await page.evaluate(() => window.__aiCalls);
  const p = calls[0].params;
  assert(p.model === 'claude-opus-5-5', 'モデルは claude-opus-5-5');
  assert(p.output_config.format.type === 'json_schema' && p.output_config.effort === 'medium', '構造化出力と effort を指定');
  assert(p.fallbacks === 'default' && p.betas[0] === 'server-side-fallback-2026-07-01', 'サーバー側フォールバックを指定');
  assert(calls[0].opts.dangerouslyAllowBrowser === true && calls[0].opts.apiKey === 'sk-ant-test', 'ブラウザ用の設定でキーを渡す');
  assert(p.messages[0].content.includes('<manuscript>') && p.messages[0].content.includes('王都ルーネの朝'), '本文を送る');
  assert(await page.locator('.ai-card').count() === 2, 'AIの指摘がカードで表示される');
  // 料金の案内：ボタンのそばに、押す前から出ていて、使うと「前回・今月」が変わる（6200＋1450トークン＝0.0538ドル＝約9円）
  const costOf = (sel) => page.locator(sel + ' .ai-cost').first().textContent();
  const says = async (sel, what, name) => { const t = await costOf(sel); assert(t.includes(`押すと、${what}が Anthropic に送られ`) && t.includes('キーを入れた人（あなた）に料金がかかります') && /今月 約[\d,]+円（\d+回）/.test(t), `料金の案内：${name}のボタンのそばに、送るものと、だれが払うかが書いてある（${t.slice(-24)}）`); };
  await says('.ai-panel', '本文と設定資料', 'AIで添削・AIに相談');
  assert((await costOf('.ai-panel')).endsWith('前回 約9円・今月 約9円（1回）'), '料金の案内：使うと、前回と今月の目安が出る');
  assert(await page.locator('.editor-backdrop .mk-ai').count() >= 1, 'AIの指摘が本文にハイライトされる');
  assert((await page.locator('.ai-card').nth(1).textContent()).includes('本文中に見つかりません'), '見つからない引用はその旨を表示');
  await page.screenshot({ path: OUT + 'ai-proof.png' });
  await page.getByRole('button', { name: '修正案を適用' }).click();
  await page.waitForTimeout(500);
  assert((await page.locator('.editor-input').inputValue()).includes('違和感を覚えたのは'), '修正案を本文に適用できる');
  await page.getByRole('button', { name: 'AIで設定チェック' }).click();
  await page.waitForTimeout(500);
  const c2 = (await page.evaluate(() => window.__aiCalls))[1].params;
  assert(c2.messages[0].content.includes('<settings>') && c2.messages[0].content.includes('銀色のロングヘア'), '設定チェックでは設定資料も送る');
  assert((await page.locator('.ai-results').textContent()).includes('髪色が設定と違います'), '設定チェックの結果を表示');
  await page.locator('.ai-panel textarea').fill('ラストのアイデアを出して');
  await page.getByRole('button', { name: '相談する' }).click();
  await page.waitForTimeout(500);
  assert((await page.locator('.ai-answer').textContent()).includes('ラスト案'), 'AIに相談の回答を表示');
  await page.screenshot({ path: OUT + 'ai-cons.png' });
  await page.route(/wik(ipedia|tionary)\.org/, (r) => r.abort());
  await page.locator('.panel-tabs .tab[data-tab="dict"]').click();
  await page.locator('.dict-search input').fill('黄昏');
  await page.locator('.dict-search button').click();
  assert(/^AIに/.test(await page.getByRole('button', { name: /の意味・例文・言い換えを聞く/ }).textContent()), '有料のボタンの名前には、どれも「AI」が入っている（辞書）');
  await page.getByRole('button', { name: /の意味・例文・言い換えを聞く/ }).click();
  await page.waitForTimeout(500);
  await says('.dict-panel, .panel-body', '調べる言葉だけ', '辞書の「AIに聞く」');
  const c3 = (await page.evaluate(() => window.__aiCalls)).slice(-1)[0].params;
  assert(c3.system.includes('国語辞典') && c3.messages[0].content.includes('黄昏') && c3.output_config.effort === 'low', '辞書から語の意味をAIに聞ける');
  assert((await page.locator('.dict-ai .ai-answer').textContent()).length > 5, '辞書にAIの回答を表示');
  // 生物：説明から図の形を決める
  await page.evaluate(() => Tsuzuri.App.navigate('lore'));
  await page.locator('.lore-tab', { hasText: '生物' }).click();
  await page.getByRole('button', { name: '追加' }).click();
  await page.locator('.entry-name-input').fill('紅の翼竜');
  await page.locator('.field', { hasText: '姿の特徴' }).locator('textarea').fill('赤い鱗、巻いた角。翼が前脚になっている');
  await page.getByRole('button', { name: '説明から形を決める（AI）' }).click();
  await page.waitForTimeout(600);
  const c4 = (await page.evaluate(() => window.__aiCalls)).slice(-1)[0].params;
  assert(c4.system.includes('幻想生物') && c4.messages[0].content.includes('赤い鱗') && c4.output_config.format.schema.properties.preset.enum.includes('wyvern'), '生物の説明を送り、形のひな形から選ばせる');
  await says('.cf-tools, .lore-detail', 'この生き物の設定', '説明から形を決める');
  const fig = await page.evaluate(() => { const e = Tsuzuri.App.project.entries.find((x) => x.name === '紅の翼竜'); return { figure: e.figure, length: e.fields.length }; });
  assert(fig.figure.preset === 'wyvern' && fig.figure.horns === 'ram' && fig.figure.color === '#8a2f2a' && fig.length === '20m', 'AIの答えで図の形・色・全長が決まる');
  assert((await page.locator('.cf-stage').textContent()).includes('全長 20m'), '決まった形と大きさで図を描き直す');
  // 生物：作者の絵と設定から生態の案（空いている欄だけ）
  await page.evaluate(() => {
    const e = Tsuzuri.App.project.entries.find((x) => x.name === '紅の翼竜');
    e.fields.social = '一頭で暮らす';
    e.art = { src: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', w: 10, h: 5, clear: true, flip: false, by: 'len' };
    e.figure.source = 'art';
    Tsuzuri.App.navigate('lore', { id: e.id });
  });
  await page.waitForTimeout(300);
  await page.getByRole('button', { name: '絵と設定から生態の案を出す（AI）' }).click();
  await page.waitForTimeout(600);
  const cEco = (await page.evaluate(() => window.__aiCalls)).slice(-1)[0].params;
  const blocks = cEco.messages[0].content;
  assert(Array.isArray(blocks) && blocks[0].type === 'image' && blocks[0].source.media_type === 'image/png' && blocks[1].text.includes('紅の翼竜') && blocks[1].text.includes('群れ・暮らし方'), '生態の案：作者の絵（画像）と設定をAIに送る');
  const eco = await page.evaluate(() => Tsuzuri.App.project.entries.find((x) => x.name === '紅の翼竜').fields);
  assert(eco.social === '一頭で暮らす' && eco.active === '霧の濃い夜明け前' && eco.body === '湿った毛で霧を集める' && !eco.growth, '生態の案：書いてある欄はそのまま、空いている欄だけを埋める');
  await page.locator('#toast .toast-action', { hasText: '取り消す' }).click();
  await page.waitForTimeout(200);
  assert(await page.evaluate(() => !Tsuzuri.App.project.entries.find((x) => x.name === '紅の翼竜').fields.active), '生態の案：取り消せる');
  // 応募用のあらすじ（世界観ルールのタブ）
  await page.locator('.lore-tab', { hasText: '世界観' }).click();
  await page.waitForTimeout(200);
  await page.locator('.syn-chars').selectOption('400');
  page.once('dialog', (d) => d.accept());
  await page.getByRole('button', { name: '本文からあらすじを作る（AI）' }).click();
  await page.locator('.modal').getByRole('button', { name: '作る' }).click().catch(() => {});
  await page.waitForTimeout(600);
  await says('.view-lore', '全話の本文と設定資料', 'あらすじ');
  const c5 = (await page.evaluate(() => window.__aiCalls)).slice(-1)[0].params;
  assert(c5.system.includes('結末まで隠さずに書く') && c5.system.includes('400字前後') && c5.messages[0].content.includes('第1話') && c5.messages[0].content.includes('<settings>'), 'あらすじ：全話の本文と設定資料を送り、字数と「結末まで書く」を指定');
  const syn = await page.evaluate(() => Tsuzuri.App.project.synopsis);
  assert(syn.startsWith('王都ルーネの見習い騎士リオは') && syn.includes('（前のあらすじ）'), 'あらすじ：AIのあらすじを入れ、前の文章は下に残す');
  // 作品の採点（端末の採点はすぐ出る。AI の採点は人気作の一覧を物差しに送る）
  await page.locator('.score-btn').click();
  await page.waitForSelector('.sc-quick .sc-cards');
  const quickNums = await page.locator('.sc-quick .sc-big').allTextContents();
  assert(quickNums.length === 3 && quickNums.every((t) => /^\d{1,2}\.\d$/.test(t)), '採点：端末の採点が3つ（10点満点・小数1けた）出る ' + quickNums.join('/'));
  assert(await page.locator('.sc-quick .sc-verdict').count() === 1, '採点：売れるかの判定が出る');
  await page.getByRole('button', { name: 'AI でくわしく採点する' }).click();
  await page.waitForSelector('.sc-ai-result');
  await says('.sc-ai', '本文と設定資料', 'くわしい採点');
  const c6 = (await page.evaluate(() => window.__aiCalls)).slice(-1)[0].params;
  assert(c6.system.includes('「売れるか」') && c6.system.includes('博士の愛した数式') && c6.system.includes('ソードアート・オンライン') && c6.messages[0].content.includes('<manuscript>') && c6.messages[0].content.includes('<settings>'), '採点：原稿・設定資料と、基準の人気作の一覧を送る');
  assert(c6.output_config.format.schema.properties.similar.items.properties.title.enum.length >= 20, '採点：近い作品は一覧の中から選ばせる');
  assert(c6.system.includes('読者の声（要旨）：ほめる声「') && c6.system.includes('・批判的な声「') && c6.system.includes('売れた理由の分析（推測）') && c6.system.includes('映像化など：'), '採点：人気作の一覧に、事実（映像化など）・分析・読者の声の要旨（ほめる声と批判的な声）を添える');
  assert(c6.messages[0].content.includes('端末での簡易採点'), '採点：端末の採点も参考に添える');
  const aiNums = await page.locator('.sc-ai-result .sc-big').allTextContents();
  assert(aiNums.join('/') === '6.8/4.2/5.4', 'AI の点を小数1けたで出す ' + aiNums.join('/'));
  assert(await page.locator('.sc-ai-result .sc-verdict.ok').count() === 1, 'AI の「売れるか」5.4点 → 売れる可能性あり');
  const saved = await page.evaluate(() => ({ ai: Tsuzuri.App.project.scoreAi, log: Tsuzuri.App.project.scoreLog }));
  assert(saved.ai && saved.ai.market.score === 5.4 && saved.ai.similar.length === 1 && saved.ai.similar[0].title === '86―エイティシックス―', 'AI の採点を作品に残す（一覧にない作品名は捨てる）');
  assert(await page.locator('.sc-ai-result .sc-work .sc-reasons').count() === 1 && await page.locator('.sc-ai-result .sc-work .sc-voices').count() === 1, 'AI が挙げた近い作品にも、売れた理由と読者の感想の欄がある');
  assert(saved.log.some((x) => x.kind === 'ai') && saved.log.some((x) => x.kind === 'quick'), '採点の記録に、端末と AI の両方が残る');
  assert(await page.evaluate(() => !Tsuzuri.AI.busy()), '採点が終われば、忙しい状態は解ける');
  await page.keyboard.press('Escape');
  // キーの注意書き（設定の「AI」）：キーが入っているときは題だけ、入れるときは中身まで開いておく
  const care = page.locator('.modal .key-care');
  await page.evaluate(() => Tsuzuri.App.openSettings('ai'));
  assert((await care.locator('summary').textContent()).includes('人に見せないでください') && !(await care.locator('ol').isVisible()), 'キーの注意：キーを入れたあとも、題は見えている（中身はたたむ）');
  await care.locator('summary').click();
  assert(await care.locator('ol').isVisible(), 'キーの注意：押すと、中身が読める');
  // 上限に達したとき：混み合っているときとは違う言い方で、いつまで・どうすればよいかを言う
  const press = async (flag, value) => {
    await page.evaluate(([f, v]) => { window[f] = v; document.querySelector('.modal .ai-settings > [role="status"]').textContent = ''; }, [flag, value]);
    await page.locator('.modal').getByRole('button', { name: '接続テスト' }).click();
    await page.waitForFunction(() => { const t = document.querySelector('.modal .ai-settings > [role="status"]').textContent; return t && !t.includes('確認中'); });
    return page.locator('.modal .ai-settings > [role="status"]').textContent();
  };
  const test = (fail) => press('__aiFail', fail);
  const own = await test({ status: 400, message: '400 {"type":"error","error":{"type":"invalid_request_error","message":"You have reached your specified API usage limits. You will regain access on 2027-01-01 at 00:00 UTC."}}' });
  assert(own.includes('Claude Console で決めた、今月の上限に達しました') && own.includes('2027年1月1日ごろ') && own.includes('Spend limits'), '自分で決めた上限に達したとき：いつまた使えるか・どこで変えるかを言う（' + own + '）');
  const ws = await test({ status: 400, message: 'You have reached your specified workspace API usage limits.' });
  assert(ws.includes('今月の上限に達しました') && !ws.includes('ごろ'), 'ワークスペースの上限でも同じ。日付が分からなければ言わない');
  const tier = await test({ status: 429, code: 'enforced_spend_limit_reached', message: 'monthly spend limit' });
  assert(tier.includes('Anthropic が決めている枠') && !tier.includes('混み合って'), 'Anthropic の側の枠に達したとき：混み合っているときとは分けて言う');
  const busy = await test({ status: 429, message: 'rate limited' });
  assert(busy.includes('混み合っています'), '混み合っているだけのときは、これまでどおり');
  const bad = await test({ status: 400, message: 'max_tokens: something' });
  assert(bad.includes('受け付けられませんでした'), 'ほかの 400 は、これまでどおり');
  const pay = await test({ status: 402, message: '402 billing_error' });
  assert(pay.includes('先に買った分がなくなった') && pay.includes('Billing') && !/billing_error/.test(pay), '支払いのことで止まったとき：日本語で、どこで確かめるかを言う');
  const pay2 = await test({ status: 400, message: 'Your credit balance is too low to access the Anthropic API.' });
  assert(pay2.includes('先に買った分がなくなった'), '先に買った分がなくなったとき（400 で返る場合）も、同じ言い方');
  const keep = await test({ status: 400, message: 'In order to access this model, your organization or workspace must have data retention enabled.' });
  assert(keep.includes('30日間保存する決まり') && keep.includes('ほかの AI を選んで'), '「保存しない」契約の人が Opus 5.6 を選んだとき：理由と、どうすればよいかを言う');
  // ───── 料金の画面：だれに、いくらかかるか（本人の要望：2026-12-25「ひと目でわかるように」） ─────
  const spent = () => page.evaluate(() => { const s = Tsuzuri.AICost.spent(); return [s.n, s.blind]; });
  const bill = page.locator('.modal .ai-bill');
  const calls1 = (await page.evaluate(() => window.__aiCalls)).length;
  const [n1, b1] = await spent();
  assert(n1 === calls1 - 8 && b1 === 0, `今月の回数：答えが返った${n1}回だけを数える（Anthropic がエラーを返した8回は、料金がかからないので数えない）`);
  const say1 = await bill.textContent();
  assert(say1.includes('AI のボタンを押したときだけ、料金がかかります') && say1.includes('払うのは、キーを入れた人（あなた）です') && say1.includes(`約${Math.round(n1 * 0.0538 * 160)}円（${n1}回）`), `設定の「AI」のいちばん上：押したときだけかかること・払う人・今月の目安（約${Math.round(n1 * 0.0538 * 160)}円・${n1}回）`);
  const quiet = await test({ status: 0, message: 'Connection error.' });
  assert(quiet.includes('接続できませんでした') && String(await spent()) === String([n1, 0]), 'はじめからつながらなかったときは、数えない');
  const lost = await press('__aiCut', true);
  assert(lost.includes('答えの途中で、つながりが切れました') && String(await spent()) === String([n1 + 1, 1]), '答えの途中で切れたとき：日本語で知らせ、「金額が分からない回」として数える');
  assert((await bill.textContent()).includes('金額が分からない1回分は入っていません'), '金額が分からない回があれば、そのことを書く');
  const broken = await press('__aiReply', { stop_reason: 'schema_enforcement_failed', content: [] });
  assert(broken.includes('答えの形がくずれていました') && String(await spent()) === String([n1 + 2, 1]), '答えの形がくずれたとき（Opus 5.6 で加わった止まり方）：知らせて、料金も数える');
  // 使う AI：5.6 を足した。はじめの設定（5.5）は変えない。選ぶ前に、料金と、送った文章がどうなるかを読める
  const cards = page.locator('.modal .ai-model');
  assert(await cards.count() === 5 && (await page.locator('.modal .ai-model input:checked').inputValue()) === 'claude-opus-5-5', '使う AI は5つ。選んであるのは、これまでと同じ Opus 5.5');
  const s56 = await cards.filter({ hasText: 'Claude Sonnet 5.6' }).textContent();
  assert(s56.includes('Opus の半分') && !s56.includes('30日間保存'), 'Sonnet 5.6：料金が読める。送った文章は保存されないので、保存の注意は出さない');
  const c56 = await cards.filter({ hasText: 'Claude Opus 5.6' }).textContent();
  assert(c56.includes('Opus 5.5 と同じ') && c56.includes('Anthropic に30日間保存されます') && (await cards.filter({ hasText: '30日間保存' }).count()) === 1, 'Opus 5.6：料金と、送った文章が30日間保存されることを、選ぶ前に読める');
  // 選ぶ所のすぐ上：動くのはボタンを押したときだけ（本人の要望：2026-12-25「APIキーを入れなければ使うAIは機能しないんですよね？」「それをちゃんと書いてください」）
  const idle = page.locator('.modal .ai-idle');
  assert(/AI が動くのは、「AI」と書いてあるボタンを押したときだけです.*選んだだけでは、何も送られません。料金もかかりません.*キーを消すと、AI は動かなくなります/.test(await idle.textContent()), 'キーがあるとき：使う AI の所に、押したときだけ動くこと・選んだだけでは何も起きないことを書く');
  const before = [(await page.evaluate(() => window.__aiCalls)).length, String(await spent())];
  for (const name of ['Claude Haiku 5.5', 'Claude Sonnet 5.5', 'Claude Sonnet 5.6', 'Claude Opus 5.5', 'Claude Opus 5.6']) await cards.filter({ hasText: name }).first().click();
  await page.waitForTimeout(300);
  assert((await page.evaluate(() => window.__aiCalls)).length === before[0] && String(await spent()) === before[1], 'キーがあるとき：AI を選び直しただけでは、何も送らず、回数も増えない');
  assert(await page.evaluate(() => JSON.parse(localStorage.getItem('tsuzuri.settings')).aiModel) === 'claude-opus-5-6', 'Opus 5.6 を選ぶと、覚える');
  const okTest = await press('__aiReply', null);
  const p56 = (await page.evaluate(() => window.__aiCalls)).slice(-1)[0].params;
  assert(/接続できました/.test(okTest) && p56.model === 'claude-opus-5-6' && p56.fallbacks === 'default' && p56.betas[0] === 'server-side-fallback-2026-07-01' && Object.keys(p56).sort().join() === 'betas,fallbacks,max_tokens,messages,model,output_config,system', 'Opus 5.6 へ送る形：受け付けない指定（考える量・温度・使う道具の強制など）を入れない');
  assert(p56.max_tokens >= 1024 && p56.output_config.effort === 'low', '接続テスト：考える分で切れないように、答えの長さに余裕を持たせる');
  await page.screenshot({ path: OUT + 'ai-settings.png' });
  await page.keyboard.press('Escape');
  // 途中でやめたとき（書く画面の「中止」）
  await page.evaluate(() => { Tsuzuri.App.navigate('write'); });
  await page.waitForSelector('.panel-tabs');
  await page.locator('.panel-tabs .tab[data-tab="ai"]').click();
  assert((await page.locator('.ai-panel').textContent()).includes('使う AI：Claude Opus 5.6'), '書く画面にも、いま選んでいる AI の名前が出る');
  await page.evaluate(() => { window.__aiHold = true; });
  await page.getByRole('button', { name: 'AIで添削' }).click();
  await page.getByRole('button', { name: '中止' }).click();
  await page.waitForFunction(() => Tsuzuri.AICost.spent().blind === 2);
  assert((await costOf('.ai-panel')).includes('前回 金額は不明・今月 約'), '途中でやめたとき：料金がかかることがあるので、「金額は不明」と書く（0円とは言わない）');
  await page.evaluate(() => { localStorage.removeItem('tsuzuri.apiKey'); });
  await page.reload();
  await page.waitForFunction(() => window.Tsuzuri && window.Tsuzuri.App && window.Tsuzuri.App.project);
  await page.waitForFunction(() => !document.getElementById('boot'));
  // ───── キーを入れなければ、AI は動かない（画面に書いたとおりか、ひとつずつ確かめる） ─────
  const sent = []; // Anthropic あての通信と、AI の部品の読み込み
  page.on('request', (r) => { if (/anthropic/i.test(r.url())) sent.push(r.url()); });
  assert(await page.evaluate(() => !Tsuzuri.AI.hasKey() && window.__aiCalls === undefined), 'キーを消して開き直すと、AI の部品は読み込まれていない');
  await page.evaluate(() => Tsuzuri.App.openSettings('ai'));
  const note = await page.evaluate(() => {
    const q = (s) => document.querySelector('.modal ' + s); const h3 = [...document.querySelectorAll('.modal .ai-h')].find((x) => x.textContent === '使う AI'); const el = q('.ai-idle');
    return { text: el.textContent, first: h3.nextElementSibling === el, next: el.nextElementSibling === q('.ai-models'), top: q('.ai-bill').textContent };
  });
  assert(note.first && note.next && /^APIキーを入れなければ、ここの AI は動きません/.test(note.text), 'キーがないとき：「使う AI」の題のすぐ下・選ぶ所のすぐ上に、「APIキーを入れなければ、ここの AI は動きません」と書く');
  assert(note.text.includes('選んだだけでは、何も送られません。料金もかかりません') && note.text.includes('AI を使わない「添削」「設定チェック」は、キーがなくても使えます') && /AI は動きません。料金もかかりません/.test(note.top), 'キーがないとき：選んだだけでは何も起きないこと・キーなしで使えるものも書く。いちばん上にも書く');
  for (const name of ['Claude Haiku 5.5', 'Claude Sonnet 5.5', 'Claude Sonnet 5.6', 'Claude Opus 5.6', 'Claude Opus 5.5']) await page.locator('.modal .ai-model').filter({ hasText: name }).first().click();
  assert(await page.locator('.modal').getByRole('button', { name: 'AIの接続テスト' }).isDisabled(), 'キーがないとき：接続テストは押せない');
  await page.keyboard.press('Escape');
  const no = await page.evaluate(async () => {
    const A = Tsuzuri.AI, p = Tsuzuri.App.project, e = p.entries.find((x) => x.type === 'creature'), out = {};
    const ctx = { project: p, chapter: p.chapters[0], chapterNo: 1, getText: () => p.chapters[0].body, getSelection: () => null };
    const tries = { proofread: () => A.proofread(ctx, 'all'), check: () => A.checkConsistency(ctx, 'all'), ask: () => A.ask(ctx, 'どう？', 'all'), word: () => A.askWord(p, '黄昏'), shape: () => A.creatureShape(p, e), eco: () => A.creatureEcology(p, e), synopsis: () => A.synopsis(p, 400), score: () => A.scoreNovel(p, {}) };
    for (const k of Object.keys(tries)) { try { await tries[k](); out[k] = '動いた'; } catch (x) { out[k] = x.message; } }
    return out;
  });
  assert(Object.keys(no).length === 8 && Object.values(no).every((m) => m.includes('APIキーが設定されていません')), 'キーがないとき：AI を使う8つの機能は、どれも送る前に止まる ' + JSON.stringify(Object.values(no).filter((m) => !m.includes('APIキーが設定されていません'))));
  // 画面のボタン：書く画面・辞書・採点では、AI のボタンの代わりに案内が出る。設定資料では、押しても案内だけ
  await page.evaluate(() => Tsuzuri.App.navigate('write'));
  await page.waitForSelector('.panel-tabs');
  await page.locator('.panel-tabs .tab[data-tab="ai"]').click();
  assert(await page.locator('.ai-panel .ai-run').count() === 0 && (await page.locator('.ai-panel').textContent()).includes('APIキーを入れるまで、AI は動きません'), 'キーがないとき：書く画面の「AI」には、AI のボタンを出さず、動かないことを書く');
  await page.evaluate(() => Tsuzuri.App.navigate('lore', { tab: 'rules' }));
  await page.getByRole('button', { name: '本文からあらすじを作る（AI）' }).click();
  await page.waitForFunction(() => /APIキーを入れてください/.test(document.getElementById('toast').textContent));
  // AI を使わないものは、そのまま動く
  await page.evaluate(() => Tsuzuri.App.navigate('write'));
  await page.waitForSelector('.panel-tabs');
  const free = {};
  for (const tab of ['proof', 'cons']) {
    await page.locator(`.panel-tabs .tab[data-tab="${tab}"]`).click();
    await page.locator('.editor-input').press('End');
    await page.locator('.editor-input').pressSequentially(tab === 'proof' ? '\n見れる' : '\nリオは青い瞳で空を見た。');
    await page.waitForTimeout(700);
    free[tab] = await page.locator('.panel-body .issue-card').count();
  }
  assert(free.proof > 0 && free.cons > 0, `キーがなくても：書くこと・「添削」（${free.proof}件）・「設定チェック」（${free.cons}件）は、そのまま使える`);
  assert(await page.evaluate(() => window.__aiCalls === undefined) && !sent.length, 'キーがないとき：ここまで、Anthropic へは何も送らず、AI の部品も読み込んでいない ' + sent.join(' '));
  // 色の読みやすさ（WCAG 2.2 の 1.4.3：小さい字は 4.5 以上）。後ろの色は、重なっている順にたどる
  const faint = (sel) => page.evaluate((s) => {
    const rgb = (c) => (c.match(/[\d.]+/g) || []).map(Number);
    const lum = (c) => { const f = c.slice(0, 3).map((v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * f[0] + 0.7152 * f[1] + 0.0722 * f[2]; };
    const back = (e) => { for (let x = e; x; x = x.parentElement) { const c = rgb(getComputedStyle(x).backgroundColor); if (c.length === 3 || c[3] === 1) return c; } return [255, 255, 255]; };
    const out = []; let n = 0;
    document.querySelectorAll(s).forEach((root) => { const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT); for (let t = w.nextNode(); t; t = w.nextNode()) {
      const e = t.parentElement; if (!t.data.trim() || !e.checkVisibility() || e.closest('[disabled]')) continue;
      const a = lum(rgb(getComputedStyle(e).color)), b = lum(back(e)); const r = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05); n += 1; if (r < 4.5) out.push(`${t.data.trim().slice(0, 14)} ${r.toFixed(2)}`); } });
    return { n, out };
  }, sel);
  for (const [name, w, hh] of [['パソコン', 1440, 900], ['スマートフォン', 360, 780]]) {
    await page.setViewportSize({ width: w, height: hh });
    await page.evaluate(() => Tsuzuri.App.openSettings('ai'));
    await page.waitForTimeout(200);
    // 開いたときに見えるのは、「いまは 0円」。その下に、無料と有料・だれが払うか
    const zero = await page.evaluate(() => {
      const bd = document.querySelector('.modal .modal-body').getBoundingClientRect(); const q = (s) => document.querySelector('.modal ' + s); const box = (s) => q(s).getBoundingClientRect();
      const tab = [...document.querySelectorAll('.modal .tab')].find((t) => t.textContent === 'AI').getBoundingClientRect(); const bar = tab && document.querySelector('.modal .tab.active').parentElement.getBoundingClientRect();
      return { big: q('.ai-bill-big').textContent, size: parseFloat(getComputedStyle(q('.ai-bill-big')).fontSize), seen: box('.ai-bill').top >= bd.top - 1 && box('.ai-bill').bottom <= bd.bottom, first: document.activeElement === q('.ai-bill'), fee: q('.ai-fees').textContent, tab: tab.left >= bar.left - 1 && tab.right <= bar.right + 1, more: q('.ai-more').open, small: [...document.querySelectorAll('.modal .ai-model')].filter((e) => e.getBoundingClientRect().height < 44).length };
    });
    assert(zero.big === 'いまは 0円' && zero.size >= 24 && zero.seen && zero.first, `${name}：キーを入れていなければ、開いてすぐ、いちばん上に大きく「いまは 0円」と出る`);
    assert(/無料.*書く.*有料.*「AI」と書いてあるボタン.*だれが払う.*キーを入れていない人0円.*キーを入れた人その人が払う.*夢筆を作った人や、ほかの人0円/.test(zero.fee) && !zero.more, `${name}：無料のもの・有料のもの、だれが払うかを、表で見せる（細かいことは、たたんでおく）`);
    assert(zero.tab && !zero.small, `${name}：選んだ「AI」のタブが見えている・AI を選ぶ札は、どれも44px 以上`);
    // 「使う AI」まで送ると、説明と、はじめの札が、いっしょに見える
    const both = await page.evaluate(() => {
      const top = document.querySelector('.modal .ai-bill'); [...document.querySelectorAll('.modal .ai-h')].find((x) => x.textContent === '使う AI').scrollIntoView({ block: 'start' });
      const bd = document.querySelector('.modal .modal-body').getBoundingClientRect(), r = (s) => document.querySelector('.modal ' + s).getBoundingClientRect(); const a = r('.ai-idle'), b = r('.ai-model');
      const ok = a.top >= bd.top && b.bottom <= bd.bottom && a.bottom < b.top; top.scrollIntoView({ block: 'nearest' }); return { ok, size: parseFloat(getComputedStyle(document.querySelector('.modal .ai-idle-big')).fontSize) };
    });
    assert(both.ok && both.size >= 16, `${name}：「使う AI」の所で、動かないことの説明と、選ぶ札が、いっしょに見える`);
    const at = await page.evaluate(() => {
      const c = document.querySelector('.modal .key-care'), k = document.querySelector('.modal input[aria-label="APIキー"]'), bd = document.querySelector('.modal .modal-body').getBoundingClientRect(), r = c.getBoundingClientRect();
      return { open: c.open, before: !!(c.compareDocumentPosition(k) & Node.DOCUMENT_POSITION_FOLLOWING), typing: document.activeElement === k, near: Math.round(k.getBoundingClientRect().top - r.bottom), side: document.querySelector('.modal .modal-body').scrollWidth - bd.width, text: c.textContent, links: [...c.querySelectorAll('a')].map((a) => a.href) };
    });
    assert(at.open && at.before && at.near >= 0 && at.near < 90 && !at.typing, `${name}：キーを入れる前は、注意書きが開いていて、欄のすぐ前にある（欄へは自動で移らない）`);
    assert(/人に送ったり、画面の写真に写したりしない/.test(at.text) && /1か月に使える金額の上限/.test(at.text) && /すぐに消してください/.test(at.text) && at.side <= 0, `${name}：人に見せない・月の上限を決める・知られたら消す、の3つを書く`);
    assert(at.links.join(' ') === 'https://platform.claude.com/spending/spend-limits https://platform.claude.com/settings/keys', `${name}：上限を決める所と、キーを消す所へ行ける`);
    await page.evaluate(() => { document.querySelector('.modal .ai-more').open = true; });
    const detail = await page.locator('.modal .ai-more').textContent();
    assert(/5ドルから/.test(detail) && /返金もありません/.test(detail) && /チャットの Claude（claude.ai）の有料プランとは、料金が別/.test(detail) && /エラーで終わった分には、料金はかかりません/.test(detail) && /自分のキーを人に教えると/.test(detail) && await page.evaluate(() => document.querySelector('.modal .modal-body').scrollWidth <= document.querySelector('.modal .modal-body').clientWidth), `${name}：「もっとくわしく」を開くと、払い方・返金・ほかのプランとの違い・エラーのときのことが読める（横にはみ出さない）`);
    for (const theme of ['light', 'sepia', 'dark']) {
      await page.evaluate((t) => { document.documentElement.dataset.theme = t; }, theme);
      await page.waitForTimeout(400);
      const f = await faint('.modal .ai-settings');
      assert(f.n > 60 && !f.out.length, `${name}・${theme}：料金の画面の字は、どれも読める濃さ（${f.n}か所）${f.out.length ? ' 薄い：' + f.out.join('／') : ''}`);
    }
    // キーを入れたあとの画面と、書く画面の「AI」のタブ
    await page.keyboard.press('Escape');
    await page.evaluate(() => { localStorage.setItem('tsuzuri.apiKey', 'sk-ant-api03-' + 'x'.repeat(80) + 'XyZ1'); Tsuzuri.App.openSettings('ai'); });
    for (const theme of ['light', 'sepia', 'dark']) {
      await page.evaluate((t) => { document.documentElement.dataset.theme = t; }, theme);
      await page.waitForTimeout(400);
      const f = await faint('.modal .ai-bill, .modal .ai-fees, .modal .ai-idle, .modal .ai-models');
      const c = await page.evaluate(() => { const a = document.createElement('div'); a.id = 'cost-probe'; a.append(Tsuzuri.AI.costLine('本文と設定資料')); document.querySelector('.modal .modal-body').append(a); return true; }) && await faint('#cost-probe');
      await page.evaluate(() => document.getElementById('cost-probe').remove());
      assert(f.n > 25 && c.n >= 2 && !f.out.length && !c.out.length, `${name}・${theme}：キーを入れたあとの料金の画面と、ボタンのそばの案内も、読める濃さ${[...f.out, ...c.out].length ? ' 薄い：' + [...f.out, ...c.out].join('／') : ''}`);
    }
    await page.evaluate(() => { localStorage.removeItem('tsuzuri.apiKey'); });
    await page.keyboard.press('Escape');
  }
  assert(errs.length === 0, 'エラーなし ' + errs.join('/'));
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
