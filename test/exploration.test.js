import test from 'node:test';
import assert from 'node:assert/strict';
import {createGameState,ensureStateDefaults,countItem} from '../src/renderer/js/game/state.js';
import {exploreSite,settleSiteHunt,terrain} from '../src/renderer/js/game/exploration.js';
import {currentMapNode} from '../src/renderer/js/game/map.js';

function start(id='qixuanmen_gate') {
  const state=createGameState({name:'仙游',rootId:'dual',backgroundId:'rogue',startSceneId:'qixuanmen_gate'});
  state.map.currentId=id;
  currentMapNode(state.map).discovered=true;
  return state;
}

test('野外探查留下双向洞府道路，读档和再次探查不复制洞府',()=>{
  const s=start('caixia_wilds');
  assert.ok(exploreSite(s,'scan').ok);
  const saved=ensureStateDefaults(JSON.parse(JSON.stringify(s)));
  const cave=saved.map.nodes.find(n=>n.exploration?.cave);
  assert.ok(currentMapNode(saved.map).links.includes(cave.id));
  assert.ok(cave.links.includes(saved.map.currentId));
  assert.equal(terrain(saved,cave).grade,5);
  exploreSite(saved,'scan');
  assert.equal(saved.map.nodes.filter(n=>n.exploration?.cave).length,1);
  saved.map.currentId=cave.id;
  assert.ok(exploreSite(saved,'dungeon').dungeon);
  assert.ok(exploreSite(saved,'scan').ok);
  assert.ok(exploreSite(saved,'salvage').ok);
  assert.equal(countItem(saved,'map_jade'),1);
  assert.equal(exploreSite(saved,'insight').ok,false);
});

test('两处采集独立刷新，往返不会提前恢复',()=>{
  const s=start('caixia_wilds');
  assert.ok(exploreSite(s,'gather').ok);
  s.map.currentId='sunset_valley';
  assert.ok(exploreSite(s,'gather').ok);
  s.map.currentId='caixia_wilds';
  s.time.day--;
  assert.equal(exploreSite(s,'gather').ok,false);
  s.time.day++;
  assert.ok(exploreSite(s,'gather').ok);
});

test('地图玉简和藏宝图各消耗一次，异地不能挖掘',()=>{
  const s=start('qingniu_town');
  s.player.stones=100;
  for (const action of ['buyJade','buyChart','jade','chart']) assert.ok(exploreSite(s,action).ok,action);
  assert.equal(countItem(s,'map_jade')+countItem(s,'treasure_chart'),0);
  assert.equal(exploreSite(s,'dig').ok,false);
  s.map.currentId=s.map.treasureId;
  assert.ok(exploreSite(s,'dig').ok);
  assert.equal(exploreSite(s,'dig').ok,false);
});

test('除妖仅胜利发赏且不可重领',()=>{
  const s=start('caixia_wilds');
  const {encounter}=exploreSite(s,'hunt');
  const before=s.player.stones;
  assert.equal(settleSiteHunt(s,encounter,'enemy'),undefined);
  assert.equal(s.player.stones,before);
  assert.ok(settleSiteHunt(s,encounter,'player'));
  assert.ok(s.player.stones>before);
  assert.equal(settleSiteHunt(s,encounter,'player'),undefined);
});

test('宗门藏经阁与灵脉分别按日结算',()=>{
  const s=start();
  s.map.currentPlaceId=currentMapNode(s.map).places.find(p=>p.type==='library').id;
  s.time.hour=6;
  for(const id of ['lesson','breath']) {
    assert.ok(exploreSite(s,id).ok);
    assert.equal(exploreSite(s,id).ok,false);
  }
});
