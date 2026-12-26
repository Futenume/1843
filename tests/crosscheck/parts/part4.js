
  // ═════ 設定を読む ═════
  /** 設定の言葉を、文に切る */
  const cut = (t) => str(t).split(/(?<=[。！？!?])|\n|／/).map((x) => x.trim()).filter(Boolean);
  const INVERSE = { 兄: ['弟', '妹'], 姉: ['弟', '妹'], 弟: ['兄', '姉'], 妹: ['兄', '姉'], 父: ['息子', '娘'], 母: ['息子', '娘'], 息子: ['父', '母'], 娘: ['父', '母'], 祖父: ['孫', '孫娘'], 祖母: ['孫', '孫娘'], 師匠: ['弟子'], 弟子: ['師匠'], 恩師: ['教え子'], 教え子: ['恩師'], 夫: ['妻'], 妻: ['夫'], 上司: ['部下'], 部下: ['上司'], 先輩: ['後輩'], 後輩: ['先輩'] };
  const SAMEWAY = /^(?:双子|従兄|従妹|従弟|従姉|いとこ|従兄弟|従姉妹|婚約者|許嫁|恋人|幼なじみ|幼馴染|幼馴染み|親友|友人|友達|友|仲間|相棒|同級生|同僚|クラスメイト|敵|宿敵|ライバル)$/;
  const RELKEYS = Object.keys(REL).sort((a, b) => b.length - a.length);
  /** 「幼なじみで恋人」→ [幼なじみ, 恋人] */
  const relWords = (s) => { let t = str(s); const out = []; if (/^(?:元|昔の)/.test(t)) return out; RELKEYS.forEach((w) => { if (w.length > 1 ? t.includes(w) : new RegExp(`(?<![一-龠])${w}(?![一-龠])`).test(t)) { out.push(w); t = t.split(w).join('□'); } }); return out; };
  const RE_BODY = /^(?:目|腕|手|足|脚|角|翼|尾|頭|耳|牙|指|首|触手|羽|爪|鼻|口|舌|背びれ|ひれ)$/;
  const RE_CLOTHES = /(?:服|シャツ|ドレス|マント|外套|コート|上着|帽子|靴|手袋|ローブ|着物|袴|スカート|ズボン|鎧|リボン|マフラー|スカーフ|頭巾|フード)$/;

  function context(p) {
    const rules = p.rules || {}; const st = rules.setting ? WR.normSetting(rules.setting) : null;
    const entries = (p.entries || []).filter((e) => e && e.id && str(e.name)).map((e) => (e.fields ? e : Object.assign({}, e, { fields: {} })));
    const byId = Object.create(null); entries.forEach((e) => { byId[e.id] = e; });
    const K = { p, rules, st, entries, byId, index: Con.buildNameIndex(entries), selfWords: Object.create(null), age: Object.create(null), gender: Object.create(null), dirs: Object.create(null), birth: Object.create(null), evNoun: Object.create(null), evOnly: Object.create(null), evAct: Object.create(null) };
    K.name = (id) => (byId[id] ? str(byId[id].name) : '');
    K.names = (id) => (byId[id] ? [str(byId[id].name)].concat((byId[id].aliases || []).map(str)).filter(Boolean) : []);
    K.type = (id) => (id && byId[id] ? byId[id].type : '');
    K.isPerson = (id) => K.type(id) === 'character';
    K.within = (a, b) => { let x = a; for (let i = 0; x && i < 12; i++) { if (x === b) return true; x = byId[x] && byId[x].fields.parent; } return false; };
    entries.forEach((e) => {
      const n = str(e.name); const words = new Set(); const tail = /([一-龠]{1,4}|[ァ-ヴー]{2,})$/.exec(n);
      if (e.type !== 'character') {
        if (/の[^の]+$/.test(n)) words.add(n.replace(/^.*の/, '')); if (tail && tail[1] !== n && tail[1].length <= 2) words.add(tail[1]);
        const k = str(e.fields.kind); if (k && k.length <= 6 && !/[、。・／]/.test(k)) words.add(k);
        if (e.type === 'place') PKIND.forEach(([, w]) => w.split('|').forEach((x) => { if (n.endsWith(x) && n !== x) words.add(x); }));
        if (e.type === 'creature' && tail) words.add(tail[1].slice(-1));
      }
      K.selfWords[e.id] = words;
      if (e.type === 'character') { K.age[e.id] = Con.parseAgeSetting(e.fields.age); const g = str(e.fields.gender); K.gender[e.id] = /女/.test(g) ? '女' : /男/.test(g) ? '男' : ''; }
    });
    // 長さの単位（作品の単位も）
    K.len = Object.assign({}, LEN); ((rules.units && rules.units.list) || []).forEach((u) => { if (u && u.kind === 'length' && str(u.name) && u.amount > 0) K.len[str(u.name)] = +u.amount; });
    K.reLen = re(`(?<![第0-9０-９〇零一二三四五六七八九十百千万.．])(${NUM})(${Object.keys(K.len).sort((a, b) => b.length - a.length).map(esc).join('|')})(?![一-龠]*(?:歩道|四方))`);
    K.money = ((rules.currency && rules.currency.units) || []).filter((u) => u && str(u.name) && u.value > 0).map((u) => ({ name: str(u.name), value: +u.value }));
    const cal = rules.calendar || {}; K.months = (cal.months || []).map(str).filter(Boolean); K.isek = !!st && WR.isOtherWorld(st.kind);
    K.yearDays = st && K.isek && st.yearDays > 0 ? st.yearDays : 365; K.monthDays = K.yearDays / (K.months.length || 12);
    K.other = K.isek && !st.noEarth;
    K.outAbs = (out, ok, x) => { if (out.abs) out.abs(ok ? 'same' : 'bad', x.s, x.e); };
    const hero = entries.find((e) => e.type === 'character' && /主人公|語り手/.test(str(e.fields.role))) || null; K.hero = hero ? hero.id : null;
    return K;
  }

  /** 設定ぜんぶを、比べられる形にする */
  function compile(p) {
    const K = context(p); const facts = []; const items = [];
    const item = (e, field, label, text, how) => { const it = { id: 's' + (items.length + 1), owner: e ? e.id : '', type: e ? e.type : 'world', name: e ? K.name(e.id) : '', field, label, text: str(text), facts: [], how: how || 'ai' }; items.push(it); return it; };
    const put = (it, f, more) => {
      const t = it.type; Object.assign(f, { owner: it.owner, name: it.name, types: t === 'world' ? () => true : (id) => K.type(id) === t }, more || {}); if (f.gate && f.gate.global) f.gate = new RegExp(f.gate.source);
      f.id = 'f' + (facts.length + 1); f.item = it.id; f.label = it.label; f.src = it.text; facts.push(f); it.facts.push(f.id); it.how = 'rule'; return f;
    };
    /** 設定の文を、本文と同じ読み方で読む */
    const read = (text, e) => { const S = sentence(text, 0, Con.findMentions(text, K.index), { carry: e ? { id: e.id, sure: 1 } : null }); S.setting = true; return S; };
    const each = (e, field, label, text, fn) => cut(text).forEach((t) => { const it = item(e, field, label, t); const S = read(t, e); fn(S, it); });

    // ───── 人物 ─────
    const POSTS = (it, S, m) => { const former = /元(?:[一-龠ァ-ヴー]{0,12})?$/.test(S.str.slice(0, m.index)) || /かつて|以前/.test(S.str.slice(0, m.index)); if (former) put(it, formerFact((m[1] || '') + m[2])); else put(it, labelFact('役職', 'post:' + m[2], RE_POST, m[0], (x, val) => (x[2] !== m[2] ? '' : x[0] === val ? 'same' : 'bad'))); };
    function person(e) {
      const F = e.fields; const id = e.id; const types = { types: K.isPerson }; const custom = (e.custom || []).filter((c) => c && str(c.k) && str(c.v));
      const whole = [F.looks, F.height].concat(custom.filter((c) => /身長|体格|体型|外見/.test(c.k)).map((c) => c.v)).map(str).join('。');
      const metre = (() => { const t = str(F.height) || (custom.find((c) => /身長/.test(c.k)) || {}).v; if (!t) return 0; const S = read(str(t), e); const l = lengths(S, K)[0]; if (l) return l.v; const n = toNum((/[0-9０-９〇一二三四五六七八九十百]+/.exec(str(t)) || [''])[0]); return n >= 60 && n <= 300 ? n / 100 : 0; })();
      const adult = !K.age[id] || K.age[id].min >= 16; const g = K.gender[id];
      let tall = all(TALL, whole).length ? 1 : all(SHORT, whole).length ? -1 : 0; if (!tall && metre && adult) tall = metre >= (g === '女' ? 1.7 : 1.82) ? 1 : metre <= (g === '女' ? 1.5 : 1.6) ? -1 : 0;
      const own = (S, pos) => { const o = ownerOf(S, pos, types); return !o || (!o.other && o.id === id); };
      const kin = { sib: null, child: null, sp: null }; const family = (cls, it) => (kin[cls] = kin[cls] || { none: false, has: {}, it });

      /** 自由に書いた文から読めること */
      const gist = (S, it, only) => {
        if (/(?:かもしれ|らしい|という噂|と噂|だろう|夢を見)/.test(S.str)) return;
        const past = S.past;
        sideFeats(S).forEach((h) => { if (own(S, h.ss)) put(it, sideFact({ feat: h.feat, side: h.side, part: h.part })); });
        all(/(左|右|両)利き|利き(?:手|腕)(?:は|が)?、?(左|右)/g, S.str).forEach((m) => { if (own(S, m.index)) put(it, handFact(m[1] || m[2])); });
        colors(S).forEach((h) => { const h0 = h.heads[0]; if (!h0 || h.direct || !own(S, h.s) || h.type === 'adv' || /^(?:魔法|空|海|月|太陽|竜|石|鉱石)$/.test(norm(h0))) return; const par = /^(?:縁|柄|紐|石|飾り|布)$/.test(norm(h0)) ? h.heads[1] : null; put(it, colorFact(h.g, HAIR.test(h0) ? '髪' : h0, false, par), RE_CLOTHES.test(h0) ? { soft: true } : null); });
        if (/単眼|一つ目|隻眼|片目(?:を|が)/.test(S.str)) put(it, countFact({ ctr: 'つ', n: 1, lo: 1, hi: 1 }, '目'));
        counts(S).forEach((x) => { const h = (x.after[0] && x.after[0]) || x.before; if (!h || !own(S, x.s)) return; const n0 = norm(h); if (RE_BODY.test(n0)) put(it, countFact({ ctr: x.ctr, n: x.n, lo: x.lo, hi: x.hi }, n0)); });
        shapes(S).forEach((h) => { if (own(S, h.s)) put(it, shapeFact(h.part, h.ax, h.v)); });
        skins(S).forEach((h) => { if (own(S, h.s)) put(it, skinFact(h.v)); });
        BUILD.forEach(([k, w]) => { const m = new RegExp(w).exec(S.str); if (m && own(S, m.index) && !/^(?:木|柱|腕|枝|声|道|川|綱|首|月|剣)/.test(S.str.slice(m.index + m[0].length))) put(it, buildFact(k)); });
        if (it.field !== 'hair') { hairs(S).forEach((h) => { if (own(S, h.s) && !past) put(it, hairFact(h.n)); }); }
        if (tall && it.field !== 'height' && (all(TALL, S.str).length || all(SHORT, S.str).length)) put(it, heightFact(metre, tall));
        // 亡くなった家族・いる家族・いない家族
        const ks = kins(S, K); const dead = ks.filter((k) => RE_DEATH.test(S.str) && !k.named && (!k.id || k.id === id || k.id === null));
        dead.forEach((k) => {
          if (!/^(?:父|母|両親)$/.test(k.kin)) { if (KCLASS[k.kin] === 'sp') family('sp', it).none = true; return; } if (k.kin === '両親' && dead.some((x) => x !== k && /^[父母]$/.test(x.kin))) return;
          let age = null; let ago = null; const a = ages(S)[0] || tsuAges(S)[0]; if (a && !a.rel) age = a.lo; const y = spans(S).find((x) => /^年/.test(x.u) && /^(?:も|ほど)?前/.test(S.str.slice(x.e))); if (y) ago = y.n;
          const now = K.age[id]; if (age == null && ago != null && now) age = Math.round((now.min + now.max) / 2 - ago); else if (age != null && ago == null && now) ago = Math.round((now.min + now.max) / 2 - age);
          put(it, deadFact({ kin: k.kin, age, ago, cause: causeOf(S.str) }));
        });
        if (/離婚|別れた(?:妻|夫)|元(?:妻|夫)|独身|未婚|結婚(?:は)?して(?:は)?いな/.test(S.str)) family('sp', it).none = true; else if (/結婚して|既婚|所帯を?持|妻帯/.test(S.str)) family('sp', it);
        all(RE_ONLY, S.str).forEach((m) => { if (own(S, m.index)) family('sib', it).none = true; });
        if (/子ども?は(?:い(?:な|ま)|な)|子供は(?:い(?:な|ま)|な)|子宝に恵まれな/.test(S.str)) family('child', it).none = true;
        ks.forEach((k) => {
          const cls = KCLASS[k.kin]; if (!cls || cls === 'par' || dead.includes(k) || k.id && k.id !== id || /いな|別れ|離婚|亡/.test(S.str) || /^(?:元|前|亡|商家|農家)$/.test((S.C[k.i - 1] || {}).c || '') || all(RE_ONLY, S.str).length || past) return;
          if (births(S, K).some((b) => b.what === 'home' && k.s >= b.s - 1 && k.s <= b.e)) return;
          const n = counts(S).find((x) => x.ctr === '人' && (x.beforeAt === k.i || x.s >= k.e && x.s - k.e <= 5 || k.s >= x.e && k.s - x.e <= 2)); family(cls, it).has[k.kin] = { n: n ? n.n : 0 };
        });
        lives(S).forEach((h) => { if (!past) put(it, liveFact(h)); });
        births(S, K).forEach((h) => { if (h.o && h.o.id && h.o.id !== id) return; put(it, bornFact({ what: h.what === 'home' ? 'born' : h.what, place: h.place, word: h.word, trade: h.trade })); });
        const cl = classOf(S.str); if (cl) put(it, classFact(cl));
        traits(S).forEach((h) => { if (own(S, h.s) && !past) put(it, traitFact(h.ax, h.v)); });
        likes(S).forEach((h) => { if (own(S, h.s) && !past && h.obj.length <= 16) put(it, likeFact(h.obj, h.pol)); });
        verbs(S).forEach((h) => {
          if (h.cond || h.past || past || !own(S, h.vs) || /^(?:分|知|覚|違|変|限|関|構|言え)$/.test(h.v)) return; const obj = h.objs.find((x) => /^(?:を|が|は|も|の)/.test(x.p) && !x.ent && !isPerson({ c: x.c, t: '', kind: 'n' })); const o = obj ? obj.w || obj.c : '';
          if (h.neg) { if (h.v === 'つ' && !/嘘|うそ/.test(o)) return; if (h.v === 'する' || h.v === 'でき' && !o) return; put(it, doFact({ v: h.v, obj: o, neg: true, pot: h.pot })); } else if (h.pot && h.v !== 'でき') put(it, doFact({ v: h.v, obj: o, neg: false, pot: true }));
        });
        // 札（職業・役職・教科・学年・血液型・階級・種族）
        const tag = (r, f) => all(r, S.str).forEach((m) => { if (inEnt(S, m.index, m.index + m[0].length) && r !== RE_POST) return; if (!only || only.test(m[0])) f(m); });
        if (!past) {
          tag(RE_SUBJ, (m) => put(it, labelFact('教科', 'subj', RE_SUBJ, m[1], (x, v) => (x[1] === v ? 'same' : 'bad'))));
          tag(RE_GRADE, (m) => put(it, labelFact('学年', 'grade', RE_GRADE, toNum(m[1]), (x, v) => (toNum(x[1]) === v ? 'same' : 'bad'))));
          tag(RE_BLOOD, (m) => put(it, labelFact('血液型', 'blood', RE_BLOOD, Z2H(m[1]), (x, v) => (Z2H(x[1]) === v ? 'same' : 'bad'))));
          tag(RE_RANK, (m) => put(it, labelFact('階級', 'rank:' + m[2], RE_RANK, m[1], (x, v) => (!(x[2].startsWith(m[2]) || m[2].startsWith(x[2])) ? '' : x[1] === v ? 'same' : 'bad'))));
          const occ = all(RE_OCC, S.str).filter((m) => !/^元|元$/.test(S.str.slice(Math.max(0, m.index - 1), m.index)) && own(S, m.index))[0]; const c1 = occ ? occClass(occ[0]) : all(RE_GRADE, S.str).length ? '学' : '';
          if (c1) put(it, labelFact('職業', 'occ', RE_OCC, occ ? occ[0] : '', (x, v) => { const c = occClass(x[0]); if (c !== c1) return 'bad'; if (!v || x[0] === v) return 'same'; if (c === '学') return x[0].slice(-3) === v.slice(-3) || (/高校生|高生$/.test(x[0]) && /高校生|高生$/.test(v)) ? 'same' : 'bad'; return x[0].includes(v) || v.includes(x[0]) || /会社員|サラリーマン/.test(x[0] + v) || /医/.test(x[0]) && /医/.test(v) ? 'same' : 'maybe'; }));
          all(RE_CLUB, S.str).forEach((m) => { if (/部活|部員|北部|南部|東部|西部|内部|外部|一部|全部|細部|上部|下部|腹部|頭部|胸部|本部|支部|幹部|学部|中央部/.test(m[1]) || !own(S, m.index)) return; put(it, clubFact(m[1])); });
        }
        all(RE_POST, S.str).forEach((m) => { if (own(S, m.index)) POSTS(it, S, m); });
        keeps(S).forEach((h) => put(it, keepFact({ from: h.from, how: h.how, head: h.head })));
      };

      if (str(F.role)) each(e, 'role', '役割', F.role, (S, it) => gist(S, it));
      if (g) put(item(e, 'gender', '性別', F.gender), genderFact(g)); else if (str(F.gender)) item(e, 'gender', '性別', F.gender);
      if (str(F.age)) { const it = item(e, 'age', '年齢', F.age); if (K.age[id]) { put(it, ageFact(K.age[id])); put(it, relAgeFact()); } }
      if (str(F.birthday)) { const it = item(e, 'birthday', '誕生日', F.birthday); const d = dates(read(str(F.birthday).replace(/^(\d{1,2})[/.／](\d{1,2})$/, '$1月$2日'), e), K)[0]; if (d && d.m) put(it, birthFact({ m: d.m, d: d.d })); }
      if (str(F.height)) { const it = item(e, 'height', '身長', F.height); if (metre || tall) put(it, heightFact(metre, tall)); }
      if (str(F.firstPerson)) item(e, 'firstPerson', '一人称', F.firstPerson, 'old');
      if (str(F.speech)) item(e, 'speech', '口調・口癖', F.speech);
      const race = str(F.race) || str((custom.find((c) => /種族/.test(c.k)) || {}).v); const RACE = re(`(?:${RACES.split('|').sort((a, b) => b.length - a.length).join('|')})(?![一-龠])`); const human = (w) => (/^(?:人間|ヒト|人族|普通の人)/.test(w) ? '人間' : w);
      const raceFact = (it, v) => { const m = new RegExp(RACE.source).exec(v); const word = human(m ? m[0] : v); if (word.length > 8) return; const fam = m ? RACE : re(`${RACE.source}|${esc(word)}`); put(it, labelFact('種族', 'race', fam, word, (x, w) => { const a = human(x[0]); return a === w || a.includes(w) || w.includes(a) ? 'same' : 'bad'; })); };
      if (str(F.race)) raceFact(item(e, 'race', '種族', F.race), race);
      if (str(F.lifespan)) { const it = item(e, 'lifespan', '平均寿命', F.lifespan); const S = read(str(F.lifespan), e); const y = spans(S).find((x) => /^年/.test(x.u)); const n = y ? null : toNum((/[0-9０-９一二三四五六七八九十百千万]+/.exec(str(F.lifespan)) || [''])[0]); const d = y ? { lo: y.lo, hi: y.hi } : n > 0 ? { lo: n * 365, hi: n * 365 } : null; if (d && race) put(it, lifeFact(d, human(race))); }
      [['humanRace', '人種'], ['ethnic', '民族']].forEach(([k, l]) => { if (str(F[k])) each(e, k, l, F[k], (S, it) => { gist(S, it); if (str(F[k]).length <= 8) put(it, folkFact(k, str(F[k]))); }); });
      if (str(F.nation)) { const it = item(e, 'nation', '国籍', F.nation); const list = NS.People && NS.People.split ? NS.People.split(str(F.nation)) : str(F.nation).split(/[／、]/).map(str).filter(Boolean); put(it, nationFact(list.map((x) => (NS.People && NS.People.bare ? NS.People.bare(x) : x)))); }
      if (str(F.hair)) { const it = item(e, 'hair', '髪', F.hair); const S = read(str(F.hair), e); const c = Con.colorGroupsIn(str(F.hair)); if (c && c.size) put(it, colorFact(c, '髪')); hairs(S).slice(0, 1).forEach((h) => put(it, hairFact(h.n))); }
      if (str(F.eyes)) { const it = item(e, 'eyes', '瞳', F.eyes); const c = Con.colorGroupsIn(str(F.eyes)); if (c && c.size && !/左右|オッドアイ|右目|左目|片目/.test(F.eyes)) put(it, colorFact(c, '目')); const S = read(str(F.eyes), e); shapes(S).forEach((h) => put(it, shapeFact(h.part, h.ax, h.v))); if (/切れ長|つり目|吊り目|たれ目|垂れ目/.test(F.eyes)) put(it, shapeFact('目', '目の形', /たれ|垂れ/.test(F.eyes) ? -1 : 1)); }
      each(e, 'looks', '外見の特徴', F.looks, gist); each(e, 'personality', '性格', F.personality, gist); each(e, 'background', '経歴', F.background, gist);
      each(e, 'goal', '目的・動機', F.goal, () => {});
      if (str(F.origin) && F.origin !== '') { const it = item(e, 'origin', '出自', { native: 'その世界・時代の生まれ', reborn: '異世界転生（前世の記憶がある）', transfer: '異世界転移・召喚（体ごと来た）', time: '過去・未来から来た（時間移動）', reverse: '異世界から地球・日本へ来た' }[F.origin] || F.origin); put(it, originFact(F.origin)); }
      if (str(F.originWorld)) each(e, 'originWorld', '元の世界・前世', F.originWorld, () => {});
      if (str(F.arrival)) item(e, 'arrival', '転生・転移した時期', F.arrival);
      (e.gifts || []).forEach((x) => { if (!x || !str(x.name)) return; each(e, 'gift', 'ギフト「' + str(x.name) + '」', [x.effect, x.limit, x.cost].map(str).filter(Boolean).join('。') || str(x.name), (S, it) => { limits(S).forEach((h) => { if (h.only || /一度|一回/.test(S.str)) put(it, skillLimitFact(str(x.name), { per: h.per, n: h.n })); }); }); });
      custom.forEach((c) => {
        const k = str(c.k); const v = str(c.v); if (/種族/.test(k) && !str(F.race)) { raceFact(item(e, 'custom', k, v), v); return; }
        if (/利き/.test(k)) { const it = item(e, 'custom', k, v); const m = /左|右|両/.exec(v); if (m) put(it, handFact(m[0])); return; }
        if (/血液型/.test(k)) { const it = item(e, 'custom', k, v); const m = /AB|A|B|O/i.exec(Z2H(v)); if (m) put(it, labelFact('血液型', 'blood', RE_BLOOD, m[0].toUpperCase(), (x, w) => (Z2H(x[1]) === w ? 'same' : 'bad'))); return; }
        if (/部活|クラブ|サークル/.test(k) && /部/.test(v)) { put(item(e, 'custom', k, v), clubFact(v.replace(/[（(].*$/, ''))); return; }
        if (/通学|通勤|交通/.test(k)) { const it = item(e, 'custom', k, v); const b = ridesIn(v)[0]; if (b) put(it, commuteFact(b)); return; }
        if (/誕生日|生年月日/.test(k) && !str(F.birthday)) { const it = item(e, 'custom', k, v); const d = dates(read(v, e), K)[0]; if (d && d.m) put(it, birthFact({ m: d.m, d: d.d })); return; }
        const pol = /アレルギー|苦手|嫌い|きらい|弱いもの|天敵/.test(k) ? -1 : /好物|好き|特技|得意|趣味/.test(k) ? 1 : 0;
        each(e, 'custom', k, v, (S, it) => { if (pol) S.str.split(/[、・,，と]/).map(str).filter((x) => x && x.length <= 10).forEach((w) => put(it, likeFact(w, pol))); gist(S, it); });
      });
      each(e, 'notes', 'メモ', e.notes, gist);
      if (e.appear && e.appear.until > 0) put(item(e, 'appear', '登場範囲', `第${e.appear.from || 1}話〜第${e.appear.until}話${str(e.appear.reason) ? '（' + str(e.appear.reason) + '）' : ''}`), exitFact(+e.appear.until, str(e.appear.reason))); else if (e.appear && e.appear.from > 1) item(e, 'appear', '登場範囲', `第${e.appear.from}話から`, 'old');
      // 人物どうしの関係
      (e.relations || []).forEach((r) => {
        if (!r || !K.byId[r.targetId]) return; const other = K.name(r.targetId); const it = item(e, 'relation', '関係', `${other}：${str(r.note) || '（関係の言葉なし）'}${str(r.calls) ? `（呼び方：${str(r.calls)}）` : ''}`, str(r.calls) ? 'old' : 'ai'); if (!K.isPerson(r.targetId)) return;
        const ws = relWords(r.note); if (ws.length) put(it, relFact(r.targetId, ws)); if (!/まだ|これから|知らな|面識(?:は|が)な/.test(str(r.note))) put(it, metFact(r.targetId), { soft: false });
        ws.forEach((w) => { const cls = KCLASS[w]; if (cls && cls !== 'par') { const k = family(cls, it); k.has[w] = k.has[w] || { n: 0 }; } });
      });
      ['sib', 'child', 'sp'].forEach((c) => { const k = kin[c]; if (k) put(k.it, kinFact(c, { none: k.none && !Object.keys(k.has).length, has: k.has })); });
    }

    // ───── 場所 ─────
    function place(e) {
      const F = e.fields; const id = e.id; const types = { types: (x) => K.type(x) === 'place' }; const custom = (e.custom || []).filter((c) => c && str(c.k) && str(c.v)); const own = (S, pos) => { const o = ownerOf(S, pos, types); return !o || (!o.other && o.id === id); };
      const sea = /港|海辺|海沿い|漁村|漁師町/.test(str(F.kind) + K.name(id)) || /海に(?:面|臨)|海沿い|港が/.test([F.climate, F.desc].map(str).join('。')); const inland = /内陸|海(?:から遠|が(?:ない|見えな))/.test([F.climate, F.desc].map(str).join('。'));
      const gist = (S, it) => {
        if (/(?:かもしれ|らしい|という噂|と噂)/.test(S.str)) return;
        bearings(S, K).forEach((b) => { if (b.id && b.id !== id) { if (b.ref === id && !b.center) put(it, dirFact({ ref: id, deg: b.deg, owner: b.id }), { owner: b.id, name: K.name(b.id) }); return; } put(it, dirFact({ ref: b.ref, deg: b.deg, center: b.center, other: b.other, owner: id })); });
        const bare = /^(.{1,12}?)の(北東|北西|南東|南西|北|南|東|西)(?:側|隣)?。?$/.exec(S.str); if (bare && !it.facts.length) { const m = S.M[0]; if (m && m.entryId && m.start === 0) put(it, dirFact({ ref: m.entryId, deg: DEG[bare[2]], owner: id })); }
        const lead = /^(北東|北西|南東|南西|北|南|東|西)の(?:大国|小国|国|島|果て|辺境|端|外れ|山|森|砂漠|街|町|村)/.exec(S.str); if (lead && !it.facts.length) put(it, dirFact({ ref: null, deg: DEG[lead[1]], owner: id }));
        trips(S, K).forEach((t) => { put(it, tripFact({ a: t.a, b: t.b, by: t.by, kind: t.kind, lo: t.lo, hi: t.hi })); });
        weathers(S).forEach((h) => put(it, climFact(h.ax, h.v, /一年中|いつも|年中|常に|決して|冬でも|めったに|降らない|降らず/.test(S.str))));
        counts(S).forEach((x) => { const h = (x.after[0] && !S.C[Math.min(x.i + 1, S.C.length - 1)].ent ? x.after[0] : '') || x.before || ''; if (!own(S, x.s) || /^(?:回|度|文字)$/.test(x.ctr)) return; if (x.ctr === '人') { put(it, countFact({ ctr: '人', n: x.n, lo: x.lo, hi: x.hi }, h || '人口')); return; } if (!h && !/^(?:席|階建|層|軒|部屋|室)$/.test(x.ctr)) return; put(it, countFact({ ctr: x.ctr, n: x.n, lo: x.lo, hi: x.hi }, h || x.ctr)); });
        lengths(S, K).forEach((h) => { const k = measOf(S, h); if (k && k !== '距離') put(it, measFact(k, h.v)); });
        colors(S).forEach((h) => { const h0 = h.heads[0]; if (!h0 || h.direct && h.direct !== id || !own(S, h.s) || h.type === 'adv') return; const mark = h.heads.find((x) => /塔|灯台|壁|屋根|門|旗|城|橋|制服|暖簾|看板|扉|石畳|砂|花/.test(x)) || h0; put(it, colorFact(h.g, mark)); });
        all(/(城壁|港|城|神殿|市場|温泉|教会|図書館|大学|鐘楼|灯台|駅|空港|病院|学校|川|海|橋|地下室|屋上|プール|噴水|闘技場|魔法学院|ギルド)(が|も|は|に囲|を)(?:、)?([^、。]{0,8})/g, S.str).forEach((m) => { const none = /^(?:ひとつ|一つ)?も?(?:な(?!ら|が)|存在しな)/.test(m[3]); if (!none && m[2] !== 'に囲' && !/^(?:あ[るりっ]|建|そび|立|並|広が|名物|有名)/.test(m[3])) return; if (!own(S, m.index) || inEnt(S, m.index, m.index + m[1].length)) return; put(it, hasFact(m[1], !none)); });
        S.C.forEach((c, i) => { const r = !c.ent && rulerIn(c.c); if (r && /^が(?:、)?/.test(c.p) && S.C[i + 1] && /^(?:治|統|支配)/.test(S.C[i + 1].c)) put(it, rulerFact(r)); });
        spotsIn(S.str).forEach((h) => put(it, spotFact(h.k, h.v)));
        const sc = RE_SCHED.exec(S.str); const wd = wdays(S.str); if (sc && wd.length) put(it, dayFact(schedOf(sc[0]), wd.map((x) => x.d)));
        all(RE_SEA, S.str).forEach((m) => { if (own(S, m.index)) put(it, seaFact(!!m[2])); });
        S.C.forEach((c) => { if (c.ent && c.ent !== id && K.type(c.ent) === 'place' && /^にある/.test(c.t)) put(it, insideFact(c.ent)); });
      };
      if (str(F.kind)) { const it = item(e, 'kind', '種類', F.kind); const k = classIn(PKIND, str(F.kind).split(/[、・／（(]/)[0]); if (k) put(it, kindFact(PKIND, k, str(F.kind), { sea: sea || /港/.test(str(F.kind)) })); if (sea) put(it, seaFact(true)); else if (inland) put(it, seaFact(false)); if (/学校|高校|中学|小学|大学/.test(str(F.kind) + K.name(id))) { const w = /高校|高等学校/.test(K.name(id)) ? '高校生' : /中学/.test(K.name(id)) ? '中学生' : ''; if (w) it.school = w; } }
      if (K.byId[F.parent]) put(item(e, 'parent', '所在地・所属', K.name(F.parent)), insideFact(F.parent));
      each(e, 'climate', '気候・地理', F.climate, gist);
      if (str(F.population)) { const it = item(e, 'population', '人口・規模', F.population); const S = read(str(F.population), e); const x = counts(S).find((c) => c.ctr === '人'); const n = x ? null : toNum((/[0-9０-９〇一二三四五六七八九十百千万億,，]+/.exec(str(F.population)) || [''])[0].replace(/[,，]/g, '')); if (x) put(it, countFact({ ctr: '人', n: x.n, lo: x.lo, hi: x.hi }, x.before && !POP.test(x.before) && x.before.length <= 5 ? x.before : '人口')); else if (n > 0) put(it, countFact({ ctr: '人', n, lo: n, hi: n }, '人口')); gist(S, it.facts.length ? item(e, 'population', '人口・規模', F.population) : it); if (!items[items.length - 1].facts.length && items[items.length - 1].field === 'population' && items[items.length - 2].field === 'population') items.pop(); }
      each(e, 'desc', '説明', F.desc, gist); custom.forEach((c) => each(e, 'custom', str(c.k), /休/.test(c.k) ? `${str(c.k)}は${str(c.v)}` : str(c.v), gist)); each(e, 'notes', 'メモ', e.notes, gist);
    }

    // ───── 用語・アイテム ─────
    function term(e) {
      const F = e.fields; const id = e.id; const kind = str(F.kind); const custom = (e.custom || []).filter((c) => c && str(c.k) && str(c.v)); const cls = classIn(TKIND, kind.split(/[、・／（(]/)[0]); const own = (S, pos) => { const o = ownerOf(S, pos, { types: (x) => K.type(x) === 'term' }); return !o || (!o.other && o.id === id); };
      const selfish = (w) => !w || K.selfWords[id].has(w) || (cls && classIn(TKIND, w) === cls);
      const gist = (S, it) => {
        if (/(?:かもしれ|らしい|という噂|と噂)/.test(S.str)) return;
        colors(S).forEach((h) => { if (h.type === 'adv' || !own(S, h.s)) return; if (h.type === 'pred' && !h.heads.length || h.heads.some(selfish)) put(it, colorFact(h.g, '', true)); else if (h.heads[0]) put(it, colorFact(h.g, h.heads[0])); });
        counts(S).forEach((x) => { if (!own(S, x.s) || /^(?:回|度|人)$/.test(x.ctr) || /そろ|揃|集|必要|かか/.test(S.str.slice(x.e))) return; const heads = x.after.concat(x.before || []); if (!heads.length || heads.some(selfish)) put(it, countFact({ ctr: x.ctr, n: x.n, lo: x.lo, hi: x.hi }, '', true)); else put(it, countFact({ ctr: x.ctr, n: x.n, lo: x.lo, hi: x.hi }, heads[0])); });
        lengths(S, K).forEach((h) => { const k = measOf(S, h); if (k && k !== '距離') put(it, measFact(k, h.v)); });
        limits(S).forEach((h) => { if (h.only || /限|使え/.test(S.str)) put(it, limitFact({ per: h.per, n: h.n })); });
        all(RE_NEED, S.str).forEach((m) => { const n = toNum(m[1]); if (n > 1) put(it, needFact({ ctr: m[2], n })); });
        S.str.split(/(?<=[。])/).forEach((t) => { const m = RE_WHEN.exec(t.replace(/。$/, '')); if (!m) return; const neg = /(?:な(?:い|けれ)|ず)$/.test(m[1]) || /ないと|なければ/.test(t); const trig = stems(m[1]).slice(0, 2); if (!trig.length) return; outcomes(m[2]).slice(0, 2).forEach((h) => put(it, resultFact({ trig, ax: h.ax, v: h.v, neg }))); });
        verbs(S).forEach((h) => { if (h.cond || h.past || !own(S, h.vs) || h.v === 'する' || /そろ|揃|集|知|分/.test(h.v)) return; const obj = h.objs.find((x) => /^(?:を|が|は|も|に)/.test(x.p) && !x.ent); const o = obj ? obj.w || obj.c : ''; if (h.neg && (h.pot || /決して|けっして|絶対/.test(S.str)) && o && !/度|回/.test(o)) put(it, doFact({ v: h.v, obj: o, neg: true, pot: true })); });
      };
      if (kind) { const it = item(e, 'kind', '分類', kind); if (cls) put(it, kindFact(TKIND, cls, kind, {})); }
      each(e, 'desc', '説明', F.desc, gist); each(e, 'rule', '制約・ルール', F.rule, gist); custom.forEach((c) => each(e, 'custom', str(c.k), str(c.v), gist)); each(e, 'notes', 'メモ', e.notes, gist);
    }

    // ───── 組織 ─────
    function org(e) {
      const F = e.fields; const id = e.id; const custom = (e.custom || []).filter((c) => c && str(c.k) && str(c.v)); const own = (S, pos) => { const o = ownerOf(S, pos, { types: (x) => K.type(x) === 'org' }); return !o || (!o.other && o.id === id); };
      const gist = (S, it) => {
        counts(S).forEach((x) => { if (!own(S, x.s) || /^(?:回|度)$/.test(x.ctr)) return; const h = x.after[0] || x.before || ''; put(it, countFact({ ctr: x.ctr, n: x.n, lo: x.lo, hi: x.hi }, h || (x.ctr === '人' ? '総勢' : x.ctr))); });
        colors(S).forEach((h) => { const h0 = h.heads[0]; if (!h0 || h.direct || h.type === 'adv' || !own(S, h.s)) return; put(it, colorFact(h.g, /服/.test(h.heads.join('')) ? '制服' : h0)); });
        spotsIn(S.str).forEach((h) => put(it, spotFact(h.k, h.v))); const sc = RE_SCHED.exec(S.str); const wd = wdays(S.str); if (sc && wd.length) put(it, dayFact(schedOf(sc[0]), wd.map((x) => x.d)));
        S.C.forEach((c) => { if (c.ent && K.type(c.ent) === 'place' && RE_BASE.test(S.str)) put(it, baseFact(c.ent)); });
        S.C.forEach((c, i) => { if (!c.ent || !K.isPerson(c.ent)) return; const n = S.C[i + 1]; const p = S.C[i - 1]; if ((/^が/.test(c.p) && n && n.c === '率') || (p && new RegExp(`^(?:${LEAD})$`).test(p.c) && /^(?:の|は|)$/.test(p.t))) put(it, leadFact(c.ent)); });
      };
      if (str(F.kind)) item(e, 'kind', '種類', F.kind);
      if (K.byId[F.base]) put(item(e, 'base', '拠点', K.name(F.base)), baseFact(F.base)); if (K.byId[F.leader]) put(item(e, 'leader', '代表者', K.name(F.leader)), leadFact(F.leader));
      each(e, 'members', '主な構成員', F.members, gist); each(e, 'desc', '説明', F.desc, gist); custom.forEach((c) => each(e, 'custom', str(c.k), /休|活動|練習|会合/.test(c.k) ? `${str(c.k)}は${str(c.v)}` : str(c.v), gist)); each(e, 'notes', 'メモ', e.notes, gist);
    }

    // ───── 生物 ─────
    function creature(e) {
      const F = e.fields; const id = e.id; const custom = (e.custom || []).filter((c) => c && str(c.k) && str(c.v)); const own = (S, pos) => { const o = ownerOf(S, pos, { types: (x) => K.type(x) === 'creature' }); return !o || (!o.other && o.id === id); };
      const gist = (S, it) => {
        if (/(?:かもしれ|らしい|という噂|と噂)/.test(S.str)) return;
        colors(S).forEach((h) => { const h0 = h.heads[0]; if (h.type === 'adv' || !own(S, h.s)) return; if (!h0) { if (it.field === 'looks') put(it, colorFact(h.g, '', true)); return; } if (/^(?:体|全身|からだ|姿)$/.test(h0)) put(it, colorFact(h.g, '', true)); put(it, colorFact(h.g, h0)); });
        counts(S).forEach((x) => { const h = x.after[0] || x.before || ''; if (!own(S, x.s) || /^(?:回|度|人)$/.test(x.ctr)) return; if (!h || K.selfWords[id].has(h)) put(it, countFact({ ctr: x.ctr, n: x.n, lo: x.lo, hi: x.hi }, '', true)); else if (RE_BODY.test(norm(h))) put(it, countFact({ ctr: x.ctr, n: x.n, lo: x.lo, hi: x.hi }, norm(h))); });
        all(/(目|耳|角|翼|尾|足|手|牙|口|鼻|鱗|毛|声)(?:は|が|も)な(?:い|く)/g, S.str).forEach((m) => { if (own(S, m.index)) put(it, hasFact(m[1], false)); });
        shapes(S).forEach((h) => { if (own(S, h.s)) put(it, shapeFact(h.part, h.ax, h.v)); }); sideFeats(S).forEach((h) => put(it, sideFact({ feat: h.feat, side: h.side, part: h.part })));
        lengths(S, K).forEach((h) => { const k = measOf(S, h); if (k) put(it, measFact(k, h.v)); });
        traits(S).forEach((h) => { if (own(S, h.s)) put(it, traitFact(h.ax, h.v)); });
        const hd = all(RE_HERD, S.str)[0]; if (hd && !S.C.some((c) => c.ent && c.ent !== id)) put(it, herdFact(hd[1] ? -1 : 1));
        const day = /夜行性|昼行性/.exec(S.str); if (day) put(it, activeFact(day[0][0]));
        verbs(S).forEach((h) => { if (h.cond || h.past || !own(S, h.vs) || /^(?:分|知|する|つ|でき|暮|棲|住|生)$/.test(h.v)) return; const obj = h.objs.find((x) => /^(?:を|が|も|に)/.test(x.p) && !x.ent); const o = obj ? obj.w || obj.c : ''; if (h.neg) put(it, doFact({ v: h.v, obj: o, neg: true, pot: h.pot })); else if (/^(?:飛|泳|話|吐|潜|走|歩|登|食)$/.test(VKEY(h.v))) put(it, doFact({ v: h.v, obj: /^(?:空|海|水|砂)/.test(o) || VKEY(h.v) === '飛' ? '' : o, neg: false, pot: true })); });
        likes(S).forEach((h) => { if (own(S, h.s) && h.obj.length <= 12) put(it, likeFact(h.obj, h.pol)); });
        weakIn(S.str).forEach((w) => put(it, weakFact([w])));
      };
      if (str(F.kind)) item(e, 'kind', '分類', F.kind);
      if (str(F.habitat)) { const it = item(e, 'habitat', 'すみか', F.habitat); const S = read(str(F.habitat), e); const cl = []; const pl = []; S.C.forEach((c) => { if (c.ent && K.type(c.ent) === 'place') { pl.push(c.ent); const h = habOf(K.name(c.ent)) || habOf(K.byId[c.ent].fields.kind); if (h) cl.push(h); } else { const h = habOf(c.c); if (h) cl.push(h); } }); if (cl.length || pl.length) put(it, habFact({ cls: cl, places: pl })); }
      if (str(F.diet)) { const it = item(e, 'diet', '食べもの', F.diet); const v = str(F.diet); if (/雑食/.test(v)) { /* なんでも食べる */ } else if (/草食|草を|木の実|果実|葉を/.test(v) && !/肉/.test(v)) put(it, dietFact('草')); else if (/肉食|肉を|獲物|家畜/.test(v) && !/草/.test(v)) put(it, dietFact('肉')); else { const w = v.replace(/(?:を|だけ|のみ).*$/, ''); if (w && w.length <= 10) put(it, doFact({ v: '食', obj: w, neg: false, pot: false })); } }
      if (str(F.lifespan)) { const it = item(e, 'lifespan', '寿命', F.lifespan); const y = spans(read(str(F.lifespan), e)).find((x) => /^年/.test(x.u)); if (y) put(it, lifeFact({ lo: y.lo, hi: y.hi })); }
      if (str(F.danger)) item(e, 'danger', '強さ・危険度', F.danger);
      each(e, 'rarity', '数・珍しさ', F.rarity, gist);
      [['length', '全長', '長さ'], ['height', '高さ', '高さ'], ['wingspan', '翼を広げた幅', '翼']].forEach(([k, l, h]) => { if (!str(F[k])) return; const it = item(e, k, l, F[k]); const x = lengths(read(str(F[k]).replace(/(\d)\s+(?=[a-zｍ])/g, '$1'), e), K)[0]; if (x) put(it, measFact(h, x.v, 0.25)); });
      if (str(F.weight)) item(e, 'weight', '体重', F.weight);
      each(e, 'looks', '姿の特徴', F.looks, gist); each(e, 'ability', '能力・習性', F.ability, gist);
      if (str(F.weakness)) each(e, 'weakness', '弱点', F.weakness, (S, it) => { const ws = S.str.replace(/。$/, '').split(/[、・,，]|(?:や|と)(?=[一-龠ァ-ヴ])/).map((w) => w.replace(/(?:に(?:は)?(?:弱い|めっぽう弱い)|が(?:弱点|苦手)|を(?:嫌う|恐れる)).*$/, '').trim()).filter((w) => w && w.length <= 10 && !/特にな|なし$/.test(w)); if (ws.length) put(it, weakFact(ws)); });
      each(e, 'desc', '人との関わり・言い伝え', F.desc, gist);
      if (str(F.active)) { const it = item(e, 'active', '活動する時間', F.active); const v = str(F.active); const n = /夜行|夜だけ|夜に|深夜|闇/.test(v); const d = /昼行|昼だけ|昼間|日中/.test(v); if (n !== d) put(it, activeFact(n ? '夜' : '昼')); }
      each(e, 'social', '群れ・暮らし方', F.social, gist);
      [['breed', '繁殖・子育て'], ['growth', '成長・一生'], ['season', '季節の行動・渡り'], ['voice', '鳴き声・合図'], ['chain', '天敵・ほかの生き物との関係'], ['body', '体のしくみ']].forEach(([k, l]) => each(e, k, l, F[k], gist));
      custom.forEach((c) => each(e, 'custom', str(c.k), str(c.v), gist)); each(e, 'notes', 'メモ', e.notes, gist);
    }

    // ───── 世界の決まり ─────
    function world() {
      const R = K.rules; const st = K.st; const W = (label, text, how) => item(null, 'world', label, text, how);
      const gist = (S, it) => {
        const t = S.str.replace(/。$/, ''); let m;
        if ((m = /^(.{1,30}?)(?:は|も|が)(?:、)?(?:どこにも|この世界には|まだ|もう|存在し|一切|いっさい)*(?:な(?:い|く)|いな(?:い|く)|ありま|いませ|存在しな)/.exec(t)) && !/こと|もの(?:は|が)|わけ|つもり|ほど|くらい|限り|度しか/.test(m[1])) m[1].split(/[・、,，]|や|と(?=[一-龠ァ-ヴ])/).map((w) => w.replace(/^(?:この世界に|世界に|ここに|この国に)(?:は)?/, '').trim()).filter((w) => w && w.length <= 10).forEach((w) => { const no = /^無([一-龠]{2,3})の/.exec(w); if (no) put(it, mustFact(no[1])); else if (/[一-龠ァ-ヴ]{2,}|^[一-龠]$/.test(w)) { put(it, noneFact(w)); if (/の/.test(w)) put(it, noneFact(w.replace('の', ''))); } });
        if ((m = /^(.{1,12}?)(?:は|も)[^。]*?(?:滅び|滅ん|絶滅|絶え(?:た|て)|死に絶え)/.exec(t))) put(it, goneFact(m[1].replace(/^(?:この世界の)/, '')));
        all(/(詠唱|呪文|魔法陣|杖|触媒|魔石|契約|印|儀式|生贄|許可証|通行証)(?:して|を唱え|を描|を使|が(?:必要|要|いる|な(?:い|けれ))|なしで|を結)/g, t).forEach((x) => { if (/な(?:くても|しでも)|不要|いらな/.test(t)) return; put(it, mustFact(x[1])); });
        if (RE_REVIVE.test(t) && /(?:でき|出来)な|不可能|な(?:い|か)|禁/.test(t)) put(it, cannotFact({ revive: true, obj: '死者', v: '生' })); else verbs(S).forEach((h) => { if (!h.neg || !h.pot && !/ことはできな|できない/.test(t)) return; const o = h.objs.find((x) => /^(?:を|が|は)/.test(x.p)); if (o && h.v !== 'でき') put(it, cannotFact({ obj: o.w || o.c, v: h.v })); });
        all(RE_GOD, S.str).forEach((x) => put(it, godFact(x[1]))); freqs(S).forEach((x) => put(it, freqFact({ per: x.per, n: x.n, obj: x.obj })));
        if ((m = /([一-龠ァ-ヴー]{1,10}?)の(?:平均)?寿命/.exec(t))) { const y = spans(S).find((x) => /^年/.test(x.u)); if (y) put(it, lifeFact({ lo: y.lo, hi: y.hi }, m[1])); }
        if ((m = new RegExp(`(${NUM})学期制`).exec(t))) put(it, termsFact(toNum(m[1])));
        all(new RegExp(`一日(?:を|は)?(?:、)?(${NUM})(?:つ)?の([一-龠ァ-ヴー]{1,4})`, 'g'), t).forEach((x) => put(it, bellFact(toNum(x[1]), x[2])));
        const mm = new RegExp(`一年(?:は|を)?(?:、)?(${NUM})(?:つ)?の(?:月|か月)`).exec(t); if (mm && !K.months.length) put(it, numFact('months', '一年の月の数', RE_MON, toNum(mm[1]), { gate: /月/ }));
      };
      const sents = (label, text) => cut(text).forEach((t) => { const it = W(label, t); gist(read(t, null), it); });
      sents('世界観', R.world); const BL = { magic: '魔法・特別な力', religion: '宗教・信仰', politics: '政治・身分', races: '種族', language: '言葉', geography: '地理', history: '歴史', life: '暮らし', law: '法・しきたり', manners: '礼儀・作法' }; Object.keys(R.bible || {}).forEach((k) => sents(BL[k] || k, R.bible[k]));
      const cur = R.currency || {}; if (K.money.length) { const it = W('お金', K.money.map((u) => `${u.name}＝${u.value}`).join('・')); if (K.money.length > 1) put(it, moneyFact()); }
      (cur.prices || []).forEach((x) => { if (!x || !str(x.item) || !str(x.price)) return; const it = W('物の値段', `${str(x.item)}：${str(x.price)}`); const S = read(str(x.price), null); const a = amounts(S, K); const m = /^(.+?)(?:[0-9０-９一二三四五六七八九十]+(?:個|つ|泊|振り|頭|本|枚|杯|斤|冊|着|足|匹|人)?)?(?:[（(].*)?$/.exec(str(x.item)); if (a.length && m) put(it, priceFact({ item: m[1], v: a.reduce((q, y) => q + y.v, 0) })); });
      if (str(cur.note)) sents('お金のメモ', cur.note); const cal = R.calendar || {}; if (K.months.length) put(W('月の名前', K.months.join('・')), numFact('months', '一年の月の数', RE_MON, K.months.length, { gate: /月/ }));
      sents('一年のメモ', cal.yearNote); sents('時刻の言い方', cal.timeNote); if (str(cal.era)) W('年号', cal.era, 'old'); (cal.weekdays || []).length && W('曜日', cal.weekdays.join('・'), 'old');
      if (R.units && (R.units.list || []).length) W('単位', R.units.list.map((u) => u.name).join('・'), 'old'); if (R.units && str(R.units.note)) sents('単位のメモ', R.units.note);
      ((R.ng || []).filter((x) => x && x.word)).forEach((x) => W('使わない言葉', x.word, 'old')); if (R.tech && R.tech.preset) W('文明の水準', R.tech.preset, 'old');
      if (st && K.isek) {
        const sky = (label, text, f) => { if (f) put(W(label, text), f); else W(label, text); };
        sky('月の数', `${st.moons}個`, skyFact('月', st.moons)); sky('太陽の数', `${st.suns}個`, skyFact('太陽', st.suns)); if (str(st.moonNames)) W('月の名前（空の月）', st.moonNames);
        const sc = Con.colorGroupsIn(str(st.sunColor)); if (sc && sc.size) sky('太陽の色', st.sunColor, sunColorFact(str(st.sunColor), sc));
        if (st.dayHours > 0) sky('一日の長さ', `${st.dayHours}時間`, numFact('hours', '一日の長さ', RE_HRS, st.dayHours, { gate: /時間/ })); if (st.yearDays > 0) sky('一年の長さ', `${st.yearDays}日`, numFact('ydays', '一年の長さ', RE_YDS, st.yearDays, { gate: /日/ }));
        if (st.gravity > 0 && Math.abs(st.gravity - 1) > 0.05) sky('重力', `地球の${st.gravity}倍`, gravFact(st.gravity)); if (Number.isFinite(st.tempC) && st.tempC !== 15) sky('平均気温', `${st.tempC}℃`, tempFact(st.tempC, st.water === 'sea'));
        if (st.seasons === 'no') sky('季節', 'なし', noSeasonFact()); if (st.water === 'none') sky('水', '海も川もない', noWaterFact());
        if (/^(?:no-oxygen|toxic|none)$/.test(st.atmosphere)) sky('空気', { 'no-oxygen': '酸素がない', toxic: '毒がある', none: '空気がない' }[st.atmosphere], airFact(st.atmosphere));
      }
    }

    // ───── 年表 ─────
    function story() {
      K.events = events(p, K); const nowEv = K.events.find((x) => x.now) || null; K.now = nowEv; const rows = p.timelineRows || []; const rowsLike = (i) => rows[i] || {}; const TL = NS.Timeline;
      K.events.forEach((ev) => {
        new Set(ev.nouns).forEach((n) => { K.evNoun[n] = (K.evNoun[n] || 0) + 1; if (ev.nouns.length === 1) K.evOnly[n] = n in K.evOnly ? -1 : ev.i; }); if (ev.act) K.evAct[ev.act] = (K.evAct[ev.act] || 0) + 1;
        if (ev.act === '生') { const who = ev.ents.filter(K.isPerson); if (who.length === 1) K.birth[who[0]] = ev; }
      });
      // 「今」を、ほかの段の時間に置きかえる
      const sync = {}; (p.timeline || []).forEach((it, i) => { if (it && it.sync) (sync[it.sync] = sync[it.sync] || []).push(i); }); const speed = (i) => { const r = rowsLike(i); try { return r.pace && TL && TL.speedOf ? TL.speedOf(r) : 1; } catch (_) { return 1; } }; const evAt = (i) => K.events.find((x) => x.i === i); const memoNow = {};
      K.nowOf = (ev) => {
        if (!nowEv || !nowEv.time || !ev) return null; if (ev.lane === nowEv.lane) return nowEv.time; if (ev.lane in memoNow) return memoNow[ev.lane]; let got = null;
        Object.values(sync).forEach((l) => { if (got) return; const a = l.map(evAt).find((x) => x && x.time && x.lane === nowEv.lane); const b = l.map(evAt).find((x) => x && x.time && x.lane === ev.lane); if (!a || !b) return; const k = speed(b.row) / speed(a.row); const t = b.time.t + (nowEv.time.t - a.time.t) * k; got = { t, w: Math.max(1, nowEv.time.w * k), y: Math.floor(t / K.yearDays), m: 0, d: 0, era: b.time.era, rough: true }; });
        return (memoNow[ev.lane] = got);
      };
      const spans2 = []; K.events.forEach((a) => { if (a.act !== '始' || !a.time) return; const b = K.events.find((x) => x.act === '終' && x.time && x.lane === a.lane && x.time.t > a.time.t && x.nouns.some((n) => a.nouns.includes(n) && K.evNoun[n] >= 2)); if (b) spans2.push({ noun: a.nouns.find((n) => b.nouns.includes(n)), a, b }); }); K.spanOf = (ev) => spans2.find((x) => x.a === ev || x.b === ev) || null;
      (p.timeline || []).forEach((t, i) => {
        if (!t || !str(t.title)) return; const ev = evAt(i); const it = item(null, 'timeline', '年表', `${str(t.when) ? str(t.when) + ' ' : ''}${str(t.title)}${str(t.desc) ? '（' + str(t.desc) + '）' : ''}`); if (!ev) return;
        const ws = ev.nouns.map(esc).concat(ev.act ? [ACT[ev.act]] : [], ev.act && OPPO[ev.act] ? [ACT[OPPO[ev.act]]] : [], !ev.nouns.length && !ev.act ? ev.ents.reduce((q, x) => q.concat(K.names(x).map(esc)), []) : []); if (!ws.length) return; ev.gate = new RegExp(ws.join('|')); put(it, eventFact(ev));
        // 説明の「リオの両親が死ぬ」
        cut(t.desc).forEach((d) => { const S = read(d, null); kins(S, K).forEach((k) => { if (!RE_DEATH.test(d) || !k.id || !/^(?:父|母|両親)$/.test(k.kin) || facts.some((f) => f.owner === k.id && f.key === 'dead:' + k.kin)) return; const n = K.nowOf(ev); const b = K.birth[k.id]; const ago = n && ev.time ? Math.round((n.t - ev.time.t) / K.yearDays) : null; const a = K.age[k.id]; const age = b && b.time && ev.time ? Math.floor((ev.time.t - b.time.t) / K.yearDays) : a && ago != null ? a.min - ago : null; put(it, deadFact({ kin: k.kin, age, ago, cause: causeOf(str(t.title) + d) }), { owner: k.id, name: K.name(k.id), types: K.isPerson }); }); });
      });
      spans2.forEach((x) => { const it = items.find((q) => q.field === 'timeline' && q.text.includes(x.a.title)); if (it) put(it, warFact(x)); });
      rows.forEach((r, i) => { if (!r || !r.pace) return; const it = item(null, 'pace', '時間の進み方', paceText(r, rows)); const U = { mi: 1 / 1440, h: 1 / 24, d: 1, w: 7, m: K.monthDays, y: K.yearDays }; const q = (r.pace.base * (U[r.pace.baseUnit] || 1)) / (r.pace.own * (U[r.pace.ownUnit] || 1)); if (q > 0) put(it, Object.assign(paceFact(r, rows.map((x) => str(x && x.name)).filter((x) => x.length > 1), it.text), { ratio: q })); });
      // 日付と曜日（現実の暦を使う作品）
      if (!K.isek || K.other) { const y = nowEv && nowEv.time && nowEv.time.y > 1850 && nowEv.time.y < 2200 ? nowEv.time.y : 0; if (y || K.events.some((x) => x.time && x.time.y > 1850 && x.time.y < 2200)) put(item(null, 'weekday', '日付と曜日', '現実の暦'), weekFact(y)); }
    }

    // ───── 地図 ─────
    function atlas() {
      const pos = []; (p.maps || []).forEach((m) => { if (!m) return; const at = {}; (m.stamps || []).concat(m.labels || []).forEach((s) => { if (s && s.entryId && K.byId[s.entryId] && !at[s.entryId] && Number.isFinite(+s.x) && Number.isFinite(+s.y)) at[s.entryId] = { x: +s.x, y: +s.y }; }); if (Object.keys(at).length > 1) pos.push({ name: str(m.name) || '地図', at, w: (m.gw || 100) * (m.cell || 10) }); });
      facts.forEach((f) => { if (f.key.startsWith('dir:') && f.dirRef) K.dirs[f.owner + '>' + f.dirRef] = f.dirDeg; }); const far = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
      K.dirOf = (a, b) => {
        for (const m of pos) { const x = m.at[a]; const y = m.at[b]; if (x && y && far(x, y) > m.w * 0.03) return { deg: (Math.atan2(x.x - y.x, y.y - x.y) * 180 / Math.PI + 360) % 360, from: `地図「${m.name}」` }; }
        const st = (x) => K.dirs[x]; for (const k in K.dirs) { const [q, r] = k.split('>'); if (q !== a) continue; const d1 = st(k); const d2 = st(b + '>' + r); if (d2 != null && degGap(d1, d2) >= 135) return { deg: d1, from: '設定資料' }; } return null;
      };
      if (pos.length || Object.keys(K.dirs).length > 1) put(item(null, 'map', '地図の位置関係', pos.map((x) => x.name).join('・') || '場所の説明'), dirMapFact());
    }

    K.entries.forEach((e) => { ({ character: person, place, term, org, creature }[e.type] || (() => { each(e, 'desc', '説明', e.fields.desc, () => {}); }))(e); });
    // 片方の人物にだけ書いてある関係を、相手からも見る
    K.entries.forEach((e) => { if (e.type !== 'character') return; (e.relations || []).forEach((r) => { if (!r || !K.isPerson(r.targetId)) return; const t = K.byId[r.targetId]; if ((t.relations || []).some((x) => x && x.targetId === e.id && relWords(x.note).length)) return; const g = K.gender[e.id]; const ws = []; relWords(r.note).forEach((w) => { if (SAMEWAY.test(w)) ws.push(w); else if (INVERSE[w]) ws.push(...(INVERSE[w].length > 1 && g ? [INVERSE[w][g === '男' ? 0 : 1]] : INVERSE[w])); }); if (!ws.length) return; const it = items.find((x) => x.owner === e.id && x.field === 'relation' && x.text.startsWith(K.name(t.id) + '：')); if (it) put(it, relFact(e.id, ws), { owner: t.id, name: K.name(t.id) }); }); });
    K.events = []; world(); story(); atlas();
    K.facts = facts; K.items = items; K.factsBy = Object.create(null); facts.forEach((f) => { const k = f.owner || ''; (K.factsBy[k] = K.factsBy[k] || []).push(f); }); K.factById = Object.create(null); facts.forEach((f) => { K.factById[f.id] = f; });
    return K;
  }
