/*
 * 照合のものさし： node tests/crosscheck/measure.js [問題の名前…] [--list] [--only 分野]
 *   食い違う文（*-bad.txt）をいくつ見つけたか、合っている文（*-ok.txt）にいくつ誤って知らせたかを数える
 */
'use strict';
const fs = require('fs'); const path = require('path');
const root = path.join(__dirname, '..', '..');
['textstats', 'worldrules', 'people', 'creature', 'timeline', 'consistency', 'vendor/ja-okuri', 'vendor/ja-names', 'vendor/ja-words', 'jaread', 'gather-words', 'crosswords', 'crossfolk', 'crossgen', 'crossact', 'crossmore', 'crosslife', 'crosscheck'].forEach((n) => { const f = path.join(root, 'js', n + '.js'); if (fs.existsSync(f)) require(f); });
const NS = globalThis.Tsuzuri;
const worlds = require('./worlds.js');
['worlds2.js', 'worlds3.js', 'worlds4.js', 'worlds5.js', 'worlds6.js', 'worlds7.js', 'worlds8.js'].forEach((n) => { if (fs.existsSync(path.join(__dirname, n))) Object.assign(worlds, require('./' + n)); });

const cache = {};
function check(w, ch, text) {
  const p = worlds[w];
  if (!p) throw new Error('作品がありません: ' + w);
  const cross = NS.CrossCheck ? (cache[w] = cache[w] || NS.CrossCheck.compile(p)) : null;
  // 「この世界の長さの単位は…」は、前からある別の知らせなので、数えない（見つけた数にも、誤りの数にも）
  return NS.Consistency.check(text, { entries: p.entries, rules: p.rules, chapterNo: ch, narrator: 'auto', cross: cross ? { K: cross } : null }).issues.filter((i) => i.worldKind !== 'unit');
}
function read(name) {
  return fs.readFileSync(path.join(__dirname, name + '.txt'), 'utf8').split('\n').filter((l) => l.trim() && l[0] !== '#').map((l) => {
    const [who, area, body, marks] = l.split('｜');
    return { w: who.replace(/\d+$/, ''), ch: Number(/\d+$/.exec(who)[0]), area, text: body.replace(/／/g, '\n'), marks: marks ? marks.split('・') : null, line: l };
  });
}
/** 食い違う文：言葉のどれかに重なる指摘があるか（強さは問わない） */
const hitBad = (c, issues) => issues.filter((i) => c.marks.some((mk) => { let p = c.text.indexOf(mk); while (p >= 0) { if (i.start < p + mk.length && i.end > p) return true; p = c.text.indexOf(mk, p + 1); } return false; }));

function measure(set, opt) {
  const res = { set, bad: 0, found: 0, firm: 0, ok: 0, alarm: 0, soft: 0, miss: [], alarms: [], softs: [], areas: {} };
  const only = opt && opt.only;
  const A = (a) => (res.areas[a] = res.areas[a] || { bad: 0, found: 0, ok: 0, alarm: 0 });
  if (fs.existsSync(path.join(__dirname, set + '-bad.txt'))) read(set + '-bad').forEach((c) => {
    if (only && c.area !== only) return;
    const hits = hitBad(c, check(c.w, c.ch, c.text));
    res.bad++; A(c.area).bad++;
    if (hits.length) { res.found++; A(c.area).found++; if (hits.some((h) => h.severity !== 'info')) res.firm++; } else res.miss.push(c.line);
  });
  if (fs.existsSync(path.join(__dirname, set + '-ok.txt'))) read(set + '-ok').forEach((c) => {
    if (only && c.area !== only) return;
    const is = check(c.w, c.ch, c.text);
    res.ok++; A(c.area).ok++;
    const firm = is.filter((i) => i.severity !== 'info');
    if (is.length) { A(c.area).alarm++; (firm.length ? res.alarms : res.softs).push(c.line + '　→　' + is.map((i) => `[${i.severity}:${i.ruleId}${i.crossKey ? ':' + i.crossKey : ''}]「${i.text}」${i.message}`).join(' / ')); if (firm.length) res.alarm++; else res.soft++; }
  });
  return res;
}
module.exports = { measure, check, read, worlds };

if (require.main === module) {
  const args = process.argv.slice(2);
  const oi = args.indexOf('--only'); const only = oi >= 0 ? args.splice(oi, 2)[1] : null;
  const list = args.includes('--list'); const sets = args.filter((x) => !x.startsWith('--'));
  (sets.length ? sets : ['dev']).forEach((set) => {
    const r = measure(set, { only });
    const pc = (a, b) => (b ? (100 * a / b).toFixed(1) + '%' : '-');
    console.log(`【${set}】食い違う文 ${r.bad}：見つけた ${r.found}（${pc(r.found, r.bad)}）うち はっきり ${r.firm}　／　合っている文 ${r.ok}：誤って知らせた ${r.alarm}（${pc(r.alarm, r.ok)}）・控えめに ${r.soft}（${pc(r.soft, r.ok)}）`);
    if (list) {
      if (r.miss.length) console.log('　見落とし：\n　' + r.miss.join('\n　'));
      if (r.alarms.length) console.log('　誤り：\n　' + r.alarms.join('\n　'));
      if (r.softs.length) console.log('　控えめ：\n　' + r.softs.join('\n　'));
    } else console.log('　' + Object.keys(r.areas).map((k) => { const x = r.areas[k]; return `${k} ${x.found}/${x.bad}${x.alarm ? '（誤' + x.alarm + '/' + x.ok + '）' : ''}`; }).join('　'));
  });
}
