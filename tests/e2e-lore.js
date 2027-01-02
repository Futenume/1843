// 設定資料（人物・場所・用語・組織・生物・年表）の使いやすさの確認（任意）。Playwright が必要です。
//   node tools/build.mjs のあとで python3 -m http.server 8765 &   （リポジトリ直下で）
//   node tests/e2e-lore.js
// ・検索：名前・読み・別名のほか、説明の欄・自由項目・メモの中も探す。どの欄で見つかったかを一覧に出す。カタカナでもひらがなの読みに当たる
// ・並べ方：並べた順（はじめは登録した順。「順番を変える」の ↑↓ で並べ替える）・五十音順（読み）・最近直した順。選んだ並べ方は覚えておく
// ・つながり：ほかの項目からこの項目へのつながり（呼ばれ方・代表・構成員・中にある場所・拠点・年表の出来事）を出し、押すとその項目へ
// ・ごみ箱：項目を消すと、確かめずにごみ箱へ移り、「元に戻す」で戻せる。ほかの人物からの関係・地図に置いた生物の絵・すみかも一緒に戻る。
//   ごみ箱の画面から戻せる・完全に削除は確かめてから。ごみ箱がいっぱいのときだけは先に確かめる（いちばん古いものが消えるため）
// ・関係・自由項目・年表の出来事を消しても「元に戻す」で戻せる
// ・読み込み：ごみ箱の中身を確かめて読み込む（30日を過ぎたものだけ消え、壊れたものは落とす）
// ・見た目：PC では見出しと入力欄の高さがそろい、タブの名前が切れない。スマートフォンでは押す所が 44px 以上・関係の欄に見出しが出る・
//   横にはみ出さない・絵の枠の案内が指で使う言い方になる・年表の「場所」が縦に折れない。一覧に「null」などのごみが出ない
const { chromium } = require('playwright');
function ok(c, m) { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) process.exitCode = 1; }
const BASE = process.env.BASE_URL || 'http://127.0.0.1:8765/index.html';

async function open(browser, options) {
  const ctx = await browser.newContext(options);
  await ctx.addInitScript(() => {
    try { localStorage.setItem('tsuzuri.tourAutoStarted', 'true'); localStorage.setItem('tsuzuri.tutorialVer', '4'); localStorage.setItem('tsuzuri.tipsOff', 'true'); } catch (e) { /* なし */ } // 初回のツアーは出さない
  });
  const page = await ctx.newPage();
  await page.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
  const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/ERR_FAILED|fonts/.test(m.text())) errs.push(m.text()); });
  await page.goto(BASE);
  await page.waitForFunction(() => !document.querySelector('.boot') || document.querySelector('.boot.boot-out'), null, { timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(300);
  await page.getByRole('button', { name: 'サンプル作品を開く' }).click();
  await page.waitForSelector('.editor-input');
  await page.waitForTimeout(300);
  return { ctx, page, errs };
}
/** 設定資料のタブを、ふつうの人と同じように押して開く */
async function tab(page, label) {
  if (!(await page.locator('.lore-tab').count())) {
    await page.evaluate(() => window.Tsuzuri.App.navigate('lore'));
    await page.waitForSelector('.lore-tab');
  }
  await page.locator('.lore-tab', { hasText: label }).first().click();
  await page.waitForTimeout(250);
}
async function openItem(page, tabLabel, name) {
  await tab(page, tabLabel);
  await page.locator('.entry-item', { hasText: name }).first().click();
  await page.waitForSelector('.entry-name-input');
  await page.waitForTimeout(250);
}
async function trashCurrent(page) {
  await page.locator('.entry-form button[title="その他"]').first().click();
  await page.getByRole('menuitem', { name: '削除（ごみ箱へ）' }).click();
  await page.waitForTimeout(300);
}
const names = (page) => page.$$eval('.entry-list .entry-item .entry-item-name', (els) => els.map((el) => el.textContent.trim()));
const data = (page) => page.evaluate(() => {
  const p = window.Tsuzuri.App.project;
  const by = (n) => p.entries.find((e) => e.name === n);
  return {
    ids: p.entries.map((e) => e.id), names: p.entries.map((e) => e.name),
    rio: by('リオ・アルベイン'), serena: by('セレナ・ヴァルト'), gard: by('ガルド'), wolf: by('霧狼'),
    trash: (p.loreTrash || []).map((t) => ({ name: t.entry.name, id: t.entry.id, rels: t.rels.length, stamps: t.stamps.length, habs: t.habs.length })),
    maps: (p.maps || []).map((m) => ({ stamps: (m.stamps || []).map((s) => s && s.a).filter(Boolean), habs: (m.areas || []).filter((a) => a.creature).map((a) => a.id + ':' + a.creature) })),
    timeline: p.timeline.map((t) => t.title),
  };
});
const toastText = (page) => page.evaluate(() => { const t = document.getElementById('toast'); return t && /show/.test(t.className) ? t.textContent : ''; });

(async () => {
  const browser = await chromium.launch();

  // ───────────── PC ─────────────
  console.log('PC：検索');
  let { ctx, page, errs } = await open(browser, { viewport: { width: 1440, height: 900 } });
  await tab(page, '人物');
  const listText = await page.locator('.lore-list-pane').textContent();
  ok(!/\bnull\b|undefined|NaN/.test(listText), '一覧に「null」などのごみが出ない（ごみ箱が空のとき）');
  ok(!(await page.locator('.lore-trash-btn').count()), 'ごみ箱が空のときは「ごみ箱」のボタンを出さない');
  ok(/3件/.test(await page.locator('.lore-list-tools').textContent()), '件数を出す（3件）');
  const search = page.locator('.lore-list-pane input[type="search"]');
  await search.fill('騎士');
  await page.waitForTimeout(250);
  let shown = await names(page);
  ok(shown.length === 2 && shown.some((s) => /リオ/.test(s)) && shown.some((s) => /ガルド/.test(s)), `説明の欄の中も探す（「騎士」→ リオ・ガルド：${shown.length}件）`);
  ok(/2件見つかりました（3件中）/.test(await page.locator('.lore-list-tools').textContent()), '見つかった数と全体の数を出す');
  const hit = await page.locator('.entry-item', { hasText: 'リオ' }).locator('.entry-item-hit').textContent();
  ok(/目的・動機：.*騎士/.test(hit), `どの欄で見つかったかを出す（${hit}）`);
  await search.fill('小僧');
  await page.waitForTimeout(200);
  shown = await names(page);
  ok(shown.length === 1 && /ガルド/.test(shown[0]), '口調の欄の中も探す（「小僧」→ ガルド）');
  await search.fill('せれな');
  await page.waitForTimeout(200);
  shown = await names(page);
  ok(shown.length === 1 && /セレナ/.test(shown[0]) && !(await page.locator('.entry-item-hit').count()), '読みで見つかる（名前・読みで当たったときは、欄の説明を出さない）');
  await search.fill('ぬぬぬ');
  await page.waitForTimeout(200);
  ok(/3件中、見つかりません/.test(await page.locator('.lore-list-tools').textContent()), '見つからないときは件数の所に「見つかりません」');
  ok(/「ぬぬぬ」は見つかりませんでした。.*メモの中を探しました/.test(await page.locator('.entry-list').textContent()), '見つからないときは、どこを探したかを書く');
  await search.fill('');
  await tab(page, '用語');
  await page.locator('.lore-list-pane input[type="search"]').fill('セイショウ');
  await page.waitForTimeout(200);
  shown = await names(page);
  ok(shown.length === 1 && /星晶石/.test(shown[0]), 'カタカナで打っても、ひらがなの読みに当たる（セイショウ → 星晶石）');
  await page.locator('.lore-list-pane input[type="search"]').fill('');

  console.log('PC：並べ方');
  await tab(page, '人物');
  shown = await names(page);
  ok(/リオ/.test(shown[0]) && /セレナ/.test(shown[1]) && /ガルド/.test(shown[2]), '並べた順：はじめは登録した順');
  await page.locator('.lore-sort').selectOption('kana');
  await page.waitForTimeout(200);
  shown = await names(page);
  ok(/ガルド/.test(shown[0]) && /セレナ/.test(shown[1]) && /リオ/.test(shown[2]), '五十音順（読み）：ガルド → セレナ → リオ');
  ok(await page.evaluate(() => JSON.parse(localStorage.getItem('tsuzuri.loreSort'))) === 'kana', '選んだ並べ方を覚えておく');
  await page.locator('.entry-item', { hasText: 'セレナ' }).click();
  await page.waitForSelector('.entry-name-input');
  await page.locator('.entry-form textarea').first().fill('最近直した');
  await page.waitForTimeout(150);
  await page.locator('.lore-sort').selectOption('recent');
  await page.waitForTimeout(200);
  shown = await names(page);
  ok(/セレナ/.test(shown[0]), '最近直した順：いま直したセレナがいちばん上');
  await page.locator('.lore-sort').selectOption('added');

  console.log('PC：つながり');
  await openItem(page, '人物', 'リオ');
  let bl = await page.locator('.backlinks').textContent();
  ok(/つながり/.test(bl) && /ほかの人物から/.test(bl), '人物に「つながり」（ほかの人物から）を出す');
  ok(/セレナ・ヴァルト/.test(bl) && /「リオ」と呼ぶ/.test(bl) && /ガルド/.test(bl) && /「小僧／リオ」と呼ぶ/.test(bl), 'ほかの人物からの呼ばれ方を出す（「リオ」・「小僧／リオ」）');
  await page.locator('.backlinks .backlink', { hasText: 'セレナ' }).click();
  await page.waitForTimeout(300);
  ok(await page.locator('.entry-name-input').inputValue() === 'セレナ・ヴァルト', 'つながりを押すと、その項目が開く');
  await page.evaluate(() => {
    const p = window.Tsuzuri.App.project;
    const org = p.entries.find((e) => e.name === '王国騎士団');
    org.fields.leader = p.entries.find((e) => e.name === 'セレナ・ヴァルト').id;
    org.fields.members = '団長代理のほか、元副団長ガルド（相談役）など';
  });
  await openItem(page, '人物', 'ガルド');
  bl = await page.locator('.backlinks').textContent();
  ok(/主な構成員に名前がある組織/.test(bl) && /王国騎士団/.test(bl), '組織の「主な構成員」に名前があれば、その組織を出す');
  await openItem(page, '人物', 'セレナ');
  bl = await page.locator('.backlinks').textContent();
  ok(/代表をつとめる組織/.test(bl) && /王国騎士団/.test(bl), '組織の代表者なら、その組織を出す');
  await openItem(page, '場所', '王都ルーネ');
  bl = await page.locator('.backlinks').textContent();
  ok(/ここを拠点にする組織/.test(bl) && /王国騎士団/.test(bl), '場所に、そこを拠点にする組織を出す');
  ok(/ここで起きた出来事（年表）/.test(bl) && /リオ、見習い騎士になる/.test(bl), '場所に、そこで起きた年表の出来事を出す');
  await openItem(page, '場所', 'エルミナ王国');
  const groups = await page.$$eval('.backlinks .backlinks-title', (els) => els.map((x) => x.textContent + '：' + [...x.nextElementSibling.querySelectorAll('.backlink-name')].map((n) => n.textContent).join('・')));
  ok(groups.some((g) => /^この中にある場所：[^・]+・[^・]+・[^・]+$/.test(g)), `場所に、この中にある場所（3か所）を出す（${groups.join('／')}）`);
  await openItem(page, '場所', '王都ルーネ');
  await page.locator('.backlinks .backlink', { hasText: '見習い騎士' }).click();
  await page.waitForTimeout(300);
  ok(/年表/.test(await page.locator('.lore-tab.active').textContent()), '年表の出来事を押すと、年表が開く');

  console.log('PC：ごみ箱と「元に戻す」');
  let before = await data(page);
  const rioId = before.rio.id;
  await openItem(page, '人物', 'リオ');
  await trashCurrent(page);
  ok(!(await page.locator('.modal').count()), '消すときに確かめない（ごみ箱から戻せるため）');
  let t = await toastText(page);
  ok(/「リオ・アルベイン」をごみ箱に移しました（30日間は戻せます）/.test(t) && /元に戻す/.test(t), `「元に戻す」付きのお知らせを出す（${t.replace('元に戻す', '').trim()}）`);
  let d = await data(page);
  ok(!d.rio && d.trash.length === 1 && d.trash[0].rels === 2, 'ごみ箱へ移る（ほかの人物からの関係2件も覚えておく）');
  ok(d.serena.relations.every((r) => r.targetId !== rioId) && d.gard.relations.length === 0, 'ほかの人物から消した人物への関係は外す（消えた相手を指さない）');
  ok(await page.locator('.lore-trash-btn').count() === 1 && /ごみ箱（1）/.test(await page.locator('.lore-trash-btn').textContent()), '一覧の下に「ごみ箱（1）」が出る');
  await page.locator('#toast .toast-action').click();
  await page.waitForTimeout(400);
  d = await data(page);
  ok(d.rio && d.rio.id === rioId && d.ids[0] === rioId, '「元に戻す」で、同じ項目が元の位置（いちばん上）に戻る');
  ok(d.serena.relations[0].targetId === rioId && d.serena.relations.length === 2 && d.gard.relations.length === 1 && d.gard.relations[0].calls === '小僧／リオ', 'ほかの人物からの関係も、元の順番で戻る');
  ok(d.trash.length === 0, '戻したものは、ごみ箱から出る');
  ok(await page.locator('.entry-name-input').inputValue() === 'リオ・アルベイン', '戻した項目が開く');

  await openItem(page, '人物', 'セレナ');
  await trashCurrent(page);
  await page.locator('.lore-trash-btn').click();
  await page.waitForSelector('.modal .lore-trash-row');
  const row = await page.locator('.modal .lore-trash-row').first().textContent();
  ok(/セレナ・ヴァルト/.test(row) && /あと30日で完全に消えます/.test(row) && /ほかの人物からの関係1件も一緒に戻ります/.test(row), `ごみ箱の画面に、消えるまでの日数と一緒に戻るものを出す`);
  await page.locator('.modal .lore-trash-row').first().getByRole('button', { name: '戻す' }).click();
  await page.waitForTimeout(400);
  d = await data(page);
  ok(!(await page.locator('.modal').count()) && d.serena && d.rio.relations.some((r) => r.targetId === d.serena.id), 'ごみ箱の画面の「戻す」で戻る（関係もつなぎ直す）');

  console.log('PC：生物（地図に置いた絵・すみか）');
  before = await data(page);
  const wolfId = before.wolf.id;
  ok(before.maps[0].stamps.includes('creature:' + wolfId) && before.maps[0].habs.some((x) => x.endsWith(':' + wolfId)), '（前提）霧狼は地図に置かれ、すみかの領域がある');
  await openItem(page, '生物', '霧狼');
  await trashCurrent(page);
  t = await toastText(page);
  ok(/地図に置いた1か所の絵も一緒に/.test(t), 'お知らせに、地図の絵も一緒に移したと書く');
  d = await data(page);
  ok(!d.maps[0].stamps.includes('creature:' + wolfId) && !d.maps[0].habs.some((x) => x.endsWith(':' + wolfId)), '地図の絵とすみかの印は外す');
  ok(d.trash.length === 1 && d.trash[0].stamps === 1 && d.trash[0].habs === 1, '地図の絵とすみかを覚えておく');
  await page.locator('.lore-trash-btn').click();
  await page.locator('.modal .lore-trash-row').first().getByRole('button', { name: '戻す' }).click();
  await page.waitForTimeout(400);
  d = await data(page);
  ok(d.wolf && d.wolf.id === wolfId && d.maps[0].stamps.includes('creature:' + wolfId) && d.maps[0].habs.some((x) => x.endsWith(':' + wolfId)), '戻すと、地図の絵とすみかも戻る');

  console.log('PC：完全に削除（確かめてから）');
  await openItem(page, '用語', '星晶石');
  await trashCurrent(page);
  await page.locator('.lore-trash-btn').click();
  await page.waitForSelector('.modal .lore-trash-row');
  await page.locator('.modal .lore-trash-row').first().locator('button[title="完全に削除"]').click();
  const conf = page.locator('.modal', { hasText: '元に戻せません' });
  await conf.waitFor();
  ok(/「星晶石」を完全に削除します。元に戻せません。/.test(await conf.textContent()), '完全に削除する前に確かめる');
  await conf.getByRole('button', { name: 'キャンセル' }).click();
  await page.waitForTimeout(200);
  d = await data(page);
  ok(d.trash.length === 1, 'キャンセルすると、ごみ箱に残る');
  await page.locator('.modal .lore-trash-row').first().locator('button[title="完全に削除"]').click();
  await page.locator('.modal', { hasText: '元に戻せません' }).getByRole('button', { name: '完全に削除' }).click();
  await page.waitForTimeout(300);
  d = await data(page);
  ok(d.trash.length === 0 && !d.names.includes('星晶石') && /ごみ箱は空です/.test(await page.locator('.modal').last().textContent()), '確かめたあと、完全に削除される');
  await page.locator('.modal').last().locator('.modal-footer').getByRole('button', { name: '閉じる' }).click();
  await page.waitForTimeout(200);
  ok(!(await page.locator('.lore-trash-btn').count()), 'ごみ箱が空になると、ボタンも消える');

  console.log('PC：ごみ箱がいっぱいのとき');
  await page.evaluate(() => {
    const p = window.Tsuzuri.App.project;
    p.loreTrash = Array.from({ length: 20 }, (_, i) => ({ at: Date.now() - (20 - i) * 60000, pos: 0, entry: { id: 'old' + i, type: 'term', name: '古い項目' + i, fields: {}, custom: [], relations: [], aliases: [], appear: [] }, rels: [], stamps: [], habs: [] }));
  });
  await openItem(page, '場所', '港町セイラ');
  await trashCurrent(page);
  const full = page.locator('.modal', { hasText: 'ごみ箱がいっぱい' });
  ok(await full.count() === 1 && /いちばん古い「古い項目0」が完全に消えます/.test(await full.textContent()), 'ごみ箱がいっぱいのときだけ、いちばん古いものが消えると確かめる');
  await full.getByRole('button', { name: 'キャンセル' }).click();
  await page.waitForTimeout(200);
  d = await data(page);
  ok(d.names.includes('港町セイラ') && d.trash.length === 20 && d.trash[0].name === '古い項目0', 'キャンセルすると、何も変わらない');
  await trashCurrent(page);
  await page.locator('.modal', { hasText: 'ごみ箱がいっぱい' }).getByRole('button', { name: 'ごみ箱へ移す' }).click();
  await page.waitForTimeout(300);
  d = await data(page);
  ok(!d.names.includes('港町セイラ') && d.trash.length === 20 && d.trash[19].name === '港町セイラ' && d.trash[0].name === '古い項目1', '確かめたあと、いちばん古いものと入れ替わる');
  await page.evaluate(() => {
    const p = window.Tsuzuri.App.project;
    const t = p.loreTrash.find((x) => x.entry.name === '港町セイラ');
    p.loreTrash = [t];
  });

  console.log('PC：関係・自由項目・年表の出来事を消しても戻せる');
  await openItem(page, '人物', 'ガルド');
  await page.locator('.rel-row button[title="この関係を削除"]').first().click();
  await page.waitForTimeout(200);
  ok(/関係を削除しました/.test(await toastText(page)) && (await data(page)).gard.relations.length === 0, '関係を消すと「元に戻す」付きのお知らせ');
  await page.locator('#toast .toast-action').click();
  await page.waitForTimeout(250);
  d = await data(page);
  ok(d.gard.relations.length === 1 && d.gard.relations[0].calls === '小僧／リオ' && await page.locator('.rel-row:not(.tl-head)').count() === 1, '関係が戻る（画面にも）');
  await page.locator('.entry-form').getByRole('button', { name: '項目を追加', exact: true }).click();
  const kv = page.locator('.kv-row').last();
  await kv.locator('input').nth(0).fill('好きな食べ物');
  await kv.locator('input').nth(1).fill('塩漬けの魚');
  await kv.locator('button[title="この項目を削除"]').click();
  await page.waitForTimeout(200);
  ok(/「好きな食べ物」を削除しました/.test(await toastText(page)), '自由項目を消すと「元に戻す」付きのお知らせ');
  await page.locator('#toast .toast-action').click();
  await page.waitForTimeout(250);
  ok((await data(page)).gard.custom.some((c) => c.k === '好きな食べ物' && c.v === '塩漬けの魚') && await page.locator('.kv-row').count() === 1, '自由項目が戻る');
  await tab(page, '年表');
  const tl0 = (await data(page)).timeline;
  await page.locator('button[title="この出来事を削除"]').last().click();
  await page.waitForTimeout(200);
  ok(/出来事「物語の始まり」を削除しました/.test(await toastText(page)), '年表の出来事を消すと「元に戻す」付きのお知らせ');
  await page.locator('#toast .toast-action').click();
  await page.waitForTimeout(250);
  ok(JSON.stringify((await data(page)).timeline) === JSON.stringify(tl0), '出来事が元の位置に戻る');
  const place = await page.locator('.tl-place > .muted').first().boundingBox();
  ok(place && place.height < 24, `年表の「場所」の見出しが1行（高さ ${place && Math.round(place.height)}px）`);

  console.log('PC：読み込み（ごみ箱の中身を確かめる）');
  const norm = await page.evaluate(() => {
    const now = Date.now();
    const p = window.Tsuzuri.Store.normalize({
      title: 'テスト', chapters: [], entries: [{ id: 'e1', type: 'character', name: 'A', fields: {}, relations: [] }],
      maps: [],
      loreTrash: [
        { at: now - 31 * 86400000, pos: 0, entry: { id: 'old', type: 'term', name: '古い' }, rels: [], stamps: [], habs: [] },
        { at: now - 1000, pos: 3, entry: { id: 'e1', type: 'character', name: '同じid' }, rels: [{ from: 'e1', i: 0, rel: { targetId: 'e1', calls: 5 } }, { from: 'bad id!', i: 0, rel: {} }],
          stamps: [{ map: 'm1', i: 0, st: { a: 'creature:other' } }, { map: 'm1', i: 1, st: { a: 'creature:e1', from: '  春  ', until: 7 } }], habs: [{ map: 'm1', area: 'a1' }, { map: 'm1', area: 'bad id!' }] },
        'garbage', null, { at: 'x', entry: 5 },
      ],
    });
    return { n: p.loreTrash.length, t: p.loreTrash[0] };
  });
  ok(norm.n === 1, '30日を過ぎたものと壊れたものは落とし、同じ id が一覧にあっても捨てない');
  ok(norm.t.rels.length === 1 && typeof norm.t.rels[0].rel.calls === 'string', '関係の控えは形を確かめる（文字でないものは直す）');
  ok(norm.t.stamps.length === 1 && norm.t.stamps[0].st.from === '春' && !('until' in norm.t.stamps[0].st), '地図の絵は、この項目を指すものだけ残し、時代の欄を整える');
  ok(norm.t.habs.length === 1 && norm.t.entry.name === '同じid' && Array.isArray(norm.t.entry.relations), 'すみかの控えも確かめ、項目そのものも整える');
  // 保存して読み込み直しても、ごみ箱が残る
  await page.waitForTimeout(1200);
  await page.reload();
  await page.waitForFunction(() => window.Tsuzuri && window.Tsuzuri.App && window.Tsuzuri.App.project, null, { timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(500);
  const after = await page.evaluate(() => { const p = window.Tsuzuri.App.project; return p ? (p.loreTrash || []).map((x) => x.entry.name) : null; });
  ok(Array.isArray(after) && after.includes('港町セイラ'), `読み込み直しても、ごみ箱が残る（${JSON.stringify(after)}）`);

  console.log('PC：順番を変える（↑↓ のボタンで。ドラッグしなくてよい）');
  await tab(page, '人物');
  ok(await page.locator('.lore-sort option[value="added"]').textContent() === '並べた順', '並べ方の「並べた順」');
  ok(await page.locator('.lore-order-btn').isVisible(), '並べた順のときは「順番を変える」を出す');
  await page.locator('.lore-sort').selectOption('kana');
  await page.waitForTimeout(150);
  ok(!(await page.locator('.lore-order-btn').isVisible()), 'ほかの並べ方のときは出さない');
  await page.locator('.lore-sort').selectOption('added');
  await page.waitForTimeout(150);
  const typesBefore = await page.evaluate(() => window.Tsuzuri.App.project.entries.filter((e) => e.type !== 'character').map((e) => e.id).join());
  await page.locator('.lore-order-btn').click();
  await page.waitForTimeout(150);
  ok(await page.locator('.order-btns').count() === 3 && await page.locator('.lore-list-pane input[type="search"]').isDisabled(), '順番を変えている間は、↑↓ が出て、検索は止める');
  ok(await page.locator('.entry-item').first().locator('.order-up').isDisabled() && await page.locator('.entry-item').last().locator('.order-down').isDisabled(), 'いちばん上の ↑ と、いちばん下の ↓ は押せない');
  await page.locator('.entry-item', { hasText: 'リオ' }).locator('.order-down').click();
  await page.waitForTimeout(200);
  shown = await names(page);
  let order = await page.evaluate(() => window.Tsuzuri.App.project.entries.filter((e) => e.type === 'character').map((e) => e.name));
  ok(/セレナ/.test(shown[0]) && /リオ/.test(shown[1]) && /セレナ/.test(order[0]) && /リオ/.test(order[1]), `↓ で1つ下へ（画面も保存する順番も：${order.join('・')}）`);
  ok(await page.evaluate(() => document.activeElement && document.activeElement.classList.contains('order-down')), '続けて押せるよう、同じボタンにとどまる');
  ok(await page.evaluate(() => window.Tsuzuri.App.project.entries.filter((e) => e.type !== 'character').map((e) => e.id).join()) === typesBefore, 'ほかの分類の並びは変えない');
  await page.locator('.entry-item', { hasText: 'リオ' }).locator('.order-up').click();
  await page.waitForTimeout(200);
  order = await page.evaluate(() => window.Tsuzuri.App.project.entries.filter((e) => e.type === 'character').map((e) => e.name));
  ok(/リオ/.test(order[0]) && /セレナ/.test(order[1]), '↑ で元に戻せる');
  await page.locator('.lore-order-btn').click();
  await page.waitForTimeout(150);
  ok(!(await page.locator('.order-btns').count()) && !(await page.locator('.lore-list-pane input[type="search"]').isDisabled()), '「並べ終える」で、ふつうの一覧に戻る');

  console.log('PC：一覧の2行目と小さな絵');
  await tab(page, '場所');
  const runeSub = await page.locator('.entry-item', { hasText: '王都ルーネ' }).locator('.muted').first().textContent();
  ok(runeSub === '都市（エルミナ王国）', `場所は、種類と所在地を出す（${runeSub}）`);
  await page.evaluate(() => {
    const p = window.Tsuzuri.App.project;
    // 1×1 の小さな PNG
    p.entries.find((e) => e.name === 'セレナ・ヴァルト').art = { src: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', w: 1, h: 1 };
  });
  await tab(page, '人物');
  ok(await page.locator('.entry-item', { hasText: 'セレナ' }).locator('img.entry-thumb').count() === 1 && await page.locator('.entry-item', { hasText: 'リオ' }).locator('.color-dot').count() === 1, '絵を貼った人物は、一覧に小さな絵を出す（ないときは色の丸）');
  await page.evaluate(() => { delete window.Tsuzuri.App.project.entries.find((e) => e.name === 'セレナ・ヴァルト').art; });

  console.log('PC：ほかの項目と同じ名前・別名');
  await openItem(page, '人物', 'セレナ');
  ok(await page.locator('.dup-warn').isHidden(), '重なりがなければ何も出さない');
  const aliasInput = page.locator('.entry-form .field', { hasText: '別名・愛称' }).locator('input');
  await aliasInput.fill('セレナ、リオ');
  await page.waitForTimeout(150);
  const dup = await page.locator('.dup-warn').textContent();
  ok(await page.locator('.dup-warn').isVisible() && /「リオ」は人物「リオ・アルベイン」の別名でもあります/.test(dup) && /区別できません/.test(dup), `同じ別名があると知らせる（${dup.slice(0, 30)}…）`);
  await aliasInput.fill('セレナ');
  await page.waitForTimeout(150);
  ok(await page.locator('.dup-warn').isHidden(), '直すと消える');

  console.log('PC：逆向きの関係を1回で足す');
  await openItem(page, '人物', 'ガルド');
  const backBtns = page.locator('.backlinks .backlink-add');
  ok(await backBtns.count() === 1 && /セレナ/.test(await page.locator('.backlinks li.has-back').textContent()), 'こちらから相手への関係がないとき（セレナから）だけ「逆向きも足す」を出す');
  await backBtns.first().click();
  await page.waitForTimeout(250);
  d = await data(page);
  const toSerena = d.gard.relations.find((r) => r.targetId === d.serena.id);
  const fromSerena = d.serena.relations.find((r) => r.targetId === d.gard.id);
  ok(d.gard.relations.length === 2 && toSerena && toSerena.kind === (fromSerena.kind || 'other') && !toSerena.calls, `ガルドからセレナへの関係を、同じ種類で足す（${toSerena && toSerena.kind}）`);
  ok(await page.evaluate(() => { const rows = document.querySelectorAll('.rel-row:not(.tl-head)'); return document.activeElement === rows[rows.length - 1].querySelector('input'); }), '足した関係の「呼び方」の欄へ移る');
  ok(!(await page.locator('.backlinks .backlink-add').count()), '足したあとは、ボタンが消える');
  await page.locator('.rel-row button[title="この関係を削除"]').last().click();
  await page.waitForTimeout(200);
  ok((await data(page)).gard.relations.length === 1, '（試したので元に戻す）');

  console.log('PC：自由項目の候補');
  await openItem(page, '人物', 'リオ');
  const sugg = await page.$$eval('.custom-sugg .chip', (els) => els.map((x) => x.textContent));
  ok(sugg[0] === '＋好きな食べ物' && sugg.includes('＋好きなもの'), `ほかの人物で使っている項目名が先に出る（${sugg.slice(0, 3).join(' ')}）`);
  await page.locator('.custom-sugg .chip', { hasText: '好きな食べ物' }).click();
  await page.waitForTimeout(150);
  const active = await page.evaluate(() => { const rows = document.querySelectorAll('.kv-row'); const r = rows[rows.length - 1]; return { k: r.querySelectorAll('input')[0].value, focus: document.activeElement === r.querySelectorAll('input')[1] }; });
  ok(active.k === '好きな食べ物' && active.focus, '押すと、その項目名で足して「内容」の欄へ');
  await page.keyboard.type('焼き菓子');
  await page.waitForTimeout(100);
  ok((await data(page)).rio.custom.some((c) => c.k === '好きな食べ物' && c.v === '焼き菓子'), '内容を書ける');
  ok(!(await page.$$eval('.custom-sugg .chip', (els) => els.map((x) => x.textContent))).includes('＋好きな食べ物'), '足した項目名は候補から消える');
  await page.locator('.kv-row').last().locator('button[title="この項目を削除"]').click();
  await page.waitForTimeout(150);

  console.log('PC：見出しへ飛ぶ目次・登場範囲・台詞集');
  const toc = await page.$$eval('.form-toc-chip', (els) => els.map((x) => x.textContent));
  ok(['基本', '外見', '出自', '関係・呼び方', 'つながり', '登場範囲', '自由項目', 'メモ', '台詞集'].every((x) => toc.includes(x)), `項目の上に、見出しへ飛ぶ目次を出す（${toc.join('・')}）`);
  const headAt = (label) => page.evaluate((label) => {
    const hd = [...document.querySelectorAll('.entry-form h3.form-section')].find((x) => x.textContent.startsWith(label));
    const r = hd.getBoundingClientRect();
    const box = document.querySelector('.lore-detail').getBoundingClientRect();
    const sc = document.querySelector('.lore-detail');
    return { top: Math.round(r.top - box.top), inView: r.top >= box.top - 1 && r.bottom <= box.bottom + 1, focus: document.activeElement === hd, bottomed: sc.scrollTop >= sc.scrollHeight - sc.clientHeight - 1 };
  }, label);
  await page.locator('.form-toc-chip', { hasText: '登場範囲' }).click();
  await page.waitForTimeout(900);
  let at = await headAt('登場範囲');
  // 下の見出しは、下まで動かしきって見える所まで（それより上へは動かせない）
  ok(at.inView && (at.top < 60 || at.bottomed) && at.focus, `押すと、その見出しへ飛ぶ（欄の上から${at.top}px${at.bottomed ? '・いちばん下まで動かした所' : ''}。読み上げの位置も移る）`);
  await page.locator('.form-toc-chip', { hasText: '台詞集' }).click();
  await page.waitForTimeout(900);
  at = await headAt('台詞集');
  ok(at.inView && at.focus, `いちばん下の見出しも見える所へ（欄の上から${at.top}px）`);
  await page.getByRole('button', { name: 'この項目のいちばん上へ' }).click();
  await page.waitForTimeout(900);
  ok(await page.evaluate(() => document.querySelector('.lore-detail').scrollTop) === 0 && await page.evaluate(() => document.activeElement.classList.contains('entry-name-input')), '「この項目のいちばん上へ」で上に戻り、名前の欄へ');
  const reason = page.locator('.appear-grid .field', { hasText: '退場の理由' });
  ok(await reason.isHidden(), '退場の話を選ぶまでは「退場の理由」を出さない（「死亡」と出ていると、死んだように見えるため）');
  await page.locator('.appear-grid .field', { hasText: '退場・死亡' }).locator('select').selectOption('3');
  await page.waitForTimeout(100);
  ok(await reason.isVisible(), '選ぶと「退場の理由」が出る');
  await page.locator('.appear-grid .field', { hasText: '退場・死亡' }).locator('select').selectOption('');
  await page.waitForTimeout(100);
  ok(await reason.isHidden() && !(await data(page)).rio.appear.until, '外すとまた隠す');
  const lines = await page.locator('.lines-summary').textContent();
  ok(/推定の弱い2台詞は、一人称・語尾に数えていません/.test(lines) && /一人称：俺（1）/.test(lines), `台詞集：確かさの低い台詞は数えない（${lines}）`);
  await page.locator('.lines-details summary').click();
  await page.locator('.lines-details input[type="checkbox"]').check();
  await page.waitForTimeout(100);
  ok(/うち推定の弱いもの2/.test(await page.locator('.lines-summary').textContent()), '「出して数える」にすると、数に入れる');

  console.log('PC：文章でコピー・複製');
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.locator('.entry-form button[title="その他"]').first().click();
  await page.getByRole('menuitem', { name: '文章でコピー' }).click();
  await page.waitForTimeout(300);
  const clip = await page.evaluate(() => navigator.clipboard.readText());
  ok(/^- リオ・アルベイン（りお・あるべいん） 別名: リオ/.test(clip) && /役割: 主人公/.test(clip) && /セレナ・ヴァルトとの関係/.test(clip), `この項目を文章でコピーする（${clip.split('\n').length}行）`);
  ok(/文章でコピーしました/.test(await toastText(page)), 'コピーしたと知らせる');
  await page.evaluate(() => { navigator.clipboard.writeText = () => Promise.reject(new Error('denied')); });
  await page.locator('.entry-form button[title="その他"]').first().click();
  await page.getByRole('menuitem', { name: '文章でコピー' }).click();
  await page.waitForSelector('.modal textarea.copy-text');
  ok(/役割: 主人公/.test(await page.locator('.modal textarea.copy-text').inputValue()), 'コピーできないときは、選んでコピーできる窓を出す');
  await page.locator('.modal').last().locator('.modal-footer').getByRole('button', { name: '閉じる' }).click();
  await page.waitForTimeout(150);
  await openItem(page, '人物', 'セレナ');
  await page.locator('.entry-form button[title="その他"]').first().click();
  await page.getByRole('menuitem', { name: '複製' }).click();
  await page.waitForTimeout(300);
  const dupInfo = await page.evaluate(() => {
    const ch = window.Tsuzuri.App.project.entries.filter((e) => e.type === 'character');
    const c = ch.find((e) => /（複製）/.test(e.name));
    return { names: ch.map((e) => e.name), fresh: Date.now() - c.updatedAt < 5000, focus: document.activeElement && document.activeElement.classList.contains('entry-name-input') };
  });
  ok(dupInfo.names[2] === 'セレナ・ヴァルト（複製）' && dupInfo.fresh && dupInfo.focus, `複製は元のすぐ下に置き、名前の欄を選んで開く（${dupInfo.names.join('・')}）`);
  await trashCurrent(page);

  console.log('名前の付け方のヒント');
  await tab(page, '人物');
  await page.getByRole('button', { name: '名前を考える' }).first().click();
  await page.waitForSelector('.names-dlg');
  await page.waitForTimeout(200);
  const hintWrap = page.locator('.name-hint-wrap');
  ok(await hintWrap.count() === 1, '「名前を考える」の中に「名前の付け方のヒント」がある');
  ok(!(await page.locator('.name-hint').first().isVisible()), 'はじめは閉じていて、候補のじゃまをしない');
  await hintWrap.locator('summary').click();
  await page.waitForTimeout(150);
  ok(await page.locator('.name-hint-now').isVisible(), '開くと、いま選んでいる作り方のヒントが出る');
  const hint1 = (await page.locator('.name-hint-now li').first().textContent()).trim();
  await page.locator('.names-dlg .chip', { hasText: '優美（エルフ風）' }).first().click();
  await page.waitForTimeout(250);
  ok(await page.locator('.name-hint-now').isVisible(), '作り方を変えても、開いたまま');
  const hint2 = (await page.locator('.name-hint-now li').first().textContent()).trim();
  ok(hint1 !== hint2, `作り方に合わせて、ヒントが変わる（${hint1.slice(0, 10)}… → ${hint2.slice(0, 10)}…）`);
  ok(await page.locator('.name-hint h4').count() >= 6, 'どの名前にも当てはまるヒントも、まとめて読める');
  ok(await page.locator('.name-hint .bk-chip').count() >= 3, '画面のボタンは、絵と名前で見せる');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(150);

  await page.evaluate(() => Tsuzuri.App.navigate('lore', { tab: 'rules' }));
  await page.waitForTimeout(500);
  await page.locator('button', { hasText: '造語のお金を考える' }).first().click();
  await page.waitForTimeout(300);
  const moneyHint = page.locator('.modal .name-hint-wrap');
  ok(await moneyHint.count() === 1, '「造語のお金を考える」にも、名前の付け方のヒントがある');
  await moneyHint.locator('summary').click();
  await page.waitForTimeout(150);
  ok(/お金の名前のヒント/.test(await page.locator('.modal .name-hint-now').textContent()), 'お金の名前に合わせたヒントが出る');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(200);

  console.log('PC：見た目');
  await openItem(page, '人物', 'リオ');
  const al = await page.evaluate(() => {
    const g = document.querySelector('.entry-form .grid-2');
    const kids = [...g.children].slice(0, 2);
    return { labels: kids.map((c) => Math.round(c.getBoundingClientRect().top)), inputs: kids.map((c) => { const i = c.querySelector('.input'); return i ? Math.round(i.getBoundingClientRect().top) : -1; }) };
  });
  ok(al.labels[0] === al.labels[1] && al.inputs[0] === al.inputs[1], `横に並ぶ欄の見出しと入力欄の高さがそろう（${JSON.stringify(al)}）`);
  const cut = async () => page.$$eval('.lore-tab span:not(.count)', (els) => els.filter((s) => s.scrollWidth > s.clientWidth + 1).map((s) => s.textContent));
  ok((await cut()).length === 0, 'タブの名前が切れない（1440px）');
  await page.setViewportSize({ width: 1000, height: 800 });
  await page.waitForTimeout(300);
  ok((await cut()).length === 0, 'タブの名前が切れない（1000px。入らないときは言葉の切れ目で2行に）');
  ok(await page.$$eval('.lore-tab', (els) => els.filter((b) => b.querySelector('wbr')).map((b) => b.textContent.replace(/\d+$/, ''))).then((a) => a.includes('用語・アイテム') && a.includes('世界観ルール')), '折り返す所は「用語・｜アイテム」「世界観｜ルール」の切れ目だけ');
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.waitForTimeout(200);
  ok(await page.$$eval('.rel-cell-label', (els) => els.length > 0 && els.every((x) => getComputedStyle(x).display === 'none')), '広い画面では関係の欄ごとの見出しは出さない（上の見出し行がある）');
  ok(/Ctrl\+V/.test(await page.locator('.ea-stage').first().textContent()), 'PC の絵の枠は「落とす・Ctrl+V で貼る」案内');
  ok(errs.length === 0, `エラーが出ない（${errs.join(' / ')}）`);
  await ctx.close();

  // ───────────── スマートフォン ─────────────
  console.log('スマートフォン');
  ({ ctx, page, errs } = await open(browser, { viewport: { width: 412, height: 915 }, isMobile: true, hasTouch: true }));
  await tab(page, '人物');
  const small = async () => page.evaluate(() => {
    const bad = [];
    document.querySelectorAll('.view-lore .lore-tab, .view-lore .btn, .view-lore .chip, .view-lore .input, .view-lore .backlink, .view-lore summary, .view-lore .mention-row, .view-lore .lines-row').forEach((el) => {
      const r = el.getBoundingClientRect();
      if (!r.width || !r.height) return; // 見えていないもの
      if (r.height < 43.5 || (el.classList.contains('btn-icon') && r.width < 43.5)) bad.push(`${el.className.split(' ').slice(0, 2).join('.')}「${(el.getAttribute('aria-label') || el.title || el.textContent || '').trim().slice(0, 10)}」${Math.round(r.width)}x${Math.round(r.height)}`);
    });
    return bad;
  });
  let s = await small();
  ok(s.length === 0, `一覧：押す所が 44px 以上（${s.slice(0, 6).join(' / ')}）`);
  await page.locator('.entry-item', { hasText: 'リオ' }).first().click();
  await page.waitForSelector('.entry-name-input');
  await page.waitForTimeout(300);
  s = await small();
  ok(s.length === 0, `詳細：押す所が 44px 以上（${s.slice(0, 6).join(' / ')}）`);
  const sw = await page.evaluate(() => {
    const b = document.querySelector('.entry-form .swatches > .swatch');
    const r = b.getBoundingClientRect();
    return [[r.left - 5, r.top + r.height / 2], [r.right + 5, r.top + r.height / 2], [r.left + r.width / 2, r.top - 5], [r.left + r.width / 2, r.bottom + 5]].every(([x, y]) => document.elementFromPoint(x, y) === b);
  });
  ok(sw, '色の丸は、まわり 44px まで押せる');
  const labels = await page.$$eval('.rel-row:not(.tl-head) .rel-cell-label', (els) => els.slice(0, 4).map((x) => getComputedStyle(x).display !== 'none' ? x.textContent : ''));
  ok(labels.join('|') === '相手|種類|この人物からの呼び方|関係・メモ', `関係の欄ごとに見出しが出る（${labels.join('・')}）`);
  const stage = await page.locator('.ea-stage').first().textContent();
  ok(/押すと、写真や画像を選べます/.test(stage) && !/Ctrl/.test(stage), `絵の枠の案内が、指で使う言い方（${stage.trim()}）`);
  ok(await page.locator('.ea-stage').first().getAttribute('role') === 'button', '空の絵の枠は押せる（押すと画像を選ぶ）');
  const over = await page.evaluate(() => document.scrollingElement.scrollWidth - document.documentElement.clientWidth);
  ok(over <= 0, `横にはみ出さない（${over}px）`);
  ok(await page.locator('.backlinks .backlink').count() === 2, 'つながりが出る');
  const pair = await page.evaluate(() => {
    const f = (t) => [...document.querySelectorAll('.entry-form .field')].find((x) => x.querySelector('.field-label') && x.querySelector('.field-label').textContent === t).getBoundingClientRect();
    const a = f('役割'), b = f('性別'), c = f('外見の特徴');
    return { same: Math.round(a.top) === Math.round(b.top), half: a.width < 200 && b.width < 200, full: c.width > 330 };
  });
  ok(pair.same && pair.half && pair.full, `短い欄（役割・性別など）は2つずつ並べ、長い文の欄は1列（${JSON.stringify(pair)}）`);
  const ta = page.locator('.entry-form .field', { hasText: '経歴' }).locator('textarea');
  const bgOld = await ta.inputValue();
  await ta.fill('一行');
  const h1 = (await ta.boundingBox()).height;
  await ta.fill(Array.from({ length: 8 }, (_, i) => `${i + 1}行目`).join('\n'));
  const h2 = (await ta.boundingBox()).height;
  await ta.fill(bgOld);
  await page.evaluate(() => document.activeElement.blur());
  ok(h1 < 90 && h2 > h1 + 80, `長い文の欄は、書いた分だけ伸びる（1行 ${Math.round(h1)}px → 8行 ${Math.round(h2)}px）`);
  const tocBox = await page.evaluate(() => { const t = document.querySelector('.form-toc'); return { h: t.clientHeight, scroll: t.scrollWidth > t.clientWidth }; });
  ok(tocBox.h < 60 && tocBox.scroll, `見出しへの目次は1行で、横に動かせる（高さ ${tocBox.h}px）`);
  await page.locator('.form-toc-chip', { hasText: '登場範囲' }).click();
  await page.waitForTimeout(900);
  const pj = await page.evaluate(() => {
    const hd = [...document.querySelectorAll('.entry-form h3.form-section')].find((x) => x.textContent.startsWith('登場範囲'));
    return { top: Math.round(hd.getBoundingClientRect().top), tabs: Math.round(document.querySelector('.lore-tabs').getBoundingClientRect().bottom) };
  });
  ok(pj.top >= pj.tabs && pj.top < pj.tabs + 60, `見出しへ飛んでも、上に留まるタブの下に隠れない（見出し ${pj.top}px・タブの下 ${pj.tabs}px）`);
  await page.getByRole('button', { name: 'この項目のいちばん上へ' }).click();
  // なめらかに動かすので、動き終わるまで待つ（長い項目では1秒ほど）
  await page.waitForFunction(() => document.querySelector('.view-lore').scrollTop < 0.5, null, { timeout: 3000 }).catch(() => {});
  const top = await page.evaluate(() => ({ st: Math.round(document.querySelector('.view-lore').scrollTop), act: document.activeElement.tagName + '.' + document.activeElement.className }));
  ok(top.st === 0 && !/INPUT|TEXTAREA/.test(top.act), `「いちばん上へ」で戻る（スマホではキーボードを開かない：${JSON.stringify(top)}）`);
  await trashCurrent(page);
  ok(/ごみ箱に移しました/.test(await toastText(page)), 'スマートフォンでも、ごみ箱へ移す');
  await page.locator('#toast .toast-action').click();
  await page.waitForTimeout(500);
  ok(await page.locator('.entry-name-input').inputValue() === 'リオ・アルベイン', '「元に戻す」で戻り、その項目が開く');
  await page.goBack();
  await page.waitForTimeout(400);
  ok(await page.locator('.entry-item', { hasText: 'リオ' }).count() === 1, '戻る（Android の戻る）で一覧へ');
  await page.locator('.entry-item', { hasText: 'ガルド' }).first().click();
  await page.waitForSelector('.entry-name-input');
  await page.waitForTimeout(300);
  ok(await page.locator('.backlinks .backlink-add').isVisible(), 'スマートフォンでも「逆向きも足す」を出す');
  s = await small();
  ok(s.length === 0, `「逆向きも足す」なども、押す所が 44px 以上（${s.slice(0, 6).join(' / ')}）`);
  await page.goBack();
  await page.waitForTimeout(400);
  await tab(page, '年表');
  const pl = await page.locator('.tl-place > .muted').first().boundingBox();
  ok(pl && pl.height < 24, `年表の「場所」の見出しが縦に折れない（高さ ${pl && Math.round(pl.height)}px）`);
  s = await small();
  ok(s.length === 0, `年表：押す所が 44px 以上（${s.slice(0, 6).join(' / ')}）`);
  await tab(page, '出番表');
  s = await small();
  const cells = await page.$$eval('.cast-cell[tabindex]', (els) => els.filter((c) => { const r = c.getBoundingClientRect(); return r.width < 43.5 || r.height < 43.5; }).length);
  ok(s.length === 0 && cells === 0, `出番表：押す所が 44px 以上（${s.slice(0, 4).join(' / ')}${cells ? ` 小さいマス${cells}` : ''}）`);
  ok(errs.length === 0, `エラーが出ない（${errs.join(' / ')}）`);
  await ctx.close();
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
