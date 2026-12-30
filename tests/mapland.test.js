/*
 * 地図の地形の絵を、画面の裏で手分けして描く部品（js/views/map-land.js・js/realwork.js）の点検。画面は使わない。
 *   ・帯に分けて描いた絵は、全部を一度に描いた絵と、1画素も違わない
 *   ・頼んだ行は、1行も抜けず、重ならない。とりやめた絵は、届かない
 *   ・作業場が動かないときは、「描けない」と1度だけ知らせて、次からは頼まれない（画面の側で描く）
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

globalThis.window = globalThis; globalThis.Tsuzuri = globalThis.Tsuzuri || {};
const JS = path.join(__dirname, '..', 'js');
['mapengine', 'areas', 'realmap', 'realzoom'].forEach((f) => require(path.join(JS, f + '.js')));
const NS = globalThis.Tsuzuri; const E = NS.MapEngine;
const same = (a, b) => Buffer.compare(Buffer.from(a.buffer, a.byteOffset, a.byteLength), Buffer.from(b.buffer, b.byteOffset, b.byteLength)) === 0;

const maps = [
  ['大陸（青緑）', E.newMap('大陸', { preset: 'continent', size: 'small', seed: 11, countries: 3, towns: 6, names: true }), {}],
  ['群島（古い紙）', E.newMap('群島', { preset: 'archipelago', size: 'small', seed: 5, countries: 2, towns: 4 }), { palette: 'parchment' }],
  ['大陸（海を高く）', E.newMap('水没', { preset: 'continent', size: 'small', seed: 77, countries: 0, towns: 0 }), { sea: 12 }],
];
maps.forEach((r) => Object.assign(r[1].style, r[2]));
const ground = (m) => ({ map: m, H: E.decodeHeights(m.height, m.gw * m.gh), B: E.decodeBiomes(m.biome, m.gw * m.gh) });
const pic = (w, h, top) => ({ width: w, height: h, top: top || 0, data: new Uint8ClampedArray(w * h * 4) });

test('帯に分けて描いた地形の絵は、全部を一度に描いた絵と、1画素も違わない', () => {
  for (const [name, m] of maps) for (const [res, x, y] of [[1, 0, 0], [1.25, 0, 0], [2.4, 131, 87]]) {
    const { H, B } = ground(m); const w = Math.round(m.gw * m.cell * Math.min(res, 1.25)); const h = Math.round(m.gh * m.cell * Math.min(res, 1.25));
    const a = pic(w, h); const am = pic(w, h); E.renderTerrain(m, H, B, a, 0, 0, w, h, res, am, x, y);
    const b = new Uint8ClampedArray(w * h * 4); const bm = new Uint8ClampedArray(w * h * 4); const cuts = [0, 1, 38, 39, 140, h - 3, h];
    for (let i = 1; i < cuts.length; i++) {
      const [y0, y1] = [cuts[i - 1], cuts[i]]; const p = { width: w, height: h, top: y0, data: new Uint8ClampedArray(w * (y1 - y0) * 4) }; const q = { width: w, height: h, top: y0, data: new Uint8ClampedArray(w * (y1 - y0) * 4) };
      E.renderTerrain(m, H, B, p, 0, y0, w, y1, res, q, x, y); b.set(p.data, y0 * w * 4); bm.set(q.data, y0 * w * 4);
    }
    assert.ok(same(a.data, b), name + ' ×' + res + '：地形の絵'); assert.ok(same(am.data, bm), name + ' ×' + res + '：陸の形の絵');
    assert.ok(a.data.some((v, i) => i % 4 < 3 && v !== a.data[i % 4]), name + '：色が付いている');
  }
});

/** 部品 js/<p> を、名前 → 値 の box の中で動かす（vm は、中の計算がとても遅いので使わない） */
const run = (p, box) => new Function(...Object.keys(box), fs.readFileSync(path.join(JS, p), 'utf8'))(...Object.values(box)); // eslint-disable-line no-new-func
/** 作業場（js/realwork.js）を、画面なしで動かす。知らせは、本物と同じように、写してから渡す */
function workshop(o) {
  const files = []; const out = { messages: [] };
  class Fake {
    constructor(url) {
      this.url = url; this.dead = false; Fake.all.push(this); if (o && o.refuse) throw new Error('作れません'); const me = this;
      const self = { location: { href: 'http://localhost/js/realwork.js?v=1' }, postMessage: (d, move) => { const c = structuredClone(d, { transfer: move || [] }); setImmediate(() => { if (!me.dead && me.onmessage) me.onmessage({ data: c }); }); } };
      const box = { self, window: self, globalThis: self, importScripts: (...f) => f.forEach((u) => { const p = new URL(u).pathname.replace(/^\/js\//, ''); files.push(p); run(p, box); }) };
      run('realwork.js', box); this.self = self; if (o && o.wrong) self.Tsuzuri.MapEngine.renderTerrain = () => { throw new Error('計算できません'); };
    }
    postMessage(d, move) {
      out.messages.push(d.t + (d.key ? ' ' + d.key : '') + (d.drop ? ' 捨てる' + d.drop : '')); if (o && o.break && o.break(d, out.messages)) { setImmediate(() => { if (!this.dead) this.onerror({ message: '壊れた', preventDefault() {} }); }); return; }
      const c = structuredClone(d, { transfer: move || [] }); setImmediate(() => { if (!this.dead) this.self.onmessage({ data: c }); });
    }
    terminate() { this.dead = true; }
  }
  Fake.all = []; return { Fake, files, out };
}
/** 部品 js/views/map-land.js を、作業場 W で動かす */
function land(W, cores) {
  const window = { Tsuzuri: { UI: { swURL: (u) => u }, VERSION: { id: 'x' } } };
  run('views/map-land.js', { window, globalThis: window, Worker: W, location: { protocol: 'http:', href: 'http://localhost/index.html' }, navigator: { hardwareConcurrency: cores } }); return window.Tsuzuri.MapLand;
}
/** 頼んで、終わりまで待つ */
function ask(L, m, o) {
  const g = ground(m); const res = (o && o.res) || 1; const w = Math.round(m.gw * m.cell * res); const h = Math.round(m.gh * m.cell * res); const img = new Uint8ClampedArray(w * h * 4); const mask = new Uint8ClampedArray(w * h * 4); const rows = new Array(h).fill(0);
  const r = { img, mask, rows, w, h, g, res }; r.end = new Promise((ok) => {
    r.stop = L.paint(Object.assign({ key: 'k', map: m, H: g.H, B: g.B, res, w, h, mask: true, raw: true, fields: true }, o), {
      band: (y0, y1, a, b) => { for (let y = y0; y < y1; y++) rows[y]++; img.set(a, y0 * w * 4); if (b) mask.set(b, y0 * w * 4); if (o && o.band) o.band(); }, done: (F) => { r.fields = F; ok('できた'); }, fail: (why) => ok('描けない：' + why),
    });
    if (!r.stop) ok('頼めない');
  }); return r;
}

test('作業場に手分けして頼んだ絵は、画面の側で描いた絵と、1画素も違わない。行は、抜けも重なりもない', async () => {
  const { Fake, files, out } = workshop(); const L = land(Fake, 8);
  for (const [name, m] of maps) {
    const r = ask(L, m, { key: name, res: 1.25 }); assert.strictEqual(await r.end, 'できた', name); assert.ok(r.rows.every((n) => n === 1), name + '：どの行も1回ずつ');
    const a = pic(r.w, r.h); const b = pic(r.w, r.h); E.renderTerrain(m, r.g.H, r.g.B, a, 0, 0, r.w, r.h, 1.25, b); assert.ok(same(a.data, r.img), name + '：地形の絵'); assert.ok(same(b.data, r.mask), name + '：陸の形の絵');
    // 傾きや海岸からの距離も、画面の側で計算したものと同じ
    const F = E.terrainFields(r.g.H, m.gw, m.gh, m.cell); const names = Object.keys(F).filter((k) => F[k] && F[k].buffer); assert.ok(names.length > 2); names.forEach((k) => assert.ok(same(F[k], r.fields[k]), name + '：' + k));
  }
  assert.strictEqual(Fake.all.length, 3, '作業場は3つまで'); assert.deepStrictEqual([...new Set(files)], ['mapengine.js'], '地形の絵だけなら、大きな部品やデータは読まない');
  assert.ok(Fake.all.every((w) => /js\/realwork\.js\?v=x$/.test(w.url))); assert.ok(out.messages.filter((t) => /^land /.test(t)).length <= 9); L.close();
});

test('同じ地形なら、送り直さない。覚えておくのは、作業場ごとに4つまで', async () => {
  const { Fake, out } = workshop(); const L = land(Fake, 2); const m = maps[0][1];
  for (const key of ['a', 'a', 'b', 'a', 'c', 'd', 'e', 'a', 'b']) assert.strictEqual(await ask(L, m, { key, fields: false }).end, 'できた');
  assert.strictEqual(Fake.all.length, 1, '2つしか同時に動かせない端末では、1つだけ'); assert.deepStrictEqual(out.messages.filter((t) => /^land/.test(t)), ['land a', 'land b', 'land c', 'land d', 'land e 捨てるb', 'land b 捨てるc']); L.close();
});

test('とりやめた絵は、もう届かない。新しく頼んだ絵が、先にできる', async () => {
  const { Fake } = workshop(); const L = land(Fake, 4); let n = 0; const a = ask(L, maps[0][1], { key: 'a', res: 2, band: () => { n++; } }); let done = false; a.end.then(() => { done = true; });
  const b = ask(L, maps[1][1], { key: 'b' }); assert.strictEqual(await b.end, 'できた'); assert.ok(!done, 'あとから頼んだ小さな絵が、先にできる'); a.stop(); const was = n; await new Promise((r) => setTimeout(r, 300)); assert.strictEqual(n, was); assert.ok(!done);
  const c = ask(L, maps[0][1], { key: 'a' }); assert.strictEqual(await c.end, 'できた'); L.close(); assert.ok(Fake.all.every((w) => w.dead), '閉じたら、作業場も片づける');
  const d = ask(L, maps[0][1], { key: 'a' }); assert.strictEqual(await d.end, 'できた', '閉じたあとも、また頼める'); assert.ok(d.rows.every((x) => x === 1)); L.close();
});

test('作業場を作れない・途中で壊れたときは、1度だけ「描けない」と知らせ、次からは頼まれない', async () => {
  const none = workshop({ refuse: true }); const L0 = land(none.Fake, 8); assert.strictEqual(await ask(L0, maps[0][1]).end, '頼めない'); assert.ok(!L0.usable()); assert.strictEqual(await ask(L0, maps[0][1]).end, '頼めない'); assert.strictEqual(none.Fake.all.length, 1, '何度も作ろうとしない');
  const bad = workshop({ break: (d, all) => d.t === 'base' && all.filter((t) => /^base/.test(t)).length === 4 }); const L1 = land(bad.Fake, 8); const r = ask(L1, maps[0][1], { res: 2 }); assert.match(await r.end, /描けない：壊れた/); assert.ok(bad.Fake.all.every((w) => w.dead)); assert.ok(!L1.usable()); assert.strictEqual(await ask(L1, maps[0][1]).end, '頼めない');
  // 作業場の中で計算をまちがえたとき（知らせが届く）も、同じ
  const odd = workshop({ wrong: true }); const L2 = land(odd.Fake, 8); assert.strictEqual(await ask(L2, maps[0][1]).end, '描けない：計算できません'); assert.ok(!L2.usable()); assert.ok(odd.Fake.all.every((w) => w.dead));
});

test('細かい地形（地図の一部）も、手分けして描いた絵と、画面の側で描いた絵が同じ', async () => {
  const { Fake } = workshop(); const L = land(Fake, 8); const m = maps[0][1]; const { H, B } = ground(m); const [x, y, w, h, res] = [100, 60, 700, 500, 3.5]; const out = new Uint8ClampedArray(w * h * 4);
  await new Promise((ok, ng) => L.paint({ key: 'a', map: m, H, B, res, x, y, w, h, raw: true }, { band: (y0, y1, img, mask) => { assert.ok(!mask); out.set(img, y0 * w * 4); }, done: ok, fail: ng }));
  const a = pic(w, h); E.renderTerrain(m, H, B, a, 0, 0, w, h, res, null, x, y); assert.ok(same(a.data, out)); L.close();
});
