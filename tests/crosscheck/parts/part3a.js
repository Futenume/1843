
  // ───── 場所・用語・組織（〜である） ─────
  const PKIND = [['国', '国|王国|帝国|公国|共和国|連邦|大国|小国|島国|皇国|神国'], ['街', '都市|大都市|王都|帝都|首都|都|街|城下町|都会|市|商業都市|要塞都市|学園都市'], ['町', '町|港町|宿場町|温泉町|門前町|田舎町|漁師町|鉱山町'], ['村', '村|集落|里|寒村|農村|漁村|山村|開拓村|隠れ里'],
    ['山', '山|霊峰|峰|火山|山脈|高山|岩山|雪山'], ['森', '森|樹海|密林|林|森林|ジャングル'], ['川', '川|河|大河|運河|渓流'], ['湖', '湖|池|沼|泉|湿地'], ['海', '海|湾|海峡|海域|入り江'], ['砂漠', '砂漠|荒野|荒れ地'], ['島', '島|孤島|離島|無人島|諸島'], ['谷', '谷|峡谷|渓谷'], ['平原', '平原|草原|高原|平野|丘|丘陵'],
    ['城', '城|城塞|砦|要塞|宮殿|王宮|王城|古城'], ['塔', '塔|鐘楼|灯台'], ['神殿', '神殿|寺|寺院|神社|教会|聖堂|大聖堂|修道院|祠'], ['店', '店|喫茶店|酒場|食堂|レストラン|カフェ|居酒屋|本屋|書店|雑貨店|パン屋|薬屋|武器屋|道具屋|バー|コンビニ|花屋'], ['宿', '宿|宿屋|旅館|ホテル|民宿'],
    ['学校', '学校|高校|中学校|小学校|大学|学園|学院|高等学校|魔法学校|幼稚園'], ['病院', '病院|診療所|医院'], ['基地', '基地|宇宙基地|宇宙港|宇宙ステーション|コロニー'], ['家', '家|屋敷|館|洋館|邸宅|アパート|マンション|ビル|小屋'], ['迷宮', '迷宮|ダンジョン|洞窟|遺跡|廃墟|墓地|墓所']];
  const TKIND = [['石', '鉱石|石|宝石|結晶|水晶|鉱物|岩|金属'], ['植物', '花|草|木|樹|植物|薬草|果実|木の実|キノコ|茸'], ['生き物', '獣|竜|魚|鳥|虫|生き物|生物|魔獣|動物|怪物'], ['武器', '剣|刀|槍|弓|斧|杖|武器|矛|盾|聖剣|魔剣'], ['術', '魔法|術|技|呪文|魔術|呪い|秘術|剣技'], ['薬', '薬|霊薬|毒|毒薬|秘薬'], ['書', '本|書|書物|魔導書|巻物|手紙|日記'],
    ['道具', '道具|機械|装置|器|箱|鏡|指輪|首飾り|腕輪|冠|鍵|笛|鐘|ランプ'], ['食べ物', '料理|菓子|酒|飲み物|パン|茶'], ['病', '病|病気|疫病|熱病'], ['組織', '組織|団体|教団|ギルド|結社']];
  const sorted = (w) => w.split('|').sort((a, b) => b.length - a.length).join('|');
  const KINDW = { place: sorted(PKIND.map((x) => x[1]).join('|')), term: sorted(TKIND.map((x) => x[1]).join('|')) };
  const classIn = (list, w) => { const x = String(w || ''); let best = null; list.forEach(([k, ws]) => ws.split('|').forEach((y) => { if (x.endsWith(y) && (!best || y.length > best[1])) best = [k, y.length]; })); return best ? best[0] : null; };
  const thing = (id, K) => /^(?:place|term|org)$/.test(K.type(id));
  /** 「X は大きな港町だ」「港町の X」「X という名の花」：[s,e) の言葉が、どの登録のことか */
  function isA(S, s, e, ok) {
    const C = S.C; const i = chunkAt(C, s); const c = C[i]; if (!c || c.ce !== e || c.ent) return null; const n = C[i + 1];
    if (n && n.ent && ok(n.ent) && !c.brk && /^(?:の|である|だった|であった|)$/.test(c.t)) return { id: n.ent, how: 'adn', sure: 1 };
    if (n && n.ent && ok(n.ent) && c.brk === '、' && !c.t) return { id: n.ent, how: 'adn', sure: 1 };
    for (let k = i - 1; k >= 0 && k >= i - 3; k--) if (C[k].ent && ok(C[k].ent) && /^(?:という|といった|と呼ばれ|と名づけ)/.test(C[k].t)) return { id: C[k].ent, how: 'pos', sure: 1 };
    if (!COPULA.test(c.t) && !(c.t === '' && (c.brk || !c.next)) && !/^に(?:すぎ|過ぎ|なっ|変わ)/.test(c.t + (n ? n.c : ''))) return null;
    for (let k = i - 1; k >= 0; k--) { const q = C[k]; if (q.brk === '。') break; if (!isSubj(q)) continue; if (q.ent) return ok(q.ent) && /^(?:は|が|も|とは)/.test(q.p) ? { id: q.ent, how: 'subj', sure: 1 } : null; if (/^(?:は|が|も)/.test(q.p)) return null; }
    return S.carry && ok(S.carry.id) && COPULA.test(c.t) ? { id: S.carry.id, how: 'carry', sure: 0.5 } : null;
  }
  const GR = { 街: 3, 町: 2, 村: 1 };
  const kindFact = (list, cls, word, d) => ({
    kind: '種類', key: 'kind', gate: new RegExp(list === PKIND ? KINDW.place : KINDW.term),
    judge(S, f, K, out) {
      if (S.unreal || S.past) return;
      all(re(list === PKIND ? KINDW.place : KINDW.term), S.str).forEach((m) => {
        const i = chunkAt(S.C, m.index); const c = S.C[i]; const e = c.ce; if (c.ent || m.index + m[0].length !== e) return; const w = S.str.slice(c.s, e); const k = classIn(list, w); if (!k) return;
        if (RE_LIKE.test(S.str.slice(e)) || RE_NEGAFTER.test(S.str.slice(e))) return; const o = isA(S, m.index, e, (id) => thing(id, K)); if (!o || o.id !== f.owner) return; S.o = o;
        const port = /港/.test(w) && !d.sea; const s0 = Math.min(m.index, c.s);
        if (k === cls) { if (port) out('maybe', s0, e); else out('same', s0, e); return; }
        if (GR[k] && GR[cls]) { out(Math.abs(GR[k] - GR[cls]) >= 2 || port ? 'bad' : w.length > 1 || o.how === 'subj' ? 'maybe' : 'same', s0, e); return; }
        if (list === TKIND && (k === '道具' || cls === '道具' || k === '組織')) { if (o.how !== 'adn') out('maybe', s0, e); return; }
        if (list === PKIND && (k === '国' && /^(?:街|町|村|島)$/.test(cls) || cls === '国' && /^(?:島|海)$/.test(k) || k === '家' || k === '島' || (k === '城' && cls === '街') || (k === '平原' && /街|町|村|城/.test(cls)))) { out('maybe', s0, e); return; }
        out('bad', s0, e);
      });
    },
  });
  /** 海に面しているか */
  const RE_SEA = /(海(?:の|が|は)(?:ない|見えな)|海から(?:遠|離れ)|内陸)|(海に(?:面|臨)|海沿い|海辺|港(?:の|が)ある|潮の香)/g;
  const seaFact = (has) => ({
    kind: '海', key: 'sea', gate: /海|港|内陸|潮/,
    judge(S, f, K, out) { if (S.unreal || S.past) return; all(RE_SEA, S.str).forEach((m) => { const o = ownerOf(S, m.index, { types: f.types }); if (!o || o.id !== f.owner) return; S.o = o; out(!!m[2] === has ? 'same' : 'bad', m.index, m.index + m[0].length); }); },
  });

  // ───── 方角 ─────
  const DEG = { 北: 0, 北東: 45, 東北: 45, 東: 90, 南東: 135, 東南: 135, 南: 180, 南西: 225, 西南: 225, 西: 270, 北西: 315, 西北: 315 };
  const RE_DIRC = /^(?:真|最|はるか|遠く)?(北東|北西|南東|南西|東北|西北|東南|西南|北|南|東|西)(?:側|方|部|端|方角|隣|隅|向こう|外れ)?$/;
  const degGap = (a, b) => { const d = Math.abs(a - b) % 360; return Math.min(d, 360 - d); };
  const LOCV = /^(?:あ[るりっ]|位置|広が|そび|横た|連な|構え|建[つっち]|浮か|開け|眠|控え|続|接|隣)/;
  /** 方角の書き方：[{ id（どこが）, ref（どこから見て。書いていなければ null）, deg, center, move, s, e }] */
  function bearings(S, K) {
    return memo(S, 'bear', () => {
      const C = S.C; const out = []; const P = (id) => id && /^(?:place|org)$/.test(K.type(id));
      const from = () => { for (const q of C) if (P(q.ent) && (/^(?:から|より)/.test(q.p) || (/^を/.test(q.p) && /^(?:出|発|後|離|立|去)/.test((q.x || '') + (q.next ? q.next.c : ''))) || /^を(?:あと|で)/.test(q.t))) return q.ent; return null; };
      C.forEach((c, i) => {
        if (c.ent) return; const mid = /^(?:中央|中心|真ん中|中心部|中央部)$/.test(c.c); const m = mid ? null : RE_DIRC.exec(c.c); if (!m && !mid) return;
        const deg = m ? DEG[m[1]] : null; let ref = null; let z = i; let other = ''; const pv = C[i - 1];
        if (pv && !pv.brk && /^の?$/.test(pv.t)) { if (P(pv.ent)) { ref = pv.ent; z = i - 1; } else if (!pv.ent) { other = pv.c; z = i - 1; } } else if (pv && P(pv.ent) && /^(?:から|より)/.test(pv.p)) { ref = pv.ent; z = i - 1; }
        const put = (o) => out.push(Object.assign({ ref, other, deg, center: mid, s: c.s, e: c.ce }, o)); const far = /^の(?:果て|端|外れ|はずれ|隅)/.test(c.t + (c.next ? S.str.slice(c.next.s, c.next.e) : ''));
        if (/^から/.test(c.t)) return;
        // 「東のガラン帝国」「王都の東に広がる黒霧の森」「北の果てにある王都ルーネ」
        let k = i; let hop = 0; let hit = null; while (C[k + 1] && hop++ < 4 && !C[k].brk) { const l = link(C[k]); const n = C[k + 1]; if (l && n.ent) { hit = n; break; } if (!l && !(k === i && /^(?:に|の果てに|へ|まで)/.test(c.t))) break; if (l && isPerson(n)) break; k++; }
        if (hit && P(hit.ent) && hit.ent !== ref && !(l0(c) && /^(?:門|口)/.test(hit.c))) { put({ id: hit.ent, how: 'adn', far }); return; }
        if (/^の/.test(c.t) && !far) return; // 「ガラン帝国の東の国境」
        // 「ノルデ村は、王都の南にある」
        const stay = /^(?:に(?:は)?|の.{0,4}に)$/.test(c.p) || /^に/.test(c.t) || COPULA.test(c.t); const act = (c.x || '') + (c.next && !c.brk ? c.next.c : '');
        if (stay && (LOCV.test(act) || COPULA.test(c.t) || far)) { for (let q = z - 1; q >= 0; q--) { const x = C[q]; if (x.brk === '。') break; if (!isSubj(x)) continue; if (P(x.ent)) put({ id: x.ent, how: 'subj', far }); return; } if (S.carry && P(S.carry.id) && S.carry.id !== ref) put({ id: S.carry.id, how: 'carry', far }); return; }
        // 「王都を出て、北へ向かった」：行き先は、同じ文か次の文
        if (m && /^(?:へ|に)/.test(c.t) && /^(?:向|進|旅|歩|走|飛|行|目指|むか|すす)/.test(act)) { const a = ref || from(); if (!a) return; const to = C.find((x) => P(x.ent) && x.ent !== a && (/^(?:へ|を目指|まで|に(?:向|着))/.test(x.t + (x.next ? x.next.c : '')))); if (to) put({ id: to.ent, ref: a, how: 'move', move: true }); else S.move = { ref: a, deg, s: S.base + c.s, e: S.base + c.ce }; }
      });
      return out;
    });
  }
  const l0 = () => false;
  const dirFact = (d) => ({
    kind: '方角', key: 'dir:' + (d.ref || ''), gate: /[北南東西]|中央|中心|真ん中/,
    judge(S, f, K, out) {
      if (S.unreal || S.past) return;
      const cmp = (b, deg, weak) => { S.o = { id: f.owner, how: b.how, sure: b.how === 'carry' ? 0.5 : 1 }; if (d.center) { out(b.center ? 'same' : b.far || b.how !== 'adn' ? 'bad' : 'maybe', b.s, b.e); return; } if (b.center) { out('bad', b.s, b.e); return; } const g = degGap(deg, d.deg); if (g <= 45) out('same', b.s, b.e); else out(weak ? 'maybe' : 'bad', b.s, b.e); };
      const list = bearings(S, K); if (S.goal) list.push(S.goal);
      list.forEach((b) => {
        const same = b.ref === d.ref || (!b.ref && !b.other) || (d.ref && b.ref && K.within(d.owner || f.owner, b.ref) && d.center);
        if (b.id === f.owner) { if (d.center) { if (!b.ref || b.ref === d.ref || (b.other && /国|大陸|島/.test(b.other))) { if (b.ref || b.other || b.far) cmp(b, b.deg); } } else if (b.ref === d.ref && (b.ref || !b.other || b.other === d.other)) cmp(b, b.deg, !d.ref && b.how === 'subj' && !b.ref); else if (!b.ref && !b.other && d.ref && same) cmp(b, b.deg, true); else if (!d.ref && b.ref) cmp(b, b.deg, true); } else if (d.ref && b.id === d.ref && b.ref === f.owner && !b.center && !d.center) cmp(Object.assign({}, b, { how: 'subj' }), (b.deg + 180) % 360);
      });
    },
  });
  /** 設定どうし・地図から分かる方角（どちらの設定にも、じかには書いていない二つの場所） */
  const dirMapFact = () => ({
    kind: '方角', key: 'dirmap', gate: /[北南東西]/,
    judge(S, f, K, out) {
      if (S.unreal || S.past) return; const list = bearings(S, K); if (S.goal) list.push(S.goal);
      list.forEach((b) => { if (!b.ref || b.center || b.id === b.ref || K.dirs[b.id + '>' + b.ref] != null || K.dirs[b.ref + '>' + b.id] != null) return; const k = K.dirOf(b.id, b.ref); if (!k) return; const g = degGap(b.deg, k.deg); S.o = { id: b.id, how: 'subj', sure: 1 }; if (g <= 50) out('same', b.s, b.e); else if (g >= 80) out('maybe', b.s, b.e, `${k.from}では、${K.name(b.id)}は${K.name(b.ref)}から見て${degName(k.deg)}のほうです`); });
    },
  });
  const degName = (d) => ['北', '北東', '東', '南東', '南', '南西', '西', '北西'][Math.round(d / 45) % 8];

  // ───── 道のり（馬車で三日・歩いて十五分） ─────
  const SPEED = { 徒歩: 30, 馬: 60, 馬車: 25, 船: 150, 自転車: 100, 車: 500, バス: 350, 電車: 900, バイク: 450, 飛行機: 8000 };
  const RE_BY = [['徒歩', '徒歩|歩[いけくき]'], ['馬車', '馬車|荷馬車|幌馬車|隊商'], ['馬', '馬(?![車小鹿])|早馬'], ['船', '船|舟|帆船|フェリー'], ['自転車', '自転車'], ['バス', 'バス'], ['電車', '電車|列車|地下鉄|汽車|新幹線|鉄道'], ['バイク', 'バイク'], ['飛行機', '飛行機'], ['車', '(?<![一-龠電馬列汽])車|自動車|タクシー']].map(([k, w]) => [k, new RegExp(w)]);
  const byOf = (s) => { const x = RE_BY.find(([, r]) => r.test(s)); return x ? x[0] : ''; };
  const SPOT = /^(?:駅|最寄り駅|最寄りの駅|港|空港|家|自宅|学校|街道|門|バス停|海|山|村|町|街|城|国境|市場|広場|宿|インター)$/;
  /** 二つの場所のあいだの時間・距離：[{ a, b（登録の ID か言葉）, by, lo, hi, kind 't'|'m', s, e }] */
  function trips(S, K) {
    return memo(S, 'trip', () => {
      const out = []; const C = S.C; const P = (c) => (c.ent && /^(?:place|org)$/.test(K.type(c.ent)) ? c.ent : !c.ent && SPOT.test(c.c) ? c.c : null);
      const list = spans(S).filter((x) => /^(?:分|時間|刻|日|日間|週間|週|か月|ヶ月|カ月|ヵ月|晩|月)$/.test(x.u)).map((x) => ({ kind: 't', lo: x.lo, hi: x.hi, s: x.s, e: x.e })).concat(lengths(S, K).filter((x) => x.v >= 50).map((x) => ({ kind: 'm', lo: x.lo, hi: x.hi, s: x.s, e: x.e })));
      list.forEach((x) => {
        if (/^(?:ごと|おき|ぶり|前に|目)/.test(S.str.slice(x.e))) return; let a = null; let b = null; let ai = -1;
        C.forEach((c, i) => { const p = P(c); if (!p) return; if (a == null && c.s < x.s && (/^から/.test(c.p) || (/^を/.test(c.p) && /^(?:出[てたるば、]|発[っつ]|立っ|後に)/.test((c.x || '') + (C[i + 1] ? S.str.slice(C[i + 1].s, C[i + 1].e) : ''))))) { a = p; ai = i; } });
        if (a == null) return;
        C.forEach((c, i) => { if (b != null || i === ai) return; const p = P(c); if (!p || p === a) return; const nx = (c.x || '') + (C[i + 1] ? C[i + 1].c : ''); if (/^まで/.test(c.p) || (/^(?:は|が|も)/.test(c.p) && c.s < x.s) || (/^に/.test(c.p) && /^(?:着|到着|たどり|入|つ[いく])/.test(nx)) || (/^が/.test(c.p) && /^見え/.test(nx)) || (c.s > x.e && link(C[i - 1]) && /^(?:の(?:所|ところ|場所|距離)?にある|の距離にある|かかる|離れた)/.test(S.str.slice(x.e)))) b = p; });
        if (b == null && S.carry && P({ ent: S.carry.id }) && S.carry.id !== a) b = S.carry.id; if (b == null) return;
        out.push(Object.assign({ a, b, by: byOf(S.str.slice(Math.max(0, x.s - 9), x.s)) || byOf(S.str.slice(x.e, x.e + 8)) || byOf(S.str) }, x));
      });
      return out;
    });
  }
  const tripFact = (d) => ({
    kind: '道のり', key: `trip:${d.a}:${d.kind}`, gate: d.kind === 't' ? /[分刻日月週晩]|時間/ : /ロ|里|ル|km|ｋ/,
    judge(S, f, K, out) {
      if (S.unreal || S.past) return;
      trips(S, K).forEach((t) => {
        if (t.kind !== d.kind || !((t.a === d.a && t.b === d.b) || (t.a === d.b && t.b === d.a))) return; S.o = { id: f.owner, how: 'subj', sure: 1 };
        if (d.kind === 'm') { out(near(t, d, 0.2) ? 'same' : 'bad', t.s, t.e); return; }
        if (t.by === d.by || (/^徒?歩?$/.test(t.by) && !d.by)) { out(near(t, d, 0.21) ? 'same' : 'bad', t.s, t.e); return; }
        const k = SPEED[d.by] && SPEED[t.by] ? SPEED[d.by] / SPEED[t.by] : 1; const x = { lo: d.lo * k, hi: d.hi * k }; const wide = t.by && d.by ? 3 : 4; if (t.hi < x.lo / wide || t.lo > x.hi * wide) out('maybe', t.s, t.e);
      });
    },
  });

  // ───── 天気・ようす ─────
  const CLIM = [
    ['雪', '雪が(?:降|積|舞|ちらつ|深|残|吹)|雪に(?:閉ざ|埋|覆|包|う)|雪で(?:埋|覆|白|閉|う)|雪深|豪雪|積雪|雪国|吹雪|雪(?:の)?(?:道|かき)|雪化粧|雪の(?:中|降る|積もる|日)|初雪|大雪', '雪(?:は|が|も)(?:ほとんど|めったに|一度も|まったく|決して)?、?(?:降ら|降りま|積もら|積もりま|ない)|雪を(?:見たことがな|知らな)|雪の(?:降らな|ない|積もらな)'],
    ['霧', '霧が(?:晴れな|立ちこめ|立ち込め|濃|深|かか|出)|霧に(?:包|沈|閉|覆|煙|けむ)|霧深|濃霧', '霧(?:は|が|も)?(?:ひとつ|一つ|のかけら|一片)?(?:も)?(?:ほとんど|めったに)?(?:出な|かからな|な(?:かっ|い|く)|晴れ(?:た|て|渡|上|、)|消え)|晴れ渡|晴れわた'],
    ['雨', '雨が(?:降|多|やま|続|絶え)|雨に(?:濡|打|煙)|長雨|土砂降り|どしゃ降り|大雨|豪雨|雨の(?:中|日|降)|雨だ|雨脚|小雨', '雨(?:は|が|も)(?:ほとんど|めったに|一度も|一滴も|まったく)?、?(?:降ら|な(?:い|く|か))|雨の(?:降らな|少な|ない)|雨が少な'],
    ['寒さ', '寒(?:い|か|く|さが(?:厳|き))|極寒|凍え|凍りつ|凍て|底冷え', '暑(?:い|か|く|さが(?:厳|き))|猛暑|酷暑|常夏|蒸し暑|灼熱|炎天'],
  ];
  CLIM.forEach((c) => { c.p = re(c[1]); c.n = re(c[2]); c.any = new RegExp(c[1] + '|' + c[2]); });
  function weathers(S) { return memo(S, 'clim', () => { const out = []; CLIM.forEach((c) => { if (!c.any.test(S.str)) return; const neg = all(c.n, S.str).map((m) => ({ ax: c[0], v: -1, s: m.index, e: m.index + m[0].length })); const pos = all(c.p, S.str).map((m) => ({ ax: c[0], v: 1, s: m.index, e: m.index + m[0].length })).filter((x) => !neg.some((y) => x.s < y.e && x.e > y.s)); out.push(...neg, ...pos); }); return out; }); }
  const climFact = (ax, v, always) => ({
    kind: '天気', key: 'clim:' + ax, gate: CLIM.find((c) => c[0] === ax).any,
    judge(S, f, K, out) {
      if (S.unreal || S.past || /故郷|思い出|懐か|話を|聞いた|見たことがな|知らな|めずらし(?:い|く)(?!も)|珍し(?:い|く)(?!も)|何年ぶり|年ぶり|異常|初めて/.test(S.str)) return;
      weathers(S).forEach((h) => {
        if (h.ax !== ax) return; const C = S.C; let own = null;
        // どこの天気か：前にある場所（王都に・ルーネの通りは・王都では）
        for (let k = chunkAt(C, h.s); k >= 0; k--) { const c = C[k]; if (c.brk === '。' && c.e <= h.s) break; if (c.ent && c.e <= h.s + 1) { if (/^(?:place)$/.test(K.type(c.ent))) { if (/^(?:に|は|の|では|で|が|も|にも|でも|へ)/.test(c.p) || !c.t) own = c.ent; break; } if (/^(?:は|が|も)/.test(c.p)) break; } }
        if (own !== f.owner) { if (own || !S.carry || S.carry.id !== f.owner) return; S.o = { id: f.owner, how: 'carry', sure: 0.5 }; } else S.o = { id: own, how: 'subj', sure: 1 };
        if (h.v === v) { out('same', h.s, h.e); return; }
        const general = /でも|めったに|ほとんど|決して|まったく|一度も|一年中|いつも|年中|なると|たび|季節/.test(S.str) || /(?:降らない|積もらない|出ない|少ない|多い|ない)(?:。|$)/.test(S.str);
        if (v < 0) out(always || general || ax === '雪' ? 'bad' : 'maybe', h.s, h.e); else if (always || general) out('bad', h.s, h.e);
      });
    },
  });

  // ───── 高さ・長さ・大きさ ─────
  const MEAS = { 標高: '標高|海抜', 高さ: '高さ|丈', 深さ: '深さ|水深', 長さ: '長さ|全長|体長|身の丈|体の長さ', 幅: '幅|川幅|横幅', 直径: '直径|差し渡し', 翼: '翼を?(?:広げ)?(?:た)?(?:幅|長さ)?|翼開長|翼長', 距離: '距離|道のり' };
  const measOf = (S, h) => { const b = S.str.slice(Math.max(0, h.s - 14), h.s); let best = null; for (const k in MEAS) all(re(MEAS[k]), b).forEach((m) => { if (!best || m.index > best.i) best = { k, i: m.index }; }); return best ? best.k : null; };
  const measFact = (head, v, tol) => ({
    kind: head === '翼' ? '翼の幅' : head, key: 'meas:' + head, gate: /[ァ-ヴ歩尺丈里間m寸ｍ]/,
    judge(S, f, K, out) {
      if (S.unreal || S.past) return;
      lengths(S, K).forEach((h) => {
        const k = measOf(S, h); const aft = S.str.slice(h.e); const o = ownerOf(S, h.s, { types: f.types }); if (!o || o.id !== f.owner) return; S.o = o;
        if (k ? k !== head : !(o.how === 'adn' || o.how === 'rel') || /^(?:翼|幅|直径|距離)$/.test(head)) return;
        if (/^(?:も|ほど|ばかり|だけ|くらい|あまり)?(?:先|離|後|前|上空|下|登|のぼ|進|歩|走|降|潜|近づ|手前|四方|の(?:距離|ところ|所|高さ(?:から|まで|に)|位置))/.test(aft)) return;
        out(near(h, { lo: v, hi: v }, tol || 0.15) ? 'same' : near(h, { lo: v, hi: v }, 0.3) && !k ? 'maybe' : 'bad', h.s, h.e);
      });
    },
  });

  // ───── ある・ない ─────
  const hasFact = (w, has) => ({
    kind: w, key: 'has:' + w, gate: new RegExp(esc(w)),
    judge(S, f, K, out) {
      if (S.unreal || S.past) return;
      all(re(esc(w)), S.str).forEach((m) => {
        const s = m.index; const e = s + m[0].length; if (inEnt(S, s, e)) return; const i = chunkAt(S.C, s); const c = S.C[i]; if (c.ent || !(c.c === w || sameHead(c.c, w)) || c.ce < e) return;
        const none = /^(?:が|は|の|も)?(?:ひとつ|一つ)?(?:も)?(?:な(?:い|か|く)|存在し(?:な|ま)|見当たら|見えな)/.test(S.str.slice(c.ce)); let o = mine(S, s, f); if (!o && none) { const x = ownerOf(S, s, { types: f.types }); if (x && x.id === f.owner) o = x; } if (!o) return;
        if (none) { out(has ? 'bad' : 'same', s, c.ce + 2); return; } if (has) { out('same', s, e); return; }
        const b = S.str.slice(Math.max(0, s - 3), s); if (/^の[^はがをにで]/.test(S.str.slice(c.ce)) && !/^の(?:奥|中|色|光)/.test(S.str.slice(c.ce)) || /の前$/.test(b)) return;
        if (o.how === 'pos' || o.how === 'adn' || o.how === 'rel' || /^(?:が|を|は)/.test(c.p)) out(o.how === 'subj' && !/^(?:が|を)(?:あ|持|開|閉)/.test(c.t + (c.next ? c.next.c : '')) ? 'maybe' : 'bad', s, e);
      });
    },
  });

  /** 治める人 */
  const RULER = [['王', '国王|女王|王様|王'], ['皇帝', '皇帝|女帝|帝'], ['大統領', '大統領'], ['首相', '首相'], ['大公', '大公'], ['教皇', '教皇|法王'], ['議会', '議会|元老院|評議会'], ['総督', '総督'], ['領主', '領主']];
  const rulerIn = (w) => { const r = RULER.find((x) => new RegExp(`^(?:${x[1]})$`).test(w)); return r ? r[0] : null; };
  const rulerFact = (r) => ({
    kind: '治める人', key: 'ruler', gate: new RegExp(RULER.map((x) => x[1]).join('|')),
    judge(S, f, K, out) {
      if (S.unreal || S.past) return;
      S.C.forEach((c, i) => { const k = !c.ent && rulerIn(c.c); if (!k) return; const p = S.C[i - 1]; if (!p || p.ent !== f.owner || p.brk || !/^の?$/.test(p.t)) return; S.o = { id: f.owner, how: 'pos', sure: 1 }; out(k === r ? 'same' : /^(?:王|皇帝|大統領|大公|教皇)$/.test(k) && /^(?:王|皇帝|大統領|大公|教皇|議会)$/.test(r) ? 'bad' : 'maybe', c.s, c.ce); });
    },
  });

  // ───── 曜日の決まり（定休日・練習） ─────
  const WD = '月火水木金土日';
  const RE_WDS = re(`([${WD}])(?:曜日|曜)(?!の(?:夜|朝|昼|放課後|夕|午))|(?:^|[はもが、と])((?:[${WD}](?:・|、|と|や)){1,6}[${WD}])(?![一-龠])`);
  const wdays = (s) => { const out = []; all(RE_WDS, s).forEach((m) => { Array.from(m[1] || m[2]).filter((c) => WD.includes(c)).forEach((c) => out.push({ d: c, s: m.index, e: m.index + m[0].length })); }); return out; };
  const RE_SCHED = /定休日|休業日|休日|休み|休館日|練習|活動日|活動|稽古|営業|会合|集会|朝市|市が立|ミサ|授業/;
  const schedOf = (w) => (/休/.test(w) ? '休み' : w);
  const dayFact = (what, days) => ({
    kind: what === '休み' ? '休みの日' : what + 'の日', key: 'sched:' + what, gate: new RegExp(`[${WD}]曜|[${WD}](?:・|と|、)[${WD}]`),
    judge(S, f, K, out) {
      if (S.unreal || S.past) return; const m = RE_SCHED.exec(S.str); if (!m || schedOf(m[0]) !== what || /今日|今週|今月|明日|臨時|振替|振り替え/.test(S.str)) return;
      if (!S.M.some((x) => x.entryId === f.owner) && !(S.carry && S.carry.id === f.owner)) return; S.o = { id: f.owner, how: 'subj', sure: 1 };
      wdays(S.str).forEach((x) => out(days.includes(x.d) ? 'same' : 'bad', x.s, x.e));
    },
  });

  /** 駅の出口・場所のようす（どちらか一方しか無いもの） */
  const SPOTS = [['出口', [['北口', '北口'], ['南口', '南口'], ['東口', '東口'], ['西口', '西口']]], ['緯度', [['赤道', '赤道'], ['北極', '北極'], ['南極', '南極']]], ['制服の形', [['ブレザー', 'ブレザー'], ['学ラン', '学ラン|詰め襟|詰襟'], ['セーラー服', 'セーラー']]], ['学期', [['二学期制', '二学期制'], ['三学期制', '三学期制']]], ['つくり', [['木造', '木造'], ['石造り', '石造り|石づくり'], ['れんが造り', 'れんが造り|煉瓦造り|レンガ造り']]], ['高低', [['地下', '地下にあ'], ['空', '空に浮か|空中に']]]];
  const spotsIn = (s) => { const out = []; SPOTS.forEach(([k, l]) => l.forEach(([v, w]) => all(re(w), s).forEach((m) => out.push({ k, v, s: m.index, e: m.index + m[0].length })))); return out; };
  const spotFact = (k, v) => ({
    kind: k === '出口' || k === '緯度' ? '場所' : k, key: 'spot:' + k, gate: new RegExp(SPOTS.find((x) => x[0] === k)[1].map((x) => x[1]).join('|')),
    judge(S, f, K, out) {
      if (S.unreal || S.past) return;
      spotsIn(S.str).forEach((h) => { if (h.k !== k) return; const o = ownerOf(S, h.s, { types: f.types }); if (!o || o.id !== f.owner) return; if (/^(?:から|へ|を(?:出|抜))/.test(S.str.slice(h.e))) return; S.o = o; out(h.v === v ? 'same' : 'bad', h.s, h.e); });
    },
  });

  // ───── 用語の決まり ─────
  /** 「一日に一度しか使えない」 */
  const PER = '一日|日|一晩|一月|一か月|一年|年|一生|生涯|一週間|一人|一度の戦い|一回';
  const RE_LIMIT = re(`(${PER})(?:に|につき|、)?(?:、)?(?:(${NUM})(度|回|つ|本|枚|人|発)(?:まで|しか|だけ|きり|が限|を限|は|も|$|、|ほど|なら|の)?|(何度(?:で)?も|何回(?:で)?も|いくらでも|好きなだけ|何度だって))`);
  const RE_FREE = /何度でも|何回でも|いくらでも|好きなだけ|際限なく|制限なく|無限に|いつでも何度/g;
  const perKey = (w) => w.replace(/^一(?=[日年])/, '').replace('一月', '月').replace('一か月', '月').replace('生涯', '一生').replace('一晩', '日');
  const limits = (S) => memo(S, 'limit', () => all(RE_LIMIT, S.str).map((m) => ({ per: perKey(m[1]), n: m[4] ? Infinity : toNum(m[2]), ctr: m[3] || '度', s: m.index, e: m.index + m[0].length, only: /しか|まで|だけ|きり|限/.test(m[0]) })));
  const limitFact = (d) => ({
    kind: '使える回数', key: 'limit:' + d.per, gate: /[度回]|いくらでも|好きなだけ|無限|際限|制限/,
    judge(S, f, K, out) {
      if (S.unreal || S.past) return; if (!S.M.some((x) => x.entryId === f.owner) && !(S.carry && S.carry.id === f.owner)) return; S.o = { id: f.owner, how: S.M.some((x) => x.entryId === f.owner) ? 'subj' : 'carry', sure: S.M.some((x) => x.entryId === f.owner) ? 1 : 0.5 }; const seen = [];
      limits(S).forEach((h) => { if (h.per !== d.per) return; const no = /^(?:も|は)?(?:使えな|できな|無理)/.test(S.str.slice(h.e)) && h.n === Infinity; seen.push(h); out(no || h.n === d.n || (!h.only && h.n < d.n) ? 'same' : 'bad', h.s, h.e); });
      all(RE_FREE, S.str).forEach((m) => { if (seen.some((h) => m.index < h.e && m.index + m[0].length > h.s) || /^(?:は|も)?(?:使えな|使えるわけではな|できな|とはいか)/.test(S.str.slice(m.index + m[0].length))) return; out('bad', m.index, m.index + m[0].length); });
    },
  });
  /** 「砕くと力を失う」：こうすると、こうなる */
  const OUTC = [
    ['力', '(?:強い|大きな|激しい|強大な|さらなる|すさまじい|ものすごい)(?:魔)?力|力(?:を|が|は)(?:いっそう|さらに|ますます)?(?:増|放|強|高|あふれ|溢れ|みなぎ|取り戻)', '力(?:を|が|は)(?:すっかり|完全に|すべて|全て|みるみる)?(?:失|なく|消|弱|衰)|ただの(?:石|物|紙|棒|水|剣|土)'],
    ['光', '光(?:る|り(?!な)|って|った|を放|を帯|を増)|輝(?:く|い|き)', '光らな|光らず|輝かな|光を失|光(?:が|は)(?:消|弱)'], ['開', '開(?:く|いた|いて|け(?!な)|き)', '開かな|開かず|開けな|びくとも'], ['治', '治(?:る|っ(?!て(?:い)?な)|り|す|し)|癒(?:え(?!な)|す|し)|回復', '治らな|治せな|癒えな|癒せな|効かな|効き目がな'],
    ['死', '死(?:ぬ|ん|に(?!そ))|息絶|命を落|命を失', '死なな|死なず|生きて|生き延び'], ['見え', '見え(?:る|た|て)', '見えな|見えず'], ['燃', '燃え(?:る|た|て|上)', '燃えな|燃えず'], ['壊', '壊れ(?:る|た|て)|砕け(?:る|た|て)|割れ(?:る|た|て)|折れ(?:る|た|て)', '壊れな|砕けな|割れな|折れな|壊せな'], ['消', '消え(?:る|た|て|失)', '消えな|消えず|残(?:る|っ)'], ['溶', '溶け(?:る|た|て)', '溶けな|溶けず'], ['動', '動(?:く|い(?:た|て))|作動', '動かな|動かず'], ['目覚', '目覚め(?:る|た|て)|目を覚ま', '目覚めな|目を覚まさな|眠り続け'],
  ];
  OUTC.forEach((o) => { o.p = new RegExp(o[1], 'g'); o.n = new RegExp(o[2], 'g'); });
  const outcomes = (str2) => { const out = []; OUTC.forEach((o) => { const n = all(o.n, str2).map((m) => ({ ax: o[0], v: -1, s: m.index, e: m.index + m[0].length })); const p = all(o.p, str2).map((m) => ({ ax: o[0], v: 1, s: m.index, e: m.index + m[0].length })).filter((x) => !n.some((y) => x.s < y.e && x.e > y.s)); out.push(...n, ...p); }); return out; };
  const RE_WHEN = /^(.{1,24}?)(?:[るくすむうつぬぐぶいた]と|れば|ければ|えば|けば|せば|めば|てば|ねば|べば|たら|だら|とき|時|なら|ことで)(?:に|は)?[、]?(.+)$/;
  const stems = (s) => (String(s).match(/[一-龠]+|[ァ-ヴー]{2,}/g) || []).filter((w) => !/^(?:時|事|者|物|人|中|上|下|一|二|三|四|五|六|七|八|九|十|度|日|本)$/.test(w));
  const resultFact = (d) => ({
    kind: '決まり', key: `result:${d.trig.join('+')}:${d.ax}`, gate: new RegExp(d.trig.map(esc).join('|')),
    judge(S, f, K, out) {
      if (S.unreal || S.past && 0) return; if (!d.trig.every((w) => S.str.includes(w))) return; if (!S.M.some((x) => x.entryId === f.owner) && !(S.carry && S.carry.id === f.owner)) return;
      const t = S.str.indexOf(d.trig[d.trig.length - 1]); if (/^[^、。]{0,4}(?:な(?:い|けれ|く)|ず|ぬ)/.test(S.str.slice(t + d.trig[d.trig.length - 1].length)) !== !!d.neg) return; S.o = { id: f.owner, how: S.M.some((x) => x.entryId === f.owner) ? 'subj' : 'carry', sure: S.M.some((x) => x.entryId === f.owner) ? 1 : 0.5 };
      outcomes(S.str).forEach((h) => { if (h.ax !== d.ax || h.e <= t) return; out(h.v === d.v ? 'same' : 'bad', Math.min(t, h.s), h.e); });
    },
  });
  /** 「三本そろわないと扉は開かない」 */
  const RE_NEED = re(`(${NUM})(本|つ|人|枚|個|冊|片|匹|頭)(?:とも|すべて|全部)?(?:が|を|の)?[^、。]{0,6}?(?:そろ|揃|集)(?:わ|え|め|ま)(?:ない|なけれ|ず|ねば|なく)`);
  const RE_OPENS = /開|使え|動|目覚|発動|外れ|解け|作れ|現れ/;
  const needFact = (d) => ({
    kind: '決まり', key: 'need:' + d.ctr, gate: re(d.ctr, ''),
    judge(S, f, K, out) {
      if (S.unreal || S.past || !RE_OPENS.test(S.str)) return; const has = S.M.some((x) => x.entryId === f.owner) || (K.selfWords[f.owner] && [...K.selfWords[f.owner]].some((w) => S.C.some((c) => !c.ent && c.c === w)) && S.near && S.near.has(f.owner)); if (!has) return;
      counts(S).forEach((x) => { if (x.ctr !== (d.ctr === '個' ? 'つ' : d.ctr) || x.nth) return; const aft = S.str.slice(x.e); if (x.n >= d.n) { if (/そろ|揃|集/.test(aft)) out('same', x.s, x.e); return; } if (/開かな|使えな|動かな|開けな|足り/.test(aft)) return; if (/^(?:の[^、。はがを]{1,8})?(?:だけで|のみで|で|さえあれば|あれば|で(?:も|は)?十分)/.test(aft)) { S.o = { id: f.owner, how: 'subj', sure: S.M.some((y) => y.entryId === f.owner) ? 1 : 0.6 }; out('bad', x.s, x.e); } });
    },
  });

  // ───── 組織 ─────
  const RE_BASE = /本部|拠点|本拠地?|根城|本店|本社|総本山|アジト|集まる|居を構え|本陣/;
  const baseFact = (pl) => ({
    kind: '拠点', key: 'base', gate: RE_BASE,
    judge(S, f, K, out) {
      if (S.unreal || S.past || /支部|支店|分室|出先|遠征|任務|訓練/.test(S.str) || !S.M.some((x) => x.entryId === f.owner)) return; const m = RE_BASE.exec(S.str);
      S.C.forEach((c, i) => { if (!c.ent || K.type(c.ent) !== 'place') return; const nx = S.str.slice(c.ce, c.ce + 12); if (!/^に(?:は|も)?(?:、)?(?:本部|拠点|本拠|根城|本店|本社|総本山|アジト|集まる|居を構え|本陣|あ[るり])/.test(nx) && !(/^(?:だ|である|に(?:あ|置))/.test(nx) && m.index < c.s)) return; S.o = { id: f.owner, how: 'subj', sure: 1 }; out(K.within(c.ent, pl) || K.within(pl, c.ent) ? 'same' : 'bad', c.s, c.ce); });
    },
  });
  const LEAD = '団長|隊長|部長|会長|代表|リーダー|頭領|首領|首長|総長|キャプテン|主将|ボス|盟主|指導者|社長|校長|院長|学長|総帥|族長|村長|町長|市長|当主|頭目|総裁|長';
  const leadFact = (who) => ({
    kind: '代表者', key: 'leader', gate: new RegExp(LEAD + '|率い'),
    judge(S, f, K, out) {
      if (S.unreal || S.past) return; const C = S.C; const P = (c) => c && c.ent && K.isPerson(c.ent);
      const tell = (id, s, e) => { S.o = { id: f.owner, how: 'pos', sure: 1 }; out(id === who ? 'same' : 'bad', s, e); };
      C.forEach((c, i) => {
        if (!c.ent && new RegExp(`^(?:${LEAD})$`).test(c.c)) { const p = C[i - 1]; if (!p || p.ent !== f.owner || p.brk || !/^の?$/.test(p.t)) return; const o = labelOf(S, c.s, c.ce, K); if (o && o.how !== 'carry') { const x = C.find((q) => q.ent === o.id); tell(o.id, Math.min(c.s, x ? x.s : c.s), Math.max(c.ce, x ? x.ce : c.ce)); } } else if (!c.ent && /[^ぁ-ん]長$/.test(c.c) && S.str.slice(c.s, c.ce) && K.byId[f.owner].name.endsWith(c.c.slice(0, -1)) && c.c.length > 2) { const o = labelOf(S, c.s, c.ce, K); if (o && o.how !== 'carry') tell(o.id, c.s, c.ce); }
        if (c.c === '率' && /^い/.test(c.t)) { const n = C[i + 1]; const p = C[i - 1]; if (p && P(p) && /^(?:が|の)/.test(p.p) && n && n.ent === f.owner) tell(p.ent, p.s, p.ce); else if (p && p.ent === f.owner && /^を/.test(p.p)) { if (P(n) && link(c)) tell(n.ent, n.s, n.ce); else { const q = C.slice(0, i).find((x) => P(x) && /^(?:は|が|も)/.test(x.p)); if (q && !/一部|小隊|隊を/.test(S.str)) tell(q.ent, q.s, q.ce); } } }
      });
    },
  });

  // ───── 生物 ─────
  const EATV = /[食喰]|むさぼ|貪|かじ|齧|平らげ|噛みちぎ|喰ら|啜|すす/;
  const FOODG = [['草', '草|若草|葉|木の実|果実|果物|苔|芽|花|野菜|穀物|麦|根'], ['肉', '肉|羊|獲物|家畜|牛|鹿|兎|人を|人間|魚|鳥|鼠|虫|血|旅人|馬|屍|死骸']];
  const dietFact = (g) => ({
    kind: '食べもの', key: 'diet', gate: /食|喰|むさぼ|貪|かじ|齧|平らげ|襲って|襲い/,
    judge(S, f, K, out) {
      if (S.unreal || S.past) return; const hit = (k, s, e) => { if (mine(S, s, f)) out(k === g ? 'same' : 'bad', s, e); };
      all(/肉食|草食|雑食/g, S.str).forEach((m) => { const k = m[0][0]; if (RE_NEGAFTER.test(S.str.slice(m.index + 2)) || k === '雑' && !mine(S, m.index, f)) return; if (k === '雑') out('bad', m.index, m.index + 2); else hit(k, m.index, m.index + 2); });
      verbs(S).forEach((h) => { if (!EATV.test(S.str.slice(h.s, h.e)) || h.cond || /食われ|喰われ|食べられ/.test(S.str.slice(h.s, h.e))) return; const o = h.objs.find((x) => /^(?:を|ばかり|しか|だけ|も)/.test(x.p) || /^は/.test(x.p) && !x.ent); if (!o) return; const w = o.w || o.c; const k = FOODG.find(([, r]) => new RegExp(`(?:${r})$`).test(w) || new RegExp(r).test(w)); if (!k) return; const s = S.C[o.i].s; if (h.neg) { if (k[0] === g && mine(S, h.vs, f)) out(/一切|決して|まったく|絶対/.test(S.str) || !h.past ? 'bad' : 'maybe', s, h.e); return; } if (mine(S, h.vs, f)) out(k[0] === g ? 'same' : 'bad', s, h.e); });
      if (g === '草') all(/襲(?:って|い|う|った)/g, S.str).forEach((m) => { const v = /を$/.test(S.str.slice(0, m.index)); if (v && mine(S, m.index, f)) out('bad', m.index, m.index + m[0].length); });
    },
  });
  const DAYW = '昼間|真昼|昼(?!食|寝|飯)|日中|白昼|朝の光|日の光|陽の光|日なた|日向|太陽の下'; const NIGHTW = '夜(?!明|空)|夜中|深夜|闇|月明かり|日が(?:沈|暮)|日没|宵|真夜中';
  const ACTV = /動(?!かな)|出(?:る|て|た|没)|狩|歩|走|飛|食|襲|現れ|うろつ|目を光|日なたぼっこ|跳|活動|目を覚ま|目覚め|あさ|さまよ|吠/; const RESTV = /眠|寝|休|じっと|こも|籠|動かな|出な|隠れ|潜/;
  const activeFact = (g) => ({
    kind: '活動する時間', key: 'active', gate: /昼|夜|日中|朝|闇|日[がな向の没]|陽|宵/,
    judge(S, f, K, out) {
      if (S.unreal || S.past) return;
      all(/夜行性|昼行性/g, S.str).forEach((m) => { if (RE_NEGAFTER.test(S.str.slice(m.index + 3)) || !mine(S, m.index, f)) return; out(m[0][0] === g ? 'same' : 'bad', m.index, m.index + 3); });
      if (/夜行性|昼行性/.test(S.str) || !S.M.some((x) => x.entryId === f.owner)) return;
      // 節ごとに、時間の言葉と動きの言葉を組にする（「昼間しか動かない霧狼は、日が沈むと巣にこもる」）
      const only = new RegExp(`(${DAYW}|${NIGHTW})(?:に)?(?:しか|だけ|のみ)`).exec(S.str); if (only) { if (!mine(S, only.index, f)) return; const k = new RegExp(`^(?:${NIGHTW})`).test(only[1]) ? '夜' : '昼'; const act = ACTV.test(S.str.slice(only.index)) || /動かな|出な/.test(S.str.slice(only.index)); if (act) out(k === g ? 'same' : 'bad', only.index, only.index + only[0].length); return; }
      all(re(`(${DAYW})|(${NIGHTW})`), S.str).forEach((m) => { const k = m[1] ? '昼' : '夜'; const cl = S.str.slice(m.index + m[0].length).split(/。/)[0]; const rest = RESTV.test(cl); const act = ACTV.test(cl); if (!rest && !act) return; if (!S.C.some((c) => c.ent === f.owner && /^(?:は|が|も)/.test(c.p))) return; S.o = { id: f.owner, how: 'subj', sure: 1 }; const first = rest && act ? cl.search(RESTV) < cl.search(ACTV) : rest; const k2 = first ? (k === '昼' ? '夜' : '昼') : k; if (k2 === g) out('same', m.index, m.index + m[0].length); else if (!first || /いつも|必ず|毎/.test(S.str)) out(/(?:する|出る|動く|狩る|る)(?:。|$)/.test(S.str) ? 'bad' : 'maybe', m.index, m.index + m[0].length); });
    },
  });
  const RE_HERD = /(群れを(?:作ら|なさ|組ま)(?:な|ず)|群れな|群れず|単独(?:で|行動|生活|性)|一(?:頭|匹|羽)で(?:暮ら|生き|狩)|孤独(?:な|を好))|(群れ(?!を離|から(?:はぐ|離)|に(?:は)?加わらな)(?:で|が|は|を|の|となって|て(?:い|暮)|る)|群れをな|大群)/g;
  const herdFact = (g) => ({
    kind: '群れ', key: 'herd', gate: /群|単独|一[頭匹羽]で|孤独/,
    judge(S, f, K, out) {
      if (S.unreal || S.past || /群れ(?:から|を)(?:はぐ|離|追)|群れに加わらな/.test(S.str)) return;
      all(RE_HERD, S.str).forEach((m) => { const h = m[1] ? -1 : 1; if (!m[1] && /^(?:人|羊|牛|馬|鳥|魚|鹿)?/.test('') && 0) return; if (!mine(S, m.index, f)) return; out(h === g ? 'same' : h < 0 && !/ない|ず|好|性|いる|生活/.test(S.str.slice(m.index)) ? 'maybe' : 'bad', m.index, m.index + m[0].length); });
    },
  });
  const lifeFact = (d, word) => ({
    kind: '寿命', key: 'life', gate: /寿命|生き|命/,
    judge(S, f, K, out) {
      if (S.unreal || S.past) return; const who = () => (word ? S.str.includes(word) && (S.o = { id: '', how: 'pos', sure: 1 }) : S.M.some((x) => x.entryId === f.owner) && (S.o = { id: f.owner, how: 'pos', sure: 1 })); if (!who()) return;
      if (word) { const k = S.str.indexOf(word); const r = S.str.slice(k + word.length); if (!/^(?:たち|族)?(?:の|は|も)[^。]{0,10}?(?:寿命|生き)/.test(r)) return; }
      spans(S).forEach((h) => { if (!/^年/.test(h.u)) return; const b = S.str.slice(Math.max(0, h.s - 14), h.s); const aft = S.str.slice(h.e); if (!/寿命/.test(b) && !/^(?:も|ほど|以上|近く|を超え|あまり|余り|くらい)?(?:の寿命|は?生き(?:る|ら)|の命|しか生き)/.test(aft)) return; out(near(h, d, 0.3) ? 'same' : 'bad', h.s, h.e); });
    },
  });
  const RE_WEAK = /弱点(?:は|が|も)?(?:、)?([^、。はが]{1,12}?)(?:だ|で|の|と|に|。|$|、)|([^、。はがをにで]{1,12}?)(?:が|こそ)(?:、)?(?:[^、。]{0,6}の)?(?:唯一の)?弱点|([^、。はがをにで]{1,10}?)に(?:は)?(?:めっぽう|とても|極端に)?弱い|([^、。はがをにで]{1,10}?)を(?:ひどく|何より)?(?:嫌|恐れ(?!な|ず)|怖が(?!ら))/g;
  const RE_BRAVE = /([^、。はがをにで]{1,10}?)(?:を(?:まったく|少しも|まるで)?(?:ものとも(?:し|せ)|恐れ(?:な|ず)|怖がら|苦にし?(?:な|ず))|に(?:は)?(?:強い|ひるま|平気|びくとも)|(?:は|が|も)(?:まったく|少しも)?(?:効か|通じ|きか))/g;
  const weakFact = (words) => ({
    kind: '弱点', key: 'weak', gate: /弱|嫌|恐れ|怖が|ものとも|苦に|効か|きか|通じ|強い|ひるま|平気|びくとも/,
    judge(S, f, K, out) {
      if (S.unreal || S.past) return; const fit = (w) => words.some((x) => sameHead(x, w) || w.includes(x) || x.includes(w) || norm(x).slice(-1) === norm(w).slice(-1) && /[一-龠]/.test(norm(w).slice(-1)) && !/[力物者]$/.test(w)); const clean = (w) => w.replace(/^(?:その|この|あの|実は|意外にも|ただ)/, '').replace(/^.*(?:は|の)(?=[^のは]+$)/, '');
      all(RE_WEAK, S.str).forEach((m) => { const raw = m[1] || m[2] || m[3] || m[4]; const w = clean(raw); if (!/[一-龠ァ-ヴ]/.test(w) || /何|どこ|誰|これ|それ/.test(raw)) return; const s = m.index + m[0].indexOf(raw) + raw.length - w.length; if (!mine(S, s, f) && !(S.M.some((x) => x.entryId === f.owner))) return; S.o = S.o && S.o.id === f.owner ? S.o : { id: f.owner, how: 'pos', sure: 1 }; if (RE_NEGAFTER.test(S.str.slice(s + w.length))) { if (fit(w)) out('bad', s, s + w.length); return; } out(fit(w) ? 'same' : m[4] ? 'maybe' : 'bad', s, s + w.length); });
      all(RE_BRAVE, S.str).forEach((m) => { const w = clean(m[1]); if (!fit(w) || !mine(S, m.index + m[0].length - 1, f)) return; out('bad', m.index + m[1].length - w.length, m.index + m[0].length); });
    },
  });
  const HAB = [['森', '森|林|樹海|密林|ジャングル'], ['砂漠', '砂漠|砂丘'], ['山', '山|山脈|峰|高山|岩山|火山'], ['海', '海|海底|深海|沖|入り江'], ['川', '川|河|滝'], ['湖', '湖|池|沼|湿地'], ['洞窟', '洞窟|洞穴|地底|地下|迷宮'], ['草原', '草原|平原|野原|高原'], ['空', '空|雲の上'], ['街', '街|町|村|人里|都'], ['雪原', '雪原|氷原|氷河|北極']];
  const habOf = (w) => { const x = String(w || ''); let b = null; HAB.forEach(([k, l]) => l.split('|').forEach((y) => { if (x.endsWith(y) && (!b || y.length > b[1])) b = [k, y.length]; })); return b ? b[0] : null; };
  const RE_LIVE = /^(?:に|で)(?:は|も|だけ|のみ)?(?:、)?(?:[^、。]{0,4})?(?:棲|住|すむ|すん|生息|巣く|巣を|ひそ|潜|暮ら|群れ)/;
  const habFact = (d) => ({
    kind: 'すみか', key: 'habitat', gate: /棲|住|すむ|すん|生息|巣|ひそ|潜|暮ら/,
    judge(S, f, K, out) {
      if (S.unreal || S.past) return;
      S.C.forEach((c, i) => { const rest = S.str.slice(c.ce); if (!RE_LIVE.test(rest)) return; const cl = c.ent ? habOf(K.name(c.ent)) || habOf(K.byId[c.ent].fields.kind) : habOf(c.c); if (!cl && !(c.ent && K.type(c.ent) === 'place')) return; const v = S.str.slice(c.ce).search(/棲|住|す[むん]|生息|巣|ひそ|潜|暮ら/) + c.ce; if (!mine(S, v, f)) return; const ok = (c.ent && d.places.some((p) => K.within(c.ent, p) || K.within(p, c.ent))) || (cl && d.cls.includes(cl)) || (!cl && !d.places.length); let s = c.s; if (i > 0 && link(S.C[i - 1]) && !S.C[i - 1].ent) s = S.C[i - 1].s; out(ok ? 'same' : 'bad', s, c.ce); });
    },
  });
