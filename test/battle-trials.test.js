import test from 'node:test';
import assert from 'node:assert/strict';
import { createGameState, countItem, addItem } from '../src/renderer/js/game/state.js';
import { createBattle, battleAction, finishBattle, previewStrike, enemyIntent } from '../src/renderer/js/game/battle.js';
import { trialEnemy, victoryOptions } from '../src/renderer/js/game/battle-trials.js';
import { createDungeon, resolveDungeonNode, resolveDungeonBattle } from '../src/renderer/js/game/dungeon.js';

function setup(mode = '') {
  const state = createGameState({ name: '试炼者', rootId: 'dual', backgroundId: 'rogue' });
  const foe = trialEnemy(state.player, mode || 'dragon', 42);
  if (!mode) Object.assign(foe, { name: '妖狼', trial: '', boss: false });
  Object.assign(foe, { skills: [], atk: 1, mAtk: 1, def: 1, hp: 100, maxHp: 100, stones: 10 });
  const b = createBattle(state, foe);
  b.dice = { pool: Array(120).fill(15), index: 0, draws: 0 };
  const act = (action = 'attack', target = foe) => battleAction(state, b, action, null, null, target.name);
  return { state, b, foe, act };
}

test('赤蛟逐阶段转场，群体追击和持续伤害不跳阶段，绝境可打断', () => {
  const { state, b, foe, act } = setup('dragon');
  state.beasts = [{ name: '小白', kind: 'spirit', status: 'bonded' }];
  b.companion = '小白';
  b.enemyStatus.burn = { value: 500, turns: 5 };
  b.enemyStatus.poison = { value: 100, turns: 5 };
  act();
  assert.equal(foe.hp, 70);
  assert.equal(b.targets.length, 2);
  act();
  assert.equal(foe.hp, 40);
  assert.equal(enemyIntent(b, foe).skill.name, '裂地烈焰');
  act();
  assert.equal(foe.hp, 15);
  assert.equal(b.boss.phase, 3);
  assert.equal(enemyIntent(b, foe).skill.type, 'burst');
  b.enemyStatus = {};
  act('interrupt');
  assert.equal(foe.hp, 15);
  assert.equal(b.targets.length, 2);
  assert.equal(b.selfDestructed, undefined);
});

test('自爆可守御减伤，自爆后没有收服选项', () => {
  const { state, b, foe, act } = setup('dragon');
  b.boss.phase = 3;
  foe.hp = 15;
  const hp = b.playerHp;
  act('defend');
  assert.equal(b.playerHp, hp - Math.round(b.playerMaxHp * 0.275));
  assert.equal(b.winner, 'player');
  assert.deepEqual(victoryOptions(state, b), []);
});

test('双阵眼存续时免伤，破阵后解除', () => {
  const { state, b, foe, act } = setup('formation');
  assert.equal(previewStrike(state, b, foe).max, 0);
  act();
  assert.equal(foe.hp, 100);
  for (const eye of b.targets.slice(1)) {
    eye.hp = 1;
    act('attack', eye);
  }
  assert.ok(previewStrike(state, b, foe).max > 0);
  act();
  assert.ok(foe.hp < 100);
});

test('灵舟两次失守判负，守御或截脉可护送五回合', () => {
  const failed = setup('escort');
  for (let i = 0; i < 4; i++) failed.act('charge');
  assert.equal(failed.b.winner, 'enemy');
  assert.match(finishBattle(failed.state, failed.b).narrative, /倾覆/);
  const { b, act } = setup('escort');
  for (const action of ['charge', 'interrupt', 'charge', 'defend', 'defend']) act(action);
  assert.equal(b.boat, 2);
  assert.equal(b.winner, 'player');
});

test('雷劫守御三回合获胜，心魔仅扣除一次', () => {
  const { state, b, act } = setup('ordeal');
  state.player.heartDemon = 9;
  for (let i = 0; i < 3; i++) act('defend');
  assert.equal(b.winner, 'player');
  const result = finishBattle(state, b);
  assert.equal(finishBattle(state, b), result);
  assert.equal(state.player.heartDemon, 4);
});

test('夺宝逾时不发奖励，获胜必得妖丹', () => {
  const lost = setup('race');
  for (let i = 0; i < 6; i++) lost.act('defend');
  assert.equal(finishBattle(lost.state, lost.b).rewards, null);
  const { state, foe, b, act } = setup('race');
  const before = countItem(state, 'beast_core');
  foe.hp = 1;
  act();
  finishBattle(state, b);
  assert.ok(countItem(state, 'beast_core') > before);
});

test('切磋败北不消耗护身符、不损失灵石修为', () => {
  const { state, b, act, foe } = setup('spar');
  addItem(state, 'talisman', 1);
  const before = [state.player.stones, state.player.exp, countItem(state, 'talisman')];
  b.playerHp = 1;
  foe.atk = 10000;
  act('charge');
  assert.equal(finishBattle(state, b).winner, 'enemy');
  assert.equal(state.player.hp, 1);
  assert.deepEqual([state.player.stones, state.player.exp, countItem(state, 'talisman')], before);
});

test('突围战击倒主将立即胜利', () => {
  const { b, act, foe } = setup('ambush');
  foe.hp = 1;
  act();
  assert.ok(b.targets[1].hp > 0);
  assert.equal(b.winner, 'player');
});

test('收服放弃灵石与掉落，重复结算不再获奖', () => {
  const { state, b, foe, act } = setup();
  foe.hp = 1;
  act();
  const first = finishBattle(state, b, 'bond');
  assert.equal(first.rewards.stones, 0);
  assert.equal(first.rewards.drop, null);
  assert.equal(state.beasts[0].status, 'bonded');
  const snapshot = JSON.stringify(state);
  assert.equal(finishBattle(state, b, 'levy'), first);
  assert.equal(JSON.stringify(state), snapshot);
});

test('具名人物不能收服，留情与索赔改变好感和声望', () => {
  for (const choice of ['mercy', 'levy']) {
    const { state, b, foe, act } = setup();
    state.npcs = [{ name: foe.name, affinity: 0 }];
    const rep = state.player.reputation;
    foe.hp = 1;
    act();
    assert.ok(!victoryOptions(state, b).some(([key]) => key === 'bond'));
    const result = finishBattle(state, b, choice);
    assert.equal(result.rewards.stones, choice === 'levy' ? 15 : 0);
    assert.equal(state.npcs[0].affinity, choice === 'levy' ? -12 : 8);
    assert.equal(state.player.reputation, rep + (choice === 'levy' ? -2 : 2));
  }
});

test('秘境守关者进入阶段战，结算后不能重复通关', () => {
  const { state } = setup();
  const dungeon = createDungeon(state, { danger: 2 });
  dungeon.floor = dungeon.floors.length - 1;
  const node = dungeon.floors.at(-1)[0];
  const battle = createBattle(state, resolveDungeonNode(state, node.id).battle);
  assert.equal(battle.boss.phase, 0);
  assert.ok(resolveDungeonBattle(state, true).cleared);
  assert.equal(resolveDungeonBattle(state, true).ok, false);
});
