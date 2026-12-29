/*
 * 現実の地図のデータを作る道具：高さと、地面のようす（森・草地・砂漠・氷など）の、あらい格子。
 */
import fs from 'node:fs';
import { readPng } from './png.mjs';

/** メートルの高さの絵（Int16・メルカトル）を読む */
export function heightSource(file, z, tx0, ty0, w, h) {
  const b = fs.readFileSync(file); const D = new Int16Array(b.buffer, b.byteOffset, b.byteLength / 2); const n = 256 * 2 ** z; if (D.length !== w * h) throw new Error(file + ' の大きさが合わない');
  const X = (lon) => (lon + 180) / 360 * n - tx0 * 256; const Y = (lat) => { const s = Math.sin(Math.max(-85.05, Math.min(85.05, lat)) * Math.PI / 180); return (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * n - ty0 * 256; };
  return { D, w, h, n, X, Y, wrap: w === n, at: (lon, lat) => { const x = Math.floor(X(lon)); const y = Math.floor(Y(lat)); return D[Math.max(0, Math.min(h - 1, y)) * w + (w === n ? ((x % w) + w) % w : Math.max(0, Math.min(w - 1, x)))]; } };
}

const CURVE = [[0, 0.03], [50, 0.07], [200, 0.15], [500, 0.27], [900, 0.39], [1500, 0.52], [2200, 0.64], [3000, 0.76], [4000, 0.86], [5000, 0.93], [6500, 1]];
/** メートル → 夢筆の地図の高さ（0〜1）。山と平地の見分けがつくように、低い所を細かく */
export function curve(e) { if (e <= 0) return CURVE[0][1]; for (let i = 1; i < CURVE.length; i++) if (e <= CURVE[i][0]) { const [a, p] = CURVE[i - 1], [b, q] = CURVE[i]; return p + (q - p) * (e - a) / (b - a); } return 1; }
const smooth = (x, a, b) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/**
 * 高さの格子。box = [西, 南, 東, 北]、step = 1マスの度。land(lon, lat) が真の所だけ値を持つ（海は、となりの値でうめる）。
 * 山がちな所（25km のうちの高い所と低い所の差が大きい所）ほど高く、台地はなだらかに。
 * dome(lon, lat)：氷の下の高さしか分からない所（グリーンランド・南極）の、氷の表面の高さ（m）。無ければ null
 */
export function reliefGrid(src, box, step, land, dome) {
  const W = Math.round((box[2] - box[0]) / step); const H = Math.round((box[3] - box[1]) / step); const mean = new Float32Array(W * H), top = new Float32Array(W * H), low = new Float32Array(W * H), ok = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) { const la1 = box[3] - y * step; const y0 = Math.max(0, Math.floor(src.Y(la1))); const y1 = Math.max(y0 + 1, Math.ceil(src.Y(la1 - step))); for (let x = 0; x < W; x++) { const x0 = Math.floor(src.X(box[0] + x * step)); const x1 = Math.max(x0 + 1, Math.ceil(src.X(box[0] + (x + 1) * step))); let s = 0, n = 0, a = -1e9, b = 1e9; for (let j = y0; j < y1 && j < src.h; j++) for (let i = x0; i < x1; i++) { const k = src.wrap ? ((i % src.w) + src.w) % src.w : i; if (k < 0 || k >= src.w) continue; const v = src.D[j * src.w + k]; if (v <= 0) continue; s += v; n++; if (v > a) a = v; if (v < b) b = v; } const i = y * W + x; if (n) { mean[i] = s / n; top[i] = a; low[i] = b; ok[i] = 1; } } }
  const out = new Uint8Array(W * H); const set = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) { const lat = box[3] - (y + 0.5) * step; const c = Math.max(0.12, Math.cos(lat * Math.PI / 180)); const ry = Math.max(0, Math.round(12.5 / (111.2 * step))); const rx = Math.min(12, Math.max(0, Math.round(12.5 / (111.2 * step * c)))); for (let x = 0; x < W; x++) { const lon = box[0] + (x + 0.5) * step; const i = y * W + x; if (!land(lon, lat)) continue; const d = dome ? dome(lon, lat) : null; let h; if (d !== null) h = curve(d) * 0.66; else { let hi = -1e9, lo = 1e9; for (let j = -ry; j <= ry; j++) for (let k = -rx; k <= rx; k++) { const yy = y + j; if (yy < 0 || yy >= H) continue; let xx = x + k; if (src.wrap && W * step >= 359.9) xx = ((xx % W) + W) % W; if (xx < 0 || xx >= W) continue; const q = yy * W + xx; if (!ok[q]) continue; if (top[q] > hi) hi = top[q]; if (low[q] < lo) lo = low[q]; } const e = ok[i] ? 0.65 * mean[i] + 0.35 * top[i] : 5; const f = hi > lo ? smooth(hi - lo, 150, 1300) : 0; h = Math.max(0.03, curve(e) * (0.62 + 0.38 * f) + 0.05 * f); } out[i] = Math.max(1, Math.min(63, Math.round(h * 63))); set[i] = 1; } }
  // 海：3マスまで、となりの陸の値をのばす（岸で低くならないように）。その先は、左の値と同じ（小さく詰めるため）
  let front = set; for (let k = 0; k < 3; k++) { const nx = new Uint8Array(front); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = y * W + x; if (front[i]) continue; let s = 0, n = 0; for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) { const X = x + a, Y = y + b; if (X < 0 || Y < 0 || X >= W || Y >= H || !front[Y * W + X]) continue; s += out[Y * W + X]; n++; } if (n) { out[i] = Math.round(s / n); nx[i] = 1; } } front = nx; }
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = y * W + x; if (!front[i]) out[i] = x ? out[i - 1] : y ? out[i - W] : 0; }
  return { W, H, box, step, data: out };
}

/** 地面のようすの色（Natural Earth II）→ 種類。0 草地 1 まばらな林 2 林 3 森 4 密林 5 熱帯の林 6 乾いた草原 7 砂漠 8 半分砂漠 9 氷 10 ツンドラ 11 高い荒れ地 */
export const COVER = ['草地', 'まばらな林', '林', '森', '密林', '熱帯の林', '乾いた草原', '砂漠', '半分砂漠', '氷', 'ツンドラ', '高い荒れ地'];
export function coverOf(r, g, b, lat, e, lon) {
  const M = Math.max(r, g, b), m = Math.min(r, g, b), d = M - m; let h = 0; if (d) h = 60 * (M === r ? ((g - b) / d + 6) % 6 : M === g ? (b - r) / d + 2 : (r - g) / d + 4); const s = M ? d / M * 100 : 0; const v = M / 2.55; const A = Math.abs(lat);
  const cold = lat < -60 || A >= 78 || (A >= 74 && e > 300) || e > 2600 || (A >= 59.5 && (e > 700 || (lon > (lat < 75.5 ? -59 : -73) && lon < (lat < 67 ? -26 : -11)))) || (lat > 63.7 && lat < 65 && lon > -20.5 && lon < -14.8); // 氷でおおわれている所がある緯度・高さ（グリーンランドの南と、アイスランドの南東の、海の近くまでおりる氷をふくむ）
  if (h > 165 && h < 250) return v > 74 && s < 22 && cold ? 9 : -1; // 青い：氷か、海（海は使わない）
  if (A < 60 && h >= 120 && s < 34) return -1; // 岸：海の青と混ざった色
  if (v >= 80 && s < 14 && A >= 62 && e > 600) return 9; // 氷帽
  if (v >= 78 && s < 30 && A < 45 && h < 100) return 7; // とても明るい砂の色
  if (s < 16 && !(h > 75 && v < 62)) return A >= 62 || (A >= 57 && e > 700) ? 10 : e > 1400 ? 11 : A < 45 ? 7 : 0;
  if (h < 52 && v >= 69.5 && A < 52) return 7; if (h < 52 && v >= 66) return A < 47 ? 8 : 6;
  if (h < 58 && v >= 74) return A < 40 ? 8 : 6; if (h < 63.5 && v > 60) return 6;
  let F = Math.max(0, Math.min(1, (h - 72) / 25)) * Math.max(0, Math.min(1, (66 - v) / 9)); if (A > 49 && h >= 82) F = Math.min(1, F + 0.3); if (e > 300 && h >= 80) F = Math.min(1, F + 0.2); if (h >= 108 && v < 64) F = Math.max(F, 0.5);
  if (A < 23.5) return F > 0.55 ? 4 : F > 0.22 ? 5 : 0; return F > 0.55 ? 3 : F > 0.3 ? 2 : F > 0.12 ? 1 : 0;
}
/**
 * 色の絵だけでは決まらない所の直し：[西, 南, 東, 北, (もとの種類, 高さ m) => 直した種類]。
 * 小さな島は、絵では海の色にまぎれて種類が読めず、緯度だけで決まる（乾いた島まで、熱帯の林になる）。
 * また、明るい色の畑や草地が、砂漠に見える所がある。どこも、百科事典の記事で確かめた（README.md の「地面の種類の直し」）
 */
const dry = (v) => (v === 7 || v === 8 ? 6 : v); const green = (v) => (v < 3 || v === 6 ? 3 : v); const all = (k) => () => k;
const FIX = [
  [-25.6, 14.6, -22.5, 17.4, all(6)], // カーボベルデ（雨は年 130〜300mm）
  [52, 12, 54.7, 12.8, all(6)], // ソコトラ島（雨がごくわずか）
  [-70.2, 12.35, -69.8, 12.7, all(6)], [-69.3, 11.95, -68.1, 12.45, all(6)], // アルバ・キュラソー・ボネール（サボテンの島）
  [-92.1, -1.5, -89.1, 0.75, (v, e) => (e > 350 ? 5 : 6)], // ガラパゴス諸島（低い所は乾いた低木とサボテン、高い所は緑が濃い）
  [-14.7, 27.9, -13.3, 29.5, all(8)], // フエルテベントゥラ島・ランサローテ島（砂漠と半砂漠）
  [24.2, 36.3, 26.1, 37.7, all(6)], [24.66, 37.6, 25.4, 38, all(6)], [14.1, 35.7, 14.7, 36.1, all(1)], // キクラデス諸島（乾いた、やせた土地）・マルタ
  [-14.5, -8.1, -14.2, -7.8, all(11)], [-5.9, -16.1, -5.6, -15.8, all(6)], // アセンション島（溶岩と火山灰の荒れ地）・セントヘレナ（低い所は乾いた荒れ地、中ほどは牧草地）
  [-3.6, 58.65, -2.2, 59.5, all(0)], [-7.8, 56.7, -6.85, 58.6, all(0)], [-7.2, 57.7, -6.1, 58.6, all(0)], [68.4, -49.9, 70.7, -48.3, all(0)], // オークニー諸島・外ヘブリディーズ諸島・ケルゲレン諸島（木がほとんど生えていない）
  [-9.6, 36, 3.4, 43.9, dry], [-17.7, 12.2, -11.4, 16.6, dry], // スペイン・ポルトガル（中部と東部はステップ）、セネガル・ガンビア（丈の短い草原とサバナ）
  [35, 33, 36.1, 34.7, dry], [32.2, 34.5, 34.7, 35.8, (v) => (v === 7 || v === 8 ? 0 : v)], // レバノン・キプロス（メサオリア平野は、肥えた農地）
  [123.65, 24.24, 123.95, 24.45, all(4)], // 西表島（9割が亜熱帯の自然林）
  // 日本（森林率 67%）と北方四島：森にする。平らな所の木は、地図に描くときに少なくなる（js/realmap.js の trees）
  [122.8, 24, 131.4, 31.1, green], [128.5, 31, 129.7, 34.75, green], [129.6, 31, 132, 34.9, green], [131, 32.7, 142.3, 41.6, green], [139.3, 41.3, 149, 45.6, green], [142, 24.6, 142.4, 27.8, green],
];
export function coverGrid(file, step, land, heightAt) {
  const p = readPng(fs.readFileSync(file)); const W = Math.round(360 / step), H = Math.round(180 / step); const out = new Int8Array(W * H).fill(-1); const L = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const lon = -180 + (x + 0.5) * step, lat = 90 - (y + 0.5) * step; if (!land(lon, lat)) continue; L[y * W + x] = 1; const x0 = Math.floor(x * step / 360 * p.w), x1 = Math.max(x0 + 1, Math.round((x + 1) * step / 360 * p.w)), y0 = Math.floor(y * step / 180 * p.h), y1 = Math.max(y0 + 1, Math.round((y + 1) * step / 180 * p.h)); let r = 0, g = 0, b = 0, n = 0; for (let j = y0; j < y1; j++) for (let i = x0; i < x1; i++) { const k = (j * p.w + i) * p.n; r += p.data[k]; g += p.data[k + 1]; b += p.data[k + 2]; n++; } out[y * W + x] = coverOf(r / n, g / n, b / n, lat, heightAt(lon, lat), lon); }
  // 岸の点は海の青がまざって種類が決まらない → となりの陸の種類を使う
  for (let k = 0; k < 24; k++) { let left = 0; const nx = new Int8Array(out); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = y * W + x; if (out[i] >= 0 || (k > 2 && !L[i])) continue; const c = {}; let best = -1; for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) { const Y = y + b; if (Y < 0 || Y >= H) continue; const v = out[Y * W + ((x + a + W) % W)]; if (v < 0) continue; c[v] = (c[v] || 0) + 1; if (best < 0 || c[v] > c[best]) best = v; } if (best >= 0) nx[i] = best; else if (L[i]) left++; } out.set(nx); if (!left && k > 2) break; }
  // まわりに手がかりの無い、はなれ島：緯度で決める
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = y * W + x; if (!L[i] || out[i] >= 0) continue; const lat = 90 - (y + 0.5) * step, A = Math.abs(lat); out[i] = A < 23.5 ? 5 : A < 50 && lat > -45 ? 2 : A < 63 && lat > -53 ? 0 : A < 72 ? 10 : 9; }
  // まわりとちがいすぎる所：砂漠の岸や湖では、水の青がまざった色が、林に見える（カタール・バルハシ湖など）。緑の土地の中の、ぽつんとした明るい色は、砂漠ではない
  { const src = Int8Array.from(out); for (let y = 5; y < H - 5; y++) for (let x = 0; x < W; x++) { const i = y * W + x; const v = src[i]; const wood = v >= 2 && v <= 5; const sand = v === 7 || v === 8; if ((!L[i] && !wood) || (!wood && !sand)) continue; let t = 0, a = 0, d7 = 0, d8 = 0; for (let b = -5; b <= 5; b++) for (let k = -5; k <= 5; k++) { const j = (y + b) * W + ((x + k + W) % W); const u = src[j]; if (!L[j] || u < 0) continue; t++; if (u >= 2 && u <= 5) a++; else if (u === 7) d7++; else if (u === 8) d8++; } if (wood && t > 6 && d7 + d8 > t * 0.45 && a < t * 0.3 && !(y * step > 54 && y * step < 57 && x * step > 215 && x * step < 216.7)) /* レバノンの山は、杉の林 */ out[i] = d7 >= d8 ? 7 : 8; else if (sand && t > 12 && d7 + d8 < t * 0.1) out[i] = 6; } }
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = y * W + x; if (out[i] < 0) continue; const lon = -180 + (x + 0.5) * step, lat = 90 - (y + 0.5) * step; for (const [w, s, e, n, f] of FIX) if (lon >= w && lon <= e && lat >= s && lat <= n) { out[i] = f(out[i], heightAt(lon, lat)); break; } }
  // 海のマスも、近くの陸の種類にしておく（夢筆は、境目が四角く見えないように、少しずれた所を読むため。北へ行くほど、横のマスは小さい）
  for (let k = 0; k < 8; k++) { const nx = new Int8Array(out); for (let y = 0; y < H; y++) { const far = 3 / Math.max(0.3, Math.cos((90 - (y + 0.5) * step) * Math.PI / 180)); if (k >= far) continue; for (let x = 0; x < W; x++) { const i = y * W + x; if (out[i] >= 0) continue; const w = (a, b) => { const Y = y + b; return Y < 0 || Y >= H ? -1 : out[Y * W + ((x + a + W) % W)]; }; let v = Math.max(w(-1, 0), w(1, 0)); if (v < 0 && k < 3) v = Math.max(w(0, -1), w(0, 1), w(-1, -1), w(1, 1), w(-1, 1), w(1, -1)); if (v >= 0) nx[i] = v; } } out.set(nx); }
  // ぽつぽつした1マスだけのちがいは、まわりにそろえる（小さく詰めるため）
  { const src = Int8Array.from(out); for (let y = 1; y < H - 1; y++) for (let x = 0; x < W; x++) { const i = y * W + x; if (src[i] < 0) continue; const c = new Map(); let best = src[i], bn = 0, same = 0; for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) { const v = src[(y + b) * W + ((x + a + W) % W)]; if (v < 0) continue; if (v === src[i]) same++; const n = (c.get(v) || 0) + 1; c.set(v, n); if (n > bn) { bn = n; best = v; } } if (same <= 2 && bn >= 4) out[i] = best; } }
  const d = new Uint8Array(W * H); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = y * W + x; d[i] = out[i] >= 0 ? out[i] : x ? d[i - 1] : 0; } return { W, H, step, data: d };
}
