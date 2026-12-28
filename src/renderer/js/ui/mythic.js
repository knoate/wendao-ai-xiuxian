import {dispatching} from '../game/system-orders.js';
import {el} from '../util/dom.js';
import {openModal} from './modal.js';
import {cast,fateDetails,aptitude} from '../game/ensemble.js';
import {ITEMS,getItemDef,itemStatText,findTrait} from '../game/stats.js';
import {creationCost,creationItems,seenSwords,ingredients,systemQuest} from '../game/mythic-actions.js';

function inspect(s){
  const rows=el('div',{class:'souls'});
  const search=el('input',{type:'search',placeholder:'搜索人物或物品',class:'input','aria-label':'搜索人物或物品'});
  const people=[...new Set([...s.npcs,...cast(s)])];
  const items=Object.values({...ITEMS,...s.customItems});
  function show(){
    const match=n=>n.name.includes(search.value.trim());
    const entry=(name,...lines)=>el('details',{},el('summary',{},el('strong',{},name)),
      el('div',{class:'souls-detail'},...lines.filter(Boolean).map(text=>el('p',{},text))));
    rows.replaceChildren(...people.filter(match).map(n=>entry(n.name,
      [n.identity,n.gender,n.age&&n.age+' 岁',n.realm,n.location,n.faction,n.dead?'已故':''].filter(Boolean).join(' · '),
      n.way&&[aptitude(n),...fateDetails(n).slice(0,2)].join(' · '),
      (n.traits||[]).map(id=>findTrait(id)?.name).filter(Boolean).join('、'),
      n.personality,n.life?.goal,n.note,n.skills?.map(k=>k.name).join('、'))),
      ...items.filter(match).map(d=>entry(d.name,d.desc,itemStatText(d),d.value?'价值 '+d.value+' 灵石':'')));
    if(!rows.children.length) rows.append('未找到相符的记录。');
  }
  search.addEventListener('input',show);
  show();
  openModal({title:'洞察万象',body:el('div',{class:'form'},search,rows),width:'620px'});
}

export function miracleControls(s,id,run){
  const m=s.player.miracles||{};
  const body=el('div',{class:'miracle-controls'});
  const button=(label,fn,disabled=false)=>el('button',{type:'button',class:'ghost small',onclick:fn,disabled},label);
  const select=(title,entries)=>el('select',{'aria-label':title},...entries.map(([value,name])=>el('option',{value},name)));
  const act=(a,b)=>run(id,a,b);
  if(id==='world_trade') body.append(button('打开万界商铺',()=>act()));
  else if(id==='void_walker'){
    const sites=s.map.nodes.filter(n=>n.id!==s.map.currentId);
    if(!sites.length) return null;
    const place=select('挪移落点',sites.map(n=>[n.id,n.name+(n.discovered===false?' · 未探明':'')]));
    body.append(place,button('挪移 · 耗 18 灵力',()=>act(place.value),s.player.spirit<18));
  }
  else if(id==='seer'||id==='nano_core'){
    body.append(button('洞察人物与物品',()=>inspect(s)));
    if(id==='nano_core') body.append(button(m.assault?'强攻 · 切为守御':'守御 · 切为强攻',()=>act()));
  }else if(id==='creation_blood'||id==='sword_domain'){
    const create=id==='creation_blood';
    const ids=create?creationItems:seenSwords(s);
    if(!ids.length) body.append('尚未见过剑类法宝。');
    else {
      const pick=select('选择物品',ids.map(k=>[k,getItemDef(s,k).name]));
      body.append(pick,button(create?'造化 · 耗 '+creationCost(s)+' 气血':'复制一柄',()=>act(pick.value)));
    }
  }else if(id==='all_furnace'){
    const pool=ingredients(s).map(r=>[r.name,r.name]);
    if(pool.length<2) body.append('尚需掌握两种功法或血脉。');
    else{
      const a=select('主法',pool),b=select('辅法',pool);
      b.selectedIndex=1;
      body.append(a,b,button('熔炼新术',()=>act(a.value,b.value)));
    }
  }else if(id==='quest_system'){
    const q=systemQuest(s);
    if(q){
      body.append(el('strong',{},'第 '+((m.missions||0)+1)+' 令 · '+q.title),
        el('span',{},q.reason),el('p',{},q.text),el('span',{},'奖励 · '+q.label),
        button(q.kind==='item'?'交付并领取奖励':'领取奖励',()=>act(),!q.ready));
      if(!q.ready) body.append(button('放弃本令 · 下回合可再领',()=>act('abandon')));
    }else if(m.orderTurn===s.turn) body.append('下一回合可领取新任务。');
    else if(dispatching(s)) body.append('系统正在推演任务…');
    else body.append(button('领取系统任务 · AI 派发',()=>act('dispatch')),
      button('领取本地任务 · 不调用 AI',()=>act('local')));
  }else if(id==='shadow_lord') body.append(button('影军 '+(m.shadows||0)+' 名 · '+(m.resting?'唤醒':'蛰伏'),()=>act()));
  else if(id==='rewrite_fate') body.append(m.rewritten?'改命机会已用尽':'尚有一次改命机会');
  else if(id==='soul_lord') body.append('已吞魂 '+(m.growth?.mAtk||0)+' 道');
  else if(id==='true_word'||id==='dao_copy') body.append('斗法时在法宝与战符栏施展。');
  else return null;
  return body;
}
