import test from 'node:test';
import assert from 'node:assert/strict';
import { createGameState, ensureStateDefaults, applyStateDelta } from '../src/renderer/js/game/state.js';
import { parseEvolutionDelta } from '../src/renderer/js/game/evolution.js';
import { parseStateDelta } from '../src/renderer/js/game/protocol.js';
import { reconcileStory } from '../src/renderer/js/game/story-sync.js';
import { practiceOf } from '../src/renderer/js/game/skill-practice.js';
import { effectForSkill, getSkillDef } from '../src/renderer/js/game/skills.js';
import { studyText } from '../src/renderer/js/game/story-study.js';

function start() {
  const state = createGameState({name:'青岚',rootId:'dual',backgroundId:'rogue'});
  state.player.realm=0;
  state.player.skills=[];
  state.player.rootElements=['wood','fire'];
  return state;
}

function turn(state,narrative,raw={},staged=true) {
  const text=JSON.stringify(raw);
  const {delta}=staged ? parseEvolutionDelta('character',text) : parseStateDelta(text);
  reconcileStory(delta,{state,narrative},staged?'character':'all');
  return applyStateDelta(state,delta);
}

test('未入门时保存设计，同一回合重试不叠加，跨存档继续至入门',()=>{
  let s=start();
  const action='你反复研习《霜河术》，已略有心得。';
  const seed={study:[{name:'霜河术',kind:'attack',desc:'冰冻全体敌人',power:25,hits:8,progress:100}]};
  turn(s,action,seed);
  turn(s,action,seed);
  assert.equal(s.player.skillStudy['霜河术'].progress,40);
  assert.ok(!s.player.skills.includes('霜河术'));
  s=JSON.parse(JSON.stringify(s));
  ensureStateDefaults(s);
  s.turn++;
  turn(s,action,{},false);
  assert.match(studyText(s),/80%/);
  s.turn++;
  turn(s,'你继续研习《霜河术》，仍差一线。');
  assert.match(studyText(s),/99%/);
  s.turn++;
  turn(s,action);
  assert.equal(studyText(s),'无');
  const d=getSkillDef(s,'霜河术');
  assert.equal(d.mechanic,'freeze');
  assert.equal(d.hits,3);
  assert.equal(d.target,'all');
  assert.equal(effectForSkill(s,'霜河术').visual,'frostNova');
  assert.ok(d.cooldown>=3);
});

test('境界、灵根和前置技能不足时禁止提前授予，达标后可继续',()=>{
  const s=start();
  turn(s,'你学会了《天雷术》。此法须筑基，具雷灵根并掌握引雷诀。',{
    skillDefs:[{name:'天雷术',minRealm:'筑基',root:'thunder',prerequisite:'引雷诀'}]});
  assert.match(studyText(s),/筑基.*雷灵根.*引雷诀/);
  assert.equal(getSkillDef(s,'天雷术'),null);
  s.turn++;
  turn(s,'你学会了《天雷术》。');
  assert.equal(s.player.skills.length,0);
  s.player.realm=1;
  s.player.rootElements=['thunder'];
  s.player.skills.push('引雷诀');
  s.turn++;
  turn(s,'你研习《天雷术》。');
  assert.ok(s.player.skills.includes('天雷术'));
});

test('正文修习与战斗共享熟练度，失败、旁观和重复提交不计入',()=>{
  const s=start();
  turn(s,'你学会了《火弹术》。');
  s.turn++;
  for (const text of ['你准备练习《火弹术》。','你目睹敌人修炼《火弹术》。','你苦练《火弹术》却毫无进展。','柳七练习《火弹术》。']) {
    turn(s,text,{study:[{name:'火弹术',progress:100}]});
  }
  assert.equal(practiceOf(s.player,'火弹术').uses,0);
  for(let i=0;i<3;i++){
    s.turn++;
    turn(s,'你反复练习《火弹术》。');
    turn(s,'你反复练习《火弹术》。');
  }
  assert.equal(practiceOf(s.player,'火弹术').uses,6);
  assert.ok(practiceOf(s.player,'火弹术').memory);
});

test('变异须满足悟法阁熟练度，融合继承双亲，主法不被覆盖',()=>{
  const s=start();
  turn(s,'你学会了《火弹术》。你掌握了《霜河术》。');
  const raw={skillDefs:[{name:'赤焰术',kind:'active',parents:['火弹术'],power:40}]};
  s.turn++;
  turn(s,'你推演《火弹术》，领悟《赤焰术》。',raw);
  assert.match(studyText(s),/登堂入室/);
  s.player.skillPractice={'火弹术':{uses:6}};
  s.turn++;
  turn(s,'你继续研习《赤焰术》。');
  assert.deepEqual(getSkillDef(s,'赤焰术').lineage.parents,['火弹术']);
  s.turn++;
  turn(s,'你融合《火弹术》和《霜河术》，领悟《寒焰术》。',
    {skillDefs:[{name:'寒焰术',parents:['火弹术','霜河术']}]},false);
  const d=getSkillDef(s,'寒焰术');
  assert.equal(d.element,'fire');
  assert.equal(d.lineage.echo,'ice');
  assert.equal(getSkillDef(s,'火弹术').lineage,undefined);
});

test('正文技能自动匹配治疗、护盾、持续伤害和显式特效',()=>{
  const s=start();
  const skillDefs=[{name:'甘霖术',desc:'治愈自身'},{name:'金钟术',desc:'凝聚护盾'},
    {name:'焚风术',desc:'灼烧目标',visual:'flamePillar'}];
  turn(s,'你领悟《甘霖术》。你习得《金钟术》。你掌握了《焚风术》。',{skillDefs});
  assert.equal(getSkillDef(s,'甘霖术').mechanic,'heal');
  assert.equal(getSkillDef(s,'金钟术').mechanic,'shield');
  assert.equal(getSkillDef(s,'焚风术').mechanic,'burn');
  assert.equal(effectForSkill(s,'焚风术').visual,'flamePillar');
});

test('不替他人修炼，缺少来源时不凭空授予融合技',()=>{
  const s=start();
  turn(s,'你学会了《火弹术》。你掌握了《霜河术》。');
  s.turn++;
  turn(s,'你指点柳七练习《火弹术》。你看见他修炼《霜河术》。');
  assert.equal(practiceOf(s.player,'火弹术').uses,0);
  assert.equal(practiceOf(s.player,'霜河术').uses,0);
  s.turn++;
  turn(s,'你融合两门功法，领悟《寒焰术》。');
  assert.ok(!s.player.skills.includes('寒焰术'));
  s.turn++;
  turn(s,'你融合《火弹术》和《霜河术》，领悟《寒焰术》。');
  assert.deepEqual(getSkillDef(s,'寒焰术').lineage.parents,['火弹术','霜河术']);
});
