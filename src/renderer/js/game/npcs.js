import { createRng } from '../util/rng.js';
import {
  SKILL_ELEMENTS,
  SKILL_PRESETS,
  SKILL_PROJECTILES
} from './skills.js';
import {
  COMBAT_KEYS,
  REALMS,
  TRAITS,
  TRAIT_TIERS,
  baselineCombat,
  findTrait,
  maxStageOf
} from './stats.js';

export const NPC_RELATIONS = ['陌生', '友善', '亲近', '敬重', '爱慕', '敌视', '仇敌', '畏惧'];

export const NPC_SKILL_TYPES = ['attack', 'poison', 'stun', 'heal'];

export const NPC_SKILL_TYPE_LABELS = {
  attack: '攻伐',
  poison: '用毒',
  stun: '控魂',
  heal: '疗伤'
};

const NPC_SKILL_ELEMENT = {
  attack: 'metal',
  poison: 'wood',
  stun: 'thunder',
  heal: 'wood'
};

const NPC_SKILL_POOL = {
  attack: ['青锋剑诀', '流云掌', '破山拳', '寒星指', '烈火刀法'],
  poison: ['迷魂香', '腐骨散', '青蛇毒', '蚀灵雾'],
  stun: ['摄魂铃', '定身符', '惊神啸', '乱魂咒'],
  heal: ['回春术', '养元诀', '续命丹法', '青木回春']
};

export const NPC_FIELDS = [
  'gender',
  'age',
  'realm',
  'identity',
  'faction',
  'location',
  'personality',
  'voice',
  'habit',
  'mood',
  'appearance',
  'relationship',
  'lastInteraction',
  'note',
  'skills',
  'traits',
  'life'
];

/** 人物的人生：出身、过往、所求，不围着主角转。 */
export const NPC_LIFE_KEYS = ['origin', 'past', 'goal'];

export const NPC_LIFE_LABELS = {
  origin: '出身来历',
  past: '过往经历',
  goal: '所求所图'
};

function clampNumber(value, min, max, fallback) {
  const number = Number(value);
  const safe = Number.isFinite(number) ? number : fallback;
  return Math.max(min, Math.min(max, Math.round(safe)));
}

/** 规整 AI 或旧存档给出的人物技能。 */
export function normalizeNpcSkills(raw) {
  if (!Array.isArray(raw)) return [];
  const skills = [];
  for (const value of raw.slice(0, 4)) {
    const name = typeof value?.name === 'string' ? value.name.trim().slice(0, 20) : '';
    if (!name) continue;
    const type = NPC_SKILL_TYPES.includes(value.type) ? value.type : 'attack';
    const skill = {
      name,
      type,
      chance: clampNumber(value.chance, 5, 95, 30),
      power: clampNumber(value.power, 5, 200, 30),
      value: clampNumber(value.value, 1, 100, 8),
      turns: clampNumber(value.turns, 1, 5, type === 'poison' ? 3 : 1)
    };
    if (typeof value.desc === 'string' && value.desc.trim()) {
      skill.desc = value.desc.trim().slice(0, 60);
    }
    if (SKILL_ELEMENTS.includes(value.element)) skill.element = value.element;
    if (value.effect && typeof value.effect === 'object') {
      const effect = {};
      if (SKILL_PRESETS.includes(value.effect.preset)) effect.preset = value.effect.preset;
      if (SKILL_PROJECTILES.includes(value.effect.projectile)) {
        effect.projectile = value.effect.projectile;
      }
      if (/^#[0-9a-f]{6}$/i.test(value.effect.color || '')) effect.color = value.effect.color;
      if (Object.keys(effect).length) skill.effect = effect;
    }
    if (!skills.some((item) => item.name === skill.name)) skills.push(skill);
  }
  return skills;
}

/** 合并新旧技能：同名以新数据覆盖，人物习得的新本领不会冲掉旧本领。 */
export function mergeNpcSkills(oldRaw, newRaw) {
  const merged = [];
  for (const skill of [...normalizeNpcSkills(oldRaw), ...normalizeNpcSkills(newRaw)]) {
    const index = merged.findIndex((item) => item.name === skill.name);
    if (index >= 0) merged[index] = skill;
    else merged.push(skill);
  }
  if (merged.length > 6) merged.splice(0, merged.length - 6);
  return merged;
}

function hashText(text) {
  let hash = 2166136261;
  for (const char of String(text || '')) {
    hash ^= char.codePointAt(0);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function realmRank(text) {
  return npcRealmOf({ realm: text }).rank;
}

const CN_DIGITS = { 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 };
const REALM_ALIASES = { 练气: '炼气', 金丹: '结丹' };
const REALM_PHASES = ['初期', '中期', '后期', '大圆满'];

function parseCnNumber(text) {
  const raw = String(text || '').trim();
  if (!raw) return 0;
  if (/^\d+$/.test(raw)) return Number(raw);
  if (raw === '十') return 10;
  if (raw.startsWith('十')) return 10 + (CN_DIGITS[raw[1]] || 0);
  if (raw.includes('十')) {
    const [high, low] = raw.split('十');
    return (CN_DIGITS[high] || 0) * 10 + (CN_DIGITS[low] || 0);
  }
  return CN_DIGITS[raw] || 0;
}

/**
 * 从「炼气三层」「筑基中期」「凡人」这类文本解析境界与层次。
 * 人物的战力、命格上限都由它决定，和主角用同一套境界表。
 */
export function npcRealmOf(npc) {
  const raw = String(npc?.realm || '').trim();
  if (!raw || /凡人|凡俗|普通人|未曾修行/.test(raw)) {
    return { realm: 0, stage: 0, mortal: true, rank: 0 };
  }
  const text = Object.entries(REALM_ALIASES).reduce(
    (acc, [alias, name]) => acc.split(alias).join(name),
    raw
  );
  const found = REALMS.findIndex((item) => text.includes(item.name));
  const realm = Math.max(0, found);
  const stageNames = REALMS[realm]?.stageNames || REALM_PHASES;
  // 先按「三层」「十三层」这类层数解析，避免「十三层」误命中「三层」
  let stage = -1;
  const match = text.match(/(十[一二三四五六七八九]?|[一二三四五六七八九]|\d+)层/);
  if (match) stage = parseCnNumber(match[1]) - 1;
  if (stage < 0) stage = stageNames.findIndex((name) => text.includes(name));
  return {
    realm,
    stage: Math.max(0, Math.min(maxStageOf(realm), stage)),
    mortal: false,
    rank: realm
  };
}

function isCultivator(npc) {
  const text = `${npc?.realm || ''}${npc?.identity || ''}${npc?.note || ''}`;
  return /炼气|筑基|结丹|元婴|化神|炼虚|合体|大乘|渡劫|修士|弟子|长老|真人|散修|掌门|宗主|道友/.test(
    text
  );
}

/** 为未提供技能且有修行背景的人物生成稳定的默认技能。 */
export function autoNpcSkills(npc) {
  if (!npc?.name || !isCultivator(npc)) return [];
  const rng = createRng(hashText(`${npc.name}|${npc.realm || ''}|${npc.identity || ''}`));
  const rank = realmRank(npc.realm);
  const count = rank >= 3 ? 3 : rank >= 1 ? 2 : 1;
  const types = [...NPC_SKILL_TYPES];
  const skills = [];
  for (let index = 0; index < count; index += 1) {
    const type = types.splice(rng.int(0, types.length - 1), 1)[0];
    const pool = NPC_SKILL_POOL[type];
    skills.push({
      name: index===0 && npc.foundation ? npc.foundation.art+"·"+pool[rng.int(0,pool.length-1)] : pool[rng.int(0, pool.length - 1)],
      type,
      element: npc.foundation?.elements?.[0] || NPC_SKILL_ELEMENT[type],
      chance: Math.min(60, 24 + rank * 4),
      power: 14 + rank * 12 + rng.int(0, 8),
      value: 4 + rank * 3,
      turns: type === 'stun' ? 1 : 3,
      desc: `${NPC_SKILL_TYPE_LABELS[type]}手段`
    });
  }
  return skills;
}


/** 人物命格：只收内置命格 id，最多三个；人物也有属于自己的机缘。 */
export function normalizeNpcTraits(raw) {
  if (!Array.isArray(raw)) return [];
  const ids = [];
  for (const value of raw) {
    if (ids.length >= 3) break;
    const id = typeof value === 'string' ? value : value?.id;
    if (!id || !TRAITS.some((trait) => trait.id === id)) continue;
    if (!ids.includes(id)) ids.push(id);
  }
  return ids;
}

const TRAIT_TIER_ORDER = TRAIT_TIERS.map((tier) => tier.id);

/** 未提供命格的人物，按境界上限稳定地抽 0-2 个命格。 */
export function autoNpcTraits(npc) {
  if (!npc?.name) return [];
  const parsed = npcRealmOf(npc);
  if (parsed.mortal) return [];
  const rng = createRng(hashText(`trait|${npc.name}|${npc.realm || ''}`));
  const capIndex = Math.min(TRAIT_TIER_ORDER.length - 1, Math.floor(parsed.realm / 2) + 2);
  const allowed = TRAITS.filter((trait) => TRAIT_TIER_ORDER.indexOf(trait.tier) <= capIndex);
  const pool = allowed.length ? allowed : TRAITS;
  const count = parsed.realm >= 3 ? 2 : 1;
  const ids = [];
  for (let i = 0; i < count && pool.length; i += 1) {
    const trait = pool[rng.int(0, pool.length - 1)];
    if (!ids.includes(trait.id)) ids.push(trait.id);
  }
  return ids;
}

/** 规整人物的人生记载。 */
export function normalizeNpcLife(raw) {
  if (!raw || typeof raw !== 'object') return {};
  const life = {};
  for (const key of NPC_LIFE_KEYS) {
    const value = raw[key];
    if (typeof value !== 'string') continue;
    const text = value.trim().slice(0, 240);
    if (text) life[key] = text;
  }
  return life;
}

/** 补齐能由已有档案直接推出的人生信息，不替剧情编造过往。 */
export function autoNpcLife(npc) {
  const life = normalizeNpcLife(npc?.life);
  if (!life.origin) {
    const bits = [npc?.faction, npc?.identity].filter(Boolean);
    if (bits.length) life.origin = bits.join(' · ');
  }
  return life;
}

/** 汇总人物命格带来的战斗加成。 */
export function npcTraitBonus(npc) {
  const combat = {};
  for (const id of normalizeNpcTraits(npc?.traits)) {
    const trait = findTrait(id);
    if (!trait) continue;
    for (const [key, value] of Object.entries(trait.combat || {})) {
      combat[key] = (combat[key] || 0) + (Number(value) || 0);
    }
  }
  return { combat };
}

/** 人物战力：境界基准 + 命格加成，与主角同一套数值规则。 */
export function npcCombat(npc) {
  const parsed = npcRealmOf(npc);
  const combat = {};
  if (parsed.mortal) {
    // 凡人未引气入体，没有修士意义上的战力
    for (const key of COMBAT_KEYS) combat[key] = 0;
    return combat;
  }
  Object.assign(combat, baselineCombat(parsed.realm, parsed.stage));
  const f=npc.foundation;
  if (f) {
    const gear=Math.max(0,Math.min(5,Number(f.grade)||0));
    if(!npc.assets?.worn?.weapon) combat.atk+=gear;
    if(!npc.assets?.worn?.armor) combat.def+=gear;
    combat.mAtk+=Math.floor(Math.min(100,Number(f.aptitude)||0)/25);
  }
  for(const key of COMBAT_KEYS) combat[key]+=npc.assets?.bonus?.[key]||0;
  for (const [key, value] of Object.entries(npcTraitBonus(npc).combat)) {
    combat[key] = Math.max(0, Math.round((combat[key] || 0) + value));
  }
  return combat;
}

/**
 * 把已收录的人物变成能直接参战的敌人。
 * 战力取自 npcCombat（境界基准 + 命格），手段用人物自己的技能，与主角同一套规则。
 * 高出玩家的人物会「留手」：他多半只是拦你、不是要杀你，气血与杀伤都收着打，
 * 这样越阶挑战不会变成三十回合磨盘或两回合被秒。
 */
export function npcEnemy(npc, { playerRealm = 0, playerStage = 0, desc = '' } = {}) {
  const parsed = npcRealmOf(npc);
  if (parsed.mortal) return null;
  const combat = npcCombat(npc);
  const realm = parsed.realm;
  const stage = parsed.stage;
  const safePlayerRealm = Math.max(0, Math.round(Number(playerRealm) || 0));
  const safePlayerStage = Math.max(0, Math.round(Number(playerStage) || 0));
  const tier = Math.max(0, Math.min(3, realm - safePlayerRealm));
  // 高出玩家的层数：大境界按 13 层折算，足够表达“高几层”的压制程度
  const edge = Math.max(0, (realm - safePlayerRealm) * 13 + (stage - safePlayerStage));
  const scale =
    edge > 0
      ? {
          hp: Math.max(0.5, 1 - edge * 0.11),
          atk: Math.max(0.55, 1 - edge * 0.13),
          def: Math.max(0.7, 1 - edge * 0.07)
        }
      : { hp: 1, atk: 1, def: 1 };
  const scaleOf = (value, key) => Math.max(1, Math.round((Number(value) || 0) * scale[key]));
  const skills = normalizeNpcSkills(npc?.skills);
  for(const art of normalizeNpcSkills(npc.assets?.books)){
    if(!skills.some(x=>x.name===art.name)) skills.push(art);
  }
  const pet=npc?.course?.pet;
  if(pet && pet.attack) skills.push({type:'attack',name:pet.species+'·'+pet.attack,element:pet.element,power:18,chance:18});
  const traits = npcTraitNames(npc);
  const name = String(npc?.name || '').trim().slice(0, 20);
  const hp = scaleOf(combat.hp, 'hp');
  return {
    name,
    realm,
    stage,
    hp,
    maxHp: hp,
    atk: scaleOf(combat.atk, 'atk'),
    def: scaleOf(combat.def, 'def'),
    mAtk: scaleOf(combat.mAtk, 'atk'),
    mDef: scaleOf(combat.mDef, 'def'),
    agi: scaleOf(combat.spd, 'def'),
    sense: Math.max(0, Math.round(combat.sense)),
    penPhys: Math.max(0, Math.round(combat.penPhys)),
    penMagic: Math.max(0, Math.round(combat.penMagic)),
    exp: Math.round((REALMS[realm]?.baseExp || 60) * 0.3 + stage * 12),
    stones: Math.round(5 + realm * 8 + tier * 6),
    tier,
    npcEdge: edge,
    skills,
    npcId: npc?.id || '',
    npcName: name,
    npcSkills: skills,
    npcTraits: traits,
    npcIdentity: String(npc?.identity || '').slice(0, 40),
    desc: String(desc || '').trim().slice(0, 200)
  };
}

/** 遭遇里的名字若对得上已收录人物，就按人物档案结算，而不是随机妖兽。 */
export function npcEnemyFor(state, name) {
  const target = String(name || '').trim();
  if (!target) return null;
  const npc = (state?.npcs || []).find((item) => item?.name === target);
  if (!npc) return null;
  return npcEnemy(npc, {
    playerRealm: state?.player?.realm,
    playerStage: state?.player?.stage
  });
}

/** 人物命格名称，供提示词与人物志展示。 */
export function npcTraitNames(npc) {
  return normalizeNpcTraits(npc?.traits)
    .map((id) => findTrait(id)?.name)
    .filter(Boolean);
}

/**
 * 人物档案的规整：只清理、不创造。
 * 命格与本领必须来自剧情写入或首次登场时的生成，读档时不能凭空补，否则老人物会像被改了人设。
 */
export function normalizeNpcProfile(npc) {
  const base = { ...npc };
  delete base.attrs;
  // 旧存档里的人物六维一并清掉，人物战力只按境界与命格算
  if (npc && typeof npc === 'object') delete npc.attrs;
  base.traits = normalizeNpcTraits(base.traits);
  base.life = autoNpcLife(base);
  return base;
}

const RELATION_AFFINITY = {
  陌生: 0,
  友善: 15,
  亲近: 35,
  敬重: 25,
  爱慕: 60,
  敌视: -35,
  仇敌: -70,
  畏惧: -20
};

export function npcRelationKind(relation) {
  if (['友善', '亲近', '敬重', '爱慕'].includes(relation)) return 'good';
  if (['敌视', '仇敌', '畏惧'].includes(relation)) return 'bad';
  return 'neutral';
}

export function normalizeAffinity(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) return 0;
  return Math.max(-100, Math.min(100, Math.round(number)));
}

export function affinityForRelation(relation) {
  return RELATION_AFFINITY[relation] ?? 0;
}

export function npcAffinity(npc) {
  if (Number.isFinite(Number(npc?.affinity))) return normalizeAffinity(npc.affinity);
  return affinityForRelation(npc?.relationship);
}

export function relationForAffinity(affinity, current = '陌生') {
  const value = normalizeAffinity(affinity);
  if (value <= -60) return '仇敌';
  if (value <= -20) return '敌视';
  if (value < 10) return '陌生';
  if (value < 40) return current === '爱慕' ? '爱慕' : '友善';
  if (value < 70) return current === '爱慕' ? '爱慕' : '亲近';
  return current === '爱慕' ? '爱慕' : '敬重';
}

export function affinityLabel(affinity) {
  const value = normalizeAffinity(affinity);
  if (value >= 70) return '生死之交';
  if (value >= 40) return '知己';
  if (value >= 10) return '投缘';
  if (value > -20) return '萍水';
  if (value > -60) return '不睦';
  return '仇怨';
}
