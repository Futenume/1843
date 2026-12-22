// バックアップの説明の言葉のテスト（npm test または node --test tests/backupguide.test.js）
const test = require('node:test');
const assert = require('node:assert/strict');
require('../js/backupguide.js');
const G = globalThis.Tsuzuri.BackupGuide;
const UA = {
  galaxy: 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36',
  samsung: 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/29.0 Chrome/136.0.0.0 Mobile Safari/537.36',
  androidFx: 'Mozilla/5.0 (Android 15; Mobile; rv:145.0) Gecko/145.0 Firefox/145.0',
  iphone: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Mobile/15E148 Safari/604.1',
  iphoneChrome: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/143.0.0.0 Mobile/15E148 Safari/604.1',
  mac: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Safari/605.1.15',
  winChrome: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36',
  winEdge: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36 Edg/143.0.0.0',
  winFx: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:145.0) Gecko/20100101 Firefox/145.0',
  linux: 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36',
};
const dev = (k, more) => G.device(Object.assign({ userAgent: UA[k], platform: '', maxTouchPoints: 0 }, more));
const all = (d, o) => G.find(d, o).flatMap((w) => [w.title, ...w.steps]).join('\n');

test('端末とブラウザを見分ける', () => {
  assert.deepEqual(dev('galaxy'), { os: 'android', browser: 'chrome', ipad: false });
  assert.deepEqual(dev('samsung'), { os: 'android', browser: 'samsung', ipad: false });
  assert.deepEqual(dev('androidFx'), { os: 'android', browser: 'firefox', ipad: false });
  assert.deepEqual(dev('iphone'), { os: 'ios', browser: 'safari', ipad: false });
  assert.deepEqual(dev('iphoneChrome'), { os: 'ios', browser: 'chrome', ipad: false });
  assert.equal(dev('winEdge').browser, 'edge');
  assert.equal(dev('winFx').browser, 'firefox');
  assert.equal(dev('linux').os, 'other');
  assert.deepEqual(G.device({}), { os: 'other', browser: 'other', ipad: false }, '何も分からなくても落ちない');
});

test('iPad の Safari は Mac のふりをするので、指で触れる点の数で見分ける', () => {
  assert.deepEqual(dev('mac', { platform: 'MacIntel', maxTouchPoints: 5 }), { os: 'ios', browser: 'safari', ipad: true });
  assert.deepEqual(dev('mac', { platform: 'MacIntel', maxTouchPoints: 0 }), { os: 'mac', browser: 'safari', ipad: false });
});

test('見つけ方：Android の Chrome は「︙ → ダウンロード」が1つ目。アプリとして開いていれば、先に Chrome を開く', () => {
  const tab = G.find(dev('galaxy'), { app: false });
  assert.equal(tab[0].title, 'Chrome で見る');
  assert.match(tab[0].steps[0], /右上の ︙/);
  assert.match(tab[0].steps[1], /「ダウンロード」/);
  const app = G.find(dev('galaxy'), { app: true });
  assert.match(app[0].steps[0], /Chrome を開きます/);
  assert.equal(app[0].steps.length, tab[0].steps.length + 1);
  assert.match(all(dev('galaxy')), /Galaxy は「マイファイル」/);
  // Chrome でないブラウザに「右上の ︙」と言い切らない（メニューの場所も形も違う）
  assert.doesNotMatch(all(dev('samsung')), /Chrome|右上/);
  assert.doesNotMatch(all(dev('androidFx')), /Chrome|右上/);
});

test('見つけ方：iPhone・iPad は「ファイル」アプリ、パソコンは「ダウンロード」フォルダ', () => {
  const ip = all(dev('iphone'));
  assert.match(ip, /「ファイル」アプリ/);
  assert.match(ip, /「iCloud Drive」か「この iPhone 内」/);
  assert.match(all(dev('mac', { platform: 'MacIntel', maxTouchPoints: 5 })), /この iPad 内/);
  assert.equal(G.find(dev('iphone'), { app: true }).length, 1, 'アプリとして開いていると、Safari のアドレス欄は無い');
  assert.match(all(dev('winChrome')), /Ctrl ＋ J/);
  assert.match(all(dev('winEdge')), /Ctrl ＋ J/);
  assert.doesNotMatch(all(dev('winFx')), /Ctrl ＋ J/);
  assert.doesNotMatch(all(dev('mac')), /Ctrl/);
});

test('どの端末でも「どこにも送らない」と言い、端末の側でクラウドに写るときのことも隠さない', () => {
  for (const k of Object.keys(UA)) {
    const f = G.faq(dev(k), { app: false });
    assert.match(f, /^どこにも送りません。/, k);
    assert.match(f, /「ダウンロード」フォルダに、ファイルとして入ります/, k);
    assert.match(f, /人に渡さないでください/, k);
    // 1つの文は 100 字まで・「、」は 3 つまで（「使い方」のよくある質問と同じ決まり）
    f.split('\n').flatMap((l) => l.split(/(?<=[。！？])/)).forEach((t) => assert.ok(t.length <= 100 && (t.match(/、/g) || []).length <= 3, `${k}：${t}`));
  }
  assert.match(G.cloudNote(dev('galaxy')), /自分の Google ドライブへ.*夢筆が送るのではありません/s);
  assert.match(G.cloudNote(dev('iphone')), /iCloud.*夢筆が送るのではありません/s);
  assert.equal(G.cloudNote(dev('winChrome')), '', 'パソコンでは言わない（はじめから写す働きは無い）');
  assert.match(G.place(dev('galaxy')), /^この端末/);
  assert.match(G.place(dev('winChrome')), /^このパソコン/);
});

test('説明の中のボタンの名前は、画面のボタンと同じ', () => {
  const fs = require('fs');
  const path = require('path');
  const app = ['js/app.js', 'js/views/home.js'].map((f) => path.join(__dirname, '..', f)).filter((f) => fs.existsSync(f)).map((f) => fs.readFileSync(f, 'utf8')).join('\n');
  const names = [...G.make, ...G.back].flatMap((s) => [...s.matchAll(/\{\{[a-z0-9]+:([^}]+)\}\}|「([^」]*（\.json）|パスワードをかけて書き出す)」/g)].map((m) => m[1] || m[2]));
  assert.ok(names.length >= 4, names.join('・'));
  names.forEach((n) => assert.ok(app.includes(n), `「${n}」が画面にない`));
});
