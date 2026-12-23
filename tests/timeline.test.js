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
  assert.match(css, /\.tlb-now \{[^}]*background: color-mix\(in srgb, var\(--t\) 66%, var\(--ink\)\); color: var\(--surface\);/);
  Object.entries(surface).forEach(([where, [b, ground]]) => {
    assert.ok(css.includes(`--surface: ${ground};`), where + ' の地の色');
    const ink = /--ink:\s*(#[0-9a-f]{6})/i.exec(css.slice(css.indexOf(`--surface: ${ground};`)))[1];
    const colors = T.TONES.map(([k]) => get(b, 'tone-' + k));
    const part = parseFloat(get(b, 'tile-mix')) / 100;
    colors.forEach((c, i) => {
      const name = `${where}・${T.TONES[i][1]}`;
      assert.ok(ratio(c, mix(c, ground, 0.09)) >= 3, `${name}：線と点 ${ratio(c, mix(c, ground, 0.09)).toFixed(2)}`);
      assert.ok(ratio(get(b, 'tone-on'), mix(c, ground, part)) >= 4.5, `${name}：札の字 ${ratio(get(b, 'tone-on'), mix(c, ground, part)).toFixed(2)}`);
      assert.ok(ratio(ground, mix(c, ink, 0.66)) >= 4.5, `${name}：「今」の字 ${ratio(ground, mix(c, ink, 0.66)).toFixed(2)}`);
      // 長く見ても疲れにくいように、くすませた色だけ（鮮やかさは OKLCH の C。前の赤と青は 0.13〜0.15 だった）
      const [, a, bb] = oklab(lin(c)); assert.ok(Math.hypot(a, bb) <= 0.08, `${name}：鮮やかさ ${Math.hypot(a, bb).toFixed(3)}`);
      if (i) Object.entries(SEE).forEach(([who, m]) => { const d = far(colors[i - 1], c, m); assert.ok(d >= (who === 'ふつう' ? 15 : 8), `${name}と${T.TONES[i - 1][1]}（${who}）：${d.toFixed(1)}`); });
    });
  });
});

// ───── 線は、ものさし（長さ・目もり・札の置き場所） ─────
const MINE = () => [
  E('now', '2010年', '生まれる'), E('now', '2026年4月', '事故', { sync: 's' }), E('now', '2030年', '墓参り'),
  E('other', '王国暦297年', '封印'), E('other', '王国暦312年 春', '転生', { sync: 's' }), E('other', '王国暦327年 秋', '弟子入り'), E('other', '王国暦330年', 'ゆるむ'), E('other', '3日後', '名前なし'),
];
/** 年表を、線の上に置く。at(題) … 丸の場所（px） */
const ruled = (ev, rows, z, opt) => {
  const a = T.arrange(ev, rows, []); const ax = T.axis(a, rows); const pos = T.lay(ax, z, opt); const x = (t) => pos.xs[xOf(a, t)];
  return { a, ax, pos, x, len: (p, q) => x(q) - x(p), ticks: (r, more) => T.ticksOf(ax, pos, r, [-(more || 0), pos.end + (more || 0)], -(more || 0) - 1, pos.end + (more || 0) + 1) };
};

test('線の長さが、時間の長さ：16年は15年より、ちょうど1年分だけ長い。大きさを変えても、暦の違う段どうしでも、同じ', () => {
  const ev = [E('now', '2010年', 'あ'), E('now', '2026年', 'い', { sync: 's' }), E('other', '王国暦297年', 'か'), E('other', '王国暦312年', 'き', { sync: 's' }), E('other', '王国暦330年', 'く'), E('other', '王国暦341年', 'け')];
  [[96, 1], [164, 1.35]].forEach(([unit, wide]) => [1, 1.25, 2, 3].forEach((z) => {
    const q = ruled(ev, ROWS, z, { unit, wide }); const { u } = q.pos; const say = `${unit}px・${z}倍`;
    assert.ok(u > 3, say + `：1年 ${u}`);
    [[q.len('あ', 'い'), 16], [q.len('か', 'き'), 15], [q.len('き', 'く'), 18], [q.len('く', 'け'), 11]].forEach(([px, y]) => assert.ok(Math.abs(px - y * u) < 1e-6, `${say}：${y}年は ${px}px`));
    assert.ok(Math.abs(q.len('あ', 'い') - q.len('か', 'き') - u) < 1e-6, say + '：16年と15年の差は、1年分');
    assert.deepEqual(q.pos.cuts, []);
  }));
  // もっと小さくして、1年が 6px より短くなると、違う段の丸を 6px ずつずらすので、そこだけ少し長くなる。それでも、長いほうが長く見える
  const s0 = ruled(ev, ROWS, 0.7, { unit: 96 }); assert.ok(s0.len('か', 'き') === 15 * s0.pos.u && s0.len('あ', 'い') > s0.len('か', 'き') + s0.pos.u - 1e-6 && s0.len('あ', 'い') <= 16 * s0.pos.u + T.LINE.cross && s0.len('き', 'く') > s0.len('あ', 'い'));
  // よくある間が札1枚分くらい、いちばん長い間でも札2枚と少しまで
  const q = ruled(ev, ROWS, 1, { unit: 96 }); assert.ok(q.len('あ', 'い') >= 80 && q.len('あ', 'い') <= 96 * T.LINE.long + 1e-6, String(q.len('あ', 'い')));
});

test('近い間：「3日後」は、丸がとなりに並ぶほど近い。長い間ほど広く、丸はどれも重ならない', () => {
  const days = [1, 3, 7, 30, 90, 365, 3 * 365, 10 * 365, 100 * 365].map((d) => T.least(d / 365));
  days.forEach((v, k) => { if (k > 1) assert.ok(v > days[k - 1], '長い間ほど広い ' + days.join()); });
  assert.ok(days[0] === T.LINE.dot && days[1] === T.LINE.dot && days[8] <= 34 && T.least(null) > T.LINE.dot);
  const q = ruled(MINE(), ROWS, 1, { unit: 96 });
  assert.ok(Math.abs(q.len('ゆるむ', '名前なし') - T.LINE.dot) < 0.5, `3日後は ${q.len('ゆるむ', '名前なし')}px`);
  assert.ok(q.len('ゆるむ', '名前なし') < q.len('封印', '転生') / 4, '15年の4分の1より短い');
  assert.ok(q.len('弟子入り', 'ゆるむ') > q.len('ゆるむ', '名前なし') + 5 && q.len('弟子入り', 'ゆるむ') < q.len('封印', '転生') / 3, '2年と少しは、3日より長く、15年よりずっと短い');
  // 日の単位の年表では、3日・7日・14日が、そのままの割合で並ぶ
  const d = ruled([E('now', '2026年4月1日', 'あ'), E('now', '2026年4月8日', 'い'), E('now', '2026年4月22日', 'う'), E('now', '2026年4月25日', 'え')], [ROWS[0]], 2, { unit: 96 });
  assert.ok(Math.abs(d.len('い', 'う') / d.len('あ', 'い') - 2) < 1e-6 && Math.abs(d.len('あ', 'い') / d.len('う', 'え') - 7 / 3) < 1e-6, [d.len('あ', 'い'), d.len('い', 'う'), d.len('う', 'え')].join());
});

/** 線の上に置く前に、間の言葉を収めた丸の幅を入れる。w(間) … その間の、字を収めた丸の幅 */
const beaded = (ev, rows, z, opt, w) => {
  const a = T.arrange(ev, rows, []); const ax = T.axis(a, rows); ax.hops.forEach((o) => { o.bead = w(o); });
  const pos = T.lay(ax, z, opt); const x = (t) => pos.xs[xOf(a, t)]; const on = (t) => pos.beads[ax.hops.findIndex((o) => o.to === xOf(a, t) && ax.cols[o.to].q != null && a.periods.some((q) => q.items.some((m) => m.t.title === t && m.r === o.r)))];
  return { a, ax, pos, x, len: (p, q) => x(q) - x(p), on };
};

test('すぐあとの出来事：「3日後」の字を収めた大きな丸は、前の丸のすぐとなり。年の間と、小さく見ているときは、ふつうの丸', () => {
  const ev = MINE().concat([E('other', '10日後', 'う'), E('other', '5年後', 'え'), E('other', '翌日', 'お')]); const gap = T.LINE.bead;
  [[96, 1, 34], [164, 1.35, 38]].forEach(([unit, wide, w]) => [1, 1.5, T.ZOOM.start, 6].forEach((z) => {
    const q = beaded(ev, ROWS, z, { unit, wide }, () => w); const say = `${unit}px・${z}倍`;
    assert.deepEqual(['転生', '弟子入り', 'ゆるむ', '名前なし', 'う', 'え', 'お'].map(q.on), [0, 0, 0, w, w, 0, w], say);
    const [d3, d10, d1] = [q.len('ゆるむ', '名前なし'), q.len('名前なし', 'う'), q.len('え', 'お')];
    assert.ok(d3 >= T.LINE.ball + gap + w / 2 - 1e-9 && d3 <= T.LINE.ball + gap + w / 2 + 12 && d10 >= w + gap - 1e-9 && d10 <= w + gap + 12 && Math.abs(d1 - d3) < 12, `${say}：すぐとなり ${[d3, d10, d1]}`);
    assert.ok(q.len('う', 'え') >= Math.max(5 * q.pos.u, w / 2 + gap + T.LINE.ball) - 1e-6, say + '：「5年後」は、5年分'); assert.equal(q.pos.end, q.x('お') + w / 2 - T.LINE.ball, '右の端は、大きな丸の分も');
    const plain = ruled(ev, ROWS, z, { unit, wide }); assert.ok(Math.abs(plain.pos.u - q.pos.u) < 1e-9 && Math.abs(plain.len('封印', '転生') - q.len('封印', '転生')) < 1e-6, say + '：年の長さは、変わらない');
  }));
  const s = beaded(ev, ROWS, 0.9, { unit: 96 }, () => 34); const t = ruled(ev, ROWS, 0.9, { unit: 96 }); assert.deepEqual([s.pos.beads.some(Boolean), s.pos.xs], [false, t.pos.xs], '小さく見ているときは、これまでと同じ');
  // 本当の長さで置いても離れているときは、丸に収めない（日の単位の年表では、矢印の上に書く）
  const day = [E('now', '2026年4月1日', 'か'), E('now', '2026年4月8日', 'き'), E('now', '2026年4月22日', 'く')]; assert.deepEqual(beaded(day, [ROWS[0]], 2, { unit: 96 }, () => 34).pos.beads, [0, 0]);
  // 目もりは、丸を大きくしても、年の長さに合ったまま（大きな丸の間は、目もりの細かさを決めるのに使わない）
  const far = [ROWS[0], Object.assign({}, ROWS[1], { pace: P(1, 'd', 1, 'y') })]; const e2 = [E('now', '2011年', 'さ'), E('now', '2026年7月20日', 'し', { sync: 's' }), E('other', '王国暦305年', 'す'), E('other', '王国暦312年', 'せ', { sync: 's' }), E('other', '3日後', 'そ')];
  const p0 = beaded(e2, far, T.ZOOM.start, { unit: 96 }, () => 34); const t0 = T.ticksOf(p0.ax, p0.pos, 1, [0, p0.pos.end], 0, p0.pos.end); assert.ok(p0.on('そ') === 34 && /年/.test(t0.name) && t0.list.length < 60, JSON.stringify([t0.name, t0.list.length]));
});

test('飛びぬけて長い間：途中を切って短くし、切った所が分かる。ほかの間の長さは、そのまま比べられる', () => {
  const ev = MINE().concat([E('other', '王国暦1130年', '八百年のあと')]);
  const [q, was] = [ruled(ev, ROWS, 1, { unit: 96 }), ruled(MINE(), ROWS, 1, { unit: 96 })];
  assert.equal(q.pos.cuts.length, 1);
  const c = q.pos.cuts[0]; assert.ok(c.x > q.x('名前なし') && c.x < q.x('八百年のあと'));
  assert.ok(q.len('名前なし', '八百年のあと') > q.len('生まれる', '事故') && q.len('名前なし', '八百年のあと') < 2.2 * q.len('生まれる', '事故'), `800年は ${q.len('名前なし', '八百年のあと')}px`);
  assert.ok(Math.abs(q.pos.u - was.pos.u) < 1e-6, '1年の長さは、800年の間があっても変わらない');
  // 切った所には、目もりを付けない（長さが、時間の長さでないので）
  const t = q.ticks(1); assert.ok(t.list.length > 20 && !t.list.some((o) => o.x > q.x('名前なし') + 1 && o.x < q.x('八百年のあと') - 1));
  // 2つしかない段でも、飛びぬけた間が1つだけなら、それを札2枚と少しに収める（切らない）
  const two = ruled([E('now', '1年', 'あ'), E('now', '2000年', 'い')], [ROWS[0]], 1, { unit: 96 }); assert.ok(two.pos.end <= 96 * T.LINE.long + 1e-6 && !two.pos.cuts.length);
});

test('目もり：2つの出来事の間の目もりの数が、年の数になる。年の数は、切りのよい所に書く', () => {
  const ev = [E('now', '2010年', 'あ'), E('now', '2026年', 'い', { sync: 's' }), E('now', '2046年', 'う'), E('other', '王国暦297年', 'か'), E('other', '王国暦312年', 'き', { sync: 's' }), E('other', '王国暦330年', 'く')];
  [1, 1.25, 2, 3].forEach((z) => {
    const q = ruled(ev, ROWS, z, { unit: 96 });
    [[0, 'あ', 'い', 16], [0, 'い', 'う', 20], [1, 'か', 'き', 15], [1, 'き', 'く', 18]].forEach(([r, from, to, years]) => {
      const t = q.ticks(r); assert.equal(t.name, '1年');
      const between = t.list.filter((o) => o.x > q.x(from) + 0.1 && o.x < q.x(to) - 0.1);
      assert.equal(between.length + 1, years, `${z}倍：${from}から${to}まで`);
      const gaps = [q.x(from), ...between.map((o) => o.x), q.x(to)].map((v, k, l) => (k ? v - l[k - 1] : 0)).slice(1);
      assert.ok(Math.max(...gaps) - Math.min(...gaps) <= 1 && Math.min(...gaps) >= 3, '目もりの間は、どこもほぼ同じ（違う段の丸を 6px 離すための、1px までの差）' + gaps.map((v) => v.toFixed(2)).join());
    });
    const big = q.ticks(1).list.filter((o) => o.big); assert.ok(big.length && big.every((o) => /^\d+年$/.test(o.text)), JSON.stringify(big));
    // 書いてある数は、本当にその年の所にある
    big.forEach((o) => { const y = parseInt(o.text, 10); const want = y <= 312 ? q.x('か') + (y - 297) * (q.len('か', 'き') / 15) : y <= 330 ? q.x('き') + (y - 312) * (q.len('き', 'く') / 18) : q.x('く') + (y - 330) * ((q.x('う') - q.x('く')) / 2); assert.ok(Math.abs(o.x - want) < 1e-6, `${o.text} は ${o.x}（正しくは ${want}）`); });
  });
  // 丸が重ならないように広げた所でも、数は合う（3年の間に2本）
  const w3 = ruled([E('now', '2010年', 'あ'), E('now', '2026年', 'い'), E('now', '2029年', 'う')], [ROWS[0]], 1, { unit: 96 }); assert.ok(w3.len('い', 'う') > 3 * w3.pos.u + 5 && w3.ticks(0).list.filter((o) => o.x > w3.x('い') + 0.1 && o.x < w3.x('う') - 0.1).length === 2);
  // 小さくすると、目もりは5年・10年ごとに。くっつきすぎない
  const names = [0.7, 0.5, 0.3, 0.15].map((z) => { const q = ruled(ev, ROWS, z, { unit: 96 }); const t = q.ticks(0, 40); const xs = t.list.map((o) => o.x); xs.forEach((v, k) => { if (k) assert.ok(v - xs[k - 1] >= 3 - 1e-9, `${z}倍：${v - xs[k - 1]}`); }); return t.name; });
  assert.deepEqual(names, ['5年', '5年', '5年', '10年']);
  // 日の単位の年表では、1日ごと・月の初めに「5月1日」
  const d = ruled([E('now', '2026年4月20日', 'あ'), E('now', '2026年4月28日', 'い'), E('now', '2026年5月6日', 'う')], [ROWS[0]], 1, { unit: 96 }).ticks(0);
  assert.ok(d.name === '1日' && d.list.length === 16 && d.list.filter((o) => o.big).some((o) => o.text === '5月1日'), JSON.stringify([d.name, d.list.length, d.list.filter((o) => o.big)]));
  // 年の書いてある出来事がない段・いつか分からない所には、付けない
  const no = ruled([E('now', '', 'あ'), E('now', 'そのあと', 'い'), E('other', '王国暦1年', 'か')], ROWS, 1, { unit: 96 }); assert.equal(no.ticks(0), null);
  const half = ruled([E('now', '2010年', 'あ'), E('now', '2020年', 'い'), E('now', 'いつか', 'う')], [ROWS[0]], 1, { unit: 96 }); assert.ok(half.ticks(0, 30).list.every((o) => o.x <= half.x('い') + 0.1), 'いつか分からない出来事の手前まで');
});

test('全体が入る大きさ：入るときは必ず入り、その中でいちばん大きい。入りきらないときは、いちばん小さい大きさ', () => {
  for (let n = 1; n <= 40; n += 3) for (const room of [180, 244, 480, 900]) {
    const ev = Array.from({ length: n }, (_, k) => E(k % 2 ? 'now' : 'other', k % 7 === 6 ? '3日後' : `${100 + k * 3 + (k % 5) * 2}年`, '出' + k));
    const ax = T.axis(T.arrange(ev, ROWS, []), ROWS); const opt = { unit: 96 }; const z = T.fitZoom(ax, room, opt, T.ZOOM.min, T.ZOOM.max); const end = T.lay(ax, z, opt).end;
    assert.ok(z >= T.ZOOM.min && z <= T.ZOOM.max && (end <= room + 1e-6 || z === T.ZOOM.min), `${n}件・${room}px：${z}倍で ${end}px`);
    if (z > T.ZOOM.min && z < T.ZOOM.max) assert.ok(T.lay(ax, z * 1.03, opt).end > room - 0.5, `${n}件・${room}px：もっと大きくできる`);
  }
});

test('札の置き場所：重ならない・はみ出さない・丸から離れすぎない。入りきらないときは、惜しくないものから隠す（300通りを、総当たりと比べる）', () => {
  let seed = 11; const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  const packed = (list, on, { gap, lo, hi }) => { let e = lo - gap; for (let k = 0; k < list.length; k++) { if (!(on >> k & 1)) continue; const o = list[k]; const c = Math.max(e + gap + o.w / 2, o.x - o.lim); if (c > Math.min(o.x + o.lim, hi - o.w / 2) + 1e-9) return false; e = c + o.w / 2; } return true; };
  let hidden = 0;
  for (let k = 0; k < 300; k++) {
    const n = 1 + Math.floor(rnd() * 9); const opt = { gap: 4, lo: -20, hi: 300 }; let x = 0;
    const list = Array.from({ length: n }, () => { x += 18 + rnd() * 60; const w = 40 + Math.floor(rnd() * 50); return { x: Math.min(x, 290), w, lim: w / 2 - 6, p: [10, 20, 30, 40, 60, 900][Math.floor(rnd() * 6)] }; });
    const at = T.seats(list, opt); assert.equal(at.length, n);
    const on = list.map((o, i) => Object.assign({ c: at[i] }, o)).filter((o) => o.c != null);
    on.forEach((o, i) => {
      assert.ok(o.c - o.w / 2 >= opt.lo - 1e-6 && o.c + o.w / 2 <= opt.hi + 1e-6, '置ける範囲の中'); assert.ok(Math.abs(o.c - o.x) <= o.lim + 1e-6, '丸から離れすぎない');
      if (i) assert.ok(o.c - o.w / 2 - (on[i - 1].c + on[i - 1].w / 2) >= opt.gap - 1e-6, '重ならない');
    });
    const lost = list.reduce((s0, o, i) => s0 + (at[i] == null ? o.p : 0), 0); let best = Infinity;
    for (let m = 0; m < 1 << n; m++) { if (!packed(list, m, opt)) continue; let v = 0; for (let i = 0; i < n; i++) if (!(m >> i & 1)) v += list[i].p; best = Math.min(best, v); }
    assert.equal(lost, best, `隠すのは、惜しくないものだけ：${JSON.stringify(list)}`); hidden += lost > 0;
  }
  assert.ok(hidden > 60, '隠さないといけない場面も、たくさん試している ' + hidden);
  assert.deepEqual(T.seats([], { gap: 4, lo: 0, hi: 100 }), []);
  assert.deepEqual(T.seats([{ x: 50, w: 40, lim: 20, p: 1 }], { gap: 4, lo: 0, hi: 100 }), [50], '空いていれば、丸の真下');
});

test('日付のない時期：「その三日後」「翌日」「3年後」は、すぐ前の出来事から数える。数えられないものは、分からないまま', () => {
  const by = (s0) => { const y = T.laterBy(s0); return y == null ? null : +(y * 365).toFixed(3); };
  assert.deepEqual(['三日後', '第3話の十日後', '数日後', '半月後', '3週間後', '２時間後', '三十分後', 'その夜', '翌日', '翌週', '翌月', '3日ほどあと', '3年後', '翌年'].map(by), [3, 10, 5, 15.208, 21, 0.083, 0.021, 1, 1, 7, 30.417, 3, 1095, 365]);
  assert.deepEqual(['', null, '三日前', '後日', '不明', '第3話', '王国暦312年', 'しばらくして'].map(by), Array(8).fill(null));
  assert.deepEqual(['3日後', 'その三日後', 'それから2年後', '翌朝', 'さらに半年後', '第3話の三日後', '転生から3年後', '王国暦312年', ''].map(T.laterText), ['3日後', '三日後', '2年後', '翌朝', '半年後', '', '', '', ''], '矢印の上に、書いた言葉のまま出せるもの');
  const times = (ev, rows) => { const a = T.arrange(ev, rows || ROWS, []); return ev.map((t) => { const o = a.times[xOf(a, t.title)]; return o && [Math.round(o.t * 365), o.soft]; }); };
  const d0 = 2026 * 365; const [p, q, r, w] = times([E('now', '2026年1月1日', 'あ'), E('now', '3日後', 'い'), E('now', 'その一週間後', 'う'), E('now', 'しばらくして', 'え')]);
  assert.deepEqual([p, q, r, w], [[d0, false], [d0 + 3, true], [d0 + 10, true], null]);
  // 次の、年の書いてある出来事は、追いこさない
  const late = ruled([E('now', '2026年1月1日', 'あ'), E('now', '3年後', 'い'), E('now', '2027年1月1日', 'う')], [ROWS[0]], 1, { unit: 96 }); assert.ok(late.x('あ') < late.x('い') && late.x('い') < late.x('う'));
  // 進み方の違う段では、その段の時間で数える（異世界の「3年後」は、現代の3日後）
  const paced = [ROWS[0], Object.assign({}, ROWS[1], { pace: { base: 1, baseUnit: 'd', own: 1, ownUnit: 'y' } })];
  const s = times([E('now', '2026年1月1日', 'あ', { sync: 's' }), E('other', '王国暦312年', 'か', { sync: 's' }), E('other', '3年後', 'き')], paced); assert.deepEqual([s[1], s[2]], [[d0, false], [d0 + 3, true]]);
});

test('「3日後」のような出来事も、ほかの段の出来事と、時間の順に並ぶ（年表300通り。足す順を変えても）', () => {
  // 「2030年」よりあとに、「弟子入りの3日後」（2026年ごろ）が並ばないように
  const one = [E('now', '2026年4月', '事故', { sync: 's' }), E('now', '2030年', '墓参り'), E('other', '王国暦312年 春', '転生', { sync: 's' }), E('other', '3日後', '名前'), E('other', '王国暦327年', '弟子入り')];
  assert.deepEqual(T.arrange(one, ROWS, []).order.map((t) => t.title), ['事故', '転生', '名前', '墓参り', '弟子入り']);
  // 年で決めた順番と食い違うときは、年のほうを守る（3年後の出来事のあとに、2027年と書いてある）
  assert.deepEqual(T.arrange([E('now', '2026年1月1日', 'あ', { sync: 's' }), E('now', '3年後', 'い'), E('now', '2027年1月1日', 'う'), E('other', '王国暦312年', 'か', { sync: 's' }), E('other', '王国暦314年', 'き')], ROWS, []).order.map((t) => t.title), ['あ', 'か', 'い', 'う', 'き']);
  let seed = 7; const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; }; const pick = (l) => l[Math.floor(rnd() * l.length)];
  let pairs = 0;
  for (let n = 0; n < 300; n++) {
    // 本当の時刻（年）を決めて、書き方を作る。2026年1月1日と王国暦312年1月1日が、同じ時期
    const evs = [['now', 0, ''], ['other', 2026 - 312, '王国暦']].map(([row, off, era]) => {
      const list = [2026].concat([2025 - Math.floor(rnd() * 8), 2027 + Math.floor(rnd() * 8), 2036 + Math.floor(rnd() * 8)].filter(() => rnd() < 0.7)).sort((p, q) => p - q); const out = [];
      list.forEach((y) => { out.push(E(row, `${era}${y - off}年1月1日`, '', { u: y, tie: y === 2026 })); let u = y; for (let k = 0; k < 2; k++) if (rnd() < 0.35) { const [text, d] = pick([['3日後', 3 / 365], ['10日後', 10 / 365], ['1か月後', 1 / 12], ['3か月後', 0.25], ['半年後', 0.5]]); u += d; if (u < y + 0.99) out.push(E(row, text, '', { u })); } });
      out.forEach((e, k) => { e.title = row + k; }); return out;
    });
    // 足す順：同じ段の中は、古い順。段どうしは、片方の段から全部・でたらめ
    const q = evs.map((l) => l.slice()); let list = []; const how = n % 3;
    while (q[0].length || q[1].length) {
      const from = !q[0].length ? 1 : !q[1].length ? 0 : how === 2 ? Math.floor(rnd() * 2) : how; const t = q[from].shift(); list = T.place(list.concat([t]), t, ROWS, [], null);
      if (t.tie) { const mate = list.find((x) => x.tie && x !== t); if (mate) { const g = T.link(list, t, mate, ROWS, [], 's'); assert.ok(g, '結べる'); list = g.list; } }
    }
    const a = T.arrange(list, ROWS, []); const at = new Map(); a.periods.forEach((p, i) => p.items.forEach((m) => at.set(m.t, i)));
    evs[0].forEach((e) => evs[1].forEach((f) => { if (Math.abs(e.u - f.u) < 1e-6) return; pairs++; assert.ok((e.u - f.u) * (at.get(e) - at.get(f)) > 0, `${e.when}（${e.u.toFixed(3)}）と ${f.when}（${f.u.toFixed(3)}）の順が逆：${list.map((t) => t.row + ' ' + t.when).join('／')}`); }));
  }
  assert.ok(pairs > 5000, String(pairs));
});

test('でたらめな年表400通りを線の上に置く：左から右の順・丸は重ならない・違う時期の丸はそろわない・目もりは順番どおり', () => {
  let seed = 5; const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; }; const pick = (l) => l[Math.floor(rnd() * l.length)];
  let [cut, ticks, beads] = [0, 0, 0];
  for (let k = 0; k < 400; k++) {
    const rows = [ROWS[0], Object.assign({}, ROWS[1], rnd() < 0.3 ? { pace: pick([{ base: 1, baseUnit: 'd', own: 1, ownUnit: 'y' }, { base: 1, baseUnit: 'y', own: 1, ownUnit: 'd' }, { base: 1, baseUnit: 'd', own: 10, ownUnit: 'd' }]) } : {}), { id: 'third', name: '魔界' }].slice(0, pick([1, 2, 3]));
    const ev = Array.from({ length: 1 + Math.floor(rnd() * 14) }, (_, i) => E(pick(rows).id, pick([`${2000 + Math.floor(rnd() * 60)}年`, `王国暦${Math.floor(rnd() * 400) + 1}年`, `2026年${1 + Math.floor(rnd() * 12)}月${1 + Math.floor(rnd() * 28)}日`, '3日後', '翌日', '2年後', '', 'いつか', `王国暦${1 + Math.floor(rnd() * 3000)}年`]), 'こ' + i, rnd() < 0.25 ? { sync: 's' + Math.floor(rnd() * 3) } : {}));
    const a = T.arrange(ev, rows, []); const ax = T.axis(a, rows); const z = pick([0.15, 0.4, 0.8, 1, 1.7, T.ZOOM.start, 6, T.ZOOM.max]); const opt = pick([{ unit: 96 }, { unit: 164, wide: 1.35 }]); if (k % 2) ax.hops.forEach((o) => { o.bead = 34 + (o.from * 7 + o.r) % 45; }); // 半分は、「3日後」などの字を、いろいろな幅の丸に収める
    const pos = T.lay(ax, z, opt); const say = `${k}：${JSON.stringify(ev.map((t) => [t.row, t.when, t.sync]))}`;
    assert.ok(pos.xs.length === a.units && pos.xs.every((x) => Number.isFinite(x) && x >= 0) && pos.end >= Math.max(...pos.xs, 0) && (pos.beads.some(Boolean) || pos.end === Math.max(...pos.xs, 0)), say);
    // 大きな丸は、同じ段のとなりの丸にも、「同じ時期」の帯（中の丸より 9px 広い）にも、かからない
    const half = new Map(); ax.hops.forEach((o, i) => { if (pos.beads[i]) { beads++; half.set(o.r + '/' + o.to, pos.beads[i] / 2); } }); const rad = (r, c) => half.get(r + '/' + c) || T.LINE.ball; const wide = ax.cols.map((c, i) => Math.max(...c.lanes.map((r) => rad(r, i))));
    ax.hops.forEach((o) => { if (half.has(o.r + '/' + o.from) || half.has(o.r + '/' + o.to)) assert.ok(pos.xs[o.to] - pos.xs[o.from] >= rad(o.r, o.from) + rad(o.r, o.to) + T.LINE.bead - 1e-6, '大きな丸が、となりにかかる ' + say); });
    ax.cols.forEach((c, i) => { if (c.band) ax.cols.forEach((d, j) => { if (d.q !== c.q && (wide[i] > T.LINE.ball || wide[j] > T.LINE.ball)) assert.ok(Math.abs(pos.xs[i] - pos.xs[j]) >= wide[i] + 9 + wide[j] - 1e-6, `大きな丸が、帯にかかる（${i}・${j}）` + say); }); });
    pos.xs.forEach((x, i) => { if (!i) return; const other = ax.cols[i].q !== ax.cols[i - 1].q; assert.ok(x - pos.xs[i - 1] >= (other ? T.LINE.cross : 0) - 1e-9, `${say} ${i}`); if (other && (ax.cols[i].band || ax.cols[i - 1].band)) assert.ok(x - pos.xs[i - 1] >= T.LINE.band - 1e-9, '帯の外の丸は、帯に入らない ' + say); });
    ax.hops.forEach((o) => assert.ok(pos.xs[o.to] - pos.xs[o.from] >= T.LINE.dot - 1e-9, '同じ段の丸は重ならない ' + say));
    // ふつうの段では、線の長さは、いつも時間の長さ以上（近い所は広げる）。途中を切った間は、札2枚と少しまでの、切っていないどの間よりも長い
    const known = ax.hops.filter((o) => ax.plain[o.r] && o.y > 0 && ax.cols[o.from].t != null && ax.cols[o.to].t != null && ax.cols[o.from].g === ax.cols[o.to].g); const cutIn = (o) => pos.cuts.some((c) => c.from < o.to && c.to > o.from); const px = (o) => pos.xs[o.to] - pos.xs[o.from]; const cap = T.LINE.cut * opt.unit * z;
    const open = known.filter((o) => !cutIn(o)); open.forEach((o) => assert.ok(px(o) >= o.y * pos.u - 1e-6, `${o.own}年が ${px(o)}px：${say}`)); const long = Math.max(0, ...open.map(px).filter((v) => v <= cap));
    const one = new Set(ax.cols.filter((c) => c.t != null).map((c) => c.g)).size === 1; // 比べられない暦が混ざっているときは、ほかの暦の切った所が、間に入ることがある
    if (one) known.filter(cutIn).forEach((o) => assert.ok(px(o) > long && px(o) < o.y * pos.u, `切った${o.own}年が ${px(o)}px（切っていない、いちばん長い間 ${long}px）：${say}`));
    cut += pos.cuts.length;
    rows.forEach((_, r) => {
      const ends = [-30, pos.end + 60]; const t = T.ticksOf(ax, pos, r, ends, ends[0], ends[1]); if (!t) return; ticks += t.list.length; const [lo, hi] = T.spanOf(ax, pos, r, ends);
      assert.ok(t.list.length < 2000 && t.list.every((o, i) => o.x >= lo - 1e-6 && o.x <= hi + 1e-6 && (!i || o.x > t.list[i - 1].x) && (!o.big || o.text)), '目もり ' + say);
    });
  }
  assert.ok(cut > 20 && ticks > 5000 && beads > 60, [cut, ticks, beads].join());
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
