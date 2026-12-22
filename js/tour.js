/*
 * 夢筆 — 使い方（体験レッスン）
 * 説明を読むだけでなく、その場で実際に操作してもらいながら、1手順ずつ案内する（「試しにやってみよう」）。
 * 操作できたかはアプリの中の様子（本文・作品のデータ・開いている画面）から見分け、できたら「できました」と知らせて次へ進む。
 * 練習は「練習帳」という練習用の作品の中で行う。自分の作品には手を触れない。
 *
 * 参考にしたもの
 *  - Apple Human Interface Guidelines「Onboarding」：実際に操作すると身につく（Teach through interactivity）。
 *    安全に試せるようにする。短く。とばせるように。あとから「使い方」で見返せるように。
 *  - Apple「Onboarding for games」：1回に1つずつ、短い言葉で。覚えたことを、案内なしで試してもらう（腕だめし）。
 *  - Apple HIG「Offering help」：操作の言い方を機器に合わせる（スマートフォンで「クリック」と書かない）。
 *    説明は、それが指す画面の所の近くに出す。
 */
(function (NS) {
  'use strict';
  const UI = NS.UI;
  const { h, btn, icon } = UI;
  const A = () => NS.App;
  const W = () => NS.Views && NS.Views.write;
  const MAPV = () => NS.Views && NS.Views.map;
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));

  // ───── 画面の要素を探す ─────
  /** 表示されている要素だけを返す（隠れた引き出しの中などは null） */
  const vis = (el) => (el && el.isConnected && el.getClientRects().length ? el : null);
  const q = (sel, root) => vis((root || document).querySelector(sel));
  const qa = (sel, root) => Array.from((root || document).querySelectorAll(sel)).filter((el) => vis(el));
  const byText = (sel, t, root) => qa(sel, root).find((el) => (t instanceof RegExp ? t.test(el.textContent) : el.textContent.includes(t))) || null;
  // 見えているものの中から探す（同じボタンが、隠れている道具の列と、キーボードの上の列の両方にあるとき、見えている方）
  const byTitle = (t, root) => qa(`[title^="${t}"]`, root)[0] || null;
  const click = (el) => { if (el) el.click(); };
  const navItem = (route) => q(`.nav-item[data-route="${route}"]`);
  /** 画面の見えている帯（上端・下端）。スマートフォンのキーボードで狭くなった分と、下の列（画面を切り替える列）を除く */
  const usable = () => {
    const vv = window.visualViewport;
    const top = vv ? vv.offsetTop : 0;
    let bottom = vv ? vv.offsetTop + vv.height : window.innerHeight;
    // 下の列（画面を切り替える列）
    [document.getElementById('sidebar')].forEach((el) => {
      const bar = vis(el);
      if (!bar) return;
      const br = bar.getBoundingClientRect();
      if (br.width >= window.innerWidth * 0.8 && br.top > top + (bottom - top) * 0.6 && br.top < bottom) bottom = br.top;
    });
    return { top, bottom };
  };
  /** 見出しが合うダイアログ（いちばん上に開いているもの） */
  const modalTitled = (re) => Array.from(document.querySelectorAll('.modal-overlay')).reverse()
    .find((o) => { const t = o.querySelector('.modal-header h2'); return !!t && re.test(t.textContent.trim()); }) || null;
  const closeBtnOf = (o) => (o ? q('.modal-header [title="閉じる"]', o) : null);
  async function waitFor(fn, ms) {
    const t0 = Date.now();
    for (;;) {
      let v = null;
      try { v = fn(); } catch (e) { v = null; }
      if (v || Date.now() - t0 > (ms || 2000)) return v || null;
      await wait(60);
    }
  }
  /** 入力欄に文字を入れる（お手本用。アプリの入力の処理をそのまま通す） */
  function setValue(el, v) {
    if (!el) return;
    el.focus({ preventScroll: true });
    el.value = v;
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  }

  // ───── 機器と画面の幅（css の区切りと同じ）に合わせた言い方 ─────
  const mq = (s) => typeof window.matchMedia === 'function' && window.matchMedia(s).matches;
  const navBottom = () => mq('(max-width: 759px)'); // 画面を切り替える列が、いちばん下にある
  const drawers = () => mq('(max-width: 899px)'); // 話の一覧・パネルは引き出し。地図の道具は下の列
  const touch = () => mq('(pointer: coarse)'); // 指で操作する
  const pick = (v, c) => (typeof v === 'function' ? v(c) : v);
  const navWhere = () => (navBottom() ? 'いちばん下の列' : '左の列');
  const whereHelp = () => (navBottom() ? '「設定」の中の「使い方」' : '左の列の「使い方」');
  const ROUTE_LABEL = { home: '作品', write: '執筆', lore: '設定資料', ideas: 'アイデア', plot: 'プロット', map: '地図' };

  // ───── アプリの様子を読む ─────
  const P = () => A().project;
  const ed = () => (A().route === 'write' && W() && W().state ? W().state() : null);
  const text = () => { const s = ed(); return s && s.textarea ? s.textarea.value : ''; };
  const curChapter = () => { const s = ed(); return s ? s.ch : null; };
  const issues = () => { const s = ed(); return (s && s.issues) || []; };
  const panelShown = () => { const s = ed(); return !!s && !s.hidePanel && !!q('.side-panel'); };
  const count = (s, re) => (String(s || '').match(re) || []).length;
  const nonSpace = (s) => String(s || '').replace(/[\s　]/g, '').length;
  const RUBY_RE = /[|｜][^|｜《》\n]+《[^《》\n]+》/g;
  const EMPH_RE = /《《[^《》\n]+》》/g;
  const LINE_RE = /「[^「」\n]+」/g;
  const DEFAULT_CH = /^第[一二三四五六七八九十百千〇]+話$/;
  const entries = (type) => ((P() && P().entries) || []).filter((e) => e.type === type);
  const entry = (id) => (id && P() ? P().entries.find((e) => e.id === id) : null) || null;
  const ageOf = (e) => (e && NS.Consistency && NS.Consistency.parseAgeSetting ? NS.Consistency.parseAgeSetting(e.fields && e.fields.age) : null);
  const kanji = (n) => (NS.Text && NS.Text.toKanjiNumber ? NS.Text.toKanjiNumber(n) : String(n));
  /** 設定資料の欄（見出しで探す）の入力 */
  const fieldInput = (label) => {
    const f = qa('.lore-detail .field').find((x) => { const l = x.querySelector('.field-label'); return !!l && l.textContent.trim().startsWith(label); });
    return f ? q('input, textarea, select', f) : null;
  };
  const findIssue = (re) => issues().find((it) => re.test(it.text || '')) || null;
  const issueMark = (re) => { const it = findIssue(re); return it ? q(`.editor-backdrop mark[data-i="${it.idx}"]`) : null; };
  const curMap = () => { const V = MAPV(); return A().route === 'map' && V && V.current ? V.current() : null; };
  const mapSel = () => { const V = MAPV(); return A().route === 'map' && V && V.selection ? V.selection() : []; };
  const mapCount = () => ((P() && P().maps) || []).length;
  const stampOf = (id) => { const m = curMap(); return m && id ? m.stamps.find((s) => s.id === id) || null : null; };
  /** 地図のうち、下から出る「詳細」の板に隠れていない所（スマートフォン） */
  const mapVisible = (el) => {
    const r = el.getBoundingClientRect();
    const ins = q('.map-layout.sheet-open .map-inspector');
    if (!ins || !drawers()) return r;
    const ir = ins.getBoundingClientRect();
    if (ir.top <= r.top + 40 || ir.top >= r.bottom) return r;
    return { left: r.left, right: r.right, top: r.top, bottom: ir.top, width: r.width, height: ir.top - r.top };
  };
  const placedRect = (stage, id) => {
    const V = MAPV();
    const r = V && V.stampRect && id ? V.stampRect(id) : null;
    if (!r) return null;
    const vr = mapVisible(stage);
    const mx = (r.left + r.right) / 2; const my = (r.top + r.bottom) / 2; // 絵の真ん中
    if (mx < vr.left || mx > vr.right || my < vr.top || my > vr.bottom) return null;
    const half = Math.max(18, r.width / 2, r.height / 2);
    return { left: mx - half, right: mx + half, top: my - half, bottom: my + half, width: half * 2, height: half * 2 };
  };
  const titledCards = () => (((P() && P().plot) || {}).cards || []).filter((c) => (c.title || '').trim()).length;
  const emphCount = () => ((P() && P().chapters) || []).reduce((n, ch) => n + count(ch.body, EMPH_RE), 0);
  const firstChapterItem = () => qa('.chapter-list .chapter-item')[0] || null;

  /** 本文のおしまいに書き足す（お手本用。dialogue は会話の行なので字下げしない） */
  function typeAtEnd(s, dialogue) {
    const V = W();
    if (!ed() || !V.replaceRange) return;
    const t = V.getText();
    const nl = !t || /\n$/.test(t) ? '' : '\n';
    V.replaceRange(t.length, t.length, nl + (dialogue ? '' : '　') + s);
  }
  /** 地図の真ん中あたりを押す（お手本用。道具の処理をそのまま通す） */
  function tapMap() {
    const cv = q('.map-stage .map-canvas');
    if (!cv) return;
    const r = cv.getBoundingClientRect();
    const o = { bubbles: true, cancelable: true, clientX: r.left + r.width * 0.5, clientY: r.top + r.height * 0.42, pointerId: 77, pointerType: 'mouse', isPrimary: true, button: 0, buttons: 1 };
    cv.dispatchEvent(new PointerEvent('pointerdown', o));
    cv.dispatchEvent(new PointerEvent('pointerup', Object.assign({}, o, { buttons: 0 })));
  }

  // ───── 練習帳（練習用の作品） ─────
  const PKEY = 'tsuzuri.practiceId';
  const PTITLE = '練習帳（使い方の練習）';
  const practiceId = () => UI.lsGet(PKEY, null);
  const isPractice = (p) => !!(p && (p.practice || (practiceId() && p.id === practiceId())));
  const inPractice = () => isPractice(P());
  const isSample = (p) => !!(p && (p.sample || /（サンプル）$/.test(p.title || '')));
  /** 練習帳を開く（なければ作る）。自分の作品は保存してから閉じる（App.openProject） */
  async function openPractice(route) {
    const app = A();
    if (isPractice(app.project)) { if (route && app.route !== route) app.navigate(route); return app.project; }
    let p = null;
    const id = practiceId();
    if (id) p = await NS.Store.loadProject(id);
    if (!p) {
      p = NS.Store.newProject(PTITLE);
      p.practice = true;
      await NS.Store.saveProject(p);
    }
    UI.lsSet(PKEY, p.id);
    await app.openProject(p.id, route || 'write');
    return A().project;
  }
  /** 練習帳の中に、練習用の話を用意して開く（練習帳でないときは何もしない） */
  async function practiceChapter(title, body) {
    const p = P();
    if (!isPractice(p)) return null;
    let ch = p.chapters.find((x) => x.title === title);
    if (!ch) { ch = NS.Store.newChapter(title, body); p.chapters.push(ch); } else { ch.body = body; ch.updatedAt = Date.now(); }
    A().touch();
    A().navigate('write', { id: ch.id });
    await waitFor(() => (curChapter() && curChapter().id === ch.id ? 1 : 0), 1500);
    return ch;
  }

  // ───── サンプル作品（見学ツアー用） ─────
  const sampleEntry = (name) => { const p = P(); return p ? (p.entries.find((e) => e.name === name) || p.entries.find((e) => e.name.startsWith(name))) : null; };
  async function ensureSample() {
    const app = A();
    if (isSample(app.project)) return true;
    const list = await NS.Store.listProjects();
    const s = list.find((m) => /（サンプル）$/.test(m.title || ''));
    if (s) { await app.openProject(s.id, 'write'); return true; }
    // サンプルの地図の地形を作るのに少し時間がかかる。先に「用意しています」と出してから作る
    UI.toast('サンプル作品を用意しています…');
    await UI.afterPaint();
    try {
      const p = NS.Sample.create();
      await NS.Store.saveProject(p);
      await app.openProject(p.id, 'write');
    } finally {
      UI.hideToast();
    }
    return true;
  }
  /** 狭い画面で閉じている引き出し（話の一覧・パネル・地図の詳細）を、見学のあいだだけ開く */
  const toggleBy = (t) => () => click(byTitle(t));
  const REVEAL = {
    chapters: { open: toggleBy('話の一覧を表示/隠す'), close: toggleBy('話の一覧を表示/隠す') },
    panel: { open: toggleBy('添削パネルを表示/隠す'), close: toggleBy('添削パネルを表示/隠す') },
    mapSheet: { open: toggleBy('パネルを表示/隠す'), close: toggleBy('パネルを表示/隠す') },
  };

  // ───── レッスンの中身 ─────
  /*
   * 手順（step）の書き方
   *  title, text   … 見出しと説明（関数にすると、機器や練習の様子に合わせて変えられる）
   *  at()          … 指し示す所（輪で囲む）。引き出しが閉じているときは、開くボタンを返す
   *  goal(c)       … 「やってみよう」の手順：これが true になったら、できた
   *  begin(c)      … 始める前の様子を控える（c.〇〇）。c.s はレッスンの中で引き継ぐ所
   *  after(c)      … できたあとに控える（次の手順で使う）
   *  settle        … 文字を打つ手順：打ち終えてから、この時間（ミリ秒）待ってから「できた」にする
   *  demo(c)       … 「お手本」：代わりにやって見せる（練習帳の中だけ）
   *  hint          … しばらくできないときに出す助言
   *  nudge(c)      … 操作が少しずれたとき（ちがう物を選んだ など）に、待たずに出す助言。ずれていなければ null
   *  rect(el, c)   … 輪で囲む範囲（指し示す所の一部だけを囲むとき）
   *  keep(c)       … スマートフォンで、吹き出しで隠さないでほしい所（指し示す所とは別に。このあと押す物など）。なければ null
   *  done          … できたときに添える一言
   *  screen        … この手順を行う画面（ちがう画面にいるときは、戻るボタンを出す）
   *  skipIf(c)     … とばす手順（前の手順をとばした・もうできている など）
   *  ifDone        … 始めた時にもうできていたら、この説明を「読む手順」として出す（なければとばす）
   *  kind: 'info'  … 読んで「次へ」で進む手順
   *  brief         … 文字を打つ手順の、ひとことの説明。スマートフォンでキーボードが出ている間は、吹き出しをこの1行の帯にする（押すと全部が開く）
   */
  const navStep = (route, label, extra) => Object.assign({
    title: `「${label}」を開く`,
    text: () => `${navWhere()}の「${label}」を押しましょう。`,
    at: () => navItem(route),
    goal: () => A().route === route,
    demo: () => A().navigate(route),
  }, extra || {});

  const FIX_TITLE = '練習用の文（添削）';
  const FIX_TEXT = '　頭痛が痛いので、今日は早く帰った。\n　駅で彼女を見れたのは、うれしかった。';

  // 本文を書く・「」・プレビューの手順は、1分の練習（first）と「本文を書いてみよう」（basics）で同じものを使う
  const STEP_WRITE = {
    screen: 'write', title: '本文を書いてみよう',
    text: () => '輪で囲んだ白い紙のところを' + (touch() ? '押して' : 'クリックして') + '、文を1つ書いてみましょう。\n例：空は高く、風は冷たかった。',
    at: () => q('.editor-sheet'),
    begin: (c) => { c.n = nonSpace(text()); },
    goal: (c) => nonSpace(text()) >= c.n + 5,
    settle: 1200,
    brief: '文を1つ書きます（例：空は高く、風は冷たかった。）',
    demo: () => typeAtEnd('空は高く、風は冷たかった。'),
    hint: '文字が入らないときは、白い紙の中を一度押してから書きます。',
    done: '書いたそばから、自動で保存されています。',
  };
  const STEP_LINE = {
    screen: 'write', title: '会話を「」で書く',
    text: '輪で囲んだ「」のボタンを押すと「」が入り、その中に書けます。台詞を1つ書いてみましょう。\n例：「おはよう」',
    at: () => byTitle('鉤括弧'),
    begin: (c) => { c.n = count(text(), LINE_RE); },
    goal: (c) => count(text(), LINE_RE) > c.n,
    settle: 1000,
    brief: '「」を押して、中に台詞を書きます（例：「おはよう」）',
    demo: () => typeAtEnd('「おはよう」', true),
    hint: '言葉を選んでから「」を押すと、その言葉を「」で囲みます。キーボードで「」を打ってもかまいません。',
    done: '『』・……・――も、となりのボタンで入れられます。',
  };
  const STEP_PREVIEW = {
    screen: 'write', title: '読者の見え方で読む',
    text: '本の形のボタン（プレビュー）を押すと、読者に見えるとおりに表示します。押してみましょう。',
    at: () => byTitle('プレビュー（読者の見え方で表示') || byTitle('プレビュー'),
    goal: () => !!q('.pv-overlay'),
    demo: () => click(byTitle('プレビュー（読者の見え方で表示') || byTitle('プレビュー')),
    done: '縦書き・横書きを切り替えたり、ルビの見え方を確かめたりできます。',
  };
  const STEP_PREVIEW_CLOSE = {
    title: 'プレビューを閉じる',
    text: () => '左上の×を押して、書く画面に戻りましょう。' + (touch() ? '' : '（Esc キーでも閉じられます）'),
    skipIf: () => !q('.pv-overlay'),
    at: () => q('.pv-overlay [title^="閉じる"]'),
    goal: () => !document.querySelector('.pv-overlay'),
    demo: () => click(q('.pv-overlay [title^="閉じる"]')),
  };

  const LESSONS = {
    first: {
      title: 'まず1分で書いてみよう', minutes: 1, mode: 'practice',
      desc: '本文を書く・会話の「」・読者の見え方（プレビュー）。いちばん最初の練習です',
      learned: ['本文は、書いたそばから自動で保存される', '「」のボタンで会話を書く', 'プレビューで、読者の見え方を確かめる'],
      setup: async () => { if (A().route !== 'write') { A().navigate('write'); await wait(200); } },
      steps: [STEP_WRITE, STEP_LINE, STEP_PREVIEW, STEP_PREVIEW_CLOSE],
    },
    basics: {
      title: '本文を書いてみよう', minutes: 3, mode: 'practice',
      desc: '本文を書く・会話の「」・ルビ・話を足す／名前を付ける／切り替える・プレビュー',
      learned: ['本文は、書いたそばから自動で保存される', '「」のボタンで会話を書く', 'ルビ（|漢字《かんじ》）を振る', '＋で話を足し、名前を付け、一覧で切り替える', 'プレビューで、読者の見え方を確かめる'],
      setup: async () => { if (A().route !== 'write') { A().navigate('write'); await wait(200); } },
      steps: [
        STEP_WRITE,
        STEP_LINE,
        {
          screen: 'write', title: 'ルビ（ふりがな）を振る',
          text: () => (touch() ? '本文の漢字を長押しして選び' : '本文の漢字をドラッグして選び') + '、輪で囲んだ「ルビ」を押して、読みを入れましょう。',
          at: () => byTitle('ルビを振る'),
          begin: (c) => { c.n = count(text(), RUBY_RE); },
          goal: (c) => count(text(), RUBY_RE) > c.n,
          settle: 800,
          brief: '漢字を選んで「ルビ」を押し、読みを入れます',
          demo: () => typeAtEnd('|夜空《よぞら》を見上げた。'),
          hint: '選ばずに「ルビ」を押しても、出てくる画面で「ルビを振る字」と「読み」を別々に入れられます。本文には |夜空《よぞら》 の形で入ります。',
          done: '傍点（《《強調》》）も、となりの「傍点」で同じように付けられます。',
        },
        {
          screen: 'write', title: '新しい話を足す',
          text: () => (drawers()
            ? '作品は「話」に分けて書きます。本文の上の左はしのボタンで話の一覧を開き、＋（新しい話を追加）を押しましょう。'
            : '作品は「話」に分けて書きます。話の一覧の＋（新しい話を追加）を押しましょう。'),
          at: () => byTitle('新しい話を追加') || byTitle('話の一覧を表示/隠す'),
          begin: (c) => { const p = P(); c.ids = new Set(p ? p.chapters.map((x) => x.id) : []); },
          goal: (c) => !!P() && P().chapters.some((x) => !c.ids.has(x.id)),
          after: (c) => { const n = P().chapters.find((x) => !c.ids.has(x.id)); c.s.newChapter = n ? n.id : null; },
          demo: async () => { if (!byTitle('新しい話を追加')) { click(byTitle('話の一覧を表示/隠す')); await wait(250); } click(byTitle('新しい話を追加')); },
          done: '新しい話が開きました。',
        },
        {
          screen: 'write', title: '話に名前を付ける',
          text: '本文の上の「話のタイトル」の欄を押して、好きな名前に書き換えましょう。\n例：旅立ち',
          at: () => q('.chapter-title-input'),
          begin: (c) => { const ch = curChapter(); c.id = c.s.newChapter || (ch && ch.id); const t = P() && P().chapters.find((x) => x.id === c.id); c.t0 = t ? t.title : ''; },
          goal: (c) => { const t = P() && P().chapters.find((x) => x.id === c.id); return !!t && !!t.title.trim() && t.title !== c.t0 && !DEFAULT_CH.test(t.title.trim()); },
          settle: 1000,
          brief: '話のタイトルを書き換えます（例：旅立ち）',
          demo: () => setValue(q('.chapter-title-input'), '旅立ち'),
          done: '話の名前は、目次や書き出しにも使われます。',
        },
        {
          screen: 'write', title: '話を切り替える',
          text: () => { const p = P(); const t = (p && p.chapters[0] && p.chapters[0].title) || '第一話'; return (drawers() ? '話の一覧を開いて、' : '話の一覧の、') + `いちばん上の「${t}」を押して、最初の話に戻りましょう。`; },
          skipIf: () => !P() || P().chapters.length < 2,
          at: () => firstChapterItem() || byTitle('話の一覧を表示/隠す'),
          begin: (c) => { const ch = curChapter(); c.from = ch && ch.id; },
          goal: (c) => { const ch = curChapter(); return !!ch && ch.id !== c.from; },
          demo: () => A().navigate('write', { id: P().chapters[0].id }),
          done: () => (touch() ? '話の順番は、一覧の話の「…」の「上へ移動」「下へ移動」で変えられます。' : '話の順番は、一覧の中でドラッグして入れ替えられます。'),
        },
        {
          kind: 'info', screen: 'write', title: '保存はいつも自動',
          at: () => q('#save-state'),
          text: 'ここに「保存済み」と出ていれば、保存はすんでいます。作品はこの端末のブラウザの中に保存され、外へは送られません。',
        },
        STEP_PREVIEW,
        STEP_PREVIEW_CLOSE,
      ],
    },

    fix: {
      title: '添削で直してみよう', minutes: 2, mode: 'practice',
      desc: '波線（直す所の印）を見る・直し方の案でそのまま直す・添削パネル',
      learned: ['波線は、直したほうがよさそうな所の印', '波線を押すと、直し方の案が下に出る', '案のボタンで、そのまま直せる', 'パネルの「添削」に、話の指摘がまとめて出る'],
      setup: () => practiceChapter(FIX_TITLE, FIX_TEXT),
      steps: [
        {
          kind: 'info', screen: 'write', title: '波線は直す所の印',
          at: () => q('.editor-sheet'),
          text: '練習用の文を入れた話を開きました。波線は、直したほうがよさそうな所の印です（添削）。',
        },
        {
          screen: 'write', title: '波線を押す',
          text: () => '「頭痛が痛い」の波線のところを' + (touch() ? '押して' : 'クリックして') + 'みましょう。',
          skipIf: () => !findIssue(/頭痛が痛/),
          at: () => issueMark(/頭痛が痛/) || q('.editor-sheet'),
          host: () => q('.editor-sheet'),
          goal: () => { const s = ed(); const it = s && s.issues[s.active]; return !!it && /頭痛/.test(it.text || ''); },
          demo: () => {
            const s = ed(); const it = findIssue(/頭痛が痛/);
            if (!s || !it) return;
            W().focusRange(it.start + 1, it.start + 1);
            s.textarea.dispatchEvent(new MouseEvent('click', { bubbles: true }));
          },
          done: '下に、指摘と直し方の案が出ました。',
        },
        {
          screen: 'write', title: '案のとおりに直す',
          text: '下に出た帯のボタン［「頭が痛」にする］を押すと、そのまま直ります。',
          skipIf: () => !/頭痛が痛/.test(text()),
          at: () => q('.issue-bar .btn-primary') || issueMark(/頭痛が痛/),
          host: () => (q('.issue-bar .btn-primary') ? null : q('.editor-sheet')),
          goal: () => !!ed() && !/頭痛が痛/.test(text()),
          demo: () => { const b = q('.issue-bar .btn-primary'); if (b) { b.click(); return; } const it = findIssue(/頭痛が痛/); if (it) W().replaceRange(it.start, it.end, it.suggestion); },
          hint: '帯が消えたときは、もう一度波線を押します。直さずにおくときは「無視」を押します。',
          done: '「頭痛が痛い」が「頭が痛い」になりました。',
        },
        {
          screen: 'write', title: '添削パネルを開く',
          text: () => (drawers()
            ? '本文の上の列の、いちばん右のボタン（パネル）を押しましょう。この話の指摘が、まとめて出ます。'
            : '本文の上の列の、いちばん右のボタン（パネル）を押して、右に添削パネルを出しましょう。'),
          at: () => (panelShown() ? q('.panel-tabs [data-tab="proof"]') : byTitle('添削パネルを表示/隠す')),
          goal: () => panelShown() && ed().panelTab === 'proof',
          ifDone: '右の添削パネルに、この話の指摘がまとめて出ます。',
          demo: async () => { if (!panelShown()) { click(byTitle('添削パネルを表示/隠す')); await wait(250); } click(q('.panel-tabs [data-tab="proof"]')); },
        },
        {
          screen: 'write', title: 'パネルから直す',
          text: 'パネルの「ら抜き言葉」のカードのボタン［「見られ」にする］を押しましょう。',
          skipIf: () => !/見れ/.test(text()),
          at: () => { const card = qa('.side-panel .issue-card').find((x) => /ら抜き/.test(x.textContent)); return card ? (q('.issue-actions .btn', card) || card) : (panelShown() ? null : byTitle('添削パネルを表示/隠す')); },
          goal: () => !!ed() && !/見れ/.test(text()),
          demo: () => { const it = findIssue(/^見れ$/); if (it) W().replaceRange(it.start, it.end, it.suggestion); },
          done: 'これで、この話の指摘はなくなりました。',
        },
        {
          kind: 'info', screen: 'write', title: '指摘を消す・切る',
          at: () => q('.side-panel') || q('.editor-sheet'),
          text: 'そのままでよい所は「無視」で消せます。種類ごと切りたいときは、設定の「添削ルール」で外せます。',
        },
      ],
    },

    lore: {
      title: '設定資料を作ろう', minutes: 3, mode: 'practice',
      desc: '人物を作る・年齢を書く・本文との食い違いを見つける（設定チェック）',
      learned: ['設定資料で、人物などを「追加」する', '名前・年齢など、印の付いた欄は本文と照らし合わせる', '設定と違うことを書くと、本文に波線が付く', 'パネルの「設定チェック」に、食い違いが並ぶ'],
      steps: [
        navStep('lore', '設定資料', { done: '人物・場所・用語・組織・生物などの設定を、ここにまとめます。' }),
        {
          screen: 'lore', title: '「人物」を開く',
          text: '上の分類から「人物」を押しましょう。',
          at: () => byText('.lore-tab', '人物'),
          goal: () => !!byText('.lore-tab.active', '人物'),
          demo: () => click(byText('.lore-tab', '人物')),
        },
        {
          screen: 'lore', title: '人物を追加する',
          text: '「追加」を押して、人物を1人作りましょう。',
          at: () => byText('.lore-list-pane .btn', '追加'),
          begin: (c) => { c.ids = new Set(entries('character').map((e) => e.id)); },
          goal: (c) => entries('character').some((e) => !c.ids.has(e.id)),
          after: (c) => { const e = entries('character').find((x) => !c.ids.has(x.id)); c.s.entryId = e ? e.id : null; },
          demo: () => click(byText('.lore-list-pane .btn', '追加')),
        },
        {
          screen: 'lore', title: '名前を付ける',
          text: '「名前」の欄に、好きな名前を書きましょう。\n例：ミナ',
          skipIf: (c) => !entry(c.s.entryId),
          at: () => q('.lore-detail .entry-name-input'),
          goal: (c) => { const e = entry(c.s.entryId); return !!e && !!e.name.trim() && e.name.trim() !== '新しい人物'; },
          settle: 1000,
          brief: '「名前」の欄に名前を書きます（例：ミナ）',
          demo: () => setValue(q('.lore-detail .entry-name-input'), 'ミナ'),
        },
        {
          screen: 'lore', title: '年齢を書く',
          text: '「年齢」の欄に「16」と書いてみましょう。印の付いた欄は、本文と照らし合わせます。',
          skipIf: (c) => !entry(c.s.entryId),
          at: () => fieldInput('年齢'),
          goal: (c) => !!ageOf(entry(c.s.entryId)),
          settle: 800,
          brief: '「年齢」の欄に「16」と書きます',
          demo: () => setValue(fieldInput('年齢'), '16'),
          done: '一人称・髪や瞳の色・呼び方なども、書いておくと本文と照らし合わせます。',
        },
        navStep('write', '執筆', { title: '執筆の画面に戻る', text: () => `${navWhere()}の「執筆」を押して、本文の画面に戻りましょう。` }),
        {
          screen: 'write', title: 'わざと食い違いを書く',
          text: (c) => {
            const e = entry(c.s.entryId); const a = ageOf(e);
            return `本文に「${e ? e.name.trim() : 'ミナ'}は${kanji((a ? a.max : 16) + 2)}歳だった。」と書いてみましょう。設定（${e ? e.fields.age : '16'}歳）と違うので、波線が付きます。`;
          },
          skipIf: (c) => !entry(c.s.entryId) || !ageOf(entry(c.s.entryId)),
          at: () => q('.editor-sheet'),
          goal: (c) => issues().some((it) => it.ruleId === 'age' && (!it.entryId || it.entryId === c.s.entryId)),
          brief: (c) => { const e = entry(c.s.entryId); const a = ageOf(e); return `本文に「${e ? e.name.trim() : 'ミナ'}は${kanji((a ? a.max : 16) + 2)}歳だった。」と書きます`; },
          demo: (c) => { const e = entry(c.s.entryId); const a = ageOf(e); typeAtEnd(`${e.name.trim()}は${kanji(a.max + 2)}歳だった。`); },
          hint: '名前のすぐ後に「は」を付けて、「〇〇歳」と書くと見つけます。',
          done: '設定の年齢と違うので、波線が付きました。',
        },
        {
          screen: 'write', title: '設定チェックを見る',
          text: () => (drawers() || !panelShown()
            ? '本文の上の列のいちばん右のボタンでパネルを開き、「設定チェック」を押しましょう。'
            : '右のパネルの「設定チェック」を押しましょう。'),
          at: () => (panelShown() ? q('.panel-tabs [data-tab="cons"]') : byTitle('添削パネルを表示/隠す')),
          goal: () => panelShown() && ed().panelTab === 'cons',
          demo: async () => { if (!panelShown()) { click(byTitle('添削パネルを表示/隠す')); await wait(250); } click(q('.panel-tabs [data-tab="cons"]')); },
          done: '設定資料と本文の食い違いが、ここに並びます。',
        },
        {
          kind: 'info', screen: 'write', title: 'ほかに見つけること',
          at: () => q('.side-panel') || q('.editor-sheet'),
          text: '年齢のほか、髪や瞳の色・一人称・呼び方・死んだはずの人物の登場・この世界にない言葉なども見つけます。設定資料には、場所・用語・組織・生物や、相関図・年表もあります。',
        },
      ],
    },

    ideas: {
      title: 'アイデアとプロット', minutes: 2, mode: 'practice',
      desc: '思いつきをメモする・場面をカードにして並べる',
      learned: ['アイデア帳に、思いつきをすぐメモする', 'プロットで、場面をカードにして列に並べる'],
      steps: [
        navStep('ideas', 'アイデア'),
        {
          screen: 'ideas', title: 'アイデアをメモする',
          text: () => '上の欄に思いついたことを書いて、「メモする」を押しましょう。' + (touch() ? '' : '（Ctrl+Enter でもメモできます）') + '\n例：主人公の剣は、亡き師匠の形見',
          at: () => { const t = q('.quick-add textarea'); return t && !t.value.trim() ? t : byText('.quick-add .btn', 'メモする'); },
          begin: (c) => { c.n = ((P() && P().ideas) || []).length; },
          goal: (c) => ((P() && P().ideas) || []).length > c.n,
          brief: '書いたら「メモする」を押します（例：主人公の剣は、亡き師匠の形見）',
          demo: () => { setValue(q('.quick-add textarea'), '主人公の剣は、亡き師匠の形見'); click(byText('.quick-add .btn', 'メモする')); },
          done: 'メモは、種類（伏線・読み方など）やタグで分けて探せます。',
        },
        navStep('plot', 'プロット', { done: '場面をカードにして、列に並べる所です。' }),
        {
          screen: 'plot', title: 'カードを追加する',
          text: 'どれかの列の「カードを追加」を押しましょう。',
          at: () => q('.plot-add'),
          goal: () => !!modalTitled(/^カードを追加$/),
          demo: () => click(q('.plot-add')),
        },
        {
          screen: 'plot', title: '見出しを書いて保存する',
          text: '場面の見出しを書いて、「保存」を押しましょう。\n例：二人が出会う',
          begin: (c) => { c.n = titledCards(); },
          at: () => {
            const o = modalTitled(/^カードを追加$/);
            if (!o) return q('.plot-add');
            const t = q('.modal-body input.input', o);
            return t && !t.value.trim() ? t : byText('.modal-footer .btn', '保存', o);
          },
          goal: (c) => titledCards() > c.n && !modalTitled(/^カードを(追加|編集)$/),
          demo: async () => {
            if (!modalTitled(/^カードを追加$/)) { click(q('.plot-add')); await wait(250); }
            const o = modalTitled(/^カードを追加$/);
            if (!o) return;
            setValue(q('.modal-body input.input', o), '二人が出会う');
            click(byText('.modal-footer .btn', '保存', o));
          },
          brief: '見出しを書いて「保存」を押します（例：二人が出会う）',
          hint: '見出しを書かずに閉じると、カードは消えます。もう一度「カードを追加」から始めます。',
          done: () => (touch() ? 'カードを押すと、中身や列（進み具合）を変えられます。' : 'カードはドラッグで別の列へ動かせます。押すと中身を変えられます。'),
        },
      ],
    },

    map: {
      title: '地図を描こう', minutes: 3, mode: 'practice',
      desc: '地図を作る・素材を置く・選んで名前を付ける・動かし方',
      learned: ['「新しい地図」で、地形を自動で作る', '「素材」の道具で、城や木などを置く', '「選択」の道具で選び、名前を付ける', '地図の動かし方と、元に戻す'],
      steps: [
        navStep('map', '地図'),
        {
          screen: 'map', title: '新しい地図を作る',
          text: '「新しい地図」を押しましょう。大陸や島を自動で作ります。',
          skipIf: () => mapCount() > 0,
          at: () => q('.map-empty .btn-primary'),
          goal: () => !!modalTitled(/^新しい地図$/) || mapCount() > 0,
          demo: () => click(q('.map-empty .btn-primary')),
        },
        {
          screen: 'map', title: '地図を作成する',
          text: '地形・大きさ・気候は、あとから変えられます。そのまま「作成」を押しましょう。',
          skipIf: () => mapCount() > 0,
          at: () => { const o = modalTitled(/^新しい地図$/); return o ? byText('.modal-footer .btn', '作成', o) : q('.map-empty .btn-primary'); },
          begin: (c) => { c.n = mapCount(); },
          goal: (c) => mapCount() > c.n && !modalTitled(/^新しい地図$/),
          demo: async () => {
            if (!modalTitled(/^新しい地図$/)) { click(q('.map-empty .btn-primary')); await wait(300); }
            const o = modalTitled(/^新しい地図$/);
            click(o && byText('.modal-footer .btn', '作成', o));
          },
          done: '地図ができました。',
        },
        {
          screen: 'map', title: '「素材」の道具を選ぶ',
          text: () => (drawers() ? '下の道具の列から' : '左の道具の列から') + '「素材」を押しましょう。城・町・木・山などを置く道具です。',
          at: () => q('.map-tool[data-tool="stamp"]'),
          goal: () => !!q('.map-tool.active[data-tool="stamp"]'),
          ifDone: () => '「素材」の道具が選ばれています。城・町・木・山などを置く道具です。',
          demo: () => click(q('.map-tool[data-tool="stamp"]')),
          done: () => (drawers() ? '下に、置ける素材の一覧が出ました。' : '右に、置ける素材の一覧が出ました。'),
        },
        {
          screen: 'map', title: '地図に置く',
          text: () => '地図の上の好きな所を' + (touch() ? '押す' : 'クリックする') + 'と、選んでいる素材が置かれます。陸の上に1つ置いてみましょう。',
          at: () => q('.map-stage'),
          rect: mapVisible,
          begin: (c) => { const m = curMap(); c.map = m && m.id; c.n = m ? m.stamps.length : 0; c.ids = new Set(m ? m.stamps.map((s) => s.id) : []); },
          goal: (c) => { const m = curMap(); return !!m && m.id === c.map && m.stamps.length > c.n; },
          after: (c) => { const m = curMap(); const s = m && m.stamps.find((x) => !c.ids.has(x.id)); c.s.stampId = s ? s.id : null; },
          demo: () => tapMap(),
          hint: '置けないときは、「素材」の道具が選ばれているか確かめます。置く素材は、素材の一覧で選べます。',
          done: '素材を置きました。',
        },
        {
          screen: 'map', title: '置いた素材を選ぶ',
          text: () => '「選択」の道具（矢印）に替えて、輪で囲んだ、いま置いた素材を' + (touch() ? '押し' : 'クリックし') + 'ましょう。',
          skipIf: (c) => !c.s.stampId,
          // 置いた素材が「詳細」の下や画面の外に隠れていたら、見える所へ動かす。指で押しにくいほど小さければ、押しやすい大きさまで拡大する
          begin: (c) => { const V = MAPV(); if (V && V.revealStamp) V.revealStamp(c.s.stampId, { minPx: touch() ? 36 : 0 }); },
          at: () => (q('.map-tool.active[data-tool="select"]') ? q('.map-stage') : q('.map-tool[data-tool="select"]')),
          rect: (el, c) => (el.classList.contains('map-stage') ? (placedRect(el, c && c.s.stampId) || mapVisible(el)) : el.getBoundingClientRect()),
          // 「選択」の道具を指している間も、このあと押す素材は吹き出しで隠さない
          keep: (c) => (q('.map-tool.active[data-tool="select"]') ? null : placedRect(q('.map-stage'), c.s.stampId)),
          goal: () => mapSel().some((x) => x.k === 'stamp'),
          nudge: () => (mapSel().some((x) => x.k === 'label')
            ? '地名の文字が選ばれました。素材が文字の下にあるときは、同じ所をもう一度' + (touch() ? '押す' : 'クリックする') + 'と、下の素材を選べます。'
            : null),
          after: (c) => { const x = mapSel().find((y) => y.k === 'stamp'); c.s.selId = x ? x.id : null; },
          demo: async (c) => { click(q('.map-tool[data-tool="select"]')); await wait(150); if (MAPV() && MAPV().selectStamps) MAPV().selectStamps([c.s.stampId]); },
          hint: '素材の真ん中あたりを押すと選べます。',
        },
        {
          screen: 'map', title: '名前を付ける',
          text: () => (drawers() ? '下に出た「詳細」' : '右の「詳細」') + 'の「名前」の欄に、地名を書きましょう。\n例：ルーネの町',
          skipIf: (c) => !c.s.selId,
          begin: (c) => { const st = stampOf(c.s.selId); c.n0 = st ? (st.name || '') : ''; },
          at: () => q('.map-inspector input[data-focus="1"]') || byTitle('パネルを表示/隠す'),
          goal: (c) => { const st = stampOf(c.s.selId); return !!st && !!(st.name || '').trim() && st.name !== c.n0; },
          settle: 1000,
          brief: '「名前」の欄に地名を書きます（例：ルーネの町）',
          demo: () => setValue(q('.map-inspector input[data-focus="1"]'), 'ルーネの町'),
          done: '名前を付けた素材は、地名として地図に出ます。設定資料の「場所」ともつなげられます。',
        },
        {
          kind: 'info', screen: 'map', title: '地図の動かし方',
          at: () => q('.map-stage'),
          rect: mapVisible,
          text: () => (touch()
            ? '2本指で動かし、2本指を広げる・すぼめると拡大・縮小します。まちがえたら、上の「元に戻す」で戻せます。'
            : 'ホイールで拡大・縮小し、スペースキーを押しながらドラッグで動かします。まちがえたら Ctrl+Z か、上の「元に戻す」で戻せます。'),
        },
        {
          kind: 'info', screen: 'map', title: 'ほかの道具',
          at: () => q('.map-tools'),
          text: '陸・海・起伏・地面は、なぞって地形を描く筆です。道・川・領域（国の範囲）・文字も描け、「距離」で旅の日数を測れます。',
        },
      ],
    },

    finish: {
      title: '保存・書き出し・採点', minutes: 2, mode: 'practice',
      desc: 'バックアップと書き出し・作品の採点・設定・作品の一覧',
      learned: ['「↓」で、バックアップと書き出し', 'トロフィーで、作品の採点', '「設定」で、文字の大きさやロックなど', '「作品」で、作品の一覧に戻る'],
      setup: async () => { if (A().route === 'home') { A().navigate('write'); await wait(200); } },
      steps: [
        {
          title: '書き出しのメニューを開く',
          text: '上の「↓」のボタンを押しましょう。',
          at: () => byTitle('書き出し・バックアップ'),
          goal: () => !!byText('.popmenu', 'バックアップ'),
          demo: () => click(byTitle('書き出し・バックアップ')),
        },
        {
          kind: 'info', title: 'バックアップと書き出し',
          at: () => byText('.popmenu .popmenu-item', 'バックアップ') || byTitle('書き出し・バックアップ'),
          text: '「作品のバックアップ」で、作品をまるごと1つのファイルに保存できます。ブラウザのデータが消えても、このファイルから戻せるので、ときどき書き出しましょう（いまは押さなくてかまいません）。投稿サイト用のテキスト・Word・電子書籍（EPUB）・原稿用紙の印刷も、このメニューからできます。',
          leave: () => document.querySelectorAll('.popmenu').forEach((m) => m.remove()),
        },
        {
          title: '作品を採点する',
          text: 'トロフィーのボタンで、作品の「面白さ・奇抜さ・売れるか」を10点満点で採点します。押してみましょう。',
          at: () => q('.score-btn'),
          goal: () => !!modalTitled(/^作品の採点/),
          demo: () => click(q('.score-btn')),
          done: '練習帳はまだ短いので、点は低めに出ます（文章の形から数えた目安です）。',
        },
        {
          title: '採点を閉じる',
          text: '右上の×を押して閉じましょう。',
          skipIf: () => !modalTitled(/^作品の採点/),
          at: () => closeBtnOf(modalTitled(/^作品の採点/)),
          goal: () => !modalTitled(/^作品の採点/),
          demo: () => click(closeBtnOf(modalTitled(/^作品の採点/))),
        },
        {
          title: '設定を開く',
          text: () => `${navWhere()}の「設定」を押しましょう。`,
          at: () => q('.nav-settings'),
          goal: () => !!modalTitled(/^設定$/),
          demo: () => click(q('.nav-settings')),
          done: '文字の大きさ・色の濃さ（ダークモード）・スペースキーの空白・パスワードのロックなどを、ここで変えます。',
        },
        {
          title: '設定を閉じる',
          text: '見終えたら、右上の×で閉じましょう。変えた設定は、すぐに保存されます。',
          skipIf: () => !modalTitled(/^設定$/),
          at: () => closeBtnOf(modalTitled(/^設定$/)),
          goal: () => !modalTitled(/^設定$/),
          demo: () => click(closeBtnOf(modalTitled(/^設定$/))),
        },
        navStep('home', '作品', { title: '作品の一覧に戻る' }),
        {
          kind: 'info', screen: 'home', title: '自分の作品を始めるには',
          at: () => byText('.home .btn', '新しい作品'),
          text: '自分の小説は「新しい作品」から始めます。練習帳もこの一覧に出ています（作品の「…」から、ごみ箱へ移せます）。',
        },
      ],
    },

    challenge: {
      title: '腕だめし（案内なし）', minutes: 3, mode: 'practice',
      desc: 'これまでに覚えた操作を、案内なしでやってみる',
      learned: ['案内なしで、話を足す・傍点・設定資料・アイデアができた'],
      setup: async () => { if (A().route === 'home') { A().navigate('write'); await wait(200); } },
      steps: [
        {
          kind: 'check', title: '案内なしで、やってみよう',
          text: 'これまでのレッスンで覚えた操作です。どの順でもかまいません。できたものから印が付きます。',
          begin: (c) => {
            const p = P();
            c.ch = new Set(p.chapters.map((x) => x.id));
            c.places = entries('place').length;
            c.ideas = (p.ideas || []).length;
            c.emph = emphCount();
          },
          items: [
            { label: '新しい話を足して、名前を付ける', hint: '話の一覧の＋ → 本文の上の「話のタイトル」', test: (c) => P().chapters.some((x) => !c.ch.has(x.id) && (x.title || '').trim() && !DEFAULT_CH.test(x.title.trim())) },
            { label: '本文の言葉に傍点を付ける（《《強調》》）', hint: '言葉を選んで、本文の上の「傍点」', test: (c) => emphCount() > c.emph },
            { label: '設定資料に「場所」を1つ作る', hint: '設定資料 →「場所」→「追加」', test: (c) => entries('place').length > c.places },
            { label: 'アイデアを1つメモする', hint: 'アイデア → 書いて「メモする」', test: (c) => ((P() && P().ideas) || []).length > c.ideas },
          ],
        },
      ],
    },

    // ───── 見学ツアー（サンプル作品の上で、くわしい機能を見て回る。読むだけ） ─────
    'tour-lore': {
      title: '見学：設定資料のくわしい機能', minutes: 2, mode: 'sample',
      desc: '台詞集・出番表・相関図・世界観ルール・年表（サンプル作品で）',
      steps: [
        { route: 'lore', params: () => { const e = sampleEntry('セレナ') || sampleEntry('リオ'); return e ? { id: e.id } : {}; }, at: () => q('.lore-detail'), title: '項目の中身', text: '年齢・一人称・髪や瞳の色など、印のある欄は本文と照らし合わせます。関係と呼び方を書くと、台詞の呼び方の食い違いにも気づきます。自分で描いた絵（立ち絵）も貼れ、相関図や資料にも出ます。' },
        { route: 'lore', params: () => { const e = sampleEntry('セレナ') || sampleEntry('リオ'); return e ? { id: e.id } : {}; }, at: () => byText('.lore-detail .form-section', '台詞集'), title: '台詞集', text: 'その人物の台詞を話ごとに集めます。口調や一人称のぶれを読み比べられます。' },
        { route: 'lore', params: () => ({}), prep: () => click(byText('.lore-tab', '出番表')), at: () => q('.cast-pane'), title: '出番表', text: 'だれが、どの話に何回出てくるかの表です。退場したあとに名前が出る話は赤く示します。' },
        { route: 'lore', prep: () => click(byText('.lore-tab', '相関図')), at: () => q('.lore-detail'), title: '相関図', text: () => '人物どうしの関係を図にします。' + (touch() ? '人物を指で動かして配置を変え' : 'ドラッグで配置を変え') + '、PNG で保存できます。' },
        { route: 'lore', prep: () => click(byText('.lore-tab', '世界観')), at: () => q('.lore-detail'), title: '世界観ルール', text: '舞台（日本・地球・別の惑星）や、通貨・単位・暦・文明の水準・この世界にない言葉などを決めると、本文の「円」「メートル」「月が二つ」や、設定どうしの食い違いに気づけます。' },
        { route: 'lore', prep: () => click(byText('.lore-tab', '年表')), at: () => q('.timeline') || q('.tlb') || q('.lore-detail'), title: '年表', text: '出来事を並べます。「王国暦312年」のように年を書くと、出来事の間（「15年後」など）を自動で出し、時期の順に並べ替えられます。場所を選ぶと地図にも印が立ちます。「世界ごとの段に分ける」を押すと、上の段に現代、下の段に異世界、のように分けて見られます。' },
      ],
    },
    'tour-creature': {
      title: '見学：生物の図', minutes: 2, mode: 'sample',
      desc: '竜や魔獣の大きさの図・自分の絵を貼る・書き込み・大きさくらべ（サンプル作品で）',
      steps: [
        { route: 'lore', params: () => { const e = sampleEntry('星喰らいの黒竜'); return e ? { id: e.id } : {}; }, at: () => q('.creature-fig .cf-stage'), title: '姿の図', text: '「全長」などの大きさの設定から、人や乗り物と並べた図を描きます。「旅客機ほど」「象の3倍」「五十歩」のような書き方でもかまいません。' },
        { route: 'lore', at: () => q('.cf-art'), title: '自分で描いた絵を貼る', text: () => (touch() ? '「自分の絵を貼る」で画像を選ぶか、コピーした絵を「コピーした絵を貼る」で貼れます。' : '画像ファイルを選ぶか、図の枠に落とすか、図の上で Ctrl+V で貼れます。') + '白い紙の背景は自動で透明にし、設定の大きさで並べます。' },
        { route: 'lore', at: () => byText('.cf-actions button', '書き込み'), title: '書き込み', text: '図の上を押して、番号つきの説明（「霧を吸って光る目」など）を書き込めます。PNG で保存すると、説明も図の下に並びます。' },
        { route: 'lore', at: () => byText('.lore-detail .field', '全長'), title: '大きさ', text: '全長・高さ・翼を広げた幅・体重。図の大きさになり、本文の「全長十メートルの黒竜」のような描写とも照らし合わせます。' },
        { route: 'lore', at: () => byText('.lore-detail .form-section', '生態'), title: '生態', text: '活動する時間、群れ、繁殖、季節の行動、鳴き声、体のしくみなどを書けます。AIに案を出してもらうこともできます（任意）。' },
        { route: 'lore', params: () => ({}), at: () => byText('.lore-list-pane button', '大きさくらべ'), title: '大きさくらべ', text: '作品の生物ぜんぶと人を、同じ縮尺で小さい順に並べた図を出します。' },
      ],
    },
    'tour-map': {
      title: '見学：地図のくわしい機能', minutes: 2, mode: 'sample',
      desc: '領域・詳細パネル・到達圏（何日で行けるか）・書き出し（サンプル作品で）',
      steps: [
        { route: 'map', at: () => q('.map-tool[data-tool="area"]'), title: '領域', text: '国や地方を囲んで塗ります。設定資料の生物を選ぶと、その生き物の「すみか」として網かけで描きます。' },
        { route: 'map', reveal: 'mapSheet', prep: () => { if (MAPV() && MAPV().selectStamps) MAPV().selectStamps([]); }, at: () => q('.map-inspector'), title: '詳細パネル', text: () => (drawers() ? '下から出る「詳細」に、選んだものの設定や、' : '選んだものの設定や、') + '地名の一覧、地図の設定が出ます。「道のり表」では、地名どうしが何日かかるかを表にできます。地図の設定では、物語の足どり・年表の出来事・凡例・マス目の番地や、「時代」（その年にあった国や町だけを表示）などを選べます。' },
        { route: 'map', reveal: 'mapSheet', prep: () => {
          const p = P(); const m = p && p.maps[0]; const rune = sampleEntry('王都ルーネ');
          const st = m && rune ? m.stamps.find((s) => s.entryId === rune.id) : null;
          if (st && MAPV() && MAPV().selectStamps) MAPV().selectStamps([st.id]);
        }, at: () => q('.reach-pane'), title: '到達圏（ここから何日で行けるか）', text: '町や城を選んで「到達圏を表示」を押すと、徒歩・馬・馬車で何日で行ける範囲かを地図に描き、その中の地名を日数つきで並べます。' },
        { route: 'map', at: () => byText('.map-topbar button', '書き出し') || byText('button', '書き出し'), title: '書き出し', text: '地図を PNG・JPEG の画像として書き出せます。凡例・縮尺・題名も入り、印刷にも使える大きさを選べます。' },
      ],
    },
  };
  // 体験レッスン（練習帳で操作する）と、見学ツアー（サンプル作品で見る）
  /** はじめて開いたときの、1分の練習（くわしいレッスンの並び ORDER には入れない） */
  const FIRST = 'first';
  const ORDER = ['basics', 'fix', 'lore', 'ideas', 'map', 'finish', 'challenge'];
  const TOURS_ORDER = ['tour-lore', 'tour-creature', 'tour-map'];
  // 前の版の名前で呼ばれたとき（「はじめての方へ」のツアーは、最初のレッスンに）
  const ALIAS = { intro: 'basics', write: 'basics', creature: 'tour-creature' };

  // ───── 終えたレッスンの記録（この端末のブラウザの中だけ） ─────
  function done() { return UI.lsGet('tsuzuri.toursDone', []) || []; }
  function markDone(id) { const d = done(); if (!d.includes(id)) { d.push(id); UI.lsSet('tsuzuri.toursDone', d); } }

  // ───── 画面に重ねる案内 ─────
  let cur = null;
  const HINT_MS = 20000; // これだけ待ってもできなければ、助言を出す
  const EDGE = 8; // 画面の端との余白
  const GAP = 12; // 指し示す所と吹き出しのあいだ（矢印が入る）
  const OVERLAYS = '.modal-overlay, .pv-overlay, .popmenu, .popover';
  // 操作のたびに様子を見る（欄に入った・出た＝キーボードが出る・しまう、も）
  const TOUCHED = ['input', 'keydown', 'click', 'pointerup', 'change', 'focusin', 'focusout'];
  const textEntry = (el) => !!el && (el.tagName === 'TEXTAREA' || el.isContentEditable || (el.tagName === 'INPUT' && /^(text|search|email|url|tel|number|password|)$/.test(el.type || '')));
  /** 書く所か（文字の欄そのもの、または本文の紙のように、中に書く欄があるもの） */
  const writable = (el) => !!el && (textEntry(el) || !!(el.querySelector && el.querySelector('textarea, [contenteditable="true"]')));

  // ───── 画面のキーボード（スマートフォン） ─────
  // 画面のキーボードは、見えている所（visual viewport）を縮める。ページの並び（layout viewport）は縮めないブラウザが多い
  // （MDN「VisualViewport」：the on-screen keyboard (OSK) can shrink the visual viewport without affecting the layout viewport）。
  // そこで、見えている所の高さを、キーボードの出ていないときの高さ（この幅でいちばん高かったとき）と比べる。
  // ページの並びごと縮めるブラウザでも、比べ方は同じでよい
  let tallest = { w: 0, h: 0 };
  function noteHeight() {
    const w = window.innerWidth;
    if (tallest.w !== w) tallest = { w, h: 0 }; // 向きを変えた・窓の幅を変えた：測り直す
    tallest.h = Math.max(tallest.h, window.innerHeight, document.documentElement.clientHeight || 0);
  }
  noteHeight();
  window.addEventListener('resize', noteHeight);
  /** 画面のキーボードが出ているか（指で操作する機器だけ。拡大しているときは、その分を戻して比べる） */
  function kbdOpen() {
    if (NS.Keyboard) return NS.Keyboard.isOpen();
    if (!touch()) return false;
    noteHeight();
    const vv = window.visualViewport;
    const seen = vv ? vv.height * (vv.scale || 1) : window.innerHeight;
    return seen < tallest.h * 0.82;
  }

  // 書いている欄の、カーソルのある行を測る（欄と同じ書式の、見えない写しの中で測る）
  const MIRROR_CSS = ['boxSizing', 'paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft', 'borderTopWidth', 'borderRightWidth', 'borderBottomWidth', 'borderLeftWidth',
    'fontFamily', 'fontSize', 'fontWeight', 'fontStyle', 'fontFeatureSettings', 'fontKerning', 'letterSpacing', 'wordSpacing', 'lineHeight', 'textIndent', 'textTransform',
    'whiteSpace', 'wordBreak', 'overflowWrap', 'lineBreak', 'tabSize', 'textAlign'];
  let mirror = null;
  let mirrorMemo = null;
  /** カーソルのある行の、画面の上での四角（測れないときは null）。本文は、本文の画面の写しで測る（縦書きも） */
  function caretRect(el) {
    if (!el || !el.isConnected) return null;
    if (el.isContentEditable) {
      const sel = window.getSelection ? window.getSelection() : null;
      if (!sel || !sel.rangeCount) return null;
      const rr = sel.getRangeAt(0).getClientRects();
      const r = rr.length ? rr[rr.length - 1] : null;
      return r ? { left: r.left, top: r.top, right: r.right, bottom: r.bottom } : null;
    }
    if (el.tagName !== 'TEXTAREA') return null;
    const s = ed();
    if (s && s.textarea === el && W().caretRect) { const r = W().caretRect(); if (r) return r; }
    const cs = getComputedStyle(el);
    if (!/^horizontal/.test(cs.writingMode)) return null; // 縦書きは、写しが追いつくのを待つ
    const v = el.value || '';
    if (v.length > 60000) return null;
    const pos = typeof el.selectionEnd === 'number' ? el.selectionEnd : v.length;
    const width = el.clientWidth + (parseFloat(cs.borderLeftWidth) || 0) + (parseFloat(cs.borderRightWidth) || 0);
    const key = cs.font + '|' + width;
    let m = mirrorMemo;
    if (!m || m.el !== el || m.v !== v || m.pos !== pos || m.key !== key) {
      if (!mirror) {
        mirror = h('div', { 'aria-hidden': 'true' });
        Object.assign(mirror.style, { position: 'absolute', visibility: 'hidden', pointerEvents: 'none', left: '-10000px', top: '0', overflow: 'hidden', height: 'auto', borderStyle: 'solid', borderColor: 'transparent' });
      }
      MIRROR_CSS.forEach((p) => { mirror.style[p] = cs[p]; });
      mirror.style.boxSizing = 'border-box';
      mirror.style.width = width + 'px';
      if (!/^pre/.test(cs.whiteSpace)) mirror.style.whiteSpace = 'pre-wrap';
      mirror.textContent = v.slice(0, pos);
      const mark = h('span', null, '​');
      mirror.appendChild(mark);
      document.body.appendChild(mirror);
      // 文字の箱は行の高さより低いので、行の真ん中から、行の高さの分を取る
      const lh = lineH(cs);
      m = mirrorMemo = { el, v, pos, key, y: mark.offsetTop + mark.offsetHeight / 2 - lh / 2, lh, bt: parseFloat(cs.borderTopWidth) || 0 };
      mirror.remove();
      mirror.textContent = '';
    }
    const r = el.getBoundingClientRect();
    const top = r.top + m.bt + m.y - el.scrollTop;
    return { left: r.left, right: r.right, top, bottom: top + m.lh };
  }
  const lineH = (cs) => { const v = parseFloat(cs.lineHeight); return v > 0 ? v : (parseFloat(cs.fontSize) || 16) * 1.5; };
  /** いま書いている所：小さな欄なら欄そのもの。本文のような大きな欄なら、カーソルのある行と、その1つ前の行（書いたばかりの所） */
  function writingZone(fe, band) {
    const fr = fe.getBoundingClientRect();
    if (fr.height < (band.bottom - band.top) * 0.4) return fr;
    const cr = caretRect(fe);
    if (!cr) return null;
    const lh = Math.max(lineH(getComputedStyle(fe)), cr.bottom - cr.top);
    const mid = (cr.top + cr.bottom) / 2;
    return { left: fr.left, right: fr.right, top: mid - lh * 1.5, bottom: mid + lh / 2 };
  }

  /** 文字を打つ手順か（腕だめしも含む）。スマートフォンでキーボードが出ている間は、吹き出しを1行の帯にする */
  const typingStep = (st) => !!st && (st.kind === 'check' || !!st.brief || !!st.settle);

  /** 読み上げ用（画面には出さない）。手順が替わった・できたことを、画面の読み上げに知らせる */
  function announce(msg) {
    const c = cur;
    if (!c || !c.live) return;
    c.live.textContent = '';
    setTimeout(() => { if (cur === c) c.live.textContent = msg; }, 60);
  }

  async function start(id, opts) {
    opts = opts || {};
    id = ALIAS[id] || id;
    const L = LESSONS[id];
    if (!L) return;
    const carried = cur ? cur.prev : null;
    stop(true);
    // 開いているダイアログ・メニューは閉じる（案内する所に重ならないように）
    document.querySelectorAll(OVERLAYS).forEach((o) => o.remove());
    UI.hideToast();
    // はじめて開いたときは、始めるかどうかを先に聞く（Apple HIG：オンボーディングは任意に）
    if (opts.auto && !(await welcome(!!opts.renewed))) return;
    const app = A();
    const own = app.project && !isPractice(app.project) && !isSample(app.project) ? { id: app.project.id, title: app.project.title } : null;
    const prev = own || opts.prev || carried || null;
    try {
      if (L.mode === 'practice') await openPractice();
      else if (L.mode === 'sample') await ensureSample();
    } catch (e) {
      console.error(e);
      UI.toast((L.mode === 'practice' ? '練習帳' : 'サンプル作品') + 'を開けませんでした：' + e.message, 'error');
      return;
    }
    mount(id, L, prev);
    const c = cur;
    if (L.setup) { try { await L.setup(c.shared); } catch (e) { console.error(e); } }
    if (cur !== c) return;
    await show(0);
  }

  function mount(id, L, prev) {
    const layer = h('div', { class: 'tour-layer' + (L.mode === 'sample' ? ' tour-sample' : '') });
    const ring = h('div', { class: 'tour-ring', 'aria-hidden': 'true', hidden: true });
    const pop = h('div', { class: 'tour-pop', role: 'dialog', 'aria-modal': 'false', 'aria-labelledby': 'tour-title', tabindex: '-1' });
    // 吹き出しの中にいるときだけ、Esc で練習を終える（アプリの Esc（ダイアログを閉じるなど）とぶつからないように）
    pop.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !e.isComposing) { e.preventDefault(); e.stopPropagation(); stop(); } });
    const arrow = h('div', { class: 'tour-arrow', 'aria-hidden': 'true', hidden: true });
    const live = h('div', { class: 'tour-live', 'aria-live': 'polite', role: 'status' });
    layer.append(ring, pop, live);
    document.body.appendChild(layer);
    document.documentElement.classList.add('touring');
    cur = { id, L, i: -1, step: null, ctx: null, shared: {}, state: 'loading', layer, ring, pop, arrow, live, el: null, token: 0, t0: 0, lastInput: 0, prev, raf: 0 };
    const c = cur;
    c.onAny = (e) => {
      if (cur !== c) return;
      if ((e.type === 'input' || e.type === 'keydown') && !c.layer.contains(e.target)) c.lastInput = Date.now();
      // 吹き出しを押して広げたあと、また書き始めたら（欄に入り直したら）、小さく戻す（書いている所を隠したままにしない）
      if ((e.type === 'input' || (e.type === 'focusin' && textEntry(e.target))) && touch() && !c.layer.contains(e.target)) c.userOpen = false;
      schedule();
    };
    c.onMove = () => schedule();
    TOUCHED.forEach((t) => document.addEventListener(t, c.onAny, true));
    window.addEventListener('resize', c.onMove);
    window.addEventListener('scroll', c.onMove, true);
    if (window.visualViewport) { window.visualViewport.addEventListener('resize', c.onMove); window.visualViewport.addEventListener('scroll', c.onMove); }
    // キーボードが出入りして、アプリを見えている所に合わせ直したとき（スクロールの知らせは来ない）
    window.addEventListener('tsuzuri:viewport', c.onMove);
    loop();
  }

  /** 案内を閉じる（silent：知らせを出さない） */
  function stop(silent) {
    const c = cur;
    if (!c) return;
    cur = null;
    clearTimeout(c.timer);
    clearTimeout(c.advance);
    if (c.raf) cancelAnimationFrame(c.raf);
    TOUCHED.forEach((t) => document.removeEventListener(t, c.onAny, true));
    window.removeEventListener('resize', c.onMove);
    window.removeEventListener('scroll', c.onMove, true);
    window.removeEventListener('tsuzuri:viewport', c.onMove);
    if (window.visualViewport) { window.visualViewport.removeEventListener('resize', c.onMove); window.visualViewport.removeEventListener('scroll', c.onMove); }
    if (c.revealed) { try { REVEAL[c.revealed].close(); } catch (e) { /* なし */ } }
    c.layer.remove();
    document.documentElement.classList.remove('touring');
    if (silent === true || c.state === 'end') return;
    // 途中で閉じたとき：どこから続けられるか、元の作品へ戻るボタン
    UI.toast(c.L.mode === 'sample' ? '見学ツアーを閉じました' : `練習を中断しました。${whereHelp()}から、いつでも続きができます`, 'info',
      c.prev ? { label: `「${c.prev.title}」に戻る`, onClick: () => A().openProject(c.prev.id) } : null);
  }

  function loop() {
    const c = cur;
    if (!c) return;
    c.timer = setTimeout(loop, 250);
    tick();
  }
  function schedule() {
    const c = cur;
    if (!c || c.raf) return;
    c.raf = requestAnimationFrame(() => { if (cur !== c) return; c.raf = 0; tick(); });
  }

  /** i 番目の手順を出す（back：「戻る」で来たとき。もうできている手順も、とばさずに出す） */
  async function show(i, back) {
    const c = cur;
    if (!c) return;
    const L = c.L;
    if (c.step && c.step.leave) { try { c.step.leave(c.ctx); } catch (e) { /* なし */ } }
    if (i >= L.steps.length) { finishLesson(); return; }
    const token = ++c.token;
    const st = L.steps[i];
    clearTimeout(c.advance);
    Object.assign(c, { i, step: st, ctx: { s: c.shared }, el: null, hinted: false, nudged: null, userMin: null, userOpen: false, typeAt: null, t0: Date.now(), state: 'loading', away: null, scrolledFor: null, checks: null, back: !!back });
    c.ring.classList.remove('ok');
    c.pop.classList.add('loading');
    let skip = false;
    try { skip = !!(st.skipIf && st.skipIf(c.ctx)); } catch (e) { skip = false; }
    if (skip) { show(i + 1); return; }
    if (L.mode === 'sample') await prepareSample(c, st, token);
    if (cur !== c || token !== c.token) return;
    try { if (st.setup) await st.setup(c.ctx); } catch (e) { console.error(e); }
    if (cur !== c || token !== c.token) return;
    try { if (st.begin) st.begin(c.ctx); } catch (e) { console.error(e); }
    let already = false;
    if (st.goal) { try { already = !!st.goal(c.ctx); } catch (e) { already = false; } }
    // 始めた時にもうできている手順は、とばす（説明が要るものは、読む手順として出す）
    if (already && !st.ifDone && !back) { show(i + 1); return; }
    c.already = already;
    c.state = st.kind === 'check' ? 'check' : st.goal && !already ? 'doing' : 'info';
    c.el = findTarget();
    render();
    if (c.el) reveal(c.el);
    place();
    c.pop.classList.remove('loading');
    announce(`${L.title}、${i + 1}番目。${pick(st.title, c.ctx)}。${stepText(st, c)}`);
  }

  /** 見学ツアー：その手順の画面を開き、閉じた引き出しを開いてから指し示す */
  async function prepareSample(c, st, token) {
    const app = A();
    const params = st.params ? st.params() : null;
    if (c.revealed && c.revealed !== st.reveal) { try { REVEAL[c.revealed].close(); } catch (e) { /* なし */ } c.revealed = null; await wait(150); }
    if (st.route && (app.route !== st.route || (params && (params.id || '') !== ((app.params || {}).id || '')))) {
      app.navigate(st.route, params || {});
      await wait(350);
    }
    if (cur !== c || token !== c.token) return;
    try { if (st.prep) await st.prep(); } catch (e) { /* 案内を続ける */ }
    await wait(st.prep ? 250 : 30);
    let el = st.at ? await waitFor(st.at, st.reveal ? 500 : 1800) : null;
    if (!el && st.reveal && REVEAL[st.reveal] && c.revealed !== st.reveal) {
      try { REVEAL[st.reveal].open(); c.revealed = st.reveal; } catch (e) { /* なし */ }
      el = await waitFor(st.at, 1500);
    }
  }

  function findTarget() {
    const c = cur;
    if (!c || !c.step || !c.step.at || c.state === 'end') return null;
    try { return vis(c.step.at(c.ctx)); } catch (e) { return null; }
  }
  const stepText = (st, c) => {
    if (c.already && st.ifDone) return String(pick(st.ifDone, c.ctx) || '');
    const t = String(pick(st.text, c.ctx) || '');
    return c.already && c.back && st.goal ? t + '\n（この手順は、もうできています。「次へ」で進めます）' : t;
  };

  /** 練習帳でない作品・ちがう画面にいるときの案内 */
  function awayOf(c) {
    const st = c.step;
    if (!st || c.state === 'end' || c.state === 'success') return null;
    if (c.L.mode === 'practice' && !inPractice()) return { key: 'practice', msg: '練習は「練習帳」の中で行います（あなたの作品は変わりません）。', label: '練習帳に戻る', go: () => openPractice() };
    const scr = pick(st.screen, c.ctx);
    if (scr && A().route !== scr) return { key: 'screen:' + scr, msg: `この手順は「${ROUTE_LABEL[scr]}」の画面で行います。`, label: `「${ROUTE_LABEL[scr]}」に戻る`, go: () => A().navigate(scr) };
    // スマートフォンでキーボードが出ている間は、下の列（と、書く画面以外では上の帯）をしまっている（js/keyboard.js・css の kbd-up）。
    // 押す所がそこにあって見えないときは、キーボードをしまうように知らせる（しまえば、しまった物はすぐに戻る）
    if (st.at && navBottom() && NS.Keyboard && NS.Keyboard.isUp() && !findTarget()) {
      return {
        key: 'kbd', msg: 'キーボードが出ている間は、画面の一部（下の列など）をしまっています。キーボードをしまうと、押す所が出ます。', label: 'キーボードをしまう',
        go: () => { const a = document.activeElement; if (a && a !== document.body && a.blur) a.blur(); },
      };
    }
    return null;
  }

  /** 定期的に（と、操作のたびに）様子を見る：できたか・指し示す所・吹き出しの位置 */
  function tick() {
    const c = cur;
    if (!c || c.state === 'loading') return;
    // ロックの画面が出ている間は隠す（ロックの画面の上に出さない）
    const locked = !!document.querySelector('.lock-screen, .lock-cover');
    // レッスンを終えたカードは、ダイアログやメニューを開いている間は隠す（「練習帳をごみ箱へ」の確かめなどのボタンに重ねない）。閉じるとまた出す
    const covering = c.state === 'end' && !!document.querySelector(OVERLAYS);
    c.layer.hidden = locked || covering;
    if (locked || covering) return;
    const el = findTarget();
    if (el !== c.el) { c.el = el; if (el) reveal(el); }
    const away = awayOf(c);
    if ((away && away.key) !== (c.away && c.away.key)) { c.away = away; renderAway(); }
    const st = c.step;
    if (c.state === 'doing' && st.goal) {
      let ok = false;
      try { ok = !!st.goal(c.ctx); } catch (e) { ok = false; }
      if (ok && (!st.settle || Date.now() - c.lastInput >= st.settle)) { succeed(); return; }
      if (!c.hinted && Date.now() - c.t0 > HINT_MS) { c.hinted = true; renderHint(); }
      // 操作が少しずれたとき（ちがう物を選んだなど）は、待たずにその場で知らせる
      let nudge = null;
      if (st.nudge) { try { nudge = pick(st.nudge, c.ctx) || null; } catch (e) { nudge = null; } }
      if (nudge !== (c.nudged || null)) { c.nudged = nudge; renderHint(); }
    } else if (c.state === 'check') {
      tickChecks();
    }
    place();
  }

  /** 指し示す所が画面の外なら、見える所まで動かす（同じ所は一度だけ。文字を打っている間は動かさない） */
  function reveal(el) {
    const c = cur;
    if (!c || c.scrolledFor === el) return;
    c.scrolledFor = el;
    // その欄で文字を打っている間は動かさない（打っている所が動かないように）。
    // 前の手順の欄に文字を打ったまま次の手順になったときは、次に書く欄が画面の外なら、見える所へ動かす
    const a = document.activeElement;
    const sheetOf = (x) => (x && x.closest ? x.closest('.editor-sheet') : null);
    if (touch() && textEntry(a) && (a === el || el.contains(a) || (sheetOf(a) && sheetOf(a) === sheetOf(el)))) return;
    const r = el.getBoundingClientRect();
    const band = usable();
    const vw = window.innerWidth;
    const vh = band.bottom - band.top;
    const out = r.bottom < band.top + 56 || r.top > band.bottom - 60 || r.right < 0 || r.left > vw;
    const tall = r.height > vh * 0.6;
    if (out || (!tall && (r.top < band.top + 48 || r.bottom > band.bottom - 8))) {
      try { el.scrollIntoView({ block: tall ? 'start' : 'center', inline: 'nearest' }); } catch (e) { el.scrollIntoView(); }
    }
  }

  /** 指し示す所が、ダイアログなどの下に隠れているか（吹き出しは数えない） */
  function covered(el, host) {
    const vw = window.innerWidth; const vh = window.innerHeight;
    let r = el.getBoundingClientRect();
    // 見えている帯（スマートフォンの下の列・キーボードを除く）に入っている所だけで調べる（帯の外にはみ出た所を、隠れているとしない）。
    // 帯の外にしかない物（下の列のボタンなど）は、そのまま調べる
    const band = usable();
    const t = Math.max(r.top, band.top); const b = Math.min(r.bottom, band.bottom);
    if (b - t >= 8) r = { left: r.left, right: r.right, width: r.width, top: t, height: b - t };
    const box = host || el;
    // 吹き出し・輪（.tour-layer）は数えない：その下にある物を見る。
    // （吹き出しが指す所に重なったとき、吹き出しだけを見て「隠れていない」とすると、吹き出しが上下に行き来し、輪が点滅する）
    const hitAt = (x, y) => {
      const all = document.elementsFromPoint ? document.elementsFromPoint(x, y) : [document.elementFromPoint(x, y)];
      for (const e of all) if (e && !e.closest('.tour-layer')) return e;
      return null;
    };
    let seen = 0;
    for (const [fx, fy] of [[0.5, 0.5], [0.25, 0.3], [0.75, 0.3], [0.25, 0.7], [0.75, 0.7]]) {
      const x = r.left + r.width * fx; const y = r.top + r.height * fy;
      if (x < 1 || y < 1 || x > vw - 1 || y > vh - 1) continue;
      const hit = hitAt(x, y);
      if (!hit) continue;
      seen++;
      if (box === hit || box.contains(hit) || hit.contains(box)) return false;
    }
    return seen > 0;
  }

  // ───── 吹き出しの中身 ─────
  function head(c) {
    const n = c.L.steps.length;
    const min = btn('', { icon: 'minus', ghost: true, small: true, class: 'tour-min-btn', title: '小さくする', onClick: () => setMin(!c.pop.classList.contains('min')) });
    return h('div', { class: 'tour-head' },
      h('span', { class: 'tour-count' },
        h('span', { class: 'tour-name' }, c.L.title),
        c.state === 'end' || n < 2 ? null : h('span', { class: 'tour-num' }, `${c.i + 1} / ${n}`)),
      c.state === 'end' ? null : min,
      btn('', { icon: 'x', ghost: true, small: true, class: 'tour-close', title: c.L.mode === 'sample' ? 'ツアーを閉じる' : '練習を終える', onClick: () => stop() }));
  }
  function dots(c) {
    const n = c.L.steps.length;
    if (n < 2) return null;
    return h('div', { class: 'tour-dots', 'aria-hidden': 'true' }, c.L.steps.map((_, k) => h('span', { class: 'tour-dot' + (k === c.i ? ' on' : k < c.i ? ' past' : '') })));
  }
  function paras(s) { return String(s || '').split('\n').filter(Boolean).map((t) => h('p', null, t)); }

  function render() {
    const c = cur;
    if (!c) return;
    const st = c.step;
    UI.clear(c.pop);
    c.pop.className = 'tour-pop';
    c.pop.classList.toggle('tour-do', c.state === 'doing');
    c.pop.classList.toggle('tour-checklist', c.state === 'check');
    const kind = c.state === 'doing' ? h('span', { class: 'tour-kind' }, icon('hand', 13), 'やってみよう') : null;
    // 腕だめし：できた数（帯にたたんでいても見えるように、見出しに添える）
    c.checkSum = c.state === 'check' ? h('span', { class: 'tour-check-sum' }) : null;
    // 帯（キーボードが出ている間）に出すひとこと。なければ見出しを出す
    const brief = typingStep(st) ? String(pick(st.brief, c.ctx) || '') : '';
    const title = h('h3', { class: 'tour-title' + (brief ? ' has-brief' : ''), id: 'tour-title' }, kind, h('span', { class: 'tour-title-text' }, pick(st.title, c.ctx)),
      brief ? h('span', { class: 'tour-brief', 'aria-hidden': 'true' }, brief) : null, c.checkSum);
    c.awayBox = h('div', { class: 'tour-away', hidden: true });
    c.hintBox = h('div', { class: 'tour-hint', hidden: true });
    const body = [title, h('div', { class: 'tour-text' }, paras(stepText(st, c)))];
    if (c.state === 'check') body.push(c.checkList = h('ul', { class: 'tour-checks' }));
    const actions = h('div', { class: 'tour-actions' });
    const back = c.i > 0 ? btn('戻る', { ghost: true, small: true, class: 'tour-back', onClick: () => show(prevIndex(), true) }) : h('span');
    if (c.state === 'doing') {
      const right = h('div', { class: 'tour-actions-r' });
      if (st.demo && c.L.mode === 'practice') right.appendChild(btn('お手本', { small: true, class: 'tour-demo', title: 'この手順を、代わりにやって見せます', onClick: () => runDemo() }));
      right.appendChild(btn('とばす', { ghost: true, small: true, class: 'tour-skip', title: 'この手順をとばして、次へ進みます', onClick: () => show(c.i + 1) }));
      actions.append(back, right);
    } else if (c.state === 'check') {
      actions.append(back, h('div', { class: 'tour-actions-r' },
        btn('ヒント', { ghost: true, small: true, class: 'tour-hint-btn', onClick: () => { c.pop.classList.toggle('show-hints'); place(); } }),
        btn('終える', { small: true, class: 'tour-skip', title: '腕だめしを終えます', onClick: () => finishLesson() })));
    } else {
      const last = c.i >= c.L.steps.length - 1;
      actions.append(back, btn(pick(st.next, c.ctx) || (last ? 'おわる' : '次へ'), { primary: true, small: true, class: 'tour-next', onClick: () => show(c.i + 1) }));
    }
    c.pop.append(c.arrow, head(c), h('div', { class: 'tour-body' }, body, c.awayBox, c.hintBox), dots(c), actions);
    // 小さくした吹き出しは、押すと元に戻る（ボタンを押したときは、そのボタンの働きだけ。「次へ」などで次の手順を広げて出さない）。
    // 「小さくする」の絵は押したとたんに入れ替わる（押した所が文書から外れる）ので、押した所の並びは composedPath() で調べる
    c.pop.onclick = (e) => {
      if (!['min', 'slim', 'kbd'].some((k) => c.pop.classList.contains(k))) return;
      const onBtn = e.composedPath().some((n) => n.tagName === 'BUTTON' || (n.classList && n.classList.contains('btn')));
      if (!onBtn) setMin(false);
    };
    if (c.state === 'check') { c.checks = null; tickChecks(true); }
    c.away = null;
    const away = awayOf(c);
    if (away) { c.away = away; renderAway(); }
    focusPop(c);
  }
  /** キーボードで吹き出しを使っていた人のために、作り直した吹き出しへフォーカスを移す（書いている欄からは奪わない） */
  function focusPop(c) {
    const a = document.activeElement;
    if (a && a !== document.body && a.isConnected && !c.layer.contains(a)) return;
    try { c.pop.focus({ preventScroll: true }); } catch (e) { /* なし */ }
  }
  /** 「戻る」：とばす手順を飛ばして、1つ前の手順へ */
  function prevIndex() {
    const c = cur;
    for (let k = c.i - 1; k >= 0; k--) {
      const st = c.L.steps[k];
      let skip = false;
      try { skip = !!(st.skipIf && st.skipIf({ s: c.shared })); } catch (e) { skip = false; }
      if (!skip) return k;
    }
    return 0;
  }
  function renderAway() {
    const c = cur;
    if (!c || !c.awayBox) return;
    UI.clear(c.awayBox);
    const a = c.away;
    c.awayBox.hidden = !a;
    c.pop.classList.toggle('is-away', !!a);
    if (!a) return;
    c.awayBox.append(h('p', null, a.msg), btn(a.label, { small: true, primary: true, class: 'tour-away-btn', onClick: async () => { try { await a.go(); } catch (e) { console.error(e); } schedule(); } }));
    if (c.pop.classList.contains('min')) setMin(false);
  }
  /** 助言：その場の助言（nudge）か、しばらくできないときの助言（hint）と「お手本」のすすめ */
  function renderHint() {
    const c = cur;
    if (!c || !c.hintBox) return;
    const st = c.step;
    const hint = c.nudged || (c.hinted ? pick(st.hint, c.ctx) : null);
    const demo = c.hinted && st.demo && c.L.mode === 'practice';
    UI.clear(c.hintBox);
    c.hintBox.hidden = !hint && !demo;
    if (!c.hintBox.hidden) {
      c.hintBox.append(icon('bulb', 15), h('span', null, (hint || '') + (demo ? (hint ? ' ' : '') + '「お手本」を押すと、代わりにやって見せます。' : '')));
      if (c.nudged) announce(c.nudged);
    }
    const d = c.pop.querySelector('.tour-demo');
    if (d) d.classList.toggle('suggest', !!demo);
    place();
  }
  async function runDemo() {
    const c = cur;
    if (!c || !c.step || !c.step.demo) return;
    // お手本は練習帳の中だけ（自分の作品を変えない）
    if (c.L.mode === 'practice' && !inPractice()) { await openPractice(); return; }
    const scr = pick(c.step.screen, c.ctx);
    if (scr && A().route !== scr) { A().navigate(scr); await wait(250); }
    try { await c.step.demo(c.ctx); } catch (e) { console.error(e); }
    schedule();
  }
  function setMin(on) {
    const c = cur;
    if (!c) return;
    c.userMin = !!on;
    c.userOpen = !on;
    place();
  }

  /** できたとき：「できました」と知らせて、少し待って次へ */
  function succeed() {
    const c = cur;
    const st = c.step;
    c.state = 'success';
    // できたことは、たたんでいても開いて見せる
    c.userMin = null;
    c.userOpen = false;
    try { if (st.after) st.after(c.ctx); } catch (e) { console.error(e); }
    const note = pick(st.done, c.ctx) || '';
    UI.clear(c.pop);
    c.pop.className = 'tour-pop tour-success';
    c.pop.append(c.arrow, head(c), h('div', { class: 'tour-body' },
      h('h3', { class: 'tour-title tour-ok' + (note ? ' has-brief' : ''), id: 'tour-title' }, icon('check', 18), h('span', { class: 'tour-title-text' }, 'できました！'),
        note ? h('span', { class: 'tour-brief', 'aria-hidden': 'true' }, note) : null),
      note ? h('div', { class: 'tour-text' }, paras(note)) : null), dots(c),
    h('div', { class: 'tour-actions' }, h('span'), btn(c.i >= c.L.steps.length - 1 ? 'おわる' : '次へ', { primary: true, small: true, class: 'tour-next', onClick: () => show(c.i + 1) })));
    c.ring.classList.add('ok');
    place();
    focusPop(c);
    announce('できました。' + note);
    const token = c.token;
    // 添えた一言を読めるだけ待つ（長いほど長く。最長4秒）
    c.advance = setTimeout(() => { if (cur === c && c.token === token && c.state === 'success') show(c.i + 1); }, Math.min(4000, 1100 + note.length * 55));
  }

  /** 腕だめし：できたものに印を付ける。全部できたらおしまい */
  function tickChecks(force) {
    const c = cur;
    const st = c.step;
    const res = st.items.map((it) => { try { return !!it.test(c.ctx); } catch (e) { return false; } });
    const key = res.join(',');
    if (!force && key === c.checks) return;
    const before = c.checks ? c.checks.split(',').filter((x) => x === 'true').length : 0;
    c.checks = key;
    UI.clear(c.checkList);
    st.items.forEach((it, k) => c.checkList.appendChild(h('li', { class: res[k] ? 'ok' : '' },
      h('span', { class: 'tour-check-box', 'aria-hidden': 'true' }, res[k] ? icon('check', 14) : null),
      h('span', null, h('span', { class: 'tour-check-label' }, it.label, h('span', { class: 'visually-hidden' }, res[k] ? '（できました）' : '（まだ）')),
        h('span', { class: 'tour-check-hint small muted' }, it.hint)))));
    const n = res.filter(Boolean).length;
    if (c.checkSum) c.checkSum.textContent = `${n} / ${res.length}`;
    if (n > before && !force) announce(`できました。${n} / ${res.length}`);
    if (n === res.length) {
      c.state = 'success';
      setTimeout(() => { if (cur === c) finishLesson(); }, 900);
    }
  }

  /** レッスンを終えたとき：できるようになったことを並べ、次のレッスンをすすめる */
  function finishLesson() {
    const c = cur;
    if (!c) return;
    if (c.step && c.step.leave) { try { c.step.leave(c.ctx); } catch (e) { /* なし */ } }
    if (c.revealed) { try { REVEAL[c.revealed].close(); } catch (e) { /* なし */ } c.revealed = null; }
    markDone(c.id);
    c.state = 'end';
    c.step = null;
    c.el = null;
    c.ring.hidden = true;
    const list = c.L.mode === 'sample' ? TOURS_ORDER : ORDER;
    const d = done();
    const nextId = list.slice(list.indexOf(c.id) + 1).concat(list.slice(0, list.indexOf(c.id))).find((k) => !d.includes(k)) || null;
    const allDone = c.L.mode === 'practice' && ORDER.every((k) => d.includes(k));
    UI.clear(c.pop);
    c.pop.className = 'tour-pop tour-end';
    const actions = h('div', { class: 'tour-actions tour-end-actions' });
    if (c.id === FIRST) {
      // Apple HIG「Onboarding」：はじめの案内は短く。ほかのことは、使う所でそのつど（context-specific tips）
      const tips = NS.Tips && NS.Tips.enabled();
      c.pop.append(head(c), h('div', { class: 'tour-body' },
        h('h3', { class: 'tour-title tour-ok', id: 'tour-title' }, icon('trophy', 18), h('span', null, 'これで書き始められます')),
        h('ul', { class: 'tour-recap' }, c.L.learned.map((t) => h('li', null, icon('check', 14), h('span', null, t)))),
        h('p', { class: 'small' }, tips
          ? '添削・設定資料・地図などは、はじめて開いたときに、短いヒントで使い方を知らせます。くわしいレッスンは、' + whereHelp() + 'からいつでもできます。'
          : 'くわしいレッスン（添削・設定資料・地図など）は、' + whereHelp() + 'からいつでもできます。')), actions);
      if (c.prev) actions.appendChild(btn(`「${c.prev.title}」に戻る`, { primary: true, small: true, class: 'tour-next', onClick: () => { const pr = c.prev; stop(true); A().openProject(pr.id); } }));
      else actions.appendChild(btn('自分の作品を書く', { primary: true, small: true, icon: 'plus', class: 'tour-next tour-own', title: '作品の一覧へ戻って、「新しい作品」から書き始めます', onClick: () => { stop(true); A().navigate('home'); } }));
      actions.appendChild(btn('ほかのレッスンを見る', { ghost: true, small: true, class: 'tour-more', onClick: () => { stop(true); menu(); } }));
      actions.appendChild(btn('閉じる', { ghost: true, small: true, class: 'tour-finish', onClick: () => stop(true) }));
      place();
      focusPop(c);
      announce('これで書き始められます。' + c.L.learned.join('。'));
      return;
    }
    const body = [h('h3', { class: 'tour-title tour-ok', id: 'tour-title' }, icon('trophy', 18), h('span', null, allDone ? 'すべてのレッスンを終えました！' : c.L.mode === 'sample' ? '見学はおしまいです' : 'レッスン完了！'))];
    if (c.L.learned && c.L.learned.length) {
      body.push(h('p', { class: 'small muted' }, `「${c.L.title}」で、できるようになったこと`),
        h('ul', { class: 'tour-recap' }, c.L.learned.map((t) => h('li', null, icon('check', 14), h('span', null, t)))));
    }
    if (allDone) {
      body.push(h('p', { class: 'small' }, '練習帳は残しておいても、ごみ箱へ移してもかまいません（ごみ箱からは30日間戻せます）。使い方は、' + whereHelp() + 'からいつでも見返せます。'));
      if (c.prev) actions.appendChild(btn(`「${c.prev.title}」に戻る`, { primary: true, small: true, class: 'tour-next', onClick: () => { const p = c.prev; stop(true); A().openProject(p.id); } }));
      else actions.appendChild(btn('作品の一覧へ', { primary: true, small: true, class: 'tour-next', onClick: () => { stop(true); A().navigate('home'); } }));
      actions.appendChild(btn('練習帳をごみ箱へ', { ghost: true, small: true, class: 'tour-trash', onClick: async () => { if (await trashPractice()) stop(true); } }));
      actions.appendChild(btn('閉じる', { ghost: true, small: true, onClick: () => stop(true) }));
    } else {
      if (nextId) actions.appendChild(btn(`次：${LESSONS[nextId].title}`, { primary: true, small: true, class: 'tour-next', onClick: () => start(nextId, { prev: c.prev }) }));
      if (c.prev) actions.appendChild(btn(`「${c.prev.title}」に戻る`, { ghost: true, small: true, onClick: () => { const p = c.prev; stop(true); A().openProject(p.id); } }));
      actions.appendChild(btn('おわる', { ghost: true, small: true, class: 'tour-finish', onClick: () => stop(true) }));
    }
    c.pop.append(head(c), h('div', { class: 'tour-body' }, body), actions);
    place();
    focusPop(c);
    announce((allDone ? 'すべてのレッスンを終えました。' : 'レッスン完了。') + (c.L.learned || []).join('。'));
  }

  /** 練習帳をごみ箱へ（確かめてから。30日間は戻せる） */
  async function trashPractice() {
    const id = practiceId();
    if (!id) return false;
    const list = await NS.Store.listProjects();
    const meta = list.find((m) => m.id === id);
    if (!meta) { UI.lsSet(PKEY, null); return true; }
    // 終えたカードから押したときは、確かめのダイアログに重ならないよう、すぐ隠す（やめたら、また出る）
    if (cur && cur.state === 'end') cur.layer.hidden = true;
    if (!(await UI.confirm(`「${meta.title}」をごみ箱に移します。${NS.Store.TRASH_DAYS || 30}日間は、作品の一覧の「ごみ箱」から元に戻せます。`, { danger: true, okLabel: 'ごみ箱へ' }))) return false;
    await A().trashProject(id);
    UI.lsSet(PKEY, null);
    return true;
  }

  // ───── 吹き出しと輪の位置 ─────
  /**
   * 吹き出しは、指し示す所のすぐ隣に置き、矢印でその所を指す（Apple HIG「説明は、それが指す所の近くに」）。
   * スマートフォンでは画面の上か下の端に寄せ、指し示す所を隠さない方に置く。
   * 文字を打っている間（キーボードが出ている間）は、小さな帯にして、キーボードのすぐ上に出す。
   * そこだと書いている行に重なるときは、重ならない所（上の端など）に出す。
   * （Apple HIG「Virtual keyboards」：キーボードが出ている間も、大事な所が見えるようにする。
   *   WCAG 2.2「2.4.11 フォーカスが隠されない」：重ねて出す物で、操作している所を隠さない）
   * ダイアログなどで指し示す所が隠れているときは、吹き出しを小さくたたむ（押すと開く）。
   */
  function place() {
    const c = cur;
    if (!c) return;
    const { pop, ring, arrow } = c;
    const vw = window.innerWidth;
    const vv = window.visualViewport;
    const vy = vv ? vv.offsetTop : 0;
    const vh = vv ? vv.height : window.innerHeight;
    const narrow = vw < 640;
    const el = c.el && vis(c.el) ? c.el : null;
    const host = el && c.step && c.step.host ? (c.step.host(c.ctx) || null) : null;
    const hidden = !!el && covered(el, host);
    const overlay = document.querySelector(OVERLAYS);
    // 文字を打っている：指で操作する機器で、文字の欄にいて、画面のキーボードが出ているか、この手順で打ち始めたとき。
    // （本文の画面は、開くと本文の欄に入るが、指で押すまでキーボードは出ない。そのときは、ふつうの吹き出しのまま）
    const fe = touch() && c.state !== 'end' && textEntry(document.activeElement) ? document.activeElement : null;
    const kb = !!fe && kbdOpen();
    const typing = !!fe && (kb || c.lastInput >= c.t0);
    const typingHere = typing && el && (el === fe || el.contains(fe));
    // 輪：指し示す所が見えているときだけ（そこで文字を打っている間は出さない）
    const showRing = !!el && !hidden && !typingHere && c.state !== 'end' && !c.away;
    ring.hidden = !showRing;
    if (!showRing) ring.classList.remove('ok');
    // 指し示す所の範囲（手順によっては、見えている所だけ）
    const rectOf = (x) => { try { return (c.step && c.step.rect && c.step.rect(x, c.ctx)) || x.getBoundingClientRect(); } catch (e) { return x.getBoundingClientRect(); } };
    if (showRing) {
      const r = rectOf(el);
      const pad = 4;
      const x0 = Math.max(2, r.left - pad); const y0 = Math.max(2, r.top - pad);
      const x1 = Math.min(vw - 2, r.right + pad); const y1 = Math.min(window.innerHeight - 2, r.bottom + pad);
      Object.assign(ring.style, { left: x0 + 'px', top: y0 + 'px', width: Math.max(0, x1 - x0) + 'px', height: Math.max(0, y1 - y0) + 'px' });
    }
    // 小さくたたむ（ダイアログの下に隠れたとき）／文字を打つ間の小さな吹き出し
    const autoMin = (c.state === 'doing' || c.state === 'info') && !c.away && ((el && hidden && overlay) || (!el && overlay && !overlay.contains(pop)));
    const min = c.userMin === true || (!c.userOpen && autoMin && c.state !== 'success');
    // 打っている最中（この手順で打ち始めてから、手を止めて6秒たつまで）は、見出しだけの細い帯にして、書いている所を隠さない。
    // 手を止めると、説明（と助言）をまた出す
    const working = c.state === 'doing' || c.state === 'check';
    const typingSt = typingStep(c.step);
    // スマートフォンでキーボードが出ている間の、文字を打つ手順：手を止めても広げず、ひとことだけの1行の帯にする（押すと全部を読める）。
    // キーボードで画面の半分が隠れるので、残りの半分は書いている所に使ってもらう
    const bar = !min && kb && narrow && typingSt && !c.userOpen && !c.away && (working || c.state === 'success');
    const slim = !min && !bar && typing && !c.userOpen && working && !c.away && c.lastInput >= c.t0 && Date.now() - c.lastInput < 6000;
    pop.classList.toggle('min', min);
    pop.classList.toggle('slim', slim);
    pop.classList.toggle('kbd', bar);
    pop.classList.toggle('compact', !min && !slim && !bar && typing && (!c.userOpen || kb));
    pop.classList.toggle('docked', narrow);
    pop.classList.toggle('has-hint', !!c.hintBox && !c.hintBox.hidden && pop.contains(c.hintBox));
    const mb = pop.querySelector('.tour-min-btn');
    if (mb) {
      const t = min ? '広げる' : '小さくする';
      if (mb.title !== t) { mb.title = t; mb.setAttribute('aria-label', t); mb.setAttribute('aria-expanded', String(!min)); UI.clear(mb); mb.appendChild(icon(min ? 'expand' : 'minus')); }
    }
    const pw = pop.offsetWidth; const ph = pop.offsetHeight;
    // スマートフォンの下の列（画面を切り替える列）は覆わない。案内のない課題やレッスンの終わりでも、列から画面を切り替えられるように
    const floorY = usable().bottom;
    const topY = vy + EDGE; const botY = floorY - EDGE - ph;
    let left; let top; let side = '';
    const r = el && !hidden ? rectOf(el) : null;
    let keep = null;
    try { keep = (c.step && c.step.keep && c.step.keep(c.ctx)) || null; } catch (e) { keep = null; }
    if (c.state === 'end') {
      left = narrow ? EDGE : (vw - pw) / 2;
      top = narrow ? botY : Math.max(topY, vy + (vh - ph) / 2);
    } else if (narrow && typing) {
      // 文字を打っている間：書いている所（カーソルのある行と、その前の行。小さな欄なら欄そのもの）・押す所・このあと押す物を隠さない所に置く。
      // ふだんはキーボードのすぐ上（見えている所の下の端）。そこが書いている所に重なるときは、上の端など、重ならない所へ。
      // 一度置いた所は、そこが何かに重なるまで動かさない（1文字打つたびに、上へ下へと動かないように）
      left = EDGE;
      const zone = writingZone(fe, { top: vy, bottom: floorY });
      const tgt = r && !typingHere ? r : null;
      const hits = (a, t) => !!a && a.bottom > t - 4 && a.top < t + ph + 4;
      const cands = [['bottom', botY], ['top', topY]];
      if (zone) cands.push(['over', zone.top - GAP - ph], ['under', zone.bottom + GAP]);
      if (tgt) cands.push(['below', tgt.bottom + GAP], ['above', tgt.top - GAP - ph]);
      // 文字を打つ手順：書いている所を隠さないことを先に。打たない手順（ボタンを押す など）：押す所を隠さないことを先に
      const zc = typingSt ? 100 : 20; const tc = typingSt ? 30 : 100;
      let best = null;
      cands.forEach(([k, t], n) => {
        const y = Math.max(topY, Math.min(t, botY));
        const cost = (hits(zone, y) ? zc : 0) + (hits(tgt, y) ? tc : 0) + (hits(keep, y) ? 10 : 0) + n - (k === c.typeAt ? 5 : 0);
        if (!best || cost < best.cost) best = { k, y, cost };
      });
      c.typeAt = best.k;
      top = best.y;
      // 押す所が吹き出しの外にあれば、矢印でその向きを指す（帯のときは、輪だけで示す）
      if (tgt && !slim && !bar) side = tgt.bottom <= top - 2 ? 'below' : tgt.top >= top + ph + 2 ? 'above' : '';
    } else if (narrow) {
      left = EDGE;
      // 隠さない所：押す所（ボタンなど）
      const avoid = r;
      // ダイアログは下から出るので、吹き出しは上に。プレビューは上に切り替えのボタンが並ぶので、下に（「縦書き・横書きを切り替え…」の所を隠さない）
      if (!avoid) top = overlay && !overlay.classList.contains('pv-overlay') ? topY : botY;
      else {
        const hitTop = avoid.top < topY + ph + GAP && avoid.bottom > topY;
        const hitBot = avoid.bottom > botY - GAP && avoid.top < botY + ph;
        if (!hitBot) top = botY; else if (!hitTop) top = topY;
        else if (writable(el)) top = botY; // 書く所（本文の紙など）：書き始める上の方を見せる
        else top = (avoid.top + avoid.bottom) / 2 > vy + vh / 2 ? topY : botY;
        // 手順が「隠さないで」という所（このあと押す物など）を覆うなら、指す所のすぐ上か、すぐ下に置く
        const covers = (t) => !!keep && keep.bottom > t - 4 && keep.top < t + ph + 4;
        if (covers(top)) {
          const above = avoid.top - GAP - ph;
          const below = avoid.bottom + GAP;
          if (above >= topY && !covers(above)) top = above;
          else if (below <= botY && !covers(below)) top = below;
        }
        // 指し示す所が吹き出しの外にあれば、矢印で指す
        if (top === botY && r.bottom <= botY - 4) side = 'below';
        else if (top === topY && r.top >= topY + ph + 4) side = 'above';
        else if (top === botY && r.top >= botY + ph) side = 'above'; // 下の列のボタン：すぐ上から指す
        else if (top !== topY && top !== botY) side = r.top >= top + ph ? 'above' : 'below'; // 指す所のすぐ上・すぐ下に置いたとき
      }
    } else if (min || !r) {
      // 指し示す所がない・隠れている：右下に
      left = vw - pw - 16;
      top = botY - 8;
    } else {
      const ix0 = Math.max(4, r.left - 6); const ix1 = Math.min(vw - 4, r.right + 6);
      const iy0 = Math.max(4, r.top - 6); const iy1 = Math.min(window.innerHeight - 4, r.bottom + 6);
      const atX = () => Math.min(Math.max(EDGE + 4, (ix0 + ix1) / 2 - pw / 2), vw - pw - EDGE - 4);
      const atY = () => Math.min(Math.max(EDGE + 4, (iy0 + iy1) / 2 - ph / 2), window.innerHeight - ph - EDGE - 4);
      if (window.innerHeight - iy1 >= ph + GAP + EDGE) { side = 'below'; top = iy1 + GAP; left = atX(); } else if (iy0 >= ph + GAP + EDGE) { side = 'above'; top = iy0 - GAP - ph; left = atX(); } else if (vw - ix1 >= pw + GAP + EDGE) { side = 'right'; left = ix1 + GAP; top = atY(); } else if (ix0 >= pw + GAP + EDGE) { side = 'left'; left = ix0 - GAP - pw; top = atY(); } else {
        // 大きな所（本文など）：画面の四隅のうち、その所にいちばん重ならない所に（同じなら右下）
        const H = window.innerHeight;
        let best = null;
        for (const [x, y] of [[vw - pw - 16, H - ph - 16], [vw - pw - 16, 60], [16, H - ph - 16], [16, 60]]) {
          const ov = Math.max(0, Math.min(x + pw, ix1) - Math.max(x, ix0)) * Math.max(0, Math.min(y + ph, iy1) - Math.max(y, iy0));
          if (!best || ov < best.ov - 1) best = { x, y, ov };
        }
        left = best.x; top = best.y;
      }
    }
    pop.style.left = Math.round(left) + 'px';
    pop.style.top = Math.round(top) + 'px';
    // 矢印は、指し示す所の真ん中を指す（吹き出しの角の丸みは避ける）
    const showArrow = !!side && !!r && !min && showRing;
    arrow.hidden = !showArrow;
    arrow.className = 'tour-arrow' + (showArrow ? ' ' + side : '');
    if (showArrow) {
      const aw = arrow.offsetWidth || 14;
      if (side === 'below' || side === 'above') {
        arrow.style.left = Math.min(Math.max(16, (r.left + r.right) / 2 - left - aw / 2), pw - 16 - aw) + 'px';
        arrow.style.top = '';
      } else {
        arrow.style.top = Math.min(Math.max(16, (r.top + r.bottom) / 2 - top - aw / 2), ph - 16 - aw) + 'px';
        arrow.style.left = '';
      }
    }
  }

  // ───── はじめて開いたとき ─────
  /** ようこそ（または、案内を新しくしたお知らせ）。練習を始めるか、あとにするかを選んでもらう。true＝始める */
  /**
   * ようこそ（または、案内を新しくしたお知らせ）。1分の練習を始めるか、あとにするかを選んでもらう。true＝始める。
   * Apple HIG「Onboarding」：短く、楽しく、とばせるように（a flow that's fast, fun, and optional）。
   * たくさん覚えさせない（doesn't require people to memorize a lot of information）ので、レッスンの一覧は並べない
   */
  async function welcome(renewed) {
    // 自分の作品がある端末（前の版から使っている人）にも、「新しくしました」と知らせる
    let hasWorks = false;
    try { hasWorks = (await NS.Store.listProjects()).some((m) => m.id !== practiceId() && m.title !== PTITLE && !/（サンプル）$/.test(m.title || '')); } catch (e) { hasWorks = false; }
    const again = !!renewed || hasWorks;
    return new Promise((resolve) => {
      const layer = h('div', { class: 'tour-layer' });
      const catcher = h('div', { class: 'tour-catch dim' });
      const pop = h('div', { class: 'tour-pop tour-welcome-pop', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'tour-welcome-title' });
      const finish = (go) => {
        document.removeEventListener('keydown', onKey, true);
        window.removeEventListener('resize', put);
        layer.remove();
        document.documentElement.classList.remove('touring');
        if (!go) UI.toast(`使い方の練習は、${whereHelp()}からいつでも始められます`, 'info');
        resolve(go);
      };
      const onKey = (e) => {
        if (document.querySelector('.modal-overlay')) return;
        if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); finish(false); } else if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); e.stopPropagation(); finish(true); }
      };
      const goBtn = btn('1分で試す', { primary: true, icon: 'play', class: 'tour-next', onClick: () => finish(true) });
      const tipsLine = 'ほかの機能（添削・設定資料・地図など）は、はじめて開いたときに、短いヒントで使い方を知らせます。';
      // 名前を変えたことも、前から使っている人にはここで知らせる（js/app.js の renameNotice。帯は出さない）
      const renamed = !!(NS.App && NS.App.renameNotice);
      pop.append(
        h('h3', { class: 'tour-title', id: 'tour-welcome-title' }, renamed ? '名前と使い方の案内を新しくしました' : again ? '使い方の案内を新しくしました' : 'ようこそ「夢筆（ゆめふで）」へ'),
        h('div', { class: 'tour-text' },
          renamed ? h('p', { class: 'tour-renamed' }, 'アプリの名前を「', h('ruby', null, '夢筆', h('rt', null, 'ゆめふで')), '」に変えました（前の名前は「綴り」）。作品と設定は、そのままです。') : null,
          again
            ? [h('p', null, '最初の練習を、1分で終わる短いものにしました。スマートフォンで文字を打っている間は、案内が1行の帯になり、書いている所を隠しません。'),
              h('p', null, tipsLine + '（いらなければ止められます）')]
            : [h('p', null, '小説を書くためのアプリです。まず1分だけ、実際に書いてみましょう。'),
              h('p', null, tipsLine)],
          h('p', { class: 'muted' }, '練習用の作品「練習帳」の中で試すので、あなたの作品や設定は変わりません。くわしいレッスンは、' + whereHelp() + 'からいつでもできます。')),
        h('div', { class: 'tour-actions' },
          btn('あとで', { ghost: true, class: 'tour-later', onClick: () => finish(false) }),
          goBtn));
      layer.append(catcher, pop);
      catcher.addEventListener('click', () => { goBtn.classList.remove('nudge'); void goBtn.offsetWidth; goBtn.classList.add('nudge'); });
      document.body.appendChild(layer);
      document.documentElement.classList.add('touring');
      const put = () => {
        pop.classList.toggle('docked', window.innerWidth < 640);
        pop.style.left = Math.max(8, (window.innerWidth - pop.offsetWidth) / 2) + 'px';
        pop.style.top = Math.max(8, (window.innerHeight - pop.offsetHeight) / 2) + 'px';
      };
      put();
      document.addEventListener('keydown', onKey, true);
      window.addEventListener('resize', put);
      setTimeout(() => goBtn.focus(), 0);
    });
  }

  // ───── 「使い方」の一覧 ─────
  const FAQ = [
    ['練習帳とは？', '使い方のレッスンで使う、練習用の作品です。レッスンの中で書いたものは練習帳に入り、あなたの作品は変わりません。いらなくなったら、作品の一覧の「…」か、この画面の「練習帳をごみ箱へ」で消せます（ごみ箱から30日間は戻せます）。'],
    ['データはどこに保存されますか？', 'この端末のブラウザの中です（外へは送られません）。ブラウザのデータを消すと作品も消えるので、「↓」メニューの「バックアップ」でときどき書き出してください。パソコンの Chrome・Edge なら、設定の「データ」で選んだフォルダへ自動でバックアップすることもできます。別の端末へは、バックアップを読み込めば移せます。'],
    ['ほかの人に作品を見られないようにできますか？', '設定の「セキュリティ」で「メールアドレスでログインする」を選ぶと、ほかのアプリのように、メールアドレスとパスワードを同じ画面で入れてログインする形にできます（「パスワードでロックする」なら、パスワードだけ）。この端末の作品を、その2つ（またはパスワード）から作った鍵で暗号化して保存し、開くたびにログインを求めます。しばらく使わないと自動でログアウト（ロック）し（時間は選べます）、横のメニューの「ログアウト」「ロック」（スマートフォンでは作品の一覧のボタン）で、すぐにもできます。夢筆にはサーバーがないので、メールアドレスはどこにも送らず、この端末の中だけのログインです。メールアドレスとパスワードはそのままの形では保存しないので、忘れると誰にも開けません。先にバックアップを書き出しておいてください。'],
    ['AIは必要ですか？', 'なくても、添削・設定チェック・地図・生物の図など、ほとんどの機能が使えます。AIの添削や相談を使うときだけ、設定で Anthropic の APIキーを入れます。'],
    ['スマートフォンでも使えますか？', 'はい。画面の幅に合わせて並びが変わります。「アプリとして入れる」を選ぶと、ホーム画面から開け、オフラインでも使えます。'],
    ['ルビや傍点はどう書きますか？', 'ルビは |漢字《かんじ》、傍点は《《強調》》です（カクヨムと同じ書き方。親文字は20字・ルビは50字まで）。執筆画面の上の「ルビ」「傍点」のボタンでも入れられます。ルビにしない「《」そのものは ｜《 と書きます。投稿サイトに出すときは「投稿サイト用に書き出す」で、なろう・アルファポリス・pixiv の書き方に変換できます。'],
    ['スペースキーで入る空白の幅は？', '本文やメモなど文章を書く欄では、スペースキーで全角の空白（　）が入ります（段落頭の字下げや、文中の「！」「？」の後に）。英数字のすぐ後（New York など）は半角のまま、Shift＋スペースでいつでも半角です。設定の「表示・入力」で切り替えられます。'],
    ['書いた小説を採点できますか？', () => {
      const works = (NS.Scoring && NS.Scoring.WORKS) || [];
      const light = works.filter((w) => w.kind === 'light').length;
      return '画面の上のトロフィーの形のボタンで、「面白さ」「奇抜さ」「売れるか」を10点満点（小数1けた）で採点します。「売れるか」が5.0点以上なら「売れる可能性あり」です。すぐ出る採点は、文章の形から数えた目安（この端末の中だけで計算）。「項目ごとの内訳」で、細かい項目ごとに、どこで点が取れて、どこで引かれたかが分かります。AI の APIキーがあれば、Claude に原稿を読んでもらい、理由つきでくわしく採点できます。'
        + '基準には、本屋大賞・直木賞などの受賞作や、部数の大きいライトノベルなど、いろいろなジャンルの人気作' + (works.length ? `${works.length}作（ライトノベル・Web 発は${light}作）` : '') + 'を使っています（一覧は、採点の画面の「基準にした人気作」）。';
    }],
    ['書いた原稿を応募や投稿に使うには？', '「↓」メニューから、投稿サイト用のテキスト、Word（応募書式）、電子書籍（EPUB）、原稿用紙での印刷ができます。'],
  ];
  // キー操作の一覧（パソコン。Mac は Ctrl の代わりに ⌘）
  const KEYS = [
    ['執筆', [['Ctrl+S', '今すぐ保存（ふだんは自動で保存されます）'], ['Ctrl+F', '検索・置換'], ['Enter / Shift+Enter', '検索：次へ・前へ'], ['Esc', '検索を閉じる・集中モードを終える'], ['スペース', '全角の空白（　）。英数字のすぐ後は半角'], ['Shift+スペース', '半角の空白']]],
    ['アイデア帳', [['Ctrl+Enter', '書いたアイデアをメモする']]],
    ['プレビュー・ダイアログ', [['Esc', '閉じる']]],
    ['地図', [['V・H・B・N…', '道具を切り替える（地図の画面の ? で一覧）'], ['Ctrl+Z / Ctrl+Y', '元に戻す・やり直す'], ['Delete', '選んだものを消す'], ['スペース+ドラッグ', '地図を動かす'], ['0', '全体を表示']]],
  ];
  function keysPane() {
    return h('div', { class: 'kbd-grid tour-keys' }, KEYS.map(([title, rows]) => h('section', null,
      h('h3', { class: 'panel-h' }, title),
      h('table', { class: 'kbd-table' }, h('tbody', null, rows.map(([k, d]) => h('tr', null,
        h('td', null, k.split(' / ').map((x, i) => [i ? ' / ' : '', h('kbd', null, x)])), h('td', null, d))))))));
  }

  function menu() {
    const d = done();
    // 次はこれ：まだ何も練習していなければ 1分の練習、そうでなければ、まだのレッスンのいちばん上
    const nextId = !d.includes(FIRST) && !ORDER.some((k) => d.includes(k)) ? FIRST : ORDER.find((k) => !d.includes(k));
    let close = null;
    const item = (id, no, lead) => {
      const L = LESSONS[id];
      const isDone = d.includes(id);
      return h('button', {
        type: 'button', class: 'tour-item' + (isDone ? ' done' : '') + (id === nextId ? ' next' : ''),
        onclick: () => { close(); start(id); },
      },
      h('span', { class: 'tour-item-icon' }, isDone ? icon('check', 18) : lead ? icon('play', 18) : no ? h('span', { class: 'tour-item-no' }, String(no)) : icon('eye', 18)),
      h('span', { class: 'tour-item-text' },
        h('strong', null, L.title, h('span', { class: 'tour-item-min small muted' }, `約${L.minutes}分`), isDone ? h('span', { class: 'tour-item-badge done' }, '終えた') : id === nextId ? h('span', { class: 'tour-item-badge' }, '次はこれ') : null),
        h('span', { class: 'small muted' }, L.desc)));
    };
    const doneN = ORDER.filter((k) => d.includes(k)).length;
    const practiceRow = h('div', { class: 'row wrap tour-practice-row' });
    const faq = h('div', { class: 'tour-faq' }, FAQ.map(([qq, a]) => h('details', null, h('summary', null, qq), h('p', { class: 'small' }, typeof a === 'function' ? a() : a))));
    // その場のヒント（js/tips.js）：出す・出さない、もう一度はじめから
    let tipsBox = null;
    if (NS.Tips) {
      const cb = h('input', { type: 'checkbox', class: 'tips-toggle', checked: NS.Tips.enabled(), onchange: () => NS.Tips.setEnabled(cb.checked) });
      tipsBox = h('div', { class: 'tour-tips-box' },
        h('label', { class: 'rule-row' }, cb,
          h('span', { class: 'rule-text' }, h('strong', null, 'その場のヒントを出す'),
            h('span', { class: 'muted small' }, '画面をはじめて開いたときに、使い方を短いヒントで知らせます（その所は輪で囲みます。1回に1つ。キーボードが出ている間や、練習の間は出しません）。'))),
        h('div', { class: 'row' }, btn('ヒントをもう一度はじめから出す', { small: true, ghost: true, icon: 'bulb', class: 'tips-reset', onClick: () => {
          NS.Tips.reset();
          cb.checked = true;
          UI.toast('ヒントを、もう一度はじめから出します（作品や設定は変わりません）');
        } })));
    }
    close = UI.modal({
      title: '使い方',
      body: h('div', { class: 'stack' },
        h('div', { class: 'tour-list tour-first' }, item(FIRST, 0, true)),
        tipsBox,
        h('h3', { class: 'form-section' }, 'くわしいレッスン'),
        h('p', { class: 'small muted' }, '練習用の作品「練習帳」を開いて、実際に操作しながら1つずつ案内します（あなたの作品は変わりません）。できたら自動で次へ進みます。うまくいかないときは「お手本」で、代わりにやって見せます。'),
        h('div', { class: 'tour-progress' },
          h('span', { class: 'small' }, `体験レッスン　${doneN} / ${ORDER.length} 終えた`),
          h('span', { class: 'meter' }, h('span', { style: { width: Math.round(doneN / ORDER.length * 100) + '%' } }))),
        h('div', { class: 'tour-list' }, ORDER.map((id, k) => item(id, k + 1))),
        practiceRow,
        h('h3', { class: 'form-section' }, '見学ツアー（サンプル作品で、くわしい機能を見て回る）'),
        h('div', { class: 'tour-list' }, TOURS_ORDER.map((id) => item(id, 0))),
        h('h3', { class: 'form-section' }, 'よくある質問'),
        faq,
        h('details', { class: 'tour-keys-box' }, h('summary', null, 'キー操作の一覧（パソコン。Mac は Ctrl の代わりに ⌘）'), keysPane()),
        h('div', { class: 'tour-feedback' },
          h('p', { class: 'small' }, '分かりにくかった所や、ほしい説明があれば、教えてください。Google フォームが、新しいタブで開きます。'),
          A().feedbackLink({ small: true }))),
    });
    // 練習帳があれば、開く・ごみ箱へ のボタンを出す
    (async () => {
      const id = practiceId();
      if (!id) return;
      const list = await NS.Store.listProjects();
      if (!list.some((m) => m.id === id)) return;
      practiceRow.append(
        btn('練習帳を開く', { small: true, ghost: true, icon: 'book', onClick: async () => { close(); await openPractice(); } }),
        btn('練習帳をごみ箱へ', { small: true, ghost: true, icon: 'trash', class: 'tour-trash', onClick: async () => { if (await trashPractice()) { close(); } } }));
    })().catch(() => { /* なし */ });
  }

  NS.Tour = {
    start, stop, menu, done, FIRST, ORDER, TOURS_ORDER, LESSONS,
    TOURS: LESSONS,
    isActive: () => !!cur,
    /** テスト用：いまの手順（レッスン・番号・様子） */
    state: () => (cur ? { id: cur.id, i: cur.i, n: cur.L.steps.length, kind: cur.state, title: cur.step ? pick(cur.step.title, cur.ctx) : null } : null),
    practiceId, isPractice,
  };
})(window.Tsuzuri = window.Tsuzuri || {});
