import test from 'node:test';
import assert from 'node:assert/strict';
import { createGameState } from '../src/renderer/js/game/state.js';
import {
  SECT_EXCHANGE,
  acceptSectMission,
  ensureSectBoard,
  exchangeSectItem,
  sectRankIndex
} from '../src/renderer/js/game/sect.js';

function makeState(extra = {}) {
  return createGameState({
    name: '宗门测试',
    gender: '男',
    rootId: 'dual',
    backgroundId: 'sect',
    cardId: '',
    presetId: '',
    ...extra
  });
}

test('贡献兑换会扣除贡献并发放物品', () => {
  const state = makeState();
  state.player.sect.rank = '外门弟子';
  state.player.sect.contribution = 100;
  const before = state.inventory.find((item) => item.id === 'heal_pill')?.qty || 0;
  const result = exchangeSectItem(state, 'heal_pill');
  assert.equal(result.ok, true);
  assert.equal(state.player.sect.contribution, 85);
  assert.equal(state.inventory.find((item) => item.id === 'heal_pill')?.qty, before + 1);
});

test('位阶不足与贡献不足时拒绝兑换', () => {
  const state = makeState();
  state.player.sect.rank = '记名弟子';
  state.player.sect.contribution = 500;
  const locked = exchangeSectItem(state, 'art_qingmu');
  assert.equal(locked.ok, false);
  assert.ok(locked.message.includes('晋升'));

  state.player.sect.rank = '外门弟子';
  state.player.sect.contribution = 5;
  const poor = exchangeSectItem(state, 'qi_pill');
  assert.equal(poor.ok, false);
  assert.ok(poor.message.includes('贡献不足'));
  assert.equal(state.player.sect.contribution, 5);
});

test('功法兑换会习得技能且不可重复兑换', () => {
  const state = makeState();
  state.player.sect.rank = '真传弟子';
  state.player.sect.contribution = 300;
  assert.equal(sectRankIndex(state), 3);
  const first = exchangeSectItem(state, 'art_qingmu');
  assert.equal(first.ok, true);
  assert.ok(state.player.skills.includes('青木剑诀'));
  const second = exchangeSectItem(state, 'art_qingmu');
  assert.equal(second.ok, false);
  assert.ok(second.message.includes('已习得'));
});

test('宗门任务板按位阶生成，接取后转为任务', () => {
  const state = makeState();
  state.player.sect.rank = '外门弟子';
  state.player.sect.contribution = 60;
  state.turn = 10;
  state.sectBoard = { turn: -999, missions: [] };
  const board = ensureSectBoard(state);
  assert.equal(board.missions.length, 3);
  assert.ok(board.missions.every((mission) => mission.rank <= 1));
  assert.equal(board.turn, 10);

  const mission = board.missions[0];
  const questBefore = state.quests.length;
  const result = acceptSectMission(state, mission.boardId);
  assert.equal(result.ok, true);
  assert.equal(state.quests.length, questBefore + 1);
  assert.equal(state.sectBoard.missions.length, 2);
  assert.equal(result.quest.kind, 'sect');
  assert.ok(result.quest.rewards.contribution > 0);
});

test('宗门任务板在十五回合后刷新', () => {
  const state = makeState();
  state.player.sect.rank = '外门弟子';
  state.turn = 0;
  state.sectBoard = { turn: -999, missions: [] };
  ensureSectBoard(state);
  const firstIds = state.sectBoard.missions.map((mission) => mission.id);
  state.turn = 14;
  ensureSectBoard(state);
  assert.deepEqual(
    state.sectBoard.missions.map((mission) => mission.id),
    firstIds
  );
  state.turn = 15;
  ensureSectBoard(state);
  assert.equal(state.sectBoard.turn, 15);
});

test('无门无派时不能兑换或接取任务', () => {
  const state = makeState({ backgroundId: 'mortal' });
  assert.equal(state.player.sect.name, '');
  assert.equal(exchangeSectItem(state, SECT_EXCHANGE[0].id).ok, false);
  assert.equal(acceptSectMission(state, 'anything').ok, false);
  assert.deepEqual(ensureSectBoard(state).missions, []);
});
