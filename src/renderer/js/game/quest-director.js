import { frontText } from './quest-sagas.js';
import { terrain } from './terrain.js';
import { ITEMS, REALMS, getItemDef } from './stats.js';
import { CRAFT_RECIPES, MARKET_STOCK } from './economy.js';
import { currentMapNode } from './map.js';
import { npcAffinity } from './npcs.js';
import { activeEvent, bulletin } from './regional-events.js';
import { roadRoute } from './journey.js';
import { weatherOf } from './weather.js';
import { atPlace, pending, questNode } from './quest-progress.js';

export const commissionRule='委托须经玩家明确接取才写入 quests，听闻线索不算接取。依人物身份、所求、好感、宗门关系和当前境界拟定缘由与难度。优先从可行线索取材，保留 type、target、count；resolve 表示在指定地点平息本旬事件。npc 仅填需要当面交付的真实姓名。专属报酬只放在 rewards.gift，格式 {"kind":"artifact|jade|pill","name":"独有物名","desc":"来历","skillName":"仅玉简填写"}，不可另写入物品、技能或数值增量。续写时承接最近回音，勿复发奖励或重复改好感。';

const level=s=>1+Math.min(8,s.player.realm||0);
const alive=n=>n && !n.dead && n.status!=='dead';
const goal=(type,target,text,count=1)=>({type,target,text,count});
const known=(s,name)=>{
  const node=questNode(s,name);
  if(!node || node.discovered===false || node.status==='ruined') return null;
  if(name!==node.name && name!==node.id && !node.places?.some(p=>p.discovered!==false && (p.name===name || node.name+' · '+p.name===name))) return null;
  return node;
};
function route(s,name){
  const node=known(s,name);
  return node && roadRoute(s.map,node,weatherOf(s));
}

export function questLeads(s){
  if(!s?.map?.nodes || !s.player || !s.time || !currentMapNode(s.map)) return [];
  const here=currentMapNode(s.map);
  const places=s.map.nodes.filter(n=>n.discovered!==false && n.status!=='ruined');
  const leads=[];
  const ally=places.find(n=>n.id===s.map.allyId);
  const nearby=(s.npcs||[]).filter(n=>alive(n) && (n.companion || atPlace(s,n.location)) && npcAffinity(n)>-20)
    .sort((a,b)=>npcAffinity(b)-npcAffinity(a));
  const herbSite=places.find(n=>['wilds','secret','market'].includes(n.type) && route(s,n.name));
  const scout=places.find(n=>n.id!==here.id && !n.exploration?.scanned && n.danger<=level(s)+1 && route(s,n.name));
  const patron=nearby.find(n=>!s.quests?.some(q=>pending(q)&&q.npc===n.name));
  if(patron){
    const motive=[patron.role,patron.life?.goal,patron.note].filter(Boolean).join(' · ').slice(0,54);
    const herbs=herbSite && (!scout || /医|丹|药|伤/.test(motive));
    const count=level(s)+(npcAffinity(patron)>=40?2:1);
    if(herbs || scout) leads.push({title:patron.name+' · '+(herbs?'求药':'探路'),
      reason:[patron.relationship||'相识',motive].filter(Boolean).join(' · '),
      npc:patron.name,kind:'side',objectives:[herbs?goal('deliver','凝露草','交付凝露草',count):goal('explore',scout.name,'探查'+scout.name)]});
  }
  // 仅追查真实发生过、地点可达的近期冲突，不凭空设定敌对势力。
  const dispute=[...(s.worldPulse||[])].reverse().find(p=>p.kind==='conflict' && s.turn-p.turn<=6 &&
    p.location && !atPlace(s,p.location) && route(s,p.location) && !known(s,p.location)?.exploration?.scanned);
  if(dispute){
    const sponsor=ally?.name || s.player.sect?.name;
    leads.push({title:(sponsor || '坊间')+' · 查访争端',reason:dispute.text,
      kind:'event',faction:sponsor,objectives:[goal('explore',dispute.location,'查访'+dispute.location+'的争端')]});
  }
  for(const {node,event} of bulletin(s)){
    if(!event.action || node.danger>level(s)+2) continue;
    const trip=route(s,node.name);
    if(!trip || trip.days>=event.remaining) continue;
    if(event.kind==='shortage' && !herbSite && !s.inventory?.some(i=>i.id==='spirit_herb'&&i.qty>=3)) continue;
    leads.push({title:node.name+' · '+event.title,reason:event.effect+'，余'+event.remaining+'日',
      kind:'event',days:event.remaining,objectives:[goal('resolve',node.name,'平息'+node.name+event.title)]});
    break;
  }
  if(scout) leads.push({title:(ally?.name||'行脚散修')+' · 勘察山道',
    reason:'前往'+scout.name+'施展神识，查明沿途动静',kind:'side',faction:ally?.name,
    objectives:[goal('explore',scout.name,'探查'+scout.name)]});
  if(herbSite) leads.push({title:'丹房 · 寻材',reason:'可从'+herbSite.name+'取得药材',kind:'side',
    destination:here.name,objectives:[goal('deliver','凝露草','送回凝露草',2+level(s))]});
  if(!leads.length && !here.exploration?.scanned){
    leads.push({title:here.name+' · 察灵',reason:'就地以神识查探灵脉与出入山道，无需涉险远行',
      kind:'side',objectives:[goal('explore',here.name,'探查'+here.name)]});
  }
  const seen=new Set();
  return leads.filter(lead=>{
    const {type,target}=lead.objectives[0];
    const key=type+'|'+target;
    if(seen.has(key) || prepareCommission(s,{...lead,title:''}).reason) return false;
    seen.add(key);
    return true;
  }).slice(0,3);
}

export function commissionContext(s){
  const leads=questLeads(s).map(l=>{
    const o=l.objectives[0];
    return l.title+'（'+l.reason+'）'+o.type+' '+o.target+'×'+o.count+
      (l.npc?' 交给'+l.npc:'')+(l.destination?' 送至'+l.destination:'')+(l.faction?' 相关势力'+l.faction:'');
  });
  const feedback=(s.quests||[]).filter(q=>q.feedback).sort((a,b)=>b.completedTurn-a.completedTurn)
    .slice(0,3).map(q=>q.title+'：'+q.feedback);
  const world=s.map && frontText(s);
  return [world && '九州榜：'+world+' 善恶倾向 '+(s.chronicles?.path||0)+'。榜上任务由玩家操作结算，不可代选分支。',leads.length?'可行线索（尚未接取）：'+leads.join('；'):'',
    feedback.length?'已结委托回音：'+feedback.join('；'):''].filter(Boolean).join('\n');
}

// 对新委托校验当前可验证的来源。纯叙事目标仍由剧情推进。
export function prepareCommission(s,raw){
  const existing=s.quests?.find(q=>raw.id?q.id===raw.id:q.title===raw.title);
  if(existing) return {quest:raw};
  const fail=reason=>({reason:'未接取「'+raw.title+'」：'+reason});
  const q={...raw,objectives:(raw.objectives||[]).map(o=>typeof o==='string'?{text:o}:{...o})};
  const typed=q.objectives.filter(o=>o.type);
  if(!typed.length && !q.npc && !q.destination && !q.rewards?.gift) return {quest:raw};
  if(q.rewards?.gift && [...Object.values(ITEMS),...Object.values(s.customItems||{})].some(i=>i.name===q.rewards.gift.name)) return fail('谢礼与已有物品同名');
  if(q.rewards?.gift && !typed.length) return fail('专属报酬需有可验证的目标');
  const rank=level(s);
  const npc=q.npc && s.npcs?.find(n=>n.name===q.npc);
  if(q.npc && !alive(npc)) return fail('未找到委托人');
  const destination=npc?.companion?'':npc?.location||q.destination;
  if((q.npc && !npc.companion && !destination) || (destination && !route(s,destination))) return fail('交付地点尚不可达');
  const places=s.map.nodes.filter(n=>n.discovered!==false && n.status!=='ruined');
  const reachable=types=>places.some(n=>types.includes(n.type)&&route(s,n.name));
  const ids=[...Object.keys(ITEMS),...Object.keys(s.customItems||{})];
  const sources=(id,count=1)=>s.inventory?.some(i=>i.id===id && i.qty>=count) || (['spirit_herb','beast_core'].includes(id)&&reachable(['wilds','secret'])) ||
    (MARKET_STOCK.some(i=>i.id===id)&&reachable(['market'])) ||
    (['map_jade','treasure_chart'].includes(id)&&reachable(['town','market']));
  let days=destination?route(s,destination).days:0;
  for(const o of typed){
    if(s.quests?.some(task=>pending(task)&&[...(task.objectives||[]),...(task.arc?.steps||[])].some(t=>t.type===o.type&&t.target===o.target))) return fail('已有相同目标在进行');
    if(['visit','explore','resolve'].includes(o.type)){
      const trip=route(s,o.target);
      const node=known(s,o.target);
      if(!trip || (o.type==='resolve' && ![node.id,node.name].includes(o.target))) return fail('目标道路尚未探明');
      days=Math.max(days,trip.days);
      if(o.type==='resolve'){
        const event=activeEvent(s,node);
        if(!event?.action || event.remaining<=trip.days) return fail('事件已结束或无法及时赶到');
        if(event.kind==='shortage' && !sources('spirit_herb',3)) return fail('药荒所需凝露草无从取得');
        q.days=Math.min(q.days||event.remaining,event.remaining);
        q.eventKey=event.key;
      }
    } else if(['deliver','collect','craft'].includes(o.type)){
      const id=ids.find(id=>id===o.target||getItemDef(s,id)?.name===o.target);
      const recipe=CRAFT_RECIPES.find(r=>r.fixed?.id===id && id);
      const craftable=recipe && recipe.inputs.every(i=>sources(i.id,i.qty*o.count));
      if(!id || !(o.type==='craft'?craftable:sources(id,o.count)||craftable)) return fail('没有可核实的材料或配方：'+o.target);
      if(o.count>rank*10+5) return fail('数量超出当前境界所宜');
    } else if(o.type==='realm'){
      const index=REALMS.findIndex(r=>r.name===o.target.replace(/期$/,''));
      if(index<0 || index>s.player.realm+1) return fail('境界目标不合当前修为');
    } else if(o.type==='learn'){
      if(!s.player.skills.includes(o.target) && !ids.some(id=>(getItemDef(s,id)?.skill?.name===o.target || getItemDef(s,id)?.skill===o.target) && sources(id))) return fail('未找到可研习的功法');
    } else if(o.type==='kill'){
      if(o.count>rank+2) return fail('讨伐数量超出当前境界所宜');
      const hunts=places.filter(n=>{
        if(n.exploration?.cleared || n.danger>rank+2) return false;
        const {beast,tracks}=terrain(s,n);
        const name=beast || tracks[0]?.name;
        return name && (o.target==='妖兽' || o.target===name) && route(s,n.name);
      });
      if(hunts.length<o.count && !(o.count===1 && (s.npcs?.some(n=>alive(n)&&n.name===o.target && route(s,n.location)) || s.pendingEncounter?.name===o.target))) return fail('没有足够的可确认讨伐对象');
    }
  }
  if(q.days && days>=q.days) return fail('时限短于行程');
  if(q.rewards){
    q.rewards={...q.rewards};
    for(const [key,max] of Object.entries({stones:60,exp:150,reputation:5,contribution:30})){
      if(q.rewards[key]) q.rewards[key]=Math.min(q.rewards[key],max*rank);
    }
  }
  return {quest:q};
}

