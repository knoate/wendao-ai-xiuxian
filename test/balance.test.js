import test from 'node:test';
import assert from 'node:assert/strict';
import { createGameState } from '../src/renderer/js/game/state.js';
import { battleAction, cooldownRemaining, createBattle } from '../src/renderer/js/game/battle.js';
import { createSkillDef } from '../src/renderer/js/game/skills.js';
import { baselineCombat, makeEnemy, maxHp, maxSpirit } from '../src/renderer/js/game/stats.js';

/**
 * 代表性炼气后期模板：属性完全由境界表推演，不做额外堆叠。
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
  player.combat = baselineCombat(0, 10);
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
    const enemy = makeEnemy(0, gap, seed * 7919, { playerStage: state.player.stage });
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

test('长线数值：同境可胜，跨境是鸿沟', () => {
  const same = simulateGap(0);
  const oneUp = simulateGap(1);
  const twoUp = simulateGap(2);
  const threeUp = simulateGap(3);

  // 同境应能稳定取胜（判定偶有失手），但不该一回合无脑秒杀。
  assert.ok(same.winRate >= 0.9, `同境胜率 ${same.winRate}`);
  assert.ok(same.median >= 3 && same.median <= 10, `同境中位回合 ${same.median}`);
  assert.ok(same.min >= 2, `同境不应被秒杀，最短 ${same.min} 回合`);

  // 高一个大境界已是生命层次的差距：基本必败，偶然能撑住。
  assert.ok(oneUp.winRate <= 0.2, `高一境胜率 ${oneUp.winRate}`);
  assert.ok(oneUp.median <= 12, `高一境中位回合 ${oneUp.median}`);

  // 高两个、三个大境界：毫无胜算。
  assert.equal(twoUp.winRate, 0, `高两境胜率 ${twoUp.winRate}`);
  assert.equal(threeUp.winRate, 0, `高三境胜率 ${threeUp.winRate}`);
});
