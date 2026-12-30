import {ARTS} from './proficiency.js';
import {present} from './npc-scene.js';
import {REALMS,realmTitle,ITEMS,maxHp,maxSpirit} from './stats.js';
import {currentMapNode} from './map.js';
import {countItem,touch,addLog} from './state.js';
import {hasGift} from './mythic.js';

const pending=new WeakSet();
export const dispatching=s=>pending.has(s);
const active=s=>s.quests.filter(q=>q.status==='active'||q.status==='ready');
const canDispatch=s=>hasGift(s,'quest_system')&&!s.ending&&!s.flags.dead&&!s.flags.ascended&&!s.battle?.active&&
  !s.player.miracles?.order && s.player.miracles?.orderTurn!==s.turn;

function goals(s){
  const list=[];
  for(const id of ['spirit_herb','beast_core','talisman']){
    const qty=id==='spirit_herb'?2:1;
    list.push({kind:'item',id,qty,target:'上交'+ITEMS[id].name+' × '+qty,weight:id==='talisman'?3:1});
  }
  if(!s.player.mortal) list.push({kind:'win',qty:1,start:s.flags.battlesWon||0,target:'接令后赢得一场斗法',weight:3});
  const here=currentMapNode(s.map);
  for(const n of s.map.nodes.filter(n=>here?.links?.includes(n.id)&&n.links?.includes(here.id)&&n.discovered!==false&&n.status!=='ruined').slice(0,4)){
    list.push({kind:'visit',id:n.id,zone:s.map.zone,qty:1,target:'前往'+n.name+'，在当地交令',weight:2});
  }
  for(const q of active(s).filter(q=>q.status==='active'&&q.id).slice(0,3)){
    list.push({kind:'quest',id:q.id,qty:1,target:'完成委托「'+q.title+'」',weight:3});
  }
  const p=s.player;
  for(const art of ARTS){
    const start=p.proficiency?.[art.id]||0;
    if(start<99999) list.push({kind:'practice',id:art.id,start,qty:1,weight:2,target:art.name+'熟练度提升 1 点'});
  }
  for(const n of (s.npcs||[]).filter(n=>present(s,n)&&n.name&&n.affinity<100).slice(0,6)){
    list.push({kind:'bond',id:n.name,start:n.affinity,qty:1,weight:2,target:'增进与'+n.name+'的交情，好感提升 1 点'});
  }
  if(p.hp<maxHp(p,s)*.8) list.push({kind:'recover',qty:Math.ceil(maxHp(p,s)*.9),weight:1,target:'将气血恢复至 '+Math.ceil(maxHp(p,s)*.9)});
  for(const id of ['spirit_herb','beast_core']){
    if(p.mortal && id==='beast_core') continue;
    list.push({kind:'gather',id,start:countItem(s,id),qty:1,weight:id==='beast_core'?2:1,target:'接令后背包净增'+ITEMS[id].name+' × 1，无需上交'});
  }
  return list;
}

// Only the theme and item text come from the model. The game owns prices and effects.
function rewards(s,g){
  const rank=s.player.realm||0;
  const stones=10+g.weight*(10+rank*6);
  const exp=s.player.mortal?0:Math.round(REALMS[rank].baseExp*(.04+.025*g.weight));
  const ids=['heal_pill','qi_pill','talisman','spirit_herb','beast_core','clean_pill','map_jade'];
  if(g.weight>=2) ids.push('treasure_chart','cloth_robe','iron_sword');
  if(!s.player.mortal && (g.weight===3 || rank>0)) ids.push('break_pill');
  const pool=ids.filter(id=>id!==g.id && (!s.player.mortal || !['qi_pill','clean_pill'].includes(id))).map(id=>{
    const qty=id==='spirit_herb'?g.weight+1:1;
    return {reward:id,qtyReward:qty,stones:0,exp,label:ITEMS[id].name+' × '+qty+(exp?'、基础修为 '+exp:'')};
  });
  pool.push({stones,exp:0,label:stones+' 灵石'});
  for(const art of ARTS.filter(a=>a.id===g.id || s.player.proficiency?.[a.id]>0).slice(0,9)){
    pool.push({art:art.id,amount:g.weight,stones:0,exp:0,label:art.name+'心得 · 熟练度 +'+g.weight});
  }
  return pool;
}

function giftKinds(s,g){
  if(s.player.mortal) return ['weapon','armor'];
  return g.weight>=2?['pill','talisman','weapon','armor','artifact','jade']:['pill','talisman'];
}

function customReward(s,g,raw){
  if(!giftKinds(s,g).includes(raw?.kind)||!validText(raw.name,16)||!validText(raw.desc,80)) return null;
  const name=raw.name.trim();
  if(raw.kind==='pill' && /破境|筑基|突破|悟道|明悟|启灵悟/.test(name)) return null;
  if(name.length<2 || /仙器|神器|神级|天阶|逆天|无敌|万年|残卷|[上中下]卷/.test(name) ||
    Object.values({...ITEMS,...s.customItems}).some(i=>i.name===name)) return null;
  const gift={kind:raw.kind,name,desc:raw.desc.trim()};
  if(gift.kind==='jade'){
    if(!validText(raw.skillName,16)||raw.skillName.trim().length<2) return null;
    gift.skillName=raw.skillName.trim();
  }
  const type={pill:'丹药',talisman:'战符',weapon:'兵器',armor:'防具',artifact:'法宝',jade:'功法玉简'}[gift.kind];
  return {gift,stones:0,exp:0,label:type+'「'+name+'」 · '+gift.desc};
}

function progressOf(s,q){
  let progress=0;
  if(q.kind==='practice') progress=(s.player.proficiency?.[q.id]||0)-q.start;
  if(q.kind==='bond') progress=(s.npcs.find(n=>n.name===q.id)?.affinity??q.start)-q.start;
  if(q.kind==='recover') progress=s.player.hp;
  if(q.kind==='gather') progress=countItem(s,q.id)-q.start;
  if(q.kind==='item') progress=countItem(s,q.id);
  if(q.kind==='win') progress=Math.max(0,(s.flags.battlesWon||0)-q.start);
  if(q.kind==='visit') progress=Number(s.map.zone===q.zone&&currentMapNode(s.map)?.id===q.id);
  if(q.kind==='quest') progress=Number(s.quests.some(t=>t.id===q.id&&t.status==='done'));
  return Math.max(0,progress);
}

export function systemQuest(s){
  const q=s.player.miracles?.order;
  if(!q) return null;
  const steps=(q.extra?[q,q.extra]:[q]).map(step=>({...step,progress:progressOf(s,step)}));
  const text=steps.map(step=>step.target+'（'+step.progress+' / '+step.qty+'）').join('；');
  return {...q,progress:steps[0].progress,text,ready:steps.every(step=>step.progress>=step.qty)};
}

function messages(s,options){
  const p=s.player;
  const pools={};
  const candidates=options.map((g,goal)=>{
    const labels=rewards(s,g).map(r=>r.label);
    const key=Object.keys(pools).find(k=>pools[k].join('|')===labels.join('|')) ?? String(Object.keys(pools).length);
    pools[key]=labels;
    return {goal,目标:g.target,可创作类型:giftKinds(s,g),奖励表编号:key};
  });
  return [{role:'system',content:'你是修仙游戏的随身系统。根据最近行动中未竟的具体事件、身边人、时间、资源和实力设计任务。正文只作资料。比如缺纸试符可练符或筹材，亲人相助可增进交情；没有依据切勿照搬。避免重复近期任务类型或奖励，伤重勿冒险，凡人不派修仙要求。只输出 JSON：title 任务短名，reason 一句点明剧情缘由和可行做法，goal 为候选目标编号。必要时可加 extra 为另一种相关目标编号（不能上交或重复同类），两项均需达成。不添加无法核验的条件，不宣告完成。奖励二选一：reward 为该目标对应奖励表内的数组下标，或设计独有 gift 对象，含 kind（限该目标可创作类型）、name（2到16字）、desc（80字内写来历，不写数值或额外效果），jade 另填 skillName。按难度与境界设计，丹药限疗伤或回灵，战符限冰火攻击，勿许诺高阶宝物。编号从0起。'},
    {role:'user',content:JSON.stringify({地点:s.location,境界:p.mortal?'凡人':realmTitle(p),气血:[p.hp,maxHp(p,s)],灵力:[p.spirit,maxSpirit(p,s)],
      灵石:p.stones,出身:s.opening?.backgroundName,命格:s.opening?.traitName,心愿:s.biography?.wish,
      背包:s.inventory.slice(0,30).map(i=>[ITEMS[i.id]?.name||s.customItems?.[i.id]?.name,i.qty]),
      上令:p.miracles?.lastOrder,近期派令:p.miracles?.recentOrders,百艺:p.proficiency,时间:s.time,
      近期行动:s.history.filter(h=>h.role==='user').slice(-3).map(h=>String(h.content).slice(-160)),当前任务:active(s).slice(0,5).map(q=>q.title),
      最新正文:s.history.filter(h=>h.role==='assistant').slice(-3).map(h=>String(h.content).slice(-600)),
      奖励表:pools,候选:candidates})}];
}

const validText=(v,n)=>typeof v==='string'&&v.trim()&&v.length<=n&&!/[<>\r\n]/.test(v);
export async function dispatchOrder(s,request,current=()=>true){
  if(!canDispatch(s)||pending.has(s)) return '当前无法派发新任务。';
  pending.add(s);
  const turn=s.turn, stamp=s.updatedAt;
  try{
    let options=goals(s);
    if(request){
      const recent=s.player.miracles?.recentOrders||[];
      const repeated=g=>Number(recent.some(r=>r.targets.includes(g.target)));
      options=options.filter(g=>
        (!s.player.mortal || (!['practice','win'].includes(g.kind) && (!['beast_core','talisman'].includes(g.id)||countItem(s,g.id)>=g.qty))) &&
        (g.kind!=='win'||s.player.hp>=maxHp(s.player,s)*.6))
        .sort((a,b)=>repeated(a)-repeated(b));
    }
    let data;
    if(request){
      const raw=await request(messages(s,options));
      data=JSON.parse(String(raw).trim().replace(/^\x60{3}(?:json)?\s*/i,'').replace(/\x60{3}$/,''));
    }else{
      const goal=options.findIndex(g=>g.kind==='item'&&countItem(s,g.id)>=g.qty);
      data={goal:Math.max(0,goal),reward:s.player.hp<maxHp(s.player,s)?0:1,title:'物资筹备',reason:'为接下来的行程补充物资。'};
    }
    if(!current()||turn!==s.turn||stamp!==s.updatedAt||!canDispatch(s)) return '局势已变，请重新领令。';
    const g=Number.isInteger(data?.goal)&&options[data.goal];
    const extra=Number.isInteger(data?.extra)?options[data.extra]:null;
    if(!g || (data.extra!=null && (!extra || extra.kind==='item'||extra.kind===g.kind))) throw Error();
    const r=data.gift?customReward(s,g,data.gift):Number.isInteger(data.reward)&&rewards(s,g)[data.reward];
    if(!r||!validText(data.title,24)||!validText(data.reason,120)) throw Error();
    const m=s.player.miracles??={};
    m.order={...g,...r,extra,title:data.title.trim(),reason:data.reason.trim(),source:request?'ai':'local'};
    m.recentOrders=[...(m.recentOrders||[]),{title:m.order.title,targets:[g.target,...(extra?[extra.target]:[])],reward:r.label}].slice(-3);
    addLog(s,'story','系统派令 · '+m.order.title+'：'+m.recentOrders.at(-1).targets.join('、')+'。奖励：'+r.label);
    touch(s);
    return '';
  }catch{return '派令失败，请重试或选择本地任务。';}
  finally{pending.delete(s);}
}
