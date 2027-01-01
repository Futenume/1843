// 貼った画像から陸と海を読み取る所（js/mapshape.js）と、読み取った形を地形に直す所（js/mapengine.js の heightsFromMask）のテスト
// （node --test tests/mapshape.test.js）
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');

globalThis.location = { href: 'https://example.invalid/app/', protocol: 'https:' };
require('../js/mapshape.js');
require('../js/mapengine.js');
const SH = globalThis.Tsuzuri.MapShape;
const E = globalThis.Tsuzuri.MapEngine;

/** マスごとの色を作る。paint(x, y) が [r, g, b] を返す */
function pixels(gw, gh, paint) {
  const px = new Uint8ClampedArray(gw * gh * 4);
  for (let y = 0; y < gh; y++) {
    for (let x = 0; x < gw; x++) {
      const [r, g, b] = paint(x, y);
      const k = (y * gw + x) * 4;
      px[k] = r; px[k + 1] = g; px[k + 2] = b; px[k + 3] = 255;
    }
  }
  return px;
}

const SEA = [40, 90, 160];
const LAND = [200, 180, 130];
const WHITE = [255, 255, 255];
const INK = [20, 20, 20];

/** まん中に四角い島がある、色を塗った地図 */
const islandPx = (gw, gh, pad) => pixels(gw, gh, (x, y) => (x >= pad && y >= pad && x < gw - pad && y < gh - pad ? LAND : SEA));

test('色の隔たりと明るさを、ちゃんと測る', () => {
  assert.equal(SH.gap(0, 0, 0, 0, 0, 0), 0);
  assert.ok(SH.gap(255, 255, 255, 0, 0, 0) > 0.99);
  assert.ok(SH.gap(...SEA, ...LAND) > 0.2);
  assert.ok(SH.lum(255, 255, 255) > 0.99);
  assert.ok(SH.lum(0, 0, 0) < 0.01);
  assert.ok(SH.lum(...INK) < 0.2);
});

test('画像の中で多い色を、多い順に返す', () => {
  const px = islandPx(40, 30, 8);
  const list = SH.mainColours(px, 40, 30, 6);
  assert.ok(list.length >= 2);
  // 海のほうが広いので先に来る
  assert.ok(SH.gap(list[0].r, list[0].g, list[0].b, ...SEA) < 0.07);
  assert.ok(list.some((c) => SH.gap(c.r, c.g, c.b, ...LAND) < 0.07));
  // 近すぎる色は、ひとまとめにしている
  for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
    assert.ok(SH.gap(list[i].r, list[i].g, list[i].b, list[j].r, list[j].g, list[j].b) >= 0.09);
  }
});

test('海の色は、画像の縁から当てる', () => {
  const sea = SH.guessSea(islandPx(40, 30, 6), 40, 30);
  assert.ok(SH.gap(sea.r, sea.g, sea.b, ...SEA) < 0.07);
});

test('縁に青がまじっていれば、青を海に選ぶ', () => {
  // 縁の半分は灰色、半分は青。青のほうを海とみなしてほしい
  const px = pixels(40, 30, (x, y) => (x < 20 ? [130, 130, 130] : SEA));
  const sea = SH.guessSea(px, 40, 30);
  assert.ok(SH.gap(sea.r, sea.g, sea.b, ...SEA) < 0.07);
});

test('読み取り方のあたり：色の地図は「色で分ける」・白い紙の線画は「外側を海にする」', () => {
  assert.equal(SH.suggest(islandPx(40, 30, 6), 40, 30), 'colour');
  // うすい水色の海でも「色で分ける」（明るいが、色みがあるので紙ではない）
  const pale = pixels(40, 30, (x, y) => (x >= 10 && x < 30 && y >= 8 && y < 22 ? [58, 47, 32] : [188, 217, 238]));
  assert.equal(SH.suggest(pale, 40, 30), 'colour');
  // 白い紙に、太い線で四角を描いた絵
  const line = pixels(40, 30, (x, y) => {
    const on = (x >= 10 && x <= 29 && (y === 8 || y === 9 || y === 21 || y === 22)) || (y >= 8 && y <= 22 && (x === 10 || x === 11 || x === 28 || x === 29));
    return on ? INK : WHITE;
  });
  assert.equal(SH.suggest(line, 40, 30), 'outline');
});

test('色で分ける：海の色に近いマスだけ海になる', () => {
  const gw = 40; const gh = 30;
  const m = SH.byColour(islandPx(gw, gh, 10), gw, gh, { r: SEA[0], g: SEA[1], b: SEA[2] }, 1);
  assert.equal(m.length, gw * gh);
  assert.equal(m[0], 0, '左上は海');
  assert.equal(m[15 * gw + 20], 1, 'まん中は陸');
  const st = SH.stats(m, gw, gh);
  assert.equal(st.land, (gw - 20) * (gh - 20));
  assert.equal(st.islands, 1);
  assert.equal(st.lakes, 0);
});

test('色で分ける：うすい色どうしでも、陸と海が分かれる', () => {
  // 手描きの地図によくある、うすい水色の海と砂色の陸（決まった隔たりで切ると分かれない組み合わせ）
  const gw = 80; const gh = 60;
  const PALE_SEA = [188, 217, 238];
  const PALE_LAND = [232, 220, 186];
  const px = pixels(gw, gh, (x, y) => (x >= 20 && y >= 15 && x < 60 && y < 45 ? PALE_LAND : PALE_SEA));
  const sea = { r: PALE_SEA[0], g: PALE_SEA[1], b: PALE_SEA[2] };
  assert.ok(SH.gap(...PALE_SEA, ...PALE_LAND) < 0.2, '2つの色は、とても近い');
  const st = SH.stats(SH.byColour(px, gw, gh, sea, 1), gw, gh);
  assert.equal(st.land, 40 * 30);
  assert.equal(st.islands, 1);
});

test('色で分ける：分かれめを動かすと、陸と海の広さが変わる', () => {
  const gw = 60; const gh = 40;
  // 陸のふちが、海の色へだんだん近づく（手で塗った地図のように）。主な色は、海と陸の2つだけとして読む
  const px = pixels(gw, gh, (x, y) => {
    if (x < 20) return SEA;
    const k = Math.min(1, (x - 20) / 20);
    return [Math.round(SEA[0] + (LAND[0] - SEA[0]) * k), Math.round(SEA[1] + (LAND[1] - SEA[1]) * k), Math.round(SEA[2] + (LAND[2] - SEA[2]) * k)];
  });
  const sea = { r: SEA[0], g: SEA[1], b: SEA[2] };
  const two = [{ r: LAND[0], g: LAND[1], b: LAND[2], n: 1 }];
  const wide = SH.stats(SH.byColour(px, gw, gh, sea, SH.BIAS[0], two), gw, gh).land;
  const mid = SH.stats(SH.byColour(px, gw, gh, sea, SH.BIAS[2], two), gw, gh).land;
  const narrow = SH.stats(SH.byColour(px, gw, gh, sea, SH.BIAS[4], two), gw, gh).land;
  assert.ok(wide < mid, '海がわへ動かすと陸が減る');
  assert.ok(mid < narrow, '陸がわへ動かすと陸が増える');
  assert.equal(SH.BIAS.length, SH.BIAS_LABEL.length);
  assert.equal(SH.INK.length, SH.INK_LABEL.length);
  assert.equal(SH.BIAS[2], 1, 'まん中は 1');
});

test('色で分ける：海の色しかない画像は、全部海になる', () => {
  const gw = 20; const gh = 20;
  const px = pixels(gw, gh, () => SEA);
  const st = SH.stats(SH.byColour(px, gw, gh, { r: SEA[0], g: SEA[1], b: SEA[2] }, 1), gw, gh);
  assert.equal(st.land, 0);
  assert.equal(SH.usable(st), false);
});

test('外側を海にする：線で囲まれた内側が陸になる', () => {
  const gw = 40; const gh = 30;
  const px = pixels(gw, gh, (x, y) => {
    const on = (x >= 10 && x <= 29 && (y === 8 || y === 21)) || (y >= 8 && y <= 21 && (x === 10 || x === 29));
    return on ? INK : WHITE;
  });
  const m = SH.byOutline(px, gw, gh, 0.42);
  assert.equal(m[0], 0, '外は海');
  assert.equal(m[15 * gw + 20], 1, '囲まれた内側は陸');
  assert.equal(m[8 * gw + 10], 1, '線そのものも陸に数える');
  const st = SH.stats(m, gw, gh);
  assert.equal(st.islands, 1);
  assert.ok(st.land >= 20 * 14 && st.land <= 20 * 14 + 80);
});

test('外側を海にする：囲まれていない線は、陸にならない', () => {
  const gw = 30; const gh = 20;
  // まん中に、つながっていない短い線を1本だけ引く
  const px = pixels(gw, gh, (x, y) => (y === 10 && x >= 5 && x <= 20 ? INK : WHITE));
  const m = SH.byOutline(px, gw, gh, 0.42);
  const st = SH.stats(m, gw, gh);
  assert.equal(st.land, 16, '線の16マスだけが陸');
});

test('つながったかたまりを、正しく数える', () => {
  const gw = 10; const gh = 6;
  const m = new Uint8Array(gw * gh);
  m[0] = 1; m[1] = 1; m[gw] = 1;     // 左上のかたまり（3マス・縁に届く）
  m[3 * gw + 5] = 1;                  // ぽつんと1マス
  const L = SH.blobs(m, gw, gh, 1);
  assert.equal(L.sizes.length, 2);
  assert.deepEqual(L.sizes.slice().sort((a, b) => a - b), [1, 3]);
  assert.equal(L.edge[L.id[0]], true);
  assert.equal(L.edge[L.id[3 * gw + 5]], false);
});

test('手直し：小さな点を消し、囲まれた小さな穴を埋める', () => {
  const gw = 40; const gh = 30;
  const m = new Uint8Array(gw * gh);
  // 20×14 の陸
  for (let y = 8; y < 22; y++) for (let x = 10; x < 30; x++) m[y * gw + x] = 1;
  // 陸の中に、文字のような小さな穴（2マス）
  m[14 * gw + 18] = 0; m[14 * gw + 19] = 0;
  // 海の中に、汚れのような小さな点（1マス）
  m[3 * gw + 3] = 1;
  const before = SH.stats(m, gw, gh);
  assert.equal(before.islands, 2);
  assert.equal(before.lakes, 1);
  const out = SH.clean(m, gw, gh, { specks: 4, fill: 4 });
  const after = SH.stats(out, gw, gh);
  assert.equal(after.islands, 1, '汚れの点は消えた');
  assert.equal(after.lakes, 0, '小さな穴は埋まった');
  assert.equal(after.land, 20 * 14);
  assert.equal(m[3 * gw + 3], 1, 'もとの形は書き換えない');
});

test('手直し：大きな湖は、埋めずに残す', () => {
  const gw = 40; const gh = 30;
  const m = new Uint8Array(gw * gh);
  for (let y = 4; y < 26; y++) for (let x = 4; x < 36; x++) m[y * gw + x] = 1;
  for (let y = 10; y < 20; y++) for (let x = 14; x < 26; x++) m[y * gw + x] = 0; // 10×12 の湖
  const out = SH.clean(m, gw, gh, { specks: 4, fill: 4 });
  assert.equal(SH.stats(out, gw, gh).lakes, 1, '湖は残る');
});

test('手直し：いちばん大きい陸だけ残せる', () => {
  const gw = 40; const gh = 30;
  const m = new Uint8Array(gw * gh);
  for (let y = 4; y < 14; y++) for (let x = 4; x < 16; x++) m[y * gw + x] = 1; // 大きい島
  for (let y = 20; y < 25; y++) for (let x = 28; x < 33; x++) m[y * gw + x] = 1; // 小さい島
  assert.equal(SH.stats(m, gw, gh).islands, 2);
  const out = SH.clean(m, gw, gh, { specks: 0, fill: 0, biggest: true });
  const st = SH.stats(out, gw, gh);
  assert.equal(st.islands, 1);
  assert.equal(st.land, 10 * 12);
});

test('使える形かどうかを見分ける（陸が無い・ほとんど陸は、作らせない）', () => {
  assert.equal(SH.usable({ land: 0, ratio: 0 }), false);
  assert.equal(SH.usable({ land: 5, ratio: 0.01 }), false);
  assert.equal(SH.usable({ land: 900, ratio: 0.99 }), false);
  assert.equal(SH.usable({ land: 400, ratio: 0.33 }), true);
});

// ───── 読み取った形 → 夢筆の地形 ─────

/** まん中に丸い島がある形 */
function blob(gw, gh) {
  const m = new Uint8Array(gw * gh);
  for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) {
    const dx = (x - gw / 2) / (gw * 0.36); const dy = (y - gh / 2) / (gh * 0.36);
    if (dx * dx + dy * dy < 1) m[y * gw + x] = 1;
  }
  return m;
}

test('読み取った形から、陸は高く・海は低い地形になる', () => {
  const gw = 80; const gh = 60;
  const m = blob(gw, gh);
  const H = E.heightsFromMask(m, gw, gh, 12345, {});
  assert.equal(H.length, gw * gh);
  let land = 0;
  for (let i = 0; i < H.length; i++) {
    if (m[i]) { land++; assert.ok(H[i] > 0, '陸は 0 より高い'); } else assert.ok(H[i] < 0, '海は 0 より低い');
  }
  assert.ok(land > 100);
});

test('海岸のそばは低く、奥へ行くほど高い', () => {
  const gw = 120; const gh = 90;
  const m = blob(gw, gh);
  const H = E.heightsFromMask(m, gw, gh, 777, { ranges: false });
  const mid = H[(gh / 2) * gw + gw / 2];
  // 岸ぎわ（陸で、となりが海）の平均
  let edge = 0; let n = 0;
  for (let y = 1; y < gh - 1; y++) for (let x = 1; x < gw - 1; x++) {
    const i = y * gw + x;
    if (!m[i]) continue;
    if (!m[i - 1] || !m[i + 1] || !m[i - gw] || !m[i + gw]) { edge += H[i]; n++; }
  }
  assert.ok(n > 20);
  assert.ok(edge / n < 0.12, '岸ぎわは低いまま');
  assert.ok(mid > edge / n * 2, 'まん中は岸よりずっと高い');
});

test('山になる高さの所が、ちゃんとできる', () => {
  const gw = 150; const gh = 110;
  const H = E.heightsFromMask(blob(gw, gh), gw, gh, 2468, {});
  let hi = 0; let top = 0;
  for (let i = 0; i < H.length; i++) { if (H[i] > 0.42) hi++; if (H[i] > top) top = H[i]; }
  assert.ok(hi > 30, '山や高地になる所がある');
  assert.ok(top > 0.9 && top <= 1, '頂は 1 に近い');
});

test('小さな島は、平らなままで山ができない', () => {
  const gw = 300; const gh = 200;
  const m = new Uint8Array(gw * gh);
  for (let y = 98; y < 103; y++) for (let x = 148; x < 153; x++) m[y * gw + x] = 1;
  const H = E.heightsFromMask(m, gw, gh, 99, {});
  let top = 0;
  for (let i = 0; i < H.length; i++) if (m[i] && H[i] > top) top = H[i];
  assert.ok(top < 0.42, '小さい島に山は立たない');
});

test('同じ形と同じ種なら、いつも同じ地形になる', () => {
  const gw = 60; const gh = 40;
  const m = blob(gw, gh);
  const a = E.heightsFromMask(m, gw, gh, 31, {});
  const b = E.heightsFromMask(m, gw, gh, 31, {});
  for (let i = 0; i < a.length; i++) assert.equal(a[i], b[i]);
});

test('newMap は、読み取った形のとおりの地図を作る', () => {
  const gw = 90; const gh = 60;
  const m = blob(gw, gh);
  const map = globalThis.Tsuzuri.MapEngine.newMap('読み取った地図', {
    preset: 'continent', grid: [gw, gh], landMask: m, biome: true, stamps: true, rivers: true,
    towns: false, names: false, countries: false, landmarks: false, compass: false,
  });
  assert.equal(map.gw, gw);
  assert.equal(map.gh, gh);
  const H = E.decodeHeights(map.height, gw * gh);
  let same = 0;
  for (let i = 0; i < H.length; i++) if ((H[i] > 0) === !!m[i]) same++;
  assert.equal(same, gw * gh, '陸と海が、読み取った形と全部そろう');
  assert.ok(map.stamps.length > 0, '木や山の絵が置かれる');
  assert.equal(map.photo, undefined, '画像そのものは入れない');
});

test('長さの合わない形は使わない（ふつうの地形になる）', () => {
  const gw = 40; const gh = 30;
  const map = globalThis.Tsuzuri.MapEngine.newMap('地図', { preset: 'continent', grid: [gw, gh], landMask: new Uint8Array(10), compass: false });
  assert.equal(map.gw, gw);
  assert.ok(map.height.length > 0);
});

// ───── ファイルのつながり ─────

test('読み取りのファイルが、index.html と sw.js に入っている', () => {
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.ok(html.includes('js/mapshape.js'), 'index.html に js/mapshape.js');
  assert.ok(html.includes('js/views/map-shape.js'), 'index.html に js/views/map-shape.js');
  const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  assert.ok(sw.includes('js/mapshape.js'), 'sw.js に js/mapshape.js');
  assert.ok(sw.includes('js/views/map-shape.js'), 'sw.js に js/views/map-shape.js');
});

test('地図の画面に、読み取りの入り口がある', () => {
  const src = fs.readFileSync(path.join(ROOT, 'js/views/map.js'), 'utf8');
  assert.ok(src.includes('陸と海を読み取る'), '「地図の設定」に読み取るボタン');
  assert.ok(src.includes('function readShape(m)'), '読み取りの画面を開く所');
  assert.ok(src.includes('いまの地図はそのまま残ります'), '今の地図を消さないと書いてある');
  const pane = fs.readFileSync(path.join(ROOT, 'js/views/map-photo.js'), 'utf8');
  assert.ok(pane.includes('画像から陸と海を読み取る'), '「画像を貼る」の中でも選べる');
  assert.ok(pane.includes('画像そのものは保存しません'), '読み取るときは画像を保存しないと書いてある');
  assert.ok(/landMask: shape\.mask\(\)/.test(pane), '読み取った形を newMap に渡す');
});
