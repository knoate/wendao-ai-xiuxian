import {addProficiency} from './proficiency.js';
import {studyBan} from './legend.js';
import {hasGift,MYTHIC_TRAITS} from './mythic.js';
import {grantCommissionGift,addItem,addLog,countItem,removeItem,addSkill,gainExp,touch,recordSkillHistory} from './state.js';
import {getItemDef,maxHp,ITEMS} from './stats.js';
import {getSkillDef,createSkillDef} from './skills.js';
import {storyEvent} from './story-events.js';
import {possessions} from './relic-history.js';

export const creationItems=['spirit_herb','heal_pill','qi_pill','iron_sword','cloth_robe','talisman'];
export const creationCost=s=>Math.ceil(maxHp(s.player,s)*.1);

export function seenSwords(s){
  const seen=new Set([...possessions(s),...s.relicRecords.map(r=>r.id),...(s.player.miracles?.swords||[])]);
  const known=new Set(s.codex.map(e=>e.name));
  return Object.entries({...ITEMS,...s.customItems}).filter(([id,d])=>d.slot && d.name.includes('剑') &&
    (seen.has(id)||known.has(d.name))).map(([id])=>id);
}
export function ingredients(s){
  return [...s.player.skills.map(name=>({name,def:getSkillDef(s,name)})).filter(r=>r.def),
    ...MYTHIC_TRAITS.filter(t=>hasGift(s,t.id)&&/体|血脉|遗泽|神性/.test(t.name))
      .map(t=>({name:'血脉·'+t.name,def:{element:t.id==='end_body'?'fire':'earth',active:{power:25}}}))];
}
function fuse(s,first,second){
  const entries=ingredients(s);
  const a=entries.find(r=>r.name===first), b=entries.find(r=>r.name===second);
  if(!a||!b||a===b) return {ok:false,message:'请选择两种不同的功法或血脉。'};
  const name='熔·'+first.replace('血脉·','').slice(0,6)+'合'+second.replace('血脉·','').slice(0,6);
  if(getSkillDef(s,name)||Object.keys(s.customSkills).length>=120) return {ok:false,message:'此法已存在或功法库已满。'};
  const base=a.def, other=b.def;
  const power=d=>Number(d.active?.power)||12+Math.min(12,Object.values(d.passive||{}).reduce((sum,v)=>sum+v,0));
  const def=createSkillDef({name,kind:'active',element:base.element||other.element,
    target:base.target==='all'||other.target==='all'?'all':'single',
    mechanic:other.mechanic||base.mechanic||'direct',power:Math.round(Math.max(power(base),power(other))+.3*Math.min(power(base),power(other))),
    desc:'取「'+first+'」之气，以「'+second+'」成形。'});
  if(!def) return {ok:false,message:'这两种传承无法合炼。'};
  const ban=studyBan(s.player,name,def);
  if(ban) return {ok:false,message:ban};
  s.customSkills[name]=def;
  addSkill(s,name);
  recordSkillHistory(s,'learn',name,def,['万法熔炉合炼']);
  return {ok:true,message:'万法熔炉合炼出「'+name+'」，原有传承仍在。'};
}

import {systemQuest} from './system-orders.js';
export {systemQuest};
export function invokeGift(s,id,first,second){
  const fail=message=>({ok:false,message});
  if(!hasGift(s,id)||s.flags.dead||s.flags.ascended||s.battle?.active||s.ending) return fail('此刻无法动用神迹。');
  const p=s.player;
  let message;
  if(id==='creation_blood'){
    const cost=creationCost(s);
    if(!creationItems.includes(first)||p.hp<=cost) return fail('气血不足或无法造化此物。');
    p.hp-=cost;
    addItem(s,first,1,'造化');
    message='耗去 '+cost+' 气血，造化出'+getItemDef(s,first).name+'。';
  }else if(id==='sword_domain'){
    if(!seenSwords(s).includes(first)) return fail('尚未见过此剑。');
    addItem(s,first,1,'剑制');
    message='剑域复现了「'+getItemDef(s,first).name+'」。';
  }else if(id==='all_furnace'){
    const result=fuse(s,first,second);
    if(!result.ok) return result;
    message=result.message;
  }else if(id==='quest_system'){
    const q=systemQuest(s);
    if(!q) return fail('请先领取系统任务。');
    const m=p.miracles;
    if(first==='abandon'){
      delete m.order;
      m.orderTurn=s.turn;
      touch(s);
      return {ok:true,message:'已放弃本令，下一回合可再领。'};
    }
    if(!q.ready || (q.kind==='item'&&!removeItem(s,q.id,q.qty,'系统任务'))) return fail('任务尚未完成。');
    delete m.order;
    m.orderTurn=s.turn;
    m.lastOrder=[q.target,q.extra?.target].filter(Boolean).join('、');
    const events=[];
    if(q.stones){
      p.stones+=q.stones;
      events.push('灵石 +'+q.stones);
    }
    if(q.reward){
      addItem(s,q.reward,q.qtyReward||1,'系统任务');
      events.push(getItemDef(s,q.reward).name+' × '+(q.qtyReward||1));
    }
    if(q.gift) grantCommissionGift(s,{title:q.title,source:'系统',rewards:{gift:q.gift}},events);
    if(q.art){
      const result=addProficiency(s,q.art,q.amount);
      if(result) events.push(result.name+'熟练度 +'+result.gained);
    }
    if(q.exp){
      events.push('基础修为 +'+q.exp,...gainExp(s,q.exp));
    }
    m.missions=(m.missions||0)+1;
    message='系统第 '+m.missions+' 令已完成，'+events.join('，')+'。';
  }else if(id==='shadow_lord'||id==='nano_core'){
    const m=p.miracles??={};
    if(id==='shadow_lord'){
      m.resting=!m.resting;
      message=m.resting?'影军蛰伏。':'影军随行助战。';
    }else{
      m.assault=!m.assault;
      message=m.assault?'战甲切为强攻，攻击威力提升四分之一。':'战甲切为守御，术法伤害减免四分之一。';
    }
  }else return fail('这项神迹不需主动施展。');
  addLog(s,'story',message);
  storyEvent(s,'mythic:'+id,message);
  touch(s);
  return {ok:true,message};
}
