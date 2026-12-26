/*
 * 毎週の点検の道具：調べて、並べるだけ。何も直さず、どこにも送らない（使い方と、見つかったときにすることは docs/weekly-check.md）。
 *   node tools/weekly.mjs [YYYY-MM-DD] [--no-test] [--net] [--links]
 *     --no-test … npm test を動かさない
 *     --net     … 外から持ってきた部品の、いちばん新しい版の番号を npm に聞く（送るのは部品の名前だけ）
 *     --links   … 夢筆から開けるアドレスを、全部並べる
 */
import { createRequire } from 'node:module';
import { spawnSync } from 'node:child_process';
import { gzipSync } from 'node:zlib';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const root = path.join(import.meta.dirname, '..');
const require = createRequire(import.meta.url);
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
globalThis.window = globalThis;
for (const f of ['textstats', 'genko', 'prizes', 'news', 'maintenance']) require(`../js/${f}.js`);
const { Prizes, News, Maintenance } = globalThis.Tsuzuri;

const args = process.argv.slice(2);
const has = (x) => args.includes('--' + x);
const jst = () => new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
const today = args.find((x) => /^\d{4}-\d\d-\d\d$/.test(x)) || jst();
const ago = (d) => Math.round((Date.parse(today) - Date.parse(d)) / 86400e3);
const kb = (n) => `${Math.round(n / 1024).toLocaleString('ja-JP')}KB`;
let look = 0;
const head = (t) => console.log(`\n■ ${t}`);
/** 1行書く。見てほしいものには ▲ を付けて数える */
const say = (ok, t) => { if (!ok) look++; console.log(`${ok ? '　' : '▲'}${t}`); };

const ver = /id: '([^']+)', date: '([^']+)'/.exec(read('js/version.js')) || [];
const s = Maintenance.slot(Date.parse(today + 'T12:00:00+09:00'));
console.log(`${today} の点検　夢筆の版 ${ver[1]}（${ver[2]}）　次の水曜のメンテナンス ${Maintenance.dateOf(s.next)} ${Maintenance.PLAN.start} から ${Maintenance.PLAN.minutes}分`);

head('テスト');
if (has('no-test')) say(true, '動かしていない（--no-test）');
else {
  const r = spawnSync('npm', ['test', '--silent'], { cwd: root, encoding: 'utf8', maxBuffer: 1 << 26 });
  const n = (k) => +((new RegExp(`^# ${k} (\\d+)`, 'm').exec(r.stdout) || [])[1] || 0);
  say(r.status === 0 && n('fail') === 0 && n('pass') > 0, `npm test：${n('tests')}個のうち ${n('pass')}個が通った・失敗 ${n('fail')}`);
  (r.stdout.match(/^not ok .*/gm) || []).slice(0, 20).forEach((x) => console.log('    ' + x));
}

head('作り直すファイル（dist・sw.js・js/version.js）');
{
  // 写しの中で作り直して、いまあるものと比べる（いまあるものには触れない）
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'yumefude-weekly-'));
  try {
    for (const p of fs.readdirSync(root)) if (!/^(\.git|node_modules|tests|docs)$/.test(p)) fs.cpSync(path.join(root, p), path.join(tmp, p), { recursive: true });
    const r = spawnSync('node', [path.join(tmp, 'tools/build.mjs')], { encoding: 'utf8' });
    const old = r.status === 0 ? ['dist/tsuzuri.html', 'sw.js', 'js/version.js'].filter((f) => fs.readFileSync(path.join(tmp, f), 'utf8') !== read(f)) : ['（作り直しに失敗）'];
    say(!old.length, old.length ? `古い：${old.join('・')}（npm run build で作り直す）` : 'どれも新しい');
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
}

head('新人賞の決まり（js/prizes.js。確かめ方は docs/prizes.md）');
{
  const rows = Prizes.sorted(today);
  const near = rows.filter((r) => r.st.kind === 'open' && r.st.days <= 14);
  const gone = rows.filter((r) => r.st.kind === 'over' || r.st.kind === 'unknown');
  // 確かめた日には、まだ受け付けていたもの（次の回の決まりを、見に行くとよい）
  const since = new Map(Prizes.sorted(Prizes.CHECKED).map((r) => [r.z.id, r.st.kind]));
  const fresh = gone.filter((r) => !['over', 'unknown'].includes(since.get(r.z.id)));
  say(ago(Prizes.CHECKED) <= 31, `最後に確かめたのは ${Prizes.CHECKED}（${ago(Prizes.CHECKED)}日前）。全部で ${rows.length} の賞`);
  say(!fresh.length, `確かめたあとで、締切がすぎた：${fresh.map((r) => r.z.name).join('・') || 'なし'}`);
  say(true, `2週間のうちに締切：${near.map((r) => `${r.z.name}（あと${r.st.days}日）`).join('・') || 'なし'}`);
  say(true, `次の回の決まりが、まだ分からないもの ${gone.length - fresh.length}`);
  console.log('　くわしくは node tools/prizes.mjs');
}

head('AI の料金の表（js/aicost.js）');
{
  const d = (/根拠（(\d{4}-\d\d-\d\d) に読んだ/.exec(read('js/aicost.js')) || [])[1];
  say(!!d && ago(d) <= 31, d ? `公式の資料を読んだのは ${d}（${ago(d)}日前）。モデルと料金が変わっていないか、公式の料金のページで見る` : '読んだ日が書いていない');
}

head('外から持ってきた部品（js/vendor/）');
{
  const line = (/含まれるもの：([^\n]+)/.exec(read('js/vendor/anthropic-sdk.js')) || [])[1] || '';
  const libs = [...line.matchAll(/(@?[a-z0-9./-]+) (\d+\.\d+\.\d+)/g)].map((m) => [m[1], m[2]]);
  if (!libs.length) say(false, '部品の版が読み取れない（js/vendor/anthropic-sdk.js の頭）');
  for (const [name, v] of libs) {
    let now = '';
    if (has('net')) {
      try { now = (await (await fetch(`https://registry.npmjs.org/${name}/latest`, { signal: AbortSignal.timeout(20000) })).json()).version || ''; } catch (e) { now = ''; }
    }
    // いっしょに入っている小さな部品の版は、Anthropic の部品が決めている
    say(!has('net') || now === v || name !== libs[0][0], `${name} ${v}${has('net') ? (now ? (now === v ? '（いちばん新しい）' : `（新しい版 ${now} がある。安全の直しが入っていないか、変更の記録を見る）`) : '（番号を聞けなかった）') : ''}`);
  }
  if (!has('net')) console.log('　新しい版があるかは --net を付けると分かる');
}

head('大きさ');
{
  const files = [...read('sw.js').matchAll(/^ {2}"([^"]+)": "[0-9a-f]{16}"/gm)].map((m) => m[1]);
  const all = files.reduce((a, f) => a + fs.statSync(path.join(root, f)).size, 0);
  const first = [...read('index.html').matchAll(/<script src="(js\/[^"]+)"/g)].map((m) => m[1]).concat('css/app.css', 'index.html');
  const gz = first.reduce((a, f) => a + gzipSync(read(f)).length, 0);
  say(files.length > 50, `端末に入れるもの ${files.length}個・${kb(all)}`);
  say(gz < 1400 * 1024, `開くときに読むもの ${first.length}個・送るときの大きさ ${kb(gz)}`);
  say(true, `1ファイル版 ${kb(fs.statSync(path.join(root, 'dist/tsuzuri.html')).size)}`);
}

head('お知らせと要望リスト');
{
  const doc = read('docs/requests.md');
  const part = (t) => { const i = doc.indexOf(`## ${t}`); if (i < 0) return ''; const j = doc.indexOf('\n## ', i + 4); return doc.slice(i, j < 0 ? undefined : j); };
  const waiting = (part('作業中・確認待ち').match(/^- /gm) || []).length;
  const out = [...part('公開済み').matchAll(/（(\d{4}-\d\d-\d\d) 公開/g)].map((m) => m[1]).sort().pop() || '';
  say(true, `いちばん新しいお知らせ：${News.NEWS[0].id}「${News.NEWS[0].title}」　いちばん新しい公開：${out}`);
  say(!waiting, `本人が見るのを待っているもの：${waiting}`);
}

const urls = new Map();
for (const f of ['index.html', 'privacy.html', ...fs.readdirSync(path.join(root, 'js'), { recursive: true }).filter((x) => x.endsWith('.js') && !x.startsWith('vendor')).map((x) => 'js/' + x)]) {
  // 注釈（資料のアドレス）は除き、画面から開けるものだけ
  for (const l of read(f).split('\n')) if (!/^\s*(\/\/|\*|\/\*|<!--)/.test(l)) for (const m of l.matchAll(/https?:\/\/[^\s'"`<>()（）「」、。]+/g)) if (!/^https?:\/\/(www\.w3\.org\/(1999|2000|2001|TR\/xhtml)|schemas\.|purl\.org|www\.idpf\.org|www\.daisy\.org)/.test(m[0])) { const u = m[0].replace(/[,;)]+$/, ''); if (!u.includes('${')) urls.set(u, f); }
}
head(`夢筆から開けるアドレス（${urls.size}）`);
{
  const plain = [...urls.keys()].filter((u) => u.startsWith('http:'));
  say(true, `サイトの数 ${new Set([...urls.keys()].map((u) => u.split('/')[2])).size}　https ではないもの ${plain.length}${plain.length ? '：' + plain.join('・') : ''}`);
  if (has('links')) [...urls].sort().forEach(([u, f]) => console.log(`　${u}　${f}`)); else console.log('　全部を見るには --links を付ける');
}

console.log(look ? `\n▲ が ${look}つあります。docs/weekly-check.md の「見つかったとき」を見てください` : '\n気になる所は、ありませんでした');
