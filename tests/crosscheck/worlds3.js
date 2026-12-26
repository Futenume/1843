/*
 * 照合の試験に使う、架空の作品の設定（その3）。「言葉の広がりに効く直し」を始める前に書いたもの。直し終わってから、一度だけはかる
 *   I … 現代の探偵もの　J … 中華風の後宮　K … 高校の吹奏楽部　L … 傭兵と魔女の異世界
 */
'use strict';
const entry = (type, id, name, fields, more) => Object.assign({ id, type, name, reading: '', aliases: [], fields: fields || {}, custom: [], relations: [], appear: {}, notes: '' }, more || {});
const kv = (...pairs) => pairs.map(([k, v]) => ({ k, v }));
const blankRules = () => ({ ng: [], style: [], world: '', narrator: 'auto', currency: { units: [], yen: 0, prices: [], note: '' }, units: { list: [], note: '' }, calendar: { era: '', yearNote: '', months: [], weekdays: [], noWeek: false, noClock: false, timeNote: '' }, tech: { preset: '', cats: [], loanwords: false, allow: '', extra: '' }, bible: {}, setting: null });

const I = {
  title: '雨宿りの探偵', chapters: [{}, {}],
  entries: [
    entry('character', 'rei', '霧島玲', { role: '主人公。私立探偵', gender: '女', age: '34', height: '165cm', firstPerson: '私', hair: '黒のセミロング', eyes: '焦げ茶', looks: '左耳に小さな銀のピアス。右手の甲に切り傷の痕', personality: '理屈っぽい。甘いものが好き。雨の日は機嫌が悪い', background: '元刑事。三年前に警察を辞めた。兄が一人いる。神戸の出身' }, { aliases: ['玲', '霧島'], custom: kv(['愛車', '赤い軽自動車'], ['煙草', '吸わない']), relations: [{ targetId: 'riku', kind: 'colleague', calls: '陸くん', note: '助手' }, { targetId: 'kido', kind: 'lord', calls: '城戸さん', note: '元上司' }] }),
    entry('character', 'riku', '相沢陸', { role: '助手。大学生', gender: '男', age: '21', height: '178cm', firstPerson: '俺', hair: '茶髪', looks: '眼鏡をかけている', personality: 'お人好し。お化けが苦手', background: '法学部の三年生。一人暮らし。実家は長野の旅館' }, { aliases: ['陸', '相沢'], custom: kv(['アルバイト', '週に三日']) }),
    entry('character', 'kido', '城戸誠一', { role: '警部', gender: '男', age: '51', firstPerson: 'わたし', looks: '白髪まじり。左手の薬指に結婚指輪', personality: '声が大きい。涙もろい', background: '娘が二人いる' }, { aliases: ['城戸', '城戸警部'] }),
    entry('character', 'kinuyo', '水無瀬絹代', { role: '依頼人', gender: '女', age: '72', firstPerson: 'わたくし', looks: 'いつも着物を着ている。右足が悪く、杖を使う', background: '夫は十年前に病死した。子どもはいない' }, { aliases: ['絹代'] }),
    entry('place', 'office', '霧島探偵事務所', { kind: '事務所', desc: '雑居ビルの三階。一階は喫茶店。エレベーターはない' }, { aliases: ['探偵事務所'] }),
    entry('place', 'mansion', '水無瀬邸', { kind: '洋館', desc: '部屋は十二室。庭に池がある。海の見える丘の上に建つ' }),
    entry('term', 'note', '青い手帳', { kind: '証拠品', desc: '絹代の夫の日記。最後の一ページが破り取られている' }),
    entry('term', 'watch', '懐中時計', { kind: '証拠品', desc: '金の懐中時計。九時十五分で止まっている。裏に星の模様が刻まれている' }),
    entry('org', 'asagiri', '朝霧会', { kind: '骨董の愛好会', members: '会員は九人', desc: '毎月第二土曜日に集まる' }),
    entry('creature', 'watson', 'ワトソン', { kind: '猫', looks: '灰色の猫。右目が青く、左目が黄色い', diet: '魚が嫌い', desc: '事務所で飼われている' }),
  ],
  rules: blankRules(),
  timeline: [
    { when: '2015年 11月', title: '絹代の夫が病死する', desc: '' }, { when: '2022年 4月', title: '玲が警察を辞める', desc: '' }, { when: '2025年 10月3日', title: '絹代が事務所を訪ねる', place: 'office', desc: '' },
    { when: '2025年 10月10日', title: '水無瀬邸で停電が起きる', place: 'mansion', desc: '' }, { when: '2025年 10月12日', title: '青い手帳が盗まれる', desc: '', now: true },
  ],
  timelineRows: [], maps: [],
};

const J = {
  title: '翠玉宮の薬師', chapters: [{}, {}],
  entries: [
    entry('character', 'rinka', '鈴華', { role: '主人公。薬師', gender: '女', age: '17', height: '五尺', firstPerson: '私', hair: '黒髪を二つに結っている', eyes: '黒', looks: '右の頬に赤い痣がある', personality: '好奇心が強い。虫は平気。酒に強い', background: '町の薬屋の娘。父から薬を学んだ。母は踊り子だった。字は読めるが、馬には乗れない' }),
    entry('character', 'sougetsu', '蒼月', { role: '皇帝の弟', gender: '男', age: '24', firstPerson: '俺', hair: '長い黒髪', eyes: '青', looks: '背が高い。左の腕に矢傷の痕', personality: 'めったに笑わない。甘いものが苦手', background: '六つのとき母を毒で亡くした。剣の達人' }),
    entry('character', 'gyokuran', '玉蘭', { role: '貴妃', gender: '女', age: '28', firstPerson: '妾', looks: '扇を手放さない。右目の下に泣きぼくろがある', personality: '気位が高い。猫が嫌い', background: '北の国の姫。子が一人いる' }),
    entry('character', 'chin', '老陳', { role: '門番', gender: '男', age: '68', firstPerson: 'わし', looks: '左足が不自由。歯がほとんどない', personality: '噂好き' }, { appear: { until: 1, reason: '死亡' } }),
    entry('place', 'suigyoku', '翠玉宮', { kind: '宮殿', parent: 'koukyu', desc: '後宮のいちばん東にある。柱は朱塗り。男は入れない' }),
    entry('place', 'koukyu', '後宮', { kind: '宮殿', desc: '妃は三十人。門は南に一つだけ' }),
    entry('place', 'herb', '薬草園', { kind: '庭', parent: 'koukyu', climate: '冬でも枯れない', desc: '鈴華が世話をしている' }),
    entry('term', 'incense', '眠り香', { kind: '薬', desc: '青い煙が出る香。吸うと三日眠る', rule: '一度に一つしか焚けない' }),
    entry('term', 'jade', '龍の玉', { kind: '国宝', desc: '手のひらに乗る大きさの白い玉。二つある' }),
    entry('org', 'kokui', '黒衣衛', { kind: '皇帝の護衛', members: '十二人', desc: '全員が左利き。顔を布で隠している' }),
    entry('creature', 'hou', '鳳', { kind: '霊鳥', looks: '赤い羽。尾は五本', voice: '百年に一度だけ鳴く', habitat: '桐の木' }, { aliases: ['霊鳥'] }),
  ],
  rules: Object.assign(blankRules(), { world: '架空の中華風の国。', currency: { units: [{ name: '銭', value: 1 }, { name: '両', value: 1000 }], yen: 20, note: '', prices: [{ item: '薬一包', price: '30銭' }] }, bible: { law: '夜中に後宮を出てはならない。', manners: '皇帝の前では顔を上げてはならない。' } }),
  timeline: [
    { when: '建安三年 春', title: '鈴華が後宮に入る', place: 'koukyu', desc: '' }, { when: '建安三年 夏', title: '貴妃の侍女が毒で死ぬ', desc: '' },
    { when: '建安三年 秋', title: '薬草園が焼ける', place: 'herb', desc: '' }, { when: '建安三年 冬', title: '蒼月が戦から戻る', desc: '', now: true },
  ],
  timelineRows: [], maps: [],
};

const K = {
  title: '夕焼けのアンサンブル', chapters: [{}],
  entries: [
    entry('character', 'sota', '小野寺奏太', { role: '主人公。高校二年生。吹奏楽部', gender: '男', age: '16', height: '170cm', firstPerson: '俺', hair: '黒', looks: '右手の人差し指に絆創膏', personality: '人見知り。早起き', background: 'トランペットを吹く。去年の春に転校してきた。妹が一人いる。父は単身赴任中' }, { aliases: ['奏太', '小野寺'], custom: kv(['クラス', '二年三組']) }),
    entry('character', 'rin', '藤崎凛', { role: '部長。三年生', gender: '女', age: '17', birthday: '12月24日', firstPerson: '私', hair: '長い黒髪', looks: '絶対音感がある', personality: '負けず嫌い。辛いものが好き', background: 'フルート担当。ピアノは弾けない。双子の姉がいる' }, { aliases: ['凛', '藤崎'] }),
    entry('character', 'minami', '南修二', { role: '顧問の教師', gender: '男', age: '45', firstPerson: '僕', looks: '口ひげを生やしている', personality: '朝が苦手。紅茶しか飲まない', background: '元プロの指揮者。独身' }, { aliases: ['南先生', '南'] }),
    entry('character', 'ken', '大和田健', { role: '打楽器担当', gender: '男', age: '17', firstPerson: 'オレ', looks: '部でいちばん背が高い', personality: '大食い。水泳が得意', background: 'そば屋の息子' }, { aliases: ['健', '大和田'] }),
    entry('place', 'school', '青葉台高校', { kind: '高校', desc: '生徒は八百人。校舎は四階建て。音楽室は四階にある。プールはない' }),
    entry('place', 'slope', '夕日坂', { kind: '坂道', desc: '駅から学校へ続く坂。桜並木がある' }),
    entry('term', 'suite', '夕焼け組曲', { kind: '曲', desc: '四つの楽章からなる。演奏には十二分かかる' }),
    entry('term', 'trumpet', '銀のトランペット', { kind: '楽器', desc: '奏太の祖父の形見' }),
    entry('org', 'band', '吹奏楽部', { kind: '部活', members: '部員は三十五人', desc: '月曜日は休み。朝練は七時から' }),
  ],
  rules: blankRules(),
  timeline: [
    { when: '2024年 4月', title: '奏太が転校してくる', place: 'school', desc: '' }, { when: '2025年 7月20日', title: '地区大会で金賞をとる', desc: '' }, { when: '2025年 8月10日', title: '県大会で敗れる', desc: '' },
    { when: '2025年 10月1日', title: '凛が足を骨折する', desc: '', now: true }, { when: '2025年 11月23日', title: '定期演奏会', desc: '' },
  ],
  timelineRows: [], maps: [],
};

const L = {
  title: '灰の傭兵団', chapters: [{}, {}],
  entries: [
    entry('character', 'walter', 'ヴァルター', { role: '主人公。傭兵', gender: '男', age: '38', height: '185cm', firstPerson: '俺', hair: '灰色の髪', eyes: '赤', looks: '左目に刀傷があり、左目は見えない。背中に狼の刺青', personality: '無愛想。子どもに優しい。火を恐れる', background: '滅びた村の生き残り。元は羊飼い' }, { custom: kv(['武器', '大剣']), gifts: [{ id: 'g1', name: '不死身', kind: '呪い', effect: '傷が一晩で治る', limit: '', cost: '銀の武器で受けた傷は治らない' }], relations: [{ targetId: 'nina', kind: 'family', calls: 'ニナ', note: '拾った子' }] }),
    entry('character', 'nina', 'ニナ', { role: '魔女の血を引く少女', gender: '女', age: '10', hair: '金色のくせ毛', eyes: '緑', looks: '声が出ない', personality: '人懐っこい。暗い所が怖い', background: '孤児。ヴァルターに拾われた' }),
    entry('character', 'izak', 'イザーク', { role: '副団長', gender: '男', age: '45', firstPerson: '私', looks: '右腕がない。片眼鏡をかけている', personality: '冷静。神を信じない', background: '元神父。計算が得意' }),
    entry('character', 'rosa', 'ロザリア', { role: '森の魔女', gender: '女', age: '300', firstPerson: 'わたくし', hair: '銀髪', eyes: '紫', personality: '嘘をつけない。人間を憎んでいる', background: '黒の森から出られない' }),
    entry('place', 'fort', 'グレン砦', { kind: '砦', desc: '傭兵団の本拠地。断崖の上にある。井戸は涸れている' }),
    entry('place', 'black', '黒の森', { kind: '森', climate: '一年中、日が差さない', desc: 'グレン砦の北にある。鳥がいない' }),
    entry('term', 'pact', '血の契約', { kind: '魔法', desc: '結ぶと互いの居場所が分かる', rule: '一人につき一度しか結べない。死ぬまで解けない' }),
    entry('term', 'bullet', '銀の弾丸', { kind: '武器', desc: '七発だけ残っている' }),
    entry('org', 'ash', '灰の傭兵団', { kind: '傭兵団', base: 'fort', members: '四十二人', desc: '旗は灰色の狼。女の団員は五人。王には仕えない' }, { aliases: ['傭兵団'] }),
    entry('creature', 'ghoul', 'グール', { kind: '魔物', looks: '毛がない。目が退化している', diet: '死肉', active: '夜', weakness: '日の光', desc: '日の光に当たると灰になる' }),
    entry('creature', 'wyvern', '飛竜', { kind: '竜', looks: '灰色の鱗。脚は二本', wingspan: '15m', ability: '火は吐かない', breed: '卵を三つ産む', social: '一匹で暮らす' }),
  ],
  rules: Object.assign(blankRules(), { currency: { units: [{ name: 'ペニー', value: 1 }, { name: 'クラウン', value: 12 }], yen: 100, note: '', prices: [{ item: '傭兵の日当', price: '3クラウン' }, { item: 'パン1個', price: '2ペニー' }] }, calendar: Object.assign(blankRules().calendar, { era: '帝国暦' }), bible: { magic: '魔法を使えるのは女だけ。使うたびに寿命が縮む。', religion: '教会は魔女を火あぶりにする。', races: 'エルフは百年前に滅びた。' }, setting: { kind: 'isekai', name: '', moons: 2, suns: 1, dayHours: 24, yearDays: 365, seasons: 'yes', noEarth: true } }),
  timeline: [
    { when: '帝国暦412年 冬', title: 'ヴァルターの村が焼かれる', desc: '' }, { when: '帝国暦430年 春', title: '灰の傭兵団が結成される', desc: '' }, { when: '帝国暦441年 秋', title: 'イザークが右腕を失う', desc: '' },
    { when: '帝国暦442年 夏', title: 'ヴァルターがニナを拾う', desc: '' }, { when: '帝国暦443年 春', title: 'グレン砦が落ちる', place: 'fort', desc: '', now: true },
  ],
  timelineRows: [], maps: [],
};

module.exports = { I, J, K, L };
