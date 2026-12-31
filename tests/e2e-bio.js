// 指紋・顔で開ける（パスキー）と、パスワードを忘れたときの復元コードの確認（任意）。Playwright が必要です。
//   python3 -m http.server 8765 --bind 127.0.0.1 &   （リポジトリ直下で）のあとに
//   node tests/e2e-bio.js
//
// 指紋の代わりに、Chromium の「仮想の認証器」（テスト用の指紋センサー）を使う。
// 本物の端末と同じ道すじ（パスキーを作る → PRF で32バイトの鍵のもとを受け取る → 作品の鍵を包む）を通る。
// ・設定から入れるときは、説明（守りの強さの違い・指紋のデータは端末から出ない・不安なら入れない）と、2度目の確認が出る
// ・入れたあとは、ロックの画面に「指紋・顔で開く」が出て、1回押すだけで開ける（作品はずっと暗号化されたまま）
// ・パスワードでも、今までどおり開ける。指紋が使えなくなっても（パスキーを消した・端末を替えた）、パスワードで開ける
// ・復元コードは1度だけ出る。入れ間違いはその場で分かる。コードで開けたあと、新しいパスワードを決められる
// ・やめると、ロックの画面から入口が消え、保存してある包み紙も消える
const { chromium } = require('playwright');
const path = require('path');

// パスキーは、IPアドレスのままでは使えない（ブラウザが「ドメインではない」と断る）ので localhost にする
const BASE = (process.env.BASE_URL || 'http://localhost:8765/index.html').replace('127.0.0.1', 'localhost');
const SHOTS = process.env.SHOTS || '';
function ok(c, m) { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) process.exitCode = 1; }
const PW = 'yoru no shizuka na michi wo aruku';
const PW3 = 'aratana aikotoba wo kimemashita';
const toastText = (page) => page.evaluate(() => (document.getElementById('toast') || {}).textContent || '');
const waitToast = (page, re) => page.waitForFunction((s) => new RegExp(s).test((document.getElementById('toast') || {}).textContent || ''), re.source, { timeout: 30000 });
const lockInput = (page) => page.locator('.lock-screen input[autocomplete="current-password"]');
const waitLock = (page) => page.waitForSelector('.lock-screen input[autocomplete="current-password"]', { timeout: 30000 });
async function unlock(page, pw) {
  await lockInput(page).fill(pw);
  await page.locator('.lock-screen button[type=submit]').click();
}
/** 保存してあるもの（IndexedDB）を、そのまま読む */
const dumpIdb = (page) => page.evaluate(async () => {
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

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 }, serviceWorkers: 'block', acceptDownloads: true });
  await ctx.addInitScript(() => {
    try {
      localStorage.setItem('tsuzuri.tourAutoStarted', 'true');
      localStorage.setItem('tsuzuri.tutorialVer', '4');
      localStorage.setItem('tsuzuri.tipsOff', 'true');
      localStorage.setItem('tsuzuri.tourOffered', 'true');
    } catch (e) { /* なし */ }
  });
  await ctx.route(/fonts\.(googleapis|gstatic)\.com|wik(ipedia|tionary)\.org/, (r) => r.abort());
  const errs = [];
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errs.push(e.message));

  // テスト用の指紋センサー（仮想の認証器）を用意する
  const client = await ctx.newCDPSession(page);
  await client.send('WebAuthn.enable', { enableUI: false });
  const AUTH = { protocol: 'ctap2', ctap2Version: 'ctap2_1', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true, hasPrf: true };
  let authId = (await client.send('WebAuthn.addVirtualAuthenticator', { options: AUTH })).authenticatorId;

  await page.goto(BASE);
  await page.getByRole('button', { name: 'サンプル作品を開く' }).click();
  await page.waitForSelector('.editor-input');
  await page.waitForTimeout(400);
  const dlg = () => page.locator('.modal').last();

  console.log('まず、パスワードのロックをかける');
  await page.evaluate(() => Tsuzuri.App.openSettings('security'));
  await page.locator('.lock-pick-card', { hasText: 'パスワードだけ' }).click();
  await page.locator('.lock-explain input[type=checkbox]').check();
  await page.locator('.lock-explain .btn-primary').click();
  await page.waitForSelector('.pw-form input[autocomplete="new-password"]');
  const np = dlg().locator('input[autocomplete="new-password"]');
  await np.nth(0).fill(PW);
  await np.nth(1).fill(PW);
  await dlg().locator('button[type=submit]').click();
  await waitToast(page, /ロックをかけました/);
  ok(await page.getByText('アプリのロック：かけています').count() === 1, 'パスワードのロックがかかった（ここから始める）');
  ok(await page.getByText('指紋・顔・画面ロックの番号でも開けるようにする').count() === 1, '設定に「指紋・顔…でも開けるようにする」が出る（はじめはオフ）');
  ok(await page.locator('.lock-row-state', { hasText: 'オフ' }).count() >= 1, 'いまはオフだと、ひと目で分かる');
  ok(await page.getByText('パスワードを忘れたときの「復元コード」を作る').count() === 1, '設定に「復元コードを作る」が出る（はじめはなし）');

  console.log('指紋・顔で開けるようにする');
  await page.getByText('指紋・顔・画面ロックの番号でも開けるようにする').click();
  await page.waitForSelector('.lock-explain');
  const bioNext = page.locator('.lock-explain .btn-primary');
  ok(await bioNext.isDisabled(), '読んで納得するまで、先へ進めない（チェックを入れるまで「次へ」は押せない）');
  const explainText = await page.locator('.lock-explain').innerText();
  ok(/いちばん強い/.test(explainText) && /いちばん弱い/.test(explainText), '守りの強さの違い（①②③）が書いてある');
  ok(/入れないことをおすすめします/.test(explainText), '「不安な方は、入れないことをおすすめします」と書いてある');
  ok(/端末の中だけで使われます/.test(explainText) && /送られません/.test(explainText), '指紋や顔のデータは端末から出ないと書いてある');
  ok(/パスキーを消したり/.test(explainText) || /使えなくなります/.test(explainText), '使えなくなる場合（端末の初期化など）も書いてある');
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'bio-explain.png') });
  await page.locator('.lock-explain input[type=checkbox]').check();
  await bioNext.click();
  await page.waitForSelector('.modal', { timeout: 10000 });
  await page.waitForFunction(() => /本当にしてもいいですか/.test(document.body.innerText));
  ok(true, '2度目の確認（本当にしてもいいですか）が出る');
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'bio-confirm.png') });
  await dlg().getByRole('button', { name: 'はい、設定します' }).click();
  await page.waitForSelector('.modal .pw-form input[autocomplete="current-password"]');
  ok(true, '登録の前に、いまのパスワードを聞く');
  await dlg().locator('input[autocomplete="current-password"]').fill(PW);
  await dlg().locator('button[type=submit]').click();
  await waitToast(page, /指紋・顔でも開けるようにしました/);
  ok(true, '指紋（仮想の認証器）で登録できた：' + (await toastText(page)).slice(0, 40));
  const dump1 = await dumpIdb(page);
  const bioMeta = dump1.find((x) => x.k === 'vaultBio');
  ok(!!bioMeta && bioMeta.meta, '保存してあるのは「包んだ鍵」だけ（vaultBio）');
  ok(!!bioMeta && !new RegExp(PW.slice(0, 12)).test(bioMeta.text), 'パスワードは、その包み紙のどこにも入っていない');
  ok(!!bioMeta && /"how"/.test(bioMeta.text) && /passkey/.test(bioMeta.text), 'どのパスキーを使うかの印（how）だけを一緒に置いている');
  const stillSealed = dump1.filter((x) => !x.meta && !x.sealed && /^(project|trash|projects)/.test(x.k));
  ok(stillSealed.length === 0, '作品は、指紋を入れたあとも暗号化されたまま');
  await page.keyboard.press('Escape');

  console.log('開き直して、指紋で開ける');
  await page.reload();
  await waitLock(page);
  const bioBtn = page.locator('.lock-ways .btn', { hasText: '指紋・顔で開く' });
  ok(await bioBtn.count() === 1, 'ロックの画面に「指紋・顔で開く」が出る');
  ok(await page.locator('.lock-ways').innerText().then((t) => /下のパスワードで開けます/.test(t)), 'うまくいかないときはパスワードで開ける、と書いてある');
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'bio-lock-screen.png') });
  await bioBtn.click();
  await page.waitForSelector('.editor-input', { timeout: 30000 });
  await page.waitForFunction(() => !document.querySelector('.lock-screen'));
  ok(true, 'ボタン1つで開けた（パスワードを打たずに、作品の画面に戻る）');
  ok(await page.evaluate(() => document.body.innerText.includes('セレナ')), '作品がちゃんと読めている');
  ok(await page.evaluate(() => localStorage.getItem('tsuzuri.fails.app') === null), '間違えた回数は残らない');

  console.log('復元コードを作る');
  await page.evaluate(() => Tsuzuri.App.openSettings('security'));
  await page.getByText('パスワードを忘れたときの「復元コード」を作る').click();
  await dlg().getByRole('button', { name: '作る', exact: true }).click();
  await page.waitForSelector('.modal .pw-form input[autocomplete="current-password"]');
  await dlg().locator('input[autocomplete="current-password"]').fill(PW);
  await dlg().locator('button[type=submit]').click();
  await page.waitForSelector('.reccode', { timeout: 30000 });
  const code = (await page.locator('.reccode').textContent()).trim();
  ok(/^[0-9A-Z]{4}(-[0-9A-Z]{4}){5}$/.test(code), "復元コードは、4文字ずつ6組（24文字）で出る：" + code);
  ok(!/[ILOU]/.test(code), '読み間違えやすい字（I・L・O・U）は使っていない');
  const codeDlg = await page.locator('.modal').last().innerText();
  ok(/二度と見られません/.test(codeDlg), '「この画面を閉じると、二度と見られません」と書いてある');
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'bio-reccode.png') });
  await dlg().getByRole('button', { name: '控えました' }).click();
  const dump2 = await dumpIdb(page);
  const codeMeta = dump2.find((x) => x.k === 'vaultCode');
  ok(!!codeMeta && codeMeta.meta, '復元コードの包み紙（vaultCode）が保存された');
  ok(!!codeMeta && !codeMeta.text.includes(code.replace(/-/g, '').slice(0, 8)), 'コードそのものは、どこにも保存していない');
  await page.keyboard.press('Escape');

  console.log('パスワードを忘れたとき：復元コードで開ける');
  await page.reload();
  await waitLock(page);
  const forgotBtn = page.locator('.lock-ways .link-btn');
  ok(await forgotBtn.count() === 1, 'ロックの画面に「パスワードを忘れたとき（復元コードで開く）」が出る');
  await forgotBtn.click();
  await page.waitForSelector('.modal input.input');
  const codeInput = page.locator('.modal input.input');
  await codeInput.fill('ABCD-EFGH-JKMN-PQRS-TVWX-YZ23');
  await dlg().getByRole('button', { name: '開ける', exact: true }).click();
  await page.waitForFunction(() => /打ち間違い|短い|長い/.test(document.querySelector('.modal [role=alert]').textContent || ''));
  ok(true, '打ち間違いは、鍵を開けに行く前にその場で分かる：' + (await page.locator('.modal [role=alert]').textContent()));
  await codeInput.fill(code.toLowerCase().replace(/-/g, ' ')); // 小文字・区切りが違っても受け取る
  await dlg().getByRole('button', { name: '開ける', exact: true }).click();
  await page.waitForSelector('.pw-form input[autocomplete="new-password"]', { timeout: 40000 });
  ok(true, '小文字や区切りの違いも受け取り、復元コードで開けた（続けて、新しいパスワードを聞く）');
  const np2 = page.locator('.modal').last().locator('input[autocomplete="new-password"]');
  await np2.nth(0).fill(PW3);
  await np2.nth(1).fill(PW3);
  await page.locator('.modal').last().locator('button[type=submit]').click();
  await waitToast(page, /新しいパスワードにしました/);
  ok(true, '復元コードで開けたあと、新しいパスワードを決められる');

  console.log('新しいパスワード・指紋・復元コードの、どれでも開ける');
  await page.reload();
  await waitLock(page);
  await unlock(page, PW);
  await page.waitForFunction(() => /違い/.test((document.querySelector('.lock-screen .error-text') || {}).textContent || ''), null, { timeout: 30000 });
  ok(true, '前のパスワードでは、もう開かない');
  await unlock(page, PW3);
  await page.waitForSelector('.editor-input', { timeout: 30000 });
  ok(true, '新しいパスワードで開ける');
  await page.reload();
  await waitLock(page);
  await page.locator('.lock-ways .btn', { hasText: '指紋・顔で開く' }).click();
  await page.waitForSelector('.editor-input', { timeout: 30000 });
  ok(true, 'パスワードを変えても、指紋はそのまま使える（作品の鍵は同じだから）');

  console.log('指紋が使えなくなったとき（パスキーを消した・端末を替えた）');
  await client.send('WebAuthn.removeVirtualAuthenticator', { authenticatorId: authId });
  await page.reload();
  await waitLock(page);
  const bioBtn2 = page.locator('.lock-ways .btn', { hasText: '指紋・顔で開く' });
  await bioBtn2.click();
  await page.waitForFunction(() => /待っています/.test((document.querySelector('.lock-ways-note') || {}).textContent || ''), null, { timeout: 20000 });
  ok(true, '端末が答えないときは「待っています」と出し、下のパスワードで開けることも書く');
  // パスワードを打ち始めたら、指紋を待つのをやめる（押したまま進めなくならない）
  await unlock(page, PW3);
  await page.waitForSelector('.editor-input', { timeout: 30000 });
  ok(true, 'そのままパスワードで開ける（締め出されない）');
  ok(errs.length === 0, '指紋を待っている途中でパスワードを使っても、エラーは出ない' + (errs.length ? '：' + errs.join(' / ') : ''));
  authId = (await client.send('WebAuthn.addVirtualAuthenticator', { options: AUTH })).authenticatorId;

  console.log('やめる');
  await page.evaluate(() => Tsuzuri.App.openSettings('security'));
  await page.getByText('指紋・顔で開けるのを、やめる').click();
  await dlg().getByRole('button', { name: 'やめる', exact: true }).click();
  await waitToast(page, /指紋・顔で開けるのをやめました/);
  ok((await dumpIdb(page)).every((x) => x.k !== 'vaultBio'), '指紋の包み紙は、保存からも消える');
  await page.getByText('復元コードをやめる').click();
  await dlg().getByRole('button', { name: 'やめる', exact: true }).click();
  await waitToast(page, /復元コードをやめました/);
  ok((await dumpIdb(page)).every((x) => x.k !== 'vaultCode'), '復元コードの包み紙も、保存から消える');
  await page.keyboard.press('Escape');
  await page.reload();
  await waitLock(page);
  ok(await page.locator('.lock-ways .btn').count() === 0 && await page.locator('.lock-ways .link-btn').count() === 0, 'やめたあとは、ロックの画面から入口が消える');
  await unlock(page, PW3);
  await page.waitForSelector('.editor-input', { timeout: 30000 });
  ok(true, 'パスワードでは、今までどおり開ける');

  console.log('ロックをやめると、包み紙も残らない');
  await page.evaluate(() => Tsuzuri.App.openSettings('security'));
  await page.getByText('指紋・顔・画面ロックの番号でも開けるようにする').click();
  await page.locator('.lock-explain input[type=checkbox]').check();
  await page.locator('.lock-explain .btn-primary').click();
  await dlg().getByRole('button', { name: 'はい、設定します' }).click();
  await page.waitForSelector('.modal .pw-form input[autocomplete="current-password"]');
  await dlg().locator('input[autocomplete="current-password"]').fill(PW3);
  await dlg().locator('button[type=submit]').click();
  await waitToast(page, /指紋・顔でも開けるようにしました/);
  await page.getByText('ロックをやめる').click();
  await page.waitForSelector('.modal .pw-form input[autocomplete="current-password"]');
  await dlg().locator('input[autocomplete="current-password"]').fill(PW3);
  await dlg().locator('button[type=submit]').click();
  await waitToast(page, /ロックをやめました|元に戻しました|ロックをやめ/);
  const dump3 = await dumpIdb(page);
  ok(dump3.every((x) => x.k !== 'vaultBio' && x.k !== 'vault' && x.k !== 'vaultCode'), 'ロックをやめると、指紋の包み紙も一緒に消える（開けられる紙を残さない）');
  ok(dump3.some((x) => /セレナ/.test(x.text)), '作品は元の形に戻っている（ロックなしで読める）');

  ok(errs.length === 0, 'ページのエラーなし' + (errs.length ? '：' + errs.join(' / ') : ''));
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
