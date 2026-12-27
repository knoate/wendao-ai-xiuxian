import {el} from '../util/dom.js';
import {openModal} from './modal.js';
import {FACTION_TYPES,factionStanding} from '../game/quests.js';
import {ranks,factionEvidence,statusTitle} from '../game/faction-book.js';

export function openFactionBook(s,{initial,onMap,onNpc,onInfer}){
  const recent=s.history.slice(-3).map(h=>h.content).join(' ');
  const priority=r=>Number(recent.includes(r.name))*4+Number(r.name===s.player.sect?.name)*2+Number(r.seat===s.location);
  const rows=[...s.factionBook].sort((a,b)=>priority(b)-priority(a));
  let active=rows.find(r=>r.name===initial)||rows[0];
  const search=el('input',{type:'search',class:'input',placeholder:'搜势力、驻地或人物','aria-label':'查找势力'});
  const list=el('div',{class:'register-list'});
  const detail=el('article',{class:'register-page'});
  const select=el('select',{class:'input register-picker','aria-label':'选择势力'});
  const button=(text,onclick)=>el('button',{type:'button',class:'ghost small',onclick},text);
  const section=(name,...children)=>el('section',{},el('h4',{},name),...children);
  const high=r=>[...ranks].reverse().find(k=>r.counts[k]>0);
  function show(row){
    active=row;
    select.value=row?.name||'';
    for(const b of list.children) b.setAttribute('aria-pressed',String(b.dataset.name===row?.name));
    detail.replaceChildren();
    if(!row){detail.append(el('p',{class:'muted'},'未查到相关势力。'));return;}
    const f=s.factions.find(f=>f.name===row.name);
    const info=factionEvidence(s,row);
    const node=s.map.nodes.find(n=>n.name===info.seat && n.discovered!==false);
    const count=ranks.reduce((n,k)=>n+(row.counts[k]||0),0);
    const tier=high(row);
    const power=info.power!=null?' · 战力 '+info.power:'';
    const text=[info.zone,info.seat,statusTitle(info.status),'险度 '+info.danger,'秩序 '+info.order,'影响 '+info.influence].filter(Boolean).join(' · ');
    const source=row.source==='ai'?'AI 推演':row.fixed.length?'见闻与地图推演':'地图推演';
    detail.append(el('header',{},el('div',{},el('small',{},(FACTION_TYPES[row.type]||'势力')+' · '+source+power),
      el('h3',{},row.name)),el('span',{},f?'声望 '+f.reputation+' · '+factionStanding(f.reputation).label:'尚无往来')),
      section('山门与辖地',el('p',{},info.seat?text:'驻地尚未探明。'),
        info.desc&&el('p',{class:'muted'},info.desc),
        info.places.length>0&&el('p',{},'辖下 · '+info.places.join('、')),
        node&&button('查看驻地',()=>onMap(node.id))),
      section('门下战力 · '+count+' 名修士',el('div',{class:'register-ranks'},...[...ranks].reverse()
        .filter(k=>row.counts[k]||row.fixed.includes(k)).map(k=>{
          const known=row.members.filter(m=>m.rank===k).length;
          return el('div',{class:tier===k?'highest':''},el('strong',{},k+' '+row.counts[k]+' 人'),
            el('small',{},'具名 '+known+' · 未具名 '+(row.counts[k]-known)));
        })),el('small',{},'具名者已计入总数。未列境界暂无修士。')));
    const inference=button('AI 推演编制',async()=>{
      inference.disabled=true;
      inference.textContent='推演中…';
      try{await onInfer(row);}
      finally{if(detail.isConnected && active===row) show(row);}
    });
    detail.append(section('组织与分工',row.branches.length?
      el('ul',{},...row.branches.map(t=>el('li',{},t))):el('p',{class:'muted'},'尚无堂口记载。'),
      f?.note&&el('p',{},f.note),
      row.source==='local'&&inference));
    const people=[...row.members].sort((a,b)=>ranks.indexOf(b.rank)-ranks.indexOf(a.rank));
    detail.append(section('在册人物',people.length?el('div',{class:'register-people'},...people.map(m=>{
      const npc=!m.player&&s.npcs.find(n=>n.name===m.name);
      const label=[m.name+(m.player?'（你）':''),m.role,npc?.realm||m.rank||'境界未明',!m.player&&!npc?'未相识':''].filter(Boolean).join(' · ');
      return npc?button(label,()=>onNpc(npc)):el('span',{},label);
    })):el('p',{class:'muted'},'只闻其名，尚未识得门人。')));
    if(row.events.length) detail.append(section('兴衰纪事',...row.events.map(e=>el('p',{},el('small',{},e.date+' '),e.text))));
  }
  function filter(){
    const query=search.value.trim();
    const found=rows.filter(r=>[r.name,r.seat,...r.members.map(n=>n.name)].some(t=>t?.includes(query)));
    list.replaceChildren(...found.map(r=>el('button',{type:'button',dataset:{name:r.name},onclick:()=>show(r)},
      el('b',{},r.name),el('small',{},[FACTION_TYPES[r.type],r.seat||'驻地待考',high(r)].filter(Boolean).join(' · ')))));
    select.replaceChildren(...found.map(r=>el('option',{value:r.name},r.name+' · '+(FACTION_TYPES[r.type]||'势力'))));
    select.hidden=!found.length;
    show(found.includes(active)?active:found[0]);
  }
  search.oninput=filter;
  select.onchange=()=>show(rows.find(r=>r.name===select.value));
  filter();
  openModal({title:'势力志 · '+rows.length+' 方势力',width:'900px',
    body:el('div',{class:'faction-register'},el('aside',{},search,select,list),detail)});
}
