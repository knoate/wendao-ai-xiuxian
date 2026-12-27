import {storyEvent} from './story-events.js';
import {holds,limitBond} from './legend.js';
import {addLog,touch,gainExp} from './state.js';
import {planStoryAction,performStoryAction} from './story-actions.js';
import {planTrip} from './journey.js';
import {autoCheckFor,modifierBreakdown} from './check.js';
import {npcAtPlayerLocation} from './npc-actions.js';
import {living,normalizeDestiny,currentTask} from './npc-destiny.js';
import {fateDetails} from './ensemble.js';
import {npcAffinity,relationForAffinity} from './npcs.js';

// 只在副本上推演，行程不抽取途中事件，叙事检定不预掷骰子。
export function foresee(s,input){
  if(!holds(s.player,'cause_sight')) return '';
  const copy=structuredClone(s);
  const plan=planStoryAction(copy,input);
  if(plan?.kind==='travel'){
    const t=planTrip(copy,plan.dest,plan.mode);
    return t.ok?['前往'+t.to.name+'约需 '+t.days+' 日，耗精力 '+t.stamina+'、灵力 '+t.spirit+'、灵石 '+t.stones+'。',t.risk?'沿途危险度 '+t.danger+'。':'',...t.warnings].join(' '):t.message;
  }
  if(plan?.confirm) return plan.confirm;
  if(plan && ['blocked','pill','rest','breath','scan','retreat','companion','learn','visit'].includes(plan.kind)){
    const result=performStoryAction(copy,plan);
    return result.facts||result.message||'因果未明。';
  }
  if(plan){
    const result=performStoryAction(copy,plan);
    return '推演所见仅为一种可能。'+(result.facts||result.message||'此举仍有变数。');
  }
  const check=autoCheckFor(input,copy);
  if(!check) return '尚看不清后果。可试着推演「调息」「闭关三日」或「前往某地」。';
  if(check.gift) return check.gift+'生效，此次检定必成。';
  const mod=modifierBreakdown(copy,check.attribute).total;
  return check.label+' · '+({easy:'简单',normal:'寻常',hard:'困难',extreme:'极难'})[check.difficulty]+'检定，修正 '+(mod>=0?'+':'')+mod+'。';
}

export function legendTargets(s,id){
  return s.npcs.filter(n=>living(n)&&(id==='dream_walker'||npcAtPlayerLocation(s,n)));
}
const fail=message=>({ok:false,message});
export function invokeLegend(s,id,action,name){
  const p=s.player;
  if(!holds(p,id)||s.flags.dead||s.flags.ascended||s.battle?.active) return fail('此刻无法引动命格。');
  const n=legendTargets(s,id).find(n=>n.name===name);
  if(!n) return fail('此人已不在可感应的范围内。');
  const dream=id==='dream_walker';
  if(!(dream?['read','haunt']:id==='charm_body'?['share','drain']:[]).includes(action)) return fail('命格不符。');
  const key=dream?'dreamTurn':'charmTurn';
  if(n[key]===s.turn) return fail('本回合已对其施展过此命格。');
  let message;
  if(dream){
    if(action==='read'){
      n.dreamSeen=true;
      const secret=n.way?fateDetails(n).slice(0,2).join(' · '):n.life?.goal||n.identity||'一介散修';
      message='入'+name+'之梦，窥见「'+secret+'」。近况为'+currentTask(n,s.time)+'。';
    }else{
      n.dreamDelay=3;
      message=name+'梦生心魔，往后三日修行停滞。';
    }
    if(!holds(p,'no_emotion')){
      p.heartDemon=(p.heartDemon||0)+1;
      message+=' 心魔 +1。';
    }
  }else{
    const d=normalizeDestiny(n.destiny);
    if(d.realm!==n.realm){d.realm=n.realm||'';d.effort=0;}
    const affinity=npcAffinity(n);
    if(action==='share'){
      if(affinity<10) return fail('彼此尚生疏，需好感达到 10 才能共同参修。');
      d.effort+=5;
      gainExp(s,10);
      message='与'+name+'共同参修，双方修行皆有进益。';
    }else{
      const taken=Math.min(10,d.effort);
      if(!taken) return fail('此人尚无可汲取的修行积累。');
      d.effort-=taken;
      gainExp(s,taken);
      n.affinity=Math.max(-100,affinity-15);
      n.relationship=relationForAffinity(n.affinity,n.relationship);
      if(n.affinity<0) n.companion=false;
      limitBond(p,n);
      message='从'+name+'身上汲取 '+taken+' 点修行积累，对方心生戒备。';
    }
    n.destiny=d;
  }
  n[key]=s.turn;
  addLog(s,'story',message);
  storyEvent(s,'legend:'+id+':'+name,message);
  touch(s);
  return {ok:true,message};
}

