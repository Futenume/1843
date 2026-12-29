/* PNG の絵を読む・書く（8ビット・RGB と RGBA・飛び越し走査なし、だけ） */
import zlib from 'node:zlib';

/** → { w, h, n（1点の色の数）, data } */
export function readPng(buf) {
  let p = 8; let w = 0; let h = 0; let type = 0; const parts = [];
  while (p < buf.length) {
    const len = buf.readUInt32BE(p); const name = buf.toString('latin1', p + 4, p + 8); const at = p + 8;
    if (name === 'IHDR') { w = buf.readUInt32BE(at); h = buf.readUInt32BE(at + 4); type = buf[at + 9]; if (buf[at + 8] !== 8 || (type !== 2 && type !== 6) || buf[at + 12]) throw new Error('読めない種類の PNG'); }
    else if (name === 'IDAT') parts.push(buf.subarray(at, at + len)); else if (name === 'IEND') break;
    p = at + len + 4;
  }
  const n = type === 6 ? 4 : 3; const raw = zlib.inflateSync(Buffer.concat(parts)); const row = w * n; const data = new Uint8Array(row * h);
  for (let y = 0; y < h; y++) {
    const f = raw[y * (row + 1)]; const s = y * (row + 1) + 1; const d = y * row;
    for (let i = 0; i < row; i++) {
      const a = i >= n ? data[d + i - n] : 0; const b = y ? data[d - row + i] : 0; const c = y && i >= n ? data[d - row + i - n] : 0; let v = 0;
      if (f === 1) v = a; else if (f === 2) v = b; else if (f === 3) v = (a + b) >> 1;
      else if (f === 4) { const q = a + b - c; const pa = Math.abs(q - a); const pb = Math.abs(q - b); const pc = Math.abs(q - c); v = pa <= pb && pa <= pc ? a : pb <= pc ? b : c; }
      data[d + i] = (raw[s + i] + v) & 255;
    }
  }
  return { w, h, n, data };
}

const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc = (b) => { let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = crcTable[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
/** 確かめるための絵を書く（RGB） */
export function writePng(w, h, rgb) {
  const chunk = (name, data) => { const b = Buffer.alloc(12 + data.length); b.writeUInt32BE(data.length, 0); b.write(name, 4, 'latin1'); data.copy(b, 8); b.writeUInt32BE(crc(b.subarray(4, 8 + data.length)), 8 + data.length); return b; };
  const head = Buffer.alloc(13); head.writeUInt32BE(w, 0); head.writeUInt32BE(h, 4); head[8] = 8; head[9] = 2;
  const raw = Buffer.alloc((w * 3 + 1) * h); for (let y = 0; y < h; y++) Buffer.from(rgb.buffer, rgb.byteOffset + y * w * 3, w * 3).copy(raw, y * (w * 3 + 1) + 1);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', zlib.deflateSync(raw, { level: 6 })), chunk('IEND', Buffer.alloc(0))]);
}
