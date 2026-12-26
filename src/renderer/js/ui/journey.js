import { el } from '../util/dom.js';
import { forceClose, toast } from './modal.js';
import { MODES, planTrip, mapZone } from '../game/journey.js';
import { DANGER_LABELS } from '../game/map.js';

const button=(text,onclick)=>el('button',{type:'button',class:'ghost small',onclick},text);

export function routePanel(state,target,onTravel) {
  if (!onTravel) return null;
  const dest=Number.isInteger(target.index)?target:target.id;
  const select=el('select',{'aria-label':'赶路方式'},
    ...Object.entries(MODES).map(([id,title])=>el('option',{value:id},title)));
  const info=el('div',{class:'route-info','aria-live':'polite'});
  const go=button('启程',()=>{
    const result=onTravel(target,select.value);
    if (result?.ok) { forceClose(); toast(result.message,'success'); }
    else if (result?.message) toast(result.message,'warn');
  });
  go.className='primary map-travel-btn';
  const refresh=()=>{
    const plan=planTrip(state,dest,select.value);
    go.disabled=!plan.ok;
    go.textContent='前往'+target.name;
    info.replaceChildren();
    if (plan.path) {
      const path=plan.cross ? [mapZone(state.map)+' · '+plan.from.name,mapZone(plan.map)+' · '+plan.to.name]
        : plan.path.map(n=>n.name);
      const costs=[plan.days?plan.days+' 日':'即刻抵达',plan.stamina?'精力 '+plan.stamina:'',
        plan.spirit?'灵力 '+plan.spirit:'',plan.stones?'灵石 '+plan.stones:''].filter(Boolean);
      info.append(el('div',{class:'route-path'},path.join(' → ')),
        el('div',{},plan.weather+' · 沿途危险 '+DANGER_LABELS[plan.danger]+' · 途中事件 '+Math.round(plan.risk*100)+'% · '+costs.join(' / ')));
    }
    for (const benefit of plan.benefits || []) info.append(el('div',{},benefit));
    for (const warning of plan.warnings || []) info.append(el('div',{class:'route-reason'},warning));
    if (plan.reason) info.append(el('div',{class:'route-reason'},plan.reason));
  };
  select.onchange=refresh;
  refresh();
  return el('section',{class:'route-panel'},info,el('div',{class:'route-controls'},select,go));
}

// 操作同一画布图层，避免道路和标记在缩放后错位。
export function mapControls(canvas,entries,pick,locate) {
  const layer=el('div',{class:'atlas-layer'},...Array.from(canvas.childNodes));
  canvas.append(layer);
  canvas.style.touchAction='none';
  const input=el('input',{type:'search',placeholder:'搜索地点或地区','aria-label':'搜索地点或地区'});
  const results=el('div',{class:'atlas-matches'});
  input.oninput=()=>{
    const q=input.value.trim();
    const hits=q?entries.filter(r=>r.label.includes(q)).sort((a,b)=>Number(b.name===q)-Number(a.name===q)):[];
    results.replaceChildren(...hits.map(r=>button(r.label,()=>pick(r))));
    if (q && !hits.length) results.textContent='未找到地点';
  };
  input.onkeydown=e=>{
    if (e.key==='Enter') {e.preventDefault();results.firstElementChild?.click();}
    if (e.key==='Escape') {input.value='';results.replaceChildren();}
  };
  let scale=1,x=0,y=0,drag=false;
  const reset=button('100%',()=>{scale=1;x=y=0;paint();});
  const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
  function paint(){
    x=clamp(x,canvas.clientWidth*(1-scale),0);
    y=clamp(y,canvas.clientHeight*(1-scale),0);
    layer.style.transform='translate('+x+'px,'+y+'px) scale('+scale+')';
    reset.textContent=Math.round(scale*100)+'%';
  }
  function zoom(factor,cx=canvas.clientWidth/2,cy=canvas.clientHeight/2){
    const next=clamp(scale*factor,1,5);
    x=cx-(cx-x)*next/scale;
    y=cy-(cy-y)*next/scale;
    scale=next;
    paint();
  }
  canvas.addEventListener('wheel',e=>{
    e.preventDefault();
    const r=canvas.getBoundingClientRect();
    zoom(e.deltaY<0?1.2:1/1.2,e.clientX-r.left,e.clientY-r.top);
  },{passive:false});
  const points=new Map();
  const dist=([a,b])=>Math.hypot(a.x-b.x,a.y-b.y);
  canvas.onpointerdown=e=>{
    if (!points.size) drag=false;
    points.set(e.pointerId,{x:e.clientX,y:e.clientY});
    if (points.size>1) drag=true;
  };
  canvas.onpointermove=e=>{
    const prev=points.get(e.pointerId);
    if (!prev) return;
    const dx=e.clientX-prev.x,dy=e.clientY-prev.y;
    if (!drag && Math.hypot(dx,dy)<5) return;
    drag=true;
    if (e.buttons || e.pointerType==='touch') canvas.setPointerCapture(e.pointerId);
    const old=[...points.values()];
    points.set(e.pointerId,{x:e.clientX,y:e.clientY});
    if (points.size===2) {
      const r=canvas.getBoundingClientRect();
      const pair=[...points.values()];
      zoom(dist(pair)/Math.max(1,dist(old)),(pair[0].x+pair[1].x)/2-r.left,(pair[0].y+pair[1].y)/2-r.top);
    } else {x+=dx;y+=dy;paint();}
  };
  canvas.onpointerup=canvas.onpointercancel=e=>points.delete(e.pointerId);
  canvas.onlostpointercapture=e=>{if(e.target===canvas) points.delete(e.pointerId);};
  canvas.onpointerleave=e=>{if(!canvas.hasPointerCapture(e.pointerId)) points.delete(e.pointerId);};
  canvas.addEventListener('click',e=>{if(drag && e.detail){e.stopPropagation();e.preventDefault();}},true);
  return el('div',{class:'atlas-search'},el('div',{class:'atlas-tools'},input,button('定位',locate),
    button('−',()=>zoom(1/1.25)),reset,button('＋',()=>zoom(1.25))),results);
}
