import test from 'node:test';
import assert from 'node:assert/strict';
import {createGameState,advanceTime,ensureStateDefaults,travelTo,acceptSaga,questAction,settleSagaFight} from '../src/renderer/js/game/state.js';
import {forecast,intervene} from '../src/renderer/js/game/tempest.js';
import {sagaOffers} from '../src/renderer/js/game/quest-sagas.js';
import {localOpening,openingFacts} from '../src/renderer/js/game/opening.js';
import {worldOriginText} from '../src/renderer/js/game/birth-world.js';
import {buildSnapshot} from '../src/renderer/js/game/prompt.js';

const start=(worldSettings={},extra={})=>createGameState({name:'沈遥',rootId:'dual',backgroundId:'rogue',startSceneId:'qixuanmen_gate',creation:{},worldSettings,...extra});
const reload=s=>ensureStateDefaults(JSON.parse(JSON.stringify(s)));
const fame=s=>s.factions.find(f=>f.name===s.biography.clan).reputation;
const fate=s=>sagaOffers(s).find(q=>q.key==='familyFate');

test('命卷预览、建档和读档复现同一场风云，旧角色不重置',()=>{
  // 固定世局：同一 societySeed 下，玩家换了家世也该是同一场风云
  const world={societySeed:'fate-1',era:'peace',house:'steady',omen:'lake',patron:'local'};
  const a=start(world),b=start(world);
  assert.notEqual(a.id,b.id);
  assert.deepEqual(a.tempest,b.tempest);
  assert.deepEqual(a.birthWorld,b.birthWorld);
  advanceTime(a,20);
  for(let i=0;i<20;i++) advanceTime(b,1);
  assert.deepEqual(a.tempest,b.tempest);
  assert.equal(fame(a),fame(b));
  assert.deepEqual(reload(a).birthWorld,a.birthWorld);
  const old=reload(start({}, {worldSettings:undefined}));
  advanceTime(old,30);
  assert.equal(old.birthWorld,undefined);
  assert.equal(fame(old),10);
  assert.equal(fate(old),undefined);
});

test('治安、守境宗势、家门与首轮机缘按选择生效',()=>{
  const s=start({era:'peace',house:'rising',patron:'local',omen:'herb'});
  const t=start({era:'strife',house:'fallen',patron:'rival',omen:'beast'});
  assert.equal(s.map.order,1);
  assert.equal(t.map.order,-1);
  assert.equal(fame(s),20);
  assert.equal(fame(t),0);
  assert.deepEqual(s.tempest.ranks.map(x=>x.power),[66,34]);
  assert.deepEqual(t.tempest.ranks.map(x=>x.power),[34,66]);
  assert.equal(s.map.sectPower[s.map.front.issuer],2);
  assert.equal(t.map.sectPower[t.map.front.issuer],-2);
  assert.equal(forecast(s).tale.title,'雪岭药劫');
  assert.match(localOpening(t).text,/万妖渡江/);
  assert.match(openingFacts(s).初局,/家业兴旺/);
  assert.match(buildSnapshot(t),/边境动荡/);
  assert.deepEqual(reload(t).map.sectPower,t.map.sectPower);
});

for(const win of [true,false]) test('靠山'+(win?'得势开匣':'失势退敌')+'，余波与奖励只结算一次',()=>{
  let s=start({house:'steady',patron:'local'});
  s.tempest.current.strength=win?[100,10]:[10,100];
  assert.ok(intervene(s,0,'aid').ok);
  advanceTime(s,19);
  assert.equal(fate(s),undefined);
  s=reload(s);
  advanceTime(s,1);
  assert.equal(fame(s),win?18:8);
  assert.equal(s.birthWorld.prevailed,win);
  const q=acceptSaga(s,fate(s)).quest;
  const home=s.map.nodes.find(n=>n.name===s.biography.home);
  assert.ok(travelTo(s,home.id,'foot',{story:true}).ok);
  if(win) assert.ok(questAction(s,q.id,'dig').ok);
  else assert.ok(settleSagaFight(s,questAction(s,q.id,'fight').encounter,'player'));
  s=reload(s);
  const before=s.player.stones;
  assert.ok(questAction(s,q.id,win?'restore':'keep').ok);
  assert.equal(s.player.stones-before,win?35:95);
  assert.equal(questAction(s,q.id,'keep').ok,false);
  assert.equal(fame(s),win?30:3);
  assert.ok(worldOriginText(s).includes(s.birthWorld.ending));
  advanceTime(s,95);
  assert.equal(fate(s),undefined);
  assert.equal(fame(s),win?30:3);
});

test('长闭关跨越首轮，驰援靠山与对方的家门后果不同',()=>{
  for(const side of ['0','1']){
    const s=start({house:'steady',patron:'local'});
    s.tempest.current.strength=[100,10];
    assert.ok(intervene(s,0,side).ok);
    advanceTime(s,120);
    assert.equal(fame(s),side==='0'?20:10);
    assert.ok(fate(s));
  }
});
