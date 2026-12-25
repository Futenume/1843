// 人物の「種族・民族・国籍」と「ギフト・特別な力」の計算のテスト（npm test または node --test tests/people.test.js）
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

// 保存の部品（js/store.js）を読み込むための、ブラウザの代わり
const ls = new Map();
globalThis.window = globalThis;
globalThis.localStorage = { getItem: (k) => (ls.has(k) ? ls.get(k) : null), setItem: (k, v) => { ls.set(k, String(v)); }, removeItem: (k) => { ls.delete(k); }, key: (i) => [...ls.keys()][i] ?? null, get length() { return ls.size; } };
require('../js/worldrules.js');
require('../js/timeline.js'); // 保存の部品が、年表の月日を整えるのに使う
require('../js/people.js');
const Pe = globalThis.Tsuzuri.People;
let seq = 0;
globalThis.Tsuzuri.UI = { uid: (k) => `${k || 'id'}_${++seq}` };
require(path.join(__dirname, '..', 'js', 'store.js'));
const Store = globalThis.Tsuzuri.Store;

let n = 0;
const C = (name, fields, more) => Object.assign({ id: 'c' + ++n, type: 'character', name, fields: fields || {} }, more);
const E = (type, name, fields) => ({ id: type + ++n, type, name, fields: fields || {} });
const names = (p, id) => Pe.countries(p, id).map((c) => c.name);
let pid = 0;
const proj = (more) => Object.assign({ id: 'p' + ++pid, entries: [], maps: [], rules: {} }, more);
const map = (areas, labels, name) => ({ id: 'm' + ++n, name: name || '大陸', areas: (areas || []).map((a, i) => Object.assign({ id: `a${n}_${i}`, points: [] }, typeof a === 'string' ? { name: a } : a)), labels: (labels || []).map((l, i) => Object.assign({ id: `l${n}_${i}`, style: 'region' }, typeof l === 'string' ? { text: l } : l)) });

test('国籍の書き方：「／」「、」「/」で分け、かっこの中では分けない', () => {
  assert.deepEqual(Pe.split('エルミナ王国／日本（もとは、ガラン帝国）'), ['エルミナ王国', '日本（もとは、ガラン帝国）']);
  assert.deepEqual(Pe.split('エルミナ王国、日本/ガラン帝国\nルーネ'), ['エルミナ王国', '日本', 'ガラン帝国', 'ルーネ']);
  assert.deepEqual(Pe.split(null), []);
  assert.equal(Pe.bare('日本（前世）'), '日本');
  assert.ok(Pe.has('ラザイア王国／日本（前世）', '日本'));
  assert.ok(!Pe.has('新日本帝国', '日本'), '名前の一部だけでは、その国にしない');
  assert.ok(!Pe.has('', ''));
});

test('国籍を札で選ぶ：足す・外す・書いてあるほかのことは残す・「なし」は置きかえる', () => {
  assert.equal(Pe.toggle('', '日本'), '日本');
  assert.equal(Pe.toggle(undefined, '日本'), '日本');
  assert.equal(Pe.toggle('日本（前世）', 'エルミナ王国'), '日本（前世）／エルミナ王国');
  assert.equal(Pe.toggle('日本（前世）／エルミナ王国', '日本'), 'エルミナ王国');
  assert.equal(Pe.toggle('なし', '日本'), '日本');
  assert.equal(Pe.toggle('無国籍（逃亡中）', '日本'), '日本');
  assert.equal(Pe.toggle('日本', '日本'), '');
});

test('国を集める：地図の領域と国名の文字・場所・組織・舞台・ほかの人物から。同じ名前は1つ', () => {
  const p = proj({
    rules: { setting: { kind: 'japan' } },
    maps: [map([{ name: 'エルミナ王国', color: '#123456' }, { name: '黒霧の森' }, { name: '霧狼のすみか', creature: 'w1' }, { name: '' }, { name: '霧ノ原', gen: 'country' }], ['ガ ラ ン\n帝国', '地名', { text: '北の海', style: 'sea' }, '東大陸'])],
    entries: [E('place', 'エルミナ王国', { kind: '国' }), E('place', '王都ルーネ', { kind: '都市' }), E('place', '小ルーネ公国'), E('org', '商人同盟'), E('org', '王国騎士団', { kind: '騎士団' }), E('org', '海の民の集まり', { kind: '国家' }), C('旅人', { nation: '砂の国／日本（前世）' })],
  });
  const list = Pe.countries(p);
  assert.deepEqual(list.map((c) => c.name), ['日本', 'エルミナ王国', '霧ノ原', 'ガラン帝国', '小ルーネ公国', '海の民の集まり', '砂の国', '黒霧の森', '東大陸']);
  assert.deepEqual(list.filter((c) => c.rank > 1).map((c) => c.name), ['黒霧の森', '東大陸'], '国ではなさそうな土地の名前は、後ろへ');
  const el = list.find((c) => c.name === 'エルミナ王国');
  assert.equal(el.color, '#123456');
  assert.equal(el.refs.length, 2, '地図と場所の両方にある国');
  assert.ok(el.entryId && el.areaId && el.where.includes('地図「大陸」'));
});

test('国を集める：自分の国籍だけにある名前は、候補に出さない。英字の名前は空白を残す', () => {
  const me = C('私', { nation: '幻の国' });
  const p = proj({ entries: [me, C('友', { nation: 'New Land' })], maps: [map(['Old  Kingdom'])] });
  assert.deepEqual(names(p, me.id), ['New Land', 'Old Kingdom']);
  assert.ok(names(p).includes('幻の国'));
});

test('壊れたデータでも止まらない（名前や文字が、文字でないとき）', () => {
  const p = proj({ entries: [null, { type: 'character' }, C('x', { nation: 12 }), { id: 'z', type: 'place', name: null }], maps: [null, { id: 'm', areas: [null, { name: 3 }], labels: [null, { style: 'region' }] }] });
  assert.deepEqual(names(p), ['12', '3']);
  assert.deepEqual(Pe.follow(p), []);
  assert.deepEqual(Pe.countries({ id: 'q' }), []);
});

test('場所・組織が国かどうか：種類の欄で見て、空なら名前の終わりで見る', () => {
  const y = (t, name, kind) => Pe.isNation(E(t, name, kind ? { kind } : {}));
  assert.ok(y('place', 'エルミナ', '国') && y('place', 'エルミナ', '王国／同盟の盟主') && y('org', '北方連邦') && y('org', '江戸幕府') && y('place', 'ルーン', '島・公国'));
  assert.ok(!y('place', '王国の墓地', '墓地') && !y('org', '商人同盟') && !y('place', '天国') && !y('place', '四国') && !y('place', '王都ルーネ', '都市'));
  assert.ok(!Pe.isNation(C('国')) && !Pe.isNation(null));
});

test('国の名前を変えたら、その国の国籍も変わる。元に戻せる', () => {
  const a = C('A', { nation: 'ガラン帝国' });
  const b = C('B', { nation: '日本（前世）／ガラン帝国（養子）' });
  const c = C('C', { nation: 'エルミナ王国' });
  const p = proj({ entries: [a, b, c], maps: [map(['ガラン帝国', 'エルミナ王国'])] });
  assert.deepEqual(Pe.follow(p), [], '開いたときは、名前を覚えるだけ');
  p.maps[0].areas[0].name = '新ガラン共和国';
  const done = Pe.follow(p);
  assert.equal(done.length, 1);
  assert.deepEqual([done[0].from, done[0].to, done[0].ids], ['ガラン帝国', '新ガラン共和国', [a.id, b.id]]);
  assert.equal(a.fields.nation, '新ガラン共和国');
  assert.equal(b.fields.nation, '日本（前世）／新ガラン共和国（養子）');
  assert.equal(c.fields.nation, 'エルミナ王国');
  a.fields.nation = '無国籍'; // 直したあとに、自分で書き直した人は、そのまま
  Pe.unfollow(p, done);
  assert.deepEqual([a.fields.nation, b.fields.nation], ['無国籍', '日本（前世）／ガラン帝国（養子）']);
  assert.deepEqual(Pe.follow(p), [], '元に戻したあと、もう一度は変えない');
});

test('国を消しても国籍は残る。同じ名前の国がほかにもあれば変えない。名前を消してから付け直したときは変わる', () => {
  const a = C('A', { nation: 'ガラン帝国' });
  const pl = E('place', 'ガラン帝国', { kind: '国' });
  const p = proj({ entries: [a, pl], maps: [map(['ガラン帝国'])] });
  Pe.follow(p);
  p.maps[0].areas[0].name = '別の国';
  assert.deepEqual(Pe.follow(p), []);
  assert.equal(a.fields.nation, 'ガラン帝国', '場所のほうに、まだ同じ名前の国がある');
  pl.name = '';
  Pe.follow(p);
  assert.equal(a.fields.nation, 'ガラン帝国');
  pl.name = '砂漠の国';
  assert.equal(Pe.follow(p).length, 1);
  assert.equal(a.fields.nation, '砂漠の国');
  p.entries.pop();
  p.maps[0].areas = [];
  Pe.follow(p);
  assert.equal(a.fields.nation, '砂漠の国', '国を消しても、書いた国籍は消えない');
});

test('2つの国を同じ名前にしたとき：1人の国籍に、同じ国が2つ並ばない', () => {
  const a = C('A', { nation: '東の国' });
  const b = C('B', { nation: '西の国／東の国' });
  const p = proj({ entries: [a, b], maps: [map(['東の国', '西の国'])] });
  Pe.follow(p);
  p.maps[0].areas[1].name = '東の国';
  Pe.follow(p);
  assert.equal(b.fields.nation, '東の国', '同じ国が2つ並ばない');
  assert.equal(a.fields.nation, '東の国');
});

test('この国の人物・ほかの人物が使っている言葉・同じ種族の平均寿命', () => {
  const s = C('セレナ', { race: 'エルフ', lifespan: '1000年', nation: 'エルミナ王国', ethnic: '森の民' });
  const l = C('リーフ', { race: 'エルフ（ハーフ）', ethnic: '海の民' });
  const g = C('ガルド', { race: '人間', ethnic: '海の民' });
  const p = proj({ entries: [s, l, g, E('creature', '竜人', { lifespan: '500年' })] });
  assert.deepEqual(Pe.peopleOf(p, 'エルミナ 王国').map((e) => e.name), ['セレナ']);
  assert.deepEqual(Pe.used(p, 'ethnic').map((x) => x.value), ['海の民', '森の民']);
  assert.deepEqual(Pe.used(p, 'race', s.id).map((x) => x.value), ['エルフ（ハーフ）', '人間']);
  assert.deepEqual(Pe.livesOf(p, 'エルフ（ハーフ）', l.id), [{ value: '1000年', names: ['セレナ'] }]);
  assert.deepEqual(Pe.livesOf(p, '竜人'), [{ value: '500年', names: ['竜人'] }]);
  assert.deepEqual(Pe.livesOf(p, ''), []);
});

test('平均寿命の読み取り：漢数字・全角・範囲・月や日。読めない書き方は、計算しない', () => {
  const y = (v) => { const r = Pe.years(v); return r && (r.endless ? '不死' : r.lo === r.hi ? r.lo : `${r.lo}〜${r.hi}`); };
  assert.deepEqual(['80年ほど', '約80', '１０００年', '約八百年', '1,000年', '1万年', '300〜400年', '男は80年、女は90年'].map(y), [80, 80, 1000, 800, 1000, 10000, '300〜400', '80〜90']);
  assert.equal(y('三か月'), 0.25);
  assert.equal(y('不老不死'), '不死');
  assert.deepEqual(['数百年', '十数年', '人間の3倍', '長い', '', null].map(y), [null, null, null, null, null, null]);
});

test('年齢と平均寿命：人間なら何歳くらいの割合か', () => {
  assert.equal(Pe.share('320', '1000年').human, 27);
  assert.equal(Pe.share('見た目は17歳（実年齢320歳）', '1000年').human, 27, '実年齢で計算する');
  assert.equal(Pe.share('17', '80年').human, 18);
  assert.ok(Pe.share('1200歳', '1000年').ratio > 1);
  assert.equal(Pe.share('', '1000年'), null);
  assert.equal(Pe.share('17', '人間は80年、エルフは1000年'), null, 'かけ離れた数が並ぶときは計算しない');
  assert.equal(Pe.share('17', '不死'), null);
});

test('ギフト：名前か中身のあるものだけ。見出しと中身の並べ方', () => {
  const g = { id: 'g1', name: '鑑定', kind: 'ギフト', effect: '名前や性質が分かる', from: '女神から', rank: '', limit: '1日3回', cost: '目がかすむ' };
  assert.equal(Pe.giftTitle(g), 'ギフト「鑑定」');
  assert.equal(Pe.giftTitle({ name: '料理' }), 'ギフト「料理」');
  assert.equal(Pe.giftTitle({ kind: '加護', effect: 'x' }), '加護');
  assert.equal(Pe.giftBody(g), '名前や性質が分かる／だれから・いつ：女神から／使う条件・できないこと：1日3回／代償・弱点：目がかすむ');
  assert.equal(Pe.giftBody(g, '\n').split('\n').length, 4);
  assert.deepEqual(Pe.giftsOf({ gifts: [g, { kind: 'ギフト' }, { kind: 'スキル', name: ' ' }, null, { cost: '寿命' }] }), [g, { cost: '寿命' }]);
  assert.deepEqual(Pe.giftsOf({}), []);
  assert.deepEqual(Pe.giftsOf({ gifts: 'x' }), []);
  const p = proj({ entries: [C('A', {}, { gifts: [Object.assign({}, g, { kind: '固有魔法' })] }), C('B', {}, { gifts: [Object.assign({}, g, { kind: '固有魔法' }), Object.assign({}, g, { kind: '異能' })] })] });
  assert.deepEqual(Pe.giftKinds(p), ['ギフト', 'スキル', '生まれつきの力', '加護', '固有魔法', '異能']);
});

test('保存：ギフトを整える（文字でない値・壊れた印・空のもの）。書いた中身は残る', () => {
  const p = Store.normalize({ id: 'x', title: 't', entries: [
    { id: 'c1', type: 'character', name: 'ハルト', fields: { race: 'エルフ', nation: '日本' }, gifts: [
      { id: 'g1', name: '鑑定', kind: 'ギフト', effect: '分かる', extra: '<b>' },
      { id: 'g1', name: '収納', kind: 5, effect: { a: 1 }, from: null },
      { id: '"><img>', name: 12 }, 'x', null, ['a'],
      { id: 'g4', name: ' ', kind: 'ギフト' }, { id: 'g5', kind: 'スキル' },
    ] },
    { id: 'c2', type: 'character', name: '空', gifts: [{ kind: 'ギフト' }] },
    { id: 'c3', type: 'character', name: '変', gifts: { name: 'x' } },
  ] });
  const [a, b, c] = p.entries;
  assert.deepEqual(a.gifts.map((g) => g.name), ['鑑定', '収納', '12', '']);
  assert.equal(a.gifts[3].kind, 'スキル', '選んだ種類だけのものは残す');
  assert.equal(new Set(a.gifts.map((g) => g.id)).size, 4, '印はみな別');
  a.gifts.forEach((g) => { assert.match(g.id, /^[A-Za-z0-9_-]{1,80}$/); assert.deepEqual(Object.keys(g), ['id', 'name', 'kind', 'effect', 'from', 'rank', 'limit', 'cost']); Object.values(g).forEach((v) => assert.equal(typeof v, 'string')); });
  assert.equal(b.gifts, undefined);
  assert.equal(c.gifts, undefined);
  assert.deepEqual([a.fields.race, a.fields.nation], ['エルフ', '日本']);
  const again = Store.normalize(JSON.parse(JSON.stringify(p)));
  assert.deepEqual(again.entries[0].gifts, a.gifts, 'もう一度整えても変わらない');
});
