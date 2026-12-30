import test from 'node:test';
import assert from 'node:assert/strict';
import { createGameState, applyStateDelta, upsertNpc, ensureStateDefaults } from '../src/renderer/js/game/state.js';
import { parseEvolutionDelta, buildEvolutionMessages } from '../src/renderer/js/game/evolution.js';
import { present, turnMessages } from '../src/renderer/js/game/npc-turn.js';
import { npcAtPlayerLocation, canInteract, talkToNpc, learnFromNpc } from '../src/renderer/js/game/npc-actions.js';
import { canWitness } from '../src/renderer/js/game/relic-history.js';
import { settleScene, sceneLocation } from '../src/renderer/js/game/npc-scene.js';

const start = () => createGameState({name:'方越',gender:'男',rootId:'dual',backgroundId:'rogue',startSceneId:'qixuanmen_gate'});
function add(s, name, location) {
  upsertNpc(s,{name,location});
  return s.npcs.find(n => n.name === name);
}
function check(s, n, here) {
  for (const fn of [present,npcAtPlayerLocation,canWitness]) assert.equal(fn(s,n),here,fn.name + ' ' + n.name);
  const context = JSON.parse(turnMessages(s,n,s.time,n.name+'看见一封密信。')[1].content);
  assert.equal(context.在场,here);
  if (!here) assert.equal(context.相关片段,undefined);
}
test('推测地点、回忆、传音、对话内的人名均不能作为到场依据',()=>{
  const s=start(), a=add(s,'沈衡'), b=add(s,'柳青','山下');
  applyStateDelta(s,{},{narrative:'你想起沈衡走来时的笑容。柳青传音道：「沈衡走进了大殿。」'});
  check(s,a,false);
  check(s,b,false);
  assert.equal(sceneLocation(s,a),'行踪未明');
  applyStateDelta(s,{},{narrative:'【沈衡（轻声）】「柳青来了么？」'});
  check(s,a,true);
  check(s,b,false);
});
test('同地告别、存读档、重逢和同回合折返按最后一次明确动作结算',()=>{
  const s=start(), n=add(s,'沈衡',s.location);
  applyStateDelta(s,{},{narrative:'沈衡并未离开。'});
  check(s,n,true);
  applyStateDelta(s,{},{narrative:'沈衡拱手，转身离去。'});
  check(s,n,false);
  const saved=ensureStateDefaults(JSON.parse(JSON.stringify(s)));
  const a=saved.npcs.find(x=>x.name===n.name);
  check(saved,a,false);
  assert.match(sceneLocation(saved,a),/离场/);
  applyStateDelta(saved,{},{narrative:'你听说沈衡回来了。'});
  check(saved,a,false);
  applyStateDelta(saved,{},{narrative:'沈衡推门而入。沈衡御剑而去。沈衡又折返回来。'});
  check(saved,a,true);
});
test('地点不按子串匹配，同行与死亡状态优先，子地点须唯一',()=>{
  const s=start(), n=add(s,'沈衡','青云镇外');
  s.location='青云镇';
  check(s,n,false);
  s.location='七玄门 · 藏经阁';
  n.location='七玄门';
  check(s,n,false);
  n.location='七玄门/藏经阁';
  check(s,n,true);
  n.location='藏经阁';
  s.map.nodes=[{name:'七玄门',places:[{name:'藏经阁'}]}];
  check(s,n,true);
  s.map.nodes.push({name:'青云门',places:[{name:'藏经阁'}]});
  check(s,n,false);
  n.companion=true;
  check(s,n,true);
  n.dead=true;
  assert.equal(present(s,n),false);
});
test('名称最长匹配，称呼有歧义时不猜，目送者不被当成离场者',()=>{
  const s=start(), a=add(s,'沈衡',s.location), b=add(s,'沈衡之',s.location);
  a.alias=b.alias='师兄';
  settleScene(s,'师兄离开了。');
  check(s,a,true); check(s,b,true);
  settleScene(s,'沈衡目送沈衡之离去。');
  check(s,a,true); check(s,b,false);
  b.alias='玄清子';
  settleScene(s,'【玄清子】「我回来了。」');
  check(s,b,true);
});
test('分路演化保留布尔值，按最终地点落位，换地图前的发言人不会跟来',()=>{
  const s=start(), origin=s.location, reports=[];
  const a=add(s,'沈衡',origin), b=add(s,'柳青','山下');
  const story='【沈衡】「一路平安。」你来到青云镇。';
  const {delta}=parseEvolutionDelta('character','{"npcs":[{"name":"柳青","present":true},{"name":"沈衡","present":"false"}]}');
  assert.equal(delta.npcs[0].present,true);
  assert.equal(delta.npcs[1].present,undefined);
  applyStateDelta(s,delta,{narrative:story,sceneReports:reports});
  assert.equal(b.location,'山下');
  s.location='青云镇';
  settleScene(s,story,reports,origin);
  check(s,b,true); check(s,a,false);
  const msgs=buildEvolutionMessages('character',{state:s,input:'',narrative:story});
  assert.match(JSON.stringify(msgs),/在场人物：柳青。离场人物：沈衡/);
  const away=parseEvolutionDelta('character','{"npcs":[{"name":"柳青","present":false}]}').delta;
  applyStateDelta(s,away,{narrative:'【柳青】「慢走。」'});
  check(s,b,false);
});

test('离场后不能当面交谈或请教，传音与转述不召回，重逢后可互动',()=>{
  const s=start(), n=add(s,'沈衡',s.location);
  settleScene(s,'【沈衡】「告辞。」转身离去。');
  check(s,n,false);
  assert.equal(canInteract(s,n,'talk'),false);
  assert.match(talkToNpc(s,n).message,/不在场/);
  assert.equal(learnFromNpc(s,n).ok,false);
  settleScene(s,'一枚传音符亮起。\n【沈衡】「听说你到了？」');
  check(s,n,false);
  settleScene(s,'沈衡离开后，又折返回来。');
  check(s,n,true);
  assert.equal(talkToNpc(s,n).ok,true);
});
test('离场保留实际去向，新位置与临时离场标记不冲突',()=>{
  const s=start(), n=add(s,'沈衡',s.location), origin=s.location;
  applyStateDelta(s,{npcs:[{name:n.name,present:false}]});
  check(s,n,false);
  applyStateDelta(s,{npcs:[{name:n.name,location:'青云镇',present:false}]});
  assert.equal(sceneLocation(s,n),'青云镇');
  s.location='青云镇';
  check(s,n,true);
  applyStateDelta(s,{npcs:[{name:n.name,location:origin}]});
  check(s,n,false);
  s.location=origin;
  check(s,n,true);
});

test('同称不推断亲历，同行者也不可读取独白，未知去向不沿用旧地见闻',()=>{
  const s=start(),a=add(s,'沈衡',s.location),b=add(s,'沈明',s.location);
  a.alias=b.alias='沈师兄';
  const context=story=>JSON.parse(turnMessages(s,a,s.time,story)[1].content);
  assert.equal(context('沈师兄收起药草。').相关片段,undefined);
  a.companion=true;
  assert.equal(context('方越心中暗忖此事。沈衡移开茶盏。系统面板亮起。').相关片段,'沈衡移开茶盏');
  a.companion=false;
  a.sceneAbsentAt=s.location;
  s.worldPulse=[{location:s.location,text:'有人揭榜'}];
  assert.deepEqual(context('').当地见闻,[]);
});
