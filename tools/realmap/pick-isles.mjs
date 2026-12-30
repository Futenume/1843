/*
 * 外国の小さな島のうち、海岸線を読み直すものを選ぶ（日本の島は、prep.mjs が自分で選ぶ）。
 *   node tools/realmap/pick-isles.mjs <材料のフォルダ>   … tools/realmap/world-isles.txt を書きかえる
 *
 * 国・島・島のまとまりの地図の中で、いちばん細かいものを探し、Natural Earth の線が、地図の1マスの2倍より長くて角ばって見える島を選ぶ。
 * 1行に1つ：国のコード（「小さな島」のデータのものは、いちばん近い国）・経度・緯度（島の箱の真ん中）・km²・いちばん細かい地図の1マス（km）
 */
import fs from 'node:fs'; import path from 'node:path'; import zlib from 'node:zlib'; import { createRequire } from 'node:module';
import * as T from './topo.mjs'; import * as N from './names.mjs';
const DIR = process.argv[2]; if (!DIR) { console.error('材料のフォルダを書いてください'); process.exit(1); }
const ROOT = path.join(import.meta.dirname, '..', '..'); const req = createRequire(import.meta.url); globalThis.window = globalThis; req(path.join(ROOT, 'js/mapengine.js')); req(path.join(ROOT, 'js/realmap.js'));
const R = globalThis.Tsuzuri.RealMap; R.open(new Uint8Array(zlib.gunzipSync(fs.readFileSync(path.join(ROOT, 'data/realmap.bin')))));
// オーランド諸島と、そのまわりのフィンランドの島は、高さのデータでは、となりの島とつながって見える（岩の島が1万以上ある）。もとの線のままにする
const SKIP = ['ALD', 'FIN'];
const box = (r) => r.reduce((b, [x, y]) => [Math.min(b[0], x), Math.min(b[1], y), Math.max(b[2], x), Math.max(b[3], y)], [999, 999, -999, -999]); const RAD = Math.PI / 180;
// 目録の1つずつについて、地図の1マスの大きさと、入る範囲
const items = []; for (const g of R.GROUPS.map((q) => q[0] || q.id)) for (const it of R.list(g)) {
  if (['jp', 'ji', 'world'].includes(it.g) || items.some((q) => q.id === it.id)) continue; const v = R._t.windowOf(it, it.rings(), R.defaults(it)); if (v.world) continue;
  const M = R._t.mapper(v); const b = [999, 999, -999, -999]; const o = [0, 0]; for (const x of [0, v.gw / 2, v.gw]) for (const y of [0, v.gh / 2, v.gh]) { M.from(x, y, o); let lo = o[0]; if (b[0] < 900) { while (lo - b[0] > 180) lo -= 360; while (b[0] - lo > 180) lo += 360; } b[0] = Math.min(b[0], lo); b[2] = Math.max(b[2], lo); b[1] = Math.min(b[1], o[1]); b[3] = Math.max(b[3], o[1]); }
  items.push({ id: it.id, km: v.km, b });
}
const load = (n) => JSON.parse(fs.readFileSync(path.join(DIR, 'ne', n + '.geojson'), 'utf8')).features.filter((f) => f.geometry); const all = []; const use = new Map(); const key = (p) => p[0] + ',' + p[1];
for (const f of load('ne_10m_admin_0_countries_jpn')) { const c = N.MERGE[f.properties.ADM0_A3] || f.properties.ADM0_A3; for (const p of T.polysOf(f.geometry)) { for (const r of p) for (const v of new Set(r.map(key))) use.set(v, (use.get(v) || 0) + 1); all.push({ c, r: p[0], a: T.ringArea(p[0]), b: box(p[0]), minor: false }); } }
for (const f of load('ne_10m_minor_islands')) for (const p of T.polysOf(f.geometry)) all.push({ c: '', r: p[0], a: T.ringArea(p[0]), b: box(p[0]), minor: true });
const own = all.filter((s) => !s.minor); const out = [];
for (const s of all) {
  if (s.a < (s.minor ? 0.3 : 0.15) || s.a > 7000 || ['JPN', 'ATA'].includes(s.c) || N.SKIP.includes(s.c) || SKIP.includes(s.c)) continue; const m = [(s.b[0] + s.b[2]) / 2, (s.b[1] + s.b[3]) / 2]; let km = 9;
  for (const q of items) for (const sh of [0, 360, -360]) if (m[0] + sh > q.b[0] && m[0] + sh < q.b[2] && m[1] > q.b[1] && m[1] < q.b[3]) km = Math.min(km, q.km);
  let len = 0; for (let i = 1; i < s.r.length; i++) len += T.distKm(s.r[i - 1], s.r[i]); if (km > 1.2 || Math.sqrt(s.a) / km < 2.5 || len / (s.r.length - 1) / km < 2) continue;
  if (!s.minor && s.r.some((v) => use.get(key(v)) > 1)) continue; // ほかの国と、陸でつながっている
  if (s.minor) { let bd = 1e9; for (const q of own) { if (Math.max(q.b[0] - m[0], m[0] - q.b[2], 0) * Math.cos(m[1] * RAD) + Math.max(q.b[1] - m[1], m[1] - q.b[3], 0) > Math.min(bd, 1.5)) continue; for (const v of q.r) { const d = Math.hypot((v[0] - m[0]) * Math.cos(m[1] * RAD), v[1] - m[1]); if (d < bd) { bd = d; s.c = q.c; } } } if (!s.c || s.c === 'JPN' || SKIP.includes(s.c)) continue; }
  out.push([s.c, m[0].toFixed(3), m[1].toFixed(3), s.a.toFixed(1), km.toFixed(2)].join(' '));
}
fs.writeFileSync(path.join(import.meta.dirname, 'world-isles.txt'), out.sort().join('\n') + '\n'); console.log('読み直す外国の島', out.length);
