/*
 * japan.mjs の表に、書きまちがいがないかを確かめる。
 *   node tools/realmap/check-japan.mjs peaks <材料のフォルダ>           … 山：高さのタイル（t9）と、山の高さ・位置をくらべる
 *   node tools/realmap/check-japan.mjs towns <latest.csv>              … 町：住所の位置（Geolonia 住所データ・CC BY 4.0）とくらべる
 * 住所のデータは、くらべるためだけに使う（夢筆には入れていない）。▲ の付いた行を、目で見て直す。
 */
import fs from 'node:fs'; import path from 'node:path'; import * as J from './japan.mjs'; import { readPng } from './png.mjs';

const [what, SRC] = process.argv.slice(2); if (!SRC) { console.error('peaks か towns と、くらべる相手を書いてください'); process.exit(1); }
const N = 256 * 512; const X = (lon) => (lon + 180) / 360 * N; const Y = (lat) => { const s = Math.sin(lat * Math.PI / 180); return (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * N; };
let bad = 0; let n = 0;
if (what === 'peaks') {
  const cache = new Map(); const at = (x, y) => { const k = (x >> 8) + '_' + (y >> 8); if (!cache.has(k)) { const f = path.join(SRC, 't9', k + '.png'); cache.set(k, fs.existsSync(f) ? readPng(fs.readFileSync(f)) : null); } const p = cache.get(k); if (!p) return null; const i = ((y & 255) * 256 + (x & 255)) * p.n; return p.data[i] * 256 + p.data[i + 1] + p.data[i + 2] / 256 - 32768; };
  for (const [name, , lon, lat, m] of J.PEAKS) {
    const cx = Math.floor(X(lon)); const cy = Math.floor(Y(lat)); const km = 40075 / N * Math.cos(lat * Math.PI / 180); const R = Math.ceil(0.7 / km); let near = -1e9; n++;
    for (let y = -R; y <= R; y++) for (let x = -R; x <= R; x++) if (Math.hypot(x, y) * km <= 0.7) near = Math.max(near, at(cx + x, cy + y) ?? -1e9);
    if (near < m - Math.max(220, m * 0.12)) { bad++; console.log('▲', name, '表', m + 'm', 'まわり 0.7km のいちばん高い所', Math.round(near) + 'm'); }
  }
} else {
  const by = {}; for (const r of fs.readFileSync(SRC, 'utf8').split('\n').slice(1)) { const c = r.match(/("([^"]*)"|[^,]*)(,|$)/g); if (!c || c.length < 14) continue; const v = c.map((s) => s.replace(/,$/, '').replace(/^"|"$/g, '')); ((by[v[1]] ||= {})[v[5]] ||= []).push([+v[13], +v[12]]); }
  const ALIAS = { 東京: ['千代田区'], 木曽: ['木曽郡木曽町'], 箱根: ['足柄下郡箱根町'], 隠岐の島: ['隠岐郡隠岐の島町'], 高野: ['伊都郡高野町'], 白川: ['大野郡白川村'], 白馬: ['北安曇郡白馬村'] };
  for (const pref in J.TOWNS) for (const t of J.TOWNS[pref].split('|')) {
    const [name, a, o] = t.replace('*', '').split(' '); const la = +a; const lo = +o; n++; const M = by[pref]; const keys = ALIAS[name] || Object.keys(M).filter((k) => k.startsWith(name + '市') || new RegExp('(^|郡)' + name + '(町|村)$').test(k)); if (!keys.length) { bad++; console.log('▲', pref, name, '住所のデータに見つからない'); continue; }
    const P = keys.flatMap((k) => M[k]).filter((p) => p[0] && p[1]); const c = Math.cos(la * Math.PI / 180) * 111.3; const S = P.length > 1500 ? P.filter((_, i) => i % 3 === 0) : P; let best = 0; let mid = null; // 住所がいちばん集まっている所を、町のまん中とみなす
    for (const p of S) { let k = 0; for (const q of S) if (Math.hypot((p[0] - q[0]) * c, (p[1] - q[1]) * 111.3) < 1.6) k++; if (k > best) { best = k; mid = p; } }
    const d = Math.hypot((mid[0] - lo) * c, (mid[1] - la) * 111.3); const near = P.reduce((m, p) => Math.min(m, Math.hypot((p[0] - lo) * c, (p[1] - la) * 111.3)), 1e9); if (d > 3.2 || near > 1.2) { bad++; console.log('▲', pref, name, 'ずれ', d.toFixed(1) + 'km', 'にぎわう所', mid[1].toFixed(2), mid[0].toFixed(2)); }
  }
}
console.log(n + '件のうち、確かめたい所 ' + bad + '件');
