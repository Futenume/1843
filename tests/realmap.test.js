// 現実の地図（js/realmap.js・data/realmap.bin）の単体テスト
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');

globalThis.window = globalThis;
require('../js/mapengine.js');
require('../js/realmap.js');
const NS = globalThis.Tsuzuri;
const R = NS.RealMap;
const E = NS.MapEngine;
const packed = fs.readFileSync(path.join(__dirname, '../data/realmap.bin'));
R.open(new Uint8Array(zlib.gunzipSync(packed)));

const made = new Map();
const make = (id, o) => { const k = id + JSON.stringify(o || {}); if (!made.has(k)) made.set(k, R.make(id, o)); return made.get(k); };
/** 陸の上か（少しの海岸のずれは許す） */
const onLand = (m, H, x, y) => { for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (E.sampleH(H, m.gw, m.gh, m.cell, x + dx * m.cell, y + dy * m.cell) > 0) return true; return false; };

test('データを広げる自前の部品は、Node の zlib と同じ結果になる（古いブラウザ用）', () => {
  assert.ok(Buffer.from(R.inflate(new Uint8Array(packed))).equals(zlib.gunzipSync(packed)));
  assert.ok(packed.length < 1.3e6, 'データの大きさ：' + packed.length);
});

test('目録：選べる場所がそろっていて、名前・読み・番号に重なりや抜けがない', () => {
  const all = R.list();
  assert.strictEqual(new Set(all.map((o) => o.id)).size, all.length);
  all.forEach((o) => { assert.ok(o.name, o.id); if (!o.kana) { assert.match(o.name, /^[ァ-ヶー・ぁ-ん]+$/, o.name + ' に読みがない'); return; } assert.ok(R.GROUPS.some(([g]) => g === o.g), o.id + ' のまとまり'); assert.match(o.kana, /^[ぁ-んー・（）\s]+$/, o.name + ' の読み：' + o.kana); });
  const n = (g) => R.list(g).length;
  assert.strictEqual(R.list('jp').filter((o) => o.kind === 'pref').length, 47);
  assert.strictEqual(R.list('jp').filter((o) => o.kind === 'jregion').length, 7);
  assert.ok(n('world') >= 20 && n('as') >= 45 && n('eu') >= 45 && n('af') >= 54 && n('na') >= 30 && n('sa') >= 12 && n('oc') >= 14 && n('ji') >= 30 && n('wi') >= 50, R.GROUPS.map(([g]) => g + n(g)).join(' '));
  R.GROUPS.forEach(([g]) => assert.strictEqual(new Set(R.list(g).map((o) => o.name)).size, n(g), g + ' に同じ名前'));
});

test('さがす：名前・読み・別の言い方・町の名前から見つかる', () => {
  const first = (q) => (R.search(q)[0] || {}).name;
  for (const [q, want] of [['日本', '日本'], ['にほん', '日本'], ['フランス', 'フランス'], ['ふらんす', 'フランス'], ['ほっかいどう', '北海道'], ['東京', '東京都'], ['英国', 'イギリス'], ['米国', 'アメリカ'], ['ドイツ', 'ドイツ'], ['欧州', 'ヨーロッパ'], ['佐渡', '佐渡島'], ['ハワイ島', 'ハワイ島'], ['せかい', '世界'], ['グリーンランド', 'グリーンランド'], ['南極', '南極大陸']]) assert.strictEqual(first(q), want, q);
  assert.deepStrictEqual(R.search('ぬるぽ'), []);
  assert.deepStrictEqual(R.search(''), []);
  const town = (q) => (R.byTown(q)[0] || { item: {} }).item.name;
  for (const [q, want] of [['ロンドン', 'イギリス'], ['パリ', 'フランス'], ['横浜', '神奈川県'], ['札幌', '北海道'], ['ニューヨーク', 'アメリカ'], ['ヴェネツィア', 'イタリア'], ['那覇', '沖縄県'], ['シドニー', 'オーストラリア']]) assert.strictEqual(town(q), want, q);
  assert.deepStrictEqual(R.byTown('ろ'), []);
});

test('島：それぞれの島の形が、その島のある場所にある', () => {
  const where = { 佐渡島: [138.4, 38.0], 淡路島: [134.8, 34.4], 対馬: [129.3, 34.4], 屋久島: [130.5, 30.3], 小豆島: [134.3, 34.5], 沖縄本島: [128.0, 26.5], 石垣島: [124.2, 24.4], 本州: [138, 36], 四国: [133.5, 33.7], 九州: [131, 32.7], 択捉島: [147.8, 45.0], 八丈島: [139.8, 33.1], シチリア島: [14.1, 37.5], クレタ島: [24.9, 35.2], キプロス島: [33.2, 35.0], ジャワ島: [110, -7.3], バリ島: [115.1, -8.4], ボルネオ島: [114, 0.9], マダガスカル島: [46.7, -19.4], イースター島: [-109.35, -27.1], ハワイ島: [-155.5, 19.6], オアフ島: [-158, 21.5], タスマニア島: [146.6, -42], 済州島: [126.6, 33.4], キューバ島: [-79, 21.9], グレートブリテン島: [-2.5, 54], 'アイルランド島': [-8, 53.3] };
  Object.entries(where).forEach(([n, [lon, lat]]) => {
    const it = R.item('i:' + n); assert.ok(it, n);
    const s = R.sketch(it.id, { around: false }); const v = R._t.windowOf(it, it.rings(), {}); const p = [0, 0]; R._t.mapper(v).to(lon, lat, p);
    assert.ok(p[0] > 0 && p[1] > 0 && p[0] < s.w && p[1] < s.h, `${n}：(${p.map(Math.round)}) が ${s.w}×${s.h} の外`);
  });
  R.list().filter((o) => o.kind === 'isle').forEach((o) => assert.ok(o.rings().length > 0, o.name));
});

test('日本の小さな島：県・大きさ・形が正しく、諸島の地図には全部の島が入る', () => {
  const D = R._t.data(); const pref = (lon, lat) => { let best = null; D.shapes.forEach((s, i) => { if (!/^J\d/.test(s.c)) return; D.rings[i].forEach((_, k) => { const q = R._t.info(i, k); if (q.hole || lon < q.box[0] - 0.01 || lon > q.box[2] + 0.01 || lat < q.box[1] - 0.01 || lat > q.box[3] + 0.01) return; if (!best || q.area < best.a) best = { a: q.area, n: s.n }; }); }); return best; };
  // もとの Natural Earth では、奄美群島が沖縄県に入っているなど、となりの県になっている島がある（tools/realmap/japan.mjs の ISLE_PREF で直す）
  const at = { 奄美大島: [129.35, 28.3, '鹿児島県', 712], 徳之島: [128.95, 27.8, '鹿児島県', 248], 沖永良部島: [128.6, 27.37, '鹿児島県', 94], 伊豆大島: [139.4, 34.73, '東京都', 91], 八丈島: [139.79, 33.11, '東京都', 69], 父島: [142.2, 27.08, '東京都', 24], 利尻島: [141.24, 45.18, '北海道', 182], 佐渡島: [138.4, 38.0, '新潟県', 855], 屋久島: [130.52, 30.34, '鹿児島県', 504], 小豆島: [134.3, 34.51, '香川県', 153], 隠岐島後: [133.28, 36.25, '島根県', 242], 久米島: [126.78, 26.35, '沖縄県', 59], 宮古島: [125.3, 24.78, '沖縄県', 159], 直島: [133.99, 34.46, '香川県', 8] };
  Object.entries(at).forEach(([n, [lon, lat, p, km2]]) => { const q = pref(lon, lat); assert.ok(q, n + ' が無い'); assert.strictEqual(q.n, p, n + ' の都道府県'); assert.ok(q.a > km2 * 0.85 && q.a < km2 * (km2 < 15 ? 1.45 : 1.3), `${n} の面積 ${q.a.toFixed(1)} / ${km2}`); });
  const all = { 'i:伊豆諸島': [[139.4, 34.73], [139.79, 33.11], [139.77, 32.46]], 'i:小笠原諸島': [[142.2, 27.08], [142.15, 26.66]], 'i:先島諸島': [[125.3, 24.78], [124.2, 24.4], [123.0, 24.46]], 'i:五島列島': [[128.75, 32.68], [129.09, 32.96]], 'i:隠岐諸島': [[133.28, 36.25], [133.02, 36.02]] };
  Object.assign(all, { 'c:CPV': [[-23.6, 15.1], [-25.1, 17.05], [-22.8, 16.1], [-22.93, 16.75]], 'c:COM': [[43.35, -11.65], [44.4, -12.2], [43.75, -12.3]], 'c:STP': [[6.6, 0.2], [7.4, 1.62]], 'c:ATG': [[-61.8, 17.07], [-61.77, 17.62]] }); // 小さな島国
  Object.entries(all).forEach(([id, pts]) => { const it = R.item(id); const v = R._t.windowOf(it, it.rings(), {}); const M = R._t.mapper(v); const q = [0, 0]; pts.forEach(([x, y]) => { M.to(x, y, q); assert.ok(q[0] > 4 && q[1] > 4 && q[0] < v.gw - 4 && q[1] < v.gh - 4, `${it.name} の地図の外：${x},${y}`); }); });
});

test('どの場所も、地図の範囲と見本を出せる（形が枠の中に大きく入る）', () => {
  const t0 = Date.now(); let n = 0;
  R.list().forEach((o, i) => {
    const v = R._t.windowOf(o, o.rings(), {});
    assert.ok(v.gw >= 100 && v.gh >= 100 && v.gw * v.gh <= 97000 && v.gw <= 430 && v.gh <= 430 && v.km > 0, `${o.name} ${v.gw}×${v.gh}`);
    assert.ok(v.gw / v.gh < 2.05 && v.gw / v.gh > 0.6, o.name + ' の縦横');
    if (i % 4 && o.kind !== 'area' && o.kind !== 'part') return;
    const s = R.sketch(o.id); n++;
    const mine = s.rings.filter((r) => r.t); assert.ok(mine.length, o.name + ' の形');
    const inside = mine.some((r) => { if (!r.c) return true; for (let k = 0; k < r.c.length; k += 2) if (r.c[k] > 0 && r.c[k] < s.w && r.c[k + 1] > 0 && r.c[k + 1] < s.h) return true; return false; });
    assert.ok(inside, o.name + ' が枠の外');
    s.rings.forEach((r) => { if (r.c) for (const q of r.c) assert.ok(Number.isFinite(q), o.name); });
  });
  assert.ok(n > 80 && Date.now() - t0 < 60000);
});

test('地図を作る：大きさ・町・名前・線が正しく、重すぎない', () => {
  for (const id of ['c:JPN', 'world', 'c:FRA', 'p:20', 'p:01', 'c:CHE', 'i:佐渡島', 'c:ATA', 'c:SGP', 'c:FJI', 'a:eu']) {
    const m = make(id); const H = E.decodeHeights(m.height, m.gw * m.gh); const W = m.gw * m.cell; const Hp = m.gh * m.cell; const it = R.item(id);
    assert.strictEqual(m.real.id, id); assert.strictEqual(m.name, it.name); assert.strictEqual(m.gw * m.gh, E.decodeBiomes(m.biome, m.gw * m.gh).length);
    let land = 0; H.forEach((h) => { assert.ok(Number.isFinite(h)); if (h > 0) land++; });
    assert.ok(land / H.length > 0.02 && land / H.length < 0.999, `${it.name} の陸 ${land / H.length}`);
    assert.ok(m.stamps.length < 11000, `${it.name} の素材 ${m.stamps.length}`);
    assert.ok(JSON.stringify(m).length < 1.35e6, `${it.name} の大きさ ${JSON.stringify(m).length}`);
    const ids = [...m.stamps, ...m.lines, ...m.areas, ...m.labels].map((o) => o.id); assert.strictEqual(new Set(ids).size, ids.length, it.name + ' の番号の重なり');
    m.stamps.forEach((s) => { assert.ok(s.x >= 0 && s.y >= 0 && s.x <= W && s.y <= Hp && s.s > 0, it.name + ' の素材の位置'); if (s.name && /^sym-(capital|city|town)/.test(s.a)) assert.ok(onLand(m, H, s.x, s.y), `${it.name}：${s.name} が海の上`); });
    m.labels.forEach((l) => { assert.ok(l.text && l.x > 0 && l.y > 0 && l.x < W && l.y < Hp, `${it.name} の文字 ${l.text}`); E.labelGlyphs(l).forEach(([x, y]) => assert.ok(x > 4 && y > 4 && x < W - 4 && y < Hp - 4, `${it.name}：「${l.text}」が枠にかかる`)); });
    m.lines.forEach((l) => { assert.ok(l.points.length >= 2); l.points.forEach(([x, y]) => assert.ok(Number.isFinite(x) && Number.isFinite(y))); });
    m.areas.forEach((a) => { assert.ok(a.name && a.points.length >= 3 && /^#[0-9a-f]{6}$/i.test(a.color), it.name + ' の領域'); });
  }
});

test('地図の中身：よく知られた町・国・海・川が入り、いらない名前は入らない', () => {
  const names = (m) => new Set([...m.stamps.map((s) => s.name), ...m.labels.map((l) => l.text), ...m.lines.map((l) => l.name)].filter(Boolean));
  const has = (id, list, not) => { const n = names(make(id)); list.forEach((x) => assert.ok(n.has(x), `${R.item(id).name} に「${x}」がない`)); (not || []).forEach((x) => assert.ok(!n.has(x), `${R.item(id).name} に「${x}」がある`)); };
  has('c:JPN', ['東京', '大阪', '札幌', '福岡', '日本海', '太平洋', '本州', '北海道', '九州', '四国'], ['日本']);
  has('world', ['太平洋', '大西洋', 'インド洋', '日本', '中国', 'アメリカ', 'ブラジル', '東京', 'ロンドン'], ['世界']);
  has('c:FRA', ['パリ', 'マルセイユ', 'スペイン', 'ドイツ', 'アルプス山脈'], ['フランス']);
  has('p:01', ['札幌', '函館', '旭川', '太平洋'], ['北海道']);
  has('c:CHE', ['ベルン', 'チューリッヒ', 'イタリア', 'アルプス山脈'], ['スイス']);
  has('c:SGP', [], ['マレー半島']);
  // 日本の県や島の地図：南の海は「太平洋」。大きな島の名前や、出ていない小さな島の名前を、陸の途中に書かない。「日本」も書かない
  has('p:22', ['静岡', '太平洋'], ['フィリピン海', '本州', '日本']); has('p:47', ['那覇', '太平洋'], ['フィリピン海', '日本']); has('p:32', ['松江', '日本海'], ['本州', '日本']);
  has('r:cb', ['名古屋', '太平洋'], ['フィリピン海', '本州']); has('p:40', ['福岡'], ['九州']); has('i:北方四島', ['太平洋', 'オホーツク海', '国後島', '択捉島', '色丹島'], ['日本']);
  has('i:伊豆諸島', ['伊豆大島', '三宅島', '八丈島', '青ヶ島'], ['フィリピン海']); has('i:小笠原諸島', ['父島', '母島'], ['フィリピン海', '日本']); has('c:JPN', ['フィリピン海']);
  assert.strictEqual(make('c:JPN').stamps.find((s) => s.name === '東京').a, 'sym-capital');
});

test('入れるものを選べる：形だけ・その形だけ・都道府県', () => {
  const plain = make('c:ITA', { borders: false, towns: false, names: false });
  assert.strictEqual(plain.labels.length, 0); assert.strictEqual(plain.areas.length, 0); assert.ok(!plain.stamps.some((s) => s.name)); assert.ok(!plain.lines.some((l) => l.kind === 'border')); assert.ok(plain.lines.some((l) => l.kind === 'river'));
  const alone = make('c:ITA', { around: false }); const all = make('c:ITA'); const land = (m) => E.decodeHeights(m.height, m.gw * m.gh).reduce((n, h) => n + (h > 0 ? 1 : 0), 0);
  assert.ok(land(alone) < land(all) * 0.75 && land(alone) > land(all) * 0.2, `${land(alone)} / ${land(all)}`);
  assert.ok(!alone.areas.some((a) => a.name !== 'イタリア'), alone.areas.map((a) => a.name).join());
  assert.ok(!make('c:ITA', { rivers: false }).lines.some((l) => l.kind === 'river' || l.kind === 'stream'));
  const prefs = make('c:JPN', { prefs: true }); const groups = new Set(prefs.areas.map((a) => a.name));
  assert.ok(groups.size >= 47, '都道府県の数：' + groups.size);
  assert.ok(prefs.lines.filter((l) => l.kind === 'border').length > 40);
  assert.ok(!make('c:JPN').areas.some((a) => a.name === '長野県'));
});

test('同じ場所からは、いつも同じ地図ができる。少しずつ作っても同じ', async () => {
  const clean = (m) => { const c = JSON.parse(JSON.stringify(m)); delete c.id; delete c.createdAt; delete c.updatedAt; const strip = (l) => l.forEach((o) => { delete o.id; delete o.into; delete o.from; delete o.nameLabel; delete o.group; }); strip(c.stamps); strip(c.lines); strip(c.areas); strip(c.labels); return JSON.stringify(c); };
  const a = clean(R.make('p:26')); assert.strictEqual(clean(R.make('p:26')), a);
  const said = []; const m = await R.makeSoftly('p:26', {}, { wait: async () => {}, say: (w, f) => { said.push(w); assert.ok(f >= 0 && f <= 1); } });
  assert.strictEqual(clean(m), a); assert.ok(said.length >= 5 && said.every((w) => /^[ぁ-んァ-ヶ一-龠々]+$/.test(w)), said.join());
  let n = 0; assert.strictEqual(await R.makeSoftly('p:26', {}, { wait: async () => {}, stop: () => ++n > 2 }), null);
  assert.throws(() => R.make('c:なし'));
});

test('木を間引く部品は、少ない地図をそのまま返し、多い地図は 7,000 本までにする', () => {
  const B = new Uint8Array(100 * 100).fill(1); const mk = (n) => Array.from({ length: n }, (_, i) => ({ a: 'tree-pine', x: (i * 7.3) % 399, y: (i * 3.1) % 399 })).concat([{ a: 'mountain-1', x: 5, y: 5 }, { a: 'sym-town', x: 9, y: 9, name: '町' }]);
  const few = mk(500); assert.strictEqual(E.thinTrees(few, 100, 4, B, 1, 1), few);
  const many = E.thinTrees(mk(12000), 100, 4, B, 1, 1); assert.strictEqual(many.filter((s) => s.a === 'tree-pine').length, 7000); assert.ok(many.some((s) => s.a === 'mountain-1') && many.some((s) => s.name === '町'));
});
