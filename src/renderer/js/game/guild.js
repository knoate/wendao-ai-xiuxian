import { questDay } from './quest-progress.js';
import { living } from './npc-destiny.js';
import { npcAffinity, normalizeAffinity, relationForAffinity } from './npcs.js';
import { addItem, removeItem, countItem, addLog, touch } from './state.js';
import { getItemDef } from './stats.js';
import { addProficiency, artInfo } from './proficiency.js';

export const schools={
  alchemy:['炼丹','丹霞谷','回元丹经','沈药师'],
  forge:['炼器','铸星台','九锻真解','陆铁衣'],
  talisman:['画符','云篆阁','太虚符旨','闻墨']
};
const requests={
  alchemy:[['craft_heal','疗伤丹',42],['craft_qi','聚气丹',70]],
  forge:[['craft_weapon','兵器',145],['craft_armor','护甲',130]],
  talisman:[['craft_flame_scroll','赤焰符',64],['craft_ward_scroll','金刚符',64]]
};
const values={low:0,common:1,fine:2,superior:3,exquisite:4,veins:5,cloud:6};
const period=s=>Math.floor((questDay(s)-1)/10);
const month=s=>Math.floor(period(s)/3);
export const guild=s=>s.player.guild??={orders:{},done:{},service:{},legacy:{},stock:{},shelf:[],entries:{},news:[],income:0};
function news(s,text){
  const g=guild(s);
  g.news=[text,...g.news].slice(0,6);
  addLog(s,'item',text);
}
const fail=message=>({ok:false,message});
function success(s,message){
  news(s,message);
  touch(s);
  return {ok:true,message};
}

export function offer(s,art){
  const g=guild(s),p=period(s);
  if (g.orders[art]) return g.orders[art];
  if (g.done[art]>=p) return null;
  const index=Object.keys(schools).indexOf(art);
  const [recipe,name,pay]=requests[art][p%2];
  const friends=(s.npcs||[]).filter(n=>living(n)&&npcAffinity(n)>=0);
  const npc=friends.length ? friends[(p+index)%friends.length] : null;
  return {art,recipe,name,pay,npc:npc?.name||schools[art][3],known:!!npc,period:p,deadline:10*(p+1)+1};
}

// 只记录亲制的成品，最多登记实际持有数量。普通消耗同步缩减可用库存。
export function recordWorks(s,recipe,items){
  const g=guild(s),art=recipe.kind;
  for(const item of items){
    const grade=values[item.quality]??1;
    const entry={art,recipe:recipe.id,id:item.id,name:item.name,grade,month:month(s)};
    const best=g.entries[art];
    if (!best || best.month!==entry.month || best.grade<grade) g.entries[art]=entry;
    if (recipe.slot==='natal') continue;
    const old=g.stock[item.id];
    const price=Math.max(1,Math.round((recipe.stones+(art==='forge'?72:28))*(1+grade*.13)/item.qty));
    const qty=Math.min(countItem(s,item.id),(old?.qty||0)+item.qty);
    g.stock[item.id]={...entry,qty,price:old?Math.min(old.price,price):price};
    const order=g.orders[art];
    if (order?.recipe===recipe.id && questDay(s)<order.deadline) {
      order.ready=true;
      g.stock[item.id].commission=order.period;
    }
  }
  g.last=schools[art][0]+'制成'+items[0].name+'等共'+items.reduce((n,i)=>n+i.qty,0)+'件';
}
export function reduceWorks(s,id,remaining){
  const stock=s.player.guild?.stock;
  if (!stock?.[id]) return;
  if (!remaining) delete stock[id];
  else stock[id].qty=Math.min(remaining,stock[id].qty);
}
export function works(s){
  return Object.values(guild(s).stock).filter(w=>w.qty>0 && countItem(s,w.id)>0 && getItemDef(s,w.id));
}
export function deliverables(s,o){
  return works(s).filter(w=>o.ready && w.recipe===o.recipe && w.commission===o.period);
}
export function commission(s,art,action,id){
  if (!Object.hasOwn(schools,art)) return fail('门类不明。');
  const g=guild(s),o=offer(s,art);
  if (!o || questDay(s)>=o.deadline) return fail('本旬委托已结束。');
  if (action==='accept' && !g.orders[art]){
    g.orders[art]=o;
    return success(s,'接下'+o.npc+'的委托，本旬内新制'+o.name+'一件。');
  }
  if (!g.orders[art]) return fail('尚未接单。');
  if (action==='cancel'){
    delete g.orders[art];
    g.done[art]=period(s);
    return success(s,'辞去'+o.npc+'的委托，下旬再会。');
  }
  const w=deliverables(s,o).find(w=>w.id===id);
  const npc=o.known && s.npcs.find(n=>n.name===o.npc && living(n));
  if (o.known && !npc) return fail('委托人已不在，可辞去委托。');
  if (action!=='deliver'|| !o.ready || !w || !removeItem(s,id,1,'百艺交付',o.npc)) return fail('请先按约制作并选中一件成品。');
  delete g.orders[art];
  g.done[art]=period(s);
  g.service[art]=(g.service[art]||0)+1;
  s.player.stones+=o.pay;
  addProficiency(s,art,5);
  let response='';
  if (npc){
    const before=npcAffinity(npc);
    npc.affinity=normalizeAffinity(before+3);
    npc.relationship=relationForAffinity(npc.affinity,npc.relationship);
    npc.updatedTurn=s.turn;
    response='，好感 +'+(npc.affinity-before);
  }
  return success(s,o.npc+'收下'+w.name+'，支付 '+o.pay+' 灵石，熟练度 +5'+response+'。');
}

export function inheritance(s,art){
  const g=guild(s),level=g.legacy[art]||0;
  return {level,need:[10,30,70][level],jobs:[1,2,4][level],done:g.service[art]||0,exp:s.player.proficiency?.[art]||0};
}
export function inherit(s,art){
  if (!Object.hasOwn(schools,art)) return fail('门类不明。');
  const {level,exp,need,jobs,done}=inheritance(s,art);
  if(level>=3||exp<need||done<jobs) return fail('尚未达到传承条件。');
  guild(s).legacy[art]=level+1;
  return success(s,schools[art][1]+'传下《'+schools[art][2]+'》第 '+(level+1)+' 卷。');
}

export function contest(s,art){
  const g=guild(s),entry=g.entries[art],m=month(s);
  if (!Object.hasOwn(schools,art)||entry?.month!==m || g.contest?.month>=m) return null;
  const skill=artInfo(s.player.proficiency?.[art]).levelIndex;
  const score=35+entry.grade*9+skill*6+(g.legacy[art]||0)*3;
  const rivals=Object.values(schools).map((a,i)=>({name:a[3],score:45+((m*7+i*11)%34)}));
  const rank=1+rivals.filter(r=>r.score>score).length;
  return {...entry,score,rank,rivals,prize:[0,180,110,70,30][rank]};
}
export function compete(s,art){
  const result=contest(s,art);
  if (!result) return fail('本月已参赛，或尚无本月作品。');
  guild(s).contest=result;
  s.player.stones+=result.prize;
  s.player.reputation=(s.player.reputation||0)+5-result.rank;
  addProficiency(s,art,8);
  return success(s,'百艺大会以「'+result.name+'」获第 '+result.rank+' 名，灵石 +'+result.prize+'，声望 +'+(5-result.rank)+'，熟练度 +8。');
}

export const prices=[[1,1],[3,1.3],[7,1.6]];
export function quote(work,tier){
  const [days,factor]=prices[tier];
  return {days,price:Math.round(work.price*factor)};
}
export function listWork(s,id,tier){
  const g=guild(s),w=works(s).find(w=>w.id===id);
  if (!w || !Number.isInteger(tier)||!prices[tier] || g.shelf.length>=3) return fail('货架已满或作品不可用。');
  const {days,price}=quote(w,tier);
  if (!removeItem(s,id,1,'寄售')) return fail('库存不足。');
  g.shelf.push({...w,qty:1,price,base:w.price,due:questDay(s)+days});
  return success(s,'寄售'+w.name+'，'+days+' 日后收款 '+price+' 灵石。');
}
export function recall(s,index){
  const g=guild(s);
  if (!Number.isInteger(index)||!g.shelf[index]) return fail('货架已空。');
  const [w]=g.shelf.splice(index,1);
  addItem(s,w.id,1,'撤回寄售');
  const current=g.stock[w.id];
  g.stock[w.id]={...(current||w),price:Math.min(current?.price??w.base,w.base),qty:(current?.qty||0)+1};
  return success(s,'已取回'+w.name+'。');
}
export function guildDay(s,events){
  const g=s.player.guild;
  if (!g) return;
  const day=questDay(s);
  for(const [art,o] of Object.entries(g.orders)){
    if(day<o.deadline) continue;
    delete g.orders[art];
    const text=o.npc+'的'+o.name+'委托已到期。';
    events.push(text);news(s,text);
  }
  g.shelf=g.shelf.filter(w=>{
    if(day<w.due) return true;
    s.player.stones+=w.price;
    g.income+=w.price;
    const text='百艺铺售出'+w.name+'，到账 '+w.price+' 灵石。';
    events.push(text);news(s,text);
    return false;
  });
}
export function guildContext(s){
  const g=s.player.guild;
  if (!g) return '';
  const notes=[g.last,...Object.values(g.orders).map(o=>o.npc+'委托'+o.name+'，剩'+(o.deadline-questDay(s))+'日'),
    ...Object.entries(g.legacy).map(([a,n])=>schools[a][2]+'第'+n+'卷'),
    ...g.shelf.map(w=>'寄售中：'+w.name),...g.news.slice(0,3)].filter(Boolean);
  return notes.length?'百艺问道：'+notes.join('；')+'。可描写委托人回应与同行评价，交付、收入、声望和传承由系统结算，勿重复发放。':'';
}
