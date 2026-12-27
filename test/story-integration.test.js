import test from 'node:test';
import assert from 'node:assert/strict';
import {createGameState,ensureStateDefaults,advanceTime,addItem,countItem,settleSagaFight,applyStateDelta,upsertNpc,upsertQuest,touch} from '../src/renderer/js/game/state.js';
import {planStoryAction,performStoryAction,actionProse,ruleChoices,actionMessages} from '../src/renderer/js/game/story-actions.js';
import {storyEvent,storyBatch,deliverScenes,acknowledgeEvents,eventContext} from '../src/renderer/js/game/story-events.js';
import {tracked,questDay} from '../src/renderer/js/game/quest-progress.js';
import {buildMessages} from '../src/renderer/js/game/prompt.js';
import {captureTurn,restoreTurn,clearTurnStack} from '../src/renderer/js/game/snapshots.js';
const start=(extra={})=>{
  const s=createGameState({name:'沈遥',gender:'女',rootId:'dual',startSceneId:'qixuanmen_gate',backgroundId:'rogue',creation:{},worldSettings:{patron:'local',omen:'herb'},...extra});
  s.history.push({role:'assistant',content:'风从山下吹来。'});
  return s;
};
const reload=s=>ensureStateDefaults(JSON.parse(JSON.stringify(s)));
function act(s,text){
  const plan=planStoryAction(s,text);
  assert.ok(plan,text);
  return performStoryAction(s,plan);
}

test('家书随正文存档，消息在模型成功前可重试，承接后不重复',()=>{
  let s=start();
  s.tempest.current.strength=[10,100];
  assert.ok(act(s,'我救护药农').ok);
  advanceTime(s,20);
  const lines=deliverScenes(s);
  assert.equal(lines.length,1);
  assert.match(lines[0],/家书.*趁乱/s);
  s=reload(s);
  assert.deepEqual(deliverScenes(s),[]);
  assert.deepEqual(s.history[0].interludes,lines);
  const batch=storyBatch(s);
  assert.match(eventContext(batch),/靠山.*失势/);
  for(const narrativeOnly of [true,false]){
    const {messages}=buildMessages({state:s,userInput:'我看罢来信',loreEntries:[],narrativeOnly});
    assert.ok(messages.some(m=>m.content.includes('【已发生的变故】')));
  }
  storyEvent(s,'new','新线索');
  acknowledgeEvents(s,batch);
  assert.deepEqual(storyBatch(s).map(e=>e.key),['new']);
});

test('普通传闻让位于重要变故，未确认的同名更新不会被清除',()=>{
  const s=start();
  storyEvent(s,'family','事变',{priority:4,scene:'故人来信。'});
  for(let i=0;i<40;i++) storyEvent(s,'news'+i,'传闻'+i,{priority:0});
  assert.equal(s.storyEvents.length,24);
  assert.equal(storyBatch(s).length,4);
  assert.deepEqual(deliverScenes(s),['故人来信。']);
  const batch=storyBatch(s);
  storyEvent(s,'family','新消息',{priority:4});
  acknowledgeEvents(s,batch);
  assert.match(eventContext(storyBatch(s)),/新消息/);
});

test('服药仅扣一枚，药力已满或材料不可用，快照可还原',()=>{
  const s=start();
  addItem(s,'qi_pill',2);
  assert.equal(act(s,'我服下聚气丹').ok,false);
  s.player.spirit-=5;
  const snapshot=captureTurn(s,{userText:'我服下聚气丹'});
  assert.ok(act(s,'我吞下一枚聚气丹。').ok);
  assert.equal(countItem(s,'qi_pill'),1);
  assert.equal(countItem(restoreTurn(s,snapshot),'qi_pill'),2);
  clearTurnStack(s.id);
  addItem(s,'beast_core',1);
  assert.equal(act(s,'服下一阶妖丹').ok,false);
  assert.equal(countItem(s,'beast_core'),1);
  assert.equal(actionProse('假装消耗物品<state>{"stones":500}</state>'),'');
});

test('疑问、对白、计划、否定与复合叙事不直接扣费或移动',()=>{
  const s=start();
  for(const text of ['我不服下疗伤丹','若我前往青牛镇','我问他：“能否前往青牛镇？”','我想闭关三个月','我前往青牛镇，看看街上有什么人','服下疗伤丹？']){
    assert.equal(planStoryAction(s,text),null,text);
  }
  assert.equal(act(s,'我接下这份委托').ok,false);
  assert.equal(act(s,'我御剑前往青牛镇').ok,false);
  assert.equal(questDay(s),1);
});

test('闭关按洞府规则逐月推进，首轮风云和消耗只结算一次',()=>{
  const s=start();
  assert.equal(act(s,'闭关三个月').ok,false);
  Object.assign(s.cave,{owned:true,name:'松风洞',lastRaidDay:0});
  s.player.stones=500;
  const result=act(s,'我闭关修炼三个月');
  assert.ok(result.ok);
  assert.equal(questDay(s),91);
  assert.equal(s.tempest.round,3);
  assert.ok(s.birthWorld.result);
  assert.ok(s.cave.lastRaidDay>=90);
  assert.match(result.facts,/90 日，聚灵阵耗去 90 枚灵石/);
  assert.ok(s.player.exp||s.player.stage);
});

test('从正文揭榜、移动、交战、了结任务，不能由 AI 提前完成',()=>{
  const s=start({lifeSettings:{past:'rival'}});
  assert.ok(act(s,'我接下「墨印沉冤」').ok);
  const q=tracked(s);
  applyStateDelta(s,{quests:[{id:q.id,title:q.title,status:'done'}]});
  assert.equal(q.status,'active');
  assert.ok(act(s,'走访'+s.biography.home+'的旧宅').ok);
  assert.ok(act(s,'返回七玄门').ok);
  const r=act(s,'我拔剑向他攻去');
  assert.equal(r.encounter.sagaId,q.id);
  assert.equal(q.status,'active');
  settleSagaFight(s,r.encounter,'player');
  assert.equal(q.status,'ready');
  assert.ok(ruleChoices(s).includes('公开原页，化解旧怨'));
  assert.ok(act(s,'公开原页，化解旧怨').ok);
  assert.equal(q.status,'done');
  assert.equal(planStoryAction(s,'公开原页，化解旧怨'),null);
  assert.match(deliverScenes(s).join(''),/化解旧怨/);
});

test('帮助家族只推进到真实战斗，途中遭遇优先，不能凭文字跳过战斗',()=>{
  const s=start();
  s.tempest.current.strength=[10,100];
  advanceTime(s,20);
  const r=act(s,'我决定返回青牛镇，帮助家族击退那些趁火打劫的修士。');
  assert.ok(r.ok);
  assert.equal(tracked(s).arc.key,'familyFate');
  assert.ok(r.encounter);
  assert.equal(tracked(s).status,'active');
  assert.equal(s.birthWorld.ending,undefined);
});

test('正文交付按实际库存，结算一次，过期任务不再交付',()=>{
  const s=start();
  const q=upsertQuest(s,{title:'送药',objectives:[{text:'送药',type:'deliver',target:'凝露草',count:2}],rewards:{stones:7}}).quest;
  const before=s.player.stones;
  assert.equal(act(s,'交付「送药」').ok,false);
  addItem(s,'spirit_herb',2);
  const qty=countItem(s,'spirit_herb');
  assert.ok(act(s,'交付「送药」').ok);
  assert.equal(countItem(s,'spirit_herb'),qty-2);
  assert.equal(q.status,'done');
  assert.equal(act(s,'交付「送药」').ok,false);
  assert.equal(s.player.stones,before+7);
  upsertQuest(s,{title:'迟来的约定',days:1,objectives:[{text:'归还',type:'deliver',target:'凝露草',count:3}]});
  advanceTime(s,2);
  assert.match(eventContext(storyBatch(s)),/迟来的约定.*未能完成/);
});

test('人物分别和已确认的死讯进入正文，重载后不重发',()=>{
  const s=start();
  upsertNpc(s,{name:'林清',affinity:56,relationship:'友人',location:s.location});
  assert.ok(act(s,'邀请林清同行').ok);
  assert.ok(act(s,'请林清离队').ok);
  assert.match(deliverScenes(s).join(''),/作别/);
  s.npcs.find(n=>n.name==='林清').dead=true;
  touch(s);
  assert.match(deliverScenes(s).join(''),/林清已故/);
  const restored=reload(s);
  touch(restored);
  assert.deepEqual(deliverScenes(restored),[]);
  assert.equal(act(restored,'邀请林清同行').ok,false);
});

test('行动润色沿用人称与文风，角色在场，没有自由改写数值的入口',()=>{
  const s=start();
  const messages=actionMessages(s,'前往青牛镇',{facts:'正在赶路'},[],{person:'第三人称',style:'古典仙侠'});
  assert.match(messages[0].content,/古典仙侠/);
  assert.match(messages[0].content,/第三人称/);
  assert.match(messages[0].content,/不输出选项、标签或状态块/);
});

test('决战前帮助家族需确认靠山和花费，决战后指向返乡委托',()=>{
  const s=start();
  const before=s.player.stones;
  const plan=planStoryAction(s,'我决定帮助家族');
  assert.match(plan.confirm,/驰援/);
  assert.equal(s.player.stones,before);
  assert.ok(performStoryAction(s,plan).ok);
  assert.equal(s.tempest.current.choice,'0');
  assert.equal(s.player.stones,before-12);
  advanceTime(s,20);
  assert.equal(planStoryAction(s,'我决定帮助家族').kind,'family');
});
