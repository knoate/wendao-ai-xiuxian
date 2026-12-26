import { manualSet } from './heritage.js';
import { getItemDef, equipmentQuality, equipmentCost, equipmentLoad, equipmentCapacity } from './stats.js';
import { getSkillDef } from './skills.js';
import { npcAffinity, npcRelationKind } from './npcs.js';

export function chronicle(state,id,action,qty=0,detail='',location=state.location) {
  const def = getItemDef(state,id);
  if (!def?.name) return;
  const entry = {id,name:def.name,action,qty,detail:String(detail).slice(0,120),
    location,turn:state.turn,time:{...state.time}};
  if (state.customItems?.[id] && (qty>0 || action==='鉴定')) {
    entry.snapshot = JSON.parse(JSON.stringify(state.customItems[id]));
  }
  const records = state.relicRecords ||= [];
  records.push(entry);
  if (records.length>180) records.splice(0,records.length-180);
}

export function possessions(state) {
  return [...new Set([...Object.values(state.player.equipment || {}),
    ...(state.inventory || []).filter(i=>i.qty>0).map(i=>i.id)])].filter(id=>id && getItemDef(state,id));
}

export function notable(state,id) {
  const d = getItemDef(state,id);
  return !!(d && (d.legacy || d.volume || d.subtype==='artifact' || d.slot==='natal' ||
    ['superior','exquisite'].includes(equipmentQuality(d)) || d.years>=500));
}

export function appraise(state,id) {
  const d = state.customItems?.[id];
  if (!d || !possessions(state).includes(id) || d.appraisal) return {ok:false,message:'没有待鉴定的宝物。'};
  const rare = notable(state,id);
  let finding;
  if (d.kind==='equipment') {
    const key = d.slot==='weapon' ? 'atk' : 'def';
    const value = rare ? 2 : 1;
    const bonus = {...d.bonus,[key]:(d.bonus?.[key] || 0)+value};
    const extra = equipmentCost({...d,bonus}) - equipmentCost(d);
    if (extra>0 && state.player.equipment?.[d.slot]===id && equipmentLoad(state.player,state)+extra>equipmentCapacity(state.player)) {
      return {ok:false,message:'暗纹显现后神识负荷将超限，请先卸下此物再鉴定。'};
    }
    d.bonus = bonus;
    finding = (key==='atk'?'破锋暗纹 · 攻击 +':'护身暗纹 · 防御 +')+value;
  } else if (d.toxicity) {
    const before = d.toxicity;
    d.toxicity = Math.max(0,before-1);
    finding = '辨出祛杂之法 · 丹毒 −'+(before-d.toxicity);
  } else if (d.skill) {
    finding = '传承「'+d.skill.name+'」'+(d.volume?' · 第 '+d.volume+'/'+d.volumes+' 卷':' · 完篇')+
      (d.legacy?' · 源自'+d.legacy:'');
  } else {
    const gain = rare ? 12 : 3;
    d.value = (Number(d.value)||0)+gain;
    finding = '辨明真材 · 估价 +'+gain+' 灵石';
  }
  d.appraisal = {finding,turn:state.turn,location:state.location};
  chronicle(state,id,'鉴定',0,finding);
  return {ok:true,message:d.name+' · '+finding};
}

export function canWitness(state,npc) {
  if (!npc?.name || npc.dead || npc.status==='dead' || npc.name===state.name) return false;
  const here=state.location?.split(' · ')[0];
  return npc.companion || !!(here && npc.location && (npc.location===state.location || npc.location===here));
}

export function hostile(npc) {
  return !npc.companion && (npcAffinity(npc)<0 || npcRelationKind(npc.relationship)==='bad');
}

export function canShow(state,npc,id) {
  if (state.relicHunt || !canWitness(state,npc)) return false;
  const row=state.relicWitnesses?.find(e=>e.id===id && e.npc===npc.name);
  if (!row?.shown) return true;
  const d=getItemDef(state,id);
  return !!(d?.volume && !state.lostVolume && !hostile(npc) && npcAffinity(npc)>=30 &&
    !state.recoveredBooks?.includes(d.skill.name) && manualSet(state,d).missing.length);
}

export function recognize(state,npc,id,display=false) {
  if (display && !canShow(state,npc,id)) return '';
  if (!state.npcs?.includes(npc) || !canWitness(state,npc) || !notable(state,id) ||
      !possessions(state).includes(id) || (!display && !Object.values(state.player.equipment || {}).includes(id))) return '';
  const d = getItemDef(state,id);
  const seen = state.relicWitnesses ||= [];
  let row = seen.find(e=>e.id===id && e.npc===npc.name);
  if (!row) {
    row = {id,name:d.name,npc:npc.name,turn:state.turn,location:state.location};
    seen.push(row);
    if (seen.length>100) seen.shift();
    chronicle(state,id,'识宝',0,npc.name+'认出了此物');
  } else if (!display) return '';
  if (display) row.shown=true;
  let message = npc.name+'认出了「'+d.name+'」。';
  if (display && hostile(npc) && !state.relicHunt) {
    state.relicHunt={id,name:d.name,npc:npc.name,turn:state.turn,location:state.location};
    message += '对方暗中派人跟踪。两回合后前往异地可能遇伏，可在演化录中隐匿行踪。';
    chronicle(state,id,'觊觎',0,message);
  } else if (display && npcAffinity(npc)>=30 && d.volume && manualSet(state,d).missing.length &&
      !state.lostVolume && !state.recoveredBooks?.includes(d.skill.name)) {
    const place = (state.map?.nodes || []).find(n=>n.discovered!==false && n.name && n.name!==state.location?.split(' · ')[0] && n.status!=='ruined');
    if (place) {
      state.lostVolume={id,place:place.name,skill:d.skill.name,npc:npc.name,turn:state.turn};
      message += '据说「'+d.skill.name+'」的佚卷藏在'+place.name+'，带原卷前往后可在演化录寻回。';
      chronicle(state,id,'传承线索',0,message);
    }
  } else if (npcAffinity(npc)>=30 && d.legacy && !row.clue) {
    row.clue=true;
    message += '对方认出'+d.legacy+'的印记，提示同源法宝与功法可共鸣。';
    chronicle(state,id,'传承线索',0,message);
  }
  return message;
}

export function conceal(state) {
  const hunt=state.relicHunt;
  if (!hunt) return '';
  delete state.relicHunt;
  const msg='你收敛「'+hunt.name+'」的气息，摆脱了'+hunt.npc+'的眼线。';
  chronicle(state,hunt.id,'藏锋',0,msg);
  return msg;
}

export function ambush(state) {
  const h=state.relicHunt;
  if (!h || state.flags?.dead || state.flags?.ascended) return null;
  const npc=state.npcs?.find(n=>n.name===h.npc);
  if (!possessions(state).includes(h.id) || !npc || npc.dead || npc.status==='dead' || !hostile(npc)) {
    settleHunt(state,h.turn,'追踪已止');
    return null;
  }
  if (state.turn-h.turn<2 || !state.location || state.location===h.location) return null;
  return {name:'夺宝客',tier:1,enemies:[],huntTurn:h.turn,
    desc:h.npc+'派来的夺宝客截住去路，索要「'+h.name+'」。'};
}

export function settleHunt(state,turn,outcome) {
  const h=state.relicHunt;
  if (!h || h.turn!==turn) return '';
  delete state.relicHunt;
  const text='「'+h.name+'」引来'+h.npc+'觊觎，'+outcome+'。';
  chronicle(state,h.id,'夺宝因果',0,text);
  return text;
}

export function relicContext(state) {
  const owned = new Set(possessions(state));
  const seen = (state.relicWitnesses || []).slice(-8).map(e=>e.npc+'曾见'+e.name);
  const items = [...owned].filter(id=>notable(state,id) || state.customItems?.[id]?.appraisal)
    .slice(0,8).map(id=>{
      const d=getItemDef(state,id);
      return [d.name,d.source,d.acquired?.location,d.appraisal?.finding].filter(Boolean).join('·');
    });
  const h=state.relicHunt;
  const lead=state.lostVolume;
  const latest=(state.relicRecords || []).filter(e=>['夺宝因果','藏锋','寻回佚卷','复原'].includes(e.action)).slice(-3);
  return [items.length && '随身重宝 '+items.join('；'),seen.length && '知情者 '+seen.join('；'),
    lead && lead.npc+'指引前往'+lead.place+'寻回'+lead.skill+'佚卷，由演化录结算，不要重复发放',
    h && h.npc+'正追踪'+h.name+'，遭遇由系统安排，不得提前结算',...latest.map(e=>e.detail || e.action+e.name)]
    .filter(Boolean).join('。');
}

export function lineageTree(state,name,path=[]) {
  if (path.includes(name) || path.length>=6) return name+'（止）';
  const d=getSkillDef(state,name);
  if (!d) return name+'（失传）';
  const parents=d.lineage?.parents;
  return name+(Array.isArray(parents) && parents.length?' ← ['+
    parents.slice(0,2).map(n=>lineageTree(state,n,[...path,name])).join(' ＋ ')+']':'');
}

// 只按现存记录修复，不推测缺失的数量、属性或所有权。
export function anomalies(state) {
  const issues=[];
  const p=state.player;
  for (const name of new Set(p.skills)) {
    if (getSkillDef(state,name)) continue;
    const snapshot=[...(state.skillHistory || [])].reverse().find(e=>e.name===name &&
      e.def?.name===name && (e.def.active || e.def.passive))?.def;
    issues.push({label:'失传 · '+name+(snapshot?'（可按最近谱本复原）':'（无可用谱本）'),
      fix:snapshot ? ()=>{state.customSkills={...state.customSkills,[name]:JSON.parse(JSON.stringify(snapshot))};} : null});
  }
  if (new Set(p.skills).size!==p.skills.length) issues.push({label:'已习技能重复',fix:()=>{p.skills=[...new Set(p.skills)];}});
  for (const name of Object.keys(p.skillStudy || {})) {
    if (p.skills.includes(name)) issues.push({label:'已入门仍在参悟 · '+name,fix:()=>{delete p.skillStudy[name];}});
  }
  for (const {id} of state.inventory) {
    if (getItemDef(state,id)) continue;
    const saved=[...(state.relicRecords || [])].reverse().find(e=>e.id===id && e.snapshot?.id===id && e.snapshot.name)?.snapshot;
    issues.push({label:'物品定义缺失 · '+(saved ? saved.name+'（可按旧录复原）' : id+'（保留原数量）'),
      fix:saved ? ()=>{state.customItems={...state.customItems,[id]:JSON.parse(JSON.stringify(saved))};} : null});
  }
  return issues;
}

export function repair(state) {
  const fixed=[];
  for (const issue of anomalies(state)) {
    if (!issue.fix) continue;
    issue.fix();
    fixed.push(issue.label);
  }
  if (fixed.length) {
    const rows=state.relicRecords ||= [];
    rows.push({turn:state.turn,action:'复原',location:state.location,name:'传承谱',detail:fixed.join('、').slice(0,140)});
    if (rows.length>180) rows.shift();
  }
  return fixed;
}
