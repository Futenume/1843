/*
 * 綴り — 全画面（ゲームのアプリのように、スマホの下のボタンや上のバーを隠す）
 *
 * ・ホーム画面に入れたアプリ：manifest の display を fullscreen にしてある。Android では開いたときから、
 *   上のバー（時計など）と下のボタン（ナビゲーションバー）が隠れ、画面の端から上へスワイプしたときだけ一時的に出る
 *   （Android の「没入モード」。web.dev「Add a web app manifest」・developer.android.com「Hide system bars for immersive mode」）。
 *   パソコンの Chrome・Edge は fullscreen を受け付けず、ふつうのアプリの窓（standalone）で開く（manifest の決まりの
 *   「fullscreen → standalone → minimal-ui → browser」の順に下がる）。
 * ・ブラウザで開いているときや、前に入れたアプリ（新しい manifest が端末に届く前）：スマホ・タブレットでは、
 *   最初に画面に触れたときに全画面 API（Element.requestFullscreen({ navigationUI: 'hide' })）で全画面にする。
 *   全画面 API は、タップなどの操作の中でしか呼べない（WHATWG「Fullscreen API Standard」）。
 *   戻る操作などで全画面が解けたら、次に触れたときにまた全画面にする（ゲームと同じ）。
 * ・iPhone は、Web のアプリから下のホームバーを隠す方法がない（WebKit に要望が出ているだけ）。iPad は全画面 API で全画面にできる。
 * ・パソコンでは勝手に全画面にしない（設定の「今すぐ全画面にする」か、執筆画面の集中モードで）。
 */
(function (NS) {
  'use strict';
  let getSettings = () => ({});
  let installed = false;
  let pending = false;
  const listeners = new Set();

  const mm = (q) => typeof window.matchMedia === 'function' && window.matchMedia(q).matches;
  const doc = () => document;
  /** 全画面 API で全画面にしている要素（なければ null） */
  function fsElement() { const d = doc(); return d.fullscreenElement || d.webkitFullscreenElement || null; }
  /** 全画面 API が使えるか（iPhone の Safari や、ほかのサイトに埋め込まれたときは使えない） */
  function supported() {
    const d = doc();
    const el = d.documentElement;
    return !!((d.fullscreenEnabled || d.webkitFullscreenEnabled) && (el.requestFullscreen || el.webkitRequestFullscreen));
  }
  /** スマホ・タブレット（指で触る端末）か */
  function touchDevice() {
    return mm('(pointer: coarse)') && !mm('(hover: hover)');
  }
  /** ホーム画面に入れたアプリが、manifest の指定で全画面に開いているか */
  function appFullscreen() { return mm('(display-mode: fullscreen)') && !fsElement(); }
  /** 今、全画面か（どちらのしくみでも） */
  function active() { return !!fsElement() || appFullscreen(); }
  /** 設定で全画面を望んでいるか（スマホ・タブレットで、設定が切られていないとき） */
  function wanted() {
    const s = getSettings() || {};
    return s.immersive !== false && touchDevice() && supported() && window.top === window.self;
  }
  const emit = () => listeners.forEach((fn) => { try { fn(); } catch (e) { /* 何もしない */ } });

  /** 全画面にする（タップなどの操作の中で呼ぶ）。できたら true */
  async function enter() {
    if (fsElement() || !supported()) return !!fsElement();
    const el = doc().documentElement;
    try {
      // navigationUI: 'hide' … 下のナビゲーションバーも隠してほしい、という頼み（ブラウザが決める）
      if (el.requestFullscreen) await el.requestFullscreen({ navigationUI: 'hide' });
      else await el.webkitRequestFullscreen();
      return true;
    } catch (e) {
      return false;
    }
  }
  /** 全画面 API の全画面をやめる */
  async function exit() {
    const d = doc();
    if (!fsElement()) return;
    try {
      if (d.exitFullscreen) await d.exitFullscreen();
      else if (d.webkitExitFullscreen) d.webkitExitFullscreen();
    } catch (e) { /* 何もしない */ }
  }

  // 触れたときに全画面にする。ファイルを選ぶ・別のタブを開く・選択肢を開くなど、端末の画面に切り替わる操作では入れない
  function skipTarget(t) {
    if (!t || !t.closest) return false;
    return !!t.closest('input[type="file"], select, a[target], [data-no-immersive]');
  }
  /** 字を打っている途中か（画面のキーボードが出ている、またはダイアログの中を触った）。
   *  そのときに全画面へ切り替えると、画面の大きさが変わってキーボードが閉じたり、欄が動いたりするので、切り替えない
   *  （打ち終えて、ほかの所に触れたときに全画面に戻す） */
  function typingNow(t) {
    const kb = NS.Keyboard;
    return !!(kb && kb.isUp && kb.isUp()) || !!(t && t.closest && t.closest('.modal-overlay'));
  }
  // ホーム画面に入れたアプリ（manifest の fullscreen）でも、触れたときに全画面 API で全画面にする。
  // Chrome は、入れたアプリの全画面では、端からスワイプして出した下のボタンを、manifest の色（theme_color）で塗って
  // しばらく出したままにする（Chromium の WebappIntentDataProvider：機能フラグが無効なら isSticky=false。
  // CustomTabNavigationBarController：入れたアプリの下の列は manifest の色）。全画面 API の全画面では、ゲームと同じく
  // 「スワイプで一時的に出て、画面の上に重なり、すぐ消える」出し方になる（FullscreenHtmlApiHandlerCompat：
  // BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE）。キーボードが出たときに中身を並べ直す扱いもある（FullscreenHtmlApiHandlerBase）
  function onGesture(e) {
    if (pending || fsElement() || !wanted()) return;
    if (skipTarget(e.target) || typingNow(e.target)) return;
    pending = true;
    enter().finally(() => { pending = false; });
  }

  /** 起動時に一度だけ呼ぶ。settings は App.settings を返す関数 */
  function init(settingsGetter) {
    if (typeof settingsGetter === 'function') getSettings = settingsGetter;
    if (installed || typeof document === 'undefined') return;
    installed = true;
    // 全画面にしてよいのは、利用者が操作した直後だけ（HTML 標準の「ユーザーの操作」の決まり）。指を離したとき（touchend）に頼む。
    // ・Chrome では指の pointerup の時点ではまだ許されないため、そこでは頼まない
    // ・クリックの中で頼むと「操作した直後」の権利を使い切り、押したボタンがファイル選択などを開けなくなるので、クリックでは頼まない
    //   （touchend の後には、端末が改めてクリックを送るので、ボタンの働きはそのまま動く）
    document.addEventListener('touchend', onGesture, { capture: true, passive: true });
    const changed = () => {
      document.documentElement.classList.toggle('is-immersive', active());
      emit();
    };
    document.addEventListener('fullscreenchange', changed);
    document.addEventListener('webkitfullscreenchange', changed);
    try { window.matchMedia('(display-mode: fullscreen)').addEventListener('change', changed); } catch (e) { /* 古いブラウザ */ }
    changed();
  }

  /** 設定を変えたとき：望むなら全画面に（操作の中で呼ぶ）、望まないなら解く */
  async function apply() {
    if (wanted()) { if (!active()) await enter(); }
    else if (fsElement()) await exit();
    emit();
  }

  /** 画面に出す説明（設定の「表示」） */
  function describe() {
    const iOS = /iPhone|iPod/.test(navigator.userAgent);
    if (appFullscreen()) return 'ホーム画面のアプリとして、全画面で開いています。隠れたボタンやバーは、画面の端から内側へスワイプすると出ます。';
    if (iOS) return 'iPhone では、Web のアプリから下のホームバーを隠す方法がありません（Safari の共有ボタン →「ホーム画面に追加」で開くと、アドレスバーのない画面になります）。';
    if (!supported()) return 'このブラウザ（または開き方）では、全画面にできません。';
    if (!touchDevice()) return 'パソコンでは、勝手に全画面にはしません。下のボタンで全画面にできます（Esc キーで戻ります）。執筆画面の集中モードでも全画面になります。';
    if (fsElement()) return '全画面で使っています。隠れたボタンやバーは、画面の端から内側へスワイプすると出ます。';
    return wanted() ? '画面に触れると全画面になります。' : '全画面にはしていません（上の項目で切り替えられます）。';
  }

  NS.Immersive = {
    init, enter, exit, apply, active, wanted, supported, touchDevice, appFullscreen, describe,
    get element() { return fsElement(); },
    onChange: (fn) => listeners.add(fn), offChange: (fn) => listeners.delete(fn),
  };
})(window.Tsuzuri = window.Tsuzuri || {});
