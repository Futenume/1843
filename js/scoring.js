/*
 * 綴り — 作品の採点（面白さ・奇抜さ・売れるか）
 *
 * 3つを10点満点（小数点1けた）で採点し、「売れるか」が5.0点以上なら「売れる可能性あり」とする。
 *
 * ・この採点（端末の中だけで計算し、外へは何も送らない）は、本文の形と設定資料から見積もる「目安」。
 *   筋の面白さそのものは読めないので、新人賞の下読みや編集者が見るといわれる点のうち、文章に表れるものを数える：
 *   冒頭の引き・会話と地の文の釣り合い・読みやすさ・感情や対立の起伏・話の終わりの引き・人物の立ち方（以上「面白さ」）、
 *   題材の珍しさ・世界の決まりと代償・定番の型の多さ・言葉の幅・語り方の工夫（以上「奇抜さ」）、
 *   面白さ・つかみ（冒頭と題名・あらすじ）・題材の需要・新しさの程よさ・人物・読みやすさ・分量（以上「売れるか」）。
 *   くわしい採点は、AI（Claude）が原稿を読んで理由つきで行う（js/ai.js の scoreNovel）。
 *
 * 参考にした資料（README にリンクあり）
 *   読みやすさ：森岡健二（1952）の目安（一文の平均が60字以上は難しく35字以下はやさしい、漢字が35%以上は難しく20%以下はやさしい）を、
 *     宮原（広島大学）・筑波大学の論文の引用で確かめた
 *   編集者・下読みの見る点：公募ガイド「新人賞の選考現場と編集者が見るポイント」「予選委員が語る新人賞のリアル」
 *     「予選を突破できるか」など（新しさ・設定の面白さ・人物が立っているか・展開、冒頭の誤字や読みにくさで読むのをやめられる、既視感は不利）
 *   人気作（WORKS）：本屋大賞・直木賞などの受賞作と、累計部数の大きいライトノベル・Web 発の作品、27作。
 *     受賞歴・部数は、それぞれの出典（src）が発表した時点のもの。あらすじと「売れた理由」は、この採点のために自分の言葉でまとめた分析。
 */
(function (NS) {
  'use strict';
  const T = NS.Text;

  // ───── 基準にした人気作（27作） ─────
  // kind: general＝一般文芸、light＝ライトノベル／Web 発。tags は下の TAGS の名前。multi＝語り手（視点）が章などで替わる
  const WORKS = [
    { id: 'hakase', title: '博士の愛した数式', author: '小川洋子', year: 2003, label: '新潮社', kind: 'general', tags: ['work', 'family', 'daily'],
      hook: '記憶が80分しかもたない元数学者と、家政婦とその幼い息子の、数字でつながる日々。',
      why: '「80分しか覚えていられない」という一行で伝わる決まりが、毎日が出会い直しになる切なさを生む。数学という硬い題材を、やさしい人間関係で読ませる。',
      facts: '第1回本屋大賞（2004年）・第55回読売文学賞',
      src: [{ t: '新潮社「博士の愛した数式」', u: 'https://www.shinchosha.co.jp/book/121523/' }] },
    { id: 'yougisha', title: '容疑者Xの献身', author: '東野圭吾', year: 2005, label: '文藝春秋', kind: 'general', tags: ['mystery', 'romance'],
      hook: '隣に住む母娘が犯した殺人を、天才数学者が論理の力で隠そうとする。',
      why: '犯人が初めから分かっていても、「どうやって隠したのか」の仕掛けと「なぜそこまでするのか」という動機で、最後まで引っぱる。',
      facts: '第134回直木賞・第6回本格ミステリ大賞。主なミステリーのランキングでも1位',
      src: [{ t: '文藝春秋「容疑者Xの献身」（文春文庫）', u: 'https://books.bunshun.jp/ud/book/num/9784167110123' }] },
    { id: 'kokuhaku', title: '告白', author: '湊かなえ', year: 2008, label: '双葉社', kind: 'general', tags: ['mystery', 'school', 'family'], multi: true,
      hook: '娘を亡くした中学校の教師が、終業式の日に教室で語り始める——犯人はこのクラスの中にいる。',
      why: '第一章の語りだけで物語の土台をひっくり返す。章ごとに語り手が替わり、同じ出来事の見え方が変わっていく。',
      facts: '第1章「聖職者」で第29回小説推理新人賞（2007年）。「週刊文春ミステリーベスト10」2008年の1位・2009年本屋大賞',
      src: [{ t: '紀伊國屋書店「告白」（双葉文庫）', u: 'https://www.kinokuniya.co.jp/f/dsg-01-9784575513448' }] },
    { id: 'fune', title: '舟を編む', author: '三浦しをん', year: 2011, label: '光文社', kind: 'general', tags: ['work', 'romance'],
      hook: '出版社の辞書編集部で、言葉に不器用な青年が十数年をかけて新しい辞書を作る。',
      why: '地味に見える仕事の内側を、言葉へのこだわりと人の熱で描く「お仕事小説」。知らなかった世界をのぞく楽しさがある。',
      facts: '2012年本屋大賞',
      src: [{ t: 'ダ・ヴィンチWeb「本屋大賞」歴代第1位 受賞作品 一覧', u: 'https://ddnavi.com/article/1297545/a/' }] },
    { id: 'hitsuji', title: '羊と鋼の森', author: '宮下奈都', year: 2015, label: '文藝春秋', kind: 'general', tags: ['work', 'music', 'coming'],
      hook: '高校生のときにピアノの調律師と出会った青年が、調律の道を歩み、少しずつ一人前になっていく。',
      why: '調律という専門の仕事を、静かな言葉と音のたとえで描く。大きな事件がなくても、成長と仕事の奥深さで読ませる。',
      facts: '2016年本屋大賞。初版6,500部から100万部を超えた',
      src: [{ t: '現代ビジネス「6500部→100万部超」大ヒット作の軌跡', u: 'https://gendai.media/articles/-/55195' }] },
    { id: 'mitsubachi', title: '蜜蜂と遠雷', author: '恩田陸', year: 2016, label: '幻冬舎', kind: 'general', tags: ['music', 'coming'], multi: true,
      hook: '国際ピアノコンクールに挑む4人の若いピアニストの、予選から本選まで。',
      why: 'コンクールという勝ち抜きの形が緊張を生み、演奏を言葉で「聴かせる」。4人の視点で描く群像劇。',
      facts: '第156回直木賞と2017年本屋大賞をダブル受賞（本屋大賞で初めて）',
      src: [{ t: 'ORICON NEWS（2017年本屋大賞）', u: 'https://www.oricon.co.jp/news/2088997/full/' }] },
    { id: 'kagami', title: 'かがみの孤城', author: '辻村深月', year: 2017, label: 'ポプラ社', kind: 'general', tags: ['school', 'coming', 'mystery'],
      hook: '学校に行けなくなった中学生が、光る鏡の向こうの城で、同じような7人と出会う。',
      why: '現実の痛み（学校に行けないこと）と「鏡の城」という不思議を組み合わせ、最後にすべての謎が一つにつながる。',
      facts: '2018年本屋大賞。国内累計200万部（海外版を含め230万部）',
      src: [{ t: '公募ガイド「かがみの孤城」が国内累計200万部を突破', u: 'https://koubo.jp/article/83887' }] },
    { id: 'kimisui', title: '君の膵臓をたべたい', author: '住野よる', year: 2015, label: '双葉社', kind: 'general', web: true, tags: ['romance', 'school', 'illness', 'coming'],
      hook: '病で余命わずかなクラスメイトの秘密を、偶然知ってしまった「僕」。',
      why: '一度見たら忘れない題名と、初めから別れが決まっている切なさ。Web への投稿から本になった。',
      facts: '「小説家になろう」への投稿から書籍化。2016年本屋大賞2位',
      src: [{ t: 'ORICON NEWS（住野よる）', u: 'https://www.oricon.co.jp/news/2067390/full/' }] },
    { id: 'rurou', title: '流浪の月', author: '凪良ゆう', year: 2019, label: '東京創元社', kind: 'general', tags: ['society', 'romance'],
      hook: '幼い日の「誘拐事件」の被害者と加害者とされた二人が、15年後に再会する。',
      why: '世間の「正しさ」と本人たちの真実とのずれを描き、読む人の思い込みを揺さぶる。',
      facts: '2020年本屋大賞。100万部を突破',
      src: [{ t: '公募ガイド「流浪の月」が100万部突破', u: 'https://koubo.jp/article/30594' }] },
    { id: 'nanji', title: '汝、星のごとく', author: '凪良ゆう', year: 2022, label: '講談社', kind: 'general', tags: ['romance', 'family', 'society'], multi: true,
      hook: '瀬戸内の島で出会った二人の、十五年にわたる恋と人生。',
      why: '二人の視点を交互に、長い年月で描く。恋愛だけでなく、家族や暮らしの重さまで書き切る。',
      facts: '2023年本屋大賞。シリーズ累計200万部',
      src: [{ t: 'ORICON NEWS プレスリリース（シリーズ累計200万部）', u: 'https://www.oricon.co.jp/pressrelease/3024727/' }] },
    { id: 'doushi', title: '同志少女よ、敵を撃て', author: '逢坂冬馬', year: 2021, label: '早川書房', kind: 'general', tags: ['war', 'history', 'coming'],
      hook: '独ソ戦で村を焼かれた少女が、女性の狙撃兵として戦場に立つ。',
      why: '実際の歴史（独ソ戦の女性狙撃兵）という、日本の小説では珍しい題材。戦う理由が変わっていく少女の成長を描く。',
      facts: '第11回アガサ・クリスティー賞大賞（選考委員全員が満点）でデビュー。2022年本屋大賞',
      src: [{ t: 'ダ・ヴィンチWeb（選考委員全員が満点）', u: 'https://ddnavi.com/article/d880647/' }, { t: '「本屋大賞」歴代第1位 一覧', u: 'https://ddnavi.com/article/1297545/a/' }] },
    { id: 'naruse', title: '成瀬は天下を取りにいく', author: '宮島未奈', year: 2023, label: '新潮社', kind: 'general', tags: ['coming', 'daily', 'school'], multi: true,
      hook: '周りの目を気にせず我が道を行く少女・成瀬あかりを、友だちや町の人の目から描く連作。',
      why: '一度読んだら忘れない主人公（人物の立ち方）と、地元（滋賀県大津市）の手ざわり。',
      facts: '2024年本屋大賞。シリーズ累計250万部（2026年6月）',
      src: [{ t: '公募ガイド「成瀬」シリーズ累計250万部突破', u: 'https://koubo.jp/article/90774' }] },
    { id: 'cafune', title: 'カフネ', author: '阿部暁子', year: 2024, label: '講談社', kind: 'general', tags: ['food', 'family', 'work'],
      hook: '弟を亡くした女性が、弟の元恋人と出会い、家事代行の仕事と料理を通して少しずつ立ち直っていく。',
      why: '料理や家事という身近な題材と、大切な人を失った後の再生。',
      facts: '2025年本屋大賞',
      src: [{ t: '講談社（2025年本屋大賞 受賞のお知らせ）', u: 'https://www.kodansha.co.jp/notices/640' }] },
    { id: 'megachurch', title: 'イン・ザ・メガチャーチ', author: '朝井リョウ', year: 2025, label: '日経BP 日本経済新聞出版', kind: 'general', tags: ['society', 'work'], multi: true,
      hook: 'アイドルの運営に加わる男、心の疲れを癒やしたい大学生、ファンダムの変化に直面する女——3つの視点で「推し」を描く。',
      why: '「推し活」「ファンダム」という今の題材を、立場の違う3つの視点から描く。',
      facts: '2026年本屋大賞',
      src: [{ t: '公募ガイド「2026年本屋大賞は『イン・ザ・メガチャーチ』」', u: 'https://koubo.jp/article/70327' }] },
    { id: 'haruhi', title: '涼宮ハルヒの憂鬱', author: '谷川流', year: 2003, label: '角川スニーカー文庫', kind: 'light', tags: ['school', 'sf'],
      hook: '宇宙人・未来人・超能力者を探す破天荒な少女と、巻き込まれる普通の男子高校生。',
      why: '強烈なヒロインと、冷めた語り手の突っ込み。ありふれた学園の日常に、とんでもない秘密が隠れている。',
      facts: '第8回スニーカー大賞〈大賞〉。シリーズ累計2,000万部超（2020年のKADOKAWAの発表）',
      src: [{ t: 'KADOKAWA「涼宮ハルヒの憂鬱」', u: 'https://www.kadokawa.co.jp/product/200303000354/' }] },
    { id: 'index', title: 'とある魔術の禁書目録', author: '鎌池和馬', year: 2004, label: '電撃文庫', kind: 'light', tags: ['ability', 'sf', 'fantasy', 'school'],
      hook: '超能力を科学で開発する学園都市で、異能を打ち消す右手を持つ少年が、魔術の世界から来た少女と出会う。',
      why: '「科学（超能力）」と「魔術」という二つの決まりを一つの世界に入れ、その対立で物語を広げる。',
      facts: '「とある」シリーズ累計3,100万部',
      src: [{ t: '現代ビジネス「とある魔術の禁書目録」3100万部の理由', u: 'https://gendai.media/articles/-/150872' }] },
    { id: 'sao', title: 'ソードアート・オンライン', author: '川原礫', year: 2009, label: '電撃文庫', kind: 'light', tags: ['game', 'deathgame', 'romance'],
      hook: 'ログアウトできない仮想現実のゲームに1万人が閉じ込められる。ゲームの中で死ねば、現実でも死ぬ。',
      why: '「ゲームで死ぬと本当に死ぬ」という一つの決まりが、すべての戦いに重さを与える。',
      facts: '小説の累計が全世界で3,000万部超（2025年12月）',
      src: [{ t: '電撃オンライン（全世界3000万部）', u: 'https://dengekionline.com/article/202512/59876' }] },
    { id: 'tensura', title: '転生したらスライムだった件', author: '伏瀬', year: 2014, label: 'GCノベルズ', kind: 'light', web: true, tags: ['isekai', 'fantasy', 'nation'],
      hook: '通り魔に刺されて死んだ会社員が、異世界でスライムに生まれ変わり、魔物たちの国を作っていく。',
      why: '「弱いはずのスライム」という意外な出だしから、仲間と国が大きくなっていく楽しさ。',
      facts: '「小説家になろう」発。シリーズ累計5,600万部（マンガなどを含む）。原作小説は2025年11月に完結',
      src: [{ t: 'リアルサウンド「転スラ」完結でラノベランキング1位に', u: 'https://realsound.jp/book/2025/10/post-2189191.html' }] },
    { id: 'mushoku', title: '無職転生 ～異世界行ったら本気だす～', author: '理不尽な孫の手', year: 2014, label: 'MFブックス', kind: 'light', web: true, tags: ['isekai', 'fantasy', 'family', 'coming'],
      hook: '後悔ばかりの人生を終えた男が異世界に生まれ変わり、今度こそ本気で生きようとする。',
      why: '転生ものの形で、「人生のやり直し」と一人の長い成長を、子どものころから丁寧に描く。',
      facts: '「小説家になろう」発。シリーズ累計1,800万部（2026年11月）',
      src: [{ t: '電撃オンライン（シリーズ累計1,800万部）', u: 'https://dengekionline.com/article/202611/95353' }] },
    { id: 'rezero', title: 'Re:ゼロから始める異世界生活', author: '長月達平', year: 2014, label: 'MF文庫J', kind: 'light', web: true, tags: ['isekai', 'fantasy', 'loop', 'romance'],
      hook: '異世界に呼ばれた少年が、死ぬと時間が巻き戻る「死に戻り」の力で、悲劇を変えようともがく。',
      why: '「死に戻り」は強い力だが、死ぬ苦しみを毎回味わうという代償がある。失敗そのものが物語を進める。',
      facts: '「小説家になろう」の連載から書籍化。全世界で1,600万部（電子を含む）',
      src: [{ t: 'Outlook Respawn（16 million copies）', u: 'https://respawn.outlookindia.com/pop-culture/pop-culture-news/rezero-light-novel-16-million-copies-circulation-worldwide-kadokawa' }] },
    { id: 'overlord', title: 'オーバーロード', author: '丸山くがね', year: 2012, label: 'KADOKAWA（エンターブレイン）', kind: 'light', web: true, tags: ['isekai', 'game', 'fantasy', 'nation'],
      hook: '終わるはずのゲームの中で、使っていた骸骨の魔法使い（アンデッド）の姿のまま、異世界に来てしまった男。',
      why: '主人公が初めから最強で、しかも「悪の組織の支配者」の側という、立場のずらし。',
      facts: 'Web 小説から書籍化。シリーズ累計800万部（2020年）',
      src: [{ t: 'KADOKAWA「オーバーロード14」（シリーズ累計800万部）', u: 'https://www.kadokawa.co.jp/product/321910000097/' }] },
    { id: 'honzuki', title: '本好きの下剋上', author: '香月美夜', year: 2015, label: 'TOブックス', kind: 'light', web: true, tags: ['isekai', 'fantasy', 'work', 'coming'],
      hook: '本が大好きな女性が、本がほとんどない世界の貧しい少女に生まれ変わり、本を作ろうとする。',
      why: '「本がない世界で本を作る」という分かりやすい目標と、紙作り・印刷など、物作りを一歩ずつ進める楽しさ。',
      facts: '「小説家になろう」発。シリーズ累計1,300万部（電子を含む）',
      src: [{ t: '公募ガイド（PR TIMES）「本好きの下剋上」累計1300万部突破', u: 'https://koubo.jp/press-release/prtimes/c174060_r53' }] },
    { id: 'kusuriya', title: '薬屋のひとりごと', author: '日向夏', year: 2014, label: 'ヒーロー文庫（イマジカインフォス）', kind: 'light', web: true, tags: ['court', 'mystery', 'work'],
      hook: '後宮に下働きとして売られた薬師の娘が、薬と毒の知識で宮中の事件を解いていく。',
      why: '「後宮」という華やかな舞台に、「薬と毒」という専門知識の謎解きを組み合わせた。',
      facts: '全世界シリーズ累計5,700万部（マンガ2作と翻訳版を含む、2026年8月）',
      src: [{ t: 'Game*Spark（PR TIMES）「薬屋のひとりごと」5,700万部突破', u: 'https://www.gamespark.jp/release/prtimes/20260815/307445.html' }] },
    { id: 'youjitsu', title: 'ようこそ実力至上主義の教室へ', author: '衣笠彰梧', year: 2015, label: 'MF文庫J', kind: 'light', tags: ['school', 'deathgame'],
      hook: '実力だけで評価される学校で、目立たない少年が裏で策をめぐらせる。',
      why: 'クラス同士の競争という分かりやすい勝負と、主人公の本当の実力が隠されている面白さ。',
      facts: 'シリーズ累計1,030万部（電子を含む、2025年）',
      src: [{ t: 'KADOKAWA（シリーズ累計1030万部）', u: 'https://www.kadokawa.co.jp/topics/13586/' }] },
    { id: 'eightysix', title: '86―エイティシックス―', author: '安里アサト', year: 2017, label: '電撃文庫', kind: 'light', tags: ['war', 'sf'],
      hook: '「無人機」で戦っていると国が言い張る戦場で、人として扱われない少年少女の部隊と、遠くから彼らを指揮する少女。',
      why: '戦争ものの形で、差別と人の尊厳という重い主題を描く。',
      facts: '第23回電撃小説大賞〈大賞〉。全世界累計386万部（紙と電子、2025年9月）',
      src: [{ t: 'KADOKAWA（8.6周年・全世界累計386万部）', u: 'https://www.kadokawa.co.jp/topics/14563/' }] },
    { id: 'alya', title: '時々ボソッとロシア語でデレる隣のアーリャさん', author: '燦々SUN', year: 2021, label: '角川スニーカー文庫', kind: 'light', tags: ['romance', 'school'],
      hook: '隣の席の銀髪の美少女が、ときどきロシア語で本音をつぶやく——実は主人公には全部わかっている。',
      why: '題名だけで二人の関係と笑いどころが伝わる。読者だけが知っている「すれ違い」の甘さ。',
      facts: '第2巻の初版が「ハルヒ並み」と話題に。第3巻の時点でシリーズ累計35万部（2021年）',
      src: [{ t: 'ダ・ヴィンチWeb（ハルヒ並みの初版部数）', u: 'https://ddnavi.com/review/841770/a/' }, { t: 'ダ・ヴィンチWeb（第3巻）', u: 'https://ddnavi.com/review/893378/a' }] },
    { id: 'watashiawa', title: 'わたしの幸せな結婚', author: '顎木あくみ', year: 2019, label: '富士見L文庫', kind: 'light', tags: ['romance', 'wa', 'ability'],
      hook: '異能の家に生まれながら力のない娘が、冷たいと噂の軍人のもとへ嫁ぎ、少しずつ心を通わせる。',
      why: '虐げられた娘が大切にされていく、願いをかなえる流れと、明治・大正を思わせる和風の世界と異能。',
      facts: 'シリーズ累計120万部（2020年9月）',
      src: [{ t: 'リアルサウンド（ラノベ週間ランキング・120万部）', u: 'https://realsound.jp/book/2020/09/post-624490_2.html' }] },
  ];

  // ───── 題材の見分け方 ─────
  // words：その題材にはっきり結びつく言葉（1回1点）、weak：ほかの話にも出やすい言葉（1回0.3点）
  // common：よく見る題材か（0〜1。高いほど「定番」）、demand：その題材の読者の多さの目安（0〜1。上の人気作の分布と、Web 小説の人気の題材から決めた）
  const TAGS = {
    isekai: { label: '異世界転生・転移', common: 0.95, demand: 0.9,
      words: ['異世界', '転生', '生まれ変わ', '前世', '召喚され', '転移', '元の世界', '死に戻'], weak: ['召喚', '神様'] },
    fantasy: { label: '剣と魔法のファンタジー', common: 0.85, demand: 0.85,
      words: ['魔法', '魔術', '魔力', '魔王', '勇者', '騎士', '聖女', '精霊', 'ドラゴン', 'エルフ', 'ギルド', '冒険者', '詠唱', '結界', 'ダンジョン', '迷宮', '魔物', '魔獣', '王都'], weak: ['剣', '王国', '竜', '城'] },
    game: { label: 'ゲーム・仮想現実', common: 0.7, demand: 0.75,
      words: ['ログイン', 'ログアウト', 'ステータス', 'レベルアップ', 'クエスト', 'NPC', 'プレイヤー', 'アバター', 'VR', '仮想現実', 'ゲームの中'], weak: ['スキル', 'レベル', 'ゲーム'] },
    school: { label: '学園', common: 0.85, demand: 0.75,
      words: ['教室', '放課後', '生徒会', '部活', '担任', '文化祭', '体育祭', '校舎', '屋上', '転校', 'クラスメイト', '授業', '高校生', '中学生'], weak: ['先輩', '後輩', '学校', '先生', '高校', '中学'] },
    romance: { label: '恋愛', common: 0.85, demand: 0.85,
      words: ['恋', '初恋', '片思い', 'デート', 'キス', '頬が熱', '胸が高鳴', '付き合', '恋人', '愛して', '婚約', '心臓が跳ね', '見とれ', '見惚れ', 'ときめ', '美少女', 'ヒロイン', '二人きり', '相合傘', 'ドキッ', 'どきり'],
      weak: ['好き', '告白', '結婚', '照れ', '赤くな', '笑顔に'] },
    mystery: { label: 'ミステリー・謎解き', common: 0.65, demand: 0.85,
      words: ['犯人', '死体', '刑事', '探偵', '推理', '密室', 'アリバイ', '証拠', '容疑者', '殺人', '動機', 'トリック', '警察'], weak: ['事件', '謎'] },
    sf: { label: 'SF', common: 0.45, demand: 0.6,
      words: ['宇宙', '惑星', '人工知能', 'アンドロイド', 'ロボット', '量子', '光年', '宇宙船', '星系', 'ワープ', 'サイボーグ', 'クローン', 'タイムマシン', '未来人', '宇宙人', '超能力者'], weak: ['機械', '研究所'] },
    war: { label: '戦争・戦記', common: 0.4, demand: 0.55,
      words: ['戦場', '部隊', '兵士', '戦車', '司令', '作戦', '前線', '狙撃', '戦線', '小隊', '進軍', '軍人', '銃弾'], weak: ['軍', '兵', '戦争'] },
    horror: { label: 'ホラー・怪異', common: 0.45, demand: 0.6,
      words: ['幽霊', '怪異', '呪い', '祟り', '怨念', '心霊', '化け物', '亡霊', '悪霊', '怪談'], weak: ['霊', '不気味'] },
    work: { label: 'お仕事・専門の題材', common: 0.4, demand: 0.65,
      words: ['職人', '工房', '編集部', '調律', '薬師', '料理人', '医師', '看護師', '弁護士', '職場', '同僚', '上司', '依頼人', '店主', '辞書', '家政婦', '家事代行', '修理', '納期', '取引先', '出勤', '残業'], weak: ['仕事', '会社', '客', '道具'] },
    family: { label: '家族', common: 0.55, demand: 0.6,
      words: ['母さん', '父さん', 'お母さん', 'お父さん', '母親', '父親', '祖母', '祖父', '家族', '親子'], weak: ['姉', '兄', '妹', '弟', '娘', '息子'] },
    coming: { label: '青春・成長', common: 0.6, demand: 0.65,
      words: ['成長', '挑戦', '練習', '努力', '卒業', '青春', '悔しい', '目標', '一人前'], weak: ['夢', '仲間', '友達', '約束'] },
    daily: { label: '日常', common: 0.5, demand: 0.55,
      words: ['いつもの朝', '朝ごはん', '休日', '散歩', '買い物', '近所', '商店街', 'コンビニ', '日常'], weak: ['いつもの', '帰り道'] },
    court: { label: '宮廷・後宮', common: 0.5, demand: 0.8,
      words: ['後宮', '皇帝', '妃', '宦官', '女官', '宮廷', '王妃', '皇后', '侍女', '陛下', '殿下', '公爵', '令嬢', '舞踏会'], weak: ['王子', '王女', '王宮'] },
    wa: { label: '和風・あやかし', common: 0.45, demand: 0.7,
      words: ['あやかし', '式神', '陰陽', '神社', '巫女', '天狗', '帝都', '華族', '妖怪', '異能の家'], weak: ['鬼', '狐', '神様'] },
    history: { label: '歴史', common: 0.35, demand: 0.55,
      words: ['藩', '幕府', '侍', '武士', '戦国', '江戸', '城下', '大名', '奉行', '独ソ戦', '大戦'], weak: ['将軍', '殿'] },
    music: { label: '音楽・芸術', common: 0.3, demand: 0.55,
      words: ['ピアノ', '演奏', '楽譜', '旋律', 'コンクール', 'オーケストラ', 'バイオリン', 'ギター', 'バンド', '画家', 'キャンバス', '舞台', '役者'], weak: ['歌', '絵', '音楽'] },
    food: { label: '料理・食', common: 0.4, demand: 0.6,
      words: ['料理', '味噌汁', '台所', '包丁', '食卓', '献立', 'レシピ', '弁当', '煮込', '出汁'], weak: ['美味し', 'おいし', '鍋'] },
    ability: { label: '異能・能力バトル', common: 0.65, demand: 0.7,
      words: ['異能', '能力者', '超能力', '覚醒', '能力を', '発動'], weak: ['能力', '力が'] },
    loop: { label: 'ループ・やり直し', common: 0.45, demand: 0.7,
      words: ['ループ', 'やり直し', '巻き戻', '死に戻', '同じ日を', '何度目', 'タイムリープ'], weak: ['繰り返'] },
    deathgame: { label: 'デスゲーム・頭脳戦', common: 0.5, demand: 0.7,
      words: ['デスゲーム', 'ゲームマスター', '脱落', '頭脳戦', '駆け引き', '特別試験', '退学'], weak: ['生き残', '勝者', '敗者', 'ルール', 'ポイント'] },
    nation: { label: '国づくり・領地経営', common: 0.55, demand: 0.75,
      words: ['領地', '領主', '開拓', '村づくり', '国づくり', '建国', '内政', '交易'], weak: ['税', '街道', '村'] },
    illness: { label: '病・余命', common: 0.45, demand: 0.65,
      words: ['余命', '病室', '入院', '手術', '発作', '治療', '余命宣告', '難病'], weak: ['病気', '病院'] },
    society: { label: '社会・いまの問題', common: 0.35, demand: 0.6,
      words: ['SNS', '炎上', 'ネットニュース', '世間', '差別', '貧困', '虐待', '格差', '推し', 'ファンダム', '配信者', 'カルト', '誘拐事件'], weak: ['ニュース', 'ネット', 'ファン'] },
  };
  // よく見る組み合わせ（この組み合わせだけでは「珍しい」とは数えない）
  const COMMON_PAIRS = ['isekai+fantasy', 'fantasy+romance', 'romance+school', 'ability+school', 'isekai+nation', 'court+romance',
    'fantasy+game', 'fantasy+school', 'mystery+school', 'family+romance', 'coming+school', 'isekai+game', 'isekai+romance', 'family+coming',
    'coming+romance', 'ability+fantasy', 'daily+school', 'daily+family'];

  // ───── 定番の型（よくある展開・言い回し）。多いほど既視感が出やすい（Web では探しやすさにもなる） ─────
  // min：何回出たら数えるか
  const TROPES = [
    { label: 'トラックにはねられて転生', re: /トラック[^。\n]{0,20}(?:轢|はね|撥ね)|(?:轢|はね|撥ね)[^。\n]{0,20}トラック/g, min: 1 },
    { label: '目が覚めると知らない場所', re: /知らない天井|見知らぬ天井|目が覚めると、?(?:そこは|見知らぬ|知らない)/g, min: 1 },
    { label: 'ステータス画面', re: /ステータス(?:オープン|画面|ウィンドウ|ボード)/g, min: 1 },
    { label: 'チート・最強・無双', re: /チート|無双|最強/g, min: 2 },
    { label: '追放・ざまぁ', re: /追放|ざまぁ|ざまあ/g, min: 2 },
    { label: '婚約破棄・悪役令嬢', re: /婚約破棄|悪役令嬢/g, min: 1 },
    { label: 'ハーレム', re: /ハーレム/g, min: 1 },
    { label: 'スローライフ', re: /スローライフ/g, min: 1 },
    { label: '鑑定スキル', re: /鑑定(?:スキル|眼|魔法)|を鑑定/g, min: 2 },
    { label: '勇者召喚・魔王討伐', re: /勇者召喚|魔王討伐|魔王を倒/g, min: 1 },
    { label: 'レベルアップ', re: /レベルアップ|レベルが上が/g, min: 2 },
    { label: '溺愛', re: /溺愛/g, min: 1 },
    { label: '記憶喪失', re: /記憶喪失|記憶を失/g, min: 1 },
  ];

  // 気持ち・対立・五感の言葉（起伏の目安）と、引きの言葉
  const EMOTION = ['涙', '泣', '笑', '怒', '叫', '震え', '震わ', '胸が', '痛', '怖', '恐', '嬉し', '悲し', '寂し', '悔し', '憎', '愛し', '驚', '息を呑', '鼓動', '心臓', '不安', '焦', '苛立', '安堵', '戸惑', '切な', '恥ずかし', '照れ', '緊張', '絶望', '希望', '後悔', '孤独', 'ほっと', 'ぞっと', '頬を赤', '頬が赤'];
  const CONFLICT = ['戦', '争', '敵', '殺', '死', '血', '傷', '斬', '撃', '襲', '逃げ', '追', '奪', '裏切', '罠', '危険', '爆', '壊', '炎', '銃', '殴', '脅', '嘘', '秘密', '罪', '対決', '勝負', '試合', '賭け', '期限', '間に合わ', '許さ', '守る', '失敗', '負け', '崩れ'];
  const SENSE = ['匂', '香', '音', '響', '光', '影', '冷た', '温か', '熱', '柔らか', '硬', 'ざらつ', '甘', '苦', '味', '風', '雨', '雪', '湿', '眩', '静寂', '囁', '肌', '指先', '汗', '軋', 'ぬくもり', 'まぶし', '暗', '闇', '輝'];
  const HOOK = ['死', '殺', '消え', '嘘', '秘密', '突然', '血', '叫', '最後', '事件', '謎', '奇妙', '不思議', '二度と', '誰も', 'なぜ', 'どうして', 'まさか', '運命', '呪', '罪', '犯人', '約束', '別れ', '失っ', '失う', '失わ', 'あの日', '知らなかった', '気づかなかった', '戻れ', '違和感', 'おかしい', 'いなくなっ', '忘れられない', '異変', '予感', 'ありえない', 'あり得ない', '本当の'];
  // 残りの時間や回数（「あと二日」「残り三回」）は、先を読ませる引きになる
  const COUNTDOWN = /(?:あと|残り)[一二三四五六七八九十百千0-9０-９]+(?:日|時間|分|秒|年|か月|ヶ月|カ月|週間|回|人)/g;
  const SIMILE = /ような|ように|みたいな|みたいに|まるで|かのよう|さながら/g;
  const COST = /代償|対価|引き換え|条件|制約|できない|代わりに|失う|寿命|一度しか|一日に|回まで|使えない|禁忌|反動/;

  // ───── 採点の決まり ─────
  // 短い文章は良さを確かめきれないので、この字数（原稿用紙50枚）に届くまで、良い点を割り引く
  const FULL_CHARS = 20000;
  // 「ふつう」とみなす項目の値。短い文章では、これより上の分を割り引く
  const PRIOR = 0.45;
  // 項目の平均を、この累乗で10点満点にする（平均6割で約4.9点、8割で約7.3点、9割で約8.6点。人気作の水準を8点台とするため、厳しめ）
  const CURVE = 1.4;

  // ───── 小さな道具 ─────
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const clamp01 = (v) => clamp(Number.isFinite(v) ? v : 0, 0, 1);
  const round1 = (v) => Math.round(clamp(v, 0, 10) * 10) / 10;
  const escRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  // 線の上を区切りで結ぶ（x が a 以下で va、b 以上で vb、その間はまっすぐ）
  const ramp = (x, a, b, va, vb) => (x <= a ? va : x >= b ? vb : va + (vb - va) * ((x - a) / (b - a)));
  const visLen = (s) => s.replace(/[\s　]/g, '').length;
  const reCache = new Map();
  function wordsRe(words) {
    const key = words.join('\u0001');
    let re = reCache.get(key);
    if (!re) {
      re = new RegExp([...words].sort((a, b) => b.length - a.length).map(escRe).join('|'), 'g');
      reCache.set(key, re);
    }
    re.lastIndex = 0;
    return re;
  }
  /** 言葉のリストのうち、本文に出た回数と、出た言葉の種類の数 */
  function wordHits(text, words) {
    if (!text || !words || !words.length) return { n: 0, distinct: 0 };
    const re = wordsRe(words);
    const seen = new Set();
    let n = 0;
    let mm;
    while ((mm = re.exec(text))) { n++; seen.add(mm[0]); }
    return { n, distinct: seen.size };
  }
  const countWords = (text, words) => wordHits(text, words).n;
  function countRe(text, re) {
    re.lastIndex = 0;
    let n = 0;
    while (re.exec(text)) n++;
    return n;
  }
  /** 会話（「」『』の中）を除いた地の文 */
  function narrationOf(text, analysis) {
    const a = analysis || T.analyze(text);
    if (!a.dialogues.length) return text;
    let out = '';
    let pos = 0;
    a.dialogues.forEach((d) => { out += text.slice(pos, d.start); pos = Math.max(pos, d.end); });
    return out + text.slice(pos);
  }

  /** 採点する範囲の本文を集める（opts.chapterId があればその話だけ） */
  function collect(project, opts) {
    const chs = (project && Array.isArray(project.chapters) ? project.chapters : []).filter((c) => c && typeof c === 'object');
    const pick = opts && opts.chapterId ? chs.filter((c) => c.id === opts.chapterId) : chs;
    return pick.map((c) => {
      const raw = typeof c.body === 'string' ? c.body : '';
      return { id: c.id, title: String(c.title || ''), raw, plain: T.stripRuby(raw), narrator: c.narrator || '' };
    });
  }

  /** 語彙の豊かさ：単語に分けて、100語ずつの窓の中の「違う語の割合」の平均（MATTR）。Intl.Segmenter が無いときは2文字ずつで数える */
  function vocabRichness(text) {
    const sample = text.slice(0, 40000);
    let tokens = [];
    try {
      if (typeof Intl !== 'undefined' && Intl.Segmenter) {
        const seg = new Intl.Segmenter('ja', { granularity: 'word' });
        for (const s of seg.segment(sample)) { if (s.isWordLike) tokens.push(s.segment); if (tokens.length >= 8000) break; }
      }
    } catch (e) { tokens = []; }
    let unit = 'word';
    if (tokens.length < 150) {
      unit = 'bigram';
      tokens = [];
      const t = sample.replace(/[\s　、。「」『』（）！？!?…―]/g, '');
      for (let i = 0; i + 1 < t.length && tokens.length < 8000; i += 2) tokens.push(t.slice(i, i + 2));
    }
    const W = 100;
    if (tokens.length < W) return { value: null, unit, tokens: tokens.length };
    const counts = new Map();
    let distinct = 0;
    let sum = 0;
    let windows = 0;
    for (let i = 0; i < tokens.length; i++) {
      const add = tokens[i];
      const c = counts.get(add) || 0;
      if (!c) distinct++;
      counts.set(add, c + 1);
      if (i >= W) {
        const rem = tokens[i - W];
        const r = counts.get(rem) - 1;
        if (!r) { counts.delete(rem); distinct--; } else counts.set(rem, r);
      }
      if (i >= W - 1) { sum += distinct / W; windows++; }
    }
    return { value: sum / windows, unit, tokens: tokens.length };
  }

  const PRONOUN_RE = /(わたくし|あたし|わたし|ぼく|おれ|僕|俺|私|うち|儂|わし|拙者|吾輩|我輩|自分|おいら|あーし|小生|余)(?=は|が|の|を|に|も|と|へ|だ|って|、|。|」|！|？)/g;
  const NARR_PRONOUN_RE = /(わたくし|あたし|わたし|ぼく|おれ|僕|俺|私|うち)(?=は|が|の|を|に|も|と|へ|だけ|まで|って)/g;
  const ENDINGS = ['ですわ', 'ますわ', 'かしら', 'のじゃ', 'じゃ', 'でござる', 'ござる', 'ですの', 'なのだ', 'のだ', 'っす', 'っすよ', 'だべ', 'やん', 'やで', 'へん', 'っしょ', 'なのです', 'であります', 'だぜ', 'ぜ', 'ぞ', 'わよ', 'のよ', 'だわ', 'ですぅ', 'にゃ', 'だっちゃ', 'でち', 'じゃん', 'ねぇ', 'だよ', 'だね', 'よね', 'かな', 'だろ', 'だろう', 'なさい', 'ません', 'ます', 'です', 'でしょう'];
  const NAME_RE = /([一-龥々]{1,4}|[ァ-ヴー]{2,8})(?:さん|くん|君|ちゃん|様|さま|先輩|先生|殿)/g;
  const NAME_STOP = new Set(['皆', '神', '王', '姉', '兄', '母', '父', '奥', '客', '女王', '嬢', '叔母', '叔父', '伯母', '伯父', '爺', '婆', '坊', '旦那', '大将', '親父', '皆様', '仏', '奥様', '王子', '王女', '姫', '先', '彼', '彼女', 'お', '主', '殿', '上', '天', '人', '家', '店', '社長', '部長', '課長', '院長', '校長', '博士', '教授', '医者', '看護師', '刑事', '探偵', '兵隊', '騎士', 'お姉', 'お兄', 'お母', 'お父', 'お嬢', 'お客', 'お子', 'お隣', '勇者', '聖女', '魔王', '神様']);

  /** 本文と設定資料から、採点に使う値を測る */
  function measure(project, opts) {
    opts = opts || {};
    project = project || {};
    const chs = collect(project, opts);
    const plain = chs.map((c) => c.plain).join('\n\n');
    const raw = chs.map((c) => c.raw).join('\n\n');
    const chars = visLen(plain);
    const a = T.analyze(plain);
    const st = T.stats(plain);
    const m = { chars, chapters: chs.length, dialogueRatio: st.dialogueRatio, dialogues: a.dialogues.length };
    m.reliability = clamp01(Math.sqrt(chars / FULL_CHARS));

    // 文の長さ（地の文）と、読みやすさ
    const narr = a.sentences.filter((s) => s.kind === 'narration').map((s) => visLen(s.text)).filter((n) => n > 0);
    const mean = narr.length ? narr.reduce((x, y) => x + y, 0) / narr.length : 0;
    const sd = narr.length > 1 ? Math.sqrt(narr.reduce((x, y) => x + (y - mean) * (y - mean), 0) / (narr.length - 1)) : 0;
    m.avgSentence = mean;
    m.sentenceCV = mean ? sd / mean : 0;
    m.longShare = narr.length ? narr.filter((n) => n > 80).length / narr.length : 0;
    const kanji = (plain.match(/[一-鿿㐀-䶿々]/g) || []).length;
    const letters = (plain.match(/[一-鿿㐀-䶿々ぁ-ゖァ-ヺーA-Za-zＡ-Ｚａ-ｚ0-9０-９]/g) || []).length;
    m.kanjiShare = letters ? kanji / letters : 0;
    const paras = a.paragraphs.map((p) => p.text).filter((t) => t.trim() && !/^[\s　]*[「『]/.test(t)).map(visLen);
    m.avgParagraph = paras.length ? paras.reduce((x, y) => x + y, 0) / paras.length : 0;

    // 表記の誤り（添削の「誤り」と「注意」）。長い作品は先頭の6万字まで
    m.proof = { errors: 0, warnings: 0, chars: 0, openErrors: 0, openWarnings: 0, checked: false };
    if (opts.proofread !== false && NS.Proofread) {
      try {
        let budget = 60000;
        chs.forEach((c, i) => {
          if (budget <= 0 || !c.raw) return;
          const body = c.raw.slice(0, budget);
          budget -= body.length;
          const issues = NS.Proofread.proofread(body, {});
          m.proof.chars += visLen(T.stripRuby(body));
          issues.forEach((x) => {
            if (x.severity === 'error') m.proof.errors++;
            else if (x.severity === 'warning') m.proof.warnings++;
            if (c === chs.find((y) => visLen(y.plain) > 0) && x.start < 2000) {
              if (x.severity === 'error') m.proof.openErrors++;
              else if (x.severity === 'warning') m.proof.openWarnings++;
            }
          });
        });
        m.proof.checked = true;
      } catch (e) { /* 添削が使えないときは数えない */ }
    }
    m.proof.per1000 = m.proof.chars ? ((m.proof.errors + 0.5 * m.proof.warnings) * 1000) / m.proof.chars : 0;

    // 人物（設定資料）
    const entries = Array.isArray(project.entries) ? project.entries.filter((e) => e && typeof e === 'object') : [];
    const people = entries.filter((e) => e.type === 'character');
    const peopleNames = [].concat(...people.map((e) => [e.name, ...(Array.isArray(e.aliases) ? e.aliases : [])]))
      .map((n) => String(n || '').trim()).filter((n) => n.length >= 2 || /[一-龥]/.test(n));

    // 冒頭（範囲の最初の話の、はじめの400字＝文庫本の1ページほど）
    const first = chs.find((c) => visLen(c.plain) > 0);
    const headAll = first ? first.plain.replace(/^[\s　]+/, '') : '';
    const head = headAll.slice(0, 400);
    const ha = T.analyze(head);
    const firstSentence = (ha.sentences[0] || { text: '' }).text;
    const headNarr = narrationOf(head, ha);
    NAME_RE.lastIndex = 0;
    m.opening = {
      dialogueStart: /^[「『]/.test(headAll),
      firstLen: visLen(firstSentence),
      firstHook: countWords(firstSentence, HOOK) > 0 || countRe(firstSentence, COUNTDOWN) > 0 || /[？！?!]|……|――/.test(firstSentence),
      hooks: countWords(head, HOOK) + countRe(head, COUNTDOWN),
      question: /[？?]/.test(headNarr) || /なぜ|どうして|誰が|何が|何者/.test(head),
      senses: countWords(head, SENSE),
      named: peopleNames.some((n) => head.includes(n)) || NAME_RE.test(head),
      cliche: /^.{0,60}(?:目が覚め|目を覚ま|目覚まし|ジリリ|アラームが)/.test(headAll.replace(/\n/g, '')) || /(?:俺|僕|私|わたし|あたし)の名前は/.test(headAll.slice(0, 200)),
      errors: m.proof.openErrors,
      warnings: m.proof.openWarnings,
    };

    // 人物：設定資料・会話の一人称と語尾・呼び名
    const KEYS = ['role', 'firstPerson', 'speech', 'personality', 'goal', 'background', 'looks', 'age'];
    const filled = (e, k) => e.fields && String(e.fields[k] || '').trim();
    m.people = people.length;
    m.wellDefined = people.filter((e) => KEYS.filter((k) => filled(e, k)).length >= 4).length;
    const hero = people.find((e) => /主人公/.test(String((e.fields && e.fields.role) || '')));
    m.heroGoal = !!(hero && filled(hero, 'goal'));
    m.anyGoal = people.some((e) => filled(e, 'goal'));
    m.namesInText = people.filter((e) => [e.name, ...(Array.isArray(e.aliases) ? e.aliases : [])].filter((n) => n && String(n).length >= 1).some((n) => plain.split(String(n)).length - 1 >= 3)).length;
    const nameCount = new Map();
    let mm;
    NAME_RE.lastIndex = 0;
    while ((mm = NAME_RE.exec(plain))) { const n = mm[1]; if (!NAME_STOP.has(n)) nameCount.set(n, (nameCount.get(n) || 0) + 1); }
    m.honorificNames = [...nameCount.values()].filter((v) => v >= 2).length;
    let dlgText = '';
    a.dialogues.forEach((d) => { dlgText += plain.slice(d.innerStart, d.innerEnd) + '\n'; });
    const pron = new Map();
    PRONOUN_RE.lastIndex = 0;
    while ((mm = PRONOUN_RE.exec(dlgText))) pron.set(mm[1], (pron.get(mm[1]) || 0) + 1);
    m.voicePronouns = [...pron.entries()].filter(([, v]) => v >= 2).map(([k]) => k);
    const endCount = new Map();
    a.dialogues.forEach((d) => {
      const s = plain.slice(d.innerStart, d.innerEnd).replace(/[！？!?。…―〜ー\s　]+$/, '');
      const hit = ENDINGS.find((e) => s.endsWith(e));
      if (hit) endCount.set(hit, (endCount.get(hit) || 0) + 1);
    });
    // 語尾の種類（です・ます・だよ…）が多いほど、話し方の描き分けがある
    m.voiceEndings = [...endCount.entries()].filter(([, v]) => v >= 2).map(([k]) => k);
    m.desireEarly = /たい[。、！」]|なりたい|目指|願い|誓|決めた|決意/.test(plain.slice(0, 4000));

    // 起伏：本文を区切って、気持ち・対立・五感の言葉の濃さを比べる
    const segLen = Math.max(800, Math.min(4000, Math.round(plain.length / 12)));
    const segs = [];
    for (let i = 0; i < plain.length; i += segLen) {
      const s = plain.slice(i, i + segLen);
      const n = visLen(s);
      if (n < segLen * 0.4 && segs.length) break;
      const hits = countWords(s, EMOTION) + countWords(s, CONFLICT) + 0.7 * countWords(s, SENSE);
      segs.push(n ? (hits * 1000) / n : 0);
    }
    m.intensity = segs;
    m.intensityMean = segs.length ? segs.reduce((x, y) => x + y, 0) / segs.length : 0;
    const peak = segs.length ? segs.indexOf(Math.max(...segs)) : -1;
    m.peakAt = segs.length > 2 ? peak / (segs.length - 1) : null;
    m.intensityRange = segs.length > 2 ? (Math.max(...segs) - Math.min(...segs)) / (m.intensityMean + 1) : null;

    // 話の終わりの引き（300字以上の話）
    m.chapterEnds = chs.filter((c) => visLen(c.plain) >= 300).map((c) => {
      const t = c.plain.replace(/[\s　]+$/, '');
      const tail = t.slice(-140);
      const sents = T.analyze(tail).sentences;
      const last = sents.length ? sents[sents.length - 1].text.trim() : tail;
      if (/[？?]|……|――/.test(tail.slice(-60)) || countWords(tail, HOOK) > 0 || countRe(tail, COUNTDOWN) > 0) return 1;
      if (/(?:知った|気づいた|気付いた|わかった|分かった|思い知った|悟った)。?$/.test(last)) return 0.8;
      if (/[」』]$/.test(t)) return 0.5;
      if (visLen(last) <= 15) return 0.45;
      return 0.2;
    });

    // 題材：言葉の濃さ（1万字あたり。短い文章が大げさにならないよう、3,000字未満は3,000字として数える）
    const per10k = 10000 / Math.max(chars, 3000);
    const tagHits = {};
    Object.keys(TAGS).forEach((k) => {
      const tg = TAGS[k];
      const s1 = wordHits(plain, tg.words);
      const s2 = wordHits(plain, tg.weak || []);
      const n = s1.n + 0.3 * s2.n;
      // 1つの言葉ばかりの時は、その題材とは言い切れない（2種類以上の言葉が出て、はじめて数える）
      tagHits[k] = n * per10k * (s1.distinct + (s2.distinct ? 0.5 : 0) >= 2 ? 1 : 0.35);
    });
    // 題名とあらすじは、作者が選んだ「看板」なので、題材の手がかりとして強めに数える
    const title0 = String(project.title || '');
    const syn0 = String(project.synopsis || '');
    Object.keys(TAGS).forEach((k) => {
      const tg = TAGS[k];
      tagHits[k] += Math.min(12, 8 * wordHits(title0, tg.words).distinct + 4 * wordHits(syn0, tg.words).distinct);
    });
    // 設定資料からの手がかり（舞台・出自）
    const setting = (project.rules && project.rules.setting) || {};
    const origins = people.map((e) => String((e.fields && e.fields.origin) || ''));
    if (origins.some((o) => o === 'reborn' || o === 'transfer' || o === 'reverse')) tagHits.isekai += 12;
    if (setting.kind === 'isekai') tagHits.fantasy += 6;
    if (setting.kind === 'planet' || setting.kind === 'space') tagHits.sf += 10;
    if (setting.kind === 'japan-past') tagHits.history += 6;
    const strength = {};
    Object.keys(tagHits).forEach((k) => { strength[k] = clamp01(ramp(tagHits[k], 4, 30, 0, 1)); });
    m.tags = Object.keys(strength).filter((k) => strength[k] >= 0.25).sort((x, y) => strength[y] - strength[x]).slice(0, 5)
      .map((k) => ({ id: k, label: TAGS[k].label, strength: strength[k] }));
    m.tagStrength = strength;

    // 定番の型
    m.tropes = TROPES.filter((tp) => countRe(plain, tp.re) >= tp.min).map((tp) => tp.label);
    if (m.opening.cliche) m.tropes.push('目覚めや自己紹介から始まる冒頭');

    // 世界の作り込み
    const lore = entries.filter((e) => ['term', 'org', 'creature', 'place'].includes(e.type));
    m.loreEntries = lore.length;
    const rulesText = [String((project.rules && project.rules.world) || '')]
      .concat(entries.filter((e) => e.type === 'term').map((e) => String((e.fields && e.fields.rule) || '') + ' ' + String((e.fields && e.fields.desc) || '')));
    m.costRules = rulesText.filter((t) => COST.test(t)).length;
    const rubies = new Set();
    T.tokenizeRuby(raw).forEach((tk) => { if (tk.type === 'ruby' && tk.base && tk.reading) rubies.add(tk.base + '《' + tk.reading); });
    m.rubyDistinct = rubies.size;
    const rr = project.rules || {};
    m.worldFilled = [
      rr.currency && Array.isArray(rr.currency.units) && rr.currency.units.length,
      rr.calendar && Array.isArray(rr.calendar.months) && rr.calendar.months.filter(Boolean).length,
      rr.units && Array.isArray(rr.units.list) && rr.units.list.length,
      setting.kind && setting.kind !== 'japan',
      rr.bible && typeof rr.bible === 'object' && Object.values(rr.bible).some((v) => String(v || '').trim()),
    ].filter(Boolean).length;

    // 言葉の幅・たとえ
    const vr = vocabRichness(plain);
    m.vocab = vr.value;
    m.vocabUnit = vr.unit;
    m.simile = chars ? (countRe(plain, SIMILE) * 1000) / chars : 0;

    // 語り方：章ごとの語り手（地の文の一人称）・時間の行き来・手紙や日記の形
    const narrators = new Set();
    chs.forEach((c) => {
      const nt = narrationOf(c.plain);
      const cnt = new Map();
      NARR_PRONOUN_RE.lastIndex = 0;
      let x;
      while ((x = NARR_PRONOUN_RE.exec(nt))) { const k = x[1].replace('ぼく', '僕').replace('おれ', '俺').replace('わたし', '私'); cnt.set(k, (cnt.get(k) || 0) + 1); }
      const best = [...cnt.entries()].sort((p, q) => q[1] - p[1])[0];
      const len = visLen(nt);
      if (best && len && best[1] >= Math.max(3, len / 1500)) narrators.add(best[0]);
      else if (len > 1500) narrators.add('三人称');
    });
    const chNarr = new Set(chs.map((c) => c.narrator).filter(Boolean));
    m.narrators = Math.max(narrators.size, chNarr.size);
    m.multiNarrator = narrators.size >= 2 || chNarr.size >= 2;
    m.timeShifts = countRe(plain, /年前|年後|数年後|翌年|あの頃|回想|十年|二十年|過去の/g);
    m.unusualForm = /拝啓|敬具|前略|草々/.test(plain) || countRe(plain, /^[\s　]*\d{1,2}月\d{1,2}日|^[\s　]*[一二三四五六七八九十]{1,3}月[一二三四五六七八九十]{1,3}日。/gm) >= 3 || /^[\s　]*あなたは/m.test(narrationOf(plain.slice(0, 3000)));

    // 作品の顔：題名・あらすじ
    const title = String(project.title || '').trim();
    m.title = title;
    m.titleDefault = !title || /^無題/.test(title);
    const titleHints = [].concat(...Object.keys(TAGS).map((k) => TAGS[k].words), peopleNames, lore.map((e) => String(e.name || '')).filter((n) => n.length >= 2));
    m.titleTells = !m.titleDefault && titleHints.some((w) => w && title.includes(w));
    m.synopsis = visLen(String(project.synopsis || ''));
    m.goalTotal = project.goal && Number(project.goal.total) > 0 ? Number(project.goal.total) : 100000;
    m.whole = !opts.chapterId;

    // 作品の傾向（ライトノベル・Web 寄りか、一般文芸寄りか）
    let lt = 0;
    if (m.dialogueRatio > 0.35) lt++;
    if (m.avgParagraph && m.avgParagraph < 70) lt++;
    if (m.tags.some((t) => ['isekai', 'game', 'ability', 'fantasy', 'deathgame'].includes(t.id) && t.strength >= 0.4)) lt++;
    if (title.length >= 15) lt++;
    if (narrators.has('俺')) lt += 0.5;
    m.kind = lt >= 2 ? 'light' : 'general';
    return m;
  }

  // ───── 採点 ─────
  const KIND_LABEL = { light: 'ライトノベル・Web 小説寄り', general: '一般文芸寄り' };
  const pct = (v) => Math.round(v * 100) + '%';

  /** 採点の項目。sure：短い文章でも割り引かない項目（冒頭・読みやすさなど、短くても確かめられるもの） */
  function part(key, label, weight, value, detail, tip, ref, sure) {
    return { key, label, weight, value: clamp01(value), raw: clamp01(value), detail, tip, ref: ref || null, sure: !!sure, shrunk: false };
  }

  /** 短い文章では、「ふつう」より上の分を割り引く */
  function discount(parts, r) {
    parts.forEach((p) => {
      if (p.sure || p.raw <= PRIOR) return;
      p.value = PRIOR + (p.raw - PRIOR) * r;
      p.shrunk = p.raw - p.value >= 0.03;
    });
    return parts;
  }

  /** 項目の重みつき平均を、厳しめの曲線で10点満点に */
  function total(parts) {
    const w = parts.reduce((x, p) => x + p.weight, 0);
    const avg = parts.reduce((x, p) => x + p.weight * p.value, 0) / (w || 1);
    return round1(10 * Math.pow(clamp01(avg), CURVE));
  }

  function scoreFun(m) {
    const o = m.opening;
    let op = 0.2;
    if (o.firstLen && o.firstLen <= 30) op += 0.05;
    if (o.firstHook) op += 0.15;
    op += [0, 0.15, 0.25, 0.3][Math.min(3, o.hooks)];
    if (o.question) op += 0.1;
    if (o.senses >= 2) op += 0.1;
    if (o.dialogueStart) op += 0.05;
    if (o.named) op += 0.05;
    if (o.cliche) op -= 0.2;
    op -= Math.min(0.4, o.errors * 0.12 + o.warnings * 0.05);
    const opDetail = [`最初の一文 ${o.firstLen}字${o.firstHook ? '（引きあり）' : ''}`, `はじめの400字の引きの言葉 ${o.hooks}個`, o.question ? '謎・問いかけあり' : '', o.senses >= 2 ? '五感の描写あり' : '',
      o.cliche ? '目覚め・自己紹介から始まる' : '', o.errors + o.warnings ? `冒頭の誤り・注意 ${o.errors + o.warnings}件` : ''].filter(Boolean).join('・');

    const light = m.kind === 'light';
    const lo = light ? 0.3 : 0.15;
    const hi = light ? 0.55 : 0.4;
    let tempo = m.dialogueRatio < lo ? ramp(m.dialogueRatio, lo - 0.25, lo, 0.2, 1) : m.dialogueRatio > hi ? ramp(m.dialogueRatio, hi, hi + 0.3, 1, 0.3) : 1;
    if (m.avgParagraph > (light ? 120 : 200)) tempo -= 0.2;
    const tempoDetail = `会話 ${pct(m.dialogueRatio)}（${light ? 'ライトノベル' : '一般文芸'}の目安 ${pct(lo)}〜${pct(hi)}）・地の文の段落 平均${Math.round(m.avgParagraph)}字`;

    const sl = m.avgSentence;
    const sScore = sl <= 0 ? 0.5 : sl < 12 ? 0.6 : sl <= 40 ? 1 : sl <= 60 ? ramp(sl, 40, 60, 1, 0.4) : 0.2;
    const k = m.kanjiShare;
    const kScore = k < 0.15 ? 0.6 : k <= 0.35 ? 1 : k <= 0.45 ? ramp(k, 0.35, 0.45, 1, 0.3) : 0.2;
    const corr = m.proof.checked ? ramp(m.proof.per1000, 0.3, 3, 1, 0.2) : 0.7;
    const read = 0.35 * sScore + 0.25 * kScore + 0.15 * clamp01(1 - m.longShare * 5) + 0.25 * corr;
    const readDetail = `一文の平均 ${Math.round(sl)}字・漢字 ${pct(k)}・80字を超える文 ${pct(m.longShare)}` +
      (m.proof.checked ? `・表記の誤り ${m.proof.errors}件／注意 ${m.proof.warnings}件` : '') + '（目安：一文35字前後、漢字20〜35%）';

    const meanS = ramp(m.intensityMean, 4, 18, 0.1, 1);
    const rangeS = m.intensityRange == null ? PRIOR : ramp(m.intensityRange, 0.2, 1.0, 0.3, 1);
    const climax = m.peakAt == null ? PRIOR : m.peakAt >= 0.55 ? 1 : 0.5;
    const vivid = 0.55 * meanS + 0.3 * rangeS + 0.15 * climax;
    const vividDetail = `気持ち・対立・五感の言葉 1000字に${m.intensityMean.toFixed(1)}個` + (m.intensityRange != null ? `・山と谷の差 ${m.intensityRange.toFixed(2)}` : '') + (m.peakAt != null ? `・いちばんの山は ${Math.round(m.peakAt * 100)}% のあたり` : '');

    const hooks = m.chapterEnds.length ? m.chapterEnds.reduce((x, y) => x + y, 0) / m.chapterEnds.length : PRIOR;
    const hooksDetail = m.chapterEnds.length ? `${m.chapterEnds.length}話のうち、終わりに引きがある話 ${m.chapterEnds.filter((v) => v >= 0.8).length}` : '300字以上の話がないので測れません（ふつうとして数えます）';

    const ch = characterScore(m);

    const parts = discount([
      part('opening', '冒頭の引き', 0.2, op, opDetail,
        '書き出しの数行（文庫本の1ページほど）で、事件・謎・違和感のどれかを見せましょう。新人賞の下読みでは、冒頭の誤字や読みにくさで読むのをやめられることがあります。目覚めや自己紹介から始める冒頭は、よく見る形です。', 'kokuhaku', true),
      part('tempo', '会話と地の文の釣り合い', 0.1, tempo, tempoDetail,
        light ? '会話を増やし、地の文の段落を短めに区切ると、テンポよく読めます。' : '会話と地の文の割合を見直しましょう（会話だけが続く所、地の文だけが長く続く所を減らす）。', light ? 'haruhi' : null, true),
      part('read', '読みやすさ・表記', 0.1, read, readDetail,
        '長い文は二つに分け、漢字を開く（ひらがなにする）所を増やしましょう。一文の平均は35字前後、漢字は20〜35%が目安です（森岡 1952）。表記の誤りは「添削」で直せます。', null, true),
      part('vivid', '感情・対立の起伏', 0.25, vivid, vividDetail,
        '人物の気持ちの揺れや、ぶつかり合い・危機を書き込みましょう。山場は後半に置くと、読む勢いが続きます。', 'mitsubachi'),
      part('hooks', '話の終わりの引き', 0.1, hooks, hooksDetail,
        '話の終わりに「次が気になる」一文（謎・危機・意外な一言・残り時間）を置きましょう。Web の連載では特に効きます。', 'rezero'),
      part('chara', '人物の立ち方', 0.25, ch.value, ch.detail,
        '人物ごとに、一人称・口調・口ぐせ・目的を決め、台詞だけで誰か分かるようにしましょう（設定資料の人物に書いておくと、採点にも使います）。', 'naruse'),
    ], m.reliability);
    return { score: total(parts), parts, read, chara: parts[5].value, opening: op };
  }

  function characterScore(m) {
    const c1 = Math.max(clamp01(m.wellDefined / 3), 0.7 * clamp01(Math.max(m.namesInText, m.honorificNames) / 4));
    const pr = m.voicePronouns.length;
    const en = m.voiceEndings.length;
    const c2 = m.dialogues < 5 ? 0.3 : 0.55 * [0, 0.35, 0.7, 1][Math.min(3, pr)] + 0.45 * [0.2, 0.4, 0.6, 0.8, 1][Math.min(4, en)];
    const c3 = m.heroGoal ? 1 : m.anyGoal ? 0.7 : m.desireEarly ? 0.55 : 0.25;
    const value = 0.4 * c2 + 0.35 * c1 + 0.25 * c3;
    const detail = [`設定資料の人物 ${m.people}人（くわしく書いた人 ${m.wellDefined}人）`, `台詞の一人称 ${pr ? m.voicePronouns.join('・') : 'なし'}`,
      `台詞の語尾 ${en ? m.voiceEndings.slice(0, 6).join('・') : 'なし'}`, m.heroGoal ? '主人公の目的あり' : m.anyGoal ? '目的のある人物あり' : m.desireEarly ? '序盤に願い・決意あり' : '目的はまだ'].join('・');
    return { value, detail };
  }

  function scoreNovelty(m) {
    const top = m.tags.filter((t) => t.strength >= 0.35).slice(0, 4);
    let concept;
    let conceptDetail;
    if (!top.length) {
      concept = PRIOR;
      conceptDetail = 'はっきりした題材を読み取れませんでした（ふつうとして数えます）';
    } else {
      const wsum = top.reduce((x, t) => x + t.strength, 0);
      const common = top.reduce((x, t) => x + t.strength * TAGS[t.id].common, 0) / wsum;
      let combo = 0;
      const strong = top.filter((t) => t.strength >= 0.5);
      for (let i = 0; i < strong.length; i++) {
        for (let j = i + 1; j < strong.length; j++) {
          const key = [strong[i].id, strong[j].id].sort().join('+');
          const seen = WORKS.some((w) => w.tags.includes(strong[i].id) && w.tags.includes(strong[j].id));
          if (!seen && !COMMON_PAIRS.includes(key)) combo += 0.12;
        }
      }
      // 定番の型が多い時は、組み合わせの珍しさを数えない
      if (m.tropes.length >= 3) combo = 0;
      concept = clamp01((1 - common) * 0.85 + Math.min(0.3, combo) + 0.1);
      conceptDetail = `題材：${top.map((t) => t.label).join('・')}` + (combo ? '（人気作に少ない組み合わせあり）' : '');
    }

    const build = 0.35 * clamp01(m.loreEntries / 8) + 0.35 * clamp01(m.costRules / 2) + 0.2 * clamp01(m.rubyDistinct / 10) + 0.1 * clamp01(m.worldFilled / 2);
    const specialty = Math.max(...['work', 'music', 'food', 'history', 'society', 'court'].map((k) => m.tagStrength[k] || 0)) * 0.9;
    const world = Math.max(build, specialty, 0.2);
    const worldDetail = `設定資料の用語・場所など ${m.loreEntries}件・代償や制約のある決まり ${m.costRules}件・作中のルビ ${m.rubyDistinct}種` + (specialty >= 0.3 && specialty > build ? '・専門の題材が濃い' : '');

    const nt = m.tropes.length;
    const trope = [0.8, 0.65, 0.5, 0.35, 0.2][Math.min(4, nt)] - (nt >= 6 ? 0.1 : 0);
    const tropeDetail = nt ? `よく見る型：${m.tropes.join('・')}` : 'よく見る型は見つかりませんでした（見つからない＝独自、とは限りません）';

    const vocabS = m.vocab == null ? PRIOR : m.vocabUnit === 'word' ? ramp(m.vocab, 0.62, 0.8, 0.3, 1) : ramp(m.vocab, 0.75, 0.92, 0.3, 1);
    const simS = m.simile <= 0.05 ? 0.4 : m.simile <= 3 ? 1 : ramp(m.simile, 3, 6, 1, 0.6);
    const expr = 0.6 * vocabS + 0.4 * simS;
    const exprDetail = (m.vocab == null ? '語彙：短いので測れません' : `語彙の幅（100語の中の違う語の割合）${pct(m.vocab)}`) + `・たとえ 1000字に${m.simile.toFixed(1)}回`;

    let struct = 0.25;
    if (m.multiNarrator) struct += 0.45;
    if (m.timeShifts >= 3) struct += 0.15;
    if (m.unusualForm) struct += 0.3;
    const structDetail = [m.multiNarrator ? `語り手が替わる（${m.narrators}人）` : '語り手は一人', m.timeShifts >= 3 ? '時間の行き来あり' : '', m.unusualForm ? '手紙・日記・二人称などの形あり' : ''].filter(Boolean).join('・');

    const parts = discount([
      part('concept', '題材の珍しさ', 0.3, concept, conceptDetail,
        '定番の題材に、ひとつ「ずらし」を入れましょう（意外な主人公・珍しい職業・ふつうは組み合わせない題材）。', 'tensura'),
      part('world', '世界の決まり・専門の厚み', 0.25, world, worldDetail,
        '能力や世界の決まりに「代償」や「できないこと」を決めると、独自の緊張が生まれます。現代ものなら、仕事や専門の題材を深く調べて書き込みましょう。', 'sao', true),
      part('trope', '定番の型の少なさ', 0.15, trope, tropeDetail,
        'よく見る展開や言い回しは、Web では読者が探しやすい反面、新人賞では既視感と受け取られがちです。使うなら一ひねりを。', 'overlord'),
      part('expr', '言葉の幅・たとえ', 0.15, expr, exprDetail,
        '同じ言葉のくり返しを減らし、その作品ならではのたとえや言い回しを増やしましょう。', 'hitsuji'),
      part('struct', '語り方の工夫', 0.15, struct, structDetail,
        '章ごとに語り手を替える、時間を行き来する、手紙や記録の形を入れるなど、語り方で驚きを作れます。', 'kokuhaku'),
    ], m.reliability);
    return { score: total(parts), parts };
  }

  function scoreMarket(m, fun, novelty) {
    const titleS = m.titleDefault ? 0 : 0.5 + (m.titleTells ? 0.25 : 0) + ((m.kind === 'light' ? m.title.length >= 6 : m.title.length >= 2 && m.title.length <= 20) ? 0.25 : 0);
    const synS = m.synopsis >= 80 ? 1 : m.synopsis > 0 ? 0.5 : 0.2;
    const hook = 0.6 * clamp01(fun.opening) + 0.4 * (0.5 * titleS + 0.5 * synS);
    const hookDetail = `冒頭の引き ${pct(clamp01(fun.opening))}・題名${m.titleDefault ? 'なし' : `「${m.title}」${m.titleTells ? '（内容が伝わる）' : ''}`}・あらすじ ${m.synopsis ? m.synopsis + '字' : 'なし'}`;

    const top = m.tags.filter((t) => t.strength >= 0.35).slice(0, 2);
    const demand = top.length ? top.reduce((x, t) => x + t.strength * TAGS[t.id].demand, 0) / top.reduce((x, t) => x + t.strength, 0) : 0.55;
    const demandDetail = top.length ? `${top.map((t) => t.label).join('・')}（人気作に多い題材ほど高い）` : '題材を読み取れないので、ふつうとして数えます';

    const n = novelty.score;
    const sweet = n <= 2 ? 0.3 : n < 6 ? ramp(n, 2, 6, 0.3, 1) : n <= 8 ? 1 : ramp(n, 8, 10, 1, 0.8);
    const sweetDetail = `奇抜さ ${n.toFixed(1)}点（6〜8点がいちばん売りやすい目安：低いと既視感、高すぎると読む人を選ぶ）`;

    const comp = m.whole ? clamp01(Math.sqrt(m.chars / m.goalTotal)) : 0.6 * clamp01(m.chars / 3000);
    const compDetail = m.whole ? `${m.chars.toLocaleString()}字（目標 ${m.goalTotal.toLocaleString()}字）` : `1話だけの採点（${m.chars.toLocaleString()}字）なので、分量は控えめに数えます`;

    const parts = [
      part('fun', '面白さ', 0.3, fun.score / 10, `面白さ ${fun.score.toFixed(1)}点`, '「面白さ」の項目を伸ばすのが、いちばんの近道です。', null, true),
      part('hook', 'つかみ（冒頭・題名・あらすじ）', 0.15, hook, hookDetail,
        '題名とあらすじで「どんな話か」が一目で伝わるようにしましょう（作品名と、作品の「あらすじ」）。', 'alya', true),
      part('demand', '題材の需要', 0.1, demand, demandDetail,
        '読者の多い題材（恋愛・ミステリー・異世界・後宮など）と、自分の強みを組み合わせる手もあります。', 'kusuriya', true),
      part('sweet', '新しさの程よさ', 0.1, sweet, sweetDetail,
        n < 6 ? '「よくある話」と思われないよう、ひとつ新しい要素を足しましょう。' : '新しすぎる所は、分かりやすい入口（なじみのある舞台や感情）で包みましょう。', n < 6 ? 'honzuki' : 'kagami', true),
      part('chara', '人物', 0.1, fun.chara, '面白さの「人物の立ち方」と同じ', '印象に残る主人公は、続きを読ませる一番の力です。', 'haruhi', true),
      part('read', '読みやすさ', 0.05, fun.read, '面白さの「読みやすさ・表記」と同じ', '読みやすさは、最後まで読んでもらう土台です。', null, true),
      part('length', '分量', 0.15, comp, compDetail, '本にするには、物語を最後まで書き上げることが必要です（目標の字数は「目標」で変えられます）。', null, true),
    ];
    return { score: total(parts), parts };
  }

  /** 似ている人気作（題材の重なりで選ぶ） */
  function similarWorks(m) {
    const st = m.tagStrength;
    return WORKS.map((w) => {
      const shared = w.tags.filter((t) => (st[t] || 0) >= 0.25);
      let s = shared.reduce((x, t) => x + st[t], 0) / Math.sqrt(w.tags.length);
      if (shared.length && w.kind === m.kind) s += 0.15;
      if (shared.length && m.multiNarrator && w.multi) s += 0.1;
      return { work: w, score: s, shared: shared.map((t) => TAGS[t].label) };
    }).filter((x) => x.shared.length).sort((a, b) => b.score - a.score).slice(0, 3);
  }

  const WORK_BY_ID = new Map(WORKS.map((w) => [w.id, w]));

  /** 作品を採点する。opts.chapterId で1話だけ */
  function score(project, opts) {
    opts = opts || {};
    const m = measure(project || {}, opts);
    const fun = scoreFun(m);
    const novelty = scoreNovelty(m);
    const market = scoreMarket(m, fun, novelty);
    const all = [].concat(fun.parts.map((p) => ({ axis: 'fun', p })), novelty.parts.map((p) => ({ axis: 'novelty', p })), market.parts.filter((p) => !['fun', 'chara', 'read'].includes(p.key)).map((p) => ({ axis: 'market', p })));
    // 伸ばすとよい所：重みが大きく、点の低い項目から（割り引く前の値で選ぶ）
    const tips = all.filter((x) => x.p.raw < 0.6 && x.p.tip).sort((a, b) => b.p.weight * (1 - b.p.raw) - a.p.weight * (1 - a.p.raw)).slice(0, 5)
      .map((x) => {
        const w = x.p.ref && WORK_BY_ID.get(x.p.ref);
        return { axis: x.axis, key: x.p.key, label: x.p.label, text: x.p.tip, ref: w ? { id: w.id, title: w.title, why: w.why } : null };
      });
    const strengths = all.filter((x) => x.p.raw >= 0.75).sort((a, b) => b.p.raw * b.p.weight - a.p.raw * a.p.weight).slice(0, 4).map((x) => ({ axis: x.axis, label: x.p.label, detail: x.p.detail }));
    const confidence = m.chars < 5000 ? 'low' : m.chars < FULL_CHARS ? 'medium' : 'high';
    const notes = [];
    if (m.reliability < 1) notes.push(`短い文章は良さを確かめきれないため、${FULL_CHARS.toLocaleString()}字に届くまで、良い点を割り引いて数えています（今は${Math.round(m.reliability * 100)}%）。`);
    if (!m.chars) notes.push('本文がまだありません。');
    return {
      version: 1,
      at: Date.now(),
      scope: opts.chapterId ? 'chapter' : 'all',
      chars: m.chars,
      chapters: m.chapters,
      kind: m.kind,
      kindLabel: KIND_LABEL[m.kind],
      confidence,
      scores: { fun: fun.score, novelty: novelty.score, market: market.score },
      verdict: verdict(market.score),
      parts: { fun: fun.parts, novelty: novelty.parts, market: market.parts },
      tags: m.tags,
      tropes: m.tropes,
      similar: similarWorks(m).map((x) => ({ id: x.work.id, title: x.work.title, author: x.work.author, year: x.work.year, label: x.work.label, shared: x.shared, why: x.work.why, facts: x.work.facts, src: x.work.src })),
      tips,
      strengths,
      notes,
      metrics: m,
    };
  }

  const THRESHOLD = 5;
  /** 「売れるか」の点から判定（5.0点以上で売れる可能性あり） */
  function verdict(market) {
    const v = Number(market);
    const ok = Number.isFinite(v) && v >= THRESHOLD;
    return { ok, label: ok ? '売れる可能性あり' : 'まだ「売れる可能性あり」に届いていません', gap: ok ? 0 : Math.round((THRESHOLD - (Number.isFinite(v) ? v : 0)) * 10) / 10 };
  }

  // ───── AI（Claude）の採点結果を、保存・表示できる形にそろえる（長さを切り、数を0〜10に収める） ─────
  const TITLES = new Set(WORKS.map((w) => w.title));
  const AXES = { fun: '面白さ', novelty: '奇抜さ', market: '売れるか' };
  function sanitizeAi(r) {
    if (!r || typeof r !== 'object') return null;
    const s = (v, n) => (typeof v === 'string' ? v.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').trim().slice(0, n) : '');
    const list = (v, k, n) => (Array.isArray(v) ? v.map((x) => s(x, n)).filter(Boolean).slice(0, k) : []);
    const ax = (o) => {
      const v = o && typeof o === 'object' && o.score !== null && o.score !== '' ? Number(o.score) : NaN;
      return Number.isFinite(v) ? { score: round1(v), reason: s(o.reason, 800) } : null;
    };
    const out = { fun: ax(r.fun), novelty: ax(r.novelty), market: ax(r.market) };
    if (!out.fun || !out.novelty || !out.market) return null;
    return Object.assign(out, {
      at: Number.isFinite(+r.at) && +r.at > 0 ? +r.at : Date.now(),
      scope: r.scope === 'chapter' ? 'chapter' : 'all',
      chapter: s(r.chapter, 80),
      chars: Number.isFinite(+r.chars) ? Math.max(0, Math.round(+r.chars)) : 0,
      logline: s(r.logline, 200),
      strengths: list(r.strengths, 6, 300),
      weaknesses: list(r.weaknesses, 6, 300),
      advice: list(r.advice, 8, 400),
      similar: (Array.isArray(r.similar) ? r.similar : []).filter((x) => x && typeof x === 'object' && TITLES.has(x.title)).slice(0, 3).map((x) => ({ title: x.title, why: s(x.why, 300) })),
      target: s(r.target, 300),
      confidence: ['low', 'medium', 'high'].includes(r.confidence) ? r.confidence : 'medium',
      note: s(r.note, 400),
    });
  }

  NS.Scoring = { WORKS, TAGS, TROPES, THRESHOLD, FULL_CHARS, CURVE, AXES, score, measure, verdict, round1, sanitizeAi, KIND_LABEL };
})(typeof globalThis !== 'undefined' ? (globalThis.Tsuzuri = globalThis.Tsuzuri || {}) : (window.Tsuzuri = window.Tsuzuri || {}));
