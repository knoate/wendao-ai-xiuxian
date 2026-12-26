import { recognize } from './relic-history.js';
import { addMemory } from './memory.js';
import { clampInt } from '../util/clamp.js';
import { getItemDef, stageNeed } from './stats.js';
import { addLog, gainExp, removeItem } from './state.js';
import { npcAffinity, npcRelationKind, relationForAffinity } from './npcs.js';
import { learnNpcSkill } from './skills.js';

const MAX_COMPANIONS = 2;

export function companionCount(state) {
  return (state?.npcs || []).filter((npc) => npc.companion).length;
}

export function npcAtPlayerLocation(state, npc) {
  const where = String(npc?.location || '').trim();
  const here = String(state?.location || '').trim();
  if (!where || !here) return true;
  return where.includes(here) || here.includes(where);
}

const INTERACTION_KEYS = ['talk', 'gift', 'learn', 'offend'];

export function canInteract(state, npc, action) {
  if (!state || !npc) return false;
  const turns = npc.actionTurns || {};
  if (action) return Number(turns[action]) !== Number(state.turn);
  return INTERACTION_KEYS.some((key) => Number(turns[key]) !== Number(state.turn));
}

function markInteraction(state, npc, text, action) {
  if (action === 'gift' || action === 'offend') {
    addMemory(state,{kind:'event',text,witnesses:[npc.name]});
  }
  npc.actionTurns = { ...(npc.actionTurns || {}), [action]: state.turn };
  npc.lastInteractTurn = state.turn;
  npc.lastInteraction = text;
  npc.updatedTurn = state.turn;
  npc.updatedAt = new Date().toISOString();
}

function markUpdated(state, npc, text) {
  npc.lastInteraction = text;
  npc.updatedTurn = state.turn;
  npc.updatedAt = new Date().toISOString();
}

function applyAffinity(npc, delta) {
  const before = npcAffinity(npc);
  const next = clampInt(before + delta, -100, 100);
  npc.affinity = next;
  npc.relationship = relationForAffinity(next, npc.relationship);
  if (npcRelationKind(npc.relationship) === 'bad') npc.companion = false;
  return next - before;
}

export function talkToNpc(state, npc) {
  if (!state || !npc) return { ok: false, message: '人物不存在。' };
  if (!canInteract(state, npc, 'talk')) return { ok: false, message: '本回合已与其交谈，且待下回。' };
  let recognition = '';
  for (const id of Object.values(state.player.equipment || {})) {
    if (id) recognition = recognize(state,npc,id);
    if (recognition) break;
  }
  if (recognition) addLog(state,'story',recognition);
  const base = npcRelationKind(npc.relationship) === 'good' ? 3 : 2;
  const aftermath = npc.battleAftermath;
  const gain = aftermath === 'mercy' ? base + 3 : aftermath === 'levy' ? 0 : base;
  const prefix = aftermath === 'mercy' ? '对方念及你曾手下留情，主动道谢。'
    : aftermath === 'levy' ? '对方仍介意上次的赔偿，言语生疏。' : '';
  delete npc.battleAftermath;
  const diff = applyAffinity(npc, gain);
  markInteraction(state, npc, prefix + '与' + npc.name + '闲谈', 'talk');
  addLog(state, 'story', prefix || `你与${npc.name}交谈片刻，彼此多了几分了解。`);
  return { ok: true, message: recognition + prefix + `与${npc.name}交谈，好感 ${diff >= 0 ? '+' : ''}${diff}。` };
}

export function giftToNpc(state, npc, itemId) {
  if (!state || !npc) return { ok: false, message: '人物不存在。' };
  if (!canInteract(state, npc, 'gift')) return { ok: false, message: '本回合已赠过礼，且待下回。' };
  if (!itemId) return { ok: false, message: '请选择要赠出的物品。' };
  const def = getItemDef(state, itemId);
  if (!removeItem(state, itemId, 1,'赠予',npc.name)) return { ok: false, message: '储物袋中没有这件物品。' };
  const gain = clampInt(2 + Math.round((def?.value || 10) / 12), 2, 9);
  const diff = applyAffinity(npc, gain);
  markInteraction(state, npc, `赠予${npc.name}${def?.name || itemId}`, 'gift');
  addLog(state, 'story', `你将「${def?.name || itemId}」赠予${npc.name}，对方神色微动。`);
  return {
    ok: true,
    message: `赠予${npc.name}「${def?.name || itemId}」，好感 ${diff >= 0 ? '+' : ''}${diff}。`
  };
}

export function learnFromNpc(state, npc, { random = Math.random } = {}) {
  if (!state || !npc) return { ok: false, message: '人物不存在。' };
  if (!canInteract(state, npc, 'learn')) return { ok: false, message: '本回合已向其请教，且待下回。' };
  const affinity = npcAffinity(npc);
  const base = Math.max(2, Math.round(stageNeed(state.player) * 0.04));
  const bonus = Math.max(0, Math.round(affinity / 25));
  const events = gainExp(state, base + bonus);
  applyAffinity(npc, 1);

  let learned = '';
  const candidates = (npc.skills || []).filter(
    (skill) => skill?.name && !(state.player.skills || []).includes(skill.name)
  );
  if (candidates.length && affinity >= 20) {
    const chance = Math.min(85, 25 + Math.round((affinity - 20) / 2));
    if (random() * 100 <= chance) {
      const index = Math.min(candidates.length - 1, Math.floor(random() * candidates.length));
      const result = learnNpcSkill(state, candidates[index], npc.name);
      if (result.ok) learned = result.name;
    }
  }

  if (learned) addMemory(state,{kind:'event',text:'向'+npc.name+'学会「'+learned+'」',witnesses:[npc.name]});
  markInteraction(state, npc, `向${npc.name}请教`, 'learn');
  addLog(
    state,
    'story',
    `你向${npc.name}请教修行疑难，颇有所得。${learned ? `并习得「${learned}」。` : ''}`
  );
  return {
    ok: true,
    message: `向${npc.name}请教，颇有所得。${learned ? `习得「${learned}」。` : ''}`,
    learned,
    events
  };
}

export function offendNpc(state, npc) {
  if (!state || !npc) return { ok: false, message: '人物不存在。' };
  if (!canInteract(state, npc, 'offend')) return { ok: false, message: '本回合已与其冲突，且待下回。' };
  applyAffinity(npc, -25);
  npc.relationship = relationForAffinity(npcAffinity(npc), npc.relationship);
  npc.companion = false;
  const karma = Array.isArray(state.player.karma) ? state.player.karma : [];
  const entry = `与${npc.name}结仇`;
  if (!karma.includes(entry)) {
    karma.push(entry);
    state.player.karma = karma.slice(-20);
  }
  markInteraction(state, npc, `与${npc.name}结仇`, 'offend');
  addLog(state, 'danger', `你与${npc.name}言语不合，就此结下梁子。`);
  return { ok: true, message: `你与${npc.name}结仇，关系转为「${npc.relationship}」。` };
}

export function toggleCompanion(state, npc) {
  if (!state || !npc) return { ok: false, message: '人物不存在。' };
  if (npc.companion) {
    npc.companion = false;
    markUpdated(state, npc, `与${npc.name}分别`);
    addLog(state, 'story', `${npc.name}与你作别，留在${state.location || '原地'}。`);
    return { ok: true, message: `${npc.name}不再同行。`, companion: false };
  }
  if (npcRelationKind(npc.relationship) === 'bad' || npcAffinity(npc) < 10) {
    return { ok: false, message: `${npc.name}对你还不够信赖，不愿同行。` };
  }
  if (companionCount(state) >= MAX_COMPANIONS) {
    return { ok: false, message: '同行者已满（最多两人）。' };
  }
  if (!npcAtPlayerLocation(state, npc)) {
    return { ok: false, message: `${npc.name}不在此处，需先寻到其所在。` };
  }
  npc.companion = true;
  npc.location = state.location || npc.location;
  markUpdated(state, npc, `与${npc.name}同行`);
  addLog(state, 'story', `${npc.name}答应与你同行。`);
  return { ok: true, message: `${npc.name}加入同行。`, companion: true };
}
