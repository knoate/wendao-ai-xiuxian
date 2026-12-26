import test from 'node:test';
import assert from 'node:assert/strict';
import {createGameState,addItem,ensureStateDefaults,travelTo,advanceTime} from '../src/renderer/js/game/state.js';
import {exploreSite} from '../src/renderer/js/game/exploration.js';
import {alliance} from '../src/renderer/js/game/region-works.js';
import {planTrip} from '../src/renderer/js/game/journey.js';
import {rollTravelEvent} from '../src/renderer/js/game/travel-events.js';
import {WORLD_POIS} from '../src/renderer/js/game/worldmap.js';
import {worldStartOfPoi} from '../src/renderer/js/game/worldstart.js';
import {currentMapNode} from '../src/renderer/js/game/map.js';

function start(){
  const s=createGameState({name:'守山',rootId:'dual',backgroundId:'rogue',startSceneId:'qixuanmen_gate'});
  s.player.stones=100;
  return s;
}

test('协守声望来自实际解困，营建折扣按声望计算，读档不可重建',()=>{
  const s=start();
  s.factions=[{name:'七玄门',type:'sect',reputation:8}];
  s.time.day=21;
  assert.ok(exploreSite(s,'ally').ok);
  assert.equal(exploreSite(s,'post').ok,false);
  addItem(s,'spirit_herb',3);
  assert.ok(exploreSite(s,'shortage-2').ok);
  assert.equal(alliance(s).reputation,10);
  assert.equal(s.map.merit,2);
  assert.equal(exploreSite(s,'shortage-2').ok,false);
  assert.ok(exploreSite(s,'post').ok);
  assert.equal(s.player.stones,122);
  const saved=ensureStateDefaults(JSON.parse(JSON.stringify(s)));
  assert.equal(alliance(saved).reputation,10);
  assert.ok(currentMapNode(saved.map).exploration.post);
  saved.map.merit=2;
  assert.equal(exploreSite(saved,'post').ok,false);
});

test('协守每旬只能约定一次',()=>{
  const s=start();
  assert.ok(exploreSite(s,'ally').ok);
  s.map.currentId='yanyue_sect';
  assert.equal(exploreSite(s,'ally').ok,false);
  advanceTime(s,10);
  assert.ok(exploreSite(s,'ally').ok);
  assert.equal(s.map.allyId,'yanyue_sect');
});

test('巡道阵影响真实事件概率，灵驿报价等于实际扣费',()=>{
  const s=start();
  s.map.merit=4;
  currentMapNode(s.map).danger=5;
  const before=planTrip(s,'qingniu_town');
  assert.ok(exploreSite(s,'ward').ok);
  assert.ok(exploreSite(s,'post').ok);
  const after=planTrip(s,'qingniu_town');
  assert.equal(after.danger,3);
  assert.equal(after.stamina,before.stamina-4);
  assert.equal(rollTravelEvent({from:after.from,to:after.to,routeDanger:after.danger,random:()=>0.42}),null);
  const trip=travelTo(s,'qingniu_town','foot',{story:true});
  assert.equal(trip.staminaCost,after.stamina);
});

test('功绩与设施按区域保存，离区后不共用',()=>{
  const s=start();
  s.map.merit=6;
  assert.ok(exploreSite(s,'ward').ok);
  const dest=worldStartOfPoi(WORLD_POIS.find(p=>p.name==='华云镇'));
  assert.ok(travelTo(s,dest,'foot',{story:true}).ok);
  assert.equal(s.map.merit || 0,0);
  assert.equal(exploreSite(s,'ward').ok,false);
  const home=s.regions['天南 · 越国'];
  assert.equal(home.merit,4);
  assert.ok(currentMapNode(home).exploration.ward);
});
