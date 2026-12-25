/*
 * 新人賞の決まり（js/prizes.js）を、公式ページで確かめ直すときの一覧。
 *   node tools/prizes.mjs [YYYY-MM-DD]
 * 先に見る賞（締切がすぎた・30日以内に締切・次の回が分からない）を上に、公式ページのアドレスといっしょに並べる。
 * 確かめ方は docs/prizes.md。どこにもつながない（アドレスを書き出すだけ）。
 */
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
for (const f of ['textstats', 'genko', 'prizes']) require(`../js/${f}.js`);
const P = globalThis.Tsuzuri.Prizes;

const jst = () => new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
const today = /^\d{4}-\d\d-\d\d$/.test(process.argv[2] || '') ? process.argv[2] : jst();
const days = Math.round((Date.parse(today) - Date.parse(P.CHECKED)) / 86400e3);
const say = { open: '受付中', always: '締切なし', soon: 'これから', unknown: '締切が分からない', over: '締切がすぎた' };
const first = ({ z, st }) => (st.kind === 'over' || st.kind === 'unknown' || (st.kind === 'open' && st.days <= 30)
  // 今の回が終わって「次の回」に移ったばかりの賞は、くわしい決まりがまだ前の回のまま
  || (st.kind === 'soon' && z.next && st.round === z.next.round));

const rows = P.sorted(today);
const show = (list) => list.forEach(({ z, st }) => {
  const when = st.kind === 'open' ? `${st.due} まで（あと${st.days}日）` : st.kind === 'soon' ? `${st.open} から ${st.due} まで` : st.due ? st.due : '';
  console.log(`- ${z.name}　${st.round || ''}　${say[st.kind]}　${when}`.replace(/　+$/, ''));
  [z.url, ...(z.more || []).map((m) => m[1])].forEach((u) => console.log(`    ${u}`));
});
console.log(`${today}：決まりを確かめたのは ${P.CHECKED}（${days}日前）。全部で ${rows.length} の賞`);
console.log(`\n■ 先に見る賞（${rows.filter(first).length}）`);
show(rows.filter(first));
console.log(`\n■ そのほか（${rows.filter((r) => !first(r)).length}）`);
show(rows.filter((r) => !first(r)));
