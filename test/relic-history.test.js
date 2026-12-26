import test from 'node:test';
import assert from 'node:assert/strict';
import {createGameState,applyStateDelta,ensureStateDefaults,equipItem,countItem,removeItem} from '../src/renderer/js/game/state.js';
import {parseStateDelta} from '../src/renderer/js/game/protocol.js';
import {talkToNpc} from '../src/renderer/js/game/npc-actions.js';
import {studyManual,recoverVolume} from '../src/renderer/js/game/learning.js';
import {appraise,recognize,ambush,settleHunt,conceal,relicContext,anomalies,repair,lineageTree,chronicle} from '../src/renderer/js/game/relic-history.js';

function start() {
  const s=createGameState({name:'青岚',rootId:'dual',backgroundId:'rogue'});
  s.flags.autoEquip=false;
  s.location='白石镇';
  s.npcs=[{name:'柳七',location:s.location,affinity:-50,relationship:'敌视'},
    {name:'许青',location:s.location,affinity:45,relationship:'亲近'}];
  const itemDefs=[{name:'云光镜',id:'mirror',kind:'artifact',legacy:'云光宗'},
    {name:'云光术上卷',id:'part',kind:'jade',volume:1,volumes:2,skillName:'云光术',legacy:'云光宗'}];
  applyStateDelta(s,parseStateDelta(JSON.stringify({itemDefs,addItems:['mirror','part']})).delta);
  return s;
}

test('鉴定永久生效且不可重复，剧情、装备和读档保留来历',()=>{
  let s=start();
  const base=s.customItems.mirror.bonus.def;
  assert.ok(appraise(s,'mirror').ok);
  assert.equal(s.customItems.mirror.bonus.def,base+2);
  assert.ok(equipItem(s,'mirror').ok);
  s=JSON.parse(JSON.stringify(s));
  ensureStateDefaults(s);
  assert.equal(appraise(s,'mirror').ok,false);
  assert.equal(s.customItems.mirror.bonus.def,base+2);
  assert.match(relicContext(s),/护身暗纹/);
  assert.deepEqual(s.relicRecords.filter(e=>e.id==='mirror').map(e=>e.action),['剧情获得','鉴定','装备']);
});
test('交谈仅识别佩戴的珍宝，异地人物不会凭空得知',()=>{
  const s=start();
  const enemy=s.npcs[0];
  talkToNpc(s,enemy);
  assert.equal(s.relicWitnesses,undefined);
  equipItem(s,'mirror');
  s.turn++;
  talkToNpc(s,enemy);
  assert.equal(s.relicWitnesses.length,1);
  assert.equal(s.relicHunt,undefined);
  s.npcs[1].location='别处';
  assert.equal(recognize(s,s.npcs[1],'part',true),'');
  assert.match(relicContext(s),/柳七曾见云光镜/);
});
test('示宝引起追踪，留出回合隐匿，异地伏击只结算一次',()=>{
  const s=start();
  assert.match(recognize(s,s.npcs[0],'mirror',true),/跟踪/);
  s.location='荒野';
  s.turn++;
  assert.equal(ambush(s),null);
  s.turn++;
  const fight=ambush(s);
  assert.equal(fight.name,'夺宝客');
  assert.equal(settleHunt(s,99,'误结算'),'');
  assert.ok(settleHunt(s,fight.huntTurn,'击退夺宝客'));
  assert.equal(ambush(s),null);
  assert.equal(countItem(s,'mirror'),1);
  assert.equal(settleHunt(s,fight.huntTurn,'重算'),'');
});
test('隐匿、失去宝物或关系转好会解除追踪',()=>{
  for(const action of [s=>conceal(s),s=>removeItem(s,'mirror'),s=>Object.assign(s.npcs[0],{relationship:'亲近',affinity:50})]) {
    const s=start();
    recognize(s,s.npcs[0],'mirror',true);
    action(s);
    s.location='荒野';
    s.turn+=3;
    assert.equal(ambush(s),null);
    assert.ok(!s.relicHunt);
  }
});
test('挚友指路，携原卷抵达后寻回缺卷，合卷研习且不可重领',()=>{
  const s=start();
  s.map.nodes=[{name:'荒塚',discovered:false},{name:'青云观',discovered:true}];
  assert.match(recognize(s,s.npcs[1],'part',true),/青云观/);
  assert.equal(recoverVolume(s).ok,false);
  s.location='青云观 · 偏殿';
  assert.ok(recoverVolume(s).ok);
  assert.equal(recoverVolume(s).ok,false);
  assert.ok(studyManual(s,'part').ok);
  assert.ok(s.player.skills.includes('云光术'));
});
test('复原只采信历史快照，不添加库存或凭空造法，传承谱可终止循环',()=>{
  const s=start();
  applyStateDelta(s,{skills:['回风术']});
  delete s.customSkills['回风术'];
  delete s.customItems.mirror;
  s.player.skills.push('无谱失传术');
  const before=JSON.stringify(s.inventory);
  assert.equal(anomalies(s).filter(e=>e.fix).length,2);
  assert.equal(repair(s).length,2);
  assert.equal(JSON.stringify(s.inventory),before);
  assert.equal(s.customItems.mirror.name,'云光镜');
  assert.equal(s.customSkills['无谱失传术'],undefined);
  s.customSkills['回风术'].lineage={parents:['回风术']};
  assert.match(lineageTree(s,'回风术'),/止/);
  assert.equal(repair(s).length,0);
  for(let i=0;i<200;i++) chronicle(s,'mirror','追记');
  assert.equal(s.relicRecords.length,180);
});
