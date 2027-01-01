// 地図だけの横画面と、地図を画面いっぱいに固定する所（js/mapfull.js）のテスト
// （node --test tests/mapfull.test.js）
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');

// ───── 画面の代わり（この部品が触るぶんだけ） ─────
const cls = new Set();
const handlers = {};
const root = {
  classList: {
    add: (c) => cls.add(c), remove: (c) => cls.delete(c), contains: (c) => cls.has(c),
  },
};
globalThis.document = {
  documentElement: root,
  fullscreenElement: null,
  addEventListener: (k, fn) => { (handlers[k] = handlers[k] || []).push(fn); },
  removeEventListener: (k, fn) => { handlers[k] = (handlers[k] || []).filter((x) => x !== fn); },
  querySelector: () => null,
};
globalThis.window = { Tsuzuri: {} };
const NS = globalThis.window.Tsuzuri;

// js/shape.js と js/immersive.js の代わり。どの場合にどうなるかを、1 つずつ変えて確かめる
const shape = { asPcOn: false, hostFullOn: false, canTurnOn: true, turned: '', keep: '', released: 0, asked: [] };
NS.Shape = {
  asPc: () => shape.asPcOn,
  hostFull: () => shape.hostFullOn,
  canTurn: () => shape.canTurnOn,
  get turned() { return shape.turned; },
  get keep() { return shape.keep; },
  get chosen() { return shape.turned || shape.keep; },
  turn: (to) => { shape.asked.push(to); shape.turned = to; return Promise.resolve(true); },
  release: () => { shape.released++; shape.turned = ''; },
};
const imm = { supportedOn: true, wantedOn: false, entered: 0, exited: 0, enterOk: true };
NS.Immersive = {
  supported: () => imm.supportedOn,
  wanted: () => imm.wantedOn,
  enter: () => { imm.entered++; document.fullscreenElement = imm.enterOk ? root : null; return Promise.resolve(imm.enterOk); },
  exit: () => { imm.exited++; document.fullscreenElement = null; },
};
// UI.closeOnBack の代わり（Android の「戻る」）
const back = { watched: [], stopped: 0, fire: null };
NS.UI = {
  closeOnBack: (el, onClose) => {
    back.watched.push(el);
    back.fire = onClose;
    return () => { back.stopped++; };
  },
};

require('../js/mapfull.js');
const F = NS.MapFull;

/** それぞれのテストを、同じところから始める */
function reset() {
  cls.clear();
  document.fullscreenElement = null;
  Object.assign(shape, { asPcOn: false, hostFullOn: false, canTurnOn: true, turned: '', keep: '', released: 0, asked: [] });
  Object.assign(imm, { supportedOn: true, wantedOn: false, entered: 0, exited: 0, enterOk: true });
  Object.assign(back, { watched: [], stopped: 0, fire: null });
}
const fakeBar = { tag: 'bar' };
const settle = () => new Promise((r) => setTimeout(r, 0));

// ───── 画面いっぱい ─────

test('はじめは、画面いっぱいではない', () => {
  reset();
  assert.equal(F.full, false);
});

test('画面いっぱいにすると印が付き、戻すと消える', () => {
  reset();
  assert.equal(F.setFull(true, fakeBar), true);
  assert.equal(F.full, true);
  assert.ok(cls.has('map-full'), 'html に map-full が付く');
  assert.equal(F.setFull(false), false);
  assert.equal(F.full, false);
  assert.ok(!cls.has('map-full'));
});

test('同じ状態にしようとしたときは、何もしない', () => {
  reset();
  F.setFull(true, fakeBar);
  const n = imm.entered;
  F.setFull(true, fakeBar);
  assert.equal(imm.entered, n, '2 回目は全画面を頼み直さない');
  F.setFull(false);
});

test('切り替え（toggleFull）で、行ったり来たりできる', () => {
  reset();
  assert.equal(F.toggleFull(fakeBar), true);
  assert.equal(F.toggleFull(fakeBar), false);
  assert.equal(F.full, false);
});

test('画面いっぱいにすると、全画面も頼む', async () => {
  reset();
  F.setFull(true, fakeBar);
  await settle();
  assert.equal(imm.entered, 1);
  F.setFull(false);
  assert.equal(imm.exited, 1, '自分で全画面にしたぶんは、戻すときにやめる');
});

test('設定でいつも全画面にしている人は、戻しても全画面のまま', async () => {
  reset();
  imm.wantedOn = true;
  F.setFull(true, fakeBar);
  await settle();
  F.setFull(false);
  assert.equal(imm.exited, 0, '設定の全画面には、手を出さない');
});

test('横画面のための全画面も、戻すときにやめない', async () => {
  reset();
  F.setFull(true, fakeBar);
  await settle();
  shape.turned = 'landscape'; // 画面いっぱいの間に、横画面にした
  F.setFull(false);
  assert.equal(imm.exited, 0, '横画面が続くので、全画面もそのまま');
});

test('前から全画面だったときは、戻しても全画面をやめない', () => {
  reset();
  document.fullscreenElement = root; // 先に全画面になっていた
  F.setFull(true, fakeBar);
  assert.equal(imm.entered, 0, 'もう全画面なので、頼まない');
  F.setFull(false);
  assert.equal(imm.exited, 0);
});

test('全画面にできなかったときも、夢筆の帯は隠したままにする', async () => {
  reset();
  imm.enterOk = false;
  F.setFull(true, fakeBar);
  await settle();
  assert.equal(F.full, true, '帯は隠れている');
  F.setFull(false);
});

test('Android の「戻る」で、もとの画面に戻る', () => {
  reset();
  F.setFull(true, fakeBar);
  assert.equal(back.watched.length, 1, '札を見張る');
  assert.equal(back.watched[0], fakeBar);
  back.fire();
  assert.equal(F.full, false, '「戻る」で、画面いっぱいをやめる');
});

test('戻すと、「戻る」の見張りもやめる', () => {
  reset();
  F.setFull(true, fakeBar);
  F.setFull(false);
  assert.equal(back.stopped, 1);
});

test('描き直したときは、新しい札に見張りをつなぎ直す', () => {
  reset();
  F.setFull(true, fakeBar);
  const other = { tag: 'new' };
  F.rearm(other);
  assert.equal(back.watched[back.watched.length - 1], other);
  F.setFull(false);
});

test('画面いっぱいでないときは、つなぎ直さない', () => {
  reset();
  F.rearm(fakeBar);
  assert.equal(back.watched.length, 0);
});

// ───── 端末でできること ─────

test('ふつうの端末では、端末のバーまで隠せる', () => {
  reset();
  assert.equal(F.canFull(), true);
  assert.match(F.why(), /端末の上下のバーを隠します/);
});

test('全画面のしくみが無いブラウザでは、夢筆の帯だけを隠す', () => {
  reset();
  imm.supportedOn = false;
  assert.equal(F.canFull(), false);
  assert.match(F.why(), /夢筆の帯だけを隠します/);
});

test('パソコンの形で見ている間は、端末のバーを隠さない', () => {
  reset();
  shape.asPcOn = true;
  assert.equal(F.canFull(), false);
  assert.match(F.why(), /パソコンの形/);
});

test('ほかのアプリの中のブラウザでは、そのことを書く', () => {
  reset();
  shape.hostFullOn = true;
  assert.match(F.why(), /ほかのアプリの中のブラウザ/);
});

// ───── 地図だけの横画面 ─────

test('横画面は、js/shape.js に頼む（設定は変えない）', async () => {
  reset();
  assert.equal(await F.turn(), true);
  assert.deepEqual(shape.asked, ['landscape']);
  assert.equal(F.turnedNow(), true);
  assert.equal(shape.keep, '', '設定の「画面の向き」は、そのまま');
});

test('縦に戻すと、ボタンで決めた向きだけをやめる', async () => {
  reset();
  await F.turn();
  assert.equal(F.upright(), true);
  assert.equal(shape.released, 1);
  assert.equal(F.turnedNow(), false);
});

test('設定で「横画面」を選んでいる人のぶんは、ここでは変えない', () => {
  reset();
  shape.keep = 'landscape';
  assert.equal(F.upright(), false);
  assert.equal(shape.released, 0, '設定の向きは、設定から変えてもらう');
});

test('向きを決められない端末では、ボタンを出さない', () => {
  reset();
  shape.canTurnOn = false;
  assert.equal(F.canTurn(), false);
});

// ───── 地図の画面を出るとき ─────

test('地図を出ると、横画面も画面いっぱいも元に戻る', async () => {
  reset();
  F.setFull(true, fakeBar);
  await F.turn();
  await settle();
  F.leave();
  assert.equal(F.full, false);
  assert.equal(F.turnedNow(), false);
  assert.equal(shape.released, 1);
});

test('描き直すだけのときは、そのまま（stay）', async () => {
  reset();
  F.setFull(true, fakeBar);
  await F.turn();
  await settle();
  F.leave(true);
  assert.equal(F.full, true);
  assert.equal(F.turnedNow(), true);
  F.leave();
});

test('全画面が外から解けても、画面いっぱいは続く（自分で戻すまで、そのまま）', async () => {
  reset();
  F.setFull(true, fakeBar);
  await settle();
  document.fullscreenElement = null;
  (handlers.fullscreenchange || []).forEach((fn) => fn());
  assert.equal(F.full, true, '帯は隠れたまま');
  F.setFull(false);
  assert.equal(imm.exited, 0, 'もう全画面ではないので、やめる相手がいない');
});

// ───── ファイルのつながり ─────

test('画面の形のファイルが、index.html と sw.js に入っている', () => {
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.ok(html.includes('js/mapfull.js'), 'index.html に js/mapfull.js');
  const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  assert.ok(sw.includes('js/mapfull.js'), 'sw.js に js/mapfull.js');
});

test('地図の画面に、2 つのボタンと戻す札がある', () => {
  const src = fs.readFileSync(path.join(ROOT, 'js/views/map.js'), 'utf8');
  assert.ok(src.includes("class: 'map-turn zoom-ok'"), '「横画面」のボタン');
  assert.ok(src.includes("class: 'map-big zoom-ok'"), '「画面いっぱい」のボタン');
  assert.ok(src.includes('mapfull-bar'), '戻し方を出す札');
  assert.ok(src.includes('FULL.leave()'), '地図を出たら元に戻す');
  assert.ok(src.includes('function syncScreen()'), 'ボタンの文を今の様子に合わせる');
});

test('Esc は、下書きや選んだ物を先に終わらせてから、画面いっぱいをやめる', () => {
  const src = fs.readFileSync(path.join(ROOT, 'js/views/map.js'), 'utf8');
  const i = src.indexOf("if (e.key === 'Escape') {\n      // 下書き");
  assert.ok(i > 0, '地図の画面の Esc の所がある');
  const block = src.slice(i, src.indexOf('\n    }', i));
  const draft = block.indexOf('M.draft');
  const sel = block.indexOf('M.sel.length || M.vertex');
  const full = block.indexOf('FULL.full');
  assert.ok(draft >= 0 && sel > draft && full > sel, '下書き → 選んだ物 → 画面いっぱい、の順で見る');
  const mf = fs.readFileSync(path.join(ROOT, 'js/mapfull.js'), 'utf8');
  assert.ok(!/addEventListener\('keydown'/.test(mf), 'Esc の見張りは二重に持たない（地図の画面だけが見る）');
});

test('画面いっぱいの見た目が、css にある', () => {
  const css = fs.readFileSync(path.join(ROOT, 'css/app.css'), 'utf8');
  assert.ok(css.includes('html.map-full #sidebar'), '画面を切り替える列を隠す');
  assert.ok(css.includes('html.map-full #topbar'), '上の帯を隠す');
  assert.ok(css.includes('html.map-full .map-topbar'), '地図の道具の帯を隠す');
  assert.ok(css.includes('.mapfull-bar'), '戻す札の見た目');
  assert.ok(!/html\.map-full[^{]*\.map-tools[^{]*\{[^}]*display:\s*none/.test(css), '道具の列は隠さない（選ぶ・動かす・拡大が使えるように）');
});

// ───── 札をたたむ（本人の言葉：「この時に、押したら折りたたまれるみたいな機能を作ってください」2027-01-01） ─────
test('札は、たたむ・開くを繰り返せる', () => {
  const bar = { classList: { list: new Set(), toggle(c, on) { if (on) this.list.add(c); else this.list.delete(c); }, remove(c) { this.list.delete(c); }, contains(c) { return this.list.has(c); } } };
  NS.MapFull.setFolded(false, bar);
  assert.equal(NS.MapFull.folded, false, 'はじめは開いている');
  NS.MapFull.toggleFold(bar);
  assert.equal(NS.MapFull.folded, true, '1 回押すと、たたまれる');
  assert.ok(bar.classList.contains('folded'), '札に folded が付く');
  NS.MapFull.toggleFold(bar);
  assert.equal(NS.MapFull.folded, false, 'もう一度押すと、元に戻る');
  assert.ok(!bar.classList.contains('folded'), 'folded が外れる');
  // 同じ値をもう一度入れても、札の見た目はその値に合う
  NS.MapFull.setFolded(false, bar);
  assert.ok(!bar.classList.contains('folded'), '開いたままにできる');
  NS.MapFull.setFolded(true, bar);
  NS.MapFull.setFolded(true, bar);
  assert.ok(bar.classList.contains('folded'), 'たたんだままにできる');
  NS.MapFull.setFolded(false, bar);
});

test('たたむボタンの矢印は、たたむ向きを指す（持つ手で左に寄るときは逆）', () => {
  NS.MapFull.setFolded(false);
  const openRight = NS.MapFull.foldLook(false);
  const openLeft = NS.MapFull.foldLook(true);
  assert.equal(openRight.icon, 'right', '右に寄った札は「>」でたたむ');
  assert.equal(openLeft.icon, 'left', '左に寄った札は「<」でたたむ');
  assert.equal(openRight.label, '札をたたむ');
  assert.equal(openRight.folded, false);
  NS.MapFull.setFolded(true);
  const shutRight = NS.MapFull.foldLook(false);
  const shutLeft = NS.MapFull.foldLook(true);
  assert.equal(shutRight.icon, 'left', 'たたんだ札は「<」で開く');
  assert.equal(shutLeft.icon, 'right', '左に寄った札は「>」で開く');
  assert.equal(shutRight.label, '札を開く');
  assert.equal(shutRight.folded, true);
  for (const l of [openRight, openLeft, shutRight, shutLeft]) {
    assert.ok(l.title && l.title.length > 6, '読み上げと長押しのための説明がある');
  }
  assert.notEqual(openRight.title, shutRight.title, 'たたむときと開くときで、説明が違う');
  NS.MapFull.setFolded(false);
});

test('画面いっぱいをやめると、札は開いた形に戻る', () => {
  const bar = { classList: { list: new Set(['folded']), toggle(c, on) { if (on) this.list.add(c); else this.list.delete(c); }, remove(c) { this.list.delete(c); }, contains(c) { return this.list.has(c); } } };
  NS.MapFull.setFull(true, bar);
  NS.MapFull.setFolded(true, bar);
  assert.equal(NS.MapFull.folded, true);
  NS.MapFull.setFull(false, bar);
  assert.equal(NS.MapFull.folded, false, '次に入ったとき、戻し方がすぐ目に入るように');
  assert.ok(!bar.classList.contains('folded'), '札の見た目も、開いた形に戻る');
});

test('たたんだ札の見た目が、css にある', () => {
  const css = fs.readFileSync(path.join(ROOT, 'css/app.css'), 'utf8');
  assert.ok(css.includes('.mapfull-bar.folded'), 'たたんだ札の形');
  assert.ok(/\.mapfull-bar\.folded > \*:not\(\.mapfull-fold\)\s*\{[^}]*display:\s*none/.test(css), 'たたむと、たたむボタン以外は消える');
  assert.ok(/@media \(any-pointer: coarse\) \{[^}]*\.mapfull-fold[^}]*min-height:\s*40px/.test(css), '指で押す端末では、大きめにする');
});

test('たたむボタンが、地図の画面にある', () => {
  const src = fs.readFileSync(path.join(ROOT, 'js/views/map.js'), 'utf8');
  assert.ok(src.includes("class: 'mapfull-fold'"), 'たたむボタンを作っている');
  const bar = src.indexOf("M.fullBar = h('div', { class: 'mapfull-bar'");
  assert.ok(bar > 0);
  const after = src.slice(bar, bar + 400);
  assert.ok(after.indexOf('M.fullFold') < after.indexOf('mapfull-note'), 'たたむボタンは、札のいちばん前（内側の端）に置く');
  assert.ok(src.includes("FULL.toggleFold(M.fullBar)"), '押すと、たたむ・開くが切り替わる');
  assert.ok(src.includes("classList.contains('hand-left')"), '「持つ手」で左に寄るときは、矢印も左右逆にする');
});

test('細い画面では、札のボタンを絵だけにする（「もとの画面」は文字のまま）', () => {
  const css = fs.readFileSync(path.join(ROOT, 'css/app.css'), 'utf8');
  const m = css.match(/@media \(max-width: 420px\) \{[\s\S]*?\n\}/g) || [];
  const hit = m.find((b) => /mapfull-bar/.test(b));
  assert.ok(hit, '420px 以下の決まりに、札の行がある');
  assert.match(hit, /\.mapfull-bar \.btn:not\(\.mapfull-out\) > span \{ display: none; \}/);
  assert.match(css, /@media \(max-width: 345px\) \{[\s\S]*?\.mapfull-bar/);
});

test('札の「全体」には絵があり、「もとの画面」には目印の名前が付いている', () => {
  const js = fs.readFileSync(path.join(ROOT, 'js/views/map.js'), 'utf8');
  const bar = js.slice(js.indexOf("M.fullBar = h('div', { class: 'mapfull-bar'"), js.indexOf('M.stage = h('));
  assert.match(bar, /btn\('全体', \{ icon: 'expand'/);
  const make = js.slice(js.indexOf("M.fullTurn = btn("), js.indexOf("M.fullFold = btn("));
  assert.match(make, /class: 'mapfull-out'/);
  assert.match(make, /title: '地図だけを横画面にします'/); // 文字を隠しても読み上げで名前が分かるように
});
