import { DAYS_PER_MONTH, MONTHS_PER_YEAR } from './time.js';

const events = {
  surge: { title:'灵潮涌动', effect:'灵脉吐纳基础修为翻倍', action:null },
  bloom: { title:'百草竞发', effect:'采集额外获得凝露草两株', action:null },
  shortage: { title:'药荒求援', effect:'送凝露草三株，得三十灵石', action:'捐药济急' },
  wave: { title:'兽潮来袭', effect:'途经危险提升两级，击退兽王得二十四灵石', action:'迎战兽王' }
};

// 旬初换报。按地点独立推算，探明新路、读档、离开本区都不会重抽。
export function period(time) {
  return ((time.year-1)*MONTHS_PER_YEAR+time.month-1)*(DAYS_PER_MONTH/10)+Math.floor((time.day-1)/10);
}

export function regionalEvent(state,node) {
  if (!node || node.discovered===false || !state?.time || node.status==='ruined') return null;
  const cycle=period(state.time);
  let seed=0;
  for (const char of String(node.id)) seed=(Math.imul(seed,31)+char.codePointAt(0))>>>0;
  // 每六旬重排一次，同一轮中每地各有一次异变和一次机缘。
  const round=Math.floor(cycle/6);
  const offset=round===0?seed:(Math.imul(seed^round,2654435761)>>>0);
  const phase=(offset+cycle)%6;
  if (phase%3) return null;
  const settled=['town','market','sect'].includes(node.type);
  const kind=phase===0 ? (settled?'shortage':'wave')
    : ['wilds','secret'].includes(node.type)?'bloom':'surge';
  const key=kind+'-'+cycle;
  return {...events[kind],key,kind,remaining:10-(state.time.day-1)%10,
    resolved:node.exploration?.resolvedEvent===key};
}

export function activeEvent(state,node) {
  const event=regionalEvent(state,node);
  return event?.resolved?null:event;
}

export function bulletin(state) {
  return (state.map?.nodes || []).flatMap(node=>{
    const event=activeEvent(state,node);
    return event?[{node,event}]:[];
  }).sort((a,b)=>Number(!!b.event.action)-Number(!!a.event.action));
}

export function newsSummary(state) {
  if (!state?.map) return '';
  const reports=bulletin(state);
  if (!reports.length) return '';
  return '本旬地讯（余'+reports[0].event.remaining+'日）：'+reports.slice(0,4)
    .map(({node,event})=>node.name+'·'+event.title).join('、')+'。';
}

