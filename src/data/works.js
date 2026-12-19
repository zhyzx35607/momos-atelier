// All works and captions are original to the fictional atelier.
const source = [
  ['sakura-dream', '樱花梦境', 'Sakura Dream', 'サクラの夢', '2026.03', 'portrait', ['#ffd1dc', '#ae7896', '#fff5f7', '#f08cab', '#c8b6e2'], '春日午后，落在发梢的花瓣与不想醒来的梦。', 'Petals in her hair and a spring afternoon she wishes would never end.', '髪に舞い降りる花びらと、覚めてほしくない春の夢。'],
  ['cloud-tea', '云端下午茶', 'Cloud Tea', '雲のティータイム', '2026.01', 'scene', ['#a8d8ea', '#82a6c3', '#fff9ec', '#fdbcb4', '#f49ab0'], '在软绵绵的云上摆一张小圆桌，红茶要加两颗方糖。', 'Tea for two on a cloud, with two sugar cubes each.', 'ふわふわの雲の上で、角砂糖を二つ入れた紅茶を。'],
  ['star-postman', '星星邮差', 'Star Postman', '星の郵便屋さん', '2025.11', 'fantasy', ['#c8b6e2', '#665681', '#fff0b7', '#e6adcc', '#94c8e4'], '把没说出口的话折成星星，拜托邮差送到你梦里。', 'Fold the words you never said into stars for the postman to deliver.', '言えなかった言葉を星に折り、夢へ届けてもらう。'],
  ['mint-cat', '薄荷味猫咪', 'Mint Cat', 'ミント猫', '2025.09', 'animal', ['#b8e6c8', '#557f76', '#fff5f7', '#fdbcb4', '#77bc9a'], '夏天尾巴上的一抹凉，呼噜呼噜是薄荷味的。', 'A cool summer tail and a purr that tastes like mint.', '夏のしっぽに涼しさをひとさじ。ゴロゴロ、ミント味。'],
  ['peach-train', '蜜桃号列车', 'Peach Express', 'モモ号列車', '2025.07', 'scene', ['#fdbcb4', '#ab708d', '#fff9ec', '#ed8da7', '#a8d8ea'], '下一站，桃子汽水海。请抓紧你的心跳。', 'Next stop: the Peach Soda Sea. Hold on to your heartbeat!', '次は桃ソーダの海。ときめきをしっかりつかまえて。'],
  ['rain-atelier', '雨天画室', 'Rainy Atelier', '雨のアトリエ', '2025.05', 'daily', ['#a8d8ea', '#686d96', '#fff5f7', '#c8b6e2', '#e7aba8'], '雨声是最好的白噪音，颜料在纸上慢慢开花。', 'Rain keeps time as paint blooms across the paper.', '雨音を聞きながら、紙の上で絵の具がゆっくり花開く。'],
  ['moon-greenhouse', '月亮温室', 'Moon Greenhouse', '月の温室', '2025.04', 'fantasy', ['#b1b5dd', '#626993', '#fff0bc', '#91c7ab', '#e8a3c4'], '熄灯之后，月亮替温室照看幼苗。', 'After lights out, the moon looks after the seedlings.', '消灯のあと、月が苗の世話をする。'],
  ['lemon-library', '柠檬图书馆', 'Lemon Library', 'レモン図書館', '2025.03', 'daily', ['#fff0b6', '#ad7754', '#fff9ed', '#f4b399', '#9ac6a4'], '每一本借出的书都夹一片柠檬形书签。', 'Every loan comes with a lemon-shaped bookmark.', '貸出の本には、レモン形のしおりを一枚。'],
  ['jellyfish-ballet', '水母芭蕾', 'Jellyfish Ballet', 'クラゲのバレエ', '2025.02', 'animal', ['#a9dbe9', '#606f9b', '#fff6f9', '#d8b9ee', '#f1a9c3'], '海底的舞台不用音乐，潮汐已经在数拍。', 'On the ocean floor, the tide counts out the steps.', '海の底の舞台では、潮が拍子を取ってくれる。'],
  ['berry-cottage', '草莓小屋', 'Berry Cottage', 'いちごの家', '2025.01', 'scene', ['#edb7c8', '#9d566f', '#fff4cd', '#ef8f9f', '#a6cda2'], '果酱锅里咕嘟一声，整座小屋都醒了。', 'One bubble from the jam pot wakes the whole cottage.', 'ジャム鍋がことりと鳴って、小さな家が目を覚ます。'],
  ['pocket-planet', '口袋星球', 'Pocket Planet', 'ポケットの惑星', '2024.12', 'fantasy', ['#a7acd6', '#645986', '#fff1b8', '#e8a9bd', '#a4cdb4'], '一颗小星球刚好装进口袋，出门也有风景。', 'A whole landscape, tucked into a coat pocket.', 'ポケットにすっぽり入る、持ち歩ける風景。'],
  ['bunny-bakery', '兔兔面包房', 'Bunny Bakery', 'うさぎのパン屋', '2024.11', 'animal', ['#f5c9ad', '#a77564', '#fff5e0', '#e7a3a4', '#bfca90'], '清晨第一炉面包，留给最早到的小兔。', 'The first loaf is reserved for the earliest bunny.', '朝一番のパンは、早起きのうさぎのために。'],
  ['kinoko-walk', '蘑菇散步', 'Mushroom Ramble', 'きのこ散歩', '2024.10', 'scene', ['#c1dab8', '#7c7e62', '#fff2cf', '#d99ba4', '#a9a0ce'], '走过湿软的苔藓，小伞正在慢慢撑开。', 'Across the soft moss, little umbrellas slowly open.', 'やわらかな苔を歩くと、小さな傘が開いていく。'],
  ['paper-kite', '纸鸢与风', 'Kite in the Breeze', '紙凧と風', '2024.09', 'portrait', ['#bddcea', '#77779c', '#fff7d2', '#efaabd', '#b8cea7'], '今天不用问路，风筝自己认识风。', 'No need for directions today; the kite knows the wind.', '今日は道を聞かなくても、凧が風を知っている。'],
  ['snow-tram', '冬日有轨车', 'Snow Tram', '雪の路面電車', '2024.08', 'scene', ['#b8c7e9', '#6b7191', '#fbf4e9', '#e8a2b4', '#a3c7bb'], '最后一班车从街角捎来暖光。', 'The last tram brings a little warmth around the corner.', '最終電車が、街角にあたたかな光を運んでくる。'],
  ['dawn-whale', '黎明鲸鱼', 'Dawn Whale', '夜明けのクジラ', '2024.07', 'animal', ['#a9cee3', '#596e9e', '#fff0c7', '#e6aaca', '#a7d3c6'], '天亮时，鲸鱼游过第一缕珊瑚色的光。', 'At dawn, a whale swims through the first coral light.', '夜明け、クジラが最初の珊瑚色の光を横切る。'],
]

const tools = {
  portrait: ['矢量钢笔 · 水彩边缘', 'Vector pen · watercolor edges', 'ベクターペン・水彩の縁'],
  scene: ['矢量形状 · 渐变网格', 'Vector shapes · gradients', 'ベクター図形・グラデーション'],
  fantasy: ['矢量钢笔 · 光影叠色', 'Vector pen · layered light', 'ベクターペン・光の重ね塗り'],
  animal: ['曲线工具 · 柔光描边', 'Curve tools · soft outlines', '曲線ツール・柔らかな輪郭'],
  daily: ['矢量形状 · 粉彩叠色', 'Vector shapes · layered pastels', 'ベクター図形・パステルの重ね塗り'],
}

export const workCategories = {
  all: ['全部', 'All', 'すべて'],
  portrait: ['人物', 'Portraits', '人物'],
  scene: ['场景', 'Scenes', '風景'],
  fantasy: ['幻想', 'Fantasy', '幻想'],
  animal: ['动物', 'Animals', '動物'],
  daily: ['日常', 'Everyday', '日常'],
}

export const works = source.map(([id, title, en, jp, date, category, palette, desc, enDesc, jpDesc]) => ({
  id, sceneId: id, title, en, jp, date, category, palette, desc, enDesc, jpDesc, tools: tools[category],
  width: 300,
  height: 240,
  tags: ['原创', workCategories[category][0]],
}))

export function localizedWork(work, locale = 'zh-CN') {
  const index = { 'en-US': 1, 'ja-JP': 2 }[locale] ?? 0
  return {
    ...work,
    title: [work.title, work.en, work.jp][index],
    desc: [work.desc, work.enDesc, work.jpDesc][index],
    tools: work.tools[index],
    tags: [(work.imageUrl ? ['本地图片', 'Local image', 'ローカル画像'] : ['原创', 'Original', 'オリジナル'])[index], workCategories[work.category][index]],
  }
}
