import {studyBan} from './legend.js';
import { rankPlan, ranks } from './forge.js';
import { chronicle } from './relic-history.js';
import { manualSet, relicBond, nourishRelic, rememberSpirit } from './heritage.js';
import { getSkillDef, defaultSkillDefFromName, learnNpcSkill } from './skills.js';
import { studyBlock } from './story-study.js';
import { addItem, addLog, removeItem, touch, countItem, recordSkillHistory, addSkill } from './state.js';
import { getItemDef, SKILLS } from './stats.js';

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
  if (!countItem(state,itemId)) return {ok:false,message:'储物袋中已无此物。'};
  const set = manualSet(state,def);
  if (set?.missing.length) return {ok:false,message:set.text};
  const name = def.skill.name;
  const pending = state.player.skillStudy?.[name];
  const ban=studyBan(state.player,name,SKILLS[name]||state.customSkills?.[name]||pending?.def||def.skill);
  if(ban) return {ok:false,message:ban};
  const block = pending && studyBlock(state,{...pending,requiresManual:false});
  if (block) return {ok:false,message:'研习条件未满足：' + block};
  const known = state.player.skills.includes(name);
  if (known && (!def.legacy || state.player.transmissions?.[def.legacy] === name)) {
    return {ok:false,message:'已习得此法，保留原卷。'};
  }
  let result;
  if (known || SKILLS[name] || state.customSkills?.[name]) {
    addSkill(state,name);
    result = {ok:true,name};
  } else if (def.subtype === 'jade') {
    const skill = pending?.def || defaultSkillDefFromName(name,'研习「'+def.name+'」所得。');
    if (!skill || Object.keys(state.customSkills || {}).length >= 120) return {ok:false,message:'技能名称无效或技能库已满。'};
    state.customSkills = {...state.customSkills,[name]:skill};
    addSkill(state,name);
    result = {ok:true,name};
  } else result = learnNpcSkill(state, def.skill, '残篇');
  if (!result.ok) return result;
  if (pending) delete state.player.skillStudy[name];
  for (const id of set?.ids || [itemId]) removeItem(state,id,1,'研习',name);
  if (def.legacy) state.player.transmissions = {...state.player.transmissions,[def.legacy]:name};
  if (!known) recordSkillHistory(state,'learn',name,getSkillDef(state,name));
  const message = '你研习「'+def.name+'」'+(known?'':'，习得「'+name+'」')+
    (def.legacy?'，承接「'+def.legacy+'」传承':'')+'。';
  addLog(state,'story',message);
  touch(state);
  return {ok:true,message,name};
}

export function cultivateRelic(state,id,action) {
  const b = relicBond(state,id);
  if (!b || state.player.equipment?.[b.def.slot]!==id) return {ok:false,message:'请先装备法宝。'};
  const p = state.player;
  let message;
  if (action==='bind' && !b.bound) {
    p.relicBonds = {...p.relicBonds,[id]:{level:0,turn:state.turn}};
    message = b.def.name+'认主，解锁神通「'+b.art+'」。';
  } else if (action==='feed' && b.bound && b.level<5) {
    if (!removeItem(state,'beast_core',1)) return {ok:false,message:'需要一枚一阶妖丹。'};
    message = nourishRelic(state,id);
  } else if (action==='advance' && b.bound && b.def.slot==='natal') {
    const plan=rankPlan(state,id);
    if (!plan.next || b.level<plan.level || (p.natalMastery?.[id]||0)<plan.mastery)
      return {ok:false,message:'灵契或实战温养不足，或已臻仙器。'};
    if (p.stones<plan.stones || !removeItem(state,'beast_core',plan.cores,'法宝进阶',b.def.name))
      return {ok:false,message:'妖丹或灵石不足。'};
    p.stones-=plan.stones;
    p.relicBonds[id].rank=plan.rank+1;
    message=b.def.name+'由'+ranks[plan.rank]+'晋为'+plan.next+'。';
  } else return {ok:false,message:'当前无法继续温养。'};
  chronicle(state,id,action==='bind'?'认主':action==='advance'?'进阶':'温养',0,message);
  addLog(state,'story',message);
  touch(state);
  return {ok:true,message};
}

export function temperSkill(state,name,materialId) {
  const p = state.player;
  const material = getItemDef(state,materialId);
  const level = p.skillPractice?.[name]?.tempering || 0;
  if (!p.skills.includes(name) || !getSkillDef(state,name)?.active || level>=3 ||
      material?.kind!=='material' || material.subtype==='herb' || materialId==='spirit_herb') return {ok:false,message:'需选择可淬炼的主动术法和炼材。'};
  if (!removeItem(state,materialId,level+1,'淬炼',name)) return {ok:false,message:'同种炼材不足，需 '+(level+1)+' 份。'};
  p.skillPractice = {...p.skillPractice,[name]:{...p.skillPractice?.[name],tempering:level+1}};
  const message = '以'+material.name+'淬炼「'+name+'」至第 '+(level+1)+' 重，威力 +2。';
  addLog(state,'story',message);
  touch(state);
  return {ok:true,message};
}

export function recoverVolume(state) {
  const lead=state.lostVolume;
  if (!lead || state.recoveredBooks?.includes(lead.skill)) return {ok:false,message:'没有待查的佚卷。'};
  if (state.location?.split(' · ')[0]!==lead.place) return {ok:false,message:'请先前往'+lead.place+'。'};
  const original=getItemDef(state,lead.id);
  if (!original?.volume || !countItem(state,lead.id)) return {ok:false,message:'须携带当初示人的原卷。'};
  const volume=manualSet(state,original).missing[0];
  if (!volume) {
    delete state.lostVolume;
    return {ok:true,message:'卷册已经齐全，无需再寻。'};
  }
  let id=Object.keys(state.customItems).find(key=>{
    const d=state.customItems[key];
    return d.volume===volume && d.volumes===original.volumes && d.legacy===original.legacy && d.skill?.name===lead.skill;
  });
  if (!id) {
    if (Object.keys(state.customItems).length>=400) return {ok:false,message:'物品图鉴已满，线索已保留。'};
    id='lost_'+hashText(lead.skill+'|'+original.legacy+'|'+volume);
    if (getItemDef(state,id)) return {ok:false,message:'卷册记录冲突，线索已保留。'};
    const name=lead.skill.slice(0,12)+'·第'+volume+'卷';
    state.customItems[id]={...original,id,name,volume,appraisal:undefined,
      desc:lead.skill+'的佚卷，纸上留有古老印痕。',source:lead.npc+'指引寻回',acquired:{turn:state.turn,location:state.location}};
  }
  addItem(state,id,1,'寻回佚卷');
  state.recoveredBooks=[...(state.recoveredBooks || []),lead.skill];
  delete state.lostVolume;
  return {ok:true,message:'循'+lead.npc+'的线索，在'+lead.place+'寻回「'+lead.skill+'」第 '+volume+' 卷。'};
}

export function spiritTalk(state,id,question,reply) {
  const b=relicBond(state,id);
  if (!b?.awake || state.player.equipment.natal!==id || !question.trim() || !reply.trim())
    return {ok:false,message:'请与已装备且苏醒的本命器灵交谈。'};
  const data=state.player.relicBonds[id];
  const gain=data.talkTurn===state.turn?0:3;
  data.talkTurn=state.turn;
  const line='主人问「'+question.trim().slice(0,40)+'」'+b.spirit+'答「'+reply.trim().slice(0,90)+'」';
  rememberSpirit(state,id,line,gain);
  addLog(state,'story',line);
  touch(state);
  return {ok:true,message:line};
}
