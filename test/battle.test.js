import test from 'node:test';
import assert from 'node:assert/strict';
import { addItem, countItem, createGameState } from '../src/renderer/js/game/state.js';
import {
  BATTLE_MARKER,
  createBattle,
  battleAction,
  cooldownRemaining,
  finishBattle,
  fleeChance,
  statusList,
  trimNarrativeBeforeBattle
} from '../src/renderer/js/game/battle.js';
import {
  ROOT_ELEMENT_KEYS,
  elementMult,
  elementMultAgainstPlayer,
  encounterTier,
  makeEnemy
} from '../src/renderer/js/game/stats.js';
import { createSkillDef } from '../src/renderer/js/game/skills.js';
import { createRng } from '../src/renderer/js/util/rng.js';

function makeState() {
  return createGameState({
    name: '斗法者',
    gender: '女',
    rootId: 'dual',
    backgroundId: 'rogue'
  });
}

function weakEnemy() {
  return {
    name: '木桩',
    realm: 0,
    stage: 0,
    hp: 1,
    maxHp: 1,
    atk: 0,
    def: 0,
    agi: 0,
    exp: 100,
    stones: 12,
    tier: 0
  };
}

test('攻击可击败弱敌并结算奖励', () => {
  const state = makeState();
  const battle = createBattle(state, weakEnemy());
  let guard = 0;
  while (!battle.over && guard < 20) {
    battleAction(state, battle, 'attack');
    guard += 1;
  }
  assert.equal(battle.over, true);
  assert.equal(battle.winner, 'player');

  const stonesBefore = state.player.stones;
  const result = finishBattle(state, battle);
  assert.ok(result.rewards);
  assert.equal(state.player.stones, stonesBefore + 12);
  assert.ok(state.log.some((entry) => entry.type === 'battle'));
});

test('守御降低伤害并回复灵力', () => {
  const state = makeState();
  state.player.spirit = 1;
  const battle = createBattle(state, { ...weakEnemy(), hp: 999, maxHp: 999 });
  const before = battle.playerSpirit;
  battleAction(state, battle, 'defend');
  assert.ok(battle.playerSpirit > before);
  assert.ok(battle.turn >= 1);
});

test('演武可试用辅助技能：生成护盾并抵挡伤害', () => {
  const state = makeState();
  state.customSkills = {
    护体术: {
      name: '护体术',
      element: 'earth',
      desc: '灵力化罩',
      active: { cost: 5, power: 20 },
      effect: { preset: 'shield', projectile: 'none', color: '#c9a96a' }
    }
  };
  state.player.skills = ['护体术'];
  state.player.spirit = 30;
  const battle = createBattle(state, {
    ...weakEnemy(),
    hp: 100,
    maxHp: 100,
    atk: 1,
    def: 0,
    agi: 0
  });
  battle.playerSpirit = 30;
  battle.playerMaxSpirit = 30;
  const hpBefore = battle.playerHp;
  const result = battleAction(state, battle, 'skill', '护体术');

  assert.ok(result.events.some((event) => event.shield === 20));
  assert.equal(battle.enemy.hp, 100);
  assert.equal(battle.playerHp, hpBefore);
  assert.ok(battle.playerStatus.shield?.value > 0);
});

test('技能未命中仍进入冷却，冷却 2 会锁住随后两次出手', () => {
  const state = makeState();
  state.customSkills = {
    回风术: createSkillDef({
      name: '回风术',
      element: 'wind',
      cost: 5,
      power: 30,
      cooldown: 2,
      effect: { preset: 'slash', projectile: 'blade', color: '#9fd8c4' }
    }),
    小雷术: createSkillDef({
      name: '小雷术',
      element: 'thunder',
      cost: 5,
      power: 8,
      cooldown: 0,
      effect: { preset: 'storm', projectile: 'bolt', color: '#c9a6ff' }
    })
  };
  state.player.skills = ['回风术', '小雷术'];
  state.player.spirit = 100;
  const enemy = { ...weakEnemy(), hp: 9999, maxHp: 9999, atk: 0, def: 999 };
  const battle = createBattle(state, enemy);
  battle.playerSpirit = 100;
  battle.playerMaxSpirit = 100;
  battle.seed = 1;
  battle.rngCount = 0;

  const missed = battleAction(state, battle, 'skill', '回风术');
  assert.ok(missed.events.some((event) => event.miss && event.skill === '回风术'));
  assert.equal(cooldownRemaining(battle, '回风术'), 2);
  const spiritAfterCast = battle.playerSpirit;

  const blocked = battleAction(state, battle, 'skill', '回风术');
  assert.ok(blocked.events.some((event) => event.text.includes('尚在调息')));
  assert.equal(battle.playerSpirit, spiritAfterCast);
  assert.equal(cooldownRemaining(battle, '回风术'), 1);

  const small = battleAction(state, battle, 'skill', '小雷术');
  assert.ok(small.events.some((event) => event.skill === '小雷术'));
  assert.equal(cooldownRemaining(battle, '小雷术'), 0);
  assert.equal(cooldownRemaining(battle, '回风术'), 0);

  const recast = battleAction(state, battle, 'skill', '回风术');
  assert.ok(recast.events.some((event) => event.skill === '回风术'));
  assert.equal(cooldownRemaining(battle, '回风术'), 2);

  const nextBattle = createBattle(state, weakEnemy());
  assert.equal(cooldownRemaining(nextBattle, '回风术'), 0);
  battle.over = true;
  battle.winner = 'player';
  finishBattle(state, battle);
  assert.equal(cooldownRemaining(battle, '回风术'), 0);
});

test('灵力不足不会触发技能冷却', () => {
  const state = makeState();
  state.customSkills = {
    回风术: createSkillDef({
      name: '回风术',
      element: 'wind',
      cost: 10,
      power: 30,
      cooldown: 2
    })
  };
  state.player.skills = ['回风术'];
  const battle = createBattle(state, { ...weakEnemy(), hp: 999, maxHp: 999, atk: 0 });
  battle.playerSpirit = 0;
  const result = battleAction(state, battle, 'skill', '回风术');
  assert.ok(result.events.some((event) => event.text.includes('灵力不足')));
  assert.equal(cooldownRemaining(battle, '回风术'), 0);
});

test('敌方高阶技能同样受冷却限制，调息时回退普攻', () => {
  const state = makeState();
  const enemy = {
    ...weakEnemy(),
    hp: 999,
    maxHp: 999,
    atk: 1,
    skills: [{ type: 'shield', name: '妖气护体', value: 20, turns: 3, chance: 100 }]
  };
  const battle = createBattle(state, enemy);
  const casts = [];
  for (let turn = 0; turn < 4; turn += 1) {
    const result = battleAction(state, battle, 'defend');
    casts.push(result.events.filter((event) => event.text === '木桩催动「妖气护体」。').length);
  }
  assert.deepEqual(casts, [1, 0, 0, 1]);
});

test('敌方术法命中事件带施法者与特效字段，供斗法界面播放演出', () => {
  const state = makeState();
  const enemy = {
    ...weakEnemy(),
    name: '施法木桩',
    hp: 999,
    maxHp: 999,
    atk: 1,
    skills: [
      {
        name: '烈焰诀',
        type: 'attack',
        chance: 100,
        power: 8,
        element: 'fire',
        effect: { preset: 'burst', projectile: 'orb', color: '#ff8800' }
      }
    ]
  };
  const battle = createBattle(state, enemy);
  const result = battleAction(state, battle, 'attack');
  const cast = result.events.find((event) => event.skill === '烈焰诀' && event.target === 'player');

  assert.ok(cast, '敌方应以术法反击玩家');
  assert.equal(cast.caster, 'enemy');
  assert.equal(cast.element, 'fire');
  assert.deepEqual(cast.effect, { preset: 'burst', projectile: 'orb', color: '#ff8800' });
});

test('群攻技能命中所有木人，单体技能只命中当前目标', () => {
  const state = makeState();
  state.customSkills = {
    测试流火: createSkillDef({
      name: '测试流火',
      element: 'fire',
      cost: 10,
      power: 20,
      target: 'all',
      effect: { preset: 'storm', projectile: 'bolt', color: '#ff8a4a' }
    }),
    测试火弹: createSkillDef({
      name: '测试火弹',
      element: 'fire',
      cost: 5,
      power: 20,
      target: 'single',
      effect: { preset: 'burst', projectile: 'orb', color: '#ff8a4a' }
    })
  };
  state.player.skills = ['测试流火', '测试火弹'];
  state.player.spirit = 60;

  const primary = { ...weakEnemy(), name: '木人甲', hp: 500, maxHp: 500, atk: 0, def: 0, agi: 0 };
  const extra = { ...weakEnemy(), name: '木人乙', hp: 500, maxHp: 500, atk: 0, def: 0, agi: 0 };
  const battle = createBattle(state, primary, [extra]);
  battle.playerSpirit = 60;
  battle.playerMaxSpirit = 60;

  const groupResult = battleAction(state, battle, 'skill', '测试流火');
  assert.ok(battle.enemy.hp < 500);
  assert.ok(extra.hp < 500);
  assert.equal(groupResult.events.filter((event) => event.groupTarget).length, 2);

  primary.hp = primary.maxHp;
  extra.hp = extra.maxHp;
  battle.playerSpirit = 60;
  battleAction(state, battle, 'skill', '测试火弹');
  // 命中率上限为 95%，极小概率落空；多试几次避免随机波动导致误判。
  for (let attempt = 0; attempt < 8 && primary.hp === primary.maxHp; attempt += 1) {
    primary.hp = primary.maxHp;
    extra.hp = extra.maxHp;
    battle.playerSpirit = 60;
    battleAction(state, battle, 'skill', '测试火弹');
  }
  assert.ok(primary.hp < 500);
  assert.equal(extra.hp, 500);
});

test('境界压制：越阶攻击单次伤害受限，高境界敌人伤害有保底', () => {
  const state = makeState();
  state.player.combat.atk = 300;
  state.player.spirit = 9999;
  state.player.skills = ['试招'];
  state.customSkills = {
    试招: createSkillDef({
      name: '试招',
      element: 'fire',
      cost: 1,
      power: 40,
      target: 'single',
      effect: { preset: 'burst', projectile: 'orb', color: '#ff8a4a' }
    })
  };

  const gapEnemy = {
    name: '筑基妖兽',
    realm: 1,
    stage: 2,
    hp: 1000,
    maxHp: 1000,
    atk: 0,
    def: 0,
    agi: 0,
    tier: 1
  };
  let gapMax = 0;
  // 跨多个小境界时 DC 成倍上翻，只有掷出自然 20 才可能得手；逐个 seed 找那颗骰子
  for (let seed = 1; seed <= 80 && !gapMax; seed += 1) {
    const trial = createBattle(state, { ...gapEnemy });
    trial.playerSpirit = 9999;
    trial.playerMaxSpirit = 9999;
    trial.seed = seed;
    trial.rngCount = 0;
    const result = battleAction(state, trial, 'skill', '试招');
    for (const event of result.events || []) {
      if (event.target === 'enemy' && event.damage) gapMax = Math.max(gapMax, event.damage);
    }
  }
  assert.ok(gapMax > 0, '越阶攻击掷出自然 20 时应能得手');
  assert.ok(
    gapMax <= Math.round(gapEnemy.maxHp * 0.22),
    `越阶单次伤害 ${gapMax} 应受 22% 气血上限约束`
  );

  const strong = {
    name: '结丹老怪',
    realm: 2,
    stage: 2,
    hp: 99999,
    maxHp: 99999,
    atk: 999,
    def: 0,
    agi: 0,
    tier: 2
  };
  const battle2 = createBattle(state, strong);
  battle2.playerHp = 100000;
  battle2.playerMaxHp = 100000;
  battle2.seed = 9;
  battle2.rngCount = 0;
  let minTaken = Infinity;
  for (let i = 0; i < 6; i += 1) {
    battle2.playerHp = 100000;
    const result = battleAction(state, battle2, 'defend');
    for (const event of result.events || []) {
      if (event.target === 'player' && event.damage) minTaken = Math.min(minTaken, event.damage);
    }
    if (battle2.over) break;
  }
  assert.ok(Number.isFinite(minTaken), '高境界敌人应至少命中一次');
  assert.ok(
    minTaken >= Math.round(100000 * 0.12),
    `高两境敌人单次伤害 ${minTaken} 应不低于 12% 气血`
  );
});

test('遭遇描述中的大境界会覆盖错误的 tier', () => {
  assert.equal(encounterTier({ name: '筑基后期妖兽', tier: 0 }, 0), 1);
  assert.equal(encounterTier({ name: '结丹老怪', tier: 0 }, 0), 2);
  assert.equal(encounterTier({ desc: '疑似元婴修士', tier: 0 }, 1), 2);
  assert.equal(encounterTier({ name: '无名凶兽', tier: 2 }, 0), 2);
  assert.equal(encounterTier({ name: '炼气散修', tier: 3 }, 0), 0);
});

test('群体战斗可指定单体技能的攻击目标', () => {
  const state = makeState();
  state.customSkills = {
    火弹术: createSkillDef({
      name: '火弹术',
      element: 'fire',
      cost: 5,
      power: 20,
      target: 'single',
      effect: { preset: 'burst', projectile: 'orb', color: '#ff8a4a' }
    })
  };
  state.player.skills = ['火弹术'];
  state.player.spirit = 60;

  const primary = { ...weakEnemy(), name: '木人甲', hp: 500, maxHp: 500, atk: 0, def: 0, agi: 0 };
  const extra = { ...weakEnemy(), name: '木人乙', hp: 500, maxHp: 500, atk: 0, def: 0, agi: 0 };
  const battle = createBattle(state, primary, [extra]);
  battle.playerSpirit = 60;
  battle.playerMaxSpirit = 60;

  for (let index = 0; index < 5 && extra.hp === 500; index += 1) {
    battle.playerSpirit = 60;
    battleAction(state, battle, 'skill', '火弹术', null, '木人乙');
  }
  assert.ok(extra.hp < 500);
  assert.equal(primary.hp, 500);
});

test('战斗掷骰在同一 seed 下可复现', () => {
  const first = makeState();
  const second = makeState();
  const seed = 123456;
  const e1 = weakEnemy();
  const e2 = weakEnemy();
  e1.hp = e1.maxHp = 50;
  e2.hp = e2.maxHp = 50;
  const b1 = createBattle(first, e1);
  const b2 = createBattle(second, e2);
  b1.seed = seed;
  b2.seed = seed;
  b1.rngCount = 0;
  b2.rngCount = 0;
  const r1 = battleAction(first, b1, 'attack');
  const r2 = battleAction(second, b2, 'attack');
  assert.deepEqual(
    r1.events.map((event) => event.text),
    r2.events.map((event) => event.text)
  );
});

test('战斗事件携带可视化所需的目标与伤害信息', () => {
  const state = makeState();
  state.player.spirit = 99;
  const battle = createBattle(state, { ...weakEnemy(), hp: 300, maxHp: 300, atk: 10, def: 1, agi: 1 });

  const defend = battleAction(state, battle, 'defend');
  const guardEvent = defend.events.find((event) => event.guard);
  assert.equal(guardEvent?.target, 'player');

  let attack = null;
  for (let i = 0; i < 6; i += 1) {
    attack = battleAction(state, battle, 'attack');
    if (attack.events.some((event) => event.target === 'enemy')) break;
  }
  assert.ok(
    attack.events.some(
      (event) => event.target === 'enemy' && (event.damage > 0 || event.miss === true)
    )
  );
  assert.ok(
    attack.events
      .filter((event) => event.target === 'player')
      .every((event) => event.damage > 0 || event.miss === true || event.guard)
  );
});

test('演武模式不会在三十回合结束，也不消耗护身符', () => {
  const state = makeState();
  const dummy = {
    ...weakEnemy(),
    hp: 9999,
    maxHp: 9999,
    atk: 1,
    def: 0,
    agi: 0
  };
  const battle = createBattle(state, dummy);
  battle.testMode = true;
  battle.playerHp = 9999;
  battle.playerMaxHp = 9999;
  for (let i = 0; i < 35; i += 1) battleAction(state, battle, 'defend');
  assert.equal(battle.over, false);
  assert.equal(battle.turn, 35);

  const lethal = {
    ...weakEnemy(),
    hp: 9999,
    maxHp: 9999,
    atk: 999,
    def: 0,
    agi: 0
  };
  const second = createBattle(state, lethal);
  second.testMode = true;
  second.playerHp = 1;
  second.playerMaxHp = 1;
  const before = state.inventory.find((item) => item.id === 'talisman')?.qty || 0;
  // 妖兽有极小概率闪避，重试几次确保命中
  for (let i = 0; i < 5 && !second.over; i += 1) battleAction(state, second, 'defend');
  assert.equal(second.over, true);
  assert.equal(state.inventory.find((item) => item.id === 'talisman')?.qty || 0, before);
});

test('程序生成的敌人带有档位对应的技能', () => {
  const enemy = makeEnemy(0, 2, 20261205, { name: '试剑客', desc: '一名拦路的散修' });
  assert.equal(enemy.name, '试剑客');
  assert.equal(enemy.desc, '一名拦路的散修');
  assert.equal(enemy.tier, 2);
  assert.equal(enemy.skills.length, 3);
  assert.ok(
    enemy.skills.every((skill) => ['poison', 'stun', 'shield', 'enrage'].includes(skill.type))
  );
});

test('敌方护盾会吸收伤害并显示状态', () => {
  const state = makeState();
  const battle = createBattle(state, {
    ...weakEnemy(),
    hp: 800,
    maxHp: 800,
    atk: 0,
    skills: [{ type: 'shield', name: '护体', chance: 100, value: 60, turns: 3 }]
  });
  battleAction(state, battle, 'defend');
  assert.equal(battle.enemyStatus.shield?.value, 60);
  assert.ok(statusList(battle.enemyStatus).some((status) => status.kind === 'shield'));

  let absorbed = 0;
  for (let i = 0; i < 12 && absorbed === 0; i += 1) {
    const result = battleAction(state, battle, 'attack');
    absorbed = result.events
      .filter((event) => event.target === 'enemy' && event.absorbed)
      .reduce((sum, event) => sum + event.absorbed, 0);
  }
  assert.ok(absorbed > 0);
});

test('敌方中毒会持续掉血，眩晕会令玩家跳过一回合', () => {
  const state = makeState();
  const poisonBattle = createBattle(state, {
    ...weakEnemy(),
    hp: 800,
    maxHp: 800,
    atk: 0,
    skills: [{ type: 'poison', name: '淬毒', chance: 100, value: 6, turns: 2 }]
  });
  const hpBefore = poisonBattle.playerHp;
  battleAction(state, poisonBattle, 'defend');
  assert.equal(poisonBattle.playerStatus.poison?.value, 6);
  assert.ok(poisonBattle.playerHp < hpBefore);

  const stunBattle = createBattle(state, {
    ...weakEnemy(),
    hp: 800,
    maxHp: 800,
    atk: 0,
    skills: [{ type: 'stun', name: '震魂啸', chance: 100, turns: 1 }]
  });
  battleAction(state, stunBattle, 'defend');
  const stunned = battleAction(state, stunBattle, 'attack');
  assert.ok(stunned.events.some((event) => event.text.includes('未能出手')));
});

test('战斗中可服用丹药并消耗背包物品', () => {
  const state = makeState();
  const before = countItem(state, 'heal_pill');
  addItem(state, 'heal_pill', 1);
  const battle = createBattle(state, { ...weakEnemy(), hp: 500, maxHp: 500, atk: 0 });
  battle.playerHp = 20;
  const result = battleAction(state, battle, 'item', undefined, 'heal_pill');
  assert.ok(battle.playerHp > 20);
  assert.equal(countItem(state, 'heal_pill'), before);
  assert.ok(result.events.some((event) => event.text.includes('服下')));
});

test('逃跑成功率受伤势、连续尝试与档位影响且不会必成', () => {
  const state = makeState();
  const battle = createBattle(state, makeEnemy(state.player.realm, 0, 7));
  battle.playerHp = battle.playerMaxHp;
  const base = fleeChance(state, battle);
  assert.ok(base >= 5 && base <= 90);

  battle.fleeAttempts = 3;
  assert.ok(fleeChance(state, battle) < base);

  battle.fleeAttempts = 0;
  battle.playerHp = Math.max(1, Math.round(battle.playerMaxHp * 0.2));
  assert.ok(fleeChance(state, battle) < base);

  state.player.combat.spd = 99999;
  battle.playerHp = battle.playerMaxHp;
  battle.fleeAttempts = 0;
  assert.equal(fleeChance(state, battle), 90);
});

test('群敌围困会降低逃跑成功率', () => {
  const state = makeState();
  state.player.combat.spd = 60;
  const makeFoe = (name, agi, tier = 0) => ({
    ...weakEnemy(),
    name,
    hp: 100,
    maxHp: 100,
    agi,
    tier
  });

  const single = createBattle(state, makeFoe('狼王', 10));
  const singleChance = fleeChance(state, single);

  const group = createBattle(state, makeFoe('狼王', 10), [
    makeFoe('灰狼', 10),
    makeFoe('瘦狼', 10)
  ]);
  const groupChance = fleeChance(state, group);
  assert.ok(groupChance < singleChance);

  const swiftGroup = createBattle(state, makeFoe('狼王', 10), [makeFoe('疾风狼', 40)]);
  assert.ok(fleeChance(state, swiftGroup) < groupChance);

  const deadlyGroup = createBattle(state, makeFoe('狼王', 10), [makeFoe('守山狼', 10, 3)]);
  assert.ok(fleeChance(state, deadlyGroup) < singleChance);

  group.targets[1].hp = 0;
  group.targets[2].hp = 0;
  assert.equal(fleeChance(state, group), singleChance);
});

test('逃跑失败会被追击并累计尝试次数', () => {
  const state = makeState();
  const battle = createBattle(state, makeEnemy(state.player.realm, 0, 3));
  battle.enemy.agi = 999;
  battle.playerHp = battle.playerMaxHp;
  const hpBefore = battle.playerHp;
  let result = null;
  for (let seed = 1; seed <= 100; seed += 1) {
    battle.seed = seed;
    battle.rngCount = 0;
    battle.fleeAttempts = 50;
    battle.turn = 0;
    battle.playerHp = hpBefore;
    battle.playerStatus = {};
    battle.over = false;
    result = battleAction(state, battle, 'flee');
    if (!battle.over) break;
  }
  assert.equal(battle.over, false);
  assert.equal(battle.fleeAttempts, 51);
  assert.equal(battle.turn, 1);
  assert.ok(result.events.some((event) => event.text.includes('未能脱身')));
  assert.ok(battle.playerHp <= hpBefore);
});

test('战斗结果生成可写回剧情的叙事', () => {
  const state = makeState();
  const battle = createBattle(state, weakEnemy());
  battleAction(state, battle, 'attack');
  if (!battle.over) battleAction(state, battle, 'attack');
  const result = finishBattle(state, battle);
  assert.ok(result.narrative.includes(battle.enemy.name));
  assert.equal(result.winner, 'player');
});

test('群敌会逐个行动并各自持有状态', () => {
  const state = makeState();
  const primary = {
    ...weakEnemy(),
    name: '狼王',
    hp: 900,
    maxHp: 900,
    atk: 0,
    def: 0,
    agi: 0,
    skills: [{ type: 'shield', name: '妖气护体', chance: 100, value: 30, turns: 3 }]
  };
  const extra = {
    ...weakEnemy(),
    name: '灰狼',
    hp: 900,
    maxHp: 900,
    atk: 0,
    def: 0,
    agi: 0,
    skills: [{ type: 'shield', name: '血雾障', chance: 100, value: 20, turns: 3 }]
  };
  const battle = createBattle(state, primary, [extra]);
  battle.playerHp = battle.playerMaxHp = 999;
  battleAction(state, battle, 'defend');
  assert.equal(battle.enemyStatus.shield?.value, 30);
  assert.equal(extra.status.shield?.value, 20);
});

test('群敌中毒按各自目标独立结算', () => {
  const state = makeState();
  const primary = {
    ...weakEnemy(),
    name: '狼王',
    hp: 300,
    maxHp: 300,
    atk: 0,
    def: 0,
    agi: 0,
    skills: []
  };
  const extra = {
    ...weakEnemy(),
    name: '灰狼',
    hp: 300,
    maxHp: 300,
    atk: 0,
    def: 0,
    agi: 0,
    skills: []
  };
  const battle = createBattle(state, primary, [extra]);
  battle.playerHp = battle.playerMaxHp = 999;
  extra.status = { poison: { turns: 2, value: 17 } };
  battleAction(state, battle, 'defend');
  assert.equal(extra.hp, 283);
  assert.equal(primary.hp, 300);
});

test('单体普攻可命中指定群敌目标', () => {
  const state = makeState();
  const primary = {
    ...weakEnemy(),
    name: '狼王',
    hp: 200,
    maxHp: 200,
    atk: 0,
    def: 0,
    agi: 0
  };
  const extra = {
    ...weakEnemy(),
    name: '灰狼',
    hp: 200,
    maxHp: 200,
    atk: 0,
    def: 0,
    agi: 0
  };
  const battle = createBattle(state, primary, [extra]);
  battle.playerHp = battle.playerMaxHp = 999;
  for (let index = 0; index < 5 && extra.hp === 200; index += 1) {
    battleAction(state, battle, 'attack', undefined, null, '灰狼');
  }
  assert.ok(extra.hp < 200);
  assert.equal(primary.hp, 200);
});

test('击破全部群敌后奖励按数量累加', () => {
  const state = makeState();
  const primary = {
    ...weakEnemy(),
    name: '狼王',
    hp: 1,
    maxHp: 1,
    atk: 0,
    def: 0,
    agi: 0
  };
  const extra = {
    ...weakEnemy(),
    name: '灰狼',
    hp: 1,
    maxHp: 1,
    atk: 0,
    def: 0,
    agi: 0
  };
  const battle = createBattle(state, primary, [extra]);
  battle.playerHp = battle.playerMaxHp = 999;
  let guard = 0;
  while (!battle.over && guard < 20) {
    battleAction(state, battle, 'attack', undefined, null, primary.hp > 0 ? '狼王' : '灰狼');
    guard += 1;
  }
  assert.equal(battle.winner, 'player');
  const stonesBefore = state.player.stones;
  const result = finishBattle(state, battle);
  assert.equal(result.rewards.exp, 200);
  assert.equal(result.rewards.stones, 24);
  assert.equal(state.player.stones, stonesBefore + 24);
});

test('随机数生成器范围正确', () => {
  const rng = createRng(42);
  for (let i = 0; i < 100; i += 1) {
    const value = rng.d100();
    assert.ok(value >= 1 && value <= 100);
  }
});

test('战斗正文：只保留 [[交手]] 之前的内容', () => {
  const narrative = `络腮胡提刀闯了进来，火光照亮洞壁。

你按住剑柄，退半步。
${BATTLE_MARKER}
你欺身而进，一剑刺穿他的肩头，血溅石壁。`;
  const trimmed = trimNarrativeBeforeBattle(narrative, { name: '络腮胡' });
  assert.equal(trimmed.includes(BATTLE_MARKER), false);
  assert.equal(trimmed.includes('刺穿'), false);
  assert.match(trimmed, /按住剑柄/);
});

test('战斗正文：没有标记时丢弃写到胜负与死亡的段落', () => {
  const narrative = `洞口的脚步声越来越近。

你握紧了剑柄，气息沉下。

你与络腮胡斗在一处，最终将其斩杀，尸身倒在石壁下。`;
  const trimmed = trimNarrativeBeforeBattle(narrative, { name: '络腮胡' });
  assert.match(trimmed, /脚步声/);
  assert.equal(trimmed.includes('斩杀'), false);
  assert.equal(trimmed.includes('尸身'), false);
});

test('战斗正文：整段都在写战果时给出交手在即的兜底', () => {
  const trimmed = trimNarrativeBeforeBattle('你一刀斩落，络腮胡轰然倒地。', {
    name: '络腮胡'
  });
  assert.equal(trimmed, '你与络腮胡狭路相逢，交手在即。');
  assert.equal(trimNarrativeBeforeBattle('', { name: '络腮胡' }), '');
});

test('战斗正文：没有战斗结果时原样保留', () => {
  const narrative = '你按住剑柄，望着洞口摇曳的火光，呼吸放缓。';
  assert.equal(trimNarrativeBeforeBattle(narrative, { name: '络腮胡' }), narrative);
});

test('战斗正文：未加标记时也会在交手动作处截断', () => {
  const narrative = `火光晃动，两个黑影闯了进来，为首的是个络腮胡。

你按住剑柄，退入阴影。

话音未落，寒芒乍破，你一剑刺向他的后腰。`;
  const trimmed = trimNarrativeBeforeBattle(narrative, { name: '络腮胡' });
  assert.match(trimmed, /按住剑柄/);
  assert.equal(trimmed.includes('刺向'), false);
});

test('敌方 AI：残血时优先自愈，并记录战斗统计', () => {
  const state = makeState();
  const enemy = {
    name: '试药散人',
    realm: 0,
    stage: 2,
    hp: 40,
    maxHp: 120,
    atk: 12,
    def: 10,
    mAtk: 12,
    mDef: 10,
    agi: 18,
    tier: 1,
    exp: 20,
    stones: 5,
    skills: [{ name: '回春术', type: 'heal', value: 30, chance: 100 }]
  };
  const battle = createBattle(state, enemy);
  for (let turn = 0; turn < 3 && !battle.over; turn += 1) {
    battleAction(state, battle, 'defend');
  }
  assert.ok(battle.enemy.hp > 40, '残血时应优先疗伤');
  assert.equal(battle.stats.dealt, 0, '全程守御不应有输出');
  assert.equal(typeof battle.stats.taken, 'number');
});

test('同伴会挑血最少的敌人下手', () => {
  const state = makeState();
  state.npcs = [
    {
      id: 'npc-ally',
      name: '同行者',
      companion: true,
      affinity: 60,
      realm: 0,
      stage: 0,
      traits: [],
      skills: []
    }
  ];
  const make = (name, hp) => ({
    name,
    realm: 0,
    stage: 0,
    hp,
    maxHp: 100,
    atk: 6,
    def: 6,
    mAtk: 5,
    mDef: 6,
    agi: 8,
    tier: 1,
    exp: 5,
    stones: 1,
    skills: []
  });
  const battle = createBattle(state, make('木人甲', 100), [make('木人乙', 15)]);
  battle.allies = [{ id: 'npc-ally', name: '同行者', power: 12, skills: [] }];
  const result = battleAction(state, battle, 'defend');
  const texts = (result?.events || []).filter((event) => event.ally).map((event) => event.text);
  assert.ok(texts.length > 0, '同伴应当出手');
  assert.ok(
    texts.some((text) => text.includes('木人乙')),
    `同伴应优先打残血目标，实际：${texts.join(' / ')}`
  );
});

test('蓄势让下一击威力大增且只生效一次', () => {
  const state = makeState();
  const dummy = () => ({
    name: '厚土木桩',
    realm: 0,
    stage: 0,
    hp: 200000,
    maxHp: 200000,
    atk: 0,
    def: 6,
    mAtk: 0,
    mDef: 6,
    agi: 0,
    tier: 0,
    exp: 0,
    stones: 0,
    skills: []
  });
  // 固定骰池为 20，排除命中档位差异对比较的干扰
  const presetDice = () => ({ pool: Array(80).fill(20), index: 0, seed: 1, faces: 20, draws: 0 });

  const plain = createBattle(state, dummy());
  plain.dice = presetDice();
  battleAction(state, plain, 'attack');

  const charged = createBattle(state, dummy());
  charged.dice = presetDice();
  battleAction(state, charged, 'charge');
  assert.equal(charged.charge?.mult, 1.8);
  battleAction(state, charged, 'attack');

  assert.equal(charged.charge, null, '蓄势出手后应被消耗');
  assert.ok(
    charged.stats.maxHit > plain.stats.maxHit * 1.25,
    `蓄势单击 ${charged.stats.maxHit} 应明显高于平时 ${plain.stats.maxHit}`
  );
});

test('连续蓄势可叠到 2.0 倍，眩晕会震散蓄势', () => {
  const state = makeState();
  const battle = createBattle(state, { ...weakEnemy(), hp: 5000, maxHp: 5000, atk: 0 });
  battleAction(state, battle, 'charge');
  battleAction(state, battle, 'charge');
  assert.equal(battle.charge?.mult, 2);
  battle.playerStatus.stun = { turns: 1 };
  const result = battleAction(state, battle, 'attack');
  assert.equal(battle.charge, null, '被控时蓄势应被打断');
  assert.ok(result.events.some((event) => event.text.includes('震散')));
});

test('灵根五行相克影响伤害倍率', () => {
  assert.equal(elementMult('fire', 'metal'), 1.2);
  assert.equal(elementMult('metal', 'fire'), 0.85);
  assert.equal(elementMult('thunder', 'metal'), 1.2, '雷归火，火克金');
  assert.equal(elementMult('wind', 'earth'), 1.2, '风归木，木克土');
  assert.equal(elementMult('ice', 'water'), 1, '冰归水，同属不克');
  const player = { roots: 'dual', rootElements: ['ice', 'wood'] };
  assert.equal(elementMultAgainstPlayer(player, 'fire'), 0.85, '玩家水灵根可压制火属');
});

test('妖兽带有五行或异灵根属性', () => {
  const enemy = makeEnemy(0, 0, 20261224);
  assert.ok(enemy.element);
  assert.ok(ROOT_ELEMENT_KEYS.includes(enemy.element));
});

test('战败会遗失灵石与修为，气血只余一线', () => {
  const state = makeState();
  state.player.stones = 100;
  state.player.exp = 60;
  const battle = createBattle(state, weakEnemy());
  battle.winner = 'enemy';
  battle.over = true;
  const result = finishBattle(state, battle);
  assert.equal(state.player.hp, 1);
  assert.equal(result.lostStones, 10);
  assert.equal(state.player.stones, 90);
  assert.ok(state.player.exp < 60, `败北应倒退修为，实际 ${state.player.exp}`);
  assert.ok(result.narrative.includes('遗失灵石'));
});
