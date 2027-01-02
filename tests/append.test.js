'use strict';
// 画面に余計な文字（「null」など）が出ないことの、もとを断つ確認。
//   node --test tests/append.test.js
//
// ブラウザの el.append(...) は、Node でないものを文字にしてしまう。
// つまり el.append(あるとき ? 作る() : null) と書くと、無いときに文字の「null」が画面に出る。
// （2026-12-31 に、採点の画面で実際に出ていた不具合。「題材が近い人気作」の欄が無いときだった）
// 夢筆の UI.put(el, ...) と UI.append(el, [...]) は null・false を飛ばすので、
// 「あるときだけ出す」物をまぜるときは、そちらを使う。
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');

function jsFiles(dir) {
  const out = [];
  for (const name of fs.readdirSync(dir)) {
    const p = path.join(dir, name);
    if (fs.statSync(p).isDirectory()) out.push(...jsFiles(p));
    else if (/\.js$/.test(name) && name !== 'sw.js') out.push(p);
  }
  return out;
}

/** src の i 文字目の「(」から、対応する「)」までを取り出す（文字列の中のかっこは数えない） */
function callAt(src, i) {
  let depth = 0, str = null;
  for (let k = i; k < src.length; k++) {
    const c = src[k], prev = src[k - 1];
    if (str) { if (c === str && prev !== '\\') str = null; continue; }
    if (c === '"' || c === "'" || c === '`') { str = c; continue; }
    if (c === '(' || c === '[' || c === '{') depth++;
    else if (c === ')' || c === ']' || c === '}') { depth--; if (depth === 0) return src.slice(i, k + 1); }
  }
  return null;
}

/** かっこの中を、いちばん外側のコンマで分ける */
function topArgs(call) {
  const body = call.slice(1, -1);
  const out = [];
  let cur = '', depth = 0, str = null;
  for (let k = 0; k < body.length; k++) {
    const c = body[k], prev = body[k - 1];
    if (str) { cur += c; if (c === str && prev !== '\\') str = null; continue; }
    if (c === '"' || c === "'" || c === '`') { str = c; cur += c; continue; }
    if (c === '(' || c === '[' || c === '{') depth++;
    if (c === ')' || c === ']' || c === '}') depth--;
    if (c === ',' && depth === 0) { out.push(cur); cur = ''; continue; }
    cur += c;
  }
  if (cur.trim()) out.push(cur);
  return out;
}

function risky() {
  const bad = [];
  for (const file of jsFiles(path.join(ROOT, 'js'))) {
    const src = fs.readFileSync(file, 'utf8');
    const re = /\.(append|prepend|replaceChildren|before|after)\(/g;
    let m;
    while ((m = re.exec(src))) {
      const before = src.slice(Math.max(0, m.index - 14), m.index).trim();
      if (/(^|[^\w.])(UI|NS\.UI)(\(\))?$/.test(before)) continue; // UI.append / UI().append は安全
      const call = callAt(src, m.index + m[0].length - 1);
      if (!call) continue;
      for (const arg of topArgs(call)) {
        const t = arg.trim();
        // 「… ? 作る() : null」のように、無いときが null・undefined・false になる引数
        if (/:\s*(null|undefined|false)\s*$/.test(t) || /^(null|undefined|false)$/.test(t)) {
          bad.push(`${path.relative(ROOT, file)}:${src.slice(0, m.index).split('\n').length}  ${t.replace(/\s+/g, ' ').slice(0, 80)}`);
        }
      }
    }
  }
  return bad;
}

test('画面：ブラウザの append に、null になるかもしれない物をそのまま渡していない（文字の「null」が出るため）', () => {
  const bad = risky();
  assert.deepEqual(bad, [], '見つかった所（UI.put か UI.append を使ってください）：\n' + bad.join('\n'));
});

test('確認の仕組み自体が働いている（わざと危ない書き方を読ませると、見つけられる）', () => {
  // 上の確認が、ただ何も見つけていないだけ、ということがないように、同じ見分け方を試す
  const sample = "el.append(h('p', null, 'あ'), ok ? h('p', null, 'い') : null);";
  const call = callAt(sample, sample.indexOf('.append(') + '.append('.length - 1);
  const args = topArgs(call);
  assert.equal(args.length, 2);
  assert.match(args[1].trim(), /:\s*null$/);
  // h() の中の null は、夢筆の h() が飛ばすので、見つけなくてよい
  const safe = "el.appendChild(h('div', null, ok ? h('p', null, 'い') : null));";
  assert.doesNotMatch(topArgs(callAt(safe, safe.indexOf('(')))[0].trim(), /:\s*null\s*$/);
});

test('UI.put と UI.append は、null・false・配列を正しく扱うと書いてある', () => {
  const util = fs.readFileSync(path.join(ROOT, 'js', 'util.js'), 'utf8');
  assert.match(util, /function put\(el, \.\.\.children\)/, 'UI.put がある');
  assert.match(util, /if \(c == null \|\| c === false\) return;/, 'null と false を飛ばしている');
  assert.match(util, /NS\.UI = \{[^}]*\bput\b/, 'put を外から使えるようにしている');
  assert.match(util, /NS\.UI = \{[^}]*\bsame\b/, 'same（書いた人の言葉を、訳さずに出す）も外から使えるようにしている');
});
