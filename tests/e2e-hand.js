// 持つ手に合わせて、並びを左右逆にする所の画面テスト（js/hand.js・設定の「持つ手」）
// （node tests/e2e-hand.js）
const { chromium, devices } = require('playwright');

let ng = 0;
const ok = (c, m, extra) => { if (!c) { ng++; if (extra !== undefined) console.log('    ', JSON.stringify(extra)); } console.log((c ? '  ✓ ' : '  ✗ ') + m); };
const BASE = process.env.BASE_URL || 'http://127.0.0.1:8765/index.html';

/** 画面のどちら側にあるか */
const SIDE = `(el) => { if (!el) return null; const b = el.getBoundingClientRect(); if (!b.width && !b.height) return null; return (b.x + b.width / 2) > (innerWidth / 2) ? 'right' : 'left'; }`;

/** いまの並びの様子 */
const peek = (page) => page.evaluate(`(() => {
  const side = ${SIDE};
  const q = (s) => document.querySelector(s);
  const cs = (el, p) => (el ? getComputedStyle(el)[p] : null);
  const box = (el) => { if (!el) return null; const b = el.getBoundingClientRect(); return { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height) }; };
  const nav = [...document.querySelectorAll('#sidebar .nav-item')].map((e) => Math.round(e.getBoundingClientRect().x));
  return {
    cls: document.documentElement.className,
    hand: window.Tsuzuri.Hand.side,
    railSide: side(q('#sidebar')), rail: box(q('#sidebar')), main: box(q('#main')),
    navDir: cs(q('#sidebar'), 'flexDirection'),
    navFirstX: nav[0], navLastX: nav[nav.length - 1],
    topDir: cs(q('#topbar'), 'flexDirection'), actSide: side(q('.top-actions')),
    dir: cs(document.documentElement, 'direction'),
    bodyDir: cs(document.body, 'direction'),
    view: box(q('#view')),
  };
})()`);

/** 設定を先に入れておく（開く前に決まっているようにする） */
const seed = (hand) => `
  try {
    const s = JSON.parse(localStorage.getItem('tsuzuri.settings') || '{}') || {};
    ${'if (HAND) s.hand = HAND; else delete s.hand;'.replace(/HAND/g, JSON.stringify(hand))}
    localStorage.setItem('tsuzuri.settings', JSON.stringify(s));
  } catch (e) {}
  ['tourAutoStarted', 'tourOffered', 'renameNoticed', 'tipsOff', 'newsSeen'].forEach((k) => localStorage.setItem('tsuzuri.' + k, '1'));
  localStorage.setItem('tsuzuri.tutorialVer', '4');
`;

async function open(browser, dev, hand) {
  const ctx = await browser.newContext(Object.assign({ serviceWorkers: 'block' }, dev));
  await ctx.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
  await ctx.addInitScript(seed(hand));
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push(String(e)));
  await page.goto(BASE);
  await page.waitForFunction(() => window.Tsuzuri && window.Tsuzuri.App && window.Tsuzuri.App.route, null, { timeout: 20000 });
  await page.waitForTimeout(400);
  return { ctx, page, errs };
}

/** 地図のある作品を作って開く */
async function openMap(page) {
  await page.evaluate(async () => {
    const S = window.Tsuzuri.Store;
    const p = await S.newProject('持つ手の地図');
    p.maps = [window.Tsuzuri.MapEngine.newMap('ひとつ目', {
      preset: 'continent', seed: 5, grid: [120, 90], biome: true, stamps: true, rivers: true, towns: true, names: true, countries: false,
    })];
    await S.saveProject(p);
    await window.Tsuzuri.App.openProject(p.id, 'map');
  });
  await page.waitForSelector('.map-stage', { timeout: 15000 });
  await page.waitForTimeout(900);
}

async function run(name, dev, kind) {
  console.log('\n■ ' + name);
  const browser = await chromium.launch();
  const wide = kind !== 'sp'; // 縦のメニューが出る形（横にしたスマホも、60px の縦のメニュー）
  const mapWide = kind === 'pc' || kind === 'land'; // 地図が 3 列になる

  // ───── はじめは、今までの並び ─────
  {
    const { ctx, page, errs } = await open(browser, dev, '');
    const a = await peek(page);
    ok(a.hand === '' && !/hand-(left|right)/.test(a.cls), 'はじめは、今までの並びのまま（印は付かない）', a.cls);
    ok(a.railSide === 'left', 'メニューは、今までどおり左から', a.railSide);
    ok(a.dir === 'ltr' && a.bodyDir === 'ltr', '文字の流れは、左から右のまま');
    ok(errs.length === 0, '読み込みで、おかしな所が出ない', errs[0]);
    await ctx.close();
  }

  // ───── 設定の「持つ手」で選べる ─────
  {
    const { ctx, page } = await open(browser, dev, '');
    await page.evaluate(() => window.Tsuzuri.App.openSettings('view'));
    await page.locator('.modal').waitFor();
    await page.waitForTimeout(300);
    const picks = page.locator('.hand-pick');
    ok(await picks.count() === 3, '「持つ手」に、3 つの選び方がある（ふつう・右手・左手）', await picks.count());
    const labels = (await picks.allTextContents()).map((t) => t.trim());
    ok(labels.join('／') === 'ふつう／右手で持つ／左手で持つ', '選び方の名前が、見て分かる', labels);
    const shots = page.locator('.hand-pick .hand-shot');
    ok(await shots.count() === 3, 'それぞれに、どちら側に寄るかの小さな絵が付く', await shots.count());
    const firstOn = await page.locator('.hand-pick.active').first().textContent();
    ok((firstOn || '').includes('ふつう'), 'はじめは「ふつう」に印が付いている', firstOn);
    await picks.nth(1).click();
    await page.waitForTimeout(300);
    const after = await peek(page);
    ok(after.hand === 'right' && /hand-right/.test(after.cls), '「右手で持つ」を押すと、その場で並びが変わる', after.cls);
    const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('tsuzuri.settings') || '{}').hand);
    ok(saved === 'right', '選んだことが、次に開いたときのために残る', saved);
    const say = await page.locator('.hand-settings .field-hint').first().textContent();
    ok(/右/.test(say || ''), '選んだ理由の説明が、右手のものに変わる', say);
    await picks.nth(0).click();
    await page.waitForTimeout(250);
    const back = await peek(page);
    ok(back.hand === '' && !/hand-(left|right)/.test(back.cls), '「ふつう」に戻せる', back.cls);
    await ctx.close();
  }

  // ───── 右手で持つ ─────
  {
    const { ctx, page, errs } = await open(browser, dev, 'right');
    const a = await peek(page);
    if (wide) {
      ok(a.railSide === 'right', 'パソコンの形：縦のメニューが、右の端に出る', a.rail);
      ok(a.main.x === 0, '本文の側が、左の端から始まる', a.main);
      ok(a.main.y === a.rail.y, 'メニューと本文が、同じ高さから始まる（下にずれない）', { m: a.main.y, r: a.rail.y });
    } else {
      ok(a.navDir === 'row-reverse', 'スマホの形：下のメニューが、右から並ぶ', a.navDir);
      ok(a.navFirstX > a.navLastX, '「作品」が、いちばん右に来る', { first: a.navFirstX, last: a.navLastX });
    }
    ok(a.dir === 'ltr', '文字の流れは、変えない');
    ok(errs.length === 0, 'おかしな所が出ない', errs[0]);
    await ctx.close();
  }

  // ───── 左手で持つ ─────
  {
    const { ctx, page, errs } = await open(browser, dev, 'left');
    const a = await peek(page);
    ok(a.topDir === 'row-reverse', '上の帯のボタンが、左に寄る', a.topDir);
    ok(a.actSide === 'left', '上の帯のボタンの位置が、左になる', a.actSide);
    ok(a.railSide === 'left', 'メニューの列は、左のまま（左手の親指で届く側）', a.railSide);
    ok(a.dir === 'ltr', '文字の流れは、変えない');
    ok(errs.length === 0, 'おかしな所が出ない', errs[0]);
    await ctx.close();
  }

  // ───── ダイアログのボタン ─────
  for (const [hand, want] of [['', 'right'], ['right', 'right'], ['left', 'left']]) {
    const { ctx, page } = await open(browser, dev, hand);
    await page.evaluate(() => {
      const U = window.Tsuzuri.UI;
      U.modal({ title: 'ためし', body: U.h('p', null, 'ためしの文'), actions: [{ label: '閉じる' }, { label: '決定', primary: true }] });
    });
    await page.waitForTimeout(300);
    const f = await page.evaluate(`(() => {
      const el = document.querySelector('.modal-footer');
      if (!el) return null;
      const b = el.getBoundingClientRect();
      const first = el.querySelector('.btn').getBoundingClientRect();
      return { just: getComputedStyle(el).justifyContent, gap: Math.round(first.x - b.x), rest: Math.round(b.right - first.right) };
    })()`);
    const at = f && (f.gap <= f.rest ? 'left' : 'right');
    const full = f && f.gap < 12 && f.rest < 12; // スマホでは、ボタンが横いっぱいに広がる
    ok(!!f && (full || at === want), `ダイアログのボタンが、${hand === 'left' ? '左' : '右'}に出る（${hand || 'ふつう'}）`, f);
    await ctx.close();
  }

  // ───── 地図 ─────
  for (const hand of ['', 'right', 'left']) {
    const { ctx, page, errs } = await open(browser, dev, hand);
    await openMap(page);
    const m = await page.evaluate(`(() => {
      const side = ${SIDE};
      const q = (s) => document.querySelector(s);
      const box = (el) => { if (!el) return null; const b = el.getBoundingClientRect(); return { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height) }; };
      return {
        tools: side(q('.map-tools')), toolsDir: getComputedStyle(q('.map-tools')).flexDirection, toolsBox: box(q('.map-tools')),
        stage: box(q('.map-stage')),
        zoomRight: getComputedStyle(q('.map-zoombar')).right, zoomLeft: getComputedStyle(q('.map-zoombar')).left,
      };
    })()`);
    if (mapWide) {
      ok(m.tools === (hand === 'right' ? 'right' : 'left'), `地図の道具の列が、${hand === 'right' ? '右' : '左'}に出る（${hand || 'ふつう'}）`, m.tools);
      ok(m.stage.y === m.toolsBox.y, '地図の絵と道具が、同じ高さから始まる（下にずれない）', { s: m.stage.y, t: m.toolsBox.y });
    } else {
      ok(m.toolsDir === (hand === 'right' ? 'row-reverse' : 'row'), `スマホの形：下の道具の並びが、${hand === 'right' ? '逆から' : '今までどおり'}（${hand || 'ふつう'}）`, m.toolsDir);
    }
    if (hand === 'left') ok(m.zoomRight === '12px' && m.zoomLeft === 'auto', '左手では、地図の縮尺が右上へ逃げる（札とぶつからないように）', m);
    else ok(m.zoomLeft === '12px', '縮尺は、今までどおり左上（' + (hand || 'ふつう') + '）', m);
    // 画面いっぱいにしたときの札
    const big = page.locator('.map-big');
    if (await big.count() && await big.isEnabled()) {
      await big.click();
      await page.waitForTimeout(600);
      const b = await page.evaluate(`(() => {
        const side = ${SIDE};
        const bar = document.querySelector('.mapfull-bar');
        if (!bar || bar.hidden) return null;
        const z = document.querySelector('.map-zoombar');
        const br = bar.getBoundingClientRect();
        return { left: Math.round(br.x), right: Math.round(innerWidth - br.right), inside: br.x >= -1 && br.right <= innerWidth + 1, overlap: !!z && br.left < z.getBoundingClientRect().right && br.right > z.getBoundingClientRect().left };
      })()`);
      if (b) {
        const near = hand === 'left' ? b.left <= b.right : b.right <= b.left;
        ok(near, `画面いっぱいの札が、${hand === 'left' ? '左' : '右'}上に出る（${hand || 'ふつう'}）`, b);
        ok(b.inside, '札が、画面の中に収まっている', b);
      } else ok(false, '画面いっぱいの札が出る（' + (hand || 'ふつう') + '）');
      await page.keyboard.press('Escape');
      await page.waitForTimeout(300);
    }
    ok(errs.length === 0, '地図で、おかしな所が出ない（' + (hand || 'ふつう') + '）', errs[0]);
    await ctx.close();
  }

  // ───── 動かして見せる案内（チュートリアル）と、その場のヒント ─────
  for (const hand of ['', 'right', 'left']) {
    const { ctx, page, errs } = await open(browser, dev, hand);
    await page.evaluate(() => window.Tsuzuri.Tour.start(window.Tsuzuri.Tour.FIRST));
    await page.waitForFunction(() => {
      const s = window.Tsuzuri.Tour.state();
      return s && (s.mode === 'page' || s.mode === 'card') && !['loading', 'success', 'demo'].includes(s.kind);
    }, null, { timeout: 25000 });
    await page.waitForTimeout(700);
    const t = await page.evaluate(`(() => {
      const shown = (s) => [...document.querySelectorAll(s)].find((e) => e.getClientRects().length);
      const card = shown('.tour-card') || shown('.tour-page');
      if (!card) return null;
      const b = card.getBoundingClientRect();
      const rail = document.getElementById('sidebar').getBoundingClientRect();
      const over = b.left < rail.right && b.right > rail.left && b.top < rail.bottom && b.bottom > rail.top;
      return {
        cls: card.className,
        inside: b.left >= -1 && b.top >= -1 && b.right <= innerWidth + 1 && b.bottom <= innerHeight + 1,
        over, box: { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height) },
      };
    })()`);
    ok(!!t && t.inside, `案内の札が、画面の中にきちんと収まる（${hand || 'ふつう'}）`, t);
    ok(!!t && (!t.over || /tour-page/.test(t.cls)), `案内の札が、メニューの列に重ならない（${hand || 'ふつう'}）`, t);
    await page.evaluate(() => window.Tsuzuri.Tour.stop());
    await page.waitForTimeout(300);
    // その場のヒント（吹き出し）
    const tip = await page.evaluate(`(async () => {
      window.Tsuzuri.Tips.setEnabled(true);
      const id = window.Tsuzuri.Tips.checkNow();
      await new Promise((r) => setTimeout(r, 500));
      const el = document.querySelector('.tip-pop');
      if (!el) return { id, none: true };
      const b = el.getBoundingClientRect();
      const act = el.querySelector('.tip-actions');
      return {
        id, inside: b.left >= -1 && b.top >= -1 && b.right <= innerWidth + 1 && b.bottom <= innerHeight + 1,
        just: act ? getComputedStyle(act).justifyContent : null,
      };
    })()`);
    if (tip && !tip.none) {
      ok(tip.inside, `ヒントの吹き出しが、画面の中に収まる（${hand || 'ふつう'}）`, tip);
      ok(tip.just === (hand === 'left' ? 'flex-start' : 'flex-end'), `ヒントのボタンが、${hand === 'left' ? '左' : '右'}に出る（${hand || 'ふつう'}）`, tip);
    }
    ok(errs.length === 0, `案内で、おかしな所が出ない（${hand || 'ふつう'}）`, errs[0]);
    await ctx.close();
  }

  // ───── 変えないもの（矢印・縦書き・本文） ─────
  for (const hand of ['right', 'left']) {
    const { ctx, page } = await open(browser, dev, hand);
    const keep = await page.evaluate(`(() => {
      const scroll = document.createElement('div');
      scroll.className = 'editor-scroll vertical';
      document.body.appendChild(scroll);
      const v = getComputedStyle(scroll).writingMode;
      scroll.remove();
      const icons = [...document.querySelectorAll('svg.icon')].map((e) => getComputedStyle(e).transform);
      return { v, flipped: icons.filter((t) => /matrix\\(-1/.test(t)).length, n: icons.length };
    })()`);
    ok(/vertical/.test(keep.v || ''), '縦書きの向きは、変わらない（' + hand + '）', keep.v);
    ok(keep.n > 0 && keep.flipped === 0, '「戻る」などの矢印の絵は、ひっくり返らない（' + hand + '）', keep);
    await ctx.close();
  }

  await browser.close();
}

(async () => {
  await run('パソコン', { viewport: { width: 1280, height: 820 } }, 'pc');
  await run('中くらいの画面（タブレット）', { viewport: { width: 860, height: 900 } }, 'mid');
  await run('スマートフォン', Object.assign({}, devices['Galaxy S9+']), 'sp');
  await run('横にしたスマートフォン', { viewport: { width: 800, height: 400 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 }, 'land');
  console.log(ng ? `\n不合格：${ng} 件` : '\n合格：すべて通りました');
  process.exit(ng ? 1 : 0);
})();
