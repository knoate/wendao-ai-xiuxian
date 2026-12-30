import {initAssets,put,take,purse,pay,recordAsset} from './npc-assets.js';
import { present } from './npc-scene.js';
import {noBond,limitBond} from './legend.js';
import {storyEvent} from './story-events.js';
import { plant } from './causality.js';
import { connect, remember, living, currentTask } from './npc-destiny.js';
import { recognize } from './relic-history.js';
import { addMemory } from './memory.js';
import { clampInt } from '../util/clamp.js';
import { getItemDef, stageNeed } from './stats.js';
import { addLog, gainExp, removeItem, addItem, touch } from './state.js';
import { npcAffinity, npcRelationKind, relationForAffinity } from './npcs.js';
import { learnNpcSkill } from './skills.js';

const MAX_COMPANIONS = 2;

export function companionCount(state) {
  return (state?.npcs || []).filter((npc) => npc.companion).length;
}

export function npcAtPlayerLocation(state, npc) {
  return present(state, npc);
}

const INTERACTION_KEYS = ['talk', 'gift', 'learn', 'offend'];

export function canInteract(state, npc, action) {
  if (!present(state,npc)) return false;
  const turns = npc.actionTurns || {};
  if (action) return Number(turns[action]) !== Number(state.turn);
  return INTERACTION_KEYS.some((key) => Number(turns[key]) !== Number(state.turn));
}

function markInteraction(state, npc, text, action) {
  if (action === 'gift' || action === 'offend') {
    addMemory(state,{kind:'event',text,witnesses:[npc.name]});
  }
  if (action === 'gift' || action === 'offend') plant(state,action,text,npc);
  storyEvent(state,'contact:'+npc.name,text+'，当前关系为'+npc.relationship+'。',{priority:action==='offend'?2:1});
  remember(npc,state.time,text,action,true);
  npc.actionTurns = { ...(npc.actionTurns || {}), [action]: state.turn };
  npc.lastInteractTurn = state.turn;
  npc.lastInteraction = text;
  npc.updatedTurn = state.turn;
  npc.updatedAt = new Date().toISOString();
}

function markUpdated(state, npc, text) {
  const scene=npc.companion?npc.name+'答应与你同路。':npc.name+'与你作别，留在'+(state.location||'原地')+'。';
  storyEvent(state,'companion:'+npc.name,scene,{priority:2,scene});
  remember(npc,state.time,text,'companion',true);
  npc.lastInteraction = text;
  npc.updatedTurn = state.turn;
  npc.updatedAt = new Date().toISOString();
}

function applyAffinity(state,npc, delta) {
  if(delta>0 && state.player.daoTitle==="friend_5") delta+=Math.max(1,Math.round(delta*0.1));
  const before = npcAffinity(npc);
  const next = clampInt(before + delta, -100, 100);
  npc.affinity = next;
  npc.relationship = relationForAffinity(next, npc.relationship);
  if (npcRelationKind(npc.relationship) === 'bad') npc.companion = false;
  limitBond(state.player,npc);
  return npc.affinity - before;
}

export function talkToNpc(state, npc) {
  if (!state || !npc) return { ok: false, message: '人物不存在。' };
  if (!present(state,npc)) return { ok:false, message:'此人不在场，需先与其会面。' };
  if (!canInteract(state, npc, 'talk')) return { ok: false, message: '本回合已与其交谈，且待下回。' };
  let recognition = '';
  for (const id of Object.values(state.player.equipment || {})) {
    if (id) recognition = recognize(state,npc,id);
    if (recognition) break;
  }
  if (recognition) addLog(state,'story',recognition);
  const base = npcRelationKind(npc.relationship) === 'good' ? 3 : 2;
  const aftermath = npc.battleAftermath;
  const pending = npc.destiny?.pending;
  const recall = pending === 'gift' ? '对方还记得你送的礼，特意道了谢。'
    : pending === 'offend' ? '对方仍记着那场争执，只淡淡回了一句。' : '';
  const gain = aftermath === 'mercy' ? base + 3 : aftermath === 'levy' ? 0 : base;
  let prefix = aftermath === 'mercy' ? '对方念及你曾手下留情，主动道谢。'
    : aftermath === 'levy' ? '对方仍介意上次的赔偿，言语生疏。' : '';
  delete npc.battleAftermath;
  if (!aftermath && pending) {
    prefix = recall;
    npc.destiny.pending = '';
  }
  const diff = applyAffinity(state,npc, aftermath ? gain : pending === 'offend' ? 0 : gain + Number(pending === 'gift'));
  const episode=npc.destiny?.episode;
  if (!prefix && episode && !npc.destiny.memories.some(m=>m.kind==='talk' && m.text.includes(episode.text.slice(0,30)))) {
    prefix=episode.text+' 其后打算：'+episode.next+'。';
  }
  if (!prefix) prefix = npc.name + '近日忙于' + currentTask(npc,state.time) + '。';
  markInteraction(state, npc, prefix + '与' + npc.name + '闲谈', 'talk');
  addLog(state, 'story', `你与${npc.name}交谈片刻。${prefix}`);
  return { ok: true, message: recognition + prefix + `与${npc.name}交谈，好感 ${diff >= 0 ? '+' : ''}${diff}。` };
}

export function giftToNpc(state, npc, itemId) {
  if (!state || !npc) return { ok: false, message: '人物不存在。' };
  if (!present(state,npc)) return { ok:false, message:'此人不在场，需先与其会面。' };
  if (!canInteract(state, npc, 'gift')) return { ok: false, message: '本回合已赠过礼，且待下回。' };
  if (!state.npcs.includes(npc) || state.battle?.active || state.flags?.dead || state.flags?.ascended) return {ok:false,message:'当前无法赠礼。'};
  if (!itemId) return { ok: false, message: '请选择要赠出的物品。' };
  const def = getItemDef(state, itemId);
  if (!removeItem(state, itemId, 1,'赠予',npc.name)) return { ok: false, message: '储物袋中没有这件物品。' };
  if(!npc.assets) initAssets(state,npc);
  put(npc,itemId);
  recordAsset(state,npc,'收到'+state.name+'赠予的'+(def?.name||itemId));
  const gain = clampInt(2 + Math.round((def?.value || 10) / 12), 2, 9);
  const diff = applyAffinity(state,npc, gain);
  markInteraction(state, npc, `赠予${npc.name}${def?.name || itemId}`, 'gift');
  addLog(state, 'story', `你将「${def?.name || itemId}」赠予${npc.name}，对方神色微动。`);
  return {
    ok: true,
    message: `赠予${npc.name}「${def?.name || itemId}」，好感 ${diff >= 0 ? '+' : ''}${diff}。`
  };
}

export function learnFromNpc(state, npc, { random = Math.random } = {}) {
  if (!state || !npc) return { ok: false, message: '人物不存在。' };
  if (!present(state,npc)) return { ok:false, message:'此人不在场，需先与其会面。' };
  if (!canInteract(state, npc, 'learn')) return { ok: false, message: '本回合已向其请教，且待下回。' };
  const affinity = npcAffinity(npc);
  const base = Math.max(2, Math.round(stageNeed(state.player) * 0.04));
  const bonus = Math.max(0, Math.round(affinity / 25));
  const events = gainExp(state, base + bonus);
  applyAffinity(state,npc, 1);

  let learned = '';
  const candidates = [...(npc.skills || []),...(npc.assets?.books||[])].filter(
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
  if (!present(state,npc)) return { ok:false, message:'此人不在场，需先与其会面。' };
  if (!canInteract(state, npc, 'offend')) return { ok: false, message: '本回合已与其冲突，且待下回。' };
  applyAffinity(state,npc, -25);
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
  if(noBond(state?.player)) return {ok:false,message:'命格所限，无法结伴同行。'};
  if (!state || !npc) return { ok: false, message: '人物不存在。' };
  if (!living(npc)) return { ok:false, message:'此人已故。' };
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


// 调解占用双方当回合的交谈，不能通过换一个人物页反复调解。
export function mediate(state, a, b) {
  if (!living(a) || !living(b) || !state.npcs.includes(a) || !state.npcs.includes(b) ||
      a === b || !a.destiny?.bonds.some(x => x.name === b.name && x.score < 0)) {
    return {ok:false, message:'双方并无待解的嫌隙。'};
  }
  if (!state.location || ![a,b].every(n => n.location && npcAtPlayerLocation(state,n))) {
    return {ok:false, message:'需与双方同处一地。'};
  }
  if ([a,b].some(n => npcAffinity(n) < 10)) return {ok:false, message:'双方对你的好感均需达到 10。'};
  if (![a,b].every(n => canInteract(state,n,'talk'))) return {ok:false, message:'本回合双方都需留有交谈机会。'};
  const text = '你从中调解，'+a.name+'与'+b.name+'的嫌隙减轻了。';
  connect(a,b,1,state.time,text);
  for (const npc of [a,b]) markInteraction(state,npc,text,'talk');
  addLog(state,'story',text);
  return {ok:true,message:text};
}

export function npcPrice(s,id,buy){
  const d=getItemDef(s,id);
  if(!d?.name||!Number.isFinite(d.value)||d.value<=0||id==='heart_mirror'||d.slot==='natal') return 0;
  return Math.max(1,Math.round(d.value*(buy?1.15:.75)));
}

export function tradeNpc(s,n,id,buy){
  const fail=message=>({ok:false,message});
  if(!s.npcs.includes(n)||!present(s,n)||s.battle?.active||s.flags?.dead||s.flags?.ascended||s.ending) return fail('当前无法交易。');
  if(npcRelationKind(n.relationship)==='bad'||npcAffinity(n)<-20) return fail('对方无意交易。');
  const price=npcPrice(s,id,buy);
  if(!price) return fail('这件物品不能交易。');
  if(!n.assets) initAssets(s,n);
  const name=getItemDef(s,id).name;
  if(buy){
    if(s.player.stones<price) return fail('灵石不足。');
    if(!take(n,id)) return fail('对方已无此物。');
    s.player.stones-=price;
    pay(n,price);
    addItem(s,id,1,'向'+n.name+'购入');
  }else{
    if(purse(n)<price) return fail('对方灵石不足。');
    if(!removeItem(s,id,1,'出售',n.name)) return fail('储物袋中没有可出售的此物。');
    pay(n,-price);
    s.player.stones+=price;
    put(n,id);
  }
  recordAsset(s,n,(buy?'卖给':'购自')+s.name+'「'+name+'」 · 灵石 '+(buy?'+':'−')+price);
  const message='向'+n.name+(buy?'购入':'售出')+'「'+name+'」 · 灵石 '+(buy?'−':'+')+price;
  addLog(s,'item',message);
  touch(s);
  return {ok:true,message};
}
