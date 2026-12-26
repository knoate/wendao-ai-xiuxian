import test from 'node:test';
import assert from 'node:assert/strict';
import {createGameState,addItem,advanceTime,ensureStateDefaults,countItem} from '../src/renderer/js/game/state.js';
import {exploreSite,settleSiteHunt} from '../src/renderer/js/game/exploration.js';
import {activeEvent,bulletin,regionalEvent,newsSummary} from '../src/renderer/js/game/regional-events.js';
import {currentMapNode} from '../src/renderer/js/game/map.js';
import {planTrip} from '../src/renderer/js/game/journey.js';

const start=()=>createGameState({name:'踏青',rootId:'dual',backgroundId:'rogue',startSceneId:'qixuanmen_gate'});

test('地讯不泄露迷雾地点，跨旬刷新，跨年旧报失效',()=>{
  const s=start();
  const {node,event}=bulletin(s)[0];
  node.discovered=false;
  assert.ok(!newsSummary(s).includes(node.name));
  assert.equal(activeEvent(s,node),null);
  node.discovered=true;
  advanceTime(s,9);
  assert.equal(activeEvent(s,node).remaining,1);
  advanceTime(s,1);
  assert.equal(activeEvent(s,node),null);
  advanceTime(s,350);
  assert.notEqual(activeEvent(s,node)?.key,event.key);
});

test('药荒校验数量，读档后不能重复交付或使用过期行动',()=>{
  const s=start();
  s.time.day=21;
  const key=activeEvent(s,currentMapNode(s.map)).key;
  s.inventory=[];
  assert.equal(exploreSite(s,key).ok,false);
  addItem(s,'spirit_herb',6);
  const before=s.player.stones;
  assert.ok(exploreSite(s,key).ok);
  assert.equal(s.player.stones,before+30);
  assert.equal(countItem(s,'spirit_herb'),3);
  const copy=ensureStateDefaults(JSON.parse(JSON.stringify(s)));
  assert.ok(regionalEvent(copy,currentMapNode(copy.map)).resolved);
  assert.equal(exploreSite(copy,key).ok,false);
  advanceTime(copy,10);
  assert.equal(exploreSite(copy,key).ok,false);
});

test('兽潮提高旅途风险，击败兽王解除危险并仅发一次悬赏',()=>{
  const s=start();
  s.time.month=2;
  s.time.day=10;
  const id='caixia_wilds';
  const before=planTrip(s,id);
  assert.ok(before.warnings.some(t=>t.includes('抵达前')));
  s.map.currentId=id;
  const node=currentMapNode(s.map);
  const {encounter}=exploreSite(s,activeEvent(s,node).key);
  assert.equal(settleSiteHunt(s,encounter,'enemy'),undefined);
  assert.ok(activeEvent(s,node));
  assert.ok(settleSiteHunt(s,encounter,'player'));
  assert.equal(settleSiteHunt(s,encounter,'player'),undefined);
  assert.equal(activeEvent(s,node),null);
  assert.ok(exploreSite(s,'hunt').ok);
  s.map.currentId='qixuanmen_gate';
  assert.ok(planTrip(s,id).risk<before.risk);
});

test('灵潮影响吐纳，百草竞发增加采集产量',()=>{
  const s=start();
  s.time.month=2;
  s.time.day=21;
  const copy=structuredClone(s);
  copy.time.day=11;
  exploreSite(s,'breath');
  exploreSite(copy,'breath');
  assert.ok(s.player.exp>copy.player.exp);
  const wild=start();
  wild.map.currentId='caixia_wilds';
  assert.equal(activeEvent(wild,currentMapNode(wild.map)).kind,'bloom');
  assert.ok(exploreSite(wild,'gather').items.herbs>=3);
});
