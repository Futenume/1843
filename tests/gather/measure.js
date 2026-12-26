#!/usr/bin/env node
'use strict';
/*
 * 創作ノート（本文の読み取り）の、当たり具合をはかる
 *   node tests/gather/measure.js dev        … 作りながら直すときの、練習用の物語
 *   node tests/gather/measure.js held       … ふだんは見ない、はかるための物語
 *   --list … まちがいを1つずつ出す ／ 番号を書くと、その物語だけをはかる（node tests/gather/measure.js dev 12 13）
 * 答えは、作る前に人の目で書いたもの（tests/gather/＊/＊.txt の「＝＝答え＝＝」）。
 */
const { NS, load, read, files } = require('./lib.js');
const KEY = { 年齢: 'age', 髪: 'hair', 瞳: 'eyes', 立場: 'role', 種族: 'race', 見た目: 'looks', 話し方: 'speech', 身長: 'height', 一人称: 'me', 好き: 'like', 嫌い: 'hate', 苦手: 'weak', 得意: 'good', 性格: 'trait', 体つき: 'build', 誕生日: 'birth', 出身: 'from' };
// 逆から見た言い方（「AはBの弟子」なら、BはAの師匠）
const BACK = { 師匠: '弟子', 弟子: '師匠', 兄: '弟妹', 姉: '弟妹', 弟: '兄姉', 妹: '兄姉', 父: '子息子娘', 母: '子息子娘', 息子: '父母親', 娘: '父母親', 祖父: '孫', 祖母: '孫', 孫: '祖父祖母', 夫: '妻', 妻: '夫', 幼なじみ: '幼なじみ', 友人: '友人', 親友: '親友', 同期: '同期', 同僚: '同僚', 相棒: '相棒', 先輩: '後輩', 後輩: '先輩', 上司: '部下', 部下: '上司', 双子: '双子', いとこ: 'いとこ', 恋人: '恋人', 婚約者: '婚約者', おじ: 'めいおい', おば: 'めいおい', めい: 'おじおば', おい: 'おじおば', 主君: '部下従者側近', 従者: '主君', ライバル: 'ライバル', 同級生: '同級生', 仲間: '仲間' };

/** 見つけた値 f が、答え w に合うか */
function fits(key, f, w) {
  if (key === 'age' || key === 'height') return Math.abs(f.norm - Number(w)) <= (f.about ? 6 : 0.5);
  if (key === 'me') return f.val === w;
  if (key === 'hair' || key === 'eyes') { const C = NS.Consistency.colorGroupsIn; const a = C(f.val); const b = C(/^[黒白赤青銀金茶紫緑灰黄橙]$/.test(w) ? w : w + '色'); return f.val.includes(w) || Array.from(b).some((g) => a.has(g)); }
  if (key === 'speech') return f.norm.includes(w) || f.val.includes(w) || w.includes(f.norm);
  return f.val.includes(w) || w.includes(f.val) || f.norm.includes(w);
}

function grade(S, R) {
  const A = S.answer; const o = { name: S.name, kinds: {}, miss: [], extra: [], wrong: [], unsure: 0 }; const put = (k, f, n) => { const z = o.kinds[k] = o.kinds[k] || { ok: 0, all: 0, extra: 0 }; z[f] += n == null ? 1 : n; };
  const all = (l) => new Set(l.flat()); const right = all(A.people.map((p) => p.names)); const beasts = all(A.creatures); const place = all(A.places); const org = all(A.orgs); const thing = all(A.things); const same = (a, b) => a === b || (a.length > 2 && b.endsWith(a)) || (b.length > 2 && a.endsWith(b));
  const isIn = (set, w) => Array.from(set).some((z) => same(z, w)); const nameOf = (id) => { const p = R.people.find((q) => q.id === id); return p ? p.forms.concat(p.name) : []; };
  A.people.forEach((p) => {
    put('人物', 'all'); const g = R.people.find((q) => q.forms.some((f) => p.names.includes(f))); if (!g) { if (R.creatures.some((c) => p.names.includes(c.name))) { put('人物', 'ok'); return; } o.miss.push(`人物 ${p.names[0]}`); Object.keys(p.facts).forEach((k) => put(k, 'all')); return; } put('人物', 'ok');
    Object.keys(p.facts).forEach((k) => {
      const v = p.facts[k]; put(k, 'all'); let hit = null;
      if (k === 'つながり') { hit = v.split('／').some((r) => { const [to, w] = r.split('>'); return g.rels.some((q) => { const fwd = q.a === g.id; const other = nameOf(fwd ? q.b : q.a); if (!other.some((n) => same(n, to) || to.includes(n))) return false; return fwd ? q.k === w || (NS.GatherWords.KIN[w] || w) === q.k : (BACK[q.k] || '').includes(w) || (BACK[w] || '').includes(q.k); }); }); }
      else { const l = g.facts[KEY[k]] || []; hit = v.split('／').some((w) => l.some((f) => fits(KEY[k], f, w))); if (!hit && k === '立場') hit = v.split('／').some((w) => g.rels.some((q) => q.a === g.id && (q.k === w || (NS.GatherWords.KIN[w] || w) === q.k))); if (!hit && l.length) o.wrong.push(`${p.names[0]} ${k}＝${v} なのに ${l.map((f) => f.val).join('・')}`); }
      if (hit) put(k, 'ok'); else o.miss.push(`${p.names[0]} の ${k}＝${v}`);
    });
    // 答えに無いのに、書いたもの（年齢・髪・瞳・身長・一人称・種族・つながりは、答えに全部書いてあるので、余分とみなす）
    ['年齢', '髪', '瞳', '身長', '一人称', '種族'].forEach((k) => (g.facts[KEY[k]] || []).forEach((f) => { if (p.facts[k] && p.facts[k].split('／').some((w) => fits(KEY[k], f, w))) return; if (k === '年齢' && (f.seems || f.lived)) return; if (k === '髪' && (f.style || p.facts[k])) { if (f.style) return; } if (p.facts[k] && f.sure < 0.7) return; put(k, 'extra'); o.extra.push(`${g.name} の ${k}＝${f.val}${f.sure < 0.7 ? '？' : ''}`); }));
    g.rels.forEach((q) => { if (q.a !== g.id || !q.b) return; const other = nameOf(q.b); const known = A.people.some((z) => (z.facts.つながり || '').split('／').some((r) => { const [to, w] = r.split('>'); if (!w) return false; const me = z.names; return (me.some((n) => g.forms.includes(n)) && other.some((n) => same(n, to) || to.includes(n))) || (me.some((n) => other.includes(n)) && g.forms.some((n) => same(n, to) || to.includes(n))) || false; })) || (p.facts.立場 || '').split('／').some((w) => w && (q.k === w || (NS.GatherWords.KIN[w] || w) === q.k)); if (!known) { put('つながり', 'extra'); o.extra.push(`${g.name} は ${other[other.length - 1]} の${q.k}${q.sure < 0.7 ? '？' : ''}`); } });
  });
  R.people.forEach((g) => { if (g.forms.some((f) => right.has(f) || beasts.has(f))) return; put('人物', 'extra'); o.extra.push(`人物 ${g.name}${g.sure ? '' : '？'}`); });
  const got = { 場所: R.places, 組織: R.orgs, もの: R.things, 生き物: R.creatures }; const any = R.places.concat(R.orgs, R.things, R.creatures).map((c) => c.name).concat(R.people.map((p) => p.forms).flat());
  [['場所', A.places], ['組織', A.orgs], ['もの', A.things], ['生き物', A.creatures]].forEach(([k, l]) => {
    l.forEach((w) => { put(k, 'all'); if (w.some((z) => any.some((n) => same(n, z)))) put(k, 'ok'); else o.miss.push(`${k} ${w[0]}`); });
    got[k].forEach((c) => { if ([place, org, thing, beasts, right].some((s) => isIn(s, c.name))) return; put(k, 'extra'); o.extra.push(`${k} ${c.name}${c.sure ? '' : '？'}`); });
  });
  A.world.forEach((w) => { put('決まり', 'all'); if (R.world.some((q) => { const t = R.docs[q.ch].text.slice(q.s, q.e); return t.includes(w); })) put('決まり', 'ok'); else o.miss.push(`決まり ${w}`); });
  R.world.forEach((q) => { const t = R.docs[q.ch].text.slice(q.s, q.e); if (A.world.some((w) => t.includes(w))) return; put('決まり', 'extra'); o.extra.push(`決まり ${t.slice(0, 40)}`); });
  return o;
}

function measure(dir, only) {
  const list = files(dir).filter((f) => !only || !only.length || only.some((w) => require('path').basename(f).startsWith(w))).map((f) => { const S = load(f); return grade(S, read(S)); }); const sum = {};
  list.forEach((o) => Object.keys(o.kinds).forEach((k) => { const z = sum[k] = sum[k] || { ok: 0, all: 0, extra: 0 }; ['ok', 'all', 'extra'].forEach((f) => { z[f] += o.kinds[k][f]; }); }));
  const T = { ok: 0, all: 0, extra: 0 }; Object.keys(sum).forEach((k) => ['ok', 'all', 'extra'].forEach((f) => { T[f] += sum[k][f]; })); return { list, sum, total: T };
}
module.exports = { measure, grade };

if (require.main === module) {
  const dir = process.argv[2] && !process.argv[2].startsWith('--') ? process.argv[2] : 'dev'; const only = process.argv.slice(3).filter((w) => !w.startsWith('--')); const M = measure(dir, only); const pc = (a, b) => (b ? `${(a * 100 / b).toFixed(1)}%` : '—');
  if (process.argv.includes('--list')) M.list.forEach((o) => { console.log(`■ ${o.name}`); if (o.miss.length) console.log('  見落とし：' + o.miss.join('、')); if (o.wrong.length) console.log('  ちがう値：' + o.wrong.join('、')); if (o.extra.length) console.log('  余分：' + o.extra.join('、')); });
  Object.keys(M.sum).forEach((k) => { const z = M.sum[k]; console.log(`${k}　見つけた ${z.ok}／${z.all}（${pc(z.ok, z.all)}）　余分 ${z.extra}`); });
  console.log(`合計　見つけた ${M.total.ok}／${M.total.all}（${pc(M.total.ok, M.total.all)}）　余分 ${M.total.extra}（出したもののうち ${pc(M.total.extra, M.total.ok + M.total.extra)}）`);
}
