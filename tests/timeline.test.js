// 年表の段の並べ方のテスト（npm test または node --test tests/timeline.test.js）
const test = require('node:test');
const assert = require('node:assert/strict');
require('../js/worldrules.js');
require('../js/timeline.js');
const T = globalThis.Tsuzuri.Timeline;
const ROWS = [{ id: 'now', name: '現代' }, { id: 'other', name: '異世界' }];
const E = (row, when, title, more) => Object.assign({ row, when, title, desc: '' }, more);
/** 段ごとの「題名@場所」 */
const lay = (a) => { const out = []; a.periods.forEach((q) => q.items.forEach((m) => { (out[m.r] = out[m.r] || []).push(`${m.t.title}@${m.x}`); })); return out.map((x) => (x || []).join(' ')); };
const xOf = (a, title) => { for (const q of a.periods) for (const m of q.items) if (m.t.title === title) return m.x; return -1; };

test('段：無い・知らない段の出来事は、いちばん上の段に出す。名前が空なら「段1」', () => {
  assert.equal(T.rowIndex(ROWS, { row: 'other' }), 1);
  assert.equal(T.rowIndex(ROWS, {}), 0);
  assert.equal(T.rowIndex(ROWS, { row: 'なくなった段' }), 0);
  assert.equal(T.rowIndex([], { row: 'other' }), 0);
  assert.equal(T.rowName([{ id: 'a', name: ' ' }], 0), '段1');
  assert.deepEqual(T.rowsOf({}), []);
});

test('異世界転生：暦が違っても、「同じ時期」にした出来事が縦にそろい、ほかはそろわない', () => {
  const ev = [
    E('other', '王国暦300年', '魔王'), E('other', '王国暦312年', '転生', { sync: 's1' }), E('other', '王国暦327年 春', '見習い'),
    E('now', '2010年', '生まれる'), E('now', '2026年4月', '事故', { sync: 's1' }), E('now', '2030年', '墓参り'),
  ];
  const a = T.arrange(ev, ROWS, []);
  assert.equal(xOf(a, '事故'), xOf(a, '転生'));
  const same = a.periods.filter((q) => q.same);
  assert.equal(same.length, 1);
  assert.deepEqual(same[0].items.map((m) => m.t.title), ['事故', '転生'], '上の段から');
  const xs = ev.map((t) => xOf(a, t.title));
  assert.equal(new Set(xs).size, 5, 'そろっているのは1組だけ');
  assert.ok(xOf(a, '生まれる') < xOf(a, '事故') && xOf(a, '魔王') < xOf(a, '転生') && xOf(a, '転生') < xOf(a, '見習い') && xOf(a, '事故') < xOf(a, '墓参り'));
  assert.deepEqual(a.skipped, []);
});

test('時期の書き方が同じ出来事は、自動でそろう。はっきりしない書き方は、同じ字でもそろえない', () => {
  const pair = (w1, w2) => { const a = T.arrange([E('now', w1, 'あ'), E('other', w2, 'い')], ROWS, ['霜月']); return a.periods.length === 1; };
  assert.ok(pair('王国暦312年 春', '王国暦312年春'));
  assert.ok(pair('王国暦３１２年', '王国暦三百十二年'));
  assert.ok(pair('西暦2026年4月', '2026年4月'));
  assert.ok(pair('第3話', '第3話'));
  assert.ok(pair('入学式の日', '入学式の日'));
  assert.ok(pair('転生から3年後', '転生から3年後'));
  assert.ok(!pair('王国暦312年 春', '王国暦312年 秋'));
  assert.ok(!pair('王国暦312年', '帝国暦312年'));
  assert.ok(!pair('転生から3年後', '転生から3年前'));
  ['三日後', '翌朝', '不明', '3年後', '10年前', 'その3年後', '約300年前', 'しばらくして', '？', ''].forEach((w) => assert.ok(!pair(w, w), `「${w}」は、そろえない`));
});

test('同じ暦の年は、段をまたいで古い順に並ぶ。暦の名前がない遠い年どうしは、比べない', () => {
  const a = T.arrange([E('now', '王国暦320年', 'か'), E('now', '王国暦330年', 'き'), E('other', '王国暦310年', 'さ'), E('other', '王国暦325年', 'し')], ROWS, []);
  assert.deepEqual(a.order.map((t) => t.title), ['さ', 'か', 'し', 'き']);
  // 「2026年」と「312年」は、別の暦かもしれない：並んでいる順のまま
  const b = T.arrange([E('now', '2010年', 'か'), E('now', '2026年', 'き'), E('other', '312年', 'さ')], ROWS, []);
  assert.deepEqual(b.order.map((t) => t.title), ['か', 'き', 'さ']);
  // 近い年どうしなら、同じ暦とみなす
  const c = T.arrange([E('now', '2010年', 'か'), E('now', '2026年', 'き'), E('other', '1995年', 'さ')], ROWS, []);
  assert.deepEqual(c.order.map((t) => t.title), ['さ', 'か', 'き']);
});

test('同じ段の同じ時期の出来事は、横に並べ、帯の中に入れる', () => {
  const a = T.arrange([E('now', '王国暦312年', 'か'), E('now', '王国暦312年', 'き'), E('other', '王国暦312年', 'さ'), E('other', '王国暦313年', 'し'), E('now', '王国暦314年', 'く')], ROWS, []);
  assert.deepEqual(lay(a), ['か@0 き@2 く@5', 'さ@0 し@4']);
  assert.deepEqual([a.periods[0].x, a.periods[0].w, a.periods[0].same], [0, 4, true]);
  assert.equal(a.units, 7);
});

test('順番が入れ違う「同じ時期」は、片方だけそろえ、もう片方を知らせる。出来事は消えない', () => {
  const ev = [E('now', '', 'か', { sync: 'p' }), E('now', '', 'き', { sync: 'q' }), E('other', '', 'さ', { sync: 'q' }), E('other', '', 'し', { sync: 'p' })];
  const a = T.arrange(ev, ROWS, []);
  assert.equal(a.order.length, 4);
  assert.equal(a.periods.filter((q) => q.same).length, 1);
  assert.equal(a.skipped.length, 1);
});

test('入れる所：同じ暦の年の順。読めない時期は段の後ろで、ほかの段の札と重ならない左の所', () => {
  const ev = [E('other', '王国暦300年', 'さ'), E('other', '王国暦320年', 'し'), E('other', '王国暦330年', 'す')];
  const put = (t, mate) => T.place(ev, t, ROWS, [], mate).map((x) => x.title).join('');
  assert.equal(put(E('other', '王国暦310年', '新')), 'さ新しす');
  assert.equal(put(E('other', '王国暦290年', '新')), '新さしす');
  assert.equal(put(E('other', '王国暦320年', '新')), 'さし新す');
  assert.equal(put(E('other', 'その後', '新')), 'さしす新');
  assert.equal(put(E('now', '', '新')), 'さ新しす', '空の段の1つ目は、左のほうに出す');
  assert.equal(put(E('now', '2026年', '新'), ev[2]), 'さしす新', '同じ時期にする相手のすぐ後ろ');
  // ほかの段に、時期の書き方が同じ出来事があれば、それとそろう所。なければ、同じ暦の年の順の所
  assert.equal(put(E('now', '王国暦 320年', '新')), 'さし新す');
  assert.equal(put(E('now', '王国暦325年', '新')), 'さし新す');
  assert.equal(put(E('now', '2026年', '新')), 'さ新しす', '別の暦の年とは比べない');
  const mixed = [E('now', '', 'か', { sync: 'z' }), E('other', '王国暦310年', 'さ'), E('other', '王国暦320年', 'し', { sync: 'z' }), E('other', '王国暦330年', 'す')];
  const added = T.place(mixed, E('now', '王国暦330年', '新'), ROWS, []);
  assert.equal(xOf(T.arrange(added, ROWS, []), '新'), xOf(T.arrange(added, ROWS, []), 'す'));
  assert.equal(added.filter((q) => q.row === 'now').map((q) => q.title).join(''), 'か新');
  // 年のない出来事（「その三日後」など）は、前の出来事に付いているとみなす
  const loose = [E('other', '王国暦312年', 'さ'), E('other', 'その三日後', 'し'), E('other', '王国暦330年', 'す')];
  assert.equal(T.place(loose, E('other', '王国暦327年', '新'), ROWS, []).map((q) => q.title).join(''), 'さし新す');
  assert.equal(T.place(loose.slice(0, 2), E('other', '王国暦327年', '新'), ROWS, []).map((q) => q.title).join(''), 'さし新');
  // 続けて足すと、もう片方の段と交互になる（横に長くならない）
  let list = ev;
  for (const n of ['か', 'き', 'く']) list = T.place(list, E('now', '', n), ROWS, []);
  assert.deepEqual(lay(T.arrange(list, ROWS, [])), ['か@1 き@3 く@5', 'さ@0 し@2 す@4']);
  // もう入っている出来事は、入れ直す（2つにならない）
  assert.equal(T.place(ev, ev[0], ROWS, []).length, 3);
});

test('時期を書き直したとき：年の順からずれたとき・書き方が同じ出来事とそろうときだけ動かす。足したばかりなら、ふさわしい所へ', () => {
  const see = (l) => l && T.arrange(l, ROWS, []).periods.map((q) => { const s = q.items.map((m) => m.t.title).join(''); return q.same ? `[${s}]` : s; }).join('');
  /** 出来事 name の時期を書き直したときの、動かした並び（動かさないなら null）と、そのままの並び */
  const after = (name, when, opt) => {
    const o = { さ: E('other', '王国暦300年', 'さ'), か: E('now', '', 'か'), し: E('other', '王国暦320年', 'し'), き: E('now', '', 'き'), す: E('other', '王国暦330年', 'す') };
    if (opt && opt.link) { o.か.sync = 'z'; o.し.sync = 'z'; }
    const ev = T.arrange(Object.values(o), ROWS, []).order;
    o[name].when = when;
    const l = T.settle(ev, o[name], ROWS, [], opt && opt.fresh);
    if (l) assert.deepEqual(new Set(l), new Set(ev));
    return [see(l), see(ev)];
  };
  assert.deepEqual(after('か', 'そのあと'), [null, 'さかしきす'], '読めない時期では動かさない');
  assert.deepEqual(after('か', '2026年'), [null, 'さかしきす'], '比べる相手がいなければ、そのまま');
  assert.deepEqual(after('き', '王国暦320年'), [null, 'さか[きし]す'], '動かさなくても、そろう');
  assert.equal(after('し', '王国暦340年')[0], 'さかきすし', '年の順の所へ');
  assert.deepEqual(after('き', '王国暦300年', { link: true }), ['[きさ][かし]す', 'さ[かし]きす'], '書き方が同じ出来事とそろう所へ');
  assert.equal(after('き', '王国暦300年', { fresh: true })[0], '[きさ]かしす', '足したばかりなら、ほかの札をずらさない所へ');
  assert.equal(after('か', '王国暦340年', { fresh: true })[0], 'さしきすか');
  assert.equal(after('か', '王国暦310年', { fresh: true })[0], null, 'もうふさわしい所にある');
});

test('前へ・後ろへ：1つずつ動く。決まりで順番が決まっているときは、動かさずに相手を返す', () => {
  const ev = [E('now', '', 'か'), E('other', '', 'さ'), E('now', '', 'き'), E('other', '', 'し')];
  const titles = (r) => (r.list ? r.list.map((x) => x.title).join('') : r.stop + (r.by ? ':' + r.by.title : ''));
  assert.equal(titles(T.move(ev, ev[3], -1, ROWS, [])), 'かさしき');
  assert.equal(titles(T.move(ev, ev[0], 1, ROWS, [])), 'さかきし');
  assert.equal(titles(T.move(ev, ev[0], -1, ROWS, [])), 'end');
  assert.equal(titles(T.move(ev, ev[3], 1, ROWS, [])), 'end');
  // 「き」と「し」が同じ時期なら、「し」は「か」より前へは行けるが、「き」の前にある同じ段の「さ」とは入れ替わる
  const linked = [E('now', '', 'か'), E('other', '', 'さ'), E('now', '', 'き', { sync: 'z' }), E('other', '', 'し', { sync: 'z' })];
  const m = T.move(linked, linked[3], -1, ROWS, []);
  assert.equal(titles(m), 'かきしさ');
  assert.equal(titles(T.move(m.list, linked[3], -1, ROWS, [])), 'bound:か', '「か」は「き」より前なので、それより前へは行けない');
  // 年の前後が決まっているとき
  const dated = [E('now', '王国暦310年', 'か'), E('other', '王国暦312年', 'さ')];
  assert.equal(titles(T.move(dated, dated[1], -1, ROWS, [])), 'bound:か');
  // 同じ時期・同じ段の2つは、入れ替えられる
  const twin = [E('now', '王国暦310年', 'か'), E('now', '王国暦310年', 'き'), E('other', '王国暦310年', 'さ')];
  assert.equal(titles(T.move(twin, twin[1], -1, ROWS, [])), 'きかさ');
});

test('「同じ時期」にする：順番が合わなければ動かす。それでも合わなければ、何も変えない', () => {
  const ev = [E('now', '', 'か'), E('now', '', 'き'), E('other', '', 'さ'), E('other', '', 'し')];
  const a = T.link(ev, ev[3], ev[1], ROWS, [], 'k1');
  assert.ok(a && !a.moved && ev[1].sync === 'k1' && ev[3].sync === 'k1');
  // 「し」と「き」が同じ時期のとき、「か」と同じ時期の出来事は「し」より前：「さ」はそのままでよい
  const b = T.link(a.list, ev[2], ev[0], ROWS, [], 'k2');
  assert.ok(b && !b.moved);
  assert.deepEqual(T.arrange(b.list, ROWS, []).periods.map((q) => q.items.map((m) => m.t.title).join('')), ['かさ', 'きし']);
  // 入れ違い：「さ」を「き」に、「し」を「か」に → 順番を入れ替えて、そろえる
  const ev2 = [E('now', '', 'か'), E('now', '', 'き'), E('other', '', 'さ'), E('other', '', 'し')];
  const c = T.link(ev2, ev2[2], ev2[1], ROWS, [], 'k1');
  const d = T.link(c.list, ev2[3], ev2[0], ROWS, [], 'k2');
  assert.ok(d && d.moved);
  assert.deepEqual(T.arrange(d.list, ROWS, []).periods.map((q) => q.items.map((m) => m.t.title).join('')), ['かし', 'きさ']);
  // やめると、印だけが消える（ひとりだけ残った印も消す）
  const e = T.link(d.list, ev2[2], null, ROWS, [], '', 0);
  assert.ok(e && !('sync' in ev2[2]) && !('sync' in ev2[1]) && ev2[0].sync === 'k2' && ev2[3].sync === 'k2');
  assert.equal(e.list.length, 4);
});

test('3つの段：2つ目の相手を選んでも、1つ目の相手とそろったまま。同じ段の相手は、選んだほうに替わる', () => {
  const R3 = [{ id: 'a', name: '現代' }, { id: 'b', name: '異世界' }, { id: 'c', name: '魔界' }];
  const [a1, a2, b1, c1, c2] = [E('a', '', 'a1'), E('a', '', 'a2'), E('b', '', 'b1'), E('c', '', 'c1'), E('c', '', 'c2')];
  let ev = [a1, a2, b1, c1, c2];
  const bands = () => T.arrange(ev, R3, []).periods.filter((q) => q.same).map((q) => q.items.map((m) => m.t.title).join('+')).join(' ');
  const link = (t, mate, k) => { const r = T.link(ev, t, mate, R3, [], 'n' + Math.random().toString(36).slice(2), k); if (r) ev = r.list; return r; };
  link(b1, a1); assert.equal(bands(), 'a1+b1');
  link(b1, c1); assert.equal(bands(), 'a1+b1+c1', '1つ目の相手も残る');
  link(b1, a2); assert.equal(bands(), 'a2+b1+c1', '現代の相手だけが替わる');
  assert.ok(!('sync' in a1));
  link(b1, null, 0); assert.equal(bands(), 'b1+c1', '現代の相手だけを外す');
  assert.ok(!('sync' in a2));
  // 相手にもう仲間がいるときは、その仲間に入る
  link(a1, c2); assert.equal(bands(), 'b1+c1 a1+c2');
  assert.equal(link(b1, a1) && bands(), 'a1+b1+c2');
  assert.ok(!('sync' in c1), 'ひとりになった印は残らない');
  assert.equal(new Set(ev).size, 5);
});

test('時期の順に並べ替え：段ごとに、同じ暦の古い順。読めない出来事は動かさない。段が無ければ、これまでと同じ', () => {
  const ev = [E('other', '王国暦320年', 'し'), E('now', '2026年', 'き'), E('other', 'むかし', '？'), E('other', '王国暦312年', 'さ'), E('now', '2010年', 'か')];
  const s = T.sortByTime(ev, ROWS, []);
  assert.equal(s.list.map((t) => t.title).join(''), 'さか？しき');
  assert.ok(s.dated);
  assert.equal(T.sortByTime(ev, [], []).list.map((t) => t.title).join(''), 'さし？かき');
  assert.equal(T.sortByTime([E('now', '2026年', 'き'), E('other', '王国暦312年', 'さ')], ROWS, []).dated, false);
});

test('前の出来事との間は、同じ段の出来事と比べる', () => {
  const ev = [E('other', '王国暦312年', 'さ'), E('now', '2010年', 'か'), E('other', '王国暦327年 春', 'し'), E('now', '2026年', 'き'), E('other', '三日後', 'す'), E('other', '王国暦320年', 'せ')];
  const gap = (i, rows) => { const g = T.gapBefore(ev, i, rows || ROWS, []); return g && g.text + (g.back ? '!' : ''); };
  assert.deepEqual([0, 1, 2, 3, 4, 5].map((i) => gap(i)), [null, null, '15年後', '16年後', null, '7年前!']);
  assert.equal(gap(2, []), null, '段が無ければ、すぐ前の読める出来事（別の暦）と比べる');
});

test('並べ替えを元に戻しても、あとで足した出来事は残り、消した出来事は戻らない', () => {
  const [a, b, c, d] = ['a', 'b', 'c', 'd'];
  assert.deepEqual(T.restoreOrder([a, b, c], [c, a, d]), [a, c, d]);
});

test('でたらめな年表1500通り：出来事が減らない・札が重ならない・違う時期の札はそろわない・並べ直しても変わらない', () => {
  let seed = 20261222;
  const rnd = (n) => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor((seed / 2147483648) * n); };
  const WHEN = ['', '三日後', '第3話', '事故の日', () => `王国暦${300 + rnd(8)}年`, () => `王国暦${300 + rnd(8)}年 ${'春夏秋冬'[rnd(4)]}`, () => `${2020 + rnd(6)}年`, () => `${2020 + rnd(6)}年${1 + rnd(12)}月`, () => `${310 + rnd(6)}年`, '3年後', '転生から5年後'];
  for (let round = 0; round < 1500; round++) {
    const rows = Array.from({ length: 1 + rnd(4) }, (_, i) => ({ id: 'r' + i, name: '' }));
    const ev = Array.from({ length: rnd(14) }, (_, i) => {
      const w = WHEN[rnd(WHEN.length)];
      const t = E('r' + rnd(rows.length + 1), typeof w === 'function' ? w() : w, 'e' + i);
      if (rnd(3) === 0) t.sync = 's' + rnd(4);
      return t;
    });
    const a = T.arrange(ev, rows, []);
    const where = `round ${round}: ${JSON.stringify(ev)}`;
    assert.equal(a.order.length, ev.length, where);
    assert.equal(new Set(a.order).size, ev.length, where);
    // 段の中の順番は変わらない
    rows.forEach((_, r) => assert.deepEqual(a.order.filter((t) => T.rowIndex(rows, t) === r), ev.filter((t) => T.rowIndex(rows, t) === r), where));
    const cards = [].concat(...a.periods.map((q, k) => q.items.map((m) => ({ ...m, k, q }))));
    for (const m of cards) {
      assert.ok(m.x >= 0 && m.x + T.CARD <= a.units, where);
      for (const o of cards) {
        if (m === o) continue;
        if (m.r === o.r) assert.ok(Math.abs(m.x - o.x) >= T.CARD, '重なる ' + where);
        if (m.k !== o.k) {
          assert.notEqual(m.x, o.x, '違う時期がそろう ' + where);
          assert.equal(m.x < o.x, m.k < o.k, '左右が順番と合わない ' + where);
          // そろえた時期の帯の中に、ほかの時期の札が入らない
          if (m.q.same) assert.ok(o.x + T.CARD <= m.q.x || o.x >= m.q.x + m.q.w, '帯に重なる ' + where);
        }
      }
    }
    // 並べた順で並べ直しても、同じ並びになる
    assert.deepEqual(lay(T.arrange(a.order, rows, [])), lay(a), 'ゆれる ' + where);
    // 「同じ時期」の印は、そろうか、知らせるか
    const at = new Map(cards.map((m) => [m.t, m.k]));
    const groups = new Map();
    ev.forEach((t) => { if (t.sync && !a.skipped.includes(t)) { if (!groups.has(t.sync)) groups.set(t.sync, new Set()); groups.get(t.sync).add(at.get(t)); } });
    groups.forEach((s) => assert.equal(s.size, 1, 'そろっていない ' + where));
    // 動かす・入れ直す・同じ時期にする：出来事が増えも減りもしない
    if (ev.length) {
      const t = ev[rnd(ev.length)];
      [-1, 1].forEach((d) => { const m = T.move(ev, t, d, rows, []); if (m.list) { assert.deepEqual(new Set(m.list), new Set(ev), where); assert.equal(m.list.length, ev.length, where); } else assert.ok(m.stop, where); });
      const put = T.place(ev, t, rows, []);
      assert.deepEqual(new Set(put), new Set(ev), where);
      // 入れ直しても、ほかの出来事の、段の中の順番は変わらない
      rows.forEach((_, r) => { const only = (l) => l.filter((q) => q !== t && T.rowIndex(rows, q) === r); assert.deepEqual(only(put), only(ev), where); });
      // 段の年の順が正しければ、入れたあとも正しい（「同じ時期」の相手がいるときは、相手とそろえるほうが先）
      const mine = ev.filter((q) => q !== t && T.rowIndex(rows, q) === T.rowIndex(rows, t));
      if (!t.sync && mine.every((q) => T.inOrder(mine, q, rows, []))) assert.ok(T.inOrder(T.arrange(put, rows, []).order, t, rows, []), '年の順がくずれた ' + where);
      const mate = ev[rnd(ev.length)];
      if (mate !== t) {
        const was = JSON.stringify(ev);
        const l = T.link(ev, t, mate, rows, [], 'new');
        if (l) {
          assert.equal(new Set(l.list).size, ev.length, where);
          const z = T.arrange(l.list, rows, []);
          assert.equal(T.periodOf(z, t), T.periodOf(z, mate), where);
          assert.ok(z.skipped.length <= a.skipped.length, 'ほかの「同じ時期」がくずれた ' + where);
          const off = T.link(l.list, t, null, rows, [], '', T.rowIndex(rows, mate));
          assert.ok(off && new Set(off.list).size === ev.length && (!t.sync || t.sync !== mate.sync || T.rowIndex(rows, t) === T.rowIndex(rows, mate)), where);
        } else assert.equal(JSON.stringify(ev), was, '変わってしまった ' + where);
      }
    }
  }
});

test('速さ：1000件・3段でも、すぐ並ぶ', () => {
  const rows = ['a', 'b', 'c'].map((id) => ({ id, name: id }));
  const ev = Array.from({ length: 1000 }, (_, i) => E('abc'[i % 3], i % 4 ? `王国暦${300 + Math.floor(i / 5)}年` : '', 'e' + i, i % 9 === 0 ? { sync: 's' + Math.floor(i / 27) } : null));
  const t0 = process.hrtime.bigint();
  const a = T.arrange(ev, rows, []);
  const ms = Number(process.hrtime.bigint() - t0) / 1e6;
  assert.equal(a.order.length, 1000);
  assert.ok(ms < 1500, `${Math.round(ms)}ms`);
  console.log(`# 1000件の並べ方：${Math.round(ms)}ms`);
});
