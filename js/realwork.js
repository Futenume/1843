/*
 * 夢筆 — 「現実の世界」の地図を拡大したときの、くわしい地図（紙）を、画面とは別の作業場（Web Worker）で作る。
 * どの地図でも、拡大したときの細かい地形は、ここで描く
 *
 * 紙を1枚作るには、形・高さ・川・町の計算がいる。画面と同じ所で計算すると、その間、指で動かしている地図が止まるので、
 * 計算だけを、こちらで行う。画面（js/views/map-zoom.js）とは、短い知らせ（postMessage）でやりとりする：
 *   画面から … { t: 'map', rev, map, H, B } もとの地図（変わったときだけ）
 *              { t: 'sheet', no, rev, plan, hide, res } 紙を1枚。前の頼みは、とりやめる
 *              { t: 'land', gen, map, H, B } もとの地図の、地形だけ（変わったときだけ）
 *              { t: 'detail', no, sheet, x0, y0, w, h, res } 紙（sheet が 0 なら、もとの地図）の一部の地形を、こまかく
 *              { t: 'base', w, h, res, y0, y1 } もとの地図の地形の絵（w×h 画素）の、y0〜y1 の行（地図を開くとき。js/views/map-land.js）
 *              { t: 'fields' } もとの地図の、傾きや海岸からの距離
 *              { t: 'adopt', rev } 控えのない地図に、控えを付ける
 *              { t: 'warm' } 部品とデータを、先に読んでおく（はじめて拡大したときに、待たせない）
 *   こちらから … { t: 'say', no, what } いま何をしているか　{ t: 'sheet', no, rev, sheet, H, B, res, img, mask }
 *                { t: 'detail', no, img … }　{ t: 'base', y0, y1, img, mask }　{ t: 'fields', fields }　{ t: 'adopt', rev, real, ids }　{ t: 'error', no, message }
 * 作品の文章や設定は、ここには来ない（来るのは、地図の形と、地図に置いた物だけ）。通信は、地図のデータ（data/realmap.bin）を読むときだけ
 */
'use strict';
self.window = self; // 部品は window.Tsuzuri に自分を入れる。画面のない所でも、同じように
self.Tsuzuri = self.Tsuzuri || {};
(function (NS) {
  const here = new URL(self.location.href); const ver = here.search;
  NS.BASE = new URL('../', here).href; // data/ と js/ のある所
  NS.VERSION = { id: here.searchParams.get('v') || '' };
  const need = (...files) => importScripts(...files.map((f) => NS.BASE + 'js/' + f + '.js' + ver));
  need('mapengine');
  const E = NS.MapEngine;
  /** くわしい地図を作る部品（空想の地図では要らないので、使うときに読む） */
  const parts = () => { if (!NS.RealZoom) need('areas', 'realmap', 'realzoom'); return NS.RealZoom; };
  let root = null; // { rev, map, H, B }
  let land = null; // { gen, map, H, B } 細かい地形を描くための、もとの地図の地形
  let now = 0; // いま頼まれている紙の番号
  const sheets = new Map(); // 番号 → { map, H, B }（こまかい地形を描くため。新しい方から3枚まで）
  let fine = 0; // いま頼まれている、こまかい地形の番号

  /** たまっている知らせ（とりやめなど）を受け取るために、ひと息つく */
  const breathe = () => new Promise((r) => setTimeout(r, 0));
  const image = (w, h) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) });
  /** 画素の列 → 画面の側で、そのまま貼れる画像（何百万画素も写し直さずに済む）。作れない環境では、画素の列のまま */
  async function ready(img) {
    try { return await createImageBitmap(new ImageData(img.data, img.width, img.height)); } catch (e) { return img.data; }
  }
  const load = (p) => p.buffer || p;
  /** 地形の絵を、帯に分けて描く。stop() が true になったら、やめて false */
  async function paint(map, H, B, img, res, mask, x0, y0, stop) {
    let y = 0; let rows = 48;
    while (y < img.height) {
      const t = performance.now(); const y1 = Math.min(img.height, y + rows);
      E.renderTerrain(map, H, B, img, 0, y, img.width, y1, res, mask, x0, y0);
      rows = Math.max(8, Math.min(400, Math.round((y1 - y) * 60 / Math.max(4, performance.now() - t)))); y = y1;
      await breathe(); if (stop()) return false;
    }
    return true;
  }

  async function makeSheet(q) {
    now = q.no; fine = 0; const off = () => now !== q.no; const Z = parts();
    await NS.RealMap.load(); if (off() || !root || root.rev !== q.rev) return;
    const it = Z.derive(root.map, root.H, root.B, q.plan, { hide: q.hide }); let r;
    for (;;) { r = it.next(); if (r.done) break; self.postMessage({ t: 'say', no: q.no, what: r.value }); await breathe(); if (off()) return; }
    const s = r.value; const { H, B } = s; delete s.H; delete s.B; const w = Math.round(s.gw * s.cell * q.res); const h = Math.round(s.gh * s.cell * q.res);
    const img = image(w, h); const mask = image(w, h);
    if (!await paint(s, H, B, img, q.res, mask, 0, 0, off)) return;
    // こまかい地形を描くときのために、こちらにも写しを残す
    sheets.set(q.no, { map: { gw: s.gw, gh: s.gh, cell: s.cell, seed: s.seed, style: s.style, region: s.region }, H: H.slice(), B: B.slice() });
    while (sheets.size > 3) sheets.delete(sheets.keys().next().value);
    const a = await ready(img); const b = await ready(mask); if (off()) return;
    self.postMessage({ t: 'sheet', no: q.no, rev: q.rev, sheet: s, H, B, res: q.res, w, h, img: a, mask: b }, [H.buffer, B.buffer, load(a), load(b)]);
  }

  async function makeDetail(q) {
    fine = q.no; const s = q.sheet ? sheets.get(q.sheet) : land; if (!s) return;
    const img = image(Math.ceil(q.w * q.res), Math.ceil(q.h * q.res));
    if (!await paint(s.map, s.H, s.B, img, q.res, null, q.x0, q.y0, () => fine !== q.no)) return;
    const a = await ready(img); if (fine !== q.no) return;
    self.postMessage({ t: 'detail', no: q.no, sheet: q.sheet, x: q.x0, y: q.y0, w: img.width / q.res, h: img.height / q.res, res: q.res, pw: img.width, ph: img.height, img: a }, [load(a)]);
  }

  /** もとの地図の地形の絵を、y0〜y1 の行だけ（画面の側で一度に描いたときと、1画素も違わない） */
  function makeBase(q) {
    const part = () => ({ width: q.w, height: q.h, top: q.y0, data: new Uint8ClampedArray(q.w * (q.y1 - q.y0) * 4) }); const img = part(); const mask = part();
    E.renderTerrain(land.map, land.H, land.B, img, 0, q.y0, q.w, q.y1, q.res, mask);
    self.postMessage({ t: 'base', y0: q.y0, y1: q.y1, img: img.data, mask: mask.data }, [img.data.buffer, mask.data.buffer]);
  }
  function giveFields() {
    const F = E.terrainFields(land.H, land.map.gw, land.map.gh, land.map.cell); const fields = {}; const move = [];
    for (const k in F) { const v = F[k]; fields[k] = v && v.buffer ? v.slice() : v; if (v && v.buffer) move.push(fields[k].buffer); }
    self.postMessage({ t: 'fields', fields }, move);
  }

  async function adopt(q) {
    const Z = parts(); await NS.RealMap.load(); if (!root || root.rev !== q.rev) return;
    const r = Z.adopt(root.map, root.H, root.B); self.postMessage({ t: 'adopt', rev: q.rev, real: r && r.real, ids: r && r.ids });
  }

  self.onmessage = (e) => {
    const q = e.data || {};
    const bad = (err) => { self.postMessage({ t: 'error', of: q.t, no: q.no || 0, message: String((err && err.message) || err) }); };
    if (q.t === 'map') root = { rev: q.rev, map: q.map, H: q.H, B: q.B };
    else if (q.t === 'sheet') makeSheet(q).catch(bad);
    else if (q.t === 'land') { land = { gen: q.gen, map: q.map, H: q.H, B: q.B }; fine = 0; }
    else if (q.t === 'stop') now = 0;
    else if (q.t === 'base' || q.t === 'fields') { try { if (q.t === 'base') makeBase(q); else giveFields(); } catch (err) { bad(err); } }
    else if (q.t === 'detail') makeDetail(q).catch(bad);
    else if (q.t === 'adopt') adopt(q).catch(bad);
    else if (q.t === 'warm') { parts(); NS.RealMap.load().catch(() => {}); } // 読めなくても、使うときに、もう一度読む
  };
})(self.Tsuzuri);
