import test from 'node:test';
import assert from 'node:assert/strict';
import { createGameState } from '../src/renderer/js/game/state.js';
import {
  createBattle, enemyIntent, battleAction, previewStrike, interruptBlock, battleCost
} from '../src/renderer/js/game/battle.js';

function setup(count = 1) {
  const state = createGameState({ name: '试剑', rootId: 'dual', backgroundId: 'rogue' });
  state.player.rootElements = ['fire', 'water'];
  const targets = Array.from({ length: count }, (_, i) => ({
    name: '木人' + i, hp: 5000, maxHp: 5000, realm: 0, stage: 0,
    atk: 1, def: 4, element: 'metal', skills: [{ type: 'shield', name: '凝盾', chance: 100, value: 1 }]
  }));
  const battle = createBattle(state, targets[0], targets.slice(1));
  battle.dice = { pool: Array(60).fill(12), index: 0, draws: 0 };
  battle.playerSpirit = 100;
  battle.playerHp = 1000;
  battle.sandboxSkillDefs = {};
  for (const element of ['water','fire','wood','metal','wind','thunder','ice']) {
    battle.sandboxSkillDefs[element] = { name: element, element, active: { power: 20, cost: 10 } };
  }
  const cast = name => battleAction(state, battle, 'skill', name).events;
  return { state, battle, targets, cast };
}

test('查看意图与伤害不耗骰，不改变状态，施法按回合开始时的计划执行', () => {
  const { state, battle, targets, cast } = setup();
  const before = structuredClone(battle);
  const intent = enemyIntent(battle, targets[0]);
  const fire = battle.sandboxSkillDefs.fire;
  assert.equal(intent.skill.name, '凝盾');
  assert.equal(battleCost(state.player, fire), 9);
  const preview = previewStrike(state, battle, targets[0], fire);
  assert.equal(preview.counter, 1.2);
  assert.deepEqual(battle, before);
  const events = cast('fire');
  const hit = events.find(e => e.kind === 'player');
  assert.ok(hit.damage >= preview.min && hit.damage <= preview.max);
  assert.equal(battle.playerSpirit, 91);
  assert.ok(events.some(e => e.text.includes('凝盾')));
});

test('截脉只打断所选目标，调息两回合，无效操作不扣资源或推进回合', () => {
  const { state, battle, targets } = setup(2);
  targets[1].skills[0].cooldown = 0;
  battleAction(state, battle, 'interrupt', null, null, targets[1].name);
  assert.ok(battle.enemyStatus.shield);
  assert.ok(!targets[1].status.shield);
  assert.equal(battle.playerSpirit, 94);
  assert.match(interruptBlock(battle, targets[1]), /2 回合/);
  const before = structuredClone(battle);
  battleAction(state, battle, 'interrupt');
  assert.deepEqual(battle, before);
  battleAction(state, battle, 'defend');
  battleAction(state, battle, 'defend');
  assert.equal(interruptBlock(battle, targets[1]), '');
  battle.playerSpirit = 5;
  assert.equal(interruptBlock(battle, targets[1]), '灵力不足');
  targets[1].skills = [];
  assert.equal(interruptBlock(battle, targets[1]), '仅可打断施法');
});

test('水冰冻结阻止敌方出手一次，普攻碎冰', () => {
  const { state, battle, cast } = setup();
  cast('water');
  const events = cast('ice');
  assert.ok(events.some(e => e.reaction === '冻结'));
  assert.ok(events.some(e => e.status === 'stun'));
  assert.ok(!battle.enemyStatus.stun);
  assert.equal(previewStrike(state, battle, battle.enemy).reaction, '碎冰');
  assert.ok(battleAction(state, battle, 'attack').events.some(e => e.reaction === '碎冰'));
  assert.ok(!battle.enemyStatus.frozen);
});

for (const [first, second, reaction] of [
  ['water', 'thunder', '雷暴'], ['wood', 'fire', '焚藤'], ['metal', null, '破甲追击'],
  ['poison', 'fire', '毒爆'], ['fire', 'wind', '风助火势']
]) {
  test('术法联动 · ' + reaction, () => {
    const { state, battle, targets, cast } = setup(2);
    targets[1].skills = [];
    if (first === 'poison') battle.enemyStatus.poison = { turns: 2, value: 3 };
    else cast(first);
    const events = second ? cast(second) : battleAction(state, battle, 'attack').events;
    assert.ok(events.some(e => e.reaction === reaction));
    if (first === 'poison') assert.ok(!battle.enemyStatus.poison);
    if (second === 'wind') {
      assert.ok(targets[1].status.burn);
      assert.ok(targets[1].hp < targets[1].maxHp);
    }
  });
}

test('护盾完全吸收时不附加状态，落空不消耗潮湿', () => {
  const { state, battle, cast } = setup();
  battle.enemyStatus.shield = { turns: 3, value: 10000 };
  assert.equal(previewStrike(state, battle, battle.enemy, battle.sandboxSkillDefs.fire).max, 0);
  cast('fire');
  assert.ok(!battle.enemyStatus.burn);
  battle.enemyStatus.wet = { turns: 2 };
  battle.dice.pool[battle.dice.index] = 1;
  assert.ok(cast('ice').some(e => e.miss));
  assert.ok(battle.enemyStatus.wet);
});

test('群攻首个目标倒下后其余目标仍按出手时的分摊倍率结算', () => {
  const { state, battle, targets, cast } = setup(2);
  targets[0].hp = 1;
  const skill = battle.sandboxSkillDefs.water;
  skill.target = 'all';
  const preview = previewStrike(state, battle, targets[1], skill);
  const hit = cast('water').find(e => e.groupTarget === targets[1].name);
  assert.equal(targets[0].hp, 0);
  assert.ok(hit.damage >= preview.min && hit.damage <= preview.max);
});
