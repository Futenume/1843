/*
 * 照合の試験に使う、架空の作品の設定（その2）。作りながら直すときには見ないで、できあがりの力をはかるためのもの
 *   E … 江戸の町（元号・尺と間・文）　F … ゲームの中の世界（技・組・魔物）　G … 和風の異世界（神と妖・独自の月）　H … 宇宙船の旅（航海の暦・乗組員）
 */
'use strict';
const entry = (type, id, name, fields, more) => Object.assign({ id, type, name, reading: '', aliases: [], fields: fields || {}, custom: [], relations: [], appear: {}, notes: '' }, more || {});
const kv = (...pairs) => pairs.map(([k, v]) => ({ k, v }));
const blankRules = () => ({ ng: [], style: [], world: '', narrator: 'auto', currency: { units: [], yen: 0, prices: [], note: '' }, units: { list: [], note: '' }, calendar: { era: '', yearNote: '', months: [], weekdays: [], noWeek: false, noClock: false, timeNote: '' }, tech: { preset: '', cats: [], loanwords: false, allow: '', extra: '' }, bible: {}, setting: null });

const E = {
  title: '夜鳴き蕎麦と赤い傘', chapters: [{}, {}, {}],
  entries: [
    entry('character', 'ikichi', '伊吉', { role: '主人公。夜鳴き蕎麦の屋台を引く', gender: '男', age: '27', height: '五尺三寸', firstPerson: 'おいら', looks: '右の眉の上に古い火傷の痕。左足を少し引きずる', personality: '涙もろい。下戸', background: '浅草の生まれ。十のとき火事で母を亡くし、父の安兵衛に育てられた。字が読めない', goal: '自分の店を持つこと' },
      { custom: kv(['特技', '将棋']), relations: [{ targetId: 'oume', kind: 'love', calls: 'お梅さん', note: '想い人' }, { targetId: 'genji', kind: 'friend', calls: '兄貴', note: '兄貴分' }] }),
    entry('character', 'oume', 'お梅', { role: '長屋の娘。針子', gender: '女', age: '十九', firstPerson: 'あたし', looks: '色白。えくぼがある', personality: '気が強い。犬が大好き', background: '三人姉妹の末っ子。父は大工' }),
    entry('character', 'genji', '源次', { role: '岡っ引き', gender: '男', age: '41', firstPerson: '俺', looks: '背が高く、痩せている。左の小指がない', personality: '大酒飲み', background: '女房に先立たれ、息子の松吉と二人暮らし' }, { relations: [{ targetId: 'matsu', kind: 'family', calls: '松吉', note: '息子' }] }),
    entry('character', 'matsu', '松吉', { role: '源次の息子', gender: '男', age: '9', firstPerson: 'おれ', personality: 'そろばんが得意', background: '妙海寺の寺子屋に通っている' }),
    entry('character', 'shobei', '葛西屋庄兵衛', { role: '札差の主人', gender: '男', age: '58', firstPerson: '手前', looks: '太っていて、額に大きなほくろがある', personality: '猫好き', background: '一代で店を大きくした。跡取りがいない' }, { aliases: ['庄兵衛', '葛西屋'] }),
    entry('place', 'fukagawa', '深川', { kind: '町', desc: '隅田川の東にある' }),
    entry('place', 'nagaya', '源兵衛長屋', { kind: '長屋', parent: 'fukagawa', population: '十二世帯', desc: '井戸は一つ。奥に稲荷の祠がある' }),
    entry('place', 'temple', '妙海寺', { kind: '寺', desc: '石段は五十段。境内に大きな銀杏の木' }),
    entry('term', 'letter', '赤い文', { kind: '手紙', desc: '差出人のない三通の手紙。朱色の紙に書かれている' }),
    entry('term', 'comb', '椿の櫛', { kind: '形見', desc: '黄楊の櫛。椿の花が彫ってある。歯が一本欠けている' }),
    entry('org', 'nigumi', 'に組', { kind: '町火消し', members: '八十人', leader: '', desc: '半纏は藍色' }),
    entry('creature', 'kuro', 'クロ', { kind: '犬', looks: '黒い毛並み。左の耳が垂れている', desc: 'お梅になついている。水を怖がる' }),
  ],
  rules: Object.assign(blankRules(), { world: '江戸後期の町人の暮らし。', bible: { life: '湯屋は朝から開いている。', law: '町の木戸は夜四つに閉まる。' }, setting: { kind: 'japan-past', name: '江戸' } }),
  timeline: [
    { when: '文化元年 冬', title: '浅草の火事', desc: '三日三晩燃えた' },
    { when: '文化元年 冬', title: '伊吉の母が亡くなる', desc: '' },
    { when: '文政二年 春', title: '伊吉が屋台を始める', place: 'fukagawa', desc: '' },
    { when: '文政四年 六月', title: '最初の赤い文が届く', desc: '' },
    { when: '文政四年 八月', title: '永代橋の上で札差が斬られる', desc: '', now: true },
  ],
  timelineRows: [], maps: [],
};

const F = {
  title: 'アルカディア・ログ', chapters: [{}, {}],
  entries: [
    entry('character', 'yu', '真壁ユウ', { role: '主人公。回復術師', gender: '男', age: '15', birthday: '2月3日', height: '162センチ', firstPerson: '僕', hair: '黒髪', eyes: '黒', looks: '右手首に青い腕輪', personality: '慎重。虫が大の苦手', background: '中学三年生。姉と二人で暮らしている', origin: 'transfer' },
      { aliases: ['ユウ', '真壁'], custom: kv(['武器', '樫の杖']), gifts: [{ id: 'g1', name: '聖なる癒し', kind: 'スキル', effect: '傷をふさぐ', limit: '一日三回まで', cost: '' }], relations: [{ targetId: 'karin', kind: 'friend', calls: 'カリンさん', note: '仲間' }] }),
    entry('character', 'karin', 'カリン', { role: '槍使い', gender: '女', age: '20', height: '172センチ', firstPerson: 'わたし', hair: '赤いポニーテール', eyes: '琥珀色', looks: '額に一本の角', race: '竜人', personality: '大食い。朝に弱い' }, { custom: kv(['武器', '銀の槍']) }),
    entry('character', 'zed', 'ゼド', { role: '盗賊', gender: '男', age: '33', firstPerson: 'オレ', hair: '金髪', eyes: '左右で色が違う（右は青、左は金）', looks: '顎に無精ひげ', personality: '口が軽い。賭け事が好き', background: '元は王都の衛兵' }, { appear: { from: 2 } }),
    entry('place', 'arcadia', '始まりの街', { kind: '街', population: '二千人', desc: '街の真ん中に噴水がある。東西南北に門がひとつずつ' }),
    entry('place', 'tower', '嘆きの塔', { kind: '塔', desc: '全百階。最上階に竜がいる。始まりの街の西' }),
    entry('place', 'swamp', '毒の沼地', { kind: '沼', climate: '一年中、霧雨が降っている' }),
    entry('term', 'potion', '回復薬', { kind: '道具', desc: '緑色の液体。飲むと体力が戻る', rule: '一度に持てるのは十本まで' }),
    entry('term', 'stone', '帰還石', { kind: '道具', desc: '始まりの街に戻れる石', rule: '使うと砕ける。戦いの最中は使えない' }),
    entry('org', 'guild', '暁の旅団', { kind: 'ギルド', base: 'arcadia', leader: 'karin', members: '七人', desc: '紋章は赤い鷹' }),
    entry('creature', 'slime', '沼スライム', { kind: '魔物', habitat: '毒の沼地', looks: '紫色で半透明', weakness: '火', length: '1m' }),
    entry('creature', 'bat', '塔コウモリ', { kind: '魔物', habitat: '嘆きの塔', active: '夜行性', diet: '果物', wingspan: '2m', social: '群れで飛ぶ' }),
  ],
  rules: Object.assign(blankRules(), { currency: { units: [{ name: 'ゴルド', value: 1 }], yen: 10, note: '', prices: [{ item: '回復薬', price: '50ゴルド' }, { item: '宿1泊', price: '300ゴルド' }] }, bible: { magic: '魔法を使うには杖がいる。', law: '街の中では戦えない。' }, setting: { kind: 'isekai', name: 'アルカディア', moons: 1, suns: 1, dayHours: 24, yearDays: 360, seasons: 'no', noEarth: true } }),
  timeline: [
    { when: '1日目', title: 'ユウが始まりの街で目を覚ます', place: 'arcadia', desc: '' },
    { when: '3日目', title: 'カリンと出会う', desc: '' },
    { when: '10日目', title: '暁の旅団を結成する', desc: '' },
    { when: '30日目', title: '嘆きの塔に入る', place: 'tower', desc: '', now: true },
  ],
  timelineRows: [], maps: [],
};

const G = {
  title: '月の舟', chapters: [{}, {}, {}],
  entries: [
    entry('character', 'chihaya', '千早', { role: '里の巫女', gender: '女', age: '18', birthday: '桜月の七日', firstPerson: 'わたくし', hair: '腰まである白い髪', eyes: '薄紫', looks: '首から勾玉を下げている', personality: '物静か。方向音痴', background: '捨て子で、先代の巫女の楓に拾われた。生まれつき右の耳が聞こえない' },
      { custom: kv(['好物', '柿']), relations: [{ targetId: 'kokuyo', kind: 'friend', calls: '黒曜', note: '相棒' }, { targetId: 'kaede', kind: 'mentor', calls: '楓さま', note: '育ての親' }] }),
    entry('character', 'kokuyo', '黒曜', { role: '千早に従う妖', gender: '男', age: '四百歳ほど', firstPerson: '我', hair: '黒い長髪', eyes: '金色', looks: '人の姿のときも、尾が一本ある', race: '妖狐', personality: '尊大だが情に厚い。油揚げには目がない。犬が苦手' }),
    entry('character', 'kaede', '楓', { role: '先代の巫女', gender: '女', age: '64', firstPerson: 'わし', hair: '白髪', looks: '杖をついている', background: '里でただ一人、舟を見たことがある' }, { appear: { until: 2, reason: '死亡' } }),
    entry('character', 'soma', '颯真', { role: '都の若武者', gender: '男', age: '21', height: '六尺', firstPerson: '拙者', hair: '栗毛を高く結っている', eyes: '茶', personality: '生真面目。馬に乗れない', background: '四人兄弟の次男。都の生まれ' }),
    entry('place', 'sato', '水鏡の里', { kind: '里', population: '百二十人', climate: '冬は湖が凍る', desc: '湖のほとりにある。都から歩いて五日。鳥居は三つ' }),
    entry('place', 'miyako', '都', { kind: '都', desc: '里の南。帝が治めている。海に面していない' }),
    entry('place', 'lake', '水鏡湖', { kind: '湖', desc: '真水の湖。魚は一匹も棲んでいない' }),
    entry('term', 'boat', '月の舟', { kind: '神宝', desc: '満月の夜にだけ現れる銀色の舟', rule: '巫女しか乗れない。舟の上では口をきいてはならない' }),
    entry('term', 'magatama', '翡翠の勾玉', { kind: '神宝', desc: '巫女が代々受け継ぐ', rule: '持ち主が嘘をつくと曇る' }),
    entry('org', 'kage', '影守', { kind: '忍びの一族', leader: '', members: '九人', desc: '黒い面をつけている。女はいない' }),
    entry('creature', 'mizuchi', '蛟', { kind: '水の妖', habitat: '水鏡湖の底', looks: '青い鱗。角は二本。足はない', lifespan: '三千年', length: '三十尺', weakness: '鉄', ability: '雨を呼ぶ', active: '新月の夜に目を覚ます' }),
  ],
  rules: Object.assign(blankRules(), { world: '神と妖が人のそばにいる和風の世界。', calendar: { era: '', yearNote: '一年は十の月', months: ['睦月', '梅月', '桜月', '藤月', '雨月', '蓮月', '萩月', '菊月', '霜月', '雪月'], weekdays: [], noWeek: true, noClock: true, timeNote: '' }, bible: { religion: '水の神をまつる。社では裸足になる。', law: '里の外の者を泊めてはならない。', life: '獣の肉は食べない。', magic: '術には代わりに髪を捧げる。' }, setting: { kind: 'isekai', name: '', moons: 1, suns: 1, dayHours: 24, yearDays: 300, seasons: 'yes', noEarth: true } }),
  timeline: [
    { when: '18年前 桜月', title: '千早が鳥居の下で拾われる', desc: '' },
    { when: '3年前 霜月', title: '楓が倒れる', desc: '' },
    { when: '今年 睦月', title: '颯真が里に来る', place: 'sato', desc: '' },
    { when: '今年 蓮月十五日', title: '月の舟が現れる', place: 'lake', desc: '' },
  ],
  timelineRows: [], maps: [],
};

const H = {
  title: 'かもめ号の航海日誌', chapters: [{}, {}],
  entries: [
    entry('character', 'mio', '三国ミオ', { role: '主人公。操縦士', gender: '女', age: '26', height: '156cm', firstPerson: 'あたし', hair: '茶髪のショート', eyes: '黒', looks: '左の頬にそばかす', personality: '楽天的。コーヒーが飲めない', background: '月の都市で生まれた。父は船乗り、母は医師。弟が一人いる', ethnic: '', nation: '月面連邦' }, { aliases: ['ミオ', '三国'], custom: kv(['免許', '二級操縦士'], ['血液型', 'AB型']) }),
    entry('character', 'olga', 'オルガ・ベルク', { role: '船長', gender: '女', age: '54', height: '180cm', firstPerson: '私', hair: '銀髪を短く刈っている', eyes: '灰色', looks: '右脚が義足', personality: '厳格。葉巻を手放さない', background: '元軍人。独身', nation: '火星共和国' }, { aliases: ['オルガ', '船長'] }),
    entry('character', 'theo', 'テオ', { role: '機関士', gender: '男', age: '39', firstPerson: '俺', hair: 'スキンヘッド', looks: '大柄。両腕に刺青', personality: '甘党。高いところが怖い', background: '妻と三人の子がいる' }),
    entry('character', 'lulu', 'ルル', { role: '船の人工知能', gender: '女性の声', firstPerson: 'ワタシ', personality: '嘘がつけない。皮肉屋', looks: '体を持たない' }),
    entry('place', 'ship', 'かもめ号', { kind: '貨物船', population: '乗組員は五人', desc: '全長八十メートル。船体は黄色。三つの甲板がある。窓がない' }, {}),
    entry('place', 'station', '中継基地ノーム', { kind: '宇宙基地', population: '三千人', desc: '木星の近く。重力がない。酒は禁止' }, { aliases: ['ノーム'] }),
    entry('term', 'cargo', '七番コンテナ', { kind: '積み荷', desc: '中身の分からない赤い箱', rule: '目的地に着くまで開けてはいけない' }),
    entry('org', 'line', '白鳥運輸', { kind: '運送会社', base: 'station', members: '社員四十人', desc: '船は六隻' }),
    entry('creature', 'cat', 'プリン', { kind: '猫', looks: '三毛。しっぽが短い。目は緑', ability: '', desc: 'かもめ号で飼われている。オルガが嫌い', diet: '魚の缶詰しか食べない' }),
  ],
  rules: Object.assign(blankRules(), { calendar: { era: '宇宙暦', yearNote: '', months: [], weekdays: [], noWeek: false, noClock: false, timeNote: '' }, bible: { life: '船の中では一日に二回、点呼がある。', manners: '船長には敬礼をしない。' }, setting: { kind: 'space', name: '', dayHours: 24, yearDays: 365, seasons: 'no', gravity: 0 } }),
  timeline: [
    { when: '宇宙暦210年 5月', title: 'オルガが軍を辞める', desc: '' },
    { when: '宇宙暦218年 1月', title: 'ミオがかもめ号に乗る', desc: '' },
    { when: '宇宙暦219年 3月2日', title: 'かもめ号が地球を出発する', desc: '' },
    { when: '宇宙暦219年 4月20日', title: 'ノームに着く', place: 'station', desc: '', now: true },
    { when: '宇宙暦219年 6月', title: '土星に到着する', desc: '' },
  ],
  timelineRows: [], maps: [],
};

module.exports = { E, F, G, H };
