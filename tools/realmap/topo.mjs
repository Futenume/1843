/*
 * 現実の地図のデータを作る道具：国や都道府県の形を、となりどうしで共有する線（弧）に分けて、間引く。
 *
 * 国ごとに輪郭を持つと、国境の線を2回ずつ持つことになり、間引いたときに国と国の間にすき間ができる。
 * そこで、輪郭を「2つの国の境」「海岸」ごとの線に切り、同じ線は1本だけにしてから間引く（TopoJSON と同じ考え方）。
 */
export const Q = 1000; // 1度を何目盛りにするか（0.001度 ≒ 110m）
const R = 6371.0088;
const RAD = Math.PI / 180;

/** 経度・緯度の輪の面積（km²。球面の上で） */
export function ringArea(r) {
  let s = 0;
  for (let i = 0; i + 1 < r.length; i++) s += (r[i + 1][0] - r[i][0]) * (Math.sin(r[i][1] * RAD) + Math.sin(r[i + 1][1] * RAD)) / 2;
  return Math.abs(s) * RAD * R * R;
}
/** 2点の間の道のり（km。球面の上で） */
export function distKm(a, b) { const p = a[1] * RAD; const q = b[1] * RAD; const d = Math.sin((q - p) / 2) ** 2 + Math.cos(p) * Math.cos(q) * Math.sin((b[0] - a[0]) * RAD / 2) ** 2; return 2 * R * Math.asin(Math.min(1, Math.sqrt(d))); }
export const polysOf = (g) => (g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : []);

/** 目盛りに合わせる（続けて同じ点は1つに）。輪は [x, y, x, y, …]（最初の点は最後にくり返さない） */
export function quantRing(r) {
  const out = [];
  for (let i = 0; i < r.length; i++) {
    const x = Math.round(r[i][0] * Q); const y = Math.round(r[i][1] * Q); const n = out.length;
    if (n >= 2 && out[n - 2] === x && out[n - 1] === y) continue;
    out.push(x, y);
  }
  while (out.length > 2 && out[0] === out[out.length - 2] && out[1] === out[out.length - 1]) out.length -= 2;
  return out;
}
const keyOf = (x, y) => (x + 400000) * 400000 + (y + 100000);

/**
 * shapes: [{ rings: [[x,y,…], …] }]（quantRing をしたもの）
 * → { arcs: [Int32Array 風の配列], shapes: [{ rings: [[弧の番号（逆向きは ~番号）, …], …] }] }
 */
export function topology(shapes) {
  // 分かれ目の点：どの輪でも両どなりが同じ点は、線の途中。違えば、分かれ目
  const near = new Map(); const cut = new Set();
  for (const s of shapes) for (const r of s.rings) {
    const n = r.length / 2;
    for (let i = 0; i < n; i++) {
      const k = keyOf(r[i * 2], r[i * 2 + 1]); const p = (i + n - 1) % n; const q = (i + 1) % n;
      const a = keyOf(r[p * 2], r[p * 2 + 1]); const b = keyOf(r[q * 2], r[q * 2 + 1]); const lo = Math.min(a, b); const hi = Math.max(a, b);
      const had = near.get(k);
      if (!had) near.set(k, [lo, hi]); else if (had[0] !== lo || had[1] !== hi) cut.add(k);
    }
  }
  const arcs = []; const byKey = new Map();
  const add = (pts, closed) => {
    // 同じ線（逆向きもふくむ）が、もうあるか
    const n = pts.length / 2; let rev = false;
    if (closed) { // 輪だけの線：いちばん小さい点から始めて、向きをそろえる
      let m = 0; for (let i = 1; i < n - 1; i++) if (keyOf(pts[i * 2], pts[i * 2 + 1]) < keyOf(pts[m * 2], pts[m * 2 + 1])) m = i;
      const o = []; for (let i = 0; i < n - 1; i++) { const j = (m + i) % (n - 1); o.push(pts[j * 2], pts[j * 2 + 1]); } o.push(o[0], o[1]); pts = o;
      if (keyOf(pts[2], pts[3]) > keyOf(pts[(n - 2) * 2], pts[(n - 2) * 2 + 1])) rev = true;
    } else { const a = keyOf(pts[0], pts[1]); const b = keyOf(pts[(n - 1) * 2], pts[(n - 1) * 2 + 1]); if (a > b || (a === b && keyOf(pts[2], pts[3]) > keyOf(pts[(n - 2) * 2], pts[(n - 2) * 2 + 1]))) rev = true; }
    if (rev) { const o = []; for (let i = n - 1; i >= 0; i--) o.push(pts[i * 2], pts[i * 2 + 1]); pts = o; }
    const id = pts.join(',');
    let at = byKey.get(id);
    if (at === undefined) { at = arcs.length; arcs.push(pts); byKey.set(id, at); }
    return rev ? ~at : at;
  };
  const out = shapes.map((s) => ({ rings: s.rings.map((r) => {
    const n = r.length / 2; const cuts = [];
    for (let i = 0; i < n; i++) if (cut.has(keyOf(r[i * 2], r[i * 2 + 1]))) cuts.push(i);
    if (!cuts.length) return [add(r.concat([r[0], r[1]]), true)];
    const list = [];
    for (let c = 0; c < cuts.length; c++) {
      const a = cuts[c]; const b = c + 1 < cuts.length ? cuts[c + 1] : cuts[0] + n; const pts = [];
      for (let i = a; i <= b; i++) pts.push(r[(i % n) * 2], r[(i % n) * 2 + 1]);
      list.push(add(pts, false));
    }
    return list;
  }) }));
  return { arcs, shapes: out };
}

/** 点 p と線分 a-b の距離（km。経度は、その緯度での長さに直す。q = 1度を何目盛りにしたか） */
function segKm(px, py, ax, ay, bx, by, q) {
  const k = Math.cos(((ay + by) / 2 / q) * RAD); const U = 111.195 / q;
  const vx = (bx - ax) * k; const vy = by - ay; const wx = (px - ax) * k; const wy = py - ay; const l = vx * vx + vy * vy;
  let t = l > 0 ? (wx * vx + wy * vy) / l : 0; t = t < 0 ? 0 : t > 1 ? 1 : t;
  return Math.hypot(wx - vx * t, wy - vy * t) * U;
}
/** 線を間引く（Douglas–Peucker 法。tol はずれてよい距離 km。輪は、いちばん遠い点で2つに分けて間引く。q = 1度を何目盛りにしたか） */
export function simplify(pts, tol, q = Q) {
  const n = pts.length / 2; if (n <= 2) return pts.slice();
  const keep = new Uint8Array(n); keep[0] = keep[n - 1] = 1; const stack = [];
  const closed = pts[0] === pts[(n - 1) * 2] && pts[1] === pts[(n - 1) * 2 + 1];
  if (closed) {
    let far = 0; let best = -1;
    for (let i = 1; i < n - 1; i++) { const d = segKm(pts[i * 2], pts[i * 2 + 1], pts[0], pts[1], pts[0], pts[1], q); if (d > best) { best = d; far = i; } }
    keep[far] = 1; stack.push([0, far], [far, n - 1]);
  } else stack.push([0, n - 1]);
  while (stack.length) {
    const [a, b] = stack.pop(); let best = 0; let at = -1;
    for (let i = a + 1; i < b; i++) { const d = segKm(pts[i * 2], pts[i * 2 + 1], pts[a * 2], pts[a * 2 + 1], pts[b * 2], pts[b * 2 + 1], q); if (d > best) { best = d; at = i; } }
    if (at >= 0 && best > tol) { keep[at] = 1; stack.push([a, at], [at, b]); }
  }
  const out = []; for (let i = 0; i < n; i++) if (keep[i]) out.push(pts[i * 2], pts[i * 2 + 1]);
  if (closed && out.length / 2 < 4 && n >= 4) { // 島が線になってしまわないように、少なくとも三角形に
    const f = out[2] === undefined ? 1 : Math.max(1, Math.min(n - 2, [...Array(n).keys()].find((i) => pts[i * 2] === out[2] && pts[i * 2 + 1] === out[3]) || 1));
    let best = -1; let at = -1;
    for (let i = 1; i < n - 1; i++) { if (i === f) continue; const d = segKm(pts[i * 2], pts[i * 2 + 1], pts[0], pts[1], pts[f * 2], pts[f * 2 + 1], q); if (d > best) { best = d; at = i; } }
    if (at > 0) { const l = [0, f, at].sort((p, q) => p - q); return l.concat([0]).flatMap((i) => [pts[i * 2], pts[i * 2 + 1]]); }
  }
  return out;
}

/** 弧の並びを、1つの輪の点の並びに戻す（最初の点は最後にくり返さない） */
export function ringPoints(arcs, list) {
  const out = [];
  for (const a of list) {
    const p = arcs[a < 0 ? ~a : a]; const n = p.length / 2;
    if (a >= 0) for (let i = 0; i < n - 1; i++) out.push(p[i * 2], p[i * 2 + 1]);
    else for (let i = n - 1; i > 0; i--) out.push(p[i * 2], p[i * 2 + 1]);
  }
  return out;
}
