// 現実の地図（js/realmap.js・data/realmap.bin）の単体テスト
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');

globalThis.window = globalThis;
require('../js/mapengine.js');
require('../js/areas.js');
require('../js/realmap.js');
const NS = globalThis.Tsuzuri;
const R = NS.RealMap;
const E = NS.MapEngine;
const A = NS.Areas;
const packed = fs.readFileSync(path.join(__dirname, '../data/realmap.bin'));
R.open(new Uint8Array(zlib.gunzipSync(packed)));

const made = new Map();
const make = (id, o) => { const k = id + JSON.stringify(o || {}); if (!made.has(k)) made.set(k, R.make(id, o)); return made.get(k); };
/** 陸の上か（少しの海岸のずれは許す） */
const onLand = (m, H, x, y) => { for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (E.sampleH(H, m.gw, m.gh, m.cell, x + dx * m.cell, y + dy * m.cell) > 0) return true; return false; };

test('緯度と経度の線：現実の世界の地図は、はじめは出さない。どの地図でも、正しい所に引く', () => {
  assert.strictEqual(make('world').style.grid, 'none'); assert.strictEqual(make('c:JPN').style.grid, 'none');
  const K = R.KIT; let n = 0; const p = [0, 0]; const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg}：${a} ≈ ${b}`);
  R.list().forEach((o) => {
    const it = R.item(o.id); const v = K.windowOf(it, it.rings(), R.defaults(it)); if (v.world) return; n++;
    const m = { gw: v.gw, gh: v.gh, cell: 4, style: { grid: 'geo' }, real: { lon0: v.lon0, lat0: v.lat0, km: v.km, left: v.left, top: v.top, world: false } }; const M = K.mapper(v); const q = E.azimuthal(m); const g = E.graticule(m, null);
    // 地図を作るときと、同じ写し方
    for (const [x, y] of [[0.1, 0.1], [0.9, 0.2], [0.5, 0.5], [0.2, 0.9]]) { M.from(x * v.gw, y * v.gh, p); const a = q.to(p[0], p[1]); near(a[0], x * v.gw * 4, 0.01, o.name + ' 横'); near(a[1], y * v.gh * 4, 0.01, o.name + ' 縦'); }
    // 線の上の点は、どこも、その緯度・経度。縦と横の線が、少なくとも2本ずつ、多すぎない
    const count = (axis) => g.lines.filter((l) => l.axis === axis).length; ['lat', 'lon'].forEach((k) => assert.ok(count(k) >= 2 && count(k) <= 16, `${o.name} ${k} ${count(k)}本`));
    g.lines.concat(g.marks.map((l) => ({ axis: 'lat', v: l.v, runs: l.runs }))).forEach((l) => l.runs.forEach((r) => r.forEach(([x, y]) => { const b = q.from(x, y); const d = l.axis === 'lat' ? b[1] - l.v : (((b[0] - l.v + 540) % 360 + 360) % 360 - 180) * Math.cos(b[1] * Math.PI / 180); near(d, 0, 1e-6, `${o.name} ${l.axis} ${l.v}`); })));
  });
  assert.ok(n > 400, n + 'まい');
  // 小さな島の線はまっすぐに見え、広い地図の線は曲がって見える。南極大陸には、南極圏の線
  const bent = (id) => { const m = make(id); return E.graticule(m, E.mapGeo(m)); }; assert.ok(!bent('i:石垣島').bent); assert.ok(bent('a:eu').bent); assert.deepStrictEqual(bent('c:ATA').marks.map((l) => l.v), [-66.56]);
  // 東京（東経139.7度・北緯35.7度）の印は、東経140度の線のすぐ西、北緯35度の線のすぐ北
  const jp = make('c:JPN'); const n0 = jp.gw * jp.gh; const tokyo = jp.stamps.find((s) => s.name === '東京'); const [x, y] = E.azimuthal(jp).to(139.76, 35.68); assert.ok(Math.hypot(tokyo.x - x, tokyo.y - y) < 14, '東京の印と、線の計算'); assert.ok(E.azimuthal(jp).to(140, 35.68)[0] > tokyo.x && E.azimuthal(jp).to(139.76, 35)[1] > tokyo.y);
  // 前に「経緯線（世界地図）」を選んだ日本の地図でも、世界全体の線や距離にはしない
  const old = Object.assign({}, jp, { style: Object.assign({}, jp.style, { grid: 'latlon' }) }); assert.strictEqual(E.mapGeo(old), null); assert.ok(!E.isWorld(old) && !E.isWorld(jp) && E.isWorld(make('world')));
  // 範囲を切り出した地図でも、同じ所
  const on = Object.assign({}, jp, { style: Object.assign({}, jp.style, { grid: 'geo' }) }); const cut = { x0: tokyo.x - 160, y0: tokyo.y - 120, x1: tokyo.x + 160, y1: tokyo.y + 120 }; const { map: part, zoom } = E.regionMap(on, E.decodeHeights(jp.height, n0), E.decodeBiomes(jp.biome, n0), cut, { seed: 3 });
  assert.strictEqual(part.style.grid, 'geo'); const t = E.azimuthal(part).to(139.76, 35.68); near(t[0], (x - cut.x0) * zoom, 3, '切り出した地図の横'); near(t[1], (y - cut.y0) * zoom, 3, '切り出した地図の縦');
});

test('データを広げる自前の部品は、Node の zlib と同じ結果になる（古いブラウザ用）', () => {
  assert.ok(Buffer.from(R.inflate(new Uint8Array(packed))).equals(zlib.gunzipSync(packed)));
  assert.ok(packed.length < 1.4e6, 'データの大きさ：' + packed.length);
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
  Object.assign(all, { 'c:CPV': [[-23.6, 15.1], [-25.1, 17.05], [-22.8, 16.1], [-22.93, 16.75]], 'c:COM': [[43.35, -11.65], [44.4, -12.2], [43.75, -12.3]], 'c:STP': [[6.6, 0.2], [7.4, 1.62]], 'c:ATG': [[-61.8, 17.07], [-61.77, 17.62]], 'c:MDV': [[73.2, 6.9], [73.5, 4.18], [73.15, -0.62]], 'c:TUV': [[176.13, -5.68], [179.2, -8.51]], 'c:MHL': [[171.2, 7.1], [165.55, 11.63], [168.73, 4.59]], 'c:COK': [[-159.78, -21.23], [-157.93, -21.92], [-159.78, -18.86]], 'c:TON': [[-175.2, -21.15], [-173.99, -18.63], [-175.03, -19.67]], 'c:FSM': [[138.13, 9.53], [158.22, 6.88], [163, 5.32]], 'i:ガラパゴス諸島': [[-91.1, -0.8], [-89.42, -0.85], [-90.75, 0.58]] }); // 小さな島国と、はなれた島の国
  Object.entries(all).forEach(([id, pts]) => { const it = R.item(id); const v = R._t.windowOf(it, it.rings(), {}); const M = R._t.mapper(v); const q = [0, 0]; pts.forEach(([x, y]) => { M.to(x, y, q); assert.ok(q[0] > 4 && q[1] > 4 && q[0] < v.gw - 4 && q[1] < v.gh - 4, `${it.name} の地図の外：${x},${y}`); }); });
});

test('地図の枠：選んだ国や地方の島が、枠の線で切れない（日本の択捉島など）', () => {
  const T = R._t; const D = T.data(); const q = [0, 0];
  // 日本：東の端（択捉島 東経148.9度）・北の端（北緯45.55度）・西の端（与那国島）・南の端（沖ノ鳥島は小さすぎるので、火山列島）が、余白をあけて入る
  const jp = R.item('c:JPN'); const v = T.windowOf(jp, jp.rings(), {}); const M = T.mapper(v);
  [[148.85, 45.35], [146.9, 44.45], [142.0, 45.5], [123.0, 24.45], [141.3, 24.8]].forEach(([x, y]) => { M.to(x, y, q); assert.ok(q[0] > 6 && q[1] > 6 && q[0] < v.gw - 6 && q[1] < v.gh - 6, `日本の地図の端に近い：${x},${y} → ${q.map(Math.round)} / ${v.gw}×${v.gh}`); });
  // どの地図でも：その国や地方の島で、枠の内と外の両方にまたがる物がない（大きな陸の一部だけを見せる地図と、点にもならない島はのぞく）
  const cut = []; let n = 0;
  R.list().forEach((it) => {
    if (it.kind === 'world') return; n++; const rings = it.rings(); const w = T.windowOf(it, rings, {}); const m = T.mapper(w); let main = true;
    for (const [i, k] of rings.slice().sort((a, b) => T.info(b[0], b[1]).area - T.info(a[0], a[1]).area)) {
      const f = T.info(i, k); if (f.hole || w.near((f.box[0] + f.box[2]) / 2, (f.box[1] + f.box[3]) / 2) < 0.2) continue; let inn = 0; let out = 0;
      T.points(i, k, (x, y) => { m.to(x, y, q); if (q[0] > 0 && q[1] > 0 && q[0] < w.gw && q[1] < w.gh) inn++; else out++; });
      if (!inn) continue; if (main && out) return; main = false;
      if (out && f.area > 3 * w.km * w.km) cut.push(`${it.name}：${Math.round(f.area)}km²（${f.box.map((z) => z.toFixed(1))}）`);
    }
  });
  assert.ok(n > 400 && D); assert.deepStrictEqual(cut, []);
});

test('外国の小さな島：広さが資料の数字に近く、名前が出る。陸の輪の中に、にせの陸の輪が無い', () => {
  const D = R._t.data(); const inside = (r, x, y) => { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) if ((r[i][1] > y) !== (r[j][1] > y) && x < (r[j][0] - r[i][0]) * (y - r[i][1]) / (r[j][1] - r[i][1]) + r[i][0]) c = !c; return c; };
  const at = (lon, lat) => { let best = null; D.shapes.forEach((s, i) => D.rings[i].forEach((_, k) => { const q = R._t.info(i, k); if (q.hole || lon < q.box[0] - 0.01 || lon > q.box[2] + 0.01 || lat < q.box[1] - 0.01 || lat > q.box[3] + 0.01) return; if (!best || q.area < best) best = q.area; })); return best; };
  // 広さ（km²）は、ウィキペディアの島の一覧の表から
  const known = { ライアテア島: [-151.44, -16.82, 167.7], モーレア島: [-149.83, -17.53, 134], タハア島: [-151.49, -16.62, 90.2], ゴゾ島: [14.25, 36.05, 67], カホオラウェ島: [-156.61, 20.55, 115.5], サイパン島: [145.75, 15.19, 115.38], テニアン島: [145.63, 15, 101.01], ロタ島: [145.2, 14.15, 85.39], ポンペイ島: [158.22, 6.88, 330], マン島: [-4.5, 54.23, 572], アティウ島: [-158.11, -19.99, 26.9], カオ島: [-175.03, -19.67, 11.6], トーシンエ島: [10.62, 55.03, 70] };
  Object.entries(known).forEach(([n, [lon, lat, km2]]) => { const a = at(lon, lat); assert.ok(a > km2 * 0.86 && a < km2 * 1.12, `${n} の面積 ${a && a.toFixed(1)} / ${km2}`); });
  // 陸の輪の中の、もう1つの陸の輪は、地図では「池」に見えてしまう
  D.shapes.forEach((s, i) => { const L = D.rings[i].map((_, k) => ({ q: R._t.info(i, k), k })).filter((o) => !o.q.hole).sort((a, b) => b.q.area - a.q.area); const pts = L.map((o) => { const p = []; R._t.points(i, o.k, (x, y) => p.push([x, y])); return p; }); L.forEach((o, n) => { for (let m = 0; m < n; m++) { const b = L[m].q.box; const c = o.q.box; if (c[0] < b[0] || c[2] > b[2] || c[1] < b[1] || c[3] > b[3]) continue; const p = pts[n]; if ([0, p.length >> 2, p.length >> 1, (p.length * 3) >> 2].every((v) => inside(pts[m], ...p[v])) && !D.rings[i].some((_, k) => { const h = R._t.info(i, k); return h.hole && c[0] >= h.box[0] && c[2] <= h.box[2] && c[1] >= h.box[1] && c[3] <= h.box[3]; })) assert.fail(`${s.n} の陸の中に、陸の輪：${c.map((v) => v.toFixed(2))}`); } }); });
  const names = (id) => { const m = make(id); return new Set([...m.stamps.map((s) => s.name), ...m.labels.map((l) => l.text)].filter(Boolean)); };
  const want = { 'c:SYC': ['マヘ島', 'プララン島', 'ラ・ディーグ島'], 'c:MDV': ['マレ', 'アッドゥ環礁', 'アリ環礁'], 'c:MHL': ['マジュロ', 'ビキニ環礁', 'クェゼリン環礁', 'ジャルート環礁'], 'c:TUV': ['フナフティ', 'ナヌメア環礁', 'ヴァイツプ島'], 'c:COK': ['ラロトンガ島', 'マンガイア島', 'アイツタキ島'], 'c:WSM': ['サバイイ島', 'ウポル島', 'アピア'], 'c:BHS': ['ナッソー', 'アンドロス島', 'エルーセラ島', 'ロング島'], 'c:TON': ['トンガタプ島', 'ヴァヴァウ島', 'カオ島'], 'c:VGB': ['ロードタウン'], 'c:NRU': ['ヤレン'], 'c:ZAF': ['ポート・エリザベス'], 'i:ガラパゴス諸島': ['イサベラ島', 'サンタ・クルス島', 'サン・クリストバル島'] };
  Object.entries(want).forEach(([id, l]) => { const n = names(id); l.forEach((x) => assert.ok(n.has(x), `${R.item(id).name} に「${x}」がない（${[...n].join('・')}）`)); });
});

test('地面の種類：砂漠の国に森が無く、草地や畑の国が砂漠になっていない。暖かい島に氷が無い', () => {
  const share = (id) => { const m = make(id, { around: false }); const B = E.decodeBiomes(m.biome, m.gw * m.gh); const H = E.decodeHeights(m.height, m.gw * m.gh); const k = new Array(10).fill(0); let t = 0; H.forEach((h, i) => { if (h > 0) { k[B[i]]++; t++; } }); return k.map((v) => v / t); };
  // 0 草地・1 森・2 砂漠・4 雪・5 密林・6 乾いた草原
  const qat = share('c:QAT'); assert.ok(qat[2] > 0.95 && qat[1] + qat[5] < 0.02, 'カタール ' + qat.map((v) => v.toFixed(2)));
  for (const id of ['c:CYP', 'c:ESP', 'c:PRT', 'c:SEN', 'c:ITA', 'c:GRC']) { const s = share(id); assert.ok(s[2] < 0.03, `${R.item(id).name} の砂漠 ${s[2].toFixed(2)}`); }
  // 日本の森林率は 67%（林野庁）。山がちな島は森、平らな島は畑や草地に
  const wood = (id) => { const s = share(id); return s[1] + s[5]; };
  for (const [id, lo, hi] of [['c:JPN', 0.55, 0.78], ['p:20', 0.65, 0.88], ['p:39', 0.65, 0.9], ['i:西表島', 0.7, 0.95], ['i:奄美大島', 0.5, 0.9], ['i:対馬', 0.45, 0.95], ['i:宮古島', 0, 0.3], ['i:キクラデス諸島', 0, 0.15]]) { const w = wood(id); assert.ok(w > lo && w < hi, `${R.item(id).name} の森 ${w.toFixed(2)}`); }
  const cpv = share('c:CPV'); assert.ok(cpv[1] + cpv[5] < 0.12, 'カーボベルデの森 ' + cpv.map((v) => v.toFixed(2)));
  const fro = share('c:FRO'); assert.ok(fro[4] < 0.02, 'フェロー諸島の氷 ' + fro[4].toFixed(2)); const isl = share('c:ISL'); assert.ok(isl[4] > 0.05 && isl[4] < 0.3, 'アイスランドの氷 ' + isl[4].toFixed(2));
});

test('島の形をなめらかに間引いても、広さは変わらない（南の海でも、北の海でも）', async () => {
  const I = await import('../tools/realmap/isles.mjs'); const T = await import('../tools/realmap/topo.mjs');
  for (const lat of [0, 27, 55, 70, -52]) for (const km of [0.8, 4, 20]) { // 半径
    const r = []; const kx = Math.cos(lat * Math.PI / 180); for (let i = 0; i <= 240; i++) { const a = i / 240 * Math.PI * 2; const d = km / 111.2 * (1 + 0.12 * Math.sin(a * 5) + 0.05 * Math.sin(a * 13)); r.push([20 + Math.cos(a) * d / kx, lat + Math.sin(a) * d]); } r[240] = r[0].slice();
    const s = I.thin(r, 0.05); const k = T.ringArea(s) / T.ringArea(r); assert.ok(s.length < r.length && s.length > 7, `点の数 ${s.length}`); assert.ok(k > 0.9 && k < 1.06, `緯度${lat}・半径${km}km：${k.toFixed(3)}`);
  }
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

test('日本の市区町村：都道府県の地図に、となりの県の町をまぜずに入る。位置の表に、書きまちがいがない', () => {
  const towns = (id) => make(id, {}).stamps.filter((s) => s.gen === 'town').map((s) => s.name); const g = towns('p:10'); ['前橋', '高崎', '伊勢崎', '館林', '渋川', '草津'].forEach((n) => assert.ok(g.includes(n), '群馬県：' + n)); ['深谷', '足利', '佐野'].forEach((n) => assert.ok(!g.includes(n), '群馬県に、' + n));
  const t = towns('p:13'); ['東京', '新宿区', '渋谷区', '八王子', '府中'].forEach((n) => assert.ok(t.includes(n), '東京都：' + n)); ['多摩区', '中原区', '高津区'].forEach((n) => assert.ok(!t.includes(n), '東京都に、川崎市の' + n)); assert.ok(towns('p:01').includes('帯広'), '北海道：帯広'); assert.ok(towns('p:47').includes('石垣'), '沖縄県：石垣');
  const D = R._t.data(); assert.ok(D.more.length > 1500, '市区町村 ' + D.more.length); const seen = new Map(D.places.map(([n, lo, la]) => [Math.round(lo * 100) + ',' + Math.round(la * 100), n])); D.more.forEach(([n, lo, la]) => { const k = Math.round(lo * 100) + ',' + Math.round(la * 100); assert.ok(!seen.has(k), n + ' と ' + seen.get(k) + ' が同じ所'); seen.set(k, n); });
  D.more.forEach(([n, lo, la, rank, , , , code]) => { assert.ok(/^[一-龠々ヶケノぁ-んァ-ヴー]+$/.test(n) && n.length < 8, '名前 ' + n); assert.ok(lo > 122.9 && lo < 146 && la > 24 && la < 45.6 && rank >= 10 && /^(0[1-9]|[1-3]\d|4[0-7])$/.test(code), n + ' ' + lo + ' ' + la); });
  // どの町も、自分の県の中か、県境のすぐそばにある
  const at = (lo, la) => (D.shapes[R._t.shapeAt(lo, la)] || {}).c; const off = D.more.filter(([, lo, la, , , , , code]) => ![0, 0.02, 0.04].some((d) => [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]].some(([a, b]) => at(lo + a * d, la + b * d) === 'J' + code))).map((q) => q[7] + q[0]); assert.deepStrictEqual(off, ['30北山']); // 北山村は、三重県と奈良県にかこまれた、和歌山県の飛び地（もとの地図データには、この飛び地の形が無い）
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
  const clean = (m) => { const c = JSON.parse(JSON.stringify(m)); delete c.id; delete c.createdAt; delete c.updatedAt; const strip = (l) => l.forEach((o) => { delete o.id; delete o.into; delete o.from; delete o.nameLabel; delete o.group; }); strip(c.stamps); strip(c.lines); strip(c.areas); strip(c.labels); c.real.own = Object.values(c.real.own).map((o) => o.join('|')).sort(); return JSON.stringify(c); }; // 控え（own）は id で引くので、中身だけを比べる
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

test('国の色の帯は、国境の線とぴったり重なる（はみ出し・すき間・ぎざぎざが無い）', () => {
  /** 点から、輪の線までの、いちばん近い長さ（地図の点＝画面の点） */
  const segD = (p, a, b) => { const vx = b[0] - a[0]; const vy = b[1] - a[1]; const L = vx * vx + vy * vy; const t = L ? Math.max(0, Math.min(1, ((p[0] - a[0]) * vx + (p[1] - a[1]) * vy) / L)) : 0; return Math.hypot(p[0] - a[0] - t * vx, p[1] - a[1] - t * vy); };
  const nearOf = (rings, cell) => { const K = cell * 4; const G = new Map();
    rings.forEach((r) => { for (let i = 0; i < r.length; i++) { const a = r[i]; const b = r[(i + 1) % r.length];
      const x0 = Math.floor(Math.min(a[0], b[0]) / K); const x1 = Math.floor(Math.max(a[0], b[0]) / K); const y0 = Math.floor(Math.min(a[1], b[1]) / K); const y1 = Math.floor(Math.max(a[1], b[1]) / K);
      if ((x1 - x0) + (y1 - y0) > 40) continue;
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const k = x + ',' + y; if (!G.has(k)) G.set(k, []); G.get(k).push([a, b]); } } });
    return (p) => { let best = Infinity; const cx = Math.floor(p[0] / K); const cy = Math.floor(p[1] / K);
      for (let r = 0; r < 5 && !(best < r * K); r++) for (let y = cy - r; y <= cy + r; y++) for (let x = cx - r; x <= cx + r; x++) {
        if (r && Math.max(Math.abs(x - cx), Math.abs(y - cy)) !== r) continue;
        const l = G.get(x + ',' + y); if (l) for (const [a, b] of l) { const d = segD(p, a, b); if (d < best) best = d; } }
      return best; }; };
  ['world', 'c:DZA', 'c:JPN'].forEach((id) => {
    const m = make(id); const own = (m.real && m.real.own) || {}; const keyOf = (o) => (own[o.id] ? own[o.id][0] : o._k) || '';
    const rings = new Map();
    m.areas.forEach((ar) => { const c = keyOf(ar).slice(1); if (!c) return; if (!rings.has(c)) rings.set(c, []); A.ringsOf(ar).forEach((r) => rings.get(c).push(r)); });
    const fn = new Map(); const look = (c) => { if (!fn.has(c)) fn.set(c, rings.has(c) ? nearOf(rings.get(c), m.cell) : null); return fn.get(c); };
    const d = []; const E0 = m.cell; // 地図のふちの内がわ1マスは、切り落とす所なので見ない
    m.lines.filter((l) => l.kind === 'border' && keyOf(l)).forEach((ln) => {
      const codes = keyOf(ln).slice(1).split(','); if (codes.length !== 2) return;
      const f = codes.map(look); if (!f[0] || !f[1]) return;
      ln.points.forEach((p) => { if (p[0] < E0 || p[1] < E0 || p[0] > m.gw * m.cell - E0 || p[1] > m.gh * m.cell - E0) return; f.forEach((g) => { const v = g(p); if (isFinite(v)) d.push(v); }); });
    });
    assert.ok(d.length > 100, id + ' 国境の点 ' + d.length);
    const sorted = d.slice().sort((a, b) => a - b);
    const mid = sorted[Math.floor(sorted.length / 2)];
    const far = d.filter((v) => v > 4).length / d.length; // 1マス（4点）より離れている割合
    assert.ok(mid <= 0.5, id + ' 国境の線と帯のふちの、ふつうの開き ' + mid.toFixed(2) + '点');
    assert.ok(far <= 0.02, id + ' 1マスより離れている所 ' + (100 * far).toFixed(1) + '%');
  });
  // 国の中にある別の国（南アフリカの中のレソト）は、くりぬく
  const za = make('c:ZAF'); const own = (za.real && za.real.own) || {}; const keyOf = (o) => (own[o.id] ? own[o.id][0] : o._k) || '';
  const q = E.azimuthal(za).to(28.23, -29.47); // レソトの首都マセル
  const inOf = (code) => za.areas.filter((ar) => keyOf(ar).slice(1) === code).some((ar) => { const rs = A.ringsOf(ar); return A.inRing(q[0], q[1], rs[0]) && !rs.slice(1).some((h) => A.inRing(q[0], q[1], h)); });
  assert.ok(inOf('LSO'), 'レソトの中はレソトの色');
  assert.ok(!inOf('ZAF'), 'レソトの中は、南アフリカの色にしない');
});
