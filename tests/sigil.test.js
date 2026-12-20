// 造語の文字・魔法陣のテスト（npm test または node --test tests/sigil.test.js）
const test = require('node:test');
const assert = require('node:assert/strict');
require('../js/sigil.js');
const S = globalThis.Tsuzuri.Sigil;
let seq = 0;
const mk = (p) => p + 'id' + (seq++);
const G = (ch, strokes, w) => ({ id: mk('g'), ch, name: '', note: '', strokes: strokes.map((d) => ({ w: w || 50, d })) });

test('線：まっすぐな所は間引き、角と端は残す。なめらかなパスにする', () => {
  const line = [];
  for (let i = 0; i <= 100; i++) line.push(100 + i * 5, 300);
  assert.deepEqual(S.simplify(line, 1.5), [100, 300, 600, 300], 'まっすぐなら端の2点だけ');
  const corner = [];
  for (let i = 0; i <= 50; i++) corner.push(100 + i * 4, 100);
  for (let i = 1; i <= 50; i++) corner.push(300, 100 + i * 4);
  const s = S.simplify(corner, 1.5);
  assert.equal(s.length, 6, '角は残る');
  assert.deepEqual(s.slice(2, 4), [300, 100]);
  assert.match(S.strokeD([10, 20]), /^M10 20l0\.1 0$/, '点は小さな点');
  const d = S.strokeD([0, 0, 100, 0, 100, 100, 200, 100]);
  assert.ok(d.startsWith('M0 0Q') && d.endsWith('L200 100'), d);
  assert.ok(!/NaN|undefined/.test(d));
});

test('消しゴム：線に触れたか（太さの半分まで）。対称に描いた線は、まわした所でも当たる', () => {
  const st = { w: 40, d: [500, 100, 500, 300] };
  assert.ok(S.hitStroke(st, 515, 200, 0));
  assert.ok(!S.hitStroke(st, 540, 200, 0));
  assert.ok(S.hitStroke(st, 540, 200, 25), 'ゆとりを足せば当たる');
  const rep = { w: 20, d: [500, 100, 500, 200], rep: 4 };
  assert.ok(S.hitStroke(rep, 850, 500, 2), '90度まわした所（右）');
  assert.ok(S.hitStroke(rep, 500, 850, 2), '180度まわした所（下）');
  assert.ok(!S.hitStroke(rep, 700, 700, 2));
  const mir = { w: 20, d: [300, 300, 400, 300], mir: true };
  assert.ok(S.hitStroke(mir, 650, 300, 2), '左右反転の写し');
  assert.equal(S.strokeCopies({ w: 10, d: [1, 2], rep: 6, mir: true }).length, 12);
});

test('読み込んだ文字・魔法陣のデータを安全な形にそろえる（壊れた値・上限・重なる id）', () => {
  const glyphs = S.normGlyphs([
    { id: 'a1', ch: 'ア\nイ', name: 5, strokes: [{ w: 999, d: [1.4, 2.6, 'x', 3, NaN, 4, 2000, -900] }, { d: [] }, 'bad', { w: 10, d: [null, null] }] },
    { id: 'a1', ch: 'カ', strokes: [] },
    { id: '<script>', strokes: [{ d: [1, 2], rep: 99, mir: 'yes' }] },
    null, 'x',
  ], mk);
  assert.equal(glyphs.length, 3);
  assert.equal(glyphs[0].ch, 'アイ', '改行は取る');
  assert.equal(glyphs[0].name, '5');
  assert.deepEqual(glyphs[0].strokes, [{ w: 200, d: [1, 3, 1200, -200] }], '数でない点は捨て、太さと位置は範囲に収める');
  assert.notEqual(glyphs[1].id, 'a1', '重なる id は作り直す');
  assert.ok(/^[A-Za-z0-9_-]+$/.test(glyphs[2].id));
  assert.deepEqual(glyphs[2].strokes[0], { w: 40, d: [1, 2], rep: 24 }, 'まわす数は24まで・mir は true のときだけ');
  const many = S.normGlyphs(Array.from({ length: 400 }, () => ({ strokes: [] })), mk);
  assert.equal(many.length, S.LIMITS.glyphs);

  const [c] = S.normCircles([{
    id: 'c1', name: 'x'.repeat(100), term: 'bad id!', color: 'red', bg: 'zzz', rot: 999,
    theory: { elements: ['火', ' 水 ', '', 3, 'x'.repeat(50)], curb: 'yes', coreShape: 'blob', source: 'evil' },
    layers: [{ t: 'ring', r: 9, w: -3 }, { t: 'nope' }, { t: 'star', n: 2.6, k: 'a', arrow: 1 }, { t: 'band', text: 'あ\nい', rep: false }, { t: 'marks', shape: 'zzz', labels: ['一', 2, null] }],
    ink: [{ w: 8, d: [1, 1, 2, 2], rep: 6 }], manual: true,
  }], mk);
  assert.equal(c.name.length, 60);
  assert.equal(c.term, '');
  assert.equal(c.color, '');
  assert.equal(c.bg, 'paper');
  assert.equal(c.rot, 180);
  assert.deepEqual(c.theory.elements, ['火', '水', '3', 'x'.repeat(24)]);
  assert.equal(c.theory.curb, false);
  assert.equal(c.theory.coreShape, 'circle');
  assert.equal(c.theory.source, '');
  assert.deepEqual(c.layers.map((l) => l.t), ['ring', 'star', 'band', 'marks'], '知らない層は捨てる');
  assert.equal(c.layers[0].r, 1.05);
  assert.equal(c.layers[0].w, 1);
  assert.equal(c.layers[1].n, 3);
  assert.equal(c.layers[1].k, 2, '数でない値は初めの値');
  assert.equal(c.layers[1].arrow, false, 'チェックは true/false だけ');
  assert.equal(c.layers[2].text, 'あ い');
  assert.equal(c.layers[2].rep, false);
  assert.equal(c.layers[3].shape, 'cross');
  assert.deepEqual(c.layers[3].labels, ['一', '2', '']);
  assert.equal(c.ink[0].rep, 6);
  assert.equal(c.manual, true);
});

test('言葉を造語の文字に分ける：長い読みから先に当てる・ひらがなでも当たる・ない字は印を付ける', () => {
  const glyphs = [G('ファ', [[0, 0, 1, 1]]), G('ファイア', [[0, 0, 1, 1]]), G('ア', [[0, 0, 1, 1]]), G('イ', [[0, 0, 1, 1]]), G('火', [[0, 0, 1, 1]]), G('空', [])];
  const seg = S.segment('ふぁいあ火 ファイアー空', glyphs);
  assert.deepEqual(seg.map((x) => (x.glyph ? '[' + x.glyph.ch + ']' : x.space ? '_' : x.ch + '?')), ['[ファイア]', '[火]', '_', '[ファイア]', 'ー?', '空?'], '線のない文字は使わない');
  assert.deepEqual(S.missingChars('アカ・サ、ア', glyphs), ['カ', 'サ'], '記号は数えない');
  assert.equal(S.key('Ａｂｃ　ｱ'), 'abcア', '全角英字・半角カナもそろえる');
});

test('設定の文から属性の並びと数を読む（「第二属性」「二つの属性を持つ」は数に入れない）', () => {
  const r = S.readElementText('この世界には火・水・風・土の四大元素がある。彼は第二属性も使える。二つの属性を持つ者は稀だ。魔法は七属性に分かれる。');
  assert.deepEqual(r.lists, [['火', '水', '風', '土']], '前に付いた文を除く');
  assert.deepEqual(r.counts.map((x) => x.n), [4, 7]);
  assert.equal(S.parseCount('十二'), 12);
  assert.equal(S.parseCount('二十'), 20);
  assert.equal(S.parseCount('12'), 12);
  const p = {
    rules: { world: '光・闇・炎の三属性', setting: { elements: [{ name: '星晶' }, { name: '霊銀' }] } },
    entries: [
      { type: 'term', name: '火', fields: { kind: '属性' } },
      { type: 'term', name: '水', fields: { kind: '魔法の属性' } },
      { type: 'term', name: '剣', fields: { kind: 'アイテム', desc: '雷・氷の二属性を宿す' } },
      { type: 'character', name: '風', fields: { kind: '属性' } },
    ],
  };
  const src = S.elementSources(p);
  assert.deepEqual(src.map((s) => [s.from, s.names.join('・')]), [['terms', '火・水'], ['world', '光・闇・炎'], ['world', '雷・氷'], ['setting', '星晶・霊銀']]);
});

test('理論から組み立てる：五行は外周を巡る矢印と、ひとつ飛ばしの星形の矢印', () => {
  const c = S.newCircle(mk, { preset: 'wuxing' });
  const t = c.layers.map((l) => l.t);
  assert.ok(t.includes('flow') && t.includes('nodes'));
  const star = c.layers.find((l) => l.t === 'star');
  assert.deepEqual([star.n, star.k, star.arrow, star.dash], [5, 2, true, false]);
  assert.deepEqual(c.layers.find((l) => l.t === 'nodes').labels, ['木', '火', '土', '金', '水']);
  assert.ok(!t.includes('spokes'), '五行の図には中心からの線はない');
  // 星形の辺は5本（帯や点の円で切れても、向きの矢印は5つ）
  const prims = S.scene(c, []);
  assert.equal(prims.filter((p) => p.k === 'path' && p.fill).length, 10, '星形の矢印5つ＋巡る矢印5つ');
  // 四元素：向かい合う元素を点線の直径で結ぶ（4つなら2本）。あいだの言葉は性質
  const four = S.newCircle(mk, { preset: 'four' });
  const opp = four.layers.find((l) => l.t === 'star');
  assert.deepEqual([opp.n, opp.k, opp.dash], [4, 2, true]);
  assert.deepEqual(four.layers.find((l) => l.t === 'marks').labels, ['熱', '湿', '冷', '乾']);
  const lines = S.scene({ layers: [opp], rot: 0 }, []).filter((p) => p.k === 'line');
  assert.equal(lines.length, 2, '直径は1本ずつ（重ねて描かない）');
  // 奇数の属性では対立を作らない
  const odd = S.fromTheory({ elements: ['a', 'b', 'c'], oppose: true, curb: true });
  assert.ok(!odd.some((l) => l.t === 'star'), '3つでは対立も星形も作らない');
  // 詠唱・守りの名は帯、中心の語は中心
  const full = S.fromTheory({ elements: ['火', '水', '風', '土', '光', '闇'], ward: '守', chant: '詠唱', core: '核', coreShape: 'square', dirs: true, corners: true });
  const bands = full.filter((l) => l.t === 'band');
  assert.deepEqual(bands.map((l) => l.text), ['守', '詠唱']);
  assert.ok(bands[0].r > bands[1].r, '守りの名が外側');
  assert.equal(full.find((l) => l.t === 'core').text, '核');
  assert.ok(full.some((l) => l.t === 'corners') && full.some((l) => l.t === 'marks' && l.shape === 'cross' && l.n === 4));
  // 帯どうし・点の円と帯が重ならない
  const nodes = full.find((l) => l.t === 'nodes');
  assert.ok(nodes.r - nodes.s > bands[0].r, '点の円は守りの帯の外');
  assert.ok(bands[0].r - bands[0].h > bands[1].r, '帯は重ならない');
});

test('線は文字の帯・点の円・中心の中を通らない（輪と円板を切り抜く）', () => {
  const segs = S.cutSegment(200, 500, 800, 500, [{ cx: 500, cy: 500, r0: 100, r1: 200 }]);
  assert.equal(segs.length, 3);
  const xs = segs.map((s) => [Math.round(s[0]), Math.round(s[2])]);
  assert.deepEqual(xs, [[200, 300], [400, 600], [700, 800]]);
  assert.deepEqual(S.cutSegment(0, 0, 10, 0, [{ cx: 500, cy: 500, r0: 0, r1: 50 }]).length, 1, '離れた穴は関係ない');
  assert.equal(S.cutSegment(450, 500, 550, 500, [{ cx: 500, cy: 500, r0: 0, r1: 80 }]).length, 0, '全部が穴の中なら描かない');
  // 星形の辺が帯を横切るとき、帯の中の部分は描かない
  const c = { rot: 0, layers: [{ t: 'band', r: 0.6, h: 0.1, text: '', rep: true, script: false, w: 3 }, { t: 'star', r: 0.9, n: 5, k: 2, rot: 0, w: 3, arrow: false, dash: false }] };
  const R = S.R;
  S.scene(c, []).filter((p) => p.k === 'line').forEach((ln) => {
    [[ln.x1, ln.y1], [ln.x2, ln.y2], [(ln.x1 + ln.x2) / 2, (ln.y1 + ln.y2) / 2]].forEach(([x, y]) => {
      const d = Math.hypot(x - 500, y - 500);
      assert.ok(!(d > 0.5 * R + 0.5 && d < 0.6 * R - 0.5), '帯の中に線がない');
    });
  });
  // 点の円にかかる円の線は、点の円の中で切れる（弧になる）
  const ring = S.scene({ rot: 0, layers: [{ t: 'ring', r: 0.9, w: 4 }, { t: 'nodes', r: 0.9, n: 4, s: 0.08, rot: 0, w: 3, labels: [], script: false }] }, []);
  const arcs = ring.filter((p) => p.k === 'path' && /A/.test(p.d));
  assert.equal(arcs.length, 4, '4つの点の円の間に4本の弧');
});

test('帯の文字：くり返して一周させる・入りきらないときは詰めて知らせる', () => {
  const band = { t: 'band', r: 0.8, h: 0.12, text: 'アイウ', rep: true, script: false, w: 3 };
  const prims = S.scene({ rot: 0, layers: [band] }, []);
  const texts = prims.filter((p) => p.k === 'text');
  assert.ok(texts.length >= 30 && texts.length % 3 === 0, 'くり返して一周（' + texts.length + '字）');
  assert.ok(prims.some((p) => p.k === 'circle' && p.fill), '区切りの点');
  const long = { t: 'band', r: 0.3, h: 0.05, text: 'あ'.repeat(200), rep: false, script: false, w: 3 };
  const fit = S.bandFit(long, []);
  assert.ok(fit.count > fit.capacity);
  const msgs = S.check({ theory: S.normTheory({}), layers: [S.normLayer(long)] }, [], null).map((x) => x.msg);
  assert.ok(msgs.some((m) => /入りきらない/.test(m)), msgs.join('|'));
  // 造語の文字があれば、その文字で書く（文字の上を外に向ける）
  const glyphs = [G('ア', [[100, 100, 900, 900]])];
  const gp = S.scene({ rot: 0, layers: [Object.assign({}, band, { script: true, text: 'ア' })] }, glyphs).filter((p) => p.k === 'glyph');
  assert.ok(gp.length > 5);
  assert.ok(Math.abs(gp[0].rot - 0) < 1e-9, '真上の文字はまっすぐ');
});

test('照らし合わせ：属性の数・対立・抑える・星形の形・設定の文の数・用語の増減・造語の文字がない字', () => {
  const check = (theory, layers, glyphs, p, extra) => S.check(Object.assign({ theory: S.normTheory(theory), layers: layers || S.fromTheory(theory) }, extra || {}), glyphs || [], p || null).map((x) => x.msg);
  assert.ok(check({ elements: ['a', 'b', 'c', 'd', 'e'], oppose: true }).some((m) => /奇数/.test(m)));
  assert.ok(check({ elements: ['a', 'b', 'c', 'd'], curb: true }).some((m) => /対立」と同じ/.test(m)));
  assert.ok(check({ elements: ['a', 'b', 'c'], curb: true }).some((m) => /5つ以上/.test(m)));
  const six = check({ elements: ['a'] }, [S.normLayer({ t: 'star', n: 6, k: 2 })]);
  assert.ok(six.some((m) => /三角形2つ/.test(m) || /3角の形が2つ/.test(m)), six.join('|'));
  assert.ok(!check({ elements: ['a'] }, [S.normLayer({ t: 'star', n: 5, k: 2 })]).some((m) => /重なった/.test(m)), '{5/2} は一筆で描ける');
  const th = { elements: ['火', '水', '風', '土', '光', '闇'] };
  const nodes5 = [S.normLayer({ t: 'nodes', n: 5 })];
  assert.ok(check(th, nodes5).some((m) => /点の円の数（5）/.test(m)));
  // 世界観メモに「七属性」とあるのに6つ
  assert.ok(check(th, null, [], { rules: { world: 'この世界の魔法は七属性。' }, entries: [] }).some((m) => /世界観メモに「七属性」/.test(m)));
  // 用語にした属性が増えた
  const p = { rules: {}, entries: [{ id: 't1', type: 'term', name: '火', fields: { kind: '属性' } }, { id: 't2', type: 'term', name: '水', fields: { kind: '属性' } }, { id: 't3', type: 'term', name: '雷', fields: { kind: '属性' } }] };
  const drift = check({ elements: ['火', '水'], source: 'terms' }, null, [], p);
  assert.ok(drift.some((m) => /陣にない属性があります：雷/.test(m)), drift.join('|'));
  // 結んだ用語（魔法）の説明に「四大元素」とある
  const p2 = { rules: {}, entries: [{ id: 'm1', type: 'term', name: '炎陣', fields: { kind: '魔法', desc: '四大元素の力を束ねる', rule: '' } }] };
  assert.ok(check({ elements: ['a', 'b', 'c', 'd', 'e'] }, null, [], p2, { term: 'm1' }).some((m) => /用語「炎陣」に「四大元素」/.test(m)));
  // 造語の文字がまだない字
  const glyphs = [G('ア', [[0, 0, 1, 1]])];
  const miss = check({ elements: ['ア', 'イ'], chant: 'アウ' }, null, glyphs);
  assert.ok(miss.some((m) => /まだない字.*イ・ウ|まだない字.*ウ・イ/.test(m)), miss.join('|'));
  assert.ok(check({ elements: ['ア', 'イ'] }).some((m) => /読みを付けると/.test(m)), '文字が1つもなければ、描き方を案内');
});

test('SVG：形が正しい・不正な数がない・文字は文字として書く・透明にできる', () => {
  const glyphs = [G('ア', [[250, 880, 560, 120], [405, 500, 760, 500], [760, 500, 760, 880]])];
  ['four', 'wuxing', 'six'].forEach((preset) => {
    const c = S.newCircle(mk, { preset, theory: { chant: 'ア<b>&"\'', ward: 'アア', core: 'ア', dirs: true, corners: true } });
    c.ink = [{ w: 8, d: [100, 100, 200, 150, 300, 100], rep: 6, mir: true }];
    const svg = S.circleSvg(c, glyphs, { size: 600 });
    assert.ok(svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg"') && svg.endsWith('</svg>'));
    assert.ok(!/NaN|undefined|Infinity/.test(svg), preset);
    assert.ok(!/<b>/.test(svg) && /&lt;/.test(svg) && /&amp;/.test(svg) && /&quot;/.test(svg), '文字はエスケープ');
    assert.ok(/<rect /.test(svg));
    assert.ok(!/<rect /.test(S.circleSvg(c, glyphs, { transparent: true })), '透明なら背景を描かない');
    // タグの開きと閉じが合う
    const open = (svg.match(/<(g|svg|text)[\s>]/g) || []).length;
    const close = (svg.match(/<\/(g|svg|text)>/g) || []).length;
    assert.equal(open, close);
  });
  const w = S.wordSvg('アカ', glyphs, { cell: 100 });
  assert.ok(/<path /.test(w) && /カ<\/text>/.test(w) && !/NaN/.test(w));
  const L = S.wordLayout('ア ア', glyphs, { cell: 100, vertical: true });
  assert.equal(L.width, 100);
  assert.ok(L.height > 200 && L.missing === 0);
  assert.ok(S.glyphSvg(glyphs[0], { size: 64 }).includes('width="64"'));
});
