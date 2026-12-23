
  // ───── 世界の決まり ─────
  const RE_DENY = /^[^、。]{0,6}?(?:など|なんて|なんか|という(?:もの|の))?(?:は|が|も|の|を)?(?:、)?(?:もう|もはや|どこにも|この世に|一人も|ひとりも|ひとつも|一つも|決して|まったく)?(?:、)?(?:い(?:な|ま(?:せ|い))|な(?:い|か|く|し)|存在し(?:な|ま)|あり(?:ま|え)|ある(?:はず|わけ|もの)|滅び|禁じ|廃|使えな|絶え|知らな|見たことがな|聞いたことがな|要らな)/;
  const rule = (o) => Object.assign({ owner: '', name: '' }, o);
  /** 「奴隷はいない」「火薬・電気・機械はない」「給食はない」 */
  const noneFact = (w) => rule({
    kind: '世界の決まり', key: 'none:' + w, gate: new RegExp(esc(w)),
    judge(S, f, K, out) {
      all(re(esc(w)), S.str).forEach((m) => {
        const s = m.index; const e = s + m[0].length; const c = S.C[chunkAt(S.C, s)]; if (inEnt(S, s, e) || (w.length < 2 && c.c !== w)) return; const aft = S.str.slice(e);
        if (RE_DENY.test(aft) || /おとぎ話|伝説|作り話|迷信|嘘だ|あるまい|はずが?な|わけが?な/.test(aft)) { out('same', s, e); return; } if (S.unreal || S.past || RE_LIKE.test(aft)) return; out('bad', s, e);
      });
    },
  });
  /** 「ドワーフは百年前に滅びた」 */
  const goneFact = (w) => rule({
    kind: '世界の決まり', key: 'gone:' + w, gate: new RegExp(esc(w)),
    judge(S, f, K, out) {
      const i = S.str.indexOf(w); if (S.unreal || S.past || RE_LIKE.test(S.str.slice(i + w.length))) return; if (/滅|絶え|絶滅|遺跡|遺し|遺産|末裔|子孫|伝説|伝承|古代|血を(?:引|継)|血が|言い伝え|生き残り|像|墓|骨|残した|造った|作った|鍛えた|鍛え上げた|築いた|彫った|名残|物語|歌に|絵|語り|文字|紋章|もういな|いなくな|いない/.test(S.str)) { if (/滅|絶/.test(S.str)) out('same', i, i + w.length); return; }
      if (!/^(?:たち|族)?(?:の[^、。はがを]{1,8})?(?:たち)?(?:が|は|も|と|に|を)/.test(S.str.slice(i + w.length))) return; out('bad', i, i + w.length);
    },
  });
  const RE_GOD = /([一-龠ァ-ヴー]{1,8}(?:の)?(?:女神|神様|神|精霊|聖霊|仏|竜神))(?:さま|様)?(?:を|に)(?:、)?(?:[^、。]{0,6})?(?:あがめ|崇め|崇拝|信仰|信じ|祈|拝|奉|まつ|祀|ささげ)/g;
  const godFact = (g) => rule({
    kind: '宗教', key: 'god', gate: /神|精霊|仏/,
    judge(S, f, K, out) { if (S.unreal || S.past) return; all(RE_GOD, S.str).forEach((m) => { const e = m.index + m[1].length; const core = (w) => w.replace(/女神|神様|神|の/g, ''); const ok = core(m[1]).includes(core(g)) || core(g).includes(core(m[1])) && core(m[1]).length > 0 || !core(m[1]); out(ok ? 'same' : /人々|民|みな|皆|この国|この世界|国じゅう|国中|村人|町の者|誰も/.test(S.str) ? 'bad' : 'maybe', m.index, e); }); },
  });
  /** 「祈りは一日に三回」「一日二食」 */
  const RE_FREQ = re(`(一日|日|毎日|一年|年|一か月|一月|月|一週間|週)(?:に|、|は)?(?:、)?(${NUM})(度|回|食)`);
  const FOODW = /^(?:食|食事|飯|ごはん|御飯|めし)$/; const objSame = (a, b) => (FOODW.test(a) && FOODW.test(b)) || sameHead(a, b) || a.length > 1 && b.length > 1 && (a.includes(b) || b.includes(a));
  function freqs(S) {
    return memo(S, 'freq', () => all(RE_FREQ, S.str).map((m) => {
      const s = m.index + m[0].length - m[2].length - m[3].length; const e = m.index + m[0].length; const n = toNum(m[2]); let obj = m[3] === '食' ? '食事' : ''; const C = S.C; const i = chunkAt(C, s);
      if (!obj) { const hs = headsFrom(C, i).filter((x) => !x.ent); if (hs.length) obj = hs[hs.length - 1].c; } if (!obj) for (let k = chunkAt(C, m.index) - 1; k >= 0; k--) if (/^(?:は|を|が|も)/.test(C[k].p) && !C[k].ent && !isPerson(C[k])) { obj = C[k].c; break; } if (!obj) { const x = C[i + 1]; if (x && !x.ent && x.kind === 'n' && /^(?:を|の)/.test(x.p)) obj = x.c; else if (x && /^(?:食|祈|眠)$/.test(x.c)) obj = x.c; }
      return { per: perKey(m[1]).replace('毎日', '日').replace('週間', '週').replace('一週', '週'), n, obj, s, e };
    }).filter((x) => x.obj && Number.isFinite(x.n)));
  }
  const freqFact = (d) => rule({
    kind: '暮らし', key: `freq:${d.obj}`, gate: /[度回食]/,
    judge(S, f, K, out) {
      if (S.unreal || S.past) return; let hit = false;
      freqs(S).forEach((h) => { if (h.per !== d.per || !objSame(h.obj, d.obj)) return; hit = true; out(h.n === d.n ? 'same' : 'bad', h.s, h.e); });
      if (hit || !FOODW.test(d.obj) || d.per !== '日') return; const m = /三度の(?:食事|飯|めし)|日に三食|三食/.exec(S.str); if (m && d.n !== 3) out('bad', m.index, m.index + m[0].length); if (d.n <= 2) { const l = /昼食|昼飯|昼ごはん|昼ご飯|昼めし|お昼ご飯|ランチ/.exec(S.str); if (l && !RE_NEGAFTER.test(S.str.slice(l.index + l[0].length)) && !/^(?:は|が|も)?(?:とらな|食べな|な[いかく])/.test(S.str.slice(l.index + l[0].length))) out('maybe', l.index, l.index + l[0].length); }
    },
  });
  /** 「詠唱して発動する」「杖がなければ使えない」：無しで使っている */
  const SYNW = { 詠唱: '詠唱|呪文|呪言', 呪文: '呪文|詠唱' };
  const mustFact = (w) => rule({
    kind: '魔法', key: 'must:' + w, gate: new RegExp('無' + esc(w) + '|' + (SYNW[w] || esc(w))),
    judge(S, f, K, out) {
      const w2 = SYNW[w] || esc(w); const m = re(`無${esc(w)}|(?:${w2})(?:も|を|は|の(?:必要|言葉)(?:も|は)?)?(?:、)?(?:せず|しない|しなく|なし|抜き|なく|な(?:い|し)|省|唱えず|唱えない|唱えることなく|使わず|持たず|要らな|いらな)`, '').exec(S.str); if (!m) return;
      const aft = S.str.slice(m.index + m[0].length); if (/おとぎ話|はずが?な|わけが?な|できな|でき(?:は)?しな|不可能|無理|存在しな|などな|など、?(?:い|あ)|(?:魔法|術|魔術)(?:は|など|なんて|なんか)[^。]*(?:な|ありえ)|では(?:発動|使え)|発動しな|使えな/.test(aft)) { out('same', m.index, m.index + m[0].length); return; } if (S.unreal || S.past) return; out('bad', m.index, m.index + m[0].length);
    },
  });
  /** 「死者を生き返らせることはできない」 */
  const RE_REVIVE = /生き返|蘇|よみがえ|甦|(?<!の)復活/;
  const cannotFact = (d) => rule({
    kind: '世界の決まり', key: `cannot:${d.obj}:${d.v}`, gate: d.revive ? RE_REVIVE : new RegExp(esc(d.obj.slice(-1))),
    judge(S, f, K, out) {
      if (d.revive) { all(re(RE_REVIVE.source), S.str).forEach((m) => { const c = S.C[chunkAt(S.C, m.index)]; const e = c.e; const w = S.str.slice(m.index, e + 6); if (/心地|気分|よう|思い|記憶|味|声が|光景|かの/.test(w) || !/死|亡|兵|者|人|骸|遺体|屍|術/.test(S.str.slice(0, m.index) + S.str.slice(e, e + 6))) return; if (/(?:ら|せ|え|れ)?(?:な[いかく]|ず|ぬ|ませ|こと(?:は|が|も)(?:でき|な))/.test(S.str.slice(m.index, e + 10)) || /はずが?な|わけが?な|できない|無理|禁/.test(S.str)) { out('same', m.index, e); return; } if (S.unreal || S.past) return; out('bad', m.index, e); }); return; }
      if (S.unreal || S.past) return; verbs(S).forEach((h) => { if (!sameVerb(d.v, h.v) || h.cond || !h.objs.some((x) => objFit(d.obj, x.w || x.c) || sameHead(d.obj, x.c))) return; out(h.neg ? 'same' : 'bad', h.s, h.e); });
    },
  });
  const termsFact = (n) => rule({ kind: '学期', key: 'terms', gate: /学期/, judge(S, f, K, out) { if (S.past) return; all(re(`(?:第)?(${NUM})学期`), S.str).forEach((m) => { const k = toNum(m[1]); if (/^制/.test(S.str.slice(m.index + m[0].length))) { out(k === n ? 'same' : 'bad', m.index, m.index + m[0].length); return; } out(k <= n ? 'same' : 'bad', m.index, m.index + m[0].length); }); } });

  // ───── お金 ─────
  function amounts(S, K) {
    if (!K.money.length) return [];
    return memo(S, 'money', () => {
      const out = []; const put = (u, n, s, e) => { if (Number.isFinite(n) && !out.some((x) => s < x.e && e > x.s)) out.push({ u, n, v: n * u.value, s, e }); }; const names = K.money.map((u) => esc(u.name)).join('|'); const un = (w) => K.money.find((u) => u.name === w);
      all(re(`(${names})(?:を|が|は|も|で|なら)?(?:、)?(?:たった|わずか|およそ|約|ほんの)?(${NUMS})(?:枚|つ|個|粒|束|本)?`), S.str).forEach((m) => put(un(m[1]), toNum(m[2]), m.index, m.index + m[0].length));
      all(re(`(${NUMS})(?:枚|つ|個|粒|束|本)?(?:もの)?(?:の)?(${names})`), S.str).forEach((m) => put(un(m[2]), toNum(m[1]), m.index, m.index + m[0].length)); return out.sort((a, b) => a.s - b.s);
    });
  }
  const moneyFact = () => rule({
    kind: 'お金の数え方', key: 'money', gate: null,
    judge(S, f, K, out) {
      if (S.unreal || S.past) return; const a = amounts(S, K); if (a.length < 2) return; const x = a[0]; const y = a.find((z) => z.u !== x.u); if (!y || !/あた|当た|相当|同じ|等し|両替|替え|換え|かえて|交換|換算|価値|になる|つまり|すなわち|に化け/.test(S.str)) return;
      const ok = Math.abs(x.v - y.v) <= 0.02 * Math.max(x.v, y.v); const r = x.u.value > y.u.value ? [x.u, y.u] : [y.u, x.u]; out(ok ? 'same' : 'bad', y.s, y.e, `設定では、${r[0].name}1枚は${r[1].name}${(r[0].value / r[1].value).toLocaleString('ja-JP')}枚ぶんです`);
    },
  });
  const priceFact = (p) => rule({
    kind: '値段', key: 'price:' + p.item, gate: new RegExp(esc(p.item)),
    judge(S, f, K, out) {
      if (S.unreal || S.past || /名剣|魔剣|聖剣|宝剣|名馬|駿馬|高級|上等|極上|特別|安物|中古|古びた|値上|値下|高騰|ぼった|ふっかけ|高すぎ|安すぎ|値切|まけて|法外|相場|代わり|釣り|おつり|前金|手付/.test(S.str)) return; const a = amounts(S, K); if (!a.length || !/買|払|値|代|する|売|[枚両文]だ|でし|です|だった|求め|一[つ泊振頭杯枚]|なら/.test(S.str)) return;
      const C = S.C; const i = C.findIndex((c) => !c.ent && (c.c === p.item || c.c.startsWith(p.item) && /^(?:代|賃|料|屋の代)/.test(c.c.slice(p.item.length)) || c.c.length > p.item.length && c.c.endsWith(p.item) && p.item.length > 1 || c.c.startsWith(p.item) && /^[一二三四五六七八九十0-9]/.test(c.c.slice(p.item.length)))); if (i < 0) return;
      let q = 1; const m = re(`(${NUMS})(?:つ|個|斤|本|振り|頭|泊|晩|杯|枚(?!の?(?:金|銀|銅)))`, '').exec(S.str.slice(C[i].s, a[0].s).replace(new RegExp(p.item), '')); if (m) q = toNum(m[1]) || 1; const x = a[0]; const k = x.v / q / p.v; if (Math.abs(C[i].s - x.s) > 24) return; out(k > 3 || k < 1 / 3 ? 'bad' : k > 1.6 || k < 0.6 ? 'maybe' : 'same', x.s, x.e);
    },
  });

  // ───── 暦と空・星のようす ─────
  const isEnd = (s) => /^(?:だ|で(?:ある|、|あ|す|は)|しか|ある|です|から|。|$|の(?:世界|星|国)|と(?:決|定)|に(?:分|区)|が|になる)/.test(s);
  const numFact = (key, kind, r, n, more) => rule({ kind, key, gate: more && more.gate, judge(S, f, K, out) { if (S.unreal || S.past || /地球|日本|元の世界|故郷|向こうの世界|ふるさと/.test(S.str) && K.other) return; all(r, S.str).forEach((m) => { const v = toNum(m[1]); const s = m.index + m[0].indexOf(m[1]); const e = m.index + m[0].length; if (!Number.isFinite(v) || !isEnd(S.str.slice(e))) return; out(v === n ? 'same' : 'bad', s, e); }); } });
  const RE_MON = re(`一年(?:は|が|を|には|に)?(?:、)?(${NUM})(?:つ)?の?(?:月|か月|ヶ月|カ月|ヵ月)(?!目|前|後)`); const RE_HRS = re(`一日(?:は|が|には)?(?:、)?(${NUM})時間`); const RE_YDS = re(`一年(?:は|が|には)?(?:、)?(${NUM})日`);
  const bellFact = (n, w) => rule({ kind: '時の数え方', key: 'bell', gate: new RegExp(w), judge(S, f, K, out) { if (S.unreal || S.past) return; all(re(`(${NUM})(?:つ)?の${w}`), S.str).forEach((m) => { const v = toNum(m[1]); const whole = /一日(?:は|を|に)?(?:、)?$/.test(S.str.slice(0, m.index)); if (whole) out(v === n ? 'same' : 'bad', m.index, m.index + m[0].length); else if (v > n) out('bad', m.index, m.index + m[0].length); }); } });
  const RE_MOONN = re(`(${NUMS})(?:つ)?(?:きり|だけ)?の(?:[^、。はがを月]{0,5})?月(?![日間末初曜前後])|(?<![一-龠0-9０-９])月(?:が|は|も)(?:、)?(?:たった|ただ)?(${NUMS})(?:つ)?(?!月|日|年)`); const RE_SUNN = re(`(${NUMS})(?:つ)?(?:きり|だけ)?の(?:[^、。はがを]{0,5})?(?:太陽|日輪)|(?:太陽|日輪)(?:が|は|も)(?:、)?(?:たった|ただ)?(${NUMS})(?:つ)?`);
  const RE_MOONSKY = /(?<![一-龠0-9０-９ヶか])月(?:が|は|も)[^。]{0,12}?(?:昇|のぼ|出|浮|沈|輝|照|光|見え|隠れ|欠け|満ち)|月明かり|月光|満月|三日月|半月(?!後|前|も|が|ほど|間|に)|上弦|下弦|月夜|月の光|朧月|おぼろ月/g;
  const skyFact = (what, n) => rule({
    kind: what === '月' ? '月の数' : '太陽の数', key: 'sky:' + what, gate: what === '月' ? /月/ : /太陽|日輪/,
    judge(S, f, K, out) {
      if (S.unreal || S.past || /地球(?:の|から)|元の世界|故郷の|映像|写真|映画|絵に/.test(S.str)) return; let said = false;
      all(what === '月' ? RE_MOONN : RE_SUNN, S.str).forEach((m) => { const v = toNum(m[1] || m[2]); if (!Number.isFinite(v) || v > 20 || /[第\d]$/.test(S.str.slice(0, m.index)) || (what === '月' && !/つ|の[^一二三四五六七八九十]*月$/.test(m[0]))) return; if (what === '月' && /^[一二三四五六七八九十0-9０-９]+の月$/.test(m[0]) && !/夜|空|昇|浮|沈|照|光|見上げ|並/.test(S.str)) return; said = true; const aft = S.str.slice(m.index + m[0].length); const part = v < n && !/だけ|きり|しか/.test(m[0] + aft.slice(0, 4)) && !/^(?:だ|。|である|の世界)/.test(aft) && !/ひとつだけ|一つだけ/.test(S.str); out(v === n ? 'same' : part && m[2] ? 'maybe' : part && v < n ? 'maybe' : 'bad', m.index, m.index + m[0].length); });
      if (what === '月' && n === 0 && !said) all(RE_MOONSKY, S.str).forEach((m) => { if (/^[^。]{0,8}(?:な[いかく]|ませ)/.test(S.str.slice(m.index + 1)) && /月(?:が|は|も)[^。]{0,8}な[いかく]/.test(S.str)) { out('same', m.index, m.index + m[0].length); return; } out('bad', m.index, m.index + m[0].length); });
    },
  });
  const sunColorFact = (word, g) => rule({
    kind: '太陽の色', key: 'suncolor', gate: /太陽|日輪/,
    judge(S, f, K, out) { if (S.unreal || S.past) return; colors(S).forEach((h) => { if (!h.heads.length || !/^(?:太陽|日輪)$/.test(h.heads[0]) || RE_TINT.test(S.str)) return; if (colorFit(h.g, g)) { out('same', h.s, h.e); return; } const warm = /^[赤橙黄金紅朱]/.test(h.w); if (/^白|^黄|^金/.test(word) && warm) return; out('bad', h.s, h.first ? h.first.ce : h.e); }); },
  });
  const frac = (S, r) => { const m = r.exec(S.str); return m; };
  const gravFact = (g) => rule({
    kind: '重力', key: 'gravity', gate: /重力|引力|体の重さ|体重/,
    judge(S, f, K, out) {
      if (S.unreal || S.past || !/地球|元の世界|故郷|ふるさと|[倍半割]/.test(S.str)) return; const s0 = S.str; let v = null; let m = frac(S, re(`(${NUM})分の(${NUM})`, '')); let s; let e;
      if (m) { v = toNum(m[2]) / toNum(m[1]); } else if ((m = frac(S, re(`(${NUM})(?:・|[.．])?(${NUM})?倍(半)?`, '')))) v = toNum(m[1]) + (m[2] ? toNum(m[2]) / 10 : 0) + (m[3] ? 0.5 : 0); else if ((m = /半分(以下)?/.exec(s0))) v = m[1] ? null : 0.5; else if ((m = frac(S, re(`(${NUM})割`, '')))) v = toNum(m[1]) / 10; if (v == null || !m) return; s = m.index; e = s + m[0].length; out(v >= g * 0.78 && v <= g * 1.28 ? 'same' : 'bad', s, e);
    },
  });
  const tempFact = (t, calm) => rule({
    kind: '気温', key: 'temp', gate: /度/,
    judge(S, f, K, out) { if (S.unreal || S.past || /室内|部屋|船内|基地の中|湯|熱が|体温|風呂|炉|オーブン|鍋|角度|地球/.test(S.str) || !/気温|温度|外|暑|寒|冷え|地表/.test(S.str)) return; all(re(`(氷点下|零下|マイナス|[−－-])?(${NUM})度(?!目|も(?:繰|試|見|会))`), S.str).forEach((m) => { let v = toNum(m[2]); if (m[1]) v = -v; const d = Math.abs(v - t); const lim = calm ? 35 : 55; out(d >= lim ? 'bad' : 'same', m.index, m.index + m[0].length); }); },
  });
  const noSeasonFact = () => rule({
    kind: '季節', key: 'season', gate: /[春夏秋冬]/,
    judge(S, f, K, out) { if (S.unreal || S.past || /地球|故郷|元の世界|ふるさと|映像|映画|本で|季節(?:が|は)な/.test(S.str)) return; all(/(?<![一-龠])[春夏秋冬](?:が|は|も)(?:来|訪|終|始|過|近|巡|めぐ|や)|(?<![一-龠])[春夏秋冬](?:に(?:なる|なっ|なれ|は)|の(?:初め|はじめ|終わり|日|朝|夜|風|花|空|陽|訪れ)|めいて|らしい)|(?:初|真|晩)[春夏秋冬](?![一-龠])/g, S.str).forEach((m) => { if (/^[^。]{0,6}(?:来な|訪れな)/.test(S.str.slice(m.index))) { out('same', m.index, m.index + m[0].length); return; } out('bad', m.index, m.index + m[0].length); }); },
  });
  const noWaterFact = () => rule({
    kind: '水', key: 'water', gate: /海|川|湖|雨|雪|波|池|滝|泉/,
    judge(S, f, K, out) {
      if (S.unreal || S.past || /地球|故郷|元の世界|ふるさと|映像|映画|写真|本で|絵|砂の(?:海|川|波)|見たことがな|知らな|ような|ように|みたい|見たい|かつて/.test(S.str)) return;
      all(/(?<![一-龠ァ-ヴ])(?:海|川|湖|池|滝|泉)(?:が|は|の(?:水|音|向こう|ほとり|そば)|に(?:入|落|飛|浮|出|沿)|を(?:渡|見|泳)|で(?:泳|釣))|(?:小|大|長)?(?<![一-龠])雨(?:が|は|だ|に(?:濡|打)|の(?:中|日|音)|音|上がり|脚|粒)|(?:小|大|長)雨|(?<![一-龠])雪(?:が(?:降|積)|に(?:覆|埋))|波(?:が(?:打|寄|立)|打ち際|の音)/g, S.str).forEach((m) => { const aft = S.str.slice(m.index + 1); if (/^[^。]{0,8}?(?:な(?:い|かっ|く)|ありませ|降らな|存在しな|枯れ|干上が)/.test(aft)) { out('same', m.index, m.index + m[0].length); return; } out('bad', m.index, m.index + m[0].length); });
    },
  });
  const airFact = (why) => rule({
    kind: '空気', key: 'air', gate: /ヘルメット|マスク|宇宙服|防護服|空気|息|呼吸/,
    judge(S, f, K, out) {
      if (S.unreal || S.past || /地球|故郷|元の世界/.test(S.str)) return; const inside = /基地に|基地の中|戻[っりる]|帰[っりる]|船内|船に|部屋|室内|エアロック|気密|ドーム|車内|酸素を確か/.test(S.str); if (inside) return; const outside = /外(?:の|で|に|へ|は|気)|地上|砂の上|岩|空の下|風/.test(S.str);
      all(/(?:ヘルメット|マスク|宇宙服|防護服)(?:を|も)(?:、)?(?:[^、。]{0,4})?(?:脱|外し|外す|はず|取っ|取り去|投げ捨)/g, S.str).forEach((m) => { if (/(?:な[いかく]|ず|ません)/.test(S.str.slice(m.index + m[0].length, m.index + m[0].length + 5))) return; out(outside ? 'bad' : 'maybe', m.index, m.index + m[0].length); });
      all(/外の空気を[^。]{0,10}?吸|深呼吸|大きく息を吸/g, S.str).forEach((m) => { if (!outside || /ヘルメット(?:の中|越し)|マスク(?:の中|越し)|酸素/.test(S.str)) return; out('bad', m.index, m.index + m[0].length); });
    },
  });
