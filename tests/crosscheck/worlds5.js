/*
 * 照合の試験に使う、架空の作品の設定（その5）。一覧の作りを直したあとに書いたもの。書いてから、一度だけはかる
 *   Q … 追われた令嬢と北の砦　R … 夜の街の、記憶を消す係（現代の異能もの）　S … 終わった世界の郵便配達　T … 坂の上の動物病院（現代の日常もの）
 */
'use strict';
const entry = (type, id, name, fields, more) => Object.assign({ id, type, name, reading: '', aliases: [], fields: fields || {}, custom: [], relations: [], appear: {}, notes: '' }, more || {});
const kv = (...pairs) => pairs.map(([k, v]) => ({ k, v }));
const blankRules = () => ({ ng: [], style: [], world: '', narrator: 'auto', currency: { units: [], yen: 0, prices: [], note: '' }, units: { list: [], note: '' }, calendar: { era: '', yearNote: '', months: [], weekdays: [], noWeek: false, noClock: false, timeNote: '' }, tech: { preset: '', cats: [], loanwords: false, allow: '', extra: '' }, bible: {}, setting: null });

const Q = {
  title: '追われた令嬢は北の砦で冬を越す', chapters: [{}],
  entries: [
    entry('character', 'clarice', 'クラリス', { role: '主人公。公爵家の令嬢。婚約を破棄されて、北へ追われた', gender: '女', age: '18', height: '165cm', firstPerson: 'わたくし', hair: '銀色の巻き毛', eyes: '紫', looks: '左手の薬指に火傷のあとがある', personality: '強がり。ひとりごとが多い。人に頼るのが下手', background: '前世は図書館の司書。三人きょうだいの末っ子。刺繍が得意。馬に乗れない', origin: 'reborn' }, { custom: kv(['好きなもの', '焼き林檎'], ['苦手なもの', '犬']) }),
    entry('character', 'bernard', 'ベルナルト', { role: '辺境伯。砦のあるじ', gender: '男', age: '29', height: '190cm', firstPerson: '俺', hair: '黒の短髪', eyes: '灰色', looks: '左の頬に刀傷がある', personality: '寡黙。感情が顔に出ない。甘党', background: '独身。両親はすでに亡い。妹が一人いる。字が汚い' }),
    entry('character', 'matilda', 'マチルダ', { role: 'クラリスの侍女', gender: '女', age: '45', firstPerson: '私', hair: '赤毛', looks: '眼鏡をかけている', personality: '世話好き。早口', background: '未亡人。元は料理人。左利き' }),
    entry('character', 'edgar', 'エドガー', { role: '王太子。クラリスの元の婚約者', gender: '男', age: '20', firstPerson: '私', hair: '金髪', eyes: '青', personality: '優柔不断。外面がいい', background: '母は側妃。酒に弱い。剣は苦手' }, { relations: [{ targetId: 'clarice', kind: 'other', calls: 'クラリス嬢', note: '' }] }),
    entry('place', 'fort', '氷壁の砦', { kind: '砦', population: '二百人', climate: '夏でも雪が残る', desc: '王都から馬車で二十日。門は南側に一つだけ。図書室がある。浴場はない' }, { aliases: ['砦'] }),
    entry('place', 'arlen', '王都アーレン', { kind: '都', desc: '海はない。運河が街を分けている。王宮は白い石造り' }, { aliases: ['王都'] }),
    entry('term', 'ring', '誓約の指輪', { kind: '魔道具', desc: '銀の輪に黒い石がはまっている', rule: 'はめた者は嘘をつけない。外せるのは、はめた相手だけ' }, { aliases: ['指輪'] }),
    entry('org', 'guard', '北方守備隊', { kind: '軍隊', base: 'fort', leader: 'bernard', members: '二百人', desc: '制服は濃い緑。女の兵もいる' }, { aliases: ['守備隊'] }),
    entry('creature', 'bear', '氷熊', { kind: '魔獣', looks: '青白い毛', habitat: '氷原', diet: '魚', weakness: '塩', active: '夜行性', desc: '冬眠しない' }),
  ],
  rules: Object.assign(blankRules(), { currency: { units: [{ name: '銀貨', value: 1 }, { name: '金貨', value: 20 }], yen: 1000, note: '', prices: [] }, calendar: Object.assign(blankRules().calendar, { era: '聖歴' }), bible: { magic: '魔法を使えるのは王族だけ。', politics: '平民は苗字を持たない。' }, setting: { kind: 'isekai', name: '', moons: 2, suns: 1, dayHours: 24, yearDays: 365, seasons: 'yes', noEarth: false } }),
  timeline: [
    { when: '聖歴801年 春', title: 'クラリスと王太子の婚約が決まる', desc: '' }, { when: '聖歴809年 6月', title: '王太子がクラリスとの婚約を破棄する', place: 'arlen', desc: '' }, { when: '聖歴809年 7月', title: 'クラリスが砦に着く', place: 'fort', desc: '' },
    { when: '聖歴809年 12月', title: '氷熊の群れが砦を襲う', place: 'fort', desc: '', now: true }, { when: '聖歴810年 春', title: 'クラリスの疑いが晴れる', desc: '' },
  ],
  timelineRows: [], maps: [],
};

const R = {
  title: '午前零時の消しゴム', chapters: [{}],
  entries: [
    entry('character', 'shuji', '久我秋司', { role: '主人公。忘却課の夜勤', gender: '男', age: '24', firstPerson: '俺', hair: '黒髪。いつも寝ぐせがついている', looks: '左耳にピアスをしている', personality: 'めんどくさがり。約束は守る', background: '大学を中退した。一人暮らし。祖父に育てられた。運転免許を持っていない' }, { aliases: ['秋司'], custom: kv(['好きなもの', '缶コーヒー']) }),
    entry('character', 'hotaru', '日比野蛍', { role: '秋司の相棒', gender: '女', age: '19', firstPerson: 'あたし', hair: '茶色のショートカット', looks: 'いつも黄色いレインコートを着ている', personality: '怖いもの知らず。泣き虫', background: '双子の姉がいる。高所恐怖症。大食い' }, { aliases: ['蛍'] }),
    entry('character', 'saeki', '佐伯', { role: '忘却課の課長', gender: '女', age: '41', firstPerson: '私', hair: '白髪まじりの長い髪', looks: '右足が義足', personality: '冷静', background: '元刑事。娘が一人いる。離婚している。禁煙中' }),
    entry('character', 'guide', '案内人', { role: '敵。影を操る', gender: '男', speech: '丁寧な言葉づかい', looks: '黒い帽子をかぶっている。影がない', personality: '物腰がやわらかい', background: '影から影へ移ることができる。明るい光に弱い' }),
    entry('place', 'saginuma', '鷺沼市', { kind: '市', population: '十二万人', desc: '海ぞいの街。地下鉄はない。市の花は桔梗' }),
    entry('place', 'nocturne', '喫茶ノクターン', { kind: '喫茶店', parent: 'saginuma', desc: '夜だけ開いている。店主は双子の老人。席はカウンターだけ' }, { aliases: ['ノクターン'] }),
    entry('org', 'oblivion', '忘却課', { kind: '市役所の秘密の部署', members: '六人', desc: '市役所の地下三階にある。活動は夜の零時から四時まで。名刺はない' }),
    entry('term', 'eraser', '消しゴム', { kind: '道具', desc: '白くて四角い石', rule: '消せるのは、直前の一時間の記憶だけ。同じ人には二度使えない' }),
    entry('creature', 'kasumi', '霞喰い', { kind: '怪異', looks: '煙のような体。目が三つある', diet: '人の記憶', weakness: '鏡', active: '雨の夜に出る', desc: '声を出さない。犬くらいの大きさ' }),
  ],
  rules: Object.assign(blankRules(), { bible: { magic: '怪異は写真に写らない。' }, setting: { kind: 'japan', name: '', moons: 1, suns: 1, dayHours: 24, yearDays: 365, seasons: 'yes', noEarth: false } }),
  timeline: [
    { when: '2008年 12月', title: '秋司の両親が事故で死ぬ', desc: '' }, { when: '2023年 4月', title: '秋司が忘却課に入る', desc: '' }, { when: '2025年 6月', title: '蛍が秋司の相棒になる', desc: '' },
    { when: '2025年 9月14日', title: '駅前で停電が起きる', place: 'saginuma', desc: '', now: true },
  ],
  timelineRows: [], maps: [],
};

const S = {
  title: '灰の街の郵便配達', chapters: [{}],
  entries: [
    entry('character', 'towa', 'トワ', { role: '主人公。郵便配達', gender: '女', age: '17', firstPerson: '私', hair: '灰色のおさげ', eyes: '右が金、左が青', looks: '父の大きなコートを着ている', personality: '律儀。方向感覚がいい', background: '両親は行方不明。字は祖母に習った。自転車で手紙を配っている。歌が下手' }, { custom: kv(['持ち物', '折りたたみナイフ']) }),
    entry('character', 'sengoku', 'センゴク', { role: '元兵士', gender: '男', age: '61', firstPerson: '俺', looks: '左腕がない', personality: 'ぶっきらぼう', background: '元は戦車乗り。犬を飼っている。目が悪い。酒は飲まない' }),
    entry('character', 'nana', 'ナナ', { role: 'トワの旅の仲間', race: 'ロボット', looks: '丸い頭。体は水色に塗られている', speech: 'ですます調', personality: '心配性', background: '作られてから八十年たつ。水に弱い。太陽の光で動く' }),
    entry('place', 'ninth', '第九駅', { kind: '集落', population: '四十人', desc: '地下鉄の駅の跡に、人が住んでいる。電気がつくのは一日に二時間だけ。井戸が一つある' }),
    entry('place', 'towertown', '塔の街', { kind: '街', desc: '川の中州にある。第九駅から歩いて五日。まわりを壁で囲まれている。入るには通行証がいる' }),
    entry('term', 'ashday', '灰の日', { kind: '天気', desc: '空から灰が降る日。十日に一度くらい来る。外に出るときはマスクがいる' }),
    entry('term', 'blue', '青い封筒', { kind: '手紙', desc: '封蝋は赤。差出人の名前はない' }),
    entry('org', 'post', '郵便局', { kind: '配達人の集まり', members: '五人', desc: '局長はいない。目印は赤い腕章。手紙の中身は読まない決まり' }),
    entry('creature', 'rust', '錆犬', { kind: '機械の獣', looks: '赤く錆びた体。四本足', weakness: '磁石', social: '群れない', active: '昼行性', desc: '音に集まる。泳げない。牛くらいの大きさ' }),
  ],
  rules: Object.assign(blankRules(), { calendar: Object.assign(blankRules().calendar, { era: '灰暦' }), bible: { life: 'お金はない。物と物を交換する。電話は使えない。', geography: '一年じゅう寒い。' }, setting: { kind: 'earth', name: '', moons: 1, suns: 1, dayHours: 24, yearDays: 365, seasons: 'no', noEarth: false } }),
  timeline: [
    { when: '灰暦1年', title: '大崩落が起きる', desc: '' }, { when: '灰暦27年', title: 'トワの両親が旅に出る', desc: '' }, { when: '灰暦29年', title: 'トワが配達をはじめる', desc: '' },
    { when: '灰暦32年 秋', title: '青い封筒が届く', place: 'ninth', desc: '', now: true },
  ],
  timelineRows: [], maps: [],
};

const T = {
  title: '坂の上どうぶつ病院', chapters: [{}],
  entries: [
    entry('character', 'kaede', '小田切かえで', { role: '主人公。獣医', gender: '女', age: '34', firstPerson: '私', hair: '黒髪をひとつに結んでいる', looks: '腕に猫のひっかき傷がある', personality: 'おおざっぱ。早起き。涙もろい', background: '祖父の代から続く病院の三代目。独身。猫アレルギー' }, { aliases: ['かえで'], custom: kv(['苦手なもの', '納豆']) }),
    entry('character', 'jun', '三浦潤', { role: '動物看護師', gender: '男', age: '26', height: '185cm', firstPerson: '僕', hair: '茶髪', looks: 'そばかすがある', personality: '几帳面。声が大きい', background: '子どものころはサッカー選手を目指していた。実家は北海道の酪農家。虫が苦手' }, { aliases: ['潤'], custom: kv(['好きな飲み物', '紅茶']) }),
    entry('character', 'gen', '源さん', { role: '常連の老人', gender: '男', age: '78', firstPerson: 'おれ', looks: '杖をついている', personality: '話好き。ケチ', background: '元は大工。妻と二人で暮らしている。耳が遠い' }),
    entry('character', 'yui', '由衣', { role: '小学四年生', gender: '女', age: '10', firstPerson: 'わたし', hair: '二つ結び', personality: '恥ずかしがりや', background: '春に転校してきたばかり。父と二人で暮らしている。絵がうまい' }, { relations: [{ targetId: 'kaede', kind: 'other', calls: 'かえで先生', note: '' }] }),
    entry('creature', 'mugi', 'ムギ', { kind: '柴犬', looks: '赤茶の毛。尻尾が短い', lifespan: '', desc: '病院の看板犬。オス。十二歳。左目が見えない。雷が怖い' }),
    entry('place', 'clinic', '坂の上どうぶつ病院', { kind: '動物病院', parent: 'shiomi', desc: '木造の二階建て。診察室は二つ。休診日は水曜。入院できるのは十匹まで。駐車場は三台' }, { aliases: ['病院'] }),
    entry('place', 'shiomi', '汐見町', { kind: '町', climate: '冬も雪は降らない', desc: '海と山にはさまれた町。電車は一時間に一本。コンビニは一軒だけ' }),
  ],
  rules: Object.assign(blankRules(), { currency: { units: [{ name: '円', value: 1 }], yen: 1, note: '', prices: [{ item: '診察料', price: '1500円' }] }, setting: { kind: 'japan', name: '', moons: 1, suns: 1, dayHours: 24, yearDays: 365, seasons: 'yes', noEarth: false } }),
  timeline: [
    { when: '1958年', title: '坂の上どうぶつ病院が開く', place: 'clinic', desc: '' }, { when: '2021年 4月', title: 'かえでが病院を継ぐ', place: 'clinic', desc: '' }, { when: '2023年 10月', title: '潤が病院で働きはじめる', place: 'clinic', desc: '' },
    { when: '2025年 6月12日', title: '由衣が子猫を拾う', place: 'shiomi', desc: '', now: true }, { when: '2025年 8月', title: '台風で病院の屋根が飛ぶ', place: 'clinic', desc: '' },
  ],
  timelineRows: [], maps: [],
};

module.exports = { Q, R, S, T };
