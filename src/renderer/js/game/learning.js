import { studyBlock } from './story-study.js';
import { addItem, addLog, removeItem, touch } from './state.js';
import { getItemDef, SKILLS } from './stats.js';
import { learnNpcSkill } from './skills.js';

function hashText(text) {
  let hash = 2166136261;
  for (const char of String(text || '')) {
    hash ^= char.codePointAt(0);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36);
}

/** 把一份人物技能写成可研习的残篇物品。 */
export function createSkillManual(state, skill, sourceName = '') {
  const name = String(skill?.name || '').trim().slice(0, 16);
  if (!state || !name) return null;
  const id = `manual_${hashText(name)}`;
  state.customItems = state.customItems || {};
  if (!state.customItems[id]) {
    state.customItems[id] = {
      id,
      name: `${name}残篇`,
      kind: 'manual',
      value: 0,
      desc: `记载着${sourceName || '他人'}的「${name}」，研习后可习得。`,
      skill: { ...skill, name }
    };
  }
  addItem(state, id, 1);
  return { id, name: state.customItems[id].name };
}

/** 击败敌对人物时概率掉落其技能残篇。 */
export function dropSkillManual(state, enemy, random = Math.random) {
  const skills = (enemy?.npcSkills || []).filter(
    (skill) => skill?.name && !(state?.player?.skills || []).includes(skill.name)
  );
  if (!skills.length) return null;
  if (random() > 0.5) return null;
  const index = Math.min(skills.length - 1, Math.floor(random() * skills.length));
  return createSkillManual(state, skills[index], enemy.npcName || enemy.name);
}

/** 在储物袋中研习残篇。 */
export function studyManual(state, itemId) {
  const def = getItemDef(state, itemId);
  if (!def || def.kind !== 'manual' || !def.skill) {
    return { ok: false, message: '这并非可研习的功法残篇。' };
  }
  const name = def.skill.name;
  const pending = state.player.skillStudy?.[name];
  const block = pending && studyBlock(state,pending);
  if (block) return {ok:false,message:'研习条件未满足：' + block};
  const builtIn = SKILLS[name] && !state.player.skills.includes(name);
  if (builtIn) state.player.skills.push(name);
  const result = builtIn ? {ok:true,name} : learnNpcSkill(state, def.skill, '残篇');
  if (!result.ok) return result;
  if (pending) delete state.player.skillStudy[name];
  removeItem(state, itemId, 1);
  addLog(state, 'story', `你研习「${def.name}」，习得「${result.name}」。`);
  touch(state);
  return { ok: true, message: `你研习「${def.name}」，习得「${result.name}」。`, name: result.name };
}
