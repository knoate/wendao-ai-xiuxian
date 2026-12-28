import test from 'node:test';
import assert from 'node:assert/strict';
import {createGameState,applyStateDelta,ensureStateDefaults,enterMapPlace,addItem,questAction,advanceTime,upsertQuest} from '../src/renderer/js/game/state.js';
import {parseStateDelta} from '../src/renderer/js/game/protocol.js';
import {questLeads,prepareCommission,commissionContext} from '../src/renderer/js/game/quest-director.js';
import {exploreSite,settleSiteHunt,terrain} from '../src/renderer/js/game/exploration.js';
import {questSnapshot,questRewardText} from '../src/renderer/js/game/quests.js';
import {buildEvolutionMessages,parseEvolutionDelta} from '../src/renderer/js/game/evolution.js';
import {WORLD_POIS} from '../src/renderer/js/game/worldmap.js';
import {startSceneFromWorldStart,worldStartOfPoi} from '../src/renderer/js/game/worldstart.js';
import {buildSnapshot} from '../src/renderer/js/game/prompt.js';

function start(){
  const s=createGameState({name:'试游',rootId:'dual',backgroundId:'rogue',startSceneId:'qixuanmen_gate'});
  s.npcs=[{name:'叶丹师',location:'七玄门',life:{goal:'医治病患'},affinity:8,relationship:'陌生'}];
  s.inventory=[];
  return s;
}
const objective=(type,target,count=1)=>({text:type+target,type,target,count});
const parse=quests=>parseStateDelta(JSON.stringify({quests})).delta;

test('所有世界出生地均有可接线索',()=>{
  for(const p of WORLD_POIS){
    const scene=startSceneFromWorldStart(worldStartOfPoi(p));
    const s=createGameState({name:'行舟',rootId:'dual',backgroundId:'rogue',startScene:scene,startSceneId:scene.id});
    const leads=questLeads(s);
    assert.ok(leads.length,p.name);
    for(const lead of leads) assert.ok(prepareCommission(s,lead).quest,lead.title);
  }
});

test('人物所求、好感和境界影响线索，两路提示均可见',()=>{
  const s=start();
  const a=questLeads(s)[0];
  assert.equal(a.npc,'叶丹师');
  assert.equal(a.objectives[0].type,'deliver');
  assert.match(buildSnapshot(s),/医治病患/);
  const msgs=buildEvolutionMessages('character',{state:s,input:'接下委托',narrative:'药师委托'});
  assert.match(msgs[1].content,/可行线索/);
  s.npcs[0].affinity=45;
  s.player.realm=2;
  assert.ok(questLeads(s)[0].objectives[0].count>a.objectives[0].count);
  s.npcs[0].affinity=-65;
  assert.equal(questLeads(s).some(l=>l.npc==='叶丹师'),false);
});

test('协守宗门根据真实冲突提供查访线索，过时后不再推荐',()=>{
  const s=start();
  s.map.allyId='qixuanmen_gate';
  s.worldPulse=[{kind:'conflict',turn:0,location:'青牛镇',text:'两派弟子因旧怨争执。'}];
  const lead=questLeads(s).find(l=>l.reason.includes('旧怨'));
  assert.equal(lead.faction,'七玄门');
  assert.equal(lead.objectives[0].target,'青牛镇');
  s.turn=7;
  assert.ok(!questLeads(s).some(l=>l.reason.includes('旧怨')));
});

test('未知、不可达、过难、重复、过期委托不入簿，保留其余正文变化',()=>{
  const s=start();
  for(const [type,target,count] of [['deliver','千年仙髓'],['craft','七玄门'],['visit','无尽天外'],['realm','元婴期'],['kill','无名幻兽'],['collect','凝露草',100],['learn','不存在的功法']]){
    const delta=parse([{title:'不可达',objectives:[objective(type,target,count)]}]);
    const out=applyStateDelta(s,{...delta,summary:'其他内容'});
    assert.match(out.events.join(''),/未接取/);
    assert.equal(s.summary,'其他内容');
  }
  const quest={title:'寻路',objectives:[objective('visit','青牛镇')]};
  assert.ok(prepareCommission(s,{...quest,days:1}).reason);
  assert.ok(prepareCommission(s,{...quest,npc:'不存在'}).reason);
  applyStateDelta(s,parse([quest]));
  assert.ok(prepareCommission(s,{...quest,title:'新名字'}).reason);
  assert.equal(s.quests.length,1);
  const n=s.map.nodes.find(n=>n.id==='caixia_wilds');
  assert.ok(prepareCommission(s,{title:'除妖',objectives:[objective('kill',terrain(s,n).beast)]}).quest);
});

for(const [kind,name,expected] of [['artifact','霜河印','equipment'],['jade','照水玉简','manual'],['pill','归云丹','consumable']]){
  test('谢礼只在交付后入包，读档延续回音 · '+kind,()=>{
    let s=start();
    const raw={...questLeads(s)[0],rewards:{stones:999,gift:{kind,name,skillName:'照水诀',bonus:{atk:900}}}};
    const delta=parseEvolutionDelta('character',JSON.stringify({quests:[raw]})).delta;
    applyStateDelta(s,delta);
    const q=s.quests.at(-1);
    assert.match(questRewardText(q.rewards),new RegExp(name));
    assert.equal(q.rewards.stones,60);
    applyStateDelta(s,{itemDefs:[{name,id:'early'}],addItems:[{id:'early',qty:1}]});
    assert.equal(s.customItems.early,undefined);
    addItem(s,'spirit_herb',raw.objectives[0].count);
    s=ensureStateDefaults(JSON.parse(JSON.stringify(s)));
    assert.ok(questAction(s,q.id,'deliver').ok);
    assert.equal(questAction(s,q.id,'deliver').ok,false);
    const item=Object.values(s.customItems).find(i=>i.name===name);
    assert.equal(item.kind,expected);
    assert.equal(s.inventory.find(i=>i.id===item.id).qty,1);
    assert.ok(!s.player.skills.includes('照水诀'));
    assert.equal(s.npcs[0].affinity,10);
    assert.match(commissionContext(ensureStateDefaults(JSON.parse(JSON.stringify(s)))),/叶丹师.*好感/);
  });
}

test('兽潮任务只在胜利平息时结算，过旬未完成则超时',()=>{
  const s=start();
  const lead=questLeads(s).find(l=>l.kind==='event');
  applyStateDelta(s,parse([lead]));
  const q=s.quests.at(-1);
  const copy=structuredClone(s);
  advanceTime(copy,10);
  assert.equal(copy.quests.at(-1).status,'failed');
  s.map.currentId=s.map.nodes.find(n=>n.name===lead.objectives[0].target).id;
  const {encounter}=exploreSite(s,q.eventKey);
  settleSiteHunt(s,encounter,'enemy');
  assert.equal(q.status,'active');
  settleSiteHunt(s,encounter,'player');
  assert.equal(q.status,'done');
});

test('分步演化先合并地点再验收，承诺的玉简不能直接授予功法',()=>{
  const s=start();
  const batch=[];
  const q={title:'勘探',objectives:[objective('explore','隐泉')],rewards:{gift:{kind:'jade',name:'照水玉简',skillName:'照水诀'}}};
  applyStateDelta(s,{...parse([q]),skills:['照水诀']},{commissionBatch:batch});
  applyStateDelta(s,{mapAdd:[{name:'隐泉',type:'wilds'}]},{commissionBatch:batch});
  applyStateDelta(s,{itemDefs:[{name:'照水玉简',id:'fake'}],addItems:[{id:'fake'}]},{commissionBatch:batch});
  applyStateDelta(s,{quests:batch});
  assert.equal(s.quests.at(-1).title,'勘探');
  assert.equal(s.customItems.fake,undefined);
  exploreSite(s,'scan');
  assert.equal(s.quests.at(-1).status,'active');
  const spring=s.map.nodes.find(n=>n.id===s.map.currentId).places.find(p=>p.name==='隐泉');
  assert.ok(enterMapPlace(s,spring.id).ok);
  assert.ok(exploreSite(s,'scan').ok);
  assert.equal(s.quests.at(-1).status,'done');
  assert.ok(!s.player.skills.includes('照水诀'));
});

test('超出摘要容量时优先保留追踪、点名和临期目标',()=>{
  const s=start();
  for(let i=0;i<18;i++) upsertQuest(s,{title:'卷'+i+'章',days:i===2?2:50,objectives:['寻访']});
  s.trackedQuestId=s.quests.find(q=>q.title==='卷0章').id;
  const text=questSnapshot(s,'继续卷1章');
  for(const name of ['卷0章','卷1章','卷2章']) assert.ok(text.includes(name));
});
