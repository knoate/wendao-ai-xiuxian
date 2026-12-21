import { createRng } from '../util/rng.js';
import { beastAttackBonus, puppetDefenseBonus } from './proficiency.js';

const PHASE_NAMES = ['初期', '中期', '后期', '大圆满'];

export const REALMS = [
  {
    name: '炼气',
    suffix: '期',
    stages: 13,
    stageNames: [
      '一层',
      '二层',
      '三层',
      '四层',
      '五层',
      '六层',
      '七层',
      '八层',
      '九层',
      '十层',
      '十一层',
      '十二层',
      '十三层'
    ],
    baseExp: 60,
    lifespan: 100,
    chance: 88,
    power: 1
  },
  { name: '筑基', suffix: '', stages: 4, stageNames: PHASE_NAMES, baseExp: 700, lifespan: 200, chance: 72, power: 4 },
  { name: '结丹', suffix: '', stages: 4, stageNames: PHASE_NAMES, baseExp: 1800, lifespan: 500, chance: 58, power: 12 },
  { name: '元婴', suffix: '', stages: 4, stageNames: PHASE_NAMES, baseExp: 4200, lifespan: 1000, chance: 46, power: 30 },
  { name: '化神', suffix: '', stages: 4, stageNames: PHASE_NAMES, baseExp: 9000, lifespan: 2000, chance: 36, power: 65 },
  { name: '炼虚', suffix: '', stages: 4, stageNames: PHASE_NAMES, baseExp: 16000, lifespan: 3500, chance: 28, power: 120 },
  { name: '合体', suffix: '', stages: 4, stageNames: PHASE_NAMES, baseExp: 23000, lifespan: 6000, chance: 22, power: 210 },
  { name: '大乘', suffix: '', stages: 4, stageNames: PHASE_NAMES, baseExp: 28000, lifespan: 10000, chance: 16, power: 360 },
  { name: '渡劫', suffix: '', stages: 4, stageNames: PHASE_NAMES, baseExp: 34000, lifespan: 20000, chance: 10, power: 600 }
];

export const ROOT_ELEMENTS = {
  metal: {
    name: '金',
    color: '#d9c27a',
    desc: '锋芒外露，攻伐凌厉。',
    bonus: { atk: 2 }
  },
  wood: {
    name: '木',
    color: '#79b8a1',
    desc: '生机绵长，气血充盈。',
    bonus: { hp: 15 }
  },
  water: {
    name: '水',
    color: '#6fb7d8',
    desc: '灵息澄澈，灵力深厚。',
    bonus: { spirit: 12 }
  },
  fire: {
    name: '火',
    color: '#ff8a4a',
    desc: '炽烈张扬，攻伐与灵力兼备。',
    bonus: { atk: 1, spirit: 6 }
  },
  earth: {
    name: '土',
    color: '#c9a96a',
    desc: '厚重载物，护体养生。',
    bonus: { def: 2, hp: 10 }
  },
  thunder: {
    name: '雷',
    color: '#c9a6ff',
    desc: '霸道绝伦，攻伐与身法并进。',
    bonus: { atk: 2, agi: 1 }
  },
  ice: {
    name: '冰',
    color: '#9fd0e8',
    desc: '清冷沉静，护体养灵。',
    bonus: { def: 2, spirit: 8 }
  },
  wind: {
    name: '风',
    color: '#9fd8c4',
    desc: '轻灵迅捷，身法出众。',
    bonus: { agi: 2 }
  }
};

export const ROOT_ELEMENT_KEYS = [
  'metal',
  'wood',
  'water',
  'fire',
  'earth',
  'thunder',
  'ice',
  'wind'
];

const FIVE_ELEMENTS = ['metal', 'wood', 'water', 'fire', 'earth'];

export const ROOTS = [
  {
    id: 'heaven',
    name: '天灵根',
    desc: '万中无一，五行为用，可自选一种本命灵根，吐纳如饮水。',
    exp: 1.5,
    chance: 15,
    elementSlots: 1,
    allowedElements: ROOT_ELEMENT_KEYS,
    defaultElements: ['fire']
  },
  {
    id: 'variant',
    name: '异灵根',
    desc: '雷、冰、风三种异灵根可选，修行迅捷，却易遭旁人觊觎。',
    exp: 1.3,
    chance: 8,
    elementSlots: 1,
    allowedElements: ['thunder', 'ice', 'wind'],
    defaultElements: ['thunder']
  },
  {
    id: 'dual',
    name: '双灵根',
    desc: '自选两种五行灵根，相生相济，稳扎稳打，仙途可期。',
    exp: 1.12,
    chance: 3,
    elementSlots: 2,
    allowedElements: FIVE_ELEMENTS,
    defaultElements: ['wood', 'fire']
  },
  {
    id: 'false',
    name: '伪灵根',
    desc: '灵根驳杂，唯以勤补拙；可择两种五行灵根勉强相济。',
    exp: 1,
    chance: 0,
    wit: 1,
    elementSlots: 2,
    allowedElements: FIVE_ELEMENTS,
    defaultElements: ['water', 'earth']
  }
];

export function normalizeRootElements(root, requested = []) {
  const allowed =
    Array.isArray(root?.allowedElements) && root.allowedElements.length
      ? root.allowedElements
      : ROOT_ELEMENT_KEYS;
  const slots = Math.max(1, Math.min(5, Number(root?.elementSlots) || 1));
  const chosen = [];
  for (const value of Array.isArray(requested) ? requested : []) {
    const key = String(value || '').trim();
    if (!allowed.includes(key) || chosen.includes(key)) continue;
    chosen.push(key);
    if (chosen.length >= slots) break;
  }
  for (const key of [...(root?.defaultElements || []), ...allowed]) {
    if (chosen.length >= slots) break;
    if (!chosen.includes(key)) chosen.push(key);
  }
  return chosen.slice(0, slots);
}

export const BACKGROUNDS = [
  {
    id: 'mortal',
    name: '凡人出身',
    desc: '家徒四壁，身无长物，唯有胆气与一条命。',
    stones: 10,
    reputation: 0,
    items: [{ id: 'heal_pill', qty: 1 }],
    skills: []
  },
  {
    id: 'rogue',
    name: '散修出身',
    desc: '浪迹市井多年，粗通拳脚，见过些世面。',
    stones: 50,
    reputation: 5,
    items: [
      { id: 'heal_pill', qty: 2 },
      { id: 'talisman', qty: 1 }
    ],
    skills: ['御风步']
  },
  {
    id: 'clan',
    name: '家族子弟',
    desc: '出身修真世家，衣食无忧，却背负族中期望。',
    stones: 200,
    reputation: 20,
    items: [
      { id: 'qi_pill', qty: 2 },
      { id: 'heal_pill', qty: 1 }
    ],
    skills: []
  },
  {
    id: 'sect',
    name: '宗门弟子',
    desc: '黄枫谷外门弟子，有功法可循，也受戒律拘束。',
    stones: 120,
    reputation: 30,
    items: [
      { id: 'qi_pill', qty: 1 },
      { id: 'break_pill', qty: 1 }
    ],
    skills: ['引气诀']
  },
  {
    id: 'herbalist',
    name: '药童出身',
    desc: '自幼在药庐打杂，识得百草，也见惯了病痛与人心。',
    stones: 35,
    reputation: 8,
    attrs: { con: 1, spr: 1 },
    items: [
      { id: 'spirit_herb', qty: 3 },
      { id: 'heal_pill', qty: 1 }
    ],
    skills: []
  },
  {
    id: 'hunter',
    name: '山野猎户',
    desc: '在青牛山外围追过妖狼、下过套索，脚力与胆色远超常人。',
    stones: 25,
    reputation: 2,
    attrs: { agi: 2 },
    items: [
      { id: 'talisman', qty: 1 },
      { id: 'beast_core', qty: 1 }
    ],
    skills: ['御风步']
  },
  {
    id: 'merchant',
    name: '商贾之子',
    desc: '家中经营灵材铺子，自幼耳濡目染，最懂讨价还价与察言观色。',
    stones: 320,
    reputation: 12,
    attrs: { luck: 1, wit: 1 },
    items: [
      { id: 'qi_pill', qty: 1 },
      { id: 'cloth_robe', qty: 1 }
    ],
    skills: []
  },
  {
    id: 'outcast',
    name: '魔道遗孤',
    desc: '幼年在一场围剿中失去师门，身负魔道功法，也背着说不清的旧债。',
    stones: 60,
    reputation: -15,
    attrs: { str: 1, con: 1 },
    items: [
      { id: 'talisman', qty: 1 },
      { id: 'break_pill', qty: 1 }
    ],
    skills: ['火球术'],
    flags: { demonBlood: true }
  }
];

export const TRAITS = [
  {
    id: 'keen',
    name: '过目不忘',
    desc: '看过的经文一遍便记在心上，杂学旁收也能触类旁通。',
    attrs: { wit: 2, spr: 1 },
    skills: ['引气诀'],
    summary: '悟性 +2，神识 +1，开局习得引气诀'
  },
  {
    id: 'strong',
    name: '天生神力',
    desc: '筋骨生来强健，寻常修士要使三分的力气，你只消一分。',
    attrs: { str: 3, con: 1 },
    summary: '根骨 +3，体魄 +1'
  },
  {
    id: 'lucky',
    name: '福缘深厚',
    desc: '冥冥之中总有一线生机，灾祸临头也常能逢凶化吉。',
    attrs: { luck: 3 },
    stones: 50,
    items: [{ id: 'talisman', qty: 1 }],
    summary: '气运 +3，灵石 +50，护身符×1'
  },
  {
    id: 'swordheart',
    name: '剑心通明',
    desc: '见剑而喜，闻剑而静，仿佛前世便与剑有约。',
    attrs: { agi: 2, str: 1 },
    skills: ['青木剑诀'],
    summary: '身法 +2，根骨 +1，开局习得青木剑诀'
  },
  {
    id: 'herb',
    name: '药骨天成',
    desc: '血脉里带着草木清香，服用丹药与辨识灵草都格外敏锐。',
    attrs: { con: 2, spr: 1 },
    items: [
      { id: 'spirit_herb', qty: 3 },
      { id: 'heal_pill', qty: 1 }
    ],
    summary: '体魄 +2，神识 +1，凝露草×3，疗伤丹×1'
  },
  {
    id: 'street_smart',
    name: '市井机灵',
    desc: '在人群里滚大，懂得看人下菜碟，也懂得什么时候该装傻。',
    attrs: { luck: 1, wit: 1 },
    stones: 80,
    reputation: 5,
    summary: '气运 +1，悟性 +1，灵石 +80'
  },
  {
    id: 'spirit_eye',
    name: '天生灵眸',
    desc: '自幼能看见灵气流转的微光，辨草识丹、观人气息都比旁人快一步。',
    attrs: { spr: 3, wit: 1 },
    flags: { spiritEye: true },
    summary: '神识 +3，悟性 +1，可望见灵气流转'
  },
  {
    id: 'iron_body',
    name: '铜皮铁骨',
    desc: '摔打惯了的身子，寻常刀剑难伤，扛得住常人扛不住的苦。',
    attrs: { con: 3 },
    summary: '体魄 +3，气血与防御随之提升'
  },
  {
    id: 'merchant_gift',
    name: '经商奇才',
    desc: '天生会算账，三句话能摸清对方底价，也懂得把死物卖成活钱。',
    attrs: { luck: 1, wit: 1 },
    stones: 150,
    reputation: 8,
    summary: '气运 +1，悟性 +1，灵石 +150，声望 +8'
  },
  {
    id: 'lone_star',
    name: '孤煞之命',
    desc: '命里带煞，亲近之人多难长久；可煞气也让你出手格外狠厉。',
    attrs: { str: 2, agi: 2, luck: -2 },
    reputation: -5,
    breakthrough: -5,
    summary: '根骨 +2，身法 +2，气运 -2，突破 -5%'
  },
  {
    id: 'calm_mind',
    name: '道心澄明',
    desc: '心如止水，不为外物所扰，冲关时比常人更能守住那一线灵台。',
    attrs: { spr: 2, wit: 2 },
    breakthrough: 6,
    summary: '神识 +2，悟性 +2，突破 +6%'
  },
  {
    id: 'beast_friend',
    name: '兽语亲和',
    desc: '山里的野兽见了你少有敌意，仿佛天生听得懂它们的低鸣。',
    attrs: { con: 1, agi: 1 },
    items: [{ id: 'beast_core', qty: 2 }],
    flags: { beastFriend: true },
    summary: '体魄 +1，身法 +1，妖丹×2，野兽亲和'
  }
];

export const RARITY_LABELS = {
  common: '凡品',
  rare: '珍品',
  epic: '奇遇'
};

export const FORTUNES = [
  {
    id: 'jade_slip',
    name: '残破玉简',
    desc: '一枚布满裂纹的玉简，贴额时能听见模糊的火吟。',
    rarity: 'rare',
    skills: ['火球术'],
    items: [{ id: 'jade_slip', qty: 1 }],
    summary: '残破玉简×1，习得火球术'
  },
  {
    id: 'ancestral_sword',
    name: '祖传青锋',
    desc: '家中长辈留下的青铁剑，剑鞘旧了，剑锋却还亮。',
    rarity: 'rare',
    items: [{ id: 'iron_sword', qty: 1 }],
    summary: '青铁剑×1'
  },
  {
    id: 'pill_bottle',
    name: '半瓶聚气丹',
    desc: '不知谁遗落的药瓶，摇一摇还有两颗丹丸在响。',
    rarity: 'common',
    items: [{ id: 'qi_pill', qty: 2 }],
    summary: '聚气丹×2'
  },
  {
    id: 'herb_garden',
    name: '荒废药圃',
    desc: '山坳里一畦无人打理的药圃，灵草却长得意外茂盛。',
    rarity: 'common',
    items: [
      { id: 'spirit_herb', qty: 4 },
      { id: 'beast_core', qty: 1 }
    ],
    summary: '凝露草×4，妖丹×1'
  },
  {
    id: 'talisman_pack',
    name: '无名符箓',
    desc: '一叠画工粗陋的护身符，关键时刻或许能救命。',
    rarity: 'common',
    items: [{ id: 'talisman', qty: 2 }],
    summary: '护身符×2'
  },
  {
    id: 'broken_map',
    name: '残图半卷',
    desc: '半张被虫蛀过的旧图，标注着彩霞山深处一处模糊的记号。',
    rarity: 'rare',
    flags: { openingHint: '残图半卷' },
    items: [{ id: 'secret_map', qty: 1 }],
    stones: 30,
    summary: '残图半卷×1，灵石 +30，得到秘境线索'
  },
  {
    id: 'sect_token',
    name: '师门信物',
    desc: '一枚旧铜牌，背面刻着一个已经被磨平的名字。',
    rarity: 'rare',
    flags: { sectToken: true },
    items: [{ id: 'sect_token', qty: 1 }],
    reputation: 10,
    summary: '师门信物×1，声望 +10'
  },
  {
    id: 'beast_core',
    name: '妖兽内丹',
    desc: '你曾救下一名受伤散修，他临别时留下两枚妖丹。',
    rarity: 'common',
    items: [{ id: 'beast_core', qty: 2 }],
    stones: 20,
    summary: '妖丹×2，灵石 +20'
  },
  {
    id: 'spirit_vein',
    name: '灵脉残印',
    desc: '一枚残印贴在心口，夜半能听见地底灵脉缓缓流动。',
    rarity: 'epic',
    flags: { spiritVein: true },
    items: [{ id: 'spirit_vein_seal', qty: 1 }],
    stones: 150,
    summary: '灵脉残印×1，灵石 +150'
  },
  {
    id: 'jade_pendant',
    name: '温玉佩',
    desc: '不知从哪座旧宅流出的玉佩，贴身时灵息格外顺畅。',
    rarity: 'rare',
    items: [{ id: 'jade_charm', qty: 1 }],
    summary: '温玉佩×1'
  },
  {
    id: 'wandering_manual',
    name: '散修手札',
    desc: '一本被雨水泡皱的手札，扉页上画着踏风而行的身法图。',
    rarity: 'common',
    skills: ['御风步'],
    items: [{ id: 'wandering_manual', qty: 1 }],
    summary: '散修手札×1，习得御风步'
  },
  {
    id: 'old_friend',
    name: '故人书信',
    desc: '一封字迹潦草的旧信，落款处的人名让你想起一段旧事。',
    rarity: 'common',
    flags: { oldFriend: true },
    items: [{ id: 'old_letter', qty: 1 }],
    stones: 50,
    reputation: 15,
    summary: '故人书信×1，灵石 +50，声望 +15'
  },
  {
    id: 'secret_key',
    name: '秘境铜钥',
    desc: '一把锈迹斑斑的铜钥，柄上刻着看不懂的云纹。',
    rarity: 'rare',
    flags: { secretKey: true },
    items: [{ id: 'secret_key', qty: 1 }],
    stones: 20,
    summary: '秘境铜钥×1，灵石 +20'
  },
  {
    id: 'thunder_seed',
    name: '雷种入体',
    desc: '一道细如发丝的雷光钻进经脉，此后呼吸间都带着轻微麻意。',
    rarity: 'epic',
    attrs: { spr: 1, agi: 1 },
    flags: { thunderSeed: true },
    items: [
      { id: 'thunder_seed', qty: 1 },
      { id: 'beast_core', qty: 1 }
    ],
    summary: '雷种×1，妖丹×1，神识 +1，身法 +1'
  },
  {
    id: 'spirit_wine',
    name: '灵酒一壶',
    desc: '一壶封存多年的灵酒，入口辛辣，落腹却暖洋洋的。',
    rarity: 'common',
    items: [
      { id: 'qi_pill', qty: 1 },
      { id: 'heal_pill', qty: 1 }
    ],
    summary: '聚气丹×1，疗伤丹×1'
  }
];

export const SKILLS = {
  引气诀: {
    name: '引气诀',
    category: 'art',
    desc: '黄枫谷外门心法，灵力上限 +25。',
    passive: { spirit: 25 }
  },
  御风步: {
    name: '御风步',
    element: 'wind',
    desc: '身法轻灵，身法 +2，灵力上限 +5。',
    passive: { agi: 2, spirit: 5 }
  },
  火球术: {
    name: '火球术',
    element: 'fire',
    desc: '凝聚灵力化为火球，战斗中以灵力催动，造成额外伤害。',
    active: { cost: 10, power: 16 }
  },
  青木剑诀: {
    name: '青木剑诀',
    element: 'wood',
    desc: '以木灵之气御剑，攻击 +4，战斗中可催动剑诀。',
    passive: { atk: 4 },
    active: { cost: 9, power: 22 }
  }
};

export const ITEM_KIND_LABELS = {
  consumable: '丹药符箓',
  material: '炼材',
  equipment: '法宝装备',
  manual: '功法残篇',
  misc: '杂物'
};

export const ITEM_SLOT_GROUPS = [
  { id: 'weapon', name: '兵器', slots: ['weapon', 'offhand'] },
  { id: 'armor', name: '护具', slots: ['armor', 'head', 'arms', 'legs', 'waist', 'cloak'] },
  { id: 'accessory', name: '饰品', slots: ['accessory', 'bracelet', 'ring'] },
  { id: 'treasure', name: '法宝', slots: ['treasure', 'natal'] }
];

export const ITEM_SLOTS = ITEM_SLOT_GROUPS.flatMap((group) => group.slots);

export const ITEM_SLOT_LABELS = {
  weapon: '右手',
  offhand: '左手',
  armor: '护甲',
  head: '头部',
  arms: '手臂',
  legs: '腿部',
  waist: '腰部',
  cloak: '披风',
  accessory: '玉佩',
  bracelet: '手镯',
  ring: '戒指',
  treasure: '法宝',
  natal: '本命法宝'
};

export function slotGroupOf(slot) {
  return ITEM_SLOT_GROUPS.find((group) => group.slots.includes(slot)) || null;
}

/** 栏位所属大类的名称，如兵器、护具、饰品、法宝。 */
export function slotGroupName(slot) {
  return slotGroupOf(slot)?.name || '装备';
}

/** 带大类前缀的完整栏位名，用于提示词与物品说明。 */
export function equipmentSlotLabel(slot) {
  const group = slotGroupOf(slot);
  const label = ITEM_SLOT_LABELS[slot] || slot || '装备';
  return group && group.name !== label ? `${group.name}·${label}` : label;
}

export const EQUIP_QUALITIES = {
  common: { name: '凡品', color: '#9c927c', score: 1 },
  fine: { name: '精良', color: '#9fd0e8', score: 1.25 },
  superior: { name: '上品', color: '#c9a4ea', score: 1.55 },
  exquisite: { name: '极品', color: '#e3c272', score: 2 }
};

export const EQUIP_QUALITY_ORDER = ['common', 'fine', 'superior', 'exquisite'];

/** 读取装备品质，兼容旧物品按名称前缀识别。 */
export function equipmentQuality(def) {
  const raw = String(def?.quality || '').trim();
  if (EQUIP_QUALITIES[raw]) return raw;
  const byLabel = EQUIP_QUALITY_ORDER.find((id) => EQUIP_QUALITIES[id].name === raw);
  if (byLabel) return byLabel;
  const byName = EQUIP_QUALITY_ORDER.find((id) => def?.name?.includes(EQUIP_QUALITIES[id].name));
  return byName || 'common';
}

const EQUIP_SCORE_WEIGHTS = { atk: 3, def: 2.5, hp: 0.35, spirit: 0.25, agi: 2 };

/** 装备强度评分，用于排序、比较与一键换装。 */
export function equipmentScore(def) {
  if (!def) return 0;
  const bonus = def.bonus || {};
  return Object.entries(EQUIP_SCORE_WEIGHTS).reduce(
    (sum, [key, weight]) => sum + (Number(bonus[key]) || 0) * weight,
    0
  );
}

/** 候选装备相对当前装备的属性差与评分差。 */
export function equipmentCompare(candidate, current) {
  const deltas = {};
  for (const key of Object.keys(EQUIP_SCORE_WEIGHTS)) {
    deltas[key] = (Number(candidate?.bonus?.[key]) || 0) - (Number(current?.bonus?.[key]) || 0);
  }
  return { deltas, score: equipmentScore(candidate) - equipmentScore(current) };
}

const EQUIP_COST_BY_QUALITY = { common: 1, fine: 2, superior: 3, exquisite: 4 };

/** 单件装备占用的神识，品质越高、属性越强则占用越多。 */
export function equipmentCost(def) {
  if (!def) return 0;
  const quality = equipmentQuality(def);
  const base = EQUIP_COST_BY_QUALITY[quality] || 1;
  return Math.max(1, Math.min(6, base + Math.floor(equipmentScore(def) / 24)));
}

/** 神识容量随境界与阶段成长。 */
export function equipmentCapacity(player) {
  const realm = Math.max(0, Number(player?.realm) || 0);
  const stage = Math.max(0, Number(player?.stage) || 0);
  return 10 + realm * 4 + Math.floor(stage / 3);
}

/** 当前已装备物品占用的神识总量。 */
export function equipmentLoad(player, state = null) {
  let total = 0;
  const equipment = player?.equipment || {};
  for (const slot of ITEM_SLOTS) total += equipmentCost(getItemDef(state, equipment[slot]));
  return total;
}

export const ITEMS = {
  heal_pill: { name: '疗伤丹', desc: '寻常丹药，服下恢复 45 点气血。', kind: 'consumable', type: 'heal', value: 45 },
  qi_pill: { name: '聚气丹', desc: '凝聚灵气，恢复 40 点灵力。', kind: 'consumable', type: 'spirit', value: 40 },
  break_pill: { name: '破境丹', desc: '突破时服用，成功率 +18%。', kind: 'consumable', type: 'breakthrough', value: 18 },
  talisman: { name: '护身符', desc: '一次性符箓，战斗中抵挡一次致命伤害。', kind: 'consumable', type: 'battle', value: 60 },
  beast_core: { name: '一阶妖丹', desc: '妖兽内丹，炼丹炼器皆可入材。', kind: 'material', type: 'sell', value: 30 },
  spirit_herb: { name: '凝露草', desc: '常见灵草，可入药炼丹。', kind: 'material', type: 'sell', value: 8 },
  iron_sword: {
    name: '青铁剑',
    desc: '坊市常见的青铁长剑，剑锋寒冽，攻伐 +4。',
    kind: 'equipment',
    quality: 'fine',
    value: 70,
    slot: 'weapon',
    bonus: { atk: 4 }
  },
  cloth_robe: {
    name: '粗布道袍',
    desc: '以灵麻织就的道袍，护体 +3、气血 +10。',
    kind: 'equipment',
    quality: 'common',
    value: 55,
    slot: 'armor',
    bonus: { def: 3, hp: 10 }
  },
  jade_charm: {
    name: '温玉佩',
    desc: '温润玉佩，贴身养气，灵力 +20。',
    kind: 'equipment',
    quality: 'fine',
    value: 95,
    slot: 'accessory',
    bonus: { spirit: 20 }
  },
  secret_map: {
    name: '残图半卷',
    desc: '半张被虫蛀过的旧图，彩霞山深处似乎有一处记号。',
    kind: 'misc',
    value: 0
  },
  sect_token: {
    name: '师门信物',
    desc: '一枚旧铜牌，背面刻着一个已经被磨平的名字。',
    kind: 'misc',
    value: 0
  },
  spirit_vein_seal: {
    name: '灵脉残印',
    desc: '一枚残印，贴在心口时能隐约听见地底灵脉流动。',
    kind: 'misc',
    value: 0
  },
  old_letter: {
    name: '故人书信',
    desc: '一封字迹潦草的旧信，落款处的人名让你想起一段旧事。',
    kind: 'misc',
    value: 0
  },
  secret_key: {
    name: '秘境铜钥',
    desc: '一把锈迹斑斑的铜钥，柄上刻着看不懂的云纹。',
    kind: 'misc',
    value: 0
  },
  thunder_seed: {
    name: '雷种',
    desc: '一道细如发丝的雷光凝成的种子，仍在微微跳动。',
    kind: 'misc',
    value: 0
  },
  jade_slip: {
    name: '残破玉简',
    desc: '一枚布满裂纹的玉简，贴额时能听见模糊的火吟。',
    kind: 'misc',
    value: 0
  },
  wandering_manual: {
    name: '散修手札',
    desc: '一本被雨水泡皱的手札，扉页上画着踏风而行的身法图。',
    kind: 'misc',
    value: 0
  }
};

export function getItemDef(state, id) {
  if (!id) return null;
  return state?.customItems?.[id] || ITEMS[id] || null;
}

export function itemKindOf(def) {
  if (!def) return 'misc';
  if (def.kind) return def.kind;
  if (def.slot) return 'equipment';
  return 'consumable';
}

export function itemStatText(def) {
  if (!def) return '';
  if (itemKindOf(def) === 'equipment') {
    const labels = { atk: '攻击', def: '防御', hp: '气血', spirit: '灵力', agi: '身法' };
    return Object.entries(def.bonus || {})
      .map(([key, value]) => `${labels[key] || key} +${value}`)
      .join('，');
  }
  const effect = def.effect || {};
  const heal = Number(effect.heal ?? (def.type === 'heal' ? def.value : 0));
  const spirit = Number(effect.spirit ?? (def.type === 'spirit' ? def.value : 0));
  const breakthrough = Number(effect.breakthrough ?? (def.type === 'breakthrough' ? def.value : 0));
  const parts = [];
  if (heal > 0) parts.push(`气血 +${heal}`);
  if (spirit > 0) parts.push(`灵力 +${spirit}`);
  if (breakthrough > 0) parts.push(`突破 +${breakthrough}%`);
  if (def.type === 'battle') parts.push('战斗中自动生效');
  return parts.join('，');
}

export function equipmentBonus(player, key, state = null) {
  let total = 0;
  const equipment = player?.equipment || {};
  for (const slot of ITEM_SLOTS) {
    const def = getItemDef(state, equipment[slot]);
    const value = Number(def?.bonus?.[key]);
    if (Number.isFinite(value)) total += value;
  }
  return total;
}

export const ENEMY_NAMES = [
  ['灰背妖狼', '血蝠', '青纹蛇', '山魈'],
  ['黑风狼王', '赤睛蝠妖', '铁甲山魈', '游荡散修'],
  ['噬魂蛛', '沼泽毒蛟', '落魄剑修', '邪道散人'],
  ['百年槐妖', '血池魔修', '白骨道人', '古墓尸傀']
];

export function passiveBonus(player, key, state = null) {
  let total = 0;
  for (const name of player.skills || []) {
    const skill = state?.customSkills?.[name] || SKILLS[name];
    if (skill?.passive?.[key]) total += skill.passive[key];
  }
  return total;
}

export function traitBreakthroughBonus(player) {
  let total = 0;
  for (const id of player.traits || []) {
    const trait = TRAITS.find((item) => item.id === id);
    total += Number(trait?.breakthrough) || 0;
  }
  return total;
}

export function attrsOf(player, state = null) {
  const attrs = { str: 5, agi: 5, con: 5, spr: 5, wit: 5, luck: 5, ...(player.attrs || {}) };
  attrs.agi +=
    passiveBonus(player, 'agi', state) + equipmentBonus(player, 'agi', state) + rootBonus(player, 'agi');
  return attrs;
}

export function maxHp(player, state = null) {
  const attrs = player.attrs || {};
  return Math.round(
    60 +
      (attrs.con || 5) * 10 +
      player.realm * 45 +
      player.stage * 8 +
      passiveBonus(player, 'hp', state) +
      equipmentBonus(player, 'hp', state) +
      rootBonus(player, 'hp')
  );
}

export function maxSpirit(player, state = null) {
  const attrs = player.attrs || {};
  return Math.round(
    40 +
      (attrs.spr || 5) * 8 +
      player.realm * 30 +
      player.stage * 6 +
      passiveBonus(player, 'spirit', state) +
      equipmentBonus(player, 'spirit', state) +
      rootBonus(player, 'spirit')
  );
}

export const STAMINA_MAX = 100;

/** 精力：赶路、斗法与采集的消耗资源，0 表示力竭。 */
export function staminaOf(player) {
  return Math.max(0, Math.min(STAMINA_MAX, Math.round(Number(player?.stamina ?? STAMINA_MAX))));
}

/** 精力不足时的战力衰减：低于 30 疲惫，归零时明显削弱。 */
export function staminaFactor(state = null) {
  const value = staminaOf(state?.player);
  if (value <= 0) return 0.7;
  if (value < 30) return 0.85;
  return 1;
}

export function attackOf(player, state = null) {
  const attrs = attrsOf(player, state);
  return Math.round(
    (10 +
      attrs.str * 2 +
      player.realm * 7 +
      player.stage * 2 +
      passiveBonus(player, 'atk', state) +
      equipmentBonus(player, 'atk', state) +
      rootBonus(player, 'atk') +
      beastAttackBonus(state)) *
      staminaFactor(state)
  );
}

export function defenseOf(player, state = null) {
  const attrs = player.attrs || {};
  return Math.round(
    (5 +
      (attrs.con || 5) * 1.5 +
      player.realm * 4 +
      player.stage +
      passiveBonus(player, 'def', state) +
      equipmentBonus(player, 'def', state) +
      rootBonus(player, 'def') +
      puppetDefenseBonus(state)) *
      staminaFactor(state)
  );
}

export function agilityOf(player, state = null) {
  return Math.round(
    (attrsOf(player, state).agi * 1.5 + player.realm * 2) * staminaFactor(state)
  );
}

export function stageNameOf(realmIndex, stage) {
  const realm = REALMS[realmIndex] || REALMS[0];
  const names = realm.stageNames || PHASE_NAMES;
  return names[stage] || names[names.length - 1];
}

export function maxStageOf(realmIndex) {
  const realm = REALMS[realmIndex] || REALMS[0];
  return Math.max(0, (realm.stages || 1) - 1);
}

export function realmTitle(player) {
  const realm = REALMS[player.realm] || REALMS[REALMS.length - 1];
  return `${realm.name}${realm.suffix || ''}${stageNameOf(player.realm, player.stage)}`;
}

export function stageNeed(player) {
  const realm = REALMS[player.realm] || REALMS[0];
  return Math.round(realm.baseExp * (1 + player.stage * 0.45));
}

export function rootOf(player) {
  return ROOTS.find((root) => root.id === player.roots) || ROOTS[2];
}

export function rootElementsOf(player) {
  const keys =
    Array.isArray(player?.rootElements) && player.rootElements.length
      ? player.rootElements
      : normalizeRootElements(rootOf(player), []);
  return keys.map((key) => ROOT_ELEMENTS[key]).filter(Boolean);
}

export function rootTitle(player) {
  const root = rootOf(player);
  const elements = rootElementsOf(player);
  return elements.length
    ? `${root.name}·${elements.map((element) => element.name).join('')}`
    : root.name;
}

export function rootBonus(player, key) {
  let total = 0;
  for (const element of rootElementsOf(player)) {
    total += Number(element.bonus?.[key]) || 0;
  }
  return total;
}

export function rootSkillMultiplier(player, element) {
  if (!element) return 1;
  const keys = Array.isArray(player?.rootElements) ? player.rootElements : [];
  return keys.includes(element) ? 1.15 : 1;
}

export function awakenRoot(player) {
  if (player.rootAwakened) return null;
  const before = rootOf(player);
  let nextId = '';
  if (before.id === 'false' && player.realm >= 1) nextId = 'dual';
  else if (before.id === 'variant' && player.realm >= 2) nextId = 'heaven';
  if (!nextId) return null;
  player.roots = nextId;
  player.rootAwakened = true;
  const after = rootOf(player);
  return {
    from: before.name,
    to: after.name,
    message: `灵根在境界灵压下洗炼，${before.name}化作${after.name}。`
  };
}

export function backgroundOf(id) {
  return BACKGROUNDS.find((bg) => bg.id === id) || BACKGROUNDS[1];
}

export function isReadyToBreakthrough(player) {
  return player.stage >= maxStageOf(player.realm) && player.exp >= stageNeed(player);
}

export function itemName(id, state = null) {
  return getItemDef(state, id)?.name || id;
}

const BONUS_LIMITS = {
  atk: [1, 20],
  def: [1, 20],
  hp: [5, 200],
  spirit: [5, 120],
  agi: [1, 8]
};

function bounded(value, min, max) {
  const number = Math.round(Number(value));
  if (!Number.isFinite(number) || number <= 0) return 0;
  return Math.min(max, Math.max(min, number));
}

function makeItemId(name) {
  let hash = 0;
  for (const char of String(name)) hash = (Math.imul(hash, 31) + char.codePointAt(0)) >>> 0;
  return `item_${hash.toString(36)}`;
}

/**
 * 校验 AI 生成的动态物品定义，非法时返回 null。
 */
export function createItemDef(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const name = typeof raw.name === 'string' ? raw.name.trim().slice(0, 16) : '';
  if (!name) return null;
  const source = typeof raw.id === 'string' ? raw.id.trim() : '';
  const cleaned = source.replace(/\s+/g, '_').replace(/[^\w\u4e00-\u9fa5-]/g, '').slice(0, 24);
  const id = cleaned || makeItemId(name);
  if (ITEMS[id]) return null;

  const slot = ITEM_SLOTS.includes(raw.slot) ? raw.slot : '';
  let kind = ['consumable', 'material', 'equipment'].includes(raw.kind) ? raw.kind : '';
  if (!kind) kind = slot ? 'equipment' : 'consumable';
  if (kind === 'equipment' && !slot) return null;

  const def = {
    id,
    name,
    desc: typeof raw.desc === 'string' && raw.desc.trim() ? raw.desc.trim().slice(0, 120) : `${name}，来历不详。`,
    kind,
    value: Math.max(0, Math.min(9999, Math.round(Number(raw.value) || 0)))
  };

  if (kind === 'material') {
    def.type = 'sell';
    return def;
  }

  if (kind === 'equipment') {
    def.slot = slot;
    def.quality = EQUIP_QUALITIES[raw.quality]
      ? raw.quality
      : equipmentQuality({ name, quality: raw.quality });
    def.bonus = {};
    const bonus = raw.bonus && typeof raw.bonus === 'object' ? raw.bonus : {};
    for (const [key, [min, max]] of Object.entries(BONUS_LIMITS)) {
      const value = bounded(bonus[key], min, max);
      if (value) def.bonus[key] = value;
    }
    if (!Object.keys(def.bonus).length) return null;
    return def;
  }

  const sourceEffect = raw.effect && typeof raw.effect === 'object' ? raw.effect : raw;
  const effect = {};
  for (const [key, max] of [
    ['heal', 200],
    ['spirit', 200],
    ['breakthrough', 30]
  ]) {
    const value = bounded(sourceEffect[key], 1, max);
    if (value) effect[key] = value;
  }
  if (!Object.keys(effect).length) {
    if (raw.type === 'battle' || raw.battle === true) def.type = 'battle';
    else return null;
  } else {
    def.effect = effect;
    def.type = effect.heal ? 'heal' : effect.spirit ? 'spirit' : 'breakthrough';
  }
  return def;
}

const ENEMY_SKILL_DEFS = {
  poison: {
    names: ['淬毒', '腐骨毒雾', '蚀魂瘴']
  },
  stun: {
    names: ['震魂啸', '摄魂咒', '妖目凝视']
  },
  shield: {
    names: ['妖气护体', '玄甲术', '血雾障']
  },
  enrage: {
    names: ['狂化', '燃血', '煞气冲霄']
  }
};

function makeEnemySkills(realm, tier, rng, maxHp) {
  const types = ['poison', 'stun', 'shield', 'enrage'];
  const count = Math.min(types.length, tier >= 2 ? 3 : tier >= 1 ? 2 : 1);
  const skills = [];
  for (let i = 0; i < count; i += 1) {
    const type = types.splice(rng.int(0, types.length - 1), 1)[0];
    const pool = ENEMY_SKILL_DEFS[type];
    const skill = {
      type,
      name: pool.names[rng.int(0, pool.names.length - 1)],
      chance: type === 'shield' ? 20 : type === 'enrage' ? 18 : 26
    };
    if (type === 'poison') {
      skill.value = Math.max(1, 2 + realm * 2 + tier * 2);
      skill.turns = 3;
    } else if (type === 'stun') {
      skill.turns = 1;
    } else if (type === 'shield') {
      skill.value = Math.max(10, Math.round(maxHp * 0.18 + realm * 12));
      skill.turns = 3;
    } else if (type === 'enrage') {
      skill.value = 20 + tier * 10;
      skill.turns = 3;
    }
    skills.push(skill);
  }
  return skills;
}

/**
 * 从遭遇名称与描述中识别大境界，换算成高出玩家的境界数。
 * 避免 AI 把「筑基后期妖兽」标成 tier 0，生成出只有炼气强度的敌人。
 */
export function encounterTier(encounter, playerRealm) {
  const text = `${encounter?.name || ''} ${encounter?.desc || ''}`;
  const realm = REALMS.findIndex((item) => item.name && text.includes(item.name));
  const raw = realm >= 0 ? realm - (Number(playerRealm) || 0) : Number(encounter?.tier) || 0;
  return Math.max(0, Math.min(3, Math.round(raw)));
}

export function makeEnemy(realmIndex, tier, seed, options = {}) {  const safeTier = Math.max(0, Math.min(3, Math.round(Number(tier) || 0)));
  const realm = Math.max(0, Math.min(REALMS.length - 1, realmIndex + safeTier));
  const rng = createRng(seed);
  const pool = ENEMY_NAMES[Math.min(safeTier, ENEMY_NAMES.length - 1)] || ENEMY_NAMES[0];
  const name = pool[rng.int(0, pool.length - 1)];
  const stage = rng.int(0, maxStageOf(realm));
  // 小境界数不同，换算成统一的强度刻度（炼气按层，筑基以上按四境）
  const rank = realm === 0 ? stage : 4 + stage * 1.5;
  const hp = Math.round(70 + realm * 60 + rank * 10 + safeTier * 40);
  const enemy = {
    name,
    realm,
    stage,
    hp,
    maxHp: hp,
    atk: Math.round(9 + realm * 12 + rank * 1.5 + safeTier * 3),
    def: Math.round(4 + realm * 4 + rank),
    agi: Math.round(4 + realm * 2 + safeTier * 2),
    exp: Math.round(REALMS[realm].baseExp * 0.3 + rank * 12),
    stones: Math.round(5 + realm * 4 + safeTier * 6),
    tier: safeTier,
    skills: makeEnemySkills(realm, safeTier, rng, hp)
  };
  if (typeof options.name === 'string' && options.name.trim()) {
    enemy.name = options.name.trim().slice(0, 20);
  }
  if (typeof options.desc === 'string' && options.desc.trim()) {
    enemy.desc = options.desc.trim().slice(0, 200);
  }
  return enemy;
}

