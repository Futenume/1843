#!/usr/bin/env node
'use strict';
/* 創作ノート（本文の読み取り）の、だれの台詞かの見分けを、はかる
 *   node tests/gather/speakers.js [番号 …] [--list]      答えは tests/gather/speakers.txt（練習用の物語だけ） */
const fs = require('node:fs'); const path = require('node:path'); const { load, read, files } = require('./lib.js');
function answers() { const o = {}; fs.readFileSync(path.join(__dirname, 'speakers.txt'), 'utf8').split('\n').forEach((l) => { const m = /^([^#：]+)：(.+)$/.exec(l); if (m) o[m[1]] = m[2].trim().split(/\s+/); }); return o; }
function measure(only, list) {
  const A = answers(); const T = { ok: 0, ng: 0, no: 0, all: 0 }; const out = [];
  files('dev').filter((f) => !only.length || only.some((w) => path.basename(f).startsWith(w))).forEach((f) => {
    const S = load(f); const want = A[S.name]; if (!want) return; const R = read(S); const st = R.st; const real = (id) => { let z = id; let g = 0; while (z && st.bind[z] && g++ < 9) z = st.bind[z]; return z; }; let k = 0; const o = { name: S.name, ok: 0, all: 0, faults: [] };
    R.docs.forEach((d) => d.a.dialogues.forEach((g, i) => {
      const w = want[k++]; if (!w) throw new Error(`${S.name}：台詞が答えより多い`); if (w === '・') return; const s = (d.heard || [])[i]; const id = s && real(s.id); const p = id && R.people.find((q) => q.id === id); const names = p ? p.forms.concat(p.name) : []; o.all++; T.all++;
      if (w.split('|').some((z) => names.includes(z))) { o.ok++; T.ok++; return; } if (id && (p || id[0] !== 'a')) T.ng++; else T.no++; o.faults.push(`${k} ${w} なのに ${p ? p.name : id ? '名前のない人' : 'なし'}${s ? ` ${s.w.toFixed(2)}` : ''}「${d.text.slice(g.innerStart, g.innerEnd).slice(0, 26)}」`);
    }));
    if (k !== want.length) throw new Error(`${S.name}：台詞 ${k}、答え ${want.length}`); out.push(o);
  });
  if (list) out.forEach((o) => { console.log(`■ ${o.name} ${o.ok}/${o.all}`); o.faults.forEach((q) => console.log('   ' + q)); });
  return T;
}
module.exports = { measure };
if (require.main === module) { const T = measure(process.argv.slice(2).filter((w) => !w.startsWith('--')), process.argv.includes('--list')); console.log(`話し手　合っている ${T.ok}／${T.all}（${(T.ok * 100 / T.all).toFixed(1)}%）　まちがい ${T.ng}　分からない ${T.no}`); }
