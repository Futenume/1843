// index.html と css/js をひとつの HTML（dist/tsuzuri.html）にまとめる。依存パッケージなし。
//   node tools/build.mjs
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
let html = readFileSync(join(root, 'index.html'), 'utf8');

// ───── サービスワーカー（sw.js）と版の札（js/version.js） ─────
// 版：アプリのファイル（版の札を除く）とサービスワーカーの作りの中身のハッシュ。中身が変わらなければ版も日付も変わらない。
// sw.js には、ファイルごとの中身のハッシュも書き込む（取り込むときに確かめ、変わったファイルだけ取り寄せる）。
const VERSION_FILE = 'js/version.js';
{
  const scripts = [...html.matchAll(/<script src="(js\/[^"]+)"><\/script>/g)].map((m) => m[1]);
  const styles = [...html.matchAll(/<link rel="stylesheet" href="(css\/[^"]+)">/g)].map((m) => m[1]);
  const icons = ['icons/icon-192.png', 'icons/icon-288.png', 'icons/icon-512.png', 'icons/icon-maskable-512.png', 'icons/apple-touch-icon.png'];
  // AI ライブラリはスクリプトのタグではなく、使うときに読み込む（オフラインでも開けるよう一緒に保存しておく）
  const files = [...new Set(['index.html', 'manifest.webmanifest', ...styles, ...scripts, 'js/vendor/anthropic-sdk.js', ...icons])];
  if (!files.includes(VERSION_FILE)) throw new Error('index.html が ' + VERSION_FILE + ' を読み込んでいません');
  const template = readFileSync(join(root, 'tools', 'sw.template.js'), 'utf8');
  const h = createHash('sha256');
  files.filter((f) => f !== VERSION_FILE).forEach((f) => { h.update(f + '\n'); h.update(readFileSync(join(root, f))); });
  h.update(template);
  const version = h.digest('hex').slice(0, 12);
  // 日付は日本時間。版が前と同じなら、前の日付のまま
  let date = new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Tokyo' });
  try {
    const m = /id: '([0-9a-f]+)', date: '(\d{4}-\d{2}-\d{2})'/.exec(readFileSync(join(root, VERSION_FILE), 'utf8'));
    if (m && m[1] === version) date = m[2];
  } catch (e) { /* はじめて作るとき */ }
  writeFileSync(join(root, VERSION_FILE), '// 綴り — この版（tools/build.mjs が作ります。手で書き換えないでください）\n' +
    `(function (NS) { NS.VERSION = { id: '${version}', date: '${date}' }; })(window.Tsuzuri = window.Tsuzuri || {});\n`);
  const map = {};
  files.forEach((f) => { map[f] = createHash('sha256').update(readFileSync(join(root, f))).digest('hex').slice(0, 16); });
  const sw = template.replace('__VERSION__', () => version).replace('__DATE__', () => date).replace('__FILES__', () => JSON.stringify(map, null, 2));
  writeFileSync(join(root, 'sw.js'), sw);
  console.log(`sw.js を作成しました（版 ${version}・${date}、${files.length} ファイル）`);
}

// 1ファイル版は、読み込み画面のアイコンを埋め込む（ファイルを直接開くと、icons/ が隣にないため）
html = html.replace(/(<img class="boot-icon"[^>]*?) src="icons\/icon-192\.png" srcset="[^"]*"/, (_, head) =>
  `${head} src="data:image/png;base64,${readFileSync(join(root, 'icons', 'icon-192.png')).toString('base64')}"`);

html = html.replace(/<link rel="stylesheet" href="(css\/[^"]+)">/g, (_, href) => {
  const css = readFileSync(join(root, href), 'utf8');
  return `<style>\n${css}\n</style>`;
});

html = html.replace(/<script src="(js\/[^"]+)"><\/script>/g, (_, src) => {
  const js = readFileSync(join(root, src), 'utf8').replace(/<\/script/gi, '<\\/script');
  return `<script>\n// ${src}\n${js}\n</script>`;
});

// 1ファイル版はスクリプトが埋め込みになるので、CSP は「この中身のスクリプトだけ」を許可する（sha256 のハッシュ）
const hashes = [];
html.replace(/<script>([\s\S]*?)<\/script>/g, (_, js) => { hashes.push(`'sha256-${createHash('sha256').update(js, 'utf8').digest('base64')}'`); return _; });
html = html.replace(/(<meta http-equiv="Content-Security-Policy" content="[^"]*script-src )'self'/, `$1'self' ${hashes.join(' ')} https://cdn.jsdelivr.net`);
// 1ファイル版は file:// で開くため、AI ライブラリ（同じ版）だけは CDN から読み込む
html = html.replace(/(connect-src [^;"]*)/, '$1 https://cdn.jsdelivr.net');
// サービスワーカーと manifest は1ファイル版では使わない（file:// では動かないため）
html = html.replace(/<link rel="manifest"[^>]*>\n?/, '').replace(/<link rel="apple-touch-icon"[^>]*>\n?/, '');

mkdirSync(join(root, 'dist'), { recursive: true });
const out = join(root, 'dist', 'tsuzuri.html');
writeFileSync(out, html);
console.log(`dist/tsuzuri.html を作成しました（${(Buffer.byteLength(html) / 1024).toFixed(0)} KB）`);
