/*
 * 照合（js/crosscheck.js）の試験に使う、架空の作品の設定
 *   A … 剣と魔法の世界（月が2つ・独自の暦とお金・地図つき）　B … 現代の日本の学校　C … 地球ではない惑星　D … 現代と異世界（時間の進み方が違う）
 */
'use strict';
const entry = (type, id, name, fields, more) => Object.assign({ id, type, name, reading: '', aliases: [], fields: fields || {}, custom: [], relations: [], appear: {}, notes: '' }, more || {});
const kv = (...pairs) => pairs.map(([k, v]) => ({ k, v }));
const blankRules = () => ({ ng: [], style: [], world: '', narrator: 'auto', currency: { units: [], yen: 0, prices: [], note: '' }, units: { list: [], note: '' }, calendar: { era: '', yearNote: '', months: [], weekdays: [], noWeek: false, noClock: false, timeNote: '' }, tech: { preset: '', cats: [], loanwords: false, allow: '', extra: '' }, bible: {}, setting: null });

const A = {
  title: '星降る王国', chapters: [{}, {}, {}],
  entries: [
    entry('character', 'rio', 'リオ・アルベイン', { role: '主人公・見習い騎士', gender: '男', age: '16', birthday: '花の月三日', height: '168cm', firstPerson: '僕', hair: '栗色の短髪', eyes: '緑', looks: '左の頬に小さな傷がある。細身で小柄', personality: 'まっすぐで無鉄砲。甘いものが苦手', background: '北の村ノルデの生まれ。六歳のとき雪崩で両親を亡くした。泳げない', goal: '一人前の騎士になること', origin: 'native' },
      { aliases: ['リオ'], custom: kv(['利き手', '左利き'], ['好物', '焼き魚'], ['武器', '父の形見の片手剣']), relations: [{ targetId: 'serena', kind: 'friend', calls: 'セレナ', note: '幼なじみ' }, { targetId: 'gald', kind: 'mentor', calls: 'ガルド師匠／師匠', note: '師匠' }, { targetId: 'mina', kind: 'family', calls: 'ミーナ', note: '妹' }] }),
    entry('character', 'serena', 'セレナ・ヴァルト', { role: 'ヒロイン', gender: '女', age: '17', birthday: '霧の月十日', height: '160cm', firstPerson: '私', speech: '「〜わよ」「〜なさい」と強気な口調', hair: '銀色のロングヘア', eyes: '青', looks: '右の耳に赤い耳飾り', personality: '怖がり。酒が飲めない', background: '王都の商家の一人娘。母は早くに亡くなった' },
      { aliases: ['セレナ'], relations: [{ targetId: 'rio', kind: 'friend', calls: 'リオ', note: '幼なじみ' }] }),
    entry('character', 'gald', 'ガルド', { role: '師匠', gender: '男', age: '52', height: '190cm', firstPerson: '俺', hair: '灰色の短髪', eyes: '黒', looks: '右目に眼帯。左腕は義手。大柄', personality: '口は悪いが面倒見がいい。酒好き', background: '元王国騎士団副団長。妻と娘がいる' },
      { appear: { from: 1, until: 2, reason: '死亡' }, relations: [{ targetId: 'rio', kind: 'mentor', calls: '小僧／リオ', note: '弟子' }] }),
    entry('character', 'mina', 'ミーナ', { gender: '女', age: '12', firstPerson: 'あたし', hair: '栗色の三つ編み', eyes: '緑', personality: '人見知り。犬が苦手' }, { custom: kv(['特技', '裁縫']), relations: [{ targetId: 'rio', kind: 'family', calls: 'お兄ちゃん', note: '兄' }] }),
    entry('character', 'balt', 'バルト', { role: '王国騎士団の団長', gender: '男', age: '45', firstPerson: '私', hair: '金髪', eyes: '青', personality: '無口で冷静', background: '独身。平民の出' }),
    entry('character', 'aira', 'アイラ', { gender: '女', age: '213', firstPerson: '私', hair: '金髪', eyes: '翠', looks: 'とがった耳。背が高い', personality: '嘘をつかない。肉を食べない' }, { custom: kv(['種族', 'エルフ'], ['職業', '星読み']) }),
    entry('place', 'elmina', 'エルミナ王国', { kind: '国', climate: '温暖。北部に山脈', population: '五十万人' }),
    entry('place', 'rune', '王都ルーネ', { kind: '都市', parent: 'elmina', climate: '冬でも雪は降らない', population: '三万人', desc: '城壁に囲まれた鐘楼の街。門は四つ。王国の中央にある' }, { aliases: ['ルーネ', '王都'] }),
    entry('place', 'norde', 'ノルデ村', { kind: '村', parent: 'elmina', climate: '冬は雪に閉ざされる', population: '二百人', desc: '王都の北。山のふもとにある' }, { aliases: ['ノルデ'] }),
    entry('place', 'seira', '港町セイラ', { kind: '港町', parent: 'elmina', desc: '王都の南にある。王都から馬車で三日。白い灯台が目印' }, { aliases: ['セイラ'] }),
    entry('place', 'forest', '黒霧の森', { kind: '森', parent: 'elmina', desc: '王都の東に広がる。一年中霧が晴れない' }),
    entry('place', 'luft', 'ルフト山', { kind: '山', desc: '標高三千メートル。頂に古い神殿がある' }),
    entry('place', 'garan', 'ガラン帝国', { kind: '国', desc: '西の大国。皇帝が治める' }),
    entry('term', 'stone', '星晶石', { kind: '鉱石', desc: '星の光を蓄える青い鉱石', rule: '感情が高ぶると光る。砕くと力を失う' }),
    entry('term', 'key', '封印の鍵', { kind: 'アイテム', desc: '古い扉を開く三本の銀の鍵', rule: '三本そろわないと扉は開かない' }),
    entry('term', 'warp', '転移の術', { kind: '魔法', desc: '離れた場所へ一瞬で移る術', rule: '一日に一度しか使えない。生き物は運べない' }),
    entry('org', 'knights', '王国騎士団', { kind: '騎士団', base: 'rune', leader: 'balt', members: '総勢三百人。五つの隊に分かれる', desc: '制服は紺色' }, { aliases: ['騎士団'] }),
    entry('org', 'stars', '星読みの会', { kind: '学者の集まり', base: 'seira', leader: 'aira', desc: '星の動きから未来を読む' }),
    entry('creature', 'wolf', '霧狼', { kind: '魔獣', habitat: '黒霧の森', diet: '肉食', lifespan: '二十年ほど', length: '三歩', looks: '灰色の毛並みに赤い瞳', ability: '霧を吐いて姿を隠す', weakness: '強い光', active: '夜行性', social: '十頭ほどの群れで暮らす' }),
    entry('creature', 'dragon', '黒竜', { kind: '古竜', habitat: '北の山脈', diet: '星晶石を食べる', lifespan: '千年', length: '五十歩', looks: '黒い鱗。後ろへ反った二本の角。金色の目', ability: '黒い炎を吐く。空を飛ぶ', weakness: '氷', rarity: '世界に一頭だけ' }),
    entry('creature', 'deer', '苔鹿', { kind: '獣', habitat: '黒霧の森', diet: '草食', active: '昼行性', social: '単独で暮らす', looks: '角に苔が生えている', desc: 'おとなしく、人を襲わない' }),
  ],
  rules: Object.assign(blankRules(), {
    world: '剣と魔法の中世風の世界。火薬・電気・機械はない。',
    currency: { units: [{ name: '金貨', value: 10000 }, { name: '銀貨', value: 100 }, { name: '銅貨', value: 1 }], yen: 100, note: '', prices: [{ item: 'パン1個', price: '銅貨2枚' }, { item: '宿1泊（食事つき）', price: '銀貨1枚' }, { item: '剣1振り', price: '銀貨30枚' }, { item: '馬1頭', price: '金貨2枚' }] },
    units: { list: [{ kind: 'length', name: '歩', amount: 0.75 }, { kind: 'length', name: '里', amount: 4000 }, { kind: 'weight', name: '斤', amount: 600 }], note: '' },
    calendar: { era: '王国暦', yearNote: '一年は十二の月。年の初めは雪解けの頃', months: ['雪解けの月', '芽吹きの月', '花の月', '若葉の月', '雨の月', '陽の月', '星の月', '実りの月', '収穫の月', '紅葉の月', '霧の月', '白の月'], weekdays: [], noWeek: true, noClock: true, timeNote: '一日を十二の鐘で数える（一の鐘＝日の出）' },
    tech: { preset: 'medieval', cats: ['electric', 'vehicle', 'firearm', 'clock', 'record', 'material', 'medicine', 'paper'], loanwords: false, allow: '', extra: '' },
    bible: { magic: '星晶石を使い、詠唱して発動する。死者を生き返らせることはできない。無詠唱の魔法はない。', religion: '星の女神をあがめる。祈りは一日に三回。', politics: '王が治める。奴隷はいない。', races: 'エルフの寿命は千年。ドワーフは百年前に滅びた。', life: '一日二食。床に座って食べる。', law: '夜の外出は禁じられている。', manners: '王には「陛下」と呼びかける。' },
    setting: { kind: 'isekai', name: 'エルミナ', moons: 2, moonNames: '白月・紅月', suns: 1, sunColor: '白', dayHours: 26, yearDays: 400, seasons: 'yes', tempC: 14, gravity: 1, size: 1, atmosphere: 'earth', pressure: 1, water: 'sea', noEarth: true },
  }),
  timeline: [
    { when: '王国暦300年 秋', title: '王都の大火', place: 'rune', desc: '七日間燃え続けた' },
    { when: '王国暦312年 花の月三日', title: 'リオが生まれる', place: 'norde', desc: '' },
    { when: '王国暦318年 冬', title: 'ノルデの雪崩', place: 'norde', desc: 'リオの両親が死ぬ' },
    { when: '王国暦320年 春', title: 'リオとセレナが出会う', place: 'rune', desc: '' },
    { when: '王国暦325年 夏', title: '魔王戦争が始まる', desc: '' },
    { when: '王国暦327年 秋', title: '魔王戦争が終わる', desc: '' },
    { when: '王国暦328年 春', title: '星降りの夜', desc: '', now: true },
    { when: 'その三日後', title: 'ガルドが死ぬ', place: 'forest', desc: '' },
  ],
  timelineRows: [],
  maps: [{ id: 'm1', name: 'エルミナ全図', gw: 100, gh: 100, cell: 10, style: { kmPerCell: 4 }, stamps: [{ a: 'city', x: 500, y: 500, entryId: 'rune' }, { a: 'village', x: 500, y: 200, entryId: 'norde' }, { a: 'port', x: 500, y: 800, entryId: 'seira' }, { a: 'forest', x: 700, y: 500, entryId: 'forest' }, { a: 'mountain', x: 300, y: 250, entryId: 'luft' }], areas: [], labels: [], lines: [] }],
};

const B = {
  title: '放課後の約束', chapters: [{}, {}, {}],
  entries: [
    entry('character', 'kenta', '佐藤健太', { role: '主人公', gender: '男', age: '17', birthday: '7月15日', height: '175cm', firstPerson: '俺', hair: '黒の短髪', eyes: '茶色', looks: '日に焼けた肌。右ひざに手術の跡', personality: '負けず嫌い。早起きが苦手', background: '母と二人暮らし。父は六年前に病気で亡くなった。桜ヶ丘高校の二年生', origin: 'native' },
      { aliases: ['健太', '佐藤'], custom: kv(['部活', 'サッカー部'], ['血液型', 'A型'], ['アレルギー', '猫'], ['好きな食べ物', 'カレー'], ['通学', '自転車']), relations: [{ targetId: 'misaki', kind: 'friend', calls: '鈴木', note: '同級生' }] }),
    entry('character', 'misaki', '鈴木美咲', { role: 'ヒロイン', gender: '女', age: '16', birthday: '12月24日', height: '158cm', firstPerson: '私', hair: '茶色のボブ', eyes: '茶色', looks: '赤い縁の眼鏡', personality: '人前で話すのが得意。辛いものが好き', background: 'アメリカ育ちの帰国子女。英語が話せる。兄が一人いる' },
      { aliases: ['美咲', '鈴木'], custom: kv(['部活', '演劇部'], ['血液型', 'O型']) }),
    entry('character', 'takahashi', '高橋誠', { role: '担任', gender: '男', age: '38', firstPerson: '私', hair: '黒髪', personality: '温厚', background: '数学の教師。結婚して娘が二人いる' }, { aliases: ['高橋先生', '高橋'] }),
    entry('place', 'school', '桜ヶ丘高校', { kind: '学校', population: '生徒六百人', desc: '駅から歩いて十五分。三階建ての校舎。制服は紺のブレザー。屋上は立ち入り禁止' }),
    entry('place', 'cafe', '喫茶店「木漏れ日」', { kind: '店', desc: '駅の北口にある。定休日は水曜日。席は十二席' }, { aliases: ['木漏れ日'] }),
    entry('org', 'soccer', 'サッカー部', { kind: '部活', members: '部員は二十三人', leader: 'kenta', desc: '練習は月・水・金' }),
  ],
  rules: Object.assign(blankRules(), { setting: { kind: 'japan', name: '' }, bible: { life: '学校は二学期制。給食はない。' } }),
  timeline: [
    { when: '2019年3月', title: '健太の父が亡くなる', desc: '' },
    { when: '2024年4月', title: '高校に入学', desc: '' },
    { when: '2025年4月', title: '美咲が転校してくる', place: 'school', desc: '' },
    { when: '2025年8月10日', title: '県大会の決勝で敗れる', desc: 'PK戦のすえ' },
    { when: '2025年9月', title: '文化祭の準備が始まる', desc: '', now: true },
    { when: '2025年11月3日', title: '文化祭', place: 'school', desc: '' },
  ],
  timelineRows: [], maps: [],
};

const C = {
  title: '赤い星の測量士', chapters: [{}],
  entries: [
    entry('character', 'noa', 'ノア', { role: '主人公', gender: '女', age: '29', firstPerson: 'わたし', hair: '白い短髪', eyes: '灰色', looks: '右手の薬指がない', background: '地球の月面基地で育った' }, { custom: kv(['階級', '一等測量士']) }),
    entry('character', 'k7', 'ケイ', { role: '相棒', gender: '決まっていない', age: '4', looks: '四本の腕を持つロボット。単眼', personality: '冗談を言わない' }, { custom: kv(['型番', 'K-7']) }),
    entry('place', 'base', '第三基地', { kind: '基地', population: '四十二人', desc: '地下三層。赤道の近くにある' }),
    entry('creature', 'worm', '砂潜り', { kind: '蠕虫', diet: '砂の中の微生物', length: '20m', looks: '白い体。目はない', ability: '砂の中を泳ぐ', social: '群れない', active: '夜だけ地上に出る' }),
  ],
  rules: Object.assign(blankRules(), { setting: { kind: 'planet', name: 'ヘリオス', gravity: 0.5, size: 0.7, moons: 0, suns: 2, sunColor: '赤', dayHours: 10, yearDays: 900, seasons: 'no', tempC: -20, atmosphere: 'no-oxygen', pressure: 0.6, water: 'none', noEarth: false } }),
  timeline: [{ when: '入植12年', title: '砂嵐で第一基地が埋まる', desc: '' }, { when: '入植30年', title: 'ノアが着任する', desc: '', now: true }], timelineRows: [], maps: [],
};

const D = {
  title: '一日だけの勇者', chapters: [{}],
  entries: [
    entry('character', 'yuto', '田中悠斗', { role: '主人公', gender: '男', age: '31', firstPerson: '俺', hair: '黒髪', eyes: '黒', background: '会社員。妻と離婚した', origin: 'transfer', originWorld: '現代の日本（会社員）', arrival: '2025年6月' }, { aliases: ['悠斗', '田中'] }),
    entry('character', 'elsa', 'エルザ', { gender: '女', age: '24', hair: '赤毛', eyes: '金色', role: '女王' }),
    entry('place', 'isekai', 'リーデル王国', { kind: '国' }),
  ],
  rules: Object.assign(blankRules(), { setting: { kind: 'isekai', name: 'リーデル', moons: 1, suns: 1, dayHours: 24, yearDays: 365, seasons: 'yes' } }),
  timelineRows: [{ id: 'r1', name: '現代' }, { id: 'r2', name: '異世界', pace: { base: 1, baseUnit: 'd', own: 1, ownUnit: 'y' } }],
  timeline: [
    { when: '2025年6月1日', title: '悠斗が召喚される', row: 'r1', sync: 's1' }, { when: '聖暦500年', title: '悠斗が王国に現れる', row: 'r2', sync: 's1' },
    { when: '聖暦503年', title: '魔王を倒す', row: 'r2', now: true }, { when: '2025年6月4日', title: '悠斗が帰ってくる', row: 'r1' },
  ],
  maps: [],
};

module.exports = { A, B, C, D };
