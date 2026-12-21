import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CAVE_ROOMS,
  caveAlchemyBonus,
  caveBreakthroughBonus,
  caveCultivationMultiplier,
  caveDefenseScore,
  caveFieldStatus,
  caveRoomCost,
  caveSummary,
  normalizeCave
} from '../src/renderer/js/game/cave.js';
import {
  checkCaveRaid,
  exploreCave,
  harvestCaveField,
  plantCaveField,
  startClosedCultivation,
  upgradeCaveRoom
} from '../src/renderer/js/game/cave-actions.js';
import {
  addItem,
  advanceTime,
  countItem,
  createGameState,
  ensureStateDefaults
} from '../src/renderer/js/game/state.js';
import { breakthroughInfo } from '../src/renderer/js/game/breakthrough.js';
import { buildSnapshot } from '../src/renderer/js/game/prompt.js';

const CAVE_STATE = {
  name: '洞府测试',
  gender: '男',
  rootId: 'dual',
  backgroundId: 'rogue',
  startSceneId: 'caixia_wilds'
};

function makeState() {
  const state = createGameState(CAVE_STATE);
  state.turn = 10;
  return state;
}

function claimCave(state) {
  const result = exploreCave(state, { rng: () => 0 });
  assert.equal(result.ok, true);
  assert.equal(result.claimed, true);
  return state.cave;
}

test('洞府存档：缺失时补全，旧数据规整并限制等级', () => {
  const state = makeState();
  state.cave = undefined;
  ensureStateDefaults(state);
  assert.equal(state.cave.owned, false);
  assert.equal(state.cave.vein, 1);
  assert.deepEqual(
    Object.values(state.cave.rooms),
    CAVE_ROOMS.map(() => 0)
  );

  state.cave = {
    owned: true,
    name: '  青岚  ',
    vein: 9,
    rooms: { cultivation: 99, array: -3, field: 2 },
    field: { plantedDay: 5 },
    history: [{ day: 3, text: '旧事' }, { text: '' }]
  };
  ensureStateDefaults(state);
  assert.equal(state.cave.owned, true);
  assert.equal(state.cave.name, '青岚');
  assert.equal(state.cave.vein, 4);
  assert.equal(state.cave.rooms.cultivation, 5);
  assert.equal(state.cave.rooms.array, 0);
  assert.equal(state.cave.history.length, 1);
  assert.ok(state.cave.id);
});

test('洞府探索：成功占据洞府并获得灵脉与旧藏', () => {
  const state = makeState();
  const stones = state.player.stones;
  const result = exploreCave(state, { rng: () => 0 });
  assert.equal(result.ok, true);
  assert.equal(result.claimed, true);
  assert.equal(state.cave.owned, true);
  assert.match(state.cave.name, /彩霞山外围洞府/);
  assert.equal(state.cave.nodeId, 'caixia_wilds');
  assert.equal(state.cave.vein, 3);
  assert.ok(state.player.stones > stones);
  assert.ok(countItem(state, 'spirit_herb') > 0);
  assert.equal(state.cave.rooms.cultivation, 1);
});

test('洞府探索：失败受伤，伤势过重时拒绝探查', () => {
  const state = makeState();
  const full = state.player.hp;
  const result = exploreCave(state, { rng: () => 0.99 });
  assert.equal(result.ok, true);
  assert.equal(result.claimed, false);
  assert.equal(state.cave.owned, false);
  assert.ok(state.player.hp < full);

  state.player.hp = 1;
  const blocked = exploreCave(state, { rng: () => 0 });
  assert.equal(blocked.ok, false);
  assert.match(blocked.message, /伤势过重/);
});

test('洞府设施：升级消耗材料并提高对应加成', () => {
  const state = makeState();
  const cave = claimCave(state);
  state.player.stones = 5000;
  addItem(state, 'spirit_herb', 30);
  addItem(state, 'beast_core', 20);

  const beforeMultiplier = caveCultivationMultiplier(state);
  const beforeAlchemy = caveAlchemyBonus(state);
  const result = upgradeCaveRoom(state, 'cultivation');
  assert.equal(result.ok, true);
  assert.equal(state.cave.rooms.cultivation, 2);
  assert.ok(caveCultivationMultiplier(state) > beforeMultiplier);

  const alchemy = upgradeCaveRoom(state, 'alchemy');
  assert.equal(alchemy.ok, true);
  assert.ok(caveAlchemyBonus(state) > beforeAlchemy);
  assert.ok(state.player.stones < 5000);
  assert.equal(caveRoomCost('cultivation', 1).stones, 120);
});

test('洞府灵田：播种后按日期生长，成熟可收获', () => {
  const state = makeState();
  claimCave(state);
  addItem(state, 'spirit_herb', 5);
  const seeds = countItem(state, 'spirit_herb');

  const planted = plantCaveField(state);
  assert.equal(planted.ok, true);
  assert.equal(countItem(state, 'spirit_herb'), seeds - 1);
  assert.equal(caveFieldStatus(state).state, 'growing');

  advanceTime(state, 7);
  assert.equal(caveFieldStatus(state).state, 'mature');
  const before = countItem(state, 'spirit_herb');
  const harvested = harvestCaveField(state);
  assert.equal(harvested.ok, true);
  assert.ok(countItem(state, 'spirit_herb') > before);
  assert.equal(caveFieldStatus(state).state, 'empty');
});

test('洞府闭关：推进时间、消耗灵石并增长修为', () => {
  const state = makeState();
  claimCave(state);
  state.player.exp = 0;
  const stonesBefore = state.player.stones;
  const dateBefore = { ...state.time };
  const result = startClosedCultivation(state, 7, { rng: () => 0.99 });
  assert.equal(result.ok, true);
  assert.equal(result.days, 7);
  assert.ok(result.expGain > 0);
  assert.ok(state.player.exp > 0);
  assert.equal(state.player.stones, stonesBefore - 7);
  assert.ok(state.time.day !== dateBefore.day || state.time.month !== dateBefore.month);
  assert.ok(state.cave.history.some((entry) => entry.text.includes('闭关')));
});

test('洞府劫掠：防御不足损失财物，防御充足击退来敌', () => {
  const state = makeState();
  claimCave(state);
  state.player.stones = 1000;
  const failed = checkCaveRaid(state, { rng: () => 0.99, force: true });
  assert.equal(failed.ok, true);
  assert.equal(failed.success, false);
  assert.ok(state.player.stones < 1000);
  assert.equal(state.cave.lastRaidResult, '遭劫');

  state.cave.rooms.array = 5;
  state.cave.rooms.trap = 5;
  state.cave.rooms.beastPen = 5;
  assert.ok(caveDefenseScore(state) >= 40);
  const beforeStones = state.player.stones;
  const beforeRep = state.player.reputation;
  const won = checkCaveRaid(state, { rng: () => 0, force: true });
  assert.equal(won.ok, true);
  assert.equal(won.success, true);
  assert.ok(state.player.stones > beforeStones);
  assert.equal(state.player.reputation, beforeRep + 1);
  assert.equal(state.cave.lastRaidResult, '击退劫掠');
});

test('洞府加成：接入突破、炼丹与状态快照', () => {
  const state = makeState();
  const cave = claimCave(state);
  cave.rooms.array = 2;
  cave.vein = 2;
  cave.rooms.cultivation = 3;
  assert.equal(caveBreakthroughBonus(state), 5);
  assert.equal(breakthroughInfo(state).cave, 5);
  assert.match(caveSummary(state), /灵脉|中品/);
  assert.match(buildSnapshot(state), /洞府：.*洞府/);
  assert.ok(caveCultivationMultiplier(state) > 1);
});

test('洞府规整：未开辟时保留默认值', () => {
  const cave = normalizeCave(null);
  assert.equal(cave.owned, false);
  assert.equal(cave.vein, 1);
  assert.equal(cave.field.plantedDay, null);
  assert.equal(cave.name, '');
});
