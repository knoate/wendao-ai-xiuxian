import { skillVisualHint } from './skill-visuals.js';

export const DESIGN_HINT = [
  '主动术法附加机制写在顶层，例如 "mechanic":"freeze","hits":3,"choreography":{"circle":"lotus","path":"rain","residue":"mist","accent":"#BDEFFF"}。',
  '分身类主动术法用 summonClone，战内协攻三轮，不生成永久人物或灵兽。mechanic 选 direct 普通、freeze 冰冻、stun 眩晕、burn 灼烧、poison 中毒、drain 吸血、sunder 破甲、heal 自疗、cleanse 解毒回气血、shield 护盾之一。后三者仅对自己，其他可群攻。',
  'hits 为1至3段，共享总威力和一次附加判定。群攻按单体填写总威力，游戏自行衰减。描述只写意境，不许虚构数值或其他效果。',
  'circle 选 rune 符阵、lotus 莲华、sword 剑阵，path 选 straight 直射、arc 弧线、rain 天降，residue 选 mist 雾、embers 星火、ring 余波，accent 为辅色。'
].join('\n');

export const GENERATION_PROMPT = [
  '为《问道》设计一门新主动术法，只输出 JSON。名称2至12字，不得重名，属性与灵根、境界、设计方向协调。',
  '{"skillDefs":[{"name":"霜天剑雨","element":"ice","target":"all","power":24,"cost":16,"desc":"寒芒如雨，凝霜成剑。","visual":"iceLance","effect":{"preset":"slash","projectile":"blade","color":"#78CEFF"},"mechanic":"freeze","hits":3}]}',
  'element 选 metal/fire/water/wood/thunder/ice/wind/earth/dark/light，target 选 single/all，power 8至40，cost 5至30。preset 选 burst/slash/bloom/beam/storm/shield，projectile 选 orb/blade/bolt/none。',
  'visual 选 ' + skillVisualHint(), DESIGN_HINT
].join('\n');

const surcharges = {
  summonClone: 6, direct: 0, freeze: 5, stun: 5, burn: 2, poison: 3, drain: 4,
  sunder: 2, heal: 4, cleanse: 5, shield: 0
};
const pick = (value, list, fallback) => list.includes(value) ? value : fallback;
export function designSkill(raw, def) {
  if (!raw.mechanic && !raw.hits && !raw.choreography) return def;
  const fallback = def.effect.preset === 'shield' ? 'shield' : 'direct';
  const mechanic = pick(raw.mechanic, Object.keys(surcharges), fallback);
  const support = ['summonClone','shield','heal','cleanse'].includes(mechanic);
  const hits = support ? 1 : Math.min(3, Math.max(1, Math.round(Number(raw.hits) || 1)));
  const area = !support && def.target === 'all';
  const control = mechanic === 'freeze' || mechanic === 'stun';
  const { power, cost } = def.active;
  const extra = surcharges[mechanic] + (area ? 4 : 0);
  const intensive = (control && area) || (power >= 35 && extra >= 4);
  const minimumCooldown = intensive ? 3 : support || control || area || power >= 30 ? 2 : extra || power >= 18 ? 1 : 0;
  const c = raw.choreography || {};
  const choreography = {
    circle: pick(c.circle, ['rune','lotus','sword'], support ? 'lotus' : def.effect.projectile === 'blade' ? 'sword' : 'rune'),
    path: pick(c.path, ['straight','arc','rain'], area ? 'rain' : 'straight'),
    residue: pick(c.residue, ['mist','embers','ring'], def.element === 'fire' ? 'embers' : def.element === 'ice' ? 'mist' : 'ring'),
    accent: typeof c.accent === 'string' && /^#[0-9a-f]{6}$/i.test(c.accent) ? c.accent : '#fff2c9'
  };
  const effect = { ...def.effect };
  if (support) Object.assign(effect, { preset: 'shield', projectile: 'none' });
  else if (effect.preset === 'shield') effect.preset = 'burst';
  const selfVisuals = ['divineShield', 'healAoe', 'healingBloom', 'halo', 'magicCircle', 'runeCircle', 'godRays', 'cherryBlossoms'];
  const visual = support && !selfVisuals.includes(def.visual)
    ? mechanic === 'summonClone' ? 'runeCircle' : mechanic === 'shield' ? 'divineShield' : 'healingBloom'
    : def.visual;
  return { ...def, ...(visual ? { visual } : {}), effect, mechanic, hits, choreography,
    target: support ? 'single' : def.target,
    active: { power, cost: Math.min(30, Math.max(cost, Math.ceil(power * 0.35) + extra)) },
    cooldown: Math.max(def.cooldown, mechanic==='summonClone'?3:minimumCooldown)
  };
}

export function controlChance(def) {
  return def.target === 'all' ? 20 : 35;
}

export function mechanismText(def) {
  if (!def?.mechanic) return '';
  const details = {
    freeze: controlChance(def) + '% 冰冻，跳过一次行动，可碎冰',
    stun: controlChance(def) + '% 眩晕，跳过一次行动',
    drain: '按实际气血损失吸血 20%',
    poison: '中毒 2 回合，每次为伤害的 15%',
    burn: '灼烧 2 回合，每次为伤害的 15%',
    sunder: '破甲，下一次普通攻击伤害 +35%',
    heal: '恢复自身气血', cleanse: '解除自身中毒并恢复气血（自疗量的七成）',
    summonClone:'分身协攻 3 回合，不叠加',shield: '护盾持续 3 回合', direct: '直击'
  };
  return [def.hits > 1 ? def.hits + ' 段共用总伤害' : '', details[def.mechanic], '冷却 ' + def.cooldown + ' 回合'].filter(Boolean).join(' · ');
}
