/*
 * 夢筆 — 添削「句点の付け忘れ」の確かめ
 *   node tests/period/measure.js [dev|held] [--list]        … 書いておいた文（dev.txt・held.txt）で、見つけた数と、まちがって印を付けた数
 *   node tests/period/measure.js --real <小説のフォルダ…> [--list]  … ほんものの小説で：そのままの本文に付く印（まちがい）と、行の終わりの「。」を消した所を見つける割合
 */
'use strict';
const fs = require('fs');
const path = require('path');
const dir = path.join(__dirname, '..', '..');
globalThis.window = globalThis;
for (const f of ['textstats', 'readings', 'worldrules', 'proofread']) if (!(globalThis.Tsuzuri && globalThis.Tsuzuri['_' + f])) require(path.join(dir, 'js', f + '.js'));
const NS = globalThis.Tsuzuri;
const ONLY = {}; NS.Proofread.RULES.forEach((r) => { ONLY[r.id] = r.id === 'period'; });
/** 本文 text で「句点の付け忘れ」の印が付いた行（0から） */
function lines(text, opts) {
  const out = []; let at = 0; let row = 0;
  for (const x of NS.Proofread.proofread(text, Object.assign({ rules: ONLY }, opts))) { for (; at < x.start; at++) if (text[at] === '\n') row++; out.push(row); }
  return out;
}
/** 書いておいた文で確かめる */
function written(name) {
  const res = { ng: 0, found: 0, ok: 0, wrong: 0, miss: [], extra: [] };
  for (const raw of fs.readFileSync(path.join(__dirname, name + '.txt'), 'utf8').split('\n')) {
    const m = /^(NG|OK)｜(.+)$/.exec(raw); if (!m) continue;
    // 1行の中に ◎ が2つあるときも、印は行の終わりに1つだけ
    const rows = m[2].split('／'); const want = new Set(rows.map((r, i) => (r.includes('◎') ? i : -1)).filter((i) => i >= 0));
    const text = rows.map((r) => r.replace(/◎/g, '')).join('\n'); const got = new Set(lines(text));
    if (m[1] === 'NG') { res.ng++; if ([...want].every((i) => got.has(i))) res.found++; else res.miss.push(m[2]); } else res.ok++;
    if ([...got].some((i) => !want.has(i))) { res.wrong++; res.extra.push(m[2]); }
  }
  return res;
}
/** ほんものの小説：そのままの本文に付く印と、行の終わりの「。」を STEP 行に1つずつ消して、見つかる割合 */
function real(files, STEP = 5) {
  const res = { lines: 0, marks: [], cut: 0, found: 0, miss: [], extra: 0 };
  for (const f of files) {
    const text = fs.readFileSync(f, 'utf8').replace(/\r/g, ''); const rows = text.split('\n'); res.lines += rows.filter((r) => r.trim()).length;
    for (const i of lines(text)) res.marks.push([path.basename(f), i, rows[i]]);
    const a = NS.Text.analyze(text); const cuts = [];
    a.paragraphs.forEach((p, i) => { const t = p.text.replace(/[\s　]+$/, ''); if (/。$/.test(t) && !a.inDialogue[p.start + t.length - 1]) cuts.push(i); });
    for (let k = 0; k < STEP; k++) {
      const cut = new Set(cuts.filter((_, i) => i % STEP === k)); const next = rows.map((r, i) => (cut.has(i) ? r.replace(/。[\s　]*$/, '') : r));
      const got = new Set(lines(next.join('\n')));
      for (const i of cut) { res.cut++; if (got.has(i)) res.found++; else res.miss.push([path.basename(f), i, next[i]]); }
    }
  }
  return res;
}
module.exports = { lines, written, real };
if (require.main === module) {
  const args = process.argv.slice(2); const list = args.includes('--list'); const pc = (a, b) => (b ? (a / b * 100).toFixed(1) + '%' : '-');
  if (args[0] === '--real') {
    const files = [].concat(...args.slice(1).filter((x) => x !== '--list').map((d) => (fs.statSync(d).isDirectory() ? fs.readdirSync(d).filter((x) => /\.txt$/.test(x)).map((x) => path.join(d, x)) : [d])));
    const r = real(files);
    console.log(`小説 ${files.length}（${r.lines} 行）　そのままの本文に付いた印 ${r.marks.length}（1000行に ${(r.marks.length / r.lines * 1000).toFixed(2)}）　「。」を消した行 ${r.cut} のうち見つけた ${r.found}（${pc(r.found, r.cut)}）`);
    if (list) { r.marks.forEach((m) => console.log('  まちがい', m[0], m[1] + 1, String(m[2]).slice(-46))); const s = Math.max(1, Math.floor(r.miss.length / 70)); r.miss.filter((_, i) => i % s === 0).forEach((m) => console.log('  見落とし', m[0], m[1] + 1, String(m[2]).slice(-46))); }
  } else for (const name of args.filter((x) => x !== '--list')) {
    const r = written(name); console.log(`${name}：付け忘れ ${r.ng} のうち見つけた ${r.found}（${pc(r.found, r.ng)}）　付けてはいけない ${r.ok} のうち、まちがえた ${r.extra.length}`);
    if (list) { r.miss.forEach((x) => console.log('  見落とし', x)); r.extra.forEach((x) => console.log('  まちがい', x)); }
  }
}
