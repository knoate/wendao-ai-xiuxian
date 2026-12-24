import test from 'node:test';
import assert from 'node:assert/strict';
import { createGameState, ensureStateDefaults } from '../src/renderer/js/game/state.js';
import { createBattle, battleAction, finishBattle } from '../src/renderer/js/game/battle.js';
import { talkToNpc } from '../src/renderer/js/game/npc-actions.js';
import { buildMessages } from '../src/renderer/js/game/prompt.js';
import {
  battleReport, followUps, highlights, parseBattleStory, requestBattleStory, storyMessages, storyStillCurrent
} from '../src/renderer/js/game/battle-story.js';

function duel(choice = 'mercy') {
  const state = createGameState({ name: '沈清远', rootId: 'dual', backgroundId: 'rogue' });
  const foe = { name: '柳七', npcId: 'n1', atk: 1, def: 1, hp: 1, maxHp: 1, realm: 0, stage: 0, exp: 1, stones: 12 };
  state.npcs = [{ id: 'n1', name: '柳七', relationship: '陌生', affinity: 0 }];
  const battle = createBattle(state, foe);
  battle.dice = { pool: [20], index: 0, draws: 0 };
  battleAction(state, battle, 'attack');
  const result = finishBattle(state, battle, choice);
  const report = battleReport(state, battle, result);
  const message = { role: 'assistant', kind: 'battle', content: result.narrative, battleReport: report };
  state.history.push(message);
  return { state, battle, result, report, message };
}

const valid = {
  scene: '你一掌推开柳七的剑锋，收劲时恰好停在他肩头。',
  aftermath: '柳七捡起佩剑，向你郑重地行了一礼。',
  choices: ['询问柳七的来历', '收势调息']
};

test('本地战报使用真实回合和判定，因果和长期记忆不会重复结算', () => {
  const { state, battle, result, report } = duel();
  assert.equal(report.rounds, 1);
  assert.match(report.moments[0], /第1合.*柳七/);
  assert.match(report.karma, /留情/);
  assert.equal(finishBattle(state, battle), result);
  assert.equal(state.player.karma.filter(k => k === report.karma).length, 1);
  assert.equal(state.memory.events.filter(m => m.text.includes('柳七')).length, 1);
  assert.equal(followUps(report).length, 2);
  assert.deepEqual(followUps({ outcome: '陨落' }), []);
});

test('留情与索赔影响读档后的首次交谈，之后恢复正常', () => {
  for (const choice of ['mercy', 'levy']) {
    const { state } = duel(choice);
    const restored = ensureStateDefaults(JSON.parse(JSON.stringify(state)));
    const npc = restored.npcs[0];
    const before = npc.affinity;
    assert.ok(talkToNpc(restored, npc).ok);
    assert.equal(npc.affinity - before, choice === 'mercy' ? 5 : 0);
    assert.equal(npc.battleAftermath, undefined);
    restored.turn++;
    const next = npc.affinity;
    talkToNpc(restored, npc);
    assert.equal(npc.affinity - next, choice === 'mercy' ? 3 : 2);
  }
});

test('长战报只取八个关键事件，保留首尾与转折的先后顺序', () => {
  const log = Array.from({length: 30}, (_,i) => ({ round: i + 1, kind: 'player', text: '出招' + i }));
  log[9].reaction = '破盾';
  const moments = highlights(log);
  assert.equal(moments.length, 8);
  assert.match(moments[0], /第1合/);
  assert.match(moments[1], /第10合/);
  assert.match(moments.at(-1), /第30合/);
});

test('一次请求包含结算、战斗片段和因果，响应只读取叙事和选项', async () => {
  const { state, report } = duel();
  const messages = storyMessages(state, report);
  assert.ok(messages[1].content.includes(report.karma));
  assert.ok(messages[1].content.includes(report.moments[0]));
  let requests = 0;
  const llm = { chat: async () => {
    requests++;
    return { ok: true, text: JSON.stringify(valid) };
  }};
  const snapshot = JSON.stringify(state);
  assert.deepEqual(await requestBattleStory(llm, 'mock', messages, report), valid);
  assert.equal(requests, 1);
  assert.equal(JSON.stringify(state), snapshot);
});

test('异常回复、改写结局、状态块和无效选项均回退本地战报', () => {
  const { report } = duel();
  assert.equal(parseBattleStory('不是 JSON', report), null);
  for (const patch of [{ state: { hp: 0 } }, { scene: '你最终战败' }, { aftermath: '柳七当场毙命' },
    { scene: '[[交手]]' }, { choices: ['调息','调息'] }, { choices: [null] }]) {
    assert.equal(parseBattleStory(JSON.stringify({ ...valid, ...patch }), report), null);
  }
});

test('断网或超时不抛错，超时只中止该战报请求', async () => {
  const { report } = duel();
  let aborted;
  const llm = { chat: () => new Promise(() => {}), abort: id => { aborted = id; } };
  assert.equal(await requestBattleStory(llm, 'story-1', [], report, 5), null);
  assert.equal(aborted, 'story-1');
  llm.chat = async () => { throw new Error('offline'); };
  assert.equal(await requestBattleStory(llm, 'story-2', [], report), null);
});

test('切换存档、下一回合、连续开战、界面更换消息后丢弃迟到的叙事', () => {
  const { state, message } = duel();
  const turn = state.turn;
  const seed = state.player.rngSeed;
  const current = active => storyStillCurrent(state, active, message, turn, seed);
  assert.ok(current(state));
  assert.ok(!current(structuredClone(state)));
  state.turn++;
  assert.ok(!current(state));
  state.turn--;
  state.player.rngSeed++;
  assert.ok(!current(state));
  state.player.rngSeed = seed;
  state.history.push({ role: 'assistant', content: '另一场战斗' });
  assert.ok(!current(state));
});

test('下一次推演读取本地结算锚点，旧存档仍可读取原文', () => {
  const { state, message, report } = duel();
  message.content = '说书人描写';
  const anchor = () => buildMessages({ state, loreEntries: [], userInput: '继续' }).messages
    .find(m => m.content.includes('【斗法结算锚点】')).content;
  assert.ok(anchor().includes(report.facts));
  assert.ok(!anchor().includes('说书人描写'));
  delete message.battleReport;
  assert.ok(anchor().includes('说书人描写'));
});
