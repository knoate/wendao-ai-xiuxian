import { designSkill } from './skill-design.js';
import { SKILLS } from './stats.js';
import { normalizeSkillVisual } from './skill-visuals.js';

export const SKILL_ELEMENTS = [
  'metal',
  'fire',
  'water',
  'wood',
  'thunder',
  'ice',
  'wind',
  'earth',
  'dark',
  'light'
];
export const SKILL_PRESETS = ['burst', 'slash', 'bloom', 'beam', 'storm', 'shield'];
export const SKILL_PROJECTILES = ['orb', 'blade', 'bolt', 'none'];
export const SKILL_TARGET_LABELS = { single: '单体', all: '群攻' };

/** 主动技能的目标类型：默认单体，target=all 为群攻。 */
export function skillTarget(def) {
  return def?.target === 'all' || def?.aoe === true ? 'all' : 'single';
}

/** 未填写冷却时按威力与用途推导；显式冷却限制在 0–3 回合。 */
export function skillCooldown(def) {
  if (!def?.active && !def?.type) return 0;
  const explicit = Number(def.cooldown);
  if (def.cooldown !== undefined && def.cooldown !== null && Number.isFinite(explicit)) {
    return Math.min(3, Math.max(0, Math.round(explicit)));
  }
  if (def.type && def.type !== 'attack') return 2;
  if (skillTarget(def) === 'all' || skillRole(def) === 'support') return 2;
  const power = Number(def.active?.power ?? def.power) || 0;
  if (power >= 30) return 2;
  if (power >= 18) return 1;
  return 0;
}

/** 技能随境界精进：每提升一个大境界威力 +6%，最高 +40%。 */
export const SKILL_GROWTH_PER_REALM = 0.06;
export const SKILL_GROWTH_CAP = 0.4;

export function skillGrowthMultiplier(realm) {
  const steps = Math.max(0, Math.min(9, Math.round(Number(realm) || 0)));
  const bonus = Math.min(SKILL_GROWTH_CAP, steps * SKILL_GROWTH_PER_REALM);
  return Math.round((1 + bonus) * 1000) / 1000;
}

/** 供界面展示的成长文案，如「境界 +12%」；没有加成时返回空串。 */
export function skillGrowthText(realm) {
  const bonus = skillGrowthMultiplier(realm) - 1;
  if (bonus <= 0) return '';
  return `境界 +${Math.round(bonus * 100)}%`;
}

/** 演武场示例群攻术，仅在沙盒中出现，不进入存档。 */
export const SANDBOX_GROUP_SKILL = {
  name: '燎原火',
  element: 'fire',
  desc: '演武场示例群攻术：灵火铺开，同时灼烧多个目标。',
  active: { cost: 12, power: 16 },
  cooldown: 2,
  target: 'all',
  effect: { preset: 'burst', projectile: 'orb', color: '#ff8a4a' }
};

export const ELEMENT_COLORS = {
  metal: '#d9c27a',
  fire: '#ff8a4a',
  water: '#6fb7d8',
  wood: '#79b8a1',
  thunder: '#c9a6ff',
  ice: '#9fd0e8',
  wind: '#9fd8c4',
  earth: '#c9a96a',
  dark: '#a06cc0',
  light: '#f4e3b2'
};

export const ELEMENT_DEFAULT_PRESET = {
  metal: 'slash',
  fire: 'burst',
  water: 'beam',
  wood: 'slash',
  thunder: 'storm',
  ice: 'beam',
  wind: 'slash',
  earth: 'burst',
  dark: 'bloom',
  light: 'beam'
};

export const ELEMENT_DEFAULT_PROJECTILE = {
  metal: 'blade',
  fire: 'orb',
  water: 'orb',
  wood: 'blade',
  thunder: 'bolt',
  ice: 'orb',
  wind: 'blade',
  earth: 'orb',
  dark: 'orb',
  light: 'orb'
};

export const SKILL_NAME_LIMIT = 16;
export const PASSIVE_KEYS = ['atk', 'def', 'hp', 'spirit', 'agi'];
export const PASSIVE_LIMITS = { atk: 10, def: 10, hp: 80, spirit: 60, agi: 5 };
/** 被动点数的等价权重：攻防与身法更贵，气血灵力便宜。 */
const PASSIVE_WEIGHTS = { atk: 8, def: 8, hp: 1, spirit: 1, agi: 16 };
/** 单门被动/功法的总预算，避免 AI 把五维全部拉满。 */
const PASSIVE_BUDGET = { passive: 90, art: 140 };
const PASSIVE_MAX_KEYS = { passive: 2, art: 3 };

/** 技能名里不应出现的标点、空白与阿拉伯数字，通常是 AI 输出的残渣。 */
const SKILL_NAME_JUNK = /[<>{}[\]()（）「」『』"'“”‘’、，。；：！？\s0-9]/;

function sanitizePassive(raw, kind = 'passive') {
  if (!raw || typeof raw !== 'object') return null;
  const budget = PASSIVE_BUDGET[kind] ?? PASSIVE_BUDGET.passive;
  const maxKeys = PASSIVE_MAX_KEYS[kind] ?? PASSIVE_MAX_KEYS.passive;
  const passive = {};
  let remaining = budget;
  let used = 0;
  for (const key of PASSIVE_KEYS) {
    if (used >= maxKeys) break;
    const rawValue = Number(raw[key]);
    if (!Number.isFinite(rawValue) || rawValue <= 0) continue;
    const weight = PASSIVE_WEIGHTS[key] || 1;
    const affordable = Math.floor(remaining / weight);
    if (affordable < 1) continue;
    const value = Math.min(
      PASSIVE_LIMITS[key],
      Math.max(1, Math.round(rawValue)),
      affordable
    );
    passive[key] = value;
    remaining -= value * weight;
    used += 1;
  }
  return Object.keys(passive).length ? passive : null;
}

/** 名称能推断出的属性；推断不出返回 null，而不是默认圣光。 */
export function inferElementOrNull(name) {
  const text = String(name || '');
  if (/金|锋|锐|铁|钢/.test(text)) return 'metal';
  if (/火|焰|焚|炎|赤/.test(text)) return 'fire';
  if (/冰|霜|寒冰|玄冰/.test(text)) return 'ice';
  if (/水|寒|潮|霜/.test(text)) return 'water';
  if (/木|剑|藤|青|叶/.test(text)) return 'wood';
  if (/雷|电|霆/.test(text)) return 'thunder';
  if (/风|影|疾|羽/.test(text)) return 'wind';
  if (/土|山|岩|石/.test(text)) return 'earth';
  if (/魔|煞|血|冥|阴|幽/.test(text)) return 'dark';
  return null;
}

export function inferElement(name) {
  return inferElementOrNull(name) || 'light';
}
export function createSkillDef(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const name = String(raw.name || '').trim().slice(0, SKILL_NAME_LIMIT);
  if (!name || name.length < 2 || SKILL_NAME_JUNK.test(name)) return null;
  if (SKILLS[name]) return null;

  const inferred = inferElementOrNull(name);
  // 属性缺失按名称推断；AI 一律写 light 而名称明显是别的属性时，以名称为准
  const element = SKILL_ELEMENTS.includes(raw.element)
    ? raw.element === 'light' && inferred
      ? inferred
      : raw.element
    : inferred || 'light';
  const desc = typeof raw.desc === 'string' ? raw.desc.trim().slice(0, 120) : '';

  let kind = raw.kind;
  if (!['active', 'passive', 'art'].includes(kind)) {
    if (raw.category === 'art') kind = 'art';
    else if (raw.passive && raw.cost === undefined && raw.power === undefined) kind = 'passive';
    else kind = 'active';
  }

  if (kind !== 'active') {
    const passive = sanitizePassive(raw.passive, kind);
    if (!passive) return null;
    return kind === 'art'
      ? { name, category: 'art', element, desc, passive }
      : { name, element, desc, passive };
  }

  // 灵力消耗由威力兜底：高威力术法不能靠 AI 写低消耗白嫖
  const power = Math.min(40, Math.max(8, Math.round(Number(raw.power) || 14)));
  const minCost = Math.min(30, Math.max(5, Math.ceil(power * 0.35)));
  const cost = Math.max(
    minCost,
    Math.min(30, Math.max(5, Math.round(Number(raw.cost) || 10)))
  );
  const preset = SKILL_PRESETS.includes(raw.effect?.preset)
    ? raw.effect.preset
    : ELEMENT_DEFAULT_PRESET[element];
  const projectile = SKILL_PROJECTILES.includes(raw.effect?.projectile)
    ? raw.effect.projectile
    : ELEMENT_DEFAULT_PROJECTILE[element];
  const color = /^#[0-9a-f]{6}$/i.test(raw.effect?.color || '')
    ? raw.effect.color
    : ELEMENT_COLORS[element];
  const visual = normalizeSkillVisual(raw.visual || raw.effect?.visual);
  const target = skillTarget(raw);
  const cooldown = skillCooldown({
    ...raw,
    active: { cost, power },
    target,
    effect: { preset }
  });

  return designSkill(raw, {
    name,
    element,
    desc,
    active: { cost, power },
    cooldown,
    target,
    ...(visual ? { visual } : {}),
    effect: { preset, projectile, color }
  });
}

export function getSkillDef(state, name) {
  return SKILLS[name] || state?.customSkills?.[name] || null;
}

const SPELL_NAME_PATTERN =
  /([\u4e00-\u9fa5]{2,4}?)(术|诀|法|功|剑法|刀法|掌法|身法|步|神通|秘术)/g;
const SPELL_NAME_STOP = new Set([
  '法术',
  '术法',
  '功法',
  '剑法',
  '刀法',
  '掌法',
  '身法',
  '步法',
  '心法',
  '口诀',
  '神通',
  '秘术',
  '基础术法',
  '基础法术',
  '术法'
]);
const SPELL_BAD_CHAR =
  /[的了着过不没这那他她你我它门种类型套式招阶一二三四五六七八九十第多少几什怎么很太更最要能可应该先再又还就才只便却下笨]/;
const SPELL_LEADING =
  /^(?:学会|习得|掌握|领悟|参悟|练成|修成|入门|传授|指点|研读|修炼|练习|施展|施放|运转|催动|按照|使用|使出|打出|得到|获得|会了|了|着|的|将|把|这|那|门|种|类|套|式|招|你|我|他|她)+/;
const SPELL_LEARN_CONTEXT =
  /(玉简|秘籍|法诀|功法|藏经阁|传授|指点|研读|参悟|修炼|练习|按照[^。！？\n]{0,6}指引|吐纳)/;
const SPELL_SUCCESS = /(成功|成了|脱手|施放|施展|练成|可用|凝成|成形)/;

function escapeRegExp(text) {
  return String(text).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function cleanSpellName(name) {
  let value = String(name || '').trim();
  for (let index = 0; index < 4; index += 1) {
    const next = value.replace(SPELL_LEADING, '');
    if (next === value) break;
    value = next;
  }
  return value;
}

function isSpellName(name) {
  if (!name || name.length < 2 || name.length > 6) return false;
  if (SPELL_NAME_STOP.has(name)) return false;
  if (SPELL_BAD_CHAR.test(name)) return false;
  return true;
}

/** 从剧情中提取“主角已练成”的有名术法，用于 AI 漏写 skillDefs 时补学。 */
export function extractLearnedSkills(text) {
  const source = String(text || '');
  const counts = new Map();
  for (const match of source.matchAll(SPELL_NAME_PATTERN)) {
    const name = cleanSpellName(`${match[1]}${match[2]}`);
    if (!/(?:术|诀|法|功|剑法|刀法|掌法|身法|步|神通|秘术)$/.test(name)) continue;
    if (!isSpellName(name)) continue;
    counts.set(name, (counts.get(name) || 0) + 1);
  }
  if (!counts.size) return [];
  const success = SPELL_SUCCESS.test(source);
  const learning = SPELL_LEARN_CONTEXT.test(source);
  const learned = [];
  for (const [name, count] of counts) {
    const escaped = escapeRegExp(name);
    const nearLearn = new RegExp(
      `(?:学会|习得|掌握|领悟|参悟|练成|修成|入门|传授|指点|研读|修炼|练习)[^。！？\\n]{0,10}${escaped}|${escaped}[^。！？\\n]{0,10}(?:入门|练成|修成|成功|成了|可用|施展)`
    ).test(source);
    if (nearLearn || (count >= 2 && success && learning)) {
      learned.push(name);
    }
  }
  return learned.slice(0, 2);
}

/** 给剧情中习得但缺少定义的术法生成一份保守的默认定义。 */
export function defaultSkillDefFromName(name, desc = '剧情中研习有得，已能勉强施展。') {
  const value = String(name || '').trim();
  if (!value) return null;
  const element = inferElement(value);
  if (/(?:诀|功|心法|功法)$/.test(value)) {
    return createSkillDef({ name: value, kind: 'art', element, desc, passive: { spirit: 10 } });
  }
  if (/(?:步|身法)$/.test(value)) {
    return createSkillDef({ name: value, kind: 'passive', element, desc, passive: { agi: 1 } });
  }
  return createSkillDef({ name: value, kind: 'active', element, desc });
}

export function firstActiveSkill(state) {
  return activeSkillEntries(state)[0] || null;
}

export function activeSkillEntries(state) {
  const entries = [];
  for (const name of state?.player?.skills || []) {
    const def = getSkillDef(state, name);
    if (def?.active) entries.push({ name, def });
  }
  return entries;
}

/**
 * 演武场专用：已习的主动技能与临时指定的主动技能。
 * 功法与被动技能只提供常驻属性，不进入可催动的术法列表。
 */
export function sandboxSkillEntries(state, extraName = null, extraDef = null) {
  const entries = activeSkillEntries(state);
  if (extraName && !entries.some((entry) => entry.name === extraName)) {
    const def = getSkillDef(state, extraName) || (extraDef?.name === extraName ? extraDef : null);
    if (def?.active) {
      entries.push({
        name: extraName,
        def,
        passive: false,
        temp: !(state?.player?.skills || []).includes(extraName)
      });
    }
  }
  // 没有群攻术法时，演武场提供一门临时示例，方便直接测试多目标
  if (
    !entries.some((entry) => skillTarget(entry.def) === 'all') &&
    !entries.some((entry) => entry.name === SANDBOX_GROUP_SKILL.name)
  ) {
    entries.push({
      name: SANDBOX_GROUP_SKILL.name,
      def: SANDBOX_GROUP_SKILL,
      passive: false,
      temp: true,
      sample: true
    });
  }
  return entries;
}

/**
 * 演武场中仅供展示的功法与被动技能，用于查看其常驻加成。
 */
export function sandboxPassiveEntries(state, extraName = null, extraDef = null) {
  const entries = [];
  for (const name of state?.player?.skills || []) {
    const def = getSkillDef(state, name);
    if (def && !def.active) entries.push({ name, def, temp: false });
  }
  if (extraName && !entries.some((entry) => entry.name === extraName)) {
    const def = getSkillDef(state, extraName) || (extraDef?.name === extraName ? extraDef : null);
    if (def && !def.active) entries.push({ name: extraName, def, temp: true });
  }
  return entries;
}

export const SKILL_ROLE_LABELS = {
  attack: '攻击技能',
  support: '辅助技能',
  passive: '被动技能',
  art: '功法',
  unknown: '未明'
};

export function isArt(def) {
  return Boolean(def && def.category === 'art');
}

/**
 * 技能分为主动与被动；主动技能再分攻击与辅助，功法独立。
 * 护体/增益类演出（shield）默认视为辅助技能，其余主动术法为攻击。
 */
export function skillRole(def) {
  if (!def) return 'unknown';
  if (isArt(def)) return 'art';
  if (def.active) {
    return def.effect?.preset === 'shield' || def.support === true ? 'support' : 'attack';
  }
  if (def.passive) return 'passive';
  return 'unknown';
}

export const SKILL_SIGNATURE_LABELS = {
  sword: '剑意',
  thunder: '雷法',
  ice: '冰霜',
  flame: '烈焰',
  vine: '木灵',
  demon: '魔煞',
  light: '圣光',
  wind: '风刃',
  earth: '岩土',
  water: '水行',
  generic: ''
};

export const SKILL_VARIANT_LABELS = {
  'sword-ice': '霜剑',
  'sword-thunder': '雷剑',
  'sword-flame': '炎剑',
  'sword-leaf': '叶剑',
  'sword-demon': '魔剑',
  'sword-light': '圣剑',
  'sword-wind': '风剑',
  'sword-earth': '岩剑',
  'sword-water': '水剑'
};

/**
 * 依据技能名与属性推断招式意象，用于选择专属特效。
 * 名字里的显式意象（如「剑」「雷」「冰」）优先于属性。
 */
export function skillSignature(name, effect = {}) {
  const text = String(name || '');
  if (/剑|斩|刃|锋|剑气|剑意|御剑|万剑/.test(text)) return 'sword';
  if (/雷|电|霆|紫霄|惊雷/.test(text)) return 'thunder';
  if (/冰|霜|寒|雪|冻|玄冥/.test(text)) return 'ice';
  if (/魔|煞|血|冥|阴|幽|魂|鬼/.test(text)) return 'demon';
  if (/光|圣|佛|明|净|琉璃|金身/.test(text)) return 'light';
  if (/火|焰|焚|炎|赤|离火/.test(text)) return 'flame';
  if (/风|羽|影|疾/.test(text)) return 'wind';
  if (/土|岩|山|石|岳/.test(text)) return 'earth';
  if (/藤|木|缠|生|青|叶|林/.test(text)) return 'vine';

  const byElement = {
    fire: 'flame',
    water: 'water',
    wood: 'vine',
    thunder: 'thunder',
    wind: 'wind',
    earth: 'earth',
    dark: 'demon',
    light: 'light'
  };
  return byElement[effect.element] || 'generic';
}

/**
 * 在剑意基础上再按名称与属性细分剑招风格，避免不同剑法共用同一套演出。
 * 非剑意术法直接返回原有意象。
 */
export function skillVariant(name, effect = {}) {
  const primary = skillSignature(name, effect);
  if (primary !== 'sword') return primary;
  const text = String(name || '');
  const element = SKILL_ELEMENTS.includes(effect.element) ? effect.element : inferElement(text);
  if (/霜|冰|寒|雪|玄冥/.test(text) || element === 'ice') return 'sword-ice';
  if (/雷|电|霆|紫霄|惊雷/.test(text) || element === 'thunder') return 'sword-thunder';
  if (/火|焰|焚|炎|赤|离火/.test(text) || element === 'fire') return 'sword-flame';
  if (/叶|藤|木|青|林/.test(text) || element === 'wood') return 'sword-leaf';
  if (/魔|煞|血|冥|阴|幽|魂|鬼/.test(text) || element === 'dark') return 'sword-demon';
  if (/光|圣|佛|明|净|琉璃/.test(text) || element === 'light') return 'sword-light';
  if (/风|羽|影|疾/.test(text) || element === 'wind') return 'sword-wind';
  if (/土|岩|山|石|岳/.test(text) || element === 'earth') return 'sword-earth';
  if (element === 'water') return 'sword-water';
  return 'sword';
}

/**
 * 同名剑招始终使用同一套剑势，不同名字则在飞剑、十字、重斩之间分流。
 */
export function swordFormation(name) {
  const formations = ['volley', 'cross', 'pierce'];
  let hash = 0;
  for (const char of String(name || '')) {
    hash = (hash * 31 + char.codePointAt(0)) >>> 0;
  }
  return formations[hash % formations.length];
}

export function effectForSkill(state, name, defOverride = null) {
  const def = defOverride || getSkillDef(state, name);
  const element = SKILL_ELEMENTS.includes(def?.element) ? def.element : inferElement(name);
  const preset = SKILL_PRESETS.includes(def?.effect?.preset)
    ? def.effect.preset
    : ELEMENT_DEFAULT_PRESET[element];
  const projectile = SKILL_PROJECTILES.includes(def?.effect?.projectile)
    ? def.effect.projectile
    : ELEMENT_DEFAULT_PROJECTILE[element];
  const color = /^#[0-9a-f]{6}$/i.test(def?.effect?.color || '')
    ? def.effect.color
    : ELEMENT_COLORS[element];
  const visual = normalizeSkillVisual(def?.visual || def?.effect?.visual);
  return { element, preset, projectile, color, ...(visual ? { visual } : {}) };
}

const NPC_SKILL_ELEMENT = {
  attack: 'metal',
  poison: 'wood',
  stun: 'thunder',
  heal: 'wood'
};

/** 把人物技能转成玩家可用的功法/技能定义。 */
export function npcSkillToPlayerDef(skill) {
  if (!skill?.name) return null;
  const name = String(skill.name).trim().slice(0, SKILL_NAME_LIMIT);
  if (!name) return null;
  if (skill.type === 'heal') {
    return createSkillDef({
      name,
      category: 'art',
      element: 'wood',
      desc: skill.desc || `从他人处习得的疗伤法门。`,
      passive: {
        hp: Math.max(10, Math.round((Number(skill.value) || 6) * 3)),
        spirit: Math.max(4, Math.round(Number(skill.value) || 6))
      }
    });
  }
  const element = SKILL_ELEMENTS.includes(skill.element)
    ? skill.element
    : NPC_SKILL_ELEMENT[skill.type] || 'metal';
  return createSkillDef({
    name,
    element,
    desc: skill.desc || `从他人处习得的${skill.type === 'poison' ? '用毒' : skill.type === 'stun' ? '控魂' : '攻伐'}手段。`,
    cost: Math.max(5, Math.min(30, Math.round((Number(skill.power) || 30) / 3))),
    power: Math.max(8, Math.min(40, Math.round(Number(skill.power) || 20))),
    effect: skill.effect
  });
}

/** 让人物技能进入玩家的技能库；返回是否成功。 */
export function learnNpcSkill(state, skill, sourceName = '') {
  if (!state?.player || !skill?.name) {
    return { ok: false, message: '并无可以习得的功法。' };
  }
  const name = String(skill.name).trim().slice(0, SKILL_NAME_LIMIT);
  if (!name) return { ok: false, message: '这门功法没有名字。' };
  if ((state.player.skills || []).includes(name) || getSkillDef(state, name)) {
    return { ok: false, message: `「${name}」已在你的功法或技能中。` };
  }
  const def = npcSkillToPlayerDef({ ...skill, name });
  if (!def) return { ok: false, message: `「${name}」无法化为你的功法。` };
  state.customSkills = state.customSkills || {};
  if (!state.customSkills[name] && Object.keys(state.customSkills).length >= 20) {
    return { ok: false, message: '技能库已满，最多保存 20 门功法。' };
  }
  state.customSkills[name] = def;
  state.player.skills = [...(state.player.skills || []), name];
  return {
    ok: true,
    name,
    def,
    message: `你${sourceName ? `从${sourceName}处` : ''}习得「${name}」。`
  };
}
