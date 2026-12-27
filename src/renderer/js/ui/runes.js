import { el } from '../util/dom.js';
import { craftItem,maxCraftTimes } from '../game/economy.js';
import { inventoryList,countItem } from '../game/state.js';
import { SCROLLS,getItemDef } from '../game/stats.js';
import { roots,seals,sealNames,runeDesign,registerRune,glyph,traceScore,arrayPlan,prepareArray } from '../game/runes.js';

const row=(...nodes)=>el('div',{class:'atelier-row'},...nodes);
const note=text=>el('div',{class:'atelier-note'},text);
const btn=(text,onclick,style='ghost')=>el('button',{class:style,onclick},text);
const select=(label,options,value,change)=>row(el('span',{},label),
  el('select',{class:'input','aria-label':label,onchange:e=>change(e.target.value)},
    Object.entries(options).map(([key,title])=>el('option',{value:key,selected:key===value},title))));

function design(state,s,show,run) {
  const draft=s.sigil??={root:'thunder',seal:'chain',name:''};
  const {root,seal,name}=draft;
  const preview=runeDesign(root,seal);
  const save=btn('收录符式',()=>{
    const result=registerRune(state,root,seal,draft.name);
    if (result.ok) {
      s.traceId='craft_'+result.id;
      s.runePage=2;
      s.sigil=null;
      s.filter='全部';
    }
    run(result);
  },'primary');
  return el('section',{class:'dan-room'},el('strong',{},preview.name),
    select('主纹',roots,root,v=>{draft.root=v;show();}),
    select('辅纹',sealNames[root]||seals,seal,v=>{draft.seal=v;show();}),
    note(preview.desc),el('input',{class:'input',placeholder:'自定符名（可选）',maxlength:12,value:name,
      oninput:e=>draft.name=e.target.value}),
    note('每种组合可收录一次。收录免费，可在符谱批量画符或手绘。'),save);
}

function paper(state,s,recipes,show,run) {
  const r=recipes.find(r=>r.id===s.traceId)||recipes[0];
  const path=glyph(state,r.fixed.id);
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
  svg.setAttribute('viewBox','0 0 100 140');
  svg.setAttribute('aria-label','一笔描符');
  svg.classList.add('rune-paper');
  function mark(tag,attrs) {
    const n=document.createElementNS(svg.namespaceURI,tag);
    for (const [k,v] of Object.entries(attrs)) n.setAttribute(k,v);
    svg.append(n);
    return n;
  }
  mark('polyline',{points:path.join(' '),stroke:'#bd7e4944','stroke-width':9});
  mark('polyline',{points:path.join(' '),stroke:'#915326','stroke-width':1,'stroke-dasharray':'2 2'});
  mark('circle',{cx:20,cy:19,r:4,fill:'#38694e'});
  mark('circle',{cx:path.at(-1)[0],cy:path.at(-1)[1],r:3,fill:'#9b3926'});
  const ink=mark('polyline',{stroke:'#af311c','stroke-width':3});
  const guide=mark('circle',{r:4,fill:'#183a35',stroke:'#fff2be','stroke-width':1.3,visibility:'hidden'});
  const motion=document.createElementNS(svg.namespaceURI,'animateMotion');
  motion.setAttribute('path','M'+path.join(' L'));
  motion.setAttribute('dur','4s');
  motion.setAttribute('begin','indefinite');
  guide.append(motion);
  motion.addEventListener('endEvent',()=>guide.setAttribute('visibility','hidden'));
  const demo=btn('示范',()=>{
    guide.setAttribute('visibility','visible');
    motion.beginElement();
  });
  const status=note('从绿点起笔，沿虚线一笔描至朱点。');
  let pointer=null,stroke=[],box;
  const submit=btn('落印成符',()=>run(craftItem(state,r.id,1,{stroke})),'primary');
  const reset=()=>{
    guide.setAttribute('visibility','hidden');
    pointer=null;
    stroke=[];
    ink.removeAttribute('points');
    submit.disabled=true;
    status.textContent='从绿点起笔，沿虚线一笔描至朱点。';
  };
  reset();
  function draw(e) {
    if (pointer!==e.pointerId || stroke.length>=4096) return;
    const x=(e.clientX-box.left)*100/box.width,y=(e.clientY-box.top)*140/box.height;
    if (stroke.length && Math.hypot(stroke.at(-1)[0]-x,stroke.at(-1)[1]-y)<.5) return;
    stroke.push([x,y]);
    const point=svg.createSVGPoint();
    point.x=x;point.y=y;
    ink.points.appendItem(point);
  }
  svg.onpointerdown=e=>{
    if (pointer!==null || e.button!==0) return;
    reset();
    pointer=e.pointerId;
    svg.setPointerCapture(pointer);
    box=svg.getBoundingClientRect();
    draw(e);
  };
  svg.onpointermove=draw;
  svg.onpointerup=e=>{
    if (pointer!==e.pointerId) return;
    draw(e);
    pointer=null;
    const score=traceScore(path,stroke);
    submit.disabled=score<60 || !maxCraftTimes(state,r);
    status.textContent=score+' 分 · '+(score<60?'笔势未合，可重描':score>=95?'极品 ×3':score>=82?'上品 ×2':'凡品 ×1')+
      (maxCraftTimes(state,r)?'':' · 材料不足');
  };
  svg.onpointercancel=e=>{if(pointer===e.pointerId) reset();};
  return el('section',{class:'dan-room'},
    select('符式',Object.fromEntries(recipes.map(r=>[r.id,r.name])),r.id,v=>{s.traceId=v;s.result='';show();}),
    note(r.desc),svg,status,row(demo,btn('重描',reset),submit),
    note(r.inputs.map(i=>getItemDef(state,i.id).name+' '+countItem(state,i.id)+'/'+i.qty).join(' · ')+' · '+r.stones+' 灵石'),
    note('60 分成符，82 分上品，95 分极品。仅落印时扣一次材料。'));
}

function arrayEditor(state,s,show,run) {
  const list=inventoryList(state).filter(i=>i.qty>0 && (SCROLLS[i.id]||i.def.scroll));
  const active=arrayPlan(state);
  const panel=el('section',{class:'dan-room'},el('strong',{},active?active.name+(active.ready?' · 待发':' · 缺符'):'阵位未启'),
    note('守阵需两张盾符，禁阵需两张禁言或攻击拘束符，三张雷符结雷阵，其余结攻阵。'));
  if (active) panel.append(note(state.player.runeArray.map(id=>getItemDef(state,id)?.name).join(' · ')),
    note(active.desc),btn('撤阵',()=>{s.slots=null;run(prepareArray(state,null));}));
  if (!list.length) {panel.append(note('请先绘制战符。护身符自动护主，不参与布阵。'));return panel;}
  const options=Object.fromEntries(list.map(i=>[i.id,i.name+' ×'+i.qty]));
  const slots=s.slots??=[...(state.player.runeArray||Array(3).fill(list[0].id))];
  for(let i=0;i<3;i++){
    if (!options[slots[i]]) slots[i]=list[0].id;
    panel.append(select(['天位','地位','人位'][i],options,slots[i],v=>{slots[i]=v;s.result='';show();}));
  }
  const plan=arrayPlan(state,slots);
  const action=btn(active?'更换阵式':'布阵',()=>run(prepareArray(state,slots)),'primary');
  action.disabled=!plan.ready;
  panel.append(el('strong',{},plan.name),note(plan.desc),
    note([...plan.needs].map(([id,n])=>getItemDef(state,id).name+' '+countItem(state,id)+'/'+n).join(' · ')),
    action,note('同符可叠放。实战触发消耗三张，触发后阵式解除。战符不足时暂停，演武不消耗。'));
  return panel;
}

export function runeRoom(state,s,recipes,show,changed) {
  const page=s.runePage||0;
  const run=result=>{
    s.result=result.message;
    if(result.ok) changed();
    else show();
  };
  return el('section',{class:'atelier rune-room'},
    row(el('strong',{},'符箓通神'),note('自创 '+recipes.filter(r=>r.fixed.id.startsWith('sigil_')).length+' / 12')),
    row(...['符谱','合纹','手绘','符阵'].map((name,i)=>btn(name,()=>{s.runePage=i;s.result='';show();},
      page===i?'ghost selected':'ghost'))),
    page>0 && s.result && el('div',{class:'atelier-result',role:'status'},s.result),
    page===1 && design(state,s,show,run),
    page===2 && paper(state,s,recipes,show,run),
    page===3 && arrayEditor(state,s,show,run));
}
