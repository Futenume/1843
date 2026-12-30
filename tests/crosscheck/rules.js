'use strict';
// 世界の決まりの試験：決まりを1つだけ持つ作品で、合っている文・食い違う文に、何が出るかを見る（文は rules.txt）
// 「平民は魔法を使えない」と決めたとき、貴族が使う場面にまで知らせが出ないことを、ここで守る
// 使い方：node tests/crosscheck/rules.js [--all]
const fs = require('fs'); const path = require('path'); require('./measure.js'); const NS = globalThis.Tsuzuri;
const E = (id, name, fields) => ({ id, type: 'character', name, reading: '', aliases: [], fields, custom: [], relations: [], appear: {}, notes: '' });
const PEOPLE = [
  E('lina', 'リーナ', { role: '主人公。公爵令嬢', gender: '女', age: '16', race: '人間', background: '魔法学院に通う' }), E('gard', 'ガルド', { role: '傭兵', gender: '男', age: '40', race: '獣人', background: '平民の生まれ' }),
  E('sera', 'セラ', { role: '弓使い', gender: '女', age: '200', race: 'エルフ' }), E('toto', 'トト', { role: '孤児', gender: '男', age: '8', race: '人間' }), E('mira', 'ミラ', { role: '城に住む幽霊', gender: '女', age: '17', background: '三十年前に病気で死んだ' }),
];
const RULES = (text) => ({ ng: [], style: [], world: '', narrator: 'auto', currency: { units: [], yen: 0, prices: [], note: '' }, units: { list: [], note: '' }, calendar: { era: '', yearNote: '', months: [], weekdays: [], noWeek: false, noClock: false, timeNote: '' }, tech: { preset: '', cats: [], loanwords: false, allow: '', extra: '' }, bible: { magic: text }, setting: null });
function work(rule) {
  const q = /^(term|place|org|creature):([^=]+)=(.*)$/.exec(rule);
  const p = { title: '決まりの試験', chapters: [{}], entries: q ? PEOPLE.concat([Object.assign(E('x1', q[2], { [q[1] === 'term' ? 'rule' : 'desc']: q[3] }), { type: q[1] })]) : PEOPLE, rules: RULES(q ? '' : rule), timeline: [], timelineRows: [], maps: [] };
  p.K = NS.CrossCheck.compile(p); return p;
}
function measureRules() {
  const res = { ok: 0, wrong: [], bad: 0, miss: [], twice: [] }; const made = new Map();
  fs.readFileSync(path.join(__dirname, 'rules.txt'), 'utf8').split('\n').filter((l) => l.trim() && l[0] !== '#').forEach((l) => {
    const [rule, kind, text] = l.split('｜'); if (!made.has(rule)) made.set(rule, work(rule)); const p = made.get(rule);
    const list = NS.Consistency.check(text, { entries: p.entries, rules: p.rules, chapterNo: 1, narrator: 'auto', cross: { K: p.K } }).issues.filter((i) => /^cross/.test(i.crossKey || i.ruleId || '')); const say = list.map((i) => `${i.severity === 'warning' ? '◆' : '◇'}「${i.text}」`).join(' ');
    if (kind === 'ok') { res.ok++; if (list.length) res.wrong.push(`${rule} ／ ${text} → ${say}`); } else { res.bad++; if (!list.length) res.miss.push(`${rule} ／ ${text}`); if (list.length > 1) res.twice.push(`${rule} ／ ${text} → ${say}`); }
  });
  return res;
}
module.exports = { measureRules };
if (require.main === module) { const r = measureRules(); [['まちがい', r.wrong], ['見落とし', r.miss], ['二重', r.twice]].forEach(([k, l]) => l.forEach((x) => console.log(`${k}　${x}`))); console.log(`合っている文 ${r.ok}：まちがい ${r.wrong.length}　／　食い違う文 ${r.bad}：見つけた ${r.bad - r.miss.length}（二重 ${r.twice.length}）`); }
