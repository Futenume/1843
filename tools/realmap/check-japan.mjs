/*
 * japan.mjs の表に、書きまちがいがないかを確かめる。
 *   node tools/realmap/check-japan.mjs peaks <材料のフォルダ>           … 山：高さのタイル（t9）と、山の高さ・位置をくらべる
 *   node tools/realmap/check-japan.mjs towns <latest.csv>              … 町：住所の位置（Geolonia 住所データ・CC BY 4.0）とくらべる
 *   node tools/realmap/check-japan.mjs isles <latest.csv> [材料のフォルダ] … 小さな島：できあがった data/realmap.bin の島の都道府県と名前を、島の中の住所とくらべる
 *   node tools/realmap/check-japan.mjs more <localgovjp-utf8.csv> <latest.csv> … 市区町村の一覧の、役所の位置：まわりの住所が、その市区町村のものか（直しは pick-towns.mjs の FIX へ）
 * 住所のデータは、くらべるためだけに使う（夢筆には入れていない）。▲ の付いた行を、目で見て直す。
 */
import fs from 'node:fs'; import path from 'node:path'; import * as J from './japan.mjs'; import { readPng } from './png.mjs'; import { createRequire } from 'node:module'; import zlib from 'node:zlib'; import { fileURLToPath } from 'node:url';

const [what, SRC] = process.argv.slice(2); if (!SRC) { console.error('peaks か towns か isles か more と、くらべる相手を書いてください'); process.exit(1); }
const N = 256 * 512; const X = (lon) => (lon + 180) / 360 * N; const Y = (lat) => { const s = Math.sin(lat * Math.PI / 180); return (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * N; };
let bad = 0; let n = 0;
if (what === 'peaks') {
  const cache = new Map(); const at = (x, y) => { const k = (x >> 8) + '_' + (y >> 8); if (!cache.has(k)) { const f = path.join(SRC, 't9', k + '.png'); cache.set(k, fs.existsSync(f) ? readPng(fs.readFileSync(f)) : null); } const p = cache.get(k); if (!p) return null; const i = ((y & 255) * 256 + (x & 255)) * p.n; return p.data[i] * 256 + p.data[i + 1] + p.data[i + 2] / 256 - 32768; };
  for (const [name, , lon, lat, m] of J.PEAKS) {
    const cx = Math.floor(X(lon)); const cy = Math.floor(Y(lat)); const km = 40075 / N * Math.cos(lat * Math.PI / 180); const R = Math.ceil(0.7 / km); let near = -1e9; n++;
    for (let y = -R; y <= R; y++) for (let x = -R; x <= R; x++) if (Math.hypot(x, y) * km <= 0.7) near = Math.max(near, at(cx + x, cy + y) ?? -1e9);
    if (near < m - Math.max(220, m * 0.12)) { bad++; console.log('▲', name, '表', m + 'm', 'まわり 0.7km のいちばん高い所', Math.round(near) + 'm'); }
  }
} else if (what === 'more') {
  const cells = (l) => (l.match(/("([^"]|"")*"|[^,]*)(,|$)/g) || []).map((s) => s.replace(/,$/, '').replace(/^"|"$/g, '')); const km = (a, lo, la) => Math.hypot((a[0] - lo) * Math.cos(la * Math.PI / 180), a[1] - la) * 111.2;
  const grid = new Map(); const own = new Map(); const put = (m, k, a) => { if (!m.has(k)) m.set(k, []); m.get(k).push(a); }; const G = (v) => Math.floor(v * 10);
  for (const r of fs.readFileSync(process.argv[4], 'utf8').split('\n').slice(1)) { const c = cells(r); if (c.length < 14 || !+c[13]) continue; const a = [+c[13], +c[12], c[1], c[5].replace(/^.*郡/, '')]; put(grid, G(a[0]) + ',' + G(a[1]), a); put(own, a[2] + a[3], a); }
  const rows = fs.readFileSync(SRC, 'utf8').replace(/^\uFEFF/, '').split(/\r?\n/).filter(Boolean); const head = cells(rows.shift()); const at = (k) => head.indexOf(k);
  for (const c of rows.map(cells)) {
    const pref = c[at('pref')]; const city = c[at('city')].replace(/ /g, ''); const la = +c[at('lat')]; const lo = +c[at('lng')]; n++;
    const mine = own.get(pref + city) || [...own].filter(([k]) => k.startsWith(pref + city)).flatMap(([, v]) => v); if (!mine.length) { console.log('？', pref + city, '：住所の一覧に、同じ書き方の名前が無い'); continue; }
    const near = []; for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) (grid.get((G(lo) + i) + ',' + (G(la) + j)) || []).forEach((a) => near.push([km(a, lo, la), a])); near.sort((p, q) => p[0] - q[0]);
    const inn = near.slice(0, 5).some(([, a]) => a[2] === pref && a[3].startsWith(city)); const d = mine.reduce((m, a) => Math.min(m, km(a, lo, la)), 1e9); if (inn && d <= 2.5) continue;
    bad++; console.log('▲', pref + city, la.toFixed(3), lo.toFixed(3), 'いちばん近い、その町の住所まで ' + d.toFixed(1) + 'km', '近くにあるのは ' + (near[0] ? near[0][1][3] : 'なし'));
  }
} else if (what === 'isles') {
  const HERE = path.dirname(fileURLToPath(import.meta.url)); const req = createRequire(import.meta.url); globalThis.window = globalThis; req(path.join(HERE, '../../js/mapengine.js')); req(path.join(HERE, '../../js/realmap.js')); const R = globalThis.Tsuzuri.RealMap; R.open(new Uint8Array(zlib.gunzipSync(fs.readFileSync(path.join(HERE, '../../data/realmap.bin'))))); const D = R._t.data();
  const hit = (r, x, y) => { let c = false; for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) if ((r[i + 1] > y) !== (r[j + 1] > y) && x < (r[j] - r[i]) * (y - r[i + 1]) / (r[j + 1] - r[i + 1]) + r[i]) c = !c; return c; };
  const isles = JSON.parse(fs.readFileSync(path.join(process.argv[4] || '.', 'isles.json'), 'utf8')); const names = D.islets.concat(D.isles2); const all = []; for (const r of fs.readFileSync(SRC, 'utf8').split('\n').slice(1)) { const c = r.match(/("([^"]*)"|[^,]*)(,|$)/g); if (!c || c.length < 14) continue; const v = c.map((s) => s.replace(/,$/, '').replace(/^"|"$/g, '')); all.push([+v[13], +v[12], v[1], v[5], v[8]]); }
  const jp = D.shapes.map((s, i) => [s, i]).filter(([s]) => /^J/.test(s.c)); const rows = [];
  for (const o of isles) {
    const L = o.lands.map((l) => l.flat()); const b = L.flat().reduce((q, v, i) => { if (i % 2) { q[1] = Math.min(q[1], v); q[3] = Math.max(q[3], v); } else { q[0] = Math.min(q[0], v); q[2] = Math.max(q[2], v); } return q; }, [999, 99, -999, -99]); const mid = L[0]; const c0 = mid.reduce((q, v, i) => { q[i % 2] += v / (mid.length / 2); return q; }, [0, 0]);
    const inn = all.filter((a) => a[0] > b[0] && a[0] < b[2] && a[1] > b[1] && a[1] < b[3] && L.some((l) => hit(l, a[0], a[1]))); const count = {}; inn.forEach((a) => { count[a[2]] = (count[a[2]] || 0) + 1; }); const pref = Object.keys(count).sort((p, q) => count[q] - count[p])[0] || '';
    let own = ''; for (const [s, i] of jp) for (let k = 0; k < D.rings[i].length && !own; k++) { const b2 = R._t.info(i, k).box; if (c0[0] < b2[0] - 0.05 || c0[0] > b2[2] + 0.05 || c0[1] < b2[1] - 0.05 || c0[1] > b2[3] + 0.05 || R._t.info(i, k).area > 6000) continue; const r = Array.from(D.rings[i][k]).flatMap((v) => { const a = Array.from(D.arcs[v < 0 ? ~v : v]); if (v >= 0) return a.slice(0, -2); const q = []; for (let j = a.length - 2; j > 0; j -= 2) q.push(a[j], a[j + 1]); return q; }); if (hit(r, o.at[0], o.at[1]) || hit(r, c0[0], c0[1]) || hit(r, (L[0][0] + c0[0]) / 2, (L[0][1] + c0[1]) / 2)) own = s.n; }
    const nm = names.filter((q) => L.some((l) => hit(l, q[1], q[2]))).map((q) => q[0]); n++; if (pref && pref !== own) bad++; rows.push([o.area, (pref && pref !== own ? '▲ ' : '') + o.at.map((v) => v.toFixed(2)).join(',') + ' ' + o.area + 'km² ' + own + (pref && pref !== own ? '（住所は ' + pref + '）' : '') + ' 名前[' + nm.join('・') + '] ' + [...new Set(inn.map((a) => a[3].replace(/^.*郡/, '') + ' ' + a[4]))].slice(0, 5).join('／')]);
  }
  rows.sort((p, q) => q[0] - p[0]).forEach((r) => console.log(r[1]));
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
