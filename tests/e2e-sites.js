// 「投稿サイト用に書き出す」から、選んだ投稿サイトの作者の画面へ移る。
//   python3 -m http.server 8765 &   （リポジトリ直下で） のあとに  node tests/e2e-sites.js
// ・小説家になろう・カクヨム・アルファポリス・pixiv を選ぶと、「コピーして、〇〇を開く」が出る。サイトでない書き方（ルビを（）書き・ルビなし）では出ない
// ・押すと、書き出した文章がそのままコピーされ、決まったアドレスだけが新しいタブで開く（作品の名前などを付けない・どこから来たかも送らない）
// ・開いたあとに押す所と、公式の説明へのリンクがある
// ・インターネットにつながっていないとき・本文がないとき・コピーできないときは、開かずに知らせる。その場でコピーできない端末では、先にコピーを終えてから開く
// ・全話のとき・長すぎるとき・絵文字があるときは、投稿する前に知らせる
// ・AI を使ったときの知らせ方が、サイトごとに出る（はじめは、あらましだけ）。夢筆が投稿サイトの公式アプリではないことも書いてある
// ・幅320pxのスマートフォンから横画面・パソコンまで、ボタンがいつも見えていて、はみ出さない
// （本物のサイトには何も送らない。投稿サイトへの通信は、このテストの中で受け止める）
const { chromium } = require('playwright');
const BASE = process.env.BASE_URL || 'http://127.0.0.1:8765/index.html';
const SITES = [
  ['narou', '小説家になろう', '小説家になろう', 'https://syosetu.com/usernovel/list/', 'https://syosetu.com/helpcenter/helppage/helppageid/31', /新しい作品を作成.*新しいエピソードを追加/],
  ['kakuyomu', 'カクヨム', 'カクヨム', 'https://kakuyomu.jp/my', 'https://kakuyomu.jp/help/entry/works_new', /新しい小説を作成.*次のエピソードを執筆/],
  ['alphapolis', 'アルファポリス', 'アルファポリス', 'https://www.alphapolis.co.jp/mypage/content', 'https://www.alphapolis.co.jp/novel/guide', /小説を投稿する.*新しい話を追加する/],
  ['pixiv', 'pixiv', 'pixiv', 'https://www.pixiv.net/novel/upload.php', 'https://www.pixiv.help/hc/ja/articles/235584228', /本文の欄に貼り付ける.*シリーズ/],
];
// AI を使ったときの知らせ方：あらまし・くわしい説明にある言葉・公式の決まりのアドレス
const AI = {
  narou: [/使ったかどうかは.*選びます（使っていないときも）/, /「AI利用状況」.*「AI不使用」.*「AI補助的利用」.*「AI間接利用」.*「AI直接使用」/, 'https://syosetu.com/site/ai/'],
  kakuyomu: [/タグを付けることが、すすめられています/, /「AI本文利用」.*「AI本文一部利用」.*「AI補助利用」/, 'https://kakuyomu.jp/legal/guideline'],
  alphapolis: [/おもに AI で作った作品には、できないことがあります/, /コンテストへの応募と、出版申請ができません/, 'https://www.alphapolis.co.jp/guidelines'],
  pixiv: [/「AI生成作品」を「はい」にします/, /「はい」.*「はい」にしなくてよい/, 'https://www.pixiv.help/hc/ja/articles/11866194231577'],
};
let ng = 0;
const ok = (c, m) => { if (!c) ng++; console.log((c ? '  ✓ ' : '  ✗ ') + m); };

async function setup(browser, dev, theme) {
  const ctx = await browser.newContext(Object.assign({ serviceWorkers: 'block', locale: 'ja-JP', timezoneId: 'Asia/Tokyo', permissions: ['clipboard-read', 'clipboard-write'] }, dev));
  await ctx.addInitScript((t) => {
    if (!/^http/.test(location.protocol)) return;
    try {
      ['tourAutoStarted', 'tourOffered', 'renameNoticed', 'tipsOff'].forEach((k) => localStorage.setItem('tsuzuri.' + k, 'true'));
      localStorage.setItem('tsuzuri.tutorialVer', '4'); localStorage.setItem('tsuzuri.newsSeen', '"2999-01-01"');
      if (t) localStorage.setItem('tsuzuri.settings', JSON.stringify({ theme: t }));
    } catch (e) { /* なし */ }
  }, theme);
  const out = [];
  await ctx.route((u) => !/^(127\.0\.0\.1|localhost)$/.test(u.hostname), (r) => {
    const q = r.request();
    if (/fonts\.(googleapis|gstatic)\.com/.test(q.url())) return r.abort();
    out.push({ url: q.url(), method: q.method(), ref: q.headers().referer || '' });
    return r.fulfill({ status: 200, contentType: 'text/html', body: '<title>投稿サイト（テスト用）</title><textarea></textarea>' });
  });
  const page = await ctx.newPage(); const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  await page.addInitScript(() => { window.__csp = []; document.addEventListener('securitypolicyviolation', (e) => window.__csp.push(e.violatedDirective + ' ' + e.blockedURI)); });
  await page.goto(BASE);
  await page.waitForFunction(() => window.Tsuzuri && Tsuzuri.App && Tsuzuri.App.openProject && document.querySelector('.home-feedback') && !document.getElementById('boot'));
  await page.evaluate(async () => {
    const S = Tsuzuri.Store; const p = S.newProject('ひみつの題名');
    p.chapters[0].title = '一の話'; p.chapters[0].body = '　|星晶石《せいしょうせき》を、《《決して》》手放すな。\n「行こう!」\n　彼は、うなずいた。';
    p.chapters.push(Object.assign({}, p.chapters[0], { id: 'ch-two', title: '二の話', body: '　二つめの話です。' }), Object.assign({}, p.chapters[0], { id: 'ch-none', title: 'まだ', body: '' }));
    await S.saveProject(p); await Tsuzuri.App.openProject(p.id, 'write');
  });
  await page.waitForSelector('.editor-input');
  return { ctx, page, out, errs };
}
const clip = (page) => page.evaluate(() => navigator.clipboard.readText());
const toastText = (page) => page.evaluate(() => (document.getElementById('toast') || {}).textContent || '');
const open = async (page, opts) => {
  await page.evaluate((o) => { document.querySelectorAll('.modal-overlay').forEach((x) => x.remove()); Tsuzuri.PublishDialog.open(o || {}); }, opts);
  await page.waitForSelector('.publish-out'); await page.waitForTimeout(80);
};

async function run(browser, name, dev) {
  console.log(name);
  const phone = !!dev.isMobile;
  const { ctx, page, out, errs } = await setup(browser, dev);
  const press = (loc) => (phone ? loc.tap() : loc.click());
  // いつもの開き方（書き出しのメニュー）から
  await press(page.locator('#top-actions button[title="書き出し・バックアップ"]'));
  await press(page.getByText('投稿サイト用に書き出す（小説家になろう・カクヨム・アルファポリス・pixiv）'));
  await page.waitForSelector('.publish-out');
  await page.waitForTimeout(80);
  for (const [key, label, short, url, help, how] of SITES) {
    await press(page.locator('.publish .chip', { hasText: new RegExp('^' + label + '$') }));
    const s = await page.evaluate(() => {
      const a = document.querySelectorAll('.modal-footer a.publish-go'); const g = document.querySelector('.publish-guide');
      const foot = document.querySelector('.modal-footer'); const b = a[0] && a[0].getBoundingClientRect(); const f = foot.getBoundingClientRect();
      return { n: a.length, href: a[0] && a[0].getAttribute('href'), target: a[0] && a[0].target, rel: a[0] && a[0].rel, name: a[0] && a[0].textContent, h: b && Math.round(b.height), inside: b && b.left >= f.left && b.right <= f.right + 0.5 && b.bottom <= innerHeight + 0.5,
        primary: [...foot.querySelectorAll('.btn-primary')].length, guide: !g.hidden && g.textContent, help: g.querySelector('a') && g.querySelector('a').getAttribute('href'), helpTab: g.querySelector('a') && g.querySelector('a').target + g.querySelector('a').rel };
    });
    ok(s.n === 1 && s.href === url && s.target === '_blank' && /noopener/.test(s.rel) && /noreferrer/.test(s.rel) && s.name === `コピーして、${short}を開く（新しいタブで開きます）` && s.inside && s.primary === 1 && (!phone || s.h >= 44),
      `${label}：「コピーして、${short}を開く」が1つだけ、いつも見える所にある（決まったアドレスだけ・新しいタブで開くことを知らせる・高さ ${s.h}px）`);
    ok(how.test(s.guide) && /ログインしてから、夢筆に戻って、もう一度ボタンを押す/.test(s.guide) && s.help === help && /_blank.*noopener/.test(s.helpTab), `${label}：開いたあとに押す所と、公式の説明へのリンクがある`);
    const ai = await page.evaluate(() => {
      const say = document.querySelector('.publish-guide .publish-ai-say'); const box = document.querySelector('.publish-guide details.publish-ai'); const a = box.querySelector('a'); const shut = !box.open;
      return { n: document.querySelectorAll('.publish-ai').length, say: say.textContent, seen: say.getClientRects().length > 0, shut, text: box.textContent, href: a.getAttribute('href'), tab: a.target + a.rel };
    });
    ok(ai.n === 1 && ai.seen && ai.shut && AI[key][0].test(ai.say) && AI[key][1].test(ai.text) && ai.href === AI[key][2] && /_blank.*noopener.*noreferrer/.test(ai.tab) && /波線の添削・採点・創作ノートは、AI ではありません/.test(ai.text) && /20\d\d年\d+月に確かめた決まりです。変わることがあるので/.test(ai.text),
      `${label}：AI を使ったときの知らせ方（あらましは見えていて、くわしい説明は開くと出る。いつ確かめたかと、公式の決まりへのリンクつき）`);
    await page.evaluate(() => navigator.clipboard.writeText('前の中身'));
    const n0 = out.length;
    const top = await page.evaluate(() => document.querySelector('.modal-body').scrollTop);
    const [pop] = await Promise.all([ctx.waitForEvent('page'), press(page.locator('.publish-go'))]);
    await pop.waitForLoadState();
    const said = await toastText(page);
    await page.bringToFront();
    const text = await page.locator('.publish-out').inputValue();
    const got = await clip(page);
    ok(pop.url() === url && out.length === n0 + 1 && out[n0].url === url && out[n0].method === 'GET' && out[n0].ref === '', `${label}：押すと、そのサイトの画面だけが新しいタブで開く（作品の名前も、どこから来たかも付けない）`);
    ok(got.replace(/\r\n/g, '\n') === text && text.length > 20 && said === `コピーしました。${short}の本文の欄に、貼り付けてください`, `${label}：書き出した文章が、そのままコピーされている`);
    const back = await page.evaluate(() => ({ top: document.querySelector('.modal-body').scrollTop, focus: document.activeElement && document.activeElement.classList.contains('publish-go'), open: !!document.querySelector('.publish'), sel: (() => { const t = document.querySelector('.publish-out'); return t.selectionEnd - t.selectionStart; })() }));
    ok(back.top === top && back.focus && back.open && back.sel === 0 && !(await pop.evaluate(() => !!window.opener)), `${label}：戻ると、書き出しの画面がそのまま残っている`);
    // 貼り付けられる（移った先の欄に、本当に入る）
    await pop.bringToFront(); await pop.locator('textarea').focus(); await pop.keyboard.press('Control+V');
    ok((await pop.locator('textarea').inputValue()) === text, `${label}：移った先の欄に、貼り付けられる`);
    await pop.close(); await page.bringToFront();
    const pref = await page.evaluate(() => JSON.parse(localStorage.getItem('tsuzuri.publishPref')).format);
    ok(pref === key, `${label}：選んだ書き出し先を覚えている`);
  }
  // サイトでない書き方では、移るボタンは出ない（「コピー」が主役）
  for (const label of ['ルビを（）書き', 'ルビなし']) {
    await press(page.locator('.publish .chip', { hasText: label }));
    const s = await page.evaluate(() => ({ go: document.querySelectorAll('.publish-go').length, guide: document.querySelector('.publish-guide').hidden, main: [...document.querySelectorAll('.modal-footer .btn-primary')].map((x) => x.textContent) }));
    ok(s.go === 0 && s.guide && s.main.join() === 'コピー', `${label}：投稿サイトではないので、移るボタンは出ない`);
  }
  const n1 = out.length;
  await press(page.locator('.modal-footer .btn', { hasText: /^コピー$/ })); await page.waitForTimeout(150);
  ok(/コピーしました/.test(await toastText(page)) && out.length === n1 && !(await clip(page)).includes('《'), '「コピー」は、コピーだけをする（どこも開かない）');

  // 開かずに知らせる：つながっていない・本文がない・コピーできない
  await open(page, { format: 'kakuyomu' });
  let opened = 0; ctx.on('page', () => { opened++; });
  await ctx.setOffline(true);
  await press(page.locator('.publish-go')); await page.waitForTimeout(300);
  ok(opened === 0 && /つながっていないので、カクヨムを開けません/.test(await toastText(page)), 'インターネットにつながっていないときは、開かずに知らせる');
  await ctx.setOffline(false);
  await open(page, { format: 'kakuyomu', chapterId: 'ch-none' });
  await press(page.locator('.publish-go')); await page.waitForTimeout(300);
  ok(opened === 0 && /まだ本文がありません/.test(await toastText(page)), '本文がない話では、開かずに知らせる');
  await open(page, { format: 'kakuyomu' });
  await page.evaluate(() => { window.__exec = document.execCommand; document.execCommand = () => false; window.__write = navigator.clipboard.writeText; navigator.clipboard.writeText = () => Promise.reject(new Error('だめ')); });
  await press(page.locator('.publish-go')); await page.waitForTimeout(300);
  ok(opened === 0 && /コピーできませんでした/.test(await toastText(page)), 'コピーできないときは、開かずに知らせる（貼り付ける物がないまま移らない）');
  await page.evaluate(() => { navigator.clipboard.writeText = window.__write; });
  const [pop2] = await Promise.all([ctx.waitForEvent('page'), press(page.locator('.publish-go'))]);
  await pop2.waitForLoadState(); await page.bringToFront();
  ok(pop2.url() === 'https://kakuyomu.jp/my' && !(await pop2.evaluate(() => !!window.opener)) && (await clip(page)).replace(/\r\n/g, '\n') === await page.locator('.publish-out').inputValue(), 'その場でコピーできない端末では、先にコピーを終えてから開く');
  await pop2.close();
  await page.evaluate(() => { document.execCommand = window.__exec; });

  // 投稿する前の知らせ
  const infoText = () => page.locator('.publish-info').textContent();
  await open(page, { format: 'narou', chapterId: '*' });
  ok((await page.locator('.publish-opts select').first().inputValue()) === '*' && /全話をまとめてコピーします。1話ずつ投稿するときは/.test(await infoText()) && (await page.locator('.publish-out').inputValue()).includes('二つめの話'), '全話のとき：1話ずつ投稿するときの選び方を知らせる');
  await press(page.locator('.publish .chip', { hasText: 'pixiv' }));
  ok(!/全話をまとめて/.test(await infoText()), 'pixiv は、1つの作品に全話を入れられるので、知らせない');
  await page.evaluate(() => { const c = Tsuzuri.App.project.chapters.find((x) => x.id === 'ch-two'); c.body = '😀' + 'あ'.repeat(70000); });
  await open(page, { format: 'narou', chapterId: 'ch-two' });
  let t = await infoText();
  ok(/小説家になろうは、1話 70,000字までです（いまは、記号と空白も入れて 70,001字）/.test(t) && /絵文字が 1つあります。小説家になろうでは、保存できないことがあります/.test(t), '小説家になろう：1話の上限と、絵文字を知らせる');
  await press(page.locator('.publish .chip', { hasText: 'カクヨム' })); t = await infoText();
  ok(!/までです|絵文字/.test(t), 'カクヨム：公式の説明に上限が見つからないので、何も言わない');

  // 公式アプリではないこと・商標（投稿サイト用のときだけ。新人賞の画面から開いたときは出さない）
  const notice = () => page.locator('.publish-notice').allTextContents();
  const said2 = await notice();
  ok(said2.length === 1 && /公式アプリではありません/.test(said2[0]) && /「小説家になろう」は、株式会社ヒナプロジェクトの登録商標です。「pixiv」は、ピクシブ株式会社の登録商標です。/.test(said2[0]), '夢筆は公式アプリではないことと、登録商標のことが、書き出しの画面に書いてある');
  await open(page, { guest: true });
  ok((await notice()).length === 0, '新人賞の画面から開いたときは、投稿サイトの注意書きを出さない');
  await open(page, { format: 'narou' });

  // はじめに選んでおく書き出し先は、この窓だけ（覚えている書き出し先を変えない）
  await press(page.locator('.publish .chip', { hasText: 'ルビなし' }));
  await open(page, { format: 'alphapolis' });
  ok((await page.locator('.publish .chip.active').textContent()) === 'アルファポリス' && await page.evaluate(() => JSON.parse(localStorage.getItem('tsuzuri.publishPref')).format) === 'plain', '決めて開いた書き出し先は、その窓だけ');
  await open(page, {});
  ok((await page.locator('.publish .chip.active').textContent()) === 'ルビなし', '何も決めずに開くと、前に選んだ書き出し先');

  ok(out.every((x) => SITES.some((s) => s[3] === x.url)), '開いた所のほかには、どこにもつながない');
  ok(errs.length === 0 && (await page.evaluate(() => window.__csp)).length === 0, 'エラーも、CSP の違反もない ' + errs.join(' / '));
  await ctx.close();
}

/** 大きさと色：ボタンがいつも見えて、はみ出さない。説明の字が読める濃さ */
async function look(browser) {
  console.log('大きさと色');
  const lum = (c) => { const v = c.map((x) => { x /= 255; return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4); }); return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]; };
  const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
  for (const [w, h, theme] of [[320, 568, 'light'], [360, 740, 'dark'], [412, 860, 'sepia'], [640, 300, 'dark'], [780, 360, 'light'], [820, 1100, 'sepia'], [1280, 760, 'dark']]) {
    const phone = w < 1000;
    const { ctx, page } = await setup(browser, { viewport: { width: w, height: h }, isMobile: phone, hasTouch: phone }, theme);
    for (const key of ['alphapolis', 'pixiv']) {
      await open(page, { format: key });
      await page.waitForTimeout(400);
      const s = await page.evaluate(() => {
        const vis = (e) => { const r = e.getBoundingClientRect(); return r.left >= -0.5 && r.right <= innerWidth + 0.5 && r.top >= -0.5 && r.bottom <= innerHeight + 0.5; };
        const box = document.querySelector('.modal').getBoundingClientRect();
        const btns = [...document.querySelectorAll('.modal-footer .btn')];
        const rgb = (v) => { const c = document.createElement('canvas').getContext('2d', { willReadFrequently: true }); c.fillStyle = v; c.fillRect(0, 0, 1, 1); return [...c.getImageData(0, 0, 1, 1).data].slice(0, 3); };
        const g = document.querySelector('.publish-guide'); g.querySelectorAll('details').forEach((d) => { d.open = true; });
        const body = document.querySelector('.modal-body');
        const css = (e) => getComputedStyle(e);
        const go = document.querySelector('.publish-go');
        return { all: btns.every(vis), in: btns.every((b) => { const r = b.getBoundingClientRect(); return r.left >= box.left && r.right <= box.right; }), over: body.scrollWidth - body.clientWidth, top: body.scrollTop, bodyH: body.clientHeight,
          pairs: [[rgb(css(g).color), rgb(css(g).backgroundColor)], [rgb(css(g.querySelector('a')).color), rgb(css(g).backgroundColor)], [rgb(css(go).color), rgb(css(go).backgroundColor)], [rgb(css(document.querySelector('.publish > p.muted')).color), rgb(css(document.querySelector('.modal')).backgroundColor)],
            [rgb(css(g.querySelector('.publish-ai-when')).color), rgb(css(g).backgroundColor)], [rgb(css(document.querySelector('.publish-notice')).color), rgb(css(document.querySelector('.modal')).backgroundColor)]],
          small: matchMedia('(pointer: coarse)').matches ? [go, ...g.querySelectorAll('summary, a')].filter((e) => e.getBoundingClientRect().height < 43.5).length : 0,
          text: [...go.querySelectorAll('.publish-go-say > span')].every((e) => e.getClientRects().length === 1) };
      });
      const low = s.pairs.map(([a, b]) => ratio(a, b)).filter((x) => x < 4.5);
      ok(s.all && s.in && s.over <= 0 && s.top === 0 && s.small === 0 && s.text && s.bodyH >= 120 && low.length === 0, `${w}×${h}（${theme}・${key}）：ボタンがいつも見えて、はみ出さない。字の濃さも足りる（本文の見える高さ ${s.bodyH}px${low.length ? '・薄い ' + low.map((x) => x.toFixed(2)) : ''}）`);
    }
    await ctx.close();
  }
}

(async () => {
  const browser = await chromium.launch();
  try {
    await run(browser, 'パソコン', { viewport: { width: 1280, height: 820 } });
    await run(browser, 'スマートフォン', { viewport: { width: 412, height: 860 }, isMobile: true, hasTouch: true });
    await look(browser);
  } catch (e) { ng++; console.log('  ✗ 途中で止まりました：' + e.stack); }
  await browser.close();
  console.log(ng ? 'うまくいかない所があります' : 'すべて成功'); process.exit(ng ? 1 : 0);
})();
