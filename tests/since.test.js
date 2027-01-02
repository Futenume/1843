'use strict';
// 設定の「何話から」（話の途中で変わること）の単体テスト。部品 js/since.js と、食い違いチェックがその話の時点で比べること
const test = require('node:test'); const assert = require('node:assert/strict');
const ls = new Map();
globalThis.window = globalThis;
globalThis.localStorage = { getItem: (k) => (ls.has(k) ? ls.get(k) : null), setItem: (k, v) => { ls.set(k, String(v)); }, removeItem: (k) => { ls.delete(k); }, key: (i) => [...ls.keys()][i] ?? null, get length() { return ls.size; } };
require('./crosscheck/measure.js'); const NS = globalThis.Tsuzuri;
let seq = 0; NS.UI = { uid: (k) => `${k || 'id'}_${++seq}`, lsGet: (k, d) => d, lsSet() {} };
['since', 'crossfind', 'cross', 'store'].forEach((f) => require(`../js/${f}.js`));
const Q = NS.Since;

/** 人物1人の小さな作品（話は n 話） */
function work(n, fields, since) {
  return NS.Store.normalize({
    id: 'w' + ++seq, title: '試し',
    chapters: Array.from({ length: n }, (_, i) => ({ id: 'c' + (i + 1), title: `第${i + 1}話のなまえ`, body: '' })),
    entries: [{ id: 'rio', type: 'character', name: 'リオ・アルベイン', aliases: ['リオ'], fields: Object.assign({ gender: '男' }, fields), custom: [], relations: [], since: since || [] }],
    timeline: [], rules: {}, maps: [],
  });
}
const E = (p) => p.entries[0];
/** その話の本文を調べて、知らせの文を返す */
function hits(p, chapterNo, text) {
  const K = NS.CrossCheck.compile(p);
  return NS.Consistency.check(text, { entries: p.entries, rules: p.rules, chapterNo, narrator: 'auto', enabled: {}, cross: { K } }).issues.map((i) => i.text);
}

test('何話目かを、話の id で覚える（並べ替えてもずれない）', () => {
  const p = work(3);
  assert.equal(Q.no(p, 'c2'), 2);
  assert.equal(Q.no(p, 'c9'), 0, 'ない話は 0');
  assert.equal(Q.fromLabel(p, 'c3'), '第3話から');
  assert.equal(Q.label(p, 'c1'), '第1話　第1話のなまえ');
  // 話を入れかえると、同じ id が別の番号になる
  p.chapters.reverse();
  assert.equal(Q.no(p, 'c3'), 1);
  assert.equal(Q.fromLabel(p, 'c3'), '第1話から');
});

test('区切り：欄の内容は第1話から、選んだ話から新しい内容に変わる', () => {
  const p = work(10, { hair: '長い黒髪' }, [{ id: 's1', field: 'hair', ch: 'c4', text: '短い黒髪' }]);
  const sp = Q.spans(p, E(p), 'hair', '長い黒髪');
  assert.deepEqual(sp.map((x) => [x.from, x.until, x.text]), [[0, 4, '長い黒髪'], [4, 0, '短い黒髪']]);
  // 2回変わるとき
  Q.add(E(p), { field: 'hair', ch: 'c7', text: '銀髪' });
  assert.deepEqual(Q.spans(p, E(p), 'hair', '長い黒髪').map((x) => [x.from, x.until]), [[0, 4], [4, 7], [7, 0]]);
  // 第1話から変わるときは、前の内容の区切りを作らない
  const p2 = work(5, { hair: '黒髪' }, [{ id: 's1', field: 'hair', ch: 'c1', text: '銀髪' }]);
  assert.deepEqual(Q.spans(p2, E(p2), 'hair', '黒髪').map((x) => [x.from, x.until, x.text]), [[1, 0, '銀髪']]);
  // 空にすると、その話から「書いていない」ことになる（前の内容は、その話の前まで）
  const p3 = work(5, { hair: '黒髪' }, [{ id: 's1', field: 'hair', ch: 'c3', text: '' }]);
  assert.deepEqual(Q.spans(p3, E(p3), 'hair', '黒髪').map((x) => [x.from, x.until, x.text]), [[0, 3, '黒髪']]);
});

test('その話の時点の内容を引ける（at）', () => {
  const p = work(10, { hair: '長い黒髪' }, [{ id: 's1', field: 'hair', ch: 'c4', text: '短い黒髪' }, { id: 's2', field: 'hair', ch: 'c7', text: '銀髪' }]);
  assert.equal(Q.at(p, E(p), 'hair', '長い黒髪', 1), '長い黒髪');
  assert.equal(Q.at(p, E(p), 'hair', '長い黒髪', 3), '長い黒髪');
  assert.equal(Q.at(p, E(p), 'hair', '長い黒髪', 4), '短い黒髪');
  assert.equal(Q.at(p, E(p), 'hair', '長い黒髪', 6), '短い黒髪');
  assert.equal(Q.at(p, E(p), 'hair', '長い黒髪', 9), '銀髪');
});

test('足す・消す・数える', () => {
  const p = work(5, { hair: '黒髪' });
  assert.equal(Q.has(E(p)), false);
  const r = Q.add(E(p), { field: 'hair', ch: 'c2', text: '銀髪' });
  assert.ok(r.id);
  assert.equal(Q.has(E(p)), true);
  assert.equal(Q.has(E(p), 'hair'), true);
  assert.equal(Q.has(E(p), 'eyes'), false);
  assert.equal(Q.count(E(p)), 1);
  assert.equal(Q.remove(E(p), r.id), true);
  assert.equal(Q.count(E(p)), 0);
  assert.equal(Q.remove(E(p), r.id), false, '消したあとに、もう一度消しても落ちない');
  assert.equal(E(p).since, undefined, '行がなくなったら、持ち物からも外す');
});

test('その話のときに見るものかを決める（inChapter）', () => {
  assert.equal(Q.inChapter({ from: 4, until: 7 }, 3), false);
  assert.equal(Q.inChapter({ from: 4, until: 7 }, 4), true);
  assert.equal(Q.inChapter({ from: 4, until: 7 }, 6), true);
  assert.equal(Q.inChapter({ from: 4, until: 7 }, 7), false);
  assert.equal(Q.inChapter({ from: 0, until: 4 }, 1), true);
  assert.equal(Q.inChapter({ from: 4, until: 0 }, 99), true);
  assert.equal(Q.inChapter({ from: 4, until: 7 }, 0), true, '何話目か分からないときは、ぜんぶ見る');
  assert.equal(Q.inChapter({}, 3), true);
});

test('比べる形に、何話からかが付く（item と手がかり）', () => {
  const p = work(10, { hair: '黒髪' }, [{ id: 's1', field: 'hair', ch: 'c4', text: '銀髪' }]);
  const K = NS.CrossCheck.compile(p);
  const its = K.items.filter((it) => it.field === 'hair');
  assert.equal(its.length, 2, `髪の設定は2つに分かれる：${its.map((x) => x.text).join(' / ')}`);
  assert.deepEqual(its.map((x) => [x.text, x.from || 0, x.until || 0]), [['黒髪', 0, 4], ['銀髪', 4, 0]]);
  const fs = K.facts.filter((f) => its.some((it) => it.id === f.item));
  assert.ok(fs.length >= 2, '手がかりも、区切りごとにできる');
  assert.ok(fs.every((f) => f.from || f.until), '手がかりにも、何話からかが付く');
});

test('食い違いチェックは、その話の時点の設定とくらべる', () => {
  const p = work(10, { hair: '黒髪' }, [{ id: 's1', field: 'hair', ch: 'c4', text: '銀髪' }]);
  const T = 'リオの銀色の髪が、風に揺れた。';
  const B = 'リオの黒い髪が、風に揺れた。';
  assert.ok(hits(p, 1, T).length, '第1話では、まだ黒髪なので「銀色の髪」は知らせる');
  assert.deepEqual(hits(p, 5, T), [], '第5話からは銀髪なので、知らせない');
  assert.deepEqual(hits(p, 1, B), [], '第1話の「黒い髪」は、合っている');
  assert.ok(hits(p, 5, B).length, '第5話の「黒い髪」は、前の設定なので知らせる');
});

test('「何話から」を付けていない設定は、これまでどおりに動く', () => {
  const p = work(10, { hair: '黒髪' });
  assert.ok(hits(p, 1, 'リオの銀色の髪が、風に揺れた。').length);
  assert.ok(hits(p, 9, 'リオの銀色の髪が、風に揺れた。').length, 'どの話でも、同じように知らせる');
  assert.deepEqual(hits(p, 9, 'リオの黒い髪が、風に揺れた。'), []);
  const K = NS.CrossCheck.compile(p);
  assert.ok(K.items.every((it) => !it.from && !it.until), '何話からかは付かない');
});

test('話を並べ替えても、「何話から」はその話についていく', () => {
  const p = work(6, { hair: '黒髪' }, [{ id: 's1', field: 'hair', ch: 'c5', text: '銀髪' }]);
  assert.ok(hits(p, 2, 'リオの銀色の髪が、風に揺れた。').length, '並べ替える前：第2話では知らせる');
  // 第5話を、いちばん前へ動かす
  const c5 = p.chapters.splice(4, 1)[0]; p.chapters.unshift(c5);
  assert.equal(Q.no(p, 'c5'), 1);
  assert.deepEqual(hits(p, 1, 'リオの銀色の髪が、風に揺れた。'), [], '動かしたあと：その話（いまの第1話）からは銀髪');
  assert.ok(hits(p, 2, 'リオの黒い髪が、風に揺れた。').length, 'そのあとの話では、黒髪は前の設定になる');
});

test('メモや、自由に足した項目にも付けられる', () => {
  const p = work(8, { hair: '黒髪' });
  const e = E(p);
  e.custom = [{ k: '二つ名', v: '北の狼' }];
  Q.add(e, { field: 'custom:二つ名', ch: 'c3', text: '銀の牙' });
  Q.add(e, { field: 'notes', ch: 'c5', text: '第5話からのメモ' });
  assert.deepEqual(Q.spans(p, e, 'custom:二つ名', '北の狼').map((x) => [x.from, x.until, x.text]), [[0, 3, '北の狼'], [3, 0, '銀の牙']]);
  assert.deepEqual(Q.spans(p, e, 'notes', 'もとのメモ').map((x) => [x.from, x.until]), [[0, 5], [5, 0]]);
  const K = NS.CrossCheck.compile(p);
  const its = K.items.filter((it) => it.label === '二つ名');
  assert.deepEqual(its.map((x) => [x.text, x.from || 0, x.until || 0]), [['北の狼', 0, 3], ['銀の牙', 3, 0]]);
});

test('変わらない欄は、一覧に何度も並ばない（区切りで分けた分をまとめる）', () => {
  const p = work(10, { hair: '黒髪', eyes: '青', role: '敵' }, [
    { id: 's1', field: 'role', ch: 'c4', text: '仲間' },
    { id: 's2', field: 'role', ch: 'c8', text: '相棒' },
  ]);
  const K = NS.CrossCheck.compile(p);
  const hair = K.items.filter((it) => it.field === 'hair');
  assert.equal(hair.length, 1, '変わらない「髪」は1つだけ');
  assert.deepEqual([hair[0].from || 0, hair[0].until || 0], [0, 0], '変わらない欄には、何話からかを付けない');
  const role = K.items.filter((it) => it.field === 'role');
  assert.deepEqual(role.map((x) => [x.text, x.from || 0, x.until || 0]), [['敵', 0, 4], ['仲間', 4, 8], ['相棒', 8, 0]]);
  // 手がかりも、残ったものだけ（消した分の番号が残っていない）
  const ids = new Set(K.facts.map((f) => f.id));
  K.items.forEach((it) => it.facts.forEach((id) => assert.ok(ids.has(id), `手がかり ${id} が残っている`)));
});

test('「第20話で敵から仲間になる」のように、役割の変わり目を覚えられる', () => {
  const p = work(25, { role: '敵' }, [{ id: 's1', field: 'role', ch: 'c20', text: '仲間' }]);
  assert.equal(Q.at(p, E(p), 'role', '敵', 19), '敵');
  assert.equal(Q.at(p, E(p), 'role', '敵', 20), '仲間');
  assert.equal(Q.fromLabel(p, 'c20'), '第20話から');
  const K = NS.CrossCheck.compile(p);
  assert.deepEqual(K.items.filter((it) => it.field === 'role').map((x) => [x.text, x.from || 0, x.until || 0]), [['敵', 0, 20], ['仲間', 20, 0]]);
});
