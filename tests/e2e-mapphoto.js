// 地図に貼った画像（自分で描いた地図・ダウンロードした地図を、地図そのものとして使う）
//   python3 -m http.server 8765 &   （リポジトリ直下で） のあとに  node tests/e2e-mapphoto.js
// ・「新しい地図」の「画像を貼る」で画像を選ぶと、縦横の比に合った地図ができ、画像が地図として出る
// ・画像の上に、地名や町を置ける。距離も測れる
// ・「地図の設定」で、濃さを変える・隠す・入れ替える・取りはずす（取りはずす前に確かめる）
// ・取りはずしても、置いた物は残る。作品・設定資料にはさわらない
// ・画像で保存したもの、小さな見本にも画像が入る
// ・おかしなファイル・大きすぎる画像は、はっきり断る
const { chromium, devices } = require('playwright');
const path = require('node:path');
const fs = require('node:fs');
const zlib = require('node:zlib');
const os = require('node:os');

const BASE = process.env.BASE_URL || 'http://127.0.0.1:8765/index.html';
let ng = 0;
const ok = (c, m) => { if (!c) ng++; console.log((c ? '  ✓ ' : '  ✗ ') + m); };

// ───── 試しに貼る画像を作る（外の部品を使わない PNG） ─────
const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'mapphoto-'));
const SEA = [40, 90, 150];
const LAND = [200, 70, 60];
function png(file, W, H) {
  const raw = Buffer.alloc((W * 3 + 1) * H);
  let p = 0;
  for (let y = 0; y < H; y++) {
    raw[p++] = 0;
    for (let x = 0; x < W; x++) {
      const land = (x / W - 0.5) ** 2 + (y / H - 0.5) ** 2 < 0.06;
      const c = land ? LAND : SEA;
      raw[p++] = c[0]; raw[p++] = c[1]; raw[p++] = c[2];
    }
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
const PIC = png('map.png', 800, 500);
const WIDE = png('wide.png', 3200, 400);
const BIG = png('big.png', 3400, 2600);
const TXT = path.join(DIR, 'memo.txt');
fs.writeFileSync(TXT, 'これは画像ではありません');

async function open(browser, dev) {
  const ctx = await browser.newContext(Object.assign({ serviceWorkers: 'block', locale: 'ja-JP', timezoneId: 'Asia/Tokyo', acceptDownloads: true }, dev));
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
    const p = S.newProject('画像の地図の試し');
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

/** 地図の絵から、色の数を数える（貼った画像が本当に出ているかを見る） */
function countColors(page) {
  return page.evaluate(() => {
    const cv = document.querySelector('.map-canvas');
    if (!cv) return null;
    const g = cv.getContext('2d');
    const w = cv.width;
    const h = cv.height;
    let sea = 0;
    let land = 0;
    let all = 0;
    const d = g.getImageData(0, 0, w, h).data;
    for (let i = 0; i < d.length; i += 4 * 17) {
      const r = d[i];
      const gg = d[i + 1];
      const b = d[i + 2];
      if (d[i + 3] < 8) continue;
      all++;
      if (Math.abs(r - 40) < 26 && Math.abs(gg - 90) < 26 && Math.abs(b - 150) < 26) sea++;
      if (Math.abs(r - 200) < 30 && Math.abs(gg - 70) < 30 && Math.abs(b - 60) < 30) land++;
    }
    return { sea, land, all };
  });
}

async function run(browser, label, dev) {
  console.log('\n— ' + label + ' —');
  const { ctx, page, errs, csp } = await open(browser, dev);

  // ───── 画像を選んで、地図を作る ─────
  await openPaste(page);
  ok(await page.locator('#gen-photo .mp-pick .btn', { hasText: '画像を選ぶ' }).count() === 1, '「画像を選ぶ」ボタンが出る');
  const lead = (await page.locator('#gen-photo').innerText()).replace(/\s+/g, '');
  ok(/自分で描いた地図/.test(lead), '何ができるかが書いてある');
  ok(/あなたの端末にだけ保存/.test(lead), '画像をどこにも送らないと書いてある');
  ok(/使ってよいかを確かめて/.test(lead), '人が作った地図の注意が書いてある');

  await page.locator('#gen-photo input[type="file"]').setInputFiles(PIC);
  await page.waitForFunction(() => /マスの地図/.test(document.querySelector('#gen-photo .mp-about').textContent), null, { timeout: 8000 });
  const about = await page.locator('#gen-photo .mp-about').innerText();
  ok(/800×500/.test(about), '選んだ画像の大きさが出る：' + about.slice(0, 40));
  ok(/300×188/.test(about), '縦横の比に合ったマス目を知らせる');

  await page.locator('.modal .btn', { hasText: '作成' }).first().click();
  await page.waitForFunction(() => {
    const m = Tsuzuri.App.project.maps[0];
    return m && m.photo && m.photo.src;
  }, null, { timeout: 10000 });
  const made = await page.evaluate(() => {
    const m = Tsuzuri.App.project.maps.find((x) => x.photo);
    return { gw: m.gw, gh: m.gh, w: m.photo.w, h: m.photo.h, km: m.style.kmPerCell, name: m.name, stamps: m.stamps.length, lines: m.lines.length };
  });
  ok(made.gw === 300 && made.gh === 188, `地図のマス目が画像に合っている（${made.gw}×${made.gh}）`);
  ok(made.w === 800 && made.h === 500, '画像の大きさを覚えている');
  ok(made.km === 4, '1マスの距離を決めている');
  ok(made.stamps === 0 && made.lines === 0, `自動の山・川・方位磁針は置かない（素材${made.stamps}・線${made.lines}）`);

  // 地形を描き終わるまで待ってから、画面の色を見る
  await page.waitForTimeout(2500);
  await page.waitForFunction(() => !document.querySelector('.map-progress:not([hidden])'), null, { timeout: 20000 }).catch(() => {});
  await page.waitForTimeout(900);
  const c1 = await countColors(page);
  ok(!!c1 && c1.all > 500, '地図の絵が出ている');
  ok(!!c1 && c1.sea > c1.all * 0.2, `貼った画像の海の色が地図に出ている（${c1 && c1.sea}／${c1 && c1.all}）`);
  ok(!!c1 && c1.land > 20, `貼った画像の陸の色も出ている（${c1 && c1.land}）`);

  // ───── 画像の上に、地名を置ける ─────
  await page.evaluate(() => {
    const m = Tsuzuri.App.project.maps.find((x) => x.photo);
    m.labels.push({ id: 'lb-test', x: m.gw * m.cell / 2, y: m.gh * m.cell / 2, text: '貼った町', size: 1, rot: 0 });
    Tsuzuri.App.touch();
    Tsuzuri.App.navigate('map', { id: m.id });
  });
  await page.waitForTimeout(1800);
  ok(await page.evaluate(() => Tsuzuri.App.project.maps.find((x) => x.photo).labels.length === 1), '画像の上に地名を置ける');

  // ───── 「地図の設定」で、濃さ・隠す・取りはずす ─────
  const openSet = async () => {
    await page.evaluate(() => {
      const tab = [...document.querySelectorAll('.insp-tab, .insp-tabs button')].find((b) => /地図の設定/.test(b.textContent));
      if (tab) tab.click();
      const set = [...document.querySelectorAll('.btn')].find((b) => /地図の設定/.test(b.textContent));
      if (set) set.click();
    });
    await page.waitForSelector('.map-photo-part', { timeout: 8000 });
  };
  await openSet();
  const part = (await page.locator('.map-photo-part').innerText()).replace(/\s+/g, '');
  ok(/800×500/.test(part), '設定に、貼った画像の大きさが出る');
  ok(/画像の濃さ/.test(part), '濃さを変えられる');
  ok(/画像を出す/.test(part), '出す・隠すを選べる');
  ok(/入れ替える/.test(part) && /取りはずす/.test(part), '入れ替えと取りはずしがある');

  // 「どういうときに使う？」（本人の言葉：「この画像の濃さとはどういう時に使うもの？」2027-01-02）
  const why = await page.evaluate(() => {
    const d = [...document.querySelectorAll('.map-photo-part details')].find((x) => /どういうときに使う/.test(x.textContent));
    if (!d) return null;
    const sum = d.querySelector('summary');
    const li = [...d.querySelectorAll('li')].map((x) => x.textContent);
    const r = sum.getBoundingClientRect();
    return { open: d.open, sum: sum.textContent, li, tall: Math.round(d.getBoundingClientRect().height), sumTall: Math.round(r.height) };
  });
  ok(!!why, '「画像の濃さ」に「どういうときに使う？」がある');
  if (why) {
    ok(why.open === false && why.tall <= why.sumTall + 8, `ふだんは見出しの高さだけで、場所を取らない（${why.tall}px）`);
    ok(why.li.length >= 3, `中に、使いどころが書いてある（${why.li.length}行）`);
    ok(why.li.some((t) => /100%/.test(t) && /そのまま地図として使う/.test(t)), '濃いままは、絵をそのまま地図として使うとき');
    ok(why.li.some((t) => /下絵/.test(t) && /陸/.test(t) && /海・湖/.test(t)), '薄くするのは、絵を下絵にしてなぞって塗るとき');
    ok(why.li.some((t) => /画像を出す/.test(t) && /残り/.test(t)), '塗り終わったら「画像を出す」を外すと、絵だけ消えることも書いてある');
  }
  await page.evaluate(() => { const d = [...document.querySelectorAll('.map-photo-part details')].find((x) => /どういうときに使う/.test(x.textContent)); d.open = true; });
  await page.waitForTimeout(250);
  const openTall = await page.evaluate(() => {
    const d = [...document.querySelectorAll('.map-photo-part details')].find((x) => /どういうときに使う/.test(x.textContent));
    return Math.round(d.getBoundingClientRect().height);
  });
  ok(why && openTall > why.tall + 40, `押すと、中の説明が出る（${why && why.tall}px→${openTall}px）`);


  // 濃さ
  await page.evaluate(() => {
    const r = document.querySelector('.map-photo-part input[type="range"]');
    r.value = '40';
    r.dispatchEvent(new Event('input', { bubbles: true }));
    r.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await page.waitForTimeout(2200);
  ok(await page.evaluate(() => Tsuzuri.App.project.maps.find((x) => x.photo).photo.op === 0.4), '濃さを覚える（40%）');
  const c2 = await countColors(page);
  ok(!!c2 && c2.sea < (c1.sea || 0) * 0.6, `薄くすると、画像の色が引く（${c1.sea}→${c2 && c2.sea}）`);

  // もとに戻す
  await page.evaluate(() => {
    const r = document.querySelector('.map-photo-part input[type="range"]');
    r.value = '100';
    r.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await page.waitForTimeout(2200);
  ok(await page.evaluate(() => Tsuzuri.App.project.maps.find((x) => x.photo).photo.op === undefined), '濃さ100%では、余分なものを覚えない');

  // 隠す
  await openSet();
  await page.locator('.map-photo-part .check input[type="checkbox"]').uncheck();
  await page.waitForTimeout(2200);
  ok(await page.evaluate(() => Tsuzuri.App.project.maps.find((x) => x.photo).photo.show === false), '「画像を出す」を外すと、隠す');
  const c3 = await countColors(page);
  ok(!!c3 && c3.sea < (c1.sea || 0) * 0.2, `隠すと、画像が見えなくなる（${c3 && c3.sea}）`);
  await openSet();
  await page.locator('.map-photo-part .check input[type="checkbox"]').check();
  await page.waitForTimeout(2200);
  const c4 = await countColors(page);
  ok(!!c4 && c4.sea > (c1.sea || 0) * 0.6, '戻すと、また出る');

  // 取りはずす：キャンセル
  await openSet();
  await page.locator('.map-photo-part .btn', { hasText: '取りはずす' }).click();
  await page.waitForSelector('.modal', { timeout: 6000 });
  const askText = (await page.locator('.modal').last().innerText()).replace(/\s+/g, '');
  ok(/画像を取りはずしますか/.test(askText), '取りはずす前に確かめる');
  ok(/町・道・国の範囲・地名は残ります/.test(askText), '何が残るかを書いてある');
  await page.locator('.modal').last().locator('.btn', { hasText: 'キャンセル' }).click();
  await page.waitForTimeout(600);
  ok(await page.evaluate(() => !!Tsuzuri.App.project.maps.find((x) => x.photo)), 'キャンセルでは、画像は残る');

  // 取りはずす：消す
  await openSet();
  const before = await page.evaluate(() => {
    const p = Tsuzuri.App.project;
    return { labels: p.maps[0].labels.length, keys: Object.keys(localStorage).filter((k) => k.indexOf('tsuzuri.') === 0).sort().join('|') };
  });
  await page.locator('.map-photo-part .btn', { hasText: '取りはずす' }).click();
  await page.waitForSelector('.modal', { timeout: 6000 });
  await page.locator('.modal').last().locator('.btn', { hasText: '取りはずす' }).click();
  await page.waitForTimeout(2500);
  const after = await page.evaluate(() => {
    const p = Tsuzuri.App.project;
    return { photo: !!p.maps[0].photo, labels: p.maps[0].labels.length, keys: Object.keys(localStorage).filter((k) => k.indexOf('tsuzuri.') === 0).sort().join('|') };
  });
  ok(after.photo === false, '取りはずすと、画像が消える');
  ok(after.labels === before.labels, '置いた地名は残る');
  ok(after.keys === before.keys, '端末の保存（作品・設定）の並びは変わらない');
  const c5 = await countColors(page);
  ok(!!c5 && c5.sea < (c1.sea || 0) * 0.2, '取りはずしたあと、画像は出ない');

  // ───── 設定から貼り直す ─────
  await openSet();
  await page.locator('.map-photo-part input[type="file"]').setInputFiles(PIC);
  await page.waitForFunction(() => !!Tsuzuri.App.project.maps[0].photo, null, { timeout: 10000 });
  await page.waitForTimeout(2500);
  const c6 = await countColors(page);
  ok(!!c6 && c6.sea > (c1.sea || 0) * 0.5, '設定からも貼り直せる');

  // ───── 開き直しても残る（作品といっしょに保存している） ─────
  await page.evaluate(() => Tsuzuri.App.touch());
  await page.waitForTimeout(1200);
  await page.reload();
  await page.waitForFunction(() => window.Tsuzuri && Tsuzuri.App && !document.getElementById('boot'));
  await page.evaluate(async () => {
    const S = Tsuzuri.Store;
    const list = await S.listProjects();
    await Tsuzuri.App.openProject(list[0].id, 'map');
  });
  await page.waitForTimeout(3000);
  const back = await page.evaluate(() => {
    const m = Tsuzuri.App.project.maps.find((x) => x.photo);
    return m ? { w: m.photo.w, h: m.photo.h, len: m.photo.src.length } : null;
  });
  ok(!!back && back.w === 800 && back.h === 500, '開き直しても、貼った画像が残っている');
  await page.waitForFunction(() => !document.querySelector('.map-progress:not([hidden])'), null, { timeout: 20000 }).catch(() => {});
  await page.waitForTimeout(1200);
  const c7 = await countColors(page);
  ok(!!c7 && c7.sea > (c1.sea || 0) * 0.5, `開き直したあとも、画像が地図に出る（${c7 && c7.sea}）`);

  // ───── 「画像で保存」した絵にも、貼った画像が入る ─────
  const saveBtn = page.locator('.btn', { hasText: '画像で保存' }).first();
  if (await saveBtn.count()) {
    const dl = page.waitForEvent('download', { timeout: 30000 }).catch(() => null);
    await saveBtn.click();
    await page.waitForTimeout(600);
    const go = page.locator('.modal .btn', { hasText: '保存' }).last();
    if (await go.count()) await go.click();
    const got2 = await dl;
    ok(!!got2, '「画像で保存」で絵が出てくる');
    if (got2) {
      const file = path.join(DIR, 'out.png');
      await got2.saveAs(file);
      const b64 = fs.readFileSync(file).toString('base64');
      const shotSea = await page.evaluate(async (src) => {
        const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src; });
        const cv = document.createElement('canvas');
        cv.width = Math.min(600, img.naturalWidth);
        cv.height = Math.round(img.naturalHeight * (cv.width / img.naturalWidth));
        const g = cv.getContext('2d');
        g.drawImage(img, 0, 0, cv.width, cv.height);
        const d = g.getImageData(0, 0, cv.width, cv.height).data;
        let sea = 0;
        let all = 0;
        for (let i = 0; i < d.length; i += 4 * 7) {
          if (d[i + 3] < 8) continue;
          all++;
          if (Math.abs(d[i] - 40) < 26 && Math.abs(d[i + 1] - 90) < 26 && Math.abs(d[i + 2] - 150) < 26) sea++;
        }
        return { sea, all };
      }, 'data:image/png;base64,' + b64);
      ok(shotSea.sea > shotSea.all * 0.2, `保存した絵にも、貼った画像が入っている（${shotSea.sea}／${shotSea.all}）`);
    }
  }

  // ───── おかしなファイルを、はっきり断る ─────
  await openPaste(page);
  await page.locator('#gen-photo input[type="file"]').setInputFiles(TXT);
  await page.waitForTimeout(1200);
  const bad = await page.locator('#gen-photo .mp-about').innerText();
  ok(/PNG・JPEG・WebP/.test(bad), '画像でないファイルは断る：' + bad.slice(0, 30));
  ok(await page.locator('#gen-photo .mp-about.mp-bad').count() === 1, '断るときは、見て分かる色にする');
  ok(await page.evaluate(() => {
    const go = [...document.querySelectorAll('.modal .btn')].find((b) => b.textContent.trim() === '作成');
    return !go || go.hidden;
  }), '画像を選べていないときは「作成」を出さない');

  // 細長い画像でも、マス目が小さくなりすぎない
  await page.locator('#gen-photo input[type="file"]').setInputFiles(WIDE);
  await page.waitForFunction(() => /マスの地図/.test(document.querySelector('#gen-photo .mp-about').textContent), null, { timeout: 10000 });
  const wide = await page.locator('#gen-photo .mp-about').innerText();
  ok(/3200×400/.test(wide), '細長い画像も読める');
  ok(/720×90/.test(wide) === false, 'マス目が多すぎない');
  ok(/×9[0-9]\b/.test(wide) || /×90/.test(wide), '短い方は 90 マス以上：' + wide.slice(-30));

  // 大きい画像は、縮めて保存できる形にする
  await page.locator('#gen-photo input[type="file"]').setInputFiles(BIG);
  await page.waitForFunction(() => /マスの地図/.test(document.querySelector('#gen-photo .mp-about').textContent), null, { timeout: 20000 });
  const big = await page.locator('#gen-photo .mp-about').innerText();
  ok(/縮めました/.test(big), '大きい画像は、保存のために縮める：' + big.slice(0, 60));
  ok(/2600×/.test(big), '長い辺を 2600 まで縮める');
  await page.locator('.modal .btn', { hasText: 'キャンセル' }).first().click();
  await page.waitForTimeout(400);

  ok(errs.length === 0, 'エラーなし' + (errs.length ? '：' + errs.join(' / ') : ''));
  ok(csp.length === 0, '安全の決まり（CSP）に触れない' + (csp.length ? '：' + csp[0] : ''));
  await ctx.close();
}

(async () => {
  const browser = await chromium.launch();
  try {
    await run(browser, 'パソコン', { viewport: { width: 1280, height: 820 } });
    await run(browser, 'スマートフォン', Object.assign({}, devices['Galaxy S9+']));
  } finally {
    await browser.close();
    try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) { /* 消せなくても困らない */ }
  }
  console.log(ng ? `\n不合格：${ng} 件` : '\n合格');
  process.exit(ng ? 1 : 0);
})();
