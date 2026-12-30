/*
 * 照合の試験に使う、架空の作品の設定（その6）。意味の近い言葉で文を探すようにしたあとに書いたもの。書いてから、一度だけはかる
 *   U … 大正の洋菓子店とあやかし　V … 空賊の飛行船　W … 売れない漫画家と、幽霊の編集者（現代の喜劇）　X … 恐竜の時代に飛ばされた登山部
 */
'use strict';
const entry = (type, id, name, fields, more) => Object.assign({ id, type, name, reading: '', aliases: [], fields: fields || {}, custom: [], relations: [], appear: {}, notes: '' }, more || {});
const kv = (...pairs) => pairs.map(([k, v]) => ({ k, v }));
const blankRules = () => ({ ng: [], style: [], world: '', narrator: 'auto', currency: { units: [], yen: 0, prices: [], note: '' }, units: { list: [], note: '' }, calendar: { era: '', yearNote: '', months: [], weekdays: [], noWeek: false, noClock: false, timeNote: '' }, tech: { preset: '', cats: [], loanwords: false, allow: '', extra: '' }, bible: {}, setting: null });

const U = {
  title: '大正あやかし洋菓子店', chapters: [{}],
  entries: [
    entry('character', 'chiyo', '高遠千代', { role: '主人公。洋菓子店の見習い', gender: '女', age: '16', firstPerson: '私', hair: '黒のおさげ', eyes: 'こげ茶', looks: '頬にそばかすがある', personality: '食いしん坊。負けず嫌い。人見知りをしない', background: '四人きょうだいのいちばん上。父は新聞記者。英語が話せる。泳げない' }, { aliases: ['千代'], custom: kv(['好きなもの', 'シュークリーム'], ['苦手なもの', '雷']) }),
    entry('character', 'kuon', '九音', { role: '洋菓子店の店主', gender: '男', race: '狐のあやかし', firstPerson: '僕', hair: '銀色の長い髪', eyes: '金色', personality: '気まぐれ。きれい好き', background: '三百年生きている。甘いものは食べない。犬が苦手。千代の前では正体を隠している' }),
    entry('character', 'sota', '相馬宗太', { role: '巡査。千代の幼なじみ', gender: '男', age: '19', height: '158cm', firstPerson: '俺', hair: '坊主頭', personality: '正義感が強い。照れ屋', background: '剣道二段。下戸。母と二人暮らし' }, { aliases: ['宗太'] }),
    entry('character', 'rose', 'マダム・ローズ', { role: '店の常連。からくり人形のあやかし', gender: '女', looks: '右手の指が六本ある。いつも手袋をしている', personality: 'おしゃべり', background: '食べ物を口にしない。フランス語なまりがある' }, { aliases: ['マダム'] }),
    entry('place', 'shop', 'きつね堂', { kind: '洋菓子店', parent: 'asakusa', desc: '二階建て。一階が店で、二階に九音が住んでいる。看板は出していない。満月の夜は休み' }),
    entry('place', 'asakusa', '浅草', { kind: '町', desc: '十二階建ての塔が見える' }),
    entry('term', 'kohakuto', '琥珀糖', { kind: '菓子', desc: '夕焼けのような色をしている', rule: '食べると、一晩だけあやかしの姿が見える。人間は一日に一つまで' }),
    entry('org', 'tomoshibi', '灯の会', { kind: 'あやかしの寄り合い', leader: 'rose', members: '十三人', desc: '毎月一日に集まる。人を傷つけた者は追い出される' }),
    entry('creature', 'suzume', '提灯雀', { kind: 'あやかし', looks: '赤い羽。腹が光る', diet: '蝋燭の火', active: '夜', weakness: '水', desc: '群れない。人の言葉をまねる' }),
  ],
  rules: Object.assign(blankRules(), { currency: { units: [{ name: '円', value: 100 }, { name: '銭', value: 1 }], yen: 0, note: '', prices: [] }, calendar: Object.assign(blankRules().calendar, { era: '大正' }), bible: { life: '電話は町に一台しかない。家の明かりはランプ。', magic: 'あやかしは、鏡に映らない。' }, setting: { kind: 'japan-past', name: '', moons: 1, suns: 1, dayHours: 24, yearDays: 365, seasons: 'yes', noEarth: false } }),
  timeline: [
    { when: '大正9年 3月', title: '千代の母が病で亡くなる', desc: '' }, { when: '大正10年 4月', title: '千代が女学校をやめる', desc: '' }, { when: '大正10年 5月', title: '千代がきつね堂で働きはじめる', place: 'shop', desc: '' },
    { when: '大正11年 1月', title: '宗太が巡査になる', desc: '' }, { when: '大正11年 7月', title: '祭りの夜にきつね堂が燃える', place: 'shop', desc: '', now: true },
  ],
  timelineRows: [], maps: [],
};

const V = {
  title: '雲海のペンギン号', chapters: [{}],
  entries: [
    entry('character', 'rex', 'レックス', { role: '主人公。空賊の船長', gender: '男', age: '32', firstPerson: '俺', hair: '赤い長髪を後ろで束ねている', eyes: '緑', looks: '右目に眼帯をしている。背中に鯨の入れ墨がある', personality: '豪快。忘れっぽい。仲間思い', background: '貴族の三男。酒豪。字がきれい。料理ができない' }, { custom: kv(['武器', '二丁の拳銃']) }),
    entry('character', 'pim', 'ピム', { role: '機関士', gender: '女', age: '14', firstPerson: 'ぼく', hair: '短い金髪', looks: 'いつも顔が油で汚れている。左足に鉄の補助具をつけている', personality: '無口。手先が器用', background: '孤児。甘いものに目がない。字が読めない。暗い所が怖い' }),
    entry('character', 'dolores', 'ドロレス', { role: 'ペンギン号の料理人', gender: '女', age: '58', firstPerson: 'あたし', looks: '太っている。金歯が一本ある', personality: '心配性。怒ると怖い', background: '息子が三人いる。元は海軍の看護婦。塩からい味つけが好き' }),
    entry('character', 'galan', 'ガラン卿', { role: '敵。帝国空軍の提督', gender: '男', age: '50', firstPerson: '私', hair: '白髪', looks: '杖をついている', personality: '冷酷。時間に厳しい', background: 'レックスの兄。妻に先立たれた。紅茶しか飲まない' }),
    entry('place', 'penguin', 'ペンギン号', { kind: '飛行船', population: '七人', desc: '石炭で動く。気嚢は黄色。大砲は二門。風呂はない' }),
    entry('place', 'rafta', '浮遊島ラフタ', { kind: '浮島', population: '三千人', climate: '一年じゅう風が強い', desc: '木が生えない。水は雨水だけがたより。港は東側にある' }, { aliases: ['ラフタ', 'ラフタ島'] }),
    entry('term', 'stone', '浮遊石', { kind: '鉱石', desc: '青く光る。さわると冷たい', rule: '水にぬれると、浮く力をなくす' }),
    entry('org', 'fleet', '帝国空軍', { kind: '軍隊', leader: 'galan', members: '五千人', desc: '制服は白。女は入れない' }, { aliases: ['空軍'] }),
    entry('creature', 'whale', '雲鯨', { kind: '空の生き物', looks: '白い体。ひれが四枚ある', length: '80m', diet: '雲', active: '昼', desc: 'おとなしい。人を襲わない。鳴き声は聞こえない' }),
  ],
  rules: Object.assign(blankRules(), { currency: { units: [{ name: '銅貨', value: 1 }, { name: '金貨', value: 100 }], yen: 100, note: '', prices: [] }, calendar: Object.assign(blankRules().calendar, { era: '飛空暦' }), bible: { magic: '魔法はない。', law: '空賊は、つかまると縛り首になる。', geography: '地上は毒の霧に覆われていて、だれも住んでいない。', religion: '船乗りは、出発の前に必ず塩をまく。' }, setting: { kind: 'isekai', name: '', moons: 1, suns: 1, dayHours: 24, yearDays: 365, seasons: 'yes', noEarth: false } }),
  timeline: [
    { when: '飛空暦70年', title: 'レックスが家を出る', desc: '' }, { when: '飛空暦75年 秋', title: 'レックスがペンギン号を手に入れる', place: 'penguin', desc: '賭けに勝って' }, { when: '飛空暦78年 春', title: 'ピムが仲間になる', desc: '' },
    { when: '飛空暦80年 8月', title: 'ラフタ島でガラン卿と戦う', place: 'rafta', desc: '', now: true }, { when: '飛空暦81年', title: '帝都で裁判が開かれる', desc: '' },
  ],
  timelineRows: [], maps: [],
};

const W = {
  title: '締め切りは夜明けまで', chapters: [{}],
  entries: [
    entry('character', 'kanako', '早瀬加奈子', { role: '主人公。売れない漫画家', gender: '女', age: '28', firstPerson: '私', hair: '伸びっぱなしの黒髪', looks: 'いつも高校のジャージを着ている。眼鏡', personality: 'ネガティブ。飽きっぽい。朝に弱い', background: 'アシスタントはいない。猫アレルギー。恋人はいない。実家は青森のりんご農家' }, { aliases: ['加奈子'], custom: kv(['好きな食べ物', 'カップ焼きそば'], ['苦手なもの', '電話']) }),
    entry('character', 'todoroki', '轟剛', { role: '幽霊。元は編集者', gender: '男', age: '45', firstPerson: '俺', looks: '足がない。派手なアロハシャツを着ている', personality: '暑苦しい。涙もろい。ほめて伸ばす', background: '心臓の発作で死んだ。加奈子にしか見えない。物にさわれない。妻と娘がいる' }, { aliases: ['轟'] }),
    entry('character', 'reo', '水城玲央', { role: '加奈子の担当編集者', gender: '男', age: '25', firstPerson: '僕', hair: '茶髪', looks: 'いつもスーツ', personality: '毒舌。几帳面', background: '酒が強い。犬を飼っている。前は営業部にいた。漫画をほとんど読まない' }, { aliases: ['水城'] }),
    entry('character', 'umeko', '大家の梅子', { role: 'アパートの大家', gender: '女', age: '76', firstPerson: 'あたし', looks: '腰が曲がっている', personality: 'おせっかい', background: '夫と二人で暮らしている。耳が遠い。麻雀が好き' }, { aliases: ['梅子'] }),
    entry('place', 'himawari', 'ひまわり荘', { kind: 'アパート', desc: '木造の二階建て。加奈子の部屋は二階のいちばん奥。風呂がない。家賃は三万八千円。駅から歩いて二十分' }),
    entry('place', 'johnnys', 'ファミレス・ジョニーズ', { kind: 'ファミリーレストラン', desc: '夜中の二時に閉まる。加奈子がいつも座るのは窓ぎわの席' }, { aliases: ['ジョニーズ'] }),
    entry('org', 'shunpu', '春風社', { kind: '出版社', members: '八十人', desc: '神保町にある。社長は女性' }),
    entry('term', 'nekomata', '『猫又探偵』', { kind: '加奈子の漫画', desc: '月刊誌に載っている。主人公は三毛の猫又。単行本は二巻まで出た' }, { aliases: ['猫又探偵'] }),
  ],
  rules: Object.assign(blankRules(), { bible: { magic: '幽霊は塩に弱い。昼間は姿がうすくなる。' }, setting: { kind: 'japan', name: '', moons: 1, suns: 1, dayHours: 24, yearDays: 365, seasons: 'yes', noEarth: false } }),
  timeline: [
    { when: '2015年 4月', title: '加奈子が上京する', desc: '' }, { when: '2019年 10月', title: '轟が亡くなる', desc: '' }, { when: '2022年 6月', title: '『猫又探偵』の連載が始まる', desc: '' },
    { when: '2025年 2月', title: '連載の打ち切りが決まる', desc: '', now: true }, { when: '2025年 3月31日', title: '最後の締め切り', desc: '' },
  ],
  timelineRows: [], maps: [],
};

const X = {
  title: '白亜紀登山部', chapters: [{}],
  entries: [
    entry('character', 'wataru', '日向航', { role: '主人公。登山部の部長', gender: '男', age: '17', height: '178cm', firstPerson: '俺', hair: '短い黒髪', looks: '右の眉に傷がある', personality: '慎重。責任感が強い', background: '父も登山家。虫が苦手。目がいい。弟が一人いる' }, { aliases: ['航'] }),
    entry('character', 'sakura', '宮前さくら', { role: '登山部の副部長', gender: '女', age: '17', firstPerson: '私', hair: 'ポニーテール', personality: '楽天家。声が大きい', background: '実家は寺。料理が下手。力が強い。卵アレルギー' }, { aliases: ['さくら'] }),
    entry('character', 'riku', '遠野陸', { role: '登山部の一年生', gender: '男', age: '15', firstPerson: 'ぼく', looks: '小柄。丸い眼鏡をかけている', personality: '臆病。恐竜の話になると早口になる', background: 'ぜんそく持ち。一人っ子。泳ぎが得意' }, { aliases: ['陸'] }),
    entry('character', 'tanabe', '田辺先生', { role: '登山部の顧問。国語の教師', gender: '女', age: '34', firstPerson: '私', looks: 'いつも赤い帽子をかぶっている', personality: 'いいかげん。どこでも眠れる', background: '夫は医者。たばこは吸わない。方向音痴' }, { aliases: ['田辺'] }),
    entry('place', 'camp', '岩棚のキャンプ', { kind: '拠点', population: '四人', desc: '崖の中ほどにある。テントは二つ。海は見えない。小川まで歩いて十分' }, { aliases: ['岩棚'] }),
    entry('creature', 'tyranno', 'ティラノ', { kind: '恐竜', looks: '羽毛がない。片方の牙が折れている', length: '12m', diet: '肉', active: '昼', desc: '鼻がきく。泳げない' }),
    entry('creature', 'tricera', 'トリケラ', { kind: '恐竜', diet: '草', social: '群れで暮らす', desc: 'おとなしい' }),
    entry('term', 'radio', '無線機', { kind: '道具', desc: '電池で動く。田辺先生の荷物に入っていた', rule: '夜しかつながらない' }),
  ],
  rules: Object.assign(blankRules(), { bible: { geography: '人間は、四人のほかにいない。', life: '火はライターでおこす。食べ物は、魚と木の実だけ。' }, setting: { kind: 'earth', name: '', moons: 1, suns: 1, dayHours: 24, yearDays: 365, seasons: 'yes', noEarth: false } }),
  timeline: [
    { when: '1日目', title: '四人が白亜紀に飛ばされる', desc: '' }, { when: '3日目', title: '岩棚にキャンプを作る', place: 'camp', desc: '' }, { when: '7日目', title: '陸が熱を出す', desc: '' },
    { when: '12日目', title: 'ティラノがキャンプを襲う', place: 'camp', desc: '', now: true }, { when: '20日目', title: '無線機がつながる', desc: '' },
  ],
  timelineRows: [], maps: [],
};

module.exports = { U, V, W, X };
