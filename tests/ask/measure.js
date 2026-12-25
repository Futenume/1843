/*
 * 「質問する」が、質問に合う答えを出せるかを測る。
 *   node tests/ask/measure.js [dev|held …] [--list]
 * 試験問題は tests/ask/<名前>.txt（1行に「合っている答え｜質問」。「-」は、答えを用意していない質問）
 */
const fs = require('fs');
const path = require('path');

globalThis.window = globalThis.window || globalThis;
globalThis.Tsuzuri = globalThis.Tsuzuri || {};
if (!Tsuzuri.Timeline) Tsuzuri.Timeline = { calOf() {} };
require('../../js/askdata.js');
require('../../js/ask.js');

function read(name) {
  return fs.readFileSync(path.join(__dirname, name + '.txt'), 'utf8').split('\n').map((x) => x.trim())
    .filter((x) => x && !x.startsWith('#')).map((x) => { const i = x.indexOf('｜'); return { want: x.slice(0, i).split('/'), q: x.slice(i + 1) }; });
}

/**
 * 返り … total, first（いちばん上に出た）, top（5つまでに出た）, right[段]（その強さで答えて合っていた）, wrong[段]（違っていた）, none（何も出なかった）
 *   段は 2＝はっきり答えた・1＝「たぶん」と答えた・0＝近いものだけを出した。off／offAt[段] は、関係のない質問
 */
function measure(name) {
  const r = { name, total: 0, first: 0, top: 0, right: [0, 0, 0], wrong: [0, 0, 0], none: 0, off: 0, offAt: [0, 0, 0], miss: [] };
  const ids = new Set(Tsuzuri.AskData.LIST.map((e) => e.id));
  for (const { want, q } of read(name)) {
    const { level, list } = Tsuzuri.Ask.search(q);
    const got = list.map((x) => x.entry.id);
    if (want[0] === '-') {
      r.off++;
      if (got.length) { r.offAt[level]++; r.miss.push([level ? '×答えてはいけない' : '・近いものを出した', q, '-', got]); }
      continue;
    }
    want.forEach((id) => { if (!ids.has(id)) throw new Error('答えがありません：' + id); });
    r.total++;
    const ok = want.includes(got[0]); const near = got.some((id) => want.includes(id));
    if (ok) r.first++;
    if (near) r.top++;
    if (!got.length) r.none++; else (ok ? r.right : r.wrong)[level]++;
    if (!ok || !level) r.miss.push([!got.length ? '×何も出ない' : !near ? '×入っていない' : !ok ? '△上ではない' : '○弱い', q, want.join('/'), got, list.map((x) => x.score.toFixed(1) + '|' + x.share.toFixed(2))]);
  }
  return r;
}

if (require.main === module) {
  const names = process.argv.slice(2).filter((x) => !x.startsWith('--'));
  const p = (a, b) => (b ? (a / b * 100).toFixed(1) + '%' : '-');
  for (const n of names.length ? names : ['dev']) {
    const r = measure(n);
    if (process.argv.includes('--list')) r.miss.forEach((m) => console.log(`${m[0]}　「${m[1]}」 ほしい=${m[2]} 出た=${m[3].join(',')}${m[4] ? ' [' + m[4].join(' ') + ']' : ''}`));
    console.log(`${n}：${r.total}問　いちばん上 ${r.first}（${p(r.first, r.total)}）　5つの中 ${r.top}（${p(r.top, r.total)}）　何も出ない ${r.none}`);
    console.log(`　はっきり答えた：正しい ${r.right[2]}・違う ${r.wrong[2]}　「たぶん」：正しい ${r.right[1]}・違う ${r.wrong[1]}　近いものだけ：上が正しい ${r.right[0]}・違う ${r.wrong[0]}　｜ 関係ない質問 ${r.off}問：はっきり ${r.offAt[2]}・たぶん ${r.offAt[1]}・近いもの ${r.offAt[0]}`);
  }
}
module.exports = { measure, read };
