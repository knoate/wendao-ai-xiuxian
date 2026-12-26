import { createSkillDef, getSkillDef, skillCooldown } from './skills.js';

const levels = ['初窥门径','略有小成','登堂入室','炉火纯青','出神入化','返璞归真'];
const thresholds = [0, 3, 6, 12, 20, 30];

export function practiceOf(player, name) {
  const row = player.skillPractice?.[name];
  const uses = Math.min(30, Math.max(0, Math.floor(Number(row?.uses) || 0)));
  const stage = thresholds.filter(n => uses >= n).length - 1;
  return { uses, stage, title:levels[stage], next:thresholds[stage + 1], memory:row?.memory || '' };
}

export function practiceText(player, name) {
  const p = practiceOf(player, name);
  const effects = ['耗灵 −1','威力 +3 · 可推演变异','调息缩短一回合（至少一回合）','威力再 +3','开启本命领域'];
  const tempering = player.skillPractice?.[name]?.tempering || 0;
  return [p.title,tempering ? '淬炼 '+tempering+'/3 · 威力 +'+tempering*2 : '', p.next ? p.uses + '/' + p.next : '圆满', ...effects.slice(0,p.stage),
    p.next ? '下阶 ' + effects[p.stage] : ''].filter(Boolean).join(' · ');
}

// 只给战斗副本叠加修习收益，原始定义与内置技能表始终保持不变。
export function practicedSkill(player, name, def) {
  if (!def?.active || def.practiceStage !== undefined || !player.skills?.includes(name)) return def;
  const { stage } = practiceOf(player, name);
  const tempering = Math.max(0,Math.min(3,Number(player.skillPractice?.[name]?.tempering)||0));
  if (!stage && !tempering) return def.name ? def : { ...def, name };
  const cooldown = skillCooldown(def);
  return { ...def, name, practiceStage:stage,
    cooldown:stage >= 3 && cooldown > 1 ? cooldown - 1 : cooldown,
    active:{ cost:Math.max(1, def.active.cost - (stage ? 1 : 0)),
      power:def.active.power + tempering*2 + (stage >= 2 ? 3 : 0) + (stage >= 4 ? 3 : 0) }
  };
}

export function recordPractice(player, battle, name) {
  if (battle.testMode || !player.skills?.includes(name)) return;
  const uses = battle.practiceUses ||= {};
  uses[name] = Math.min(5, (Number(uses[name]) || 0) + 1);
}

export function settlePractice(state, battle) {
  if (battle.testMode || battle.equalTurns || battle.winner !== 'player') return [];
  const notes = [];
  const player = state.player;
  for (const [name, count] of Object.entries(battle.practiceUses || {})) {
    if (!player.skills.includes(name) || !getSkillDef(state,name)?.active) continue;
    const before = practiceOf(player,name);
    if (before.uses >= 30) continue;
    const uses = Math.min(30, before.uses + count);
    const memory = before.memory || (uses >= 6 ?
      '与' + battle.enemy.name + '斗法，历经' + battle.turn + '回合，施展「' + name + '」' + count + '次而胜。' : '');
    player.skillPractice = { ...player.skillPractice, [name]:{ ...player.skillPractice?.[name], uses, memory } };
    const after = practiceOf(player,name);
    notes.push('「' + name + '」熟练 +' + (uses - before.uses) +
      (after.stage > before.stage ? '，突破至' + after.title : '') +
      (before.stage < 2 && after.stage >= 2 ? '，战中顿悟，可前往悟法阁推演变异' : '') + '。');
  }
  return notes;
}

export function lineageText(def) {
  const l = def?.lineage;
  if (!Array.isArray(l?.parents)) return '';
  return (l.parents.length === 2 ? '融合' : '顿悟变异') + ' · ' + l.parents.join(' × ') +
    ' · ' + def.name + '界（后续两回合同属术法威力增幅 15%）';
}

// AI 提供招式和演出，本地继承主法属性及辅法灵属；领悟不能由模型自行授予。
export function inheritSkill(state, candidate, names) {
  if (![1,2].includes(names.length) || new Set(names).size !== names.length) return null;
  const parents = names.map(n => getSkillDef(state,n));
  if (parents.some((d,i) => !d?.active || !state.player.skills.includes(names[i]))) return null;
  const [main, second] = parents;
  if (!second && practiceOf(state.player,names[0]).stage < 2) return null;
  const element = main.element || candidate.element;
  const echo = second?.element || candidate.element;
  const average = Math.round((main.active.power + (second || main).active.power) / 2);
  const next = createSkillDef({ ...candidate, element, kind:'active',
    power:Math.min(40, average + (second ? 3 : 5)), cost:Math.max(10,candidate.active.cost),
    cooldown:Math.max(2, candidate.cooldown), hits:candidate.hits || 1 });
  if (!next) return null;
  next.element = element;
  next.lineage = { parents:[...names], echo };
  return next;
}

export function openDomain(battle, skill, name, events) {
  if (!skill.lineage && skill.practiceStage !== 5) return;
  const title = name + '界';
  battle.domain = { title, elements:[skill.element, skill.lineage?.echo].filter(Boolean),
    start:battle.turn + 1, end:battle.turn + 2 };
  events.push({ kind:'good', reaction:'领域展开', text:'「' + title + '」展开，后续两回合同属术法增幅 15%。' });
}

export function domainBonus(battle, skill) {
  const d = battle.domain;
  return d && battle.turn >= d.start && battle.turn <= d.end && d.elements.includes(skill?.element) ? 1.15 : 1;
}
