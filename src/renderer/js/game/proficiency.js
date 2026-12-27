import { clamp } from '../util/clamp.js';
import { caveAlchemyBonus, caveForgeBonus } from './cave.js';

export const ART_LEVELS = [
  { name: '未入门', min: 0, desc: '只听过名目，不能稳定实践' },
  { name: '初窥门径', min: 10, desc: '会基础手法，失败率高' },
  { name: '略知一二', min: 30, desc: '渐熟门道，偶有佳作' },
  { name: '登堂入室', min: 70, desc: '手法纯熟，可稳定施为' },
  { name: '融会贯通', min: 150, desc: '举一反三，常有精妙之处' },
  { name: '炉火纯青', min: 300, desc: '技近乎道，成品出众' },
  { name: '出神入化', min: 600, desc: '臻至化境，随心所欲' }
];

export const ARTS = [
  {
    id: 'talisman',
    name: '符箓',
    initial: 0,
    effect: '制符有成时，有几率额外成符'
  },
  {
    id: 'formation',
    name: '阵法',
    initial: 0,
    effect: '布阵聚灵，提高突破成功率'
  },
  {
    id: 'alchemy',
    name: '炼丹',
    initial: 0,
    effect: '成丹时有几率额外产出一枚'
  },
  {
    id: 'forge',
    name: '炼器',
    initial: 0,
    effect: '提高炼器出现高品阶器物的概率'
  },
  {
    id: 'puppet',
    name: '傀儡',
    initial: 0,
    effect: '操控已炼化傀儡时，提高护体'
  },
  {
    id: 'beast',
    name: '御兽',
    initial: 0,
    effect: '驱使认主灵兽时，提高攻伐'
  },
  {
    id: 'cooking',
    name: '灵膳',
    initial: 0,
    effect: '提升丹药与灵膳的恢复效果'
  },
  {
    id: 'planting',
    name: '种植',
    initial: 0,
    effect: '采药寻材时获得更多灵草'
  },
  {
    id: 'medicine',
    name: '医修',
    initial: 0,
    effect: '疗伤与解毒更见成效'
  }
];

export const ART_IDS = ARTS.map((art) => art.id);
export const ART_NAMES = Object.fromEntries(ARTS.map((art) => [art.id, art.name]));

/** 各门百艺随熟练度逐步领悟的技法。 */
export const ART_TECHNIQUES = {
  talisman: [
    { min: 30, name: '落笔成符' },
    { min: 70, name: '一气呵成' },
    { min: 150, name: '符宝同源' }
  ],
  formation: [
    { min: 30, name: '引灵入阵' },
    { min: 70, name: '阵眼连环' },
    { min: 150, name: '袖里乾坤' }
  ],
  alchemy: [
    { min: 30, name: '控火诀' },
    { min: 70, name: '凝丹法' },
    { min: 150, name: '丹成九转' }
  ],
  forge: [
    { min: 30, name: '淬锋诀' },
    { min: 70, name: '叠纹术' },
    { min: 150, name: '器成有灵' }
  ],
  puppet: [
    { min: 30, name: '牵丝诀' },
    { min: 70, name: '机关同律' },
    { min: 150, name: '人傀一心' }
  ],
  beast: [
    { min: 30, name: '唤兽诀' },
    { min: 70, name: '通灵契' },
    { min: 150, name: '万兽听令' }
  ],
  cooking: [
    { min: 30, name: '控火候' },
    { min: 70, name: '灵材相济' },
    { min: 150, name: '一膳蕴道' }
  ],
  planting: [
    { min: 30, name: '识土诀' },
    { min: 70, name: '催灵术' },
    { min: 150, name: '一园生机' }
  ],
  medicine: [
    { min: 30, name: '望闻问切' },
    { min: 70, name: '金针渡穴' },
    { min: 150, name: '回春妙手' }
  ]
};

export function defaultProficiency() {
  return Object.fromEntries(ARTS.map((art) => [art.id, art.initial]));
}

export function normalizeProficiency(raw) {
  const result = defaultProficiency();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return result;
  for (const art of ARTS) {
    if (!(art.id in raw)) continue;
    result[art.id] = clamp(Math.round(Number(raw[art.id]) || 0), 0, 99999);
  }
  return result;
}

/** 返回某项百艺的等级、进度与效果强度。 */
export function artInfo(value) {
  const exp = Math.max(0, Number(value) || 0);
  let levelIndex = 0;
  for (let index = 0; index < ART_LEVELS.length; index += 1) {
    if (exp >= ART_LEVELS[index].min) levelIndex = index;
  }
  const level = ART_LEVELS[levelIndex];
  const next = ART_LEVELS[levelIndex + 1] || null;
  const span = next ? next.min - level.min : 0;
  const progress = next ? clamp((exp - level.min) / span, 0, 1) : 1;
  return {
    exp,
    levelIndex,
    levelName: level.name,
    desc: level.desc,
    nextName: next?.name || '',
    nextExp: next?.min ?? null,
    toNext: next ? Math.max(0, next.min - exp) : 0,
    percent: next ? Math.round(progress * 100) : 100,
    power: levelIndex + progress
  };
}

/** 增加百艺熟练度，返回本次变化；数值无效时返回 null。 */
export function addProficiency(state, id, amount) {
  if (!state?.player || !ART_IDS.includes(id)) return null;
  const gained = Math.round(Number(amount));
  if (!Number.isFinite(gained) || gained <= 0) return null;
  if (!state.player.proficiency || typeof state.player.proficiency !== 'object') {
    state.player.proficiency = defaultProficiency();
  }
  const before = Math.max(0, Number(state.player.proficiency[id]) || 0);
  const after = clamp(before + gained, 0, 99999);
  state.player.proficiency[id] = after;
  const beforeInfo = artInfo(before);
  const afterInfo = artInfo(after);
  return {
    id,
    name: ART_NAMES[id] || id,
    gained: after - before,
    before,
    after,
    levelChanged: afterInfo.levelIndex > beforeInfo.levelIndex,
    levelName: afterInfo.levelName,
    info: afterInfo
  };
}

export function proficiencySnapshot(state) {
  const proficiency = state?.player?.proficiency || defaultProficiency();
  return ARTS.map((art) => {
    const info = artInfo(proficiency[art.id]);
    return `${art.name}${info.levelName}·${info.percent}%`;
  }).join('、');
}

export function artPower(state, id) {
  const proficiency = state?.player?.proficiency || {};
  return artInfo(proficiency[id]).power;
}

/** 当前百艺实作的成功率，随熟练度提升，15%~95%。 */
export function artSuccessRate(state, id) {
  const natural=state.player?.traits?.includes('natural_dao') && ['alchemy','forge','talisman'].includes(id);
  return clamp(Math.round(32 + (natural?25:0) + artPower(state, id) * 9 + (id==="alchemy" && state.player?.daoTitle==="alchemy100"?5:0)), 15, 95);
}

/** 已领悟的技法名称。 */
export function artTechniques(state, id) {
  const exp = Math.max(0, Number(state?.player?.proficiency?.[id]) || 0);
  return (ART_TECHNIQUES[id] || [])
    .filter((item) => exp >= item.min)
    .map((item) => item.name);
}

/** 修习次数与成功次数。 */
export function artAttemptStats(state, id) {
  const row = state?.player?.artCounts?.[id] || {};
  return {
    attempts: Math.max(0, Math.round(Number(row.attempts) || 0)),
    successes: Math.max(0, Math.round(Number(row.successes) || 0))
  };
}

export function recordArtAttempt(state, id, { success = false } = {}) {
  if (!state?.player || !ART_IDS.includes(id)) return;
  if (!state.player.artCounts || typeof state.player.artCounts !== 'object') {
    state.player.artCounts = {};
  }
  const row = state.player.artCounts[id] || { attempts: 0, successes: 0 };
  row.attempts = Math.max(0, Math.round(Number(row.attempts) || 0)) + 1;
  if (success) row.successes = Math.max(0, Math.round(Number(row.successes) || 0)) + 1;
  state.player.artCounts[id] = row;
}

export function recipeArtId(recipe) {
  if (!recipe) return '';
  if (ART_IDS.includes(recipe.art)) return recipe.art;
  if (recipe.kind === 'alchemy') return 'alchemy';
  if (recipe.kind === 'forge') return 'forge';
  if (recipe.kind === 'talisman') return 'talisman';
  return '';
}

export function alchemyBonusChance(state) {
  return clamp((state?.player?.traits?.includes('natural_dao') ? 0.2 : 0) + (artPower(state, 'alchemy') - 1) * 0.045 + caveAlchemyBonus(state) + (state?.player?.guild?.legacy?.alchemy||0)*.04, 0, 0.55);
}

export function talismanBonusChance(state) {
  return clamp((state?.player?.traits?.includes('natural_dao') ? 0.2 : 0) + (artPower(state, 'talisman') - 1) * 0.045 + (state?.player?.guild?.legacy?.talisman||0)*.04, 0, 0.4);
}

export function forgeQualityBonus(state) {
  return clamp((state?.player?.traits?.includes('natural_dao') ? 0.2 : 0) + (artPower(state, 'forge') - 1) * 0.02 + caveForgeBonus(state) + (state?.player?.guild?.legacy?.forge||0)*.04, 0, 0.2);
}

export function gatherYieldFactor(state) {
  return 1 + Math.min(0.75, artPower(state, 'planting') * 0.07);
}

export function healingMultiplier(state) {
  return (
    1 +
    Math.min(
      0.6,
      artPower(state, 'cooking') * 0.05 + artPower(state, 'medicine') * 0.03
    )
  );
}

export function formationBreakthroughBonus(state) {
  return Math.min(8, Math.round(artPower(state, 'formation') * 1.2));
}

export function hasBondedBeast(state, kind) {
  return (state?.beasts || []).some((beast) => beast.kind === kind && beast.status === 'bonded');
}

export function beastAttackBonus(state) {
  return hasBondedBeast(state, 'spirit') ? Math.round(artPower(state, 'beast') * 0.7) : 0;
}

export function puppetDefenseBonus(state) {
  return hasBondedBeast(state, 'puppet') ? Math.round(artPower(state, 'puppet') * 0.7) : 0;
}
