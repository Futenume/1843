// かっこ・記号の説明と、読点（、）のおすすめのテスト（node --test tests/marks.test.js）
const test = require('node:test');
const assert = require('node:assert/strict');

require('../js/marks.js');
require('../js/textstats.js');
require('../js/proofread.js');
const NS = globalThis.Tsuzuri;
const M = NS.Marks;

/** その文に出るおすすめの種類（出ないときは空） */
const kinds = (t) => M.commaSpots(t).map((s) => s.kind);
const one = (t) => { const r = M.commaSpots(t); assert.equal(r.length, 1, t + ' → ' + JSON.stringify(r.map((x) => x.kind))); return r[0]; };

test('かっこ・記号の説明がそろっている', () => {
  assert.ok(M.MARKS.length >= 10);
  for (const d of M.MARKS) {
    assert.ok(d.mark && d.name && d.use, JSON.stringify(d));
    assert.ok(d.ex.length >= 1, d.name + ' に例がない');
    assert.ok(d.note.length >= 1, d.name + ' に注がない');
    assert.ok(M.SRC[d.src], d.name + ' の資料が分からない：' + d.src);
    assert.ok(!/必ず|絶対/.test(d.use + d.note.join('')), d.name + '：言い切りすぎ');
  }
  // 夢筆のルビと重なる《》のことが書いてある
  assert.ok(M.MARKS.some((d) => d.note.join('').includes('ルビ')));
  // 会話のかぎかっこと、題名の『』が入っている
  assert.ok(M.MARKS.some((d) => d.mark.includes('「')));
  assert.ok(M.MARKS.some((d) => d.mark.includes('『')));
});

test('読点の説明に、例と「打たなくてよい所」がある', () => {
  assert.equal(M.COMMA.length, 4);
  for (const c of M.COMMA) {
    assert.ok(c.bad && c.good.length >= 1 && c.say, JSON.stringify(c));
    assert.ok(!c.bad.includes('、'), c.head + '：悪い例に読点が入っている');
    assert.ok(c.good.every((g) => /[、]|漢字/.test(g)), c.head + '：直した例になっていない');
  }
  assert.ok(M.NO_COMMA.length >= 3);
  // 「かかり先が2通り」は、いちばん上に置く（いちばん大事だから）
  assert.equal(M.COMMA[0].kind, 'amb');
});

test('2通りに読める所に、おすすめを出す', () => {
  assert.equal(one('黒い目の大きな少女が、門の前に立っていた。').kind, 'amb');
  assert.equal(one('白い羽の美しい鳥を見た。').kind, 'amb');
  // すでに読点があれば、出さない
  assert.deepEqual(kinds('黒い、目の大きな少女が門の前に立っていた。'), []);
});

test('知らせる所が、言葉の途中で切れない', () => {
  // 本人の指摘（2027-01-01）：「黒い目の大きな少女が立」のように、動詞の途中まで知らせていた
  const r = one('黒い目の大きな少女が立っていた。');
  const text = '黒い目の大きな少女が立っていた。';
  assert.equal(text.slice(r.from, r.to), '黒い目の大きな');
  assert.equal(text.slice(r.from, r.at) + '、' + text.slice(r.at, r.to), '黒い、目の大きな');
  assert.ok(r.why.includes('「大きな少女」'), r.why);
  assert.ok(!r.why.includes('立'), r.why);
});

test('うしろの名詞が切れそうなときは、その名前を出さない', () => {
  // 「子ども」は漢字の所までしか分からないので、「大きな子」とは書かない
  const r = one('黒い目の大きな子どもが泣いていた。');
  assert.equal('黒い目の大きな子どもが泣いていた。'.slice(r.from, r.to), '黒い目の大きな');
  assert.ok(r.why.includes('「大きな」のほう'), r.why);
  assert.ok(!r.why.includes('大きな子'), r.why);
});

test('形容詞でない所を、形容詞と取りちがえない', () => {
  // 「乗りこみ遠い」は言葉ではない。「遠い町の古い宿」から知らせる
  const text = 'その日のうちに荷物をまとめて夜の汽車に乗りこみ遠い町の古い宿へ向かうことにしたのだった。';
  const r = one(text);
  assert.equal(text.slice(r.from, r.to), '遠い町の古い');
  assert.ok(r.why.includes('「遠い」'), r.why);
});

test('言葉の途中の「が」「は」を、主語の切れ目としない', () => {
  // 「思い出してが」「できあがり」の「が」は主語の印ではない
  assert.deepEqual(kinds('昨日の夜に見た夢のことを思い出してがっかりしたまま学校へ行った。'), []);
  // この文はひらがなが続くので kana は出るが、主語の切れ目とは言わない
  assert.ok(!kinds('照合の部品を直すときには見ないでできあがりだけをくらべてください。').includes('subject'));
  // 名詞で終わる主語には、ちゃんと出す
  const r = one('町のはずれにある古い塔に住んでいた少年はいつも空をながめていた。');
  assert.equal(r.kind, 'subject');
  assert.ok(r.why.includes('少年は'), r.why);
});

test('ひらがなの続く所は、その前の漢字から知らせる', () => {
  const text = '海のむこうからやってきたおんなのこはわらっていた。';
  const r = one(text);
  assert.equal(r.kind, 'kana');
  assert.ok(text.slice(r.from, r.to).startsWith('海の'), text.slice(r.from, r.to));
});

test('読点を置く所が、言葉の途中にならない', () => {
  const SMALL = /[っゃゅょぁぃぅぇぉーん]/;
  const KANJI = /[一-龥]/;
  const LINES = [
    'すてきな本をたくさん読んでから図書館を出て家に帰りそのまま夕飯の支度にとりかかって夜おそくまで台所に立っていた。',
    '家のところで待っていた友だちに声をかけてからふたりで坂をくだって川のほうへ歩いていき夕方まで石を投げてあそんだ。',
    'リオは大きなからだをゆらしながら森の奥へと進んでいきやがて見えなくなってしまい村の人たちはずいぶん心配したのだ。',
    '朝早く目をさました少年は顔をあらってから台所へ行き母のつくった朝ごはんを食べて学校へ向かったのだった。',
    '窓の外にひろがる町のあかりをながめていた彼女はふとむかしの記憶を思い出してしばらく動けなくなってしまったのだった。',
  ];
  let n = 0;
  LINES.forEach((L) => {
    M.commaSpots(L).forEach((s) => {
      if (s.at == null) return;
      n++;
      assert.ok(!SMALL.test(L[s.at]), L.slice(Math.max(0, s.at - 6), s.at) + '／' + L.slice(s.at, s.at + 6));
      assert.ok(!(KANJI.test(L[s.at - 1]) && KANJI.test(L[s.at])), L.slice(Math.max(0, s.at - 6), s.at) + '／' + L.slice(s.at, s.at + 6));
    });
  });
  assert.ok(n >= 3, '読点の場所を ' + n + ' 個しか試せていない');
});

test('主語が長いときだけ、そのあとを知らせる', () => {
  assert.equal(one('ずっと昔から川のそばに立っていた一本の大きな木は去年の嵐で倒れてしまった。').kind, 'subject');
  // 短い主語には出さない
  assert.deepEqual(kinds('彼は走った。'), []);
  assert.deepEqual(kinds('彼は朝から晩まで走りつづけた。'), []);
});

test('読点のないまま長く続く文を知らせる', () => {
  const r = one('朝からずっと降りつづいた雨がようやくやんで雲のあいだから細い光が落ちてきて道のぬかるみが光った。');
  assert.ok(r.kind === 'long' || r.kind === 'subject', r.kind);
  // 読点が1つでもあれば、長さでは出さない
  assert.deepEqual(kinds('朝からずっと降りつづいた雨が、ようやくやんで雲のあいだから細い光が落ちてきて道のぬかるみが光った。'), []);
});

test('ひらがなが続く所は、場所を決めずに知らせる', () => {
  const r = one('そこではやくあるいていったがだれもいなかった。');
  assert.equal(r.kind, 'kana');
  assert.equal(r.at, null);
  assert.ok(r.why.includes('漢字'));
});

test('ふつうの文には、おすすめを出さない', () => {
  const ok = [
    '朝の光が、窓から差しこんでいた。',
    '机の上には、昨日の手紙が置いてある。',
    '「行こう」と彼は言った。',
    '雨が降っている。',
    'それで、彼は立ち止まった。',
    'そして、門が開いた。',
    '彼女は笑った。そのまま、何も言わずに出ていった。',
    '──風が、止んだ。',
  ];
  for (const t of ok) assert.deepEqual(kinds(t), [], t);
});

test('文の切れ目を、かぎかっこの中で切らない', () => {
  const s = M.sentences('「行こう。いますぐ」と彼は言った。つぎの朝になった。');
  assert.equal(s.length, 2);
  assert.ok(s[0].text.startsWith('「行こう。いますぐ」'));
});

test('添削に「読点があると読みやすい所」が入っている', () => {
  const P = NS.Proofread;
  const rule = P.RULES.find((r) => r.id === 'comma-spot');
  assert.ok(rule, '決まりがない');
  assert.equal(rule.severity, 'info');
  assert.ok(rule.desc.includes('誤り'), '「誤りとは言わない」と書いてある');
  const issues = P.proofread('黒い目の大きな少女が、門の前に立っていた。').filter((i) => i.ruleId === 'comma-spot');
  assert.equal(issues.length, 1);
  assert.ok(issues[0].suggestion.includes('黒い、'), issues[0].suggestion);
  // 切れる
  assert.equal(P.proofread('黒い目の大きな少女が、門の前に立っていた。', { rules: { 'comma-spot': false } })
    .filter((i) => i.ruleId === 'comma-spot').length, 0);
});
