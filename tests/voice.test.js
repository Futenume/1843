// 読み上げの声（js/voice.js）のテスト。Node.js だけで動く。
//   node --test tests/voice.test.js
// 試験問題（tests/voice/scenes.js）の本文は、このテストのために書いたものです。
const test = require('node:test');
const assert = require('node:assert/strict');
globalThis.window = globalThis;
require('../js/textstats.js');
require('../js/consistency.js');
require('../js/voice.js');
const { SCENES, entriesOf } = require('./voice/scenes.js');
const NS = globalThis.Tsuzuri;
const V = NS.Voice;

const VOICES = [{ name: 'ja-A', lang: 'ja-JP', localService: true, default: true }, { name: 'ja-B', lang: 'ja-JP', localService: true }];
const person = (id, name, gender, age) => ({ id, name, gender, age });

test('声の割りあて：女性は高め・男性は低め・子どもはさらに高め', () => {
  const C = V.cast([person('a', '太郎', '男', '17'), person('b', '花子', '女', '16'), person('c', '小太郎', '男', '8'), person('d', '名無し', '', '')], VOICES, {});
  assert.ok(C.b.pitch > C.a.pitch, '女性が男性より高い');
  assert.ok(C.c.pitch > C.a.pitch, '子どもは大人より高い');
  assert.equal(C.d.pitch, 1, '性別も年齢も書いていない人は、ふつうの高さ');
  Object.keys(C).forEach((k) => {
    assert.ok(C[k].pitch >= V.PITCH_MIN && C[k].pitch <= V.PITCH_MAX, k + ' の高さが範囲内');
    assert.ok(C[k].rate >= 0.5 && C[k].rate <= 1.5, k + ' の速さが範囲内');
  });
});

test('声の割りあて：地の文は落ち着いた声、分からないときは共通の声', () => {
  const C = V.cast([person('a', '太郎', '男', '17')], VOICES, {});
  assert.ok(C.narration.pitch < 1 && C.narration.rate < 1, '地の文は少し低く、少しゆっくり');
  assert.equal(C.unknown.rate, 1);
  assert.notEqual(C.narration.pitch, C.unknown.pitch, '地の文と「分からない」は違う声');
  assert.equal(C.narration.voice, 'ja-A', '地の文は端末の標準の声');
});

test('声の割りあて：同じ性別の人が続いても、同じ高さと速さにならない', () => {
  const people = [];
  for (let i = 0; i < 8; i++) people.push(person('p' + i, '人' + i, '女', '20'));
  const C = V.cast(people, VOICES, {});
  const seen = new Set();
  people.forEach((g) => {
    const key = C[g.id].voice + '/' + C[g.id].pitch + '/' + C[g.id].rate;
    assert.ok(!seen.has(key), g.name + ' の声が、ほかの人と同じになっていない');
    seen.add(key);
  });
});

test('声の割りあて：人物が30人いても、声の数字が壊れず、全員ちがう声になる', () => {
  const people = [];
  for (let i = 0; i < 30; i++) people.push(person('p' + i, '人' + i, i % 2 ? '女' : '男', String(20 + (i % 3))));
  const C = V.cast(people, VOICES, {});
  const seen = new Set();
  people.forEach((g) => {
    const v = C[g.id];
    assert.ok(Number.isFinite(v.pitch) && Number.isFinite(v.rate), g.name + ' の高さと速さが数字になっている');
    assert.ok(v.pitch >= V.PITCH_MIN && v.pitch <= V.PITCH_MAX, g.name + ' の高さが、決めた幅の中にある');
    const key = v.voice + '/' + v.pitch.toFixed(3) + '/' + v.rate.toFixed(3);
    assert.ok(!seen.has(key), g.name + ' の声が、ほかの人と同じになっていない');
    seen.add(key);
  });
});

test('声の割りあて：手で選んだ分が優先される', () => {
  const C = V.cast([person('a', '太郎', '男', '17')], VOICES, { a: { pitch: 1.3, rate: 1.1, voice: 'ja-B' } });
  assert.equal(C.a.pitch, 1.3);
  assert.equal(C.a.rate, 1.1);
  assert.equal(C.a.voice, 'ja-B');
  assert.equal(C.a.own, true);
  const D = V.cast([person('a', '太郎', '男', '17')], VOICES, { a: { pitch: 9, voice: '無い声' } });
  assert.ok(D.a.pitch <= V.PITCH_MAX, '範囲の外は、範囲に収める');
  assert.equal(D.a.voice, 'ja-A', '端末に無い声は使わない');
});

test('分け方：本文を地の文と台詞にもれなく分ける（重なりも抜けもない）', () => {
  const text = '　太郎は窓を開けた。「おはよう」と声をかける。\n「おはよう」\n　風が入ってきた。';
  const a = NS.Text.analyze(text);
  const segs = V.plan(text, a, entriesOf(['p1']), {});
  let last = 0;
  segs.forEach((s) => {
    assert.ok(s.start >= last, '前の区切りと重ならない');
    assert.ok(s.end > s.start);
    last = s.end;
  });
  const joined = segs.map((s) => text.slice(s.start, s.end)).join('');
  assert.equal(joined.replace(/[\s　]/g, ''), text.replace(/[\s　]/g, ''), '本文がもれていない');
  assert.ok(segs.some((s) => s.kind === 'line'), '台詞がある');
  assert.ok(segs.some((s) => s.kind === 'narr'), '地の文がある');
});

test('話し手の予想：試験問題で、当てた数・分からないとした数・まちがえた数を測る', () => {
  let ok = 0; let miss = 0; let bad = 0; let all = 0;
  SCENES.forEach((sc) => {
    const a = NS.Text.analyze(sc.text);
    const segs = V.plan(sc.text, a, entriesOf(sc.people), {});
    const lines = [];
    segs.forEach((s) => { if (s.kind === 'line' && !lines.some((x) => x.key === s.key)) lines.push(s); });
    assert.equal(lines.length, sc.want.length, sc.name + '：台詞の数');
    lines.forEach((s, i) => {
      all++;
      const got = s.who || '';
      if (got === sc.want[i]) ok++; else if (!got) miss++; else bad++;
    });
  });
  // 2026-12-31 に測った数：当てた 20／27・分からないとした 6・まちがえた 1
  assert.ok(all >= 27, '台詞の数');
  assert.ok(ok >= 20, '当てた数が落ちていない（いま ' + ok + ' / ' + all + '）');
  assert.ok(bad <= 1, 'まちがえた数が増えていない（いま ' + bad + '）');
  assert.ok(miss <= 6, '分からないとした数が増えていない（いま ' + miss + '）');
});

test('話し手の予想：確かさは、手がかりの強さで分かれる', () => {
  const sc = SCENES[0];
  const a = NS.Text.analyze(sc.text);
  const segs = V.plan(sc.text, a, entriesOf(sc.people), {});
  const lines = segs.filter((s) => s.kind === 'line');
  assert.ok(lines.some((s) => s.sure >= 1), 'はっきりした手がかりのものがある');
  assert.ok(lines.some((s) => s.sure > 0 && s.sure < 1), '「たぶん」のものがある');
});

test('直した話し手が優先され、ほかの場所を書き直しても残る', () => {
  const sc = SCENES[0];
  const a = NS.Text.analyze(sc.text);
  const segs = V.plan(sc.text, a, entriesOf(sc.people), {});
  const line = segs.find((s) => s.kind === 'line');
  const fix = {};
  fix[line.key] = 'p2';
  const segs2 = V.plan(sc.text, a, entriesOf(sc.people), fix);
  const line2 = segs2.find((s) => s.kind === 'line');
  assert.equal(line2.who, 'p2');
  assert.equal(line2.sure, 2, '直した分は、いちばん確か');
  // 「分からない」にも直せる
  fix[line.key] = '';
  const segs3 = V.plan(sc.text, a, entriesOf(sc.people), fix);
  assert.equal(segs3.find((s) => s.kind === 'line').who, null);
  // ほかの行を書き直しても、印は変わらない
  const text2 = sc.text.replace('　遠くで鐘が鳴った。', '　遠くで鐘が鳴り、鳥が飛び立った。');
  const a2 = NS.Text.analyze(text2);
  const keys2 = V.plan(text2, a2, entriesOf(sc.people), {}).filter((s) => s.kind === 'line').map((s) => s.key);
  assert.ok(keys2.indexOf(line.key) >= 0, '台詞の印が、ほかの行の書き直しで変わらない');
});

test('同じ台詞が2回あっても、別々に直せる', () => {
  const text = '「はい」\n　太郎はうなずいた。\n「はい」';
  const a = NS.Text.analyze(text);
  const segs = V.plan(text, a, entriesOf(['p1']), {});
  const lines = segs.filter((s) => s.kind === 'line');
  assert.equal(lines.length, 2);
  assert.notEqual(lines[0].key, lines[1].key, '2つの「はい」は別の印');
});

test('その区切りで使う声を選ぶ', () => {
  const C = V.cast([person('a', '太郎', '男', '17')], VOICES, {});
  assert.equal(V.voiceFor({ kind: 'narr' }, C), C.narration);
  assert.equal(V.voiceFor({ kind: 'line', who: 'a' }, C), C.a);
  assert.equal(V.voiceFor({ kind: 'line', who: null }, C), C.unknown);
  assert.equal(V.voiceFor({ kind: 'line', who: '消した人' }, C), C.unknown, '設定資料から消した人は、共通の声');
  assert.equal(V.voiceFor(null, C), C.narration);
});

test('人物を登録していない作品でも、止まらない', () => {
  const text = '「だれかいますか」\n　返事はなかった。';
  const a = NS.Text.analyze(text);
  const segs = V.plan(text, a, [], {});
  assert.ok(segs.length >= 2);
  assert.equal(segs.filter((s) => s.kind === 'line')[0].who, null);
  const C = V.cast([], [], {});
  assert.equal(C.narration.voice, '', '声が1つも無い端末でも、止まらない');
});

test('性別と年齢の読み取り', () => {
  assert.equal(V.sexOf('女'), 'f');
  assert.equal(V.sexOf('男性'), 'm');
  assert.equal(V.sexOf('不明'), '');
  assert.equal(V.sexOf(''), '');
  assert.equal(V.ageOf('17歳'), 17);
  assert.equal(V.ageOf('１６〜１７'), 16);
  assert.equal(V.ageOf('不明'), null);
});

test('長い本文でも、読み上げの分け方が速い（1万字で200ミリ秒以内）', () => {
  const unit = '　太郎は歩き出した。\n「どこへ行くの」\n「あっちだよ」と太郎は答えた。\n　花子はついてきた。\n';
  let text = '';
  while (text.length < 10000) text += unit;
  const a = NS.Text.analyze(text);
  const t0 = Date.now();
  const segs = V.plan(text, a, entriesOf(['p1', 'p2']), {});
  const ms = Date.now() - t0;
  assert.ok(segs.length > 100);
  assert.ok(ms < 200, '1万字の分け方が ' + ms + 'ミリ秒');
});
