import test from 'node:test';
import assert from 'node:assert/strict';
import { createGameState } from '../src/renderer/js/game/state.js';
import { battleAction, cooldownRemaining, createBattle } from '../src/renderer/js/game/battle.js';
import { createSkillDef } from '../src/renderer/js/game/skills.js';
import { makeEnemy, maxHp, maxSpirit } from '../src/renderer/js/game/stats.js';

/**
 * 代表性炼气后期模板：不做极限堆叠，也不裸装到毫无战力。
 * 用固定属性与一门中等威力术法，观察跨境界战斗的回合数。
 */
function makeBaselinePlayer() {
  const state = createGameState({
    name: '试剑者',
    gender: '男',
    rootId: 'dual',
    backgroundId: 'rogue'
  });
  const player = state.player;
  player.realm = 0;
  player.stage = 10;
  player.attrs = { str: 10, con: 10, agi: 9, spr: 9, luck: 5 };
  player.hp = maxHp(player, state);
  player.spirit = maxSpirit(player, state);
  player.skills = ['试招'];
  state.customSkills = {
    试招: createSkillDef({
      name: '试招',
      element: 'fire',
      cost: 8,
      power: 30,
      target: 'single',
      effect: { preset: 'burst', projectile: 'orb', color: '#ff8a4a' }
    })
  };
  return state;
}

function simulateGap(gap, seeds = 24) {
  let wins = 0;
  const turns = [];
  for (let seed = 1; seed <= seeds; seed += 1) {
    const state = makeBaselinePlayer();
    state.player.rngSeed = seed;
    const enemy = makeEnemy(0, gap, seed * 7919);
    const battle = createBattle(state, enemy);
    let turn = 0;
    while (!battle.over && turn < 30) {
      turn += 1;
      const canCast = battle.playerSpirit >= 8 && cooldownRemaining(battle, '试招') === 0;
      const action = canCast ? 'skill' : 'attack';
      battleAction(state, battle, action, action === 'skill' ? '试招' : undefined);
    }
    if (battle.winner === 'player') wins += 1;
    turns.push(turn);
  }
  turns.sort((a, b) => a - b);
  return {
    winRate: wins / seeds,
    median: turns[Math.floor(seeds / 2)],
    min: turns[0],
    max: turns[turns.length - 1]
  };
}

test('长线数值：炼气后期面对同境到高三境妖兽的回合数合理', () => {
  const same = simulateGap(0);
  const oneUp = simulateGap(1);
  const twoUp = simulateGap(2);
  const threeUp = simulateGap(3);

  // 同境应能稳定取胜，但不该一回合无脑秒杀。
  assert.equal(same.winRate, 1);
  assert.ok(same.median >= 1 && same.median <= 5, `同境中位回合 ${same.median}`);

  // 高一个大境界应明显更久，且存在翻车风险。
  assert.ok(oneUp.winRate >= 0.5 && oneUp.winRate <= 0.95, `高一境胜率 ${oneUp.winRate}`);
  assert.ok(oneUp.median >= 6 && oneUp.median <= 15, `高一境中位回合 ${oneUp.median}`);
  assert.ok(oneUp.median >= same.median * 2, '高一境应显著长于同境');
  assert.ok(oneUp.min >= 5, `高一境不应被快速秒杀，最短 ${oneUp.min} 回合`);

  // 高两个大境界：偶尔能赢，但多数应失败。
  assert.ok(twoUp.winRate <= 0.25, `高两境胜率 ${twoUp.winRate}`);

  // 高三个大境界：几乎必败。
  assert.ok(threeUp.winRate <= 0.05, `高三境胜率 ${threeUp.winRate}`);
});
