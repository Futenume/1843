// 新人賞の一覧（js/prizes.js）と、賞の形に整える計算のテスト（npm test または node --test tests/prizes.test.js）
const test = require('node:test');
const assert = require('node:assert/strict');
['textstats', 'genko', 'docx', 'prizes'].forEach((f) => require(`../js/${f}.js`));
const NS = globalThis.Tsuzuri;
const { Prizes: P, Genko, Text, Docx } = NS;

const isDay = (s) => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s); return !!m && new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])).toISOString().slice(0, 10) === s; };
const work = (body, more) => Object.assign({ title: '星降る夜の塔', author: '山田 花子', synopsis: '塔に登った少年が、星と話す。', chapters: [{ title: '第一話', body }] }, more);
const cells = (ln) => ln.cells.map((c) => c.t || '').join('');

test('データ：名前・ジャンル・日付・長さ・送り方・リンクが、そろっている', () => {
  const G = P.GENRES.map((g) => g[0]);
  assert.ok(P.LIST.length >= 50);
  assert.equal(new Set(P.LIST.map((z) => z.id)).size, P.LIST.length, '同じ id が無い');
  assert.equal(new Set(P.LIST.map((z) => z.name)).size, P.LIST.length, '同じ名前が無い');
  assert.ok(isDay(P.CHECKED));
  for (const z of P.LIST) {
    const w = z.id;
    assert.ok(z.name && z.by, w);
    assert.ok(z.g.split(' ').every((g) => G.includes(g)), `${w} のジャンル`);
    [z.open, z.due, z.next && z.next.open, z.next && z.next.due].filter(Boolean).forEach((d) => assert.ok(isDay(d), `${w}：${d}`));
    if (z.open) assert.ok(z.open <= z.due, `${w}：始まりが締切より前`);
    if (z.next) assert.ok(z.next.open > z.due && z.next.due > z.next.open, `${w} の次の回`);
    (z.terms || []).forEach(([, a, b]) => assert.ok(isDay('2027-' + a) && isDay('2027-' + b), w));
    if (z.len) {
      assert.ok(P.UNIT[z.len.u], w);
      assert.ok(z.len.min || z.len.max, w);
      if (z.len.min && z.len.max) assert.ok(z.len.min <= z.len.max, w);
      if (z.len.u === 'page') assert.ok(z.form, `${w}：ページ数で決まる賞には、1ページの字数と行数がいる`);
    }
    assert.ok(z.len || z.free, `${w}：長さの決まりか、「決まりはない」の印がいる`);
    if (z.form) assert.ok(z.form[0] >= 20 && z.form[0] <= 42 && z.form[1] >= 16 && z.form[1] <= 40, w);
    const send = (z.send || '').split(' ').filter(Boolean);
    assert.ok(send.every((s) => ['web', 'post'].includes(s) || P.SITES[s]), `${w} の送り方`);
    const make = (z.make || '').split(' ').filter(Boolean);
    assert.ok(make.every((m) => ['docx', 'txt', 'pdf', 'print'].includes(m)), `${w} の形`);
    if (send.includes('web') || send.includes('post') || !send.length) assert.ok(make.length, `${w}：ファイルで送る賞には、作る形がいる`);
    if (send.length && send.every((s) => P.SITES[s])) assert.ok(z.word || z.id.startsWith('kakuyomu'), `${w}：付けることばがいる`);
    assert.ok(!z.num || ['body', 'all'].includes(z.num), w);
    assert.ok(!z.ruby || ['paren', 'aozora'].includes(z.ruby), w);
    assert.ok(!z.aiAt || (P.AI_AT[z.aiAt] && z.ai), w);
    if (z.syn) {
      assert.ok(['', 'top', 'file', 'form', 'tail', 'tpl', 'paper'].includes(z.syn.at), `${w} のあらすじ`);
      const inTop = (z.top || []).flat().includes('syn');
      assert.equal(z.syn.at === 'top', inTop, `${w}：本文の前に入れるあらすじは、top にも書く`);
      if (z.syn.at === 'tail') assert.ok(z.syn.head, w);
    } else assert.ok(!(z.top || []).flat().includes('syn'), w);
    [z.url, ...(z.more || []).map((m) => m[1])].forEach((u) => assert.match(u, z.id === 'haruki' ? /^http:\/\/www\.kadokawaharuki\.co\.jp\// : /^https:\/\/[^\s"'<>]+$/, w));
    (z.more || []).forEach((m) => assert.ok(m[0].length <= 20, m[0]));
  }
});

test('データの文：1文は60字まで、「、」は3つまで、「。」で終わる', () => {
  for (const z of P.LIST) {
    for (const t of [z.pre, z.ai, z.also, (z.syn || {}).say, ...(z.notes || [])].filter(Boolean)) {
      assert.match(t, /[。）]$/, `${z.id}：${t}`);
      t.split('。').forEach((s) => { assert.ok(s.length <= 60, `${z.id}（${s.length}字）：${s}`); assert.ok((s.match(/、/g) || []).length <= 3, `${z.id}：${s}`); });
    }
  }
});

test('締切：受付中・始まる前・終わり・次の回・毎年くり返す受付・締切なし', () => {
  const mf = P.byId('mfj');
  assert.deepEqual([P.state(mf, '2026-12-25').kind, P.state(mf, '2026-12-25').days], ['open', 6]);
  assert.deepEqual([P.state(mf, '2026-12-31').kind, P.state(mf, '2026-12-31').days], ['open', 0], '最後の日は、今日まで');
  const next = P.state(mf, '2027-01-01');
  assert.deepEqual([next.kind, next.round, next.days], ['soon', '第24回', 212], '終わったら、次の回を出す');
  assert.equal(P.state(mf, '2027-08-01').kind, 'open');
  assert.equal(P.state(mf, '2028-01-01').kind, 'over');
  const ga = P.byId('ga');
  const at = (d) => { const s = P.state(ga, d); return [s.kind, s.round, s.due]; };
  assert.deepEqual(at('2026-12-25'), ['open', '前期', '2027-05-31']);
  assert.deepEqual(at('2027-05-31'), ['open', '前期', '2027-05-31']);
  assert.deepEqual(at('2027-06-01'), ['open', '後期', '2027-11-30']);
  assert.deepEqual(at('2027-12-01'), ['open', '前期', '2028-05-31']);
  assert.equal(P.state(P.byId('futaba'), '2030-01-01').kind, 'always');
  assert.equal(P.state(P.byId('dash'), '2026-12-25').kind, 'unknown');
  assert.equal(P.state(P.byId('sneaker'), '2026-12-25').kind, 'over');
  assert.deepEqual([P.state(P.byId('shinmys'), '2026-12-25').kind, P.state(P.byId('shinmys'), '2026-12-25').days], ['soon', 7]);
  assert.equal(P.dateText('2027-04-10'), '2027年4月10日（土）');
});

test('並び：受付中が先で、締切の近い順。ジャンルで選べる', () => {
  const all = P.sorted('2026-12-25');
  assert.equal(all.length, P.LIST.length);
  const kinds = all.map((x) => x.st.kind);
  assert.deepEqual([...new Set(kinds)], ['open', 'always', 'soon', 'unknown', 'over']);
  const due = all.filter((x) => x.st.kind === 'open').map((x) => x.st.due);
  assert.deepEqual(due, due.slice().sort());
  const kids = P.sorted('2026-12-25', 'kids');
  assert.ok(kids.length >= 3 && kids.every((x) => x.z.g.includes('kids')));
  P.GENRES.forEach(([g, name]) => assert.ok(P.sorted('2026-12-25', g).length >= 3, `${name} が3つより少ない`));
});

test('長さ：ページ・枚数・字数の、それぞれの数え方で比べる', () => {
  const line = 'あ'.repeat(42);
  const book = [{ title: '', body: Array.from({ length: 34 * 100 }, () => line).join('\n') }];
  const m = P.measure(book, { titles: false });
  assert.equal(m.chars, 42 * 3400);
  assert.equal(m.pages(42, 34), 100);
  assert.deepEqual(P.fit(P.byId('dengeki'), m), { n: 100, unit: 'ページ', kind: 'ok' });
  assert.deepEqual(P.fit(P.byId('kakuyomu'), m), { n: 142800, unit: '字', kind: 'ok' });
  assert.deepEqual(P.fit(P.byId('bocchan'), m), { n: 142800, unit: '字', kind: 'long', diff: 138800 });
  const s = P.measure([{ title: '', body: 'あ'.repeat(4000) }], { titles: false });
  assert.deepEqual(P.fit(P.byId('poplar'), s), { n: 10, unit: '枚', kind: 'short', diff: 190 });
  assert.equal(P.fit(P.byId('netcon'), m), null, '長さの決まりがない賞とは、比べない');
  assert.equal(P.fit(P.byId('dengeki'), P.measure([{ title: '', body: '' }])), null, '空の作品とは、比べない');
  assert.equal(P.lenText(P.byId('dengeki')), '42字×34行で、80〜130ページ');
  assert.equal(P.lenText(P.byId('poplar')), '400字詰めの原稿用紙で、200〜500枚');
  assert.equal(P.lenText(P.byId('kakuyomu')), '10万字以上');
  assert.equal(P.lenText(P.byId('kitanihon')), '400字詰めの原稿用紙で、30枚');
  assert.equal(P.lenText(P.byId('bocchan')), '4,000字まで');
});

test('ページ数だけを速く数える部品は、割り付けたページ数と、いつも同じになる', () => {
  let seed = 7; const rnd = (n) => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed % n; };
  const parts = ['あ', '。', '、', '「', '」', '……', '――', '（', '）', '12', '3', 'GDP', 'Hello, world.', '!?', '｜星《ほし》', '《《傍点》》', '\n', '\n\n', 'ー', 'っ', ' ', '』」'];
  for (let k = 0; k < 400; k++) {
    const ch = Array.from({ length: 1 + rnd(3) }, (_, i) => ({ title: rnd(3) ? `第${i + 1}話` : '', body: Array.from({ length: rnd(260) }, () => parts[rnd(3) ? 0 : rnd(parts.length)]).join('') }));
    const o = { chapterTitles: rnd(2) === 0, pageBreak: rnd(2) === 0, ruby: rnd(2) ? 'drop' : 'paren' };
    const count = Genko.counter(ch, o);
    for (const [c, l] of [[20, 20], [42, 34], [30, 40], [7, 5]]) assert.equal(count(c, l), Genko.layout(ch, Object.assign({ chars: c, lines: l }, o)).pages.length, JSON.stringify([ch, o, c, l]));
  }
});

test('原稿：本文の前のページ（題・名前・あらすじ・枚数・あとで書き入れる欄）', () => {
  const p = work('　星が降った。');
  let ms = P.manuscript(P.byId('dengeki'), p, {});
  assert.deepEqual(ms.top, [['星降る夜の塔', '山田 花子', '', '塔に登った少年が、星と話す。']]);
  assert.equal(ms.lead, false);
  ms = P.manuscript(P.byId('shincho'), p, { pen: '星野 そら', fill: { 本名: '山田 花子' } });
  assert.deepEqual(ms.top[0].slice(0, 5), ['題名　星降る夜の塔', '枚数　400字詰め原稿用紙換算　1枚', 'ペンネーム　星野 そら', '本名　山田 花子', '住所　']);
  assert.deepEqual(P.blanks(P.byId('shincho')), ['本名', '住所', '電話番号', 'メールアドレス', '年齢', '職業', '略歴']);
  assert.deepEqual(P.blanks(P.byId('dengeki')), []);
  ms = P.manuscript(P.byId('mirai'), p, {});
  assert.equal(ms.top.length, 2);
  assert.deepEqual(ms.top[1], ['星降る夜の塔', '山田 花子', '', '塔に登った少年が、星と話す。']);
  ms = P.manuscript(P.byId('suiri'), p, {});
  assert.deepEqual(ms.top[0].slice(-3), ['', 'あらすじ', '塔に登った少年が、星と話す。'], '見出しのあるページでは、あらすじにも見出しを付ける');
  ms = P.manuscript(P.byId('orange'), p, {});
  assert.deepEqual([ms.top.length, ms.lead], [0, true], '前のページの決まりがない賞は、本文の頭に題と名前');
});

test('原稿の終わり：「了」、3行あけたあらすじ、AI のことを書く所', () => {
  const p = work('　星が降った。\n　おわり。\n\n');
  const body = (id, o) => P.manuscript(P.byId(id), p, o).chapters[0].body.split('\n');
  assert.deepEqual(body('sogensf', {}), ['　星が降った。', '　おわり。', '了', '', '', '', '星降る夜の塔　梗概　山田 花子', '塔に登った少年が、星と話す。']);
  assert.deepEqual(body('sogensf', { aiNote: '表現の確認に AI を使いました。' }).slice(-2), ['', '表現の確認に AI を使いました。']);
  assert.ok(body('ayukawa', {}).includes('星降る夜の塔　シノプシス　山田 花子'));
  assert.deepEqual(body('dengeki', { aiNote: '誤字の確認に AI を使いました。' }), ['　星が降った。', '　おわり。', '', '誤字の確認に AI を使いました。']);
  assert.deepEqual(P.manuscript(P.byId('rampo'), p, { aiNote: 'AI は使っていません。' }).top, [['星降る夜の塔', '', 'AI は使っていません。']]);
  assert.equal(P.manuscript(P.byId('sogensf'), work('　おわり。\n（了）'), {}).chapters[0].body.match(/了/g).length, 1, 'もう書いてある「了」は、増やさない');
  // 終わりの印：かっこの形がちがっても、もう書いてあれば足さない。「完了」のような文の終わりの字は、印ではない
  const tail = (id, end) => P.manuscript(P.byId(id), work('　おわり。\n' + end), {}).chapters[0].body.split('\n').slice(1).filter(Boolean).join('／').split('／星降る夜の塔')[0];
  assert.equal(tail('hoshi', ''), '＜了＞');
  ['＜了＞', '＜終＞', '（了）', '〈終〉', '　了', '終'].forEach((e) => assert.equal(tail('hoshi', e), e.replace(/^　/, '　'), e));
  assert.equal(tail('hoshi', '　任務完了'), '　任務完了／＜了＞');
  assert.equal(tail('sogensf', '「了」'), '「了」');
  assert.equal(tail('sogensf', '　旅の終'), '　旅の終／了');
  // もとの作品は、変えない
  assert.equal(p.chapters[0].body, '　星が降った。\n　おわり。\n\n');
});

test('あらすじ：前のあらすじは入れない。長さは、賞の数え方で比べる', () => {
  assert.equal(P.synopsis('新しい。\n\n――（前のあらすじ）――\n古い。'), '新しい。');
  const z = P.byId('dengeki');
  assert.deepEqual(P.synFit(z, 'あ'.repeat(800)), { n: 800, unit: '字', kind: 'ok' });
  assert.deepEqual(P.synFit(z, 'あ'.repeat(812)), { n: 812, unit: '字', kind: 'long', diff: 12 });
  assert.equal(P.synFit(z, ''), null);
  assert.deepEqual(P.synFit(P.byId('orange'), 'あ'.repeat(700)), { n: 700, unit: '字', kind: 'short', diff: 100 });
  assert.equal(P.synFit(P.byId('christie'), 'あ'.repeat(2400)).kind, 'long', '5枚まで（6枚）');
  assert.equal(P.synFit(P.byId('lanove'), 'あ'.repeat(40 * 34)).kind, 'ok', '1ページちょうど');
  assert.equal(P.synText(z), '800字まで');
  assert.equal(P.synText(P.byId('christie')), '400字詰めで5枚くらい');
  assert.equal(P.synText(P.byId('jido')), '400〜800字。結末まで書きます');
});

test('字下げと空行：下がっていない作品だけに出す。会話・区切り・もう下がっている行は、そのまま', () => {
  const net = [{ title: '', body: ['星が降った。', '「きれい」', '＊＊＊', '夜が明けた。', '｜塔《とう》は高い。', '　もう下がっている。', ''].join('\n') }];
  assert.equal(P.needsIndent(net), true);
  assert.equal(P.tidy(net, { indent: true })[0].body, ['　星が降った。', '「きれい」', '＊＊＊', '　夜が明けた。', '　｜塔《とう》は高い。', '　もう下がっている。'].join('\n'));
  assert.equal(P.needsIndent([{ title: '', body: '　星が降った。\n　夜が明けた。\n「うん」' }]), false);
  const loose = [{ title: '', body: Array.from({ length: 12 }, (_, i) => `　${i}行目。`).join('\n\n') + '\n\n\n　場面が変わる。' }];
  assert.equal(P.isLoose(loose), true);
  assert.equal(P.isLoose([{ title: '', body: '　一。\n　二。\n\n　三。' }]), false);
  const t = P.tidy(loose, { tight: true })[0].body.split('\n');
  assert.deepEqual([t.length, t[11], t[12], t[13]], [14, '　11行目。', '', '　場面が変わる。'], '1行の空きはつめ、2行以上の空き（場面の区切り）は1行残す');
});

test('テキスト：ルビと傍点を、賞の書き方にする', () => {
  const ln = '｜星降《ほしふ》る夜の《《たった一人》》。｜《ギュメ》';
  assert.equal(P.plainLine(ln, 'paren'), '星降（ほしふ）る夜のたった一人。《ギュメ》');
  assert.equal(P.plainLine(ln, 'none'), '星降る夜のたった一人。《ギュメ》');
  assert.equal(P.plainLine(ln, 'aozora'), '｜星降《ほしふ》る夜のたった一人［＃「たった一人」に傍点］。※［＃始め二重山括弧、1-1-52］ギュメ※［＃終わり二重山括弧、1-1-53］');
  const p = work('　一。', { chapters: [{ title: '第一話', body: '　一。' }, { title: '第二話', body: '　二。' }] });
  assert.equal(P.toText(P.manuscript(P.byId('orange'), p, {}), 'paren'), '星降る夜の塔\n山田 花子\n\n\n第一話\n\n　一。\n\n\n第二話\n\n　二。\n');
  assert.equal(P.toText(P.manuscript(P.byId('dengeki'), p, { titles: false }), 'paren'), '星降る夜の塔\n山田 花子\n\n塔に登った少年が、星と話す。\n\n\n　一。\n\n\n　二。\n');
  assert.equal(P.synopsisText(P.byId('mephisto'), p, { aiNote: 'AI を、調べものに使いました。' }), '塔に登った少年が、星と話す。\n\nAI を、調べものに使いました。');
});

test('印刷のページ：前のページの番号は付けない。通し番号の賞では、はじめから付ける', () => {
  const p = work('あ'.repeat(42 * 34 * 2 + 1));
  let pages = P.toPages(P.manuscript(P.byId('dengeki'), p, { titles: false }), 'drop');
  assert.deepEqual(pages.map((x) => x.no), ['', '1', '2', '3']);
  assert.equal(cells(pages[0].lines[0]), '星降る夜の塔');
  pages = P.toPages(P.manuscript(P.byId('mirai'), p, { titles: false }), 'drop');
  assert.equal(pages[0].no, '1'); assert.equal(pages[1].no, '2'); assert.equal(pages[2].no, '3');
  pages = P.toPages(P.manuscript(P.byId('shosubaru'), p, { titles: false }), 'drop');
  assert.equal(cells(pages[0].lines[0]), '星降る夜の塔', '前のページがない賞は、本文の頭に題');
});

test('ファイルの名前', () => {
  const p = work('あ');
  const f = (id, what, o) => P.fileName(P.byId(id), p, o || {}, what);
  assert.equal(f('ayukawa'), '星降る夜の塔_山田 花子');
  assert.equal(f('ayukawa', '', { pen: '' }), '星降る夜の塔');
  assert.equal(f('sogensf'), '星降る夜の塔_応募');
  assert.equal(f('fantasia'), 'fantasiataisho_story');
  assert.equal(f('fantasia', 'syn'), 'fantasiataisho_outline');
  assert.equal(f('orange', 'syn'), '星降る夜の塔_あらすじ');
  // 端末に入れるときの名前：使えない字は「_」。長い題でも、うしろに付ける決まりの字は切らない。題の中の $ も、そのまま
  const s = (id, title, pen, what) => P.safeName(P.byId(id), { title, author: pen }, {}, what);
  assert.equal(s('ayukawa', '塔/星:夜?', '山田 花子'), '塔_星_夜__山田 花子');
  assert.equal(s('sogensf', '長い題'.repeat(40), ''), '長い題'.repeat(40).slice(0, 57) + '_応募');
  assert.ok(Array.from(s('ayukawa', '長い題'.repeat(40), '長い名前'.repeat(20))).length <= 60);
  assert.equal(s('orange', "$&と$'の塔", '', 'syn'), "$&と$'の塔_あらすじ");
  assert.equal(s('orange', '', ''), '無題');
  assert.equal(s('dengeki', '𠮷'.repeat(70), ''), '𠮷'.repeat(60), '2つで1字の字を、途中で切らない');
});

test('ルビの書き方：Word はルビのまま、テキストと印刷は（ ）。賞の決まりがあれば、それに合わせる', () => {
  const r = (id, choice) => ['docx', 'txt', 'print'].map((k) => P.rubyOf(P.byId(id), choice, k)).join();
  assert.equal(r('dengeki', 'auto'), 'word,paren,paren');
  assert.equal(r('dengeki', 'paren'), 'paren,paren,paren');
  assert.equal(r('dengeki', 'none'), 'none,none,none');
  assert.equal(P.rubyOf(P.byId('fantasia'), 'auto', 'txt'), 'paren');
  assert.equal(P.rubyOf(P.byId('sogensf'), 'auto', 'txt'), 'aozora');
  assert.equal(P.rubyOf(P.byId('sogensf'), 'auto', 'print'), 'paren', '紙には、青空文庫の記号を出さない');
  assert.equal(P.rubyOf(P.byId('sogensf'), 'paren', 'txt'), 'paren');
});

test('見本：全部は組まずに、はじめのページと、全部のページ数を出す', () => {
  const long = work('　' + '星が降っていた。「きれいだね」と彼女は言った。'.repeat(2000), { chapters: Array.from({ length: 4 }, (_, i) => ({ title: `第${i + 1}話`, body: Array(60).fill('　' + '星が降っていた。「きれいだね」と彼女は言った。'.repeat(9)).join('\n') })) });
  for (const z of P.LIST) {
    const ms = P.manuscript(z, long, { breaks: z.id.length % 2 === 0 });
    const all = P.toPages(ms, 'paren');
    const v = P.look(ms, 'paren', 3);
    assert.equal(v.total, all.length, z.id);
    assert.deepEqual(v.pages, all.slice(0, 3), z.id);
  }
});

test('作品に残すもの（賞ごとに直したあらすじと、AI の説明）：形のおかしなものは、読み込むときに落とす', () => {
  if (!globalThis.localStorage) { const m = new Map(); globalThis.localStorage = { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; }
  globalThis.window = globalThis;
  NS.UI = NS.UI || { uid: () => 'u' + Math.random().toString(36).slice(2) };
  require('../js/timeline.js');
  require('../js/store.js');
  const clean = (prizes) => { const p = NS.Store.newProject('x'); p.prizes = prizes; NS.Store.normalize(p); return p.prizes; };
  assert.deepEqual(clean({ dengeki: { syn: '直した。', ai: '調べものに使った。', me: '本名' }, 'orange/ch-1': { syn: '話のあらすじ' } }), { dengeki: { syn: '直した。', ai: '調べものに使った。' }, 'orange/ch-1': { syn: '話のあらすじ' } });
  assert.equal(clean({}), undefined);
  assert.equal(clean({ dengeki: { syn: '  ' }, '<img>': { syn: 'x' }, '../a': { syn: 'x' }, ga: 'x', mfj: null }), undefined);
  assert.equal(clean([1, 2]), undefined);
  assert.equal(clean('x'), undefined);
  assert.equal(clean({ ga: { syn: 'あ'.repeat(30000), ai: { toString: 'x' } } }).ga.syn.length, 20000);
  assert.ok(P.LIST.every((z) => /^[a-z][a-z0-9-]{0,29}$/.test(z.id)), '賞の id は、残せる形');
});

test('縦書きの英数字：1字と略語はまっすぐ、2字は横に並べ、英単語は寝かせる（W3C 日本語組版処理の要件）', () => {
  const U = (s) => Text.uprightRuns(s, true).map((r) => (r.type === 'text' ? '' : r.type + ':') + r.s).join('／');
  const want = {
    '3日後': '３日後', '12月': 'tcy:12／月', '2026年': '２０２６年', 'AIとGDP': 'tcy:AI／とＧＤＰ', 'Lv10': 'tcy:Lv／tcy:10', 'HP100': 'tcy:HP／１００',
    'Hello, world.と': 'side:Hello, world.／と', 'Wi-Fi': 'side:Wi-Fi', 'Tシャツ': 'Ｔシャツ', '3.5m': '３．５ｍ', '12:30': 'tcy:12／：／tcy:30', 'え！？と': 'え／tcy:!?／と', '(笑)': '（笑）', 'A4': 'tcy:A4',
    'hoshi_01@example.com': 'side:hoshi_01@example.com', 'https://example.com/a?b=1まで': 'side:https://example.com/a?b=1／まで', '090-1234-5678': '０９０－１２３４－５６７８', 'A+B': 'Ａ＋Ｂ', 'x=1': 'ｘ＝１',
  };
  Object.entries(want).forEach(([k, v]) => assert.equal(U(k), v, k));
  for (const s of Object.keys(want)) assert.equal(Text.uprightRuns(s, true).map((r) => r.s).join('').length, s.length, '字の数は変えない');
  assert.equal(Text.rubyToHtml('3日後に12人の<b>'), '３日後に<span class="tcy">12</span>人の＜ｂ＞');
  assert.equal(Text.rubyToHtml('3日後に12人の<b>', { vertical: false }), '3日後に12人の&lt;b&gt;');
});
