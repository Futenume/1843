// 使い方（体験レッスン）の確認（任意）。Playwright が必要です。
//   python3 -m http.server 8765 &   （リポジトリ直下で）
//   node tests/e2e-tour.js
// 体験レッスンを、人と同じように「押す・書く」で最初から最後まで行い、パソコンとスマートフォンの両方で確かめる。
//  - どの手順も、輪で囲んだ所が、次に押す所（書く所）になっている
//  - できたら「できました」と出て、次の手順へ進む
//  - 吹き出しは画面の中にあり、囲んだ所を隠さない。矢印は囲んだ所を指す。スマートフォンではボタンが44px以上
//  - 言い方が機器に合っている（スマートフォンで「クリック」「ドラッグ」と書かない など）
//  - 練習は「練習帳」の中で行い、自分の作品は変わらない。案内のやり直し（リセット）で作品と設定は消えない
//  - 練習帳を消すときは、確かめてからごみ箱へ移す（30日間は戻せる）
//  - スマートフォンで画面のキーボードが出ている間も、吹き出しは見えている所の中の小さな帯になり、書いている行と押す所を隠さない
//    （文字を打つ手順は、ひとことだけの1行の帯。キーボードは tests/fake-keyboard.js でまねる。E2E_ONLY=kbd でこれだけ）
//  - はじめて開くと、1分で終わる最初の練習（本文・「」・プレビュー）をすすめる。終わると「自分の作品を書く」「ほかのレッスンを見る」
//  - 前の版を使っていた端末には、一度だけ「新しくしました」と知らせる（終えたレッスンの記録・作品・設定は消さない）
//  - その場のヒント（js/tips.js）：その所を輪で囲み、画面の中・下の列の上に出す。わかった／ヒントを出さない／外を押すと閉じる。
//    文字を打っている間・キーボードが出ている間・レッスンの間は出さない。「もう一度はじめから」はヒントの記録だけを消す（E2E_ONLY=tips）
//  - 説明の文がわかりやすい：押すボタンの絵（{{絵:名前}}）はアプリにある絵、ことばの説明はどれも書いてある、
//    1文は100字まで・読点（、）は3つまで（textlint-ja の目安）。「困ったとき」で、待たずに助言が出る
//  - 「できました」のあと自動で次へ進むのは、カードを押すと止まり、「使い方」で止めておける（E2E_ONLY=auto）
const { chromium, devices } = require('playwright');
const fs = require('fs');
const path = require('path');
const KBD = fs.readFileSync(path.join(__dirname, 'fake-keyboard.js'), 'utf8');

const BASE = process.env.BASE_URL || 'http://127.0.0.1:8765/index.html';
function assert(cond, msg) {
  if (!cond) throw new Error('確認失敗: ' + msg);
  console.log('  ✓ ' + msg);
}
const list = (a) => (a.length ? '（' + a.join('、') + '）' : '');

// スマートフォンの案内に出てはいけない、パソコンだけの言い方（とその逆）
const PC_ONLY = ['左の列', '右のパネル', 'ホイール', 'Ctrl', 'クリック', 'ドラッグ', 'Esc', 'スペースキー'];
const PHONE_ONLY = ['いちばん下の列', '2本指', '長押し', '指で'];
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
const CARD_TEXT = '.tour-pop .tour-text > p, .tour-pop .tour-text li, .tour-pop .tour-hint, .tour-pop .tour-word dd';

async function open(browser, ctxOpts, init) {
  const ctx = await browser.newContext(ctxOpts);
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
  await page.route(/wik(ipedia|tionary)\.org/, (r) => r.abort());
  if (init) await page.addInitScript(init);
  return { ctx, page, errors };
}

const state = (page) => page.evaluate(() => Tsuzuri.Tour.state());
/** 手順が出そろう（読み込み中でなく、吹き出しが動き終わる）まで待つ */
async function settled(page) {
  await page.waitForFunction(() => { const s = Tsuzuri.Tour.state(); return !s || s.kind !== 'loading'; }, null, { timeout: 20000 });
  await page.waitForTimeout(380);
  return state(page);
}
/** 指で押す（スマートフォン）／クリックする（パソコン） */
async function press(env, loc) {
  // キーボードが出ていて、押す所（下の列など）がしまわれているときは、人と同じく先にキーボードをしまう
  if (env.kbd && !(await loc.first().isVisible())) await showChrome(loc.page());
  if (env.phone) await loc.tap(); else await loc.click();
}
async function pressAt(page, env, x, y) {
  if (env.phone) await page.touchscreen.tap(x, y); else await page.mouse.click(x, y);
}
/** 輪で囲んだ所が、これから押す所か確かめてから押す */
async function pressRinged(page, env, loc, label) {
  if (env.kbd && !(await loc.first().isVisible())) await showChrome(page);
  await loc.first().waitFor({ state: 'visible', timeout: 10000 });
  await page.waitForTimeout(300); // 輪が動き終わるまで
  const res = await loc.first().evaluate((el) => {
    const ring = document.querySelector('.tour-ring');
    const a = document.activeElement;
    const typingHere = a && (a.tagName === 'TEXTAREA' || a.tagName === 'INPUT') && (el === a || el.contains(a) || a.contains(el)) && matchMedia('(pointer: coarse)').matches;
    if (!ring || ring.hidden) return typingHere ? 'ok' : '輪が出ていない';
    const r = ring.getBoundingClientRect(); const b = el.getBoundingClientRect();
    // 見えている部分の真ん中
    const l = Math.max(b.left, 0); const t = Math.max(b.top, 0); const rr = Math.min(b.right, innerWidth); const bb = Math.min(b.bottom, innerHeight);
    const x = (l + rr) / 2; const y = (t + bb) / 2;
    return x >= r.left - 1 && x <= r.right + 1 && y >= r.top - 1 && y <= r.bottom + 1 ? 'ok' : `輪の外 (${Math.round(x)},${Math.round(y)}) 輪[${Math.round(r.left)},${Math.round(r.top)}-${Math.round(r.right)},${Math.round(r.bottom)}]`;
  });
  if (res !== 'ok') env.ringMiss.push(`${env.where}「${label}」${res}`);
  await pressSeen(page, env, loc.first());
}
/** キーボードが出ている間は、上の帯・下の列・道具の列をしまっている。案内の「キーボードをしまう」（なければ「完了」）を押して出す */
async function showChrome(page) {
  await page.waitForTimeout(300);
  const away = page.locator('.tour-away-btn', { hasText: 'キーボードをしまう' });
  const done = page.locator('.kbd-close');
  if (await away.isVisible()) await away.tap();
  else if (await done.isVisible()) await done.tap();
  else if (await page.evaluate(() => document.documentElement.classList.contains('kbd-up'))) {
    // 案内も「完了」もない画面：キーボードの「閉じる」を押したのと同じ（欄から出て、キーボードをしまう）
    await page.evaluate(() => { const a = document.activeElement; if (a && a.blur) a.blur(); if (window.__kbd) window.__kbd.close(); });
  } else return;
  await page.waitForFunction(() => !document.documentElement.classList.contains('kbd-up'), null, { timeout: 5000 }).catch(() => {});
  await page.waitForTimeout(300);
}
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
/** 輪で囲んだ所に (x, y) が入っているか */
async function ringHas(page, env, x, y, label) {
  const ok = await page.evaluate(([px, py]) => {
    const ring = document.querySelector('.tour-ring');
    if (!ring || ring.hidden) return false;
    const r = ring.getBoundingClientRect();
    return px >= r.left - 1 && px <= r.right + 1 && py >= r.top - 1 && py <= r.bottom + 1;
  }, [x, y]);
  if (!ok) env.ringMiss.push(`${env.where}「${label}」輪の外`);
}
const nav = (route, label) => (page, env) => pressRinged(page, env, page.locator(`.nav-item[data-route="${route}"]`), label);
const modalOf = (page, title) => page.locator('.modal-overlay').filter({ has: page.locator('.modal-header h2', { hasText: title }) }).last();
/** 地図のうち、ほかの物に隠れていない所を探す */
const mapSpot = (page) => page.evaluate(() => {
  const cv = document.querySelector('.map-stage .map-canvas');
  const r = cv.getBoundingClientRect();
  for (const fy of [0.45, 0.35, 0.55, 0.25, 0.65, 0.2, 0.75, 0.15, 0.85]) {
    for (const fx of [0.5, 0.42, 0.58, 0.34, 0.66]) {
      const x = r.left + r.width * fx; const y = r.top + r.height * fy;
      if (x > 0 && y > 0 && x < innerWidth && y < innerHeight && document.elementFromPoint(x, y) === cv) return { x, y };
    }
  }
  return null;
});
/** 本文の中の文字を選ぶ（パソコンのドラッグ・スマートフォンの長押しで選ぶのと同じ） */
const selectInBody = (page, word) => page.evaluate((w) => {
  const ta = document.querySelector('.editor-input');
  const i = ta.value.indexOf(w);
  ta.focus();
  ta.setSelectionRange(i, i + w.length);
  ta.dispatchEvent(new Event('select', { bubbles: true }));
  return i;
}, word);
const caretToEnd = (page) => page.evaluate(() => { const ta = document.querySelector('.editor-input'); ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length); });

/** 画面のキーボードが出ている間の、吹き出しの様子（見えている所・打っている所・輪で囲んだ所との重なり） */
const kbdState = (page) => page.evaluate(() => {
  const pop = document.querySelector('.tour-pop');
  const p = pop.getBoundingClientRect();
  const vv = window.visualViewport;
  const band = { top: vv.offsetTop, bottom: vv.offsetTop + vv.height };
  const a = document.activeElement;
  const fr = a && a !== document.body ? a.getBoundingClientRect() : null;
  // 打っている所：大きな欄（本文など）ならカーソルのある行、小さな欄なら欄そのもの
  const zone = fr && fr.height < (band.bottom - band.top) * 0.4 ? { top: fr.top, bottom: fr.bottom } : window.__kbd.caret();
  const ringEl = document.querySelector('.tour-ring');
  const ring = ringEl && !ringEl.hidden ? ringEl.getBoundingClientRect() : null;
  const ov = (r) => !!r && Math.min(r.bottom, p.bottom) - Math.max(r.top, p.top) > 1 && Math.min(r.right, p.right) - Math.max(r.left, p.left) > 1;
  const ringIn = ring && ring.bottom > band.top && ring.top < band.bottom;
  const st = Tsuzuri.Tour.state();
  const kb = document.querySelector('.kbd-bar');
  const kr = kb && kb.getClientRects().length ? kb.getBoundingClientRect() : null;
  const floor = kr && kr.height ? kr.top : band.bottom;
  return {
    coversBar: !!kr && kr.height > 0 && ov(kr),
    open: window.__kbd.isOpen(), cls: pop.className, h: Math.round(p.height), top: Math.round(p.top), bottom: Math.round(p.bottom),
    band: { top: Math.round(band.top), bottom: Math.round(band.bottom) }, pan: window.__kbd.pan(),
    inBand: p.top >= band.top - 1 && p.bottom <= band.bottom + 1,
    nearKbd: p.bottom >= floor - 24,
    zone: zone && { top: Math.round(zone.top), bottom: Math.round(zone.bottom) },
    coversCaret: !!zone && Math.min(zone.bottom, p.bottom) - Math.max(zone.top, p.top) > 1,
    coversRing: !!ringIn && ring.width * ring.height < innerWidth * (band.bottom - band.top) * 0.25 && ov(ring),
    kind: st && st.kind,
  };
});
/** 打っている間に確かめる：吹き出しは見えている所の中の小さな帯で、打っている所と、輪で囲んだ所（押す所）を隠さない */
async function kbdCheck(page, env, what) {
  await page.waitForTimeout(260);
  const m = await kbdState(page);
  const tag = `${env.where}${what}`;
  if (!m.open) { env.kbdIssues.push(`${tag}：キーボードが出ていない`); return; }
  if (!m.inBand) env.kbdIssues.push(`${tag}：吹き出しが、見えている所の外（${m.top}〜${m.bottom}、見えている所 ${m.band.top}〜${m.band.bottom}）`);
  if (m.coversCaret) env.kbdIssues.push(`${tag}：打っている所を隠す（吹き出し ${m.top}〜${m.bottom}、打っている所 ${m.zone.top}〜${m.zone.bottom}）`);
  if (m.coversRing) env.kbdIssues.push(`${tag}：輪で囲んだ所（押す所）を隠す`);
  if (m.coversBar) env.kbdIssues.push(`${tag}：キーボードのすぐ上の記号の列を隠す`);
  if (m.h > 100) env.kbdIssues.push(`${tag}：吹き出しが大きい（${m.h}px）`);
  // 文字を打つ手順の帯は、ひとことだけの1行（「できました」は2行まで）
  if (/\bkbd\b/.test(m.cls)) {
    env.kbdPills = (env.kbdPills || 0) + 1;
    if (m.h > 64) env.kbdIssues.push(`${tag}：1行の帯が高い（${m.h}px）`);
  }
  env.kbdChecks = (env.kbdChecks || 0) + 1;
}
/** 文字を打つ（画面のキーボードのまねがあるときは、打った直後の吹き出しを確かめる） */
async function typeIn(page, env, text) {
  await page.keyboard.type(text);
  if (env.kbd) await kbdCheck(page, env, `「${text}」を打っている間`);
}

// ───── 手順ごとの操作（人がすること） ─────
const ACTIONS = {
  basics: {
    '本文を書いてみよう': async (page, env) => {
      await pressRinged(page, env, page.locator('.editor-input'), '本文');
      await typeIn(page, env, '空は高く、風は冷たかった。');
      if (env.phone) {
        // 打っている間は、細い帯になって、書いている所を隠さない（キーボードが出ているときは、ひとことだけの1行の帯）
        await page.waitForTimeout(300);
        const cls = await page.evaluate(() => document.querySelector('.tour-pop').className);
        env.slimWhileTyping = env.kbd ? /\bkbd\b/.test(cls) : /\bslim\b/.test(cls);
      }
    },
    '会話を「」で書く': async (page, env) => {
      await pressRinged(page, env, page.locator('[title="鉤括弧"]:visible'), '「」');
      await typeIn(page, env, 'おはよう');
    },
    'ルビ（ふりがな）を振る': async (page, env) => {
      await selectInBody(page, '空');
      await pressRinged(page, env, page.locator('[title^="ルビを振る"]:visible'), 'ルビ');
      const dlg = page.locator('.modal-overlay').last();
      await dlg.locator('input[aria-label="読み（ルビ）"]').waitFor();
      await page.waitForTimeout(400);
      // 選んだ字が親文字の欄に入っている
      env.rubyBase = await dlg.locator('input[aria-label^="親文字"]').inputValue();
      // スマートフォンでは、字を打つダイアログは画面の上の方に出る（キーボードの裏に隠れない）
      env.rubyDlgTop = await dlg.locator('.modal').evaluate((m) => (innerWidth < 760 ? m.getBoundingClientRect().top / innerHeight : 0));
      // 読みを聞くダイアログの間は、吹き出しを小さくたたむ（ダイアログに重ねない）
      env.minDuringDialog = await page.evaluate(() => document.querySelector('.tour-pop').classList.contains('min'));
      await press(env, dlg.locator('input[aria-label="読み（ルビ）"]'));
      await typeIn(page, env, 'そら');
      await press(env, dlg.locator('.modal-footer .btn-primary'));
    },
    '新しい話を足す': async (page, env) => {
      if (!(await page.locator('[title="新しい話を追加"]').isVisible())) await pressRinged(page, env, page.locator('[title="話の一覧を表示/隠す"]'), '話の一覧');
      await pressRinged(page, env, page.locator('[title="新しい話を追加"]'), '＋');
    },
    '話に名前を付ける': async (page, env) => {
      const inp = page.locator('.chapter-title-input');
      await pressRinged(page, env, inp, '話のタイトル');
      await inp.selectText();
      await typeIn(page, env, '旅立ち');
    },
    '話を切り替える': async (page, env) => {
      if (!(await page.locator('.chapter-list .chapter-item').first().isVisible())) await pressRinged(page, env, page.locator('[title="話の一覧を表示/隠す"]'), '話の一覧');
      await pressRinged(page, env, page.locator('.chapter-list .chapter-item').first(), '最初の話');
    },
    '保存はいつも自動': async (page, env) => {
      if (env.phone) return;
      // 「戻る」：1つ前の手順（もうできている手順も）に戻れる。「とばす」で元の手順へ
      await press(env, page.locator('.tour-pop .tour-back'));
      const s = await settled(page);
      env.back = s && s.title === '話を切り替える';
      await press(env, page.locator('.tour-pop .tour-skip'));
      const s2 = await settled(page);
      env.back = env.back && s2 && s2.title === '保存はいつも自動';
    },
    '読者の見え方で読む': async (page, env) => {
      const inBar = page.locator('[title^="プレビュー（読者の見え方で表示"]');
      await pressRinged(page, env, (await inBar.first().isVisible()) ? inBar : page.locator('[title^="プレビュー"]:visible'), 'プレビュー');
    },
    'プレビューを閉じる': (page, env) => pressRinged(page, env, page.locator('.pv-overlay [title^="閉じる"]'), 'プレビューを閉じる'),
  },
  fix: {
    '波線を押す': async (page, env) => {
      const box = await page.evaluate(() => {
        const m = Array.from(document.querySelectorAll('.editor-backdrop mark')).find((x) => x.textContent.includes('頭痛が痛'));
        if (!m) return null;
        const r = m.getBoundingClientRect();
        return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
      });
      if (!box) throw new Error('「頭痛が痛い」の波線が見つからない');
      await ringHas(page, env, box.x, box.y, '波線');
      await pressAt(page, env, box.x, box.y);
    },
    '案のとおりに直す': (page, env) => pressRinged(page, env, page.locator('.issue-bar .btn-primary'), '直し方の案'),
    '添削パネルを開く': async (page, env) => {
      if (!(await page.locator('.side-panel').isVisible())) await pressRinged(page, env, page.locator('[title="添削パネルを表示/隠す"]'), 'パネル');
      if ((await page.evaluate(() => Tsuzuri.Views.write.state().panelTab)) !== 'proof') await pressRinged(page, env, page.locator('.panel-tabs [data-tab="proof"]'), '添削');
    },
    'パネルから直す': (page, env) => pressRinged(page, env, page.locator('.side-panel .issue-card', { hasText: 'ら抜き' }).locator('.issue-actions .btn'), 'ら抜きの案'),
  },
  lore: {
    '「設定資料」を開く': nav('lore', '設定資料'),
    '「人物」を開く': (page, env) => pressRinged(page, env, page.locator('.lore-tab', { hasText: '人物' }), '人物'),
    '人物を追加する': (page, env) => pressRinged(page, env, page.locator('.lore-list-pane .btn', { hasText: '追加' }), '追加'),
    '名前を付ける': async (page, env) => {
      const inp = page.locator('.lore-detail .entry-name-input');
      await pressRinged(page, env, inp, '名前');
      await inp.selectText();
      await typeIn(page, env, 'ミナ');
    },
    '年齢を書く': async (page, env) => {
      const inp = page.locator('.lore-detail .field').filter({ has: page.locator('.field-label', { hasText: /^年齢/ }) }).locator('input');
      await pressRinged(page, env, inp, '年齢');
      await typeIn(page, env, '16');
    },
    '執筆の画面に戻る': nav('write', '執筆'),
    'わざと食い違いを書く': async (page, env) => {
      const want = await page.evaluate(() => { const m = document.querySelector('.tour-pop .tour-text').textContent.match(/本文に「([^」]+)」/); return m && m[1]; });
      if (!want) throw new Error('書く文が案内に出ていない');
      await pressRinged(page, env, page.locator('.editor-input'), '本文');
      await caretToEnd(page);
      await page.keyboard.press('Enter');
      await typeIn(page, env, want);
    },
    '設定チェックを見る': async (page, env) => {
      if (!(await page.locator('.side-panel').isVisible())) await pressRinged(page, env, page.locator('[title="添削パネルを表示/隠す"]'), 'パネル');
      await pressRinged(page, env, page.locator('.panel-tabs [data-tab="cons"]'), '設定チェック');
    },
  },
  ideas: {
    '「アイデア」を開く': nav('ideas', 'アイデア'),
    'アイデアをメモする': async (page, env) => {
      await pressRinged(page, env, page.locator('.quick-add textarea'), 'アイデアの欄');
      await typeIn(page, env, '主人公の剣は、亡き師匠の形見');
      await pressRinged(page, env, page.locator('.quick-add .btn', { hasText: 'メモする' }), 'メモする');
    },
    '「プロット」を開く': nav('plot', 'プロット'),
    'カードを追加する': (page, env) => pressRinged(page, env, page.locator('.plot-add'), 'カードを追加'),
    '見出しを書いて保存する': async (page, env) => {
      const dlg = modalOf(page, 'カードを追加');
      await pressRinged(page, env, dlg.locator('.modal-body input.input'), '見出し');
      await typeIn(page, env, '二人が出会う');
      await pressRinged(page, env, dlg.locator('.modal-footer .btn', { hasText: '保存' }), '保存');
    },
  },
  map: {
    '「地図」を開く': nav('map', '地図'),
    '新しい地図を作る': (page, env) => pressRinged(page, env, page.locator('.map-empty .btn-primary'), '新しい地図'),
    '地図を作成する': (page, env) => pressRinged(page, env, modalOf(page, '新しい地図').locator('.modal-footer .btn', { hasText: '作成' }), '作成'),
    '「素材」の道具を選ぶ': (page, env) => pressRinged(page, env, page.locator('.map-tool[data-tool="stamp"]'), '素材'),
    '地図に置く': async (page, env) => {
      const pt = await mapSpot(page);
      if (!pt) throw new Error('地図の見えている所がない');
      await ringHas(page, env, pt.x, pt.y, '地図');
      const before = await page.evaluate(() => Tsuzuri.Views.map.current().stamps.map((s) => s.id));
      await pressAt(page, env, pt.x, pt.y);
      await page.waitForFunction((n) => Tsuzuri.Views.map.current().stamps.length > n, before.length, { timeout: 5000 }).catch(() => {});
      env.placedId = await page.evaluate((ids) => { const set = new Set(ids); const s = Tsuzuri.Views.map.current().stamps.find((x) => !set.has(x.id)); return s ? s.id : null; }, before);
    },
    '置いた素材を選ぶ': async (page, env) => {
      if (!(await page.locator('.map-tool.active[data-tool="select"]').count())) await pressRinged(page, env, page.locator('.map-tool[data-tool="select"]'), '選択');
      await page.waitForTimeout(400); // 輪が、置いた素材へ動き終わるまで
      // 人がするように、輪で囲んだ素材の絵の真ん中を押す
      const center = (id) => page.evaluate((x) => { const r = Tsuzuri.Views.map.stampRect(x); return r && { x: (r.left + r.right) / 2, y: (r.top + r.bottom) / 2 }; }, id);
      const at = await center(env.placedId);
      if (!at) throw new Error('置いた素材が見つからない');
      await ringHas(page, env, at.x, at.y, '置いた素材');
      await pressAt(page, env, at.x, at.y);
      await page.waitForTimeout(500);
      const sel = await page.evaluate(() => Tsuzuri.Views.map.selection().map((x) => x.k));
      env.firstPress = sel;
      if (sel.includes('label')) {
        // 地名の文字が上に重なっていた：案内が、もう一度押すと下の素材を選べると知らせる
        const nudge = await page.evaluate(() => { const hh = document.querySelector('.tour-hint'); return hh && !hh.hidden ? hh.textContent : ''; });
        env.labelOver = (env.labelOver || 0) + 1;
        if (!/もう一度/.test(nudge)) env.layout.push(`${env.where}：文字が選ばれたのに、もう一度押すよう知らせない`);
        const again = (await center(env.placedId)) || at; // 「詳細」が開いて地図がずれたときは、ずれた先
        await pressAt(page, env, again.x, again.y);
      }
    },
    '名前を付ける': async (page, env) => {
      const inp = page.locator('.map-inspector input[data-focus="1"]');
      if (!(await inp.first().isVisible())) await pressRinged(page, env, page.locator('[title="パネルを表示/隠す"]'), '詳細を開く');
      await pressRinged(page, env, inp, '名前');
      await inp.selectText();
      await typeIn(page, env, 'ルーネの町');
    },
  },
  finish: {
    '書き出しのメニューを開く': (page, env) => pressRinged(page, env, page.locator('[title^="書き出し・バックアップ"]:visible'), '書き出し'),
    '作品を採点する': (page, env) => pressRinged(page, env, page.locator('.score-btn'), '採点'),
    '採点を閉じる': (page, env) => pressRinged(page, env, modalOf(page, '作品の採点').locator('.modal-header [title="閉じる"]'), '採点を閉じる'),
    '設定を開く': (page, env) => pressRinged(page, env, page.locator('.nav-settings'), '設定'),
    '設定を閉じる': (page, env) => pressRinged(page, env, modalOf(page, '設定').locator('.modal-header [title="閉じる"]'), '設定を閉じる'),
    '作品の一覧に戻る': nav('home', '作品'),
  },
  challenge: {
    // 案内なし：覚えた操作を、自分で順にする
    '案内なしで、やってみよう': async (page, env) => {
      await press(env, page.locator('.nav-item[data-route="write"]'));
      await page.waitForSelector('.editor-input');
      // スマートフォンでは、操作を始めると、カードが細い帯（できた数つき）にたたまれる
      if (env.phone) { await page.waitForTimeout(400); env.foldBar = await checkCard(page); }
      if (!(await page.locator('[title="新しい話を追加"]').isVisible())) await press(env, page.locator('[title="話の一覧を表示/隠す"]'));
      await press(env, page.locator('[title="新しい話を追加"]'));
      await page.waitForTimeout(300);
      await press(env, page.locator('.chapter-title-input'));
      await page.locator('.chapter-title-input').selectText();
      await typeIn(page, env, '帰り道');
      await press(env, page.locator('.editor-input'));
      await typeIn(page, env, '星がよく見えた。');
      await selectInBody(page, '星');
      await press(env, page.locator('[title^="傍点"]:visible').first());
      await press(env, page.locator('.nav-item[data-route="lore"]'));
      await press(env, page.locator('.lore-tab', { hasText: '場所' }));
      await press(env, page.locator('.lore-list-pane .btn', { hasText: '追加' }));
      await page.waitForTimeout(600);
      if (env.phone && !env.kbd) {
        env.foldDone = await checkCard(page);
        // 帯を押すと開き、できたものに印が付いている。次に画面を押すと、またたたまれる
        await page.locator('.tour-pop.fold .tour-title').tap();
        await page.waitForTimeout(400);
        env.foldOpen = await checkCard(page);
      }
      await press(env, page.locator('.nav-item[data-route="ideas"]'));
      await press(env, page.locator('.quick-add textarea'));
      await typeIn(page, env, '帰り道に流れ星');
      await press(env, page.locator('.quick-add .btn', { hasText: 'メモする' }));
    },
  },
};

// 1分の練習は、「本文を書いてみよう」と同じ手順（本文・「」・プレビュー）
ACTIONS.first = Object.fromEntries(['本文を書いてみよう', '会話を「」で書く', '読者の見え方で読む', 'プレビューを閉じる'].map((k) => [k, ACTIONS.basics[k]]));

/** 腕だめしのカード：たたんだ帯か・高さ・できた数・印の付いた項目の数 */
function checkCard(page) {
  return page.evaluate(() => {
    const pop = document.querySelector('.tour-pop');
    const r = pop.getBoundingClientRect();
    const list = pop.querySelector('.tour-checks');
    return { fold: pop.classList.contains('fold'), h: Math.round(r.height), inside: r.top >= 0 && r.bottom <= innerHeight, sum: (pop.querySelector('.tour-check-sum') || {}).textContent,
      list: !!list && list.getClientRects().length > 0, ok: pop.querySelectorAll('.tour-checks li.ok').length };
  });
}

/** 吹き出しの位置・大きさ・言い方を調べる */
async function checkLayout(page, env, s) {
  const info = await page.evaluate(() => {
    const pop = document.querySelector('.tour-pop');
    const ringEl = document.querySelector('.tour-ring');
    const vv = window.visualViewport;
    const vt = vv ? vv.offsetTop : 0; const vh = vv ? vv.height : innerHeight;
    const p = pop.getBoundingClientRect();
    const ring = ringEl && !ringEl.hidden ? ringEl.getBoundingClientRect() : null;
    const ov = ring ? Math.max(0, Math.min(ring.right, p.right) - Math.max(ring.left, p.left)) * Math.max(0, Math.min(ring.bottom, p.bottom) - Math.max(ring.top, p.top)) : 0;
    const ar = pop.querySelector('.tour-arrow');
    const a = ar && !ar.hidden ? ar.getBoundingClientRect() : null;
    let arrowOk = true;
    if (a && ring) {
      const ax = (a.left + a.right) / 2; const ay = (a.top + a.bottom) / 2;
      if (ar.classList.contains('below')) arrowOk = ay < p.top + 2 && ax >= ring.left - 2 && ax <= ring.right + 2 && ring.bottom <= p.top + 2;
      else if (ar.classList.contains('above')) arrowOk = ay > p.bottom - 2 && ax >= ring.left - 2 && ax <= ring.right + 2 && ring.top >= p.bottom - 2;
      else if (ar.classList.contains('right')) arrowOk = ax < p.left + 2 && ay >= ring.top - 2 && ay <= ring.bottom + 2;
      else if (ar.classList.contains('left')) arrowOk = ax > p.right - 2 && ay >= ring.top - 2 && ay <= ring.bottom + 2;
    } else if (a && !ring) arrowOk = false;
    const btns = Array.from(pop.querySelectorAll('.tour-actions .btn, .tour-close, .tour-min-btn')).filter((b) => b.getClientRects().length).map((b) => { const r = b.getBoundingClientRect(); return Math.min(r.width, r.height); });
    const ae = document.activeElement;
    const typing = !!ae && (ae.tagName === 'TEXTAREA' || ae.tagName === 'INPUT') && matchMedia('(pointer: coarse)').matches;
    const st = Tsuzuri.Tour.state();
    const L = st && Tsuzuri.Tour.LESSONS[st.id];
    const hasAt = !!(L && L.steps[st.i] && L.steps[st.i].at);
    // 番号つきの手順の文は、1つの箱の中にふつうに流れる（ボタンの絵のところで、文が別々の列に分かれない）
    const split = Array.from(pop.querySelectorAll('.tour-steps > li')).filter((li) => li.childNodes.length !== 1).length;
    // ことばの説明（たたんでいるとき）と「困ったとき」は、同じ1行に並ぶ
    const aw = pop.querySelector('.tour-aids .tour-words:not([open])'); const hb = pop.querySelector('.tour-aids .tour-help-btn');
    let aidRow = true;
    if (aw && hb && !hb.hidden && aw.getClientRects().length && hb.getClientRects().length) {
      const x = aw.getBoundingClientRect(); const y = hb.getBoundingClientRect();
      aidRow = Math.min(x.bottom, y.bottom) - Math.max(x.top, y.top) > Math.min(x.height, y.height) * 0.6;
    }
    return {
      split, aidRow,
      typing, hasAt,
      text: pop.textContent,
      inView: p.left >= -1 && p.top >= vt - 1 && p.right <= innerWidth + 1 && p.bottom <= vt + vh + 1,
      ring: !!ring, big: ring ? ring.width * ring.height > innerWidth * vh * 0.25 : false,
      covered: ring ? ov / Math.max(1, ring.width * ring.height) : 0,
      arrowOk, minBtn: btns.length ? Math.min(...btns) : 99,
    };
  });
  const tag = `${env.where}`;
  if (!info.inView) env.layout.push(`${tag}：吹き出しが画面の外`);
  if (!info.ring && info.hasAt && !info.typing) env.noRing.push(tag);
  if (info.ring && !info.big && info.covered > 0.02) env.layout.push(`${tag}：吹き出しが囲んだ所を${Math.round(info.covered * 100)}%隠す`);
  if (!info.arrowOk) env.layout.push(`${tag}：矢印が囲んだ所を指していない`);
  if (info.split) env.layout.push(`${tag}：番号つきの手順の文が、ボタンの絵で別々の列に分かれる（${info.split}つ）`);
  if (!info.aidRow) env.layout.push(`${tag}：「ことばの説明」と「困ったとき」が2行に分かれる`);
  if (env.phone && info.minBtn < 44) env.layout.push(`${tag}：ボタンが小さい（${Math.round(info.minBtn)}px）`);
  for (const w of (env.phone ? PC_ONLY : PHONE_ONLY)) if (info.text.includes(w)) env.words.push(`${tag}「${w}」`);
  if (env.style) for (const t of await page.evaluate(longSentences, CARD_TEXT)) env.style.add(`${tag}「${t.slice(0, 30)}…」（${t.length}字・読点${(t.match(/、/g) || []).length}）`);
}

/** 1つのレッスンを、人と同じ操作で最後まで行う */
async function runLesson(page, env, id) {
  const done = [];
  const seen = new Set();
  for (let guard = 0; guard < 60; guard++) {
    const s = await settled(page);
    if (!s) throw new Error(`「${id}」の途中で案内が閉じた`);
    if (s.id !== id) throw new Error(`ちがうレッスン（${s.id}）になった`);
    if (s.kind === 'end') return done;
    env.where = `${id} ${s.i + 1}/${s.n}「${s.title}」`;
    if (s.kind === 'success') {
      if (env.style) for (const t of await page.evaluate(longSentences, CARD_TEXT)) env.style.add(`${id} ${s.i + 1}/${s.n} できました「${t.slice(0, 30)}…」（${t.length}字）`);
      // 「次へ」を押す（ちょうど自動で進んだときに、次の手順のボタンを押さないよう、ページの中で押す）
      if (env.autoOnce) { env.autoOnce = false; await page.waitForFunction((i) => { const t = Tsuzuri.Tour.state(); return !t || t.i !== i || t.kind !== 'success'; }, s.i, { timeout: 8000 }); env.autoAdvanced = true; continue; }
      await page.evaluate(() => { const b = document.querySelector('.tour-pop.tour-success .tour-next'); if (b) b.click(); });
      continue;
    }
    const key = s.i + ':' + s.kind;
    if (seen.has(key)) throw new Error(`${env.where}から進まない`);
    seen.add(key);
    await checkLayout(page, env, s);
    const act = (ACTIONS[id] || {})[s.title];
    if (s.kind === 'info') {
      if (act) await act(page, env);
      await press(env, page.locator('.tour-pop .tour-next'));
      continue;
    }
    if (!act) throw new Error(`${env.where}の操作が、テストに書かれていない`);
    const pre = env.beforeStep && env.beforeStep[s.title];
    if (pre) { delete env.beforeStep[s.title]; await pre(page, env, s); }
    await act(page, env);
    if (s.kind === 'check') {
      await page.waitForFunction(() => { const t = Tsuzuri.Tour.state(); return t && t.kind === 'end'; }, null, { timeout: 15000 });
      continue;
    }
    // できたら「できました！」が出る
    try {
      await page.waitForFunction((i) => { const t = Tsuzuri.Tour.state(); return t && t.i === i && t.kind === 'success'; }, s.i, { timeout: 20000 });
      done.push(s.title);
    } catch (e) {
      const why = await page.evaluate(() => {
        const V = Tsuzuri.Views.map;
        const a = document.activeElement;
        return JSON.stringify({ route: Tsuzuri.App.route, state: Tsuzuri.Tour.state(), sel: Tsuzuri.App.route === 'map' && V && V.selection ? V.selection() : null, tool: (document.querySelector('.map-tool.active') || {}).dataset, focus: a && (a.className || a.tagName) });
      }).catch(() => '');
      if (process.env.E2E_SHOTS) await page.screenshot({ path: `${process.env.E2E_SHOTS}/fail-${id}-${s.i}${env.phone ? '-phone' : ''}.png` }).catch(() => {});
      throw new Error(`${env.where}：操作しても「できました」にならない ${why}`);
    }
  }
  throw new Error(`「${id}」が終わらない`);
}

/** 地図のレッスン：置いた素材の上に、地名の文字を重ねて置く（文字が上にあるときの案内と、文字の下の素材を選べることを確かめる）。
 *  スマートフォンでは、選んだ文字の取っ手（指で押しやすいよう大きく取ってある）が素材に重なっても、押すと素材を選べることも確かめる */
async function overlapLabel(pg, e) {
  const c = await pg.evaluate((id) => { const r = Tsuzuri.Views.map.stampRect(id); return r && { x: (r.left + r.right) / 2, y: (r.top + r.bottom) / 2, w: Math.max(r.width, r.height) }; }, e.placedId);
  e.stampPx = c && Math.round(c.w);
  // 「選択」の道具を指している間も、このあと押す素材を吹き出しで隠していない
  e.stampSeen = await pg.evaluate(([x, y]) => { const t = document.elementFromPoint(x, y); return !!t && !!t.closest('.map-stage') && !t.closest('.tour-pop'); }, [c.x, c.y]);
  await press(e, pg.locator('.map-tool[data-tool="label"]'));
  await pressAt(pg, e, c.x, c.y);
  await pg.waitForTimeout(500);
  if (e.phone) await pg.evaluate(() => document.activeElement && document.activeElement.blur()); // 文字の欄から指を離した（キーボードを閉じた）
  await pg.waitForTimeout(300);
  const nudge = await pg.evaluate(() => { const hh = document.querySelector('.tour-hint'); return hh && !hh.hidden ? hh.textContent : ''; });
  const k = await pg.evaluate(() => Tsuzuri.Views.map.selection().map((x) => x.k).join());
  e.nudgeOk = k === 'label' && /もう一度/.test(nudge);
}

/** 練習帳で、全部のレッスンを最初から最後まで行う */
async function fullRun(browser, label, ctxOpts, opts) {
  console.log(label);
  const t0 = Date.now();
  const kbd = !!(opts && opts.kbd);
  const { ctx, page, errors } = await open(browser, ctxOpts, kbd ? KBD : undefined);
  const env = { phone: !!ctxOpts.hasTouch, kbd, kbdIssues: [], ringMiss: [], layout: [], noRing: [], words: [], style: new Set(), where: '' };
  await page.goto(BASE);
  // はじめて開くと「ようこそ」。練習帳は、始めるまで作らない
  await page.waitForSelector('.tour-welcome-pop .tour-title', { timeout: 15000 });
  const welcome = await page.locator('.tour-welcome-pop').textContent();
  assert(/ようこそ/.test(welcome) && /練習帳/.test(welcome) && /1分/.test(welcome) && (await page.locator('.tour-welcome-pop .tour-next').textContent()).includes('1分で試す') && (await page.evaluate(async () => (await Tsuzuri.Store.listProjects()).length)) === 0,
    'はじめて開くと「ようこそ」が出て、1分の練習をすすめる（練習帳は、始めるまで作らない）');
  assert(!/本文を書いてみよう|添削で直してみよう|地図を描こう/.test(welcome), '「ようこそ」に、たくさんのレッスンを並べない（短く、覚えることを少なく）');
  const wl = await page.evaluate(() => {
    const pop = document.querySelector('.tour-welcome-pop');
    const go = pop.querySelector('.tour-next').getBoundingClientRect();
    const tx = pop.querySelector('.tour-text');
    return { plan: pop.querySelectorAll('.tour-welcome-list li').length, legend: pop.querySelectorAll('.tour-legend li').length, goSeen: go.top >= 0 && go.bottom <= innerHeight + 1,
      capped: tx.scrollHeight - tx.clientHeight, over: Math.max(0, pop.scrollHeight - pop.clientHeight), h: Math.round(pop.getBoundingClientRect().height),
      titleSeen: pop.querySelector('.tour-title').getBoundingClientRect().top >= pop.getBoundingClientRect().top };
  });
  assert(wl.plan === 3 && wl.legend === 4 && /この1分でやること/.test(welcome) && /案内の見方/.test(welcome),
    '「ようこそ」に、この1分でやること（3つ）と、案内の見方（輪・困ったとき・できました・やめ方）を書く');
  assert(wl.goSeen, '「ようこそ」が長くても、「1分で試す」のボタンは画面の中に見えている');
  assert(wl.titleSeen, '「ようこそ」は、見出しが見えるところから開く（はじめから下へ送られていない）');
  assert(wl.capped <= 1, `「ようこそ」の説明の欄だけを低くして隠さない（カードごと送って読む。カード ${wl.h}px・はみ出し ${wl.over}px）`);
  for (const w of (env.phone ? PC_ONLY : PHONE_ONLY)) if (welcome.includes(w)) env.words.push(`ようこそ「${w}」`);
  if (env.phone) {
    const sz = await page.evaluate(() => Array.from(document.querySelectorAll('.tour-welcome-pop .tour-actions .btn')).map((b) => b.getBoundingClientRect().height));
    assert(sz.length === 2 && sz.every((x) => x >= 44), '「ようこそ」のボタンは、指で押せる高さ（44px以上）' + sz.map(Math.round).join(','));
  }
  await press(env, page.locator('.tour-welcome-pop .tour-next'));
  await page.waitForFunction(() => { const s = Tsuzuri.Tour.state(); return s && s.id === 'first' && s.kind === 'doing'; }, null, { timeout: 15000 });
  assert(await page.evaluate((t) => Tsuzuri.App.project.title === t && Tsuzuri.Tour.isPractice(Tsuzuri.App.project) && Tsuzuri.Tour.state().n === 4, PTITLE), '「1分で試す」で練習帳が開き、4つの手順の短い練習が始まる');
  await page.waitForTimeout(400);
  const wb = await page.evaluate(() => { const d = document.querySelector('.tour-pop .tour-words'); const b = document.querySelector('.tour-pop .tour-help-btn'); return { has: !!d, open: !!d && d.open, text: d ? d.textContent : '', help: !!b && !b.hidden && b.getClientRects().length > 0 }; });
  assert(wb.has && wb.open === !env.phone && /本文/.test(wb.text) && /小説の文章そのもの/.test(wb.text),
    'はじめて出てくる言葉（本文）に、ことばの説明を添える' + (env.phone ? '（スマートフォンでは、たたんでおき、押すと開く）' : '（パソコンでは開いておく）'));
  assert(wb.help, '「やってみよう」の手順には、はじめから「困ったとき」のボタンがある（ことばの説明と同じ1行に並ぶ）');
  // 説明の文の、押すボタンの絵（{{絵:名前}}）・画面の列の絵が、アプリにある絵か（ない名前だと、ちがう絵になる）
  const src = ['js/tour.js', 'js/tips.js'].map((f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8')).join('\n');
  const iconNames = [...new Set([...src.matchAll(/\{\{([a-z0-9]+):/g)].map((m) => m[1]).concat([...(src.match(/ROUTE_ICON = \{([^}]*)\}/) || ['', ''])[1].matchAll(/'([a-z0-9]+)'/g)].map((m) => m[1])))];
  const iconBad = await page.evaluate((names) => names.filter((n) => !Tsuzuri.UI.hasIcon(n)).concat(Tsuzuri.Tour.SCREENS.map((r) => r[0]).filter((n) => !Tsuzuri.UI.hasIcon(n))), iconNames);
  assert(iconNames.length >= 20 && !iconBad.length, `説明の文で使う、ボタンの絵（${iconNames.length}種類）は、どれもアプリにある絵` + list(iconBad));
  // 手順に添える言葉（words）は、どれも説明が書いてある
  const wordBad = await page.evaluate(() => {
    const T = Tsuzuri.Tour; const bad = []; let n = 0;
    for (const [id, L] of Object.entries(T.LESSONS)) L.steps.forEach((st, i) => {
      if (!st.words) return;
      let ws; try { ws = typeof st.words === 'function' ? st.words({}) : st.words; } catch (e) { bad.push(`${id} ${i + 1}：読めない`); return; }
      for (const w of ws || []) { n++; if (!T.WORDS[w]) bad.push(`${id} ${i + 1}「${w}」`); }
    });
    return { bad, n };
  });
  assert(wordBad.n >= 15 && !wordBad.bad.length, `手順に添える言葉（${wordBad.n}か所）は、どれも「ことばの説明」に書いてある` + list(wordBad.bad));
  if (env.phone) {
    // 「困ったとき」：20秒待たずに、すぐ助言と「お手本」を出す。ボタンは指で押せる大きさ
    const hb = await page.locator('.tour-pop .tour-help-btn').boundingBox();
    await press(env, page.locator('.tour-pop .tour-help-btn'));
    await page.waitForTimeout(250);
    const help = await page.evaluate(() => { const hh = document.querySelector('.tour-hint'); const b = document.querySelector('.tour-help-btn'); return { shown: !!hh && !hh.hidden && hh.textContent.length > 10, demo: !!document.querySelector('.tour-demo.suggest'), btnHidden: !b || b.hidden }; });
    assert(help.shown && help.demo && help.btnHidden && hb && hb.height >= 44, `「困ったとき」を押すと、待たずに助言が出て「お手本」をすすめる（ボタンの高さ ${hb ? Math.round(hb.height) : '?'}px）`);
  }

  if (!env.phone) {
    // しばらくできないときは、助言と「お手本」をすすめる（20秒）
    await page.waitForTimeout(20800);
    const hint = await page.evaluate(() => { const hh = document.querySelector('.tour-hint'); return !!hh && !hh.hidden && !!document.querySelector('.tour-demo.suggest'); });
    assert(hint, 'しばらくできないときは、助言が出て「お手本」をすすめる');
    // 小さくたたむ・押すと開く
    await press(env, page.locator('.tour-pop .tour-min-btn'));
    const minOn = await page.evaluate(() => document.querySelector('.tour-pop').classList.contains('min'));
    await press(env, page.locator('.tour-pop .tour-count'));
    const minOff = await page.evaluate(() => !document.querySelector('.tour-pop').classList.contains('min'));
    assert(minOn && minOff, '吹き出しを小さくたためて、押すとまた開く');
    env.autoOnce = true; // 最初の「できました」は、自動で次へ進むのを確かめる
    // ちがう画面へ行くと、戻るボタンを出す
    env.beforeStep = { '会話を「」で書く': async (pg, e) => {
      await press(e, pg.locator('.nav-item[data-route="ideas"]'));
      await pg.waitForSelector('.tour-away:not([hidden])', { timeout: 5000 });
      const away = await pg.evaluate(() => ({ text: document.querySelector('.tour-away').textContent, ring: !document.querySelector('.tour-ring').hidden }));
      await press(e, pg.locator('.tour-away-btn'));
      await pg.waitForFunction(() => Tsuzuri.App.route === 'write' && document.querySelector('.tour-away').hidden, null, { timeout: 5000 });
      e.awayOk = /「執筆」に戻る/.test(away.text) && !away.ring;
      await pg.waitForTimeout(300);
    }, '置いた素材を選ぶ': overlapLabel };
  } else {
    env.beforeStep = { '置いた素材を選ぶ': overlapLabel };
  }

  const order = await page.evaluate(() => Tsuzuri.Tour.ORDER);
  const titles = await page.evaluate(() => Object.fromEntries(Tsuzuri.Tour.ORDER.map((k) => [k, Tsuzuri.Tour.LESSONS[k].title])));
  // 1分の練習
  const t1first = Date.now();
  const didFirst = await runLesson(page, env, 'first');
  const firstEnd = await page.evaluate(() => {
    const p = document.querySelector('.tour-pop.tour-end');
    return { recap: p.querySelectorAll('.tour-recap li').length, btns: Array.from(p.querySelectorAll('.tour-actions .btn')).map((b) => b.textContent.trim()), text: p.textContent, done: Tsuzuri.Tour.done().includes('first') };
  });
  assert(didFirst.length === 4 && firstEnd.done && firstEnd.recap === 3, `1分の練習：4つの操作をして、すべて「できました」になり、覚えたこと3つが並ぶ（${((Date.now() - t1first) / 1000).toFixed(1)}秒）`);
  assert(firstEnd.btns.includes('自分の作品を書く') && firstEnd.btns.includes('ほかのレッスンを見る') && firstEnd.btns.includes('閉じる') && !firstEnd.btns.some((b) => /^次：/.test(b)) && /これで書き始められます/.test(firstEnd.text),
    '1分の練習の終わりは「これで書き始められます」。続けてレッスンを押しつけず、「自分の作品を書く」「ほかのレッスンを見る」「閉じる」から選べる（' + firstEnd.btns.join('・') + '）');
  // 「ほかのレッスンを見る」→ 使い方の一覧 → 「本文を書いてみよう」
  await press(env, page.locator('.tour-pop.tour-end .tour-more'));
  const menu1 = modalOf(page, '使い方');
  await menu1.waitFor();
  const mm = await menu1.evaluate((el) => ({
    firstDone: !!el.querySelector('.tour-first .tour-item.done'),
    next: (el.querySelector('.tour-item.next strong') || {}).textContent || '',
    tips: !!el.querySelector('.tips-toggle') && el.querySelector('.tips-toggle').checked, reset: !!el.querySelector('.tips-reset'),
  }));
  assert(mm.firstDone && mm.next.startsWith(titles.basics) && mm.tips && mm.reset, '使い方の一覧：いちばん上に1分の練習（終えた印）、その下に「その場のヒント」の切り替え、くわしいレッスンは「次はこれ」から');
  for (let k = 0; k < order.length; k++) {
    const id = order[k];
    if (k === 0) await press(env, menu1.locator('.tour-item', { hasText: titles[id] }).first());
    if (k > 0) {
      // 終わったレッスンのカードの「次：〜」で、次のレッスンへ
      const nextBtn = page.locator('.tour-pop.tour-end .tour-next', { hasText: `次：${titles[id]}` });
      assert(await nextBtn.count() === 1, `レッスンの終わりに、できるようになったことが並び、「次：${titles[id]}」で進める`);
      await press(env, nextBtn);
    }
    const t1 = Date.now();
    const did = await runLesson(page, env, id);
    const recap = await page.locator('.tour-pop.tour-end .tour-recap li').count();
    assert(recap > 0 && (await page.evaluate((x) => Tsuzuri.Tour.done().includes(x), id)), `「${titles[id]}」：` + (did.length ? `${did.length}つの操作をして、すべて「できました」になった` : '案内なしで、課題をすべてやり終えた') + `（${((Date.now() - t1) / 1000).toFixed(1)}秒）`);
  }
  if (!env.phone) {
    assert(env.autoAdvanced, '「できました」のあと、少し待つと自動で次の手順へ進む');
    assert(env.awayOk, 'ちがう画面へ行くと、輪を消して「「執筆」に戻る」ボタンを出し、押すと戻れる');
    assert(env.back, '「戻る」で、もうできた手順にも戻れ、「とばす」で元の手順へ');
  } else {
    assert(env.slimWhileTyping, env.kbd ? 'スマートフォンで本文を打っている間（キーボードあり）は、吹き出しがひとことだけの1行の帯になる' : 'スマートフォンで本文を打っている間は、吹き出しが見出しだけの細い帯になる');
  }
  assert(env.minDuringDialog, '読みを聞くダイアログの間は、吹き出しを小さくたたむ');
  assert(env.rubyBase === '空', '選んだ字が、ルビの画面の「ルビを振る字」の欄に入っている（' + env.rubyBase + '）');
  assert(env.rubyDlgTop < 0.35, 'スマートフォンでは、ルビの画面が上の方に出る（' + env.rubyDlgTop + '）');
  assert(env.nudgeOk && env.firstPress && env.firstPress.join() === 'stamp', '地図で、素材の上に重なった地名の文字を選ぶと、案内が「もう一度押すと下の素材を選べる」とその場で知らせ、もう一度押すと素材を選べる' + (env.phone ? '（文字の取っ手が素材に重なっていても）' : '') + `（知らせ：${!!env.nudgeOk}・最初に選べた物：${env.firstPress}）`);
  assert(env.stampSeen, '地図で「選択」の道具を指している間も、このあと押す素材を吹き出しで隠さない');
  if (env.phone) {
    const b = env.foldBar || {};
    assert(b.fold && b.h <= 60 && b.inside && b.sum === '0 / 4', `腕だめし（スマートフォン）：操作を始めると、カードが、できた数を書いた細い帯にたたまれる（高さ ${b.h}px・${b.sum}）`);
  }
  if (env.phone && !env.kbd) {
    const d = env.foldDone || {}; const o = env.foldOpen || {};
    assert(d.fold && d.sum === '3 / 4' && !o.fold && o.list && o.ok === 3 && o.inside, `腕だめし：たたんだ帯の数が増え（${d.sum}）、帯を押すと、できたものに印の付いた一覧が開く（印 ${o.ok}つ）`);
  }
  if (env.phone) assert(env.stampPx >= 34,`スマートフォンでは、置いた素材を指で押しやすい大きさ（36px）まで拡大して見せる（${env.stampPx}px）`);
  assert(!env.ringMiss.length, 'どの手順でも、輪で囲んだ所が、次に押す所（書く所）' + list(env.ringMiss));
  assert(!env.noRing.length, 'どの手順でも、操作する所を輪で囲む' + list(env.noRing));
  assert(!env.layout.length, '吹き出しは画面の中にあり、囲んだ所を隠さず、矢印は囲んだ所を指す' + (env.phone ? '。ボタンは44px以上' : '') + list(env.layout));
  assert(!env.words.length, (env.phone ? 'スマートフォンの案内に、パソコンだけの言い方（クリック・ドラッグ・左の列など）がない' : 'パソコンの案内に、スマートフォンだけの言い方がない') + list(env.words));
  assert(!env.style.size, 'どの手順の説明も、1文は100字まで・読点（、）は3つまで' + list([...env.style]));
  if (env.kbd) assert(env.kbdPills >= 8, `画面のキーボードが出ている間、文字を打つ手順の案内は、ひとことだけの1行の帯（${env.kbdPills}回）`);
  if (env.kbd) assert(env.kbdChecks >= 10 && !env.kbdIssues.length, `画面のキーボードが出ている間（文字を打った${env.kbdChecks}回とも）、吹き出しは見えている所の中の小さな帯で、打っている所と、輪で囲んだ所を隠さない` + list(env.kbdIssues));

  // 全部終えたとき
  const endText = await page.locator('.tour-pop.tour-end').textContent();
  assert(/すべてのレッスンを終えました/.test(endText) && /30日間戻せます/.test(endText), 'すべて終えると、そう知らせ、練習帳をどうするか（30日間は戻せる）を書く');
  const data = await page.evaluate(() => {
    const p = Tsuzuri.App.project;
    return { chapters: p.chapters.map((c) => c.title), ruby: p.chapters.some((c) => /\|空《そら》/.test(c.body)), emph: p.chapters.some((c) => /《《星》》/.test(c.body)), mina: p.entries.some((e) => e.name === 'ミナ' && e.fields.age === '16'), place: p.entries.some((e) => e.type === 'place'), ideas: p.ideas.length, cards: p.plot.cards.filter((c) => c.title === '二人が出会う').length, stamp: p.maps.some((m) => m.stamps.some((s) => s.name === 'ルーネの町')) };
  });
  assert(data.chapters.includes('旅立ち') && data.chapters.includes('帰り道') && data.ruby && data.emph && data.mina && data.place && data.ideas >= 2 && data.cards === 1 && data.stamp,
    '練習帳に、レッスンで書いたもの（話・ルビ・傍点・人物・場所・アイデア・カード・地図の町）が残っている');

  if (!env.phone) {
    // 練習帳をごみ箱へ（確かめてから。30日間は戻せる）
    await press(env, page.locator('.tour-pop.tour-end .tour-trash'));
    const confirmDlg = modalOf(page, '確認');
    await confirmDlg.waitFor();
    assert(/30日間/.test(await confirmDlg.textContent()), '練習帳をごみ箱へ移す前に、確かめる（30日間は戻せると書く）');
    await press(env, confirmDlg.locator('.modal-footer .btn', { hasText: 'ごみ箱へ' }));
  } else {
    // いったん閉じて、作品の一覧で練習帳に「練習用」の印があること・「使い方」から練習帳を消せることを確かめる
    await press(env, page.locator('.tour-pop.tour-end .btn', { hasText: '閉じる' }));
    await press(env, page.locator('.nav-item[data-route="home"]'));
    await page.waitForSelector('.project-card');
    assert(await page.locator('.project-card', { hasText: PTITLE }).locator('.project-badge', { hasText: '練習用' }).count() === 1, '作品の一覧で、練習帳に「練習用」の印が付く');
    await press(env, page.locator('.nav-settings'));
    await press(env, page.locator('.settings-help button'));
    const menu = modalOf(page, '使い方');
    await menu.waitFor();
    const m = await menu.evaluate((el) => ({ progress: el.querySelector('.tour-progress').textContent, lessons: el.querySelectorAll('.tour-item').length, doneN: el.querySelectorAll('.tour-item.done').length, faq: el.querySelectorAll('.tour-faq details').length }));
    const mx = await menu.evaluate((el) => ({
      screens: el.querySelectorAll('.tour-screens .tour-screen').length,
      words: el.querySelectorAll('.tour-glossary .tour-word').length, allWords: Object.keys(Tsuzuri.Tour.WORDS).length,
      legend: el.querySelectorAll('.tour-howto .tour-legend li').length,
      auto: !!el.querySelector('.tour-auto-toggle') && el.querySelector('.tour-auto-toggle').checked,
      faqSteps: el.querySelectorAll('.tour-faq .tour-steps li, .tour-faq .tour-bullets li').length,
      faqLong: [...el.querySelectorAll('.tour-faq-a p, .tour-faq-a li, .tour-glossary dd, .tour-screen dd')].flatMap((x) => x.textContent.split(/(?<=[。！？])/)).map((t) => t.trim()).filter((t) => t && (t.length > 100 || (t.match(/、/g) || []).length > 3)),
    }));
    assert(mx.screens === 7 && mx.legend === 4 && mx.words >= mx.allWords - 1 && mx.words >= 20 && mx.auto,
      `「使い方」に、このアプリでできること（画面ごとに7つ）・案内の見方・ことばの説明（${mx.words}語）・「自動で次の手順へ進む」の切り替えがある`);
    assert(mx.faqSteps >= 15 && !mx.faqLong.length, `よくある質問の答えは、手順に番号・並べるものに「・」を付け（${mx.faqSteps}か所）、1文は100字まで・読点は3つまで` + list(mx.faqLong));
    await page.waitForSelector('.tour-practice-row .tour-trash');
    assert(/7 \/ 7/.test(m.progress) && m.lessons === 11 && m.doneN === 8 && m.faq >= 9, `「使い方」に、1分の練習・体験レッスン7つ（全部に終えた印）・見学ツアー3つ・よくある質問が並ぶ（${m.progress}）`);
    const scoreFaq = await menu.evaluate((el) => {
      const d = [...el.querySelectorAll('.tour-faq details')].find((x) => x.querySelector('summary').textContent.includes('採点'));
      const W = Tsuzuri.Scoring.WORKS;
      return { text: d ? d.querySelector('.tour-faq-a').textContent : '', n: W.length, light: W.filter((w) => w.kind === 'light').length };
    });
    assert(scoreFaq.n >= 120 && scoreFaq.text.includes(`${scoreFaq.n}作（ライトノベル・Web 発は${scoreFaq.light}作）`) && !/27作を使/.test(scoreFaq.text), `よくある質問の採点の説明に、いまの人気作の数が出る（${scoreFaq.n}作・ライトノベル・Web 発${scoreFaq.light}作）`);
    await press(env, menu.locator('.tour-practice-row .tour-trash'));
    const confirmDlg = modalOf(page, '確認');
    await confirmDlg.waitFor();
    await press(env, confirmDlg.locator('.modal-footer .btn', { hasText: 'ごみ箱へ' }));
  }
  await page.waitForFunction(() => !Tsuzuri.Tour.practiceId(), null, { timeout: 8000 });
  const trashed = await page.evaluate(async (t) => ({ list: (await Tsuzuri.Store.listProjects()).some((x) => x.title === t), trash: (await Tsuzuri.Store.listTrash()).some((x) => x.title === t), active: Tsuzuri.Tour.isActive() }), PTITLE);
  assert(!trashed.list && trashed.trash, '確かめたあと、練習帳はごみ箱へ移る（消えずに、30日間は戻せる）');
  assert(errors.length === 0, 'エラーなし ' + errors.join(' / '));
  console.log(`  （${((Date.now() - t0) / 1000).toFixed(0)}秒）`);
  await ctx.close();
}

/** スマートフォンで、画面のキーボードが出ている間の吹き出し（書いている所を隠さない）。キーボードは tests/fake-keyboard.js でまねる */
// スマートフォンの地図：選んでいない物（素材・道など）の上から指でなぞると、物は動かさずに地図が動く。タップで選び、選んだ物はなぞると動く
async function mapSwipe(browser) {
  console.log('スマートフォン：地図を指でなぞる');
  const { ctx, page, errors } = await open(browser, Object.assign({}, devices['iPhone 13']));
  await page.addInitScript(() => { try { localStorage.setItem('tsuzuri.tourAutoStarted', 'true'); localStorage.setItem('tsuzuri.tutorialVer', '4'); localStorage.setItem('tsuzuri.tipsOff', 'true'); } catch (e) { /* なし */ } });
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
  const { ctx, page, errors } = await open(browser, Object.assign({}, devices['iPhone 13']), KBD);
  await page.addInitScript(() => { try { localStorage.setItem('tsuzuri.tourAutoStarted', 'true'); localStorage.setItem('tsuzuri.tutorialVer', '4'); localStorage.setItem('tsuzuri.tipsOff', 'true'); } catch (e) { /* なし */ } });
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

async function keyboardWriting(browser) {
  console.log('スマートフォン（画面のキーボードあり）：書いている間の吹き出し');
  const { ctx, page, errors } = await open(browser, Object.assign({}, devices['iPhone 13']), KBD);
  const env = { phone: true, kbd: true };
  await page.goto(BASE);
  await page.waitForSelector('.tour-welcome-pop .tour-title', { timeout: 15000 });
  await press(env, page.locator('.tour-welcome-pop .tour-next'));
  await page.waitForFunction(() => { const s = Tsuzuri.Tour.state(); return s && s.id === 'first' && s.kind === 'doing' && s.i === 0; }, null, { timeout: 15000 });
  await page.waitForTimeout(500);
  // 本文の画面を開いただけ（本文の欄に入っていても、指で押すまでキーボードは出ない）：説明を全部見せ、吹き出しを下に出して、紙の上の方を見せる
  const first = await page.evaluate(() => {
    const p = document.querySelector('.tour-pop'); const r = p.getBoundingClientRect(); const sh = document.querySelector('.editor-sheet').getBoundingClientRect();
    return { open: window.__kbd.isOpen(), focused: document.activeElement === document.querySelector('.editor-input'), cls: p.className, top: r.top, sheetTop: sh.top, scTop: document.querySelector('.editor-scroll').getBoundingClientRect().top, text: p.querySelector('.tour-text').textContent };
  });
  assert(!first.open && !/\b(kbd|compact|slim)\b/.test(first.cls) && first.top > first.sheetTop + 120 && /輪で囲んだ所（本文を書く所）/.test(first.text),
    `本文の画面を開いただけ（キーボードは出ていない${first.focused ? '。本文の欄には入っている' : ''}）のときは、説明を全部見せ、吹き出しを下に出して、紙の上の方（書き始める所）を見せる`);
  // 紙を押すと、キーボードが出る：吹き出しは、ひとことだけの1行の帯になり、キーボードのすぐ上に出る
  await pressSeen(page, env, page.locator('.editor-input'));
  await page.waitForTimeout(450);
  let m = await kbdState(page);
  const brief = await page.evaluate(() => { const b = document.querySelector('.tour-pop .tour-brief'); return b && b.getClientRects().length ? b.textContent : ''; });
  assert(m.open && /\bkbd\b/.test(m.cls) && m.h <= 56 && m.inBand && m.nearKbd && !m.coversCaret && /文を1つ書きます/.test(brief),
    `キーボードが出ると、吹き出しは「${brief}」のひとことだけの1行の帯（${m.h}px）になり、キーボードのすぐ上に出て、書く行を隠さない`);
  const room = await page.evaluate(() => {
    const vis = (sel) => { const el = document.querySelector(sel); return !!el && el.getClientRects().length > 0; };
    const sc = document.querySelector('.editor-scroll').getBoundingClientRect(); const vv = window.visualViewport;
    const ruby = document.querySelector('.editor-toolbar [title^="ルビを振る"]');
    return { top: vis('#topbar'), tools: vis('.editor-toolbar'), ruby: !!ruby && ruby.getClientRects().length > 0, done: vis('.kbd-close'), nav: vis('#sidebar'),
      scTop: sc.top - vv.offsetTop, scBottom: sc.bottom - vv.offsetTop, h: sc.height, band: vv.height };
  });
  assert(room.top && room.tools && room.ruby && room.done && !room.nav && room.scBottom <= room.band + 1 && Math.abs(room.scTop - first.scTop) <= 2 && room.h >= 120,
    `キーボードが出ても、上の帯・道具の列（ルビなど）は残り、本文の上の端は動かない。下の列はしまい、本文はキーボードの上に収まる（本文 ${Math.round(room.h)}px・上の端 ${Math.round(first.scTop)}→${Math.round(room.scTop)}・下の端 ${Math.round(room.scBottom)}／見えている所 ${Math.round(room.band)}px）`);
  const hiddenText = await page.evaluate(() => { const t = document.querySelector('.tour-pop .tour-text'); return !t || !t.getClientRects().length; });
  assert(hiddenText, '帯には長い説明を出さない（押すと全部を読める）');
  // 打っている間も、1行の帯のまま
  await page.keyboard.type('空は高');
  await page.waitForTimeout(300);
  m = await kbdState(page);
  assert(/\bkbd\b/.test(m.cls) && m.h <= 56 && m.inBand && !m.coversCaret, `打っている間も、1行の帯のまま（${m.h}px）`);
  // 手を止めても（6秒）、キーボードが出ている間は大きく広げない
  await page.waitForTimeout(6400);
  m = await kbdState(page);
  assert(/\bkbd\b/.test(m.cls) && !/\bcompact\b/.test(m.cls) && m.h <= 56 && !m.coversCaret, `手を止めても、キーボードが出ている間は1行の帯のまま（${m.h}px）`);
  // 帯を押すと、全部を読める。紙を押して書き始めると、また帯に戻る
  await page.locator('.tour-pop .tour-title').tap();
  await page.waitForTimeout(450);
  const opened = await page.evaluate(() => { const p = document.querySelector('.tour-pop'); const t = p.querySelector('.tour-text'); return { cls: p.className, full: t.scrollHeight <= t.clientHeight + 2, skip: !!p.querySelector('.tour-skip') && p.querySelector('.tour-skip').getClientRects().length > 0 }; });
  await pressSeen(page, env, page.locator('.editor-input'));
  await page.waitForTimeout(450);
  m = await kbdState(page);
  assert(!/\b(kbd|slim)\b/.test(opened.cls) && opened.full && opened.skip && m.open && /\bkbd\b/.test(m.cls), '帯を押すと説明を全部読め（「とばす」なども出る）、紙を押して書き始めると、また帯に戻る');
  await page.evaluate(() => { const ta = document.querySelector('.editor-input'); ta.setSelectionRange(ta.value.length, ta.value.length); });
  await page.keyboard.type('く、風は冷たかった。');
  await page.waitForFunction(() => { const s = Tsuzuri.Tour.state(); return s && s.kind === 'success'; }, null, { timeout: 8000 });
  await page.waitForTimeout(250);
  m = await kbdState(page);
  const okNote = await page.evaluate(() => { const b = document.querySelector('.tour-pop .tour-brief'); if (!b || !b.getClientRects().length) return null; return { text: b.textContent, cut: b.scrollHeight > b.clientHeight + 2 }; });
  assert(/\bkbd\b/.test(m.cls) && m.h <= 64 && !m.coversCaret && /できました/.test(await page.locator('.tour-pop').textContent()) && okNote && !okNote.cut,
    `「できました」も、キーボードの上の帯で知らせ、添えた一言を省かずに読める（${m.h}px・「${okNote && okNote.text}」${okNote && okNote.cut ? '・切れている' : ''}${m.coversCaret ? '・書いた行を隠す' : ''}。書いた行を隠さない）`);
  // 次の手順（「」のボタン）：押す所（上）と書いている行を、どちらも隠さない
  await page.waitForFunction(() => { const s = Tsuzuri.Tour.state(); return s && s.kind === 'doing' && s.i === 1; }, null, { timeout: 8000 });
  await page.waitForTimeout(450);
  m = await kbdState(page);
  assert(m.open && !m.coversRing && !m.coversCaret && m.inBand && m.h <= 56, '次の手順でも1行の帯で、押す所（輪で囲んだ「」のボタン）と、書いている行を隠さない');
  // 長い文を書いて、書いている行が下の方へ行くと、吹き出しは重ならない所へ動く（見えている所がずれても、その中に出す）
  const lines = ['　駅の前に、古い時計台が立っている。針はいつも十時を指したまま、だれも直そうとしない。', '　僕は毎朝その下を通り、止まった針を見上げてから、坂をのぼる。', '　その日も同じように見上げると、針が一つ進んでいた。', '　だれかが直したのだろうか。それとも、時計がひとりでに動いたのだろうか。'];
  const seen = { moved: false, panned: false, bad: [] };
  for (const ln of lines) {
    await page.keyboard.press('Enter');
    await page.keyboard.type(ln, { delay: 4 });
    await page.waitForTimeout(300);
    m = await kbdState(page);
    if (!m.nearKbd) seen.moved = true;
    if (m.coversCaret || !m.inBand || m.coversRing) seen.bad.push(`${m.top}〜${m.bottom}（打っている所 ${m.zone && m.zone.top}〜${m.zone && m.zone.bottom}、見えている所 ${m.band.top}〜${m.band.bottom}）`);
  }
  await page.waitForTimeout(6400);
  m = await kbdState(page);
  if (m.coversCaret || !m.inBand) seen.bad.push(`手を止めたとき ${m.top}〜${m.bottom}`);
  assert(!seen.bad.length, '長く書いて、書いている行が下の方へ行っても、吹き出しは打っている所を隠さない' + list(seen.bad));
  // キーボードをしまうと、ふつうの吹き出しに戻る
  await page.evaluate(() => window.__kbd.close());
  await page.waitForTimeout(450);
  const closed = await page.evaluate(() => document.querySelector('.tour-pop').className);
  assert(!/\b(kbd|slim)\b/.test(closed), 'キーボードをしまうと、ふつうの吹き出し（説明とボタン）に戻る');
  assert(errors.length === 0, 'エラーなし ' + errors.join(' / '));
  await ctx.close();
}

/** サンプル作品で見る見学ツアー：どの手順でも、案内する所が見つかる */
async function sampleTours(browser, label, ctxOpts) {
  console.log(label);
  const { ctx, page, errors } = await open(browser, ctxOpts, () => { localStorage.setItem('tsuzuri.tourAutoStarted', 'true'); localStorage.setItem('tsuzuri.tutorialVer', '4'); localStorage.setItem('tsuzuri.tipsOff', 'true'); });
  const env = { phone: !!ctxOpts.hasTouch, ringMiss: [], layout: [], noRing: [], words: [], where: '' };
  await page.goto(BASE);
  await page.waitForFunction(() => window.Tsuzuri && Tsuzuri.App && Tsuzuri.App.route);
  const ids = await page.evaluate(() => Tsuzuri.Tour.TOURS_ORDER);
  for (const id of ids) {
    await page.evaluate((x) => Tsuzuri.Tour.start(x), id);
    for (let guard = 0; guard < 20; guard++) {
      const s = await settled(page);
      if (!s || s.kind === 'end') break;
      env.where = `${id} ${s.i + 1}/${s.n}「${s.title}」`;
      await checkLayout(page, env, s);
      await press(env, page.locator('.tour-pop .tour-next'));
    }
    await page.evaluate(() => Tsuzuri.Tour.stop(true));
  }
  assert(!env.noRing.length && !env.layout.length && !env.words.length, '見学ツアー（サンプル作品）：どの手順でも案内する所を囲み、吹き出しが画面の中にあり、言い方が機器に合う' + list(env.noRing.concat(env.layout, env.words)));
  assert(await page.evaluate(() => /サンプル/.test(Tsuzuri.App.project.title)), '見学ツアーは、サンプル作品の上で行う');
  assert(errors.length === 0, 'エラーなし ' + errors.join(' / '));
  await ctx.close();
}

/** 前の版を使っていた人：案内の記録だけをリセットし、作品と設定は消さない。練習は練習帳で行い、自分の作品は変わらない */
async function existingUser(browser) {
  console.log('前の版を使っていた端末（作品と設定がある）');
  const { ctx, page, errors } = await open(browser, { viewport: { width: 1280, height: 820 } }, () => {
    if (!sessionStorage.getItem('seeded')) { localStorage.setItem('tsuzuri.tourAutoStarted', 'true'); localStorage.setItem('tsuzuri.tutorialVer', '2'); }
  });
  const env = { phone: false };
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
  await press(env, page.locator('.tour-welcome-pop .tour-next'));
  await page.waitForFunction(() => { const s = Tsuzuri.Tour.state(); return s && s.id === 'first' && s.kind === 'doing'; }, null, { timeout: 15000 });
  assert(await page.evaluate(() => Tsuzuri.Tour.isPractice(Tsuzuri.App.project)), '「1分で試す」で、自分の作品ではなく練習帳を開く');
  // 練習の途中で自分の作品を開くと「練習帳に戻る」。「お手本」を押しても、自分の作品には書かない
  await press(env, page.locator('.nav-item[data-route="home"]'));
  await press(env, page.locator('.project-card', { hasText: 'わたしの長編' }));
  await page.waitForFunction(() => { const a = document.querySelector('.tour-away'); return !!a && !a.hidden && /練習帳に戻る/.test(a.textContent); }, null, { timeout: 5000 });
  const awayText = await page.locator('.tour-away').textContent();
  await press(env, page.locator('.tour-pop .tour-demo'));
  await page.waitForFunction(() => Tsuzuri.Tour.isPractice(Tsuzuri.App.project), null, { timeout: 8000 });
  await page.waitForTimeout(400);
  const mid = await snap();
  assert(/練習帳に戻る/.test(awayText) && mid.data === before.data, '練習の途中で自分の作品を開くと「練習帳に戻る」を出し、「お手本」を押しても自分の作品には書かない');
  // × で閉じると、元の作品に戻るボタン
  await press(env, page.locator('.tour-pop .tour-close'));
  await page.waitForTimeout(300);
  const back = page.locator('#toast .toast-action', { hasText: '「わたしの長編」に戻る' });
  assert(await back.count() === 1 && /練習を中断しました/.test(await page.locator('#toast').textContent()), '練習を閉じると、続きの場所を知らせ、元の作品に戻るボタンを出す');
  await press(env, back);
  await page.waitForFunction(() => Tsuzuri.App.project && Tsuzuri.App.project.title === 'わたしの長編', null, { timeout: 5000 });
  // 吹き出しの中で Esc を押すと閉じる（アプリの Esc とはぶつからない）
  await press(env, page.locator('.nav-help'));
  await press(env, modalOf(page, '使い方').locator('.tour-item', { hasText: '添削で直してみよう' }));
  await page.waitForFunction(() => { const s = Tsuzuri.Tour.state(); return s && s.id === 'fix' && s.kind !== 'loading'; }, null, { timeout: 10000 });
  await page.waitForTimeout(300);
  await page.locator('.tour-pop .tour-title').click();
  await page.keyboard.press('Escape');
  await page.waitForTimeout(200);
  assert(!(await page.evaluate(() => Tsuzuri.Tour.isActive())) && await page.locator('.tour-layer').count() === 0, '吹き出しの中で Esc を押すと、練習を閉じる');
  const end = await snap();
  assert(end.data === before.data && end.settings === before.settings, '練習のあとも、自分の作品と設定は変わらない');
  await page.reload();
  await page.waitForTimeout(1500);
  assert(await page.locator('.tour-welcome-pop').count() === 0 && !(await page.evaluate(() => Tsuzuri.Tour.isActive())), '次に開いたときは、もう「ようこそ」を出さない');
  assert(errors.length === 0, 'エラーなし ' + errors.join(' / '));
  await ctx.close();
}

/** 「ようこそ」で「あとで」を選んだ人：練習帳を作らず、どこから始められるかを知らせる。次からは出さない */
async function later(browser) {
  console.log('「あとで」を選んだとき（スマートフォン）');
  const { ctx, page, errors } = await open(browser, Object.assign({}, devices['Pixel 7']));
  await page.goto(BASE);
  await page.waitForSelector('.tour-welcome-pop .tour-title', { timeout: 15000 });
  await page.locator('.tour-welcome-pop .btn', { hasText: 'あとで' }).tap();
  await page.waitForTimeout(300);
  const toastText = await page.locator('#toast').textContent();
  const n = await page.evaluate(async () => (await Tsuzuri.Store.listProjects()).length);
  assert(await page.locator('.tour-layer').count() === 0 && n === 0 && /「設定」の中の「使い方」/.test(toastText), '「あとで」で閉じ、練習帳は作らず、使い方の場所（設定の中）を知らせる');
  await page.reload();
  await page.waitForTimeout(1500);
  assert(await page.locator('.tour-layer').count() === 0, '次に開いたときは、もう出ない');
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
  const w = await page.evaluate(() => {
    const pop = document.querySelector('.tour-welcome-pop');
    const r = pop.getBoundingClientRect();
    return {
      title: pop.querySelector('.tour-title').textContent, text: pop.textContent,
      legend: pop.querySelectorAll('.tour-legend li').length, chips: Array.from(pop.querySelectorAll('.tour-legend .tour-chip')).map((c) => c.textContent),
      inView: r.top >= 0 && r.bottom <= innerHeight + 1, scrolls: pop.scrollHeight > pop.clientHeight + 2 ? getComputedStyle(pop).overflowY : 'fits',
      done: localStorage.getItem('tsuzuri.toursDone'), ver: localStorage.getItem('tsuzuri.tutorialVer'),
    };
  });
  assert(w.title === '使い方の案内を、わかりやすくしました' && /同じ絵/.test(w.text) && /番号/.test(w.text) && /言葉には、説明/.test(w.text),
    '前の版で案内を使っていた端末には、何が変わったか（ボタンを絵で示す・手順に番号・言葉の説明）を知らせる');
  assert(w.legend === 4 && /輪で囲んだ所が、次に押す所/.test(w.text) && w.chips.includes('困ったとき') && w.chips.includes('お手本') && /いつでもやめられます/.test(w.text),
    '「案内の見方」で、輪・「困ったとき」と「お手本」・できたとき・やめ方を、はじめに見せる（' + w.chips.join('・') + '）');
  assert(w.inView && (w.scrolls === 'fits' || w.scrolls === 'auto'), '「ようこそ」は画面の中に収まる（長いときは、その中で動かして読める）');
  assert(w.ver === '4' && w.done === JSON.stringify(['first', 'basics', 'lore']), '終えたレッスンの記録は消さない（' + w.done + '）');
  await page.locator('.tour-welcome-pop .btn', { hasText: 'あとで' }).tap();
  await page.waitForTimeout(300);
  await page.reload();
  await page.waitForFunction(() => window.Tsuzuri && Tsuzuri.App && Tsuzuri.App.route);
  await page.waitForTimeout(1500);
  assert(await page.locator('.tour-welcome-pop').count() === 0, '「わかりやすくしました」は一度だけ（次に開いたときは出さない）');
  assert(errors.length === 0, 'エラーなし ' + errors.join(' / '));
  await ctx.close();
}

/** 「できました」のあと、自動で次の手順へ進む：カードを押すと止まり、「使い方」で止めておける（WCAG 2.2.1 Timing Adjustable） */
async function autoAdvance(browser) {
  console.log('「できました」のあと、自動で次へ進むのを止める（パソコン）');
  const { ctx, page, errors } = await open(browser, { viewport: { width: 1280, height: 820 } }, () => {
    if (!sessionStorage.getItem('seeded')) {
      localStorage.setItem('tsuzuri.tourAutoStarted', 'true'); localStorage.setItem('tsuzuri.tutorialVer', '4'); localStorage.setItem('tsuzuri.tourOffered', 'true');
      sessionStorage.setItem('seeded', '1');
    }
  });
  const env = { phone: false };
  await page.goto(BASE);
  await page.waitForFunction(() => window.Tsuzuri && Tsuzuri.App && Tsuzuri.App.route);
  const firstDone = async () => {
    await page.evaluate(() => Tsuzuri.Tour.start('first'));
    await page.waitForFunction(() => { const s = Tsuzuri.Tour.state(); return s && s.id === 'first' && s.i === 0 && s.kind === 'doing'; }, null, { timeout: 15000 });
    await settled(page);
    await ACTIONS.first['本文を書いてみよう'](page, env);
    await page.waitForFunction(() => { const s = Tsuzuri.Tour.state(); return s && s.i === 0 && s.kind === 'success'; }, null, { timeout: 20000 });
  };
  // 「できました」のカードを押すと、自動で進むのが止まる。「次へ」で進める
  await firstDone();
  const say = await page.locator('.tour-pop .tour-auto').textContent();
  await page.locator('.tour-pop.tour-success .tour-text').click();
  await page.waitForTimeout(10000);
  const held = await page.evaluate(() => ({ s: Tsuzuri.Tour.state(), say: (document.querySelector('.tour-pop .tour-auto') || {}).textContent || '' }));
  assert(/まもなく次の手順へ進みます/.test(say) && /押すと止まります/.test(say) && held.s.i === 0 && held.s.kind === 'success' && /止めました/.test(held.say),
    '「できました」のカードに「まもなく次の手順へ進む（押すと止まる）」と書き、押すと止まる（10秒待っても進まない）');
  await press(env, page.locator('.tour-pop.tour-success .tour-next'));
  await page.waitForFunction(() => { const s = Tsuzuri.Tour.state(); return s && s.i === 1; }, null, { timeout: 5000 });
  await page.evaluate(() => Tsuzuri.Tour.stop(true));
  // 「使い方」で「できたら、自動で次の手順へ進む」を止めておくと、「次へ」を押すまで進まない
  await page.evaluate(() => Tsuzuri.Tour.menu());
  const menu = modalOf(page, '使い方');
  await menu.waitFor();
  const before = await menu.locator('.tour-auto-toggle').isChecked();
  await press(env, menu.locator('.tour-auto-toggle'));
  const stored = await page.evaluate(() => localStorage.getItem('tsuzuri.tourAuto'));
  await press(env, menu.locator('.modal-header [title="閉じる"]').first());
  await page.waitForTimeout(200);
  await firstDone();
  await page.waitForTimeout(10000);
  const still = await page.evaluate(() => ({ s: Tsuzuri.Tour.state(), line: !!document.querySelector('.tour-pop .tour-auto') }));
  assert(before && stored === 'false' && still.s.i === 0 && still.s.kind === 'success' && !still.line,
    '「使い方」で「できたら、自動で次の手順へ進む」を止めると、「できました」のあとは「次へ」を押すまで進まない');
  await press(env, page.locator('.tour-pop.tour-success .tour-next'));
  await page.waitForFunction(() => { const s = Tsuzuri.Tour.state(); return s && s.i === 1; }, null, { timeout: 5000 });
  await page.evaluate(() => Tsuzuri.Tour.stop(true));
  assert(errors.length === 0, 'エラーなし ' + errors.join(' / '));
  await ctx.close();
}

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
  const env = { phone: !!ctxOpts.hasTouch, kbd: !!kbd };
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
    for (const w of (env.phone ? PC_ONLY : PHONE_ONLY)) if (t.text.includes(w)) words.push(`${what}「${w}」`);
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
  await page.waitForFunction(() => { const s = Tsuzuri.Tour.state(); return s && s.kind !== 'loading'; }, null, { timeout: 10000 });
  await go('lore');
  assert(!(await noTipFor(2600)), 'レッスンの間は、ヒントを出さない');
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
  assert(!words.length, (env.phone ? 'スマートフォンのヒントに、パソコンだけの言い方がない' : 'パソコンのヒントに、スマートフォンだけの言い方がない') + list(words));
  assert(errors.length === 0, 'エラーなし ' + errors.join(' / '));
  await ctx.close();
}

(async () => {
  const browser = await chromium.launch();
  const only = (process.env.E2E_ONLY || '').split(',').filter(Boolean);
  const run = (k) => !only.length || only.includes(k);
  try {
    if (run('desktop')) await fullRun(browser, 'パソコン：全レッスンを操作して行う', { viewport: { width: 1366, height: 860 } });
    if (run('phone')) await fullRun(browser, 'スマートフォン：全レッスンを指で操作して行う', Object.assign({}, devices['iPhone 13']));
    if (run('phone')) await mapSwipe(browser);
    if (run('kbd')) await keyboardWriting(browser);
    if (run('kbd')) await mapTyping(browser);
    if (run('kbd')) await fullRun(browser, 'スマートフォン（画面のキーボードあり）：全レッスンを指で操作して行う', Object.assign({}, devices['iPhone 13']), { kbd: true });
    if (run('existing')) await existingUser(browser);
    if (run('renewed')) await renewedV3(browser);
    if (run('auto')) await autoAdvance(browser);
    if (run('tips')) await tipsRun(browser, 'その場のヒント（パソコン）', { viewport: { width: 1280, height: 820 } });
    if (run('tips')) await tipsRun(browser, 'その場のヒント（スマートフォン・画面のキーボードあり）', Object.assign({}, devices['iPhone 13']), true);
    if (run('later')) await later(browser);
    if (run('samples')) await sampleTours(browser, '見学ツアー（パソコン）', { viewport: { width: 1280, height: 820 } });
    if (run('samples')) await sampleTours(browser, '見学ツアー（スマートフォン）', Object.assign({}, devices['Pixel 7']));
    console.log('すべて成功');
  } catch (e) {
    console.error(e.message);
    process.exitCode = 1;
  } finally {
    await browser.close();
  }
})();
