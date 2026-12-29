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
  const TEXT = 12.5; // 紙の上の、ふつうの地名の大きさ（画素）
  const GEN = { stamps: ['town', 'peak'], lines: ['river', 'country'], labels: ['feature', 'country'], areas: ['country'] };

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
    v.it = it || { id: q.id, name: q.name, g: '', kind: '' }; v.target = it ? it.rings() : []; v.M = K.mapper(v);
    v.home = !!it && (it.g === 'jp' || it.g === 'ji');
    // いちばん高い所（低い土地ばかりの国で、山が見えるように高さをのばす割合。もとの地図と同じ決め方）
    K.useReliefs(v, v.M); let top = 0; const p = [0, 0];
    for (let y = 1; y < v.gh; y += 2) for (let x = 1; x < v.gw; x += 2) { v.M.from(x, y, p); const r = K.reliefAt(p[0], p[1]); if (r > top) top = r; }
    v.kx = clamp(0.6 / Math.max(0.2, top), 1, 1.4);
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

  /** 紙の範囲：倍率 f（2 の k 乗）で、もとの地図ぜんぶを数えた番地 X0, Y0 から gw × gh マス。landAt(番地) … もとの地図で陸か */
  function windowAt(base, f, X0, Y0, gw, gh, seed, landAt) {
    const p = [0, 0]; const at = (x, y) => { base.M.from((X0 + x) / f, (Y0 + y) / f, p); return [p[0], clamp(p[1], -89.99, 89.99)]; };
    const [lon0, lat0] = at(gw / 2, gh / 2); const P = K.laea(lon0, lat0); let reach = 0;
    for (let i = 0; i <= 4; i++) for (let j = 0; j <= 4; j++) if (!(i % 4) || !(j % 4)) { const [a, b] = at(gw * i / 4, gh * j / 4); reach = Math.max(reach, Math.acos(clamp(P.near(a, b), -1, 1))); }
    const v = { gw, gh, near: P.near, lon0, lat0, reach };
    if (base.world) { v.eq = { gw: base.gw, gh: base.gh, f, X0, Y0 }; v.km = base.km / f * Math.sqrt(Math.max(0.12, Math.cos(lat0 * RAD))); } else { v.P = base.P; v.km = base.km / f; v.left = base.left + X0 * v.km; v.top = base.top - Y0 * v.km; }
    v.sheet = look(base, v, f, X0, Y0, seed, landAt || (() => true));
    return v;
  }

  // ───────────────── ゆらぎ（となりの紙・ほかの倍率とつながるように、決まった番地と距離で） ─────────────────
  function look(base, v, f, X0, Y0, seed, landAt) {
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
        const cx = (x0 + i) * G; const cy = (y0 + j) * G; const hs = [];
        for (let b = -5; b <= 5; b++) for (let a = -5; a <= 5; a++) {
          const X = cx + a * 20; const Y = cy + b * 20; if (!landAt(X, Y)) continue;
          M.from(X - X0, Y - Y0, p); if (Math.abs(p[1]) > 89.9) continue;
          hs.push(0.05 + Math.max(0, (K.reliefAt(p[0], p[1]) - 0.03) * base.kx - 0.01));
        }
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

  // ───────────────── 本人が変えた所 ─────────────────
  const keyOf = (a) => a.group || a.id;
  const sigOf = { stamps: (s) => s.x + ',' + s.y, lines: (l) => K.sig(l.points) + ',' + l.w, areas: (a) => K.sig(a.points), labels: K.labelSig };
  /**
   * もとの地図の物を分ける。
   *   keep … 印（もとのデータの何か）→ 場所も形も、作ったときのままの物（名前や色などは、変わっているかもしれない）
   *   mine … 本人の物（足した・動かした・形を変えた）。そのまま紙へ写す
   *   gone … もとのデータからは出さない印（消した・本人の物になった）
   */
  function sortOut(map) {
    const own = map.real.own || {}; const edit = map.real.edit || {};
    const total = new Map(); const now = new Map(); const mine = { stamps: [], lines: [], areas: [], labels: [] };
    for (const id in own) { const k = own[id][0]; total.set(k, (total.get(k) || 0) + 1); }
    for (const kind of ['stamps', 'lines', 'areas', 'labels']) map[kind].forEach((s) => {
      const o = own[s.id];
      if (!o) { if (kind !== 'stamps' || !K.isWild(s)) mine[kind].push(s); return; }
      let e = now.get(o[0]); if (!e) now.set(o[0], e = { list: [], same: 0, kind });
      e.list.push(s); if (sigOf[kind](s) === o[1]) e.same++;
    });
    const keep = new Map(); const gone = new Set(Object.keys(edit).filter((k) => edit[k] === 0));
    total.forEach((n, k) => { const e = now.get(k); if (e && e.same === n) keep.set(k, e.list); else { gone.add(k); if (e) mine[e.kind].push(...e.list); } });
    return { keep, mine, gone, edit };
  }

  // ───────────────── 山・木 ─────────────────
  /**
   * 山・丘・木・草・波。もとの地図の autoStamps と同じ考え方で、乱数は場所ごとに決める（見る範囲が変わっても、同じ木は同じ所に立つ）。
   * o: { size 山や木の大きさ, seed, X0, Y0, rivers, roads, bare(マスの番地) 植えない所, mask 文字や町の下（1 木・2 山） }
   */
  function plant(v, t, o) {
    const E = NS.MapEngine; const { gw, gh } = v; const W = gw * CELL; const Hp = gh * CELL; const ax = o.X0 * CELL; const ay = o.Y0 * CELL; const { H, B } = t; const Z = o.size; const KT = Z ** 0.62; const seed = o.seed;
    const cellAt = (x, y) => clamp(Math.floor(y / CELL), 0, gh - 1) * gw + clamp(Math.floor(x / CELL), 0, gw - 1);
    const at = (x, y) => H[cellAt(x, y)];
    const wet = new Uint8Array(gw * gh);
    const draw = (lines, r, bit) => lines.forEach((l) => { for (let i = 1; i < l.points.length; i++) {
      const [x0, y0] = l.points[i - 1]; const [x1, y1] = l.points[i]; const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / (CELL * 0.6))); if (n > 4000) continue;
      for (let s = 0; s <= n; s++) { const cx = Math.floor((x0 + (x1 - x0) * s / n) / CELL); const cy = Math.floor((y0 + (y1 - y0) * s / n) / CELL); for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) { const x = cx + dx; const y = cy + dy; if (x >= 0 && y >= 0 && x < gw && y < gh) wet[y * gw + x] |= bit; } }
    } });
    draw(o.rivers, 1, 1); draw(o.roads || [], 0, 2);
    const onRoad = (x, y) => (wet[cellAt(x, y)] & 2) !== 0;
    const covers = (x, y, w, h) => { if (!o.roads || !o.roads.length) return false; for (let yy = y + 1; yy >= y - h; yy -= 3) { const half = w * Math.min(1, 1 - (y - yy) / h); for (let xx = x - half; xx <= x + half; xx += 3) if (onRoad(xx, yy)) return true; } return false; };
    const out = []; let no = 0;
    const put = (a, x, y, s, i, j, big) => {
      if (x < 2 || y < 2 || x > W - 2 || y > Hp - 2) return; const k = cellAt(x, y);
      if (wet[k] & 1 || (!big && (onRoad(x, y) || onRoad(x, y - 4 * s))) || (o.bare && o.bare[k]) || (!big && t.bare[k])) return;
      if (o.mask && o.mask[cellAt(x, y - (big ? 9 : 5) * s)] & (big ? 2 : 1)) return;
      out.push({ id: 'zn' + (no++).toString(36), a, x: r1(x), y: r1(y), s: Math.round(s * 100) / 100, r: 0, f: K.rnd(i, j, seed + 91) < 0.5, v: Math.floor(K.rnd(i, j, seed + 92) * 8) });
    };
    // 山
    const GS = 40; const nx = Math.ceil(W / GS) + 1; const ny = Math.ceil(Hp / GS) + 1; const grid = Array.from({ length: nx * ny }, () => []);
    const near = (x, y, fn) => { const gx = Math.floor(x / GS); const gy = Math.floor(y / GS); for (let b = Math.max(0, gy - 1); b <= Math.min(ny - 1, gy + 1); b++) for (let a = Math.max(0, gx - 1); a <= Math.min(nx - 1, gx + 1); a++) for (const q of grid[b * nx + a]) if (fn(q)) return true; return false; };
    const add = (q) => { grid[clamp(Math.floor(q.y / GS), 0, ny - 1) * nx + clamp(Math.floor(q.x / GS), 0, nx - 1)].push(q); };
    const cs = 6 * Math.max(0.6, Z); const cand = [];
    for (let j = Math.floor(ay / cs); j <= (ay + Hp) / cs; j++) for (let i = Math.floor(ax / cs); i <= (ax + W) / cs; i++) {
      const x = (i + K.rnd(i, j, seed + 1)) * cs - ax; const y = (j + K.rnd(i, j, seed + 2)) * cs - ay; if (x < 0 || y < 0 || x >= W || y >= Hp) continue;
      const h = at(x, y); if (h <= 0.3) continue;
      const ridge = h - (at(x - 14, y) + at(x + 14, y) + at(x, y - 14) + at(x, y + 14)) / 4;
      cand.push({ x, y, h, ridge, i, j, o: h + ridge * 2 + (K.rnd(i, j, seed + 3) - 0.5) * 0.05 });
    }
    cand.sort((a, b) => b.o - a.o);
    const RC = 48 * Z; const cos = []; for (let q = 0; q < 8; q++) cos.push([Math.cos(q * Math.PI / 4), Math.sin(q * Math.PI / 4)]);
    const crest = (c) => { if (c.h >= 0.56) return true; let ring = 0; for (const [p, q] of cos) { const far = at(c.x + p * RC, c.y + q * RC); if (far >= c.h + 0.1 || at(c.x + p * RC / 2, c.y + q * RC / 2) >= c.h + 0.1) return true; ring += far / 8; } return c.h - ring >= 0.08; };
    const PTS = [[-1, 0], [1, 0], [-0.55, -0.5], [0.55, -0.5], [0, -0.9]];
    const fine = smooth(Math.log2(4.4 / v.km), 0, 2); const gap = 0.64 * (1 + 0.42 * fine); // 1マスが細かいほど、山の間をあける（谷や、斜面の森が見えるように）
    for (const c of cand) {
      const u = (n) => K.rnd(c.i, c.j, seed + n); const upland = c.h > 0.42 && !crest(c);
      if (c.h > 0.42 && !upland) {
        if (c.h < 0.72 && (c.ridge < -0.015 || E.vnoise((c.x + ax) * 0.018 + 41.3, (c.y + ay) * 0.018 + 7.9) < 0.3) && u(4) < 0.6) continue;
        let sc = 0.6 + Math.min(1, (c.h - 0.42) / 0.45) * 0.62 + Math.max(0, c.ridge) * 1.8 + u(5) * 0.16; let mass = 0;
        for (const [p, q] of cos) if (at(c.x + p * 30 * Z, c.y + q * 30 * Z) > 0.42) mass++;
        sc *= (1 + Math.max(0, mass - 3) / 5 * 0.55) * Z;
        const fits = (k) => PTS.every(([dx, dy]) => at(c.x + dx * 15 * k, c.y + dy * 15 * k) > 0.03) && at(c.x, c.y + 2) > 0.03;
        while (sc > 0.5 * Z && !fits(sc)) sc *= 0.86;
        if (sc <= 0.5 * Z && !fits(sc)) continue;
        const r = 14 * sc; if (near(c.x, c.y, (q) => Math.hypot(c.x - q.x, (c.y - q.y) * 1.45) < (r + q.r) * gap)) continue;
        const snowy = c.h > 0.74; if (covers(c.x, c.y, 12 * sc, (snowy ? 32 : 26) * sc)) continue;
        put(snowy ? (u(6) < 0.55 ? 'mountain-snow' : 'mountain-tall') : (c.h > 0.62 && u(6) < 0.18 ? 'mountain-snow' : 'mountain'), c.x, c.y, sc, c.i, c.j, true); add({ x: c.x, y: c.y, r, k: 1, h: c.h });
      } else if (c.h > 0.35 && c.h <= 0.42 && c.ridge > -0.01 && u(7) < 0.5) {
        const sc = (0.5 + (c.h - 0.35) * 1.6 + u(5) * 0.1) * Z; const r = 14 * sc; const w = 15 * sc;
        if (!(at(c.x - w, c.y) > 0.03 && at(c.x + w, c.y) > 0.03 && at(c.x, c.y + 2) > 0.03)) continue;
        if (near(c.x, c.y, (q) => Math.hypot(c.x - q.x, (c.y - q.y) * 1.45) < (r + q.r) * (gap - 0.02)) || !near(c.x, c.y, (q) => q.k === 1 && q.h >= 0.5 && Math.hypot(c.x - q.x, c.y - q.y) < (r + q.r) * 1.6) || covers(c.x, c.y, 12 * sc, 26 * sc)) continue;
        put('mountain', c.x, c.y, sc, c.i, c.j, true); add({ x: c.x, y: c.y, r, k: 2, h: c.h });
      } else if (upland ? u(8) < 0.2 : (c.h > 0.26 && c.h <= 0.42 && u(8) < 0.17)) {
        const sc = (0.8 + u(5) * 0.35 + (c.h > 0.42 ? 0.15 : 0)) * Math.max(0.6, Z); const r = 12 * sc;
        if (at(c.x - 13 * sc, c.y) <= 0.03 || at(c.x + 13 * sc, c.y) <= 0.03 || t.bare[cellAt(c.x, c.y)] || near(c.x, c.y, (q) => Math.hypot(c.x - q.x, (c.y - q.y) * 1.5) < (r + q.r) * (q.k === 3 ? 1.35 : 0.72)) || covers(c.x, c.y, 11 * sc, 9 * sc)) continue;
        put('hill', c.x, c.y, sc, c.i, c.j, true); add({ x: c.x, y: c.y, r, k: 3, h: c.h });
      }
    }
    // 木・草
    const top = 0.42 + 0.24 * fine; const ts = 6.7 * KT * (o.sparse || 1); const tr = ts * 0.86; const north = clamp((Math.abs(v.lat0) - 26) / 26, 0, 1); // 針葉樹の割合（北へ行くほど多い）
    for (let j = Math.floor(ay / tr); j <= (ay + Hp) / tr; j++) for (let i = Math.floor(ax / ts); i <= (ax + W) / ts; i++) {
      const u = (n) => K.rnd(i, j, seed + n); const x = (i + 0.5 * (j & 1) + 0.5 + (u(21) - 0.5) * 0.9) * ts - ax; const y = (j + 0.5 + (u(22) - 0.5) * 0.8) * tr - ay; if (x < 0 || y < 0 || x >= W || y >= Hp) continue;
      const k = cellAt(x, y); const h = H[k]; if (h <= 0.02 || h > top) continue; const b = B[k]; const c = u(23);
      if (h > 0.42 && ((b !== 1 && b !== 5) || c > 0.8 || near(x, y, (q) => q.k !== 3 && Math.abs(x - q.x) < q.r * 0.95 && y > q.y - q.r * 1.5 && y < q.y + 1.5))) continue; // 山の間の森
      if (b === 1) { if (c < 0.88) put(u(24) < 0.12 + north * 0.72 ? 'tree-conifer' : 'tree-round', x, y, (0.8 + u(25) * 0.28) * KT, i, j); } else if (b === 5) { if (c < 0.88) put(u(24) < 0.82 ? 'tree-jungle' : 'tree-palm', x, y, (0.82 + u(25) * 0.28) * KT, i, j); } else if (b === 4) {
        const z = E.vnoise((x + ax) * 0.02 + 9.1, (y + ay) * 0.02 + 3.7); if ((z > 0.55 && h < 0.4 && c < 0.75) || c < 0.05) put('tree-snow', x, y, (0.84 + u(25) * 0.22) * KT, i, j);
      } else if (b === 2) { if (c < 0.034) put('dune', x, y, (0.8 + u(25) * 0.4) * Math.max(0.7, KT), i, j); } else if (b === 3) { if (c < 0.34) put('reeds', x, y, (0.9 + u(25) * 0.2) * KT, i, j); } else if (b === 7) { if (c < 0.18) put('rocks', x, y, (0.8 + u(25) * 0.3) * KT, i, j); } else if (b === 0) {
        if (c < 0.02) put('tree-round', x, y, 0.9 * KT, i, j); else if (c < 0.052 && h < 0.3) put('grass', x, y, (0.75 + u(25) * 0.3) * KT, i, j); else if (c < 0.064) put('bush', x, y, (0.8 + u(25) * 0.3) * KT, i, j);
      }
    }
    // 草原の小さな林
    const gs = 64;
    for (let j = Math.floor(ay / gs); j <= (ay + Hp) / gs; j++) for (let i = Math.floor(ax / gs); i <= (ax + W) / gs; i++) {
      const u = (n) => K.rnd(i, j, seed + 200 + n); if (u(0) > 0.3) continue;
      const cx = (i + 0.5 + (u(1) - 0.5) * 0.8) * gs - ax; const cy = (j + 0.5 + (u(2) - 0.5) * 0.8) * gs - ay; if (cx < 8 || cy < 8 || cx > W - 8 || cy > Hp - 8) continue;
      const h = at(cx, cy); if (h <= 0.04 || h > 0.3 || B[cellAt(cx, cy)] !== 0 || near(cx, cy, (q) => Math.hypot(cx - q.x, cy - q.y) < q.r + 14 * KT)) continue;
      const n = 3 + Math.floor(u(3) * 5); const L = (6 + n * 1.3) * KT;
      for (let q = 0; q < n; q++) { const a = u(10 + q) * Math.PI * 2; const rr = Math.sqrt(u(20 + q)) * L; const x = cx + Math.cos(a) * rr; const y = cy + Math.sin(a) * rr * 0.65; if (at(x, y) > 0.03 && B[cellAt(x, y)] === 0) put(u(30 + q) < 0.8 ? 'tree-round' : 'bush', x, y, (0.8 + u(40 + q) * 0.25) * KT, i * 8 + q, j); }
    }
    // 沖の波
    const ws = 105; const wr = ws * 0.75;
    for (let j = Math.floor(ay / wr); j <= (ay + Hp) / wr; j++) for (let i = Math.floor(ax / ws); i <= (ax + W) / ws; i++) {
      const u = (n) => K.rnd(i, j, seed + 300 + n); if (u(0) > 0.5) continue; const x = (i + 0.5 + (u(1) - 0.5) * 0.7) * ws - ax; const y = (j + 0.5 + (u(2) - 0.5) * 0.66) * wr - ay; if (x < 24 || y < 10 || x > W - 24 || y > Hp - 10) continue;
      if ([[0, 0], [34, 0], [-34, 0], [0, 34], [0, -34]].every(([p, q]) => at(x + p, y + q) < -0.12)) put('wave', x, y, 0.9 + u(3) * 0.35, i, j, true);
    }
    return out.sort((p, q) => p.y - q.y);
  }

  // ───────────────── 紙を作る ─────────────────
  const scaleOf = (km) => Math.round(clamp(0.98 - 0.27 * Math.log10(Math.max(1, km)), 0.5, 1) * 100) / 100;
  /** 印 → 紙の上での id（いつも同じ。選んだまま倍率が変わっても、同じ物と分かるように） */
  function idOf(key, no) { let h = 5381; for (const c of key) h = Math.imul(h, 33) ^ c.codePointAt(0); return 'z' + key[0] + (h >>> 0).toString(36) + (no ? '_' + no : ''); }
  const plain = (s) => s.replace(/（.*?）/g, '');

  /**
   * 紙を1枚作る（段ごとに、これからすることの名前を返す）。
   * map … もとの地図、H0・B0 … もとの地図の高さと地面、plan … { k 倍率（2 の何乗か）, X0, Y0, gw, gh }
   * 返り値：地図と同じ形の物（高さと地面は H・B に、そのまま）。sheet.src … 紙の物の id → [印, もとの地図の物の id の一覧]
   */
  function* derive(map, H0, B0, plan, o) {
    o = o || {}; const E = NS.MapEngine; const { k, X0, Y0, gw, gh } = plan; const f = 2 ** k; const N = gw * gh; const W = gw * CELL; const Hp = gh * CELL;
    const real = map.real; const opts = Object.assign({ around: true, borders: true, prefs: false, towns: true, rivers: true, names: true }, real.opts); const seed = map.seed;
    const base = baseOf(map); const it = base.it;
    const landAt = (X, Y) => { const x = Math.floor(X / f); const y = Math.floor(Y / f); return x >= 0 && y >= 0 && x < map.gw && y < map.gh && H0[y * map.gw + x] > 0; };
    const v = windowAt(base, f, X0, Y0, gw, gh, seed, landAt); const M = K.mapper(v);
    const who = sortOut(map); const { keep, mine, gone } = who; const src = {};
    const toX = (x) => x * f - X0 * CELL; const toY = (y) => y * f - Y0 * CELL;
    yield '海岸線';
    const rs = K.raster(v, M, base.target, base.world || opts.around, seed);
    const lakes = opts.rivers === false ? [] : K.lakesOf(v, M);
    yield '高さと地面';
    const t = K.terrain(v, M, rs, lakes, seed, Math.abs(v.lat0) < 55 ? null : K.iceRidges(v, M));
    yield '川と湖';

    // 見た目。山や文字の大きさを本人が変えていれば、同じ割合で
    const st = JSON.parse(JSON.stringify(map.style)); const bs = scaleOf(base.world ? 1e9 : base.km); const bl = base.world ? 0.65 : map.gw * CELL > 1380 ? 0.8 : 1;
    const ratio = clamp((+map.style.symbolScale || bs) / bs, 0.4, 2.5); const tr = clamp((+map.style.labelScale || 1) / bl, 0.4, 2.5);
    st.symbolScale = Math.round(clamp(scaleOf(v.km) * ratio, 0.3, 1.6) * 100) / 100; st.labelScale = TEXT / clamp(W / 92, 9, 18) * tr;
    st.kmPerCell = (+map.style.kmPerCell || base.km) / f; st.world = false; st.ice = false; delete st.iceEdge; st.stain = 0; st.vignette = false; st.rhumb = false; if (st.grid === 'latlon') st.grid = base.world ? 'geo' : 'none';
    const sheet = { id: map.id, name: map.name, gw, gh, cell: CELL, seed, H: t.H, B: t.B, stamps: [], lines: [], areas: [], labels: [], style: st, layers: JSON.parse(JSON.stringify(map.layers || {})), sheet: { k, f, X0, Y0, gw, gh, km: v.km, src } };
    if (base.world) sheet.region = { geo: { lon0: X0 / f / map.gw * 360 - 180, lat0: 90 - Y0 / f / map.gh * 180, lon1: (X0 + gw) / f / map.gw * 360 - 180, lat1: 90 - (Y0 + gh) / f / map.gh * 180, ts: 0 } };
    /** 紙の物に id を付け、もとの地図の物（あれば）の、名前や色などを写す */
    const count = new Map(); const sign = (q, key, skip) => {
      const from = keep.get(key); const n = count.get(key) || 0; count.set(key, n + 1);
      if (from && from.length === 1 && !n) q.id = from[0].id; else q.id = idOf(key, n);
      src[q.id] = [key, from ? from.map((s) => s.id) : []]; delete q._k;
      if (from) for (const p in from[0]) if (!skip.includes(p)) q[p] = from[0][p];
      const e = !from && who.edit[key]; if (e) Object.assign(q, e);
      return q;
    };

    // 川
    const LOOK = ['id', 'points', 'w', 'tr', 't0', 'into', 'from', 'kind', 'wobble', 'jn'];
    let rivers = opts.rivers === false ? [] : K.riversOf(v, M, t, seed).filter((l) => !gone.has(l._k)); const names0 = new Map(); const ids = new Map();
    rivers.forEach((l) => { const old = l.id; const key = l._k; const w = l.w; const n0 = l.name; sign(l, key, LOOK); ids.set(old, l.id); names0.set(l.id, n0); const b = keep.get(key); if (b) { l.w = w; if (b[0].kind !== 'river' && b[0].kind !== 'stream') l.kind = b[0].kind; } });
    rivers.forEach((l) => { if (l.into) { if (ids.has(l.into)) l.into = ids.get(l.into); else delete l.into; } });
    const own = mineOf(mine, f, X0, Y0, W, Hp, map); sheet.lines = rivers;
    const wetLines = rivers.concat(own.lines.filter((l) => l.kind === 'river' || l.kind === 'stream'));

    // 文字と町の場所
    const b = K.board(W, Hp, 3); const unit = TEXT * tr; const tsc = 0.85;
    const block = (s) => { const r = 11 * (s.s || 1); const fs = +s.ls || unit; const n = s.name ? Array.from(s.name).length * fs / 2 + 2 : 0; b.add([s.x - r, s.y - r * 1.6, s.x + r, s.y + r * 0.6]); if (n) b.add([s.x - n, s.y + r * 0.4, s.x + n, s.y + r * 0.4 + fs * 1.3]); };
    own.stamps.forEach(block); own.labels.forEach((l) => b.addText(E.labelGlyphs(l), l.size || 16));
    const towns = opts.towns ? K.townsOf(v, M, t, rs, base.target, opts).filter((q) => !gone.has(q.key)) : []; const put = []; const most = clamp(Math.round(N / 1100), 14, 90);
    const place = (q, sc) => {
      const from = (keep.get(q.key) || [])[0]; const q2 = from && from.name !== q.name ? Object.assign({}, q, { name: from.name || '' }) : q; const s = K.putTown(q2, b, unit, sc || tsc); if (!s) return null;
      const lp = s.lp; const s0 = s.s; sign(s, q.key, ['id', 'x', 'y', 's', 'lp', 'z']); s.lp = lp; if (from) { const b0 = q.key[0] === 'p' ? 0.8 : base.world ? 0.6 : 0.85; s.s = Math.round(s0 * (from.s || b0) / b0 * 100) / 100; } q.done = true; return s;
    };
    const go = (list, max) => { for (const q of list) { if (put.length >= max) break; if (!q.done) { const s = place(q); if (s) put.push(s); } } };
    go(towns.filter((q) => keep.has(q.key)), 999); // もとの地図に出ている町は、かならず先に
    go(towns.filter((q) => q.flag === 2 || q.rank <= 2 || (q.flag && inJapan(v.lon0, v.lat0))), Math.max(put.length, Math.round(most * 0.55)));

    yield '国境と名前';
    let regs = null; const texts = (T) => { const key = 'l' + T; if (gone.has(key)) return null; const from = (keep.get(key) || [])[0]; return { key, text: from ? from.text : T }; };
    /** 自動の文字を1つ足す（もとの地図の同じ文字に、本人が付けた名前・色・書体を使う） */
    const label = (lb, T) => { const text = lb.text; sign(lb, 'l' + T, ['id', 'x', 'y', 'size', 'rotation', 'vertical', 'curve', 'spacing', 'group', 'gen']); if (!(keep.get('l' + T) || who.edit['l' + T])) lb.text = text; sheet.labels.push(lb); };
    if (opts.borders) regs = countries(sheet, map, v, M, rs, t, opts, who, own, { f, X0, Y0, sign, b, put, label, texts, home: base.home, title: it.name });
    // 都道府県の境と名前（こまかい段だけ）
    const jp = !opts.prefs && v.km < 2.4 && inJapan(v.lon0, v.lat0) ? prefectures(v, rs, t) : null;
    if (jp) {
      jp.lines.filter((l) => !gone.has(l._k)).forEach((l) => { sign(l, l._k, LOOK); sheet.lines.push(l); });
      if (jp.names.filter((n, i) => jp.size[i] > 40).length > 1) nameRegions(sheet, v, t, jp.lab, jp.names, jp.size, put, b, texts, label, (i, q) => ({ style: 'area', size: Math.min(q.fs, 17), spacing: 0.35, rotation: q.rot || 0, vertical: false, curve: 0, gen: 'feature' }), {});
    }
    const peaks = []; const rk = []; const peak = (from, to) => K.peaksOf(v, M, t, b, unit, from, to, rk, (q) => { if (gone.has(q.key)) return null; const s = place(q, 0.8); if (s) { s.gen = 'peak'; const b0 = keep.get(q.key); if (!b0) s.a = 'sym-peak'; peaks.push(s); } return s; });
    if (opts.names) peak(0, 2);

    yield '海や山の名前';
    if (opts.names) {
      const lim = K.limOf(v); const D = R._t.data(); const cand = []; D.areas.forEach((a, i) => { if (K.isNear(v, D.areaPts[i], lim) || K.inRing2(D.areaPts[i], v.lon0, v.lat0)) cand.push(i); });
      const seas = K.seasOf(v, M, t, cand.filter((i) => D.areas[i][1] === 'sea'));
      const south = inJapan(v.lon0, v.lat0) && (base.home || v.km < 9) ? cand.find((i) => D.areas[i][0] === 'フィリピン海') : undefined; const pac = south == null ? undefined : cand.filter((i) => D.areas[i][0] === '太平洋' && seas.has(i)).sort((p, q) => seas.get(q).length - seas.get(p).length)[0];
      if (pac != null && seas.has(south)) { seas.set(pac, seas.get(pac).concat(seas.get(south))); seas.delete(south); }
      const used = new Set(); let nS = 0; let nL = 0; const maxS = clamp(Math.round(N / 9000), 4, 12); const maxL = clamp(Math.round(N / 5200), 6, 20);
      cand.sort((p, q) => D.areas[p][2] - D.areas[q][2]).forEach((i) => {
        const a = i === south ? ['太平洋', 'sea', 0] : D.areas[i]; const sea = a[1] === 'sea'; if (used.has(a[0]) || (sea ? nS >= maxS : nL >= maxL)) return; const T = texts(a[0]); if (!T) return;
        const lb = K.areaName(v, M, t, b, [T.text].concat(a.slice(1)), i, { seas, open: 0.13 }); if (lb) { label(lb, a[0]); used.add(a[0]); if (sea) nS++; else nL++; }
      });
      const taken = new Set(towns.map((q) => q.name).concat(sheet.labels.map((l) => l.text), own.labels.map((l) => l.text), regs ? regs.regs.map((g) => '国 ' + g.name) : [])); gone.forEach((key) => { if (key[0] === 'l') taken.add(key.slice(1)); });
      K.isleNames(v, rs, t, b, it, clamp(Math.round(N / 5000), 6, 20), taken).forEach((lb) => label(lb, lb.text));
    }

    yield '町と川の名前';
    go(towns, most);
    if (opts.names) {
      const wet = new Set(); lakes.slice().sort((p, q) => q.cells - p.cells).slice(0, 16).forEach((l) => { const T = l.name && !wet.has(l.name) && texts(l.name); if (!T) return; const lb = K.lakeName(v, t, b, Object.assign({}, l, { name: T.text }), lakes.indexOf(l)); if (lb) { label(lb, l.name); wet.add(l.name); } });
      peak(3, 99);
      const tmp = { gw, gh, cell: CELL, style: Object.assign({}, st), labels: sheet.labels.concat(own.labels), stamps: put.concat(peaks, own.stamps), lines: rivers.map((l) => Object.assign({}, l, { name: names0.get(l.id) || '' })) };
      E.autoFeatureNames(tmp, seed, t.H, { real: { max: clamp(Math.round(N / 5200), 6, 18), edge: 4 } }).forEach((lb) => { const T = texts(lb.text); if (T) { const n0 = lb.text; lb.text = T.text; label(lb, n0); } });
    }

    // 山・木など。町と文字の下のものは、どける
    yield '山と森';
    const mask = new Uint8Array(N); const cover = (x, y, rx, ry, bit) => { for (let q = Math.max(0, Math.floor((y - ry) / CELL)); q <= Math.min(gh - 1, Math.floor((y + ry) / CELL)); q++) for (let p = Math.max(0, Math.floor((x - rx) / CELL)); p <= Math.min(gw - 1, Math.floor((x + rx) / CELL)); p++) mask[q * gw + p] |= bit; };
    const Z = st.symbolScale; const KT = Z ** 0.62;
    sheet.labels.concat(own.labels).forEach((lb) => { if (lb.style === 'sea' || lb.style === 'river') return; E.labelGlyphs(lb).forEach(([x, y]) => { const s = lb.size || 16; cover(x, y, s * 0.5 + 2 * KT, s * 0.5 + 3 * KT, 1); cover(x, y, s * 0.62 + 5 * Z, s * 0.62 + 7 * Z, 2); }); });
    put.concat(peaks, own.stamps).forEach((s) => { cover(s.x, s.y, 11 * (s.s || 1), 11 * (s.s || 1), 3); const fs = unit; const n = s.name ? Array.from(s.name).length * fs : 0; if (n) { const at = s.lp === 'right' ? [s.x + 8 + n / 2, s.y] : s.lp === 'left' ? [s.x - 8 - n / 2, s.y] : s.lp === 'above' ? [s.x, s.y - 6 - fs * 0.6] : [s.x, s.y + 6 + fs * 0.6]; cover(at[0], at[1], n / 2, fs * 0.5, 1); cover(at[0], at[1], n / 2 + 2, fs * 0.6 + 2, 2); } });
    const wild = plant(v, t, { size: Z, seed, X0, Y0, rivers: wetLines, roads: own.lines.filter((l) => /^(highway|road|trail)$/.test(l.kind)), mask, bare: erased(map, f, X0, Y0, gw, gh), sparse: o.sparse });
    sheet.lines = sheet.lines.concat(own.lines); sheet.labels = sheet.labels.concat(own.labels); sheet.areas = sheet.areas.concat(own.areas);
    sheet.stamps = wild.concat(put, own.stamps).sort((p, q) => ((p.z || 0) - (q.z || 0)) || (p.y - q.y)).concat(peaks);
    sheet.lines.forEach((l) => { delete l._a; delete l._rank; delete l._k; });
    return sheet;
  }

  /** 本人の物を、紙の場所へ写す。紙から遠い物は、のぞく */
  function mineOf(mine, f, X0, Y0, W, Hp) {
    const px = (x) => x * f - X0 * CELL; const py = (y) => y * f - Y0 * CELL; const out = { stamps: [], lines: [], areas: [], labels: [] }; const pad = 80;
    const move = (s) => Object.assign({}, s, { x: r1(px(s.x)), y: r1(py(s.y)) });
    mine.stamps.forEach((s) => { if (s.a === 'compass') return; const q = move(s); if (q.x > -pad && q.y > -pad && q.x < W + pad && q.y < Hp + pad) out.stamps.push(q); });
    mine.labels.forEach((l) => { const q = move(l); const n = (l.size || 16) * Array.from(l.text || '').length; if (q.x > -n && q.y > -n && q.x < W + n && q.y < Hp + n) out.labels.push(q); });
    const touch = (pts) => { let x0 = Infinity; let y0 = Infinity; let x1 = -Infinity; let y1 = -Infinity; for (const [x, y] of pts) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; } return px(x1) > -pad && py(y1) > -pad && px(x0) < W + pad && py(y0) < Hp + pad; };
    const line = (pts) => pts.map(([x, y]) => [r1(px(x)), r1(py(y))]);
    mine.lines.forEach((l) => { if (l.points && l.points.length > 1 && touch(l.points)) out.lines.push(Object.assign({}, l, { points: line(l.points) })); });
    mine.areas.forEach((a) => { if (a.points && a.points.length > 2 && touch(a.points)) out.areas.push(Object.assign({}, a, { points: line(a.points) }, a.holes ? { holes: a.holes.map(line) } : null)); });
    return out;
  }

  /** 本人が木や山をぜんぶ消した所（もとの地図の 4×4 マスごと）には、紙でも植えない */
  function erased(map, f, X0, Y0, gw, gh) {
    const now = K.wildBlocks(map); const was = K.unpack(map.real.wild, now.bits.length); let any = false; const no = new Uint8Array(was.length); for (let i = 0; i < no.length; i++) if (was[i] && !now.bits[i]) { no[i] = 1; any = true; }
    if (!any) return null;
    const E = NS.MapEngine; const out = new Uint8Array(gw * gh); const w = 1 / Math.max(3, f * 0.8);
    for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) { const X = X0 + x; const Y = Y0 + y; const bx = Math.floor((X / f + (E.vnoise(X * w, Y * w) - 0.5) * 1.4) / 4); const by = Math.floor((Y / f + (E.vnoise(X * w + 40, Y * w + 90) - 0.5) * 1.4) / 4); if (bx >= 0 && by >= 0 && bx < now.w && by < now.h && no[by * now.w + bx]) out[y * gw + x] = 1; }
    return out;
  }

  /** 国や都道府県の名前を、範囲の真ん中のあたりに置く */
  function nameRegions(sheet, v, t, lab, names, size, put, b, texts, label, mk, o) {
    const E = NS.MapEngine; const T = names.map((n) => texts(n)); const show = T.map((q, i) => (q ? q.text : names[i])); const n0 = size.map((n, i) => (T[i] && n >= (o.min || 40) ? n : 0));
    const { posOf } = E.placeRegionNames(sheet, t.H, lab, show, n0, put); const at = [];
    names.map((_, i) => i).filter((i) => posOf[i]).sort((p, q) => size[q] - size[p]).forEach((i) => {
      const q = posOf[i]; let lb = null; let opt = mk(i, q); let fs = opt.size;
      for (let n = 0; n < 4 && !lb; n++, fs = Math.max(11, Math.round(fs * 0.84))) { const c = Object.assign({ x: r1(q.x), y: r1(q.y), text: show[i] }, opt, { size: fs }); if (b.freeText(E.labelGlyphs(c), fs, 3)) lb = c; }
      if (!lb) lb = K.squeeze(v, lab, i, show[i], b, opt.group, { style: opt.style, gen: opt.gen, spacing: 0.12 });
      if (lb) { b.addText(E.labelGlyphs(lb), lb.size); label(lb, names[i]); at[i] = lb.id; }
    });
    return at;
  }

  /** 国の範囲・国境・国の名前 */
  function countries(sheet, map, v, M, rs, t, opts, who, own, q) {
    const { keep, gone } = who; const regs = K.regionsOf(v, rs, t, opts); const C = NS.MapEngine.COUNTRY_COLORS;
    const near = new Map(); regs.borders.forEach((l) => { const [a, c] = l._k.slice(1).split(','); [[a, c], [c, a]].forEach(([p, r]) => { if (!near.has(p)) near.set(p, new Set()); near.get(p).add(r); }); });
    const base = (code) => (keep.get('c' + code) || [])[0]; const color = new Map(); regs.regs.forEach((g) => { const a = base(g.code); if (a) color.set(g.code, a.color); });
    regs.regs.forEach((g) => { if (color.has(g.code)) return; let h = 7; for (const c of g.code) h = Math.imul(h, 31) + c.charCodeAt(0) >>> 0; const no = new Set(Array.from(near.get(g.code) || [], (c) => color.get(c))); let i = 0; while (i < C.length && no.has(C[(h + i) % C.length])) i++; color.set(g.code, C[(h + i) % C.length]); });
    const groups = new Map(regs.regs.map((g) => [g.group, g]));
    regs.regs.forEach((g) => { const a = base(g.code); g.gone = gone.has('c' + g.code); g.g2 = a ? keyOf(a) : idOf('c' + g.code); g.show = a && a.name && a.name !== g.name ? a.name : null; });
    regs.areas.forEach((a) => { const g = groups.get(a.group); if (g.gone) return; const a0 = base(g.code); q.sign(a, a._k, ['id', 'points', 'holes', 'group', 'nameLabel', 'gen']); a.color = color.get(g.code); if (a0) a.color = a0.color; a.group = g.g2; sheet.areas.push(a); });
    regs.borders.forEach((l) => { if (gone.has(l._k)) return; const w = l.w; q.sign(l, l._k, ['id', 'points', 'tr', 'kind']); if (!keep.has(l._k)) l.w = w; sheet.lines.push(l); });
    // 名前
    const names = regs.regs.map((g) => plain(g.name)); const size = regs.size.map((n, i) => (regs.regs[i].gone || names[i] === q.title || (q.home && names[i] === '日本') ? 0 : n));
    let at = []; if (size.filter((n) => n >= 40).length > 1 || opts.prefs) at = nameRegions(sheet, v, t, regs.lab, names, size, q.put, q.b, (n) => { const T = q.texts(n); const g = regs.regs[names.indexOf(n)]; return T && g.show && T.text === n ? { key: T.key, text: g.show } : T; }, q.label, (i, p) => { const n = Array.from(names[i]).length; const fs = clamp(p.fs, 11, 24); return Object.assign({ style: 'region', size: fs, rotation: p.rot || 0, vertical: false, curve: fs >= 19 && n >= 4 ? 10 : 0, gen: 'country', group: regs.regs[i].g2 }, n >= 6 ? { spacing: 0.2 } : null); }, {});
    const lbl = new Map(regs.regs.map((g, i) => [g.g2, at[i] || 'none'])); sheet.areas.forEach((a) => { a.nameLabel = lbl.get(a.group) || 'none'; });
    return regs;
  }

  /** 都道府県の境と、名前を置くための表 */
  function prefectures(v, rs, t) {
    const D = R._t.data(); const { gw, gh } = v; const isJ = (i) => D.shapes[rs.R[i].s].t === 'jp'; const pairs = new Map();
    rs.uses.forEach((l, a) => { if (l.length < 2 || !isJ(l[0]) || !isJ(l[1])) return; const p = rs.R[l[0]].s; const q = rs.R[l[1]].s; if (p === q) return; const key = 'j' + [D.shapes[p].c, D.shapes[q].c].sort().join(); if (!pairs.has(key)) pairs.set(key, []); pairs.get(key).push(rs.arcCells(a)); });
    const lines = []; pairs.forEach((list, _k) => K.join(list).forEach((c) => K.clip(c, gw, gh).forEach((p) => { const pts = K.simplify(p, 0.16).map(([x, y]) => [r1(x * CELL), r1(y * CELL)]); if (pts.length > 1) lines.push({ id: '', kind: 'border', points: pts, name: '', w: 0.55, wobble: 0.05, gen: 'country', over: true, _k }); })));
    const no = new Map(); const names = []; const size = []; const lab = new Int16Array(gw * gh).fill(-1);
    for (let k = 0; k < lab.length; k++) { const r = rs.ring[k]; if (r < 0 || !t.land[k] || !isJ(r)) continue; const s = rs.R[r].s; if (!no.has(s)) { no.set(s, names.length); names.push(D.shapes[s].n); size.push(0); } lab[k] = no.get(s); size[lab[k]]++; }
    return { lines, names, size, lab };
  }

  const make = (map, H0, B0, plan, o) => { const g = derive(map, H0, B0, plan, o); for (;;) { const r = g.next(); if (r.done) return r.value; } };

  NS.RealZoom = { baseOf, deepest, windowAt, inJapan, sortOut, plant, derive, make, keyOf, sigOf, idOf, TEXT, GEN };
})(typeof globalThis !== 'undefined' ? (globalThis.Tsuzuri = globalThis.Tsuzuri || {}) : (window.Tsuzuri = window.Tsuzuri || {}));
