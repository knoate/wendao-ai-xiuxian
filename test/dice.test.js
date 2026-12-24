import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BATTLE_DC_BASE,
  battleDc,
  combatDc,
  createFairDicePool,
  drawDie,
  minorRank,
  realmGapSteps,
  resolveCheck
} from '../src/renderer/js/game/dice.js';

test('公平骰池：同一 seed 序列一致、取值在 1~20', () => {
  const a = createFairDicePool(20240101);
  const b = createFairDicePool(20240101);
  const seqA = Array.from({ length: 50 }, () => drawDie(a));
  const seqB = Array.from({ length: 50 }, () => drawDie(b));
  assert.deepEqual(seqA, seqB);
  for (const die of seqA) assert.ok(die >= 1 && die <= 20, `骰值 ${die} 越界`);
  assert.ok(new Set(seqA).size > 5, '骰池不应退化成固定值');
});

test('公平骰池耗尽后按种子确定性续杯', () => {
  const pool = createFairDicePool(77);
  const first = Array.from({ length: 240 }, () => drawDie(pool));
  const afterRefill = Array.from({ length: 10 }, () => drawDie(pool));
  const replay = createFairDicePool(77);
  const replayFirst = Array.from({ length: 240 }, () => drawDie(replay));
  const replayAfter = Array.from({ length: 10 }, () => drawDie(replay));
  assert.deepEqual(first, replayFirst);
  assert.deepEqual(afterRefill, replayAfter);
});

test('小境界刻度：炼气十三层与筑基初期相邻', () => {
  assert.equal(minorRank(0, 0), 0);
  assert.equal(minorRank(0, 12), 4);
  assert.equal(minorRank(1, 0), 4);
  assert.equal(minorRank(2, 3), 11);
  assert.equal(realmGapSteps({ realm: 1, stage: 0 }, { realm: 0, stage: 12 }), 0);
  assert.equal(realmGapSteps({ realm: 0, stage: 0 }, { realm: 1, stage: 0 }), -4);
});

test('大境界压制：同境基准，攻方每低一大境界翻倍、每高一大境界减半', () => {
  assert.equal(battleDc(0), BATTLE_DC_BASE);
  assert.equal(battleDc(-1), BATTLE_DC_BASE * 2);
  assert.equal(battleDc(-2), BATTLE_DC_BASE * 4);
  assert.equal(battleDc(1), BATTLE_DC_BASE / 2);
  assert.equal(battleDc(5), 1);
  assert.ok(battleDc(-8) <= 95);
});

test('斗法难度：同境界只按段差小幅平移，不再翻倍', () => {
  // 炼气一层打炼气三层：难度 11，而不是原来的 20
  assert.equal(combatDc(0, 0), 10);
  assert.equal(combatDc(0, 1), 11);
  assert.equal(combatDc(0, 4), 13);
  assert.equal(combatDc(0, 9), 13, '同境段差最多只加 3');
  // 大境界差仍然保持翻倍压制
  assert.equal(combatDc(1, 0), 5);
  assert.equal(combatDc(-1, 0), 20);
  assert.equal(combatDc(-2, 0), 40);
});

test('判定分档：自然 1 必惨败，自然 20 至少大成功', () => {
  assert.equal(resolveCheck({ die: 1, modifier: 30, dc: 10 }).level, 'disaster');
  assert.equal(resolveCheck({ die: 20, modifier: -8, dc: 95 }).success, true);

  const success = resolveCheck({ die: 12, modifier: 0, dc: 10 });
  assert.equal(success.level, 'success');
  assert.equal(success.total, 12);

  const fail = resolveCheck({ die: 5, modifier: 2, dc: 12 });
  assert.equal(fail.level, 'fail');

  const great = resolveCheck({ die: 18, modifier: 2, dc: 12 });
  assert.equal(great.level, 'great');

  const legend = resolveCheck({ die: 19, modifier: 10, dc: 10 });
  assert.equal(legend.level, 'legend');

  const disaster = resolveCheck({ die: 3, modifier: 0, dc: 20 });
  assert.equal(disaster.level, 'disaster');
});
