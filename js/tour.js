/*
 * 綴り — 使い方ツアー（画面の一部を明るく照らし、吹き出しで順に案内する）
 * ツアーはサンプル作品の上で行う。案内のあいだ作品の中身は変えない（画面の切り替えと、パネルのタブを開くだけ）。
 */
(function (NS) {
  'use strict';
  const UI = NS.UI;
  const { h, btn, icon } = UI;
  const A = () => NS.App;
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  /** 見えている要素だけを返す */
  const vis = (el) => (el && el.getClientRects().length && el.offsetParent !== null ? el : null);
  const q = (sel) => vis(document.querySelector(sel));
  const byText = (sel, text) => Array.from(document.querySelectorAll(sel)).find((el) => el.textContent.includes(text) && vis(el)) || null;
  const byTitle = (t) => vis(document.querySelector(`[title^="${t}"]`));
  const click = (el) => { if (el) el.click(); };
  async function waitFor(fn, ms) {
    const t0 = Date.now();
    for (;;) {
      let v = null;
      try { v = fn(); } catch (e) { v = null; }
      if (v || Date.now() - t0 > (ms || 2000)) return v || null;
      await wait(60);
    }
  }
  // サンプル作品の項目（名前の頭が合えばよい：「リオ」→「リオ・アルベイン」）
  const sampleEntry = (name) => { const p = A().project; return p ? (p.entries.find((e) => e.name === name) || p.entries.find((e) => e.name.startsWith(name))) : null; };
  // 画面の並びと操作のしかたに合わせて、案内の言い方を変える（css の幅の区切りと同じ）
  const mq = (q) => typeof window.matchMedia === 'function' && window.matchMedia(q).matches;
  const navBottom = () => mq('(max-width: 759px)'); // 画面を切り替える列が下にある
  const drawers = () => mq('(max-width: 899px)'); // 話の一覧・パネルは引き出し
  const touch = () => mq('(pointer: coarse)'); // 指で操作する
  const pick = (v) => (typeof v === 'function' ? v() : v);

  /** 狭い画面で閉じている引き出し（話の一覧・パネル・地図の詳細）を、案内のあいだだけ開く */
  const toggleBy = (t) => () => click(byTitle(t));
  const REVEAL = {
    chapters: { open: toggleBy('話の一覧を表示/隠す'), close: toggleBy('話の一覧を表示/隠す') },
    panel: { open: toggleBy('添削パネルを表示/隠す'), close: toggleBy('添削パネルを表示/隠す') },
    mapSheet: { open: toggleBy('パネルを表示/隠す'), close: toggleBy('パネルを表示/隠す') },
  };

  // ───── ツアーの中身 ─────
  const TOURS = {
    intro: {
      title: 'はじめての方へ（全体の流れ）',
      desc: '画面の切り替え方、書く・調べる・保存する場所をひと回り案内します（約1分）',
      steps: [
        { route: 'write', el: () => q('#sidebar'), title: '画面の切り替え', text: () => (navBottom() ? 'いちばん下の列' : '左の列') + 'で画面を切り替えます。\n作品（一覧）・執筆・設定資料・アイデア・プロット・地図' + (navBottom() ? '・設定' : '') + '。\nいまはサンプル作品「星降る王国の見習い騎士」を開いています。自由に触ってかまいません。' },
        { route: 'write', reveal: 'chapters', el: () => q('.chapters'), title: '話の一覧', text: () => '作品は「話」に分かれています。押すとその話を開き、＋で新しい話を足せます。' + (touch() ? '順番は、話の「…」から上へ・下へ動かせます。' : 'ドラッグで順番を入れ替えられます。') + (drawers() ? '\nこの一覧は、本文の左上のボタンで開け閉めします。' : '') },
        { route: 'write', el: () => q('.editor-sheet'), title: '本文を書く', text: () => 'ここに本文を書きます。書いたそばから自動で保存されます。\n波線は添削や設定チェックの指摘で、' + (touch() ? '押す' : 'クリックする') + 'と直し方の案が出ます。ルビは |漢字《かんじ》、傍点は《《強調》》と書けます。' },
        { route: 'write', reveal: 'panel', el: () => q('.side-panel'), title: '添削・設定チェック・資料', text: () => (drawers() ? 'このパネル（本文の上の列の、いちばん右のボタンで開け閉め）' : '右のパネル') + 'で、文章の添削、設定との食い違い（年齢・髪の色・一人称・呼び方など）、いま書いている話に出てくる人物や場所の資料を見られます。' },
        { route: 'write', el: () => q('#save-state'), title: '保存', text: '「保存済み」と出ていれば、保存はすんでいます。データはこの端末のブラウザの中に自動で保存されます（外へは送られません）。' },
        { route: 'write', el: () => byTitle('書き出し・バックアップ'), title: '書き出し・バックアップ', text: '投稿サイト用のテキスト、電子書籍（EPUB）、Word、原稿用紙での印刷、設定資料集の印刷はここから。\nブラウザのデータが消えると作品も消えるので、ときどき「バックアップ」を書き出しておきましょう。' },
        { route: 'lore', el: () => q('.lore-tabs'), title: '設定資料', text: '人物・場所・用語・組織・生物・世界観ルール・年表をまとめておく所です。ここに書いた設定と本文の食い違いを、執筆画面で知らせます。' },
        { route: 'map', el: () => q('.map-stage'), title: '空想地図', text: '物語の世界の地図を描けます。設定資料の場所や生物とつながり、旅の日数や物語の足どりも分かります。' },
        { route: 'map', el: () => q('.nav-settings'), title: '設定', text: '文字の大きさ・色の濃さ（ダークモード）・AIの設定（APIキー）などはここで変えます。AIは使わなくても、ほとんどの機能が使えます。' },
        { route: 'map', el: () => q('.nav-help') || q('.nav-settings'), title: 'もっと知りたいとき', text: () => (navBottom() ? 'このツアーは「設定」の中の「使い方」や、作品一覧の「使い方を見る」から、いつでも見られます。' : 'このツアーは左の列の「使い方」から、いつでも見られます。') + '\n執筆・設定資料・生物の図・地図の、くわしいツアーもあります。', last: true },
      ],
    },
    write: {
      title: '執筆の画面',
      desc: '本文の書き方、記号・ルビ、プレビュー、縦書き、添削と設定チェック、資料の見方',
      steps: [
        { route: 'write', reveal: 'chapters', el: () => q('.chapters'), title: '話の一覧', text: '話を押すと開きます。＋で話を足し、↑のマークで .txt や .md の原稿を取り込めます。消した話は30日間ごみ箱に残ります。' },
        { route: 'write', el: () => q('.chapter-title-input'), title: '話のタイトル', text: '話の名前です。目次や書き出しにも使われます。' },
        { route: 'write', el: () => q('.editor-toolbar .toolbar-group'), title: '記号・ルビ・傍点', text: '「」『』……――を入れたり、選んだ言葉にルビ・傍点を付けたりできます。' },
        { route: 'write', el: () => document.querySelectorAll('.editor-toolbar .toolbar-group')[1] && vis(document.querySelectorAll('.editor-toolbar .toolbar-group')[1]), title: '便利なボタン', text: '左から：検索・置換、プレビュー（縦書きの本の見え方）、辞書、読み上げ、版の保存と比較、縦書きで書く、集中モード、パネルの表示。' },
        { route: 'write', el: () => q('.editor-sheet'), title: '本文', text: '段落の頭は全角スペース、会話は「」で。\n指摘のある所には波線が付き、押すと直し方の案が出ます。' },
        { route: 'write', reveal: 'panel', prep: () => click(document.querySelector('.panel-tabs [data-tab="proof"]')), el: () => q('.side-panel'), title: '添削', text: '誤字や重ね言葉（「頭痛が痛い」など）、ら抜き言葉、長すぎる文などを見つけます。「直す」でそのまま直せます。' },
        { route: 'write', reveal: 'panel', prep: () => click(document.querySelector('.panel-tabs [data-tab="cons"]')), el: () => q('.side-panel'), title: '設定チェック', text: '設定資料と本文の食い違いを探します。年齢・髪や瞳の色・一人称・呼び方・死んだはずの人物の登場・この世界にない言葉・通貨や単位など。' },
        { route: 'write', reveal: 'panel', prep: () => click(document.querySelector('.panel-tabs [data-tab="ref"]')), el: () => q('.side-panel'), title: '資料', text: 'いま開いている話に出てくる人物・場所・生物を、多く出てくる順に並べます。書きながら設定を見返せます。' },
        { route: 'write', reveal: 'panel', prep: () => click(document.querySelector('.panel-tabs [data-tab="stats"]')), el: () => q('.side-panel'), title: '統計と目標', text: '文字数・原稿用紙の枚数・会話の割合・1日の目標などです。下の帯にも今日書いた文字数が出ます。', last: true },
      ],
    },
    lore: {
      title: '設定資料',
      desc: '人物・場所などの登録、出番表、相関図、世界観ルール、年表',
      steps: [
        { route: 'lore', params: () => { const e = sampleEntry('セレナ') || sampleEntry('リオ'); return e ? { id: e.id } : {}; }, el: () => q('.lore-tabs'), title: '分類', text: '人物・場所・用語・組織・生物と、相関図・世界観ルール・年表・出番表のタブがあります。' },
        { route: 'lore', params: () => ({}), el: () => q('.lore-list-pane'), title: '一覧と追加', text: '「追加」で新しい項目を作ります。「名前を考える」で、和風・西洋風などの名前の候補も出せます。' },
        { route: 'lore', params: () => { const e = sampleEntry('セレナ') || sampleEntry('リオ'); return e ? { id: e.id } : {}; }, el: () => q('.lore-detail'), title: '項目の中身', text: '年齢・一人称・髪や瞳の色など、印のある欄は本文と照らし合わせます。関係と呼び方を書くと、台詞の呼び方の食い違いにも気づきます。自分で描いた絵（立ち絵）も貼れ、相関図や資料にも出ます。' },
        { route: 'lore', params: () => { const e = sampleEntry('セレナ') || sampleEntry('リオ'); return e ? { id: e.id } : {}; }, el: () => byText('.lore-detail .form-section', '台詞集'), title: '台詞集', text: 'その人物の台詞を話ごとに集めます。口調や一人称のぶれを読み比べられます。' },
        { route: 'lore', prep: () => click(byText('.lore-tab', '出番表')), el: () => q('.cast-pane'), title: '出番表', text: 'だれが、どの話に何回出てくるかの表です。退場したあとに名前が出る話は赤く示します。' },
        { route: 'lore', prep: () => click(byText('.lore-tab', '相関図')), el: () => q('.lore-detail'), title: '相関図', text: () => '人物どうしの関係を図にします。' + (touch() ? '人物を指で動かして配置を変え' : 'ドラッグで配置を変え') + '、PNG で保存できます。' },
        { route: 'lore', prep: () => click(byText('.lore-tab', '世界観')), el: () => q('.lore-detail'), title: '世界観ルール', text: '舞台（日本・地球・別の惑星）や、惑星の重力・大気・月日、通貨・単位・暦・文明の水準・この世界にない言葉などを決めると、本文の「円」「メートル」「月が二つ」や、設定どうしの食い違い（大気がないのに息をする生き物など）に気づけます。' },
        { route: 'lore', prep: () => click(byText('.lore-tab', '年表')), el: () => q('.timeline') || q('.lore-detail'), title: '年表', text: '出来事を並べます。「王国暦312年」のように年を書くと、出来事の間（「15年後」など）を自動で出し、時期の順に並べ替えられます。場所を選ぶと地図にも印が立ちます。', last: true },
      ],
    },
    creature: {
      title: '生物の図',
      desc: '竜や魔獣の大きさの図、自分で描いた絵を貼る、書き込み、生態、大きさくらべ',
      steps: [
        { route: 'lore', params: () => { const e = sampleEntry('星喰らいの黒竜'); return e ? { id: e.id } : {}; }, el: () => q('.creature-fig .cf-stage'), title: '姿の図', text: '「全長」などの大きさの設定から、人や乗り物と並べた図を描きます。「旅客機ほど」「象の3倍」「五十歩」のような書き方でもかまいません。' },
        { route: 'lore', el: () => q('.cf-art'), title: '自分で描いた絵を貼る', text: () => (touch() ? '「自分の絵を貼る」で画像を選ぶか、コピーした絵を「コピーした絵を貼る」で貼れます。' : '画像ファイルを選ぶか、図の枠に落とすか、図の上で Ctrl+V で貼れます。') + '白い紙の背景は自動で透明にし、設定の大きさで並べます。' },
        { route: 'lore', el: () => byText('.cf-actions button', '書き込み'), title: '書き込み', text: '図の上を押して、番号つきの説明（「霧を吸って光る目」など）を書き込めます。PNG で保存すると説明も図の下に並びます。' },
        { route: 'lore', el: () => { const f = byText('.lore-detail .field', '全長'); return f; }, title: '大きさ', text: '全長・高さ・翼を広げた幅・体重。図の大きさになり、本文の「全長十メートルの黒竜」のような描写とも照らし合わせます。' },
        { route: 'lore', el: () => byText('.lore-detail .form-section', '生態'), title: '生態', text: '活動する時間、群れ、繁殖、季節の行動、鳴き声、体のしくみなどを書けます。AIに案を出してもらうこともできます（任意）。' },
        { route: 'lore', el: () => byText('.lore-detail .form-section', '地図'), title: '地図とつなぐ', text: '生物は地図の素材として置け、地図で囲んだ範囲を「すみか」にできます。「すみか」の欄に地図の地名があれば、ボタン1つでそのまわりをすみかにできます。' },
        { route: 'lore', params: () => ({}), el: () => byText('.lore-list-pane button', '大きさくらべ'), title: '大きさくらべ', text: '作品の生物ぜんぶと人を、同じ縮尺で小さい順に並べた図を出します。', last: true },
      ],
    },
    map: {
      title: '空想地図',
      desc: '道具の使い方、地名、物語の足どり、到達圏（何日で行けるか）、書き出し',
      steps: [
        { route: 'map', el: () => q('.map-stage'), title: '地図', text: () => (touch() ? '2本指で動かし、2本指を広げる・すぼめると拡大・縮小します。' : 'ドラッグで動かし、ホイールで拡大・縮小します。') + '「全体」で地図全体に戻ります。' },
        { route: 'map', el: () => q('.map-tools'), title: '道具', text: () => '陸・海・起伏・地面はなぞって地形を描く筆です。素材は城や木などを置き、道・川・領域・文字も描けます。距離では2点の道のりと旅の日数を測れます。' + (drawers() ? '\n道具の列は横にすべらせると、続きが出てきます。' : '') },
        { route: 'map', el: () => q('.map-tool[data-tool="stamp"]'), title: '素材', text: '城・町・森・山・船などのほか、設定資料の生物も置けます。置いた素材は選んで名前を付け、設定資料の場所とつなげます。' },
        { route: 'map', el: () => q('.map-tool[data-tool="area"]'), title: '領域', text: '国や地方を囲んで塗ります。設定資料の生物を選ぶと、その生き物の「すみか」として網かけで描きます。' },
        { route: 'map', reveal: 'mapSheet', prep: () => { if (NS.Views.map && NS.Views.map.selectStamps) NS.Views.map.selectStamps([]); }, el: () => q('.map-inspector'), title: '詳細パネル', text: () => (drawers() ? '下から出る「詳細」に、選んだものの設定や、' : '選んだものの設定や、') + '地名の一覧、地図の設定が出ます。地名の一覧の「道のり表」では、地名どうしが何日かかるかを表にできます。地図の設定では、物語の足どり・年表の出来事・凡例・マス目の番地や、「時代」（その年にあった国や町だけを表示）などを選べます。' },
        { route: 'map', reveal: 'mapSheet', prep: () => {
          const p = A().project; const m = p && p.maps[0]; const rune = sampleEntry('王都ルーネ');
          const st = m && rune ? m.stamps.find((s) => s.entryId === rune.id) : null;
          if (st && NS.Views.map && NS.Views.map.selectStamps) NS.Views.map.selectStamps([st.id]);
        }, el: () => q('.reach-pane'), title: '到達圏（ここから何日で行けるか）', text: '町や城を選んで「到達圏を表示」を押すと、徒歩・馬・馬車で何日で行ける範囲かを地図に描き、その中の地名を日数つきで並べます。' },
        { route: 'map', el: () => byText('.map-head button, button', '書き出し'), title: '書き出し', text: '地図を PNG・JPEG の画像として書き出せます。凡例・縮尺・題名も入り、印刷にも使える大きさを選べます。', last: true },
      ],
    },
  };
  const ORDER = ['intro', 'write', 'lore', 'creature', 'map'];

  // ───── サンプル作品を開く ─────
  const isSample = (p) => !!(p && (p.sample || /（サンプル）$/.test(p.title || '')));
  async function ensureSample(auto) {
    const app = A();
    if (isSample(app.project)) return true;
    if (app.project && !auto && !(await UI.confirm('ツアーはサンプル作品で案内します。サンプル作品を開きますか？（今の作品は保存してあります。ツアーのあとで作品一覧から戻れます）', { okLabel: 'サンプル作品を開く' }))) return false;
    const list = await NS.Store.listProjects();
    const s = list.find((m) => /（サンプル）$/.test(m.title || ''));
    if (s) { await app.openProject(s.id, 'write'); return true; }
    // サンプルの地図の地形を作るのに少し時間がかかる（スマホでは0.5秒ほど）。先に「用意しています」と出してから作る
    // （押してもしばらく何も変わらない、とならないように。web.dev「Optimize Interaction to Next Paint」）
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

  // ───── 画面に重ねる案内 ─────
  let cur = null;
  // 続けて次のツアーを見るときも、元の作品を覚えておく
  const CARRY = { prev: null };
  function done() { return UI.lsGet('tsuzuri.toursDone', []) || []; }
  function markDone(id) { const d = done(); if (!d.includes(id)) { d.push(id); UI.lsSet('tsuzuri.toursDone', d); } }

  /** 吹き出しを左右にすべらせて進む・戻る（指・ペンのとき。ボタンを押すだけの小さな動きは数えない） */
  function swipeable(el, onLeft, onRight) {
    let s = null;
    el.addEventListener('pointerdown', (e) => { s = e.pointerType === 'mouse' ? null : { x: e.clientX, y: e.clientY, id: e.pointerId, t: Date.now() }; });
    el.addEventListener('pointercancel', () => { s = null; });
    el.addEventListener('pointerup', (e) => {
      const a = s; s = null;
      if (!a || a.id !== e.pointerId || Date.now() - a.t > 800) return;
      const dx = e.clientX - a.x; const dy = e.clientY - a.y;
      if (Math.abs(dx) >= 48 && Math.abs(dx) > Math.abs(dy) * 1.5) (dx < 0 ? onLeft : onRight)();
    });
  }
  /** 吹き出しの外を押したとき：「次へ」を軽くゆらして、どこを押せば進むかを知らせる */
  function nudge(pop) {
    const b = pop.querySelector('.tour-next');
    if (!b) return;
    b.classList.remove('nudge');
    void b.offsetWidth;
    b.classList.add('nudge');
  }
  const hideToast = () => { const t = document.getElementById('toast'); if (t) t.className = ''; };
  const howToStep = () => (touch() ? '吹き出しを左右にすべらせても進めます。' : '← → キーでも進めます。');
  const whereHelp = () => (navBottom() ? '「設定」の中の「使い方」' : '左の列の「使い方」');

  /**
   * はじめて開いたときの、ようこそカード（ツアーを始めるか、あとにするかを選んでもらう）。
   * サンプル作品は「始める」を押してから開く。true＝始める
   */
  function welcome() {
    return new Promise((resolve) => {
      const layer = h('div', { class: 'tour-layer' });
      const catcher = h('div', { class: 'tour-catch dim' });
      const pop = h('div', { class: 'tour-pop tour-welcome-pop', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'ようこそ' });
      const finish = (go) => {
        document.removeEventListener('keydown', onKey, true);
        window.removeEventListener('resize', place);
        layer.remove();
        document.documentElement.classList.remove('touring');
        if (!go) UI.toast(`使い方のツアーは、${whereHelp()}からいつでも見られます`, 'info');
        resolve(go);
      };
      const onKey = (e) => {
        if (document.querySelector('.modal-overlay')) return;
        if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); finish(false); } else if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); e.stopPropagation(); finish(true); }
      };
      const goBtn = btn('ツアーを始める', { primary: true, icon: 'play', class: 'tour-next', onClick: () => finish(true) });
      pop.append(
        h('h3', { class: 'tour-title' }, 'ようこそ「綴り」へ'),
        h('div', { class: 'tour-text' },
          h('p', null, '小説を書くためのアプリです。'),
          h('p', null, 'サンプル作品を開いて、画面の使い方を1分ほどで案内します。画面の一部を明るく照らし、吹き出しで説明します。'),
          h('p', { class: 'muted' }, howToStep())),
        h('div', { class: 'tour-actions' },
          btn('あとで', { ghost: true, onClick: () => finish(false) }),
          goBtn));
      layer.append(catcher, pop);
      catcher.addEventListener('click', () => nudge(pop));
      document.body.appendChild(layer);
      document.documentElement.classList.add('touring');
      const place = () => {
        pop.classList.toggle('docked', window.innerWidth < 640);
        pop.style.left = Math.max(8, (window.innerWidth - pop.offsetWidth) / 2) + 'px';
        pop.style.top = Math.max(8, (window.innerHeight - pop.offsetHeight) / 2) + 'px';
      };
      place();
      document.addEventListener('keydown', onKey, true);
      window.addEventListener('resize', place);
      setTimeout(() => goBtn.focus(), 0);
    });
  }

  async function start(id, opts) {
    opts = opts || {};
    const T = TOURS[id];
    if (!T) return;
    stop();
    // 開いているダイアログと、前のツアーの知らせは閉じる（照らした所に重ならないように）
    document.querySelectorAll('.modal-overlay').forEach((o) => o.remove());
    hideToast();
    // はじめて開いたときは、始めるかどうかを先に聞く（Apple HIG：オンボーディングは任意に）
    if (opts.auto && !(await welcome())) return;
    // ツアーの前に開いていた作品（サンプルでなければ、終わったあとに戻れるように）
    const app = A();
    const before = app.project && !isSample(app.project) ? { id: app.project.id, title: app.project.title } : null;
    if (!(await ensureSample(opts.auto))) return;
    const layer = h('div', { class: 'tour-layer' });
    const catcher = h('div', { class: 'tour-catch' });
    const spot = h('div', { class: 'tour-spot', 'aria-hidden': 'true' });
    const pop = h('div', { class: 'tour-pop', role: 'dialog', 'aria-modal': 'true', 'aria-live': 'polite', 'aria-label': T.title });
    const arrow = h('div', { class: 'tour-arrow', 'aria-hidden': 'true', hidden: true });
    layer.append(catcher, spot, pop);
    document.body.appendChild(layer);
    document.documentElement.classList.add('touring');
    cur = { id, T, i: -1, layer, catcher, spot, pop, arrow, el: null, token: 0, prev: before || (CARRY.prev || null) };
    CARRY.prev = null;
    cur.onKey = (e) => {
      if (!cur) return;
      if (document.querySelector('.modal-overlay')) return;
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); stop(); } else if (e.key === 'ArrowRight' || (e.key === 'Enter' && !e.isComposing)) { e.preventDefault(); e.stopPropagation(); next(); } else if (e.key === 'ArrowLeft') { e.preventDefault(); e.stopPropagation(); prev(); }
    };
    cur.onMove = () => { if (cur && !cur.raf) cur.raf = requestAnimationFrame(() => { if (!cur) return; cur.raf = 0; position(); }); };
    catcher.addEventListener('click', () => nudge(pop));
    swipeable(pop, () => next(), () => prev());
    document.addEventListener('keydown', cur.onKey, true);
    window.addEventListener('resize', cur.onMove);
    window.addEventListener('scroll', cur.onMove, true);
    await show(0);
  }

  function stop(finished) {
    if (!cur) return;
    if (finished) markDone(cur.id);
    if (cur.revealed) { try { REVEAL[cur.revealed].close(); } catch (e) { /* なし */ } }
    const prev = cur.prev;
    if (prev && !finished) setTimeout(() => backToPrev(prev), 0);
    CARRY.prev = finished ? prev : null;
    document.removeEventListener('keydown', cur.onKey, true);
    window.removeEventListener('resize', cur.onMove);
    window.removeEventListener('scroll', cur.onMove, true);
    if (cur.raf) cancelAnimationFrame(cur.raf);
    cur.layer.remove();
    document.documentElement.classList.remove('touring');
    cur = null;
  }
  const next = () => { if (!cur) return; if (cur.i >= cur.T.steps.length - 1) { const id = cur.id; stop(true); finishedCard(id); return; } show(cur.i + 1); };
  const prev = () => { if (cur && cur.i > 0) show(cur.i - 1); };

  async function show(i) {
    const c = cur;
    const token = ++c.token;
    const st = c.T.steps[i];
    c.i = i;
    c.pop.classList.add('loading');
    // 画面を切り替える（同じ画面でも、別の項目を開くときは開き直す）
    const app = A();
    const params = st.params ? st.params() : null;
    // 前の手順で開いた引き出しは、もう使わなければ閉じる
    if (c.revealed && c.revealed !== st.reveal) { try { REVEAL[c.revealed].close(); } catch (e) { /* なし */ } c.revealed = null; await wait(150); }
    if (st.route && (app.route !== st.route || (params && (params.id || '') !== ((app.params || {}).id || '')))) {
      app.navigate(st.route, params || {});
      await wait(350);
    }
    if (token !== c.token || cur !== c) return;
    try { if (st.prep) await st.prep(); } catch (e) { /* 案内を続ける */ }
    await wait(st.prep ? 250 : 30);
    let el = st.el ? await waitFor(st.el, st.reveal ? 500 : 1800) : null;
    // 狭い画面で閉じている所は、開いてから照らす
    if (!el && st.reveal && REVEAL[st.reveal] && c.revealed !== st.reveal) {
      try { REVEAL[st.reveal].open(); c.revealed = st.reveal; } catch (e) { /* なし */ }
      el = await waitFor(st.el, 1500);
    }
    if (token !== c.token || cur !== c) return;
    c.el = el;
    if (el) {
      // 背の高い所は頭から見せる（真ん中に寄せると、上の大事な所が画面の外に出る）
      const tall = el.getBoundingClientRect().height > window.innerHeight * 0.6;
      try { el.scrollIntoView({ block: tall ? 'start' : 'center', inline: 'nearest' }); } catch (e) { el.scrollIntoView(); }
      await wait(60);
    }
    render(st, i);
    position();
    c.pop.classList.remove('loading');
  }

  function render(st, i) {
    const c = cur;
    const n = c.T.steps.length;
    UI.clear(c.pop);
    const paras = String(pick(st.text) || '').split('\n').map((t) => h('p', null, t));
    // 指で操作するときは、はじめの手順で「すべらせても進める」ことを添える
    if (i === 0 && touch()) paras.push(h('p', { class: 'tour-tip muted' }, howToStep()));
    const nextBtn = btn(i === n - 1 ? 'おわる' : '次へ', { primary: true, small: true, class: 'tour-next', onClick: next });
    c.pop.append(
      c.arrow,
      h('div', { class: 'tour-head' },
        h('span', { class: 'tour-count' }, h('span', { class: 'tour-name' }, c.T.title), h('span', { class: 'tour-num' }, `${i + 1} / ${n}`)),
        btn('閉じる', { icon: 'x', ghost: true, small: true, class: 'tour-close', title: 'ツアーを終える（Esc）', onClick: () => stop() })),
      h('h3', { class: 'tour-title' }, st.title),
      h('div', { class: 'tour-text' }, paras),
      h('div', { class: 'tour-dots', 'aria-hidden': 'true' }, c.T.steps.map((_, k) => h('span', { class: 'tour-dot' + (k === i ? ' on' : k < i ? ' past' : '') }))),
      h('div', { class: 'tour-actions' },
        i > 0 ? btn('戻る', { ghost: true, small: true, onClick: prev }) : h('span'),
        nextBtn));
    setTimeout(() => { if (cur === c) nextBtn.focus({ preventScroll: true }); }, 0);
  }

  const GAP = 12; // 照らした枠と吹き出しのあいだ（矢印が入る）
  const EDGE = 8; // 画面の端との余白
  /**
   * 照らす枠と吹き出しの位置。吹き出しは照らした所のすぐ隣に置き、矢印でその所を指す
   * （Apple HIG「説明は、それが指す画面の所の近くに出す」）。
   * スマートフォンで大きな所を照らすときは、吹き出しを上か下の端に寄せ、照らす枠はその手前までにする（吹き出しで隠さない）。
   */
  function position() {
    const c = cur;
    if (!c) return;
    const vw = window.innerWidth; const vh = window.innerHeight;
    const { pop, arrow, spot } = c;
    const el = c.el && vis(c.el) ? c.el : null;
    const narrow = vw < 640;
    pop.classList.toggle('docked', narrow);
    const pw = pop.offsetWidth; const ph = pop.offsetHeight;
    if (!el) {
      spot.hidden = true;
      arrow.hidden = true;
      c.catcher.classList.add('dim');
      pop.style.left = Math.max(EDGE, (vw - pw) / 2) + 'px';
      pop.style.top = Math.max(EDGE, (vh - ph) / 2) + 'px';
      return;
    }
    c.catcher.classList.remove('dim');
    spot.hidden = false;
    const r = el.getBoundingClientRect();
    const pad = 6;
    let y0 = Math.max(4, r.top - pad); let y1 = Math.min(vh - 4, r.bottom + pad);
    const x0 = Math.max(4, r.left - pad); const x1 = Math.min(vw - 4, r.right + pad);
    const atX = () => (narrow ? EDGE : Math.min(Math.max(EDGE + 4, (x0 + x1) / 2 - pw / 2), vw - pw - EDGE - 4));
    const atY = () => Math.min(Math.max(EDGE + 4, (y0 + y1) / 2 - ph / 2), vh - ph - EDGE - 4);
    let left; let top; let side = '';
    if (vh - y1 >= ph + GAP + EDGE) { side = 'below'; top = y1 + GAP; left = atX(); } else if (y0 >= ph + GAP + EDGE) { side = 'above'; top = y0 - GAP - ph; left = atX(); } else if (!narrow && vw - x1 >= pw + GAP + EDGE) { side = 'right'; left = x1 + GAP; top = atY(); } else if (!narrow && x0 >= pw + GAP + EDGE) { side = 'left'; left = x0 - GAP - pw; top = atY(); } else if (narrow) {
      left = EDGE;
      // 照らした所の頭が見えていれば、吹き出しは下の端に（頭を隠さない）。頭が画面の上に切れていれば、上の端に
      const keepBelow = vh - EDGE - ph - GAP - y0; // 吹き出しを下に置いたとき、照らした所が見える高さ
      const keepAbove = y1 - (EDGE + ph + GAP);
      const below = keepBelow >= 120 && (r.top >= 0 || keepBelow >= keepAbove);
      if (below) { side = 'below'; top = vh - EDGE - ph; y1 = Math.max(y0 + 24, top - GAP); } else { side = 'above'; top = EDGE; y0 = Math.min(y1 - 24, top + ph + GAP); }
    } else {
      // パソコンで大きな所を照らすときは、その中の右下に
      left = Math.max(12, x1 - pw - 16); top = Math.max(12, y1 - ph - 16);
    }
    Object.assign(spot.style, { left: x0 + 'px', top: y0 + 'px', width: Math.max(0, x1 - x0) + 'px', height: Math.max(0, y1 - y0) + 'px' });
    pop.style.left = left + 'px';
    pop.style.top = top + 'px';
    // 矢印は照らした所の真ん中を指す（吹き出しの角の丸みは避ける）
    arrow.hidden = !side;
    arrow.className = 'tour-arrow' + (side ? ' ' + side : '');
    const aw = arrow.offsetWidth || 14;
    if (side === 'below' || side === 'above') {
      arrow.style.left = Math.min(Math.max(16, (x0 + x1) / 2 - left - aw / 2), pw - 16 - aw) + 'px';
      arrow.style.top = '';
    } else if (side) {
      arrow.style.top = Math.min(Math.max(16, (y0 + y1) / 2 - top - aw / 2), ph - 16 - aw) + 'px';
      arrow.style.left = '';
    }
  }

  /** ツアーを終えたら、次のツアーをすすめる（ツアーの前に自分の作品を開いていたら、戻るボタンも） */
  function finishedCard(id) {
    const rest = ORDER.filter((k) => k !== id && !done().includes(k));
    const prev = CARRY.prev;
    if (prev && !rest.length) { CARRY.prev = null; backToPrev(prev, 'すべてのツアーを見終えました'); return; }
    UI.toast(rest.length ? `「${TOURS[id].title}」のツアーはおしまいです` : 'すべてのツアーを見終えました', 'success', rest.length ? { label: `次：${TOURS[rest[0]].title}`, onClick: () => start(rest[0]) } : null);
    // 次のツアーを選ばなければ、元の作品へ戻るボタンを出す
    if (prev && rest.length) setTimeout(() => { if (!cur && CARRY.prev === prev) { CARRY.prev = null; backToPrev(prev); } }, 7200);
  }
  /** ツアーの前に開いていた作品へ戻る知らせ */
  function backToPrev(prev, msg) {
    if (!prev || cur) return;
    UI.toast(msg || 'ツアーはサンプル作品で行いました', 'info', { label: `「${prev.title}」に戻る`, onClick: () => A().openProject(prev.id) });
  }

  // ───── 「使い方」の一覧 ─────
  const FAQ = [
    ['データはどこに保存されますか？', 'この端末のブラウザの中です（外へは送られません）。ブラウザのデータを消すと作品も消えるので、「↓」メニューの「バックアップ」でときどき書き出してください。パソコンの Chrome・Edge なら、設定の「データ」で選んだフォルダへ自動でバックアップすることもできます。別の端末へは、バックアップを読み込めば移せます。'],
    ['ほかの人に作品を見られないようにできますか？', '設定の「セキュリティ」で「パスワードでロックする」を選ぶと、この端末の作品をパスワードから作った鍵で暗号化して保存し、開くたびにパスワードを聞きます。しばらく使わないと自動でロックし（時間は選べます）、横のメニューの「ロック」（スマートフォンでは作品の一覧の「ロックする」）で、すぐにロックもできます。パスワードはどこにも保存しないので、忘れると誰にも開けません。先にバックアップを書き出しておいてください。'],
    ['AIは必要ですか？', 'なくても、添削・設定チェック・地図・生物の図など、ほとんどの機能が使えます。AIの添削や相談を使うときだけ、設定で Anthropic の APIキーを入れます。'],
    ['スマートフォンでも使えますか？', 'はい。画面の幅に合わせて並びが変わります。「アプリとして入れる」を選ぶと、ホーム画面から開け、オフラインでも使えます。'],
    ['ルビや傍点はどう書きますか？', 'ルビは |漢字《かんじ》、傍点は《《強調》》です（カクヨムと同じ書き方。親文字は20字・ルビは50字まで）。執筆画面の上の「ルビ」「傍点」のボタンでも入れられます。ルビにしない「《」そのものは ｜《 と書きます。投稿サイトに出すときは「投稿サイト用に書き出す」で、なろう・アルファポリス・pixiv の書き方に変換できます。'],
    ['スペースキーで入る空白の幅は？', '本文やメモなど文章を書く欄では、スペースキーで全角の空白（　）が入ります（段落頭の字下げや、文中の「！」「？」の後に）。英数字のすぐ後（New York など）は半角のまま、Shift＋スペースでいつでも半角です。設定の「表示・入力」で切り替えられます。'],
    ['書いた小説を採点できますか？', '画面の上のトロフィーの形のボタンで、「面白さ」「奇抜さ」「売れるか」を10点満点（小数1けた）で採点します。「売れるか」が5.0点以上なら「売れる可能性あり」です。すぐ出る採点は、文章の形から数えた目安（この端末の中だけで計算）。AI の APIキーがあれば、Claude に原稿を読んでもらい、理由つきでくわしく採点できます。基準には、本屋大賞などの受賞作や部数の大きいライトノベル27作を使っています。'],
    ['書いた原稿を応募や投稿に使うには？', '「↓」メニューから、投稿サイト用のテキスト、Word（応募書式）、電子書籍（EPUB）、原稿用紙での印刷ができます。'],
  ];
  // キー操作の一覧（パソコン。Mac は Ctrl の代わりに ⌘）
  const KEYS = [
    ['執筆', [['Ctrl+S', '今すぐ保存（ふだんは自動で保存されます）'], ['Ctrl+F', '検索・置換'], ['Enter / Shift+Enter', '検索：次へ・前へ'], ['Esc', '検索を閉じる・集中モードを終える'], ['スペース', '全角の空白（　）。英数字のすぐ後は半角'], ['Shift+スペース', '半角の空白']]],
    ['アイデア帳', [['Ctrl+Enter', '書いたアイデアをメモする']]],
    ['プレビュー・ツアー', [['Esc', '閉じる'], ['← / →', 'ツアーを戻る・進む']]],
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
    const list = h('div', { class: 'tour-list' }, ORDER.map((id) => h('button', {
      type: 'button', class: 'tour-item', onclick: () => { close(); start(id); },
    }, h('span', { class: 'tour-item-icon' }, icon(d.includes(id) ? 'check' : 'play', 18)),
    h('span', { class: 'tour-item-text' }, h('strong', null, TOURS[id].title), h('span', { class: 'small muted' }, TOURS[id].desc)))));
    const faq = h('div', { class: 'tour-faq' }, FAQ.map(([qq, a]) => h('details', null, h('summary', null, qq), h('p', { class: 'small' }, a))));
    const close = UI.modal({
      title: '使い方',
      body: h('div', { class: 'stack' },
        h('p', { class: 'small muted' }, 'ツアーを選ぶと、サンプル作品の上で画面の場所を照らしながら順に案内します（' + (touch() ? '吹き出しを左右にすべらせても進めます' : '← → キーでも進めます。Esc で終わります') + '）。'),
        list,
        h('h3', { class: 'form-section' }, 'よくある質問'),
        faq,
        h('details', { class: 'tour-keys-box' }, h('summary', null, 'キー操作の一覧（パソコン。Mac は Ctrl の代わりに ⌘）'), keysPane())),
    });
  }

  NS.Tour = { start, stop, menu, TOURS, ORDER, isActive: () => !!cur, done };
})(window.Tsuzuri = window.Tsuzuri || {});
