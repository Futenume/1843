/*
 * 夢筆 — 設定と本文の照合（食い違いのチェック）の進め方。比べる部品は js/crosscheck.js など（下の ENGINE）、画面は js/views/cross.js
 *
 * ・部品は、使うときだけ読み込む（書く画面で手のあいたとき・照合の画面を開いたとき）。古いブラウザで読み込めなければ、前からの調べ方のまま動く
 * ・長い話でも画面を待たせないように、少しずつ（1回に SLICE ミリ秒まで）進める。本文や設定が変わったら、そこでやめる
 * ・この端末の中だけで動く（AI は使わない。どこにも送らない）。本文も設定も書き換えない。結果は保存しない（いつも、いまの本文から作る）
 */
(function (NS) {
  'use strict';
  /** 比べる部品（合わせて約660KB。使うときに、この順で読み込む。tools/build.mjs もこの一覧を使う） */
  const ENGINE = ['js/vendor/ja-okuri.js', 'js/jaread.js', 'js/crosswords.js', 'js/crossgen.js', 'js/crossact.js', 'js/crosscheck.js', 'js/crossfind.js'];
  /** 続けて動かす長さ（ミリ秒）。これを過ぎたら、画面に順番をゆずる */
  const SLICE = 24;

  // ───── 部品を読み込む ─────
  let wait = null; let broken = false;
  const ready = () => !!(NS.CrossCheck && NS.CrossFind);
  function load() {
    if (ready()) return Promise.resolve();
    if (!wait) {
      wait = (async () => {
        // 1ファイル版（file:// では import() でファイルを読めない）は、部品を中に持っている（tools/build.mjs）
        if (typeof globalThis.__tsuzuriCross === 'function') { globalThis.__tsuzuriCross(); return; }
        const url = (f) => new URL(f, location.href).href + (NS.VERSION ? '?v=' + NS.VERSION.id : '');
        ENGINE.forEach((f) => { try { const l = document.createElement('link'); l.rel = 'modulepreload'; l.href = url(f); document.head.appendChild(l); } catch (e) { /* 先に取り寄せられなくても、下で読み込む */ } });
        for (const f of ENGINE) await import(url(f));
      })().then(() => { if (!ready()) throw new Error('照合の部品がそろいません'); }).catch((e) => { wait = null; if (e instanceof SyntaxError) broken = true; throw e; });
    }
    return wait;
  }
  /** このブラウザでは動かせない（部品の書き方が新しすぎる）と分かった */
  const unable = () => broken;

  /** 比べるものがある（設定資料・年表・世界の決まり）。enabled … 設定チェックの項目のオン・オフ（全部オフなら、調べない） */
  function has(p, enabled) {
    const on = (id) => !enabled || enabled[id] !== false; if (!['cross-person', 'cross-thing', 'cross-world', 'cross-time', 'appearance', 'age', 'size', 'timeline'].some(on)) return false;
    const r = p.rules || {}; return !!((p.entries || []).length || (p.timeline || []).length || (NS.WorldRules && NS.WorldRules.active(r)) || (r.bible && Object.keys(r.bible).some((k) => String(r.bible[k] || '').trim())));
  }

  // ───── 設定を、比べられる形にする ─────
  /** 設定の、比べるのに使う所だけを書き出したもの。同じなら、前に作った形をそのまま使う */
  function sigOf(p) {
    const point = (s) => (s && s.entryId ? [s.entryId, s.x, s.y] : 0);
    return JSON.stringify([
      (p.entries || []).map((e) => [e.id, e.type, e.name, e.aliases, e.fields, e.custom, e.notes, e.relations, e.gifts, e.appear, e.reading]),
      p.rules, p.timeline, p.timelineRows, p.timelineCal,
      (p.maps || []).map((m) => [m.name, m.gw, m.cell, (m.stamps || []).map(point).filter(Boolean), (m.labels || []).map(point).filter(Boolean)]),
    ]);
  }
  let book = null; // { id, sig, K, step, done } … いまの作品の設定（1つだけ覚える）
  /** いまの設定。はじめて、または変わったときは作り直しを始める（bookStep で少しずつ進める） */
  function bookOf(p) {
    const sig = sigOf(p); if (book && book.id === p.id && book.sig === sig) return book;
    const r = NS.CrossCheck.prepare(p); book = { id: p.id, sig, K: r.K, r, done: false }; kept.clear(); return book;
  }
  const bookStep = (b, ms) => { if (!b.done && b.r.step(ms)) { b.done = true; b.r = null; } return b.done; };

  // ───── 1話ずつ調べる ─────
  /** 調べ終わった話：話の id → { text, nar, no, hits, touches, seen, count }（作品と設定が同じ間だけ。no … 何話目か） */
  const kept = new Map();
  const narOf = (p, c) => (c && c.narrator) || (p.rules && p.rules.narrator) || 'auto';
  const noOf = (p, c) => p.chapters.findIndex((x) => x.id === c.id) + 1;
  const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
  const rest = () => new Promise((r) => setTimeout(r, 0));

  /**
   * 話 c の本文 text を調べる。間に画面を描く番を入れる。
   * opt.live … まだ続けてよいか（false なら、そこでやめて null を返す）　opt.wide … 機械が決められない所も集める（照合の画面）
   * opt.tick(進んだ割合) … 途中の知らせ
   */
  async function read(p, c, text, opt) {
    const o = opt || {}; const live = o.live || (() => true); const nar = narOf(p, c);
    if (!ready()) return null; let b = bookOf(p); let t0 = now();
    while (!bookStep(b, SLICE)) { await rest(); if (!live()) return null; if (book !== b) return null; t0 = now(); }
    const no = noOf(p, c); const old = kept.get(c.id); if (old && old.text === text && old.nar === nar && old.no === no && (old.touches || !o.wide)) return old;
    const how = { chapterNo: no, narrator: nar };
    if (now() - t0 > SLICE / 2) { await rest(); if (!live() || book !== b) return null; }
    const run = o.wide ? NS.CrossFind.begin(text, b.K, how) : NS.CrossCheck.begin(text, b.K, how);
    while (!run.step(SLICE)) { if (o.tick) o.tick(run.total ? run.at / run.total : 0); await rest(); if (!live() || book !== b) return null; }
    const got = { text, nar, no, hits: run.hits, touches: o.wide ? run.touches : null, seen: o.wide ? run.seen : null, count: o.wide ? run.count() : 0 };
    kept.set(c.id, got); b = null; return got;
  }

  /**
   * 前に調べた結果を、いまの本文 text の位置に直したもの（打っている途中・設定が同じ間だけ）。書き直した所にかかるものは入れない。
   * まだ調べていなければ null。返すもの：{ K, hits, exact … 本文がまったく同じ }
   */
  function quick(p, c, text) {
    if (!ready() || !book || book.id !== p.id || !book.done || book.sig !== sigOf(p)) return null;
    const old = kept.get(c.id); if (!old || old.nar !== narOf(p, c) || old.no !== noOf(p, c)) return null; if (old.text === text) return { K: book.K, hits: old.hits, exact: true };
    const a = old.text; const n = Math.min(a.length, text.length); let s = 0; while (s < n && a.charCodeAt(s) === text.charCodeAt(s)) s++;
    let e = 0; while (e < n - s && a.charCodeAt(a.length - 1 - e) === text.charCodeAt(text.length - 1 - e)) e++;
    const end = a.length - e; const by = text.length - a.length; const hits = [];
    old.hits.forEach((h) => { if (h.end <= s) hits.push(h); else if (h.start >= end) hits.push(Object.assign({}, h, { start: h.start + by, end: h.end + by })); });
    return { K: book.K, hits, exact: false };
  }

  /** 覚えているものを忘れる（作品を閉じたとき） */
  function forget() { book = null; kept.clear(); }

  NS.Cross = { ENGINE, SLICE, load, ready, unable, has, read, quick, forget, sigOf, book: () => book };
})(window.Tsuzuri = window.Tsuzuri || {});
