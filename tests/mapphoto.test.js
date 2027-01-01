// 地図に貼った画像（js/mapphoto.js）のテスト
// （node --test tests/mapphoto.test.js）
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');

globalThis.location = { href: 'https://example.invalid/app/', protocol: 'https:' };
require('../js/mapphoto.js');
const PHOTO = globalThis.Tsuzuri.MapPhoto;

/** 本物の代わりの data URL（中身は見ないので、短いままで足りる） */
const SRC = 'data:image/png;base64,AAAA';
const photo = (over) => Object.assign({ src: SRC, w: 1600, h: 1000 }, over || {});
const map = (gw, gh) => ({ gw, gh, cell: 4 });

test('受け付ける画像の種類と大きさを、はっきり断る', () => {
  assert.equal(PHOTO.check({ type: 'image/png', size: 100 }), '');
  assert.equal(PHOTO.check({ type: 'image/jpeg', size: 100 }), '');
  assert.equal(PHOTO.check({ type: 'image/webp', size: 100 }), '');
  assert.match(PHOTO.check({ type: 'image/gif', size: 100 }), /PNG・JPEG・WebP/);
  assert.match(PHOTO.check({ type: 'application/pdf', size: 100 }), /PNG・JPEG・WebP/);
  assert.match(PHOTO.check({ type: 'image/png', size: PHOTO.MAX_FILE + 1 }), /大きすぎます/);
  assert.match(PHOTO.check(null), /画像を選んで/);
});

test('大きさの書き方が読みやすい', () => {
  assert.equal(PHOTO.size(0), '0 B');
  assert.equal(PHOTO.size(512), '512 B');
  assert.equal(PHOTO.size(1536), '1.5 KB');
  assert.equal(PHOTO.size(1024 * 1024), '1 MB');
  assert.equal(PHOTO.size(3 * 1024 * 1024), '3 MB');
});

test('画像の縦横の比に合わせて、地図のマス目を決める', () => {
  const a = PHOTO.gridFor(1600, 1000);
  assert.equal(a.gw, 300);
  assert.equal(a.gh, 188); // 300 × 1000 / 1600
  assert.equal(a.cell, 4);
  const b = PHOTO.gridFor(1000, 1600);
  assert.equal(b.gh, 300);
  assert.equal(b.gw, 188);
  const c = PHOTO.gridFor(800, 800);
  assert.equal(c.gw, 300);
  assert.equal(c.gh, 300);
});

test('細長すぎる画像でも、マス目が小さくなりすぎない', () => {
  const wide = PHOTO.gridFor(4000, 200); // 20:1
  assert.ok(wide.gh >= 90, '短い方が 90 マス以上');
  assert.ok(wide.gw <= 560, '長い方が 560 マスまで');
  const tall = PHOTO.gridFor(200, 4000);
  assert.ok(tall.gw >= 90);
  assert.ok(tall.gh <= 560);
  // どんな形でも、マス目が多すぎない（重くなるため）
  [[10000, 1], [1, 10000], [7680, 4320], [3, 5]].forEach(([w, hh]) => {
    const g = PHOTO.gridFor(w, hh);
    assert.ok(g.gw >= 90 && g.gh >= 90, `${w}×${hh} が小さすぎます`);
    assert.ok(g.gw * g.gh <= 560 * 560, `${w}×${hh} が多すぎます`);
  });
});

test('おかしな数でも、マス目を返す', () => {
  [[0, 0], [-5, 10], [NaN, NaN], [undefined, undefined]].forEach((pair) => {
    const g = PHOTO.gridFor(pair[0], pair[1]);
    assert.ok(g.gw > 0 && g.gh > 0, String(pair) + ' でマス目が出ません');
  });
});

test('画像は、縦横の比を保ったまま、地図のまん中に収まる', () => {
  // 画像と同じ比の地図：ぴったり全面
  const g = PHOTO.gridFor(1600, 1000);
  const full = PHOTO.fit(photo(), map(g.gw, g.gh));
  assert.ok(Math.abs(full.x) < 4 && Math.abs(full.y) < 4, 'ほぼ左上から');
  assert.ok(Math.abs(full.w - g.gw * 4) < 1);
  // 横長の画像を、正方形の地図に：上下に余りが出て、まん中に来る
  const r = PHOTO.fit(photo(), map(300, 300));
  assert.equal(Math.round(r.w), 1200);
  assert.equal(Math.round(r.h), 750);
  assert.equal(Math.round(r.x), 0);
  assert.equal(Math.round(r.y), Math.round((1200 - 750) / 2));
  // 縦横の比が変わっていない
  assert.ok(Math.abs(r.w / r.h - 1600 / 1000) < 0.001, '比がゆがんでいます');
  // はみ出さない
  assert.ok(r.x >= 0 && r.y >= 0 && r.x + r.w <= 1200.001 && r.y + r.h <= 1200.001);
});

test('画像の大きさが分からないときは、地図いっぱいの四角を返す', () => {
  const r = PHOTO.fit({ src: SRC }, map(300, 200));
  assert.deepEqual(r, { x: 0, y: 0, w: 1200, h: 800 });
  const r2 = PHOTO.fit(null, map(300, 200));
  assert.deepEqual(r2, { x: 0, y: 0, w: 1200, h: 800 });
});

test('濃さは 0.2〜1 に収める', () => {
  assert.equal(PHOTO.opacity(photo()), 1);
  assert.equal(PHOTO.opacity(photo({ op: 0.5 })), 0.5);
  assert.equal(PHOTO.opacity(photo({ op: 0.01 })), 0.2);
  assert.equal(PHOTO.opacity(photo({ op: 5 })), 1);
  assert.equal(PHOTO.opacity(photo({ op: 'あ' })), 1);
  assert.equal(PHOTO.opacity(null), 1);
});

test('画像があるか・いま出しているかを見分ける', () => {
  assert.equal(PHOTO.has({}), false);
  assert.equal(PHOTO.isOn({}), false);
  assert.equal(PHOTO.has({ photo: photo() }), true);
  assert.equal(PHOTO.isOn({ photo: photo() }), true);
  // 隠しているときは、持ってはいるが、出さない
  assert.equal(PHOTO.has({ photo: photo({ show: false }) }), true);
  assert.equal(PHOTO.isOn({ photo: photo({ show: false }) }), false);
  assert.equal(PHOTO.isOn(null), false);
});

test('保存から読んだ形をそろえ、おかしなものは外す', () => {
  const ok = PHOTO.norm(photo({ op: 0.456, show: false }));
  assert.equal(ok.src, SRC);
  assert.equal(ok.w, 1600);
  assert.equal(ok.h, 1000);
  assert.equal(ok.op, 0.46);
  assert.equal(ok.show, false);
  // 濃さが 1 のときは、書かない（保存を小さく）
  assert.equal(PHOTO.norm(photo({ op: 1 })).op, undefined);
  assert.equal(PHOTO.norm(photo()).show, undefined);
  // だめなもの
  assert.equal(PHOTO.norm(null), null);
  assert.equal(PHOTO.norm({ w: 10, h: 10 }), null, 'src がない');
  assert.equal(PHOTO.norm(photo({ src: 'javascript:alert(1)' })), null, 'ほかのアドレス');
  assert.equal(PHOTO.norm(photo({ src: 'https://example.invalid/a.png' })), null, 'ネットのアドレス');
  assert.equal(PHOTO.norm(photo({ src: 'data:text/html;base64,AAAA' })), null, '画像でない');
  assert.equal(PHOTO.norm(photo({ src: 'data:image/svg+xml;base64,AAAA' })), null, 'SVG（中で何でも動く形）は入れない');
  assert.equal(PHOTO.norm(photo({ w: 0 })), null);
  assert.equal(PHOTO.norm(photo({ h: -1 })), null);
  assert.equal(PHOTO.norm(photo({ w: 99999 })), null, '大きすぎる');
  assert.equal(PHOTO.norm({ src: 'data:image/png;base64,' + 'A'.repeat(PHOTO.MAX_BYTES), w: 10, h: 10 }), null, '長すぎる');
});

test('長い辺を 2600 まで縮める（小さい画像はそのまま）', () => {
  const a = PHOTO.shrunk(4000, 3000);
  assert.equal(a.w, PHOTO.MAX_SIDE);
  assert.equal(a.h, Math.round(3000 * (PHOTO.MAX_SIDE / 4000)));
  assert.ok(Math.abs(a.w / a.h - 4000 / 3000) < 0.01, '比が変わらない');
  const b = PHOTO.shrunk(800, 600);
  assert.equal(b.w, 800);
  assert.equal(b.h, 600);
  assert.equal(b.k, 1);
  const c = PHOTO.shrunk(1, 9000);
  assert.equal(c.h, PHOTO.MAX_SIDE);
  assert.ok(c.w >= 1, '0 にならない');
});

/** 本物の代わりの、描く所（save / restore は、本物と同じように濃さを戻す） */
function fakeCtx() {
  const log = [];
  const stack = [];
  return {
    log,
    globalAlpha: 1,
    imageSmoothingEnabled: false,
    imageSmoothingQuality: 'low',
    save() { stack.push(this.globalAlpha); log.push(['save', this.globalAlpha]); },
    restore() { if (stack.length) this.globalAlpha = stack.pop(); log.push(['restore']); },
    drawImage(img, x, y, w, hh) { log.push(['draw', Math.round(x), Math.round(y), Math.round(w), Math.round(hh), this.globalAlpha]); },
  };
}

test('描くときは、濃さと位置を決めて、save と restore ではさむ', () => {
  const g = fakeCtx();
  const m = Object.assign(map(300, 300), { photo: photo({ op: 0.5 }) });
  assert.equal(PHOTO.paint(g, m, { fake: 1 }), true);
  assert.deepEqual(g.log[0], ['save', 1]);
  assert.deepEqual(g.log[1], ['draw', 0, 225, 1200, 750, 0.5]);
  assert.deepEqual(g.log[2], ['restore']);
  assert.equal(g.globalAlpha, 1, 'restore のあと、呼んだ側の濃さを変えない');
  assert.equal(g.imageSmoothingEnabled, true, 'なめらかに引きのばす');
});

test('画像がないとき・描けなかったときは、false を返して止まらない', () => {
  const m = Object.assign(map(300, 300), { photo: photo() });
  assert.equal(PHOTO.paint(fakeCtx(), m, null), false);
  assert.equal(PHOTO.paint(fakeCtx(), null, { fake: 1 }), false);
  // drawImage が投げても、restore はする
  const g = fakeCtx();
  g.drawImage = () => { throw new Error('だめ'); };
  assert.equal(PHOTO.paint(g, m, { fake: 1 }), false);
  assert.deepEqual(g.log[g.log.length - 1], ['restore']);
  // 大きさ 0 の地図
  assert.equal(PHOTO.paint(fakeCtx(), Object.assign(map(0, 0), { photo: photo() }), { fake: 1 }), false);
});

test('濃さを指しても渡せる（薄くして下をなぞるため）', () => {
  const g = fakeCtx();
  const m = Object.assign(map(300, 300), { photo: photo() });
  PHOTO.paint(g, m, { fake: 1 }, 0.3);
  assert.equal(g.log[1][5], 0.3);
});

// ───── 夢筆の中での、つなぎの確かめ ─────

test('index.html から、画像の部品を読み込んでいる（sw.js の照合に入る）', () => {
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.match(html, /<script src="js\/mapphoto\.js"><\/script>/);
  assert.match(html, /<script src="js\/views\/map-photo\.js"><\/script>/);
  const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  assert.match(sw, /"js\/mapphoto\.js"/);
  assert.match(sw, /"js\/views\/map-photo\.js"/);
});

test('保存するとき、貼った画像の形をそろえている（壊れた画像を読み込まない）', () => {
  const store = fs.readFileSync(path.join(ROOT, 'js/store.js'), 'utf8');
  assert.match(store, /MapPhoto && NS\.MapPhoto\.norm/);
  assert.match(store, /delete m\.photo/);
});

test('地図のマス目を、画像に合わせて決められる（newMap の grid）', () => {
  const eng = fs.readFileSync(path.join(ROOT, 'js/mapengine.js'), 'utf8');
  assert.match(eng, /opts\.grid/);
});

test('画像で保存・拡大・見本にも、貼った画像が入る', () => {
  const view = fs.readFileSync(path.join(ROOT, 'js/views/map.js'), 'utf8');
  // 地形の絵に重ねる所（全体・一部）
  assert.ok((view.match(/photoOnBase\(/g) || []).length >= 3, '地形の絵に重ねる所が足りません');
  // 拡大したときの細かい絵・画像で保存・小さな見本
  assert.ok((view.match(/PHOTO\.paint\(/g) || []).length >= 4, '重ねる所が足りません');
  // 「地形」の層を隠したら、画像も隠れる
  assert.match(view, /PHOTO\.isOn\(M\.map\) && !layerHidden\('terrain'\)/);
});

test('取りはずす前に、本人に確かめる', () => {
  const view = fs.readFileSync(path.join(ROOT, 'js/views/map.js'), 'utf8');
  const at = view.indexOf('画像を取りはずしますか');
  assert.ok(at > 0, '確かめる文がありません');
  const near = view.slice(at - 400, at + 200);
  assert.match(near, /UI\.confirm/);
  assert.match(near, /町・道・国の範囲・地名は残ります/);
});
