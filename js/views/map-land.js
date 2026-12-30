/*
 * 夢筆 — 地図を開くとき・作り直すときの、地形の絵（陸・海・起伏・波線）を、画面の裏で、手分けして描く。
 *
 * 地形の絵は200万画素ほどあり、1画素ずつ、色・陰影・海岸からの距離を計算する。画面と同じ所で描くと、指の動きを止めないように
 * 少しずつしか進められず、そのたびに画面も描き直すので、開くのに時間がかかる。
 * 画面とは別の所（Web Worker。js/realwork.js）を2〜3つ開けて、横長の帯に分けて頼む。計算の式は同じなので、絵は1画素も変わらない。
 * 使えないとき（1ファイル版・古いブラウザなど）は null を返し、js/views/map.js が、画面の側で少しずつ描く
 */
(function (NS) {
  'use strict';
  const UI = NS.UI;
  const ROWS = 40; // 1回に頼む行の数。上から順に、少しずつ見えてくるくらいに
  let off = false; // この端末では使えない
  let spare = []; // 描き終えて、手のあいている作業場。拡大したときの計算（js/views/map-zoom.js）に、そのまま使う

  /** 画面の裏で動く作業場を1つ。使えない所では、例外を投げる */
  function crew() {
    const w = spare.pop(); if (w) return w;
    if (typeof Worker !== 'function' || !/^http/.test(location.protocol) || typeof globalThis.__tsuzuriRealZoom === 'function') throw new Error('別の所では計算できません');
    return new Worker(UI.swURL(new URL('js/realwork.js', location.href).href + (NS.VERSION ? '?v=' + NS.VERSION.id : '')));
  }
  /** 手分けする数。1つは画面のために残す。多くしても、熱くなるばかりで、あまり速くならない */
  const many = () => Math.max(1, Math.min(3, (navigator.hardwareConcurrency || 2) - 1));

  /**
   * 地形を描いてもらう。
   * o … { map, H, B, res, w, h }（w・h は、絵の画素の数）
   * on … band(y0, y1, img, mask) 帯が1つできた ／ done(fields) 全部できた（fields は、傾きや海岸からの距離。画面の側でも使える） ／ fail(わけ)
   * 返り値：とちゅうでやめる関数。頼めないときは null
   */
  function paint(o, on) {
    if (off) return null;
    const team = []; let over = false; let next = 0; let left = o.h; let fields = null;
    const end = (keep) => { over = true; for (const w of team) { w.onmessage = null; w.onerror = null; if (keep-- > 0) spare.push(w); else w.terminate(); } };
    const fail = (why) => { if (over) return; end(0); off = true; on.fail(why); };
    try { for (let i = many(); i > 0; i--) team.push(crew()); } catch (e) { end(0); off = true; return null; }
    const give = (w) => { if (next >= o.h) return; const y0 = next; next = Math.min(o.h, y0 + ROWS); w.postMessage({ t: 'base', w: o.w, h: o.h, res: o.res, y0, y1: next }); };
    const { gw, gh, cell, seed, style, region } = o.map;
    team.forEach((w, i) => {
      w.onerror = (e) => { if (e && e.preventDefault) e.preventDefault(); fail((e && e.message) || '動きません'); };
      w.onmessage = (e) => {
        const d = e.data || {}; if (over) return; if (d.t === 'error') { fail(d.message); return; }
        if (d.t === 'fields') fields = d.fields; else if (d.t === 'base') { give(w); left -= d.y1 - d.y0; on.band(d.y0, d.y1, d.img, d.mask); if (over) return; }
        if (!left && fields) { end(1); on.done(fields); }
      };
      const H = o.H.slice(); const B = o.B.slice(); w.postMessage({ t: 'land', gen: null, map: { gw, gh, cell, seed, style, region }, H, B }, [H.buffer, B.buffer]);
      give(w); give(w); // 2つずつ頼んでおく（受け渡しの間、手があかないように）
      if (!i) w.postMessage({ t: 'fields' });
    });
    return () => { if (!over) end(0); };
  }
  /** 手のあいている作業場を片づける（地図を閉じたとき） */
  function close() { spare.forEach((w) => w.terminate()); spare = []; }

  NS.MapLand = { paint, crew, close };
})(window.Tsuzuri = window.Tsuzuri || {});
