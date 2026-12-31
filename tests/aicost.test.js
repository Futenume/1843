// AI の種類と料金の計算（js/aicost.js）。料金の決まりは、Anthropic の公式の資料（2026-12-25 に読んだもの。js/aicost.js の頭）
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const box = new Map();
globalThis.Tsuzuri = globalThis.Tsuzuri || {};
Tsuzuri.UI = Object.assign(Tsuzuri.UI || {}, { lsGet: (k, d) => (box.has(k) ? JSON.parse(box.get(k)) : d), lsSet: (k, v) => { box.set(k, JSON.stringify(v)); return true; } });
require('../js/aicost.js');
const C = Tsuzuri.AICost;
const near = (a, b, m) => assert.ok(Math.abs(a - b) < 1e-9, `${m || ''} ${a} ≒ ${b}`);
const msg = (usage, more) => Object.assign({ model: 'claude-opus-5-5', stop_reason: 'end_turn', content: [], usage }, more);

test('選べる AI：Opus 5.6・Sonnet 5.6 を足した。はじめに選んである AI は、前と同じ Opus 5.5', () => {
  assert.deepEqual(C.MODELS.map((m) => m.id), ['claude-opus-5-6', 'claude-opus-5-5', 'claude-sonnet-5-6', 'claude-sonnet-5-5', 'claude-haiku-5-5']);
  assert.equal(C.FIRST, 'claude-opus-5-5');
  assert.equal(C.modelOf('claude-opus-5-6').name, 'Claude Opus 5.6');
  assert.equal(C.modelOf('claude-sonnet-5-6').name, 'Claude Sonnet 5.6');
  ['', undefined, null, 'claude-3-opus', '__proto__', { toString: 1 }].forEach((x) => assert.equal(C.modelOf(x).id, C.FIRST, '一覧に無いものは、はじめの設定にする'));
  assert.deepEqual(C.MODELS.filter((m) => m.keep).map((m) => [m.id, m.keep]), [['claude-opus-5-6', 30]], '送った文章が30日間保存されるのは、Opus 5.6 だけ');
  C.MODELS.forEach((m) => { assert.ok(C.PRICE[m.id], `${m.id} の料金がある`); assert.ok(m.what.endsWith('。')); assert.ok(m.price); });
});

test('料金：1回ぶんは、送る分・答え・キャッシュの数から、公式の料金どおりに出す', () => {
  near(C.priceOf('claude-opus-5-6', { input_tokens: 1e6, output_tokens: 0 }), 4);
  near(C.priceOf('claude-opus-5-6', { input_tokens: 0, output_tokens: 1e6 }), 20);
  near(C.priceOf('claude-opus-5-5', { input_tokens: 6200, output_tokens: 1450 }), 0.0248 + 0.029);
  near(C.priceOf('claude-sonnet-5-5', { input_tokens: 6200, output_tokens: 1450 }), 0.0124 + 0.0145);
  near(C.priceOf('claude-sonnet-5-6', { input_tokens: 6200, output_tokens: 1450 }), 0.0124 + 0.0145, 'Sonnet 5.6 は Sonnet 5.5 と同じ料金');
  near(C.priceOf('claude-sonnet-5-6', { input_tokens: 2e5, output_tokens: 0 }), 0.4, 'Sonnet 5.6 には、長い文章で高くなる決まりが無い');
  near(C.priceOf('claude-opus-5-5', { input_tokens: 100, output_tokens: 10, cache_read_input_tokens: 5e4, cache_creation_input_tokens: 2e4 }), 0.0004 + 0.0002 + 0.01 + 0.1);
  assert.equal(C.priceOf('claude-unknown', { input_tokens: 1 }), null, '料金を知らない AI は、でたらめな数を出さない');
  near(C.priceOf('claude-opus-5-5', { input_tokens: 'x', output_tokens: -5 }), 0, 'こわれた数は 0 として扱う');
});

test('料金：画面に書いた「半分」「40分の1」「8分の1」が、料金の表と合う', () => {
  const P = C.PRICE; const o = P['claude-opus-5-5'];
  ['in', 'out'].forEach((k) => {
    assert.equal(P['claude-opus-5-6'][k], o[k], 'Opus 5.6 は Opus 5.5 と同じ');
    near(P['claude-sonnet-5-5'][k] * 2, o[k], 'Sonnet は Opus の半分'); assert.equal(P['claude-sonnet-5-6'][k], P['claude-sonnet-5-5'][k], 'Sonnet 5.6 は Sonnet 5.5 と同じ'); near(P['claude-haiku-5-5'][k] * 40, o[k], 'Haiku は Opus の40分の1'); near(P['claude-haiku-5-5'].long[k] * 8, o[k], '長い文章の Haiku は Opus の8分の1');
  });
  assert.match(C.modelOf('claude-sonnet-5-5').price, /半分/); assert.match(C.modelOf('claude-sonnet-5-6').price, /半分/); assert.match(C.modelOf('claude-haiku-5-5').price, /40分の1.*8分の1/);
});

test('料金：Haiku 5.5 は、送る分（キャッシュも数える）が10万を超えたときだけ、高いほうの料金', () => {
  const h = 'claude-haiku-5-5';
  near(C.priceOf(h, { input_tokens: 1e5, output_tokens: 1000 }), 0.01 + 0.0005);
  near(C.priceOf(h, { input_tokens: 100001, output_tokens: 1000 }), 0.0500005 + 0.0025);
  near(C.priceOf(h, { input_tokens: 1000, cache_read_input_tokens: 1e5, output_tokens: 0 }), 0.0005 + 0.005, 'キャッシュから読んだ分も、長さに数える');
  near(C.priceOf('claude-opus-5-5', { input_tokens: 4e5, output_tokens: 0 }), 1.6, 'ほかの AI は、長くても同じ');
});

test('料金：ほかの AI が代わりに答えたとき（公式の例と同じ形）は、1回ごとの料金を足す', () => {
  const u = { input_tokens: 412, output_tokens: 264, iterations: [
    { type: 'message', model: 'claude-opus-5-6', input_tokens: 535, output_tokens: 0, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 },
    { type: 'fallback_message', model: 'claude-opus-4-8', input_tokens: 412, output_tokens: 264, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 }] };
  const second = (412 * 5 + 264 * 25) / 1e6; const first = (535 * 4) / 1e6;
  const by = (category) => C.costOf(msg(u, { model: 'claude-opus-4-8', content: [{ type: 'fallback', trigger: { type: 'refusal', category } }, { type: 'text', text: 'はい' }] }));
  near(by('cyber'), second, '答える前に断られた分（かからない種類）は足さない');
  near(by('bio'), first + second, '答える前でも、決まった種類は足す');
  near(by(null), second, '種類の無いものは、かからない');
  const cut = JSON.parse(JSON.stringify(u)); cut.iterations[0].output_tokens = 40;
  near(C.costOf(msg(cut, { model: 'claude-opus-4-8', content: [{ type: 'fallback', trigger: { type: 'refusal', category: 'cyber' } }] })), first + (40 * 20) / 1e6 + second, '答えの途中で断られた分は、種類によらず足す');
  const odd = JSON.parse(JSON.stringify(u)); odd.iterations[1].model = 'claude-next';
  assert.equal(C.costOf(msg(odd, { model: 'claude-next' })), null, '料金を知らない AI が答えたら、分からないと言う');
});

test('料金：断られて終わったとき・途中で切れたとき・中身の無い返事', () => {
  const u = { input_tokens: 1000, output_tokens: 0 };
  near(C.costOf(msg(u, { stop_reason: 'refusal', stop_details: { type: 'refusal', category: 'general_harms' } })), 0);
  near(C.costOf(msg(u, { stop_reason: 'refusal', stop_details: { type: 'refusal', category: 'frontier_llm' } })), 0.004);
  near(C.costOf(msg({ input_tokens: 1000, output_tokens: 100 }, { stop_reason: 'refusal', stop_details: { type: 'refusal', category: 'cyber' } })), 0.006);
  near(C.costOf(msg({ input_tokens: 1000, output_tokens: 100 }, { stop_reason: 'schema_enforcement_failed' })), 0.006, '答えの形がくずれた分も、かかる');
  near(C.costOf(msg(u)), 0.004, '断られていなければ、答えが無くても送った分はかかる');
  [null, undefined, {}, { usage: null }, { usage: 'x' }].forEach((x) => assert.equal(C.costOf(x), null));
});

test('円の目安：0円・1円未満・約13円・3けたごとの区切り', () => {
  assert.equal(C.yen(0), '0円'); assert.equal(C.yen(0.001), '1円未満'); assert.equal(C.yen(1 / C.YEN), '約1円'); assert.equal(C.yen(0.08), `約${Math.round(0.08 * C.YEN)}円`); assert.equal(C.yen(10), `約${(10 * C.YEN).toLocaleString('ja-JP')}円`);
  [NaN, -1, undefined, 'x', Infinity].forEach((x) => assert.equal(C.yen(x), '0円'));
});

test('今月の合計：足していく・分からない回は回数だけ・月が変わると0から・こわれた記録でも止まらない', () => {
  box.clear(); const d = (s) => new Date(s);
  assert.deepEqual(C.spent(d('2026-12-25T10:00')), { usd: 0, n: 0, blind: 0 });
  C.add(0.05, d('2026-12-25T10:00')); C.add(null, d('2026-12-26T10:00')); C.add(0.02, d('2026-12-31T23:59'));
  const s = C.spent(d('2026-12-31T23:59')); near(s.usd, 0.07); assert.equal(s.n, 3); assert.equal(s.blind, 1);
  assert.deepEqual(C.spent(d('2027-01-01T00:00')), { usd: 0, n: 0, blind: 0 }, '次の月は、0から');
  C.add(0.01, d('2027-01-01T00:01')); assert.equal(C.spent(d('2027-01-01T00:02')).n, 1);
  assert.deepEqual(Object.keys(JSON.parse(box.get(C.KEY))).sort(), ['blind', 'm', 'n', 'usd'], '覚えるのは、月・金額・回数だけ（文章は残さない）');
  for (const bad of ['x', 5, null, [], { m: '2027-01', usd: 'a', n: -3, blind: {} }, { m: 7 }]) { box.set(C.KEY, JSON.stringify(bad)); assert.deepEqual(C.spent(d('2027-01-05T00:00')), { usd: 0, n: 0, blind: 0 }); }
});

test('AI に出す形（JSON Schema）に、Opus 5.6 が受け付けない言葉が入っていない', () => {
  const src = fs.readFileSync(path.join(__dirname, '../js/ai.js'), 'utf8');
  // Structured outputs「Schema rules」：nullable・oneOf・not・minimum などは 400 になる。additionalProperties は false だけ
  ['nullable', 'oneOf', 'minimum', 'maximum', 'exclusiveMinimum', 'multipleOf', 'minLength', 'maxLength', 'pattern', 'minItems', 'maxItems', 'uniqueItems', 'patternProperties'].forEach((w) => assert.ok(!new RegExp(`\\b${w}:`).test(src), `${w} を使っていない`));
  assert.equal((src.match(/additionalProperties: (?!false)/g) || []).length, 0);
  ['temperature', 'top_p', 'top_k', 'tool_choice', 'budget_tokens'].forEach((w) => assert.ok(!new RegExp(`\\b${w}\\b`).test(src), `${w} を送っていない（400 になる）`));
});
