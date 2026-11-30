// 手帐博客数据：paragraphs 支持 **强调** 与换行数组
export const posts = [
  {
    id: 'new-brush',
    title: '新笔刷开箱！像棉花糖一样的手感',
    cover: ['#ffd1dc', '#ff8fab'],
    date: '2026.04.12',
    weather: '晴',
    mood: '超开心',
    tags: ['绘画日常', '工具'],
    excerpt: '等了半个月的笔刷终于到了，第一笔下去就像在云上画画……',
    paragraphs: [
      '等了半个月的新笔刷终于到了！拆快递的时候手都在抖（夸张了，但真的很期待）。',
      '第一笔下去的感觉怎么形容呢——**像用棉花糖在纸上写字**，软乎乎的但又很听话。压感从轻到重的过渡特别自然，画头发丝的时候简直是一种享受。',
      '今天用它速涂了一张樱花少女，从草稿到上色只用了两个小时，效率直接翻倍。果然，**顺手的工具会让灵感跑得更快**。',
      '明天打算挑战一下厚涂风格，祝我好运！',
    ],
  },
  {
    id: 'comiket-vlog',
    title: '第一次摆摊记：把画室搬进了展会',
    cover: ['#c8b6e2', '#a8d8ea'],
    date: '2026.03.02',
    weather: '多云',
    mood: '紧张又兴奋',
    tags: ['展会', '里程碑'],
    excerpt: '人生第一次拥有自己的小摊位，紧张到前一晚把明信片数了三遍……',
    paragraphs: [
      '人生第一次拥有自己的小摊位！前一晚紧张到把明信片数了三遍，吧唧（徽章）按颜色排了五次。',
      '开场十分钟就迎来了第一位客人，她拿起《樱花梦境》的明信片说"好温柔的颜色"——**那一刻感觉熬过的所有夜都值了**。',
      '最感动的是有个小妹妹站在摊位前看了很久，最后掏出零花钱买了一张复制原画，说她也在学画画。我偷偷在包装袋里多塞了一张签绘。',
      '收摊的时候腿已经不是自己的了，但心里满满的都是电。下次展会，**要带更多新作品来见大家**！',
    ],
  },
  {
    id: 'color-study',
    title: '配色练习：如何把"温柔"画出来',
    cover: ['#fdbcb4', '#fff9ec'],
    date: '2026.01.18',
    weather: '雪',
    mood: '平静',
    tags: ['教程', '配色'],
    excerpt: '被问到最多的问题就是"你的颜色为什么看起来软乎乎的"，今天来揭秘……',
    paragraphs: [
      '被问到最多的问题就是："饿饿，你的颜色为什么看起来软乎乎的？"今天来小小揭秘一下！',
      '我的秘诀有三个：**第一，永远不只用纯色**。粉色里加一点点紫，白色里加一点点黄，颜色就会"呼吸"起来。',
      '**第二，阴影不要用黑色**。试试用画面主色的互补色降透明度来画阴影，比如粉嫩的图用淡淡的青灰色画暗部，整体会通透很多。',
      '**第三，留一块"最亮的高光"**。整张图可以都很柔和，但一定要有一两处最亮的地方，比如眼睛里的星星光，视线就会被牢牢抓住。',
      '练习方法：每天找一张喜欢的照片，只取它的五种颜色画一张小稿。坚持一个月，配色会变成你的直觉！',
    ],
  },
  {
    id: 'all-nighter',
    title: '通宵赶稿的夜晚，还好有猫',
    cover: ['#4a4458', '#c8b6e2'],
    date: '2025.12.08',
    weather: '阴',
    mood: '困但幸福',
    tags: ['绘画日常', '猫咪'],
    excerpt: '截稿日前夜的画室实录：咖啡、猫和永远差一点的最后一笔……',
    paragraphs: [
      '截稿日前夜的画室实录：两杯咖啡、一只猫、和永远差一点的"最后一笔"。',
      '凌晨三点，我家猫"年糕"准时跳上桌子，一屁股坐在我的数位板上。**这是它表达"该睡觉了"的方式**（虽然我只能把它抱到腿上继续画）。',
      '通宵画画其实不推荐！但是夜晚有一种神奇的专注力，周围安静得只能听见笔尖的沙沙声，**灵感会像小星星一样一颗一颗亮起来**。',
      '早上七点交稿成功，倒头睡到下午。醒来发现年糕压在我画的草稿上睡着了——好吧，这次原谅你。',
    ],
  },
]

export function getPost(id) {
  return posts.find((p) => p.id === id)
}

const translations = {
  'new-brush': [
    ['Unboxing a brush as soft as marshmallow', 'My new brush makes every stroke feel like drawing on clouds.', 'The new brush finally arrived after two weeks. I could hardly wait to open it!', 'The first stroke felt **like writing with a marshmallow**. Pressure builds naturally, and drawing strands of hair feels effortless.', 'I painted a sakura girl in two hours. **A good tool helps an idea move faster**.', 'Tomorrow I’ll try a thicker painting style. Wish me luck!', 'Clear', 'Delighted', 'Studio life', 'Tools'],
    ['新しい筆、マシュマロみたいな描き心地', '待ちに待った筆の最初の一筆は、雲の上に描くみたい。', '二週間待った新しい筆が届いた！箱を開けるのが待ちきれなかった。', '最初の一筆は**マシュマロで文字を書くみたい**。筆圧が自然に変わり、髪の毛もすっと描ける。', '桜の少女が二時間で完成。**手になじむ道具はひらめきを加速させる**。', '明日は厚塗りに挑戦！', '晴れ', 'うれしい', '制作日記', '道具'],
  ],
  'comiket-vlog': [
    ['My first artist alley table', 'I counted the postcards three times the night before my first event.', 'My first table! I counted the postcards three times and sorted the pins by color five times.', 'A visitor picked up a Sakura Dream postcard and said the colors were gentle. **Every late night felt worth it**.', 'A young artist bought a print with her pocket money. I slipped a signed sketch into her bag.', 'I could barely stand at closing time, but I went home full of energy. **I’ll bring more work next time**!', 'Cloudy', 'Nervous and excited', 'Events', 'Milestones'],
    ['初出展、会場にアトリエを運ぶ', '初めての出展の前夜、ポストカードを三回も数えた。', '初めての小さなブース。前夜はポストカードを三回数え、缶バッジを五回並べ直した。', 'お客さんが桜の夢のカードを手に取り、優しい色だと言ってくれた。**夜更かしが全部報われた気がした**。', '絵を学んでいる子がお小遣いで複製画を買ってくれた。袋にサイン入りの絵を忍ばせた。', '閉場には足が棒だったけど、心は元気いっぱい。**次はもっと作品を持っていこう**！', '曇り', '緊張とわくわく', 'イベント', '節目'],
  ],
  'color-study': [
    ['Color study: painting gentleness', 'Here’s how I make my palette feel soft.', 'People often ask how I make my colors look soft. Here are three things I try.', '**Mix your colors.** Add violet to pink and yellow to white so the palette can breathe.', '**Try tinted shadows.** A little blue-gray in the shaded areas makes a rosy painting feel clearer.', '**Keep a bright highlight.** A tiny star of light can guide the eye across an otherwise soft painting.', 'Pick five colors from a favorite photo and make a thumbnail. Try it every day for a month.', 'Snow', 'Calm', 'Tutorial', 'Palette'],
    ['配色練習：やさしさを描くには', 'ふんわりした色を作る、小さなコツを書きました。', 'どうしてそんなに柔らかい色なの？とよく聞かれる。私の三つのコツを紹介。', '**色を混ぜる。** ピンクに紫、白に黄色を少し足すと、色が息をする。', '**影にも色を入れる。** ピンクの絵の影に青灰色を入れると透明感が増す。', '**一番明るい光を残す。** 小さな星の光が柔らかい画面の中で目を引く。', '好きな写真から五色選んで小さな絵を描く。一か月続けてみよう。', '雪', '穏やか', 'チュートリアル', '配色'],
  ],
  'all-nighter': [
    ['An all-nighter, with a cat', 'Coffee, a cat, and the last stroke that never quite seems final.', 'The deadline eve: two coffees, one cat, and a last stroke that wasn’t the last.', 'At three, Mochi sat on the tablet. **That’s his way of saying it’s bedtime**. I moved him to my lap.', 'I don’t recommend all-nighters. But when the studio is quiet, **ideas light up like little stars**.', 'I sent the piece at seven and slept until afternoon. Mochi fell asleep on the sketch, so I forgave him.', 'Overcast', 'Sleepy and happy', 'Studio life', 'Cats'],
    ['徹夜の原稿と、そばにいる猫', 'コーヒーと猫、そしていつまでも終わらない最後の一筆。', '締切前夜。コーヒー二杯、猫一匹、そして終わらない最後の一筆。', '午前三時、モチが液タブに座った。**そろそろ寝よう、の合図**。膝に移ってもらった。', '徹夜はおすすめしない。でも静かなアトリエでは、**ひらめきが星のように灯る**。', '七時に納品し、午後まで寝た。モチも下描きの上で寝ていたので、許してあげた。', '曇り', '眠いけど幸せ', '制作日記', '猫'],
  ],
}
export function localizedPost(post, locale) {
  const fields = translations[post.id]?.[locale === 'en-US' ? 0 : locale === 'ja-JP' ? 1 : -1]
  if (!fields) return post
  const [title, excerpt, ...rest] = fields
  const [weather, mood, ...tags] = rest.slice(-4)
  return { ...post, title, excerpt, paragraphs: rest.slice(0, -4), weather, mood, tags }
}
