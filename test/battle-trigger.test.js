import test from 'node:test';
import assert from 'node:assert/strict';
import {storyBattle} from '../src/renderer/js/game/battle-trigger.js';
import {parseEvolutionDelta} from '../src/renderer/js/game/evolution.js';
const state={name:'韩照野',npcs:[{name:'沈衡'}]};
test('漏标交手也能保留演化主敌',()=>{
  for(const line of ['沈衡挥剑刺向韩照野的咽喉。','沈衡拔剑。[[交手]]','沈衡长剑出鞘。【交手】','沈衡现身。\n[[交手]]']){
    const hit=storyBattle(state,'继续',line);
    assert.equal(hit.encounter.name,'沈衡');
    assert.ok(!hit.prose.includes('交手'));
    assert.equal(parseEvolutionDelta('character','{"encounter":{"name":"沈衡","tier":2}}',{battlePending:!!hit}).delta.encounter.tier,2);
  }
  assert.equal(storyBattle(state,'继续','妖狼朝你扑来！').encounter.name,'妖狼');
  assert.ok(storyBattle(state,'进入战斗','对手拔剑。'));
});
test('回忆、邀请、选项、战报不重开',()=>{
  for(const line of ['你回忆起妖狼扑向你的那一刻。','沈衡道：“明日可愿切磋？”','你远观两人战斗。','远处两派的战斗正式打响。','你停步。\n【抉择】\n1. 进入战斗 [[交手]]','沈衡并未挥剑刺向你。','战斗开始。双方各自收手。']){
    assert.equal(storyBattle(state,'继续',line),null);
  }
  assert.equal(storyBattle(state,'继续','妖狼朝你扑来！',{}),null);
});
