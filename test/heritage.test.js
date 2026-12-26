import test from 'node:test';
import assert from 'node:assert/strict';
import {createGameState,applyStateDelta,addItem,countItem,equipItem,ensureStateDefaults,useItem,unequipItem} from '../src/renderer/js/game/state.js';
import {parseStateDelta} from '../src/renderer/js/game/protocol.js';
import {reconcileStory} from '../src/renderer/js/game/story-sync.js';
import {manualSet,relicBond,heritageText} from '../src/renderer/js/game/heritage.js';
import {studyManual,cultivateRelic,temperSkill} from '../src/renderer/js/game/learning.js';
import {getSkillDef} from '../src/renderer/js/game/skills.js';
import {practicedSkill} from '../src/renderer/js/game/skill-practice.js';
import {createBattle,battleAction,battleTools,finishBattle} from '../src/renderer/js/game/battle.js';

const skillName='流霜术',legacy='沧溟宫';
const part = n => ({kind:'jade',skillName,legacy,name:'流霜术残卷',volume:n,volumes:2,id:'vol'+n});
const relic={id:'frost_relic',name:'冰魄印',kind:'artifact',legacy,spiritName:'寒鸦',divineArt:'霜临'};
function start(...defs) {
  const s=createGameState({name:'青岚',rootId:'dual',backgroundId:'rogue'});
  s.flags.autoEquip=false;
  s.inventory=[];
  s.player.skills=[];
  const {delta}=parseStateDelta(JSON.stringify({itemDefs:defs,addItems:defs.map(d=>d.id)}));
  applyStateDelta(s,delta);
  return s;
}
function story(state,narrative) {
  state.turn++;
  const delta={};
  reconcileStory(delta,{state,narrative});
  return applyStateDelta(state,delta);
}
function duel(s) {
  return createBattle(s,{name:'山精',hp:1,maxHp:1,atk:1,def:1,stage:0,realm:0,exp:1,stones:1});
}
test('残卷区分卷次，失败不消耗，正文无法绕过缺卷限制',()=>{
  const s=start(part(1));
  addItem(s,'vol1',1);
  assert.deepEqual(manualSet(s,s.customItems.vol1).missing,[2]);
  assert.equal(studyManual(s,'vol1').ok,false);
  assert.equal(countItem(s,'vol1'),2);
  story(s,'你学会了《流霜术》。');
  assert.equal(s.player.skills.includes(skillName),false);
  applyStateDelta(s,parseStateDelta(JSON.stringify({itemDefs:[part(2)],addItems:['vol2']})).delta);
  assert.ok(studyManual(s,'vol2').ok);
  assert.equal(countItem(s,'vol1'),1);
  assert.equal(countItem(s,'vol2'),0);
  assert.equal(studyManual(s,'vol2').ok,false);
  assert.equal(s.player.transmissions[legacy],skillName);
});

test('神器认主、材料温养、实战唤醒、传承共鸣与读档',()=>{
  let s=start(part(1),part(2),relic);
  assert.ok(studyManual(s,'vol1').ok);
  assert.ok(equipItem(s,relic.id).ok);
  assert.ok(cultivateRelic(s,relic.id,'bind').ok);
  assert.equal(cultivateRelic(s,relic.id,'feed').ok,false);
  addItem(s,'beast_core',2);
  for (let i=0;i<2;i++) assert.ok(cultivateRelic(s,relic.id,'feed').ok);
  const fight=duel(s);
  const tool=battleTools(s,fight,fight.enemy).find(t=>t.id===relic.id);
  assert.match(tool.name,/霜临/);
  battleAction(s,fight,'tool',undefined,'treasure');
  assert.equal(fight.winner,'player');
  assert.match(finishBattle(s,fight).masteryNote,/寒鸦/);
  s=JSON.parse(JSON.stringify(s));
  ensureStateDefaults(s);
  assert.ok(relicBond(s,relic.id).resonating);
  assert.match(heritageText(s),/共鸣/);
  const next=duel(s);
  const upgraded=battleTools(s,next,next.enemy).find(t=>t.id===relic.id);
  assert.equal(upgraded.cost,tool.cost-2);
  assert.ok(upgraded.power>tool.power);
  const cast=battleAction(s,next,'tool',undefined,'treasure');
  assert.ok(cast.events.some(e=>e.reaction==='器灵护主' && e.text.includes('传承共鸣')));
  unequipItem(s,'treasure');
  assert.equal(battleTools(s,next,next.enemy).some(t=>t.id===relic.id),false);
  assert.equal(cultivateRelic(s,relic.id,'feed').ok,false);
});

test('悟道丹仅增强一次有效参悟，药力不能叠服',()=>{
  const s=start({kind:'pill',name:'悟道丹',id:'mind',insight:20});
  addItem(s,'mind',1);
  assert.ok(useItem(s,'mind').ok);
  assert.equal(useItem(s,'mind').ok,false);
  assert.equal(countItem(s,'mind'),1);
  story(s,'你准备修炼《碎星术》。');
  assert.equal(s.player.insightBonus,20);
  story(s,'你参悟《碎星术》。');
  assert.equal(s.player.skillStudy['碎星术'].progress,45);
  story(s,'你参悟《碎星术》。');
  assert.equal(s.player.skillStudy['碎星术'].progress,70);
});

test('炼材淬炼逐重扣除，保留熟练度收益且不改写基础技能',()=>{
  const s=start();
  story(s,'你学会了《流霜术》。');
  const base=getSkillDef(s,skillName);
  const power=base.active.power;
  addItem(s,'beast_core',7);
  for(let i=1;i<=3;i++) assert.ok(temperSkill(s,skillName,'beast_core').ok);
  assert.equal(temperSkill(s,skillName,'beast_core').ok,false);
  assert.equal(countItem(s,'beast_core'),1);
  story(s,'你练习《流霜术》。');
  assert.equal(s.player.skillPractice[skillName].uses,1);
  assert.equal(practicedSkill(s.player,skillName,base).active.power,power+6);
  assert.equal(base.active.power,power);
});
