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
        async finalMessage() { if (window.__aiFail) { const f = window.__aiFail; window.__aiFail = null; const E = { 400: BadRequestError, 429: RateLimitError }[f.status]; throw Object.assign(new E(f.message), { status: f.status }, f.code ? { errorCode: f.code } : {}); }
          if (handlers.text) handlers.text(payload.slice(0, 10), payload); return { stop_reason: 'end_turn', content: [{ type: 'text', text: payload }] }; } };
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
  await page.getByRole('button', { name: /の意味・例文・言い換えを聞く/ }).click();
  await page.waitForTimeout(500);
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
  const test = async (fail) => {
    await page.evaluate((f) => { window.__aiFail = f; }, fail);
    await page.locator('.modal').getByRole('button', { name: '接続テスト' }).click();
    await page.waitForFunction(() => { const t = [...document.querySelectorAll('.modal .row .small.muted')].map((e) => e.textContent).join(''); return t && !t.includes('確認中'); });
    return page.evaluate(() => [...document.querySelectorAll('.modal .row .small.muted')].map((e) => e.textContent).join(''));
  };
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
  await page.keyboard.press('Escape');
  await page.evaluate(() => { localStorage.removeItem('tsuzuri.apiKey'); });
  await page.reload();
  await page.waitForFunction(() => window.Tsuzuri && window.Tsuzuri.App && window.Tsuzuri.App.project);
  for (const [name, w, hh] of [['パソコン', 1440, 900], ['スマートフォン', 360, 780]]) {
    await page.setViewportSize({ width: w, height: hh });
    await page.evaluate(() => Tsuzuri.App.openSettings('ai'));
    await page.waitForTimeout(200);
    const at = await page.evaluate(() => {
      const c = document.querySelector('.modal .key-care'), k = document.querySelector('.modal input[aria-label="APIキー"]'), bd = document.querySelector('.modal .modal-body').getBoundingClientRect(), r = c.getBoundingClientRect();
      return { open: c.open, before: !!(c.compareDocumentPosition(k) & Node.DOCUMENT_POSITION_FOLLOWING), top: r.top >= bd.top - 1 && r.top < bd.bottom - 60, typing: document.activeElement === k, side: document.querySelector('.modal .modal-body').scrollWidth - bd.width, text: c.textContent, links: [...c.querySelectorAll('a')].map((a) => a.href) };
    });
    assert(at.open && at.before && at.top && !at.typing, `${name}：キーを入れる前は、注意書きが開いていて、欄より先に目に入る（欄へは自動で移らない）`);
    assert(/人に送ったり、画面の写真に写したりしない/.test(at.text) && /1か月に使える金額の上限/.test(at.text) && /すぐに消してください/.test(at.text) && at.side <= 0, `${name}：人に見せない・月の上限を決める・知られたら消す、の3つを書く`);
    assert(at.links.join(' ') === 'https://platform.claude.com/spending/spend-limits https://platform.claude.com/settings/keys', `${name}：上限を決める所と、キーを消す所へ行ける`);
    await page.keyboard.press('Escape');
  }
  assert(errs.length === 0, 'エラーなし ' + errs.join('/'));
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
