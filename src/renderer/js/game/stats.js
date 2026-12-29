import {applyLineage} from './bestiary.js';
import {LEGENDS,LEGEND_SKILLS,mirror} from './legend.js';
import {MYTHIC_ITEMS,MYTHIC_TRAITS} from './mythic.js';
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
  { name: '炼虚', suffix: '', stages: 4, stageNames: PHASE_NAMES, baseExp: 16000, lifespan: 5000, chance: 28, power: 120 },
  { name: '合体', suffix: '', stages: 4, stageNames: PHASE_NAMES, baseExp: 23000, lifespan: 10000, chance: 22, power: 210 },
  { name: '大乘', suffix: '', stages: 4, stageNames: PHASE_NAMES, baseExp: 28000, lifespan: 100000, chance: 16, power: 360 },
  { name: '渡劫', suffix: '', stages: 4, stageNames: PHASE_NAMES, baseExp: 34000, lifespan: 200000, chance: 10, power: 600 }
];

/**
 * 境界属性基准表：每个大境界的 [下限, 上限]。
 * 血量之外的十项属性由这张表决定，只有境界变化才会更新。
 */
export const REALM_STAT_TABLE = [
  {
    hp: [100, 300],
    atk: [10, 50],
    def: [10, 50],
    spd: [15, 60],
    mAtk: [5, 40],
    mDef: [5, 40],
    mp: [20, 100],
    sense: [0, 10],
    penPhys: [0, 3],
    penMagic: [0, 3]
  },
  {
    hp: [300, 1000],
    atk: [80, 250],
    def: [80, 250],
    spd: [100, 300],
    mAtk: [70, 280],
    mDef: [70, 280],
    mp: [300, 1000],
    sense: [50, 200],
    penPhys: [5, 20],
    penMagic: [5, 20]
  },
  {
    hp: [1000, 5000],
    atk: [400, 1200],
    def: [400, 1200],
    spd: [500, 1500],
    mAtk: [450, 1400],
    mDef: [450, 1400],
    mp: [2000, 8000],
    sense: [300, 1000],
    penPhys: [30, 100],
    penMagic: [30, 100]
  },
  {
    hp: [5000, 10000],
    atk: [2000, 5000],
    def: [2000, 5000],
    spd: [2500, 6000],
    mAtk: [2200, 5500],
    mDef: [2200, 5500],
    mp: [15000, 50000],
    sense: [1500, 4000],
    penPhys: [150, 400],
    penMagic: [150, 400]
  },
  {
    hp: [10000, 20000],
    atk: [8000, 30000],
    def: [8000, 30000],
    spd: [10000, 40000],
    mAtk: [9000, 35000],
    mDef: [9000, 35000],
    mp: [100000, 500000],
    sense: [8000, 25000],
    penPhys: [500, 1500],
    penMagic: [500, 1500]
  },
  {
    hp: [20000, 50000],
    atk: [50000, 150000],
    def: [50000, 150000],
    spd: [70000, 200000],
    mAtk: [60000, 180000],
    mDef: [60000, 180000],
    mp: [1000000, 8000000],
    sense: [40000, 120000],
    penPhys: [3000, 9000],
    penMagic: [3000, 9000]
  },
  {
    hp: [50000, 100000],
    atk: [250000, 800000],
    def: [250000, 800000],
    spd: [300000, 1000000],
    mAtk: [300000, 900000],
    mDef: [300000, 900000],
    mp: [20000000, 100000000],
    sense: [200000, 600000],
    penPhys: [15000, 50000],
    penMagic: [15000, 50000]
  },
  {
    hp: [100000, 500000],
    atk: [1000000, 5000000],
    def: [1000000, 5000000],
    spd: [1500000, 8000000],
    mAtk: [1200000, 6000000],
    mDef: [1200000, 6000000],
    mp: [100000000, 500000000],
    sense: [1000000, 7000000],
    penPhys: [100000, 500000],
    penMagic: [100000, 500000]
  },
  {
    hp: [300000, 1500000],
    atk: [3000000, 15000000],
    def: [3000000, 15000000],
    spd: [4500000, 24000000],
    mAtk: [3600000, 18000000],
    mDef: [3600000, 18000000],
    mp: [300000000, 1500000000],
    sense: [3000000, 21000000],
    penPhys: [300000, 1500000],
    penMagic: [300000, 1500000]
  }
];

export const COMBAT_KEYS = [
  'hp',
  'atk',
  'def',
  'spd',
  'mAtk',
  'mDef',
  'mp',
  'sense',
  'penPhys',
  'penMagic'
];

export const COMBAT_LABELS = {
  hp: '气血',
  atk: '物攻',
  def: '物防',
  spd: '脚力',
  mAtk: '法攻',
  mDef: '法防',
  mp: '法力',
  sense: '神识',
  penPhys: '物理穿透',
  penMagic: '法术穿透'
};

/** 取某境界某项属性的 [下限, 上限]。 */
export function realmStatRange(realmIndex, key) {
  const row = REALM_STAT_TABLE[Math.max(0, Math.min(REALM_STAT_TABLE.length - 1, Number(realmIndex) || 0))];
  return row[key] || row[COMBAT_KEYS.includes(key) ? key : 'atk'];
}

/** 晋阶增量的取值区间：大境界下限的 0.2x 至上限的 0.2x。 */
export function stageGainRange(realmIndex, key) {
  const [min, max] = realmStatRange(realmIndex, key);
  const low = Math.max(0, Math.round(min * 0.2));
  const high = Math.max(low, Math.round(max * 0.2));
  return [low, high];
}

/**
 * 按境界下限 + 每层晋阶增量（区间中值）正向推演出基准属性。
 * 从炼气一层一路走到目标境界，跨大境界的突破也计入，用于旧档迁移与敌人生成。
 */
export function baselineCombat(realmIndex, stage = 0) {
  const targetRealm = Math.max(0, Math.min(REALM_STAT_TABLE.length - 1, Number(realmIndex) || 0));
  const steps = Math.max(0, Math.round(Number(stage) || 0));
  const combat = {};
  for (const key of COMBAT_KEYS) combat[key] = realmStatRange(0, key)[0];
  const addStep = (realm, count) => {
    for (let i = 0; i < count; i += 1) {
      for (const key of COMBAT_KEYS) {
        const [low, high] = stageGainRange(realm, key);
        combat[key] += (low + high) / 2;
      }
    }
  };
  for (let realm = 0; realm < targetRealm; realm += 1) {
    addStep(realm, maxStageOf(realm));
    addStep(realm + 1, 1);
  }
  addStep(targetRealm, steps);
  const out = {};
  for (const key of COMBAT_KEYS) out[key] = Math.round(combat[key]);
  return out;
}

/**
 * 开局随机属性的取值带：所选小层的「上一层～下一层」。
 * 例如炼气二层 = 炼气一层至炼气三层的基准属性之间。
 */
export function startCombatBand(realmIndex, stage) {
  const safeStage = Math.max(0, Math.round(Number(stage) || 0));
  const low = baselineCombat(realmIndex, Math.max(0, safeStage - 1));
  const high = baselineCombat(realmIndex, safeStage + 1);
  const band = {};
  for (const key of COMBAT_KEYS) {
    band[key] = { min: low[key], max: Math.max(low[key], high[key]) };
  }
  return band;
}

/** 在取值带内随机一套开局属性（确定性，随 seed 可复现）。 */
export function rollStartCombat(realmIndex, stage, seed = 1) {
  const rng = createRng((Number(seed) >>> 0) || 1);
  const band = startCombatBand(realmIndex, stage);
  const combat = {};
  for (const key of COMBAT_KEYS) {
    const { min, max } = band[key];
    combat[key] = max > min ? rng.int(min, max) : min;
  }
  return combat;
}

/** 单次晋阶/突破的属性增量（每项独立掷一次）。 */export function rollStageGain(realmIndex, rng) {
  const gain = {};
  for (const key of COMBAT_KEYS) {
    const [low, high] = stageGainRange(realmIndex, key);
    gain[key] = high > low ? rng.int(low, high) : low;
  }
  return gain;
}

/** 突破时的单项修正：落到下限之下时，改为「下限 + 一次 0.2x 随机」。 */
function floorCorrection(realmIndex, key, rng) {
  const [min] = realmStatRange(realmIndex, key);
  const [low, high] = stageGainRange(realmIndex, key);
  const extra = high > low ? rng.int(low, high) : low;
  return min + extra;
}

/**
 * 境界变化时结算属性：
 * 1. 先按增量规则得到理论值；
 * 2. 理论值低于目标境界下限时，舍弃理论值，改为「下限 + 一次 0.2x 随机」。
 */
export function advanceCombat(player, rng) {
  const combat = ensureCombat(player);
  const gains = rollStageGain(player.realm, rng);
  const roll=player.traits?.includes('origin_roll');
  if(roll){
    player.luck=Math.min(60,player.luck+1);
    player.charm=Math.min(60,player.charm+1);
  }
  for (const key of COMBAT_KEYS) {
    let value = Number(combat[key] || 0) + gains[key];
    const [min] = realmStatRange(player.realm, key);
    const permanent=player.miracles?.growth?.[key]||0;
    if (value-permanent < min) value = floorCorrection(player.realm, key, rng)+permanent;
    if(roll) value+=Math.max(1,Math.ceil(gains[key]*0.2));
    combat[key] = Math.round(value);
  }
  return combat;
}

export function ensureCombat(player) {
  if (!player || typeof player !== 'object') return baselineCombat(0, 0);
  if (!player.combat || typeof player.combat !== 'object') {
    player.combat = baselineCombat(player.realm, player.stage);
    return player.combat;
  }
  let fallback = null;
  for (const key of COMBAT_KEYS) {
    const value = Number(player.combat[key]);
    if (Number.isFinite(value) && value >= 0) {
      player.combat[key] = Math.round(value);
    } else {
      fallback = fallback || baselineCombat(player.realm, player.stage);
      player.combat[key] = fallback[key];
    }
  }
  return player.combat;
}

/** 装备/被动/灵根加成按点数叠加：同数值在任何境界效果一致。 */
function combatBonus(player, state, key) {
  const gearKey =
    key === 'mp' ? 'spirit' : key === 'spd' ? 'agi' : key === 'atk' || key === 'def' || key === 'hp' ? key : '';
  if (!gearKey) return 0;
  return (
    passiveBonus(player, gearKey, state) +
    equipmentBonus(player, gearKey, state) +
    rootBonus(player, gearKey)
  );
}

/** 临时属性降低（当前剩余属性 / 当前属性）的倍率，缺省为 1。 */
export function combatDebuffOf(player, key) {
  const value = Number(player?.combatDebuff?.[key]);
  return Number.isFinite(value) && value > 0 && value < 1 ? value : 1;
}

/** 正常属性：境界基准值 + 装备/被动/灵根点数加成。 */
export function combatOf(player, state = null) {
  const base = ensureCombat(player);
  const values = {};
  for (const key of COMBAT_KEYS) {
    values[key] = Math.max(0, Math.round(base[key] + combatBonus(player, state, key)));
  }
  values.atk += Math.max(0, Math.round(Number(beastAttackBonus(state)) || 0));
  const boosts={battle_1:{atk:2},sword100:{atk:5},secret2:{def:6},realm_jindan:{mAtk:5},win_30:{def:4},m50:{def:5},m160:{atk:10,mAtk:10}};
  for(const [k,v] of Object.entries(boosts[player.daoTitle]||{})) values[k]+=Math.max(1,Math.round(values[k]*v/100));
  return values;
}

/** 当前剩余属性：在正常属性上叠加疲惫与临时减益。 */
export function currentCombatOf(player, state = null) {
  const normal = combatOf(player, state);
  const stamina = staminaOf(player);
  const fatigue = stamina <= 0 ? 0.7 : stamina < 30 ? 0.85 : 1;
  const values = {};
  for (const key of COMBAT_KEYS) {
    let value = normal[key] * combatDebuffOf(player, key);
    if (key === 'atk' || key === 'def' || key === 'spd' || key === 'mAtk' || key === 'mDef') {
      value *= fatigue;
    }
    values[key] = Math.max(0, Math.round(value));
  }
  return values;
}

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
    items: [
      { id: 'talisman', qty: 1 },
      { id: 'break_pill', qty: 1 }
    ],
    skills: ['火球术'],
    flags: { demonBlood: true }
  }
];

const BASE_TRAITS = [
  {
    id: 'keen',
    name: '过目不忘',
    desc: '看过的经文一遍便记在心上，杂学旁收也能触类旁通。',
    skills: ['引气诀']
  },
  {
    id: 'strong',
    name: '天生神力',
    desc: '筋骨生来强健，寻常修士要使三分的力气，你只消一分。'
  },
  {
    id: 'lucky',
    name: '福缘深厚',
    desc: '冥冥之中总有一线生机，灾祸临头也常能逢凶化吉。',
    luck: 3,
    stones: 50,
    items: [{ id: 'talisman', qty: 1 }]
  },
  {
    id: 'swordheart',
    name: '剑心通明',
    desc: '见剑而喜，闻剑而静，仿佛前世便与剑有约。',
    skills: ['青木剑诀']
  },
  {
    id: 'herb',
    name: '药骨天成',
    desc: '血脉里带着草木清香，服用丹药与辨识灵草都格外敏锐。',
    items: [
      { id: 'spirit_herb', qty: 3 },
      { id: 'heal_pill', qty: 1 }
    ]
  },
  {
    id: 'street_smart',
    name: '市井机灵',
    desc: '在人群里滚大，懂得看人下菜碟，也懂得什么时候该装傻。',
    luck: 1,
    stones: 80,
    reputation: 5
  },
  {
    id: 'spirit_eye',
    name: '天生灵眸',
    desc: '自幼能看见灵气流转的微光，辨草识丹、观人气息都比旁人快一步。',
    flags: { spiritEye: true }
  },
  {
    id: 'iron_body',
    name: '铜皮铁骨',
    desc: '摔打惯了的身子，寻常刀剑难伤，扛得住常人扛不住的苦。'
  },
  {
    id: 'merchant_gift',
    name: '经商奇才',
    desc: '天生会算账，三句话能摸清对方底价，也懂得把死物卖成活钱。',
    luck: 1,
    stones: 150,
    reputation: 8
  },
  {
    id: 'lone_star',
    name: '孤煞之命',
    desc: '命里带煞，亲近之人多难长久；可煞气也让你出手格外狠厉。',
    luck: -2,
    reputation: -5,
    breakthrough: -5
  },
  {
    id: 'calm_mind',
    name: '道心澄明',
    desc: '心如止水，不为外物所扰，冲关时比常人更能守住那一线灵台。',
    breakthrough: 6
  },
  {
    id: 'beast_friend',
    name: '兽语亲和',
    desc: '山里的野兽见了你少有敌意，仿佛天生听得懂它们的低鸣。',
    items: [{ id: 'beast_core', qty: 2 }],
    flags: { beastFriend: true }
  }
];

/** 命格品阶：与自定义词条同一套六档。 */
export const TRAIT_TIERS = [
  { id: 'mediocre', name: '平庸', points: 5, color: '#8a8578' },
  { id: 'common', name: '普通', points: 10, color: '#a8b39a' },
  { id: 'rare', name: '稀有', points: 15, color: '#6fb7d8' },
  { id: 'epic', name: '史诗', points: 20, color: '#c9a6ff' },
  { id: 'legend', name: '传说', points: 25, color: '#d9c27a' },
  { id: 'mythic', name: '神迹', points: 50, color: '#ff8a4a' }
];

export function traitTierOf(trait) {
  return TRAIT_TIERS.find((tier) => tier.id === trait?.tier) || TRAIT_TIERS[1];
}

/** 旧命格的品阶与战斗属性补正（命格不再附带灵石）。 */
const TRAIT_TIER_MAP = {
  keen: 'common',
  strong: 'common',
  lucky: 'rare',
  swordheart: 'rare',
  herb: 'common',
  street_smart: 'mediocre',
  spirit_eye: 'rare',
  iron_body: 'common',
  merchant_gift: 'mediocre',
  lone_star: 'rare',
  calm_mind: 'common',
  beast_friend: 'mediocre'
};

const TRAIT_COMBAT_MAP = {
  keen: { sense: 1 },
  strong: { atk: 4, def: 2, hp: 20 },
  lucky: {},
  swordheart: { atk: 4, spd: 6 },
  herb: { hp: 15 },
  street_smart: {},
  spirit_eye: { sense: 3 },
  iron_body: { def: 5, hp: 30 },
  merchant_gift: {},
  lone_star: { atk: 6, spd: 4 },
  calm_mind: { sense: 2, mDef: 4 },
  beast_friend: {}
};

const TRAIT_CHARM_MAP = { street_smart: 2, merchant_gift: 3 };

/** 新增命格：覆盖六档，只带属性与道具，不带灵石。 */
const EXTRA_TRAITS = [
  {
    id: 'long_march',
    name: '跋山涉水',
    tier: 'mediocre',
    desc: '自幼走惯了山路，脚力稳健，赶起路来不知疲倦。',
    combat: { spd: 6, hp: 10 }
  },
  {
    id: 'night_soul',
    name: '夜行不息',
    tier: 'mediocre',
    desc: '习惯了在黑暗里睁大眼睛，灵台总比旁人清醒几分。',
    combat: { sense: 1, mp: 10 }
  },
  {
    id: 'smith_apprentice',
    name: '铁匠学徒',
    tier: 'common',
    desc: '在铁匠铺里抡过三年锤子，认得火候，也抡得动重剑。',
    combat: { atk: 3, def: 3 },
    items: [{ id: 'iron_sword', qty: 1 }]
  },
  {
    id: 'herb_picker',
    name: '采药人',
    tier: 'common',
    desc: '常年在山里采药，背篓里总有几株舍不得卖的灵草。',
    combat: { hp: 15 },
    items: [{ id: 'spirit_herb', qty: 4 }]
  },
  {
    id: 'thunder_soul',
    name: '雷灵之体',
    tier: 'rare',
    desc: '血脉里藏着一缕雷意，术法出手时自带几分破邪之威。',
    combat: { mAtk: 8, penMagic: 1, sense: 1 }
  },
  {
    id: 'sword_bone',
    name: '天生剑骨',
    tier: 'rare',
    desc: '骨骼清奇如剑，握剑之时，人与剑仿佛同出一炉。',
    combat: { atk: 8, penPhys: 1 },
    skills: ['青木剑诀']
  },
  {
    id: 'charming_face',
    name: '倾国倾城',
    tier: 'rare',
    desc: '眉目天成，一言一行都让人难以生出恶感。',
    luck: 1,
    charm: 8
  },
  {
    id: 'innate_dao_body',
    name: '先天道体',
    tier: 'epic',
    desc: '未修行便已与灵气相合，经脉宽阔，吐纳自成循环。',
    combat: { hp: 40, mp: 30, mAtk: 6, mDef: 6, sense: 4 }
  },
  {
    id: 'alchemy_heart',
    name: '丹心通明',
    tier: 'epic',
    desc: '对药性有着近乎本能的直觉，丹炉火候一眼可辨。',
    combat: { sense: 3, mDef: 4 },
    items: [
      { id: 'qi_pill', qty: 2 },
      { id: 'spirit_herb', qty: 3 }
    ]
  },
  {
    id: 'chosen_one',
    name: '天命所归',
    tier: 'legend',
    desc: '冥冥之中自有天意眷顾，绝处常能逢生，险地偶得重宝。',
    luck: 6,
    combat: { hp: 50, mp: 40 },
    items: [{ id: 'talisman', qty: 2 }]
  },
  {
    id: 'reincarnator',
    name: '转世重修',
    tier: 'legend',
    desc: '带着前世零碎的记忆转生，许多法门一学便会，一会便精。',
    combat: { sense: 7, mAtk: 8 },
    skills: ['引气诀']
  },
  {
    id: 'chaos_body',
    name: '混沌道体',
    tier: 'mythic',
    desc: '万中无一的体质，五行俱全、阴阳并蓄，仿佛为修行而生。',
    luck: 3,
    combat: {
      hp: 80,
      atk: 12,
      def: 12,
      spd: 15,
      mAtk: 12,
      mDef: 12,
      mp: 60,
      sense: 6,
      penPhys: 2,
      penMagic: 2
    },
    items: [{ id: 'break_pill', qty: 1 }]
  },
  {
    id: 'fallen_immortal',
    name: '谪仙临凡',
    tier: 'mythic',
    desc: '据说前世乃天上仙人，举手投足自有一股令人心折的气度。',
    luck: 4,
    charm: 10,
    combat: { mAtk: 15, mDef: 15, sense: 8 }
  }
];

/** 由命格数据自动生成效果说明，自定义命格也走这一套。 */
export function traitSummary(trait) {
  if (!trait) return '';
  const parts = [];
  for (const [key, value] of Object.entries(trait.combat || {})) {
    if (value) parts.push(`${COMBAT_LABELS[key] || key} ${value > 0 ? '+' : ''}${value}`);
  }
  if (trait.luck) parts.push(`气运 ${trait.luck > 0 ? '+' : ''}${trait.luck}`);
  if (trait.charm) parts.push('魅力 '+(trait.charm>0?'+':'')+trait.charm);
  if (trait.reputation) parts.push(`声望 ${trait.reputation > 0 ? '+' : ''}${trait.reputation}`);
  if (trait.breakthrough) parts.push(`突破 ${trait.breakthrough > 0 ? '+' : ''}${trait.breakthrough}%`);
  for (const item of trait.items || []) {
    parts.push(`${ITEMS[item.id]?.name || item.id}×${item.qty || 1}`);
  }
  for (const name of trait.skills || []) parts.push(`习得${name}`);
  return parts.join('，');
}

function normalizeTrait(trait) {
  const normalized = {
    ...trait,
    tier: trait.tier || TRAIT_TIER_MAP[trait.id] || 'common',
    combat: { ...(TRAIT_COMBAT_MAP[trait.id] || {}), ...(trait.combat || {}) }
  };
  delete normalized.stones; // 命格一律不再附带灵石
  if (TRAIT_CHARM_MAP[trait.id]) normalized.charm = TRAIT_CHARM_MAP[trait.id];
  delete normalized.summary; // 说明统一由 traitSummary 生成
  return normalized;
}

export const TRAITS = [...BASE_TRAITS, ...EXTRA_TRAITS, ...LEGENDS, ...MYTHIC_TRAITS].map(normalizeTrait);

/** 命格查找：内置 + 存档里保存的自定义命格。 */
export function findTrait(id, customTraits) {
  if (!id) return null;
  const custom = Array.isArray(customTraits)
    ? customTraits.find((trait) => trait?.id === id)
    : customTraits?.[id];
  if (custom) return normalizeTrait({ ...custom, custom: true });
  return TRAITS.find((trait) => trait.id === id) || null;
}

export const SKILLS = {
  ...LEGEND_SKILLS,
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

export const SCROLLS = {
  flame_scroll: { name: '赤焰符', desc: '以火攻敌，命中附加灼烧，可引爆毒素。', element: 'fire', power: 42 },
  frost_scroll: { name: '凝霜符', desc: '以冰攻敌，命中潮湿目标可冻结。', element: 'ice', power: 32 },
  ward_scroll: { name: '金刚符', desc: '立即获得相当于气血上限 25% 的护盾。', ward: 0.25 },
  seal_scroll: { name: '禁言符', desc: '封住当前目标本回合的施法，独立于截脉调息。', seal: true }
};

export const ITEMS = {
  heart_mirror:mirror,
  ...MYTHIC_ITEMS,
  ...Object.fromEntries(Object.entries(SCROLLS).map(([id, def]) => [
    id, { name: def.name, desc: def.desc, kind: 'consumable', type: 'battle', value: 20 }
  ])),
  clean_pill: {name:'清毒丹',desc:'消解 30 点丹毒。',type:'detox',kind:'consumable',value:1,effect:{detox:30}},
  heal_pill: { formulaId:'heal_pill', toxicity:6, name: '疗伤丹', desc: '寻常丹药，服下恢复 45 点气血。', kind: 'consumable', type: 'heal', value: 45 },
  qi_pill: { formulaId:'qi_pill', toxicity:6, name: '聚气丹', desc: '凝聚灵气，恢复 40 点灵力。', kind: 'consumable', type: 'spirit', value: 40 },
  break_pill: { formulaId:'break_pill', toxicity:6, name: '破境丹', desc: '突破时服用，成功率 +18%。', kind: 'consumable', type: 'breakthrough', value: 18 },
  talisman: { name: '护身符', desc: '一次性符箓，战斗中抵挡一次致命伤害。', kind: 'consumable', type: 'battle', value: 60 },
  beast_core: { name: '一阶妖丹', desc: '妖兽内丹，炼丹炼器皆可入材。', kind: 'material', type: 'sell', value: 30 },
  treasure_chart: { name: '藏宝图', desc: '在舆图的当前地点解图，追踪本区遗藏。', kind: 'material', type: 'sell', value: 5 },
  map_jade: { name: '地图玉简', desc: '在舆图参阅，揭开本区连通的普通道路。', kind: 'material', type: 'sell', value: 8 },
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
    // 装备加成的键沿用旧名：spirit 指法力、agi 指脚力
    const alias = { spirit: 'mp', agi: 'spd' };
    return Object.entries(def.bonus || {})
      .map(([key, value]) => `${COMBAT_LABELS[alias[key] || key] || key} +${value}`)
      .join('，');
  }
  const effect = def.effect || {};
  const heal = Number(effect.heal ?? (def.type === 'heal' ? def.value : 0));
  const spirit = Number(effect.spirit ?? (def.type === 'spirit' ? def.value : 0));
  const breakthrough = Number(effect.breakthrough ?? (def.type === 'breakthrough' ? def.value : 0));
  const parts = [];
  if(def.type==='cultivation') parts.push('基础修为 +'+def.training+'（受修炼倍率影响）');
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
    const trait = findTrait(id, player.customTraits);
    total += Number(trait?.breakthrough) || 0;
  }
  return total;
}

export function maxHp(player, state = null) {
  return currentCombatOf(player, state).hp;
}

export function maxSpirit(player, state = null) {
  return currentCombatOf(player, state).mp;
}

export const STAMINA_MAX = 100;

/** 精力：赶路、斗法与采集的消耗资源，0 表示力竭。 */
export function staminaOf(player) {
  return Math.max(0, Math.min(STAMINA_MAX, Math.round(Number(player?.stamina ?? STAMINA_MAX))));
}

/** 精力不足时的战力衰减：低于 30 疲惫，归零时明显削弱。 */
export function staminaFactor(player) {
  const value = staminaOf(player);
  if (value <= 0) return 0.7;
  if (value < 30) return 0.85;
  return 1;
}

export function attackOf(player, state = null) {
  return Math.max(1, currentCombatOf(player, state).atk);
}

/** 护体灵光与傀儡加成按点数叠加在物防上。 */
export function defenseOf(player, state = null) {
  const base = currentCombatOf(player, state).def;
  const puppet = Number(puppetDefenseBonus(state)) || 0;
  return Math.max(1, Math.round(base + puppet));
}

export function magicAttackOf(player, state = null) {
  return Math.max(1, currentCombatOf(player, state).mAtk);
}

export function magicDefenseOf(player, state = null) {
  return Math.max(1, currentCombatOf(player, state).mDef);
}

export function agilityOf(player, state = null) {
  return Math.max(1, currentCombatOf(player, state).spd);
}

export function senseOf(player, state = null) {
  return Math.max(0, currentCombatOf(player, state).sense);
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
  if (player?.mortal) return '凡人';
  const realm = REALMS[player.realm] || REALMS[REALMS.length - 1];
  return `${realm.name}${realm.suffix || ''}${stageNameOf(player.realm, player.stage)}`;
}

/** 开局境界的寿元：凡人 80 年，炼气期每层 +3 年，其余按该境寿元。 */
export function startRealmLifespan(realmIndex, stage, mortal = false) {
  if (mortal) return 80;
  const realm = REALMS[realmIndex] || REALMS[0];
  return realm.lifespan + (realmIndex === 0 ? stage * 3 : 0);
}

/** 开局可选境界：凡人 + 各境界各层，id 形如 mortal / r0-2（炼气三层）。 */
export function startRealmOptions() {
  const options = [
    {
      id: 'mortal',
      realm: 0,
      stage: 0,
      mortal: true,
      lifespan: 80,
      label: '凡人 · 寿元约80年（尚未引气入体）'
    }
  ];
  for (let realmIndex = 0; realmIndex < REALMS.length; realmIndex += 1) {
    const realm = REALMS[realmIndex];
    for (let stage = 0; stage <= maxStageOf(realmIndex); stage += 1) {
      const lifespan = startRealmLifespan(realmIndex, stage);
      options.push({
        id: `r${realmIndex}-${stage}`,
        realm: realmIndex,
        stage,
        mortal: false,
        lifespan,
        label: `${realm.name}${realm.suffix || ''}${stageNameOf(realmIndex, stage)} · 寿元约${lifespan}年`
      });
    }
  }
  return options;
}

export function startRealmById(id) {
  return startRealmOptions().find((option) => option.id === id) || null;
}

export function stageNeed(player) {
  const realm = REALMS[player.realm] || REALMS[0];
  return Math.round(realm.baseExp * (1 + player.stage * 0.45));
}

export function rootOf(player) {
  return ROOTS.find((root) => root.id === player.roots) || ROOTS[2];
}

/** 玩家灵根的属性键（如 ['wood','fire']），不依赖存档是否补过默认值。 */
export function rootElementKeysOf(player) {
  return (
    Array.isArray(player?.rootElements) && player.rootElements.length
      ? player.rootElements
      : normalizeRootElements(rootOf(player), [])
  ).slice();
}

export function rootElementsOf(player) {
  return rootElementKeysOf(player)
    .map((key) => ROOT_ELEMENTS[key])
    .filter(Boolean);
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

/** 异灵根折算到五行参与相克：雷属火、冰属水、风属木。 */
const ELEMENT_PHASE = {
  metal: 'metal',
  wood: 'wood',
  water: 'water',
  fire: 'fire',
  earth: 'earth',
  thunder: 'fire',
  ice: 'water',
  wind: 'wood'
};

const PHASE_COUNTER = {
  metal: 'wood',
  wood: 'earth',
  earth: 'water',
  water: 'fire',
  fire: 'metal'
};

/**
 * 灵根相克倍率：攻方属性克守方 1.2，被守方所克 0.85，其余 1。
 * 用于术法对轰与妖物扑击，让属性配合真正影响伤害。
 */
export function elementMult(attackerElement, defenderElement) {
  const attack = ELEMENT_PHASE[attackerElement];
  const defend = ELEMENT_PHASE[defenderElement];
  if (!attack || !defend) return 1;
  if (PHASE_COUNTER[attack] === defend) return 1.2;
  if (PHASE_COUNTER[defend] === attack) return 0.85;
  return 1;
}

/** 敌方带着属性打来时，取玩家各灵根中最能压制它的结果。 */
export function elementMultAgainstPlayer(player, attackerElement) {
  if (!attackerElement) return 1;
  const keys = rootElementKeysOf(player);
  if (!keys.length) return 1;
  return Math.min(...keys.map((key) => elementMult(attackerElement, key)));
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

/** 妖兽属性池：五行占大头，雷冰风偶现。 */
const ENEMY_ELEMENT_POOL = [
  'metal',
  'wood',
  'water',
  'fire',
  'earth',
  'metal',
  'wood',
  'water',
  'fire',
  'earth',
  'thunder',
  'ice',
  'wind'
];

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
      skill.value = Math.max(1, Math.round(maxHp * (0.025 + tier * 0.006)));
      skill.turns = 3;
    } else if (type === 'stun') {
      skill.turns = 1;
    } else if (type === 'shield') {
      skill.value = Math.max(5, Math.round(maxHp * 0.2));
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

export function makeEnemy(realmIndex, tier, seed, options = {}) {
  const safeTier = Math.max(0, Math.min(3, Math.round(Number(tier) || 0)));
  const realm = Math.max(0, Math.min(REALMS.length - 1, realmIndex + safeTier));
  const rng = createRng(seed);
  const pool = ENEMY_NAMES[Math.min(safeTier, ENEMY_NAMES.length - 1)] || ENEMY_NAMES[0];
  const name = pool[rng.int(0, pool.length - 1)];
  // 小境界进度跟随玩家，避免炼气一层撞上炼气十三层的妖兽
  const playerRealm = Math.max(0, Math.min(REALMS.length - 1, Number(options.playerRealm ?? realmIndex) || 0));
  const playerMaxStage = maxStageOf(playerRealm);
  const rawStage = Number(options.playerStage);
  const progress = Number.isFinite(rawStage)
    ? Math.min(1, Math.max(0, rawStage / Math.max(1, playerMaxStage)))
    : 0.5;
  const stage = Math.max(0, Math.min(maxStageOf(realm), Math.round(progress * maxStageOf(realm))));
  // 妖兽按同境界基准属性折算，血量略低于同阶修士，便于数个回合内分胜负
  const base = baselineCombat(realm, stage);
  const hp = Math.max(20, Math.round(base.hp * 0.5));
  const enemy = {
    name,
    realm,
    stage,
    hp,
    maxHp: hp,
    atk: Math.max(1, Math.round(base.atk * 1.3)),
    def: Math.max(1, Math.round(base.def * 0.9)),
    mAtk: Math.max(1, Math.round(base.mAtk * 0.9)),
    mDef: Math.max(1, Math.round(base.mDef * 0.9)),
    agi: Math.max(1, Math.round(base.spd * 0.9)),
    sense: Math.max(0, Math.round(base.sense * 0.9)),
    penPhys: Math.round(base.penPhys * 0.5),
    penMagic: Math.round(base.penMagic * 0.5),
    exp: Math.round(REALMS[realm].baseExp * 0.3 + stage * 12),
    stones: Math.round(5 + realm * 4 + safeTier * 6),
    tier: safeTier,
    element: ENEMY_ELEMENT_POOL[rng.int(0, ENEMY_ELEMENT_POOL.length - 1)],
    skills: makeEnemySkills(realm, safeTier, rng, hp)
  };
  if (typeof options.name === 'string' && options.name.trim()) {
    enemy.name = options.name.trim().slice(0, 20);
  }
  if (typeof options.desc === 'string' && options.desc.trim()) {
    enemy.desc = options.desc.trim().slice(0, 200);
  }
  return applyLineage(enemy,options.beast || {name:enemy.name});
}

