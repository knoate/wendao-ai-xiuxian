import { el } from '../util/dom.js';
import { schools,guild,offer,commission,deliverables,works,inheritance,inherit,contest,compete,quote,listWork,recall } from '../game/guild.js';
import { questDay } from '../game/quest-progress.js';
import { formatDate } from '../game/time.js';

const row=(...nodes)=>el('div',{class:'atelier-row'},...nodes);
const card=(...nodes)=>el('section',{class:'atelier-card'},...nodes);
const note=text=>el('div',{class:'atelier-note'},text);
const title=text=>el('strong',{},text);
const button=(text,onclick,style='ghost',disabled=false)=>el('button',{class:style,onclick,disabled},text);
const pick=(label,options)=>el('select',{class:'input','aria-label':label},
  options.map(([value,text])=>el('option',{value},text)));
const arts=Object.keys(schools);

export function guildPanel(s,sel,changed,go) {
  const g=guild(s), day=questDay(s),page=sel.page||0;
  const root=el('section',{class:'atelier guild'});
  const redraw=()=>root.replaceWith(guildPanel(s,sel,changed,go));
  const run=r=>{
    sel.result=r.message;
    if(r.ok) changed();
    else redraw();
  };
  const make=art=>{
    Object.assign(sel,{times:1,filter:'全部',runePage:0,forgePage:0,edit:false,manual:null});
    go(art);
  };
  root.append(el('section',{class:'atelier-info'},
    row(title(['百工委托','师门传承','百艺大会','百艺铺'][page]),note(formatDate(s.time))),
    note('累计交付 '+Object.values(g.service).reduce((a,b)=>a+b,0)+' 单 · 寄售收入 '+g.income+' 灵石')),
    row(...['委托','传承','大会','店铺'].map((name,i)=>button(name,()=>{
      sel.page=i;sel.result='';redraw();
    },i===page?'ghost selected':'ghost'))));
  if(sel.result) root.append(el('div',{class:'atelier-result',role:'status'},sel.result));
  if(page===0){
    root.append(note('每旬换单。接单后亲制，交付一件可得灵石与 5 点熟练度。逾期或辞单不罚。'));
    for(const art of arts){
      const o=offer(s,art);
      if(!o){root.append(card(row(title(schools[art][0]),note('本旬已结 · 下旬再来'))));continue;}
      const panel=card(row(title(o.name+' ×1'),note('余 '+(o.deadline-day)+' 日')),
        note(o.npc+' · '+(o.known?'故交来信':'工坊客商')+' · 酬金 '+o.pay+' 灵石'));
      if(!g.orders[art]) panel.append(button('接单 · '+schools[art][0],()=>run(commission(s,art,'accept')),'primary'));
      else {
        const choices=deliverables(s,o);
        if(choices.length){
          const selection=pick('交付作品',choices.map(w=>[w.id,w.name+' ×'+w.qty]));
          panel.append(selection,button('交付一件',()=>run(commission(s,art,'deliver',selection.value)),'primary'));
        }
        panel.append(row(button('去'+schools[art][0],()=>make(art)),
          button('辞单',e=>{
            e.currentTarget.disabled=true;
            const confirm=button('确认辞单',()=>run(commission(s,art,'cancel')));
            panel.append(note('辞单后本旬不能再接此单。'),confirm);
          })));
      }
      root.append(panel);
    }
  }
  if(page===1){
    root.append(note('三门可兼修。每卷为丹符额外产出或炼器品质增加 4 个百分点，受原有上限约束。'));
    for(const art of arts){
      const [label,school,book]=schools[art],p=inheritance(s,art);
      const ready=p.exp>=p.need && p.done>=p.jobs;
      root.append(card(row(title(school),note(label+' · '+p.level+'/3 卷')),
        el('div',{},'《'+book+'》'),el('div',{class:'art-track'},el('div',{class:'art-fill',style:'width:'+p.level*100/3+'%'})),
        p.level===3?note('三卷贯通 · 已得真传'):note('熟练度 '+p.exp+'/'+p.need+' · 交付 '+p.done+'/'+p.jobs+' 单'),
        p.level<3 && button('研习第 '+(p.level+1)+' 卷',()=>run(inherit(s,art)),'primary',!ready)));
    }
  }
  if(page===2){
    const last=g.contest;
    const entered=last?.month>=Math.floor((day-1)/30);
    root.append(note('每月限一门。本月每门最高品阶作品自动留样，按品质、技艺和传承评分，参赛不消耗成品。'));
    if(last) root.append(card(title(entered?'本月榜单':'上届成绩'),
      ...[...last.rivals,{name:'我 · '+last.name,score:last.score}].sort((a,b)=>b.score-a.score).map(r=>row(r.name,note(r.score+' 分'))),
      note('第 '+last.rank+' 名 · 奖金 '+last.prize+' 灵石')));
    if(!entered) for(const art of arts){
      const c=contest(s,art);
      if(!c){root.append(button('尚无留样 · 去'+schools[art][0],()=>make(art)));continue;}
      root.append(card(row(title(c.name),note(c.score+' 分')),note('预计第 '+c.rank+' 名 · '+c.prize+' 灵石 · 熟练度 +8'),
        button('以'+schools[art][0]+'参赛',()=>run(compete(s,art)),'primary')));
    }
  }
  if(page===3){
    root.append(note('三个货位，每次寄售一件。按游戏日自动结算，到期前可撤回。仅登记本版本起亲制的在袋作品，本命法宝除外。'));
    g.shelf.forEach((w,i)=>root.append(card(row(title(w.name),note('余 '+(w.due-day)+' 日')),
      row(note(w.price+' 灵石'),button('取回',()=>run(recall(s,i)))))));
    const stock=works(s);
    if(g.shelf.length===3) root.append(note('货架已满。'));
    else if(!stock.length) root.append(note('暂无可寄售作品。'));
    else {
      const goods=pick('选择作品',stock.map(w=>[w.id,w.name+' ×'+w.qty]));
      const price=pick('定价',[['0','薄利 · 1 日'],['1','平价 · 3 日'],['2','珍售 · 7 日']]);
      const submit=button('',()=>run(listWork(s,goods.value,Number(price.value))),'primary');
      const update=()=>{
        const q=quote(stock[goods.selectedIndex],Number(price.value));
        submit.textContent='寄售一件 · '+q.price+' 灵石';
      };
      goods.onchange=price.onchange=update;
      update();
      root.append(card(title('上架作品'),goods,price,submit));
    }
  }
  root.append(row(...arts.map(a=>button(schools[a][0],()=>make(a)))));
  if(g.news.length) root.append(el('details',{},el('summary',{},'百艺近闻'),...g.news.map(note)));
  return root;
}
