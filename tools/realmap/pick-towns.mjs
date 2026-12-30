/*
 * 日本の市区町村の一覧（位置つき）から、拡大したときに出す町の表（japan-towns.txt）を作る。
 *   node tools/realmap/pick-towns.mjs <localgovjp-utf8.csv> > tools/realmap/japan-towns.txt
 * 一覧：https://github.com/code4fukui/localgovjp （CC0。市役所・町村役場・区役所の位置）
 * 表の1行：都道府県：名前 緯度 経度 種類|…　種類は 0 もとの表（japan.mjs の TOWNS）にある町の、くわしい位置・1 市・2 特別区・3 町・4 村・5 政令指定都市の区
 */
import fs from 'node:fs'; import * as J from './japan.mjs'; import { PREFS } from './names.mjs';

const SRC = process.argv[2]; if (!SRC) { console.error('市区町村の一覧（localgovjp-utf8.csv）を書いてください'); process.exit(1); }
const cells = (l) => (l.match(/("([^"]|"")*"|[^,]*)(,|$)/g) || []).map((s) => s.replace(/,$/, '').replace(/^"|"$/g, '').replace(/""/g, '"'));
const rows = fs.readFileSync(SRC, 'utf8').replace(/^\uFEFF/, '').split(/\r?\n/).filter(Boolean); const head = cells(rows.shift()); const at = (n) => head.indexOf(n);
const list = rows.map(cells).map((c) => ({ pref: c[at('pref')], city: c[at('city')].trim(), lat: +c[at('lat')], lon: +c[at('lng')] }));
const say = (...a) => console.error(...a); const km = (a, b) => Math.hypot((a.lon - b.lon) * Math.cos(a.lat * Math.PI / 180), a.lat - b.lat) * 111.2;

/**
 * 位置の直し：[都道府県＋名前] → [緯度, 経度]。住所の一覧とくらべて（check-japan.mjs の more）、その町の中に無かったもの
 * 竹富町・三島村・十島村は、役場が、よその市にある（それぞれ、竹富島・硫黄島・中之島に置く）。双葉町は、一覧が避難していたころの役場のまま（今は双葉駅の前）
 */
const FIX = {
  '沖縄県竹富町': [24.330, 124.087], '鹿児島県三島村': [30.792, 130.279], '鹿児島県十島村': [29.843, 129.863], '福島県双葉町': [37.449, 141.012],
};
/** 市町村の字を残す名前（ほかの言葉や、広い土地の名前とまぎらわしい） */
const KEEP = new Set('中央市 みどり市 さくら市 南国市 瀬戸内市 瀬戸内町 日の出町 昭和町 昭和村 東洋町 共和町 新温泉町 南部町 平和町 栄町 緑町 大島町 国際町'.split(' '));
/** 2024年に、浜松市の7つの区は3つになった（中央区・浜名区・天竜区） */
const gone = (r) => /^浜松市 /.test(r.city) && !/(浜北区|天竜区|中央区|浜名区)$/.test(r.city);

const known = []; // もとの表の町
for (const pref in J.TOWNS) for (const t of J.TOWNS[pref].split('|')) { const [n, la, lo] = t.replace('*', '').split(' '); known.push({ pref, name: n, lat: +la, lon: +lo }); }
for (const t of J.ISLE_TOWNS.split('|')) { const [n, la, lo] = t.split(' '); known.push({ pref: '', name: n, lat: +la, lon: +lo }); }
const bare = (c) => c.replace(/^.* /, '').replace(/[市町村]$/, ''); const cities = new Set([...list.filter((r) => /市$/.test(r.city)).map((r) => bare(r.city)), ...known.map((q) => q.name), ...PREFS.map((p) => p[0].replace(/[都府県]$/, ''))]);
const nameOf = (r) => {
  const c = r.city.replace(/^.* /, '').replace('浜北区', '浜名区'); const b = bare(c);
  if (/区$/.test(c)) return c;
  if (KEEP.has(c) || Array.from(b).length < 2) return c;
  if (/[町村]$/.test(c) && (cities.has(b) || /[島県国]$/.test(b))) return c;
  return b;
};
const kindOf = (r) => (/ .*区$/.test(r.city) ? 5 : /区$/.test(r.city) ? 2 : /市$/.test(r.city) ? 1 : /町$/.test(r.city) ? 3 : 4);

const out = {}; const keys = new Map(known.map((q) => [Math.round(q.lon * 100) + ',' + Math.round(q.lat * 100), q.name])); const used = new Set(); const add = (pref, name, r, k) => (out[pref] ||= []).push([name, r.lat.toFixed(3), r.lon.toFixed(3), k].join(' ')); let n = 0;
for (const r of list) {
  if (gone(r)) continue; const f = FIX[r.pref + r.city.replace(/^.* /, '')]; if (f) [r.lat, r.lon] = f;
  if (!(r.lat > 20 && r.lat < 46 && r.lon > 122 && r.lon < 154)) { say('▲ 位置がおかしい', r.pref, r.city, r.lat, r.lon); continue; }
  const kind = kindOf(r); const b = bare(r.city); const same = kind < 5 && kind !== 2 && known.find((q) => q.name === b && (q.pref ? q.pref === r.pref : km(q, r) < 14) && !used.has(q));
  // もとの表にある町：役所の位置のほうが、くわしい。遠いもの（合併で、役所が別の所にある）は、もとの表のまま
  if (same) { used.add(same); if (km(same, r) > 3) say('　もとの表との差', r.pref, r.city, km(same, r).toFixed(1) + 'km'); else add(r.pref, same.name, r, 0); continue; }
  const near = known.filter((q) => km(q, r) < (kind === 5 ? 0.4 : 0.9)); if (near.length) { say('　はずす（すぐ近くに ' + near[0].name + '）', r.pref, r.city); continue; }
  const key = Math.round(+r.lon.toFixed(3) * 100) + ',' + Math.round(+r.lat.toFixed(3) * 100); if (keys.has(key)) { say('▲ 同じ場所', r.pref, r.city, keys.get(key)); continue; } keys.set(key, r.city);
  add(r.pref, nameOf(r), r, kind); n++;
}
for (const q of known) if (q.pref && !used.has(q)) say('　一覧に見つからない、もとの表の町', q.pref, q.name);
console.log('# 日本の市区町村の位置。もと：code4fukui/localgovjp（CC0）。tools/realmap/pick-towns.mjs で作った（手で直さない）');
for (const p in out) console.log(p + '：' + out[p].join('|'));
say('新しい町', n, '／ 位置だけ', used.size);
