/*
 * 夢筆 — 照合（設定資料・年表・世界の決まりと、本文の食い違い）
 *  1. compile … 設定を「だれの・何が・どうである」に分けて覚える（事がら）
 *  2. check   … 本文を同じ読み方で読み、同じ相手・同じ事がらを比べる
 *               食い違い（warning）／確かめて（info）／合っている（覚えておく）
 *  3. 本文は書き換えない。機械では比べられない設定は、facts の how を 'ai' にして、画面に必ず出す
 */
(function (NS) {
  'use strict';
  const T = NS.Text; const J = NS.JaRead; const Con = NS.Consistency; const WR = NS.WorldRules;
  const { NUM, toNum, spanOf, chunk, link, owner, chunkAt, headsFrom, isPerson, isSubj, norm, sameHead, COPULA } = J;
  const NUMS = `(?:${NUM}|${Object.keys(J.TSU).join('|')})`;
  const re = (s, f) => new RegExp(s, f || 'g');
  const all = (r, s) => { r.lastIndex = 0; const out = []; let m; while ((m = r.exec(s)) !== null) { out.push(m); if (!m[0]) r.lastIndex++; } return out; };
  const esc = T.escapeRegExp;
  const str = (v) => (v == null ? '' : String(v)).trim();
  const near = (a, b, t) => a.lo * (1 - t) <= b.hi && b.lo * (1 - t) <= a.hi;

  // ───── 文の様子 ─────
  const RE_PAST = /かつて|昔|むかし|以前|当時|若い(?:頃|ころ)|若き日|若かった|幼い(?:頃|ころ|日)|幼かった|子ども(?:の|だった)(?:頃|ころ|時分)|子供(?:の|だった)(?:頃|ころ|時分)|(?:少年|少女|学生|新人|見習い)(?:時代|の頃|のころ|だった(?:頃|ころ))|(?:あの|その)(?:頃|ころ|日|時|とき|夜|朝|年)|生前|前世|往年|数年前|何年も前|[0-9０-９一二三四五六七八九十百]+年(?:も|ほど|以上|近く)?前|(?:だった|ていた|の)(?:頃|ころ)は|(?:頃|ころ)の/;
  const RE_UNREAL = /夢(?:の中|に|で|を見)|幻|まぼろし|もしも?|たとえ|仮に|かもしれな|(?:だっ|てい|になっ|あっ|え|け|せ|て|ね|べ|め|れ)たら|だったなら|であれば|ならば|(?<![一-龠])なら(?:[、ばな]|$)|(?<=[一-龠ァ-ヴ歳才])なら(?:、|$)|想像|思い描|妄想|絵本|芝居|演じ|扮し|変装|女装|男装|化け(?:て|た|る)|ふりを|なりすま|つもり|たい(?:と|。|$|な|ん)|てほし|ばいい|ばよ|はず(?:が|は|も)な|わけ(?:が|は|も)な|など(?:、)?(?:い|あ)(?:な|るはず|るもの|りはし)|おとぎ話|伝説では|噂では|ごっこ/;
  const RE_LIKE = /^[^、。]{0,6}?(?:のよう|みたい|のごと|に似|っぽ|に見え|に見間違|に見せ|並み|さながら|と見まが|と間違)/;
  const RE_NEGAFTER = /^(?:歳|才|色|人|つ|本|年)?(?:だけ|ばかり)?(?:では|じゃ|とは|でも)(?:な[いかくけ]|あり?ませ|あるま)/;

  /** ひとつの文（本文でも設定でも） */
  function sentence(s, base, ments, more) {
    return Object.assign({ str: s, base, M: ments, C: chunk(s, base, ments), carry: null, pron: () => null, $: {}, past: RE_PAST.test(s), unreal: RE_UNREAL.test(s) }, more || {});
  }
  const memo = (S, k, f) => (S.$[k] || (S.$[k] = f(S)));
  const inEnt = (S, s, e) => S.M.some((m) => m.start - S.base <= s && m.end - S.base >= e && (m.end - m.start) > (e - s));
  /** 位置 pos の言葉が「だれの・何の」ことか */
  function ownerOf(S, pos, opt) {
    const i = chunkAt(S.C, pos); const c = S.C[i];
    if (c && c.ent && pos >= c.ce && (!opt || !opt.types || opt.types(c.ent))) return { id: c.ent, how: 'pos', sure: 1, at: i };
    return owner(S, i, opt);
  }
  const mine = (S, pos, f, opt) => { const o = ownerOf(S, pos, Object.assign({ types: f.types }, opt)); return o && o.id === f.owner ? o : null; };

  // ───── 色 ─────
  const RE_COLOR = Con.RE_COLOR; const CW = Con.COLOR_WORDS;
  const COLOR_NO = /金属|金具|金貨|金額|金庫|金銭|金曜|お金|青年|青春|赤ん|赤子|紅茶|お茶|喫茶|抹茶|茶碗|茶屋|茶会|緑茶|白紙|白状|白昼|黒幕|灰皿|黄昏|赤の他人|白黒|銀貨|白髪(?:交|まじ|が増)|金物|借金|税金|料金|現金|銅|面白|明白|告白|空白|潔白|余白|自白|純金|青臭|緑地|目を白黒|白目|白い目で|色目|真っ赤な嘘|茶化|茶番|白々|灰に|灰と|灰が|灰を|顔が(?:真っ)?(?:青|赤|白)|顔を(?:真っ)?(?:青|赤|白)/;
  const RE_TINT = /夕日|夕陽|夕焼|朝日|朝焼|西日|月明かり|月光|月の光|灯りに|火に照|炎に照|照らされ|照り映え|染ま|染め|血に|泥|汚れ|光を(?:受|浴)|返り血|泣き?|涙|充血|寝不足|腫ら|かつら|カツラ|ウィッグ|カラコン|コンタクト|見間違/;
  function colors(S) {
    return memo(S, 'color', () => all(RE_COLOR, S.str).map((m) => {
      const s = m.index; const e = s + m[0].length; const C = S.C;
      if (COLOR_NO.test(S.str.slice(Math.max(0, s - 2), e + 3)) || inEnt(S, s, e)) return null;
      const rest = S.str.slice(e).replace(/^(?:色|いろ)/, ''); const i = chunkAt(C, s); const c = C[i];
      const inner = c.c.slice(e - (c.s)).replace(/^色/, '');
      const h = { g: CW[m[0]], w: m[0], s, e, i, heads: [], type: '' };
      if (inner && e <= c.ce) { h.type = 'comp'; h.heads = [inner].concat(headsFrom(C, i).map((x) => x.c || x.t)); h.direct = null; } else if (/^(?:い|の|な|き|み|っぽい|がかった|みを帯びた)/.test(rest) && link(c)) {
        h.type = 'adn'; const hs = headsFrom(C, i); h.heads = hs.map((x) => x.c || x.t.replace(/[はがのをにで].*$/, '')); h.direct = hs[0] ? hs[0].ent : null; h.first = hs[0];
      } else if (/^(?:く|に|の?ように)/.test(rest)) h.type = 'adv';
      else if (/^(?:い|かった|だ|で|と|、|。|の。|$|かっ|み)/.test(rest)) h.type = 'pred';
      else return null;
      if (h.type === 'pred') {
        // 「髪は黒い」「瞳は、夜のような漆黒だった」
        for (let k = i - 1; k >= 0; k--) { const x = C[k]; if (isSubj(x)) { if (/^(?:は|が|も)/.test(x.p)) { h.heads = [x.c]; h.direct = x.ent; } break; } }
      }
      return h;
    }).filter(Boolean));
  }
  const colorFit = (a, b) => Con.colorsFit(a, b);

  // ───── 左右 ─────
  const PART = '目|瞳|眼|頬|ほお|ほほ|耳|腕|手首|手|指|足首|足|脚|肩|肘|ひじ|膝|ひざ|眉|こめかみ|胸|脇腹|腰|太もも|腿|掌|角|翼|牙|前足|後ろ足|首筋|額|尻|すね|脛|ふくらはぎ|くるぶし|もも';
  const RE_SIDE = re(`(左右|両|左|右)(?:の|側の|がわの)?(${PART})(?!り|段|前|元|先|間|側|すり|紙|柄|配)`);
  const FEAT = '傷跡|傷痕|古傷|傷|眼帯|義手|義足|義眼|耳飾り|ピアス|イヤリング|痣|あざ|ほくろ|刺青|入れ墨|タトゥー|紋章|紋様|文様|やけど|火傷|手術の跡|手術痕|縫い跡|包帯|腕輪|指輪|薬指|小指|親指|人差し指|中指|鉤爪|かぎ爪';
  const RE_FEAT = re(FEAT);
  const LACK = /(?:が|は|を|も)?(?:ない|無い|失|欠|なくし|動かな|見えな|不自由|きかな|切り落と|潰)/;
  function sides(S) { return memo(S, 'side', () => all(RE_SIDE, S.str).map((m) => ({ side: m[1] === '左右' ? '両' : m[1], part: norm(m[2]), s: m.index, e: m.index + m[0].length })).filter((h) => !inEnt(S, h.s, h.e) || 1)); }
  /** 左右のついた特徴（左の頬の傷・右目の眼帯・右手の薬指がない） */
  function sideFeats(S) {
    return memo(S, 'sidef', () => {
      const sd = sides(S); if (!sd.length) return [];
      const out = [];
      all(RE_FEAT, S.str).forEach((m) => {
        const s = m.index; const e = s + m[0].length;
        const lack = LACK.exec(S.str.slice(e, e + 8)); const finger = /指$/.test(m[0]) && m[0] !== '義指';
        if (finger && !(lack && lack.index === 0)) return;
        // いちばん近い「左の頬」など。あいだに、ほかの文の切れ目がないこと
        let best = null; sd.forEach((h) => { const gap = h.e <= s ? s - h.e : h.s >= e ? h.s - e : 0; const mid = h.e <= s ? S.str.slice(h.e, s) : S.str.slice(e, h.s); if (gap <= 16 && !/。/.test(mid) && (!best || gap < best.gap)) best = { h, gap }; });
        if (best) out.push({ feat: finger ? '欠け:' + m[0] : norm(m[0]), word: m[0], side: best.h.side, part: best.h.part, s: Math.min(best.h.s, s), e: Math.max(best.h.e, e), ss: best.h.s, se: best.h.e, fs: s, fe: e });
      });
      sd.forEach((h) => { const l = LACK.exec(S.str.slice(h.e, h.e + 7)); if (l && l.index === 0 && !/^(?:を|も)/.test(l[0]) && !out.some((x) => x.ss === h.s)) out.push({ feat: '欠け', word: '', side: h.side, part: h.part, s: h.s, e: h.e, ss: h.s, se: h.e, fs: h.s, fe: h.e }); });
      return out;
    });
  }

  // ───── 数（数え方つき） ─────
  const CTR = '人|名|席|軒|隻|台|冊|階建て|階建|階|層|部屋|室|部隊|隊|組|段|棟|校|柱|体|杯|着|足|輪|房|株|粒|片|通|門|基|本|枚|頭|匹|羽|つ|個|ヶ所|か所|カ所|箇所|回|度(?!目)|種類|種|国|都市|町|村|島|山|属性|曲|行|文字|言語|家族|世帯|戸';
  const RE_COUNT = re(`(?<![第${'0-9０-９〇零一二三四五六七八九十百千万億'}])(数|何|約|およそ|総勢|わずか|たった|全部で|全)?(${NUM})(${CTR})(?!目|前|月|曜|間|番|歳|力|並|言|組み|ずつ)|(ひとつ|ふたつ|みっつ|よっつ|いつつ|むっつ|ななつ|やっつ|ここのつ|ひとり|ふたり)(?!で|に)`);
  const TOTAL = /全部で|総勢|総数|あわせて|合わせて|合計|全校|全員|人口|定員|全体|しか(?:な|い)|だけだ|だけの(?:小さな)?(?:国|町|村|街)|からなる|から成|に分か|を数え|を擁|を抱え|構成|ほどの(?:小さな|大きな)?(?:国|町|村|街|集落|学校|店)|人が(?:暮ら|住)|人の(?:人|民|住人)?が(?:暮ら|住)|が暮らす|が住む|建て|きり|の設定/;
  function counts(S) {
    return memo(S, 'count', () => all(RE_COUNT, S.str).map((m) => {
      const word = m[4] || ''; const s = m.index + (m[1] ? m[1].length : 0); const e = m.index + m[0].length;
      if (inEnt(S, s, e)) return null;
      const n = word ? toNum(word) : toNum(m[2]); if (!Number.isFinite(n)) return null;
      const ctr = word ? (/り$/.test(word) ? '人' : 'つ') : m[3].replace('名', '人').replace('階建て', '階建').replace(/^[ヶカ箇]所$/, 'か所').replace('匹', '頭').replace('部隊', '隊').replace('個', 'つ').replace('羽', '頭');
      if (m[1] === '数' || m[1] === '何') return null;
      const C = S.C; const i = chunkAt(C, s); const after = S.str.slice(e);
      if (/^(?:の[一二三四五六七八九十]|分の|に[一二三四五六七八九十]+[人つ本])/.test(after)) return null;
      const hs = headsFrom(C, i); const v = Object.assign({ n, ctr, s, e, i, w: S.str.slice(s, e) }, spanOf(n, m[1] || '', after.replace(/^も(?=の|い|あ)/, '')));
      // 数がかかる言葉（四つの門・三本の銀の鍵）と、前にある言葉（門が四つ・部員は二十三人・生徒六百人）
      v.after = hs.map((x) => x.c || x.t); v.direct = hs[0] ? hs[0].ent : null; v.headEnts = hs.map((x) => x.ent);
      const c = C[i]; const pre = S.str.slice(c.s, s).replace(/[0-9０-９〇零一二三四五六七八九十百千万億数約全]+$/, '');
      v.before = pre || null; v.beforeAt = i;
      if (!pre) for (let k = i - 1; k >= 0 && k >= i - 3; k--) { const x = C[k]; if (x.brk === '。') break; if (x.kind === 'n' && !x.x && (/^(?:は|が|も|を|だけで|には|にも)?$/.test(x.p) || /^(?:は|が|も|を)/.test(x.p))) { v.before = x.c; v.beforeEnt = x.ent; v.beforeAt = k; v.beforeP = x.p; break; } if (x.kind === 'v' || x.x) break; }
      v.total = TOTAL.test(S.str) || /^(?:だ|で(?:ある|、|あ)|です|。|$|ある。|あ(?:る|った)。|いる。|しか)/.test(after) || (m[1] === '全部で' || m[1] === '総勢' || m[1] === '全' || m[1] === 'わずか' || m[1] === 'たった');
      v.nth = /^(?:目)/.test(after);
      return v;
    }).filter(Boolean));
  }

  // ───── 長さ・期間・日付 ─────
  const LEN = { キロメートル: 1000, キロ: 1000, km: 1000, ｋｍ: 1000, センチメートル: 0.01, センチ: 0.01, cm: 0.01, ｃｍ: 0.01, ミリ: 0.001, メートル: 1, ｍ: 1, m: 1, 尺: 0.303, 寸: 0.0303, 丈: 3.03, フィート: 0.3048, インチ: 0.0254, マイル: 1609 };
  function lengths(S, K) {
    return memo(S, 'len', () => all(K.reLen, S.str).map((m) => {
      const s = m.index; const e = s + m[0].length; const n = toNum(m[1]); if (!Number.isFinite(n)) return null;
      let k = K.len[m[2]]; let v = n * k; const more = new RegExp('^(' + NUM + ')(センチ|cm|ｃｍ)?').exec(S.str.slice(e)); let e2 = e;
      if (/^(?:メートル|m|ｍ)$/.test(m[2]) && more) { const q = toNum(more[1]); if (q > 0 && q < 100) { v += q / 100; e2 += more[0].length; } }
      const sp = spanOf(v, S.str.slice(Math.max(0, s - 4), s), S.str.slice(e2)); return Object.assign({ v, s, e: e2, w: S.str.slice(s, e2), unit: m[2] }, sp);
    }).filter(Boolean));
  }
  const DAY = { 秒: 1 / 86400, 分: 1 / 1440, 時間: 1 / 24, 刻: 1 / 12, 日: 1, 日間: 1, 晩: 1, 昼夜: 1, 泊: 1, 週間: 7, 週: 7, 月: 30.4, か月: 30.4, ヶ月: 30.4, カ月: 30.4, ヵ月: 30.4, 箇月: 30.4, 月間: 30.4, 年: 365, 年間: 365, 世紀: 36500 };
  const RE_SPAN = re(`(?<![第0-9０-９〇零一二三四五六七八九十百千万])(数|約|およそ|丸|まる)?(?:(${NUM})(秒|分(?!の|け|か)|時間|刻|日間|昼夜|晩|泊|週間|週(?!間)|か月|ヶ月|カ月|ヵ月|箇月|年間|年|世紀|日)|(半)(日|年|月|世紀|刻|時間)|(ひと|ふた|み)(月|晩))(?!生|代|号|曜|目|付|中行|末|始|度|寄り)`);
  function spans(S) {
    return memo(S, 'span', () => all(RE_SPAN, S.str).map((m) => {
      const s = m.index; const e = s + m[0].length; let n; let u;
      if (m[4]) { n = 0.5; u = m[5]; } else if (m[6]) { n = { ひと: 1, ふた: 2, み: 3 }[m[6]]; u = m[7]; } else { n = toNum(m[2]); u = m[3]; }
      if (!Number.isFinite(n) || inEnt(S, s, e)) return null;
      if (u === '日' && /月$/.test(S.str.slice(0, s)) && !m[4]) return null; // 「八月十日」
      if (u === '年' && n > 1500) return null;
      const three = /^[、]?(?:三晩)/.test(S.str.slice(e)) && n === 3; const e2 = three ? e + S.str.slice(e).indexOf('三晩') + 2 : e;
      const after = S.str.slice(e2); const base = n * DAY[u];
      const sp = m[1] === '数' ? { lo: 2 * DAY[u] * n, hi: 9 * DAY[u] * n, about: true } : spanOf(base, m[1] ? '約' : '', after);
      return Object.assign({ d: base, n, u, s, e: e2, w: S.str.slice(s, e2), after }, sp, m[1] === '数' ? {} : {});
    }).filter(Boolean));
  }
  const NAMED_DAY = { 元日: [1, 1], 元旦: [1, 1], 節分: [2, 3], バレンタイン: [2, 14], ひな祭り: [3, 3], 雛祭り: [3, 3], 桃の節句: [3, 3], エイプリルフール: [4, 1], こどもの日: [5, 5], 端午の節句: [5, 5], 七夕: [7, 7], ハロウィン: [10, 31], 文化の日: [11, 3], クリスマスイブ: [12, 24], クリスマスイヴ: [12, 24], クリスマス: [12, 25], 大晦日: [12, 31], 大みそか: [12, 31] };
  const RE_NAMED = re(`(${Object.keys(NAMED_DAY).sort((a, b) => b.length - a.length).join('|')})(の(?:次の日|翌日|前の日|前日))?`);
  const SEASON = { 春: [3, 5], 夏: [6, 8], 秋: [9, 11], 冬: [12, 2] };
  /** 日付（年・月・日・季節）。cal … { months: 月の名前 } */
  function dates(S, K) {
    return memo(S, 'date', () => {
      const out = []; const used = [];
      const put = (o) => { if (!used.some(([a, b]) => o.s < b && o.e > a)) { used.push([o.s, o.e]); out.push(o); } };
      const mn = K.months.length ? '|' + K.months.map(esc).sort((a, b) => b.length - a.length).join('|') : '';
      all(re(`(?:([一-龠ァ-ヴー]{0,5}?)(${NUM}|元)年(?!前|後|間|生|ぶり|目|たっ|経|も|を|が|の(?:あいだ|間)|あまり|以上|近く|にわた|に(?:及|な)|近)(?:の|、)?\\s*)?(?:(?:(${NUM})月(?!間|後|前|も)${mn.replace(/^\|/, '|(?:')}${mn ? ')' : ''})(?:の|、)?(?:(${NUM})日(?!間|後|前|目|で|も|を|が過))?|([春夏秋冬])(?![一-龠]))?`), S.str).forEach((m) => {
        if (!m[0]) return; const s0 = m.index; let y = null; let era = '';
        if (m[2]) { y = m[2] === '元' ? 1 : toNum(m[2]); era = m[1] || ''; }
        const body = m[0].slice(m[2] ? m[0].indexOf('年') + 1 : 0); let mo = null; let d = m[4] ? toNum(m[4]) : null;
        if (m[3]) mo = toNum(m[3]); else { const k = K.months.findIndex((x) => body.includes(x)); if (k >= 0) mo = k + 1; }
        if (y == null && mo == null && !m[5]) return; if (mo != null && (mo < 1 || mo > Math.max(12, K.months.length))) return;
        put({ y, era, m: mo, d, sea: m[5] || null, s: s0, e: s0 + m[0].replace(/(?:の|、)$/, '').length, w: m[0].replace(/(?:の|、)$/, '') });
      });
      all(RE_NAMED, S.str).forEach((m) => { let [mo, d] = NAMED_DAY[m[1]]; if (/次の日|翌日/.test(m[2] || '')) d++; if (/前/.test(m[2] || '')) d--; put({ y: null, era: '', m: mo, d, s: m.index, e: m.index + m[0].length, w: m[0], named: true }); });
      return out;
    });
  }

  // ───── 事がら（設定から読み取ったこと） ─────
  // f … { id, kind, key, owner（登録の ID。世界の決まりは ''）, types, name, label, src, gate, judge(S, f, K, out) }
  // out(level, s, e, note) … level は 'same'（合っている）・'bad'（食い違い）・'maybe'（確かめて）
  const MALE = '男|少年|男の子|青年|息子|兄|弟|父|父親|夫|王子|紳士|男児|男性|国王|おじさん|伯父|叔父|祖父|婿|小僧|坊や|若旦那|巨漢|大男';
  const FEMALE = '女|少女|女の子|娘|姉|妹|母|母親|妻|王女|姫|女王|淑女|婦人|女性|女児|老婆|乙女|令嬢|おばさん|伯母|叔母|祖母|嫁|お嬢さん|女騎士|女剣士|女戦士|魔女|巫女|尼|看護婦';
  const HAIR = /髪|毛$|^毛|ヘア|ボブ|三つ編み|おさげ|ポニーテール|ツインテール|おかっぱ|ショート|ロング/;

  /** 年齢 */
  function ages(S) {
    return memo(S, 'age', () => {
      const out = []; const s0 = S.str; const used = [];
      const put = (lo, hi, s, e, x) => { if (inEnt(S, s, e) || used.some(([a, b]) => s < b && e > a)) return; used.push([s, e]); const aft = s0.slice(e); const bef = s0.slice(Math.max(0, s - 12), s);
        out.push(Object.assign({ lo, hi, s, e, w: s0.slice(s, e), i: chunkAt(S.C, s),
          rel: /^(?:も|ほど|ばかり|くらい)?(?:年上|年下|年長|年少|上|下|差|違|離れ|若|分|若返)/.test(aft) || /(?:より|と)$/.test(bef) && /^(?:ほど)?(?:上|下)/.test(aft),
          at: /^(?:だった|になる|になった|になったばかり)?(?:の)?(?:とき|時(?!間)|頃|ころ|年|春|夏|秋|冬|夜|朝|誕生日の|折|若さ)/.test(aft) && !/^(?:に|を)なる/.test(aft) || /^で(?!は|も|す|あ|し|、|。|$|な)/.test(aft) || /^(?:から|まで|に(?:は|して|なる前|なるまで|満たないうち))/.test(aft) || /^の若さで/.test(aft),
          cond: /^(?:だ|に)?(?:なら|だったら|になったら|になるころ|になる頃|になるまで|になれば|になっても|までに)/.test(aft), like: RE_LIKE.test(aft) || /まるで/.test(s0.slice(0, s)) && /の?(?:よう|みたい|ごと)/.test(aft), neg: RE_NEGAFTER.test(aft),
          low: /^(?:に|にも)(?:なら|なって(?:い)?な|満た|届か)/.test(aft), next: /今年(?:で|の)|来年|もうすぐ|まもなく|間もなく|じき|あと/.test(s0.slice(0, s)) || /^(?:になろう|に手が届)/.test(aft), naru: /^に(?:なる|なった|なって|なり)/.test(aft) }, x || {})); };
      all(re(`(${NUM})(歳|才|さい)(代)?(?!児|馬|月)`), s0).forEach((m) => { const n = toNum(m[1]); const e = m.index + m[0].length; const p = spanOf(n, s0.slice(Math.max(0, m.index - 3), m.index), s0.slice(e)); put(p.open || p.about ? p.lo : n, p.open || p.about ? p.hi : n, m.index, e, { about: p.about || p.open }); });
      all(re(`(${NUM})代(前半|半ば|なかば|後半)?(?![目わ理金々官役表々替])`), s0).forEach((m) => { const n = toNum(m[1]); if (n % 10 || n > 900) return; const q = m[2]; const lo = n + (q === '後半' ? 5 : /半ば|なかば/.test(q || '') ? 3 : 0); const hi = n + (q === '前半' ? 4 : /半ば|なかば/.test(q || '') ? 7 : 9); put(lo, hi, m.index, m.index + m[0].length); });
      all(re(`(${NUMS})(つ)?(?=に(?:なる|なった|なって|なり|もなる|もなら|もなって|も満|手が届)|の(?:とき|時|頃|ころ|子|少年|少女|娘|誕生日|春|夏|秋|冬|祝い)|を(?:とう|もう|すで|と)?[^、。]{0,3}?(?:過ぎ|すぎ|超え|越え|迎え|回っ|まわ|数え)|(?:過ぎ|すぎ|半ば|なかば|前後|がらみ|そこそこ)(?:の|で|だ|に|、|と)|だ(?:よ|ぜ|。|、|と|けど|が|$)|です|よ。|よ$|、)`), s0).forEach((m) => {
        const w = m[1]; const n = toNum(w); const s = m.index; const e = s + m[0].length; if (!(n >= 1 && n <= 400) || /[第0-9０-９〇零一二三四五六七八九十百千約年月日時分]$/.test(s0.slice(0, s))) return;
        if ((m[2] || /つ$/.test(w)) && n > 10) return; if (!m[2] && !/つ$|はたち|とお/.test(w) && n < 11) return; if (/^(?:人|本|枚)/.test(s0.slice(e))) return;
        const bare = /^(?:だ|です|よ|、)/.test(s0.slice(e)); if (bare && !(S.dlg && s0.slice(0, s).replace(/^[^ぁ-ん一-龠]*/, '').length <= 6)) return;
        if (/^、/.test(s0.slice(e))) return;
        const q = /^(?:半ば|なかば)/.test(s0.slice(e)); const p = spanOf(n, '', s0.slice(e)); put(q ? n + 3 : p.open ? p.lo : n, q ? n + 7 : p.open ? p.hi : n, s, e, { about: p.about || p.open, bare: true });
      });
      all(re(`(?:齢|よわい|御年|当年とって)(${NUM})|(${NUM})年(?:あまり|余り|以上|近く|もの歳月|もの時)?(?:を|も|ほど)?(?:生き|の(?:人生|生涯|時を生き|歳月を生き))`), s0).forEach((m) => { const n = toNum(m[1] || m[2]); put(n * 0.85, /あまり|余り|以上/.test(m[0]) ? n * 1.5 : n * 1.15, m.index, m.index + m[0].length, { about: true }); });
      Object.entries({ 還暦: [60, 61], 古希: [70, 70], 喜寿: [77, 77], 傘寿: [80, 80], 米寿: [88, 88], 卒寿: [90, 90], 白寿: [99, 99], 三十路: [30, 39], 四十路: [40, 49], 五十路: [50, 59], 不惑: [40, 40] }).forEach(([w, [lo, hi]]) => { const k = s0.indexOf(w); if (k >= 0) put(lo, hi, k, k + w.length, { at: false }); });
      return out;
    });
  }
  const ageFact = (set) => ({
    kind: '年齢', key: 'age', set, gate: /[歳才代つ路]|さい|に(?:も?な|手)|を(?:.{0,3})(?:過|す|超|越|迎|回)|半ば|だよ|です|還暦|古希|喜寿|傘寿|米寿|卒寿|白寿|はたち|生き|年上|年下/,
    judge(S, f, K, out) {
      ages(S).forEach((h) => {
        if (h.rel || h.at || h.cond || h.like || h.neg || S.past || S.unreal) return;
        const asked = S.dlg && h.bare && !mine(S, h.s, f) && S.speaker === f.owner && (S.asked || /^[^一-龠]*$/.test(S.str.slice(0, h.s))); // 「いくつだっけ」「十九だよ」
        if (!asked && !mine(S, h.s, f)) return;
        let { lo, hi } = h; if (h.low) lo = 0; if (h.next || h.naru) lo -= 1; if (/もうすぐ|まもなく|間もなく|じき|手が届/.test(S.str)) { lo -= 3; } if (/来年/.test(S.str)) { hi -= 1; }
        out(lo <= set.max && hi >= set.min ? 'same' : 'bad', h.s, h.e);
      });
    },
  });
  /** 二人の年の差・双子（両方の年齢が決まっているとき） */
  const relAgeFact = () => ({
    kind: '年の差', key: 'relage', gate: /年上|年下|年長|年少|同い年|双子|つ[上下]|歳[上下]/,
    judge(S, f, K, out) {
      const age = (id) => K.age[id];
      const pair = (x, y, sign, n, s, e) => { const a = age(x); const b = age(y); if (!a || !b || x === y) return; const lo = a.min - b.max; const hi = a.max - b.min; const ok = n == null ? (sign > 0 ? hi > 0 : sign < 0 ? lo < 0 : lo <= 0 && hi >= 0) : hi >= sign * n - 1 && lo <= sign * n + 1 && (sign > 0 ? hi > 0 : lo < 0); out(ok ? 'same' : 'bad', s, e, `設定では、${K.name(x)}は${ageText(a)}、${K.name(y)}は${ageText(b)}です`); };
      const people = S.M.filter((m) => m.entryId && K.isPerson(m.entryId));
      all(re(`(${NUMS})?(?:つ|歳|才)?(?:ほど|も)?(年上|年下|年長|年少|(?<=[つ歳才])[上下](?=の|で|だ|に|、|。)|同い年)`), S.str).forEach((m) => {
        const s = m.index; const e = s + m[0].length; const n = m[1] ? toNum(m[1]) : null; const sign = /上|長/.test(m[2]) ? 1 : /下|少/.test(m[2]) ? -1 : 0;
        if (S.unreal || RE_NEGAFTER.test(S.str.slice(e))) return;
        // 「セレナはリオより三つ年上」「リオの一つ年下」「四つ下の妹ミーナを、リオは…」
        const before = people.filter((p) => p.end - S.base <= s); const after = people.filter((p) => p.start - S.base >= e);
        const base = before.filter((p) => /^(?:よりも?|の|と|とは)/.test(S.str.slice(Con.afterName(S.str, p.end - S.base).end))).pop();
        const sub = before.filter((p) => /^(?:は|が|も)/.test(S.str.slice(Con.afterName(S.str, p.end - S.base).end)))[0];
        const adn = after.find((p) => p.start - S.base - e <= 6 && !/[、。はがを]/.test(S.str.slice(e, p.start - S.base)));
        if (adn) { const other = sub || people.find((p) => p.entryId !== adn.entryId && /^(?:は|が|も|には)/.test(S.str.slice(Con.afterName(S.str, p.end - S.base).end))) || base; if (other) pair(adn.entryId, other.entryId, sign, sign ? n : null, s, e); } else if (sub && base && base !== sub) pair(sub.entryId, base.entryId, sign, sign ? n : null, s, e);
      });
      const tw = /双子/.exec(S.str); if (tw && !S.unreal && !RE_NEGAFTER.test(S.str.slice(tw.index + 2)) && !RE_LIKE.test(S.str.slice(tw.index + 2))) { const q = people.filter((p) => p.end - S.base <= tw.index); const ids = [...new Set(q.map((p) => p.entryId))]; if (ids.length === 2) pair(ids[0], ids[1], 0, null, tw.index, tw.index + 2); }
    },
  });
  const ageText = (a) => (a.min === a.max ? a.min + '歳' : `${a.min}〜${a.max}歳`);

  /** 誕生日 */
  const birthFact = (d) => ({
    kind: '誕生日', key: 'birthday', gate: /誕生日|生まれ|バースデー/,
    judge(S, f, K, out) {
      const b = /誕生日|バースデー/.exec(S.str); const q = /([春夏秋冬])生まれ/.exec(S.str);
      if (q && d.m && mine(S, q.index, f)) { const sm = SEASON[q[1]]; const ok = sm[0] <= sm[1] ? d.m >= sm[0] - 1 && d.m <= sm[1] + 1 : d.m >= sm[0] - 1 || d.m <= sm[1] + 1; if (K.months.length === 12 && K.isek) return; out(ok ? 'same' : 'bad', q.index, q.index + q[0].length); }
      if (!b || S.unreal) return; const o = mine(S, b.index, f); if (!o) return;
      dates(S, K).forEach((x) => { if (!x.m) return; if (/^(?:に|から|まで)?[^、。]{0,4}(?:過ぎ|前|あと|後)/.test(S.str.slice(x.e))) return; out(x.m === d.m && (!x.d || !d.d || x.d === d.d) ? 'same' : 'bad', x.s, x.e); });
    },
  });

  /** 身長・背の高さ・体つき */
  const TALL = /背が高|背の高|長身|のっぽ|大柄|大男|巨漢|上背がある|上背のある/g; const SHORT = /背が低|背の低|背は低|小柄|小男|ちび(?!っ|ち)|背が小さ|背の小さ|小さな体/g;
  const heightFact = (v, tall) => ({
    kind: '身長', key: 'height', gate: /背|身長|身の丈|長身|大柄|小柄|大男|小男|巨漢|センチ|cm|ｃｍ|メートル|のっぽ|ちび/,
    judge(S, f, K, out) {
      if (S.unreal) return;
      const cmp = (s) => /より(?:も)?[^、。]{0,12}$/.test(S.str.slice(0, s)) || /分だけ$|分も$/.test(S.str.slice(0, s));
      if (v) lengths(S, K).forEach((h) => {
        const aft = S.str.slice(h.e); if (/^(?:も|ほど|ばかり|だけ|くらい)?(?:先|離|後|前|上[^背]|下|伸|縮|背が伸|跳|飛|進|近づ|高く|低く|四方|の(?:距離|高さ|ところ|棒|塀))/.test(aft) || h.v < 0.5 || h.v > 4) return;
        const key = /身長|背丈|上背|背は|背が|身の丈|長身|体躯|背の高さ/.test(S.str); const o = mine(S, h.s, f); if (!o || !(key || (o.how === 'adn' || o.how === 'rel') || /^の(?:大男|小男|巨漢|体|長身|男|女|少)/.test(aft))) return;
        if (/体(?:が|を|は)/.test(aft.slice(0, 14)) && !key && o.how === 'pos') return;
        const lo = h.about || h.open ? h.lo : h.v - 0.012; const hi = h.about || h.open ? Math.min(h.hi, h.v + 0.12) : h.v + 0.012; const lo2 = h.about || h.open ? Math.max(h.lo, h.v - 0.06) : lo;
        out(lo2 <= v + 0.011 && hi >= v - 0.011 ? 'same' : 'bad', h.s, h.e);
      });
      if (v && !/センチ|cm|ｃｍ|メートル/.test(S.str)) all(re(`(?:身長|背丈|上背)(?:は|が|も)?、?(?:約|およそ)?(${NUM})(?![人本枚歳年])`), S.str).forEach((m) => { const n = toNum(m[1]); const s = m.index + m[0].length - m[1].length; if (n < 100 || n > 230 || !mine(S, m.index, f)) return; out(Math.abs(n / 100 - v) <= 0.06 ? 'same' : 'bad', s, s + m[1].length); });
      if (tall) [[TALL, 1], [SHORT, -1]].forEach(([r, sg]) => all(r, S.str).forEach((m) => { const e = m.index + m[0].length; if (cmp(m.index) || RE_NEGAFTER.test(S.str.slice(e).replace(/^[いく]/, '')) || /^くな/.test(S.str.slice(e)) || RE_LIKE.test(S.str.slice(e)) || S.past || !mine(S, m.index, f)) return; if (sg !== tall && /仲間の中|騎士の中|としては|わりに|割に|だが、?声/.test(S.str) && tall === 0) return; out(sg === tall ? 'same' : 'bad', m.index, e); }));
    },
  });
  const BUILD = [['細', '細身|痩せ型|痩身|華奢|ほっそり|やせ(?:た|て|っぽ|ぎす)|痩せ(?:た|て|っぽ|ぎす)|すらりと|ひょろ'], ['太', '太った|太って|太め|肥え|肥満|恰幅|でっぷり|小太り|ずんぐり|丸々と|ぽっちゃり'], ['筋', '筋肉質|筋骨|がっしり|屈強|たくましい体|鍛え上げ']];
  const buildFact = (g) => ({
    kind: '体つき', key: 'build', gate: /細身|痩|やせ|華奢|ほっそり|すらり|ひょろ|太|肥|恰幅|でっぷり|ずんぐり|丸々|ぽっちゃり|筋|がっしり|屈強|たくましい/,
    judge(S, f, K, out) {
      if (S.unreal || S.past) return;
      BUILD.forEach(([k, w]) => all(re(w), S.str).forEach((m) => { const e = m.index + m[0].length; if (RE_LIKE.test(S.str.slice(e)) || /^(?:木|柱|腕|枝|声|道|川|綱|首|月|剣|猫|犬|馬)/.test(S.str.slice(e)) || !mine(S, m.index, f)) return; if (k === g) out('same', m.index, e); else if (k !== '筋' && g !== '筋') out('bad', m.index, e); }));
    },
  });

  /** 性別 */
  const RE_GEN = re(`(${FEMALE.split('|').concat(MALE.split('|')).sort((a, b) => b.length - a.length).join('|')})`);
  const genderFact = (g) => ({
    kind: '性別', key: 'gender', gate: new RegExp(`${MALE}|${FEMALE}|女だてら|男勝り|紅一点`),
    judge(S, f, K, out) {
      const w = /女だてら|男勝り|紅一点/.exec(S.str); if (w && mine(S, w.index, f)) out(g === '女' ? 'same' : 'bad', w.index, w.index + w[0].length);
      if (S.unreal) return;
      all(RE_GEN, S.str).forEach((m) => {
        const s = m.index; const e = s + m[0].length; const C = S.C; const i = chunkAt(C, s); const c = C[i]; if (inEnt(S, s, e) || e < c.ce || c.ent) return; // 「女王」の中の「女」など、語の途中は見ない
        const isF = new RegExp(`^(?:${FEMALE})$`).test(m[0]); const aft = S.str.slice(e);
        if (RE_LIKE.test(aft) || RE_NEGAFTER.test(aft) || /^(?:たち|達|ら(?=[はがをにのと])|物|手|装|役|らし|扱い|が|を|に(?!は|し|な)|も|と(?!い))/.test(aft)) return;
        const l = link(c); let o = null; const n = C[i + 1];
        // 「少女のリオ」「少女リオ」：名前がすぐ続く。「リオは…少女だ」：言い切り
        if (n && n.ent && (l === 'g' || l === 'の' || (c.brk === '、' && !c.t))) o = n.ent; else if (n && n.ent && l === 'rel') o = null;
        else if (COPULA.test(aft) || /^(?:。|、|$)/.test(aft)) {
          // 「リオの妹だ」は妹のこと。「商家の跡取り息子だ」「活発な少女だ」は主語のこと
          for (let k = i - 1; k >= 0; k--) { const x = C[k]; if (x.brk === '。') break; if (isSubj(x)) { o = x.ent || (J.ME.test(x.c) || /^彼女?$/.test(x.c) ? S.pron(x.c) : null); break; } if (isPerson(x) && isSubj(x)) break; }
          if (!o && S.carry && !C.slice(0, i).some((x) => isSubj(x) && !/^(?:声|顔|姿|正体)$/.test(x.c)) && /^(?:だ|である|だった|であった)/.test(aft)) o = S.carry.id;
        }
        if (o !== f.owner) return;
        out((isF ? '女' : '男') === g ? 'same' : 'bad', s, e);
      });
    },
  });

  /** 髪の長さ・髪形（0 坊主 〜 4 長い） */
  const HAIRLEN = [[0, '坊主頭?|スキンヘッド|禿げ|禿頭|はげ頭|丸刈り|剃り上げ'], [1, '短髪|ショートヘア|ショートカット|(?:黒|金|銀|白|茶|赤|栗色|灰色)のショート|短い[^、。はがをに]{0,5}髪|髪(?:は|が|を)[^、。]{0,3}短|短く刈|短く切|刈り上げ|角刈り|刈り込んだ[^、。はがをに]{0,3}髪|短く[^、。]{0,5}髪'],
    [2, 'ボブ|おかっぱ|肩まで(?:の|ある|届く|伸)|肩に(?:届|かか)|肩口で|顎まで|あごまで|肩の上で'], [3, 'セミロング|肩を過ぎ|肩より長|胸まで(?:の|ある|届)|肩甲骨'], [4, '長髪|ロングヘア|(?:色|黒|金|銀|白|茶|赤)のロング|長い[^、。はがをに前]{0,5}髪|髪(?:は|が)[^、。]{0,3}長|腰まで|腰に届|背中まで|背中に届|背中に流|足首まで|膝まで伸']];
  const TIED = /束ね|結わえ|結い|結っ|三つ編み|ポニーテール|ツインテール|お団子|編ん|編み上げ/;
  function hairs(S) {
    return memo(S, 'hair', () => { const out = []; if (!/髪|ヘア|ショート|ロング|ボブ|おかっぱ|坊主|刈り|禿|スキンヘッド|三つ編み|テール|頭/.test(S.str)) return out;
      HAIRLEN.forEach(([n, w]) => all(re(w), S.str).forEach((m) => { const s = m.index; const e = s + m[0].length; if (/前髪|鼻毛|眉|まつ毛/.test(m[0]) || !/髪|ヘア|刈|ショート|ロング|ボブ|おかっぱ|坊主|禿|はげ|スキン/.test(m[0]) && !/髪|三つ編み|ヘア/.test(S.str)) return; if (n >= 2 && /^(?:肩|腰|背中|胸|膝|足首|顎|あご)/.test(m[0]) && !/髪/.test(S.str.slice(Math.max(0, s - 14), e + 14))) return; if (inEnt(S, s, e)) return; out.push({ n, s, e }); }));
      const t = TIED.exec(S.str); if (t && /髪|三つ編み|テール|お団子/.test(S.str.slice(Math.max(0, t.index - 14), t.index + 8))) out.push({ n: 2.5, tied: true, s: t.index, e: t.index + t[0].length });
      return out; });
  }
  const hairFact = (n) => ({
    kind: '髪の長さ', key: 'hairlen', gate: /髪|ヘア|ショート|ロング|ボブ|おかっぱ|坊主|刈り|禿|スキンヘッド|三つ編み|テール/,
    judge(S, f, K, out) {
      if (S.unreal || S.past || /ウィッグ|かつら|カツラ|切っ(?:た|て)|伸ばし|伸びた|伸びて/.test(S.str)) return;
      hairs(S).forEach((h) => {
        let o = mine(S, h.s, f); if (!o && h.tied) { const k = S.str.search(/髪/); if (k >= 0) o = mine(S, k, f); } if (!o) return;
        if (h.tied) { if (n <= 1) out('maybe', h.s, h.e); return; } const d = Math.abs(h.n - n);
        out(d < 1 ? 'same' : d >= 2 || (n === 1 && h.n >= 2) || (n >= 3 && h.n <= 2 && d > 1) ? 'bad' : 'maybe', h.s, h.e);
      });
    },
  });

  /** 色（髪・目・耳飾り・鱗・制服・そのもの など） */
  const colorFact = (g, head, self, parent) => ({
    kind: '色', key: 'color:' + (self ? 'self' : norm(head)), gate: RE_COLOR1,
    judge(S, f, K, out) {
      if (S.unreal) return;
      const hair = !self && HAIR.test(head) && K.isPerson(f.owner); const eye = norm(head) === '目'; const skin = norm(head) === '肌';
      colors(S).forEach((h) => {
        if (h.type === 'adv' || !h.heads.length) return; const h0 = h.heads[0]; const aft = S.str.slice(h.e);
        if (/^(?:色)?(?:く(?:は)?な|では|じゃ)/.test(aft)) return;
        let ok = false;
        if (self) ok = h.direct === f.owner || (h.heads.some((x) => x && K.selfWords[f.owner] && K.selfWords[f.owner].has(x)) && !!mine(S, h.s, f)); else if (hair) ok = HAIR.test(h0) && !/前髪|眉|まつ/.test(h0); else ok = sameHead(h0, head) && (!parent || h.heads.length < 2 || h.heads.some((x) => sameHead(x, parent)) || !/^(?:縁|柄|紐|石|飾り|布)$/.test(norm(head)));
        if (!ok) return; if (!self && !mine(S, h.s, f)) return;
        if (RE_TINT.test(S.str) && !(hair && h.type === 'comp')) return; if (eye && h.g.has('赤') && /泣|涙|充血|寝不足|腫/.test(S.str)) return;
        if (hair && /白髪(?:交|まじ)|白いもの/.test(S.str)) return;
        const last = h.type === 'pred' ? h.e : (h.first ? h.first.ce : S.C[h.i].ce);
        out(colorFit(h.g, g) ? 'same' : 'bad', h.s, Math.max(h.e, last), skin ? '' : '');
      });
    },
  });
  const RE_COLOR1 = new RegExp(RE_COLOR.source);

  /** 左右のついた特徴 */
  const ARM = /^(?:腕|手|手首|肘|指|掌|肩)$/; const LEG = /^(?:足|膝|足首|太もも|腿|もも|すね|脛|くるぶし)$/;
  const partFit = (a, b) => a === b || (ARM.test(a) && ARM.test(b)) || (LEG.test(a) && LEG.test(b)) || !a || !b;
  const sideFact = (h) => ({
    kind: '左右', key: 'side:' + h.feat, gate: /左|右|両/,
    judge(S, f, K, out) {
      if (S.unreal) return;
      sideFeats(S).forEach((x) => {
        if (x.feat !== h.feat && !(x.feat === '欠け' && /^欠け/.test(h.feat)) || x.side === '両') return; if (/新しい|でき(?:た|て)|負っ|切られ|殴られ|斬られ|刺され|つけられ|噛まれ|撃たれ|すりむ|すり傷/.test(S.str)) return;
        if (!mine(S, x.fs, f) && !mine(S, x.ss, f)) return; const o1 = ownerOf(S, x.ss, { types: f.types }); if (o1 && o1.other) return;
        if (x.side === h.side && partFit(x.part, h.part)) out('same', x.ss, x.se); else if (partFit(x.part, h.part)) out('bad', x.ss, x.se);
      });
      // 眼帯・義眼で片方の目しか見えない人の「両目」
      if (/眼帯|義眼|欠け/.test(h.feat) && h.part === '目') sides(S).forEach((x) => { if (x.side === '両' && x.part === '目' && mine(S, x.s, f)) out('bad', x.s, x.e); });
      if (/^欠け:/.test(h.feat)) sides(S).forEach((x) => { const w = h.feat.slice(3); if (x.side === h.side && partFit(x.part, h.part) && new RegExp('^(?:の)?' + w).test(S.str.slice(x.e)) && !LACK.test(S.str.slice(x.e, x.e + 10)) && mine(S, x.s, f)) out('bad', x.s, x.e + w.length + 1); });
    },
  });
  const handFact = (side) => ({
    kind: '利き手', key: 'hand', gate: /利き/,
    judge(S, f, K, out) {
      if (S.unreal) return;
      all(/(左|右|両)利き|利き(?:手|腕)(?:の|は|である|が)?、?(左|右)/g, S.str).forEach((m) => { if (RE_NEGAFTER.test(S.str.slice(m.index + m[0].length)) || !mine(S, m.index, f)) return; const g = m[1] || m[2]; out(g === side ? 'same' : 'bad', m.index, m.index + m[0].length); });
    },
  });

  /** 数（門は四つ・部員は二十三人・三本の鍵・四本の腕） */
  const POP = /^(?:人口|住民|住人|人びと|人々|村人|町民|市民|国民|人員|兵力|総勢|人|人数)$/;
  const countFact = (c, head, self) => ({
    kind: '数', key: `num:${c.ctr}:${self ? 'self' : norm(head)}`, gate: new RegExp(`${NUMS}`),
    judge(S, f, K, out) {
      if (S.unreal) return;
      const pop = c.ctr === '人' && POP.test(head);
      if (pop) all(re(`人口(?:は|が|も)?、?(?:約|およそ|わずか|たった)?(${NUM})(?!人)`), S.str).forEach((m) => { const s = m.index + m[0].length - m[1].length; if (!mine(S, m.index, f)) return; const n = toNum(m[1]); const p = spanOf(n, '', S.str.slice(s + m[1].length)); out(near(p, c, 0.12) ? 'same' : 'bad', s, s + m[1].length); });
      counts(S).forEach((x) => {
        if (x.ctr !== c.ctr && !(/^(?:階|階建)$/.test(x.ctr) && c.ctr === '階建') && !(/^(?:隊|組|つ)$/.test(x.ctr) && c.ctr === 'つ' && x.after.concat(x.before).some((w) => w && sameHead(w, head)))) return;
        if (/残り|もう(?:一|片)|片方|それぞれ|ずつ|うち/.test(S.str.slice(Math.max(0, x.s - 8), x.e + 3))) return;
        let hit = false; let whole = x.total;
        const words = x.after.concat(x.before).filter(Boolean);
        if (pop) {
          const h0 = x.after[0]; hit = words.some((w) => POP.test(w)) || !x.after.length || (/^(?:小|大|静|貧|豊|寂|さび)/.test(h0 || '') || new RegExp(`^(?:${KINDW.place})$`).test(h0 || '')) || x.direct === f.owner;
          if (x.direct === f.owner) whole = true; if (/^(?:人|人々|住民|住人|国民|市民|村人)$/.test(h0 || '') && !/暮ら|住|いる|抱え|擁/.test(S.str)) whole = false;
          if (/^(?:兵|兵士|騎士|客|男|女|子|盗賊|敵|隊|選手|生徒|老人)/.test(h0 || '') || (x.before && !POP.test(x.before) && /(?:人|兵|士|客|生|員|者)$/.test(x.before) && !words.some((w) => w && sameHead(w, head)))) return;
        } else if (self) hit = x.direct === f.owner || x.beforeEnt === f.owner || (x.headEnts || []).includes(f.owner) || words.some((w) => K.selfWords[f.owner] && K.selfWords[f.owner].has(w)) || (!x.after.length && !x.before);
        else if (/^(?:席|階建|層)$/.test(c.ctr)) hit = !x.after.length || words.some((w) => sameHead(w, head)) || !words.some((w) => /(?:宿|店|客|家|塔|ビル|マンション)$/.test(w)) || x.direct === f.owner;
        else hit = words.some((w) => w && sameHead(w, head));
        if (!hit) return;
        if (!(self && x.direct === f.owner) && !mine(S, x.s, f)) return;
        const lo = x.lo; const hi = x.hi;
        if (c.ctr === '階建' && x.ctr === '階') { if (x.n > c.n && !/地下/.test(S.str.slice(Math.max(0, x.s - 3), x.s))) out('bad', x.s, x.e); return; }
        if (near({ lo, hi }, c, 0.001)) { out('same', x.s, x.e); return; }
        if (whole || lo > c.hi * 1.001) { out('bad', x.s, x.e); return; }
        // 「王都の三つの門は、日没とともに閉じられる」「ケイは二本の腕で…」：全部のことかもしれない
        const hc = S.C[Math.min(x.i + (x.after.length || 0), S.C.length - 1)]; if (x.after.length && /^(?:は|が)/.test(hc.p) && !/目$/.test(x.w)) out('maybe', x.s, x.e); else if (x.after.length && /^で/.test(hc.p) && /^(?:腕|足|脚|目|翼|角|尾|頭|手)$/.test(norm(head))) out('maybe', x.s, x.e);
      });
    },
  });

  // ───── 性質（反対の言葉の組） ─────
  const TRAITS = [
    ['口数', '無口|寡黙|口数が少な|口数の少な|口が重い|物静か', 'おしゃべり|饒舌|多弁|口数が多|口数の多|よくしゃべ|よく喋|話し好き|話好き|話し込'],
    ['人見知り', '人見知り(?!しな)|内気|引っ込み思案|恥ずかしがり', '社交的|人懐っこ|人なつっこ|誰とでも(?:すぐに?|気軽に)?、?(?:打ち解け|仲良く|話)|すぐに打ち解け|物怖じしな|物おじしな|人見知りしな'],
    ['度胸', '怖がり|臆病|小心|弱虫', '怖いもの知らず|豪胆|勇敢|肝が据わ|度胸が(?:あ|い)|恐れを知らな|怖いものなどな|怖いものはな'],
    ['冷静', '冷静|沈着', '短気|すぐに?(?:怒り|かっと|カッと|頭に血)|激情|気が短|気の短|かっとなりやす|激しやす'],
    ['気性', '温厚|おだやか(?:な(?:人|性|男|女|先生)|で)|穏やか(?:な(?:人|性|男|女|先生)|で)|おとなし|大人し|気のいい|人を襲わな', '短気|怒りっぽ|気性が荒|気性の荒|気の荒|凶暴|狂暴|どう猛|獰猛|意地(?:が|の)悪|冷酷|残忍|残酷|冷血|襲いかか|人を襲う'],
    ['几帳面', '几帳面|きれい好き|綺麗好き|潔癖', '大ざっぱ|大雑把|ずぼら|だらしな|がさつ'],
    ['真面目', '(?<!不)真面目|まじめ|勤勉|律儀|働き者', '不真面目|怠け者|怠惰|ぐうたら'],
    ['正直', '正直|嘘をつかな|嘘がつけな|うそをつかな', '嘘つき|うそつき|平気で(?:嘘|うそ)|嘘ばかり|ほら吹き|嘘をつくのが(?:う|上|得)'],
    ['朝', '朝に強|早起きが得意|早起きは得意|早起きを欠かさ', '早起きが苦手|早起きは苦手|朝に弱|朝が弱|寝坊|朝寝坊'],
    ['暮らし向き', '裕福|金持ち|大富豪|富豪|資産家', '貧し|貧乏|貧困|一文無し'],
    ['明るさ', '陽気|快活|ほがらか|朗らか|明るい性格', '陰気|根暗|陰鬱|暗い性格'],
    ['手先', '(?<!不)器用', '不器用|ぶきっちょ'],
    ['勝ち負け', '負けず嫌い', '負けても平気|勝ち負けに(?:こだわら|興味|無頓着)'],
    ['慎重', '慎重|用心深', '無鉄砲|向こう見ず|軽率|考えなし'],
    ['頭', '利口|聡明|頭がい|頭のい|賢い', '愚か|頭が悪|頭の悪|間抜け'],
    ['考え方', '楽天的|楽観的|前向き', '悲観的|心配性|後ろ向き|くよくよ'],
    ['声の高さ', '声が低|声の低|低い声', '甲高い声|声が高|声の高|高い声'],
    ['力', '力持ち|怪力|腕力が強|力が強', '非力|力がな|腕力がな|力の弱'],
    ['体の強さ', '丈夫な体|体が丈夫|病気(?:一つ|ひとつ)し|健康そのもの', '病弱|体が弱|体の弱|病気がち'],
    ['方向', '方向音痴|道に迷いやす|すぐ(?:に)?道に迷', '道に迷ったことがな|方向感覚が(?:よ|い|優)'],
    ['足の速さ', '足が速|足の速|俊足|駆け足が得意', '足が遅|足の遅|鈍足'],
    ['字', '字がきれい|達筆|字がうま|字が上手', '字が汚|字の汚|悪筆|字が下手'],
    ['歌', '歌がうま|歌が上手|歌が得意|歌のうま|美しい歌声', '音痴|歌が下手|歌が苦手'],
    ['料理', '料理がうま|料理が上手|料理が得意|料理上手|料理のうま', '料理が下手|料理が苦手|料理ができな|料理のできな'],
    ['信心', '信心深|敬虔', '無神論|神を信じな|信心がな'],
    ['評判', '有名|名高い|名の知れた', '無名|誰にも知られ'],
    ['学', '博識|物知り|学がある', '無学|学がな|読み書きができな'],
    ['目のよさ', '目がい|目がよ|視力がい|視力がよ|遠目がき', '目が悪|近眼|近視|視力が悪|目が見えな|盲目'],
    ['耳のよさ', '耳がい|耳がよ|耳ざと|地獄耳', '耳が遠|耳が聞こえな|耳が悪'],
    ['頑固', '頑固|意地っ張り|強情', '柔軟|素直'],
    ['けち', 'けち|ケチ|倹約|節約家', '浪費|気前がい|気前のい|金遣いが荒'],
    ['寒さ', '寒さに強|寒さに慣れ', '寒がり|寒さに弱'], ['暑さ', '暑さに強|暑さに慣れ', '暑がり|暑さに弱'],
  ];
  TRAITS.forEach((t) => { t.p = re(t[1]); t.n = re(t[2]); t.any = new RegExp(t[1] + '|' + t[2]); });
  const traitNeg = (S, e) => /^(?:い|く|の|な)?(?:では|じゃ|とは|くは|くも|く)?(?:な[いかくけ]|あり?ませ|言えな|いえな)/.test(S.str.slice(e, e + 9)) && !/な$/.test(S.str.slice(0, e));
  function traits(S) { return memo(S, 'trait', () => { const out = []; TRAITS.forEach((t) => { if (!t.any.test(S.str)) return; [[t.p, 1], [t.n, -1]].forEach(([r, v]) => all(r, S.str).forEach((m) => { const e = m.index + m[0].length; out.push({ ax: t[0], v: traitNeg(S, e) ? -v : v, s: m.index, e, w: m[0] }); })); }); return out; }); }
  const traitFact = (ax, v) => ({
    kind: '性質', key: 'trait:' + ax, gate: TRAITS.find((t) => t[0] === ax).any,
    judge(S, f, K, out) {
      if (S.unreal || S.past) return;
      traits(S).forEach((h) => { if (h.ax !== ax || RE_LIKE.test(S.str.slice(h.e)) || !mine(S, h.s, f)) return; out(h.v === v ? 'same' : 'bad', h.s, h.e); });
    },
  });

  // ───── できること・すること・好ききらい ─────
  const VERB = { 食: '食|喰|かぶり|かじ|齧|頬張|ほおば|平|噛', 飲: '飲|呑|あお|啜|すす|干|傾', 泳: '泳', 飛: '飛|舞|羽ば|滑空|飛翔', 話: '話|喋|しゃべ|操', 読: '読', 書: '書', 歩: '歩', 走: '走|駆', 歌: '歌|唄', 踊: '踊', 嘘: 'つ|吐|並|言', 襲: '襲|噛', 運: '運|送|飛|移', 使: '使|用|唱|発', 笑: '笑|微笑', 泣: '泣|涙', 眠: '眠|寝', 殺: '殺', 戦: '戦|闘', 見: '見', 聞: '聞', 信: '信', 乗: '乗|跨', 触: '触', 売: '売', 殴: '殴', 怒: '怒', 群: '群', 吐: '吐|噴', 登: '登', 潜: '潜', 言: '言|飛', 開: '開' };
  const VKEY = (c) => { const k = c.slice(-1); for (const v in VERB) if (VERB[v].split('|').includes(k) || VERB[v].split('|').includes(c)) return v; return c; };
  const sameVerb = (a, b) => a === b || (VERB[a] && VERB[a].split('|').some((w) => b === w || b.slice(-1) === w)) || (VERB[b] && VERB[b].split('|').some((w) => a === w || a.slice(-1) === w)) || (a.length > 1 && b.length > 1 && (a.endsWith(b) || b.endsWith(a)));
  /** 物の仲間（「酒」には葡萄酒も麦酒も入る） */
  const CLASS = {
    酒: '酒|ワイン|ビール|エール|ウイスキー|ウィスキー|ブランデー|ラム|シャンパン|カクテル|焼酎|ハイボール|杯|乾杯|盃|ジョッキ|酔', 肉: '肉|ステーキ|ベーコン|ハム|ソーセージ|焼き鳥|唐揚げ|鶏|牛|豚|羊|鹿|兎|猪|腸詰', 魚: '魚|鮭|鯖|鮪|寿司|刺身|鰻|鯛|鰯', 野菜: '野菜|サラダ|人参|にんじん|ピーマン|葱|玉葱|キャベツ|芋',
    甘: '甘い(?:もの|物|菓子|香り)|甘味|甘党|菓子|砂糖|蜂蜜|ケーキ|飴|チョコ|団子|饅頭|クッキー|プリン|パフェ|アイス|シロップ|ジャム|大福|羊羹|タルト', 辛: '辛い(?:もの|物|料理)|唐辛子|激辛|カレー|辛口|わさび|キムチ', 犬: '犬', 猫: '猫|ネコ', 馬: '馬', 虫: '虫|蜘蛛|百足|毛虫|ゴキブリ', 蛇: '蛇', 鳥: '鳥|鶏|鴉',
    高所: '高い(?:ところ|所|場所)|高所', 暗闇: '暗(?:いところ|い所|闇|がり)|闇|夜道', 雷: '雷', 水: '(?<![一-龠])水|海|川|泳', 血: '(?<![一-龠])血', 人混み: '人混み|人込み|雑踏', 生き物: '生き物|生物|動物|馬|人間|(?<![一-龠])人(?![一-龠])|兵|子ども|犬|猫|獣|仲間', 嘘: '嘘|うそ|偽り', 冗談: '冗談|軽口|ジョーク|ふざけ', 英語: '英語', 早起き: '早起き|朝起き', 人前: '人前|大勢の前|皆の前|みんなの前|舞台', 勉強: '勉強|学問', 剣: '剣|剣術|剣技', 弓: '弓', 料理: '料理', 裁縫: '裁縫|縫い物|針仕事|刺繍', 掃除: '掃除|片付け', 絵: '絵(?![一-龠])', 歌: '歌', 踊り: '踊り|ダンス', 数学: '数学|計算|算術', 読書: '読書|本を読', 運動: '運動|スポーツ', 草: '草|葉|若草|木の実|果実|果物|野菜|苔|芽|花', 獲物: '肉|羊|獲物|家畜|牛|鹿|兎|人を|人間|魚|鳥|鼠|虫|血', 煙草: '煙草|タバコ|たばこ|葉巻|パイプ',
  };
  const clsOf = (w) => { const out = []; for (const k in CLASS) { if (k === '獲物' || k === '草') continue; if (k === w || new RegExp(CLASS[k]).test(w)) out.push(k); } return out; };
  const objFit = (a, b) => { if (!a || !b) return false; if (sameHead(a, b)) return true; const x = clsOf(a); if (!x.length) return false; const key = x.find((k) => a === k || new RegExp(`^(?:${CLASS[k].split('|')[0]})`).test(a)) || x[0]; return new RegExp(CLASS[key]).test(b); };
  const NEG = /(?:[^ぁ-ん]|^|[ぁ-ん])(?:な[いかくけ](?!と)|ず(?:に|、|。|$|と)|ぬ(?:。|、|$|まま|者|の)|ませ[んぬ]|まい)/;
  const COND = /(?:[たっ]ら|[えけげせてねべめれ]ば|なら|ると、?(?:き|$)|う(?:と|か))(?:$|[^し])|たい|たく(?:て|な)|たが[るっら]|(?:よう|そう)と|べき|な(?:」|！|よ|$)|ろ(?:」|！|$)|なさい|ましょう|かもしれ|らしい|だろう|はず|つもり|って(?:も|は(?:いけ|なら|だめ))|ても(?:いい|よ)|てみたい|てほし/;
  /** 動きの言葉：{ v, neg, pot, past, objs, i } */
  function verbs(S) {
    return memo(S, 'verb', () => {
      const C = S.C; const out = [];
      for (let i = 0; i < C.length; i++) {
        const c = C[i]; let t = c.t; let v = c.c;
        if (c.kind !== 'v') { // 「冗談を言わない」ではなく「料理ができない」「嘘をつかない」のように、ひらがなの動きの言葉
          if (!(c.kind === 'n' && c.x)) continue; const x = c.x;
          const m = /^(?:ひと口も|一切|めったに|けっして|決して|ほとんど|まったく|全く|よく|いつも|ときどき)?(つ[かきくけこい]|でき|かじ|かぶり|すす|あお|しゃべ|ほおば|食|は(?:いた|く)|し(?:な|た|て)|する|さ(?:れ|せ))/.exec(x); if (!m) continue;
          v = /^つ/.test(m[1]) ? 'つ' : /^でき/.test(m[1]) ? 'でき' : /^(?:し|する|さ)/.test(m[1]) ? 'する' : m[1]; t = x; const o = { c: c.c, p: c.p, i, ent: c.ent };
          const more = []; for (let k = i - 1; k >= 0 && k > i - 5; k--) { const q = C[k]; if (q.kind === 'v' && !link(q)) break; if (q.brk === '。') break; if (q.kind === 'n') more.push({ c: q.c, p: q.p, i: k, ent: q.ent }); }
          out.push({ v, i, s: c.s, e: c.e, vs: c.ce, neg: NEG.test(t), pot: v === 'でき', past: /た(?:。|、|$|の|と)/.test(t), cond: COND.test(t), objs: [o].concat(more), t }); continue;
        }
        if (/^(?:い|く|き|しい|かった|ければ)$/.test(t) || !v) continue;
        // 「飲み干した」「飛び込み」のような続きは、最後の形で、した・しないを決める
        let j = i; while (C[j + 1] && !C[j].brk && C[j + 1].kind === 'v' && /(?:[いきぎしちにびみりえけげせてねべめれ])$/.test(C[j].t) && C[j].t.length <= 2) j++;
        const last = C[j].t + (C[j].brk ? '、' : ''); const objs = [];
        for (let k = i - 1; k >= 0 && k > i - 8; k--) { const q = C[k]; if (q.brk === '。') break; if (q.kind === 'v' && !link(q)) break; if (q.kind === 'n') objs.push({ c: q.c || q.t, p: q.p, i: k, ent: q.ent, w: S.str.slice(q.s, q.ce) }); }
        const whole = S.str.slice(c.s, C[j].e); const next = C[j + 1] && !C[j].brk ? S.str.slice(C[j].ce, C[j + 1].e) : last;
        out.push({ v, i, j, s: c.s, e: C[j].e, vs: c.s, neg: NEG.test(last) || /(?:こと|もの|はず|わけ|気)(?:は|が|も)?(?:な[いかくけ])/.test(next), pot: /^(?:[えけげせてねべめれ](?:る|な|た|ず|ま|て(?!い))|られ)/.test(t) || /ことができ|ことはでき/.test(next), past: /た(?:$|。|、|の|と|が)/.test(last), cond: COND.test(last) || /^(?:う|る)と(?:し|、)/.test(last), objs, t: last, whole });
        i = j;
      }
      return out;
    });
  }
  /** すること・できること（泳げない・肉を食べない・生き物は運べない・空を飛ぶ） */
  const doFact = (d) => ({
    kind: d.pot ? 'できること' : 'ふだんのこと', key: `do:${VKEY(d.v)}:${d.obj || ''}`, gate: null,
    judge(S, f, K, out) {
      if (S.unreal) return;
      verbs(S).forEach((h) => {
        if (!sameVerb(d.v, h.v) || h.cond) return;
        let hit = !d.obj; let bare = false; if (d.obj) { const o = h.objs.find((x) => objFit(d.obj, x.w || x.c)); if (o) hit = true; else if (/^(?:飲)$/.test(VKEY(d.v)) && !h.objs.some((x) => /^を/.test(x.p))) { hit = true; bare = true; } }
        if (!hit) return; const o = mine(S, h.vs, f) || (d.obj && /^(?:も|は|が|を)?$/.test('') && null); if (!o) return;
        if (d.neg && !h.neg) { if (S.past && d.pot) return; const slip = /(?:ふり|まね|真似|練習|ようと|ようとし|そうに|はずが|ものか)/.test(S.str); out(slip ? 'maybe' : bare ? 'maybe' : 'bad', h.s, h.e); } else if (d.neg && h.neg) out('same', h.s, h.e); else if (!d.neg && h.neg) { if (h.past || S.past || /もう|今は|いまは|まだ|今日|今夜|傷|怪我|けが|疲れ|折れ|なくな|ここで|から|ので|人前|一日|ばかり|だけ/.test(S.str)) return; out(d.pot || h.pot || /一滴|一切|決して|けっして|まったく|全く|めったに/.test(S.str) ? 'bad' : 'maybe', h.s, h.e); } else if (!d.neg && !h.neg) out('same', h.s, h.e);
      });
      if (d.neg && d.pot) likes(S).forEach((h) => { if (h.pol > 0 && h.obj && (h.obj.includes(d.v.slice(-1)) || (d.obj && objFit(d.obj, h.obj))) && mine(S, h.s, f)) out('bad', h.os, h.e); });
    },
  });
  const RE_LIKES = /(大好き|大好物|好物|(?<![物恰格])好き|目がな|得意|夢中|好んで|好む)|(大の苦手|苦手|大嫌い|嫌い|嫌って|嫌う|だめ|ダメ|怖い|怖が|恐い|アレルギー|受けつけな|受け付けな|見るのも嫌|下手)/g;
  function likes(S) {
    return memo(S, 'like', () => all(RE_LIKES, S.str).map((m) => {
      const s = m.index; const e = s + m[0].length; const C = S.C; const i = chunkAt(C, s); const c = C[i]; const pol = m[1] ? 1 : -1;
      if (/^負けず/.test(S.str.slice(Math.max(0, s - 3), s)) || /負けず$/.test(S.str.slice(0, s))) return null;
      let obj = ''; let os = s; const head = S.str.slice(c.s, s).replace(/(?:が|は|も|の|を|に|、|大の?)+$/, '');
      if (c.s < s && head && !c.ent) { obj = head; os = c.s; }
      if (!obj) for (let k = i - 1; k >= 0 && k >= i - 6; k--) { const x = C[k]; if (x.brk === '。') break; if ((x.kind === 'n' && !x.ent && /^(?:が|は|も|の|を|に|には|、|$)/.test(x.p)) || (x.kind === 'v' && /(?:の|こと)(?:が|は|も)$/.test(x.t))) { let z = k; while (z > 0 && link(C[z - 1]) && !C[z - 1].ent) z--; if (C[z].ent) z++; obj = S.str.slice(C[z].s, C[k].ce) || x.c; if (x.kind === 'v') obj = S.str.slice(C[Math.max(0, z)].s, C[k].e).replace(/(?:の|こと)(?:が|は|も)$/, ''); os = C[z].s; break; } if (x.ent && /^(?:は|が|も)/.test(x.p)) break; }
      const aft = S.str.slice(e); const neg = /^(?:な)?(?:では|じゃ|くは)な|^(?:に|では)な[いか]|^ではあり/.test(aft) || (/嫌/.test(m[0]) && /^(?:いで|)はな/.test(aft));
      return { pol: neg ? -pol : pol, obj, s, e, os, w: m[0] };
    }).filter((x) => x && x.obj));
  }
  const likeFact = (obj, pol) => ({
    kind: '好ききらい', key: 'like:' + (clsOf(obj)[0] || obj), gate: null,
    judge(S, f, K, out) {
      if (S.unreal || S.past) return;
      likes(S).forEach((h) => { if (!objFit(obj, h.obj)) return; const o = mine(S, h.s, f); if (!o) return; out(h.pol === pol ? 'same' : 'bad', h.os, h.e); });
      const c = clsOf(obj)[0]; if (!c) return; const r = new RegExp(CLASS[c]);
      verbs(S).forEach((h) => {
        const o = h.objs.find((x) => r.test(x.w || x.c)); if (!o || h.cond) return;
        if (pol < 0) { if (h.neg) return; if (/^(?:犬|猫|馬|蛇|虫|鳥)$/.test(c) && /抱|撫|頬|飼|駆け寄/.test(S.str.slice(h.s, h.e) + h.v)) { if (mine(S, h.vs, f)) out('maybe', S.C[o.i].s, h.e); } else if (/^(?:甘|辛|酒|魚|野菜|肉)$/.test(c) && /食|頬張|平|飲|かぶり/.test(h.v) && /おいし|美味|うまそう|夢中|次々|ぺろり|平らげ|おかわり|目を細め|幸せそう/.test(S.str)) { if (mine(S, h.vs, f)) out('maybe', S.C[o.i].s, h.e); } } else if (h.neg && !h.past && /食|飲/.test(h.v) && /一切|一滴|決して|けっして|まったく|全く|絶対/.test(S.str) && mine(S, h.vs, f)) out('bad', S.C[o.i].s, h.e);
      });
    },
  });
