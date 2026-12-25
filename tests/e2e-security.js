// セキュリティの確認（任意）。Playwright が必要です。
//   python3 -m http.server 8765 &   （リポジトリ直下で） と  node tools/build.mjs のあとに
//   node tests/e2e-security.js
// ・CSP（コンテンツ セキュリティ ポリシー）の違反が出ないこと（通常版・1ファイル版）
// ・ネット辞書の返答に危ない URL や HTML が混じっても、使わない・実行しないこと
// ・細工したバックアップを読み込んでも、HTML が実行されず、__proto__ などで仕組みを書き換えられないこと
// ・Trusted Types：innerHTML へ文字列を直接入れられない（HTML は UI.setHTML だけ。危ないタグ・属性は取り除く）
// ・AI の APIキー：パスワードで暗号化してしまい、画面にもブラウザの保存領域にも平文で残らない
// ・パスワード付きのバックアップ：中身が読めず、違うパスワードや書き換えたファイルでは開かない
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const os = require('os');
const BASE = process.env.BASE_URL || 'http://127.0.0.1:8765/index.html';
const DIST = 'file://' + path.join(__dirname, '..', 'dist', 'tsuzuri.html');
function ok(c, m) { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) process.exitCode = 1; }
const FAKE = fs.readFileSync(path.join(__dirname, 'e2e-ai-mock.js'), 'utf8').match(/const FAKE = `([\s\S]*?)`;/)[1];
const X = '<img src=x onerror="window.__xss=(window.__xss||0)+1">';
const evil = JSON.parse(JSON.stringify({ app: 'tsuzuri', version: 1, project: {
  id: 'p"><svg onload=alert(1)>', title: X + '作品', chapters: [{ id: 'c1', title: X, body: '本文 ' + X + ' |漢字《' + X + '》', snapshots: 'x', ignored: 5 }, 42, null],
  entries: [{ id: 'e1', type: 'character', name: X, aliases: [X, 3], color: 'red;background:url(https://evil.example/leak)', fields: { role: X, age: 17 }, relations: [{ targetId: 'e1', calls: X }], custom: [{ k: X, v: X }], art: { src: 'javascript:alert(1)', w: 5, h: 5 } }, { id: 'e2', type: 'creature', name: X, fields: { kind: X, length: X + '40m', looks: X }, figure: { preset: '<svg onload=alert(1)>', color: '"/><script>window.__xss=5</script>', belly: 'url(javascript:alert(1))', neck: 'x', horns: X, view: 'xray', source: '<b>' }, art: { src: 'data:image/svg+xml;base64,PHN2ZyBvbmxvYWQ9YWxlcnQoMSk+', w: 10, h: 10 }, pins: [{ x: 0.5, y: '0.5', t: X }, { x: 'NaN', y: 1, t: 'x' }, 'bad', { x: 99, y: -99, t: { a: 1 } }] }, { id: 'e3', type: 'creature', name: 'b', fields: {}, art: { src: 'data:image/png;base64,AAAA" onerror="window.__xss=6', w: 1, h: 1 } }, 'bad'],
  ideas: [{ id: 'i1', body: X, kind: '読み方', word: X, reading: X, tags: [X], color: 'url(javascript:alert(1))' }],
  rules: { ng: [{ word: X, reason: X, suggestion: X, scope: 'evil' }, 'x'], style: 'nope', world: X, narrator: '<b>', setting: { kind: 'planet', name: X, gravity: 'x', moons: 1e9, atmosphere: '<svg>', water: 'none', elements: [{ name: X, desc: X }, 3], note: X } },
  timeline: [{ when: X, title: X, desc: X, place: '"><img src=x onerror="window.__xss=7">', row: '"><svg onload=alert(1)>', sync: X, kind: '"><svg onload=alert(1)>' }, { when: X, title: X, desc: X, place: 'e2', row: 'w2', sync: 's1', kind: 'k1' }],
  timelineKinds: [{ id: 'k1', name: X, color: '"><img src=x onerror="window.__xss=8">', shape: X, line: 'yes' }, { id: '__proto__', name: { toString: 'x' }, color: 'red', shape: 'star', line: true }, { id: 'k1', name: 'あ'.repeat(5000) }, 'bad', null, ...Array.from({ length: 200 }, (_, i) => ({ id: 'z' + i, name: 'x' }))],
  timelineRows: [{ id: 'w1', name: X, cal: { kind: 'own', n: 3, days: [30, 'x', 1e9], names: X } }, { id: 'w2', name: { toString: 'x' }, cal: { kind: 'own', n: 2, days: 30, names: ['<img src=x onerror="window.__xss=9">', { toString: 'x' }, 'あ'], extra: X } }, { id: '"><svg onload=alert(1)>', name: 'x', cal: { kind: X } }, 'bad', null], timelineRowsOld: 'not-an-array',
  timelineCal: { kind: 'own', n: 1e9, days: 30, names: Array.from({ length: 5000 }, () => X) },
  plot: { columns: [{ id: 'col1', title: X }], cards: [{ id: 'k1', columnId: 'col1', title: X, body: X, color: 'expression(alert(1))' }] },
  maps: 'not-an-array', goal: { daily: 'abc', total: -5 }, log: [1, 2],
  mapImages: [{ id: 'm1', name: X, src: 'javascript:alert(1)', w: 5, h: 5 }, { id: 'm2', name: X, src: 'data:image/svg+xml;base64,PHN2ZyBvbmxvYWQ9YWxlcnQoMSk+', w: 5, h: 5 }, { id: '"><b>', name: 'x', src: 'data:image/png;base64,AAAA', w: 1, h: 1 }, { id: 'm4', name: X, src: 'data:image/png;base64,iVBORw0KGgo=', w: 'x', h: 9e9 }, 'bad'],
} }));
// __proto__ は JSON の文字列として直接入れる
const text = JSON.stringify(evil).replace('"app":"tsuzuri"', '"app":"tsuzuri","__proto__":{"polluted":"yes"},"constructor":{"prototype":{"polluted2":"yes"}}').replace('"title":', '"__proto__":{"isAdmin":true},"title":');
const evilPath = path.join(os.tmpdir(), 'tsuzuri-evil-' + process.pid + '.tsuzuri.json');
fs.writeFileSync(evilPath, text);

(async () => {
  console.log('CSP とネット辞書');
  const browser = await chromium.launch();
  for (const url of [BASE, DIST]) {
    console.log(url.startsWith('file') ? '1ファイル版' : '通常版');
    const page = await browser.newPage({ viewport: { width: 1280, height: 820 }, serviceWorkers: 'block' });
    await page.addInitScript(() => { try { localStorage.setItem('tsuzuri.tourAutoStarted', 'true'); localStorage.setItem('tsuzuri.tutorialVer', '4'); localStorage.setItem('tsuzuri.tipsOff', 'true'); } catch (e) { /* なし */ } }); // 初回のツアーは出さない
    const errs = [];
    page.on('pageerror', (e) => errs.push(e.message));
    await page.addInitScript(() => { window.__csp = []; document.addEventListener('securitypolicyviolation', (e) => window.__csp.push(e.violatedDirective + ' ' + (e.blockedURI || '') + ' ' + (e.sourceFile || '') + ':' + e.lineNumber)); });
    await page.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.fulfill({ status: 200, contentType: 'text/css', body: '' }));
    // 通常版：AI のライブラリ（js/vendor）を、テスト用の偽物に差し替える
    await page.route(/\/js\/vendor\/anthropic-sdk\.js/, (r) => r.fulfill({ status: 200, contentType: 'application/javascript', headers: { 'access-control-allow-origin': '*' }, body: FAKE }));
    // 1ファイル版：ライブラリはファイルの中に入っている（本物）。API の返事だけを用意する
    let apiCalls = 0;
    await page.route(/api\.anthropic\.com\/v1\/messages/, (r) => {
      const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'POST, OPTIONS' };
      if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 204, headers: cors });
      apiCalls++;
      const text = JSON.stringify({ summary: 'テンポのよい導入です。', items: [{ quote: '違和感を感じたのは', suggestion: '違和感を覚えたのは', reason: '「違和感」と「感じる」が重複', category: '表現', severity: 'warning' }] });
      const ev = (t, d) => `event: ${t}\ndata: ${JSON.stringify(d)}\n\n`;
      const body = ev('message_start', { type: 'message_start', message: { id: 'msg_test', type: 'message', role: 'assistant', model: 'claude-opus-5-5', content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 10, output_tokens: 1 } } }) +
        ev('content_block_start', { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } }) +
        ev('content_block_delta', { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text } }) +
        ev('content_block_stop', { type: 'content_block_stop', index: 0 }) +
        ev('message_delta', { type: 'message_delta', delta: { stop_reason: 'end_turn', stop_sequence: null }, usage: { output_tokens: 20 } }) +
        ev('message_stop', { type: 'message_stop' });
      return r.fulfill({ status: 200, headers: Object.assign({ 'content-type': 'text/event-stream' }, cors), body });
    });
    await page.route(/ja\.wikipedia\.org\/w\/api\.php/, (r) => r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ query: { search: [{ title: '黄昏' }] } }) }));
    await page.route(/ja\.wikipedia\.org\/api\/rest_v1/, (r) => r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ title: '黄昏', extract: 'テスト', content_urls: { desktop: { page: 'javascript:alert(1)' } }, thumbnail: { source: 'https://evil.example/x.png' } }) }));
    await page.route(/ja\.wiktionary\.org/, (r) => r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ parse: { title: '黄昏', text: { '*': '<div class="mw-parser-output"><h2>日本語</h2><ol><li>夕方<img src=x onerror="window.__xss=1"></li></ol></div>' } } }) }));
    await page.goto(url);
    if (url === DIST) {
      const policy = await page.evaluate(() => document.querySelector('meta[http-equiv="Content-Security-Policy"]').content);
      const scriptSrc = (/script-src ([^;]*)/.exec(policy) || [])[1] || '';
      ok(scriptSrc.split(/\s+/).every((t) => t === "'self'" || /^'sha256-[A-Za-z0-9+/=]+'$/.test(t)) && !/jsdelivr|https?:/.test(scriptSrc), '1ファイル版も、外部のサイトのスクリプトを許可しない（ファイルに入れたスクリプトだけ）');
      ok(await page.evaluate(() => !!globalThis.__tsuzuriSDK && typeof globalThis.__tsuzuriSDK.default === 'function' && Object.isFrozen(globalThis.__tsuzuriSDK)), '1ファイル版は、AI の公式ライブラリをファイルの中に持っている（書き換えられない）');
    }
    await page.evaluate(() => localStorage.setItem('tsuzuri.apiKey', 'sk-ant-test'));
    await page.getByRole('button', { name: 'サンプル作品を開く' }).click();
    await page.waitForTimeout(700);
    for (const r of ['lore', 'ideas', 'plot', 'map', 'write']) { await page.evaluate((x) => Tsuzuri.App.navigate(x), r); await page.waitForTimeout(r === 'map' ? 1500 : 300); }
    await page.evaluate(() => Tsuzuri.Preview.open({})); await page.waitForTimeout(300); await page.keyboard.press('Escape');
    // 辞書（悪意あるネットの返答）
    await page.locator('.panel-tabs .tab[data-tab="dict"]').click();
    await page.locator('.dict-search input').fill('黄昏');
    await page.locator('.dict-search button').click();
    await page.waitForTimeout(800);
    const links = await page.$$eval('.dict-net a', (as) => as.map((a) => a.getAttribute('href')));
    ok(links.every((h) => /^https:\/\/ja\.(wikipedia|wiktionary)\.org\//.test(h || '')), 'ネット辞書のリンクは https の決まった場所だけ（javascript: を付けない）');
    ok(await page.locator('.dict-net img').count() === 0, '決まった場所以外の画像は読み込まない');
    ok(!(await page.evaluate(() => window.__xss)), 'ウィクショナリーの HTML 内のスクリプトは動かない');
    // AI
    await page.locator('.panel-tabs .tab[data-tab="ai"]').click();
    await page.getByRole('button', { name: 'AIで添削' }).click();
    await page.waitForTimeout(800);
    if (url === DIST) await page.waitForSelector('.ai-card', { timeout: 15000 }).catch(() => {});
    ok(await page.locator('.ai-card').count() >= 1, 'CSP の下でも AI（SDK の読み込み）が動く' + (url === DIST ? '（ファイルの中の公式ライブラリから API へ ' + apiCalls + '回）' : ''));
    if (url === DIST) ok(apiCalls === 1, '1ファイル版の AI は、ファイルの中の公式ライブラリで API を呼ぶ');
    const v = await page.evaluate(() => window.__csp);
    ok(v.length === 0, 'CSP の違反なし ' + v.slice(0, 5).join(' | '));
    ok(errs.length === 0, 'エラーなし ' + errs.join(' | '));
    await page.close();
  }

  console.log('細工したバックアップの読み込み');
  {
  const page = await browser.newPage({ viewport: { width: 1280, height: 820 }, serviceWorkers: 'block' });
  await page.addInitScript(() => { try { localStorage.setItem('tsuzuri.tourAutoStarted', 'true'); localStorage.setItem('tsuzuri.tutorialVer', '4'); localStorage.setItem('tsuzuri.tipsOff', 'true'); } catch (e) { /* なし */ } }); // 初回のツアーは出さない
  const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  page.on('dialog', (d) => { errs.push('dialog ' + d.message()); d.dismiss(); });
  await page.route(/fonts\.(googleapis|gstatic)\.com|wik(ipedia|tionary)\.org/, (r) => r.abort());
  await page.goto(BASE);
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.getByRole('button', { name: 'バックアップから読み込む' }).first().click()]);
  await chooser.setFiles(evilPath);
  await page.waitForTimeout(1200);
  for (const r of ['write', 'lore', 'ideas', 'plot', 'map']) { await page.evaluate((x) => Tsuzuri.App.navigate(x), r); await page.waitForTimeout(400); }
  await page.evaluate(() => Tsuzuri.App.navigate('lore'));
  await page.locator('.lore-tab', { hasText: '相関図' }).click().catch(() => {});
  await page.waitForTimeout(400);
  await page.locator('.lore-tab', { hasText: '世界観' }).click().catch(() => {});
  await page.waitForTimeout(300);
  // 生物の図（細工した名前・形・色）
  await page.locator('.lore-tab', { hasText: '生物' }).click().catch(() => {});
  await page.waitForTimeout(200);
  await page.locator('.entry-item').first().click().catch(() => {});
  await page.waitForTimeout(400);
  const fig = await page.evaluate(() => { const e = Tsuzuri.App.project.entries.find((x) => x.type === 'creature'); return { fig: e && e.figure, svg: !!document.querySelector('.cf-stage svg') }; });
  ok(fig.svg && fig.fig && !('color' in fig.fig) && !('belly' in fig.fig) && !('neck' in fig.fig) && !('preset' in fig.fig) && !('horns' in fig.fig) && !('source' in fig.fig), '生物の図：細工した形・色の値は捨て、図は描ける');
  const art = await page.evaluate(() => { const cs = Tsuzuri.App.project.entries.filter((x) => x.type === 'creature'); return { art: cs.map((e) => 'art' in e), pins: cs[0].pins, img: document.querySelectorAll('.cf-stage image').length }; });
  ok(art.art.every((x) => !x) && art.img === 0, '生物の絵：PNG・JPEG・WebP 以外や、形の崩れた画像は読み込まない');
  ok(await page.evaluate(() => !('art' in Tsuzuri.App.project.entries.find((x) => x.id === 'e1'))), '人物の絵：画像でないものは読み込まない');
  ok(await page.evaluate(() => { const L = Tsuzuri.App.project.mapImages; return L.length === 1 && L[0].id === 'm4' && L[0].w === 1 && L[0].h === 4000 && typeof L[0].name === 'string' && L[0].name.length <= 40; }), '地図の自分の素材：PNG・JPEG・WebP の画像だけ、id と大きさは決まった形に直す');
  ok(await page.evaluate(() => { const st = Tsuzuri.App.project.rules.setting; return st.kind === 'planet' && st.gravity === 1 && st.moons === 99 && st.atmosphere === 'earth' && st.elements.length === 1; }), '舞台：細工した値は、決まった範囲・選べる値に直す');
  ok(await page.evaluate(() => { const t = Tsuzuri.App.project.timeline; return !('place' in t[0]) && t[1].place === 'e2'; }), '年表：出来事の場所は設定資料の id の形だけを残す');
  // 年表の段（細工した段の名前・id・同じ時期の印）
  await page.locator('.lore-tab', { hasText: '年表' }).click();
  await page.waitForSelector('.tlb');
  const rowsNow = await page.evaluate(() => { const p = Tsuzuri.App.project; return { rows: p.timelineRows.map((r) => [/^[\w-]+$/.test(r.id), typeof r.name]), old: Array.isArray(p.timelineRowsOld), marks: p.timeline.map((t) => [t.row || '', t.sync || '']), cards: document.querySelectorAll('.tlb-card').length, img: document.querySelectorAll('.tlb img').length }; });
  ok(rowsNow.rows.length >= 2 && rowsNow.rows.every((r) => r[0] && r[1] === 'string') && rowsNow.old && rowsNow.marks[0].join() === ',' && rowsNow.marks[1].join() === 'w2,s1' && rowsNow.cards === 2 && rowsNow.img === 0, '年表の段：段と「同じ時期」の印は id の形だけを残し、名前は文字のまま出す。出来事は減らない ' + JSON.stringify(rowsNow));
  const cals = await page.evaluate(() => { const p = Tsuzuri.App.project; return { rows: p.timelineRows.map((r) => r.cal || null), all: 'timelineCal' in p }; });
  ok(cals.rows.filter(Boolean).length === 1 && JSON.stringify(cals.rows[1]) === JSON.stringify({ kind: 'own', n: 2, days: 30, names: ['<img src=x onerror="wi', ''] }) && !cals.all, '年表の月日：月の数・日数は決まった範囲の数だけ、月の名前は20字までの文字だけを残す。こわれた決まりは捨てる ' + JSON.stringify(cals));
  await page.locator('.tlb-months').click(); await page.waitForSelector('.tl-cal'); await page.waitForTimeout(150); ok(await page.evaluate(() => document.querySelectorAll('.modal img, .modal svg [onload]').length === 0 && document.querySelector('[data-cal="names"]').value.startsWith('<img src=x')), '年表の月日：決める画面でも、月の名前は文字のまま出す'); await page.keyboard.press('Escape'); await page.waitForTimeout(150);
  const kinds = await page.evaluate(() => { const p = Tsuzuri.App.project; const l = p.timelineKinds; return { n: l.length, id: l.every((k) => /^[\w-]+$/.test(k.id)), one: new Set(l.map((k) => k.id)).size === l.length, name: l.every((k) => typeof k.name === 'string' && k.name.length <= 20), look: [l[0].color, l[0].shape, l[0].line === undefined, l[1].color, l[1].shape, l[1].line].join(), of: p.timeline.map((t) => t.kind || '').join(), img: document.querySelectorAll('.tlb-box img').length }; });
  ok(kinds.n === 40 && kinds.id && kinds.one && kinds.name && kinds.look === ',round,true,red,star,true' && kinds.of === ',k1' && kinds.img === 0, '年表の種類：id・色・形は決まったものだけ、名前は20字までの文字、数は40まで ' + JSON.stringify(kinds));
  await page.locator('.tlb-kinds').click(); await page.waitForSelector('.modal'); await page.waitForTimeout(150); await page.keyboard.press('Escape'); await page.waitForTimeout(150);
  await page.locator('.tlb-card').last().click(); await page.waitForSelector('.tlb-panel'); await page.locator('.tlb-kind').click(); await page.waitForTimeout(150); await page.keyboard.press('Escape'); await page.waitForTimeout(150);
  await page.locator('.tlb-edit').click(); await page.waitForSelector('.tl-dlg'); await page.waitForTimeout(150); await page.keyboard.press('Escape'); await page.waitForTimeout(150);
  await page.getByRole('button', { name: '段を編集' }).click(); await page.waitForSelector('.tl-rows-list'); await page.waitForTimeout(150); await page.keyboard.press('Escape'); await page.waitForTimeout(150);
  ok(art.pins.length === 2 && art.pins[0].y === 0.5 && art.pins[1].x === 1.25 && art.pins[1].y === -0.25 && typeof art.pins[1].t === 'string', '生物の書き込み：位置は範囲内に収め、文は文字にする');
  await page.evaluate(() => Tsuzuri.App.navigate('write'));
  await page.waitForTimeout(300);
  await page.evaluate(() => Tsuzuri.Preview.open({}));
  await page.waitForTimeout(300);
  await page.keyboard.press('Escape');
  await page.evaluate(() => Tsuzuri.App.navigate('home'));
  await page.waitForTimeout(400);
  const r = await page.evaluate(() => ({ xss: window.__xss || 0, polluted: ({}).polluted || ({}).polluted2 || ({}).isAdmin || null, title: Tsuzuri.App.project && Tsuzuri.App.project.title, id: Tsuzuri.App.project && Tsuzuri.App.project.id, color: Tsuzuri.App.project && Tsuzuri.App.project.entries[0].color }));
  console.log('  ', JSON.stringify(r));
  ok(r.xss === 0, '作品データの中の HTML は実行されない');
  ok(!r.polluted, '__proto__ などでオブジェクトの仕組みを書き換えられない');
  ok(/^[A-Za-z0-9_-]+$/.test(r.id || ''), '不正な ID は作り直す');
  ok(r.color === '', '色の欄の CSS インジェクションは捨てる');
  ok(errs.length === 0, '読み込み・表示でエラーなし ' + errs.join(' | '));
  }
  console.log('公開しているサイトとしての守り');
  {
    const page = await browser.newPage({ viewport: { width: 1280, height: 820 }, serviceWorkers: 'block' });
    await page.addInitScript(() => { try { localStorage.setItem('tsuzuri.tourAutoStarted', 'true'); localStorage.setItem('tsuzuri.tutorialVer', '4'); localStorage.setItem('tsuzuri.tipsOff', 'true'); } catch (e) { /* なし */ } }); // 初回のツアーは出さない
    const errs = [];
    const external = [];
    page.on('pageerror', (e) => errs.push(e.message));
    page.on('request', (r) => { const u = r.url(); if (r.resourceType() === 'script' && !u.startsWith(BASE.replace(/index\.html$/, '')) && !u.startsWith('blob:')) external.push(u); });
    await page.route(/fonts\.(googleapis|gstatic)\.com|wik(ipedia|tionary)\.org/, (r) => r.abort());
    // 本物の AI ライブラリ（同梱した版）で、API の返事だけを用意して相談を通す
    let apiCalls = 0;
    await page.route(/api\.anthropic\.com\/v1\/messages/, (r) => {
      const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'POST, OPTIONS' };
      if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 204, headers: cors });
      apiCalls++;
      const ev = (t, d) => `event: ${t}\ndata: ${JSON.stringify(d)}\n\n`;
      const body = ev('message_start', { type: 'message_start', message: { id: 'msg_test', type: 'message', role: 'assistant', model: 'claude-opus-5-5', content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 10, output_tokens: 1 } } }) +
        ev('content_block_start', { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } }) +
        ev('content_block_delta', { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: '同梱したライブラリで届いた回答です。' } }) +
        ev('content_block_stop', { type: 'content_block_stop', index: 0 }) +
        ev('message_delta', { type: 'message_delta', delta: { stop_reason: 'end_turn', stop_sequence: null }, usage: { output_tokens: 12 } }) +
        ev('message_stop', { type: 'message_stop' });
      return r.fulfill({ status: 200, headers: Object.assign({ 'content-type': 'text/event-stream' }, cors), body });
    });
    const csp = [];
    await page.exposeFunction('__csp2', (v) => csp.push(v));
    await page.addInitScript(() => document.addEventListener('securitypolicyviolation', (e) => window.__csp2(e.violatedDirective + ' ' + e.blockedURI)));
    await page.goto(BASE);
    const policy = await page.evaluate(() => document.querySelector('meta[http-equiv="Content-Security-Policy"]').content);
    ok(/script-src 'self';/.test(policy) && !/jsdelivr/.test(policy), '公開版はアプリ自身のスクリプトだけを許可する（外部のサイトのスクリプトは読み込めない）');
    await page.evaluate(() => localStorage.setItem('tsuzuri.apiKey', 'sk-ant-test'));
    await page.getByRole('button', { name: 'サンプル作品を開く' }).click();
    await page.waitForTimeout(600);
    await page.locator('.panel-tabs .tab[data-tab="ai"]').click();
    await page.locator('.ai-panel textarea').fill('テスト');
    await page.getByRole('button', { name: '相談する' }).click();
    await page.waitForSelector('.ai-answer', { timeout: 15000 }).catch(() => {});
    await page.waitForTimeout(500);
    const answer = await page.locator('.ai-answer').textContent().catch(() => '');
    ok(apiCalls === 1 && answer.includes('同梱したライブラリで届いた回答です'), 'AI はアプリに同梱した公式ライブラリで動く（' + apiCalls + '回）');
    ok(external.length === 0, '外部のサイトからスクリプトを読み込まない ' + external.join(' '));
    ok(csp.length === 0, 'CSP の違反なし ' + csp.join(' | '));
    ok(errs.length === 0, 'エラーなし ' + errs.join(' | '));
    // ほかのサイトに埋め込まれたとき（テスト用のブラウザでは、ローカルのサーバーを別のサイトから埋め込めるよう Chrome の制限を外す）
    const b2 = await chromium.launch({ args: ['--disable-features=LocalNetworkAccessChecks'] });
    const fp = await b2.newPage({ serviceWorkers: 'block' });
    await fp.addInitScript(() => { try { localStorage.setItem('tsuzuri.tourAutoStarted', 'true'); localStorage.setItem('tsuzuri.tutorialVer', '4'); localStorage.setItem('tsuzuri.tipsOff', 'true'); } catch (e) { /* なし */ } }); // 初回のツアーは出さない
    await fp.route('http://localhost:9/frame.html', (r) => r.fulfill({ status: 200, contentType: 'text/html', body: `<!doctype html><iframe id="f" src="${BASE}" style="width:800px;height:600px"></iframe>` }));
    await fp.goto('http://localhost:9/frame.html');
    await fp.waitForTimeout(2000);
    const fr = fp.mainFrame().childFrames()[0];
    const framed = fr ? await fr.evaluate(() => ({ warn: !!document.querySelector('.framed-warning'), app: !!document.getElementById('app') })).catch(() => null) : null;
    await b2.close();
    ok(framed && framed.warn && !framed.app, 'ほかのサイトの中（iframe）では作品を開かず、注意を出す');
    await page.close();
  }

  console.log('細工したテキストの取り込み');
  {
    const page = await browser.newPage({ viewport: { width: 1280, height: 820 }, serviceWorkers: 'block' });
    await page.addInitScript(() => { try { localStorage.setItem('tsuzuri.tourAutoStarted', 'true'); localStorage.setItem('tsuzuri.tutorialVer', '4'); localStorage.setItem('tsuzuri.tipsOff', 'true'); } catch (e) { /* なし */ } }); // 初回のツアーは出さない
    const errs = [];
    page.on('pageerror', (e) => errs.push(e.message));
    page.on('dialog', (d) => { errs.push('dialog ' + d.message()); d.dismiss(); });
    await page.route(/fonts\.(googleapis|gstatic)\.com|wik(ipedia|tionary)\.org/, (r) => r.abort());
    await page.goto(BASE);
    const txtPath = path.join(require('os').tmpdir(), 'tsuzuri-evil.txt');
    fs.writeFileSync(txtPath, X + '\n\n# ' + X + '題\n' + X + '本文《《' + X + '》》[[rb:' + X + ' > よみ]]\n第二話 <script>window.__xss=9</script>\n' + '漢'.repeat(60000) + '《ルビ》\n' + '［＃'.repeat(30000));
    await page.getByRole('button', { name: 'テキストを取り込む' }).click();
    await page.locator('.modal input[type=file]').setInputFiles(txtPath);
    await page.waitForTimeout(800);
    const t0 = Date.now();
    await page.locator('.modal').getByRole('button', { name: '取り込む' }).click();
    await page.waitForTimeout(1500);
    ok(Date.now() - t0 < 8000, '細工した長い行があっても固まらない（' + (Date.now() - t0) + 'ms）');
    await page.evaluate(() => Tsuzuri.Preview.open({}));
    await page.waitForTimeout(400);
    await page.keyboard.press('Escape');
    await page.evaluate(() => Tsuzuri.Manuscript.open());
    await page.waitForTimeout(600);
    await page.keyboard.press('Escape');
    await page.evaluate(() => { const c = Tsuzuri.App.project.chapters[0]; c.snapshots.unshift({ at: Date.now(), body: '古い', label: '<img src=x onerror="window.__xss=7">', chars: 2 }); });
    await page.locator('button[title="版の保存と履歴"]').click();
    await page.waitForTimeout(200);
    await page.getByRole('button', { name: '今と比べる' }).first().click();
    await page.waitForTimeout(400);
    const r = await page.evaluate(() => ({ xss: window.__xss || 0, chapters: Tsuzuri.App.project.chapters.length, imgs: document.querySelectorAll('#app img[src="x"], .modal img[src="x"], .pv-overlay img').length }));
    console.log('  ', JSON.stringify(r));
    ok(r.xss === 0 && r.imgs === 0, '取り込んだ原稿の HTML・スクリプトは、一覧・プレビュー・原稿用紙・版の比較で実行されない');
    ok(r.chapters >= 2, '見出しで話に分けて取り込める');
    // EPUB の中身もエスケープされている
    const epub = await page.evaluate(() => new TextDecoder().decode(Tsuzuri.Epub.build(Tsuzuri.App.project, {}).data));
    ok(!/<img src=x|<script>/.test(epub), 'EPUB の中の HTML はエスケープされる');
    const docx = await page.evaluate(() => new TextDecoder().decode(Tsuzuri.Docx.build(Tsuzuri.App.project, {}).data));
    ok(!/<img src=x|<script>/.test(docx), 'Word（.docx）の中の HTML はエスケープされる');
    ok(errs.length === 0, 'エラーなし ' + errs.join(' | '));
    try { fs.unlinkSync(txtPath); } catch (e) { /* 何もしない */ }
    await page.close();
  }

  console.log('Trusted Types・APIキーのパスワード保護・パスワード付きバックアップ');
  {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 820 }, serviceWorkers: 'block', acceptDownloads: true });
    const page = await ctx.newPage();
    await page.addInitScript(() => {
      try { localStorage.setItem('tsuzuri.tourAutoStarted', 'true'); localStorage.setItem('tsuzuri.tutorialVer', '4'); localStorage.setItem('tsuzuri.tipsOff', 'true'); } catch (e) { /* なし */ }
      window.__csp = [];
      document.addEventListener('securitypolicyviolation', (e) => window.__csp.push(e.violatedDirective + ' ' + (e.sample || '')));
    });
    const errs = [];
    page.on('pageerror', (e) => errs.push(e.message));
    await page.route(/fonts\.(googleapis|gstatic)\.com|wik(ipedia|tionary)\.org/, (r) => r.abort());
    await page.route(/\/js\/vendor\/anthropic-sdk\.js/, (r) => r.fulfill({ status: 200, contentType: 'application/javascript', body: FAKE }));
    await page.goto(BASE);
    await page.getByRole('button', { name: 'サンプル作品を開く' }).click();
    await page.waitForSelector('.editor-input');
    await page.waitForTimeout(500);
    const dlg = () => page.locator('.modal').last();
    // 画面が開いて、最初のパスワード欄に入力の場所が移ってから打つ
    const pwReady = async () => { await page.waitForSelector('.pw-form'); await page.waitForFunction(() => { const a = document.activeElement; return !!a && !!a.closest('.pw-form') && /password$/.test(a.getAttribute('autocomplete') || ''); }); };
    const newPw = async (pw) => { await pwReady(); const i = dlg().locator('input[autocomplete="new-password"]'); await i.nth(0).fill(pw); await i.nth(1).fill(pw); await dlg().locator('button[type="submit"]').click(); };
    const PW = 'hoshi furu yoru ni kaku monogatari';
    const KEY = 'sk-ant-api03-' + 'Q7w_'.repeat(23) + 'Zx9K';
    // キーを入れて、パスワードをかける
    await page.evaluate(() => Tsuzuri.App.openSettings());
    await page.locator('.modal .tab[data-tab="ai"]').click();
    await page.locator('.modal input[aria-label="APIキー"]').fill('sk-ant-admin01-' + 'a'.repeat(90));
    await page.locator('.modal').getByRole('button', { name: '保存', exact: true }).click();
    ok(/管理用/.test(await page.locator('.modal .error-text').first().textContent()), '管理用のキー（sk-ant-admin…）は受け付けない');
    await page.locator('.modal input[aria-label="APIキー"]').fill(KEY);
    await page.locator('.modal').getByRole('button', { name: '保存', exact: true }).click();
    await pwReady();
    const weak = dlg().locator('input[autocomplete="new-password"]');
    await weak.nth(0).fill('password12345678'); await weak.nth(1).fill('password12345678');
    ok(await dlg().locator('button[type="submit"]').isDisabled(), 'よくあるパスワードは使えない');
    await newPw(PW);
    await page.waitForSelector('.key-status');
    const st = await page.evaluate((k) => {
      const all = [];
      for (let i = 0; i < localStorage.length; i++) all.push(localStorage.getItem(localStorage.key(i)));
      for (let i = 0; i < sessionStorage.length; i++) all.push(sessionStorage.getItem(sessionStorage.key(i)));
      return { leaked: all.some((v) => String(v).includes(k.slice(13, 40))), inDom: document.documentElement.outerHTML.includes(k) || [...document.querySelectorAll('input')].some((x) => x.value.includes(k)), where: localStorage.getItem('tsuzuri.apiKey.where') };
    }, KEY);
    ok(st.where === 'locked' && !st.leaked, 'APIキーはパスワードで暗号化して保存（ブラウザの保存領域に平文が残らない）');
    ok(!st.inDom, 'APIキーは画面（DOM）に出ない: ' + await page.locator('.key-status .key-mask').textContent());
    await page.keyboard.press('Escape');
    // 開き直すとロック。違うパスワードでは開かない
    await page.reload();
    await page.waitForSelector('.editor-input');
    await page.locator('.panel-tabs .tab[data-tab="ai"]').click();
    await page.getByRole('button', { name: 'AIで添削' }).click();
    await pwReady();
    await dlg().locator('input[autocomplete="current-password"]').fill('chigau pasuwaado desu yo');
    await dlg().locator('button[type="submit"]').click();
    await page.waitForFunction(() => /違(う|い)/.test((document.querySelector('.pw-form .error-text') || {}).textContent || ''));
    ok(!(await page.evaluate(() => (window.__aiCalls || []).length)), '違うパスワードではロックが外れず、AI も呼ばない');
    await dlg().locator('input[autocomplete="current-password"]').fill(PW);
    await dlg().locator('button[type="submit"]').click();
    await page.waitForSelector('.ai-card');
    ok(await page.evaluate((k) => window.__aiCalls.length === 1 && window.__aiCalls[0].opts.apiKey === k, KEY), '正しいパスワードでロックを外すと、キーが AI に渡る');
    // パスワード付きバックアップ
    await page.evaluate(() => { Tsuzuri.App.exportBackup(); });
    await dlg().getByRole('button', { name: 'パスワードをかけて書き出す' }).click();
    const [dl] = await Promise.all([page.waitForEvent('download'), newPw(PW)]);
    const bkPath = path.join(os.tmpdir(), 'tsuzuri-locked-' + process.pid + '.tsuzuri.json');
    await dl.saveAs(bkPath);
    await page.locator('.modal', { hasText: 'バックアップを書き出しました' }).getByRole('button', { name: '閉じる' }).last().click(); // 入った所・見つけ方の画面
    const raw = fs.readFileSync(bkPath, 'utf8');
    ok(raw.includes('"encrypted"') && !raw.includes('王都') && !raw.includes('セレナ'), 'パスワード付きバックアップは中身が読めない');
    const load = async (file, pw) => {
      const [fc] = await Promise.all([page.waitForEvent('filechooser'), page.evaluate(() => { Tsuzuri.App.importBackup(); })]);
      await fc.setFiles(file);
      await pwReady();
      await dlg().locator('input[autocomplete="current-password"]').fill(pw);
      await dlg().locator('button[type="submit"]').click();
    };
    await load(bkPath, 'machigai no pasuwaado da yo');
    await page.waitForFunction(() => /違(う|い)/.test((document.querySelector('.pw-form .error-text') || {}).textContent || ''));
    ok(true, '違うパスワードでは読み込めない');
    await dlg().getByRole('button', { name: 'やめる' }).click();
    const o = JSON.parse(raw);
    o.encrypted.data = (o.encrypted.data[9] === 'A' ? o.encrypted.data.slice(0, 9) + 'B' : o.encrypted.data.slice(0, 9) + 'A') + o.encrypted.data.slice(10);
    const tPath = bkPath.replace('.tsuzuri.json', '-t.tsuzuri.json');
    fs.writeFileSync(tPath, JSON.stringify(o));
    await load(tPath, PW);
    await page.waitForFunction(() => /違う|壊れ/.test((document.querySelector('.pw-form .error-text') || {}).textContent || ''));
    ok(true, '書き換えたファイルは、正しいパスワードでも開かない');
    await dlg().getByRole('button', { name: 'やめる' }).click();
    await load(bkPath, PW);
    await page.waitForFunction(() => /読み込みました/.test((document.getElementById('toast') || {}).textContent || ''));
    ok(true, '正しいパスワードで読み込める');
    let v = await page.evaluate(() => window.__csp.splice(0));
    ok(v.length === 0 && errs.length === 0, 'ここまで CSP 違反・エラーなし ' + v.join(' | ') + errs.join(' | '));
    // Trusted Types
    const tt = await page.evaluate(() => {
      const r = {};
      try { document.createElement('div').innerHTML = '<b>x</b>'; r.raw = 'allowed'; } catch (e) { r.raw = 'blocked'; }
      try { document.createElement('div').insertAdjacentHTML('beforeend', '<b>x</b>'); r.adj = 'allowed'; } catch (e) { r.adj = 'blocked'; }
      const d = document.createElement('div');
      Tsuzuri.UI.setHTML(d, '<b>ok</b><img onerror="window.__xss=9"><script>window.__xss=8<\/script><a href=" javascript:alert(1)">a</a><svg><foreignObject><img onerror="x"></foreignObject><set attributeName="href" to="javascript:x"/></svg>');
      r.html = d.innerHTML;
      return r;
    });
    ok(tt.raw === 'blocked' && tt.adj === 'blocked', 'innerHTML・insertAdjacentHTML に文字列を直接入れられない（Trusted Types）');
    ok(tt.html.startsWith('<b>ok</b>') && !/onerror|script|javascript|foreignObject|<set/i.test(tt.html), 'UI.setHTML は危ないタグ・属性を取り除く: ' + tt.html);
    await page.waitForTimeout(200);
    ok(!(await page.evaluate(() => window.__xss)), 'スクリプトは動かない');
    try { fs.unlinkSync(bkPath); fs.unlinkSync(tPath); } catch (e) { /* 何もしない */ }
    await ctx.close();
  }

  await browser.close();
  try { fs.unlinkSync(evilPath); } catch (e) { /* 何もしない */ }
  console.log(process.exitCode ? '失敗あり' : 'すべて成功');
})();
