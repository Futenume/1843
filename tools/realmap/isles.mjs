/*
 * 現実の地図のデータを作る道具：小さな島の、海岸線と山。
 *
 * Natural Earth は、小さな島の形がとても粗い（父島は14点、伊豆大島は15点）。そこで、高さのタイル（Terrain Tiles）から
 * 陸の形を読み直す。陸のかたまりを取り出して、そのふちを線にする。
 *
 * タイルの海には、目の粗い海底のデータ（ETOPO1。1点 2km ほど）を、なめらかに引きのばした値が入っている。
 * 岸のそばではそれが 0m より上になるので、「0m より上」で切ると、島がひとまわり（ひどい所では5割も）大きくなる。そこで、次のように見分ける：
 *   ・陸が SRTM・GMTED の所：陸の値は、きっちり整数。海の値には、はんぱが付く → 整数の所だけを陸にする
 *   ・陸がほかのデータ（ヨーロッパの EU-DEM、アメリカの 3DEP など）の所：陸の値にも、はんぱが付く
 *     → いくつかの切り方（2.2m・0.4m・「でこぼこ」のある所・「四すみの窓」で見た、でこぼこのある所）のうち、もとの広さにいちばん近いもの。
 *     引きのばした海の値は、とてもなめらか。急な島では、海の値が 80m をこえることもある（アメリカ領サモア）ので、高さだけでは切れない
 */
import fs from 'node:fs'; import path from 'node:path';
import { readPng } from './png.mjs'; import * as T from './topo.mjs';

const RAD = Math.PI / 180;
export const zoomOf = (km2) => (km2 < 260 ? 12 : km2 < 1300 ? 11 : 10);
const tx = (lon, n) => (lon + 180) / 360 * n; const ty = (lat, n) => { const s = Math.sin(lat * RAD); return (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * n; };
const boxOf = (r) => r.reduce((b, [x, y]) => [Math.min(b[0], x), Math.min(b[1], y), Math.max(b[2], x), Math.max(b[3], y)], [999, 999, -999, -999]);

/** 外国の島を読む、タイルの細かさ。フェロー諸島とマン島は、細かい段の海にむらや継ぎ目があるので、10段で読む */
export const zoomFor = (code, km2) => (code === 'FRO' || code === 'IMN' ? 10 : km2 < 700 ? 12 : km2 < 3000 ? 11 : 10);

/** 島の輪（または、名前の点）のまわりの窓：{ z, box } */
export function windowOf(ring, km2, z) {
  const b = boxOf(ring); const size = Math.max((b[2] - b[0]) * Math.cos(b[1] * RAD), b[3] - b[1]) * 111.2;
  const m = Math.max(2.2, Math.min(5, size * 0.07)) / 111.2; const mx = m / Math.cos((b[1] + b[3]) / 2 * RAD);
  return { z: z || zoomOf(km2), box: [b[0] - mx, b[1] - m, b[2] + mx, b[3] + m] };
}
export function tilesOf({ z, box }) {
  const n = 2 ** z; const o = [];
  for (let x = Math.floor(tx(box[0], n)); x <= tx(box[2], n); x++) for (let y = Math.floor(ty(box[3], n)); y <= ty(box[1], n); y++) o.push(x + ' ' + y);
  return o;
}

/** 窓の高さ（m）を読む。at(lon, lat) で値、X・Y で絵の座標 */
export function heights(dir, { z, box }) {
  const n = 2 ** z; const x0 = Math.floor(tx(box[0], n)); const x1 = Math.floor(tx(box[2], n)); const y0 = Math.floor(ty(box[3], n)); const y1 = Math.floor(ty(box[1], n));
  const w = (x1 - x0 + 1) * 256; const h = (y1 - y0 + 1) * 256; const D = new Float32Array(w * h);
  for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) {
    const p = readPng(fs.readFileSync(path.join(dir, 't' + z, x + '_' + y + '.png')));
    for (let j = 0; j < 256; j++) for (let i = 0; i < 256; i++) { const q = (j * 256 + i) * p.n; D[((y - y0) * 256 + j) * w + (x - x0) * 256 + i] = p.data[q] * 256 + p.data[q + 1] + p.data[q + 2] / 256 - 32768; }
  }
  const X = (lon) => (tx(lon, n) - x0) * 256; const Y = (lat) => (ty(lat, n) - y0) * 256;
  const lon = (x) => (x / 256 + x0) / n * 360 - 180; const lat = (y) => Math.atan(Math.sinh(Math.PI * (1 - 2 * (y / 256 + y0) / n))) / RAD;
  return { D, w, h, X, Y, lon, lat, px: 40075.017 * Math.cos((box[1] + box[3]) / 2 * RAD) / n / 256, view: [Math.floor(X(box[0])), Math.floor(Y(box[3])), Math.ceil(X(box[2])), Math.ceil(Y(box[1]))].map((v, i) => Math.max(0, Math.min((i & 1 ? h : w) - 1, v))) };
}

/** 陸の見分け方：whole = 整数の所・cut = 2.2m より上・low = 0.4m より上（低い島）・rough = でこぼこのある所・quad = 四すみの窓のどれで見ても、でこぼこのある所 */
export function maskOf(S, how) {
  const { D, w, h } = S; S.masks ||= {}; if (S.masks[how]) return S.masks[how]; if (how === 'quad') return (S.masks.quad = quad(S, 0.06, 0.3)); const M = new Uint8Array(w * h);
  if (how === 'whole') for (let i = 0; i < w * h; i++) M[i] = D[i] >= 1 && D[i] === Math.round(D[i]) ? 1 : 0;
  else if (how === 'cut' || how === 'low') { const t = how === 'cut' ? 2.2 : 0.4; for (let i = 0; i < w * h; i++) M[i] = D[i] > t ? 1 : 0; } else {
    // となりとの差の、そのまた差。まわり5×5の平均で見る
    const R = new Float32Array(w * h); for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { const i = y * w + x; R[i] = Math.min(3, Math.abs(D[i - 1] - 2 * D[i] + D[i + 1]) + Math.abs(D[i - w] - 2 * D[i] + D[i + w])); }
    const t = new Float32Array(w * h); for (let y = 0; y < h; y++) { let s = 0; for (let x = 0; x < w; x++) { s += R[y * w + x] - (x >= 5 ? R[y * w + x - 5] : 0); if (x >= 4) t[y * w + x - 2] = s / 5; } }
    for (let x = 0; x < w; x++) { let s = 0; for (let y = 0; y < h; y++) { s += t[y * w + x] - (y >= 5 ? t[(y - 5) * w + x] : 0); if (y >= 4 && s / 5 > 0.08 && D[(y - 2) * w + x] > 0.8) M[(y - 2) * w + x] = 1; } }
  }
  return (S.masks[how] = M);
}
/**
 * 四すみの窓：点の左上・右上・左下・右下の、6×6 の窓。それぞれの中で、となりどうしの差の、差の、差（3回の差）の大きさを平均する。
 * 引きのばした海の値は、坂になっていても、3回の差がほとんど 0。岸の段差のそばの海の点は、海がわの窓がなめらかなので、陸にまちがえない。
 */
function quad({ D, w, h }, thr, floor) {
  const N = 5; const W1 = w + 1; const A = new Float64Array(W1 * (h + 1)); const B = new Float64Array(W1 * (h + 1));
  for (let y = 0; y < h; y++) { let a = 0, b = 0; for (let x = 0; x < w; x++) { const i = y * w + x; if (x && x + 2 < w) a += Math.min(6, Math.abs(D[i + 2] - 3 * D[i + 1] + 3 * D[i] - D[i - 1])); if (y && y + 2 < h) b += Math.min(6, Math.abs(D[i + 2 * w] - 3 * D[i + w] + 3 * D[i] - D[i - w])); const k = (y + 1) * W1 + x + 1; A[k] = A[k - W1] + a; B[k] = B[k - W1] + b; } }
  const sum = (T, x0, y0, x1, y1) => T[(y1 + 1) * W1 + x1 + 1] - T[y0 * W1 + x1 + 1] - T[(y1 + 1) * W1 + x0] + T[y0 * W1 + x0]; const M = new Uint8Array(w * h);
  for (let y = N; y < h - N; y++) for (let x = N; x < w - N; x++) { const i = y * w + x; if (D[i] <= floor) continue; let lo = 1e9; for (const [ax, ay] of [[x - N, y - N], [x, y - N], [x - N, y], [x, y]]) lo = Math.min(lo, (sum(A, ax + 1, ay, ax + N - 2, ay + N) + sum(B, ax, ay + 1, ax + N, ay + N - 2)) / 36); if (lo > thr) M[i] = 1; }
  // まわりの海とつながっていない穴（陸の中の、平らな所）は、陸にする
  const sea = new Uint8Array(w * h); const q = []; const go = (i) => { if (!M[i] && !sea[i]) { sea[i] = 1; q.push(i); } }; for (let x = 0; x < w; x++) { go(x); go((h - 1) * w + x); } for (let y = 0; y < h; y++) { go(y * w); go(y * w + w - 1); }
  for (let k = 0; k < q.length; k++) { const c = q[k]; const x = c % w; if (x) go(c - 1); if (x < w - 1) go(c + 1); if (c >= w) go(c - w); if (c < w * (h - 1)) go(c + w); }
  for (let i = 0; i < w * h; i++) if (!M[i] && !sea[i] && D[i] > 0) M[i] = 1; return M;
}
/** 陸の値が、きっちり整数のデータか（見分け方を選ぶため）。はんぱの付くデータでは、整数になる点は 0.4% ほどしかない */
function isWhole(S) { let n = 0, k = 0; for (let i = 0; i < S.w * S.h; i++) if (S.D[i] > 12) { n++; if (S.D[i] === Math.round(S.D[i])) k++; } if (n < 60) { n = k = 0; for (let i = 0; i < S.w * S.h; i++) if (S.D[i] > 2.5) { n++; if (S.D[i] === Math.round(S.D[i])) k++; } } return k > n * 0.05; }

/** 細い所を消す：半径 r の円がまるごと入る所だけを残す */
function open(m, w, h, r) {
  const disc = []; for (let y = -Math.ceil(r); y <= r; y++) for (let x = -Math.ceil(r); x <= r; x++) if (x * x + y * y <= r * r) disc.push([x, y]);
  const run = (src, want) => { const o = new Uint8Array(w * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; let v = want; for (const [a, b] of disc) { const X = x + a, Y = y + b; const s = X < 0 || Y < 0 || X >= w || Y >= h ? 0 : src[Y * w + X]; if (s !== want) { v = 1 - want; break; } } o[i] = v; } return o; };
  return run(run(m, 1), 0);
}

/** 輪の中の点（絵の座標）を、横の並びごとに知らせる */
function fill(S, ring, w, h, vx, vy, hit) {
  const P = ring.map(([x, y]) => [S.X(x) - vx, S.Y(y) - vy]); const rows = new Map();
  for (let i = 0; i + 1 < P.length; i++) { let [ax, ay] = P[i]; let [bx, by] = P[i + 1]; if (ay === by) continue; if (ay > by) [ax, ay, bx, by] = [bx, by, ax, ay]; for (let y = Math.max(0, Math.ceil(ay - 0.5)); y < h && y + 0.5 < by; y++) (rows.get(y) || rows.set(y, []).get(y)).push(ax + (bx - ax) * (y + 0.5 - ay) / (by - ay)); }
  for (const [y, l] of rows) { l.sort((a, b) => a - b); for (let k = 0; k + 1 < l.length; k += 2) for (let x = Math.max(0, Math.ceil(l[k] - 0.5)); x < w && x + 0.5 < l[k + 1]; x++) hit(y * w + x); }
}
/** 陸続きに見える所を切り分ける：Natural Earth の輪（自分 own と、ほかの島・本土 rivals）の、どれに近いかで決める */
function mineOnly(S, m, w, h, vx, vy, own, rivals) {
  const lab = new Int16Array(w * h).fill(-1); rivals.forEach((r, i) => fill(S, r, w, h, vx, vy, (k) => { lab[k] = i + 1; })); fill(S, own, w, h, vx, vy, (k) => { lab[k] = 0; });
  let q = []; for (let i = 0; i < w * h; i++) if (lab[i] >= 0) q.push(i);
  while (q.length) { const nx = []; for (const c of q) { const x = c % w; const y = (c - x) / w; for (const [a, e] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const X = x + a, Y = y + e; if (X < 0 || Y < 0 || X >= w || Y >= h) continue; const j = Y * w + X; if (lab[j] < 0) { lab[j] = lab[c]; nx.push(j); } } } q = nx; }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; if (lab[i] !== 0) m[i] = 0; else for (let b = -2; b <= 2; b++) for (let a = -2; a <= 2; a++) { const X = x + a, Y = y + b; if (X >= 0 && Y >= 0 && X < w && Y < h && lab[Y * w + X] > 0) m[i] = 0; } }
}

/**
 * Natural Earth の線は、場所が 1〜2km ずれていることがある（フェロー諸島など）。窓の中の輪をまとめて動かし、陸の絵にいちばんよく重なるずれを返す：[経度, 緯度]
 */
function shiftOf(S, M, rings) {
  const [vx, vy, vX, vY] = S.view; const w = vX - vx + 1; const h = vY - vy + 1; const c = Math.max(1, Math.ceil(Math.max(w, h) / 220)); const W = Math.ceil(w / c); const H = Math.ceil(h / c); const F = new Float32Array(W * H).fill(-0.5); const N = new Uint8Array(W * H);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (M[(y + vy) * S.w + x + vx]) F[((y / c) | 0) * W + ((x / c) | 0)] += 1 / (c * c);
  const small = { X: (x) => (S.X(x) - vx) / c, Y: (y) => (S.Y(y) - vy) / c }; for (const r of rings) fill(small, r, W, H, 0, 0, (i) => { N[i] = 1; }); const on = []; for (let i = 0; i < W * H; i++) if (N[i]) on.push(i); if (on.length < 12) return [0, 0];
  const R = Math.ceil(2.6 / (S.px * c)); const score = (a, b) => { let s = 0; for (const i of on) { const x = i % W + a; const y = ((i / W) | 0) + b; s += x < 0 || y < 0 || x >= W || y >= H ? -0.3 : F[y * W + x]; } return s - on.length * 0.0015 * Math.hypot(a, b); };
  const s0 = score(0, 0); let best = [s0 + on.length * 0.04, 0, 0]; for (let b = -R; b <= R; b++) for (let a = -R; a <= R; a++) { if (Math.hypot(a, b) > R) continue; const s = score(a, b); if (s > best[0]) best = [s, a, b]; }
  const cx = (vx + vX) / 2; const cy = (vy + vY) / 2; return [S.lon(cx + best[1] * c) - S.lon(cx), S.lat(cy + best[2] * c) - S.lat(cy)];
}

/**
 * 窓の中の、陸のかたまり：[{ ring（閉じた輪。経度・緯度）, area（km²）, top（いちばん高い所・m）, hi（とげのような誤りの点をのぞいた、高い所・m）, edge（窓のふちに届いているか） }]
 * how = 陸の見分け方（maskOf）
 * せまい海峡は、タイルでは陸続きに見えることがある。幅 250m ほどより細い首では、別の島として切りはなす
 */
export function lands(S, split, min = 0.15, how = 'cut') {
  const [vx, vy, vX, vY] = S.view; const w = vX - vx + 1; const h = vY - vy + 1; const m = new Uint8Array(w * h); const M = maskOf(S, how);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) m[y * w + x] = M[(y + vy) * S.w + x + vx];
  if (split) mineOnly(S, m, w, h, vx, vy, split.own, split.rivals);
  const o = open(m, w, h, how === 'rough' ? 3.2 : S.px < 0.05 ? 2.3 : S.px < 0.1 ? 1.5 : 1); /* rough は、もとのデータの継ぎ目が、幅5マスの細い棒に見えるので、太めに消す */ const core = open(o, w, h, Math.max(1.5, 0.125 / S.px));
  const id = new Int32Array(w * h).fill(-1); const out = []; const D4 = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  const flood = (src) => { for (let s = 0; s < w * h; s++) { if (!src[s] || id[s] >= 0) continue; const n = out.length; const q = [s]; id[s] = n; for (let k = 0; k < q.length; k++) { const c = q[k]; const x = c % w; const y = (c - x) / w; for (const [a, e] of D4) { const X = x + a, Y = y + e; if (X < 0 || Y < 0 || X >= w || Y >= h) continue; const j = Y * w + X; if (src[j] && id[j] < 0) { id[j] = n; q.push(j); } } } out.push({ n, cells: 0, top: -1e9, edge: false, b: [w, h, 0, 0], v: [] }); } };
  flood(core);
  // 太い所から、まわりの細い所へ広げる。ちがうかたまりがぶつかった所は、海にする
  { let q = []; for (let i = 0; i < w * h; i++) if (id[i] >= 0) q.push(i); while (q.length) { const nx = []; for (const c of q) { const x = c % w; const y = (c - x) / w; for (const [a, e] of D4) { const X = x + a, Y = y + e; if (X < 0 || Y < 0 || X >= w || Y >= h) continue; const j = Y * w + X; if (o[j] && id[j] < 0) { id[j] = id[c]; nx.push(j); } } } q = nx; }
    const cut = []; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; if (id[i] < 0) continue; if ((x + 1 < w && id[i + 1] >= 0 && id[i + 1] !== id[i]) || (y + 1 < h && id[i + w] >= 0 && id[i + w] !== id[i])) cut.push(i); } for (const i of cut) { id[i] = -2; o[i] = 0; } }
  flood(o); // 細い所だけの、小さなかたまり
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const c = out[id[y * w + x]]; if (!c) continue; c.cells++; const v = S.D[(y + vy) * S.w + x + vx]; c.top = Math.max(c.top, v); c.v.push(v); if (!x || !y || x === w - 1 || y === h - 1) c.edge = true; c.b = [Math.min(c.b[0], x), Math.min(c.b[1], y), Math.max(c.b[2], x), Math.max(c.b[3], y)]; }
  return out.filter((c) => c.cells * S.px * S.px >= min).map((c) => { const ring = outline(id, w, h, c).map(([x, y]) => [S.lon(x + vx), S.lat(y + vy)]); c.v.sort((a, b) => a - b); return { ring, area: T.ringArea(ring), top: c.top, hi: c.v[Math.floor(c.v.length * 0.985)], edge: c.edge }; }).sort((a, b) => b.area - a.area)
    .filter((c, i, l) => !l.slice(0, i).some((d) => inside(d.ring, ...c.ring[0]) && inside(d.ring, ...c.ring[c.ring.length >> 1]))); // 大きなかたまりの輪の中（池の中の島のように見えた所）は、もう陸なので、いらない
}

/** かたまりの外側のふち。角ばらないように、まわり3×3の割合が半分になる所を通る（閉じた輪） */
function outline(id, w, h, c) {
  const [bx, by] = [c.b[0] - 3, c.b[1] - 3]; const W = c.b[2] - bx + 4; const H = c.b[3] - by + 4; const f = new Float32Array(W * H);
  const on = (x, y) => (x >= 0 && y >= 0 && x < w && y < h && id[y * w + x] === c.n ? 1 : 0);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let s = 0; for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) s += on(x + bx + a, y + by + b) * (a && b ? 1 : a || b ? 2 : 4); f[y * W + x] = s / 16 - 0.499; }
  // 四角ごとに、線が横切る辺をつなぐ
  const next = new Map(); const key = (x, y, d) => (y * W + x) * 2 + d; const pt = new Map();
  const cut = (x, y, d) => { const k = key(x, y, d); if (!pt.has(k)) { const a = f[y * W + x]; const b = d ? f[(y + 1) * W + x] : f[y * W + x + 1]; const t = a / (a - b); pt.set(k, d ? [x + bx + 0.5, y + by + 0.5 + t] : [x + bx + 0.5 + t, y + by + 0.5]); } return k; };
  for (let y = 0; y < H - 1; y++) for (let x = 0; x < W - 1; x++) {
    const v = [f[y * W + x], f[y * W + x + 1], f[(y + 1) * W + x + 1], f[(y + 1) * W + x]]; const s = v.map((q) => q > 0); if (s.every((q) => q === s[0])) continue;
    const E = [() => cut(x, y, 0), () => cut(x + 1, y, 1), () => cut(x, y + 1, 0), () => cut(x, y, 1)]; // 上・右・下・左
    // 陸を右手に見て進む向きに：辺 i（角 i と i+1 の間）で、海→陸に変わる所から入り、陸→海に変わる所へ出る
    const inn = []; const ex = []; for (let i = 0; i < 4; i++) { const a = s[i]; const b = s[(i + 1) & 3]; if (!a && b) inn.push(i); if (a && !b) ex.push(i); }
    for (const i of inn) { let e = ex[0]; if (ex.length > 1) { const mid = v[0] + v[1] + v[2] + v[3] > 0; e = mid ? ex.find((j) => j === ((i + 3) & 3)) : ex.find((j) => j === ((i + 1) & 3)); } next.set(E[i](), E[e]()); }
  }
  let best = []; const seen = new Set();
  for (const k0 of next.keys()) { if (seen.has(k0)) continue; const r = []; let k = k0; while (k !== undefined && !seen.has(k)) { seen.add(k); r.push(pt.get(k)); k = next.get(k); } if (r.length > best.length) best = r; }
  best.push(best[0]); return best;
}

/**
 * 読み直す島の一覧：[{ at（目じるしの点）, near（Natural Earth の輪。無ければ null）, area, win }]
 * japan = 日本の形の外側の輪、others = ほかの国の輪、minor = Natural Earth の「小さな島」の輪、names = [[名前, 経度, 緯度], …]
 */
export function plan(japan, others, minor, names) {
  const out = []; const mid = (r) => { const b = boxOf(r); return [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2]; };
  const gap = (list, p) => { let d = 1e9; for (const r of list) { const b = boxOf(r); if (Math.max(b[0] - p[0], p[0] - b[2], 0) * 0.8 + Math.max(b[1] - p[1], p[1] - b[3], 0) > Math.min(d, 6)) continue; for (const v of r) d = Math.min(d, Math.hypot((v[0] - p[0]) * Math.cos(p[1] * RAD), v[1] - p[1])); } return d; };
  for (const r of japan) { const a = T.ringArea(r); if (a > 0.5 && a < 5000) out.push({ at: mid(r), near: r, area: a }); }
  for (const r of minor) { const p = mid(r); const a = T.ringArea(r); if (p[0] < 122.5 || p[0] > 154.5 || p[1] < 20 || p[1] > 46 || a < 0.8) continue; if (gap(japan, p) > gap(others, p) || out.some((q) => Math.hypot(q.at[0] - p[0], q.at[1] - p[1]) < 0.012)) continue; out.push({ at: p, near: r, area: a }); }
  for (const [n, lon, lat] of names) { if (out.some((q) => q.near && (inside(q.near, lon, lat) || gap([q.near], [lon, lat]) < 0.012))) continue; out.push({ at: [lon, lat], near: null, area: 20, name: n }); }
  for (const q of out) q.win = q.near ? windowOf(q.near, q.area) : { z: 12, box: [q.at[0] - 0.075, q.at[1] - 0.062, q.at[0] + 0.075, q.at[1] + 0.062] };
  return out;
}
export const inside = (r, x, y) => { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) if ((r[i][1] > y) !== (r[j][1] > y) && x < (r[j][0] - r[i][0]) * (y - r[i][1]) / (r[j][1] - r[i][1]) + r[i][0]) c = !c; return c; };

/** 島の輪 a のうち、輪 b の中に入る割合 */
export function share(a, b, n = 26) { const q = boxOf(a); let s = 0, t = 0; for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const lo = q[0] + (q[2] - q[0]) * (x + 0.5) / n, la = q[1] + (q[3] - q[1]) * (y + 0.5) / n; if (!inside(a, lo, la)) continue; s++; if (inside(b, lo, la)) t++; } return s ? t / s : 0; }

/**
 * 1つの島を読み直す：{ lands: [{ ring, area, top, hi }], why（使えなかったわけ。使えたら空）, how（見分け方）, rest（窓の中の、ほかの陸） }
 * rivals = そばの、ほかの島と本土の輪（Natural Earth）
 */
export function trace(dir, q, rivals) {
  const sum = (l) => l.reduce((a, v) => a + v.area, 0); const go = (how) => Object.assign(traceAt(dir, q, rivals, how), { how }); const goal = q.real || q.area; let quadT = null;
  // まわりの島が窓のふちで切れているときは、ひとまわり広い窓で、まわりの島だけを取り出し直す
  const around = (t) => { if (!q.rest || !q.wide || !t.lands.length || !t.torn || t.win !== q.win) return t; const S = readAt(dir, wider(q.win)); return Object.assign(t, { restS: S, rest: lands(S, null, 0.15, t.how).filter((l) => !l.edge && !t.lands.some((m) => share(l.ring, m.ring) > 0.2 || share(m.ring, l.ring) > 0.2)) }); };
  if (isWhole(readAt(dir, q.win))) {
    const t = go('whole'); if (!q.rest) return t; // 日本
    // となりの島だけが整数のデータで、この島はちがうことがある（米領のセント・ジョン島など）。整数の所だけでは、ずっと小さくなるなら、ほかの見分け方にする
    quadT = go('quad'); if (t.lands.length && sum(t.lands) > 0.45 * sum(quadT.lands)) return around(t);
  }
  // 山のある島は、四すみの窓がいちばん正しい（広さの分かっている島で、ほんとうの 1.00〜1.06 倍）。平らな島では、岸のそばのなめらかな畑を落とすので、もとの広さにいちばん近いものにする
  if (q.near || q.real) { quadT ||= go('quad'); const k = sum(quadT.lands) / goal; if (k > 0.85 && k < 1.25 && Math.max(...quadT.lands.map((l) => l.hi)) >= 100) return around(quadT); }
  let best = null; for (const how of ['cut', 'rough', 'low', 'quad']) { const t = how === 'quad' && quadT ? quadT : go(how); if (!t.lands.length) { best ||= t; continue; } const far = Math.abs(Math.log(sum(t.lands) / goal)); if (!best || !best.lands.length || ((q.near || q.real) && far < best.far)) best = Object.assign(t, { far }); }
  return around(best);
}
let memo = null; const readAt = (dir, win) => { const k = win.z + ' ' + win.box; if (!memo || memo.k !== k) memo = { k, S: heights(dir, win) }; return memo.S; };
function traceAt(dir, q, rivals, how) {
  const p = q.at; let win = q.win; const sum = (l) => l.reduce((a, v) => a + v.area, 0); let mine = q.near; let foes = rivals;
  const settle = () => { if (!q.near || !q.rest) return; const b = win.box; const [a, e] = shiftOf(S, maskOf(S, how), [q.near, ...rivals.filter((r) => { const c = boxOf(r); return c[0] < b[2] && c[2] > b[0] && c[1] < b[3] && c[3] > b[1]; })]); const mv = (r) => (a || e ? r.map(([x, y]) => [x + a, y + e]) : r); mine = mv(q.near); foes = rivals.map(mv); };
  const pick = (L) => {
    const use = q.near ? L.filter((l) => share(mine, l.ring) > 0.12 || (q.rest && l.area < q.area && share(l.ring, mine) > 0.5)) : L.filter((l) => inside(l.ring, ...p)); if (use.length) return use;
    const d = (l) => Math.min(...l.ring.map((v) => Math.hypot((v[0] - p[0]) * Math.cos(p[1] * RAD), v[1] - p[1]))) * 111.2;
    // 名前の点だけがある島：その点が、海岸線の少し外に出ていることがある（1.2km まで）
    if (!q.near) { const by = L.filter((l) => !l.edge && d(l) < 1.2).sort((a, b) => d(a) - d(b))[0]; if (by) return [by]; }
    return L.filter((l) => !l.edge && l.area > q.area * 0.3 && l.area < (q.near ? q.area * 3.2 : 400)).map((l) => ({ l, d: d(l) })).filter((v) => v.d < 7).sort((a, b) => a.d - b.d).slice(0, 1).map((v) => v.l);
  };
  let S = readAt(dir, win); settle(); let L = lands(S, null, 0.15, how); let use = pick(L); const bad = () => use.some((l) => l.edge || (q.near && foes.some((r) => T.ringArea(r) > 0.5 && share(r, l.ring) > 0.3)));
  if (use.some((l) => l.edge) && q.wide !== false) { win = wider(win); S = readAt(dir, win); settle(); L = lands(S, null, 0.15, how); use = pick(L); }
  let why = '';
  if (bad() && q.near) { const b = win.box; const near = foes.filter((r) => { const c = boxOf(r); return c[0] < b[2] && c[2] > b[0] && c[1] < b[3] && c[3] > b[1]; }); use = pick(lands(S, { own: mine, rivals: near }, 0.15, how)).filter((l) => !l.edge); why = '切り分けた'; }
  if (!use.length) return { lands: [], why: '見つからない' };
  if (q.near && !q.rest && sum(use) < q.area * 0.6) return { lands: [], why: '小さすぎる' };
  return { lands: use, why, S, win, torn: L.some((l) => !use.includes(l) && l.edge), rest: L.filter((l) => !use.includes(l) && !l.edge) };
}
export const wider = ({ z, box: b }) => { const gx = (b[2] - b[0]) * 0.45; const gy = (b[3] - b[1]) * 0.45; return { z, box: [b[0] - gx, b[1] - gy, b[2] + gx, b[3] + gy] }; };

/** 点の列（経度・緯度の輪）を間引く。tol は km */
export function thin(ring, tol) { const k = 1e5; const q = []; for (const [x, y] of ring) q.push(Math.round(x * k), Math.round(y * k)); const o = T.simplify(q, tol, k); const r = []; for (let i = 0; i < o.length; i += 2) r.push([o[i] / k, o[i + 1] / k]); return r; }

const smooth = (x, a, b) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
/**
 * 島の高さの、こまかい格子（ground.mjs の reliefGrid と同じ値。0〜63）。タイルには、とげのような誤りの点があるので、
 * マスの中の真ん中の値と、上から1割の値を使う。cells = 長い方を何マスにするか
 */
export function isleRelief(S, box, cells, curve, how = 'low') {
  const M = maskOf(S, how);
  const size = Math.max(box[2] - box[0], box[3] - box[1]); const step = Math.round(Math.max(0.0018, size / cells) * 1e4) / 1e4; const w = Math.floor((box[0] - step * 2) / step) * step; const n = Math.ceil((box[3] + step * 2) / step) * step;
  const W = Math.ceil((box[2] - w) / step) + 2; const H = Math.ceil((n - box[1]) / step) + 2; const med = new Float32Array(W * H).fill(-1); const top = new Float32Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const l = []; for (let j = Math.max(0, Math.floor(S.Y(n - y * step))); j < Math.min(S.h, Math.ceil(S.Y(n - (y + 1) * step))); j++) for (let i = Math.max(0, Math.floor(S.X(w + x * step))); i < Math.min(S.w, Math.ceil(S.X(w + (x + 1) * step))); i++) { if (M[j * S.w + i]) l.push(S.D[j * S.w + i]); } if (l.length < 2) continue; l.sort((a, b) => a - b); med[y * W + x] = l[l.length >> 1]; top[y * W + x] = l[Math.floor(l.length * 0.9)]; }
  const all = [...med].filter((v) => v >= 0).sort((a, b) => a - b); const hi = all[Math.floor(all.length * 0.995)] || 0; const f = smooth(hi, 150, 1300); const d = new Uint8Array(W * H); let ok = new Uint8Array(W * H);
  for (let i = 0; i < W * H; i++) if (med[i] >= 0) { const e = Math.min(hi * 1.25, 0.65 * med[i] + 0.35 * top[i]); d[i] = Math.max(1, Math.min(63, Math.round(Math.max(0.03, curve(e) * (0.62 + 0.38 * f) + 0.05 * f) * 63))); ok[i] = 1; }
  for (let k = 0; k < 3; k++) { const nx = Uint8Array.from(ok); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = y * W + x; if (ok[i]) continue; let s = 0, c = 0; for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) { const X = x + a, Y = y + b; if (X < 0 || Y < 0 || X >= W || Y >= H || !ok[Y * W + X]) continue; s += d[Y * W + X]; c++; } if (c) { d[i] = Math.round(s / c); nx[i] = 1; } } ok = nx; }
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = y * W + x; if (!ok[i]) d[i] = x ? d[i - 1] : y ? d[i - W] : 0; }
  return { box: [w, n - H * step, w + W * step, n].map((v) => Math.round(v * 1e4) / 1e4), step, W, H, hi, data: d };
}
