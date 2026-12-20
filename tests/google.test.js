// Google との連携（js/google.js）の、通信をしない部分のテスト（npm test または node --test tests/google.test.js）
// ログイン画面の URL・戻ってきた返事の確かめ方・multipart の形・Google ドキュメントにする HTML・保存と読み込みの決め方
const test = require('node:test');
const assert = require('node:assert/strict');
require('../js/textstats.js');
require('../js/publish.js');
require('../js/google.js');
const G = globalThis.Tsuzuri.Google;
const CID = '123456789012-abcdefghijklmnopqrstuvwxyz012345.apps.googleusercontent.com';

test('クライアント ID の形', () => {
  assert.ok(G.validClientId(CID));
  assert.ok(G.validClientId('  ' + CID + '\n'), '前後の空白は除いて見る');
  for (const bad of ['', 'abc', 'https://evil.example.com/', CID.replace('.apps.', '.app.'), 'x' + CID, CID + '.evil.com', '123-abc.apps.googleusercontent.com', '123456789012-ABCDEFGHIJKL.apps.googleusercontent.com']) {
    assert.ok(!G.validClientId(bad), bad);
  }
});

test('戻ってくる所（リダイレクト URI）は、index.html を外して末尾を / にする', () => {
  assert.equal(G.redirectUriFrom({ origin: 'https://futenume.github.io', pathname: '/1843/' }), 'https://futenume.github.io/1843/');
  assert.equal(G.redirectUriFrom({ origin: 'https://futenume.github.io', pathname: '/1843/index.html' }), 'https://futenume.github.io/1843/');
  assert.equal(G.redirectUriFrom({ origin: 'http://localhost:8765', pathname: '/index.html' }), 'http://localhost:8765/');
});

test('ログイン画面の URL：決めた値だけを送る（drive.file・response_type=token・state）', () => {
  const u = new URL(G.authUrl(CID, 'https://futenume.github.io/1843/', 'S'.repeat(43), 'a@example.com'));
  assert.equal(u.origin + u.pathname, 'https://accounts.google.com/o/oauth2/v2/auth');
  const q = Object.fromEntries(u.searchParams.entries());
  assert.deepEqual(q, {
    client_id: CID, redirect_uri: 'https://futenume.github.io/1843/', response_type: 'token', scope: 'https://www.googleapis.com/auth/drive.file',
    state: 'S'.repeat(43), include_granted_scopes: 'true', login_hint: 'a@example.com',
  });
  const u2 = new URL(G.authUrl(CID, 'https://x/', 'S'.repeat(43), 'not an email'));
  assert.ok(!u2.searchParams.has('login_hint'), 'メールアドレスの形でなければ、手がかりは付けない');
});

test('戻ってきた URL の # を読む。ログインの返事でなければ何もしない', () => {
  assert.equal(G.parseFragment('#/write/p1'), null, 'ふつうの画面の URL');
  assert.equal(G.parseFragment(''), null);
  assert.equal(G.parseFragment('#access_token=abc'), null, 'state がなければ受け取らない');
  const r = G.parseFragment('#access_token=ya29.a0-xyz&token_type=Bearer&expires_in=3599&scope=https%3A%2F%2Fwww.googleapis.com%2Fauth%2Fdrive.file&state=st');
  assert.deepEqual(r, { state: 'st', token: 'ya29.a0-xyz', expiresIn: 3599, scope: 'https://www.googleapis.com/auth/drive.file', error: '' });
  assert.equal(G.parseFragment('#error=access_denied&state=st').error, 'access_denied');
  assert.equal(G.parseFragment('#state=st&access_token=t').token, 't', '順番が違っても読む');
});

test('返事の確かめ：state・遅すぎる返事・断られた・許可の範囲', () => {
  const now = 1_800_000_000_000;
  const rec = { state: 'x'.repeat(43), at: now - 60_000, cid: CID };
  const ok = { state: rec.state, token: 'ya29.' + 'a'.repeat(40), expiresIn: 3599, scope: 'https://www.googleapis.com/auth/drive.file', error: '' };
  const r = G.checkResponse(ok, rec, now);
  assert.ok(r.ok);
  assert.equal(r.token.t, ok.token);
  assert.equal(r.token.cid, CID);
  assert.equal(r.token.exp, now + (3599 - 60) * 1000, '切れる1分前を期限にする');
  assert.equal(G.checkResponse(Object.assign({}, ok, { state: 'y'.repeat(43) }), rec, now).error, 'state', 'state が違う（こちらから頼んでいない返事）');
  assert.equal(G.checkResponse(ok, null, now).error, 'state', 'ログインに出た記録がない');
  assert.equal(G.checkResponse(Object.assign({}, ok, { state: 'short' }), Object.assign({}, rec, { state: 'short' }), now).error, 'state', '短すぎる state は使わない');
  assert.equal(G.checkResponse(ok, Object.assign({}, rec, { at: now - 31 * 60_000 }), now).error, 'late', '30分より遅い返事');
  assert.equal(G.checkResponse(Object.assign({}, ok, { error: 'access_denied', token: '' }), rec, now).error, 'access_denied');
  assert.equal(G.checkResponse(Object.assign({}, ok, { error: '<script>' }), rec, now).error, 'error', '知らない形のエラーは、そのまま出さない');
  assert.equal(G.checkResponse(Object.assign({}, ok, { token: 'a b' }), rec, now).error, 'token');
  assert.equal(G.checkResponse(Object.assign({}, ok, { scope: 'https://www.googleapis.com/auth/drive.readonly' }), rec, now).error, 'scope', 'drive.file の許可がない');
  const long = G.checkResponse(Object.assign({}, ok, { expiresIn: 10 ** 9 }), rec, now);
  assert.equal(long.token.exp, now + (86400 - 60) * 1000, '期限は長くても1日まで');
});

test('multipart/related の本文（Google の公式ライブラリと同じ形）。区切りは中身に出てこないものにする', () => {
  let n = 0;
  const rand = () => (n++ === 0 ? 'dup' : 'ok');
  const m = G.multipartBody({ name: 'a.json' }, 'text with tsuzuri-dup inside', 'application/json; charset=UTF-8', rand);
  assert.equal(m.type, 'multipart/related; boundary=tsuzuri-ok', '中身に出てくる区切りは選び直す');
  assert.equal(m.body, '--tsuzuri-ok\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n{"name":"a.json"}\r\n' +
    '--tsuzuri-ok\r\nContent-Type: application/json; charset=UTF-8\r\n\r\ntext with tsuzuri-dup inside\r\n--tsuzuri-ok--');
});

test('Google ドキュメントにする HTML：題・話の題・段落・空行・ルビ・字下げ・危ない文字', () => {
  const html = G.buildDocHtml('星を<読む>塔', [
    { title: '第一話 "はじまり"', body: '　|星詠《ほしよ》みの塔。\n\n  ふたつ & 三つ' },
    { title: '', body: '　' },
  ], { ruby: 'paren', author: '作者' });
  assert.match(html, /<title>星を&lt;読む&gt;塔<\/title>/);
  assert.match(html, /<h1>星を&lt;読む&gt;塔<\/h1>\n<p>作者<\/p>/);
  assert.match(html, /<h2>第一話 &quot;はじまり&quot;<\/h2>/);
  assert.match(html, /<p>　星詠（ほしよ）みの塔。<\/p>\n<p><br><\/p>\n<p>&nbsp;&nbsp;ふたつ &amp; 三つ<\/p>/, '空行は空の段落・半角の空白は詰めない');
  assert.match(html, /<h2>無題<\/h2>\n<p>　<\/p>/, '全角の空白だけの行は残す');
  assert.ok(!/《|｜|\|/.test(html.replace(/<[^>]+>/g, '')), 'ルビの記号は残らない');
  assert.match(G.buildDocHtml('t', [{ title: 'c', body: '|漢字《かんじ》' }], { ruby: 'kakuyomu' }), /<p>[|｜]漢字《かんじ》<\/p>/, '投稿サイトの書き方（｜漢字《かんじ》）');
  assert.match(G.buildDocHtml('t', [{ title: 'c', body: '|漢字《かんじ》' }], { ruby: 'plain' }), /<p>漢字<\/p>/, 'ルビを外す');
  assert.ok(!/<h2>/.test(G.buildDocHtml('t', [{ title: 'c', body: 'x' }], { headings: false })), '話の題を見出しにしない');
  const txt = G.buildDocText('題', [{ title: '一', body: '|漢字《かんじ》' }], { ruby: 'paren' });
  assert.equal(txt, '題\n\n\n一\n\n漢字（かんじ）');
});

test('読み込みの一覧：この端末の作品との関係', () => {
  const file = { id: 'f1', version: '5', appProperties: { upd: '100' } };
  assert.equal(G.classify(file, null, null), 'new', 'この端末にない');
  assert.equal(G.classify(file, { updatedAt: 100 }, null), 'same', '更新時刻が同じ');
  assert.equal(G.classify(file, { updatedAt: 200 }, { f: 'f1', v: '5', lu: '200' }), 'same', '前に読み込んでから、どちらも変わっていない');
  assert.equal(G.classify(file, { updatedAt: 300 }, { f: 'f1', v: '5', lu: '200' }), 'local-newer', 'この端末で直した');
  assert.equal(G.classify(file, { updatedAt: 200 }, { f: 'f1', v: '4', lu: '200' }), 'drive-newer', 'ほかの端末が保存した');
  assert.equal(G.classify(file, { updatedAt: 300 }, { f: 'f1', v: '4', lu: '200' }), 'differ', '両方で直した');
  assert.equal(G.classify(file, { updatedAt: 300 }, null), 'differ', '記録がなく、時刻も違う');
  assert.equal(G.classify(file, { updatedAt: 200 }, { f: 'other', v: '5', lu: '200' }), 'differ', '記録が別のファイルのもの');
});

test('保存の決め方：上書きしてよいのは、ドライブが前に保存・読み込みした版のままのときだけ', () => {
  const main = { id: 'f1', version: '5', appProperties: { upd: '100', enc: '0' } };
  assert.equal(G.savePlan(null, 100, null, false), 'create');
  assert.equal(G.savePlan(main, 100, null, false), 'skip', '同じ版がある');
  assert.equal(G.savePlan(main, 100, null, true), 'update', '中身は同じで、パスワードだけかける（失うものはない）');
  assert.equal(G.savePlan(main, 200, { f: 'f1', v: '5', lu: '200' }, false), 'skip', '読み込んだだけ（どちらも変わっていない）なら送り直さない');
  assert.equal(G.savePlan(main, 200, { f: 'f1', v: '5', lu: '200' }, true), 'update', '読み込んだだけで、パスワードのかけ方を変えた');
  assert.equal(G.savePlan(main, 300, { f: 'f1', v: '5', lu: '200' }, false), 'update', 'この端末で直した・ドライブは前のまま');
  assert.equal(G.savePlan(main, 200, { f: 'f1', v: '4', lu: '200' }, false), 'older', 'ほかの端末が新しい版を保存・この端末は直していない');
  assert.equal(G.savePlan(main, 200, { f: 'f1', v: '4', lu: '200' }, true), 'older', 'パスワードのかけ方を変えても、新しい版は上書きしない');
  assert.equal(G.savePlan(main, 300, { f: 'f1', v: '4', lu: '200' }, false), 'copy', '両方で直した → 別のファイル');
  assert.equal(G.savePlan(main, 300, null, false), 'copy', '記録がなく、時刻も違う → 別のファイル');
  assert.equal(G.savePlan(main, 300, { f: 'other', v: '5', lu: '300' }, false), 'copy', '記録が別のファイルのもの → 別のファイル');
});

test('ファイル名から作品名・時刻と大きさの表し方', () => {
  assert.equal(G.titleFromName('星を読む塔.tsuzuri.json'), '星を読む塔');
  assert.equal(G.titleFromName('秘密の章_パスワード付き.tsuzuri.json'), '秘密の章');
  assert.equal(G.titleFromName(''), '無題');
  assert.match(G.stamp(new Date(2026, 11, 20, 7, 5).getTime()), /^12\/20 07:05$/);
  assert.equal(G.stamp('x'), '');
  assert.equal(G.sizeText(500), '1 KB');
  assert.equal(G.sizeText(2048), '2 KB');
  assert.equal(G.sizeText(3 * 1048576), '3.0 MB');
});
