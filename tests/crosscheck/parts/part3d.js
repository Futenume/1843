  // ───── そのほかの事がら（役職の前歴・形・肌・暮らし方・身分・国籍・出自・所在地・曜日） ─────
  const formerFact = (val) => ({
    kind: '前の役職', key: 'former:' + val, gate: RE_POST,
    judge(S, f, K, out) {
      if (S.unreal) return; const base = val.replace(/^副/, '');
      all(RE_POST, S.str).forEach((m) => { if (m[2] !== base) return; const e = m.index + m[0].length; if (RE_NEGAFTER.test(S.str.slice(e))) return; const o = labelOf(S, m.index, e, K); if (!o || o.id !== f.owner) return; S.o = o; const was = S.past || /元|前/.test(S.str.slice(Math.max(0, m.index - 12), m.index)) || /^(?:だった|であった|を(?:務め|つとめ))/.test(S.str.slice(e)); out(m[0] === val ? (was ? 'same' : 'maybe') : 'bad', m.index, e); });
    },
  });
  /** 体の部分の、大きさ・長さ・形（とがった耳／丸い耳） */
  const SHAPES = [['大きさ', '大き[いな]|大ぶりな|巨大な', '小さ[いな]|小ぶりな'], ['長さ', '長い|長めの', '短い|短めの'], ['先の形', '(?:先の)?(?:とが|尖)った', '丸い|まるい|丸みを帯びた'], ['太さ', '太い', '細い|ほっそりした'], ['高さ', '高い', '低い|低めの'], ['厚さ', '厚い|厚ぼったい', '薄い']];
  const SHPART = '目|瞳|耳|鼻|口|唇|眉|手|指|足|脚|腕|首|尾|尻尾|しっぽ|角|牙|翼|爪|くちばし|嘴|髭|ひげ|まつ毛|睫毛|舌';
  const SHSTEM = { 大きさ: ['大き(?:い|く|かった)', '小さ(?:い|く|かった)'], 長さ: ['長(?:い|く|かった)', '短(?:い|く|かった)'], 先の形: ['(?:とが|尖)って', '丸(?:い|かった|みを帯び)'], 太さ: ['太(?:い|く|かった)', '細(?:い|く|かった)'], 高さ: ['高(?:い|く|かった)', '低(?:い|く|かった)'], 厚さ: ['厚(?:い|く|かった)', '薄(?:い|く|かった)'] };
  SHAPES.forEach((x) => { const [k, a, b] = x; x.r = [a, b].map((w, i) => re(`(?:(${w})(?:[^、。はがをにで一-龠]{0,3})?(${SHPART})(?![一-龠])|(?<![一-龠])(${SHPART})(?:は|が|も)(?:、)?(?:とても|少し|やや|ひどく|人より|ぴんと)?(?:、)?(${SHSTEM[k][i]}))`)); });
  function shapes(S) {
    return memo(S, 'shape', () => {
      const out = []; SHAPES.forEach(([ax, , , ...x], n) => SHAPES[n].r.forEach((r, i) => all(r, S.str).forEach((m) => { const part = norm(m[2] || m[3]); const s = m.index; const e = s + m[0].length; if (ax === '高さ' && part !== '鼻' || ax === '長さ' && /^(?:目|鼻|口)$/.test(part)) return; out.push({ ax, part, v: i ? -1 : 1, s, e, w: m[0] }); })));
      const eye = /(切れ長|つり目|吊り目|つり上がった目|吊り上がった目)|(たれ目|垂れ目|つぶらな(?:瞳|目))/.exec(S.str); if (eye) out.push({ ax: '目の形', part: '目', v: eye[1] ? 1 : -1, s: eye.index, e: eye.index + eye[0].length, w: eye[0] }); return out;
    });
  }
  const shapeFact = (part, ax, v) => ({
    kind: part + 'の' + (ax === '目の形' ? '形' : ax), key: `shape:${part}:${ax}`, gate: ax === '目の形' ? /切れ長|つり目|吊り目|上がった目|たれ目|垂れ目|つぶら/ : /大き|小さ|大ぶり|小ぶり|巨大|長|短|とが|尖|丸|まる|太|細|高|低|厚|薄/,
    judge(S, f, K, out) { if (S.unreal) return; shapes(S).forEach((h) => { if (h.part !== part || h.ax !== ax || RE_LIKE.test(S.str.slice(h.e)) || !mine(S, h.s, f)) return; out(h.v === v ? 'same' : 'bad', h.s, h.e); }); },
  });
  const SKIN = [['色白', '色白|色の白い|白い(?:肌|柔肌|素肌)|白磁のような肌|雪のような肌|透き通るような肌|(?:肌|肌の色)(?:は|が|も)(?:、)?(?:[^、。]{1,10}(?:のように|みたいに|ほど|よりも?))?(?:、)?(?:とても|ひどく|抜けるように|透き通るように)?白[いくか]'], ['日焼け', '日に?焼け|日焼け|浅黒|小麦色|褐色の肌|黒い肌|赤銅色']];
  const skins = (S) => memo(S, 'skin', () => { const out = []; SKIN.forEach(([v, w]) => all(re(w), S.str).forEach((m) => { if (!/^(?:止め|した(?:紙|本|畳|壁|写真)|けした)/.test(S.str.slice(m.index + m[0].length))) out.push({ v, s: m.index, e: m.index + m[0].length }); })); return out; });
  const skinFact = (v) => ({ kind: '肌の色', key: 'skin', gate: /肌|色白|日に?焼|日焼|浅黒|小麦色|赤銅|色の白/, judge(S, f, K, out) { if (S.unreal || S.past) return; skins(S).forEach((h) => { if (!mine(S, h.s, f)) return; out(h.v === v ? 'same' : 'bad', h.s, h.e); }); } });
  /** だれと暮らしているか */
  const RE_LIVES = /(一人|ひとり)(?:きり)?(?:暮らし|で(?:暮ら|住))|(父|母|両親|兄|姉|弟|妹|妻|夫|娘|息子|祖父母|祖父|祖母|祖母|叔父|叔母|伯父|伯母|恋人|友人)(?:親)?と(?:の)?(?:、)?(二人|ふたり|三人|四人|五人|いっしょに|一緒に)?(?:きり)?(?:で)?(?:、)?(?:暮ら|住[んみ])/g;
  const lives = (S) => memo(S, 'live', () => all(RE_LIVES, S.str).map((m) => ({ alone: !!m[1], who: m[2] || '', two: /二人|ふたり/.test(m[3] || ''), s: m.index, e: m.index + m[0].length })));
  const liveFact = (d) => ({
    kind: '暮らし方', key: 'live', gate: /暮ら|住[んみ]/,
    judge(S, f, K, out) {
      if (S.unreal || S.past || /一人暮らし(?:が|を|に)(?:したい|憧れ|始め)/.test(S.str)) return;
      lives(S).forEach((h) => { if (!mine(S, h.s, f)) return; if (h.alone || d.alone) { out(h.alone === d.alone ? 'same' : 'bad', h.s, h.e); return; } const both = (a, b) => a === b || a === '両親' && /[父母]/.test(b) || a === '祖父母' && /^祖/.test(b); if (both(h.who, d.who) || both(d.who, h.who)) out(d.two && /^両親|^祖父母/.test(h.who) ? 'maybe' : 'same', h.s, h.e); else out(h.two || d.two ? 'bad' : 'maybe', h.s, h.e); });
    },
  });
  /** 身分（どの家に生まれたか） */
  const BIRTHC = [['平民', '平民|庶民|農民|百姓|農家|下層民|貧民|町人'], ['貴族', '(?:名門|大|下級|上級|没落|地方|田舎)?貴族|名門|公爵家|侯爵家|伯爵家|子爵家|男爵家|華族|名家'], ['王族', '王族|王家|皇族'], ['奴隷', '奴隷']];
  const RE_BIRTHC = re(`(${BIRTHC.map((x) => x[1]).join('|')})(?:の(?:生まれ|出(?!来|会|し|る|入)|出身|血筋|血を引|家柄|家に生まれ|娘|息子|子(?!ども)|令嬢|子息|次男|三男|長男|長女|次女|跡取り)|出身|生まれ)`);
  const birthOf = (w) => (BIRTHC.find((x) => new RegExp(`^(?:${x[1]})$`).test(w)) || [''])[0];
  const classOf = (s) => { const m = all(RE_BIRTHC, s)[0]; return m ? birthOf(m[1]) : ''; };
  const classFact = (cl) => ({ kind: '身分', key: 'birthclass', gate: new RegExp(BIRTHC.map((x) => x[1]).join('|')), judge(S, f, K, out) { if (S.unreal) return; all(RE_BIRTHC, S.str).forEach((m) => { const e = m.index + m[0].length; if (RE_NEGAFTER.test(S.str.slice(e)) || RE_LIKE.test(S.str.slice(e)) || !mine(S, e - 1, f, { pred: true })) return; const c = birthOf(m[1]); out(c === cl ? 'same' : 'bad', m.index, e); }); } });
  /** 国籍：「ガラン帝国の人間であるリオ」 */
  const nationFact = (list) => ({
    kind: '国籍', key: 'nation', gate: /人|民|出身|国籍|生まれ|兵|籍/,
    judge(S, f, K, out) {
      if (S.unreal || S.past) return; const lands = K.nations; if (!lands.length) return;
      all(re(`(${lands.map(esc).join('|')})(?:の(?:人間|国民|民(?!家|族)|出身|生まれ|者|人(?![一-龠]))|人(?![一-龠])|国籍|籍|出身|生まれ)`), S.str).forEach((m) => { const e = m.index + m[0].length; const o = labelOf(S, e - 1, e, K) || ownerOf(S, e - 1, { types: K.isPerson, pred: true }); if (!o || o.id !== f.owner) return; S.o = o; const ok = list.some((x) => x.includes(m[1]) || m[1].includes(x)); out(ok ? 'same' : /出身|生まれ/.test(m[0]) ? 'maybe' : 'bad', m.index, e); });
    },
  });
  /** 出自（この世界の生まれ・転生・転移） */
  const RE_ORIGIN = /(転生者|転生して(?:き|来)|転生した|前世の記憶|前世では|生まれ変わ(?:った|って|り))|(召喚され|転移者|転移して|異世界から(?:来|や|呼)|別の世界から(?:来|や)|違う世界から(?:来|や))/g;
  const originFact = (k) => ({ kind: '出自', key: 'origin', gate: /転生|前世|生まれ変わ|召喚|転移|世界から/, judge(S, f, K, out) { if (S.unreal) return; all(RE_ORIGIN, S.str).forEach((m) => { const e = m.index + m[0].length; if (/^(?:し)?(?:な|たい|たら|でも)/.test(S.str.slice(e)) || !mine(S, m.index, f)) return; const re2 = !!m[1]; const ok = k === 'native' ? false : k === 'reborn' ? re2 : k === 'transfer' || k === 'reverse' || k === 'time' ? !re2 : true; out(ok ? 'same' : k === 'native' || re2 ? 'bad' : 'maybe', m.index, e); }); } });
  /** ギフト・技の、使える回数 */
  const skillLimitFact = (name, d) => ({
    kind: '使える回数', key: 'skill:' + name, gate: new RegExp(esc(name)),
    judge(S, f, K, out) { if (S.unreal || S.past) return; limits(S).forEach((h) => { if (h.per !== d.per) return; S.o = { id: f.owner, how: 'pos', sure: 1 }; out(h.n === d.n || (!h.only && h.n < d.n) ? 'same' : 'bad', h.s, h.e); }); all(RE_FREE, S.str).forEach((m) => { if (limits(S).some((h) => m.index < h.e && m.index + m[0].length > h.s) || /^(?:は|も)?(?:使えな|できな|とはいか)/.test(S.str.slice(m.index + m[0].length))) return; S.o = { id: f.owner, how: 'pos', sure: 1 }; out('bad', m.index, m.index + m[0].length); }); },
  });
  /** 所在地：「ガラン帝国のノルデ村」 */
  const insideFact = (parent) => ({
    kind: '所在地', key: 'inside', gate: null,
    judge(S, f, K, out) {
      if (S.unreal || S.past) return; const C = S.C; const land = (id) => K.type(id) === 'place' && id !== f.owner; const big = (id) => classIn(PKIND, str(K.byId[id].fields.kind)) === '国' || /(?:国|大陸)$/.test(K.name(id));
      C.forEach((c, i) => {
        if (!c.ent || !land(c.ent) || !K.within(f.owner, parent)) return; const n = C[i + 1]; let hit = false;
        if (n && n.ent === f.owner && !c.brk && /^(?:の|にある|に位置する)$/.test(c.t)) hit = true; else if (/^(?:に(?:あ[るりっ]|位置)|の(?:中|領内|国内)に(?:あ[るりっ]|位置))/.test(c.t)) hit = C.slice(0, i).some((x) => x.ent === f.owner && /^(?:は|が|も)/.test(x.p));
        if (!hit) return; S.o = { id: f.owner, how: 'pos', sure: 1 }; const ok = K.within(f.owner, c.ent) || K.within(c.ent, f.owner); if (ok) out('same', c.s, c.ce); else if (big(c.ent)) out('bad', c.s, c.ce); else if (!K.dirs[f.owner + '>' + c.ent]) out('maybe', c.s, c.ce);
      });
    },
  });
  /** 日付と曜日（現実の暦） */
  const ERA0 = { 明治: 1867, 大正: 1911, 昭和: 1925, 平成: 1988, 令和: 2018 };
  const weekFact = (year) => rule({
    kind: '曜日', key: 'weekday', gate: /日/,
    judge(S, f, K, out) {
      if (S.unreal) return; dates(S, K).forEach((x) => {
        if (!x.m || !x.d || x.named || K.months.length) return; const y = x.y == null ? null : ERA0[x.era] ? ERA0[x.era] + x.y : x.y > 1850 && x.y < 2200 ? x.y : null; if (x.y != null && y == null) return;
        const last = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][x.m - 1]; if (x.d > last) { out('bad', x.s, x.e, `${x.m}月に${x.d}日はありません`); return; }
        const m = /^(?:[、（(]|は|の)?(?:、)?([月火水木金土日])(?:曜|[）)])/.exec(S.str.slice(x.e)); const Y = y || year; if (!m || !Y) return; const w = WD0[new Date(Date.UTC(Y, x.m - 1, x.d)).getUTCDay()]; const s = x.e + m[0].indexOf(m[1]); const e = x.e + m[0].replace(/[）)]$/, '').length + (/曜$/.test(m[0]) && S.str[x.e + m[0].length] === '日' ? 1 : 0); if (w === m[1]) out('same', s, e); else out(y ? 'bad' : 'maybe', s, e, `${Y}年${x.m}月${x.d}日は${w}曜日です`);
      });
    },
  });
  const WD0 = '日月火水木金土';
  const UNITW = { mi: '分', h: '時間', d: '日', w: '週間', m: 'か月', y: '年' };
  const paceText = (r, rows) => { const b = rows.find((x) => x && x !== r && !x.pace) || rows.find((x) => x && x !== r) || {}; return `${str(b.name) || 'もとの段'}の${r.pace.base}${UNITW[r.pace.baseUnit] || ''}＝${str(r.name) || 'この段'}の${r.pace.own}${UNITW[r.pace.ownUnit] || ''}`; };
  const weakIn = (s) => all(/([一-龠ァ-ヴー]{1,6}(?:い[一-龠]{1,3})?)(?:に(?:は)?(?:めっぽう)?弱い|が弱点|を(?:嫌う|恐れる))/g, s).map((m) => m[1]);
