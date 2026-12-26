import test from 'node:test';
import assert from 'node:assert/strict';
import {createGameState,ensureStateDefaults,applyStateDelta,travelTo} from '../src/renderer/js/game/state.js';
import {currentMapNode,travelTargets,findMapNode} from '../src/renderer/js/game/map.js';
import {WORLD_POIS} from '../src/renderer/js/game/worldmap.js';
import {worldStartOfPoi,startSceneFromWorldStart} from '../src/renderer/js/game/worldstart.js';
import {planTrip,mapZone,repairRoads,MODES} from '../src/renderer/js/game/journey.js';
import {parseEvolutionDelta} from '../src/renderer/js/game/evolution.js';
import {addDays} from '../src/renderer/js/game/time.js';

const target=name=>worldStartOfPoi(WORLD_POIS.find(p=>p.name===name));
function start(poi) {
  const scene=poi && startSceneFromWorldStart(worldStartOfPoi(poi));
  const s=createGameState({name:'行舟',rootId:'dual',backgroundId:'rogue',startScene:scene,startSceneId:scene?.id || 'qixuanmen_gate'});
  s.weather={id:'clear'};
  return s;
}
const go=(s,dest,mode='foot')=>travelTo(s,dest,mode,{story:true});

test('全部出生点有出口，地区道路双向且无孤岛',()=>{
  for (const p of WORLD_POIS) {
    const s=start(p);
    assert.ok(travelTargets(s.map).length,p.name);
    const reached=new Set([s.map.currentId]);
    for(const id of reached) for(const edge of findMapNode(s.map,id).links) {
      assert.ok(findMapNode(s.map,edge).links.includes(id));
      reached.add(edge);
    }
    assert.equal(reached.size,s.map.nodes.length,p.name);
  }
});

test('雷雨行程预览与实际结算一致，并揭开相邻地点',()=>{
  const s=start(WORLD_POIS.find(p=>p.name==='黄枫谷'));
  s.weather={id:'storm'};
  const plan=planTrip(s,'血色禁地');
  assert.equal(plan.days,3);
  const date={...s.time};
  addDays(date,plan.days);
  const amount=s.player.stamina;
  const trip=go(s,'血色禁地');
  assert.ok(trip.ok);
  assert.deepEqual(s.time,date);
  assert.equal(s.player.stamina,amount-plan.stamina);
  assert.ok(trip.found.length);
  for(const id of currentMapNode(s.map).links) assert.ok(findMapNode(s.map,id).discovered);
});

test('同区自动寻路、路障、重复与悬空道路处理',()=>{
  const s=start();
  const plan=planTrip(s,'青牛镇坊市');
  assert.ok(plan.path.length>=3);
  const at=plan.to;
  applyStateDelta(s,{mapUpdate:[{target:at.name,unlink:at.links.map(id=>findMapNode(s.map,id).name)}]});
  ensureStateDefaults(s);
  assert.ok(!go(s,at.id).ok);
  const n=currentMapNode(s.map);
  n.links.push(n.id,'missing',n.links[0]);
  repairRoads(s.map);
  assert.equal(new Set(n.links).size,n.links.length);
  assert.ok(!n.links.includes(n.id) && !n.links.includes('missing'));
});

test('两地往返及重新载入后保留动态地点、探索进度和剧情封路',()=>{
  let s=start();
  const original=mapZone(s.map);
  applyStateDelta(s,{mapAdd:[{name:'听雪亭',links:['七玄门']}],mapUpdate:[{target:'七玄门',unlink:['神手谷']}]});
  const first=target('华云镇');
  assert.ok(go(s,first).ok);
  const away=mapZone(s.map);
  assert.notEqual(away,original);
  applyStateDelta(s,{mapAdd:[{name:'渡月台',links:['华云镇']}]});
  const known=s.map.nodes.filter(n=>n.discovered).map(n=>n.name);
  s=JSON.parse(JSON.stringify(s));
  ensureStateDefaults(s);
  s.player.stamina=100;
  assert.ok(go(s,target('七玄门')).ok);
  assert.equal(mapZone(s.map),original);
  assert.ok(findMapNode(s.map,'听雪亭'));
  assert.ok(!currentMapNode(s.map).links.includes('shenshou_valley'));
  s.player.stamina=100;
  assert.ok(go(s,first).ok);
  for (const name of known) assert.ok(findMapNode(s.map,name).discovered);
  assert.ok(!s.regions[away]);
});

test('六种赶路方式有独立门槛，未解锁、资源不足均不扣费',()=>{
  const s=start();
  const dest='青牛镇';
  const before=JSON.stringify(s);
  for(const mode of Object.keys(MODES).filter(m=>m!=='foot')) assert.ok(!go(s,dest,mode).ok,mode);
  assert.equal(JSON.stringify(s),before);
  s.beasts=[{kind:'spirit',status:'bonded',name:'青鸾',abilities:['可骑乘']}];
  s.player.realm=3;
  s.player.skills.push('御剑术');
  s.customItems.boat={id:'boat',name:'青木飞舟',kind:'equipment'};
  s.inventory.push({id:'boat',qty:1});
  s.visited.push('qingniu_town');
  s.player.stones=100;
  s.player.spirit=90;
  for(const mode of Object.keys(MODES)) {
    const copy=structuredClone(s);
    const plan=planTrip(copy,dest,mode);
    assert.ok(plan.ok,mode+' '+plan.reason);
    assert.ok(go(copy,dest,mode).ok);
    assert.equal(copy.player.stones,100-plan.stones);
    assert.equal(copy.player.stamina,100-plan.stamina);
    if(!plan.days) assert.deepEqual(copy.time,s.time);
  }
  s.player.stones=0;
  assert.equal(go(s,dest,'gate').ok,false);
  assert.equal(currentMapNode(s.map).name,'七玄门');
});

test('AI 赶路统一结算且不重复扣费，分阶段与普通模式一致',()=>{
  const s=start();
  s.player.stones=100;
  s.visited.push('qingniu_town');
  const q=planTrip(s,'青牛镇','gate');
  const date={...s.time};
  const move=parseEvolutionDelta('map',JSON.stringify({mapMove:'青牛镇',travelMode:'gate',timeAdvance:3})).delta;
  const copy=structuredClone(s);
  applyStateDelta(copy,{...move,stones:-q.stones});
  applyStateDelta(s,move);
  applyStateDelta(s,{stones:-q.stones},{journey:move});
  assert.equal(s.player.stones,100-q.stones);
  assert.equal(copy.player.stones,s.player.stones);
  assert.deepEqual(s.time,date);
  assert.deepEqual(copy.time,date);
  assert.equal(s.location,'青牛镇');
});

test('世界地点不会被当成本地新节点，剧情跨区按报价计时一次',()=>{
  const s=start();
  const plan=planTrip(s,target('华云镇'));
  const date={...s.time};
  addDays(date,plan.days);
  applyStateDelta(s,{mapMove:'华云镇',mapAdd:[{name:'华云镇'}],timeAdvance:100});
  assert.equal(s.location,'华云镇');
  assert.deepEqual(s.time,date);
  assert.equal(findMapNode(s.regions['天南 · 越国'],'华云镇'),null);
});

