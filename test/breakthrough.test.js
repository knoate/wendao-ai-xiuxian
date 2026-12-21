import test from 'node:test';
import assert from 'node:assert/strict';
import { createGameState } from '../src/renderer/js/game/state.js';
import { breakthroughInfo, attemptBreakthrough } from '../src/renderer/js/game/breakthrough.js';
import { createRng } from '../src/renderer/js/util/rng.js';
import { stageNeed, maxHp, maxStageOf } from '../src/renderer/js/game/stats.js';

function readyState(rootId = 'heaven') {
  const state = createGameState({
    name: '破境者',
    gender: '男',
    rootId,
    backgroundId: 'sect'
  });
  state.player.stage = maxStageOf(state.player.realm);
  state.player.exp = stageNeed(state.player);
  state.player.hp = maxHp(state.player);
  return state;
}

function findSeed(predicate) {
  for (let seed = 1; seed < 20000; seed += 1) {
    if (predicate(createRng(seed).d100())) return seed;
  }
  throw new Error('未找到符合条件的 seed');
}

test('突破成功率会因伤势与心魔下降', () => {
  const state = readyState();
  const healthy = breakthroughInfo(state);
  state.player.hp = 1;
  const injured = breakthroughInfo(state);
  state.player.heartDemon = 3;
  const haunted = breakthroughInfo(state);
  assert.ok(injured.chance < healthy.chance);
  assert.ok(haunted.chance < injured.chance);
  assert.ok(haunted.chance >= 5);
});

test('突破成功晋升大境界并重置修为', () => {
  const state = readyState();
  const info = breakthroughInfo(state);
  const seed = findSeed((roll) => roll <= info.chance);
  state.player.rngSeed = seed - 1;
  const result = attemptBreakthrough(state);
  assert.equal(result.success, true);
  assert.equal(state.player.realm, 1);
  assert.equal(state.player.stage, 0);
  assert.equal(state.player.exp, 0);
  assert.ok(result.messages.length > 0);
});

test('突破失败折损寿元、修为并增加心魔', () => {
  const state = readyState('false');
  state.player.hp = 1;
  state.player.heartDemon = 20;
  const info = breakthroughInfo(state);
  assert.ok(info.chance <= 20);
  const seed = findSeed((roll) => roll > info.chance);
  state.player.rngSeed = seed - 1;
  const lifespanBefore = state.player.lifespan;
  const expBefore = state.player.exp;
  const result = attemptBreakthrough(state);
  assert.equal(result.success, false);
  assert.ok(state.player.lifespan < lifespanBefore);
  assert.ok(state.player.exp < expBefore);
  assert.ok(state.player.heartDemon > 20);
  assert.ok(state.log.some((entry) => entry.type === 'danger'));
});

test('修为未满时不能突破', () => {
  const state = createGameState({
    name: '凡人',
    rootId: 'dual',
    backgroundId: 'mortal'
  });
  const result = attemptBreakthrough(state);
  assert.equal(result.ok, false);
});
