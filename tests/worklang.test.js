/** 作品の言葉（js/worklang.js）と、画面の言葉の表（js/i18n.js・js/lang-*.js）の試験 */
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');

// 添削の部品は、ブラウザと同じ形（window.Tsuzuri）で読み込む
global.window = global;
require('../js/textstats.js');
require('../js/worklang.js');
require('../js/proofread.js');
const ENG = global.Tsuzuri;

function load(...files) {
  const win = { Tsuzuri: {} };
  global.window = win;
  files.forEach((f) => {
    const src = fs.readFileSync(path.join(root, f), 'utf8');
    // eslint-disable-next-line no-new-func
    new Function('window', 'globalThis', 'location', src)(win, global, { href: 'http://x/' });
  });
  return win.Tsuzuri;
}

const NS = load('js/worklang.js');
const W = NS.WorkLang;

test('作品の言葉：はじめは日本語', () => {
  assert.equal(W.of({}), 'ja');
  assert.equal(W.of(null), 'ja');
  assert.equal(W.of({ lang: 'xx' }), 'ja', '知らないしるしは日本語にする');
  assert.equal(W.of({ lang: 'en' }), 'en');
});

test('作品の言葉：決めると入り、日本語に戻すと消える', () => {
  const p = {};
  W.set(p, 'ko');
  assert.equal(p.lang, 'ko');
  W.set(p, 'ja');
  assert.ok(!('lang' in p), '日本語のときは、作品に何も書かない（前のデータのままにする）');
  W.set(p, 'xx');
  assert.ok(!('lang' in p), '知らないしるしは入れない');
});

test('isJa は、作品でも、しるしでも受け取る', () => {
  assert.equal(W.isJa('ja'), true);
  assert.equal(W.isJa('en'), false);
  assert.equal(W.isJa({ lang: 'zht' }), false);
  assert.equal(W.isJa({}), true);
});

test('名前・言葉の印', () => {
  assert.equal(W.label('ja'), '日本語');
  assert.equal(W.label('en'), 'English（英語）');
  assert.equal(W.label('zht'), '繁體中文（中国語・繁体字）');
  assert.ok(!/（.*（/.test(W.label('zhs')), 'かっこの中にかっこを作らない');
  assert.equal(W.htmlLang('zhs'), 'zh-Hans');
  assert.equal(W.msLang('ko'), 'ko-KR');
  assert.equal(W.msLang('xx'), 'ja-JP');
});

test('言葉ごとの決まり', () => {
  assert.deepEqual(W.CODES, ['ja', 'en', 'ko', 'zhs', 'zht']);
  assert.equal(W.spaced('en'), true);
  assert.equal(W.spaced('ko'), true);
  assert.equal(W.spaced('ja'), false);
  assert.equal(W.spaced('zhs'), false);
  assert.equal(W.fullSpace('ja'), true);
  assert.equal(W.fullSpace('zht'), true);
  assert.equal(W.fullSpace('en'), false);
  assert.equal(W.vertical('ja'), true);
  assert.equal(W.vertical('zht'), false, '縦書きは日本語だけ（ほかの言葉では作っていない）');
  assert.equal(W.ruby('ja'), true);
  assert.equal(W.ruby('en'), false);
});

test('数え方：英語は語、日本語は字', () => {
  const en = W.count('Hello world, this is a test.', 'en');
  assert.equal(en.words, 6);
  assert.equal(en.spaced, true);
  assert.equal(W.say('Hello world, this is a test.', 'en'), '6語');
  assert.equal(W.say('これは試しの文です。', 'ja'), '10字');
  assert.equal(W.count('', 'en').words, 0);
  assert.equal(W.count(null, 'ja').chars, 0);
});

test('添削のルール：日本語以外では、日本語だけのルールを止める', () => {
  const ids = [...new Set(
    fs.readFileSync(path.join(root, 'js/proofread.js'), 'utf8')
      .split('const RULES = [')[1].split('\n  ];')[0]
      .match(/id: '([a-z0-9-]+)'/g).map((s) => s.slice(5, -1)))];
  assert.ok(ids.length >= 30, 'ルールの数');
  // JA_ONLY に、ありもしないルールを書いていないか
  W.JA_ONLY.forEach((id) => assert.ok(ids.includes(id), '知らないルール：' + id));
  W.KEEP.forEach((id) => assert.ok(ids.includes(id), '知らないルール：' + id));
  // 日本語では、何も止めない
  assert.deepEqual(W.rulesOff('ja'), {});
  const off = W.rulesOff('en');
  assert.equal(Object.keys(off).length, W.JA_ONLY.length);
  W.KEEP.forEach((id) => assert.ok(!off[id], 'かっこの対応などは、どの言葉でも見る：' + id));
  ids.forEach((id) => assert.ok(off[id] || W.KEEP.includes(id), 'どちらにも入っていないルール：' + id));
});

test('添削：作品の言葉を渡すと、日本語だけのルールが出ない', () => {
  const P = ENG;
  const text = '彼は部屋に入る。食べれるものを探した。\n';
  const ja = P.Proofread.proofread(text, {});
  const en = P.Proofread.proofread(text, { lang: 'en' });
  assert.ok(ja.some((x) => x.ruleId === 'ranuki'), '日本語では「ら抜き言葉」を指摘する');
  assert.ok(!en.some((x) => x.ruleId === 'ranuki'), '英語の作品では指摘しない');
  const bad = '「ここが閉じていない。\n';
  assert.ok(P.Proofread.proofread(bad, { lang: 'en' }).some((x) => x.ruleId === 'brackets'),
    'かっこの対応だけは、どの言葉でも見る');
});

test('画面の言葉の表：4つとも、同じ言葉をそろえてある', () => {
  const I = load('js/i18n.js').I18N;
  const keys = {};
  ['en', 'ko', 'zhs', 'zht'].forEach((code) => {
    const src = fs.readFileSync(path.join(root, I.FILE[code]), 'utf8');
    const win = { Tsuzuri: { I18N: { pack: (c, table) => { keys[code] = table; } } } };
    // eslint-disable-next-line no-new-func
    new Function('window', src)(win);
    assert.ok(keys[code], I.FILE[code] + ' が表を渡していない');
  });
  const base = Object.keys(keys.en).sort();
  assert.ok(base.length >= 600, '表の数：' + base.length);
  ['ko', 'zhs', 'zht'].forEach((code) => {
    assert.deepEqual(Object.keys(keys[code]).sort(), base, code + ' の表が、英語の表とそろっていない');
  });
  base.forEach((k) => {
    ['en', 'ko', 'zhs', 'zht'].forEach((code) => {
      const v = keys[code][k];
      assert.equal(typeof v, 'string');
      assert.ok(v.trim(), code + ' の「' + k + '」が空');
    });
    // 英語の表に、日本語の字がそのまま残っていないか。
    // ただし、打ち方の見本（|漢字《かんじ》 など）は、そのまま見せる必要があるので、
    // もとの言葉に入っている字だけなら、残っていてよい
    const left = (keys.en[k].match(/[ぁ-んァ-ヶ一-龥]/g) || []).filter((c) => k.indexOf(c) < 0);
    assert.deepEqual(left, [], '英語の表に日本語が残っている：' + k + ' → ' + keys.en[k]);
  });
});

test('画面の言葉：表を入れると訳し、無い言葉は日本語のまま', () => {
  const I = load('js/i18n.js').I18N;
  assert.equal(I.t('作品'), '作品', 'はじめは日本語なので、そのまま');
  I.pack('en', { 作品: 'Works' });
  assert.equal(I.now(), 'ja');
  assert.equal(I.t('作品'), '作品', '選ぶまでは、日本語のまま');
  assert.deepEqual(I.LANGS.map((l) => l[0]), ['ja', 'en', 'ko', 'zhs', 'zht']);
  assert.equal(I.HTML.zht, 'zh-Hant');
  assert.equal(I.ENGINE.length, 4);
});
