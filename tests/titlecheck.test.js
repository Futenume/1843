/* 題名しらべ（js/titlecheck.js）の試験 */
const test = require('node:test');
const assert = require('node:assert');
require('../js/titlecheck.js');
const TC = globalThis.Tsuzuri.TitleCheck;

const WORKS = [
  { title: '君の名は。', author: '新海誠', label: '映画の小説', year: 2016 },
  { title: '博士の愛した数式', author: '小川洋子', label: '本屋大賞', year: 2003 },
  { title: '転生したらスライムだった件', author: '伏瀬', label: 'Web発', year: 2014 },
  { title: 'ソードアート・オンライン', author: '川原礫', label: '電撃文庫', year: 2009 },
  { title: '夜は短し歩けよ乙女', author: '森見登美彦', label: '山本周五郎賞', year: 2006 },
];

test('そろえた形：大文字小文字・全角半角・カタカナ・記号・空白・長音のちがいは、同じになる', () => {
  assert.equal(TC.norm('君の名は。'), TC.norm('君の名は'));
  assert.equal(TC.norm('ソードアート・オンライン'), TC.norm('ソードアートオンライン'));
  assert.equal(TC.norm('ＡＢＣの冒険'), TC.norm('abc の冒険'));
  assert.equal(TC.norm('ケーキ'), 'けき', '長音は落として比べる');
  assert.equal(TC.norm('  夢の筆  '), '夢の筆');
});

test('本題：副題と、後ろのかっこを落とす', () => {
  assert.equal(TC.mainPart('夢の筆：はじまりの章'), '夢の筆');
  assert.equal(TC.mainPart('夢の筆〜はじまりの章〜'), '夢の筆');
  assert.equal(TC.mainPart('夢の筆（上）'), '夢の筆');
  assert.equal(TC.mainPart('夢の筆'), '夢の筆');
  // 落とすと短すぎるときは、そのまま
  assert.equal(TC.mainPart('：はじまり'), '：はじまり');
});

test('近さ：同じは1、まったく別は低い', () => {
  assert.equal(TC.sim('君の名は。', '君の名は'), 1);
  const one = TC.sim('夜は短し歩けよ乙女', '夜は短し歩けよ少女');
  assert.ok(one > 0.8 && one >= TC.NEAR, '9字のうち1字ちがいは「とても近い」に入る（' + one + '）');
  assert.ok(TC.sim('博士の愛した数式', '転生したらスライムだった件') < 0.3);
});

test('同じ題名の本を見つける（記号や送りのちがいも）', () => {
  const r = TC.check('君の名は', { works: WORKS });
  assert.equal(r.same.length, 1);
  assert.equal(r.same[0].title, '君の名は。');
  assert.equal(r.checked, WORKS.length);
});

test('とても近い題名を見つける', () => {
  const r = TC.check('夜は短し歩けよ少女', { works: WORKS });
  assert.equal(r.same.length, 0);
  assert.ok(r.near.some((x) => x.title === '夜は短し歩けよ乙女'));
});

test('一部が同じ題名を見つける（短い言葉だけの重なりは拾わない）', () => {
  const r = TC.check('転生したらスライムだった件 外伝', { works: WORKS });
  assert.ok(r.part.concat(r.near).some((x) => x.title === '転生したらスライムだった件'));
  const r2 = TC.check('転生', { works: WORKS });
  assert.equal(r2.same.length + r2.near.length + r2.part.length, 0, '2字だけの重なりでは出さない');
});

test('何も見つからないときは、からの結果を返す（「どこにもない」とは言わない）', () => {
  const r = TC.check('あおいろの筆箱と、ねむらない街', { works: WORKS });
  assert.deepEqual([r.same.length, r.near.length, r.part.length], [0, 0, 0]);
  assert.equal(r.empty, false);
});

test('題名がからのときは empty', () => {
  assert.equal(TC.check('', { works: WORKS }).empty, true);
  assert.equal(TC.check('　 ', { works: WORKS }).empty, true);
});

test('自分の作品の中の重なりも見る（いま開いている作品は外す）', () => {
  const mine = [{ id: 'p1', title: '夢の筆' }, { id: 'p2', title: '夢の筆' }, { id: 'p3', title: '海の記憶' }];
  const r = TC.check('夢の筆', { works: WORKS, mine, skipId: 'p1' });
  assert.equal(r.mine.length, 1);
  assert.equal(r.mine[0].id, 'p2');
  assert.equal(r.mine[0].same, true);
});

test('外の検索のアドレス：題名だけが入り、本文は入らない', () => {
  const ls = TC.links('夢の筆');
  assert.ok(ls.length >= 5);
  ls.forEach((l) => {
    assert.ok(l.url.startsWith('https://www.google.com/search?q='), l.name + ' は https の検索のアドレス');
    assert.ok(l.url.includes(encodeURIComponent('夢の筆')), l.name + ' に題名が入る');
    assert.ok(l.name && l.note);
  });
  assert.equal(TC.links('').length, 0);
  assert.equal(TC.links('  ').length, 0);
});

test('外の検索のアドレス：記号の入った題名でも、こわれない', () => {
  const ls = TC.links('夢/筆 & "星" ?');
  ls.forEach((l) => {
    assert.doesNotThrow(() => new URL(l.url));
    assert.ok(!/[ "]/.test(l.url.split('?q=')[1]), '記号はそのまま入れない');
  });
});

test('自分で検索する人のための入り口は、すべて https', () => {
  TC.SITES.forEach((s) => { assert.ok(s.url.startsWith('https://'), s.name); assert.ok(s.name); });
});
