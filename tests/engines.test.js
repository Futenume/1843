// 添削・設定チェックエンジンのテスト（npm test または node --test tests/engines.test.js）
const test = require('node:test');
const assert = require('node:assert/strict');
require('../js/textstats.js');
require('../js/proofread.js');
require('../js/consistency.js');
const { Text, Proofread, Consistency } = globalThis.Tsuzuri;

const rules = (text, opts) => Proofread.proofread(text, opts);
const has = (issues, ruleId, text) => issues.some((i) => i.ruleId === ruleId && (text == null || i.text === text));

test('文・会話文の分割', () => {
  const a = Text.analyze('　彼は「行こう」と言った。「うん」「わかった」\n　空は青い！？　本当に。');
  assert.equal(a.dialogues.length, 3);
  assert.deepEqual(a.sentences.map((s) => s.kind), ['narration', 'dialogue', 'dialogue', 'narration', 'narration']);
  assert.equal(a.sentences[0].text, '彼は「行こう」と言った。');
});

test('補助動詞・形式名詞をひらく（オンにしたときだけ。表記ゆれとは食い違わない）', () => {
  const t = '　彼は見る事が出来なかった。その時、扉を開けて見ると、何かが走って行った。「待って下さい」';
  const off = rules(t);
  assert.ok(!off.some((i) => i.ruleId === 'hiraku'), 'ふだんはオフ');
  const on = rules(t, { rules: { hiraku: true } }).filter((i) => i.ruleId === 'hiraku');
  const pairs = on.map((i) => i.text + '→' + i.suggestion);
  ['事→こと', '出来→でき', '時→とき', '見→み', '行→い', '下さ→くださ'].forEach((p) => assert.ok(pairs.includes(p), p + ' ' + pairs.join(' ')));
  // 「大事」「仕事」「三時」などはそのまま
  const safe = rules('　大事な仕事が三時に終わった。', { rules: { hiraku: true } }).filter((i) => i.ruleId === 'hiraku');
  assert.equal(safe.length, 0);
  // オンのとき、ひらがなに揃えた語を表記ゆれで「漢字に戻す」とは言わない
  const mixed = rules('　見ることができる。見る事が出来る。することが、できる。', { rules: { hiraku: true } });
  assert.ok(!mixed.some((i) => i.ruleId === 'hyouki' && /こと|でき/.test(i.text)));
});

test('舞台（惑星）：本文の月・太陽の数、一日・一年の長さ、季節、地球の地名を照らし合わせる', () => {
  require('../js/planet.js');
  require('../js/worldrules.js');
  const W = globalThis.Tsuzuri.WorldRules;
  const st = W.normSetting({ kind: 'planet', name: 'アルテア', dayHours: 30, yearDays: 400, moons: 2, suns: 1, seasons: 'no', noEarth: true });
  const rules = { setting: st };
  assert.ok(W.active(rules));
  const msgs = W.scan('　二つの月が昇る。月が三つ見えた。一日は二十四時間しかない。三百六十五日が過ぎた。春が来た。地球が恋しい。日本語で話した。', rules).map((f) => f.message);
  assert.ok(!msgs.some((m) => m.includes('本文：「二つの月」')), '設定と同じ数は言わない');
  ['月が三つ', '一日は二十四時間', '三百六十五日', '春が来', '「地球」'].forEach((k) => assert.ok(msgs.some((m) => m.includes(k)), k + ' / ' + msgs.join('|')));
  assert.ok(!msgs.some((m) => m.includes('日本')), '「日本語」は言葉の名前なので言わない');
  // 地球が舞台なら調べない
  assert.equal(W.scan('月が三つ見えた。一日は二十四時間。', { setting: W.normSetting({ kind: 'japan' }) }).length, 0);
  // 月のない星
  assert.ok(W.scan('　満月の夜だった。', { setting: W.normSetting({ kind: 'planet', moons: 0 }) }).length === 1);
  // 変な値は直す
  const n = W.normSetting({ kind: 'x', gravity: 'abc', moons: -3, atmosphere: 'zzz', elements: [{ name: 5 }, 'bad'] });
  assert.equal(n.kind, ''); assert.equal(n.gravity, 1); assert.equal(n.moons, 0); assert.equal(n.atmosphere, 'earth'); assert.equal(n.elements.length, 1);
});

test('舞台（惑星）：設定どうしの矛盾（大気・水・重力・気温と、人物・生物）', () => {
  require('../js/planet.js');
  require('../js/worldrules.js');
  require('../js/creature.js');
  const W = globalThis.Tsuzuri.WorldRules;
  const mk = (setting, entries, world) => ({ rules: { setting: W.normSetting(setting), world: world || '' }, entries });
  const people = [{ id: 'c1', type: 'character', name: 'リオ', fields: {} }];
  const fish = { id: 'f1', type: 'creature', name: '大魚', fields: { habitat: '深い海' }, figure: { preset: 'fish' } };
  const dragon = { id: 'd1', type: 'creature', name: '黒竜', fields: { length: '40m' }, figure: { preset: 'dragon' } };
  // 大気がない：人も生き物も息ができない（理由を書けば消える）
  let is = W.settingIssues(mk({ kind: 'planet', atmosphere: 'none', water: 'none' }, people.concat([dragon])));
  assert.ok(is.some((i) => i.level === 'error' && i.about === 'people'));
  assert.ok(is.some((i) => i.level === 'error' && i.entryId === 'd1'));
  is = W.settingIssues(mk({ kind: 'planet', atmosphere: 'none', water: 'none', note: '人はドームの街に住む' }, people.concat([Object.assign({}, dragon, { fields: { length: '40m', body: '呼吸しない結晶の体' } })])));
  assert.ok(!is.some((i) => i.level === 'error'), JSON.stringify(is));
  // 水がない星の、水の生き物
  is = W.settingIssues(mk({ kind: 'planet', water: 'none' }, [fish]));
  assert.ok(is.some((i) => i.level === 'error' && i.entryId === 'f1' && /水のない/.test(i.message)));
  // 凍る星の液体の海
  is = W.settingIssues(mk({ kind: 'planet', tempC: -60, water: 'sea' }, []));
  assert.ok(is.some((i) => /液体の水の海/.test(i.message)));
  assert.ok(!W.settingIssues(mk({ kind: 'planet', tempC: -60, water: 'sea', note: '海は地熱で温かい' }, [])).some((i) => /液体の水の海/.test(i.message)));
  // 重力が強い星の巨大な生き物
  is = W.settingIssues(mk({ kind: 'planet', gravity: 1.8 }, [dragon]));
  assert.ok(is.some((i) => i.entryId === 'd1' && /体を支える/.test(i.message)));
  // 地球と同じなら何も言わない
  assert.equal(W.settingIssues(mk({ kind: 'isekai' }, people.concat([dragon, fish]))).length, 0);
  assert.equal(W.settingIssues(mk({ kind: 'japan', atmosphere: 'none' }, people)).length, 0, '地球が舞台なら惑星の値は使わない');
  // 設定の文章
  assert.ok(W.settingLines(W.normSetting({ kind: 'planet', name: 'アルテア', elements: [{ name: '星晶石', desc: '光る石' }] })).some((l) => l.includes('星晶石')));
});

test('舞台（惑星）：大きさと重力から星の密度を出し、主人公の出自（転生・転移）と照らし合わせる', () => {
  require('../js/planet.js');
  require('../js/worldrules.js');
  require('../js/creature.js');
  const W = globalThis.Tsuzuri.WorldRules;
  const mk = (setting, entries) => ({ rules: { setting: W.normSetting(setting), world: '' }, entries: entries || [] });
  // 地球と同じ大きさ・重力なら、地球と同じ数字
  const e1 = W.planetFacts(W.normSetting({ kind: 'planet' }));
  assert.equal(e1.circumference, 40030); assert.equal(e1.density, 5.5); assert.equal(e1.horizon, 4.5);
  // 直径2倍・重力1倍：密度は半分、表面積は4倍、地平線は遠い
  const e2 = W.planetFacts(W.normSetting({ kind: 'planet', size: 2, gravity: 1 }));
  assert.equal(e2.densityRatio, 0.5); assert.equal(e2.areaRatio, 4); assert.ok(e2.horizon > 6);
  // 小さいのに重力が強い（ありえないほど重い）／大きいのに重力が弱い（ガスの星）
  assert.ok(W.settingIssues(mk({ kind: 'planet', size: 0.3, gravity: 2 })).some((i) => i.level === 'warning' && /ありえない重さ/.test(i.message)));
  assert.ok(W.settingIssues(mk({ kind: 'planet', size: 4, gravity: 0.5 })).some((i) => i.level === 'warning' && /水より軽い/.test(i.message)));
  assert.equal(W.settingIssues(mk({ kind: 'planet', size: 1.5, gravity: 1.4 })).length, 0, 'ありえる組み合わせ');
  // 主人公：役割が「主人公」の人物。舞台で選んだらその人物
  const hero = { id: 'h1', type: 'character', name: 'ユウト', fields: { role: '主人公', origin: 'transfer' } };
  const other = { id: 'h2', type: 'character', name: 'リナ', fields: { origin: 'native' } };
  assert.equal(W.heroOf(mk({ kind: 'planet' }, [other, hero])).id, 'h1');
  assert.equal(W.heroOf(mk({ kind: 'planet', heroId: 'h2' }, [other, hero])).id, 'h2');
  // 地球から体ごと来た人は、酸素のない星では息ができない（理由を書けば消える）
  let is = W.settingIssues(mk({ kind: 'planet', atmosphere: 'no-oxygen' }, [hero, other]));
  assert.ok(is.some((i) => i.level === 'error' && i.entryId === 'h1' && /体ごと来た/.test(i.message)));
  const heroOk = Object.assign({}, hero, { fields: { role: '主人公', origin: 'transfer', background: '召喚の魔法の結界で守られ、息ができる' } });
  is = W.settingIssues(mk({ kind: 'planet', atmosphere: 'no-oxygen', note: 'この星の人は硫化霧を吸う体' }, [heroOk, other]));
  assert.ok(!is.some((i) => i.entryId === 'h1' && i.level === 'error'), JSON.stringify(is));
  // 舞台が日本なのに異世界へ転生、異世界なのに「異世界から日本へ」
  assert.ok(W.settingIssues(mk({ kind: 'japan' }, [Object.assign({}, hero, { fields: { origin: 'reborn' } })])).some((i) => /舞台が地球（日本）なのに/.test(i.message)));
  assert.ok(W.settingIssues(mk({ kind: 'isekai' }, [Object.assign({}, hero, { fields: { origin: 'reverse' } })])).some((i) => /舞台が異世界なのに/.test(i.message)));
  // 地球から来た人物がいれば、地球の地名は「参考」に
  const st = W.normSetting({ kind: 'planet', noEarth: true });
  assert.equal(W.scan('地球が恋しい。', { setting: st })[0].severity, 'warning');
  assert.equal(W.scan('地球が恋しい。', { setting: st }, { earthlings: true })[0].severity, 'info');
  // 設定の文章に主人公と大きさ
  const lines = W.settingLines(W.normSetting({ kind: 'planet', size: 2 }), mk({ kind: 'planet' }, [hero])).join('\n');
  assert.ok(lines.includes('主人公：ユウト（異世界転移') && lines.includes('直径が地球の2倍'));
});

test('文字数だけを速く数える（統計の文字数と同じ値）', () => {
  const samples = ['　|漢字《かんじ》の\n「テスト」　です。 abc', '', '《《傍点》》と魔法《まほう》\n\n　改行　', 'ABC　ｄｅｆ\t終わり'];
  samples.forEach((t) => assert.equal(Text.countChars(t), Text.stats(t).charsNoSpace, JSON.stringify(t)));
});

test('ルビ記法は位置を保ったまま無視し、統計からも除く', () => {
  const t = '|漢字《かんじ》と魔法《まほう》と《《傍点》》';
  assert.equal(Text.maskRuby(t).length, t.length);
  assert.equal(Text.stripRuby(t), '漢字と魔法と傍点');
  assert.match(Text.rubyToHtml(t), /<ruby>漢字<rt>かんじ<\/rt><\/ruby>/);
  assert.match(Text.rubyToHtml(t), /<em class="boten">傍点<\/em>/);
  assert.equal(Text.stats(t).charsNoSpace, 8);
});

test('文字数・原稿用紙換算', () => {
  const s = Text.stats('あ'.repeat(25) + '\n' + 'い'.repeat(10));
  assert.equal(s.chars, 35);
  assert.equal(s.gridLines, 3);
  assert.equal(s.pages, 1);
});

test('漢数字の変換', () => {
  assert.equal(Text.parseJaNumber('十七'), 17);
  assert.equal(Text.parseJaNumber('１７'), 17);
  assert.equal(Text.parseJaNumber('二〇二六'), 2026);
  assert.equal(Text.parseJaNumber('百二十'), 120);
  assert.equal(Text.toKanjiNumber(17), '十七');
  assert.equal(Text.toKanjiNumber(2026), '二千二十六');
});

test('ら抜き言葉', () => {
  const r = rules('今日は来れない。映画が見れる。食べれば分かる。泥まみれた。');
  assert.ok(has(r, 'ranuki', '来れ'));
  assert.ok(has(r, 'ranuki', '見れ'));
  assert.ok(!r.some((i) => i.ruleId === 'ranuki' && i.text.indexOf('食べ') >= 0), '食べれば は正しい');
  assert.ok(!r.some((i) => i.ruleId === 'ranuki' && i.text === 'みれ'), 'まみれる は対象外');
  assert.equal(r.find((i) => i.text === '来れ').suggestion, '来られ');
});

test('い抜き言葉は地の文だけ', () => {
  const r = rules('　彼は待ってた。\n「待ってたよ」\n　嬉しくてたまらない。なんでたまに来るの。');
  const inuki = r.filter((i) => i.ruleId === 'inuki');
  assert.equal(inuki.length, 1);
  assert.equal(inuki[0].suggestion, 'ていた');
});

// 敬体・常体の混在：JTF日本語標準スタイルガイド 1.1.1「敬体と常体を混在させない」。textlint の no-mix-dearu-desumasu と同じく多い方に揃え、文末だけを見る
test('地の文の敬体・常体の混在は、少ない方の文体の文を示す（会話文・（）の中は数えない）', () => {
  const only = (t) => rules(t).filter((i) => i.ruleId === 'style-mix');
  // 常体の地の文に、敬体が一文だけ
  const a = only('　朝が来た。窓を開けると、冷たい風が入ってきた。遠くで鐘が鳴っている。私はその音が好きでした。今日も一日が始まる。');
  assert.equal(a.length, 1);
  assert.equal(a[0].text, 'でした');
  assert.match(a[0].message, /常体（だ・である・〜た）/);
  // 敬体の地の文（昔話のような）に、常体が一文だけ
  const b = only('　よだかは、実にみにくい鳥です。顔は、まだらです。くちばしは、ひらたくて、耳までさけています。足は、よぼよぼで、一間とも歩けません。ほかの鳥は、よだかを嫌っていた。');
  assert.equal(b.length, 1);
  assert.equal(b[0].text, 'いた');
  assert.match(b[0].message, /敬体（です・ます）/);
  // 会話文の「です・ます」は人物の話し方なので数えない
  assert.equal(only('　朝の光が差し込んでいた。\n「おはようございます、ご主人様」\n　メイドが紅茶を差し出してきた。\n「午後は書類の整理でございます」\n　俺はため息をついた。平和な一日になりそうだ。').length, 0);
  // 「はい」と答えました。のように、会話を含む地の文は文末で数える
  assert.equal(only('　「はい」と彼女は答えました。\n　「ありがとう」と僕は言いました。\n　二人は並んで歩きました。\n　夕日が沈んでいく。')[0].text, 'いく');
  // （）の中の心の声や、会話で終わる文は数えない
  assert.equal(only('　私は走った。（間に合いました）\n　息が切れた。足が痛んだ。胸が鳴った。').length, 0);
  // 半々に近いのは、わざと混ぜているとみなす（手紙を挟むなど）
  assert.equal(only('　雨が降った。私は傘を持っていません。窓の外を見た。誰もいませんでした。').length, 0);
  // 体言止めや「〜けど。」は、どちらにも数えない
  assert.equal(only('　静かな夜。誰もいない部屋。私はひとりでした。窓の外の月。きれいだけど。').length, 0);
  // ルビの中の読みは文末の判定に使わない
  assert.equal(only('　彼は家に帰《かえ》りました。\n　空は晴れた。雲が流れた。鳥が鳴いた。')[0].text, 'ました');
  // 切れる
  assert.equal(rules('　朝が来た。風が入ってきた。鐘が鳴っている。音が好きでした。一日が始まる。', { rules: { 'style-mix': false } }).filter((i) => i.ruleId === 'style-mix').length, 0);
});

test('重言・慣用句・誤字', () => {
  const r = rules('頭痛が痛い。的を得た意見。完壁だ。絶対絶命。違和感を感じる。日に日に強くなる。');
  assert.ok(has(r, 'redundant', '頭痛が痛'));
  assert.ok(has(r, 'misuse', '的を得'));
  assert.ok(has(r, 'typo', '完壁'));
  assert.ok(has(r, 'typo', '絶対絶命'));
  assert.ok(has(r, 'redundant', '違和感を感じ'));
  assert.ok(!r.some((i) => i.text === '日に日に'), '日に日に は正しい');
});

test('記号の作法', () => {
  const r = rules('「そうだね。」\n…と思った。――いや、―違う。・・・\n「本当!?嘘」');
  assert.ok(has(r, 'bracket-period', '。'));
  assert.ok(has(r, 'ellipsis', '…'));
  assert.ok(has(r, 'ellipsis', '・・・'));
  assert.ok(has(r, 'dash', '―'));
  assert.ok(!r.some((i) => i.ruleId === 'dash' && i.text === '――'));
  assert.ok(has(r, 'halfwidth', '!?'));
  assert.ok(has(r, 'exclamation-space'));
});

test('括弧の対応', () => {
  const r = rules('「こんにちは』\n「閉じてない\nこれは」余分');
  assert.equal(r.filter((i) => i.ruleId === 'brackets').length >= 3, true);
});

test('段落の字下げは作品の書き方に合わせる', () => {
  const indented = rules('　一段落目。\n　二段落目。\n三段落目。');
  assert.equal(indented.filter((i) => i.ruleId === 'indent').length, 1);
  const flat = rules('一段落目。\n二段落目。\n三段落目。');
  assert.equal(flat.filter((i) => i.ruleId === 'indent').length, 0);
});

test('長文・読点・文末の連続', () => {
  const long = 'あ'.repeat(120) + '。';
  assert.ok(has(rules(long), 'sentence-length'));
  assert.ok(has(rules('あ、い、う、え、お、か。'), 'commas'));
  const r = rules('　彼は歩いた。空を見た。風が吹いた。');
  assert.equal(r.filter((i) => i.ruleId === 'ending-repeat').length, 1);
});

test('表記ゆれは作品全体の多数派に寄せる', () => {
  const corpus = ['それができる。これもできる。', '彼にも出来る。'];
  const r = rules(corpus[1], { corpus });
  const h = r.find((i) => i.ruleId === 'hyouki');
  assert.ok(h);
  assert.equal(h.suggestion, 'でき');
});

test('表記統一ルールと一括修正', () => {
  const text = '「わかった。」とサーバは言った';
  const r = rules(text, { styleRules: [{ from: 'サーバ', to: 'サーバー' }] });
  assert.ok(has(r, 'style-rule', 'サーバ'));
  const fixed = Proofread.applyFixes(text, r.filter((i) => i.fixable));
  assert.equal(fixed, '「わかった」とサーバーは言った。');
});

test('ルビを含む箇所は壊さない', () => {
  const r = rules('|魔法《まほう》を使う。');
  const fixed = Proofread.applyFixes('|魔法《まほう》を使う。', r.filter((i) => i.fixable));
  assert.equal(fixed, '|魔法《まほう》を使う。');
});

test('無視リスト', () => {
  const r = rules('映画が見れる。', { ignore: new Set(['ranuki|見れ']) });
  assert.ok(!has(r, 'ranuki'));
});

// ───── 設定矛盾チェック ─────
const entries = [
  { id: 'a', type: 'character', name: '斎藤 蓮', aliases: ['レン'], fields: { firstPerson: '俺', hair: '黒', eyes: '琥珀色', age: '17' },
    relations: [{ targetId: 'b', calls: 'ミリアさん' }], appear: {} },
  { id: 'b', type: 'character', name: 'ミリア・ヴァイス', aliases: ['ミリア'], fields: { firstPerson: '私', hair: '銀', eyes: '青', age: '16' },
    relations: [{ targetId: 'a', calls: '蓮くん' }], appear: { until: 3, reason: '死亡' } },
  { id: 'c', type: 'place', name: 'アルセイド王国', aliases: ['アルセイド'], fields: {} },
];
const text = [
  '　斉藤は窓の外を見た。',
  '「僕は行かないよ」と蓮は言った。',
  '　ミリアは振り返った。「蓮さん、待って！」',
  '　ミリア・バイスの金色の髪が揺れた。',
  '　十八歳の蓮は、ミリアの青い瞳を見つめた。',
  '　アルセイト王国の騎士団長グラハムが現れた。グラハムは剣を抜いた。',
  '蓮「ミリアさん、俺が守る」',
  '「ミリア、下がれ！」と蓮が叫んだ。スマホが鳴った。',
].join('\n');
const res = Consistency.check(text, { entries, chapterNo: 5, rules: { ng: [{ word: 'スマホ', reason: '存在しない', suggestion: '伝令' }] } });
const cIssue = (rule, t) => res.issues.find((i) => i.ruleId === rule && (t == null || i.text === t));

test('話者推定（後置・前置・台本形式）', () => {
  const methods = res.speakers.map((s) => s.method).sort();
  assert.deepEqual(methods, ['after', 'after', 'before', 'prefix']);
});

test('名前の表記ゆれ（異体字・カタカナ・誤字候補）', () => {
  assert.equal(cIssue('name-variant', '斉藤').suggestion, '斎藤');
  assert.equal(cIssue('name-variant', 'ミリア・バイス').suggestion, 'ミリア・ヴァイス');
  assert.equal(cIssue('name-variant', 'アルセイト').severity, 'info');
});

test('一人称・呼び方・外見・年齢・退場後の発言・NGワード', () => {
  assert.ok(cIssue('first-person', '僕'));
  assert.ok(!res.issues.some((i) => i.ruleId === 'first-person' && i.text === '俺'));
  assert.ok(cIssue('calls', '蓮さん'));
  assert.ok(cIssue('calls', 'ミリア'));
  assert.ok(!res.issues.some((i) => i.ruleId === 'calls' && i.text === 'ミリアさん'));
  assert.ok(cIssue('appearance', '金色の髪'));
  assert.ok(!res.issues.some((i) => i.ruleId === 'appearance' && i.text.indexOf('青') >= 0));
  assert.ok(cIssue('age', '十八歳'));
  assert.ok(cIssue('timeline'));
  assert.equal(cIssue('ng-word', 'スマホ').suggestion, '伝令');
});

test('未登録の固有名詞候補', () => {
  assert.ok(res.candidates.some((c) => c.word === 'グラハム'));
});

test('色の慣用句は外見チェックしない', () => {
  const r = Consistency.check('　蓮は白い目で見られた。蓮は泣いて赤い目をしていた。', { entries });
  assert.equal(r.issues.filter((i) => i.ruleId === 'appearance').length, 0);
});

test('登場回数の集計', () => {
  const counts = Consistency.countMentionsByEntry(['蓮とミリア。蓮。', 'アルセイド王国'], entries);
  assert.equal(counts[0].a, 2);
  assert.equal(counts[0].b, 1);
  assert.equal(counts[1].c, 1);
});

// ───── 地図 ─────
require('../js/mapengine.js');
const { MapEngine } = globalThis.Tsuzuri;

test('旧形式の地図（地点・自動記号）を新形式に変換', () => {
  const H = MapEngine.generate(40, 26, { preset: 'island', seed: 7 });
  const old = {
    id: 'm1', name: '旧地図', gw: 40, gh: 26, cell: 6, seed: 7, height: MapEngine.encodeHeights(H),
    lines: [], areas: [], labels: [],
    markers: [{ id: 'mk1', x: 100, y: 60, type: 'capital', name: '王都', entryId: 'e1', note: '' }],
    style: { palette: 'parchment', glyphs: true, compass: true, title: true, grid: false },
  };
  MapEngine.migrate(old);
  assert.ok(Array.isArray(old.stamps));
  assert.equal(old.markers, undefined);
  const cap = old.stamps.find((s) => s.a === 'sym-capital');
  assert.ok(cap && cap.name === '王都' && cap.entryId === 'e1');
  assert.ok(old.stamps.some((s) => s.a === 'compass'));
  assert.equal(old.style.title, 'plain');
  assert.equal(old.style.grid, 'none');
  assert.ok(old.layers && old.layers.stamps);
});

test('新しい地図は山や森の素材を自動で置き、陸と海の区別を保存できる', () => {
  const m = MapEngine.newMap('t', { preset: 'continent', size: 's', seed: 99 });
  assert.ok(m.stamps.length > 50);
  assert.ok(m.stamps.some((s) => s.a.startsWith('mountain')));
  const H = MapEngine.decodeHeights(m.height, m.gw * m.gh);
  const again = MapEngine.decodeHeights(MapEngine.encodeHeights(H), m.gw * m.gh);
  for (let i = 0; i < H.length; i++) assert.equal(Math.sign(again[i]) || 1, Math.sign(H[i]) || 1);
});

// ───── 特殊な読み（ルビ） ─────
require('../js/readings.js');
const { Readings } = globalThis.Tsuzuri;

test('アイデア帳・設定資料から読み方を集める', () => {
  const project = {
    ideas: [
      { id: 'i1', kind: '読み方', word: '足', reading: 'アルファ', body: '' },
      { id: 'i2', kind: 'アイデア', body: '魔眼《イビルアイ》は代償が重い' },
      { id: 'i3', kind: '読み方', body: '刹那＝せつな\n終焉（エンド）' },
      { id: 'i4', kind: '技名', word: '紅蓮斬', reading: 'クリムゾンスラッシュ', by: 'リオ', body: '炎をまとった剣で斬る' },
      { id: 'i5', kind: '技名', word: '流星歩', reading: '', by: '', body: '' },
    ],
    entries: [{ id: 'e1', name: '星晶石', reading: 'せいしょうせき' }, { id: 'e2', name: '斎藤 蓮', reading: 'さいとう れん' }],
  };
  const list = Readings.collect(project);
  const has = (b, r) => list.some((x) => x.base === b && x.reading === r);
  assert.ok(has('足', 'アルファ'));
  assert.ok(has('魔眼', 'イビルアイ'));
  assert.ok(has('刹那', 'せつな'));
  assert.ok(has('終焉', 'エンド'));
  assert.ok(has('星晶石', 'せいしょうせき'));
  assert.ok(has('蓮', 'れん'));
  assert.ok(has('紅蓮斬', 'クリムゾンスラッシュ'), '技名の読みも、登録した読み方になる');
  assert.ok(!list.some((x) => x.base === '流星歩'), '読みのない技名は、読み方には入れない');
});

test('登録した特殊な読みのルビは添削しない', () => {
  const text = '　彼は|足《アルファ》を構えた。魔眼《イビルアイ》が光る。';
  const before = rules(text);
  assert.ok(before.some((i) => i.ruleId === 'ruby' && i.text.includes('アルファ') && i.action && i.action.type === 'register-reading'), '未登録なら特殊な読みとして提案');
  const readings = Readings.index([{ base: '足', reading: 'アルファ' }, { base: '魔眼', reading: 'いびるあい' }]);
  const after = rules(text, { readings });
  assert.ok(!after.some((i) => i.ruleId === 'ruby'), '登録済み（ひらがな・カタカナの違いも同一視）なら指摘しない');
});

test('登録と違う読み・空のルビ・ルビの揺れ', () => {
  const readings = Readings.index([{ base: '足', reading: 'アルファ' }]);
  const r1 = rules('|足《アルフア》が動く。', { readings });
  const w = r1.find((i) => i.ruleId === 'ruby');
  assert.ok(w && w.severity === 'warning' && w.suggestion === 'アルファ');
  assert.equal(Proofread.applyFixes('|足《アルフア》が動く。', [w]), '|足《アルファ》が動く。');
  assert.ok(rules('|空《》').some((i) => i.ruleId === 'ruby' && i.severity === 'error'));
  const corpus = ['刹那《せつな》と刹那《せつな》', '刹那《いっしゅん》'];
  const r2 = rules(corpus[1], { corpus });
  assert.ok(r2.some((i) => i.ruleId === 'ruby' && i.suggestion === 'せつな'));
});

require('../js/dictdata.js');
const { DictData } = globalThis.Tsuzuri;

test('創作辞典：語・読み（カタカナも可）・言い換えで引ける', () => {
  const byWord = DictData.search('茜色');
  assert.ok(byWord.some((g) => g.items.some((it) => it.w === '茜色' && /^#[0-9a-f]{6}$/i.test(it.c))));
  const byReading = DictData.search('アカネ');
  assert.ok(byReading.some((g) => g.items.some((it) => it.w === '茜色')), 'カタカナの読みでも引ける');
  const syn = DictData.search('見る');
  assert.ok(syn.some((g) => g.cat.id === 'thesaurus' && g.items.some((it) => it.s && it.s.length > 3)), '言い換えの候補が出る');
  assert.deepEqual(DictData.search('  '), []);
  assert.equal(DictData.kata2hira('アルファ'), 'あるふぁ');
});

test('世界観NGワード：台詞は常に、地の文は語り手しだい', () => {
  const ng = [{ word: 'メートル', reason: '単位は歩', suggestion: '歩' }];
  const firstText = '　僕は剣を握った。百メートル先に敵がいる。僕の足は震えていた。\n「十メートル下がれ」と師匠が叫んだ。';
  const thirdText = '　リオは剣を握った。百メートル先に敵がいる。彼の足は震えていた。\n「十メートル下がれ」と師匠が叫んだ。';
  const ngIssues = (t, narrator, scope) => Consistency.check(t, { rules: { ng: ng.map((r) => Object.assign({}, r, { scope })) }, narrator }).issues.filter((i) => i.ruleId === 'ng-word');
  // 自動判定：一人称 → 地の文も警告
  const a = ngIssues(firstText, 'auto');
  assert.equal(a.length, 2);
  assert.ok(a.every((i) => i.severity === 'warning'));
  // 神視点 → 台詞だけ
  const o = ngIssues(thirdText, 'omniscient');
  assert.equal(o.length, 1);
  assert.ok(o[0].inDialogue && o[0].text === 'メートル');
  // 三人称（自動判定でも）→ 地の文は参考（info）
  const t = ngIssues(thirdText, 'auto');
  assert.deepEqual(t.map((i) => i.severity).sort(), ['info', 'warning']);
  // 語ごとの対象：台詞だけ／台詞も地の文も
  assert.equal(ngIssues(firstText, 'first', 'dialogue').length, 1);
  assert.ok(ngIssues(thirdText, 'omniscient', 'all').every((i) => i.severity === 'warning'));
  assert.equal(ngIssues(thirdText, 'omniscient', 'all').length, 2);
});

test('語り手の自動判定（地の文の一人称）', () => {
  assert.equal(Consistency.detectNarrator('　俺はため息をついた。俺たちの村は小さい。').kind, 'first');
  assert.equal(Consistency.detectNarrator('　彼女は私立高校に通っている。公私ともに忙しい。「私は平気」と彼女は笑った。').kind, 'third');
  const r = Consistency.detectNarrator('　わたしは窓を開けた。わたしの部屋は二階にある。');
  assert.equal(r.kind, 'first');
  assert.equal(r.pronoun, 'わたし');
});

require('../js/publish.js');
const { Publish } = globalThis.Tsuzuri;

test('投稿サイト用の書き出し：ルビと傍点の変換', () => {
  const src = '　|星晶石《せいしょうせき》と魔法《まほう》と《《傍点》》。\n「笑顔（えがお）だ」';
  assert.equal(Publish.convert(src, 'kakuyomu').text, '　|星晶石《せいしょうせき》と|魔法《まほう》と《《傍点》》。\n「笑顔（えがお）だ」');
  const n = Publish.convert(src, 'narou');
  assert.equal(n.text, '　|星晶石《せいしょうせき》と|魔法《まほう》と|傍《・》|点《・》。\n「笑顔|（えがお）だ」');
  assert.equal(n.stats.parenGuard, 1, '「漢字（かな）」が勝手にルビにならないよう | を入れる');
  assert.equal(Publish.convert(src, 'pixiv').text, '　[[rb:星晶石 > せいしょうせき]]と[[rb:魔法 > まほう]]と[[emphasismark:傍点 > ﹅]]。\n「笑顔（えがお）だ」');
  assert.equal(Publish.convert(src, 'alphapolis').text, '　#星晶石__せいしょうせき__#と#魔法__まほう__#と#傍__・__##点__・__#。\n「笑顔（えがお）だ」');
  assert.equal(Publish.convert(src, 'paren').text, '　星晶石（せいしょうせき）と魔法（まほう）と傍点。\n「笑顔（えがお）だ」');
  assert.equal(Publish.convert(src, 'plain').text, '　星晶石と魔法と傍点。\n「笑顔（えがお）だ」');
});

test('ルビ記法：「｜《」は「《」そのもの、ルビは50字まで、どの書き出しでも同じに分ける', () => {
  // カクヨム記法：《 の前に ｜ を置くとルビにならず「《」が出る
  assert.equal(Text.stripRuby('東京都｜《とうきょうと》'), '東京都《とうきょうと》');
  assert.equal(Text.rubyToHtml('東京都|《とうきょうと》と|魔法《まほう》', { vertical: false }), '東京都《とうきょうと》と<ruby>魔法<rt>まほう</rt></ruby>');
  assert.equal(Text.stripRuby('｜《《強調》》'), '《《強調》》', '｜《《 は傍点にしない');
  // 文字の位置は変えない（解析用の埋め字）
  const src = '　東京都｜《とうきょうと》と|魔法《まほう》と《《傍点》》。';
  assert.equal(Text.maskRuby(src).length, src.length);
  // ルビは50字まで（カクヨムの上限）、親文字は20字まで
  const r50 = 'あ'.repeat(50);
  assert.equal(Text.stripRuby('|魔法《' + r50 + '》'), '魔法');
  assert.equal(Text.stripRuby('|魔法《' + r50 + 'あ》'), '|魔法《' + r50 + 'あ》');
  assert.equal(Text.stripRuby('|' + 'あ'.repeat(20) + '《かな》'), 'あ'.repeat(20));
  assert.equal(Text.stripRuby('|' + 'あ'.repeat(21) + '《かな》'), '|' + 'あ'.repeat(21) + '《かな》');
  // 〇 と互換漢字も縦棒なしで親文字になる
  assert.equal(Text.stripRuby('二〇《にーまる》と﨑《さき》'), '二〇と﨑');
  // 傍点は句読点・括弧・！？には打たない（＃＆＠ などの記号には打つ）
  assert.deepEqual(Array.from('あ、。「」！？・…ー々＃').map(Text.takesBoten), [true, false, false, false, false, false, false, false, false, true, true, true]);
  // Word と原稿用紙の書き出しも同じ分け方（｜《 は「《」）
  require('../js/genko.js');
  const g = globalThis.Tsuzuri.Genko.layout([{ title: '', body: '都｜《と》と《《あ、い》》' }], { chars: 20, lines: 20, chapterTitles: false });
  const cells = g.pages[0][0].cells;
  assert.equal(cells.map((c) => c.t).join(''), '都《と》とあ、い');
  assert.deepEqual(cells.filter((c) => c.boten).map((c) => c.t), ['あ', 'い'], '読点には傍点を打たない');
});

test('投稿サイト用の書き出し：各サイトの決まり（なろうの自動ルビ止め・ルビの上限・カクヨムの｜《）', () => {
  // 「｜《」：なろう・カクヨムは |《、ルビの記法を持たないところは《 のまま
  const esc = '東京都｜《とうきょうと》';
  assert.equal(Publish.convert(esc, 'kakuyomu').text, '東京都|《とうきょうと》');
  assert.equal(Publish.convert(esc, 'narou').text, '東京都|《とうきょうと》');
  assert.equal(Publish.convert(esc, 'narou').stats.escapes, 1);
  assert.equal(Publish.convert(esc, 'pixiv').text, '東京都《とうきょうと》');
  assert.equal(Publish.convert(esc, 'plain').text, '東京都《とうきょうと》');
  // なろうは英字のあとの（かな）《かな》もルビにする → |（ |《 で止める（なろうでは｜が消える）
  const n = Publish.convert('ＨＰ（ヒットポイント）とＭＰ《マジックポイント》、山田（やまだ　たろう）、3（さん）', 'narou');
  assert.equal(n.text, 'ＨＰ|（ヒットポイント）とＭＰ|《マジックポイント》、山田|（やまだ　たろう）、3（さん）');
  assert.equal(n.stats.parenGuard, 2);
  // 読みが20字までのかなは自動でルビになるので止める。（漢字）はルビにならないのでそのまま
  assert.equal(Publish.convert('魔法（' + 'ま'.repeat(20) + '）と魔法（術式）', 'narou').text, '魔法|（' + 'ま'.repeat(20) + '）と魔法（術式）');
  // なろうで表示できるルビ：親文字10字、読みはかなだけなら20字・ほかを含むと10字まで
  assert.equal(Publish.narouRubyOk('魔'.repeat(10), 'ま'.repeat(20)), true);
  assert.equal(Publish.narouRubyOk('魔'.repeat(11), 'ま'), false);
  assert.equal(Publish.narouRubyOk('魔法', 'ま'.repeat(21)), false);
  assert.equal(Publish.narouRubyOk('魔法', 'マジック・ロード'), true);
  assert.equal(Publish.narouRubyOk('魔法', '魔のちからを使う術式'), true);
  assert.equal(Publish.narouRubyOk('魔法', '魔のちからを使う術式だ'), false);
  // 1字ずつの傍点は、句読点・括弧には打たない（日本語組版処理の要件）
  assert.equal(Publish.convert('《《まさか、そんな！》》', 'narou').text, '|ま《・》|さ《・》|か《・》、|そ《・》|ん《・》|な《・》！');
  assert.equal(Publish.convert('《《まさか、そんな》》', 'alphapolis').text, '#ま__・__##さ__・__##か__・__#、#そ__・__##ん__・__##な__・__#');
  // 字下げを付けるかは、読者に見える最初の字で決める（《《 で始まる行にも付ける）
  assert.equal(Publish.convert('《《まさか》》と思った。\n「台詞」', 'kakuyomu', { indent: 'add' }).text, '　《《まさか》》と思った。\n「台詞」');
  assert.equal(Publish.convert('東京都｜《とうきょうと》', 'kakuyomu', { indent: 'add' }).text, '　東京都|《とうきょうと》');
  // 見える字数：記法・なろうの |（ は数えない
  assert.equal(Publish.visibleLength('笑顔|（えがお）', 'narou'), 7);
  assert.equal(Publish.visibleLength('#魔法__まほう__#と#傍__・__#', 'alphapolis'), 4);
  assert.equal(Publish.visibleLength('[[emphasismark:傍点 > ﹅]]と[[rb:魔法 > まほう]]', 'pixiv'), 5);
});

test('取り込み：pixiv の傍点・アルファポリスのルビ・「・」のルビの傍点をそろえる（書き出しと往復できる）', () => {
  require('../js/importtext.js');
  const I = globalThis.Tsuzuri.ImportText;
  const norm = (s) => I.normalizeMarkup(s).text;
  assert.equal(norm('[[emphasismark:傍点 > ﹅]]と[[emphasismark:強調>・]]'), '《《傍点》》と《《強調》》');
  assert.equal(norm('[b:太字]と[i:斜体]と[[jumpuri:公式 > https://example.com/]][jump:2]'), '太字と斜体と公式');
  assert.equal(norm('#魔法__まほう__#と#単語__・__#'), '|魔法《まほう》と《《単語》》');
  assert.equal(norm('|ま《・》|さ《・》|か《・》、|そ《・》|ん《・》|な《・》！'), '《《まさか、そんな》》！');
  assert.equal(norm('|強調《・・》と|漢字《・・・》'), '《《強調》》と|漢字《・・・》', '点の数が合わないものはルビのまま');
  assert.equal(norm('笑顔|（えがお）と東京都|《とうきょうと》'), '笑顔（えがお）と東京都|《とうきょうと》');
  const r = I.normalizeMarkup('#魔法__まほう__#[[rb:剣 > けん]][[emphasismark:あ > ﹅]]|い《・》');
  assert.equal(r.ruby, 2);
  assert.equal(r.emphasis, 2);
  // 書き出し → 取り込み で同じ本文に戻る（表示が同じ）
  const src = '　|星晶石《せいしょうせき》と魔法《まほう》と《《まさか、そんな》》。「笑顔（えがお）だ」ＨＰ（ヒットポイント）';
  const view = (s) => Text.rubyToHtml(s, { vertical: false });
  ['narou', 'kakuyomu', 'alphapolis', 'pixiv'].forEach((f) => {
    assert.equal(view(norm(Publish.convert(src, f).text)), view(src), f);
  });
  ['narou', 'kakuyomu'].forEach((f) => assert.equal(view(norm(Publish.convert('東京都｜《とうきょうと》', f).text)), '東京都《とうきょうと》', f));
});

test('投稿サイト用の書き出し：投稿の画面のアドレスは、決まった4つだけ', () => {
  const sites = Object.entries(Publish.FORMATS).filter(([, f]) => f.site);
  assert.deepEqual(sites.map(([k]) => k), ['narou', 'kakuyomu', 'alphapolis', 'pixiv']);
  const host = { narou: 'syosetu.com', kakuyomu: 'kakuyomu.jp', alphapolis: 'www.alphapolis.co.jp', pixiv: 'www.pixiv.net' };
  const help = { narou: 'syosetu.com', kakuyomu: 'kakuyomu.jp', alphapolis: 'www.alphapolis.co.jp', pixiv: 'www.pixiv.help' };
  for (const [k, { site }] of sites) {
    const u = new URL(site.url); const g = new URL(site.help);
    assert.equal(u.protocol, 'https:', k); assert.equal(u.hostname, host[k]); assert.equal(u.search + u.hash + u.username, '', `${k}：何も足さない`);
    assert.equal(g.protocol, 'https:', k); assert.equal(g.hostname, help[k]);
    assert.ok(site.short && site.page && site.how.length >= 2 && site.how.every((l) => l.length === 2 && l.every(Boolean)), `${k}：説明がそろっている`);
  }
});

test('投稿サイト用の書き出し：投稿する前の注意（全話・字数・絵文字）', () => {
  const say = (t, f, n) => Publish.siteNotes(t, f, n).map((x) => x.text).join('／');
  assert.equal(say('あ'.repeat(70000), 'narou', 1), '', '70,000字ちょうどは、入る');
  assert.match(say('あ'.repeat(70001), 'narou', 1), /1話 70,000字まで.*70,001字/);
  assert.equal(say(('あ'.repeat(100) + '\n').repeat(700), 'narou', 1), '', '改行は数えない');
  assert.match(say('あ'.repeat(100001), 'alphapolis', 1), /1話 100,000字まで/);
  assert.equal(say('あ'.repeat(200000), 'kakuyomu', 1), '', '公式の説明にない上限は、言わない');
  assert.match(say('やあ😀😀', 'narou', 1), /絵文字が 2つ/);
  assert.equal(say('やあ😀', 'kakuyomu', 1), '');
  assert.match(say('本文', 'narou', 3), /1話ずつ投稿/);
  assert.equal(say('本文', 'pixiv', 3), '');
  assert.equal(say('本文', 'plain', 3), '');
});

test('投稿サイト用の書き出し：字下げ・空行・記号・複数話', () => {
  const src = '地の文。\n「台詞!?」\n\n\n　続き。';
  assert.equal(Publish.convert(src, 'plain', { indent: 'add', fullwidthMarks: true }).text, '　地の文。\n「台詞！？」\n\n\n　続き。');
  assert.equal(Publish.convert(src, 'plain', { indent: 'remove', blankLines: true }).text, '地の文。\n\n「台詞!?」\n\n続き。');
  const long = Publish.convert('|超長い名前の古代魔法陣《とてもながいなまえのこだいまほうじん》', 'narou');
  assert.equal(long.stats.longRuby.length, 1, 'なろうの文字数制限を超えるルビを知らせる');
  const chs = [{ title: '第一話', body: '本文1' }, { title: '第二話', body: '本文2' }];
  assert.equal(Publish.convertChapters(chs, 'pixiv', { includeTitle: true }).text, '[chapter:第一話]\n本文1\n[newpage]\n[chapter:第二話]\n本文2');
  assert.equal(Publish.visibleLength('[[rb:魔法 > まほう]]と[chapter:x]', 'pixiv'), 3);
});

test('同じ語の近い繰り返し（地の文だけ・名前と数の語は除く）', () => {
  const t = '　魔法陣が光り、魔法陣から炎が出た。\n「魔法陣だ、魔法陣！」\n　一人、また一人と倒れた。\n　アルベインは走った。アルベインは止まらない。';
  const hits = rules(t, { names: ['リオ・アルベイン'] }).filter((i) => i.ruleId === 'word-repeat');
  assert.deepEqual(hits.map((i) => i.text), ['魔法陣']);
  assert.equal(t.slice(hits[0].start, hits[0].end), '魔法陣');
  assert.ok(hits[0].start > t.indexOf('魔法陣'), '2回目の方を指摘する');
  // 離れていれば指摘しない
  const far = '　魔法陣が光った。' + '彼は長い長い通路を歩き続けた。'.repeat(3) + '魔法陣は消えていた。';
  assert.equal(rules(far).filter((i) => i.ruleId === 'word-repeat' && i.text === '魔法陣').length, 0);
});

test('話者推定：間に別の主語があれば名前から推定しない', () => {
  const entries = [{ id: 't', type: 'character', name: '太郎', aliases: [], fields: { firstPerson: '俺' }, relations: [], appear: {}, custom: [] }];
  const sp = (text) => Consistency.check(text, { entries, rules: { ng: [] } }).speakers.map((s) => s.name);
  assert.deepEqual(sp('　太郎が言いかけたとき、彼女が「ねえ」と言った。'), []);
  assert.deepEqual(sp('「わかった」と彼女が言うと、太郎は頷いた。'), []);
  assert.deepEqual(sp('　太郎は彼女の手を取った。「行こう」'), ['太郎']);
  assert.deepEqual(sp('「行くぞ」と太郎は言った。'), ['太郎']);
  // 誤った推定で一人称の食い違いを出さない
  const issues = Consistency.check('　太郎が言いかけたとき、彼女が「私も行く」と言った。', { entries, rules: { ng: [] } }).issues;
  assert.ok(!issues.some((i) => i.ruleId === 'first-person'));
});

test('同じ語の繰り返し：言い直し（〜というには）は除く', () => {
  const t = '　彼女は友人だ。いや、友人というには近すぎる。';
  assert.equal(rules(t).filter((i) => i.ruleId === 'word-repeat').length, 0);
});

test('話者推定：台詞だけの行（次の行・前の行から）', () => {
  const entries = [
    { id: 'k', type: 'character', name: 'カイル', aliases: [], fields: { firstPerson: '俺' }, relations: [], appear: {}, custom: [] },
    { id: 'e', type: 'character', name: 'エリス', aliases: [], fields: { firstPerson: 'あたし' }, relations: [], appear: {}, custom: [] },
  ];
  const check = (t) => Consistency.check(t, { entries, rules: { ng: [] } });
  // 次の行に「カイルは〜言った」
  let r = check('「僕が行く」\n　カイルは呆れたように言った。');
  assert.deepEqual(r.speakers.map((s) => s.method), ['next']);
  assert.ok(r.issues.some((i) => i.ruleId === 'first-person' && i.severity === 'warning'));
  // 前の行の主語（確度が低いので参考扱い）
  r = check('　カイルは振り返った。剣を抜く。\n「僕が行く」');
  assert.deepEqual(r.speakers.map((s) => s.name + '/' + s.method), ['カイル/context']);
  assert.ok(r.issues.some((i) => i.ruleId === 'first-person' && i.severity === 'info'));
  // 前の行で最後に主語になった人物を採る。名前でない主語（彼女が…）が後にあれば推定しない
  assert.deepEqual(check('　カイルは振り返った。エリスが手を振る。\n「僕が行く」').speakers.map((s) => s.name), ['エリス']);
  assert.equal(check('　カイルは振り返った。彼女が手を振る。\n「僕が行く」').speakers.length, 0);
  assert.equal(check('　カイルは振り返り、エリスが手を振るのを見た。\n「僕が行く」').speakers.length, 0);
  // 次の行が発話の動詞でなければ推定しない
  assert.equal(check('「いただきます！」\n　エリスは目を輝かせてスプーンを手に取った。').speakers.length, 0);
});

test('同じ語の繰り返し：名前の一部（黒霧の森 → 黒霧）も除く', () => {
  const t = '　黒霧の森は静かだった。黒霧の森の奥で、何かが動いた。';
  assert.equal(rules(t, { names: ['黒霧の森'] }).filter((i) => i.ruleId === 'word-repeat').length, 0);
  assert.equal(rules(t).filter((i) => i.ruleId === 'word-repeat').length, 1);
});

test('世界地図：いくつもの大陸・極地は海（氷は描画）・地球規模の縮尺。緯度と経度の線は、はじめは出さない', () => {
  for (const seed of [11, 42, 7]) {
    const m = MapEngine.newMap('世界', { preset: 'world', seed });
    assert.equal(m.gw, 420);
    assert.equal(m.gh, 210);
    assert.equal(m.style.grid, 'none');
    assert.equal(m.style.world, true);
    assert.ok(m.style.ice);
    assert.ok(m.style.kmPerCell > 50, '一周およそ4万kmの縮尺');
    const H = MapEngine.decodeHeights(m.height, m.gw * m.gh);
    // 陸のかたまりの数（小さすぎる島は数えない）
    const seen = new Uint8Array(H.length);
    let big = 0;
    for (let i = 0; i < H.length; i++) {
      if (H[i] <= 0 || seen[i]) continue;
      let n = 0;
      const st = [i];
      seen[i] = 1;
      while (st.length) {
        const k = st.pop();
        n++;
        const x = k % m.gw;
        const y = (k / m.gw) | 0;
        [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(([dx, dy]) => {
          const nx = x + dx;
          const ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= m.gw || ny >= m.gh) return;
          const j = ny * m.gw + nx;
          if (!seen[j] && H[j] > 0) { seen[j] = 1; st.push(j); }
        });
      }
      if (n > 600) big++;
    }
    assert.ok(big >= 3, `大陸が3つ以上（seed ${seed}：${big}）`);
    // 最上段・最下段と左右の端は海
    for (let x = 0; x < m.gw; x++) { assert.ok(H[x] <= 0); assert.ok(H[(m.gh - 1) * m.gw + x] <= 0); }
    for (let y = 0; y < m.gh; y++) { assert.ok(H[y * m.gw] <= 0); assert.ok(H[y * m.gw + m.gw - 1] <= 0); }
  }
});

test('町と道の自動配置：道は水の上を通らない／世界地図の仮の名前', () => {
  for (const preset of ['continent', 'island', 'coast']) {
    const m = MapEngine.newMap('国', { preset, seed: 42, towns: true });
    const H = MapEngine.decodeHeights(m.height, m.gw * m.gh);
    const towns = m.stamps.filter((s) => ['castle', 'town', 'village', 'port'].includes(s.a));
    assert.ok(towns.length >= 5, preset + '：町や村が置かれる');
    assert.equal(towns.filter((s) => s.a === 'castle').length, 1, '王都はひとつ');
    assert.ok(towns.every((s) => s.name), '仮の名前が付く');
    assert.equal(new Set(towns.map((s) => s.name)).size, towns.length, '名前は重ならない');
    const roads = m.lines.filter((l) => l.kind === 'road' || l.kind === 'highway');
    assert.ok(roads.length >= 3, '道でつながる');
    roads.forEach((r) => r.points.forEach(([x, y]) => {
      assert.ok(MapEngine.sampleH(H, m.gw, m.gh, m.cell, x, y) > 0, '道は陸の上');
    }));
  }
  const w = MapEngine.newMap('世界', { preset: 'world', seed: 7, names: true });
  assert.ok(w.labels.filter((l) => /大陸$/.test(l.text)).length >= 3);
  assert.ok(w.labels.some((l) => /(海|洋)$/.test(l.text)));
});

test('地図：道は川を渡る所を選ぶ（同じ川を何度も渡らない）・長い一直線にならない・山や木で道をふさがない', () => {
  const E = MapEngine;
  // 経路の決まり：平らな陸を縦に流れる川。向こう岸へは1回だけ渡り、同じ側どうしは渡らない
  {
    const gw = 60; const gh = 40; const cell = 4;
    const H = new Float32Array(gw * gh).fill(0.1);
    // 蛇行する川（x＝25〜35 をくねりながら上から下へ）
    const pts = [];
    for (let y = 0; y <= gh * cell; y += 6) pts.push([(30 + 5 * Math.sin(y / 18)) * cell, y]);
    const map = { gw, gh, cell, lines: [{ id: 'r', kind: 'river', points: pts, w: 1 }] };
    const rx = E.riverCrossCells(map, 4);
    // 川はすき間なく写る：上下に隣り合う行のどこかで、4近傍でつながる
    for (let y = 1; y < gh - 1; y++) {
      const row = []; for (let x = 0; x < gw; x++) if (rx.riv[y * gw + x] > 0) row.push(x);
      assert.ok(row.length >= 1, '川のマスがどの行にもある ' + y);
      const next = []; for (let x = 0; x < gw; x++) if (rx.riv[(y + 1) * gw + x] > 0) next.push(x);
      assert.ok(row.some((x) => next.includes(x)), '縦につながる ' + y);
    }
    const crossings = (path) => { let n = 0; for (let i = 1; i < path.length; i++) { const a = rx.riv[path[i - 1][1] * gw + path[i - 1][0]] > 0; const b = rx.riv[path[i][1] * gw + path[i][0]] > 0; if (b && !a) n++; } return n; };
    const ex = { riv: rx.riv, near: rx.near };
    const opp = E.terrainRoute(H, null, gw, gh, 10 * gw + 5, 30 * gw + 54, null, new Uint8Array(gw * gh), 90000, ex);
    assert.equal(crossings(opp), 1, '向こう岸へは1回だけ渡る');
    const same = E.terrainRoute(H, null, gw, gh, 5 * gw + 8, 34 * gw + 12, null, new Uint8Array(gw * gh), 90000, ex);
    assert.equal(crossings(same), 0, '同じ側どうしは川を渡らない');
    // すでに道が渡っている所（橋）は使い回す：2本目の道は1本目の橋を通る
    const road = new Uint8Array(gw * gh);
    const first = E.terrainRoute(H, null, gw, gh, 20 * gw + 5, 20 * gw + 54, null, road, 90000, ex);
    const bridge = first.find(([x, y]) => rx.riv[y * gw + x] > 0);
    const second = E.terrainRoute(H, null, gw, gh, 14 * gw + 6, 26 * gw + 52, null, road, 90000, ex);
    assert.ok(second.some(([x, y]) => Math.abs(x - bridge[0]) <= 1 && Math.abs(y - bridge[1]) <= 1), '2本目は同じ橋を渡る');
    // 合流した区間は重ねて引かない（すでに道のあるマスで区切る）
    const runs = E.roadRuns(second);
    assert.ok(runs.every((r) => r.pts.slice(1, -1).every(([x, y], i) => !second.onRoad[second.indexOf(r.pts[i + 1])])), '区間の中は新しいマスだけ');
  }
  // 自動の町と道
  const segP = (a, b, c, d) => {
    const r1x = b[0] - a[0]; const r1y = b[1] - a[1]; const r2x = d[0] - c[0]; const r2y = d[1] - c[1];
    const den = r1x * r2y - r1y * r2x; if (Math.abs(den) < 1e-9) return null;
    const t = ((c[0] - a[0]) * r2y - (c[1] - a[1]) * r2x) / den; const u = ((c[0] - a[0]) * r1y - (c[1] - a[1]) * r1x) / den;
    return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? [a[0] + r1x * t, a[1] + r1y * t] : null;
  };
  const segD = (x, y, a, b) => { const dx = b[0] - a[0]; const dy = b[1] - a[1]; const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1))); return Math.hypot(x - (a[0] + dx * t), y - (a[1] + dy * t)); };
  for (const [preset, size, seed, climate] of [['continent', 'l', 24680, 'temperate'], ['continent', 'l', 5, 'warm'], ['coast', 'm', 1222, 'warm'], ['inland', 'm', 1333, 'temperate']]) {
    const m = E.newMap('t', { preset, size, seed, climate, towns: true });
    const tag = preset + seed;
    const rivers = m.lines.filter((l) => (l.kind === 'river' || l.kind === 'stream') && l.points.length > 1);
    const roads = m.lines.filter((l) => /^(road|highway|trail)$/.test(l.kind) && l.points.length > 1);
    const towns = m.stamps.filter((s) => /^(castle|town|village|port)$/.test(s.a));
    assert.ok(roads.length >= 3, tag + '：道がある');
    // 同じ道が同じ川を2回以上渡る組（川べりの町の絵の中は数えない）
    let multi = 0;
    roads.forEach((rd) => rivers.forEach((rv) => {
      const xs = [];
      for (let a = 1; a < rd.points.length; a++) for (let b = 1; b < rv.points.length; b++) {
        const p = segP(rd.points[a - 1], rd.points[a], rv.points[b - 1], rv.points[b]);
        if (!p || towns.some((t) => Math.hypot(t.x - p[0], t.y - p[1]) < 12) || xs.some((q) => Math.hypot(q[0] - p[0], q[1] - p[1]) < 5)) continue;
        xs.push(p);
      }
      if (xs.length >= 2) multi++;
    }));
    assert.ok(multi <= 1, `${tag}：同じ川を何度も渡る道 ${multi}`);
    // 定規で引いたような長い一直線がない（1区間が 50マス＝200px まで）
    roads.forEach((rd) => { for (let a = 1; a < rd.points.length; a++) assert.ok(Math.hypot(rd.points[a][0] - rd.points[a - 1][0], rd.points[a][1] - rd.points[a - 1][1]) <= 200, tag + '：長い一直線'); });
    // 道の点（2px ごと）は、山の絵（三角形）の中を通らない。木は道の上に置かない
    const rp = [];
    roads.forEach((rd) => { for (let a = 1; a < rd.points.length; a++) { const p = rd.points[a - 1]; const q = rd.points[a]; const L = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1; for (let s2 = 0; s2 <= L; s2 += 2) rp.push([p[0] + (q[0] - p[0]) * s2 / L, p[1] + (q[1] - p[1]) * s2 / L]); } });
    const over = m.stamps.filter((s) => /^mountain/.test(s.a)).filter((s) => {
      const w = 10 * s.s; const h = 22 * s.s;
      return rp.some(([x, y]) => y <= s.y && y >= s.y - h && Math.abs(x - s.x) <= w * (1 - (s.y - y) / h));
    });
    assert.equal(over.length, 0, tag + '：道にかかる山 ' + over.length);
    const trees = m.stamps.filter((s) => /^tree/.test(s.a) && roads.some((rd) => rd.points.some((q, a) => a > 0 && segD(s.x, s.y, rd.points[a - 1], q) < 1.2)));
    assert.ok(trees.length <= 6, tag + '：道の上の木 ' + trees.length);
  }
});

test('国に分ける：国の数・陸だけの塗り・国境・国名・作り直しの印', () => {
  for (const [preset, size, seed] of [['world', 'w', 3], ['continent', 'm', 11], ['archipelago', 'm', 5]]) {
    const m = MapEngine.newMap('t', { preset, size, seed, stamps: false });
    const n = m.gw * m.gh;
    const H = MapEngine.decodeHeights(m.height, n);
    const B = MapEngine.decodeBiomes(m.biome, n);
    const r = MapEngine.autoCountries(m, H, B, seed, { count: 5, capitals: true });
    assert.equal(r.count, 5, preset + '：指定した数の国');
    const groups = new Set(r.areas.map((a) => a.group));
    assert.equal(groups.size, 5, preset + '：どの国にも塗りがある');
    assert.ok(r.areas.every((a) => a.land && a.gen === 'country' && /^#[0-9a-f]{6}$/i.test(a.color) && a.points.length >= 3));
    assert.equal(r.labels.length, 5);
    assert.ok(r.labels.every((l) => /(王国|公国|帝国|共和国|連邦|首長国|皇国|連合|神聖国)$/.test(l.text) && l.x > 0 && l.x < m.gw * m.cell));
    // 国名の文字（塗りと結びつく）
    r.areas.forEach((a) => assert.ok(r.labels.some((l) => l.id === a.nameLabel)));
    if (preset !== 'archipelago') assert.ok(r.borders.length >= (preset === 'world' ? 1 : 2) && r.borders.every((b) => b.kind === 'border' && b.points.length >= 2));
    // 国境は陸の上だけ
    r.borders.forEach((b) => b.points.forEach(([x, y]) => {
      const gx = Math.min(m.gw - 1, Math.floor(x / m.cell));
      const gy = Math.min(m.gh - 1, Math.floor(y / m.cell));
      let land = false;
      for (let dy = -1; dy <= 0; dy++) for (let dx = -1; dx <= 0; dx++) { const k = (gy + dy) * m.gw + gx + dx; if (k >= 0 && H[k] > 0) land = true; }
      assert.ok(land, '国境の点が陸に接する');
    }));
  }
  // 紋章の旗：国ごとに1つ、国の色を深くした色で、地図の中に
  {
    const m = MapEngine.newMap('t', { preset: 'continent', size: 'm', seed: 21, stamps: false });
    const n = m.gw * m.gh;
    const r = MapEngine.autoCountries(m, MapEngine.decodeHeights(m.height, n), MapEngine.decodeBiomes(m.biome, n), 21, { count: 4, heraldry: true });
    const ban = r.stamps.filter((s) => s.a === 'banner');
    assert.equal(ban.length, 4, '国ごとに紋章の旗');
    assert.ok(ban.every((s) => /^#[0-9a-f]{6}$/.test(s.tint) && s.gen === 'country' && s.x > 0 && s.x < m.gw * m.cell && s.v >= 0 && s.v < 12));
    const none = MapEngine.autoCountries(m, MapEngine.decodeHeights(m.height, n), MapEngine.decodeBiomes(m.biome, n), 21, { count: 4 });
    assert.ok(!none.stamps.some((s) => s.a === 'banner'), '選ばなければ旗は置かない');
  }
  // 世界地図は最初から国に分けられる（大陸名は外し、海の名前は残す）
  const w = MapEngine.newMap('世界', { preset: 'world', seed: 9, names: true, countries: true });
  assert.ok(w.areas.length >= 6);
  assert.ok(!w.labels.some((l) => /大陸$/.test(l.text)));
  assert.ok(w.labels.some((l) => /(海|洋)$/.test(l.text)));
  assert.ok(w.stamps.some((s) => s.a === 'sym-capital' && s.name));
});

test('版を比べる：両方の本文を復元でき、足した・消した文字数が合う', () => {
  require('../js/diff.js');
  const { Diff } = globalThis.Tsuzuri;
  const back = (segs, side) => segs.filter((s) => s.type === 'eq' || s.type === side).map((s) => s.text).join('');
  const a = '　リオは走った。\n「待って」\n三行目。\n';
  const b = '　リオは急いで走った。\n「待ってよ」\n三行目。\n新しい段落。';
  const r = Diff.diffText(a, b);
  assert.equal(back(r.segs, 'del'), a);
  assert.equal(back(r.segs, 'ins'), b);
  assert.equal(r.added, 10);
  assert.equal(r.removed, 0);
  assert.equal(r.blocks, 3);
  // 書き換えた段落は1文字ずつ比べる（段落まるごとの入れ替えにしない）
  assert.ok(r.segs.some((s) => s.type === 'ins' && s.text === '急いで'));
  // ランダムな本文でも、必ず元に戻せる
  const al = 'あいう\nえ';
  for (let t = 0; t < 200; t++) {
    const g = () => Array.from({ length: (t * 7) % 37 }, (_, i) => al[(i * 13 + t * 5) % al.length]).join('');
    const x = g();
    const y = g().split('').reverse().join('');
    const rr = Diff.diffText(x, y);
    assert.equal(back(rr.segs, 'del'), x);
    assert.equal(back(rr.segs, 'ins'), y);
  }
  assert.equal(Diff.diffText('同じ', '同じ').blocks, 0);
});

test('テキストの取り込み：見出しで話に分ける・作品名・ルビと傍点の変換・文字コード', () => {
  require('../js/importtext.js');
  const { ImportText: I } = globalThis.Tsuzuri;
  const r = I.parse('星の物語\n\n第一話　旅立ち\n　朝。\n\n第二話：森\n[[rb:魔物 > まもの]]がいる。\n[newpage]\n続き\n\nエピローグ\n　おわり。', 'auto');
  assert.equal(r.title, '星の物語');
  assert.deepEqual(r.chapters.map((c) => c.title), ['第一話　旅立ち', '第二話：森', '第3話', 'エピローグ']);
  assert.equal(r.chapters[1].body, '|魔物《まもの》がいる。');
  assert.equal(r.ruby, 1);
  assert.deepEqual(I.parse('# 一章\n本文1\n## 二章\n本文2').chapters.map((c) => c.title), ['一章', '二章']);
  // 青空文庫の傍点と注記
  assert.equal(I.parse('彼は静かに［＃「静かに」に傍点］言った［＃ここで字下げ終わり］。').chapters[0].body, '彼は《《静かに》》言った。');
  // 本文中の長い行は見出しにしない／分けない設定
  assert.equal(I.parse('第一話を読んだ彼女は、その日のうちに続きを書き始めて、気がつけば夜が明けていたのだった。').chapters.length, 1);
  assert.equal(I.parse('第一話\n本文', 'none').chapters.length, 1);
  assert.equal(I.parse('一\n\n\n\n二', 'blank').chapters.length, 2);
  // Shift_JIS と UTF-8 の判定
  const sj = new Uint8Array([0x82, 0xa0, 0x82, 0xa2, 0x82, 0xa4, 0x8a, 0xbf, 0x8e, 0x9a]);
  assert.deepEqual(I.decodeBytes(sj), { text: 'あいう漢字', encoding: 'Shift_JIS' });
  assert.equal(I.decodeBytes(new TextEncoder().encode('あいう')).encoding, 'UTF-8');
  assert.equal(I.decodeBytes(new Uint8Array([0xef, 0xbb, 0xbf, 0xe3, 0x81, 0x82])).text, 'あ');
});

test('EPUB：ZIP の形（mimetype が先頭・無圧縮）、目次、縦書き、ルビ、XML として正しい', () => {
  require('../js/epub.js');
  const { Epub } = globalThis.Tsuzuri;
  const p = { id: 'p1', title: '星の物語 & <A>', author: '作者', chapters: [{ title: '第一話', body: '　|魔物《まもの》が来た。\n\n「本当に!?」\u0001' }, { title: '第二話', body: '二話。' }] };
  const r = Epub.build(p, { vertical: true, date: new Date('2026-01-02T03:04:05Z') });
  const u8 = r.data;
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  assert.equal(dv.getUint32(0, true), 0x04034b50);
  assert.equal(dv.getUint16(8, true), 0, '無圧縮');
  assert.equal(new TextDecoder().decode(u8.slice(30, 38)), 'mimetype');
  assert.equal(new TextDecoder().decode(u8.slice(38, 58)), 'application/epub+zip');
  assert.deepEqual(r.files.slice(0, 2), ['mimetype', 'META-INF/container.xml']);
  const text = new TextDecoder().decode(u8);
  assert.ok(text.includes('page-progression-direction="rtl"'));
  assert.ok(text.includes('<ruby>魔物<rt>まもの</rt></ruby>'));
  assert.ok(text.includes('<span class="tcy">!?</span>'));
  assert.ok(text.includes('星の物語 &amp; &lt;A&gt;'));
  assert.ok(text.includes('「本当に<span class="tcy">!?</span>」</p>'), 'XML に使えない文字は除く');
  assert.ok(text.includes('<dcterms:modified') === false && text.includes('2026-01-02T03:04:05Z'));
  // 同じ作品なら同じ識別子
  assert.equal(Epub.uuidFrom('p1'), Epub.uuidFrom('p1'));
  // どんな ID でも正しい UUID の形（以前は「-」が混じることがあった）
  for (let i = 0; i < 500; i++) assert.match(Epub.uuidFrom('p' + i.toString(36) + 'x' + i * 7919), /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-a[0-9a-f]{3}-[0-9a-f]{12}$/);
  assert.notEqual(Epub.uuidFrom('p1'), Epub.uuidFrom('p2'));
  // CRC32 の既知の値
  assert.equal(Epub.crc32(new TextEncoder().encode('123456789')), 0xcbf43926);
});

test('Word（.docx）：応募書式の用紙・字数・行数、縦書き、ルビ・傍点・縦中横、XML として正しい', () => {
  require('../js/epub.js');
  require('../js/docx.js');
  const { Docx } = globalThis.Tsuzuri;
  const p = { id: 'p1', title: '星の物語 & <A>', author: '作者', chapters: [{ title: '第一話', body: '　|魔物《まもの》が来た。《《本当に》》12時!?\u0001\n\n　次の段落。' }, { title: '第二話', body: '二話。' }] };
  const r = Docx.build(p, { date: new Date('2026-01-02T03:04:05Z') });
  assert.deepEqual(r.files.slice(0, 1), ['[Content_Types].xml']);
  assert.ok(r.files.includes('word/document.xml') && r.files.includes('word/styles.xml') && r.files.includes('word/footer1.xml'));
  const text = new TextDecoder().decode(r.data);
  const docStart = text.indexOf('<w:document');
  const doc = text.slice(docStart, text.indexOf('</w:document>') + 13);
  // XML の開き・閉じタグがつり合っている
  const stack = [];
  doc.replace(/<(\/?)([a-zA-Z:]+)[^>]*?(\/?)>/g, (m, close, name, self) => {
    if (self) return m;
    if (close) assert.equal(stack.pop(), name, '閉じタグ ' + name);
    else stack.push(name);
    return m;
  });
  assert.equal(stack.length, 0);
  assert.ok(doc.includes('<w:textDirection w:val="tbRl"/>'), '縦書き');
  assert.ok(doc.includes('w:orient="landscape"'), 'A4横');
  assert.ok(/<w:docGrid w:type="linesAndChars" w:linePitch="\d+" w:charSpace="-?\d+"\/>/.test(doc));
  assert.ok(doc.includes('<w:rubyBase><w:r><w:t xml:space="preserve">魔物</w:t></w:r></w:rubyBase>') && doc.includes('>まもの</w:t>'), 'ルビ');
  assert.ok(doc.includes('<w:em w:val="comma"/>'), '傍点');
  assert.ok(/w:vert="1"[^>]*\/><\/w:rPr><w:t xml:space="preserve">12</.test(doc) && /w:vert="1"[^>]*\/><\/w:rPr><w:t xml:space="preserve">!\?</.test(doc), '縦中横');
  assert.ok(doc.includes('星の物語 ＆ ＜Ａ＞') && !doc.includes('\u0001'), '縦書きでは、1字だけの半角は全角にして、まっすぐ置く');
  assert.ok(doc.includes('<w:br w:type="page"/>'), '扉のあとと話ごとの改ページ');
  // 1行の字数・1枚の行数が用紙に収まる（40字×34行）
  const L = r.layout;
  assert.ok(L.land && L.pw === 16838 && L.ph === 11906);
  assert.ok(Math.abs((L.ph - L.top - L.bottom) - (L.pt + L.charSpace / 4096) * 20 * 40) < 30, '40字が1行に収まる');
  assert.ok(Math.abs((L.pw - L.left - L.right) - L.linePitch * 34) < 30, '34行が1枚に収まる');
  // 横書き・（）書きのルビ
  const h = new TextDecoder().decode(Docx.build(p, { vertical: false, ruby: 'paren', chars: 40, lines: 30 }).data);
  assert.ok(!h.includes('tbRl') && h.includes('魔物（まもの）') && !h.includes('<w:ruby>') && h.includes('<w:em w:val="dot"/>'));
  assert.ok(h.includes('星の物語 &amp; &lt;A&gt;'), '横書きでは、半角のまま（XML の記号は、書きかえる）');
  // 枚数の目安
  assert.equal(Docx.estimatePages([{ title: 'a', body: 'あ'.repeat(85) }], { chars: 40, lines: 34 }), 2);
});

test('原稿用紙の割り付け：題・名前の位置、ぶら下げ、開き括弧の送り、半角数字', () => {
  require('../js/publish.js');
  require('../js/genko.js');
  const { Genko } = globalThis.Tsuzuri;
  const r = Genko.layout([{ title: '第一話', body: '　あいうえおかきくけこさしすせそたちつて。次。\n「数は12345!?」' }], { chars: 20, lines: 20, title: '星の物語', author: '山田' });
  const ln = r.pages[0];
  const txt = (l) => l.cells.map((c) => c.t || '_').join('');
  assert.equal(txt(ln[0]), '___星の物語', '題は4マス目から');
  assert.equal(ln[1].cells.length, 19, '名前は最後の1マスを空ける');
  assert.equal(txt(ln[1]).slice(-2), '山田');
  assert.equal(txt(ln[3]), '__第一話');
  assert.equal(ln[5].cells.length, 20);
  assert.equal(ln[5].hang && ln[5].hang.t, '。', '行の頭の句点は前の行にぶら下げる');
  assert.equal(txt(ln[6]), '次。');
  const nums = ln[7].cells.filter((c) => c.tcy).map((c) => c.t);
  assert.deepEqual(nums, ['!?'], '3桁からの数字は、1字ずつまっすぐ');
  assert.equal(txt(ln[7]), '「数は１２３４５!?」');
  // 開き括弧は行の最後のマスに置かない
  const r2 = Genko.layout([{ title: '', body: 'あ'.repeat(19) + '「い」' }], { chars: 20, lines: 20, chapterTitles: false });
  assert.equal(r2.pages[0][0].cells.length, 19);
  assert.equal(r2.pages[0][1].cells[0].t, '「');
  // ページ数
  const r3 = Genko.layout([{ title: '', body: Array.from({ length: 50 }, () => 'あ'.repeat(20)).join('\n') }], { chars: 20, lines: 20, chapterTitles: false });
  assert.equal(r3.pages.length, 3);
  // 閉じ括弧が2つ続く（『』」・。」）ときは、2つまとめて前の行にぶら下げ、次の行の頭に閉じ括弧を残さない
  const L = (body) => Genko.layout([{ title: '', body }], { chars: 10, lines: 20, chapterTitles: false }).pages[0].filter((l) => l.cells.length || l.hang);
  let x = L('「あいうえおか『きく』」と言った。');
  assert.equal(x[0].hang.t, '』」');
  assert.equal(x[1].cells[0].t, 'と');
  x = L('あいうえおかきくけこ。」次');
  assert.equal(x[0].hang.t, '。」');
  // 「……」「――」は行をまたいで分けない
  x = L('あいうえおかきくけ……と言った。');
  assert.equal(x[0].cells.length, 9);
  assert.equal(x[1].cells.slice(0, 2).map((c) => c.t).join(''), '……');
  x = L('あいうえおかきく――と');
  assert.equal(x[0].cells.slice(-2).map((c) => c.t).join(''), '――', 'ちょうど収まるなら同じ行に');
});

test('名前を考える：種類ごとの形・読み・重なりなし・すでにある名前は出さない', () => {
  require('../js/names.js');
  const { Names } = globalThis.Tsuzuri;
  Object.keys(Names.STYLES).forEach((st) => {
    const list = Names.generate(st, { seed: 3, count: 20 });
    assert.equal(list.length, 20, st);
    assert.equal(new Set(list.map((n) => n.name)).size, 20, st + '：同じ名前を出さない');
  });
  const jp = Names.generate('jp', { seed: 5, count: 30, gender: 'f' });
  assert.ok(jp.every((n) => /^[ぁ-ん]+ [ぁ-ん]+$/.test(n.reading) && n.name === n.family + n.given && n.note === '女性'));
  assert.ok(Names.generate('jpOld', { seed: 2, count: 60 }).every((n) => !/^.+お/.test(n.name) || !n.family), '「お菊」に姓を付けない');
  assert.ok(Names.generate('west', { seed: 1, count: 10 }).every((n) => /^[ァ-ヶー]+・/.test(n.name)));
  assert.ok(Names.generate('placeJp', { seed: 1, count: 10 }).every((n) => /^[ぁ-ん]+$/.test(n.reading)));
  // 同じシードなら同じ結果、すでにある名前は避ける
  assert.deepEqual(Names.generate('elf', { seed: 9, count: 5 }), Names.generate('elf', { seed: 9, count: 5 }));
  const first = Names.generate('jp', { seed: 4, count: 1 })[0].name;
  assert.ok(!Names.generate('jp', { seed: 4, count: 10, avoid: [first] }).some((n) => n.name === first));
});

test('時間がかかりすぎない：とても長い漢字の並び・閉じない記号・細工したテキストの取り込み', () => {
  const { Text, Publish, ImportText } = globalThis.Tsuzuri;
  require('../js/readings.js');
  const t0 = Date.now();
  Publish.convert('漢'.repeat(100000), 'narou', {});
  Text.rubyToHtml('漢'.repeat(100000), { vertical: true });
  Text.rubyToHtml('《《'.repeat(50000), {});
  ImportText.normalizeMarkup('あ'.repeat(100000) + '［＃');
  ImportText.normalizeMarkup('［＃'.repeat(50000));
  ImportText.normalizeMarkup('[[rb:'.repeat(40000));
  assert.ok(Date.now() - t0 < 3000, '合わせて3秒以内（' + (Date.now() - t0) + 'ms）');
  // ふつうのルビ・傍点はこれまでどおり
  assert.equal(Text.rubyToHtml('東京《とうきょう》と《《強調》》'), '<ruby>東京<rt>とうきょう</rt></ruby>と<em class="boten">強調</em>');
});

test('世界観ルール：単位・お金・暦・時計・文明・外来語を、この世界の言い方に換算して指摘する', () => {
  require('../js/planet.js');
  require('../js/worldrules.js');
  const { WorldRules: W } = globalThis.Tsuzuri;
  assert.equal(W.parseNum('二百五十'), 250);
  assert.equal(W.parseNum('一万二千'), 12000);
  assert.equal(W.parseNum('２５０'), 250);
  assert.equal(W.kanji(12030), '一万二千三十');
  const rules = {
    units: { list: [{ kind: 'length', name: '歩', amount: 0.75 }, { kind: 'length', name: '里', amount: 4000 }, { kind: 'weight', name: '斤', amount: 600 }] },
    currency: { units: [{ name: '金貨', value: 10000 }, { name: '銀貨', value: 100 }, { name: '銅貨', value: 1 }], yen: 100 },
    calendar: { era: '王国暦', weekdays: ['光の日', '風の日', '火の日', '水の日', '木の日', '金の日', '土の日'], months: Array.from({ length: 12 }, (_, i) => (i + 1) + 'の月'), noClock: true },
    tech: { cats: ['electric', 'clock', 'firearm'], loanwords: true },
  };
  const t = '「百メートル先だ」五キロ歩いた。十キロの荷物。三千メートル。千円。関東一円。円形。白金貨。月曜日。西暦。三月。三ヶ月。三時。一時は。十分だ。十分後。電話。砂時計。時計。拳銃。ドア。ドアノブ。リオ。センチメンタル。インチキ。';
  const got = {};
  W.scan(t, rules, { names: ['リオ'] }).forEach((f) => { got[t.slice(f.start, f.end)] = f.suggestion; });
  assert.equal(got['百メートル'], '約百三十歩');
  assert.equal(got['五キロ'], '一里あまり');
  assert.equal(got['十キロ'], '約十七斤', '「十キロの荷物」は重さ');
  assert.equal(got['三千メートル'], '一里足らず');
  assert.equal(got['千円'], '銅貨十枚');
  assert.ok('白金貨' in got && got['月曜日'] === '光の日' && got['西暦'] === '王国暦' && got['三月'] === '3の月');
  assert.ok('三時' in got && '十分' in got && got['電話'] === '使い' && '時計' in got && '拳銃' in got && got['ドア'] === '戸');
  // 拾ってはいけないもの
  ['関東一円', '一円', '円形', '三ヶ月', 'ヶ月', '一時', '砂時計', 'ドアノブ', 'リオ', 'センチ', 'インチ'].forEach((w) => assert.ok(!(w in got), w + ' は指摘しない'));
  assert.equal(Object.keys(got).filter((k) => k === '十分').length, 1, '「十分だ」は時間ではない');
  // 決めていない種類は指摘しない
  assert.equal(W.scan('百メートルと千円', { units: { list: [{ kind: 'weight', name: '斤', amount: 600 }] } }).length, 0);
  assert.equal(W.active({}), false);
});

test('世界観ルール：設定矛盾チェックに組み込み（台詞は常に・地の文は語り手しだい・NGワードと重ならない）', () => {
  const { Consistency } = globalThis.Tsuzuri;
  const rules = { ng: [{ word: 'メートル', suggestion: '歩' }], units: { list: [{ kind: 'length', name: '歩', amount: 0.75 }] }, tech: { cats: ['electric'] } };
  const text = '「百メートル先だ」\n　彼は電話を取った。二十メートル先に。';
  const omni = Consistency.check(text, { entries: [], rules, narrator: 'omniscient' }).issues;
  const first = Consistency.check(text, { entries: [], rules, narrator: 'first' }).issues;
  const w = (list) => list.filter((i) => i.ruleId === 'world').map((i) => i.text);
  const ng = (list) => list.filter((i) => i.ruleId === 'ng-word').map((i) => i.text);
  // NGワード「メートル」があるので、単位の指摘はそこと重ならない（電話だけ）
  assert.deepEqual(w(omni), ['電話'], '神視点：地の文の単位は指摘しないが、この世界にない物（電話）は指摘する');
  assert.deepEqual(ng(omni), ['メートル']);
  assert.deepEqual(ng(first), ['メートル', 'メートル']);
  // NGワードがなければ、単位の指摘が換算つきで出る
  const res = Consistency.check(text, { entries: [], rules: { units: rules.units }, narrator: 'first' }).issues.filter((i) => i.ruleId === 'world');
  assert.deepEqual(res.map((i) => [i.text, i.suggestion]), [['百メートル', '約百三十歩'], ['二十メートル', '約二十七歩']]);
  assert.ok(res.every((i) => i.fixable));
});

test('世界観ルール：試行錯誤で見つけた誤検出を起こさない', () => {
  const { WorldRules: W } = globalThis.Tsuzuri;
  const rules = {
    units: { list: [{ kind: 'length', name: '歩', amount: 0.75 }, { kind: 'length', name: '里', amount: 4000 }, { kind: 'weight', name: '斤', amount: 600 }] },
    currency: { units: [{ name: '金貨', value: 10000 }, { name: '銀貨', value: 100 }, { name: '銅貨', value: 1 }], yen: 100 },
    calendar: { months: Array.from({ length: 12 }, (_, i) => (i + 1) + 'の月'), noClock: true },
    tech: { cats: ['firearm', 'electric', 'vehicle', 'record', 'paper'], loanwords: true },
  };
  const found = (t) => W.scan(t, rules).map((f) => [t.slice(f.start, f.end), f.suggestion]);
  // 期間の「一月ほど」「三月後」は月の名前ではない／「十分です」「十分でいい」は時間ではない
  assert.deepEqual(found('一月ほど旅をした。三月後に会おう。十分です。十分でいいよ。五分五分だ。三分の一。'), []);
  assert.deepEqual(found('一月一日'), [['一月', '1の月']]);
  // 「一ミリも」→「少しも」、とても大きさの違う「数十キロ」や1枚に満たない「十円」は言い換えを出さない
  assert.deepEqual(found('一ミリも動かない'), [['一ミリ', '少し']]);
  assert.deepEqual(found('数十キロの道'), [['数十キロ', null]]);
  assert.deepEqual(found('十円玉'), [['十円', null]]);
  // 全角の数字はそのまま全角で
  assert.deepEqual(found('１万円'), [['１万円', '銀貨１枚']]);
  // 熟語の一部の「銃」は置き換えない（「銃眼」→「弩眼」にしない）
  assert.deepEqual(found('銃眼から'), [['銃', null]]);
  // 和風（外来語を控える）では、言い換えも和風に
  assert.deepEqual(found('電話と列車と写真と紙幣'), [['電話', '使い'], ['列車', '駕籠'], ['写真', '絵姿'], ['紙幣', '小判']]);
  assert.deepEqual(found('障子を開けるとテーブルがあった。ドアノブ。ゴロゴロ。'), [['テーブル', '卓']]);
});

test('造語のお金：組み合わせを考える・設定にないお金や書き間違い・読みの登録・表記ゆれ', () => {
  const { WorldRules: W, Consistency } = globalThis.Tsuzuri;
  require('../js/readings.js');
  const { Readings } = globalThis.Tsuzuri;
  // 漢字の造語は「〜貨」で読みつき、高い順・名前は重ならない
  const sets = W.coinSets('kanji', 5, 6);
  assert.equal(sets.length, 6);
  sets.forEach((st) => {
    assert.equal(st.coins.length, 3);
    assert.ok(st.coins.every((c) => /貨$/.test(c.name) && /^[ぁ-ん]+か$/.test(c.reading)));
    assert.ok(st.coins[0].value > st.coins[1].value && st.coins[1].value > st.coins[2].value && st.coins[2].value === 1);
    assert.equal(new Set(st.coins.map((c) => c.name)).size, 3);
  });
  const kana = W.coinSets('kana', 9, 6);
  assert.ok(kana.every((st) => st.coins.every((c) => /^[ァ-ヴー]{3,5}$/.test(c.name) && !/(.)\1/.test(c.name))));
  // 造語のお金で、設定にないお金・似た名前を見つける（ふつうの「通貨」「小銭」は拾わない）
  const rules = { currency: { units: [{ name: '黒聖貨', value: 10000, reading: 'こくせいか' }, { name: '白銀貨', value: 100 }, { name: '赤銅貨', value: 1 }] } };
  const t = '黒聖貨を三枚。黒星貨を一枚。大黒聖貨。金貨。通貨の価値。雑貨屋。小銭。';
  const got = W.scan(t, rules).map((f) => [t.slice(f.start, f.end), f.suggestion]);
  assert.deepEqual(got, [['黒星貨', '黒聖貨'], ['大黒聖貨', null], ['金貨', null]]);
  // 読みは「読み方」の登録として使われる（ルビの指摘を出さない）
  const reg = Readings.collect({ ideas: [], entries: [], rules });
  assert.ok(reg.some((r) => r.base === '黒聖貨' && r.reading === 'こくせいか' && r.source === 'world'));
  // カタカナの造語のお金も、名前の表記ゆれとして見つける
  const res = Consistency.check('ルークスを払った。', { entries: [], rules: { currency: { units: [{ name: 'ルクス', value: 1 }] } } });
  assert.ok(res.issues.some((i) => i.ruleId === 'name-variant' && i.text === 'ルークス' && i.suggestion === 'ルクス'));
});

test('範囲を詳しい地図にする：拡大・縮尺・引き継ぎ・切り抜き', () => {
  const E = globalThis.Tsuzuri.MapEngine;
  const src = E.newMap('世界', { preset: 'world', size: 'w', seed: 9, countries: true, names: true });
  const n = src.gw * src.gh;
  const Hs = E.decodeHeights(src.height, n);
  const Bs = E.decodeBiomes(src.biome, n);
  const ar = src.areas[0];
  let x0 = 1e9; let y0 = 1e9; let x1 = -1e9; let y1 = -1e9;
  ar.points.forEach(([x, y]) => { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); });
  const rect = { x0: x0 - 20, y0: y0 - 20, x1: x1 + 20, y1: y1 + 20 };
  const { map: m, zoom } = E.regionMap(src, Hs, Bs, rect, { seed: 5 });
  assert.ok(zoom > 1.5, '拡大している');
  assert.ok(Math.max(m.gw, m.gh) === 300 && Math.min(m.gw, m.gh) >= 80);
  assert.ok(Math.abs(m.style.kmPerCell - src.style.kmPerCell / zoom) < 0.01, '縮尺も拡大に合わせる');
  assert.equal(m.style.grid === 'latlon', false);
  assert.ok(m.region && m.region.from === src.id);
  // 引き継ぎ：国の塗り（切り抜き）・国境・国名・首都（絵の素材に）
  assert.ok(m.areas.some((a) => a.name === ar.name && a.points.every(([x, y]) => x >= -0.5 && y >= -0.5 && x <= m.gw * m.cell + 0.5 && y <= m.gh * m.cell + 0.5)));
  assert.ok(m.labels.some((l) => l.text === ar.name));
  assert.ok(m.stamps.some((s) => s.a === 'castle' && s.name), '世界地図の★は城の絵に');
  assert.ok(m.lines.some((l) => l.kind === 'border'));
  // 文字は地図の外にはみ出さない
  m.labels.forEach((l) => assert.ok(l.x > 0 && l.x < m.gw * m.cell && l.y > 0 && l.y < m.gh * m.cell));
  // 地形：陸の高さを強めて、山や川が出る
  const H = E.decodeHeights(m.height, m.gw * m.gh);
  let land = 0;
  H.forEach((v) => { if (v > 0) land++; });
  assert.ok(land > H.length * 0.2);
  assert.ok(m.stamps.some((s) => /^mountain|^hill/.test(s.a)));
  // 多角形の切り抜き
  const sq = E.clipPolygon([[0, 0], [10, 0], [10, 10], [0, 10]], 5, -5, 20, 20);
  assert.equal(sq.length, 4);
  assert.ok(sq.every(([x]) => x >= 5));
  // 小さすぎる範囲は作らない
  assert.throws(() => E.regionMap(src, Hs, Bs, { x0: 0, y0: 0, x1: 10, y1: 10 }));
});

test('生物の図：大きさの読み取り（数・漢数字・この世界の単位・たとえ）', () => {
  require('../js/planet.js');
  require('../js/worldrules.js');
  require('../js/creature.js');
  const C = globalThis.Tsuzuri.Creature;
  const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-6 * Math.max(1, b), `${a} ≈ ${b}`);
  near(C.parseSize('40m'), 40);
  near(C.parseSize('約四十メートル'), 40);
  near(C.parseSize('３０ｍ'), 30);
  near(C.parseSize('30〜40m'), 35);
  near(C.parseSize('2km'), 2000);
  near(C.parseSize('80センチ'), 0.8);
  near(C.parseSize('五十歩', [{ kind: 'length', name: '歩', amount: 0.75 }]), 37.5);
  near(C.parseSize('旅客機ほど'), 40);
  near(C.parseSize('飛行機くらい'), 40);
  near(C.parseSize('バス2台分'), 24);
  near(C.parseSize('人の5倍'), 8.5);
  assert.equal(C.parseSize(''), null);
  assert.equal(C.parseSize('とても大きい'), null);
  near(C.parseWeight('80t'), 80000);
  near(C.parseWeight('三百キロ'), 300);
  assert.equal(C.fmtLen(37.5), '38m');
  assert.equal(C.fmtLen(2.25), '2.3m');
  assert.equal(C.fmtLen(0.45), '45cm');
  assert.equal(C.fmtWeight(440000), '440t');
  assert.equal(C.fmtWeight(64), '64kg');
  // 名前から形を推し量る
  assert.equal(C.guessPreset('黒竜'), 'dragon');
  assert.equal(C.guessPreset('飛竜ワイバーン'), 'wyvern');
  assert.equal(C.guessPreset('ティラノ型の恐竜'), 'raptor');
  assert.equal(C.guessPreset('海神リヴァイアサン'), 'whale');
  assert.equal(C.guessPreset('霧狼'), 'wolf');
  assert.equal(C.guessPreset('赤鬼'), 'giant');
  assert.equal(C.guessPreset('ふしぎな何か'), null);
  assert.equal(C.guessPreset('八岐大蛇'), 'orochi');
  assert.equal(C.guessPreset('地獄の番犬ケルベロス'), 'cerberus');
  assert.equal(C.guessPreset('沼のヒュドラ'), 'hydra');
});

test('生物の図：全部の形を描ける・大きさと体重の目安・SVG として正しい・名前は文字として扱う', () => {
  require('../js/planet.js');
  require('../js/worldrules.js');
  require('../js/creature.js');
  const C = globalThis.Tsuzuri.Creature;
  // どの形・表し方でも描けて、数値に NaN が混ざらない
  Object.keys(C.PRESETS).forEach((id) => {
    ['figure', 'skeleton', 'xray'].forEach((view) => {
      const svg = C.render({ name: id, fields: {}, figure: { preset: id } }, { view });
      assert.ok(svg.startsWith('<svg') && svg.endsWith('</svg>'), id);
      assert.ok(!/NaN|undefined|Infinity/.test(svg), `${id} ${view} に不正な数がない`);
    });
    const ms = C.measure({ preset: id }, {});
    assert.ok(Math.abs(ms.length / C.PRESETS[id].size - 1) < 1e-6, `${id}：大きさが未入力なら目安の大きさ`);
    assert.ok(ms.weight > 0 && Number.isFinite(ms.weight));
  });
  // 指定した全長に合わせる（飛行機ほどの竜）
  const ms = C.measure({ preset: 'dragon' }, { length: '旅客機ほど' });
  assert.ok(Math.abs(ms.length - 40) < 1e-6);
  assert.equal(ms.basis, 'length');
  assert.ok(ms.weight > 100000 && ms.weight < 2e6, '40m の竜は百トン〜千トンほど');
  assert.ok(ms.wingspan > 30, '翼を広げた幅も出る');
  assert.ok(/難し/.test(C.flightNote(ms)), '重すぎて飛べない目安');
  // 飛ぶことの目安は、実在の飛ぶ動物の体重と翼面荷重でくらべる
  const fi = (o) => C.flightInfo(Object.assign({ weight: 0, wingArea: 0, wingspan: 0 }, o));
  assert.equal(fi({ weight: 8.94, wingArea: 0.683, wingspan: 2.3 }).tier, 'heavyBird', 'コブハクチョウ（約13kg/m²）は重めの鳥');
  assert.equal(fi({ weight: 0.3, wingArea: 0.06, wingspan: 0.65 }).tier, 'easy', 'ハトほど');
  const arg = fi({ weight: 70, wingArea: 8.11, wingspan: 7 });
  assert.ok(Math.abs(arg.load - 8.63) < 0.01 && arg.tier === 'giantBird', 'アルゲンタヴィス（70kg・8.11m²）は滑空する巨大な鳥');
  assert.ok(!/要ります/.test(C.flightNote({ weight: 70, wingArea: 8.11, wingspan: 7 })), '翼が十分なら翼の大きさの助言は出さない');
  assert.equal(fi({ weight: 230, wingArea: 10, wingspan: 10.5 }).tier, 'pterosaur', 'ケツァルコアトルスほど');
  assert.equal(fi({ weight: 400, wingArea: 20, wingspan: 14 }).tier, 'tooHeavy', '最大の翼竜より重い');
  assert.equal(fi({ weight: 60, wingArea: 1.4, wingspan: 3.5 }).tier, 'overload', '翼1m²あたり25kgを超える');
  const peg = C.measure({ preset: 'pegasus' }, {});
  assert.ok(/翼を広げた幅が約1\d(\.\d)?m/.test(C.flightNote(peg)), '天馬が飛ぶのに要る翼の幅を教える ' + C.flightNote(peg));
  assert.ok(/翼がない/.test(C.flightNote(C.measure({ preset: 'eastern' }, {}))), '翼なしで飛ぶ東洋の龍');
  assert.equal(C.flightNote(C.measure({ preset: 'raptor' }, {})), '', '飛ばない生き物には何も言わない');
  // 高さだけ・翼の幅だけでも合わせられる
  assert.ok(Math.abs(C.measure({ preset: 'giant' }, { height: '8m' }).height - 8) < 1e-6);
  assert.ok(Math.abs(C.measure({ preset: 'wyvern' }, { wingspan: '20m' }).wingspan - 20) < 1e-6);
  // 実在の動物くらいの体重になる（目安の範囲）
  const kg = (preset, len) => C.measure({ preset }, { length: len }).weight;
  assert.ok(kg('wolf', '1.8m') > 30 && kg('wolf', '1.8m') < 120);
  assert.ok(kg('horse', '2.6m') > 300 && kg('horse', '2.6m') < 900);
  assert.ok(kg('giant', '1.7m') > 50 && kg('giant', '1.7m') < 110, '人の大きさの巨人は人の体重くらい');
  assert.ok(kg('whale', '25m') > 60000 && kg('whale', '25m') < 300000);
  // 旅客機と比べる（自動）
  const svg = C.render({ name: '<b>竜</b>&"', fields: { length: '40m' }, figure: { preset: 'dragon' } });
  assert.ok(svg.includes('旅客機'), '40m なら旅客機と比べる');
  assert.ok(svg.includes('&lt;b&gt;竜&lt;/b&gt;&amp;&quot;') && !svg.includes('<b>'), '名前はエスケープする');
  // 色は #rrggbb 以外を受け付けない
  const evil = C.render({ name: 'x', fields: {}, figure: { preset: 'dragon', color: 'red" onload="alert(1)', belly: 'url(javascript:1)' } });
  assert.ok(!/onload|javascript/.test(evil));
  // 図を何枚並べても、色の定義（id）がぶつからない
  const a = C.render({ name: 'a', figure: { preset: 'wolf' } });
  const b = C.render({ name: 'b', figure: { preset: 'wolf' } });
  const ids = (s) => [...s.matchAll(/id="([^"]+)"/g)].map((x) => x[1]);
  assert.equal(ids(a).filter((x) => ids(b).includes(x)).length, 0);
  // 多頭：頭の数だけ頭（目）を描く。数は 1〜9、魚などの形では 1
  const eyes = (f) => C.build(f).prims.filter((q) => q.t === 'circle' && q.fill === 'eye').length;
  assert.equal(eyes({ preset: 'hydra' }), 5);
  assert.equal(eyes({ preset: 'cerberus' }), 3);
  assert.equal(eyes({ preset: 'orochi' }), 8);
  assert.equal(eyes({ preset: 'dragon', heads: 3 }), 3);
  assert.equal(C.resolve({ preset: 'dragon', heads: 99 }).heads, 9);
  assert.equal(C.resolve({ preset: 'whale', heads: 4 }).heads, 1);
  // 形の設定は 0〜1 にまとめ、知らない形はひな形に戻す
  const r = C.resolve({ preset: 'nope', neck: 5, horns: 'zzz' });
  assert.equal(r.preset, 'dragon');
  assert.equal(r.neck, 1);
  assert.equal(r.horns, C.PRESETS.dragon.horns);
});

test('生物の図：地図に置く素材として登録し、形が変われば描き直し、消えれば外す', () => {
  require('../js/planet.js');
  require('../js/worldrules.js');
  require('../js/creature.js');
  require('../js/mapassets.js');
  const AS = globalThis.Tsuzuri.MapAssets;
  const entries = [{ id: 'e1', type: 'creature', name: '黒竜', fields: {}, figure: { preset: 'dragon' } }, { id: 'e2', type: 'place', name: '森' }];
  const ids = AS.syncCreatures(entries);
  assert.deepEqual(ids, ['creature:e1']);
  const a = AS.BY_ID['creature:e1'];
  assert.equal(a.cat, AS.CREATURE_CAT);
  assert.equal(a.label, '黒竜');
  assert.ok(a.box[2] - a.box[0] > 10 && a.box[3] - a.box[1] > 5, '枠の大きさ');
  const sig = a.sig;
  entries[0].figure.preset = 'wolf';
  entries[0].name = '霧狼';
  AS.syncCreatures(entries);
  assert.notEqual(AS.BY_ID['creature:e1'].sig, sig, '形が変わったら登録し直す');
  assert.equal(AS.BY_ID['creature:e1'].label, '霧狼');
  AS.syncCreatures([]);
  assert.equal(AS.BY_ID['creature:e1'], undefined, '消えた生物は素材から外す');
  assert.ok(!AS.CATEGORIES.includes(AS.CREATURE_CAT), 'ふつうの素材の分類は変えない');
});

test('生物の図：作者が描いた絵を大きさに合わせて並べ、書き込みの印を付ける', () => {
  require('../js/planet.js');
  require('../js/worldrules.js');
  require('../js/creature.js');
  require('../js/mapassets.js');
  const C = globalThis.Tsuzuri.Creature;
  const AS = globalThis.Tsuzuri.MapAssets;
  const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
  const e = { id: 'e9', type: 'creature', name: '描いた竜', fields: { length: '10m' }, figure: { preset: 'dragon' }, art: { src: png, w: 400, h: 200, clear: true }, pins: [{ x: 0.5, y: 0.2, t: '角<script>' }, { x: 0.1, y: 0.9, t: '尾' }] };
  // 全長＝絵の横幅、高さは絵の縦横比から
  const ms = C.measureArt(C.artOf(e), e.figure, e.fields);
  assert.equal(ms.length, 10);
  assert.equal(ms.height, 5);
  assert.equal(C.measureArt(C.artOf(Object.assign({}, e, { art: Object.assign({}, e.art, { by: 'h' }) })), e.figure, { length: '3m' }).height, 3, '身長として測る');
  assert.equal(C.measureArt(C.artOf(e), e.figure, { height: '4m' }).length, 8, '高さだけ決まっていれば、横幅は縦横比から');
  const svg = C.render(e, { notes: true });
  assert.match(svg, /<image href="data:image\/png;base64,/);
  assert.match(svg, /全長 10m/);
  assert.equal((svg.match(/class="cf-pin"/g) || []).length, 2, '書き込みの印');
  assert.ok(svg.includes('角&lt;script&gt;') && !svg.includes('<script>'), '書き込みの文は文字として扱う');
  const cb = /data-cbox="([^"]+)"/.exec(svg)[1].split(',').map(Number);
  assert.ok(cb[2] > 0 && Math.abs(cb[2] / cb[3] - 2) < 0.02, '生き物の枠は絵の縦横比');
  // 「自動の図」に切り替えれば、絵は使わない。危ない形の画像も使わない
  assert.doesNotMatch(C.render(Object.assign({}, e, { figure: { preset: 'dragon', source: 'model' } })), /<image/);
  ['javascript:alert(1)', 'data:image/svg+xml;base64,PHN2Zz4=', 'data:image/png;base64,AAA" onload="x', 'data:text/html;base64,AAAA'].forEach((src) => {
    assert.equal(C.artOf(Object.assign({}, e, { art: { src, w: 1, h: 1 } })), null, src);
  });
  assert.doesNotMatch(C.thumb(e), /cf-pin/, '小さな見本には印を付けない');
  // 地図の素材：絵の縦横比の枠で登録し、絵が変われば登録し直す
  AS.syncCreatures([e]);
  const a = AS.BY_ID['creature:e9'];
  assert.ok(Math.abs((a.box[2] - a.box[0]) / (a.box[3] - a.box[1] - 3) - 2) < 0.3, '絵の縦横比の素材');
  const sig = a.sig;
  e.art = Object.assign({}, e.art, { flip: true });
  AS.syncCreatures([e]);
  assert.notEqual(AS.BY_ID['creature:e9'].sig, sig, '絵を反転したら登録し直す');
  AS.syncCreatures([]);
});

test('年表の時期：暦・年・月・季節・日を読み、出来事の間（「15年後」など）を出す', () => {
  require('../js/planet.js');
  require('../js/worldrules.js');
  const W = globalThis.Tsuzuri.WorldRules;
  const months = ['睦月', '如月', '弥生', '卯月', '皐月', '水無月', '文月', '葉月', '長月', '神無月', '霜月', '師走'];
  assert.deepEqual(W.parseWhen('王国暦312年'), { era: '王国暦', y: 312, m: 0, d: 0 });
  assert.deepEqual(W.parseWhen('王国暦327年 春'), { era: '王国暦', y: 327, m: 3, d: 0 });
  assert.deepEqual(W.parseWhen('三百二十八年五月三日'), { era: '', y: 328, m: 5, d: 3 });
  assert.deepEqual(W.parseWhen('聖暦１２０年 霜月十日', months), { era: '聖暦', y: 120, m: 11, d: 10 });
  assert.equal(W.parseWhen('第3話の三日後'), null, '年のない書き方は読まない');
  // 元号と紀元前は、西暦の年の数にそろえる（「令和8年」と「2026年」を比べられるように）
  assert.deepEqual(['令和8年4月', '平成元年', '昭和20年', '大正12年 秋', '明治元年', '紀元前44年', '紀元前1年', 'BC 3年', '紀元後10年', '西暦2026年', '王国暦元年'].map((s) => { const w = W.parseWhen(s); return `${w.era}${w.y}/${w.m}`; }),
    ['2026/4', '1989/0', '1945/0', '1923/9', '1868/0', '-43/0', '0/0', '-2/0', '10/0', '2026/0', '王国暦1/0']);
  assert.equal(W.parseWhen('constructor3年').era, 'constructor', '暦の名前が何でも、こわれない');
  const g = (a, b, n) => W.whenGap(W.parseWhen(a, months), W.parseWhen(b, months), n);
  assert.equal(g('王国暦312年', '王国暦327年 春').text, '15年後');
  assert.equal(g('王国暦327年 春', '王国暦328年 秋').text, '1年6か月後');
  assert.equal(g('王国暦327年 春', '王国暦327年 秋').text, '6か月後');
  assert.equal(g('王国暦327年 5月3日', '王国暦327年 5月10日').text, '7日後');
  // 月をまたいでいても、1か月に満たなければ日で。それより長ければ、いちばん近い月の数で。片方に日がなければ、月だけで比べる
  const span = (l) => l.map(([a, b]) => g(a, b).text).join();
  assert.equal(span([['2026年7月30日', '2026年8月2日'], ['2026年8月2日', '2026年7月30日'], ['2026年12月31日', '2027年1月1日'], ['2026年2月27日', '2026年3月1日'], ['2026年7月2日', '2026年8月1日']]), '3日後,3日前,1日後,2日後,30日後');
  assert.equal(span([['2026年7月1日', '2026年8月1日'], ['2026年7月30日', '2026年9月2日'], ['2026年7月20日', '2026年9月15日'], ['2026年9月2日', '2026年7月30日'], ['2026年12月10日', '2027年11月12日'], ['2026年7月30日', '2026年8月']]), '1か月後,1か月後,2か月後,1か月前,11か月後,1か月後');
  assert.equal(span([['2026年4月8日', '2027年4月1日'], ['2010年4月8日', '2026年4月1日']]), '1年後,16年後', '1年以上は、年と月で');
  assert.equal(W.whenGap({ era: '', y: 5, m: 10, d: 30 }, { era: '', y: 6, m: 1, d: 3 }, 10).text, '10日後', '1年が10か月の世界では、ひと月は37日');
  const back = g('王国暦328年 秋', '王国暦320年');
  assert.ok(back.back && back.text === '8年前', '時期が前に戻っていれば知らせる');
  assert.equal(g('王国暦312年', '聖暦120年'), null, '暦が違えば比べない');
  assert.equal(g('王国暦1年 1月', '王国暦2年 2月', 13).text, '1年1か月後', 'この世界の1年の月の数で数える');
  assert.ok(W.whenRank(W.parseWhen('312年 秋')) > W.whenRank(W.parseWhen('312年 春')));
  // 物語の今の年齢から、ほかの時期の年齢を出す（暦が違えば出さない）
  const now = W.parseWhen('王国暦328年 秋');
  assert.deepEqual(W.ageAt({ min: 16, max: 16 }, now, W.parseWhen('王国暦312年')), { min: 0, max: 0 });
  assert.deepEqual(W.ageAt({ min: 16, max: 17 }, now, W.parseWhen('王国暦300年')), { min: -12, max: -11 }, 'まだ生まれていなければ負の数');
  assert.equal(W.ageAt({ min: 16, max: 16 }, now, W.parseWhen('聖暦12年')), null);
});

test('年表の時期：その世界の月日で、間を数える。月日のない世界では、「か月」を使わない', () => {
  require('../js/planet.js');
  require('../js/worldrules.js');
  const W = globalThis.Tsuzuri.WorldRules;
  const gaps = (sp, l) => l.map(([a, b]) => { const g = W.whenGap(W.parseWhen(a, [], sp && sp.n), W.parseWhen(b, [], sp && sp.n), sp); return g.text; });
  const even = (n, days, show) => ({ n, at: Array.from({ length: n + 1 }, (_, m) => m * days), len: n * days, show: show !== false });
  // 10か月×40日の世界
  assert.deepEqual(gaps(even(10, 40), [['312年1月30日', '312年2月5日'], ['312年10月40日', '313年1月1日'], ['312年1月1日', '312年2月1日'], ['312年1月', '313年1月'], ['312年 春', '312年 秋'], ['312年 春', '327年 秋'], ['312年', '315年3月']]),
    ['15日後', '1日後', '1か月後', '1年後', '5か月後', '15年5か月後', '3年後']);
  // 月ごとに日数が違う世界（10日・50日・30日）
  const odd = { n: 3, at: [0, 10, 60, 90], len: 90, show: true }; assert.deepEqual(gaps(odd, [['5年1月9日', '5年2月3日'], ['5年2月9日', '5年3月3日'], ['5年3月29日', '6年1月2日']]), ['4日後', '44日後', '3日後']);
  // 季節：12か月の年は 3・6・9・12月。ほかの年では、1年の同じところ
  assert.deepEqual([12, undefined, 10, 4, 24].map((n) => W.parseWhen('312年 秋', [], n).m), [9, 9, (8 / 12) * 10 + 1, (8 / 12) * 4 + 1, 17]); assert.equal(W.parseWhen('312年4月', [], 10).m, 4);
  // 月日のない世界（1年は365日）。日まで分かれば、ちょうどの日数。季節だけなら、だいたい
  const none = { n: 12, at: [0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334, 365], len: 365, show: false };
  assert.deepEqual(gaps(none, [['312年4月7日', '312年4月18日'], ['312年4月7日', '312年7月20日'], ['312年4月7日', '312年4月7日'], ['312年12月31日', '313年1月1日'], ['312年4月18日', '312年4月7日']]), ['11日後', '104日後', '同じ日', '1日後', '11日前']);
  assert.deepEqual(gaps(none, [['312年 春', '312年 春'], ['312年 春', '312年 夏'], ['312年 春', '312年 秋'], ['312年 秋', '313年 春'], ['312年 春', '313年 春'], ['312年 春', '313年 秋'], ['312年 春', '327年 秋'], ['312年 秋', '327年 夏'], ['312年 秋', '312年 春']]),
    ['同じころ', '約90日後', '半年後', '半年後', '1年後', '1年半後', '15年半後', '15年後', '半年前']);
  assert.deepEqual(gaps(none, [['312年', '312年 秋'], ['312年', '327年 秋'], ['330年 春', '327年']]), ['同じ年', '15年後', '3年前'], '片方が年だけなら、年の数だけで');
  const back = W.whenGap(W.parseWhen('330年 秋'), W.parseWhen('327年 春'), none); assert.ok(back.back && back.text === '3年半前', JSON.stringify(back));
  // 並べ替え：月が24まで・日が400まであっても、前後を取り違えない
  const rank = (y, m, d) => W.whenRank({ era: '', y, m, d }); assert.ok(rank(5, 1, 400) < rank(5, 2, 1) && rank(5, 24, 400) < rank(6, 0, 0) && rank(5, 2.67, 0) < rank(5, 3, 0) && rank(-3, 5, 1) < rank(-2, 1, 1));
});

test('地図の到達圏：道は速く、森や山は遅く、海は渡らずに日数を数え、区切りの線を引く', () => {
  require('../js/mapengine.js');
  const E = globalThis.Tsuzuri.MapEngine;
  const gw = 60; const gh = 40;
  const H = new Float32Array(gw * gh).fill(0.2);
  for (let y = 0; y < gh; y++) H[y * gw + 40] = 0; // 縦にのびる海峡（渡れない）
  for (let x = 0; x < gw; x++) H[x] = 0; // 上の端は海
  const B = new Uint8Array(gw * gh);
  for (let y = 25; y < gh; y++) for (let x = 0; x < 40; x++) B[y * gw + x] = 5; // 下のほうは歩きにくい地面
  const road = new Uint8Array(gw * gh);
  for (let x = 0; x < 40; x++) road[10 * gw + x] = 1;
  const cost = [1.2, 1.5, 1.4, 2.0, 1.6, 2.0];
  const start = 10 * gw + 5;
  const d = E.reachDays(H, B, gw, gh, start, { kmPerCell: 4, kmd: 30, road, cost });
  assert.equal(d[start], 0);
  assert.ok(Math.abs(d[10 * gw + 35] - 30 * 4 / 30) < 1e-6, '道の上は1マス4km、30マスで4日');
  assert.ok(d[30 * gw + 5] > d[10 * gw + 25], '同じ距離でも、歩きにくい地面のほうが時間がかかる');
  assert.equal(d[10 * gw + 50], Infinity, '海の向こうへは歩いて行けない');
  assert.equal(d[0], Infinity, '海のマス');
  const lim = E.reachDays(H, B, gw, gh, start, { kmPerCell: 4, kmd: 30, road, cost, maxDays: 1 });
  assert.equal(lim[10 * gw + 35], Infinity, 'maxDays より先は数えない');
  // 区切りの線：1日以内の所を囲む線は、出発点の左右・上下にある
  const lines = E.isolines(d, gw, gh, 2);
  assert.ok(lines.length >= 1);
  const pts = lines.flat();
  const xs = pts.map((q) => q[0]);
  assert.ok(Math.min(...xs) < 5.5 && Math.max(...xs) > 5.5, '出発点を囲む');
  assert.ok(Math.max(...xs) > 18, '道に沿って長くのびる');
  assert.ok(pts.every((q) => q[0] <= 40), '海峡は越えない');
  // 海の上や遠い所から始めると、どこへも行けない
  assert.ok(E.reachDays(H, B, gw, gh, 0, { kmPerCell: 4 }).every((v) => v === Infinity));
});

test('生物の大きさくらべ：同じ縮尺で小さい順に並べ、小さなものは拡大して添える', () => {
  require('../js/planet.js');
  require('../js/worldrules.js');
  require('../js/creature.js');
  const C = globalThis.Tsuzuri.Creature;
  const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
  const es = [
    { type: 'creature', name: '黒竜<b>', fields: { length: '40m' }, figure: { preset: 'dragon' } },
    { type: 'creature', name: '霧狼', fields: { length: '2.3m' }, figure: { preset: 'wolf' } },
    { type: 'creature', name: '描いた鳥', fields: { length: '1m' }, art: { src: png, w: 200, h: 100, clear: true } },
    { type: 'place', name: '森' },
  ];
  const svg = C.lineup(es, { width: 1100, height: 560 });
  assert.ok(svg.startsWith('<svg') && svg.endsWith('</svg>'));
  assert.ok(svg.includes('黒竜&lt;b&gt;') && !svg.includes('黒竜<b>'), '名前は文字として扱う');
  assert.ok(!svg.includes('>森<'), '生物だけを並べる');
  const order = ['描いた鳥', '人', '霧狼', '黒竜'].map((n) => svg.lastIndexOf('>' + n));
  assert.ok(order.every((v, i) => v > 0 && (i === 0 || v > order[i - 1])), '小さい順');
  assert.match(svg, /小さなものを拡大（約[\d.]+倍）/);
  assert.equal((svg.match(/<image /g) || []).length, 2, '絵の生物は、本体と拡大の枠の両方に絵で描く');
  assert.doesNotMatch(C.lineup(es.slice(1, 2), { width: 1100, height: 560 }), /拡大/, '大きさが近ければ拡大の枠はいらない');
});

test('生物の図：絵の背景を透明にする（縁からつながる紙の色だけを消し、線で囲まれた白は残す）', () => {
  require('../js/creature.js');
  const C = globalThis.Tsuzuri.Creature;
  const w = 60; const h = 40;
  const d = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) { d[i * 4] = 248; d[i * 4 + 1] = 244; d[i * 4 + 2] = 236; d[i * 4 + 3] = 255; }
  const px = (x, y, c) => { const i = (y * w + x) * 4; d[i] = c[0]; d[i + 1] = c[1]; d[i + 2] = c[2]; };
  for (let y = 10; y < 30; y++) for (let x = 15; x < 45; x++) px(x, y, (y === 10 || y === 29 || x === 15 || x === 44) ? [20, 20, 20] : [255, 255, 255]);
  // 少しむらのある紙
  px(2, 2, [236, 232, 224]);
  const removed = C.cutBackground(d, w, h);
  assert.ok(removed > w * h * 0.6, '紙の部分を消す');
  assert.equal(d[(2 * w + 2) * 4 + 3], 0, '紙のむらも消す');
  assert.equal(d[(20 * w + 30) * 4 + 3], 255, '線で囲まれた白は残す');
  assert.equal(d[(10 * w + 20) * 4 + 3], 255, '線は残す');
  assert.deepEqual(C.alphaBox(d, w, h), [15, 10, 45, 30], '絵のある所を囲む枠');
  // すでに背景が透明な絵はそのまま
  const t = new Uint8ClampedArray(w * h * 4);
  t[(5 * w + 5) * 4 + 3] = 255;
  assert.equal(C.cutBackground(t, w, h), 0);
  assert.deepEqual(C.alphaBox(t, w, h), [5, 5, 6, 6]);
});

test('設定チェック：生物の大きさの描写が設定と大きく違うと知らせる（距離は見ない・この世界の単位も換算）', () => {
  require('../js/planet.js');
  require('../js/worldrules.js');
  require('../js/creature.js');
  const entries = [
    { id: 'd', type: 'creature', name: '黒竜', reading: '', aliases: [], fields: { length: '五十歩' }, relations: [], custom: [], appear: {} },
    { id: 'w', type: 'creature', name: '霧狼', reading: '', aliases: [], fields: { length: '三歩ほど' }, relations: [], custom: [], appear: {} },
  ];
  const rules = { units: { list: [{ kind: 'length', name: '歩', amount: 0.75 }] } };
  const t = '　全長十メートルの黒竜が舞い降りた。黒竜は五十歩もある巨体を揺らした。黒竜は十メートル先に降り立った。霧狼の体長は二十歩を超える。霧狼は三歩ほどの体で跳んだ。';
  const sz = Consistency.check(t, { entries, rules }).issues.filter((i) => i.ruleId === 'size');
  assert.deepEqual(sz.map((i) => i.text), ['十メートル', '二十歩']);
  assert.match(sz[0].message, /全長は「五十歩」（約38m）/);
  assert.match(sz[1].message, /大きすぎ/);
  // 名前がすぐ前の文にあるとき
  const t2 = '　霧狼だ。先頭の一頭は、体長が十歩を超えていた。';
  assert.deepEqual(Consistency.check(t2, { entries, rules }).issues.filter((i) => i.ruleId === 'size').map((i) => i.text), ['十歩']);
  // 無効にすれば出さない
  assert.equal(Consistency.check(t, { entries, rules, enabled: { size: false } }).issues.filter((i) => i.ruleId === 'size').length, 0);
});

test('地図：気候で地面と木が変わる・国名どうしが重ならない', () => {
  require('../js/mapengine.js');
  const E = globalThis.Tsuzuri.MapEngine;
  const count = (climate) => {
    const m = E.newMap('t', { preset: 'continent', size: 's', seed: 24680, land: 0.45, climate });
    const B = E.decodeBiomes(m.biome, m.gw * m.gh);
    const c = {};
    B.forEach((b) => { c[b] = (c[b] || 0) + 1; });
    const st = {};
    m.stamps.forEach((s) => { st[s.a] = (st[s.a] || 0) + 1; });
    return { c, st, climate: m.style.climate };
  };
  const t = count();
  assert.equal(t.climate, 'temperate', '標準は温帯');
  assert.ok(!t.c[5] && !t.st['tree-jungle'] && !t.st['tree-palm'], '温帯の国に密林・ヤシは出ない');
  const w = count('warm');
  assert.ok(w.c[5] > 0 && (w.st['tree-jungle'] || 0) > 0, '暖かい気候では密林');
  const cold = count('cold');
  assert.ok((cold.c[4] || 0) > (t.c[4] || 0) && (cold.st['tree-conifer'] || 0) > (cold.st['tree-round'] || 0), '寒い気候は雪原と針葉樹が多い');
  const dry = count('dry');
  assert.ok((dry.c[2] || 0) > (t.c[2] || 0) * 3, '乾いた気候は砂漠が多い');
  // 世界地図の国名は重ならない
  for (const seed of [1, 2, 3, 4]) {
    const m = E.newMap('t', { preset: 'world', size: 'w', seed, land: 0.3, countries: true, names: true });
    // 傾いた国名は、回した文字の外接の四角で比べる
    const L = m.labels.filter((l) => l.gen === 'country').map((l) => {
      const hw = l.text.length * l.size * 1.55 / 2; const a = (l.rotation || 0) * Math.PI / 180;
      const ex = Math.abs(Math.cos(a)) * hw + Math.abs(Math.sin(a)) * l.size * 0.7; const ey = Math.abs(Math.sin(a)) * hw + Math.abs(Math.cos(a)) * l.size * 0.7;
      return { x0: l.x - ex, x1: l.x + ex, y0: l.y - ey, y1: l.y + ey };
    });
    for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) {
      const a = L[i]; const b = L[j];
      assert.ok(!(a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0), `seed ${seed}：国名が重ならない`);
    }
  }
});

test('地図：町を置くと、川・山脈・大きな森に仮の名前が付き、文字どうしは重ならない', () => {
  require('../js/mapengine.js');
  const E = globalThis.Tsuzuri.MapEngine;
  let rivers = 0; let ranges = 0; let forests = 0;
  for (const seed of [1, 2, 3, 4]) {
    const m = E.newMap('t', { preset: 'continent', size: 'm', seed, land: 0.45, towns: true, names: true });
    const f = m.labels.filter((l) => l.gen === 'feature');
    rivers += f.filter((l) => /川$/.test(l.text) && l.style === 'river').length;
    ranges += f.filter((l) => /山脈$/.test(l.text) && l.style === 'range').length;
    forests += f.filter((l) => /(の森|大森林)$/.test(l.text)).length;
    f.forEach((l) => assert.ok(Math.abs(l.rotation) <= 55, '文字は読める傾きまで'));
    const box = (l) => {
      // 字の間を広げた名前（森・砂漠など）は、そのぶん長い
      const n = Array.from(l.text).length;
      const hw = l.spacing != null ? (n * l.size + (n - 1) * l.size * l.spacing) / 2 : l.text.length * l.size * 0.62;
      // 縦書き（南北に流れる川の名前など）は、字の列が縦
      return l.vertical ? { x0: l.x - l.size * 0.7, x1: l.x + l.size * 0.7, y0: l.y - hw, y1: l.y + hw } : { x0: l.x - hw, x1: l.x + hw, y0: l.y - l.size * 0.7, y1: l.y + l.size * 0.7 };
    };
    for (let i = 0; i < f.length; i++) for (let j = i + 1; j < f.length; j++) {
      const a = box(f[i]); const b = box(f[j]);
      if (f[i].rotation || f[j].rotation || f[i].curve || f[j].curve) continue;
      assert.ok(!(a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0), '名前どうしが重ならない');
    }
  }
  assert.ok(rivers >= 2 && ranges >= 4 && forests >= 3, `川${rivers}・山脈${ranges}・森${forests}`);
  // 名前を付けない設定では付けない
  const m0 = E.newMap('t', { preset: 'continent', size: 'm', seed: 1, land: 0.45, towns: true, names: false });
  assert.equal(m0.labels.filter((l) => l.gen === 'feature').length, 0);
});

// 面の名前の作法（Imhof の規則を引く自動注記の研究・UNBC の注記の講義資料・UN の地名の教材）：
// 名前は面の中に収め、面の全体に広げて形に沿わせる。横書きと大差なければ横書き、傾けるなら弧（60度まで）。字の間は字の高さの4倍まで
test('地図：森・密林・砂漠・湿原の名前は、その土地の中に広げて置き、形に沿う弧・縦書きにし、ほかの文字と重ならない', () => {
  require('../js/mapengine.js');
  const E = globalThis.Tsuzuri.MapEngine;
  const KIND = { 'の森': [1], '大森林': [1], 'の密林': [5], '砂漠': [2], '湿原': [3] };
  const re = /(の森|大森林|の密林|砂漠|湿原)$/;
  // 置いた文字の字ごとの真ん中（地図の描き方と同じ：真ん中の字が基準、弧は文字の長さで curve 度曲がる）
  const glyphs = (lb) => {
    const s = lb.size; const n = Array.from(lb.text).length; const sp = (lb.spacing || 0) * s; const w = n * s + (n - 1) * sp;
    const a = (lb.rotation || 0) * Math.PI / 180; const cv = (lb.curve || 0) * Math.PI / 180; const k = Math.sign(cv); const R = cv ? w / Math.abs(cv) : 0;
    return Array.from({ length: n }, (_, j) => {
      const u = j * (s + sp) + s / 2 - w / 2;
      let lx = u; let ly = 0;
      if (lb.vertical) { lx = cv ? -k * R * (1 - Math.cos(u / R)) : 0; ly = cv ? R * Math.sin(u / R) : u; } else if (cv) { lx = R * Math.sin(u / R); ly = k * R * (1 - Math.cos(u / R)); }
      return [lb.x + lx * Math.cos(a) - ly * Math.sin(a), lb.y + lx * Math.sin(a) + ly * Math.cos(a)];
    });
  };
  const seen = {}; let spread = 0; let curved = 0; let vertical = 0; let total = 0;
  const specs = [
    { preset: 'continent', size: 'l', seed: 5, climate: 'warm' }, { preset: 'continent', size: 'l', seed: 11, climate: 'cold' },
    { preset: 'continent', size: 'l', seed: 24680, land: 0.48, climate: 'temperate', countries: true }, { preset: 'continent', size: 'l', seed: 9, climate: 'dry' },
    { preset: 'coast', size: 'm', seed: 42 }, { preset: 'continent', size: 'm', seed: 3, land: 0.45 },
  ];
  for (const o of specs) {
    const m = E.newMap('t', Object.assign({ towns: true, names: true }, o));
    const n = m.gw * m.gh;
    const B = E.decodeBiomes(m.biome, n); const H = E.decodeHeights(m.height, n);
    const cellAt = (x, y) => Math.max(0, Math.min(m.gh - 1, Math.floor(y / m.cell))) * m.gw + Math.max(0, Math.min(m.gw - 1, Math.floor(x / m.cell)));
    const area = m.labels.filter((l) => l.gen === 'feature' && re.test(l.text));
    assert.ok(area.length <= 5, '面の名前は地図に5つまで（混みすぎない）');
    area.forEach((lb) => {
      total++;
      const kind = lb.text.match(re)[1];
      seen[kind] = (seen[kind] || 0) + 1;
      // 読める向き：横書きは30度まで、縦書きの列は25度まで。弧は60度まで（Imhof）。字の間は字の高さの4倍まで
      assert.ok(Math.abs(lb.rotation) <= (lb.vertical ? 25 : 30), `${lb.text}：読める傾き（${lb.rotation}度）`);
      assert.ok(Math.abs(lb.curve) <= 60, `${lb.text}：弧は60度まで（${lb.curve}度）`);
      assert.ok(lb.spacing >= 0.29 && lb.spacing <= 4, `${lb.text}：字の間（${lb.spacing}）`);
      if (lb.spacing >= 1) spread++;
      if (lb.curve) curved++;
      if (lb.vertical) vertical++;
      // 字はその土地の上（海・湖や、ほかの土地の上に出ない。面の中の小さな隙間＝2マスまでの草地などは面のうち）。
      // 小さな面に詰めて置いた名前は、その土地に囲まれた空き地（輪のような森の内側）でもよい
      const isKind = (x, y) => KIND[kind].includes(B[cellAt(x, y)]);
      const enclosed = (x, y) => [[1, 0], [-1, 0], [0, 1], [0, -1]].filter(([ux, uy]) => {
        for (let t = 1; t <= 24; t++) if (isKind(x + ux * t * m.cell, y + uy * t * m.cell)) return true;
        return false;
      }).length >= 3;
      glyphs(lb).forEach(([x, y]) => {
        const i = cellAt(x, y);
        assert.ok(H[i] > 0, `${lb.text}：字が海や湖に出ない`);
        let ok = false;
        for (let dy = -2; dy <= 2 && !ok; dy++) for (let dx = -2; dx <= 2 && !ok; dx++) ok = isKind(x + dx * m.cell, y + dy * m.cell);
        assert.ok(ok || (lb.spacing <= 0.45 && enclosed(x, y)), `${lb.text}：字が${kind}の土地の上にある（${Math.round(x)},${Math.round(y)}）`);
      });
      // ほかの文字（国名・海・川・山脈・町の名前）と重ならない：字ごとの円が、ほかの文字の字の円と重ならない
      const mine = glyphs(lb);
      m.labels.filter((o2) => o2 !== lb && o2.text && (o2.gen === 'feature' || o2.gen === 'country')).forEach((o2) => {
        const other = glyphs(Object.assign({ spacing: o2.spacing != null ? o2.spacing : ({ region: 0.55, sea: 0.7, range: 0.35, river: 0.2 }[o2.style] || 0.3) }, o2));
        mine.forEach(([x, y]) => other.forEach(([x2, y2]) => assert.ok(Math.hypot(x - x2, y - y2) > (lb.size + o2.size) * 0.5, `${lb.text} と ${o2.text} が重ならない`)));
      });
      (m.stamps || []).filter((st) => st.name).forEach((st) => mine.forEach(([x, y]) => assert.ok(!(Math.abs(x - st.x) < 8 && y > st.y - 14 && y < st.y + 4), `${lb.text}：町の絵（${st.name}）に重ならない`)));
    });
  }
  assert.ok(total >= 14, `面の名前がいくつも付く（${total}）`);
  assert.ok(seen['砂漠'] >= 2 && (seen['の森'] || 0) + (seen['大森林'] || 0) >= 4 && seen['湿原'] >= 2, `森・砂漠・湿原それぞれに付く（${JSON.stringify(seen)}）`);
  assert.ok(spread >= 3, `広い面では字の間を広げて面に広げる（${spread}）`);
  assert.ok(curved >= 3, `形に沿うゆるい弧（${curved}）`);
  assert.ok(vertical >= 1, `縦に長い面では縦書きも（${vertical}）`);
});

test('地図：川・山脈・森などの仮の名前は、町・国・海の名前と同じ名前にしない（まぎらわしいので）', () => {
  require('../js/mapengine.js');
  const E = globalThis.Tsuzuri.MapEngine;
  const suffix = /(川|山脈|の森|大森林|の密林|砂漠|湿原|湖|海|湾)$/;
  let n = 0;
  for (const [preset, seed] of [['world', 777], ['world', 22], ['continent', 5], ['continent', 24680]]) {
    const m = E.newMap('t', { preset, size: preset === 'world' ? 'w' : 'l', seed, land: 0.34, names: true, countries: true, towns: true });
    const others = m.labels.filter((l) => l.gen !== 'feature').map((l) => l.text).concat(m.stamps.filter((st) => st.name).map((st) => st.name));
    m.labels.filter((l) => l.gen === 'feature').forEach((l) => {
      n++;
      const base = l.text.replace(suffix, '');
      assert.ok(!others.some((t) => t.includes(base)), `${l.text} は ${others.filter((t) => t.includes(base)).join('・')} とまぎらわしい`);
    });
  }
  assert.ok(n >= 20, `仮の名前がいくつも付く（${n}）`);
});

// 輪のような森（木の帯が細く、帯の上には名前が入らない）：森に囲まれた内側に名前を置く。大きく開いた湾のような所には浮かせない
test('地図：細い輪のような森の名前は、その内側の空き地に置く（大きく開いた所には置かない）', () => {
  require('../js/mapengine.js');
  const E = globalThis.Tsuzuri.MapEngine;
  const gw = 300; const gh = 120; const cell = 4; const cx = 600; const cy = 240;
  // 半径 66〜80 画素の木の輪。真下に、左右それぞれ gap 度の切れ目
  const make = (gap) => {
    const H = new Float32Array(gw * gh).fill(0.2);
    const B = new Uint8Array(gw * gh);
    for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) {
      const px = (x + 0.5) * cell - cx; const py = (y + 0.5) * cell - cy;
      const r = Math.hypot(px, py); const a = Math.atan2(px, py) * 180 / Math.PI;
      if (r >= 66 && r <= 80 && Math.abs(a) > gap) B[y * gw + x] = 1;
    }
    return { map: { gw, gh, cell, style: {}, stamps: [], labels: [], areas: [], lines: [], biome: E.encodeBiomes(B) }, H };
  };
  const glyphs = (lb) => {
    const s = lb.size; const n = Array.from(lb.text).length; const sp = (lb.spacing || 0) * s; const w = n * s + (n - 1) * sp;
    const a = (lb.rotation || 0) * Math.PI / 180;
    return Array.from({ length: n }, (_, j) => { const u = j * (s + sp) + s / 2 - w / 2; return [lb.x + u * Math.cos(a), lb.y + u * Math.sin(a)]; });
  };
  for (const gap of [0, 10]) {
    const { map, H } = make(gap);
    const ls = E.autoFeatureNames(map, 7, H).filter((l) => /(の森|大森林)$/.test(l.text));
    assert.equal(ls.length, 1, `閉じた輪・口の狭い輪（${gap}度）の森にも名前が付く`);
    const lb = ls[0];
    assert.ok(!lb.vertical && Math.abs(lb.rotation) <= 12 && Math.abs(lb.curve || 0) <= 20, '小さな面の名前は横書きで、ほぼまっすぐ');
    glyphs(lb).forEach(([x, y]) => assert.ok(Math.hypot(x - cx, y - cy) < 66 - lb.size * 0.3, `字は輪の内側の空き地に（${Math.round(x)},${Math.round(y)}）`));
  }
  // 大きく開いた輪（湾のような形）：空き地は森に囲まれていないので、そこには置かない
  const { map, H } = make(60);
  E.autoFeatureNames(map, 7, H).filter((l) => /(の森|大森林)$/.test(l.text)).forEach((lb) => glyphs(lb).forEach(([x, y]) => {
    assert.ok(Math.hypot(x - cx, y - cy) > 60, '大きく開いた所の真ん中には名前を浮かせない');
  }));
});

// 地名の置き方の作法（UN の地名の標準化の教材・英国陸地測量部の手引き・Penn State の地図学の教材）：
// 線の名前は線の上側に、触れずに沿わせ、曲がりはゆるい弧でまねる。逆さにしない。長い線ではくり返す。
// 日本語は縦書きもできるので、南北に流れる所は縦書きで川の横に
test('地図の川の名前：川の上側に沿う・曲がりに合わせた弧・縦の川は縦書き・長い川はくり返す（作った川で）', () => {
  require('../js/mapengine.js');
  const E = globalThis.Tsuzuri.MapEngine;
  const make = (pts) => {
    const gw = 300; const gh = 120; const cell = 4;
    const H = new Float32Array(gw * gh).fill(0.2); // すべて陸
    return { map: { gw, gh, cell, style: {}, stamps: [], labels: [], areas: [], lines: [{ id: 'r1', kind: 'river', w: 1, points: pts }] }, H };
  };
  /** 字の真ん中の点（地図の描き方と同じ計算） */
  const glyphs = (l) => {
    const n = Array.from(l.text).length; const pitch = l.size * 1.2; const Lt = n * pitch;
    const a = (l.rotation || 0) * Math.PI / 180; const ca = Math.cos(a); const sa = Math.sin(a);
    const k = Math.sign(l.curve || 0); const R = l.curve ? Lt / Math.abs(l.curve * Math.PI / 180) : 0;
    const out = [];
    for (let j = 0; j < n; j++) {
      const sj = (j + 0.5) * pitch - Lt / 2;
      let px; let py;
      if (l.vertical) { px = 0; py = sj; if (R) { const ph = sj / R; px = -k * R * (1 - Math.cos(ph)); py = R * Math.sin(ph); } }
      else { px = sj; py = 0; if (R) { const ph = sj / R; px = R * Math.sin(ph); py = k * R * (1 - Math.cos(ph)); } }
      out.push([l.x + px * ca - py * sa, l.y + px * sa + py * ca]);
    }
    return out;
  };
  const segDist = (p, pts) => {
    let best = Infinity;
    for (let i = 1; i < pts.length; i++) {
      const [ax, ay] = pts[i - 1]; const dx = pts[i][0] - ax; const dy = pts[i][1] - ay; const L2 = dx * dx + dy * dy;
      const f = L2 ? Math.max(0, Math.min(1, ((p[0] - ax) * dx + (p[1] - ay) * dy) / L2)) : 0;
      best = Math.min(best, Math.hypot(ax + dx * f - p[0], ay + dy * f - p[1]));
    }
    return best;
  };
  // 1) 横に長くゆるやかに蛇行する長い川：上側に置き、くり返す。字は川に触れず、離れすぎない
  const long = [];
  for (let x = 40; x <= 1160; x += 6) long.push([x, 260 + 14 * Math.sin(x / 90)]);
  const A = make(long);
  const la = E.autoFeatureNames(A.map, 7, A.H).filter((l) => l.style === 'river');
  assert.equal(la.length, 2, '地図の幅の半分を超える長い川は、名前を2か所に');
  assert.equal(la[0].text, la[1].text, 'くり返すのは同じ名前');
  assert.ok(Math.abs(la[0].x - la[1].x) > 300, 'くり返しは離れた所に');
  la.forEach((l) => {
    assert.ok(!l.vertical && Math.abs(l.rotation) <= 55 && Math.abs(l.curve) <= 45, '横書きで、読める傾き・ゆるい弧');
    const gs = glyphs(l);
    gs.forEach((g) => {
      const d = segDist(g, long);
      assert.ok(d >= l.size * 0.55 + 1, `字が川に触れない（${d.toFixed(1)}px）`);
      assert.ok(d <= 30, `字が川から離れすぎない（${d.toFixed(1)}px）`);
      // 上側：字の真下の川より上
      const below = long.reduce((b, p) => (Math.abs(p[0] - g[0]) < Math.abs(b[0] - g[0]) ? p : b));
      assert.ok(g[1] < below[1], '線の名前は線の上側に');
    });
  });
  // 2) 山なり（∩）に曲がる川：上側の名前は、両端の下がる弧（curve > 0）
  const arc = [];
  for (let t = -1; t <= 1.0001; t += 0.05) arc.push([600 + 200 * Math.sin(t * 0.9), 330 - 200 * Math.cos(t * 0.9) + 120]);
  const B = make(arc);
  const lb = E.autoFeatureNames(B.map, 3, B.H).filter((l) => l.style === 'river');
  assert.equal(lb.length, 1);
  assert.ok(!lb[0].vertical && lb[0].curve > 0, `山なりの川の上の名前は、川と同じ向きの弧（curve ${lb[0].curve}）`);
  assert.ok(glyphs(lb[0]).every((g) => segDist(g, arc) >= lb[0].size * 0.55 + 1), '弧の両端まで川に触れない');
  // 3) 南北にまっすぐ流れる川：縦書きで、川の右側に
  const vert = [];
  for (let y = 70; y <= 450; y += 6) vert.push([600 + 3 * Math.sin(y / 40), y]);
  const C = make(vert);
  const lc = E.autoFeatureNames(C.map, 5, C.H).filter((l) => l.style === 'river');
  assert.equal(lc.length, 1);
  assert.ok(lc[0].vertical && Math.abs(lc[0].rotation) <= 25, '縦に流れる川の名前は縦書き');
  assert.ok(lc[0].x > 600, '縦書きの名前は川の右側から');
  assert.ok(glyphs(lc[0]).every((g) => segDist(g, vert) >= lc[0].size * 0.55 + 1), '縦書きの字も川に触れない');
  // 4) 川の上側に町の名前があれば、下側へ（文字どうしを重ねない）
  const D = make(long.slice(0, 80)); // くり返さない長さ（地図の幅の45%まで）
  D.map.stamps = [];
  for (let x = 60; x <= 520; x += 70) D.map.stamps.push({ id: 's' + x, a: 'town', x, y: 235, s: 1, name: 'マチ' });
  const ld = E.autoFeatureNames(D.map, 9, D.H).filter((l) => l.style === 'river');
  assert.equal(ld.length, 1);
  glyphs(ld[0]).forEach((g) => {
    const below = long.reduce((b, p) => (Math.abs(p[0] - g[0]) < Math.abs(b[0] - g[0]) ? p : b));
    assert.ok(g[1] > below[1], '上側がふさがっていれば下側に');
  });
});

test('地図の水の名前：生成した地図で、川の名前は川の線に触れず陸の上・湖の名前は湖の中', () => {
  require('../js/mapengine.js');
  const E = globalThis.Tsuzuri.MapEngine;
  let rivers = 0; let vertical = 0; let lakes = 0;
  const maps = [
    { preset: 'continent', size: 'l', seed: 2, land: 0.48, towns: true, names: true },
    { preset: 'continent', size: 'l', seed: 3, land: 0.48, towns: true, names: true, countries: true },
    { preset: 'continent', size: 'l', seed: 8, land: 0.48, towns: true, names: true },
    { preset: 'islands', size: 'l', seed: 5, land: 0.4, towns: true, names: true },
    { preset: 'world', size: 'w', seed: 2, land: 0.32, names: true, countries: true },
  ];
  for (const o of maps) {
    const m = E.newMap('t', o);
    const H = E.decodeHeights(m.height, m.gw * m.gh);
    const W = m.gw * m.cell;
    const rl = m.lines.filter((l) => (l.kind === 'river' || l.kind === 'stream') && l.points.length > 1);
    m.labels.filter((l) => l.gen === 'feature' && l.style === 'river').forEach((l) => {
      rivers++;
      if (l.vertical) vertical++;
      assert.ok(l.vertical ? Math.abs(l.rotation) <= 25 : Math.abs(l.rotation) <= 55, '読める向き');
      assert.ok(Math.abs(l.curve || 0) <= 45, 'ゆるい弧');
      const n = Array.from(l.text).length; const pitch = l.size * 1.2; const Lt = n * pitch;
      const a = l.rotation * Math.PI / 180; const k = Math.sign(l.curve || 0); const R = l.curve ? Lt / Math.abs(l.curve * Math.PI / 180) : 0;
      let nearOwn = Infinity;
      for (let j = 0; j < n; j++) {
        const sj = (j + 0.5) * pitch - Lt / 2;
        let px = l.vertical ? 0 : sj; let py = l.vertical ? sj : 0;
        if (R) { const ph = sj / R; if (l.vertical) { px = -k * R * (1 - Math.cos(ph)); py = R * Math.sin(ph); } else { px = R * Math.sin(ph); py = k * R * (1 - Math.cos(ph)); } }
        const gx = l.x + px * Math.cos(a) - py * Math.sin(a); const gy = l.y + px * Math.sin(a) + py * Math.cos(a);
        assert.ok(gx > 0 && gy > 0 && gx < W && gy < m.gh * m.cell, '地図の中');
        // 保存した高さは 1/127 きざみなので、いちばん低い陸（1/127）も陸として見る
        assert.ok(E.sampleH(H, m.gw, m.gh, m.cell, gx, gy) > 0, '川の名前は陸の上（海や湖にかからない）');
        // どの川の線（太いところで 3.2px 幅＋縁取り）にも触れない
        rl.forEach((ln) => {
          for (let i = 1; i < ln.points.length; i++) {
            const [ax, ay] = ln.points[i - 1]; const dx = ln.points[i][0] - ax; const dy = ln.points[i][1] - ay; const L2 = dx * dx + dy * dy;
            const f = L2 ? Math.max(0, Math.min(1, ((gx - ax) * dx + (gy - ay) * dy) / L2)) : 0;
            const d = Math.hypot(ax + dx * f - gx, ay + dy * f - gy);
            assert.ok(d >= l.size * 0.5, `${l.text}の字が川の線に触れない（${d.toFixed(1)}px）`);
            nearOwn = Math.min(nearOwn, d);
          }
        });
      }
      assert.ok(nearOwn <= 26, `${l.text}は川のそばに（${nearOwn.toFixed(1)}px）`);
    });
    m.labels.filter((l) => l.gen === 'feature' && l.style === 'sea').forEach((l) => {
      if (/湖$/.test(l.text)) lakes++;
      assert.ok(/(湖|海|湾|海峡)$/.test(l.text), '湖は「〇〇湖」、大きな内海・海は「〇〇海」、湾・海峡はそのとおりに');
      // 字ごとの位置（地図の描き方と同じ。弧や縦書きも）が、どれも水の上
      E.labelGlyphs(l).forEach(([x, y]) => assert.ok(E.sampleH(H, m.gw, m.gh, m.cell, x, y) <= 0, `${l.text}の字は水の上`));
    });
  }
  assert.ok(rivers >= 9, `川の名前 ${rivers}`);
  assert.ok(vertical >= 2, `南北に流れる川には縦書きの名前も（${vertical}）`);
  assert.ok(lakes >= 2, `湖の名前 ${lakes}`);
});

test('台詞集：人物ごとに台詞を集める・話さなかった形（返事を返す間もなく）は話者にしない', () => {
  const entries = [
    { id: 'r', type: 'character', name: 'リオ', reading: '', aliases: [], fields: {}, relations: [], custom: [], appear: {} },
    { id: 'g', type: 'character', name: 'ガルド', reading: '', aliases: [], fields: {}, relations: [], custom: [], appear: {} },
  ];
  const t1 = '「遅いぞ、小僧」\n　リオは返事を返す間もなく走り出した。\n「わかった」\n　リオは小さく答えた。\n　ガルドは腕を組んだ。「行け」';
  const d = Consistency.dialoguesByEntry([t1, '「ありがとう」とリオは言った。'], entries);
  const txt = (id) => (d[id] || []).map((l) => l.text);
  assert.ok(!txt('r').includes('遅いぞ、小僧'), '「返事を返す間もなく」の前の台詞はリオの台詞にしない');
  assert.ok(txt('r').includes('わかった') && txt('r').includes('ありがとう'));
  assert.deepEqual(txt('g'), ['行け']);
  assert.equal(d.r.find((l) => l.text === 'ありがとう').ch, 1, '何話目の台詞か');
});

test('地図と舞台：世界地図の縮尺・気候帯・極の氷が、舞台の星の大きさと気温・水に合う', () => {
  require('../js/planet.js');
  require('../js/worldrules.js');
  const W = globalThis.Tsuzuri.WorldRules;
  const E = MapEngine;
  // 縮尺：横幅＝赤道一周
  const small = W.planetFacts(W.normSetting({ kind: 'planet', size: 0.5 }));
  const m = E.newMap('w', { preset: 'world', seed: 5, circumference: small.circumference, planet: { tempC: 15, water: 'sea' }, towns: false, stamps: false });
  assert.ok(Math.abs(m.gw * m.style.kmPerCell / small.circumference - 1) < 0.01, '世界地図の横幅は星の一周');
  assert.equal(E.newMap('w', { preset: 'world', seed: 5, stamps: false }).style.kmPerCell, Math.round(40000 / 420), '舞台がなければ今までどおり地球の大きさ');
  assert.equal(E.cellKm(40030 / 420), 95.3);
  // 気候帯：寒い星は雪原が広く密林がない、暑い星は雪がほとんどなく砂漠が広い、水のない星は雪も森もない
  const H = E.generate(420, 210, { preset: 'world', seed: 7 });
  const share = (pl, b) => { const B = E.autoBiome(H, 420, 210, 7, 'world', pl); let n = 0, k = 0; B.forEach((v, i) => { if (H[i] > 0) { n++; if (v === b) k++; } }); return k / n; };
  const earth = { tempC: 15, water: 'sea' };
  assert.deepEqual(E.autoBiome(H, 420, 210, 7, 'world', earth), E.autoBiome(H, 420, 210, 7, 'world'), '地球と同じ気温なら今までと同じ');
  assert.ok(share({ tempC: -15, water: 'sea' }, 4) > share(earth, 4) * 4, '寒い星は雪原が広い');
  assert.ok(share({ tempC: -15, water: 'sea' }, 5) < share(earth, 5) * 0.2, '寒い星の赤道に密林はほとんどない');
  assert.ok(share({ tempC: 35, water: 'sea' }, 4) < share(earth, 4) * 0.4 && share({ tempC: 35, water: 'sea' }, 2) > share(earth, 2) * 1.5, '暑い星は雪が少なく砂漠が広い');
  const none = E.autoBiome(H, 420, 210, 7, 'world', { tempC: 15, water: 'none' });
  assert.ok(![1, 3, 4, 5].some((b) => none.includes(b)), '水のない星には森・湿地・雪・密林がない');
  // 極の氷
  assert.equal(E.planetIce({ tempC: 30, water: 'sea' }), false, '暑い星に極の氷はない');
  assert.equal(E.planetIce({ tempC: -60, water: 'ice' }), true);
  assert.ok(E.planetIceEdge({ tempC: -15, water: 'sea' }) < 0.6 && E.planetIceEdge({ tempC: 20, water: 'sea' }) === 0.86);
  const cold = E.newMap('w', { preset: 'world', seed: 9, planet: { tempC: -15, water: 'sea' } });
  assert.ok(cold.style.iceEdge < 0.6, '寒い星の世界地図は海氷が広い');
  const iceLat = cold.style.iceEdge - 0.1;
  assert.ok(cold.stamps.filter((st) => ['wave', 'ship', 'serpent', 'whale', 'kraken'].includes(st.a)).every((st) => Math.abs(st.y / (cold.gh * cold.cell) - 0.5) * 2 < iceLat), '氷の上に波や船を置かない');
});

test('地図と舞台：世界地図の横幅が星の一周と違う・水のない星に川がある、を知らせる', () => {
  const W = globalThis.Tsuzuri.WorldRules;
  const p = (setting, maps) => ({ rules: { setting: W.normSetting(setting) }, entries: [], maps });
  const world = { id: 'w', name: '世界', gw: 420, gh: 210, style: { world: true, kmPerCell: 95 }, lines: [{ kind: 'river' }] };
  const local = { id: 'l', name: '王国', gw: 300, gh: 195, style: { kmPerCell: 4 }, lines: [] };
  let is = W.settingIssues(p({ kind: 'planet', size: 0.5, water: 'none' }, [world, local]));
  assert.ok(is.some((i) => i.mapId === 'w' && i.level === 'info' && /赤道一周/.test(i.message)), '世界地図の横幅が一周と合わない');
  // 国の地図（現実の世界の地図・世界地図から切り出した地図）は、緯度と経度の線を出していても、世界地図とは見ない
  for (const part of [{ real: { id: 'c:JPN' } }, { region: { geo: { lon0: 0, lat0: 40, lon1: 20, lat1: 20 } } }]) assert.ok(!W.settingIssues(p({ kind: 'planet', size: 1 }, [Object.assign({ id: 'c', name: '国', gw: 280, gh: 300, lines: [], style: { kmPerCell: 10, grid: 'latlon' } }, part)])).some((i) => i.mapId === 'c'), '国の地図');
  assert.ok(is.some((i) => i.mapId === 'w' && i.level === 'warning' && /川が1本/.test(i.message)), '水のない星の川');
  assert.ok(!is.some((i) => i.mapId === 'l'), '小さな国の地図は問題なし');
  is = W.settingIssues(p({ kind: 'planet', size: 1, water: 'none', note: '溶岩の川が流れる' }, [world]));
  assert.ok(!is.some((i) => i.mapId), '地球と同じ大きさで、川の理由がメモにあれば言わない');
  is = W.settingIssues(p({ kind: 'japan' }, [Object.assign({}, local, { style: { kmPerCell: 100 } })]));
  assert.ok(is.some((i) => i.mapId === 'l' && i.level === 'warning'), '地球が舞台でも、国の地図が地球の半周より広ければ知らせる');
  assert.equal(W.settingIssues(p({ kind: 'space' }, [world])).filter((i) => i.mapId).length, 0, '宇宙が舞台なら地図の大きさは比べない');
});

test('生物の図：実際の体のつくりに合わせた比率（馬・狼の尾・鯨の尾びれ・鮫の尾・甲虫の脚・鳥の脚）', () => {
  require('../js/creature.js');
  const C = globalThis.Tsuzuri.Creature;
  const body = (m) => m.prims.find((p) => p.body);
  const withersOf = (m) => {
    const S = m.marks.S;
    return Math.max(...body(m).pts.filter((p) => p[0] >= S[0] - 0.12 && p[0] <= S[0] + 0.04).map((p) => p[1]));
  };
  // 馬：体高 ≒ 体長（正方形）、胸の深さ ≒ 胸の下から地面まで、球節（足首）は地面から上
  const horse = C.build({ preset: 'horse' });
  const S = horse.marks.S; const H = horse.marks.H;
  const top = withersOf(horse);
  const floor = Math.min(...body(horse).pts.filter((p) => p[0] >= S[0] - 0.2 && p[0] <= S[0] - 0.02).map((p) => p[1]));
  const trunk = body(horse).pts.filter((p) => p[1] > floor + 0.05 && p[1] < top - 0.02 && p[0] > H[0] - 0.6 && p[0] < S[0] + 0.4);
  const len = Math.max(...trunk.filter((p) => p[1] < S[1]).map((p) => p[0])) - Math.min(...trunk.map((p) => p[0]));
  assert.ok(len / top > 0.9 && len / top < 1.15, '馬は体高と体長がほぼ同じ ' + (len / top).toFixed(2));
  assert.ok((top - floor) / floor > 0.8 && (top - floor) / floor < 1.3, '胸の深さ ≒ 胸の下から地面まで');
  assert.ok(horse.nearLegs.every((lg) => lg.chain[4][1] > top * 0.08), '球節は地面から上にある');
  // 獣の尾：尻の上（腰より上）から出て、下へ垂れる
  const wolf = C.build({ preset: 'wolf' });
  const tail = wolf.prims.filter((p) => p.layer === 'body' && p.fill === 'skin' && !p.body)[0];
  const ty = tail.pts.map((p) => p[1]);
  assert.ok(Math.max(...ty) > wolf.marks.H[1] && Math.min(...ty) < wolf.marks.H[1] * 0.6, '狼の尾は尻の上から下へ垂れる');
  // 鯨の尾びれは水平：横から見ると細い板（高さは体の高さの1割ほど）
  const whale = C.build({ preset: 'whale' });
  const fl = whale.prims.filter((p) => p.layer === 'body' && !p.body && p.fill === 'skin')[0];
  const fh = Math.max(...fl.pts.map((p) => p[1])) - Math.min(...fl.pts.map((p) => p[1]));
  assert.ok(fh < whale.modelHeight * 0.12, '鯨の尾びれは横から見ると細い ' + (fh / whale.modelHeight).toFixed(2));
  // 鮫の尾は異尾：上の葉が下の葉より長い
  const shark = C.build({ preset: 'fish' });
  const tl = shark.prims.filter((p) => p.layer === 'body' && !p.body && p.fill === 'skin')[0];
  const mid = shark.spine[0].p[1];
  assert.ok(Math.max(...tl.pts.map((p) => p[1])) - mid > (mid - Math.min(...tl.pts.map((p) => p[1]))) * 1.4, '鮫の尾は上の葉が長い');
  assert.ok(shark.prims.filter((p) => p.layer === 'ridge').length === 2, '鮫の背びれは2つ');
  // 甲虫：脚は片側3本ずつ（手前と奥）
  const beetle = C.build({ preset: 'insect' });
  assert.equal(beetle.prims.filter((p) => p.layer === 'near' && p.fill === 'skin').length, 3, '手前の脚3本');
  assert.equal(beetle.prims.filter((p) => p.layer === 'far' && p.fill === 'far').length, 3, '奥の脚3本');
  // 鳥：脚（足先）は胴の中ほどの下にある
  const bird = C.build({ preset: 'bird' });
  const toes = bird.prims.filter((p) => p.layer === 'near' && p.fill === 'skin').flatMap((p) => p.pts).filter((p) => p[1] < 0.05).map((p) => p[0]);
  const footX = toes.reduce((a, b) => a + b, 0) / toes.length;
  assert.ok(footX > bird.marks.H[0] + 0.1 && footX < bird.marks.S[0], '鳥の足は胴の中ほどの下');
});

test('地図：世界地図は山・森を小さく密に（Inkarnate/Wonderdraft の世界地図のように）・沖の小島・海岸の効果', () => {
  const E = MapEngine;
  const world = E.newMap('w', { preset: 'world', size: 'w', seed: 777, land: 0.34, palette: 'teal', names: true });
  const region = E.newMap('r', { preset: 'continent', size: 'l', seed: 24680, land: 0.48, palette: 'teal' });
  assert.equal(E.symbolScale(world), 0.5);
  assert.equal(E.symbolScale(region), 1);
  assert.equal(E.symbolScale({ style: { world: true, symbolScale: 0.8 } }), 0.8, '設定で変えられる');
  const avg = (m, re) => { const s = m.stamps.filter((st) => re.test(st.a)); return s.reduce((a, b) => a + b.s, 0) / s.length; };
  assert.ok(avg(world, /^mountain/) < avg(region, /^mountain/) * 0.7, '世界地図の山は小さい');
  assert.ok(avg(world, /^tree-/) < avg(region, /^tree-/) * 0.8, '世界地図の木は小さい');
  assert.ok(world.stamps.filter((st) => /^mountain/.test(st.a)).length > 180, '世界地図の山は数が多く、連なって見える');
  // 雪原には雪の積もった針葉樹の森
  assert.ok(world.stamps.filter((st) => st.a === 'tree-snow').length > 100);
  // 小さな素材は線を太めにして、地図の上での線の太さをそろえる
  require('../js/mapassets.js');
  assert.ok(globalThis.Tsuzuri.MapAssets.lineScaleFor(0.45) > 1.3);
  // 沖の小島：本土から離れた小さな陸のかたまりが増える
  const isl = E.generate(300, 195, { preset: 'continent', seed: 5 });
  const noIsl = E.generate(300, 195, { preset: 'continent', seed: 5, islets: false });
  const masses = (H) => { const seen = new Uint8Array(H.length); let n = 0; for (let i = 0; i < H.length; i++) { if (H[i] <= 0 || seen[i]) continue; n++; const q = [i]; seen[i] = 1; while (q.length) { const k = q.pop(); const x = k % 300; const y = (k / 300) | 0; [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(([dx, dy]) => { const xx = x + dx; const yy = y + dy; const j = yy * 300 + xx; if (xx >= 0 && yy >= 0 && xx < 300 && yy < 195 && !seen[j] && H[j] > 0) { seen[j] = 1; q.push(j); } }); } } return n; };
  assert.ok(masses(isl) >= masses(noIsl) + 5, `小島が増える（${masses(noIsl)}→${masses(isl)}）`);
  // 海岸の効果：水彩の古地図は濃い影（Wonderdraft 風）、ほかは明るいにじみ
  assert.equal(E.newMap('a', { preset: 'island', size: 's', seed: 3, palette: 'watercolor', stamps: false }).style.coastFx, 'shadow');
  assert.equal(E.newMap('b', { preset: 'island', size: 's', seed: 3, palette: 'teal', stamps: false }).style.coastFx, 'glow');
  // 国の色は落ち着いた色（彩度が低い）
  const sat = (hex) => { const v = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255); const mx = Math.max(...v); const mn = Math.min(...v); return mx ? (mx - mn) / mx : 0; };
  assert.ok(E.COUNTRY_COLORS.every((c) => sat(c) < 0.62), '国の色はくすんだ色');
  // 海の名前は弧に沿う
  assert.ok(world.labels.filter((l) => l.style === 'sea').every((l) => Math.abs(l.curve) >= 15));
  // 方位記号：開けた海の中に大きめに。下の波の印はどける
  for (const m of [world, region]) {
    const c = m.stamps.find((st) => st.a === 'compass');
    assert.ok(c && c.s >= 1, '方位記号がある');
    const H = E.decodeHeights(m.height, m.gw * m.gh);
    assert.ok(E.sampleH(H, m.gw, m.gh, m.cell, c.x, c.y) < 0, '方位記号は海の上');
    assert.ok(!m.stamps.some((st) => st.a === 'wave' && Math.hypot(st.x - c.x, st.y - c.y) < 50), '方位記号に波の印が重ならない');
  }
  // 細長い国の国名は国の向きに傾く（傾きは控えめ）
  const tilted = E.newMap('w', { preset: 'world', size: 'w', seed: 777, land: 0.34, names: true, countries: true }).labels.filter((l) => l.gen === 'country');
  assert.ok(tilted.some((l) => l.rotation) && tilted.every((l) => Math.abs(l.rotation) <= 22));
});

test('地図：山の記号は山脈の連なりに（頂のない高原は丘で、細かい峰の群れで埋めない）・山脈の名前は山脈に沿わせる', () => {
  const E = MapEngine;
  const w = E.newMap('w', { preset: 'world', size: 'w', seed: 777, land: 0.34, palette: 'teal', names: true, countries: true });
  const r = E.newMap('r', { preset: 'continent', size: 'l', seed: 24680, land: 0.48, palette: 'teal', towns: true, names: true, countries: true });
  // 世界地図の一部を拡大した詳しい地図（山脈を太らせるので、高原との見分けがいちばん効く所）
  const z = E.regionMap(w, E.decodeHeights(w.height, w.gw * w.gh), E.decodeBiomes(w.biome, w.gw * w.gh), { x0: 150, y0: 20, x1: 560, y1: 320 }, { seed: 99 }).map;
  const minorFar = (m) => {
    const H = E.decodeHeights(m.height, m.gw * m.gh);
    const hAt = (s) => E.sampleH(H, m.gw, m.gh, m.cell, s.x, s.y);
    const mts = m.stamps.filter((s) => /^mountain/.test(s.a));
    const major = mts.filter((s) => hAt(s) >= 0.56);
    const d = mts.filter((s) => hAt(s) < 0.56).map((p) => Math.min(...major.map((q) => Math.hypot(p.x - q.x, p.y - q.y)))).sort((a, b) => a - b);
    return d[Math.floor(d.length * 0.9)];
  };
  // 低い峰は、山脈の高い峰のすぐそばだけ（低い峰どうしが連なって、山脈から遠い高原に細かい峰の群れが広がらない）
  for (const m of [w, r, z]) {
    const far = minorFar(m);
    assert.ok(far < 60, `低い峰と山脈の峰の距離（9割）${Math.round(far)}px`);
  }
  // 頂のない高まり（大陸の中ほどの高原）は丘で描く
  const Hw = E.decodeHeights(w.height, w.gw * w.gh);
  assert.ok(w.stamps.filter((s) => /^hill/.test(s.a) && E.sampleH(Hw, w.gw, w.gh, w.cell, s.x, s.y) > 0.42).length >= 10, '高原の丘');
  // 山脈の名前：どの地図にも3つ以上。どれも山脈のそばで、南北の山脈は縦書きで沿わせる（列の傾きは30度くらいまで）
  for (const m of [w, r]) {
    const mts = m.stamps.filter((s) => /^mountain/.test(s.a));
    const names = m.labels.filter((l) => /山脈$/.test(l.text));
    assert.ok(names.length >= 3, '山脈の名前 ' + names.length);
    names.forEach((l) => {
      const dist = Math.min(...mts.map((q) => Math.hypot(q.x - l.x, q.y - 12 * (q.s || 1) - l.y)));
      assert.ok(dist < 70, l.text + ' は山脈のそば（' + Math.round(dist) + 'px）');
      assert.ok(Math.abs(l.rotation) <= (l.vertical ? 32 : 45), l.text + ' の傾き');
    });
  }
  assert.ok([w, r].some((m) => m.labels.some((l) => /山脈$/.test(l.text) && l.vertical)), '南北の山脈は縦書き');
});

test('地図の色調（フィルター）：色の行列と画素への適用', () => {
  const E = MapEngine;
  assert.ok(E.gradeIsNone({}) && E.gradeIsNone(undefined) && !E.gradeIsNone(E.GRADES.antique));
  assert.deepEqual(E.gradeMatrix({}).map((v) => Math.round(v * 1000) / 1000), [1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0], '何もしなければ単位行列');
  const px = () => new Uint8ClampedArray([200, 120, 60, 255, 60, 120, 200, 255, 128, 128, 128, 255]);
  // 彩度 0 なら灰色に
  const g0 = E.applyGrade(px(), { sat: 0 });
  assert.ok(Math.abs(g0[0] - g0[1]) <= 1 && Math.abs(g0[1] - g0[2]) <= 1);
  // 暖かい色は赤が増えて青が減る、冷たい色はその逆
  const warm = E.applyGrade(px(), { warm: 1 }); const cool = E.applyGrade(px(), { warm: -1 });
  assert.ok(warm[8] > 128 && warm[10] < 128 && cool[8] < 128 && cool[10] > 128, '灰色の画素の色が、色温度で動く');
  // 明るさ・コントラスト
  assert.ok(E.applyGrade(px(), { bright: 1.3 })[8] > 150 && E.applyGrade(px(), { bright: 0.7 })[8] < 100);
  const hc = E.applyGrade(px(), { contrast: 1.4 });
  assert.ok(hc[0] > 200 && hc[2] < 60, 'コントラストを上げると明るい所はより明るく、暗い所はより暗く');
  // 透明な画素はそのまま、変な値は範囲に収める
  const t = new Uint8ClampedArray([10, 20, 30, 0]); E.applyGrade(t, { sat: 2 }); assert.deepEqual(Array.from(t), [10, 20, 30, 0]);
  assert.deepEqual(E.normGrade({ sat: 'x', bright: 9, contrast: -1, warm: 5 }), { sat: 1, bright: 1.5, contrast: 0.5, warm: 1 });
});

test('添削：さ入れ言葉・れ足す言葉・二重敬語（定着した形は除く）・括弧の中の括弧', () => {
  const issues = rules('　先生がおっしゃられた。社長がいらっしゃられます。ご覧になられましたか。お召し上がりになる。お伺いします。資料を拝見させていただきます。本を読まさせていただく。話させてください。動かさせる。果たさせた。ここなら行けれる。字が書けれない。字が書ける。');
  const pick = (id) => issues.filter((i) => i.ruleId === id).map((i) => i.text + '→' + i.suggestion);
  assert.deepEqual(pick('keigo2'), ['おっしゃられた→おっしゃった', 'いらっしゃられます→いらっしゃいます', 'ご覧になられました→ご覧になりました', '拝見させていただ→null']);
  assert.deepEqual(pick('saire'), ['読まさせ→読ませ'], '「話させる」「動かさせる」「果たさせる」は正しい形なので拾わない');
  assert.deepEqual(pick('retasu'), ['行けれ→行け', '書けれ→書け']);
  assert.ok(!issues.some((i) => i.ruleId === 'ranuki' && /行け|書け/.test(i.text)), 'ら抜きと二重に出さない');
  // 括弧の中の括弧
  const nest = rules('「父は「行くな」と言った」と彼女は言った。「『本当に』と言った」').filter((i) => i.ruleId === 'bracket-nest');
  assert.deepEqual(nest.map((i) => i.text + '→' + i.suggestion), ['「→『', '」→』']);
});

test('世界地図の町と道：陸ごとに町を散らし、地形に沿った点線の道で結ぶ（海は渡らない）', () => {
  const E = MapEngine;
  const m = E.newMap('w', { preset: 'world', size: 'w', seed: 777, land: 0.34, names: true, countries: true, towns: true });
  const towns = m.stamps.filter((st) => st.gen === 'town');
  const roads = m.lines.filter((ln) => ln.gen === 'town');
  assert.ok(towns.length >= 10 && towns.every((t) => t.name && /^sym-(town|city)$/.test(t.a)), '町は名前つきの地図記号 ' + towns.length);
  assert.ok(roads.length >= towns.length * 0.6 && roads.every((r) => r.kind === 'road'), '町どうしを道で結ぶ ' + roads.length);
  assert.equal(new Set(towns.map((t) => t.name)).size, towns.length, '町の名前は重ならない');
  const H = E.decodeHeights(m.height, m.gw * m.gh);
  towns.forEach((t) => assert.ok(E.sampleH(H, m.gw, m.gh, m.cell, t.x, t.y) > 0, '町は陸の上'));
  // 道の点はすべて陸の上（海を渡らない）
  roads.forEach((r) => r.points.forEach(([x, y]) => assert.ok(E.sampleH(H, m.gw, m.gh, m.cell, x, y) > -0.02, '道は陸の上')));
  // 町どうしは離れている
  for (let i = 0; i < towns.length; i++) for (let j = i + 1; j < towns.length; j++) assert.ok(Math.hypot(towns[i].x - towns[j].x, towns[i].y - towns[j].y) > 30);
  // 町を付けないこともできる
  assert.ok(!E.newMap('w', { preset: 'world', size: 'w', seed: 777, land: 0.34, names: true, countries: true }).stamps.some((st) => st.gen === 'town'));
  // 国名と町の名前は重ならない
  const L = m.labels.filter((l) => l.gen === 'country');
  towns.forEach((t) => L.forEach((l) => {
    const hw = l.text.length * l.size * 0.7;
    const a = (l.rotation || 0) * Math.PI / 180;
    const dx = t.x - l.x; const dy = t.y - l.y;
    const u = dx * Math.cos(a) + dy * Math.sin(a); const v = -dx * Math.sin(a) + dy * Math.cos(a);
    assert.ok(!(Math.abs(u) < hw && Math.abs(v) < l.size * 0.6), `町「${t.name}」が国名「${l.text}」に重ならない`);
  }));
});

test('地図：海岸の崖・砂丘・湿地の描き方（崖は高い海岸だけ、設定で消せる）', () => {
  const E = MapEngine;
  const m = E.newMap('c', { preset: 'world', size: 'w', seed: 777, land: 0.34, stamps: false, rivers: false });
  const H = E.decodeHeights(m.height, m.gw * m.gh); const B = E.decodeBiomes(m.biome, m.gw * m.gh);
  const W = 240; const Hh = 160;
  const render = (style) => { const mm = Object.assign({}, m, { style: Object.assign({}, m.style, style) }); const img = { data: new Uint8ClampedArray(W * Hh * 4), width: W, height: Hh }; E.renderTerrain(mm, H, B, img, 0, 0, W, Hh, 0.25); return img.data; };
  const a = render({}); const b = render({ cliffs: false });
  let diff = 0; for (let i = 0; i < a.length; i += 4) if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) > 12) diff++;
  assert.ok(diff > 0, '崖を消すと絵が変わる（崖のある海岸がある） ' + diff);
  assert.ok(diff < W * Hh * 0.05, '崖は高い海岸の細い帯だけ ' + diff);
});

test('地図：筆で塗っている間の下書き（2×2 画素ずつ）でも、陸地マスク（川・領域の切り抜き）は細かく描いたときと同じ', () => {
  const E = MapEngine;
  const m = E.newMap('d', { preset: 'continent', size: 's', seed: 4242, land: 0.45, stamps: false, rivers: false });
  const H = E.decodeHeights(m.height, m.gw * m.gh); const B = E.decodeBiomes(m.biome, m.gw * m.gh);
  // 海岸線のマスを、地図のあちこちから選んで、そのまわりを比べる
  const coastCells = [];
  for (let y = 2; y < m.gh - 2; y += 7) for (let x = 2; x < m.gw - 2; x += 3) if ((H[y * m.gw + x] > 0) !== (H[y * m.gw + x + 1] > 0)) { coastCells.push([x, y]); break; }
  assert.ok(coastCells.length >= 6, '海岸線がある ' + coastCells.length);
  let coast = 0;
  let diffAll = 0;
  for (const res of [1, 1.37, 2]) {
    const W = Math.round(m.gw * m.cell * res); const Hh = Math.round(m.gh * m.cell * res);
    const mk = () => ({ img: { data: new Uint8ClampedArray(W * Hh * 4), width: W, height: Hh }, mask: { data: new Uint8ClampedArray(W * Hh * 4), width: W, height: Hh } });
    for (const [cx, cy] of coastCells.slice(0, 6)) {
      // 範囲の左上は奇数の画素にもする（下書きの 2×2 のますの区切りがずれても同じ）
      const x0 = Math.max(0, Math.round((cx + 0.5) * m.cell * res) - 41); const y0 = Math.max(0, Math.round((cy + 0.5) * m.cell * res) - 31);
      const x1 = Math.min(W, x0 + 83); const y1 = Math.min(Hh, y0 + 61);
      const a = mk(); const b = mk();
      E.renderTerrain(m, H, B, a.img, x0, y0, x1, y1, res, a.mask);
      E.renderTerrain(m, H, B, b.img, x0, y0, x1, y1, res, b.mask, 0, 0, 2);
      let diff = 0;
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
        const i = (y * W + x) * 4 + 3;
        if (a.mask.data[i] !== b.mask.data[i]) diff++;
        if (a.mask.data[i] > 0 && a.mask.data[i] < 255) coast++;
      }
      diffAll += diff;
      // 色は下書き（2×2 画素ずつ同じ色）
      let same = 0; let n = 0;
      for (let y = y0; y + 1 < y1; y += 2) for (let x = x0; x + 1 < x1; x += 2) { n++; const i = (y * W + x) * 4; const j = i + 4; if (b.img.data[i] === b.img.data[j] && b.img.data[i + 1] === b.img.data[j + 1]) same++; }
      assert.equal(same, n, '下書きの色は 2×2 画素ずつ同じ');
    }
  }
  assert.ok(coast > 200, '海岸線の中間の濃さの画素を比べた ' + coast);
  // ほぼ平らな海岸などのごくまれな画素だけ（違いがあれば、手を離した後の仕上げで直る）
  assert.ok(diffAll <= Math.max(2, coast * 0.002), `下書きの陸地マスクが違う画素 ${diffAll}（海岸線の画素 ${coast}）`);
});

test('気候：風上は湿り、山を越えた風下は乾く（雨陰）。世界地図は緯度で風向きが変わる', () => {
  const E = MapEngine;
  // 西が海、真ん中に南北の山脈がある陸
  const gw = 120; const gh = 40;
  const H = new Float32Array(gw * gh);
  for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) {
    let h = x < 10 || x > 110 ? -0.3 : 0.08;
    const d = Math.abs(x - 60);
    if (d < 8) h = 0.08 + (1 - d / 8) * 0.7;
    H[y * gw + x] = h;
  }
  const west = E.windMoisture(H, gw, gh, () => 1, false, 4);
  const avg = (W, x0, x1) => { let s = 0; let n = 0; for (let y = 5; y < gh - 5; y++) for (let x = x0; x < x1; x++) { s += W[y * gw + x]; n++; } return s / n; };
  assert.ok(avg(west, 40, 52) > avg(west, 68, 80) + 0.15, '偏西風：山の西（風上）は東（風下）より湿る');
  const east = E.windMoisture(H, gw, gh, () => -1, false, 4);
  assert.ok(avg(east, 68, 80) > avg(east, 40, 52) + 0.15, '東風なら、山の東が風上で湿る');
  // 世界地図の風向き：赤道〜30度と60度より極側は東から、30〜60度は西から
  assert.equal(E.worldWindDir(100, 200), -1);
  assert.equal(E.worldWindDir(55, 200), 1);
  assert.equal(E.worldWindDir(5, 200), -1);
  // 地図全体の乾き具合は変えない（陸の平均はおよそ 0.6）
  let s = 0; let n = 0; for (let i = 0; i < H.length; i++) if (H[i] > 0) { s += west[i]; n++; }
  assert.ok(Math.abs(s / n - 0.6) < 0.05);
  // 風をなしにもできる
  const B1 = E.autoBiome(H, gw, gh, 3, 'temperate', null, { wind: 'none' });
  const B2 = E.autoBiome(H, gw, gh, 3, 'temperate', null, {});
  assert.ok(B1.some((v, i) => v !== B2[i]), '風があると地面の塗り分けが変わる');
});

// ───── 地図の川：水文学・地図の作法に沿っているか ─────
/** 2本の線分が（端を除いて）交わる点。交わらなければ null */
function segHit(a, b, c, d) {
  const rx = b[0] - a[0]; const ry = b[1] - a[1]; const sx = d[0] - c[0]; const sy = d[1] - c[1];
  const den = rx * sy - ry * sx;
  if (Math.abs(den) < 1e-9) return null;
  const t = ((c[0] - a[0]) * sy - (c[1] - a[1]) * sx) / den;
  const u = ((c[0] - a[0]) * ry - (c[1] - a[1]) * rx) / den;
  return t > 1e-6 && t < 1 - 1e-6 && u > 1e-6 && u < 1 - 1e-6 ? [a[0] + rx * t, a[1] + ry * t] : null;
}

test('地図の川：海・湖へ注ぐか本流に合わさる（分かれるのは三角州だけ）・交わらない・合流は鋭い角・湖は流れ出る（乾いた土地の湖は閉じたまま）', () => {
  const E = MapEngine;
  let tribs = 0; let deltas = 0; let fedLakes = 0; let outLakes = 0;
  const angles = [];
  for (const [preset, seed, land] of [['continent', 3, 0.48], ['continent', 6, 0.48], ['lake', 2, 0.68], ['islands', 5, 0.4]]) {
    const m = E.newMap('t', { preset, size: 'l', seed, land, stamps: false });
    const { gw, gh, cell } = m;
    const n = gw * gh;
    const H = E.decodeHeights(m.height, n);
    const wet = (p) => {
      const x = Math.max(0, Math.min(gw - 1, Math.round(p[0] / cell - 0.5)));
      const y = Math.max(0, Math.min(gh - 1, Math.round(p[1] / cell - 0.5)));
      return H[y * gw + x] <= 0;
    };
    const rv = m.lines.filter((l) => l.kind === 'river' || l.kind === 'stream');
    const byId = new Map(rv.map((l) => [l.id, l]));
    rv.forEach((ln) => {
      const P = ln.points;
      const end = P[P.length - 1];
      if (ln.delta) {
        deltas++;
        assert.ok(byId.has(ln.from), '三角州の分流は本流から分かれる');
        assert.ok(wet(end), '三角州の分流は海に出る');
        return;
      }
      if (ln.into != null) {
        tribs++;
        const Q = byId.get(ln.into);
        assert.ok(Q, '支流の注ぐ先の川がある');
        // 支流の終わりは本流の線の上
        let d = Infinity;
        for (let j = 0; j + 1 < Q.points.length; j++) {
          const a = Q.points[j]; const b = Q.points[j + 1];
          const dx = b[0] - a[0]; const dy = b[1] - a[1]; const L2 = dx * dx + dy * dy;
          const f = L2 ? Math.max(0, Math.min(1, ((end[0] - a[0]) * dx + (end[1] - a[1]) * dy) / L2)) : 0;
          d = Math.min(d, Math.hypot(a[0] + dx * f - end[0], a[1] + dy * f - end[1]));
        }
        assert.ok(d < 1, `支流は本流につながる（${d.toFixed(2)}px 離れている）`);
        // 合流の角：支流の終わり 2マスの向きと、本流の下流の向き
        let L = 0; let k = P.length - 1;
        while (k > 0 && L < 2 * cell) { L += Math.hypot(P[k][0] - P[k - 1][0], P[k][1] - P[k - 1][1]); k--; }
        let bj = 0; let bd = Infinity;
        Q.points.forEach((q, j) => { const dd = Math.hypot(q[0] - end[0], q[1] - end[1]); if (dd < bd) { bd = dd; bj = j; } });
        const q0 = Q.points[Math.max(0, bj - 2)]; const q1 = Q.points[Math.min(Q.points.length - 1, bj + 2)];
        const tx = end[0] - P[k][0]; const ty = end[1] - P[k][1]; const mx = q1[0] - q0[0]; const my = q1[1] - q0[1];
        angles.push(Math.acos(Math.max(-1, Math.min(1, (tx * mx + ty * my) / ((Math.hypot(tx, ty) * Math.hypot(mx, my)) || 1)))) * 180 / Math.PI);
      } else {
        assert.ok(wet(end), `川の終わりは海か湖（${preset} ${seed}）`);
      }
      for (let i = 0; i + 1 < P.length; i++) {
        for (let j = i + 2; j + 1 < P.length; j++) assert.equal(segHit(P[i], P[i + 1], P[j], P[j + 1]), null, '川が自分自身と交わらない');
      }
      // 太さの変わり方の情報（合流の位置と流域の割合）は 0〜1
      assert.ok(Array.isArray(ln.jn));
      ln.jn.forEach(([f, a]) => assert.ok(f >= 0 && f <= 1 && a > 0 && a <= 1));
    });
    // 川どうしは交わらない（合流・分流の端の数px以内は「つながり」）
    for (let a = 0; a < rv.length; a++) {
      for (let b = a + 1; b < rv.length; b++) {
        const A = rv[a].points; const B = rv[b].points;
        const ends = [A[0], A[A.length - 1], B[0], B[B.length - 1]];
        for (let i = 0; i + 1 < A.length; i++) {
          for (let j = 0; j + 1 < B.length; j++) {
            const x = segHit(A[i], A[i + 1], B[j], B[j + 1]);
            if (x) assert.ok(Math.min(...ends.map((e) => Math.hypot(e[0] - x[0], e[1] - x[1]))) < 2.5, `川どうしが交わる（${preset} ${seed}）`);
          }
        }
      }
    }
    // 湖：川が注ぐ湖（小さな池・乾いた土地の湖を除く）は、あふれて流れ出る川を持つ。流れが輪にならない
    const B = E.decodeBiomes(m.biome, n);
    const dbg = {};
    E.autoRivers(m, H, seed, 0, { B, debug: dbg });
    const { recs, comp } = dbg;
    const outOf = new Map();
    recs.forEach((r) => { if (r.outOf != null) outOf.set(r.outOf, r); });
    const fed = new Set(recs.filter((r) => r.lake >= 0).map((r) => r.lake));
    fed.forEach((c) => {
      const cells = [];
      for (let k = 0; k < n; k++) if (comp[k] === c) cells.push(k);
      let rim = 0; let dry = 0;
      const seen = new Set();
      cells.forEach((k) => {
        const x = k % gw; const y = (k - x) / gw;
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            const nx = x + dx; const ny = y + dy;
            if (nx < 1 || ny < 1 || nx >= gw - 1 || ny >= gh - 1) continue;
            const kk = ny * gw + nx;
            if (H[kk] <= 0 || seen.has(kk)) continue;
            seen.add(kk); rim++;
            if (B[kk] === 2 || B[kk] === 6) dry++;
          }
        }
      });
      if (cells.length <= 12) return;
      if (rim && dry / rim >= 0.5) { assert.ok(!outOf.has(c), '乾いた土地の湖は閉じた湖（流れ出ない）'); return; }
      fedLakes++;
      if (outOf.has(c)) outLakes++;
      // 流れ出た先をたどっても、同じ湖に戻ってこない
      const visited = new Set();
      let cur = c;
      while (cur != null) {
        assert.ok(!visited.has(cur), '湖と川の流れが輪になっている');
        visited.add(cur);
        let r = outOf.get(cur);
        while (r && r.end === 'join') r = recs[r.joined];
        cur = r && r.end === 'lake' ? r.lake : null;
      }
    });
  }
  assert.ok(tribs >= 10, `支流が本流に合わさる（樹枝状の水系）：${tribs}`);
  assert.ok(deltas >= 1, '大きな川の河口に三角州');
  assert.ok(Math.max(...angles) <= 100, `合流の角：${angles.map(Math.round).join(',')}`);
  assert.ok(angles.filter((a) => a <= 75).length >= angles.length * 0.8, '合流の多くは鋭い角');
  assert.ok(fedLakes >= 2 && outLakes === fedLakes, `川が注ぐ湖は流れ出る：${outLakes}/${fedLakes}`);
});

test('地図の川：平らな低地ほど大きく蛇行し、急な山地ではまっすぐ（合成した谷で確かめる）', () => {
  const E = MapEngine;
  const gw = 220; const gh = 90; const cell = 4;
  const H = new Float32Array(gw * gh);
  for (let y = 0; y < gh; y++) {
    for (let x = 0; x < gw; x++) {
      let h;
      if (x < 12) h = -0.3;
      else if (x < 120) h = 0.02 + (x - 12) * 0.0009; // 平野（1マスあたり 0.0009 の傾き）
      else h = 0.117 + (x - 120) * 0.0085; // 山地（1マスあたり 0.0085）
      h += Math.abs(y - gh / 2) * 0.004; // 谷
      if (y < 2 || y > gh - 3) h = Math.max(h, 0.2);
      H[y * gw + x] = Math.min(0.95, h);
    }
  }
  let flatSum = 0; let steepSum = 0;
  for (const seed of [1, 2, 3]) {
    const lines = E.autoRivers({ gw, gh, cell }, H, seed, 1, {});
    const main = lines.find((l) => l.kind === 'river' && !l.into && !l.delta);
    assert.ok(main, '本流ができる');
    const P = main.points;
    const sinuosity = (x0, x1) => {
      let L = 0; let xa = Infinity; let xb = -Infinity;
      for (let i = 1; i < P.length; i++) {
        const a = P[i - 1]; const b = P[i];
        const mx = (a[0] + b[0]) / 2 / cell;
        if (mx < x0 || mx > x1) continue;
        L += Math.hypot(b[0] - a[0], b[1] - a[1]);
        xa = Math.min(xa, a[0], b[0]); xb = Math.max(xb, a[0], b[0]);
      }
      return L / (xb - xa);
    };
    const flat = sinuosity(20, 105); const steep = sinuosity(130, 200);
    assert.ok(flat > steep, `平野 ${flat.toFixed(3)} > 山地 ${steep.toFixed(3)}`);
    flatSum += flat; steepSum += steep;
    // 平らな海岸に出る大きな川には三角州。支流は本流に合わさる
    assert.ok(lines.some((l) => l.delta && l.from === main.id), '三角州');
    assert.ok(lines.filter((l) => l.into === main.id).length >= 1, '支流');
  }
  assert.ok(flatSum / 3 > steepSum / 3 + 0.05, `平野の蛇行度 ${(flatSum / 3).toFixed(3)}・山地 ${(steepSum / 3).toFixed(3)}`);
});

test('地図の川：川幅は流域の広さの平方根で太り、支流が合わさる所で一段広がる（湖から出る川は始めから太い）', () => {
  const E = MapEngine;
  const plain = E.riverProfile([], 0);
  assert.equal(plain(0), 0);
  assert.ok(Math.abs(plain(1) - 1) < 1e-9);
  for (let f = 0; f < 1; f += 0.05) assert.ok(plain(f + 0.05) >= plain(f), '下流ほど太い');
  // 支流が合わさる所（真ん中・流域の4割）の前後で、太さがはっきり変わる（√(流量) なので、およそ 1.4〜1.8 倍）
  const j = E.riverProfile([[0.5, 0.4]], 0, 0.02);
  assert.ok(j(0.53) > j(0.49) * 1.3, `${j(0.49).toFixed(3)} → ${j(0.53).toFixed(3)}`);
  assert.ok(Math.abs(j(1) - 1) < 1e-9);
  // 湖から流れ出る川：始まりの太さ t0
  assert.ok(Math.abs(E.riverProfile([], 0.6)(0) - 0.6) < 1e-9);
  // 地図のデータがおかしくても壊れない（数でないもの・範囲外は無視・丸める）
  const odd = E.riverProfile([[NaN, 1], 'x', [0.3, -1], null, [2, 5]], 'abc', 'q');
  [0, 0.25, 0.5, 0.99, 1].forEach((f) => { const v = odd(f); assert.ok(v >= 0 && v <= 1, String(v)); });
  // 自動でつくった川では、支流の合わさる本流が jn を持つ
  const m = MapEngine.newMap('t', { preset: 'continent', size: 'l', seed: 6, land: 0.48, stamps: false });
  const rv = m.lines.filter((l) => l.kind === 'river' || l.kind === 'stream');
  const withJn = rv.filter((l) => l.jn && l.jn.length);
  assert.ok(withJn.length >= 2);
  withJn.forEach((l) => assert.ok(rv.some((t) => t.into === l.id), '合流の位置を持つ川には、支流が注いでいる'));
});

test('地図の川：範囲を詳しい地図にしても、支流の注ぐ先・分流の元・太さの情報が切れ端に付け直される', () => {
  const E = MapEngine;
  const src = E.newMap('t', { preset: 'continent', size: 'l', seed: 6, land: 0.48, stamps: false });
  const Hs = E.decodeHeights(src.height, src.gw * src.gh);
  const Bs = E.decodeBiomes(src.biome, src.gw * src.gh);
  const W = src.gw * src.cell; const Hh = src.gh * src.cell;
  const { map: rm } = E.regionMap(src, Hs, Bs, { x0: W * 0.2, y0: Hh * 0.2, x1: W * 0.7, y1: Hh * 0.75 }, { seed: 5 });
  const ids = new Set(rm.lines.map((l) => l.id));
  const rv = rm.lines.filter((l) => l.kind === 'river' || l.kind === 'stream');
  assert.ok(rv.length >= 3);
  rv.forEach((l) => {
    if (l.into != null) assert.ok(ids.has(l.into), '支流の注ぐ先が詳しい地図にある');
    if (l.from != null) assert.ok(ids.has(l.from), '分流の元が詳しい地図にある');
    if (l.t0 != null) assert.ok(l.t0 >= 0 && l.t0 <= 1);
    (l.jn || []).forEach(([f]) => assert.ok(f >= 0 && f <= 1));
  });
  // 切れ端は、元の川のどこからどこまでか（tr）を持つ。下流側の切れ端ほど太い所から始まる
  const cut = rv.filter((l) => l.tr);
  assert.ok(cut.length >= 3, '切り出した川の切れ端');
  cut.forEach((l) => assert.ok(l.tr[0] >= 0 && l.tr[1] <= 1 && l.tr[0] < l.tr[1]));
  assert.deepEqual(E.riverRange([0.2, 0.6]), [0.2, 0.6]);
  assert.deepEqual(E.riverRange(['x', 2]), [0, 1]);
  assert.deepEqual(E.riverRange([0.7, 0.3]), [0, 1]);
  assert.deepEqual(E.riverRange(null), [0, 1]);
});

// 名所：城や砦は道・橋・峠・国境を押さえる所に、灯台は港の入口の岬に、鉱床は山脈に沿い、修道院は人里離れた山に建つ
test('地図：名所（砦・灯台・鉱山・神殿・遺跡・洞窟・塔）は、実際に建つような所に、離して置く', () => {
  require('../js/mapengine.js');
  const E = globalThis.Tsuzuri.MapEngine;
  const KIND = { fort: /砦$/, lighthouse: /岬灯台$/, mine: /鉱山$/, temple: /神殿$/, ruins: /遺跡$/, cave: /洞窟$/, tower: /の塔$/ };
  const isLm = (st) => !!(KIND[st.a] && st.name && KIND[st.a].test(st.name));
  const segD = (p, a, b) => {
    const dx = b[0] - a[0]; const dy = b[1] - a[1]; const L2 = dx * dx + dy * dy || 1;
    const t = Math.max(0, Math.min(1, ((p.x - a[0]) * dx + (p.y - a[1]) * dy) / L2));
    return Math.hypot(p.x - a[0] - dx * t, p.y - a[1] - dy * t);
  };
  const lineD = (p, lns) => lns.reduce((m, ln) => { for (let i = 1; i < ln.points.length; i++) m = Math.min(m, segD(p, ln.points[i - 1], ln.points[i])); return m; }, Infinity);
  const kinds = new Set(); let total = 0;
  const specs = [['continent', 5, 'warm', 0.42], ['continent', 9, 'dry', 0.42], ['continent', 11, 'cold', 0.42], ['continent', 24680, 'temperate', 0.48], ['islands', 202, 'cold', 0.4]];
  for (const [preset, seed, climate, land] of specs) {
    const m = E.newMap('t', { preset, size: 'l', seed, climate, land, towns: true, names: true, countries: true });
    const H = E.decodeHeights(m.height, m.gw * m.gh);
    const lm = m.stamps.filter(isLm);
    const tag = `${preset}${seed}`;
    total += lm.length;
    assert.ok(lm.length <= 7, `${tag}：大きい地図でも7か所まで（混みすぎない）`);
    const roads = m.lines.filter((l) => /^(highway|road|trail)$/.test(l.kind));
    const rivers = m.lines.filter((l) => /^(river|stream)$/.test(l.kind));
    const towns = m.stamps.filter((st) => st.name && !isLm(st));
    const ports = towns.filter((t) => t.a === 'port');
    const mts = m.stamps.filter((st) => /^(mountain|volcano)/.test(st.a));
    const names = m.labels.map((l) => l.text).concat(towns.map((t) => t.name));
    const glyphs = [];
    m.labels.forEach((lb) => E.labelGlyphs(lb).forEach(([x, y]) => glyphs.push([x, y, (lb.size || 16) * 0.5])));
    lm.forEach((p) => {
      kinds.add(p.a);
      const at = `${tag} ${p.name}`;
      assert.ok(E.sampleH(H, m.gw, m.gh, m.cell, p.x, p.y) > 0.03, at + ' は陸の上');
      assert.ok(lineD(p, rivers) >= 6, at + ' は川の上でない');
      assert.ok(lineD(p, roads) >= 5, at + ' は道の上でない');
      assert.ok(towns.every((t) => Math.hypot(t.x - p.x, t.y - p.y) >= 30), at + ' は町に重ならない');
      const base = p.name.replace(KIND[p.a], '');
      assert.ok(base.length >= 2 && !names.some((t) => t.includes(base)), at + ' は町・国・川などの名前とまぎらわしくない');
      // 絵は文字にかけない
      const box = [p.x - 12, p.y - 24, p.x + 12, p.y + 2];
      assert.ok(!glyphs.some(([gx, gy, r]) => Math.hypot(gx - Math.max(box[0], Math.min(gx, box[2])), gy - Math.max(box[1], Math.min(gy, box[3]))) < r), at + ' の絵は文字にかからない');
      if (p.a === 'fort') assert.ok(lineD(p, roads) <= 40, at + '：砦は道のそば（峠・国境・川を渡る所を押さえる）');
      if (p.a === 'lighthouse') {
        assert.ok(ports.some((q) => Math.hypot(q.x - p.x, q.y - p.y) <= 135), at + '：灯台は港の近く');
        const gx = Math.floor(p.x / m.cell); const gy = Math.floor(p.y / m.cell);
        let sea = false;
        for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) if (H[(gy + dy) * m.gw + gx + dx] <= 0) sea = true;
        assert.ok(sea, at + '：灯台は岸に');
      }
      if (p.a === 'mine') assert.ok(mts.some((q) => Math.hypot(q.x - p.x, q.y - p.y) < 80), at + '：鉱山は山すそ');
      if (/^(temple|ruins|cave|tower)$/.test(p.a)) assert.ok(towns.every((t) => Math.hypot(t.x - p.x, t.y - p.y) >= 100), at + '：人里離れた所');
    });
    for (let i = 0; i < lm.length; i++) for (let j = i + 1; j < lm.length; j++) assert.ok(Math.hypot(lm[i].x - lm[j].x, lm[i].y - lm[j].y) >= 90, `${tag}：${lm[i].name} と ${lm[j].name} は離す`);
    assert.equal(new Set(lm.map((p) => p.name.replace(KIND[p.a], ''))).size, lm.length, tag + '：同じ名前を付けない');
  }
  assert.ok(total >= 15, `いくつも置く（${total}）`);
  assert.ok(kinds.size >= 5, `いろいろな名所（${[...kinds].join('・')}）`);
  // 切れる・同じシードなら同じ所に・小さい地図は少なく
  const opts = { preset: 'continent', size: 'l', seed: 9, climate: 'dry', towns: true, names: true, countries: true };
  assert.equal(E.newMap('t', Object.assign({}, opts, { landmarks: false })).stamps.filter(isLm).length, 0, '「名所を置く」を切ると置かない');
  const pick = (m) => m.stamps.filter(isLm).map((p) => [p.a, p.x, p.y, p.name]);
  assert.deepEqual(pick(E.newMap('t', opts)), pick(E.newMap('t', opts)), '同じシードなら同じ名所');
  assert.ok(E.newMap('t', Object.assign({}, opts, { size: 's' })).stamps.filter(isLm).length <= 3, '小さい地図は3か所まで');
  assert.equal(E.newMap('t', Object.assign({}, opts, { towns: false })).stamps.filter(isLm).length, 0, '町を置かない地図には置かない');
});

// 海・湾・海峡の名前：湾は陸に囲まれた海の入り込み、海峡は二つの広い水をつなぐ細い水路（米国地名委員会 GNIS の地物の定義）
test('地図：国の地図の海・湾・海峡の名前は、水の上の、それらしい所に（海峡は狭い水路・湾は陸に囲まれた所・海は岸から離れた所）', () => {
  require('../js/mapengine.js');
  const E = globalThis.Tsuzuri.MapEngine;
  const kinds = { 海峡: 0, 湾: 0, 海: 0 };
  const specs = [['continent', 11, 'cold', 0.42], ['continent', 24680, 'temperate', 0.48], ['islands', 202, 'cold', 0.4], ['archipelago', 7, 'warm', 0.35], ['coast', 3, 'temperate', 0.5]];
  for (const [preset, seed, climate, land] of specs) {
    const m = E.newMap('t', { preset, size: 'l', seed, climate, land, towns: true, names: true, countries: true });
    const { gw, gh, cell } = m;
    const H = E.decodeHeights(m.height, gw * gh);
    const tag = `${preset}${seed}`;
    const water = m.labels.filter((l) => l.gen === 'feature' && l.style === 'sea' && /(海峡|水道|湾|海)$/.test(l.text));
    // 湖の名前（「〇〇湖」と、大きな内海の「〇〇海」）は除く：地図の縁につながる水の上の名前だけ
    const sea = new Uint8Array(gw * gh);
    const st = [];
    for (let x = 0; x < gw; x++) for (const y of [0, gh - 1]) if (H[y * gw + x] <= 0) { sea[y * gw + x] = 1; st.push(y * gw + x); }
    for (let y = 0; y < gh; y++) for (const x of [0, gw - 1]) if (H[y * gw + x] <= 0 && !sea[y * gw + x]) { sea[y * gw + x] = 1; st.push(y * gw + x); }
    while (st.length) {
      const k = st.pop(); const x = k % gw; const y = (k - x) / gw;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
        const nx = x + dx; const ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= gw || ny >= gh) continue;
        const kk = ny * gw + nx;
        if (!sea[kk] && H[kk] <= 0) { sea[kk] = 1; st.push(kk); }
      }
    }
    const isSea = (x, y) => { const gx = Math.floor(x / cell); const gy = Math.floor(y / cell); return gx >= 0 && gy >= 0 && gx < gw && gy < gh && sea[gy * gw + gx] === 1; };
    const ofSea = water.filter((l) => isSea(l.x, l.y));
    assert.ok(ofSea.length >= 1 && ofSea.length <= 4, `${tag}：海の名前は1〜4つ（${ofSea.map((l) => l.text).join('・')}）`);
    const others = m.labels.filter((l) => !ofSea.includes(l));
    const og = [];
    others.forEach((l) => E.labelGlyphs(l).forEach(([x, y]) => og.push([x, y, (l.size || 16) * 0.5])));
    const compass = m.stamps.find((s) => s.a === 'compass');
    const things = m.stamps.filter((s) => /^(ship|serpent|kraken|whale|sea-rock|whirlpool)$/.test(s.a));
    // 陸までの向きごとの距離（マス）
    const ray = (gx, gy, a, R) => { for (let t = 1; t <= R; t += 0.5) { const x = Math.round(gx + Math.cos(a) * t); const y = Math.round(gy + Math.sin(a) * t); if (x < 0 || y < 0 || x >= gw || y >= gh) return Infinity; if (H[y * gw + x] > 0) return t; } return Infinity; };
    ofSea.forEach((l) => {
      const at = `${tag} ${l.text}`;
      const kind = /(海峡|水道)$/.test(l.text) ? '海峡' : /湾$/.test(l.text) ? '湾' : '海';
      kinds[kind]++;
      const pts = E.labelGlyphs(l);
      const r = l.size * 0.5;
      assert.ok(pts.every(([x, y]) => isSea(x, y) && isSea(x - r, y) && isSea(x + r, y) && isSea(x, y - r) && isSea(x, y + r)), at + '：字はどれも海の上（岸にかからない）');
      assert.ok(pts.every(([x, y]) => x > 20 && y > 50 && x < gw * cell - 20 && y < gh * cell - 20), at + '：地図の縁・題名の帯にかからない');
      assert.ok(!pts.some(([x, y]) => og.some(([qx, qy, qr]) => Math.hypot(qx - x, qy - y) < qr + r)), at + '：ほかの文字と重ならない');
      assert.ok(!compass || pts.every(([x, y]) => Math.hypot(x - compass.x, y - compass.y) > 40 * (compass.s || 1)), at + '：方位記号にかからない');
      assert.ok(!things.some((s) => pts.some(([x, y]) => Math.hypot(x - s.x, y - s.y + 6) < 16)), at + '：船や海の生き物にかからない');
      const gx = Math.floor(l.x / cell); const gy = Math.floor(l.y / cell);
      const D = Array.from({ length: 16 }, (_, j) => ray(gx, gy, j * Math.PI / 8, Math.round(Math.min(gw, gh) * 0.25)));
      if (kind === '海峡') {
        // 狭い水路：向かい合う両側の近くに陸がある
        const near = Math.min(...D);
        assert.ok(near <= 14, `${at}：水路は狭い（いちばん近い岸まで ${near}マス）`);
        assert.ok(D.some((d, j) => d <= near * 3 + 6 && D[(j + 8) % 16] <= near * 3 + 6), at + '：向かい合う両岸がある');
      } else if (kind === '湾') {
        assert.ok(D.filter((d) => d < Infinity).length >= 9, `${at}：湾は陸に囲まれている（${D.filter((d) => d < Infinity).length}/16 の向きに陸）`);
      } else {
        assert.ok(Math.min(...D) >= 8, `${at}：開けた海は岸から離れている`);
      }
    });
    assert.equal(new Set(water.map((l) => l.text)).size, water.length, tag + '：同じ名前を付けない');
  }
  assert.ok(kinds['海峡'] >= 2 && kinds['湾'] >= 3 && kinds['海'] >= 2, `海峡・湾・海がそれぞれ付く（${JSON.stringify(kinds)}）`);
  const o = { preset: 'islands', size: 'l', seed: 202, climate: 'cold', land: 0.4, towns: true, names: true, countries: true };
  const pick = (m) => m.labels.filter((l) => /(海峡|水道|湾|海)$/.test(l.text)).map((l) => [l.text, l.x, l.y, l.rotation, l.vertical]);
  assert.deepEqual(pick(E.newMap('t', o)), pick(E.newMap('t', o)), '同じシードなら同じ所に同じ名前');
});

// 世界地図の湾・海峡（参考図1の "Barton Gulf" や "Sauverd Pass" のように）。開けた海は世界地図の「〇〇海／〇〇洋」が名前を持つ
test('地図：世界地図にも湾・海峡（水道）の名前を、海の上の、極の氷にかからない所に付ける', () => {
  require('../js/mapengine.js');
  const E = globalThis.Tsuzuri.MapEngine;
  const kinds = { 海峡: 0, 水道: 0, 湾: 0 };
  const runs = [[777], [22], [4242], [9], [3], [22, { tempC: -10, water: 'sea' }]];
  for (const [seed, planet] of runs) {
    const m = E.newMap('w', { preset: 'world', size: 'w', seed, land: 0.34, names: true, countries: true, towns: true, planet });
    const { gw, gh, cell } = m;
    const H = E.decodeHeights(m.height, gw * gh);
    const tag = `世界${seed}${planet ? '（寒い星）' : ''}`;
    const Hp = gh * cell;
    // 地図の縁につながる海
    const sea = new Uint8Array(gw * gh);
    const st = [];
    for (let x = 0; x < gw; x++) for (const y of [0, gh - 1]) if (H[y * gw + x] <= 0 && !sea[y * gw + x]) { sea[y * gw + x] = 1; st.push(y * gw + x); }
    for (let y = 0; y < gh; y++) for (const x of [0, gw - 1]) if (H[y * gw + x] <= 0 && !sea[y * gw + x]) { sea[y * gw + x] = 1; st.push(y * gw + x); }
    while (st.length) {
      const k = st.pop(); const x = k % gw; const y = (k - x) / gw;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
        const nx = x + dx; const ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= gw || ny >= gh) continue;
        const kk = ny * gw + nx;
        if (!sea[kk] && H[kk] <= 0) { sea[kk] = 1; st.push(kk); }
      }
    }
    const isSea = (x, y) => { const gx = Math.floor(x / cell); const gy = Math.floor(y / cell); return gx >= 0 && gy >= 0 && gx < gw && gy < gh && sea[gy * gw + gx] === 1; };
    const iceLat = (m.style.iceEdge > 0 ? m.style.iceEdge : 0.86) - 0.1;
    if (planet) assert.ok(m.style.iceEdge < 0.7, tag + '：寒い星は氷が広い');
    const gs = m.labels.filter((l) => l.gen === 'feature' && /(湾|海峡|水道)$/.test(l.text));
    assert.ok(gs.length <= 4, `${tag}：湾・海峡は4つまで（${gs.map((l) => l.text).join('・')}）`);
    // 開けた海には付けない（世界地図の海・洋の名前がある）。「〇〇海」は内海（湖）だけ
    assert.ok(!m.labels.some((l) => l.gen === 'feature' && /海$/.test(l.text) && isSea(l.x, l.y)), tag + '：開けた海に「〇〇海」を足さない');
    const others = m.labels.filter((l) => !gs.includes(l));
    const og = [];
    others.forEach((l) => E.labelGlyphs(l).forEach(([x, y]) => og.push([x, y, (l.size || 16) * 0.5])));
    const ray = (gx, gy, a, R) => { for (let t = 1; t <= R; t += 0.5) { const x = Math.round(gx + Math.cos(a) * t); const y = Math.round(gy + Math.sin(a) * t); if (x < 0 || y < 0 || x >= gw || y >= gh) return Infinity; if (H[y * gw + x] > 0) return t; } return Infinity; };
    gs.forEach((l) => {
      const at = `${tag} ${l.text}`;
      const kind = /海峡$/.test(l.text) ? '海峡' : /水道$/.test(l.text) ? '水道' : '湾';
      kinds[kind]++;
      const pts = E.labelGlyphs(l);
      const r = l.size * 0.5;
      assert.ok(pts.every(([x, y]) => isSea(x, y) && isSea(x - r, y) && isSea(x + r, y) && isSea(x, y - r) && isSea(x, y + r)), at + '：字はどれも海の上');
      assert.ok(pts.every(([, y]) => Math.abs(y / Hp - 0.5) * 2 < iceLat), at + '：極の氷にかからない');
      assert.ok(!pts.some(([x, y]) => og.some(([qx, qy, qr]) => Math.hypot(qx - x, qy - y) < qr + r)), at + '：ほかの文字と重ならない');
      const gx = Math.floor(l.x / cell); const gy = Math.floor(l.y / cell);
      const D = Array.from({ length: 16 }, (_, j) => ray(gx, gy, j * Math.PI / 8, Math.round(Math.min(gw, gh) * 0.25)));
      if (kind === '湾') {
        assert.ok(D.filter((d) => d < Infinity).length >= 9, `${at}：湾は陸に囲まれている（${D.filter((d) => d < Infinity).length}/16）`);
      } else {
        const near = Math.min(...D);
        assert.ok(near <= 16, `${at}：水路は狭い（いちばん近い岸まで ${near}マス）`);
        assert.ok(D.some((d, j) => d <= near * 3 + 6 && D[(j + 8) % 16] <= near * 3 + 6), at + '：向かい合う両岸がある');
      }
    });
    assert.equal(new Set(gs.map((l) => l.text.replace(/(湾|海峡|水道)$/, ''))).size, gs.length, tag + '：同じ名前を付けない');
  }
  assert.ok(kinds['湾'] >= 4, `世界地図に湾が付く（${JSON.stringify(kinds)}）`);
  assert.ok(kinds['海峡'] + kinds['水道'] >= 1, `世界地図に海峡・水道が付く（${JSON.stringify(kinds)}）`);
  const o = { preset: 'world', size: 'w', seed: 22, land: 0.34, names: true, countries: true, towns: true };
  const pick = (m) => m.labels.filter((l) => /(湾|海峡|水道)$/.test(l.text)).map((l) => [l.text, l.x, l.y, l.rotation, l.vertical]);
  assert.deepEqual(pick(E.newMap('w', o)), pick(E.newMap('w', o)), '同じシードなら同じ所に同じ名前');
});

test('世界地図から切り出した地図：経緯の範囲・真ん中の緯度で縮尺の正しい正距円筒図法・経緯線・球の上の距離', () => {
  const E = MapEngine;
  const w = E.newMap('w', { preset: 'world', size: 'w', seed: 777, land: 0.34, names: true, countries: true });
  const n = w.gw * w.gh;
  const Hs = E.decodeHeights(w.height, n);
  const Bs = E.decodeBiomes(w.biome, n);
  const W = w.gw * w.cell; const Hh = w.gh * w.cell;
  const lonOf = (x) => x / W * 360 - 180;
  const latOf = (y) => 90 - y / Hh * 180;
  const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg}：${a} ≈ ${b}`);
  // 線を出していない世界地図から切り出した地図にも、線は出さない
  const cut = E.regionMap(w, Hs, Bs, { x0: 700, y0: 70, x1: 1100, y1: 230 }, { seed: 3 }).map;
  assert.equal(cut.style.grid, 'none');
  // 星全体の地図かどうかは、線を出しているかどうかで変わらない。前に「経緯線（世界地図）」を選んだ、切り出した地図も、星全体とは見ない
  assert.ok(E.isWorld(w) && !E.isWorld(cut)); cut.style.grid = 'latlon'; assert.ok(!E.isWorld(cut) && !E.mapGeo(cut).whole);
  w.style.grid = 'latlon';
  // 世界地図そのものは星全体
  const gw0 = E.mapGeo(w);
  assert.deepEqual([gw0.lon0, gw0.lat0, gw0.lon1, gw0.lat1, gw0.whole], [-180, 90, 180, -90, true]);
  // 高緯度（北緯60°あたり）の横長の範囲
  const rect = { x0: 700, y0: 70, x1: 1100, y1: 230 };
  const { map: m, zoom } = E.regionMap(w, Hs, Bs, rect, { seed: 3 });
  const g = m.region.geo;
  assert.ok(g, '経緯の範囲を持つ');
  near(g.lon0, lonOf(rect.x0), 1e-3, '西の端の経度');
  near(g.lon1, lonOf(rect.x1), 1e-3, '東の端の経度');
  near(g.lat0, latOf(rect.y0), 1e-3, '北の端の緯度');
  near(g.lat1, latOf(rect.y1), 0.5, '南の端の緯度（マス数の丸めの分だけずれる）');
  near(g.ts, latOf((rect.y0 + rect.y1) / 2), 1e-3, '縮尺の正しい緯度＝範囲の真ん中');
  assert.equal(m.style.grid, 'geo', '世界地図の経緯線は、切り出した地図では度数つきの経緯線に');
  assert.equal(m.style.world, false);
  // 東西は cos φ で縮む（引き伸ばされたまま拡大しない）：地図の縦横比＝東西の実際の長さ：南北の長さ
  const c = Math.cos(g.ts * Math.PI / 180);
  near(m.gw / m.gh, ((rect.x1 - rect.x0) * c) / (rect.y1 - rect.y0), 0.02, '縦横比');
  near(m.style.kmPerCell, w.style.kmPerCell / zoom, 0.01, '縮尺（南北）');
  // 真ん中の緯度では、地図の上の長さ（1マス＝kmPerCell）が、東西も南北も球の上の距離と合う
  const R = E.geoRadius(m, E.mapGeo(m));
  near(R, w.style.kmPerCell * w.gw / (2 * Math.PI), R * 0.002, '星の半径は世界地図と同じ');
  const mid = [m.gw * m.cell / 2, m.gh * m.cell / 2];
  const flat = (dx, dy) => Math.hypot(dx, dy) / m.cell * m.style.kmPerCell;
  // （真ん中をはさむ2点。真ん中から南北へ離れるほど東西の縮尺は cos φ / cos φts だけずれる）
  const sphere = (dx, dy) => E.greatCircleKm(R, E.geoAt(m, g, mid[0] - dx / 2, mid[1] - dy / 2), E.geoAt(m, g, mid[0] + dx / 2, mid[1] + dy / 2));
  [[160, 0], [0, 160], [110, 110]].forEach(([dx, dy]) => near(flat(dx, dy), sphere(dx, dy), sphere(dx, dy) * 0.01, `真ん中の${dx}・${dy}`));
  // 以前の切り出し方（東西を縮めない）なら、東西の長さは1/cos φ 倍に見えていた
  assert.ok(sphere(160, 0) / flat(160, 0) > 0.98 && 1 / c > 1.8, '北緯60°では東西が約2倍に伸びていた');
  // 同じ2点の距離は、世界地図で測っても切り出した地図で測っても同じ（球の上の距離）
  const pA = [m.gw * m.cell * 0.15, m.gh * m.cell * 0.2]; const pB = [m.gw * m.cell * 0.85, m.gh * m.cell * 0.8];
  const toW = (p) => { const [lo, la] = E.geoAt(m, g, p[0], p[1]); return [(lo + 180) / 360 * W, (90 - la) / 180 * Hh]; };
  const dRegion = E.greatCircleKm(R, E.geoAt(m, g, pA[0], pA[1]), E.geoAt(m, g, pB[0], pB[1]));
  const dWorld = E.greatCircleKm(E.geoRadius(w, gw0), E.geoAt(w, gw0, ...toW(pA)), E.geoAt(w, gw0, ...toW(pB)));
  near(dRegion, dWorld, dWorld * 0.005, '世界地図と同じ距離');
  // 世界地図の国名・首都は、東西を縮めた位置に引き継ぐ（地図の外に出ない）
  m.labels.forEach((l) => assert.ok(l.x > 0 && l.x < m.gw * m.cell && l.y > 0 && l.y < m.gh * m.cell));
  m.stamps.forEach((s) => assert.ok(s.x >= -1 && s.x <= m.gw * m.cell + 1 && s.y >= -1 && s.y <= m.gh * m.cell + 1));
  // 切り出した地図をさらに切り出す：経緯は親の地図から求め、縮尺の正しい緯度はその範囲の真ん中に取り直す
  const n2 = m.gw * m.gh;
  const W2 = m.gw * m.cell; const H2 = m.gh * m.cell;
  const r2 = { x0: W2 * 0.5, y0: H2 * 0.05, x1: W2 * 0.95, y1: H2 * 0.4 };
  const { map: m2 } = E.regionMap(m, E.decodeHeights(m.height, n2), E.decodeBiomes(m.biome, n2), r2, { seed: 4 });
  const g2 = m2.region.geo;
  const [lonA, latA] = E.geoAt(m, g, r2.x0, r2.y0);
  const [lonB, latB] = E.geoAt(m, g, r2.x1, (r2.y0 + r2.y1) / 2);
  near(g2.lon0, lonA, 1e-3, '孫の地図の西の端'); near(g2.lat0, latA, 1e-3, '孫の地図の北の端'); near(g2.lon1, lonB, 1e-3, '孫の地図の東の端');
  near(g2.ts, latB, 1e-3, '孫の地図の縮尺の正しい緯度');
  assert.equal(m2.style.grid, 'geo');
  // 線の形：まっすぐで、きりのよい度数の所。地図の縁ぎりぎりには引かない
  const lines = E.graticule(m, g); const mW = m.gw * m.cell; const mH = m.gh * m.cell;
  assert.ok(lines.lines.length >= 6 && !lines.bent);
  lines.lines.forEach((l) => {
    assert.equal(l.runs.length, 1); const [[a, b], [c2, d]] = l.runs[0]; const [lo, la] = E.geoAt(m, g, a, b);
    if (l.axis === 'lat') { assert.deepEqual([a, c2], [0, mW]); assert.equal(b, d); near(la, l.v, 1e-6, '緯度'); assert.ok(b > 3 && b < mH - 3); } else { assert.deepEqual([b, d], [0, mH]); assert.equal(a, c2); near(lo, l.v, 1e-6, '経度'); assert.ok(a > 3 && a < mW - 3); }
  });
  assert.deepEqual(lines.marks.map((l) => l.v), [66.56], '北緯60°あたりの地図に入るのは、北極圏の線だけ');
  near(m2.gw / m2.gh, ((g2.lon1 - g2.lon0) * Math.cos(g2.ts * Math.PI / 180)) / (g2.lat0 - g2.lat1), 0.02, '孫の地図の縦横比');
  near(E.geoRadius(m2, E.mapGeo(m2)), R, R * 0.003, '孫の地図も同じ星の大きさ');
  // 経緯線の間隔と度数の書き方
  assert.equal(E.geoStep({ lon0: 0, lon1: 60, lat0: 50, lat1: 20 }), 10);
  assert.equal(E.geoStep({ lon0: 0, lon1: 3, lat0: 40, lat1: 38 }), 0.5);
  assert.equal(E.geoStep({ lon0: -180, lon1: 180, lat0: 90, lat1: -90 }), 30);
  assert.deepEqual(['40°30′N', '23°15′S', '0°', '135°E', '120°W', '180°', '170°W'],
    [E.fmtGeo(40.5, 'lat'), E.fmtGeo(-23.25, 'lat'), E.fmtGeo(0, 'lat'), E.fmtGeo(135, 'lon'), E.fmtGeo(-120, 'lon'), E.fmtGeo(180, 'lon'), E.fmtGeo(190, 'lon')]);
  // 世界地図でない地図から切り出した地図は、経緯を持たず、今までどおり東西・南北を同じ倍率で拡大する
  const r = E.newMap('r', { preset: 'continent', size: 'l', seed: 6, land: 0.48, stamps: false });
  const nr = r.gw * r.gh;
  const rr = { x0: 300, y0: 200, x1: 900, y1: 600 };
  const { map: mr, zoom: zr } = E.regionMap(r, E.decodeHeights(r.height, nr), E.decodeBiomes(r.biome, nr), rr, { seed: 2 });
  assert.equal(mr.region.geo, undefined);
  assert.equal(E.mapGeo(mr), null);
  near(zr, mr.gw / ((rr.x1 - rr.x0) / r.cell), 1e-9, '倍率');
  near(mr.gw / mr.gh, (rr.x1 - rr.x0) / (rr.y1 - rr.y0), 0.01, '縦横比はそのまま');
});

test('詳しい地図：縦に細長い範囲も欠けずに写し、以前に切り出した地図の経緯も元の世界地図から求められる', () => {
  const E = MapEngine;
  const w = E.newMap('w', { preset: 'world', size: 'w', seed: 22, land: 0.34 });
  const n = w.gw * w.gh;
  const Hs = E.decodeHeights(w.height, n);
  const Bs = E.decodeBiomes(w.biome, n);
  const W = w.gw * w.cell; const Hh = w.gh * w.cell;
  // 細長い範囲（横が80マスに足りない）：南北を範囲に合わせ、東西は範囲の両側を広めに写す
  const rect = { x0: 800, y0: 100, x1: 860, y1: 400 };
  const { map: m } = E.regionMap(w, Hs, Bs, rect, { seed: 1 });
  const g = m.region.geo;
  assert.ok(m.gw >= 80 && m.gh === 300);
  const lonOf = (x) => x / W * 360 - 180;
  const latOf = (y) => 90 - y / Hh * 180;
  assert.ok(g.lat0 >= latOf(rect.y0) - 1e-3 && g.lat1 <= latOf(rect.y1) + 0.5, `南北を写す（${g.lat0}〜${g.lat1}）`);
  assert.ok(g.lon0 <= lonOf(rect.x0) + 1e-3 && g.lon1 >= lonOf(rect.x1) - 1e-3, `東西も欠けない（${g.lon0}〜${g.lon1}）`);
  assert.ok(Math.abs((g.lon0 + g.lon1) / 2 - lonOf((rect.x0 + rect.x1) / 2)) < 0.01, '範囲が真ん中');
  // 以前の切り出し（経緯なし・東西南北を同じ倍率）：元の世界地図と範囲から経緯を求める
  const old = { gw: 300, gh: 150, cell: 4, style: { kmPerCell: 10 }, region: { from: w.id, rect: { x0: 420, y0: 210, x1: 840, y1: 420 }, zoom: 2.86 } };
  const lg = E.legacyRegionGeo(old, w);
  assert.deepEqual([lg.lon0, lg.lat0, lg.lon1, lg.ts], [-90, 45, 0, 0]);
  assert.ok(Math.abs(lg.lat1 - (90 - (210 + 150 * 4 / (300 / 105)) / Hh * 180)) < 1e-3);
  assert.equal(E.legacyRegionGeo(old, E.newMap('r', { preset: 'continent', size: 's', seed: 1, stamps: false })), null, '元の地図が世界地図でなければ求めない');
  old.region.geo = lg;
  assert.ok(E.mapGeo(old) && !E.mapGeo(old).whole);
});

test('パスワードで暗号化（PBKDF2＋AES-GCM）：開ける・違うパスワードや書き換えでは開かない', async () => {
  require('../js/secure.js');
  const S = globalThis.Tsuzuri.Secure;
  const text = '　王都の朝は、鐘の音で始まる。'.repeat(200);
  const box = await S.seal(text, 'correct horse battery staple', 'backup');
  assert.equal(box.format, 'tsuzuri-enc');
  assert.equal(box.kdf.iter, 600000);
  assert.equal(box.zip, 'gzip');
  assert.ok(!JSON.stringify(box).includes('王都'));
  assert.equal(await S.open(box, 'correct horse battery staple', 'backup'), text);
  // 同じ文でも、塩と IV が毎回違うので、暗号文も毎回違う
  const box2 = await S.seal(text, 'correct horse battery staple', 'backup');
  assert.notEqual(box2.data, box.data);
  assert.notEqual(box2.kdf.salt, box.kdf.salt);
  await assert.rejects(S.open(box, 'correct horse battery stapler', 'backup'), (e) => e.code === 'WRONG_PASSWORD');
  await assert.rejects(S.open(box, 'correct horse battery staple', 'apikey'), (e) => e.code === 'BAD_FORMAT');
  const t = JSON.parse(JSON.stringify(box));
  t.data = (t.data[5] === 'A' ? t.data.slice(0, 5) + 'B' : t.data.slice(0, 5) + 'A') + t.data.slice(6);
  await assert.rejects(S.open(t, 'correct horse battery staple', 'backup'), (e) => e.code === 'WRONG_PASSWORD');
  const z = JSON.parse(JSON.stringify(box));
  z.zip = '';
  await assert.rejects(S.open(z, 'correct horse battery staple', 'backup'), (e) => e.code === 'WRONG_PASSWORD');
  const big = JSON.parse(JSON.stringify(box));
  big.kdf.iter = 1e9;
  await assert.rejects(S.open(big, 'x', 'backup'), (e) => e.code === 'BAD_FORMAT');
  // 全角で打った英数字も同じパスワード
  const k = await S.seal('k', 'Ｍｏｒｎｉｎｇ ｔｅａ ｗｉｔｈ ｌｅｍｏｎ', 'apikey');
  assert.equal(await S.open(k, 'Morning tea with lemon', 'apikey'), 'k');
  // 鍵を作っておいて何度も使う（自動バックアップ）
  const mk = await S.makeKey('dareka no himitsu no kotoba');
  const b1 = await S.seal('一', mk, 'backup');
  const b2 = await S.seal('二', mk, 'backup');
  assert.equal(b1.kdf.salt, b2.kdf.salt);
  assert.notEqual(b1.cipher.iv, b2.cipher.iv);
  assert.equal(await S.open(b2, 'dareka no himitsu no kotoba', 'backup'), '二');
});

test('パスワードの決まり（8文字以上・15文字より短いと知らせる・よく使われるものは断る・文字の種類は問わない）', () => {
  require('../js/vendor/common-passwords.js');
  require('../js/secure.js');
  const S = globalThis.Tsuzuri.Secure;
  const ok = (p) => S.checkPassword(p).ok;
  assert.equal(S.MIN_LEN, 8);
  assert.equal(S.GOOD_LEN, 15);
  ['', 'short', 'abcdxyz', 'password1234567', 'Password!!!!!!!2', 'passwordpassword', '1234567890123456', 'qwertyuiopasdfgh', 'aaaaaaaaaaaaaaaa', 'abababababababab', 'tsuzuri20241234!'].forEach((p) => assert.ok(!ok(p), p));
  assert.match(S.checkPassword('abcdxyz').msg, /あと1文字（8文字以上/);
  // 同梱の一覧（よく使われる順）にあるもの・それに数字や記号を足しただけのもの・文字を置き換えただけのもの・全角で打ったもの
  ['password', 'iloveyou', 'trustno1', 'michelle', 'baseball1', 'letmein123', 'p@ssw0rd', 'P@55w0rd!', '1loveyou', 'Michelle2024', 'dragon2024', 'Dr@gon99', 'hello2024', 'sakura2024', 'ｐａｓｓｗｏｒｄ１'].forEach((p) => {
    const r = S.checkPassword(p);
    assert.ok(!r.ok && /よく使われる/.test(r.msg), p + ' → ' + r.msg);
  });
  // 15文字以上：ふつうに使える
  ['correct horse battery staple', 'kumo no ue de odoru 7', 'きょうはあめがふるのでかさをもっていく', 'tsukiyo-no-kaze'].forEach((p) => {
    const r = S.checkPassword(p);
    assert.ok(r.ok && !r.weak, p);
  });
  // 8〜14文字：使えるが、「15文字より短いと当てられやすい」と知らせる
  ['kumonoue7', 'あめのひのほんや', 'orange-cat-42', 'Xk7#mQ2v'].forEach((p) => {
    const r = S.checkPassword(p);
    assert.ok(r.ok && r.weak && /15文字より短いと当てられやすく/.test(r.msg), p + ' → ' + r.msg);
  });
  assert.ok(!S.checkPassword('sk-ant-api03-abcdefghijklmnop', { secret: 'sk-ant-api03-abcdefghijklmnop' }).ok, 'APIキーそのものは不可');
  // 一覧：8文字以上のもの1万個（決まりに合う上位3000個以上：OWASP ASVS 5.0 の 6.2.4）と、4〜7文字の英字だけの語1000個。小文字・重なりなし
  const C = globalThis.Tsuzuri.CommonPasswords;
  const long = C.long.split('\n');
  const short = C.short.split('\n');
  assert.equal(long.length, 10000);
  assert.equal(short.length, 1000);
  assert.equal(new Set(long).size, long.length);
  assert.ok(long.every((s) => [...s].length >= 8 && s === s.toLowerCase() && !/\s/.test(s)));
  assert.ok(short.every((s) => /^[a-z]{4,7}$/.test(s)));
  assert.ok(Object.isFrozen(C));
});

test('AIのAPIキーの形（管理用・ログイン用は断る、見えない文字は取る）', () => {
  require('../js/secure.js');
  const S = globalThis.Tsuzuri.Secure;
  const k = 'sk-ant-api03-' + 'Ab9_'.repeat(22) + 'XyZ1';
  const r = S.checkApiKey('  ' + k + '​\n');
  assert.ok(r.ok && r.key === k && !r.warn);
  assert.equal(S.maskKey(k), 'sk-ant-api03-…XyZ1');
  assert.ok(!S.checkApiKey('sk-ant-admin01-' + 'a'.repeat(90)).ok);
  assert.ok(!S.checkApiKey('sk-ant-sid01-' + 'a'.repeat(90)).ok);
  assert.ok(!S.checkApiKey('sk-ant-oat01-' + 'a'.repeat(90)).ok);
  assert.ok(!S.checkApiKey('sk-proj-' + 'a'.repeat(90)).ok);
  assert.ok(!S.checkApiKey('sk-ant-api03-abc').ok, '短すぎる');
  assert.ok(S.checkApiKey('sk-ant-zzz01-' + 'a'.repeat(90)).warn, '見慣れない形は注意だけ');
});

// ───── 作品の採点（面白さ・奇抜さ・売れるか） ─────
require('../js/scoring-works.js');
require('../js/scoring-voices.js');
require('../js/scoring.js');
const SC = globalThis.Tsuzuri.Scoring;
const TROPE_TEXT = [
  '　目が覚めると、知らない天井だった。俺の名前は佐藤太郎、普通の高校生だったはずなのだが、どうやら帰り道にトラックに轢かれて死んでしまったらしく、気がついたらこの異世界に転生していたということになるらしいのであるが、よくわからないのでステータスオープンと唱えてみることにしたのである。',
  '「ステータスオープン」',
  '　するとステータス画面が出てきて、スキルの欄にはチートとしか言いようのない最強のスキルが並んでいて、これなら無双できるのではないかと俺は思ったのであり、実際に試してみることにしたのだった。',
  '　俺は森の中を歩いていると魔物が出てきたので魔法を使って倒したところレベルアップしてレベルが上がったのでさらに強くなった俺は最強なのでどんな魔物でも倒すことができるので無双することにした。',
  '　村の娘のエルフと王女がなぜか俺のことを好きになりハーレム状態になったが、俺は元のパーティーから追放された過去があるので、追放した奴らにざまぁしてやろうと考えていたのである。',
].join('\n');
const CRAFT_TEXT = [
  '　祖父の工房には、止まった時計しか置いていない。',
  '　壁にも棚にも、針を止めた時計が百二十個。どれも祖父が修理を引き受けて、持ち主が取りに来なかったものだ。',
  '　その朝、私は工房の鍵を開けて、息を呑んだ。',
  '　音がする。コチ、コチ、と乾いた音が重なって、薄暗い部屋を満たしている。祖父の葬儀から、三日目の朝だった。',
  '「……誰か、いるの？」',
  '　返事はない。油の匂いと、古い木の匂い。窓から差し込む光の中で、埃がゆっくりと回っている。',
  '「これ、直してもらえますか」と、戸口に立った少年が言った。「母さんの形見なんです。ぼくには、これしかないから」',
  '「ごめんね。わたしには直せないの。でも、見せてくれる？」',
  '　少年の時計は、逆さまに回っていた。針が、左へ進んでいる。私の指先が冷たくなった。',
  '　柱時計が鳴った。三時十七分。祖父が息を引き取った時刻まで、あと二日。',
  '　時計たちは、そこへ向かって戻っているのだと、私は気づいた。',
].join('\n');
const scoreProject = (body, extra, n = 1) => {
  const chapters = [];
  for (let i = 0; i < n; i++) chapters.push({ id: 'c' + i, title: '第' + (i + 1) + '話', body });
  return SC.score(Object.assign({ title: '逆さ時計の工房', synopsis: '', chapters, entries: [], rules: {} }, extra || {}));
};

test('採点：基準にした人気作は500作以上（ライトノベルと様々な題材）で、出典がそろっている', () => {
  const W = SC.WORKS;
  assert.ok(W.length >= 500, String(W.length));
  const ids = new Set();
  const titles = new Set();
  const GOOD = new Set(['opening', 'tempo', 'read', 'vivid', 'hooks', 'chara', 'concept', 'world', 'trope', 'expr', 'struct', 'hook', 'demand', 'sweet']);
  W.forEach((w) => {
    assert.ok(w.id && !ids.has(w.id), w.id);
    ids.add(w.id);
    assert.ok(!titles.has(w.title), w.title);
    titles.add(w.title);
    assert.ok(w.title && w.author && w.year >= 1990 && w.year <= 2026 && w.label, w.id);
    assert.ok(w.kind === 'general' || w.kind === 'light', w.id);
    assert.ok(w.hook && w.why && w.facts, w.id);
    assert.ok(w.tags.length >= 1 && w.tags.every((t) => SC.TAGS[t]), w.id);
    assert.ok(w.src.length >= 1 && w.src.every((x) => x.t && /^https:\/\/[^\s]+$/.test(x.u)), w.id);
    assert.ok(Array.isArray(w.good) && w.good.length >= 1 && w.good.every((g) => GOOD.has(g)), w.id + ' good');
  });
  assert.equal(W.filter((w) => w.anchor).length, 27, '物差しの作品（はじめの27作）');
  assert.ok(W.filter((w) => w.kind === 'light').length >= 200, 'ライトノベル・Web 発');
  assert.ok(W.filter((w) => w.kind === 'general').length >= 300, '一般文芸');
  // 作品が増えても、同じ著者の同じ作品が二重に入っていないこと（題名だけでなく、著者と年でも見る）
  const seen = new Set();
  W.forEach((w) => {
    const key = `${w.author}／${w.title}`;
    assert.ok(!seen.has(key), `同じ作品が2つある：${key}`);
    seen.add(key);
  });
  // 少なかった題材も、それぞれ9作以上にした（2027-01-02 に420作を足したとき）
  ['game', 'court', 'nation', 'deathgame', 'loop', 'ability', 'crime', 'food', 'medical', 'sports', 'isekai', 'horror'].forEach((t) => {
    assert.ok(W.filter((w) => w.tags.includes(t)).length >= 9, `${t}：${W.filter((w) => w.tags.includes(t)).length}作`);
  });
  // 様々な題材：どの題材にも作品がある（スポーツ・医療・犯罪・ホラー・SF・歴史なども）
  ['sports', 'medical', 'crime', 'horror', 'sf', 'history', 'mystery', 'romance', 'fantasy', 'isekai', 'music', 'war', 'school', 'family', 'society', 'work'].forEach((t) => {
    assert.ok(W.filter((w) => w.tags.includes(t)).length >= 3, t);
  });
});

test('採点：人気作の読者の感想（要旨）は、ほめる声と批判的な声を、感想ページの出典つきで（感想を読めた作品に）', () => {
  const V = globalThis.Tsuzuri.ScoringVoices;
  const ids = new Set(SC.WORKS.map((w) => w.id));
  Object.keys(V.VOICES).forEach((id) => assert.ok(ids.has(id), '感想の ' + id + ' は基準の作品'));
  Object.keys(V.FACTS).forEach((id) => assert.ok(ids.has(id), '追加の事実の ' + id + ' は基準の作品'));
  let praise = 0;
  let critique = 0;
  let voiced = 0;
  SC.WORKS.forEach((w) => {
    const v = w.voices;
    // 感想ページを読めなかった作品（あとから足した作品）は、受賞などの事実と出典だけ
    if (!v) {
      assert.ok(w.facts && w.src.length >= 1, w.id + ' は感想がなくても、事実と出典がある');
      return;
    }
    voiced++;
    assert.ok(v.pages.length >= 1 && v.pages.every((x) => x.t && /^https:\/\/(bookmeter\.com|booklog\.jp)\/[^\s]+$/.test(x.u)), w.id + ' の感想ページ（読書メーター・ブクログ）');
    if (v.none) assert.ok(typeof v.none === 'string' && v.none.length >= 10, w.id + ' の読み取れなかった理由');
    else assert.ok(v.praise.length >= 2 && v.critique.length >= 1, w.id + ' は、ほめる声2つ以上・批判的な声1つ以上');
    [...v.praise, ...v.critique].forEach((x) => {
      assert.ok(typeof x === 'string' && x.length >= 8 && x.length <= 120, w.id + '：' + x);
      assert.ok(!/https?:|@|＠/.test(x), w.id + '：URL や読者の名前（@）は書かない');
    });
    praise += v.praise.length;
    critique += v.critique.length;
  });
  assert.ok(praise >= 400 && critique >= 250, `ほめる声${praise}・批判的な声${critique}`);
  assert.ok(voiced >= 134, `感想を読めた作品は134作以上（いまは${voiced}作）`);
  assert.ok(SC.WORKS.filter((w) => w.voices && w.voices.none).length <= 2, '読み取れなかった作品は少ない');
});

test('採点：売れた理由の追加の事実は、1つずつ読んだページを出典に、種類（受賞・順位・部数・映像化など）つき', () => {
  const F = globalThis.Tsuzuri.ScoringVoices.FACTS;
  let n = 0;
  Object.entries(F).forEach(([id, list]) => {
    assert.ok(Array.isArray(list) && list.length >= 1, id);
    list.forEach((x) => {
      n++;
      assert.ok(typeof x.t === 'string' && x.t.length >= 4 && x.t.length <= 120, id + '：' + x.t);
      assert.ok(x.k === undefined || ['award', 'rank', 'sales'].includes(x.k), id + ' の種類');
      assert.ok(x.s && x.s.t && /^https:\/\/[^\s]+$/.test(x.s.u), id + ' の出典');
    });
  });
  assert.ok(Object.keys(F).length >= 90 && n >= 140, `${Object.keys(F).length}作・${n}件`);
});

test('採点：売れた理由の内訳（facts を事実ごとに分け、受賞・部数・デビュー・映像化などにまとめる）', () => {
  const kinds = (s) => SC.splitFacts(s).map((x) => x.k + ':' + x.t);
  // 名前やかっこの中の「・」では分けない
  assert.deepEqual(kinds('第11回アガサ・クリスティー賞大賞（選考委員全員が満点）でデビュー。2022年本屋大賞'),
    ['origin:第11回アガサ・クリスティー賞大賞（選考委員全員が満点）でデビュー', 'award:2022年本屋大賞']);
  assert.deepEqual(kinds('「このライトノベルがすごい！」2026 総合・文庫・新作文庫の3部門で1位'), ['award:「このライトノベルがすごい！」2026 総合・文庫・新作文庫の3部門で1位']);
  assert.deepEqual(kinds('第27回鮎川哲也賞。その年の「このミステリーがすごい！」「週刊文春ミステリーベスト10」「本格ミステリ・ベスト10」の3つで1位'),
    ['award:第27回鮎川哲也賞', 'award:その年の「このミステリーがすごい！」「週刊文春ミステリーベスト10」「本格ミステリ・ベスト10」の3つで1位']);
  // 賞・順位どうしをつなぐ「・」では分ける
  assert.deepEqual(kinds('第1回本屋大賞（2004年）・第55回読売文学賞'), ['award:第1回本屋大賞（2004年）', 'award:第55回読売文学賞']);
  assert.deepEqual(kinds('「週刊文春ミステリーベスト10」2008年の1位・2009年本屋大賞'), ['award:「週刊文春ミステリーベスト10」2008年の1位', 'award:2009年本屋大賞']);
  // 部数（「部門」は部数ではない）・Web 発・そのほか
  assert.deepEqual(kinds('「小説家になろう」発。シリーズ累計5,600万部（マンガなどを含む）。原作小説は2025年11月に完結'),
    ['origin:「小説家になろう」発', 'sales:シリーズ累計5,600万部（マンガなどを含む）', 'other:原作小説は2025年11月に完結']);
  assert.deepEqual(kinds('「このライトノベルがすごい！」2017 単行本・ノベルズ部門の新作3位'), ['award:「このライトノベルがすごい！」2017 単行本・ノベルズ部門の新作3位']);
  assert.deepEqual(kinds('2016年本屋大賞。初版6,500部から100万部を超えた'), ['award:2016年本屋大賞', 'sales:初版6,500部から100万部を超えた']);
  assert.deepEqual(SC.splitFacts(''), []);
  // 追加の事実：award・rank → 受賞・ランキング、sales → 部数、k なし → 映像化など。https の出典だけ付ける
  const r = SC.reasonsOf({ facts: '2018年本屋大賞。国内累計200万部' }, [
    { t: '2022年に劇場アニメが公開', s: { t: 'a', u: 'https://example.com/a' } },
    { k: 'rank', t: '週間ランキングで1位', s: { t: 'b', u: 'https://example.com/b' } },
    { k: 'sales', t: '累計300万部', s: { t: 'c', u: 'http://example.com/c' } },
    null, { t: '' },
  ]);
  assert.deepEqual(r.map((g) => g.id), ['award', 'sales', 'media']);
  assert.deepEqual(r[0].items, [{ t: '2018年本屋大賞', s: null }, { t: '週間ランキングで1位', s: { t: 'b', u: 'https://example.com/b' } }]);
  assert.equal(r[1].items[1].s, null, 'https でない出典は付けない');
  assert.equal(r[2].label, '映像化・舞台化など（確認できたもの）');
  // 全作に内訳が付き、facts の言葉を落とさずに分けている
  const norm = (x) => [...x.replace(/[・。\s]/g, '')].sort().join('');
  SC.WORKS.forEach((w) => {
    assert.ok(Array.isArray(w.reasons) && w.reasons.length >= 1, w.id);
    const own = w.reasons.flatMap((g) => g.items).filter((x) => !x.s).map((x) => x.t);
    assert.ok(own.every((t) => w.facts.includes(t)), w.id);
    assert.equal(norm(own.join('')), norm(w.facts), w.id + ' の facts を落とさずに分ける');
  });
  assert.ok(SC.WORKS.filter((w) => w.reasons.some((g) => g.id === 'media')).length >= 90, '映像化・舞台化などの事実');
});

test('採点：10点満点・小数1けた、売れるかが5.0点以上で「売れる可能性あり」', () => {
  const r = scoreProject(CRAFT_TEXT);
  ['fun', 'novelty', 'market'].forEach((k) => {
    const v = r.scores[k];
    assert.ok(v >= 0 && v <= 10, k + ' ' + v);
    assert.equal(Math.round(v * 10) / 10, v, k + ' は小数1けた');
  });
  assert.equal(r.verdict.ok, r.scores.market >= 5);
  assert.ok(SC.verdict(5).ok && SC.verdict(7.3).ok);
  assert.ok(!SC.verdict(4.9).ok && SC.verdict(4.9).gap === 0.1);
  assert.ok(!SC.verdict(NaN).ok && !SC.verdict(undefined).ok);
});

test('採点：定番の型ばかりで読みにくい文章は、どの点も低い', () => {
  const bad = scoreProject(TROPE_TEXT, { title: '異世界に転生したら最強チートで無双' }, 12);
  const good = scoreProject(CRAFT_TEXT, {}, 12);
  ['fun', 'novelty', 'market'].forEach((k) => assert.ok(good.scores[k] > bad.scores[k] + 1, `${k}: ${good.scores[k]} > ${bad.scores[k]}`));
  assert.ok(bad.scores.market < 5 && !bad.verdict.ok);
  ['トラックにはねられて転生', 'ステータス画面', 'チート・最強・無双', '追放・ざまぁ', 'ハーレム', '目覚めや自己紹介から始まる冒頭'].forEach((t) => assert.ok(bad.tropes.includes(t), t));
  assert.equal(good.tropes.length, 0);
  assert.ok(bad.tags.some((t) => t.id === 'isekai'));
  assert.ok(bad.similar.length && bad.similar.every((s) => s.shared.length), '似ている人気作は題材が重なる');
  assert.ok(bad.similar.some((s) => s.shared.includes('異世界転生・転移')), '異世界の作品が近い作品に出る');
  assert.ok(bad.tips.length >= 1 && bad.tips.every((t) => t.text));
});

test('採点：短い文章は良い点を割り引き、冒頭の誤りは減点する', () => {
  const short = scoreProject(CRAFT_TEXT);
  const long = scoreProject(CRAFT_TEXT, {}, 60);
  assert.ok(short.metrics.reliability < 0.5 && long.metrics.reliability === 1);
  assert.ok(short.scores.fun < long.scores.fun, `${short.scores.fun} < ${long.scores.fun}`);
  assert.ok(short.notes.some((n) => n.includes('割り引')));
  assert.ok(!long.notes.some((n) => n.includes('割り引')));
  assert.equal(short.confidence, 'low');
  assert.equal(long.confidence, 'high');
  const typo = scoreProject(CRAFT_TEXT.replace('その朝、私は', 'その朝、私は全然大丈夫で、違和感を感じながら、見れない物を見ようと') + '\n「待って!?」', {}, 60);
  const op = (r) => r.parts.fun.find((p) => p.key === 'opening').value;
  assert.ok(op(typo) < op(long), `${op(typo)} < ${op(long)}`);
  assert.ok(typo.metrics.proof.warnings > long.metrics.proof.warnings);
});

test('採点：1話だけ・空の作品・壊れたデータでも止まらない', () => {
  const p = { title: 't', chapters: [{ id: 'a', body: CRAFT_TEXT }, { id: 'b', body: TROPE_TEXT }] };
  const one = SC.score(p, { chapterId: 'a' });
  assert.equal(one.scope, 'chapter');
  assert.equal(one.chapters, 1);
  assert.ok(one.chars < SC.score(p).chars);
  [undefined, {}, { chapters: [] }, { chapters: [null, 1, { id: 'x', body: 42 }], entries: [null, { type: 'character' }], rules: { setting: null, currency: 'x' }, goal: { total: -5 } }].forEach((bad) => {
    const r = SC.score(bad);
    assert.equal(r.chars, 0);
    ['fun', 'novelty', 'market'].forEach((k) => assert.ok(Number.isFinite(r.scores[k])));
    assert.ok(!r.verdict.ok);
  });
  // 同じ原稿なら同じ点
  const a = scoreProject(CRAFT_TEXT, {}, 3);
  const b = scoreProject(CRAFT_TEXT, {}, 3);
  assert.deepEqual(a.scores, b.scores);
});

test('採点：設定資料の人物（一人称・口調・目的）は「人物の立ち方」に効く', () => {
  const people = [
    { type: 'character', name: '私', fields: { role: '主人公', firstPerson: '私', speech: '丁寧', personality: '慎重', goal: '祖父の最後の依頼を果たす' } },
    { type: 'character', name: '少年', fields: { role: '相手役', firstPerson: 'ぼく', speech: '敬語', personality: 'まっすぐ', goal: '母の時計を直す' } },
  ];
  const ch = (r) => r.parts.fun.find((p) => p.key === 'chara').raw;
  const without = scoreProject(CRAFT_TEXT, {}, 20);
  const withLore = scoreProject(CRAFT_TEXT, { entries: people }, 20);
  assert.ok(ch(withLore) > ch(without));
  assert.ok(withLore.metrics.heroGoal);
});

test('採点：項目は細かい項目に分かれ、項目の値は「はじめの点」と細かい項目の足し引きに合う', () => {
  [scoreProject(TROPE_TEXT, { title: '異世界に転生したら最強チートで無双' }, 12), scoreProject(CRAFT_TEXT, {}, 12)].forEach((r) => {
    assert.equal(r.version, 2);
    let n = 0;
    let withSubs = 0;
    ['fun', 'novelty', 'market'].forEach((ax) => r.parts[ax].forEach((p) => {
      n += p.subs.length || 1;
      if (!p.subs.length) return;
      withSubs++;
      p.subs.forEach((x) => {
        assert.ok(x.key && x.label && x.w > 0 && x.v >= 0 && x.v <= 1, p.key + '.' + x.key);
        assert.ok(!(x.neg && x.alt), p.key + '.' + x.key);
      });
      const sum = Math.max(0, Math.min(1, p.subs.reduce((t, x) => (x.alt ? t : t + (x.neg ? -1 : 1) * x.w * x.v), p.base)));
      if (p.key === 'world') {
        // 世界の決まり：設定の作り込みと、専門の題材の濃さ（別の数え方）の高いほう
        const special = p.subs.find((x) => x.alt);
        assert.ok(special && Math.abs(p.raw - Math.max(sum, 0.9 * special.v, 0.2)) < 1e-9, `world ${p.raw}`);
      } else {
        assert.ok(Math.abs(sum - p.raw) < 1e-9, `${ax}.${p.key}: ${sum} = ${p.raw}`);
      }
    }));
    assert.equal(r.items, n, '細かい項目の数');
    assert.ok(n >= 100 && withSubs >= 15, `${n}項目・${withSubs}`);
  });
  // 減点の項目：定番の型が多いほど「定番の型の少なさ」が下がる
  const bad = scoreProject(TROPE_TEXT, {}, 12);
  const trope = bad.parts.novelty.find((p) => p.key === 'trope');
  assert.ok(trope.subs.find((x) => x.key === 'found').neg && trope.raw < 0.3);
});

test('採点：伸ばすとよい所は細かい項目で示し、参考の作品はその項目が良い作品から選ぶ', () => {
  const r = scoreProject(TROPE_TEXT, { title: '異世界に転生したら最強チートで無双' }, 12);
  assert.ok(r.tips.length >= 3 && r.tips.length <= 5);
  const keys = new Set();
  r.tips.forEach((t) => {
    assert.ok(t.label && t.text && !keys.has(t.key), t.label);
    keys.add(t.key);
    assert.ok(!/（/.test(t.label.split('：')[0]) || !t.sub, '項目名のかっこ書きは省く：' + t.label);
    const [head, tail] = t.label.split('：');
    assert.ok(head !== tail, '同じ名前を重ねない：' + t.label);
    if (t.ref) {
      const w = SC.WORKS.find((x) => x.id === t.ref.id);
      const part = [].concat(r.parts.fun, r.parts.novelty, r.parts.market).find((p) => p.key === t.key);
      assert.ok(w && (w.good.includes(t.key) || part.ref === w.id), t.key + ' → ' + t.ref.id);
    }
  });
  // 題材の近い参考作：異世界の原稿の「定番の型の少なさ」には、ライトノベルの作品を挙げる
  const tr = r.tips.find((t) => t.key === 'trope');
  assert.ok(tr && tr.ref && SC.WORKS.find((x) => x.id === tr.ref.id).kind === 'light');
  assert.ok(r.strengths.length <= 4 && new Set(r.strengths.map((x) => x.label)).size === r.strengths.length);
});

test('採点：AI に送る人気作は、物差しの27作と、題材の近い作品（最大25作）', () => {
  const r = scoreProject(TROPE_TEXT, { title: '異世界に転生したら最強チートで無双' }, 12);
  const anchors = SC.WORKS.filter((w) => w.anchor);
  const list = SC.aiWorks(r, 25);
  assert.equal(list.length, anchors.length + 25);
  anchors.forEach((w) => assert.ok(list.includes(w), w.id));
  assert.equal(new Set(list.map((w) => w.id)).size, list.length);
  const rest = list.filter((w) => !w.anchor);
  assert.ok(rest.slice(0, 3).every((w) => w.tags.includes('isekai') || w.tags.includes('fantasy')), rest.slice(0, 3).map((w) => w.id).join(','));
  assert.equal(SC.aiWorks(null, 3).length, anchors.length + 3, '採点の結果がなくても止まらない');
  assert.equal(SC.aiWorks(r, 0).length, anchors.length);
});

test('採点：文末の偏り・長すぎる地の文の続き・新しい題材（スポーツ・医療・犯罪）を数える', () => {
  const m = scoreProject(CRAFT_TEXT, {}, 3).metrics;
  assert.ok(m.endSentences > 20 && m.endTopKey && m.endTopShare > 0 && m.endTopShare <= 1);
  assert.ok(Array.isArray(m.narrRunLens) && Array.isArray(m.dlgRunLens));
  const wall = ('　' + '長い地の文がどこまでも続いていく。'.repeat(25) + '\n').repeat(12) + '「ねえ」\n「なに」\n';
  const w = scoreProject(wall, {}, 2);
  const tempo = w.parts.fun.find((p) => p.key === 'tempo');
  assert.ok(w.metrics.narrRunLens.length >= 2 && tempo.subs.find((x) => x.key === 'narrrun').v > 0.3, '地の文が長く続く所を減点する');
  assert.equal(scoreProject(CRAFT_TEXT, {}, 12).parts.fun.find((p) => p.key === 'tempo').subs.find((x) => x.key === 'narrrun').v, 0);
  const tagOf = (text) => scoreProject(text, {}, 2).tags.map((t) => t.id);
  assert.ok(tagOf(('　駅伝の大会まで、あと三日。陸上部の部員たちは、監督の声を聞きながらグラウンドを走った。\n').repeat(20)).includes('sports'));
  assert.ok(tagOf(('　救急の患者が運ばれてきた。研修医の私は、カルテを手に外科の医師を呼んだ。\n').repeat(20)).includes('medical'));
  assert.ok(tagOf(('　組長の命令で、売人は麻薬の密売を続けた。暴力団どうしの抗争が始まった。\n').repeat(20)).includes('crime'));
});

test('採点：新しい細かい項目（冒頭の名前の多さ・場面の切り替え・人物どうしのつながり・題名の定番語・話の長さのそろい）', () => {
  const sub = (r, ax, pk, sk) => r.parts[ax].find((p) => p.key === pk).subs.find((x) => x.key === sk);
  // 冒頭に名前が多いと減点（設定資料の名前と、「○○さん」などで呼ばれる名前を数える）
  const many = scoreProject('　佐藤さんと鈴木さんと田中さんと高橋くんと渡辺先輩が集まった。' + CRAFT_TEXT, {}, 3);
  assert.equal(sub(many, 'fun', 'opening', 'crowd').v, 1, '5人以上で満額の減点');
  assert.ok(many.metrics.openingNames >= 5);
  assert.equal(sub(scoreProject(CRAFT_TEXT, {}, 3), 'fun', 'opening', 'crowd').v, 0, '名前が少なければ減点なし');

  // 場面の切り替えの目印（空行＋「◇」や「翌日」）
  const marked = ('　朝の工房に、油の匂いが満ちている。\n'.repeat(30) + '\n◇\n\n　翌日、少年がまた来た。\n'.repeat(1)).repeat(4);
  const plainText = '　朝の工房に、油の匂いが満ちている。\n'.repeat(120);
  const mv = sub(scoreProject(marked, {}, 3), 'fun', 'tempo', 'scene').v;
  assert.ok(mv > sub(scoreProject(plainText, {}, 3), 'fun', 'tempo', 'scene').v, `目印のある方が高い（${mv}）`);

  // 人物どうしのつながり（設定資料の「関係」）
  const people = (rel) => [
    { type: 'character', name: '私', fields: { role: '主人公' }, relations: rel ? [{ to: '少年', label: '弟子' }] : [] },
    { type: 'character', name: '少年', fields: { role: '相手役' }, relations: rel ? [{ to: '私', label: '師' }] : [] },
  ];
  const rel = (r) => sub(r, 'fun', 'chara', 'relation').v;
  assert.ok(rel(scoreProject(CRAFT_TEXT, { entries: people(true) }, 3)) > rel(scoreProject(CRAFT_TEXT, { entries: people(false) }, 3)));

  // 題名によくある言葉（定番語だけの題名は減点）
  const t = (title) => sub(scoreProject(CRAFT_TEXT, { title }, 3), 'novelty', 'concept', 'title');
  assert.equal(t('追放された最強チートの転生スローライフ').v, 1);
  assert.ok(t('追放された最強チートの転生スローライフ').detail.includes('転生'));
  assert.equal(t('逆さ時計の工房').v, 0);

  // 話ごとの長さのそろい（ばらつきが小さいほど高い）
  const chs = (lens) => ({ chapters: lens.map((n, i) => ({ id: 'c' + i, title: '第' + (i + 1) + '話', body: '　朝が来た。'.repeat(n) })) });
  const even = scoreProject('', chs([200, 200, 200, 200]), 1);
  const uneven = scoreProject('', chs([600, 60, 300, 40]), 1);
  assert.ok(sub(even, 'market', 'length', 'even').v > sub(uneven, 'market', 'length', 'even').v, 'そろっている方が高い');
  assert.equal(sub(scoreProject(CRAFT_TEXT, {}, 2), 'market', 'length', 'even').detail.includes('3話以上'), true, '3話未満は見ない');
});

test('採点：細かい項目を100にしたときに足した項目（面白さ）', () => {
  const sub = (r, ax, pk, sk) => r.parts[ax].find((p) => p.key === pk).subs.find((x) => x.key === sk);
  // いつ・どこの話か（冒頭に時と場所の言葉）
  const when = (text) => sub(scoreProject(text, {}, 3), 'fun', 'opening', 'when').v;
  assert.equal(when('　朝の工房で、私は時計を直していた。\n' + CRAFT_TEXT), 1, '時と場所の両方');
  assert.ok(when('　私は考えていた。\n'.repeat(40)) < 0.6, '時も場所もない');
  // 主人公の望み
  assert.equal(sub(scoreProject('　妹の時間を取り戻したい。\n' + CRAFT_TEXT, {}, 3), 'fun', 'opening', 'desire').v, 1);
  // 冒頭の説明の固まり（長い段落は減点）
  const wall = '　' + 'この世界には三つの大陸があり、それぞれに王がいて、王たちは長いあいだ争ってきた。'.repeat(6) + '\n' + CRAFT_TEXT;
  assert.equal(sub(scoreProject(wall, {}, 3), 'fun', 'opening', 'headpara').v, 1, '200字を超える固まりは満額の減点');
  assert.equal(sub(scoreProject(CRAFT_TEXT, {}, 3), 'fun', 'opening', 'headpara').v, 0);

  // 会話が続きすぎる所・いちばん長い段落・空行の使い方
  const talk = ('「ねえ」\n「なに」\n「あのね」\n「うん」\n「やっぱりいい」\n「そう」\n').repeat(8);
  assert.ok(sub(scoreProject(talk, {}, 3), 'fun', 'tempo', 'dlgrun').v > 0.3, '会話だけが続く所を減点する');
  const longPara = ('　' + 'そこから先のことを、私はうまく思い出せない。'.repeat(30) + '\n').repeat(6);
  assert.ok(sub(scoreProject(longPara, {}, 3), 'fun', 'tempo', 'paramax').v > 0, 'とても長い段落を減点する');
  const airy = ('　朝だった。\n\n　雨だった。\n\n　静かだった。\n\n').repeat(40);
  assert.ok(sub(scoreProject(airy, {}, 3), 'fun', 'tempo', 'blank').v < 0.6, `空行が多すぎると下がる`);

  // 読点の打ち方・カタカナ語・字下げ・記号の形
  const noComma = ('　' + '長い文をここまで読点をひとつも打たずに書き続けていくとどこで息をついてよいのか分からなくなってしまう。' + '\n').repeat(20);
  assert.ok(sub(scoreProject(noComma, {}, 3), 'fun', 'read', 'comma').v < 0.6, '読点のない長い文は下がる');
  const kata = ('　ステータスウィンドウのスキルポイントをアイテムボックスのポーションに、コンバートした。\n').repeat(20);
  assert.ok(sub(scoreProject(kata, {}, 3), 'fun', 'read', 'kata').v > 0, 'カタカナ語が多いと減点');
  const noIndent = ('朝の工房に、油の匂いが満ちている。\n').repeat(20);
  assert.ok(sub(scoreProject(noIndent, {}, 3), 'fun', 'read', 'indent').v < 0.3, '字下げなしは下がる');
  const odd = ('　待って…　行かないで。そして彼は―消えた。\n').repeat(20);
  assert.ok(sub(scoreProject(odd, {}, 3), 'fun', 'read', 'marks').v < 0.5, '「…」「―」が1つずつだと下がる');
  assert.equal(sub(scoreProject(('　待って……　行かないで。そして彼は――消えた。\n').repeat(20), {}, 3), 'fun', 'read', 'marks').v, 1);

  // 五感の種類・しぐさ・静かな場面
  const senses = scoreProject('　甘い香りがした。冷たい指先。遠くで鐘の音。白い光。苦い薬の味。\n'.repeat(20), {}, 3);
  assert.equal(sub(senses, 'fun', 'vivid', 'sensekind').v, 1, '4種類以上で満点');
  assert.ok(senses.metrics.senseKinds.length >= 4);
  assert.ok(sub(scoreProject('　彼は肩を落とし、目を伏せ、息をのんだ。うなずいて、立ち上がった。\n'.repeat(20), {}, 3), 'fun', 'vivid', 'body').v > 0.8);

  // 話の終わりの引き：5つの細かい項目を足すと、もとの値と同じになる
  const ends = scoreProject('　朝の工房に、油の匂いが満ちている。\n'.repeat(30) + '　だれかが、戸をたたいた。だれだ。\n', {}, 6);
  const hooks = ends.parts.fun.find((p) => p.key === 'hooks');
  assert.equal(hooks.subs.length, 5);
  const sum = hooks.subs.reduce((x, s) => x + s.w * s.v, 0);
  assert.ok(Math.abs(sum - hooks.raw) < 1e-9, `${sum} = ${hooks.raw}`);

  // 人物：見た目・台詞のある人物・立場や年ごろ
  const who = (fields) => [{ type: 'character', name: '時枝', fields }];
  const look = (f) => sub(scoreProject('「おはよう」と時枝が言った。\n' + CRAFT_TEXT, { entries: who(f) }, 3), 'fun', 'chara', 'look').v;
  assert.ok(look({ looks: '白髪まじりの時計師' }) > look({}), '見た目を書くと上がる');
  assert.ok(sub(scoreProject('「おはよう」と時枝が言った。\n' + CRAFT_TEXT, { entries: who({}) }, 3), 'fun', 'chara', 'voice').v > 0,
    '本文で台詞のそばに名前が出る人物を数える');
  const role = (f) => sub(scoreProject(CRAFT_TEXT, { entries: who(f) }, 3), 'fun', 'chara', 'role').v;
  assert.ok(role({ role: '主人公' }) > role({}), '立場を書くと上がる');
});

test('採点：「珍しい組み合わせ」は、あるかないかではなく、基準の人気作に何作あるかで数える', () => {
  const sub = (r, ax, pk, sk) => r.parts[ax].find((p) => p.key === pk).subs.find((x) => x.key === sk);
  const W = SC.WORKS;
  const pair = (a, b) => W.filter((w) => w.tags.includes(a) && w.tags.includes(b)).length;
  const thin = Math.max(1, W.length / 100);
  // 後宮×医療は、基準の人気作にもあるが、ごく少ない（1%未満）ので「珍しい」と数える
  assert.ok(pair('court', 'medical') >= 1 && pair('court', 'medical') < thin, `後宮×医療：${pair('court', 'medical')}作`);
  const kusuri = scoreProject('　後宮の薬庫は、朝いちばんに鍵が開く。侍女は妃の脈をとり、毒の匂いを嗅ぎ分けた。女官の噂では、皇帝の膳に触れた宦官が姿を消したという。薬草をすりつぶしながら、診察の記録を読み返す。「この症状は、薬のせいです」と告げると、貴妃の顔色が変わった。宮廷の医師は首を振る。処方の量が書かれていない。\n'.repeat(20), {}, 3);
  const combo = sub(kusuri, 'novelty', 'concept', 'combo');
  assert.ok(combo.v > 0, `珍しい組み合わせとして数える（${combo.detail}）`);
  assert.match(combo.detail, /宮廷・後宮×医療（\d+作）/, combo.detail);
  assert.match(combo.detail, new RegExp(`基準の人気作${W.length}作`), combo.detail);
  // 学園×恋愛は、基準の人気作にいくつもあるので数えない
  assert.ok(pair('school', 'romance') > thin, `学園×恋愛：${pair('school', 'romance')}作`);
  const gakuen = scoreProject('　放課後の教室で、私は告白の返事を待っていた。クラスメイトの声が廊下から聞こえる。文化祭の準備で、生徒会の仕事が残っている。先輩とのデートの約束を思い出して、胸が高鳴った。担任が来る前に、机の上の手紙を隠した。恋の話は、誰にも言えない。\n'.repeat(20), {}, 3);
  const combo2 = sub(gakuen, 'novelty', 'concept', 'combo');
  assert.equal(combo2.v, 0, combo2.detail);
  assert.match(combo2.detail, /何作もあります|よく見る型/, combo2.detail);
});

test('採点：細かい項目を100にしたときに足した項目（奇抜さ・売りやすさ）', () => {
  const sub = (r, ax, pk, sk) => r.parts[ax].find((p) => p.key === pk).subs.find((x) => x.key === sk);
  const term = [{ type: 'term', name: '逆さ時計', fields: { desc: '針が左に回る時計。持ち主の記憶を一日だけ巻き戻せるが、代償として、巻き戻した分の記憶を失う。' } },
    { type: 'place', name: '霧ノ町', fields: { desc: '工房のある町。坂ばかりで、霧が晴れない。朝と夕にだけ、鐘が鳴る。' } }];
  // その作品だけの言葉（題名やあらすじに、設定資料の名前）
  assert.equal(sub(scoreProject(CRAFT_TEXT, { title: '逆さ時計の工房', entries: term }, 3), 'novelty', 'concept', 'own').v, 1);
  assert.equal(sub(scoreProject(CRAFT_TEXT, { title: 'ある工房の話', entries: term }, 3), 'novelty', 'concept', 'own').v, 0);
  // 設定の種類の広さ・説明の濃さ・本文にも出てくる設定
  const w = scoreProject('　逆さ時計を持って、霧ノ町へ帰った。\n'.repeat(20), { entries: term }, 3);
  assert.ok(sub(w, 'novelty', 'world', 'kinds').v > 0 && sub(w, 'novelty', 'world', 'desc').v > 0 && sub(w, 'novelty', 'world', 'intext').v > 0);
  assert.equal(sub(scoreProject(CRAFT_TEXT, { entries: term }, 3), 'novelty', 'world', 'intext').v, 0, '本文に出てこなければ0');
  // 題名の形・ずらしの工夫・定番の肩書き
  assert.equal(sub(scoreProject(CRAFT_TEXT, { title: '追放されたら最強になった件' }, 3), 'novelty', 'trope', 'shape').v, 1);
  assert.equal(sub(scoreProject(CRAFT_TEXT, { title: '逆さ時計の工房' }, 3), 'novelty', 'trope', 'shape').v, 0);
  const hero = [{ type: 'character', name: '時枝', fields: { role: '勇者' } }];
  assert.equal(sub(scoreProject(CRAFT_TEXT, { entries: hero }, 3), 'novelty', 'trope', 'hero').v, 1);
  assert.ok(sub(scoreProject(CRAFT_TEXT, { entries: term }, 3), 'novelty', 'trope', 'twist').v > 0, '代償のある決まりがあると上がる');
  // 言葉の幅：同じ語のくり返し・擬音・短い一文
  const rep = ('　時計が止まった。時計は止まったままだ。時計の針が止まっている。\n').repeat(20);
  assert.ok(sub(scoreProject(rep, {}, 3), 'novelty', 'expr', 'repeat').v > 0, '同じ語の近い繰り返しを減点');
  assert.ok(sub(scoreProject('　ざわざわと木がゆれ、どきどきと胸が鳴った。\n'.repeat(20), {}, 3), 'novelty', 'expr', 'onoma').v > 0.8);
  // 語り方：話の分け方・先の予告・始まりと終わりの呼応
  const many = scoreProject('　朝の工房に、油の匂いが満ちている。\n'.repeat(30), {}, 8);
  assert.equal(sub(many, 'novelty', 'struct', 'chapters').v, 1, '5話以上で満点');
  assert.ok(sub(scoreProject('　このとき私はまだ知らなかった。\n' + '　朝の工房に、油の匂いが満ちている。\n'.repeat(30), {}, 3), 'novelty', 'struct', 'foreshadow').v > 0);
  const ring = scoreProject('　止まった時計の前に、私は立っていた。\n' + '　朝だった。\n'.repeat(20) + '　やはり時計は、止まっていた。\n', {}, 2);
  assert.equal(sub(ring, 'novelty', 'struct', 'ring').v, 1, '最初と最後に同じ言葉');

  // 売りやすさ：各話の題名・題名の長さ・あらすじの1行目
  const titled = SC.score({ title: '逆さ時計の工房', synopsis: '止まった時計の工房で、少年と時計師が出会う。', entries: [], rules: {},
    chapters: [{ id: 'a', title: '雨の日の客', body: CRAFT_TEXT }, { id: 'b', title: '針を止める', body: CRAFT_TEXT }] });
  assert.equal(sub(titled, 'market', 'hook', 'chaptitle').v, 1, '題名を付けた話が8割以上');
  assert.equal(sub(scoreProject(CRAFT_TEXT, {}, 3), 'market', 'hook', 'chaptitle').v, 0.2, '「第1話」だけなら数えない');
  assert.equal(sub(titled, 'market', 'hook', 'titlelen').v, 1);
  assert.ok(sub(scoreProject(CRAFT_TEXT, { title: 'あ'.repeat(70) }, 3), 'market', 'hook', 'titlelen').v < 0.5, '長すぎる題名は下がる');
  assert.equal(sub(titled, 'market', 'hook', 'synfirst').v, 1);
  // 需要：近年も出ている題材・書き方と題材の相性
  const d = scoreProject('　後宮の薬師として、妃の毒を調べた。\n'.repeat(30), {}, 3).parts.market.find((p) => p.key === 'demand');
  assert.equal(d.subs.length, 4);
  assert.ok(d.subs.every((x) => x.v >= 0 && x.v <= 1));
  // 新しさの程よさ：なじみのある入口
  const sw = scoreProject(CRAFT_TEXT, {}, 3).parts.market.find((p) => p.key === 'sweet');
  assert.equal(sw.subs.length, 2);
  assert.ok(Math.abs(sw.subs.reduce((x, s) => x + s.w * s.v, 0) - sw.raw) < 1e-9);
  // 分量：1話の長さ・話数
  const len = scoreProject('　朝の工房に、油の匂いが満ちている。\n'.repeat(60), {}, 12).parts.market.find((p) => p.key === 'length');
  assert.equal(len.subs.length, 4);
  assert.equal(len.subs.find((x) => x.key === 'count').v, 1, '10話以上で満点');
  assert.ok(len.subs.find((x) => x.key === 'chaplen').v >= 0.5);
});

test('採点：参考になりそうな作家は、題材が近い人・点の低い項目が強い人・幅を広げる人から選ぶ', () => {
  const SCHOOL = ('　春の校庭に、桜が散っていた。彼女は、わたしの名前を呼んだ。\n'
    + '「ねえ、放課後、屋上に来て」\n　わたしは、うなずくしかなかった。胸の奥が、熱くなる。\n'
    + '　放課後の屋上には、まだ誰もいなかった。風が、強く吹いている。\n').repeat(12);
  const r = scoreProject(SCHOOL, { title: '放課後、屋上で', synopsis: '高校2年の春、わたしは彼女に呼び出された。' }, 6);
  const a = r.authors;
  assert.ok(a.length >= 4 && a.length <= 6, `作家は4〜6人（いまは${a.length}人）`);
  const names = new Set();
  const byId = new Map(SC.WORKS.map((w) => [w.id, w]));
  a.forEach((x) => {
    assert.ok(x.author && !names.has(x.author), '同じ作家は一度だけ：' + x.author);
    names.add(x.author);
    assert.ok(['near', 'gap', 'wide'].includes(x.reason), x.author + ' の理由：' + x.reason);
    assert.ok(typeof x.why === 'string' && x.why.length >= 20, x.author + ' の説明');
    assert.ok(x.works.length >= 1 && x.works.length <= 2, x.author + ' の作品数');
    x.works.forEach((w) => {
      const full = byId.get(w.id);
      assert.ok(full, w.id + ' は基準の一覧の作品');
      assert.equal(full.author, x.author, w.title + ' は ' + x.author + ' の作品');
      assert.ok(w.title && w.label && w.year, w.id);
    });
  });
  assert.ok(a.filter((x) => x.reason === 'near').length >= 2, '題材が近い人を2人以上');
  assert.ok(a.filter((x) => x.reason === 'gap').length >= 1, '点の低い項目が強い人を1人以上');
  assert.ok(a.filter((x) => x.reason === 'gap').length <= 2, '点の低い項目が強い人は2人まで');
  // 学園ものには、学園の題材を書いている人が出る
  assert.ok(a.some((x) => (x.tags || []).includes('学園')), '題材の札に「学園」');
  // 点の低い項目が強い人は、その項目が good に入っている作品を持っている
  const GOOD = new Set();
  r.tips.forEach((t) => GOOD.add(t.key));
  a.filter((x) => x.reason === 'gap').forEach((x) => {
    assert.ok(x.works.some((w) => (byId.get(w.id).good || []).some((g) => GOOD.has(g))), x.author + ' の作品は、その項目が強い');
  });

  // ライトノベルの原稿には、ライトノベル・Web 発の作家を先に出す
  const LN = ['　ステータスオープン、と俺はつぶやいた。', '「レベルが上がりましたね」', '「ああ」',
    '　異世界に転生した俺は、ギルドの冒険者としてダンジョンに潜る。', '「次の魔物、来ます！」', '「任せろ」'].join('\n') + '\n';
  const ln = scoreProject(LN.repeat(12), { title: '異世界に転生した俺は冒険者ギルドで最強になる' }, 6);
  assert.equal(ln.kind, 'light', `傾向＝${ln.kind}`);
  const lnLight = ln.authors.filter((x) => x.works.some((w) => w.kind === 'light'));
  assert.ok(lnLight.length >= 3, `ラノベの作家が3人以上（いまは${lnLight.length}人）`);
  assert.ok(ln.authors.every((x) => x.author !== ''), '作家名が空でない');

  // 本文がないときは、無理に出さない
  const empty = SC.score({ title: '', synopsis: '', chapters: [], entries: [], rules: {} });
  assert.ok(Array.isArray(empty.authors), '本文がなくても配列');
});

test('採点：題材が近い人気作は6作まで、同じ傾向を先に、少ない題材では「近い題材」からも出す', () => {
  const EDO = ('　江戸の長屋に行灯の灯がともる。奉行所の同心が訪ねてきたのは翌日だった。浪人が刀の柄に手をかけ、女将は囲炉裏の鍋をかきまぜる。'
    + '狐火が参道の祠の前で揺れ、怨霊を祓いに行くのだと町の者は噂した。\n');
  const r = scoreProject(EDO.repeat(12), {}, 3);
  assert.ok(r.tags.some((t) => t.id === 'wa'), '時代もの・和風として読み取る');
  assert.ok(r.similar.length > 3 && r.similar.length <= 6, String(r.similar.length));
  assert.ok(r.similar.some((x) => x.shared.includes('和風・あやかし')), '同じ題材の作品が出る');
  r.similar.forEach((x) => {
    assert.ok(Array.isArray(x.shared) && Array.isArray(x.near));
    assert.ok(x.shared.length || x.near.length, x.title);
    assert.ok(!(x.shared.length && x.near.length), '同じ題材があるときは「近い題材」を出さない');
  });
  // ライトノベルの作品には、ライトノベル・Web 発の人気作を先に出す
  const LN = ['　ステータスオープン、と俺はつぶやいた。', '「レベルアップしましたね」', '「ああ」',
    '　異世界に転生した俺は、ギルドの冒険者としてダンジョンに潜る。', '「次の魔物、来ます！」', '「任せろ」', ''].join('\n');
  const ln = scoreProject(LN.repeat(12), { title: '異世界に転生した俺は冒険者ギルドで最強になる' }, 3);
  assert.equal(ln.kind, 'light', `傾向＝${ln.kind}`);
  assert.ok(ln.similar.filter((x) => x.kind === 'light').length >= 3, 'ラノベの参考作が3作以上');
});
