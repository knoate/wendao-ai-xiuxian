import test from 'node:test';
import assert from 'node:assert/strict';
import { createGameState, ensureStateDefaults } from '../src/renderer/js/game/state.js';
import {
  ACHIEVEMENTS,
  LEGACY_BOONS,
  achievementPoints,
  endingOf,
  evaluateAchievements,
  legacyAward,
  runSummary
} from '../src/renderer/js/game/achievements.js';

function makeState(extra = {}) {
  return createGameState({
    name: '传承测试',
    gender: '男',
    rootId: 'dual',
    backgroundId: 'rogue',
    cardId: '',
    presetId: '',
    ...extra
  });
}

test('成就只解锁一次并按境界发放点数', () => {
  const state = makeState();
  state.achievements = [];
  state.player.realm = 1;
  const first = evaluateAchievements(state);
  assert.ok(first.some((item) => item.id === 'realm_zhuji'));
  assert.equal(achievementPoints(state), 2);
  const second = evaluateAchievements(state);
  assert.equal(second.length, 0);
  assert.equal(achievementPoints(state), 2);
});

test('斗法、任务与秘境计数会解锁对应成就', () => {
  const state = makeState();
  state.achievements = [];
  state.flags.battlesWon = 10;
  state.flags.dungeonClears = 1;
  state.quests.push(
    ...Array.from({ length: 5 }, (_, index) => ({
      id: `q${index}`,
      title: `任务${index}`,
      kind: 'side',
      status: 'done',
      objectives: [],
      rewards: {}
    }))
  );
  const unlocked = new Set(evaluateAchievements(state).map((item) => item.id));
  assert.ok(unlocked.has('battle_1'));
  assert.ok(unlocked.has('battle_10'));
  assert.ok(unlocked.has('quest_5'));
  assert.ok(unlocked.has('dungeon_1'));
});

test('结局判定区分寿元耗尽、战死与飞升', () => {
  const state = makeState();
  assert.equal(endingOf(state), null);

  state.flags.dead = true;
  assert.equal(endingOf(state).type, 'lifespan');
  state.flags.deathType = 'battle';
  assert.equal(endingOf(state).type, 'battle');
  assert.equal(endingOf(state).title, '道消身陨');

  state.flags.dead = false;
  delete state.flags.deathType;
  state.flags.ascended = true;
  assert.equal(endingOf(state).type, 'ascended');
});

test('传承点按境界与成就累计，结局统计包含关键数据', () => {
  const state = makeState();
  state.achievements = [];
  state.player.realm = 2;
  state.player.stage = 1;
  state.turn = 30;
  state.flags.battlesWon = 4;
  state.flags.dungeonClears = 2;
  evaluateAchievements(state);
  const award = legacyAward(state);
  assert.equal(award.base, 1 + 2 * 2);
  assert.equal(award.points, award.base + award.achievementPoints);
  const summary = runSummary(state);
  assert.equal(summary.battlesWon, 4);
  assert.equal(summary.dungeonClears, 2);
  assert.ok(summary.realm.includes('结丹'));
});

test('传承遗泽会在新游戏开局生效', () => {
  const plain = makeState();
  const body = makeState({ legacyBoonId: 'body' });
  assert.equal(body.player.attrs.str, plain.player.attrs.str + 1);
  assert.ok(body.flags.legacyBoon === 'body');

  const stonesBoon = makeState({ legacyBoonId: 'stones' });
  assert.equal(stonesBoon.player.stones, plain.player.stones + 300);

  const art = makeState({ legacyBoonId: 'art' });
  assert.ok(art.player.skills.includes('青木剑诀'));
  assert.equal(art.player.attrs.wit, plain.player.attrs.wit + 1);
  assert.ok(LEGACY_BOONS.every((boon) => boon.cost > 0));
});

test('旧存档补全成就、结局与宗门任务板字段', () => {
  const state = makeState();
  state.achievements = [{ id: 'battle_1', name: '初试锋芒', points: 1, turn: 3 }];
  state.ending = { type: 'ascended', title: '渡劫飞升', legacyEarned: 12, legacyTotal: 30 };
  delete state.sectBoard;
  const normalized = ensureStateDefaults(state);
  assert.equal(normalized.achievements.length, 1);
  assert.equal(normalized.ending.title, '渡劫飞升');
  assert.deepEqual(normalized.sectBoard.missions, []);
});

test('成就总表内 id 唯一', () => {
  const ids = ACHIEVEMENTS.map((item) => item.id);
  assert.equal(new Set(ids).size, ids.length);
});
