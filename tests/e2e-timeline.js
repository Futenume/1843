// 設定資料の「年表」：世界（時代）ごとの段に分けて、同じ時期の出来事を縦にそろえる。
//   python3 -m http.server 8765 &   （リポジトリ直下で） のあとに  node tests/e2e-timeline.js
//   一部だけ：E2E_ONLY=pc（段と出来事）・phone（同じことを、スマートフォンで）・circles（丸・種類・大きさ）・sideways（横画面）・months（世界ごとの月日）。いくつかなら「,」で区切る
// ・段に分けていない作品は、これまでどおりの縦の一覧（並べ替えを戻しても、あとで足した出来事が消えない）
// ・段に分ける／段の名前・順番を変える／段を足す・なくす／分けるのをやめる。どれも、出来事は1つも消えない・元に戻せる
// ・暦が違っていても「同じ時期」にすると縦にそろう。時期の書き方が同じなら自動でそろう。違う時期の丸は、縦にそろわない
// ・前へ・後ろへ、時期の順、書いた時期による並べ直し。動かせないときは、わけを知らせる
// ・スマートフォンで、画面ごと横に動かない・押す所が 44px 以上・勝手にキーボードを出さない
// ・保存して開き直しても同じ。書き出し・印刷・地図にも段が出る
// ・丸は、どれも同じ大きさで、字を書かない。見分けは、「重要」「些細な事」などの種類の、色と形
// ・丸を押すと、内容が出て、もう一度押すまで、出たまま。いくつも並べて見られる
// ・開いた最初は、標準の大きさで、「物語の今」がまん中。そこから大きくも小さくもできて、「標準」でいつでも戻れる。大きさは、ボタン・指2本・Ctrl＋ホイール・キーで変えられる。どの大きさでも、出来事は減らず、並びも変わらない。決めた大きさは、アプリを開いている間は残る
// ・小さくすると、近い出来事が、1週間・1か月の丸（違う色の二重の丸）にまとまり、押すと中の1日1日が見られる。いちばん大きくすると、1日が丸1つになり、書いていない日にも書ける
// ・線はものさし：線の長さが、時間の長さ（16年は15年より、ちょうど1年分だけ長い）。数えられる目もりと、年の数が付く。飛びぬけて長い間は、途中を切って、波の形のしるしを付ける
// ・丸から丸へ、1つずつ別の橋をかけて、まん中に「16年後」を書く
// ・時間の進み方が違う段には、砂時計だけが付く。押すと「「現代」の1日 ＝ この段の1年」が出る
// ・開いた最初の表は、時間の進み方や大きさを変えて戻したあとの表と、まったく同じ
// ・横画面：端末を横にするか「横画面で見る」を押すと、表が画面いっぱいになり、2つの段と「同じ時期」と内容が、いちどに見える。「縦に戻す」か、年表を離れると、元の向き
// ・段ごとに色と印が違い、どの画面の色でも字が読める。全体の図で、見ている所が分かり、押した所へ動く
// ・どの段も同じ1本の時間の軸。同じ時期は、段をまたぐ帯で囲む。最後に内容を出した出来事からは、ほかの段まで点線を引き、そこではいつかを内容に書く
// ・月のない世界（段）には、月を書かない。段ごとに、月日はない・地球と同じ・自分で決める（1年の月の数・1か月の日数・月の名前）を選べて、目もり・間の長さ・丸の下の日付が、それに合う
// ・時間がまだそろっていない段は、知らせて、1組選べるようにする。段ごとに、時間の進み方（現代の1日＝異世界の1年など）を決められる
const { chromium, devices } = require('playwright');
const BASE = process.env.BASE_URL || 'http://127.0.0.1:8765/index.html';
let ng = 0;
const ok = (c, m, x) => { if (!c) ng++; console.log((c ? '  ✓ ' : '  ✗ ') + m + (c || x === undefined ? '' : '　→ ' + JSON.stringify(x))); };
const near2 = (p, q, d) => Math.abs(p - q) < d;

/** 年表の表を読む・押すための道具（どのテストでも使う） */
function tools(page, phone) {
  /** 画面の中に置く小道具（window.T）。丸の部品には、何の丸か（item）が付いている */
  const init = () => {
    const all = (sel, el) => [...(el || document).querySelectorAll(sel)]; const R = (e) => e.getBoundingClientRect();
    const shown = (e) => R(e).width > 0 && getComputedStyle(e).visibility !== 'hidden';
    window.T = {
      all, R, shown,
      title: (c) => (c.item.list ? '〔' + c.item.list.map((o) => o.t.title).join('・') + '〕' : c.item.t.title || ''),
      /** 見えている丸（まとまった丸も）。row … その段だけ */
      cards: (row) => all('.tlb-at:not([hidden]) > .tlb-card', row),
      /** その題の出来事の丸（まとまっていれば、まとまった丸） */
      of: (t) => window.T.cards().find((c) => (c.item.list ? c.item.list.some((o) => o.t.title === t) : c.item.t.title === t)),
      /** 丸のまん中（li の左上） */
      dot: (c) => { const r = R(c.closest('li')); return { x: r.left, y: r.top }; },
    };
  };
  const press = (sel) => (phone ? page.locator(sel).first().tap() : page.locator(sel).first().click());
  const byText = (sel, text) => page.locator(sel, { hasText: text }).first();
  const pressText = (sel, text) => (phone ? byText(sel, text).tap() : byText(sel, text).click());
  const undo = async () => { await page.locator('#toast button').click(); await page.waitForTimeout(80); };
  const closed = () => page.waitForFunction(() => !document.querySelector('.modal-overlay'));
  /** 表の並び：段ごとの出来事 { t: 題, x: 丸のまん中（表の中の px）, col: 列, same: 同じ時期, sr: 読み上げの字 } と、橋の字・帯の数 */
  const board = () => page.evaluate(() => {
    const { all, R, cards, title } = window.T; const o = R(document.querySelector('.tlb-in')).left;
    const rows = all('.tlb-row').map((r) => ({ name: r.querySelector('.tlb-name').textContent, gaps: all('.tlb-gap:not([hidden])', r).map((e) => e.textContent), cards: cards(r).map((c) => ({ t: title(c), x: Math.round(R(c.closest('li')).left - o), col: +c.closest('li').dataset.col, same: !!c.item.same, sr: c.getAttribute('aria-label') })) })); // gaps … 橋の上の字を、左から順に
    return { rows, bands: all('.tlb-band').length };
  });
  /** 出している内容の札の全部（上から順） */
  const cardsNow = () => page.evaluate(() => {
    const { all, title } = window.T;
    return all('#tlb-cards > .tlb-panel').map((e) => { const q = (sel) => (e.querySelector(sel) || {}).textContent || ''; const no = e.querySelector('.tlb-panel-row > .tlb-num'); return { id: e.id, no: no ? no.textContent : '', row: q('.tlb-panel-row > span'), when: q('.tlb-panel-when'), title: q('.tlb-panel-title'), desc: q('.tlb-panel-desc'), ages: q('.tl-ages'), kind: q('.tlb-kind'), mates: all('.tlb-mate', e).map((b) => b.textContent), facts: Object.fromEntries(all('.tlb-fact', e).map((p) => [p.firstChild.textContent, p.lastChild.textContent])), bad: q('.tlb-bad'), last: e.classList.contains('is-last'), btns: all('button', e).map((b) => b.getAttribute('data-do')).join(), open: all('.tlb-card[aria-expanded=true]').map(title) }; });
  });
  /** 最後に出した札（1つなら、それ）。何も出していなければ null */
  const panel = async () => { const l = await cardsNow(); return l.find((c) => c.last) || l[0] || null; };
  /** その題の丸を、見える所まで動かして、押す */
  const press1 = async (t) => { await page.evaluate((s) => { window.T.all('[data-hit]').forEach((e) => e.removeAttribute('data-hit')); const c = window.T.of(s); c.scrollIntoView({ block: 'nearest', inline: 'center' }); c.setAttribute('data-hit', '1'); }, t); await page.waitForTimeout(60); await press('.tlb-card[data-hit]'); await page.waitForTimeout(60); };
  /** 出している内容を、全部しまう */
  const shut = async () => { const n = (await cardsNow()).length; if (n > 1) await press('.tlb-cards-top .btn'); else if (n) await press('.tlb-close'); if (n) await page.waitForTimeout(50); };
  /** その出来事の内容だけを出す */
  const peek = async (t) => { await shut(); await press1(t); return panel(); };
  /** 内容を出して、「書き直す」を押す */
  const open = async (t) => { await peek(t); await press('.tlb-edit'); await page.waitForSelector('.tl-dlg'); await page.waitForTimeout(60); };
  const done = async () => { await pressText('.modal-footer .btn', '閉じる'); await closed(); await page.waitForTimeout(40); };
  /** 表の大きさと、重なり・はみ出し。u … 標準の大きさの何倍か、at … 丸の場所（題 → 画面の中の px） */
  const zoom = () => page.evaluate(() => {
    const { all, R, shown, cards, title, dot } = window.T; const w = document.querySelector('.tlb'); const name = document.querySelector('.tlb-name').offsetWidth;
    const over = (a, b) => a.left < b.right - 0.6 && a.right > b.left + 0.6 && a.top < b.bottom - 0.6 && a.bottom > b.top + 0.6;
    const ball = (c) => { const r = c.offsetWidth / 2; const o = dot(c); return { left: o.x - r, right: o.x + r, top: o.y - r, bottom: o.y + r }; };
    const rows = all('.tlb-row'); const seen = [...cards(), ...all('.tlb-blank')]; const box = R(w);
    const words = (r) => all('.tlb-gap, .tlb-no, .tlb-add, .tlb-under > *', r).filter(shown).filter((e) => e.textContent || e.matches('.tlb-add')).map((e) => [e.textContent || '＋', R(e)]);
    const hit = rows.flatMap((r) => { const l = [...[...cards(r), ...all('.tlb-blank', r)].map((c) => ['丸' + (c.item.k == null ? title(c) : ''), ball(c)]), ...words(r)]; return l.filter((a, i) => l.some((b, j) => j !== i && over(a[1], b[1]))).map((a) => a[0].slice(0, 14)); });
    const spill = rows.flatMap((r) => { const b = R(r.querySelector('.tlb-lane')); return words(r).filter(([, q]) => q.left < b.left - 1 || q.right > b.right + 1).map((q) => q[0]); });
    const at = {}; cards().forEach((c) => { const { x } = dot(c); (c.item.list || [c.item]).forEach((o) => { at[o.t.title] = x - box.left; }); });
    const btns = all('.tlb-zoom');
    return {
      u: +w.dataset.zoom, at, left: w.scrollLeft, max: w.scrollWidth - w.clientWidth, name, wide: w.clientWidth, page: document.documentElement.scrollWidth <= innerWidth + 1 && Math.abs(visualViewport.scale - 1) < 0.01,
      cols: rows.map((r) => cards(r).map((c) => (c.item.list || [c.item]).map((o) => o.t.title).join('/')).join('/')).join('|'), // 段ごとの出来事（まとまった丸の中も）を、左から順に
      hit, spill, ball: [...new Set(seen.map((c) => +R(c.querySelector('.tl-kind')).width.toFixed(1)))], high: rows.map((r) => Math.round(R(r).height)).join(),
      dots: cards().length, some: cards().filter((c) => c.item.list).length, days: all('.tlb-blank').length, chips: all('.tlb-gap').filter(shown).length,
      least: Math.min(...all('.tlb-gap, .tlb-no, .tlb-under > *').filter(shown).filter((e) => e.textContent).map((e) => parseFloat(getComputedStyle(e).fontSize))),
      off: [btns[0], btns[4]].map((b) => b.getAttribute('aria-disabled')).join(), on: btns.slice(1, 4).filter((b) => b.getAttribute('aria-pressed') === 'true').map((b) => b.textContent).join(), keep: localStorage.getItem('tsuzuri.timelineZoom'), legend: document.querySelector('.tlb-legend').textContent,
    };
  });
  /** 大きさのボタン：0「−」・1「最小」・2「標準」・3「最大」・4「＋」。押せない見た目のときも、押してみる */
  const tapZoom = async (i, times = 1) => { await page.evaluate((n) => { const e = document.querySelectorAll('.tlb-zoom')[n]; const r = e.getBoundingClientRect(); const at = document.elementFromPoint((r.left + r.right) / 2, (r.top + r.bottom) / 2); if (!at || !e.contains(at)) e.scrollIntoView({ block: 'center' }); }, i); for (let k = 0; k < times; k++) await page.locator('.tlb-zoom').nth(i)[phone ? 'tap' : 'click']({ force: true }); await page.waitForTimeout(60); return zoom(); };
  /** 作品を作って、その年表を開く。list … [段の番号, 時期, 題, そのほか] */
  const make = async (title, rows, list, more) => {
    await page.evaluate(async ([name, lanes, events, set]) => {
      const q = Tsuzuri.Store.newProject(name); q.timelineRows = lanes.map((r, i) => Object.assign({ id: 'r' + i }, typeof r === 'string' ? { name: r } : r)); Object.assign(q, set);
      events.forEach(([r, when, t, o], i) => q.timeline.push(Object.assign({ id: 'e' + i, row: 'r' + r, when, title: t, desc: '' }, o)));
      await Tsuzuri.Store.saveProject(q); await Tsuzuri.App.openProject(q.id, 'lore'); Tsuzuri.App.navigate('lore', { tab: 'timeline' });
    }, [title, rows, list, more || {}]);
    await page.waitForFunction((n) => Tsuzuri.App.project.timeline.length === n && document.querySelectorAll('.tlb-at').length >= n, list.length); await page.waitForTimeout(260);
  };
  /** ほかの画面へ行って、年表に戻る */
  const comeBack = async () => { await page.evaluate(() => Tsuzuri.App.navigate('plot')); await page.waitForTimeout(120); await page.evaluate(() => Tsuzuri.App.navigate('lore', { tab: 'timeline' })); await page.waitForSelector('.tlb-card'); await page.waitForTimeout(220); };
  return { init, press, byText, pressText, undo, closed, board, cardsNow, panel, press1, shut, peek, open, done, zoom, tapZoom, make, comeBack };
}
const ready = async (page, tips) => { await page.addInitScript((off) => { try { ['tourAutoStarted', 'tourOffered', 'renameNoticed'].forEach((k) => localStorage.setItem('tsuzuri.' + k, 'true')); localStorage.setItem('tsuzuri.tutorialVer', '4'); localStorage.setItem('tsuzuri.tips', 'false'); if (off) localStorage.setItem('tsuzuri.tipsOff', 'true'); } catch (e) { /* なし */ } }, tips); };
/** 大きさを変えても、出来事が減らず、並びも変わらず、字も丸も重ならない・はみ出さない */
const fine = (z, was) => z.cols === was.cols && z.high === was.high && !z.hit.length && !z.spill.length && z.page && z.least >= 10 && z.ball.length === 1;

/** 字の濃さ：sel の字が、下の色に対して 4.5:1 より薄い所（明るい・セピア・暗い画面） */
const faint = (page, sel) => page.evaluate((what) => {
  const cv = document.createElement('canvas').getContext('2d', { willReadFrequently: true }); const root = document.documentElement; const was = root.dataset.theme; const bad = []; let n = 0;
  const over = (css, under) => { cv.clearRect(0, 0, 1, 1); cv.fillStyle = css; cv.fillRect(0, 0, 1, 1); const [r, g, b, a] = cv.getImageData(0, 0, 1, 1).data; const k = a / 255; return [r, g, b].map((c, i) => c * k + under[i] * (1 - k)); };
  const ground = (e) => { const chain = []; for (let q = e; q; q = q.parentElement) chain.unshift(getComputedStyle(q).backgroundColor); return chain.reduce((c, css) => over(css, c), [255, 255, 255]); };
  const lum = (c) => { const [r, g, b] = c.map((x) => { x /= 255; return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
  const still = new CSSStyleSheet(); still.replaceSync('*, *::before, *::after { transition: none !important; }'); document.adoptedStyleSheets = [...document.adoptedStyleSheets, still];
  ['light', 'sepia', 'dark'].forEach((th) => { root.dataset.theme = th; document.querySelectorAll(what).forEach((e) => { if (!e.textContent || !e.getClientRects().length) return; n++; const g = ground(e); const r = ratio(over(getComputedStyle(e).color, g), g); if (r < 4.5) bad.push([th, e.className || e.tagName, e.textContent.slice(0, 8), +r.toFixed(2)]); }); });
  if (was) root.dataset.theme = was; else delete root.dataset.theme;
  document.adoptedStyleSheets = document.adoptedStyleSheets.filter((q) => q !== still);
  return { n, bad };
}, sel);

async function run(browser, name, dev) {
  console.log(name);
  const phone = !!dev.isMobile;
  const ctx = await browser.newContext(Object.assign({ serviceWorkers: 'block' }, dev));
  await ctx.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
  const page = await ctx.newPage(); const errs = [];
  const { init, press, pressText, undo, closed, board, cardsNow, panel, press1, shut, peek, open, done, zoom, tapZoom, make, comeBack } = tools(page, phone);
  await ready(page); await page.addInitScript(init);
  page.on('pageerror', (e) => errs.push(e.message));
  await page.goto(BASE);
  await page.waitForSelector('.home-feedback');
  const pid = await page.evaluate(async () => {
    const p = Tsuzuri.Store.newProject('星降る街の写本師');
    p.entries.push({ id: 'pl1', type: 'place', name: '王都ルーネ', aliases: [], fields: {}, tags: [] }, { id: 'c1', type: 'character', name: 'リオ', aliases: [], fields: { age: '15', role: '主人公' }, tags: [] });
    const E = (id, when, title, more) => p.timeline.push(Object.assign({ id, when, title, desc: '' }, more));
    E('t1', '王国暦297年', '魔王が封じられる'); E('t3', '王国暦327年 秋', '王都の工房に弟子入り', { now: true, place: 'pl1' }); E('t2', '王国暦312年 春', '写本師の家に生まれ変わる', { desc: 'リオとして生まれる。' }); E('t4', 'その三日後', '封印がゆるむ');
    await Tsuzuri.Store.saveProject(p); await Tsuzuri.App.openProject(p.id, 'lore'); Tsuzuri.App.navigate('lore', { tab: 'timeline' });
    return p.id;
  });
  const titles = () => page.evaluate(() => Tsuzuri.App.project.timeline.map((t) => t.title));
  const count = async (n, where) => { const t = await titles(); ok(t.length === n && new Set(t).size === n, `出来事は${n}件のまま（${where}）`, t); };
  const card = (z, t) => [].concat(...z.rows.map((r) => r.cards)).find((c) => c.t === t);
  /** その出来事のとき、ほかの段ではいつか（読み上げの字から。「異世界では王国暦296年ごろ」） */
  const thenOf = async (t) => (/このとき：([^。]*)/.exec(card(await board(), t).sr) || ['', ''])[1];
  const x = (b, t) => { for (const r of b.rows) for (const c of r.cards) if (c.t === t) return c.x; return null; };
  /** いま選んでいる丸 { t: 題, seen: 表の見えている所にあるか } */
  const focused = () => page.evaluate(() => { const c = document.activeElement; const w = document.querySelector('.tlb').getBoundingClientRect(); const r = c.getBoundingClientRect(); return { t: c.item && c.item.t ? c.item.t.title : '', seen: r.left >= w.left && r.right <= w.right + 1 }; });

  // ── これまでどおりの一覧 ──
  await page.waitForSelector('.timeline .tl-item');
  let v = await page.evaluate(() => ({ items: document.querySelectorAll('.tl-item').length, gaps: [...document.querySelectorAll('.tl-gap')].map((g) => g.textContent), rows: document.querySelectorAll('.tl-row-select, .tlb, .tl-tools').length, ages: document.querySelectorAll('.tl-ages')[2].textContent, order: Tsuzuri.App.project.timeline.map((t) => t.title).join('／') }));
  ok(v.items === 4 && v.rows === 0 && /^30年後/.test(v.gaps[0]) && /前/.test(v.gaps[1]) && /順番を確かめて/.test(v.gaps[1]) && /リオ 0歳/.test(v.ages), '段に分けていない作品は、これまでどおりの縦の一覧', v);
  await pressText('.btn', '時期の順に並べ替え');
  ok((await titles()).join() === '魔王が封じられる,写本師の家に生まれ変わる,王都の工房に弟子入り,封印がゆるむ', '「時期の順に並べ替え」：読めない時期の出来事は動かさない', await titles());
  await pressText('.btn', '出来事を追加');
  await page.evaluate(() => { const i = [...document.querySelectorAll('.tl-title')].pop(); i.value = '並べ替えのあとで足した'; i.dispatchEvent(new Event('input', { bubbles: true })); });
  await undo();
  ok((await titles()).join() === '魔王が封じられる,王都の工房に弟子入り,写本師の家に生まれ変わる,封印がゆるむ,並べ替えのあとで足した', '並べ替えを元に戻しても、あとで足した出来事は消えない', await titles());
  await page.evaluate(() => { [...document.querySelectorAll('.tl-item')].pop().querySelector('.tl-actions .btn:last-child').click(); });
  await count(4, '1つ足して、消したあと');

  // ── 段に分ける ──
  await press('.tl-split .btn');
  await page.waitForSelector('.tl-rows-item'); await page.waitForTimeout(80);
  v = await page.evaluate(() => ({ names: [...document.querySelectorAll('.tl-rows-item input')].map((i) => i.value), home: document.querySelector('.tl-dlg select').selectedOptions[0].textContent, focus: document.activeElement.tagName, inside: !!document.activeElement.closest('.modal'), rows: Tsuzuri.App.project.timelineRows.length }));
  ok(v.names.join() === '現代,異世界' && v.home === '異世界' && v.rows === 0, 'はじめは「現代」「異世界」。いまある出来事（王国暦）は「異世界」に入れる案になる', v);
  ok(v.inside && (phone ? v.focus !== 'INPUT' : v.focus === 'INPUT'), phone ? '画面を開いただけでは、キーボードを出さない' : '名前の欄から始まる', v);
  await pressText('.tl-dlg .chip', '過去・現在');
  v = await page.evaluate(() => ({ names: [...document.querySelectorAll('.tl-rows-item input')].map((i) => i.value).join(), home: document.querySelector('.tl-dlg select').selectedOptions[0].textContent }));
  ok(v.names === '過去,現在' && v.home === '現在', '名前の例を押すと、名前が入る', v);
  await pressText('.tl-dlg .chip', '現代・異世界');
  await pressText('.modal-footer .btn', 'この段に分ける');
  await page.waitForSelector('.tlb');
  let b = await board();
  ok(b.rows.length === 2 && b.rows[0].name === '現代' && b.rows[0].cards.length === 0 && b.rows[1].cards.length === 4, '上の段が現代、下の段が異世界になる。いまある出来事は、異世界の段に並ぶ', b);
  await undo(); await page.waitForSelector('.timeline');
  ok(await page.evaluate(() => { const p = Tsuzuri.App.project; return !p.timelineRows.length && p.timeline.length === 4 && p.timeline.every((t) => !t.row) && p.timeline[1].title === '王都の工房に弟子入り'; }), '「元に戻す」で、分ける前の一覧にそのまま戻る');
  await press('.tl-split .btn'); await page.waitForSelector('.tl-rows-item'); await pressText('.modal-footer .btn', 'この段に分ける'); await page.waitForSelector('.tlb');
  await pressText('.btn', '時期の順に並べ替え');
  b = await board();
  ok(b.rows[1].cards.map((c) => c.t).join() === '魔王が封じられる,写本師の家に生まれ変わる,王都の工房に弟子入り,封印がゆるむ' && /^15年後,15年6か月後/.test(b.rows[1].gaps.join()) && /前の出来事から三日後/.test(b.rows[1].cards[3].sr), '段の中で、時期の順に並べ替えられる。丸から丸への橋に「15年後」と出る（短い間は、読み上げと内容の欄で分かる）', b.rows[1]);

  // ── 出来事を足す ──
  const add = async (row, when, title) => {
    await press(`.tlb-row >> nth=${row} >> .tlb-add`); await page.waitForSelector('.tl-dlg'); await page.waitForTimeout(60);
    const f = await page.evaluate(() => document.activeElement === document.querySelector('.tl-dlg input[type=text]'));
    if (when) await page.locator('.tl-dlg input[type=text]').nth(0).fill(when);
    if (title) await page.locator('.tl-dlg input[type=text]').nth(1).fill(title);
    return f;
  };
  ok(await add(0, '2010年', '佐藤蓮、生まれる'), '段の終わりの「＋」で、書く画面が開き、「時期」の欄から始まる');
  // 時期を書いたすぐあとに「閉じる」を押しても、ちゃんと閉じる（欄の下の高さが変わって、押す所がずれないこと）
  await page.locator('.tl-dlg input[type=text]').nth(0).fill('2010年4月'); await done();
  v = await focused();
  ok(v.t === '佐藤蓮、生まれる' && v.seen, '閉じると、足した出来事の丸が見える所に出て、そこに戻る', v);
  v = await panel(); ok(v && v.title === '佐藤蓮、生まれる' && v.when === '2010年4月' && v.open.join() === '佐藤蓮、生まれる', 'その出来事の内容が、表の下に出ている', v);
  await add(0); await done();
  await count(5, '何も書かずに閉じた出来事は残さない');
  await add(0, '2026年4月', '交通事故にあう'); await done();
  b = await board();
  const all = (z) => z.rows.reduce((l, r) => l.concat(r.cards.map((c) => c.x)), []);
  ok(b.bands === 0 && new Set(all(b)).size === 6, '同じ時期の出来事がないうちは、どの丸も縦にそろわない（まぎらわしくない）', b);

  // ── 時間がまだそろっていない段 ──
  await peek('佐藤蓮、生まれる');
  v = await page.evaluate(() => ({ t: [...document.querySelectorAll('.tlb-guide-item > p')].map((e) => e.textContent), light: [...document.querySelectorAll('.tlb-card')].map((e) => e.getAttribute('aria-label')).join('').includes('このとき'), line: [...document.querySelectorAll('.tlb-then')].filter((e) => !e.hidden).length }));
  ok(v.t.length === 1 && /「異世界」の年が、「現代」のいつにあたるか、まだ分かりません/.test(v.t[0]) && !v.light && v.line === 1, '暦が違い、「同じ時期」が1組もないときは、まだそろわないことを知らせる。いつにあたるかは、当てずっぽうで書かない（点線も、ほかの段へは引かない）', v);
  const t0 = JSON.stringify(await titles());
  await pressText('.tlb-guide .btn', '同じ時期を選ぶ'); await page.waitForSelector('.tl-dlg select[data-row="1"]'); await page.waitForTimeout(60);
  ok(await page.evaluate(() => document.activeElement.matches('select[data-row="0"]')), '「同じ時期を選ぶ」で、それぞれの段から1つずつ選ぶ画面が開く');
  await page.locator('.tl-dlg select[data-row="0"]').selectOption({ label: '2026年4月　交通事故にあう' });
  await pressText('.modal-footer .btn', '同じ時期にする'); await page.waitForTimeout(40);
  v = await page.evaluate(() => ({ t: document.querySelector('.tl-dlg .tl-say').textContent, f: document.activeElement.getAttribute('data-row') }));
  ok(v.t === '「異世界」の出来事を選んでください。' && v.f === '1', '片方しか選んでいないときは、閉じずに、足りないほうを知らせる', v);
  await page.locator('.tl-dlg select[data-row="1"]').selectOption({ label: '王国暦312年 春　写本師の家に生まれ変わる' });
  await pressText('.modal-footer .btn', '同じ時期にする'); await closed(); await page.waitForTimeout(120); b = await board();
  v = await page.evaluate(() => { const c = document.activeElement; const w = document.querySelector('.tlb').getBoundingClientRect(); const r = c.getBoundingClientRect(); return { guide: document.querySelectorAll('.tlb-guide-item').length, t: c.item ? window.T.title(c) : '', seen: r.left >= w.left && r.right <= w.right + 1, toast: document.querySelector('#toast').textContent }; });
  ok(b.bands === 1 && x(b, '交通事故にあう') === x(b, '写本師の家に生まれ変わる') && !v.guide && v.seen && v.t === '写本師の家に生まれ変わる' && /「交通事故にあう」と「写本師の家に生まれ変わる」を、同じ時期にしました/.test(v.toast), '1組選ぶと、2つが縦にそろって帯が付き、案内が消える。そろった所が見える', { v, b });
  // 何も決めていなければ、どの段も同じ速さ：現代の1年＝異世界の1年
  v = [await thenOf('佐藤蓮、生まれる'), await thenOf('魔王が封じられる'), await thenOf('王都の工房に弟子入り')];
  ok(v.join() === '異世界では王国暦296年ごろ,現代では2011年ごろ,現代では2041年ごろ', 'どの段も同じ時間の軸。ほかの段ではいつにあたるかが分かる（現代の1年＝異世界の1年）', v);
  await undo(); b = await board();
  ok(b.bands === 0 && await page.evaluate(() => document.querySelectorAll('.tlb-guide-item').length === 1 && !Tsuzuri.App.project.timeline.some((t) => t.sync)) && JSON.stringify(await titles()) === t0, '「元に戻す」で、そろえる前に戻る（並びも、印も）', b);
  await count(6, '1組選んで、元に戻したあと');

  // ── 同じ時期 ──
  await open('交通事故にあう');
  v = await page.evaluate(() => ({ tag: document.activeElement.tagName, title: document.querySelector('.modal-header h2').textContent }));
  ok(v.tag === 'BUTTON' && v.title === '出来事を書き直す', '中身の「書き直す」で、書き直せる。開いただけでは、字の欄に入らない（キーボードを出さない）', v);
  await page.locator('.tl-mates-box select').selectOption({ label: '王国暦312年 春　写本師の家に生まれ変わる' }); await page.waitForTimeout(60);
  v = await page.evaluate(() => ({ say: document.querySelector('.tl-say').textContent, hint: document.querySelector('.tl-mates-box .field-hint').textContent, focus: document.activeElement.tagName }));
  ok(/同じ時期にしました/.test(v.say) && /異世界「写本師の家に生まれ変わる」と、縦にそろっています/.test(v.hint) && v.focus === 'SELECT', '別の暦の出来事を「同じ時期」にできる。できたことを知らせる', v);
  await done(); b = await board();
  ok(x(b, '交通事故にあう') === x(b, '写本師の家に生まれ変わる') && b.bands === 1 && new Set(all(b)).size === 5, '「同じ時期」にした2つだけが、段をまたいで縦にそろい、帯が付く', b);
  ok(/同じ時期：異世界「写本師の家に生まれ変わる」/.test(card(b, '交通事故にあう').sr) && /同じ時期：現代「交通事故にあう」/.test(card(b, '写本師の家に生まれ変わる').sr), '読み上げでも、同じ時期の相手が分かる');
  // 相手の段に、同じ時期の出来事を足す
  await open('王都の工房に弟子入り');
  await pressText('.tl-mates-box .btn', '「現代」に、同じ時期の出来事を足す');
  await page.waitForFunction(() => { const h = document.querySelector('.modal-header h2'); return h && h.textContent === '出来事を足す'; }); await page.waitForTimeout(60);
  await page.locator('.tl-dlg input[type=text]').nth(1).fill('友人たちが墓参りをする'); await done();
  b = await board();
  ok(b.rows[0].cards.length === 3 && x(b, '友人たちが墓参りをする') === x(b, '王都の工房に弟子入り') && b.bands === 2, '「現代」に、同じ時期の出来事を足せる（はじめからそろっている）', b);
  // 時期の書き方が同じなら、自動でそろう
  await add(0, 'その三日後', '自動ではそろわない'); await done();
  await add(0, '王国暦 297年', '自動でそろう'); await done();
  b = await board();
  ok(x(b, '自動でそろう') === x(b, '魔王が封じられる') && x(b, '自動ではそろわない') !== x(b, '封印がゆるむ'), '時期の書き方が同じなら、選ばなくてもそろう。「その三日後」のような、はっきりしない書き方ではそろえない', b);
  // 同じ時期の帯：上の見出しから、いちばん下の段まで、そろった丸を全部囲む。見出しは字にかからない。帯は丸の後ろ
  v = await page.evaluate(() => {
    const { all, R, cards, dot } = window.T; const near = (p, q, d) => Math.abs(p - q) <= d;
    const rows = all('.tlb-row'); const list = cards();
    const hit = (r) => list.concat(all('.tlb-gap:not([hidden])')).map(R).some((c) => r.left < c.right && r.right > c.left && r.top < c.bottom - 1 && r.bottom > c.top + 1);
    const bands = all('.tlb-band').map((b) => {
      const o = R(b); const inside = list.filter((c) => { const q = dot(c).x; return q > o.left && q < o.right; });
      return { t: b.textContent, all: o.top < R(rows[0]).top && o.bottom >= R(rows[rows.length - 1]).bottom - 8, same: inside.length >= 2 && inside.every((c) => c.item.same && R(c).left > o.left + 3 && R(c).right < o.right - 3), rows: new Set(inside.map((c) => c.closest('.tlb-row'))).size, hit: hit(R(b.querySelector('b'))), seen: parseFloat(getComputedStyle(b).borderLeftWidth) >= 2 && getComputedStyle(b).backgroundColor !== 'rgba(0, 0, 0, 0)' };
    });
    all('.tlb-band').forEach((l) => { l.style.pointerEvents = 'auto'; });
    const one = list.find((c) => c.item.same); one.scrollIntoView({ block: 'center', inline: 'center' }); const c = R(one); const top = document.elementFromPoint((c.left + c.right) / 2, (c.top + c.bottom) / 2);
    all('.tlb-band').forEach((l) => { l.style.pointerEvents = ''; });
    const out = list.filter((k) => !k.item.same).every((k) => !all('.tlb-band').map(R).some((o) => R(k).right > o.left && R(k).left < o.right));
    const cols = {}; list.forEach((e) => { const k = e.closest('li').dataset.col; (cols[k] = cols[k] || []).push(dot(e).x); });
    const straight = Object.values(cols).every((l) => Math.max(...l) - Math.min(...l) < 1);
    const onAxis = list.every((e) => { const t = e.closest('.tlb-track'); return near(dot(e).y, R(t.querySelector('.tlb-wire')).top, 1); });
    return { bands, front: !!top && !!top.closest('.tlb-card'), out, straight, onAxis };
  });
  ok(v.bands.length === 3 && v.bands.every((o) => o.all && o.same && o.rows === 2 && o.seen) && v.out, '「同じ時期」は、色の付いた帯で、段をまたいで囲む。帯の中は、そろった出来事だけ（ほかの丸は、かからない）', v);
  ok(v.bands.every((o) => o.t === '同じ時期' && !o.hit) && v.front, '帯には「同じ時期」と書く。見出しは丸や字にかからず、帯は丸の後ろ', v);
  ok(v.straight && v.onAxis, 'そろった丸は、上の段から下の段まで、まっすぐ同じ場所。どの丸も、線のまん中', v);

  // ── 丸を押すと、内容が出る ──（出したままにする・いくつも並べるのは、circles で）
  v = await peek('王都の工房に弟子入り');
  ok(v && v.row === '異世界' && v.title === '王都の工房に弟子入り' && /物語の今/.test(v.when) && /王国暦327年 秋/.test(v.when) && v.facts['いつ'] === '前の出来事から15年6か月後' && v.facts['場所'] === '王都ルーネ' && v.mates.join() === '現代「友人たちが墓参りをする」' && v.open.join() === v.title, '丸を押すと、表の下に内容が出る：段・時期・題・前の出来事からの間・場所・同じ時期の相手', v);
  v = await page.evaluate(() => { const e = document.querySelector('.tlb-panel'); const p = e.getBoundingClientRect(); const nav = window.T.all('nav').map((q) => q.getBoundingClientRect()).filter((r) => r.top > innerHeight / 2 && r.width > innerWidth / 2)[0]; const r = window.T.R(window.T.of('王都の工房に弟子入り')); return { top: p.top, bottom: p.bottom, floor: nav ? nav.top : innerHeight, wide: e.scrollWidth <= e.clientWidth + 1, circle: [r.top, r.bottom] }; });
  ok(v.top >= 0 && v.bottom <= v.floor + 1 && v.wide && v.circle[0] >= 0 && v.circle[1] <= v.floor, '押すと、内容の全部が見える所まで、画面が動く。押した丸も、見えたまま', v);
  v = await page.evaluate(() => { const o = window.T.dot(document.querySelector('.tlb-card[aria-expanded=true]')).x; return window.T.all('.tlb-then').map((e) => [e.hidden, Math.abs(e.getBoundingClientRect().left + 1 - o) < 1.5, getComputedStyle(e).borderLeftStyle]); });
  ok(v.length === 2 && v.every((l) => !l[0] && l[1] && l[2] === 'dashed'), '内容を出している丸の所に、全部の段を通る点線が立つ（ほかの段では、いつか）', v);
  await press1('写本師の家に生まれ変わる'); v = await cardsNow();
  ok(v.map((c) => c.title).join() === '写本師の家に生まれ変わる,王都の工房に弟子入り' && v[0].desc === 'リオとして生まれる。' && /リオ 0歳/.test(v[0].ages) && v[0].last, 'ほかの丸を押すと、内容が増える（前の内容も、出たまま）。くわしく書いたことと、そのときの年齢も出る', v);
  await press('#tlc-t2 .tlb-mate'); await page.waitForTimeout(80); v = await cardsNow(); let f1 = await focused();
  ok(v.map((c) => c.title).sort().join() === ['交通事故にあう', '写本師の家に生まれ変わる', '王都の工房に弟子入り'].sort().join() && v.find((c) => c.last).title === '交通事故にあう' && v.find((c) => c.last).row === '現代' && f1.t === '交通事故にあう' && f1.seen, '「同じ時期」の相手を押すと、その内容も出て、その丸へ移る', { v, f1 });
  const order = await page.evaluate(() => { const p = Tsuzuri.App.project; return Tsuzuri.Timeline.arrange(p.timeline, p.timelineRows, []).order.map((t) => t.title); });
  await peek('交通事故にあう'); await press('.tlb-foot .btn[title="次の出来事"]'); await page.waitForTimeout(60); const nx = await cardsNow(); await press('.tlb-foot .btn[title="前の出来事"]'); await page.waitForTimeout(60); await press('.tlb-foot .btn[title="前の出来事"]'); await page.waitForTimeout(60); const pv = await cardsNow(); const k0 = order.indexOf('交通事故にあう');
  ok(nx.length === 1 && pv.length === 1 && nx[0].title === order[k0 + 1] && pv[0].title === order[k0 - 1], '1つだけ出しているときは、「‹」「›」で、前・次の出来事へ送れる（段をまたいで、左から右の順）', { order, nx: nx.map((c) => c.title), pv: pv.map((c) => c.title) });
  await press1(pv[0].title); ok(!(await panel()) && await page.evaluate(() => window.T.all('.tlb-then').every((e) => e.hidden) && /もう一度押すまで、出たまま/.test(document.querySelector('.tlb-hint').textContent)), '同じ丸をもう一度押すと、しまう（点線も消える）。内容の欄には、使い方が出る');
  // 丸のまわりを押しても、いちばん近い丸が開く（押せる所は、44px 以上）。段の名前（左の列）のすぐとなりの丸では、名前のほうを押したことになるので、まわりの空いた丸で見る
  for (const [dx, dy] of [[0, -21], [-21, 4], [-15, -17]]) {
    const at = await page.evaluate(() => { const c = window.T.of('交通事故にあう'); c.scrollIntoView({ block: 'center', inline: 'center' }); const r = window.T.dot(c); return [r.x, r.y]; }); await page.waitForTimeout(60);
    await (phone ? page.touchscreen.tap(at[0] + dx, at[1] + dy) : page.mouse.click(at[0] + dx, at[1] + dy)); await page.waitForTimeout(60);
    v = await panel(); ok(v && v.title === '交通事故にあう', `丸から 横${dx}・縦${dy}px ずれた所を押しても、その出来事が開く`, v); await press('.tlb-close'); await page.waitForTimeout(40);
  }
  f1 = await focused(); ok(!(await panel()) && f1.t === '交通事故にあう', '「×」でもしまえて、その丸に戻る', f1);
  // 出来事を書く画面でも、そろっていない段では、いつにあたるかが分かる
  await open('佐藤蓮、生まれる');
  v = await page.evaluate(() => window.T.all('.tl-then').map((e) => e.textContent)); await done();
  ok(v.length === 1 && v[0] === 'このとき、「異世界」では：王国暦296年ごろ', '書く画面にも、「このとき、異世界では：…」と出る', v);
  ok(await thenOf('佐藤蓮、生まれる') === '異世界では王国暦296年ごろ' && (await peek('佐藤蓮、生まれる')).facts['このとき'] === '「異世界」は、王国暦296年ごろ', '内容の欄でも、読み上げでも、ほかの段ではいつかが分かる', [card(await board(), '佐藤蓮、生まれる').sr, await panel()]);

  // ── 順番 ──
  await open('交通事故にあう');
  const say = () => page.evaluate(() => ({ t: document.querySelector('.tl-say').textContent, bad: document.querySelector('.tl-say').classList.contains('error-text') }));
  await pressText('.tl-dlg .btn', '後ろへ'); await page.waitForTimeout(40); await pressText('.tl-dlg .btn', '後ろへ'); await page.waitForTimeout(40);
  for (let i = 0; i < 6 && !(await say()).bad; i++) { await pressText('.tl-dlg .btn', '後ろへ'); await page.waitForTimeout(40); }
  v = await say();
  ok(v.bad && /より後ろへは動かせません/.test(v.t), '決まりで順番が決まっているときは動かさず、わけを知らせる', v);
  await done(); b = await board();
  ok(x(b, '交通事故にあう') === x(b, '写本師の家に生まれ変わる'), '順番を動かしても、同じ時期の相手とは、そろったまま', b);
  // 書き直した時期で、年の順の所へ
  await open('佐藤蓮、生まれる'); await page.locator('.tl-dlg input[type=text]').nth(0).fill('2009年'); await page.locator('.tl-dlg input[type=text]').nth(1).focus(); await page.waitForTimeout(80); await done();
  await add(0, '2015年', '小学校に入る'); await done(); b = await board();
  const now0 = b.rows[0].cards.map((c) => c.t);
  ok(now0.indexOf('佐藤蓮、生まれる') < now0.indexOf('小学校に入る') && now0.indexOf('小学校に入る') < now0.indexOf('交通事故にあう'), '年を書いて足すと、その段の、年の順の所に入る', now0);
  await open('小学校に入る'); await page.locator('.tl-dlg input[type=text]').nth(0).fill('2005年'); await page.locator('.tl-dlg input[type=text]').nth(1).focus(); await page.waitForTimeout(80);
  v = await say(); await done(); b = await board();
  ok(/時期の順の所へ動かしました/.test(v.t) && b.rows[0].cards.findIndex((c) => c.t === '小学校に入る') < b.rows[0].cards.findIndex((c) => c.t === '佐藤蓮、生まれる'), '時期を書き直すと、年の順の所へ動く（知らせる）', { v, r: b.rows[0].cards.map((c) => c.t) });
  await count(10, 'ここまでの全部のあと');
  // 消す・元に戻す
  await open('小学校に入る'); await pressText('.modal-footer .btn', 'この出来事を削除'); await closed();
  await count(9, '1つ消したあと'); await undo(); await count(10, '「元に戻す」のあと');

  // ── 画面の大きさ ──（開いた最初は、標準の大きさ。「最小」で、端から端まで入る）
  await shut(); await page.evaluate(() => { document.querySelector('.tlb').scrollLeft = 0; });
  const frame = () => page.evaluate(() => { const w = document.querySelector('.tlb'); return { u: +w.dataset.zoom, over: w.scrollWidth - w.clientWidth, fits: document.querySelector('.tlb-box').classList.contains('fits'), mini: document.querySelector('.tlb-mini').offsetHeight }; });
  v = await frame(); ok(v.u === 1 && v.over > 100 && !v.fits && v.mini > 0, '開いた最初は、標準の大きさ。入りきらないので、全体の図が出る', v);
  await tapZoom(1); v = await frame(); ok(v.over <= 1 && v.fits && !v.mini, '「最小」を押すと、出来事10件の年表が、端から端まで1つの画面に入る（全体の図は要らないので出さない）', v);
  await tapZoom(1); v = await frame(); ok(v.u === 1 && v.over > 100, '「最小」をもう一度押すと、前の大きさに戻る', v);
  v = await page.evaluate(() => {
    const w = document.querySelector('.tlb'); w.scrollLeft = 0; const n0 = document.querySelector('.tlb-name').getBoundingClientRect().left; w.scrollLeft = 300; const n1 = document.querySelector('.tlb-name').getBoundingClientRect().left;
    const small = window.T.all('.tl-pane button:not(.tlb-card)').filter((e) => !e.hidden && e.offsetWidth).map((e) => { const r = e.getBoundingClientRect(); return [e.textContent.slice(0, 12), Math.round(r.width), Math.round(r.height)]; }).filter(([, a, c]) => a < 44 || c < 44);
    return { page: document.documentElement.scrollWidth <= innerWidth + 1, pane: document.querySelector('.lore-detail').scrollWidth <= document.querySelector('.lore-detail').clientWidth + 1, scrolls: w.scrollWidth > w.clientWidth, moved: w.scrollLeft, stick: Math.abs(n0 - n1) < 1, small, role: w.getAttribute('role'), tab: w.tabIndex };
  });
  ok(v.page && v.pane && v.scrolls && v.moved > 0 && v.stick && v.role === 'region' && v.tab === 0, '横に動くのは表だけ（画面ごとは動かない）。段の名前は、左に残る', v);
  if (phone) ok(!v.small.filter((e) => e[0]).length && v.small.every((e) => e[1] >= 30 && e[2] >= 30), '押す所は、どれも 44px 以上（「＋」は、見た目が 30px で、まわりの 7px も押せる）', v.small);
  // 全体の図：入りきらないときに出て、見ている所を枠で示す。押した所・動かした所へ、表が動く
  const mini = () => page.evaluate(() => {
    const w = document.querySelector('.tlb'); const m = document.querySelector('.tlb-mini'); const f = document.querySelector('.tlb-mini-view'); const a = m.getBoundingClientRect(); const b = f.getBoundingClientRect(); const n = document.querySelector('.tlb-name').offsetWidth;
    return { fits: document.querySelector('.tlb-box').classList.contains('fits'), dots: m.querySelectorAll('.tlb-mini-dot').length, links: m.querySelectorAll('.tlb-mini-band').length, now: m.querySelectorAll('.tlb-mini-dot.now').length, seen: [w.scrollLeft / (w.scrollWidth - n), (w.clientWidth - n) / (w.scrollWidth - n)], box: [(b.left - a.left) / a.width, b.width / a.width], left: w.scrollLeft, max: w.scrollWidth - w.clientWidth, r: [a.left, a.top, a.width, document.querySelector('.tlb-nav').getBoundingClientRect().height], view: [b.left, b.width], hidden: !!m.closest('[aria-hidden=true]'), ends: document.querySelector('.tlb-ends').textContent };
  });
  await page.evaluate(() => document.querySelector('.tlb-nav').scrollIntoView({ block: 'center' })); await page.waitForTimeout(80); v = await mini(); // 分類のタブの下に隠れていない所で押す。枠は、表が動いた次の画面で追いつく
  ok(!v.fits && v.dots === 10 && v.links === 3 && v.now === 1 && near2(v.box[0], v.seen[0], 0.02) && near2(v.box[1], v.seen[1], 0.02) && v.ends === '古い新しい' && v.hidden && v.r[3] >= 44, '全体の図に、出来事の数だけの点と、同じ時期の帯。いま見えている所を、枠で示す', v);
  const tapAt = (px, py) => (phone ? page.touchscreen.tap(px, py) : page.mouse.click(px, py));
  await tapAt(v.r[0] + v.r[2] - 4, v.r[1] + 20); await page.waitForTimeout(80); v = await mini();
  ok(near2(v.left, v.max, 2) && near2(v.box[0] + v.box[1], 1, 0.02), '全体の図の右の端を押すと、いちばん新しい所へ動く', v);
  if (!phone) {
    await page.mouse.move(v.view[0] + v.view[1] / 2, v.r[1] + 20); await page.mouse.down(); await page.waitForTimeout(40); const mid = (await mini()).left; await page.mouse.move(v.view[0] + v.view[1] / 2 - 60, v.r[1] + 24, { steps: 4 }); await page.mouse.up(); await page.waitForTimeout(80); const w = await mini();
    ok(near2(mid, v.left, 2) && near2(v.view[0] - w.view[0], 60, 3), '枠をつかんで動かすと、その分だけ動く（つかんだだけでは、動かない）', [v.left, mid, v.view[0], w.view[0]]);
  }
  await page.evaluate(() => { document.querySelector('.tlb').scrollLeft = 200; });
  if (phone) ok(/指で横に動かせます。指2本で.+「最小」で、.+「最大」で、.+「標準」で、.+種類/.test(await page.locator('.tl-pane > p').last().textContent()), 'スマートフォンでは、表の動かし方・大きさのボタン・種類のことを、表の下に書く');
  // ほかの画面へ行って戻っても、見ていた所から
  await peek('魔王が封じられる'); await press1('写本師の家に生まれ変わる'); await page.evaluate(() => { document.querySelector('.tlb').scrollLeft = 200; }); await page.waitForTimeout(120); const at0 = (await mini()).left;
  await comeBack();
  v = await page.evaluate(() => ({ left: document.querySelector('.tlb').scrollLeft, tab: document.querySelector('.lore-tab.active').textContent }));
  ok(at0 > 100 && Math.abs(v.left - at0) < 3 && /年表/.test(v.tab), 'ほかの画面から戻っても、横の、見ていた所のまま', { v, at0 });
  v = await cardsNow(); ok(v.map((c) => c.title).join() === '魔王が封じられる,写本師の家に生まれ変わる', '出していた内容も、2つとも、そのまま', v); await shut();

  // ── 線は、ものさし ──
  const ruler = () => page.evaluate(() => {
    const { all, R, cards, dot } = window.T; const o = R(document.querySelector('.tlb-in')).left;
    return all('.tlb-row').map((r) => { const rule = r.querySelector('.tlb-rule'); const at = R(rule).left - o; const xs = (c) => [...(rule.querySelector(c).getAttribute('d') || '').matchAll(/M(-?[\d.]+) /g)].map((m) => +m[1] + at); return { name: r.querySelector('.tlb-name').textContent, on: !rule.hidden, ticks: xs('.tlb-tick:not(.is-mid):not(.is-big)').concat(xs('.tlb-tick.is-mid'), xs('.tlb-tick.is-big')).sort((p, q) => p - q), nos: all('.tlb-no', r).map((e) => [e.textContent, (R(e).left + R(e).right) / 2 - o]), cuts: (rule.querySelector('.tlb-cut').getAttribute('d') || '').split('M').length - 1, cards: cards(r).map((c) => [c.getAttribute('aria-label'), dot(c).x - o]) }; });
  });
  await page.evaluate(() => { window.__was = Tsuzuri.App.project.id; });
  await make('ものさし', ['現代', '異世界'], [[0, '2010年', '生まれる'], [0, '2026年', '事故', { sync: 's' }], [1, '王国暦297年', '封印'], [1, '王国暦312年', '転生', { sync: 's' }], [1, '王国暦330年', '封印がゆるむ'], [1, '3日後', '']]);
  for (const n of [0, 1]) { // 標準の大きさ（開いた最初）と、「最小」
    if (n) await tapZoom(1); else { await page.evaluate(() => { document.querySelector('.tlb').scrollLeft = 0; }); await page.waitForTimeout(60); }
    v = await ruler(); const at = (t) => v.flatMap((r) => r.cards).find((c) => c[0].includes(t))[1]; const y16 = at('2026年') - at('2010年'); const y15 = at('312年') - at('297年'); const y18 = at('330年') - at('312年'); const one = y16 - y15;
    ok(near2(y15 / 15, y18 / 18, 0.12) && (n ? one > 3 && one < y15 / 15 + 9 : near2(y15 / 15, one, 0.35) && near2(y16 / 16, one, 0.35)), `${n ? '「最小」でも、' : ''}線の長さが、時間の長さ：1年 ${one.toFixed(1)}px・15年 ${y15.toFixed(0)}px・16年 ${y16.toFixed(0)}px・18年 ${y18.toFixed(0)}px`, [one, y15, y16, y18]);
    if (!n) {
      const d3 = at('3日後') - at('330年'); const ball = phone ? 24 : 26; ok(d3 - ball >= 4 && d3 - ball <= 40 && d3 < y15 / 3, `「3日後」の丸は、すぐとなり（すき間 ${(d3 - ball).toFixed(0)}px）`, { d3, ball });
      const inside = (r, a, b) => v[r].ticks.filter((t) => t > at(a) + 0.5 && t < at(b) - 0.5).length;
      ok(inside(0, '2010年', '2026年') === 15 && inside(1, '297年', '312年') === 14 && /目もり1つ(＝|が、)1年/.test(await page.locator('.tlb-legend').textContent()), '目もりは1年ごと。16年の間には15本、15年の間には14本ある（数えれば、年の数になる）', [inside(0, '2010年', '2026年'), inside(1, '297年', '312年'), await page.locator('.tlb-legend').textContent()]);
    }
    const no = v.flatMap((r, i) => r.nos.map(([t, c]) => [t, c, v[i].ticks.some((k) => near2(k, c, 6.5))]));
    ok(no.length >= 2 && no.every((q) => /^\d+年(\d+月)?$/.test(q[0]) && q[2]), '線の下に、年の数が付く。どれも、その年の目もりの真下にある', no);
    ok(v.every((r) => !r.cuts), '切った所はない', v.map((r) => r.cuts));
  }
  await tapZoom(1); // 前の（標準の）大きさへ
  // 飛びぬけて長い間：途中を切って、しるしを付ける。ほかの間の長さは、そのまま比べられる
  await page.evaluate(() => { Tsuzuri.App.project.timeline.push({ id: 'm9', row: 'r1', when: '王国暦1130年', title: '八百年のあと', desc: '' }); }); await comeBack();
  v = await ruler(); { const at = (t) => v.flatMap((r) => r.cards).find((c) => c[0].includes(t))[1]; const y16 = at('2026年') - at('2010年'); const y15 = at('312年') - at('297年'); const y800 = at('1130年') - at('3日後'); const legend = await page.locator('.tlb-legend').textContent();
    ok(v[1].cuts === 2 && y800 > y16 && y800 < y16 * 2.4 && near2(y15 / 15, y16 - y15, 0.4) && /波の形の所は、長い間を縮めてあります/.test(legend), '800年の間は、途中を切って、波の形のしるしを付ける（わけも書く）。15年と16年の長さは、そのまま比べられる', { cuts: v[1].cuts, y800, y16, y15, legend }); }
  await page.evaluate(async () => { await Tsuzuri.App.openProject(window.__was, 'lore'); Tsuzuri.App.navigate('lore', { tab: 'timeline' }); }); await page.waitForFunction(() => document.querySelectorAll('.tlb-card').length === 10); await page.waitForTimeout(250);

  // ── 大きさを変える ──（ボタンで・指2本で・Ctrl＋ホイールで・キーで。どの大きさでも、出来事と並びは変わらない）
  ok(await page.evaluate(() => !document.querySelector('.tlb-box').classList.contains('none') && document.querySelector('.tlb-zooms').offsetWidth > 0), '出来事があるときは、大きさのボタンが見える');
  const z9 = await zoom();
  v = await page.evaluate(() => { const g = document.querySelector('.tlb-zooms'); const b = window.T.all('button', g); return { group: [g.getAttribute('role'), g.getAttribute('aria-label')], names: b.map((e) => e.getAttribute('aria-label')), words: b.map((e) => e.textContent), small: b.map((e) => e.getBoundingClientRect()).filter((r) => r.width < 44 || r.height < 44).length }; });
  ok(v.group.join() === 'group,年表の大きさ' && v.words.join() === ',最小,標準,最大,' && v.names.join() === '年表を小さくする,いちばん小さくする（全体が入る大きさ）,標準の大きさにする,いちばん大きくする（1日が丸1つになる大きさ）,年表を大きくする' && (!phone || !v.small) && z9.u === 1 && z9.off === 'false,false' && z9.on === '標準' && fine(z9, z9), '表の上に「−」「最小」「標準」「最大」「＋」がある。はじめは「標準」で、そこから「−」も「＋」も押せる。字は重ならない・はみ出さない', { v, z9 });
  const z0 = await tapZoom(1); ok(z0.u < 1 && z0.max <= 1 && fine(z0, z9) && z0.off === 'true,false' && z0.on === '最小', '「最小」で、端から端までが1つの画面に入る（「−」は、もう押せない）', z0);
  /** 内容を出している丸が、表の見えている幅の、どこにあるか（左の端が 0、右の端が 1。見えていなければ、範囲の外） */
  const openAt = (z) => { const p = z.at['交通事故にあう']; return (p - z.name) / (z.wide - z.name); };
  { await peek('交通事故にあう'); const seen = []; for (const n of [4, 4, 4, 4, 4, 4, 4, 2, 4, 0, 0, 3, 3, 1, 1]) { const q = await tapZoom(n); seen.push([q.u, openAt(q), q.left, q.max]); }
    ok(seen.every(([, p, l, m]) => (p > 0.05 && p < 0.95) || l <= 1 || l >= m - 1) && seen.every(([, p]) => p > -0.02 && p < 1.02) && Math.max(...seen.map((q) => q[0])) > 6, 'ボタンで大きさを変えても、内容を出している出来事は、画面から出ていかない', seen); await shut(); }
  // 「−」「＋」で、いちばん小さい所から、いちばん大きい所まで。途中で、ちょうど標準を通る
  let z = await tapZoom(1); if (!/最小/.test(z.on)) z = await tapZoom(1); let std = null; const steps = [z.u];
  for (let i = 0; i < 40 && !/true$/.test(z.off); i++) { z = await tapZoom(4); steps.push(z.u); if (/標準/.test(z.on)) std = z; if (!fine(z, z9)) ok(false, `大きくする途中（${z.u}倍）で、並びが変わるか、字が重なる`, z); }
  ok(std && std.u === 1 && steps.every((q, i) => !i || q > steps[i - 1]) && steps.length <= 24, `「＋」で、${steps.length - 1}回で、いちばん小さい所からいちばん大きい所まで。途中で、ちょうど標準の大きさを通る。出来事の数も並びも同じで、字も丸も重ならない・はみ出さない`, steps);
  ok(z.off === 'false,true' && z.u > 20 && /最大/.test(z.on) && z.days > 0 && /丸1つ＝1日/.test(z.legend), 'いちばん大きくすると、丸1つが1日になり、書いていない日の丸も出る（「＋」は、もう押せない）', { ...z, at: 0 });
  const stop = [z.left, z.u]; z = await tapZoom(4); ok(z.u === stop[1] && near2(z.left, stop[0], 2), 'それ以上押しても、何も変わらない', z);
  std = null; const down = []; for (let i = 0; i < 40 && !/^true/.test(z.off); i++) { z = await tapZoom(0); down.push(z.u); if (/標準/.test(z.on)) std = z; if (!fine(z, z9)) ok(false, `小さくする途中（${z.u}倍）で、並びが変わるか、字が重なる`, z); }
  ok(std && std.u === 1 && near2(z.u, steps[0], 0.001) && down.slice().reverse().concat(steps[steps.length - 1]).every((q, i) => near2(q, steps[i], 0.002 * q)), '「−」で小さくしていくときも、同じ所を通って、いちばん小さい所まで戻る（ちょうど標準も通る）', { steps, down });
  z = await tapZoom(2); ok(z.u === 1 && z.on === '標準' && fine(z, z9), '「標準」を押すと、いつでも、標準の大きさに戻る', z);
  await tapZoom(4, 2); const u2 = (await zoom()).u; z = await tapZoom(1); ok(z.max <= 1 && z.on === '最小' && z.keep === null, '「最小」で、また端から端までが入る（大きさは、端末に書き残さない）', z);
  z = await tapZoom(1); ok(near2(z.u, u2, 0.002 * u2) && z.on === '', '「最小」をもう一度押すと、その前の大きさに戻る', [u2, z.u, z.on]);
  z = await tapZoom(3); ok(/最大/.test(z.on) && z.u > u2, '「最大」で、いちばん大きくなる', [z.u, z.on]); z = await tapZoom(3); ok(near2(z.u, u2, 0.002 * u2), '「最大」をもう一度押すと、その前の大きさに戻る', [u2, z.u]);
  z = await tapZoom(3); z = await tapZoom(1); ok(z.on === '最小', '「最大」から「最小」へも、ひと押し', z.on); z = await tapZoom(1); ok(near2(z.u, u2, 0.002 * u2), 'そのあと戻るのは、はじめに見ていた大きさ', [u2, z.u]);
  z = await tapZoom(2);
  /** 画面のまん中に近い出来事（題と、画面の中の場所） */
  const middle = (q) => Object.entries(q.at).filter(([, p]) => p > q.name + 30 && p < q.wide - 30).sort((s, t) => Math.abs(s[1] - (q.wide + q.name) / 2) - Math.abs(t[1] - (q.wide + q.name) / 2))[0];
  await page.evaluate(() => { const w = document.querySelector('.tlb'); w.scrollLeft = (w.scrollWidth - w.clientWidth) / 2; }); await page.waitForTimeout(60); z = await zoom(); const u3 = z.u;
  if (phone) {
    const cdp = await ctx.newCDPSession(page); const wb = await page.locator('.tlb').boundingBox(); const y = wb.y + 90;
    const touch = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([px, py], id) => ({ x: px, y: py, id })) });
    const pinch = async (cx, from, to) => { await touch('touchStart', [[cx - from / 2, y]]); await touch('touchStart', [[cx - from / 2, y], [cx + from / 2, y]]); for (let i = 1; i <= 8; i++) { const d = from + ((to - from) * i) / 8; await touch('touchMove', [[cx - d / 2, y], [cx + d / 2, y]]); await page.waitForTimeout(17); } await touch('touchEnd', []); await page.waitForTimeout(110); };
    let [t, p] = middle(z); await pinch(wb.x + p, 60, 84); z = await zoom();
    ok(near2(z.u, u3 * 1.4, 0.06) && near2(z.at[t], p, 2) && fine(z, z9), '指2本で広げると、大きくなる。指の間にあった出来事は、指の間のまま（画面そのものは、拡大しない）', { t, p, z });
    [t, p] = middle(z); const u4 = z.u; await pinch(wb.x + p, 120, 66); z = await zoom(); ok(near2(z.u, u4 * 0.55, 0.06) && near2(z.at[t], p, z.left < 1 || z.left > z.max - 1 ? 400 : 2) && fine(z, z9), '指2本で縮めると、小さくなる', { t, p, z });
    const was = z; await touch('touchStart', [[300, y]]); for (let i = 1; i <= 10; i++) { await touch('touchMove', [[300 - i * 14, y]]); await page.waitForTimeout(16); } await touch('touchEnd', []); await page.waitForTimeout(500); z = await zoom();
    ok(z.left > Math.min(was.left + 60, z.max - 2) && z.left > was.left + 20 && z.u === was.u && !(await cardsNow()).length, '1本の指では、横に動くだけ（内容は、勝手に開かない）', [was.left, z.left, z.max]);
  } else {
    const wb = await page.locator('.tlb').boundingBox(); const [t, p] = middle(z); await page.mouse.move(wb.x + p, wb.y + 90);
    await page.mouse.wheel(0, 100); await page.waitForTimeout(80); z = await zoom(); ok(z.u === u3, 'ホイールだけでは、大きさは変わらない', z);
    await page.keyboard.down('Control'); await page.mouse.wheel(0, -30); await page.waitForTimeout(60); const up = await zoom(); await page.mouse.wheel(0, 60); await page.mouse.wheel(0, 60); await page.waitForTimeout(380); await page.keyboard.up('Control'); z = await zoom();
    ok(up.u > u3 * 1.1 && near2(up.at[t], p, 2) && z.u < u3 && z.page && await page.evaluate(() => devicePixelRatio) === 1 && fine(z, z9), 'Ctrl を押しながらホイールを回すと、大きさが変わる。矢印の下の出来事は、動かない（画面そのものの大きさは変わらない）', [u3, up.u, z.u, p, up.at[t]]);
    await page.focus('.tlb'); await page.keyboard.press('+'); const a1 = await zoom(); await page.keyboard.press('-'); await page.keyboard.press('-'); const a2 = await zoom(); await page.keyboard.press('0'); const a3 = await zoom();
    ok(a1.u > z.u && a2.u < a1.u && a3.u === 1, '表を選んでいるときは、＋ − 0 のキーでも変えられる（0 で、標準の大きさ）', [z.u, a1.u, a2.u, a3.u]);
    await tapZoom(0, 2); await page.evaluate(() => { document.querySelector('.tlb').scrollLeft = 150; }); await page.waitForTimeout(60); z = await zoom();
  }
  // 決めた大きさは、アプリを開いている間は残る
  await comeBack();
  v = await zoom(); ok(v.u !== 1 && near2(v.u, z.u, 0.01) && near2(v.left, z.left, 4), 'ほかの画面から戻っても、決めた大きさのまま・見ていた所のまま', { v, z });
  await tapZoom(2);

  // ── 段を変える ──
  await pressText('.tl-headbtns .btn', '段を編集'); await page.waitForSelector('.tl-rows-item');
  await page.locator('.tl-rows-item input').nth(0).fill('現代の日本');
  await pressText('.tl-dlg .btn', '段を足す'); await page.waitForTimeout(40);
  ok(await page.evaluate(() => document.activeElement === [...document.querySelectorAll('.tl-rows-item input')].pop()), '段を足すと、その名前の欄に入る');
  await page.locator('.tl-rows-item input').nth(2).fill('魔界');
  await page.locator('.tl-rows-item').nth(2).locator('.btn').nth(0).click(); // 上へ
  ok(await page.evaluate(() => Tsuzuri.App.project.timelineRows.map((r) => r.name).join()) === '現代,異世界', '「保存」を押すまでは変わらない');
  await pressText('.modal-footer .btn', '保存'); await closed(); b = await board();
  ok(b.rows.map((r) => r.name).join() === '現代の日本,魔界,異世界' && b.rows[1].cards.length === 0 && x(b, '交通事故にあう') === x(b, '写本師の家に生まれ変わる'), '名前を変え、3つ目の段を足し、順番を入れ替えられる', b.rows.map((r) => r.name));
  // 段の色と印：どの段も違う色。色は、順番を変えても段に付いていく。選び直せて、元に戻せる
  const looks = () => page.evaluate(() => [...document.querySelectorAll('.tlb-row')].map((r) => [r.querySelector('.tlb-name').textContent, r.className.match(/tone-(\w+)/)[1], !!r.querySelector('.tlb-name svg'), getComputedStyle(r.querySelector('.tlb-wire')).stroke]));
  v = await looks();
  ok(v.map((r) => r[1]).join() === 'ai,fuji,matsu' && v.every((r) => r[2]) && new Set(v.map((r) => r[3])).size === 3, '段ごとに、違う色と、名前に合う印が付く。3つ目に足した段を上へ動かしても、ほかの段の色は変わらない', v);
  await pressText('.tl-headbtns .btn', '段を編集'); await page.waitForSelector('.tl-rows-item'); await page.waitForTimeout(60);
  await press('.tl-rows-item >> nth=1 >> .tl-look'); await page.waitForSelector('.tl-looks');
  v = await page.evaluate(() => ({ tones: [...document.querySelectorAll('[data-pick=tone] .tl-pick')].map((b) => b.getAttribute('aria-label')), on: [...document.querySelectorAll('.tl-pick[aria-pressed=true]')].map((b) => b.getAttribute('aria-label')), focus: document.activeElement.className, open: document.activeElement.getAttribute('aria-expanded'), small: [...document.querySelectorAll('.tl-dlg button')].map((e) => e.getBoundingClientRect()).filter((r) => r.width < 43.9 || r.height < 43.9).length, wide: document.querySelector('.modal-body').scrollWidth <= document.querySelector('.modal-body').clientWidth + 1 }));
  ok(v.tones.join() === '藍鼠,抹茶,藤鼠,胡桃,青磁,小豆,からし,墨' && v.on.join() === '藤鼠,炎' && /tl-look/.test(v.focus) && v.open === 'true' && v.wide && (!phone || !v.small), '名前の左を押すと、色と印を選べる。いまの色と印に、しるしが付いている', v);
  await press('.tl-pick[aria-label="青磁"]'); await page.waitForTimeout(40);
  ok(await page.evaluate(() => document.activeElement.getAttribute('aria-label') === '青磁' && document.activeElement.getAttribute('aria-pressed') === 'true' && document.querySelectorAll('.tl-look')[1].classList.contains('tone-asagi')), '色を選ぶと、すぐ見本に出て、選んだ所に残る');
  await page.locator('.tl-rows-item input').nth(1).fill('海の底'); await page.waitForTimeout(30);
  v = await page.evaluate(() => [...document.querySelectorAll('[data-pick=mark] [aria-pressed=true]')].map((b) => b.getAttribute('aria-label')).join());
  await page.locator('.tl-rows-item input').nth(1).fill('魔界');
  await press('.tl-pick[aria-label="剣"]'); await page.waitForTimeout(30); await press('.tl-pick[aria-label="剣"]');
  ok(v === '海', '印は、選んでいないうちは、名前に合わせて変わる', v);
  await pressText('.modal-footer .btn', '保存'); await closed(); v = await looks();
  const rowsNow = () => page.evaluate(() => Tsuzuri.App.project.timelineRows.map((r) => [r.name, r.tone, r.mark === undefined ? '（名前から）' : r.mark].join(':')).join());
  ok(v.map((r) => r[1]).join() === 'ai,asagi,matsu' && await rowsNow() === '現代の日本:ai:（名前から）,魔界:asagi:sword,異世界:matsu:（名前から）', '選んだ色と印になる', [v, await rowsNow()]);
  await undo(); ok(/魔界:fuji:（名前から）/.test(await rowsNow()) && (await looks())[1][1] === 'fuji', '「元に戻す」で、前の色と印に戻る', await rowsNow());
  await pressText('.tl-headbtns .btn', '段を編集'); await page.waitForSelector('.tl-rows-item'); await page.waitForTimeout(60); await press('.tl-rows-item >> nth=1 >> .tl-look'); await press('.tl-pick[aria-label="青磁"]'); await press('.tl-pick[aria-label="印を付けない"]'); await pressText('.modal-footer .btn', '保存'); await closed();
  ok(/魔界:asagi:,/.test(await rowsNow()) && !(await looks())[1][2], '印を付けないこともできる', await rowsNow());
  // どの画面の色でも、段の名前・年の数・橋の字・「同じ時期」・「物語の今」・内容が読める（4.5:1 以上）
  await peek('王都の工房に弟子入り');
  await press1('写本師の家に生まれ変わる'); v = await faint(page, '.tlb-name, .tlb-now, .tlb-gap, .tlb-band b, .tlb-no, .tlb-legend, .tlb-key > span, .tlb-kinds, .tlb-tip > span, .tlb-tip > .btn, .tlb-ends > span, .tlb-zoom:not([aria-disabled=true]), .tlb-num, .tlb-cards-top > span, .tlb-panel-row > span, .tlb-panel-when strong, .tlb-panel-title, .tlb-panel-desc, .tlb-fact > span, .tlb-mate, .tlb-kind > span, .tlb-edit, .tlb-panel .tl-ages');
  ok(v.n > 60 && !v.bad.length, '明るい・セピア・暗い画面のどれでも、年表の字が読める濃さ（4.5:1 以上）', v);
  // 3つの段で、そろえる
  await open('写本師の家に生まれ変わる'); await pressText('.tl-mates-box .btn', '「魔界」に、同じ時期の出来事を足す');
  await page.waitForFunction(() => { const h = document.querySelector('.modal-header h2'); return h && h.textContent === '出来事を足す'; }); await page.waitForTimeout(60);
  await page.locator('.tl-dlg input[type=text]').nth(1).fill('魔界の門が閉じる'); await done(); b = await board();
  ok(x(b, '魔界の門が閉じる') === x(b, '交通事故にあう') && x(b, '交通事故にあう') === x(b, '写本師の家に生まれ変わる'), '3つの段の出来事を、いっしょにそろえられる', b);
  // 段を移す
  await open('自動ではそろわない'); await pressText('.tl-dlg .chips .chip', '魔界'); await page.waitForTimeout(50); v = await say(); await done(); b = await board();
  const pass = await page.evaluate(() => { const R = (e) => e.getBoundingClientRect(); const rows = [...document.querySelectorAll('.tlb-row')].map(R); return [...document.querySelectorAll('.tlb-band')].map(R).every((o) => o.top < rows[0].top && o.bottom >= rows[2].bottom - 8) && document.querySelectorAll('.tlb-band').length === 3; });
  ok(pass && b.rows.filter((r) => r.cards.some((c) => c.t === '王都の工房に弟子入り' || c.t === '友人たちが墓参りをする')).length === 2 && !/魔界/.test(await thenOf('王都の工房に弟子入り')), '間の段に相手がいないときも、帯はその段を通る（年の書いていない段については、いつにあたるかを書かない）', { pass, t: await thenOf('王都の工房に弟子入り') });
  ok(/「魔界」の段へ移しました/.test(v.t) && b.rows[1].cards.some((c) => c.t === '自動ではそろわない'), '出来事を、別の段へ移せる', v);
  // 段をなくす：出来事は、となりの段へ
  await pressText('.tl-headbtns .btn', '段を編集'); await page.waitForSelector('.tl-rows-item');
  await page.locator('.tl-rows-item').nth(1).locator('.btn').nth(2).click(); await page.waitForTimeout(40);
  v = await page.evaluate(() => document.querySelector('.tl-dlg [role=status]').textContent);
  ok(/「魔界」の出来事2件は、「現代の日本」の段に移ります（消えません）/.test(v), '段をなくす前に、出来事がどこへ移るかを知らせる', v);
  await pressText('.modal-footer .btn', '保存'); await closed(); b = await board();
  ok(b.rows.length === 2 && b.rows[0].cards.some((c) => c.t === '魔界の門が閉じる'), '段をなくすと、出来事はとなりの段に移る'); await count(11, '段をなくしたあと');
  await undo(); b = await board();
  ok(b.rows.length === 3 && b.rows[1].cards.length === 2, '「元に戻す」で、なくした段も、出来事のいた段も戻る', b.rows.map((r) => [r.name, r.cards.length]));

  // ── 時間の進み方 ──
  const words = () => page.evaluate(() => [...document.querySelectorAll('.tl-pace')].map((e) => ({ name: e.querySelector('.tl-pace-name').textContent, on: e.querySelector('.chips [aria-pressed=true]').textContent, say: (e.querySelector('.tl-say') || {}).textContent || '', bad: !!e.querySelector('.tl-say.error-text'), nums: [...e.querySelectorAll('.tl-pace-part input')].map((i) => i.value).join('＝'), units: [...e.querySelectorAll('.tl-pace-part select')].map((i) => i.selectedOptions[0].textContent).join('＝') })));
  const badge = () => page.evaluate(() => [...document.querySelectorAll('.tlb-row')].map((r) => (r.querySelector('.tlb-tip > span') || {}).textContent || ''));
  /** 砂時計と、その吹き出し */
  const glass = () => page.evaluate(() => { const b = document.querySelector('.tlb-pace'); const t = document.querySelector('.tlb-tip'); const R = (e) => e.getBoundingClientRect(); const w = R(document.querySelector('.tlb')); const r = R(b); const q = R(t); const top = document.elementFromPoint(q.left + 20, (q.top + q.bottom) / 2);
    return { text: b.textContent, icon: !!b.querySelector('svg'), say: b.getAttribute('aria-label'), size: [Math.round(r.width), Math.round(r.height)], open: b.getAttribute('aria-expanded'), ties: b.getAttribute('aria-controls') === t.id, shown: q.width > 0, tip: t.querySelector('span').textContent, inside: q.left >= r.right - 1 && q.right <= w.right + 1 && q.top >= 0 && q.bottom <= innerHeight, front: !!top && t.contains(top), cut: t.scrollWidth > t.clientWidth + 1, page: document.documentElement.scrollWidth <= innerWidth + 1, focus: document.activeElement === b, more: [...document.querySelectorAll('.tlb-lane')].some((e) => /1日/.test([...e.childNodes].filter((n) => !n.matches('.tlb-track')).map((n) => n.textContent).join(''))) }; });
  const says = async () => JSON.stringify((await board()).rows.map((r) => r.cards.map((c) => c.sr))); const wasSays = await says(); const n0 = (await titles()).length;
  await pressText('.tl-headbtns .btn', '時間の進み方'); await page.waitForSelector('.tl-pace'); await page.waitForTimeout(80);
  v = await words(); let f = await page.evaluate(() => [document.activeElement.tagName, document.activeElement.textContent]);
  ok(v.map((o) => o.name).join() === '魔界,異世界' && v.every((o) => o.on === '「現代の日本」と同じ速さ' && !o.say) && f[0] === 'BUTTON', '「時間の進み方」：いちばん上の段をもとに、ほかの段の速さを決める。はじめは、どれも同じ速さ（キーボードは出ない）', { v, f });
  await page.locator('.tl-pace').nth(1).locator('.chip', { hasText: 'ちがう速さ' }).click(); await page.waitForTimeout(40); v = (await words())[1];
  ok(v.nums === '1＝1' && v.units === '日＝年' && /「異世界」で10年すごすと、「現代の日本」では10日たっています。/.test(v.say) && /「現代の日本」で1年たつと、「異世界」では365年たっています。/.test(v.say), '「ちがう速さ」を選ぶと、1日＝1年から始まる。どういう意味かを、両方の側から言葉で書く', v);
  await page.locator('.tl-pace').nth(1).locator('input').nth(1).fill('0'); await pressText('.modal-footer .btn', '保存'); await page.waitForTimeout(40);
  v = (await words())[1];
  ok(v.bad && /0より大きく/.test(v.say) && await page.evaluate(() => document.activeElement.value === '0' && document.activeElement.tagName === 'INPUT') && !(await badge())[2], '数がおかしいときは、わけを書いて、閉じない', v);
  await page.locator('.tl-pace').nth(1).locator('input').nth(1).fill('１０'); v = (await words())[1];
  ok(!v.bad && /「異世界」で100年すごすと、「現代の日本」では10日/.test(v.say), '全角の数字でも読む', v);
  await page.locator('.tl-pace').nth(1).locator('.chip', { hasText: /^1日＝1年$/ }).click(); await page.waitForTimeout(40);
  v = await page.evaluate(() => { const m = document.querySelector('.modal .tl-dlg'); const small = [...m.querySelectorAll('button, input, select')].map((e) => [e.textContent.slice(0, 10) || e.value, e.getBoundingClientRect()]).filter(([, r]) => r.width < 43.9 || r.height < 43.9).map(([t, r]) => [t, Math.round(r.width), Math.round(r.height)]); const b = document.querySelector('.modal-body'); return { small, wide: b.scrollWidth <= b.clientWidth + 1 }; });
  ok(v.wide && (!phone || !v.small.length), '画面からはみ出さない。スマートフォンでは、押す所がどれも 44px 以上', v);
  await pressText('.modal-footer .btn', '保存'); await closed(); await page.waitForTimeout(80);
  v = await badge(); b = await board(); const paced = [await thenOf('佐藤蓮、生まれる'), await thenOf('小学校に入る')];
  ok(v.join() === ',,「現代の日本」の1日 ＝ この段の1年' && /時間の進み方を変えました/.test(await page.locator('#toast').textContent()), '決めた速さが、その段に付く', v);
  v = await glass(); ok(v.icon && !v.text && !v.shown && !v.more && v.open === 'false' && v.ties && v.say === '時間の進み方：「現代の日本」の1日 ＝ この段の1年' && v.size[0] >= 44 && v.size[1] >= (phone ? 44 : 36), '時間の進み方が違う段には、ふだんは砂時計だけが付く（読み上げには、速さも出す）', v);
  await page.evaluate(() => { document.querySelector('#toast').style.visibility = 'hidden'; }); await press('.tlb-pace'); await page.waitForTimeout(80); v = await glass(); ok(v.shown && v.open === 'true' && v.tip === '「現代の日本」の1日 ＝ この段の1年' && v.inside && v.front && !v.cut && v.page, '砂時計を押すと、となりに「1日 ＝ 1年」が出る（画面からはみ出さない・ほかの物に隠れない）', v); await page.evaluate(() => { document.querySelector('#toast').style.visibility = ''; });
  await press('.tlb-pace'); await page.waitForTimeout(60); v = await glass(); ok(!v.shown && v.open === 'false', 'もう一度押すと、閉じる', v);
  await press('.tlb-pace'); await page.waitForTimeout(40); await press('.pane-title'); await page.waitForTimeout(60); v = await glass(); ok(!v.shown && v.open === 'false', 'ほかの所を押しても、閉じる', v);
  if (!phone) { await page.focus('.tlb-pace'); await page.keyboard.press('Enter'); await page.waitForTimeout(40); const o = await glass(); await page.keyboard.press('Escape'); await page.waitForTimeout(40); v = await glass(); ok(o.shown && !v.shown && v.focus, 'キーボードでも開けて、Esc で閉じる（砂時計に戻る）', [o, v]); }
  ok(paced.join() === '異世界では「魔王が封じられる」の約6200年前,異世界では「魔王が封じられる」の約7700年前' && b.bands === 3 && x(b, '交通事故にあう') === x(b, '写本師の家に生まれ変わる'), '「同じ時期」を出発点にして、異世界の時間は、現代の365倍の速さで進む。そろえた出来事は、そろったまま', { paced, bands: b.bands });
  ok((await titles()).length === n0, '時間の進み方を変えても、出来事は減らない');
  await press('.tlb-pace'); await page.waitForTimeout(40); await pressText('.tlb-tip .btn', '変える'); await page.waitForSelector('.tl-pace'); await page.waitForTimeout(60); v = (await words())[1]; f = await page.evaluate(() => document.activeElement.closest('.tl-pace').textContent.slice(0, 3));
  ok(v.on === 'ちがう速さ' && v.nums === '1＝1' && f === '異世界', '吹き出しの「変える」で、その段の速さを変えられる', { v, f });
  await page.keyboard.press('Escape'); await closed();
  await undo(); await page.waitForTimeout(60);
  ok(!(await badge()).join('') && await says() === wasSays, '「元に戻す」で、同じ速さに戻る', await badge());
  await pressText('.tl-headbtns .btn', '時間の進み方'); await page.waitForSelector('.tl-pace'); await page.locator('.tl-pace').nth(1).locator('.chip', { hasText: 'ちがう速さ' }).click(); await pressText('.modal-footer .btn', '保存'); await closed();
  // もとになる段（いちばん上）を消しても、残りの段の速さは、つじつまが合う
  ok((await badge())[2] === '「現代の日本」の1日 ＝ この段の1年', 'もう一度決める（このあとの、保存・書き出しで使う）', await badge());

  // ── 一覧で書く ──
  await pressText('.tl-tools .chip', '一覧で書く'); await page.waitForSelector('.tl-row-select');
  ok(await page.evaluate(() => { const p = Tsuzuri.App.project; const tone = Tsuzuri.Timeline.tones(p.timelineRows); return [...document.querySelectorAll('.tl-item')].every((e, i) => e.classList.contains('tone-' + tone[p.timelineRows.findIndex((r) => r.id === p.timeline[i].row)]) && getComputedStyle(e.querySelector('.tl-dot')).backgroundColor === getComputedStyle(e.querySelector('.tl-fields')).borderLeftColor && !e.querySelector('.tl-dot.is-kind')); }), '一覧でも、どの段の出来事かが色で分かる');
  v = await page.evaluate(() => ({ n: document.querySelectorAll('.tl-item').length, mates: [...document.querySelectorAll('.tl-mates')].map((e) => e.textContent).filter(Boolean).length, pressed: document.querySelector('.tl-tools .chip[aria-pressed=true]').textContent, gaps: [...document.querySelectorAll('.tl-gap')].map((g) => g.textContent).filter(Boolean), then: [...document.querySelectorAll('.tl-mates')].map((e) => e.textContent) }));
  ok(v.n === 11 && v.mates >= 5 && v.pressed === '一覧で書く' && v.gaps.some((g) => /^「.+」から\d+年.*後$/.test(g)) && v.then.some((g) => /異世界では「魔王が封じられる」の約6200年前/.test(g)), '縦の一覧でも書ける。同じ時期の相手と、ほかの段ではいつか、どの出来事から数えた間かが分かる', v);
  await page.evaluate(() => { const i = Tsuzuri.App.project.timeline.findIndex((t) => t.title === '自動ではそろわない'); document.querySelectorAll('.tl-row-select')[i].setAttribute('data-hit', '1'); });
  await page.locator('.tl-row-select[data-hit]').selectOption({ label: '異世界' }); await page.waitForTimeout(50);
  ok(await page.evaluate(() => { const p = Tsuzuri.App.project; const t = p.timeline.find((e) => e.title === '自動ではそろわない'); return p.timelineRows.find((r) => r.id === t.row).name === '異世界' && document.activeElement.matches('.tl-row-select') && document.querySelectorAll('.tl-row-select')[p.timeline.indexOf(t)] === document.activeElement; }), '一覧でも、段を選び直せる（選んだ欄に残る）');
  await count(11, '一覧で書いたあと');
  await page.evaluate(() => { Tsuzuri.App.navigate('home'); Tsuzuri.App.navigate('lore', { tab: 'timeline' }); });
  ok(await page.evaluate(() => !!document.querySelector('.tl-row-select')), '見方は、次に開いたときも同じ');
  await pressText('.tl-tools .chip', '段で見る'); await page.waitForSelector('.tlb');

  // ── 分けるのをやめる・また分ける ──
  const before = await page.evaluate(() => Tsuzuri.App.project.timeline.map((t) => t.title + ':' + t.row).sort().join());
  await pressText('.tl-headbtns .btn', '段を編集'); await page.waitForSelector('.tl-rows-item'); await pressText('.modal-footer .btn', '段に分けるのをやめる'); await page.waitForSelector('.timeline .tl-item');
  await count(11, '段に分けるのをやめたあと');
  ok(await page.evaluate(() => !document.querySelector('.tl-row-select') && document.querySelectorAll('.tl-item').length === 11), '1本の年表に戻る');
  await page.evaluate(async () => { await Tsuzuri.App.saveNow(); });
  await press('.tl-split .btn'); await page.waitForSelector('.tl-rows-item');
  v = await page.evaluate(() => ({ names: [...document.querySelectorAll('.tl-rows-item input')].map((i) => i.value).join(), lead: document.querySelector('.tl-lead').textContent, sel: !!document.querySelector('.tl-dlg select') }));
  await pressText('.modal-footer .btn', 'この段に分ける'); await page.waitForSelector('.tlb');
  ok(v.names === '現代の日本,魔界,異世界' && /前に分けていた段/.test(v.lead) && !v.sel && await page.evaluate(() => Tsuzuri.App.project.timeline.map((t) => t.title + ':' + t.row).sort().join()) === before, 'もう一度分けると、前の段の名前で、出来事も前の段に戻る', v);

  // ── 書く画面を開いたまま「元に戻す」 ──
  await add(0, '', '書きかけの出来事'); await undo(); await closed(); await page.waitForSelector('.timeline');
  ok((await titles()).includes('書きかけの出来事') && !(await page.evaluate(() => Tsuzuri.App.project.timelineRows.length)), '書く画面を開いたまま「元に戻す」を押しても、書いたものは残る');
  await press('.tl-split .btn'); await page.waitForSelector('.tl-rows-item');
  v = await page.evaluate(() => document.querySelector('.tl-dlg').textContent);
  ok(/あとから足した出来事（1件）を入れる段|「?前に分けていた段/.test(v), '前に分けていた段が、また出る', v.slice(0, 80));
  await pressText('.modal-footer .btn', 'この段に分ける'); await page.waitForSelector('.tlb'); await count(12, 'また分けたあと');

  // ── 保存・開き直し ──
  const snap = () => page.evaluate(() => { const p = Tsuzuri.App.project; return JSON.stringify([p.timelineRows, p.timeline.map((t) => [t.title, t.when, t.row, t.sync])]); });
  await tapZoom(2); const s0 = await snap(); const b0 = JSON.stringify((await board()).rows); await tapZoom(1); await page.evaluate(() => localStorage.setItem('tsuzuri.timelineZoom', '"fit"')); // 前のお試し版が書いた値が残っていても
  await page.evaluate(() => Tsuzuri.App.saveNow()); await page.reload(); await page.waitForFunction(() => window.Tsuzuri && Tsuzuri.App && (Tsuzuri.App.project || document.querySelector('.home-feedback')));
  await page.evaluate(async (id) => { await Tsuzuri.App.openProject(id, 'lore'); Tsuzuri.App.navigate('lore', { tab: 'timeline' }); }, pid); await page.waitForSelector('.tlb');
  ok(await snap() === s0 && JSON.stringify((await board()).rows) === b0, '保存して開き直しても、段・同じ時期・並びが同じ'); v = await frame(); ok(v.u === 1 && !(await cardsNow()).length, 'アプリを開き直すと、また、標準の大きさで、内容をしまった所から始まる', v);

  // ── 書き出し・印刷 ──
  v = await page.evaluate(() => {
    const p = Tsuzuri.App.project; const md = Tsuzuri.LoreFormat.toMarkdown(p); const part = md.slice(md.indexOf('## 年表'));
    const root = Tsuzuri.Lore.bookRoot(p, { timeline: true }); const t = root.querySelector('.book-rows');
    const line = [...t.querySelectorAll('tbody tr')].find((r) => /交通事故/.test(r.textContent));
    const n = (s) => (root.textContent.match(new RegExp(s, 'g')) || []).length;
    return { heads: part.match(/^### .+$/gm), line: part.split('\n').find((l) => /交通事故/.test(l)), th: [...t.querySelectorAll('thead th')].map((e) => [e.firstChild.textContent, e.scope].join(':')).join(), tone: [...t.querySelectorAll('thead th')].map((e) => e.className).join(), cells: [...line.children].map((c) => c.textContent), pace: [part.match(/^時間の進み方：.+$/gm), [...t.querySelectorAll('thead .book-then')].map((e) => e.textContent).join()], then: [part.split('\n').find((l) => /佐藤蓮、生まれる/.test(l)), [...t.querySelectorAll('tbody tr')].find((r) => /佐藤蓮、生まれる/.test(r.textContent)).lastElementChild.textContent, line.className, t.querySelectorAll('tr.is-same').length], once: p.timeline.every((e) => part.split('\n').filter((l) => l.startsWith('- ') && l.split('［')[0].split('：')[0].includes(e.title)).length >= 1 && n(e.title) >= 1) };
  });
  ok(v.heads.join() === '### 現代の日本,### 魔界,### 異世界' && /同じ時期：.*異世界「写本師の家に生まれ変わる」/.test(v.line) && v.once, '書き出し（Markdown）は、段ごとの見出しと「同じ時期」付き。どの出来事も入る', v);
  ok(v.th === '現代の日本:col,魔界:col,異世界:col' && /交通事故/.test(v.cells[0]) && /魔界の門/.test(v.cells[1]) && /写本師の家/.test(v.cells[2]) && v.tone === 'tone-ai,tone-asagi,tone-matsu', '印刷は、段を横に並べた表。同じ行が同じ時期', v);
  ok(String(v.pace[0]) === '時間の進み方：「現代の日本」の1日 ＝ この段の1年' && v.pace[1] === '「現代の日本」の1日 ＝ この段の1年' && /［このとき：異世界では「魔王が封じられる」の約6200年前］/.test(v.then[0]) && v.then[1] === '約6200年前' && v.then[2] === 'is-same' && v.then[3] === 3, '書き出しと印刷にも、時間の進み方と、ほかの段ではいつかが入る。同じ時期の行には、色が付く', v);

  // ── 地図 ──（PC だけ。番号は、段の表の、左から右の順）
  if (!phone) {
    const want = await page.evaluate(() => {
      const p = Tsuzuri.App.project; const m = Tsuzuri.MapEngine.newMap('試しの地図', { preset: 'continent', size: 's', seed: 7, land: 0.45 });
      m.stamps.push({ id: 'st1', a: 'castle', x: m.w / 2, y: m.h / 2, s: 1, name: '王都ルーネ', entryId: 'pl1' }); p.maps.push(m);
      Tsuzuri.App.navigate('map'); return p.timeline.findIndex((t) => t.title === '王都の工房に弟子入り') + 1;
    });
    await page.waitForSelector('.map-canvas'); await page.locator('label.check', { hasText: '年表の出来事' }).locator('input').check(); await page.waitForTimeout(400);
    v = await page.evaluate(() => [...document.querySelectorAll('.journey-list .journey-row')].map((r) => r.textContent.replace(/\s+/g, ' ')).join('｜'));
    ok(await page.evaluate(() => { const m = document.querySelector('.journey-list .tl-mark'); return !!m && m.classList.contains('tone-matsu') && m.offsetWidth === 10; }), '地図の一覧にも、段の色が付く');
    ok(v.startsWith(want + '異世界') && /王国暦327年 秋 王都の工房に弟子入り 王都ルーネ/.test(v), '地図の「年表の出来事」に、段の名前も出る（番号は、段の表の左から右の順）', { want, v });
    await page.evaluate(() => Tsuzuri.App.navigate('lore', { tab: 'timeline' })); await page.waitForSelector('.tlb');
  }

  // ── こわれたデータ ──
  v = await page.evaluate(() => {
    const p = Tsuzuri.Store.normalize({ id: 'bad', title: 'x', timeline: [{ title: 'あ', row: 'ない段' }, { title: 'い', row: { a: 1 }, sync: '<img>' }, null, 'う', { title: 'え', row: 'r1', sync: 's1' }], timelineRows: [{ id: 'r1', name: 5, tone: 'beni', mark: 'moon', more: 1 }, { id: 'r1', name: '同じid', tone: '"><b>', mark: { a: 1 } }, null, 'x', { id: '<b>', name: null, tone: 7, mark: '', pace: { base: '1', baseUnit: 'd', own: 1, ownUnit: 'y' } }, { id: 'r4', name: '竜宮城', pace: { base: 1, baseUnit: 'y', own: 1, ownUnit: 'd', more: '<b>' } }] });
    const a = Tsuzuri.Timeline.arrange(p.timeline, p.timelineRows, []);
    const old = Tsuzuri.Store.normalize({ id: 'old', title: 'むかしの作品', timeline: [{ title: 'あ', when: '1年' }] });
    return { pace: JSON.stringify(p.timelineRows.map((r) => r.pace || 0)), look: JSON.stringify(p.timelineRows.map((r) => [r.tone, r.mark, r.more])), rows: p.timelineRows.map((r) => r.name), ids: new Set(p.timelineRows.map((r) => r.id)).size, n: a.order.length, sync: p.timeline.map((t) => t.sync), old: [old.timelineRows.length, old.timeline.length, 'row' in old.timeline[0]] };
  });
  ok(v.look === JSON.stringify([['beni', 'moon', undefined], [undefined, undefined, undefined], [undefined, '', undefined], [undefined, undefined, undefined]]), '段の色と印は、決まった形のものだけを読む', v.look);
  ok(v.pace === JSON.stringify([0, 0, 0, { base: 1, baseUnit: 'y', own: 1, ownUnit: 'd' }]), '時間の進み方も、決まった形のものだけを読む', v.pace);
  ok(v.rows.join('|') === '5|同じid||竜宮城' && v.ids === 4 && v.n === 3 && !v.sync[1] && v.sync[2] === 's1' && v.old.join() === '0,1,false', 'こわれた段のデータは直して読み、出来事は全部出す。段のない前の作品は、そのまま', v);
  // 名前に書いた記号は、文字として出す
  await page.evaluate(async () => { window.__hit = 0; const p = Tsuzuri.App.project; p.timelineRows[0].name = '<img src=x onerror="window.__hit=1">'; p.timeline[0].title = '<img src=x onerror="window.__hit=1">'; Tsuzuri.App.navigate('home'); Tsuzuri.App.navigate('lore', { tab: 'timeline' }); });
  await page.waitForSelector('.tlb'); await pressText('.tl-headbtns .btn', '段を編集'); await page.waitForSelector('.tl-rows-item'); await page.waitForTimeout(80);
  ok(await page.evaluate(() => window.__hit === 0 && !document.querySelector('.tlb img') && document.querySelector('.tlb-name').textContent.startsWith('<img')), '段や出来事の名前に書いた記号は、文字のまま出る');

  // ── 最初の画面で、分かること ──（「最小」にした年表。スマートフォンでは、横にも縦にも動かさずに）
  await page.keyboard.press('Escape'); await page.waitForSelector('.modal', { state: 'detached' });
  await make('はじめて見る年表', ['現代', '異世界'], [[1, '王国暦297年', '魔王が封じられる'], [0, '2010年', '佐藤蓮、生まれる'], [0, '2026年4月', '交通事故にあう', { sync: 's' }], [1, '王国暦312年 春', '写本師の家に生まれ変わる', { sync: 's' }], [0, '2030年', '友人たちが墓参りをする'], [1, '王国暦327年 秋', '王都の写本工房に弟子入り']]);
  v = Object.assign(await frame(), await page.evaluate(() => { const { R, cards } = window.T; const w = R(document.querySelector('.tlb')); const n = R(document.querySelector('.tlb-name')).right; return { left: document.querySelector('.tlb').scrollLeft, seen: cards().filter((c) => R(c).left >= n && R(c).right <= w.right).length, open: document.querySelectorAll('.tlb-panel').length }; }));
  ok(v.u === 1 && v.over > 50 && v.left === 0 && v.seen >= 2 && !v.open, 'ほかの作品を開いても、標準の大きさで始まる。「物語の今」がなければ、いちばん前の出来事が見えている', v);
  await tapZoom(1);
  v = await page.evaluate(() => {
    const { all, R, cards, dot, of } = window.T; const band = R(document.querySelector('.tlb-band')); const w = R(document.querySelector('.tlb')); const name = R(document.querySelector('.tlb-name'));
    const nav = all('nav').map(R).filter((r) => r.top > innerHeight / 2 && r.width > innerWidth / 2)[0]; const floor = nav ? nav.top : innerHeight; const x = (t) => dot(of(t)).x;
    const same = cards().filter((c) => c.item.same).map(R);
    return { y16: x('交通事故にあう') - x('佐藤蓮、生まれる'), y15: x('写本師の家に生まれ変わる') - x('魔王が封じられる'), dots: cards().filter((c) => { const r = R(c); return r.left >= name.right && r.right <= w.right && r.top >= 0 && r.bottom <= floor; }).length, chips: all('.tlb-gap:not([hidden])').map((e) => e.textContent), hint: R(document.querySelector('.tlb-hint')).top < floor, over: document.querySelector('.tlb').scrollWidth - document.querySelector('.tlb').clientWidth, band: [band.left >= name.right, band.right <= w.right + 1, band.top >= 0, band.bottom <= floor + 14], cards: same.length === 2 && same.every((r) => r.bottom <= floor && r.left > band.left && r.right < band.right), scroll: document.querySelector('.lore-detail').scrollTop + scrollY, area: [Math.round(band.width), Math.round(band.height)], names: all('.tlb-name').every((e) => R(e).top < floor - 60), key: R(document.querySelector('.tlb-keys')).top < floor };
  });
  ok(v.band.every(Boolean) && v.cards && v.names && !v.scroll && v.area[1] > 150 && v.over <= 1 && v.dots === 6 && v.key && v.hint, '「最小」を押すと、2つの段の出来事が全部と、「同じ時期」の帯と、使い方までが、動かさなくても見える', v);
  ok(near2((v.y16 / 16.25) / (v.y15 / 15.17), 1, 0.04) && v.y16 > v.y15 && v.chips.some((t) => /^16年/.test(t)) && v.chips.some((t) => /^15年/.test(t)), `「16年」の線は、「15年」の線より、その分だけ長い（${v.y16.toFixed(0)}px と ${v.y15.toFixed(0)}px）`, v);

  // ── 短い間・動かない字・最初から正しい表示 ──
  await make('一日が一年の世界', ['現代', { name: '異世界', pace: { base: 1, baseUnit: 'd', own: 1, ownUnit: 'y' } }], [[0, '2011年4月', '小学校に入る'], [1, '王国暦305年', '王女が生まれる'], [0, '2026年7月20日', '図書室で光に包まれる', { sync: 's1' }], [1, '王国暦312年', '王都の広場で目をさます', { sync: 's1' }], [0, '2026年7月23日', '家族の捜索がはじまる'], [1, '王国暦315年', '騎士見習いになる'], [1, '王国暦319年', '王女と出会う'], [0, '2026年7月30日', '図書室に帰ってくる', { sync: 's2' }], [1, '王国暦322年', '元の世界への扉が開く', { sync: 's2' }], [0, 'その三日後', '日記を書きはじめる']]);
  /** いま見えている表の、字と場所の全部（表の中の場所で。比べるため） */
  const picture = async () => { if (!phone) await page.mouse.move(3, 3); await page.waitForTimeout(40); return page.evaluate(async () => {
    const w = document.querySelector('.tlb'); const keep = w.scrollLeft; w.scrollLeft = 0; for (let i = 0; i < 3; i++) await new Promise((r) => requestAnimationFrame(r)); // 段の名前は、横に動かすと左に残るので、いちばん左で比べる（目もりの数は、見えている所のまわりだけを描くので、描き直すのを待つ）
    const o = document.querySelector('.tlb-in').getBoundingClientRect(); const at = (e) => { const r = e.getBoundingClientRect(); return [r.left - o.left, r.top - o.top, r.width, r.height].map(Math.round).join(); };
    const all = [...document.querySelectorAll('.tlb-row, .tlb-name, .tlb-at, .tlb-card, .tlb-blank, .tlb-in .tl-kind, .tlb-under, .tlb-gap, .tlb-pace, .tlb-band, .tlb-rule, .tlb-no, .tlb-mini-dot, .tlb-mini-band')].filter((e) => !e.closest('[hidden]') && !e.hidden).map((e) => [e.getAttribute('class'), e.closest('.tlb-mini') ? '' : at(e), e.matches('.tlb-row') ? '' : e.textContent, getComputedStyle(e).backgroundColor].join('|'));
    [...document.querySelectorAll('.tlb-ink path, .tlb-hop')].forEach((e) => all.push(e.getAttribute('class') + '|' + e.getAttribute('d'))); all.push(document.querySelector('.tlb-legend').textContent);
    w.scrollLeft = keep; return all;
  }); };
  let first; let again;
  const differ = (p, q) => (p.length !== q.length ? [p.length, q.length] : p.map((s, i) => (s === q[i] ? null : [s, q[i]])).filter(Boolean).slice(0, 3));
  b = await board(); { const len = (p, q) => x(b, q) - x(b, p); v = { d3: len('図書室で光に包まれる', '家族の捜索がはじまる'), d7: len('家族の捜索がはじまる', '図書室に帰ってくる'), y15: len('小学校に入る', '図書室で光に包まれる'), last: len('図書室に帰ってくる', '日記を書きはじめる'), own3: len('王都の広場で目をさます', '騎士見習いになる'), own4: len('騎士見習いになる', '王女と出会う'), chips: b.rows.map((r) => r.gaps) }; }
  const ballW = phone ? 24 : 26;
  ok(v.d3 >= ballW + 4 && v.d7 > v.d3 * 1.5 && v.last >= ballW + 4 && v.last <= v.d3 + 3 && v.y15 > v.d7, '「3日」「7日」「三日」の間も、丸は重ならず、長い間ほど、長い', v);
  ok(near2(v.own3, v.d3, 1.1) && v.own4 > v.own3, '時間の進み方が違う段でも、同じ時（現代の3日後＝異世界の3年後）は、縦に同じ所', v);
  ok(/2026年7月23日。家族の捜索がはじまる。.*前の出来事から3日後/.test(card(b, '家族の捜索がはじまる').sr), '読み上げには、時期・題・前の出来事からの間を、全部出す', card(b, '家族の捜索がはじまる').sr);
  first = await zoom(); v = await tapZoom(1); for (const z of [first, v]) ok(fine(z, first), `丸が近くに集まっている所でも、字も丸も重ならない・はみ出さない（${z.u}倍。丸 ${z.dots}・橋の字 ${z.chips}）`, z); await tapZoom(2);
  await peek('小学校に入る'); first = await picture(); // 標準の（開いた最初の）大きさで比べる
  // 「3日後」などの字は、横に動かしても、橋のまん中に置いたまま
  v = await page.evaluate(async () => {
    const { all, R } = window.T; const w = document.querySelector('.tlb'); const gaps = all('.tlb-gap:not([hidden])', w); const out = []; const keep = w.scrollLeft; const off = (g) => (R(g).left + R(g).right) / 2 - R(g.closest('.tlb-track')).left; const at0 = gaps.map(off);
    for (const px of [0, 37, 90, 171, 260, 1e5]) { w.scrollLeft = px; await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))); gaps.forEach((g, i) => { if (Math.abs(off(g) - at0[i]) > 0.6 || g.hidden) out.push([px, g.textContent, off(g)]); }); }
    w.scrollLeft = keep; return { n: gaps.length, out };
  });
  ok(v.n >= 4 && !v.out.length, '横に動かしても、橋の字は、橋のまん中から動かない', v);
  await tapZoom(0, 3); const less = await picture(); await tapZoom(2); again = await picture(); ok(differ(first, less).length > 0 && !differ(first, again).length, '小さくして、「標準」で戻した表も、もとと同じ', differ(first, again));
  await tapZoom(4, 3); const more = await picture(); await tapZoom(2); again = await picture(); ok(differ(first, more).length > 0 && !differ(first, again).length, '大きくして、「標準」で戻した表も、もとと同じ', differ(first, again));
  await tapZoom(3); const most = await picture(); await tapZoom(2); again = await picture(); ok(differ(first, most).length > 0 && !differ(first, again).length, '「最大」（1日ずつの丸）にして、「標準」で戻した表も、もとと同じ', differ(first, again));
  // 開いた最初から正しい：時間の進み方や大きさを変えて戻しても、まったく同じ表になる
  const setPace = async (label) => { await pressText('.tl-headbtns .btn', '時間の進み方'); await page.waitForSelector('.tl-pace'); await page.waitForTimeout(60); await page.locator('.tl-pace .chip', { hasText: label }).first().click(); await page.waitForTimeout(30); await pressText('.modal-footer .btn', '保存'); await closed(); await page.waitForTimeout(80); };
  await setPace('と同じ速さ'); const other = await picture(); await setPace('ちがう速さ'); again = await picture();
  ok(differ(first, other).length > 0 && !differ(first, again).length, '開いた最初の表は、時間の進み方を変えて戻したあとの表と、まったく同じ', differ(first, again));
  await tapZoom(1); await tapZoom(1); await page.waitForTimeout(80); again = await picture();
  ok(!differ(first, again).length, '「最小」から戻したあとの表とも、まったく同じ', differ(first, again));
  await comeBack(); again = await picture();
  ok(!differ(first, again).length, 'ほかの画面から戻ったときの表とも、まったく同じ', differ(first, again)); await shut();

  // ── いろいろな時期の書き方 ──（続けて並ぶ・「物語の今」・「同じ時期」・順番の知らせ・長い言葉）
  const MANY = [[0, '2010年', '佐藤蓮、生まれる'], [0, '2026年4月8日', '交通事故にあう', { sync: 's' }], [0, '2026年4月11日', '葬儀'], [0, '翌日', '友人が花を置く'], [0, '2026年6月', '四十九日'], [1, '王国暦297年', '魔王が封じられる'], [1, '王国暦312年 春', '写本師の家に生まれ変わる', { sync: 's' }], [1, '3日後', '名前をもらう'], [1, '10日後', '森の魔女がたずねてくる'], [1, '1週間後', '魔女が去る'], [1, '3か月後', '熱を出す'], [1, 'それから二十四時間ほどあと', '熱が下がる'], [1, '王国暦327年 秋', '写本工房に弟子入り'], [1, '三日後', '初めての仕事', { now: true }], [1, '数時間後', 'インクをこぼす'], [1, '王国暦330年', '封印がゆるむ'], [1, '五日後', '扉が開く', { sync: 's2' }], [0, '2041年', '蓮の弟が、古い本を見つける'], [0, '半年後', '本が光る', { sync: 's2' }], [0, '12時間後', '弟が消える']];
  await make('すぐあとの出来事', ['現代', '異世界'], MANY);
  v = await page.evaluate(() => { const { R, of } = window.T; const w = document.querySelector('.tlb'); const n = R(document.querySelector('.tlb-name')); const o = R(w); const r = R(of('初めての仕事')); const m = of('初めての仕事').querySelector('.tlb-now'); return { off: Math.round((r.left + r.right) / 2 - (n.right + o.right) / 2), max: w.scrollWidth - w.clientWidth, left: w.scrollLeft, now: !!m && m.getClientRects().length > 0 }; });
  ok((Math.abs(v.off) <= 2 || v.left >= v.max - 1) && v.now, '開いた最初は、「物語の今」がまん中に見え、「今」のしるしが付く', v);
  v = await page.evaluate(() => { const { R, cards, all, title } = window.T; const bands = all('.tlb-band').map(R); const list = cards(); return { same: list.filter((c) => c.item.same).map(title).sort().join(), in1: list.filter((c) => c.item.same).every((c) => bands.some((b) => b.left <= R(c).left - 3 && b.right >= R(c).right + 3)), free: list.filter((c) => !c.item.same && bands.some((b) => R(c).left < b.right && R(c).right > b.left)).map(title) }; });
  ok(v.same.split(',').length === 4 && v.in1 && !v.free.length, '「同じ時期」の丸は、帯の中。すぐとなりの丸は、帯にかからない', v);
  { const std0 = await zoom(); let z = await tapZoom(3); const bad = []; const seen = []; let some = 0;
    for (let i = 0; i < 40; i++) { seen.push([z.u, z.dots, z.some, z.days, z.chips]); some = Math.max(some, z.some); if (!fine(z, std0)) bad.push([z.u, z.hit, z.spill, z.least, z.ball, z.cols === std0.cols, z.high]); if (/^true/.test(z.off)) break; z = await tapZoom(0); }
    ok(!bad.length && seen.length > 5 && seen[0][3] > 20 && some > 0 && seen.every((q) => q[1] >= 2), `いちばん大きい所から、いちばん小さい所まで、${seen.length}通りの大きさのどれでも、丸は同じ大きさで、字も丸も重ならず、出来事と並びは同じ`, { bad, seen }); }
  await tapZoom(2);

  // ── 出来事がとても多い年表・長い名前 ──
  const longName = 'とても長い名前の、もう一つの世界で起きたことの、くわしい記録';
  await make('大きな年表', ['現代', longName, '主人公の一族の歴史', '魔界', '天界', '過去', '敵の国'], Array.from({ length: 210 }, (_, i) => [(i * 5) % 7, i % 5 ? `王国暦${100 + Math.floor(i / 2)}年` : '', '出来事' + i, i % 11 === 0 ? { sync: 's' + Math.floor(i / 22) } : {}]));
  v = await page.evaluate(() => [...document.querySelectorAll('.tlb-name')].map((b) => { const s = b.querySelector('span'); const o = b.getBoundingClientRect(); const i = s.getBoundingClientRect(); const c = getComputedStyle(s); return { in: i.left >= o.left && i.right <= o.right && i.top >= o.top && i.bottom <= o.bottom, cut: s.scrollWidth > s.clientWidth + 1 || s.scrollHeight > s.clientHeight + 1, fs: parseFloat(c.fontSize), t: s.textContent, say: b.getAttribute('aria-label'), title: b.title }; }));
  ok(v.length === 7 && v.every((o) => o.in && !o.cut && o.fs >= 12), '長い段の名前も、名前の札からはみ出さない・切れない（12px 以上）', v);
  ok(v[1].t === Array.from(longName).slice(0, 23).join('') + '…' && v[1].say === longName && v[1].title.includes(longName) && !v[0].say, '長すぎる名前は「…」で短くし、読み上げと吹き出しには全部出す', v[1]);
  v = await zoom(); ok(v.dots === 210 && fine(v, v), `出来事が210件でも、丸は全部出て、字も丸も重ならない・はみ出さない（橋の字は ${v.chips}）`, { ...v, cols: 0, at: 0 });
  { const std0 = v; let z = await tapZoom(1); ok(fine(z, std0) && z.u < 1, `出来事が210件でも、「最小」で、丸も字も重ならない（丸 ${z.dots}・まとまった丸 ${z.some}）`, { ...z, cols: 0, at: 0 }); z = await tapZoom(2); ok(fine(z, std0) && z.dots === 210, '「標準」で戻すと、もとのまま', { ...z, cols: 0, at: 0 }); }
  const big = () => page.evaluate(() => { const w = document.querySelector('.tlb'); const m = document.querySelector('.tlb-mini').getBoundingClientRect(); const f = document.querySelector('.tlb-mini-view').getBoundingClientRect(); return { dense: document.querySelector('.tlb-mini').classList.contains('dense'), w: f.width, l: f.left - m.left, r: m.right - f.right, at: w.scrollLeft, max: w.scrollWidth - w.clientWidth, page: document.documentElement.scrollWidth <= innerWidth + 1, x: m.left, y: m.top + m.height / 2, mw: m.width }; });
  await page.evaluate(() => { document.querySelector('.tlb').scrollLeft = 0; document.querySelector('.tlb-nav').scrollIntoView({ block: 'center' }); }); await page.waitForTimeout(100); v = await big();
  ok(v.dense && v.w >= 16 && Math.abs(v.l) <= 1.5 && v.page, '出来事が多いと、全体の図の点を小さくし、枠はつかめる幅（16px 以上）を残す', v);
  await page.evaluate(() => { document.querySelector('.tlb').scrollLeft = 1e6; }); await page.waitForTimeout(80); v = await big();
  ok(v.at > 0 && Math.abs(v.r) <= 1.5, 'いちばん右まで動かすと、枠も右の端に着く', v);
  await page.mouse.click(v.x + v.mw / 2, v.y); await page.waitForTimeout(80); v = await big();
  ok(near2(v.at / v.max, 0.5, 0.03) && near2((v.l + v.w / 2) / v.mw, 0.5, 0.03), '全体の図の真ん中を押すと、真ん中の時期へ動く', v);
  ok(!errs.length, '途中でエラーが出ていない', errs);
  await ctx.close();
}

/** 丸・内容・種類・橋・まとまった丸・1日ずつの丸 */
async function circles(browser, name, dev) {
  console.log(name);
  const phone = !!dev.isMobile; const ball = phone ? 24 : 26;
  const ctx = await browser.newContext(Object.assign({ serviceWorkers: 'block' }, dev)); await ctx.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
  const page = await ctx.newPage(); const errs = []; page.on('pageerror', (e) => errs.push(e.message));
  const { init, press, byText, pressText, undo, closed, cardsNow, press1, shut, peek, open, done, zoom, tapZoom, make, comeBack } = tools(page, phone);
  await ready(page, true); await page.addInitScript(init); await page.goto(BASE); await page.waitForSelector('.home-feedback');
  const EV = [[0, '2010年', '佐藤蓮、生まれる'], [0, '2026年4月8日', '交通事故にあう', { sync: 's' }], [0, '2026年4月11日', '葬儀'], [0, '翌日', '友人が花を置く'], [0, '2026年5月28日', '四十九日'], [0, '2030年', '墓参り'],
    [1, '王国暦297年', '魔王が封じられる'], [1, '王国暦312年 春', '生まれ変わる', { sync: 's', desc: 'リオとして生まれる。' }], [1, '3日後', '名前をもらう'], [1, '王国暦327年 秋', '弟子入り'], [1, '3日後', '初めての仕事', { now: true }], [1, '王国暦330年', '結界がゆるむ']];
  await make('丸の年表', ['現代', '異世界'], EV);
  let v = await page.evaluate(() => {
    const { all, R, cards } = window.T; const inner = document.querySelector('.tlb-in'); const text = inner.textContent; const p = Tsuzuri.App.project; const w = document.querySelector('.tlb'); const n = document.querySelector('.tlb-name').offsetWidth; const now = window.T.dot(cards().find((c) => c.item.now)).x - R(w).left;
    return { size: cards().map((c) => [c.offsetWidth, c.offsetHeight, +R(c.querySelector('.tl-kind')).width.toFixed(1)].join()), inside: cards().map((c) => c.querySelector('.tl-kind').textContent).join(''), said: p.timeline.flatMap((t) => [t.title, t.desc]).filter((s) => s && text.includes(s)), left: text.replace(/現代|異世界|同じ時期|今/g, '|').replace(/\d+年(\d+月)?/g, '|').replace(/[|]+/g, '|'), hint: document.querySelector('#tlb-cards').innerText, open: cards().filter((c) => c.getAttribute('aria-expanded') !== 'false').length, off: Math.round(now - n - (w.clientWidth - n) / 2), ends: w.scrollLeft < 1 || w.scrollLeft > w.scrollWidth - w.clientWidth - 1, marks: all('.tlb-now', inner).length };
  });
  ok(new Set(v.size).size === 1 && v.size[0].startsWith(`${ball},${ball},`) && v.size.length === 12, `丸は、「3日後」も、ほかの出来事も、どれも同じ大きさ（${ball}px）`, v.size);
  ok(!v.inside && !v.said.length, '丸の中にも、丸の下にも、出来事の題や説明は書かない（内容は、しまってある）', { inside: v.inside, said: v.said, left: v.left });
  ok(v.hint === '丸を押すと、ここに内容が出ます。もう一度押すまで、出たままなので、いくつも並べて見られます。' && !v.open, '開いた最初は、内容はどれもしまってあり、使い方だけが出ている', v);
  ok((Math.abs(v.off) <= 2 || v.ends) && v.marks === 1, '「物語の今」の丸が、まん中に見え、「今」のしるしが付く', v);
  ok(await page.evaluate(() => { const s = document.querySelector('.tlb-arrow'); const [l, h] = [s.querySelector('line'), s.querySelector('path')].map((e) => e.getBoundingClientRect()); const mid = (r) => (r.top + r.bottom) / 2; return !!s.getClientRects().length && Math.abs(mid(l) - mid(h)) < 0.3 && Math.abs(l.right - h.right) < 1.5 && h.height > 6; }), '「古い → 新しい」の矢印は、線と矢じりの先が、同じ高さで、つながっている');

  // ── 出したままにする・いくつも並べる ──
  await press1('弟子入り'); await press1('初めての仕事'); await press1('佐藤蓮、生まれる'); v = await cardsNow();
  ok(v.map((c) => c.title).join() === '佐藤蓮、生まれる,弟子入り,初めての仕事' && v.map((c) => c.no).join() === '1,2,3' && v[0].last && !v[1].last && !v[2].last, '丸を3つ押すと、3つの内容が、古い順に並んで、出たままになる。押した丸の内容には、枠が付く', v);
  v = await page.evaluate(() => window.T.cards().filter((c) => c.getAttribute('aria-expanded') === 'true').map((c) => { const n = c.querySelector('.tlb-num'); const r = n.getBoundingClientRect(); const o = c.getBoundingClientRect(); return [n.hidden ? '' : n.textContent, window.T.title(c), getComputedStyle(c.querySelector('.on')).display !== 'none', r.left >= o.left + o.width / 2 && r.bottom <= o.top + o.height / 2 + 2]; }));
  ok(v.length === 3 && v.every((c) => c[2] && c[3]) && v.map((c) => c[0] + c[1]).sort().join() === '1佐藤蓮、生まれる,2弟子入り,3初めての仕事', '内容を出している丸には、ふちと、内容と同じ番号が付く', v);
  if (!phone) ok(await page.evaluate(() => { const l = window.T.all('.tlb-panel').map((e) => e.getBoundingClientRect()); return l[0].top === l[1].top && l[1].left >= l[0].right; }), 'パソコンでは、内容が横に並び、見くらべられる');
  await press1('弟子入り'); v = await cardsNow(); ok(v.map((c) => c.no + c.title).join() === '1佐藤蓮、生まれる,2初めての仕事', 'もう一度押した丸の内容だけが、しまわれる。番号は、付け直す', v);
  await press('#tlc-e0 .tlb-close'); await page.waitForTimeout(50); v = await cardsNow(); ok(v.length === 1 && v[0].title === '初めての仕事' && !v[0].no && /step-1,step1/.test(v[0].btns) && await page.evaluate(() => window.T.title(document.activeElement) === '佐藤蓮、生まれる' && window.T.all('.tlb-card > .tlb-num').every((e) => e.hidden)), '「×」でも、1つずつしまえる。1つだけになると、番号は消えて、「‹」「›」が出る', v);
  await press1('交通事故にあう'); await press1('結界がゆるむ'); await pressText('.tlb-cards-top .btn', '全部しまう'); await page.waitForTimeout(50); ok(!(await cardsNow()).length && await page.evaluate(() => window.T.cards().every((c) => !c.classList.contains('is-open'))), '「全部しまう」で、全部しまえる');
  if (phone) { // 札がいくつもあって、下に長くなっても、押した丸の段は見えている（続けて、ほかの丸も押せる）
    const tops = []; for (const t of ['魔王が封じられる', '生まれ変わる', '名前をもらう', '弟子入り', '初めての仕事', '結界がゆるむ']) { await press1(t); tops.push(await page.evaluate((s) => { const r = window.T.R(window.T.of(s)); return r.top >= 0 && r.bottom <= innerHeight - 50; }, t)); }
    v = await cardsNow(); ok(v.length === 6 && tops.every(Boolean), '6つ続けて押しても、押した丸は、見えたまま（続けて、ほかの丸も押せる）', tops); await shut();
  } else { // キーボード
    await page.evaluate(() => window.T.of('弟子入り').focus()); await page.keyboard.press('Enter'); await page.keyboard.press('ArrowRight'); await page.keyboard.press('Space'); await page.waitForTimeout(60); v = await cardsNow();
    ok(v.map((c) => c.title).join() === '弟子入り,初めての仕事', 'キーボードでは、← → で、となりの丸へ移り、Enter か Space で、出す・しまう', v); await page.keyboard.press('Enter'); await page.waitForTimeout(50); v = await cardsNow(); ok(v.map((c) => c.title).join() === '弟子入り', 'もう一度 Enter で、しまう', v); await shut();
  }

  // ── 橋 ──（丸から丸へ、1つずつ別。まっすぐ上がって、横に渡り、まっすぐ降りる）
  /** 段ごとの橋 [{ x1, x2: 橋の足, deck: 橋の高さ, from, to: 両はしの丸 { t, x, r: 丸の半分, sr }, chip: 字 }] と、丸の場所 */
  const bridges = () => page.evaluate(() => {
    const { all, R, cards, dot, title } = window.T;
    return all('.tlb-row').map((r) => {
      const track = R(r.querySelector('.tlb-track')); const paths = all('.tlb-hops > *', r); const d = paths[0].getAttribute('d') || ''; const list = cards(r).map((c) => ({ t: title(c), x: dot(c).x - track.left, y: dot(c).y - track.top, r: c.offsetWidth / 2, some: !!c.item.list, sr: c.getAttribute('aria-label') })); const chips = all('.tlb-gap:not([hidden])', r).map((e) => ({ e, q: R(e), c: getComputedStyle(e) })); const mid = (o) => (o.q.left + o.q.right) / 2 - track.left;
      const spans = d.split('M').slice(1).map((s, i) => { const n = s.match(/-?[\d.]+/g).map(Number); const [x1, x2, deck] = [n[0], n[3], n[2]]; const chip = chips.filter((o) => Math.abs(mid(o) - (x1 + x2) / 2) < 15).sort((a, b) => Math.abs(mid(a) - (x1 + x2) / 2) - Math.abs(mid(b) - (x1 + x2) / 2))[0]; const near = (x) => list.reduce((m, o) => (Math.abs(m.x - x) <= Math.abs(o.x - x) ? m : o)); return { x1, x2, deck, base: n[1], straight: /^[^A-Za-z]*V[^A-Za-z]*H[^A-Za-z]*V[^A-Za-z]*$/.test(s), from: near(x1), to: near(x2), chip: !chip ? null : { t: chip.e.textContent, mid: mid(chip), top: chip.q.top - track.top, bottom: chip.q.bottom - track.top, solid: !/rgba\(.*, 0(\.\d+)?\)|transparent/.test(chip.c.backgroundColor), frame: parseFloat(chip.c.borderTopWidth) >= 1 && !/rgba\(.*, 0\)|transparent/.test(chip.c.borderTopColor) } }; });
      return { n: paths.length, marks: all('marker, [marker-end], .tlb-stem', r).length, fill: getComputedStyle(paths[0]).fill, line: parseFloat(getComputedStyle(paths[0]).strokeWidth), spans };
    });
  });
  const goodBridges = (l) => l.every((r) => r.n === 1 && !r.marks && r.fill === 'none' && r.line >= 1.5 && r.spans.every((s, i) => s.straight && s.x1 > s.from.x && s.x1 <= s.from.x + s.from.r && s.x2 < s.to.x && s.x2 >= s.to.x - s.to.r && s.from !== s.to && near2(s.base, s.from.y, 1) && s.deck < s.from.y - s.from.r - 3 && (!i || s.x1 - r.spans[i - 1].x2 >= 5)));
  const goodWords = (l) => l.flatMap((r) => r.spans).filter((s) => s.chip).every((s) => near2(s.chip.mid, (s.x1 + s.x2) / 2, 14.5) && s.chip.bottom <= s.to.y - s.to.r - 1 && near2((s.chip.top + s.chip.bottom) / 2, s.deck, 1.2) && s.chip.solid && s.chip.frame && (s.to.some || s.to.sr.includes('前の出来事から' + s.chip.t.replace(/後$/, '')) || s.to.sr.startsWith(s.chip.t)));
  v = await bridges(); const words = v.map((r) => r.spans.map((s) => (s.chip ? s.chip.t : '－')).join()).join('｜');
  ok(goodBridges(v) && v[0].spans.length === 5 && v[1].spans.length === 5, '丸から丸へ、橋をかける：丸から上がって、横に渡って、次の丸へ降りる。矢じりは付けない。となりの橋とは、つながらない', v);
  ok(goodWords(v) && /^16年後,/.test(words) && /15年6か月後/.test(words), `橋のまん中に、「16年後」のように書く（${words}）`, v.flatMap((r) => r.spans.filter((s) => s.chip).map((s) => [s.chip, s.x1, s.x2, s.deck])));
  for (const i of [1, 4, 4]) { const z = await tapZoom(i); v = await bridges(); ok(goodBridges(v) && goodWords(v) && !z.hit.length && !z.spill.length, `橋は、${z.u}倍でも、丸から丸へかかり、字は重ならない`, z.hit.concat(z.spill)); } await tapZoom(2);

  // ── 種類（丸の色と形） ──
  /** その題の丸の、見た目：色の名前・ふちだけか・形 */
  const look = (t) => page.evaluate((s) => { const c = window.T.of(s); const k = c.querySelector('.tl-kind'); const d = k.querySelector('.mark').getAttribute('d'); const shape = Tsuzuri.Timeline.KIND_SHAPES.find((q) => q[2] === d); const paint = getComputedStyle(k.querySelector('.mark')); return { color: (k.getAttribute('class').match(/kind-(\w+)/) || [])[1] || '', line: k.classList.contains('is-line'), shape: shape && shape[0], fill: paint.fill, stroke: paint.stroke, sr: c.getAttribute('aria-label') }; }, t);
  const kindOf = (t) => page.evaluate((s) => Tsuzuri.App.project.timeline.find((e) => e.title === s).kind || '', t);
  const kindsNow = () => page.evaluate(() => { const p = Tsuzuri.App.project; return { kinds: (p.timelineKinds || []).map((k) => [k.id.replace(/^tk.*/, 'tk'), k.name, k.color, k.shape, !!k.line].join(':')), at: p.timeline.map((t) => t.kind || '').join() }; });
  v = await look('初めての仕事'); ok(v.color === '' && v.line && v.shape === 'round' && await page.evaluate(() => !Tsuzuri.App.project.timelineKinds), 'はじめは、どの出来事も「ふつう」（段の色の、丸い輪）', v); const plain = v;
  await peek('初めての仕事'); await press('.tlb-kind'); await page.waitForSelector('.tl-kind-menu');
  v = await page.evaluate(() => { const m = document.querySelector('.tl-kind-menu'); const l = window.T.all('button', m); const r = m.getBoundingClientRect(); return { t: l.map((b) => b.textContent).join(), on: l.map((b) => b.getAttribute('aria-checked')).join(), focus: document.activeElement.textContent, marks: window.T.all('.tl-kind', m).length, small: l.filter((b) => b.offsetHeight < 44).length, seen: r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight }; });
  ok(v.t === 'ふつう,重要,些細な事,種類を足す・変える' && v.on === 'true,false,false,' && v.focus === 'ふつう' && v.marks === 3 && v.seen && (!phone || !v.small), '内容の「種類」を押すと、「ふつう」「重要」「些細な事」が、色と形つきで出る（いまの種類に、しるし）', v);
  await pressText('.tl-kind-menu button', '重要'); await page.waitForTimeout(80); v = await look('初めての仕事'); let k = await kindsNow();
  ok(v.color === 'red' && v.shape === 'star' && !v.line && v.fill !== plain.fill && v.fill === v.stroke && /種類は重要/.test(v.sr) && await kindOf('初めての仕事') === 'major' && k.kinds.join() === 'major:重要:red:star:false,minor:些細な事:gray:diamond:true', '「重要」を選ぶと、丸が、赤い星に変わる（読み上げにも、種類が出る）', { v, k });
  v = await cardsNow(); ok(v.length === 1 && v[0].kind === '重要' && await page.evaluate(() => document.activeElement.classList.contains('tlb-kind')), '内容は出たまま。種類のボタンに戻る', v);
  await press1('葬儀'); await press('#tlc-e2 .tlb-kind'); await pressText('.tl-kind-menu button', '些細な事'); await page.waitForTimeout(80); v = await look('葬儀');
  ok(v.color === 'gray' && v.shape === 'diamond' && v.line && (await cardsNow()).length === 2, '「些細な事」は、灰色の、ふちだけの、ひし形（ほかの内容も、出たまま）', v);
  v = await zoom(); ok(v.ball.length === 1, '種類で形が変わっても、丸の大きさは同じ', v.ball); await shut();
  v = await page.evaluate(() => { const l = window.T.all('.tlb-key:not([hidden])'); return { t: l.map((e) => e.textContent).join(), marks: l.every((e) => e.querySelector('.tl-kind')) }; }); ok(v.t === 'ふつう,重要,些細な事' && v.marks, '表の下に、見分け方が出る', v);
  // 種類を足す・変える
  await press('.tlb-kinds'); await page.waitForSelector('.tl-kinds-dlg'); await page.waitForTimeout(80);
  v = await page.evaluate(() => ({ title: document.querySelector('.modal-header h2').textContent, names: window.T.all('.tl-kinds-dlg .tl-rows-item input').map((i) => i.value).join(), ex: window.T.all('.tl-kinds-dlg .tl-kind-chip').map((b) => b.textContent).join(), focus: document.activeElement.tagName, small: window.T.all('.modal .tl-dlg button, .modal .tl-dlg input').filter((e) => e.offsetWidth && (e.offsetHeight < 43.9 || e.offsetWidth < 43.9)).length, wide: document.querySelector('.modal-body').scrollWidth <= document.querySelector('.modal-body').clientWidth + 1 }));
  ok(v.title === '種類を決める' && v.names === '重要,些細な事' && v.ex === '伏線,戦い,出会い,別れ,旅,秘密' && v.wide && (!phone || (v.focus !== 'INPUT' && !v.small)), '「種類を決める」で、いまの種類と、例が出る（スマートフォンでは、押す所が 44px 以上・キーボードを出さない）', v);
  await pressText('.tl-kinds-dlg .tl-kind-chip', '伏線'); await page.waitForTimeout(40);
  await press('.tl-kinds-dlg .tl-look >> nth=0'); await page.waitForSelector('.tl-looks');
  v = await page.evaluate(() => { const at = (g) => window.T.all(`[data-pick=${g}] .tl-pick`).map((b) => b.getAttribute('aria-label') + (b.getAttribute('aria-pressed') === 'true' ? '*' : '')).join(); return { color: at('color'), shape: at('shape'), line: at('line'), small: window.T.all('.tl-looks .tl-pick').filter((e) => e.offsetHeight < 43.9 || e.offsetWidth < 43.9).length, wide: document.querySelector('.modal-body').scrollWidth <= document.querySelector('.modal-body').clientWidth + 1 }; });
  ok(v.color === '赤*,だいだい,緑,水色,青,桃,灰,段と同じ色' && v.shape.split(',').length === 12 && /星\*/.test(v.shape) && v.line === '中を塗る*,ふちだけ' && v.wide && (!phone || !v.small), '名前の左を押すと、色・形・塗り方を選べる。いまのものに、しるしが付いている', v);
  await press('.tl-pick[aria-label="青"]'); await page.waitForTimeout(30); await press('[data-pick=shape] .tl-pick >> nth=1'); await page.waitForTimeout(30); await page.locator('.tl-kinds-dlg .tl-rows-item input').nth(0).fill('大事な事');
  ok(await page.evaluate(() => { const s = window.T.of('初めての仕事').querySelector('.tl-kind'); return s.classList.contains('kind-red') && Tsuzuri.App.project.timelineKinds.length === 2; }), '「保存」を押すまでは、変わらない');
  await pressText('.modal-footer .btn', '保存'); await closed(); await page.waitForTimeout(60); v = await look('初めての仕事'); k = await kindsNow();
  ok(v.color === 'blue' && v.shape === 'square' && /種類は大事な事/.test(v.sr) && k.kinds.join() === 'major:大事な事:blue:square:false,minor:些細な事:gray:diamond:true,tk:伏線:sky:square:false' && await kindOf('初めての仕事') === 'major', '保存すると、その種類の丸が、全部いっしょに、新しい色と形になる。足した種類も入る', { v, k });
  await undo(); v = await look('初めての仕事'); k = await kindsNow(); ok(v.color === 'red' && v.shape === 'star' && k.kinds.length === 2, '「元に戻す」で、前の種類に戻る', { v, k });
  // 書く画面でも選べる。書く画面の上に、種類を決める画面を重ねられる
  await open('墓参り'); v = await page.evaluate(() => window.T.all('.tl-dlg .tl-kind-chip').map((b) => b.textContent + (b.getAttribute('aria-pressed') === 'true' ? '*' : '')).join()); ok(v === 'ふつう*,重要,些細な事', '出来事を書く画面にも、「種類」がある', v);
  await pressText('.tl-dlg .tl-kind-chip', '重要'); await page.waitForTimeout(40); ok((await look('墓参り')).color === 'red' && await page.evaluate(() => document.activeElement.textContent === '重要' && document.activeElement.getAttribute('aria-pressed') === 'true'), '押すと、すぐ丸に出る（押したボタンに残る）');
  await press('.tl-dlg .tl-kind-more'); await page.waitForSelector('.tl-kinds-dlg'); await page.waitForTimeout(80); await pressText('.tl-kinds-dlg .btn', '種類を足す'); await page.waitForTimeout(40); await page.locator('.tl-kinds-dlg .tl-rows-item input').last().fill('旅立ち'); await page.evaluate(() => document.activeElement.blur()); await page.waitForTimeout(60);
  await page.locator('.modal-footer .btn', { hasText: '保存' }).last()[phone ? 'tap' : 'click'](); await page.waitForFunction(() => !document.querySelector('.tl-kinds-dlg')); await page.waitForTimeout(120);
  v = await page.evaluate(() => ({ chips: window.T.all('.tl-dlg .tl-kind-chip').map((b) => b.textContent).join(), dlg: window.T.all('.modal-overlay').length })); ok(v.chips === 'ふつう,重要,些細な事,旅立ち' && v.dlg === 1, '書く画面を開いたまま、種類を足せる。閉じると、書く画面に戻り、足した種類を選べる', v);
  await pressText('.tl-dlg .tl-kind-chip', '旅立ち'); await done(); v = await look('墓参り'); ok(v.color && !(v.color === 'red' && v.shape === 'star') && !(v.color === 'gray' && v.shape === 'diamond'), '名前だけ書いて足した種類には、まだ使っていない色と形が付く', v);
  // なくす：出来事は消えず、「ふつう」に戻る
  await press('.tlb-kinds'); await page.waitForSelector('.tl-kinds-dlg'); await page.waitForTimeout(60); await page.locator('.tl-kinds-dlg .tl-rows-item').nth(0).locator('.btn').last()[phone ? 'tap' : 'click'](); await page.waitForTimeout(40);
  v = await page.evaluate(() => document.querySelector('.tl-kinds-dlg [role=status]').textContent); ok(v === '「重要」の出来事1件は、「ふつう」になります（出来事は消えません）。', '種類をなくす前に、どうなるかを知らせる', v);
  await pressText('.modal-footer .btn', '保存'); await closed(); await page.waitForTimeout(60); v = await look('初めての仕事'); k = await kindsNow(); ok(!v.color && v.shape === 'round' && await kindOf('初めての仕事') === '' && k.at.split(',').length === 12, 'なくした種類の出来事は、「ふつう」の丸で残る', { v, k });
  await undo(); v = await look('初めての仕事'); ok(v.color === 'red' && await kindOf('初めての仕事') === 'major', '「元に戻す」で、種類も、付けていた印も戻る', v);
  // 同じ色と形にしたら、知らせる
  await press('.tlb-kinds'); await page.waitForSelector('.tl-kinds-dlg'); await page.waitForTimeout(60); await press('.tl-kinds-dlg .tl-look >> nth=1'); await press('.tl-pick[aria-label="赤"]'); await press('[data-pick=shape] .tl-pick[aria-label="星"]'); await press('.tl-pick[aria-label="中を塗る"]'); await page.waitForTimeout(40);
  v = await page.evaluate(() => document.querySelector('.tl-kinds-dlg [role=status]').textContent); ok(v === '「些細な事」は、「重要」と、色も形も同じです。どちらかを変えると、見分けられます。', '色も形も同じ種類ができたら、知らせる', v);
  await pressText('.modal-footer .btn', 'キャンセル'); await closed(); ok((await look('葬儀')).color === 'gray', 'キャンセルすると、何も変わらない');
  // 一覧で書くときも
  await pressText('.tl-tools .chip', '一覧で書く'); await page.waitForSelector('.tl-item'); v = await page.evaluate(() => window.T.all('.tl-item').map((e) => [e.querySelector('.tl-title').value, e.querySelector('.tlb-kind').textContent, !!e.querySelector('.tl-dot.is-kind .tl-kind')].join(':')).filter((s) => !/ふつう:false$/.test(s)).join()); ok(v === '葬儀:些細な事:true,墓参り:旅立ち:true,初めての仕事:重要:true' || v.split(',').sort().join() === '初めての仕事:重要:true,墓参り:旅立ち:true,葬儀:些細な事:true', '一覧でも、種類の印が付き、選べる', v);
  await page.evaluate(() => { const l = window.T.all('.tl-item'); const e = l.find((q) => q.querySelector('.tl-title').value === '四十九日').querySelector('.tlb-kind'); e.scrollIntoView({ block: 'center' }); e.setAttribute('data-hit', '1'); }); await press('.tlb-kind[data-hit]'); await pressText('.tl-kind-menu button', '重要'); await page.waitForTimeout(80);
  ok(await kindOf('四十九日') === 'major' && await page.evaluate(() => document.activeElement.classList.contains('tlb-kind') && document.activeElement.textContent === '重要'), '一覧で選んでも、同じように付く'); await pressText('.tl-tools .chip', '段で見る'); await page.waitForSelector('.tlb-card'); await page.waitForTimeout(200);
  v = await page.evaluate(() => { const p = Tsuzuri.App.project; const md = Tsuzuri.LoreFormat.toMarkdown(p); const root = Tsuzuri.Lore.bookRoot(p, { timeline: true }); return [md.split('\n').find((l) => /初めての仕事/.test(l)), [...root.querySelectorAll('.book-kind')].map((e) => e.textContent.trim() + e.querySelectorAll('svg').length).join()]; });
  ok(/【重要】/.test(v[0]) && v[1].split(',').sort().join() === ['些細な事1', '重要1', '旅立ち1', '重要1'].sort().join(), '書き出しと印刷にも、種類が入る', v);
  v = await page.evaluate(() => {
    const p = Tsuzuri.Store.normalize({ id: 'bad', title: 'x', timeline: [{ title: 'あ', kind: '<img>' }, { title: 'い', kind: 'k1' }, { title: 'う', kind: { a: 1 } }], timelineKinds: [{ id: 'k1', name: 5, color: 'red', shape: 'star', line: true, more: '<b>' }, { id: '"><b>', name: 'ふ'.repeat(50), color: '"><b>', shape: 'nothing', line: 1 }, null, 'x'] });
    const q = Tsuzuri.Store.normalize({ id: 'old', title: 'y', timeline: [{ title: 'あ' }] }); return { kinds: p.timelineKinds.map((o) => [/^[\w-]+$/.test(o.id), o.name.length, o.color, o.shape, o.line, 'more' in o]), at: p.timeline.map((t) => t.kind), old: 'timelineKinds' in q };
  });
  ok(JSON.stringify(v.kinds) === JSON.stringify([[true, 1, 'red', 'star', true, false], [true, 20, '', 'round', undefined, false]]) && v.at[0] === undefined && v.at[1] === 'k1' && v.at[2] === undefined && !v.old, '種類の色・形・名前は、決まった形のものだけを読む。種類のない前の作品は、そのまま', v);

  // ── 小さくすると、近い出来事が、まとまった丸に ──
  await shut(); const all = EV.map((e) => e[2]).sort().join(); const cols0 = (await zoom()).cols; let z = await tapZoom(1); if (z.on !== '最小') z = await tapZoom(1);
  const some = () => page.evaluate(() => window.T.cards().filter((c) => c.item.list).map((c) => ({ t: c.item.list.map((o) => o.t.title), sr: c.getAttribute('aria-label'), fill: getComputedStyle(c.querySelector('.mark')).fill, ring: !!c.querySelector('.ring'), title: c.title })));
  v = await some(); const violet = await page.evaluate(() => { const e = document.createElement('i'); e.style.color = 'var(--some)'; document.body.append(e); const c = getComputedStyle(e).color; e.remove(); return c; });
  ok(v.length >= 1 && v.some((g) => g.t.join() === '交通事故にあう,葬儀,友人が花を置く') && v.every((g) => g.fill === violet && g.ring) && z.cols === cols0 && Object.keys(z.at).sort().join() === all, '「最小」にすると、近い出来事が、紫の、二重の丸に、まとまる。出来事は1つも減らず、並びも同じ', { v, violet });
  ok(await page.evaluate(() => { const c = getComputedStyle(document.querySelector('.tl-kind.is-bunch .mark')).fill; return window.T.cards().filter((q) => !q.item.list).every((q) => getComputedStyle(q.querySelector('.mark')).stroke !== c); }) && z.ball.length === 1, 'まとまった丸は、ほかのどの丸とも違う色で、大きさは同じ', z.ball);
  ok(/2026年4月8日〜12日の出来事3件を、まとめた丸（1週間）/.test(v.find((g) => g.t.includes('葬儀')).sr) && await page.evaluate(() => /近い出来事のまとまり/.test(document.querySelector('.tlb-key.is-some:not([hidden])').textContent)) && /二重の丸を押すと、中の出来事が見られます/.test(z.legend), '読み上げと、表の下の見分け方でも、まとまった丸だと分かる', [v, z.legend]);
  await press1('葬儀'); v = await cardsNow(); let list = await page.evaluate(() => window.T.all('.tlb-inside > li').map((e) => e.textContent.trim()));
  ok(v.length === 1 && /^tlc-g-/.test(v[0].id) && v[0].when === '2026年4月8日〜12日' && list.length === 3 && /^4月8日交通事故にあう/.test(list[0]) && /^4月11日葬儀/.test(list[1]) && /^4月12日友人が花を置く/.test(list[2]), 'まとまった丸を押すと、中の出来事が、1日ずつ、一覧で出る', { v, list });
  await press('.tlb-each >> nth=2'); await page.waitForTimeout(60); await press('.tlb-each >> nth=1'); await page.waitForTimeout(60);
  v = await page.evaluate(() => window.T.all('.tlb-inside > li').map((e) => [e.querySelector('.tlb-each').getAttribute('aria-expanded'), !!e.querySelector('.tlb-each-body .tlb-edit'), (e.querySelector('.tlb-fact') || {}).textContent].join())); ok(/^false,false/.test(v[0]) && v.slice(1).every((s) => /^true,true/.test(s)) && /前の出来事から3日後/.test(v[1]), '一覧の中でも、押すと内容が出て、いくつも出したままにできる', v);
  await press('.tlb-each >> nth=1'); await page.waitForTimeout(60); v = await page.evaluate(() => window.T.all('.tlb-each').map((e) => e.getAttribute('aria-expanded')).join()); ok(v === 'false,false,true', 'もう一度押すと、その1つだけを、しまう', v);
  await press('.tlb-spread'); await page.waitForTimeout(100); z = await zoom(); v = await cardsNow();
  ok(/最大/.test(z.on) && z.days > 0 && z.at['葬儀'] > z.name && z.at['友人が花を置く'] < z.wide && near2(z.at['友人が花を置く'] - z.at['葬儀'], 48, 1) && v.map((c) => c.title).join() === '友人が花を置く', '「1日ずつの丸で見る」を押すと、そこが大きくなり、1日ずつの丸に分かれる（開いていた内容は、出たまま）', { z, v }); await shut();

  // ── いちばん大きくすると、1日が丸1つ ──
  /** 段 r の、1日ずつの丸 [{ x, t: 題（書いていない日は ''）, d: 下の日付 }]（左から順に） */
  const days = (r) => page.evaluate((i) => { const row = window.T.all('.tlb-row')[i]; const o = window.T.R(row.querySelector('.tlb-track')).left; return [...window.T.cards(row), ...window.T.all('.tlb-blank', row)].map((c) => ({ x: Math.round(window.T.dot(c).x - o), t: c.item.k == null ? window.T.title(c) : '', d: (c.querySelector('.tlb-date') || c.querySelector('.tlb-under')).textContent.replace('今', '') })).sort((p, q) => p.x - q.x); }, r);
  const since = (l, t, n) => { const i = l.findIndex((o) => o.t === t); return l.slice(i, i + n).map((o) => (o.t ? '：' + o.t : o.d)).join(); };
  const goTo = async (t) => { await page.evaluate((s) => window.T.of(s).scrollIntoView({ block: 'nearest', inline: 'center' }), t); await page.waitForTimeout(80); };
  await tapZoom(2); await peek('交通事故にあう'); z = await tapZoom(3); await goTo('交通事故にあう'); v = await days(0); const from = v.findIndex((o) => o.t === '交通事故にあう'); const run1 = v.slice(from, from + 6);
  ok(run1.map((o) => o.d + (o.t ? '：' + o.t : '')).join() === '4/8：交通事故にあう,9,10,4/11：葬儀,4/12：友人が花を置く,13' && run1.every((o, i) => !i || near2(o.x - run1[i - 1].x, 48, 1)), '「最大」では、1日が丸1つ。書いていない日にも、点線の丸と日付が並ぶ（1日の幅は、どこも同じ）', v.slice(from - 3, from + 10));
  ok(z.ball.length === 1 && !z.hit.length && await page.evaluate(() => /まだ書いていない日/.test(document.querySelector('.tlb-key.is-empty:not([hidden])').textContent) && window.T.all('.tl-kind.is-blank .mark').every((e) => getComputedStyle(e).strokeDasharray !== 'none')) && /点線の丸を押すと、その日のことを書けます/.test(z.legend), '点線の丸も、ほかの丸と同じ大きさ。何の丸か、表の下で分かる', [z.ball, z.hit, z.legend]);
  { const rest = v.slice(from + 5); const gap = rest.findIndex((o, i) => i && o.x - rest[i - 1].x > 60); ok(gap === 8 && rest[gap - 1].d === '20' && rest[gap].d === '5/20' && rest.find((o) => o.t === '四十九日').d === '5/28' && await page.evaluate(() => (document.querySelector('.tlb-row .tlb-cut').getAttribute('d') || '').length > 0), '長い間は、出来事のあとの8日と、次の出来事の前の8日を見せて、間は、波の形で縮める', rest.slice(0, 20)); }
  // 縦にそろう：同じ時期の丸は、1日ずつの丸でも、同じ所
  ok(near2(z.at['交通事故にあう'], (await zoom()).at['生まれ変わる'], 400) && await page.evaluate(() => Math.abs(window.T.dot(window.T.of('交通事故にあう')).x - window.T.dot(window.T.of('生まれ変わる')).x) < 1), '「同じ時期」の丸は、1日ずつの丸でも、縦にそろう');
  // 書いていない日に、書く
  const tapDay = async (r, d, after) => { await page.evaluate(([i, s, t]) => { window.T.all('[data-hit]').forEach((e) => e.removeAttribute('data-hit')); const x0 = window.T.dot(window.T.of(t)).x; const b = window.T.all('.tlb-blank', window.T.all('.tlb-row')[i]).filter((e) => e.textContent === s && window.T.dot(e).x > x0).sort((p, q) => window.T.dot(p).x - window.T.dot(q).x)[0]; b.scrollIntoView({ block: 'nearest', inline: 'center' }); b.setAttribute('data-hit', '1'); }, [r, d, after]); await page.waitForTimeout(80); await press('.tlb-blank[data-hit]'); await page.waitForTimeout(70); };
  await shut(); await goTo('交通事故にあう'); await tapDay(0, '9', '交通事故にあう'); v = await cardsNow(); let text = await page.evaluate(() => document.querySelector('.tlb-panel .tlb-panel-body').textContent);
  ok(v.length === 1 && v[0].id === 'tlc-day' && v[0].when === '2026年4月9日' && /「交通事故にあう」の翌日/.test(text) && /まだ何も書いていません/.test(text), '点線の丸を押すと、その日の日付と、「この日に書く」が出る', { v, text });
  const before = await page.evaluate(() => JSON.stringify(Tsuzuri.App.project.timeline)); await press('.tlb-write'); await page.waitForSelector('.tl-dlg'); await page.waitForTimeout(80);
  v = await page.evaluate(() => ({ title: document.querySelector('.modal-header h2').textContent, when: document.querySelector('.tl-dlg input[type=text]').value, n: Tsuzuri.App.project.timeline.length })); ok(v.title === '出来事を足す' && v.when === '2026年4月9日' && v.n === 13, '「この日に書く」で、書く画面が開く。時期は、もう入っている', v);
  await done(); v = await page.evaluate(() => { const e = document.activeElement; return { all: JSON.stringify(Tsuzuri.App.project.timeline), blank: e.matches('.tlb-blank') && e.textContent }; }); ok(v.all === before && v.blank === '9', '何も書かずに閉じると、何も残らず、その日の丸に戻る', v);
  await press('.tlb-write'); await page.waitForSelector('.tl-dlg'); await page.waitForTimeout(80); await page.locator('.tl-dlg input[type=text]').nth(1).fill('病院'); await done(); v = await days(0); list = await cardsNow();
  const at0 = v.findIndex((o) => o.t === '交通事故にあう'); ok(v.slice(at0, at0 + 5).map((o) => o.d + (o.t ? '：' + o.t : '')).join() === '4/8：交通事故にあう,4/9：病院,10,4/11：葬儀,4/12：友人が花を置く' && list.some((c) => c.title === '病院' && c.when === '2026年4月9日') && await page.evaluate(() => window.T.title(document.activeElement) === '病院' && Tsuzuri.App.project.timeline.length === 13), '題を書いて閉じると、その日の丸になる（内容も出て、その丸に戻る）', { v: v.slice(at0, at0 + 6), list });
  // すぐあとが「3日後」のとき：日にちが変わらないように、書き直す。消したら、また戻す
  const when = (t) => page.evaluate((s) => (Tsuzuri.App.project.timeline.find((e) => e.title === s) || {}).when, t); await shut(); await goTo('名前をもらう'); v = await days(1);
  ok(since(v, '生まれ変わる', 6) === '：生まれ変わる,翌日,2日後,：名前をもらう,翌日,2日後', '日付の分からない段では、前の出来事から数えて、「翌日」「2日後」と書く', v);
  await tapDay(1, '2日後', '生まれ変わる'); await press('.tlb-write'); await page.waitForSelector('.tl-dlg'); await page.waitForTimeout(80); v = await page.evaluate(() => [document.querySelector('.tl-dlg input[type=text]').value, document.querySelector('.tl-dlg .tl-say').textContent]);
  ok(v[0] === '2日後' && v[1] === 'すぐあとの「名前をもらう」の時期を、「3日後」から「翌日」に書き直しました（同じ日のままです）' && await when('名前をもらう') === '翌日', 'すぐあとの出来事が「3日後」と書いてあるときは、日にちが変わらないように、「翌日」に書き直す（知らせる）', v);
  await done(); ok(await when('名前をもらう') === '3日後' && await page.evaluate(() => Tsuzuri.App.project.timeline.length === 13), '書かずに閉じると、「3日後」に戻る');
  await press('.tlb-write'); await page.waitForSelector('.tl-dlg'); await page.waitForTimeout(80); await page.locator('.tl-dlg input[type=text]').nth(1).fill('産湯'); await done(); v = await days(1); ok(since(v, '生まれ変わる', 4) === '：生まれ変わる,翌日,：産湯,：名前をもらう' && await when('産湯') === '2日後' && await when('名前をもらう') === '翌日', '書いて閉じると、同じ日のまま、間に入る', v);
  await open('産湯'); await pressText('.modal-footer .btn', 'この出来事を削除'); await closed(); await page.waitForTimeout(80); text = await page.locator('#toast').textContent(); ok(await when('名前をもらう') === '3日後' && /「名前をもらう」の時期は、同じ日のままになるように「3日後」に書き直しました/.test(text), '消したときも、すぐあとの出来事の日にちが変わらないように、「3日後」に書き直す', [await when('名前をもらう'), text]);
  await undo(); ok(await when('名前をもらう') === '翌日' && await when('産湯') === '2日後', '「元に戻す」で、消した出来事も、書き直した時期も戻る');

  // ── 覚えておく・字の濃さ ──
  await shut(); await goTo('葬儀'); await press1('葬儀'); await press1('友人が花を置く'); await tapDay(0, '10', '交通事故にあう'); v = await cardsNow(); ok(v.map((c) => c.title).join() === 'まだ何も書いていません,葬儀,友人が花を置く' && v.map((c) => c.no).join() === '1,2,3', '書いていない日と、ほかの出来事の内容も、並べて見られる', v);
  v = await faint(page, '.tlb-key > span, .tlb-kinds, .tlb-date, .tlb-blank > .tlb-under, .tlb-gap, .tlb-num, .tlb-hint, .tlb-cards-top > span, .tlb-panel-row > span, .tlb-panel-when strong, .tlb-panel-title, .tlb-fact > span, .tlb-kind > span, .tlb-edit, .tlb-write, .tlb-legend'); ok(v.n > 60 && !v.bad.length, '明るい・セピア・暗い画面のどれでも、日付・番号・内容・種類の字が読める濃さ（4.5:1 以上）', v);
  z = await zoom(); await comeBack(); const z2 = await zoom(); v = await cardsNow(); ok(near2(z2.u, z.u, 0.01) && near2(z2.left, z.left, 3) && v.map((c) => c.title).join() === '葬儀,友人が花を置く', 'ほかの画面から戻っても、1日ずつの丸のまま、見ていた所と、出していた内容が残る', { z: [z.u, z.left], z2: [z2.u, z2.left], v });
  await shut(); await tapZoom(2); await tapZoom(1); if ((await zoom()).on !== '最小') await tapZoom(1); await press1('葬儀'); await press('.tlb-each >> nth=0'); await page.waitForTimeout(60); v = await faint(page, '.tlb-each > span, .tlb-each-body .tlb-fact > span, .tlb-spread, .tlb-key > span'); ok(v.n > 12 && !v.bad.length, 'まとまった丸の一覧の字も、読める濃さ', v);
  await shut(); await tapZoom(2);

  // ── 時期の分からない出来事 ──（近くに置いて、点線でつなぐ。長さに意味がないことを、下に書く）
  const LOOSE = '点線でつないだ所は、間の長さが分かりません。'; ok(!(await page.locator('.tlb-legend').textContent()).includes(LOOSE) && await page.evaluate(() => window.T.all('.tlb-wire.is-loose').every((e) => !e.getAttribute('d'))), 'どの間の長さも分かる年表には、点線はない');
  await make('時期の分からない年表', ['現代', '異世界'], [[0, '2020年4月1日', '入学'], [0, '10日後', '部活'], [0, 'いつか', 'なぞの手紙'], [0, '2021年', '卒業'], [0, '', '旅立ち'], [1, '幼いころ', '森でくらす'], [1, '', '町へ'], [1, '3日後', '宿屋']]);
  v = await page.evaluate(() => {
    const { all, cards, title } = window.T; const X = {}; cards().forEach((c) => { X[title(c)] = c.item.x; }); const name = (x) => Object.keys(X).reduce((m, k) => (Math.abs(X[k] - x) < Math.abs(X[m] - x) ? k : m));
    const loose = all('.tlb-row').map((r) => [...r.querySelector('.tlb-wire.is-loose').getAttribute('d').matchAll(/M([\d.]+) [\d.]+h([\d.]+)/g)].map((m) => { const [a, b] = [+m[1], +m[1] + +m[2]]; const near = Object.values(X).filter((x) => x < a).sort((p, q) => q - p)[0]; return name(near) + '…' + name(Object.values(X).filter((x) => x > b).sort((p, q) => p - q)[0]); }));
    const hop = [...document.querySelector('.tlb-hop').getAttribute('d').matchAll(/M([\d.]+) [\d.]+V[\d.]+H([\d.]+)/g)].map((m) => name(+m[1]) + '→' + name(+m[2]));
    return { loose, hop, near: [X['旅立ち'] - X['卒業'], X['町へ'] - X['森でくらす']].map(Math.round), legend: document.querySelector('.tlb-legend').textContent };
  });
  ok(v.loose[0].join() === '卒業…旅立ち' && v.loose[1].join() === '森でくらす…町へ' && v.near.every((d) => d > ball * 1.5 && d < (phone ? 130 : 220)) && v.legend.includes(LOOSE), '時期の分からない出来事は、前の出来事の近くに置いて、点線でつなぐ（「3日後」や、年の分かる間の中は、ふつうの線）。わけも書く', v);
  ok(v.hop.join() === '入学→部活,部活→卒業', '橋は、間に時期の分からない出来事があっても、その前の「10日後」の丸から、次の丸へ（橋どうしは、重ならない）', v.hop);
  // ── 「1か月後」の前に書いたとき ──（書き直せないので、数え方が変わることを知らせる。「2年後」のように、ほとんど動かないときは言わない）
  const soon = async (next) => { await make('すぐあとが' + next, ['現代'], [[0, '2026年4月9日', '出発'], [0, next, '到着']]); await tapZoom(3); await goTo('出発'); await tapDay(0, '15', '出発'); await press('.tlb-write'); await page.waitForSelector('.tl-dlg'); await page.waitForTimeout(80); const said = await page.evaluate(() => [document.querySelector('.tl-dlg input[type=text]').value, document.querySelector('.tl-dlg .tl-say').textContent, Tsuzuri.App.project.timeline.map((t) => t.when).pop()].join('｜')); await done(); return said; };
  v = [await soon('1か月後'), await soon('2年後')]; ok(v[0] === '2026年4月15日｜すぐあとの「到着」（1か月後）は、この出来事から数えることになります。ちがうときは、あとで時期を直してください｜1か月後' && v[1] === '2026年4月15日｜｜2年後', 'すぐあとの出来事が「1か月後」と書いてあるときは、数え方が変わることを知らせる（勝手には書き直さない）', v);
  ok(!errs.length, '途中でエラーが出ていない', errs);
  await ctx.close();
}

/** 横画面（スマートフォン）。全画面と、向きを決めるしくみは、本物と同じ決まりのまねで動かす（全画面の間だけ、向きを決められる） */
async function sideways(browser) {
  console.log('【横画面のスマートフォン】');
  const UA = 'Mozilla/5.0 (Linux; Android 14; SM-S921B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36';
  const open = async (width, height, o) => {
    const ctx = await browser.newContext({ serviceWorkers: 'block', viewport: { width, height }, screen: { width, height }, hasTouch: true, isMobile: true, userAgent: UA, deviceScaleFactor: 2 });
    const page = await ctx.newPage(); const errs = []; page.on('pageerror', (e) => errs.push(e.message));
    await page.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
    // 端末の向き：held … 手で持っている向き、locked … ページが決めた向き
    const phone = { held: width > height ? 'landscape' : 'portrait', locked: '' };
    const [long, short] = [Math.max(width, height), Math.min(width, height)];
    const turn = async () => { const wide = (phone.locked || phone.held) === 'landscape'; await page.setViewportSize(wide ? { width: long, height: short } : { width: short, height: long }); await page.waitForTimeout(260); };
    await page.exposeFunction('__lock', async (to) => { phone.locked = to; setTimeout(turn, 10); });
    await ctx.addInitScript(([lockable]) => {
      try { ['tourAutoStarted', 'tourOffered', 'renameNoticed'].forEach((k) => localStorage.setItem('tsuzuri.' + k, 'true')); localStorage.setItem('tsuzuri.tutorialVer', '4'); localStorage.setItem('tsuzuri.tipsOff', 'true'); localStorage.setItem('tsuzuri.settings', JSON.stringify({ immersive: false })); } catch (e) { /* なし */ }
      let full = null; const say = () => document.dispatchEvent(new Event('fullscreenchange'));
      Object.defineProperty(Document.prototype, 'fullscreenElement', { configurable: true, get: () => full });
      Element.prototype.requestFullscreen = function () { full = this; say(); return Promise.resolve(); };
      Document.prototype.exitFullscreen = function () { full = null; window.__lock(''); say(); return Promise.resolve(); }; // 全画面をやめると、ブラウザが向きを元に戻す
      const so = window.screen.orientation; const set = (k, value) => Object.defineProperty(so, k, { configurable: true, value });
      if (!lockable) { set('lock', undefined); return; }
      set('lock', (to) => (full ? window.__lock(to).then(() => {}) : Promise.reject(new DOMException('fullscreen', 'SecurityError'))));
      set('unlock', () => { window.__lock(''); });
    }, [!o || o.lock !== false]);
    await page.goto(BASE); await page.waitForSelector('.home-feedback');
    await page.evaluate(async () => {
      const q = Tsuzuri.Store.newProject('横にして見る年表'); q.timelineRows = [{ id: 'a', name: '現代' }, { id: 'b', name: '異世界' }];
      [['b', '王国暦297年', '魔王が封じられる'], ['a', '2010年', '佐藤蓮、生まれる'], ['a', '2026年4月', '交通事故にあう', 's', '高校の入学式の帰り道。'], ['b', '王国暦312年 春', '写本師の家に生まれ変わる', 's', '前世の記憶を持ったまま、リオとして生まれる。'], ['a', '2030年', '友人たちが墓参りをする'], ['b', '王国暦327年 秋', '王都の写本工房に弟子入り'], ['b', '王国暦330年', '封印がゆるむ'], ['b', '3日後', '見回りがはじまる']].forEach(([row, when, title, sync, desc], i) => q.timeline.push({ id: 'w' + i, row, when, title, desc: desc || '', ...(sync ? { sync } : {}), ...(i === 5 ? { now: true } : {}) }));
      await Tsuzuri.Store.saveProject(q); await Tsuzuri.App.openProject(q.id, 'lore'); Tsuzuri.App.navigate('lore', { tab: 'timeline' });
    });
    await page.waitForFunction(() => document.querySelectorAll('.tlb-card').length === 8); await page.waitForTimeout(350);
    return { ctx, page, errs, phone, turn };
  };
  /** 画面の上で、表がどう見えているか */
  const look = (page) => page.evaluate(() => {
    const R = (e) => { const r = e.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height }; };
    const bar = document.getElementById('topbar'); const roof = bar && bar.getClientRects().length ? R(bar).b : 0; const nav = document.querySelector('#sidebar'); const n = nav ? R(nav) : null; const H = innerHeight;
    const floor = n && n.t > H / 2 ? n.t : H;
    const seen = (e) => { const r = R(e); return Math.max(0, Math.min(r.b, floor) - Math.max(r.t, roof)) / r.h; };
    const rows = [...document.querySelectorAll('.tlb-row')]; const box = document.querySelector('.tlb-box'); const cards = [...document.querySelectorAll('.tlb-at:not([hidden]) > .tlb-card')];
    const btn = (sel) => { const e = document.querySelector(sel); if (!e || !e.getClientRects().length) return null; const r = R(e); const at = document.elementFromPoint((r.l + r.r) / 2, (r.t + r.b) / 2); return { w: Math.round(r.w), h: Math.round(r.h), t: r.t, inView: r.t >= roof - 1 && r.b <= floor + 1 && r.l >= 0 && r.r <= innerWidth + 1, hit: !!at && e.contains(at), label: e.getAttribute('aria-label') || e.textContent }; };
    const over = [...document.querySelectorAll('.tlb-panel, .tlb-panel-title, .tlb-panel-desc, .tlb-hint, .tlb-foot')].filter((c) => c.scrollWidth > c.clientWidth + 1).map((c) => c.className + '：' + c.textContent.slice(0, 20));
    const title = (c) => (c.item.list ? c.item.list.map((o) => o.t.title).join('/') : c.item.t.title); const mid = cards.map((c) => R(c.closest('li')).l); const at = R(document.querySelector('.tlb')); const side = document.querySelector('#tlb-cards'); const s = R(side); const panels = [...document.querySelectorAll('.tlb-panel')];
    return {
      low: Tsuzuri.Shape.low(), wide: innerWidth > innerHeight, roof, floor, boxTop: R(box).t - roof, scroll: document.querySelector('.view-lore').scrollTop, page: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      rows: rows.map((r) => +seen(r).toFixed(2)), head: +seen(document.querySelector('.tlb-band > b')).toFixed(2), low1: cards.map((c) => [title(c), +seen(c).toFixed(2)]).filter((o) => o[1] < 0.99), rowH: rows.map((r) => Math.round(R(r).h)), over,
      dotX: mid.map((x) => Math.round(x)), long: Math.round(Math.max(...mid) - Math.min(...mid)), room: document.querySelector('.tlb').clientWidth, dots: mid.filter((x) => x > at.l + document.querySelector('.tlb-name').offsetWidth && x < at.r).length, titles: cards.map(title),
      cards: { side: s.l >= at.r - 1, under: s.t >= at.b - 1, in: s.r <= innerWidth + 1, low: s.b <= floor + 1 && s.t >= roof - 1, tall: Math.round(s.h - R(document.querySelector('.tlb-box')).h), hint: (document.querySelector('.tlb-cards > .tlb-hint') || {}).innerText || '', scroll: side.scrollHeight > side.clientHeight + 1 && getComputedStyle(side).overflowY === 'auto' },
      panel: panels.map((e) => ({ title: (e.querySelector('.tlb-panel-title') || {}).textContent, last: e.classList.contains('is-last'), seen: +seen(e.querySelector('.tlb-panel-title') || e).toFixed(2), when: +seen(e.querySelector('.tlb-panel-when')).toFixed(2) })), edit: btn('.tlb-panel.is-last .tlb-edit') || btn('.tlb-edit'),
      turn: btn('.tl-turn'), back: btn('.tlb-back'), beside: (() => { const q = document.querySelector('.tlb-back'); const m = document.querySelector('.tlb-mini'); if (!q || !q.getClientRects().length || !m.getClientRects().length) return null; const [p, o] = [R(q), R(m)]; return p.t < o.b && p.b > o.t && (p.r <= o.l + 1 || p.l >= o.r - 1); })(), zooms: [...document.querySelectorAll('.tlb-zoom')].map((e) => [Math.round(R(e).w), Math.round(R(e).h)]),
    };
  });
  const go = async (page, sel) => { await page.locator(sel).first().tap(); await page.waitForTimeout(750); };

  // ── ボタンで横にする ──
  let { ctx, page, errs, phone, turn } = await open(360, 780);
  const upright = await look(page); let v = upright;
  ok(v.turn && v.turn.hit && v.turn.inView && v.turn.h >= 44 && v.turn.label === '横画面で見る' && !v.back, '縦の画面には「横画面」のボタンがあり、押せる（「縦に戻す」は出さない）', [v.turn, v.back]);
  await go(page, '.tl-turn'); v = await look(page);
  ok(v.wide && v.low && phone.locked === 'landscape' && phone.held === 'portrait', '「横画面」を押すと、端末を縦に持ったままでも、横になる', [phone, v.wide, v.low]);
  ok(Math.abs(v.boxTop) <= 2 && v.rows[0] >= 0.99 && v.rows[1] >= 0.97 && v.head >= 0.99 && !v.low1.length, '横になると、上の帯のすぐ下から表が始まり、2つの段の丸と「同じ時期」が、全部いちどに見える', v);
  ok(v.room > upright.room * 1.3 && v.dots > upright.dots, `いちどに見える所が、広くなる（縦 ${upright.room}px・丸 ${upright.dots}個 → 横 ${v.room}px・${v.dots}個）`, [upright, v]);
  ok(upright.cards.under && v.cards.under && v.cards.in && !v.panel.length && /ここに内容が出ます。もう一度押すまで、出たまま/.test(upright.cards.hint) && /右に内容が出ます。もう一度押すまで、出たまま/.test(v.cards.hint), 'はじめは、内容の欄は使い方だけ。表は、横いっぱいに見える', [upright.cards, v.cards, v.panel]);
  ok(near2(v.dotX[1] - v.dotX[0], upright.dotX[1] - upright.dotX[0], 1) && near2(v.long, upright.long, 1), '向きを変えても、標準の大きさは同じ（丸と丸の間の長さが、変わらない）', [upright.dotX, v.dotX]); const flat = v;
  ok(v.back && v.back.hit && v.back.inView && v.back.h >= 44 && v.back.t < v.roof + 10 && v.back.label === '縦に戻す' && !v.turn, '「縦に戻す」が、大きさのボタンと同じ、いちばん上の行に、いつも見えている', [v.back, v.turn]);
  ok(v.titles.join() === upright.titles.join() && !v.over.length && v.page <= 1, '出来事と並びは、縦のときと同じ。画面からはみ出さない', v);
  const tapCard = async (t) => { await page.evaluate((s) => { document.querySelectorAll('[data-hit]').forEach((e) => e.removeAttribute('data-hit')); const c = [...document.querySelectorAll('.tlb-card')].find((e) => !e.item.list && e.item.t.title === s); c.scrollIntoView({ block: 'nearest', inline: 'center' }); c.setAttribute('data-hit', '1'); }, t); await page.waitForTimeout(80); await page.locator('.tlb-card[data-hit]').tap(); await page.waitForTimeout(250); };
  await tapCard('交通事故にあう'); v = await look(page); ok(v.panel.length === 1 && v.panel[0].title === '交通事故にあう' && v.panel[0].seen >= 0.99 && v.panel[0].when >= 0.99 && v.edit.hit && v.edit.h >= 44 && !v.over.length && v.cards.side && v.cards.in && v.cards.low, '横のまま、丸を押すと、表の右に欄が出て、内容が見える（「書き直す」も押せる）', [v.panel, v.edit, v.over, v.cards]);
  ok(JSON.stringify(v.dotX) === JSON.stringify(flat.dotX) && v.room < flat.room - 200, '欄が出ても、表の丸は動かない（右のほうが、欄の下に隠れるだけ）', [flat.dotX, v.dotX, flat.room, v.room]);
  await tapCard('見回りがはじまる'); v = await look(page); ok(v.panel.length === 2 && v.panel.find((o) => o.last).title === '見回りがはじまる' && v.panel.find((o) => o.last).seen >= 0.99 && v.cards.scroll && v.rows.every((r) => r >= 0.97), 'もう1つ押すと、内容が2つになる。新しい内容が見える所まで動き、表は動かない', [v.panel, v.cards, v.rows]);
  const lastX = await page.evaluate(() => { const w = document.querySelector('.tlb').getBoundingClientRect(); const c = [...document.querySelectorAll('.tlb-card')].find((e) => !e.item.list && e.item.t.title === '見回りがはじまる').getBoundingClientRect(); return [w.left + 44 - c.left, c.right - w.right].map(Math.round); });
  ok(lastX.every((q) => q <= 0), '右の端の丸を押しても、欄の下に隠れない', lastX);
  await tapCard('見回りがはじまる'); v = await look(page); ok(v.panel.length === 1 && v.panel[0].title === '交通事故にあう', 'もう一度押すと、しまう', v.panel);
  await tapCard('交通事故にあう'); v = await look(page); ok(!v.panel.length && v.cards.under && v.room === flat.room, '全部しまうと、表は、また横いっぱいになる', [v.cards, v.room, flat.room]); await tapCard('交通事故にあう');
  await page.locator('.tlb-edit').tap(); await page.waitForSelector('.tl-dlg'); await page.waitForTimeout(120);
  v = await page.evaluate(() => { const m = document.querySelector('.modal').getBoundingClientRect(); return [m.top >= -1, m.bottom <= innerHeight + 1, !!document.querySelector('.modal-footer .btn').getClientRects().length]; });
  ok(v.every(Boolean), '横のまま、「書き直す」で、出来事を書き直せる', v);
  await page.locator('.modal-footer .btn').last().tap(); await page.waitForSelector('.modal-overlay', { state: 'detached' }); await page.waitForTimeout(150); v = await look(page);
  ok(v.wide && v.back, '閉じても、横のまま', [v.wide, v.back]);
  await go(page, '.tlb-back'); v = await look(page);
  ok(!v.wide && !phone.locked && v.scroll === 0 && v.turn && !v.back && JSON.stringify(v.rowH) === JSON.stringify(upright.rowH), '「縦に戻す」で、元の向き・元の並べ方に戻り、いちばん上から見える', v);
  await go(page, '.tl-turn'); await page.evaluate(() => Tsuzuri.App.navigate('write')); await page.waitForTimeout(750);
  ok(!phone.locked && await page.evaluate(() => innerWidth < innerHeight && !Tsuzuri.Shape.turned), '横のまま、ほかの画面へ行くと、向きは元に戻る', phone);
  await page.evaluate(() => Tsuzuri.App.navigate('lore', { tab: 'timeline' })); await page.waitForSelector('.tlb-card'); await page.waitForTimeout(300);
  await go(page, '.tl-turn'); await page.evaluate(() => [...document.querySelectorAll('.lore-tab')].find((b) => /人物/.test(b.textContent)).click()); await page.waitForTimeout(750);
  ok(!phone.locked && await page.evaluate(() => innerWidth < innerHeight), '設定資料の、ほかの分類へ行ったときも、元に戻る', phone);
  // ── 端末を横に持つ ──
  await page.evaluate(() => Tsuzuri.App.navigate('lore', { tab: 'timeline' })); await page.waitForSelector('.tlb-card'); await page.waitForTimeout(300);
  phone.held = 'landscape'; await turn(); await page.waitForTimeout(500); v = await look(page);
  ok(v.low && Math.abs(v.boxTop) <= 2 && v.rows[1] >= 0.97 && !v.back && !v.turn, '端末を横に持っても、同じ見え方になる（向きは端末に任せているので「縦に戻す」は出さない）', v);
  await page.evaluate(() => document.querySelector('.tl-tools').scrollIntoView({ block: 'center' })); await page.waitForTimeout(150);
  v = await page.evaluate(() => ['.tl-tools .chip', '.tl-headbtns .btn', '.tl-adds .btn'].flatMap((s) => [...document.querySelectorAll(s)].map((e) => { const r = e.getBoundingClientRect(); return [e.textContent, Math.round(r.height), r.left >= 0 && r.right <= innerWidth]; })));
  ok(v.length === 6 && v.every((b) => b[1] >= 44 && b[2]), '見方・時間の進み方・段を編集・出来事を追加・並べ替えは、表の下にそろっている（44px 以上）', v);
  await page.locator('.tl-tools .chip', { hasText: '一覧で書く' }).tap(); await page.waitForSelector('.tl-item'); await page.evaluate(() => { document.querySelector('.view-lore').scrollTop = 0; }); await page.waitForTimeout(150);
  v = await page.evaluate(() => { const i = document.querySelector('.tl-item').getBoundingClientRect(); const c = document.querySelector('.tl-tools').getBoundingClientRect(); return { top: i.top, tools: c.top, over: document.documentElement.scrollWidth - document.documentElement.clientWidth, h: innerHeight }; });
  ok(v.top < v.h * 0.6 && v.tools < v.top && v.over <= 1, '一覧で書くときも、道具は1段にまとまり、出来事がすぐ見える', v);
  phone.held = 'portrait'; await turn(); ok(!errs.length, '途中でエラーが出ていない', errs); await ctx.close();
  // ── いろいろな大きさの横画面で開く ──
  for (const [w, h] of [[640, 300], [740, 336], [844, 390], [915, 412]]) {
    ({ ctx, page, errs } = await open(w, h)); v = await look(page);
    await page.evaluate(() => { const b = document.querySelector('.tlb-box'); const t = document.getElementById('topbar').getBoundingClientRect().bottom; document.querySelector('.view-lore').scrollTop += b.getBoundingClientRect().top - t; }); await page.waitForTimeout(120);
    const u = await look(page);
    await page.locator('.tlb-card').nth(1).tap(); await page.waitForTimeout(250); const t = await look(page);
    ok(v.rows[0] >= 0.6 && v.head >= 0.99 && u.rows[0] >= 0.99 && !u.low1.length && u.rows[1] >= (h < 330 ? 0.8 : 0.97) && t.cards.side && t.cards.in && t.cards.low && t.panel.length === 1 && t.panel[0].seen >= 0.99 && (h < 330 || (t.edit.hit && t.edit.inView)) && v.page <= 1 && !t.over.length && v.zooms.length === 5 && v.zooms.every(([a, b]) => a >= 44 && b >= 44) && !errs.length, `${w}×${h}：開いてすぐ、上の段と「同じ時期」が見える。表まで送ると、下の段の丸も、全部見える。押すと、内容が、表の右に出る`, { panel: t.panel, edit: t.edit, open: v.rows, then: u.rows, low1: u.low1, head: v.head, over: t.over, page: v.page, zooms: v.zooms, cards: t.cards, errs });
    await ctx.close();
  }
  // ── 向きを決められない端末（iPhone など） ──
  ({ ctx, page } = await open(390, 760, { lock: false })); v = await look(page);
  ok(!v.turn && !v.back, '向きを決められない端末には、「横画面」のボタンを出さない', [v.turn, v.back]);
  await ctx.close();
}

/** その世界の月日：月がない世界には、月を書かない。段ごとに決められて、目もり・間の言葉・丸の下の日付が、それに合う */
async function months(browser, name, dev) {
  console.log(name);
  const phone = !!dev.isMobile; const ctx = await browser.newContext(Object.assign({ serviceWorkers: 'block' }, dev)); await ctx.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
  const page = await ctx.newPage(); const errs = []; const { init, press, pressText, undo, closed, tapZoom, make } = tools(page, phone);
  await ready(page, true); await page.addInitScript(init); page.on('pageerror', (e) => errs.push(e.message)); await page.goto(BASE); await page.waitForSelector('.home-feedback'); await page.waitForFunction(() => !document.getElementById('boot')); // 起動の画面が消えてから（重なっている間は、押しても届かない）
  const NAMES = ['霜の月', '雪解けの月', '芽吹きの月', '花の月', '若葉の月', '雨の月', '日照りの月', '実りの月', '落葉の月', '眠りの月']; const OWN = { kind: 'own', n: 10, days: 36, names: NAMES };
  const EX = [[0, '2010年', '生まれる'], [0, '2026年4月', '高校に入る', { sync: 's1' }], [0, '2030年', '交通事故にあう'], [1, '王国暦297年', '魔王が封じられる'], [1, '王国暦312年 春', '生まれ変わる', { sync: 's1' }], [1, '王国暦327年 秋', '弟子入り'], [1, '王国暦330年', '賞をもらう'], [1, '3日後', '旅に出る']];
  const cals = () => page.evaluate(() => ({ rows: Tsuzuri.App.project.timelineRows.map((r) => r.cal || null), all: Tsuzuri.App.project.timelineCal || null }));
  const whens = () => page.evaluate(() => Tsuzuri.App.project.timeline.map((t) => t.when).join());
  /** いろいろな大きさで、段ごとに書いてある字（目もりの数・丸の下・橋）を集める */
  const inks = async () => {
    const out = [new Set(), new Set()];
    const take = async () => { for (const at of [0, 0.35, 0.7, 1]) { await page.evaluate((k) => { const w = document.querySelector('.tlb'); w.scrollLeft = (w.scrollWidth - w.clientWidth) * k; }, at); await page.waitForTimeout(40); (await page.evaluate(() => window.T.all('.tlb-row').map((r) => window.T.all('.tlb-no, .tlb-under, .tlb-gap', r).filter(window.T.shown).map((e) => e.textContent)))).forEach((l, r) => l.forEach((s) => out[r].add(s))); } };
    await tapZoom(3); await page.waitForTimeout(80); await take(); for (let i = 0; i < 14 && !(await page.evaluate(() => document.querySelectorAll('.tlb-zoom')[0].getAttribute('aria-disabled') === 'true')); i++) { await tapZoom(0); await page.waitForTimeout(40); await take(); } await tapZoom(2);
    return out.map((q) => [...q].filter(Boolean));
  };
  const openIt = async (sel) => { await press(sel || '.tlb-months'); await page.waitForSelector('.tl-cal'); await page.waitForTimeout(80); };
  const choose = (k, text) => { const e = page.locator('.tl-cal').nth(k).locator('.tl-cal-kinds .chip', { hasText: text }); return phone ? e.tap() : e.click(); };
  const put = async (k, key, v) => { await page.locator('.tl-cal').nth(k).locator(`[data-cal="${key}"]`).fill(v); await page.waitForTimeout(30); };
  const said = (k) => page.locator('.tl-cal').nth(k).locator('.tl-say').textContent();
  const seen = () => page.evaluate(() => window.T.all('.tl-cal').map((b) => ({ on: window.T.all('.tl-cal-kinds .chip[aria-pressed=true]', b).map((e) => e.textContent).join(), vals: window.T.all('[data-cal]', b).filter(window.T.shown).map((e) => e.dataset.cal + '=' + e.value).join('/'), names: window.T.all('.tl-cal-day > span:first-child', b).map((e) => e.textContent).join() })));
  const save = async () => { await pressText('.modal-footer .btn', '保存'); await page.waitForTimeout(120); }; const cancel = async () => { await pressText('.modal-footer .btn', 'キャンセル'); await closed(); await page.waitForTimeout(60); };

  await make('月のない異世界', ['現代', '異世界'], EX); let v = await inks(); const written = await whens();
  ok(v[0].some((s) => /月/.test(s)) && v[1].length > 8 && !v[1].some((s) => /月/.test(s)), '月の書いていない異世界の段には、どの大きさでも、月を書かない（現代の段には書く）', v);
  await openIt(); v = await page.evaluate(() => ({ boxes: window.T.all('.tl-cal').map((b) => [b.querySelector('.tl-pace-name').textContent, b.querySelector('.tl-say').textContent]), tag: document.activeElement.tagName, on: document.activeElement.textContent, inside: !!document.activeElement.closest('.modal') })); let s = await seen();
  ok(s.map((o) => o.on).join() === 'おまかせ,おまかせ' && v.boxes[0].join() === '現代,地球と同じとみなして、1月〜12月で書きます。' && /^異世界,月が書いていないので、月日のない世界とみなしています。/.test(v.boxes[1].join()), '「月日を決める」：はじめは、どの段も「おまかせ」。なぜそう書くかが分かる', v);
  ok(v.inside && v.tag === 'BUTTON' && v.on === 'おまかせ', '開いただけでは、キーボードを出さない', v);
  if (phone) { v = await page.evaluate(() => ({ low: window.T.all('.modal button, .modal input, .modal textarea').filter(window.T.shown).filter((e) => !e.closest('.modal-header, .modal-footer')).map((e) => window.T.R(e).height).filter((h) => h < 43.5), wide: document.documentElement.scrollWidth <= innerWidth + 1 && document.querySelector('.modal-body').scrollWidth <= document.querySelector('.modal-body').clientWidth + 1 })); ok(!v.low.length && v.wide, '押す所は、どれも 44px 以上。横にはみ出さない', v); }

  // 自分で決める：月の数・日数・名前
  await choose(1, '自分で決める'); s = await seen(); ok(s[1].on === '自分で決める' && s[1].vals === 'n=12/days=30/names=' && /1年は12か月・360日です。「4月10日」のように書きます。/.test(await said(1)) && s[0].on === 'おまかせ', '「自分で決める」を選ぶと、欄が出る', s);
  await put(1, 'n', '１０'); await put(1, 'days', '３６'); await put(1, 'names', NAMES.join('、')); v = await said(1);
  ok(/1年は10か月・360日です。「花の月10日」のように書きます。/.test(v) && /地球の1年（365日）より、5日短くなります。/.test(v), '全角の数字でも読める。書いたとおりの日付の例と、地球の1年との違いが出る', v);
  if (phone) { v = await page.evaluate(() => window.T.all('.tl-cal button, .tl-cal input, .tl-cal textarea').filter(window.T.shown).map((e) => window.T.R(e).height).filter((h) => h < 43.5)); ok(!v.length, '欄も 44px 以上', v); }
  v = await faint(page, '.tl-dlg p, .tl-dlg span, .tl-dlg .chip, .tl-dlg .btn, .tl-dlg .field'); ok(v.n > 20 && !v.bad.filter((q) => !/おまかせ|月日はない|地球と同じ|自分で決める/.test(q[2])).length, '画面の字は、どの色のテーマでも読める', v.bad);
  await save(); await closed(); v = await cals(); ok(JSON.stringify(v.rows) === JSON.stringify([null, OWN]) && !v.all && await whens() === written, '保存すると、その段の月日が決まる。書いてある時期は、変わらない', v);
  v = await inks(); ok(v[1].includes('雨の月') && v[1].some((q) => /か月後$/.test(q)) && !v[1].some((q) => /(^|[^の])1[12]月|(^|\D)\d+月/.test(q)), '目もりに、決めた月の名前が出る。間の長さも「か月」で書く', v[1].filter((q) => /月/.test(q)).slice(0, 30));
  await undo(); v = await cals(); ok(!v.rows[1], '「元に戻す」で、決める前に戻る', v); v = await page.evaluate(() => window.T.all('.tlb-row').length); ok(v === 2, '表も、すぐに描き直す');

  // まちがえたとき
  await openIt(); await choose(1, '自分で決める'); const bad = async (key, val, re) => { await put(1, key, val); const t = await said(1); await save(); const at = await page.evaluate(() => [!!document.querySelector('.modal'), document.activeElement.dataset.cal || '', document.querySelectorAll('.tl-cal .error-text').length]); return re.test(t) && at[0] && at[1] === key && at[2] === 1 ? '' : [t, at]; };
  v = [await bad('n', '0', /^1年の月の数は、1から24までの数を入れてください。$/), await bad('n', '二十五', /^1年の月の数は/)]; await put(1, 'n', '4'); v.push(await bad('days', '401', /^1か月の日数は、1から400までの数を入れてください。$/)); await put(1, 'days', '90'); v.push(await bad('names', '春月、夏月、秋月、冬月、余り月', /^月の名前が5個あり、月の数（4）より多くなっています。/));
  ok(v.every((q) => !q), 'おかしな数・多すぎる名前は、わけを出して、その欄へ移る。保存しない', v);
  await pressText('.tl-cal .tl-say .btn', '月の数を5にする'); s = await seen(); v = await said(1); ok(/^n=5\/days=90\//.test(s[1].vals) && /1年は5か月・450日です。「冬月10日」のように書きます。/.test(v), '「月の数を5にする」で直せる', [s, v]);

  // 月ごとに日数を変える
  await pressText('.tl-cal-each', '月ごとに日数を変える'); s = await seen(); ok(s[1].vals.startsWith('n=5/m0=90/m1=90/m2=90/m3=90/m4=90/') && s[1].names === '春月,夏月,秋月,冬月,余り月', '月ごとの日数の欄が、月の名前つきで出る', s);
  await put(1, 'm4', '5'); await put(1, 'n', '6'); s = await seen(); ok(/\/m4=5\/m5=90\//.test(s[1].vals) && s[1].names === '春月,夏月,秋月,冬月,余り月,6月', '月の数を増やすと、欄も増える。書いた日数は残る', s); await put(1, 'n', '5');
  v = await bad('m2', '', /^3か月目の日数は、1から400までの数を入れてください。$/); ok(!v, '日数を書いていない月も、教える', v); await put(1, 'm2', '90'); v = await said(1); await save(); await closed(); s = await cals();
  ok(/1年は5か月・365日です。/.test(v) && !/地球の1年/.test(v) && JSON.stringify(s.rows[1]) === JSON.stringify({ kind: 'own', n: 5, days: [90, 90, 90, 90, 5], names: ['春月', '夏月', '秋月', '冬月', '余り月'] }), '月ごとに違う日数も、保存できる', [v, s]);
  await openIt(); s = await seen(); ok(s[1].on === '自分で決める' && /^n=5\/m0=90\/.*m4=5\/names=春月、夏月、秋月、冬月、余り月$/.test(s[1].vals), '開き直すと、決めたとおりに出る', s);
  await pressText('.tl-cal-each', 'どの月も同じ日数にする'); s = await seen(); ok(/^n=5\/days=90\/names=/.test(s[1].vals), '同じ日数に戻せる', s); await choose(1, '月日はない'); v = await said(1); await choose(0, '月日はない'); await cancel();
  s = await cals(); ok(/^月は書きません。/.test(v) && s.rows[1].n === 5 && !s.rows[0], '「キャンセル」なら、何も変わらない', s);

  // 月日はない・地球と同じ
  await openIt(); await choose(0, '月日はない'); await choose(1, '地球と同じ'); await save(); await closed(); s = await cals(); v = await inks();
  ok(s.rows[0].kind === 'none' && s.rows[1].kind === 'earth' && !v[0].some((q) => /月/.test(q)) && v[1].some((q) => /^(4|7|10)月$/.test(q)) && await whens() === written, '現代でも「月日はない」にでき、異世界でも「地球と同じ」にできる。書いてある「2026年4月」は、そのまま', [s, v[0].filter((q) => /月/.test(q))]);

  // 1日ずつの丸の下にも、月の名前
  const DAYS = [[0, '2026年4月7日', '入学式', { sync: 's' }], [1, '王国暦312年 花の月7日', '目をさます', { sync: 's' }], [0, '2026年4月18日', '葬式'], [1, '王国暦312年 若葉の月2日', '弟子になる'], [1, '3日後', '旅に出る'], [1, '王国暦312年 雨の月20日', '祭り']];
  await make('月の名前のある異世界', ['現代', { name: '異世界', cal: OWN }], DAYS); await tapZoom(3); await page.waitForTimeout(120); const under = (t) => page.evaluate((q) => { const c = window.T.of(q); c.scrollIntoView({ block: 'nearest', inline: 'center' }); return c.querySelector('.tlb-date').textContent; }, t);
  v = []; for (const t of ['入学式', '目をさます', '弟子になる', '旅に出る', '祭り']) v.push(await under(t)); await under('弟子になる'); await page.waitForTimeout(120);
  s = await page.evaluate(() => { const l = window.T.all('.tlb-row')[1]; const o = window.T.all('.tlb-under', l).filter(window.T.shown).filter((e) => e.textContent).map((e) => [e.textContent, window.T.R(e)]).sort((a, b) => a[1].left - b[1].left); return { words: o.map((q) => q[0]), hit: o.filter((q, i) => i && o[i - 1][1].right > q[1].left - 0.5).map((q) => q[0]) }; });
  ok(v.join() === '4/7,花の月7日,2日,若葉の月5日,雨の月20日' && s.words.includes('若葉の月1日') && s.words.includes('36') && !s.hit.length, '1日ずつの丸の下も、月の名前で書く。字は重ならない', [v, s]);
  await page.evaluate(() => { window.T.all('.tlb-blank').find((b) => b.textContent === '若葉の月1日').setAttribute('data-hit', '1'); }); await press('.tlb-blank[data-hit]'); await page.waitForTimeout(150); v = await page.evaluate(() => { const e = document.querySelector('#tlb-cards'); return e.textContent; });
  ok(/王国暦312年 若葉の月1日/.test(v), '書いていない日を押すと、その世界の日付で出る', v.slice(0, 80));

  // 一覧・分けるのをやめる・分け直す
  await pressText('.tl-tools .chip', '一覧で書く'); await page.waitForSelector('.tl-item'); v = await page.evaluate(() => window.T.all('.tl-gap').map((e) => e.textContent).join('/')); ok(/31日後/.test(v) && await page.locator('.tlb-months').count() === 1, '一覧でも、その世界の月日で間を数える。「月日を決める」もある', v);
  await openIt(); s = await seen(); ok(s.length === 2 && s[1].on === '自分で決める', '一覧からも開ける', s); await cancel();
  await page.evaluate(async () => { const q = Tsuzuri.App.project; await Tsuzuri.Store.saveProject(q); }); await page.reload(); await page.waitForFunction(() => window.Tsuzuri && Tsuzuri.App && Tsuzuri.App.project && document.querySelector('.view-lore')); await page.evaluate(() => Tsuzuri.App.navigate('lore', { tab: 'timeline' })); await page.waitForTimeout(250);
  s = await cals(); ok(JSON.stringify(s.rows[1]) === JSON.stringify(OWN), '保存して開き直しても、残っている', s);
  v = await page.evaluate(() => { const p = Tsuzuri.App.project; const el = Tsuzuri.Lore.bookRoot(p, { character: true, timeline: true }); return { book: el.textContent, text: Tsuzuri.Lore.toText ? Tsuzuri.Lore.toText(p) : '' }; }); ok(/月日：1年＝10か月・360日（霜の月・雪解けの月/.test(v.book), '印刷する設定資料集にも、月日の決まりが出る', v.book.slice(-400));

  // 段に分けていない年表
  await page.evaluate(async () => { const q = Tsuzuri.Store.newProject('1つの年表'); q.timeline.push({ id: 'a', when: '王国暦312年4月', title: '弟子入り', desc: '' }, { id: 'b', when: '王国暦312年9月', title: '仕事', desc: '' }); q.rules.calendar.months = ['霜月', '雪月', '芽月', '花月', '若月', '雨月', '陽月', '実月', '葉月', '眠月']; await Tsuzuri.Store.saveProject(q); await Tsuzuri.App.openProject(q.id, 'lore'); Tsuzuri.App.navigate('lore', { tab: 'timeline' }); });
  await page.waitForSelector('.tl-item'); await openIt(); s = await page.evaluate(() => ({ n: document.querySelectorAll('.tl-cal').length, name: document.querySelectorAll('.tl-cal .tl-pace-name').length, edge: getComputedStyle(document.querySelector('.tl-cal')).borderLeftWidth, say: document.querySelector('.tl-say').textContent }));
  ok(s.n === 1 && !s.name && parseFloat(s.edge) >= 3 && /^出来事に「4月」のように書いてあるので/.test(s.say), '段に分けていない年表では、年表ぜんたいで1つ決める', s);
  await choose(0, '自分で決める'); s = await seen(); ok(/^n=10\/days=30\/names=霜月、雪月、芽月/.test(s[0].vals), '世界観ルールに月の名前があれば、はじめから入っている', s); await put(0, 'names', '一の月'); await pressText('.tl-cal .chip', '世界観ルールの月の名前を使う'); s = await seen(); ok(/names=霜月、雪月/.test(s[0].vals), '書きかえても、「世界観ルールの月の名前を使う」で戻せる', s);
  await save(); await closed(); s = await cals(); ok(!s.rows.length && s.all && s.all.n === 10, '決めたことが残る', s); await undo(); s = await cals(); ok(!s.all, '「元に戻す」', s); await openIt(); await choose(0, '自分で決める'); await save(); await closed();
  await press('.tl-split .btn'); await page.waitForSelector('.tl-rows-item'); await pressText('.tl-dlg .chip', '現代・異世界'); await pressText('.modal-footer .btn', '分ける'); await closed(); await page.waitForTimeout(200); s = await cals(); const lane = await page.evaluate(() => { const p = Tsuzuri.App.project; return p.timelineRows.findIndex((r) => r.id === p.timeline[0].row); });
  ok(s.rows.length === 2 && s.rows[lane] && s.rows[lane].n === 10 && !s.rows[1 - lane] && !s.all, '段に分けると、いまの出来事が入る段が、決めた月日を引きつぐ', [s, lane]);

  // 世界観ルールから
  await page.evaluate(() => Tsuzuri.App.navigate('lore', { tab: 'rules' })); await page.waitForTimeout(200); await pressText('.btn', '年表の月日を決める'); await page.waitForSelector('.tl-cal'); s = await seen(); ok(s.length === 2 && await page.evaluate(() => !!document.querySelector('.tl-pane')), '世界観ルールの「暦」からも、開ける', s); await cancel();
  ok(!errs.length, 'エラーなし', errs); await ctx.close();
}

(async () => {
  const browser = await chromium.launch();
  const only = (process.env.E2E_ONLY || '').split(',').filter(Boolean); const on = (k) => !only.length || only.includes(k);
  const pc = { viewport: { width: 1280, height: 800 } }; const s9 = { ...devices['Galaxy S9+'], viewport: { width: 360, height: 740 } };
  if (on('pc')) await run(browser, '【PC】', pc);
  if (on('phone')) await run(browser, '【スマートフォン】', s9);
  if (on('circles')) { await circles(browser, '【丸・種類・大きさ（PC）】', pc); await circles(browser, '【丸・種類・大きさ（スマートフォン）】', s9); }
  if (on('sideways')) await sideways(browser);
  if (on('months')) { await months(browser, '【月日を決める（PC）】', pc); await months(browser, '【月日を決める（スマートフォン）】', s9); }
  await browser.close();
  console.log(ng ? `\n${ng} 件失敗` : '\nすべて成功');
  process.exit(ng ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
