// 記録所（OpenTimestamps）と、ブロックの台帳の、まねをする部品。テストで使う（ほんものには、何も送らない）。
//   const R = require('./dateproof/recorder.js').make();
//   R.answer(url, method, body) … { status, body } を返す
//   R.confirm(秒) … 受け取った記号を1つのブロックに入れる（ここから、続きを聞くと道すじが返る）
// 書く形は、アプリの js/dateproof.js を使わずに、ここで別に組み立てる（同じまちがいを、両方でしないように）
const crypto = require('node:crypto');
const sha = (b) => crypto.createHash('sha256').update(b).digest();
const rand = (n) => crypto.randomBytes(n);
const uint = (n) => { const o = []; do { const b = n & 127; n = Math.floor(n / 128); o.push(n ? b | 128 : b); } while (n); return Buffer.from(o); };
const vb = (b) => Buffer.concat([uint(b.length), b]);
const APPEND = (b) => ({ code: Buffer.concat([Buffer.from([0xf0]), vb(b)]), run: (m) => Buffer.concat([m, b]) });
const PREPEND = (b) => ({ code: Buffer.concat([Buffer.from([0xf1]), vb(b)]), run: (m) => Buffer.concat([b, m]) });
const SHA = { code: Buffer.from([0x08]), run: sha };
const pending = (uri) => Buffer.concat([Buffer.from([0]), Buffer.from('83dfe30d2ef90c8e', 'hex'), vb(vb(Buffer.from(uri, 'latin1')))]);
const bitcoin = (h) => Buffer.concat([Buffer.from([0]), Buffer.from('0588960d73d71901', 'hex'), vb(uint(h))]);
const POOLS = {
  'https://a.pool.opentimestamps.org': 'https://alice.btc.calendar.opentimestamps.org',
  'https://b.pool.opentimestamps.org': 'https://bob.btc.calendar.opentimestamps.org',
  'https://a.pool.eternitywall.com': 'https://finney.calendar.eternitywall.com',
};
const HOMES = Object.values(POOLS);
const BOOKS = ['https://blockstream.info/api', 'https://mempool.space/api'];

function make() {
  const R = {
    POOLS: Object.keys(POOLS), HOMES, BOOKS,
    log: [], // 来た問い合わせ：{ url, method, body }
    down: new Set(), // 止まっている所（アドレスの頭）
    waiting: new Map(), // 記録所のアドレス + 記号 → 記号
    paths: new Map(), // 記録所のアドレス + 記号 → 道すじ
    blocks: new Map(), // 番号 → { name, header }
    height: 930000,
    pendingUri: null, // 返事に書くアドレスを、わざと変えるとき
    lie: false, // 台帳と合わない記号を返すとき
    /** 受け取った記号を、1つのブロックに入れる。t は、ブロックの時刻（秒） */
    confirm(t) {
      const height = ++R.height;
      const leaves = [...R.waiting.entries()].map(([key, msg]) => ({ key, msg, ops: [] }));
      if (!leaves.length) return height;
      const step = (group, op) => group.forEach((l) => { l.ops.push(op); l.msg = op.run(l.msg); });
      // 2つずつ組にして、1つの記号にまとめる
      let row = leaves.map((l) => [l]);
      while (row.length > 1) {
        const next = [];
        for (let i = 0; i < row.length; i += 2) {
          if (i + 1 >= row.length) { next.push(row[i]); continue; }
          const a = row[i][0].msg, b = row[i + 1][0].msg;
          step(row[i], APPEND(b)); step(row[i + 1], PREPEND(a));
          const both = row[i].concat(row[i + 1]); step(both, SHA); next.push(both);
        }
        row = next;
      }
      // 取引に入れて、ブロックのまとめの記号まで進む
      [PREPEND(rand(40)), APPEND(rand(24)), SHA, SHA, APPEND(rand(32)), SHA, SHA].forEach((op) => step(leaves, op));
      const root = R.lie ? rand(32) : leaves[0].msg;
      const header = Buffer.concat([Buffer.from([0, 0, 0, 32]), rand(32), root, Buffer.alloc(12)]);
      header.writeUInt32LE(t, 68);
      R.blocks.set(height, { header, name: Buffer.from(sha(sha(header))).reverse().toString('hex') });
      leaves.forEach((l) => R.paths.set(l.key, Buffer.concat(l.ops.map((o) => o.code).concat(bitcoin(height)))));
      R.waiting.clear();
      return height;
    },
    answer(url, method, body) {
      R.log.push({ url, method, body: body ? Buffer.from(body) : null });
      if ([...R.down].some((x) => url.startsWith(x))) return null;
      const pool = Object.keys(POOLS).find((x) => url === x + '/digest');
      if (pool && method === 'POST') {
        const ops = [APPEND(rand(32)), SHA, PREPEND(rand(4)), APPEND(rand(8))];
        let m = Buffer.from(body); ops.forEach((o) => { m = o.run(m); });
        R.waiting.set(POOLS[pool] + '|' + m.toString('hex'), m);
        return { status: 200, body: Buffer.concat(ops.map((o) => o.code).concat(pending(R.pendingUri || POOLS[pool]))) };
      }
      const home = HOMES.find((x) => url.startsWith(x + '/timestamp/'));
      if (home) {
        const got = R.paths.get(home + '|' + url.slice((home + '/timestamp/').length));
        return got ? { status: 200, body: got } : { status: 404, body: Buffer.from('Pending confirmation in Bitcoin blockchain') };
      }
      const book = BOOKS.find((x) => url.startsWith(x + '/'));
      if (book) {
        const rest = url.slice(book.length);
        const h = /^\/block-height\/(\d+)$/.exec(rest);
        if (h && R.blocks.has(+h[1])) return { status: 200, body: Buffer.from(R.blocks.get(+h[1]).name) };
        const b = /^\/block\/([0-9a-f]{64})\/header$/.exec(rest);
        const at = b && [...R.blocks.values()].find((x) => x.name === b[1]);
        if (at) return { status: 200, body: Buffer.from(at.header.toString('hex')) };
      }
      return { status: 404, body: Buffer.from('not found') };
    },
  };
  return R;
}
module.exports = { make, sha };
