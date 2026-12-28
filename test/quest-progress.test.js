import test from 'node:test';
import assert from 'node:assert/strict';
import {createGameState,upsertQuest,questAction,addItem,removeItem,countItem,addSkill,advanceTime,
  ensureStateDefaults,travelTo,applyStateDelta,syncQuests} from '../src/renderer/js/game/state.js';
import {questDestination,tracked} from '../src/renderer/js/game/quest-progress.js';
import {craftItem} from '../src/renderer/js/game/economy.js';
import {createBattle,finishBattle} from '../src/renderer/js/game/battle.js';
import {makeEnemy} from '../src/renderer/js/game/stats.js';
import {exploreSite} from '../src/renderer/js/game/exploration.js';

function start(){
  const s=createGameState({name:'试炼',rootId:'dual',backgroundId:'rogue',startSceneId:'qixuanmen_gate'});
  s.inventory=[];
  s.player.stones=100;
  return s;
}
const goal=(type,target,count=1)=>({text:type+target,type,target,count});
const accept=(s,objectives,extra={})=>upsertQuest(s,{title:'山中事',objectives,rewards:{stones:7},...extra}).quest;
const reload=s=>ensureStateDefaults(JSON.parse(JSON.stringify(s)));

test('同名委托按 id 区分，回合零已结算不能重开',()=>{
  const s=start();
  const a=accept(s,[goal('collect','凝露草',2)],{id:'a'});
  const b=accept(s,[goal('collect','凝露草',3)],{id:'b'});
  assert.equal(upsertQuest(s,{title:a.title,status:'done'}),null);
  addItem(s,'spirit_herb',2);
  assert.equal(a.status,'done');
  assert.equal(b.status,'active');
  const copy=reload(s);
  for(const status of ['active','done']) upsertQuest(copy,{title:a.title,id:'a',status});
  assert.equal(copy.player.stones,107);
  assert.equal(copy.quests.find(q=>q.id==='b').objectives[0].progress,2);
});

test('交付复核库存、地点与 NPC，追踪读档保留，领赏只扣一次',()=>{
  const s=start();
  s.npcs.push({name:'青衣客',location:'青牛镇'});
  const q=accept(s,[goal('deliver','凝露草',2),goal('deliver','spirit_herb',1)],{npc:'青衣客'});
  questAction(s,q.id,'track');
  addItem(s,'spirit_herb',2);
  applyStateDelta(s,{quests:[{title:q.title,status:'done'}]});
  assert.equal(q.status,'active');
  addItem(s,'spirit_herb',1);
  assert.equal(q.status,'ready');
  removeItem(s,'spirit_herb',1);
  assert.equal(q.status,'active');
  addItem(s,'spirit_herb',1);
  const copy=reload(s);
  assert.equal(tracked(copy).id,q.id);
  assert.equal(questDestination(copy,tracked(copy)),'青牛镇');
  assert.equal(questAction(copy,q.id,'deliver').ok,false);
  travelTo(copy,'qingniu_town','foot',{story:true});
  assert.ok(questAction(copy,q.id,'deliver').ok);
  assert.equal(countItem(copy,'spirit_herb'),0);
  assert.equal(copy.player.stones,107);
  assert.equal(questAction(copy,q.id,'deliver').ok,false);
  assert.equal(tracked(copy),undefined);
});

test('限期跨年，过期不可交付，放弃不可恢复，主线不可放弃',()=>{
  const s=start();
  Object.assign(s.time,{month:12,day:30});
  const q=accept(s,[goal('deliver','凝露草')],{days:2});
  addItem(s,'spirit_herb',1);
  advanceTime(s,1);
  assert.equal(q.status,'ready');
  advanceTime(s,1);
  assert.equal(q.status,'failed');
  assert.equal(questAction(s,q.id,'deliver').ok,false);
  const b=accept(s,['问路'],{id:'new'});
  assert.ok(questAction(s,b.id,'abandon').ok);
  upsertQuest(s,{title:b.title,id:b.id,status:'done'});
  assert.equal(b.status,'abandoned');
  const main=accept(s,['寻访'],{kind:'main',title:'主线',id:'main'});
  assert.equal(questAction(s,main.id,'abandon').ok,false);
});

test('炼制、学习、实地探查、到达与境界组合推进',()=>{
  const s=start();
  const q=accept(s,[goal('craft','疗伤丹'),goal('learn','松风剑诀'),goal('explore','七玄门'),goal('visit','青牛镇'),goal('realm','筑基期')]);
  addItem(s,'heal_pill',1);
  assert.equal(q.objectives[0].done,false);
  addItem(s,'spirit_herb',2);
  assert.ok(craftItem(s,'craft_heal').ok);
  addSkill(s,'松风剑诀');
  assert.equal(q.objectives[1].done,true);
  exploreSite(s,'scan');
  travelTo(s,'qingniu_town','foot',{story:true});
  assert.deepEqual(q.objectives.map(o=>o.done),[true,true,true,true,false]);
  s.player.realm=1;
  syncQuests(s);
  assert.equal(q.status,'done');
});

test('正文重复报告同一交付不得提前扣物、提前发赏或新增同义目标',()=>{
  const s=start();
  const q=accept(s,[goal('deliver','凝露草',2)]);
  addItem(s,'spirit_herb',2);
  const delta={quests:[{id:q.id,title:q.title,status:'done',objectives:['已送达']}],stones:7,removeItems:[{id:'spirit_herb',qty:2}]};
  applyStateDelta(s,delta);
  assert.equal(q.status,'ready');
  assert.equal(countItem(s,'spirit_herb'),2);
  assert.equal(s.player.stones,100);
  assert.ok(questAction(s,q.id,'deliver').ok);
  applyStateDelta(s,delta);
  assert.equal(s.player.stones,107);
});

test('战斗按真实胜利计数，模拟战及重复结算不计',()=>{
  const s=start();
  const q=accept(s,[goal('kill','妖兽',2)]);
  for(const testMode of [true,false,false]){
    const b=createBattle(s,makeEnemy(0,0,7,{name:'青瞳妖狼'}));
    Object.assign(b,{testMode,over:true,winner:'player'});
    b.enemy.hp=0;
    const before=q.objectives[0].progress;
    finishBattle(s,b);
    finishBattle(s,b);
    assert.equal(q.objectives[0].progress,before+(testMode?0:1));
  }
  assert.equal(q.status,'done');
});
