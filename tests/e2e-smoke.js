// ブラウザでの動作確認（任意）。Playwright が必要です。
//   python3 -m http.server 8765 &   （リポジトリ直下で）
//   node tests/e2e-smoke.js [出力先ディレクトリ]
const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');

const BASE = process.env.BASE_URL || 'http://127.0.0.1:8765/index.html';
const OUT = process.argv[2] || path.join(__dirname, '..', 'screenshots');
fs.mkdirSync(OUT, { recursive: true });

function assert(cond, msg) {
  if (!cond) throw new Error('確認失敗: ' + msg);
  console.log('  ✓ ' + msg);
}

(async () => {
  // Linux の Chrome は、文字コードの設定（ロケール）が C のままだと、日本語のファイル名（エルミナ王国全図.png など）を
  // 保存できず「download」にしてしまう（アプリの不具合ではない）。テストを動かす環境によらないよう、UTF-8 を渡す
  const utf8 = /utf-?8/i.test(process.env.LC_ALL || process.env.LC_CTYPE || process.env.LANG || '') ? {} : { LANG: 'C.UTF-8', LC_ALL: 'C.UTF-8' };
  const browser = await chromium.launch({ env: { ...process.env, ...utf8 } });
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
  await ctx.addInitScript(() => { try { localStorage.setItem('tsuzuri.tourAutoStarted', 'true'); localStorage.setItem('tsuzuri.tutorialVer', '4'); localStorage.setItem('tsuzuri.tipsOff', 'true'); } catch (e) { /* なし */ } }); // 初回のツアーは出さない
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/ERR_FAILED|fonts/.test(m.text())) errors.push(m.text()); });
  await page.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
  await page.route(/wik(ipedia|tionary)\.org/, (r) => r.abort()); // ネット辞書はテストでは使わない
  // フォルダへの自動バックアップの確認用に、フォルダ選びを手元の入れ物で置き換える
  await page.addInitScript(() => {
    class FakeDir {
      constructor(name) { this.name = name; this.kind = 'directory'; this.files = {}; this.dirs = {}; }
      async getFileHandle(n) { const dir = this; return { name: n, async createWritable() { let data = ''; return { async write(blob) { data = await blob.text(); }, async close() { dir.files[n] = data; } }; } }; }
      async getDirectoryHandle(n) { if (!this.dirs[n]) this.dirs[n] = new FakeDir(n); return this.dirs[n]; }
      async *entries() { for (const k of Object.keys(this.files)) yield [k, {}]; }
      async removeEntry(n) { delete this.files[n]; }
      async queryPermission() { return 'granted'; }
      async requestPermission() { return 'granted'; }
    }
    window.showDirectoryPicker = async () => (window.__dir = new FakeDir('原稿バックアップ'));
  });
  await page.goto(BASE);

  console.log('作品の作成');
  await page.getByRole('button', { name: 'サンプル作品を開く' }).click();
  await page.waitForSelector('.editor-input');
  await page.waitForTimeout(700);
  const proofCount = await page.locator('.panel-tabs [data-badge="proof"]').textContent();
  assert(+proofCount > 5, `サンプルの第一話で添削の指摘が出る（${proofCount}件）`);

  console.log('入力と添削');
  const ta = page.locator('.editor-input');
  await ta.click();
  await page.keyboard.press('Control+End');
  await page.keyboard.type('\n　頭痛が痛いので、今日は来れない。');
  await page.waitForTimeout(800);
  const marks = await page.locator('.editor-backdrop mark').count();
  assert(marks > 5, 'ハイライトが表示される');
  const card = page.locator('.issue-card', { hasText: '頭痛が痛' }).first();
  assert(await card.count() === 1, '重言「頭痛が痛い」を検出');
  await card.getByRole('button', { name: /頭が痛/ }).click();
  await page.waitForTimeout(700);
  const body = await ta.inputValue();
  assert(body.includes('頭が痛いので') && !body.includes('頭痛が痛'), '提案を適用すると本文が直る');
  await page.keyboard.press('Control+z');
  await page.waitForTimeout(300);
  assert((await ta.inputValue()).includes('頭痛が痛'), 'Ctrl+Z で適用を取り消せる');

  console.log('スペースキーで全角の空白');
  {
    const before = await ta.inputValue();
    await ta.click();
    await page.keyboard.press('Control+End');
    await page.keyboard.insertText('\n本当に？');
    await page.keyboard.press('Space');
    await page.keyboard.type('Hi there');
    await page.keyboard.press('Shift+Space');
    const v = await ta.inputValue();
    assert(v.endsWith('\n本当に？　Hi there '), '和文の後は全角、英字の後と Shift＋スペースは半角');
    // 打った分を消して元の本文に戻す
    await ta.evaluate((t, s) => { t.value = s; t.dispatchEvent(new Event('input')); }, before);
    await page.waitForTimeout(300);
  }

  console.log('設定チェック');
  await page.locator('.panel-tabs .tab[data-tab="cons"]').click();
  const consText = await page.locator('.panel-body').textContent();
  assert(consText.includes('一人称は設定では「僕」'), '一人称の食い違いを検出');
  assert(consText.includes('金色の髪'), '髪色の食い違いを検出');
  assert(consText.includes('メートル'), '世界観NGワードを検出');

  console.log('検索・置換');
  await page.keyboard.press('Control+f');
  await page.locator('.findbar input[type="search"]').fill('リオ');
  await page.waitForTimeout(200);
  const cnt = await page.locator('.find-count').textContent();
  assert(/\d+\/\d+/.test(cnt), `検索結果の件数が出る（${cnt}）`);
  await page.locator('.findbar button[title="閉じる"]').click();

  console.log('プレビュー・辞書・統計');
  await page.locator('.editor-toolbar button[title^="プレビュー"]').click();
  await page.waitForSelector('.pv-overlay .pv-content');
  assert(await page.locator('.pv-content ruby').count() > 0, '縦書きプレビューでルビが表示される');
  assert(/\d+ \/ \d+ ページ/.test(await page.locator('.pv-foot').textContent()), 'ページ数が表示される');
  await page.locator('.pv-seg-btn', { hasText: '横書き' }).click();
  assert(await page.locator('.pv-article p').count() > 3, '横書きプレビューに切り替えられる');
  await page.locator('.pv-seg-btn', { hasText: '縦書き' }).click();
  await page.keyboard.press('Escape');
  assert(await page.locator('.pv-overlay').count() === 0, 'Esc でプレビューを閉じる');
  await page.locator('.panel-tabs .tab[data-tab="dict"]').click();
  await page.locator('.dict-search input').fill('見る');
  await page.locator('.dict-search button').click();
  await page.waitForTimeout(300);
  assert((await page.locator('.panel-body').textContent()).includes('言い換え'), '辞書で言い換えを引ける');
  await page.locator('.dict-search input').fill('セレナ');
  await page.locator('.dict-search button').click();
  await page.waitForTimeout(300);
  assert((await page.locator('.panel-body').textContent()).includes('作品の中'), '辞書で作品内の設定を引ける');
  await page.locator('#top-actions button[title="書き出し・バックアップ"]').click();
  await page.getByText('投稿サイト用に書き出す（小説家になろう・カクヨム・アルファポリス・pixiv）').click();
  assert((await page.locator('.publish-out').inputValue()).includes('|星晶石《せいしょうせき》'), '投稿サイト用に書き出せる');
  await page.keyboard.press('Escape');
  await page.locator('.panel-tabs .tab[data-tab="cons"]').click();
  assert(await page.locator('.narrator-box').count() === 1, '設定チェックに語り手（視点）の設定が出る');
  await page.locator('.panel-tabs .tab[data-tab="stats"]').click();
  assert(await page.locator('.stat').count() >= 8, '統計が表示される');
  // 締め切りとペース：残りの字数を、締め切りまでの日数で割って出す
  const dl = new Date(Date.now() + 9 * 86400000);
  const dls = `${dl.getFullYear()}-${String(dl.getMonth() + 1).padStart(2, '0')}-${String(dl.getDate()).padStart(2, '0')}`;
  await page.locator('.side-panel input[type=date]').fill(dls);
  await page.locator('.side-panel input[type=date]').dispatchEvent('change');
  await page.waitForTimeout(200);
  const paceTxt = await page.locator('.pace-note').textContent();
  assert(/まであと10日。残り[\d,]+字は、1日[\d,]+字で間に合います/.test(paceTxt) && /締切まで10日/.test(await page.locator('.status-pace').textContent()), `締め切り：あと何日・1日何字で間に合うかを出す（${paceTxt.slice(0, 60)}）`);

  console.log('版の保存');
  await page.locator('button[title="版の保存と履歴"]').click();
  await page.getByRole('button', { name: '今の版を保存' }).click();
  await page.locator('.modal input').last().fill('テスト版');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(200);
  assert(await page.locator('.snapshot', { hasText: 'テスト版' }).count() === 1, '版を保存できる');
  await page.keyboard.press('Escape');

  console.log('設定資料');
  await page.locator('.nav-item[data-route="lore"]').click();
  await page.getByRole('button', { name: '追加' }).click();
  await page.locator('.entry-name-input').fill('アレン・ウォーカー');
  await page.waitForTimeout(100);
  assert(await page.locator('.entry-item', { hasText: 'アレン・ウォーカー' }).count() === 1, '人物を追加できる');
  await page.locator('.lore-tab', { hasText: '年表' }).click();
  assert(await page.evaluate(() => document.querySelector('.tl-fields').getBoundingClientRect().width) > 200, '年表の入力欄が表示される');
  // 人物の絵（立ち絵）：貼ると資料・相関図にも出る
  await page.evaluate(() => { const e = Tsuzuri.App.project.entries.find((x) => x.name.startsWith('セレナ')); Tsuzuri.App.navigate('lore', { id: e.id }); });
  await page.waitForTimeout(300);
  const portrait = await page.evaluate(() => { const c = document.createElement('canvas'); c.width = 300; c.height = 450; const g = c.getContext('2d'); g.fillStyle = '#fcfbf7'; g.fillRect(0, 0, 300, 450); g.fillStyle = '#d9dde6'; g.beginPath(); g.ellipse(150, 120, 80, 90, 0, 0, 7); g.fill(); g.fillStyle = '#5b7a9e'; g.fillRect(90, 220, 120, 200); return c.toDataURL('image/png'); });
  const [fcP] = await Promise.all([page.waitForEvent('filechooser'), page.getByRole('button', { name: '絵を貼る', exact: true }).click()]);
  await fcP.setFiles({ name: 'serena.png', mimeType: 'image/png', buffer: Buffer.from(portrait.split(',')[1], 'base64') });
  await page.waitForTimeout(700);
  assert(await page.locator('.ea-stage img').count() === 1 && await page.evaluate(() => { const a = Tsuzuri.App.project.entries.find((x) => x.name.startsWith('セレナ')).art; return a && a.clear && a.h > a.w; }), '人物：自分で描いた絵（立ち絵）を貼れる（紙の背景は透明に）');
  await page.locator('.lore-tab', { hasText: '相関図' }).click();
  await page.waitForTimeout(500);
  assert(await page.locator('.relmap-node .node-art').count() === 1, '人物の絵：相関図に丸いアイコンで出る');
  // 年表：出来事の場所を選べる（地図の「年表の出来事」に使う）
  await page.locator('.lore-tab', { hasText: '年表' }).click();
  assert(await page.locator('.tl-place select').count() >= 3 && (await page.locator('.tl-place select').nth(1).inputValue()) !== '', '年表：出来事ごとに場所を選べる（サンプルの2つ目は王都ルーネ）');
  assert(JSON.stringify(await page.locator('.tl-gap').allTextContents()) === JSON.stringify(['15年後', '1年6か月後']), '年表：出来事の間（15年後・1年6か月後）を出す');
  const ages = (await page.locator('.tl-ages').allTextContents()).map((x) => x.replace(/\s+/g, ''));
  assert(ages[0] === 'このとき（主な人物）：リオ0歳セレナ1歳' && ages[1] === 'このとき：リオ15歳ガルド51歳', `年表：「物語の今」から、出来事のときの人物の年齢を出す（${ages.slice(0, 2).join('／')}）`);
  await page.evaluate(() => { Tsuzuri.App.project.timeline.push({ id: 'tsort', when: '王国暦320年', title: '北の砦の戦い', desc: '' }); Tsuzuri.App.navigate('lore', { tab: 'timeline' }); });
  await page.waitForTimeout(300);
  assert((await page.locator('.tl-gap-back').count()) === 1, '年表：時期が前に戻る出来事に気づく');
  await page.getByRole('button', { name: '時期の順に並べ替え' }).click();
  await page.waitForTimeout(200);
  assert(await page.evaluate(() => Tsuzuri.App.project.timeline.map((t) => t.when).join('/')) === '王国暦312年/王国暦320年/王国暦327年 春/王国暦328年 秋', '年表：時期の順に並べ替えられる');
  await page.locator('#toast .toast-action', { hasText: '元に戻す' }).click();
  await page.waitForTimeout(200);
  assert(await page.evaluate(() => { const t = Tsuzuri.App.project.timeline; const ok = t[t.length - 1].id === 'tsort'; t.pop(); return ok; }), '年表：並べ替えを元に戻せる');
  await page.evaluate(() => Tsuzuri.App.navigate('lore', { tab: 'timeline' }));
  await page.waitForTimeout(200);
  await page.locator('.lore-tab', { hasText: '出番表' }).click();
  assert(await page.locator('.cast-table tbody tr').count() === 4 && (await page.locator('.cast-warn').textContent()).includes('ガルド：第2話で死亡'), '出番表：人物ごとの登場と、死亡後の登場を表示');
  // 生物：大きさの設定（この世界の単位・たとえ）から図を描く
  await page.locator('.lore-tab', { hasText: '生物' }).click();
  await page.locator('.entry-item', { hasText: '星喰らいの黒竜' }).click();
  await page.waitForTimeout(300);
  assert(await page.locator('.cf-stage svg').count() === 1 && (await page.locator('.cf-stage').textContent()).includes('全長 38m'), '生物：「五十歩」（1歩＝0.75m）から全長38mの図を描く');
  await page.locator('.field', { hasText: '全長' }).locator('input').fill('旅客機ほど');
  await page.waitForTimeout(400);
  assert((await page.locator('.cf-stage').textContent()).includes('旅客機') && (await page.locator('.cf-stage').textContent()).includes('全長 40m'), '生物：「旅客機ほど」で全長40m、旅客機と並べて比べる');
  await page.locator('.cf-row .chip', { hasText: '骨格' }).click();
  await page.waitForTimeout(200);
  assert((await page.locator('.cf-stage').textContent()).includes('骨格'), '生物：骨格の図に切り替えられる');
  await page.screenshot({ path: path.join(OUT, 'creature.png') });
  const [dlc] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: '画像で保存（PNG）' }).click()]);
  const pngHead = fs.readFileSync(await dlc.path()).slice(0, 4);
  assert(pngHead[0] === 0x89 && pngHead[1] === 0x50, '生物：図を PNG で保存できる');
  // 生物：自分で描いた絵を貼る（白い紙の背景は透明にして余白を切る）・書き込み
  const drawing = await page.evaluate(() => {
    const c = document.createElement('canvas'); c.width = 800; c.height = 500;
    const g = c.getContext('2d');
    g.fillStyle = '#fbfaf5'; g.fillRect(0, 0, 800, 500);
    g.fillStyle = '#7a3b52'; g.strokeStyle = '#222'; g.lineWidth = 6;
    g.beginPath(); g.ellipse(400, 260, 250, 90, 0, 0, Math.PI * 2); g.fill(); g.stroke();
    g.fillStyle = '#fff'; g.beginPath(); g.arc(560, 230, 18, 0, Math.PI * 2); g.fill(); g.stroke();
    return c.toDataURL('image/png');
  });
  const [fcArt] = await Promise.all([page.waitForEvent('filechooser'), page.getByRole('button', { name: '自分の絵を貼る' }).click()]);
  await fcArt.setFiles({ name: 'drawing.png', mimeType: 'image/png', buffer: Buffer.from(drawing.split(',')[1], 'base64') });
  await page.waitForTimeout(900);
  const artInfo = await page.evaluate(() => { const e = Tsuzuri.App.project.entries.find((x) => x.name === '星喰らいの黒竜'); return e.art && { w: e.art.w, h: e.art.h, clear: e.art.clear }; });
  assert(artInfo && artInfo.clear && artInfo.w < 520 && artInfo.w > 490 && artInfo.h < 200, `生物：貼った絵の紙の背景を透明にし、余白を切る（${JSON.stringify(artInfo)}）`);
  assert(await page.locator('.cf-stage svg image').count() === 1 && (await page.locator('.cf-stage').textContent()).includes('全長 40m'), '生物：貼った絵を、全長の設定（旅客機ほど）の大きさで旅客機と並べる');
  await page.getByRole('button', { name: '書き込みを足す' }).click();
  await page.waitForTimeout(600);
  const stBox = await page.locator('.cf-stage svg').boundingBox();
  await page.mouse.click(stBox.x + stBox.width * 0.5, stBox.y + stBox.height * 0.55);
  await page.locator('.modal input').fill('鱗のすき間から星の光が漏れる');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(200);
  assert(await page.locator('.cf-stage .cf-pin').count() === 1 && await page.locator('.cf-pin-row').count() === 1, '生物：図を押して番号つきの書き込みを足せる');
  await page.locator('.cf-pin-row input').click();
  await page.keyboard.press('End');
  await page.keyboard.type('。夜だけ', { delay: 120 });
  await page.waitForTimeout(500);
  assert(await page.evaluate(() => document.activeElement && document.activeElement.closest('.cf-pin-row') !== null) && (await page.locator('.cf-pin-row input').inputValue()).endsWith('。夜だけ'), '生物：書き込みの文を続けて打っても入力欄から外れない');
  await page.getByRole('button', { name: '書き込みを終える' }).click();
  await page.locator('.cf-art .chip', { hasText: '自動の図' }).click();
  assert(await page.locator('.cf-stage svg image').count() === 0, '生物：自動の図に切り替えられる（絵は残る）');
  await page.locator('.cf-art .chip', { hasText: '自分の絵' }).click();
  assert(await page.locator('.field', { hasText: '繁殖・子育て' }).count() === 1, '生物：生態（繁殖・子育てなど）を書く欄がある');
  await page.locator('.field', { hasText: '繁殖・子育て' }).locator('textarea').fill('百年に一度、星の落ちた湖に卵を産む');
  // 生物の大きさくらべ：生物ぜんぶと人を同じ縮尺で並べる（小さなものは拡大した枠にも）
  await page.getByRole('button', { name: '大きさくらべ' }).click();
  await page.waitForTimeout(300);
  const lu = await page.locator('.modal .cf-lineup').textContent();
  assert(lu.includes('霧狼') && lu.includes('星喰らいの黒竜') && lu.includes('人') && lu.includes('小さなものを拡大') && await page.locator('.modal .cf-lineup image').count() === 1, `大きさくらべ：生物ぜんぶと人を同じ縮尺で並べ、小さなものは拡大して添える（${lu.slice(0, 80)} / 絵 ${await page.locator('.modal .cf-lineup image').count()}）`);
  const [dlLu] = await Promise.all([page.waitForEvent('download'), page.locator('.modal').getByRole('button', { name: '画像で保存（PNG）' }).click()]);
  assert(fs.readFileSync(await dlLu.path()).slice(0, 2).toString('hex') === '8950', '大きさくらべ：PNG で保存できる');
  await page.keyboard.press('Escape');
  // 生物の「すみか」の欄に地図の地名があれば、そのまわりをすみかにできる（取り消せる）
  await page.evaluate(() => {
    const p = Tsuzuri.App.project;
    const wolf = p.entries.find((e) => e.name === '霧狼');
    window.__habKeep = p.maps[0].areas.filter((a) => a.creature === wolf.id);
    p.maps[0].areas = p.maps[0].areas.filter((a) => a.creature !== wolf.id);
    Tsuzuri.App.navigate('lore', { id: wolf.id });
  });
  await page.waitForTimeout(400);
  await page.getByRole('button', { name: '黒霧の森のまわりをすみかにする' }).click();
  await page.waitForTimeout(200);
  const habMade = await page.evaluate(() => { const p = Tsuzuri.App.project; const wolf = p.entries.find((e) => e.name === '霧狼'); return p.maps[0].areas.filter((a) => a.creature === wolf.id).length; });
  assert(habMade === 1 && (await page.locator('.habitat-note').textContent()).includes('黒霧の森のあたり'), '生物：「すみか」の欄の地名（黒霧の森）のまわりを、地図のすみかにできる');
  await page.locator('#toast .toast-action', { hasText: '取り消す' }).click();
  await page.waitForTimeout(200);
  assert(await page.evaluate(() => { const p = Tsuzuri.App.project; const wolf = p.entries.find((e) => e.name === '霧狼'); const n = p.maps[0].areas.filter((a) => a.creature === wolf.id).length; p.maps[0].areas.push(...window.__habKeep); return n; }) === 0, '生物：描いたすみかを取り消せる');
  await page.locator('.lore-tab', { hasText: '生物' }).click();
  // 設定資料集（印刷用）：生物の図・人物・世界観ルール・年表が入る
  const book = await page.evaluate(() => {
    const root = Tsuzuri.Lore.bookRoot(Tsuzuri.App.project, { character: true, place: true, term: true, org: true, creature: true, rules: true, timeline: true, figures: true });
    return { sections: root.querySelectorAll('.book-section').length, entries: root.querySelectorAll('.book-entry').length, svgs: root.querySelectorAll('.book-figure svg').length, text: root.textContent.slice(0, 20000) };
  });
  assert(book.sections === 7 && book.entries === (await page.evaluate(() => Tsuzuri.App.project.entries.length)) && book.svgs === 3 && book.text.includes('通貨・物価'), `設定資料集：7章・全項目・生物の図2枚と大きさくらべ（${JSON.stringify({ s: book.sections, e: book.entries, f: book.svgs })}）`);
  assert(book.text.includes('鱗のすき間から星の光が漏れる') && book.text.includes('百年に一度、星の落ちた湖に卵を産む'), '設定資料集：生物の書き込みと生態が入る');
  await page.locator('.lore-tab', { hasText: '世界観' }).click();
  assert(await page.locator('.ng-card').count() === 1, '世界観ルール：NGワードが1語ずつ表示される');
  assert((await page.locator('.ng-card').nth(0).locator('input').nth(1).getAttribute('placeholder')) === '言い換え', '世界観ルール：空欄に紛らわしい見本を出さない');
  assert(await page.locator('.rules-nav .chip').count() >= 8, '世界観ルール：項目へ移るボタンがある');
  // 舞台：別の惑星にして、大気をなくすと、息をする人物・生物との矛盾を知らせる
  assert((await page.locator('#rules-stage select[aria-label="舞台"]').inputValue()) === 'isekai' && (await page.locator('.stage-issues').textContent()).includes('食い違いは見つかりません'), '舞台：サンプルは地球によく似た異世界で、食い違いはない');
  await page.locator('#rules-stage select[aria-label="舞台"]').selectOption('planet');
  await page.locator('#rules-stage select[aria-label="大気"]').selectOption('none');
  await page.waitForTimeout(500);
  const stageTxt = await page.locator('.stage-issues').textContent();
  assert(/設定の確かめ：\d+件/.test(stageTxt) && stageTxt.includes('霧狼は息ができません') && stageTxt.includes('人は外で息ができません'), '舞台：大気のない惑星に、息をする人物・生物がいると知らせる');
  await page.locator('#rules-stage textarea').last().fill('人はドームの街に住み、外では呼吸器を使う');
  await page.waitForTimeout(500);
  assert(!(await page.locator('.stage-issues').textContent()).includes('人は外で息ができません'), '舞台：理由（ドームの街・呼吸器）を書くと、その知らせは消える');
  // 主人公の出自：地球から体ごと来た人は、大気のない星では息ができない
  await page.locator('#rules-stage textarea').last().fill('');
  await page.locator('#rules-stage select[aria-label="主人公の出自"]').selectOption('transfer');
  await page.waitForTimeout(400);
  assert((await page.locator('.stage-issues').textContent()).includes('地球から体ごと来たリオ・アルベインは'), '舞台：主人公の出自（異世界転移）を決めると、体ごと来た人が息できない大気を知らせる');
  await page.locator('#rules-stage .field', { hasText: '大きさ（直径が地球の何倍）' }).locator('input').fill('0.3');
  await page.locator('#rules-stage .field', { hasText: '重力（地球の何倍）' }).locator('input').fill('2');
  await page.waitForTimeout(500);
  assert((await page.locator('.stage-issues').textContent()).includes('ありえない重さ') && (await page.locator('.stage-summary').textContent()).includes('一周 約12,'), '舞台：惑星の大きさと重力から、ありえない星の重さを知らせる');
  await page.locator('#rules-stage .field', { hasText: '大きさ（直径が地球の何倍）' }).locator('input').fill('1');
  await page.locator('#rules-stage .field', { hasText: '重力（地球の何倍）' }).locator('input').fill('1');
  await page.locator('#rules-stage select[aria-label="主人公の出自"]').selectOption('native');
  await page.locator('#rules-stage select[aria-label="大気"]').selectOption('earth');
  await page.locator('#rules-stage select[aria-label="舞台"]').selectOption('isekai');
  await page.locator('#rules-stage textarea').last().fill('地球によく似た気候。魔法は星晶石の力を借りて使う');
  assert((await page.locator('#rules-currency .rule-summary').textContent()).includes('金貨1枚 ＝ 銀貨100枚'), '世界観ルール：通貨の換算が表示される');
  await page.getByRole('button', { name: '全話を調べる' }).last().click();
  await page.waitForTimeout(400);
  assert((await page.locator('.scan-out').textContent()).includes('約百三十歩'), '世界観ルール：全話を調べると「百メートル→約百三十歩」が見つかる');

  console.log('アイデア・プロット');
  await page.locator('.nav-item[data-route="ideas"]').click();
  await page.locator('.quick-input').fill('新しいアイデアのテスト');
  await page.getByRole('button', { name: 'メモする' }).click();
  assert(await page.locator('.idea-card', { hasText: '新しいアイデアのテスト' }).count() === 1, 'アイデアをメモできる');
  // アイデア → 設定資料：1行目が名前、残りが説明に
  await page.locator('.quick-input').fill('霧の灯台\n黒霧の森の奥に立つ、光らない灯台');
  await page.getByRole('button', { name: 'メモする' }).click();
  await page.locator('.idea-card', { hasText: '霧の灯台' }).locator('button[title="その他"]').click();
  await page.getByText('設定資料にする').click();
  await page.locator('.modal .chip', { hasText: '場所' }).click();
  await page.locator('.modal').getByRole('button', { name: '作る' }).click();
  await page.waitForTimeout(200);
  assert(await page.evaluate(() => { const e = Tsuzuri.App.project.entries.find((x) => x.name === '霧の灯台'); return e && e.type === 'place' && e.fields.desc === '黒霧の森の奥に立つ、光らない灯台'; }), 'アイデア：メモを設定資料の項目にできる（1行目が名前、残りが説明）');
  // 技名：名前・読み・使う人の欄が出る。要るのは名前だけ
  const kindBox = page.locator('.quick-add select[aria-label="種類"]');
  const skillAt = (label) => page.locator('.quick-add .idea-line', { hasText: label }).locator('input');
  assert(await page.locator('.quick-add .idea-line:visible').count() === 0, '技名：ほかの種類のときは、名前の欄を出さない');
  await kindBox.selectOption('技名');
  assert(await page.locator('.skill-hint .name-hint-wrap').isVisible(), '技名：名前の付け方のヒントを出す');
  assert(/技名のヒント/.test(await page.locator('.skill-hint .name-hint').textContent()), '技名：技名に合わせたヒントが入っている');
  assert(await page.locator('.quick-add .idea-line:visible').count() === 3 && await page.evaluate(() => document.activeElement.closest('.idea-line').textContent) === '技の名前', '技名：名前・読み・使う人の欄が出て、名前から書ける');
  assert(await page.evaluate(() => { const dl = document.getElementById(document.querySelectorAll('.quick-add .idea-line input')[2].getAttribute('list')); return [...dl.options].map((o) => o.value).includes('リオ・アルベイン'); }), '技名：使う人は、設定資料の人物から選べる');
  await page.getByRole('button', { name: 'メモする' }).click();
  assert((await page.locator('#toast').textContent()).includes('技の名前を入れてください'), '技名：名前が空なら、知らせる');
  await skillAt('技の名前').fill('紅蓮斬'); await skillAt('読み').fill('クリムゾンスラッシュ'); await skillAt('使う人').fill('リオ・アルベイン');
  await page.locator('.quick-input').fill('炎をまとった剣で斬る');
  await page.getByRole('button', { name: 'メモする' }).click();
  const skillCard = page.locator('.idea-card', { hasText: '炎をまとった剣で斬る' });
  assert(await skillCard.locator('ruby').count() === 1 && await skillCard.locator('rt').textContent() === 'クリムゾンスラッシュ' && (await skillCard.locator('.idea-who').textContent()) === '使う人：リオ・アルベイン', '技名：カードに、ルビつきの名前と使う人が出る');
  assert(await kindBox.inputValue() === '技名' && await skillAt('技の名前').inputValue() === '' && await skillAt('使う人').inputValue() === '', '技名：続けて書けるように、欄が空になる');
  // 名前の欄が空なら、メモの1行目を名前に。同じ名前があれば知らせる
  await page.locator('.quick-input').fill('紅蓮斬\n二つめ');
  await page.getByRole('button', { name: 'メモする' }).click();
  assert((await page.locator('#toast').textContent()).includes('もう1つあります') && await page.evaluate(() => { const i = Tsuzuri.App.project.ideas[0]; return i.kind === '技名' && i.word === '紅蓮斬' && i.body === '二つめ' && i.reading === ''; }), '技名：メモの1行目を名前にする。同じ名前の技があれば知らせる');
  await page.locator('.idea-filters .chip', { hasText: /^技名$/ }).click();
  assert(await page.locator('.idea-card').count() === 3 && await page.locator('.idea-card .kind-badge').evaluateAll((l) => l.every((x) => x.textContent === '技名')), '技名：技だけを並べられる');
  await page.locator('.idea-filters .input').fill('クリムゾン');
  assert(await page.locator('.idea-card').count() === 1, '技名：読みでも探せる');
  await page.locator('.idea-filters .input').fill('');
  await page.locator('.idea-filters .chip', { hasText: 'すべて' }).click();
  // 編集：読みを直す。ほかの種類のメモも、技名に変えられる（1行目が名前になる）
  await skillCard.locator('button[title="その他"]').click();
  await page.locator('.popmenu-item', { hasText: '編集' }).click();
  const inDialog = (label) => page.locator('.modal .field:visible', { has: page.locator('.field-label', { hasText: new RegExp(`^${label}$`) }) }).locator('input, select');
  await inDialog('読み').fill('ぐれんざん');
  await page.locator('.modal').getByRole('button', { name: '保存' }).click();
  assert(await skillCard.locator('rt').textContent() === 'ぐれんざん', '技名：読みを直せる');
  await page.locator('.idea-card', { hasText: '新しいアイデアのテスト' }).locator('button[title="その他"]').click();
  await page.locator('.popmenu-item', { hasText: '編集' }).click();
  assert(await inDialog('表記').count() === 0 && await inDialog('技の名前').count() === 0, '技名：ふつうのメモの編集には、名前の欄を出さない');
  await inDialog('種類').selectOption('技名');
  assert(await inDialog('技の名前').count() === 1 && await inDialog('使う人').count() === 1, '技名：種類を変えると、名前の欄が出る');
  await page.locator('.modal').getByRole('button', { name: '保存' }).click();
  assert(await page.evaluate(() => { const i = Tsuzuri.App.project.ideas.find((x) => x.word === '新しいアイデアのテスト'); return i && i.kind === '技名' && i.body === ''; }), '技名：ふつうのメモを、技名に変えられる');
  // 設定資料にする：名前・読み・説明・分類が入り、使う人はメモに残る
  await skillCard.locator('button[title="その他"]').click();
  await page.locator('.popmenu-item', { hasText: '設定資料にする' }).click();
  assert(await page.locator('.modal .chip.active').textContent() === '用語・アイテム', '技名：設定資料では「用語・アイテム」になる');
  await page.locator('.modal').getByRole('button', { name: '作る' }).click();
  await page.waitForTimeout(150);
  assert(await page.evaluate(() => { const e = Tsuzuri.App.project.entries.find((x) => x.name === '紅蓮斬'); return e && e.type === 'term' && e.reading === 'ぐれんざん' && e.fields.kind === '技' && e.fields.desc === '炎をまとった剣で斬る' && e.notes === '使う人：リオ・アルベイン'; }), '技名：設定資料にすると、読み・説明・使う人も入る');
  // 書く画面の「資料」から、ルビつきで本文へ
  await page.locator('.nav-item[data-route="write"]').click();
  await page.waitForSelector('.editor-input');
  await page.locator('.panel-tabs .tab[data-tab="ref"]').click();
  await page.locator('.skill-box summary').click();
  assert((await page.locator('.skill-box summary').textContent()).trim() === '技名 4' && await page.locator('.skill-box .reading-row').count() === 4, '技名：書く画面の「資料」に並ぶ');
  await page.evaluate(() => { const t = document.querySelector('.editor-input'); t.focus(); t.setSelectionRange(0, 0); });
  await page.locator('.skill-box .reading-row', { hasText: 'ぐれんざん' }).click();
  assert(await page.evaluate(() => document.querySelector('.editor-input').value.startsWith('|紅蓮斬《ぐれんざん》')), '技名：押すと、ルビつきで本文に入る');
  await page.evaluate(() => { const t = document.querySelector('.editor-input'); t.setRangeText('', 0, '|紅蓮斬《ぐれんざん》'.length, 'end'); t.dispatchEvent(new Event('input', { bubbles: true })); });
  await page.locator('.panel-tabs .tab[data-tab="proof"]').click();
  await page.locator('.nav-item[data-route="plot"]').click();
  assert(await page.locator('.plot-card').count() >= 5, 'プロットカードが表示される');
  assert((await page.locator('.plot-summary').textContent()).replace(/\s+/g, '').includes('構想2執筆中1完成2') && await page.locator('.plot-card').first().locator('.plot-person').count() === 3, 'プロット：進み具合のまとめと、カードに登場する人物を出す');
  await page.locator('.plot-search').fill('ガルド');
  assert(await page.locator('.plot-card:not([hidden])').count() === 3, 'プロット：人物などでカードを絞り込める');
  await page.locator('.plot-search').fill('');
  await page.locator('.plot-tools .chip', { hasText: '完成' }).click();
  assert(await page.locator('.plot-card:not([hidden])').count() === 2, 'プロット：進み具合で絞り込める');
  await page.locator('.plot-tools .chip', { hasText: 'すべて' }).click();
  // 構成表：全話を一覧に（文字数・メモ・人物と場所・つないだカード・伏線）
  await page.getByRole('tab', { name: '構成表（話の一覧）' }).click();
  await page.waitForTimeout(200);
  const ol = (await page.locator('.outline-row').first().textContent()).replace(/\s+/g, '');
  assert(await page.locator('.outline-row').count() === await page.evaluate(() => Tsuzuri.App.project.chapters.length) && /人物リオ・アルベイン（\d+）/.test(ol) && ol.includes('見習い騎士の朝完成') && ol.includes('伏線張る'), '構成表：話ごとの文字数・人物・プロット・伏線を一覧にする');
  await page.locator('.outline-memo').nth(1).fill('リオが森で魔物に出会う');
  assert(await page.evaluate(() => Tsuzuri.App.project.chapters[1].memo) === 'リオが森で魔物に出会う', '構成表：話のメモをその場で書ける');
  const [dlOl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'テキストで書き出す' }).click()]);
  assert(fs.readFileSync(await dlOl.path(), 'utf8').includes('## 第2話'), '構成表：テキストで書き出せる');
  await page.getByRole('tab', { name: 'ボード' }).click();

  console.log('地図');
  await page.locator('.nav-item[data-route="map"]').click();
  await page.waitForSelector('.map-canvas');
  await page.waitForTimeout(500);
  const box = await page.locator('.map-canvas').boundingBox();
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  const mapCount = () => page.evaluate(() => { const m = Tsuzuri.App.project.maps[0]; return { stamps: m.stamps.length, lines: m.lines.length, labels: m.labels.length }; });
  const m0 = await mapCount();
  await page.locator('.map-tool[data-tool="relief"]').click();
  await page.mouse.move(cx - 80, cy);
  await page.mouse.down();
  await page.mouse.move(cx + 80, cy, { steps: 10 });
  await page.mouse.up();
  assert(!(await page.locator('button[title^="元に戻す"]').isDisabled()), '起伏ブラシで描ける（元に戻すが有効）');
  await page.locator('.map-tool[data-tool="stamp"]').click();
  await page.locator('.chip', { hasText: '町・建物' }).click();
  await page.locator('.asset-btn', { hasText: '都市' }).click();
  await page.mouse.click(cx + 40, cy + 70);
  assert((await mapCount()).stamps === m0.stamps + 1, '素材（都市）を置ける');
  await page.locator('.map-tool[data-tool="select"]').click();
  await page.mouse.click(cx + 40, cy + 64);
  await page.locator('.map-inspector input[type="text"]').first().fill('テストの町');
  assert(await page.locator('.map-inspector').textContent().then((t) => t.includes('設定資料とつなぐ')), '素材を選んで名前を付けられる');
  // 紋章：図柄と色を選べる
  await page.locator('.map-tool[data-tool="stamp"]').click();
  await page.locator('.chip', { hasText: '紋章・旗' }).click();
  await page.locator('.asset-btn', { hasText: '紋章（盾）' }).click();
  await page.mouse.click(cx - 120, cy - 110);
  await page.locator('.map-tool[data-tool="select"]').click();
  await page.mouse.click(cx - 120, cy - 118);
  await page.locator('.herald-opt[aria-label="王冠"]').click();
  await page.locator('.herald-colors .swatch').nth(1).click();
  const sh = await page.evaluate(() => Tsuzuri.App.project.maps[0].stamps.find((s) => s.a === 'shield'));
  assert(sh && sh.v === 8 && /^#[0-9a-f]{6}$/i.test(sh.tint || ''), '紋章の図柄と色を選べる（' + JSON.stringify(sh && { v: sh.v, tint: sh.tint }) + '）');
  // 物語の足どり：話ごとに本文に出てくる場所を順につなぐ（サンプルは表示しておく）
  const mapTab = async (id) => { // 「詳細」のタブ（国・領域／地名／地図の設定）を開く
    if (await page.locator('.map-tool[data-tool="select"]').getAttribute('aria-pressed') !== 'true') await page.locator('.map-tool[data-tool="select"]').click();
    if (!(await page.locator('.insp-tabs').count())) await page.keyboard.press('Escape');
    await page.locator(`.insp-tabs .tab[data-tab="${id}"]`).click();
    await page.waitForTimeout(150);
  };
  await page.locator('.map-tool[data-tool="select"]').click();
  await page.keyboard.press('Escape');
  await page.waitForTimeout(200);
  assert(await page.locator('.insp-tabs .tab').allTextContents().then((t) => t.join('・')) === '国・領域・地名・地図の設定', '何も選んでいないときの「詳細」は、国・領域／地名／地図の設定の3つに分かれている');
  await page.locator('.map-topbar .map-set').click();
  await page.waitForTimeout(150);
  assert(await page.locator('.insp-tabs .tab[data-tab="map"][aria-selected="true"]').count() === 1, '上の「地図の設定」を押すと、地図の設定が開く');
  const jt = await page.locator('.journey-list').innerText().catch(() => '');
  assert(jt.includes('第1話') && jt.includes('王都ルーネ → 黒霧の森') && jt.includes('港町セイラ'), '物語の足どり：話ごとの行き先を一覧にし、地図に道すじを描く');
  assert(/約\d+ km・徒歩 約\d+(\.5)?日/.test(jt) && jt.includes('離れた2か所'), '物語の足どり：区間ごとの道のりと旅の日数、同じ話の中の遠い移動に気づく');
  // 選んだ場所を、地形に沿った道でつなぐ（ある道は使い回す）
  const nl0 = await page.evaluate(() => Tsuzuri.App.project.maps[0].lines.length);
  await page.evaluate(() => { const m = Tsuzuri.App.project.maps[0]; Tsuzuri.Views.map.selectStamps([m.stamps.find((x) => x.name === '北の砦').id, m.stamps.find((x) => x.name === 'ハルト村').id]); });
  await page.getByRole('button', { name: '選んだ場所を道でつなぐ' }).click();
  await page.waitForTimeout(500);
  const nl = await page.evaluate((n) => Tsuzuri.App.project.maps[0].lines.slice(n).map((l) => ({ k: l.kind, n: l.points.length })), nl0);
  assert(nl.length >= 1 && nl.every((l) => l.k === 'road' && l.n >= 2), `選んだ場所を地形に沿った道でつなぐ（${nl.length}本）`);
  await page.locator('button[title^="元に戻す"]').click();
  await page.waitForTimeout(200);
  assert(await page.evaluate(() => Tsuzuri.App.project.maps[0].lines.length) === nl0, '道でつないだのを元に戻せる');
  await page.keyboard.press('Escape');
  // 設定資料の生物を、その姿のまま地図に置ける
  assert(await page.evaluate(() => Tsuzuri.App.project.maps[0].stamps.filter((s) => /^creature:/.test(s.a)).length) === 2, 'サンプルの地図に霧狼と黒竜が置いてある');
  // 到達圏：王都から徒歩で何日で行けるか（帯と区切りの線、近い順の地名）
  await page.evaluate(() => { const p = Tsuzuri.App.project; const rune = p.entries.find((e) => e.name === '王都ルーネ'); Tsuzuri.Views.map.selectStamps(p.maps[0].stamps.filter((s) => s.entryId === rune.id).map((s) => s.id)); });
  await page.waitForTimeout(300);
  const pngBefore = await page.evaluate(() => { const c = document.querySelector('.map-canvas'); return c.toDataURL().length; });
  await page.getByRole('button', { name: '到達圏を表示' }).click();
  await page.waitForTimeout(900);
  const reachTxt = await page.locator('.reach-pane').textContent();
  assert(/以内/.test(reachTxt) && /km²/.test(reachTxt) && /港町セイラ（[\d.]+日）/.test(reachTxt) && await page.evaluate((n) => document.querySelector('.map-canvas').toDataURL().length !== n, pngBefore), `到達圏：王都から徒歩で何日の範囲かを地図に描き、近い地名を日数つきで出す（${reachTxt.replace(/\s+/g, ' ').slice(40, 160)}）`);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(200);
  if (await page.locator('.reach-note').count()) await page.locator('.reach-note').getByRole('button', { name: '消す' }).click();
  assert(await page.locator('.reach-note').count() === 0, '到達圏：選択を外しても、詳細パネルから消せる');
  // 時代の切り替え：あった時期を書いたものは、選んだ年の姿で隠れる
  await page.evaluate(() => { const m = Tsuzuri.App.project.maps[0]; m.stamps.find((s) => s.name === '北の砦').from = '王国暦320年'; Tsuzuri.Views.map.selectStamps([]); });
  await page.waitForTimeout(200);
  await page.locator('.era-pane input[type=text]').fill('王国暦312年');
  await page.locator('.era-pane input[type=text]').press('Enter');
  await page.waitForTimeout(400);
  const eraTxt = await page.locator('.era-pane').textContent();
  await mapTab('place');
  assert(eraTxt.includes('この時代になかった1個を隠しています') && await page.locator('.marker-row.gone', { hasText: '北の砦' }).count() === 1, '時代の切り替え：選んだ年になかった砦を隠し、地名の一覧でも分かる');
  await mapTab('map');
  await page.locator('.era-pane').getByRole('button', { name: '' }).first().click();
  await page.waitForTimeout(300);
  await mapTab('place');
  assert(await page.evaluate(() => !Tsuzuri.App.project.maps[0].style.era) && await page.locator('.marker-row.gone').count() === 0, '時代の切り替え：すべての時代の表示に戻せる');
  // 道のり表：地名どうしの日数を表に（到達圏と同じ数え方）
  await page.getByRole('button', { name: '道のり表（何日かかるか）' }).click();
  await page.waitForFunction(() => document.querySelector('.dist-table'), null, { timeout: 20000 });
  const distRow = await page.evaluate(() => { const ths = [...document.querySelectorAll('.dist-table thead th')].map((x) => x.textContent); const r = [...document.querySelectorAll('.dist-table tbody tr')].find((tr) => tr.querySelector('th').textContent === '王都ルーネ'); return { ths, cells: r ? [...r.querySelectorAll('td')].map((td) => td.textContent) : [] }; });
  const iSeira = distRow.ths.indexOf('港町セイラ') - 1;
  assert(iSeira >= 0 && /^1[23]日/.test(distRow.cells[iSeira]) && distRow.cells.filter((c) => c === '—').length === 1, `道のり表：地名どうしの日数を表にする（王都ルーネ→港町セイラ ${distRow.cells[iSeira]}）`);
  const [dlCsv] = await Promise.all([page.waitForEvent('download'), page.locator('.modal').getByRole('button', { name: 'CSVで保存' }).click()]);
  assert(fs.readFileSync(await dlCsv.path(), 'utf8').includes('港町セイラ'), '道のり表：CSV で保存できる');
  await page.keyboard.press('Escape');
  // 年表の出来事：年表で選んだ場所、または出来事の文に出てくる地名に、番号の印を立てる
  await mapTab('map');
  await page.locator('label.check', { hasText: '年表の出来事' }).locator('input').check();
  await page.waitForTimeout(400);
  const histTxt = (await page.locator('.journey-list', { hasText: '年表の出来事を' }).textContent()).replace(/\s+/g, ' ');
  assert(/星降りの夜 黒霧の森（文から）/.test(histTxt) && /リオ、見習い騎士になる 王都ルーネ/.test(histTxt) && /場所の分からない出来事が1件/.test(histTxt), `年表の出来事：年表の場所・文の地名から地図の場所を決めて一覧にする（${histTxt.slice(0, 120)}）`);
  await page.locator('label.check', { hasText: '年表の出来事' }).locator('input').uncheck();
  // 生き物のすみか：領域を生物とつなぐと網かけで描き、設定資料に分布が出る
  const habInfo = await page.evaluate(() => {
    const p = Tsuzuri.App.project;
    const wolf = p.entries.find((e) => e.name === '霧狼');
    const ar = p.maps[0].areas.find((a) => a.creature === wolf.id);
    return { has: !!ar, lines: Tsuzuri.LoreFormat.entryLines(wolf, p).join('\n') };
  });
  assert(habInfo.has && /地図に描いたすみか: エルミナ王国全図の(南東|東|南)部（黒霧の森のあたり）/.test(habInfo.lines), `サンプルの地図に霧狼のすみかがあり、設定資料に方角と近くの地名で出る（${(habInfo.lines.match(/地図に描いたすみか: [^\n]+/) || [''])[0]}）`);
  await page.locator('.map-tool[data-tool="stamp"]').click();
  await page.locator('.chip', { hasText: '生物（設定資料）' }).click();
  await page.locator('.asset-btn', { hasText: '霧狼' }).click();
  await page.mouse.click(cx + 150, cy + 90);
  await page.locator('.map-tool[data-tool="select"]').click();
  // 姿の描いてある所を押す（脚のあいだなど透明な所はすり抜ける）
  for (const dy of [6, 10, 14, 18, 24]) {
    await page.mouse.click(cx + 150, cy + 90 - dy);
    if ((await page.locator('.map-inspector').textContent()).includes('設定資料を開く')) break;
  }
  assert((await page.locator('.map-inspector').textContent()).includes('設定資料を開く') && (await page.locator('.map-inspector').textContent()).includes('三歩ほど'), '生物の素材を置き、選ぶとその生物の設定が出る');
  await page.locator('.map-tool[data-tool="scatter"]').click();
  await page.mouse.move(cx - 160, cy + 120);
  await page.mouse.down();
  await page.mouse.move(cx - 60, cy + 140, { steps: 10 });
  await page.mouse.up();
  assert((await mapCount()).stamps > m0.stamps + 3, '散布ブラシで森を描ける');
  await page.locator('.map-tool[data-tool="path"]').click();
  await page.mouse.move(cx - 100, cy - 60);
  await page.mouse.down();
  for (let i = 1; i <= 10; i++) await page.mouse.move(cx - 100 + i * 14, cy - 60 + i * 5);
  await page.mouse.up();
  assert((await mapCount()).lines === m0.lines + 1, 'フリーハンドで川を描ける');
  await page.locator('.map-tool[data-tool="label"]').click();
  await page.mouse.click(cx + 150, cy + 120);
  assert((await page.locator('.map-inspector h3').first().textContent()).includes('文字'), '文字を置ける');
  // 地名の文字の下に素材があるとき：同じ所をもう一度クリックすると、下の素材を選べる（はじめての時は知らせる）
  {
    await page.evaluate(() => localStorage.removeItem('tsuzuri.map.underHint'));
    const q = { x: cx - 60, y: cy + 120 };
    await page.locator('.map-tool[data-tool="stamp"]').click();
    await page.locator('.chip', { hasText: '町・建物' }).click();
    await page.locator('.asset-btn', { hasText: '都市' }).first().click(); // 「最近使った素材」にも出る
    await page.mouse.click(q.x, q.y + 6);
    await page.locator('.map-tool[data-tool="label"]').click();
    await page.mouse.click(q.x, q.y);
    const sel = () => page.evaluate(() => Tsuzuri.Views.map.selection().map((s) => s.k + ':' + s.id).join());
    const s1 = await sel();
    await page.waitForTimeout(400); // ダブルクリックにならないよう、間をあける
    await page.mouse.click(q.x, q.y);
    const s2 = await sel();
    await page.waitForTimeout(400);
    await page.mouse.click(q.x, q.y);
    const s3 = await sel();
    await page.evaluate(() => Tsuzuri.Views.map.selectStamps([]));
    await page.waitForTimeout(400);
    await page.mouse.click(q.x, q.y);
    const s4 = await sel();
    const tip = await page.locator('#toast').textContent();
    await page.waitForTimeout(400);
    await page.mouse.click(q.x, q.y);
    const s5 = await sel();
    assert(/^label:[^,]+$/.test(s1) && /^stamp:[^,]+$/.test(s2) && s3 === s2 && s4 === s1 && s5 === s2 && /文字の下に素材があります/.test(tip),
      '地名の文字の下に素材があるとき、同じ所をもう一度クリックすると下の素材を選べ、選んだ素材はそのままつかめる（はじめての時は知らせる）' + (s5 === s2 ? '' : JSON.stringify([s1, s2, s3, s4, s5, tip])));
  }
  await page.locator('.map-topbar').getByRole('button', { name: '画像で保存', exact: true }).click();
  await page.locator('.modal').getByLabel('大きさ', { exact: true }).selectOption('1');
  const [download] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), page.getByRole('button', { name: '保存する', exact: true }).click()]);
  assert(/\.png$/.test(download.suggestedFilename()), 'PNG で保存できる（' + download.suggestedFilename() + '）');
  // JPEG（白い下地）でも保存できる
  await page.locator('.map-topbar').getByRole('button', { name: '画像で保存', exact: true }).click();
  await page.locator('.modal').getByLabel('大きさ', { exact: true }).selectOption('1');
  await page.locator('.modal').getByLabel('形式').selectOption('jpeg');
  const [dl2] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), page.getByRole('button', { name: '保存する', exact: true }).click()]);
  assert(/\.jpe?g$/.test(dl2.suggestedFilename()), 'JPEG で保存できる（' + dl2.suggestedFilename() + '）');
  await page.screenshot({ path: path.join(OUT, 'map-edited.png') });

  // 自動で作った国の地図：川・山脈・森の名前と、地名をまとめて設定資料に登録
  const genId = await page.evaluate(() => {
    const m = Tsuzuri.MapEngine.newMap('自動の地図', { preset: 'continent', size: 'm', seed: 2, land: 0.45, towns: true, names: true, countries: true });
    Tsuzuri.App.project.maps.push(m);
    return m.id;
  });
  await page.evaluate((id) => Tsuzuri.App.navigate('map', { id }), genId);
  await page.waitForTimeout(1500);
  const e0 = await page.evaluate(() => Tsuzuri.App.project.entries.length);
  await mapTab('place');
  await page.getByRole('button', { name: '地名をまとめて設定資料に登録' }).click();
  await page.locator('.modal').getByRole('button', { name: '登録する' }).click();
  await page.waitForTimeout(300);
  // 登録の取り消し（知らせの「取り消す」）
  const regN = await page.evaluate(() => Tsuzuri.App.project.entries.length);
  await page.locator('#toast .toast-action').click();
  await page.waitForTimeout(200);
  assert(await page.evaluate(() => Tsuzuri.App.project.entries.length) === e0 && await page.evaluate((id) => !Tsuzuri.App.project.maps.find((m) => m.id === id).stamps.some((s) => s.entryId), genId), `地名のまとめ登録を取り消せる（${regN}→${e0}）`);
  await page.getByRole('button', { name: '地名をまとめて設定資料に登録' }).click();
  await page.locator('.modal').getByRole('button', { name: '登録する' }).click();
  await page.waitForTimeout(300);
  const reg = await page.evaluate((n0) => {
    const p = Tsuzuri.App.project;
    const added = p.entries.slice(n0);
    return { n: added.length, river: added.some((e) => e.fields.kind === '川'), range: added.some((e) => e.fields.kind === '山脈'), parented: added.filter((e) => e.fields.kind === '町' && e.fields.parent).length };
  }, e0);
  assert(reg.n >= 20 && reg.river && reg.range && reg.parented > 0, `地名をまとめて設定資料に登録（${JSON.stringify(reg)}）`);
  await page.evaluate(() => Tsuzuri.App.navigate('map', { id: Tsuzuri.App.project.maps[0].id }));
  await page.waitForTimeout(500);

  // 舞台の星に合わせた世界地図：寒い小さな星なら、気候帯・海氷・縮尺（横幅＝赤道一周）を合わせる
  const stage0 = await page.evaluate(() => JSON.stringify(Tsuzuri.App.project.rules.setting));
  await page.evaluate(() => { Object.assign(Tsuzuri.App.project.rules.setting, { kind: 'planet', name: 'フリギア', size: 0.6, tempC: -12, water: 'sea' }); Tsuzuri.App.touch(); });
  await page.locator('.map-select').selectOption('__new');
  await page.locator('.modal select').first().selectOption('world');
  await page.waitForTimeout(300);
  assert((await page.locator('.modal .planet-note').textContent()).includes('舞台「フリギア」（平均-12℃・海がある・赤道一周 約24,018km）'), '新しい世界地図：舞台の星（気温・水・大きさ）に合わせると示す');
  await page.locator('.modal').getByRole('button', { name: '作成' }).click();
  await page.waitForTimeout(1500);
  const wm = await page.evaluate(() => { const m = Tsuzuri.App.project.maps.at(-1); return { w: m.gw * m.style.kmPerCell, edge: m.style.iceEdge }; });
  assert(Math.abs(wm.w - 24018) < 100 && wm.edge < 0.6, `新しい世界地図：横幅が星の一周、海氷が広い（${JSON.stringify(wm)}）`);
  await mapTab('map');
  assert((await page.locator('.planet-scale').textContent()).includes('赤道一周（約24,018km）と同じ縮尺'), '地図の設定：星の一周と同じ縮尺だと示す');
  await page.locator('.map-inspector .field', { hasText: '縮尺（1マス＝何km）' }).locator('input').fill('20');
  await page.locator('.map-inspector .field', { hasText: '縮尺（1マス＝何km）' }).locator('input').press('Tab');
  await page.waitForTimeout(200);
  await page.getByRole('button', { name: /惑星の大きさに合わせる（1マス＝57.2km）/ }).click();
  assert(await page.evaluate(() => Tsuzuri.App.project.maps.at(-1).style.kmPerCell) === 57.2, '地図の設定：縮尺がずれたら「惑星の大きさに合わせる」で戻せる');
  await page.evaluate((s0) => { Tsuzuri.App.project.maps.pop(); Tsuzuri.App.project.rules.setting = JSON.parse(s0); Tsuzuri.App.touch(); Tsuzuri.App.navigate('map', { id: Tsuzuri.App.project.maps[0].id }); }, stage0);
  await page.waitForTimeout(500);
  // 自分の素材：画像を読み込んで（白い背景は抜く）、地図に置ける
  const towerPng = await page.evaluate(() => {
    const c = document.createElement('canvas'); c.width = 90; c.height = 120; const g = c.getContext('2d');
    g.fillStyle = '#fff'; g.fillRect(0, 0, 90, 120); g.fillStyle = '#9a2b20'; g.fillRect(30, 30, 30, 85);
    return c.toDataURL('image/png').split(',')[1];
  });
  const towerPath = path.join(require('os').tmpdir(), 'tsuzuri-e2e-tower.png');
  fs.writeFileSync(towerPath, Buffer.from(towerPng, 'base64'));
  await page.locator('.map-tool[data-tool="stamp"]').click();
  await page.locator('.chip', { hasText: '自分の素材' }).click();
  const [imgChooser] = await Promise.all([page.waitForEvent('filechooser'), page.getByRole('button', { name: '画像を読み込む' }).click()]);
  await imgChooser.setFiles(towerPath);
  await page.waitForTimeout(600);
  fs.unlinkSync(towerPath);
  const mbox = await page.locator('.map-canvas').boundingBox();
  await page.mouse.click(mbox.x + mbox.width / 2 + 30, mbox.y + mbox.height / 2 + 30);
  await page.waitForTimeout(300);
  const img = await page.evaluate(() => { const p = Tsuzuri.App.project; const it = p.mapImages[0]; return { n: p.mapImages.length, placed: p.maps[0].stamps.filter((s) => s.a === 'img:' + it.id).length, clear: it.clear, w: it.w, h: it.h }; });
  assert(img.n === 1 && img.placed === 1 && img.w < 90 && img.h < 120, '自分の素材：画像を読み込み（余白と白い背景を抜く）、地図に置ける ' + JSON.stringify(img));
  await page.locator('.map-tool[data-tool="select"]').click();
  await mapTab('map');
  // 地図の設定：海岸の効果（Inkarnate 風の明るいにじみ／Wonderdraft 風の濃い影）・水彩のしみ・山や森の大きさ
  await page.locator('.map-inspector .field', { hasText: '海岸の効果' }).locator('select').selectOption('shadow');
  await page.locator('.map-inspector .field', { hasText: '海の水彩のしみ' }).locator('select').selectOption('0.5');
  await page.locator('.map-inspector .field', { hasText: '山・森の大きさ' }).locator('select').selectOption('0.7');
  await page.waitForTimeout(300);
  const fx = await page.evaluate(() => { const st = Tsuzuri.App.project.maps[0].style; return [st.coastFx, st.stain, st.symbolScale]; });
  assert(fx[0] === 'shadow' && fx[1] === 0.5 && fx[2] === 0.7, '地図の設定：海岸の効果・水彩のしみ・山や森の大きさを選べる ' + JSON.stringify(fx));
  await page.locator('.map-inspector .field', { hasText: '海岸の効果' }).locator('select').selectOption('glow');
  // 海面を下げると陸が広がり、上げると戻る（元に戻すも効く）
  const landPct = () => page.evaluate(() => { const m = Tsuzuri.App.project.maps[0]; const H = Tsuzuri.MapEngine.decodeHeights(m.height, m.gw * m.gh); let n = 0; H.forEach((v) => { if (v > 0) n++; }); return n / H.length; });
  const l0 = await landPct();
  await page.getByRole('button', { name: '下げる（陸を広げる）' }).click();
  await page.waitForTimeout(400);
  const l1 = await landPct();
  await page.getByRole('button', { name: '上げる（陸をせばめる）' }).click();
  await page.waitForTimeout(400);
  const l2 = await landPct();
  assert(l1 > l0 + 0.005 && Math.abs(l2 - l0) < 0.002, `海面：下げると陸が広がり（${(l0 * 100).toFixed(1)}%→${(l1 * 100).toFixed(1)}%）、上げると戻る`);
  // 色調（地図全体のフィルター）：画面のキャンバスにかかり、元に戻せる
  await page.locator('.map-inspector .field', { hasText: '色調（地図全体のフィルター）' }).locator('select').selectOption('antique');
  await page.waitForTimeout(200);
  assert(await page.evaluate(() => /tsuzuri-map-grade/.test(document.querySelector('.map-canvas').style.filter) && Tsuzuri.App.project.maps[0].style.grade.warm > 0), '色調：古地図の色調を選ぶと、地図にフィルターがかかる');
  await page.locator('.map-inspector .field', { hasText: '色調（地図全体のフィルター）' }).locator('select').selectOption('none');
  await page.waitForTimeout(200);
  assert(await page.evaluate(() => document.querySelector('.map-canvas').style.filter === '' && !Tsuzuri.App.project.maps[0].style.grade), '色調：「なし」で元の色に');

  // Word（.docx）：応募書式で書き出せる
  await page.locator('button[title="書き出し・バックアップ"]').click();
  await page.getByText('Word（.docx）で書き出す（応募書式）').click();
  assert((await page.locator('.modal').textContent()).includes('およそ'), 'Word の書き出し：枚数の目安を表示');
  const [dl3] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), page.locator('.modal').getByRole('button', { name: '書き出す' }).click()]);
  const dpath = path.join(require('os').tmpdir(), 'tsuzuri-e2e-export.docx');
  await dl3.saveAs(dpath);
  const head = fs.readFileSync(dpath).subarray(0, 4);
  fs.unlinkSync(dpath);
  assert(/\.docx$/.test(dl3.suggestedFilename()) && head[0] === 0x50 && head[1] === 0x4b, 'Word（.docx）を書き出せる（' + dl3.suggestedFilename() + '）');

  console.log('作品の採点');
  await page.locator('.score-btn').click();
  await page.waitForSelector('.sc-quick .sc-cards');
  const sc = await page.evaluate(() => ({ nums: [...document.querySelectorAll('.sc-quick .sc-big')].map((e) => e.textContent), verdict: document.querySelector('.sc-quick .sc-verdict').textContent, works: document.querySelectorAll('.sc-ref .sc-work').length, refTitle: (document.querySelector('.sc-ref summary') || {}).textContent || '', links: [...document.querySelectorAll('.sc-ref .sc-src a')].every((a) => a.target === '_blank' && /noopener/.test(a.rel) && /^https:/.test(a.href)), log: Tsuzuri.App.project.scoreLog.length }));
  assert(sc.nums.length === 3 && sc.nums.every((t) => /^\d{1,2}\.\d$/.test(t)), '採点：面白さ・奇抜さ・売れるかを10点満点・小数1けたで出す（' + sc.nums.join('／') + '）');
  assert(/売れる可能性あり/.test(sc.verdict) && /5\.0点以上/.test(sc.verdict), '採点：5.0点の線と判定を出す');
  assert(sc.works === 0 && /基準にした人気作（\d{3}作）/.test(sc.refTitle), '採点：画面を開いただけでは、基準の人気作の札を作らない（' + sc.refTitle + '）');
  assert(sc.log >= 1, '採点：記録が作品に残る');
  // 「採点のしかた」のいちばん上に、点は参考程度に、という注意書き
  const scNote = await page.evaluate(() => {
    const d = [...document.querySelectorAll('.sc-ref details.sc-block')].find((x) => x.querySelector('summary').textContent === '採点のしかた');
    const n = d && d.querySelector('[role="note"]');
    return n ? { text: n.textContent, first: d.children[1] === n } : null;
  });
  assert(!!scNote && scNote.first && scNote.text.includes('必ずしも、この採点が正しいとは限りません') && scNote.text.includes('それが一番です') && scNote.text.includes('参考程度に留めておく'), '採点：「採点のしかた」のいちばん上に、採点は参考程度に、という注意書きがある');
  // 細かい項目の内訳（配点のうち取れた点・減点）と、伸ばすとよい所のいまの値
  const subs = await page.evaluate(() => ({ rows: document.querySelectorAll('.sc-parts .sc-subrow').length, neg: document.querySelectorAll('.sc-parts .sc-subrow.neg').length, summary: document.querySelector('.sc-parts > summary').textContent, pts: [...document.querySelectorAll('.sc-parts .sc-subrow:not(.neg):not(.alt):not(.base) .sc-sub-pts')].every((e) => /^\d+／\d+$/.test(e.textContent)), now: [...document.querySelectorAll('.sc-quick .sc-list li')].some((li) => li.textContent.includes('いま：')) }));
  assert(subs.rows >= 80 && subs.neg >= 10 && /細かい項目 \d+/.test(subs.summary) && subs.pts && subs.now, '採点：項目ごとの内訳に細かい項目（' + subs.rows + '行・減点' + subs.neg + '）を出す');
  // 参考になりそうな作家（題材が近い人・点の低い項目が強い人・幅を広げる人）
  const picks = await page.evaluate(() => {
    const cards = [...document.querySelectorAll('.sc-authors .sc-author')];
    return {
      n: cards.length,
      names: cards.map((c) => (c.querySelector('strong') || {}).textContent || ''),
      whys: cards.map((c) => (c.querySelector('.sc-axis') || {}).textContent || ''),
      works: cards.map((c) => c.querySelectorAll('.sc-author-work').length),
      opened: document.querySelectorAll('.sc-authors .sc-more-body').length,
      note: [...document.querySelectorAll('.sc-block p')].some((p) => /どこを見せ場にしているか/.test(p.textContent)),
    };
  });
  assert(picks.n >= 4 && picks.names.every(Boolean) && picks.whys.every(Boolean) && picks.works.every((n) => n >= 1)
    && picks.opened === 0 && picks.note,
    '採点：参考になりそうな作家（' + picks.n + '人：' + picks.whys.join('・') + '）を、理由と作品つきで出す');
  // 作品を押すと、その作品のカード（あらすじ・売れた理由・感想）が開く
  await page.locator('.sc-authors .sc-author-work').first().evaluate((d) => { d.open = true; });
  const pickWork = await page.evaluate(() => ({
    bodies: document.querySelectorAll('.sc-authors .sc-more-body').length,
    card: document.querySelectorAll('.sc-authors .sc-work').length,
  }));
  assert(pickWork.bodies >= 1 && pickWork.card >= 1, '採点：作家の作品を押すと、作品のカードが開く');

  // 基準の人気作：開いたときに札を作り、40作ずつ出す（残りは「もっと見る」「すべて見る」）
  await page.locator('.sc-ref details').first().evaluate((d) => { d.open = true; });
  await page.locator('.sc-ref .sc-work').first().waitFor();
  const p1 = await page.evaluate(() => ({ cards: document.querySelectorAll('.sc-ref .sc-work').length, line: document.querySelector('.sc-ref-count').textContent, more: !document.querySelector('.sc-ref-more').hidden,
    links: [...document.querySelectorAll('.sc-ref .sc-src a')].every((a) => a.target === '_blank' && /noopener/.test(a.rel) && /^https:/.test(a.href)) }));
  assert(p1.cards === 40 && p1.more && /あと\d+作/.test(p1.line) && p1.links, '採点：基準の人気作は、開いたときに40作ずつ出す（' + p1.line + '・出典は別のタブで開く）');
  await page.locator('.sc-ref-more .btn', { hasText: 'もっと見る' }).click();
  const p2 = await page.locator('.sc-ref .sc-work').count();
  assert(p2 === 80, '採点：「もっと見る」で40作ずつ増える（' + p2 + '作）');
  await page.locator('.sc-ref-more .btn', { hasText: 'すべて見る' }).click();
  const pAll = await page.evaluate(() => ({ cards: document.querySelectorAll('.sc-ref .sc-work').length, total: Tsuzuri.Scoring.WORKS.length, hidden: document.querySelector('.sc-ref-more').hidden }));
  assert(pAll.cards === pAll.total && pAll.total >= 500 && pAll.hidden, '採点：「すべて見る」で全部（' + pAll.cards + '作）出て、ボタンが消える');
  // 種類と題材でしぼる
  await page.locator('.sc-ref-kind .chip', { hasText: 'ライトノベル・Web' }).click();
  await page.locator('.sc-ref-more .btn', { hasText: 'すべて見る' }).click();
  const nLight = await page.locator('.sc-ref .sc-work').count();
  await page.locator('.sc-ref-kind .chip', { hasText: 'すべて' }).click();
  await page.locator('.sc-ref-tag').selectOption('sports');
  const nSports = await page.locator('.sc-ref .sc-work').count();
  const want = await page.evaluate(() => ({ light: Tsuzuri.Scoring.WORKS.filter((w) => w.kind === 'light').length, sports: Tsuzuri.Scoring.WORKS.filter((w) => w.tags.includes('sports')).length, line: document.querySelector('.sc-ref-count').textContent }));
  assert(nLight === want.light && nLight >= 200 && nSports === want.sports && nSports >= 3 && want.line.includes(nSports + '作を表示'), '採点：基準の人気作を種類と題材でしぼれる（ライトノベル・Web ' + nLight + '作、スポーツ ' + nSports + '作）');
  // 参考作品のカード：「売れた理由」（事実を種類ごとに出典つきで・分析は推測として分ける）と「読者の感想（要旨）」（ほめる声と批判的な声）。中身は開いたときに作る
  await page.locator('.sc-ref-tag').selectOption('');
  await page.locator('.sc-ref-more .btn', { hasText: 'すべて見る' }).click();
  const before = await page.evaluate(() => ({ bodies: document.querySelectorAll('.sc-ref .sc-more-body').length, reasons: document.querySelectorAll('.sc-ref .sc-work > .sc-reasons').length, voices: document.querySelectorAll('.sc-ref .sc-work > .sc-voices').length, works: document.querySelectorAll('.sc-ref .sc-work').length, sim: [...document.querySelectorAll('.sc-quick .sc-work')].map((e) => !!e.querySelector('.sc-reasons')), voiced: Tsuzuri.Scoring.WORKS.filter((w) => w.voices).length }));
  assert(before.works >= 500 && before.bodies === 0 && before.reasons === before.works && before.voices === before.voiced && before.voiced >= 134, '採点：参考作品の全作（' + before.works + '作）に「売れた理由」の欄、感想を読めた' + before.voiced + '作に「読者の感想（要旨）」の欄があり、開くまで中身は作らない');
  assert(before.sim.length >= 1 && before.sim.every(Boolean), '採点：題材の近い人気作（' + before.sim.length + '作）にも、売れた理由の欄がある');
  const hakase = page.locator('.sc-ref .sc-work[data-work="hakase"]');
  // （中身は開いたあとの toggle の知らせで作るので、できるまで待ってから読む）
  await hakase.locator('.sc-reasons > summary').click();
  await hakase.locator('.sc-reasons .sc-more-body').waitFor();
  await hakase.locator('.sc-voices > summary').click();
  await hakase.locator('.sc-voices .sc-more-body').waitFor();
  const more = await hakase.evaluate((el) => {
    const rs = el.querySelector('.sc-reasons');
    const vs = el.querySelector('.sc-voices');
    const safe = (a) => a.target === '_blank' && /noopener/.test(a.rel) && /^https:/.test(a.href);
    return {
      rsum: rs.querySelector('summary').textContent, heads: [...rs.querySelectorAll('h6')].map((x) => x.textContent), rnote: rs.querySelector('.sc-more-note').textContent,
      rlinks: rs.querySelectorAll('.sc-more-src a').length, rsafe: [...rs.querySelectorAll('a')].every(safe),
      vsum: vs.querySelector('summary').textContent, praise: vs.querySelectorAll('.sc-praise li').length, critique: vs.querySelectorAll('.sc-critique li').length,
      vlinks: [...vs.querySelectorAll('.sc-more-src a')].map((a) => a.href), vsafe: [...vs.querySelectorAll('a')].every(safe), vnote: vs.querySelector('.sc-more-note').textContent,
    };
  });
  assert(/^売れた理由（事実\d+件と分析）$/.test(more.rsum) && ['受賞・ランキング', '映像化・舞台化など（確認できたもの）', '夢筆の分析（推測を含む）'].every((x) => more.heads.includes(x)) && more.rlinks >= 1 && more.rsafe && more.rnote.includes('売れた原因とは限りません'), '採点：売れた理由を、事実（種類ごと・出典つき）と分析（推測）に分けて出す（' + more.heads.join('／') + '）');
  assert(/^読者の感想（要旨）：ほめる声\d+・批判的な声\d+$/.test(more.vsum) && more.praise >= 2 && more.critique >= 1 && more.vlinks.length >= 1 && more.vlinks.every((u) => /^https:\/\/(bookmeter\.com|booklog\.jp)\//.test(u)) && more.vsafe && more.vnote.includes('引用ではありません'), '採点：読者の感想の要旨（ほめる声' + more.praise + '・批判的な声' + more.critique + '）を、感想ページへのリンクつきで出す');
  assert(await page.locator('.sc-ref .sc-more-body').count() === 2, '採点：開いた欄だけ中身を作る');
  await page.locator('.sc-scope .chip', { hasText: '表示中の話' }).click();
  await page.waitForSelector('.sc-quick .sc-cards');
  assert((await page.locator('.sc-quick .sc-meta').textContent()).includes('1話'), '採点：表示中の話だけでも採点できる');
  await page.keyboard.press('Escape');
  assert(await page.locator('.modal').count() === 0, '採点：Esc で閉じる');

  console.log('フォルダへの自動バックアップ');
  await page.evaluate(() => Tsuzuri.App.openSettings());
  await page.locator('.modal').getByRole('tab', { name: 'データ' }).click();
  await page.getByRole('button', { name: 'フォルダを選んで始める' }).click();
  await page.waitForTimeout(400);
  const abFiles = await page.evaluate(() => ({ files: Object.keys(window.__dir.files), days: Object.keys(((window.__dir.dirs || {})['日ごと'] || {}).files || {}), json: Object.values(window.__dir.files)[0] || '' }));
  assert(abFiles.files.length === 1 && /サンプル）\.tsuzuri\.json$/.test(abFiles.files[0]) && abFiles.days.length === 1 && JSON.parse(abFiles.json).project.chapters.length >= 3, '自動バックアップ：選んだフォルダに、最新の版と日ごとの版を書き出す');
  assert((await page.locator('.auto-backup').textContent()).includes('「原稿バックアップ」フォルダに自動で書き出しています'), '自動バックアップ：設定に様子が出る');
  await page.keyboard.press('Escape');

  console.log('保存と再読み込み');
  // 開き直しても、前に書いていた位置から（カーソルとスクロール）
  await page.evaluate(() => Tsuzuri.App.navigate('write', { id: Tsuzuri.App.project.chapters[0].id }));
  await page.waitForSelector('.editor-input');
  await page.evaluate(() => { const ta = document.querySelector('.editor-input'); ta.focus(); ta.setSelectionRange(120, 120); ta.dispatchEvent(new KeyboardEvent('keyup', { key: 'ArrowDown' })); });
  await page.waitForTimeout(1500);
  await page.waitForTimeout(1200);
  await page.reload();
  await page.waitForTimeout(800);
  await page.locator('.nav-item[data-route="map"]').click();
  await page.waitForTimeout(500);
  await mapTab('place');
  assert((await page.locator('.marker-list').textContent()).includes('テストの町'), '再読み込み後も地図の変更が残る');
  await page.locator('.nav-item[data-route="write"]').click();
  await page.waitForTimeout(300);
  assert((await page.locator('.editor-input').inputValue()).includes('今日は来れない'), '再読み込み後も本文が残る');
  await page.waitForTimeout(300);
  assert(await page.evaluate(() => document.querySelector('.editor-input').selectionStart) === 120, '再読み込み後も、前に書いていた位置（カーソル）から続けられる');

  console.log('スマートフォン表示');
  const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await phone.addInitScript(() => { try { localStorage.setItem('tsuzuri.tourAutoStarted', 'true'); localStorage.setItem('tsuzuri.tutorialVer', '4'); localStorage.setItem('tsuzuri.tipsOff', 'true'); } catch (e) { /* なし */ } }); // 初回のツアーは出さない
  const mp = await phone.newPage();
  await mp.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
  mp.on('pageerror', (e) => errors.push('mobile: ' + e.message));
  await mp.goto(BASE);
  await mp.getByRole('button', { name: 'サンプル作品を開く' }).click();
  await mp.waitForTimeout(800);
  const overflow = await mp.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
  assert(!overflow, 'スマートフォン幅で横スクロールが出ない');
  await mp.screenshot({ path: path.join(OUT, 'mobile-write.png') });
  await mp.locator('.nav-item[data-route="lore"]').click();
  await mp.waitForTimeout(300);
  assert(await mp.locator('.entry-item').count() === 3 && await mp.locator('.lore-detail').isHidden(), 'スマートフォンの設定資料：一覧が全画面で出る');
  await mp.locator('.entry-item').nth(2).click();
  await mp.waitForTimeout(300);
  assert(await mp.locator('.entry-name-input').isVisible() && await mp.locator('.lore-list-pane').isHidden(), 'スマートフォンの設定資料：選ぶと詳細が全画面で開く');
  await mp.goBack();
  await mp.waitForTimeout(300);
  assert(await mp.locator('.entry-item').count() === 3, 'スマートフォンの設定資料：「戻る」で一覧へ');
  await mp.locator('.score-btn').click();
  await mp.waitForSelector('.sc-quick .sc-cards');
  // 内訳（細かい項目）と人気作の一覧も開いて、はみ出さないか確かめる
  await mp.evaluate(() => document.querySelectorAll('.score details').forEach((d) => { d.open = true; }));
  // 一覧を開くと札ができるので、もう一度すべての欄を開く（札の中の欄は、札ができたあとにある）
  await mp.locator('.sc-ref .sc-work').first().waitFor();
  await mp.evaluate(() => document.querySelectorAll('.score details').forEach((d) => { d.open = true; }));
  // 出ている札（40作ずつ）の「売れた理由」と、感想を読めた作品の「読者の感想（要旨）」が開く
  await mp.waitForFunction(() => {
    const cards = [...document.querySelectorAll('.sc-ref .sc-work')];
    const want = cards.filter((c) => c.querySelector(':scope > .sc-reasons')).length + cards.filter((c) => c.querySelector(':scope > .sc-voices')).length;
    return cards.length >= 40 && want > 0 && document.querySelectorAll('.sc-ref .sc-more-body').length >= want;
  }, null, { timeout: 15000 });
  await mp.waitForTimeout(150);
  assert(await mp.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1 && document.querySelector('.modal').getBoundingClientRect().right <= window.innerWidth && [...document.querySelectorAll('.sc-subrow, .sc-work, .sc-ref-filter, .sc-more-body li, .sc-more-src')].every((e) => e.getBoundingClientRect().right <= window.innerWidth + 1)), 'スマートフォンの採点：細かい項目と人気作の一覧（売れた理由・読者の感想も）を開いても、画面からはみ出さない');
  await mp.screenshot({ path: path.join(OUT, 'mobile-score.png') });
  await mp.keyboard.press('Escape');
  await mp.locator('.nav-item[data-route="map"]').click();
  await mp.waitForTimeout(800);
  await mp.screenshot({ path: path.join(OUT, 'mobile-map.png') });
  await phone.close();

  assert(errors.length === 0, 'JavaScript エラーなし' + (errors.length ? '：' + errors.join(' / ') : ''));
  await browser.close();
  console.log('すべて成功');
})().catch((e) => { console.error(e); process.exit(1); });
