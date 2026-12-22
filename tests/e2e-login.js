// メールアドレスとパスワードのログイン（アプリのロックの一つの形）の確認（任意）。Playwright が必要です。
//   python3 -m http.server 8765 &   （リポジトリ直下で）のあとに
//   node tests/e2e-login.js
// ・設定のセキュリティで「パスワードだけ」か「メールアドレスとパスワード」を選べる（同じ大きさの札・いらないほうが先・どこにも送らないと書く）
// ・「メールアドレスとパスワード」：説明（サーバーがない・メールのパスワードは入れない）→ メールアドレス・パスワード・確認を1つの画面で決める
// ・メールアドレスはそのままの形で保存しない（一部だけ）。作品は暗号化される
// ・開き直すと、メールアドレスとパスワードの欄が並んだログインの画面。Tab 1回で移れる。改行キーでパスワードの欄へ進む
// ・メールアドレスが違っても、パスワードが違っても、同じ知らせ（どちらが違うか言わない）。大文字・全角の違いでは開けなくならない
// ・メールアドレス・パスワードを変える・ログインをやめる・メールアドレスありに変える・なしに変える（作品は暗号化し直さない。ほかのタブのロックの画面も出し直す）
// ・スマートフォン：欄・ボタンが 44px 以上、横にはみ出さない、@ のあるキーボード
const { chromium, devices } = require('playwright');
const path = require('path');
const BASE = process.env.BASE_URL || 'http://127.0.0.1:8765/index.html';
const SHOTS = process.env.SHOTS || '';
function ok(c, m) { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) process.exitCode = 1; }
const PW = 'hoshi furu yoru ni kaku monogatari';
const PW2 = 'atarashii pasuwaado ni kaeta yo';
const MAIL = 'Taro.Yamada@Example.com';
const MAIL2 = 'hanako@mail.example.jp';
const FLAGS = () => {
  try { localStorage.setItem('tsuzuri.tourAutoStarted', 'true'); localStorage.setItem('tsuzuri.tutorialVer', '4'); localStorage.setItem('tsuzuri.tipsOff', 'true'); localStorage.setItem('tsuzuri.tourOffered', 'true'); } catch (e) { /* なし */ }
  document.addEventListener('securitypolicyviolation', (e) => console.warn('[csp] ' + e.violatedDirective + ' ' + (e.blockedURI || '')));
};

/** IndexedDB と localStorage の中身を、そのまま（暗号化された形で）読む */
async function dumpAll(page) {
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
    const idb = out.map(([k, v]) => ({ k, v, sealed: !!(v && v.$vault), meta: !!(v && v.format === 'tsuzuri-vault'), text: JSON.stringify(v, (kk, x) => (x instanceof Uint8Array ? td.decode(x) : x)) || '' }));
    const ls = Object.keys(localStorage).map((k) => k + '=' + localStorage.getItem(k)).join('\n');
    return { idb, all: (idb.map((x) => x.text).join('\n') + '\n' + ls).toLowerCase() };
  });
}
const toastText = (page) => page.evaluate(() => (document.getElementById('toast') || {}).textContent || '');
const waitToast = (page, re) => page.waitForFunction((src) => new RegExp(src).test((document.getElementById('toast') || {}).textContent || ''), re.source, { timeout: 20000 });
const clearToast = (page) => page.evaluate(() => { const t = document.getElementById('toast'); if (t) { t.className = ''; t.textContent = ''; } });
const fails = (page) => page.evaluate(() => { try { return JSON.parse(localStorage.getItem('tsuzuri.fails.app') || '{"n":0}').n; } catch (e) { return -1; } });
const active = (page) => page.evaluate(() => { const a = document.activeElement; return a ? (a.getAttribute('autocomplete') || a.type || a.tagName) : ''; });
const L = (page) => ({
  screen: page.locator('.lock-screen'),
  email: page.locator('.lock-screen input[type=email]'),
  pw: page.locator('.lock-screen input[autocomplete="current-password"]'),
  submit: page.locator('.lock-screen button[type=submit]'),
  err: page.locator('.lock-screen .error-text'),
  title: page.locator('#lock-title'),
});
async function login(page, email, pw) {
  const l = L(page);
  await l.email.fill(email);
  await l.pw.fill(pw);
  await l.submit.click();
}
async function waitErr(page, re) {
  await page.waitForFunction((src) => new RegExp(src).test((document.querySelector('.lock-screen .error-text') || {}).textContent || ''), re.source, { timeout: 20000 });
  return L(page).err.textContent();
}

(async () => {
  const browser = await chromium.launch();
  const errs = [];
  const csp = [];
  const watch = (p) => {
    p.on('pageerror', (e) => errs.push(e.message));
    p.on('console', (m) => { if (m.text().startsWith('[csp] ')) csp.push(m.text()); });
  };
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 820 }, serviceWorkers: 'block' });
  await ctx.addInitScript(FLAGS);
  await ctx.route(/fonts\.(googleapis|gstatic)\.com|wik(ipedia|tionary)\.org/, (r) => r.abort());
  const page = await ctx.newPage();
  watch(page);
  await page.goto(BASE);
  await page.getByRole('button', { name: 'サンプル作品を開く' }).click();
  await page.waitForSelector('.editor-input');
  await page.waitForTimeout(300);
  const dlg = () => page.locator('.modal').last();

  console.log('ログインを設定する（同じ画面にメールアドレスとパスワード）');
  await page.evaluate(() => Tsuzuri.App.openSettings('security'));
  await page.mouse.move(2, 2); // 札の上にマウスがあると、その札だけ色が変わるので、外しておく
  await page.waitForTimeout(250);
  const cards = page.locator('.lock-pick-card');
  const pick = await page.evaluate(() => {
    const b = [...document.querySelectorAll('.lock-pick-card')].map((x) => { const r = x.getBoundingClientRect(); const c = getComputedStyle(x); return { t: x.querySelector('strong').textContent, w: Math.round(r.width), h: Math.round(r.height), left: Math.round(r.left), look: [c.backgroundColor, c.borderColor, c.color, getComputedStyle(x.querySelector('strong')).fontSize].join(' ') }; });
    const body = document.querySelector('.modal .modal-body');
    return { b, group: document.querySelector('.lock-pick').getAttribute('role'), title: document.getElementById(document.querySelector('.lock-pick').getAttribute('aria-labelledby')).textContent, text: document.querySelector('.lock-pick').textContent, scroll: body.scrollTop, inside: body.contains(document.activeElement) && document.activeElement.matches('.sec-pane') };
  });
  ok(pick.b.length === 2 && pick.b[0].t === 'パスワードだけ' && pick.b[1].t === 'メールアドレスとパスワード' && pick.group === 'group' && /選んで/.test(pick.title),
    'セキュリティで、「パスワードだけ」か「メールアドレスとパスワード」を選べる：' + pick.title);
  ok(pick.b[0].w === pick.b[1].w && pick.b[0].left === pick.b[1].left && pick.b[0].look === pick.b[1].look && Math.abs(pick.b[0].h - pick.b[1].h) <= 1, '2つの札は、同じ大きさ・同じ色（どちらかだけを目立たせない）：' + JSON.stringify(pick.b.map((x) => [x.w, x.h, x.look])));
  ok(/メールアドレスは使いません/.test(pick.text) && /メールアドレスは、どこにも送りません/.test(pick.text) && /サーバーがありません/.test(pick.text) && /作者にも/.test(pick.text) && /もう一方に変えられます/.test(pick.text),
    '選ぶ前に、使わないこと・どこにも送らないこと・作者にも届かないこと・あとから変えられることが読める');
  ok(pick.scroll === 0 && pick.inside, '開いたとき、下の方の入力欄まで画面が動かない（いちばん上から読める）');
  await cards.nth(1).click();
  const next = page.locator('.lock-explain .btn-primary');
  await next.waitFor();
  const explainText = await dlg().textContent();
  ok(/サーバーがない/.test(explainText) && /どこにも送りません/.test(explainText) && /作者にも届きません/.test(explainText) && /Gmail/.test(explainText) && /この端末の中だけ/.test(explainText) && /決め直すためのメールも届きません/.test(explainText),
    '説明：サーバーがないのでメールアドレスはどこにも送らない・この端末の中だけ・確認や決め直しのメールは届かない・メールのパスワードは入れない');
  ok(await next.isDisabled(), '忘れたときのことに同意するまで、先へ進めない');
  await page.locator('.lock-explain input[type=checkbox]').check();
  await next.click();
  await page.waitForSelector('.pw-form input[type=email]');
  const form = dlg().locator('form.pw-form');
  const em = form.locator('input[type=email]');
  const np = form.locator('input[autocomplete="new-password"]');
  const okBtn = form.locator('button[type=submit]');
  const hint = form.locator('.pw-hint');
  ok(await em.getAttribute('autocomplete') === 'username' && await np.count() === 2 && await form.locator('input[aria-hidden="true"]').count() === 0,
    '1つの画面に、メールアドレス（autocomplete=username）・パスワード・確認の欄が並ぶ');
  await page.waitForTimeout(80);
  ok(await active(page) === 'username', '最初にメールアドレスの欄へ');
  await em.fill('taro'); await np.nth(0).fill(PW); await np.nth(1).fill(PW);
  ok(await okBtn.isDisabled() && /メールアドレス/.test(await hint.textContent()), 'メールアドレスの形でなければ決められない：' + await hint.textContent());
  await em.fill(MAIL);
  await np.nth(0).fill('taro.yamada no himitsu 2026'); await np.nth(1).fill('taro.yamada no himitsu 2026');
  ok(await okBtn.isDisabled() && /メールアドレス/.test(await hint.textContent()), 'メールアドレスの一部を含むパスワードは使えない：' + await hint.textContent());
  // パスワードは8文字から。15文字より短いと「当てられやすい」と知らせる（決めることはできる）
  ok(/パスワード（8文字以上。15文字以上がおすすめ）/.test(await form.textContent()), '欄の名前は「パスワード（8文字以上。15文字以上がおすすめ）」');
  await np.nth(0).fill('kumo7ue'); await np.nth(1).fill('');
  ok(await okBtn.isDisabled() && /あと1文字（8文字以上/.test(await hint.textContent()), '7文字では決められない：' + await hint.textContent());
  await np.nth(0).fill('Dr@gon2024'); await np.nth(1).fill('Dr@gon2024');
  ok(await okBtn.isDisabled() && /よく使われる/.test(await hint.textContent()), 'よく使われる語に、数字や記号を足した・置き換えただけのもの（Dr@gon2024）は使えない');
  await np.nth(0).fill('kumonoue7'); await np.nth(1).fill('kumonoue7');
  const weakTone = await hint.evaluate((e) => [e.classList.contains('pw-weak'), e.classList.contains('pw-ok')]);
  ok(!await okBtn.isDisabled() && /15文字より短いと当てられやすく/.test(await hint.textContent()) && weakTone[0] && !weakTone[1],
    '8〜14文字は決められるが、「15文字より短いと当てられやすい」と注意の見た目で知らせる');
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'login-setup-weak.png') });
  await np.nth(0).fill(PW); await np.nth(1).fill(PW2);
  ok(await okBtn.isDisabled() && /一致しません/.test(await hint.textContent()) && !await hint.evaluate((e) => e.classList.contains('pw-ok')), '確認のパスワードが違えば決められない（「使えます」の見た目にしない）');
  await np.nth(1).fill(PW);
  ok(!await okBtn.isDisabled() && await hint.evaluate((e) => e.classList.contains('pw-ok') && !e.classList.contains('pw-weak')), '形の合うメールアドレスと、15文字以上のパスワードなら、ふつうに決められる');
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'login-setup.png') });
  await okBtn.click();
  await waitToast(page, /ログインを設定しました/);
  let dump = await dumpAll(page);
  const meta = dump.idb.find((x) => x.meta);
  ok(meta && meta.v.login && meta.v.login.type === 'email' && meta.v.login.hint === 't•••@e•••.com', 'ロックの情報には、ログインの形と、メールアドレスの一部（t•••@e•••.com）だけ');
  ok(!/taro|yamada|example\.com|hoshi furu/.test(dump.all), 'メールアドレスとパスワードは、そのままの形でどこにも保存しない（IndexedDB・localStorage）');
  const data = dump.idb.filter((x) => !x.meta);
  ok(data.length >= 2 && data.every((x) => x.sealed) && !dump.idb.some((x) => /セレナ|王都|見習い騎士/.test(x.text)), '作品はすべて暗号化（中身が読めない）');
  ok(await page.getByText('ログイン：メールアドレスとパスワード').count() === 1 && /t•••@e•••\.com/.test(await page.locator('.sec-list').textContent()), '設定に「ログイン：メールアドレスとパスワード」と、メールアドレスの一部が出る');
  ok((await page.locator('.nav-lock').textContent()).includes('ログアウト'), '横のメニューは「ログアウト」');
  await page.keyboard.press('Escape');

  console.log('開き直すと、ログインの画面');
  await page.reload();
  const l = L(page);
  await l.email.waitFor({ timeout: 20000 });
  ok((await l.title.textContent()).includes('夢筆にログイン'), '題は「夢筆にログイン」');
  ok(await page.locator('.lock-screen form').count() === 1 && await page.locator('.lock-screen form input[type=email]').count() === 1 && await page.locator('.lock-screen form input[autocomplete="current-password"]').count() === 1,
    '1つの画面（1つの form）に、メールアドレスとパスワードの欄が並ぶ');
  ok(await l.email.getAttribute('autocomplete') === 'username' && await l.email.inputValue() === '', 'メールアドレスの欄はユーザー名の欄で、前もって入っていない（保存していない）');
  ok((await l.submit.textContent()).trim() === 'ログイン', 'ボタンは「ログイン」');
  ok(await page.locator('.editor-input').count() === 0, 'ログインするまで、作品は読み込まない');
  await page.waitForTimeout(120);
  ok(await active(page) === 'username', '最初にメールアドレスの欄へ');
  await page.keyboard.press('Tab');
  ok(await active(page) === 'current-password', 'Tab 1回でパスワードの欄へ移れる');
  await l.email.fill(MAIL);
  await l.email.press('Enter');
  ok(await active(page) === 'current-password' && (await l.err.textContent()) === '' && await fails(page) === 0, 'パスワードが空のまま改行キーを押すと、送らずにパスワードの欄へ進む');
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'login-screen.png') });
  await login(page, 'jiro@example.com', PW);
  const m1 = await waitErr(page, /違います/);
  ok(m1 === 'メールアドレスかパスワードが違います' && await fails(page) === 1, 'メールアドレスが違う：' + m1);
  await login(page, MAIL, PW2);
  await page.waitForFunction(() => JSON.parse(localStorage.getItem('tsuzuri.fails.app') || '{"n":0}').n === 2);
  const m2 = await l.err.textContent();
  ok(m2 === m1, 'パスワードが違うときも、同じ知らせ（どちらが違うかは言わない）');
  await page.locator('.lock-screen .pw-forgot summary').click();
  const forgot = await page.locator('.lock-screen .pw-forgot').textContent();
  ok(/メールアドレスやパスワードを忘れたとき/.test(forgot) && /t•••@e•••\.com/.test(forgot), '「メールアドレスやパスワードを忘れたとき」に、メールアドレスの一部が出る');
  await login(page, '  ＴＡＲＯ.yamada＠example.COM ', PW);
  await page.waitForSelector('.editor-input', { timeout: 20000 });
  await page.waitForFunction(() => !document.querySelector('.lock-screen'));
  ok(await fails(page) === 0, '大文字・全角・空白の違いがあっても開く。開けたら、間違えた回数は消える');

  console.log('メールアドレス・パスワードを変える');
  await page.evaluate(() => Tsuzuri.App.openSettings('security'));
  await page.getByRole('button', { name: 'メールアドレス・パスワードを変える' }).click();
  await dlg().locator('input[type=email]').waitFor();
  ok(await dlg().locator('input[autocomplete="current-password"]').count() === 1, 'いまのメールアドレスとパスワードを、同じ画面で入れる');
  await dlg().locator('input[type=email]').fill(MAIL);
  await dlg().locator('input[autocomplete="current-password"]').fill(PW2);
  await dlg().locator('button[type=submit]').click();
  await page.waitForFunction(() => /違います/.test([...document.querySelectorAll('.modal .error-text')].map((x) => x.textContent).join('')));
  await dlg().locator('input[autocomplete="current-password"]').fill(PW);
  await dlg().locator('button[type=submit]').click();
  await page.waitForSelector('.modal .pw-form input[autocomplete="new-password"]');
  ok(await dlg().locator('input[type=email]').inputValue() === 'taro.yamada@example.com', '新しい画面には、いま入れたメールアドレス（そろえた形）が入っている');
  await clearToast(page);
  await dlg().locator('input[type=email]').fill(MAIL2);
  await dlg().locator('input[autocomplete="new-password"]').nth(0).fill(PW);
  await dlg().locator('input[autocomplete="new-password"]').nth(1).fill(PW);
  await dlg().locator('button[type=submit]').click();
  await waitToast(page, /メールアドレスを変えました/);
  ok(/h•••@m•••\.jp/.test(await page.locator('.sec-list').textContent()), '設定のメールアドレスの一部も変わる');
  await page.keyboard.press('Escape');
  await page.reload();
  await l.email.waitFor({ timeout: 20000 });
  await login(page, MAIL, PW);
  await waitErr(page, /違います/);
  ok(true, '前のメールアドレスでは開かない');
  await login(page, MAIL2, PW);
  await page.waitForSelector('.editor-input', { timeout: 20000 });
  ok(true, '新しいメールアドレスで開く');

  console.log('ログインをやめる → パスワードだけのロック → メールアドレスありに変える → なしに変える');
  await page.evaluate(() => Tsuzuri.App.openSettings('security'));
  await page.getByRole('button', { name: 'ログインをやめる' }).click();
  await dlg().locator('input[type=email]').waitFor();
  await dlg().locator('input[type=email]').fill(MAIL2);
  await dlg().locator('input[autocomplete="current-password"]').fill(PW);
  await clearToast(page);
  await dlg().locator('button[type=submit]').click();
  await waitToast(page, /ログインをやめました/);
  dump = await dumpAll(page);
  ok(!dump.idb.some((x) => x.sealed || x.meta) && dump.idb.some((x) => /セレナ/.test(x.text)), 'ログインをやめると、作品は暗号化していない形に戻る');
  // パスワードだけのロック
  await cards.nth(0).click();
  const explainPw = await dlg().textContent();
  ok(/メールアドレスは使いません/.test(explainPw) && /どこにも送らず、どこにも保存しません/.test(explainPw) && !/ログイン/.test(explainPw), '「パスワードだけ」の説明：メールアドレスは使わない・パスワードはどこにも送らず、保存もしない');
  await page.locator('.lock-explain input[type=checkbox]').check();
  await page.locator('.lock-explain .btn-primary').click();
  await page.waitForSelector('.modal .pw-form input[autocomplete="new-password"]');
  ok(await dlg().locator('input[type=email]').count() === 0, 'パスワードだけのロックでは、メールアドレスの欄は出ない');
  await dlg().locator('input[autocomplete="new-password"]').nth(0).fill(PW);
  await dlg().locator('input[autocomplete="new-password"]').nth(1).fill(PW);
  await clearToast(page);
  await dlg().locator('button[type=submit]').click();
  await waitToast(page, /ロックをかけました/);
  const page2 = await ctx.newPage();
  watch(page2);
  await page2.goto(BASE);
  await page2.waitForSelector('.lock-screen input[autocomplete="current-password"]', { timeout: 20000 });
  ok(await L(page2).email.count() === 0 && (await L(page2).title.textContent()).includes('ロック中'), 'ほかのタブ：パスワードだけのロックの画面（これまでどおり）');
  // こちらのタブで、ログインに変える
  ok(/メールアドレスは使っていません/.test(await page.locator('.sec-list').textContent()), '設定に「メールアドレスは使っていません」と出る');
  await page.getByRole('button', { name: 'メールアドレスありに変える' }).click();
  await dlg().locator('input[autocomplete="current-password"]').waitFor();
  ok(await dlg().locator('input[type=email]').count() === 0, 'まず、いまのパスワードだけを入れる');
  await dlg().locator('input[autocomplete="current-password"]').fill(PW);
  await dlg().locator('button[type=submit]').click();
  await page.waitForSelector('.modal .pw-form input[type=email]');
  await dlg().locator('input[type=email]').fill(MAIL);
  await dlg().locator('input[autocomplete="new-password"]').nth(0).fill(PW);
  await dlg().locator('input[autocomplete="new-password"]').nth(1).fill(PW);
  await clearToast(page);
  await dlg().locator('button[type=submit]').click();
  await waitToast(page, /ログインするようにしました/);
  ok(await page.getByText('ログイン：メールアドレスとパスワード').count() === 1, 'パスワードだけのロックから、ログインに変わる');
  await page2.waitForSelector('.lock-screen input[type=email]', { timeout: 10000 });
  ok((await L(page2).title.textContent()).includes('夢筆にログイン'), 'ほかのタブのロックの画面も、メールアドレスの欄のあるログインの画面に出し直す');
  await login(page2, MAIL, PW);
  await page2.waitForFunction(() => !document.querySelector('.lock-screen'), null, { timeout: 20000 });
  ok(true, 'ほかのタブも、メールアドレスとパスワードで開く');
  // 反対向き：メールアドレスを使わない形に変える（いまの2つを入れるだけ。パスワードは同じものを使う）
  await page2.reload();
  await L(page2).email.waitFor({ timeout: 20000 });
  const sealed = async () => (await dumpAll(page)).idb.filter((x) => !x.meta && /^project:/.test(x.k)).map((x) => x.k + JSON.stringify([...(x.v.iv || [])])).sort().join('|');
  const before = await sealed();
  await page.getByRole('button', { name: 'メールアドレスなしに変える' }).click();
  await dlg().locator('input[type=email]').waitFor();
  const offText = await dlg().textContent();
  ok(/パスワードは、いまと同じものを使います/.test(offText) && /t•••@e•••\.com/.test(offText) && /消します/.test(offText) && await dlg().locator('input[autocomplete="new-password"]').count() === 0,
    'メールアドレスなしに変える画面は1つだけ：いまの2つを入れる。パスワードは同じもの・残していた一部も消す、と書いてある');
  await dlg().locator('input[type=email]').fill(MAIL);
  await dlg().locator('input[autocomplete="current-password"]').fill(PW2);
  await dlg().locator('button[type=submit]').click();
  await page.waitForFunction(() => /違います/.test([...document.querySelectorAll('.modal .error-text')].map((x) => x.textContent).join('')));
  ok((await dumpAll(page)).idb.some((x) => x.meta && x.v.login) && await fails(page) === 1, '違うパスワードでは変わらない（間違えた回数に数える）');
  await dlg().locator('input[autocomplete="current-password"]').fill(PW);
  await clearToast(page);
  await dlg().locator('button[type=submit]').click();
  await waitToast(page, /これからは、パスワードだけで開きます/);
  dump = await dumpAll(page);
  const metaOff = dump.idb.find((x) => x.meta);
  ok(metaOff && !metaOff.v.login && !/t•••|e•••/.test(dump.all) && !/taro|example\.com/.test(dump.all), 'メールアドレスの一部も、端末から消える');
  ok(before && await sealed() === before, '作品は暗号化し直さない（鍵を包み直すだけ）');
  ok(await page.getByText('アプリのロック：かけています').count() === 1 && await page.getByRole('button', { name: 'メールアドレスありに変える' }).count() === 1, '設定の表示も「パスワードだけ」に変わる');
  await page2.waitForFunction(() => document.querySelector('.lock-screen') && !document.querySelector('.lock-screen input[type=email]'), null, { timeout: 10000 });
  ok((await L(page2).title.textContent()).includes('ロック中'), 'ほかのタブのロックの画面からも、メールアドレスの欄がなくなる');
  await L(page2).pw.fill(PW);
  await L(page2).submit.click();
  await page2.waitForFunction(() => !document.querySelector('.lock-screen'), null, { timeout: 20000 });
  await page.keyboard.press('Escape');
  await page.reload();
  await L(page).pw.waitFor({ timeout: 20000 });
  ok(await L(page).email.count() === 0, '開き直しても、パスワードの欄だけ');
  await L(page).pw.fill(PW);
  await L(page).submit.click();
  await page.waitForSelector('.editor-input', { timeout: 20000 });
  ok(await page.evaluate(() => /セレナ|王都/.test(JSON.stringify(Tsuzuri.App.project))), '同じパスワードだけで開き、作品もそのまま');
  await page2.close();
  await ctx.close();

  console.log('スマートフォン');
  const phone = await browser.newContext({ ...devices['Pixel 7'], serviceWorkers: 'block' });
  await phone.addInitScript(FLAGS);
  await phone.route(/fonts\.(googleapis|gstatic)\.com|wik(ipedia|tionary)\.org/, (r) => r.abort());
  const p = await phone.newPage();
  watch(p);
  await p.goto(BASE);
  await p.getByRole('button', { name: 'サンプル作品を開く' }).click();
  await p.waitForSelector('.editor-input');
  // 開き方を選ぶ札：スクロールしなくても2つとも見え、指で押せる大きさ
  await p.evaluate(() => Tsuzuri.App.openSettings('security'));
  await p.waitForTimeout(200);
  if (SHOTS) await p.screenshot({ path: path.join(SHOTS, 'login-phone-pick.png') });
  const pp = await p.evaluate(() => {
    const body = document.querySelector('.modal .modal-body').getBoundingClientRect();
    return { c: [...document.querySelectorAll('.lock-pick-card')].map((x) => { const r = x.getBoundingClientRect(); return { h: Math.round(r.height), seen: r.top >= body.top && r.bottom <= body.bottom, in: r.left >= 0 && r.right <= innerWidth }; }), tabs: document.querySelector('.settings .tabs').getBoundingClientRect().top >= body.top, over: document.documentElement.scrollWidth - innerWidth };
  });
  ok(pp.c.length === 2 && pp.c.every((x) => x.h >= 44 && x.seen && x.in) && pp.tabs && pp.over <= 0, 'スマートフォン：開いてすぐ、2つの札が見える（44px 以上・はみ出さない）：' + JSON.stringify(pp));
  for (const [i, name] of [[0, 'パスワードだけ'], [1, 'メールアドレスとパスワード']]) {
    await p.locator('.lock-pick-card').nth(i).tap();
    await p.locator('.lock-explain').waitFor();
    await p.waitForTimeout(150);
    const ex = await p.evaluate(() => {
      const m = [...document.querySelectorAll('.modal')].pop();
      const b = m.querySelector('.modal-body');
      const at = b.scrollTop;
      b.scrollTop = b.scrollHeight;
      const r = m.getBoundingClientRect();
      const btns = [...m.querySelectorAll('.pw-actions .btn')].map((x) => { const q = x.getBoundingClientRect(); return { t: x.textContent, in: q.left >= r.left + 4 && q.right <= r.right - 4 }; });
      return { at, btns };
    });
    ok(ex.at === 0 && ex.btns.length === 2 && ex.btns.every((x) => x.in), `スマートフォン：「${name}」の説明は上から読め、「やめる」「次へ」が画面の中にある：` + JSON.stringify(ex));
    await p.locator('.lock-explain').getByRole('button', { name: 'やめる' }).tap();
    await p.locator('.lock-explain').waitFor({ state: 'detached' });
  }
  await p.locator('.modal .modal-header button').tap();
  await p.evaluate(async ([m, pw]) => { await Tsuzuri.Store.vault.enable({ email: m, password: pw }); }, [MAIL, PW]);
  await p.reload();
  const pl = L(p);
  await pl.email.waitFor({ timeout: 20000 });
  const sizes = await p.evaluate(() => {
    const hgt = (sel) => { const e = document.querySelector(sel); return e ? Math.round(e.getBoundingClientRect().height) : 0; };
    return {
      email: hgt('.lock-screen input[type=email]'), pw: hgt('.lock-screen input[autocomplete="current-password"]'), submit: hgt('.lock-screen button[type=submit]'),
      show: hgt('.lock-screen .pw-form .check'), forgot: hgt('.lock-screen .pw-forgot summary'),
      over: document.documentElement.scrollWidth - window.innerWidth,
    };
  });
  ok(sizes.email >= 44 && sizes.pw >= 44 && sizes.submit >= 44 && sizes.show >= 44 && sizes.forgot >= 44, 'スマートフォン：欄・ボタン・「表示する」・「忘れたとき」が 44px 以上：' + JSON.stringify(sizes));
  ok(sizes.over <= 0, 'スマートフォン：ログインの画面が横にはみ出さない');
  ok(await pl.email.getAttribute('type') === 'email' && await pl.email.getAttribute('inputmode') === 'email' && await pl.email.getAttribute('enterkeyhint') === 'next',
    'スマートフォン：@ のあるキーボード（type=email）・改行キーは「次へ」');
  if (SHOTS) await p.screenshot({ path: path.join(SHOTS, 'login-phone.png') });
  await pl.email.tap();
  await pl.email.fill(MAIL);
  await pl.pw.fill(PW);
  await pl.submit.tap();
  await p.waitForFunction(() => !document.querySelector('.lock-screen'), null, { timeout: 20000 });
  ok(true, 'スマートフォン：指で押してログインできる');
  await p.evaluate(() => Tsuzuri.App.openSettings('security'));
  await p.getByRole('button', { name: 'メールアドレス・パスワードを変える' }).waitFor();
  const secBtns = await p.evaluate(() => [...document.querySelectorAll('.sec-list .btn, .sec-list .lock-row')].map((b) => Math.round(b.getBoundingClientRect().height)));
  ok(secBtns.length >= 4 && secBtns.every((x) => x >= 44), 'スマートフォン：セキュリティのボタンが 44px 以上：' + secBtns.join(','));
  await p.getByRole('button', { name: 'メールアドレス・パスワードを変える' }).tap();
  await p.locator('.modal .pw-form input[type=email]').waitFor();
  const dsz = await p.evaluate(() => {
    const m = [...document.querySelectorAll('.modal')].pop();
    return [...m.querySelectorAll('.pw-form .input, .pw-form .pw-actions .btn')].map((x) => Math.round(x.getBoundingClientRect().height));
  });
  ok(dsz.length >= 4 && dsz.every((x) => x >= 44), 'スマートフォン：変える画面の欄とボタンも 44px 以上：' + dsz.join(','));
  if (SHOTS) await p.screenshot({ path: path.join(SHOTS, 'login-phone-change.png') });
  // 新しいパスワードを決める画面：8〜14文字の「短い」知らせが、スマートフォンの幅に収まる
  const cm1 = p.locator('.modal').last();
  await cm1.locator('input[type=email]').fill(MAIL);
  await cm1.locator('input[autocomplete="current-password"]').fill(PW);
  await cm1.getByRole('button', { name: '次へ' }).tap();
  await p.locator('.modal .pw-form input[autocomplete="new-password"]').first().waitFor({ timeout: 20000 });
  const cm2 = p.locator('.modal').last();
  await cm2.locator('input[autocomplete="new-password"]').nth(0).fill('kumonoue7');
  await cm2.locator('input[autocomplete="new-password"]').nth(1).fill('kumonoue7');
  const weakPhone = await p.evaluate(() => {
    const m = [...document.querySelectorAll('.modal')].pop();
    const h = m.querySelector('.pw-hint');
    const r = h.getBoundingClientRect();
    return { weak: h.classList.contains('pw-weak'), text: h.textContent, right: r.right, vw: innerWidth, over: document.documentElement.scrollWidth - innerWidth, btn: !m.querySelector('button[type=submit]').disabled };
  });
  ok(weakPhone.weak && /15文字より短いと/.test(weakPhone.text) && weakPhone.btn && weakPhone.right <= weakPhone.vw && weakPhone.over <= 0,
    'スマートフォン：新しいパスワードが8〜14文字なら、決められるうえで「短い」と知らせ、画面の幅に収まる');
  if (SHOTS) await p.screenshot({ path: path.join(SHOTS, 'login-phone-weak.png') });
  await cm2.getByRole('button', { name: 'やめる' }).tap();
  await phone.close();

  ok(errs.length === 0, 'ページのエラーなし' + (errs.length ? '：' + errs.join(' / ') : ''));
  ok(csp.length === 0, 'CSP の違反なし' + (csp.length ? '：' + csp.join(' / ') : ''));
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
