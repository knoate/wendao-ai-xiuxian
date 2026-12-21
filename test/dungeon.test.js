import test from 'node:test';
import assert from 'node:assert/strict';
import { createGameState } from '../src/renderer/js/game/state.js';
import {
  createDungeon,
  currentDungeonFloor,
  exitDungeon,
  resolveDungeonBattle,
  resolveDungeonNode
} from '../src/renderer/js/game/dungeon.js';

function makeState(extra = {}) {
  return createGameState({
    name: '秘境测试',
    gender: '男',
    rootId: 'dual',
    backgroundId: 'rogue',
    cardId: '',
    presetId: '',
    ...extra
  });
}

function forceFloor(state, nodes) {
  state.dungeon.floors = [nodes];
  state.dungeon.floor = 0;
  state.dungeon.status = 'active';
  state.dungeon.pending = null;
}

test('秘境按危险度生成层数，最后一层为守关者', () => {
  const state = makeState();
  const dungeon = createDungeon(state, { name: '测试秘境', danger: 3 });
  assert.equal(dungeon.name, '测试秘境');
  assert.equal(dungeon.danger, 3);
  assert.equal(dungeon.floors.length, 4);
  assert.equal(dungeon.floors.at(-1).length, 1);
  assert.equal(dungeon.floors.at(-1)[0].kind, 'boss');
  assert.ok(dungeon.floors.slice(0, -1).every((floor) => floor.length === 2));
  assert.equal(currentDungeonFloor(state).length, 2);
});

test('探索节点会结算奖励并推进楼层', () => {
  const state = makeState();
  const dungeon = createDungeon(state, { name: '宝库秘境', danger: 2 });
  forceFloor(state, [
    { id: 'treasure_1', kind: 'treasure', name: '宝箱', desc: '', mark: '宝', done: false },
    { id: 'trap_1', kind: 'trap', name: '禁制', desc: '', mark: '禁', done: false }
  ]);
  dungeon.floor = 0;
  const stonesBefore = state.player.stones;
  const result = resolveDungeonNode(state, 'treasure_1');
  assert.equal(result.ok, true);
  assert.ok(state.player.stones > stonesBefore);
  assert.equal(dungeon.floor, 1);
  assert.equal(dungeon.rewards.stones > 0, true);
});

test('战斗节点进入待战状态，胜利后推进并结算', () => {
  const state = makeState();
  const dungeon = createDungeon(state, { name: '战斗秘境', danger: 3 });
  forceFloor(state, [
    { id: 'battle_1', kind: 'battle', name: '妖兽巢穴', desc: '', mark: '战', done: false },
    { id: 'herb_1', kind: 'herb', name: '灵草', desc: '', mark: '草', done: false }
  ]);
  const result = resolveDungeonNode(state, 'battle_1');
  assert.equal(result.ok, true);
  assert.ok(result.battle);
  assert.equal(dungeon.pending, 'battle_1');

  const stonesBefore = state.player.stones;
  const outcome = resolveDungeonBattle(state, true);
  assert.equal(outcome.ok, true);
  assert.equal(dungeon.pending, null);
  assert.equal(dungeon.floor, 1);
  assert.ok(state.player.stones > stonesBefore);
});

test('战胜守关者会通关秘境并累计通关次数', () => {
  const state = makeState();
  const dungeon = createDungeon(state, { name: '终局秘境', danger: 4 });
  forceFloor(state, [
    { id: 'boss_1', kind: 'boss', name: '守关者', desc: '', mark: '关', done: false }
  ]);
  const start = resolveDungeonNode(state, 'boss_1');
  assert.ok(start.battle);
  resolveDungeonBattle(state, true);
  assert.equal(dungeon.status, 'cleared');
  assert.equal(state.flags.dungeonClears, 1);
});

test('败给守关者会身陨，败给普通敌人只会退出秘境', () => {
  const state = makeState();
  const dungeon = createDungeon(state, { name: '凶险秘境', danger: 5 });

  forceFloor(state, [
    { id: 'battle_1', kind: 'battle', name: '妖兽', desc: '', mark: '战', done: false }
  ]);
  resolveDungeonNode(state, 'battle_1');
  resolveDungeonBattle(state, false);
  assert.equal(dungeon.status, 'failed');
  assert.notEqual(state.flags.dead, true);

  const second = createDungeon(state, { name: '凶险秘境', danger: 5 });
  forceFloor(state, [
    { id: 'boss_1', kind: 'boss', name: '守关者', desc: '', mark: '关', done: false }
  ]);
  resolveDungeonNode(state, 'boss_1');
  const outcome = resolveDungeonBattle(state, false);
  assert.equal(outcome.dead, true);
  assert.equal(state.flags.dead, true);
  assert.equal(state.flags.deathType, 'battle');
  assert.equal(second.status, 'failed');
});

test('退出秘境会清空当前探索状态', () => {
  const state = makeState();
  createDungeon(state, { name: '短途秘境', danger: 1 });
  assert.ok(state.dungeon);
  exitDungeon(state);
  assert.equal(state.dungeon, null);
});
