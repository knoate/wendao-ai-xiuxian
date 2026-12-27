import {stoneText} from '../game/mythic.js';
import { el } from '../util/dom.js';
import { letter, options } from '../game/causality.js';
import { questDay } from '../game/quest-progress.js';

function date(day) {
  return '第'+(Math.floor((day-1)/360)+1)+'年'+(Math.floor((day-1)/30)%12+1)+'月'+((day-1)%30+1)+'日';
}

export function ledger(state, onAnswer) {
  const rows=state.threads || [];
  const day=questDay(state);
  const body=el('div',{class:'karma-ledger'});
  const list=el('div',{class:'karma-list'});
  const tabs=el('div',{class:'karma-tabs'});
  const pages=[
    ['待抉择',rows.filter(r=>r.status==='ready'),'尚无需要回复的消息。'],
    ['未了',rows.filter(r=>['waiting','relay'].includes(r.status)),'赠礼、结仇、对故人手下留情或索赔，以及任务中的善恶抉择，都会留下因果。'],
    ['已了',rows.filter(r=>r.status==='done'),'尚无已了结的因果。']
  ];
  function show(i) {
    const [,items,empty]=pages[i];
    Array.from(tabs.children).forEach((btn,j)=>btn.setAttribute('aria-pressed',String(i===j)));
    list.replaceChildren();
    if (!items.length) list.append(el('p',{class:'muted'},empty));
    const ordered=[...items].sort((a,b)=>i===2 ? b.ended-a.ended : a.due-b.due);
    for (const r of ordered) {
      const status=r.status==='done' ? date(r.ended)+' 了结' : r.status==='ready' ? '已有回音'
        : (r.status==='relay'?'善意已传出':'静候回音')+' · 约余 '+Math.max(0,r.due-day)+' 日';
      const card=el('article',{},
        el('small',{},date(r.start)+' 起 · '+status),
        el('h4',{},r.cause),
        r.result ? el('p',{},r.result) : null,
        letter(r) ? el('p',{},letter(r)) : null);
      options(r).forEach((c,index)=>{
        const poor=c.cost>state.player.stones;
        card.append(el('button',{class:'ghost',disabled:poor,onclick:()=>onAnswer(r.id,index,r.cause+'：'+c.label+'（'+c.effects+'）')},
          el('span',{},c.label),el('small',{},c.effects+(poor?' · 灵石不足':''))));
      });
      list.append(card);
    }
  }
  pages.forEach(([title,items],i)=>tabs.append(el('button',{
    class:'ghost',onclick:()=>show(i)
  },title+' '+items.length)));
  body.append(el('div',{class:'karma-heading'},el('strong',{},'因果轮转'),
    el('span',{},'灵石 '+stoneText(state.player)+' · 声望 '+state.player.reputation+' · 心魔 '+state.player.heartDemon)),
    tabs,list,el('small',{},'随游戏时间推进。回信后另一选择关闭，数值以实际上下限为准。'));
  const first = pages.findIndex(([,items])=>items.length);
  show(first < 0 ? 1 : first);
  return body;
}
