/*
 * 現実の地図のデータを作る道具：日本の川と湖。
 *
 * 川：高さのデータ（1点およそ250m）から、水が流れる道を求める。海から高いほうへ順に水を埋めていき
 *     （優先度つきの水埋め法 Barnes ほか 2014 の考え方）、各点がどこへ流れるかを決め、上流の面積を足し合わせる。
 *     平野では高さの差が小さくて道が決まらないので、japan.mjs の目印（via）にそって、みぞを掘ってから求める。
 * 湖：水面は高さが同じなので、湖の中の点から、同じ高さの所を広げて形にする。
 */
import fs from 'node:fs'; import path from 'node:path';
import * as T from './topo.mjs'; import { readPng } from './png.mjs'; import { RIVERS, LAKES } from './japan.mjs';

const N9 = 256 * 512; const lonX = (lon, n) => (lon + 180) / 360 * n; const latY = (lat, n) => { const s = Math.sin(lat * Math.PI / 180); return (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * n; };
const xLon = (x, n) => x / n * 360 - 180; const yLat = (y, n) => Math.atan(Math.sinh(Math.PI * (1 - 2 * y / n))) * 180 / Math.PI;
const D8 = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];

function heights(dir, box, polys) {
  const x0 = Math.floor(lonX(box[0], N9)), x1 = Math.ceil(lonX(box[2], N9)), y0 = Math.floor(latY(box[3], N9)), y1 = Math.ceil(latY(box[1], N9)); const W = x1 - x0, H = y1 - y0; const E = new Float32Array(W * H); const land = new Uint8Array(W * H);
  for (let tx = x0 >> 8; tx <= (x1 >> 8); tx++) for (let ty = y0 >> 8; ty <= (y1 >> 8); ty++) { const f = path.join(dir, tx + '_' + ty + '.png'); if (!fs.existsSync(f)) continue; const p = readPng(fs.readFileSync(f)); for (let y = 0; y < 256; y++) { const Y = ty * 256 + y - y0; if (Y < 0 || Y >= H) continue; for (let x = 0; x < 256; x++) { const X = tx * 256 + x - x0; if (X < 0 || X >= W) continue; const i = (y * 256 + x) * p.n; E[Y * W + X] = p.data[i] * 256 + p.data[i + 1] + p.data[i + 2] / 256 - 32768; } } }
  for (const poly of polys) { const rows = Array.from({ length: H }, () => []); for (const r of poly) for (let i = 0; i + 1 < r.length; i++) { let ax = lonX(r[i][0], N9) - x0, ay = latY(r[i][1], N9) - y0, bx = lonX(r[i + 1][0], N9) - x0, by = latY(r[i + 1][1], N9) - y0; if (ay === by) continue; if (ay > by) [ax, ay, bx, by] = [bx, by, ax, ay]; for (let y = Math.max(0, Math.ceil(ay - 0.5)); y < H && y + 0.5 < by; y++) if (y + 0.5 >= ay) rows[y].push(ax + (bx - ax) * (y + 0.5 - ay) / (by - ay)); } for (let y = 0; y < H; y++) { const l = rows[y].sort((a, b) => a - b); for (let k = 0; k + 1 < l.length; k += 2) for (let x = Math.max(0, Math.ceil(l[k] - 0.5)); x < W && x + 0.5 < l[k + 1]; x++) land[y * W + x] = 1; } }
  return { x0, y0, W, H, E, land };
}

/** 目印にそって、みぞを掘る（下流ほど低く） */
function burn(g, via) { const P = via.map(([a, b]) => [lonX(a, N9) - g.x0, latY(b, N9) - g.y0]); let base = -30; for (let i = 0; i + 1 < P.length; i++) { const [ax, ay] = P[i], [bx, by] = P[i + 1]; const n = Math.ceil(Math.hypot(bx - ax, by - ay) * 2); for (let k = 0; k <= n; k++) { const x = Math.floor(ax + (bx - ax) * k / n), y = Math.floor(ay + (by - ay) * k / n); if (x < 0 || y < 0 || x >= g.W || y >= g.H) continue; base += 0.002; const j = y * g.W + x; if (g.land[j]) g.E[j] = Math.min(g.E[j], base); } } }

function flow(g) {
  const { W, H, E, land } = g; const n = W * H; const S = 4, OFF = 200, B = 4100 * S; const head = new Int32Array(B).fill(-1), tail = new Int32Array(B).fill(-1), next = new Int32Array(n).fill(-1); const done = new Uint8Array(n); const par = new Int32Array(n).fill(-1); const ord = new Int32Array(n); let no = 0;
  const lev = (i) => Math.max(0, Math.min(B - 1, Math.round((Math.max(E[i], -40) + OFF) * S))); const push = (i, l) => { next[i] = -1; if (tail[l] < 0) head[l] = i; else next[tail[l]] = i; tail[l] = i; };
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = y * W + x; if (land[i]) continue; done[i] = 1; if (D8.some(([dx, dy]) => { const a = x + dx, b = y + dy; return a >= 0 && b >= 0 && a < W && b < H && land[b * W + a]; })) push(i, 0); }
  for (let l = 0; l < B;) { const i = head[l]; if (i < 0) { l++; continue; } head[l] = next[i]; if (head[l] < 0) tail[l] = -1; if (land[i]) ord[no++] = i; const x = i % W, y = (i / W) | 0; for (const [dx, dy] of D8) { const a = x + dx, b = y + dy; if (a < 0 || b < 0 || a >= W || b >= H) continue; const k = b * W + a; if (done[k]) continue; done[k] = 1; par[k] = i; push(k, Math.max(l, lev(k))); } }
  const acc = new Float32Array(n); for (let k = 0; k < no; k++) { const i = ord[k]; const px = 40075 / N9 * Math.cos(yLat(((i / W) | 0) + 0.5 + g.y0, N9) * Math.PI / 180); acc[i] = px * px; } for (let k = no - 1; k >= 0; k--) { const i = ord[k]; if (par[i] >= 0) acc[par[i]] += acc[i]; }
  return { par, acc };
}

export function rivers(dir, japan, log = () => {}) {
  // 大きい4つの島だけ（本州・北海道・九州・四国）。川の点にいちばん近い岸が、どの島のものかで分ける
  const big = japan.map((p) => ({ p, a: T.ringArea(p[0]) })).sort((a, b) => b.a - a.a).slice(0, 4).map(({ p }) => ({ p, box: p[0].reduce((s, [x, y]) => [Math.min(s[0], x - 0.05), Math.min(s[1], y - 0.05), Math.max(s[2], x + 0.05), Math.max(s[3], y + 0.05)], [999, 999, -999, -999]) }));
  const owner = (lo, la) => { let b = 0, bd = 1e9; big.forEach((q, i) => { let c = false; const r = q.p[0]; for (let k = 0, j = r.length - 1; k < r.length; j = k++) { if ((r[k][1] > la) !== (r[j][1] > la) && lo < (r[j][0] - r[k][0]) * (la - r[k][1]) / (r[j][1] - r[k][1]) + r[k][0]) c = !c; const d = Math.hypot((r[k][0] - lo) * 0.8, r[k][1] - la); if (d < bd) { bd = d; b = i; } } if (c) { bd = -1; b = i; } }); return b; };
  const out = []; const left = new Set(RIVERS.map((r) => r[0]));
  for (let n = 0; n < big.length; n++) {
    const g = heights(dir, big[n].box, [big[n].p]); const mine = RIVERS.filter(([, , [a, b]]) => owner(a, b) === n); for (const r of mine) if (r[4] && r[4].via) burn(g, r[4].via);
    const f = flow(g); const used = new Map(); const at = (lo, la) => [Math.floor(lonX(lo, N9) - g.x0), Math.floor(latY(la, N9) - g.y0)]; const km = (i, x, y) => Math.hypot(i % g.W - x, ((i / g.W) | 0) - y) * 40075 / N9 * Math.cos(yLat(y + g.y0, N9) * Math.PI / 180);
    for (const [name, rank, [lo, la], area, o] of mine) {
      const [cx, cy] = at(lo, la); let best = -1, bs = 1e9; const R = 36; for (let y = Math.max(0, cy - R); y <= Math.min(g.H - 1, cy + R); y++) for (let x = Math.max(0, cx - R); x <= Math.min(g.W - 1, cx + R); x++) { const i = y * g.W + x; if (!g.land[i] || f.acc[i] < 60 || used.has(i)) continue; const s = Math.abs(Math.log(f.acc[i] / area)) * 12 + km(i, cx, cy); if (s < bs) { bs = s; best = i; } }
      if (best < 0) { log('川が見つからない: ' + name); continue; }
      // 河口（または合流）まで下る
      const down = []; let i = best, into = ''; for (let k = 0; k < 4000 && i >= 0; k++) { down.push(i); if (used.has(i)) { into = used.get(i); break; } if (!g.land[i]) break; i = f.par[i]; }
      // いちばん流れの大きいほうへ、上る
      const kids = (j) => { let b = -1, ba = 0; const x = j % g.W, y = (j / g.W) | 0; for (const [dx, dy] of D8) { const a = x + dx, c = y + dy; if (a < 0 || c < 0 || a >= g.W || c >= g.H) continue; const k = c * g.W + a; if (g.land[k] && f.par[k] === j && f.acc[k] > ba) { ba = f.acc[k]; b = k; } } return b; };
      const up = []; const min = Math.max(24, Math.min(90, area * 0.02)); const end = o && o.end ? at(...o.end) : null; let j = kids(best), last = end ? km(best, end[0], end[1]) : 0, got = false; while (j >= 0 && f.acc[j] > min && !used.has(j)) { up.push(j); if (end) { const d = km(j, end[0], end[1]); if (d < 2.2) got = true; if (got && d > last) break; last = d; } j = kids(j); }
      const all = up.reverse().concat(down); for (const k of all) if (!used.has(k)) used.set(k, name); const ratio = f.acc[best] / area; if (ratio < 0.8 || ratio > 1.25 || (end && !got)) log('▲ ' + name + '：流域 ' + Math.round(f.acc[best]) + '（知られている値 ' + area + '）' + (end && !got ? ' 終わりの点に届かない' : ''));
      left.delete(name); out.push({ name, rank, into, area: Math.round(f.acc[best]), pts: all.map((k) => [xLon(k % g.W + 0.5 + g.x0, N9), yLat(((k / g.W) | 0) + 0.5 + g.y0, N9)]) });
    }
  }
  if (left.size) log('入らなかった川: ' + [...left].join('、')); return out;
}
/** 形の大きさを、知られている面積に合わせる（真ん中から、同じ割合で広げる・縮める） */
const fitArea = (ring, area) => { const k = Math.max(0.78, Math.min(1.22, Math.sqrt(area / T.ringArea(ring)))); let x = 0, y = 0; for (const p of ring) { x += p[0]; y += p[1]; } x /= ring.length; y /= ring.length; return ring.map((p) => [x + (p[0] - x) * k, y + (p[1] - y) * k]); };
export function lakes(dir, log = () => {}) {
  const n = 256 * 1024; const cache = new Map(); const tile = (x, y) => { const k = x + '_' + y; if (!cache.has(k)) { const f = path.join(dir, k + '.png'); cache.set(k, fs.existsSync(f) ? readPng(fs.readFileSync(f)) : null); } return cache.get(k); };
  const at = (x, y) => { const t = tile(x >> 8, y >> 8); if (!t) return null; const i = ((y & 255) * 256 + (x & 255)) * t.n; return t.data[i] * 256 + t.data[i + 1] + t.data[i + 2] / 256 - 32768; }; const out = [];
  for (const [name, lo, la, area, how, rank] of LAKES) {
    if (!how) continue; if (Array.isArray(how)) { const ring = [...how, how[0]]; const a = T.ringArea(ring); if (Math.abs(a / area - 1) > 0.6) log('▲ 湖 ' + name + '：' + a.toFixed(1) + '（知られている値 ' + area + '）'); out.push({ name, rank, ring: fitArea(ring, area) }); continue; }
    const sx = Math.floor(lonX(lo, n)), sy = Math.floor(latY(la, n)); const v = []; for (let y = -3; y <= 3; y++) for (let x = -3; x <= 3; x++) v.push(at(sx + x, sy + y)); v.sort((a, b) => a - b); const v0 = v[24]; const K = (x, y) => x * 1e6 + y; const S = new Set([K(sx, sy)]); const q = [[sx, sy]]; while (q.length && S.size < 80000) { const [x, y] = q.pop(); for (const [dx, dy] of D8.slice(0, 4)) { const X = x + dx, Y = y + dy; if (S.has(K(X, Y))) continue; const h = at(X, Y); if (h !== null && Math.abs(h - v0) <= 0.6) { S.add(K(X, Y)); q.push([X, Y]); } } }
    // 外がわを1点ぶん広げる（岸の点は、陸と水の間の高さになって落ちるため）
    const G = new Set(S); for (const k of S) { const x = Math.floor(k / 1e6), y = k % 1e6; for (const [dx, dy] of D8.slice(0, 4)) if ((at(x + dx, y + dy) ?? 1e9) < v0 + 12) G.add(K(x + dx, y + dy)); }
    const ring = outline(G).map(([x, y]) => [xLon(x, n), yLat(y, n)]); const a = T.ringArea(ring); if (Math.abs(a / area - 1) > 0.33) log('▲ 湖 ' + name + '：' + a.toFixed(1) + '（知られている値 ' + area + '）'); out.push({ name, rank, ring: fitArea(ring, area) });
  }
  return out;
}
/** 点の集まりの、いちばん長い外まわり */
function outline(G) { const K = (x, y) => x * 1e6 + y; const E = new Map(); const add = (a, b) => { const k = a[0] + ',' + a[1]; (E.get(k) || E.set(k, []).get(k)).push(b); }; for (const k of G) { const x = Math.floor(k / 1e6), y = k % 1e6; if (!G.has(K(x, y - 1))) add([x, y], [x + 1, y]); if (!G.has(K(x + 1, y))) add([x + 1, y], [x + 1, y + 1]); if (!G.has(K(x, y + 1))) add([x + 1, y + 1], [x, y + 1]); if (!G.has(K(x - 1, y))) add([x, y + 1], [x, y]); } let best = []; while (E.size) { const s = E.keys().next().value; const start = s.split(',').map(Number); let p = start; const r = [p]; for (;;) { const k = p[0] + ',' + p[1]; const l = E.get(k); if (!l) break; const q = l.pop(); if (!l.length) E.delete(k); r.push(q); p = q; if (p[0] === start[0] && p[1] === start[1]) break; } if (r.length > best.length) best = r; } return best; }
