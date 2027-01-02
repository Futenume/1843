// ネタのメモ（作品を作らずに書くメモ）を、画面を動かして確かめる。
//   python3 -m http.server 8765 &   （リポジトリ直下で） のあとに  node tests/e2e-neta.js
//   E2E_ONLY=write,into で、その組だけを動かす（write, into, keep, safe, phone）
// ・作品が1つも無くても、「作品」の一覧から開いて書ける
// ・探す・種類でしぼる・書き直す・上に留める
// ・取り込む：いま開いている作品・ほかの作品・新しい作品を作って。まとめて取り込む
// ・取り込んでも、メモは残る（「取り込み済み」が出る）。消すときは、かならず先に確かめる
// ・書いたメモは残り、バックアップに入って、戻せる
// ・幅320pxのスマートフォンでも、はみ出さない
const { chromium } = require('playwright');
const BASE = process.env.BASE_URL || 'http://127.0.0.1:8765/index.html';
const ONLY = (process.env.E2E_ONLY || '').split(',').filter(Boolean);
const PC = { viewport: { width: 1280, height: 820 } };
const PHONE = { viewport: { width: 360, height: 740 }, isMobile: true, hasTouch: true };
let ng = 0;
const ok = (c, m) => { if (!c) ng++; console.log((c ? '  ✓ ' : '  ✗ ') + m); };

/** 保存場所に入るまで待つ（書き換えは 0.7 秒まとめてから保存する） */
async function saved(page, id, n) {
  for (let i = 0; i < 40; i++) {
    if ((await ideasOf(page, id)).length >= n) return true;
    await page.waitForTimeout(200);
  }
  return false;
}
const started = (page) => page.waitForFunction(() => window.Tsuzuri && Tsuzuri.App && Tsuzuri.App.openProject && !document.getElementById('boot') && (Tsuzuri.App.project || document.querySelector('.home-feedback')));

async function setup(browser, dev) {
  const ctx = await browser.newContext(Object.assign({ serviceWorkers: 'block', locale: 'ja-JP', timezoneId: 'Asia/Tokyo' }, dev || PC));
  await ctx.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
  await ctx.addInitScript(() => {
    if (!/^(http|file)/.test(location.protocol)) return;
    try {
      ['tourAutoStarted', 'tourOffered', 'renameNoticed', 'tipsOff'].forEach((k) => localStorage.setItem('tsuzuri.' + k, 'true'));
      localStorage.setItem('tsuzuri.tutorialVer', '4'); localStorage.setItem('tsuzuri.newsSeen', '"2999-01-01"');
    } catch (e) { /* なし */ }
  });
  const page = await ctx.newPage(); const errs = []; page.on('pageerror', (e) => errs.push(e.message));
  await page.goto(BASE); await started(page);
  return { ctx, page, errs };
}
/** 作品を1つ作って開く */
const makeWork = (page, title, where) => page.evaluate(async ([t, w]) => {
  const S = Tsuzuri.Store; const p = S.newProject(t); S.normalize(p); await S.saveProject(p);
  if (w) await Tsuzuri.App.openProject(p.id, w);
  return p.id;
}, [title, where || '']);
/** 保存場所に、直にメモを置く（画面を動かす手間を省くため） */
const seed = (page, rows) => page.evaluate(async (list) => {
  const N = Tsuzuri.Neta; await N.load();
  for (const [body, kind, tags] of list) await N.add(body, kind, tags);
}, rows);
const openNeta = async (page) => { await page.getByRole('button', { name: /ネタのメモ/ }).first().click(); await page.waitForSelector('.neta'); };
const cards = (page) => page.locator('.neta-card');
const heads = (page) => page.locator('.neta-head').allTextContents();
const ideasOf = (page, id) => page.evaluate(async (pid) => {
  const p = await Tsuzuri.Store.loadProject(pid);
  return p.ideas.map((i) => i.kind + '：' + i.body);
}, id);

const T = {
  async write(browser) {
    console.log('■ 作品を作らずに書く');
    const { ctx, page, errs } = await setup(browser);
    ok(await page.getByRole('button', { name: /ネタのメモ/ }).count() === 1, '作品が1つも無くても、ボタンがある');
    await openNeta(page);
    ok(await page.locator('.modal-overlay .neta').count() === 1, '作品一覧からは、ダイアログで開く');
    ok(/まだメモがありません/.test(await page.locator('.neta .empty').textContent()), 'はじめは空で、そう書いてある');
    ok(await page.locator('.neta-filters').count() === 0, 'メモが無いうちは、探す欄を出さない');

    await page.locator('.neta-input').fill('雨の日にしか開かない古本屋の話');
    await page.selectOption('.neta-add select', 'シーン');
    await page.locator('.neta-add input[type="text"]').fill('雨、店');
    await page.getByRole('button', { name: 'メモする' }).click();
    await page.waitForSelector('.neta-card');
    ok(await cards(page).count() === 1, '書いたメモが出る');
    ok(await page.locator('.neta-input').inputValue() === '', '書いた欄は空になり、続けて書ける');
    ok((await page.locator('.neta-meta').first().textContent()).includes('#雨'), 'タグが付く');
    ok(await page.evaluate(() => Tsuzuri.Neta.count) === 1 && await page.evaluate(() => Tsuzuri.App.project) === null, '作品を作らずに書けている');

    await seed(page, [['主人公は、左利きだと嘘をついている', 'アイデア', ''], ['「だから、行くなと言ったのに」', '台詞', '']]);
    await page.evaluate(() => Tsuzuri.NetaView.render());
    ok(await cards(page).count() === 3, '3件になった');
    await page.locator('.neta-filters .input').fill('古本屋');
    ok(await cards(page).count() === 1, '言葉で探せる');
    await page.locator('.neta-filters .input').fill('');
    await page.getByRole('button', { name: '台詞', exact: true }).click();
    ok(await cards(page).count() === 1 && (await heads(page))[0].includes('行くなと'), '種類でしぼれる');
    await page.getByRole('button', { name: 'すべて' }).click();
    ok(await cards(page).count() === 3, '「すべて」で戻る');

    // 書き直す・上に留める
    await cards(page).first().getByTitle('書き直す').click();
    await page.locator('.modal').last().locator('textarea').fill('「だから、行くなと言っただろう」');
    await page.locator('.modal').last().getByRole('button', { name: '直す', exact: true }).click();
    await page.waitForTimeout(120);
    ok((await heads(page)).some((t) => t.includes('言っただろう')), '書き直せる');
    await cards(page).last().getByTitle('上に留める').click();
    await page.waitForTimeout(120);
    ok((await heads(page))[0].includes('古本屋'), '上に留めると、いちばん上に来る');
    ok(!errs.length, 'エラーなし ' + errs.join(' / ')); await ctx.close();
  },

  async into(browser) {
    console.log('■ 作品に取り込む');
    const { ctx, page, errs } = await setup(browser);
    const id = await makeWork(page, 'はじめの作品', 'ideas');
    await seed(page, [['城の地下には、古い駅がある', '設定', '城'], ['主人公は、左利きだと嘘をついている', 'アイデア', ''], ['「だから、行くなと言ったのに」', '台詞', '']]);
    ok(await page.locator('.quick-add .idea-neta').count() === 1, 'アイデアの画面からも開ける');
    ok(await page.locator('.idea-mode .tab[data-tab="neta"]').count() === 1, 'アイデア帳に「ネタのメモ」のタブがある');
    await openNeta(page);
    ok(await page.locator('.ideas .neta.inline').count() === 1, 'ダイアログではなく、アイデア帳の中にそのまま出る');
    ok(await page.locator('.modal-overlay').count() === 0, 'ダイアログは開かない');

    // いま開いている作品へ：1回押すだけ
    await cards(page).filter({ hasText: '古い駅' }).getByRole('button', { name: 'この作品に入れる' }).click();
    const kept = await saved(page, id, 1);
    ok(kept && (await ideasOf(page, id)).join() === '設定：城の地下には、古い駅がある', 'その作品のアイデア帳に入り、保存される');
    ok((await page.locator('.neta-into').textContent()).includes('はじめの作品'), 'メモに「取り込み済み」が出る');
    ok(await cards(page).count() === 3, '取り込んでも、メモは残る');
    ok(await page.evaluate(() => Tsuzuri.App.project.ideas.length) === 1, '開いている作品の中身も、すぐ変わる');

    // まとめて、新しい作品へ
    await cards(page).nth(1).locator('input[type="checkbox"]').check();
    await cards(page).nth(2).locator('input[type="checkbox"]').check();
    ok(/2件を選んでいます/.test(await page.locator('.neta-bar').textContent()), '選んだ数が出る');
    await page.getByRole('button', { name: 'ほかの作品に入れる' }).click();
    await page.waitForSelector('.neta-picks');
    ok(!(await page.locator('.neta-picks').textContent()).includes('いま開いている作品'), 'ほかの作品に入れるときは、開いている作品を出さない');
    await page.locator('.neta-picks').getByRole('button', { name: /新しい作品を作って入れる/ }).click();
    await page.locator('input[placeholder="作品名"]').fill('あとから作った作品');
    await page.getByRole('button', { name: '作って入れる' }).click();
    await page.waitForTimeout(400);
    const made = await page.evaluate(async () => (await Tsuzuri.Store.listProjects()).find((m) => m.title === 'あとから作った作品').id);
    ok(await saved(page, made, 2), '新しい作品を作って、2件まとめて入れられる');
    ok(await page.locator('.neta-bar').count() === 0, '取り込んだら、選ぶのをやめる');
    ok(await cards(page).count() === 3, 'まとめて取り込んでも、メモは残る');
    ok(!errs.length, 'エラーなし ' + errs.join(' / ')); await ctx.close();
  },

  async keep(browser) {
    console.log('■ 残る・バックアップに入る');
    const { ctx, page, errs } = await setup(browser);
    await seed(page, [['開き直しても残るか', 'アイデア', 'ためし']]);
    await page.reload(); await started(page);
    await page.waitForFunction(() => Tsuzuri.Neta.count === 1);
    await openNeta(page);
    ok((await heads(page))[0] === '開き直しても残るか', '開き直しても残る');
    ok(/1/.test(await page.getByRole('button', { name: /ネタのメモ/ }).first().textContent()), '一覧のボタンに、数が出る');

    // バックアップに入り、戻せる（同じものは増えない）
    const pack = await page.evaluate(async () => {
      const one = await Tsuzuri.App.backupOf({ project: Tsuzuri.Store.newProject('1つだけ') }, []);
      const all = await Tsuzuri.App.backupOf({ projects: [] }, []);
      return { one: !!one.neta, all: all.neta };
    });
    ok(!pack.one, '1つの作品のファイルには、入れない（人に渡すことがある）');
    ok(pack.all && pack.all.list.length === 1, '全部のバックアップには入る');
    const again = await page.evaluate(async (p) => {
      const N = Tsuzuri.Neta;
      await N.remove(N.list[0].id);
      const a = await N.unpack(p); const b = await N.unpack(p);
      return [a, b, N.count];
    }, pack.all);
    ok(again[0] === 1 && again[1] === 0 && again[2] === 1, '戻せる。同じメモは二度足さない');
    ok(!errs.length, 'エラーなし ' + errs.join(' / ')); await ctx.close();
  },

  async safe(browser) {
    console.log('■ 消すときは、先に確かめる');
    const { ctx, page, errs } = await setup(browser);
    await seed(page, [['消すかどうかのメモ', 'アイデア', ''], ['残るほうのメモ', 'アイデア', '']]); // あとに書いたものが上に出る
    await openNeta(page);
    await cards(page).first().getByTitle('消す').click();
    await page.waitForSelector('.modal');
    const say = await page.locator('.modal').last().textContent();
    ok(/消します/.test(say) && /元に戻せません/.test(say), '何が起きるかを書いて、先に確かめる');
    await page.getByRole('button', { name: 'キャンセル' }).click();
    await page.waitForTimeout(120);
    ok(await cards(page).count() === 2, 'キャンセルでは、消えない');
    await cards(page).first().getByTitle('消す').click();
    await page.waitForSelector('.modal');
    await page.locator('.modal').last().getByRole('button', { name: '消す' }).click();
    await page.waitForTimeout(200);
    ok(await cards(page).count() === 1 && (await heads(page))[0] === '消すかどうかのメモ', '「消す」で、押したメモだけ消える');

    // 字としてのいたずら（スクリプト）を書いても、そのまま字として出る
    await page.evaluate(() => Tsuzuri.Neta.add('<img src=x onerror="window.__ng=1">', 'アイデア'));
    await page.evaluate(() => Tsuzuri.NetaView.render());
    await page.waitForTimeout(150);
    ok(await page.evaluate(() => !window.__ng) && (await heads(page)).some((t) => t.includes('<img')), '書いた字は、字のまま出る');
    // ダイアログごと外されても（ほかの画面を閉じるときなど）、開き直せる
    await page.evaluate(() => document.querySelectorAll('.modal-overlay').forEach((x) => x.remove()));
    await openNeta(page);
    ok(await cards(page).count() === 2, 'ダイアログを外されても、開き直せる');
    ok(!errs.length, 'エラーなし ' + errs.join(' / ')); await ctx.close();
  },

  async phone(browser) {
    console.log('■ スマートフォン（360px）');
    const { ctx, page, errs } = await setup(browser, PHONE);
    await seed(page, [['雨の日にしか開かない古本屋の話。店主は、傘を三本しか置かない', 'シーン', '雨、店'], ['魔法は、使うたびに記憶を一つ失う', '設定', '魔法']]);
    await openNeta(page);
    ok(await cards(page).count() === 2, 'スマートフォンでも出る');
    const fit = await page.evaluate(() => {
      const over = [...document.querySelectorAll('.neta-card, .neta-bar, .neta-add')].some((e) => e.scrollWidth > e.clientWidth + 1);
      const small = [...document.querySelectorAll('.neta-card .btn')].filter((b) => b.getBoundingClientRect().height < 30).length;
      return { over, small, wide: document.documentElement.scrollWidth <= window.innerWidth + 1 };
    });
    ok(!fit.over, '札が、右へはみ出さない');
    ok(fit.wide, '画面全体も、横にはみ出さない');
    await cards(page).first().locator('input[type="checkbox"]').check();
    ok(await page.locator('.neta-bar').isVisible(), 'まとめる帯が出る');
    ok(!errs.length, 'エラーなし ' + errs.join(' / ')); await ctx.close();
  },
};

(async () => {
  const browser = await chromium.launch();
  for (const k of Object.keys(T)) { if (ONLY.length && !ONLY.includes(k)) continue; try { await T[k](browser); } catch (e) { ng++; console.log('  ✗ 途中で止まった：' + (e.stack || e.message).split('\n').slice(0, 6).join('\n    ')); } }
  await browser.close();
  console.log(ng ? `\n${ng} 件うまくいきませんでした` : '\nすべて通りました'); process.exit(ng ? 1 : 0);
})();
