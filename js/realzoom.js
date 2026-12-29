/*
 * 夢筆 — 「現実の世界」の地図の拡大（こまかい地図を、見ている所だけ作る）
 *
 * もとの地図（1マスが数km〜95km）はそのままにして、拡大して見ている範囲だけを、もとのデータ（data/realmap.bin）から
 * こまかいマスで作り直す。これを「紙」と呼ぶ。倍率は 2・4・8… 倍（もとの地図の1マスを、2・4・8… に分ける）。
 *  ・保存するのは、もとの地図だけ。紙は、見るたびに同じ形にできる（地図ぜんぶで数えた番地から、ゆらぎや木の場所を決める）
 *  ・本人が変えた所（消した・動かした・名前を変えた・地形を塗った）は、紙でもそのまま。もとのデータで上書きしない
 *  ・紙の上で直したことは、もとの地図へ書き戻す（back）
 * 画面（js/views/map.js）にも通信にも触れない、計算だけの部品。画面を止めないように、js/realwork.js（別の作業場）でも動く
 */
(function (NS) {
  'use strict';

  const R = NS.RealMap; const K = R.KIT; const CELL = K.CELL; const RAD = Math.PI / 180;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const smooth = (v, a, b) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  const r1 = (v) => Math.round(v * 10) / 10;
  const EDGE = 0.003; // 高さの格子の、海の値（これより低ければ海）

  // ───────────────── もとの地図 ─────────────────
  /** もとの地図の範囲。目録から計算し直す（保存した数は丸めてあるため）。合わなければ、保存した数で */
  const bases = new Map();
  function baseOf(map) {
    const q = map.real; const key = [q.id, map.gw, map.gh, q.km, q.left, q.top].join();
    if (bases.has(key)) return bases.get(key);
    const it = R.item(q.id); let v = null;
    if (q.world) v = { world: true, gw: map.gw, gh: map.gh, km: 40030 / map.gw, lon0: 0, lat0: 0 };
    else {
      if (it) { v = K.windowOf(it, it.rings(), {}); if (v.gw !== map.gw || v.gh !== map.gh || Math.abs(v.km - q.km) > q.km * 1e-6 || Math.abs(v.left - q.left) > 0.06 || Math.abs(v.top - q.top) > 0.06) v = null; }
      if (!v) { const P = K.laea(q.lon0, q.lat0); v = { P, near: P.near, gw: map.gw, gh: map.gh, km: q.km, left: q.left, top: q.top, lon0: q.lon0, lat0: q.lat0 }; }
    }
    v.it = it; v.target = it ? it.rings() : null; v.M = K.mapper(v);
    v.home = !!it && (it.g === 'jp' || it.g === 'ji');
    // いちばん高い所（低い土地ばかりの国で、山が見えるように高さをのばす割合。もとの地図と同じ決め方）
    K.useReliefs(v, v.M); let top = 0; const p = [0, 0];
    for (let y = 1; y < v.gh; y += 2) for (let x = 1; x < v.gw; x += 2) { v.M.from(x, y, p); const r = K.reliefAt(p[0], p[1]); if (r > top) top = r; }
    v.kx = v.world ? clamp(0.6 / Math.max(0.2, top), 1, 1.4) : clamp(0.6 / Math.max(0.2, top), 1, 1.4);
    bases.set(key, v); if (bases.size > 6) bases.delete(bases.keys().next().value);
    return v;
  }

  // ───────────────── 倍率 ─────────────────
  /** その場所が日本の近くか（日本のデータは、ほかよりこまかい） */
  const inJapan = (lon, lat) => lon > 122.5 && lon < 149.5 && lat > 23.5 && lat < 46.2 && !(lon < 129.5 && lat > 34.9) && !(lon < 139 && lat > 40.5) && !(lon < 134 && lat > 37);
  /** ある所での、いちばん大きな倍率（2 の何乗か）。もとのデータより、ずっとこまかくはしない */
  function deepest(map, lon, lat) {
    const km = map.real.km; const fine = inJapan(lon, lat) ? 0.5 : 1.4;
    return clamp(Math.floor(Math.log2(km / fine) + 0.35), 0, 9);
  }

  /** 紙の範囲：倍率 f（2 の k 乗）で、もとの地図ぜんぶを数えた番地 X0, Y0 から gw × gh マス */
  function windowAt(base, f, X0, Y0, gw, gh, seed) {
    const p = [0, 0]; const at = (x, y) => { base.M.from((X0 + x) / f, (Y0 + y) / f, p); return [p[0], clamp(p[1], -89.99, 89.99)]; };
    const [lon0, lat0] = at(gw / 2, gh / 2); const P = K.laea(lon0, lat0); let reach = 0;
    for (let i = 0; i <= 4; i++) for (let j = 0; j <= 4; j++) if (!(i % 4) || !(j % 4)) { const [a, b] = at(gw * i / 4, gh * j / 4); reach = Math.max(reach, Math.acos(clamp(P.near(a, b), -1, 1))); }
    const v = { gw, gh, near: P.near, lon0, lat0, reach };
    if (base.world) { v.eq = { gw: base.gw, gh: base.gh, f, X0, Y0 }; v.km = base.km / f * Math.sqrt(Math.max(0.12, Math.cos(lat0 * RAD))); } else { v.P = base.P; v.km = base.km / f; v.left = base.left + X0 * v.km; v.top = base.top - Y0 * v.km; }
    v.sheet = look(base, v, f, X0, Y0, seed);
    return v;
  }

  // ───────────────── ゆらぎ（となりの紙・ほかの倍率とつながるように、決まった番地と距離で） ─────────────────
  function look(base, v, f, X0, Y0, seed) {
    const E = NS.MapEngine; const { gw, gh } = v; const M = K.mapper(v); const kmF = base.km / f; // 紙の1マス（km。縮める前）
    const ridged = (x, y) => 1 - Math.abs(E.vnoise(x, y) * 2 - 1);
    const s1 = seed % 97; const s2 = seed % 89; const s3 = seed % 71;
    // 尾根と谷：波の長さ 12・24・48… マス。倍率が変わっても、同じ波はもとの場所のまま
    const waves = []; for (let j = 0; j < 7; j++) waves.push({ km: 12 * kmF * 2 ** j, a: 0.085 / 2 ** j });
    const rough = (X, Y, step) => {
      const top = (step || 0.2) * 111; let sum = 0; // もとの格子が持っている形より、こまかい波だけを足す
      for (const w of waves) { if (w.km > top * 2.2) break; sum += (ridged(X * w.a + s1, Y * w.a + s2) - 0.56) * 0.3 * Math.min(1, (w.km / top) ** 0.55) * smooth(top * 2.2 - w.km, 0, top * 0.8); }
      return sum;
    };
    // 地面の種類の格子（27km ごと）の境目を、ゆがめて読む
    const unit = kmF; const bends = [[24, 26.4], [9, 9.2], [3.4, 3.2], [1.3, 1.1]].filter(([L], i) => i === 0 || L > unit * 2.6).map(([L, a]) => [unit / Math.max(L, unit * 4.6), Math.max(a, unit * 1.5) / unit]);
    const bend = (X, Y, q) => { let s = 0; for (let i = 0; i < bends.length; i++) { const [w, a] = bends[i]; s += (E.vnoise(X * w + q * (1 + i * 4), Y * w + q * (3 - i)) - 0.5) * 2 * a; } return s; };
    const ground = (x, y, p) => { const X = x + X0; const Y = y + Y0; let yy = y + 0.5 + bend(X, Y, 9); if (v.eq) yy = clamp(yy, 0.1 - Y0, base.gh * f - 0.1 - Y0); M.from(x + 0.5 + bend(X, Y, 3), yy, p); };
    // 森のまとまり：27km より小さな、いくつかの大きさの波を重ねる
    const pw = []; for (let j = 0; j < 8; j++) { const L = 2.3 * unit * 2 ** j; if (j > 1 && L > 30) break; pw.push([1 / (2.3 * 2 ** j), 2 ** (j * 0.55)]); }
    const all = pw.reduce((a, q) => a + q[1], 0); const rms = Math.sqrt(pw.reduce((a, q) => a + (q[1] / all) ** 2, 0)); const gain = 2.1 * 0.727 / rms; // 重ねる数が変わっても、広がり方が同じになるように
    const woods = (X, Y) => { let s = 0; for (let i = 0; i < pw.length; i++) s += E.vnoise(X * pw[i][0] + s3 + i * 17, Y * pw[i][0] + i * 7) * pw[i][1]; return clamp((s / all - 0.5) * gain + 0.5, 0, 1); };
    /**
     * 山だらけの土地でも、盆地や谷が見えるように、高い方から4割ほどが山になるように、その下をおさえる（もとの地図と同じ考え）。
     * どこまでおさえるかは、まわりの高さから、所ごとになめらかに決める（紙の端で変わらないように）
     */
    const G = 48; const press = (H, land) => {
      const x0 = Math.floor(X0 / G); const y0 = Math.floor(Y0 / G); const nx = Math.floor((X0 + gw) / G) - x0 + 2; const ny = Math.floor((Y0 + gh) / G) - y0 + 2; const Q = new Float32Array(nx * ny); const p = [0, 0];
      for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
        const cx = (x0 + i) * G - X0; const cy = (y0 + j) * G - Y0; const hs = [];
        for (let b = -5; b <= 5; b++) for (let a = -5; a <= 5; a++) { M.from(cx + a * 20, cy + b * 20, p); if (Math.abs(p[1]) > 89.9) continue; const r = K.reliefAt(p[0], p[1]); if (r > EDGE + 0.03) hs.push(0.05 + Math.max(0, (r - 0.03) * v.sheet.kx - 0.01)); }
        hs.sort((a, b) => a - b); Q[j * nx + i] = hs.length < 12 ? 0 : hs[Math.floor(hs.length * 0.6)];
      }
      const lo = 0.22;
      for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) {
        const k = y * gw + x; const h = H[k]; if (!land[k] || h <= lo) continue;
        const fx = (X0 + x) / G - x0; const fy = (Y0 + y) / G - y0; const i = Math.floor(fx); const j = Math.floor(fy); const tx = fx - i; const ty = fy - j; const o = j * nx + i;
        const q = (Q[o] * (1 - tx) + Q[o + 1] * tx) * (1 - ty) + (Q[o + nx] * (1 - tx) + Q[o + nx + 1] * tx) * ty;
        if (q > 0.42) H[k] = h < q ? lo + (h - lo) * (0.42 - lo) / (q - lo) : 0.42 + (h - q) * 0.58 / (1 - q);
      }
    };
    return { X0, Y0, kx: base.kx, rough, ground, woods, press };
  }

  NS.RealZoom = { baseOf, deepest, windowAt, inJapan };
})(typeof globalThis !== 'undefined' ? (globalThis.Tsuzuri = globalThis.Tsuzuri || {}) : (window.Tsuzuri = window.Tsuzuri || {}));
