// 舞台の星の計算（js/planet.js）と、その計算を使う「設定の確かめ」（js/worldrules.js）
// くらべる数：公式の確かめ用の値（IAPWS）と、本物の星・山の値（NASA の一覧、国際標準大気）
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
require('../js/planet.js');
require('../js/worldrules.js');
require('../js/creature.js');

const P = globalThis.Tsuzuri.Planet;
const W = globalThis.Tsuzuri.WorldRules;
const near = (a, b, d, name) => assert.ok(Math.abs(a - b) <= d, `${name}：${a}（正しい値 ${b}）`);

test('水が沸く温度：国際式（IAPWS-IF97 式31）の確かめ用の値と同じ。低すぎる気圧・高すぎる気圧も', () => {
  for (const [mpa, k] of [[0.1, 372.755919], [1, 453.035632], [10, 584.149488]]) near(P.boilC(mpa * 1e6 / 101325) + 273.15, k, 1e-6, `${mpa}MPa`);
  near(P.boilC(1), 99.974, 0.01, '1気圧');
  near(P.boilC(0.63), 87.5, 0.3, '富士山の頂上（およそ87℃）');
  near(P.boilC(0.006037), 0.01, 0.02, '三重点（0.01℃）');
  assert.equal(P.boilC(0.006), null, '三重点より低い気圧では、液体でいられない');
  assert.equal(P.boilC(0), null);
  assert.equal(P.boilC(1000), P.CRITICAL, 'どんなに気圧が高くても、約374℃まで');
  let last = -1; for (let p = 0.0061; p < 230; p *= 1.03) { const t = P.boilC(p); assert.ok(t >= last && t <= P.CRITICAL + 0.01, `${p}`); last = t; }
});

test('気圧と標高：国際標準大気の表と同じ', () => {
  for (const [m, p] of [[0, 1], [1000, 0.88699], [2000, 0.78462], [3000, 0.69204], [4000, 0.60834], [5000, 0.53313], [8000, 0.35134], [11000, 0.22336], [15000, 0.11887], [20000, 0.05403]]) near(P.altitudeOf(p), m, 15, `${m}m`);
  assert.equal(P.altitudeOf(2), 0);
  assert.equal(P.altitudeOf(0), Infinity);
});

/** 本物の星：[大きさ, 重力, 平均気温, 飛び出す速さ km/秒]（NASA の惑星・衛星の一覧。重力は、回る勢いを引く前の、星の重さと大きさだけの値） */
const REAL = {
  月: [0.2727, 0.166, -20, 2.4], 水星: [0.383, 0.378, 167, 4.3], 金星: [0.949, 0.907, 464, 10.4], 地球: [1, 1, 15, 11.2], 火星: [0.532, 0.377, -65, 5.0],
  タイタン: [0.404, 0.138, -179, 2.6], 冥王星: [0.187, 0.071, -225, 1.3], 木星: [11.21, 2.528, -110, 59.5], 土星: [9.45, 1.065, -140, 35.5], 天王星: [4.01, 0.905, -195, 21.3], 海王星: [3.88, 1.14, -200, 23.5],
};
const madeOf = (size, g) => { const q = P.gravities(size); return g > q.iron * 1.1 ? '重すぎる' : g > q.heavy ? '鉄' : g < q.ice * 0.9 ? 'ガス' : g < q.rock * 0.9 ? '氷' : '岩'; };

test('星の大きさと重力：本物の星の中身（岩・氷・ガス）と、飛び出す速さが合う', () => {
  const want = { 月: '岩', 水星: '岩', 金星: '岩', 地球: '岩', 火星: '岩', タイタン: '氷', 冥王星: '氷', 木星: 'ガス', 土星: 'ガス', 天王星: 'ガス', 海王星: 'ガス' };
  for (const [name, [s, g, , v]] of Object.entries(REAL)) {
    assert.equal(madeOf(s, g), want[name], name);
    near(P.escapeKmS(s, g), v, Math.max(0.12, v * 0.045), `${name}の飛び出す速さ`);
  }
  // 地球と同じ中身で、大きさ1なら重力も1。大きいほど重い
  near(P.gravities(1).earth, 1, 0.01, '地球');
  for (const s of [0.05, 0.1, 0.3, 0.5, 0.8, 1, 1.5, 2, 3, 5]) { const q = P.gravities(s); assert.ok(q.ice < q.rock && q.rock < q.earth && q.earth < q.heavy && q.heavy < q.iron, `大きさ${s}`); }
  let last = 0; for (let s = 0.02; s < 5; s += 0.02) { const g = P.gravities(s).earth; assert.ok(g >= last * 0.999, `大きさ${s.toFixed(2)}で軽くなった`); last = g; }
  for (const g of [0.17, 0.38, 0.5, 1, 1.5, 2, 3]) near(P.gravities(P.sizeFor(g)).earth, g, g * 0.02, `重力${g}倍の大きさ`);
});

test('空気が残る星：地球・タイタン・火星（薄い）はとどまり、暖かい月や、暖かい火星からは逃げる。熱い金星は、空の高い所で見る', () => {
  assert.equal(P.leaks(1, 1, 15), false);
  assert.equal(P.leaks(1, 1, 400), false, '熱くても、地球の重さならとどまる');
  assert.equal(P.leaks(...REAL.タイタン.slice(0, 3)), false);
  assert.equal(P.leaks(...REAL.金星.slice(0, 3)), false);
  assert.equal(P.leaks(0.2727, 0.166, -20), true);
  assert.equal(P.leaks(0.532, 0.377, 15), true, '火星を暖かくすると');
});

test('息をする空気：同じ気圧の山の高さに直し、足りない・多すぎるを分ける', () => {
  const a = (atmosphere, pressure) => P.air({ atmosphere, pressure });
  assert.deepEqual([1, 0.8, 0.7, 0.6, 0.5, 0.4, 0.3, 0.1, 0.05, 0.006].map((p) => a('earth', p).lack), ['', '', 'thin', 'thin', 'hard', 'hard', 'deadly', 'deadly', 'vacuum', 'vacuum']);
  assert.deepEqual([1, 2, 2.3, 2.5, 3.9, 4, 10].map((p) => a('earth', p).much), ['', '', '', 'oxygen', 'oxygen', 'narcosis', 'narcosis']);
  assert.equal(a('thin', 1).alt, 4100);
  assert.equal(a('thin', 1).lack, 'thin');
  assert.equal(a('thin', 0.3).lack, 'deadly', '薄いうえに気圧も低い');
  assert.equal(a('thin', 1).fire, 'hard'); assert.equal(a('thin', 0.6).fire, '', '高い山の上では、火はふつうに燃える');
  assert.equal(a('rich', 1).fire, 'easy'); assert.equal(a('rich', 1).lack, ''); assert.equal(a('rich', 1).much, '');
  assert.equal(a('rich', 0.3).lack, '', '酸素が濃ければ、気圧が低くても足りる'); assert.equal(a('rich', 0.05).lack, 'vacuum', 'ただし、体の水分が沸く気圧では無理');
  assert.equal(a('none', 1).none, true); assert.equal(a('none', 1).boil, null);
  assert.equal(a('no-oxygen', 1).bad, 'no-oxygen'); assert.equal(a('toxic', 1).bad, 'toxic');
  near(P.airDensity(1, 15), 1, 1e-9, '地球の空気の濃さ'); near(P.airDensity(1.45, -179), 4.4, 0.2, 'タイタンの空気の濃さ（地球の約4.4倍）');
});

test('水ではない海：その気温・気圧で、液体でいられるか', () => {
  const s = (name, t, p = 1) => (P.liquidAt(name, t, p) || {}).state;
  assert.equal(s('メタン', -179, 1.45), 'liquid', 'タイタンのメタンの海'); assert.equal(s('メタン', 15), 'gas'); assert.equal(s('メタン', -190), 'solid');
  assert.equal(s('エタン', -100), 'liquid'); assert.equal(s('アンモニア', -50), 'liquid'); assert.equal(s('アンモニア', 0), 'gas'); assert.equal(s('アンモニア', 0, 6), 'liquid');
  assert.equal(s('溶けた銀', 15), 'solid'); assert.equal(s('溶けた銀', 1000), 'liquid'); assert.equal(s('水銀', 15), 'liquid'); assert.equal(s('水銀の海', -50), 'solid');
  assert.equal(s('溶岩', 1200), 'liquid'); assert.equal(s('溶岩', 15), 'solid'); assert.equal(s('溶けた鉄', 1600), 'liquid'); assert.equal(s('金', 1100), 'liquid');
  for (const x of ['', '油', '光る水', '硫酸', '金属の海', '黒鉛の泥', '白金', '虹色の蜜']) assert.equal(s(x, 15), undefined, `「${x}」は知らない物として、何も言わない`);
  // 気圧が変わると沸く温度も変わる（CoolProp の値：0.5気圧・5気圧）
  for (const [name, p, t] of [['エタン', 0.5, -100.5], ['エタン', 5, -52.4], ['アンモニア', 0.5, -46.3], ['アンモニア', 5, 4.5], ['窒素', 0.5, -201.2], ['窒素', 5, -179], ['アルコール', 0.5, 61.8], ['アルコール', 5, 125.7]]) near(P.liquidAt(name, 0, p).boil, t, 3, `${name} ${p}気圧`);
});

// ───── 「設定の確かめ」 ─────
const LIO = { id: 'c1', type: 'character', name: 'リオ', fields: {} };
const make = (st, entries, rules) => ({ rules: Object.assign({ world: '', setting: W.normSetting(Object.assign({ kind: 'planet' }, st)) }, rules || {}), entries: entries || [LIO] });
const list = (st, entries, rules) => W.settingIssues(make(st, entries, rules)).map((i) => `${i.level}：${i.message}`);

test('設定の確かめ：むりのない舞台では、何も言わない', () => {
  for (const st of [{}, { kind: 'isekai' }, { size: 1.2, gravity: 1.3 }, { size: 1.5, gravity: 1.4 }, { size: 0.8, gravity: 0.8 }, { gravity: 0.8 }, { gravity: 1.2 }, { gravity: 1.5 }, { tempC: 3 }, { tempC: 30 }, { pressure: 0.8 }, { pressure: 2 }, { atmosphere: 'rich' }, { dayHours: 30, yearDays: 400 }, { water: 'none' }, { water: 'little' }, { water: 'other', liquid: '光る水' }]) assert.deepEqual(list(st), [], JSON.stringify(st));
});

test('設定の確かめ：合わない所を、正しい重さ（矛盾・注意・参考）で言う', () => {
  const T = [
    [{ atmosphere: 'thin' }, /^info：この星の酸素は、地球の平地の約60%ぶん（標高 約4,100m/],
    [{ pressure: 0.5 }, /^warning：この星の酸素は、地球の平地の約50%ぶん（標高 約5,500m/],
    [{ pressure: 0.3 }, /^warning：.*約30%ぶんです。エベレスト/],
    [{ pressure: 0.05 }, /^error：この星の気圧は地球の0\.05倍しかなく/],
    [{ pressure: 3 }, /^info：.*約3倍ぶんあり.*肺を痛める/],
    [{ pressure: 6 }, /^warning：.*深さ約50mの海の中/],
    [{ atmosphere: 'toxic' }, /^warning：この星の大気は有毒で、地球の人は/],
    [{ atmosphere: 'none', water: 'none' }, /^error：この星には大気がなく/],
    [{ tempC: 80, pressure: 0.4 }, /^warning：.*水は約76℃で沸いて/],
    [{ tempC: 110, pressure: 1.2 }, /^warning：.*水は約105℃で沸いて/],
    [{ tempC: 400, pressure: 300 }, /^warning：.*約374℃より熱いと/],
    [{ tempC: -15 }, /^warning：.*液体の水の海があります。海の水は約−2℃/],
    [{ tempC: -5 }, /^info：この星の平均気温は−5℃で、海の多くが氷に/],
    [{ water: 'ice' }, /^warning：この星の水は凍っている設定ですが、平均気温は15℃/],
    [{ water: 'other', liquid: 'メタン' }, /^warning：.*メタンは約−16[12]℃で気体に/],
    [{ water: 'other', liquid: '溶けた銀' }, /^info：.*銀は約962℃より冷たいと固まります/],
    [{ size: 0.5, gravity: 0.5 }, /^info：この星は、大きさと重力から、空気が宇宙へ逃げやすい/],
    [{ size: 0.3, gravity: 2 }, /^warning：.*重力（2倍）が強すぎます。.*約0\.48倍まで.*ありえない重さ/],
    [{ gravity: 3 }, /^warning：.*重力（3倍）が強すぎます。.*約2\.4倍まで.*約1\.8倍にするとそろいます/],
    [{ gravity: 2 }, /^info：.*ほとんど鉄でできた重い星/],
    [{ size: 2 }, /^info：.*約2\.6〜4\.2倍になります。.*軽い星/],
    [{ size: 4, gravity: 0.5 }, /^warning：.*弱すぎます。.*水より軽い.*ガスの星/],
    [{ gravity: 2, size: 1.5 }, /^info：重力が地球の2倍あり、体重60kgの人なら、いつも約60kgの荷物/],
    [{ gravity: 4.5, size: 2 }, /^warning：重力が地球の4\.5倍あります。よく鍛えた人でも/],
    [{ tempC: 40 }, /^info：この星の平均気温は40℃です。.*約34℃/],
    [{ tempC: -30, water: 'ice' }, /^info：この星の平均気温は−30℃です。.*約−14℃/],
    [{ dayHours: 1 }, /^warning：一日が1時間だと、赤道では/],
  ];
  for (const [st, re] of T) { const l = list(st); assert.ok(l.some((x) => re.test(x)), `${JSON.stringify(st)} → ${l.join('\n')}`); assert.ok(l.length <= 3, `多すぎる ${JSON.stringify(st)}：${l.length}件`); }
  // 宇宙船・宇宙基地には、星としての確かめ（重さ・海・空気が逃げる）を言わない
  assert.deepEqual(list({ kind: 'space', gravity: 0.5 }), []);
  assert.ok(!list({ kind: 'space', gravity: 0.1 }).some((x) => /ガスの星|弱すぎ/.test(x)));
  // 書きかけの変な値でも止まらない
  for (const st of [{ gravity: -1, pressure: -3, size: 0 }, { gravity: 'x', tempC: 1e9 }, { size: 500, gravity: 50 }, { size: 0.001, gravity: 0.01 }]) assert.ok(Array.isArray(W.settingIssues({ rules: { setting: Object.assign({ kind: 'planet', elements: [] }, st) }, entries: [LIO] })));
});

test('設定の確かめ：知らせの文で勧めた言葉を「舞台のメモ」に書くと、その知らせは消える', () => {
  const T = [
    [{ atmosphere: 'thin' }, /酸素は、地球/, ['この星の人は、体が慣れている。', '薄い空気に適応した人びと。', '外では呼吸器を使う。']],
    [{ pressure: 0.5 }, /酸素は、地球/, ['この星の人は、体のしくみがちがう。', '人はドームの街に住む。']],
    [{ pressure: 0.3 }, /エベレスト/, ['外では呼吸器をつける。', '体のしくみがちがい、少ない酸素で生きる。']],
    [{ pressure: 0.05 }, /宇宙服なしでは/, ['外では宇宙服を着る。', '魔法で守られている。', 'ドームの街に住む。']],
    [{ atmosphere: 'none', water: 'none' }, /大気がなく/, ['宇宙服で外に出る。', 'ドームの街がある。', '魔法で息をする。']],
    [{ atmosphere: 'toxic' }, /有毒で/, ['外では呼吸器を使う。', '毒の気体を吸って生きる人びと。']],
    [{ pressure: 6 }, /海の中と同じ/, ['空気の混ざり方がちがう。', 'ヘリウムが多い空気。']],
    [{ pressure: 3 }, /肺を痛める/, ['この星の人は、体が慣れている。']],
    [{ tempC: -30 }, /液体の水の海/, ['海は地熱で温かい。', '海の場所だけ暖かい。', '海は地熱で凍らない。', '海は魔法で凍らない。']],
    [{ tempC: 110 }, /沸いてしまいます/, ['海の場所だけ涼しい。']],
    [{ tempC: -30, water: 'ice' }, /寒さをしのぐ/, ['人は暖かい街に住む。', '特別な服を着る。']],
    [{ tempC: 45 }, /暑さをしのぐ/, ['人は涼しい土地だけに住む。', '地下の街に住む。', '夜に動く。']],
    [{ water: 'other', liquid: '溶けた銀' }, /固まります/, ['海の下から熱が出ている。']],
    [{ size: 0.5, gravity: 0.5 }, /逃げやすい/, ['空気は地の底から湧き出している。', '古代の装置が空気を作り続けている。', '森が空気を作り続けている。', '結界が空気を留めている。']],
    [{ gravity: 3 }, /強すぎます/, ['魔力の核が重力を強めている。', '魔法で重力を強めている。']],
    [{ gravity: 2 }, /ほとんど鉄/, ['中心が大きな鉄の玉。', '重い金属の星。']],
    [{ size: 4, gravity: 0.5 }, /弱すぎます/, ['ガスの星の、雲の上に浮かぶ島。']],
    [{ size: 2 }, /軽い星/, ['水の星で、海がとても深い。', '氷が多い星。', '中が空洞の星。']],
    [{ gravity: 2, size: 1.5 }, /荷物を背負って/, ['この星の人は背が低い。', 'この星の人は骨が太い。']],
    [{ gravity: 5, size: 2 }, /よく鍛えた人/, ['この星の人は背が低く、骨も太い。']],
  ];
  for (const [st, re, notes] of T) {
    assert.ok(list(st).some((x) => re.test(x)), `${JSON.stringify(st)}：はじめは出る（${re}）`);
    for (const note of notes) assert.ok(!list(Object.assign({}, st, { note })).some((x) => re.test(x)), `「${note}」と書いても消えない（${JSON.stringify(st)} ${re}）`);
  }
  // 「世界の設定メモ」に、その話をしている文で書いてもよい。関係のない文では消えない
  const bible = (magic) => ({ bible: { magic } });
  assert.ok(!list({ pressure: 0.05 }, [LIO], bible('街の空気は、魔法で守られている。')).some((x) => /宇宙服/.test(x)));
  assert.ok(list({ tempC: -30 }, [LIO], bible('魔法で火をともす。杖が要る。')).some((x) => /液体の水の海/.test(x)));
  // 呼吸に使う気体が決めてあれば、何を吸うかは聞かない（酸素と書いただけなら聞く。空気がない星は別）
  assert.deepEqual(list({ atmosphere: 'no-oxygen', breath: '硫化霧' }), []);
  assert.equal(list({ atmosphere: 'no-oxygen', breath: '酸素' }).length, 1);
  assert.equal(list({ atmosphere: 'none', water: 'none', breath: '光' }).length, 1);
});

test('設定の確かめ：地球から体ごと来た人物と、生き物', () => {
  const hero = (notes) => ({ id: 'h', type: 'character', name: 'ユウト', fields: { origin: 'transfer' }, notes: notes || '' });
  const says = (st, notes) => W.settingIssues(make(st, [hero(notes)])).filter((i) => i.entryId === 'h').map((i) => `${i.level}：${i.message}`);
  assert.match(says({ pressure: 0.05 }).join(), /error：地球から体ごと来たユウトは、この星の大気（気圧がほとんどない）では息ができません/);
  assert.match(says({ pressure: 0.3 }).join(), /warning：.*約30%ぶんしかなく.*助けがなければ/);
  assert.match(says({ pressure: 0.5 }).join(), /warning：.*約50%ぶんしかなく.*慣れても/);
  assert.match(says({ atmosphere: 'thin' }).join(), /info：.*はじめ息苦しく/);
  for (const st of [{ pressure: 0.05 }, { atmosphere: 'toxic' }, { pressure: 0.3 }]) assert.deepEqual(says(st, '召喚の魔法で守られている。'), [], '知らせで勧めたとおりに書くと消える');
  assert.match(says({ dayHours: 22 }).join(), /体の時計/); assert.deepEqual(says({ dayHours: 25 }), []);
  const wyvern = { id: 'w', type: 'creature', name: '飛竜', fields: { ability: '' }, figure: { preset: 'wyvern' } };
  const fly = (st, t) => W.settingIssues(make(Object.assign({ water: 'none' }, st), [Object.assign({}, wyvern, { fields: { ability: '呼吸しない。' + (t || '') } })])).map((i) => i.message).filter((m) => /飛ぶのは|飛べません/.test(m));
  assert.match(fly({ atmosphere: 'none' }).join(), /飛竜は翼で飛べません/);
  assert.deepEqual(fly({ atmosphere: 'none' }, '魔力で浮く。'), []);
  assert.deepEqual(fly({ gravity: 0.17, size: 0.27, pressure: 0.5 }), [], '重力が弱ければ、空気が薄くても飛べる');
});

test('設定の確かめ：「舞台のメモ」のわけを、いろいろな言い方で読み取る（わけでない文では、消さない）', () => {
  // 舞台の数字と、その舞台で出る知らせ
  const PLACES = {
    うすい空気: [{ pressure: 0.5 }, /の酸素は/], 空気がない: [{ atmosphere: 'none', water: 'none' }, /大気がなく/], 毒の空気: [{ atmosphere: 'toxic' }, /息ができません/], 寒い海: [{ tempC: -40 }, /液体の水の海/],
    寒い星: [{ tempC: -50, water: 'none' }, /寒さをしのぐ/], 暑い星: [{ tempC: 75, water: 'none' }, /暑さをしのぐ/], 重い星: [{ gravity: 4.5, size: 2.2 }, /歩けるのは/],
  };
  const shown = (st, re, note) => list(Object.assign({ note }, st)).some((m) => re.test(m));
  for (const [k, [st, re]] of Object.entries(PLACES)) assert.ok(shown(st, re, ''), `${k}：メモがなければ、知らせる`);
  const sets = []; for (const line of fs.readFileSync(path.join(__dirname, 'planet', 'reasons.txt'), 'utf8').split('\n')) { if (line.startsWith('## ')) sets.push([0, 0, []]); else if (line && !line.startsWith('#')) { const [k, ox, text] = line.split('｜'); const s = sets[sets.length - 1]; const left = shown(...PLACES[k], text); if (ox === '○') { s[0]++; if (!left) s[1]++; } else if (!left) s[2].push(`${k}：${text}`); } }
  assert.deepEqual(sets.map((s) => s[0]), [64, 58, 39]);
  assert.deepEqual(sets.flatMap((s) => s[2]), [], 'わけではない文では、消えない');
  assert.ok(sets[0][1] >= 64 && sets[1][1] >= 55 && sets[2][1] >= 30, `読み取れた数：${sets.map((s) => s[1])}`);
});

test('設定の確かめ：その星の人の体のことは、地球から体ごと来た人物の「わけ」にならない', () => {
  const says = (note, own) => W.settingIssues(make({ pressure: 0.3, note }, [LIO, { id: 'h', type: 'character', name: 'ユウト', fields: { origin: 'transfer' }, notes: own || '' }])).filter((i) => /の酸素は/.test(i.message)).map((i) => i.entryId || '星の人');
  assert.deepEqual(says(''), ['h', '星の人']);
  assert.deepEqual(says('この星の人は、体のしくみがちがう。'), ['h'], '星の人のことだけが消える');
  assert.deepEqual(says('外では呼吸器を使う。'), [], '道具なら、どちらも助かる');
  assert.deepEqual(says('', '召喚の魔法で守られている。'), [], '人物の欄に書いたことは、その人物が使う');
});

test('設定の確かめ：「これでよい」にした知らせは出ない。数字が変わると、また出る', () => {
  const p = make({ pressure: 0.5, gravity: 2.2, size: 1.5 }, [LIO, { id: 'h', type: 'character', name: 'ユウト', fields: { origin: 'transfer' } }]);
  const all = W.settingIssues(p); assert.equal(all.length, 4); assert.equal(new Set(all.map((i) => i.key)).size, 4, '知らせごとに、ちがう印');
  p.rules.setting.fine = [all[0].key, all[3].key];
  assert.deepEqual(W.settingIssues(p).map((i) => i.key), [all[1].key, all[2].key]);
  assert.deepEqual(W.settingIssues(p, { all: true }).map((i) => !!i.fine), [true, false, false, true]);
  assert.deepEqual(W.settingIssues(p, { people: true }).map((i) => i.key), [all[1].key, all[2].key], '人物の画面でも出ない');
  p.entries[1].name = 'ハルト'; p.entries.push({ id: 'x', type: 'character', name: 'ミオ', fields: {} }); p.rules.setting.name = 'シルヴァ';
  assert.equal(W.settingIssues(p).length, 2, '名前や人数を変えても、出てこない');
  p.rules.setting.pressure = 0.4; assert.ok(W.settingIssues(p).some((i) => i.entryId === 'h' && /約40%/.test(i.message)), '数字を変えると、また確かめる');
  assert.deepEqual(W.normSetting({ fine: ['a1', 'a1', '!!', 3, null, 'x'.repeat(40)] }).fine, ['a1']); assert.ok(!('fine' in W.normSetting({})), '使っていない作品には、何も足さない');
  assert.equal(W.normSetting({ fine: Array.from({ length: 500 }, (_, i) => 'k' + i) }).fine.length, 200);
});

test('舞台の空気を、ひと言で', () => {
  const t = (st) => W.airText(Object.assign({ kind: 'planet' }, st));
  assert.equal(t({}), '酸素は地球の平地と同じ・水は約100℃で沸く');
  assert.equal(t({ pressure: 0.5 }), '酸素は地球の平地の約50%ぶん（標高 約5,500mと同じくらい）・水は約82℃で沸く');
  assert.equal(t({ atmosphere: 'thin' }), '酸素は地球の平地の約60%ぶん（標高 約4,100mと同じくらい）・水は約100℃で沸く・酸素の割合が低いので、火は燃えにくい');
  assert.equal(t({ atmosphere: 'rich' }), '酸素が地球より濃い・水は約100℃で沸く・火がつきやすく、燃え広がりやすい');
  assert.equal(t({ atmosphere: 'none' }), '空気がない（真空）。音は伝わらず、火も燃えない・水は液体でいられない');
  assert.equal(t({ atmosphere: 'no-oxygen', pressure: 0.006 }), '酸素がない（火も燃えない）・水は液体でいられない');
});
