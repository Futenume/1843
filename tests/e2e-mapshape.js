// 貼った画像から「陸と海」を読み取って、夢筆の地形の地図にする（要望 #245 の2つ目）
//   python3 -m http.server 8765 &   （リポジトリ直下で） のあとに  node tests/e2e-mapshape.js
// ・「新しい地図」の「画像を貼る」で、「画像から陸と海を読み取る」を選べる
// ・色を塗った地図は「色で分ける」、白い紙の線画は「線で囲まれた内側を陸にする」を、自分で選ぶ
// ・見本に、緑（陸）と青（海）が出る。海の色を選び直す・分かれめを動かすと、読み取り直す
// ・作ると、絵のとおりの海岸の、夢筆の地形（山・森・川）の地図になる。画像そのものは保存しない
// ・貼った地図の「地図の設定」からも読み取れる。そのとき、いまの地図は消えない
const { chromium, devices } = require('playwright');
const path = require('node:path');
const fs = require('node:fs');
const zlib = require('node:zlib');
const os = require('node:os');

const BASE = process.env.BASE_URL || 'http://127.0.0.1:8765/index.html';
let ng = 0;
const ok = (c, m) => { if (!c) ng++; console.log((c ? '  ✓ ' : '  ✗ ') + m); };

// ───── 試しに読ませる画像を作る（外の部品を使わない PNG） ─────
const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'mapshape-'));
function writePng(file, W, H, paint) {
  const raw = Buffer.alloc((W * 3 + 1) * H);
  let p = 0;
  for (let y = 0; y < H; y++) {
    raw[p++] = 0;
    for (let x = 0; x < W; x++) { const c = paint(x, y); raw[p++] = c[0]; raw[p++] = c[1]; raw[p++] = c[2]; }
  }
  const tbl = [];
  for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; tbl[n] = c >>> 0; }
  const crc = (b) => { let c = 0xffffffff; for (const v of b) c = tbl[(c ^ v) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (type, data) => {
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
    const cc = Buffer.alloc(4); cc.writeUInt32BE(crc(td));
    return Buffer.concat([len, td, cc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(W, 0); ihdr.writeUInt32BE(H, 4); ihdr[8] = 8; ihdr[9] = 2;
  const out = path.join(DIR, file);
  fs.writeFileSync(out, Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0)),
  ]));
  return out;
}

// 1枚目：うすい水色の海に、砂色の島（手で塗った地図のつもり）。まん中の楕円は、面積のおよそ 44％
const PALE_SEA = [188, 217, 238];
const PALE_LAND = [232, 220, 186];
const COLOURED = writePng('coloured.png', 800, 560, (x, y) => {
  const dx = (x - 400) / 300; const dy = (y - 280) / 215;
  return dx * dx + dy * dy < 1 ? PALE_LAND : PALE_SEA;
});
// 2枚目：白い紙に、黒いペンで輪を描いた絵（中は白いまま）
const LINE = writePng('line.png', 800, 560, (x, y) => {
  const dx = (x - 400) / 300; const dy = (y - 280) / 215;
  const r = Math.sqrt(dx * dx + dy * dy);
  return Math.abs(r - 1) < 0.016 ? [25, 25, 25] : [252, 250, 245];
});
// 3枚目：ほとんど海（読み取れないと伝えるため）
const ALLSEA = writePng('allsea.png', 400, 300, () => PALE_SEA);

async function open(browser, dev) {
  const ctx = await browser.newContext(Object.assign({ serviceWorkers: 'block', locale: 'ja-JP', timezoneId: 'Asia/Tokyo' }, dev));
  await ctx.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
  await ctx.addInitScript(() => {
    if (!/^http/.test(location.protocol)) return;
    ['tourAutoStarted', 'tourOffered', 'renameNoticed', 'tipsOff'].forEach((k) => localStorage.setItem('tsuzuri.' + k, 'true'));
    localStorage.setItem('tsuzuri.tutorialVer', '4');
    localStorage.setItem('tsuzuri.newsSeen', '"2999-01-01"');
  });
  const page = await ctx.newPage();
  const errs = [];
  const csp = [];
  page.on('pageerror', (e) => errs.push(e.message));
  page.on('console', (m) => { if (/Content Security Policy|violates/i.test(m.text())) csp.push(m.text()); });
  await page.goto(BASE);
  await page.waitForFunction(() => window.Tsuzuri && Tsuzuri.App && Tsuzuri.App.openProject && !document.getElementById('boot'));
  await page.evaluate(async () => {
    const S = Tsuzuri.Store;
    const p = S.newProject('読み取りの試し');
    await S.saveProject(p);
    await Tsuzuri.App.openProject(p.id, 'map');
  });
  return { ctx, page, errs, csp };
}

/** 「新しい地図」を開いて、「画像を貼る」に移る */
async function openPaste(page) {
  await page.evaluate(() => Tsuzuri.App.navigate('map'));
  await page.waitForTimeout(250);
  const add = page.locator('.btn', { hasText: '新しい地図' }).first();
  if (await add.count()) await add.click();
  else await page.locator('.map-select').selectOption('__new');
  await page.waitForSelector('.gen-kind-btn[data-kind="photo"]', { timeout: 8000 });
  await page.locator('.gen-kind-btn[data-kind="photo"]').click();
  await page.waitForSelector('#gen-photo .mp', { timeout: 8000 });
}

/** 画像を選んで、「画像から陸と海を読み取る」に切り替える */
async function choose(page, file) {
  await page.setInputFiles('#mp-file', file);
  await page.waitForFunction(() => /マスの地図を作ります|読めません|選んでください/.test((document.querySelector('.mp-about') || {}).textContent || ''), null, { timeout: 15000 });
  await page.locator('.mp-use', { hasText: '画像から陸と海を読み取る' }).click();
  await page.waitForTimeout(700);
}

/** 読み取りの今の中身 */
const peek = (page) => page.evaluate(() => ({
  note: ((document.querySelector('.ms-note') || {}).textContent || '').trim(),
  bad: !!(document.querySelector('.ms-note') || {}).classList?.contains('ms-bad'),
  colour: !!(document.querySelector('input[name="ms-how"][value="colour"]') || {}).checked,
  outline: !!(document.querySelector('input[name="ms-how"][value="outline"]') || {}).checked,
  swatches: document.querySelectorAll('.ms-sw').length,
  colourShown: !(document.querySelector('.ms-part > .field:nth-child(2)') || {}).hidden,
  go: (() => { const b = document.querySelector('.modal-footer .btn-primary'); return !!b && !b.hidden && !b.disabled; })(),
}));

/** 見本の canvas に、緑と青がどれだけ出ているか */
const shotMix = (page) => page.evaluate(() => {
  const cv = document.querySelector('.mp-shot');
  if (!cv) return null;
  const g = cv.getContext('2d');
  const d = g.getImageData(0, 0, cv.width, cv.height).data;
  let green = 0; let blue = 0;
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 1] > d[i] + 15 && d[i + 1] > d[i + 2] + 15) green++;
    else if (d[i + 2] > d[i] + 15 && d[i + 2] > d[i + 1] + 8) blue++;
  }
  return { green, blue, all: d.length / 4 };
});

/** いま開いている地図の中身 */
const mapInfo = (page) => page.evaluate(() => {
  const maps = Tsuzuri.App.project.maps;
  const m = maps[maps.length - 1]; // 新しく作った地図は、いつも最後に入る
  const H = Tsuzuri.MapEngine.decodeHeights(m.height, m.gw * m.gh);
  let land = 0; let hi = 0;
  for (let i = 0; i < H.length; i++) { if (H[i] > 0) land++; if (H[i] > 0.42) hi++; }
  return {
    name: m.name, gw: m.gw, gh: m.gh, photo: !!m.photo, stamps: m.stamps.length, lines: m.lines.length,
    land: Math.round(land / H.length * 100), hi, maps: Tsuzuri.App.project.maps.length,
  };
});

async function run(label, dev) {
  console.log('\n■ ' + label);
  const browser = await chromium.launch();
  const { ctx, page, errs, csp } = await open(browser, dev);

  // ───── 1. 色を塗った地図を読み取る ─────
  await openPaste(page);
  ok(await page.locator('.mp-use', { hasText: '画像をそのまま地図にする' }).count() === 1, '「画像をそのまま地図にする」が選べる');
  ok(await page.locator('.mp-use', { hasText: '画像から陸と海を読み取る' }).count() === 1, '「画像から陸と海を読み取る」が選べる');
  ok(await page.locator('.ms-part').first().isHidden(), '読み取りの設定は、選ぶまで出ない');
  await choose(page, COLOURED);
  let st = await peek(page);
  ok(st.colour, 'うすい色の地図では「色で分ける」が選ばれる');
  ok(!st.outline, '「線で囲まれた内側」は選ばれていない');
  ok(st.swatches >= 2, `海の色の候補が並ぶ（${st.swatches}）`);
  ok(/陸は全体の \d+％/.test(st.note), '読み取った中身を、ことばで知らせる（' + st.note + '）');
  const pct = +(/陸は全体の (\d+)％/.exec(st.note) || [])[1];
  ok(pct >= 38 && pct <= 52, `楕円のおよそ 44％ を陸として読めた（${pct}％）`);
  ok(/島は 1 つ/.test(st.note), '島は1つと数える');
  ok(st.go, '「作成」が押せる');
  const mix = await shotMix(page);
  ok(mix && mix.green > mix.all * 0.1, `見本に緑（陸）が出る（${mix && mix.green}）`);
  ok(mix && mix.blue > mix.all * 0.1, `見本に青（海）が出る（${mix && mix.blue}）`);

  // 分かれめを動かすと、読み取り直す
  await page.locator('.ms-part input[type="range"]').first().fill('0');
  await page.locator('.ms-part input[type="range"]').first().dispatchEvent('input');
  await page.waitForTimeout(500);
  const less = +(/陸は全体の (\d+)％/.exec((await peek(page)).note) || [])[1];
  ok(less <= pct, `「海をとても広く」にしても、読み取り直せる（${pct}％→${less}％）`);
  await page.locator('.ms-part input[type="range"]').first().fill('4');
  await page.locator('.ms-part input[type="range"]').first().dispatchEvent('input');
  await page.waitForTimeout(500);
  const more = +(/陸は全体の (\d+)％/.exec((await peek(page)).note) || [])[1];
  ok(more >= pct, `「陸をとても広く」にしても、読み取り直せる（${pct}％→${more}％）`);
  await page.locator('.ms-part input[type="range"]').first().fill('2');
  await page.locator('.ms-part input[type="range"]').first().dispatchEvent('input');
  await page.waitForTimeout(500);

  // 作る
  await page.locator('.modal-footer .btn-primary').click();
  await page.waitForTimeout(3000);
  const made = await mapInfo(page);
  ok(made.gw === 300 && made.gh === 210, `画像の形に合うマス目（${made.gw}×${made.gh}）`);
  ok(made.land >= 38 && made.land <= 52, `読み取った形のとおりの陸（${made.land}％）`);
  ok(!made.photo, '画像そのものは、地図に入れない');
  ok(made.stamps > 50, `木や山の絵が置かれる（${made.stamps}）`);
  ok(made.lines > 0, `川が引かれる（${made.lines}）`);
  ok(made.hi > 20, `山になる高さの所ができる（${made.hi}）`);
  // 絵を見て、海と陸がどちらも出ているか
  const look = await page.evaluate(() => {
    const cv = document.querySelector('.map-canvas');
    const g = cv.getContext('2d');
    const d = g.getImageData(0, 0, cv.width, cv.height).data;
    const seen = new Set();
    for (let i = 0; i < d.length; i += 4 * 97) seen.add((d[i] >> 4) + ',' + (d[i + 1] >> 4) + ',' + (d[i + 2] >> 4));
    return seen.size;
  });
  ok(look > 12, `地図の絵に、いろいろな色が出ている（${look}）`);

  // ───── 2. 白い紙の線画を読み取る ─────
  await openPaste(page);
  await choose(page, LINE);
  st = await peek(page);
  ok(st.outline, '白い紙の線画では「線で囲まれた内側を陸にする」が選ばれる');
  const pct2 = +(/陸は全体の (\d+)％/.exec(st.note) || [])[1];
  ok(pct2 >= 38 && pct2 <= 55, `囲まれた内側を陸として読めた（${pct2}％）`);
  ok(st.go, '線画でも「作成」が押せる');
  // 読み取り方を、自分で変えられる
  await page.locator('.ms-how', { hasText: '色で分ける' }).click();
  await page.waitForTimeout(500);
  st = await peek(page);
  ok(st.colour, '読み取り方を自分で変えられる');
  await page.locator('.ms-how', { hasText: '線で囲まれた内側を陸にする' }).click();
  await page.waitForTimeout(500);
  await page.locator('.modal-footer .btn-primary').click();
  await page.waitForTimeout(3000);
  const made2 = await mapInfo(page);
  ok(made2.land >= 35 && made2.land <= 58, `線画からも、形のとおりの陸（${made2.land}％）`);
  ok(made2.maps === 2, `地図が2枚になった（${made2.maps}）`);

  // ───── 3. 読み取れないときは、はっきり伝える ─────
  await openPaste(page);
  await choose(page, ALLSEA);
  st = await peek(page);
  ok(!st.go, 'ほとんど海のときは「作成」を押せない');
  ok(st.bad, '読み取れないことを、目立つ色で知らせる');
  ok(/ほとんど海|ほとんど陸/.test(st.note), 'どうすればよいかを書く（' + st.note + '）');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(400);

  // ───── 4. 貼った地図の「地図の設定」から読み取る ─────
  await openPaste(page);
  await page.setInputFiles('#mp-file', COLOURED);
  await page.waitForFunction(() => /マスの地図を作ります/.test((document.querySelector('.mp-about') || {}).textContent || ''), null, { timeout: 15000 });
  await page.locator('.modal-footer .btn-primary').click();
  await page.waitForTimeout(3000);
  const pasted = await mapInfo(page);
  ok(pasted.photo, '「そのまま地図にする」では、画像が地図に入る');
  // 地名を1つ置いてから読み取る（いまの地図が消えないことを見るため）
  await page.evaluate(() => {
    const m = Tsuzuri.App.project.maps[Tsuzuri.App.project.maps.length - 1];
    m.labels.push({ id: 'lb-keep', text: 'のこる地名', x: 120, y: 90, size: 16, style: 'place' });
  });
  const before = await page.evaluate(() => Tsuzuri.App.project.maps.length);
  await page.evaluate(() => {
    const tab = [...document.querySelectorAll('.insp-tabs button')].find((b) => /地図の設定/.test(b.textContent));
    if (tab) tab.click();
    const set = [...document.querySelectorAll('.btn')].find((b) => /地図の設定/.test(b.textContent));
    if (set) set.click();
  });
  await page.waitForSelector('.map-photo-part', { timeout: 8000 });
  await page.locator('.map-photo-part .btn', { hasText: '陸と海を読み取る' }).click();
  await page.waitForSelector('.modal .ms-part', { timeout: 8000 });
  await page.waitForTimeout(1500);
  st = await peek(page);
  ok(/陸は全体の \d+％/.test(st.note), '設定からも、同じように読み取れる（' + st.note + '）');
  ok(st.go, '「この形で地図を作る」が押せる');
  await page.locator('.modal-footer .btn-primary').click();
  await page.waitForTimeout(3500);
  const after = await page.evaluate(() => ({
    n: Tsuzuri.App.project.maps.length,
    kept: Tsuzuri.App.project.maps.some((m) => m.photo && (m.labels || []).some((l) => l.id === 'lb-keep')),
    made: !!Tsuzuri.App.project.maps.find((m) => !m.photo && /（地形）$/.test(m.name || '')),
  }));
  ok(after.n === before + 1, `地図が1枚ふえた（${before}→${after.n}）`);
  ok(after.kept, '貼った地図も、置いた地名も、そのまま残る');
  ok(after.made, '「（地形）」の名前で、読み取った地図ができる');

  // ───── 5. 作品と設定資料には、さわらない ─────
  const safe = await page.evaluate(() => {
    const p = Tsuzuri.App.project;
    return { eps: (p.episodes || []).length, lore: (p.lore || []).length, keys: Object.keys(localStorage).filter((k) => /tsuzuri\.(projects|backup)/.test(k)).length };
  });
  ok(safe.eps === 0 && safe.lore === 0, '作品と設定資料は、変わらない');

  ok(errs.length === 0, 'エラーなし' + (errs.length ? '：' + errs.slice(0, 2).join(' / ') : ''));
  ok(csp.length === 0, '安全の決まりに引っかからない' + (csp.length ? '：' + csp[0] : ''));
  await ctx.close();
  await browser.close();
}

(async () => {
  await run('パソコン', { viewport: { width: 1280, height: 860 } });
  await run('スマートフォン', Object.assign({}, devices['Galaxy S9+']));
  fs.rmSync(DIR, { recursive: true, force: true });
  console.log(ng ? `\n✗ ${ng} 件` : '\n✓ すべて通りました');
  process.exit(ng ? 1 : 0);
})();
