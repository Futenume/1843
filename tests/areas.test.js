// 地図の「領域」（国や領地の範囲）の計算（js/areas.js）の単体テスト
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
const E = NS.MapEngine;
const A = NS.Areas;

const heights = (m) => E.decodeHeights(m.height, m.gw * m.gh);
const sources = new Map();
/** 国のある空想の地図（作ったものの写し。どのテストも、まっさらから始める） */
function fantasy(seed = 5, size = 's') {
  const k = seed + size;
  if (!sources.has(k)) sources.set(k, JSON.stringify(E.newMap('試し', { preset: 'continent', size, seed, countries: true, towns: true, names: true })));
  const map = JSON.parse(sources.get(k));
  return { map, H: heights(map) };
}
let R = null;
function real(id) {
  if (!R) { R = NS.RealMap; R.open(new Uint8Array(zlib.gunzipSync(fs.readFileSync(path.join(__dirname, '../data/realmap.bin'))))); }
  if (!sources.has(id)) { const r = R.make(id, R.defaults(R.item(id))); sources.set(id, JSON.stringify(r.map || r)); }
  const map = JSON.parse(sources.get(id));
  return { map, H: heights(map) };
}
const byName = (T) => { const n = A.counts(T); return Object.fromEntries(T.list.map((g, i) => [g.name, n[i]])); };
const shapes = (map, key) => JSON.stringify(map.areas.filter((a) => A.keyOf(a) === key).map((a) => [a.id, a.points, a.holes]));
const sum = (T) => A.counts(T).reduce((a, b) => a + b, 0);
/** r 番の国の、いちばん奥（ふちから遠い所）。地図の座標と、ふちまでの長さ */
function deep(T, r) {
  let best = null;
  for (let y = 2; y < T.h - 2; y += 2) for (let x = 2; x < T.w - 2; x += 2) {
    if (T.lab[y * T.w + x] !== r || T.land[y * T.w + x] !== 1) continue;
    let d = 1;
    for (; d < 60; d++) { let ok = true; for (let i = 0; i < 12 && ok; i++) { const X = Math.round(x + Math.cos(i / 12 * 6.283) * d); const Y = Math.round(y + Math.sin(i / 12 * 6.283) * d); ok = X >= 0 && Y >= 0 && X < T.w && Y < T.h && T.lab[Y * T.w + X] === r && T.land[Y * T.w + X] === 1; } if (!ok) break; }
    if (!best || d > best.d) best = { d, x: x * T.px, y: y * T.px };
  }
  return { x: best.x, y: best.y, r: best.d * T.px };
}
/** いちばん大きい国と、となりの国。境をまたぐ線（大きい国の側から） */
function border(T) {
  const n = A.counts(T); const r = n.indexOf(Math.max(...n)); const q = A.neighbors(T, r).filter((i) => n[i] > 200)[0];
  let best = null;
  for (let y = 4; y < T.h - 4; y++) for (let x = 14; x < T.w - 14; x++) {
    const k = y * T.w + x;
    for (const s of [1, -1]) {
      if (T.lab[k] !== r || T.lab[k + s] !== q || T.land[k] !== 1 || T.land[k + s] !== 1) continue;
      let v = 0; for (let i = 0; i < 12; i++) { if (T.lab[k - s * i] === r) v++; if (T.lab[k + s * (i + 1)] === q) v++; }
      if (!best || v > best.v) best = { v, x: x * T.px, y: y * T.px, s };
    }
  }
  return { r, q, there: [best.x + best.s * 16, best.y], key: T.list[r].key, name: T.list[r].name, other: T.list[q].name, otherKey: T.list[q].key, line: [[best.x - best.s * 20, best.y], [best.x + best.s * 40, best.y]] };
}
const circle = (x, y, r, n = 24) => Array.from({ length: n }, (_, i) => [x + Math.cos(i / n * Math.PI * 2) * r, y + Math.sin(i / n * Math.PI * 2) * r]);
const land = (key, name, gen = 'country') => ({ key, name, color: '#557ba3', opacity: 0.36, land: true, gen });
/** 直したあとの地図に、おかしい所がないか：形・番号の重なり・国名の文字・描いた形と表のずれ */
function sound(T, map, tag, slack = 0.01) {
  const ids = new Set();
  map.areas.forEach((a) => {
    assert.ok(!ids.has(a.id), tag + '：同じ番号の領域'); ids.add(a.id);
    [a.points].concat(a.holes || []).forEach((l) => assert.ok(l.length >= 3 && l.every((p) => Number.isFinite(p[0]) && Number.isFinite(p[1])), tag + '：形'));
  });
  const li = new Set(); map.lines.forEach((l) => { assert.ok(!li.has(l.id) && l.points.length >= 2, tag + '：線'); li.add(l.id); });
  const labels = new Map(map.labels.map((l) => [l.id, l])); assert.strictEqual(labels.size, map.labels.length, tag + '：同じ番号の文字');
  A.groups(map).forEach((g) => { if (g.nameLabel && g.nameLabel !== 'none') assert.ok(labels.has(g.nameLabel), `${tag}：${g.name} の文字がない`); });
  map.labels.forEach((l) => assert.ok(!l.group || map.areas.some((a) => A.keyOf(a) === l.group), `${tag}：国のない国名 ${l.text}`));
  const U = A.table(map, T.H, T.only || undefined, T.land, T.see); const key = (t, k) => (t.lab[k] < 0 ? '' : t.list[t.lab[k]].key);
  let d = 0; let n = 0; for (let k = 0; k < T.lab.length; k++) if (T.land[k] === 1) { n++; if (key(T, k) !== key(U, k)) d++; }
  assert.ok(d <= n * slack, `${tag}：描いた形と表のずれ ${d}/${n}`);
}
/** 陸の上で、2つの国が接している所に、国境の線があるか（ない所の割合） */
function bare(T, map) {
  const mark = new Uint8Array(T.w * T.h);
  map.lines.filter((l) => l.kind === 'border').forEach((l) => { for (let i = 1; i < l.points.length; i++) { const a = l.points[i - 1]; const b = l.points[i]; const m = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1])) + 1; for (let s = 0; s <= m; s++) { const X = Math.floor((a[0] + (b[0] - a[0]) * s / m) / T.px); const Y = Math.floor((a[1] + (b[1] - a[1]) * s / m) / T.px); for (let y = Y - 3; y <= Y + 3; y++) for (let x = X - 3; x <= X + 3; x++) if (x >= 0 && y >= 0 && x < T.w && y < T.h) mark[y * T.w + x] = 1; } } });
  let n = 0; let miss = 0;
  for (let y = 0; y < T.h - 1; y++) for (let x = 0; x < T.w - 1; x++) { const k = y * T.w + x; if (T.land[k] !== 1 || T.lab[k] < 0) continue; for (const q of [k + 1, k + T.w]) if (T.land[q] === 1 && T.lab[q] >= 0 && T.lab[q] !== T.lab[k]) { n++; if (!mark[k]) miss++; } }
  return miss / Math.max(1, n);
}

test('領域の表：押した所の国が分かり、海の上は「なし」。広さの合計は陸の広さをこえない', () => {
  const { map, H } = fantasy(); const T = A.table(map, H);
  assert.ok(T.list.length >= 4, '国の数'); assert.deepStrictEqual(T.list.map((g) => g.key).sort(), [...new Set(map.areas.map(A.keyOf))].sort());
  T.list.forEach((g, r) => { const p = deep(T, r); const q = A.at(T, p.x, p.y); assert.strictEqual(q && q.key, g.key, g.name); assert.ok(map.areas.some((a) => A.keyOf(a) === g.key && A.inside(p.x, p.y, a)), g.name + 'の形の中'); });
  let sea = 0; let all = 0;
  for (let y = 0; y < map.gh; y++) for (let x = 0; x < map.gw; x++) { const X = (x + 0.5) * map.cell; const Y = (y + 0.5) * map.cell; if (E.sampleH(H, map.gw, map.gh, map.cell, X, Y) > 0) all += A.SUB * A.SUB; else if (A.at(T, X, Y)) sea++; }
  assert.strictEqual(sea, 0, '海の上に国がある'); assert.ok(sum(T) <= all * 1.05 && sum(T) > all * 0.9, `${sum(T)} / ${all}`);
  const km = A.sizes(T, () => 2); assert.deepStrictEqual(km, A.counts(T).map((v) => v * 2), '広さは、小マス1つの広さ × 数');
  assert.strictEqual(A.at(T, -5, 10), null); assert.strictEqual(A.at(T, 1e6, 10), null);
});

test('広げる：なぞった所までその国が広がり、となりが同じだけ減る。ほかの国の形は変わらない', () => {
  const { map, H } = fantasy(); const T = A.table(map, H); const b = border(T); const n0 = byName(T);
  const old = { areas: map.areas, lines: map.lines, labels: map.labels }; const copy = JSON.stringify(old);
  const others = T.list.map((g) => g.key).filter((k) => k !== b.key && k !== b.otherKey).map((k) => [k, shapes(map, k)]);
  const C = A.grow(T, b.key, b.line, 14); assert.ok(C.before.size > 50); A.apply(T, C);
  const n1 = byName(T);
  assert.ok(n1[b.name] > n0[b.name] && n1[b.other] < n0[b.other]); assert.ok(sum(T) >= Object.values(n0).reduce((x, y) => x + y, 0), '陸は減らない');
  const touched = new Set([...C.before.values(), ...[...C.before.keys()].map((k) => T.lab[k])].filter((r) => r >= 0).map((r) => T.list[r].key)); // 前の持ち主と、今の持ち主（小さなかけらは、いちばん長く接している国に入る）
  assert.ok(others.some(([k]) => !touched.has(k)), 'さわっていない国が1つもない'); others.forEach(([k, s]) => { if (!touched.has(k)) assert.strictEqual(shapes(map, k), s, 'さわっていない国の形'); });
  const end = b.line[1]; assert.strictEqual(A.at(T, end[0], end[1]).key, b.key, 'なぞった先が、その国になっている');
  assert.ok(map.areas !== old.areas && JSON.stringify(old) === copy, '元の並びと物は、書きかえない（元に戻すときに使う）');
  sound(T, map, '広げる'); assert.ok(bare(T, map) < 0.03, '国境の線が抜けている ' + bare(T, map));
  // 続けてもう一度（表は、作り直さずに使い続けられる）
  A.apply(T, A.grow(T, b.otherKey, [b.line[1], b.line[0]], 10)); sound(T, map, '広げ返す'); assert.ok(byName(T)[b.other] > n1[b.other]);
  // 海の上だけをなぞっても、何も変わらない
  let sea = null; for (let y = 3; y < map.gh - 3 && !sea; y++) for (let x = 3; x < map.gw - 3 && !sea; x++) { let ok = true; for (let j = -3; j <= 3; j++) for (let i = -3; i <= 3; i++) if (H[(y + j) * map.gw + x + i] > -0.02) ok = false; if (ok) sea = [(x + 0.5) * map.cell, (y + 0.5) * map.cell]; }
  const none = A.grow(T, b.key, [sea], 3); assert.strictEqual(none.before.size, 0, '海は、国にならない');
});

test('広げたあとに残った、となりの国の小さなかけらは、広げた国に入る。大きな残りは、そのまま', () => {
  // 一面が陸の、左右2つの国だけの地図（まっすぐな長い辺の角は、なめらかな線が少しふくらむので、ずれは大きめに許す）
  const box = (x0, x1, y0, y1) => { const p = []; for (let x = x0; x < x1; x += 8) p.push([x, y0]); for (let y = y0; y < y1; y += 8) p.push([x1, y]); for (let x = x1; x > x0; x -= 8) p.push([x, y1]); for (let y = y1; y > y0; y -= 8) p.push([x0, y]); return p; };
  const flat = () => { const map = { gw: 40, gh: 30, cell: 4, areas: [['a', '左の国', 0, 80], ['b', '右の国', 80, 160]].map(([id, name, x0, x1]) => ({ id, points: box(x0, x1, 0, 120), color: '#557ba3', opacity: 0.36, name, land: true, gen: 'country', nameLabel: 'none' })), labels: [], lines: [], stamps: [], style: {} }; return { map, T: A.table(map, new Float32Array(1200).fill(0.3)) }; };
  const u = (y) => [[70, 40], [100, 40], [100, y], [70, y]]; // 右の国に食いこむ「コ」の字
  { const { map, T } = flat(); assert.strictEqual(A.at(T, 88, 48).name, '右の国'); A.apply(T, A.grow(T, 'a', u(56), 5)); assert.strictEqual(A.at(T, 88, 48).name, '左の国', '囲まれた小さなかけら'); assert.strictEqual(map.areas.length, 2); sound(T, map, 'かけら', 0.04); }
  { const { map, T } = flat(); A.apply(T, A.grow(T, 'a', u(84), 5)); assert.strictEqual(A.at(T, 88, 62).name, '右の国', '囲まれた大きな残り'); assert.strictEqual(map.areas.filter((a) => A.keyOf(a) === 'b' || a.group === 'b').length, 2, '飛び地として残る'); sound(T, map, '飛び地', 0.04); }
});

test('けずる：なぞった所だけが、どの国のものでもなくなる', () => {
  const { map, H } = fantasy(); const T = A.table(map, H); const b = border(T); const n0 = byName(T); const p = deep(T, b.r);
  const C = A.erase(T, [[p.x - 6, p.y], [p.x + 6, p.y]], Math.min(16, p.r * 0.6), b.key); A.apply(T, C);
  assert.ok(byName(T)[b.name] < n0[b.name]); assert.strictEqual(A.at(T, p.x, p.y), null); assert.strictEqual(byName(T)[b.other], n0[b.other], '離れた所をけずったので、となりは同じ');
  const hit = map.areas.filter((a) => A.keyOf(a) === b.key && a.holes); assert.strictEqual(hit.length, 1, '国の真ん中をけずると、穴になる');
  assert.ok(!map.areas.some((a) => A.inside(p.x, p.y, a)), '穴の中は、どの国でもない');
  sound(T, map, 'けずる');
  // ふちをけずっても、となりの国は減らない（けずった残りの、形にできないほど小さいかけらが入ることはある）
  const m1 = byName(T); A.apply(T, A.erase(T, b.line, 10, b.key)); const m2 = byName(T); assert.ok(m2[b.other] >= m1[b.other] && m2[b.other] <= m1[b.other] + 14 && m2[b.name] < m1[b.name], `${m1[b.other]} → ${m2[b.other]}`); sound(T, map, 'ふちをけずる');
});

test('分ける：線を引いた所で2つになり、小さいほうが新しい国になる。横切らない線では、分かれない', () => {
  const { map, H } = fantasy(); const T = A.table(map, H); const b = border(T); const n0 = byName(T); const p = deep(T, b.r); const W = map.gw * map.cell;
  const C = A.split(T, b.key, [[p.x - W, p.y - 3], [p.x + W, p.y + 3]], land('n1', '北の国')); assert.ok(C.before.size > 0 && C.made); const info = A.apply(T, C); const n1 = byName(T);
  assert.ok(n1['北の国'] > 0 && n1['北の国'] <= n1[b.name] + 1, `${n1['北の国']} ${n1[b.name]}`); assert.ok(Math.abs(n1['北の国'] + n1[b.name] - n0[b.name]) <= n0[b.name] * 0.01);
  assert.ok(info.keys.includes('n1'));
  const a = map.areas.find((x) => A.keyOf(x) === 'n1'); const lb = map.labels.find((l) => l.id === a.nameLabel); assert.ok(lb && lb.text === '北の国' && lb.group === 'n1', '新しい国の名前の文字');
  assert.strictEqual((A.at(T, lb.x, lb.y) || {}).key, 'n1', '名前は、その国の中'); assert.strictEqual(a.gen, 'country'); sound(T, map, '分ける'); assert.ok(bare(T, map) < 0.03, '分けた所に国境の線');
  const s = JSON.stringify(map); const no = A.split(T, b.key, [[p.x - 1, p.y - 30], [p.x + 1, p.y - 30]], land('n2', 'だめ')); assert.strictEqual(no.before.size, 0); assert.strictEqual(JSON.stringify(map), s, '分かれないときは、何も変えない');
});

test('まとめる・なくす：国名の文字・国境の線も、いっしょに片づく', () => {
  const { map, H } = fantasy(); const T = A.table(map, H); const b = border(T); const n0 = byName(T); const L0 = map.lines.filter((l) => l.kind === 'border').length;
  const info = A.apply(T, A.merge(T, b.key, b.otherKey)); const n1 = byName(T);
  assert.deepStrictEqual(info.gone, [b.other]); assert.ok(Math.abs(n1[b.name] - n0[b.name] - n0[b.other]) <= 20); assert.ok(!map.areas.some((a) => A.keyOf(a) === b.otherKey) && !map.labels.some((l) => l.group === b.otherKey || l.text === b.other));
  assert.strictEqual(A.at(T, b.there[0], b.there[1]).key, b.key); sound(T, map, 'まとめる'); assert.ok(bare(T, map) < 0.03); assert.ok(map.lines.filter((l) => l.kind === 'border').length <= L0);
  // 2つの国の間にあった国境の線が、残っていない
  const mid = [(b.line[0][0] * 2 + b.line[1][0]) / 3, b.line[0][1]]; const near = map.lines.filter((l) => l.kind === 'border' && l.points.some((q) => Math.hypot(q[0] - mid[0], q[1] - mid[1]) < 5)); assert.strictEqual(near.length, 0, 'まとめた国の中に、国境が残っている');
  const land0 = sum(T); A.apply(T, A.drop(T, b.key)); assert.ok(!map.areas.some((a) => A.keyOf(a) === b.key) && !map.labels.some((l) => l.group === b.key)); assert.ok(sum(T) <= land0 - n1[b.name] + 20); assert.strictEqual(A.at(T, b.line[0][0], b.line[0][1]), null); sound(T, map, 'なくす');
  assert.ok(map.stamps.length === fantasy().map.stamps.length || map.stamps.length === fantasy().map.stamps.filter((s) => s.a !== 'banner').length, '町や山は残る');
});

test('独立：国の上に描いた形を切り取ると、下の国に穴があき、押すと中の国が選ばれる。まとめると穴が消える', () => {
  const { map, H } = fantasy(5, 'm'); const T = A.table(map, H); const b = border(T); const n0 = byName(T); const p = deep(T, b.r); const r = Math.min(40, p.r * 0.6);
  A.apply(T, A.carve(T, circle(p.x, p.y, r), land('in', '中の国'))); const n1 = byName(T);
  assert.ok(n1['中の国'] > 20 && Math.abs(n1['中の国'] + n1[b.name] - n0[b.name]) <= 20); const outer = map.areas.find((a) => A.keyOf(a) === b.key && a.holes); assert.ok(outer && outer.holes.length === 1);
  assert.strictEqual(A.at(T, p.x, p.y).key, 'in'); assert.ok(!A.inside(p.x, p.y, outer) && A.inside(p.x + r * 1.3, p.y, outer)); const top = map.areas.slice().reverse().find((a) => A.inside(p.x, p.y, a)); assert.strictEqual(A.keyOf(top), 'in');
  // 塗るときの輪：外の輪と穴は、逆まわり（そのまま塗れば、穴が抜ける）
  const turn = (l) => l.reduce((s, q, i) => { const z = l[(i + 1) % l.length]; return s + q[0] * z[1] - z[0] * q[1]; }, 0); const rings = A.ringsOf(outer); assert.ok(rings.length === 2 && Math.sign(turn(rings[0])) === -Math.sign(turn(rings[1])));
  // 光らせるふち：外の国は、中の国の分を抜く
  assert.ok(A.outline(T, b.key).length >= 2 && A.outline(T, 'in').length === 1); sound(T, map, '独立');
  A.apply(T, A.merge(T, b.key, 'in')); assert.ok(!map.areas.some((a) => a.holes && a.holes.length), '穴が残っている'); assert.strictEqual(A.at(T, p.x, p.y).key, b.key); sound(T, map, '元の国に');
  // 自分で囲んだ形が、途中で交わっていても（8の字）、数え方と塗り方が合う
  const eight = []; for (let i = 0; i < 40; i++) { const t = i / 40 * Math.PI * 2; eight.push([p.x + Math.sin(t) * r, p.y + Math.sin(t * 2) * r * 0.5]); }
  A.apply(T, A.carve(T, eight, land('in2', '八の国'))); sound(T, map, '八の字'); assert.ok(byName(T)['八の国'] > 10);
});

test('光らせるふち：その国の広さと合い、国の中の湖は穴にしない', () => {
  for (const seed of [5, 9]) {
    const { map, H } = fantasy(seed, 'm'); const T = A.table(map, H); const n = A.counts(T);
    T.list.forEach((g, r) => {
      const rings = A.outline(T, g.key); assert.ok(rings.length >= 1, g.name);
      let area = 0; rings.forEach((l) => { for (let i = 0; i < l.length; i++) { const a = l[i]; const b = l[(i + 1) % l.length]; area += a[0] * b[1] - b[0] * a[1]; } });
      const cells = Math.abs(area) / 2 / (T.px * T.px); assert.ok(cells > n[r] * 0.93 - 20 && cells < n[r] * 1.25 + 20, `${seed} ${g.name}：ふちの広さ ${Math.round(cells)}・陸 ${n[r]}`);
      const p = deep(T, r); assert.ok(A.inRing(p.x, p.y, rings.find((l) => A.inRing(p.x, p.y, l)) || []), g.name + 'の奥は、輪の中');
    });
  }
  assert.deepStrictEqual(A.outline(A.table(fantasy().map, fantasy().H), 'ない国'), []);
});

test('国名：国の外に出てしまったときだけ動かす。旗もいっしょに動く', () => {
  const { map, H } = fantasy(5, 'm'); const T = A.table(map, H); const b = border(T); const a = map.areas.find((x) => A.keyOf(x) === b.otherKey && x.nameLabel); const lb = map.labels.find((l) => l.id === a.nameLabel); const at0 = [lb.x, lb.y];
  assert.strictEqual(A.at(T, lb.x, lb.y).key, b.otherKey);
  // 名前のある所を、となりの国が取る → 名前は、残った所へ
  A.apply(T, A.grow(T, b.key, [[lb.x - 30, lb.y], [lb.x + 30, lb.y]], 26)); const l1 = map.labels.find((l) => l.id === a.nameLabel); assert.ok(Math.hypot(l1.x - at0[0], l1.y - at0[1]) > 5, '名前が動いていない'); assert.strictEqual((A.at(T, l1.x, l1.y) || {}).key, b.otherKey, '名前が国の外'); assert.deepStrictEqual([lb.x, lb.y], at0, '元の文字は書きかえない');
  const me = map.labels.find((l) => l.group === b.key); const was = fantasy(5, 'm').map.labels.find((l) => l.group === b.key); assert.deepStrictEqual([me.x, me.y], [was.x, was.y], '中にある名前は、動かさない'); sound(T, map, '国名');
});

test('時代をしぼっているとき：見えていない国と国境には、触れない', () => {
  const { map, H } = fantasy(); const T0 = A.table(map, H); const b = border(T0); map.areas.forEach((a) => { if (A.keyOf(a) === b.otherKey) a.from = '王国暦300年'; });
  const see = (o) => !o.from; const s0 = shapes(map, b.otherKey); const T = A.table(map, H, '', null, see);
  assert.ok(!T.list.some((g) => g.key === b.otherKey)); assert.strictEqual(A.groups(map, see).length, A.groups(map).length - 1);
  A.apply(T, A.grow(T, b.key, b.line, 14)); assert.strictEqual(shapes(map, b.otherKey), s0, '隠れている国の形が変わった'); assert.notStrictEqual(A.at(T, b.line[1][0], b.line[1][1]), null); sound(T, map, '時代');
});

test('国の上に重ねた領域・生き物のすみか：それだけを直し、国の境には触れない', () => {
  const { map, H } = fantasy(5, 'm'); const T0 = A.table(map, H); const b = border(T0); const p = deep(T0, b.r); const r = Math.min(40, p.r * 0.7);
  map.areas.push({ id: 'ov', points: circle(p.x, p.y, r), color: '#2a9d8f', opacity: 0.4, name: '交易の範囲', land: true }, { id: 'cr', points: circle(p.x + 10, p.y, r), color: '#6a4c93', opacity: 0.3, name: '', creature: 'c1' });
  const T = A.table(map, H); assert.ok(T.over.has('ov') && T.over.has('cr') && !T.list.some((g) => g.key === 'ov' || g.key === 'cr')); assert.strictEqual(sum(T), sum(T0), '重ねた領域は、国の広さを変えない');
  const n0 = JSON.stringify(map.areas.filter((a) => a.gen === 'country')); const l0 = JSON.stringify(map.lines);
  for (const key of ['ov', 'cr']) { const O = A.table(map, H, key, T.land); const c0 = A.counts(O)[0]; A.apply(O, A.grow(O, key, [[p.x, p.y], [p.x + r * 2, p.y]], 10)); assert.ok(A.counts(O)[0] > c0, key); sound(O, map, key); }
  assert.strictEqual(JSON.stringify(map.areas.filter((a) => a.gen === 'country')), n0); assert.strictEqual(JSON.stringify(map.lines), l0, '国境の線は、そのまま');
  assert.ok(map.areas.filter((a) => A.keyOf(a) === 'cr').every((a) => a.creature === 'c1' && !a.land), 'すみかの生き物は、そのまま'); assert.ok(!A.fixed({ id: 'x', points: [] }) && A.fixed({ id: 'x', gen: 'country' }) && A.fixed({ id: 'x', group: 'g' }));
});

test('名前や色を変えただけのときは、表を作り直さずに合わせられる', () => {
  const { map, H } = fantasy(); const T = A.table(map, H); const g = T.list[0]; map.areas = map.areas.map((a) => (A.keyOf(a) === g.key ? Object.assign({}, a, { name: '月の国', color: '#112233' }) : a));
  A.refresh(T); assert.ok(T.list[0].name === '月の国' && T.list[0].color === '#112233' && T.list[0].areas.every((a) => map.areas.includes(a)));
});

test('でたらめに60回直しても、形・国境・国名がおかしくならない', () => {
  let sd = 7; const rnd = () => { sd = (sd * 1103515245 + 12345) % 2147483648; return sd / 2147483648; };
  const { map, H } = fantasy(9); let T = A.table(map, H); let last = 0;
  for (let i = 0; i < 60; i++) {
    const n = A.counts(T); const alive = T.list.map((_, r) => r).filter((r) => n[r] > 40); if (alive.length < 2) break;
    const r = alive[Math.floor(rnd() * alive.length)]; const cells = []; for (let k = 0; k < T.lab.length; k++) if (T.lab[k] === r && T.land[k] === 1) cells.push(k);
    const k = cells[Math.floor(rnd() * cells.length)]; const p = [(k % T.w + 0.5) * T.px, (Math.floor(k / T.w) + 0.5) * T.px]; const a = rnd() * 6.283; const path0 = Array.from({ length: 12 }, (_, j) => [p[0] + Math.cos(a) * j * 9, p[1] + Math.sin(a) * j * 9 + Math.sin(j) * 8]);
    const op = ['grow', 'grow', 'erase', 'split', 'carve', 'merge'][Math.floor(rnd() * 6)]; const g = land('n' + i, '新国' + i); const before = sum(T); let C;
    if (op === 'grow') C = A.grow(T, T.list[r].key, path0, 5 + rnd() * 25); else if (op === 'erase') C = A.erase(T, path0, 4 + rnd() * 10); else if (op === 'split') C = A.split(T, T.list[r].key, [[p[0] - Math.cos(a) * 500, p[1] - Math.sin(a) * 500], [p[0] + Math.cos(a) * 500, p[1] + Math.sin(a) * 500]], g);
    else if (op === 'carve') C = A.carve(T, circle(p[0], p[1], 12 + rnd() * 30), g); else { const q = A.neighbors(T, r); if (!q.length) continue; C = A.merge(T, T.list[r].key, T.list[q[0]].key); }
    A.apply(T, C); last = i; if (op !== 'erase') assert.ok(sum(T) >= before, `${i} ${op}：陸が減った`); sound(T, map, `${i} ${op}`); if (i % 10 === 9) { assert.ok(bare(T, map) < 0.05, `${i}：国境の線がない所 ${bare(T, map)}`); T = A.table(map, H, '', T.land); }
  }
  assert.ok(last > 40);
});

test('現実の地図：国の中の国（南アフリカの中のレソト）も選べて、直しても、まわりの国の形は変わらない', () => {
  const { map, H } = real('c:ZAF'); const T = A.table(map, H); const i = T.list.findIndex((g) => g.name === 'レソト'); assert.ok(i >= 0); const p = deep(T, i); assert.strictEqual(A.at(T, p.x, p.y).name, 'レソト');
  assert.strictEqual(A.keyOf(map.areas.slice().reverse().find((a) => A.inside(p.x, p.y, a))), T.list[i].key, '押すと、レソトが選ばれる');
  const zaf = T.list.find((g) => g.name === '南アフリカ' || /南アフリカ/.test(g.name)); assert.ok(zaf); assert.ok(A.outline(T, zaf.key).some((l) => A.inRing(p.x, p.y, l)) && A.outline(T, zaf.key).filter((l) => A.inRing(p.x, p.y, l)).length >= 2, '南アフリカを光らせると、レソトの所は抜ける');
  const keep = T.list.filter((g) => g.key !== zaf.key && g.name !== 'レソト').map((g) => [g.key, shapes(map, g.key)]); const n0 = byName(T);
  A.apply(T, A.grow(T, T.list[i].key, [[p.x, p.y], [p.x - p.r - 14, p.y]], 8)); assert.ok(byName(T)['レソト'] > n0['レソト']); assert.ok(map.areas.some((a) => A.keyOf(a) === zaf.key && a.holes && a.holes.length), '南アフリカに、レソトの形の穴'); keep.forEach(([k, s]) => assert.strictEqual(shapes(map, k), s)); sound(T, map, 'レソト');
  // 詳しい地図に切り出しても、穴が残る（中の国の所を、まわりの国の色で塗らない）
  const r = p.r + 60; const sub = E.regionMap(map, H, E.decodeBiomes(map.biome, map.gw * map.gh), { x0: p.x - r, y0: p.y - r * 0.7, x1: p.x + r, y1: p.y + r * 0.7 }, { name: '切り出し' }).map; const z = sub.areas.find((a) => A.keyOf(a) === zaf.key && a.holes); assert.ok(z, '切り出した地図の南アフリカに穴がない'); const cx = sub.gw * sub.cell / 2; const cy = sub.gh * sub.cell / 2; assert.ok(!A.inside(cx, cy, z) && z.holes.every((l) => l.every((q) => q[0] >= -1 && q[1] >= -1 && q[0] <= sub.gw * sub.cell + 1 && q[1] <= sub.gh * sub.cell + 1)));
});
