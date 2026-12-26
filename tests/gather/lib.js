'use strict';
// 創作ノート（本文の読み取り）の部品を、Node で動かすための準備と、答えつきの短い小説の読み方
const fs = require('node:fs'); const path = require('node:path');
globalThis.window = globalThis; globalThis.Tsuzuri = globalThis.Tsuzuri || {};
const js = path.join(__dirname, '../../js');
['textstats', 'vendor/ja-names', 'vendor/ja-words', 'jaread', 'consistency', 'gather-words', 'gather', 'gather-speak', 'gather-facts'].forEach((f) => require(path.join(js, `${f}.js`)));
const NS = globalThis.Tsuzuri;

/** 「◆題」で話に分け、「＝＝答え＝＝」から下を答えとして読む */
function load(file) {
  const src = fs.readFileSync(file, 'utf8').replace(/\r/g, ''); const [body, ans = ''] = src.split(/^＝＝答え＝＝$/m);
  const chapters = []; body.split('\n').forEach((l) => { if (/^◆/.test(l)) chapters.push({ id: `c${chapters.length + 1}`, title: l.slice(1), body: '' }); else if (chapters.length) chapters[chapters.length - 1].body += `${l}\n`; });
  if (!chapters.length) chapters.push({ id: 'c1', title: '', body });
  const A = { people: [], places: [], orgs: [], things: [], creatures: [], world: [], not: [] };
  ans.split('\n').forEach((l) => {
    const m = /^(人物|場所|組織|もの|生き物|世界|ではない)：(.*)$/.exec(l.trim()); if (!m) return;
    if (m[1] === '人物') {
      const [names, facts = ''] = m[2].split(/：/); const f = {};
      facts.split(/；/).filter(Boolean).forEach((p) => { const k = p.slice(0, p.indexOf('=')); const v = p.slice(p.indexOf('=') + 1); f[k] = (f[k] ? f[k] + '／' : '') + v; });
      A.people.push({ names: names.split('｜'), facts: f });
    } else { const k = { 場所: 'places', 組織: 'orgs', もの: 'things', 生き物: 'creatures', 世界: 'world', ではない: 'not' }[m[1]]; m[2].split('／').filter(Boolean).forEach((w) => A[k].push(k === 'world' || k === 'not' ? w : w.split('｜'))); }
  });
  return { name: path.basename(file, '.txt'), chapters, answer: A };
}
/** 本文を読み取って、まとめを返す */
function read(S, opt) {
  const G = NS.Gather; const F = NS.GatherFacts; const bag = new Map(); const extra = { people: new Map(), titles: S.chapters.map((c) => c.title).join('\n') };
  const docs = S.chapters.map((c, i) => G.prepare(c, i)); docs.forEach((d) => G.scan(d, bag, extra)); const R = G.settle(bag, docs, opt || {}); const st = F.start(docs, R); docs.forEach((d, i) => F.chapter(st, i));
  return Object.assign(F.finish(st), { docs, bag, st });
}
const files = (dir) => fs.readdirSync(path.join(__dirname, dir)).filter((f) => /\.txt$/.test(f)).sort().map((f) => path.join(__dirname, dir, f));
module.exports = { NS, load, read, files };
