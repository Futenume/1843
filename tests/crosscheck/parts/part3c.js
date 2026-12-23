
  // ───── 年表 ─────
  const ACT = {
    生: '生まれ(?!変|つき|持)|誕生(?!日)|産声', 死: '死[ぬんにな]|亡くな|亡くし|息を引き取|息絶え|命を落と|逝[っくき]|殺され|帰らぬ人|戦死|病死|死去|討たれ|最期を', 会: '出会|知り合|出逢|初めて会|巡り会|めぐり会', 始: '始ま|始め|開戦|勃発|幕を開け|開始', 終: '終わ|終結|終戦|幕を閉じ|決着|終え', 建: '建国|建てられ|築かれ|創立|設立|開校|結成|創設|創業|開業|開店|できた', 滅: '滅び|滅亡|崩壊|滅ん|陥落|滅ぼ',
    勝: '勝[っちつ]|勝利|優勝|打ち破|倒[しすせ]|討[ちっつ]|撃破|制し(?!た?服)', 負: '敗[れ北]|負け|敗退|惜敗', 入: '入学|入団|入社|入部|入隊|入っ|加わ|仲間にな', 出: '卒業|退学|退団|辞め|去[っりる]|出て行|旅立|出発|発[っつ]', 転校: '転校|引っ越し?て?|越してき|移り住', 帰: '帰[っりる]|戻[っりる]|帰還|帰郷|帰国', 召: '召喚|呼び出され|転移|飛ばされ', 着: '着任|赴任|配属|就任|即位|到着|着い', 埋: '埋ま|埋も|うずも|飲み込|呑み込', 燃: '燃え|焼け|大火|火事|炎上|焼失|火災|焼きつく|焼き尽く|焼き払', 結: '結婚|結ばれ|婚礼|祝言|嫁[いぐ]|式を挙げ', 別: '別れ|離婚|離れ離れ', 見: '見つか|見つけ|発見', 現: '現れ|姿を見せ|姿を現', 襲: '襲[っいうわ]|襲来|攻め|侵攻|侵略', 消: '消え|失踪|行方不明|いなくな', 封: '封印|封じ',
  };
  const ACTRE = {}; Object.keys(ACT).forEach((k) => { ACTRE[k] = new RegExp(ACT[k]); }); const OPPO = { 勝: '負', 負: '勝' };
  const HAPPEN = /起き|起こ|あっ|来[たるて]|発生|襲[っいう]|訪れ|勃発|開かれ|行われ|見舞/;
  const EVGEN = /^(?:日|年|月|時|朝|夜|昼|事|者|人|中|前|後|次|初|最後|最初|秋|春|夏|冬|王国|国|世界|村|町|街|都|時代|当日|戦い|こと|一|二|三|話)$/;
  const YEARLY = /祭|大会|式$|試合|誕生日|運動会|修学旅行|合宿|試験|テスト|クリスマス|正月|花見|収穫|市$|コンクール|発表会|休み|記念日|総会/;
  const TIMEU = { 日: 1, 日間: 1, 晩: 1, 週間: 7, 週: 7, 年: 365, 年間: 365 };
  /** 年表の出来事を読む（時期・言葉・人・場所） */
  function events(p, K) {
    const out = []; const last = {}; const rows = p.timelineRows || []; const YD = K.yearDays; const MD = K.monthDays;
    (p.timeline || []).forEach((it, i) => {
      if (!it || !str(it.title)) return; const row = Math.max(0, rows.findIndex((r) => r && r.id === it.row)); const pace = rows[row] && rows[row].pace ? 'p' + row : ''; const w = WR.parseWhen(it.when, K.months); const s = str(it.when).replace(/[\s　]+/g, ''); let time = null; const prev = last[row];
      const rel = new RegExp(`^(?:その|それから|あれから|同じ年の|それより)?(?:の)?(?:(${NUM}|数|半)(日|週間|か月|ヶ月|カ月|ヵ月|年)(?:後|あと|のち)|(翌日|翌朝|次の日|翌週|翌月|翌年|次の年|同じ日|同日|直後|その夜))`).exec(s);
      if (w && !/[年月日](?:後|前)/.test(s)) { const sea = /([春夏秋冬])(?![一-龠])/.exec(s); const word = !/\d\s*月|[一二三四五六七八九十]月/.test(s) && sea && !K.months.some((x) => s.includes(x)); time = { t: w.y * YD + (w.m ? (w.m - 1) * MD : 0) + (w.d ? w.d - 1 : 0), w: w.d ? 1 : w.m ? (word ? 3 * MD : MD) : YD, y: w.y, m: w.m, d: w.d, era: w.era, sea: word ? sea[1] : null }; } else if (rel && prev) {
        const u = rel[2]; const n = rel[1] === '数' ? 4 : rel[1] === '半' ? 0.5 : toNum(rel[1]); const day = rel[3] ? { 翌日: 1, 翌朝: 1, 次の日: 1, 翌週: 7, 翌月: MD, 翌年: YD, 次の年: YD }[rel[3]] || 0 : n * (u === '日' ? 1 : u === '週間' ? 7 : u === '年' ? YD : MD);
        const t = prev.t + day; time = { t, w: Math.max(prev.w, 1), after: day, base: prev.i, y: Math.floor(t / YD), m: prev.m ? Math.floor((t % YD) / MD) + 1 : 0, d: 0, era: prev.era, rough: true };
      }
      if (time) { time.i = i; last[row] = time; } const S = sentence(str(it.title), 0, Con.findMentions(str(it.title), K.index)); const ents = []; let nouns = []; let act = null; let actWord = '';
      S.C.forEach((c) => { if (c.ent) { if (!ents.includes(c.ent)) ents.push(c.ent); } else if (c.c && c.kind === 'n' && !EVGEN.test(c.c)) nouns.push(c.c); }); const tail = S.C.slice(-3).map((c) => S.str.slice(c.s, c.e)).join(''); const lastC = S.C[S.C.length - 1];
      for (const k in ACT) { const m = ACTRE[k].exec(tail); if (m && !(k === '燃' && /大火|火事|火災/.test(m[0])) && !(lastC && lastC.kind === 'n' && !lastC.x && !lastC.t && !new RegExp(`^(?:${ACT[k]})$`).test(lastC.c))) { act = k; actWord = m[0]; } } nouns = nouns.filter((n) => !(act && ACTRE[act].test(n)));
      const d = new RegExp(`(${NUM})(日間|日|週間|か月|ヶ月|カ月|年間|年)(?:も|ほど|に)?(?:わた|燃え|続|かか|の?あいだ|間)`).exec(str(it.desc)); const dur = d ? toNum(d[1]) * (/^日/.test(d[2]) ? 1 : d[2] === '週間' ? 7 : /^年/.test(d[2]) ? YD : MD) : null;
      out.push({ i, title: str(it.title), when: str(it.when), time, row, lane: (time ? time.era : '') + '|' + pace, ents, nouns, act, actWord, place: it.place && K.byId[it.place] ? it.place : null, dur, durText: d ? d[0].replace(/(?:わた|燃え|続|かか|の?あいだ|間)$/, '') : '', now: !!it.now, yearly: YEARLY.test(str(it.title)), desc: str(it.desc) });
    });
    return out;
  }
  /** 文が、どの出来事のことを言っているか：[{ ev, s, e, act（動きの言葉の位置）, opp, p（出来事の名前のうしろの助詞）}] */
  function evHits(S, K) {
    return memo(S, 'ev', () => {
      let out = []; const has = (id) => S.M.some((m) => m.entryId === id) || (S.prons && S.prons.includes(id)); const living = (id) => /^(?:character|creature)$/.test(K.type(id));
      K.events.forEach((ev) => {
        const pos = []; let hit = 0; let uniq = false; ev.nouns.forEach((n) => { const p = S.str.indexOf(n); if (p >= 0) { hit++; pos.push([p, p + n.length]); if (K.evNoun[n] === 1) uniq = true; } }); const eh = ev.ents.filter(has); let act = null; let opp = null;
        if (ev.act) { all(re(ACT[ev.act]), S.str).forEach((m) => { const c = S.C[chunkAt(S.C, m.index)]; if (!act) act = [m.index, Math.max(m.index + m[0].length, c && /^[^はがのをにでと、]*$/.test(c.t.slice(0, 3)) ? Math.min(c.e, m.index + 6) : 0)]; }); if (OPPO[ev.act]) { const m = ACTRE[OPPO[ev.act]].exec(S.str); if (m) opp = [m.index, m.index + m[0].length]; } }
        let ok = false; const people = ev.ents.filter(living);
        if (!ev.act) ok = ev.nouns.length ? (hit === ev.nouns.length && (ev.nouns.length > 1 || uniq || K.evOnly[ev.nouns[0]] === ev.i)) || uniq : ev.ents.length > 0 && eh.length === ev.ents.length && ev.ents.length > 1; else if (ev.nouns.length) ok = hit > 0 && (act ? hit === ev.nouns.length || uniq || people.length > 0 && eh.length === ev.ents.length : uniq && hit === ev.nouns.length || opp && hit === ev.nouns.length) && (!people.length || eh.length > 0 || uniq);
        else if (ev.ents.length) { ok = !!act && eh.length === ev.ents.length; if (ok && people.length === 1 && ev.act !== '襲') { const o = ownerOf(S, act[0], { types: living }); ok = !!o && o.id === people[0]; } else if (!ok && act && K.evAct[ev.act] === 1 && /^(?:召|転校|着)$/.test(ev.act) && !S.M.some((m) => m.entryId && K.isPerson(m.entryId) && !ev.ents.includes(m.entryId))) ok = true; }
        if (!ok) return; if (act) pos.push(act); if (!pos.length) S.M.forEach((m) => { if (ev.ents.includes(m.entryId)) pos.push([m.start - S.base, m.end - S.base]); }); const s = Math.min(...pos.map((x) => x[0])); const e = Math.max(...pos.map((x) => x[1])); const np = pos.filter((x) => x !== act).sort((a, b) => b[1] - a[1])[0]; const nc = np ? S.C[chunkAt(S.C, np[0])] : null;
        out.push({ ev, s, e, act, opp, uniq, p: nc && !act ? nc.t : '', nc, full: hit === ev.nouns.length && eh.length === ev.ents.length, score: hit * 2 + eh.length + (act ? 3 : 0) - (ev.nouns.length - hit) - (ev.act && !act ? 1.5 : 0) });
      });
      // 同じ言葉が、いくつもの出来事に出てくるときは、いちばん合うものだけ（「魔王戦争が終わった」は、終わりの出来事）
      out = out.filter((h) => !out.some((x) => x !== h && x.score > h.score && x.ev.nouns.some((n) => h.ev.nouns.includes(n)))); return out;
    });
  }
  const RELW = { 一昨日: [-2, 1], おととい: [-2, 1], 昨日: [-1, 1], きのう: [-1, 1], 昨夜: [-1, 1], ゆうべ: [-1, 1], 昨晩: [-1, 1], 今日: [0, 1], きょう: [0, 1], 今朝: [0, 1], 今夜: [0, 1], 今晩: [0, 1], 明日: [1, 1], あした: [1, 1], 明後日: [2, 1], あさって: [2, 1], 先々週: [-14, 7], 先週: [-7, 7], 今週: [0, 7], 来週: [7, 7], 再来週: [14, 7], 先々月: [-2, 'm'], 先月: [-1, 'm'], 今月: [0, 'm'], 来月: [1, 'm'], 再来月: [2, 'm'], 一昨年: [-2, 'y'], おととし: [-2, 'y'], 去年: [-1, 'y'], 昨年: [-1, 'y'], 今年: [0, 'y'], 来年: [1, 'y'], 再来年: [2, 'y'] };
  const RE_RELW = re(`(${Object.keys(RELW).sort((a, b) => b.length - a.length).join('|')})`);
  /** 時の言葉が、その出来事のことを言っているか */
  function tied(S, x, h) {
    const ac = h.act; const inEv = (c) => (ac && c.s < ac[1] && c.e > ac[0]) || (c.s < h.e && c.e > h.s && h.nc === c); const verbs2 = (a, b) => S.C.filter((c) => c.s >= a && c.s < b && (c.kind === 'v' || (c.x && !/^(?:あ|の|い(?:う|た))/.test(c.x))) && !inEv(c) && !HAPPEN.test(S.str.slice(c.s, c.e))).length;
    const object = !ac && h.nc && (/^(?:を|に(?!起|な)|へ|と(?!い)|から|まで|より)/.test(h.nc.p) || /^の/.test(h.nc.p) && !/^の(?:こと|は|日|始ま|終わ|起|決勝|当日|とき|時)/.test(S.str.slice(h.nc.ce)));
    if (x.e <= h.s + 1) {
      const mid = S.str.slice(x.e, h.s); if (/^(?:前|後)?(?:の|に(?:起き|起こ|あ)[^、。]{0,3})(?:[^、。はがをに]{1,8}の)?$/.test(mid)) return 'adn'; if (object) return ''; if (/[^、。]{2,}(?:て|で|が|ら|り|し|ば|けど|のに)、/.test(mid.replace(/^(?:の|に)?(?:こと|頃)?/, ''))) return ''; if (verbs2(x.e, h.s)) return '';
      const rest = S.str.slice(h.e); const main = ac ? !verbs2(ac[1], S.str.length) || /^[^、。]{0,3}(?:。|$)/.test(rest) : HAPPEN.test(rest) || /^(?:が|は|も|の日が|の当日)?[^、。]{0,10}(?:。|$)/.test(rest) || /^、/.test(rest); return main ? 'main' : '';
    }
    if (object && !/^の/.test(h.nc.p)) return ''; if (/^から/.test(S.str.slice(x.e))) return ''; const tail = S.str.slice(x.e); if (verbs2(h.e, x.s)) return ''; return /^(?:前|後)?(?:の)?[^、。]{0,10}?(?:だ|で(?:あ|し|す|、)|こと|。|$|に(?:起|始|終|迫|な|あ|行|開)|ごろ|頃)/.test(tail) ? 'pred' : '';
  }
  const gapDays = (a, b) => ({ lo: a.t - (b.t + b.w), hi: a.t + a.w - b.t }); // b から a までの日数の幅
  const ageAtEv = (id, ev, K) => { const b = K.birth[id]; if (b && b.time && ev.time && b.lane === ev.lane) { const g = gapDays(ev.time, b.time); return { lo: Math.floor(g.lo / K.yearDays), hi: Math.ceil(g.hi / K.yearDays) }; } const a = K.age[id]; const n = K.nowOf(ev); if (!a || !n || !ev.time) return null; const g = gapDays(n, ev.time); return { lo: Math.floor(a.min - g.hi / K.yearDays), hi: Math.ceil(a.max - g.lo / K.yearDays) + 1 }; };
  const evText = (ev) => `${ev.when}「${ev.title}」`;
  const eventFact = (ev) => rule({
    kind: '年表', key: 'ev:' + ev.i, ev: ev.i, gate: ev.gate,
    judge(S, f, K, out) {
      if (S.unreal) return; let h = evHits(S, K).find((x) => x.ev === ev); if (!h) return; const YD = K.yearDays; const MD = K.monthDays; const T0 = ev.time; const now = K.nowOf(ev); const say = (ok, x, note) => out(ok ? 'same' : 'bad', x.s, x.e, note);
      // 結果が逆（敗れた／勝った）
      if (h.opp && !h.act && !RE_NEGAFTER.test(S.str.slice(h.opp[1])) && !/^(?:たい|てば|ば|たら|つ(?:ため|つもり))/.test(S.str.slice(h.opp[1]))) out('bad', h.opp[0], h.opp[1] + 1);
      const other = evHits(S, K).filter((x) => x.ev !== ev);
      if (T0) {
        // 年・月・季節（王国暦三一〇年・去年の春・九月）
        const ds = dates(S, K).map((x) => ({ x, k: tied(S, x, h) })).filter((q) => q.k); if (!ds.length && S.head && h.s < 12) ds.push({ x: S.head, k: 'main', head: true });
        ds.forEach(({ x, head }) => {
          if (/^(?:から|まで(?!の)|より|以来)/.test(S.str.slice(x.e)) && !head) return; const lv = (ok) => (head ? K.outAbs(out, ok, x) : say(ok, x)); let rel = null; if (x.y == null) { const pre = S.str.slice(0, x.s); const r = new RegExp(`(${Object.keys(RELW).filter((w) => /年/.test(w) || w === 'おととし').join('|')})(?:の)?$`).exec(pre); if (r) rel = r[1]; else { const q = new RegExp(`(${NUM})年(?:も|ほど)?前の$`).exec(pre); if (q) rel = q[0]; } }
          if (x.y != null) { if (x.era && T0.era && x.era !== T0.era && !T0.era.includes(x.era) && !x.era.includes(T0.era)) return; if (x.y !== T0.y) { if (ev.yearly && !h.act) return; lv(false); return; } }
          if (x.m && T0.m) { const sm = T0.sea ? SEASON[T0.sea] : null; const ok = sm ? monthIn(x.m, sm, 1) : T0.rough ? Math.abs(x.m - T0.m) <= 1 : x.m === T0.m && (!x.d || !T0.d || x.d === T0.d); if (rel && ev.yearly) return; lv(ok); return; }
          if (x.sea && T0.m) { const sm = SEASON[x.sea]; lv(T0.sea ? T0.sea === x.sea : monthIn(T0.m, sm, 1)); return; } if (x.y != null) lv(true);
        });
        // 今からの隔たり（三年前・去年・来週・〜から十年）
        if (now) {
          const span = gapDays(now, T0); const cmp = (lo, hi, x, soft) => { if (hi >= span.lo && lo <= span.hi) out('same', x.s, x.e); else if (ev.yearly && (T0.t > now.t + now.w || !h.act)) { if (T0.t > now.t && lo < 0) out('maybe', x.s, x.e, `年表の「今」（${K.now.when}）から見ると、${evText(ev)}は${agoText(-span.hi, -span.lo, YD, MD)}です`); } else out(soft || T0.t > now.t + now.w ? 'maybe' : 'bad', x.s, x.e, `年表では${evText(ev)}で、「今」（${K.now.when}）から見て${agoText(-span.hi, -span.lo, YD, MD)}です`); };
          spans(S).forEach((x) => {
            const aft = S.str.slice(x.e); const unit = /年/.test(x.u) ? YD : /月/.test(x.u) ? MD : /週/.test(x.u) ? 7 : 1; const day = unit * (x.n || 1); const wide = x.about || x.open || /^(?:近く|ほど|あまり|余り|くらい|ばかり|以上)/.test(aft); let lo = wide ? (x.lo / (x.d || 1)) * day : day - unit; let hi = wide ? (x.hi / (x.d || 1)) * day + unit * 0.5 : day + unit; if (x.n === 0.5) { lo = day * 0.6; hi = day * 1.5; } if (/数/.test(x.w)) { lo = 2 * unit; hi = 9 * unit; }
            if (/^(?:も|ほど|くらい|近く|以上|あまり|ばかり)?前/.test(aft)) { const y = { s: x.s, e: x.e + /^(?:も|ほど|くらい|近く|以上|あまり|ばかり)?前/.exec(aft)[0].length }; const k = tied(S, y, h); if (k) cmp(lo, hi, y); return; }
            if (/^(?:も|ほど|くらい|近く|以上|あまり|ばかり)?後/.test(aft)) return;
            if (x.s >= h.e && /^(?:も|が|は|ほど|くらい|近く|以上|あまり|ばかり|の(?:歳月|月日|時))*(?:が|も)?(?:、)?(?:たつ|たっ|経[つっち]|過ぎ|にな[るりっ]|流れ)/.test(aft)) { const mid = S.str.slice(h.act ? h.act[1] : h.e, x.s); if (/^[^、。]{0,6}(?:から|以来|て|で)(?:、|もう|すでに|早くも|まもなく|かれこれ|もうすぐ|まだ|今年で|ちょうど|は|、)*$/.test(mid) && !other.some((o) => o.s > h.e && o.s < x.s)) cmp(lo, hi, x); }
          });
          all(RE_RELW, S.str).forEach((m) => { const [n, u] = RELW[m[1]]; const x = { s: m.index, e: m.index + m[0].length }; if (!tied(S, x, h) && !/^(?:の)?[春夏秋冬]/.test(S.str.slice(x.e)) || !tied(S, x, h) && !tied(S, { s: x.s, e: x.e + 2 }, h)) return; const du = u === 'y' ? YD : u === 'm' ? MD : u; const mid = -n * du; if (u === 'y') { const yn = Math.floor(now.t / YD); const ye = Math.floor(T0.t / YD); const rough = now.w >= YD; if (yn + n === ye || (rough && Math.abs(yn + n - ye) <= 1) || (n < 0 && now.m && now.m <= 4 && yn + n === ye - 0 && 0)) out('same', x.s, x.e); else cmp(1e9, 1e9, x); } else if (u === 'm' && now.m && T0.m) { const d = (Math.floor(now.t / YD) * 12 + now.m) - (Math.floor(T0.t / YD) * 12 + T0.m); if (Math.abs(d + n) <= (now.w > MD * 1.5 ? 1 : 0)) out('same', x.s, x.e); else cmp(1e9, 1e9, x); } else cmp(mid - du * 0.9, mid + du * 0.9, x); });
          const mid = /さなか|真っ最中|真っただ中|真っ只中|ただ中/.exec(S.str); if (mid && (ev.act === '終' || ev.act === '始') && !h.act) { const sp = K.spanOf(ev); if (sp && now.t > sp.b.time.t + sp.b.time.w && ev === sp.b) out('bad', mid.index, mid.index + mid[0].length, `年表では、${evText(sp.b)}で終わっています`); }
        }
        // ほかの出来事から見て（〜の十日後・〜より前に・〜のあとに）
        other.forEach((o) => {
          const E = o.ev; if (!E.time || E.lane !== ev.lane || E.i === ev.i) return; if (!(o.e <= h.s + 1)) return; const mid = S.str.slice(o.e, h.act && h.act[0] > o.e ? h.act[0] : h.s); const g = gapDays(T0, E.time); // E から ev まで
          const aft = S.str.slice(o.e, o.e + 14); const x = spans(S).find((q) => q.s >= o.e && q.s - o.e <= 8 && /^(?:も|ほど|くらい|あまり)?(?:後|前|のち|あと|して|たって|経って)/.test(S.str.slice(q.e)));
          if (x) { const back = /^(?:も|ほど|くらい|あまり)?前/.test(S.str.slice(x.e)); const unit = /年/.test(x.u) ? YD : /月/.test(x.u) ? MD : /週/.test(x.u) ? 7 : 1; const day = unit * x.n; let lo = day - unit * 0.99; let hi = day + unit * 0.99; if (x.about || x.open) { lo = day * 0.7; hi = day * 1.4 + unit; } if (back) [lo, hi] = [-hi, -lo]; let ga = g; if (T0.after != null && T0.base === E.time.i) ga = { lo: T0.after - 0.5, hi: T0.after + 0.5 }; out(hi >= ga.lo && lo <= ga.hi ? 'same' : 'bad', x.s, x.e + (/^./.test(S.str.slice(x.e)) ? 1 : 0), `年表では、${evText(E)}の${agoText(ga.lo, ga.hi, YD, MD)}に${evText(ev)}があります`); return; }
          const before = /^(?:が(?:起きる|始まる|終わる|ある))?(?:より|よりも|の|る)?(?:も)?(?:ずっと|はるか|少し)?(?:以)?前(?:に|の|、)/.exec(aft); const later = /^(?:が(?:起きた|始まった|終わった|あった))?(?:の|た|より)?(?:も)?(?:ずっと|すぐ|少し)?(?:あと|後|のち)(?:に|で|の|、|になって)/.exec(aft); if (!before && !later) return; const y = { s: o.e + (before || later).index, e: o.e + (before || later).index + (before || later)[0].length }; if (before) { if (g.lo > 0) out('bad', y.s, y.e, `年表では、${evText(E)}のあとに${evText(ev)}が来ます`); else if (g.hi < 0) out('same', y.s, y.e); } else if (g.hi < 0) out('bad', y.s, y.e, `年表では、${evText(ev)}のほうが、${evText(E)}より先です`); else if (g.lo > 0) out('same', y.s, y.e);
        });
        // そのときの年齢（リオが六歳のとき、ノルデを雪崩が襲った）
        ages(S).concat(tsuAges(S)).forEach((x) => { if (!x.at && !/^(?:のとき|の時|の頃|のころ|の年|で|の[春夏秋冬])/.test(S.str.slice(x.e))) return; const o = ownerOf(S, x.s, { types: (id) => K.isPerson(id) }); if (!o || !o.id) return; const a = ageAtEv(o.id, ev, K); if (!a || ev.act === '生') return; S.o = o; out(x.hi >= a.lo && x.lo <= a.hi ? 'same' : 'bad', x.s, x.e, `年表から数えると、${evText(ev)}のとき、${K.name(o.id)}は${a.lo === a.hi ? a.lo : `${Math.max(0, a.lo)}〜${a.hi}`}歳ごろです`); });
      }
      // 続いた長さ
      const dur = ev.dur; if (dur) { spans(S).forEach((x) => { if (x.s < h.s - 8) return; const aft = S.str.slice(x.e); if (!/^(?:も|もの|ほど|に|にも|の)?(?:、)?(?:わた|あいだ|間|続|燃え|かか|消え)/.test(aft) || /^前|^後/.test(aft)) return; const unit = /年/.test(x.u) ? YD : /月/.test(x.u) ? MD : /週/.test(x.u) ? 7 : 1; const v = x.n * unit; say(Math.abs(v - dur) <= Math.max(unit * 0.5, dur * 0.2), x, `年表では「${ev.durText}」です（${evText(ev)}）`); }); const n = re(`(${NUM})日目`, '').exec(S.str); if (n && /消え|終わ|おさま|収ま|鎮/.test(S.str) && toNum(n[1]) < dur * 0.7) say(false, { s: n.index, e: n.index + n[0].length }, `年表では「${ev.durText}」です（${evText(ev)}）`); }
      // 起きた場所
      if (ev.place && !S.dlg) S.C.forEach((c, i) => { if (!c.ent || K.type(c.ent) !== 'place') return; const aft = S.str.slice(c.ce); const near2 = c.e <= h.s + 1 && (/^で(?:起き|起こ|あっ)/.test(aft) || /^の$/.test(c.t) && !ev.act && h.nc && S.C[i + 1] === h.nc); const pred = c.s >= h.e && /^(?:だ|で(?:ある|あっ|の(?:こと|出来事))|の[^、。はがを]{1,8}(?:だ|で(?:あ|の)))/.test(aft) && /(?:のは|場所は|は)(?:、)?(?:[^、。]{0,6})?$/.test(S.str.slice(h.e, c.s)); if (!near2 && !pred) return; say(K.within(c.ent, ev.place) || K.within(ev.place, c.ent), { s: c.s, e: c.ce }, `年表では、${evText(ev)}の場所は「${K.name(ev.place)}」です`); });
    },
  });
  const tsuAges = (S) => all(re(`(${Object.keys(J.TSU).join('|')}|[一二三四五六七八九]つ)(?=の(?:とき|時|頃|ころ|年|[春夏秋冬]))`), S.str).map((m) => { const n = toNum(m[1].length > 2 ? m[1] : /つ$/.test(m[1]) && !J.TSU[m[1]] ? m[1][0] : m[1]); return { lo: n, hi: n, s: m.index, e: m.index + m[0].length, at: true }; }).filter((x) => !ages(S).some((a) => a.s < x.e && a.e > x.s));
  const monthIn = (m, [a, b], pad) => { for (let k = -pad; k <= pad; k++) { const x = ((m - 1 + k + 24) % 12) + 1; if (a <= b ? x >= a && x <= b : x >= a || x <= b) return true; } return false; };
  /** 日数の幅を言葉に（−なら前、＋なら後） */
  function agoText(lo, hi, YD, MD) { const v = (lo + hi) / 2; const n = Math.abs(v); const w = v < 0 ? '前' : '後'; if (n < 1) return '同じころ'; if (n < MD * 1.5) return `約${Math.max(1, Math.round(n))}日${w}`; if (n < YD * 1.2) return `約${Math.round(n / MD)}か月${w}`; return `約${Math.round(n / YD)}年${w}`; }
  /** 始まりと終わりのある出来事（魔王戦争は、二年にわたって続いた） */
  const warFact = (sp) => rule({
    kind: '年表', key: 'span:' + sp.noun, ev: sp.a.i, gate: new RegExp(esc(sp.noun)),
    judge(S, f, K, out) {
      if (S.unreal) return; const g = gapDays(sp.b.time, sp.a.time); const YD = K.yearDays; const MD = K.monthDays; const p = S.str.indexOf(sp.noun); if (p < 0) return; const note = `年表では、${evText(sp.a)}から${evText(sp.b)}までです`;
      spans(S).forEach((x) => { if (x.s < p) { if (!/^(?:も|に|にも|の)?(?:わた|続|及)/.test(S.str.slice(x.e))) return; } const aft = S.str.slice(x.e); if (!/^(?:も|もの|ほど|に|にも|あまり|の)?(?:、)?(?:わた|あいだ|間|続|及|かか|で(?:終|幕))/.test(aft)) return; const unit = /年/.test(x.u) ? YD : /月/.test(x.u) ? MD : /週/.test(x.u) ? 7 : 1; const v = unit * x.n; out(v + unit * 0.99 >= g.lo && v - unit * 0.99 <= g.hi ? 'same' : 'bad', x.s, x.e, note); });
      const now = K.nowOf(sp.b); const m = /さなか|真っ最中|真っただ中|真っ只中|ただ中|(?:まだ|今も|いまも)[^。]{0,8}続い/.exec(S.str); if (m && now && !S.past && /今|いま|まだ|現在/.test(S.str)) { if (now.t > sp.b.time.t + sp.b.time.w || now.t + now.w < sp.a.time.t) out('bad', m.index, m.index + m[0].length, note); }
    },
  });
  /** 二つの世界の、時間の進み方 */
  const paceFact = (r, names, text) => rule({
    kind: '時間の進み方', key: 'pace:' + r.id, gate: /日|年|月|時間|週/,
    judge(S, f, K, out) {
      if (S.unreal) return; const w = re(`こちら|こっち|向こう|むこう|あちら|異世界|元の世界|現実|地球|日本|現代${names.map((n) => '|' + esc(n)).join('')}`, 'g'); if (all(w, S.str).length < 1) return; const x = spans(S).filter((q) => !/^(?:前|後|ぶり|ごと|目)/.test(S.str.slice(q.e))); if (x.length !== 2 || !/あた|当た|たっ|経|過ご|過ぎ|進|同じ|しか|流れ|になる|分/.test(S.str)) return;
      const q = x[0].d / x[1].d; const k = f.ratio; const ok = (v) => Math.abs(Math.log(q / v)) < 0.35; const one = Math.abs(Math.log(q)) < 0.05 && Math.abs(Math.log(k)) > 0.3; const at = x[1]; out(ok(k) || ok(1 / k) ? 'same' : 'bad', one ? x[0].s : at.s, at.e, `設定では「${text}」です`);
    },
  });
