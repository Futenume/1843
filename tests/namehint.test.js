// 名前の付け方のヒント（js/namehint.js）の確かめ
//   ・作り方（js/names.js の STYLES）と、ヒントの作り方が食い違っていないか
//   ・文が長すぎないか・読点が多すぎないか（読みにくい説明にならないように）
//   ・画面のボタンの名前（{{絵:名前}} や「」で書いた所）が、本当にアプリにあるか
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
globalThis.window = globalThis.window || globalThis;
globalThis.Tsuzuri = globalThis.Tsuzuri || {};
require('../js/names.js');
require('../js/namehint.js');
const { COMMON, BY_STYLE, BY_KIND, TITLE, forStyle, text } = Tsuzuri.NameHint;
const STYLES = Tsuzuri.Names.STYLES;

/** js/ と css/ の中身をぜんぶつなげたもの（画面に、その言葉があるかを調べる） */
const SRC = fs.readdirSync(path.join(root, 'js'), { recursive: true })
  .filter((f) => String(f).endsWith('.js'))
  .map((f) => fs.readFileSync(path.join(root, 'js', f), 'utf8')).join('\n');

const lines = () => COMMON.flatMap((s) => s.lines)
  .concat(Object.keys(BY_STYLE).flatMap((k) => BY_STYLE[k]))
  .concat(Object.keys(BY_KIND).flatMap((k) => BY_KIND[k]));

test('どの作り方にも、その作り方のヒントがある', () => {
  Object.keys(STYLES).forEach((k) => {
    assert.ok(forStyle(k).length >= 2, `${k}（${STYLES[k].label}）のヒントが足りない`);
  });
  Object.keys(BY_STYLE).forEach((k) => {
    assert.ok(STYLES[k], `${k} は、いまの「名前を考える」に無い作り方`);
  });
  assert.strictEqual(forStyle('nothing-like-this').length, 0);
});

test('技名とお金にも、その場所のヒントがある', () => {
  assert.deepStrictEqual(Object.keys(BY_KIND).sort(), ['money', 'skill']);
  Object.keys(BY_KIND).forEach((k) => {
    assert.ok(forStyle(k).length >= 3, `${k} のヒントが足りない`);
    assert.ok(TITLE[k] && TITLE[k].length <= 16, `${k} の見出しが無い`);
    assert.ok(!BY_STYLE[k], `${k} は「名前を考える」の作り方ではない`);
    assert.ok(text(k).includes(TITLE[k]), `${k} の見出しが、文字の形に入っていない`);
  });
});

test('どの名前にも当てはまるヒントが、まとまって書いてある', () => {
  assert.ok(COMMON.length >= 5, '見出しが少なすぎる');
  const titles = COMMON.map((s) => s.title);
  assert.strictEqual(new Set(titles).size, titles.length, '同じ見出しが2つある');
  COMMON.forEach((s) => {
    assert.ok(s.title.length <= 24, `見出しが長い：${s.title}`);
    assert.ok(s.lines.length >= 2, `${s.title} の中身が少ない`);
  });
});

test('1文は100字まで、読点は3つまで', () => {
  lines().forEach((l) => {
    const plain = l.replace(/\{\{[a-z0-9]+:([^}]+)\}\}/g, '「$1」');
    assert.ok(Array.from(plain).length <= 100, `長い文：${plain}`);
    assert.ok((plain.match(/、/g) || []).length <= 3, `読点が多い文：${plain}`);
    assert.ok(/[。）]$/.test(plain), `文の終わりが句点でない：${plain}`);
  });
});

test('{{絵:名前}} のボタンが、本当にアプリにある', () => {
  const found = [];
  lines().forEach((l) => {
    for (const m of l.matchAll(/\{\{([a-z0-9]+):([^}]+)\}\}/g)) {
      found.push(m[2]);
      // 画面のどこかに、その名前のボタンがあるか（名前のうしろに「（Ctrl+F）」などが付く形も認める）
      const at = [];
      for (let i = SRC.indexOf(`'${m[2]}`); i >= 0; i = SRC.indexOf(`'${m[2]}`, i + 1)) at.push(i);
      assert.ok(at.length > 0, `アプリに無いボタン：${m[2]}`);
      // その絵と、近い所に書いてあるか（別の物の名前を取りちがえていないか）
      const ok = at.some((i) => SRC.slice(Math.max(0, i - 260), i + 260).includes(`'${m[1]}'`));
      assert.ok(ok, `${m[2]} の絵（${m[1]}）が合っていない`);
    }
  });
  assert.ok(found.length >= 3, 'ボタンの絵が1つも無い');
});

test('ヒントに書いた画面の言葉が、本当にアプリにある', () => {
  ['別名・愛称', '特別な読み', '全話で置換', '名前を考える', '検索・置換'].forEach((w) => {
    assert.ok(SRC.includes(w), `アプリに無い言葉：${w}`);
    assert.ok(text('jp').includes(w) || lines().some((l) => l.includes(w)), `ヒントに書いていない言葉：${w}`);
  });
});

test('文字だけの形にすると、見出しと中身が全部入る', () => {
  const t = text('elf');
  COMMON.forEach((s) => assert.ok(t.includes(s.title), `${s.title} が入っていない`));
  forStyle('elf').forEach((l) => assert.ok(t.includes(l), 'この作り方のヒントが入っていない'));
  assert.ok(!/\{\{/.test(t), '{{絵:名前}} が、そのまま残っている');
  assert.ok(text().includes(COMMON[0].title), '作り方を渡さなくても、ヒントは出る');
});
