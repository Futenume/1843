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
const LOOK = (() => {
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
  return { lin, ratio, mix, oklab, SEE, far };
})();
test('段の色：くすませた色。札の字は 4.5:1 以上、線と点は 3:1 以上。となりの段とは、色覚が違っても見分けやすい', () => {
  const css = fs.readFileSync(path.join(__dirname, '../css/app.css'), 'utf8');
  const blocks = (css.match(/--tone-ai:.*--tile-mix: \d+%;/g) || []);
  assert.equal(blocks.length, 3, '明るい画面（セピアも同じ）・暗い画面（端末の設定）・暗い画面（この作品の設定）');
  assert.equal(blocks[1], blocks[2], '暗い画面の2つは同じ');
  const get = (b, k) => { const m = b.match(new RegExp(`--${k}:\\s*([^;]+);`)); assert.ok(m, k); return m[1]; };
  const { lin, ratio, mix, oklab, SEE, far } = LOOK;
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
  const ev = [E('now', '2010年', 'あ'), E('now', '2026年', 'い', { sync: 's' }), E('other', '王国暦302年', 'か'), E('other', '王国暦312年', 'き', { sync: 's' }), E('other', '王国暦327年', 'く'), E('other', '王国暦340年', 'け')];
  const all = (q) => [[q.len('あ', 'い'), 16], [q.len('き', 'く'), 15], [q.len('く', 'け'), 13], [q.len('か', 'き'), 10]];
  [[96, 1], [164, 1.35]].forEach(([unit, wide]) => [1, 1.25, 2, 3].forEach((z) => {
    const q = ruled(ev, ROWS, z, { unit, wide }); const { u } = q.pos; const say = `${unit}px・${z}倍`;
    assert.ok(u > 3, say + `：1年 ${u}`);
    all(q).forEach(([px, y]) => assert.ok(Math.abs(px - y * u) < 1e-6, `${say}：${y}年は ${px}px（1年 ${u}px）`));
    assert.ok(Math.abs(q.len('あ', 'い') - q.len('き', 'く') - u) < 1e-6, say + '：16年と15年の差は、1年分');
    assert.deepEqual(q.pos.cuts, []);
  }));
  // もっと小さくすると、丸が重ならないように、短い間から広がる。それでも、長いほうが長く見える（10年は、「同じ時期」の帯の手前までなので、ふちの分だけ広く、13年と同じくらいになることがある）
  [0.7, 0.5, 0.3, 0.2].forEach((z) => { const q = ruled(ev, ROWS, z, { unit: 96 }); all(q).forEach(([px, y], i, l) => { assert.ok(px >= y * q.pos.u - 1e-6); if (i) assert.ok(px < l[i - 1][0] + (i === 3 ? 5 : 0), `${z}倍：${l.map((o) => o[0].toFixed(1)).join()}`); }); });
  // よくある間が unit くらい、いちばん長い間でも unit の2倍と少しまで
  const q = ruled(ev, ROWS, 1, { unit: 96 }); assert.ok(q.len('あ', 'い') >= 80 && q.len('あ', 'い') <= 96 * T.LINE.long + 1e-6, String(q.len('あ', 'い')));
});

test('近い間：「3日後」は、丸がとなりに並ぶほど近い。長い間ほど広く、丸はどれも重ならない', () => {
  // 1000年おきの年表の中に置くと、1年がとても短いので、近い間は、どれも「丸が重ならない、いちばん短い長さ」に
  const far = [1000, 2000, 3000, 9000, 10000, 11000]; const near = (d, z) => { const l = far.map((y) => E('now', `${y}年1月1日`, 'と' + y)); l.splice(3, 0, E('now', `${d}日後`, 'こ')); return ruled(l, [ROWS[0]], z || 1, { unit: 96 }).len('と3000', 'こ'); };
  const days = [1, 3, 7, 30, 90, 365, 3 * 365, 10 * 365, 100 * 365].map((d) => near(d)); const ball = T.touch(T.LINE.ball);
  days.forEach((v, k) => { if (k > 1) assert.ok(v > days[k - 1], '長い間ほど広い ' + days.join()); });
  assert.ok(days[0] === ball && days[1] === ball && ball > T.LINE.ball && ball < 1.3 * T.LINE.ball && days[8] <= 2 * T.LINE.ball, days.join());
  [1, 0.5, 0.2, 3].forEach((z) => [1, 30, 3650].forEach((d) => assert.ok(near(d, z) >= T.touch(T.ballAt(z, 0, T.LINE.ball)) && near(d, z) > T.ballAt(z, 0, T.LINE.ball) + 1.9, `${z}倍・${d}日`)));
  [1, T.ZOOM.start].forEach((z) => {
    const q = ruled(MINE(), ROWS, z, { unit: 96 }); const d3 = q.len('ゆるむ', '名前なし'); const say = `${z}倍：3日後は ${d3}px`;
    assert.ok(d3 >= ball && d3 < 1.5 * T.LINE.ball && d3 < q.len('封印', '転生') / 3, say);
    assert.ok(q.len('弟子入り', 'ゆるむ') > d3 + 5 && q.len('弟子入り', 'ゆるむ') < q.len('封印', '転生') / 2, say + '。2年と少しは、3日より長く、15年よりずっと短い');
  });
  // 日の単位の年表では、3日・7日・14日が、そのままの割合で並ぶ
  const d = ruled([E('now', '2026年4月1日', 'あ'), E('now', '2026年4月8日', 'い'), E('now', '2026年4月22日', 'う'), E('now', '2026年4月25日', 'え')], [ROWS[0]], 2, { unit: 96 });
  assert.ok(Math.abs(d.len('い', 'う') / d.len('あ', 'い') - 2) < 1e-6 && Math.abs(d.len('あ', 'い') / d.len('う', 'え') - 7 / 3) < 1e-6, [d.len('あ', 'い'), d.len('い', 'う'), d.len('う', 'え')].join());
});

test('丸の大きさは、どの出来事も同じ。小さくしたときだけ、全部の丸がそろって、少しずつ小さくなる（いちばん小さくて3分の2）', () => {
  assert.deepEqual([9, 3, 2, 1].map((z) => T.ballAt(z, 3, 24)), [24, 24, 24, 24], '標準の3分の1までは、同じ大きさ');
  const small = [0.9, 0.7, 0.5, 0.3, 0.2, 0.1, 0.01].map((z) => T.ballAt(z, 3, 24)); small.forEach((v, i) => assert.ok(v <= (i ? small[i - 1] : 24) && v >= 16, small.join())); assert.equal(small[6], 16);
  const ev = MINE().concat([E('other', '10日後', 'う'), E('other', '5年後', 'え'), E('other', '翌日', 'お')]);
  [0.15, 0.4, 1, 3, 9].forEach((z) => { const { pos } = ruled(ev, ROWS, z, { unit: 96 }); assert.ok(typeof pos.ball === 'number' && pos.ball === T.ballAt(z, 0, T.LINE.ball) && pos.end === Math.max(...pos.xs), '大きさは、年表に1つだけ'); });
  // パソコンの、少し大きい丸
  assert.equal(ruled(ev, ROWS, 3, { unit: 164, wide: 1.35, ball: 26 }).pos.ball, 26);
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
      const { u, ball } = q.pos; assert.ok(Math.min(...gaps) >= Math.max(3, u - 1e-6) && Math.max(...gaps) <= Math.max(u, ball / 3) + 1e-6, '目もりの間は、1年分。違う段の丸を離した所だけ、少し長い ' + gaps.map((v) => v.toFixed(2)).join());
    });
    const big = q.ticks(1).list.filter((o) => o.big); assert.ok(big.length && big.every((o) => /^\d+年$/.test(o.text)), JSON.stringify(big));
    // 書いてある数は、本当にその年の所にある
    const at = (t) => { const c = q.ax.cols; let k = 0; while (k < c.length - 2 && c[k + 1].t <= t) k++; return q.pos.xs[k] + ((t - c[k].t) / (c[k + 1].t - c[k].t)) * (q.pos.xs[k + 1] - q.pos.xs[k]); };
    big.forEach((o) => { const want = at(parseInt(o.text, 10) + 2026 - 312); assert.ok(Math.abs(o.x - want) < 1e-6, `${o.text} は ${o.x}（正しくは ${want}）`); });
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
    const ax = T.axis(T.arrange(ev, ROWS, []), ROWS); const opt = { unit: 96 }; const top = 9; const z = T.fitZoom(ax, room, opt, T.ZOOM.min, top); const end = T.lay(ax, z, opt).end;
    assert.ok(z >= T.ZOOM.min && z <= top && (end <= room + 1e-6 || z === T.ZOOM.min), `${n}件・${room}px：${z}倍で ${end}px`);
    if (z > T.ZOOM.min && z < top) assert.ok(T.lay(ax, z * 1.03, opt).end > room - 0.5, `${n}件・${room}px：もっと大きくできる`);
  }
});

test('橋の上の言葉の置き場所：重ならない・はみ出さない・橋から離れすぎない。入りきらないときは、惜しくないものから隠す（300通りを、総当たりと比べる）', () => {
  let seed = 11; const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  const packed = (list, on, { gap, lo, hi }) => { let e = lo - gap; for (let k = 0; k < list.length; k++) { if (!(on >> k & 1)) continue; const o = list[k]; const c = Math.max(e + gap + o.w / 2, o.x - o.lim); if (c > Math.min(o.x + o.lim, hi - o.w / 2) + 1e-9) return false; e = c + o.w / 2; } return true; };
  let hidden = 0;
  for (let k = 0; k < 300; k++) {
    const n = 1 + Math.floor(rnd() * 9); const opt = { gap: 4, lo: -20, hi: 300 }; let x = 0;
    const list = Array.from({ length: n }, () => { x += 18 + rnd() * 60; const w = 40 + Math.floor(rnd() * 50); return { x: Math.min(x, 290), w, lim: w / 2 - 6, p: [10, 20, 30, 40, 60, 900][Math.floor(rnd() * 6)] }; });
    const at = T.seats(list, opt); assert.equal(at.length, n);
    const on = list.map((o, i) => Object.assign({ c: at[i] }, o)).filter((o) => o.c != null);
    on.forEach((o, i) => {
      assert.ok(o.c - o.w / 2 >= opt.lo - 1e-6 && o.c + o.w / 2 <= opt.hi + 1e-6, '置ける範囲の中'); assert.ok(Math.abs(o.c - o.x) <= o.lim + 1e-6, '橋から離れすぎない');
      if (i) assert.ok(o.c - o.w / 2 - (on[i - 1].c + on[i - 1].w / 2) >= opt.gap - 1e-6, '重ならない');
    });
    const lost = list.reduce((s0, o, i) => s0 + (at[i] == null ? o.p : 0), 0); let best = Infinity;
    for (let m = 0; m < 1 << n; m++) { if (!packed(list, m, opt)) continue; let v = 0; for (let i = 0; i < n; i++) if (!(m >> i & 1)) v += list[i].p; best = Math.min(best, v); }
    assert.equal(lost, best, `隠すのは、惜しくないものだけ：${JSON.stringify(list)}`); hidden += lost > 0;
  }
  assert.ok(hidden > 60, '隠さないといけない場面も、たくさん試している ' + hidden);
  assert.deepEqual(T.seats([], { gap: 4, lo: 0, hi: 100 }), []);
  assert.deepEqual(T.seats([{ x: 50, w: 40, lim: 20, p: 1 }], { gap: 4, lo: 0, hi: 100 }), [50], '空いていれば、橋のまん中');
});

test('日付のない時期：「その三日後」「翌日」「3年後」は、すぐ前の出来事から数える。数えられないものは、分からないまま', () => {
  const by = (s0) => { const y = T.laterBy(s0); return y == null ? null : +(y * 365).toFixed(3); };
  assert.deepEqual(['三日後', '第3話の十日後', '数日後', '半月後', '3週間後', '２時間後', '三十分後', 'その夜', '翌日', '翌週', '翌月', '3日ほどあと', '3年後', '翌年'].map(by), [3, 10, 5, 15.208, 21, 0.083, 0.021, 0.4, 1, 7, 30.417, 3, 1095, 365]);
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

// ───── 大きさで変わる見せ方（1週間・1か月にまとまる・1日ずつ） ─────
const OPT = { unit: 96, wide: 1, room: 250 };
/** 大きさを変えられる年表。row … 段の番号、names(row) … その段の出来事の題 */
const scaled = (ev, rows, opt) => { const a = T.arrange(ev, rows, []); const ax = T.axis(a, rows); const title = new Map(); a.periods.forEach((q) => q.items.forEach((m) => title.set(m.r + '|' + m.x, m.t.title))); return { a, ax, S: T.scales(ax, Object.assign({}, OPT, opt)), name: (r, k) => title.get(r + '|' + k) }; };
const day = (m, d) => `2026年${m}月${d}日`;

test('小さくしたとき：近い出来事だけが、1週間・1か月の丸にまとまる。いつかがはっきりしない出来事と、「同じ時期」どうしは、まとめない', () => {
  const how = (ev, level, rows) => { const q = scaled(ev, rows || [ROWS[0]]); const m = T.merged(q.ax, q.ax.seq.map(() => level)); return m ? m.groups.map((g) => [g.kind === 1 ? '週' : '月', g.ks.map((k) => q.name(g.r, k)).join('')].join('')) : null; };
  const A = [E('now', day(4, 9), 'あ'), E('now', '翌日', 'い'), E('now', day(4, 12), 'う'), E('now', day(4, 20), 'え'), E('now', day(6, 1), 'お')];
  assert.deepEqual([how(A, 0), how(A, 1), how(A, 2)], [null, ['週あいう'], ['月あいうえ']]);
  assert.deepEqual(how([E('now', '2026年4月', 'あ'), E('now', '2026年5月', 'い'), E('now', '2026年8月', 'う')], 1), null, '月までしか分からない間は、1週間の丸にしない'); assert.deepEqual(how([E('now', '2026年4月', 'あ'), E('now', '2026年5月', 'い'), E('now', '2026年8月', 'う')], 2), ['月あい']);
  assert.deepEqual(how([E('now', '2026年', 'あ'), E('now', '2026年', 'い')], 2), null, '年しか分からない');
  assert.deepEqual([1, 2].map((v) => how([E('now', day(4, 9), 'あ'), E('now', '数日後', 'い')], v)), [null, ['月あい']]); assert.equal(how([E('now', day(4, 9), 'あ'), E('now', 'しばらくして', 'い'), E('now', '', 'う')], 2), null);
  // 日付が何も書いていなくても、「翌日」「3日後」は、間の長さが分かる
  assert.deepEqual(how([E('now', '', 'あ'), E('now', '翌日', 'い'), E('now', '3日後', 'う'), E('now', '半月後', 'え')], 1), ['週あいう']);
  // 「同じ時期」の帯は、どれも残る。帯の出来事が入った丸は、帯の所に
  const B = [E('now', day(4, 9), 'あ', { sync: 's' }), E('now', day(4, 10), 'い', { sync: 't' }), E('now', day(4, 11), 'う'), E('other', '王国暦312年4月9日', 'か', { sync: 's' }), E('other', '翌日', 'き', { sync: 't' })];
  assert.deepEqual(how(B, 1, ROWS), ['週いう']); const q = scaled(B, ROWS); const g = T.merged(q.ax, [1, 1]).groups[0]; assert.equal(q.name(0, g.k), 'い'); assert.ok(q.ax.cols[g.k].band);
  // 出来事は、どの大きさでも、減らない
  const s = scaled(A.concat([E('now', day(6, 3), 'か')]), [ROWS[0]]); const p = s.S.lay(s.S.low); assert.ok(p.layer.groups.length); const inside = new Set([].concat(...p.layer.groups.map((o) => o.ks))); assert.ok(p.full.length === 6 && [0, 1, 2, 3, 4, 5].every((k) => inside.has(k) || p.layer.ax.cols.some((c, i) => p.layer.at[k] === i)));
});

test('大きくしたとき：1日が丸1つ分になったら、書いていない日にも丸を置く。日付も、「2日後」も、数えたとおり', () => {
  const q = scaled([E('now', day(4, 9), 'あ'), E('now', day(4, 12), 'い'), E('now', day(8, 1), 'う')], [ROWS[0]]); const { S, ax } = q;
  assert.equal(S.lay(S.std).layer.key, '', '標準では、まだ1日ずつにしない'); const p = S.lay(S.dayZoom(0)); const { layer } = p; const text = (o) => (o.date ? `${o.date.m}/${o.date.d}` : '') + (o.n ? `(${o.n})` : '');
  const at = (prev) => layer.days.filter((o) => o.prev === prev).map(text);
  assert.deepEqual(at(0), ['4/10(1)', '4/11(2)'], '間の日は、全部'); assert.deepEqual(at(-1), ['4/1', '4/2', '4/3', '4/4', '4/5', '4/6', '4/7', '4/8'], '最初の出来事の前'); assert.deepEqual(at(2).slice(-1), ['8/9(8)'], '最後の出来事のあと');
  assert.deepEqual(at(1), ['4/13(1)', '4/14(2)', '4/15(3)', '4/16(4)', '4/17(5)', '4/18(6)', '4/19(7)', '4/20(8)', '7/24(103)', '7/25(104)', '7/26(105)', '7/27(106)', '7/28(107)', '7/29(108)', '7/30(109)', '7/31(110)'], '長い間は、両側の8日ずつだけ');
  assert.deepEqual([...layer.num.values()].map((o) => o && `${o.m}/${o.d}`), ['4/9', '4/12', '8/1']); assert.deepEqual([0, 1, 2].map((k) => { const d = T.dateOf(ax, 0, k); return `${d.y}/${d.m}/${d.d}`; }), ['2026/4/9', '2026/4/12', '2026/8/1']);
  // 丸は、日の順に、同じ間で並ぶ
  const xs = layer.days.filter((o) => o.prev === 0).map((o) => p.xs[o.k]); assert.ok(Math.abs(xs[0] - p.full[0] - 48) < 1e-6 && Math.abs(xs[1] - xs[0] - 48) < 1e-6 && Math.abs(p.full[1] - xs[1] - 48) < 1e-6, [p.full[0], ...xs, p.full[1]].join());
  // 日付が分からなくても、「翌日」「3日後」から数えられる
  const r = scaled([E('now', '', 'あ'), E('now', '翌日', 'い'), E('now', '3日後', 'う')], [ROWS[0]]); const w = r.S.lay(r.S.dayZoom(0)).layer; assert.deepEqual(w.days.filter((o) => o.prev === 1).map((o) => [o.n, o.date]), [[1, null], [2, null]]); assert.deepEqual([...w.num.values()], [null, { n: 1 }, { n: 4 }]);
  // 違う段でも、同じ日の丸は、縦にそろう
  const two = scaled([E('now', day(4, 9), 'あ', { sync: 's' }), E('now', day(4, 12), 'い'), E('other', '王国暦312年4月9日', 'か', { sync: 's' }), E('other', '王国暦312年4月12日', 'き'), E('other', '王国暦312年4月14日', 'く')], ROWS); const v = two.S.lay(two.S.dayZoom(0)); const x = (t) => v.full[xOf(two.a, t)];
  assert.ok(Math.abs(x('い') - x('き')) < 1e-6 && Math.abs(x('く') - x('き') - 96) < 1e-6, [x('い'), x('き'), x('く')].join()); const same = (d) => v.layer.days.filter((o) => o.date.m === 4 && o.date.d === d).map((o) => v.xs[o.k]); [10, 11, 13].forEach((d) => assert.ok(same(d).length === 2 && same(d)[0] === same(d)[1], `4月${d}日`));
  // 年しか分からない出来事のまわりには、日付を付けない（いつの日かは、分からないので）
  const y = scaled([E('now', '2026年', 'あ'), E('now', '2027年', 'い')], [ROWS[0]]); assert.ok(y.S.lay(y.S.dayZoom(0)).layer.days.every((o) => !o.date)); assert.equal(T.dateOf(y.ax, 0, 0), null);
});

test('大きさのボタン：「標準」は、まとめも1日ずつもしない。「最小」は全部が入る。「最大」は1日が丸1つ。＋と−は、必ず標準を通る', () => {
  [[MINE(), ROWS], [[E('now', '2026年4月9日', 'あ'), E('now', '翌日', 'い'), E('now', '5日後', 'う'), E('now', '2026年5月20日', 'え')], [ROWS[0]]], [[E('now', '2026年4月9日', 'あ')], [ROWS[0]]], [[E('now', '', 'あ'), E('now', 'いつか', 'い')], [ROWS[0]]], [[], ROWS]].forEach(([ev, rows], i) => [[96, 1, 250], [164, 1.35, 900]].forEach(([unit, wide, room]) => {
    const { S, ax } = scaled(ev, rows, { unit, wide, room }); const say = `例${i}・${room}px`;
    assert.equal(S.lay(S.std).layer.key, '', say); assert.ok(S.low <= S.std && S.high > S.std && S.lay(S.low).end <= room + 1e-6, `${say}：最小で ${S.lay(S.low).end}px`);
    ax.seq.forEach((l, r) => { if (l.length) { const p = S.lay(S.dayZoom(r)); assert.ok(p.layer.ax.days[r] > 0 && Math.abs(S.dayPx(S.dayZoom(r), r) - T.DAY.most) < 1e-6, say); } });
    const go = (from, dir, end) => { const l = [from]; while ((dir > 0 ? l[l.length - 1] < end * 0.9999 : l[l.length - 1] > end * 1.0001) && l.length < 40) l.push(S.next(l[l.length - 1], dir)); return l; };
    const [up, down] = [go(S.low, 1, S.high), go(S.high, -1, S.low)]; [up, down].forEach((l) => assert.ok(l.length < 40 && l.some((z) => Math.abs(z - S.std) < 1e-9), `${say}：${l.map((z) => (z / S.std).toFixed(2)).join()}`));
  }));
  // 最小：40件でも、狭い画面に入る。入りきらないほど多いときは、いちばん小さい大きさ（横に動かして見る）
  const many = (n) => scaled(Array.from({ length: n }, (_, k) => E('now', `${100 + k * 7}年`, 'こ' + k)), [ROWS[0]]).S; { const S = many(40); const end = S.lay(S.low).end; assert.ok(S.low < S.std / 3 && end > OPT.room && end <= S.lay(T.ZOOM.min).end * 1.1 + 1e-6, `40件：最小で ${end}px`); } assert.ok(many(8).lay(many(8).low).end <= OPT.room); assert.ok(many(8).fit && !many(40).fit, '全体が入るかどうかを、返す');
  // 標準より下では、＋ でも − でも、同じ所を通る。1回押すごとに、必ず変わる
  const { S } = scaled(MINE(), ROWS, { unit: 96, wide: 1, room: 250 }); const walk = (from, dir, end) => { const l = [from]; while (Math.abs(l[l.length - 1] / end - 1) > 1e-6 && l.length < 40) l.push(S.next(l[l.length - 1], dir)); return l.map((z) => (z / S.std).toFixed(4)); };
  const [up, down] = [walk(S.low, 1, S.std), walk(S.std, -1, S.low)]; assert.deepEqual(up, down.slice().reverse()); assert.ok(up.length >= 4 && up.every((v, i) => !i || +v > +up[i - 1] * 1.05), up.join());
});

test('横画面：標準の大きさは、縦のときと同じ（見える所だけが広くなる）。「最小」は、広い画面に全部が入る', () => {
  const rnd = random(11); let wider = 0;
  for (let k = 0; k < 60; k++) {
    const { rows, ev } = madeUp(rnd, rnd.pick(['', 'day'])); const how = { unit: 96, wide: 1, ball: 24 }; const [tall, flat] = [{ room: 250 }, { room: 620, base: 250 }].map((o) => scaled(ev, rows, Object.assign({}, how, o)).S);
    assert.equal(flat.std, tall.std); assert.equal(flat.lay(flat.std).end, tall.lay(tall.std).end); assert.ok(flat.low >= tall.low * (1 - 1e-6) && flat.low <= flat.std / 2.9, `${k}：${flat.low} と ${tall.low}`); assert.ok(!flat.fit || flat.lay(flat.low).end <= 620 + 1e-6); if (flat.low > tall.low * 1.01) wider++;
  }
  assert.ok(wider > 5, '広いので、縦ほど縮めなくても入る：' + wider);
  // 画面の幅が、縦のときの幅より狭ければ（横に開いていない）、画面の幅で決める
  assert.equal(scaled(MINE(), ROWS, { unit: 96, wide: 1, room: 250, base: 900 }).S.std, scaled(MINE(), ROWS, { unit: 96, wide: 1, room: 250 }).S.std);
});

test('短い年表でも、「最小」まで小さくすると、近い日の出来事が1つの丸にまとまる。まとめる出来事がなければ、入る大きさで止まる', () => {
  const how = { unit: 96, wide: 1, room: 250 }; const walk = (S, from, dir, end) => { const l = [from]; while (Math.abs(l[l.length - 1] / end - 1) > 1e-6 && l.length < 40) l.push(S.next(l[l.length - 1], dir)); return l; };
  const kinds = (ev, rows) => { const { S } = scaled(ev, rows || [ROWS[0]], how); const down = walk(S, S.std, -1, S.low); const up = walk(S, S.low, 1, S.std); assert.deepEqual(down.map((z) => z.toFixed(6)), up.reverse().map((z) => z.toFixed(6)), '＋でも−でも、同じ所を通る'); assert.ok(down.length <= 10, `標準から最小まで、${down.length - 1}回`); return S.lay(S.low).layer.groups.map((g) => ({ 1: '週', 2: '月' })[g.kind] + g.ks.length).join(); };
  assert.equal(kinds([E('now', day(4, 9), 'あ'), E('now', day(4, 12), 'い'), E('now', day(4, 13), 'う')]), '週3', '4日の間に3つ');
  assert.equal(kinds([E('now', day(4, 1), 'あ'), E('now', day(4, 12), 'い'), E('now', day(4, 25), 'う')]), '月3', '1か月の間に3つ');
  assert.equal(kinds([E('now', '', 'あ'), E('now', '翌日', 'い'), E('now', '3日後', 'う')]), '週3', '日付が分からなくても、「3日後」でまとまる');
  assert.equal(kinds([E('now', day(4, 9), 'あ'), E('now', day(4, 12), 'い'), E('other', '王国暦312年', 'か')], ROWS), '週2', 'ほかの段は、そのまま');
  const { S } = scaled([E('now', '100年', 'あ'), E('now', '107年', 'い'), E('now', '121年', 'う')], [ROWS[0]], how); assert.equal(S.lay(S.low).layer.key, ''); assert.ok(S.low >= S.std / 3.01, 'まとめるものがなければ、標準の3分の1まで');
});

test('時期の分からない出来事：長さに意味がないので、すぐ近くに置く。分かっている間の長さは、変わらない', () => {
  const place = (ev, rows) => { const q = scaled(ev, rows || [ROWS[0]]); const p = q.S.lay(q.S.std); const x = new Map(); q.ax.cols.forEach((c, k) => c.lanes.forEach((r) => x.set(q.name(r, k), p.full[k]))); return (a, b) => x.get(b) - x.get(a); };
  let d = place([E('now', '幼いころ', 'あ'), E('now', 'いつか', 'い'), E('now', '', 'う'), E('now', 'しばらくして', 'え')]); const one = d('あ', 'い');
  assert.ok(one >= 60 && one <= 1.3 * OPT.unit && Math.abs(d('い', 'う') - one) < 0.1 && Math.abs(d('う', 'え') - one) < 0.1, `となりどうしの間 ${one}`);
  d = place([E('now', '2010年', 'あ'), E('now', 'いつか', 'い'), E('now', '2020年', 'う'), E('now', '2030年', 'え'), E('now', '', 'お')]); assert.ok(Math.abs(d('あ', 'う') - d('う', 'え')) < 0.6 && d('あ', 'い') > 0 && d('い', 'う') > 0 && d('え', 'お') <= 1.3 * OPT.unit, '年の間の長さは、中に「いつか」があっても同じ');
});

test('1日ずつの丸：ほかの段に「3日後」のような出来事があっても、どの日も、同じ間で並ぶ', () => {
  const ev = [E('now', day(4, 9), 'あ', { sync: 's' }), E('now', day(4, 11), 'い'), E('now', day(4, 16), 'う'), E('other', '王国暦312年4月9日', 'か', { sync: 's' }), E('other', '3日後', 'き'), E('other', '翌日', 'く')];
  const { S, ax } = scaled(ev, ROWS); const p = S.lay(S.dayZoom(0)); const { layer } = p; const xs = layer.days.filter((o) => o.r === 0).map((o) => p.xs[o.k]).concat([...layer.num.keys()].filter((q) => q[0] === '0').map((q) => p.full[+q.split('|')[1]])).sort((a, b) => a - b);
  assert.ok(xs.length > 20 && xs.every((x, i) => !i || Math.abs(x - xs[i - 1] - T.DAY.most) < 0.01), xs.map((x, i) => (i ? (x - xs[i - 1]).toFixed(1) : '0')).join()); assert.ok(ax.cols.length >= 5);
});

/** でたらめな年表。kind … ''・day（日の単位が多い）・big（60件まで） */
const WORDS = ['3日後', '翌日', '2日後', '10日後', '1週間後', '2週間後', '1か月後', '3か月後', '半年後', '2年後', '数日後', 'その夜', '同じ日', '翌朝', '約3日後', '2時間後'];
const random = (seed) => { const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; }; rnd.pick = (l) => l[Math.floor(rnd() * l.length)]; rnd.int = (a, b) => a + Math.floor(rnd() * (b - a + 1)); return rnd; };
const madeUp = (rnd, kind) => {
  const { pick, int } = rnd; const rows = [ROWS[0], Object.assign({}, ROWS[1], rnd() < 0.3 ? { pace: pick([P(1, 'd', 1, 'y'), P(1, 'y', 1, 'd'), P(1, 'd', 10, 'd')]) } : {}), { id: 'third', name: '魔界' }].slice(0, pick([1, 1, 2, 2, 3]));
  const date = (era, y0, span) => { const y = y0 + int(0, span); const m = int(1, 12); return pick([`${era}${y}年`, `${era}${y}年${m}月`, `${era}${y}年${m}月${int(1, 28)}日`, `${era}${y}年${m}月${int(1, 28)}日`, `${era}${y}年 春`]); };
  const ev = Array.from({ length: 1 + int(0, kind === 'big' ? 60 : 13) }, (_, i) => { const row = pick(rows).id; const [era, y0] = row === 'now' ? ['', 2026] : row === 'other' ? ['王国暦', 312] : ['魔暦', 9000]; const r = rnd(); return E(row, r < 0.35 ? pick(WORDS) : r < 0.4 ? '' : r < 0.45 ? 'いつか' : kind === 'day' || r < 0.7 ? `${era}${y0}年${int(3, 5)}月${int(1, 28)}日` : date(era, y0, pick([0, 1, 5, 40, 600])), 'こ' + i, rnd() < 0.15 ? { sync: 's' + int(0, 2) } : {}); });
  if (rnd() >= 0.7) return { rows, ev };
  let list = []; ev.forEach((t) => { const o = Object.assign({}, t); delete o.sync; list = T.place(list.concat([o]), o, rows, [], null); if (t.sync) o.sync = t.sync; }); return { rows, ev: list };
};

test('でたらめな年表150通りを、いろいろな大きさで：左から右の順・丸は重ならない・帯にかからない・まとまりと1日ずつの丸も、正しい所に。大きさを変えても、指の下は動かない', () => {
  const rnd = random(5); const { pick } = rnd; let [groups, days, cuts, ticks, trips] = [0, 0, 0, 0, 0];
  for (let k = 0; k < 150; k++) {
    const { rows, ev } = madeUp(rnd, pick(['', 'day', 'big'])); const a = T.arrange(ev, rows, []); const ax = T.axis(a, rows); const opt = pick([{ unit: 96, wide: 1, room: 250 }, { unit: 164, wide: 1.35, room: 900, ball: 26 }, { unit: 120, wide: 1.1, room: 560 }]); const S = T.scales(ax, opt); const { std } = S; const say = `${k}：${JSON.stringify([rows.map((r) => r.pace || 0), ev.map((t) => [t.row, t.when, t.sync].filter(Boolean).join(' '))])}`;
    assert.ok(S.low > 0 && S.low <= std && S.high >= 1.3 * std - 1e-9 && (S.lay(S.low).end <= opt.room + 1e-6 || S.lay(S.low).end <= S.lay(T.ZOOM.min).end * 1.1 + 1e-6), '大きさの範囲 ' + say);
    const zs = [S.low, std, S.high, ...S.stops]; for (let i = 0; i < 4; i++) zs.push(S.low * (std / S.low) ** rnd(), std * (S.high / std) ** rnd()); let was = null;
    zs.sort((p, q) => p - q).forEach((z) => {
      const p = S.lay(z); const l = p.layer; const B = p.ball; const at = `${(z / std).toFixed(2)}倍 ${l.key} ${say}`; cuts += p.cuts.length;
      assert.ok(p.full.length === ax.cols.length && p.full.every(Number.isFinite) && p.full.every((x, i) => !i || x >= p.full[i - 1] - 1e-9), '左から右の順 ' + at);
      l.ax.hops.forEach((o) => assert.ok(p.xs[o.to] - p.xs[o.from] >= T.touch(B) - 1e-6 && T.touch(B) > B, '同じ段の丸は、重ならない ' + at));
      l.ax.cols.forEach((c, i) => { if (c.band) l.ax.cols.forEach((d, j) => { if (d.q !== c.q) assert.ok(Math.abs(p.xs[i] - p.xs[j]) >= B + 11 - 1e-6, 'ほかの時期の丸は、「同じ時期」の帯にかからない ' + at); }); });
      if (l.groups.length) {
        groups += l.groups.length; const used = new Set(); assert.ok(z < 0.85 * std, '標準の近くでは、まとめない ' + at);
        l.groups.forEach((g) => { assert.ok(g.ks.length > 1 && g.ks.includes(g.k) && g.days <= (g.kind === 1 ? 7.1 : 31.1), at); g.ks.forEach((c) => { assert.ok(!used.has(g.r + '|' + c)); used.add(g.r + '|' + c); }); });
        // 1週間のまとまりは、必ず1か月のまとまりの中に、丸ごと入る（小さくしていくとき、組み直されない）
        const [w, m] = [1, 2].map((v) => T.merged(ax, rows.map(() => v))); if (w && m) w.groups.forEach((g) => assert.ok(m.groups.some((h) => h.r === g.r && g.ks.every((c) => h.ks.includes(c))), at));
      }
      if (l.key[0] === 'd') { days += l.days.length; assert.ok(z > std, '標準では、1日ずつにしない ' + at); l.days.forEach((d) => assert.ok(p.xs[d.k] != null && (d.prev < 0 || p.xs[d.k] > p.full[d.prev]) && (d.next < 0 || p.xs[d.k] < p.full[d.next]), '書いていない日は、前の出来事と、次の出来事の間 ' + at)); }
      // 広げている指の下の所が、動かない
      for (let i = 0; i < 4; i++) { const x = -60 + rnd() * (p.end + 160); trips++; assert.ok(Math.abs(T.pxOf(ax, p, T.placeAt(ax, p, x)) - x) < 1e-3, `${x}px ${at}`); }
      if (was) { let last = -Infinity; for (let i = 0; i < 10; i++) { const v = T.pxOf(ax, p, T.placeAt(ax, was, (i / 9) * (was.end + 40) - 20)); assert.ok(Number.isFinite(v) && v >= last - 1, '大きさを変えても、前後は入れ替わらない ' + at); last = v; } } was = p;
      rows.forEach((_, r) => {
        const ends = [-30, p.end + 60]; const from = rnd() * p.end; const t = T.ticksOf(l.ax, p, r, ends, from - 400, from + 400); if (!t) return; ticks += t.list.length; const [lo, hi] = T.spanOf(l.ax, p, r, ends);
        assert.ok(t.list.length < 1000 && t.list.every((o, i) => o.x >= lo - 1e-6 && o.x <= hi + 1e-6 && (!i || o.x > t.list[i - 1].x) && (!o.big || o.text)), '目もり ' + at);
      });
    });
    rows.forEach((_, r) => { if (ax.seq[r].length) assert.ok(S.lay(S.dayZoom(r)).layer.ax.days[r] > 0, '「最大」で、1日ずつの丸に ' + say); });
    let z = S.low; let n = 0; while (z < S.high * 0.9999 && n < 40) { const q = S.next(z, 1); assert.ok(q > z * 1.0001, '＋が止まる ' + say); z = q; n++; } while (z > S.low * 1.0001 && n < 80) { const q = S.next(z, -1); assert.ok(q < z * 0.9999, '−が止まる ' + say); z = q; n++; } assert.ok(n < 60, 'ボタンを押す回数 ' + say);
  }
  assert.ok(groups > 1000 && days > 20000 && cuts > 300 && ticks > 20000 && trips > 5000, [groups, days, cuts, ticks, trips].join());
});

test('日付のはっきりした年表120通り：どの大きさでも、長い間ほど、線が長い（途中を切った所も、まとまった丸でも）', () => {
  const rnd = random(3); const { pick, int } = rnd; const D = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]; let pairs = 0;
  const date = (n) => { const y = Math.floor(n / 365); let d = n - y * 365; let m = 0; while (d >= D[m]) d -= D[m++]; return `${y}年${m + 1}月${d + 1}日`; };
  for (let k = 0; k < 120; k++) {
    let at = 365 * 1000 + int(0, 364); const list = [at]; for (let i = int(2, 13); i; i--) list.push(at += pick([1, 2, 3, 5, 8, 14, 25, 45, 90, 200, 365, 700, 2000, 9000, 60000, 200000]) + int(0, 3));
    const { S } = scaled(list.map((d, i) => E('now', date(d), 'こ' + i)), [ROWS[0]], pick([{}, { unit: 164, wide: 1.35, room: 900 }]));
    for (let i = 0; i <= 20; i++) {
      const p = S.lay(S.low * (S.high / S.low) ** (i / 20)); if (p.layer.key[0] === 'd') continue; const l = p.layer.ax.hops.map((o) => ({ y: o.y, px: p.xs[o.to] - p.xs[o.from] })).sort((o, q) => o.y - q.y);
      l.forEach((o, j) => { if (j && o.y > l[j - 1].y * 1.001) { pairs++; assert.ok(o.px >= l[j - 1].px - 0.5, `${(o.y * 365).toFixed()}日が${o.px.toFixed(1)}px、${(l[j - 1].y * 365).toFixed()}日が${l[j - 1].px.toFixed(1)}px：${list.map((v, q) => (q ? v - list[q - 1] : 0)).join()}`); } });
    }
    const [p, q] = [S.lay(S.std), S.lay(S.std * 1.0005)]; assert.ok(p.full.every((x, i) => Math.abs(x - q.full[i]) < 4), '標準の前後で、とばない');
  }
  assert.ok(pairs > 8000, String(pairs));
});

test('書いていない日に足すとき：時期は、近くの出来事の書き方で。次の「3日後」は、日にちが変わらないように書き直す', () => {
  assert.deepEqual(['3日後', '翌日', '3週間後', '翌週', '2か月後', '数日後', '3日ほど後', '約3日後', '半月後', '10日後', '2年後', '翌年', 'その夜', '2時間後', '数か月後'].map(T.laterSure), [2, 2, 2, 1, 1, 1, 1, 1, 1, 2, 0, 0, 2, 2, 0], 'どれだけはっきり書いてあるか');
  assert.deepEqual([T.laterWords(1), T.laterWords(2), T.laterWords(12, '三日後'), T.laterWords(4, '３日後'), T.laterWords(0)], ['翌日', '2日後', '十二日後', '４日後', '同じ日']);
  assert.deepEqual([['3日後', 1], ['3日後', 2], ['その三日後', 1], ['１０日後', 4], ['1週間後', 3], ['翌日', -1], ['翌朝', -1]].map(([w, by]) => T.shiftLater(w, by)), ['2日後', '翌日', 'その二日後', '６日後', '4日後', '2日後', '2日後の朝']);
  ['3日後', '翌日'].forEach((w) => assert.equal(T.shiftLater(w, 3), null, '前の出来事より前には、できない')); ['数日後', '2か月後', '第3話の三日後', '2026年4月9日', ''].forEach((w) => assert.equal(T.shiftLater(w, 1), null, w));
  const to = (like, y, m, d, months) => T.dateLike(like, { y, m, d }, months);
  assert.deepEqual([to('2026年4月9日', 2026, 4, 30), to('２０２６年４月９日', 2026, 5, 1), to('二〇二六年四月九日', 2026, 4, 10), to('令和8年4月9日', 2026, 4, 20), to('王国暦三百十二年 四月九日', 312, 12, 31), to('王国暦312年 霜月10日', 312, 1, 5, ['睦月', '', '', '', '', '', '', '', '', '', '霜月', ''])], ['2026年4月30日', '２０２６年５月１日', '二〇二六年四月十日', '令和8年4月20日', '王国暦三百十二年 十二月三十一日', '王国暦312年 睦月5日']);
  assert.deepEqual([to('平成31年4月30日', 2019, 5, 1), to('昭和64年1月7日', 1989, 1, 8)], ['令和元年5月1日', '平成元年1月8日'], '元号が変わる日'); assert.equal(to('春ごろ', 2026, 4, 9), null);
  // でたらめな書き方1500通り：書き直した日付を読むと、同じ日になる
  const { parseWhen, kanji } = globalThis.Tsuzuri.WorldRules; const rnd = random(9); const { pick, int } = rnd; const D = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]; const wide = (n) => String(n).replace(/\d/g, (c) => String.fromCharCode(c.charCodeAt(0) + 0xFEE0));
  for (let i = 0; i < 1500; i++) {
    const f = pick([String, wide, kanji]); const era = pick(['', '', '王国暦', '令和', '昭和']); const y = era === '令和' ? int(1, 9) : era === '昭和' ? int(1, 60) : int(1, 2100); const m = int(1, 12); const text = `${era}${f(y)}年${pick(['', ' ', '　'])}${f(m)}月${f(int(1, D[m - 1]))}日${pick(['', '', ' 朝'])}`; const w = parseWhen(text, []); const n = { y: w.y + pick([0, 0, 1]), m: int(1, 12) }; n.d = int(1, D[n.m - 1]);
    const out = T.dateLike(text, n, []); const q = parseWhen(out, []); assert.ok(q && q.era === w.era && q.y === n.y && q.m === n.m && q.d === n.d, `${text} → ${out}（${JSON.stringify(n)}）`);
  }
  // 1日ずつの丸で選んだ日の、書き方
  const when = (ev, i, pickDay) => { const q = scaled(ev, [ROWS[0]]); const d = q.S.lay(q.S.dayZoom(0)).layer.days.filter((o) => o.prev === (i < 0 ? -1 : xOf(q.a, ev[i].title))); return T.dayWhen(ev, i, pickDay(d), []); };
  const A = [E('now', '令和8年4月9日', 'あ'), E('now', '3日後', 'い'), E('now', '令和8年4月20日', 'う')];
  assert.deepEqual([when(A, 0, (d) => d[1]), when(A, 1, (d) => d[0]), when(A, -1, (d) => d[d.length - 1]), when(A, 2, (d) => d[0])], ['令和8年4月11日', '令和8年4月13日', '令和8年4月8日', '令和8年4月21日']);
  assert.deepEqual([0, 1].map((k) => when([E('now', '', 'あ'), E('now', '五日後', 'い')], 0, (d) => d[k])), ['翌日', '二日後'], '日付が分からなければ、前の出来事から');
});

// ───── 月日（世界ごと） ─────
const OWN = (n, days, names) => Object.assign({ kind: 'own', n, days }, names ? { names } : {});
const TSUKI = ['雪の月', '風の月', '花の月', '雨の月', '麦の月', '星の月', '実りの月', '火の月', '雷の月', '霜の月', '霧の月', '夜の月'];
/** 上の段が現代、下の段が異世界。cal … 異世界の月日 */
const TWO = (cal, more) => [{ id: 'now', name: '現代' }, Object.assign({ id: 'other', name: '異世界' }, cal ? { cal } : {}, more)];
/** 段ごとの月日：[決まり方, 月を書くか, 1年の月の数] */
const calsOf = (rows, list, months) => { const B = T.bookOf(list.map(([r, w]) => E(rows[r].id, w, w)), rows, months || []); return rows.map((_, r) => { const q = B.main(r); return [q.why, q.show, q.n]; }); };

test('月日の決まり：こわれた値は使わない（おまかせに戻る）。日数がどの月も同じなら、1つの数にまとめる', () => {
  const of = (cal) => T.calOf({ cal });
  [undefined, null, 'none', 5, [], {}, { kind: 'x' }, { kind: 'own' }, OWN(0, 30), OWN(25, 30), OWN(2.5, 30), OWN('12', 30), OWN(12, 0), OWN(12, 401), OWN(12, '30'), OWN(3, [30, 30]), OWN(3, [30, 0, 30]), OWN(3, [30, '30', 30]), OWN(3, [30, NaN, 30])].forEach((v) => assert.equal(of(v), null, JSON.stringify(v)));
  assert.equal(T.calOf(null), null); assert.equal(T.calOf({}), null);
  assert.deepEqual([of({ kind: 'none', n: 3, x: 1 }), of({ kind: 'earth', names: ['あ'] })], [{ kind: 'none' }, { kind: 'earth' }]);
  assert.deepEqual([of(OWN(3, [30, 30, 30])), of(OWN(3, [30, 31, 30])), of(OWN(1, 400)), of(OWN(24, 1))], [OWN(3, 30), OWN(3, [30, 31, 30]), OWN(1, 400), OWN(24, 1)]);
  assert.deepEqual(of(OWN(3, 30, [' 花の月 ', 5, 'あ'.repeat(30), '余り'])), OWN(3, 30, ['花の月', '', 'あ'.repeat(T.CAL.name)])); assert.deepEqual(of(OWN(2, 30, ['', ' '])), OWN(2, 30), '名前が1つもなければ、持たない');
  assert.deepEqual(of(OWN(2, [30, 31, 99])), OWN(2, [30, 31]), '余った月は捨てる'); assert.deepEqual(of(of(OWN(3, [30, 31, 30], ['あ']))), of(OWN(3, [30, 31, 30], ['あ'])), '直したものを、もう一度直しても同じ');
  assert.equal(T.yearOf(OWN(12, [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31])), T.EARTH, '地球と同じ日数なら、地球の月日'); const y = T.yearOf(OWN(10, 40)); assert.deepEqual([y.n, y.len, y.at[1], y.at[10]], [10, 400, 40, 400]);
});

test('月日のおまかせ：月が書いてあるか、地球の年か、月の名前があるときだけ、月を書く。季節だけの異世界には、書かない', () => {
  const none = ['none', false, 12]; const earth = ['earth', true, 12]; const wrote = ['wrote', true, 12];
  assert.deepEqual(calsOf(ROWS, [[0, '2026年4月'], [1, '王国暦297年'], [1, '王国暦312年 春'], [1, '327年 秋'], [1, '3日後']]), [earth, none], '見本の年表：異世界には、月が書いていない');
  assert.deepEqual(calsOf(ROWS, [[0, '2026年'], [1, '王国暦312年4月']]), [earth, wrote]);
  // 「3か月後」「三月後」は、長さ。月の名前ではない。年のない「4月の祭り」は、月があると分かる
  assert.deepEqual(calsOf(ROWS, [[0, '2026年'], [1, '王国暦312年'], [1, '3か月後'], [1, '三月後'], [1, '2月前'], [1, '月の夜']]), [earth, none]);
  ['4月の祭り', '四月の祭り', '１２月', '王国暦313年 4月後半'].forEach((w) => assert.deepEqual(calsOf(ROWS, [[1, '王国暦312年'], [1, w]])[1], wrote, w));
  // 世界観ルールの、月の名前
  assert.deepEqual(calsOf(ROWS, [[0, '2026年'], [1, '王国暦312年']], TSUKI), [earth, ['names', true, 12]]); assert.deepEqual(calsOf(ROWS, [[1, '王国暦312年']], TSUKI.slice(0, 8))[1], ['names', true, 8]);
  assert.deepEqual(calsOf(ROWS, [[1, '王国暦312年 雨の月10日']], TSUKI)[1], wrote); assert.deepEqual(calsOf(ROWS, [[1, '王国暦312年']], ['', ' ', ''])[1], none, '名前が空なら、無いのと同じ');
  // 段の名前と、年の大きさから。名前のない「312年」だけでは、地球とは決めない
  const name = (a, w) => calsOf([{ id: 'x', name: a }], [[0, w]])[0][0];
  [['', '2026年'], ['', '令和8年'], ['', '紀元前44年'], ['', '西暦312年'], ['江戸', '天保3年'], ['', '天保3年'], ['学園', '3年'], ['現代', '312年'], ['', '1850年']].forEach(([a, w]) => assert.equal(name(a, w), 'earth', `${a}：${w}`));
  [['', '312年'], ['異世界', '312年'], ['異世界', '2026年'], ['王都', '3年'], ['魔法学園', '王国暦3年'], ['', '王国暦2026年'], ['昔', '200年']].forEach(([a, w]) => assert.equal(name(a, w), 'none', `${a}：${w}`));
  // 名前のある暦は、どの段に書いてあっても、同じ月日
  assert.deepEqual(calsOf([{ id: 'a', name: '王都' }, { id: 'b', name: '辺境' }], [[0, '王国暦300年'], [1, '王国暦312年5月']]), [wrote, wrote]); assert.deepEqual(calsOf([{ id: 'a', name: '王都' }, { id: 'b', name: '辺境' }], [[0, '王国暦300年'], [1, '帝国暦12年5月']]), [none, wrote]);
  assert.deepEqual(calsOf(ROWS, [[1, '王国暦312年 13月2日']])[1], ['wrote', true, 13], '13月と書いてあれば、13か月の年'); assert.deepEqual(calsOf(ROWS, [[0, '2026年13月'], [1, '王国暦312年4月']]), [earth, wrote], '地球の年は、書きまちがいがあっても12か月');
  assert.deepEqual(calsOf([], []), []); assert.equal(T.bookOf([], [], []).main(0).why, 'earth', '出来事がなくても、こわれない（何も分からなければ、これまでどおり）');
});

test('月日を決めた段：書いてあることより、決めたほうを使う。同じ暦の、決めていない段も、それに合わせる', () => {
  const list = [[0, '2026年4月'], [1, '王国暦312年4月']]; const of = (cal) => calsOf(TWO(cal), list, TSUKI)[1];
  assert.deepEqual([of(null), of({ kind: 'none' }), of({ kind: 'earth' }), of(OWN(10, 40))], [['wrote', true, 12], ['set', false, 12], ['set', true, 12], ['set', true, 10]]);
  const three = [{ id: 'a', name: '王都' }, { id: 'b', name: '辺境', cal: OWN(8, 45, ['火の月']) }, { id: 'c', name: '帝都' }]; const B = T.bookOf([E('a', '王国暦300年', 'あ'), E('b', '王国暦312年', 'い'), E('c', '帝国暦5年', 'う')], three, []);
  assert.deepEqual([0, 1, 2].map((r) => { const q = B.main(r); return [q.why, q.n, q.of]; }), [['same', 8, 1], ['set', 8, undefined], ['none', 12, undefined]]);
  assert.equal(B.at(0, '帝国暦').why, 'none', '同じ段でも、暦が違えば別'); assert.equal(T.bookOf([], [], B), B, '帳面を渡せば、そのまま使う');
  // 決めた月の名前で、時期を読む。年の長さが違っても、同じ日を指す
  const w = B.read(1, '王国暦312年 火の月10日').w; assert.deepEqual([w.y, w.m, w.d], [312, 1, 10]); const S = T.bookOf([], TWO(OWN(10, 40)), []); assert.equal(S.read(1, '王国暦312年 春').w.m, (2 / 12) * 10 + 1, '10か月の年の春は、1年の同じところ');
  assert.equal(S.at(1, '王国暦').speed, 400 / 365, '進み方を決めていなければ、1日の長さは同じ'); assert.equal(S.at(1, '王国暦').day, 1 / 365);
});

/** 見本の年表（異世界には、季節だけが書いてある） */
const SAMPLE = () => [E('other', '王国暦297年', '封印'), E('now', '2010年', '生まれる'), E('now', '2026年4月', '事故', { sync: 's' }), E('other', '王国暦312年 春', '生まれ変わる', { sync: 's' }), E('now', '2030年', '墓参り'), E('other', '王国暦327年 秋', '弟子入り'), E('other', '王国暦330年', '旅立ち'), E('other', '3日後', '封印の間へ')];
/** いろいろな大きさでの、段 r の目もりの字と、目もり1つ分の呼び名 */
const inked = (ev, rows, r, months) => {
  const a = T.arrange(ev, rows, months || []); const ax = T.axis(a, rows); const S = T.scales(ax, { unit: 96, room: 330 }); const out = { names: new Set(), texts: [] };
  [S.low, S.std, ...S.stops, Math.sqrt(S.std * S.high), S.std * 3].forEach((z) => { const pos = S.lay(z); const t = T.ticksOf(pos.layer.ax, pos, r, [0, pos.end], -1, pos.end + 1); if (t) { out.names.add(t.name); out.texts.push(...t.list.map((o) => o.text).filter(Boolean)); } });
  return out;
};
const words = (ev, rows, months) => { const a = T.arrange(ev, rows, months || []); return { gaps: a.order.map((t, i) => { const g = T.gapBefore(a.order, i, rows, a.book); return g ? `${t.title}＝${g.text}` : ''; }).filter(Boolean), here: a.periods.map((q) => rows.map((_, r) => (q.items.some((m) => m.r === r) ? '' : (a.here(r, q) || {}).text || '')).filter(Boolean).join()).filter(Boolean) }; };

test('月日のない異世界：目もりにも、「〇年後」にも、「ほかの段ではいつ」にも、月を書かない。現代の段は、これまでどおり', () => {
  [[null, []], [{ kind: 'none' }, []], [{ kind: 'none' }, TSUKI]].forEach(([cal, months]) => {
    const say = JSON.stringify(cal) + months.length; const q = inked(SAMPLE(), TWO(cal), 1, months); assert.ok(q.texts.length > 10 && q.texts.every((t) => /^\d+年$/.test(t)), `${say}：${q.texts.filter((t) => !/^\d+年$/.test(t)).slice(0, 5)}`);
    assert.ok(q.names.has('1年の4分の1') && !q.names.has('1か月'), [...q.names].join()); assert.ok(inked(SAMPLE(), TWO(cal), 0, months).texts.some((t) => t === '4月'), say + '：現代の段には、月を書く');
    assert.deepEqual(words(SAMPLE(), TWO(cal), months), { gaps: ['事故＝16年後', '生まれ変わる＝15年後', '墓参り＝4年後', '弟子入り＝15年半後', '旅立ち＝3年後'], here: ['王国暦296年ごろ', '2011年ごろ', '王国暦316年ごろ', '2041年ごろ', '2044年ごろ'] }, say);
  });
  // 日付が書いてあっても、「月日はない」と決めたら、日数で言う。書いた時期の字は、変えない
  const D = () => [E('now', '2026年4月7日', '入学式', { sync: 's' }), E('other', '王国暦312年4月7日', '目をさます', { sync: 's' }), E('now', '2026年4月18日', '葬式'), E('other', '王国暦312年7月20日', '祭り')];
  assert.deepEqual(words(D(), TWO()).gaps, ['葬式＝11日後', '祭り＝3か月後']); assert.deepEqual(words(D(), TWO({ kind: 'none' })), { gaps: ['葬式＝11日後', '祭り＝104日後'], here: ['約11日後', '2026年7月ごろ'] });
  assert.deepEqual(inked(D(), TWO({ kind: 'none' }), 1).texts.filter((t) => /月/.test(t)), []); const ev = D(); T.arrange(ev, TWO({ kind: 'none' }), []); assert.equal(ev[1].when, '王国暦312年4月7日');
  // 長さの言葉
  const N = Object.assign({}, T.EARTH, { show: false }); assert.deepEqual([3 / 365, 0.19, 0.3, 0.5, 0.6, 1, 1.5, 1.8, 15.4].map((y) => T.spanText(y, N)), ['3日', '70日', '110日', '半年', '220日', '1年', '1年半', '2年', '15年']);
  assert.deepEqual([3 / 365, 0.19, 0.3, 0.5, 1, 1.5, 15.4].map((y) => T.spanText(y)), ['3日', '2か月', '4か月', '6か月', '1年', '1年6か月', '15年'], '月日があれば、これまでどおり'); assert.deepEqual([0.5, 1.5].map(T.spanText), ['6か月', '1年6か月'], 'map に、そのまま渡せる');
});

test('この世界の月日：決めた月の数・日数・名前で、目もりも、間の言葉も、日付の足し方も、そろう', () => {
  const ten = TWO(OWN(10, 40)); assert.deepEqual(words(SAMPLE(), ten), { gaps: ['事故＝16年後', '生まれ変わる＝15年後', '墓参り＝4年後', '弟子入り＝15年5か月後', '旅立ち＝3年後'], here: ['王国暦316年ごろ', '2043年ごろ', '2046年ごろ'] }, '1年が400日なので、18年で、地球より1年と少し進む');
  assert.ok(inked(SAMPLE(), TWO({ kind: 'earth' }), 1).texts.includes('4月')); assert.ok(inked(SAMPLE(), TWO(), 1, TSUKI).texts.includes('雨の月')); assert.ok(inked(SAMPLE(), TWO(OWN(12, 30, TSUKI)), 1).texts.includes('雨の月')); assert.deepEqual(inked(SAMPLE(), ten, 1).texts.filter((t) => /月/.test(t) && !/^[1-9]月|^10月/.test(t)), [], '10か月の年に、11月は無い');
  const sp = T.bookOf([], ten, []).at(1, ''); const days = (w) => Math.round(T.laterBy(w, sp) * sp.len * 10) / 10;
  assert.deepEqual(['3日後', '翌日', '1週間後', '3か月後', '翌月', '半年後', '1年後', '翌年'].map(days), [3, 1, 7, 120, 40, 200, 400, 400]); assert.deepEqual([4 / 400, 0.19, 0.3, 1, 1.3, 5.4].map((y) => T.spanText(y, sp)), ['4日', '2か月', '3か月', '1年', '1年3か月', '5年']);
  // 日付を、近くの書き方に合わせて足す（月の名前・日数も、その世界のもの）
  const names = ['火の月', '水の月', '風の月', '土の月', '木の月', '金の月', '光の月', '闇の月']; const to = (like, y, m, d) => T.dateLike(like, { y, m, d }, names, 8);
  assert.deepEqual([to('王国暦312年 火の月10日', 312, 8, 45), to('王国暦三百十二年 火の月十日', 313, 2, 3)], ['王国暦312年 闇の月45日', '王国暦三百十三年 水の月三日']);
  // 1日ずつの丸：前の月の最後の日・次の月の最初の日が、その世界のもの
  const rows = [{ id: 'other', name: '異世界', cal: OWN(8, 45, names) }]; const ev = [E('other', '王国暦312年 土の月44日', 'あ'), E('other', '王国暦312年 木の月3日', 'い')]; const q = scaled(ev, rows); const d = q.S.lay(q.S.dayZoom(0)).layer.days.filter((o) => o.prev === xOf(q.a, 'あ'));
  assert.deepEqual(d.map((o) => T.dayWhen(ev, 0, o)), ['王国暦312年 土の月45日', '王国暦312年 木の月1日', '王国暦312年 木の月2日']); assert.equal(T.gapBefore(ev, 1, rows, []).text, '4日後');
  // 進み方が違う世界：1日＝1年なら、1年の日数に合わせて、1日の速さが変わる
  const pace = { base: 1, baseUnit: 'd', own: 1, ownUnit: 'y' }; const speed = (cal) => T.bookOf([], TWO(cal, { pace }), []).at(1, ''); assert.ok(Math.abs(speed(null).speed - 1 / 365) < 1e-12 && Math.abs(speed(OWN(10, 40)).speed - 1 / 365) < 1e-12 && Math.abs(speed(OWN(10, 40)).day - 1 / 365 / 400) < 1e-15);
});

test('進み方の読み取り：1年の日数が違うだけなら、同じ速さ。2組の「同じ時期」から、進み方を読む', () => {
  const tied = (list, cal) => { const rows = TWO(cal); const ev = []; list.forEach(([a, b], i) => ev.push(E('now', a, 'あ' + i, { sync: 's' + i }), E('other', b, 'い' + i, { sync: 's' + i }))); return T.paceFromTies(T.arrange(ev, rows, []), 1, 0); };
  assert.equal(tied([['2010年', '王国暦300年'], ['2020年', '王国暦310年']]), null); assert.equal(tied([['2010年', '王国暦300年'], ['2042年', '王国暦329年']], OWN(10, 40)), null, '32年＝1万1680日＝400日の年が29.2年');
  assert.deepEqual([null, OWN(10, 40)].map((cal) => tied([['2026年7月20日', '王国暦312年1月1日'], ['2026年7月30日', '王国暦322年1月1日']], cal)), [{ base: 1, baseUnit: 'd', own: 1, ownUnit: 'y' }, { base: 1, baseUnit: 'd', own: 1, ownUnit: 'y' }]); assert.ok(tied([['2010年', '王国暦300年'], ['2020年', '王国暦400年']], OWN(10, 40)), '10年で100年なら、進み方が違う');
});

test('いろいろな月日の世界 300通り：目もりに書いた日付は、その日付の出来事と同じ場所にある。月の名前・月の数も、その世界のもの', () => {
  const rnd = random(225); const { pick, int } = rnd; let seen = 0;
  for (let k = 0; k < 300; k++) {
    const n = pick([1, 4, 8, 10, 12, 13, 24]); const days = rnd() < 0.5 ? int(1, 60) : Array.from({ length: n }, () => int(5, 50)); const names = rnd() < 0.5 ? Array.from({ length: n }, (_, i) => `${'甲乙丙丁戊己庚辛壬癸子丑寅卯辰巳午未申酉戌亥天地'[i]}の月`) : null; const cal = OWN(n, days, names); const rows = [{ id: 'other', name: '異世界', cal }]; const Y = T.yearOf(T.calOf({ cal }));
    const at = (y, m, d) => y * Y.len + Y.at[m - 1] + d - 1; const say = (y, m, d) => `王国暦${y}年${names ? ` ${names[m - 1]}` : `${m}月`}${d}日`; const date = () => { const m = int(1, n); return [int(300, 303), m, int(1, Y.at[m] - Y.at[m - 1])]; };
    const list = Array.from({ length: int(2, 5) }, date).sort((p, q) => at(...p) - at(...q)).filter((d, i, l) => !i || at(...d) !== at(...l[i - 1])); if (list.length < 2) continue; const ev = list.map((d, i) => E('other', say(...d), 'あ' + i));
    const a = T.arrange(ev, rows, []); const ax = T.axis(a, rows); const S = T.scales(ax, { unit: 96, room: 330 });
    [S.std, ...S.stops.filter((v) => v < S.high), S.std * 4].forEach((z) => {
      const pos = T.lay(ax, z, { unit: 96, year: S.year, std: S.std }); const t = T.ticksOf(ax, pos, 0, [0, pos.end], -1, pos.end + 1); if (!t) return; const xs = list.map((d, i) => [at(...d), pos.xs[xOf(a, 'あ' + i)]]);
      const where = (v) => { let i = 0; while (i < xs.length - 2 && xs[i + 1][0] <= v) i++; return xs[i][1] + ((v - xs[i][0]) / (xs[i + 1][0] - xs[i][0])) * (xs[i + 1][1] - xs[i][1]); };
      let year = null; const cut = pos.cuts.length > 0;
      t.list.forEach((o) => {
        const m = /^(\d+)年$/.exec(o.text); if (m) year = +m[1]; if (!o.text || cut) return;
        const q = m ? [year, 1, 1] : (() => { const g = /^(?:(.の月)|(\d+)月)(?:(\d+)日)?$/.exec(o.text); if (!g) return null; return [null, g[1] ? names.indexOf(g[1]) + 1 : +g[2], +(g[3] || 1)]; })(); if (!q) { assert.ok(/^\d+日$/.test(o.text), o.text); return; }
        assert.ok(q[1] >= 1 && q[1] <= n && q[2] >= 1 && q[2] <= Y.at[q[1]] - Y.at[q[1] - 1], `${JSON.stringify(cal)}：${o.text}`);
        const near = [300, 301, 302, 303, 304].map((y) => Math.abs(where(at(q[0] || y, q[1], q[2])) - o.x)); assert.ok(Math.min(...near) < 0.01, `${JSON.stringify(cal)}・${z}：${o.text} は ${o.x}（${Math.min(...near)}px ずれている）${list.map((d) => say(...d))}`); seen++;
      });
    });
    // 並べ替え・間の言葉：古い順のまま。前後が、日数と合う
    assert.deepEqual(T.sortByTime(ev.slice().reverse(), rows, []).list.map((x) => x.when), ev.map((x) => x.when)); ev.forEach((x, i) => { if (!i) return; const g = T.gapBefore(ev, i, rows, []); assert.ok(g && !g.back, `${ev[i - 1].when} → ${x.when}：${g && g.text}`); const far = at(...list[i]) - at(...list[i - 1]); const dd = /^(\d+)日後$/.exec(g.text); if (dd) assert.equal(+dd[1], far, `${ev[i - 1].when} → ${x.when}`); });
  }
  assert.ok(seen > 2000, `調べた目もり ${seen}本`);
});

// ───── 出来事の種類（丸の色と形） ─────
test('種類：決めていなければ「重要」「些細な事」。こわれた値は直す。新しく足す種類は、ほかと違う色と形に', () => {
  assert.deepEqual(T.kindsOf({}).map((k) => k.name), ['重要', '些細な事']); assert.deepEqual(T.kindsOf({ timelineKinds: [] }), [], '全部消したら、消えたまま'); const own = [{ id: 'k1', name: '伏線', color: 'sky', shape: 'square' }]; assert.equal(T.kindsOf({ timelineKinds: own }), own);
  assert.deepEqual([T.kindOf(own, { kind: 'k1' }), T.kindOf(own, { kind: 'なくなった' }), T.kindOf(own, {}), T.kindOf(own, null)], [own[0], null, null, null]); assert.deepEqual([T.kindName(own[0]), T.kindName({ name: ' ' }), T.kindName(null)], ['伏線', '名前なし', 'ふつう']);
  let n = 0; const clean = T.cleanKinds([{ id: 'a', name: 'あ'.repeat(50), color: 'red', shape: 'star', line: 1, more: 'x' }, { id: 'a', color: 'なぞ', shape: 'なぞ', line: true }, null, 'x', { id: '<b>', name: 5, color: '', shape: 'moon' }], (v) => typeof v === 'string' && /^[\w-]+$/.test(v), () => 'n' + n++);
  assert.deepEqual(clean, [{ id: 'a', name: 'あ'.repeat(T.KIND_NAME), color: 'red', shape: 'star' }, { id: 'n0', name: '', color: '', shape: 'round', line: true }, { id: 'n1', name: '5', color: '', shape: 'moon' }]); [null, undefined, 'x', {}].forEach((v) => assert.deepEqual(T.cleanKinds(v, () => true, () => 'n'), [])); assert.deepEqual(T.cleanKinds([{ id: 'a', name: { toString: 'x' } }, { id: 'b', name: ['い'] }, { id: 'c', name: null }], () => true, () => 'n').map((k) => k.name), ['', '', ''], '文字にできない名前でも、止まらない'); assert.equal(T.cleanKinds(Array.from({ length: 99 }, (_, i) => ({ id: 'k' + i })), () => true, () => 'n').length, 40);
  const list = T.DEFAULT_KINDS.slice(); for (let i = 0; i < 30; i++) { const o = T.freshLook(list); assert.ok(!list.some((k) => k.color === o.color && k.shape === o.shape), `${i}：${o.color} ${o.shape}`); if (i < 6) assert.ok(!list.some((k) => k.shape === o.shape), '形は、まだ使っていないものから'); list.push(o); }
  // はじめからある種類と、例は、色も形も、たがいに違う（色だけでは分けない：WCAG 1.4.1）
  const first = T.DEFAULT_KINDS.concat(T.KIND_EXAMPLES); assert.equal(new Set(first.map((k) => k.shape)).size, first.length); assert.equal(new Set(first.map((k) => k.color)).size, first.length); first.forEach((k) => assert.ok(T.KIND_COLORS.some((c) => c[0] === k.color) && T.KIND_SHAPES.some((c) => c[0] === k.shape)));
});

test('丸の色：種類の7色と、まとまった丸の紫は、地から 3:1 以上。色覚が違っても、見分けやすい', () => {
  const css = fs.readFileSync(path.join(__dirname, '../css/app.css'), 'utf8'); const all = (k) => [...css.matchAll(new RegExp(`--${k}:\\s*(#[0-9a-f]{6});`, 'g'))].map((m) => m[1]); const keys = T.KIND_COLORS.map((c) => c[0]).filter(Boolean);
  assert.equal(keys.length, 7); const sets = keys.map((k) => all('kind-' + k)); const some = all('some'); sets.concat([some]).forEach((l, i) => { assert.equal(l.length, 3, (keys[i] || 'some') + '：明るい画面（セピアも同じ）・暗い画面2つ'); assert.equal(l[1], l[2], '暗い画面の2つは同じ'); });
  [['明るい画面', 0, '#fffdf8'], ['セピア', 0, '#f6eedc'], ['暗い画面', 1, '#1f1d1b']].forEach(([where, i, ground]) => {
    const tones = T.TONES.map(([k]) => all('tone-' + k)[i]); assert.ok(css.includes(`--surface: ${ground};`));
    sets.forEach((l, k) => {
      const c = l[i]; const say = `${where}・${keys[k]}`; assert.ok(LOOK.ratio(c, ground) >= 3, `${say}：地と ${LOOK.ratio(c, ground).toFixed(2)}`);
      Object.entries(LOOK.SEE).forEach(([who, m]) => {
        const v = LOOK.far(c, some[i], m); assert.ok(v >= (who === 'ふつう' ? 14 : 9), `${say}とまとまった丸（${who}）：${v.toFixed(1)}`);
        sets.slice(0, k).forEach((o, j) => { const d = LOOK.far(c, o[i], m); assert.ok(d >= (who === 'ふつう' ? 14 : 7.5), `${say}と${keys[j]}（${who}）：${d.toFixed(1)}`); });
      });
    });
    assert.ok(LOOK.ratio(some[i], ground) >= 3); tones.forEach((t, j) => Object.entries(LOOK.SEE).forEach(([who, m]) => { const d = LOOK.far(some[i], t, m); assert.ok(d >= (who === 'ふつう' ? 14 : 8), `${where}：まとまった丸と、段の${T.TONES[j][1]}（${who}）：${d.toFixed(1)}`); }));
  });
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

test('保存：段の月日は、正しい形のものだけを残す。もう一度整えても、変わらない', () => {
  // 保存の部品（js/store.js）を読み込むための、ブラウザの代わり
  const ls = new Map(); let seq = 0; globalThis.window = globalThis; globalThis.Tsuzuri.UI = { uid: (k) => `${k || 'id'}_${++seq}` };
  globalThis.localStorage = { getItem: (k) => (ls.has(k) ? ls.get(k) : null), setItem: (k, v) => { ls.set(k, String(v)); }, removeItem: (k) => { ls.delete(k); }, key: (i) => [...ls.keys()][i] ?? null, get length() { return ls.size; } };
  require('../js/store.js'); const { normalize } = globalThis.Tsuzuri.Store;
  const own = { kind: 'own', n: 3, days: [30, 31, 32], names: ['火の月', '', '風の月'] };
  const p = normalize({ id: 'x', title: 't', timeline: [{ id: 't1', when: '王国暦312年4月', title: 'あ', row: 'b' }], timelineRows: [
    { id: 'a', name: '現代' }, { id: 'b', name: '異世界', cal: Object.assign({ more: '<img>' }, own), pace: { base: 1, baseUnit: 'd', own: 1, ownUnit: 'y' } }, { id: 'c', name: '魔界', cal: { kind: 'none', n: 5 } },
    { id: 'd', cal: { kind: 'own', n: 0, days: 30 } }, { id: 'e', cal: { kind: 'own', n: 12, days: { a: 1 } } }, { id: 'f', cal: '<svg onload=alert(1)>' }, { id: 'g', cal: { kind: { toString: 'x' } } },
  ], timelineCal: { kind: 'earth', x: 1 }, timelineRowsOld: [{ id: 'z', name: '前の段', cal: { kind: 'own', n: 10, days: 40, names: [1, { toString: 'x' }, '霜の月'] } }] });
  assert.deepEqual(p.timelineRows.map((r) => r.cal || null), [null, own, { kind: 'none' }, null, null, null, null]); assert.ok(p.timelineRows[1].pace, 'ほかの決まりも残る');
  assert.deepEqual(p.timelineCal, { kind: 'earth' }); assert.deepEqual(p.timelineRowsOld[0].cal, { kind: 'own', n: 10, days: 40, names: ['', '', '霜の月'] }, '段に分けるのをやめても、前の段の決まりは残る'); assert.equal(p.timeline[0].when, '王国暦312年4月', '書いた時期は、変えない');
  const again = normalize(JSON.parse(JSON.stringify(p))); assert.deepEqual([again.timelineRows, again.timelineCal, again.timelineRowsOld], [p.timelineRows, p.timelineCal, p.timelineRowsOld]);
  const plain = normalize({ id: 'y', title: 't', timeline: [], timelineCal: 'none' }); assert.ok(!('timelineCal' in plain), '決めていない・こわれているときは、おまかせ');
});
