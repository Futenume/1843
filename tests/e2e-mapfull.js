// 地図だけの横画面と、地図を画面いっぱいに固定する所の画面テスト（js/mapfull.js・js/views/map.js）
// （node tests/e2e-mapfull.js）
const { chromium, devices } = require('playwright');

let ng = 0;
const ok = (c, m) => { if (!c) ng++; console.log((c ? '  ✓ ' : '  ✗ ') + m); };
const BASE = process.env.BASE_URL || 'http://127.0.0.1:8765/index.html';

/** 試しの作品と地図を作って、地図の画面を開く */
async function openMap(page) {
  await page.evaluate(async () => {
    const S = Tsuzuri.Store;
    const p = await S.newProject('地図の画面');
    p.lore = [{ id: 'l1', type: 'place', name: 'みなと町', desc: '港がある' }];
    p.chapters[0].text = 'むかし、みなと町に船が着いた。';
    const mk = (name, seed) => Tsuzuri.MapEngine.newMap(name, {
      preset: 'continent', seed, grid: [120, 90], biome: true, stamps: true, rivers: true, towns: true, names: true, countries: false,
    });
    p.maps = [mk('ひとつ目', 5), mk('ふたつ目', 9)];
    await S.saveProject(p);
    await Tsuzuri.App.openProject(p.id, 'map');
  });
  await page.waitForSelector('.map-stage', { timeout: 10000 });
  await page.waitForTimeout(900);
}

/** いまの画面の様子 */
const peek = (page) => page.evaluate(() => {
  const css = (sel) => { const e = document.querySelector(sel); return e ? getComputedStyle(e).display : 'なし'; };
  const box = (sel) => { const e = document.querySelector(sel); return e ? Math.round(e.getBoundingClientRect().height) : 0; };
  const bar = document.querySelector('.mapfull-bar');
  const t = document.querySelector('.map-turn');
  const b = document.querySelector('.map-big');
  const txt = (e) => (e && e.querySelector('span') ? e.querySelector('span').textContent : '');
  return {
    full: document.documentElement.classList.contains('map-full'),
    turned: Tsuzuri.MapFull.turnedNow(),
    stage: box('.map-stage'),
    topbar: css('#topbar'), sidebar: css('#sidebar'), mapTop: css('.map-topbar'), tools: css('.map-tools'),
    barShown: !!bar && !bar.hidden,
    barBtns: bar ? [...bar.querySelectorAll('.btn')].length : 0,
    turnShown: !!t && !t.hidden, turnText: txt(t), bigText: txt(b),
    keep: Tsuzuri.Shape.keep,
    route: Tsuzuri.App.route,
  };
});

// 札（.mapfull-bar）と、たたむボタンの今のようす
const foldPeek = (page) => page.evaluate(() => {
  const bar = document.querySelector('.mapfull-bar');
  const f = bar && bar.querySelector('.mapfull-fold');
  if (!bar || !f) return { bar: !!bar, foldBtn: !!f };
  const r = bar.getBoundingClientRect();
  const fr = f.getBoundingClientRect();
  const d = f.querySelector('path') ? f.querySelector('path').getAttribute('d') : '';
  const mid = document.elementFromPoint(Math.round(fr.x + fr.width / 2), Math.round(fr.y + fr.height / 2));
  return {
    bar: true, foldBtn: true, first: bar.children[0] === f,
    arrow: d === 'M9 18l6-6-6-6' ? '>' : (d === 'M15 18l-6-6 6-6' ? '<' : d),
    label: f.getAttribute('aria-label'), expanded: f.getAttribute('aria-expanded'),
    folded: bar.classList.contains('folded'),
    shown: [...bar.children].filter((e) => e.getClientRects().length).length,
    x: Math.round(r.x), w: Math.round(r.width), h: Math.round(r.height),
    sx: Math.round(r.x - document.querySelector('.map-stage').getBoundingClientRect().x), // 地図の出る所の左端から、札の左端まで

    bw: Math.round(fr.width), bh: Math.round(fr.height),
    round: parseInt(getComputedStyle(bar).borderTopLeftRadius, 10) >= 16,
    hitsSelf: !!mid && (mid === f || f.contains(mid)),
    back: [...bar.querySelectorAll('.btn')].some((b) => b.getClientRects().length && /もとの画面/.test(b.textContent)),
  };
});

async function run(name, dev) {
  console.log(`\n== ${name} ==`);
  const browser = await chromium.launch();
  const ctx = await browser.newContext(Object.assign({ serviceWorkers: 'block' }, dev));
  await ctx.addInitScript(() => {
    localStorage.setItem('tsuzuri.tourAutoStarted', '1');
    localStorage.setItem('tsuzuri.tourOffered', '1');
    localStorage.setItem('tsuzuri.renameNoticed', '1');
    localStorage.setItem('tsuzuri.tutorialVer', '4');
    localStorage.setItem('tsuzuri.tipsOff', '1');
    localStorage.setItem('tsuzuri.newsSeen', '1');
  });
  await ctx.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push(String(e)));
  await page.goto(BASE);
  await page.waitForFunction(() => window.Tsuzuri && Tsuzuri.App && Tsuzuri.App.ready, null, { timeout: 20000 }).catch(() => {});
  await page.waitForTimeout(600);
  await openMap(page);

  // ── 入り口 ──
  const start = await peek(page);
  ok(start.full === false, 'はじめは、ふつうの画面');
  ok(await page.locator('.map-big').count() === 1, '「画面いっぱい」のボタンがある');
  ok(await page.locator('.map-turn').count() === 1, '「横画面」のボタンがある');
  ok(start.bigText === '画面いっぱい', 'ボタンの文が「画面いっぱい」');
  ok(start.barShown === false, '戻す札は、まだ出ていない');

  // ── 画面いっぱい ──
  await page.locator('.map-big').click();
  await page.waitForTimeout(500);
  const big = await peek(page);
  ok(big.full === true, '押すと、地図だけの表示になる');
  ok(big.topbar === 'none', '上の帯が隠れる');
  ok(big.sidebar === 'none', '画面を切り替える列が隠れる');
  ok(big.mapTop === 'none', '地図の道具の帯が隠れる');
  ok(big.tools !== 'none', '道具の列は残る（選ぶ・動かすが使える）');
  ok(big.stage > start.stage, `地図の出る所が広くなる（${start.stage} → ${big.stage}）`);
  ok(big.barShown === true, '戻し方の札が、いつも出ている');
  ok(big.barBtns >= 4, `札に、拡大・縮小・全体・もとの画面のボタンがある（${big.barBtns}）`);
  ok(big.bigText === 'もとの画面', 'ボタンの文が「もとの画面」に変わる');

  // ── 画面いっぱいの間も、選ぶ・動かす・拡大ができる ──
  const zoomed = await page.evaluate(async () => {
    const bar = document.querySelector('.mapfull-bar');
    const btns = [...bar.querySelectorAll('.btn')];
    const before = document.querySelector('.map-canvas').getBoundingClientRect().width;
    btns[1].click(); // 拡大
    await new Promise((r) => setTimeout(r, 400));
    return { before, canvas: document.querySelector('.map-canvas').getBoundingClientRect().width > 10 };
  });
  ok(zoomed.canvas, '札の「拡大」を押しても、地図は出たまま');
  const picked = await page.evaluate(async () => {
    const t = [...document.querySelectorAll('.map-tool')].find((b) => /移動/.test(b.textContent));
    if (t) t.click();
    await new Promise((r) => setTimeout(r, 300));
    const on = document.querySelector('.map-tool.active');
    return on ? on.textContent.trim() : '';
  });
  ok(/移動/.test(picked), '道具を選べる（「移動」に切り替わる）');

  // ── 描き直しても、そのまま ──
  await page.evaluate(() => {
    const p = Tsuzuri.App.project;
    Tsuzuri.App.navigate('map', { id: p.maps[1].id });
  });
  await page.waitForTimeout(700);
  const again = await peek(page);
  ok(again.full === true, '地図を切り替えても、画面いっぱいのまま（自分で戻すまで、そのまま）');
  ok(again.barShown === true, '新しい画面にも、戻す札が出ている');

  // ── 戻す ──
  await page.locator('.mapfull-bar .btn').last().click();
  await page.waitForTimeout(500);
  const out = await peek(page);
  ok(out.full === false, '「もとの画面」で、元に戻る');
  ok(out.topbar !== 'none' && out.sidebar !== 'none', '上の帯と、切り替えの列が戻る');
  ok(out.barShown === false, '札も消える');

  // ── Esc でも戻る ──
  await page.locator('.map-big').click();
  await page.waitForTimeout(400);
  ok((await peek(page)).full === true, 'もう一度、画面いっぱいにできる');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(400);
  ok((await peek(page)).full === false, 'Esc キーでも、元に戻る（ほかに終わらせるものが無いとき）');

  // ── 地図の画面を出ると、自分で戻さなくても元に戻る ──
  await page.locator('.map-big').click();
  await page.waitForTimeout(400);
  await page.evaluate(() => Tsuzuri.App.navigate('lore'));
  await page.waitForTimeout(600);
  const left = await page.evaluate(() => ({
    full: document.documentElement.classList.contains('map-full'),
    topbar: getComputedStyle(document.getElementById('topbar')).display,
    route: Tsuzuri.App.route,
  }));
  ok(left.route === 'lore', 'ほかの画面へ移れる');
  ok(left.full === false, '地図を出ると、画面いっぱいは終わる');
  ok(left.topbar !== 'none', '上の帯が戻っている');

  // ── 横画面 ──
  await page.evaluate(() => Tsuzuri.App.navigate('map'));
  await page.waitForTimeout(800);
  const canTurn = await page.evaluate(() => Tsuzuri.MapFull.canTurn());
  const t0 = await peek(page);
  ok(t0.turnShown === canTurn, `向きを決められる端末でだけ、「横画面」を出す（${canTurn ? '出す' : '出さない'}）`);
  if (canTurn) {
    await page.locator('.map-turn').click();
    await page.waitForTimeout(1200);
    const t1 = await peek(page);
    ok(t1.turned === true, '「横画面」を押すと、横向きに決まる');
    ok(t1.turnText === '縦に戻す', 'ボタンの文が「縦に戻す」に変わる');
    ok(t1.keep === '', '設定の「画面の向き」は変えない');
    await page.locator('.map-turn').click();
    await page.waitForTimeout(800);
    const t2 = await peek(page);
    ok(t2.turned === false, '「縦に戻す」で、元の向きに戻る');
    ok(t2.turnText === '横画面', 'ボタンの文も戻る');

    // 2 つをいっしょに使う
    await page.locator('.map-turn').click();
    await page.waitForTimeout(1000);
    await page.locator('.map-big').click();
    await page.waitForTimeout(500);
    const both = await peek(page);
    ok(both.turned === true && both.full === true, '横画面と画面いっぱいを、いっしょに使える');
    ok(both.topbar === 'none', 'いっしょに使っても、帯は隠れている');
    await page.evaluate(() => Tsuzuri.App.navigate('home'));
    await page.waitForTimeout(700);
    const gone = await page.evaluate(() => ({
      full: document.documentElement.classList.contains('map-full'),
      turned: Tsuzuri.Shape.turned, keep: Tsuzuri.Shape.keep,
    }));
    ok(gone.full === false && gone.turned === '', '地図を出ると、横画面も画面いっぱいも元に戻る');
    ok(gone.keep === '', '設定の「画面の向き」は、ずっとそのまま');
  } else {
    console.log('  － この端末では、ボタンで向きを決められないので、横画面の確かめは行わない');
  }

  // ── 札をたたむ ──
  // 本人の言葉：「この時に、押したら折りたたまれるみたいな機能を作ってください」（2027-01-01）。
  // 横画面にすると、札が地図の題名に重なって読めなかった
  await page.evaluate(() => Tsuzuri.App.navigate('map'));
  await page.waitForTimeout(800);
  await page.locator('.map-big').click();
  await page.waitForTimeout(500);
  // 札が1段に収まっているか（本人の言葉：「縦画面にした場合、おかしくなってますね」2027-01-02）。
  // 細い縦画面では、文字まで出すと札が2段に折り返し、画面の幅いっぱいに広がってしまっていた
  const row = await page.evaluate(() => {
    const bar = document.querySelector('.mapfull-bar'); const b = bar.getBoundingClientRect();
    const st = document.querySelector('.map-stage').getBoundingClientRect();
    const kids = [...bar.children].filter((e) => e.getClientRects().length);
    const mid = kids.map((e) => { const r = e.getBoundingClientRect(); return r.y + r.height / 2; });
    const out = kids.find((e) => e.classList.contains('mapfull-out'));
    const name = (e) => (e.textContent.trim() || e.getAttribute('aria-label') || e.title || '');
    return {
      w: Math.round(b.width), h: Math.round(b.height), stw: Math.round(st.width),
      oneRow: Math.max(...mid) - Math.min(...mid) < 14,
      inside: b.x >= st.x - 1 && b.x + b.width <= st.x + st.width + 1,
      outWord: out ? out.textContent.trim() : '', outSeen: !!(out && out.getClientRects().length),
      names: kids.filter((e) => e.tagName === 'BUTTON').map(name), narrow: innerWidth <= 420,
    };
  });
  ok(row.oneRow, `札は1段に収まる（高さ ${row.h}px）`);
  ok(row.w <= row.stw - 20, `札は、中身の幅だけ（${row.w}px ／ 地図の幅 ${row.stw}px）`);
  ok(row.inside, '札は、画面の中に収まっている');
  ok(row.outWord === 'もとの画面' && row.outSeen, '「もとの画面」は、どの画面でも文字のまま出す（戻り方が分かるように）');
  ok(row.names.every((n) => n.length > 0), `札のボタンは、すべて読み上げの名前がある（${row.names.join('・')}）`);
  const word = await page.evaluate(() => {
    const b = [...document.querySelectorAll('.mapfull-bar .btn')].find((e) => /全体/.test(e.textContent));
    const sp = b && b.querySelector('span');
    return { seen: !!(sp && sp.getClientRects().length), name: b ? (b.title || b.getAttribute('aria-label') || '') : '', narrow: innerWidth <= 420 };
  });
  ok(row.narrow ? !word.seen : word.seen, row.narrow ? '細い画面では、「全体」は絵だけにする' : '広い画面では、「全体」の文字も出す');
  ok(/全体/.test(word.name), `「全体」は、長押しと読み上げで名前が分かる（${word.name}）`);

  const f0 = await foldPeek(page);
  ok(f0.bar && f0.foldBtn, '札の中に、たたむボタンがある');
  ok(f0.first === true, 'たたむボタンは、札のいちばん前（内側の端）にある');
  ok(f0.arrow === '>', `開いているときの矢印は「>」＝たたむ向き（${f0.arrow}）`);
  ok(f0.label === '札をたたむ', '読み上げの名前が「札をたたむ」');
  ok(f0.expanded === 'true', '読み上げに「開いている」と伝わる');
  ok(f0.shown >= 5, `たたむ前は、ボタンがぜんぶ出ている（${f0.shown}）`);
  ok(f0.back === true, 'たたむ前は「もとの画面」が見えている');

  await page.locator('.mapfull-fold').click();
  await page.waitForTimeout(350);
  const f1 = await foldPeek(page);
  ok(f1.folded === true, '押すと、札がたたまれる');
  ok(f1.shown === 1, `たたむと、たたむボタンだけになる（${f1.shown}）`);
  ok(f1.w <= 60 && f1.h <= 60, `小さな丸いボタンになる（${f1.w}×${f1.h}）`);
  ok(f1.w < f0.w - 100, `札の幅がぐんと小さくなる（${f0.w} → ${f1.w}）`);
  ok(f1.round === true, '角が丸い');
  ok(f1.arrow === '<', `たたんだときの矢印は「<」＝開く向き（${f1.arrow}）`);
  ok(f1.label === '札を開く', '読み上げの名前が「札を開く」に変わる');
  ok(f1.expanded === 'false', '読み上げに「たたんでいる」と伝わる');
  ok(f1.hitsSelf === true, '小さくなっても、ちゃんと押せる');
  if (dev.hasTouch) ok(f1.bw >= 40 && f1.bh >= 40, `指で押す端末では 40px 以上（${f1.bw}×${f1.bh}）`);
  const seeMap = await page.evaluate(() => {
    const st = document.querySelector('.map-stage').getBoundingClientRect();
    const el = document.elementFromPoint(Math.round(st.x + st.width / 2), Math.round(st.y + 30));
    return el ? (el.className.baseVal || el.className || el.tagName) : 'なし';
  });
  ok(/map-canvas|map-stage/.test(seeMap), `たたむと、札があった所の地図が見える（${seeMap}）`);

  await page.locator('.mapfull-fold').click();
  await page.waitForTimeout(350);
  const f2 = await foldPeek(page);
  ok(f2.folded === false && f2.shown === f0.shown, 'もう一度押すと、札が元に戻る');
  ok(f2.arrow === '>' && f2.back === true, '「もとの画面」のボタンが、また出ている');

  // たたんだまま画面いっぱいをやめても、次に入ったときは開いた形（戻し方がすぐ目に入るように）
  await page.locator('.mapfull-fold').click();
  await page.waitForTimeout(300);
  await page.evaluate(() => Tsuzuri.MapFull.setFull(false, document.querySelector('.mapfull-bar')));
  await page.waitForTimeout(400);
  await page.locator('.map-big').click();
  await page.waitForTimeout(500);
  const f3 = await foldPeek(page);
  ok(f3.folded === false && f3.shown === f0.shown, '入り直すと、札は開いた形に戻っている');

  // 「持つ手」で札が左に寄るときは、矢印もたたむ向きも左右逆に
  await page.evaluate(() => Tsuzuri.Hand.set('left'));
  await page.waitForTimeout(350);
  const h0 = await foldPeek(page);
  ok(h0.arrow === '<', `左に寄った札は「<」でたたむ（${h0.arrow}）`);
  await page.locator('.mapfull-fold').click();
  await page.waitForTimeout(350);
  const h1 = await foldPeek(page);
  ok(h1.arrow === '>', `左に寄った札は「>」で開く（${h1.arrow}）`);
  ok(h1.sx <= 24, `たたんだ札は、地図の左の端に残る（地図の左端から ${h1.sx}）`);
  await page.locator('.mapfull-fold').click();
  await page.waitForTimeout(250);
  await page.evaluate(() => { Tsuzuri.Hand.set(''); Tsuzuri.MapFull.setFull(false, document.querySelector('.mapfull-bar')); });
  await page.waitForTimeout(400);

  // ── 知らせの帯が、地図の上に重なっても、タップを食べない ──
  // （「元に戻す」が付いた知らせは押せる帯なので、前は帯の下の地図をタップできなかった）
  await page.evaluate(() => Tsuzuri.App.navigate('map'));
  await page.waitForTimeout(800);
  await page.evaluate(() => Tsuzuri.UI.toast('試しの知らせです', '', { label: '元に戻す', onClick: () => { window.__undid = true; } }));
  await page.waitForTimeout(400);
  const over = await page.evaluate(() => {
    const el = document.getElementById('toast'); const r = el.getBoundingClientRect();
    const st = document.querySelector('.map-stage'); const sr = st.getBoundingClientRect();
    const hit = document.elementFromPoint(Math.round(r.left + 12), Math.round(r.top + r.height / 2));
    const act = el.querySelector('.toast-action');
    return {
      onMap: r.top < sr.bottom && r.bottom > sr.top, // 地図の上に重なっているか
      hit: hit ? hit.className : 'なし',
      actOn: act ? getComputedStyle(act).pointerEvents : 'なし',
      barOff: getComputedStyle(el).pointerEvents,
    };
  });
  ok(over.barOff === 'none', '知らせの帯そのものは、押しても素通し');
  ok(over.actOn === 'auto', '知らせの中の「元に戻す」は、押せるまま');
  if (over.onMap) ok(/map-canvas|map-stage/.test(over.hit), `帯の下の地図を、指で押せる（${over.hit}）`);
  await page.locator('#toast .toast-action').click();
  await page.waitForTimeout(200);
  ok(await page.evaluate(() => window.__undid === true), '「元に戻す」を押すと、ちゃんと効く');

  // ── 作品と設定資料は、そのまま ──
  const safe = await page.evaluate(async () => {
    const p = await Tsuzuri.Store.loadProject(Tsuzuri.App.project.id);
    return { lore: p.lore.length, text: p.chapters[0].text, maps: p.maps.length };
  });
  ok(safe.lore === 1 && safe.text === 'むかし、みなと町に船が着いた。' && safe.maps === 2, '作品・設定資料・地図は、何も変わらない');

  ok(errs.length === 0, `画面のエラーなし（${errs.slice(0, 2).join(' / ')}）`);
  await ctx.close();
  await browser.close();
}

(async () => {
  await run('パソコン', { viewport: { width: 1280, height: 820 } });
  await run('スマートフォン', Object.assign({}, devices['Galaxy S9+']));
  console.log(`\nng=${ng}`);
  process.exit(ng ? 1 : 0);
})();
