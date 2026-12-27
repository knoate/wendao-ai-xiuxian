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

import {confirmedSkillDelta} from '../src/renderer/js/game/state.js';

test('无结构化增量时按正文动态习得并入库，普通与分阶段一致',()=>{
  for(const staged of [false,true]){
    const s=start();
    turn(s,'你已经掌握了“青冥剑诀”。青岚学会了碎玉指。你将《御风诀》修炼至入门。你终于领悟了《九天惊雷斩》。【习得技能：御雷真解】',{},staged);
    for(const name of ['青冥剑诀','碎玉指','御风诀','九天惊雷斩','御雷真解']){
      assert.ok(s.player.skills.includes(name),name);
      assert.ok(getSkillDef(s,name));
    }
    assert.equal(s.player.skills.length,5);
    assert.ok(getSkillDef(s,'九天惊雷斩').active);
  }
});

test('角色演化失败只恢复明确学成项，重试不重复，门槛不绕过',()=>{
  const s=start();
  const story='你习得了《踏雪无痕》。你反复修炼《霜河术》。你学会了《天雷术》，此法须筑基。';
  applyStateDelta(s,confirmedSkillDelta(s,story));
  assert.deepEqual(s.player.skills,['踏雪无痕']);
  assert.equal(s.player.skillStudy['霜河术'],undefined);
  assert.match(studyText(s),/筑基/);
  turn(s,story);
  assert.deepEqual(s.player.skills,['踏雪无痕']);
  assert.equal(s.player.skillStudy['霜河术'].progress,40);
});

test('旧版已迁移存档能补回超过三门，不重放用户意图和旁人行为',()=>{
  const s=start();
  delete s.flags.storySkills75;
  s.flags.autoSkillsMigrated=true;
  s.history=[{role:'user',content:'我学会了《魔影步》。'},
    {role:'assistant',content:'沈衡凝神片刻，终于学会了《青木术》。师尊说：“我学会了《剑心诀》。”你尚未掌握《冰心术》。'},
    {role:'assistant',content:'你学会了《赤火拳》。你习得《流云刀》。你学会了碎玉指。你学会了《青冥剑诀》。'}];
  ensureStateDefaults(s);
  ensureStateDefaults(s);
  assert.deepEqual(s.player.skills,['赤火拳','流云刀','碎玉指','青冥剑诀']);
  assert.equal(s.skillHistory.length,4);
});

const thunderReceipt={
  exp:8,spirit:-20,skills:['裂空雷指'],
  skillDefs:[{name:'裂空雷指',kind:'active',element:'thunder',power:35,cost:18,mechanic:'sunder',hits:1,
    choreography:{circle:'rune',path:'straight',residue:'embers',accent:'#B8A6FF'}}],
  memoryAdd:[{kind:'event',text:'韩照野在洞府内成功参悟并入门杀伐术法「裂空雷指」，且手少阴心经经雷力淬炼更加坚韧。'}]
};
test('角色演化明确给出新招，正文只写效果也应完整入库',()=>{
  for(const staged of [true,false]){
    const s=start();
    s.name='韩照野';
    s.turn=22;
    const result=turn(s,'洞府之中，紫电凝于指端，破空而出。',thunderReceipt,staged);
    assert.ok(result.changes.includes('习得技能「裂空雷指」'));
    const def=getSkillDef(s,'裂空雷指');
    assert.deepEqual(def.active,{power:35,cost:18});
    assert.equal(def.mechanic,'sunder');
    assert.equal(def.choreography.circle,'rune');
    assert.deepEqual(s.player.skills,['裂空雷指']);
  }
});
test('旧档仅存事件记忆也能补学，保留回合与灵力，不重复结算',()=>{
  const s=start();
  s.name='韩照野';
  delete s.flags.storySkills76;
  s.turn=22;
  applyStateDelta(s,{memoryAdd:thunderReceipt.memoryAdd});
  s.turn++;
  s.player.spirit=11;
  const spirit=s.player.spirit;
  ensureStateDefaults(s);
  ensureStateDefaults(s);
  assert.deepEqual(s.player.skills,['裂空雷指']);
  assert.equal(s.skillHistory.at(-1).turn,22);
  assert.equal(s.player.spirit,spirit);
  assert.equal(getSkillDef(s,'裂空雷指').mechanic,'sunder');
});
test('同样的校验适用于任意新技能，不覆盖模型给出的设计',()=>{
  const s=start();
  turn(s,'湖面出现一道冰痕。',{skills:['寒湖引'],skillDefs:[{name:'寒湖引',kind:'active',element:'ice',power:26,cost:12}]});
  assert.ok(s.player.skills.includes('寒湖引'));
  assert.equal(getSkillDef(s,'寒湖引').active.cost,12);
  turn(s,'山风渐止。',{memoryAdd:[{kind:'event',text:'青岚在山中成功习得「归风掌」。'}]});
  assert.ok(s.player.skills.includes('归风掌'));
  turn(s,'你尚未掌握「寒霜剑」。',{skills:['寒霜剑'],skillDefs:[{name:'寒霜剑',kind:'active'}]});
  assert.ok(!s.player.skills.includes('寒霜剑'));
});
