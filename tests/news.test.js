// お知らせ（更新で変わったこと）の中身と、どこまで読んだかの計算のテスト（npm test または node --test tests/news.test.js）
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

require('../js/places.js');
require('../js/news.js');
const NS = globalThis.Tsuzuri;
const N = NS.News;

/** 別の端末で開いたときのように、記録だけを入れ替えて読み込み直す */
function device(first) {
  const ls = new Map(first === undefined ? [] : [[N.KEY, first]]);
  delete require.cache[require.resolve('../js/news.js')];
  const keep = NS.News;
  NS.UI = { lsGet: (k, d) => (ls.has(k) ? ls.get(k) : d), lsSet: (k, v) => { ls.set(k, v); } };
  require('../js/news.js');
  const News = NS.News;
  NS.News = keep;
  return { News, ls };
}

test('並び：いちばん新しいものが先頭。同じ id は無い。id は本当にある日付', () => {
  assert.ok(N.NEWS.length >= 9);
  N.NEWS.forEach((e, i) => {
    const m = /^(\d{4})-(\d{2})-(\d{2})(?:-([2-9]))?$/.exec(e.id);
    assert.ok(m, `id の形：${e.id}`);
    const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
    assert.equal(d.toISOString().slice(0, 10), `${m[1]}-${m[2]}-${m[3]}`, `本当にある日付：${e.id}`);
    if (i) assert.ok(N.NEWS[i - 1].id > e.id, `${N.NEWS[i - 1].id} のほうが、${e.id} より新しい`);
  });
});

test('中身：題・所の名前・種類・開く先・文の長さ', () => {
  for (const e of N.NEWS) {
    assert.ok(e.title.length >= 5 && e.title.length <= 26, `題は26字まで（${e.title.length}）：${e.title}`);
    assert.ok(e.topics.length >= 1);
    assert.equal(new Set(e.topics.map((t) => t.name)).size, e.topics.length, `${e.id}：同じ所の名前が2つある`);
    for (const t of e.topics) {
      assert.ok(t.name && t.name.length <= 18, t.name);
      assert.ok(!t.at || NS.Places.LIST[t.at], `${e.id}「${t.name}」の開く先「${t.at}」が無い`);
      assert.ok(t.lines.length >= 1 && t.lines.length <= 6, `${e.id}「${t.name}」の行の数`);
      const order = t.lines.map(([k]) => Object.keys(N.KINDS).indexOf(k));
      assert.ok(order.every((x) => x >= 0), `${e.id}「${t.name}」の種類`);
      for (const [, s] of t.lines) {
        assert.ok(s.length <= 60, `1行は60字まで（${s.length}）：${s}`);
        assert.match(s, /[。）]$/, `文の終わり：${s}`);
        assert.ok((s.match(/、/g) || []).length <= 3, `「、」が多い：${s}`);
      }
    }
  }
});

test('言葉：読む人に関係のない言葉（作る側の言葉）を使わない', () => {
  const bad = /[A-Za-z]{3,}|バグ|リファクタ|デプロイ|コミット|マージ|ブランチ|キャッシュ|レンダ|DOM|CSS|API|リリース|実装|対応しました|不具合を修正/;
  for (const e of N.NEWS) for (const t of e.topics) for (const s of [e.title, t.name, ...t.lines.map((l) => l[1])]) assert.doesNotMatch(s, bad, s);
});

test('公開した日のお知らせが、抜けていない（docs/requests.md の「公開済み」の日付とくらべる）', () => {
  const md = fs.readFileSync(path.join(__dirname, '..', 'docs', 'requests.md'), 'utf8');
  const part = md.slice(md.indexOf('\n## 公開済み'));
  assert.ok(part.length > 100, '「公開済み」の部分がある');
  const days = new Set([...part.matchAll(/（(\d{4}-\d{2}-\d{2}) 公開/g)].map((m) => m[1]).filter((d) => d >= '2026-12-19'));
  assert.ok(days.size >= 5, '公開した日が読み取れている');
  const told = new Set(N.NEWS.map((e) => e.id.slice(0, 10)));
  assert.deepEqual([...days].filter((d) => !told.has(d)), [], '公開したのに、お知らせに無い日');
});

test('前から使っている端末：新しいほうから2つが新着。一覧を開いたら、もう出ない', () => {
  const { News, ls } = device();
  assert.equal(News.started(), false);
  assert.deepEqual(News.unread(), [], '始める前は、何も新着にしない');
  News.begin(true);
  assert.equal(News.started(), true);
  assert.deepEqual(News.unread().map((e) => e.id), News.NEWS.slice(0, 2).map((e) => e.id));
  News.begin(false); // 2回目は何もしない
  assert.equal(News.unread().length, 2);
  News.markRead();
  assert.deepEqual(News.unread(), []);
  assert.equal(ls.get(News.KEY), News.NEWS[0].id);
  assert.deepEqual([...ls.keys()], ['tsuzuri.newsSeen'], '覚えるのは、これだけ');
});

test('はじめて使う人：新着は出さない。次の更新からは出る', () => {
  const { News, ls } = device();
  News.begin(false);
  assert.deepEqual(News.unread(), []);
  const next = device(ls.get(News.KEY)).News;
  next.NEWS.unshift({ id: '2099-01-01', title: '次の更新', topics: [] });
  assert.deepEqual(next.unread().map((e) => e.id), ['2099-01-01']);
});

test('何回か更新を飛ばしたとき：読んでいないものが、全部新着になる', () => {
  const { News } = device(N.NEWS[4].id);
  News.begin(true);
  assert.deepEqual(News.unread().map((e) => e.id), N.NEWS.slice(0, 4).map((e) => e.id));
  // 同じ日の2つ目も、1つ目より新しいと分かる
  assert.ok('2026-12-24-2' > '2026-12-24' && '2026-12-25' > '2026-12-24-2');
});

test('ほかのタブで読んだら、このタブでも読んだことになる。保存できない端末では、開いている間だけ覚える', () => {
  const { News, ls } = device();
  News.begin(true);
  ls.set(News.KEY, News.NEWS[0].id); // ほかのタブが書いた
  assert.deepEqual(News.unread(), []);
  const off = device().News; NS.UI = { lsGet: (k, d) => d, lsSet: () => {} };
  off.begin(true); assert.equal(off.unread().length, 2);
  off.markRead(); assert.equal(off.unread().length, 0);
});

test('記録がこわれていても止まらない（数・表・空の値は、記録が無いのと同じ）', () => {
  for (const v of [12, { a: 1 }, null, true, ['2026-12-24']]) {
    const { News } = device(v);
    assert.equal(News.started(), false);
    News.begin(true);
    assert.equal(News.unread().length, 2);
  }
  assert.equal(device('').News.unread().length, N.NEWS.length, '空の文字は「まだ何も読んでいない」');
});

test('日付の書き方：今年は月と日だけ。ほかの年は、年も付ける', () => {
  const now = new Date(2026, 11, 24);
  assert.equal(N.day('2026-12-24', now), '12月24日');
  assert.equal(N.day('2026-12-24-2', now), '12月24日');
  assert.equal(N.day('2026-12-04', new Date(2027, 0, 5)), '2026年12月4日');
});
