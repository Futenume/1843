// テスト用：スマートフォンの画面のキーボードのまね（Playwright の addInitScript で読み込む）。
// iPhone の Safari のように、キーボードが出ると、見えている所（visualViewport）だけを下から縮め、ページの並び（layout viewport）は縮めない
// （MDN「VisualViewport」：the on-screen keyboard (OSK) can shrink the visual viewport without affecting the layout viewport）。
// キーボードが出るのは、指で欄を押して入ったときと、押したときの処理の中で欄に focus() したときだけ
// （画面を開いたあとに、プログラムが欄に focus() しただけでは出ない）。
// 打っている所がキーボードに隠れるときは、見えている所を下へずらす（offsetTop。Safari が打っている所を見せるのと同じ）。
// 写真で分かるように、キーボードの所に灰色の板を出す（板は押せない）。
(() => {
  if (window.__kbd) return;
  // キーボードの高さ（画面の高さに対する割合。予測変換の段を含めて、縦向きではおおよそ 4 割、横向きでは半分より少し多い）
  const ratio = () => (window.innerWidth > window.innerHeight && window.innerHeight <= 500 ? 0.55 : 0.42);
  let open = false;
  let pan = 0; // 見えている所の上端が、ページの並びの上端から何 px 下か
  const kh = () => Math.round(window.innerHeight * ratio());
  const seenH = () => window.innerHeight - (open ? kh() : 0);
  const fake = new EventTarget();
  Object.defineProperties(fake, {
    width: { get: () => window.innerWidth },
    height: { get: seenH },
    offsetTop: { get: () => (open ? pan : 0) },
    offsetLeft: { get: () => 0 },
    pageTop: { get: () => window.scrollY + (open ? pan : 0) },
    pageLeft: { get: () => window.scrollX },
    scale: { get: () => 1 },
  });
  try { Object.defineProperty(window, 'visualViewport', { configurable: true, get: () => fake }); } catch (e) { /* なし */ }
  const entry = (el) => !!el && (el.tagName === 'TEXTAREA' || el.isContentEditable || (el.tagName === 'INPUT' && /^(text|search|email|url|tel|number|password|)$/.test(el.type || '')));

  let board = null;
  const paint = () => {
    if (!document.body) return;
    if (!board) {
      board = document.createElement('div');
      board.id = '__kbd';
      board.textContent = 'キーボード';
      Object.assign(board.style, { position: 'fixed', left: '0', right: '0', zIndex: '2147483647', background: 'linear-gradient(#d3d5db, #c2c5cc)', color: '#5b5e66', font: '600 15px sans-serif', display: 'none', alignItems: 'center', justifyContent: 'center', pointerEvents: 'none', borderTop: '1px solid #a9acb3' });
      document.body.appendChild(board);
    }
    board.style.top = (pan + seenH()) + 'px';
    board.style.height = kh() + 'px';
    board.style.display = open ? 'flex' : 'none';
  };
  const set = (o) => {
    if (o === open) return;
    open = o;
    if (!o) pan = 0;
    paint();
    fake.dispatchEvent(new Event('resize'));
    if (o) follow();
  };

  // 打っている所（カーソルのある行）の、ページの並びの上での上下。欄と同じ書式の、見えない写しで測る
  const caretBox = (a) => {
    const r = a.getBoundingClientRect();
    if (a.tagName !== 'TEXTAREA') return { top: r.top, bottom: r.bottom };
    const cs = getComputedStyle(a);
    if (!/^horizontal/.test(cs.writingMode)) return { top: r.top, bottom: Math.min(r.bottom, r.top + 60) };
    const m = document.createElement('div');
    for (const p of ['fontFamily', 'fontSize', 'fontWeight', 'fontFeatureSettings', 'letterSpacing', 'lineHeight', 'paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft', 'borderTopWidth', 'borderRightWidth', 'borderBottomWidth', 'borderLeftWidth', 'wordBreak', 'overflowWrap', 'lineBreak', 'textIndent', 'tabSize']) m.style[p] = cs[p];
    Object.assign(m.style, { position: 'absolute', visibility: 'hidden', left: '-10000px', top: '0', boxSizing: 'border-box', borderStyle: 'solid', whiteSpace: 'pre-wrap', width: (a.clientWidth + parseFloat(cs.borderLeftWidth) + parseFloat(cs.borderRightWidth)) + 'px' });
    m.textContent = a.value.slice(0, a.selectionEnd);
    const s = document.createElement('span');
    s.textContent = '​';
    m.appendChild(s);
    document.body.appendChild(m);
    const lh = parseFloat(cs.lineHeight) || parseFloat(cs.fontSize) * 1.5;
    const y = r.top + parseFloat(cs.borderTopWidth) + s.offsetTop + s.offsetHeight / 2 - a.scrollTop;
    m.remove();
    return { top: y - lh / 2, bottom: y + lh / 2 };
  };
  // 打っている所がキーボードの下や、見えている所の上に外れたら、見えている所をずらす
  const follow = () => {
    if (!open || !entry(document.activeElement)) return;
    const c = caretBox(document.activeElement);
    const h = seenH();
    let p = pan;
    if (c.bottom > p + h - 6) p = c.bottom - h + 6;
    if (c.top < p + 4) p = c.top - 4;
    p = Math.round(Math.max(0, Math.min(p, window.innerHeight - h)));
    if (p !== pan) { pan = p; paint(); fake.dispatchEvent(new Event('scroll')); }
  };

  // 押したときの処理（click など）の中で focus() したか（iPhone では、そのときだけキーボードが出る）
  let gestureFocus = false;
  const USER = new Set(['click', 'pointerdown', 'pointerup', 'mousedown', 'mouseup', 'touchstart', 'touchend', 'keydown']);
  const nativeFocus = HTMLElement.prototype.focus;
  HTMLElement.prototype.focus = function (...args) {
    const ev = window.event;
    const prev = gestureFocus;
    if (ev && ev.isTrusted && USER.has(ev.type)) gestureFocus = true;
    try { return nativeFocus.apply(this, args); } finally { gestureFocus = prev; }
  };
  let closing = 0;
  // inputmode="none" の欄では、キーボードを出さない（MDN「inputmode」none：No virtual keyboard.）
  const quiet = (el) => el.getAttribute('inputmode') === 'none';
  document.addEventListener('focusin', (e) => {
    if (!entry(e.target) || quiet(e.target)) return;
    // 指（や機器）で押して入った（sourceCapabilities がある）・押したときの処理の中で入った・キーボードが出たまま別の欄へ移った
    if (open || e.sourceCapabilities || gestureFocus) { clearTimeout(closing); set(true); }
  }, true);
  // すでに入っている欄（開いたときにプログラムが入れた欄）を指で押したときも、キーボードを出す
  document.addEventListener('click', (e) => { if (e.isTrusted && entry(e.target) && !quiet(e.target) && e.target === document.activeElement) { clearTimeout(closing); set(true); } }, true);
  // 欄から出たら、キーボードをしまう（ボタンを押したあと、その処理で欄に戻ったときは、しまわない）
  document.addEventListener('focusout', () => { clearTimeout(closing); closing = setTimeout(() => { if (!entry(document.activeElement)) set(false); }, 150); }, true);
  // 欄が作り直されて（画面から外れて）フォーカスが失われたときも、しまう
  setInterval(() => { if (open && !entry(document.activeElement)) set(false); }, 250);
  document.addEventListener('input', () => setTimeout(follow, 0), true);
  document.addEventListener('selectionchange', () => setTimeout(follow, 0));

  window.__kbd = {
    isOpen: () => open,
    height: kh,
    pan: () => (open ? pan : 0),
    /** いま打っている所（カーソルのある行。小さな欄なら欄）の上下（ページの並びの上で）。欄にいないときは null */
    caret: () => (entry(document.activeElement) ? caretBox(document.activeElement) : null),
    /** 見えている所を、ページの並びの上から y px の所へずらす（Safari が打っている所を見せるためにずらしたときのまね） */
    panTo: (y) => { if (!open) return; pan = Math.round(Math.max(0, Math.min(y, window.innerHeight - seenH()))); paint(); fake.dispatchEvent(new Event('scroll')); },
    close: () => { const a = document.activeElement; if (a && a.blur) a.blur(); set(false); },
  };
})();
