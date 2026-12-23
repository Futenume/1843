
  // ───── 家族 ─────
  const KIN = { 父: '父|父親|父上|親父|おやじ', 母: '母|母親|母上|おふくろ', 両親: '両親|二親|親', 兄: '兄|兄貴|兄上|長兄|次兄', 姉: '姉|姉貴|姉上|長姉', 弟: '弟|末弟', 妹: '妹|末妹', 息子: '息子|長男|次男|三男|せがれ|一人息子', 娘: '娘|長女|次女|三女|一人娘', 妻: '妻|女房|家内|嫁|細君|新妻|愛妻', 夫: '夫|旦那|亭主', 祖父: '祖父', 祖母: '祖母' };
  const KINOF = {}; Object.entries(KIN).forEach(([k, v]) => v.split('|').forEach((w) => { KINOF[w] = k; }));
  const KCLASS = { 兄: 'sib', 姉: 'sib', 弟: 'sib', 妹: 'sib', 息子: 'child', 娘: 'child', 妻: 'sp', 夫: 'sp', 父: 'par', 母: 'par', 両親: 'par' };
  const CLASSNAME = { sib: 'きょうだい', child: '子ども', sp: '結婚相手' };
  const people = (K) => ({ types: (id) => K.isPerson(id) });
  /** 文の中の家族の言葉と、だれの家族か */
  function kins(S, K) {
    return memo(S, 'kin', () => {
      const out = [];
      S.C.forEach((c, i) => {
        const w = KINOF[c.c]; if (!w || c.ent) return;
        const n = S.C[i + 1]; const named = n && n.ent && !c.brk && /^(?:の)?$/.test(c.t) ? n.ent : null; // 「妹のミーナ」「妹ミーナ」
        const o = owner(S, i, people(K)); const mod = i > 0 && link(S.C[i - 1]) === 'rel' ? S.str.slice(S.C[i - 1].s, S.C[i - 1].e) : '';
        out.push({ kin: w, i, c, s: c.s, e: c.ce, p: c.p, x: c.x, rest: S.str.slice(c.e), id: o && o.id && o.how !== 'adn' ? o.id : o && o.id && named && o.id !== named ? o.id : null, o, named, mod });
      });
      return out;
    });
  }
  const RE_DEATH = /亡くし|亡くな|亡き|死[んぬにな]|死去|病死|戦死|事故死|焼死|溺死|失っ|失く|失った|逝|他界|病没|殺され|息を引き取|最期|命を落と|帰らぬ人/;
  const RE_MEMORY = /墓|形見|写真|遺影|位牌|仏壇|思い出|面影|命日|葬|遺し|遺品|遺言|遺体|仇|祈|記憶|覚えて|いない|いなく|いなか|いません|代わり|よう[なにだで]|として|生前|顔も知ら|血を|名前|跡を継|名を|夢|声が(?:聞こえ|よみがえ|蘇)|教え(?:を|が|は|ど)|言葉を|亡霊|幽霊|肖像|幻|似て|そっくり|譲り|口癖/;
  const CAUSES = [['病', '病気|病死|病没|病で|病に|流行り病|疫病|熱病|肺炎|癌|がんで|心臓|持病|病魔'], ['事故', '事故|転落|落馬|遭難|はねられ|轢かれ'], ['戦', '戦死|戦で|戦争で|戦場|討ち死に|戦乱'], ['殺', '殺され|暗殺|刺され|処刑|斬られ|毒殺'], ['火', '火事|大火|焼死|火災|炎に'], ['水', '溺れ|溺死|水難|洪水|津波|海難'], ['雪', '雪崩|吹雪|凍死'], ['獣', '魔物|魔獣|獣に|狼に|竜に'], ['産', '産後|お産|出産'], ['震', '地震|土砂|山崩れ|崖崩れ'], ['老', '老衰|寿命で|天寿']].map(([k, v]) => [k, new RegExp(v)]);
  const causeOf = (s) => CAUSES.filter(([, r]) => r.test(s)).map(([k]) => k);
  const RE_ALIVE = /書[いくか]|送[っりる]|会[いっう]|話[しす]|呼[びんばぶ]|叱|頼[んみ]|相談|暮らし|暮らす|住[んみ]|帰[っりる]|迎え|手を振|笑|怒|言[っいう]|答え|尋ね|聞[いか]|電話|抱|食[べ事]|飲[んみ]|出かけ|連れ|もら[っい]|渡[しす]|教わ|習[っい]|訪ね|見送|待[ちっつ]|元気/;
  /** 亡くなった家族（いつ・なにで） */
  const deadFact = (d) => ({
    kind: '亡くなった家族', key: 'dead:' + d.kin, gate: /父|母|親/,
    judge(S, f, K, out) {
      if (S.unreal) return;
      const hit = kins(S, K).filter((k) => (k.kin === d.kin || (d.kin === '両親' && /^[父母]$/.test(k.kin)) || (k.kin === '両親' && /^[父母]$/.test(d.kin))) && !k.named);
      hit.forEach((k) => {
        const own = k.id === f.owner ? k.o : null; if (!own) return; S.o = own;
        if (RE_DEATH.test(S.str)) {
          if (k.kin === '両親' && d.kin !== '両親') return;
          let said = false;
          ages(S).forEach((h) => { if (d.age == null || !h.at && !/のとき|の時|の頃|のころ|で/.test(S.str.slice(h.e, h.e + 3))) return; said = true; out(h.lo <= d.age + 1 && h.hi >= d.age - 1 ? 'same' : 'bad', h.s, h.e); });
          all(re(`(${NUMS})(?:つ|歳|才)?の(?:とき|時|頃|ころ|年|春|夏|秋|冬)`), S.str).forEach((m) => { if (d.age == null || ages(S).some((h) => h.s < m.index + m[0].length && h.e > m.index)) return; const n = toNum(m[1]); if (n > 0 && n < 100) { said = true; out(Math.abs(n - d.age) <= 1 ? 'same' : 'bad', m.index, m.index + m[1].length); } });
          spans(S).forEach((h) => { if (!/^年|^年間/.test(h.u) || d.ago == null) return; const aft = S.str.slice(h.e); if (!/^(?:も|ほど|くらい|近く|以上)?(?:前|に(?:なる|なった|なり)|が(?:たつ|たった|経|過)|たつ|たった|経)/.test(aft)) return; said = true; const lo = h.lo / 365; const hi = h.hi / 365; out(lo <= d.ago + 1 && hi >= d.ago - 1 ? 'same' : 'bad', h.s, h.e); });
          const c2 = causeOf(S.str); if (d.cause && d.cause.length && c2.length) { said = true; const r = CAUSES.find(([x]) => x === c2[0])[1].exec(S.str); out(c2.some((x) => d.cause.includes(x)) ? 'same' : 'bad', r.index, r.index + r[0].length); }
          if (!said) out('same', k.s, k.e); return;
        }
        if (S.past || RE_MEMORY.test(S.str) || /(?:だった|であった|かった|のだ)(?:。|$)/.test(S.str)) return;
        if (S.dlg && !/^(?:が|は)/.test(k.p)) return;
        if (/^(?:さん)?(?:が|は|も)/.test(k.p) && !/^(?:さん)?が(?:いる|ある)/.test(k.p + k.x)) out('bad', k.s, k.e); else if (/^(?:さん)?(?:に|へ|と|から)/.test(k.p) && RE_ALIVE.test(k.x + k.rest)) out('bad', k.s, k.e);
      });
    },
  });
  const RE_ONLY = /一人っ子|ひとりっ子|一人息子|一人娘|(?:きょうだい|兄弟|兄妹|姉妹)(?:は|が|も)?(?:一人も|ひとりも)?い(?:な|ませ)/g;
  /** きょうだい・子ども・結婚相手（いる・いない・何人） */
  const kinFact = (cls, d) => ({
    kind: CLASSNAME[cls], key: 'kin:' + cls, gate: cls === 'sp' ? /妻|夫|女房|嫁|旦那|亭主|独身|結婚|未婚|既婚|所帯|家庭/ : cls === 'child' ? /娘|息子|長男|長女|次男|次女|子ども|子供|子は/ : /兄|姉|弟|妹|一人っ子|ひとりっ子|一人娘|一人息子|きょうだい/,
    judge(S, f, K, out) {
      if (S.unreal) return;
      if (cls === 'sib') all(RE_ONLY, S.str).forEach((m) => { if (!mine(S, m.index, f)) return; if (/^一人(?:息子|娘)$/.test(m[0]) && link(S.C[chunkAt(S.C, m.index)]) === '' && !COPULA.test(S.C[chunkAt(S.C, m.index)].t)) return; out(d.none ? 'same' : 'bad', m.index, m.index + m[0].length); });
      if (cls === 'sp') {
        all(/独身|未婚|結婚(?:は)?して(?:は)?いな|結婚したことがな/g, S.str).forEach((m) => { if (S.past || RE_NEGAFTER.test(S.str.slice(m.index + m[0].length)) || !mine(S, m.index, f)) return; out(d.none ? 'same' : 'bad', m.index, m.index + m[0].length); });
        all(/結婚して(?!い?な)(?:いる|おり|い|から)?|既婚|所帯を?持ち|妻帯者/g, S.str).forEach((m) => { if (S.past || !mine(S, m.index, f)) return; out(d.none ? 'bad' : 'same', m.index, m.index + m[0].length); });
      }
      kins(S, K).forEach((k) => {
        if (KCLASS[k.kin] !== cls || k.id !== f.owner || k.named && k.named !== f.owner && K.byId[k.named] && !d.none) return; S.o = k.o;
        if (/いな|いま(?:せ|い)|ほし|欲し|元(?:妻|夫)|前(?:妻|夫)|別れ|離婚|亡き|亡くな|死/.test(S.str) || S.past) { if (d.none && /いな|いませ/.test(S.str)) out('same', k.s, k.e); return; }
        if (k.i > 0 && /^(?:元|前|亡|他人|人)$/.test(S.C[k.i - 1].c)) return;
        if (d.none) { out('bad', k.s, k.e); return; }
        const has = d.has[k.kin]; if (!has) { out(Object.keys(d.has).length ? 'maybe' : 'same', k.s, k.e, `設定に出てくる${f.name}の${CLASSNAME[cls]}は、${Object.keys(d.has).join('と')}です`); return; }
        const n = counts(S).find((x) => x.ctr === '人' && (x.beforeAt === k.i || x.s >= k.e && x.s - k.e <= 5 || k.s >= x.e && k.s - x.e <= 2)); if (n && has.n) out(near(n, { lo: has.n, hi: has.n }, 0.001) ? 'same' : 'bad', n.s, n.e); else out('same', k.s, k.e);
      });
    },
  });

  // ───── 人物どうしの関係 ─────
  const REL = { 兄: 'sib', 姉: 'sib', 弟: 'sib', 妹: 'sib', 双子: 'twin', 従兄: 'cousin', 従妹: 'cousin', 従弟: 'cousin', 従姉: 'cousin', いとこ: 'cousin', 従兄弟: 'cousin', 従姉妹: 'cousin', 父: 'par', 母: 'par', 息子: 'child', 娘: 'child', 祖父: 'gp', 祖母: 'gp', 孫: 'gc', 孫娘: 'gc', 叔父: 'unc', 伯父: 'unc', 叔母: 'unc', 伯母: 'unc', おじ: 'unc', おば: 'unc', 甥: 'nep', 姪: 'nep', 夫: 'sp', 妻: 'sp', 婚約者: 'fia', 許嫁: 'fia', 恋人: 'love', 彼氏: 'love', 師匠: 'mas', 師: 'mas', 恩師: 'mas', 弟子: 'pup', 教え子: 'pup', 幼なじみ: 'old', 幼馴染: 'old', 幼馴染み: 'old', 親友: 'fri', 友人: 'fri', 友達: 'fri', 友: 'fri', 仲間: 'fri', 相棒: 'fri', 同級生: 'mate', 同僚: 'mate', クラスメイト: 'mate', 後輩: 'jun', 先輩: 'sen', 上司: 'boss', 部下: 'sub', 主人: 'boss', 主君: 'boss', 主: 'boss', 従者: 'sub', 家来: 'sub', 執事: 'sub', 敵: 'ene', 仇: 'ene', 宿敵: 'ene', ライバル: 'riv', 好敵手: 'riv', 恩人: 'ben' };
  const FAMILY = new Set(['sib', 'twin', 'cousin', 'par', 'child', 'gp', 'gc', 'unc', 'nep', 'sp']);
  const INV = { mas: 'pup', pup: 'mas', boss: 'sub', sub: 'boss', par: 'child', child: 'par', jun: 'sen', sen: 'jun', gp: 'gc', gc: 'gp', unc: 'nep', nep: 'unc' };
  const relWord = (c) => { const w = KINOF[c] && !/祖/.test(c) ? KINOF[c] : c; return REL[w] ? w : null; };
  /** 本文にある「A の W は B」：[{ a, b, w }]（B は A の W） */
  function relPairs(S, K) {
    return memo(S, 'rel', () => {
      const C = S.C; const out = []; const P = (c) => c && c.ent && K.isPerson(c.ent);
      C.forEach((c, i) => {
        if (c.ent) return; const w = relWord(c.c); if (!w) return; const n = C[i + 1]; const put = (a, b, o) => { if (a && b && a !== b) out.push({ a, b, w, s: c.s, e: c.ce, sure: o || 1, real: /実の|血のつながった|本当の/.test(S.str.slice(Math.max(0, c.s - 9), c.s)) }); };
        let j = i; let a = null; let other = false; while (j > 0 && !C[j - 1].brk && link(C[j - 1])) { const q = C[j - 1]; if (P(q)) { if (link(q) !== 'rel') a = q.ent; break; } if (isPerson(q)) { const pr = (J.ME.test(q.c) || /^(?:彼|彼女)$/.test(q.c)) && S.pron(q.c); if (pr) a = pr; else if (!/^(?:実|本当|自慢|最愛|唯一)$/.test(q.c)) other = true; break; } j--; }
        if (other) return;
        const subj = () => { for (let k = 0; k < C.length; k++) { if (k === i) continue; const q = C[k]; if (isSubj(q) && P(q)) return q.ent; } return S.carry && K.isPerson(S.carry.id) ? S.carry.id : null; };
        if (P(n) && !c.brk && /^(?:の|である|で|だった|にして)?$/.test(c.t)) { if (n.ent === a) return; put(a || (subj() !== n.ent ? subj() : null) || (S.speaker && S.speaker !== n.ent ? S.speaker : null), n.ent); return; } // 「リオの妹ミーナ」「弟子のガルドに、リオは」
        if (P(n) && c.brk === '、' && !c.t) { put(a, n.ent); return; }
        if (COPULA.test(c.t) || /^(?:どうし|同士|にあた|なの|。|$)/.test(c.t)) {
          let sb = null; for (let k = (a ? j : i) - 1; k >= 0; k--) { const q = C[k]; if (!isSubj(q)) continue; if (P(q)) sb = k; else if (isPerson(q)) return; break; }
          if (sb == null) { if (a && S.carry && K.isPerson(S.carry.id)) put(a, S.carry.id, 0.6); return; }
          const q = C[sb - 1]; if (!a && q && P(q) && /^と/.test(q.p)) { put(q.ent, C[sb].ent); return; } // 「リオとセレナは幼なじみだ」
          put(a, C[sb].ent);
        }
      });
      return out;
    });
  }
  /** 二人の関係。words … 相手から見た言葉の並び（リオにとってミーナは「妹」） */
  const relFact = (other, words) => ({
    kind: '関係', key: 'rel:' + other, other, gate: new RegExp(Object.keys(REL).join('|') + '|おやじ'),
    judge(S, f, K, out) {
      if (S.unreal) return;
      relPairs(S, K).forEach((r) => {
        if (r.a !== f.owner || r.b !== other || RE_LIKE.test(S.str.slice(r.e)) || RE_NEGAFTER.test(S.str.slice(r.e)) || /代わり|同然|も同じ|みたい/.test(S.str.slice(r.e, r.e + 8))) return;
        S.o = { id: f.owner, how: 'pos', sure: r.sure }; const c = REL[r.w]; const cs = words.map((w) => REL[w]);
        if (words.includes(r.w) || words.some((w) => KINOF[w] && KINOF[w] === r.w)) { out('same', r.s, r.e); return; }
        const fam = FAMILY.has(c); const sf = cs.some((x) => FAMILY.has(x));
        if (fam && sf) out('bad', r.s, r.e); else if (cs.some((x) => INV[x] === c)) out('bad', r.s, r.e); else if (fam && cs.some((x) => x && x !== 'love' && x !== 'fia')) out(r.real || /^(?:par|sib|child)$/.test(c) ? 'bad' : 'maybe', r.s, r.e); else if (sf) out('maybe', r.s, r.e);
        else if (cs.includes(c)) out('same', r.s, r.e); else if ((c === 'old' && cs.some((x) => /^(?:mate|jun|sen|boss|sub)$/.test(x))) || (c === 'ene' && cs.some((x) => /^(?:fri|old|love)$/.test(x))) || (/^(?:fri|old|love)$/.test(c) && cs.includes('ene'))) out('maybe', r.s, r.e);
      });
    },
  });
  /** もう知り合っている二人が「初めて会った」 */
  const metFact = (other) => ({
    kind: '出会い', key: 'met:' + other, other, gate: /初めて|はじめて|初対面/,
    judge(S, f, K, out) {
      const m = /(?:初めて|はじめて)[^。、]{0,14}(?:会っ|会う|会い|出会|顔を合わせ)|初対面/.exec(S.str); if (!m || S.unreal || !S.M.some((x) => x.entryId === f.owner) || !S.M.some((x) => x.entryId === other)) return;
      if (/思い出|思い返|日のこと|会った(?:日|とき|時|頃|ころ|場所|の[はが])|以来|昔|かつて|幼い|子どものころ|あの(?:日|時|とき|頃)/.test(S.str) || S.past || RE_NEGAFTER.test(S.str.slice(m.index + m[0].length))) return;
      S.o = { id: f.owner, how: 'subj', sure: 1 }; out('bad', m.index, m.index + m[0].length);
    },
  });

  // ───── 生まれ・育ち ─────
  const GENERIC = /^(?:村|町|街|国|里|田舎|地方|土地|家|所|場所|故郷|港町|都|都会|都市|山|山奥|森|海辺|辺境|島|北|南|東|西|異国|外国|他国|別|どこ|ここ|そこ|同じ|この|その|遠い|近く)$/;
  const TRADE = '商家|農家|商人|農夫|農民|漁師|鍛冶屋|鍛冶|宿屋|武家|騎士|医者|医師|大工|職人|仕立屋|パン屋|薬師|猟師|狩人|木こり|石工|船乗り|学者|神官|役人|芸人|旅芸人|貴族|領主|酒屋|花屋|料理人|僧侶|軍人|教師|薬屋|染物屋|織物屋|酪農家|豪商|庄屋|名主|地主|社長|政治家|音楽家|画家';
  const RE_BORN = /(生まれ|うまれ)(?!変|つき|かわ|持|る|て(?!育)|そう|なが)|(出身)|(育ち)(?!盛)|(で育[っちつ])|(?:一人)?(娘|息子|跡取り|子|令嬢|子息)(?=で|だ|と|。|$|、|の|であ)/g;
  /** 文の中の「〜の生まれ」「〜育ち」：[{ what, place(ID), word, trade }] */
  function births(S, K) {
    return memo(S, 'born', () => all(RE_BORN, S.str).map((m) => {
      const C = S.C; const s = m.index; let i = chunkAt(C, s); const what = m[5] ? 'home' : m[3] || m[4] ? 'raised' : 'born'; let trade = ''; let ts = s;
      const c = C[i]; let word = ''; let place = null; let ws = s;
      if (c.s < s && !c.ent) { word = S.str.slice(c.s, s).replace(/(?:で|の)$/, ''); ws = c.s; if (what === 'home' && word !== '一人') return null; if (word === '一人') word = ''; } // 「火星生まれ」
      let k = i - 1; const own = c;
      const step = () => { const p = C[k]; return p && !p.brk && link(p) !== 'rel' && (/^(?:の|で|に|)$/.test(p.t)) ? p : null; };
      if (!word) {
        let p = step(); if (p && !p.ent && new RegExp(`^(?:${TRADE})$`).test(p.c) && /^(?:の)?$/.test(p.t)) { trade = p.c; ts = p.s; k--; p = step(); }
        if (what === 'home' && !trade) return null;
        if (p && p.ent && K.type(p.ent) === 'place') { place = p.ent; ws = p.s; } else if (p && p.ent) { if (!trade) return null; } else if (p && what !== 'home') { word = p.c; ws = p.s; }
      } else if (new RegExp(`^(?:${TRADE})$`).test(word)) { trade = word; ts = ws; word = ''; }
      if (/[0-9０-９〇一二三四五六七八九十百千年月日歳番目]$|^(?:夏|春|秋|冬|双子|同じ|早|遅)/.test(word) || word && isPerson({ c: word, t: '', kind: 'n' }) && !trade) return null;
      if (!word && !place && !trade) return null;
      const o = own.c && S.C[i] ? owner(S, i, people(K)) : null; return { what, place, word, trade, s: Math.min(ws, ts), e: s + m[0].length, ps: ws, ts, o, pos: s };
    }).filter(Boolean));
  }
  const bornFact = (d) => ({
    kind: d.what === 'raised' ? '育った所' : '生まれた所', key: 'born:' + d.what, gate: /生まれ|出身|育|娘|息子|跡取り|令嬢|子息|の子/,
    judge(S, f, K, out) {
      if (S.unreal) return;
      births(S, K).forEach((h) => {
        if (!h.o || h.o.id !== f.owner) return; S.o = h.o;
        if (h.trade && d.trade) out(h.trade === d.trade || h.trade.includes(d.trade[0]) ? 'same' : 'bad', h.ts, h.ts + h.trade.length);
        if (!h.place && !h.word || !d.place && !d.word) return;
        const cross = (h.what === 'raised') !== (d.what === 'raised'); let ok = null;
        if (h.place && d.place) ok = K.within(h.place, d.place) || K.within(d.place, h.place); else if (h.word && GENERIC.test(h.word)) return; else {
          const a = h.place ? K.names(h.place) : [h.word]; const b = d.place ? K.names(d.place).concat(d.word || []) : [d.word]; ok = a.some((x) => b.some((y) => x && y && (x.includes(y) || y.includes(x)))); if (!ok && (h.place || d.place) && !/[ァ-ヴー]{2,}/.test(h.word || '') && !h.place) return;
        }
        if (ok) out('same', h.s, h.e); else if (!cross) out('bad', h.s, h.e); else if (d.what === 'raised' && !f.owner$born) out('maybe', h.s, h.e);
      });
    },
  });

  // ───── 札のように付く言葉（役・仕事・学年・部活・血液型・種族） ─────
  const PEOPLEW = '娘|息子|少女|少年|女|男|青年|老人|老婆|若者|戦士|一族|末裔|血筋|子|女王|王子|姫|剣士|魔法使い|乙女|生き残り|出|血';
  /** 言葉 [s,e) が、だれに付いているか（「二年生の健太」「健太は二年生だ」「アイラはドワーフの娘だ」） */
  function labelOf(S, s, e, K) {
    const C = S.C; const i = chunkAt(C, s); let c = C[i]; let j = i; if (!c || c.ent && c.ce >= e) return null; const t = c.ce > e ? '' : S.str.slice(e, c.e); if (c.ce > e) return null;
    const P = (x) => x && x.ent && K.isPerson(x.ent);
    const n = C[i + 1];
    if (P(n) && !c.brk && /^(?:の|である|であった|だった|で|にして|)$/.test(c.t)) return { id: n.ent, how: 'adn', sure: 1 };
    if (P(n) && c.brk === '、' && !c.t) return { id: n.ent, how: 'adn', sure: 0.9 };
    if (n && !n.ent && !c.brk && /^(?:の|)$/.test(c.t) && new RegExp(`^(?:${PEOPLEW})$`).test(n.c)) { const q = C[i + 2]; if (P(q) && !n.brk && /^(?:の|)$/.test(n.t)) return { id: q.ent, how: 'adn', sure: 1 }; c = n; j = i + 1; }
    const role = /^(?:に(?:なっ|なり|なる|選ば|就|任じ|抜擢)|を(?:務め|つとめ|任さ|名乗)|として)/.test(c.t);
    if (!COPULA.test(c.t) && !/^(?:。|$)/.test(c.t) && !(c.t === '' && (c.brk || !c.next)) && !role) return null;
    for (let k = i - 1; k >= 0; k--) {
      const q = C[k]; if (q.brk === '。') break;
      if (S.dlg && J.ME.test(q.c) && (isSubj(q) || q.brk && !q.t)) { const pr = S.pron(q.c); return pr ? { id: pr, how: 'subj', sure: 0.8 } : null; }
      if (!isSubj(q)) continue;
      if (P(q)) return { id: q.ent, how: 'subj', sure: role ? 0.7 : 1, role };
      if (isPerson(q)) { const pr = (J.ME.test(q.c) || /^彼女?$/.test(q.c)) && S.pron(q.c); return pr ? { id: pr, how: 'subj', sure: 0.7 } : null; }
      if (q.ent) return null; if (/^(?:は|も)/.test(q.p)) return null;
    }
    return S.carry && K.isPerson(S.carry.id) && !role ? { id: S.carry.id, how: 'carry', sure: 0.5 } : null;
  }
  /** とりうる値が決まっている札。fam … 値を取り出す正規表現、fit(a, b) … 'same'|'bad'|'maybe'|'' */
  const labelFact = (kind, key, fam, val, fit) => ({
    kind, key: 'label:' + key, gate: new RegExp(fam.source),
    judge(S, f, K, out) {
      if (S.unreal || S.past) return;
      all(fam, S.str).forEach((m) => {
        const s = m.index; const e = s + m[0].length; if (RE_LIKE.test(S.str.slice(e)) || RE_NEGAFTER.test(S.str.slice(e))) return;
        const o = labelOf(S, s, e, K); if (!o || o.id !== f.owner) return; S.o = o; const r = (fit || ((a, b) => (a === b ? 'same' : 'bad')))(m, val, S); if (r) out(r === 'bad' && o.role ? 'maybe' : r, s, e);
      });
    },
  });
  const Z2H = (s) => String(s || '').replace(/[Ａ-Ｚａ-ｚ０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xFEE0));
  const RACES = '人間|ヒト|人族|エルフ|ハーフエルフ|ダークエルフ|ドワーフ|獣人|魔族|竜人|吸血鬼|ヴァンパイア|人魚|妖精|天使|悪魔|鬼|巨人族|巨人|小人族|小人|ゴブリン|オーク|オーガ|半妖|妖怪|精霊|ロボット|アンドロイド|人造人間|幽霊|ホビット|ノーム|狼男|人狼|竜';
  const OCC = [['学', '小学生|中学生|高校生|大学生|大学院生|浪人生|女子高生|男子高生'], ['働', '会社員|サラリーマン|公務員|銀行員|店員|教師|教諭|医者|医師|看護師|弁護士|警察官|刑事|消防士|エンジニア|プログラマー|作家|漫画家|画家|記者|編集者|料理人|美容師|大工|運転手|農家|漁師|探偵|社長|主婦|専業主婦'], ['無', '無職|ニート']];
  const RE_OCC = re(OCC.map((x) => x[1]).join('|')); const occClass = (w) => (OCC.find((x) => new RegExp(`^(?:${x[1]})$`).test(w)) || [''])[0];
  const RE_SUBJ = /(数学|算数|英語|国語|理科|社会|体育|音楽|美術|歴史|日本史|世界史|化学|物理|生物|地学|地理|古文|現代文|家庭科|情報|保健体育|剣術|魔法)(?:科)?(?:の)?(?:教師|教諭|先生|教員|担当)/g;
  const RE_POST = /(副)?(団長|隊長|部長|会長|社長|校長|班長|艦長|船長|組長|議長|委員長|村長|町長|市長|局長|課長|係長|店長|院長|学長|総長|族長|頭領|司令官|司令|参謀|将軍|元帥|大佐|少佐|中佐|大尉|中尉|少尉|伍長|軍曹)/g;
  const RE_GRADE = /([一二三四五六1-6１-６])年生/g; const RE_BLOOD = /(AB|ＡＢ|[AＡBＢOＯ])型/g;
  const RE_CLUB = /([一-龠ァ-ヴー]{1,8}部)(?![員長隊門屋分下品族署活室])/g;
  const RE_RANK = /([一二三四五六七八九]|上|中|下|特|准)(?:等|級)([一-龠]{1,4})/g;
  const clubFact = (val) => ({
    kind: '部活', key: 'club', gate: /部/,
    judge(S, f, K, out) {
      if (S.unreal || S.past) return;
      all(RE_CLUB, S.str).forEach((m) => {
        const s = m.index; const e = s + m[0].length; const C = S.C; const i = chunkAt(C, s); const c = C[i]; const aft = S.str.slice(e); let o = null; if (inEnt(S, s, e) && 0) return;
        const n = C[i + 1]; if (c.ce === e && n && n.ent && K.isPerson(n.ent) && /^(?:の|で|所属の|に所属する|)$/.test(c.t)) o = { id: n.ent, how: 'adn', sure: 1 }; else if (/^に(?:は)?(?:入っ|所属|いる|属し|籍を)|^の(?:部員|一員|エース|マネージャー|部長|キャプテン|主将)(?:だ|で|と|。|を|、)/.test(aft)) o = owner(S, i, people(K)); else o = c.ce === e ? labelOf(S, s, e, K) : null;
        if (!o || o.id !== f.owner) return; S.o = o; out(m[1].endsWith(val) || val.endsWith(m[1]) ? 'same' : 'bad', s, e);
      });
    },
  });
  const RIDE = [['自転車', '自転車|チャリ'], ['バス', 'バス'], ['電車', '電車|列車|地下鉄|汽車'], ['徒歩', '徒歩|歩いて|歩き'], ['車', '(?<![一-龠電馬列汽])車|自動車|タクシー'], ['バイク', 'バイク|原付'], ['馬車', '馬車|荷馬車|幌馬車'], ['馬', '馬(?![車小鹿])'], ['船', '船|舟|帆船|ボート'], ['飛行機', '飛行機|飛行船']];
  const ridesIn = (s) => RIDE.filter(([, w]) => new RegExp(w).test(s)).map(([k]) => k);
  const commuteFact = (by) => ({
    kind: '通う手段', key: 'commute', gate: /通|毎朝|毎日|いつも/,
    judge(S, f, K, out) {
      if (S.unreal || S.past || !/通(?:っ|う|い|学|勤)|毎朝[^。]*(?:学校|高校|会社|職場)|(?:学校|高校|会社|職場)[^。]*毎朝/.test(S.str)) return;
      RIDE.forEach(([k, w]) => all(re(`(?:${w})(?=で|に乗|を(?:使|こ|走)|通|、)`), S.str).forEach((m) => { if (!mine(S, m.index, f)) return; out(k === by ? 'same' : 'bad', m.index, m.index + m[0].length); }));
    },
  });

  // ───── 持ちもの ─────
  const RE_KEEP = /([^、。はがをにで]{1,8}?)(の形見|の遺品|が遺した|の遺した|が残した|からもらった|にもらった|から譲(?:られ|り受け)た|に譲られた|から受け継いだ|から贈られた|に贈られた|がくれた)(?:の)?([^、。はがをにで]{1,10})/g;
  const WEAPON = '剣|刀|槍|弓|斧|杖|盾|ナイフ|短剣|大剣|細剣|銃|鎌|槌|棍|鞭|矛|薙刀|短刀|木刀|ハンマー|弩'; const RE_WEAPON = new RegExp(`(?:${WEAPON})$`);
  const keeps = (S) => memo(S, 'keep', () => all(RE_KEEP, S.str).map((m) => ({ from: m[1].replace(/^.*の(?=[^の]+$)/, ''), how: /形見|遺|残した/.test(m[2]) ? '形見' : 'もらい物', head: m[3].replace(/^.*の/, ''), s: m.index, e: m.index + m[0].length, hs: m.index + m[0].length - m[3].length })));
  const keepFact = (d) => ({
    kind: '持ちもの', key: 'keep:' + d.head, gate: /形見|遺|もらった|譲|受け継|贈|くれた|残した/,
    judge(S, f, K, out) {
      if (S.unreal) return;
      keeps(S).forEach((h) => {
        if (!S.M.some((x) => x.entryId === f.owner) && !(S.carry && S.carry.id === f.owner)) return; const wp = RE_WEAPON.test(h.head) && RE_WEAPON.test(d.head); S.o = { id: f.owner, how: 'subj', sure: 1 };
        if (h.from === d.from && h.how === d.how) { if (sameHead(h.head, d.head)) out('same', h.s, h.e); else if (wp) out('bad', h.s, h.e); } else if (sameHead(h.head, d.head) && wp && h.from !== d.from) out('bad', h.s, h.e);
      });
    },
  });

  // ───── 出てこなくなったあと ─────
  const RE_GONE = /死|亡くな|亡き|倒れ|息を引き取|いない|いなく|いなか|いません|眠って|去っ|遺し|遺した|残した|残して|言っていた|言ったとおり|教えて(?:くれ|い)|よく|いつも|生きてい(?:た|れ)|生前|(?:だった|であった|かった|ものだ|ものだった|はずだ|らしい|という)(?:。|$)|墓|名を|なら(?:、|$|ば|き)|ような|ように|みたい|形見|葬|弔|冥福|語り継/;
  const exitFact = (until, reason) => ({
    kind: '退場', key: 'exit', gate: null,
    judge(S, f, K, out) {
      if (!(S.ch > until) || S.dlg || S.past || S.unreal || /あの日|当時|回想|思い出/.test(S.str) || S.flash) return;
      S.C.forEach((c, i) => {
        if (c.ent !== f.owner || !/^(?:は|が|も)/.test(c.p)) return; const rest = S.str.slice(c.ce); if (RE_GONE.test(rest) || !/[ぁ-ん]/.test(rest)) return;
        const v = S.C.slice(i).find((x) => x.kind === 'v' || x.x); if (!v) return; if (link(c.next || c) === 'rel' && 0) return; S.o = { id: f.owner, how: 'subj', sure: 1 }; out('bad', c.s, c.ce);
      });
    },
  });
