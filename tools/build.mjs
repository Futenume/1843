// index.html と css/js をひとつの HTML（dist/tsuzuri.html）にまとめる。依存パッケージなし。
//   node tools/build.mjs
import { readFileSync, writeFileSync, mkdirSync, readdirSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
let html = readFileSync(join(root, 'index.html'), 'utf8');

// ───── サービスワーカー（sw.js）と版の札（js/version.js） ─────
// 版：アプリのファイル（版の札を除く）とサービスワーカーの作りの中身のハッシュ。中身が変わらなければ版も日付も変わらない。
// sw.js には、ファイルごとの中身のハッシュも書き込む（取り込むときに確かめ、変わったファイルだけ取り寄せる）。
const VERSION_FILE = 'js/version.js';
// 使うときに読み込む部品（AI ライブラリと同じ）。一覧は、それぞれのファイルの ENGINE に書いてある
const partsOf = (file) => {
  const list = [...((/const ENGINE = \[([^\]]+)\]/.exec(readFileSync(join(root, file), 'utf8')) || [])[1] || '').matchAll(/'(js\/[^']+)'/g)].map((m) => m[1]);
  if (list.length < 2) throw new Error(file + ' の ENGINE（部品の一覧）を読めません'); return list;
};
const ENGINE = partsOf('js/notes.js'); // 創作ノートの読み取り
const CROSS = partsOf('js/cross.js'); // 設定と本文の照合
const LANG = partsOf('js/i18n.js'); // 画面の言葉の表（選んだときだけ読み込む）
// ほかの人が作った部品の決まり（js/rights.js から開く）。オフラインでも読めるよう一緒に保存し、1ファイル版には埋め込む
const PARTS = 'js/vendor/THIRD_PARTY_LICENSES.txt';
// 現実の地図：部品（js/views/map-real.js が、使うときに読み込む）は、ほかのファイルと一緒に保存しておく。
// データは大きいので、入れるときには取り寄せず、はじめて使ったときに保存する（sw.js の LATER）
const REAL = 'js/realmap.js';
const REAL_ZOOM = 'js/realzoom.js'; // 拡大したときの、くわしい地図（js/views/map-zoom.js が、使うときに読み込む）
const REAL_WORK = 'js/realwork.js'; // その計算を、画面とは別の所で行う（Web Worker）。1ファイル版では使えないので、画面の中で計算する
const REAL_DATA = 'data/realmap.bin';
const WORDS_DATA = 'data/words.bin'; // 言葉の意味の近さ（js/wordnear.js）。これも、はじめて使ったときに保存する
// 創作辞典の「あとから読み込む辞典」（js/dictpacks.js）。辞典を開いたときだけ取ってくる
const DICT_DIR = join(root, 'dict');
const DICT_PACKS = existsSync(DICT_DIR) ? readdirSync(DICT_DIR).filter((f) => f.endsWith('.json')).sort().map((f) => 'dict/' + f) : [];
const LATER = [REAL_DATA, WORDS_DATA, ...DICT_PACKS];
{
  const scripts = [...html.matchAll(/<script src="(js\/[^"]+)"><\/script>/g)].map((m) => m[1]);
  const styles = [...html.matchAll(/<link rel="stylesheet" href="(css\/[^"]+)">/g)].map((m) => m[1]);
  const icons = ['icons/icon-192.png', 'icons/icon-288.png', 'icons/icon-512.png', 'icons/icon-maskable-512.png', 'icons/apple-touch-icon.png', 'icons/icon-small.png'];
  // AI ライブラリはスクリプトのタグではなく、使うときに読み込む（オフラインでも開けるよう一緒に保存しておく）
  // プライバシーポリシーのページ（privacy.html）も、オフラインで開けるよう一緒に保存しておく
  const files = [...new Set(['index.html', 'manifest.webmanifest', ...styles, ...scripts, 'js/vendor/anthropic-sdk.js', ...ENGINE, ...CROSS, ...LANG, REAL, REAL_ZOOM, REAL_WORK, 'privacy.html', PARTS, ...icons])];
  if (!files.includes(VERSION_FILE)) throw new Error('index.html が ' + VERSION_FILE + ' を読み込んでいません');
  const template = readFileSync(join(root, 'tools', 'sw.template.js'), 'utf8');
  const h = createHash('sha256');
  files.filter((f) => f !== VERSION_FILE).concat(LATER).forEach((f) => { h.update(f + '\n'); h.update(readFileSync(join(root, f))); });
  h.update(template);
  const version = h.digest('hex').slice(0, 12);
  // 日付は日本時間。版が前と同じなら、前の日付のまま
  let date = new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Tokyo' });
  try {
    const m = /id: '([0-9a-f]+)', date: '(\d{4}-\d{2}-\d{2})'/.exec(readFileSync(join(root, VERSION_FILE), 'utf8'));
    if (m && m[1] === version) date = m[2];
  } catch (e) { /* はじめて作るとき */ }
  writeFileSync(join(root, VERSION_FILE), '// 夢筆 — この版（tools/build.mjs が作ります。手で書き換えないでください）\n' +
    `(function (NS) { NS.VERSION = { id: '${version}', date: '${date}' }; })(window.Tsuzuri = window.Tsuzuri || {});\n`);
  const hashes = (list) => Object.fromEntries(list.map((f) => [f, createHash('sha256').update(readFileSync(join(root, f))).digest('hex').slice(0, 16)]));
  const sw = template.replace('__VERSION__', () => version).replace('__DATE__', () => date).replace('__FILES__', () => JSON.stringify(hashes(files), null, 2)).replace('__LATER__', () => JSON.stringify(hashes(LATER), null, 2));
  writeFileSync(join(root, 'sw.js'), sw);
  console.log(`sw.js を作成しました（版 ${version}・${date}、${files.length} ファイル）`);
}

// 1ファイル版は、読み込み画面のアイコンを埋め込む（ファイルを直接開くと、icons/ が隣にないため）
html = html.replace(/(<img class="boot-icon"[^>]*?) src="icons\/icon-192\.png" srcset="[^"]*"/, (_, head) =>
  `${head} src="data:image/png;base64,${readFileSync(join(root, 'icons', 'icon-192.png')).toString('base64')}"`);
// ファビコンも埋め込む
html = html.replace('<link rel="icon" href="icons/icon-small.png" type="image/png">', () =>
  `<link rel="icon" href="data:image/png;base64,${readFileSync(join(root, 'icons', 'icon-small.png')).toString('base64')}" type="image/png">`);

html = html.replace(/<link rel="stylesheet" href="(css\/[^"]+)">/g, (_, href) => {
  const css = readFileSync(join(root, href), 'utf8');
  return `<style>\n${css}\n</style>`;
});

// 1ファイル版は、AI ライブラリ（js/vendor/anthropic-sdk.js と同じ版）も埋め込む。
// file:// では import() でファイルを読めないため、前は CDN から読み込んでいた。埋め込めば、外部のサイトのスクリプトを一切読み込まない（CSP からも外せる）。
// ライブラリは ES モジュールなので、最後の export{…} を「globalThis.__tsuzuriSDK に入れる」に書き換え、ふつうのスクリプトとして包む（モジュールと同じく strict）
{
  const sdk = readFileSync(join(root, 'js', 'vendor', 'anthropic-sdk.js'), 'utf8');
  const at = sdk.lastIndexOf('export{');
  const end = at < 0 ? -1 : sdk.indexOf('}', at);
  if (at < 0 || sdk.indexOf('export{') !== at || end < 0) throw new Error('js/vendor/anthropic-sdk.js の export{…} が見つからないか、2つ以上あります');
  const after = sdk.slice(end + 1).replace(/^;/, '');
  if (!/^\s*(\/\*[\s\S]*?\*\/\s*|\/\/[^\n]*\n\s*)*$/.test(after)) throw new Error('js/vendor/anthropic-sdk.js の export{…} のあとに、コード以外のものがあります');
  if (/(^|[;\n])\s*import\s*[{*\w]/.test(sdk.slice(0, at)) || /\bimport\.meta\b/.test(sdk)) throw new Error('js/vendor/anthropic-sdk.js に import があるので、埋め込めません');
  const names = sdk.slice(at + 7, end).split(',').map((x) => x.trim().split(/\s+as\s+/));
  if (!names.length || names.some((n) => !/^[\w$]+$/.test(n[0]) || (n[1] && !/^[\w$]+$/.test(n[1])))) throw new Error('js/vendor/anthropic-sdk.js の export{…} を読めません');
  const obj = names.map(([local, name]) => JSON.stringify(name || local) + ':' + local).join(',');
  const js = `(function () {\n'use strict';\n${sdk.slice(0, at)}\nglobalThis.__tsuzuriSDK = Object.freeze({${obj}});\n${after}\n})();`.replace(/<\/script/gi, '<\\/script');
  const tag = '<script src="js/ai.js"></script>';
  if (!html.includes(tag)) throw new Error('index.html に ' + tag + ' がありません');
  html = html.replace(tag, () => `<script>\n// js/vendor/anthropic-sdk.js（AI ライブラリ。1ファイル版に埋め込み）\n${js}\n</script>\n${tag}`);
}

// 創作ノートの読み取りの部品と、設定と本文の照合の部品も埋め込む（合わせて約 1.3 MB）。関数に包んでおき、使うときに、はじめて動かす。
// 両方が使う部品（js/jaread.js など）は、1つだけ入れて、先に使ったほうが動かす
const BOTH = ENGINE.filter((f) => CROSS.includes(f));
if (html.indexOf('<script src="js/notes.js"></script>') > html.indexOf('<script src="js/cross.js"></script>')) throw new Error('index.html で、js/notes.js は js/cross.js より先に書いてください（両方が使う部品を、先のほうに入れるため）');
[['js/notes.js', ENGINE, '__tsuzuriGather', '創作ノートの読み取りの部品'], ['js/cross.js', CROSS, '__tsuzuriCross', '設定と本文の照合の部品']].forEach(([file, list, name, what], i) => {
  const tag = `<script src="${file}"></script>`;
  if (!html.includes(tag)) throw new Error('index.html に ' + tag + ' がありません');
  const code = (f) => `// ${f}\n${readFileSync(join(root, f), 'utf8')}`.replace(/<\/script/gi, '<\\/script');
  const both = i || !BOTH.length ? '' : `(function () {\nconst P = globalThis.__tsuzuriParts = {}; const once = (f) => { let done = false; return function () { if (!done) { done = true; f(); } }; };\n${BOTH.map((f) => `P[${JSON.stringify(f)}] = once(function () {\n${code(f)}\n});`).join('\n')}\n})();\n`;
  const js = list.map((f) => (BOTH.includes(f) ? `globalThis.__tsuzuriParts[${JSON.stringify(f)}]();` : code(f))).join('\n');
  html = html.replace(tag, () => `<script>\n// ${what}（1ファイル版に埋め込み。${file} の load() が、使うときに動かす）\n${both}globalThis.${name} = function () {\n${js}\n};\n</script>\n${tag}`);
});

// ほかの人が作った部品の決まりも、部品といっしょに入れる（スクリプトとしては動かない、ただの文。js/rights.js が見せる）。
// 埋め込むスクリプトの中にも </body> という文字があるので、スクリプトを埋め込む前に入れる
{
  if (html.split('</body>').length !== 2) throw new Error('index.html の </body> が1つではありません');
  const text = readFileSync(join(root, PARTS), 'utf8').replace(/<\/script/gi, '<\\/script');
  html = html.replace('</body>', () => `<script type="text/plain" id="third-party">\n${text}\n</script>\n</body>`);
  // 言葉の意味のデータも、文字（base64）にして、実行されない <script> に入れておく
  html = html.replace('</body>', () => `<script type="application/octet-stream" id="words-data">${readFileSync(join(root, WORDS_DATA)).toString('base64')}</script>\n</body>`);
}

// 現実の地図の部品とデータも埋め込む。部品は関数に包み、データは文字（base64）にして、実行されない <script> に入れておく
{
  const tag = '<script src="js/views/map-real.js"></script>';
  if (!html.includes(tag)) throw new Error('index.html に ' + tag + ' がありません');
  const code = (f) => readFileSync(join(root, f), 'utf8').replace(/<\/script/gi, '<\\/script');
  html = html.replace(tag, () => `<script>\n// ${REAL} と ${REAL_ZOOM}（1ファイル版に埋め込み。js/views/map-real.js と js/views/map-zoom.js が、使うときに動かす）\nglobalThis.__tsuzuriRealMap = function () {\n${code(REAL)}\n};\nglobalThis.__tsuzuriRealZoom = function () {\n${code(REAL_ZOOM)}\n};\n</script>\n${tag}`);
  if (html.split('</body>').length !== 2) throw new Error('</body> が1つではありません');
  html = html.replace('</body>', () => `<script type="application/octet-stream" id="realmap-data">${readFileSync(join(root, REAL_DATA)).toString('base64')}</script>\n</body>`);
}

// 画面の言葉の表も埋め込む（日本語のままなら、どれも動かない。選んだときだけ動かす）
{
  const tag = '<script src="js/i18n.js"></script>';
  if (!html.includes(tag)) throw new Error('index.html に ' + tag + ' がありません');
  const code = (f) => readFileSync(join(root, f), 'utf8').replace(/<\/script/gi, '<\\/script');
  const body = LANG.map((f) => `${JSON.stringify(f)}: function () {\n${code(f)}\n}`).join(',\n');
  html = html.replace(tag, () => `<script>\n// 画面の言葉の表（1ファイル版に埋め込み。js/i18n.js の load() が、選ばれたときだけ動かす）\nglobalThis.__tsuzuriLang = {\n${body}\n};\n</script>\n${tag}`);
}

html = html.replace(/<script src="(js\/[^"]+)"><\/script>/g, (_, src) => {
  const js = readFileSync(join(root, src), 'utf8').replace(/<\/script/gi, '<\\/script');
  return `<script>\n// ${src}\n${js}\n</script>`;
});

// 1ファイル版はスクリプトが埋め込みになるので、CSP は「この中身のスクリプトだけ」を許可する（sha256 のハッシュ）
const hashes = [];
html.replace(/<script>([\s\S]*?)<\/script>/g, (_, js) => { hashes.push(`'sha256-${createHash('sha256').update(js, 'utf8').digest('base64')}'`); return _; });
html = html.replace(/(<meta http-equiv="Content-Security-Policy" content="[^"]*script-src )'self'/, `$1'self' ${hashes.join(' ')}`);
// サービスワーカーと manifest は1ファイル版では使わない（file:// では動かないため）
html = html.replace(/<link rel="manifest"[^>]*>\n?/, '').replace(/<link rel="apple-touch-icon"[^>]*>\n?/, '');

mkdirSync(join(root, 'dist'), { recursive: true });
const out = join(root, 'dist', 'tsuzuri.html');
writeFileSync(out, html);
console.log(`dist/tsuzuri.html を作成しました（${(Buffer.byteLength(html) / 1024).toFixed(0)} KB）`);
