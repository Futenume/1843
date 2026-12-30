/*
 * 照合の試験に使う、架空の作品の設定（その7）。決まりを足し終えたあとに書いたもの。書いてから、一度だけはかる
 *   Y … 相撲部屋の新弟子とおかみ（現代）　Z … 砂漠の都の図書館（異世界）　AA … 終電のあとに開く駅（現代の幻想）
 */
'use strict';
const entry = (type, id, name, fields, more) => Object.assign({ id, type, name, reading: '', aliases: [], fields: fields || {}, custom: [], relations: [], appear: {}, notes: '' }, more || {});
const kv = (...pairs) => pairs.map(([k, v]) => ({ k, v }));
const blankRules = () => ({ ng: [], style: [], world: '', narrator: 'auto', currency: { units: [], yen: 0, prices: [], note: '' }, units: { list: [], note: '' }, calendar: { era: '', yearNote: '', months: [], weekdays: [], noWeek: false, noClock: false, timeNote: '' }, tech: { preset: '', cats: [], loanwords: false, allow: '', extra: '' }, bible: {}, setting: null });

const Y = {
  title: '土俵際のハルオ', chapters: [{}],
  entries: [
    entry('character', 'haruo', '鳴海春男', { role: '主人公。波切部屋の新弟子', gender: '男', age: '18', height: '182cm', firstPerson: 'おれ', hair: '伸ばしかけのざんばら髪', looks: '体重は九十八キロ。右の耳がつぶれている', personality: 'のんびり屋。くよくよしない', background: '元は柔道部。島育ち。魚の骨が苦手。母と妹の三人家族' }, { aliases: ['春男'] }),
    entry('character', 'tetsuko', '波切鉄子', { role: '波切部屋のおかみ', gender: '女', age: '52', firstPerson: 'あたし', hair: 'いつもきちんと結い上げている', looks: '小柄。着物しか着ない', personality: '厳しいが情に厚い。早起き', background: '元は銀行員。子どもはいない。車の運転ができない' }, { aliases: ['鉄子', 'おかみ'] }),
    entry('character', 'oyakata', '波切親方', { role: '波切部屋の師匠。元大関', gender: '男', age: '58', firstPerson: 'わし', looks: '左の膝に古い傷がある。声がかすれている', personality: '口数が少ない。頑固', background: '酒をやめて十年になる。猫を飼っている' }, { aliases: ['親方'] }),
    entry('character', 'tenrai', '天雷', { role: '波切部屋の兄弟子。前頭', gender: '男', age: '27', height: '193cm', firstPerson: '俺', looks: '色白。胸に大きなほくろがある', personality: '見栄っ張り。寂しがり', background: 'モンゴル出身。日本に来て十年。甘いものが大好き。妻がいる' }),
    entry('place', 'heya', '波切部屋', { kind: '相撲部屋', parent: 'sumida', population: '十一人', desc: '三階建て。稽古場は一階、大部屋は二階にある。風呂は一つ。最寄りの駅から歩いて五分' }),
    entry('place', 'sumida', '墨田区', { kind: '町', desc: '川のそば' }),
    entry('org', 'kai', '波切会', { kind: '後援会', leader: '', members: '六十人', desc: '会長は豆腐屋の主人。年に二度、宴会を開く' }),
    entry('term', 'mawashi', '黒いまわし', { kind: '道具', desc: '木綿でできている。親方が若いころに締めていたもの', rule: '洗ってはいけない' }),
  ],
  rules: Object.assign(blankRules(), { bible: { manners: '新弟子は、兄弟子より先に風呂に入れない。土俵に女は上がれない。', life: '食事は一日に二回。' }, setting: { kind: 'japan', name: '', moons: 1, suns: 1, dayHours: 24, yearDays: 365, seasons: 'yes', noEarth: false } }),
  timeline: [
    { when: '2024年 3月', title: '春男が波切部屋に入門する', place: 'heya', desc: '' }, { when: '2024年 5月', title: '春男の初土俵', desc: '一勝六敗だった' }, { when: '2024年 9月', title: '天雷が足首を骨折する', desc: '' },
    { when: '2025年 1月', title: '春男が初めて勝ち越す', desc: '', now: true }, { when: '2025年 7月', title: '親方が部屋をたたむと言い出す', desc: '' },
  ],
  timelineRows: [], maps: [],
};

const Z = {
  title: '砂の図書館', chapters: [{}],
  entries: [
    entry('character', 'nadia', 'ナディア', { role: '主人公。図書館の写字生', gender: '女', age: '20', firstPerson: 'わたし', hair: '黒い巻き毛。肩まで', eyes: '灰色', looks: '指先がインクで染まっている', personality: '知りたがり。おっちょこちょい', background: '奴隷市場で拾われた。両親の顔を知らない。五つの言葉が読める。馬に乗れない' }),
    entry('character', 'jamal', 'ジャマール', { role: '隊商のかしら', gender: '男', age: '38', firstPerson: 'おれ', hair: '剃りあげている', looks: '左の頬に焼き印がある。背が高い', personality: '陽気。金にうるさい', background: '妻が三人いる。泳げない。字が読めない' }),
    entry('character', 'ozma', 'オズマ', { role: '図書館長', gender: '男', age: '71', firstPerson: '私', hair: '白いあごひげ', looks: '片方の目が見えない', personality: '疑い深い。時間を守る', background: '元は宮廷の星読み。肉を食べない。ナディアの育ての親' }),
    entry('character', 'number7', '七号', { role: '図書館の番人。からくり人形', gender: '', looks: '真鍮の体。腕が四本ある', personality: '礼儀正しい。冗談が通じない', background: '百二十年前に作られた。眠らない。水に弱い' }),
    entry('place', 'library', '砂の図書館', { kind: '図書館', parent: 'sahl', desc: '地下に五層ある。本は三十万冊。火を使ってはいけない。入口は北にある' }),
    entry('place', 'sahl', '都サハル', { kind: '都', population: '八万人', climate: '一年のほとんどは雨が降らない', desc: 'オアシスを囲んでいる。城壁は日干しれんが' }, { aliases: ['サハル'] }),
    entry('term', 'ink', '月のインク', { kind: '道具', desc: '月の光の下でだけ読める。甘い匂いがする', rule: '一瓶で百枚しか書けない' }),
    entry('org', 'nightguild', '夜の組合', { kind: '盗賊の組合', leader: '', members: '四十人', desc: '人を殺さない。目印は青い布' }),
    entry('creature', 'sandfox', '砂ぎつね', { kind: '動物', looks: '耳が大きい。金色の毛', diet: '虫', active: '夜', desc: '人になつかない。穴を掘って暮らす' }),
  ],
  rules: Object.assign(blankRules(), { currency: { units: [{ name: '銅貨', value: 1 }, { name: '銀貨', value: 50 }], yen: 0, note: '', prices: [{ item: '水ひと袋', price: '銅貨3枚' }] }, calendar: Object.assign(blankRules().calendar, { era: '砂暦' }), bible: { law: '本を盗んだ者は、右手を切られる。', magic: '魔法は、とうに失われた。', religion: '日の出と日の入りに、東を向いて祈る。' }, setting: { kind: 'isekai', name: '', moons: 2, suns: 1, dayHours: 24, yearDays: 365, seasons: 'no', noEarth: true } }),
  timeline: [
    { when: '砂暦410年', title: 'ナディアが図書館に引き取られる', place: 'library', desc: '' }, { when: '砂暦425年 春', title: '王が図書館の閉鎖を命じる', desc: '' }, { when: '砂暦425年 夏', title: '東の書庫が燃える', place: 'library', desc: '' },
    { when: '砂暦426年', title: 'ナディアが隊商に加わる', desc: '', now: true }, { when: '砂暦428年', title: '王が亡くなる', desc: '' },
  ],
  timelineRows: [], maps: [],
};

const AA = {
  title: '終電のあとの待合室', chapters: [{}],
  entries: [
    entry('character', 'minato', '三枝湊', { role: '主人公。夜だけ働く駅員', gender: '男', age: '24', firstPerson: '僕', hair: '寝ぐせのついた黒髪', looks: 'やせている。左利き', personality: '気が弱い。聞き上手', background: '大学を中退した。幽霊が見える。コーヒーが飲めない。一人暮らし' }, { aliases: ['湊'] }),
    entry('character', 'shino', '志乃', { role: '待合室に住みついた幽霊', gender: '女', age: '17', firstPerson: 'わたくし', hair: '腰まである黒髪', looks: '赤い着物を着ている。影がない', personality: '上品。いたずら好き', background: '大正時代に肺の病で死んだ。華族の娘。ピアノが上手。駅から出られない' }),
    entry('character', 'ekicho', '鬼塚駅長', { role: '終電のあとの駅の駅長', gender: '女', age: '61', firstPerson: '私', hair: '白髪まじりの短い髪', looks: 'いつも白い手袋をしている', personality: '几帳面。笑わない', background: '夫を電車の事故で亡くした。将棋が強い。煙草を吸う' }, { aliases: ['駅長'] }),
    entry('character', 'soma', '相馬蓮', { role: '湊の弟。高校生', gender: '男', age: '16', firstPerson: 'オレ', hair: '金髪', personality: '負けず嫌い。口が悪い', background: '陸上部。兄とは名字が違う。犬が苦手' }, { aliases: ['蓮'] }),
    entry('place', 'station', '夜見駅', { kind: '駅', desc: 'ホームは二つ。改札は一つしかない。時計はいつも止まっている。地図には載っていない' }),
    entry('place', 'waiting', '待合室', { kind: '部屋', parent: 'station', desc: '木の長椅子が四つある。ストーブがある。窓は西向き' }),
    entry('term', 'ticket', '片道切符', { kind: '道具', desc: '白い。行き先が書いていない', rule: '死んだ人にしか渡せない。なくしても、作り直せない' }),
    entry('creature', 'cat', '改札猫', { kind: '猫', looks: '三毛。しっぽが二つに分かれている', diet: '煮干し', desc: '人の言葉を話す。雨の日は出てこない' }),
  ],
  rules: Object.assign(blankRules(), { bible: { magic: '死んだ人は、食べ物を食べられない。生きている人は、電車に乗れない。', life: '電車は、午前一時に一本だけ来る。' }, setting: { kind: 'japan', name: '', moons: 1, suns: 1, dayHours: 24, yearDays: 365, seasons: 'yes', noEarth: false } }),
  timeline: [
    { when: '2019年 10月', title: '湊の父が亡くなる', desc: '' }, { when: '2022年 4月', title: '湊が夜見駅で働きはじめる', place: 'station', desc: '' }, { when: '2023年 12月', title: '志乃が成仏しかける', desc: '' },
    { when: '2024年 6月', title: '蓮が駅に迷いこむ', place: 'station', desc: '', now: true }, { when: '2024年 8月', title: '夜見駅が閉まる', place: 'station', desc: '' },
  ],
  timelineRows: [], maps: [],
};

module.exports = { Y, Z, AA };
