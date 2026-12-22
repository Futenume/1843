// 作品を失わないための守りの確認（任意）。Playwright が必要です。
//   node tools/build.mjs のあとで python3 -m http.server 8765 &   （リポジトリ直下で）
//   node tests/e2e-safety.js
// ・一度にたくさんの字が消えたとき（すべて選んで消した・上から打ち替えた）は、消す前の本文を版の履歴に「大きく消す前」として残し、
//   「元に戻す」を出す。少し消しただけでは出さない。切り取り・Ctrl+Z では版に残すだけで知らせない。あとの自動保存で上書きしない
// ・作品を開く途中で止まったことが2回続いたら、最後の作品を開かずに作品の一覧から始める（数は開き終えたら0に戻す）
// ・開く途中でエラーが出たら「夢筆をうまく開けませんでした」を出し、すべての作品を書き出せる。作品の一覧から開き直せる
// ・プライバシーポリシーのページ（privacy.html）を開ける・外部のものを読み込まない・設定から開ける・オフラインでも開ける
const { chromium, devices } = require('playwright');
const fs = require('fs');
function ok(c, m) { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) process.exitCode = 1; }
const BASE = process.env.BASE_URL || 'http://127.0.0.1:8765/index.html';
const PRIVACY = BASE.replace(/index\.html$/, '') + 'privacy.html';

async function newCtx(browser, options) {
  const ctx = await browser.newContext(options);
  await ctx.addInitScript(() => {
    try { localStorage.setItem('tsuzuri.tourAutoStarted', 'true'); localStorage.setItem('tsuzuri.tutorialVer', '4'); localStorage.setItem('tsuzuri.tipsOff', 'true'); } catch (e) { /* なし */ } // 初回のツアーは出さない
    // テスト用：sessionStorage の印で、作品を開くところ（Store.loadProject）を止める・失敗させる
    // （app.js より先に DOMContentLoaded を待つので、アプリが開き始める前に差し替えられる）
    const mode = sessionStorage.getItem('test.loadProject');
    if (mode) {
      document.addEventListener('DOMContentLoaded', () => {
        const S = window.Tsuzuri && window.Tsuzuri.Store;
        if (!S) return;
        S.loadProject = mode === 'hang' ? () => new Promise(() => {}) : async () => { throw new Error('テスト用の失敗'); };
      });
    }
  });
  return ctx;
}
async function newPage(ctx) {
  const page = await ctx.newPage();
  await page.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
  const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  return { page, errs };
}
const settle = async (page) => {
  await page.waitForFunction(() => !document.querySelector('.boot') || document.querySelector('.boot.boot-out'), null, { timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(400);
};
const guards = (page) => page.evaluate(() => {
  const p = window.Tsuzuri.App.project;
  return p ? p.chapters.flatMap((c) => c.snapshots.filter((s) => s.guard).map((s) => ({ ch: c.id, label: s.label, body: s.body }))) : [];
});
const toastAction = (page) => page.locator('#toast.show .toast-action', { hasText: '元に戻す' });
const ls = (page, k) => page.evaluate((key) => localStorage.getItem(key), k);

(async () => {
  const browser = await chromium.launch();

  console.log('一度にたくさん消したとき（パソコン）');
  {
    const ctx = await newCtx(browser, { viewport: { width: 1280, height: 820 } });
    const { page, errs } = await newPage(ctx);
    await page.goto(BASE);
    await settle(page);
    await page.getByRole('button', { name: 'サンプル作品を開く' }).click();
    await page.waitForSelector('.editor-input');
    await page.waitForTimeout(500);
    const ta = page.locator('.editor-input');
    const before = await ta.inputValue();
    ok(before.length >= 200, 'サンプルの本文がある（' + before.length + '字）');

    // 少し消しただけでは、版を残さない・知らせない
    await ta.focus();
    await page.keyboard.press('Control+End');
    for (let i = 0; i < 5; i++) await page.keyboard.press('Backspace');
    await page.waitForTimeout(200);
    ok((await guards(page)).length === 0, '少し消しただけでは「大きく消す前」を残さない');
    ok(await toastAction(page).count() === 0, '少し消しただけでは「元に戻す」を出さない');
    const base = await ta.inputValue();

    // すべて選んで消す
    await page.keyboard.press('Control+A');
    await page.keyboard.press('Delete');
    await page.waitForTimeout(200);
    ok(await ta.inputValue() === '', 'すべて選んで消した');
    let g = await guards(page);
    ok(g.length === 1 && g[0].label === '大きく消す前' && g[0].body === base, '消す前の本文を版の履歴に「大きく消す前」として残す');
    ok(await toastAction(page).isVisible(), '「元に戻す」を出す');
    ok((await page.locator('#toast').textContent()).includes('版の履歴'), '版の履歴に残したことを知らせる');
    await toastAction(page).click();
    await page.waitForTimeout(200);
    ok(await ta.inputValue() === base, '「元に戻す」で消す前の本文に戻る');
    ok((await page.locator('#toast').textContent()).includes('消す前の本文に戻しました'), '戻したことを知らせる');
    ok((await guards(page)).length === 1, '戻したときに、版を余分に増やさない');
    // 保存も戻っている
    await page.waitForTimeout(1200);
    const saved = await page.evaluate(async () => { const A = window.Tsuzuri.App; const p = await window.Tsuzuri.Store.loadProject(A.project.id); return p.chapters.map((c) => c.body); });
    ok(saved.includes(base), '戻した本文が保存されている');

    // もう一度すべて消す：同じ本文の版はもうあるので増やさないが、「元に戻す」は出す
    await ta.focus();
    await page.keyboard.press('Control+A');
    await page.keyboard.press('Backspace');
    await page.waitForTimeout(200);
    ok((await guards(page)).length === 1, '同じ本文の版は増やさない');
    ok(await toastAction(page).isVisible(), 'もう一度消したときも「元に戻す」を出す');
    await toastAction(page).click();
    await page.waitForTimeout(200);
    ok(await ta.inputValue() === base, 'また戻せる');

    // 上から打ち替える（すべて選んで、別の文を打つ）
    await ta.focus();
    await page.keyboard.press('Control+A');
    await page.keyboard.insertText('新しい書き出し。');
    await page.waitForTimeout(200);
    ok(await ta.inputValue() === '新しい書き出し。', 'すべて選んで打ち替えた');
    ok(await toastAction(page).isVisible(), '打ち替えたときも「元に戻す」を出す');
    // 書き足してから「元に戻す」を押すと、書き足した分を黙って捨てずに、版の履歴を開く
    await page.keyboard.insertText('続き');
    await page.waitForTimeout(100);
    if (await toastAction(page).isVisible()) {
      await toastAction(page).click();
      await page.waitForTimeout(300);
      ok(await page.locator('.modal .snapshot-list').count() === 1, '書き足したあとの「元に戻す」は、版の履歴を開く（書き足した分を消さない）');
      ok(await ta.inputValue() === '新しい書き出し。続き', '書き足した本文はそのまま');
      await page.keyboard.press('Escape');
      await page.waitForTimeout(200);
    } else ok(false, '「元に戻す」が出たまま');

    // ほかの話へ移る（版の自動保存が走る）→ 戻る：「大きく消す前」の版は上書きされない
    const other = await page.evaluate(() => { const A = window.Tsuzuri.App; const cur = A.project.chapters.find((c) => c.body.startsWith('新しい書き出し')); const o = A.project.chapters.find((c) => c !== cur); return { cur: cur.id, other: o && o.id }; });
    ok(!!other.other, 'サンプルにほかの話がある');
    await page.evaluate((id) => window.Tsuzuri.App.navigate('write', { id }), other.other);
    await page.waitForTimeout(400);
    await page.evaluate((id) => window.Tsuzuri.App.navigate('write', { id }), other.cur);
    await page.waitForTimeout(400);
    const snaps = await page.evaluate((id) => window.Tsuzuri.App.project.chapters.find((c) => c.id === id).snapshots.map((s) => ({ label: s.label, guard: !!s.guard, body: s.body })), other.cur);
    const gs = snaps.filter((s) => s.guard);
    ok(gs.length >= 1 && gs.some((s) => s.body === base), '話を移ったあとも、消す前の本文の版が残っている（自動保存で上書きしない）');
    ok(snaps[0].label === '自動保存' && snaps[0].body === '新しい書き出し。続き', '自動保存は、別の版として残る');

    // 切り取ったときは、版に残すだけで知らせない
    await ta.focus();
    await page.keyboard.press('Control+A');
    await page.keyboard.insertText('あ'.repeat(260));
    await page.waitForTimeout(150);
    await page.locator('#toast').evaluate((el) => { el.className = ''; });
    const n0 = (await guards(page)).length;
    await page.keyboard.press('Control+A');
    await page.keyboard.press('Control+X');
    await page.waitForTimeout(200);
    if (await ta.inputValue() === '') {
      ok((await guards(page)).length === n0 + 1, '切り取ったときも、消す前の本文を版に残す');
      ok(await toastAction(page).count() === 0, '切り取ったときは「元に戻す」を出さない（貼り付けで戻せる）');
    } else console.log('  - （このブラウザでは切り取りの操作を試せませんでした）');
    // Ctrl+Z などで戻したとき（inputType: historyUndo）も、版に残すだけで知らせない
    await page.evaluate(() => {
      const t = document.querySelector('.editor-input');
      t.value = 'い'.repeat(300);
      t.dispatchEvent(new InputEvent('input', { inputType: 'insertFromPaste' }));
    });
    await page.locator('#toast').evaluate((el) => { el.className = ''; });
    const n1 = (await guards(page)).length;
    await page.evaluate(() => {
      const t = document.querySelector('.editor-input');
      t.value = '';
      t.dispatchEvent(new InputEvent('input', { inputType: 'historyUndo' }));
    });
    await page.waitForTimeout(150);
    ok((await guards(page)).length === n1 + 1, 'Ctrl+Z などで戻したときも、版に残す');
    ok(await toastAction(page).count() === 0, 'Ctrl+Z などで戻したときは「元に戻す」を出さない');
    ok(errs.length === 0, 'エラーなし ' + errs.join(' | '));
    await ctx.close();
  }

  console.log('一度にたくさん消したとき（スマホ）');
  {
    const ctx = await newCtx(browser, { ...devices['Pixel 7'] });
    const { page, errs } = await newPage(ctx);
    await page.goto(BASE);
    await settle(page);
    await page.getByRole('button', { name: 'サンプル作品を開く' }).click();
    await page.waitForSelector('.editor-input');
    await page.waitForTimeout(500);
    const ta = page.locator('.editor-input');
    const before = await ta.inputValue();
    await ta.tap();
    // スマホのキーボードで、すべて選んで消したときと同じ（選んだ所を消す input）
    await page.evaluate(() => { const t = document.querySelector('.editor-input'); t.setSelectionRange(0, t.value.length); });
    await page.keyboard.press('Backspace');
    await page.waitForTimeout(200);
    ok(await ta.inputValue() === '', 'すべて選んで消した');
    ok(await toastAction(page).isVisible(), '「元に戻す」が見える');
    const box = await toastAction(page).boundingBox();
    ok(box && box.height >= 44 && box.width >= 44 && box.y >= 0 && box.y + box.height <= page.viewportSize().height, '「元に戻す」が指で押せる大きさ（44×44 以上）で画面の中にある ' + JSON.stringify(box));
    await toastAction(page).tap();
    await page.waitForTimeout(200);
    ok(await ta.inputValue() === before, '「元に戻す」で戻る');
    ok(errs.length === 0, 'エラーなし ' + errs.join(' | '));
    await ctx.close();
  }

  console.log('開く途中で止まったことが続いたとき：作品の一覧から始める');
  {
    const ctx = await newCtx(browser, { viewport: { width: 1280, height: 820 } });
    const { page, errs } = await newPage(ctx);
    await page.goto(BASE);
    await settle(page);
    await page.getByRole('button', { name: 'サンプル作品を開く' }).click();
    await page.waitForSelector('.editor-input');
    await page.waitForTimeout(1200);
    const current = await ls(page, 'tsuzuri.current');
    ok(!!current, '開いていた作品を覚えている');
    ok(await ls(page, 'tsuzuri.bootTries') === '0', '開き終えたら、数は0');
    // 作品を開くところで止まる（固まる）ようにして、2回開く
    await page.evaluate(() => sessionStorage.setItem('test.loadProject', 'hang'));
    await page.reload();
    await page.waitForTimeout(1500);
    ok(await ls(page, 'tsuzuri.bootTries') === '1', '開き終えなかった回を数える（1回）');
    await page.reload();
    await page.waitForTimeout(1500);
    ok(await ls(page, 'tsuzuri.bootTries') === '2', '開き終えなかった回を数える（2回）');
    // 3回目：最後の作品を開かずに、作品の一覧から始める（止まる所を通らない）
    await page.reload();
    await settle(page);
    ok(await page.evaluate(() => window.Tsuzuri.App.route) === 'home', '作品の一覧から始める');
    ok(await page.locator('#safe-start-bar').isVisible(), '「前回うまく開けなかったので、作品の一覧から始めました」と知らせる');
    ok((await page.locator('#safe-start-bar').textContent()).includes('作品は消えていません'), '作品は消えていないと伝える');
    ok(await ls(page, 'tsuzuri.bootTries') === '0', '開き終えたので、数を0に戻す');
    ok(await ls(page, 'tsuzuri.current') === current, '開いていた作品の記録は消さない');
    ok(await page.locator('.project-card').count() >= 1, '作品の一覧に作品が出ている');
    // 知らせは、ダイアログより下（ダイアログを隠さない）
    const z = await page.evaluate(() => [getComputedStyle(document.getElementById('safe-start-bar')).zIndex, 100]);
    ok(+z[0] < z[1], '知らせはダイアログより下に重なる');
    await page.locator('#safe-start-bar button', { hasText: '閉じる' }).click();
    ok(await page.locator('#safe-start-bar').count() === 0, '「閉じる」で消える');
    // 止まる原因がなくなったら、次はいつもどおり最後の作品を開く
    await page.evaluate(() => sessionStorage.removeItem('test.loadProject'));
    await page.reload();
    await settle(page);
    ok(await page.locator('.editor-input').count() === 1, '次はいつもどおり、前に開いていた作品を開く');
    ok(await page.locator('#safe-start-bar').count() === 0, '知らせは出ない');
    ok(errs.length === 0, 'エラーなし ' + errs.join(' | '));
    await ctx.close();
  }

  console.log('開く途中でエラーが出たとき：逃げ道の画面');
  {
    const ctx = await newCtx(browser, { viewport: { width: 1280, height: 820 }, acceptDownloads: true });
    const { page } = await newPage(ctx);
    await page.goto(BASE);
    await settle(page);
    await page.getByRole('button', { name: 'サンプル作品を開く' }).click();
    await page.waitForSelector('.editor-input');
    await page.waitForTimeout(1200);
    const title = await page.evaluate(() => window.Tsuzuri.App.project.title);
    const bodies = await page.evaluate(() => window.Tsuzuri.App.project.chapters.map((c) => c.body));
    await page.evaluate(() => sessionStorage.setItem('test.loadProject', 'fail'));
    await page.reload();
    await settle(page);
    const rescue = page.locator('#rescue');
    ok(await rescue.isVisible(), '「夢筆をうまく開けませんでした」の画面を出す');
    ok((await rescue.textContent()).includes('消えていません'), '作品は消えていないと伝える');
    ok((await rescue.textContent()).includes('テスト用の失敗'), '問題の内容を出す');
    ok(await page.evaluate(() => document.activeElement && document.activeElement.textContent.includes('作品の一覧から開き直す')), '最初のボタンに移る（キーボードでも選べる）');
    ok(await page.evaluate(() => !document.querySelector('.boot') || !!document.querySelector('.boot.boot-out')), '読み込み画面に閉じ込めない');
    // すべての作品を書き出す：パスワードをかけるかを聞く（この画面より上に出る）→ かけずに書き出す
    await page.getByRole('button', { name: 'すべての作品を書き出す（バックアップ）' }).click();
    const plain = page.getByRole('button', { name: 'かけずに書き出す' });
    await plain.waitFor({ timeout: 3000 }).catch(() => {});
    ok(await plain.isVisible(), 'パスワードをかけるかを聞くダイアログが、この画面の上に見える');
    const top = await plain.evaluate((el) => { const r = el.getBoundingClientRect(); const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !!hit && (hit === el || el.contains(hit)); });
    ok(top, 'ダイアログのボタンを押せる（この画面に隠れていない）');
    const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 5000 }).catch(() => null), plain.click()]);
    ok(!!dl, 'バックアップのファイルを書き出す');
    if (dl) {
      const file = await dl.path();
      const data = JSON.parse(fs.readFileSync(file, 'utf8'));
      ok(/^yumefude_all_.*\.tsuzuri\.json$/.test(dl.suggestedFilename()), 'ファイル名 ' + dl.suggestedFilename());
      ok(data.app === 'tsuzuri' && Array.isArray(data.projects) && data.projects.some((p) => p.title === title), '書き出したファイルに作品が入っている');
      const p = data.projects.find((x) => x.title === title);
      ok(p && bodies.every((b) => p.chapters.some((c) => c.body === b)), '本文もそのまま入っている');
    }
    await page.waitForTimeout(200);
    ok((await page.locator('#rescue [role=status]').textContent()).includes('作品を書き出しました'), '書き出したことを知らせる');
    // 入った所・見つけ方の画面も、この画面の上に出る（作品をうまく開けないときこそ、どこに入ったかが大事）
    const done = page.locator('.modal', { hasText: 'バックアップを書き出しました' });
    ok(await done.count() === 1 && (await done.textContent()).includes('「ダウンロード」フォルダ'), '入った所と見つけ方の画面が出る');
    const close = done.getByRole('button', { name: '閉じる' }).last();
    ok(await close.evaluate((el) => { const r = el.getBoundingClientRect(); const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !!hit && (hit === el || el.contains(hit)); }), 'その画面のボタンも押せる（この画面に隠れていない）');
    await close.click();
    // 作品の一覧から開き直す（原因がなくなっていなくても、最後の作品を開かずに始める）
    await Promise.all([page.waitForEvent('load'), page.getByRole('button', { name: '作品の一覧から開き直す' }).click()]);
    await settle(page);
    ok(await page.locator('#rescue').count() === 0, '開き直すと、逃げ道の画面は出ない');
    ok(await page.evaluate(() => window.Tsuzuri.App.route) === 'home', '作品の一覧から始まる');
    ok(await page.locator('#safe-start-bar').isVisible(), '作品の一覧から始めたことを知らせる');
    // 原因がなくなれば、もう一度開くで元どおり
    await page.evaluate(() => sessionStorage.removeItem('test.loadProject'));
    await page.reload();
    await settle(page);
    ok(await page.locator('.editor-input').count() === 1, '原因がなくなれば、いつもどおり作品を開く');
    const after = await page.evaluate(() => window.Tsuzuri.App.project.chapters.map((c) => c.body));
    ok(JSON.stringify(after) === JSON.stringify(bodies), '作品は少しも変わっていない');
    await ctx.close();
  }

  console.log('プライバシーポリシーのページ');
  {
    const ctx = await newCtx(browser, { viewport: { width: 1280, height: 820 } });
    const { page, errs } = await newPage(ctx);
    const outside = [];
    page.on('request', (r) => { if (!r.url().startsWith(new URL(BASE).origin)) outside.push(r.url()); });
    await page.addInitScript(() => { window.__csp = []; document.addEventListener('securitypolicyviolation', (e) => window.__csp.push(e.violatedDirective + ' ' + e.blockedURI)); });
    const res = await page.goto(PRIVACY);
    ok(res && res.status() === 200, 'privacy.html を開ける');
    ok((await page.title()).includes('プライバシーポリシー'), 'ページの題名');
    const text = await page.locator('body').textContent();
    for (const s of ['まとめ', '端末に保存するもの', '外へ送るもの', 'データを消すには', '問い合わせ']) ok(text.includes(s), '「' + s + '」の節がある');
    for (const s of ['Anthropic', 'Wikipedia', 'Google Fonts', 'GitHub Pages', 'IndexedDB']) ok(text.includes(s), s + ' について書いてある');
    ok(outside.length === 0, '外部のものを読み込まない ' + outside.join(' '));
    ok(await page.locator('a[href="./index.html"]').count() >= 1, '夢筆に戻るリンクがある');
    const ext = await page.$$eval('a[href^="http"]', (as) => as.filter((a) => !/noopener/.test(a.rel || '') || a.target !== '_blank').map((a) => a.href));
    ok(ext.length === 0, '外のサイトへのリンクは、別のタブで noopener で開く ' + ext.join(' '));
    ok((await page.evaluate(() => window.__csp)).length === 0, 'CSP の違反なし');
    // 狭い画面でも横にはみ出さない
    await page.setViewportSize({ width: 360, height: 740 });
    ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), 'スマホの幅でも横にはみ出さない');
    // オフライン用の保存（sw.js）に入っている
    const sw = await (await page.request.get(BASE.replace(/index\.html$/, '') + 'sw.js')).text();
    ok(/"privacy\.html"/.test(sw), 'オフライン用の保存（sw.js）に privacy.html が入っている');

    // 設定 → データ から開ける
    await page.setViewportSize({ width: 1280, height: 820 });
    await page.goto(BASE);
    await settle(page);
    await page.evaluate(() => window.Tsuzuri.App.openSettings('data'));
    await page.waitForTimeout(300);
    const link = page.locator('.modal a.privacy-link');
    ok(await link.count() === 1, '設定 → データ に「プライバシーポリシー」のリンクがある');
    ok(await link.getAttribute('href') === 'privacy.html' && await link.getAttribute('target') === '_blank' && /noopener/.test(await link.getAttribute('rel')), 'リンクは別のタブで開く（書いている画面はそのまま）');
    const [popup] = await Promise.all([page.waitForEvent('popup', { timeout: 5000 }).catch(() => null), link.click()]);
    ok(!!popup, 'リンクを押すと別のタブで開く');
    if (popup) {
      await popup.waitForLoadState('domcontentloaded');
      ok((await popup.title()).includes('プライバシーポリシー'), '開いたのはプライバシーポリシー');
      await popup.close();
    }

    // オフラインでも開ける（サービスワーカーの保存から）
    await page.waitForFunction(() => navigator.serviceWorker && navigator.serviceWorker.controller, null, { timeout: 15000 }).catch(() => {});
    if (!(await page.evaluate(() => !!navigator.serviceWorker.controller))) { await page.reload(); await page.waitForTimeout(1500); }
    ok(await page.evaluate(() => !!navigator.serviceWorker.controller), 'サービスワーカーが動いている');
    await page.waitForTimeout(800);
    await ctx.setOffline(true);
    const off = await page.goto(PRIVACY).catch((e) => null);
    ok(!!off && (await page.title()).includes('プライバシーポリシー'), 'オフラインでもプライバシーポリシーを開ける');
    await ctx.setOffline(false);
    ok(errs.length === 0, 'エラーなし ' + errs.join(' | '));
    await ctx.close();
  }

  await browser.close();
})();
