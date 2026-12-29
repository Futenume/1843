// 権利（© の表示・使うときの決まり・投稿サイトの注意書き・AI を使ったときの知らせ方）のテスト
//   node --test tests/rights.test.js
const { test } = require('node:test');
const assert = require('node:assert');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');

globalThis.window = globalThis;
['textstats', 'publish', 'askdata', 'news', 'rights'].forEach((f) => require(`../js/${f}.js`));
const { Rights, Publish, AskData, News } = globalThis.Tsuzuri;
const read = (f) => readFileSync(join(__dirname, '..', f), 'utf8');
const dist = read('dist/tsuzuri.html');
const readme = read('README.md');

test('権利：© の文が、どこでも同じ（アプリ・README・プライバシーポリシー・ページの先頭・1ファイル版）', () => {
  assert.equal(Rights.LINE, '© 2026 不貞腐ヌメラ 無断での複製・再配布はご遠慮ください');
  assert.ok(readme.split('\n').slice(0, 5).some((l) => l.startsWith(Rights.LINE)), 'README の初めの5行');
  assert.ok(readme.split('\n## 権利\n')[1].split('\n## ')[0].includes('\n' + Rights.LINE + '\n'), 'README の「権利」');
  assert.ok(read('privacy.html').includes(`>${Rights.LINE}</p>`), 'privacy.html');
  for (const [name, html] of [['index.html', read('index.html')], ['1ファイル版', dist]]) assert.ok(html.slice(0, 700).includes(Rights.LINE), `${name}の先頭`);
  // ほかの所に、少し違う © の文が無い
  for (const f of ['README.md', 'index.html', 'privacy.html', 'js/rights.js', 'js/app.js', 'js/askdata.js']) {
    for (const m of read(f).matchAll(/©[^<\n]{0,20}/g)) assert.ok(/^© (の|と、|[A-Z]|2026 不貞腐ヌメラ)/.test(m[0]) || /^©[」）]/.test(m[0]), `${f}：${m[0]}`);
  }
});

test('権利：使うときの決まりは、作品は書いた人のもの・自分で使う写しはかまわない・部品にはそれぞれの決まり', () => {
  const [work, , copy, part] = Rights.RULES.map((r) => r.join('：'));
  assert.match(work, /あなたのものです。.*連絡や支払いは要りません/);
  assert.match(copy, /自分の端末に取っておくのは、かまいません。.*別のサイトに置くことは、ご遠慮ください/);
  assert.match(part, /それぞれの決まり/);
  const sec = readme.split('\n## 権利\n')[1].split('\n## ')[0];
  for (const re of [/書いた人のものです/, /かまいません。ほかの人に配ることや、別のサイトに置くことは、ご遠慮ください/, /ライセンス（MIT など）は、付けていません/, /THIRD_PARTY_LICENSES\.txt/]) assert.match(sec, re);
  // README のほかの所で、写して公開することをすすめていない
  assert.doesNotMatch(readme.split('\n## 開発者向け\n')[0], /Settings → Pages/);
  // 「質問する」の答えも、同じことを言う
  const ans = (id) => { const e = AskData.LIST.find((x) => x.id === id); return `${e.q}\n${e.a}`; };
  assert.match(ans('rights-work'), /あなたのものです/);
  assert.match(ans('rights-app'), /ご遠慮ください（© 2026 不貞腐ヌメラ）[\s\S]*1ファイル版などを自分の端末に取っておくのは、かまいません/);
  assert.match(ans('site-official'), /いいえ。/);
});

test('権利：責任についての文が、決めたとおり（1字も違わない）。アプリ・README・「質問する」で同じことを言う', () => {
  const DUTY = '夢筆は、個人が無料で公開しているアプリです。気をつけて作っていますが、いつでも正しく動くことや、作品が消えないことは、お約束できません。作品はあなたの端末の中だけにあり、作者は写しを持っていません。大切な作品は、ときどきバックアップを書き出してください。わざとや大きな不注意があった場合を除き、作者は損害の責任を負いかねます。';
  assert.equal(Rights.DUTY, DUTY);
  assert.deepEqual(Rights.RULES[1], ['責任について', DUTY]);
  const sec = readme.split('\n## 権利\n')[1].split('\n## ')[0];
  assert.ok(sec.includes(`\n- **責任について**：${DUTY}\n`), 'README の「権利」');
  assert.ok(dist.includes(DUTY), '1ファイル版');
  // 「質問する」の答えには、同じ文が、同じ順に、全部ある
  const a = AskData.LIST.find((x) => x.id === 'duty').a.replace(/\n/g, '');
  assert.ok(a.startsWith(DUTY), a);
});

test('権利：ほかの人が作った部品の決まりを、いっしょに配る（オフラインの保存と、1ファイル版の中）', () => {
  const text = read(Rights.PARTS);
  assert.ok(text.length > 20000);
  assert.ok(new RegExp(`"${Rights.PARTS.replace(/[.]/g, '\\.')}": "[0-9a-f]{16}"`).test(read('sw.js')), 'sw.js の一覧');
  const m = dist.match(/<script type="text\/plain" id="third-party">\n([\s\S]*?)\n<\/script>\n/);
  assert.ok(m, '1ファイル版に入っている');
  assert.equal(m[1], text);
  assert.equal(dist.split('<script type="text/plain" id="third-party">').length, 2, '1つだけ');
  assert.ok(dist.indexOf(m[0]) > dist.lastIndexOf('// js/tips.js'), 'ページのいちばん下（スクリプトの中に、まぎれこんでいない）');
  assert.match(dist.slice(dist.indexOf(m[0])), /<\/body>\s*<\/html>\s*$/);
});

test('投稿サイト：公式アプリではないことと、登録商標のことを、決まりどおりに書く', () => {
  const all = Publish.NOTICE.join('');
  assert.match(all, /夢筆は、投稿サイトの公式アプリではありません/);
  for (const n of ['小説家になろう', 'カクヨム', 'アルファポリス', 'pixiv']) assert.ok(all.includes(n), n);
  assert.match(all, /「小説家になろう」は、株式会社ヒナプロジェクトの登録商標です/);
  assert.match(all, /「pixiv」は、ピクシブ株式会社の登録商標です/);
  Publish.NOTICE.forEach((s) => assert.ok(readme.includes(s.replace(/。$/, '')), 'README にも同じ文'));
});

test('投稿サイト：「小説家になろう」を、縮めて書かない（商標の決まり）', () => {
  const short = /(?<!小説家に)なろう/; const bad = [];
  const look = (where, s) => { if (short.test(String(s))) bad.push(`${where}：${s}`); };
  for (const e of AskData.LIST) `${e.q}\n${e.a}`.split('\n').forEach((s) => look('質問する ' + e.id, s));
  for (const n of News.NEWS) for (const t of n.topics) [t.name, ...t.lines.map((l) => l[1])].forEach((s) => look('お知らせ', s));
  look('書き出し先', JSON.stringify(Publish.FORMATS)); look('注意書き', Publish.NOTICE.join(''));
  readme.split('\n').forEach((s) => look('README', s));
  // 画面の文（説明の行と、「…」を探す正規表現は除く）
  for (const f of ['js/app.js', 'js/views/publish-dialog.js', 'js/views/editor.js', 'js/views/import-dialog.js', 'js/tour.js', 'js/tips.js']) {
    read(f).split('\n').filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l)).forEach((l) => look(f, l.replace(/\/\*.*?\*\//g, '').replace(/\s\/\/ .*$/, '')));
  }
  assert.deepEqual(bad, []);
});

test('投稿サイト：AI を使ったときの知らせ方が、どのサイトにもある（公式の決まりへのリンクつき）', () => {
  const HOST = { narou: 'syosetu.com', kakuyomu: 'kakuyomu.jp', alphapolis: 'www.alphapolis.co.jp', pixiv: 'www.pixiv.help' };
  const sites = Object.entries(Publish.FORMATS).filter(([, f]) => f.site);
  assert.deepEqual(sites.map(([k]) => k), Object.keys(HOST));
  assert.match(Publish.AI_CHECKED, /^20\d\d年\d{1,2}月$/);
  for (const [k, f] of sites) {
    const { ai } = f.site;
    assert.ok(ai.tell && ai.own && ai.rows.length >= 2, k);
    const u = new URL(ai.url);
    assert.ok(u.protocol === 'https:' && u.hostname === HOST[k] && !u.search && !u.hash, `${k}：${ai.url}`);
    // 1つの文は、100字まで・「、」は3つまで（ほかの説明と同じ）
    for (const s of [ai.tell, ai.lead, ai.own, ...ai.rows.flat()].join('。').split(/。/)) {
      const t = s.replace(/「[^」]*」/g, 'あ');
      assert.ok(s.length <= 100 && (t.match(/、/g) || []).length <= 3, `${k}：${s}`);
    }
  }
  // 質問の答えにも、4つのサイトがある
  const a = AskData.LIST.find((x) => x.id === 'ai-declare').a;
  for (const [, f] of sites) assert.ok(a.includes(`・${f.label}：`), f.label);
});
