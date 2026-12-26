export const MAP_TYPES = {
  town: '城镇',
  sect: '宗门',
  wilds: '山野',
  market: '坊市',
  secret: '秘境',
  ruin: '遗迹'
};

export const MAP_STATUS = {
  normal: '安宁',
  ruined: '残破',
  occupied: '被占据',
  secret: '隐秘',
  unstable: '动荡'
};

export const DANGER_LABELS = ['无', '微', '低', '中', '高', '极'];

export const PLACE_TYPES = {
  library: '藏经',
  training: '演武',
  alchemy: '丹房',
  forge: '器坊',
  hall: '殿堂',
  courtyard: '院落',
  shop: '商铺',
  garden: '药园',
  cave: '洞府',
  wild: '野地',
  pavilion: '楼阁'
};

const PLACE_TEMPLATES = {
  sect: [
    { name: '藏经阁', type: 'library', desc: '陈列功法玉简与典籍经卷，寻常弟子只能在外阁翻阅。' },
    { name: '演武堂', type: 'training', desc: '宗门弟子切磋斗法之处，木桩与石锁上留着新旧痕迹。' },
    { name: '丹房', type: 'alchemy', desc: '药香终年不散，几座丹炉轮流开火，炉灰堆在墙角。' },
    { name: '任务堂', type: 'hall', desc: '承接宗门差事与赏罚公告的地方，往来弟子络绎不绝。' },
    { name: '弟子居', type: 'courtyard', desc: '低阶弟子居住的院落，屋舍整齐，夜里常有人低声论道。' }
  ],
  town: [
    { name: '客栈', type: 'shop', desc: '南来北往的落脚处，大堂里总能听到些真假难辨的消息。' },
    { name: '药铺', type: 'shop', desc: '柜台后摆着寻常草药与几样低阶灵材，掌柜识人极准。' },
    { name: '茶馆', type: 'shop', desc: '说书人一拍醒木，散修与凡人都安静下来。' },
    { name: '杂货铺', type: 'shop', desc: '符纸、火折与旧法器混在一处，偶尔能淘到便宜货。' }
  ],
  market: [
    { name: '摊位区', type: 'shop', desc: '沿街支起的摊位，灵草与法器在灯火下泛着微光。' },
    { name: '鉴宝阁', type: 'pavilion', desc: '替人掌眼估价的老字号，进出者多不愿露脸。' },
    { name: '拍卖行', type: 'pavilion', desc: '压轴之物只对持帖之人开放，叫价声一浪高过一浪。' }
  ],
  wilds: [
    { name: '林间小径', type: 'wild', desc: '被兽蹄踩出的窄道，两侧灌木上挂着带血的毛。' },
    { name: '溪涧', type: 'wild', desc: '山泉从石缝里淌出，溪边泥地上有新鲜的饮水痕迹。' },
    { name: '兽穴', type: 'cave', desc: '半掩在藤蔓后的洞穴，里头传来低沉的呼吸声。' }
  ],
  secret: [
    { name: '洞府入口', type: 'cave', desc: '石门半塌，残存的禁制在暗处一闪一闪。' },
    { name: '幽深石道', type: 'cave', desc: '石壁渗水，越往里走灵气越浓，也越让人心悸。' },
    { name: '核心石室', type: 'hall', desc: '石室中央的地纹早已干涸，像是许久无人来过。' }
  ],
  ruin: [
    { name: '残垣', type: 'wild', desc: '断墙间长满荒草，偶尔能翻出锈蚀的旧物。' },
    { name: '地宫入口', type: 'cave', desc: '石阶向下没入黑暗，风里带着陈旧的土腥味。' },
    { name: '坍塌石殿', type: 'hall', desc: '半座石殿被山体压塌，残存的梁柱仍撑着最后一点空间。' }
  ]
};

/** 为地点补齐内部小地点：已有记录做清洗，没有则按类型生成模板。 */
export function normalizeMapPlaces(node) {
  if (!node || typeof node !== 'object') return [];
  const existing = Array.isArray(node.places) ? node.places : [];
  const template = PLACE_TEMPLATES[node.type] || [];
  const source = existing.length ? existing : template;
  const seen = new Set();
  const places = [];
  for (const raw of source) {
    const name = String(raw?.name || '').trim().slice(0, 20);
    if (!name || seen.has(name)) continue;
    seen.add(name);
    places.push({
      id:
        typeof raw.id === 'string' && raw.id
          ? raw.id
          : `place_${node.id}_${places.length}`,
      name,
      type: PLACE_TYPES[raw.type] ? raw.type : 'hall',
      desc: typeof raw.desc === 'string' ? raw.desc.slice(0, 120) : '',
      discovered: raw.discovered !== false
    });
    if (places.length >= 12) break;
  }
  node.places = places;
  return places;
}

export function findMapPlace(node, key) {
  const text = String(key || '').trim();
  if (!text) return null;
  return (node?.places || []).find((place) => place.id === text || place.name === text) || null;
}

export function currentMapPlace(map) {
  if (!map?.currentPlaceId) return null;
  return findMapPlace(currentMapNode(map), map.currentPlaceId);
}

export function mapPlaceTypeLabel(type) {
  return PLACE_TYPES[type] || '内部区域';
}

export function createInitialMap(startId = 'qixuanmen_gate') {
  const map = {
    currentId: 'qixuanmen_gate',
    nodes: [
      {
        id: 'qixuanmen_gate',
        name: '七玄门',
        type: 'sect',
        desc: '彩霞山中的江湖门派，内门与外门弟子分居前后山，晨钟暮鼓，戒律森严。',
        danger: 0,
        status: 'normal',
        discovered: true,
        x: 50,
        y: 28,
        links: ['shenshou_valley', 'caixia_wilds', 'qingniu_town']
      },
      {
        id: 'shenshou_valley',
        name: '神手谷',
        type: 'secret',
        desc: '墨大夫隐居的药谷，终年药香不散，谷中深处总有些见不得光的东西。',
        danger: 1,
        status: 'normal',
        discovered: true,
        x: 24,
        y: 22,
        links: ['qixuanmen_gate', 'jujian_gate']
      },
      {
        id: 'caixia_wilds',
        name: '彩霞山外围',
        type: 'wilds',
        desc: '古木参天，雾气终年不散，一阶妖兽的足迹隐没在湿泥与腐叶之间。',
        danger: 2,
        status: 'normal',
        discovered: true,
        x: 38,
        y: 56,
        links: [
          'qixuanmen_gate',
          'qingniu_town',
          'sunset_valley',
          'ancient_cave',
          'blackwind_stockade',
          'wuligou',
          'baimang_mountain'
        ]
      },
      {
        id: 'qingniu_town',
        name: '青牛镇',
        type: 'town',
        desc: '越国镜州的小镇，客栈、药铺与坊市沿街铺开，往来多是凡人与低阶散修。',
        danger: 0,
        status: 'normal',
        discovered: true,
        x: 66,
        y: 50,
        links: [
          'qixuanmen_gate',
          'caixia_wilds',
          'qingniu_market',
          'wuligou',
          'jingzhou_city'
        ]
      },
      {
        id: 'qingniu_market',
        name: '青牛镇坊市',
        type: 'market',
        desc: '散修聚集的坊市，灵石、丹药与法器在此流转，消息也在此买卖。',
        danger: 1,
        status: 'normal',
        discovered: true,
        x: 84,
        y: 66,
        links: ['qingniu_town', 'yanyue_sect']
      },
      {
        id: 'sunset_valley',
        name: '落霞谷',
        type: 'wilds',
        desc: '谷中终年笼罩赤色薄雾，传闻有异果成熟。',
        danger: 3,
        status: 'normal',
        discovered: false,
        x: 12,
        y: 52,
        links: ['caixia_wilds']
      },
      {
        id: 'ancient_cave',
        name: '古修洞府',
        type: 'secret',
        desc: '半塌的洞府石门后，隐约残留着上古禁制的波动。',
        danger: 4,
        status: 'secret',
        discovered: false,
        x: 28,
        y: 78,
        links: ['caixia_wilds']
      },
      {
        id: 'blackwind_stockade',
        name: '黑风寨',
        type: 'ruin',
        desc: '山匪盘踞的寨子，寨墙上挂着褪色的黑旗。',
        danger: 4,
        status: 'occupied',
        discovered: false,
        x: 84,
        y: 22,
        links: ['caixia_wilds']
      },
      {
        id: 'wuligou',
        name: '五里沟',
        type: 'town',
        desc: '青牛镇附近的小村庄，民风淳朴，盛产一种名为赤灵果的野果。',
        danger: 0,
        status: 'normal',
        discovered: true,
        x: 56,
        y: 64,
        links: ['qingniu_town', 'caixia_wilds', 'baimang_mountain']
      },
      {
        id: 'jingzhou_city',
        name: '镜洲城',
        type: 'town',
        desc: '越国镜洲第一大城，繁华热闹，江湖帮派林立。',
        danger: 0,
        status: 'normal',
        discovered: true,
        x: 76,
        y: 38,
        links: ['qingniu_town', 'yuejing', 'tainanshan']
      },
      {
        id: 'yuejing',
        name: '越京',
        type: 'town',
        desc: '越国皇都，繁华无比，暗地里却被修仙势力渗透控制。',
        danger: 1,
        status: 'normal',
        discovered: true,
        x: 92,
        y: 48,
        links: ['jingzhou_city', 'yanyue_sect', 'tainanshan']
      },
      {
        id: 'baimang_mountain',
        name: '百莽山',
        type: 'wilds',
        desc: '野兽出没的原始山林，人迹罕至，常有采药人在此失踪。',
        danger: 3,
        status: 'normal',
        discovered: true,
        x: 34,
        y: 74,
        links: ['wuligou', 'caixia_wilds', 'xuese_forbidden']
      },
      {
        id: 'tainanshan',
        name: '太南山',
        type: 'market',
        desc: '著名的散修交易地点，常年举办太南小会，供低阶修士互通有无。',
        danger: 1,
        status: 'normal',
        discovered: true,
        x: 72,
        y: 80,
        links: [
          'jingzhou_city',
          'yuejing',
          'huadao_dock',
          'huangfeng_valley',
          'tianque_fort'
        ]
      },
      {
        id: 'huangfeng_valley',
        name: '黄枫谷',
        type: 'sect',
        desc: '越国七大派之一，谷中枫叶如血，是许多低阶修士向往的修行之地。',
        danger: 1,
        status: 'normal',
        discovered: true,
        x: 58,
        y: 90,
        links: [
          'tainanshan',
          'huadao_dock',
          'lingkuang_mountain',
          'xuese_forbidden',
          'tianque_fort'
        ]
      },
      {
        id: 'lingkuang_mountain',
        name: '灵矿山',
        type: 'secret',
        desc: '越国境内最大的一条灵石矿脉，由七大派共同掌管。',
        danger: 2,
        status: 'secret',
        discovered: true,
        x: 68,
        y: 88,
        links: ['huangfeng_valley', 'xuese_forbidden', 'tianque_fort']
      },
      {
        id: 'xuese_forbidden',
        name: '血色禁地',
        type: 'secret',
        desc: '越国七派为弟子准备的残酷试炼之地，内有筑基丹主药。',
        danger: 4,
        status: 'secret',
        discovered: true,
        x: 52,
        y: 82,
        links: ['huangfeng_valley', 'lingkuang_mountain', 'baimang_mountain']
      },
      {
        id: 'yanyue_sect',
        name: '掩月宗',
        type: 'sect',
        desc: '越国七大派之一，以女修为主。',
        danger: 1,
        status: 'normal',
        discovered: true,
        x: 92,
        y: 60,
        links: ['yuejing', 'qingniu_market']
      },
      {
        id: 'huadao_dock',
        name: '化刀坞',
        type: 'sect',
        desc: '越国七大派之一，以独特的刀修功法闻名，战斗力强悍。',
        danger: 2,
        status: 'normal',
        discovered: true,
        x: 64,
        y: 74,
        links: ['tainanshan', 'huangfeng_valley']
      },
      {
        id: 'jujian_gate',
        name: '巨剑门',
        type: 'sect',
        desc: '越国七大派之一，门下弟子多背负巨剑，以力量著称。',
        danger: 1,
        status: 'normal',
        discovered: true,
        x: 42,
        y: 16,
        links: ['shenshou_valley']
      },
      {
        id: 'tianque_fort',
        name: '天阙堡',
        type: 'sect',
        desc: '越国七大派之一，宗门依山而建，以防御阵法和冷厉作风著称。',
        danger: 2,
        status: 'normal',
        discovered: true,
        x: 86,
        y: 86,
        links: ['lingkuang_mountain', 'huangfeng_valley', 'tainanshan']
      }
    ]
  };
  const startNode = map.nodes.find((node) => node.id === startId);
  if (startNode) {
    map.currentId = startNode.id;
    startNode.discovered = true;
  }
  return map;
}

/**
 * 不同出身的开局落脚点；同一出身有多个候选时随机择一。
 */
const BACKGROUND_START_SCENES = {
  mortal: ['qingniu_town'],
  rogue: ['qingniu_town', 'caixia_wilds'],
  clan: ['qingniu_town', 'qingniu_market'],
  sect: ['qixuanmen_gate'],
  herbalist: ['shenshou_valley'],
  hunter: ['caixia_wilds'],
  merchant: ['qingniu_market'],
  outcast: ['sunset_valley']
};

export const START_SCENES = [
  {
    id: 'qixuanmen_gate',
    name: '七玄门',
    title: '山门晨钟',
    desc: '山门晨钟，宗门弟子与外门杂役往来之地。',
    text: '越国镜州，彩霞山。\n\n七玄门的晨钟惊起满山寒鸦。你背着药篓从山道上下来，掌心还残留着昨夜吐纳的凉意。墨大夫传下的那篇口诀，你越练越觉得不对劲，像有一双眼睛在暗处看着。\n\n山道拐角，一个青衫少年拦住去路，上下打量你：「你就是新来的那个记名弟子？」\n\n【抉择】1. 拱手见礼 2. 绕开他继续走 3. 反问他姓名'
  },
  {
    id: 'qingniu_town',
    name: '青牛镇',
    title: '暮色投店',
    desc: '山下小镇，客栈、药铺与消息都在此处汇集。',
    text: '越国镜州，青牛镇。\n\n暮色压在青瓦屋檐上，街口的酒旗被山风吹得猎猎作响。你揣着仅有的几块下品灵石，在药铺与客栈之间停下脚步。\n\n一个背着药篓的老者从你身边经过，忽然回头看了你一眼：「小友面生，是刚入这行的散修？」\n\n【抉择】1. 向他打听坊市 2. 先找客栈落脚 3. 装作没听见继续走'
  },
  {
    id: 'qingniu_market',
    name: '青牛镇坊市',
    title: '坊市灯火',
    desc: '沿河铺开的坊市，灵草、符箓与法器在此交易。',
    text: '越国镜州，青牛镇坊市。\n\n坊市沿河铺开，摊位上的灵草、符箓与残破法器在暮色里泛着微光。摊主们压着嗓子讨价还价，偶尔有一道神识从你身上扫过。\n\n一个蒙着面纱的女修在你摊前停下，指尖点了点你面前那几株灵草：「这些，怎么卖？」\n\n【抉择】1. 先探她的底价 2. 报个高价 3. 说不卖，只想换丹药'
  },
  {
    id: 'shenshou_valley',
    name: '神手谷',
    title: '药谷晨露',
    desc: '药香弥漫的山谷，采药与炼丹之人的落脚处。',
    text: '越国镜州，神手谷。\n\n谷口药香浓得化不开，石阶两侧晒着成排的草药。你背着药篓从坡上下来，衣袖上还沾着清晨的露水。\n\n药庐的门半掩着，里面传来一声压低的咳嗽，随即有人道：「药材放门口，账自己记上。别进来。」\n\n【抉择】1. 放下药材就走 2. 隔着门问一句 3. 悄悄往门内看一眼'
  },
  {
    id: 'caixia_wilds',
    name: '彩霞山外围',
    title: '雾林兽径',
    desc: '妖兽出没的雾林，猎户与散修常在此历练。',
    text: '越国镜州，彩霞山外围。\n\n古木遮天，雾气在腐叶间缓缓流动。你循着兽径走了半日，靴底沾满湿泥，腰间的柴刀被手心攥得发烫。\n\n前方灌木忽然一晃，几枚带血的兽爪印一直延伸到雾里。\n\n【抉择】1. 循着爪印追下去 2. 先在原地布个简易陷阱 3. 退回去，另寻猎物'
  },
  {
    id: 'sunset_valley',
    name: '落霞谷',
    title: '赤雾旧棚',
    desc: '赤雾缭绕的荒谷，少有修士踏足。',
    text: '越国镜州，落霞谷。\n\n赤色薄雾漫过谷底，连日光也被染成暗红。你在一处废弃的猎户棚屋前停下，屋内还残留着半截熄灭的火堆。\n\n火堆旁有一道新鲜的脚印，比常人大了一圈，脚印尽头，谷道深处传来极轻的铃响。\n\n【抉择】1. 循着脚印入谷 2. 在棚屋等到天亮 3. 先搜一搜屋里留下的东西'
  }
];

export function startSceneById(id) {
  return START_SCENES.find((scene) => scene.id === id) || null;
}

/**
 * 把舆图地点转换为可用的开局场景，供“从地图选择出生点”使用。
 */
export function startSceneFromNode(nodeId) {
  if (!nodeId) return null;
  const map = createInitialMap(nodeId);
  const node = map.nodes.find((item) => item.id === nodeId);
  if (!node) return null;
  return {
    id: node.id,
    name: node.name,
    region: '越国',
    title: `${node.name}落脚`,
    desc: node.desc || '',
    text: `你几经辗转，来到${node.name}。${node.desc || ''}\n\n四下打量片刻，你决定先在此处安顿下来，再慢慢打听修行界的消息。`
  };
}

export function startSceneIdsFor(backgroundId) {
  return BACKGROUND_START_SCENES[backgroundId] || ['qixuanmen_gate'];
}

export function startSceneNamesFor(backgroundId) {
  return startSceneIdsFor(backgroundId)
    .map((id) => startSceneById(id)?.name)
    .filter(Boolean);
}

export function pickStartScene(backgroundId = '', seed = null) {
  const ids = BACKGROUND_START_SCENES[backgroundId] || ['qixuanmen_gate', 'qingniu_town'];
  const index = Number.isFinite(seed)
    ? Math.abs(Math.floor(seed)) % ids.length
    : Math.floor(Math.random() * ids.length);
  return startSceneById(ids[index]) || START_SCENES[0];
}

export function findMapNode(map, key) {
  if (!map || !Array.isArray(map.nodes)) return null;
  const text = String(key || '').trim();
  if (!text) return null;
  return map.nodes.find((node) => node.id === text || node.name === text) || null;
}

export function currentMapNode(map) {
  return findMapNode(map, map?.currentId);
}

/**
 * 舆图节点的显示位置：只做渲染用的错位，不改动存档坐标。
 * 对坐标过近的节点按黄金角螺旋推开，当前地点保持原位，其余尽量靠近原位。
 */
export function layoutMapNodes(nodes, currentId = null, selectedId = null, minDistance = 12.5) {
  const list = (nodes || []).filter(
    (node) => node && Number.isFinite(Number(node.x)) && Number.isFinite(Number(node.y))
  );
  const priorityOf = (node) =>
    node.id === currentId ? 0 : node.id === selectedId ? 1 : 2;
  const ordered = [...list].sort(
    (a, b) =>
      priorityOf(a) - priorityOf(b) ||
      Number(a.y) - Number(b.y) ||
      Number(a.x) - Number(b.x)
  );
  const positionOf = new Map();
  const placed = [];
  const clampPct = (value) => Math.max(4, Math.min(96, value));
  for (const node of ordered) {
    const originX = Number(node.x);
    const originY = Number(node.y);
    let x = originX;
    let y = originY;
    for (let attempt = 0; attempt < 30; attempt += 1) {
      const clash = placed.some(
        (point) => Math.hypot(point.x - x, (point.y - y) * 1.15) < minDistance
      );
      if (!clash) break;
      const angle = attempt * 2.399963229728653;
      const radius = 6 + attempt * 1.5;
      x = clampPct(originX + Math.cos(angle) * radius);
      y = clampPct(originY + Math.sin(angle) * radius);
    }
    placed.push({ x, y });
    positionOf.set(node.id, { x, y });
  }
  return positionOf;
}

export function travelTargets(map) {
  const current = currentMapNode(map);
  if (!current) return [];
  return (current.links || [])
    .map((id) => findMapNode(map, id))
    .filter((node) => node && node.discovered !== false);
}

export function adjacentNodes(map, id) {
  const node = findMapNode(map, id);
  if (!node) return [];
  return (node.links || []).map((linkId) => findMapNode(map, linkId)).filter(Boolean);
}

export function mapTypeLabel(type) {
  return MAP_TYPES[type] || '未知之地';
}

export function mapStatusLabel(status) {
  return MAP_STATUS[status] || '安宁';
}

export function dangerLabel(danger) {
  return DANGER_LABELS[Math.max(0, Math.min(5, Math.round(Number(danger) || 0)))];
}

export function mapSnapshot(state) {
  const map = state.map;
  if (!map) return '';
  const current = currentMapNode(map);
  const place = currentMapPlace(map);
  const targets = travelTargets(map).map((node) => node.name);
  const known = map.nodes
    .filter((node) => node.discovered !== false)
    .map((node) => `${node.name}${node.status && node.status !== 'normal' ? `（${mapStatusLabel(node.status)}）` : ''}`);
  const inside =
    (current?.places || [])
      .filter((item) => item.discovered !== false)
      .map((item) => item.name)
      .join('、') || '无';
  return `${map.zone ? '地区 '+map.zone+'；' : ''}身处：${current?.name || state.location}${place ? ` · ${place.name}` : ''}；内部地点：${inside}；可前往：${
    targets.join('、') || '无'
  }；已知地点：${known.join('、') || '无'}`;
}
