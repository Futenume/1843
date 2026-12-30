// アプリのソースの確かめ：1つのファイルの同じ深さに、同じ名前の function を2つ書いていないか
// （JavaScript では、後に書いた方が、前の方を黙って置きかえる。エラーは出ないので、画面の試験では気づきにくい）
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

/** [名前, 前の行, 後の行] … 同じ字下げの行に、同じ名前の function があるもの */
function twice(text) {
  const seen = new Map(); const out = [];
  text.split('\n').forEach((l, i) => { const m = /^( *)(?:async )?function\*? ([\w$]+)\(/.exec(l); if (!m) return; const k = m[1].length + ' ' + m[2]; if (seen.has(k)) out.push([m[2], seen.get(k), i + 1]); seen.set(k, i + 1); });
  return out;
}

test('同じ名前の function が、1つのファイルに2つ無い', () => {
  const root = path.join(__dirname, '..', 'js'); const bad = []; let files = 0;
  (function walk(d) {
    for (const f of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, f.name);
      if (f.isDirectory()) { if (f.name !== 'vendor') walk(p); } else if (f.name.endsWith('.js')) { files++; twice(fs.readFileSync(p, 'utf8')).forEach((b) => bad.push(`${path.relative(root, p)}：${b[0]}（${b[1]} 行と ${b[2]} 行）`)); }
    }
  })(root);
  assert.ok(files > 80, files + ' ファイル'); assert.deepStrictEqual(bad, []);
});

test('この確かめ方で、重なりが見つかる', () => {
  assert.deepStrictEqual(twice('  function a(x) {\n  }\n  async function b() {\n  }\n  function a() {\n  }'), [['a', 1, 5]]);
  assert.deepStrictEqual(twice('  function a() {\n    function b() {}\n  }\n  function b() {\n  }'), [], '深さがちがえば、別のもの');
});
