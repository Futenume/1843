// 使い方（体験レッスン）の確認（任意）。Playwright が必要です。
//   python3 -m http.server 8765 &   （リポジトリ直下で）
//   node tests/e2e-tour.js            （E2E_ONLY=desktop,phone,narrow,sideways,tablet,words,flow,demos,map,existing,renewed,later,tips,samples で、その組だけ）
// 体験レッスンを、人と同じように「画面に出た指示のとおりに、押す・書く」だけで最初から最後まで行い、
// パソコン・スマートフォン（ふつう・幅の狭いもの・横にしたもの。画面のキーボードあり）・タブレットで確かめる。
//  - 大きな説明は、スマートフォンでは画面いっぱい。「やってみる」を押すと、説明は左の端に小さくたたまれる
//  - 小さな説明は、押す所（輪）・書いている行・「ここを押す」の札に重ならない。輪で囲んだ所を押し、出ている言葉を書くだけで進む
//  - できたら「できました！」と出て、何も押さなくても、大きな説明に戻る（次の手順の説明になる）
//  - 書く手順は、決めた言葉が書けたら進む。ちがう言葉では進まず、次の字を知らせる。前の文を消して書き直しても、
//    前の文の後ろに書いても、短い言葉でも、変換の途中でも、ひらがなでも、同じように進む（E2E_ONLY=flow）
//  - 大きな説明の間は、後ろのアプリを操作できない（inert）。小さな説明の間は、アプリをそのまま使える
//  - 「説明」を押すと大きな説明に戻り、「続ける」で、書いていた所に戻る。「お手本」は、キーボードを出さない
//  - 言い方が機器に合っている（スマートフォンで「クリック」「ドラッグ」と書かない など）。1文は100字まで・読点は3つまで
//  - 練習は「練習帳」の中で行い、自分の作品は変わらない。案内のやり直し（リセット）で作品と設定は消えない
//  - 練習帳を消すときは、確かめてからごみ箱へ移す（30日間は戻せる）
//  - はじめて開くと、1分で終わる最初の練習をすすめる。前の版を使っていた端末には、一度だけ「わかりやすくしました」と知らせる
//  - その場のヒント（js/tips.js）：その所を輪で囲み、画面の中・下の列の上に出す。文字を打っている間・レッスンの間は出さない（E2E_ONLY=tips）
// スマートフォンの画面のキーボードは tests/fake-keyboard.js でまねる（実機では確かめていない）。
const { chromium, devices } = require('playwright');
const fs = require('fs');
const path = require('path');
const KBD = fs.readFileSync(path.join(__dirname, 'fake-keyboard.js'), 'utf8');

const BASE = process.env.BASE_URL || 'http://127.0.0.1:8765/index.html';
function assert(cond, msg) {
  if (!cond) throw new Error('確認失敗: ' + msg);
  console.log('  ✓ ' + msg);
}
/** E2E_SHOTS=フォルダ を付けると、説明が出るたびに写真を残す（目で見て確かめるとき） */
async function shot(page, env, what) {
  if (!process.env.E2E_SHOTS || !env.name) return;
  env.shot = (env.shot || 0) + 1;
  await page.screenshot({ path: path.join(process.env.E2E_SHOTS, `${env.name}-${String(env.shot).padStart(3, '0')}-${what}.png`) });
}
const list = (a) => (a.length ? '（' + a.join('、') + '）' : '');

// その機器の案内に出てはいけない言い方：指で触る機器では、マウスやキーボードの言い方。マウスの機器では、指の言い方。
// 画面を切り替える列は、幅の狭い画面では下、パソコンとタブレットでは左にある
const badWords = (env) => (env.phone ? ['ホイール', 'Ctrl', 'クリック', 'ドラッグ', 'Esc', 'スペースキー'] : ['2本の指', '長押し', '指で']).concat(env.navLeft ? ['いちばん下の列'] : ['左の列']).concat(env.wide ? [] : ['右のパネル']);
const PTITLE = '練習帳（使い方の練習）';

/** 案内の文：1文は100字まで・読点（、）は3つまで（textlint-ja「sentence-length」「max-ten」の既定値） */
function longSentences(sel) {
  const out = [];
  document.querySelectorAll(sel).forEach((el) => {
    el.textContent.split(/(?<=[。！？])/).forEach((t) => {
      t = t.trim();
      if (t && (t.length > 100 || (t.match(/、/g) || []).length > 3)) out.push(t);
    });
  });
  return out;
}
const TEXTS = ['.tour-text > p', '.tour-text li', '.tour-ops li', '.tour-band-note p', '.tour-checks li', '.tour-word dd', '.tour-say', '.tour-hint', '.tour-away p'].map((x) => '.tour-layer ' + x).join(', ');

async function open(browser, ctxOpts, init) {
  const ctx = await browser.newContext(ctxOpts);
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
  await page.route(/wik(ipedia|tionary)\.org/, (r) => r.abort());
  for (const f of [].concat(init || [])) await page.addInitScript(f);
  return { ctx, page, errors };
}
/** はじめての「ようこそ」・その場のヒントを出さない（作品と設定の記録ではないので、テストの前に入れておく） */
const QUIET = () => { try { localStorage.setItem('tsuzuri.tourAutoStarted', 'true'); localStorage.setItem('tsuzuri.tutorialVer', '4'); localStorage.setItem('tsuzuri.tipsOff', 'true'); } catch (e) { /* なし */ } };
const ready = (page) => page.waitForFunction(() => window.Tsuzuri && Tsuzuri.App && Tsuzuri.App.route && !document.getElementById('boot'), null, { timeout: 20000 });

const state = (page) => page.evaluate(() => Tsuzuri.Tour.state());
/** 手順が出そろう（読み込み中・「できました」の途中でなくなる）まで待つ */
async function settled(page) {
  await page.waitForFunction(() => { const s = Tsuzuri.Tour.state(); return !s || !['loading', 'success', 'demo'].includes(s.kind); }, null, { timeout: 25000 });
  await page.waitForTimeout(300);
  return state(page);
}
/** 指で押す（スマートフォン）／クリックする（パソコン） */
async function press(env, loc) {
  // キーボードが出ていて、押す所（下の列など）がしまわれているときは、人と同じく先にキーボードをしまう
  if (env.kbd && !(await loc.first().isVisible())) await hideKeyboard(loc.page());
  if (env.phone) await loc.tap(); else await loc.click();
}
async function pressAt(page, env, x, y) {
  if (env.phone) await page.touchscreen.tap(x, y); else await page.mouse.click(x, y);
}
/** キーボードをしまう：案内の「キーボードをしまう」（なければ、本文の「完了」）を押す */
async function hideKeyboard(page) {
  await page.waitForTimeout(300);
  const away = page.locator('.tour-away-btn', { hasText: 'キーボードをしまう' });
  const done = page.locator('.kbd-close');
  if (await away.isVisible()) await away.tap();
  else if (await done.isVisible()) await done.tap();
  else if (await page.evaluate(() => document.documentElement.classList.contains('kbd-up'))) await page.evaluate(() => window.__kbd.close());
  else return;
  await page.waitForFunction(() => !document.documentElement.classList.contains('kbd-up'), null, { timeout: 5000 }).catch(() => {});
  await page.waitForTimeout(300);
}
const modalOf = (page, title) => page.locator('.modal-overlay').filter({ has: page.locator('.modal-header h2', { hasText: title }) }).last();
/** 大きな説明が出て、押せるようになるまで待つ */
const pageUp = (page, id, i) => page.waitForFunction(([x, k]) => {
  const s = Tsuzuri.Tour.state();
  return !!s && (!x || s.id === x) && (k == null || s.i === k) && s.mode === 'page' && ['ready', 'info', 'end'].includes(s.kind) && !document.querySelector('.tour-page.fresh');
}, [id || null, i == null ? null : i], { timeout: 25000 });
/** 「やってみる」を押して、小さな説明が出るまで待つ */
async function tryIt(page, env) {
  await press(env, page.locator('.tour-page .tour-try'));
  await page.waitForFunction(() => { const s = Tsuzuri.Tour.state(); return !s || s.mode === 'card' || s.kind === 'success'; }, null, { timeout: 15000 });
  await page.waitForTimeout(420); // 縮む動き（0.26秒）と、輪が動き終わるまで
}
/** 本文の中の文字を選ぶ（スマートフォンの長押しで選ぶのと同じ） */
const selectInBody = (page, word) => page.evaluate((w) => {
  const ta = document.querySelector('.editor-input');
  const i = ta.value.indexOf(w);
  ta.focus();
  ta.setSelectionRange(i, i + w.length);
  ta.dispatchEvent(new Event('select', { bubbles: true }));
  return i;
}, word);
const caretToEnd = (page) => page.evaluate(() => { const ta = document.querySelector('.editor-input'); ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length); });
const bodyText = (page) => page.evaluate(() => { const t = document.querySelector('.editor-input'); return t ? t.value : null; });

// ───── 画面に出ている案内を読む（人が見るのと同じ物だけ） ─────
const guide = (page) => page.evaluate(() => {
  const s = Tsuzuri.Tour.state();
  const el = (x) => { const e = document.querySelector(x); return e && !e.hidden && e.getClientRects().length ? e : null; };
  const R = (e) => { if (!e) return null; const r = e.getBoundingClientRect(); return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, w: r.width, h: r.height }; };
  const ov = (a, b) => (!a || !b ? 0 : Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top)));
  const vv = window.visualViewport;
  const band = { top: vv ? vv.offsetTop : 0, bottom: vv ? vv.offsetTop + vv.height : innerHeight };
  const card = el('.tour-card'); const ring = el('.tour-ring'); const badge = el('.tour-badge');
  const c = R(card); const r = R(ring); const b = R(badge);
  const nav = el('#sidebar'); const nr = R(nav);
  const navBottom = !!nr && nr.w >= innerWidth * 0.8;
  if (navBottom && nr.top < band.bottom) band.floor = nr.top; else band.floor = band.bottom;
  // 左の端：画面を切り替える列や、地図の道具の列が左にあるときは、その右
  let edge = 0;
  [nav, el('.map-tools')].forEach((e) => { const x = R(e); if (x && x.h > innerHeight * 0.6 && x.w < innerWidth * 0.4 && x.left < edge + 20) edge = x.right; });
  const a = document.activeElement;
  const typing = !!a && (a.tagName === 'TEXTAREA' || (a.tagName === 'INPUT' && !/^(checkbox|radio|range|color|button|file)$/.test(a.type))) && !a.closest('.tour-layer');
  const kbd = window.__kbd ? window.__kbd.isOpen() : false;
  // 書いている行：小さな欄なら欄、本文のような大きな欄ならカーソルのある行
  let line = null;
  if (typing && (kbd || !matchMedia('(pointer: coarse)').matches)) {
    const f = R(a);
    if (f.h < (band.bottom - band.top) * 0.4) line = f;
    else {
      const k = window.__kbd ? window.__kbd.caret() : null;
      const cr = a.classList.contains('editor-input') && Tsuzuri.Views.write.caretRect ? Tsuzuri.Views.write.caretRect() : null;
      if (k) line = { left: f.left, right: f.right, top: k.top, bottom: k.bottom }; else if (cr) line = { left: f.left, right: f.right, top: cr.top, bottom: cr.bottom };
    }
  }
  // 書く欄の名前（「年齢」など）
  const fl = typing && line ? a.closest('.field') : null;
  const name = fl ? R(fl.querySelector('.field-label')) : null;
  const btns = card ? Array.from(card.querySelectorAll('.btn')).map((x) => { const q = x.getBoundingClientRect(); return Math.round(Math.min(q.width, q.height)); }) : [];
  const big = r ? r.w * r.h > innerWidth * (band.bottom - band.top) * 0.2 : false;
  return {
    s, card: c, ring: r, badge: b, big, band, edge, line, typing, kbd,
    vw: innerWidth, vh: innerHeight,
    strip: !!card && card.classList.contains('strip'),
    say: card ? (card.querySelector('.tour-say') || {}).textContent || '' : '',
    cells: card ? Array.from(card.querySelectorAll('.tour-ch')).map((x) => x.textContent).join('') : '',
    on: card ? card.querySelectorAll('.tour-ch.on').length : 0,
    next: card ? (card.querySelector('.tour-ch.next') || {}).textContent || '' : '',
    hint: card ? (card.querySelector('.tour-hint') || {}).textContent || '' : '',
    away: card ? (card.querySelector('.tour-away') || {}).textContent || '' : '',
    label: badge ? badge.textContent : '',
    look: !!el('.tour-card .tour-look'),
    btnMin: btns.length ? Math.min(...btns) : 99,
    overRing: r && c && !big ? ov(r, c) / Math.max(1, r.w * r.h) : 0,
    overLine: line && c ? Math.min(line.bottom, c.bottom) - Math.max(line.top, c.top) > 1 && Math.min(line.right, c.right) - Math.max(line.left, c.left) > 1 : false,
    overName: name && c ? ov(name, c) / Math.max(1, name.w * name.h) : 0,
    overBadge: ov(b, c) > 4,
    inert: !!(document.getElementById('app') || {}).inert,
    text: card ? card.textContent : '',
  };
});

// ───── 大きな説明・小さな説明を調べる ─────
/** 大きな説明：スマートフォンでは画面いっぱい。ボタンはいつも見えている。後ろのアプリは操作できない */
async function checkPage(page, env, s) {
  const m = await page.evaluate((sel) => {
    const pg = document.querySelector('.tour-page');
    const R = (e) => { const r = e.getBoundingClientRect(); return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, w: r.width, h: r.height }; };
    const p = R(pg);
    const body = pg.querySelector('.tour-page-body');
    const vis = (e) => e && e.getClientRects().length;
    const btns = Array.from(pg.querySelectorAll('.tour-page-foot .btn, .tour-close')).filter(vis).map((b) => ({ t: b.textContent.trim() || b.title, r: R(b) }));
    const main = pg.querySelector('.tour-main');
    const pic = pg.querySelector('.tour-pic');
    const pr = vis(pic) ? R(pic) : null;
    // やることのボタンの絵・書く言葉が、図に重なっていないか
    const hit = pr ? Array.from(pg.querySelectorAll('.tour-ops .tour-chip, .tour-ops .tour-w')).filter((x) => { const r = R(x); return Math.min(r.right, pr.right) - Math.max(r.left, pr.left) > 1 && Math.min(r.bottom, pr.bottom) - Math.max(r.top, pr.top) > 1; }).map((x) => x.textContent) : [];
    const ringIn = pic && pic.querySelector('.tp-ring') ? (() => { const a = R(pic.querySelector('.tp-ring')); const b = R(pic.querySelector('svg')); return a.left >= b.left - 2 && a.top >= b.top - 2 && a.right <= b.right + 2 && a.bottom <= b.bottom + 2; })() : null;
    return {
      p, vw: innerWidth, vh: innerHeight, btns, hit, ringIn, main: main ? { t: main.textContent.trim(), r: R(main), off: main.disabled } : null,
      sideways: body.scrollWidth - body.clientWidth, tall: body.scrollHeight - body.clientHeight, top: body.scrollTop, more: pg.classList.contains('more'),
      inert: !!document.getElementById('app').inert, focus: pg.contains(document.activeElement), modal: pg.getAttribute('aria-modal'), role: pg.getAttribute('role'),
      cardHidden: !document.querySelector('.tour-card').getClientRects().length, ringHidden: !document.querySelector('.tour-ring').getClientRects().length,
      title: (pg.querySelector('.tour-title') || {}).textContent || '', text: pg.textContent, ops: pg.querySelectorAll('.tour-ops > li').length,
      kbd: window.__kbd ? window.__kbd.isOpen() : false, steps: pg.querySelectorAll('.tour-steps > li').length,
      split: Array.from(pg.querySelectorAll('.tour-steps > li')).filter((li) => li.childNodes.length !== 1).length,
    };
  }, TEXTS);
  const bad = (t) => env.layout.push(`${env.where} 大きな説明：${t}`);
  const { p } = m;
  if (p.left < -1 || p.top < -1 || p.right > m.vw + 1 || p.bottom > m.vh + 1) bad('画面からはみ出す');
  if ((m.vw < 640 || m.vh <= 460) && (p.left > 1 || p.top > 1 || p.right < m.vw - 1 || p.bottom < m.vh - 1)) bad(`画面いっぱいでない（${Math.round(p.w)}×${Math.round(p.h)}／${m.vw}×${m.vh}）`);
  if (m.vw >= 640 && Math.abs((p.left + p.right) / 2 - m.vw / 2) > 2) bad('真ん中にない');
  if (!m.main || m.main.off) bad('次に押すボタンが押せない');
  for (const b of m.btns) {
    if (b.r.bottom > m.vh + 1 || b.r.top < -1 || b.r.right > m.vw + 1 || b.r.left < -1) bad(`「${b.t}」が画面の外`);
    if (env.phone && Math.min(b.r.w, b.r.h) < 43.5) bad(`「${b.t}」が小さい（${Math.round(b.r.w)}×${Math.round(b.r.h)}）`);
  }
  if (m.sideways > 1) bad(`横にはみ出す（${m.sideways}px）`);
  if (m.tall > 12 && m.top < 2 && !m.more) bad('続きがあるのに、続きがある印が出ない');
  if (m.hit.length) bad(`図が、やることのボタンの絵に重なる（${m.hit.join('・')}）`);
  if (m.ringIn === false) bad('図の印が、図の外に出る');
  if (m.split) bad('番号つきの手順の文が、ボタンの絵で別々の列に分かれる');
  if (!m.inert) bad('後ろのアプリが操作できてしまう');
  if (!m.focus) bad('フォーカスが、大きな説明の中にない');
  if (m.modal !== 'true' || m.role !== 'dialog') bad('読み上げに、ダイアログとして伝わらない');
  if (!m.cardHidden || !m.ringHidden) bad('小さな説明や輪が、いっしょに出ている');
  if (m.kbd) bad('キーボードが出たまま');
  if (s.kind === 'ready' && s.ops && !m.ops) bad('「やること」がない');
  if (m.ops) env.withOps = (env.withOps || 0) + 1;
  for (const w of badWords(env)) if (m.text.includes(w)) env.words.push(`${env.where}「${w}」`);
  for (const t of await page.evaluate(longSentences, TEXTS)) env.style.add(`${env.where}「${t.slice(0, 30)}…」（${t.length}字・読点${(t.match(/、/g) || []).length}）`);
  env.pages = (env.pages || 0) + 1;
  await shot(page, env, 'page');
  return m;
}
/** 小さな説明：左の端に小さく置き、押す所・書いている行・札を隠さない。アプリは、そのまま使える */
async function checkCard(page, env, what) {
  await page.waitForTimeout(120); // キーボードの出入りや字を打った直後は、次の描画（0.03秒ほど）で場所が決まる。速い機械でも、決まってから見る
  const g = await guide(page);
  if (!g.s || !g.card) { env.layout.push(`${env.where}${what || ''} 小さな説明が出ていない`); return g; }
  const bad = (t) => env.layout.push(`${env.where}${g.s.op >= 0 ? ' ' + (g.s.op + 1) + 'つ目' : ''}${what || ''}：${t}`);
  const { card: c, band } = g;
  if (c.left < -1 || c.right > g.vw + 1 || c.top < band.top - 1 || c.bottom > band.floor + 1) bad(`小さな説明が、見えている所の外（${Math.round(c.left)},${Math.round(c.top)}〜${Math.round(c.right)},${Math.round(c.bottom)}、見えている所 ${Math.round(band.top)}〜${Math.round(band.floor)}）`);
  if (Math.abs(c.left - (g.strip && g.vw < 640 ? 0 : g.edge) - 8) <= 3) env.left = (env.left || 0) + 1; else env.right = (env.right || []).concat(`${env.where} ${g.s.op + 1}つ目`);
  if (g.overRing > 0.02) bad(`小さな説明が、押す所（輪）を${Math.round(g.overRing * 100)}%隠す`);
  if (g.overLine) bad(`小さな説明が、書いている行を隠す（説明 ${Math.round(c.top)}〜${Math.round(c.bottom)}、行 ${Math.round(g.line.top)}〜${Math.round(g.line.bottom)}）`);
  if (g.overName > 0.02) bad(`小さな説明が、書く欄の名前を${Math.round(g.overName * 100)}%隠す`);
  if (g.overBadge) bad('小さな説明と「' + g.label + '」の札が重なる');
  if (g.badge && (g.badge.left < -1 || g.badge.right > g.vw + 1 || g.badge.top < band.top - 1 || g.badge.bottom > band.bottom + 1)) bad('札が画面の外');
  if (g.strip) {
    env.strips = (env.strips || 0) + 1;
    if (c.h > 108) bad(`キーボードの上の帯が高い（${Math.round(c.h)}px）`);
  } else {
    // 小さな説明は、画面の一部だけ（スマートフォンでも、広さは3分の1まで）
    const part = (c.w * c.h) / (g.vw * (band.floor - band.top));
    env.maxPart = Math.max(env.maxPart || 0, part);
    if (part > 0.34) bad(`小さな説明が大きい（画面の${Math.round(part * 100)}%）`);
    if (c.w > Math.max(270, g.vw * 0.67)) bad(`小さな説明の幅が広い（${Math.round(c.w)}px）`);
  }
  if (env.phone && g.btnMin < 43.5) bad(`小さな説明のボタンが小さい（${g.btnMin}px）`);
  if (g.inert) bad('アプリを操作できない');
  for (const w of badWords(env)) if ((g.text + g.label).includes(w)) env.words.push(`${env.where}「${w}」`);
  for (const t of await page.evaluate(longSentences, TEXTS)) env.style.add(`${env.where} 小さな説明「${t.slice(0, 30)}…」`);
  env.cards = (env.cards || 0) + 1;
  await shot(page, env, 'card');
  return g;
}

/** 輪の中の、押せる所（輪が大きいときは、小さな説明や札に隠れていない所）を押す */
async function pressRing(page, env, g) {
  const pt = await page.evaluate(([r, big]) => {
    const hitOk = (x, y) => { const t = document.elementFromPoint(x, y); return !!t && !t.closest('.tour-layer'); };
    const vv = window.visualViewport;
    const top = Math.max(r.top, vv ? vv.offsetTop : 0); const bottom = Math.min(r.bottom, vv ? vv.offsetTop + vv.height : innerHeight);
    const cx = (Math.max(0, r.left) + Math.min(innerWidth, r.right)) / 2; const cy = (top + bottom) / 2;
    if (!big) return { x: cx, y: cy, ok: hitOk(cx, cy) };
    // 本文を書く所・地図：書き始める上の方・真ん中のあたりから、隠れていない所をさがす
    const map = document.querySelector('.map-stage .map-canvas');
    for (const fy of map ? [0.45, 0.35, 0.55, 0.25, 0.65, 0.2, 0.75] : [0.12, 0.2, 0.3, 0.45, 0.6]) {
      for (const fx of [0.5, 0.42, 0.58, 0.34, 0.66]) {
        const x = r.left + (r.right - r.left) * fx; const y = r.top + (r.bottom - r.top) * fy;
        if (y > top + 4 && y < bottom - 4 && hitOk(x, y) && (!map || document.elementFromPoint(x, y) === map)) return { x, y, ok: true };
      }
    }
    return { x: cx, y: cy, ok: false };
  }, [g.ring, g.big]);
  if (!pt.ok) env.layout.push(`${env.where} ${g.s.op + 1}つ目：輪の真ん中が、案内に隠れて押せない`);
  await pressAt(page, env, pt.x, pt.y);
}

/** 画面に出た指示のとおりに、操作を1つする（人がするのと同じ。テストには、手順ごとのやり方を書かない） */
async function followGuide(page, env) {
  let g = await guide(page);
  // 押す所が送られて見えないときは、少し待つと、見える所に戻る
  for (let k = 0; k < 20 && !(g.away || g.look || g.ring || (g.cells && g.typing)); k++) { await page.waitForTimeout(200); g = await guide(page); if (g.ring) await page.waitForTimeout(300); }
  const at = `${env.where} ${g.s.op + 1}つ目「${g.say}」`;
  if (g.away) { env.aways = (env.aways || []).concat(`${env.where}：${g.away}`); await press(env, page.locator('.tour-away-btn')); return 'away'; }
  if (g.look) { await press(env, page.locator('.tour-card .tour-look')); return 'look'; }
  if (g.cells) {
    // 書く手順：出ている言葉を書く。まだ欄に入っていなければ（スマートフォンでは、キーボードが出ていなければ）、輪の所を押してから
    if (!g.typing || (env.kbd && !g.kbd)) {
      if (!g.ring) throw new Error(`${at}：書く所が分からない（輪も、書いている欄もない）`);
      if (g.label !== 'ここに書く') env.labels.push(`${at}の札が「${g.label}」`);
      await pressRing(page, env, g);
      await page.waitForTimeout(450);
      await checkCard(page, env, ' 書く前');
    }
    const st = await page.evaluate(() => {
      const a = document.activeElement;
      if (!a || !('value' in a)) return null;
      const body = a.classList.contains('editor-input');
      const inBrackets = body && a.value[a.selectionStart - 1] === '「' && a.value[a.selectionStart] === '」';
      // 名前の欄などに、はじめの名前が入っていれば、選んでから書く（人が全部を選んで書き直すのと同じ）
      if (!body && a.value) a.select();
      return { body, inBrackets };
    });
    if (!st) throw new Error(`${at}：書く欄に入れない`);
    let word = g.cells;
    if (st.inBrackets) word = word.replace(/^「|」$/g, '');
    env.typed = (env.typed || []).concat(g.cells);
    const half = Math.ceil(Array.from(word).length / 2);
    await page.keyboard.type(Array.from(word).slice(0, half).join(''), { delay: 30 });
    await page.waitForTimeout(260);
    // 途中：書けた字に色が付き、書いている行を隠さない（スマートフォンでは、キーボードのすぐ上の低い帯）
    const m = await guide(page);
    if (m.s && m.s.kind === 'doing' && m.s.op === g.s.op) {
      await checkCard(page, env, ` 「${g.cells}」を書いている間`);
      if (!m.on) env.cells.push(`${at}：書けた字に色が付かない`);
      if (env.kbd && !m.kbd) env.layout.push(`${at}：書いている間に、キーボードがしまわれた`);
      if (env.kbd && (m.vw < 640 || Math.min(m.band.bottom, m.vh) - m.band.top < 330)) {
        if (!m.strip) env.layout.push(`${at}：書いている間、低い帯になっていない`);
        else if (Math.min(m.band.bottom, m.vh) - m.card.bottom > 60 && !m.moved) env.high = (env.high || 0) + 1;
      }
    }
    await page.keyboard.type(Array.from(word).slice(half).join(''), { delay: 30 });
    return 'type';
  }
  if (!g.ring) throw new Error(`${at}：押す所の輪が出ていない`);
  if (/長押し/.test(g.label)) {
    const w = (g.say.match(/「([^」]+)」/) || [])[1];
    await selectInBody(page, w);
    const box = await page.evaluate((x) => { const V = Tsuzuri.Views.write; const i = document.querySelector('.editor-input').value.indexOf(x); return V.rangeRect(i, i + x.length); }, w);
    if (!box || box.left < g.ring.left || box.right > g.ring.right || box.top < g.ring.top - 1 || box.bottom > g.ring.bottom + 1) env.labels.push(`${at}：輪が「${w}」を囲んでいない`);
    return 'select';
  }
  if (/ドラッグ/.test(g.label)) {
    // 輪の中の字を、左から右へ、本当にドラッグして選ぶ
    const y = (g.ring.top + g.ring.bottom) / 2;
    await page.mouse.move(g.ring.left + 5, y); await page.mouse.down();
    await page.mouse.move((g.ring.left + g.ring.right) / 2, y, { steps: 4 }); await page.mouse.move(g.ring.right - 5, y, { steps: 4 }); await page.mouse.up();
    return 'select';
  }
  if (g.label !== 'ここを押す') env.labels.push(`${at}の札が「${g.label}」`);
  await pressRing(page, env, g);
  return 'press';
}

/** 腕だめし（案内なし）：覚えた操作を、自分で順にする */
async function challenge(page, env) {
  const num = async () => { await page.waitForTimeout(500); const g = await guide(page); return { sum: ((g.text.match(/\d+ \/ \d+/) || [])[0] || ''), g }; };
  const first = await num();
  env.check0 = first.sum;
  await checkCard(page, env);
  await press(env, page.locator('.nav-item[data-route="write"]'));
  await page.waitForSelector('.editor-input');
  if (!(await page.locator('[title="新しい話を追加"]').isVisible())) await press(env, page.locator('[title="話の一覧を表示/隠す"]'));
  await press(env, page.locator('[title="新しい話を追加"]'));
  await page.waitForTimeout(400);
  await press(env, page.locator('.chapter-title-input'));
  await page.locator('.chapter-title-input').selectText();
  await page.keyboard.type('帰り道');
  await checkCard(page, env, ' 腕だめしで書いている間');
  await press(env, page.locator('.editor-input'));
  await page.keyboard.type('星がよく見えた。');
  await selectInBody(page, '星');
  await press(env, page.locator('[title^="傍点"]:visible').first());
  await press(env, page.locator('.nav-item[data-route="lore"]'));
  await press(env, page.locator('.lore-tab', { hasText: '場所' }));
  await press(env, page.locator('.lore-list-pane .btn', { hasText: '追加' }));
  env.check3 = (await num()).sum;
  if (env.kbd) await hideKeyboard(page);
  // 小さな説明を押すと、大きな説明に、できたものの印が付いた一覧が出る。「続ける」で戻る
  await press(env, page.locator('.tour-card .tour-check-sum'));
  await page.waitForFunction(() => Tsuzuri.Tour.state().mode === 'page');
  await page.waitForTimeout(350);
  env.checkMarks = await page.locator('.tour-page .tour-checks li.ok').count();
  await press(env, page.locator('.tour-page .tour-try'));
  await page.waitForFunction(() => Tsuzuri.Tour.state().mode === 'card');
  await press(env, page.locator('.nav-item[data-route="ideas"]'));
  await press(env, page.locator('.quick-add textarea'));
  await page.keyboard.type('帰り道に流れ星');
  await press(env, page.locator('.quick-add .btn', { hasText: 'メモする' }));
}

/** 1つのレッスンを、画面の指示だけを見て、最後まで行う */
async function runLesson(page, env, id) {
  const done = [];
  let last = '';
  let same = 0;
  for (let guard = 0; guard < 120; guard++) {
    const s = await settled(page);
    if (!s) throw new Error(`「${id}」の途中で案内が閉じた`);
    if (s.id !== id) throw new Error(`ちがうレッスン（${s.id}）になった`);
    env.where = s.kind === 'end' ? `${id} 終わり` : `${id} ${s.i + 1}/${s.n}「${s.title}」`;
    if (s.mode === 'page') {
      await pageUp(page, id);
      await checkPage(page, env, s);
      const pre = env.before && env.before[`${id}:${s.i}`];
      if (pre) { delete env.before[`${id}:${s.i}`]; await pre(page, env, s); }
      if (s.kind === 'end') return done;
      if (s.kind === 'info') { await press(env, page.locator('.tour-page .tour-next')); await page.waitForFunction((i) => { const t = Tsuzuri.Tour.state(); return !t || t.i !== i || t.kind === 'end'; }, s.i, { timeout: 5000 }); continue; }
      await tryIt(page, env);
      if (s.title === '案内なしで、やってみよう') {
        await challenge(page, env);
        await page.waitForFunction(() => { const t = Tsuzuri.Tour.state(); return t && t.kind === 'end'; }, null, { timeout: 8000 });
        done.push(s.title);
      }
      continue;
    }
    const key = `${s.i}:${s.op}`;
    same = key === last ? same + 1 : 0;
    last = key;
    if (same > 3) throw new Error(`${env.where} ${s.op + 1}つ目「${s.say}」から進まない`);
    if (s.kind !== 'doing') { await page.waitForTimeout(300); continue; }
    await checkCard(page, env);
    const mid = env.during && env.during[`${id}:${s.i}:${s.op}`];
    if (mid) { delete env.during[`${id}:${s.i}:${s.op}`]; await mid(page, env, s); }
    const hint0 = (await guide(page)).hint;
    if (hint0) env.nudges = (env.nudges || []).concat(hint0);
    const how = await followGuide(page, env);
    if (how !== 'away') env.ops = (env.ops || 0) + 1;
    try {
      // 次の操作に進むか、助言が出る（地名の文字が重なっていて、もう一度押す とき など）
      await page.waitForFunction(([i, op, w, h0]) => {
        const t = Tsuzuri.Tour.state(); const hh = document.querySelector('.tour-card .tour-hint');
        return !t || t.i !== i || t.op !== op || t.kind !== 'doing' || (w && !document.querySelector('.tour-away')) || (!!hh && hh.textContent !== h0);
      }, [s.i, s.op, how === 'away', hint0], { timeout: 9000 });
      const h1 = (await guide(page)).hint;
      if (h1 && h1 !== hint0) env.nudges = (env.nudges || []).concat(h1);
    } catch (e) {
      const g = await guide(page).catch(() => ({}));
      const why = JSON.stringify({ how, say: g.say, cells: g.cells, on: g.on, hint: g.hint, away: g.away, label: g.label, route: await page.evaluate(() => Tsuzuri.App.route), body: await bodyText(page), focus: await page.evaluate(() => { const a = document.activeElement; return a && (a.className || a.tagName); }) });
      await shot(page, env, `fail-${id}-${s.i + 1}-${s.op + 1}`).catch(() => {});
      throw new Error(`${env.where} ${s.op + 1}つ目：指示のとおりにしても、進まない ${why}`);
    }
    // できたら「できました！」。何も押さなくても、大きな説明に戻る
    const t = await state(page);
    if (t && (t.kind === 'success' || t.i !== s.i || t.kind === 'end')) {
      const t0 = Date.now();
      if (t.kind === 'success') {
        await shot(page, env, 'done');
        // ダイアログが閉じて本文に戻ると、次のコマで置き直す（置き直す前の1コマは、目には見えない）。こんでいる機械では1コマが長くなるので、置き直すまで 0.6 秒まで待つ
        let card = null; const look = () => page.evaluate(() => { const c = document.querySelector('.tour-card'); const r = c.getBoundingClientRect(); const a = window.__kbd ? window.__kbd.caret() : null; return { text: c.textContent, ok: c.classList.contains('tour-success'), over: !!a && window.__kbd.isOpen() && Math.min(a.bottom, r.bottom) - Math.max(a.top, r.top) > 1 }; }).catch(() => null);
        for (let k = 0; k < 8; k++) { await page.waitForTimeout(80); card = await look(); if (!card || !card.over) break; }
        if (card && card.ok && !/できました/.test(card.text)) env.layout.push(`${env.where}：小さな説明に「できました！」が出ない`);
        if (card && card.ok && card.over) env.layout.push(`${env.where}：「できました！」が、書いた行を隠す`);
      }
      await page.waitForFunction(() => { const x = Tsuzuri.Tour.state(); return x && x.mode === 'page' && x.kind !== 'success'; }, null, { timeout: 8000 });
      env.backMs = (env.backMs || []).concat(Date.now() - t0);
      const band = await page.evaluate(() => { const b = document.querySelector('.tour-page .tour-band'); return b && b.getClientRects().length ? b.textContent : ''; });
      if (!/できました/.test(band)) env.layout.push(`${env.where}：大きな説明に戻ったとき、「できました！」がない`);
      done.push(s.title);
    }
  }
  throw new Error(`「${id}」が終わらない`);
}

/** 画面を切り替える列が、左にあるか（パソコン・タブレットと、横にしたスマートフォン。js/shape.js の navBottom の逆） */
const navLeftOf = (v) => v.width >= 760 || (v.width >= 560 && v.height <= 500);
const newEnv = (name, phone, kbd, wide, view) => ({ name, phone, kbd, wide, navLeft: view ? navLeftOf(view) : wide, layout: [], words: [], labels: [], cells: [], style: new Set(), where: '' });

/** 大きな説明が、画面いっぱいに出る大きさか（スマートフォン。横にしたときも） */
const fullScreen = (page) => { const v = page.viewportSize(); return v.width < 640 || v.height <= 460; };

/** 地図のレッスン：置いた素材の上に、地名の文字を重ねて置く（文字が上にあるときの助言と、文字の下の素材を選べることを確かめる） */
async function overlapLabel(page, env) {
  const c = await page.evaluate((old) => {
    const V = Tsuzuri.Views.map; const s = V.current().stamps.find((x) => !old.includes(x.id)); const r = V.stampRect(s.id);
    return { x: (r.left + r.right) / 2, y: (r.top + r.bottom) / 2, w: Math.max(r.width, r.height) };
  }, env.stampIds);
  env.stampPx = Math.round(c.w);
  // 「選択」の道具を指している間も、このあと押す素材を、小さな説明で隠していない
  env.stampSeen = await page.evaluate(([x, y]) => { const t = document.elementFromPoint(x, y); return !!t && !!t.closest('.map-stage'); }, [c.x, c.y]);
  await press(env, page.locator('.map-tool[data-tool="label"]'));
  await pressAt(page, env, c.x, c.y);
  await page.waitForTimeout(500);
  if (env.phone) await page.evaluate(() => { const a = document.activeElement; if (a) a.blur(); if (window.__kbd) window.__kbd.close(); }); // 文字の欄から指を離した（キーボードを閉じた）
  await page.waitForTimeout(500);
  env.labelOver = true;
}

/** 練習帳で、全部のレッスンを、画面の指示だけを見て、最初から最後まで行う */
async function fullRun(browser, name, label, ctxOpts, opts) {
  console.log(label);
  const t0 = Date.now();
  const kbd = !!(opts && opts.kbd);
  const { ctx, page, errors } = await open(browser, ctxOpts, kbd ? KBD : null);
  const env = newEnv(name, !!ctxOpts.hasTouch, kbd, ctxOpts.viewport.width >= 760, ctxOpts.viewport);
  const only = (opts && opts.lessons) || (process.env.E2E_LESSONS || '').split(',').filter(Boolean); // 一部のレッスンだけを流すとき（横向き・直している途中）
  await page.goto(BASE);
  // はじめて開くと「ようこそ」。練習帳は、始めるまで作らない
  await page.waitForSelector('.tour-welcome-pop .tour-title', { timeout: 15000 });
  await page.waitForTimeout(300);
  const w = await page.evaluate(() => {
    const pg = document.querySelector('.tour-welcome-pop'); const r = pg.getBoundingClientRect();
    const body = pg.querySelector('.tour-page-body');
    const seen = (e) => { const x = e.getBoundingClientRect(); return x.top >= -1 && x.bottom <= innerHeight + 1 && x.left >= -1 && x.right <= innerWidth + 1; };
    return {
      text: pg.textContent, title: pg.querySelector('.tour-title').textContent, full: (innerWidth >= 640 && innerHeight > 460) || (r.left <= 1 && r.top <= 1 && r.right >= innerWidth - 1 && r.bottom >= innerHeight - 1),
      go: seen(pg.querySelector('.tour-main')), goText: pg.querySelector('.tour-main').textContent, btns: Array.from(pg.querySelectorAll('.btn')).map((b) => Math.round(b.getBoundingClientRect().height)),
      steps: pg.querySelectorAll('.tour-steps > li').length, legend: pg.querySelectorAll('.tour-legend > li').length, top: body.scrollTop, sideways: body.scrollWidth - body.clientWidth,
      inert: document.getElementById('app').inert, focus: pg.contains(document.activeElement),
    };
  });
  assert(/ようこそ/.test(w.title) && /練習帳/.test(w.text) && w.goText.includes('1分で試す') && (await page.evaluate(async () => (await Tsuzuri.Store.listProjects()).length)) === 0,
    'はじめて開くと「ようこそ」が出て、1分の練習をすすめる（練習帳は、始めるまで作らない）');
  assert(!/文を1つ書く画面|添削で直してみよう|地図を描こう/.test(w.text) && w.steps === 3 && w.legend === 5 && /この1分でやること/.test(w.text) && /案内の見方/.test(w.text),
    '「ようこそ」には、この1分でやること（3つ）と、案内の見方（大きな説明・小さな説明・できたとき・困ったとき・やめ方）だけを書く。レッスンの一覧は並べない');
  assert(w.full && w.go && w.top === 0 && w.sideways <= 1 && w.inert && w.focus && (!env.phone || w.btns.every((x) => x >= 44)),
    `「ようこそ」は${fullScreen(page) ? '画面いっぱいに' : '真ん中に'}出て、「1分で試す」がいつも見えている（ボタンの高さ ${w.btns.join('・')}px）`);
  for (const x of badWords(env)) if (w.text.includes(x)) env.words.push(`ようこそ「${x}」`);
  for (const t of await page.evaluate(longSentences, '.tour-welcome-pop p, .tour-welcome-pop li')) env.style.add(`ようこそ「${t.slice(0, 30)}…」`);
  await press(env, page.locator('.tour-welcome-pop .tour-main'));
  await pageUp(page, 'first', 0);
  assert(await page.evaluate((t) => Tsuzuri.App.project.title === t && Tsuzuri.Tour.isPractice(Tsuzuri.App.project) && Tsuzuri.Tour.state().n === 3, PTITLE), '「1分で試す」で練習帳が開き、3つの手順の短い練習が始まる');

  const order = await page.evaluate(() => Tsuzuri.Tour.orderNow());
  const titles = await page.evaluate(() => Object.fromEntries(Tsuzuri.Tour.orderNow().map((k) => [k, Tsuzuri.Tour.LESSONS[k].title])));
  env.before = { 'map:1': async (pg, e) => { e.stampIds = await pg.evaluate(() => Tsuzuri.Views.map.current().stamps.map((x) => x.id)); } }; // 素材を置く前からある物
  env.during = { 'map:2:0': overlapLabel };
  if (!env.phone) {
    // ちがう画面へ行くと、戻るボタンを出す（押すと戻れる。followGuide が、出たボタンを押す）
    env.during['first:1:0'] = async (pg, e) => {
      await press(e, pg.locator('.nav-item[data-route="ideas"]'));
      await pg.waitForSelector('.tour-card .tour-away', { timeout: 5000 });
      e.awayRing = await pg.evaluate(() => !!document.querySelector('.tour-ring').getClientRects().length);
    };
  }

  // 1分の練習
  const t1first = Date.now();
  const didFirst = await runLesson(page, env, 'first');
  const firstEnd = await page.evaluate(() => {
    const p = document.querySelector('.tour-page.tour-end');
    return { recap: p.querySelectorAll('.tour-recap li').length, btns: Array.from(p.querySelectorAll('.tour-page-foot .btn')).map((b) => b.textContent.trim()), text: p.textContent, done: Tsuzuri.Tour.done().includes('first') };
  });
  assert(didFirst.length === 3 && firstEnd.done && firstEnd.recap === 3, `1分の練習：3つの手順が、画面の指示のとおりにするだけで「できました」になり、覚えたこと3つが並ぶ（${((Date.now() - t1first) / 1000).toFixed(0)}秒）`);
  assert(firstEnd.btns.includes('自分の作品を書く') && firstEnd.btns.includes('全部を順番に見る') && firstEnd.btns.some((b) => /^簡単に/.test(b)) && firstEnd.btns.includes('ほかのレッスンを見る') && firstEnd.btns.includes('閉じる') && !firstEnd.btns.some((b) => /^次：/.test(b)) && /これで書き始められます/.test(firstEnd.text),
    '1分の練習の終わりは「これで書き始められます」。続けてレッスンを押しつけず、「自分の作品を書く」「全部を順番に見る」「簡単に（迷ったらこちら）」「ほかのレッスンを見る」「閉じる」から選べる');
  // 「ほかのレッスンを見る」→ 使い方の一覧 → くわしいレッスン
  await press(env, page.locator('.tour-end .tour-more'));
  const menu1 = modalOf(page, '使い方');
  await menu1.waitFor();
  const mm = await menu1.evaluate((el) => ({ firstDone: !!el.querySelector('.tour-first .tour-item.done'), next: (el.querySelector('.tour-item.next strong') || {}).textContent || '', tips: !!el.querySelector('.tips-toggle') && el.querySelector('.tips-toggle').checked, reset: !!el.querySelector('.tips-reset') }));
  assert(mm.firstDone && mm.next.startsWith(titles.basics) && mm.tips && mm.reset, '使い方の一覧：いちばん上に1分の練習（終えた印）、その下に「その場のヒント」の切り替え、くわしいレッスンは「次はこれ」から');
  let open1 = true;
  for (let k = 0; k < order.length; k++) {
    const id = order[k];
    if (only.length && !only.includes(id)) continue;
    if (open1) await press(env, menu1.locator('.tour-item', { hasText: titles[id] }).first());
    else if (only.length) await page.evaluate((x) => Tsuzuri.Tour.start(x), id);
    else {
      // 終わったレッスンの「次：〜」で、次のレッスンへ
      const nextBtn = page.locator('.tour-page.tour-end .tour-next', { hasText: `次：${titles[id]}` });
      assert(await nextBtn.count() === 1, `レッスンの終わりに、できるようになったことが並び、「次：${titles[id]}」で進める`);
      await press(env, nextBtn);
    }
    open1 = false;
    await pageUp(page, id, 0);
    const t1 = Date.now();
    const did = await runLesson(page, env, id);
    const recap = await page.locator('.tour-page.tour-end .tour-recap li').count();
    assert(recap > 0 && (await page.evaluate((x) => Tsuzuri.Tour.done().includes(x), id)), `「${titles[id]}」：${did.length}つの手順が、画面の指示のとおりにするだけで「できました」になった（${((Date.now() - t1) / 1000).toFixed(0)}秒）`);
  }

  // どの手順でも守ること
  assert(!env.layout.length, `大きな説明（${env.pages}回）は、${fullScreen(page) ? '画面いっぱい' : '真ん中'}に出て、後ろを操作できない。小さな説明（${env.cards}回）は、画面の中に小さく（広さの${Math.round((env.maxPart || 0) * 100)}%まで）出て、押す所・書いている行・札を隠さない` + (env.phone ? '。ボタンは44px以上' : '') + list(env.layout));
  assert((env.right || []).length <= env.cards * 0.12, `小さな説明は、左の端に置く（${env.left}回。左に置くと押す所が隠れるときだけ、右の端 ${(env.right || []).length}回）` + list(env.right || []));
  assert(!env.labels.length, `輪のそばの札（ここを押す・ここに書く など）が、することと合う（${env.ops}回の操作）` + list(env.labels));
  assert(!env.cells.length, `書く言葉は、書けた字から色が付く（${[...new Set(env.typed)].join('・')}）` + list(env.cells));
  const slow = Math.max(...env.backMs);
  assert(slow < 3600, `できたら、何も押さなくても、大きな説明に戻る（${env.backMs.length}回。長くて${(slow / 1000).toFixed(1)}秒）`);
  assert(!env.words.length, `言い方が機器に合っている（${badWords(env).map((x) => `「${x}」`).join('')}と書かない）` + list([...new Set(env.words)]));
  assert(!env.style.size, 'どの手順の説明も、1文は100字まで・読点（、）は3つまで' + list([...env.style]));
  if (only.length) { console.log('  （一部のレッスンだけを流した）'); await ctx.close(); return; }
  if (kbd && !env.wide) assert(env.strips >= 14, `キーボードが出ている間、小さな説明は、キーボードのすぐ上の低い帯になる（${env.strips}回）`);
  if (!env.phone) assert((env.aways || []).some((x) => /続きは「執筆」の画面/.test(x)) && !env.awayRing, 'ちがう画面へ行くと、輪を消して「「執筆」に戻る」ボタンを出し、押すと戻れる');
  assert(env.labelOver && env.stampSeen && (env.nudges || []).some((t) => /もう一度/.test(t)), `地図で、素材の上に重なった地名の文字を押しても、「同じ所をもう一度」の助言が出て、下の素材を選べる（素材 ${env.stampPx}px）`);
  if (env.phone) assert(env.stampPx >= 34, `スマートフォンでは、置いた素材を指で押しやすい大きさまで拡大して見せる（${env.stampPx}px）`);
  assert(env.check0 === '0 / 4' && env.check3 === '3 / 4' && env.checkMarks === 3, `腕だめし：小さな説明に、できた数が出て増える（${env.check0} → ${env.check3}）。押すと、できたものに印の付いた一覧が出て、「続ける」で戻れる`);

  // 全部終えたとき
  const endText = await page.locator('.tour-page.tour-end').textContent();
  assert(/すべてのレッスンを終えました/.test(endText) && /30日間戻せます/.test(endText), 'すべて終えると、そう知らせ、練習帳をどうするか（30日間は戻せる）を書く');
  const data = await page.evaluate(() => {
    const p = Tsuzuri.App.project; const all = p.chapters.map((c) => c.body).join('\n');
    return {
      話: p.chapters.some((c) => /旅立ち/.test(c.title)) && p.chapters.some((c) => c.title === '帰り道'), 文: /朝になった。/.test(all) && /「おはよう」/.test(all), ルビ: /\|夜空《よぞら》を見上げた/.test(all), 傍点: /《《星》》/.test(all),
      添削: /頭が痛いので/.test(all) && /見られた/.test(all) && !/頭痛が痛/.test(all), 人物: p.entries.filter((e) => e.type === 'character').map((e) => e.name + e.fields.age).join() === 'ミナ16', 食い違い: /ミナは18歳だった。/.test(all),
      場所: p.entries.some((e) => e.type === 'place'), アイデア: p.ideas.some((x) => /猫がしゃべる/.test(x.text || x.body || JSON.stringify(x))) && p.ideas.length === 2, カード: p.plot.cards.filter((c) => c.title === '出会い').length === 1, 地図: p.maps.some((m) => m.stamps.some((s) => s.name === 'みなと町')),
    };
  });
  const lost = Object.keys(data).filter((k) => !data[k]);
  assert(!lost.length, '練習帳に、レッスンで書いたもの（' + Object.keys(data).join('・') + '）が残っている' + (lost.length ? '（ない：' + lost.join('・') + '）' : ''));

  if (!env.phone) {
    // 練習帳をごみ箱へ（確かめてから。30日間は戻せる）
    await press(env, page.locator('.tour-page.tour-end .tour-trash'));
    const dlg = modalOf(page, '確認');
    await dlg.waitFor();
    assert(/30日間/.test(await dlg.textContent()) && !(await page.locator('.tour-page').isVisible()), '練習帳をごみ箱へ移す前に、確かめる（30日間は戻せると書く。大きな説明は、確かめの間は隠す）');
    await press(env, dlg.locator('.modal-footer .btn', { hasText: 'ごみ箱へ' }));
  } else {
    // いったん閉じて、作品の一覧で練習帳に「練習用」の印があること・「使い方」から練習帳を消せることを確かめる
    await press(env, page.locator('.tour-page.tour-end .tour-finish'));
    await press(env, page.locator('.nav-item[data-route="home"]'));
    await page.waitForSelector('.project-card');
    assert(await page.locator('.project-card', { hasText: PTITLE }).locator('.project-badge', { hasText: '練習用' }).count() === 1, '作品の一覧で、練習帳に「練習用」の印が付く');
    await press(env, page.locator('.nav-settings'));
    await press(env, page.locator('.settings-help button').filter({ hasText: /^使い方$/ }));
    const menu = modalOf(page, '使い方');
    await menu.waitFor();
    await menuCheck(page, menu);
    await page.waitForSelector('.tour-practice-row .tour-trash');
    await press(env, menu.locator('.tour-practice-row .tour-trash'));
    const dlg = modalOf(page, '確認');
    await dlg.waitFor();
    await press(env, dlg.locator('.modal-footer .btn', { hasText: 'ごみ箱へ' }));
  }
  await page.waitForFunction(() => !Tsuzuri.Tour.practiceId(), null, { timeout: 8000 });
  const trashed = await page.evaluate(async (t) => ({ list: (await Tsuzuri.Store.listProjects()).some((x) => x.title === t), trash: (await Tsuzuri.Store.listTrash()).some((x) => x.title === t), layer: !!document.querySelector('.tour-layer'), inert: document.getElementById('app').inert }), PTITLE);
  assert(!trashed.list && trashed.trash && !trashed.layer && !trashed.inert, '確かめたあと、練習帳はごみ箱へ移る（消えずに、30日間は戻せる）。案内は閉じ、アプリをふつうに使える');
  assert(errors.length === 0, 'エラーなし ' + errors.join(' / '));
  console.log(`  （${((Date.now() - t0) / 1000).toFixed(0)}秒）`);
  await ctx.close();
}

/** 「使い方」の一覧：ならび・ことばの説明・よくある質問 */
async function menuCheck(page, menu) {
  const m = await menu.evaluate((el) => ({
    progress: el.querySelector('.tour-progress').textContent, lessons: el.querySelectorAll('.tour-item').length, doneN: el.querySelectorAll('.tour-item.done').length, faq: el.querySelectorAll('.tour-faq details').length,
    screens: el.querySelectorAll('.tour-screens .tour-screen').length, words: el.querySelectorAll('.tour-glossary .tour-word').length, allWords: Object.keys(Tsuzuri.Tour.WORDS).length,
    legend: el.querySelectorAll('.tour-howto .tour-legend li').length, auto: !!el.querySelector('.tour-auto-toggle'),
    faqSteps: el.querySelectorAll('.tour-faq .tour-steps li, .tour-faq .tour-bullets li').length,
    long: [...el.querySelectorAll('.tour-faq-a p, .tour-faq-a li, .tour-glossary dd, .tour-screen dd, .tour-legend li')].flatMap((x) => x.textContent.split(/(?<=[。！？])/)).map((t) => t.trim()).filter((t) => t && (t.length > 100 || (t.match(/、/g) || []).length > 3)),
  }));
  const cnt = await menu.evaluate(() => ({ order: Tsuzuri.Tour.orderNow().length, tours: Tsuzuri.Tour.toursNow().length }));
  assert(m.progress.includes(`${cnt.order} / ${cnt.order}`) && m.lessons === cnt.order + cnt.tours + 1 && m.doneN === cnt.order + 1 && m.faq >= 9, `「使い方」に、1分の練習・体験レッスン${cnt.order}つ（全部に終えた印）・見学ツアー${cnt.tours}つ・よくある質問が並ぶ（${m.progress.trim()}・並ぶのは ${m.lessons} つ・印は ${m.doneN} つ）`);
  assert(m.screens === 7 && m.legend === 5 && m.words >= m.allWords - 1 && m.words >= 20 && !m.auto, `「使い方」に、このアプリでできること（画面ごとに7つ）・案内の見方・ことばの説明（${m.words}語）がある`);
  assert(m.faqSteps >= 15 && !m.long.length, `よくある質問の答えは、手順に番号・並べるものに「・」を付け（${m.faqSteps}か所）、1文は100字まで・読点は3つまで` + list(m.long));
  const s = await menu.evaluate((el) => {
    const d = el.querySelector('.tour-faq details[data-id="score-works"]');
    const W = Tsuzuri.Scoring.WORKS;
    return { text: d ? d.querySelector('.tour-faq-a').textContent : '', n: W.length, light: W.filter((w) => w.kind === 'light').length };
  });
  assert(s.n >= 120 && s.text.includes(`${s.n}作（ライトノベル・Web 発は${s.light}作）`), `よくある質問の採点の説明に、いまの人気作の数が出る（${s.n}作・ライトノベル・Web 発${s.light}作）`);
}

/** レッスンの文の中身：ボタンの絵がアプリにある・ことばの説明が書いてある・書く言葉が決めてある */
async function textCheck(browser) {
  console.log('レッスンの文の中身');
  const { ctx, page, errors } = await open(browser, { viewport: { width: 1280, height: 820 } }, QUIET);
  await page.goto(BASE);
  await ready(page);
  const src = ['js/tour.js', 'js/tips.js'].map((f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8')).join('\n');
  const names = [...new Set([...src.matchAll(/\{\{([a-z0-9]+):/g)].map((m) => m[1]).concat([...(src.match(/ROUTE_ICON = \{([^}]*)\}/) || ['', ''])[1].matchAll(/'([a-z0-9]+)'/g)].map((m) => m[1])))];
  const bad = await page.evaluate((ns) => ns.concat(Tsuzuri.Tour.SCREENS.map((r) => r[0])).filter((n) => !Tsuzuri.UI.hasIcon(n)), names);
  assert(names.length >= 20 && !bad.length, `説明の文で使う、ボタンの絵（${names.length}種類）は、どれもアプリにある絵` + list(bad));
  const t = await page.evaluate(() => {
    const T = Tsuzuri.Tour; const W = Tsuzuri.WordCheck; const out = { noWord: [], n: 0, noDemo: [], ops: 0, type: [], noList: [] };
    for (const [id, L] of Object.entries(T.LESSONS)) L.steps.forEach((st, i) => {
      let ws = []; try { ws = (typeof st.words === 'function' ? st.words({ s: {} }) : st.words) || []; } catch (e) { out.noWord.push(`${id} ${i + 1}：読めない`); }
      for (const w of ws) { out.n++; if (!T.WORDS[w]) out.noWord.push(`${id} ${i + 1}「${w}」`); }
      (st.ops || []).forEach((op, k) => {
        out.ops++;
        if (!op.demo && !op.type && !op.look) out.noDemo.push(`${id} ${i + 1}-${k + 1}`);
        if (op.type) {
          const w = W.parse(typeof op.type === 'function' ? op.type({ s: {} }) : op.type);
          out.type.push(w.show);
          // 「やること」に、書く言葉がそのまま出ている（どれを書くのかが、文だけで分かる）
          const say = op.list ? (typeof op.list === 'function' ? '' : op.list) : op.say ? '' : `[[${w.show}]]`;
          if (!say.includes('[[')) out.noList.push(`${id} ${i + 1}-${k + 1}（${w.show}）`);
        }
      });
    });
    return out;
  });
  assert(t.n >= 15 && !t.noWord.length, `手順に添える言葉（${t.n}か所）は、どれも「ことばの説明」に書いてある` + list(t.noWord));
  assert(!t.noDemo.length, `どの操作（${t.ops}つ）にも、お手本がある` + list(t.noDemo));
  assert(t.type.length >= 9 && !t.noList.length, `書く手順（${t.type.length}つ）は、どれも書く言葉を決めて、「やること」に出す（${t.type.join('・')}）` + list(t.noList));
  assert(errors.length === 0, 'エラーなし ' + errors.join(' / '));
  await ctx.close();
}

// ───── 書く言葉の見分け方（「反応する時としない時がある」を、なくす） ─────
/** 決めた言葉が、どんな書き方でも同じように「できた」になり、ちがう言葉では進まないことを確かめる */
async function words(browser, label, ctxOpts, kbd) {
  console.log(label);
  const { ctx, page, errors } = await open(browser, ctxOpts, [QUIET].concat(kbd ? [KBD] : []));
  const env = newEnv('words', !!ctxOpts.hasTouch, kbd, ctxOpts.viewport.width >= 760, ctxOpts.viewport);
  await page.goto(BASE);
  await ready(page);
  /** 最初のレッスンの i 番目の手順を「やってみる」で始める（again：できたあとに「戻る」で、同じ手順をもう一度。前に書いた文が残っている） */
  const at = async (i, again) => {
    if (again) { await pageUp(page, 'first', i + 1); await press(env, page.locator('.tour-page .tour-back')); } else {
      await page.evaluate(() => Tsuzuri.Tour.start('first'));
      await pageUp(page, 'first', 0);
      for (let k = 0; k < i; k++) { await press(env, page.locator('.tour-page .tour-skip')); await pageUp(page, 'first', k + 1); }
    }
    await pageUp(page, 'first', i);
    await tryIt(page, env);
  };
  const intoBody = async () => {
    const g = await guide(page);
    if (!g.typing || (env.kbd && !g.kbd)) { await pressRing(page, env, g); await page.waitForTimeout(350); }
    await page.waitForFunction(() => { const s = Tsuzuri.Tour.state(); return s && s.kind === 'doing' && s.word; }, null, { timeout: 5000 });
  };
  /** できて、次の手順の大きな説明に戻るまでの時間（ミリ秒）。戻らなければ null */
  const passed = async (i, ms) => {
    const t0 = Date.now();
    try { await page.waitForFunction((k) => { const s = Tsuzuri.Tour.state(); return s && s.i === k + 1 && s.mode === 'page'; }, i, { timeout: ms || 6000 }); } catch (e) { return null; }
    return Date.now() - t0;
  };
  const why = async () => { const g = await guide(page); return JSON.stringify({ body: await bodyText(page), say: g.say, on: g.on, hint: g.hint }); };
  const type = (t) => page.keyboard.type(t, { delay: 25 });

  // 1. 決めた言葉のとおりに書く
  await at(0);
  const g0 = await guide(page);
  await intoBody();
  await type('朝になった。');
  const a1 = await passed(0);
  assert(g0.ring && a1 != null, `決めた言葉「朝になった。」を書くと、できたことになる（書き終えてから、大きな説明に戻るまで ${a1}ミリ秒）` + (a1 == null ? await why() : ''));

  // 2. もう一度：前の文が残っているとき。前の文の後ろに足しても、前の文を消して書き直しても、同じように進む
  await at(0, true);
  await intoBody();
  const left = await bodyText(page);
  await type('朝になった。');
  const a2 = await passed(0);
  assert(a2 != null && /朝になった。/.test(left), `前に書いた文が残っていて、その後ろに同じ文を書いても進む（${a2}ミリ秒）` + (a2 == null ? await why() : '') + (/朝になった。/.test(left) ? '' : `（前の文：${JSON.stringify(left)}）`));
  await at(0, true);
  await intoBody();
  await page.evaluate(() => document.querySelector('.editor-input').select());
  await page.keyboard.press('Backspace');
  await page.waitForTimeout(300);
  const erased = await bodyText(page);
  await type('朝になった。');
  const a3 = await passed(0);
  assert(erased === '' && a3 != null, `前の文をぜんぶ消してから書き直しても進む（前の版では、字の数が増えないので反応しなかった。${a3}ミリ秒）` + (a3 == null ? await why() : ''));
  await at(0, true);
  await intoBody();
  await page.evaluate(() => document.querySelector('.editor-input').select());
  await type('朝になった。'); // 選んだ文に上書きする（消さずに、そのまま打つ）
  const a4 = await passed(0);
  assert(a4 != null && (await bodyText(page)).startsWith('朝になった。'), `前の文を選んで、そのまま上書きしても進む（${a4}ミリ秒）` + (a4 == null ? await why() : ''));

  // 3. ひらがなで書いても、「。」を付けなくても進む
  await at(0);
  await intoBody();
  await type('あさになった');
  const a5 = await passed(0);
  assert(a5 != null, `ひらがなで「あさになった」と書いても（「。」がなくても）進む（${a5}ミリ秒）` + (a5 == null ? await why() : ''));

  // 4. ちがう言葉では進まない。どう書けば進むかを知らせる
  await at(0);
  await intoBody();
  await type('空は青い。');
  await page.waitForTimeout(3200);
  const w1 = await guide(page);
  const still = w1.s.i === 0 && w1.s.kind === 'doing';
  assert(still && w1.on === 0 && /練習では、「朝になった。」と書くと、次へ進みます/.test(w1.hint), `ちがう文「空は青い。」では進まず、どう書けば進むかを知らせる（「${w1.hint}」）`);
  await checkCard(page, env, ' ちがう文を書いたとき');
  // 5. 途中でちがう字を書いたとき：書けた所までの色はそのままで、次の字を知らせる
  for (let k = 0; k < 5; k++) await page.keyboard.press('Backspace');
  await type('朝にの');
  await page.waitForTimeout(3200);
  const w2 = await guide(page);
  assert(w2.s.i === 0 && w2.on === 2 && w2.next === 'な' && /「朝に」まで書けています。次の字は「な」です/.test(w2.hint), `途中でちがう字を書くと、書けた所までと、次の字を知らせる（「${w2.hint}」）`);
  await page.keyboard.press('Backspace');
  await type('なった。');
  const a6 = await passed(0);
  assert(a6 != null, `ちがう字を消して続きを書くと、進む（${a6}ミリ秒）` + (a6 == null ? await why() : ''));

  // 6. 日本語の変換（IME）：変換の途中では待ち、決めたら進む。ひらがなのまま決めずに待っても、進む
  const cdp = await ctx.newCDPSession(page);
  const compose = async (list) => { for (const t of list) { await cdp.send('Input.imeSetComposition', { text: t, selectionStart: t.length, selectionEnd: t.length }); await page.waitForTimeout(70); } };
  await at(0);
  await intoBody();
  await compose(['あ', 'あさ', 'あさに', 'あさにな', 'あさになっ', 'あさになった', 'あさになった。', '朝になった。']);
  await page.waitForTimeout(500);
  const mid = await guide(page);
  await cdp.send('Input.insertText', { text: '朝になった。' });
  const a7 = await passed(0);
  assert(mid.s.i === 0 && mid.s.kind === 'doing' && mid.on === 6 && a7 != null && /朝になった。\s*$/.test(await bodyText(page)), `変換の途中では待ち（字の色は付く）、変換を決めると進む（${a7}ミリ秒）` + (a7 == null ? await why() : ''));
  await at(0);
  await intoBody();
  await compose(['あ', 'あさ', 'あさに', 'あさにな', 'あさになっ', 'あさになった', 'あさになった。']);
  const a8 = await passed(0, 8000);
  assert(a8 != null, `変換を決めずに手を止めても（変換の候補が出たまま）、少し待って進む（${a8}ミリ秒）` + (a8 == null ? await why() : ''));
  await page.keyboard.press('Escape').catch(() => {});

  // 7. 短い言葉（前の版では、4文字までの言葉に反応しなかった）：「おはよう」
  const talk = async (how) => {
    await at(1);
    const g = await guide(page);
    if (how === 'button') { await pressRing(page, env, g); await page.waitForFunction(() => { const s = Tsuzuri.Tour.state(); return s && s.op === 1; }, null, { timeout: 5000 }); await intoBody(); await type('おはよう'); } else {
      // ボタンを使わず、キーボードで「」も打つ
      await pressAt(page, env, (await page.locator('.editor-sheet').boundingBox()).x + 120, (await page.locator('.editor-sheet').boundingBox()).y + 60);
      await page.waitForTimeout(300);
      await caretToEnd(page);
      await type('「おはよう」');
    }
    return passed(1);
  };
  const b1 = await talk('button');
  assert(b1 != null, `短い言葉「おはよう」（4文字）でも進む（「」のボタンを押して、中に書く。${b1}ミリ秒）` + (b1 == null ? await why() : ''));
  const b2 = await talk('keys');
  assert(b2 != null, `「」をボタンでなくキーボードで打っても進む（${b2}ミリ秒）` + (b2 == null ? await why() : ''));

  assert(!env.layout.length, 'ちがう言葉を書いて助言が出ている間も、小さな説明は、書いている行を隠さない' + list(env.layout));
  assert(errors.length === 0, 'エラーなし ' + errors.join(' / '));
  await ctx.close();
}

// ───── 説明の出し入れ ─────
/** Android の戻るボタンのまね。Chrome は、ページの CloseWatcher（新しいものから）→ 履歴を戻る、の順に渡す（tests/e2e-dialogs.js と同じ） */
const FAKE_BACK = () => {
  const all = [];
  window.CloseWatcher = class {
    constructor() { this.active = true; this.onclose = null; all.push(this); }
    destroy() { this.active = false; }
    close() { if (!this.active) return; this.active = false; if (this.onclose) this.onclose(new Event('close')); }
    requestClose() { this.close(); }
    addEventListener() {}
    removeEventListener() {}
  };
  window.__back = () => { for (let i = all.length - 1; i >= 0; i--) if (all[i].active) { all[i].close(); return 'closed'; } return 'history'; };
  window.__watchers = () => all.filter((w) => w.active).length;
};
const pageInfo = (page) => page.evaluate(() => {
  const s = Tsuzuri.Tour.state(); const p = document.querySelector('.tour-page'); const m = p && p.querySelector('.tour-main');
  return { s, open: !!p && !p.hidden, main: m ? m.textContent.trim() : '', skip: ((p && p.querySelector('.tour-skip')) || {}).textContent || '', did: p ? p.querySelectorAll('.tour-ops li.did').length : 0, now: ((p && p.querySelector('.tour-ops li.now')) || {}).textContent || '', inert: document.getElementById('app').inert, focusIn: !!p && p.contains(document.activeElement), band: ((p && p.querySelector('.tour-band')) || {}).textContent || '' };
});

/** パソコン：キーボードだけでも進められる・説明に戻って続ける・やめる・しばらくできないときのお手本 */
async function flowPc(browser) {
  console.log('説明の出し入れ（パソコン）');
  const { ctx, page, errors } = await open(browser, { viewport: { width: 1280, height: 820 } }, [QUIET, () => {
    // 「しばらくできないとき」（20秒）を待たずに確かめるため、時計だけを進められるようにする
    const real = Date.now.bind(Date); let plus = 0; Date.now = () => real() + plus; window.__skip = (ms) => { plus += ms; };
  }]);
  const env = newEnv('flowPc', false, false, true);
  await page.goto(BASE);
  await ready(page);
  await page.evaluate(() => Tsuzuri.Tour.start('first'));
  await pageUp(page, 'first', 0);
  // 大きな説明の間は、Tab を押しても、後ろのアプリに移らない
  const outs = [];
  for (let k = 0; k < 14; k++) { await page.keyboard.press('Tab'); if (await page.evaluate(() => !!document.activeElement && !!document.activeElement.closest('#app'))) outs.push(k + 1); }
  assert(!outs.length, '大きな説明の間は、Tab を何度押しても、後ろのアプリのボタンに移らない');
  // 外を押しても閉じず、次に押すボタンを知らせる
  await page.mouse.click(12, 410);
  await page.waitForTimeout(120);
  const out = await page.evaluate(() => ({ s: Tsuzuri.Tour.state(), nudge: document.querySelector('.tour-page .tour-main').classList.contains('nudge') }));
  assert(out.s && out.s.mode === 'page' && out.nudge, '大きな説明の外を押しても閉じず、「やってみる」がゆれて、次に押すボタンを知らせる');
  // Enter で「やってみる」。説明が自分から出た直後（1.5秒）は、打っていた途中の Enter で進まないように、受けない
  await page.evaluate(() => { window.__skip(-1e6); document.querySelector('.tour-page').focus(); });
  await page.keyboard.press('Enter'); await page.waitForTimeout(150);
  assert((await state(page)).mode === 'page', '大きな説明が出た直後の Enter では、進まない（打っていた途中の Enter で、読む前に始まらないように）');
  await page.evaluate(() => window.__skip(1e6 + 2000));
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => Tsuzuri.Tour.state().mode === 'card', null, { timeout: 5000 });
  await page.waitForTimeout(400);
  let g = await guide(page);
  assert(g.s.op >= 0 && !g.inert, 'キーボードの Enter でも「やってみる」を始められる');
  // 書いている途中で「説明」を押すと、大きな説明に戻り、いまの操作に印が付く。「続ける」で、書いていた所に戻る
  if (!g.typing) await pressRing(page, env, g);
  await page.keyboard.type('朝に');
  await page.waitForTimeout(400);
  const caret0 = await page.evaluate(() => document.querySelector('.editor-input').selectionStart);
  await page.locator('.tour-card .tour-open').click();
  await page.waitForFunction(() => Tsuzuri.Tour.state().mode === 'page');
  await page.waitForTimeout(400);
  let p = await pageInfo(page);
  assert(p.s.resume && p.main === '続ける' && /朝になった。/.test(p.now) && p.inert && p.focusIn, `「説明」を押すと、大きな説明に戻る（いまの操作「${p.now}」に印が付き、ボタンは「続ける」になる）`);
  // Esc では、やめずに、小さな説明に戻る
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => { const s = Tsuzuri.Tour.state(); return s && s.mode === 'card'; }, null, { timeout: 3000 });
  await page.waitForTimeout(300);
  let back = await page.evaluate(() => ({ body: document.activeElement === document.querySelector('.editor-input'), at: document.querySelector('.editor-input').selectionStart }));
  assert(back.body && back.at === caret0, '途中で開いた説明は、Esc でも、書いていた所（カーソルの所）に戻る' + (back.body && back.at === caret0 ? '' : JSON.stringify([back, caret0])));
  await page.locator('.tour-card .tour-say').click(); // 小さな説明は、ボタンでない所を押しても、大きな説明に戻る
  await page.waitForFunction(() => Tsuzuri.Tour.state().mode === 'page');
  await page.waitForTimeout(300);
  await page.locator('.tour-page .tour-try').click();
  await page.waitForFunction(() => Tsuzuri.Tour.state().mode === 'card');
  await page.waitForTimeout(300);
  back = await page.evaluate(() => ({ body: document.activeElement === document.querySelector('.editor-input'), s: Tsuzuri.Tour.state() }));
  assert(back.body && back.s.word, '小さな説明を押しても大きな説明に戻り、「続ける」で、続きから書ける');
  // できて、自動で大きな説明に戻った直後に、打っていた途中の Enter を押しても、次の練習は始まらない
  await page.keyboard.type('なった。');
  await page.waitForFunction(() => { const s = Tsuzuri.Tour.state(); return s && s.i === 1 && s.mode === 'page'; }, null, { timeout: 8000 });
  for (let k = 0; k < 4; k++) { await page.keyboard.press('Enter'); await page.waitForTimeout(150); }
  p = await pageInfo(page);
  assert(p.s.i === 1 && p.s.mode === 'page' && /できました/.test(p.band), `自動で大きな説明に戻った直後は、打っていた途中の Enter で進まない（「${p.band.slice(0, 24)}…」を読める）`);
  await page.waitForTimeout(1300);
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => Tsuzuri.Tour.state().mode === 'card', null, { timeout: 5000 });
  await page.waitForTimeout(400);
  // しばらくできないとき：助言と「お手本」が出る。押すと、その操作だけを代わりにやって見せて、続きから
  let h0 = await guide(page);
  await page.evaluate(() => window.__skip(21000));
  await page.waitForSelector('.tour-card .tour-demo.suggest', { timeout: 4000 });
  let h1 = await guide(page);
  assert(!h0.hint && h1.hint && h1.s.op === h0.s.op, `20秒ほどできないでいると、助言（「${h1.hint}」）と「お手本」のボタンが出る`);
  await checkCard(page, env, ' 助言が出たとき');
  await page.locator('.tour-card .tour-demo.suggest').click();
  await page.waitForFunction((k) => { const s = Tsuzuri.Tour.state(); return s && s.kind === 'doing' && s.op > k; }, h0.s.op, { timeout: 8000 });
  assert(/「」/.test(await bodyText(page)), '小さな説明の「お手本」は、いまの操作だけを代わりにやって見せ、次の操作から続けられる');
  // 書く操作のお手本：新しい行に、言葉をはじめから書いて見せる
  await page.evaluate(() => window.__skip(21000));
  await page.waitForSelector('.tour-card .tour-demo.suggest', { timeout: 4000 });
  await page.locator('.tour-card .tour-demo.suggest').click();
  await page.waitForFunction(() => { const s = Tsuzuri.Tour.state(); return s && s.i === 2 && s.mode === 'page'; }, null, { timeout: 12000 });
  assert(/「おはよう」/.test(await bodyText(page)), '書く操作の「お手本」は、決めた言葉を書いて見せる');
  // 「戻る」で前の手順に戻れる。「とばす」で次へ進める
  await pageUp(page, 'first', 2);
  await page.locator('.tour-page .tour-back').click();
  await pageUp(page, 'first', 1);
  p = await pageInfo(page);
  await page.locator('.tour-page .tour-skip').click();
  await pageUp(page, 'first', 2);
  assert(p.s.i === 1 && p.skip === 'とばす', '「戻る」で前の手順に、「とばす」で次の手順に進める');
  // 大きな説明の「お手本を見る」：この手順のぜんぶを見せて、大きな説明に戻る。そのあとは「次へ」でも進める
  await page.locator('.tour-page .tour-demo').click();
  await page.waitForFunction(() => Tsuzuri.Tour.state().kind === 'demo', null, { timeout: 5000 });
  await page.waitForTimeout(500);
  const dm = await page.evaluate(() => ({ kind: (document.querySelector('.tour-card .tour-kind') || {}).textContent, stop: !!document.querySelector('.tour-card .tour-demo-stop'), hit: !!document.elementFromPoint(640, 300).closest('.tour-layer') }));
  assert(dm.kind === 'お手本' && dm.stop && dm.hit, 'お手本の間は、「お手本」と出て、「止める」を押せる（アプリは、押しても動かない）');
  await page.waitForFunction(() => { const s = Tsuzuri.Tour.state(); return s && s.kind === 'ready' && s.mode === 'page'; }, null, { timeout: 15000 });
  await page.waitForTimeout(400);
  p = await pageInfo(page);
  assert(/次は、自分でやってみましょう/.test(p.band) && p.skip === '次へ' && p.main === 'やってみる', 'お手本が終わると大きな説明に戻り、「やってみる」か「次へ」を選べる');
  // やり直し：お手本のあとでも、はじめの用意からやり直せる
  await page.locator('.tour-page .tour-try').click();
  await page.waitForFunction(() => Tsuzuri.Tour.state().mode === 'card', null, { timeout: 8000 });
  await page.waitForTimeout(300);
  g = await guide(page);
  assert(g.s.op === 0 && g.ring, 'お手本を見たあとの「やってみる」は、1つ目の操作から始まる');
  // 小さな説明の中で Esc：練習をやめて、やり直し方を知らせる
  await page.evaluate(() => document.querySelector('.tour-card').focus());
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
  let t = await page.evaluate(() => ({ on: Tsuzuri.Tour.isActive(), layer: document.querySelectorAll('.tour-layer').length, toast: document.querySelector('#toast').textContent, inert: document.getElementById('app').inert }));
  assert(!t.on && !t.layer && !t.inert && /練習をやめました。.*「使い方」から、いつでもやり直せます/.test(t.toast), `小さな説明の中で Esc を押すと、練習をやめる（「${t.toast}」）`);
  // 大きな説明で Esc・×
  await page.evaluate(() => Tsuzuri.Tour.start('fix'));
  await pageUp(page, 'fix', 0);
  await page.waitForTimeout(300);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
  t = await page.evaluate(() => Tsuzuri.Tour.isActive());
  await page.evaluate(() => Tsuzuri.Tour.start('fix'));
  await pageUp(page, 'fix', 0);
  await page.locator('.tour-page .tour-close').click();
  await page.waitForTimeout(300);
  assert(!t && !(await page.evaluate(() => Tsuzuri.Tour.isActive())) && !(await page.evaluate(() => document.getElementById('app').inert)), '大きな説明の Esc と × で、練習をやめられる（アプリは、すぐに使える）');
  assert(!env.layout.length, '助言が出ている間も、小さな説明は、押す所を隠さない' + list(env.layout));
  assert(errors.length === 0, 'エラーなし ' + errors.join(' / '));
  await ctx.close();
}

/** スマートフォン：キーボードが出ている間の帯・説明に戻って続ける・戻るボタン・長い文 */
async function flowPhone(browser, label, ctxOpts) {
  console.log(label);
  const { ctx, page, errors } = await open(browser, ctxOpts, [QUIET, FAKE_BACK, KBD]);
  const env = newEnv('flowPhone', true, true, false);
  await page.goto(BASE);
  await ready(page);
  await page.evaluate(() => Tsuzuri.Tour.start('first'));
  await pageUp(page, 'first', 0);
  const w0 = await page.evaluate(() => window.__watchers());
  await tryIt(page, env);
  let g = await guide(page);
  const first = await page.evaluate(() => ({ sc: document.querySelector('.editor-scroll').getBoundingClientRect().top, sheet: document.querySelector('.editor-sheet').getBoundingClientRect().top }));
  assert(!g.kbd && !g.strip && g.ring && g.label === 'ここを押す' && g.card.top > first.sheet + 100 && g.card.left < 12, '「やってみる」を押すと、説明は左の下に小さくたたまれ、本文を書く所を輪で囲む（キーボードは、本文を押すまで出ない）');
  await pressRing(page, env, g);
  await page.waitForTimeout(500);
  g = await guide(page);
  assert(g.kbd && g.strip && g.card.h <= 64 && g.band.bottom - g.card.bottom <= 8 && !g.overLine && g.cells === '朝になった。' && !g.ring,
    `本文を押すとキーボードが出て、小さな説明は、キーボードのすぐ上の低い帯（${Math.round(g.card.h)}px）になる。帯には、書く言葉が出る`);
  const room = await page.evaluate(() => {
    const vis = (sel) => { const el = document.querySelector(sel); return !!el && el.getClientRects().length > 0; };
    const sc = document.querySelector('.editor-scroll').getBoundingClientRect(); const vv = window.visualViewport;
    const ruby = document.querySelector('.editor-toolbar [title^="ルビを振る"]');
    return { top: vis('#topbar'), tools: vis('.editor-toolbar'), ruby: !!ruby && ruby.getClientRects().length > 0, done: vis('.kbd-close'), nav: vis('#sidebar'), scTop: sc.top - vv.offsetTop, scBottom: sc.bottom - vv.offsetTop, h: sc.height, band: vv.height };
  });
  assert(room.top && room.tools && room.ruby && room.done && !room.nav && room.scBottom <= room.band + 1 && Math.abs(room.scTop - first.sc) <= 2 && room.h >= 120,
    `キーボードが出ても、上の帯・道具の列（ルビなど）は残り、本文の上の端は動かない。下の列はしまい、本文はキーボードの上に収まる（本文 ${Math.round(room.h)}px）`);
  // 書いている途中で「説明」→ 大きな説明（キーボードはしまう）→「続ける」で、またキーボードが出て、続きから書ける
  await page.keyboard.type('朝に', { delay: 30 });
  await page.waitForTimeout(300);
  await page.locator('.tour-card .tour-open').tap();
  await page.waitForFunction(() => Tsuzuri.Tour.state().mode === 'page');
  await page.waitForTimeout(500);
  let p = await pageInfo(page);
  const k1 = await page.evaluate(() => window.__kbd.isOpen());
  const w1 = await page.evaluate(() => window.__watchers());
  assert(p.s.resume && p.main === '続ける' && !k1 && p.inert, '書いている途中で「説明」を押すと、キーボードをしまって、大きな説明に戻る');
  await page.locator('.tour-page .tour-try').tap();
  await page.waitForTimeout(600);
  g = await guide(page);
  assert(g.kbd && g.strip && g.typing && g.on === 2, '「続ける」を押すと、書いていた所に戻り、キーボードも出て、続きから書ける');
  // Android の戻るボタン：途中で開いた説明では、小さな説明に戻る
  await page.locator('.tour-card .tour-write').tap(); // 帯の、ボタンでない所を押しても、大きな説明に戻る
  await page.waitForFunction(() => Tsuzuri.Tour.state().mode === 'page');
  await page.waitForTimeout(300);
  const b1 = await page.evaluate(() => window.__back());
  await page.waitForTimeout(400);
  g = await guide(page);
  const w2 = await page.evaluate(() => window.__watchers());
  assert(b1 === 'closed' && g.s.mode === 'card' && w0 === 1 && w1 === 1 && w2 === 0, '途中で開いた説明は、戻るボタンで、小さな説明に戻る（練習はやめない）');
  // 長く書いて、書いている行が下へ行っても、帯は行を隠さない
  if (!g.kbd) { await pressRing(page, env, g); await page.waitForTimeout(400); }
  await caretToEnd(page);
  const lines = ['　駅の前に、古い時計台が立っている。針はいつも十時を指したまま、だれも直そうとしない。', '　僕は毎日その下を通り、止まった針を見上げてから、坂をのぼる。', '　その日も同じように見上げると、針が一つ進んでいた。', '　だれかが直したのだろうか。それとも、時計がひとりでに動いたのだろうか。'];
  const bad = [];
  for (const ln of lines) {
    await page.keyboard.press('Enter');
    await page.keyboard.type(ln, { delay: 4 });
    await page.waitForTimeout(300);
    const m = await checkCard(page, env, ' 長い文を書いている間');
    if (!m.s || m.s.i !== 0) bad.push('ちがう文で進んだ');
  }
  await page.waitForTimeout(3200);
  await checkCard(page, env, ' 長い文を書いて、手を止めたとき');
  assert(!bad.length && !env.layout.length, '長く書いて、書いている行が下の方へ行っても、小さな説明は、書いている行を隠さない' + list(bad.concat(env.layout)));
  await page.keyboard.press('Enter');
  await page.keyboard.type('朝になった。', { delay: 25 });
  await page.waitForFunction(() => { const s = Tsuzuri.Tour.state(); return s && s.i === 1 && s.mode === 'page'; }, null, { timeout: 8000 });
  await page.waitForTimeout(100);
  const tapped = await page.evaluate(() => { const b = document.querySelector('.tour-page .tour-try').getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; });
  await page.touchscreen.tap(tapped.x, tapped.y);
  await page.waitForTimeout(250);
  p = await pageInfo(page);
  const k2 = await page.evaluate(() => window.__kbd.isOpen());
  assert(p.s.i === 1 && p.s.mode === 'page' && !k2, 'できると、キーボードがしまわれて、自動で大きな説明に戻る。戻った直後は、打っていた途中の指が下のボタンに当たっても、進まない');
  // 戻るボタン：大きな説明では、練習をやめる。やめたあとは、戻るボタンの待ち受けも残らない
  await pageUp(page, 'first', 1);
  const b2 = await page.evaluate(() => window.__back());
  await page.waitForTimeout(300);
  const t = await page.evaluate(() => ({ on: Tsuzuri.Tour.isActive(), toast: document.querySelector('#toast').textContent, w: window.__watchers(), inert: document.getElementById('app').inert }));
  assert(b2 === 'closed' && !t.on && t.w === 0 && !t.inert && /「設定」の中の「使い方」から、いつでもやり直せます/.test(t.toast), `大きな説明で戻るボタンを押すと、練習をやめて、やり直し方を知らせる（「${t.toast}」）`);
  assert(errors.length === 0, 'エラーなし ' + errors.join(' / '));
  await ctx.close();
}

/** お手本：どの手順でも、ぜんぶの操作を最後まで見せられる。スマートフォンでは、キーボードを出さない（動きを減らす設定で、速く見る） */
async function demos(browser, label, ctxOpts, kbd) {
  console.log(label);
  const { ctx, page, errors } = await open(browser, Object.assign({ reducedMotion: 'reduce' }, ctxOpts), [QUIET].concat(kbd ? [KBD, () => { window.__kbdSeen = 0; setInterval(() => { const s = window.Tsuzuri && Tsuzuri.Tour && Tsuzuri.Tour.state(); if (s && s.kind === 'demo' && window.__kbd && window.__kbd.isOpen()) window.__kbdSeen++; }, 60); }] : []));
  const env = newEnv('demos', !!ctxOpts.hasTouch, kbd, ctxOpts.viewport.width >= 760, ctxOpts.viewport);
  await page.goto(BASE);
  await ready(page);
  const ids = await page.evaluate(() => [Tsuzuri.Tour.FIRST].concat(Tsuzuri.Tour.orderNow()));
  const bad = [];
  let n = 0; let ops = 0;
  for (const id of ids) {
    await page.evaluate((x) => Tsuzuri.Tour.start(x), id);
    for (let guard = 0; guard < 12; guard++) {
      await pageUp(page, id);
      const s = await state(page);
      if (s.kind === 'end') break;
      env.where = `${id} ${s.i + 1}「${s.title}」`;
      if (await page.locator('.tour-page .tour-demo').count()) {
        await press(env, page.locator('.tour-page .tour-demo'));
        await page.waitForFunction(() => Tsuzuri.Tour.state().kind === 'demo', null, { timeout: 5000 });
        await page.waitForFunction(() => { const x = Tsuzuri.Tour.state(); return x && x.kind === 'ready' && x.mode === 'page'; }, null, { timeout: 40000 });
        const r = (await state(page)).demo || [];
        n++; ops += r.length;
        r.filter((x) => !x[1]).forEach((x) => bad.push(`${env.where} ${x[0] + 1}つ目`));
        if (!r.length) bad.push(`${env.where} 何も見せない`);
        await pageUp(page, id, s.i);
      } else if (s.kind === 'ready') bad.push(`${env.where} お手本がない`);
      await press(env, page.locator(s.kind === 'info' ? '.tour-page .tour-next' : '.tour-page .tour-skip'));
      await page.waitForFunction((i) => { const x = Tsuzuri.Tour.state(); return x && (x.i !== i || x.kind === 'end'); }, s.i, { timeout: 5000 });
    }
  }
  const real = bad.filter((x) => !/案内なしで、やってみよう/.test(x)); // 腕だめしは、自分で試す所（お手本の代わりに「ヒント」がある）
  assert(!real.length && n >= 15, `どの手順の「お手本を見る」も、ぜんぶの操作（${n}手順・${ops}つ）を最後まで見せる` + list(real));
  if (kbd) assert((await page.evaluate(() => window.__kbdSeen)) === 0, 'お手本の間は、画面のキーボードを出さない');
  assert(errors.length === 0, 'エラーなし ' + errors.join(' / '));
  await ctx.close();
}

// ───── はじめての人・前の版を使っていた人 ─────
/** 前の版を使っていた人：案内の記録だけをリセットし、作品と設定は消さない。練習は練習帳で行い、自分の作品は変わらない */
async function existingUser(browser) {
  console.log('前の版を使っていた端末（作品と設定がある）');
  const { ctx, page, errors } = await open(browser, { viewport: { width: 1280, height: 820 } }, () => {
    if (!sessionStorage.getItem('seeded')) { localStorage.setItem('tsuzuri.tourAutoStarted', 'true'); localStorage.setItem('tsuzuri.tutorialVer', '2'); }
  });
  const env = newEnv('existing', false, false, true);
  await page.goto(BASE);
  await page.waitForFunction(() => window.Tsuzuri && Tsuzuri.App && Tsuzuri.App.route);
  // 自分の作品と設定、前の版の案内の記録を作っておく
  await page.evaluate(async () => {
    await Tsuzuri.App.createProject('わたしの長編');
    const p = Tsuzuri.App.project;
    p.chapters[0].body = '　雨が降っていた。\n「傘を持っていけ」';
    Tsuzuri.App.touch();
    await Tsuzuri.App.saveNow();
    Tsuzuri.App.settings.fontSize = 20;
    Tsuzuri.App.settings.theme = 'sepia';
    Tsuzuri.App.saveSettings();
    localStorage.removeItem('tsuzuri.tutorialVer');
    localStorage.setItem('tsuzuri.toursDone', JSON.stringify(['intro', 'write', 'lore']));
    localStorage.setItem('tsuzuri.tourAutoStarted', 'true');
    localStorage.setItem('tsuzuri.tourOffered', 'true');
    sessionStorage.setItem('seeded', '1');
  });
  const snap = () => page.evaluate(async () => {
    const own = (await Tsuzuri.Store.listProjects()).find((m) => m.title === 'わたしの長編');
    const p = await Tsuzuri.Store.loadProject(own.id);
    return { id: own.id, settings: localStorage.getItem('tsuzuri.settings'), data: JSON.stringify([p.title, p.chapters.map((c) => [c.title, c.body]), p.entries.length, p.ideas.length, p.maps.length, p.plot.cards.length]) };
  });
  const before = await snap();
  await page.reload();
  await page.waitForSelector('.tour-welcome-pop .tour-title', { timeout: 15000 });
  const title = await page.locator('.tour-welcome-pop .tour-title').textContent();
  const after = await snap();
  const flags = await page.evaluate(() => ({ done: localStorage.getItem('tsuzuri.toursDone'), ver: localStorage.getItem('tsuzuri.tutorialVer'), theme: document.documentElement.dataset.theme }));
  assert(title === '使い方の案内を、わかりやすくしました' && flags.done === null && flags.ver === '4', '新しい版を開くと、案内の記録だけをリセットして、新しくなった案内を知らせる');
  assert(after.settings === before.settings && after.data === before.data && flags.theme === 'sepia', 'リセットしても、作品と設定（文字の大きさ・色）は消えない');
  await press(env, page.locator('.tour-welcome-pop .tour-main'));
  await pageUp(page, 'first', 0);
  assert(await page.evaluate(() => Tsuzuri.Tour.isPractice(Tsuzuri.App.project)), '「1分で試す」で、自分の作品ではなく練習帳を開く');
  // やってみている途中で自分の作品を開くと「練習帳に戻る」。押すと練習帳に戻って、この手順のはじめから
  await tryIt(page, env);
  await press(env, page.locator('.nav-item[data-route="home"]'));
  await press(env, page.locator('.project-card', { hasText: 'わたしの長編' }));
  await page.waitForFunction(() => { const a = document.querySelector('.tour-card .tour-away'); return !!a && /練習帳に戻る/.test(a.textContent); }, null, { timeout: 5000 });
  const g1 = await guide(page);
  // 自分の作品で、練習の言葉を書いても、できたことにしない
  await page.evaluate(() => { Tsuzuri.Views.write.replaceRange(0, 0, '朝になった。', { focus: false }); });
  await page.waitForTimeout(1800);
  const g2 = await state(page);
  await page.evaluate(() => { Tsuzuri.Views.write.replaceRange(0, 6, '', { focus: false }); });
  assert(!g1.ring && !g1.cells && g2.i === 0 && g2.kind === 'doing', '練習の途中で自分の作品を開くと、輪と書く言葉を消して「練習帳に戻る」を出す。自分の作品に練習の言葉を書いても、練習は進まない');
  await press(env, page.locator('.tour-card .tour-away-btn'));
  await page.waitForFunction(() => { const s = Tsuzuri.Tour.state(); return Tsuzuri.Tour.isPractice(Tsuzuri.App.project) && s.mode === 'card' && s.kind === 'doing' && !document.querySelector('.tour-away'); }, null, { timeout: 8000 });
  await page.waitForTimeout(400);
  const mid = await snap();
  assert((await guide(page)).ring && mid.data === before.data, '「練習帳に戻る」を押すと、練習帳に戻って続けられる（自分の作品は、元のまま）');
  // 小さな説明 →「説明」→ × で閉じると、元の作品に戻るボタン
  await press(env, page.locator('.tour-card .tour-open'));
  await page.waitForFunction(() => Tsuzuri.Tour.state().mode === 'page');
  await press(env, page.locator('.tour-page .tour-close'));
  await page.waitForTimeout(300);
  const back = page.locator('#toast .toast-action', { hasText: '「わたしの長編」に戻る' });
  assert(await back.count() === 1 && /練習をやめました/.test(await page.locator('#toast').textContent()), '練習を閉じると、やり直し方を知らせ、元の作品に戻るボタンを出す');
  await press(env, back);
  await page.waitForFunction(() => Tsuzuri.App.project && Tsuzuri.App.project.title === 'わたしの長編', null, { timeout: 5000 });
  const end = await snap();
  assert(end.data === before.data && end.settings === before.settings, '練習のあとも、自分の作品と設定は変わらない');
  // 書いていた作品がある人には、1分の練習の終わりで「「わたしの長編」に戻る」をすすめる
  await page.evaluate(() => Tsuzuri.Tour.start('first'));
  await pageUp(page, 'first', 0);
  for (let k = 0; k < 3; k++) { await press(env, page.locator('.tour-page .tour-skip')); await page.waitForFunction((i) => { const s = Tsuzuri.Tour.state(); return s && (s.i > i || s.kind === 'end'); }, k, { timeout: 8000 }); if (k < 2) await pageUp(page, 'first', k + 1); }
  await page.waitForSelector('.tour-page.tour-end');
  const goBack = await page.locator('.tour-page.tour-end .tour-main').textContent();
  await press(env, page.locator('.tour-page.tour-end .tour-main'));
  await page.waitForFunction(() => Tsuzuri.App.project && Tsuzuri.App.project.title === 'わたしの長編' && Tsuzuri.App.route === 'write' && !Tsuzuri.Tour.isActive(), null, { timeout: 8000 });
  assert(/「わたしの長編」に戻る/.test(goBack), `書いていた作品がある人の、1分の練習の終わりは「${goBack.trim()}」。押すと、元の作品の本文に戻る`);
  await page.reload();
  await page.waitForTimeout(1500);
  assert(await page.locator('.tour-welcome-pop').count() === 0 && !(await page.evaluate(() => Tsuzuri.Tour.isActive())), '次に開いたときは、もう「ようこそ」を出さない');
  assert(errors.length === 0, 'エラーなし ' + errors.join(' / '));
  await ctx.close();
}

/** 「ようこそ」で「あとで」を選んだ人：練習帳を作らず、どこから始められるかを知らせる。次からは出さない */
async function later(browser) {
  console.log('「あとで」を選んだとき（スマートフォン）');
  const { ctx, page, errors } = await open(browser, Object.assign({}, devices['Pixel 7']), FAKE_BACK);
  await page.goto(BASE);
  await page.waitForSelector('.tour-welcome-pop .tour-title', { timeout: 15000 });
  await page.locator('.tour-welcome-pop .tour-later').tap();
  await page.waitForTimeout(300);
  const toastText = await page.locator('#toast').textContent();
  const n = await page.evaluate(async () => (await Tsuzuri.Store.listProjects()).length);
  assert(await page.locator('.tour-layer').count() === 0 && n === 0 && /「設定」の中の「使い方」/.test(toastText) && !(await page.evaluate(() => document.getElementById('app').inert)), '「あとで」で閉じ、練習帳は作らず、使い方の場所（設定の中）を知らせる');
  await page.reload();
  await page.waitForTimeout(1500);
  assert(await page.locator('.tour-layer').count() === 0, '次に開いたときは、もう出ない');
  // 戻るボタンで閉じても、「あとで」と同じ
  await page.evaluate(() => { localStorage.removeItem('tsuzuri.tourAutoStarted'); localStorage.removeItem('tsuzuri.tutorialVer'); });
  await page.reload();
  await page.waitForSelector('.tour-welcome-pop .tour-title', { timeout: 15000 });
  await page.waitForTimeout(300);
  const b = await page.evaluate(() => window.__back());
  await page.waitForTimeout(300);
  const s = await page.evaluate(() => ({ layer: document.querySelectorAll('.tour-layer').length, toast: document.querySelector('#toast').textContent, inert: document.getElementById('app').inert, w: window.__watchers() }));
  assert(b === 'closed' && !s.layer && !s.inert && s.w === 0 && /「設定」の中の「使い方」/.test(s.toast), '「ようこそ」は、戻るボタンでも閉じられる（「あとで」と同じ）');
  assert(errors.length === 0, 'エラーなし ' + errors.join(' / '));
  await ctx.close();
}

/** 前の版（1分の練習の版 3）で案内を使っていた端末：一度だけ「わかりやすくしました」と知らせる。終えたレッスンの記録・作品・設定は消さない */
async function renewedV3(browser) {
  console.log('前の版の案内を使っていた端末（スマートフォン）');
  const { ctx, page, errors } = await open(browser, Object.assign({}, devices['Pixel 7']), () => {
    if (!sessionStorage.getItem('seeded')) {
      localStorage.setItem('tsuzuri.tourAutoStarted', 'true'); localStorage.setItem('tsuzuri.tutorialVer', '3');
      localStorage.setItem('tsuzuri.toursDone', JSON.stringify(['first', 'basics', 'lore'])); localStorage.setItem('tsuzuri.tourOffered', 'true');
      sessionStorage.setItem('seeded', '1');
    }
  });
  await page.goto(BASE);
  await page.waitForSelector('.tour-welcome-pop .tour-title', { timeout: 15000 });
  await page.waitForTimeout(400);
  const w = await page.evaluate(() => {
    const pop = document.querySelector('.tour-welcome-pop');
    const r = pop.getBoundingClientRect(); const body = pop.querySelector('.tour-page-body');
    const m = pop.querySelector('.tour-main').getBoundingClientRect();
    return {
      title: pop.querySelector('.tour-title').textContent, text: pop.textContent,
      legend: pop.querySelectorAll('.tour-legend > li').length, chips: Array.from(pop.querySelectorAll('.tour-legend .tour-chip')).map((c) => c.textContent), news: pop.querySelectorAll('.tour-text .tour-bullets li, .tour-text ul li').length,
      full: r.left <= 1 && r.top <= 1 && r.right >= innerWidth - 1 && r.bottom >= innerHeight - 1, main: m.bottom <= innerHeight && m.top > 0, over: getComputedStyle(body).overflowY, tall: body.scrollHeight - body.clientHeight, more: pop.classList.contains('more'),
      done: localStorage.getItem('tsuzuri.toursDone'), ver: localStorage.getItem('tsuzuri.tutorialVer'),
    };
  });
  assert(w.title === '使い方の案内を、わかりやすくしました' && /はじめに大きな説明/.test(w.text) && /左の端に小さく残ります/.test(w.text) && /書く言葉を決めました/.test(w.text),
    '前の版で案内を使っていた端末には、何が変わったか（やってみる間は、説明が左の端に小さく残る・できたら大きな説明に戻る・書く言葉を決めた）を知らせる');
  assert(w.legend === 5 && w.chips.length >= 3 && /やってみる/.test(w.chips.join()) && /やめるときは大きな説明の右上の × を押します/.test(w.text), '「案内の見方」で、大きな説明・小さな説明・できたとき・困ったとき・やめ方を、はじめに見せる（' + w.chips.join('・') + '）');
  assert(w.full && w.main && w.over === 'auto' && (w.tall < 12 || w.more), '「ようこそ」は画面いっぱいに出て、ボタンはいつも見えている（説明が長いときは、続きがある印が出て、動かして読める）');
  assert(w.ver === '4' && w.done === JSON.stringify(['first', 'basics', 'lore']), '終えたレッスンの記録は消さない（' + w.done + '）');
  await page.locator('.tour-welcome-pop .tour-later').tap();
  await page.waitForTimeout(300);
  await page.reload();
  await page.waitForFunction(() => window.Tsuzuri && Tsuzuri.App && Tsuzuri.App.route);
  await page.waitForTimeout(1500);
  assert(await page.locator('.tour-welcome-pop').count() === 0, '「わかりやすくしました」は一度だけ（次に開いたときは出さない）');
  assert(errors.length === 0, 'エラーなし ' + errors.join(' / '));
  await ctx.close();
}

/** サンプル作品で見る見学ツアー：どの手順でも、案内する所が見つかり、吹き出しがそれを隠さない */
async function sampleTours(browser, label, ctxOpts) {
  console.log(label);
  const { ctx, page, errors } = await open(browser, ctxOpts, QUIET);
  const env = newEnv('samples', !!ctxOpts.hasTouch, false, ctxOpts.viewport.width >= 760, ctxOpts.viewport);
  await page.goto(BASE);
  await page.waitForFunction(() => window.Tsuzuri && Tsuzuri.App && Tsuzuri.App.route);
  const ids = await page.evaluate(() => Tsuzuri.Tour.toursNow());
  let n = 0;
  for (const id of ids) {
    await page.evaluate((x) => Tsuzuri.Tour.start(x), id);
    for (let guard = 0; guard < 20; guard++) {
      const s = await settled(page);
      if (!s || s.kind === 'end') break;
      n++;
      const m = await page.evaluate(() => {
        const pop = document.querySelector('.tour-pop'); const ring = document.querySelector('.tour-ring');
        const r = pop.getBoundingClientRect(); const rr = ring && !ring.hidden ? ring.getBoundingClientRect() : null;
        const btns = Array.from(pop.querySelectorAll('.tour-actions .btn')).filter((b) => b.getClientRects().length).map((b) => b.getBoundingClientRect());
        const over = rr ? Math.max(0, Math.min(r.right, rr.right) - Math.max(r.left, rr.left)) * Math.max(0, Math.min(r.bottom, rr.bottom) - Math.max(r.top, rr.top)) / Math.max(1, rr.width * rr.height) : 0;
        return { out: r.left < -1 || r.top < -1 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1, ring: !!rr, over, min: Math.min(...btns.map((b) => b.height)), text: pop.textContent, big: rr ? rr.width * rr.height > innerWidth * innerHeight * 0.3 : false, inert: document.getElementById('app').inert };
      });
      const at = `${id} ${s.i + 1}/${s.n}「${s.title}」`;
      if (m.out) env.layout.push(`${at} 吹き出しが画面からはみ出す`);
      if (!m.ring) env.layout.push(`${at} 案内する所が見つからない`);
      if (m.over > (m.big ? 0.75 : 0.02)) env.layout.push(`${at} 吹き出しが、案内する所を${Math.round(m.over * 100)}%隠す`);
      if (env.phone && m.min < 43.5) env.layout.push(`${at} ボタンが小さい（${m.min}px）`);
      if (m.inert) env.layout.push(`${at} アプリを操作できない`);
      for (const w of badWords(env)) if (m.text.includes(w)) env.words.push(`${at}「${w}」`);
      await press(env, page.locator('.tour-pop .tour-next'));
      await page.waitForTimeout(150);
    }
    await page.evaluate(() => Tsuzuri.Tour.stop(true));
  }
  assert(n >= 9 && !env.layout.length && !env.words.length, `見学ツアー（サンプル作品・${n}手順）：どの手順でも案内する所を囲み、吹き出しが画面の中にあってそこを隠さず、言い方が機器に合う` + list(env.layout.concat(env.words)));
  assert(await page.evaluate(() => /サンプル/.test(Tsuzuri.App.project.title)), '見学ツアーは、サンプル作品の上で行う');
  assert(errors.length === 0, 'エラーなし ' + errors.join(' / '));
  await ctx.close();
}

// ───── スマートフォンの地図（レッスンの外） ─────
/** 人と同じく、見えている所を押す。真ん中が吹き出しなどに隠れていれば、見えている所を押す。
 *  押す所が画面のキーボードの下に隠れていれば、先にキーボードをしまう（人がキーボードを閉じてから押すのと同じ） */
async function pressSeen(page, env, loc) {
  const where = () => loc.evaluate((el) => {
    const r = el.getBoundingClientRect();
    const vv = window.visualViewport;
    const top = vv ? vv.offsetTop : 0; const bottom = vv ? vv.offsetTop + vv.height : innerHeight;
    const hit = (x, y) => { const t = document.elementFromPoint(x, y); return !!t && (t === el || el.contains(t)); };
    const inBand = (y) => y > top + 2 && y < bottom - 2;
    const cx = r.left + r.width / 2; const cy = r.top + r.height / 2;
    if (inBand(cy) && hit(cx, cy)) return { center: true };
    for (const fy of [0.1, 0.25, 0.4, 0.6, 0.75, 0.9]) {
      for (const fx of [0.5, 0.3, 0.7]) {
        const x = r.left + r.width * fx; const y = r.top + r.height * fy;
        if (inBand(y) && x > 0 && x < innerWidth && hit(x, y)) return { x, y };
      }
    }
    return { under: r.top >= bottom - 2 };
  });
  let pt = await where();
  if (pt.under && env.kbd) {
    await page.evaluate(() => window.__kbd && window.__kbd.close());
    await page.waitForTimeout(250);
    pt = await where();
  }
  if (pt.x != null) await pressAt(page, env, pt.x, pt.y);
  else await press(env, loc);
}

/** 地図を指でなぞる：選んでいない素材は動かさず、地図が動く */
async function mapSwipe(browser) {
  console.log('スマートフォン：地図を指でなぞる');
  const { ctx, page, errors } = await open(browser, Object.assign({}, devices['iPhone 13']), QUIET);
  await page.goto(BASE);
  await page.getByRole('button', { name: 'サンプル作品を開く' }).tap();
  await page.waitForSelector('.editor-input');
  await page.locator('.nav-item[data-route="map"]').first().tap();
  const selTool = page.locator('.map-tool[data-tool="select"]');
  await selTool.waitFor({ timeout: 15000 });
  await page.waitForTimeout(800);
  await selTool.tap();
  await page.waitForTimeout(300);
  // 地図の真ん中に近い、見えている素材を1つ
  const pick = await page.evaluate(() => {
    const V = Tsuzuri.Views.map; const m = V.current(); const cr = document.querySelector('.map-stage canvas').getBoundingClientRect();
    let best = null;
    for (const s of m.stamps) {
      const r = V.stampRect(s.id);
      if (!r || r.width < 22) continue; // 小さな丘などは、指では隣の物と取り違えやすいので、町・城など大きめの物で確かめる
      const cx = (r.left + r.right) / 2; const cy = (r.top + r.bottom) / 2;
      const d = Math.hypot(cx - (cr.left + cr.width / 2), cy - (cr.top + cr.height / 2));
      if (!best || d < best.d) best = { id: s.id, x: s.x, y: s.y, cx, cy, d };
    }
    return best;
  });
  const cdp = await ctx.newCDPSession(page);
  const swipe = async (x, y, dx, dy) => {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
    for (let i = 1; i <= 8; i++) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x + dx * i / 8, y: y + dy * i / 8 }] }); await page.waitForTimeout(16); }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await page.waitForTimeout(350);
  };
  const st = () => page.evaluate((id) => {
    const V = Tsuzuri.Views.map; const s = V.current().stamps.find((t) => t.id === id); const r = V.stampRect(id);
    return { x: s.x, y: s.y, cx: (r.left + r.right) / 2, cy: (r.top + r.bottom) / 2, sel: V.selection().some((q) => q.k === 'stamp' && q.id === id) };
  }, pick.id);
  await swipe(pick.cx, pick.cy, 60, 30);
  const a = await st();
  assert(a.x === pick.x && a.y === pick.y && !a.sel && Math.abs(a.cx - pick.cx - 60) < 6 && Math.abs(a.cy - pick.cy - 30) < 6,
    `選んでいない素材の上から指でなぞると、素材は動かず、地図が動く（画面の上で ${Math.round(a.cx - pick.cx)}, ${Math.round(a.cy - pick.cy)}px）`);
  await page.touchscreen.tap(a.cx, a.cy);
  await page.waitForTimeout(500);
  // 押した所の物を選ぶ（重なっていれば、上に描かれている物）。選んだ物を、なぞって動かす
  const picked = await page.evaluate(() => Tsuzuri.Views.map.selection());
  assert(picked.length === 1 && picked[0].k === 'stamp', `なぞらずに押すと（タップ）、そこの素材を選ぶ（${JSON.stringify(picked)}）`);
  if (picked.length === 1 && picked[0].k === 'stamp') {
    const stOf = (id) => page.evaluate((i) => {
      const V = Tsuzuri.Views.map; const s = V.current().stamps.find((t) => t.id === i); const r = V.stampRect(i);
      return { x: s.x, cx: (r.left + r.right) / 2, cy: (r.top + r.bottom) / 2, sel: V.selection().some((q) => q.id === i) };
    }, id);
    const b = await stOf(picked[0].id);
    await swipe(b.cx, b.cy, 40, 0);
    const c = await stOf(picked[0].id);
    assert(c.x !== b.x && c.sel, '選んだ素材は、指でなぞると動かせる');
  }
  assert(errors.length === 0, 'エラーなし' + (errors.length ? '：' + errors.join(' / ') : ''));
  await ctx.close();
}

// 地図で地名を打つとき（キーボードが出ている間）：上の道具の帯と下の道具の列をしまい、打っている欄と、選んだ所の地図が見える
async function mapTyping(browser) {
  console.log('スマートフォン（画面のキーボードあり）：地図で地名を打つとき');
  const { ctx, page, errors } = await open(browser, Object.assign({}, devices['iPhone 13']), [QUIET, KBD]);
  await page.goto(BASE);
  await page.getByRole('button', { name: 'サンプル作品を開く' }).tap();
  await page.waitForSelector('.editor-input');
  await page.locator('.nav-item[data-route="map"]').first().tap();
  const tool = page.locator('.map-tool[data-tool="label"]');
  await tool.waitFor({ timeout: 15000 });
  await page.waitForTimeout(800);
  await tool.scrollIntoViewIfNeeded();
  await tool.tap();
  const cv = await page.locator('.map-stage canvas').first().boundingBox();
  await page.touchscreen.tap(cv.x + cv.width * 0.5, cv.y + cv.height * 0.45);
  const field = page.locator('.map-inspector input[type="text"]:visible').first();
  await field.waitFor({ timeout: 5000 });
  const fb = await field.boundingBox();
  await page.touchscreen.tap(fb.x + 20, fb.y + fb.height / 2);
  await page.waitForFunction(() => document.documentElement.classList.contains('kbd-up'), null, { timeout: 5000 }).catch(() => {});
  await page.waitForTimeout(400);
  const st = await page.evaluate(() => {
    const vis = (sel) => { const el = document.querySelector(sel); return !!el && el.getClientRects().length > 0; };
    const vv = window.visualViewport;
    const band = { top: vv.offsetTop, bottom: vv.offsetTop + vv.height };
    const a = document.activeElement;
    const ar = a.getBoundingClientRect();
    const ir = document.querySelector('.map-inspector').getBoundingClientRect();
    const sr = document.querySelector('.map-stage').getBoundingClientRect();
    return {
      up: document.documentElement.classList.contains('kbd-up'), inInsp: !!a.closest('.map-inspector'),
      bars: vis('.map-topbar') || vis('.map-tools'),
      fieldSeen: ar.top >= Math.max(band.top, ir.top) - 1 && ar.bottom <= Math.min(band.bottom, ir.bottom) + 1,
      mapRoom: Math.round(ir.top - Math.max(band.top, sr.top)), band: Math.round(band.bottom - band.top),
    };
  });
  assert(st.up && st.inInsp && !st.bars, '地図で地名を打つ間は、上の道具の帯と下の道具の列をしまう');
  assert(st.fieldSeen, '打っている欄は、キーボードにも道具の列にも隠れず、「詳細」の中に見えている');
  assert(st.mapRoom >= st.band * 0.4, `地図も見えている（キーボードの上 ${st.band}px のうち ${st.mapRoom}px）`);
  await page.evaluate(() => { document.activeElement.blur(); window.__kbd.close(); });
  await page.waitForFunction(() => !document.documentElement.classList.contains('kbd-up'), null, { timeout: 5000 }).catch(() => {});
  assert(await page.locator('.map-tools').isVisible() && await page.locator('.map-topbar').isVisible(), 'キーボードをしまうと、道具の帯と列が戻る');
  assert(errors.length === 0, 'エラーなし' + (errors.length ? '：' + errors.join(' / ') : ''));
  await ctx.close();
}


// ───── その場のヒント ─────
/** その場のヒント（js/tips.js） */
async function tipsRun(browser, label, ctxOpts, kbd) {
  console.log(label);
  const { ctx, page, errors } = await open(browser, ctxOpts, kbd ? KBD : undefined);
  await page.addInitScript(() => {
    try {
      if (!sessionStorage.getItem('seeded')) {
        localStorage.setItem('tsuzuri.tourAutoStarted', 'true'); localStorage.setItem('tsuzuri.tutorialVer', '4'); localStorage.setItem('tsuzuri.tourOffered', 'true');
        sessionStorage.setItem('seeded', '1');
      }
    } catch (e) { /* なし */ }
  });
  const env = { phone: !!ctxOpts.hasTouch, kbd: !!kbd, wide: ctxOpts.viewport.width >= 760 };
  env.navLeft = navLeftOf(ctxOpts.viewport);
  // ヒントとヒントの間（3分）を待ったことにする
  const later3min = () => page.evaluate(() => localStorage.setItem('tsuzuri.tipsLast', '0'));
  const go = async (route) => { await later3min(); await page.evaluate((r) => Tsuzuri.App.navigate(r), route); };
  const tipInfo = () => page.evaluate(() => {
    const p = document.querySelector('.tip-pop');
    if (!p) return null;
    const r = p.getBoundingClientRect();
    const ring = document.querySelector('.tip-ring');
    const rr = ring && !ring.hidden ? ring.getBoundingClientRect() : null;
    const T = Tsuzuri.Tips.TIPS.find((t) => t.id === p.dataset.tip);
    const el = T.at();
    const er = el.getBoundingClientRect();
    const vv = window.visualViewport;
    const band = { top: vv.offsetTop, bottom: vv.offsetTop + vv.height };
    const nav = document.getElementById('sidebar');
    const nr = nav && nav.getClientRects().length ? nav.getBoundingClientRect() : null;
    const ov = (a, b) => Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1 && Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1;
    const cx = er.left + er.width / 2; const cy = er.top + er.height / 2;
    const arrow = p.querySelector('.tip-arrow');
    return {
      id: p.dataset.tip, docked: p.classList.contains('docked'), text: p.textContent,
      inView: r.left >= -1 && r.right <= innerWidth + 1 && r.top >= band.top - 1 && r.bottom <= band.bottom + 1,
      coversTarget: ov(r, er),
      ringOnTarget: !!rr && cx >= rr.left && cx <= rr.right && cy >= rr.top && cy <= rr.bottom,
      overNav: !!nr && nr.width >= innerWidth * 0.8 && ov(r, nr),
      arrow: arrow && !arrow.hidden ? arrow.className : '',
      minBtn: Math.min(...Array.from(p.querySelectorAll('.tip-actions .btn')).map((b) => b.getBoundingClientRect().height)),
      focusInTip: p.contains(document.activeElement),
      role: p.getAttribute('role'),
    };
  });
  const words = [];
  const checkTip = (t, what) => {
    const bad = [];
    if (!t.inView) bad.push('画面の外');
    if (t.coversTarget) bad.push('指す所を隠す');
    if (!t.ringOnTarget) bad.push('輪で囲んでいない');
    if (t.overNav) bad.push('下の列に重なる');
    if (t.focusInTip) bad.push('フォーカスを奪う');
    if (env.phone && (!t.docked || t.minBtn < 44)) bad.push(`下の端に置いていない／ボタンが小さい（${Math.round(t.minBtn)}px）`);
    if (!env.phone && (t.docked || !/below|above/.test(t.arrow))) bad.push('そばに置いて矢印で指していない');
    for (const w of badWords(env)) if (t.text.includes(w)) words.push(`${what}「${w}」`);
    return bad;
  };
  const seen = () => page.evaluate(() => JSON.parse(localStorage.getItem('tsuzuri.tipsSeen') || '[]'));
  const noTipFor = async (ms) => { await page.waitForTimeout(ms); return page.evaluate(() => Tsuzuri.Tips.current()); };

  await page.goto(BASE);
  await page.waitForFunction(() => window.Tsuzuri && Tsuzuri.App && Tsuzuri.App.route === 'home' && !document.getElementById('boot'));
  // 作品の一覧：自分の作品がまだないので、「新しい作品」のヒント（画面を開いて少し待ってから）
  await page.waitForSelector('.tip-pop[data-tip="home-new"]', { timeout: 6000 });
  await page.waitForTimeout(250);
  let t = await tipInfo();
  let bad = checkTip(t, '作品の一覧');
  const live = await page.evaluate(() => (document.querySelector('.tip-live') || {}).textContent || '');
  assert(!bad.length && t.role === 'dialog' && /ヒント：あなたの作品を作る/.test(live), `作品の一覧で、はじめに「新しい作品」のヒントを出す：${env.phone ? '下の列のすぐ上' : 'そば'}に置き、その所を輪で囲み、読み上げでも知らせる（フォーカスは動かさない）` + list(bad));
  await press(env, page.locator('.tip-pop .tip-ok'));
  assert(!(await page.evaluate(() => Tsuzuri.Tips.current())) && (await seen()).includes('home-new'), '「わかった」で閉じ、そのヒントはもう出さない');
  await later3min();
  await page.reload();
  await page.waitForFunction(() => window.Tsuzuri && Tsuzuri.App && Tsuzuri.App.route === 'home' && !document.getElementById('boot'));
  assert(!(await noTipFor(2600)), '開き直しても、閉じたヒントは出さない');

  // 自分の作品を作る → 何も書いていない本文の画面では、ヒントを出さない（書き始めるのを止めない）
  await press(env, page.getByRole('button', { name: '新しい作品' }).first());
  await page.locator('.modal-overlay input').fill('星の旅');
  await press(env, page.locator('.modal-overlay .modal-footer .btn-primary'));
  await page.waitForFunction(() => Tsuzuri.App.route === 'write' && Tsuzuri.App.project && Tsuzuri.App.project.title === '星の旅');
  await later3min();
  assert(!(await noTipFor(2600)), '何も書いていない本文の画面では、ヒントを出さない（書き始めるのを止めない）');
  // 書く（スマートフォンではキーボードが出る）。打っている間・キーボードが出ている間は出さない
  await pressSeen(page, env, page.locator('.editor-input'));
  await page.keyboard.type('彼は朝ごはんを食べれる。。', { delay: 20 });
  await later3min();
  assert(!(await noTipFor(2600)), env.kbd ? 'キーボードが出ている間は、ヒントを出さない' : '文字を打っている間（手を止めて数秒たつまで）は、ヒントを出さない');
  if (env.kbd) {
    await page.evaluate(() => { document.activeElement.blur(); window.__kbd.close(); });
  }
  // 手を止めると、波線のヒント（波線を輪で囲む）
  await page.waitForSelector('.tip-pop[data-tip="write-wavy"]', { timeout: 9000 });
  await page.waitForTimeout(250);
  t = await tipInfo();
  bad = checkTip(t, '波線');
  assert(!bad.length && new RegExp(env.phone ? '押すと' : 'クリックすると').test(t.text), '手を止めると、波線のヒントを出す（波線を輪で囲み、言い方は機器に合わせる）' + list(bad));
  // 外を押すと、閉じるだけ（押した所はそのまま使える。ヒントは、またいつか出す）
  const sheet = await page.locator('.editor-sheet').boundingBox();
  await pressAt(page, env, sheet.x + sheet.width * 0.5, sheet.y + Math.min(sheet.height - 10, 260));
  await page.waitForTimeout(300);
  const afterOut = await page.evaluate(() => ({ tip: Tsuzuri.Tips.current(), focus: document.activeElement === document.querySelector('.editor-input'), seen: JSON.parse(localStorage.getItem('tsuzuri.tipsSeen') || '[]') }));
  assert(!afterOut.tip && afterOut.focus && !afterOut.seen.includes('write-wavy'), 'ヒントの外を押すと閉じ、押した所（本文）はそのまま使える。閉じただけなので、またいつか出す');
  if (env.kbd) await page.evaluate(() => { document.activeElement.blur(); window.__kbd.close(); });
  else await page.evaluate(() => document.activeElement.blur());
  await go('home');
  await page.waitForTimeout(200);
  await go('write');
  await page.waitForSelector('.tip-pop[data-tip="write-wavy"]', { timeout: 9000 });
  // ヒントが指す所（波線）を押すと、閉じて、もう出さない
  const mk = await page.evaluate(() => { const m = document.querySelector('.editor-backdrop mark'); const r = m.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
  await pressAt(page, env, mk.x, mk.y);
  await page.waitForTimeout(400);
  const used = await page.evaluate(() => ({ tip: Tsuzuri.Tips.current(), bar: !!document.querySelector('.issue-bar:not([hidden])'), seen: JSON.parse(localStorage.getItem('tsuzuri.tipsSeen') || '[]') }));
  assert(!used.tip && used.bar && used.seen.includes('write-wavy'), 'ヒントが指す所（波線）を押すと、閉じて、直し方の案が出る。そのヒントはもう出さない');
  if (env.kbd) await page.evaluate(() => { document.activeElement.blur(); window.__kbd.close(); });
  else await page.evaluate(() => document.activeElement.blur());

  // レッスンの間は出さない
  await page.evaluate(() => Tsuzuri.Tour.start('fix'));
  await pageUp(page, 'fix', 0);
  await later3min();
  const onPage = await noTipFor(2600);
  await tryIt(page, env);
  await go('lore');
  assert(!onPage && !(await noTipFor(2600)), 'レッスンの間は（大きな説明でも、やってみている間でも）、ヒントを出さない');
  await page.evaluate(() => Tsuzuri.Tour.stop(true));
  // 自分の作品に戻って、設定資料：まだ何も登録していないので「追加」のヒント
  await page.evaluate(async () => { const own = (await Tsuzuri.Store.listProjects()).find((m) => m.title === '星の旅'); await Tsuzuri.App.openProject(own.id); });
  await go('lore');
  await page.waitForSelector('.tip-pop[data-tip="lore-add"]', { timeout: 9000 });
  await page.waitForTimeout(250);
  t = await tipInfo();
  bad = checkTip(t, '設定資料');
  assert(!bad.length, '設定資料（まだ何もない）では、「追加」のヒントを出す' + list(bad));
  // 「ヒントを出さない」：ほかのヒントも出さない
  await press(env, page.locator('.tip-pop .tip-off'));
  await page.waitForTimeout(300);
  const off = await page.evaluate(() => ({ off: localStorage.getItem('tsuzuri.tipsOff'), toast: document.querySelector('#toast') ? document.querySelector('#toast').textContent : '', tip: Tsuzuri.Tips.current() }));
  await go('map');
  assert(off.off === 'true' && !off.tip && /使い方/.test(off.toast) && !(await noTipFor(2600)), '「ヒントを出さない」で閉じ、ほかの画面でも出さなくなる（「使い方」からまた出せると知らせる）');
  // 使い方の一覧で、また出す・もう一度はじめから（ヒントの記録だけを消す。作品と設定は変わらない）
  const snap = () => page.evaluate(async () => JSON.stringify([(await Tsuzuri.Store.listProjects()).map((m) => m.title).sort(), localStorage.getItem('tsuzuri.settings'), localStorage.getItem('tsuzuri.toursDone')]));
  const before = await snap();
  await page.evaluate(() => Tsuzuri.Tour.menu());
  const menu = modalOf(page, '使い方');
  await menu.waitFor();
  assert(!(await menu.locator('.tips-toggle').isChecked()), '使い方の一覧の「その場のヒントを出す」が、止めた状態になっている');
  await press(env, menu.locator('.tips-toggle'));
  await press(env, menu.locator('.tips-reset'));
  await page.waitForTimeout(300);
  const reset = await page.evaluate(() => ({ off: localStorage.getItem('tsuzuri.tipsOff'), seen: localStorage.getItem('tsuzuri.tipsSeen'), shown: localStorage.getItem('tsuzuri.tipsShown'), last: localStorage.getItem('tsuzuri.tipsLast') }));
  const after = await snap();
  assert(reset.off === 'false' && reset.seen === null && reset.shown === null && reset.last === null && after === before, '「その場のヒントを出す」で、また出せる。「もう一度はじめから」は、ヒントの記録だけを消す（作品・設定・終えたレッスンはそのまま）');
  await press(env, menu.locator('.modal-header [title="閉じる"]').first());
  await page.waitForTimeout(200);
  await go('home');
  await page.waitForTimeout(200);
  await go('map');
  await page.waitForSelector('.tip-pop[data-tip="map-new"]', { timeout: 9000 });
  await page.waitForTimeout(250);
  t = await tipInfo();
  bad = checkTip(t, '地図');
  assert(!bad.length, 'もう一度はじめからにすると、地図（まだない）で「新しい地図」のヒントを出す' + list(bad));
  assert(!words.length, 'ヒントの言い方が機器に合っている' + list(words));
  assert(errors.length === 0, 'エラーなし ' + errors.join(' / '));
  await ctx.close();
}



// ───── 「簡単に」か「全部を順番に見る」か（要望：最初に選んでもらう・続きから・設定からも） ─────
async function runAll(browser, label, ctxOpts) {
  console.log(label);
  const { ctx, page, errors } = await open(browser, ctxOpts, QUIET);
  const env = newEnv('runall', !!ctxOpts.hasTouch, false, ctxOpts.viewport.width >= 760, ctxOpts.viewport);
  await page.goto(BASE);
  await ready(page);
  // 順番：機能ごとに「見せる（見学ツアー）」と「やってみる（体験レッスン）」が交互に来る
  const info = await page.evaluate(() => {
    const T = Tsuzuri.Tour;
    const list = T.runList();
    return {
      list,
      unknown: list.filter((k) => !T.LESSONS[k]),
      lessons: list.filter((k) => T.LESSONS[k].mode !== 'sample').length,
      tours: list.filter((k) => T.LESSONS[k].mode === 'sample').length,
      phoneOnly: list.includes('handy'),
      first: T.runNext(null),
    };
  });
  assert(info.list.length >= 15 && !info.unknown.length && info.lessons >= 8 && info.tours >= 7,
    `「全部を順番に見る」の順番（${info.list.length} 個：やってみる ${info.lessons}・見せる ${info.tours}）は、どれもあるレッスン` + list(info.unknown));
  assert(info.phoneOnly === !!ctxOpts.hasTouch, `その機器で使えるものだけを並べる（スマートフォンだけのレッスン：${info.phoneOnly ? '入れる' : '入れない'}）`);
  assert(info.first === info.list[0], `はじめは1つ目（${info.first}）から始める`);
  // 途中まで終えていたら、続きから
  const next = await page.evaluate(() => {
    const T = Tsuzuri.Tour;
    const list = T.runList();
    localStorage.setItem('tsuzuri.toursDone', JSON.stringify(list.slice(0, 3)));
    return { after: T.runNext(list[2]), fresh: T.runNext(null), left: T.runLeft(), all: list.length, id4: list[3] };
  });
  assert(next.after === next.id4 && next.fresh === next.id4 && next.left === next.all - 3,
    `終えた分は飛ばして、続きから進む（残り ${next.left} / ${next.all} 個）`);
  // 「使い方」の一覧にボタンがあり、押すと続きから始まる
  await page.evaluate(() => { Tsuzuri.Tour.menu(); });
  await page.waitForSelector('.tour-run');
  const runBtn = await page.evaluate(() => document.querySelector('.tour-run').textContent.trim());
  assert(/順番に見る/.test(runBtn) && /\d/.test(runBtn), `「使い方」に「${runBtn}」のボタンがある`);
  await press(env, page.locator('.tour-run'));
  await page.waitForTimeout(800);
  const started = await settled(page);
  assert(started && started.id === next.id4, `押すと、続きの「${next.id4}」から始まる（${started ? started.id : 'はじまらない'}）`);
  // 見学ツアーを1つ終えると、次の1つへ進める（見せる → やってみる → 次へ）
  const tourId = info.list.find((k) => /^tour-/.test(k));
  await page.evaluate(() => { Tsuzuri.Tour.stop(true); localStorage.setItem('tsuzuri.toursDone', JSON.stringify([])); });
  await page.evaluate((x) => Tsuzuri.Tour.start(x), tourId);
  for (let guard = 0; guard < 20; guard++) {
    const st = await settled(page);
    if (!st || st.kind === 'end') break;
    if (!(await page.locator('.tour-pop .tour-next').count())) break;
    await press(env, page.locator('.tour-pop .tour-next'));
    await page.waitForTimeout(150);
  }
  const end = await page.evaluate(() => {
    const pop = document.querySelector('.tour-pop.tour-end');
    const nx = pop && pop.querySelector('.tour-next');
    return { end: !!pop, next: nx ? nx.textContent.trim() : null };
  });
  const afterTour = await page.evaluate((x) => { const T = Tsuzuri.Tour; const nid = T.runNext(x); return nid ? T.LESSONS[nid].title : null; }, tourId);
  assert(end.end && end.next === `次：${afterTour}`, `見学を終えると、次の「${afterTour}」へ進める（${end.next}）`);
  // 「簡単に」：その場のヒントを出して、案内は閉じる
  const easy = await page.evaluate(() => { Tsuzuri.Tour.runEasy(); return { on: Tsuzuri.Tour.runOn(), tips: Tsuzuri.Tips ? Tsuzuri.Tips.enabled() : true, open: !!document.querySelector('.tour-page') }; });
  assert(!easy.on && easy.tips && !easy.open, '「簡単に」を選ぶと、順番に見るのをやめて、その場のヒントを出す');
  assert(errors.length === 0, 'エラーなし ' + errors.join(' / '));
  await ctx.close();
}

(async () => {
  const browser = await chromium.launch();
  const only = (process.env.E2E_ONLY || '').split(',').filter(Boolean);
  const run = (k) => !only.length || only.includes(k);
  const phone = (n) => Object.assign({}, devices[n]);
  const PC = { viewport: { width: 1280, height: 820 } };
  try {
    if (run('desktop')) await textCheck(browser);
    if (run('desktop')) await fullRun(browser, 'desktop', 'パソコン：全レッスンを、画面の指示のとおりに行う', { viewport: { width: 1366, height: 860 } });
    if (run('phone')) await fullRun(browser, 'phone', 'スマートフォン（画面のキーボードあり）：全レッスンを、画面の指示のとおりに行う', phone('iPhone 13'), { kbd: true });
    if (run('narrow')) await fullRun(browser, 'narrow', '幅の狭いスマートフォン（320px・画面のキーボードあり）：全レッスンを、画面の指示のとおりに行う', phone('Galaxy S9+'), { kbd: true });
    if (run('sideways')) await fullRun(browser, 'sideways', '横にしたスマートフォン（画面のキーボードあり）：字を書くレッスンを、画面の指示のとおりに行う', phone('Galaxy S9+ landscape'), { kbd: true, lessons: ['basics', 'fix', 'lore'] });
    if (run('tablet')) await fullRun(browser, 'tablet', 'タブレット（つないだキーボードで書く）：全レッスンを、画面の指示のとおりに行う', phone('iPad Mini'));
    if (run('words')) await words(browser, '書く言葉の見分け方（パソコン）', PC);
    if (run('words')) await words(browser, '書く言葉の見分け方（スマートフォン・画面のキーボードあり）', phone('Pixel 7'), true);
    if (run('flow')) await flowPc(browser);
    if (run('flow')) await flowPhone(browser, '説明の出し入れ（スマートフォン・画面のキーボードあり）', phone('iPhone 13'));
    if (run('demos')) await demos(browser, 'お手本（パソコン）', PC);
    if (run('demos')) await demos(browser, 'お手本（スマートフォン）', phone('Pixel 7'), true);
    if (run('map')) await mapSwipe(browser);
    if (run('map')) await mapTyping(browser);
    if (run('existing')) await existingUser(browser);
    if (run('renewed')) await renewedV3(browser);
    if (run('later')) await later(browser);
    if (run('tips')) await tipsRun(browser, 'その場のヒント（パソコン）', PC);
    if (run('tips')) await tipsRun(browser, 'その場のヒント（スマートフォン・画面のキーボードあり）', phone('iPhone 13'), true);
    if (run('runall')) await runAll(browser, '「簡単に」か「全部を順番に見る」か（パソコン）', PC);
    if (run('runall')) await runAll(browser, '「簡単に」か「全部を順番に見る」か（スマートフォン）', phone('Pixel 7'));
    if (run('samples')) await sampleTours(browser, '見学ツアー（パソコン）', PC);
    if (run('samples')) await sampleTours(browser, '見学ツアー（スマートフォン）', phone('Pixel 7'));
    console.log('すべて成功');
  } catch (e) {
    console.error(e.message);
    process.exitCode = 1;
  } finally {
    await browser.close();
  }
})();
