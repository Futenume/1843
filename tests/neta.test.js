// ネタのメモ（js/neta.js）の確かめ：形をそろえる・足す・直す・消す・取り込む形・バックアップ
const test = require('node:test');
const assert = require('node:assert');

global.window = {};
// 保存場所の代わり（中身を覚えておくだけ）
const box = new Map();
require('../js/neta.js');
const NS = global.window.Tsuzuri;
NS.Store = {
  async get(k) { return box.has(k) ? JSON.parse(JSON.stringify(box.get(k))) : undefined; },
  async set(k, v) { box.set(k, JSON.parse(JSON.stringify(v))); },
  async del(k) { box.delete(k); },
};
const Neta = NS.Neta;
const reset = async () => { box.clear(); await Neta.load(); };

test('ネタのメモ：保存してある形を、そろえて読む', () => {
  const list = Neta.normList({ v: 1, list: [
    { id: 'a', body: '雨の日の古本屋', kind: 'シーン', tags: ['雨', '雨', ' 店 '], pinned: true, createdAt: 100, updatedAt: 200 },
    { id: 'a', body: '同じ名前は、あとのほうを捨てる' },
    { body: '' },                                   // 中身が無いものは入れない
    { body: '名前のないものにも、名前を付ける', kind: 'しらない種類' },
    'ただの字', null, 42,
  ] });
  assert.equal(list.length, 2);
  assert.equal(list[0].id, 'a');
  assert.deepEqual(list[0].tags, ['雨', '店']);      // 同じタグは1つ、前後の空白は取る
  assert.equal(list[0].kind, 'シーン');
  assert.equal(list[1].kind, 'アイデア');            // 知らない種類は、はじめの種類にする
  assert.ok(/^[A-Za-z0-9_-]+$/.test(list[1].id));
});

test('ネタのメモ：見えない記号を外し、長すぎる本文は切る', () => {
  const [it] = Neta.normList([{ body: 'あ\u200eい\u0000う\r\nえ   ' }]);
  assert.equal(it.body, 'あいう\nえ');
  const long = Neta.cleanBody('あ'.repeat(Neta.MAX_BODY + 500));
  assert.equal([...long].length, Neta.MAX_BODY);
});

test('ネタのメモ：足す・直す・消す', async () => {
  await reset();
  const a = await Neta.add('雨の日にしか開かない古本屋', 'シーン', '雨、店');
  assert.equal(Neta.count, 1);
  assert.deepEqual(a.tags, ['雨', '店']);
  assert.deepEqual(a.into, []);
  await Neta.add('主人公は左利き', 'アイデア');
  assert.equal(Neta.list[0].body, '主人公は左利き');  // 新しいものが上
  assert.equal(await Neta.add('   ', 'アイデア'), null); // 空は足さない

  await Neta.edit(a.id, { body: '雨の日だけ開く古本屋', pinned: true });
  assert.equal(Neta.list.find((x) => x.id === a.id).body, '雨の日だけ開く古本屋');
  assert.equal(Neta.list.find((x) => x.id === a.id).pinned, true);

  assert.equal(await Neta.remove(a.id), 1);
  assert.equal(await Neta.remove(a.id), 0);          // もう無いものは 0
  assert.equal(Neta.count, 1);
});

test('ネタのメモ：保存場所に残り、読み直しても同じ', async () => {
  await reset();
  await Neta.add('残るかどうか', 'アイデア', 'ためし');
  assert.ok(box.has('neta'));
  await Neta.load();
  assert.equal(Neta.count, 1);
  assert.equal(Neta.list[0].body, '残るかどうか');
  await Neta.remove(Neta.list[0].id);
  assert.equal(box.has('neta'), false);              // 1つも無くなったら、保存もしない
});

test('ネタのメモ：アイデア帳に入れる形にする', async () => {
  await reset();
  const it = await Neta.add('城の地下には、古い駅がある', '設定', '城');
  const idea = Neta.toIdea(it);
  assert.equal(idea.body, it.body);
  assert.equal(idea.kind, '設定');
  assert.deepEqual(idea.tags, ['城']);
  assert.equal(idea.pinned, false);
  assert.equal(idea.color, '');
  assert.notEqual(idea.id, it.id);                   // アイデア帳の中では、別の名前にする
  idea.tags.push('あとから足しても');
  assert.deepEqual(it.tags, ['城']);                 // 元のメモのタグは、つられて変わらない
});

test('ネタのメモ：種類は、アイデア帳にそのまま入れられるものだけ', () => {
  assert.ok(Neta.KINDS.length >= 5);
  assert.equal(Neta.KINDS.indexOf('伏線'), -1);      // 話を指すものは、作品の中にしか置けない
  assert.equal(Neta.KINDS[0], 'アイデア');
});

test('ネタのメモ：バックアップに入れて、戻す（同じものは足さない）', async () => {
  await reset();
  await Neta.add('1つめ', 'アイデア');
  const packed = Neta.pack();
  assert.equal(packed.list.length, 1);

  await Neta.remove(Neta.list[0].id);
  assert.equal(Neta.pack(), null);                    // 無いときは、バックアップにも入れない
  assert.equal(await Neta.unpack(packed), 1);         // 戻せる
  assert.equal(await Neta.unpack(packed), 0);         // 同じものは、二度足さない
  assert.equal(Neta.count, 1);
  assert.equal(await Neta.unpack({ list: [{ id: 'x', body: 'よそから来たメモ' }] }), 1);
  assert.equal(Neta.count, 2);
  assert.equal(await Neta.unpack('こわれた中身'), 0);
});

test('取り込んだ作品名は、読点や空白で分けない', async () => {
  await reset();
  const it = await Neta.add('ためし', 'アイデア');
  await Neta.edit(it.id, { into: ['雨の日、古本屋にて', '空 の 旅'] });
  assert.deepEqual(Neta.list[0].into, ['雨の日、古本屋にて', '空 の 旅']);
  await Neta.load();                                // 読み直しても、名前はそのまま
  assert.deepEqual(Neta.list[0].into, ['雨の日、古本屋にて', '空 の 旅']);
});

test('バックアップに渡すのは写しで、あとの書き換えが混ざらない', async () => {
  await reset();
  const it = await Neta.add('もとの文', 'アイデア', 'たぐ');
  const pack = Neta.pack();
  await Neta.edit(it.id, { body: '書き直した文', tags: 'べつ' });
  assert.equal(pack.list[0].body, 'もとの文');
  assert.deepEqual(pack.list[0].tags, ['たぐ']);
});
