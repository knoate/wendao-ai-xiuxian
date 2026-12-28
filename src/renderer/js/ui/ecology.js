import {el} from '../util/dom.js';
import {ensureEcology,leader,label,wildRank,inTide} from '../game/ecology.js';
import {questDay} from '../game/quest-progress.js';

export function ecologyPanel(s,handlers){
  const packs=ensureEcology(s);
  const today=questDay(s);
  const host=el('section',{class:'eco'});
  const here=p=>p.at===s.map.currentId;
  const place=id=>s.map.nodes.find(n=>n.id===id)?.name;
  const tides=packs.filter(p=>inTide(s,p)).length;
  host.append(el('header',{},el('strong',{},'山海生态'),el('small',{},packs.length+' 处巢穴 · '+(tides?tides+' 场兽潮':'四野平静'))));
  const remote=el('details',{},el('summary',{},'异地兽群 · '+packs.filter(p=>!here(p)).length));
  for(const p of packs.sort((a,b)=>Number(inTide(s,b))-Number(inTide(s,a)))){
    const chief=leader(p);
    const box=el('article',{},
      el('small',{},place(p.at)+' · '+p.terrain+' · 灵气 '+p.qi+'/9'),
      el('h4',{},p.species+'群 · '+p.members.length+' 头'),
      el('div',{},'巢穴 · '+place(p.home)+'的'+p.lair),
      el('div',{},'食物 '+p.food+'/100'+(p.hunt?' · '+p.hunt:'')));
    if(inTide(s,p)) box.append(el('b',{},'兽潮余 '+(p.tide-today)+' 日 · 击退首领可平息'));
    for(const m of [chief,...p.members.filter(x=>x!==chief)].filter(Boolean)){
      if(!here(p) && m!==chief) continue;
      const rest=m.rest-today;
      box.append(el('div',{class:'eco-row'},el('span',{},(m===chief?'首领 · ':'')+label(p,m),el('small',{},wildRank(m)+' · 气血 '+Math.ceil(m.health*100)+'%')),
        rest>0?el('small',{},'隐匿 '+rest+' 日'):here(p)?el('button',{class:'ghost small',onclick:()=>handlers.onTrackWild?.(m.id)},'追踪'):null));
    }
    (here(p)?host:remote).append(box);
  }
  if(!packs.some(here)) host.append(el('div',{},'此地没有兽群，可前往已探明的山野寻踪。'));
  if(packs.some(p=>!here(p))) host.append(remote);
  return host;
}

export function ecologyNews(s){
  const list=s.ecology?.news||[];
  return el('details',{class:'field-guide'},el('summary',{},'山海兽踪 · '+list.length+' 条'),
    ...list.slice().reverse().map(e=>el('article',{},el('small',{},'历日第 '+e.day+' 日'),e.text)));
}
