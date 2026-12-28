import {lifeSummary} from '../game/autonomy.js';
import {el} from '../util/dom.js';
import {openModal} from './modal.js';
import {ranks,genius,aptitude,currentContest,fateDetails,hiddenTruth} from '../game/ensemble.js';
import {lifePlan,progressText,bondLabel} from '../game/npc-destiny.js';
import {currentMapNode} from '../game/map.js';

export function ensembleEntry(s,open){
  return el('button',{id:'ensemble-open',class:'tempest-entry',onclick:open},
    el('small',{},currentContest(s)||'四方修士 · 因缘际会'),
    el('strong',{},'众生谱  ›'));
}

export function openEnsemble(s,{onMeet,onNpc,onLocate}){
  const w=s.ensemble;
  const actors=ranks(s);
  const local=n=>n.location===currentMapNode(s.map)?.name || n.companion;
  const list=el('div',{class:'souls-list'});
  const tabs=el('div',{class:'souls-tabs'});
  const secret=el('input',{type:'checkbox',id:'souls-reveal',onchange:()=>{
    for(const update of reveals) update();
  }});
  const toggle=el('label',{},secret,' 旁观视角 · 显示隐秘（角色并不知情）');
  const root=el('div',{class:'souls'},el('header',{},
    el('strong',{},currentContest(s)||'四方行迹'),
    el('p',{},w.chronicle.at(-1)?.text||'')),tabs,toggle,list);
  const reveals=[];
  const log=row=>el('p',{class:'souls-log'},el('small',{},row.date),row.text);
  function card(n){
    const a=n.way;
    const known=s.npcs.includes(n);
    const [title,effect,clue]=fateDetails(n);
    const fate=el('p',{class:'souls-fate'});
    const update=()=>{
      fate.textContent=secret.checked||!hiddenTruth(n,s)?title+' · '+effect:'见闻 · '+clue;
    };
    update();
    reveals.push(update);
    const bonds=n.destiny?.bonds||[];
    const action=known?['查看人物志',()=>onNpc(n)]:local(n)?
      ['上前结识',()=>onMeet(n.name)]:['在舆图中查看',()=>onLocate(n.location)];
    return el('details',{},
      el('summary',{},
        el('small',{},String(actors.indexOf(n)+1).padStart(2,'0')),
        el('span',{},el('strong',{},n.name),genius(n)&&el('b',{},'天骄'),
          el('small',{},n.identity+' · '+aptitude(n)+' · '+(local(n)?'同地':n.location))),
        el('span',{},n.realm,el('small',{},known?'已相识':'未相识'))),
      el('div',{class:'souls-detail'},
        el('p',{},[n.age+' 岁',n.faction||'无门无派',n.location,'勤勉 '+a.diligence].join(' · ')),
        el('p',{},n.personality),
        lifeSummary(n) && el('p',{},lifeSummary(n)),
        n.course && el('details',{},el('summary',{},'道途经历 · '+n.course.records.length),
          ...n.course.records.slice().reverse().map(log)),
        el('p',{},'所求 · '+n.life.goal+'。'+lifePlan(n,s.time)),
        el('p',{},progressText(n)),fate,
        el('p',{},'争鸣 '+a.wins+' 胜 '+a.losses+' 负'+(bonds.length?'　'+bonds.map(b=>b.name+'（'+bondLabel(b.score)+'）').join('、'):'')),
        ...(n.destiny?.history||[]).slice(-3).reverse().map(log),
        el('button',{class:'btn souls-action',onclick:action[1]},action[0])));
  }
  const views=[['诸修',()=>true],['天骄',genius],['同地',local],['大事记'],['故人']];
  function select(i){
    const filter=views[i][1];
    [...tabs.children].forEach((b,j)=>b.setAttribute('aria-pressed',String(i===j)));
    reveals.length=0;
    toggle.hidden=!filter;
    const rows=filter?actors.filter(filter).map(card):(i===3?[...w.chronicle].reverse():w.archive).map(log);
    list.replaceChildren(...(rows.length?rows:[el('p',{},filter?'此处暂无修士。':'尚无记载。')]));
    if(filter){
      const info=el('small',{});
      const update=()=>{
        const counts=new Map();
        if(secret.checked) for(const n of actors.filter(filter)){
          const [title]=fateDetails(n);
          counts.set(title,(counts.get(title)||0)+1);
        }
        info.textContent='共 '+rows.length+' 人 · '+(counts.size?
          [...counts].map(([name,total])=>name+' '+total+' 人').join('、'):'按境界与声望排序 · 点开查看生平');
      };
      reveals.push(update);
      update();
      list.prepend(info);
    }
  }
  views.forEach(([title],i)=>tabs.append(el('button',{class:'btn',onclick:()=>select(i)},title)));
  select(0);
  openModal({title:'众生谱',body:root,width:'720px'});
}
