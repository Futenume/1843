/*
 * 綴り — パスワードで守る（AI の APIキー・バックアップの暗号化）
 * ブラウザに入っている Web Crypto API だけを使う（暗号の計算そのものは自分で書かない）。
 *  ・パスワード → 鍵：PBKDF2-HMAC-SHA256 を60万回（OWASP「Password Storage Cheat Sheet」の推奨値）。
 *    塩（salt）は暗号化のたびに16バイトの乱数なので、同じパスワードでも毎回ちがう鍵になる
 *  ・暗号化：AES-GCM（256ビット）。IV（12バイト）も暗号化のたびに新しい乱数（同じ鍵で使い回さない：NIST SP 800-38D）
 *  ・AES-GCM は改ざんも見破る。パスワードが違うときや、ファイルが書き換えられたときは、開けずに失敗する
 *  ・何の暗号文か（APIキー／バックアップ）と、暗号の設定を「追加データ（AAD）」に入れて、取り違えや書き換えを防ぐ
 *  ・パスワードは15文字以上・よくあるものは断る・文字の種類は問わない・貼り付けてよい・表示して確かめられる
 *   （NIST SP 800-63B-4「Passwords」）。全角で打った英数字は半角とみなす（日本語入力のオン・オフで開けなくならないように）
 * パスワードはどこにも保存しない。忘れると、暗号化したものは誰にも（このアプリにも）開けない。
 */
(function (NS) {
  'use strict';
  const FORMAT = 'tsuzuri-enc';
  const VERSION = 1;
  const ITER = 600000;
  const MIN_ITER = 100000;
  const MAX_ITER = 10000000; // ファイルに書かれた回数が極端だと、開くだけで固まるので断る
  const MIN_LEN = 15;
  const MAX_LEN = 256;
  const MAX_PLAIN = 512 * 1024 * 1024; // 展開したあとの大きさの上限（壊れたファイルで固まらないように）
  const te = new TextEncoder();
  const td = new TextDecoder();
  const C = () => globalThis.crypto;

  function supported() {
    const c = C();
    return !!(c && c.subtle && typeof c.getRandomValues === 'function');
  }
  function random(n) { const a = new Uint8Array(n); C().getRandomValues(a); return a; }
  function b64(u8) {
    let s = '';
    for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
    return btoa(s);
  }
  function unb64(s) {
    if (typeof s !== 'string' || !/^[A-Za-z0-9+/]*={0,2}$/.test(s)) throw err('BAD_FORMAT');
    const bin = atob(s);
    const u = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
    return u;
  }
  function err(code, msg) {
    const e = new Error(msg || ({
      WRONG_PASSWORD: 'パスワードが違うか、ファイルが壊れています',
      BAD_FORMAT: '暗号化されたデータの形式が正しくありません',
      UNSUPPORTED: 'このブラウザでは暗号化を使えません',
      TOO_BIG: 'データが大きすぎます',
    }[code] || code));
    e.code = code;
    return e;
  }

  /** パスワードをそろえる：Unicode の NFC（NIST SP 800-63B-4）＋全角の英数字・記号・空白を半角に */
  function normPw(pw) {
    return String(pw == null ? '' : pw).normalize('NFC')
      .replace(/[！-～]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xFEE0))
      .replace(/　/g, ' ');
  }

  // よく使われるパスワード・このアプリにちなむ語（数字や記号を足しただけのものも断る）
  const COMMON = new Set(['password', 'passwd', 'pass', 'passw', 'pw', 'qwerty', 'qwertyuiop', 'asdf', 'asdfghjkl', 'zxcvbnm', 'iloveyou', 'letmein', 'welcome', 'admin', 'administrator',
    'root', 'user', 'login', 'monkey', 'dragon', 'sunshine', 'princess', 'football', 'baseball', 'soccer', 'superman', 'batman', 'pokemon', 'master', 'shadow', 'secret',
    'changeme', 'test', 'guest', 'abc', 'abcd', 'abcdef', 'abcabc', 'tsuzuri', 'anthropic', 'claude', 'apikey', 'api', 'key', 'backup', 'novel', 'shousetsu', 'shosetsu',
    'syousetsu', 'nihon', 'japan', 'tokyo', 'sakura', 'doraemon', 'naruto', 'pikachu']);
  const SEQS = ['01234567890', '09876543210', 'abcdefghijklmnopqrstuvwxyza', 'zyxwvutsrqponmlkjihgfedcbaz', 'qwertyuiop', 'poiuytrewq', 'asdfghjkl', 'lkjhgfdsa', 'zxcvbnm', 'mnbvcxz',
    '1qaz2wsx3edc4rfv5tgb6yhn7ujm8ik9ol0p', 'あいうえおかきくけこさしすせそたちつてとなにぬねのはひふへほまみむめもやゆよらりるれろわをん'];
  function sequential(s) {
    const ch = [...s];
    if (ch.length < 4) return false;
    let adj = 0;
    for (let i = 1; i < ch.length; i++) {
      const pair = ch[i - 1] + ch[i];
      if (pair[0] === pair[1] || SEQS.some((q) => q.includes(pair))) adj++;
    }
    return adj >= (ch.length - 1) * 0.8;
  }

  /**
   * パスワードを確かめる。{ ok, msg }。opts.secret はパスワードにしてはいけない文字列（APIキーそのもの）
   * 文字の種類（大文字・記号を入れる など）は求めない。長さと、よくあるものでないかだけを見る（NIST SP 800-63B-4）
   */
  function checkPassword(pw, opts) {
    opts = opts || {};
    const p = normPw(pw);
    const n = [...p].length;
    if (!n) return { ok: false, msg: `${MIN_LEN}文字以上のパスワードを決めてください` };
    if (n < MIN_LEN) return { ok: false, msg: `あと${MIN_LEN - n}文字（${MIN_LEN}文字以上にしてください）` };
    if (n > MAX_LEN) return { ok: false, msg: `${MAX_LEN}文字までにしてください` };
    const low = p.toLowerCase();
    if (new Set([...low.replace(/\s/g, '')]).size < 5) return { ok: false, msg: '同じ文字のくり返しが多すぎます' };
    const core = low.replace(/[\s!-/:-@[-`{-~]/g, '');
    if (sequential(core)) return { ok: false, msg: '1234… や abcd…、キーボードの並びのような、規則的な並びは使えません' };
    const word = low.replace(/[\d\s!-/:-@[-`{-~]/g, '');
    if (!word || COMMON.has(word) || [...COMMON].some((w) => w.length >= 4 && word.replace(new RegExp(w, 'g'), '') === '')) {
      return { ok: false, msg: 'よく使われるパスワードに近いので使えません（数字や記号を足しただけのものも）' };
    }
    if (opts.secret && opts.secret.length >= 8 && (p.includes(opts.secret) || opts.secret.includes(p))) return { ok: false, msg: 'APIキーそのものはパスワードにできません' };
    return { ok: true, msg: n < 20 ? '使えます（長いほど安全です。ことばを4つ以上つなげた文がおすすめ）' : '十分な長さです' };
  }

  async function deriveKey(pw, salt, iter) {
    const base = await C().subtle.importKey('raw', te.encode(normPw(pw)), 'PBKDF2', false, ['deriveKey']);
    return C().subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: iter }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  }

  /** パスワードから鍵を作っておく（自動バックアップのように、同じパスワードで何度も暗号化するとき）。鍵は取り出せない形で作る */
  async function makeKey(pw, iter) {
    if (!supported()) throw err('UNSUPPORTED');
    const salt = random(16);
    const it = iter || ITER;
    return { key: await deriveKey(pw, salt, it), salt: b64(salt), iter: it };
  }

  function aad(purpose, zip, iter, salt) { return te.encode([FORMAT, VERSION, purpose, zip || '-', iter, salt].join('|')); }

  async function pump(stream, limit) {
    const reader = stream.getReader();
    const parts = [];
    let n = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      n += value.length;
      if (n > limit) { reader.cancel().catch(() => {}); throw err('TOO_BIG'); }
      parts.push(value);
    }
    const out = new Uint8Array(n);
    let o = 0;
    parts.forEach((p) => { out.set(p, o); o += p.length; });
    return out;
  }
  const canZip = () => typeof CompressionStream === 'function' && typeof DecompressionStream === 'function' && typeof Blob === 'function';
  const gzip = (u8) => pump(new Blob([u8]).stream().pipeThrough(new CompressionStream('gzip')), Infinity);
  const gunzip = (u8) => pump(new Blob([u8]).stream().pipeThrough(new DecompressionStream('gzip')), MAX_PLAIN);

  /**
   * 文字列を暗号化して、JSON にできる入れ物を返す。
   * pwOrKey はパスワード（文字列）か、makeKey() の結果。purpose は 'apikey' や 'backup'（開くときに同じものを渡す）
   */
  async function seal(text, pwOrKey, purpose, opts) {
    if (!supported()) throw err('UNSUPPORTED');
    opts = opts || {};
    const k = typeof pwOrKey === 'string' ? await makeKey(pwOrKey, opts.iter) : pwOrKey;
    let data = te.encode(String(text));
    const zip = opts.zip !== false && data.length > 1024 && canZip() ? 'gzip' : '';
    if (zip) data = await gzip(data);
    const iv = random(12);
    const ct = new Uint8Array(await C().subtle.encrypt({ name: 'AES-GCM', iv, additionalData: aad(purpose, zip, k.iter, k.salt), tagLength: 128 }, k.key, data));
    return {
      format: FORMAT, v: VERSION, purpose,
      kdf: { name: 'PBKDF2', hash: 'SHA-256', iter: k.iter, salt: k.salt },
      cipher: { name: 'AES-GCM', iv: b64(iv) },
      zip, data: b64(ct),
    };
  }

  function isSealed(o) { return !!o && typeof o === 'object' && o.format === FORMAT && typeof o.data === 'string'; }

  function checkBox(o, purpose) {
    if (!isSealed(o)) throw err('BAD_FORMAT');
    if (o.v !== VERSION) throw err('BAD_FORMAT', 'このアプリより新しい形式で暗号化されています。綴りを新しくしてから開いてください');
    if (purpose && o.purpose !== purpose) throw err('BAD_FORMAT');
    const kdf = o.kdf || {};
    const it = kdf.iter;
    if (kdf.name !== 'PBKDF2' || kdf.hash !== 'SHA-256' || !Number.isInteger(it) || it < MIN_ITER || it > MAX_ITER) throw err('BAD_FORMAT');
    if (!o.cipher || o.cipher.name !== 'AES-GCM') throw err('BAD_FORMAT');
    if (o.zip && o.zip !== 'gzip') throw err('BAD_FORMAT');
    const salt = unb64(kdf.salt);
    const iv = unb64(o.cipher.iv);
    if (salt.length < 16 || salt.length > 64 || iv.length !== 12) throw err('BAD_FORMAT');
    return { salt, iv, iter: it };
  }

  /** 入れ物の salt に合った鍵を、パスワードから作る（同じファイルを何度も開くとき用） */
  async function keyFor(o, pw) {
    const { salt, iter } = checkBox(o);
    return { key: await deriveKey(pw, salt, iter), salt: o.kdf.salt, iter };
  }

  /** 暗号化された入れ物を開いて、元の文字列を返す。パスワードが違えば code='WRONG_PASSWORD' のエラー */
  async function open(o, pwOrKey, purpose) {
    if (!supported()) throw err('UNSUPPORTED');
    const { salt, iv, iter } = checkBox(o, purpose);
    const key = typeof pwOrKey === 'string' ? await deriveKey(pwOrKey, salt, iter) : pwOrKey.key;
    let plain;
    try {
      plain = new Uint8Array(await C().subtle.decrypt({ name: 'AES-GCM', iv, additionalData: aad(o.purpose, o.zip, iter, o.kdf.salt), tagLength: 128 }, key, unb64(o.data)));
    } catch (e) {
      throw err('WRONG_PASSWORD');
    }
    if (o.zip === 'gzip') {
      if (!canZip()) throw err('UNSUPPORTED', 'このブラウザでは、このファイルを開けません（新しいブラウザで開いてください）');
      plain = await gunzip(plain);
    }
    return td.decode(plain);
  }

  // ───── AI の APIキーの形を確かめる ─────
  /**
   * 貼り付けたキーを確かめる。{ ok, key, msg, warn }
   * ・前後の空白や見えない文字は取る（コピーで混ざりやすい）
   * ・管理用のキー（sk-ant-admin…）は、組織のメンバーやキーを操作できてしまうので、ブラウザには入れさせない
   * ・ログイン用・サブスクリプション用の情報（sk-ant-sid… / sk-ant-oat…）も断る
   */
  function checkApiKey(raw) {
    const key = String(raw == null ? '' : raw).replace(/[\s​-‍⁠﻿]/g, '');
    if (!key) return { ok: false, msg: 'APIキーを貼り付けてください' };
    if (/^sk-ant-admin/i.test(key)) return { ok: false, msg: '管理用のキー（Admin API key：sk-ant-admin…）は使えません。組織のメンバーやキーを操作できる強いキーなので、ブラウザには入れないでください。Console の「API keys」で作る、ふつうのキー（sk-ant-api…）を使ってください' };
    if (/^sk-ant-(sid|oat|ort)/i.test(key)) return { ok: false, msg: 'これはAPIキーではなく、ログインやサブスクリプション用の情報です。誰にも渡さず、入れないでください。Console の「API keys」で作るキー（sk-ant-api…）を使ってください' };
    if (!/^sk-ant-[A-Za-z0-9_-]+$/.test(key)) return { ok: false, msg: 'Anthropic のAPIキー（sk-ant-… で始まる英数字）ではないようです' };
    if (key.length < 40) return { ok: false, msg: 'キーが短すぎます（途中までしか貼り付けられていないかもしれません）' };
    if (key.length > 400) return { ok: false, msg: 'キーが長すぎます' };
    return { ok: true, key, warn: /^sk-ant-api\d+-/.test(key) ? '' : '見慣れない形のキーです。使えないときは、Console で作り直してください' };
  }
  /** 画面に出すときの形（先頭の種類と、末尾4文字だけ） */
  function maskKey(key) {
    const k = String(key || '');
    if (!k) return '';
    const m = /^(sk-ant-[a-z]+\d*-)/i.exec(k);
    return (m ? m[1] : k.slice(0, 7)) + '…' + k.slice(-4);
  }

  // ───── 画面：パスワードを決める・入れる ─────
  function ui() { return NS.UI; }
  function pwInput(autocomplete, label) {
    return ui().h('input', { class: 'input', type: 'password', autocomplete, spellcheck: 'false', autocapitalize: 'off', autocorrect: 'off', 'aria-label': label, maxlength: 1024 });
  }
  function showToggle(inputs) {
    const { h } = ui();
    return h('label', { class: 'check small' },
      h('input', { type: 'checkbox', onchange: (e) => inputs.forEach((i) => { i.type = e.target.checked ? 'text' : 'password'; }) }), 'パスワードを表示する');
  }
  // パスワードを覚えるアプリ（ブラウザのパスワード管理など）が、何のパスワードかを区別できるように
  function accountField(name) {
    return ui().h('input', { type: 'text', class: 'visually-hidden', autocomplete: 'username', value: name, readOnly: true, tabindex: '-1', 'aria-hidden': 'true' });
  }

  /**
   * 新しいパスワードを決めてもらう（確認のため2回入れる）。決めたパスワードを返す。やめたら null
   * opts: { title, message, account, okLabel, secret, warn }
   */
  function askNewPassword(opts) {
    opts = opts || {};
    const { h, modal } = ui();
    return new Promise((resolve) => {
      let done = false;
      const p1 = pwInput('new-password', '新しいパスワード');
      const p2 = pwInput('new-password', '新しいパスワード（確認）');
      const hint = h('p', { class: 'small muted pw-hint', 'aria-live': 'polite' });
      const ok = h('button', { type: 'submit', class: 'btn btn-primary', disabled: true }, opts.okLabel || 'このパスワードにする');
      const update = () => {
        const r = checkPassword(p1.value, { secret: opts.secret });
        let msg = r.msg;
        let good = r.ok;
        if (r.ok && p2.value && normPw(p1.value) !== normPw(p2.value)) { msg = '2つのパスワードが一致しません'; good = false; }
        else if (r.ok && !p2.value) { msg = r.msg + '。確認のため、もう一度入れてください'; good = false; }
        hint.textContent = msg;
        hint.classList.toggle('pw-ok', r.ok);
        ok.disabled = !good;
      };
      p1.addEventListener('input', update);
      p2.addEventListener('input', update);
      update();
      const form = h('form', { class: 'stack pw-form', autocomplete: 'on', onsubmit: (e) => {
        e.preventDefault();
        if (ok.disabled) return;
        done = true;
        resolve(p1.value);
        close();
      } },
      accountField(opts.account || '綴り'),
      opts.message ? h('p', { class: 'small' }, opts.message) : null,
      h('label', { class: 'field' }, h('span', { class: 'field-label' }, 'パスワード（15文字以上）'), p1),
      h('label', { class: 'field' }, h('span', { class: 'field-label' }, 'もう一度'), p2),
      showToggle([p1, p2]),
      hint,
      h('p', { class: 'small warn-text' }, opts.warn || 'パスワードはどこにも保存されません。忘れると、誰にも（このアプリにも）元に戻せません。パスワードを覚えるアプリなどに控えてください。'),
      h('div', { class: 'row pw-actions' }, h('button', { type: 'button', class: 'btn btn-ghost', onclick: () => close() }, 'やめる'), ok));
      const close = modal({ title: opts.title || 'パスワードを決める', body: form, onClose: () => { if (!done) resolve(null); } });
    });
  }

  /**
   * 決めてあるパスワードを入れてもらう。verify(pw) が値を返したら、その値で終わる（例外なら、その文を出して入れ直してもらう）
   * opts: { title, message, account, okLabel, verify, forgot: { label, text, onClick } }。やめたら null
   */
  function askPassword(opts) {
    opts = opts || {};
    const { h, modal } = ui();
    return new Promise((resolve) => {
      let done = false;
      let busy = false;
      const p = pwInput('current-password', 'パスワード');
      const msg = h('p', { class: 'small error-text', 'aria-live': 'assertive' });
      const ok = h('button', { type: 'submit', class: 'btn btn-primary' }, opts.okLabel || '開く');
      const forgot = opts.forgot ? h('details', { class: 'small pw-forgot' }, h('summary', null, opts.forgot.label || 'パスワードを忘れたとき'),
        h('p', null, opts.forgot.text || ''),
        opts.forgot.onClick ? h('button', { type: 'button', class: 'btn btn-sm btn-danger', onclick: async () => {
          if (await opts.forgot.onClick()) { done = true; resolve(null); close(); }
        } }, opts.forgot.button || '消す') : null) : null;
      const form = h('form', { class: 'stack pw-form', onsubmit: async (e) => {
        e.preventDefault();
        if (busy || !p.value) return;
        busy = true;
        ok.disabled = true;
        const label = ok.textContent;
        ok.textContent = '確かめています…';
        msg.textContent = '';
        try {
          const r = await opts.verify(p.value);
          done = true;
          resolve(r);
          close();
        } catch (er) {
          msg.textContent = (er && er.message) || String(er);
          p.select();
        } finally {
          busy = false;
          ok.disabled = false;
          ok.textContent = label;
        }
      } },
      accountField(opts.account || '綴り'),
      opts.message ? h('p', { class: 'small' }, opts.message) : null,
      h('label', { class: 'field' }, h('span', { class: 'field-label' }, 'パスワード'), p),
      showToggle([p]),
      msg,
      forgot,
      h('div', { class: 'row pw-actions' }, h('button', { type: 'button', class: 'btn btn-ghost', onclick: () => close() }, 'やめる'), ok));
      const close = modal({ title: opts.title || 'パスワードを入れる', body: form, onClose: () => { if (!done) resolve(null); } });
    });
  }

  NS.Secure = { supported, seal, open, isSealed, makeKey, keyFor, checkPassword, normPw, checkApiKey, maskKey, askNewPassword, askPassword, MIN_LEN, ITER };
})(globalThis.Tsuzuri = globalThis.Tsuzuri || {});
