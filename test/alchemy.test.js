import test from 'node:test';
import assert from 'node:assert/strict';
import { createGameState, ensureStateDefaults, addItem, countItem, useItem, advanceTime } from '../src/renderer/js/game/state.js';
import { furnace, registerFormula, formulas, pillDef, grades } from '../src/renderer/js/game/alchemy.js';
import { CRAFT_RECIPES, craftItem } from '../src/renderer/js/game/economy.js';
import { breakthroughInfo } from '../src/renderer/js/game/breakthrough.js';
import { createBattle, battleAction } from '../src/renderer/js/game/battle.js';
import { meditateRest } from '../src/renderer/js/game/location-actions.js';

function start() {
  const s=createGameState({name:'丹师',rootId:'dual',backgroundId:'sect',gender:'女'});
  s.player.stones=500;
  addItem(s,'spirit_herb',30);
  addItem(s,'beast_core',20);
  return s;
}
test('控火概率守恒、额外投药和灵石按批量扣除',()=>{
  const s=start();
  for(const fire of [0,1,2]) for(const main of [0,1]) for(const finish of [0,1]) for(const refine of [0,1]){
    const odds=furnace(s,CRAFT_RECIPES[0],{fire,main,finish,refine}).odds;
    assert.ok(Object.values(odds).every(n=>n>=0));
    assert.ok(Math.abs(Object.values(odds).reduce((a,b)=>a+b,0)-1)<1e-8);
    assert.equal(odds.cloud>0,fire===2 && finish===1);
  }
  s.player.stones=37;
  const herbs=countItem(s,'spirit_herb');
  assert.equal(craftItem(s,'craft_heal',5,{main:0,fire:2,finish:1,refine:1}).times,2);
  assert.equal(s.player.stones,1);
  assert.equal(countItem(s,'spirit_herb'),herbs-6);
});
test('自创丹方存档、万物谱、服药、清毒和耐药消退',()=>{
  const s=start();
  const raw={name:'青霄归元丹',type:'heal',main:'beast_core',value:99999};
  assert.ok(registerFormula(s,raw).ok);
  assert.equal(registerFormula(s,raw).ok,false);
  assert.ok(s.codex.some(e=>e.kind==='formula' && e.name===raw.name));
  const next=JSON.parse(JSON.stringify(s));
  ensureStateDefaults(next);
  const recipe=formulas(next)[0];
  assert.equal(recipe.value,63);
  const {item}=craftItem(next,recipe.id);
  next.player.hp=1;
  assert.ok(useItem(next,item.id).ok);
  assert.equal(next.player.pillToxicity,6);
  assert.equal(next.player.pillTolerance[item.id],5);
  const clean=craftItem(next,'craft_detox',2).item.id;
  assert.ok(useItem(next,clean).ok);
  assert.equal(next.player.pillToxicity,0);
  assert.equal(useItem(next,clean).ok,false);
  assert.equal(countItem(next,clean),1);
  advanceTime(next,1);
  assert.ok(!next.player.pillTolerance[item.id]);
  next.player.pillToxicity=18;
  assert.ok(meditateRest(next).ok);
  assert.ok(next.player.pillToxicity<=10);
});
test('品阶药效、清毒丹基准、突破与斗法结算',()=>{
  const s=start();
  const recipe=id=>CRAFT_RECIPES.find(r=>r.id===id);
  assert.equal(pillDef(recipe('craft_detox'),'superior').effect.detox,39);
  assert.deepEqual(Object.keys(grades).map(q=>pillDef(recipe('craft_heal'),q).effect.heal),[32,45,59,72,90,113]);
  const pill=pillDef(recipe('craft_break'),'veins');
  s.customItems[pill.id]=pill;
  addItem(s,pill.id);
  assert.equal(breakthroughInfo(s,{useElixir:true}).elixir,36);
  const b=createBattle(s,{name:'木桩',hp:999,maxHp:999,realm:0,stage:0,atk:0,def:0,agi:0,tier:0});
  b.playerHp=1;
  addItem(s,'heal_pill');
  battleAction(s,b,'item',null,'heal_pill');
  assert.equal(s.player.pillToxicity,6);
  assert.equal(s.player.pillTolerance.heal_pill,5);
});
