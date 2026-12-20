// Google との連携（Google でログイン・ドライブに保存／読み込み・Google ドキュメントに書き出す）の確認（任意）。Playwright が必要です。
//   node tools/build.mjs のあとで python3 -m http.server 8765 &   （リポジトリ直下で）
//   node tests/e2e-google.js
// 本物の Google には一度もつながない。Google のログイン画面・tokeninfo・Drive API を、この中のにせものが受け持つ
// （ページの通信の許可リスト（CSP）は本物のまま。許可していない所へは、にせものにも届かない）。
// ・クライアント ID：形の違うものは断る・保存すると「Google でログイン」が出る・登録の手順に、登録する値（生成元・リダイレクト URI・スコープ）が出る
// ・ログイン：Google の画面へ移り、戻ってくると URL からトークンが消え、押していた操作を続ける。断った・state が違う・別のアプリ向けのトークンは受け取らない
// ・ドライブに保存：1作品1ファイル（「綴り」フォルダ）。変えていなければ送らない・変えたら同じファイルを新しい版に・別の端末で変わっていたら上書きせず「別の版」
// ・パスワードをかけて保存すると、ドライブの中身は暗号化される。別の端末で読み込むときにパスワードを聞く
// ・ドライブから読み込む（別の端末）：この端末にない作品はそのまま入る。同じ版は選べない。違う版は別の作品として入り、元の作品は変わらない
// ・Google ドキュメントに書き出す：HTML を Google ドキュメントの種類で送る（題・話の題・ルビの書き方）。「開く」が出る
// ・ログインが切れたら、もう一度ログインして続けられる。ログアウトすると Google に取り消しを頼む
// ・スマートフォン：横にはみ出さない・押す所は 44px 以上
const { chromium, devices } = require('playwright');
function ok(c, m) { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) process.exitCode = 1; }
const BASE = process.env.BASE_URL || 'http://127.0.0.1:8765/index.html';
const ORIGIN = new URL(BASE).origin;
const REDIRECT = ORIGIN + new URL(BASE).pathname.replace(/[^/]*$/, '');
const CID = '123456789012-abcdefghijklmnopqrstuvwxyz012345.apps.googleusercontent.com';
const SCOPE = 'https://www.googleapis.com/auth/drive.file';
const FOLDER = 'application/vnd.google-apps.folder';
const DOC = 'application/vnd.google-apps.document';
const PW = 'umi-no-soko-de-hoshi-wo-yomu-2026';

/** にせものの Google（ログイン画面・tokeninfo・Drive API）。端末（ブラウザの入れ物）をまたいで同じドライブを持つ */
class FakeGoogle {
  constructor() {
    this.files = new Map();
    this.seq = 0;
    this.tokens = new Set();
    this.log = [];
    this.authRequests = [];
    this.revoked = [];
    this.deny = false;
    this.badAudience = false;
    this.expireNext = false;
    this.user = { displayName: 'テスト 太郎', emailAddress: 'tester@example.com', permissionId: 'perm-1' };
  }
  cors(extra) { return Object.assign({ 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, content-type', 'Access-Control-Allow-Methods': 'GET, POST, PATCH, OPTIONS', 'Access-Control-Expose-Headers': 'content-length' }, extra || {}); }
  json(route, status, obj) { return route.fulfill({ status, headers: this.cors({ 'Content-Type': 'application/json; charset=UTF-8' }), body: JSON.stringify(obj) }); }
  file(f, fields) {
    if (!fields) return f;
    const want = fields.replace(/^.*files\(|\)$/g, '').split(',').map((s) => s.trim());
    const o = {};
    want.forEach((k) => { if (k in f) o[k] = f[k]; });
    return o;
  }
  add(meta, content, contentType) {
    const id = 'f' + (++this.seq);
    const now = new Date(Date.now() + this.seq * 1000).toISOString();
    const f = { id, name: meta.name, mimeType: meta.mimeType || 'application/octet-stream', parents: meta.parents || ['root'], appProperties: meta.appProperties || {}, trashed: false, version: '1', createdTime: now, modifiedTime: now, size: String(Buffer.byteLength(content || '')), content: content || '', contentType: contentType || '' };
    if (f.mimeType === DOC) f.webViewLink = 'https://docs.google.com/document/d/' + id + '/edit';
    this.files.set(id, f);
    return f;
  }
  parseMultipart(req) {
    const ct = req.headers()['content-type'] || '';
    const m = ct.match(/^multipart\/related; boundary=(.+)$/);
    if (!m) throw new Error('multipart/related ではない：' + ct);
    const body = req.postDataBuffer().toString('utf8');
    const parts = body.split('--' + m[1]);
    // ['', meta, media, '--']
    if (parts.length !== 4 || parts[3] !== '--') throw new Error('区切りが合わない');
    const sec = (p) => { const i = p.indexOf('\r\n\r\n'); return { head: p.slice(0, i), body: p.slice(i + 4).replace(/\r\n$/, '') }; };
    const a = sec(parts[1]);
    const b = sec(parts[2]);
    if (!/Content-Type: application\/json; charset=UTF-8/i.test(a.head)) throw new Error('JSON の部分の Content-Type が違う');
    return { meta: JSON.parse(a.body), media: b.body, mediaType: (b.head.match(/Content-Type: (.+)/i) || [])[1] || '' };
  }
  async install(ctx) {
    // Google のログイン画面：許可したことにして、トークンを付けて綴りへ戻す
    await ctx.route(/^https:\/\/accounts\.google\.com\/o\/oauth2\/v2\/auth/, (route) => {
      const u = new URL(route.request().url());
      const q = Object.fromEntries(u.searchParams.entries());
      this.authRequests.push(q);
      const st = encodeURIComponent(q.state || '');
      let frag;
      if (this.deny) frag = 'error=access_denied&state=' + st;
      else {
        const t = 'ya29.fake-' + Math.random().toString(36).slice(2) + '-token';
        this.tokens.add(t);
        frag = 'access_token=' + encodeURIComponent(t) + '&token_type=Bearer&expires_in=3599&scope=' + encodeURIComponent(SCOPE) + '&state=' + st;
      }
      return route.fulfill({ status: 302, headers: { Location: q.redirect_uri + '#' + frag } });
    });
    await ctx.route(/^https:\/\/oauth2\.googleapis\.com\/revoke/, (route) => {
      if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: this.cors() });
      const t = new URL(route.request().url()).searchParams.get('token');
      this.revoked.push(t);
      this.tokens.delete(t);
      return route.fulfill({ status: 200, headers: this.cors(), body: '' });
    });
    await ctx.route(/^https:\/\/www\.googleapis\.com\/oauth2\/v2\/tokeninfo/, (route) => {
      if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: this.cors() });
      const t = new URL(route.request().url()).searchParams.get('access_token');
      if (!this.tokens.has(t)) return this.json(route, 400, { error: 'invalid_token' });
      const aud = this.badAudience ? '999-other.apps.googleusercontent.com' : CID;
      return this.json(route, 200, { audience: aud, issued_to: aud, scope: SCOPE, expires_in: 3500, user_id: '42' });
    });
    await ctx.route(/^https:\/\/www\.googleapis\.com\/(upload\/)?drive\/v3\//, (route) => this.drive(route));
    // 「開く」で開く Google ドキュメントの画面（にせもの）
    await ctx.route(/^https:\/\/docs\.google\.com\//, (route) => route.fulfill({ status: 200, headers: { 'Content-Type': 'text/html; charset=utf-8' }, body: '<!DOCTYPE html><title>Google ドキュメント（にせもの）</title><p>doc</p>' }));
  }
  async drive(route) {
    const req = route.request();
    const method = req.method();
    if (method === 'OPTIONS') return route.fulfill({ status: 204, headers: this.cors() });
    const u = new URL(req.url());
    const auth = req.headers().authorization || '';
    const tok = auth.replace(/^Bearer /, '');
    this.log.push(method + ' ' + u.pathname + u.search);
    if (this.expireNext) { this.expireNext = false; this.tokens.delete(tok); }
    if (!this.tokens.has(tok)) return this.json(route, 401, { error: { code: 401, message: 'Request had invalid authentication credentials.' } });
    const path = u.pathname;
    const fields = u.searchParams.get('fields') || '';
    try {
      if (method === 'GET' && path === '/drive/v3/about') {
        return this.json(route, 200, { user: this.user, importFormats: { 'text/html': [DOC], 'text/plain': [DOC] }, maxImportSizes: { [DOC]: '10485760' } });
      }
      if (method === 'GET' && path === '/drive/v3/files') {
        const q = u.searchParams.get('q') || '';
        let list = [...this.files.values()];
        if (q === "mimeType = '" + FOLDER + "'") list = list.filter((f) => f.mimeType === FOLDER);
        else if (q === "mimeType != '" + FOLDER + "'") list = list.filter((f) => f.mimeType !== FOLDER);
        else throw new Error('知らない q：' + q);
        return this.json(route, 200, { files: list.map((f) => this.file(f, fields)) });
      }
      if (method === 'POST' && path === '/drive/v3/files') {
        const meta = JSON.parse(req.postData() || '{}');
        const f = this.add(meta, '', '');
        return this.json(route, 200, { id: f.id });
      }
      if (method === 'POST' && path === '/upload/drive/v3/files') {
        if (u.searchParams.get('uploadType') !== 'multipart') throw new Error('uploadType が multipart でない');
        const m = this.parseMultipart(req);
        const f = this.add(m.meta, m.media, m.mediaType);
        return this.json(route, 200, this.file(f, fields));
      }
      let mm = path.match(/^\/upload\/drive\/v3\/files\/([\w-]+)$/);
      if (method === 'PATCH' && mm) {
        const f = this.files.get(mm[1]);
        if (!f) return this.json(route, 404, { error: { code: 404, message: 'File not found' } });
        const m = this.parseMultipart(req);
        if (m.meta.parents) throw new Error('更新で parents を送った');
        f.name = m.meta.name || f.name;
        f.appProperties = Object.assign({}, f.appProperties, m.meta.appProperties || {});
        f.content = m.media;
        f.size = String(Buffer.byteLength(m.media));
        f.version = String(+f.version + 1);
        f.modifiedTime = new Date(Date.now() + (++this.seq) * 1000).toISOString();
        return this.json(route, 200, this.file(f, fields));
      }
      mm = path.match(/^\/drive\/v3\/files\/([\w-]+)$/);
      if (method === 'GET' && mm && u.searchParams.get('alt') === 'media') {
        const f = this.files.get(mm[1]);
        if (!f) return this.json(route, 404, { error: { code: 404, message: 'File not found' } });
        return route.fulfill({ status: 200, headers: this.cors({ 'Content-Type': 'application/json' }), body: f.content });
      }
      throw new Error('知らない呼び出し：' + method + ' ' + path);
    } catch (e) {
      console.log('    （にせもののドライブ）' + e.message);
      return this.json(route, 400, { error: { code: 400, message: e.message } });
    }
  }
  works() { return [...this.files.values()].filter((f) => f.appProperties && f.appProperties.tsuzuri === 'work'); }
}

async function open(browser, G, options) {
  const ctx = await browser.newContext(Object.assign({}, options));
  await ctx.addInitScript(() => {
    try { localStorage.setItem('tsuzuri.tourAutoStarted', 'true'); localStorage.setItem('tsuzuri.tutorialVer', '2'); localStorage.setItem('tsuzuri.tourOffered', 'true'); } catch (e) { /* なし */ }
  });
  await G.install(ctx);
  const page = await ctx.newPage();
  await page.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
  const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error' && /Content Security Policy|Refused to connect/.test(m.text())) errs.push(m.text()); });
  await page.goto(BASE);
  await ready(page);
  return { ctx, page, errs };
}
async function ready(page) {
  await page.waitForFunction(() => window.Tsuzuri && window.Tsuzuri.App && window.Tsuzuri.App.route, null, { timeout: 20000 });
  await page.waitForFunction(() => !document.querySelector('#boot') || document.querySelector('#boot.boot-out') || !document.querySelector('#boot').isConnected, null, { timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(500);
}
/** 設定 → データ を開き直す。前の操作のお知らせ（「保存しました」など）は消しておく（次の操作のお知らせと取り違えないように） */
async function openData(page) {
  await page.evaluate(() => {
    document.querySelectorAll('.modal-overlay').forEach((o) => o.remove());
    const t = document.querySelector('#toast');
    if (t) t.className = '';
    window.Tsuzuri.App.openSettings('data');
  });
  await page.waitForSelector('.gdrive-settings');
}
const closeModals = (page) => page.evaluate(() => document.querySelectorAll('.modal-overlay').forEach((o) => o.remove()));
const toastText = (page) => page.evaluate(() => { const t = document.querySelector('#toast'); return t && t.classList.contains('show') ? t.textContent : ''; });
async function waitToast(page, re, ms) {
  const end = Date.now() + (ms || 6000);
  let last = '';
  while (Date.now() < end) { last = await toastText(page); if (re.test(last)) return last; await page.waitForTimeout(80); }
  return last;
}
/** 作品を作る（本文つき）。作った作品の ID */
async function makeWork(page, title, body) {
  return page.evaluate(async ({ title, body }) => {
    const S = window.Tsuzuri.Store;
    const p = S.newProject(title);
    p.chapters[0].title = '第一話';
    p.chapters[0].body = body;
    await S.saveProject(p);
    return p.id;
  }, { title, body });
}
const proj = (page, id) => page.evaluate((id) => window.Tsuzuri.Store.loadProject(id).then((p) => p && { id: p.id, title: p.title, body: p.chapters.map((c) => c.body).join('\n---\n'), updatedAt: p.updatedAt }), id);
const projects = (page) => page.evaluate(() => window.Tsuzuri.Store.listProjects().then((l) => l.map((m) => ({ id: m.id, title: m.title }))));

/** 「Google でログイン」を押して、Google の画面から戻ってくるまで */
async function login(page, buttonName) {
  await Promise.all([
    page.waitForURL((u) => /^https?:\/\/(127\.0\.0\.1|localhost)/.test(u.toString()) && !/access_token/.test(u.toString()), { timeout: 15000 }).catch(() => {}),
    page.getByRole('button', { name: buttonName || 'Google でログイン' }).click(),
  ]);
  await page.waitForLoadState('domcontentloaded');
  await ready(page);
}

async function smallTargets(page, scope) {
  return page.evaluate((scope) => {
    const root = document.querySelector(scope);
    if (!root) return ['（' + scope + ' がない）'];
    const out = [];
    root.querySelectorAll('button, .gdrive-row, input[type="text"], select').forEach((el) => {
      if (el.closest('details:not([open])')) return;
      const r = el.getBoundingClientRect();
      if (!r.width || !r.height) return;
      if (r.height < 43.5) out.push((el.textContent || el.getAttribute('aria-label') || el.tagName).trim().slice(0, 30) + ' ' + Math.round(r.height) + 'px');
    });
    return out;
  }, scope);
}

(async () => {
  const browser = await chromium.launch();
  const G = new FakeGoogle();
  try {
    console.log('PC（1台目の端末）');
    const A = await open(browser, G, { viewport: { width: 1280, height: 860 } });
    const pa = A.page;
    const w1 = await makeWork(pa, '星を読む塔', '　|星詠《ほしよ》みの塔は、海の底にある。\n\n　二つめの段落。');
    const w2 = await makeWork(pa, '短い話', '　ひとこと。');
    await pa.evaluate(() => window.Tsuzuri.App.rerenderHome());

    // クライアント ID
    await openData(pa);
    ok(await pa.locator('.gdrive-settings').getByText('クライアント ID', { exact: false }).first().isVisible(), '設定 → データ に「Google ドライブ」の欄があり、クライアント ID を入れる所がある');
    await pa.getByRole('button', { name: '登録の手順を見る' }).click();
    const setup = await pa.locator('.gdrive-setup').innerText();
    ok(setup.includes(ORIGIN) && setup.includes(REDIRECT) && setup.includes(SCOPE), '登録の手順に、登録する値（JavaScript 生成元・リダイレクト URI・スコープ）が出る：' + REDIRECT);
    ok(/Google Drive API/.test(setup) && /テストユーザー/.test(setup) && /ウェブ アプリケーション/.test(setup) && /クライアント シークレット」は使いません/.test(setup), '手順：Drive API を有効に・テストユーザー・ウェブ アプリケーション・シークレットは使わない');
    await pa.locator('.modal-overlay').last().getByRole('button', { name: '閉じる' }).last().click();
    const cidInput = pa.locator('.gdrive-settings input[aria-label="クライアント ID"]');
    await cidInput.fill('https://evil.example.com/');
    await pa.locator('.gdrive-settings').getByRole('button', { name: '保存' }).click();
    ok(/クライアント ID の形ではありません/.test(await waitToast(pa, /クライアント ID/)), '形の違うクライアント ID は断る');
    await cidInput.fill('  ' + CID + ' ');
    await pa.locator('.gdrive-settings').getByRole('button', { name: '保存' }).click();
    await pa.waitForTimeout(200);
    ok(await pa.getByRole('button', { name: 'Google でログイン' }).isVisible(), 'クライアント ID を保存すると「Google でログイン」が出る');
    ok(await pa.evaluate((c) => JSON.parse(localStorage.getItem('tsuzuri.settings')).googleClientId === c, CID), 'クライアント ID は前後の空白を除いて設定に保存される');

    // 断ったとき
    G.deny = true;
    await login(pa);
    ok(/ログインをやめました/.test(await waitToast(pa, /ログイン/)), 'Google の画面で断ると「ログインをやめました」と出て、ログインしない');
    ok(!(await pa.evaluate(() => window.Tsuzuri.Google.signedIn())), '断ったときは、トークンを持たない');
    G.deny = false;

    // ログイン
    await openData(pa);
    await login(pa);
    const q = G.authRequests[G.authRequests.length - 1];
    ok(q.client_id === CID && q.redirect_uri === REDIRECT && q.response_type === 'token' && q.scope === SCOPE && q.include_granted_scopes === 'true' && q.state && q.state.length >= 32, 'ログイン画面へ送るもの：client_id・redirect_uri（末尾の / まで）・response_type=token・scope=drive.file・state（ランダム）');
    const t1 = await waitToast(pa, /ログインしました/);
    ok(/Google にログインしました（tester@example\.com）/.test(t1), '戻ってくると「Google にログインしました（メールアドレス）」と出る：' + t1);
    ok(!/access_token|state=/.test(pa.url()), 'URL からトークンが消えている：' + pa.url());
    ok(await pa.evaluate(() => !/access_token/.test(location.href) && !/access_token/.test(document.referrer || '')), 'ページの URL・referrer にトークンが残らない');
    await pa.waitForSelector('.gdrive-settings .gdrive-who');
    ok(/テスト 太郎（tester@example\.com）/.test(await pa.locator('.gdrive-who').innerText()), '設定に戻り、ログイン中のアカウントが出る');
    ok(await pa.evaluate(() => !localStorage.getItem('tsuzuri.gtoken') && !!sessionStorage.getItem('tsuzuri.gtoken')), 'トークンは sessionStorage だけ（アプリを閉じると消える。localStorage には置かない）');

    // ドライブに保存（パスワードなし）
    await pa.getByRole('button', { name: 'ドライブに保存' }).click();
    await pa.getByRole('button', { name: 'かけずに保存' }).click();
    await waitToast(pa, /作品を保存しました/);
    const folders = [...G.files.values()].filter((f) => f.mimeType === FOLDER);
    let works = G.works();
    ok(folders.length === 1 && folders[0].name === '綴り', 'ドライブに「綴り」フォルダを作る（1つだけ）');
    ok(works.length === 2 && works.every((f) => f.parents[0] === folders[0].id && f.appProperties.kind === 'main' && f.appProperties.enc === '0' && /\.tsuzuri\.json$/.test(f.name)), '1作品1ファイル（作品名.tsuzuri.json）で「綴り」フォルダに入る');
    const f1 = works.find((f) => f.appProperties.pid === w1);
    const data1 = JSON.parse(f1.content);
    ok(data1.app === 'tsuzuri' && data1.project && data1.project.id === w1 && /星詠/.test(data1.project.chapters[0].body), '中身は「バックアップを書き出す」と同じ形（作品まるごと）');
    ok(f1.contentType === 'application/json; charset=UTF-8', '作品ファイルは JSON（UTF-8）で送る');
    ok(await pa.evaluate((id) => window.Tsuzuri.App.lastBackup(id) > 0, w1), '保存した作品は、バックアップした記録が付く（しばらくバックアップしていないお知らせが消える）');

    // もう一度：変えていなければ送らない
    let uploads = G.log.filter((l) => /^(POST|PATCH) \/upload/.test(l)).length;
    await openData(pa);
    await pa.getByRole('button', { name: 'ドライブに保存' }).click();
    await pa.getByRole('button', { name: 'かけずに保存' }).click();
    ok(/そのままにしました/.test(await waitToast(pa, /そのまま|保存しました/)), '変えていない作品は送らない（「同じ版があるので、そのままにしました」）');
    ok(G.log.filter((l) => /^(POST|PATCH) \/upload/.test(l)).length === uploads, '送った回数が増えていない');

    // 作品を変えて保存：同じファイルを新しい版に
    await pa.evaluate(async (id) => { const S = window.Tsuzuri.Store; const p = await S.loadProject(id); p.chapters[0].body += '\n　三つめの段落（直した）。'; await S.saveProject(p); }, w1);
    await openData(pa);
    await pa.getByRole('button', { name: 'ドライブに保存' }).click();
    await pa.getByRole('button', { name: 'かけずに保存' }).click();
    await waitToast(pa, /保存しました/);
    works = G.works();
    const f1b = works.find((f) => f.appProperties.pid === w1 && f.appProperties.kind === 'main');
    ok(works.length === 2 && f1b.id === f1.id && f1b.version === '2' && /直した/.test(f1b.content), '変えた作品は、同じファイルを新しい版にする（ファイルは増えない）');
    ok(G.log.some((l) => /^PATCH \/upload\/drive\/v3\/files\/f\d+\?uploadType=multipart/.test(l)), '更新は PATCH（multipart）');

    // 2台目の端末：ドライブから読み込む
    console.log('別の端末（2台目）');
    const B = await open(browser, G, { viewport: { width: 1280, height: 860 } });
    const pb = B.page;
    await openData(pb);
    await pb.locator('.gdrive-settings input[aria-label="クライアント ID"]').fill(CID);
    await pb.locator('.gdrive-settings').getByRole('button', { name: '保存' }).click();
    await closeModals(pb);
    await pb.evaluate(() => window.Tsuzuri.App.rerenderHome());
    await pb.waitForTimeout(200);
    ok(await pb.locator('.home-gdrive').isVisible(), 'クライアント ID を入れると、作品の一覧に「Google ドライブ」のボタンが出る');
    await pb.locator('.home-gdrive').click();
    await Promise.all([
      pb.waitForURL((u) => !/access_token/.test(u.toString()) && /127\.0\.0\.1|localhost/.test(u.toString()), { timeout: 15000 }).catch(() => {}),
      pb.locator('.popmenu-item', { hasText: 'ドライブから読み込む' }).click(),
    ]);
    await ready(pb);
    await pb.waitForSelector('.gdrive-list', { timeout: 10000 });
    const rowsB = await pb.locator('.gdrive-row').allInnerTexts();
    ok(rowsB.length === 2 && rowsB.every((t) => /この端末にない/.test(t)), 'ログインして戻ってくると、そのまま「ドライブから読み込む」が開く（2作品・この端末にない）');
    ok(rowsB.some((t) => /星を読む塔/.test(t)) && rowsB.some((t) => /短い話/.test(t)), '一覧に作品名が出る');
    await pb.getByRole('button', { name: '選んだ作品を読み込む' }).click();
    await waitToast(pb, /作品を読み込みました/);
    const b1 = await proj(pb, w1);
    ok(b1 && b1.title === '星を読む塔' && /直した/.test(b1.body), '別の端末に、同じ作品（同じ ID・最新の本文）が入る');
    await openData(pb);
    await pb.getByRole('button', { name: 'ドライブから読み込む' }).click();
    await pb.waitForSelector('.gdrive-list');
    const sameRows = await pb.locator('.gdrive-row.is-same').count();
    ok(sameRows === 2 && await pb.locator('.gdrive-row input:disabled').count() === 2, 'もう一度開くと「この端末と同じ」（選べない）');
    await closeModals(pb);

    // 1台目で直して保存 → 2台目で読み込むと、別の作品として入り、元はそのまま
    await pa.evaluate(async (id) => { const S = window.Tsuzuri.Store; const p = await S.loadProject(id); p.chapters[0].body += '\n　四つめ（1台目で書いた）。'; await S.saveProject(p); }, w1);
    await openData(pa);
    await pa.getByRole('button', { name: 'ドライブに保存' }).click();
    await pa.getByRole('button', { name: 'かけずに保存' }).click();
    await waitToast(pa, /保存しました/);
    // 2台目で、何も直さずに保存 → ドライブのほうが新しい作品は保存しない（別の版も作らない）。読み込んだだけの作品も送り直さない
    const nWorks = G.works().length;
    const mainV = G.works().find((f) => f.appProperties.pid === w1 && f.appProperties.kind === 'main').version;
    const ups = G.log.filter((l) => /^(POST|PATCH) \/upload/.test(l)).length;
    await openData(pb);
    await pb.getByRole('button', { name: 'ドライブに保存' }).click();
    await pb.getByRole('button', { name: 'かけずに保存' }).click();
    await pb.waitForSelector('.modal-overlay .modal-body:has-text("新しい版がドライブにある")', { timeout: 8000 });
    ok(/「星を読む塔」は、ほかの端末で保存した新しい版がドライブにあるので、保存しませんでした/.test(await pb.locator('.modal-overlay .modal-body').last().innerText()), '2台目で直していない作品は、ドライブのほうが新しければ保存しない（そう知らせる）');
    ok(G.works().length === nWorks && G.works().find((f) => f.appProperties.pid === w1 && f.appProperties.kind === 'main').version === mainV, 'ドライブのファイルは増えも変わりもしない（「別の版」も作らない）');
    ok(G.log.filter((l) => /^(POST|PATCH) \/upload/.test(l)).length === ups, '読み込んだだけの作品（短い話）も、送り直さない');
    await closeModals(pb);
    const before = await proj(pb, w1);
    await openData(pb);
    await pb.getByRole('button', { name: 'ドライブから読み込む' }).click();
    await pb.waitForSelector('.gdrive-list');
    const rowNew = pb.locator('.gdrive-row', { hasText: '星を読む塔' });
    ok(/ドライブのほうが新しい/.test(await rowNew.innerText()) && await rowNew.locator('input').isChecked(), '1台目で保存した版は「ドライブのほうが新しい」（はじめから選んである）');
    await pb.getByRole('button', { name: '選んだ作品を読み込む' }).click();
    await pb.waitForSelector('.modal-overlay .modal-body:has-text("別の作品として読み込みました")', { timeout: 8000 });
    const after = await proj(pb, w1);
    const listB = await projects(pb);
    const copyB = listB.find((m) => /^星を読む塔（ドライブ \d+\/\d+ \d\d:\d\d）$/.test(m.title));
    ok(after.body === before.body && after.title === before.title, '2台目の元の作品は、上書きされない（本文も題もそのまま）');
    ok(!!copyB && copyB.id !== w1 && /四つめ/.test((await proj(pb, copyB.id)).body), 'ドライブの版は「作品名（ドライブ 月/日 時:分）」という別の作品として入る');
    await closeModals(pb);

    // 2台目で（古い版のまま）直して保存 → ドライブは別の端末で変わっているので、上書きせず「別の版」
    await pb.evaluate(async (id) => { const S = window.Tsuzuri.Store; const p = await S.loadProject(id); p.chapters[0].body += '\n　2台目で書いた。'; await S.saveProject(p); }, w1);
    const mainBefore = Object.assign({}, G.works().find((f) => f.appProperties.pid === w1 && f.appProperties.kind === 'main'));
    await openData(pb);
    await pb.getByRole('button', { name: 'ドライブに保存' }).click();
    await pb.getByRole('button', { name: 'かけずに保存' }).click();
    await pb.waitForSelector('.modal-overlay .modal-body:has-text("別の版")', { timeout: 8000 });
    const mainAfter = G.works().find((f) => f.appProperties.pid === w1 && f.appProperties.kind === 'main');
    const copies = G.works().filter((f) => f.appProperties.pid === w1 && f.appProperties.kind === 'copy');
    ok(mainAfter.version === mainBefore.version && mainAfter.content === mainBefore.content, 'ドライブの版（1台目が保存したもの）は上書きしない');
    ok(copies.length === 1 && /_別の版\.tsuzuri\.json$/.test(copies[0].name) && /2台目で書いた/.test(copies[0].content), '2台目の版は「…_別の版.tsuzuri.json」という別のファイルになる');
    await closeModals(pb);

    // パスワードをかけて保存 → 別の端末で読み込むときにパスワードを聞く
    console.log('パスワード付き');
    const w3 = await makeWork(pa, '秘密の章', '　まだ誰にも見せない。');
    await openData(pa);
    await pa.getByRole('button', { name: 'ドライブに保存' }).click();
    await pa.getByRole('button', { name: 'パスワードをかけて保存' }).click();
    await pa.waitForSelector('.modal-overlay input[type="password"]');
    const pws = pa.locator('.modal-overlay').last().locator('input[type="password"]');
    const nPw = await pws.count();
    for (let i = 0; i < nPw; i++) await pws.nth(i).fill(PW);
    await pa.locator('.modal-overlay').last().getByRole('button', { name: 'パスワードをかけて保存' }).click();
    await waitToast(pa, /保存しました/, 15000);
    const f3 = G.works().find((f) => f.appProperties.pid === w3);
    ok(!!f3 && f3.appProperties.enc === '1' && /_パスワード付き\.tsuzuri\.json$/.test(f3.name), 'パスワード付きのファイル名・印で保存する');
    ok(!!f3 && !/まだ誰にも見せない/.test(f3.content) && JSON.parse(f3.content).encrypted, 'ドライブの中身は暗号化されている（本文が読めない）');
    const others = G.works().filter((f) => (f.appProperties.pid === w1 || f.appProperties.pid === w2) && f.appProperties.kind === 'main');
    ok(others.length === 2 && others.every((f) => f.appProperties.enc === '1' && JSON.parse(f.content).encrypted), 'パスワードをかけて保存すると、前にかけずに保存した作品も、暗号化した版にする（同じファイルを新しい版に）');
    await openData(pb);
    await pb.getByRole('button', { name: 'ドライブから読み込む' }).click();
    await pb.waitForSelector('.gdrive-list');
    const r3 = pb.locator('.gdrive-row', { hasText: '秘密の章' });
    ok(/パスワード付き/.test(await r3.innerText()), '一覧に「パスワード付き」と出る');
    // ほかの行は外して、秘密の章だけ
    const nRows = await pb.locator('.gdrive-row').count();
    for (let i = 0; i < nRows; i++) { const r = pb.locator('.gdrive-row').nth(i); const cb = r.locator('input'); if (!(await cb.isDisabled()) && await cb.isChecked() && !/秘密の章/.test(await r.innerText())) await cb.uncheck(); }
    if (!(await r3.locator('input').isChecked())) await r3.locator('input').check();
    await pb.getByRole('button', { name: '選んだ作品を読み込む' }).click();
    await pb.waitForSelector('.modal-overlay input[type="password"]', { timeout: 10000 });
    const pwIn = pb.locator('.modal-overlay').last().locator('input[type="password"]').first();
    await pwIn.fill('wrong-password-xx');
    await pb.locator('.modal-overlay').last().getByRole('button', { name: '開く' }).click();
    const wrongMsg = await pb.waitForFunction(() => { const m = document.querySelector('.modal-overlay .pw-form .error-text'); return m && m.textContent.trim(); }, null, { timeout: 15000 }).then((x) => x.jsonValue()).catch(() => '');
    ok(/パスワードが違う/.test(wrongMsg) && await pb.locator('.modal-overlay input[type="password"]').count() > 0, '違うパスワードでは開かない（「パスワードが違う…」と出て、もう一度聞く）');
    await pwIn.fill(PW);
    await pb.locator('.modal-overlay').last().getByRole('button', { name: '開く' }).click();
    await waitToast(pb, /作品を読み込みました/, 15000);
    const b3 = await proj(pb, w3);
    ok(b3 && /まだ誰にも見せない/.test(b3.body), '正しいパスワードで読み込める');

    // Google ドキュメントに書き出す
    console.log('Google ドキュメント');
    await closeModals(pa);
    await pa.evaluate((id) => window.Tsuzuri.App.openProject(id, 'write'), w1);
    await pa.waitForSelector('.editor-input');
    await pa.locator('button[title="書き出し・バックアップ"]').click();
    await pa.locator('.popmenu-item', { hasText: 'Google ドキュメントに書き出す' }).click();
    await pa.waitForSelector('.modal-overlay select[aria-label="ルビ"]');
    await pa.locator('.modal-overlay select[aria-label="ルビ"]').selectOption('paren');
    await pa.getByRole('button', { name: 'Google ドキュメントにする' }).click();
    const tdoc = await waitToast(pa, /Google ドキュメントにしました/, 10000);
    const doc = [...G.files.values()].find((f) => f.mimeType === DOC);
    ok(!!doc && doc.parents[0] === folders[0].id && doc.appProperties.tsuzuri === 'doc' && doc.name === '星を読む塔', 'Google ドキュメントの種類で「綴り」フォルダに作る（題がファイル名）');
    ok(!!doc && /^text\/html; charset=UTF-8$/.test(doc.contentType) && /<h1>星を読む塔<\/h1>/.test(doc.content) && /<h2>第一話<\/h2>/.test(doc.content), 'HTML で送る（題は見出し1・話の題は見出し2）');
    ok(!!doc && /星詠（ほしよ）み/.test(doc.content) && !/《/.test(doc.content), 'ルビは「漢字（かんじ）」の形にする');
    ok(/開く/.test(tdoc) && await pa.locator('#toast.show .toast-action', { hasText: '開く' }).count() === 1, '作ったら「開く」が出る');
    const [popup] = await Promise.all([
      pa.context().waitForEvent('page', { timeout: 5000 }).catch(() => null),
      pa.locator('#toast.show .toast-action', { hasText: '開く' }).click(),
    ]);
    if (popup) await popup.waitForURL(/docs\.google\.com/, { timeout: 5000 }).catch(() => {});
    ok(!!popup && /^https:\/\/docs\.google\.com\/document\/d\/f\d+\/edit/.test(popup.url()), '「開く」で、そのドキュメントを新しいタブで開く：' + (popup ? popup.url() : 'なし'));
    if (popup) await popup.close();

    // ログインが切れたとき → もう一度ログインして続けられる
    console.log('ログインが切れたとき・ログアウト');
    await closeModals(pa);
    G.expireNext = true;
    await openData(pa);
    await pa.getByRole('button', { name: 'ドライブから読み込む' }).click();
    await pa.waitForSelector('.modal-overlay .modal-body:has-text("ログインが切れました")', { timeout: 8000 });
    ok(true, 'ログインが切れていると「もう一度ログインして続けますか？」と聞く');
    await Promise.all([
      pa.waitForURL((u) => !/access_token/.test(u.toString()), { timeout: 15000 }).catch(() => {}),
      pa.getByRole('button', { name: 'ログインする' }).click(),
    ]);
    await ready(pa);
    await pa.waitForSelector('.gdrive-list', { timeout: 10000 });
    ok(await pa.locator('.gdrive-row').count() >= 3, 'ログインし直すと、押していた「ドライブから読み込む」を続ける');
    const lastAuth = G.authRequests[G.authRequests.length - 1];
    ok(lastAuth.login_hint === 'tester@example.com', '2回目からは、前のアカウントを手がかりに渡す（login_hint）');
    await closeModals(pa);

    // 送り主の違う返事は受け取らない（ほかのサイトから、トークン付きの URL で開かされたとき）
    await pa.goto('about:blank');
    await pa.goto(ORIGIN + '/#access_token=ya29.stolen-token-from-elsewhere&token_type=Bearer&expires_in=3599&state=forged-state-value-1234567890');
    await ready(pa);
    ok(/確かめに失敗/.test(await waitToast(pa, /確かめ|ログイン/)), 'こちらから頼んでいない返事（state が違う）は受け取らない');
    ok(!/access_token/.test(pa.url()), 'そのときも URL からトークンを消す');
    ok(await pa.evaluate(() => { const t = JSON.parse(sessionStorage.getItem('tsuzuri.gtoken') || 'null'); return !t || t.t !== 'ya29.stolen-token-from-elsewhere'; }), '偽のトークンは覚えない');

    // 別のアプリ向けのトークン（tokeninfo の audience が違う）は使わない
    await pa.evaluate(() => sessionStorage.removeItem('tsuzuri.gtoken'));
    G.badAudience = true;
    await openData(pa);
    await login(pa);
    ok(/確かめに失敗/.test(await waitToast(pa, /確かめ|ログイン/)), 'ほかのクライアント ID に出されたトークンは使わない');
    ok(!(await pa.evaluate(() => window.Tsuzuri.Google.signedIn())), 'そのときはログインしていない扱い');
    G.badAudience = false;

    // ログアウト
    await openData(pa);
    await login(pa);
    await waitToast(pa, /ログインしました/);
    const tokNow = await pa.evaluate(() => JSON.parse(sessionStorage.getItem('tsuzuri.gtoken')).t);
    await openData(pa);
    await pa.locator('.gdrive-settings').getByRole('button', { name: 'ログアウト' }).click();
    await waitToast(pa, /ログアウトしました/);
    ok(G.revoked.includes(tokNow), 'ログアウトすると、Google にトークンの取り消しを頼む');
    ok(await pa.getByRole('button', { name: 'Google でログイン' }).isVisible() && !(await pa.evaluate(() => sessionStorage.getItem('tsuzuri.gtoken'))), 'ログアウトすると、トークンを捨てて「Google でログイン」に戻る');

    ok(A.errs.length === 0, '1台目：ページのエラー・通信の許可（CSP）の違反なし ' + A.errs.slice(0, 3).join(' / '));
    ok(B.errs.length === 0, '2台目：ページのエラー・通信の許可（CSP）の違反なし ' + B.errs.slice(0, 3).join(' / '));
    await A.ctx.close();
    await B.ctx.close();

    // スマートフォン
    console.log('スマートフォン（Pixel 7）');
    const C = await open(browser, G, devices['Pixel 7']);
    const pc = C.page;
    await openData(pc);
    await pc.locator('.gdrive-settings').scrollIntoViewIfNeeded();
    const over1 = await pc.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    ok(over1 <= 0, '設定の「Google ドライブ」の欄で、横にはみ出さない');
    const st1 = await smallTargets(pc, '.gdrive-settings');
    ok(st1.length === 0, '押す所・入れる所は 44px 以上（クライアント ID の欄）' + (st1.length ? '：' + st1.join(', ') : ''));
    await pc.locator('.gdrive-settings input[aria-label="クライアント ID"]').fill(CID);
    await pc.locator('.gdrive-settings').getByRole('button', { name: '保存' }).click();
    await pc.waitForTimeout(150);
    await pc.locator('.gdrive-settings').getByRole('button', { name: '登録の手順' }).click();
    await pc.waitForSelector('.gdrive-setup');
    const over2 = await pc.evaluate(() => Math.max(...[...document.querySelectorAll('.gdrive-setup code')].map((c) => c.getBoundingClientRect().right)) - window.innerWidth);
    ok(over2 <= 0, '登録の手順の長い値（リダイレクト URI など）も、画面からはみ出さない');
    await closeModals(pc);
    await openData(pc);
    await login(pc);
    await waitToast(pc, /ログインしました/);
    await openData(pc);
    const st3 = await smallTargets(pc, '.gdrive-settings');
    ok(st3.length === 0, '押す所は 44px 以上（ログイン中の「ドライブに保存」など）' + (st3.length ? '：' + st3.join(', ') : ''));
    await pc.getByRole('button', { name: 'ドライブから読み込む' }).click();
    await pc.waitForSelector('.gdrive-list');
    const over3 = await pc.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    ok(over3 <= 0, '「ドライブから読み込む」の一覧で、横にはみ出さない');
    const st2 = await smallTargets(pc, '.gdrive-list');
    ok(st2.length === 0, '一覧の行は 44px 以上' + (st2.length ? '：' + st2.join(', ') : ''));
    ok(C.errs.length === 0, 'スマートフォン：ページのエラーなし ' + C.errs.slice(0, 3).join(' / '));
    await C.ctx.close();
  } catch (e) {
    console.error(e);
    process.exitCode = 1;
  } finally {
    await browser.close();
  }
  console.log(process.exitCode ? '失敗があります' : 'すべて成功');
})();
