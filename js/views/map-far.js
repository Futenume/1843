/*
 * 夢筆 — 地図：くわしい地図（紙）の、まわりの下絵
 *
 * くわしい地図は、見えている所と、そのすぐ外側の分しか作らない。指で大きく動かすと、その外へ出るので、次の紙ができるまでの間、
 * もとの地図を何倍にも引きのばした絵（木や地名が巨大で、ぼやけている）が見えていた。そこで、次の2つを用意する：
 *   ・まわりの下絵 … くわしい地図を出したら、続けて、まわりの広い所の絵も、画面の裏で作っておく。木も地名も、くわしい地図と同じ大きさ。
 *     次の紙ができるまでのつなぎなので、こまかさは控えめ（軽く、早くできる）。残すのは絵だけで、さわって選ぶことはできない
 *   ・地形だけの下絵 … それも間に合わない所には、もとの地図の、木や地名を除いた地形だけの絵を、ぼかして敷く
 * 広く使われている地図の部品も、同じ2段がまえ：外側や行き先を先に用意し（OpenLayers の nextExtent・Leaflet の keepBuffer）、
 * 間に合わない所には、粗い段の絵を出す（OpenLayers の preload・MapLibre の prefetchZoomDelta）
 *
 * 拡大の部品（js/views/map-zoom.js）から、使う部品（z）を受け取って働く：NS.MapFar.make(z)
 */
(function (NS) {
  'use strict';
  const CELL = 4;
  const WIDE = [1.2, 0.85]; // 見えている所の外側に、どれだけ用意するか（画面の幅・高さの何倍か）
  const NEAR = [0.5, 0.35]; // 残りがこれより少なくなったら、作り直す
  const RES = 0.6; // 地形のこまかさ（地図の1単位を、何画素で）
  const DOTS = 1.4; // 絵のこまかさ（画面の CSS の1画素を、何画素で）
  const EDGE = 28; // ふちを、下の絵に溶けこませる幅（CSS の画素）
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  function make(z) {
    const kit = z.kit; const M = z.m;
    let F = null; // でき上がった下絵 { canvas, scale, k, f, X0, Y0, gw, gh, rev, room }
    let J = null; // 作っている下絵 { no, plan, room, rev, css, step: 'sum' 計算 → 'land' 地形 → 'draw' 木や地名, … }
    let rest = 0; // うまくいかなかったとき、この時刻までは頼まない

    /** 力の弱い端末では、作らない（地形だけの下絵で間に合わせる） */
    const weak = () => (navigator.deviceMemory || 4) < 2 || (navigator.hardwareConcurrency || 4) < 3;
    const free = (c) => { if (!c) return; if (c.close) c.close(); else { c.width = 0; c.height = 0; } };

    /** 見えている所 w のまわりに用意する範囲。広すぎると時間がかかるので、マスの数が most までに収まるように縮める */
    function planOf(w) {
      const vw = w.x1 - w.x0; const vh = w.y1 - w.y0; const most = kit.coarse() ? 1.9e5 : 3.6e5; let q = 1;
      while (q > 0.1 && vw * vh * (1 + 2 * WIDE[0] * q) * (1 + 2 * WIDE[1] * q) > most) q -= 0.02;
      const a = WIDE[0] * q; const b = WIDE[1] * q; const lo = (v) => Math.floor(v / 8) * 8; const hi = (v) => Math.ceil(v / 8) * 8;
      const X0 = clamp(lo(w.x0 - vw * a), 0, w.W); const Y0 = clamp(lo(w.y0 - vh * b), 0, w.H);
      return { room: [a, b], plan: { k: w.k, X0, Y0, gw: Math.min(w.W, hi(w.x1 + vw * a)) - X0, gh: Math.min(w.H, hi(w.y1 + vh * b)) - Y0 } };
    }
    /** 範囲 r が、見えている所 w と、そのまわり（画面の a 倍・b 倍）を覆っているか */
    function holds(r, w, a, b) {
      const px = (w.x1 - w.x0) * a; const py = (w.y1 - w.y0) * b; return r.X0 <= Math.max(0, w.x0 - px) && r.Y0 <= Math.max(0, w.y0 - py) && r.X0 + r.gw >= Math.min(w.W, w.x1 + px) && r.Y0 + r.gh >= Math.min(w.H, w.y1 + py);
    }
    const plenty = (r, room, w) => r.k === w.k && holds(r, w, Math.min(NEAR[0], room[0] * 0.5), Math.min(NEAR[1], room[1] * 0.5));

    /** 見えている所 w のまわりの下絵が、足りないか（作っている途中なら、足りていることにする） */
    function short(w) {
      const m = M(); const q = z.q(); if (!q || !q.worker || weak() || !NS.MapLand.usable() || rest > performance.now()) return false; const rev = z.rev(m);
      if (F && F.rev !== rev) drop(); // 直した後は、前の絵を見せない（直す前の姿が、ちらっと見えてしまう）
      if (J && (J.rev !== rev || !plenty(J.plan, J.room, w))) halt();
      return !J && !(F && plenty(F, F.room, w)) && !(m.low && m.sheet.rev === rev && m.sheet.k === w.k && holds(m.sheet, w, WIDE[0], WIDE[1]));
    }
    /** 下絵を頼む。くわしい地図の計算が済んでから（計算する所は1つなので、先に頼むと、くわしい地図が遅れる） */
    function ask(w) {
      if (!short(w)) return; const m = M(); const { plan, room } = planOf(w); const no = z.next();
      J = { no, plan, room, rev: z.rev(m), css: z.baseView(m).zoom / w.f, step: 'sum', doc: null, it: null, canvas: null, raf: 0, stop: null, boost: 1 };
      z.q().worker.postMessage({ t: 'sheet', no, rev: z.send(m), plan, hide: kit.hidden(m.low || m) });
    }
    /** 計算する所からの返事。下絵の分なら true */
    function got(d) {
      const j = J; if (!j || j.no !== d.no || j.step !== 'sum') return false;
      if (d.t === 'error') { J = null; rest = performance.now() + 20000; return true; }
      const s = d.sheet; j.step = 'land'; d.res = RES; d.w = Math.round(s.gw * CELL * RES); d.h = Math.round(s.gh * CELL * RES); d.img = z.blank(d.w, d.h); d.mask = z.blank(d.w, d.h); const g = d.img.getContext('2d'); const k = d.mask.getContext('2d');
      j.doc = z.docOf(d);
      j.stop = NS.MapLand.paint({ key: 's' + d.no, map: s, H: d.H, B: d.B, res: RES, w: d.w, h: d.h, mask: true, later: true }, {
        band: (y0, y1, img, mask) => { NS.MapLand.put(g, img, y0, d.w, y1 - y0); NS.MapLand.put(k, mask, y0, d.w, y1 - y0); },
        done: () => { if (J !== j) return; j.stop = null; j.step = 'draw'; begin(j); }, fail: () => { if (J === j) halt(); },
      });
      if (!j.stop) halt();
      return true;
    }
    function begin(j) {
      const d = j.doc; const cs = Math.min(j.css * Math.min(M().dpr, DOTS), Math.sqrt((kit.coarse() ? 4.5e6 : 8e6) / (d.W * d.Hpx))); j.scale = cs;
      j.canvas = z.blank(Math.max(1, Math.ceil(d.W * cs)), Math.max(1, Math.ceil(d.Hpx * cs))); j.raf = requestAnimationFrame(() => draw(j));
    }
    /** 木や地名を、手のあいたときに少しずつ描く。見せている地図の絵が、いつも先 */
    function draw(j) {
      const m = M(); if (J !== j || !m || !m.map) return; const later = () => { j.raf = requestAnimationFrame(() => draw(j)); };
      if (j.rev !== z.rev(m)) { halt(); return; }
      if (z.coming() || z.busy(m) || m.job || m.sceneJob || m.viewJob || m.tpart || kit.handOn(160)) { later(); return; }
      const budget = kit.budget(8); if (budget <= 0) { later(); return; } const t0 = performance.now(); let done = false;
      z.withDoc(j.doc, () => {
        const boost = kit.boost(); kit.boost(j.boost);
        try {
          if (!j.it) j.it = kit.steps(j.canvas.getContext('2d'), { scale: j.scale, css: j.css, tx: 0, ty: 0, w: j.canvas.width, h: j.canvas.height, editing: true, scene: true }, { slice: 'far' });
          while (performance.now() - t0 < budget) { const r = j.it.next(); if (r.done) { done = true; break; } kit.flush(r.value); }
        } finally { j.boost = kit.boost(); kit.boost(boost); }
      });
      kit.used(t0); if (!done) { later(); return; }
      const p = j.plan; soften(j); const was = F; F = { canvas: j.canvas, scale: j.scale, k: p.k, f: 2 ** p.k, X0: p.X0, Y0: p.Y0, gw: p.gw, gh: p.gh, rev: j.rev, room: j.room };
      free(j.doc.base); free(j.doc.mask); kit.freeLayer('far'); J = null; if (was) free(was.canvas);
      if (m.low && !z.covered()) kit.draw(true); // もう外へ動かしていて、次の紙を待っている：すぐに見せる
    }
    /** ふちを、下の絵に溶けこませる（地図のはしは、そのまま） */
    function soften(j) {
      const c = j.canvas; const g = c.getContext('2d'); const p = j.plan; const r = z.root(M()); const f = 2 ** p.k; const e = EDGE / j.css * j.scale;
      g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = 'destination-out';
      [[p.X0 > 0, 0, 0, e, 0], [p.X0 + p.gw < r.gw * f, c.width, 0, c.width - e, 0], [p.Y0 > 0, 0, 0, 0, e], [p.Y0 + p.gh < r.gh * f, 0, c.height, 0, c.height - e]].forEach(([on, x0, y0, x1, y1]) => {
        if (!on) return; const q = g.createLinearGradient(x0, y0, x1, y1); q.addColorStop(0, 'rgba(0,0,0,1)'); q.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = q; g.fillRect(Math.min(x0, x1), Math.min(y0, y1), Math.abs(x1 - x0) || c.width, Math.abs(y1 - y0) || c.height);
      });
      g.globalCompositeOperation = 'source-over';
    }
    /** 作りかけを、やめる。sum … まだ計算の途中のときだけ（くわしい地図を頼むと、計算する所は、そちらへ移る） */
    function halt(sum) {
      const j = J; if (!j || (sum && j.step !== 'sum')) return; J = null; if (j.raf) cancelAnimationFrame(j.raf); if (j.stop) j.stop();
      if (j.doc) { free(j.doc.base); free(j.doc.mask); } free(j.canvas); if (j.it) kit.freeLayer('far');
    }
    function drop() { if (F) free(F.canvas); F = null; }
    function close() { halt(); drop(); rest = 0; }

    /** もとの地図の、地形だけの絵（木や地名なし）を、小さくして、ぼかしたもの */
    function plain(low) {
      if (low.plain) return low.plain; const b = low.base; if (!b || !b.width) return null; const c = z.blank(low.map.gw * 2, low.map.gh * 2); const g = c.getContext('2d');
      g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high'; g.drawImage(b, 0, 0, c.width, c.height); if ('filter' in g) { g.filter = 'blur(1.2px)'; g.drawImage(b, 0, 0, c.width, c.height); g.filter = 'none'; }
      return (low.plain = c);
    }
    /** くわしい地図の下に敷く絵を、下から順に：{ canvas, k 1画素の大きさ, x, y 左上 }（CSS の画素で） */
    function under(m) {
      const s = m.sheet; if (!m.low || !s) return []; const out = []; const b = plain(m.low); const at = (canvas, f, X0, Y0, scale) => out.push({ canvas, k: m.zoom * s.f / f / scale, x: m.ox + (X0 * s.f / f - s.X0) * CELL * m.zoom, y: m.oy + (Y0 * s.f / f - s.Y0) * CELL * m.zoom });
      if (b) at(b, 1, 0, 0, 2 / CELL);
      if (F && F.rev === z.rev(m) && Math.abs(F.k - s.k) <= 1) at(F.canvas, F.f, F.X0, F.Y0, F.scale);
      return out;
    }
    return { short, ask, got, halt, close, under, state: () => ({ ready: F ? { k: F.k, X0: F.X0, Y0: F.Y0, gw: F.gw, gh: F.gh } : null, step: J ? J.step : '' }) };
  }

  NS.MapFar = { make };
})(window.Tsuzuri = window.Tsuzuri || {});
