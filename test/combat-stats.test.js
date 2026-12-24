import test from 'node:test';
import assert from 'node:assert/strict';
import { createGameState, ensureStateDefaults, gainExp } from '../src/renderer/js/game/state.js';
import { attemptBreakthrough } from '../src/renderer/js/game/breakthrough.js';
import { createRng } from '../src/renderer/js/util/rng.js';
import {
  REALMS,
  REALM_STAT_TABLE,
  COMBAT_KEYS,
  baselineCombat,
  combatOf,
  currentCombatOf,
  realmStatRange,
  stageGainRange,
  stageNeed,
  maxStageOf,
  maxHp,
  advanceCombat
} from '../src/renderer/js/game/stats.js';
import { mitigationRate } from '../src/renderer/js/game/battle.js';

function makeState(overrides = {}) {
  return createGameState({
    name: '属性试炼者',
    gender: '男',
    rootId: 'dual',
    backgroundId: 'rogue',
    ...overrides
  });
}

test('境界属性表覆盖全部境界且区间合法', () => {
  assert.equal(REALM_STAT_TABLE.length, REALMS.length);
  for (const [index, row] of REALM_STAT_TABLE.entries()) {
    for (const key of COMBAT_KEYS) {
      const [min, max] = realmStatRange(index, key);
      assert.ok(Number.isFinite(min) && Number.isFinite(max), `${index}-${key} 缺失`);
      assert.ok(min >= 0, `${index}-${key} 下限为负`);
      assert.ok(min <= max, `${index}-${key} 区间倒挂`);
    }
  }
});

test('炼气一层初始气血为 100，其余属性取该境界下限', () => {
  const state = makeState();
  const player = state.player;
  assert.equal(player.combat.hp, 100);
  assert.ok(maxHp(player, state) >= 100);
  for (const key of COMBAT_KEYS) {
    assert.equal(player.combat[key], realmStatRange(0, key)[0], `${key} 应取炼气下限`);
  }
});

test('小境界晋级只按目标境界 0.2x 区间增长', () => {
  const state = makeState();
  const player = state.player;
  player.rngSeed = 20240101;
  const before = { ...player.combat };
  const rng = createRng(player.rngSeed);
  advanceCombat(player, rng);
  for (const key of COMBAT_KEYS) {
    const [low, high] = stageGainRange(0, key);
    const delta = player.combat[key] - before[key];
    assert.ok(delta >= low - 0 && delta <= high, `${key} 增量 ${delta} 不在 ${low}~${high}`);
  }
});

test('修为晋层后属性随之增长', () => {
  const state = makeState();
  const player = state.player;
  const before = { ...player.combat };
  const need = stageNeed(player);
  gainExp(state, need + 5);
  assert.equal(player.stage, 1);
  assert.ok(player.combat.hp > before.hp, '气血应随晋层增长');
  assert.ok(player.combat.atk >= before.atk);
});

test('突破大境界后所有属性都不低于新境界下限', () => {
  const state = makeState();
  const player = state.player;
  player.stage = maxStageOf(player.realm);
  player.exp = stageNeed(player);
  player.combat = baselineCombat(0, maxStageOf(0));
  player.hp = maxHp(player, state);
  const info = { chance: 95 };
  let seed = 1;
  while (createRng(seed).d100() > info.chance) seed += 1;
  player.rngSeed = seed - 1;
  const result = attemptBreakthrough(state);
  assert.equal(result.success, true);
  assert.equal(player.realm, 1);
  for (const key of COMBAT_KEYS) {
    const [min] = realmStatRange(1, key);
    assert.ok(player.combat[key] >= min, `${key} ${player.combat[key]} 低于筑基下限 ${min}`);
  }
});

test('旧存档缺少属性时按境界正向补齐且重复迁移幂等', () => {
  const state = makeState();
  const player = state.player;
  player.realm = 2;
  player.stage = 1;
  delete player.combat;
  ensureStateDefaults(state);
  const first = { ...player.combat };
  for (const key of COMBAT_KEYS) {
    const [min] = realmStatRange(2, key);
    assert.ok(first[key] >= min, `${key} 迁移值 ${first[key]} 低于结丹下限 ${min}`);
  }
  ensureStateDefaults(state);
  assert.deepEqual(player.combat, first);
});

test('疲惫与临时减益体现为「当前剩余属性」低于正常值', () => {
  const state = makeState();
  const player = state.player;
  const normal = combatOf(player, state);
  player.stamina = 0;
  const tired = currentCombatOf(player, state);
  assert.ok(tired.atk < normal.atk);
  assert.ok(tired.def < normal.def);
  assert.equal(tired.hp, normal.hp, '气血上限不受疲惫影响');

  player.stamina = 100;
  player.combatDebuff = { atk: 0.5 };
  const debuffed = currentCombatOf(player, state);
  assert.ok(debuffed.atk <= Math.ceil(normal.atk * 0.5));
  assert.equal(debuffed.mAtk, normal.mAtk);
});

test('百分比减伤与穿透：穿透越高、减免越低', () => {
  const def = 200;
  const plain = mitigationRate(def, 0, 1);
  const pierced = mitigationRate(def, 20, 1);
  assert.ok(plain > pierced, `穿透后减伤 ${pierced} 应低于 ${plain}`);
  assert.ok(plain > 0.2 && plain < 0.7, `同阶护体减伤 ${plain} 应落在合理区间`);
  const heavy = mitigationRate(1e9, 0, 1);
  assert.ok(heavy <= 0.8, '减伤上限为八成');
});

test('开局随机属性落在「上一层～下一层」区间内', async () => {
  const { startCombatBand, rollStartCombat } = await import('../src/renderer/js/game/stats.js');
  const band = startCombatBand(0, 1); // 炼气二层 → 一层～三层
  const low = baselineCombat(0, 0);
  const high = baselineCombat(0, 2);
  assert.equal(band.hp.min, low.hp);
  assert.equal(band.hp.max, high.hp);
  assert.equal(band.atk.max, high.atk);
  for (let seed = 1; seed <= 30; seed += 1) {
    const rolled = rollStartCombat(0, 1, seed);
    for (const key of COMBAT_KEYS) {
      assert.ok(rolled[key] >= band[key].min && rolled[key] <= band[key].max, `${key}=${rolled[key]} 越界`);
    }
  }
});

test('开局加点结果会覆盖基准属性', () => {
  const state = createGameState({
    name: '测试',
    gender: '男',
    rootId: 'dual',
    rootElements: ['wood', 'fire'],
    backgroundId: 'mortal',
    startRealmId: 'r0-1',
    startCombat: { atk: 33, hp: 200, sense: 9 }
  });
  assert.equal(state.player.realm, 0);
  assert.equal(state.player.stage, 1);
  assert.equal(state.player.combat.atk, 33);
  assert.equal(state.player.combat.hp, 200);
  assert.equal(state.player.combat.sense, 9);
  assert.equal(state.player.hp, maxHp(state.player, state));
});
