import {el,clear} from '../util/dom.js';
import {ACHIEVEMENTS,achievementPoints} from '../game/achievements.js';
import {grades,titles,milestones,collection,available} from '../game/marks.js';
import {gifts} from '../game/dao.js';

const filters=new WeakMap();
export function daoPanel(s,handlers){
  const ids=collection(s), count=ids.size, keys=available(s), total=ACHIEVEMENTS.length;
  const title=s.player.daoTitle || '';
  const view=filters.get(s)||{group:'全部',status:'全部进度',limit:12,query:''};
  filters.set(s,view);
  const bar=(a,b)=>el('progress',{max:b,value:a,'aria-label':a+'/'+b});
  const badge=el('select',{'aria-label':'佩戴称号',disabled:!keys.length||!!s.ending,
    onchange:()=>handlers.onTitle?.(badge.value)},el('option',{value:''},keys.length?'不佩戴称号':s.daoQuiet?'仅记录 · 不解锁新称号':s.daoSkipped?.includes('battle_1')?'暂无称号 · 可筛选含称号':'称号未解锁 · 首胜可得'),
    ...keys.map(k=>el('option',{value:k,selected:k===title},titles[k].join(' · '))));
  const next=milestones.find(([n])=>n>count);
  const head=el('section',{class:'dao-head'},
    el('div',{class:'dao-line'},el('b',{},'大道留痕'),el('strong',{},count+' / '+total)),
    bar(count,total),
    el('div',{class:'dao-line'},...['本世成就点 '+achievementPoints(s),'称号 '+keys.length,'收集 '+Math.floor(count*100/total)+'%'].map(text=>el('span',{},text))),
    badge,
    el('label',{class:'checkbox-field'},el('input',{type:'checkbox',checked:s.daoQuiet,disabled:!!s.ending,
      onchange:e=>{if(!handlers.onQuiet?.(e.target.checked)) e.target.checked=!!s.daoQuiet;}}),'成就只记录，不领奖励'),
    el('small',{},'开启后跳过新成就和里程碑的物品、点数、称号与加成。已领保留，跳过后不补发。'),
    el('details',{},el('summary',{},next?'再集 '+(next[0]-count)+' 项 · '+next[1]+' ›':'万古长生 · 已集齐'),
      ...milestones.map(([n,name,desc])=>el('p',{},(s.daoSkipped?.includes('m'+n)?'已放弃 ':n<=count?'✓ ':'')+n+' · '+name+' · '+desc)),
      el('p',{},'默认首次达成自动发奖，成就点在终章转为传承点。轮回保留收集与称号，不重复发奖。'),
      el('p',{},'本世斗法胜 '+(s.flags?.battlesWon||0)+' · 秘境通关 '+(s.flags?.dungeonClears||0)+' · 任务完成 '+(s.quests||[]).filter(q=>q.status==='done').length)));
  const list=el('div',{class:'dao-list'});
  function filter(key,options){
    const select=el('select',{'aria-label':key==='group'?'成就分类':'筛选进度',onchange:()=>{
      view[key]=select.value;view.limit=12;draw();
    }},...options.map(x=>el('option',{selected:x===view[key]},x)));
    return select;
  }
  const search=el('input',{type:'search',class:'dao-search',placeholder:'搜索成就、条件或称号',value:view.query||'','aria-label':'搜索成就',
    oninput:e=>{view.query=e.target.value.trim();view.limit=12;draw();}});
  function draw(){
    clear(list);
    const rows=ACHIEVEMENTS.filter(a=>!view.query || (a.hint&&!ids.has(a.id)?'未知天机'+a.hint:
      a.name+a.desc+(titles[a.id]?.join('')||'')).includes(view.query)).filter(a=>(view.group==='全部'||a.group===view.group)
      && (view.status==='全部进度'||(view.status==='已达成'?ids.has(a.id):view.status==='未达成'?!ids.has(a.id):titles[a.id])))
      .map(a=>{
        const done=ids.has(a.id),hidden=!done&&a.hint;
        const value=done?a.target:hidden?0:Math.max(0,Math.min(a.target,Number(a.read(s))||0));
        return {a,done,hidden,value,score:done?-1:value/a.target};
      }).sort((x,y)=>y.score-x.score);
    if(!rows.length) list.append(el('p',{class:'muted'},'当前筛选下暂无成就。'));
    for(const {a,done,hidden,value} of rows.slice(0,view.limit)){
      const title=titles[a.id];
      list.append(el('article',{class:'dao-card grade-'+a.grade+(done?' complete':'')},
        el('div',{class:'dao-line'},el('b',{},el('i',{},grades[a.grade]),hidden?'未知天机':a.name),
          el('small',{},done?'✓ 已达成':a.group+' · '+(hidden?'？':value+'/'+a.target))),
        el('div',{},hidden?a.hint:a.desc),
        !hidden&&bar(value,a.target),
        !hidden&&el('small',{},s.daoSkipped?.includes(a.id)?'仅记录 · 已放弃奖励':
          !done&&s.daoQuiet?'仅记录 · 不发奖励':'成就点 +'+a.points+' · '+gifts[a.grade][0]),
        !hidden&&title&&!s.daoSkipped?.includes(a.id)&&(!s.daoQuiet||done)&&el('div',{class:'dao-title'},'称号 · '+title.join(' · '))));
    }
    if(rows.length>view.limit) list.append(el('button',{class:'ghost',onclick:()=>{view.limit+=12;draw();}},'继续展开 · 余 '+(rows.length-view.limit)+' 项'));
  }
  draw();
  return el('div',{class:'dao'},head,search,el('div',{class:'dao-filters'},
    filter('group',['全部',...new Set(ACHIEVEMENTS.map(a=>a.group))]),filter('status',['全部进度','未达成','已达成','含称号'])),list);
}
