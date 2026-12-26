import test from 'node:test';
import assert from 'node:assert/strict';
import {createGameState,acceptSaga,questAction,settleSagaFight,advanceTime,ensureStateDefaults,travelTo,applyStateDelta} from '../src/renderer/js/game/state.js';
import {sagaOffers,sagaChoices} from '../src/renderer/js/game/quest-sagas.js';
import {exploreSite,settleSiteHunt} from '../src/renderer/js/game/exploration.js';
import {questDestination} from '../src/renderer/js/game/quest-progress.js';
import {WORLD_POIS} from '../src/renderer/js/game/worldmap.js';
import {worldStartOfPoi} from '../src/renderer/js/game/worldstart.js';
import {createDungeon,finishDungeon} from '../src/renderer/js/game/dungeon.js';
import {planTrip} from '../src/renderer/js/game/journey.js';
const start=()=>createGameState({name:'行舟',rootId:'dual',backgroundId:'rogue',startSceneId:'qixuanmen_gate'});
const offer=(s,key)=>sagaOffers(s).find(l=>l.key===key);
const take=(s,key)=>acceptSaga(s,offer(s,key)).quest;
const act=(s,q,key)=>questAction(s,q.id,key);
function go(s,q){
  const name=questDestination(s,q);
  const target=s.map.nodes.find(n=>n.name===name)?.id||worldStartOfPoi(WORLD_POIS.find(p=>p.name===name));
  s.player.stamina=100;
  const result=travelTo(s,target,'foot',{story:true});
  assert.ok(result.ok,result.message);
}
function win(s,q){
  const {encounter}=act(s,q,'fight');
  assert.ok(encounter);
  assert.equal(settleSagaFight(s,encounter,'enemy'),undefined);
  assert.ok(settleSagaFight(s,encounter,'player'));
  assert.equal(settleSagaFight(s,encounter,'player'),undefined);
  assert.equal(q.status,'ready');
}

test('隐藏身世线、跨读档互斥结局、百年传承',()=>{
  let s=start();
  assert.equal(offer(s,'origin'),undefined);
  exploreSite(s,'scan');
  let q=take(s,'origin');
  assert.equal(act(s,q,'dark').ok,false);
  go(s,q);
  win(s,q);
  s=ensureStateDefaults(JSON.parse(JSON.stringify(s)));
  q=s.quests.at(-1);
  applyStateDelta(s,{quests:[{id:q.id,title:q.title,status:'done'}]});
  assert.equal(q.status,'ready');
  assert.ok(act(s,q,'dark').ok);
  assert.equal(act(s,q,'light').ok,false);
  assert.equal(s.chronicles.path,-1);
  assert.equal(offer(s,'origin'),undefined);
  const legacy=take(s,'legacy');
  assert.equal(sagaChoices(s,legacy).length,0);
  s.player.lifespan=500;
  for(let i=0;i<100;i++) advanceTime(s,360);
  win(s,legacy);
  assert.ok(act(s,legacy,'finish').ok);
  assert.ok(Object.values(s.customItems).some(i=>i.skill?.name==='蚀血封魂诀'));
});

test('失约开启救援，关系解锁不同人物委托',()=>{
  const s=start();
  exploreSite(s,'scan');
  take(s,'origin');
  advanceTime(s,60);
  assert.ok(offer(s,'remedy'));
  s.npcs=['师尊','道侣','仇敌'].map(relationship=>({name:relationship+'甲',relationship,location:s.location,affinity:50}));
  for(const key of ['mentor','bond','enemy','letter']) assert.ok(offer(s,key));
  const q=take(s,'enemy');
  go(s,q);
  win(s,q);
  assert.ok(act(s,q,'light').ok);
  assert.notEqual(s.npcs.at(-1).relationship,'仇敌');
});

test('守境令竞争者按时揭榜、自动守成；无人处理导致失守',()=>{
  const s=start();
  s.npcs.push({name:'剑客',location:s.location});
  advanceTime(s,1);
  const stale=offer(s,'front');
  advanceTime(s,4);
  assert.equal(acceptSaga(s,stale).ok,false);
  advanceTime(s,7);
  assert.equal(s.map.front.status,'saved');
  assert.equal(s.map.order,1);
  const empty=start();
  advanceTime(empty,30);
  assert.equal(empty.map.order,-1);
  assert.ok(planTrip(empty,'qingniu_town').warnings.some(t=>t.includes('失守')));
});

test('守境功绩、势力声望和门派兴衰只结算一次',()=>{
  const s=start();
  const q=take(s,'front');
  assert.equal(act(s,q,'fight').ok,false);
  go(s,q);
  win(s,q);
  assert.ok(act(s,q,'finish').ok);
  assert.equal(act(s,q,'finish').ok,false);
  assert.equal(s.map.merit,2);
  assert.equal(s.map.sectPower['七玄门'],1);
  assert.equal(s.map.sectPower['黄枫谷'],-1);
  assert.ok(s.factions.find(f=>f.name==='七玄门').reputation>0);
});

test('跨境护送、寻宝与追凶均需实际抵达且功绩归属原区',()=>{
  for(const key of ['escort','treasure','pursuit']){
    const s=start(),origin=s.map;
    const q=take(s,key);
    assert.equal(act(s,q,'finish').ok,false);
    go(s,q);
    assert.notEqual(s.map,origin);
    if(key==='treasure') assert.ok(act(s,q,'dig').ok);
    else win(s,q);
    assert.ok(act(s,q,'finish').ok);
    assert.equal(origin.merit,2);
  }
});

test('九州榜兽潮需平息对应事件才可复命',()=>{
  const s=start(),q=take(s,'wave');
  assert.ok(q);
  go(s,q);
  const {encounter}=exploreSite(s,q.arc.eventKey);
  settleSiteHunt(s,encounter,'player');
  assert.equal(q.status,'ready');
  assert.ok(act(s,q,'finish').ok);
  assert.equal(act(s,q,'finish').ok,false);
});

test('秘境任务要求通关指定地点',()=>{
  const s=start();
  const q=take(s,'rift');
  createDungeon(s);finishDungeon(s,true);
  assert.equal(q.status,'active');
  go(s,q);
  createDungeon(s);finishDungeon(s,true);
  assert.equal(q.status,'ready');
});
