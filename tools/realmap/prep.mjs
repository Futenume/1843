/*
 * 現実の地図のデータの材料を、build.mjs が読む形にする。
 *   node tools/realmap/prep.mjs lists   <材料のフォルダ>   … 集める高さのタイルの一覧（t5.list・t7.list・t9.list・t10.list）
 *   node tools/realmap/prep.mjs heights <材料のフォルダ>   … 集めたタイルを、1枚の高さの絵（e5.i16・e7.i16）にまとめる
 *   node tools/realmap/prep.mjs isles   <材料のフォルダ>   … 日本の小さな島の海岸線と山を、タイルから読み直す（isles.json。3分ほど）
 */
import fs from 'node:fs'; import path from 'node:path';
import * as T from './topo.mjs'; import * as I from './isles.mjs'; import * as N from './names.mjs'; import { readPng } from './png.mjs'; import { LAKES, ISLETS } from './japan.mjs'; import { curve } from './ground.mjs';

const [what, DIR] = process.argv.slice(2); if (!DIR) { console.error('lists か heights か isles と、材料のフォルダを書いてください'); process.exit(1); }
const at = (...p) => path.join(DIR, ...p);
const tileX = (lon, n) => (lon + 180) / 360 * n; const tileY = (lat, n) => { const s = Math.sin(lat * Math.PI / 180); return (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * n; };
const save = (name, set) => { fs.writeFileSync(at(name), [...set].join('\n') + '\n'); console.log(name, set.size ?? set.length, '枚'); };
const rect = (x0, x1, y0, y1) => { const o = []; for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) o.push(x + ' ' + y); return o; };

/** 読み直す島の一覧（日本） */
function islePlan() {
  const load = (n) => JSON.parse(fs.readFileSync(at('ne', n + '.geojson'), 'utf8')).features.filter((f) => f.geometry); const rings = (f) => T.polysOf(f.geometry).map((p) => p[0]); const C = load('ne_10m_admin_0_countries_jpn');
  const jp = rings(C.find((f) => f.properties.ADM0_A3 === 'JPN')); const others = C.filter((f) => ['KOR', 'PRK', 'CHN', 'RUS', 'TWN', 'PHL'].includes(f.properties.ADM0_A3)).flatMap(rings);
  return { jp, list: I.plan(jp, others, load('ne_10m_minor_islands').flatMap(rings), ISLETS.split('|').map((t) => { const [n, la, lo] = t.split(' '); return [n, +lo, +la]; })) };
}

if (what === 'lists') {
  save('t5.list', rect(0, 31, 0, 31)); // 世界（およそ5km）
  save('t7.list', rect(105, 119, 43, 57)); // 日本のまわり（およそ1km）
  // 日本の陸（およそ300m。川すじと、山の高さの確かめに）
  const n = 512; const J = JSON.parse(fs.readFileSync(at('ne', 'ne_10m_admin_0_countries_jpn.geojson'), 'utf8')).features.find((f) => f.properties.ADM0_A3 === 'JPN'); const S = new Set();
  for (const p of T.polysOf(J.geometry)) {
    const r = p[0]; if (T.ringArea(r) < 60) continue; const P = r.map(([x, y]) => [tileX(x, n), tileY(y, n)]); let b = [1e9, 1e9, -1e9, -1e9]; P.forEach(([x, y]) => { S.add(Math.floor(x) + ' ' + Math.floor(y)); b = [Math.min(b[0], x), Math.min(b[1], y), Math.max(b[2], x), Math.max(b[3], y)]; });
    const inside = (x, y) => { let c = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) if ((P[i][1] > y) !== (P[j][1] > y) && x < (P[j][0] - P[i][0]) * (y - P[i][1]) / (P[j][1] - P[i][1]) + P[i][0]) c = !c; return c; };
    for (let x = Math.floor(b[0]); x <= b[2]; x++) for (let y = Math.floor(b[1]); y <= b[3]; y++) if (inside(x + 0.5, y + 0.5) || inside(x + 0.02, y + 0.02) || inside(x + 0.98, y + 0.98)) S.add(x + ' ' + y);
  }
  save('t9.list', S);
  // 日本の湖（およそ150m。水面は平らなので、そこから湖の形を読む）
  const m = 1024; const L = new Set(); for (const [, lon, lat, km2] of LAKES) { const r = Math.sqrt(km2) * 1.3 / 111; const rx = r / Math.cos(lat * Math.PI / 180); rect(Math.floor(tileX(lon - rx, m)), Math.floor(tileX(lon + rx, m)), Math.floor(tileY(lat + r, m)), Math.floor(tileY(lat - r, m))).forEach((k) => L.add(k)); }
  const more = { 10: L, 11: new Set(), 12: new Set() }; for (const q of islePlan().list) for (const t of I.tilesOf(I.wider(q.win))) more[q.win.z].add(t); // 日本の小さな島（およそ30〜100m）
  save('t10.list', L); save('t11.list', more[11]); save('t12.list', more[12]);
} else if (what === 'isles') {
  const { jp, list } = islePlan(); const inn = (b, p) => p[0] > b[0] && p[0] < b[2] && p[1] > b[1] && p[1] < b[3]; const out = []; const why = {};
  for (const q of list) {
    const r = I.trace(DIR, q, jp.filter((v) => v !== q.near)); (why[r.why || 'よい'] ||= []).push((q.name || '') + q.at.map((v) => v.toFixed(2)).join(',')); if (!r.lands.length) continue;
    if (!jp.includes(q.near) && out.some((o) => o.lands.some((l) => r.lands.some((m) => I.share(m.ring, l, 14) > 0.2)))) continue; // もう取り出した島
    const all = r.lands.flatMap((l) => l.ring); const box = all.reduce((b, [x, y]) => [Math.min(b[0], x), Math.min(b[1], y), Math.max(b[2], x), Math.max(b[3], y)], [999, 999, -999, -999]); const a = r.lands.reduce((s, l) => s + l.area, 0);
    const own = N.JP_ISLANDS.some((v) => v[2].some((p) => r.lands.some((l) => I.inside(l.ring, ...p)))) || N.JP_GROUPS.some((v) => v[0] !== '南西諸島' && inn(v[2], q.at)); // 島だけの地図にできる島は、こまかく
    const rel = a > 5 ? I.isleRelief(r.S, box, own ? 40 : 20, curve) : null;
    out.push({ at: q.at.map((v) => +v.toFixed(4)), near: jp.includes(q.near) ? q.near[0] : null, name: q.name, area: +a.toFixed(2), lands: r.lands.map((l) => I.thin(l.ring, own ? Math.max(0.03, Math.min(0.12, 0.0045 * Math.sqrt(l.area))) : Math.max(0.05, Math.min(0.15, 0.008 * Math.sqrt(l.area))))), relief: rel && rel.hi > 60 ? { box: rel.box, step: rel.step, W: rel.W, H: rel.H, hi: Math.round(rel.hi), data: Buffer.from(rel.data).toString('base64') } : null });
  }
  fs.writeFileSync(at('isles.json'), JSON.stringify(out)); console.log('島', out.length, '点', out.reduce((s, o) => s + o.lands.reduce((t, l) => t + l.length, 0), 0), '高さの格子', out.filter((o) => o.relief).length, 'のマス', out.reduce((s, o) => s + (o.relief ? o.relief.W * o.relief.H : 0), 0)); for (const k in why) if (k !== 'よい') console.log(k, why[k].join(' '));
} else if (what === 'heights') {
  for (const [z, x0, x1, y0, y1] of [[5, 0, 31, 0, 31], [7, 105, 119, 43, 57]]) {
    const W = (x1 - x0 + 1) * 256, H = (y1 - y0 + 1) * 256; const E = new Int16Array(W * H); let miss = 0;
    for (let tx = x0; tx <= x1; tx++) for (let ty = y0; ty <= y1; ty++) {
      const f = at('t' + z, tx + '_' + ty + '.png'); if (!fs.existsSync(f)) { miss++; continue; } const p = readPng(fs.readFileSync(f));
      for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) { const i = (y * 256 + x) * p.n; E[((ty - y0) * 256 + y) * W + (tx - x0) * 256 + x] = Math.round(p.data[i] * 256 + p.data[i + 1] + p.data[i + 2] / 256 - 32768); }
    }
    fs.writeFileSync(at('e' + z + '.i16'), Buffer.from(E.buffer)); console.log('e' + z + '.i16', W + '×' + H, miss ? '足りないタイル ' + miss : '');
  }
} else { console.error('lists か heights か isles を書いてください'); process.exit(1); }
