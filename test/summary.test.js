import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildSummaryPrompt,
  cleanSummary,
  shouldRefreshSummary
} from '../src/renderer/js/game/summary.js';

test('摘要刷新按回合间隔触发，可关闭', () => {
  const state = { turn: 2, flags: {}, history: [] };
  assert.equal(shouldRefreshSummary(state, {}), false);
  state.turn = 3;
  assert.equal(shouldRefreshSummary(state, {}), true);

  state.turn = 8;
  state.flags.lastSummaryTurn = 3;
  assert.equal(shouldRefreshSummary(state, {}), true);
  state.flags.lastSummaryTurn = 4;
  assert.equal(shouldRefreshSummary(state, {}), false);

  state.turn = 20;
  assert.equal(shouldRefreshSummary(state, { summary: { enabled: false } }), false);
});

test('摘要提示词包含前情与最近回合', () => {
  const messages = buildSummaryPrompt({
    summary: '你在七玄门采药。',
    history: [
      { role: 'user', content: '我去丹房交任务。' },
      { role: 'assistant', content: '丹房执事收下灵草。' }
    ]
  });
  assert.equal(messages.length, 2);
  assert.ok(messages[0].content.includes('摘要器'));
  assert.ok(messages[1].content.includes('你在七玄门采药'));
  assert.ok(messages[1].content.includes('玩家：我去丹房交任务'));
  assert.ok(messages[1].content.includes('叙事：丹房执事收下灵草'));
});

test('摘要文本清洗引号与空白', () => {
  assert.equal(cleanSummary('  “你在七玄门采药。  ” '), '你在七玄门采药。');
  assert.equal(cleanSummary('', ''), '');
  assert.ok(cleanSummary('x'.repeat(900)).length <= 800);
});
