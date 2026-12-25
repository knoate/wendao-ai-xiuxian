import test from 'node:test';
import assert from 'node:assert/strict';
import { createGameState, applyStateDelta } from '../src/renderer/js/game/state.js';
import { parseEvolutionDelta, buildEvolutionMessages } from '../src/renderer/js/game/evolution.js';
import { buildMessages } from '../src/renderer/js/game/prompt.js';
import { spellRecord, excludeRecountedRewards } from '../src/renderer/js/game/battle-story.js';
import { advanceWorldPulse } from '../src/renderer/js/game/world-pulse.js';

const start = () => createGameState({ name: '青岚', rootId: 'dual', backgroundId: 'rogue' });

test('分阶段正文保留交手指令，只有明确交手后角色演化才能提交敌人', () => {
  const state = start();
  const { messages } = buildMessages({ state, userInput:'动手', narrativeOnly:true });
  assert.ok(messages.some(m => m.content.includes('[[交手]]')));
  const ctx = { state, battlePending:true, previousBattle:{ facts:'放过柳七' } };
  const system = buildEvolutionMessages('character', ctx)[0].content;
  assert.match(system, /encounter/);
  assert.match(system, /放过柳七/);
  const raw = '{"encounter":{"name":"山魈","tier":9,"enemies":[{"name":"小妖"}]}}';
  assert.deepEqual(parseEvolutionDelta('character', raw).delta, {});
  assert.deepEqual(parseEvolutionDelta('map', raw, ctx).delta, {});
  const foe = parseEvolutionDelta('character', raw, ctx).delta.encounter;
  assert.equal(foe.tier, 3);
  assert.equal(foe.enemies[0].name, '小妖');
});

test('跨年只增龄一次，整日与时辰冲突时以整日为准', () => {
  const state = start();
  const age = state.player.age;
  state.time = {year:1,month:12,day:30,hour:8};
  applyStateDelta(state, { age:1, timeAdvance:1, timeHours:2 });
  assert.equal(state.player.age, age+1);
  assert.deepEqual(state.time, {year:2,month:1,day:1,hour:8});
});

test('闭关三月后世界动态有上限，同回合不重复且避开交手人物', () => {
  const state = start();
  state.id = 'retreat';
  state.npcs = [{name:'柳七',location:'远山'}];
  state.time = { year:2,month:2,day:1,hour:8 };
  const events = advanceWorldPulse(state, { since:{year:1,month:11,day:1}, reserved:['柳七'] });
  assert.ok(events.length >= 3 && events.length <= 5);
  assert.ok(events.every(e => e.npc !== '柳七' && e.time.month === 2));
  assert.deepEqual(advanceWorldPulse(state), []);
});

test('施术实录区分敌我同名技能与落空', () => {
  const e = { skill:'寒锋', round:2, miss:true };
  const rows = spellRecord([e,{...e,caster:'enemy'},{...e,kind:'ally'}],{skills:['寒锋']});
  assert.equal(rows.length,1);
  assert.equal(rows[0].结果,'落空');
});

test('战后清点过滤相同奖励，保留新收入和消耗', () => {
  const report = {reward:{exp:3, stones:8, drop:'beast_core'}};
  const delta = {exp:3, stones:8, addItems:[{id:'beast_core',qty:1}], spirit:-2};
  excludeRecountedRewards(delta,report,'清点方才的战利品');
  assert.deepEqual(delta,{spirit:-2});
  delta.stones = 8;
  excludeRecountedRewards(delta,report,'清点战利品后卖出兽核');
  assert.equal(delta.stones,8);
});
