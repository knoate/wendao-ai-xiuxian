import { REALMS, getItemDef } from './stats.js';
import { currentMapNode, currentMapPlace } from './map.js';

export const pending=q=>q.status==='active'||q.status==='ready';
export const questDay=s=>((s.time.year-1)*12+s.time.month-1)*30+s.time.day;
export const tracked=s=>s.quests?.find(q=>pending(q)&&q.id===s.trackedQuestId);
export const objectiveLabel=o=>o.text+(o.type?' '+(o.progress||0)+'/'+o.count:'');
export const nextGoal=q=>q.arc && q.status==='ready'?'回任务簿了结因果':q.status==='ready'?'交付'+(q.npc?'给'+q.npc:q.destination?'至'+q.destination:'任务'):
  objectiveLabel(q.objectives?.find(o=>!o.done)||{text:'等待剧情推进'});

export function questDestination(state,q){
  if(!q) return '';
  if(q.arc) return q.arc.steps[q.arc.index]?.target || '';
  const goal=q.objectives?.find(o=>!o.done);
  if(goal && ['visit','explore','resolve'].includes(goal.type)) return goal.target;
  const npc=q.npc && state.npcs?.find(n=>n.name===q.npc);
  return (npc?.companion?currentMapNode(state.map)?.name:npc?.location) || q.destination || '';
}

export function questNode(state,name){
  if(!name) return null;
  const parent=name.split(' · ')[0];
  return state.map.nodes.find(n=>n.id===name||n.name===name||n.name===parent) ||
    state.map.nodes.find(n=>n.places?.some(p=>p.name===name));
}

export function atPlace(state,name){
  const node=state.map && currentMapNode(state.map);
  const place=node && currentMapPlace(state.map);
  return !!name && [node?.name,node?.id,place?.name,state.location].includes(name);
}

export function deliveryIssue(state,q){
  if(q.npc){
    const npc=state.npcs?.find(n=>n.name===q.npc);
    if(!npc || npc.dead || npc.status==='dead') return '未找到委托人'+q.npc;
    if(!npc.companion && !atPlace(state,npc.location || q.destination)) return '请先找到'+q.npc;
  } else if(q.destination && !atPlace(state,q.destination)) return '请先前往'+q.destination;
  return '';
}

// 持有量随背包实时变动。多项交付共用一份库存，避免重复计数。
export function measure(state,q,event){
  const used=new Map();
  for(const o of q.objectives){
    if(!o.type) continue;
    let n=o.progress||0;
    if(o.type==='collect'||o.type==='deliver'){
      n=0;
      for(const item of state.inventory || []){
        if(item.id!==o.target && getItemDef(state,item.id)?.name!==o.target) continue;
        const take=Math.min(o.count-n,item.qty-(used.get(item.id)||0));
        if(take<=0) continue;
        n+=take;
        if(o.type==='deliver') used.set(item.id,(used.get(item.id)||0)+take);
      }
    } else if(o.type==='visit' && atPlace(state,o.target)) n=1;
    else if(o.type==='learn' && state.player.skills?.includes(o.target)) n=1;
    else if(o.type==='realm'){
      const index=REALMS.findIndex(r=>r.name.replace(/期$/,'')===o.target.replace(/期$/,''));
      if(index>=0 && !state.player.mortal && state.player.realm>=index) n=1;
    } else if(o.type==='resolve' && q.eventKey && questNode(state,o.target)?.exploration?.resolvedEvent===q.eventKey) n=1;
    else if(o.type==='explore' && state.map){
      const node=questNode(state,o.target);
      if(node && node.discovered!==false){
        const place=node.places?.find(p=>p.name===o.target||node.name+' · '+p.name===o.target);
        if(place ? node.exploration?.scannedPlaces?.includes(place.id) : node.exploration?.scanned||node.exploration?.cave) n=1;
      }
    }
    else if(event && o.type===event.type && (event.names.includes(o.target) ||
      (o.type==='kill' && o.target==='妖兽' && event.beast))) n+=event.qty||1;
    o.progress=Math.min(o.count,n);
    o.done=o.progress>=o.count;
  }
  return used;
}

