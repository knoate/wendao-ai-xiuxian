import {living} from './npc-destiny.js';
// 不把面板消息伪装成玩家回合。短场景随所在段落保存，待承接的事实另行排队。
const clean=text=>String(text||'').replace(/[<>\r\n]/g,' ').trim().slice(0,220);
export function storyEvent(s,key,fact,{scene='',priority=1}={}){
  if(!s || !fact) return;
  const list=s.storyEvents??=[];
  const old=list.find(e=>e.key===key);
  const text=clean(fact);
  if(old?.fact===text) return;
  if(old) list.splice(list.indexOf(old),1);
  list.push({key,fact:text,scene:clean(scene),priority,turn:s.turn||0});
  if(list.length>24){
    const low=Math.min(...list.map(e=>e.priority));
    list.splice(list.findIndex(e=>e.priority===low),1);
  }
}

export function storyBatch(s){
  return [...(s.storyEvents||[])].reverse().sort((a,b)=>b.priority-a.priority).slice(0,4).reverse();
}

export function eventContext(batch){
  if(!batch.length) return '';
  return '【已发生的变故】以下是已结算事实，不能再次扣费、领奖、战斗、移时或替玩家抉择。优先承接与本次行动有关的一件事，以人物反应、书信或传闻表现余波；读过的场景不要重放，不逐条播报。\n'+
    batch.map(e=>(e.shown?'已读 · ':'')+e.fact).join('\n');
}

// 只确认本次确实送入上下文的记录。失败、重试及生成期间的新事件均保留。
export function acknowledgeEvents(s,batch){
  if(!s.storyEvents) return;
  s.storyEvents=s.storyEvents.filter(e=>!batch.includes(e) && (e.priority>=2 || s.turn-e.turn<=3));
}

export function deliverScenes(s){
  const last=s?.history?.at(-1);
  if(last?.role!=='assistant' || !s.storyEvents?.length || s.flags?.dead || s.flags?.ascended) return [];
  const scenes=storyBatch(s).filter(e=>e.scene && !e.shown).reverse().slice(0,2);
  const added=[];
  for(const e of scenes){
    if(last.content.includes(e.scene) || last.actionFacts?.includes(e.scene)){ e.shown=true; continue; }
    const notes=last.interludes??=[];
    if(notes.length>=6) break;
    e.shown=true;
    notes.push(e.scene);
    added.push(e.scene);
  }
  return added;
}

// 只传达状态中已经确认的死讯，不从对白或传闻推断生死。
export function observeDepartures(s){
  const deceased=(s.npcs||[]).filter(n=>!living(n));
  for(const n of deceased){
    if(n.deathRecorded) continue;
    n.deathRecorded=true;
    n.companion=false;
    const text=n.name+'已故。';
    storyEvent(s,'death:'+n.name,text+'不能作为在世人物登场。',{priority:4,scene:'故人的消息终于传来，却只剩寥寥数语。'+text});
  }
}

