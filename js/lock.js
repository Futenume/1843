/*
 * 綴り — アプリのロック（ロックの画面・自動でロック・ほかのタブとの連絡）
 * 作品の暗号化そのものは js/store.js（どの値を暗号化するか）と js/secure.js（鍵と暗号）。ここは画面と時間を受け持つ。
 *  ・ロックをかけていると、開いたときに、作品を読み込む前にパスワードを聞く
 *  ・しばらく使わないと、自動でロックする。ほかのアプリに切り替えていた時間も数える
 *    （スマートフォンでは、裏に回るとタイマーが止まるので、最後に触った時刻と比べる）。AI の処理やスプリントの途中は、終わるまで待つ
 *  ・ロックするときは、書きかけを保存してから、ページを開き直す（メモリに残った作品や鍵を、まとめて捨てる）。
 *    保存できなかった書きかけがあるときだけは、開き直さずに画面を隠し、ロックを外したら保存し直す（書いたものを失わない）
 *  ・ほかのタブでロックしたら、こちらもロックする（BroadcastChannel）
 *  ・スマートフォンでは、裏に回したときに作品の上へ覆いをかける（アプリの切り替え画面の小さな絵に写らないように。戻ってきてロックしないときは、すぐ外す）
 *  ・パスワードを続けて間違えると、しばらく入れられない（js/secure.js の throttle）
 */
(function (NS) {
  'use strict';
  const UI = NS.UI;
  const { h, btn, toast, icon } = UI;
  const REASON_KEY = 'tsuzuri.lockReason';
  const SIGNAL_KEY = 'tsuzuri.lockSignal';
  const TAB = Math.random().toString(36).slice(2);
  const DEFAULT_IDLE = 15;
  const IDLE_CHOICES = [[1, '1分'], [5, '5分'], [15, '15分'], [30, '30分'], [60, '1時間'], [0, '自動ではロックしない']];
  const ACCOUNT = '綴り（アプリのロック）';
  const REASONS = {
    idle: 'しばらく使わなかったので、ロックしました。',
    manual: 'ロックしました。',
    other: 'ほかのタブ（またはウィンドウ）でロックしたので、こちらもロックしました。',
    changed: 'ほかのタブ（またはウィンドウ）でアプリのロックをかけました。続けるには、パスワードを入れてください。',
  };

  const vault = () => (NS.Store ? NS.Store.vault : null);
  let lastActive = Date.now();
  let armed = false;
  let locking = false;
  let cur = null; // 出しているロックの画面 { el, promise, close, resolve }
  let cover = null; // 作品の上にかける覆い
  let chan = null;
  let resetting = false; // この窓で「すべて消す」をして、開き直すところ（もう作品を開きに行かない）

  function idleMinutes() {
    const s = NS.App && NS.App.settings;
    const m = s && s.lockIdle != null ? +s.lockIdle : DEFAULT_IDLE;
    return Number.isFinite(m) && m >= 0 ? m : DEFAULT_IDLE;
  }
  function takeReason() {
    try { const r = sessionStorage.getItem(REASON_KEY); sessionStorage.removeItem(REASON_KEY); return r || ''; } catch (e) { return ''; }
  }
  function iconSrc() {
    const b = document.querySelector('.boot-icon');
    return b ? (b.currentSrc || b.src) : 'icons/icon-192.png';
  }

  // ───── 覆い（裏に回したとき・開き直すまでの間） ─────
  function showCover() {
    if (cover) return;
    cover = h('div', { class: 'lock-cover', 'aria-hidden': 'true' }, h('img', { class: 'lock-cover-icon', src: iconSrc(), alt: '', width: 64, height: 64 }));
    document.body.appendChild(cover);
  }
  function hideCover() { if (cover) { cover.remove(); cover = null; } }

  // ───── ロックの画面 ─────
  /**
   * ロックの画面を出し、外れたら resolve する。
   * opts.keep：外したあとも画面を残す（開いたとき：作品を開き終えるまで。done() で消す）
   * opts.reason：画面に出す理由（なければ、開き直す前に残した理由）
   */
  function showScreen(opts) {
    opts = opts || {};
    if (cur) return cur.promise;
    let resolveFn;
    const promise = new Promise((r) => { resolveFn = r; });
    // いま出ているもの（作品の画面・ダイアログなど）を隠して、触れないようにする
    const under = [...document.body.children].filter((el) => el.id !== 'boot' && el.id !== 'toast' && !el.classList.contains('lock-cover'));
    const wasInert = under.map((el) => !!el.inert);
    under.forEach((el) => { el.classList.add('lock-under'); el.inert = true; });
    const why = opts.reason || REASONS[takeReason()] || '';
    const status = h('p', { class: 'lock-sub', role: 'status' },
      (why ? why + ' ' : '') + '作品は、パスワードから作った鍵で暗号化して保存しています。続けるには、パスワードを入れてください。');
    const pf = NS.Secure.passwordForm({
      account: ACCOUNT,
      okLabel: 'ロックを外す',
      throttle: 'app',
      verify: async (pw) => { await vault().unlock(pw); return true; },
      forgot: {
        text: 'パスワードはどこにも保存していないので、誰にも（このアプリにも）元に戻せません。バックアップのファイル（.tsuzuri.json）や、フォルダへの自動バックアップがあれば、この端末の作品をすべて消してから「バックアップから読み込む」で戻せます。',
        button: 'この端末の作品をすべて消す',
        onClick: forgotReset,
      },
    }, () => {
      if (opts.keep) {
        el.classList.add('lock-opening');
        status.textContent = '作品を開いています…';
        pf.form.hidden = true;
      } else close();
      resolveFn(true);
    });
    const el = h('div', { class: 'lock-screen', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'lock-title' },
      h('div', { class: 'lock-card' },
        h('img', { class: 'lock-icon', src: iconSrc(), alt: '', width: 72, height: 72, decoding: 'async' }),
        h('h1', { id: 'lock-title', class: 'lock-title' }, icon('lock', 20), h('span', null, '綴りはロック中です')),
        status,
        pf.form));
    function close() {
      pf.destroy();
      el.remove();
      document.documentElement.classList.remove('is-locked');
      under.forEach((x, i) => { x.classList.remove('lock-under'); x.inert = wasInert[i]; });
      if (cur && cur.el === el) cur = null;
    }
    document.body.appendChild(el);
    document.documentElement.classList.add('is-locked');
    hideCover();
    setTimeout(() => { try { pf.input.focus(); } catch (e) { /* 何もしない */ } }, 60);
    cur = { el, promise, close, resolve: resolveFn };
    return promise;
  }

  /** 開いたとき：ロックを外すまで待つ（外したあとも、作品を開き終えるまで画面を残す） */
  function gate() { listen(); return showScreen({ keep: true }); }
  /** 開いたときのロックの画面を消す（作品を開き終えたあと） */
  function done() { if (cur) cur.close(); }

  // ───── ロックする ─────
  /** 今すぐロックする。reason：idle（しばらく使わなかった）・manual（自分で）・other（ほかのタブで） */
  async function lockNow(reason) {
    const v = vault();
    if (!v || !v.unlocked || locking || cur) return false;
    locking = true;
    const App = NS.App;
    showCover(); // 保存して開き直すまでの間も、作品を見せない・触らせない
    if (NS.KeepAwake) NS.KeepAwake.release(); // 書く画面で画面をつけたままにしていたら、やめる（ロックの画面を出しっぱなしにしない）
    if (reason !== 'other') broadcast({ type: 'lock' });
    let saved = true;
    if (App && App.project) {
      if (App.conflict) saved = false;
      else if (App.saveState !== 'saved') {
        try { await App.saveNow(); } catch (e) { console.error(e); }
        saved = App.saveState === 'saved';
      }
    }
    if (NS.AI && NS.AI.lockKey) NS.AI.lockKey();
    if (!saved) {
      // 保存できていない書きかけ（ほかのタブと食い違っている など）は捨てない。開き直さずに隠し、外したら保存し直す
      v.lock();
      locking = false;
      await showScreen({ reason: (REASONS[reason] || REASONS.manual) + '（保存できていない書きかけがあるので、画面を閉じずにロックしています）' });
      if (App && App.project && !App.conflict) App.saveNow();
      return true;
    }
    try { sessionStorage.setItem(REASON_KEY, reason || 'manual'); } catch (e) { /* 理由が出ないだけ */ }
    v.lock();
    if (App) App.locking = true; // 「このサイトを離れますか？」を出さない
    if (NS.Update && NS.Update.reloadForLock) NS.Update.reloadForLock(); else location.reload();
    return true;
  }

  // ───── しばらく使わないとき ─────
  function mark() { lastActive = Date.now(); }
  function check() {
    const v = vault();
    if (!v || !v.unlocked || locking || cur) return false;
    const m = idleMinutes();
    if (!m || Date.now() - lastActive < m * 60000) return false;
    if (NS.App && NS.App.busy && NS.App.busy()) return false; // AI・スプリントなどの途中は、終わってから
    lockNow('idle');
    return true;
  }
  const touchDevice = () => !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
  function onVisibility() {
    const v = vault();
    if (document.visibilityState === 'hidden') {
      // スマートフォン・タブレット：アプリの切り替え画面に作品が写らないよう、裏に回るときに覆う
      if (v && v.unlocked && touchDevice()) showCover();
      return;
    }
    if (!check() && !locking) hideCover();
  }

  // ───── ほかのタブとの連絡 ─────
  function broadcast(msg) {
    const m = Object.assign({ tab: TAB, at: Date.now() }, msg);
    if (chan) { try { chan.postMessage(m); return; } catch (e) { /* 下で */ } }
    try { localStorage.setItem(SIGNAL_KEY, JSON.stringify(m)); } catch (e) { /* 伝えられないだけ */ }
  }
  async function onSignal(m) {
    if (!m || typeof m !== 'object' || m.tab === TAB) return;
    const v = vault();
    if (!v) return;
    if (m.type === 'lock') { lockNow('other'); return; }
    if (m.type === 'reset') { if (NS.App) NS.App.locking = true; location.reload(); return; }
    if (m.type === 'changed') await v.refresh();
  }
  /** ロックの情報が変わったとき（store.js から） */
  function onVault(what) {
    const v = vault();
    if (!v || resetting) return; // すべて消して開き直すところ：画面を閉じて作品を開きに行くと、開き直したあとに出す知らせを先に使ってしまう
    // ほかのタブでロックをやめた・すべて消した：もう聞くことはないので、ロックの画面を閉じる（開いたときの画面なら、そのまま作品を開く）
    if ((what === 'off' || what === 'reset') && cur) { const c = cur; c.close(); c.resolve(true); }
    if (!armed) return; // ここから先は、作品を開き終えてから
    if ((what === 'on' || what === 'need-unlock') && v.locked && !cur && !locking) {
      showScreen({ reason: what === 'on' ? REASONS.changed : '' }).then(() => {
        const App = NS.App;
        if (App && App.project && !App.conflict && App.saveState !== 'saved') App.saveNow();
      });
    }
    if (NS.App && NS.App.onVaultChange) NS.App.onVaultChange(what);
  }

  /** ほかのタブの知らせを聞き始める（開いたときのロックの画面からも聞く。何度呼んでも1回だけ） */
  let listening = false;
  function listen() {
    if (listening) return;
    listening = true;
    if (typeof BroadcastChannel === 'function') {
      try { chan = new BroadcastChannel('tsuzuri-lock'); chan.onmessage = (e) => onSignal(e.data); } catch (e) { chan = null; }
    }
    window.addEventListener('storage', (e) => {
      if (e.key === SIGNAL_KEY && e.newValue) { try { onSignal(JSON.parse(e.newValue)); } catch (er) { /* 何もしない */ } }
    });
    const v = vault();
    if (v) v.listen(onVault);
  }

  /** 作品を開き終えたあとに呼ぶ（触った時刻を数え始め、ほかのタブの知らせを聞き始める） */
  function init() {
    if (armed) return;
    armed = true;
    ['pointerdown', 'keydown', 'wheel', 'touchstart'].forEach((t) => window.addEventListener(t, mark, { capture: true, passive: true }));
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pageshow', (e) => { if (e.persisted) onVisibility(); });
    setInterval(check, 15000);
    listen();
    if (takeReason() === 'reset') toast('この端末の作品をすべて消しました。バックアップのファイルがあれば「バックアップから読み込む」で戻せます', '', null);
  }

  // ───── 設定から：かける・やめる・パスワードを変える ─────
  /** ロックをかける前の説明（忘れたときのこと）。続けるなら true */
  function explain() {
    return new Promise((resolve) => {
      let done = false;
      let close = () => {};
      const agree = h('input', { type: 'checkbox' });
      const next = h('button', { type: 'button', class: 'btn btn-primary', disabled: true, onclick: () => { done = true; resolve(true); close(); } }, '次へ（パスワードを決める）');
      agree.addEventListener('change', () => { next.disabled = !agree.checked; });
      const App = NS.App;
      const body = h('div', { class: 'stack lock-explain' },
        h('p', null, 'パスワードでロックすると、次のようになります。'),
        h('ul', { class: 'small' },
          h('li', null, 'この端末に保存している作品（本文・設定資料・アイデア・プロット・地図・ごみ箱）を、パスワードから作った鍵で暗号化します。ブラウザの保存領域を直接のぞかれても、中身は読めません。'),
          h('li', null, '綴りを開くたびに、パスワードを聞きます。しばらく使わないと、自動でロックします（時間は設定で変えられます）。'),
          h('li', null, 'パスワードはどこにも保存しません。'),
          h('li', { class: 'warn-text' }, h('strong', null, 'パスワードを忘れると、この端末の作品は誰にも（このアプリにも）開けなくなります。'), '念のため、先にバックアップを書き出しておいてください。')),
        App && App.exportAll ? h('div', { class: 'row' }, btn('先にバックアップを書き出す', { icon: 'save', small: true, onClick: () => App.exportAll() })) : null,
        h('label', { class: 'check' }, agree, 'パスワードを忘れると作品を開けなくなることを、わかりました'),
        h('div', { class: 'row pw-actions' }, h('button', { type: 'button', class: 'btn btn-ghost', onclick: () => close() }, 'やめる'), next));
      close = UI.modal({ title: 'アプリをパスワードでロックする', body, onClose: () => { if (!done) resolve(false); } });
    });
  }

  async function enableFlow() {
    const v = vault();
    if (!v || !v.available) { toast('このブラウザでは、作品を暗号化して保存できません', 'error'); return false; }
    if (v.on) return true;
    if (!await explain()) return false;
    const pw = await NS.Secure.askNewPassword({
      title: 'アプリのロックのパスワード',
      message: '綴りを開くときに入れるパスワードです。作品は、このパスワードから作った鍵で暗号化して保存します。',
      account: ACCOUNT,
      okLabel: 'ロックをかける',
      warn: 'パスワードはどこにも保存されません。忘れると、この端末の作品は誰にも（このアプリにも）開けなくなります。パスワードを覚えるアプリなどに控えてください。',
    });
    if (!pw) return false;
    const App = NS.App;
    try { if (App && App.project && App.saveState !== 'saved' && !App.conflict) await App.saveNow(); } catch (e) { /* 下で暗号化する */ }
    toast('作品を暗号化しています…');
    try {
      await v.enable(pw);
    } catch (e) {
      toast('ロックをかけられませんでした：' + (e && e.message ? e.message : e), 'error');
      return false;
    }
    NS.Secure.throttle('app').clear();
    broadcast({ type: 'changed' });
    mark();
    // パスワードなしで保存していた AI の APIキーも、作品と同じ鍵で暗号化する（ロックしても、キーだけ読めてしまわないように）
    let movedKey = false;
    try { if (NS.AI && NS.AI.keyWhere && NS.AI.keyWhere() === 'local') movedKey = await NS.AI.moveKeyToVault(); } catch (e) { console.warn(e); }
    toast('アプリのロックをかけました。作品は暗号化して保存しています' + (movedKey ? '（パスワードなしで保存していたAIのAPIキーも、暗号化しました）' : ''), 'success');
    return true;
  }

  async function disableFlow() {
    const v = vault();
    if (!v || !v.on) return true;
    const AI = NS.AI;
    let keyNote = '';
    const r = await NS.Secure.askPassword({
      title: 'アプリのロックをやめる',
      message: '作品の暗号化を元に戻して、パスワードなしで開けるようにします。続けるには、いまのパスワードを入れてください。' +
        (AI && AI.keyWhere && AI.keyWhere() === 'vault' ? 'アプリのロックで守っているAIのAPIキーは、同じパスワードで守ったまま残します。' : ''),
      account: ACCOUNT,
      okLabel: 'ロックをやめる',
      throttle: 'app',
      verify: async (pw) => {
        if (AI && AI.keyWhere && AI.keyWhere() === 'vault') {
          // アプリのロックの鍵がなくなると開けなくなるので、先に同じパスワードでしまい直す（パスワードを確かめてから）
          await v.verify(pw);
          keyNote = await AI.moveKeyOutOfVault(pw);
        }
        await v.disable(pw);
        return true;
      },
    });
    if (!r) return false;
    broadcast({ type: 'changed' });
    toast('アプリのロックをやめました（作品は暗号化せずに保存します）' +
      (keyNote === 'locked' ? '。AIのAPIキーは、同じパスワードで守っています（AIを使うときに聞きます）' : keyNote === 'removed' ? '。開けなかったAIのAPIキーは消しました' : ''));
    return true;
  }

  async function changeFlow() {
    const v = vault();
    if (!v || !v.on) return false;
    let oldPw = null;
    const ok = await NS.Secure.askPassword({
      title: 'パスワードを変える',
      message: 'いまのパスワードを入れてください。',
      account: ACCOUNT,
      okLabel: '次へ',
      throttle: 'app',
      verify: async (pw) => { await v.verify(pw); oldPw = pw; return true; },
    });
    if (!ok) return false;
    const pw = await NS.Secure.askNewPassword({
      title: '新しいパスワード',
      message: '作品は暗号化し直さず、鍵を新しいパスワードで包み直すだけなので、すぐに終わります。',
      account: ACCOUNT,
      okLabel: 'このパスワードにする',
    });
    try {
      if (!pw) return false;
      await v.changePassword(oldPw, pw);
    } catch (e) {
      toast('パスワードを変えられませんでした：' + (e && e.message ? e.message : e), 'error');
      return false;
    } finally {
      oldPw = null;
    }
    broadcast({ type: 'changed' });
    toast('パスワードを変えました', 'success');
    return true;
  }

  /** パスワードを忘れたとき：この端末の作品をすべて消して、やり直す */
  async function forgotReset() {
    if (!await UI.confirm('この端末にある綴りの作品（本文・設定資料・アイデア・プロット・地図・ごみ箱）を、すべて消します。消したものは元に戻せません。バックアップのファイルがあれば、あとで「バックアップから読み込む」で戻せます。', { title: '作品をすべて消す', okLabel: '消す', danger: true })) return false;
    const typed = await UI.prompt('本当に消しますか？', '', { message: '消すときは「すべて消す」と入れてください。', okLabel: '消す' });
    if (typed == null) return false;
    if (typed.trim() !== 'すべて消す') { toast('入れた文字が違うので、消すのをやめました'); return false; }
    resetting = true;
    try {
      await vault().reset();
    } catch (e) {
      resetting = false;
      console.error(e);
      toast('消せませんでした：' + ((e && e.message) || e), 'error');
      return false;
    }
    // アプリのロックで守っていた AI の APIキーも、もう開けないので消す
    try { if (NS.AI && NS.AI.keyWhere && NS.AI.keyWhere() === 'vault') NS.AI.removeKey(); } catch (e) { /* 何もしない */ }
    NS.Secure.throttle('app').clear();
    broadcast({ type: 'reset' });
    try { sessionStorage.setItem(REASON_KEY, 'reset'); } catch (e) { /* 何もしない */ }
    if (NS.App) NS.App.locking = true;
    location.reload();
    return true;
  }

  NS.Lock = {
    init, gate, done, lockNow, check, enableFlow, disableFlow, changeFlow, IDLE_CHOICES, DEFAULT_IDLE,
    get showing() { return !!cur; },
    idleMinutes,
  };
})(window.Tsuzuri = window.Tsuzuri || {});
