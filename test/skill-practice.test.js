import test from 'node:test';
import assert from 'node:assert/strict';
import { createGameState, ensureStateDefaults } from '../src/renderer/js/game/state.js';
import { createSkillDef } from '../src/renderer/js/game/skills.js';
import { createBattle, battleAction, finishBattle, previewStrike } from '../src/renderer/js/game/battle.js';
import { skillGrade, draftNameError, withAppearance } from '../src/renderer/js/game/skill-workshop.js';
import {
  practiceOf, practicedSkill, recordPractice, settlePractice, inheritSkill, domainBonus
} from '../src/renderer/js/game/skill-practice.js';

const make = (name, element, power = 26) => createSkillDef({
  name, element, power, cost: 14, hits: 2, cooldown: 2, mechanic:'direct'
});

function setup() {
  const state = createGameState({ name:'青岚', rootId:'dual', backgroundId:'rogue' });
  const defs = [make('流泉诀','water'),make('惊雷剑','thunder'),make('玄阳印','light'),make('太阴印','dark')];
  state.customSkills = Object.fromEntries(defs.map(d => [d.name,d]));
  state.player.skills = Object.keys(state.customSkills);
  state.player.combat.mAtk = 55;
  const foe = name => ({ name, hp:5000, maxHp:5000, atk:1, def:1, realm:0, stage:0,
    element:'fire', skills:[{ type:'shield', name:'护身', chance:100, value:1 }] });
  const battle = createBattle(state,foe('青狼'),[foe('灰狼')]);
  battle.dice = { pool:Array(80).fill(16), index:0, draws:0 };
  battle.seed = 213;
  battle.playerSpirit = 150;
  const cast = name => battleAction(state,battle,'skill',name).events;
  return { state, battle, cast, defs };
}

test('悟法品质不受段数影响，保留机制更换演出且不污染原稿', () => {
  const {state,defs:[a,b]} = setup();
  assert.equal(skillGrade(a).name,'地品');
  assert.equal(skillGrade({...a,hits:3}).rank,skillGrade(a).rank);
  assert.ok(draftNameError(state,a.name));
  assert.equal(draftNameError(state,'晴雪引'),'');
  const changed = withAppearance(a,b);
  assert.deepEqual(changed.effect,b.effect);
  assert.equal(changed.element,a.element);
  changed.effect.color='#123456';
  assert.notEqual(b.effect.color,changed.effect.color);
});

test('水雷连携命中同一目标才增伤，雷弧只跳一次', () => {
  const {state,battle,cast,defs:[,thunder]} = setup();
  cast('流泉诀');
  const snap = structuredClone(battle);
  const forecast = previewStrike(state,battle,battle.enemy,thunder);
  assert.equal(forecast.chain,true);
  assert.equal(forecast.reaction,'雷暴');
  assert.ok(!previewStrike(state,battle,battle.targets[1],thunder).chain);
  assert.deepEqual(battle,snap);
  const events = cast('惊雷剑');
  assert.equal(events.filter(e=>e.reaction==='连锁雷击').length,1);
  assert.ok(events.some(e=>e.reaction==='异属连携'));
  assert.ok(battle.targets[1].hp < 5000);
});

test('阴阳逆转消耗印记、解除自身毒性，未命中不能连携', () => {
  const {battle,cast} = setup();
  cast('太阴印');
  assert.ok(battle.enemyStatus.yin);
  battle.playerStatus.poison = { turns:3,value:2 };
  assert.ok(cast('玄阳印').some(e=>e.reaction==='阴阳逆转'));
  assert.ok(!battle.enemyStatus.yin && !battle.playerStatus.poison);
  const missed = setup();
  missed.battle.enemyStatus.shield = {turns:3,value:999};
  missed.cast('流泉诀');
  assert.ok(!missed.battle.lastStrikes);
});

test('熟练度在胜利结算时写入一次，演武、败北与调息不刷进度', () => {
  const {state,battle,cast} = setup();
  cast('流泉诀');
  cast('流泉诀');
  assert.equal(battle.practiceUses['流泉诀'],1);
  assert.equal(practiceOf(state.player,'流泉诀').uses,0);
  battle.over=true;
  battle.winner='player';
  finishBattle(state,battle);
  finishBattle(state,battle);
  assert.equal(practiceOf(state.player,'流泉诀').uses,1);
  for(const flags of [{testMode:true},{winner:'enemy'},{equalTurns:true}]) {
    assert.deepEqual(settlePractice(state,{...battle,...flags}),[]);
  }
  const dummy = { testMode:true };
  recordPractice(state.player,dummy,'流泉诀');
  assert.equal(dummy.practiceUses,undefined);
});

test('修习有单场上限，顿悟依据真实战斗，存读档后保留，满级强化不重复叠加', () => {
  const {state,battle,defs:[main]} = setup();
  const raw = structuredClone(main);
  const child = make('碧落剑','wind');
  assert.equal(inheritSkill(state,child,[main.name]),null);
  for(let i=0;i<8;i++) recordPractice(state.player,battle,main.name);
  assert.equal(battle.practiceUses[main.name],5);
  battle.winner='player';
  battle.turn=12;
  settlePractice(state,battle);
  const next = {...battle,practiceUses:{[main.name]:1}};
  assert.match(settlePractice(state,next).join(''),/顿悟/);
  const restored = JSON.parse(JSON.stringify(state));
  ensureStateDefaults(restored);
  assert.match(practiceOf(restored.player,main.name).memory,/青狼/);
  assert.ok(inheritSkill(restored,child,[main.name]).lineage);
  state.player.skillPractice[main.name].uses=30;
  const boosted = practicedSkill(state.player,main.name,main);
  assert.equal(boosted.active.power,32);
  assert.equal(boosted.active.cost,13);
  assert.equal(boosted.cooldown,1);
  assert.deepEqual(practicedSkill(state.player,main.name,boosted),boosted);
  assert.deepEqual(main,raw);
});

test('融合保留双亲，领域仅强化后续两回合的匹配属性', () => {
  const {state,battle,cast,defs:[a,b,c]} = setup();
  const candidate=make('云海雷鸣','wind');
  const original=structuredClone(state.customSkills);
  assert.equal(inheritSkill(state,candidate,[a.name,a.name]),null);
  const fusion=inheritSkill(state,candidate,[a.name,b.name]);
  assert.deepEqual(state.customSkills,original);
  assert.equal(fusion.element,a.element);
  state.customSkills[fusion.name]=fusion;
  state.player.skills.push(fusion.name);
  assert.ok(cast(fusion.name).some(e=>e.reaction==='领域展开'));
  assert.equal(domainBonus(battle,a),1.15);
  assert.equal(domainBonus(battle,b),1.15);
  assert.equal(domainBonus(battle,c),1);
  battle.turn++;
  assert.equal(domainBonus(battle,a),1.15);
  battle.turn++;
  assert.equal(domainBonus(battle,b),1);
});
