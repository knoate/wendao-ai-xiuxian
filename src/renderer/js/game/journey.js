import { activeEvent } from './regional-events.js';
import { travelRisk } from './travel-events.js';
import { currentMapNode, findMapNode, normalizeMapPlaces } from './map.js';
import { createWorldBirthMap, ensureFerry, worldStartOfPoi, zoneOf } from './worldstart.js';
import { WORLD_POIS } from './worldmap.js';
import { travelDays } from './time.js';
import { weatherOf } from './weather.js';
import { getItemDef, staminaOf } from './stats.js';

export const MODES = {foot:'徒步', mount:'骑乘灵兽', sword:'御剑', ship:'飞舟', gate:'传送阵', blink:'瞬移'};
const home = '天南 · 越国';
const atlas = new Map(WORLD_POIS.map((poi,i)=>['world_'+i,poi]));
const names = new Map(WORLD_POIS.map(p=>[p.name,p]));
const poiOf = n => atlas.get(n?.atlasId) || atlas.get(n?.id) || names.get(n?.name==='彩霞山外围'?'彩霞山':n?.name);
const idOf = p => 'world_'+WORLD_POIS.indexOf(p);

export function storyDestination(state,key) {
  const local=findMapNode(state.map,key);
  if (local) return local.id;
  const poi=names.get(key);
  return poi ? worldStartOfPoi(poi) : null;
}

// 角色、物品与地图由不同请求返回。只抵消与系统报价完全相同的赶路费用。
export function excludeTravelCharge(state,delta,move,narrative='') {
  if (!move?.mapMove || !move.travelMode || move.travelMode==='foot') return;
  const dest=storyDestination(state,move.mapMove);
  const plan=move.journeyQuote || (dest && planTrip(state,dest,move.travelMode));
  if (!plan?.path) return;
  if (plan.stones && delta.stones===-plan.stones && !/购买|买下|交易|兑换|捐赠|拍卖/.test(narrative)) delete delta.stones;
  if (plan.spirit && delta.spirit===-plan.spirit && !/斗法|交锋|疗伤|炼制/.test(narrative)) delete delta.spirit;
}
export function mapZone(map) {
  if (map.zone) return map.zone;
  if (!map.worldStart) return home;
  return zoneOf(poiOf(currentMapNode(map))) || zoneOf(poiOf(map.nodes[0])) ||
    [map.worldStart.mainRegion,map.worldStart.subRegion].filter(Boolean).join(' · ');
}

function connect(a,b) {
  if (!a.links.includes(b.id)) a.links.push(b.id);
  if (!b.links.includes(a.id)) b.links.push(a.id);
}

export function repairRoads(map) {
  if (!map?.nodes?.length) return;
  const byId = new Map(map.nodes.filter(n=>n?.id && n.name).map(n=>[n.id,n]));
  if (!byId.size) return;
  map.nodes=[...byId.values()];
  for (const n of map.nodes) {
    n.links = [...new Set((Array.isArray(n.links)?n.links:[]).filter(id=>byId.has(id)&&id!==n.id))];
  }
  for (const n of map.nodes) for (const id of n.links) connect(n,byId.get(id));
  if (!byId.has(map.currentId)) map.currentId=map.nodes[0].id;
  byId.get(map.currentId).discovered=true;
  ensureFerry(map);
}

// 为旧地区补齐缺失的世界地点。只接入新增节点，绝不重建已被剧情切断的旧路。
export function prepareRegion(map) {
  map.zone=mapZone(map);
  repairRoads(map);
  if (map.atlasVersion===1) return;
  const first=WORLD_POIS.find(p=>zoneOf(p)===map.zone);
  if (first) {
    const template=createWorldBirthMap({world:worldStartOfPoi(first)});
    const ids=new Map();
    const added=[];
    for (const n of template.nodes) {
      const existing=map.nodes.find(x=>x.id===n.id || x.atlasId===n.id || poiOf(x) && poiOf(x)===poiOf(n));
      if (existing) {
        existing.atlasId=n.id;
        ids.set(n.id,existing);
      } else {
        const copy={...n,discovered:false,links:[]};
        normalizeMapPlaces(copy);
        ids.set(n.id,copy);
        map.nodes.push(copy);
        added.push(n);
      }
    }
    for (const n of added) for (const id of n.links) connect(ids.get(n.id),ids.get(id));
  }
  // 首次迁移时修复缺路的旧节点，剧情主动断开的地点保持原状。
  for (const n of map.nodes) {
    if (n.links.length || n.changedTurn!=null || n.status==='secret') continue;
    const near=map.nodes.filter(other=>other!==n && other.status!=='secret' && other.changedTurn==null)
      .sort((a,b)=>Math.hypot(n.x-a.x,n.y-a.y)-Math.hypot(n.x-b.x,n.y-b.y))[0];
    if (near) connect(n,near);
  }
  map.atlasVersion=1;
}

export function revealAround(map,node,turn) {
  const found=[];
  for (const id of node.links || []) {
    const next=findMapNode(map,id);
    if (!next || next.discovered!==false || next.status==='secret') continue;
    next.discovered=true;
    next.changedTurn=turn;
    found.push(next.name);
  }
  return found;
}

const costDays=(a,b,w)=>Math.min(7,Math.max(1,Math.round(travelDays(a,b)*w.travel)));
export function roadRoute(map,to,weather) {
  const start=currentMapNode(map);
  if (!start || !to || to.discovered===false) return null;
  const nodes=new Map(map.nodes.map(n=>[n.id,n]));
  const best=new Map([[start.id,{days:0,path:[start]}]]);
  const todo=new Set([start.id]);
  while (todo.size) {
    const id=[...todo].reduce((a,b)=>best.get(a).days<=best.get(b).days?a:b);
    todo.delete(id);
    const r=best.get(id);
    if (id===to.id) return r;
    const n=nodes.get(id);
    for (const key of n.links || []) {
      const next=nodes.get(key);
      if (!next || next.discovered===false || !next.links?.includes(id)) continue;
      const days=r.days+costDays(n,next,weather);
      if (days >= (best.get(key)?.days ?? Infinity)) continue;
      best.set(key,{days,path:[...r.path,next]});
      todo.add(key);
    }
  }
  return null;
}

export function modeRequirement(state,mode,from,to) {
  const p=state.player;
  const knows=pattern=>p.skills.some(n=>pattern.test(n));
  const gate=n=>['town','market','sect'].includes(n.type) && n.status!=='ruined' && n.discovered!==false;
  switch(mode) {
    case 'foot': return '';
    case 'mount': return state.beasts?.some(b=>b.status==='bonded' && b.kind!=='puppet' &&
      /坐骑|骑乘|载人|驮|马|鹿|鹤|鹰|鹏|虎|狼|蛟|龙/.test([b.name,b.species,JSON.stringify(b.abilities)].join(''))) ? '' : '需认主的坐骑灵兽';
    case 'sword': return p.realm>=1 && knows(/御剑|御空|飞剑术/) ? '' : '需筑基并掌握御剑类术法';
    case 'ship': return [...state.inventory.filter(i=>i.qty>0).map(i=>i.id),...Object.values(p.equipment || {})]
      .some(id=>/飞舟|飞梭|云舟|飞船|灵舟/.test(getItemDef(state,id)?.name || '')) ? '' : '需持有飞舟类法宝';
    case 'gate': return gate(from)&&gate(to)&&state.visited?.includes(to.id) ? '' : '限已到访的城镇、坊市、宗门之间传送';
    case 'blink': return p.traits?.includes('void_walker') || p.realm>=3 || knows(/瞬移|缩地成寸|挪移|破空遁/) ? '' : '需元婴境或掌握挪移神通';
    default: return '未知出行方式';
  }
}

export function planTrip(state,destination,mode='foot') {
  const from=currentMapNode(state.map);
  const fail=reason=>({ok:false,reason,message:reason});
  if (!from || state.flags?.dead || state.flags?.ascended) return fail('当前不能启程');
  const poi=typeof destination==='object'?WORLD_POIS[destination?.index]:null;
  let map=state.map;
  let to=poi ? map.nodes.find(n=>n.id===idOf(poi)||n.atlasId===idOf(poi)||poiOf(n)===poi) : findMapNode(map,destination);
  const cross=!!poi && !to && zoneOf(poi)!==mapZone(map);
  if (cross) {
    map=state.regions?.[zoneOf(poi)] || createWorldBirthMap({world:worldStartOfPoi(poi)});
    to=map.nodes.find(n=>n.id===idOf(poi)||n.atlasId===idOf(poi)||poiOf(n)===poi);
  }
  if (!to) return fail('舆图上没有这处地方');
  if (!cross && from.id===to.id) return fail('已在此处');
  if (to.discovered===false && !(mode==='blink' && state.player.traits?.includes('void_walker'))) return fail('当地道路尚未探明，请先探索相邻地点');
  const restriction=modeRequirement(state,mode,from,to);
  if (restriction) return fail(restriction);
  const weather=weatherOf(state);
  const direct=mode==='blink'||mode==='gate';
  let path=[from,to], base;
  if (cross) {
    const origin=poiOf(from) || WORLD_POIS.find(p=>zoneOf(p)===mapZone(state.map));
    base=Math.round((5+Math.min(25,Math.ceil(Math.hypot(poi.x-(origin?.x||0),poi.y-(origin?.y||0))/400)))*weather.travel);
  } else if (direct) base=costDays(from,to,weather);
  else {
    const route=roadRoute(map,to,weather);
    if (!route) return fail('没有已探明的连通道路');
    path=route.path;
    base=route.days;
  }
  const days=direct?0:Math.max(1,Math.ceil(base*({foot:1,mount:0.75,sword:0.5,ship:0.35}[mode])));
  const post=!direct && from.status!=='ruined' && from.exploration?.post;
  const baseStamina=direct?0:Math.min(80,Math.ceil((6+days*3)*({foot:1,mount:0.6,sword:0.5,ship:0.3}[mode])));
  const stamina=post?Math.max(1,baseStamina-4):baseStamina;
  const spirit=mode==='blink'?18+(cross?20:0):mode==='sword'?days*3:0;
  const stones=mode==='gate'?10+base*2:mode==='ship'?days*2:0;
  const reason=staminaOf(state.player)<stamina?'精力不足，请先休息':state.player.spirit<spirit?'灵力不足':state.player.stones<stones?'灵石不足':'';
  const waves=direct?[]:path.filter(n=>activeEvent(state,n)?.kind==='wave');
  const wards=direct?[]:path.filter(n=>n.status!=='ruined' && n.exploration?.ward);
  const order=n=>direct?0:(n===from?state.map:map).order||0;
  const danger=Math.max(...path.map(n=>Math.max(0,Math.min(5,(Number(n.danger)||0)+(waves.includes(n)?2:0)-Math.sign(order(n)))-(wards.includes(n)?2:0))));
  const benefits=[];
  if(path.some(n=>order(n)>0)) benefits.push('守境有功 · 当地危险降低一级');
  if (post) benefits.push('灵驿节省 '+(baseStamina-stamina)+' 精力');
  if (wards.length) benefits.push('巡道阵守护：'+wards.map(n=>n.name).join('、'));
  const arrival=activeEvent(state,to);
  const warnings=waves.length?['出发时有兽潮：'+waves.map(n=>n.name).join('、')]:[];
  if(path.some(n=>order(n)<0)) warnings.push('山道失守 · 当地危险提升一级');
  if (arrival && days>=arrival.remaining) warnings.push('抵达前「'+arrival.title+'」将结束');
  return {ok:!reason,message:reason,reason,weather:weather.name,mode,from,to,map,cross,path,days,stamina,spirit,stones,
    danger, benefits, warnings, risk:direct?0:travelRisk(danger,weather)};
}

