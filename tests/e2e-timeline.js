// 設定資料の「年表」：世界（時代）ごとの段に分けて、同じ時期の出来事を縦にそろえる。
//   python3 -m http.server 8765 &   （リポジトリ直下で） のあとに  node tests/e2e-timeline.js
// ・段に分けていない作品は、これまでどおりの縦の一覧（並べ替えを戻しても、あとで足した出来事が消えない）
// ・段に分ける／段の名前・順番を変える／段を足す・なくす／分けるのをやめる。どれも、出来事は1つも消えない・元に戻せる
// ・暦が違っていても「同じ時期」にすると縦にそろう。時期の書き方が同じなら自動でそろう。違う時期の札は、縦にそろわない
// ・前へ・後ろへ、時期の順、書いた時期による並べ直し。動かせないときは、わけを知らせる
// ・スマートフォンで、画面ごと横に動かない・押す所が 44px 以上・勝手にキーボードを出さない
// ・保存して開き直しても同じ。書き出し・印刷・地図にも段が出る
// ・開いた最初は、標準の大きさで、「物語の今」がまん中。そこから大きくも小さくもできて、「標準」でいつでも戻れる。大きさは、ボタン・指2本・Ctrl＋ホイール・キーで変えられる。どの大きさでも、出来事と並びは変わらない。決めた大きさは、アプリを開いている間は残る
// ・線はものさし：線の長さが、時間の長さ（16年は15年より、ちょうど1年分だけ長い）。数えられる目もりと、年の数が付く。飛びぬけて長い間は、途中を切って、波の形のしるしを付ける
// ・「3日後」のような、すぐあとの出来事は、大きめの丸の中に言葉を収めて、すぐとなりに置く。字は丸からはみ出さない・重ならない。押すと、中身が出る
// ・時間の進み方が違う段には、砂時計だけが付く。押すと「「現代」の1日 ＝ この段の1年」が出る
// ・丸（か、下の札）を押すと、表の下に、その出来事の中身が出る。前・次へ送れて、「書き直す」で直せる。もう一度押すと閉じる
// ・開いた最初の表は、時間の進み方や大きさを変えて戻したあとの表と、まったく同じ
// ・横画面：端末を横にするか「横画面で見る」を押すと、表が画面いっぱいになり、2つの段と「同じ時期」と中身が、いちどに見える。「縦に戻す」か、年表を離れると、元の向き
// ・段ごとに色と印が違い、どの画面の色でも字が読める。全体の図で、見ている所が分かり、押した所へ動く
// ・どの段も同じ1本の時間の軸。同じ時期は、段をまたぐ帯で囲む。中身を出している出来事からは、ほかの段まで点線を引き、そこではいつかを中身に書く
// ・時間がまだそろっていない段は、知らせて、1組選べるようにする。段ごとに、時間の進み方（現代の1日＝異世界の1年など）を決められる
const { chromium, devices } = require('playwright');
const BASE = process.env.BASE_URL || 'http://127.0.0.1:8765/index.html';
let ng = 0;
const ok = (c, m, x) => { if (!c) ng++; console.log((c ? '  ✓ ' : '  ✗ ') + m + (c || x === undefined ? '' : '　→ ' + JSON.stringify(x))); };

async function run(browser, name, dev) {
  console.log(name);
  const phone = !!dev.isMobile;
  const ctx = await browser.newContext(Object.assign({ serviceWorkers: 'block' }, dev));
  await ctx.addInitScript(() => { try { ['tourAutoStarted', 'tourOffered', 'renameNoticed'].forEach((k) => localStorage.setItem('tsuzuri.' + k, 'true')); localStorage.setItem('tsuzuri.tutorialVer', '4'); localStorage.setItem('tsuzuri.tips', 'false'); } catch (e) { /* なし */ } });
  await ctx.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
  const page = await ctx.newPage(); const errs = [];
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
  const press = (sel) => (phone ? page.locator(sel).first().tap() : page.locator(sel).first().click());
  const byText = (sel, text) => page.locator(sel, { hasText: text }).first();
  const pressText = (sel, text) => (phone ? byText(sel, text).tap() : byText(sel, text).click());
  const titles = () => page.evaluate(() => Tsuzuri.App.project.timeline.map((t) => t.title));
  const count = async (n, where) => { const t = await titles(); ok(t.length === n && new Set(t).size === n, `出来事は${n}件のまま（${where}）`, t); };
  const undo = async () => { await page.locator('#toast button').click(); await page.waitForTimeout(80); };
  const closed = () => page.waitForFunction(() => !document.querySelector('.modal-overlay'));
  /** 表の並び：段ごとの出来事 { t: 題, x: 丸のまん中（表の中の px）, col: 列, same: 同じ時期, sr: 読み上げの字 } と、矢印の字・帯の数 */
  const board = () => page.evaluate(() => {
    const R = (e) => e.getBoundingClientRect(); const o = R(document.querySelector('.tlb-in')).left;
    const rows = [...document.querySelectorAll('.tlb-row')].map((r) => ({ name: r.querySelector('.tlb-name').textContent, gaps: [...r.querySelectorAll('.tlb-line > li')].map((e) => (e.matches('.tlb-hop:not([hidden])') ? e.querySelector('.tlb-gap').textContent : e.matches('.is-bead') ? [...e.querySelectorAll('.tlb-bead > span')].map((s) => s.textContent).join('') : '')).filter(Boolean), cards: [...r.querySelectorAll('.tlb-card')].map((c) => ({ t: c.querySelector('.tlb-title').textContent, x: Math.round(R(c.closest('li')).left - o), col: +c.closest('li').dataset.col, same: c.closest('li').classList.contains('is-same'), sr: c.getAttribute('aria-label') })) })); // gaps … 矢印の字と、丸の中の字を、左から順に
    return { rows, bands: document.querySelectorAll('.tlb-band').length };
  });
  const card = (z, t) => [].concat(...z.rows.map((r) => r.cards)).find((c) => c.t === t);
  /** その出来事のとき、ほかの段ではいつか（読み上げの字から。「異世界では王国暦296年ごろ」） */
  const thenOf = async (t) => (/このとき：([^。]*)/.exec(card(await board(), t).sr) || ['', ''])[1];
  /** 中身の欄に出ているもの */
  const panel = () => page.evaluate(() => { const e = document.querySelector('.tlb-panel'); if (e.hidden) return null; const q = (sel) => (e.querySelector(sel) || {}).textContent || ''; return { row: q('.tlb-panel-row'), when: q('.tlb-panel-when'), title: q('.tlb-panel-title'), desc: q('.tlb-panel-desc'), ages: q('.tl-ages'), mates: [...e.querySelectorAll('.tlb-mate')].map((b) => b.textContent), facts: Object.fromEntries([...e.querySelectorAll('.tlb-fact')].map((p) => [p.firstChild.textContent, p.lastChild.textContent])), bad: q('.tlb-bad'), open: [...document.querySelectorAll('.tlb-card[aria-expanded=true]')].map((c) => c.querySelector('.tlb-title').textContent) }; });
  const x = (b, t) => { for (const r of b.rows) for (const c of r.cards) if (c.t === t) return c.x; return null; };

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
  ok(b.rows[1].cards.map((c) => c.t).join() === '魔王が封じられる,写本師の家に生まれ変わる,王都の工房に弟子入り,封印がゆるむ' && b.rows[1].gaps.join() === '15年後,15年6か月後,三日後', '段の中で、時期の順に並べ替えられる。丸の間に「15年後」「三日後」と出る', b.rows[1]);

  // ── 出来事を足す ──
  const add = async (row, when, title) => {
    await press(`.tlb-row >> nth=${row} >> .tlb-add`); await page.waitForSelector('.tl-dlg'); await page.waitForTimeout(60);
    const f = await page.evaluate(() => document.activeElement === document.querySelector('.tl-dlg input[type=text]'));
    if (when) await page.locator('.tl-dlg input[type=text]').nth(0).fill(when);
    if (title) await page.locator('.tl-dlg input[type=text]').nth(1).fill(title);
    return f;
  };
  const done = async () => { await pressText('.modal-footer .btn', '閉じる'); await closed(); await page.waitForTimeout(40); };
  ok(await add(0, '2010年', '佐藤蓮、生まれる'), '段の終わりの「＋」で、書く画面が開き、「時期」の欄から始まる');
  // 時期を書いたすぐあとに「閉じる」を押しても、ちゃんと閉じる（欄の下の高さが変わって、押す所がずれないこと）
  await page.locator('.tl-dlg input[type=text]').nth(0).fill('2010年4月'); await done();
  v = await page.evaluate(() => { const c = document.activeElement; const w = document.querySelector('.tlb').getBoundingClientRect(); const r = c.getBoundingClientRect(); return { t: (c.querySelector('.tlb-title') || {}).textContent, seen: r.left >= w.left && r.right <= w.right + 1 }; });
  ok(v.t === '佐藤蓮、生まれる' && v.seen, '閉じると、足した出来事の丸が見える所に出て、そこに戻る', v);
  v = await panel(); ok(v && v.title === '佐藤蓮、生まれる' && v.when === '2010年4月' && v.open.join() === '佐藤蓮、生まれる', 'その出来事の中身が、表の下に出ている', v);
  await add(0); await done();
  await count(5, '何も書かずに閉じた出来事は残さない');
  await add(0, '2026年4月', '交通事故にあう'); await done();
  b = await board();
  const all = (z) => z.rows.reduce((l, r) => l.concat(r.cards.map((c) => c.x)), []);
  ok(b.bands === 0 && new Set(all(b)).size === 6, '同じ時期の出来事がないうちは、どの丸も縦にそろわない（まぎらわしくない）', b);

  // ── 時間がまだそろっていない段 ──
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
  v = await page.evaluate(() => { const c = document.activeElement; const w = document.querySelector('.tlb').getBoundingClientRect(); const r = c.getBoundingClientRect(); return { guide: document.querySelectorAll('.tlb-guide-item').length, t: (c.querySelector('.tlb-title') || {}).textContent, seen: r.left >= w.left && r.right <= w.right + 1, toast: document.querySelector('#toast').textContent }; });
  ok(b.bands === 1 && x(b, '交通事故にあう') === x(b, '写本師の家に生まれ変わる') && !v.guide && v.seen && v.t === '写本師の家に生まれ変わる' && /「交通事故にあう」と「写本師の家に生まれ変わる」を、同じ時期にしました/.test(v.toast), '1組選ぶと、2つが縦にそろって帯が付き、案内が消える。そろった所が見える', { v, b });
  // 何も決めていなければ、どの段も同じ速さ：現代の1年＝異世界の1年
  v = [await thenOf('佐藤蓮、生まれる'), await thenOf('魔王が封じられる'), await thenOf('王都の工房に弟子入り')];
  ok(v.join() === '異世界では王国暦296年ごろ,現代では2011年ごろ,現代では2041年ごろ', 'どの段も同じ時間の軸。ほかの段ではいつにあたるかが分かる（現代の1年＝異世界の1年）', v);
  await undo(); b = await board();
  ok(b.bands === 0 && await page.evaluate(() => document.querySelectorAll('.tlb-guide-item').length === 1 && !Tsuzuri.App.project.timeline.some((t) => t.sync)) && JSON.stringify(await titles()) === t0, '「元に戻す」で、そろえる前に戻る（並びも、印も）', b);
  await count(6, '1組選んで、元に戻したあと');

  // ── 同じ時期 ──
  const press1 = async (t) => { await page.evaluate((s) => { document.querySelectorAll('[data-hit]').forEach((e) => e.removeAttribute('data-hit')); const c = [...document.querySelectorAll('.tlb-card')].find((e) => e.querySelector('.tlb-title').textContent === s); c.scrollIntoView({ block: 'nearest', inline: 'center' }); c.setAttribute('data-hit', '1'); }, t); await page.waitForTimeout(60); await press('.tlb-card[data-hit]'); await page.waitForTimeout(60); };
  /** 丸を押して、中身を出す（もう出ていれば、そのまま） */
  const peek = async (t) => { const q = await panel(); if (!q || q.open[0] !== t) await press1(t); return panel(); };
  /** 中身を出して、「書き直す」を押す */
  const open = async (t) => { await peek(t); await press('.tlb-edit'); await page.waitForSelector('.tl-dlg'); await page.waitForTimeout(60); };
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
  // 同じ時期の帯：上の見出しから、いちばん下の段まで、そろった丸を全部囲む。見出しは字にかからない。帯は札の後ろ
  v = await page.evaluate(() => {
    const R = (e) => e.getBoundingClientRect(); const near = (p, q, d) => Math.abs(p - q) <= d; const dot = (c) => { const r = R(c.closest('li')); return { x: r.left, y: r.top }; }; // li の左上が、丸のまん中
    const rows = [...document.querySelectorAll('.tlb-row')]; const cards = [...document.querySelectorAll('.tlb-card')]; const tags = [...document.querySelectorAll('.tlb-tag:not(.off)')];
    const hit = (r) => cards.concat(tags, [...document.querySelectorAll('.tlb-gap:not([hidden])')]).map(R).some((c) => r.left < c.right && r.right > c.left && r.top < c.bottom - 1 && r.bottom > c.top + 1);
    const bands = [...document.querySelectorAll('.tlb-band')].map((b) => {
      const o = R(b); const inside = cards.filter((c) => { const q = dot(c).x; return q > o.left && q < o.right; });
      return { t: b.textContent, all: o.top < R(rows[0]).top && o.bottom >= R(rows[rows.length - 1]).bottom - 8, same: inside.length >= 2 && inside.every((c) => c.closest('li').classList.contains('is-same')), rows: new Set(inside.map((c) => c.closest('.tlb-row'))).size, hit: hit(R(b.querySelector('b'))), seen: parseFloat(getComputedStyle(b).borderLeftWidth) >= 2 && getComputedStyle(b).backgroundColor !== 'rgba(0, 0, 0, 0)' };
    });
    // 帯は札の後ろ・段の色の前：札のまん中を指すと、札が出る
    document.querySelectorAll('.tlb-band').forEach((l) => { l.style.pointerEvents = 'auto'; });
    const li = [...document.querySelectorAll('li.is-same')].find((e) => e.querySelector('.tlb-tag:not(.off)')); li.scrollIntoView({ block: 'center', inline: 'center' }); const c = R(li.querySelector('.tlb-tag')); const top = document.elementFromPoint((c.left + c.right) / 2, (c.top + c.bottom) / 2);
    document.querySelectorAll('.tlb-band').forEach((l) => { l.style.pointerEvents = ''; });
    const out = cards.filter((k) => !k.closest('li').classList.contains('is-same')).every((k) => ![...document.querySelectorAll('.tlb-band')].map(R).some((o) => dot(k).x > o.left + 2 && dot(k).x < o.right - 2));
    const cols = {}; cards.forEach((e) => { const k = e.closest('li').dataset.col; (cols[k] = cols[k] || []).push(dot(e).x); });
    const straight = Object.values(cols).every((l) => Math.max(...l) - Math.min(...l) < 1);
    const onAxis = cards.every((e) => { const t = e.closest('.tlb-track'); const s = getComputedStyle(t, '::before'); return near(dot(e).y, R(t).top + parseFloat(s.top) + parseFloat(s.height) / 2, 1); });
    // 「15年後」：前の出来事の丸から、その出来事の丸までの矢印。字は、枠で囲んで、矢印のまん中の近くに。丸にはかからない
    const hops = [...document.querySelectorAll('.tlb-hop:not([hidden])')].map((h) => {
      const r = R(h); const g = h.querySelector('.tlb-gap'); const q = R(g); const st = getComputedStyle(g); const mine = [...h.closest('.tlb-line').querySelectorAll('.tlb-card')]; const at = (px) => mine.findIndex((e) => near(dot(e).x, px, 1.5)); const to = at(r.right); const from = mine.findIndex((e) => near(dot(e).x, r.left, 1.5) || (e.closest('.is-bead') && r.left > dot(e).x && r.left < dot(e).x + R(e).width / 2)); // 字を収めた大きな丸からの矢印は、丸の右肩から
      return { t: g.textContent, ends: from >= 0 && to > from && mine[to].getAttribute('aria-label').includes('前の出来事から' + g.textContent.replace(/後$/, '')), above: g.hidden || q.bottom <= dot(mine[Math.max(0, to)]).y - 8, mid: g.hidden || near((q.left + q.right) / 2, (r.left + r.right) / 2, 15), frame: parseFloat(st.borderLeftWidth) >= 1 && parseFloat(st.borderTopWidth) >= 1 && !/rgba\(.*, 0(\.\d+)?\)|transparent/.test(st.backgroundColor) && st.borderLeftStyle === 'solid' };
    });
    return { bands, front: !!top && !!top.closest('.tlb-card'), out, straight, onAxis, hops };
  });
  ok(v.bands.length === 3 && v.bands.every((o) => o.all && o.same && o.rows === 2 && o.seen) && v.out, '「同じ時期」は、色の付いた帯で、段をまたいで囲む。帯の中は、そろった出来事だけ', v);
  ok(v.bands.every((o) => o.t === '同じ時期' && !o.hit) && v.front, '帯には「同じ時期」と書く。見出しも帯も、出来事の字にかからない', v);
  ok(v.straight && v.onAxis, 'そろった丸は、上の段から下の段まで、まっすぐ同じ場所。どの丸も、線のまん中', v);
  ok(v.hops.map((o) => o.t).join() === '15年後,15年6か月後' && v.hops.every((o) => o.ends && o.above && o.mid && o.frame), '「15年後」は、前の出来事の丸から、その出来事の丸までの矢印の上に、枠で囲んで書く（どこからどこまでか、ひと目で分かる）', v.hops);

  // ── 丸を押すと、中身が出る ──
  v = await peek('王都の工房に弟子入り');
  ok(v && v.row === '異世界' && v.title === '王都の工房に弟子入り' && /物語の今/.test(v.when) && /王国暦327年 秋/.test(v.when) && /前の出来事から15年6か月後/.test(v.when) && v.facts['場所'] === '王都ルーネ' && v.mates.join() === '現代「友人たちが墓参りをする」' && v.open.join() === v.title, '丸を押すと、表の下に中身が出る：段・時期・題・場所・同じ時期の相手', v);
  v = await page.evaluate(() => { const p = document.querySelector('.tlb-panel').getBoundingClientRect(); const nav = [...document.querySelectorAll('nav')].map((e) => e.getBoundingClientRect()).filter((r) => r.top > innerHeight / 2 && r.width > innerWidth / 2)[0]; return { top: p.top, bottom: p.bottom, floor: nav ? nav.top : innerHeight, h: innerHeight, wide: document.querySelector('.tlb-panel').scrollWidth <= document.querySelector('.tlb-panel').clientWidth + 1 }; });
  ok(v.top >= 0 && v.bottom <= v.floor + 1 && v.wide, '押すと、中身の全部が見える所まで、画面が動く', v);
  v = await page.evaluate(() => { const o = document.querySelector('.tlb-card[aria-expanded=true]').closest('li').getBoundingClientRect().left; return [...document.querySelectorAll('.tlb-then')].map((e) => [e.hidden, Math.abs(e.getBoundingClientRect().left + 1 - o) < 1.5, getComputedStyle(e).borderLeftStyle]); });
  ok(v.length === 2 && v.every((l) => !l[0] && l[1] && l[2] === 'dashed'), '中身を出している丸の所に、全部の段を通る点線が立つ（ほかの段では、いつか）', v);
  await press1('写本師の家に生まれ変わる'); v = await panel();
  ok(v.desc === 'リオとして生まれる。' && /リオ 0歳/.test(v.ages) && v.open.join() === '写本師の家に生まれ変わる', 'ほかの丸を押すと、中身が入れかわる。くわしく書いたことと、そのときの年齢も出る', v);
  await press('.tlb-mate'); await page.waitForTimeout(60); v = await panel();
  ok(v.title === '交通事故にあう' && v.row === '現代' && await page.evaluate(() => document.activeElement.querySelector('.tlb-title').textContent) === '交通事故にあう', '「同じ時期」の相手を押すと、そちらへ移る', v);
  const order = await page.evaluate(() => { const p = Tsuzuri.App.project; return Tsuzuri.Timeline.arrange(p.timeline, p.timelineRows, []).order.map((t) => t.title); });
  await press('.tlb-panel-btns .btn[title="次の出来事"]'); const nx = await panel(); await press('.tlb-panel-btns .btn[title="前の出来事"]'); await press('.tlb-panel-btns .btn[title="前の出来事"]'); const pv = await panel(); const k0 = order.indexOf('交通事故にあう');
  ok(nx.title === order[k0 + 1] && pv.title === order[k0 - 1], '「＜」「＞」で、前・次の出来事へ送れる（段をまたいで、左から右の順）', { order, nx: nx.title, pv: pv.title });
  await press1(pv.title); ok(!(await panel()) && await page.evaluate(() => [...document.querySelectorAll('.tlb-then')].every((e) => e.hidden)), '同じ丸をもう一度押すと、閉じる（点線も消える）');
  // 丸のまわりを押しても、いちばん近い丸が開く（押せる所は、44px 以上）
  for (const [dx, dy] of [[0, -21], [-21, 4], [-15, -17]]) {
    const at = await page.evaluate(() => { const c = [...document.querySelectorAll('.tlb-card')].find((e) => e.querySelector('.tlb-title').textContent === '佐藤蓮、生まれる'); c.scrollIntoView({ block: 'center', inline: 'center' }); const r = c.closest('li').getBoundingClientRect(); return [r.left, r.top]; }); await page.waitForTimeout(60);
    await (phone ? page.touchscreen.tap(at[0] + dx, at[1] + dy) : page.mouse.click(at[0] + dx, at[1] + dy)); await page.waitForTimeout(60);
    v = await panel(); ok(v && v.title === '佐藤蓮、生まれる', `丸から 横${dx}・縦${dy}px ずれた所を押しても、その出来事が開く`, v); await press('.tlb-panel-btns .btn[title="中身を閉じる"]');
  }
  ok(!(await panel()) && await page.evaluate(() => (document.activeElement.querySelector('.tlb-title') || {}).textContent) === '佐藤蓮、生まれる', '「×」でも閉じて、その丸に戻る');
  // 出来事を書く画面でも、そろっていない段では、いつにあたるかが分かる
  await open('佐藤蓮、生まれる');
  v = await page.evaluate(() => [...document.querySelectorAll('.tl-then')].map((e) => e.textContent)); await done();
  ok(v.length === 1 && v[0] === 'このとき、「異世界」では：王国暦296年ごろ', '書く画面にも、「このとき、異世界では：…」と出る', v);
  ok(await thenOf('佐藤蓮、生まれる') === '異世界では王国暦296年ごろ' && (await peek('佐藤蓮、生まれる')).facts['このとき'] === '「異世界」は、王国暦296年ごろ', '中身の欄でも、読み上げでも、ほかの段ではいつかが分かる', [card(await board(), '佐藤蓮、生まれる').sr, await panel()]);
  // 外す
  await open('交通事故にあう'); await page.locator('.tl-mates-box select').selectOption(''); await page.waitForTimeout(50);
  v = await page.evaluate(() => document.querySelector('.tl-say').textContent); await done(); b = await board();
  ok(/外しました/.test(v) && x(b, '交通事故にあう') !== x(b, '写本師の家に生まれ変わる') && await page.evaluate(() => Tsuzuri.App.project.timeline.filter((t) => t.sync).length) === 2, '「同じ時期」を外せる（印も残らない）', v);
  await open('写本師の家に生まれ変わる'); await page.locator('.tl-mates-box select').selectOption({ label: '2026年4月　交通事故にあう' }); await done();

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

  const near2 = (p, q, d) => Math.abs(p - q) < d;
  /** 表の大きさと、重なり・はみ出し。u … ふつうの大きさの何倍か、mid … まん中に見えている時期（2.5 なら、2番目と3番目の列のまん中） */
  const zoom = () => page.evaluate(() => {
    const R = (e) => e.getBoundingClientRect(); const w = document.querySelector('.tlb'); const name = document.querySelector('.tlb-name').offsetWidth; const o = R(document.querySelector('.tlb-in')).left + name;
    const over = (a, b) => a.left < b.right - 1 && a.right > b.left + 1 && a.top < b.bottom - 1 && a.bottom > b.top + 1;
    const rows = [...document.querySelectorAll('.tlb-row')]; const shown = (e) => R(e).width > 0 && getComputedStyle(e).visibility !== 'hidden';
    const xs = []; document.querySelectorAll('.tlb-at').forEach((e) => { xs[+e.dataset.col] = R(e).left - o; });
    const placeAt = (px) => { let k = 0; while (k < xs.length - 2 && xs[k + 1] <= px) k++; return k + (px - xs[k]) / (xs[k + 1] - xs[k]); };
    const isBead = (e) => e.closest('li').classList.contains('is-bead');
    const ball = (e) => { if (isBead(e)) return R(e); const r = R(e.closest('li')); return { left: r.left - 8, right: r.left + 8, top: r.top - 8, bottom: r.top + 8 }; }; // 丸の見た目（16px。まわりの 4px は、押せるだけ。字を収めた丸は、押せる所と同じ大きさ）
    /** 丸の中の字が、丸のふち（2px）の内側に収まっているか：字の四すみで見る */
    const outside = (c) => { const o = R(c); const rad = o.height / 2; const cy = o.top + rad; return [...c.querySelectorAll('.tlb-bead > span')].filter((s) => { const q = R(s); const e = parseFloat(getComputedStyle(s).fontSize) * 0.1; return !q.width || [q.left, q.right].some((px) => [q.top + e, q.bottom - e].some((py) => Math.hypot(Math.max(o.left + rad - px, px - (o.right - rad), 0), py - cy) > rad - 2)); }).map((s) => s.textContent + '（丸からはみ出す）'); };
    const beads = [...document.querySelectorAll('.is-bead > .tlb-card')];
    return {
      u: +w.dataset.zoom, xs, mid: placeAt(w.scrollLeft + (w.clientWidth - name) / 2), left: w.scrollLeft, max: w.scrollWidth - w.clientWidth, page: document.documentElement.scrollWidth <= innerWidth + 1 && Math.abs(visualViewport.scale - 1) < 0.01,
      cols: rows.map((r) => [...r.querySelectorAll('.tlb-card')].map((c) => c.querySelector('.tlb-title').textContent + '@' + c.closest('li').dataset.col).join('/')).join('|'),
      hit: rows.flatMap((r) => { const l = [...[...r.querySelectorAll('.tlb-card')].map((e) => [e.querySelector('.tlb-title').textContent + 'の丸', ball(e)]), ...[...r.querySelectorAll('.tlb-tag, .tlb-gap, .tlb-no, .tlb-add')].filter(shown).map((e) => [e.textContent || '＋', R(e)])]; const marks = [...r.querySelectorAll('.is-bead :is(.tlb-now, .tlb-warn)')].map(R).filter((q) => q.width); const near1 = (e) => shown(e) && marks.some((q) => over(q, R(e))); // 大きな丸の「今」と知らせの印
        return l.filter((a, i) => l.some((b, j) => j !== i && over(a[1], b[1]))).map((a) => a[0].slice(0, 12)).concat([...r.querySelectorAll('.tlb-gap')].filter(near1).map((e) => e.textContent + '（印にかかる）')); }),
      spill: [...document.querySelectorAll('.tlb-tag')].filter(shown).flatMap((c) => [...c.querySelectorAll('.tlb-when, .tlb-title, .tlb-now')].filter((e) => { const a = R(e); const b = R(c); return a.left < b.left - 1 || a.right > b.right + 1 || a.bottom > b.bottom + 1 || e.scrollWidth > e.clientWidth + 1; }).map((e) => e.textContent)).concat([...document.querySelectorAll('.tlb-tag, .tlb-no')].filter(shown).filter((e) => { const a = R(e); const b = R(e.closest('.tlb-lane')); return a.left < b.left - 1 || a.right > b.right + 1; }).map((e) => e.textContent), beads.flatMap(outside), beads.filter((c) => shown(c.querySelector('.tlb-tag'))).map((c) => c.textContent + '（丸の札）')),
      beads: beads.length, high: rows.map((r) => Math.round(R(r).height)).join(),
      tags: [...document.querySelectorAll('.tlb-tag')].filter(shown).length, dots: document.querySelectorAll('.tlb-card').length,
      least: Math.min(...[...document.querySelectorAll('.tlb-when, .tlb-title, .tlb-gap, .tlb-no, .tlb-bead > span')].filter(shown).map((e) => parseFloat(getComputedStyle(e).fontSize))),
      off: [...document.querySelectorAll('.tlb-zoom')].map((b) => b.getAttribute('aria-disabled')).join(), all: document.querySelectorAll('.tlb-zoom')[1].getAttribute('aria-pressed'), std: document.querySelectorAll('.tlb-zoom')[2].getAttribute('aria-pressed'), keep: localStorage.getItem('tsuzuri.timelineZoom'),
    };
  });
  // ── 画面の大きさ ──（開いた最初は、標準の大きさ。「全体」で、端から端まで入る）。ボタンは、0「−」・1「全体」・2「標準」・3「＋」
  const tapZoom = async (i, times = 1) => { await page.evaluate((n) => { const e = document.querySelectorAll('.tlb-zoom')[n]; const r = e.getBoundingClientRect(); const at = document.elementFromPoint((r.left + r.right) / 2, (r.top + r.bottom) / 2); if (!at || !e.contains(at)) e.scrollIntoView({ block: 'center' }); }, i); for (let k = 0; k < times; k++) await page.locator('.tlb-zoom').nth(i)[phone ? 'tap' : 'click']({ force: true }); await page.waitForTimeout(60); return zoom(); }; // 押せない見た目のときも、押してみる
  const frame = () => page.evaluate(() => { const w = document.querySelector('.tlb'); return { u: +w.dataset.zoom, over: w.scrollWidth - w.clientWidth, fits: document.querySelector('.tlb-box').classList.contains('fits'), mini: document.querySelector('.tlb-mini').offsetHeight }; });
  v = await frame(); ok(v.u === 3 && v.over > 100 && !v.fits && v.mini > 0, '開いた最初は、標準の大きさ。入りきらないので、全体の図が出る', v);
  await tapZoom(1); v = await frame(); ok(v.over <= 1 && v.fits && !v.mini, '「全体」を押すと、出来事10件の年表が、端から端まで1つの画面に入る（全体の図は要らないので出さない）', v);
  await tapZoom(1); v = await frame(); ok(v.u === 3 && v.over > 100, '「全体」をもう一度押すと、前の大きさに戻る', v);
  v = await page.evaluate(() => {
    const w = document.querySelector('.tlb'); w.scrollLeft = 0; const n0 = document.querySelector('.tlb-name').getBoundingClientRect().left; w.scrollLeft = 300; const n1 = document.querySelector('.tlb-name').getBoundingClientRect().left;
    const small = [...document.querySelectorAll('.tl-pane button:not(.tlb-card)')].filter((e) => !e.hidden && e.offsetWidth).map((e) => { const r = e.getBoundingClientRect(); return [e.textContent.slice(0, 12), Math.round(r.width), Math.round(r.height)]; }).filter(([, a, c]) => a < 44 || c < 44);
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
  if (phone) ok(/指で横に動かせます。指2本で.+丸か札を押すと、出来事の中身が出ます/.test(await page.locator('.tl-pane > p').last().textContent()), 'スマートフォンでは、表を横に動かせること・指2本で大きさが変わること・押すと中身が出ることを書く');
  // ほかの画面へ行って戻っても、見ていた所から
  await peek('魔王が封じられる'); await page.evaluate(() => { document.querySelector('.tlb').scrollLeft = 200; }); await page.waitForTimeout(120); const at0 = (await mini()).left;
  await page.evaluate(() => Tsuzuri.App.navigate('plot')); await page.waitForTimeout(150);
  await page.evaluate(() => Tsuzuri.App.navigate('lore', { tab: 'timeline' })); await page.waitForSelector('.tlb-card'); await page.waitForTimeout(200);
  v = await page.evaluate(() => ({ left: document.querySelector('.tlb').scrollLeft, tab: document.querySelector('.lore-tab.active').textContent }));
  ok(at0 > 100 && Math.abs(v.left - at0) < 3 && /年表/.test(v.tab), 'ほかの画面から戻っても、横の、見ていた所のまま', { v, at0 });

  v = await panel(); ok(v && v.title === '魔王が封じられる', '中身を出していた出来事も、そのまま', v);

  // ── 線は、ものさし ──
  const ruler = () => page.evaluate(() => {
    const R = (e) => e.getBoundingClientRect(); const o = R(document.querySelector('.tlb-in')).left; const mid = (e) => R(e.closest('li')).left - o;
    return [...document.querySelectorAll('.tlb-row')].map((r) => { const rule = r.querySelector('.tlb-rule'); const at = R(rule).left - o; const xs = (c) => [...(rule.querySelector(c).getAttribute('d') || '').matchAll(/M(-?[\d.]+) /g)].map((m) => +m[1] + at); return { name: r.querySelector('.tlb-name').textContent, on: !rule.hidden, ticks: xs('.tlb-tick:not(.is-mid):not(.is-big)').concat(xs('.tlb-tick.is-mid'), xs('.tlb-tick.is-big')).sort((p, q) => p - q), nos: [...r.querySelectorAll('.tlb-no')].map((e) => [e.textContent, Math.round(R(e).left - o), Math.round(R(e).right - o)]), cuts: (rule.querySelector('.tlb-cut').getAttribute('d') || '').split('M').length - 1, cards: [...r.querySelectorAll('.tlb-card')].map((c) => [c.getAttribute('aria-label'), mid(c)]) }; });
  });
  await page.evaluate(async () => { window.__was = Tsuzuri.App.project.id; const q = Tsuzuri.Store.newProject('ものさし'); q.timelineRows = [{ id: 'a', name: '現代' }, { id: 'b', name: '異世界' }]; [['a', '2010年', '生まれる'], ['a', '2026年', '事故', 's'], ['b', '王国暦297年', '封印'], ['b', '王国暦312年', '転生', 's'], ['b', '王国暦330年', '封印がゆるむ'], ['b', '3日後', '']].forEach(([row, when, title, sync], i) => q.timeline.push({ id: 'm' + i, row, when, title, desc: '', ...(sync ? { sync } : {}) })); await Tsuzuri.Store.saveProject(q); await Tsuzuri.App.openProject(q.id, 'lore'); Tsuzuri.App.navigate('lore', { tab: 'timeline' }); });
  await page.waitForFunction(() => document.querySelectorAll('.tlb-card').length === 6); await page.waitForTimeout(250);
  for (const n of [0, 1]) { // 標準の大きさ（開いた最初）と、「全体」
    if (n) await tapZoom(1); else { await page.evaluate(() => { document.querySelector('.tlb').scrollLeft = 0; }); await page.waitForTimeout(60); }
    v = await ruler(); const at = (t) => v.flatMap((r) => r.cards).find((c) => c[0].includes(t))[1]; const y16 = at('2026年') - at('2010年'); const y15 = at('312年') - at('297年'); const y18 = at('330年') - at('312年'); const d3 = at('3日後') - at('330年'); const one = y16 - y15;
    ok(one > 4 && near2(y15 / 15, one, 0.35) && near2(y16 / 16, one, 0.35) && near2(y18 / 18, one, 0.35), `${n ? '「全体」でも、' : ''}線の長さが、時間の長さ：1年 ${one.toFixed(1)}px・15年 ${y15.toFixed(0)}px・16年 ${y16.toFixed(0)}px・18年 ${y18.toFixed(0)}px`, [one, y15, y16, y18]);
    const wide = await page.evaluate(() => { const c = document.querySelector('.is-bead > .tlb-card'); return c ? c.offsetWidth : 16; }); const slit = d3 - 8 - wide / 2; // 丸と丸の、すき間
    ok(slit >= 1 && slit <= (wide > 16 ? 6 : phone ? 8 : 20) && d3 < y15 / 3 && (n || wide === (phone ? 34 : 38)), `「3日後」の丸は、すぐとなり（丸の幅 ${wide}px・すき間 ${slit.toFixed(0)}px）`, { d3, wide, slit });
    const count = (r, a, b) => v[r].ticks.filter((t) => t > at(a) + 0.5 && t < at(b) - 0.5).length;
    if (!n) ok(count(0, '2010年', '2026年') === 15 && count(1, '297年', '312年') === 14 && /目もり1つ(＝|が、)1年/.test(await page.locator('.tlb-legend').textContent()), '目もりは1年ごと。16年の間には15本、15年の間には14本ある（数えれば、年の数になる）', [count(0, '2010年', '2026年'), count(1, '297年', '312年'), await page.locator('.tlb-legend').textContent()]);
    const no = v.flatMap((r, i) => r.nos.map(([t, l, q]) => [t, l, q, r.cards.some(([, c]) => c + 8 > l && c - 8 < q), v[i].ticks.some((k) => near2(k, l, 1.6) || near2(k, q, 2.8))]));
    ok(no.length >= 2 && no.every((q) => /^\d+年(\d+月)?$/.test(q[0]) && !q[3] && q[4]), '線の上に、年の数が付く。丸にはかからず、目もりのすぐ横にある', no);
    ok(v.every((r) => !r.cuts), '切った所はない', v.map((r) => r.cuts));
  }
  await tapZoom(1); // 前の（標準の）大きさへ
  // 飛びぬけて長い間：途中を切って、しるしを付ける。ほかの間の長さは、そのまま比べられる
  await page.evaluate(async () => { const q = Tsuzuri.App.project; q.timeline.push({ id: 'm9', row: 'b', when: '王国暦1130年', title: '八百年のあと', desc: '' }); Tsuzuri.App.navigate('plot'); }); await page.waitForTimeout(100); await page.evaluate(() => Tsuzuri.App.navigate('lore', { tab: 'timeline' })); await page.waitForFunction(() => document.querySelectorAll('.tlb-card').length === 7); await page.waitForTimeout(250);
  v = await ruler(); { const at = (t) => v.flatMap((r) => r.cards).find((c) => c[0].includes(t))[1]; const y16 = at('2026年') - at('2010年'); const y15 = at('312年') - at('297年'); const y800 = at('1130年') - at('3日後'); const legend = await page.locator('.tlb-legend').textContent();
    ok(v[1].cuts === 2 && y800 > y16 && y800 < y16 * 2.2 && near2(y15 / 15, y16 - y15, 0.4) && /波の形の所は、長い間を縮めてあります/.test(legend), '800年の間は、途中を切って、波の形のしるしを付ける（わけも書く）。15年と16年の長さは、そのまま比べられる', { cuts: v[1].cuts, y800, y16, y15, legend }); }
  await page.evaluate(async () => { await Tsuzuri.App.openProject(window.__was, 'lore'); Tsuzuri.App.navigate('lore', { tab: 'timeline' }); }); await page.waitForFunction(() => document.querySelectorAll('.tlb-card').length === 10); await page.waitForTimeout(250);

  // ── 大きさを変える ──（ボタンで・指2本で・Ctrl＋ホイールで・キーで。どの大きさでも、出来事と並びは変わらない）
  ok(await page.evaluate(() => !document.querySelector('.tlb-box').classList.contains('none') && document.querySelector('.tlb-zooms').offsetWidth > 0), '出来事があるときは、大きさのボタンが見える');
  const fine = (z, was) => z.cols === was.cols && z.high === was.high && !z.hit.length && !z.spill.length && z.page && z.least >= 10;
  const z9 = await zoom();
  v = await page.evaluate(() => { const g = document.querySelector('.tlb-zooms'); return { group: [g.getAttribute('role'), g.getAttribute('aria-label')], names: [...g.querySelectorAll('button')].map((b) => b.getAttribute('aria-label')), small: [...g.querySelectorAll('button')].map((b) => b.getBoundingClientRect()).filter((r) => r.width < 44 || r.height < 44).length }; });
  ok(v.group.join() === 'group,年表の大きさ' && v.names.join() === '年表を小さくする,全体が入る大きさにする,標準の大きさにする,年表を大きくする' && (!phone || !v.small) && z9.u === 3 && z9.off === 'false,,,false' && z9.all === 'false' && z9.std === 'true' && fine(z9, z9), '表の上に「−」「全体」「標準」「＋」がある。はじめは「標準」で、そこから「−」も「＋」も押せる。字は重ならない・はみ出さない', { v, z9 });
  const z0 = await tapZoom(1); ok(z0.u === 1 && z0.max <= 1 && fine(z0, z9) && z0.off === 'true,,,false' && z0.all === 'true' && z0.std === 'false', '「全体」で、端から端までが1つの画面に入る（「−」は、もう押せない）', z0);
  /** 中身を出している出来事が、表の見えている幅の、どこにあるか（左の端が 0、右の端が 1。見えていなければ、範囲の外） */
  const openAt = () => page.evaluate(() => { const w = document.querySelector('.tlb').getBoundingClientRect(); const n = document.querySelector('.tlb-name').getBoundingClientRect(); const c = document.querySelector('.tlb-card[aria-expanded=true]'); return c ? (c.closest('li').getBoundingClientRect().left - n.right) / (w.right - n.right) : -1; });
  const close = async () => { if (await panel()) { await page.locator('.tlb-panel-btns .btn').last()[phone ? 'tap' : 'click'](); await page.waitForTimeout(40); } }; // 中身を閉じると、大きさは、まん中を動かさずに変わる
  { await peek('交通事故にあう'); const seen = []; for (const n of [3, 3, 3, 3, 3, 3, 3, 3, 3, 2, 3, 0, 0]) { const q = await tapZoom(n); seen.push([q.u, await openAt(), q.left, q.max]); }
    ok(seen.every(([, p, l, m]) => (p > 0.05 && p < 0.95) || l <= 1 || l >= m - 1) && seen.every(([, p]) => p > -0.02 && p < 1.02) && Math.max(...seen.map((q) => q[0])) > 6, 'ボタンで大きさを変えても、中身を出している出来事は、画面から出ていかない', seen); }
  await tapZoom(1); await close(); z0.mid = (await zoom()).mid;
  let z = await tapZoom(3); ok(near2(z.u, 1.25, 0.01) && near2(z.mid, z0.mid, 0.06) && fine(z, z0) && z.off === 'false,,,false' && z.all === 'false' && z.std === 'false', '「＋」で大きくなる。まん中に見ていた時期は、そのまま', { z, z0 });
  let std = null; for (let i = 0; i < 14 && !/true$/.test(z.off); i++) { const m = z.mid; z = await tapZoom(3); if (z.std === 'true') std = z; ok(near2(z.mid, m, 0.06) && fine(z, z0), `大きくする途中（${z.u}倍・札 ${z.tags}＋字の入った丸 ${z.beads}/${z.dots}）でも、出来事の数も並びも同じ。字は重ならない・はみ出さない・10px 以上`, z); }
  ok(std && std.u === 3, '「＋」で大きくしていくと、途中で、ちょうど標準の大きさを通る（「標準」が押した形になる）', std);
  ok(z.off === 'false,,,true' && z.u === 12 && z.std === 'false' && z.tags + z.beads >= z0.tags + z0.beads && z.max > std.max * 2, '標準より、もっと大きくできる（標準の4倍まで。いちばん大きくしたら、「＋」はもう押せない。大きくすると、札か字の出る出来事は、減らない）', [z, z0.tags]);
  const stop = z.left; z = await tapZoom(3); ok(z.u === 12 && near2(z.left, stop, 2), 'それ以上押しても、何も変わらない', z);
  std = null; for (let i = 0; i < 8 && !std; i++) { z = await tapZoom(0); if (z.std === 'true') std = z; } ok(std && std.u === 3 && fine(std, z0), '「−」で小さくしていくときも、ちょうど標準の大きさを通る', z);
  z = await tapZoom(3, 2); const u1 = z.u; z = await tapZoom(2); ok(u1 > 4 && z.u === 3 && z.std === 'true' && fine(z, z0), '「標準」を押すと、いつでも、標準の大きさに戻る', [u1, z]);
  z = await tapZoom(0, 2); ok(near2(z.u, 3 / 1.5625, 0.01) && z.std === 'false' && fine(z, z0), '標準から、「−」で小さくなる', z);
  const u2 = z.u; z = await tapZoom(1); ok(z.max <= 1 && z.u === 1 && fine(z, z0) && z.keep === null, '「全体」で、また端から端までが入る（大きさは、端末に書き残さない）', z);
  z = await tapZoom(1); ok(near2(z.u, u2, 0.001) && fine(z, z0) && z.all === 'false', '「全体」をもう一度押すと、その前の大きさに戻る', [u2, z]); await tapZoom(1);
  await page.evaluate(() => { document.querySelector('.tlb').scrollLeft = 300; }); await page.waitForTimeout(60);
  z = await tapZoom(3, 3); await page.evaluate(() => { const w = document.querySelector('.tlb'); w.scrollLeft = (w.scrollWidth - w.clientWidth) / 2; }); await page.waitForTimeout(60); const u3 = z.u;
  if (phone) {
    const cdp = await ctx.newCDPSession(page); const wb = await page.locator('.tlb').boundingBox(); const y = wb.y + 90; const nameW = await page.evaluate(() => document.querySelector('.tlb-name').offsetWidth);
    const touch = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([px, py], id) => ({ x: px, y: py, id })) });
    const timeUnder = async (px) => { const q = await zoom(); const at = q.left + px - wb.x - nameW; let k = 0; while (k < q.xs.length - 2 && q.xs[k + 1] <= at) k++; return k + (at - q.xs[k]) / (q.xs[k + 1] - q.xs[k]); };
    const pinch = async (cx, from, to) => { await touch('touchStart', [[cx - from / 2, y]]); await touch('touchStart', [[cx - from / 2, y], [cx + from / 2, y]]); for (let i = 1; i <= 8; i++) { const d = from + ((to - from) * i) / 8; await touch('touchMove', [[cx - d / 2, y], [cx + d / 2, y]]); await page.waitForTimeout(17); } await touch('touchEnd', []); await page.waitForTimeout(110); };
    const t0 = await timeUnder(200); await pinch(200, 80, 112); z = await zoom();
    ok(near2(z.u, u3 * 1.4, 0.06) && near2(await timeUnder(200), t0, 0.06) && fine(z, z0), '指2本で広げると、大きくなる。指の間にあった時期は、指の間のまま（画面そのものは、拡大しない）', { z, t0, t1: await timeUnder(200) });
    await pinch(200, 200, 110); z = await zoom(); ok(near2(z.u, u3 * 1.4 * 0.55, 0.06) && fine(z, z0), '指2本で縮めると、小さくなる', z);
    const was = z; await touch('touchStart', [[300, y]]); for (let i = 1; i <= 10; i++) { await touch('touchMove', [[300 - i * 14, y]]); await page.waitForTimeout(16); } await touch('touchEnd', []); await page.waitForTimeout(500); z = await zoom();
    ok(z.left > Math.min(was.left + 60, z.max - 2) && z.left > was.left + 20 && z.u === was.u, '1本の指では、横に動くだけ', [was.left, z.left, z.max]);
  } else {
    const wb = await page.locator('.tlb').boundingBox(); await page.mouse.move(wb.x + 400, wb.y + 90);
    await page.mouse.wheel(0, 100); await page.waitForTimeout(80); z = await zoom(); ok(z.u === u3, 'ホイールだけでは、大きさは変わらない', z);
    await page.keyboard.down('Control'); await page.mouse.wheel(0, -30); await page.waitForTimeout(60); const up = await zoom(); await page.mouse.wheel(0, 60); await page.mouse.wheel(0, 60); await page.waitForTimeout(380); await page.keyboard.up('Control'); z = await zoom();
    ok(up.u > u3 * 1.1 && z.u < u3 && z.page && await page.evaluate(() => devicePixelRatio) === 1 && fine(z, z0), 'Ctrl を押しながらホイールを回すと、大きさが変わる（画面そのものの大きさは変わらない）', [u3, up.u, z.u]);
    await page.focus('.tlb'); await page.keyboard.press('+'); const a1 = await zoom(); await page.keyboard.press('-'); await page.keyboard.press('-'); const a2 = await zoom(); await page.keyboard.press('0'); const a3 = await zoom();
    ok(near2(a1.u, z.u * 1.25, 0.01) && near2(a2.u, Math.max(1, z.u / 1.25), 0.01) && a3.u === 3, '表を選んでいるときは、＋ − 0 のキーでも変えられる（0 で、標準の大きさ）', [z.u, a1.u, a2.u, a3.u]);
    await tapZoom(0, 2); await page.evaluate(() => { document.querySelector('.tlb').scrollLeft = 150; }); await page.waitForTimeout(60); z = await zoom();
  }
  // 決めた大きさは、アプリを開いている間は残る
  await page.evaluate(() => Tsuzuri.App.navigate('plot')); await page.waitForTimeout(120); await page.evaluate(() => Tsuzuri.App.navigate('lore', { tab: 'timeline' })); await page.waitForSelector('.tlb-card'); await page.waitForTimeout(200);
  v = await zoom(); ok(v.u > 1.1 && near2(v.u, z.u, 0.01) && near2(v.left, z.left, 4), 'ほかの画面から戻っても、決めた大きさのまま・見ていた所のまま', { v, z });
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
  const looks = () => page.evaluate(() => [...document.querySelectorAll('.tlb-row')].map((r) => [r.querySelector('.tlb-name').textContent, r.className.match(/tone-(\w+)/)[1], !!r.querySelector('.tlb-name svg'), getComputedStyle(r.querySelector('.tlb-track'), '::before').backgroundColor]));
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
  // どの画面の色でも、段の名前・時期・年の数・「同じ時期」・「物語の今」・中身が読める（4.5:1 以上）
  await peek('王都の工房に弟子入り');
  v = await page.evaluate(() => {
    const cv = document.createElement('canvas').getContext('2d', { willReadFrequently: true }); const root = document.documentElement; const was = root.dataset.theme; const bad = [];
    const over = (css, under) => { cv.clearRect(0, 0, 1, 1); cv.fillStyle = css; cv.fillRect(0, 0, 1, 1); const [r, g, b, a] = cv.getImageData(0, 0, 1, 1).data; const k = a / 255; return [r, g, b].map((c, i) => c * k + under[i] * (1 - k)); };
    const ground = (e) => { const chain = []; for (let n = e; n; n = n.parentElement) chain.unshift(getComputedStyle(n).backgroundColor); return chain.reduce((c, css) => over(css, c), [255, 255, 255]); };
    const lum = (c) => { const [r, g, b] = c.map((x) => { x /= 255; return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
    const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
    let n = 0; const check = (th, e, g) => { n++; const r = ratio(over(getComputedStyle(e).color, g), g); if (r < 4.5) bad.push([th, e.className || e.tagName, e.textContent.slice(0, 8), +r.toFixed(2)]); };
    ['light', 'sepia', 'dark'].forEach((th) => { root.dataset.theme = th; document.querySelectorAll('.is-bead .tlb-bead > span').forEach((e) => { const c = e.closest('.tlb-card'); check(th, e, over(getComputedStyle(c, '::before').backgroundColor, ground(c))); }); document.querySelectorAll('.tlb-name, .tlb-when, .tlb-now, .tlb-title, .tlb-gap, .tlb-band b, .tlb-no, .tlb-legend, .tlb-tip > span, .tlb-tip > .btn, .tlb-ends > span, .tlb-zoom:not([aria-disabled=true]), .tlb-panel-row, .tlb-panel-when, .tlb-panel-title, .tlb-panel-desc, .tlb-fact > span, .tlb-mate, .tlb-panel .tl-ages').forEach((e) => { if (e.textContent) check(th, e, ground(e)); }); });
    if (was) root.dataset.theme = was; else delete root.dataset.theme;
    return { n, bad };
  });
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
  await press('.tlb-pace'); await page.waitForTimeout(80); v = await glass(); ok(v.shown && v.open === 'true' && v.tip === '「現代の日本」の1日 ＝ この段の1年' && v.inside && v.front && !v.cut && v.page, '砂時計を押すと、となりに「1日 ＝ 1年」が出る（画面からはみ出さない・ほかの物に隠れない）', v);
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
  ok(await page.evaluate(() => { const p = Tsuzuri.App.project; const tone = Tsuzuri.Timeline.tones(p.timelineRows); return [...document.querySelectorAll('.tl-item')].every((e, i) => e.classList.contains('tone-' + tone[p.timelineRows.findIndex((r) => r.id === p.timeline[i].row)]) && getComputedStyle(e.querySelector('.tl-dot')).backgroundColor === getComputedStyle(e.querySelector('.tl-fields')).borderLeftColor); }), '一覧でも、どの段の出来事かが色で分かる');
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
  ok(await snap() === s0 && JSON.stringify((await board()).rows) === b0, '保存して開き直しても、段・同じ時期・並びが同じ'); v = await frame(); ok(v.u === 3, 'アプリを開き直すと、また、標準の大きさで始まる', v);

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

  // ── 最初の画面で、分かること ──（「全体」にした年表。スマートフォンでは、横にも縦にも動かさずに）
  await page.keyboard.press('Escape'); await page.waitForSelector('.modal', { state: 'detached' });
  await page.evaluate(async () => {
    const q = Tsuzuri.Store.newProject('はじめて見る年表'); q.timelineRows = [{ id: 'a', name: '現代' }, { id: 'b', name: '異世界' }];
    [['b', '王国暦297年', '魔王が封じられる'], ['a', '2010年', '佐藤蓮、生まれる'], ['a', '2026年4月', '交通事故にあう', 's'], ['b', '王国暦312年 春', '写本師の家に生まれ変わる', 's'], ['a', '2030年', '友人たちが墓参りをする'], ['b', '王国暦327年 秋', '王都の写本工房に弟子入り']].forEach(([row, when, title, sync], i) => q.timeline.push({ id: 'f' + i, when, title, desc: '', row, ...(sync ? { sync } : {}) }));
    await Tsuzuri.Store.saveProject(q); await Tsuzuri.App.openProject(q.id, 'lore'); Tsuzuri.App.navigate('lore', { tab: 'timeline' });
  });
  await page.waitForFunction(() => document.querySelectorAll('.tlb-card').length === 6); await page.waitForTimeout(250);
  v = Object.assign(await frame(), await page.evaluate(() => { const R = (e) => e.getBoundingClientRect(); const o = R(document.querySelector('.tlb-card[aria-expanded=true] .tlb-tag')); const w = R(document.querySelector('.tlb')); return { left: document.querySelector('.tlb').scrollLeft, seen: o.left >= R(document.querySelector('.tlb-name')).right && o.right <= w.right }; }));
  ok(v.u === 3 && v.over > 50 && v.left === 0 && v.seen, 'ほかの作品を開いても、標準の大きさで始まる。「物語の今」がなければ、いちばん前の出来事が見えている', v);
  await tapZoom(1);
  v = await page.evaluate(() => {
    const R = (e) => e.getBoundingClientRect(); const band = R(document.querySelector('.tlb-band')); const w = R(document.querySelector('.tlb')); const name = R(document.querySelector('.tlb-name'));
    const nav = [...document.querySelectorAll('nav')].map(R).filter((r) => r.top > innerHeight / 2 && r.width > innerWidth / 2)[0]; const floor = nav ? nav.top : innerHeight;
    const same = [...document.querySelectorAll('li.is-same .tlb-card')].map(R); const x = (t) => R([...document.querySelectorAll('.tlb-card')].find((c) => c.getAttribute('aria-label').startsWith(t)).closest('li')).left;
    return { y16: x('2026年') - x('2010年'), y15: x('王国暦312年') - x('王国暦297年'), tags: document.querySelectorAll('.tlb-tag:not(.off)').length, chips: [...document.querySelectorAll('.tlb-gap:not([hidden])')].map((e) => e.textContent), panel: document.querySelector('.tlb-panel-title').textContent, bar: R(document.querySelector('.tlb-edit')).bottom <= floor, over: document.querySelector('.tlb').scrollWidth - document.querySelector('.tlb').clientWidth, band: [band.left >= name.right, band.right <= w.right + 1, band.top >= 0, band.bottom <= floor + 14], cards: same.length === 2 && same.every((r) => r.bottom <= floor && r.left > band.left && r.right < band.right), scroll: document.querySelector('.lore-detail').scrollTop + scrollY, area: [Math.round(band.width), Math.round(band.height)], names: [...document.querySelectorAll('.tlb-name')].every((e) => R(e).top < floor - 60) };
  });
  ok(v.band.every(Boolean) && v.cards && v.names && !v.scroll && v.area[1] > 200 && v.over <= 1 && v.tags === 6, '「全体」を押すと、2つの段の出来事が全部（札も6枚とも）と、「同じ時期」の帯が見える', v);
  ok(v.y16 > v.y15 + 4 && v.y16 < v.y15 * 1.2 && v.chips.includes('16年後') && v.chips.includes('15年後'), `「16年後」の線は、「15年後」の線より、1年分だけ長い（${v.y16.toFixed(0)}px と ${v.y15.toFixed(0)}px）`, v);
  ok(v.panel === '佐藤蓮、生まれる' && v.bar, '「物語の今」が決まっていないときは、いちばん前の出来事の中身が出ている', v);

  // ── 短い間・動かない札・最初から正しい表示 ──
  await page.evaluate(async () => {
    const q = Tsuzuri.Store.newProject('一日が一年の世界'); q.timelineRows = [{ id: 'a', name: '現代' }, { id: 'b', name: '異世界', pace: { base: 1, baseUnit: 'd', own: 1, ownUnit: 'y' } }];
    [['a', '2011年4月', '小学校に入る'], ['b', '王国暦305年', '王女が生まれる'], ['a', '2026年7月20日', '図書室で光に包まれる', 's1'], ['b', '王国暦312年', '王都の広場で目をさます', 's1'], ['a', '2026年7月23日', '家族の捜索がはじまる'], ['b', '王国暦315年', '騎士見習いになる'], ['b', '王国暦319年', '王女と出会う'], ['a', '2026年7月30日', '図書室に帰ってくる', 's2'], ['b', '王国暦322年', '元の世界への扉が開く', 's2'], ['a', 'その三日後', '日記を書きはじめる']].forEach(([row, when, title, sync], i) => q.timeline.push({ id: 'd' + i, row, when, title, desc: '', ...(sync ? { sync } : {}) }));
    await Tsuzuri.Store.saveProject(q); await Tsuzuri.App.openProject(q.id, 'lore'); Tsuzuri.App.navigate('lore', { tab: 'timeline' });
  });
  await page.waitForFunction(() => document.querySelectorAll('.tlb-card').length === 10); await page.waitForTimeout(300);
  /** いま見えている表の、字と場所の全部（表の中の場所で。比べるため） */
  const picture = async () => { if (!phone) await page.mouse.move(3, 3); await page.waitForTimeout(40); return page.evaluate(async () => {
    const w = document.querySelector('.tlb'); const keep = w.scrollLeft; w.scrollLeft = 0; for (let i = 0; i < 3; i++) await new Promise((r) => requestAnimationFrame(r)); // 段の名前は、横に動かすと左に残るので、いちばん左で比べる（目もりの数は、見えている所のまわりだけを描くので、描き直すのを待つ）
    const o = document.querySelector('.tlb-in').getBoundingClientRect(); const at = (e) => { const r = e.getBoundingClientRect(); return [r.left - o.left, r.top - o.top, r.width, r.height].map(Math.round).join(); };
    const all = [...document.querySelectorAll('.tlb-row, .tlb-name, .tlb-at, .tlb-card, .is-bead .tlb-bead, .tlb-tag, .tlb-hop, .tlb-gap, .tlb-pace, .tlb-band, .tlb-rule, .tlb-no, .tlb-more, .tlb-mini-dot, .tlb-mini-band')].filter((e) => !e.closest('[hidden]')).map((e) => [e.className, e.closest('.tlb-mini') ? '' : at(e), e.matches('.tlb-row') ? '' : e.textContent, getComputedStyle(e).backgroundColor].join('|'));
    [...document.querySelectorAll('.tlb-ink path, .tlb-stem')].forEach((e) => all.push(e.getAttribute('class') + '|' + e.getAttribute('d'))); all.push(document.querySelector('.tlb-legend').textContent);
    w.scrollLeft = keep; return all;
  }); };
  let first; let again;
  const differ = (p, q) => (p.length !== q.length ? [p.length, q.length] : p.map((s, i) => (s === q[i] ? null : [s, q[i]])).filter(Boolean).slice(0, 3));
  b = await board(); { const len = (p, q) => x(b, q) - x(b, p); v = { d3: len('図書室で光に包まれる', '家族の捜索がはじまる'), d7: len('家族の捜索がはじまる', '図書室に帰ってくる'), y15: len('小学校に入る', '図書室で光に包まれる'), last: len('図書室に帰ってくる', '日記を書きはじめる'), own3: len('王都の広場で目をさます', '騎士見習いになる'), chips: b.rows.map((r) => r.gaps) }; }
  const beadList = () => page.evaluate(() => [...document.querySelectorAll('.is-bead')].map((e) => { const c = e.querySelector('.tlb-card'); const r = c.getBoundingClientRect(); const s = [...c.querySelectorAll('.tlb-bead > span')]; return { t: c.querySelector('.tlb-title').textContent, say: s.map((x) => x.textContent).join('｜'), w: Math.round(r.width), h: Math.round(r.height), fs: Math.min(...s.map((x) => parseFloat(getComputedStyle(x).fontSize))), hop: !!e.previousElementSibling.matches('.tlb-hop[hidden]'), tag: c.querySelector('.tlb-tag').classList.contains('off'), sr: c.getAttribute('aria-label') }; }));
  const beads0 = await beadList(); const ballW = phone ? 34 : 38;
  ok(beads0.map((o) => o.t + '：' + o.say).join() === '家族の捜索がはじまる：3日｜後,図書室に帰ってくる：7日｜後,日記を書きはじめる：三日｜後' && beads0.every((o) => o.h === ballW && o.w >= ballW && o.w <= ballW * 1.3 && o.fs >= 10.5 && o.hop && o.tag), `「3日後」「7日後」「三日後」は、小さめの丸（${ballW}px。前は ${phone ? 40 : 44}px）の中に、10.5px 以上の字で収めて書く（矢印と札は出さない）`, beads0);
  ok(/2026年7月23日。家族の捜索がはじまる。.*前の出来事から3日後/.test(beads0[0].sr), '読み上げには、時期・題・前の出来事からの間を、全部出す', beads0[0].sr);
  ok(v.last >= 8 + ballW / 2 && v.last <= 8 + ballW / 2 + 40 && v.d3 >= 8 + ballW / 2 && v.d7 >= v.d3 && v.y15 > (v.d3 + v.d7) * 3, '「三日後」の丸は、すぐとなり。「15年3か月後」は、ずっと長い', v);
  ok(v.own3 === v.d3, '時間の進み方が違う段でも、同じ時（現代の3日後＝異世界の3年後）は、縦に同じ所', v);
  first = await zoom(); await tapZoom(1); v = await zoom(); for (const z of [first, v]) ok(z.least >= 10 && !z.hit.length && !z.spill.length, `丸が近くに集まっている所でも、字が重ならない・はみ出さない（${z.u}倍。字を収めた丸 ${z.beads}・札 ${z.tags}。入りきらない札は、丸だけにする）`, z);
  // 「3日後」の丸を押すと、中身が出る（札は出さない）。もう一度押すと、閉じる
  await tapZoom(1); for (const o of beads0) { await peek(o.t); if (!phone) await page.mouse.move(3, 3); await page.waitForTimeout(60); const q = await panel(); const z = await zoom(); ok(q && q.title === o.t && q.open.join() === o.t && !z.hit.length && !z.spill.length, `「${o.say.replace('｜', '')}」の丸を押すと、中身（${o.t}）が出る。字は、丸に収まったまま`, [q, z.hit, z.spill]); }
  v = await panel(); ok(/その三日後|前の出来事から三日後|三日後/.test(v.when), '中身には、時期も出る', v);
  await tapZoom(1);
  // 札が隠れている丸も、押せば中身が出て、札も出る
  v = await page.evaluate(() => { const c = [...document.querySelectorAll('.tlb-card')].find((e) => e.querySelector('.tlb-tag.off') && !e.closest('.is-bead')); return c && c.querySelector('.tlb-title').textContent; });
  if (v) { const t = v; await press1(t); v = await panel(); ok(v && v.title === t && await page.evaluate(() => !document.querySelector('.tlb-card[aria-expanded=true] .tlb-tag.off')), `札が隠れている丸（${t}）も、押すと、中身と札が出る`, v); const z2 = await zoom(); ok(!z2.hit.length && !z2.spill.length, 'そのときも、字は重ならない', z2); await page.evaluate(() => { document.querySelector('.tlb').scrollLeft = 0; Tsuzuri.App.navigate('plot'); }); await page.waitForTimeout(80); await page.evaluate(() => { Tsuzuri.App.navigate('lore', { tab: 'timeline' }); }); await page.waitForSelector('.tlb-card'); await page.waitForTimeout(200); } else ok(false, '札が隠れている丸がない（この年表では、あるはず）');
  await tapZoom(2); await peek('小学校に入る'); first = await picture(); // 標準の（開いた最初の）大きさで比べる
  // 「3日後」などの札は、横に動かしても、矢印のまん中に置いたまま
  v = await page.evaluate(async () => {
    const w = document.querySelector('.tlb'); const gaps = [...w.querySelectorAll('.tlb-gap')]; const out = []; const keep = w.scrollLeft;
    const mid = (e) => { const r = e.getBoundingClientRect(); return r.left + r.width / 2; }; const off = (g) => mid(g) - mid(g.closest('.tlb-hop')); const seen = gaps.filter((g) => !g.hidden); const at0 = seen.map(off);
    seen.forEach((g, i) => { if (Math.abs(at0[i]) > 15) out.push(['まん中から遠い', g.textContent, at0[i]]); });
    for (const px of [0, 37, 90, 171, 260, 1e5]) { w.scrollLeft = px; await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))); seen.forEach((g, i) => { if (Math.abs(off(g) - at0[i]) > 0.6) out.push([px, g.textContent, off(g)]); }); }
    w.scrollLeft = keep; return { n: gaps.length, out };
  });
  ok(v.n >= 6 && !v.out.length, '横に動かしても、「3日後」などの札は、矢印のまん中から動かない', v);
  await tapZoom(0, 5); const less = await picture(); await tapZoom(2); again = await picture(); ok(differ(first, less).length > 0 && !differ(first, again).length, '小さくして、「標準」で戻した表も、もとと同じ', differ(first, again));
  await tapZoom(3, 4); const more = await picture(); await tapZoom(2); again = await picture(); ok(differ(first, more).length > 0 && !differ(first, again).length, '大きくして、「標準」で戻した表も、もとと同じ', differ(first, again));
  // 開いた最初から正しい：時間の進み方や大きさを変えて戻しても、まったく同じ表になる
  const setPace = async (label) => { await pressText('.tl-headbtns .btn', '時間の進み方'); await page.waitForSelector('.tl-pace'); await page.waitForTimeout(60); await page.locator('.tl-pace .chip', { hasText: label }).first().click(); await page.waitForTimeout(30); await pressText('.modal-footer .btn', '保存'); await closed(); await page.waitForTimeout(80); };
  await setPace('と同じ速さ'); const other = await picture(); await setPace('ちがう速さ'); again = await picture();
  ok(differ(first, other).length > 0 && !differ(first, again).length, '開いた最初の表は、時間の進み方を変えて戻したあとの表と、まったく同じ', differ(first, again));
  await tapZoom(1); await tapZoom(1); await page.waitForTimeout(80); again = await picture();
  ok(!differ(first, again).length, '「全体」から戻したあとの表とも、まったく同じ', differ(first, again));
  await page.evaluate(() => { Tsuzuri.App.navigate('plot'); }); await page.waitForTimeout(100); await page.evaluate(() => Tsuzuri.App.navigate('lore', { tab: 'timeline' })); await page.waitForSelector('.tlb-card'); await page.waitForTimeout(200); again = await picture();
  ok(!differ(first, again).length, 'ほかの画面から戻ったときの表とも、まったく同じ', differ(first, again));

  // ── いろいろな言葉の、字を収めた丸 ──（続けて並ぶ・「物語の今」・「同じ時期」・順番の知らせ・長い言葉）
  await page.evaluate(async () => {
    const q = Tsuzuri.Store.newProject('すぐあとの出来事'); q.timelineRows = [{ id: 'a', name: '現代' }, { id: 'b', name: '異世界' }];
    [['a', '2010年', '佐藤蓮、生まれる'], ['a', '2026年4月8日', '交通事故にあう', 's'], ['a', '2026年4月11日', '葬儀'], ['a', '翌日', '友人が花を置く'], ['a', '2026年6月', '四十九日'], ['b', '王国暦297年', '魔王が封じられる'], ['b', '王国暦312年 春', '写本師の家に生まれ変わる', 's'], ['b', '3日後', '名前をもらう'], ['b', '10日後', '森の魔女がたずねてくる'], ['b', '1週間後', '魔女が去る'], ['b', '3か月後', '熱を出す'], ['b', 'それから二十四時間ほどあと', '熱が下がる'], ['b', '王国暦327年 秋', '写本工房に弟子入り'], ['b', '三日後', '初めての仕事', '', true], ['b', '数時間後', 'インクをこぼす'], ['b', '王国暦330年', '封印がゆるむ'], ['b', '五日後', '扉が開く', 's2'], ['a', '2041年', '蓮の弟が、古い本を見つける'], ['a', '半年後', '本が光る', 's2'], ['a', '12時間後', '弟が消える']].forEach(([row, when, title, sync, now], i) => q.timeline.push({ id: 'k' + i, row, when, title, desc: '', ...(sync ? { sync } : {}), ...(now ? { now: true } : {}) }));
    await Tsuzuri.Store.saveProject(q); await Tsuzuri.App.openProject(q.id, 'lore'); Tsuzuri.App.navigate('lore', { tab: 'timeline' });
  });
  await page.waitForFunction(() => document.querySelectorAll('.tlb-card').length === 20); await page.waitForTimeout(300);
  v = await beadList(); const words1 = v.map((o) => o.say.replace('｜', '')).join();
  ok(words1 === '3日後,翌日,2か月後,12時間後,3日後,10日後,1週間後,3か月後,二十四時間ほどあと,三日後,数時間後,五日後' && v.every((o) => o.fs >= 10 && o.h === ballW && (o.w <= ballW * 1.4 || /ほど/.test(o.say)) && o.tag), '「翌日」「1週間後」「半年後」のような言葉も、丸の中に収める（長い言葉は、丸を横に伸ばす）', v);
  v = await page.evaluate(() => { const w = document.querySelector('.tlb'); const n = document.querySelector('.tlb-name').getBoundingClientRect(); const o = w.getBoundingClientRect(); const c = document.querySelector('.tlb-card.is-now'); const r = c.getBoundingClientRect(); const b = c.querySelector('.tlb-bead > .tlb-now').getBoundingClientRect(); const s = [...c.querySelectorAll('.tlb-bead > span')].map((e) => e.getBoundingClientRect().top); return { off: Math.round((r.left + r.right) / 2 - (n.right + o.right) / 2), max: w.scrollWidth - w.clientWidth, left: w.scrollLeft, bead: !!c.closest('.is-bead'), badge: [b.width > 0, b.bottom <= Math.min(...s) + 1.5], open: document.querySelector('.tlb-panel-title').textContent }; });
  ok(v.bead && (Math.abs(v.off) <= 2 || v.left >= v.max - 1) && v.open === '初めての仕事' && v.badge.every(Boolean), '開いた最初は、「物語の今」がまん中に見え、中身も出ている。「今」のしるしは、丸の字にかからない', v);
  v = await page.evaluate(() => { const c = [...document.querySelectorAll('.is-bead.is-same .tlb-card')].map((e) => e.querySelector('.tlb-title').textContent); const bands = [...document.querySelectorAll('.tlb-band')].map((e) => e.getBoundingClientRect()); const in1 = [...document.querySelectorAll('.is-same .tlb-card')].every((e) => { const r = e.getBoundingClientRect(); return bands.some((b) => b.left <= r.left - 3 && b.right >= r.right + 3); }); const free = [...document.querySelectorAll('.tlb-at:not(.is-same) .tlb-card')].filter((e) => { const r = e.closest('.is-bead') ? e.getBoundingClientRect() : null; return r && bands.some((b) => r.left < b.right && r.right > b.left); }).map((e) => e.textContent); return { c, in1, free }; });
  ok(v.c.join() === '扉が開く' && v.in1 && !v.free.length, '「同じ時期」の丸に字を収めても、帯の中に入る。ほかの丸は、帯にかからない', v);
  await tapZoom(3, 8); { const bad = []; const seen = []; for (let i = 0; i < 18; i++) { const z = await zoom(); seen.push([z.u, z.beads, z.tags]); if (z.hit.length || z.spill.length || z.least < 10) bad.push([z.u, z.hit, z.spill, z.least]); if (i === 0) v = z.high; if (z.high !== v) bad.push([z.u, z.high, v]); if (z.off.startsWith('true')) break; await tapZoom(0); }
    ok(!bad.length && seen[0][0] === 12 && seen.some((q) => q[0] === 3 && q[1] === 12) && seen[seen.length - 1][1] === 0, 'いちばん大きい所から、いちばん小さい所まで、どの大きさでも、字は丸に収まり、重ならない（小さくすると、ふつうの丸になる）', { bad, seen }); }
  await tapZoom(2);

  // ── 出来事がとても多い年表・長い名前 ──
  const longName = 'とても長い名前の、もう一つの世界で起きたことの、くわしい記録';
  await page.evaluate(async (name) => {
    const q = Tsuzuri.Store.newProject('大きな年表');
    q.timelineRows = ['現代', name, '主人公の一族の歴史', '魔界', '天界', '過去', '敵の国'].map((n, i) => ({ id: 'r' + i, name: n }));
    for (let i = 0; i < 210; i++) q.timeline.push({ id: 't' + i, when: i % 5 ? `王国暦${100 + Math.floor(i / 2)}年` : '', title: '出来事' + i, row: 'r' + ((i * 5) % 7), ...(i % 11 === 0 ? { sync: 's' + Math.floor(i / 22) } : {}) });
    await Tsuzuri.Store.saveProject(q); await Tsuzuri.App.openProject(q.id, 'lore'); Tsuzuri.App.navigate('lore', { tab: 'timeline' });
  }, longName);
  await page.waitForFunction(() => document.querySelectorAll('.tlb-card').length === 210); await page.waitForTimeout(150);
  v = await page.evaluate(() => [...document.querySelectorAll('.tlb-name')].map((b) => { const s = b.querySelector('span'); const o = b.getBoundingClientRect(); const i = s.getBoundingClientRect(); const c = getComputedStyle(s); return { in: i.left >= o.left && i.right <= o.right && i.top >= o.top && i.bottom <= o.bottom, cut: s.scrollWidth > s.clientWidth + 1 || s.scrollHeight > s.clientHeight + 1, fs: parseFloat(c.fontSize), t: s.textContent, say: b.getAttribute('aria-label'), title: b.title }; }));
  ok(v.length === 7 && v.every((x) => x.in && !x.cut && x.fs >= 12), '長い段の名前も、名前の札からはみ出さない・切れない（12px 以上）', v);
  ok(v[1].t === Array.from(longName).slice(0, 23).join('') + '…' && v[1].say === longName && v[1].title.includes(longName) && !v[0].say, '長すぎる名前は「…」で短くし、読み上げと吹き出しには全部出す', v[1]);
  v = await zoom(); ok(v.dots === 210 && !v.hit.length && !v.spill.length && v.tags >= 100, `出来事が210件でも、丸は全部出て、字は重ならない・はみ出さない（札は ${v.tags}枚）`, { ...v, cols: 0, xs: 0 });
  const big = () => page.evaluate(() => { const w = document.querySelector('.tlb'); const m = document.querySelector('.tlb-mini').getBoundingClientRect(); const f = document.querySelector('.tlb-mini-view').getBoundingClientRect(); return { dense: document.querySelector('.tlb-mini').classList.contains('dense'), w: f.width, l: f.left - m.left, r: m.right - f.right, at: w.scrollLeft, max: w.scrollWidth - w.clientWidth, page: document.documentElement.scrollWidth <= innerWidth + 1, x: m.left, y: m.top + m.height / 2, mw: m.width }; });
  await page.evaluate(() => { document.querySelector('.tlb').scrollLeft = 0; }); await page.waitForTimeout(80); v = await big();
  ok(v.dense && v.w >= 16 && Math.abs(v.l) <= 1.5 && v.page, '出来事が多いと、全体の図の点を小さくし、枠はつかめる幅（16px 以上）を残す', v);
  await page.evaluate(() => { document.querySelector('.tlb').scrollLeft = 1e6; }); await page.waitForTimeout(80); v = await big();
  ok(v.at > 0 && Math.abs(v.r) <= 1.5, 'いちばん右まで動かすと、枠も右の端に着く', v);
  await page.mouse.click(v.x + v.mw / 2, v.y); await page.waitForTimeout(80); v = await big();
  ok(near2(v.at / v.max, 0.5, 0.03) && near2((v.l + v.w / 2) / v.mw, 0.5, 0.03), '全体の図の真ん中を押すと、真ん中の時期へ動く', v);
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
    const rows = [...document.querySelectorAll('.tlb-row')]; const box = document.querySelector('.tlb-box'); const cards = [...document.querySelectorAll('.tlb-card')];
    const btn = (sel) => { const e = document.querySelector(sel); if (!e || !e.getClientRects().length) return null; const r = R(e); const at = document.elementFromPoint((r.l + r.r) / 2, (r.t + r.b) / 2); return { w: Math.round(r.w), h: Math.round(r.h), t: r.t, inView: r.t >= roof - 1 && r.b <= floor + 1 && r.l >= 0 && r.r <= innerWidth + 1, hit: !!at && e.contains(at), label: e.getAttribute('aria-label') || e.textContent }; };
    const over = [...document.querySelectorAll('.tlb-tag, .tlb-when, .tlb-title, .tlb-panel')].filter((c) => c.scrollWidth > c.clientWidth + 1).map((c) => c.textContent);
    [...document.querySelectorAll('.is-bead > .tlb-card')].forEach((c) => { const o = R(c); c.querySelectorAll('.tlb-bead > span').forEach((s) => { const q = R(s); if (q.w < 5 || q.l < o.l + 2 || q.r > o.r - 2 || q.t < o.t + 1 || q.b > o.b - 1) over.push(s.textContent + '（丸からはみ出す）'); }); });
    return {
      low: Tsuzuri.Shape.low(), wide: innerWidth > innerHeight, roof, floor, boxTop: R(box).t - roof, scroll: document.querySelector('.view-lore').scrollTop, page: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      rows: rows.map((r) => +seen(r).toFixed(2)), head: +seen(document.querySelector('.tlb-band > b')).toFixed(2), whens: cards.map((c) => [c.querySelector('.tlb-title').textContent, +seen(c.querySelector('.tlb-when')).toFixed(2)]).filter((x) => x[1] < 0.99), rowH: rows.map((r) => Math.round(R(r).h)), over,
      long: (() => { const m = cards.map((c) => R(c.closest('li')).l); return Math.round(Math.max(...m) - Math.min(...m)); })(), bead: [...document.querySelectorAll('.is-bead .tlb-bead')].map((e) => e.textContent).join(), room: document.querySelector('.tlb').clientWidth, tags: cards.filter((c) => !c.querySelector('.tlb-tag.off')).length, titles: cards.map((c) => c.querySelector('.tlb-title').textContent), font: Math.min(...[...document.querySelectorAll('.tlb-when, .tlb-title')].map((e) => parseFloat(getComputedStyle(e).fontSize))),
      panel: (() => { const e = document.querySelector('.tlb-panel'); if (e.hidden) return null; const r = R(e); const t = R(document.querySelector('.tlb')); return { title: e.querySelector('.tlb-panel-title').textContent, side: r.l >= t.r - 1, under: r.t >= t.b - 1, seen: +seen(e.querySelector('.tlb-panel-title')).toFixed(2), when: +seen(e.querySelector('.tlb-panel-when')).toFixed(2) }; })(), edit: btn('.tlb-edit'),
      turn: btn('.tl-turn'), back: btn('.tlb-back'), zooms: [...document.querySelectorAll('.tlb-zoom')].map((e) => [Math.round(R(e).w), Math.round(R(e).h)]),
    };
  });
  const go = async (page, sel) => { await page.locator(sel).first().tap(); await page.waitForTimeout(750); };

  // ── ボタンで横にする ──
  let { ctx, page, errs, phone, turn } = await open(360, 780);
  const upright = await look(page); let v = upright;
  ok(v.turn && v.turn.hit && v.turn.inView && v.turn.h >= 44 && v.turn.label === '横画面で見る' && !v.back, '縦の画面には「横画面」のボタンがあり、押せる（「縦に戻す」は出さない）', [v.turn, v.back]);
  await go(page, '.tl-turn'); v = await look(page);
  ok(v.wide && v.low && phone.locked === 'landscape' && phone.held === 'portrait', '「横画面」を押すと、端末を縦に持ったままでも、横になる', [phone, v.wide, v.low]);
  ok(Math.abs(v.boxTop) <= 2 && v.rows[0] >= 0.99 && v.rows[1] >= 0.97 && v.head >= 0.99 && !v.whens.length, '横になると、上の帯のすぐ下から表が始まり、2つの段の札と「同じ時期」が、全部いちどに見える', v);
  ok(v.long > upright.long * 1.15 && v.tags >= upright.tags, `線が長くなり、見やすくなる（縦 ${upright.long}px・札 ${upright.tags}枚 → 横 ${v.long}px・${v.tags}枚）`, [upright, v]);
  ok(upright.panel.under && v.panel && v.panel.side && v.panel.seen >= 0.99 && v.panel.when >= 0.99 && v.edit.hit && v.edit.h >= 44 && v.panel.title === '王都の写本工房に弟子入り', '押した出来事の中身は、縦のときは表の下、横のときは表の右に出る（はじめは「物語の今」）', [upright.panel, v.panel, v.edit]);
  ok(v.back && v.back.hit && v.back.inView && v.back.h >= 44 && v.back.label === '縦に戻す' && !v.turn, '「縦に戻す」が、表の上に、いつも見えている', [v.back, v.turn]);
  ok(v.titles.join() === upright.titles.join() && !v.over.length && v.font >= 11 && v.page <= 1, '出来事と並びは、縦のときと同じ。字は切れない（11px 以上）', v);
  await page.locator('.tlb-card').nth(1).tap(); await page.waitForTimeout(120); v = await look(page); ok(v.panel.title === '交通事故にあう' && v.panel.seen >= 0.99, '横のまま、丸を押すと、右の中身が入れかわる', v.panel);
  await page.locator('.tlb-edit').tap(); await page.waitForSelector('.tl-dlg');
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
    ok(v.rows[0] >= 0.6 && v.head >= 0.99 && u.rows[0] >= 0.99 && (h < 330 ? u.rows[1] >= 0.45 : !u.whens.length && u.rows[1] >= 0.9) && u.panel && u.panel.side && u.panel.seen >= 0.99 && u.edit.hit && v.page <= 1 && !v.over.length && v.zooms.every(([a, b]) => a >= 44 && b >= 44) && !errs.length, `${w}×${h}：開いてすぐ、上の段と「同じ時期」が見える。表まで送ると、下の段${h < 330 ? 'の線と札の頭' : 'も、全部'}見える。中身は、表の右に出る`, { panel: u.panel, edit: u.edit, open: v.rows, then: u.rows, whens: u.whens, head: v.head, over: v.over, page: v.page, zooms: v.zooms, errs });
    await ctx.close();
  }
  // ── 向きを決められない端末（iPhone など） ──
  ({ ctx, page } = await open(390, 760, { lock: false })); v = await look(page);
  ok(!v.turn && !v.back, '向きを決められない端末には、「横画面」のボタンを出さない', [v.turn, v.back]);
  await ctx.close();
}

(async () => {
  const browser = await chromium.launch();
  if (process.env.E2E_ONLY === 'sideways') { await sideways(browser); await browser.close(); console.log(ng ? `\n${ng} 件失敗` : '\nすべて成功'); process.exit(ng ? 1 : 0); }
  await run(browser, '【PC】', { viewport: { width: 1280, height: 800 } });
  await run(browser, '【スマートフォン】', { ...devices['Galaxy S9+'], viewport: { width: 360, height: 740 } });
  await sideways(browser);
  await browser.close();
  console.log(ng ? `\n${ng} 件失敗` : '\nすべて成功');
  process.exit(ng ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
