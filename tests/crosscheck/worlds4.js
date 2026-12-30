/*
 * 照合の試験に使う、架空の作品の設定（その4）。2回目の見落としを直しはじめる前に書いたもの。直し終わってから、一度だけはかる
 *   M … 転生した錬金術師の茶屋（異世界）　N … 会社の恋もの（現代）　O … 魔法の学院　P … 大正の怪異もの
 */
'use strict';
const entry = (type, id, name, fields, more) => Object.assign({ id, type, name, reading: '', aliases: [], fields: fields || {}, custom: [], relations: [], appear: {}, notes: '' }, more || {});
const kv = (...pairs) => pairs.map(([k, v]) => ({ k, v }));
const blankRules = () => ({ ng: [], style: [], world: '', narrator: 'auto', currency: { units: [], yen: 0, prices: [], note: '' }, units: { list: [], note: '' }, calendar: { era: '', yearNote: '', months: [], weekdays: [], noWeek: false, noClock: false, timeNote: '' }, tech: { preset: '', cats: [], loanwords: false, allow: '', extra: '' }, bible: {}, setting: null });

const M = {
  title: '辺境の錬金術師は茶屋を開く', chapters: [{}],
  entries: [
    entry('character', 'yuto', 'ユウト', { role: '主人公。錬金術師。茶屋の店主', gender: '男', age: '19', height: '172cm', firstPerson: '僕', hair: '黒髪', eyes: '琥珀色', looks: '首に勾玉を下げている', personality: '慎重。寝起きが悪い。猫舌', background: '前世は日本の会社員。過労で死んで転生した。料理が得意。泳げない', origin: 'reborn', originWorld: '日本' }, { custom: kv(['苦手なもの', 'きのこ']) }),
    entry('character', 'mireille', 'ミレイユ', { role: '伯爵令嬢。村の代官', gender: '女', age: '20', firstPerson: 'わたくし', hair: '蜂蜜色の巻き毛', eyes: '青', looks: '右の目尻にほくろがある', personality: '負けず嫌い。方向音痴', background: '三姉妹の次女。婚約者はいない。弓が得意' }, { relations: [{ targetId: 'yuto', kind: 'friend', calls: 'ユウトさん', note: '茶屋の常連' }] }),
    entry('character', 'gard', 'ガルド', { role: '村の鍛冶屋', gender: '男', age: '52', firstPerson: 'わし', looks: '右目に眼帯をしている。禿げ頭', personality: '頑固。酒好き', background: '元は王都の騎士団長。妻に先立たれた。息子が一人いる' }),
    entry('place', 'torne', 'トルネ村', { kind: '村', population: '八十人', climate: '冬は雪に埋もれる', desc: '王都から馬車で十日。北に魔の森がある。教会はない。井戸は二つ' }),
    entry('place', 'chaya', '月見茶屋', { kind: '茶屋', parent: 'torne', desc: '村の入口にある。席は八つ。木曜が定休日。二階にユウトが住んでいる' }),
    entry('term', 'aotsuyu', '青露草', { kind: '薬草', desc: '夜にだけ花が咲く。葉を煎じると熱が下がる。根には毒がある' }),
    entry('term', 'gate', '転移の門', { kind: '古代の遺物', desc: '石でできた門。王都の地下につながっている', rule: '一度に三人まで通れる。一度使うと十日は動かない' }),
    entry('org', 'hawk', '白鷹騎士団', { kind: '騎士団', members: '三百人', desc: '紋章は白い鷹。団長は女性。王都を守っている' }),
    entry('creature', 'pipi', 'ピピ', { kind: '精霊鳥', looks: '緑の羽。手のひらに乗る大きさ', diet: '木の実', ability: '人の言葉を話す', weakness: '', desc: 'ユウトの相棒。空は飛べない' }),
    entry('creature', 'wolf', '雪狼', { kind: '魔物', looks: '白い毛。赤い目', habitat: '魔の森', diet: '肉食', weakness: '火', social: '群れで行動する' }),
  ],
  rules: Object.assign(blankRules(), { currency: { units: [{ name: '銅貨', value: 1 }, { name: '銀貨', value: 100 }], yen: 100, note: '', prices: [{ item: '薬草茶1杯', price: '銅貨3枚' }] }, calendar: Object.assign(blankRules().calendar, { era: '王国暦' }), bible: { magic: '魔法を使うには杖がいる。死んだ人を生き返らせることはできない。' }, setting: { kind: 'isekai', name: '', moons: 1, suns: 1, dayHours: 24, yearDays: 365, seasons: 'yes', noEarth: false } }),
  timeline: [
    { when: '王国暦510年 春', title: 'ユウトが転生する', desc: '' }, { when: '王国暦510年 秋', title: '月見茶屋が開店する', place: 'chaya', desc: '' }, { when: '王国暦511年 冬', title: '雪狼が村を襲う', place: 'torne', desc: '' },
    { when: '王国暦512年 春', title: 'ミレイユが代官として着任する', place: 'torne', desc: '' }, { when: '王国暦512年 夏', title: '転移の門が見つかる', desc: '', now: true },
  ],
  timelineRows: [], maps: [],
};

const N = {
  title: '三階の窓ぎわ', chapters: [{}],
  entries: [
    entry('character', 'mizuki', '早川美月', { role: '主人公。経理部の会社員', gender: '女', age: '27', birthday: '2月3日', height: '158cm', firstPerson: '私', hair: '茶色のショートボブ', looks: '左利き。目がよく、眼鏡はかけない', personality: '心配性。コーヒーが飲めない', background: '福岡の出身。弟が二人いる。車の免許は持っていない。猫を飼っている' }, { aliases: ['美月', '早川'], custom: kv(['住まい', '駅から歩いて十分のアパートの二階']) }),
    entry('character', 'ren', '高瀬蓮', { role: '営業部の先輩', gender: '男', age: '31', height: '183cm', firstPerson: '俺', hair: '黒髪', looks: '左の眉の上に傷がある', personality: '甘党。几帳面', background: '半年前に離婚した。娘が一人いる。高校では野球部のエースだった' }, { aliases: ['高瀬', '蓮'], relations: [{ targetId: 'mizuki', kind: 'junior', calls: '早川', note: '会社の後輩' }] }),
    entry('character', 'saeki', '佐伯隆', { role: '経理部長', gender: '男', age: '55', firstPerson: '私', looks: '白髪。腹が出ている', personality: '温厚。時間に厳しい', background: '単身赴任中。趣味はゴルフ' }, { aliases: ['佐伯部長', '佐伯'] }),
    entry('character', 'sakura', '雨宮さくら', { role: '受付。美月の同期', gender: '女', age: '27', firstPerson: 'あたし', hair: '金髪のロング', personality: 'おしゃべり。虫が苦手', background: '社長の娘。韓国語が話せる' }, { aliases: ['さくら', '雨宮'] }),
    entry('place', 'bldg', '本社ビル', { kind: 'ビル', desc: '八階建て。経理部は三階にある。屋上には出られない。社員食堂はない' }),
    entry('place', 'cafe', '喫茶ひだまり', { kind: '喫茶店', desc: '本社ビルの向かいにある。カウンター席だけの小さな店。老夫婦が営んでいる。全席禁煙' }),
    entry('term', 'umbrella', '赤い傘', { kind: '美月の持ち物', desc: '母からもらった。柄に名前が彫ってある' }),
    entry('term', 'sora', 'ソラ', { kind: '新製品の自転車', desc: '折りたためる自転車。重さは七キロ。来年の三月に発売する' }),
    entry('org', 'aomi', '青海商事', { kind: '商社', members: '社員は百二十人', desc: '本社は横浜にある。1985年に創業した。土日は休み。制服はない' }),
    entry('creature', 'moka', 'モカ', { kind: '猫', looks: '茶トラの雄猫。しっぽが短い', desc: '美月の飼い猫。人見知りで、知らない人には近づかない' }),
  ],
  rules: blankRules(),
  timeline: [
    { when: '2025年 4月', title: '美月が経理部に異動する', desc: '' }, { when: '2025年 5月', title: '高瀬が離婚する', desc: '' }, { when: '2025年 9月12日', title: '社員旅行で箱根へ行く', desc: '' },
    { when: '2025年 11月', title: '美月と高瀬が付き合いはじめる', desc: '', now: true }, { when: '2025年 12月20日', title: '忘年会', desc: '' },
  ],
  timelineRows: [], maps: [],
};

const O = {
  title: '星詠み学院の落ちこぼれ', chapters: [{}],
  entries: [
    entry('character', 'liese', 'リーゼ・ハルト', { role: '主人公。学院の一年生', gender: '女', age: '15', firstPerson: 'あたし', hair: '赤毛のおさげ', eyes: '灰色', looks: 'そばかすがある。背が低い', personality: '早とちり。高い所が怖い', background: '羊飼いの娘。奨学生。使える魔法は火だけ。寮の相部屋に住んでいる' }, { aliases: ['リーゼ'] }),
    entry('character', 'noah', 'ノア・クロイツ', { role: '一年生。学年首席', gender: '男', age: '16', firstPerson: '僕', hair: '銀髪', eyes: '紫', looks: 'いつも黒い手袋をしている。細身', personality: '無口。体が弱い', background: '公爵家の長男。母は隣国の王女だった。剣を握ったことがない' }, { aliases: ['ノア'] }),
    entry('character', 'magda', 'マグダ', { role: '薬草学の教師', gender: '女', age: '60', firstPerson: '私', looks: '杖をついている。右足が義足', personality: '厳しい。紅茶が好き', background: '元宮廷魔術師。結婚したことがない' }, { aliases: ['マグダ先生'] }),
    entry('character', 'finn', 'フィン', { role: '二年生。リーゼの友人', gender: '男', age: '16', firstPerson: 'おれ', hair: '金髪', personality: '楽天家。大食い', background: '漁師の息子。五人兄弟の末っ子。空を飛ぶ魔法が得意' }),
    entry('place', 'academy', '星詠み学院', { kind: '学校', desc: '湖に浮かぶ島に建っている。島へ渡る橋は一本だけ。生徒は二百人。四年制' }, { aliases: ['学院'] }),
    entry('place', 'libtower', '図書塔', { kind: '塔', parent: 'academy', desc: '学院の西の端にある。地下は立ち入り禁止。夜は閉まる' }),
    entry('term', 'starkey', '星の鍵', { kind: '魔道具', desc: '銀色の鍵。持ち主にしか見えない。どんな扉も開けられる', rule: '使えるのは一日に一度だけ' }),
    entry('term', 'broom', '風の箒', { kind: '魔道具', desc: '空を飛ぶための箒。二人まで乗れる' }),
    entry('org', 'council', '生徒会', { kind: '生徒の組織', members: '七人', desc: '会長は三年生が務める。毎朝、門の前で挨拶をする' }),
    entry('creature', 'lakedragon', '湖竜', { kind: '竜', looks: '青い鱗。角は一本', length: '30m', diet: '魚', habitat: '湖', desc: 'おとなしく、人を襲わない。水から出られない' }),
  ],
  rules: Object.assign(blankRules(), { calendar: Object.assign(blankRules().calendar, { era: '星暦' }), bible: { magic: '魔法は満月の夜に強くなる。一人が使える属性は一つだけ。杖がなくても使える。呪文は声に出さなければならない。', law: '生徒が町へ出るには許可証がいる。' }, setting: { kind: 'isekai', name: '', moons: 1, suns: 1, dayHours: 24, yearDays: 365, seasons: 'yes', noEarth: true } }),
  timeline: [
    { when: '星暦302年', title: 'マグダが宮廷を去る', desc: '' }, { when: '星暦310年 4月', title: '入学式', place: 'academy', desc: '' }, { when: '星暦310年 9月', title: '図書塔で火事が起きる', place: 'libtower', desc: '' },
    { when: '星暦310年 10月', title: 'リーゼが星の鍵を手に入れる', desc: '', now: true },
  ],
  timelineRows: [], maps: [],
};

const P = {
  title: '夜汽車と狐火', chapters: [{}],
  entries: [
    entry('character', 'masaomi', '九条雅臣', { role: '主人公。新聞記者', gender: '男', age: '29', firstPerson: '僕', hair: '黒髪を後ろへ撫でつけている', looks: '丸眼鏡。いつも洋装', personality: '好奇心旺盛。酒に弱い。煙草を手放さない', background: '東京の生まれ。大学を中退した。兄は海軍の軍人' }, { aliases: ['雅臣', '九条'] }),
    entry('character', 'sayo', '小夜', { role: '旅館の女中', gender: '女', age: '18', firstPerson: 'わたし', hair: '長い黒髪を結い上げている', looks: '色白。右足の甲に火傷の痕がある', personality: '気が弱い。歌がうまい', background: '両親を火事で亡くした。字が読めない。山形の出身' }),
    entry('character', 'hakuzo', '白蔵', { role: '化け狐', gender: '男', age: '400', firstPerson: '我', hair: '白髪', eyes: '金', looks: '影がない。いつも和服を着ている', personality: '人間が好き。犬が嫌い', background: '人に化けられるのは夜だけ。油揚げには興味がない' }),
    entry('character', 'tatsuzo', '辰造', { role: '旅館の主人', gender: '男', age: '58', looks: '小柄。左手の小指がない', personality: 'けち。愛想がいい', background: '婿養子。娘が一人いる' }, { custom: kv(['持病', '喘息']) }),
    entry('place', 'kirinoyu', '霧ノ湯旅館', { kind: '旅館', climate: '一年中、霧が深い', desc: '山奥の一軒宿。客室は九つ。電気は通っていない。裏に滝がある' }),
    entry('place', 'mound', '狐塚', { kind: '塚', desc: '旅館の東にある。赤い鳥居が七つ並んでいる。女は近づいてはならない' }),
    entry('term', 'foxfire', '狐火', { kind: '怪異', desc: '青白い火。触れても熱くない。雨の夜にだけ現れる' }),
    entry('term', 'silverwatch', '銀時計', { kind: '雅臣の持ち物', desc: '祖父の形見。七時で止まったまま動かない' }),
    entry('org', 'nippo', '帝都日報', { kind: '新聞社', members: '記者は二十人', desc: '銀座にある。夕刊は出していない' }),
  ],
  rules: Object.assign(blankRules(), { bible: { manners: '霧ノ湯旅館では、夜に口笛を吹いてはならない。' }, setting: { kind: 'japan-past', name: '大正時代の日本', moons: 1, suns: 1, dayHours: 24, yearDays: 365, seasons: 'yes', noEarth: false } }),
  timeline: [
    { when: '大正12年 9月1日', title: '震災が起きる', desc: '' }, { when: '大正13年 2月', title: '旅館で客が消える', place: 'kirinoyu', desc: '' }, { when: '大正13年 10月5日', title: '雅臣が旅館に着く', place: 'kirinoyu', desc: '' },
    { when: '大正13年 10月7日', title: '狐塚の鳥居が燃える', place: 'mound', desc: '', now: true },
  ],
  timelineRows: [], maps: [],
};

module.exports = { M, N, O, P };
