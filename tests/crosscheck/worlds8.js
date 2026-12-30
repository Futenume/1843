/*
 * 照合の試験に使う、架空の作品の設定（その8）。決まりの「だれ・いつ・どこ」を読めるようにしたあとに書いたもの。書いてから、一度だけはかる
 *   BB … 悪役令嬢の転生（異世界）　CC … 探偵事務所のふたり（現代）　DD … 妖怪の住む長屋（江戸）
 */
'use strict';
const entry = (type, id, name, fields, more) => Object.assign({ id, type, name, reading: '', aliases: [], fields: fields || {}, custom: [], relations: [], appear: {}, notes: '' }, more || {});
const kv = (...pairs) => pairs.map(([k, v]) => ({ k, v }));
const blankRules = () => ({ ng: [], style: [], world: '', narrator: 'auto', currency: { units: [], yen: 0, prices: [], note: '' }, units: { list: [], note: '' }, calendar: { era: '', yearNote: '', months: [], weekdays: [], noWeek: false, noClock: false, timeNote: '' }, tech: { preset: '', cats: [], loanwords: false, allow: '', extra: '' }, bible: {}, setting: null });

const BB = {
  title: '悪役令嬢は、畑を耕したい', chapters: [{}],
  entries: [
    entry('character', 'violet', 'ヴィオレット・ローゼンタール', { role: '主人公。公爵令嬢。前世は農家の娘', gender: '女', age: '15', height: '158cm', birthday: '6月3日', firstPerson: 'わたくし', hair: '紫がかった銀髪。腰まで', eyes: '紫', looks: 'つり目。右手の甲に薔薇の痣', personality: '負けず嫌い。食い意地が張っている', background: '前世の記憶がある。虫が平気。ダンスが苦手。母を早くに亡くした', goal: '断罪を避けて、畑を耕して暮らす' }, { aliases: ['ヴィオレット', 'ヴィオ'], custom: kv(['好きなもの', '芋。土の匂い'], ['嫌いなもの', '夜会'], ['得意なこと', '土の魔法。帳簿つけ']) }),
    entry('character', 'leon', 'レオンハルト', { role: '第一王子。ヴィオレットの婚約者', gender: '男', age: '17', firstPerson: '私', hair: '金髪', eyes: '青', looks: '背が高い。泣きぼくろがある', personality: '真面目。疑うことを知らない', background: '剣の腕は国で三本の指に入る。朝に弱い。蜂蜜を食べると具合が悪くなる' }, { aliases: ['殿下'] }),
    entry('character', 'mia', 'ミア', { role: '平民の特待生。聖女と呼ばれる', gender: '女', age: '15', firstPerson: 'あたし', hair: '桃色の短い髪', eyes: '緑', looks: '小柄。そばかすがある', personality: '人なつこい。うそがつけない', background: 'パン屋の娘。五人きょうだいの長女。字を書くのが苦手' }),
    entry('character', 'gilbert', 'ギルバート', { role: 'ローゼンタール家の執事', gender: '男', age: '46', firstPerson: '私', hair: '黒髪をなでつけている', looks: '片眼鏡。左足を引きずっている', personality: '冷静。皮肉屋', background: '元は傭兵。結婚したことがない。猫アレルギー' }),
    entry('place', 'academy', '王立学院', { kind: '学校', parent: 'capital', desc: '生徒は三百人。寮は男女で分かれている。時計塔がある。図書室は夜九時に閉まる' }),
    entry('place', 'rosen', 'ローゼンタール領', { kind: '領地', climate: '夏でも涼しい', desc: '王都から馬車で四日。北の国境に近い。名産は羊毛' }),
    entry('place', 'capital', '王都ルミエ', { kind: '都', population: '二十万人', desc: '東に海がある' }, { aliases: ['王都'] }),
    entry('term', 'seed', '黄金芋', { kind: '植物', desc: '皮が金色で、中は白い。植えてから六十日で実る', rule: '生で食べると腹を下す' }),
    entry('org', 'council', '生徒会', { kind: '組織', leader: 'レオンハルト', members: '五人', desc: '水曜の放課後に集まる' }),
  ],
  rules: Object.assign(blankRules(), { currency: { units: [{ name: '銅貨', value: 1 }, { name: '銀貨', value: 100 }, { name: '金貨', value: 10000 }], yen: 0, note: '', prices: [{ item: 'パン', price: '銅貨2枚' }] }, bible: { magic: '魔法は一人に一つの属性しか使えない。平民で魔法を使える者は、めったにいない。', manners: '身分の低い者から、高い者に先に話しかけてはならない。婚約者のいる令嬢は、ほかの男と二人きりで会わない。', politics: '王位は、長子が継ぐ。', life: '貴族は、朝食を寝室でとる。' }, setting: { kind: 'isekai', name: '', moons: 1, suns: 1, dayHours: 24, yearDays: 360, seasons: 'yes', noEarth: true } }),
  timeline: [
    { when: '王国暦812年 春', title: 'ヴィオレットが学院に入学する', place: 'academy', desc: '' }, { when: '王国暦812年 夏', title: '畑で黄金芋が実る', place: 'rosen', desc: '' }, { when: '王国暦812年 冬', title: 'ミアが聖女に選ばれる', desc: '', now: true },
    { when: '王国暦813年 春', title: '卒業の夜会で、婚約が破棄される', place: 'academy', desc: '' },
  ],
  timelineRows: [], maps: [],
};

const CC = {
  title: '雨宿り探偵社', chapters: [{}],
  entries: [
    entry('character', 'amamiya', '雨宮環', { role: '探偵社の所長', gender: '女', age: '34', height: '172cm', birthday: '11月20日', firstPerson: '私', hair: '黒のショートカット', looks: '黒いコートをいつも着ている。ピアスはしない', personality: '無愛想。甘いものに目がない', background: '元刑事。三年前に警察を辞めた。運転がうまい。酒は一滴も飲めない。離婚している' }, { aliases: ['環', '所長'], relations: [{ targetId: 'kotaro', kind: '雇い主', calls: '小太郎くん', note: '' }] }),
    entry('character', 'kotaro', '佐野小太郎', { role: '主人公。助手。大学生', gender: '男', age: '20', height: '165cm', firstPerson: '僕', hair: '茶色い天然パーマ', looks: '丸眼鏡', personality: '怖がり。お人よし', background: '大阪出身。文学部の二年生。暗い所が苦手。祖母と二人で暮らしている。将棋部' }, { aliases: ['小太郎'], custom: kv(['持ち物', '祖母の編んだマフラー'], ['アルバイト代', '時給千百円']) }),
    entry('character', 'kuze', '久世警部', { role: '県警の警部。環の元上司', gender: '男', age: '51', firstPerson: '俺', looks: '白髪。いつもネクタイが曲がっている', personality: '面倒見がいい。声が大きい', background: '煙草をやめて二年。娘が二人いる。花粉症' }, { aliases: ['久世', '警部'] }),
    entry('character', 'nana', '七海', { role: '一階の喫茶店の店員', gender: '女', age: '23', firstPerson: 'うち', hair: '金色に染めた長い髪', personality: 'おしゃべり。勘がいい', background: '双子の姉がいる。絵を描いている。朝型' }),
    entry('place', 'office', '雨宿り探偵社', { kind: '事務所', desc: '古いビルの三階。エレベーターはない。窓から港が見える。家賃は月八万円' }, { aliases: ['探偵社', '事務所'] }),
    entry('place', 'cafe', '喫茶かもめ', { kind: '喫茶店', desc: '探偵社の下の一階。月曜が休み。席は十二。コーヒーは四百五十円' }, { aliases: ['かもめ'] }),
    entry('term', 'umbrella', '赤い傘', { kind: '証拠品', desc: '柄に傷が三本ある。持ち主は分からない' }),
    entry('org', 'police', '港南署', { kind: '警察署', desc: '探偵社から歩いて十五分' }),
  ],
  rules: Object.assign(blankRules(), { bible: { law: '探偵社は、警察から頼まれた仕事は受けない。', manners: '依頼人の名前は、外で口にしない。' }, setting: { kind: 'japan', name: '', moons: 1, suns: 1, dayHours: 24, yearDays: 365, seasons: 'yes', noEarth: false } }),
  timeline: [
    { when: '2022年 9月', title: '環が警察を辞める', desc: '' }, { when: '2023年 4月', title: '探偵社ができる', desc: '' }, { when: '2025年 6月10日', title: '小太郎が探偵社で働き始める', desc: '', place: 'office' }, { when: '2025年 7月', title: '港で宝石商が殺される', desc: '凶器は見つかっていない', now: true }, { when: '2025年 8月', title: '七海の姉が行方不明になる', desc: '' },
  ],
  timelineRows: [], maps: [],
};

const DD = {
  title: '化け猫長屋', chapters: [{}],
  entries: [
    entry('character', 'oshizu', 'お静', { role: '主人公。長屋の大家の娘', gender: '女', age: '16', firstPerson: 'あたし', hair: '島田に結っている', personality: '世話焼き。気が強い', background: '妖怪が見える。算盤が得意。泳げない。許嫁がいる' }, { aliases: ['静'] }),
    entry('character', 'tama', '玉之助', { role: '化け猫。長屋の住人', gender: '男', age: '300', firstPerson: 'おいら', looks: '人の姿では三十くらいの優男。しっぽが二本。目は金色', personality: '気まぐれ。寂しがり', background: '魚屋で働いている。熱い汁が飲めない。水が嫌い。夜目がきく' }, { aliases: ['玉'] }),
    entry('character', 'genba', '源馬', { role: '浪人。寺子屋の先生', gender: '男', age: '29', firstPerson: '拙者', hair: '総髪', looks: '痩せている。左の目に眼帯', personality: '物静か。子ども好き', background: '人を斬ったことがない。刀は竹光。酒に強い。雷が怖い' }),
    entry('character', 'okuma', '大家の熊吉', { role: 'お静の父。長屋の大家', gender: '男', age: '45', firstPerson: 'わし', looks: '太っている。禿げ頭', personality: 'けち。涙もろい', background: '妻に先立たれた。妖怪は見えない。腰が悪い' }, { aliases: ['熊吉', '大家'] }),
    entry('place', 'nagaya', '猫又長屋', { kind: '長屋', parent: 'fukagawa', desc: '十二軒が並ぶ。井戸は一つ。厠は奥にある。店賃は月に五百文' }, { aliases: ['長屋'] }),
    entry('place', 'fukagawa', '深川', { kind: '町', desc: '隅田川の東' }),
    entry('creature', 'nekomata', '化け猫', { kind: '妖怪', lifespan: '五百年', diet: '魚', active: '夜', desc: '百年生きた猫がなる。人の言葉を話す', weakness: '鈴の音' }),
    entry('term', 'suzu', '魔よけの鈴', { kind: '道具', desc: '銀でできている。寺からもらった', rule: '妖怪にしか聞こえない' }),
  ],
  rules: Object.assign(blankRules(), { calendar: Object.assign(blankRules().calendar, { noClock: true }), bible: { law: '妖怪は、人を食ってはならない。長屋で刀を抜いた者は、出ていかなければならない。', religion: '満月の夜は、妖怪は人の姿でいられない。', life: '長屋の者は、朝は井戸に集まる。' }, setting: { kind: 'japan-past', name: '', moons: 1, suns: 1, dayHours: 24, yearDays: 365, seasons: 'yes', noEarth: false } }),
  timeline: [
    { when: '文政3年 春', title: '玉之助が長屋に越してくる', place: 'nagaya', desc: '' }, { when: '文政4年 夏', title: '深川で大火事が起きる', place: 'fukagawa', desc: '' }, { when: '文政4年 秋', title: '源馬が寺子屋を開く', desc: '', now: true }, { when: '文政5年 正月', title: 'お静が嫁に行く', desc: '' },
  ],
  timelineRows: [], maps: [],
};

module.exports = { BB, CC, DD };
