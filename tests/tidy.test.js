// 手描きの文字を整える・書き順のテスト（npm test または node --test tests/tidy.test.js）
const test = require('node:test');
const assert = require('node:assert/strict');
require('../js/sigil.js');
require('../js/tidy.js');
const S = globalThis.Tsuzuri.Sigil;
const T = globalThis.Tsuzuri.Tidy;

/** 決まった順に出る、でたらめな数（何度流しても同じ） */
function dice(seed) { let s = seed; return () => { s = (s * 16807) % 2147483647; return s / 2147483647; }; }
/** 折れ線の上を細かく進み、手ぶれ（amp）を足した線。ぶれは、少しずつ向きを変える（手の動きに近い） */
function hand(points, amp, seed, w) {
  const r = dice(seed || 7);
  const d = [];
  let ex = 0;
  let ey = 0;
  for (let i = 1; i < points.length; i++) {
    const [ax, ay] = points[i - 1];
    const [bx, by] = points[i];
    const n = Math.max(2, Math.round(Math.hypot(bx - ax, by - ay) / 12));
    for (let k = i === 1 ? 0 : 1; k <= n; k++) {
      ex = ex * 0.7 + (r() - 0.5) * amp;
      ey = ey * 0.7 + (r() - 0.5) * amp;
      d.push(Math.round(ax + ((bx - ax) * k) / n + ex), Math.round(ay + ((by - ay) * k) / n + ey));
    }
  }
  return { w: w || 46, d: S.simplify(d, 1.2) };
}
const arc = (cx, cy, rx, ry, a, b, n) => Array.from({ length: (n || 48) + 1 }, (_, i) => { const t = ((a + ((b - a) * i) / (n || 48)) * Math.PI) / 180; return [cx + rx * Math.cos(t), cy + ry * Math.sin(t)]; });
const P = (s) => { const o = []; for (let i = 0; i < s.d.length; i += 2) o.push([s.d[i], s.d[i + 1]]); return o; };
const first = (s) => P(s)[0];
const last = (s) => P(s)[P(s).length - 1];
const gap = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
function segDist(p, a, b) { const dx = b[0] - a[0]; const dy = b[1] - a[1]; const l = dx * dx + dy * dy; const t = l ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l)) : 0; return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy); }
/** 2本の線の、いちばん離れた所の距離 */
function apart(x, y) {
  const one = (A, B) => Math.max(...T.resample(A, 6).map((p) => { if (B.length === 1) return gap(p, B[0]); let m = Infinity; for (let i = 1; i < B.length; i++) m = Math.min(m, segDist(p, B[i - 1], B[i])); return m; }));
  return Math.max(one(P(x), P(y)), one(P(y), P(x)));
}
const usual = { level: 1 };

test('整える：手ぶれのある横線・縦線は、まっすぐな横・縦の線（端の2点）になる', () => {
  const [a, b] = T.tidy([hand([[180, 300], [820, 318]], 16, 3), hand([[300, 420], [312, 860]], 16, 5)], usual);
  assert.equal(a.d.length, 4, JSON.stringify(a.d));
  assert.equal(a.d[1], a.d[3], '横線は、高さがそろう');
  assert.equal(b.d.length, 4, JSON.stringify(b.d));
  assert.equal(b.d[0], b.d[2], '縦線は、横の位置がそろう');
  assert.ok(Math.abs(a.d[0] - 180) < 30 && Math.abs(a.d[2] - 820) < 30, '長さは変わらない');
  assert.equal(a.w, 46, '太さはそのまま');
});

test('整える：角はとがったまま残り、直角は直角になる。角には同じ点を2つ置く（描き方で丸くならないように）', () => {
  const [a] = T.tidy([hand([[250, 250], [742, 262], [750, 760]], 14, 11)], usual);
  const p = P(a);
  assert.equal(p.length, 4, JSON.stringify(p));
  assert.deepEqual(p[1], p[2], '角は同じ点が2つ');
  assert.equal(p[0][1], p[1][1], '横はまっすぐ');
  assert.equal(p[2][0], p[3][0], '縦はまっすぐ');
  assert.match(S.strokeD(a.d), new RegExp(`Q${p[1][0]} ${p[1][1]} ${p[1][0]} ${p[1][1]}`), '角の点を、ちょうど通る');
});

test('整える：閉じた三角は、すき間なく閉じる。丸は丸に、細長い輪はだ円になる', () => {
  const [tri] = T.tidy([hand([[500, 180], [800, 760], [210, 748], [492, 196]], 12, 21)], usual);
  assert.ok(gap(first(tri), last(tri)) < 1.5, '始めと終わりが合う');
  assert.equal(P(tri).length, 6, JSON.stringify(P(tri)));
  const [ring] = T.tidy([hand(arc(500, 500, 300, 292, -80, 272), 14, 31)], usual);
  const r = P(ring).map((p) => gap(p, [500, 500]));
  assert.ok(Math.max(...r) - Math.min(...r) < 14, `丸になる：${Math.min(...r).toFixed(0)}〜${Math.max(...r).toFixed(0)}`);
  assert.deepEqual(first(ring), last(ring));
  const [oval] = T.tidy([hand(arc(500, 500, 330, 170, 0, 356), 10, 33)], usual);
  const xs = P(oval).map((p) => p[0]);
  const ys = P(oval).map((p) => p[1]);
  assert.ok(Math.max(...xs) - Math.min(...xs) > (Math.max(...ys) - Math.min(...ys)) * 1.6, 'だ円は、だ円のまま');
});

test('整える：円の一部はきれいな弧に、S字は形を変えずに、なめらかになる', () => {
  const src = hand(arc(500, 700, 320, 320, 200, 340), 12, 41);
  const [bow] = T.tidy([src], usual);
  const c = T.fitCircle(P(bow));
  assert.ok(c.far < 3, `弧になる（ずれ ${c.far.toFixed(1)}）`);
  assert.ok(apart(bow, src) < 30);
  const wave = hand([...Array(41)].map((_, i) => [200 + i * 15, 500 + Math.sin((i / 40) * Math.PI * 2) * 160]), 12, 43);
  const [w] = T.tidy([wave], usual);
  assert.ok(apart(w, wave) < 26, `S字の形が残る（${apart(w, wave).toFixed(0)}）`);
  const bend = (s) => { const p = T.resample(P(s), 14); let t = 0; for (let i = 2; i < p.length; i++) { let a = Math.atan2(p[i][1] - p[i - 1][1], p[i][0] - p[i - 1][0]) - Math.atan2(p[i - 1][1] - p[i - 2][1], p[i - 1][0] - p[i - 2][0]); while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; t += Math.abs(a); } return t; };
  assert.ok(bend(w) < bend(wave) * 0.7, `がたつきが減る（${bend(wave).toFixed(1)} → ${bend(w).toFixed(1)}）`);
});

test('整える：手ぶれを角と間違えない。円の一部は、200通りの手ぶれのどれでも、1本の弧になる。行って戻る線は、丸にしない', () => {
  let bad = 0;
  for (let seed = 1; seed <= 200; seed++) {
    const [o] = T.tidy([hand(arc(500, 700, 320, 320, 200, 340), 12, seed)], usual);
    if (T.fitCircle(P(o)).far > 3) bad++;
  }
  assert.equal(bad, 0);
  // 弧を下りて、同じ弧を途中まで戻る線
  const back = hand(arc(500, 500, 300, 300, 250, 110).concat(arc(500, 500, 286, 286, 110, 180)), 8, 47);
  for (const level of [0, 1, 2]) {
    const [o] = T.tidy([back], { level });
    assert.ok(Math.max(...P(o).map((p) => p[0])) < 620, `強さ${level}：右側に、大きな丸がふくらまない（${Math.max(...P(o).map((p) => p[0]))}）`);
    assert.ok(apart(o, back) < 60);
  }
});

test('整える：ゆがんだ丸・だ円は、つなぎ目がずれていても、丸・だ円になる。四角・ひし形・三角・目の形は、丸にしない', () => {
  /** 手で描いた丸：2方向のゆがみ・だんだん広がる・書きおわりが行きすぎる／足りない */
  const loop = (rx, ry, k) => {
    const r = dice(k * 31 + 5);
    const a0 = r() * 6.28;
    const p2 = r() * 6.28;
    const span = Math.PI * 2 + ((k % 7) - 3) * 0.06;
    return Array.from({ length: 61 }, (_, i) => { const t = a0 + (span * i) / 60; const w = 1 + 0.05 * Math.sin(2 * t + p2) + (i / 60 - 0.5) * 0.08; return [500 + rx * w * Math.cos(t), 500 + ry * w * Math.sin(t)]; });
  };
  const count = (make, level) => { let n = 0; for (let k = 1; k <= 100; k++) if ((T.shapeOf(hand(make(k), 8 + (k % 4) * 3, k * 977 + 13), T.LEVELS[level]) || {}).ring) n++; return n; };
  assert.ok(count((k) => loop(150, 150, k), 1) >= 93, `丸：${count((k) => loop(150, 150, k), 1)}／100`);
  assert.ok(count((k) => loop(300, 170, k), 1) >= 93, `だ円：${count((k) => loop(300, 170, k), 1)}／100`);
  const shut = (p) => p.concat([p[0]]);
  // 目の形：2つの弧が、先で 80 度に交わる
  const eR = 300 / Math.sin((40 * Math.PI) / 180);
  const eD = eR * Math.cos((40 * Math.PI) / 180);
  const eye = arc(500 + eD, 500, eR, eR, 140, 220, 30).concat(arc(500 - eD, 500, eR, eR, -40, 40, 30));
  for (const level of [0, 1, 2]) {
    assert.equal(count(() => shut([[250, 250], [750, 250], [750, 750], [250, 750]]), level), 0, '四角');
    assert.equal(count(() => shut([[500, 250], [720, 500], [500, 750], [280, 500]]), level), 0, 'ひし形');
    assert.equal(count(() => shut([[500, 250], [740, 720], [260, 720]]), level), 0, '三角');
    assert.ok(count(() => eye, level) <= 6, `目の形：${count(() => eye, level)}／100`);
  }
  // 傾いただ円は、傾いたまま
  const lean = loop(280, 130, 3).map(([x, y]) => { const c = Math.cos(0.7); const n = Math.sin(0.7); return [500 + (x - 500) * c - (y - 500) * n, 500 + (x - 500) * n + (y - 500) * c]; });
  const ring = T.shapeOf(hand(lean, 8, 5), T.LEVELS[1]).ring;
  assert.ok(ring && Math.abs(ring.rot - 0.7) < 0.12 && ring.rx > ring.ry * 1.6, JSON.stringify(ring));
});

test('整える：強さで変わる。弱めは少しの傾きを残し、ふつう・強めは、まっすぐにする', () => {
  const s = [hand([[200, 400], [800, 462]], 8, 51)]; // 約6度
  const slope = (x) => Math.abs(Math.atan2(last(x)[1] - first(x)[1], last(x)[0] - first(x)[0]) * 57.3);
  assert.ok(slope(T.tidy(s, { level: 0 })[0]) > 4, '弱め：傾きは残る');
  assert.ok(slope(T.tidy(s, { level: 1 })[0]) < 0.2, 'ふつう：横になる');
  const s2 = [hand([[200, 400], [800, 510]], 8, 53)]; // 約10度
  assert.ok(slope(T.tidy(s2, { level: 1 })[0]) > 8, 'はっきりした傾きは、ふつうでは残る');
  assert.ok(slope(T.tidy(s2, { level: 2 })[0]) < 0.2, '強め：横になる');
  assert.deepEqual(T.LEVELS.map((l) => l.label), ['弱め', 'ふつう', '強め']);
});

test('整える：離れかけた端どうしはつながり、横線の途中に来る縦線は、ちょうど横線に届く。はっきり突き出た線は、そのまま', () => {
  const [a, b] = T.tidy([hand([[240, 260], [700, 256]], 10, 61), hand([[722, 280], [716, 780]], 10, 63)], usual);
  assert.ok(gap(last(a), first(b)) < 1.5, `端がつながる：${JSON.stringify([last(a), first(b)])}`);
  const [h, v] = T.tidy([hand([[200, 300], [800, 296]], 10, 65), hand([[506, 330], [498, 800]], 10, 67)], usual);
  assert.ok(Math.abs(first(v)[1] - h.d[1]) < 1.5, `縦線の上の端が、横線に届く：${first(v)[1]} と ${h.d[1]}`);
  const [h2, v2] = T.tidy([hand([[200, 400], [800, 396]], 10, 65), hand([[506, 220], [498, 800]], 10, 67)], usual);
  assert.ok(h2.d[1] - first(v2)[1] > 150, '十字の縦線は、短くしない');
});

test('整える：点・短い線・何もない文字でも壊れない。大きさ0の線は、点のまま', () => {
  assert.deepEqual(T.tidy([], usual), []);
  const [dot] = T.tidy([{ w: 46, d: [300, 300] }], usual);
  assert.deepEqual(dot.d, [300, 300]);
  const [same] = T.tidy([{ w: 46, d: [300, 300, 300, 300, 301, 300] }], usual);
  assert.equal(same.d.length, 2);
  const [two] = T.tidy([{ w: 46, d: [300, 300, 700, 300] }], usual);
  assert.deepEqual(two.d, [300, 300, 700, 300], 'もうまっすぐな線は、そのまま');
});

test('整える：でたらめな線でも、数が壊れず、点が増えすぎず、枠から飛び出さない', () => {
  const r = dice(99);
  for (let g = 0; g < 60; g++) {
    const strokes = [];
    for (let k = 0; k < 1 + Math.floor(r() * 7); k++) {
      const pts = [];
      let x = r() * 900 + 50;
      let y = r() * 900 + 50;
      for (let i = 0; i < 2 + Math.floor(r() * 9); i++) { pts.push([x, y]); x = Math.max(20, Math.min(980, x + (r() - 0.5) * 500)); y = Math.max(20, Math.min(980, y + (r() - 0.5) * 500)); }
      strokes.push(hand(pts, r() * 24, 1 + Math.floor(r() * 1e6), [26, 46, 72][Math.floor(r() * 3)]));
      if (r() < 0.2) strokes[strokes.length - 1].mir = true;
    }
    for (const level of [0, 1, 2]) {
      const out = T.tidy(strokes, { level });
      assert.equal(out.length, strokes.length);
      out.forEach((s, i) => {
        assert.ok(s.d.length >= 2 && s.d.length <= S.LIMITS.points * 2 && s.d.every((v) => Number.isInteger(v)), JSON.stringify(s.d).slice(0, 200));
        assert.ok(s.d.every((v) => v > -150 && v < 1150), `枠から大きくはみ出さない（${Math.min(...s.d)}〜${Math.max(...s.d)}）`);
        assert.equal(s.w, strokes[i].w);
        assert.equal(!!s.mir, !!strokes[i].mir, '左右対称の印は残る');
      });
      assert.deepEqual(S.normGlyphs([{ id: 'a', ch: 'あ', strokes: out }], () => 'x')[0].strokes.map((s) => s.d), out.map((s) => s.d), '保存しても、同じ線のまま');
    }
  }
});

test('整える：もう一度押しても、ほとんど変わらない', () => {
  const g = [hand([[180, 260], [820, 272]], 14, 71), hand([[500, 200], [508, 800]], 14, 73), hand([[480, 460], [220, 800]], 14, 75), hand(arc(620, 640, 120, 116, 0, 350), 10, 77)];
  const a = T.tidy(g, usual);
  const b = T.tidy(a, usual);
  a.forEach((s, i) => assert.ok(apart(s, b[i]) < 12, `${i + 1}本目：${apart(s, b[i]).toFixed(1)}`));
});

test('整える：1本だけのとき（描くたびに整える）は、ほかの線を動かさず、その線をほかの線に合わせる', () => {
  const base = { w: 46, d: [200, 300, 800, 300] };
  const [a, b] = T.tidy([base, hand([[506, 326], [496, 800]], 12, 81)], { level: 1, only: 1 });
  assert.equal(a, base, 'ほかの線は、同じもののまま');
  assert.ok(Math.abs(first(b)[1] - 300) < 1.5 && b.d[0] === b.d[b.d.length - 2], JSON.stringify(b.d));
});

test('整える：左右対称に描いた線は、まん中の線に近い端が、ちょうどまん中に来る（写しとつながる）', () => {
  const s = Object.assign(hand([[480, 220], [230, 760]], 10, 91), { mir: true });
  const [a] = T.tidy([s], usual);
  assert.equal(first(a)[0], 500);
  assert.ok(a.mir);
});

test('1本だけを直す：まっすぐに・なめらかに', () => {
  const s = hand(arc(500, 900, 420, 420, 230, 310), 12, 101);
  const line = T.fix(s, 'line');
  assert.equal(line.d.length, 4, '曲がった線も、端どうしを結ぶまっすぐな線になる');
  const zig = T.fix(hand([[200, 700], [420, 250], [640, 720], [820, 300]], 14, 103), 'line');
  assert.equal(P(zig).length, 6, '角は残る');
  const rough = hand([...Array(41)].map((_, i) => [200 + i * 15, 500 + Math.sin((i / 40) * Math.PI * 2) * 170]), 30, 105);
  const soft = T.fix(rough, 'curve');
  assert.ok(apart(soft, rough) < 40 && soft.d.every(Number.isInteger));
  assert.ok(T.fix({ w: 40, d: [5, 5] }, 'line').d.length === 2, '点は、そのまま');
});

test('書き順：線の順が画の順。左右対称の線は2画、まん中の線の上の線は1画', () => {
  const list = T.kaku([{ w: 40, d: [200, 200, 800, 200] }, { w: 40, d: [300, 300, 200, 700], mir: true }, { w: 40, d: [500, 200, 500, 800], mir: true }]);
  assert.deepEqual(list.map((q) => [q.i, q.c]), [[0, 0], [1, 0], [1, 1], [2, 0]]);
  assert.deepEqual(list[2].d, [700, 300, 800, 700], '写しは左右が逆');
});

test('書き順を決め直す：選んだ順になり、選ばなかった線は今の順で後ろに続く。向きも変えられる', () => {
  const s = [{ w: 40, d: [1, 1, 100, 1] }, { w: 41, d: [2, 2, 100, 2] }, { w: 42, d: [3, 3, 100, 3] }];
  const out = T.reorder(s, [{ k: 2 }, { k: 0, back: true }]);
  assert.deepEqual(out.map((x) => x.w), [42, 40, 41]);
  assert.deepEqual(out[1].d, [100, 1, 1, 1], '向きが逆');
  assert.deepEqual(s[0].d, [1, 1, 100, 1], '元の線は変えない');
  // 左右対称の組：続いていて向きが同じなら、左右対称のまま。間に別の線が入れば、2本に分ける
  const m = [{ w: 40, d: [300, 300, 200, 700], mir: true }, { w: 41, d: [100, 100, 900, 100] }];
  assert.deepEqual(T.reorder(m, [{ k: 2 }, { k: 0 }, { k: 1 }]), [{ w: 41, d: [100, 100, 900, 100] }, { w: 40, d: [300, 300, 200, 700], mir: true }]);
  const right = T.reorder(m, [{ k: 1 }, { k: 0 }]);
  assert.deepEqual(right[0], { w: 40, d: [700, 300, 800, 700], mir: true }, '右を先に書く形で、左右対称のまま');
  const cut = T.reorder(m, [{ k: 0 }, { k: 2 }, { k: 1 }]);
  assert.deepEqual(cut.map((x) => !!x.mir), [false, false, false]);
  assert.equal(cut.length, 3);
});

test('書き順の番号：書きはじめの近くに置き、番号どうしは重ねず、線にもできるだけ重ねない', () => {
  const list = T.kaku([{ w: 46, d: [200, 300, 800, 300] }, { w: 46, d: [500, 150, 500, 850] }, { w: 46, d: [480, 420, 220, 760] }, { w: 46, d: [520, 420, 780, 760] }]);
  const n = T.numberAt(list, 66);
  assert.deepEqual(n.map((m) => m.n), [1, 2, 3, 4]);
  n.forEach((m, i) => {
    assert.ok(gap([m.x, m.y], list[i].d) < 130, `${m.n}：始めの近く`);
    n.slice(i + 1).forEach((q) => assert.ok(gap([m.x, m.y], [q.x, q.y]) > 60, `${m.n} と ${q.n} が重ならない`));
    list.forEach((q) => { for (let k = 0; k + 3 < q.d.length; k += 2) assert.ok(segDist([m.x, m.y], [q.d[k], q.d[k + 1]], [q.d[k + 2], q.d[k + 3]]) > 40, `${m.n} が線に重ならない`); });
  });
});

test('書き順の図：1画ずつの枠が画の数だけ並ぶ。読み・意味の文字は、安全な形で入る', () => {
  const g = { ch: '<火>', name: '炎&光', strokes: [{ w: 46, d: [200, 300, 800, 300] }, { w: 46, d: [500, 150, 500, 850] }, { w: 46, d: [500, 500] }] };
  const s = T.orderSvg(g);
  assert.equal((s.match(/<rect /g) || []).length, 1 + 1 + 3, '下地・全体・1画ずつ');
  assert.ok(s.includes('「&lt;火&gt;」の書き順（3画）') && s.includes('炎&amp;光'));
  assert.ok(!/NaN|undefined|Infinity/.test(s));
  assert.equal((s.match(/<circle /g) || []).length, 2, '書きはじめの白い点は、線の画だけ（点だけの画には付けない）');
  const many = T.orderSvg({ ch: '', name: '', strokes: Array.from({ length: 40 }, (_, i) => ({ w: 26, d: [100 + i * 18, 100, 100 + i * 18, 900] })) });
  assert.ok(many.includes('書き順（40画）') && !/NaN|undefined/.test(many));
  const h = +/height="([\d.]+)"/.exec(many)[1];
  const ys = [...many.matchAll(/<rect x="[\d.]+" y="([\d.]+)" width="190"/g)].map((m) => +m[1]);
  assert.equal(ys.length, 40);
  assert.ok(Math.max(...ys) + 190 < h, '全部の枠が、図の中に入る');
});

test('まん中に置く：見た目の範囲のまん中が、枠のまん中に来る。左右対称の線があるときは、上下だけ動かす', () => {
  const s = [{ w: 40, d: [100, 100, 300, 300] }];
  const b = T.bounds(T.center(s));
  assert.ok(Math.abs((b.x0 + b.x1) / 2 - 500) <= 1 && Math.abs((b.y0 + b.y1) / 2 - 500) <= 1);
  const c = T.center(T.center(s));
  assert.deepEqual(c, T.center(s), 'もうまん中なら、変えない');
  const [m] = T.center([{ w: 40, d: [300, 100, 400, 300], mir: true }]);
  assert.deepEqual([m.d[0], m.d[2]], [300, 400], '横には動かさない');
  assert.equal((m.d[1] + m.d[3]) / 2, 500);
});

test('言葉を組む：長い言葉は、決めた文字数で折り返す（縦書きは右の列から）', () => {
  const g = [{ id: 'a', ch: 'あ', name: '', note: '', strokes: [{ w: 40, d: [100, 100, 900, 900] }] }];
  const one = S.wordLayout('ああああああ', g, { cell: 100 });
  assert.equal(one.rows, 1);
  const L = S.wordLayout('ああああああ', g, { cell: 100, max: 4 });
  assert.equal(L.rows, 2);
  assert.deepEqual(L.prims.map((p) => p.y), [50, 50, 50, 50, 180, 180]);
  assert.ok(L.width <= 4 * 108 && L.height === 230);
  const v = S.wordLayout('ああああああ', g, { cell: 100, max: 4, vertical: true });
  assert.ok(v.prims[0].x > v.prims[5].x, '縦書きは、右から左へ');
  const sp = S.wordLayout('ああああ ああ', g, { cell: 100, max: 4 });
  assert.equal(sp.prims[4].x, 50, '折り返した行の頭に、空きを残さない');
});
