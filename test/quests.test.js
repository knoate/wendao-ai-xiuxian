import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyStateDelta,
  createGameState,
  ensureStateDefaults
} from '../src/renderer/js/game/state.js';
import { parseStateDelta } from '../src/renderer/js/game/protocol.js';
import { factionStanding, rankForContribution } from '../src/renderer/js/game/quests.js';

function makeState() {
  return createGameState({
    name: '问道者',
    gender: '男',
    rootId: 'dual',
    backgroundId: 'sect',
    cardId: '',
    presetId: ''
  });
}

test('新角色带有初始任务、门派与时间线', () => {
  const state = makeState();
  assert.equal(state.quests.length, 1);
  assert.equal(state.quests[0].title, '仙途初启');
  assert.equal(state.quests[0].status, 'active');
  assert.equal(state.player.sect.name, '七玄门');
  assert.equal(state.player.sect.rank, '记名弟子');
  assert.ok(state.factions.some((faction) => faction.name === '七玄门'));
  assert.ok(state.timeline.some((entry) => entry.title === '踏入仙途'));
});

test('协议解析任务、门派贡献、势力声望与时间线', () => {
  const { delta, warnings } = parseStateDelta(
    JSON.stringify({
      quests: [
        {
          title: '采药七玄门',
          desc: '为丹房采集凝露草。',
          kind: 'sect',
          faction: '七玄门',
          objectives: ['采集凝露草×3', { text: '交回丹房', done: false }],
          rewards: { exp: 30, stones: 20, contribution: 10, reputation: 2 }
        },
        { desc: '缺少标题' }
      ],
      sect: { name: '七玄门', contribution: 10 },
      factions: [{ name: '黄枫谷', type: 'sect', reputation: 5, note: '初次结交' }],
      timelineAdd: [{ kind: 'world', title: '山门异动', text: '夜半有钟声自后山传来。' }]
    })
  );
  assert.ok(warnings.some((text) => text.includes('任务')));
  assert.equal(delta.quests.length, 1);
  assert.equal(delta.quests[0].kind, 'sect');
  assert.equal(delta.quests[0].objectives.length, 2);
  assert.equal(delta.sect.contribution, 10);
  assert.equal(delta.factions[0].reputation, 5);
  assert.equal(delta.timelineAdd[0].title, '山门异动');
});

test('完成任务发放奖励且不会重复发放', () => {
  const state = makeState();
  state.turn = 6;
  const created = applyStateDelta(state, {
    quests: [
      {
        title: '采药七玄门',
        desc: '为丹房采集凝露草。',
        kind: 'sect',
        faction: '七玄门',
        objectives: ['采集凝露草×3', '交回丹房'],
        rewards: { exp: 30, stones: 20, contribution: 10, reputation: 2 }
      }
    ]
  });
  assert.ok(created.changes.some((text) => text.includes('接取')));
  const quest = state.quests.find((item) => item.title === '采药七玄门');
  assert.ok(quest);

  const stonesBefore = state.player.stones;
  const contributionBefore = state.player.sect.contribution;
  const expBefore = state.player.exp;
  applyStateDelta(state, { quests: [{ title: '采药七玄门', status: 'done' }] });
  assert.equal(quest.status, 'done');
  assert.equal(quest.completedTurn, 6);
  assert.ok(quest.objectives.every((item) => item.done));
  assert.equal(state.player.stones, stonesBefore + 20);
  assert.equal(state.player.sect.contribution, contributionBefore + 10);
  assert.ok(state.player.exp > expBefore);
  assert.ok(state.timeline.some((entry) => entry.title.includes('完成任务')));

  const faction = state.factions.find((item) => item.name === '七玄门');
  assert.ok(faction.reputation >= 22);

  const stonesAfter = state.player.stones;
  const contributionAfter = state.player.sect.contribution;
  applyStateDelta(state, { quests: [{ title: '采药七玄门', status: 'done' }] });
  assert.equal(state.player.stones, stonesAfter);
  assert.equal(state.player.sect.contribution, contributionAfter);
});

test('门派贡献可晋升，势力声望可增减', () => {
  const state = makeState();
  state.player.sect.contribution = 40;
  state.player.sect.rank = '记名弟子';
  const result = applyStateDelta(state, { sect: { contribution: 20 } });
  assert.equal(state.player.sect.contribution, 60);
  assert.equal(state.player.sect.rank, '外门弟子');
  assert.ok(result.changes.some((text) => text.includes('晋升')));
  assert.ok(state.timeline.some((entry) => entry.title.includes('晋升')));

  applyStateDelta(state, {
    factions: [{ name: '黄枫谷', type: 'sect', reputation: 25, note: '递上拜帖' }]
  });
  const faction = state.factions.find((item) => item.name === '黄枫谷');
  assert.equal(faction.reputation, 25);
  assert.equal(factionStanding(25).label, '友善');
  assert.ok(state.timeline.some((entry) => entry.title.includes('黄枫谷')));
});

test('贡献决定门派位阶', () => {
  assert.equal(rankForContribution(0), '记名弟子');
  assert.equal(rankForContribution(50), '外门弟子');
  assert.equal(rankForContribution(400), '真传弟子');
  assert.equal(rankForContribution(1800), '长老');
});

test('旧存档会补全任务、门派、势力与时间线字段', () => {
  const state = makeState();
  delete state.quests;
  delete state.factions;
  delete state.timeline;
  delete state.player.sect;
  ensureStateDefaults(state);
  assert.deepEqual(state.quests, []);
  assert.ok(Array.isArray(state.factions));
  assert.deepEqual(state.timeline, []);
  assert.equal(state.player.sect.name, '');
  assert.equal(state.player.sect.contribution, 0);
});
