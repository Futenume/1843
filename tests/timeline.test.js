// 年表の段の並べ方のテスト（npm test または node --test tests/timeline.test.js）
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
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
  assert.deepEqual(lay(a), ['か@0 き@1 く@3', 'さ@0 し@2']);
  assert.deepEqual([a.periods[0].x, a.periods[0].w, a.periods[0].same], [0, 2, true]);
  assert.equal(a.units, 4);
});

/** 列ごとに、段の出来事か、その段ではいつにあたるか（かっこの中）。[ ] … 同じ時期の列 */
const grid = (ev, rows, months) => {
  const a = T.arrange(ev, rows, months || []);
  return a.periods.map((q) => { const s = rows.map((_, r) => { const own = q.items.filter((m) => m.r === r).map((m) => m.t.title); return own.length ? own.join('・') : `（${(a.here(r, q) || {}).text || ''}）`; }).join('｜'); return q.same ? `[${s}]` : s; });
};
const TENSEI = (pace, tie) => {
  const rows = [ROWS[0], Object.assign({}, ROWS[1], pace ? { pace } : {})];
  const ev = [E('other', '王国暦297年', '魔王'), E('now', '2010年', '誕生'), E('now', '2026年4月', '事故', tie === false ? null : { sync: 's' }), E('other', '王国暦312年 春', '転生', tie === false ? null : { sync: 's' }), E('now', '2030年', '墓参り'), E('other', '王国暦327年 秋', '弟子入り')];
  return [ev, rows];
};
const P = (base, baseUnit, own, ownUnit) => ({ base, baseUnit, own, ownUnit });

test('時間の軸：何も決めていなければ、どの段も同じ速さ。「同じ時期」が1組あれば、暦の違う段も同じ1本の軸に並ぶ', () => {
  assert.deepEqual(grid(...TENSEI()), ['誕生｜（王国暦296年ごろ）', '（2011年ごろ）｜魔王', '[事故｜転生]', '墓参り｜（王国暦316年ごろ）', '（2041年ごろ）｜弟子入り']);
  // 年表に並べた順には、左右されない
  const [ev, rows] = TENSEI();
  assert.deepEqual(grid([1, 0, 3, 2, 5, 4].map((i) => ev[i]), rows), grid(ev, rows));
  // 同じ年・同じ月にあたれば、そろう（2028年＝王国暦314年）
  const near = [E('now', '2026年4月', '事故', { sync: 's' }), E('now', '2028年', 'か'), E('other', '王国暦312年 春', '転生', { sync: 's' }), E('other', '王国暦314年', 'さ')];
  assert.deepEqual(grid(near, rows), ['[事故｜転生]', '[か｜さ]']);
  // 年だけの出来事のとなりでは、「約10か月前」のような、分かるはずのない細かさでは書かない。月まで書いてある出来事のとなりなら、月で
  assert.deepEqual(grid([E('now', '2010年4月', '誕生'), E('now', '2026年4月', '事故', { sync: 's' }), E('now', '2026年10月', '冬休み前'), E('other', '王国暦297年', '魔王'), E('other', '王国暦312年4月', '転生', { sync: 's' })], rows), ['誕生｜（王国暦296年ごろ）', '（2011年ごろ）｜魔王', '[事故｜転生]', '冬休み前｜（王国暦312年10月ごろ）']);
  assert.deepEqual(grid([E('now', '2026年', '事故', { sync: 's' }), E('now', '2026年12月', '年末'), E('other', '王国暦312年', '転生', { sync: 's' })], rows), ['[事故｜転生]', '年末｜（王国暦312年ごろ）']);
  // 片方が年だけなら、年どうしで合わせる
  assert.deepEqual(grid([E('now', '2026年', '事故', { sync: 's' }), E('now', '2027年', 'か'), E('other', '王国暦312年 秋', '転生', { sync: 's' }), E('other', '王国暦313年', 'さ')], rows), ['[事故｜転生]', '[か｜さ]']);
});

test('時間の進み方：現代の1日＝異世界の1年。年の数え方が違うだけの段と、混ざらない', () => {
  assert.deepEqual(grid(...TENSEI(P(1, 'd', 1, 'y'))), ['誕生｜（約5800年前）', '（2026年ごろ）｜魔王', '[事故｜転生]', '（約16日後）｜弟子入り', '墓参り｜（王国暦1682年ごろ）']);
  // 逆：現代の1年＝異世界の1日
  const g = grid(...TENSEI(P(1, 'y', 1, 'd')));
  assert.deepEqual([g[2], g[3]], ['[事故｜転生]', '墓参り｜（約4日後）']);
  // 上の段のほうの速さを変えても、同じこと（もとの段は、変えていない段）
  const [ev, rows] = TENSEI();
  const up = [Object.assign({}, rows[0], { pace: P(1, 'y', 1, 'd') }), rows[1]];
  assert.equal(T.baseRow(up), 1);
  assert.deepEqual(grid(ev, up), grid(...TENSEI(P(1, 'd', 1, 'y'))));
});

test('時間の進み方：「同じ時期」が2組以上あれば、その間は両方に合うように進む。そこから先は、段の進み方で', () => {
  const rows = [{ id: 'a', name: '村' }, { id: 'b', name: '竜宮城', pace: P(1, 'y', 1, 'y') }];
  const ev = [E('a', '478年', '出発', { sync: 'x' }), E('a', '628年', 'まん中'), E('a', '778年', '帰り', { sync: 'y' }), E('b', '竜宮暦1年', '着く', { sync: 'x' }), E('b', '竜宮暦3年', '宴'), E('b', '竜宮暦4年', '帰る', { sync: 'y' })];
  assert.deepEqual(grid(ev, rows), ['[出発｜着く]', 'まん中｜（竜宮暦3年ごろ）', '（678年ごろ）｜宴', '[帰り｜帰る]']);
  assert.deepEqual(T.paceFromTies(T.arrange(ev, rows, []), 1, 0, []), P(100, 'y', 1, 'y'), '300年＝3年と読める');
  assert.equal(T.paceFromTies(T.arrange(TENSEI()[0], ROWS, []), 1, 0, []), null, '1組だけでは、分からない');
  const same = [E('now', '2026年', 'か', { sync: 'x' }), E('now', '2036年', 'き', { sync: 'y' }), E('other', '王国暦312年 秋', 'さ', { sync: 'x' }), E('other', '王国暦321年 春', 'し', { sync: 'y' })];
  assert.equal(T.paceFromTies(T.arrange(same, ROWS, []), 1, 0, []), null, '1割のずれは、書き方の細かさの違いとみなす');
});

test('時間がそろっていない段：「同じ時期」が1組もなければ知らせる。いつにあたるかは、書かない', () => {
  const [ev, rows] = TENSEI(null, false);
  const a = T.arrange(ev, rows, []);
  assert.deepEqual(a.apart, [{ r: 1, to: 0 }]);
  assert.ok(a.periods.every((q) => rows.every((_, r) => q.items.some((m) => m.r === r) || !a.here(r, q))));
  assert.deepEqual(T.arrange(...TENSEI(), []).apart, []);
  // 年の書いていない段・空の段は、知らせない。3段なら、つながっていない段だけ
  const R3 = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
  const lost = (list) => T.arrange(list, R3, []).apart.map((o) => `${o.r}>${o.to}`).join(' ');
  assert.equal(lost([E('a', '2026年', 'か'), E('b', '三日後', 'さ')]), '');
  assert.equal(lost([E('a', '2026年', 'か', { sync: 'x' }), E('b', '王国暦3年', 'さ', { sync: 'x' }), E('c', '魔暦9年', 'た')]), '2>0');
  assert.equal(lost([E('a', '2026年', 'か', { sync: 'x' }), E('b', '王国暦3年', 'さ', { sync: 'x' }), E('b', '王国暦5年', 'し', { sync: 'y' }), E('c', '魔暦9年', 'た', { sync: 'y' })]), '', '真ん中の段を通って、つながる');
  assert.equal(lost([E('a', '2026年', 'か'), E('b', '令和8年', 'さ'), E('c', '平成30年', 'た')]), '', '元号は、西暦と比べられる');
});

test('進み方の決まり：こわれた値は使わない。もとの段が消えたら、残りの段のいちばん上をもとにする', () => {
  [null, 1, {}, P(0, 'd', 1, 'y'), P(-1, 'd', 1, 'y'), P('1', 'd', 1, 'y'), P(1, 'x', 1, 'y'), P(1, 'd', 1, 'constructor'), P(1, 'd', 1e9, 'y'), P(NaN, 'd', 1, 'y')].forEach((pace) => { assert.equal(T.paceOf({ pace }), null, JSON.stringify(pace)); assert.equal(T.speedOf({ pace }), 1); });
  assert.ok(Math.abs(T.speedOf({ pace: P(1, 'd', 1, 'y') }) * 365 - 1) < 1e-9);
  assert.equal(T.speedOf({ pace: P(10, 'y', 1, 'y') }), 10);
  const say = (q) => (q ? `${T.amount(q.base, q.baseUnit)}＝${T.amount(q.own, q.ownUnit)}` : '同じ');
  assert.deepEqual([1, 1.005, 365, 1 / 365, 8760, 100, 10, 0.1, 12, 3650, 37.4, 0, -1, NaN].map((k) => say(T.nicePace(k))), ['同じ', '同じ', '1日＝1年', '1年＝1日', '1時間＝1年', '1年＝100年', '1年＝10年', '10年＝1年', '1か月＝1年', '1日＝10年', '10日＝1年', '同じ', '同じ', '同じ']);
  const left = T.rebase([{ id: 'b', name: '異世界', pace: P(1, 'd', 1, 'y') }, { id: 'c', name: '魔界', pace: P(1, 'd', 1, 'y') }, { id: 'd', name: '天界', pace: P(1, 'd', 100, 'y') }]);
  assert.deepEqual(left.map((r) => say(T.paceOf(r))), ['同じ', '同じ', '1年＝100年']);
  const keep = [{ id: 'a' }, { id: 'b', pace: P(1, 'd', 1, 'y') }];
  assert.equal(T.rebase(keep), keep, 'もとの段があれば、そのまま');
});

test('長さの言葉：年・か月・日・時間・分から、いちばん分かりやすいものを選ぶ', () => {
  assert.deepEqual([16, -16, 5840, 123456, 1.25, 1, 1.99, 0.5, 40 / 365, 15 / 365, 1 / 365, 3 / 8760, 20 / 525600, 0].map(T.spanText), ['16年', '16年', '5800年', '120000年', '1年3か月', '1年', '2年', '6か月', '40日', '15日', '1日', '3時間', '20分', '1分']);
});

test('暦の書き方：月の名前・紀元前・「転生から3年後」も、その段の書き方で出す', () => {
  const months = ['睦月', '如月', '弥生', '卯月', '皐月', '水無月', '文月', '葉月', '長月', '神無月', '霜月', '師走'];
  assert.deepEqual(grid([E('now', '2026年4月', '事故', { sync: 's' }), E('now', '2026年9月', '五か月後'), E('other', '聖暦5年 霜月', '転生', { sync: 's' })], ROWS, months), ['[事故｜転生]', '五か月後｜（聖暦6年 卯月ごろ）']);
  assert.deepEqual(grid([E('now', '2026年', '事故', { sync: 's' }), E('other', '王国暦3000年', '転生', { sync: 's' }), E('other', '王国暦100年', '建国')].sort((a, b) => (a.title === '建国' ? -1 : b.title === '建国' ? 1 : 0)), ROWS), ['（紀元前875年ごろ）｜建国', '[事故｜転生]']);
  assert.deepEqual(grid([E('now', '2026年4月', '事故', { sync: 's' }), E('now', '2030年', '墓参り'), E('other', '転生から0年後', '生まれる', { sync: 's' }), E('other', '転生から15年後', '旅立ち')], ROWS), ['[事故｜生まれる]', '墓参り｜（転生から4年後ごろ）', '（2041年ごろ）｜旅立ち']);
});

// 本当の時刻を先に決めて、段ごとの暦（始まりの年も、進む速さも違う）で日付を書き、1組だけ「同じ時期」にする。並びが、本当の順になること
test('本当の時刻から作った年表600通り：暦と速さが違っても、本当の古い順に並び、いつにあたるかも合う', () => {
  let seed = 7;
  const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  const PACE = [null, null, P(1, 'd', 1, 'y'), P(1, 'y', 1, 'd'), P(1, 'd', 10, 'd'), P(1, 'y', 100, 'y'), P(3, 'y', 1, 'y'), P(1, 'h', 1, 'd')];
  const UNIT = { 年: 1, か月: 1 / 12, 日: 1 / 365, 時間: 1 / 8760, 分: 1 / 525600 };
  const DAYS = [0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334, 365];
  let compared = 0; let read = 0;
  for (let round = 0; round < 600; round++) {
    const rows = [{ id: 'a', name: '現代' }, { id: 'b', name: '異世界' }, { id: 'c', name: '魔界' }].slice(0, 2 + (round % 2));
    rows.slice(1).forEach((r) => { const q = PACE[Math.floor(rnd() * PACE.length)]; if (q) r.pace = q; });
    const speed = rows.map(T.speedOf); const era = ['', '王国暦', '魔暦']; const start = [2000, 5000, 9000]; // 時刻 0（ふつうの段の年で数える）の年
    /** 時刻 t の、その段の日付（月まで） */
    const date = (r, t) => { const u = start[r] + t / speed[r]; const y = Math.floor(u); const d = (u - y) * 365; let m = 1; while (m < 12 && DAYS[m] <= d) m++; return `${era[r]}${y}年${m}月`; };
    const span = Math.min(30, ...speed.map((v) => v * 3000)); // どの段でも、年が 0 より大きい範囲
    const truth = new Map(); const ev = [];
    const t0 = (rnd() - 0.5) * span;
    rows.forEach((r, k) => {
      const ts = Array.from({ length: 1 + Math.floor(rnd() * 5) }, () => (rnd() - 0.5) * 2 * span).concat([t0]).sort((x, y) => x - y);
      ts.forEach((t, i) => { const o = E(r.id, date(k, t), r.id + i, t === t0 ? { sync: 's' } : null); truth.set(o, t); ev.push(o); });
    });
    const a = T.arrange(ev, rows, []);
    const where = () => `round ${round} ${JSON.stringify(rows)} ${JSON.stringify(ev.map((o) => [o.row, o.when, +truth.get(o).toFixed(3)]))} → ${a.order.map((o) => o.title).join(' ')}`;
    assert.deepEqual(a.apart, [], where());
    const col = new Map(); a.periods.forEach((q, k) => q.items.forEach((m) => col.set(m.t, k)));
    ev.forEach((x) => ev.forEach((y) => {
      const [r, s] = [x, y].map((o) => T.rowIndex(rows, o));
      const blur = (speed[r] + speed[s]) * (2 / 12) + 0.02; // 「月まで」で書いた分の、ぼやけ（出来事と「同じ時期」の両方）
      if (r === s || truth.get(y) - truth.get(x) <= blur) return;
      compared++;
      assert.ok(col.get(x) < col.get(y), `${x.title} は ${y.title} より前のはず ${where()}`);
    }));
    a.periods.forEach((q) => rows.forEach((_, r) => {
      if (q.items.some((m) => m.r === r)) return;
      const o = a.here(r, q); assert.ok(o && o.text, where());
      const src = q.items[0]; const t = truth.get(src.t); const real = start[r] + t / speed[r];
      const blur = ((speed[src.r] + speed[r]) * (3 / 12)) / speed[r] + 1.6;
      const abs = /(\d+)年(?:\d+月)?ごろ$/.exec(o.text); const rel = /^約(\d+)(年|か月|日|時間|分)(\d+か月)?(後|前)$/.exec(o.text);
      read++;
      if (abs) assert.ok(!o.from && Math.abs(+abs[1] + 0.5 - real) <= blur, `${o.text} 本当は ${real.toFixed(2)} ${where()}`);
      else if (rel) {
        const long = (+rel[1] * UNIT[rel[2]] + (rel[3] ? parseInt(rel[3], 10) / 12 : 0)) * (rel[4] === '後' ? 1 : -1); const from = truth.get(o.from);
        assert.ok(T.rowIndex(rows, o.from) === r && Math.abs(long - (t - from) / speed[r]) <= blur + Math.abs(long) * 0.06, `${o.text} 本当は ${((t - from) / speed[r]).toFixed(3)}年 ${where()}`);
      } else assert.equal(o.text, 'ほぼ同じころ', where());
    }));
  }
  assert.ok(compared > 5000 && read > 1500, `${compared} ${read}`);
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
  // 年の順の相手が「同じ時期」の列の途中にいて、間に入れないときは、その列の前へ
  const inBand = [E('other', '', 'さ', { sync: 'z' }), E('other', '王国暦320年', 'し', { sync: 'z' }), E('now', '', 'か', { sync: 'z' })];
  assert.deepEqual(lay(T.arrange(T.place(inBand, E('other', '王国暦310年', '新'), ROWS, []), ROWS, [])), ['か@1', '新@0 さ@1 し@2']);
  assert.equal(T.place([E('other', '王国暦312年1月', 'さ')], E('other', '王国暦312年', '新'), ROWS, []).map((q) => q.title).join(''), '新さ', '年だけなら、同じ年の1月より前');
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
  const WHEN = ['', '三日後', '第3話', '事故の日', () => `王国暦${300 + rnd(8)}年`, () => `王国暦${300 + rnd(8)}年 ${'春夏秋冬'[rnd(4)]}`, () => `${2020 + rnd(6)}年`, () => `${2020 + rnd(6)}年${1 + rnd(12)}月`, () => `${310 + rnd(6)}年`, '3年後', '転生から5年後', '令和8年', '紀元前3年'];
  const PACES = [P(1, 'd', 1, 'y'), P(1, 'y', 1, 'd'), P(1, 'h', 1, 'y'), P(2, 'w', 3, 'm'), P(1, 'y', 1, 'y')];
  for (let round = 0; round < 1500; round++) {
    const rows = Array.from({ length: 1 + rnd(4) }, (_, i) => ({ id: 'r' + i, name: '' }));
    if (round % 3 === 0) rows.forEach((r) => { if (rnd(2)) r.pace = PACES[rnd(PACES.length)]; });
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
    // 札のないマスの、いつにあたるか：言葉か null。こわれた数は出ない
    a.periods.forEach((q) => rows.forEach((_, r) => { const o = a.here(r, q); assert.ok(o === null || (o.text && !/NaN|Infinity|undefined|-/.test(o.text) && (!o.from || T.rowIndex(rows, o.from) === r)), (o && o.text) + ' ' + where); }));
    a.apart.forEach((o) => assert.ok(o.r > o.to && rows[o.r], where));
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
      const torn = a.periods.some((q) => new Set(q.items.filter((m) => m.t !== t && m.r === T.rowIndex(rows, t)).map((m) => m.t.when)).size > 1); // 同じ段の、時期の違う出来事が、同じ列にいる（「同じ時期」の付け方がおかしい）
      if (!t.sync && !torn && mine.every((q) => T.inOrder(mine, q, rows, []))) assert.ok(T.inOrder(T.arrange(put, rows, []).order, t, rows, []), '年の順がくずれた ' + where);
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

test('段の色：上から順に決まり、選んだ色は段に付いていく。知らない色や、9段目からでもこわれない', () => {
  const keys = T.TONES.map((t) => t[0]);
  const rows = Array.from({ length: 8 }, (_, i) => ({ id: 'r' + i, name: '段' + i }));
  assert.deepEqual(T.tones(rows), keys, '選んでいなければ、上から順');
  assert.equal(new Set(T.tones(rows)).size, 8, '8段までは、同じ色にならない');
  assert.deepEqual(T.tones([{ name: 'a' }, { name: 'b', tone: 'ai' }, { name: 'c' }]), ['matsu', 'ai', 'fuji'], '選んである色は、ほかの段に使わない');
  assert.deepEqual(T.tones([{ name: 'b', tone: 'beni' }, { name: 'a', tone: 'ai' }]), ['beni', 'ai'], '順番を入れ替えても、色は段に付いていく');
  assert.deepEqual(T.tones([{ name: 'a', tone: 'なぞ' }, { name: 'b', tone: 'なぞ' }]), ['ai', 'matsu']);
  const many = T.tones(rows.concat(rows, [{ name: 'x', tone: 'fuji' }]));
  assert.ok(many.length === 17 && many.every((k) => keys.includes(k)) && many[16] === 'fuji');
  assert.deepEqual(T.tones([]), []);
});

test('段の印：選んでいなければ名前から決め、「なし」を選んだら付けない', () => {
  const m = (name, mark) => T.markOf(Object.assign({ name }, mark === undefined ? {} : { mark }));
  assert.deepEqual(['現代', '現代の日本', '異世界', '魔界', '天界', '過去', '現在', '未来', '主人公', '敵', '人間界'].map((n) => m(n)), ['building', 'building', 'castle', 'flame', 'sun', 'hourglass', 'clock', 'rocket', 'users', 'sword', 'users']);
  assert.equal(m('あいうえお'), '');
  assert.equal(m('魔界', ''), '');
  assert.equal(m('魔界', 'book'), 'book');
  assert.equal(m('魔界', 'なぞ'), 'flame', '知らない印は、名前から決め直す');
  const util = fs.readFileSync(path.join(__dirname, '../js/util.js'), 'utf8');
  T.MARKS.forEach(([id]) => assert.match(util, new RegExp(`\\n    ${id}: '`), id + ' の絵がある'));
});

// 段の色が、どの画面の色でも読めて、となりの段と見分けやすいこと。
// 色の比は WCAG の式（文字 4.5:1、図の線 3:1）。色覚の違う人の見え方は Machado (2010) の表（colour-science の colour に入っている値）でまね、
// 離れ具合は OKLab（Björn Ottosson の式）の距離を 100 倍して測る
test('段の色：くすませた色。札の字は 4.5:1 以上、線と点は 3:1 以上。となりの段とは、色覚が違っても見分けやすい', () => {
  const css = fs.readFileSync(path.join(__dirname, '../css/app.css'), 'utf8');
  const blocks = (css.match(/--tone-ai:.*--tile-mix: \d+%;/g) || []);
  assert.equal(blocks.length, 3, '明るい画面（セピアも同じ）・暗い画面（端末の設定）・暗い画面（この作品の設定）');
  assert.equal(blocks[1], blocks[2], '暗い画面の2つは同じ');
  const get = (b, k) => { const m = b.match(new RegExp(`--${k}:\\s*([^;]+);`)); assert.ok(m, k); return m[1]; };
  const lin = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  const lum = ([r, g, b]) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
  const ratio = (a, b) => { const [x, y] = [lum(lin(a)), lum(lin(b))].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
  const mix = (a, b, k) => '#' + [1, 3, 5].map((i) => Math.round(parseInt(a.slice(i, i + 2), 16) * k + parseInt(b.slice(i, i + 2), 16) * (1 - k)).toString(16).padStart(2, '0')).join('');
  const oklab = ([r, g, b]) => {
    const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b); const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b); const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
    return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
  };
  const SEE = {
    ふつう: [[1, 0, 0], [0, 1, 0], [0, 0, 1]],
    '赤が見えにくい（1型）': [[0.152286, 1.052583, -0.204868], [0.114503, 0.786281, 0.099216], [-0.003882, -0.048116, 1.051998]],
    '緑が見えにくい（2型）': [[0.367322, 0.860646, -0.227968], [0.280085, 0.672501, 0.047413], [-0.01182, 0.04294, 0.968881]],
  };
  const far = (a, b, m) => { const see = (h) => { const c = lin(h); return oklab(m.map((r) => Math.min(1, Math.max(0, r[0] * c[0] + r[1] * c[1] + r[2] * c[2])))); }; const [p, q] = [see(a), see(b)]; return 100 * Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]); };
  const surface = { '明るい画面': [blocks[0], '#fffdf8'], セピア: [blocks[0], '#f6eedc'], '暗い画面': [blocks[1], '#1f1d1b'] };
  Object.entries(surface).forEach(([where, [b, ground]]) => {
    assert.ok(css.includes(`--surface: ${ground};`), where + ' の地の色');
    const colors = T.TONES.map(([k]) => get(b, 'tone-' + k));
    const part = parseFloat(get(b, 'tile-mix')) / 100;
    colors.forEach((c, i) => {
      const name = `${where}・${T.TONES[i][1]}`;
      assert.ok(ratio(c, mix(c, ground, 0.09)) >= 3, `${name}：線と点 ${ratio(c, mix(c, ground, 0.09)).toFixed(2)}`);
      assert.ok(ratio(get(b, 'tone-on'), mix(c, ground, part)) >= 4.5, `${name}：札の字 ${ratio(get(b, 'tone-on'), mix(c, ground, part)).toFixed(2)}`);
      // 長く見ても疲れにくいように、くすませた色だけ（鮮やかさは OKLCH の C。前の赤と青は 0.13〜0.15 だった）
      const [, a, bb] = oklab(lin(c)); assert.ok(Math.hypot(a, bb) <= 0.08, `${name}：鮮やかさ ${Math.hypot(a, bb).toFixed(3)}`);
      if (i) Object.entries(SEE).forEach(([who, m]) => { const d = far(colors[i - 1], c, m); assert.ok(d >= (who === 'ふつう' ? 15 : 8), `${name}と${T.TONES[i - 1][1]}（${who}）：${d.toFixed(1)}`); });
    });
  });
});

test('年表の大きさ：いちばん小さい・大きいときの幅、幅ごとの札の書き方、全体が入る大きさ', () => {
  const { COL } = T;
  assert.deepEqual([T.colWidth(138, 1), T.colWidth(138, 0.01), T.colWidth(138, 99)], [138, COL.min, 138 * COL.max]);
  assert.deepEqual([undefined, null, 'なぞ', -2, NaN].map((z) => T.colWidth(200, z)), [200, 200, 200, 200, 200], 'こわれた値は、ふつうの大きさに');
  [138, 200].forEach((base) => {
    assert.equal(T.colSize(base, base), 'usual', base + 'px は、ふつう');
    assert.deepEqual([COL.min, COL.slim - 1, COL.slim, COL.mid - 1, COL.mid, base * COL.big, base * COL.big + 1, base * COL.max].map((u) => T.colSize(base, u)), ['slim', 'slim', 'mid', 'mid', 'usual', 'usual', 'big', 'big']);
    // 「全体」：どの列の数でも、入るときは必ず入る。ふつうより大きくはしない。間の短い列が混ざっていても同じ
    const total = (u, gaps) => T.colWidths(u, gaps).reduce((a, b) => a + b, 0);
    for (let cols = 1; cols <= 60; cols++) for (const room of [240, 306, 480, 900, 1400]) for (const mix of [() => null, () => 3 / 365, (k) => [null, 1 / 365, 20 / 365, 0.4, 7][k % 5]]) {
      const gaps = Array.from({ length: cols }, (_, k) => mix(k));
      const z = T.fitZoom(base, gaps, room); const u = base * z;
      assert.ok(z <= 1 && u >= COL.min - 1e-9 && (total(u, gaps) <= room + 1e-6 || Math.abs(u - COL.min) < 1e-9), `${base}・${cols}列・${room}px → ${u}`);
      if (total(base, gaps) <= room) assert.equal(z, 1, 'もともと入るなら、ふつうの大きさのまま');
      else if (u >= COL.slim) assert.ok(total(Math.min(base, u * 1.02), gaps) > room, `入る大きさのうち、いちばん大きく：${base}・${cols}列・${room}px → ${u}`);
    }
  });
  assert.ok(T.textEms('16年後') > 3 && T.textEms('16年後') < 3.5 && T.textEms('') === 0);
});

test('短い間：3日後や7日後の列は、年の離れた列より狭い。長いほど広く、1年からはふつうの幅。字が横に書けない幅には、しない', () => {
  const day = 1 / 365; const { COL, CLOSE } = T;
  const w = (y) => T.closeness(y);
  assert.deepEqual([w(null), w(undefined), w(1), w(15), w(NaN)], [1, 1, 1, 1, 1], '分からない間・1年以上は、ふつうの幅');
  assert.deepEqual([w(3 * day), w(day), w(0)], [CLOSE.min, CLOSE.min, CLOSE.min], '3日までは、いちばん狭く');
  const steps = [3, 7, 14, 30, 90, 180, 364].map((d) => w(d * day));
  steps.forEach((v, i) => { if (i) assert.ok(v > steps[i - 1], '長い間ほど広い'); });
  assert.ok(steps[0] <= 0.8 && steps[1] < 0.82 && steps[3] < 0.9 && steps[6] < 1);
  [138, 200].forEach((base) => {
    const [d3, d7, y15] = T.colWidths(base, [3 * day, 7 * day, 15]);
    assert.ok(d3 < d7 && d7 < y15 && y15 === base && d3 >= COL.slim, `${base}px：${d3} ${d7} ${y15}`);
    // どの大きさでも：狭くするのは、字が横に書ける幅（slim）まで。縦書きになるほど小さいときは、全部同じ幅
    for (let u = COL.min; u <= base * COL.max; u += 3) T.colWidths(u, [3 * day, 7 * day, 0.3, null]).forEach((v) => assert.ok(v <= u && v >= Math.min(u, COL.slim) - 0.01, `${u} → ${v}`));
  });
});

test('短い間：同じ段の続いた2つと、となりの列との間から読む。日付のない「その三日後」も読む', () => {
  const gaps = (ev, rows, months) => T.arrange(ev, rows || ROWS, months || []).gaps.map((y) => (y == null ? null : Math.round(y * 365)));
  assert.deepEqual(gaps([E('now', '2026年7月20日', 'あ'), E('now', '2026年7月23日', 'い'), E('now', '2026年7月30日', 'う'), E('now', '2041年', 'え')]).slice(0, 2), [3, 7]);
  // 「7日後」の矢印の間に、異世界の出来事が入っている：またいでいる列は、どれも7日より短い
  const paced = [ROWS[0], Object.assign({}, ROWS[1], { pace: { base: 1, baseUnit: 'd', own: 1, ownUnit: 'y' } })];
  const a = T.arrange([E('now', '2026年7月23日', '捜索', { sync: 's' }), E('other', '王国暦315年', '見習い', { sync: 's' }), E('other', '王国暦319年', '出会う'), E('now', '2026年7月30日', '戻る', { sync: 't' }), E('other', '王国暦322年', '扉', { sync: 't' })], paced, []);
  assert.deepEqual(a.gaps.map((y) => (y == null ? null : Math.round(y * 365))), [4, 3, null], '進み方の違う段は、もとになる段の時間で数える');
  // 年しか書いていない所は、日の単位では近いと分からないので、狭くしない（「2026年」と「2026年4月」）
  assert.ok(gaps([E('now', '2026年', 'あ'), E('now', '2026年4月', 'い')])[0] >= 365);
  assert.deepEqual(gaps([E('now', '2010年', 'あ'), E('now', '2026年', 'い')]), [16 * 365, null]);
  // 日付のない時期
  assert.deepEqual(gaps([E('now', '王国暦312年 春', 'あ'), E('now', 'その三日後', 'い'), E('now', '翌朝', 'う'), E('now', '一週間後', 'え'), E('now', '2か月後', 'お'), E('now', 'しばらくして', 'か')]), [3, 1, 7, 61, null, null]);
  const by = (s) => { const y = T.laterBy(s); return y == null ? null : +(y * 365).toFixed(3); };
  assert.deepEqual(['三日後', '第3話の十日後', '数日後', '半月後', '3週間後', '２時間後', '三十分後', 'その夜', '翌日', '翌週', '翌月', '3日ほどあと'].map(by), [3, 10, 5, 15.208, 21, 0.083, 0.021, 1, 1, 7, 30.417, 3]);
  assert.deepEqual(['', null, '3年後', '三日前', '後日', '不明', '第3話', '王国暦312年', 'しばらくして'].map(by), Array(9).fill(null), '読めない・前に戻る・年の単位は、狭くする理由にしない');
  // 間が分かる列の数は、列の数と同じ。段をまたいでも、暦が比べられなければ、分からないまま
  const b = T.arrange([E('now', '2010年', 'あ'), E('other', '王国暦312年', 'い'), E('now', '', 'う')], ROWS, []);
  assert.ok(b.gaps.length === b.units && b.gaps.every((y) => y === null));
});

test('「同じ時期」の帯の色：ふちは地と帯の両方から 3:1 以上、見出しの字と、帯の上のうすい字は 4.5:1 以上', () => {
  const css = fs.readFileSync(path.join(__dirname, '../css/app.css'), 'utf8');
  const all = (k) => [...css.matchAll(new RegExp(`--${k}:\\s*([^;]+);`, 'g'))].map((m) => m[1]);
  const lin = (c) => c.map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
  const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const lum = (c) => { const [r, g, b] = lin(c); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
  const over = (rgba, ground) => { const m = rgba.match(/[\d.]+/g).map(Number); return ground.map((g, i) => m[i] * m[3] + g * (1 - m[3])); };
  const [line, fill, pill] = ['same', 'same-fill', 'same-pill'].map(all);
  assert.deepEqual([line.length, fill.length, pill.length], [4, 4, 4], '明るい・暗い2つ・セピア');
  assert.deepEqual([line[1], fill[1], pill[1]], [line[2], fill[2], pill[2]], '暗い画面の2つは同じ');
  const ink = all('same-ink');
  [['明るい画面', 0, '#fffdf8', '#5a5248', ink[0]], ['暗い画面', 1, '#1f1d1b', '#c3bbaf', ink[1]], ['セピア', 3, '#f6eedc', '#625240', ink[0]]].forEach(([where, i, ground, ink2, on]) => {
    assert.ok(css.includes(`--surface: ${ground};`) && css.includes(`--ink-2: ${ink2};`), where);
    const band = over(fill[i], hex(ground));
    assert.ok(ratio(hex(line[i]), hex(ground)) >= 3 && ratio(hex(line[i]), band) >= 3, `${where}：ふち ${ratio(hex(line[i]), band).toFixed(2)}`);
    assert.ok(ratio(hex(on), hex(pill[i])) >= 4.5, where + '：見出し');
    assert.ok(ratio(hex(ink2), band) >= 4.5, where + '：帯の上のうすい字');
  });
});
