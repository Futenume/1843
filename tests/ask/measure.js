/*
 * 「質問する」が、質問に合う答えを出せるかを測る。
 *   node tests/ask/measure.js [組 …] [--list]      … ふつうに測る
 *   node tests/ask/measure.js [組 …] --fold        … 聞き方の見本に入っている質問を、見本から抜いて測る（見たことのない質問として測る）
 * 試験問題は tests/ask/<組>.txt（1行に「合っている答え｜質問」。合う答えがいくつかあるときは / で区切る。「-」は、夢筆と関係のない質問）
 */
const fs = require('fs');
const path = require('path');

globalThis.window = globalThis.window || globalThis;
globalThis.Tsuzuri = globalThis.Tsuzuri || {};
if (!Tsuzuri.Timeline) Tsuzuri.Timeline = { calOf() {} };
require('../../js/askdata.js');
require('../../js/askwords.js');
require('../../js/ask.js');

function read(name) {
  return fs.readFileSync(path.join(__dirname, name + '.txt'), 'utf8').split('\n').map((x) => x.trim())
    .filter((x) => x && !x.startsWith('#')).map((x) => { const i = x.indexOf('｜'); return { want: x.slice(0, i).split('/'), q: x.slice(i + 1) }; });
}

/** 1つの質問の結果をまとめに足す */
function count(r, { want, q }) {
  const { level, list } = Tsuzuri.Ask.search(q);
  const got = list.map((x) => x.entry.id);
  if (want[0] === '-') {
    r.off++;
    if (got.length) { r.offAt[level]++; r.miss.push([level ? '×答えてはいけない' : '・近いものを出した', q, '-', got]); }
    return;
  }
  r.total++;
  const ok = want.includes(got[0]);
  if (ok) r.first++;
  if (got.slice(0, 3).some((id) => want.includes(id))) r.three++;
  if (got.some((id) => want.includes(id))) r.top++;
  if (!got.length) r.none++; else (ok ? r.right : r.wrong)[level]++;
  if (!ok || !level) r.miss.push([!got.length ? '×何も出ない' : !got.some((id) => want.includes(id)) ? '×入っていない' : !ok ? '△上ではない' : '○弱い', q, want.join('/'), got]);
}

/**
 * 返り … total, first（いちばん上に出た）, three（3つまでに出た）, top（5つまでに出た）, right[段]（その強さで答えて合っていた）, wrong[段]（違っていた）, none（何も出なかった）
 *   段は 2＝はっきり答えた・1＝「たぶん」と答えた・0＝近いものだけを出した。off／offAt[段] は、関係のない質問
 */
function measure(name, fold) {
  const r = { name, total: 0, first: 0, three: 0, top: 0, right: [0, 0, 0], wrong: [0, 0, 0], none: 0, off: 0, offAt: [0, 0, 0], miss: [] };
  const all = read(name); const D = Tsuzuri.AskData; const say = D.SAY; const N = 8;
  if (!fold) { all.forEach((x) => count(r, x)); return r; }
  for (let f = 0; f < N; f++) {
    const part = all.filter((_, i) => i % N === f); const out = new Set(part.map((x) => x.q));
    D.SAY = Object.fromEntries(Object.entries(say).map(([id, list]) => [id, list.filter((q) => !out.has(q))]));
    Tsuzuri.Ask.reset();
    part.forEach((x) => count(r, x));
  }
  D.SAY = say; Tsuzuri.Ask.reset();
  return r;
}

if (require.main === module) {
  const names = process.argv.slice(2).filter((x) => !x.startsWith('--'));
  const p = (a, b) => (b ? (a / b * 100).toFixed(1) + '%' : '-');
  for (const n of names.length ? names : ['dev']) {
    const r = measure(n, process.argv.includes('--fold'));
    if (process.argv.includes('--list')) r.miss.forEach((m) => console.log(`${m[0]}　「${m[1]}」 ほしい=${m[2]} 出た=${m[3].join(',')}`));
    console.log(`${n}：${r.total}問　いちばん上 ${p(r.first, r.total)}　3つの中 ${p(r.three, r.total)}　5つの中 ${p(r.top, r.total)}　何も出ない ${r.none}`);
    console.log(`　はっきり答えた：正しい ${r.right[2]}・違う ${r.wrong[2]}　「たぶん」：正しい ${r.right[1]}・違う ${r.wrong[1]}　近いものだけ：上が正しい ${r.right[0]}・違う ${r.wrong[0]}　｜ 関係ない質問 ${r.off}問：はっきり ${r.offAt[2]}・たぶん ${r.offAt[1]}・近いもの ${r.offAt[0]}`);
  }
}
module.exports = { measure, read };
