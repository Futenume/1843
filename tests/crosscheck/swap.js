/*
 * だれの話かの、ものさし： node tests/crosscheck/swap.js [--list] [--step 数] [--keep]
 *   食い違う文（*-bad.txt）の人の名前を、設定に登録していない人（カイル・看護婦・老人など）に置きかえる。もとの人は、すぐ近くに出しておく。
 *   置きかえた人の話なので、もとの人の設定との食い違いを知らせたら、まちがい
 *   --keep は、その逆。食い違う文はそのままにして、登録していない人をすぐ近くに足す。本人の食い違いを、見のがしてはいけない
 */
'use strict';
const M = require('./measure.js'); const NS = globalThis.Tsuzuri;
const SETS = ['dev', 'held', 'held2', 'held3', 'held4', 'held5', 'held6', 'held7', 'more', 'more2', 'more3'];
const NAMES = ['カイル', '健太', '佐藤', 'さくら', '看護婦', '店長', '老人', 'アンナ', '莉子', 'マルコ', '番頭', '田中', '女将', '兵士', '婆さん', '少年', 'ソフィア', '翔太', '男', '女', '清兵衛', '先生', '王', 'ジャック', '真理子', '運転手', '侍女', '隊長'];
/** もとの人（n）を、近くに出す書き方。t は、名前を置きかえた文 */
const NEAR = [
  (t, n) => `${n}が戸口に立っていた。${t}`, (t, n) => `${n}の隣で、${t}`, (t, n) => `${n}によると、${t}`, (t, n) => `${n}が見ていると、${t}`, (t, n) => `${t}${n}は、何も言わなかった。`, (t) => t,
  (t, n) => `${n}は驚いた。${t}`, (t, n) => `${n}は黙っていた。\n　${t}`, (t, n) => `${n}に呼ばれて来た。${t}`, (t, n) => `${n}の前で、${t}`, (t, n) => `${t.replace(/。$/, '')}、と${n}は思った。`, (t, n) => `${n}の声がした。${t}`, (t, n) => `${n}の話では、${t}`, (t, n) => `${n}は窓の外を見た。だれかが来る。${t}`,
];
/** その場に出てくること自体が、設定と違うもの（「第2話で退場」）は、数えない。もとの人は、本当に出てきている */
const THERE = /^(?:exit|enter|confine|away|deadat|bornat|evstay)/;

function swap(opt) {
  const step = (opt && opt.step) || 1; const books = {}; const res = { n: 0, wrong: [] }; let turn = 0;
  SETS.forEach((set) => M.read(set + '-bad').forEach((c) => {
    if (c.text.includes('「') && !/[がは]/.test(c.text.split('」')[1] || '')) return; // だれの言葉か書いていない台詞は、置きかえられない
    const p = M.worlds[c.w]; const K = (books[c.w] = books[c.w] || NS.CrossCheck.compile(p));
    const read = (t) => NS.Consistency.check(t, { entries: p.entries, rules: p.rules, chapterNo: c.ch, narrator: 'auto', cross: { K } }).issues.filter((i) => i.crossed);
    const id = read(c.text).map((x) => x.entryId).find((x) => x && K.type(x) === 'character'); if (!id) return;
    const names = [...new Set([K.name(id), ...K.names(id)])].filter((w) => w && w.length > 1).sort((a, b) => b.length - a.length); const name = names.find((w) => c.text.includes(w)); if (!name) return;
    if (K.entries.some((e) => e.type === 'character' && e.id !== id && K.names(e.id).some((w) => w.length > 1 && c.text.includes(w)))) return;
    NEAR.forEach((put) => {
      const who = NAMES[turn % NAMES.length]; if (turn++ % step) return; let t = c.text; names.forEach((w) => { t = t.split(w).join(who); }); if (names.some((w) => t.includes(w))) return;
      const text = put(t, name); res.n++; const bad = read(text).filter((x) => x.entryId === id && !THERE.test(x.key.split('|')[3])); if (bad.length) res.wrong.push(`${set} ${c.w}${c.ch}｜${text}　→　${bad.map((x) => `[${x.severity}:${x.key.split('|')[3]}]「${x.text}」`).join(' / ')}`);
    });
  }));
  return res;
}
/** 登録していない人（n）を、近くに足す書き方。t は、もとのままの食い違う文 */
const BESIDE = [
  (t, n) => `${n}が戸口に立っていた。${t}`, (t, n) => `${n}の隣で、${t}`, (t, n) => `${n}によると、${t}`, (t, n) => `${n}が見ていると、${t}`, (t, n) => `${t}${n}は、何も言わなかった。`,
  (t, n) => `${n}は驚いた。${t}`, (t, n) => `${n}は黙っていた。\n　${t}`, (t, n) => `${n}の前で、${t}`, (t, n) => `${t.replace(/。$/, '')}、と${n}は思った。`, (t, n) => `${n}の話では、${t}`,
];
function keep(opt) {
  const step = (opt && opt.step) || 1; const books = {}; const res = { n: 0, found: 0, missed: [] }; let turn = 0;
  SETS.forEach((set) => M.read(set + '-bad').forEach((c) => {
    if (/「/.test(c.text)) return; const p = M.worlds[c.w]; const K = (books[c.w] = books[c.w] || NS.CrossCheck.compile(p));
    const read = (t) => NS.Consistency.check(t, { entries: p.entries, rules: p.rules, chapterNo: c.ch, narrator: 'auto', cross: { K } }).issues.filter((i) => i.crossed); const what = (x) => x.key.split('|').slice(2, 4).join('|');
    const b = read(c.text).find((x) => K.type(x.entryId) === 'character'); if (!b) return;
    BESIDE.forEach((put) => { const who = NAMES[turn % NAMES.length]; if (turn++ % step) return; const text = put(c.text, who); res.n++; if (read(text).some((x) => what(x) === what(b))) res.found++; else res.missed.push(`${set} ${c.w}${c.ch}｜${text}　（${what(b)}「${b.text}」）`); });
  }));
  return res;
}
module.exports = { swap, keep, NAMES };

if (require.main === module) {
  const args = process.argv.slice(2); const si = args.indexOf('--step');
  if (args.includes('--keep')) { const k = keep({ step: si >= 0 ? Number(args[si + 1]) : 1 }); console.log(`登録していない人を足した文 ${k.n}：本人の食い違いを見つけた ${k.found}（${(100 * k.found / k.n).toFixed(1)}%）`); if (args.includes('--list')) k.missed.forEach((l) => console.log('　' + l)); process.exit(0); }
  const r = swap({ step: si >= 0 ? Number(args[si + 1]) : 1 });
  console.log(`置きかえた文 ${r.n}：もとの人のことだと、まちがって知らせた ${r.wrong.length}（${(100 * r.wrong.length / r.n).toFixed(1)}%）`); if (args.includes('--list')) r.wrong.forEach((l) => console.log('　' + l));
}
