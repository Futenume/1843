/*
 * 綴り — Google との連携（Google でログイン・Google ドライブに保存／読み込み・Google ドキュメントに書き出す）
 *
 * 綴りにはサーバーがないので、ブラウザから Google へ直接つなぐ。
 *  ・ログイン：OAuth 2.0 の「クライアントサイド ウェブ アプリケーション」の流れ（response_type=token）。
 *    Google のログイン画面へ移り、許可されると、アクセストークンが綴りのページの URL の # のあとに付いて戻ってくる。
 *    外のスクリプト（Google Identity Services）は読み込まない（綴りは、自分のファイル以外のスクリプトを動かさない決まり）。
 *  ・許可の範囲は drive.file だけ（綴りが作ったファイルだけを見られる。ドライブのほかのファイルは見えない）。
 *  ・作品は 1 作品 1 ファイル（「綴り」フォルダの「作品名.tsuzuri.json」。中身は「バックアップを書き出す」と同じ形）。
 *    パスワードをかけると、中身を暗号化する（js/secure.js）。
 *  ・この端末の作品は、上書きもしないし消しもしない。ドライブの版がこの端末の版と違うときは、別の作品として読み込む。
 *    ドライブのファイルも、別の端末で更新されていたら上書きせず、別のファイルとして保存する。
 *  ・Google ドキュメントへの書き出しは、HTML をドライブに送って Google ドキュメントに変換させる。
 *
 * 根拠（実際に読んだもの）
 *  ・Google の OpenID の設定（https://accounts.google.com/.well-known/openid-configuration）：
 *    認可の入口 https://accounts.google.com/o/oauth2/v2/auth、response_type に token、返し方に fragment、
 *    取り消しの入口 https://oauth2.googleapis.com/revoke
 *  ・Drive API v3 の定義（https://www.googleapis.com/discovery/v1/apis/drive/v3/rest、2026-12-15 版）：
 *    drive.file の説明、files.create / files.update のアップロード先（/upload/drive/v3/files、multipart）、
 *    files.get の alt=media、about（importFormats・maxImportSizes・user）、File.mimeType（Google ドキュメントの種類で作ると中身を取り込む）、
 *    File.appProperties（このアプリだけが読める印）、File.version（ファイルが変わるたびに増える番号）
 *  ・OAuth2 API v2 の定義：tokeninfo（POST https://www.googleapis.com/oauth2/v2/tokeninfo、audience・issued_to・scope）
 *  ・Google の公式ライブラリ google-auth-library 11.4.1：redirect_uri は登録したものと完全に一致（https・大文字小文字・末尾の / まで）、
 *    state は許可しても断っても # のあとにそのまま返る、include_granted_scopes、取り消しは revoke?token= に POST
 *  ・Google の公式ライブラリ googleapis-common 9.4.2：multipart/related の本文の形（JSON の部分と中身の部分を boundary で区切る）
 *  ・@types/google.accounts：トークンの返事の名前（access_token・expires_in・token_type・scope・state・error）
 *  ・Google の案内（検索結果の要旨）：クライアントサイドの OAuth 2.0（response_type=token、state で CSRF を防ぐ）、
 *    Drive API のスコープ（drive.file は推奨・機密でない）、アップロード（multipart は 5 MB まで向け）、
 *    アプリの対象（テスト中は登録したテストユーザー 100 人まで・未確認の画面が出る・許可は 7 日で切れる）
 */
(function (NS) {
  'use strict';
  const hasWin = typeof window !== 'undefined' && !!window.location && typeof document !== 'undefined';

  const AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
  const API = 'https://www.googleapis.com/drive/v3/';
  const UPLOAD = 'https://www.googleapis.com/upload/drive/v3/';
  const TOKENINFO = 'https://www.googleapis.com/oauth2/v2/tokeninfo';
  const REVOKE = 'https://oauth2.googleapis.com/revoke';
  const SCOPE = 'https://www.googleapis.com/auth/drive.file';
  const FOLDER_MIME = 'application/vnd.google-apps.folder';
  const DOC_MIME = 'application/vnd.google-apps.document';
  const FOLDER_NAME = '綴り';
  const AUTH_KEY = 'tsuzuri.gauth';         // sessionStorage：ログイン画面へ移る前の記録 { state, action, ret, at, cid }
  const RESULT_KEY = 'tsuzuri.gauthResult'; // sessionStorage：戻ってきたときの結果 { ok, action, error }
  const TOKEN_KEY = 'tsuzuri.gtoken';       // sessionStorage：アクセストークン（アプリを閉じると消える）
  const SYNC_KEY = 'tsuzuri.gdrive';        // localStorage：どのファイルにどの版を保存・読み込みしたか（アカウントごと）
  const USER_KEY = 'tsuzuri.gdriveUser';    // localStorage：前にログインしたアカウント（表示と、次のログインの手がかり）
  const AUTH_MAX_AGE = 30 * 60 * 1000;      // ログイン画面に出てから、これより遅く戻ってきたものは受け取らない
  const MAX_DOWNLOAD = 60 * 1024 * 1024;
  const MULTIPART_LIMIT = 5 * 1024 * 1024;  // Google の案内で、multipart のアップロードが向いている大きさ

  // ───── 文字や値を整える小さな関数（Node のテストでも使う） ─────

  /** OAuth のクライアント ID の形か（「数字-英数字.apps.googleusercontent.com」） */
  function validClientId(v) {
    return /^[0-9]{3,40}-[0-9a-z_-]{8,80}\.apps\.googleusercontent\.com$/.test(String(v || '').trim());
  }

  /** ログインのあとに戻ってくる所（登録する「承認済みのリダイレクト URI」）。index.html を外し、末尾を / にする */
  function redirectUriFrom(loc) {
    return String(loc.origin) + String(loc.pathname || '/').replace(/[^/]*$/, '');
  }

  /** Google のログイン画面の URL */
  function authUrl(clientId, redirectUri, state, loginHint) {
    const q = new URLSearchParams({ client_id: clientId, redirect_uri: redirectUri, response_type: 'token', scope: SCOPE, state, include_granted_scopes: 'true' });
    if (loginHint && /^[^\s@]{1,64}@[^\s@]{1,190}$/.test(loginHint)) q.set('login_hint', loginHint);
    return AUTH_URL + '?' + q.toString();
  }

  /** 戻ってきた URL の # のあと（access_token=…&state=… など）を読む。ログインの返事でなければ null */
  function parseFragment(hash) {
    const s = String(hash || '');
    if (!/^#(?:[^#]*&)?(?:access_token|error)=/.test(s)) return null;
    const q = new URLSearchParams(s.slice(1));
    if (!q.has('state')) return null;
    return {
      state: q.get('state') || '',
      token: q.get('access_token') || '',
      expiresIn: parseInt(q.get('expires_in'), 10) || 0,
      scope: q.get('scope') || '',
      error: q.get('error') || '',
    };
  }

  /**
   * 返事を、ログインに出る前の記録と照らして確かめる。
   * 戻り値：{ ok:true, token:{ t, exp, scope, cid } } か { ok:false, error }
   */
  function checkResponse(r, rec, now) {
    if (!r) return { ok: false, error: 'none' };
    if (!rec || typeof rec.state !== 'string' || rec.state.length < 16 || r.state !== rec.state) return { ok: false, error: 'state' };
    if (!(now - (+rec.at || 0) <= AUTH_MAX_AGE)) return { ok: false, error: 'late' };
    if (r.error) return { ok: false, error: /^[a-z_]{1,40}$/.test(r.error) ? r.error : 'error' };
    if (!/^[\x21-\x7e]{10,4096}$/.test(r.token)) return { ok: false, error: 'token' };
    if (r.scope && r.scope.split(/\s+/).indexOf(SCOPE) < 0) return { ok: false, error: 'scope' };
    const life = Math.max(120, Math.min(86400, r.expiresIn || 3600));
    return { ok: true, token: { t: r.token, exp: now + (life - 60) * 1000, scope: r.scope, cid: rec.cid } };
  }

  /** multipart/related の本文（Google の公式ライブラリと同じ形）。boundary が中身に出てこないものを選ぶ */
  function multipartBody(meta, media, mediaType, rand) {
    const json = JSON.stringify(meta);
    let boundary;
    do { boundary = 'tsuzuri-' + rand(); } while (json.indexOf(boundary) >= 0 || media.indexOf(boundary) >= 0);
    const body = '--' + boundary + '\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n' + json + '\r\n' +
      '--' + boundary + '\r\nContent-Type: ' + mediaType + '\r\n\r\n' + media + '\r\n' +
      '--' + boundary + '--';
    return { body, type: 'multipart/related; boundary=' + boundary };
  }

  const escHtml = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  /** 半角の空白が続く所は、HTML で詰められないようにする（全角の空白はそのまま残る） */
  const keepSpaces = (s) => s.replace(/^ +| {2,}/g, (m) => '&nbsp;'.repeat(m.length));

  /**
   * Google ドキュメントにする HTML。題は見出し1、話の題は見出し2、1行を1段落にする。
   * opts: { ruby:'paren'|'kakuyomu'|'plain', headings:bool, author }
   */
  function buildDocHtml(title, chapters, opts) {
    opts = opts || {};
    const fmt = opts.ruby === 'kakuyomu' ? 'kakuyomu' : opts.ruby === 'plain' ? 'plain' : 'paren';
    const P = NS.Publish;
    const out = ['<!DOCTYPE html>', '<html lang="ja"><head><meta charset="utf-8"><title>' + escHtml(title) + '</title></head><body>', '<h1>' + escHtml(title) + '</h1>'];
    if (opts.author) out.push('<p>' + escHtml(opts.author) + '</p>');
    (chapters || []).forEach((c) => {
      if (opts.headings !== false) out.push('<h2>' + escHtml(c.title || '無題') + '</h2>');
      const text = P ? P.convert(c.body || '', fmt, {}).text : String(c.body || '');
      text.split('\n').forEach((ln) => out.push(ln.trim() === '' && !/　/.test(ln) ? '<p><br></p>' : '<p>' + keepSpaces(escHtml(ln)) + '</p>'));
    });
    out.push('</body></html>');
    return out.join('\n');
  }
  /** HTML を取り込めないときのための、ただの文字 */
  function buildDocText(title, chapters, opts) {
    opts = opts || {};
    const fmt = opts.ruby === 'kakuyomu' ? 'kakuyomu' : opts.ruby === 'plain' ? 'plain' : 'paren';
    const P = NS.Publish;
    const parts = [title];
    if (opts.author) parts.push(opts.author);
    (chapters || []).forEach((c) => {
      const body = P ? P.convert(c.body || '', fmt, {}).text : String(c.body || '');
      parts.push(opts.headings !== false ? (c.title || '無題') + '\n\n' + body : body);
    });
    return parts.join('\n\n\n');
  }

  /**
   * ドライブの作品ファイルと、この端末の作品の関係。
   *  new：この端末にない／same：同じ／local-newer：この端末のほうが新しい／drive-newer：ドライブのほうが新しい／differ：違う版
   * rec は、前にこの端末で保存・読み込みしたときの記録 { f:ファイルID, v:ファイルの版, lu:この端末の作品の更新時刻 }
   */
  function classify(file, localMeta, rec) {
    if (!localMeta) return 'new';
    const lu = String(localMeta.updatedAt || 0);
    const du = String(((file && file.appProperties) || {}).upd || '');
    const sameFile = !!rec && rec.f === file.id;
    const driveSame = sameFile && rec.v === String(file.version);
    const localSame = sameFile && rec.lu === lu;
    if (driveSame && localSame) return 'same';
    if (du && du === lu) return 'same';
    if (driveSame) return 'local-newer';
    if (localSame) return 'drive-newer';
    return 'differ';
  }

  /**
   * 保存のときに、ドライブのファイルをどうするか。rec は classify と同じ記録。
   *  create：まだないので作る
   *  skip：同じ版が入っている（前に保存・読み込みしてから、ドライブもこの端末も変わっていない）
   *  update：ドライブは前に保存・読み込みした版のまま（この端末で直した・パスワードのかけ方を変えた）なので、同じファイルを新しい版にする
   *  older：ほかの端末が新しい版を保存していて、この端末では直していない（保存しない。「ドライブから読み込む」で入れられる）
   *  copy：ドライブもこの端末も変わっている（両方で直した）ので、上書きせずに別のファイルにする
   */
  function savePlan(main, localUpd, rec, encrypted) {
    if (!main) return 'create';
    const ap = main.appProperties || {};
    const upd = String(localUpd || 0);
    const sameEnc = (ap.enc === '1') === !!encrypted;
    const sameFile = !!rec && rec.f === main.id;
    const driveSame = sameFile && rec.v === String(main.version);
    const localSame = sameFile && rec.lu === upd;
    if (ap.upd === upd) return sameEnc ? 'skip' : 'update'; // 中身はドライブと同じ（かけ方だけ変えるなら、上書きしても失うものはない）
    if (driveSame) return localSame && sameEnc ? 'skip' : 'update';
    if (localSame) return 'older';
    return 'copy';
  }

  /** 作品ファイルの名前から、作品名を取り出す（一覧に出す） */
  function titleFromName(name) {
    return String(name || '').replace(/\.tsuzuri\.json$/i, '').replace(/_パスワード付き$/, '') || '無題';
  }

  const pad2 = (n) => (n < 10 ? '0' : '') + n;
  /** 「12/20 17:41」の形 */
  function stamp(t) {
    const d = new Date(t);
    if (isNaN(d.getTime())) return '';
    return (d.getMonth() + 1) + '/' + d.getDate() + ' ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes());
  }
  const sizeText = (n) => { n = +n || 0; return n >= 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB'; };

  const pure = { SCOPE, validClientId, redirectUriFrom, authUrl, parseFragment, checkResponse, multipartBody, buildDocHtml, buildDocText, classify, savePlan, titleFromName, stamp, sizeText };

  if (!hasWin) {
    NS.Google = pure;
    return;
  }

  // ───── ここからはブラウザの中だけ ─────
  const UI = NS.UI;
  const { h, btn, toast, modal } = UI;
  const listeners = new Set();
  const emit = () => listeners.forEach((fn) => { try { fn(); } catch (e) { /* 何もしない */ } });

  function ssGet(k) { try { const v = sessionStorage.getItem(k); return v == null ? null : JSON.parse(v); } catch (e) { return null; } }
  function ssSet(k, v) { try { sessionStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } }
  function ssDel(k) { try { sessionStorage.removeItem(k); } catch (e) { /* 何もしない */ } }

  function randomB64(n) {
    const a = new Uint8Array(n);
    crypto.getRandomValues(a);
    let s = '';
    a.forEach((b) => { s += String.fromCharCode(b); });
    return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  const randHex = () => { const a = new Uint8Array(16); crypto.getRandomValues(a); return Array.from(a, (b) => b.toString(16).padStart(2, '0')).join(''); };

  /** ログインの返事（URL の # のあと）を、ほかのスクリプトが読む前に受け取り、URL から消す */
  function takeRedirect() {
    const r = parseFragment(location.hash);
    if (!r) return;
    const rec = ssGet(AUTH_KEY);
    ssDel(AUTH_KEY);
    // URL からトークンを消す（履歴にも残さない）。ログインに出る前の画面（#/write など）に戻す
    const ret = rec && typeof rec.ret === 'string' && /^#\/[a-z]+(?:\/[^#\s]*)?$/.test(rec.ret) ? rec.ret : '';
    try { history.replaceState(null, '', location.pathname + location.search + ret); } catch (e) { location.hash = ret; }
    const res = checkResponse(r, rec, Date.now());
    if (res.ok) {
      ssSet(TOKEN_KEY, res.token);
      ssSet(RESULT_KEY, { ok: true, action: rec.action || 'settings' });
    } else {
      ssSet(RESULT_KEY, { ok: false, error: res.error, action: rec && rec.action });
    }
  }

  // ───── 設定 ─────
  const settings = () => (NS.App && NS.App.settings) || {};
  /** 使える場所か（https のサイトかホーム画面のアプリ。1ファイル版では使えない） */
  function available() {
    return /^https?:$/.test(location.protocol) && window.isSecureContext !== false && !!(window.crypto && crypto.getRandomValues) && typeof fetch === 'function';
  }
  function clientId() { const v = String(settings().googleClientId || '').trim(); return validClientId(v) ? v : ''; }
  function setClientId(v) {
    const s = settings();
    s.googleClientId = String(v || '').trim();
    if (NS.App) NS.App.saveSettings();
    emit();
  }
  const redirectUri = () => redirectUriFrom(location);

  // ───── アクセストークン ─────
  function token() {
    const t = ssGet(TOKEN_KEY);
    if (!t || typeof t.t !== 'string' || !(t.exp > Date.now())) return null;
    if (t.cid && t.cid !== clientId()) return null; // クライアント ID を変えたら、前のトークンは使わない
    return t;
  }
  const signedIn = () => !!token();
  const lastUser = () => { const u = UI.lsGet(USER_KEY, null); return u && typeof u === 'object' ? u : null; };

  /** ログアウト（この端末のトークンを捨て、Google にも取り消しを頼む） */
  async function signOut() {
    const t = ssGet(TOKEN_KEY);
    ssDel(TOKEN_KEY);
    sessionLock = null;
    emit();
    if (t && t.t) {
      try { await fetch(REVOKE + '?token=' + encodeURIComponent(t.t), { method: 'POST', credentials: 'omit', cache: 'no-store', referrerPolicy: 'no-referrer' }); } catch (e) { /* 取り消せなくても、トークンは1時間ほどで切れる */ }
    }
    toast('Google からログアウトしました');
  }

  /** Google のログイン画面へ移る。戻ってきたら action を続ける */
  async function signIn(action) {
    if (!available()) { toast('Google との連携は、公開しているサイトかホーム画面のアプリで使えます', 'error'); return false; }
    const cid = clientId();
    if (!cid) { openSettings(); return false; }
    const App = NS.App;
    if (App && App.project && App.saveState !== 'saved') { try { await App.saveNow(); } catch (e) { /* 保存できなくても、ページを離れるときに聞かれる */ } }
    const state = randomB64(32);
    const ret = /^#\/[a-z]+/.test(location.hash) ? location.hash : '';
    if (!ssSet(AUTH_KEY, { state, action: action || 'settings', ret, at: Date.now(), cid }) || !ssGet(AUTH_KEY)) {
      toast('このブラウザでは、Google にログインできません（一時的な保存ができません）', 'error');
      return false;
    }
    const u = lastUser();
    toast('Google のログイン画面に移ります…');
    if (App) App.leaving = true;
    location.assign(authUrl(cid, redirectUri(), state, u && u.email));
    return true;
  }

  // ───── Google の API ─────
  function gErr(code, message, status) { const e = new Error(message || code); e.code = code; e.status = status || 0; return e; }
  const qs = (o) => { const q = new URLSearchParams(); Object.keys(o).forEach((k) => { if (o[k] !== '' && o[k] != null) q.set(k, o[k]); }); return q.toString(); };

  async function api(method, url, opts) {
    opts = opts || {};
    const tok = token();
    if (!tok) throw gErr('AUTH');
    const headers = Object.assign({ Authorization: 'Bearer ' + tok.t }, opts.headers || {});
    let res;
    try {
      res = await fetch(url, { method, headers, body: opts.body, credentials: 'omit', cache: 'no-store', referrerPolicy: 'no-referrer' });
    } catch (e) {
      throw gErr('NET', navigator.onLine === false ? 'インターネットにつながっていません' : 'Google と通信できませんでした');
    }
    if (res.status === 401) { ssDel(TOKEN_KEY); emit(); throw gErr('AUTH'); }
    if (!res.ok) {
      let msg = '';
      try { const j = await res.json(); msg = (j && j.error && (j.error.message || j.error.status)) || ''; } catch (e) { /* 何もしない */ }
      throw gErr(res.status === 403 ? 'FORBIDDEN' : res.status === 404 ? 'NOT_FOUND' : res.status === 413 ? 'TOO_BIG' : 'HTTP', String(msg).slice(0, 300), res.status);
    }
    if (opts.text) {
      const len = +res.headers.get('content-length') || 0;
      if (len > MAX_DOWNLOAD) throw gErr('TOO_BIG');
      return res.text();
    }
    return res.status === 204 ? null : res.json();
  }
  function multipart(meta, media, mediaType) {
    const m = multipartBody(meta, media, mediaType, randHex);
    return { headers: { 'Content-Type': m.type }, body: new Blob([m.body]) };
  }
  const FILE_FIELDS = 'id,name,version,modifiedTime,size,appProperties';

  /** ログインしたトークンが、この綴りのクライアント ID に出されたものか確かめ、アカウントの名前を覚える */
  async function verify() {
    const tok = token();
    if (!tok) return null;
    if (tok.ok) return tok;
    let info = null;
    try {
      const res = await fetch(TOKENINFO + '?' + qs({ access_token: tok.t }), { method: 'POST', credentials: 'omit', cache: 'no-store', referrerPolicy: 'no-referrer' });
      if (res.ok) info = await res.json();
      else if (res.status === 400 || res.status === 401) { ssDel(TOKEN_KEY); emit(); throw gErr('AUTH'); }
    } catch (e) {
      if (e.code === 'AUTH') throw e;
      info = null; // 確かめる所につながらないときは、state の確かめだけで進める
    }
    if (info) {
      const aud = String(info.audience || info.issued_to || '');
      if (aud && aud !== tok.cid) { ssDel(TOKEN_KEY); emit(); throw gErr('AUDIENCE'); }
      if (info.scope && String(info.scope).split(/\s+/).indexOf(SCOPE) < 0) { ssDel(TOKEN_KEY); emit(); throw gErr('SCOPE'); }
    }
    let user = null;
    try {
      const a = await api('GET', API + 'about?' + qs({ fields: 'user(displayName,emailAddress,permissionId)' }));
      const u = (a && a.user) || {};
      user = { name: String(u.displayName || '').slice(0, 80), email: String(u.emailAddress || '').slice(0, 200), id: String(u.permissionId || '').slice(0, 80) };
    } catch (e) {
      if (e.code === 'AUTH' || e.code === 'FORBIDDEN') throw e;
    }
    const t2 = Object.assign({}, tok, { ok: true, user });
    ssSet(TOKEN_KEY, t2);
    if (user && user.email) UI.lsSet(USER_KEY, user);
    emit();
    return t2;
  }

  /** 「綴り」フォルダの ID（なければ作る） */
  async function folder() {
    const r = await api('GET', API + 'files?' + qs({ q: "mimeType = '" + FOLDER_MIME + "'", fields: 'files(id,name,trashed,createdTime)', pageSize: '100' }));
    const list = ((r && r.files) || []).filter((f) => f && !f.trashed && f.name === FOLDER_NAME)
      .sort((a, b) => String(a.createdTime || '').localeCompare(String(b.createdTime || '')));
    if (list.length) return list[0].id;
    const c = await api('POST', API + 'files?fields=id', {
      headers: { 'Content-Type': 'application/json; charset=UTF-8' },
      body: JSON.stringify({ name: FOLDER_NAME, mimeType: FOLDER_MIME, appProperties: { tsuzuri: 'folder' } }),
    });
    return c.id;
  }

  /** 綴りが保存した作品ファイル（ごみ箱のものは除く） */
  async function listWorkFiles() {
    const out = [];
    let pageToken = '';
    for (let i = 0; i < 20; i++) {
      const r = await api('GET', API + 'files?' + qs({ q: "mimeType != '" + FOLDER_MIME + "'", fields: 'nextPageToken,files(' + FILE_FIELDS + ',trashed)', pageSize: '1000', pageToken }));
      ((r && r.files) || []).forEach((f) => {
        const ap = f && f.appProperties;
        if (f && !f.trashed && ap && ap.tsuzuri === 'work' && typeof ap.pid === 'string' && ap.pid) out.push(f);
      });
      if (!r || !r.nextPageToken) break;
      pageToken = r.nextPageToken;
    }
    return out;
  }

  function createFile(parent, name, text, props) {
    return api('POST', UPLOAD + 'files?' + qs({ uploadType: 'multipart', fields: FILE_FIELDS }),
      multipart({ name, parents: [parent], mimeType: 'application/json', appProperties: props }, text, 'application/json; charset=UTF-8'));
  }
  function updateFile(id, name, text, props) {
    return api('PATCH', UPLOAD + 'files/' + encodeURIComponent(id) + '?' + qs({ uploadType: 'multipart', fields: FILE_FIELDS }),
      multipart({ name, appProperties: props }, text, 'application/json; charset=UTF-8'));
  }
  const download = (id) => api('GET', API + 'files/' + encodeURIComponent(id) + '?alt=media', { text: true });

  // ───── 保存と読み込みの記録（アカウントごと） ─────
  function acct() { const t = token(); return (t && t.user && t.user.id) || 'me'; }
  function syncRec() { const all = UI.lsGet(SYNC_KEY, {}); const r = all && typeof all === 'object' ? all[acct()] : null; return r && typeof r === 'object' ? r : {}; }
  function saveSync(rec) {
    const all = UI.lsGet(SYNC_KEY, {});
    const o = all && typeof all === 'object' ? all : {};
    o[acct()] = rec;
    UI.lsSet(SYNC_KEY, o);
  }

  // ───── 続けてやること（ログインから戻ってきたとき） ─────
  function describe(e) {
    const c = e && e.code;
    if (c === 'AUTH') return 'Google のログインが切れました。もう一度ログインしてください。';
    if (c === 'NET') return e.message;
    if (c === 'AUDIENCE') return 'ログインの確かめに失敗しました（この綴りのクライアント ID に出されたものではありません）。もう一度ログインしてください。';
    if (c === 'SCOPE') return 'ドライブを使う許可がありませんでした。もう一度ログインし、ドライブの項目を許可してください。';
    if (c === 'FORBIDDEN') return 'Google に断られました' + (e.message && e.message !== c ? '（' + e.message + '）' : '') + '。Google Cloud で「Google Drive API」を有効にしたか、テストユーザーに自分のアカウントを入れたかを確かめてください。';
    if (c === 'TOO_BIG') return 'ファイルが大きすぎて送れませんでした。画像や地図を減らすか、パスワードをかけて（縮めて）保存してください。';
    if (c === 'NOT_FOUND') return 'ドライブにファイルが見つかりませんでした（消されたか、移された可能性があります）。';
    if (c === 'NO_IMPORT') return 'Google ドキュメントに変換できませんでした（ドライブが HTML の取り込みに対応していません）。';
    return 'うまくいきませんでした' + (e && e.message ? '（' + String(e.message).slice(0, 200) + '）' : '') + '。';
  }
  const LOGIN_ERRORS = {
    access_denied: 'Google へのログインをやめました。',
    state: 'ログインの確かめに失敗しました（別の画面から戻ってきた可能性があります）。もう一度「Google でログイン」を押してください。',
    late: 'ログインに時間がかかりすぎました。もう一度「Google でログイン」を押してください。',
    scope: 'ドライブを使う許可がありませんでした。もう一度ログインし、ドライブの項目を許可してください。',
  };

  /** 起動が終わったあと（ロックを開けたあと）に呼ぶ（js/app.js） */
  async function afterLaunch() {
    const r = ssGet(RESULT_KEY);
    if (!r) return;
    ssDel(RESULT_KEY);
    if (!r.ok) {
      toast(LOGIN_ERRORS[r.error] || ('Google にログインできませんでした（' + String(r.error || '').slice(0, 40) + '）'), r.error === 'access_denied' ? null : 'error');
      return;
    }
    let tok;
    try { tok = await verify(); } catch (e) { toast(describe(e), 'error'); return; }
    if (!tok) return;
    toast('Google にログインしました' + (tok.user && tok.user.email ? '（' + tok.user.email + '）' : ''));
    runAction(r.action);
  }

  function runAction(action) {
    const a = String(action || '');
    const App = NS.App;
    if (a === 'save-all') return saveAll();
    if (/^save:[\w-]{1,80}$/.test(a)) return saveAll(a.slice(5));
    if (a === 'load') return openLoad();
    const m = a.match(/^doc:([\w-]{1,80}):([\w*-]{1,80})$/);
    if (m) {
      if (App && App.project && App.project.id === m[1]) return openDocExport({ chapterId: m[2] === '*' ? '' : m[2], only: m[2] !== '*' });
      return undefined;
    }
    if (a === 'settings') return openSettings();
    return undefined;
  }

  function openSettings() {
    document.querySelectorAll('.modal-overlay').forEach((o) => o.remove());
    if (NS.App && NS.App.openSettings) NS.App.openSettings('data');
    setTimeout(() => { const el = document.querySelector('.gdrive-settings'); if (el && el.scrollIntoView) el.scrollIntoView({ block: 'start' }); }, 60);
  }

  /** ログインが要る操作をする（ログインしていなければ、ログインして戻ってきてから続ける） */
  async function run(action, fn) {
    if (!available()) { toast('Google との連携は、公開しているサイトかホーム画面のアプリで使えます', 'error'); return; }
    if (!clientId()) { openSettings(); toast('先に、Google の登録で出た「クライアント ID」を入れてください'); return; }
    if (!token()) { await signIn(action); return; }
    try {
      if (!token().ok) await verify();
      await fn();
    } catch (e) {
      await failed(e, action);
    }
  }

  /** run の外で起きた失敗を知らせる（ログインが切れていたら、ログインし直して action を続けるか聞く） */
  async function failed(e, action) {
    if (e && e.code === 'AUTH') {
      if (await UI.confirm('Google のログインが切れました（ログインは1時間ほどで切れます）。もう一度ログインして続けますか？', { title: 'Google ドライブ', okLabel: 'ログインする' })) await signIn(action);
      return;
    }
    console.error(e);
    toast(describe(e), 'error');
  }

  /** 時間のかかる操作の間に出す小さな画面 */
  function busy(text) {
    const msg = h('p', { 'aria-live': 'polite' }, text);
    const close = modal({ title: 'Google ドライブ', body: h('div', { class: 'stack-sm gdrive-busy' }, msg) });
    return { set: (t) => { msg.textContent = t; }, close };
  }

  // ───── ドライブに保存 ─────
  let sessionLock = null; // パスワードから作った鍵（このアプリを開いている間だけ。パスワードそのものは覚えない）

  /** パスワードをかけるか聞く。null：やめた／false：かけない／鍵：かける */
  function chooseLock(count) {
    const S = NS.Secure;
    if (!S || !S.supported()) return Promise.resolve(false);
    const vaultOn = !!(NS.Store && NS.Store.vault && NS.Store.vault.on);
    const last = settings().gdriveLock != null ? settings().gdriveLock !== false : vaultOn;
    return new Promise((resolve) => {
      let done = false;
      const pick = async (locked) => {
        done = true;
        settings().gdriveLock = locked;
        if (NS.App) NS.App.saveSettings();
        if (!locked) { resolve(false); return; }
        if (sessionLock) { resolve(sessionLock); return; }
        const pw = await S.askNewPassword({
          title: 'ドライブに置く作品のパスワード',
          message: 'ほかの端末で読み込むときに、このパスワードを聞きます。',
          account: '綴り（バックアップ）',
          okLabel: 'パスワードをかけて保存',
          warn: 'パスワードはどこにも保存されません（このアプリを開いている間だけ、続けて保存できるように鍵を覚えます）。忘れると、ドライブの作品は誰にも（このアプリにも）開けません。',
        });
        if (!pw) { resolve(null); return; }
        sessionLock = await S.makeKey(pw);
        resolve(sessionLock);
      };
      modal({
        title: 'Google ドライブに保存',
        body: h('div', { class: 'stack-sm' },
          h('p', null, (count > 1 ? `${count}作品` : '作品') + 'を、Google ドライブの「' + FOLDER_NAME + '」フォルダに保存します。'),
          h('p', { class: 'small muted' }, 'パスワードをかけると、中身が暗号化され、パスワードを知らない人（Google を含む）には読めなくなります。' + (vaultOn ? 'アプリのロックをかけているので、パスワードをかけるのがおすすめです。' : '')),
          sessionLock ? h('p', { class: 'small muted' }, 'パスワードをかけるときは、さっき入れたパスワードを使います（アプリを閉じるまで）。') : null,
          h('p', { class: 'small warn-text' }, 'パスワードを忘れると、ドライブの作品は誰にも開けません。パスワードを覚えるアプリなどに控えてください。')),
        onClose: () => { if (!done) resolve(null); },
        actions: [
          { label: 'かけずに保存', ghost: last, primary: !last, onClick: () => { pick(false); } },
          { label: 'パスワードをかけて保存', primary: last, ghost: !last, onClick: () => { pick(true); } },
        ],
      });
    });
  }

  async function payload(p, lock) {
    const json = JSON.stringify({ app: 'tsuzuri', version: 1, project: p }, null, 1);
    if (!lock) return json;
    const box = await NS.Secure.seal(json, lock, 'backup');
    return JSON.stringify({ app: 'tsuzuri', version: 1, encrypted: box });
  }

  /** ids の作品をドライブに保存する。戻り値 { saved, same, older, copies, failed }（作品名の一覧）と savedIds */
  async function saveWorks(ids, lock, bar) {
    const Store = NS.Store;
    const out = { saved: [], same: [], older: [], copies: [], failed: [], savedIds: [] };
    if (bar) bar.set('ドライブの「' + FOLDER_NAME + '」フォルダを確かめています…');
    const parent = await folder();
    const files = await listWorkFiles();
    const rec = syncRec();
    for (let i = 0; i < ids.length; i++) {
      const p = await Store.loadProject(ids[i]);
      if (!p) continue;
      if (bar) bar.set(`保存しています（${i + 1}/${ids.length}）：${p.title}`);
      const mine = files.filter((f) => f.appProperties.pid === p.id);
      const main = mine.find((f) => f.appProperties.kind !== 'copy') || null;
      const plan = savePlan(main, p.updatedAt, rec[p.id], !!lock);
      if (plan === 'skip') {
        rec[p.id] = { f: main.id, v: String(main.version), lu: String(p.updatedAt || 0) };
        out.same.push(p.title);
        out.savedIds.push(p.id);
        continue;
      }
      // 記録は変えない（変えると、次にこの端末で直して保存したとき、ほかの端末の新しい版を上書きしてしまう）
      if (plan === 'older') { out.older.push(p.title); continue; }
      const base = UI.safeFilename(p.title) + (lock ? '_パスワード付き' : '');
      const props = { tsuzuri: 'work', pid: p.id, upd: String(p.updatedAt || 0), enc: lock ? '1' : '0', kind: 'main' };
      try {
        const text = await payload(p, lock);
        if (text.length > MULTIPART_LIMIT * 8) throw gErr('TOO_BIG');
        if (plan === 'copy') {
          await createFile(parent, base + '_' + UI.today() + '_別の版.tsuzuri.json', text, Object.assign({}, props, { kind: 'copy' }));
          out.copies.push(p.title);
        } else {
          const f = plan === 'create' ? await createFile(parent, base + '.tsuzuri.json', text, props) : await updateFile(main.id, base + '.tsuzuri.json', text, props);
          rec[p.id] = { f: f.id, v: String(f.version), lu: String(p.updatedAt || 0) };
          out.saved.push(p.title);
          out.savedIds.push(p.id);
        }
      } catch (e) {
        if (e && (e.code === 'AUTH' || e.code === 'FORBIDDEN' || e.code === 'NET')) { saveSync(rec); throw e; }
        console.error(e);
        out.failed.push(p.title + '：' + describe(e));
      }
      saveSync(rec);
    }
    saveSync(rec);
    return out;
  }

  /** 作品をドライブに保存する（onlyId を渡すとその作品だけ。渡さなければすべての作品） */
  function saveAll(onlyId) {
    return run(onlyId ? 'save:' + onlyId : 'save-all', async () => {
      const App = NS.App;
      if (App && App.project && App.saveState !== 'saved') await App.saveNow();
      const metas = await NS.Store.listProjects();
      const ids = onlyId ? metas.filter((m) => m.id === onlyId).map((m) => m.id) : metas.map((m) => m.id);
      if (!ids.length) { toast('保存する作品がありません'); return; }
      const lock = await chooseLock(ids.length);
      if (lock === null) return;
      const bar = busy('保存の用意をしています…');
      let r;
      try { r = await saveWorks(ids, lock, bar); } finally { bar.close(); }
      if (r.savedIds.length && App && App.markBackup) App.markBackup(r.savedIds);
      UI.lsSet('tsuzuri.gdriveSavedAt', Date.now());
      emit();
      const lines = [];
      if (r.saved.length) lines.push(`${r.saved.length}作品を保存しました。`);
      if (r.same.length) lines.push(`${r.same.length}作品は、ドライブに同じ版があるので、そのままにしました。`);
      if (r.older.length) lines.push(`「${r.older.join('」「')}」は、ほかの端末で保存した新しい版がドライブにあるので、保存しませんでした（この端末では直していません）。「ドライブから読み込む」で、この端末に入れられます。`);
      if (r.copies.length) lines.push(`「${r.copies.join('」「')}」は、ほかの端末でドライブの版が変わっていたので、上書きせずに「別の版」として保存しました。`);
      if (r.failed.length) lines.push('保存できなかった作品：' + r.failed.join('／'));
      if (!r.older.length && !r.copies.length && !r.failed.length) { toast(lines.join('') || '保存しました'); return; }
      modal({ title: 'Google ドライブに保存', body: h('div', { class: 'stack-sm' }, lines.map((t) => h('p', null, t))), actions: [{ label: 'OK', primary: true }] });
      if (App && App.route === 'home' && App.rerenderHome) App.rerenderHome();
    });
  }

  // ───── ドライブから読み込む ─────
  const STATUS = {
    new: ['この端末にない', 'good'],
    same: ['この端末と同じ', 'muted'],
    'local-newer': ['この端末のほうが新しい', 'muted'],
    'drive-newer': ['ドライブのほうが新しい', 'warn'],
    differ: ['この端末の版と違う', 'warn'],
  };

  function openLoad() {
    return run('load', async () => {
      const bar = busy('ドライブの作品を調べています…');
      let files;
      try { files = await listWorkFiles(); } finally { bar.close(); }
      const metas = await NS.Store.listProjects();
      const local = new Map(metas.map((m) => [m.id, m]));
      const rec = syncRec();
      files.sort((a, b) => String(b.modifiedTime || '').localeCompare(String(a.modifiedTime || '')));
      if (!files.length) {
        modal({ title: 'Google ドライブから読み込む', body: h('p', null, 'ドライブには、まだ綴りの作品がありません。読み込みたい作品を持っている端末で「ドライブに保存」を押してください（同じ Google アカウントでログインします）。'), actions: [{ label: 'OK', primary: true }] });
        return;
      }
      const rows = files.map((f) => {
        const st = classify(f, local.get(f.appProperties.pid), rec[f.appProperties.pid]);
        const cb = h('input', { type: 'checkbox', checked: st === 'new' || st === 'drive-newer', disabled: st === 'same' });
        const [label, tone] = STATUS[st];
        const el = h('label', { class: 'gdrive-row' + (st === 'same' ? ' is-same' : '') }, cb,
          h('span', { class: 'gdrive-row-text' },
            h('strong', null, titleFromName(f.name)),
            h('span', { class: 'small muted' }, [stamp(f.modifiedTime), f.size ? sizeText(f.size) : '', f.appProperties.enc === '1' ? 'パスワード付き' : '', f.appProperties.kind === 'copy' ? '別の版' : ''].filter(Boolean).join('・')),
            h('span', { class: 'gdrive-status ' + tone }, label)));
        return { f, st, cb, el };
      });
      const close = modal({
        title: 'Google ドライブから読み込む',
        wide: true,
        body: h('div', { class: 'stack-sm' },
          h('p', { class: 'small muted' }, 'ドライブの「' + FOLDER_NAME + '」フォルダにある、綴りの作品です（新しい順）。この端末の作品は、上書きも削除もしません。この端末の版と違うものは「作品名（ドライブ 月/日 時:分）」という別の作品として読み込みます。'),
          h('div', { class: 'gdrive-list' }, rows.map((r) => r.el)),
          h('p', { class: 'small muted' }, '同じ作品が2つになったら、作品の一覧で中身を確かめ、要らないほうを「…」→「削除」でごみ箱に移せます。')),
        actions: [
          { label: 'キャンセル', ghost: true },
          { label: '選んだ作品を読み込む', primary: true, onClick: () => {
            const pick = rows.filter((r) => r.cb.checked && !r.cb.disabled);
            if (!pick.length) { toast('読み込む作品を選んでください'); return false; }
            close();
            importFiles(pick).catch((e) => failed(e, 'load'));
            return undefined;
          } },
        ],
      });
    });
  }

  async function importFiles(pick) {
    const App = NS.App;
    const Store = NS.Store;
    const rec = syncRec();
    const bar = busy('読み込んでいます…');
    let lastPw = '';
    const done = [];
    const copies = [];
    const failed = [];
    let lastId = null;
    try {
      for (let i = 0; i < pick.length; i++) {
        const { f, st } = pick[i];
        const name = titleFromName(f.name);
        bar.set(`読み込んでいます（${i + 1}/${pick.length}）：${name}`);
        try {
          if (+f.size > MAX_DOWNLOAD) throw gErr('TOO_BIG');
          const text = await download(f.id);
          const data = await App.readBackupText(text, f.name, { tryPw: lastPw, onPw: (pw) => { lastPw = pw; } });
          if (!data) continue; // パスワードを聞かれて、やめた
          const projects = App.backupProjects(data);
          if (!projects.length) throw new Error('作品データが見つかりません');
          for (const q of projects) {
            const isMain = f.appProperties.kind !== 'copy' && q && q.id === f.appProperties.pid;
            const exists = (await Store.listProjects()).some((m) => m.id === q.id);
            const p = await Store.importProject(q, { suffix: '（ドライブ ' + stamp(f.modifiedTime) + '）' });
            lastId = p.id;
            if (exists) copies.push(p.title); else done.push(p.title);
            if (isMain && !exists && st === 'new') rec[q.id] = { f: f.id, v: String(f.version), lu: String(p.updatedAt || 0) };
          }
        } catch (e) {
          if (e && (e.code === 'AUTH' || e.code === 'NET')) throw e;
          console.error(e);
          failed.push(name + '：' + (e && e.code ? describe(e) : e.message));
        }
      }
    } finally {
      bar.close();
      saveSync(rec);
      lastPw = '';
    }
    const total = done.length + copies.length;
    if (App && App.route === 'home' && App.rerenderHome) App.rerenderHome();
    if (copies.length || failed.length) {
      const lines = [];
      if (done.length) lines.push(`${done.length}作品を読み込みました。`);
      if (copies.length) lines.push(`「${copies.join('」「')}」は、この端末に同じ作品（違う版）があるので、別の作品として読み込みました。この端末の作品はそのままです。`);
      if (failed.length) lines.push('読み込めなかった作品：' + failed.join('／'));
      modal({ title: 'Google ドライブから読み込む', body: h('div', { class: 'stack-sm' }, lines.map((t) => h('p', null, t))), actions: [{ label: 'OK', primary: true }] });
    } else if (total) {
      toast(total + '作品を読み込みました');
    }
    if (total === 1 && lastId && App && App.openProject) App.openProject(lastId);
  }

  // ───── Google ドキュメントに書き出す ─────
  let importInfo = null;
  async function docImportType() {
    if (!importInfo) {
      const a = await api('GET', API + 'about?' + qs({ fields: 'importFormats,maxImportSizes' }));
      importInfo = { formats: (a && a.importFormats) || {}, max: (a && a.maxImportSizes) || {} };
    }
    const can = (t) => Array.isArray(importInfo.formats[t]) && importInfo.formats[t].indexOf(DOC_MIME) >= 0;
    return { type: can('text/html') ? 'text/html' : can('text/plain') ? 'text/plain' : '', max: +importInfo.max[DOC_MIME] || 0 };
  }

  async function exportDoc(p, o) {
    const chapters = o.chapterId ? p.chapters.filter((c) => c.id === o.chapterId) : p.chapters;
    const imp = await docImportType();
    if (!imp.type) throw gErr('NO_IMPORT');
    const content = imp.type === 'text/html' ? buildDocHtml(o.title, chapters, o) : buildDocText(o.title, chapters, o);
    const bytes = new Blob([content]).size;
    if (imp.max && bytes > imp.max) throw gErr('TOO_BIG');
    const parent = await folder();
    const name = o.title + (o.chapterId && chapters[0] ? '　' + (chapters[0].title || '') : '');
    const f = await api('POST', UPLOAD + 'files?' + qs({ uploadType: 'multipart', fields: 'id,name,webViewLink' }),
      multipart({ name: name.slice(0, 200), mimeType: DOC_MIME, parents: [parent], appProperties: { tsuzuri: 'doc', pid: p.id } }, content, imp.type + '; charset=UTF-8'));
    const link = f && typeof f.webViewLink === 'string' && /^https:\/\/docs\.google\.com\//.test(f.webViewLink) ? f.webViewLink : '';
    toast('Google ドキュメントにしました（ドライブの「' + FOLDER_NAME + '」フォルダ）', null, link ? { label: '開く', onClick: () => { window.open(link, '_blank', 'noopener,noreferrer'); } } : null);
  }

  function openDocExport(opts) {
    opts = opts || {};
    const App = NS.App;
    const p = App && App.project;
    if (!p) return;
    if (NS.Views && NS.Views.write && NS.Views.write.chapter && NS.Views.write.chapter()) {
      const cur = NS.Views.write.chapter();
      const text = NS.Views.write.getText();
      if (cur && text !== cur.body) { cur.body = text; App.touch(); }
    }
    const DP = Object.assign({ ruby: 'paren', headings: true }, UI.lsGet('tsuzuri.gdocPref', {}));
    const title = h('input', { class: 'input', type: 'text', value: p.title, 'aria-label': '題' });
    const ruby = h('select', { class: 'input', 'aria-label': 'ルビ' },
      [['paren', '（）で書く　漢字（かんじ）'], ['kakuyomu', '投稿サイトの書き方　｜漢字《かんじ》'], ['plain', '外す（漢字だけ）']].map(([v, l]) => h('option', { value: v, selected: DP.ruby === v }, l)));
    const range = h('select', { class: 'input', 'aria-label': '書き出す範囲' },
      h('option', { value: '*' }, `全話（${p.chapters.length}話）`),
      p.chapters.map((c, i) => h('option', { value: c.id, selected: !!opts.only && opts.chapterId === c.id }, `${i + 1}. ${c.title || '無題'}だけ`)));
    const head = h('input', { type: 'checkbox', checked: DP.headings !== false });
    const signed = signedIn();
    modal({
      title: 'Google ドキュメントに書き出す',
      body: h('div', { class: 'stack' },
        h('p', { class: 'small muted' }, 'Google ドライブの「' + FOLDER_NAME + '」フォルダに、Google ドキュメントとして作ります。題は見出し、1行は1段落になります。作るたびに新しいドキュメントができます（前に作ったものは変えません）。'),
        UI.field('題', title),
        h('div', { class: 'grid-2' }, UI.field('ルビ', ruby), UI.field('書き出す範囲', range)),
        h('label', { class: 'check' }, head, '話の題を見出しにする'),
        !clientId() ? h('p', { class: 'small warn-text' }, '先に、設定 → データ の「Google ドライブ」で、Google の登録（クライアント ID）を済ませてください。')
          : !signed ? h('p', { class: 'small muted' }, '押すと Google のログイン画面に移ります。ログインして戻ってきたら、もう一度「Google ドキュメントにする」を押してください。') : null),
      actions: [
        { label: 'キャンセル', ghost: true },
        { label: 'Google ドキュメントにする', primary: true, onClick: () => {
          Object.assign(DP, { ruby: ruby.value, headings: head.checked });
          UI.lsSet('tsuzuri.gdocPref', DP);
          const o = { title: title.value.trim() || p.title, ruby: DP.ruby, headings: DP.headings, author: p.author || '', chapterId: range.value === '*' ? '' : range.value };
          run('doc:' + p.id + ':' + (o.chapterId || '*'), async () => {
            const bar = busy('Google ドキュメントを作っています…');
            try { await exportDoc(p, o); } finally { bar.close(); }
          });
        } },
      ],
    });
  }

  // ───── 登録の手順（Google Cloud） ─────
  function copyBtn(text) {
    return btn('写す', { small: true, ghost: true, onClick: async () => {
      try { await navigator.clipboard.writeText(text); toast('写しました'); } catch (e) { toast('写せませんでした。長押しして選んでください', 'error'); }
    } });
  }
  function showSetup() {
    const origin = location.origin;
    const redirect = redirectUri();
    const val = (label, v) => h('div', { class: 'gdrive-value' }, h('span', { class: 'small muted' }, label), h('code', null, v), copyBtn(v));
    const step = (...kids) => h('li', null, ...kids);
    modal({
      title: 'Google の登録の手順（一度だけ）',
      wide: true,
      body: h('div', { class: 'stack-sm gdrive-setup' },
        h('p', { class: 'small' }, '綴りにはサーバーがないので、あなたの Google アカウントで「綴り用の入口（OAuth クライアント）」を作ります。パソコンのほうが操作しやすいです（スマホでもできます）。20分ほどかかります。'),
        h('ol', null,
          step('ブラウザで Google Cloud コンソール（console.cloud.google.com）を開き、自分の Google アカウントでログインします。はじめてなら、利用規約に同意します。'),
          step('新しいプロジェクトを作ります（名前は「綴り」など）。支払いの情報は入れなくてかまいません。'),
          step('メニュー →「API とサービス」→「ライブラリ」で「Google Drive API」を検索して選び、「有効にする」を押します。'),
          step('メニュー →「Google Auth Platform」を開き、画面の案内に沿って、アプリの名前（「綴り」など）と自分のメールアドレスを入れます。対象（ユーザーの種類）は「外部」を選びます。'),
          step('「対象」で、公開ステータスは「テスト中」のままにし、「テストユーザー」に自分の Google アカウント（Gmail のアドレス）を追加します。テスト中は、ここに入れたアカウントしか使えません。'),
          step('「データアクセス」で、スコープ（許可の範囲）に次のものを追加して保存します。', val('スコープ', SCOPE)),
          step('「クライアント」→「クライアントを作成」→ アプリケーションの種類「ウェブ アプリケーション」を選び、名前（「綴り」など）を入れます。',
            val('「承認済みの JavaScript 生成元」に追加', origin),
            val('「承認済みのリダイレクト URI」に追加（最後の / まで同じに）', redirect),
            '入れたら「作成」を押します。'),
          step('出てきた「クライアント ID」（…apps.googleusercontent.com で終わる文字）を写し、設定 → データ の「クライアント ID」に入れて保存します。「クライアント シークレット」は使いません（どこにも入れないでください）。'),
          step('「Google でログイン」を押します。「Google はこのアプリを確認していません」という画面が出たら、自分で作ったアプリなので、画面の案内に沿って進めてかまいません。')),
        h('p', { class: 'small muted' }, 'テスト中のアプリでは、ログインの許可が7日で切れます。7日ほどたつと、ログインのときにもう一度許可を聞かれます。'),
        h('p', { class: 'small muted' }, 'お金について：Google の説明では、Drive API はふつうの使い方なら追加の費用なしで使えます（上限を超えると止められます）。'),
        h('p', { class: 'small muted' }, 'ほかの端末（スマホ・パソコン）でも、同じクライアント ID を設定 → データ に入れると、同じ Google アカウントでドライブの作品を開けます。')),
      actions: [{ label: '閉じる', primary: true }],
    });
  }

  // ───── 設定画面（データ）に出す所 ─────
  function section() {
    const box = h('div', { class: 'stack-sm gdrive-settings' });
    let drawn = false;
    const fill = () => {
      if (drawn && !box.isConnected) { listeners.delete(fill); return; }
      drawn = true;
      UI.clear(box);
      const parts = [h('h3', { class: 'form-section' }, 'Google ドライブ（Google でログイン）'),
        h('p', { class: 'small muted' }, 'Google でログインすると、作品を自分の Google ドライブに保存して、ほかのスマホやパソコンの綴りで開けます。原稿を Google ドキュメントに書き出すこともできます（書く画面の「書き出し・バックアップ」から）。')];
      if (!available()) {
        parts.push(h('p', { class: 'small muted' }, '1ファイル版（ファイルを直接開いた状態）では使えません。公開しているサイト（https://futenume.github.io/1843/）かホーム画面のアプリで使えます。'));
        UI.append(box, parts);
        return;
      }
      const cid = clientId();
      if (!cid) {
        const input = h('input', { class: 'input', type: 'text', inputmode: 'url', autocomplete: 'off', spellcheck: false, placeholder: '123456789012-xxxx.apps.googleusercontent.com', 'aria-label': 'クライアント ID', value: String(settings().googleClientId || '') });
        const save = () => {
          const v = input.value.trim();
          if (!validClientId(v)) { toast('クライアント ID の形ではありません（…apps.googleusercontent.com で終わる文字です）', 'error'); input.focus(); return; }
          setClientId(v);
          toast('クライアント ID を保存しました');
        };
        input.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); save(); } });
        parts.push(
          h('p', { class: 'small' }, '使う前に一度だけ、Google Cloud で綴り用の登録（OAuth クライアント）が要ります。手順どおりに進めると、最後に「クライアント ID」が出ます。それをここに入れてください。'),
          h('div', { class: 'row wrap' }, btn('登録の手順を見る', { icon: 'info', small: true, onClick: showSetup })),
          UI.field('クライアント ID', input),
          h('div', { class: 'row wrap' }, btn('保存', { icon: 'check', small: true, primary: true, onClick: save })),
          h('p', { class: 'small warn-text' }, '自分で作ったクライアント ID だけを入れてください。人から渡されたものを入れると、その人に作品を読まれるおそれがあります。'));
        UI.append(box, parts);
        return;
      }
      const tok = token();
      const shortId = cid.length > 24 ? cid.slice(0, 10) + '…' + cid.slice(-30) : cid;
      parts.push(h('p', { class: 'small muted gdrive-cid' }, 'クライアント ID：' + shortId + '　',
        btn('変える', { small: true, ghost: true, onClick: async () => {
          if (!await UI.confirm('クライアント ID を消して、入れ直しますか？（ドライブの作品はそのままです）', { title: 'Google ドライブ', okLabel: '入れ直す' })) return;
          ssDel(TOKEN_KEY);
          setClientId('');
        } }),
        btn('登録の手順', { small: true, ghost: true, onClick: showSetup })));
      if (!tok) {
        const u = lastUser();
        parts.push(
          h('div', { class: 'row wrap' }, btn('Google でログイン', { icon: 'globe', primary: true, onClick: () => signIn('settings') })),
          h('p', { class: 'small muted' }, 'Google のログイン画面に移り、終わると綴りに戻ってきます（書いている作品は先に保存します）。' + (u && u.email ? `前回のアカウント：${u.email}` : '')));
      } else {
        const user = tok.user || {};
        const savedAt = UI.lsGet('tsuzuri.gdriveSavedAt', 0);
        parts.push(
          h('p', { class: 'small gdrive-who' }, 'ログイン中：' + ([user.name, user.email ? '（' + user.email + '）' : ''].join('') || 'Google アカウント')),
          h('div', { class: 'row wrap' },
            btn('ドライブに保存', { icon: 'upload', primary: true, onClick: () => saveAll() }),
            btn('ドライブから読み込む', { icon: 'download', onClick: () => openLoad() }),
            btn('ログアウト', { small: true, ghost: true, onClick: () => signOut() })),
          h('p', { class: 'small muted' }, '保存先は、ドライブの「' + FOLDER_NAME + '」フォルダです。綴りが見られるのは、綴りが作ったファイルだけです。ログインは1時間ほどで切れます（切れたあとに押すと、もう一度 Google の画面が出ます）。' + (savedAt ? `前回の保存：${stamp(savedAt)}` : '')));
      }
      UI.append(box, parts);
    };
    listeners.add(fill);
    fill();
    return box;
  }

  takeRedirect();
  // Google の画面から「戻る」で帰ってきたとき（ページがそのまま戻る）は、ページを離れるときの確認を元に戻す
  window.addEventListener('pageshow', (e) => { if (e.persisted && NS.App) NS.App.leaving = false; });

  NS.Google = Object.assign({}, pure, {
    available, clientId, setClientId, token, signedIn, signIn, signOut, afterLaunch, verify,
    saveAll, openLoad, openDocExport, showSetup, section, runAction,
    onChange: (fn) => listeners.add(fn), offChange: (fn) => listeners.delete(fn),
    _test: { saveWorks, listWorkFiles, folder, importFiles, exportDoc, takeRedirect },
  });
})(typeof globalThis !== 'undefined' ? (globalThis.Tsuzuri = globalThis.Tsuzuri || {}) : (window.Tsuzuri = window.Tsuzuri || {}));
