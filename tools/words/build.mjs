/*
 * data/words.bin（言葉の意味の近さ）を作る。
 *   bash tools/words/fetch.sh <集める先のフォルダ>
 *   node tools/words/build.mjs <集めたフォルダ>
 *
 * 1. chiVe（単語の意味を300この数で表したもの）のうち、よく使われる順に15万語までを見て、小説に向く語を3万語ほど選ぶ
 * 2. どの語にも共通する向きを引いて、300この数を64こに減らし（主成分分析）、1つを4ビットにする
 * 3. 本文の中で語を見つけるための、活用の種類と、ほかの書き方（昇る・登る＝上る、きちょうめん＝几帳面）を付ける（SudachiDict）
 * 4. gzip で縮めて、1MB ほどにする
 */
import { readFileSync, writeFileSync, openSync, readSync, closeSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

const here = dirname(fileURLToPath(import.meta.url)); const dir = process.argv[2]; if (!dir) { console.error('使い方：node tools/words/build.mjs <集めたフォルダ>'); process.exit(1); }
const DIM = 64; const NOUN = 40000; // 名詞・副詞は、よく使われる順に、この順位まで（動詞・形容詞は、15万語の中のぜんぶ）
const KAN = /[一-龠々]/; const JP = /^[一-龠々〆ヶぁ-んァ-ヴー]+$/;
/** 近さを比べても意味のない、文を組み立てるための語 */
const DROP = new Set('ます てる せる おる ない よる なる ある する いる 有る 為る 居る 成る 事 物 者 所 其れ 此れ 其の 此の 此処 そんな 出来る 下さる 頂く 致す 御座る 遣る 呉れる 仕舞う 貰う 無い 今 何 誰 私 僕 俺 貴方 彼 彼女 人 方 為 様 訳 筈 他 等 達 皆 ところ こと もの とき そう こう どう また 又 まだ もう とても ちょっと すごく 非常 よう つく 付く おく 掛かる 以下 以上 際 性 的 度 回 点 分 円 易い 良い 良く 是非 くらい 少し 全て 本当 簡単 可能 場合 必要 しょう かさん ちゃん あっと かしら さして なくなる まるで 丸で そのまま いずれ かつ いらっしゃる'.split(' '));

// ───── 品詞・活用の種類・ほかの書き方（SudachiDict の small_lex.csv）─────
// 1行：見出し,左,右,費用,見出し（表示）,品詞1〜4,活用型,活用形,読み,正規化した書き方,…　chiVe の語は、この「正規化した書き方」でそろえてある
const kind = new Map(); const other = new Map(); const hira = (s) => s.replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 96));
const ROW = { カ: 1, ガ: 2, サ: 3, タ: 4, ナ: 5, バ: 6, マ: 7, ラ: 8, ワア: 0 }; // 五段の行 → 2〜10
const classOf = (r) => {
  const [p1, p2, p3, , type, form] = r.slice(5, 11);
  if (p1 === '動詞') { if (!/^終止形/.test(form) || /文語/.test(type)) return null; if (/一段/.test(type)) return 1; const m = /^五段-(.+)行/.exec(type); return m && ROW[m[1]] != null ? 2 + ROW[m[1]] : null; }
  if (p1 === '形容詞') return /^終止形/.test(form) && !/文語/.test(type) ? 11 : null;
  return (p1 === '名詞' && p2 === '普通名詞' && p3 !== '助数詞可能') || (p1 === '形状詞' && p2 === '一般') || p1 === '副詞' ? 0 : null;
};
for (const l of readFileSync(join(dir, 'small_lex.csv'), 'utf8').split('\n')) {
  if (l[0] === '"') continue; const r = l.split(','); if (r.length < 13 || r[0] !== r[4]) continue; const k = classOf(r); if (k == null) continue; const base = r[12];
  if (r[4] === base && !kind.has(base)) kind.set(base, k); if (!other.has(base)) other.set(base, []); other.get(base).push([r[4], k, +r[3], hira(r[11])]);
}
// SudachiDict の small は「自転車」を「自転」と「車」に分けるので、ひとまとまりの名詞は、IPA辞書からも足す（文字の並びだけ）
const whole = new Set(['Noun', 'Noun.verbal', 'Noun.adjv', 'Noun.adverbal'].flatMap((f) => new TextDecoder('euc-jp').decode(readFileSync(join(dir, 'ipadic', f + '.csv'))).split('\n').map((l) => l.slice(0, l.indexOf(','))))); const MIX = /^(?=.*[一-龠々])(?=.*[ぁ-ん])[一-龠々ぁ-んー]{3,}$/;
const more = new Set(readFileSync(join(here, 'more.txt'), 'utf8').split('\n').filter((l) => l[0] !== '#').join(' ').split(/\s+/).filter(Boolean));

// ───── chiVe を、前から順に読む（1行に、語と300この数）─────
const list = []; const rows = []; {
  const path = join(dir, 'chive-head.txt'); const fd = openSync(path, 'r'); const size = statSync(path).size; const buf = Buffer.alloc(1 << 22); let keep = Buffer.alloc(0); let at = 0; let rank = -1;
  while (at < size) {
    const n = readSync(fd, buf, 0, buf.length, at); if (!n) break; at += n; const b = Buffer.concat([keep, buf.subarray(0, n)]); let s = 0; let e;
    while ((e = b.indexOf(10, s)) >= 0) {
      if (rank >= 0) {
        const sp = b.indexOf(32, s); const w = b.toString('utf8', s, sp); const k = kind.get(w);
        const ok = JP.test(w) && !DROP.has(w) && !(w.length === 1 && !KAN.test(w)) && !(!k && /^[ぁ-ん]{1,2}$/.test(w)) && (k > 0 || (rank < NOUN && (k === 0 || whole.has(w) || MIX.test(w))) || more.has(w));
        if (ok) { const v = Float32Array.from(b.toString('latin1', sp + 1, e).trim().split(' '), Number); if (v.length === 300) { list.push({ w, k: k || 0, rank }); rows.push(v); } }
      }
      rank++; s = e + 1;
    }
    keep = Buffer.from(b.subarray(s));
  }
  closeSync(fd); console.log(`${rank}語を見て、${list.length}語を選びました（動詞 ${list.filter((x) => x.k > 0 && x.k < 11).length}・形容詞 ${list.filter((x) => x.k === 11).length}）`);
}

// ───── 数を減らす ─────
const n = rows.length; const D = 300;
const unit = (v) => { let s = 0; for (let i = 0; i < v.length; i++) s += v[i] * v[i]; s = Math.sqrt(s) || 1; for (let i = 0; i < v.length; i++) v[i] /= s; };
{ const m = new Float64Array(D); rows.forEach((v) => { for (let i = 0; i < D; i++) m[i] += v[i] / n; }); rows.forEach((v) => { for (let i = 0; i < D; i++) v[i] -= m[i]; unit(v); }); }
/** 主な向き（対称行列の固有ベクトル。ヤコビ法）を、大きい順に k 本 */
function axes(k) {
  const A = Array.from({ length: D }, () => new Float64Array(D)); rows.forEach((v) => { for (let i = 0; i < D; i++) { const x = v[i]; const a = A[i]; for (let j = i; j < D; j++) a[j] += x * v[j]; } }); let all = 0; for (let i = 0; i < D; i++) { all += A[i][i]; for (let j = 0; j < i; j++) A[i][j] = A[j][i]; }
  const V = Array.from({ length: D }, (_, i) => { const r = new Float64Array(D); r[i] = 1; return r; });
  for (let turn = 0; turn < 30; turn++) {
    let off = 0; for (let i = 0; i < D; i++) for (let j = i + 1; j < D; j++) off += A[i][j] ** 2; if (off < 1e-9 * all * all) break;
    for (let p = 0; p < D; p++) for (let q = p + 1; q < D; q++) {
      const g = A[p][q]; if (Math.abs(g) < 1e-12 * all) continue; const t0 = (A[q][q] - A[p][p]) / (2 * g); const t = Math.sign(t0 || 1) / (Math.abs(t0) + Math.sqrt(t0 * t0 + 1)); const c = 1 / Math.sqrt(t * t + 1); const s = t * c;
      for (let i = 0; i < D; i++) { const x = A[i][p]; const y = A[i][q]; A[i][p] = c * x - s * y; A[i][q] = s * x + c * y; }
      for (let i = 0; i < D; i++) { const x = A[p][i]; const y = A[q][i]; A[p][i] = c * x - s * y; A[q][i] = s * x + c * y; }
      for (let i = 0; i < D; i++) { const x = V[p][i]; const y = V[q][i]; V[p][i] = c * x - s * y; V[q][i] = s * x + c * y; }
    }
  }
  const o = Array.from({ length: D }, (_, i) => i).sort((a, b) => A[b][b] - A[a][a]).slice(0, k); console.log(`　${k}本で、全体の ${(100 * o.reduce((a, i) => a + A[i][i], 0) / all).toFixed(1)}%`);
  // 向きの正負は決まらないので、いちばん大きい成分が正になるようにそろえる（いつ作っても同じになるように）
  return o.map((i) => { const v = V[i]; let m = 0; for (let j = 0; j < D; j++) if (Math.abs(v[j]) > Math.abs(v[m])) m = j; return v[m] < 0 ? v.map((x) => -x) : v; });
}
const dot = (a, b) => { let s = 0; for (let i = 0; i < D; i++) s += a[i] * b[i]; return s; };
{ const top = axes(3); rows.forEach((v) => { top.forEach((t) => { const s = dot(v, t); for (let i = 0; i < D; i++) v[i] -= s * t[i]; }); unit(v); }); } // どの語にも近くなる向き
const main = axes(DIM); const small = rows.map((v) => { const r = Float64Array.from(main, (t) => dot(v, t)); unit(r); return r; });

// ───── 書き出す ─────
// ぜんたいを gzip で縮める。中身は：'YWN1'・語の数 u32・次元 u32・見出しの長さ u32 ／ 見出し（UTF-8。1行に1語。ほかの書き方は、タブのあとに）
// ／ 活用の種類 u8×語 ／ よく使われる順位の目安 u8×語（16×log2(順位+1) を8で割ったもの）／ 意味の向き 4ビット×次元×語（−7〜7 に 8 を足す）
const order = list.map((_, i) => i).sort((a, b) => (list[a].w < list[b].w ? -1 : 1)); let top = 0; small.forEach((r) => r.forEach((x) => { if (Math.abs(x) > top) top = Math.abs(x); })); const lim = top * 0.6;
const taken = new Set(list.map((x) => x.w)); let forms = 0; const euc = new TextDecoder('euc-jp'); const END = 'うくぐすつぬぶむる';
// ほかの書き方は、いまの小説に出てきそうなものだけ：よく使われる漢字だけのものと、もとの書き方と同じくらいよく使われるもの（合わせて4つまで）・カタカナだけのもの・ひらがなだけのもの（短すぎるものは、ほかの言葉と見分けられないので除く）
const usual = new Set(); for (let i = 0xb0; i <= 0xcf; i++) for (let j = 0xa1; j <= 0xfe; j++) usual.add(euc.decode(Uint8Array.of(i, j))); list.forEach((x) => { if (x.rank < 30000) [...x.w].forEach((c) => usual.add(c)); }); // JIS 第一水準の漢字と、よく使われる語の漢字
// ひらがなだけの書き方は、助詞や活用の並びとも読めるもの（「しない」＝竹刀・「ないと」＝ナイト・「たばか」り＝謀る）を除く
const BITS = 'し ない なく なか なけ よう ろう しょう か た たり たら たばかり だ だっ だろ から い いる いた いて いな いく いか き く け こ こう そう どう が を は も の と に へ や で で も て ても つけ つか つき っ っと って な なら なり ば ばかり れ れる られ せ せる させ ん ず ぬ さ する すれ すん すか まし ます ません ある あっ あり あろ たい たく たがる ほう ほど まで だけ くらい さえ しか より など ね よ ぞ わ え お おり おる み みる みた みて しま うち うえ う つ る り ら'.split(' ').sort((a, b) => b.length - a.length);
const bits = (s) => { const ok = [true]; for (let i = 0; i < s.length; i++) if (ok[i]) BITS.forEach((b) => { if (s.startsWith(b, i)) ok[i + b.length] = true; }); return !!ok[s.length]; };
const CLEAR = new Set(readFileSync(join(here, 'more.txt'), 'utf8').split('\n').filter((l) => /^#ひらがな/.test(l)).join(' ').split(/[\s：]+/)); let unclear = 0;
const lines = order.map((i) => {
  const { w, k } = list[i]; const l = { kan: [], kata: [], hira: [] }; const own = (other.get(w) || []).filter((x) => x[1] === k && x[0] === w && x[2] > 0).map((x) => x[2]); const near = /^[ァ-ヴー]+$/.test(w) ? 99999 : own.length ? Math.min(...own) + 700 : 0;
  (other.get(w) || []).filter((x) => x[1] === k && x[0] !== w && x[2] > 0 && !taken.has(x[0])).sort((a, b) => a[2] - b[2]).forEach(([v, , cost]) => {
    if (k && v[v.length - 1] !== (k === 11 ? 'い' : k === 1 ? 'る' : END[k - 2])) return; const t = /^[ァ-ヴー]{2,}$/.test(v) ? 'kata' : /^[ぁ-んー]+$/.test(v) ? (v.length >= (k ? 4 : 3) ? 'hira' : '') : /^[一-龠々〆ヶぁ-ん]+$/.test(v) && (cost <= near || [...v].every((c) => !KAN.test(c) || usual.has(c))) ? 'kan' : '';
    if (t === 'hira' && !CLEAR.has(v) && bits(k ? v.slice(0, -1) : v)) { unclear++; return; }
    if (t && l[t].length < (t === 'kan' ? 4 : 1) && !l[t].includes(v)) l[t].push(v);
  });
  const all = [...l.kan, ...l.kata, ...l.hira]; forms += all.length; return [w].concat(all).join('\t');
});
const names = Buffer.from(lines.join('\n'), 'utf8'); console.log(`　ほかの書き方 ${forms}（まぎらわしいひらがな ${unclear} は除いた）`); const head = Buffer.alloc(16); head.write('YWN1', 0, 'latin1'); head.writeUInt32LE(n, 4); head.writeUInt32LE(DIM, 8); head.writeUInt32LE(names.length, 12);
const vec = Buffer.alloc(n * DIM / 2); order.forEach((i, k) => { const r = small[i]; for (let j = 0; j < DIM; j += 2) { const q = (x) => Math.round(Math.max(-lim, Math.min(lim, x)) / lim * 7) + 8; vec[k * DIM / 2 + j / 2] = q(r[j]) | (q(r[j + 1]) << 4); } });
const out = Buffer.concat([head, names, Buffer.from(order.map((i) => list[i].k)), Buffer.from(order.map((i) => Math.min(255, Math.round(2 * 7 * Math.log2(list[i].rank + 2))))), vec]); const zip = gzipSync(out, { level: 9 }); writeFileSync(join(here, '..', '..', 'data', 'words.bin'), zip);
console.log(`data/words.bin を作りました（${n}語・${(zip.length / 1024).toFixed(0)}KB。縮める前は、見出し ${(names.length / 1024).toFixed(0)}KB・意味 ${(vec.length / 1024).toFixed(0)}KB）`);
