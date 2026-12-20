// よく使われるパスワードの一覧（js/vendor/common-passwords.js）を作る。依存パッケージなし。
//   1) SecLists の一覧と、そのライセンスを取ってくる（ネットにつなぐのは、この手順だけ。アプリは一覧を同梱し、どこにも問い合わせない）
//      curl -o ncsc.txt https://raw.githubusercontent.com/danielmiessler/SecLists/master/Passwords/Common-Credentials/100k-most-used-passwords-NCSC.txt
//      curl -o LICENSE.txt https://raw.githubusercontent.com/danielmiessler/SecLists/master/LICENSE
//   2) node tools/make-common-passwords.mjs ncsc.txt LICENSE.txt
// 一覧の上から（よく使われる順に）、アプリと同じように文字をそろえて小文字にし、重なりを除いて
//   ・8文字以上のものを 10,000 個（パスワードの最低の長さに合うもの。OWASP ASVS 5.0 の 6.2.4 は「上位3000個以上」）
//   ・4〜7文字の英字だけのものを 1,000 個（「dragon2024」のように、よくある語に数字や記号を足しただけのものを断るため）
// を取り出す。
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const MIN_LEN = 8;
const LONG_COUNT = 10000;
const SHORT_COUNT = 1000;
const SOURCE = 'Passwords/Common-Credentials/100k-most-used-passwords-NCSC.txt';

const [listPath, licensePath] = process.argv.slice(2);
if (!listPath || !licensePath) {
  console.error('使い方：node tools/make-common-passwords.mjs <100k-most-used-passwords-NCSC.txt> <SecLists の LICENSE>');
  process.exit(1);
}
const license = readFileSync(licensePath, 'utf8').replace(/\r\n?/g, '\n').trim();
if (!/^MIT License\n/.test(license) || !/Daniel Miessler/.test(license)) throw new Error('SecLists の LICENSE（MIT License）ではないようです');
if (license.includes('*/')) throw new Error('ライセンスの文に */ があります');

// js/secure.js の normPw と同じそろえ方（NFC・全角の英数字や記号は半角・全角の空白は半角）に、小文字をかける
const norm = (s) => s.normalize('NFC').replace(/[！-～]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xFEE0)).replace(/　/g, ' ').toLowerCase();

const long = [];
const short = [];
const seen = new Set();
for (const raw of readFileSync(listPath, 'utf8').split('\n')) {
  const s = norm(raw.replace(/\r$/, ''));
  if (!s.trim() || /[\u0000-\u001f\u007f-\u009f\u2028\u2029]/.test(s) || seen.has(s)) continue;
  seen.add(s);
  const n = [...s].length;
  if (n >= MIN_LEN && long.length < LONG_COUNT) long.push(s);
  else if (n >= 4 && n < MIN_LEN && /^[a-z]+$/.test(s) && short.length < SHORT_COUNT) short.push(s);
  if (long.length >= LONG_COUNT && short.length >= SHORT_COUNT) break;
}
if (long.length < LONG_COUNT || short.length < SHORT_COUNT) throw new Error(`一覧が足りません（8文字以上 ${long.length}・短い語 ${short.length}）`);

const out = `/*
 * 綴り — よく使われるパスワードの一覧（tools/make-common-passwords.mjs が作ります。手で書き換えないでください）
 * パスワードを決めるとき、ここにあるもの・これに数字や記号を足しただけのものは断る（js/secure.js の checkPassword）。
 * 一覧はアプリの中にあるので、入れたパスワードをどこにも送らずに確かめられる。
 *
 * 出典：SecLists（https://github.com/danielmiessler/SecLists）の ${SOURCE}
 *   よく使われる順に並んだ一覧の上から、文字をそろえて小文字にし、重なりを除いて
 *   8文字以上のものを ${LONG_COUNT.toLocaleString('en-US')} 個（long）、4〜7文字の英字だけのものを ${SHORT_COUNT.toLocaleString('en-US')} 個（short）取り出した。
 *
${license.split('\n').map((l) => (' * ' + l).trimEnd()).join('\n')}
 */
(function (NS) {
  'use strict';
  NS.CommonPasswords = Object.freeze({
    long: ${JSON.stringify(long.join('\n'))},
    short: ${JSON.stringify(short.join('\n'))},
  });
})(typeof globalThis !== 'undefined' ? (globalThis.Tsuzuri = globalThis.Tsuzuri || {}) : (window.Tsuzuri = window.Tsuzuri || {}));
`;
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
writeFileSync(join(root, 'js', 'vendor', 'common-passwords.js'), out);
console.log(`js/vendor/common-passwords.js を作成しました（8文字以上 ${long.length} 個・短い語 ${short.length} 個、${Math.round(out.length / 1024)} KB）`);
