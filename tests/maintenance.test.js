// 水曜のメンテナンス（js/maintenance.js）：いつするか・いつ知らせるかの計算。画面の動きは tests/e2e-maintenance.js
//   node --test tests/maintenance.test.js
const test = require('node:test');
const assert = require('node:assert');

globalThis.window = globalThis;
const ls = new Map();
globalThis.Tsuzuri = { UI: { lsGet: (k, d) => (ls.has(k) ? JSON.parse(ls.get(k)) : d), lsSet: (k, v) => ls.set(k, JSON.stringify(v)) } };
require('../js/maintenance.js');
const M = globalThis.Tsuzuri.Maintenance;
const MIN = 60000, HOUR = 60 * MIN, DAY = 24 * HOUR;

/** 日本時間の時計を、ブラウザの暦の計算（Intl）で読む：js/maintenance.js とは別のやり方で答え合わせをする */
const fmt = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Tokyo', year: 'numeric', month: '2-digit', day: '2-digit', weekday: 'short', hour: '2-digit', minute: '2-digit', hour12: false });
const japan = (ms) => { const o = {}; fmt.formatToParts(ms).forEach((p) => { o[p.type] = p.value; }); return { day: `${o.year}-${o.month}-${o.day}`, week: o.weekday, time: `${o.hour === '24' ? '00' : o.hour}:${o.minute}` }; };
const WEEK = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

test('決めた時間は、水曜の1回だけ（形が正しい）', () => {
  assert.strictEqual(M.PLAN.day, 3);
  assert.match(M.PLAN.start, /^([01]\d|2[0-3]):[0-5]\d$/);
  assert.ok(M.PLAN.minutes >= 10 && M.PLAN.minutes <= 180);
});

test('どの時刻でも、いちばん近い「もう始まった水曜の回」を返す（年末年始をまたぐ5週間を、7分ごとに）', () => {
  const from = Date.UTC(2026, 11, 13, 15, 0);
  let turns = 0, before = null;
  for (let t = from; t < from + 35 * DAY; t += 7 * MIN) {
    const s = M.slot(t);
    const a = japan(s.from);
    assert.strictEqual(a.week, WEEK[M.PLAN.day]);
    assert.strictEqual(a.time, M.PLAN.start);
    assert.strictEqual(a.day, s.key);
    assert.ok(s.from <= t && t < s.next, new Date(t).toISOString());
    assert.strictEqual(s.next - s.from, 7 * DAY);
    assert.strictEqual(s.to - s.from, M.PLAN.minutes * MIN);
    if (before && before !== s.key) turns++;
    before = s.key;
  }
  assert.strictEqual(turns, 5);
});

test('始まりの瞬間に、次の回に替わる', () => {
  const s = M.slot(Date.UTC(2026, 11, 30, 12));
  assert.strictEqual(s.key, '2026-12-30');
  assert.strictEqual(M.slot(s.from).key, '2026-12-30');
  assert.strictEqual(M.slot(s.from - 1).key, '2026-12-23');
});

test('次に画面を出す回：いまがその時間で、済んでもいず「あとで」も押していなければ、いまの回', () => {
  ls.clear();
  const s = M.slot(Date.UTC(2026, 11, 30, 12));
  assert.strictEqual(M.coming(s.from - 1), s.from);
  assert.strictEqual(M.coming(s.from), s.from);
  assert.strictEqual(M.coming(s.to - 1), s.from);
  assert.strictEqual(M.coming(s.to), s.next);
  ls.set(M.KEY, JSON.stringify(s.key));
  assert.strictEqual(M.coming(s.from + MIN), s.next);
  ls.clear();
  ls.set(M.SKIP, JSON.stringify(s.key));
  assert.strictEqual(M.coming(s.from + MIN), s.next);
  // 前の週の印は、今週には効かない
  ls.clear();
  ls.set(M.KEY, JSON.stringify('2026-12-23'));
  ls.set(M.SKIP, JSON.stringify('2026-12-23'));
  assert.strictEqual(M.coming(s.from + MIN), s.from);
  ls.clear();
});

test('日付の言い方：きょう・あした・それより先は日付（日本時間で数える）', () => {
  const s = M.slot(Date.UTC(2026, 11, 30, 12));
  assert.strictEqual(M.dateOf(s.from), '12月30日（水）');
  assert.strictEqual(M.nearDay(s.from, s.from + 20 * MIN), 'きょう');
  assert.strictEqual(M.nearDay(s.from, s.from - 6 * HOUR), 'あした');
  assert.strictEqual(M.nearDay(s.from, s.from - 2 * DAY), '12月30日（水）');
  assert.strictEqual(M.nearDay(s.next, s.from), '1月6日（水）');
});

test('時間の書き方：始まりと終わり。日本の時間でない端末では「（日本時間）」を付ける', () => {
  const s = M.slot(Date.UTC(2026, 11, 30, 12));
  const real = Date.prototype.getTimezoneOffset;
  try {
    Date.prototype.getTimezoneOffset = () => -540;
    assert.match(M.span(s.from), /^\d{1,2}:\d\d〜\d{1,2}:\d\d$/);
    Date.prototype.getTimezoneOffset = () => 300;
    assert.match(M.span(s.from), /^\d{1,2}:\d\d〜\d{1,2}:\d\d（日本時間）$/);
  } finally { Date.prototype.getTimezoneOffset = real; }
});

test('毎週の点検の道具（tools/weekly.mjs）：調べて並べるだけで、何も変えない', () => {
  const { spawnSync } = require('child_process');
  const fs = require('fs');
  const path = require('path');
  const root = path.join(__dirname, '..');
  const files = ['dist/tsuzuri.html', 'sw.js', 'js/version.js'];
  const before = files.map((f) => fs.statSync(path.join(root, f)).mtimeMs);
  const run = (...a) => { const r = spawnSync('node', [path.join(root, 'tools/weekly.mjs'), ...a, '--no-test'], { encoding: 'utf8' }); assert.strictEqual(r.status, 0, r.stderr); return r.stdout; };
  const a = run('2026-12-30');
  for (const t of ['作り直すファイル', '新人賞の決まり', 'AI の料金の表', '外から持ってきた部品', '大きさ', 'お知らせと要望リスト', '夢筆から開けるアドレス']) assert.ok(a.includes('■ ' + t), t);
  assert.ok(a.includes(M.dateOf(M.slot(Date.UTC(2026, 11, 30, 3)).next)), '次の水曜の日付');
  assert.match(a, /端末に入れるもの (?:[7-9]|1\d)\d個/);
  // 日がたつと、確かめ直すように知らせる
  const b = run('2027-06-01');
  assert.match(b, /▲最後に確かめたのは/);
  assert.match(b, /▲公式の資料を読んだのは/);
  assert.deepStrictEqual(files.map((f) => fs.statSync(path.join(root, f)).mtimeMs), before, 'いまあるファイルに触れない');
});
