// アプリのロック（作品の暗号化）の確認（任意）。Playwright が必要です。
//   python3 -m http.server 8765 &   （リポジトリ直下で）のあとに
//   node tests/e2e-lock.js
// ・設定からロックをかけると、ブラウザの保存領域（IndexedDB）の作品がすべて暗号化され、中身が読めない
// ・開き直すとロックの画面。作品は読み込まれず、画面にも出ない。違うパスワードでは開かない
// ・続けて間違えると、しばらく入れられない（開き直しても）
// ・しばらく使わないと自動でロック。書きかけは保存してからロックし、外すと続きから書ける
// ・ほかのタブでロックしたら、こちらもロック。ほかのタブでロックをかけたら、こちらは平文で保存せずにパスワードを聞く
// ・パスワードを変える・ロックをやめる（元に戻る）・忘れたとき（すべて消す）
// ・AI の APIキー：パスワードなしのキーは、ロックをかけると作品と同じ鍵で暗号化。ロックを外していれば、パスワード1つで AI が使える
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const BASE = process.env.BASE_URL || 'http://127.0.0.1:8765/index.html';
const SHOTS = process.env.SHOTS || '';
function ok(c, m) { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) process.exitCode = 1; }
const PW = 'hoshi furu yoru ni kaku monogatari';
const PW2 = 'atarashii pasuwaado ni kaeta yo';
const KEY = 'sk-ant-api03-' + 'Q7w_'.repeat(23) + 'Zx9K';
const FAKE = fs.readFileSync(path.join(__dirname, 'e2e-ai-mock.js'), 'utf8').match(/const FAKE = `([\s\S]*?)`;/)[1];
const toastText = (page) => page.evaluate(() => (document.getElementById('toast') || {}).textContent || '');
/** localStorage に、キーの一部が平文で残っていないか */
const keyLeak = (page) => page.evaluate(() => Object.keys(localStorage).some((k) => String(localStorage.getItem(k)).includes('Q7w_')));
async function runAi(page) {
  await page.locator('.panel-tabs .tab[data-tab="ai"]').click();
  await page.getByRole('button', { name: 'AIで添削' }).click();
}

/** IndexedDB の中身を、そのまま（暗号化された形で）読む */
async function dumpIdb(page) {
  return page.evaluate(async () => {
    const db = await new Promise((r, j) => { const q = indexedDB.open('tsuzuri'); q.onsuccess = () => r(q.result); q.onerror = () => j(q.error); });
    const out = await new Promise((r) => {
      const t = db.transaction('kv');
      const st = t.objectStore('kv');
      const ks = st.getAllKeys();
      const vs = st.getAll();
      t.oncomplete = () => r(ks.result.map((k, i) => [k, vs.result[i]]));
    });
    db.close();
    const td = new TextDecoder('utf-8', { fatal: false });
    return out.map(([k, v]) => ({ k, sealed: !!(v && v.$vault), meta: !!(v && v.format === 'tsuzuri-vault'), text: JSON.stringify(v, (kk, x) => (x instanceof Uint8Array ? td.decode(x) : x)) || '' }));
  });
}
const lockInput = (page) => page.locator('.lock-screen input[autocomplete="current-password"]');
async function unlock(page, pw) {
  await lockInput(page).fill(pw);
  await page.locator('.lock-screen button[type=submit]').click();
}
async function waitLock(page) { await page.waitForSelector('.lock-screen input[autocomplete="current-password"]', { timeout: 20000 }); }

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 820 }, serviceWorkers: 'block', acceptDownloads: true });
  await ctx.addInitScript(() => {
    try { localStorage.setItem('tsuzuri.tourAutoStarted', 'true'); localStorage.setItem('tsuzuri.tutorialVer', '4'); localStorage.setItem('tsuzuri.tipsOff', 'true'); localStorage.setItem('tsuzuri.tourOffered', 'true'); } catch (e) { /* なし */ }
    // 開き直しても数えられるように、違反はコンソールへ出して、こちらで集める
    document.addEventListener('securitypolicyviolation', (e) => console.warn('[csp] ' + e.violatedDirective + ' ' + (e.blockedURI || '')));
  });
  await ctx.route(/fonts\.(googleapis|gstatic)\.com|wik(ipedia|tionary)\.org/, (r) => r.abort());
  await ctx.route(/\/js\/vendor\/anthropic-sdk\.js/, (r) => r.fulfill({ status: 200, contentType: 'application/javascript', body: FAKE }));
  // 開き直しを遅らせる（その間に、前の画面が起動を続けて、開き直したあとの知らせを先に使ってしまわないか）
  let slowNav = 0;
  await ctx.route(/index\.html/, async (r) => { if (slowNav) await new Promise((res) => setTimeout(res, slowNav)); r.continue(); });
  const errs = [];
  const csp = [];
  const watch = (p) => {
    p.on('pageerror', (e) => errs.push(e.message));
    p.on('console', (m) => { if (m.text().startsWith('[csp] ')) csp.push(m.text()); });
  };
  const page = await ctx.newPage();
  watch(page);
  await page.clock.install();
  await page.goto(BASE);
  await page.getByRole('button', { name: 'サンプル作品を開く' }).click();
  await page.waitForSelector('.editor-input');
  await page.waitForTimeout(400);
  const dlg = () => page.locator('.modal').last();

  console.log('ロックをかける');
  await page.evaluate((k) => localStorage.setItem('tsuzuri.apiKey', k), KEY); // 前からのやり方（パスワードなし）で入れたキー
  ok(await page.evaluate(() => Tsuzuri.AI.keyWhere() === 'local'), '（はじめは APIキーをパスワードなしで保存している）');
  await page.evaluate(() => Tsuzuri.App.openSettings('security'));
  ok(await page.getByText('アプリのロック：かけていません').count() === 1, '設定のセキュリティに「かけていません」と出る');
  await page.getByRole('button', { name: 'パスワードでロックする' }).click();
  const next = page.getByRole('button', { name: '次へ（パスワードを決める）' });
  ok(await next.isDisabled(), '忘れたときのことに同意するまで、先へ進めない');
  await page.locator('.lock-explain input[type=checkbox]').check();
  await next.click();
  await page.waitForSelector('.pw-form input[autocomplete="new-password"]');
  const np = dlg().locator('input[autocomplete="new-password"]');
  await np.nth(0).fill('tsuzuri12345678'); await np.nth(1).fill('tsuzuri12345678');
  ok(await dlg().locator('button[type=submit]').isDisabled(), 'よくある・アプリの名前のパスワードは使えない');
  await np.nth(0).fill(PW); await np.nth(1).fill(PW);
  if (await dlg().locator('button[type=submit]').isDisabled()) console.log('  （ヒント：' + await dlg().locator('.pw-hint').textContent() + '／ダイアログ ' + await page.locator('.modal').count() + '）');
  await dlg().locator('button[type=submit]').click();
  await page.waitForFunction(() => /ロックをかけました/.test((document.getElementById('toast') || {}).textContent || ''), null, { timeout: 20000 });
  ok(/APIキーも、暗号化しました/.test(await toastText(page)) && await page.evaluate(() => localStorage.getItem('tsuzuri.apiKey.where') === 'vault') && !(await keyLeak(page)),
    'パスワードなしで保存していた AI の APIキーも、作品と同じ鍵で暗号化する（ブラウザの保存領域にキーが残らない）');
  ok(await page.getByText('アプリのロック：かけています').count() === 1, '設定に「かけています」と、自動でロックする時間が出る');
  ok(await page.getByText('AIのAPIキー：アプリのロックで保護しています').count() === 1, '設定に「APIキー：アプリのロックで保護」と出る');
  ok(await page.locator('.nav-lock').count() === 1, '横のメニューに「ロック」が出る');
  let dump = await dumpIdb(page);
  const data = dump.filter((x) => !x.meta);
  ok(data.length >= 2 && data.every((x) => x.sealed), '保存してある作品・一覧はすべて暗号化（' + data.map((x) => x.k.split(':')[0]).join('・') + '）');
  ok(!dump.some((x) => /セレナ|王都|見習い騎士/.test(x.text)), 'ブラウザの保存領域をのぞいても、作品の中身（名前・題名・本文）が読めない');
  ok(dump.filter((x) => x.meta).length === 1 && !/hoshi furu/.test(JSON.stringify(dump)), 'パスワードはどこにも保存しない（包んだ鍵だけ）');
  await page.keyboard.press('Escape');

  console.log('開き直すとロック');
  await page.reload();
  await waitLock(page);
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'lock-screen.png') });
  ok(await page.locator('.editor-input').count() === 0 && !(await page.evaluate(() => document.body.innerText.includes('セレナ'))), 'ロックの画面では、作品を読み込まず、画面にも出さない');
  ok(await page.evaluate(() => getComputedStyle(document.getElementById('app')).visibility === 'hidden' && document.getElementById('app').inert), '後ろの画面は見えず、触れない');
  for (let i = 0; i < 5; i++) {
    await unlock(page, 'machigai no pasuwaado ' + i);
    await page.waitForFunction((n) => /違い/.test((document.querySelector('.lock-screen .error-text') || {}).textContent || '') && JSON.parse(localStorage.getItem('tsuzuri.fails.app') || '{"n":0}').n === n, i + 1);
  }
  const waitMsg = await page.locator('.lock-screen .error-text').textContent();
  ok(/5回間違えた/.test(waitMsg) && /待って/.test(waitMsg) && await page.locator('.lock-screen button[type=submit]').isDisabled(), '5回続けて間違えると、しばらく入れられない：' + waitMsg);
  await page.reload();
  await waitLock(page);
  ok(await page.locator('.lock-screen button[type=submit]').isDisabled() && /待って/.test(await page.locator('.lock-screen .error-text').textContent()), '開き直しても、待ち時間は消えない');
  await page.clock.fastForward('00:31');
  await page.waitForFunction(() => !document.querySelector('.lock-screen button[type=submit]').disabled);
  await unlock(page, PW);
  await page.waitForSelector('.editor-input', { timeout: 20000 });
  await page.waitForFunction(() => !document.querySelector('.lock-screen'));
  ok(true, '待ったあと、正しいパスワードで開く（作品の画面に戻る）');
  ok(await page.evaluate(() => localStorage.getItem('tsuzuri.fails.app') === null), '開けたら、間違えた回数は消える');
  await runAi(page);
  await page.waitForSelector('.ai-card', { timeout: 15000 });
  ok(await page.locator('.modal .pw-form').count() === 0 && await page.evaluate((k) => window.__aiCalls.length === 1 && window.__aiCalls[0].opts.apiKey === k, KEY),
    'アプリのロックを外していれば、AI はパスワードを聞かずに使える（パスワードは1つで済む）');

  console.log('しばらく使わないと自動でロック（書きかけは保存してから）');
  await page.evaluate(() => { Tsuzuri.App.settings.lockIdle = 1; Tsuzuri.App.saveSettings(); });
  await page.locator('.editor-input').click();
  await page.keyboard.press('Control+End');
  // 時計を止めて書く（自動保存の 0.7 秒が過ぎないうちに、書きかけのまま時間を進める）
  await page.clock.pauseAt(await page.evaluate(() => Date.now() + 1000));
  await page.keyboard.type('自動ロックの前に書いた一文。');
  ok(await page.evaluate(() => Tsuzuri.App.saveState === 'dirty'), '書きかけ（まだ保存していない）');
  await page.clock.fastForward('01:20');
  await page.clock.resume();
  await waitLock(page);
  ok(/しばらく使わなかった/.test(await page.locator('.lock-sub').textContent()), 'ロックの画面に理由が出る');
  await unlock(page, PW);
  await page.waitForSelector('.editor-input', { timeout: 20000 });
  ok(await page.evaluate(() => Tsuzuri.App.project.chapters.some((c) => c.body.includes('自動ロックの前に書いた一文。'))), 'ロックする前の書きかけも保存されていて、続きから書ける');
  await page.evaluate(() => { Tsuzuri.App.settings.lockIdle = 15; Tsuzuri.App.saveSettings(); });

  console.log('ほかのタブとの連絡');
  const page2 = await ctx.newPage();
  watch(page2);
  await page2.goto(page.url()); // 同じ作品の画面を、もうひとつのタブで開く
  await waitLock(page2);
  await unlock(page2, PW);
  await page2.waitForSelector('.editor-input', { timeout: 20000 });
  await page.locator('.nav-lock').click();
  await waitLock(page);
  await waitLock(page2);
  ok(/ほかのタブ/.test(await page2.locator('.lock-sub').textContent()), 'ひとつのタブでロックすると、ほかのタブもロックする');
  await unlock(page, PW);
  await page.waitForSelector('.editor-input', { timeout: 20000 });
  // ロックをやめる → 作品が元の形に戻る。ほかのタブ（ロック中の画面）は、ロックがなくなったので閉じる
  await page.evaluate(() => Tsuzuri.App.openSettings('security'));
  await page.getByRole('button', { name: 'ロックをやめる' }).click();
  await dlg().locator('input[autocomplete="current-password"]').fill(PW);
  await dlg().locator('button[type=submit]').click();
  await page.waitForFunction(() => /ロックをやめました/.test((document.getElementById('toast') || {}).textContent || ''), null, { timeout: 20000 });
  dump = await dumpIdb(page);
  ok(!dump.some((x) => x.sealed || x.meta) && dump.some((x) => /セレナ/.test(x.text)), 'ロックをやめると、作品は暗号化していない形に戻る');
  ok(await page.evaluate(() => localStorage.getItem('tsuzuri.apiKey.where') === 'locked' && Tsuzuri.AI.isLocked()) && !(await keyLeak(page)) && /同じパスワードで守っています/.test(await toastText(page)),
    'ロックをやめても、AI の APIキーは同じパスワードで守ったまま（平文に戻さない）');
  await page2.waitForSelector('.editor-input', { timeout: 20000 });
  await page2.waitForFunction(() => !document.querySelector('.lock-screen'), null, { timeout: 10000 });
  ok(true, 'ロック中だったほかのタブも、ロックの画面が閉じる');
  await page.keyboard.press('Escape');
  // 開いているタブ（ロックなし）があるときに、こちらでロックをかける → あちらは平文で保存せず、パスワードを聞く
  await page2.locator('.editor-input').click();
  await page2.keyboard.press('Control+End');
  await page.evaluate(() => Tsuzuri.App.openSettings('security'));
  await page.getByRole('button', { name: 'パスワードでロックする' }).click();
  await page.locator('.lock-explain input[type=checkbox]').check();
  await page.getByRole('button', { name: '次へ（パスワードを決める）' }).click();
  await page.waitForSelector('.pw-form input[autocomplete="new-password"]');
  await dlg().locator('input[autocomplete="new-password"]').nth(0).fill(PW);
  await dlg().locator('input[autocomplete="new-password"]').nth(1).fill(PW);
  await dlg().locator('button[type=submit]').click();
  await page.waitForFunction(() => /ロックをかけました/.test((document.getElementById('toast') || {}).textContent || ''), null, { timeout: 20000 });
  await page.keyboard.press('Escape');
  await waitLock(page2);
  ok(/ほかのタブ/.test(await page2.locator('.lock-sub').textContent()), 'ほかのタブでロックをかけたら、こちらもパスワードを聞く');
  await page2.evaluate(() => { const p = Tsuzuri.App.project; p.chapters[0].body += 'タブ2で書いた一文。'; Tsuzuri.App.touch(); });
  await page2.waitForTimeout(1200);
  dump = await dumpIdb(page);
  ok(!dump.some((x) => /タブ2で書いた/.test(x.text)) && dump.filter((x) => !x.meta).every((x) => x.sealed), 'ロックを外すまでは、ほかのタブの書きかけも平文で保存しない');
  await unlock(page2, PW);
  await page2.waitForFunction(() => !document.querySelector('.lock-screen'));
  await page2.waitForFunction(() => Tsuzuri.App.saveState === 'saved', null, { timeout: 10000 });
  dump = await dumpIdb(page);
  ok(dump.filter((x) => !x.meta).every((x) => x.sealed) && !dump.some((x) => /タブ2で書いた/.test(x.text)), 'ロックを外すと、書きかけを暗号化して保存する');
  ok(await page2.evaluate(async () => (await Tsuzuri.Store.loadProject(Tsuzuri.App.project.id)).chapters[0].body.includes('タブ2で書いた一文。')), '保存した書きかけは、読み直せる');
  await page2.close();

  console.log('AI の APIキーを、アプリのロックで守る形にまとめる');
  await page.evaluate(() => Tsuzuri.App.openSettings('ai'));
  await page.locator('.modal .key-to-vault').click();
  await page.waitForSelector('.modal .pw-form input[autocomplete="current-password"]');
  await dlg().locator('input[autocomplete="current-password"]').fill(PW);
  await dlg().locator('button[type=submit]').click();
  await page.waitForFunction(() => localStorage.getItem('tsuzuri.apiKey.where') === 'vault', null, { timeout: 15000 });
  ok(!(await keyLeak(page)), '別のパスワードで守っていたキーも、そのパスワードを入れて、アプリのロックで守る形に移せる');
  await page.keyboard.press('Escape');

  console.log('パスワードを変える');
  await page.evaluate(() => Tsuzuri.App.openSettings('security'));
  await page.getByRole('button', { name: 'パスワードを変える' }).click();
  await dlg().locator('input[autocomplete="current-password"]').fill('machigai desu yo ne');
  await dlg().locator('button[type=submit]').click();
  await page.waitForFunction(() => /違い/.test((document.querySelector('.modal:last-of-type .error-text, .pw-form .error-text') || {}).textContent || ''));
  await dlg().locator('input[autocomplete="current-password"]').fill(PW);
  await dlg().locator('button[type=submit]').click();
  await page.waitForSelector('.pw-form input[autocomplete="new-password"]');
  await dlg().locator('input[autocomplete="new-password"]').nth(0).fill(PW2);
  await dlg().locator('input[autocomplete="new-password"]').nth(1).fill(PW2);
  await dlg().locator('button[type=submit]').click();
  await page.waitForFunction(() => /パスワードを変えました/.test((document.getElementById('toast') || {}).textContent || ''), null, { timeout: 20000 });
  await page.keyboard.press('Escape');
  await page.reload();
  await waitLock(page);
  await unlock(page, PW);
  await page.waitForFunction(() => /違い/.test((document.querySelector('.lock-screen .error-text') || {}).textContent || ''));
  ok(true, '前のパスワードでは開かない');
  await unlock(page, PW2);
  await page.waitForSelector('.editor-input', { timeout: 20000 });
  ok(true, '新しいパスワードで開く');
  await runAi(page);
  await page.waitForSelector('.ai-card', { timeout: 15000 });
  ok(await page.evaluate((k) => window.__aiCalls.length === 1 && window.__aiCalls[0].opts.apiKey === k, KEY), 'パスワードを変えても、アプリのロックで守った APIキーはそのまま使える');

  console.log('パスワードを忘れたとき');
  await page.reload();
  await waitLock(page);
  await page.locator('.lock-screen .pw-forgot summary').click();
  await page.getByRole('button', { name: 'この端末の作品をすべて消す' }).click();
  await page.locator('.modal').last().getByRole('button', { name: '消す' }).click();
  await page.locator('.modal').last().locator('input').fill('消さない');
  await page.locator('.modal').last().getByRole('button', { name: '消す' }).click();
  await page.waitForFunction(() => /やめました/.test((document.getElementById('toast') || {}).textContent || ''));
  ok(await page.locator('.lock-screen').count() === 1 && (await dumpIdb(page)).length >= 2, '確認の文字が違えば、消さない');
  await page.getByRole('button', { name: 'この端末の作品をすべて消す' }).click();
  await page.locator('.modal').last().getByRole('button', { name: '消す' }).click();
  await page.locator('.modal').last().locator('input').fill('すべて消す');
  slowNav = 2000;
  await page.locator('.modal').last().getByRole('button', { name: '消す' }).click();
  await page.waitForSelector('.home', { timeout: 20000 });
  slowNav = 0;
  await page.waitForFunction(() => /すべて消しました/.test((document.getElementById('toast') || {}).textContent || ''), null, { timeout: 8000 }).catch(() => {});
  ok(/すべて消しました/.test(await toastText(page)), '開き直したあとに「すべて消しました」と知らせる（開き直すのが遅くても、前の画面が知らせを先に使わない）');
  dump = await dumpIdb(page);
  ok(await page.evaluate(() => !Object.keys(localStorage).some((k) => k.startsWith('tsuzuri.apiKey'))), 'アプリのロックで守っていた APIキーも消える（もう開けないため）');
  ok(!dump.some((x) => x.meta || x.sealed || /^(project|trash):/.test(x.k)) && await page.locator('.lock-screen').count() === 0 && await page.locator('.project-card').count() === 0,
    'すべて消して、ロックのない最初の状態に戻る（残り：' + (dump.map((x) => x.k).join('・') || 'なし') + '）');

  ok(csp.length === 0, 'CSP の違反なし ' + csp.join(' | '));
  ok(errs.length === 0, 'エラーなし ' + errs.join(' | '));
  await browser.close();
  console.log(process.exitCode ? '失敗あり' : 'すべて成功');
})().catch((e) => { console.error(e); process.exit(1); });
