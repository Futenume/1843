/*
 * 「現実の世界」の地図の拡大（js/realzoom.js）の点検。画面は使わない。
 *   ・拡大すると、町や川がふえる。もとの地図の町は、かならず残る
 *   ・同じ所は、いつも同じに見える（となりの紙・もう一度作った紙）
 *   ・本人が変えた所（国境・名前・地形・消した物）は、もとのデータで上書きされない
 *   ・拡大したまま直したことが、もとの地図に残る
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

globalThis.window = globalThis; globalThis.Tsuzuri = globalThis.Tsuzuri || {};
const JS = path.join(__dirname, '..', 'js');
['mapengine', 'areas', 'realmap', 'realzoom'].forEach((f) => require(path.join(JS, f + '.js')));
const NS = globalThis.Tsuzuri; const E = NS.MapEngine; const A = NS.Areas; const R = NS.RealMap; const Z = NS.RealZoom; const K = R.KIT;
R.open(new Uint8Array(zlib.gunzipSync(fs.readFileSync(path.join(__dirname, '..', 'data', 'realmap.bin')))));

const made = new Map();
/** もとの地図（毎回、新しい写しで返す） */
function base(id) {
  if (!made.has(id)) made.set(id, JSON.stringify(R.make(id, { palette: 'teal' })));
  const map = JSON.parse(made.get(id)); const n = map.gw * map.gh;
  return { map, H: E.decodeHeights(map.height, n), B: E.decodeBiomes(map.biome, n) };
}
const spot = (b, lon, lat) => { const p = [0, 0]; Z.baseOf(b.map).M.to(lon, lat, p); return [p[0] * 4, p[1] * 4]; };
/** 経度・緯度を真ん中にした紙 */
function sheet(b, lon, lat, k, o) {
  const f = 2 ** k; const { gw, gh } = Object.assign({ gw: 152, gh: 200 }, o); const [x, y] = spot(b, lon, lat); const c = (v, n, m) => Math.max(0, Math.min(m * f - n, Math.round(v / 8) * 8));
  return Z.make(b.map, b.H, b.B, { k, X0: c(x / 4 * f - gw / 2, gw, b.map.gw), Y0: c(y / 4 * f - gh / 2, gh, b.map.gh), gw, gh }, o);
}
const named = (list, name) => list.find((s) => (s.name || s.text) === name);
/** 紙の上の場所 → もとの地図の場所 */
const down = (s, x, y) => [(x + s.sheet.X0 * 4) / s.sheet.f, (y + s.sheet.Y0 * 4) / s.sheet.f];
/** 紙の上で直して、もとの地図へ書き戻す */
function change(b, s, fn) { const was = Z.photo(s); fn(s); return Z.back(b.map, s, was); }
const near = (p, q, d) => Math.hypot(p[0] - q[0], p[1] - q[1]) <= d;

test('拡大すると、町と川がふえる。もとの地図の町は、名前も場所も同じまま残る', () => {
  const b = base('c:JPN'); const count = (k) => { const s = sheet(b, 139.6, 35.7, k); return { s, towns: s.stamps.filter((q) => q.gen === 'town').length, rivers: new Set(s.lines.filter((l) => l.gen === 'river').map((l) => s.sheet.src[l.id][0])).size }; };
  const s0 = count(2); const box = s0.s.sheet; const inBox = (q) => { const x = q.x / 4 * 4 - box.X0; const y = q.y / 4 * 4 - box.Y0; return x > 6 && y > 6 && x < box.gw - 6 && y < box.gh - 6; };
  const was = b.map.stamps.filter((q) => q.gen === 'town' && inBox(q)); assert.ok(was.length >= 3, 'もとの地図の町 ' + was.length); assert.ok(s0.towns >= was.length * 2, `町：もと ${was.length} → 拡大 ${s0.towns}`);
  was.forEach((q) => { const t = s0.s.stamps.find((x) => x.id === q.id); assert.ok(t, q.name + ' が、拡大しても出る'); assert.strictEqual(t.name, q.name); assert.ok(near(down(s0.s, t.x, t.y), [q.x, q.y], 5), q.name + ' の場所'); });
  const rv = new Set(b.map.lines.filter((l) => l.gen === 'river').map((l) => b.map.real.own[l.id][0])); const r3 = count(3); assert.ok(Array.from(new Set(r3.s.lines.filter((l) => l.gen === 'river').map((l) => r3.s.sheet.src[l.id][0]))).filter((k) => !rv.has(k)).length >= 2, '拡大すると、もとの地図に無かった川が出る');
});

test('倍率：日本はこまかく、外国はそれより粗く。せまい地図では、少しだけ', () => {
  assert.strictEqual(Z.deepest(base('c:JPN').map, 139.7, 35.7), 6); assert.strictEqual(Z.deepest(base('world').map, 139.7, 35.7), 9); assert.strictEqual(Z.deepest(base('p:20').map, 138, 36.2), 2); assert.strictEqual(Z.deepest(base('p:13').map, 139.7, 35.7), 1); assert.strictEqual(Z.deepest(base('i:佐渡島').map, 138.4, 38), 0); assert.strictEqual(Z.deepest(base('world').map, 2.3, 48.8), 6); assert.strictEqual(Z.deepest(base('c:FRA').map, 2.3, 48.8), 1);
});

test('日本の市区町村：都道府県の地図も、拡大すると市や町が増える。街なかの平らな所は、森にならない', () => {
  const names = (s) => s.stamps.filter((q) => q.gen === 'town').map((q) => q.name); const n = base('p:20'); const have = names(n.map); const a = names(sheet(n, 137.95, 36.2, 1)); const add = a.filter((q) => !have.includes(q)); assert.ok(add.length >= 3, '長野県を拡大：' + add.join(' ')); ['松本', '塩尻', '安曇野'].forEach((q) => assert.ok(a.includes(q), q + '：' + a.join(' ')));
  const t = sheet(base('c:JPN'), 139.72, 35.69, 6); const w = names(t); ['東京', '新宿区', '渋谷区', '港区', '文京区'].forEach((q) => assert.ok(w.includes(q), q + '：' + w.join(' '))); assert.ok(!w.includes('千代田区'), '「東京」と同じ所の区は、重ねない');
  let land = 0; let wood = 0; for (let y = 60; y < t.gh - 60; y++) for (let x = 60; x < t.gw - 60; x++) { const k = y * t.gw + x; if (t.H[k] > 0) { land++; if (t.B[k] === 1) wood++; } } assert.ok(land > 2000 && wood < land * 0.2, `東京の真ん中の森 ${wood}/${land}`);
  // いちばん細かい段では、その県の市区町村が、もれなく出る（大阪府・埼玉県）
  const D = R._t.data(); ['27', '11'].forEach((code) => {
    const b = base('p:' + code); const m = b.map; const lv = Z.deepest(m, m.real.lon0, m.real.lat0); const f = 2 ** lv; const g = Z.ground(m); const p = [0, 0]; const all = D.more.filter((o) => o[7] === code); const seen = new Set(); assert.ok(all.length > 25, code + '：' + all.length);
    all.forEach(([n, lon, lat]) => { if (seen.has(n)) return; g.to(lon, lat, p); const at = (c, w, lim) => Math.max(0, Math.min(lim * f - w, Math.round((c * f - w / 2) / 8) * 8)); names(Z.make(m, b.H, b.B, { k: lv, X0: at(p[0], 168, m.gw), Y0: at(p[1], 240, m.gh), gw: 168, gh: 240 })).forEach((q) => seen.add(q)); });
    assert.deepStrictEqual(all.map((o) => o[0]).filter((n) => !seen.has(n)), [], '出ない町：' + m.name);
  });
  assert.ok(names(sheet(base('world'), 139.1, 36.35, 8)).some((q) => ['高崎', '伊勢崎', '藤岡', '玉村'].includes(q)), '世界の地図からでも');
});

test('同じ所は、いつも同じに見える：もう一度作っても、となりの紙でも', () => {
  const b = base('c:JPN'); const a = sheet(b, 138.6, 36.2, 3); const c = sheet(b, 138.6, 36.2, 3); assert.strictEqual(JSON.stringify(a.stamps), JSON.stringify(c.stamps)); assert.deepStrictEqual(a.H, c.H); assert.strictEqual(JSON.stringify(a.labels), JSON.stringify(c.labels));
  const p = a.sheet; const d = Z.make(b.map, b.H, b.B, { k: 3, X0: p.X0 + 48, Y0: p.Y0 + 40, gw: p.gw, gh: p.gh });
  // 重なる所の高さと地面
  let same = 0; let all = 0; let ground = 0; for (let y = 20; y < p.gh - 60; y++) for (let x = 20; x < p.gw - 68; x++) { const i = (y + 40) * p.gw + x + 48; const j = y * p.gw + x; all++; if (Math.abs(a.H[i] - d.H[j]) < 0.02) same++; if (a.B[i] === d.B[j]) ground++; }
  assert.ok(same > all * 0.985, `高さ ${same}/${all}`); assert.ok(ground > all * 0.985, `地面 ${ground}/${all}`);
  // 山と木（文字や町の下は、紙ごとに少し違ってよい）
  const key = (s, dx, dy) => (q) => q.a + '|' + Math.round(q.x + dx) + ',' + Math.round(q.y + dy); const inn = (q, dx, dy) => q.x + dx > 260 && q.y + dy > 230 && q.x + dx < p.gw * 4 - 70 && q.y + dy < p.gh * 4 - 70; const A1 = new Set(a.stamps.filter((q) => /^zn/.test(q.id) && inn(q, 0, 0)).map(key(a, 0, 0))); const D1 = d.stamps.filter((q) => /^zn/.test(q.id) && inn(q, 192, 160)).map(key(d, 192, 160));
  assert.ok(A1.size > 60, '山と木 ' + A1.size); const hit = D1.filter((q) => A1.has(q)).length; assert.ok(hit > D1.length * 0.85, `となりの紙と同じ山や木 ${hit}/${D1.length}`);
});

test('緯度・経度の線は、同じ段なら、紙の広さがちがっても同じ間隔（となりの紙や、まわりの下絵と、線がずれない）', () => {
  const b = base('world'); const seen = [];
  for (const k of [1, 2, 3, 4]) { const st = [[80, 104], [152, 200], [400, 472]].map(([gw, gh]) => E.geoStep(E.mapGeo(sheet(b, -9, 12, k, { gw, gh })))); assert.strictEqual(new Set(st).size, 1, `${k}段目：${st.join('・')}`); seen.push(st[0]); }
  assert.ok(seen.every((v, i) => !i || v <= seen[i - 1]) && seen[3] < seen[0], `くわしい段ほど、線はこまかく：${seen.join('・')}`);
});

test('本人が直した町と名前：拡大しても、直したまま。消した町は、拡大しても出てこない', () => {
  const b = base('c:JPN'); const tokyo = named(b.map.stamps, '東京'); tokyo.name = '竜の都'; tokyo.color = '#aa0000'; const chiba = named(b.map.stamps, '水戸'); const cname = chiba.name; chiba.x += 30; chiba.y += 8; const gone = named(b.map.stamps, '宇都宮'); b.map.stamps = b.map.stamps.filter((s) => s !== gone);
  for (const k of [1, 3]) { const s = sheet(b, 139.6, 35.9, k, { gw: 260, gh: 260 }); assert.ok(!named(s.stamps, '東京'), '東京に戻らない'); const t = s.stamps.find((q) => q.id === tokyo.id); assert.ok(t && t.name === '竜の都' && t.color === '#aa0000'); const c = s.stamps.filter((q) => q.name === cname); assert.strictEqual(c.length, 1, cname + ' は1つだけ'); assert.ok(near(down(s, c[0].x, c[0].y), [chiba.x, chiba.y], 0.2), cname + ' は、動かした所に'); assert.ok(!named(s.stamps, gone.name), gone.name + ' は、消したまま'); }
});

test('本人が消した川・文字は出さない。名前を変えた海は、どの紙でも新しい名前', () => {
  const b = base('c:JPN'); const own = b.map.real.own; const river = b.map.lines.find((l) => l.gen === 'river' && /利根川|信濃川/.test(l.name)); const key = own[river.id][0]; const rname = river.name; b.map.lines = b.map.lines.filter((l) => !own[l.id] || own[l.id][0] !== key); b.map.labels = b.map.labels.filter((l) => l.text !== rname);
  const [x, y] = river.points[Math.floor(river.points.length / 2)]; const p = Z.baseOf(b.map).M.from(x / 4, y / 4, [0, 0]); const s = sheet(b, p[0], p[1], 2); assert.ok(!s.lines.some((l) => (s.sheet.src[l.id] || [])[0] === key), rname + ' は、消したまま'); assert.ok(!named(s.labels, rname), rname + ' の名前も出さない');
  const sea = named(b.map.labels, '日本海'); sea.text = '銀の海'; const n = sheet(b, 137, 38.5, 2, { gw: 260, gh: 260 }); assert.ok(named(n.labels, '銀の海'), '新しい名前で出る'); assert.ok(!named(n.labels, '日本海'));
});

test('本人が変えた地形（足した陸・海にした所）は、拡大しても残る', () => {
  const b = base('c:JPN'); const { map, H, B } = b; const was = { H: H.slice(), B: B.slice() }; const dig = (lon, lat, r, h) => { const [px, py] = spot(b, lon, lat).map((v) => v / 4); for (let y = 0; y < map.gh; y++) for (let x = 0; x < map.gw; x++) if (Math.hypot(x + 0.5 - px, y + 0.5 - py) < r) { H[y * map.gw + x] = h; B[y * map.gw + x] = 1; } };
  dig(135, 38.6, 6, 0.3); dig(138.4, 36.2, 5, -0.3); assert.ok(Z.touched(map, was, H, B)); assert.ok(!Z.touched(map, was, H, B), '2度目は、足す物がない');
  const mid = (s) => s.H[Math.floor(s.gh / 2) * s.gw + Math.floor(s.gw / 2)]; for (const k of [2, 4]) { assert.ok(mid(sheet(b, 135, 38.6, k)) > 0.1, '足した陸'); assert.ok(mid(sheet(b, 138.4, 36.2, k)) < -0.1, '海にした所'); }
  assert.ok(mid(sheet(b, 134, 37.6, 2)) < 0, 'ほかの海は、海のまま');
});

test('本人が変えた国境・新しい国は、拡大しても残る。変えていない国境は、こまかい形で', () => {
  const b = base('c:FRA'); const own = b.map.real.own; const at = (lon, lat) => spot(b, lon, lat); const fr = b.map.areas.find((a) => (own[a.id] || [])[0] === 'cFRA'); const inn = (s, lon, lat) => { const [x, y] = spot(b, lon, lat); const q = [x * s.sheet.f - s.sheet.X0 * 4, y * s.sheet.f - s.sheet.Y0 * 4]; const a = s.areas.find((r) => A.inside(q[0], q[1], r)); return a ? a.name : ''; };
  assert.strictEqual(inn(sheet(b, 7.4, 49.8, 2), 7.4, 49.8), 'ドイツ');
  let T = A.table(b.map, b.H); let C = A.grow(T, A.keyOf(fr), [at(7, 50.2), at(7.6, 49.8), at(8.4, 49.2)], 40); A.apply(T, C); T = A.table(b.map, b.H); C = A.carve(T, [[1, 48.6], [2.6, 48.9], [3, 48], [1.8, 47.4], [0.6, 47.8]].map(([x, y]) => at(x, y)), { key: E.sid(), name: '竜の国', color: '#a04040', land: true, gen: 'country' }); A.apply(T, C);
  const s = sheet(b, 7.4, 49.8, 2); assert.strictEqual(inn(s, 7.4, 49.8), 'フランス', '広げた所'); const d = sheet(b, 1.8, 48.1, 2, { gw: 260, gh: 260 }); assert.strictEqual(inn(d, 1.8, 48.1), '竜の国'); assert.strictEqual(inn(d, 3.3, 48.6), 'フランス'); assert.ok(named(d.labels, '竜の国')); assert.strictEqual(d.labels.filter((l) => l.text === '竜の国').length, 1, '名前は1つ');
  assert.ok(d.areas.filter((a) => a.name === '竜の国').every((a) => a.color === '#a04040'));
  // 国境の線が、ちぎれていない
  const len = (l) => l.points.reduce((n, p, i) => n + (i ? Math.hypot(p[0] - l.points[i - 1][0], p[1] - l.points[i - 1][1]) : 0), 0); const all = s.lines.filter((l) => l.gen === 'country').map(len).sort((p, q) => q - p); assert.ok(all.length < 24 && all[0] > 500, '国境の線 ' + all.map(Math.round).join(' '));
  // 遠い所の国境は、変える前と同じ形
  const f0 = base('c:FRA'); const pt = (q) => JSON.stringify(sheet(q, 0.2, 42.9, 2).lines.filter((l) => l.gen === 'country').map((l) => l.points)); assert.strictEqual(pt(b), pt(f0), 'ピレネーの国境');
});

test('消した木はもどらず、まいた木は、拡大しても森のまま', () => {
  const b = base('c:JPN'); const [cx, cy] = spot(b, 143, 43.4); const natural = (s) => K.isWild(s); b.map.stamps = b.map.stamps.filter((s) => !(natural(s) && Math.hypot(s.x - cx, s.y - cy) < 90));
  const count = (s, x, y, r) => { const q = [x * s.sheet.f - s.sheet.X0 * 4, y * s.sheet.f - s.sheet.Y0 * 4]; return s.stamps.filter((t) => K.LANDY.test(t.a) && Math.hypot(t.x - q[0], t.y - q[1]) < r * s.sheet.f).length; };
  assert.ok(count(sheet(base('c:JPN'), 143, 43.4, 2), cx, cy, 40) > 40, '消す前は、木がある'); assert.strictEqual(count(sheet(b, 143, 43.4, 2), cx, cy, 40), 0, '消した所');
  for (let i = 0; i < 60; i++) { const a = i * 2.39996; const r = 4.6 * Math.sqrt(i); b.map.stamps.push({ id: E.sid(), a: 'tree-jungle', x: Math.round((cx + Math.cos(a) * r) * 10) / 10, y: Math.round((cy + Math.sin(a) * r) * 10) / 10, s: 0.8, r: 0, f: false, v: 0 }); }
  const s = sheet(b, 143, 43.4, 2); const n = s.stamps.filter((t) => t.a === 'tree-jungle').length; assert.ok(n > 150, 'まいた森の木 60 → ' + n);
});

test('拡大したまま直す：名前・場所・削除・足した物が、もとの地図へもどる', () => {
  const b = base('c:JPN'); let s = sheet(b, 139.6, 35.7, 3, { gw: 200, gh: 200 }); assert.strictEqual(change(b, s, () => {}), null, '何も変えていなければ、何もしない');
  // もとの地図にもある町
  const tokyo = named(s.stamps, '東京'); change(b, s, () => { tokyo.name = '竜の都'; }); assert.strictEqual(b.map.stamps.find((q) => q.id === tokyo.id).name, '竜の都'); const t0 = b.map.stamps.find((q) => q.id === tokyo.id); const p0 = [t0.x, t0.y];
  change(b, s, () => { tokyo.x += 40; }); assert.ok(near([t0.x, t0.y], down(s, tokyo.x, tokyo.y), 0.02)); assert.ok(!near([t0.x, t0.y], p0, 1));
  // 拡大したときだけ出る町
  const only = s.stamps.filter((q) => q.gen === 'town' && !s.sheet.src[q.id][1].length); assert.ok(only.length >= 4, '拡大したときだけの町 ' + only.length); const [u, w, x] = only; const uname = u.name; const wname = w.name; const n0 = b.map.stamps.length;
  change(b, s, () => { u.name = '霧の里'; s.stamps = s.stamps.filter((q) => q !== w); }); assert.strictEqual(b.map.stamps.length, n0, 'もとの地図の物は、ふえも減りもしない'); assert.strictEqual(b.map.real.deep.stamps.length, 1);
  change(b, s, () => { u.y += 24; }); assert.strictEqual(b.map.real.deep.stamps.length, 1, '同じ町は1つだけ');
  for (const k of [3, 4]) { const q = sheet(b, 139.6, 35.7, k, { gw: 100 * 2 ** (k - 2), gh: 100 * 2 ** (k - 2) }); const t = named(q.stamps, '霧の里'); assert.ok(t, '倍率 ' + k); assert.ok(near(down(q, t.x, t.y), down(s, u.x, u.y), 0.1)); assert.ok(!named(q.stamps, uname) && !named(q.stamps, wname), uname + ' と ' + wname + ' は出ない'); }
  const lo = sheet(b, 139.6, 35.7, 2, { gw: 200, gh: 200 }); assert.ok(!named(lo.stamps, uname) && !named(lo.stamps, wname), '小さい倍率でも、前の名前は出ない');
  // 新しく置いた物・道・文字
  s = sheet(b, 139.6, 35.7, 3, { gw: 200, gh: 200 }); change(b, s, () => { s.stamps.push({ id: 'new1', a: 'castle', x: 300, y: 260, s: 1, r: 0, f: false, v: 0, name: '北の砦' }); s.lines.push({ id: 'new2', kind: 'road', points: [[100, 100], [180, 140.5], [260, 100]], name: '', w: 1 }); s.labels.push({ id: 'new3', x: 200, y: 90, text: '竜の平原', style: 'area', size: 18 }); });
  const c = b.map.stamps.find((q) => q.id === 'new1'); assert.ok(near([c.x, c.y], down(s, 300, 260), 0.01)); assert.ok(near(b.map.lines.find((q) => q.id === 'new2').points[1], down(s, 180, 140.5), 0.01)); assert.strictEqual(b.map.labels.find((q) => q.id === 'new3').size, 18, '文字の大きさは、画面の上で同じ');
  s = sheet(b, 139.6, 35.7, 4, { gw: 400, gh: 400 }); assert.ok(named(s.stamps, '北の砦') && named(s.labels, '竜の平原') && s.lines.some((l) => l.id === 'new2'));
  assert.ok(x.name, '3つめの町は、そのまま'); assert.ok(b.map.stamps.every((q, i, l) => !i || (l[i - 1].z || 0) < (q.z || 0) || l[i - 1].y <= q.y), '描く順にならんでいる');
});

test('拡大したまま直す：文字・川・木', () => {
  const b = base('c:JPN'); let s = sheet(b, 139.6, 35.4, 3, { gw: 260, gh: 260 });
  // 文字：名前を変えると、もとの地図でも変わる。場所は、拡大したときだけ
  const l = s.labels.find((q) => s.sheet.src[q.id] && s.sheet.src[q.id][1].length === 1); assert.ok(l, 'もとの地図にもある文字'); const root = b.map.labels.find((q) => q.id === s.sheet.src[l.id][1][0]); const p0 = [root.x, root.y]; const old = l.text; const id0 = l.id;
  change(b, s, () => { l.text = '竜の' + old; }); assert.strictEqual(root.text, '竜の' + old); const ids = change(b, s, () => { l.x += 60; }); assert.ok(ids.get(id0) === l.id && l.id !== id0, '選んでいる物を、見失わない'); assert.deepStrictEqual([root.x, root.y], p0, 'もとの地図の文字は、動かない');
  let q = sheet(b, 139.6, 35.4, 3, { gw: 260, gh: 260 }); const hit = q.labels.filter((t) => t.text === '竜の' + old); assert.strictEqual(hit.length, 1); assert.ok(near([hit[0].x, hit[0].y], [l.x, l.y], 0.2), '拡大したときの場所は、動かした所');
  change(b, s, () => { l.x += 20; }); assert.strictEqual(b.map.real.deep.labels.length, 1);
  // 拡大したときだけ出る川の名前と、消した川
  s = sheet(b, 138.5, 35.6, 3, { gw: 260, gh: 260 }); const rv = s.lines.filter((t) => t.gen === 'river' && !s.sheet.src[t.id][1].length); assert.ok(rv.length >= 2, '拡大したときだけの川 ' + rv.length); const k1 = s.sheet.src[rv[0].id][0]; const k2 = s.sheet.src[rv.find((t) => s.sheet.src[t.id][0] !== k1).id][0];
  change(b, s, () => { s.lines.filter((t) => (s.sheet.src[t.id] || [])[0] === k1).forEach((t) => { t.name = '竜の川'; t.color = '#223344'; }); s.lines = s.lines.filter((t) => (s.sheet.src[t.id] || [])[0] !== k2); });
  q = sheet(b, 138.5, 35.6, 4, { gw: 400, gh: 400 }); const again = q.lines.filter((t) => (q.sheet.src[t.id] || [])[0] === k1); assert.ok(again.length && again.every((t) => t.name === '竜の川' && t.color === '#223344')); assert.ok(!q.lines.some((t) => (q.sheet.src[t.id] || [])[0] === k2));
  // 木を1本消す・山を大きくする
  const tree = s.stamps.find((t) => /^zn/.test(t.id) && /^tree/.test(t.a) && t.x > 200 && t.x < 800 && t.y > 200 && t.y < 800); const mt = s.stamps.find((t) => /^zn/.test(t.id) && /^mountain/.test(t.a) && t.x > 200 && t.x < 800 && t.y > 200 && t.y < 800); const mid = mt.id;
  const map2 = change(b, s, () => { s.stamps = s.stamps.filter((t) => t !== tree); mt.s = 2.5; }); assert.ok(map2.get(mid)); q = sheet(b, 138.5, 35.6, 3, { gw: 260, gh: 260 }); assert.ok(!q.stamps.some((t) => t.a === tree.a && near([t.x, t.y], [tree.x, tree.y], 0.6)), '消した木'); const big = q.stamps.filter((t) => t.s === 2.5); assert.strictEqual(big.length, 1); assert.ok(near([big[0].x, big[0].y], [mt.x, mt.y], 0.3));
});

test('拡大したときだけ出すか、いつも出すかを変えられる', () => {
  const b = base('c:JPN'); const s = sheet(b, 139.6, 35.7, 3, { gw: 200, gh: 200 }); const u = s.stamps.find((q) => q.gen === 'town' && !s.sheet.src[q.id][1].length); const name = u.name; change(b, s, () => { u.name = '霧の里'; }); assert.ok(!named(b.map.stamps, '霧の里'));
  assert.ok(Z.isDeep(s, u)); assert.ok(Z.depth(b.map, s, u, 0)); assert.ok(!Z.isDeep(s, u) && !u.lv); const r = named(b.map.stamps, '霧の里'); assert.ok(r && !r.lv && !r.key); let q = sheet(b, 139.6, 35.7, 1); assert.ok(named(q.stamps, '霧の里') && !named(q.stamps, name)); q = sheet(b, 139.6, 35.7, 3); assert.strictEqual(q.stamps.filter((t) => t.name === '霧の里').length, 1); assert.ok(!named(q.stamps, name));
  assert.ok(Z.depth(b.map, s, u, 2)); assert.ok(Z.isDeep(s, u)); assert.ok(!named(b.map.stamps, '霧の里')); assert.ok(!named(sheet(b, 139.6, 35.7, 1).stamps, '霧の里')); assert.ok(named(sheet(b, 139.6, 35.7, 2).stamps, '霧の里'));
});

test('まだ直していない、拡大すると出てくる町も、いつも出すようにできる', () => {
  const b = base('c:JPN'); const s = sheet(b, 139.6, 35.7, 3, { gw: 200, gh: 200 }); const u = s.stamps.find((q) => q.gen === 'town' && !s.sheet.src[q.id][1].length); const key = s.sheet.src[u.id][0]; const n = b.map.stamps.length;
  assert.ok(Z.isDeep(s, u)); assert.ok(Z.depth(b.map, s, u, 0)); assert.strictEqual(b.map.stamps.length, n + 1); const r = named(b.map.stamps, u.name); assert.ok(near([r.x, r.y], down(s, u.x, u.y), 0.05)); assert.strictEqual(b.map.real.own[r.id][0], key);
  for (const k of [1, 3]) assert.strictEqual(sheet(b, 139.6, 35.7, k).stamps.filter((t) => t.name === u.name).length, 1, '倍率 ' + k);
  // もとの地図にある町を、拡大したときだけに
  const m = s.stamps.find((q) => q.gen === 'town' && s.sheet.src[q.id] && s.sheet.src[q.id][1].length && q.name !== u.name); assert.ok(!Z.isDeep(s, m)); assert.ok(Z.depth(b.map, s, m, 3)); assert.ok(!named(b.map.stamps, m.name));
  assert.ok(!named(sheet(b, 139.6, 35.7, 2).stamps, m.name)); assert.strictEqual(sheet(b, 139.6, 35.7, 3, { gw: 200, gh: 200 }).stamps.filter((t) => t.name === m.name).length, 1);
});

test('拡大して置いた木は、拡大したときだけ。町や、設定資料とつないだ物は、いつも出る。続けて直しても、二重にならない', () => {
  const b = base('c:JPN'); const s = sheet(b, 139.6, 35.7, 3, { gw: 200, gh: 200 }); const was = Z.photo(s); const n = b.map.stamps.length;
  s.stamps.push({ id: 'k1', a: 'tree', x: 300, y: 260, s: 1, r: 0, f: false, v: 0 }, { id: 'k2', a: 'mountain', x: 340, y: 260, s: 1, r: 0, f: false, v: 0, name: '竜の山' }); assert.ok(Z.back(b.map, s, was));
  assert.strictEqual(b.map.stamps.length, n + 1); assert.ok(named(b.map.stamps, '竜の山')); assert.strictEqual(b.map.real.deep.stamps.length, 1); assert.strictEqual(b.map.real.deep.stamps[0].lv, 3);
  assert.strictEqual(Z.back(b.map, s, was), null, 'もう書き戻してあれば、何もしない'); s.stamps.find((q) => q.id === 'k1').x += 30; assert.ok(Z.back(b.map, s, was)); assert.strictEqual(b.map.real.deep.stamps.length, 1); assert.ok(near([b.map.real.deep.stamps[0].x, b.map.real.deep.stamps[0].y], down(s, 330, 260), 0.02));
  const near2 = (q, t) => near([q.x, q.y], [t.x, t.y], 0.3); let q = sheet(b, 139.6, 35.7, 3, { gw: 200, gh: 200 }); assert.strictEqual(q.stamps.filter((t) => t.a === 'tree' && near2(t, { x: 330, y: 260 })).length, 1); assert.ok(!sheet(b, 139.6, 35.7, 2).stamps.some((t) => t.id === 'k1'));
  // 拡大すると出てくる町を、設定資料とつなぐ → もとの地図にも出る
  const u = s.stamps.find((t) => t.gen === 'town' && !s.sheet.src[t.id][1].length); u.entryId = 'e1'; assert.ok(Z.back(b.map, s, was)); const r = b.map.stamps.find((t) => t.entryId === 'e1'); assert.ok(r && r.name === u.name && !r.lv); q = sheet(b, 139.6, 35.7, 3, { gw: 200, gh: 200 }); assert.strictEqual(q.stamps.filter((t) => t.entryId === 'e1').length, 1); assert.strictEqual(q.stamps.filter((t) => t.name === u.name).length, 1);
  // 消したら、もどらない
  s.stamps = s.stamps.filter((t) => t !== u && t.id !== 'k1' && t.id !== 'k2'); assert.ok(Z.back(b.map, s, was)); assert.ok(!b.map.stamps.some((t) => t.entryId === 'e1' || t.name === '竜の山')); q = sheet(b, 139.6, 35.7, 3, { gw: 200, gh: 200 }); assert.ok(!q.stamps.some((t) => t.name === u.name || t.name === '竜の山' || t.id === 'k1'));
});

test('拡大した所でも、緯度と経度の線は、もとの地図と同じ所を通る（となりの紙とも、つながる）', () => {
  const b = base('c:JPN'); b.map.style = Object.assign({}, b.map.style, { grid: 'geo' }); const q0 = E.azimuthal(b.map);
  for (const k of [1, 3]) {
    const a = sheet(b, 139.6, 35.7, k, { gw: 200, gh: 200 }); const c = sheet(b, 139.9, 35.7, k, { gw: 220, gh: 180 }); assert.strictEqual(a.style.grid, 'geo');
    for (const s of [a, c]) { const q = E.azimuthal(s); const { X0, Y0, f } = s.sheet; for (const [lo, la] of [[139.5, 35.5], [140, 35.75]]) { const o = q0.to(lo, la); const r = q.to(lo, la); assert.ok(Math.hypot(r[0] - (o[0] * f - X0 * 4), r[1] - (o[1] * f - Y0 * 4)) < 0.6 * f, `倍率 ${k}：${lo}・${la}`); } }
    const steps = (s) => { const v = E.graticule(s, null).lines.filter((l) => l.axis === 'lat').map((l) => l.v); return v.length > 1 ? Math.round((v[1] - v[0]) * 60) : 0; }; assert.ok(!steps(a) || !steps(c) || steps(a) === steps(c), '線の間隔は、紙の大きさで変わらない');
  }
  const w = base('world'); w.map.style = Object.assign({}, w.map.style, { grid: 'latlon' }); const s = sheet(w, 10, 45, 2); assert.strictEqual(s.style.grid, 'geo'); assert.ok(E.graticule(s, E.mapGeo(s)).lines.length > 2);
  assert.strictEqual(sheet(base('world'), 10, 45, 2).style.grid, 'none');
});

test('経度・緯度は、データを読み込む前でも、ほぼ同じ値になる（ちがいは1マスの1/20より小さい）', () => {
  for (const id of ['world', 'c:JPN', 'c:FRA']) { const b = base(id); const v = Z.baseOf(b.map); const g = Z.ground(b.map); for (const [x, y] of [[20, 30], [b.map.gw * 0.6, b.map.gh * 0.45]]) { const p = [0, 0]; const q = [0, 0]; v.M.from(x, y, p); g.to(p[0], p[1], q); assert.ok(near([x, y], q, 0.05), id); } }
});

test('前に作った地図（控えなし）にも、控えを付けられる', () => {
  for (const id of ['c:JPN', 'p:13']) {
    const b = base(id); const own = b.map.real.own; const wild = b.map.real.wild; const opts = b.map.real.opts; ['own', 'wild', 'opts'].forEach((k) => delete b.map.real[k]); b.map.stamps.forEach((s) => { if (K.isWild(s)) s.id = E.sid(); });
    const g = Z.adopt(b.map, b.H, b.B); assert.ok(g, id); assert.deepStrictEqual(Object.values(g.real.own).map(String).sort(), Object.values(own).map(String).sort()); assert.ok(Object.keys(own).every((k) => g.real.own[k]), '同じ物の id'); assert.strictEqual(g.real.wild, wild); assert.deepStrictEqual(g.real.opts, opts); assert.ok(!g.real.mod, '変えていない地形は、控えない'); assert.strictEqual(Z.adopt(Object.assign({}, b.map, { real: Object.assign({}, b.map.real, g.real) }), b.H, b.B), null, '控えのある地図は、そのまま');
  }
  const b = base('c:JPN'); ['own', 'wild', 'opts'].forEach((k) => delete b.map.real[k]); const [px, py] = spot(b, 135, 38.6).map((v) => Math.floor(v / 4)); for (let y = -3; y <= 3; y++) for (let x = -3; x <= 3; x++) { b.H[(py + y) * b.map.gw + px + x] = 0.3; b.B[(py + y) * b.map.gw + px + x] = 0; } const t = named(b.map.stamps, '東京'); t.x += 25; const g = Z.adopt(b.map, b.H, b.B); const bits = K.unpack(g.real.mod, b.map.gw * b.map.gh); assert.strictEqual(bits.reduce((a, c) => a + c, 0), 49); assert.ok(!g.real.own[t.id], '動かした町は、本人の物');
});

/** 国の色の帯を、印ごとに「形の署名」で並べた表（id が変わっても比べられる） */
function bands(areas, own) {
  const m = {}; areas.forEach((a) => { const o = own[a.id]; if (o && o[0][0] === 'c') (m[o[0]] = m[o[0]] || []).push(K.sig(a.points)); });
  for (const k in m) m[k].sort(); return m;
}
test('前の版で作った地図の、国の色の帯だけを、新しい形（国境とぴったり同じ形）に取りかえる', () => {
  for (const id of ['c:JPN', 'p:13']) {
    const b = base(id); const own = b.map.real.own; const isC = (a) => !!own[a.id] && own[a.id][0][0] === 'c';
    const now = bands(b.map.areas, own); // いま（新しい作り方）の形
    assert.ok(Object.keys(now).length > 2, id);
    // 前の版の地図のまね：帯の形を少しずらし、控えの署名も、そのずれた形に合わせる（＝自動で作ったまま、の印）
    delete b.map.real.ver;
    b.map.areas.filter(isC).forEach((a) => { a.points = a.points.map(([x, y]) => [x + 0.7, y - 0.4]); own[a.id][1] = K.sig(a.points); });
    assert.notDeepStrictEqual(bands(b.map.areas, own), now, id);
    // 本人の物：自分で描いた領域・木・札。名前と色を変えた国（形は変えていない）
    const mine = { id: 'mine1', points: [[10, 10], [20, 10], [20, 20]], color: '#ff0000', opacity: 0.4, name: 'わたしの国' };
    b.map.areas.push(mine); b.map.stamps.push({ id: 'mine2', a: 'tree', x: 40, y: 40, s: 1 }); b.map.labels.push({ id: 'mine3', x: 40, y: 50, text: 'わたしの町', size: 14 });
    const named = b.map.areas.filter(isC)[0]; const namedKey = own[named.id][0]; named.name = 'ゆめの国'; named.color = '#123456';
    const lines = JSON.stringify(b.map.lines); const stamps = JSON.stringify(b.map.stamps); const labels = JSON.stringify(b.map.labels);

    const r = Z.recolor(b.map, b.H, b.B); assert.ok(r, id);
    assert.deepStrictEqual(bands(r.areas, r.own), now, id); // 新しく作った地図と、同じ形になる
    assert.deepStrictEqual(r.areas.find((a) => a.id === 'mine1'), mine, id); // 本人の領域は、そのまま
    assert.ok(!r.own.mine1, id);
    assert.strictEqual(JSON.stringify(b.map.lines), lines, id); // 国境の線・木・札には、さわらない
    assert.strictEqual(JSON.stringify(b.map.stamps), stamps, id);
    assert.strictEqual(JSON.stringify(b.map.labels), labels, id);
    const kept = r.areas.filter((a) => r.own[a.id] && r.own[a.id][0] === namedKey);
    assert.ok(kept.length && kept.every((a) => a.name === 'ゆめの国' && a.color === '#123456'), id); // 変えた名前と色は、そのまま
    assert.ok(r.areas.filter((a) => r.own[a.id] && r.own[a.id][0][0] === 'c').every((a) => K.sig(a.points) === r.own[a.id][1]), id); // 控えの署名も、新しい形に
    // 入れたあとは、二度とやらない
    b.map.areas = r.areas; b.map.real.own = r.own; b.map.real.ver = r.ver;
    assert.strictEqual(Z.recolor(b.map, b.H, b.B), null, id);
  }
});
test('国の範囲を自分で変えた地図は、引いて見たときの形を、そのままにする（取りかえない）', () => {
  // 帯を消した地図
  const a = base('c:JPN'); delete a.map.real.ver;
  const key = a.map.areas.map((q) => (a.map.real.own[q.id] || [''])[0]).filter((q) => q[0] === 'c')[0];
  a.map.areas = a.map.areas.filter((q) => (a.map.real.own[q.id] || [''])[0] !== key);
  const was = JSON.stringify(a.map.areas); const ra = Z.recolor(a.map, a.H, a.B);
  assert.ok(ra && ra.ver === K.SHAPE_VER); assert.strictEqual(JSON.stringify(ra.areas), was); // 形はそのまま、番号だけ付ける
  // 帯の形を変えた地図（署名が合わない＝本人が変えた）
  const b = base('p:13'); delete b.map.real.ver;
  const one = b.map.areas.find((q) => (b.map.real.own[q.id] || [''])[0][0] === 'c'); one.points = one.points.map(([x, y]) => [x + 3, y]);
  const kept = JSON.stringify(b.map.areas); const rb = Z.recolor(b.map, b.H, b.B);
  assert.ok(rb && rb.ver === K.SHAPE_VER); assert.strictEqual(JSON.stringify(rb.areas), kept);
});
test('新しく作った地図には、作り方の番号が付く（取りかえは走らない）', () => {
  const b = base('p:13'); assert.strictEqual(b.map.real.ver, K.SHAPE_VER); assert.strictEqual(Z.recolor(b.map, b.H, b.B), null);
  const c = base('p:13'); delete c.map.real.own; assert.strictEqual(Z.recolor(c.map, c.H, c.B), null); // 控えのない地図は、先に adopt
});
