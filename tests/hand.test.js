// 持つ手に合わせて、並びを左右逆にする所（js/hand.js）のテスト
// （node --test tests/hand.test.js）
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');

// ───── 画面と保存場所の代わり（この部品が触るぶんだけ） ─────
const cls = new Set();
globalThis.document = {
  documentElement: {
    classList: {
      add: (c) => cls.add(c),
      remove: (c) => cls.delete(c),
      contains: (c) => cls.has(c),
      toggle: (c, on) => { if (on) cls.add(c); else cls.delete(c); return on; },
    },
  },
};
const store = {};
globalThis.localStorage = {
  getItem: (k) => (Object.prototype.hasOwnProperty.call(store, k) ? store[k] : null),
  setItem: (k, v) => { store[k] = String(v); },
};
globalThis.window = { Tsuzuri: {} };
const NS = globalThis.window.Tsuzuri;

require('../js/hand.js');
const H = NS.Hand;

const reset = () => { H.set(''); };

test('はじめは、今までの並び（印は付かない）', () => {
  reset();
  assert.equal(H.side, '');
  assert.equal(cls.has('hand-left'), false);
  assert.equal(cls.has('hand-right'), false);
});

test('「右手で持つ」を選ぶと、hand-right の印だけが付く', () => {
  reset();
  assert.equal(H.set('right'), 'right');
  assert.equal(cls.has('hand-right'), true);
  assert.equal(cls.has('hand-left'), false);
});

test('「左手で持つ」を選ぶと、hand-left の印だけが付く', () => {
  reset();
  H.set('right');
  H.set('left');
  assert.equal(cls.has('hand-left'), true);
  assert.equal(cls.has('hand-right'), false);
});

test('「ふつう」に戻すと、どちらの印も消える', () => {
  reset();
  H.set('left');
  H.set('');
  assert.equal(cls.has('hand-left'), false);
  assert.equal(cls.has('hand-right'), false);
  assert.equal(H.side, '');
});

test('知らない言葉を渡されたら、今までの並びに戻す（壊れた設定でも動く）', () => {
  reset();
  H.set('right');
  assert.equal(H.set('うえ'), '');
  assert.equal(H.set(null), '');
  assert.equal(H.set(undefined), '');
  assert.equal(cls.has('hand-right'), false);
});

test('変わったときだけ、知らせが届く（同じものを選び直しても届かない）', () => {
  reset();
  const got = [];
  const off = H.onChange((v) => got.push(v));
  H.set('right');
  H.set('right');
  H.set('left');
  H.set('');
  off();
  H.set('right');
  assert.deepEqual(got, ['right', 'left', '']);
});

test('知らせを受ける所が 1 つ失敗しても、ほかには届く', () => {
  reset();
  const got = [];
  const offA = H.onChange(() => { throw new Error('わざと失敗'); });
  const offB = H.onChange((v) => got.push(v));
  H.set('left');
  offA(); offB();
  assert.deepEqual(got, ['left']);
});

test('選べるのは、右と左の 2 つ（「ふつう」は印を付けないこと）', () => {
  assert.deepEqual(H.SIDES, ['left', 'right']);
});

test('選んだ理由の文は、3 つとも違い、どれも空でない', () => {
  const t = ['', 'left', 'right'].map((v) => H.why(v));
  t.forEach((s) => assert.ok(s && s.length > 10, '説明がある：' + s));
  assert.equal(new Set(t).size, 3, '3 つとも違う文');
  assert.ok(/右/.test(H.why('right')) && /左/.test(H.why('left')));
});

// ───── 置き場所と、ほかのファイルとのつながり ─────
test('index.html に js/hand.js があり、js/shape.js のすぐ後ろ（最初に描く前に印を付けるため）', () => {
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const hand = html.indexOf('js/hand.js');
  const shape = html.indexOf('js/shape.js');
  const app = html.indexOf('js/app.js');
  assert.ok(hand > 0, 'index.html に書いてある');
  assert.ok(shape < hand && hand < app, 'js/shape.js → js/hand.js → js/app.js の順');
});

test('設定に「持つ手」の欄があり、はじめは「ふつう」（hand: \'\'）', () => {
  const src = fs.readFileSync(path.join(ROOT, 'js/app.js'), 'utf8');
  assert.match(src, /hand: '',/, '最初の設定は、今までの並び');
  assert.ok(src.indexOf('handSection()') > 0, '「表示・入力」に置いてある');
  assert.ok(src.indexOf("'持つ手（メニューとボタンを寄せる側）'") > 0, '欄の名前がある');
});

test('向きを変えるような書き方は、どこにも入れない（文章・矢印の向きは変えない）', () => {
  const css = fs.readFileSync(path.join(ROOT, 'css/app.css'), 'utf8');
  const block = css.slice(css.indexOf('持つ手に合わせて、並びを左右逆にする'));
  assert.ok(block.length > 500, '並びを逆にする所の書き方がある');
  assert.equal(/[;{\s]direction\s*:/.test(block), false, 'direction は変えない（flex-direction だけ）');
  assert.equal(/scaleX|rotateY/.test(block), false, '絵や矢印をひっくり返さない');
  assert.equal(/writing-mode/.test(block), false, '縦書きの向きは変えない');
});

test('画面の幅の区切りが、もとの書き方と合っている（760px と 900px）', () => {
  const css = fs.readFileSync(path.join(ROOT, 'css/app.css'), 'utf8');
  const block = css.slice(css.indexOf('持つ手に合わせて、並びを左右逆にする'));
  assert.ok(/@media \(min-width: 760px\)[\s\S]*?hand-right #app/.test(block), '縦のメニューは 760px から');
  assert.ok(/@media \(max-width: 759px\)[\s\S]*?hand-right #sidebar/.test(block), '下のメニューは 759px まで');
  assert.ok(/@media \(min-width: 900px\)[\s\S]*?hand-right \.map-layout/.test(block), '地図の 3 列は 900px から');
  assert.ok(/@media \(max-width: 899px\)[\s\S]*?hand-right \.map-tools/.test(block), '地図の道具の並びは 899px まで');
  // もとの書き方と同じ区切りを使っているか（ずれると、途中の幅で崩れる）
  assert.ok(css.indexOf('@media (max-width: 899px), (max-height: 500px)') > 0, 'もとの地図の区切りは 899px');
});
