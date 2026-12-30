/*
 * 現実の地図のデータを作る道具：世界の川（Natural Earth）。
 * 1本の川が、いくつもの線に分かれて入っているので、つながりを調べて、同じ名前の線を1本にまとめ、
 * どの川に合流するか・始まりの太さ（上流にどれだけ川があるか）を決める。
 */
import * as T from './topo.mjs';

const key = (p) => Math.round(p[0] * 500) + '_' + Math.round(p[1] * 500);
const lenKm = (P) => { let s = 0; for (let i = 1; i < P.length; i++) s += T.distKm(P[i - 1], P[i]); return s; };

/** features：川の線。ja：もとの名前 → 日本語の名前。heightAt(lon, lat)：およその高さ */
export function worldRivers(features, ja, heightAt, log = () => {}) {
  let L = [];
  for (const f of features) { if (!f.geometry) continue; const p = f.properties; const parts = f.geometry.type === 'LineString' ? [f.geometry.coordinates] : f.geometry.coordinates; const nm = (p.name || '').replace(/\s+/g, ' ').trim(); for (const c of parts) if (c && c.length > 1) L.push({ name: ja(nm, p) || '', raw: nm, rank: p.scalerank ?? 9, lake: /Lake/.test(p.featurecla || ''), canal: /Canal/.test(p.featurecla || ''), pts: c.map(([x, y]) => [x, y]) }); }
  // 向き：始まりと終わりの高さのちがいがはっきりしていて、逆なら入れかえる
  let flip = 0; for (const l of L) { const a = heightAt(...l.pts[0]), b = heightAt(...l.pts[l.pts.length - 1]); if (b > a + 90 && b > a * 1.25) { l.pts.reverse(); flip++; } }
  // 同じ名前で、終わり＝始まりの線を1本にする（名前の無い湖の中の線は、前後の名前を受けつぐ）
  for (let pass = 0; pass < 12; pass++) {
    const start = new Map(), end = new Map(); L.forEach((l, i) => { const s = key(l.pts[0]), e = key(l.pts[l.pts.length - 1]); (start.get(s) || start.set(s, []).get(s)).push(i); (end.get(e) || end.set(e, []).get(e)).push(i); });
    const dead = new Set(); let n = 0;
    for (const [k, ins] of end) { const outs = (start.get(k) || []).filter((i) => !dead.has(i)); if (outs.length !== 1) continue; const o = L[outs[0]]; const cand = ins.filter((i) => !dead.has(i) && i !== outs[0]).map((i) => [i, (L[i].name && L[i].name === o.name ? 1e6 : 0) + (!L[i].name || !o.name ? 1e3 : 0) + lenKm(L[i].pts)]).sort((a, b) => b[1] - a[1])[0]; if (!cand || cand[1] < 1e3 || (cand[1] < 1e6 && L[cand[0]].name && o.name)) continue; const a = L[cand[0]]; if (dead.has(cand[0]) || a.done === pass || o.done === pass) continue; if (!(a.name === o.name || !a.name || !o.name)) continue; a.pts = a.pts.concat(o.pts.slice(1)); a.name = a.name || o.name; a.rank = Math.min(a.rank, o.rank); a.lake = a.lake && o.lake; a.canal = a.canal && o.canal; a.done = pass; dead.add(outs[0]); n++; }
    L = L.filter((_, i) => !dead.has(i)); if (!n) break;
  }
  // 合流：終わりが、ほかの線の上（または始まり）にあるか
  const B = new Map(); const cell = (x, y) => Math.floor(x * 4) + '_' + Math.floor(y * 4); L.forEach((l, i) => l.pts.forEach((p, k) => { const c = cell(...p); (B.get(c) || B.set(c, []).get(c)).push([i, k]); }));
  L.forEach((l, i) => { const [x, y] = l.pts[l.pts.length - 1]; let best = null, bd = 0.03; for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const [j, k] of B.get(Math.floor(x * 4) + a + '_' + (Math.floor(y * 4) + b)) || []) { if (j === i) continue; const p = L[j].pts[k]; const d = Math.hypot((p[0] - x) * Math.cos(y * Math.PI / 180), p[1] - y); if (d < bd - 1e-9 && k < L[j].pts.length - 1) { bd = d; best = [j, k]; } } l.into = best ? best[0] : -1; l.at = best ? best[1] : -1; });
  for (const l of L) { let s = l, g = 0; const seen = new Set(); while (s.into >= 0 && g++ < 60) { if (seen.has(s)) { l.into = -1; break; } seen.add(s); s = L[s.into]; } }
  // 上流の長さの合計。始まりに流れこむものがあれば、始まりから太くする
  const len = L.map((l) => lenKm(l.pts)); const drain = new Array(L.length).fill(-1); const kids = L.map(() => []); L.forEach((l, i) => { if (l.into >= 0) kids[l.into].push(i); }); const dr = (i, d) => { if (drain[i] >= 0) return drain[i]; if (d > 70) return len[i]; drain[i] = len[i]; let s = len[i]; for (const j of kids[i]) s += dr(j, d + 1); drain[i] = s; return s; }; L.forEach((_, i) => dr(i, 0));
  L.forEach((l, i) => { l.len = len[i]; l.drain = drain[i]; const top = kids[i].filter((j) => L[j].at === 0).reduce((s, j) => s + drain[j], 0); l.t0 = top ? Math.min(0.85, Math.sqrt(top / (top + len[i]))) : 0; });
  log('世界の川：' + L.length + ' 本（逆向きを直した ' + flip + '）、名前つき ' + L.filter((l) => l.name).length + '、合流 ' + L.filter((l) => l.into >= 0).length);
  return L;
}
