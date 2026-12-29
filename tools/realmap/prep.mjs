/*
 * 現実の地図のデータの材料を、build.mjs が読む形にする。
 *   node tools/realmap/prep.mjs lists   <材料のフォルダ>   … 集める高さのタイルの一覧（t5.list・t7.list・t9.list・t10.list）
 *   node tools/realmap/prep.mjs heights <材料のフォルダ>   … 集めたタイルを、1枚の高さの絵（e5.i16・e7.i16）にまとめる
 */
import fs from 'node:fs'; import path from 'node:path';
import * as T from './topo.mjs'; import { readPng } from './png.mjs'; import { LAKES } from './japan.mjs';

const [what, DIR] = process.argv.slice(2); if (!DIR) { console.error('lists か heights と、材料のフォルダを書いてください'); process.exit(1); }
const at = (...p) => path.join(DIR, ...p);
const tileX = (lon, n) => (lon + 180) / 360 * n; const tileY = (lat, n) => { const s = Math.sin(lat * Math.PI / 180); return (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * n; };
const save = (name, set) => { fs.writeFileSync(at(name), [...set].join('\n') + '\n'); console.log(name, set.size ?? set.length, '枚'); };
const rect = (x0, x1, y0, y1) => { const o = []; for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) o.push(x + ' ' + y); return o; };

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
  save('t10.list', L);
} else if (what === 'heights') {
  for (const [z, x0, x1, y0, y1] of [[5, 0, 31, 0, 31], [7, 105, 119, 43, 57]]) {
    const W = (x1 - x0 + 1) * 256, H = (y1 - y0 + 1) * 256; const E = new Int16Array(W * H); let miss = 0;
    for (let tx = x0; tx <= x1; tx++) for (let ty = y0; ty <= y1; ty++) {
      const f = at('t' + z, tx + '_' + ty + '.png'); if (!fs.existsSync(f)) { miss++; continue; } const p = readPng(fs.readFileSync(f));
      for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) { const i = (y * 256 + x) * p.n; E[((ty - y0) * 256 + y) * W + (tx - x0) * 256 + x] = Math.round(p.data[i] * 256 + p.data[i + 1] + p.data[i + 2] / 256 - 32768); }
    }
    fs.writeFileSync(at('e' + z + '.i16'), Buffer.from(E.buffer)); console.log('e' + z + '.i16', W + '×' + H, miss ? '足りないタイル ' + miss : '');
  }
} else { console.error('lists か heights を書いてください'); process.exit(1); }
