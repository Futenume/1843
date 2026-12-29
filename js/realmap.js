/*
 * 夢筆 — 現実の世界の地図（国・大陸・島・都道府県の形から、夢筆の地図を作る）。画面は js/views/map-real.js
 *
 * ・使うときだけ読み込む（この部品も、データ data/realmap.bin も。ふだんの動きは重くしない）
 * ・できあがるのは、ふつうの夢筆の地図（js/mapengine.js の newMap と同じ形）。だから、陸を足す・消す・山を置く・
 *   国境を引き直す・地名を変えるなど、いつもの道具でそのまま直せる
 * ・データのもとは、だれでも自由に使える公開データ（Natural Earth ほか。js/vendor/THIRD_PARTY_LICENSES.txt）。
 *   作り方は tools/realmap/
 * ・形を平らな地図に写す方法（投影）：世界全体は、経度・緯度がまっすぐ並ぶ図法（正距円筒）。それ以外は、面積の正しい図法
 *   （ランベルト正積方位図法。真ん中は、選んだ場所の真ん中）。どちらも球の式（Snyder, Map Projections—A Working Manual, 1987）
 */
(function (NS) {
  'use strict';
  const RAD = Math.PI / 180;
  /** 地球の半径（km。面積の等しい球） */
  const EARTH = 6371.007;
  /** 地図の1マスの大きさ（画素。js/mapengine.js と同じ） */
  const CELL = 4;
  /** マスの数の上限（これより多いと、スマホで重い） */
  const MAX_CELLS = 94000;
  const MAX_SIDE = 420;

  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const smooth = (v, a, b) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  const r1 = (v) => Math.round(v * 10) / 10;

  // ───────────────── データを読む ─────────────────
  let D = null; // 読み込んだデータ
  let ready = null;

  /** データを読み込む（一度だけ）。できなければ、次に呼んだときに、もう一度やってみる */
  function load() {
    if (D) return Promise.resolve(D);
    if (!ready) {
      ready = (async () => {
        const inside = typeof document !== 'undefined' && document.getElementById('realmap-data'); // 1ファイル版は、中に持っている
        let bytes;
        if (inside) {
          const s = atob(inside.textContent.trim());
          bytes = new Uint8Array(s.length);
          for (let i = 0; i < s.length; i++) bytes[i] = s.charCodeAt(i);
        } else {
          const res = await fetch(new URL('data/realmap.bin', location.href).href + (NS.VERSION ? '?v=' + NS.VERSION.id : ''));
          if (!res.ok) throw new Error('地図のデータを読み込めません（' + res.status + '）');
          bytes = new Uint8Array(await res.arrayBuffer());
        }
        return open(await gunzip(bytes));
      })().catch((e) => { ready = null; throw e; });
    }
    return ready;
  }

  /** gzip を広げる。ブラウザの部品が無ければ、下の inflate で */
  async function gunzip(bytes) {
    if (typeof DecompressionStream === 'function') {
      const st = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
      return new Uint8Array(await new Response(st).arrayBuffer());
    }
    return inflate(bytes);
  }

  /** gzip（RFC 1952）の中の deflate（RFC 1951）を広げる。古いブラウザのための、小さな部品 */
  function inflate(src) {
    if (src[0] !== 31 || src[1] !== 139 || src[2] !== 8) throw new Error('gzip ではありません');
    let pos = 10;
    if (src[3] & 4) pos += 2 + src[pos] + src[pos + 1] * 256;
    if (src[3] & 8) { while (src[pos++]) { /* 名前を飛ばす */ } }
    if (src[3] & 16) { while (src[pos++]) { /* 説明を飛ばす */ } }
    if (src[3] & 2) pos += 2;
    const L = src.length;
    const out = new Uint8Array((src[L - 4] | src[L - 3] << 8 | src[L - 2] << 16 | src[L - 1] << 24) >>> 0);
    let o = 0; let buf = 0; let cnt = 0;
    const bits = (n) => {
      while (cnt < n) { buf |= src[pos++] << cnt; cnt += 8; }
      const v = buf & ((1 << n) - 1);
      buf >>>= n; cnt -= n;
      return v;
    };
    const table = (lens) => {
      const count = new Uint16Array(16); const symbol = new Uint16Array(lens.length); const offs = new Uint16Array(16);
      for (const l of lens) count[l]++;
      count[0] = 0;
      for (let i = 1; i < 15; i++) offs[i + 1] = offs[i] + count[i];
      lens.forEach((l, i) => { if (l) symbol[offs[l]++] = i; });
      return { count, symbol };
    };
    const decode = (t) => {
      let code = 0; let first = 0; let index = 0;
      for (let len = 1; len <= 15; len++) {
        code |= bits(1);
        const c = t.count[len];
        if (code - c < first) return t.symbol[index + (code - first)];
        index += c; first = (first + c) << 1; code <<= 1;
      }
      throw new Error('データが壊れています');
    };
    const LB = [3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67, 83, 99, 115, 131, 163, 195, 227, 258];
    const LE = [0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0];
    const DB = [1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193, 257, 385, 513, 769, 1025, 1537, 2049, 3073, 4097, 6145, 8193, 12289, 16385, 24577];
    const DE = [0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10, 11, 11, 12, 12, 13, 13];
    let fixed = null;
    for (let last = 0; !last;) {
      last = bits(1);
      const type = bits(2);
      if (type === 0) {
        buf = 0; cnt = 0;
        const n = src[pos] | src[pos + 1] << 8;
        pos += 4;
        out.set(src.subarray(pos, pos + n), o);
        o += n; pos += n;
        continue;
      }
      let lt; let dt;
      if (type === 1) {
        if (!fixed) { const l = new Uint8Array(288); l.fill(8, 0, 144); l.fill(9, 144, 256); l.fill(7, 256, 280); l.fill(8, 280); fixed = [table(l), table(new Uint8Array(30).fill(5))]; }
        [lt, dt] = fixed;
      } else if (type === 2) {
        const nl = bits(5) + 257; const nd = bits(5) + 1; const nc = bits(4) + 4;
        const cl = new Uint8Array(19);
        for (let i = 0; i < nc; i++) cl[[16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15][i]] = bits(3);
        const ct = table(cl); const lens = new Uint8Array(nl + nd);
        for (let i = 0; i < nl + nd;) {
          const s = decode(ct);
          if (s < 16) { lens[i++] = s; continue; }
          const prev = s === 16 ? lens[i - 1] : 0;
          let rep = s === 16 ? 3 + bits(2) : s === 17 ? 3 + bits(3) : 11 + bits(7);
          while (rep--) lens[i++] = prev;
        }
        lt = table(lens.subarray(0, nl)); dt = table(lens.subarray(nl));
      } else throw new Error('データが壊れています');
      for (;;) {
        const s = decode(lt);
        if (s < 256) { out[o++] = s; continue; }
        if (s === 256) break;
        const len = LB[s - 257] + bits(LE[s - 257]);
        const ds = decode(dt);
        const from = o - DB[ds] - bits(DE[ds]);
        for (let i = 0; i < len; i++) out[o + i] = out[from + i];
        o += len;
      }
    }
    return out;
  }

  /** 広げたデータを、使える形にする（目録 JSON ＋ 数の列。詰め方は tools/realmap/build.mjs） */
  function open(raw) {
    if (String.fromCharCode(raw[0], raw[1], raw[2], raw[3]) !== 'YFR1') throw new Error('地図のデータの形がちがいます');
    const n = raw[4] | raw[5] << 8 | raw[6] << 16 | raw[7] << 24;
    const head = JSON.parse(new TextDecoder().decode(raw.subarray(8, 8 + n)));
    const base = 8 + n;
    const sec = (k) => head.sec[k].map(([a, len]) => raw.subarray(base + a, base + a + len));
    /** 符号つき・可変長の数の列を、点の列（経度, 緯度, 経度, …）に戻す */
    const lines = (k, unit) => {
      const [N, X, Y] = sec(k);
      let ni = 0; let xi = 0; let yi = 0; let px = 0; let py = 0;
      const out = [];
      while (ni < N.length) {
        let c = 0; let sh = 0; let b;
        do { b = N[ni++]; c |= (b & 127) << sh; sh += 7; } while (b > 127);
        const a = new Float64Array(c * 2);
        for (let i = 0; i < c; i++) {
          let v = 0; sh = 0;
          do { b = X[xi++]; v |= (b & 127) << sh; sh += 7; } while (b > 127);
          px += v & 1 ? -(v >>> 1) - 1 : v >>> 1;
          v = 0; sh = 0;
          do { b = Y[yi++]; v |= (b & 127) << sh; sh += 7; } while (b > 127);
          py += v & 1 ? -(v >>> 1) - 1 : v >>> 1;
          a[i * 2] = px * unit; a[i * 2 + 1] = py * unit;
        }
        out.push(a);
      }
      return out;
    };
    const arcs = lines('arcJ', 0.001).concat(lines('arcW', 0.002));
    // 形ごとの輪（線の番号の並び。負は逆向き）
    const RB = sec('rings')[0];
    let p = 0;
    const u = () => { let v = 0; let sh = 0; let b; do { b = RB[p++]; v |= (b & 127) << sh; sh += 7; } while (b > 127); return v; };
    const rings = head.shapes.map(() => { const r = []; for (let k = u(); k > 0; k--) { const l = new Int32Array(u()); for (let i = 0; i < l.length; i++) { const v = u(); l[i] = v & 1 ? -(v >>> 1) - 1 : v >>> 1; } r.push(l); } return r; });
    // 高さ：左・上・左上から予想した値との差で詰めてある
    const RL = sec('relief');
    const relief = head.relief.map((g, gi) => {
      const src = RL[gi]; const d = new Uint8Array(g.w * g.h);
      for (let y = 0, i = 0; y < g.h; y++) for (let x = 0; x < g.w; x++, i++) {
        const a = x ? d[i - 1] : y ? d[i - g.w] : 0; const b = y ? d[i - g.w] : a; const c = x && y ? d[i - g.w - 1] : b;
        const lo = a < b ? a : b; const hi = a < b ? b : a; const q = a + b - c;
        const v = src[i];
        d[i] = (q < lo ? lo : q > hi ? hi : q) + (v & 1 ? -(v >> 1) - 1 : v >> 1);
      }
      return Object.assign({ data: d }, g);
    }).sort((a, b) => a.s - b.s); // こまかい格子を先に
    D = Object.assign(head, { arcs, rings, reliefs: relief, coverData: sec('cover')[0], riverPts: lines('river', 0.004), lakePts: lines('lake', 0.002), areaPts: lines('area', 0.02) });
    catalogue();
    return D;
  }

  // ───────────────── 目録（選べる場所） ─────────────────
  /** まとまりの名前（画面に出す順） */
  const GROUPS = [['world', '世界・大陸'], ['as', 'アジアの国・地域'], ['eu', 'ヨーロッパの国・地域'], ['af', 'アフリカの国・地域'], ['na', '北アメリカの国・地域'], ['sa', '南アメリカの国・地域'], ['oc', 'オセアニアの国・地域'], ['jp', '日本・地方・都道府県'], ['ji', '日本の島'], ['wi', '世界の島']];
  let items = []; let byId = new Map();

  function catalogue() {
    items = [];
    const S = D.shapes;
    const all = (test) => { const r = []; S.forEach((s, i) => { if (test(s, i)) D.rings[i].forEach((_, k) => r.push([i, k])); }); return r; };
    const add = (o) => { o.keys = [o.name, o.kana, ...(o.alt || [])].filter(Boolean).map(norm); items.push(o); };
    add({ id: 'world', g: 'world', name: '世界', kana: 'せかい', alt: ['世界地図', '地球', '全体'], kind: 'world', rings: () => all((s) => s) });
    D.areasOf.forEach(([key, name, kana, alt, list, box]) => {
      const cont = list.filter((c) => c[0] === '*').map((c) => c.slice(1)); const set = new Set(list);
      add({ id: 'a:' + key, g: 'world', name, kana, alt, kind: 'area', box, rings: () => all((s) => (s.t === 'jp' ? set.has('JPN') || cont.includes('as') : set.has(s.c) || cont.includes(s.t))) });
    });
    const isJp = (s) => s.t === 'jp';
    add({ id: 'c:JPN', g: 'jp', name: '日本', kana: 'にほんにっぽん', alt: ['日本列島', '日本全国', 'Japan'], kind: 'japan', box: D.view.JPN, rings: () => all(isJp) });
    Object.keys(D.regions).forEach((k) => { const [name, kana, alt] = D.regions[k]; add({ id: 'r:' + k, g: 'jp', name, kana, alt, kind: 'jregion', rings: () => all((s) => isJp(s) && s.r === k) }); });
    S.forEach((s, i) => {
      if (isJp(s)) add({ id: 'p:' + s.c.slice(1), g: 'jp', name: s.n, kana: s.k, alt: s.a, kind: 'pref', box: D.view[s.n], rings: () => all((_, j) => j === i) });
      else if (!D.hide.includes(s.c)) add({ id: 'c:' + s.c, g: s.t === 'an' ? 'world' : s.t, name: s.n, kana: s.k, alt: s.a, kind: s.t === 'an' ? 'area' : 'country', box: D.view[s.c], rings: () => all((_, j) => j === i), size: s.s });
    });
    D.parts.forEach(([key, name, kana, alt, code, box, t]) => { const i = S.findIndex((s) => s.c === code); add({ id: 'b:' + key, g: t, name, kana, alt, kind: 'part', box, rings: () => all((_, j) => j === i) }); });
    D.isles.forEach((l) => add({ id: 'i:' + l.n, g: l.g, name: l.n, kana: l.k, kind: 'isle', rings: () => widen(l.r), isle: l.r }));
    byId = new Map(items.map((o) => [o.id, o]));
  }

  /** さがす言葉をそろえる：カタカナ→ひらがな、全角英数→半角、小文字、記号・空白・長音なし、アクセント記号なし */
  function norm(s) {
    return String(s).normalize('NFKD').replace(/[\u0300-\u036f]/g, '').normalize('NFC').toLowerCase()
      .replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 96)).replace(/[\s・･、。,.'’`‐－–—()（）「」]/g, '').replace(/ー/g, '');
  }
  /** 名前・よみ・別の言い方からさがす（よく合う順） */
  function search(q, max) {
    const k = norm(q);
    if (!k) return [];
    const hit = [];
    items.forEach((o, i) => {
      let best = 0;
      o.keys.forEach((key, j) => {
        const at = key.indexOf(k);
        if (at < 0) return;
        const v = (key === k ? 100 : at === 0 ? 60 : 30) - Math.min(20, key.length - k.length) - (j > 1 ? 5 : 0);
        if (v > best) best = v;
      });
      if (best) hit.push([best + (o.kind === 'country' || o.kind === 'japan' ? 3 : o.kind === 'pref' ? 2 : 0), i]);
    });
    return hit.sort((a, b) => b[0] - a[0] || a[1] - b[1]).slice(0, max || 30).map(([, i]) => items[i]);
  }
  const item = (id) => byId.get(id) || null;
  const list = (g) => items.filter((o) => !g || o.g === g);

  /** 島の輪から、陸でつながっている輪（となりの国・県の分）まで広げる */
  function widen(start) {
    const users = new Map(); // 線 → 使っている輪
    D.rings.forEach((rs, i) => rs.forEach((l, k) => l.forEach((v) => { const a = v < 0 ? ~v : v; if (!users.has(a)) users.set(a, []); users.get(a).push([i, k]); })));
    const seen = new Set(start.map((r) => r.join())); const out = start.slice();
    for (let q = 0; q < out.length; q++) for (const v of D.rings[out[q][0]][out[q][1]]) for (const r of users.get(v < 0 ? ~v : v)) if (!seen.has(r.join())) { seen.add(r.join()); out.push(r); }
    return out;
  }

  // ───────────────── 投影と範囲 ─────────────────
  /** 投影：経度・緯度 → km（右が東、上が北） */
  function laea(lon0, lat0) {
    const s0 = Math.sin(lat0 * RAD); const c0 = Math.cos(lat0 * RAD);
    return {
      lon0, lat0,
      to(lon, lat, out) {
        const l = (lon - lon0) * RAD; const s = Math.sin(lat * RAD); const c = Math.cos(lat * RAD); const cl = Math.cos(l);
        const k = EARTH * Math.sqrt(2 / Math.max(1e-9, 1 + s0 * s + c0 * c * cl));
        out[0] = k * c * Math.sin(l); out[1] = k * (c0 * s - s0 * c * cl);
        return out;
      },
      /** 真ん中からの角の cos */
      near: (lon, lat) => s0 * Math.sin(lat * RAD) + c0 * Math.cos(lat * RAD) * Math.cos((lon - lon0) * RAD),
      from(x, y, out) {
        const rho = Math.hypot(x, y);
        if (rho < 1e-6) { out[0] = lon0; out[1] = lat0; return out; }
        const c = 2 * Math.asin(Math.min(1, rho / (2 * EARTH))); const sc = Math.sin(c); const cc = Math.cos(c);
        out[1] = Math.asin(clamp(cc * s0 + y * sc * c0 / rho, -1, 1)) / RAD;
        out[0] = lon0 + Math.atan2(x * sc, rho * c0 * cc - y * s0 * sc) / RAD;
        return out;
      },
    };
  }
  /** 輪の点を順に（経度, 緯度）。線のつなぎ目の点は1回だけ */
  function eachPoint(ring, fn) {
    for (const v of ring) {
      const a = D.arcs[v < 0 ? ~v : v]; const n = a.length / 2;
      for (let i = 0; i + 1 < n; i++) { const j = v < 0 ? n - 1 - i : i; fn(a[j * 2], a[j * 2 + 1]); }
    }
  }
  /** 輪のおよその面積（km²）と、囲む箱。東西は、はじめの点から続けて数える（日付変更線をまたいでも切れないように） */
  function ringInfo(ring) {
    let w = 999; let s = 99; let e = -999; let n = -99; let sum = 0; let px; let py; let fx; let fy;
    eachPoint(ring, (x, y) => { if (x < w) w = x; if (x > e) e = x; if (y < s) s = y; if (y > n) n = y; if (px !== undefined) sum += (x - px) * RAD * (2 + Math.sin(y * RAD) + Math.sin(py * RAD)); else { fx = x; fy = y; } px = x; py = y; });
    sum += (fx - px) * RAD * (2 + Math.sin(fy * RAD) + Math.sin(py * RAD));
    return { box: [w, s, e, n], area: Math.abs(sum) * EARTH * EARTH / 2, hole: sum < 0 };
  }
  let infos = null;
  const info = (i, k) => { if (!infos) infos = D.rings.map((rs) => rs.map(() => null)); return infos[i][k] || (infos[i][k] = ringInfo(D.rings[i][k])); };

  /**
   * 見せる範囲を決める。範囲の箱が決まっているものは、その中の形で。無ければ、いちばん大きな陸と、その近くの島で
   * （とても離れた島まで入れると、本体が小さくなるため）
   */
  function windowOf(it, rings, opts) {
    if (it.kind === 'world') return { world: true, gw: 420, gh: 210, km: 40030 / 420, lon0: 0, lat0: 0 };
    let use = rings; let box = it.box || null;
    if (!box) {
      const L = rings.map((r) => ({ r, i: info(r[0], r[1]) })).filter((q) => !q.i.hole).sort((a, b) => b.i.area - a.i.area);
      const B = L[0].i.box.slice(); const kx = () => Math.cos((B[1] + B[3]) / 2 * RAD);
      const d0 = Math.hypot((B[2] - B[0]) * kx(), B[3] - B[1]);
      const inn = new Set([L[0].r]);
      for (let pass = 0; pass < 4; pass++) for (const q of L) {
        if (inn.has(q.r)) continue;
        const b = q.i.box; const sh = b[0] - B[2] > 180 ? -360 : B[0] - b[2] > 180 ? 360 : 0;
        const gx = Math.max(0, b[0] + sh - B[2], B[0] - b[2] - sh) * kx(); const gy = Math.max(0, b[1] - B[3], B[1] - b[3]);
        const g = Math.hypot(gx, gy); const big = Math.sqrt(q.i.area / L[0].i.area);
        if (g > d0 * (0.14 + 0.6 * big)) continue;
        inn.add(q.r);
        B[0] = Math.min(B[0], b[0] + sh); B[1] = Math.min(B[1], b[1]); B[2] = Math.max(B[2], b[2] + sh); B[3] = Math.max(B[3], b[3]);
      }
      use = Array.from(inn); box = B;
    }
    const polar = box[1] <= -89 || box[3] >= 89.9;
    let lon0 = (box[0] + box[2]) / 2; let lat0 = (box[1] + box[3]) / 2;
    if (polar) { lon0 = 0; lat0 = box[1] <= -89 ? -90 : 90; }
    const wide = box[2] - box[0];
    const pts = [];
    use.forEach(([i, k]) => eachPoint(D.rings[i][k], (x, y) => { let v = x; if (v < box[0] - 0.01) v += 360; else if (v > box[2] + 0.01) v -= 360; if (v >= box[0] - 0.01 && v <= box[2] + 0.01 && y >= box[1] - 0.01 && y <= box[3] + 0.01) pts.push(v, y); }));
    let P; let x0; let x1; let y0; let y1; const o = [0, 0];
    for (let pass = 0; pass < 3; pass++) {
      P = laea(lon0, lat0); x0 = 1e9; x1 = -1e9; y0 = 1e9; y1 = -1e9;
      for (let i = 0; i < pts.length; i += 2) { P.to(pts[i], pts[i + 1], o); if (o[0] < x0) x0 = o[0]; if (o[0] > x1) x1 = o[0]; if (o[1] < y0) y0 = o[1]; if (o[1] > y1) y1 = o[1]; }
      if (polar || pass === 2) break;
      P.from((x0 + x1) / 2, (y0 + y1) / 2, o);
      if (wide < 120) lon0 = o[0];
      lat0 = clamp(o[1], -85, 85);
    }
    // まわりに余白をあけて、細長すぎない形に
    const w = x1 - x0; const h = y1 - y0; const pad = Math.max(w, h) * 0.05 + 0.5;
    let W = w + pad * 2; let H = h + pad * 2;
    if (W / H > 1.75) H = W / 1.75; else if (W / H < 0.68) W = H * 0.68;
    // こまかすぎると、もとの形の粗さが目立つ。小さな島は、マスを少なめに
    const big = Math.max(W, H); const side = clamp(Math.round(big / 0.16), 240, MAX_SIDE) * (opts.fine || 1);
    let km = big / side;
    if (W * H / (km * km) > MAX_CELLS) km = Math.sqrt(W * H / MAX_CELLS);
    const gw = Math.round(W / km); const gh = Math.round(H / km);
    const cx = (x0 + x1) / 2; const cy = (y0 + y1) / 2;
    return { P, gw, gh, km, left: cx - gw * km / 2, top: cy + gh * km / 2, lon0, lat0, box };
  }
  /** 経度・緯度 ⇔ マスの座標（左上が 0, 0） */
  function mapper(v) {
    const o = [0, 0];
    if (v.world) return { to(lon, lat, out) { out[0] = (lon + 180) / 360 * v.gw; out[1] = (90 - lat) / 180 * v.gh; return out; }, from(x, y, out) { out[0] = x / v.gw * 360 - 180; out[1] = 90 - y / v.gh * 180; return out; } };
    return {
      to(lon, lat, out) { v.P.to(lon, lat, o); out[0] = (o[0] - v.left) / v.km; out[1] = (v.top - o[1]) / v.km; return out; },
      from(x, y, out) { return v.P.from(v.left + x * v.km, v.top - y * v.km, out); },
    };
  }

  // ───────────────── 形をマス目に写す ─────────────────
  /** 決まった数（種と番号）から、いつも同じ乱数 */
  const rnd = (a, b, c) => { let h = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(b + 0x7f4a7c15, 0xc2b2ae35) ^ Math.imul(c + 1, 0x27d4eb2f); h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d); h = Math.imul(h ^ (h >>> 12), 0x297a2d39); return ((h ^ (h >>> 15)) >>> 0) / 4294967296; };

  /** 閉じた輪（マスの座標の列）の中のマス（真ん中の点が入るもの）を、行ごとに hit(y, x0, x1) で知らせる。f はマスの細かさ */
  function scan(ring, w, h, f, hit) {
    let lo = 1e9; let hi = -1e9;
    for (let i = 1; i < ring.length; i += 2) { const y = ring[i] * f; if (y < lo) lo = y; if (y > hi) hi = y; }
    const y0 = Math.max(0, Math.ceil(lo - 0.5)); const y1 = Math.min(h - 1, Math.ceil(hi - 0.5) - 1);
    if (y1 < y0) return;
    const rows = Array.from({ length: y1 - y0 + 1 }, () => []);
    let ax = ring[ring.length - 2] * f; let ay = ring[ring.length - 1] * f;
    for (let i = 0; i < ring.length; i += 2) {
      const bx = ring[i] * f; const by = ring[i + 1] * f;
      if (ay !== by) {
        const up = ay < by; const ty = up ? ay : by; const ey = up ? by : ay;
        for (let y = Math.max(y0, Math.ceil(ty - 0.5)); y <= y1 && y + 0.5 < ey; y++) rows[y - y0].push(ax + (bx - ax) * (y + 0.5 - ay) / (by - ay));
      }
      ax = bx; ay = by;
    }
    rows.forEach((r, i) => {
      r.sort((a, b) => a - b);
      for (let k = 0; k + 1 < r.length; k += 2) {
        const a = Math.max(0, Math.ceil(r[k] - 0.5)); const b = Math.min(w, Math.ceil(r[k + 1] - 0.5));
        if (b > a) hit(i + y0, a, b);
      }
    });
  }

  /**
   * 線（経度・緯度）を、マスの座標にする。長い線は、曲がって写るので細かく分ける。rough が真なら、粗い海岸線に
   * 小さな出入りを足す（もとのデータより細かい地図で、海岸がまっすぐな線の集まりに見えないように）
   */
  function toCells(a, M, no, rough) {
    const out = []; const p = [0, 0]; const n = a.length / 2;
    let px = 0; let py = 0;
    const fine = (x0, y0, x1, y1, depth, id) => {
      const L = Math.hypot(x1 - x0, y1 - y0);
      if (L < 1.3 || depth > 7) return;
      const k = (rnd(no, id, depth) - 0.5) * L * 0.34;
      const mx = (x0 + x1) / 2 - (y1 - y0) / L * k; const my = (y0 + y1) / 2 + (x1 - x0) / L * k;
      fine(x0, y0, mx, my, depth + 1, id * 2); out.push(mx, my); fine(mx, my, x1, y1, depth + 1, id * 2 + 1);
    };
    for (let i = 0; i < n; i++) {
      const lon = a[i * 2]; const lat = a[i * 2 + 1];
      if (i) {
        const dx = lon - a[i * 2 - 2]; const dy = lat - a[i * 2 - 1];
        const st = Math.min(400, Math.ceil(Math.max(Math.abs(dx), Math.abs(dy)) / 0.6));
        for (let s = 1; s < st; s++) { M.to(lon - dx * (1 - s / st), lat - dy * (1 - s / st), p); out.push(p[0], p[1]); px = p[0]; py = p[1]; }
      }
      M.to(lon, lat, p);
      if (rough && i && Math.hypot(p[0] - px, p[1] - py) < 60) fine(px, py, p[0], p[1], 0, i);
      out.push(p[0], p[1]); px = p[0]; py = p[1];
    }
    return Float64Array.from(out);
  }

  /** 経度・緯度の輪の中に点があるか */
  function inRing(ring, x, y) {
    let c = false; let px; let py; let fx; let fy;
    const e = (ax, ay, bx, by) => { if ((ay > y) !== (by > y) && x < (bx - ax) * (y - ay) / (by - ay) + ax) c = !c; };
    eachPoint(ring, (a, b) => { if (px === undefined) { fx = a; fy = b; } else e(px, py, a, b); px = a; py = b; });
    e(px, py, fx, fy);
    return c;
  }

  /**
   * 陸と海・どの国か・岸までの距離。
   * 返り値：{ ring（マスごとの輪の番号。海は -1）, R（輪の一覧）, own2（2倍の細かさの、形の番号）, cd（岸までの距離・マス）, coasts, used }
   */
  function raster(v, M, target, around, seed) {
    const { gw, gh } = v; const N = gw * gh;
    const reach = v.world ? 999 : Math.hypot(gw, gh) / 2 * v.km * 1.12 / EARTH; // 真ん中から、地図の角までの角（ラジアン）
    const lim = v.world ? -2 : Math.cos(Math.min(Math.PI, reach));
    // 近くにある線だけを使う
    const near = new Uint8Array(D.arcs.length);
    D.arcs.forEach((a, i) => { if (v.world) { near[i] = 1; return; } for (let k = 0; k < a.length; k += 2) if (v.P.near(a[k], a[k + 1]) > lim) { near[i] = 1; break; } });
    const mine = new Set(target.map((r) => r.join()));
    const R = []; // 描く輪
    D.shapes.forEach((s, i) => D.rings[i].forEach((l, k) => {
      const t = mine.has(i + ',' + k);
      if (!t && !around) return;
      const nb = l.some((q) => near[q < 0 ? ~q : q]);
      if (!nb && !(info(i, k).box[0] <= v.lon0 && info(i, k).box[2] >= v.lon0 && inRing(l, v.lon0, v.lat0))) return;
      R.push({ s: i, k, l, t, nb, hole: info(i, k).hole, area: info(i, k).area });
    }));
    // 線を使う輪の数：1つだけなら海岸、2つなら陸の境
    const uses = new Map();
    R.forEach((r, i) => r.l.forEach((q) => { const a = q < 0 ? ~q : q; if (!uses.has(a)) uses.set(a, []); uses.get(a).push(i); }));
    const rough = v.km < 1.2;
    const cells = new Map();
    const arcCells = (a) => { if (!cells.has(a)) cells.set(a, toCells(D.arcs[a], M, seed + a, rough && (uses.get(a) || []).length === 1)); return cells.get(a); };
    const ringCells = (r) => {
      const parts = Array.from(r.l, (q) => [arcCells(q < 0 ? ~q : q), q < 0]); let n = 0;
      parts.forEach(([a]) => { n += a.length - 2; });
      const o = new Float64Array(n); let j = 0;
      parts.forEach(([a, back]) => { const m = a.length / 2; for (let i = 0; i + 1 < m; i++) { const q = back ? m - 1 - i : i; o[j++] = a[q * 2]; o[j++] = a[q * 2 + 1]; } });
      return o;
    };
    const ring = new Int32Array(N).fill(-1); const own2 = new Int16Array(N * 4).fill(-1);
    // 大きい輪から順に（小さな国が、大きな国の中にあるとき、あとから上に書く）
    const order = R.map((_, i) => i).filter((i) => !R[i].hole).sort((a, b) => R[b].area - R[a].area);
    order.forEach((i) => {
      const r = R[i];
      if (!r.nb) { ring.fill(i); own2.fill(r.s); return; } // 地図ぜんぶが、この輪の中
      const c = ringCells(r);
      r.c = c;
      scan(c, gw, gh, 1, (y, a, b) => ring.fill(i, y * gw + a, y * gw + b));
      scan(c, gw * 2, gh * 2, 2, (y, a, b) => own2.fill(r.s, y * gw * 2 + a, y * gw * 2 + b));
    });
    // 岸（1つの輪だけが使う線）。日付変更線と南極点の切れ目は、岸ではない
    const coasts = [];
    uses.forEach((l, a) => {
      if (l.length !== 1) return;
      const g = D.arcs[a]; const c = arcCells(a);
      if (g.length * 1 === c.length) { // 切れ目をふくむ線は、そこで分ける
        let from = 0;
        for (let i = 0; i + 3 < g.length; i += 2) {
          const cut = (Math.abs(g[i]) > 179.98 && Math.abs(g[i + 2]) > 179.98) || (g[i + 1] < -89.9 && g[i + 3] < -89.9);
          if (cut) { if (i > from) coasts.push({ a, c: c.subarray(from, i + 2) }); from = i + 2; }
        }
        if (c.length - from >= 4) coasts.push({ a, c: from ? c.subarray(from) : c });
      } else if (!(Math.abs(g[0]) > 179.98 && Math.abs(g[2]) > 179.98)) coasts.push({ a, c });
    });
    return { ring, R, own2, coasts, uses, arcCells, order };
  }

  /** 点の列（線）までの距離を、まわり 4 マスまで正確に書きこむ */
  function near4(cd, gw, gh, c, from, mark, id) {
    const RCH = 4;
    for (let i = 0; i + 3 < c.length; i += 2) {
      let ax = c[i]; let ay = c[i + 1]; const ex = c[i + 2]; const ey = c[i + 3];
      if (Math.max(ax, ex) < -RCH || Math.min(ax, ex) > gw + RCH || Math.max(ay, ey) < -RCH || Math.min(ay, ey) > gh + RCH) continue;
      const L = Math.hypot(ex - ax, ey - ay); const st = Math.min(2000, Math.max(1, Math.ceil(L / 4)));
      for (let s = 0; s < st; s++) {
        const bx = s === st - 1 ? ex : ax + (ex - ax) / (st - s); const by = s === st - 1 ? ey : ay + (ey - ay) / (st - s);
        const dx = bx - ax; const dy = by - ay; const q = dx * dx + dy * dy;
        const x0 = Math.max(0, Math.floor(Math.min(ax, bx) - RCH)); const x1 = Math.min(gw - 1, Math.ceil(Math.max(ax, bx) + RCH)); const y0 = Math.max(0, Math.floor(Math.min(ay, by) - RCH)); const y1 = Math.min(gh - 1, Math.ceil(Math.max(ay, by) + RCH));
        for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
          const px = x + 0.5 - ax; const py = y + 0.5 - ay; const t = q ? clamp((px * dx + py * dy) / q, 0, 1) : 0;
          const d = Math.hypot(px - dx * t, py - dy * t); const k = y * gw + x;
          if (d < cd[k]) { cd[k] = d; if (mark) mark[k] = id; }
        }
        ax = bx; ay = by;
      }
    }
    return from;
  }
  /** 正確に測った所から先の距離を、となりへ広げて求める */
  function spread(cd, gw, gh) {
    const D2 = Math.SQRT2;
    for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) { const k = y * gw + x; let v = cd[k]; if (x) v = Math.min(v, cd[k - 1] + 1); if (y) { v = Math.min(v, cd[k - gw] + 1); if (x) v = Math.min(v, cd[k - gw - 1] + D2); if (x < gw - 1) v = Math.min(v, cd[k - gw + 1] + D2); } cd[k] = v; }
    for (let y = gh - 1; y >= 0; y--) for (let x = gw - 1; x >= 0; x--) { const k = y * gw + x; let v = cd[k]; if (x < gw - 1) v = Math.min(v, cd[k + 1] + 1); if (y < gh - 1) { v = Math.min(v, cd[k + gw] + 1); if (x < gw - 1) v = Math.min(v, cd[k + gw + 1] + D2); if (x) v = Math.min(v, cd[k + gw - 1] + D2); } cd[k] = v; }
  }

  NS.RealMap = { load, open, gunzip, inflate, list, item, search, norm, GROUPS, loaded: () => !!D, _t: { windowOf, mapper, raster, near4, spread, laea, scan, toCells, info, widen, data: () => D } };
})(typeof globalThis !== 'undefined' ? (globalThis.Tsuzuri = globalThis.Tsuzuri || {}) : (window.Tsuzuri = window.Tsuzuri || {}));
