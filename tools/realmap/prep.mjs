/*
 * 現実の地図のデータの材料を、build.mjs が読む形にする。
 *   node tools/realmap/prep.mjs lists   <材料のフォルダ>   … 集める高さのタイルの一覧（t5・t7・t9・t10・t11・t12 の .list）
 *   node tools/realmap/prep.mjs heights <材料のフォルダ>   … 集めたタイルを、1枚の高さの絵（e5.i16・e7.i16）にまとめる
 *   node tools/realmap/prep.mjs isles   <材料のフォルダ>   … 日本の小さな島の海岸線と山を、タイルから読み直す（isles.json。3分ほど）
 *   node tools/realmap/prep.mjs isles-world <材料のフォルダ> [国の記号,…] … 外国の小さな島（world-isles.txt）も、同じように読み直す（isles-world.json）。
 *       国の記号（FRO,ASM など）を書くと、その国の島だけを読み直して、差しかえる
 */
import fs from 'node:fs'; import path from 'node:path';
import * as T from './topo.mjs'; import * as I from './isles.mjs'; import * as N from './names.mjs'; import { readPng } from './png.mjs'; import { LAKES, ISLETS } from './japan.mjs'; import { curve } from './ground.mjs';

const [what, DIR] = process.argv.slice(2); if (!DIR) { console.error('lists か heights か isles と、材料のフォルダを書いてください'); process.exit(1); }
const at = (...p) => path.join(DIR, ...p);
const tileX = (lon, n) => (lon + 180) / 360 * n; const tileY = (lat, n) => { const s = Math.sin(lat * Math.PI / 180); return (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * n; };
const save = (name, set) => { fs.writeFileSync(at(name), [...set].join('\n') + '\n'); console.log(name, set.size ?? set.length, '枚'); };
/** 読み直した結果を、数で知らせる。うまくいかなかった島は、わけごとに並べる */
const report = (out, why) => { console.log('島', out.length, '点', out.reduce((s, o) => s + o.lands.reduce((t, l) => t + l.length, 0), 0), '高さの格子', out.filter((o) => o.relief).length, 'のマス', out.reduce((s, o) => s + (o.relief ? o.relief.W * o.relief.H : 0), 0)); for (const k in why) if (k !== 'よい') console.log(k, why[k].join(' ')); };
const rect = (x0, x1, y0, y1) => { const o = []; for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) o.push(x + ' ' + y); return o; };

/** 読み直す島の一覧（日本） */
function islePlan() {
  const load = (n) => JSON.parse(fs.readFileSync(at('ne', n + '.geojson'), 'utf8')).features.filter((f) => f.geometry); const rings = (f) => T.polysOf(f.geometry).map((p) => p[0]); const C = load('ne_10m_admin_0_countries_jpn');
  const jp = rings(C.find((f) => f.properties.ADM0_A3 === 'JPN')); const others = C.filter((f) => ['KOR', 'PRK', 'CHN', 'RUS', 'TWN', 'PHL'].includes(f.properties.ADM0_A3)).flatMap(rings);
  return { jp, list: I.plan(jp, others, load('ne_10m_minor_islands').flatMap(rings), ISLETS.split('|').map((t) => { const [n, la, lo] = t.split(' '); return [n, +lo, +la]; })) };
}

/** もとの線の場所がずれていて、広めに探さないと見つからない島のある国 */
const FAR = new Set('ASM ECU FRO IDN PYF SGP VGB VIR'.split(' '));
/** もとの線の広さが、ほんとうと大きくちがう島の、ほんとうの広さ（km²。ウィキペディアの、パラオの島の一覧・ペリリュー島・Salt Cay, Turks Islands・North Caicos・マレの項で確かめた。マレは、高さのデータ（2000年）より後に埋め立てた島をのぞいた、およその広さ） */
const REAL = { 'PLW:134.258,7.029': 13, 'PLW:134.157,6.91': 8.06, 'TCA:-71.206,21.326': 6.74, 'TCA:-71.947,21.894': 116.4, 'MDV:73.492,4.203': 6 };
/**
 * Natural Earth に、まるごと無いか、とても小さく入っている島：[国, 経度, 緯度, 広さ（km²）, いちばん細かい地図の1マス（km）, おおよその輪（本土のすぐそばで、切り分けがいる島だけ）]。
 * トーシンエ島・マウピティ島・マイアオ島・フリゲート島・ノース島・カオ島（トンガ）
 */
const MORE = [['DNK', 10.6, 55, 70, 0.4, [[10.51, 55.005], [10.53, 55.02], [10.565, 55.03], [10.6, 55.045], [10.63, 55.052], [10.66, 55.047], [10.7, 55.045], [10.7, 55.02], [10.66, 55.01], [10.67, 54.975], [10.645, 54.95], [10.6, 54.955], [10.57, 54.98], [10.51, 55.005]]], ['PYF', -152.26, -16.445, 11, 0.4], ['PYF', -150.63, -17.655, 8.8, 0.4], ['SYC', 55.94, -4.585, 2, 0.4], ['SYC', 55.247, -4.395, 2, 0.4], ['TON', -175.03, -19.667, 11.6, 0.4]];
/** 読み直す島の一覧（外国）：pick-isles.mjs が選んだ島（world-isles.txt）を、Natural Earth の輪と結びつける */
function worldPlan() {
  const load = (n) => JSON.parse(fs.readFileSync(at('ne', n + '.geojson'), 'utf8')).features.filter((f) => f.geometry).flatMap((f) => T.polysOf(f.geometry).map((p) => ({ r: p[0], c: N.MERGE[f.properties.ADM0_A3] || f.properties.ADM0_A3 }))); const own = load('ne_10m_admin_0_countries_jpn'); const minor = load('ne_10m_minor_islands');
  const box = (r) => r.reduce((b, [x, y]) => [Math.min(b[0], x), Math.min(b[1], y), Math.max(b[2], x), Math.max(b[3], y)], [999, 999, -999, -999]); const all = [...own.map((q) => ({ ...q, b: box(q.r) })), ...minor.map((q) => ({ r: q.r, b: box(q.r), minor: true }))]; const idx = new Map(all.map((q) => [[((q.b[0] + q.b[2]) / 2).toFixed(3), ((q.b[1] + q.b[3]) / 2).toFixed(3), T.ringArea(q.r).toFixed(1)].join(' '), q]));
  const list = fs.readFileSync(path.join(import.meta.dirname, 'world-isles.txt'), 'utf8').trim().split('\n').map((l) => { const [c, lon, lat, a, km] = l.split(' '); const q = idx.get([lon, lat, a].join(' ')); if (!q) throw new Error('Natural Earth に無い島: ' + l); return { c, at: [+lon, +lat], near: q.r, minor: !!q.minor, area: +a, real: REAL[c + ':' + +lon + ',' + +lat], km: +km, win: I.windowOf(q.r, +a, I.zoomFor(c, +a)), wide: +a < 60 || FAR.has(c), rest: true }; });
  for (const [c, lon, lat, a, km, ring] of MORE) { const r = (Math.sqrt(a / Math.PI) * 2 + 2) / 111.2; const rx = r / Math.cos(lat * Math.PI / 180); list.push({ c, at: [lon, lat], near: ring || null, minor: !!ring, area: a, real: a, km, win: { z: 12, box: [lon - rx, lat - r, lon + rx, lat + r] }, wide: true, rest: true }); }
  return { all, list };
}

if (what === 'lists') {
  save('t5.list', rect(0, 31, 0, 31)); // 世界（およそ5km）
  save('t7.list', rect(105, 119, 43, 57)); // 日本のまわり（およそ1km）
  // 日本の陸（およそ300m。川すじと、山の高さの確かめに）
  const n = 512; const J = JSON.parse(fs.readFileSync(at('ne', 'ne_10m_admin_0_countries_jpn.geojson'), 'utf8')).features.find((f) => f.properties.ADM0_A3 === 'JPN'); const S = new Set();
  for (const p of T.polysOf(J.geometry)) {
    const r = p[0]; if (T.ringArea(r) < 60) continue; const P = r.map(([x, y]) => [tileX(x, n), tileY(y, n)]); let b = [1e9, 1e9, -1e9, -1e9]; P.forEach(([x, y]) => { S.add(Math.floor(x) + ' ' + Math.floor(y)); b = [Math.min(b[0], x), Math.min(b[1], y), Math.max(b[2], x), Math.max(b[3], y)]; });
    const inside = (x, y) => { let c = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) if ((P[i][1] > y) !== (P[j][1] > y) && x < (P[j][0] - P[i][0]) * (y - P[i][1]) / (P[j][1] - P[i][1]) + P[i][0]) c = !c; return c; };
    for (let x = Math.floor(b[0]); x <= b[2]; x++) for (let y = Math.floor(b[1]); y <= b[3]; y++) if (inside(x + 0.5, y + 0.5) || inside(x + 0.02, y + 0.02) || inside(x + 0.98, y + 0.98)) S.add(x + ' ' + y);
  }
  save('t9.list', S);
  // 日本の湖（およそ150m。水面は平らなので、そこから湖の形を読む）
  const m = 1024; const L = new Set(); for (const [, lon, lat, km2] of LAKES) { const r = Math.sqrt(km2) * 1.3 / 111; const rx = r / Math.cos(lat * Math.PI / 180); rect(Math.floor(tileX(lon - rx, m)), Math.floor(tileX(lon + rx, m)), Math.floor(tileY(lat + r, m)), Math.floor(tileY(lat - r, m))).forEach((k) => L.add(k)); }
  const more = { 10: L, 11: new Set(), 12: new Set() }; for (const q of islePlan().list) for (const t of I.tilesOf(I.wider(q.win))) more[q.win.z].add(t); // 日本の小さな島（およそ30〜100m）
  for (const q of worldPlan().list) for (const t of I.tilesOf(q.wide ? I.wider(q.win) : q.win)) more[q.win.z].add(t); // 外国の小さな島
  save('t10.list', L); save('t11.list', more[11]); save('t12.list', more[12]);
} else if (what === 'isles') {
  const { jp, list } = islePlan(); const inn = (b, p) => p[0] > b[0] && p[0] < b[2] && p[1] > b[1] && p[1] < b[3]; const out = []; const why = {};
  for (const q of list) {
    const r = I.trace(DIR, q, jp.filter((v) => v !== q.near)); (why[r.why || 'よい'] ||= []).push((q.name || '') + q.at.map((v) => v.toFixed(2)).join(',')); if (!r.lands.length) continue;
    if (!jp.includes(q.near) && out.some((o) => o.lands.some((l) => r.lands.some((m) => I.share(m.ring, l, 14) > 0.2)))) continue; // もう取り出した島
    const all = r.lands.flatMap((l) => l.ring); const box = all.reduce((b, [x, y]) => [Math.min(b[0], x), Math.min(b[1], y), Math.max(b[2], x), Math.max(b[3], y)], [999, 999, -999, -999]); const a = r.lands.reduce((s, l) => s + l.area, 0);
    const own = N.JP_ISLANDS.some((v) => v[2].some((p) => r.lands.some((l) => I.inside(l.ring, ...p)))) || N.JP_GROUPS.some((v) => v[0] !== '南西諸島' && inn(v[2], q.at)); // 島だけの地図にできる島は、こまかく
    const rel = a > 5 ? I.isleRelief(r.S, box, own ? 40 : 20, curve, r.how) : null;
    out.push({ at: q.at.map((v) => +v.toFixed(4)), near: jp.includes(q.near) ? q.near[0] : null, name: q.name, area: +a.toFixed(2), lands: r.lands.map((l) => I.thin(l.ring, own ? Math.max(0.03, Math.min(0.12, 0.0045 * Math.sqrt(l.area))) : Math.max(0.05, Math.min(0.15, 0.008 * Math.sqrt(l.area))))), relief: rel && rel.hi > 60 ? { box: rel.box, step: rel.step, W: rel.W, H: rel.H, hi: Math.round(rel.hi), data: Buffer.from(rel.data).toString('base64') } : null });
  }
  report(out, why); fs.writeFileSync(at('isles.json'), JSON.stringify(out));
} else if (what === 'isles-world') {
  // 外国の小さな島：線のこまかさと高さの格子は、いちばん細かい地図の1マスに合わせる
  const only = process.argv[4] ? process.argv[4].split(',') : null; const { all, list } = worldPlan(); const out = []; const why = {}; const rest = []; const done = new Set(); const sum = (l) => l.reduce((s, v) => s + v.area, 0);
  const boxOf = (r) => r.reduce((b, [x, y]) => [Math.min(b[0], x), Math.min(b[1], y), Math.max(b[2], x), Math.max(b[3], y)], [999, 999, -999, -999]); const cells = (b, km) => Math.max(14, Math.min(44, Math.max((b[2] - b[0]) * Math.cos(b[1] * Math.PI / 180), b[3] - b[1]) * 111.2 / km / 5));
  const pack = (rel) => (rel && rel.hi > 60 ? { box: rel.box, step: rel.step, W: rel.W, H: rel.H, hi: Math.round(rel.hi), data: Buffer.from(rel.data).toString('base64') } : null);
  for (const q of list) {
    if (only && !only.includes(q.c)) continue;
    const W = I.wider(I.wider(q.win)).box; const by = all.filter((v) => v.r !== q.near && v.b[0] < W[2] && v.b[2] > W[0] && v.b[1] < W[3] && v.b[3] > W[1]); const r = I.trace(DIR, q, by.map((v) => v.r)); const say = (k, more) => (why[k] ||= []).push(q.c + ':' + q.at.join(',') + '(' + q.area + (more || '') + ')'); if (!r.lands.length) { say(r.why); continue; }
    // 低い島は、岸の見分けがむずかしい（干潟や、木のしげる浅瀬）。もとの線と広さが大きくちがうときは、もとの線のままにする
    const goal = q.real || q.area; const low = Math.max(...r.lands.map((l) => l.hi)) < 30; const k = low && !q.real ? r.lands[0].area / goal : sum(r.lands) / goal; if (low ? k < 0.7 || k > 1.5 : k < 0.3 || k > 3.2) { say(low ? '低い島で、広さが合わない' : '広さが合わない', '→' + sum(r.lands).toFixed(1)); continue; } say(r.why || 'よい');
    // もとの線に無い、まわりの小さな島（もとの線のまま残す島と重なるものは、あとではずす）
    done.add(q.near); for (const l of r.rest || []) if (l.area >= Math.max(0.3, (q.km * 2.5) ** 2) && l.hi >= 12) rest.push({ l, km: q.km, by: [...by, { r: q.near || r.lands[0].ring, c: q.c }], W, relief: l.area > 1.5 && l.hi > 60 ? pack(I.isleRelief(r.restS || r.S, boxOf(l.ring), cells(boxOf(l.ring), q.km), curve, r.how)) : null });
    if (q.minor && out.some((o) => o.lands.some((l) => r.lands.some((m) => I.share(m.ring, l, 14) > 0.2)))) continue; // もう取り出した島
    const box = boxOf(r.lands.flatMap((l) => l.ring)); const a = sum(r.lands); const rel = a > 1.5 ? I.isleRelief(r.S, box, cells(box, q.km), curve, r.how) : null; const top = Math.round(Math.max(...r.lands.map((l) => l.top)));
    out.push({ c: q.c, at: q.at, near: q.near && !q.minor ? q.near[0] : null, ne: q.near ? q.area : 0, area: +a.toFixed(2), top, hi: Math.round(Math.max(...r.lands.map((l) => l.hi))), how: r.how, lands: r.lands.map((l) => I.thin(l.ring, Math.max(0.025, Math.min(0.2, q.km * 0.3)))), relief: pack(rel) });
  }
  const mid = (r) => [r.reduce((s, v) => s + v[0], 0) / r.length, r.reduce((s, v) => s + v[1], 0) / r.length]; const n0 = out.length; for (const { l, km, by, W, relief } of rest) {
    // もとの線があっても、ごく小さいもの（build.mjs が落とす 6km² より小さいもの）なら、読み直した形に差しかえる
    const cross = all.filter((v) => v.c && !done.has(v.r) && v.b[0] < W[2] && v.b[2] > W[0] && v.b[1] < W[3] && v.b[3] > W[1] && (I.share(l.ring, v.r, 14) > 0.04 || I.share(v.r, l.ring, 14) > 0.04)); if (cross.some((v) => T.ringArea(v.r) >= 6)) continue;
    const m = mid(l.ring); if (out.some((o) => o.lands.some((v) => Math.hypot(v[0][0] - m[0], v[0][1] - m[1]) < 1 && (I.share(l.ring, v, 14) > 0.04 || I.share(v, l.ring, 14) > 0.04)))) continue;
    let c = null; let bd = 1e9; for (const v of by) if (v.c) for (const p of v.r) { const d = Math.hypot((p[0] - m[0]) * Math.cos(m[1] * Math.PI / 180), p[1] - m[1]); if (d < bd) { bd = d; c = v.c; } } if (m[0] > 103.6 && m[0] < 104.1 && m[1] < 1.43 && m[1] > (m[0] < 103.86 ? 1.155 : 1.2)) c = 'SGP'; if (!c || N.SKIP.includes(c)) continue; // シンガポール海峡の島は、いちばん近い岸では決められない
    cross.forEach((v) => done.add(v.r)); out.push({ c, at: m.map((v) => +v.toFixed(3)), near: cross.length ? cross[0].r[0] : null, also: cross.length > 1 ? cross.slice(1).map((v) => v.r[0]) : undefined, ne: 0, area: +l.area.toFixed(2), top: Math.round(l.top), hi: Math.round(l.hi), how: 'rest', lands: [I.thin(l.ring, Math.max(0.025, Math.min(0.2, km * 0.3)))], relief });
  }
  report(out, why); console.log('もとの線に無かった小さな島', out.length - n0, out.slice(n0).map((o) => o.c + ':' + o.at.join(',') + '(' + o.area + ')').join(' ')); const file = at('isles-world.json'); fs.writeFileSync(file, JSON.stringify(only ? JSON.parse(fs.readFileSync(file, 'utf8')).filter((o) => !only.includes(o.c)).concat(out.filter((o) => only.includes(o.c))) : out));
} else if (what === 'heights') {
  for (const [z, x0, x1, y0, y1] of [[5, 0, 31, 0, 31], [7, 105, 119, 43, 57]]) {
    const W = (x1 - x0 + 1) * 256, H = (y1 - y0 + 1) * 256; const E = new Int16Array(W * H); let miss = 0;
    for (let tx = x0; tx <= x1; tx++) for (let ty = y0; ty <= y1; ty++) {
      const f = at('t' + z, tx + '_' + ty + '.png'); if (!fs.existsSync(f)) { miss++; continue; } const p = readPng(fs.readFileSync(f));
      for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) { const i = (y * 256 + x) * p.n; E[((ty - y0) * 256 + y) * W + (tx - x0) * 256 + x] = Math.round(p.data[i] * 256 + p.data[i + 1] + p.data[i + 2] / 256 - 32768); }
    }
    fs.writeFileSync(at('e' + z + '.i16'), Buffer.from(E.buffer)); console.log('e' + z + '.i16', W + '×' + H, miss ? '足りないタイル ' + miss : '');
  }
} else { console.error('lists か heights か isles か isles-world を書いてください'); process.exit(1); }
