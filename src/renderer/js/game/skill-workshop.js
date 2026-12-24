import { createSkillDef, getSkillDef, skillRole } from './skills.js';

const grades = [
  ['凡品', '#c4c7cb'], ['灵品', '#83dcb6'], ['玄品', '#83befa'],
  ['地品', '#c8a3ff'], ['天品', '#f4d082'], ['仙品', '#ff9873'], ['神通', '#ffdfad']
];

// 连击共用总威力，不能靠增加演出段数或提高耗灵抬高品阶。
export function skillGrade(def) {
  if (!def?.active) return null;
  const bonus = { freeze: 5, stun: 5, drain: 4, poison: 3, cleanse: 3, sunder: 2, burn: 2 };
  const power = Math.max(0, Math.min(40, Number(def.active.power) || 0));
  const score = power + (Number(bonus[def.mechanic]) || 0) +
    (def.target === 'all' && skillRole(def) === 'attack' ? 4 : 0);
  const rank = [13, 19, 25, 31, 37, 43].filter(n => score >= n).length;
  const [name, color] = grades[rank];
  return { rank, name, color };
}

export function draftNameError(state, name) {
  if (!createSkillDef({ name }) || getSkillDef(state, name) || state.player.skills?.includes(name)) {
    return '请取一个未使用的术法名，限 2 至 12 字，避开数字、空格和标点。';
  }
  return name.length > 12 ? '术法名不能超过 12 字。' : '';
}

// 保留旧草稿的战斗字段，视觉字段来自另一份定义。
export function withAppearance(base, look) {
  if (skillRole(base) !== skillRole(look)) return null;
  const result = { ...base, effect: { ...look.effect }, choreography: { ...look.choreography } };
  if (look.visual) result.visual = look.visual;
  else delete result.visual;
  return result;
}
