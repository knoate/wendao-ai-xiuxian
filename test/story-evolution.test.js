import test from 'node:test';
import assert from 'node:assert/strict';
import { createGameState, applyStateDelta, countItem, processHerb, advanceTime, useItem, ensureStateDefaults } from '../src/renderer/js/game/state.js';
import { parseEvolutionDelta } from '../src/renderer/js/game/evolution.js';
import { extractLearnedSkills, skillRole } from '../src/renderer/js/game/skills.js';
import { reconcileStory } from '../src/renderer/js/game/story-sync.js';
import { studyManual } from '../src/renderer/js/game/learning.js';
import { breakthroughInfo } from '../src/renderer/js/game/breakthrough.js';
import { battleTools, createBattle, battleAction } from '../src/renderer/js/game/battle.js';

function start() {
  const state = createGameState({name:'青岚',rootId:'dual',backgroundId:'rogue'});
  state.flags.autoEquip = false;
  state.inventory = [];
  state.player.realm = 0;
  return state;
}
function settle(state,narrative,raw={},stage='items') {
  const {delta} = parseEvolutionDelta(stage,JSON.stringify(raw),{customItems:state.customItems});
  const notes = reconcileStory(delta,{state,narrative},stage);
  applyStateDelta(state,delta);
  return notes;
}
function grant(state,defs) {
  settle(state,'你收下一只储物袋。',{itemDefs:defs,addItems:defs.map(d=>({id:d.id,qty:1}))});
}

test('旧分类批量入库，按境界限制词条并保留药龄与来历',()=>{
  const s=start();
  grant(s,[{id:'blade_q',name:'青霜剑',kind:'weapon',bonus:{atk:999},affix:'轻灵',rarity:'rare'},
    {id:'dew_q',name:'凝露丹',kind:'pill'},{id:'grass_q',name:'玉露灵芝',kind:'herb',years:300,source:'寒潭'},
    {id:'disc_q',name:'四象阵盘',kind:'array'}]);
  assert.equal(s.inventory.length,4);
  assert.equal(s.customItems.blade_q.quality,'fine');
  assert.deepEqual(s.customItems.blade_q.bonus,{atk:4,agi:1});
  assert.equal(s.customItems.disc_q.slot,'treasure');
  ensureStateDefaults(s);
  assert.equal(s.customItems.grass_q.source,'寒潭');
  assert.equal(s.customItems.grass_q.years,300);
  assert.equal(s.customItems.grass_q.acquired.turn,s.turn);
  assert.ok(processHerb(s,'grass_q').ok);
  assert.equal(countItem(s,'spirit_herb'),2);
  assert.equal(countItem(s,'grass_q'),0);
  assert.equal(processHerb(s,'grass_q').ok,false);
});

test('正文显式交割自动补漏，别名、数量冲突与库存不足均校验',()=>{
  const s=start();
  settle(s,'你获得两枚疗伤丹、三株凝露草和一柄寒梅剑。',{addItems:[{id:'heal_pill',qty:5}]});
  assert.equal(countItem(s,'heal_pill'),2);
  assert.equal(countItem(s,'spirit_herb'),3);
  assert.equal(s.inventory.length,3);
  const before=s.player.stones;
  settle(s,'你卖出一枚疗伤丹。你获得十枚灵石。',{itemDefs:[{id:'alias',kind:'pill',name:'疗伤丹'}],removeItems:['alias']});
  assert.equal(countItem(s,'heal_pill'),1);
  assert.equal(s.player.stones,before+10);
  assert.ok(settle(s,'你卖出五枚疗伤丹。你获得十枚灵石。').length);
  assert.equal(s.player.stones,before+10);
  settle(s,'师兄获得三枚疗伤丹。你准备买下一柄落日剑。');
  assert.equal(countItem(s,'heal_pill'),1);
  assert.equal(s.inventory.length,3);
});

test('丹药同时恢复两项，丹毒随日期消退，突破可选自定义丹药',()=>{
  const s=start();
  grant(s,[{id:'dual_q',kind:'pill',name:'阴阳丹',effect:{heal:20,spirit:10},toxicity:7},
    {id:'break_q',kind:'pill',name:'凝境丹',effect:{breakthrough:12}}]);
  s.player.hp=s.player.spirit=1;
  assert.ok(useItem(s,'dual_q').ok);
  assert.ok(s.player.hp>1 && s.player.spirit>1);
  assert.equal(s.player.pillToxicity,7);
  assert.equal(countItem(s,'dual_q'),0);
  advanceTime(s,1);
  assert.equal(s.player.pillToxicity,2);
  assert.equal(breakthroughInfo(s,{useElixir:true}).elixir,6);
});

test('玉简研习后才学会，生成符箓可在斗法中消耗',()=>{
  const s=start();
  grant(s,[{id:'jade_q',kind:'book',name:'碎玉指玉简',skillName:'碎玉指'},
    {id:'frost_q',kind:'talisman',name:'碎冰符'}]);
  assert.ok(!s.player.skills.includes('碎玉指'));
  assert.ok(studyManual(s,'jade_q').ok);
  assert.ok(s.player.skills.includes('碎玉指'));
  const battle=createBattle(s,{name:'石兽',hp:100,maxHp:100,atk:1,def:1,realm:0,stage:0});
  assert.ok(battleTools(s,battle,battle.enemy).some(t=>t.key==='frost_q'));
  battleAction(s,battle,'tool',undefined,'frost_q');
  assert.equal(countItem(s,'frost_q'),0);
});

test('失败、旁观、敌人学成和购买秘籍都不能误学',()=>{
  for (const text of ['研读《流云剑法》\n你未能掌握《流云剑法》。','柳七学会了流云剑法。','你目睹敌人施展流云剑法。','你买下《流云剑法》秘籍。']) {
    assert.deepEqual(extractLearnedSkills(text),[]);
    const s=start();
    settle(s,text,{skills:['流云剑法'],skillDefs:[{name:'流云剑法',kind:'attack'}]},'character');
    assert.ok(!s.player.skills.includes('流云剑法'));
  }
});

test('明确学成时补齐辅助技能、功法与被动，避免重学覆盖',()=>{
  const s=start();
  const skillDefs=[{name:'青莲回春术',kind:'support',desc:'恢复气血'},{name:'玄水诀',kind:'art'},{name:'踏霜步',kind:'passive'}];
  settle(s,'你学会了《青莲回春术》。你掌握了玄水诀。青岚终于领悟《踏霜步》。',{skillDefs},'character');
  assert.equal(skillRole(s.customSkills['青莲回春术']),'support');
  assert.equal(s.customSkills['青莲回春术'].mechanic,'heal');
  assert.ok(s.customSkills['玄水诀'].passive.spirit);
  assert.ok(s.customSkills['踏霜步'].passive.def);
  settle(s,'你学会了《青莲回春术》。',{skillDefs:[{name:'青莲回春术',kind:'attack'}]},'character');
  assert.equal(s.customSkills['青莲回春术'].mechanic,'heal');
  settle(s,'你终于学会了火弹术。',{},'character');
  assert.ok(s.player.skills.includes('火弹术'));
});

test('同回合领悟两门术法，旧物品标识冲突和零数量不误入账',()=>{
  const s=start();
  settle(s,'你领悟《寒霜诀》与《流云剑法》。',{},'character');
  assert.ok(s.player.skills.includes('寒霜诀'));
  assert.ok(s.player.skills.includes('流云剑法'));
  grant(s,[{id:'old_q',kind:'material',name:'墨云砂'}]);
  settle(s,'你打开储物袋。',{itemDefs:[{id:'old_q',name:'异名砂',kind:'material'}],
    addItems:[{id:'old_q',qty:3},{id:'heal_pill',qty:0}]});
  assert.equal(countItem(s,'old_q'),1);
  assert.equal(countItem(s,'heal_pill'),0);
});
