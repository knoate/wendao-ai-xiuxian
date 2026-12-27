import {stoneText} from '../game/mythic.js';
import { worldOriginText } from '../game/birth-world.js';
import { el } from '../util/dom.js';
import { forecast, dateOf } from '../game/tempest.js';

export function tempestEntry(s,open) {
  const v=forecast(s);
  if (!v) return el('span',{hidden:true});
  return el('button',{class:'tempest-entry',onclick:open},
    el('small',{},'天地风云 · '+v.phase+' · 余 '+v.remaining+' 日'),
    el('strong',{},v.tale.title+'  ›'));
}

export function tempestPanel(s,act) {
  const {r,tale,phase,age,remaining,scores,news,intel,actions,stance}=forecast(s);
  const w=s.tempest;
  const stages=['风声','争夺','余波'];
  const next=['争夺开始','胜负揭晓','新局开启'][stages.indexOf(phase)];
  const ranks=[...w.ranks].sort((a,b)=>b.power-a.power);
  const side=i=>el('div',{},
    el('strong',{},r.sides[i]),
    el('span',{},'战力 '+scores[i]+' · 宗势 '+ranks.find(x=>x.name===r.sides[i]).power));
  const blocks=[
    el('header',{},el('small',{},'第 '+(w.round+1)+' 局 · '+remaining+' 日后'+next),
      el('h3',{},tale.title)),
    el('div',{class:'tempest-stages'},...stages.map(label=>el('span',{class:label===phase?'current':''},label))),
    el('p',{},news),
    el('div',{class:'tempest-sides'},side(0),side(1)),
    el('div',{class:'tempest-track'},el('div',{style:'width:'+100*scores[0]/(scores[0]+scores[1])+'%'})),
    el('small',{},age<20?(age<10?(intel?'第 11 日援军 · '+intel+'。':'第 11 日援军抵达，双方战力各变动 −10 至 +10。')+' ':'援军已至。')+
      '第 21 日决战，双方各增 0 至 10 战力，高者胜，平局由天时决定。':
      '余泽仅限本轮领取。'+(r.claimed?'已领取 '+tale.benefit+'。':'')),
    el('div',{class:'tempest-status'},el('span',{},stance),el('span',{},'灵石 '+stoneText(s.player)))
  ];
  if(s.birthWorld){
    blocks.push(el('details',{open:w.round===0},el('summary',{},'家门与初局'),el('p',{},worldOriginText(s)),
      !s.birthWorld.result?el('small',{},'靠山得势 +5，失势 −5。驰援靠山再 +5，驰援对方 −5，救助百姓 +3。'):null));
  }
  for (const a of actions) {
    const poor=a.cost>s.player.stones;
    blocks.push(el('button',{class:'ghost',disabled:poor || a.blocked,onclick:()=>act(a)},
      el('strong',{},a.label+(a.cost?' · '+a.cost+' 灵石':'')),
      el('small',{},a.hint+(poor?' · 灵石不足':a.blocked?' · 物资不足':''))));
  }
  if (['0','1'].includes(r.choice) && age<20) {
    blocks.push(el('small',{},r.supplied?'已增援，战力额外 +8。':'第 11 至 20 日可追加 '+tale.benefit+'，战力再 +8。'));
  }
  blocks.push(el('details',{},el('summary',{},'宗门兴衰 · '+ranks.length+' 家'),
    el('small',{},'宗势影响下一次出战的实力。胜方 +8，败方 −6，上限 100。已结识的在世门人每位助战 +2，最多 +8。'),
    ...ranks.map(x=>el('div',{class:'tempest-status'},el('span',{},x.name),el('span',{},'宗势 '+x.power)))),
    el('details',{},el('summary',{},'风云旧闻 · '+w.history.length+' 则'),
      ...w.history.map(h=>el('article',{},el('strong',{},dateOf(h.day)+' · '+h.title),
        el('p',{},h.summary),el('small',{},'宗势 · '+h.change))),
      !w.history.length?el('small',{},'首场争夺尚未落幕。'):null));
  return el('section',{class:'tempest'},...blocks);
}
