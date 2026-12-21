import test from 'node:test';
import assert from 'node:assert/strict';
import { createGameState, ensureStateDefaults } from '../src/renderer/js/game/state.js';
import {
  captureTurn,
  peekTurn,
  popTurn,
  restoreTurn,
  clearTurnStack
} from '../src/renderer/js/game/snapshots.js';

function makeState() {
  return createGameState({
    name: '测试道子',
    gender: '男',
    rootId: 'dual',
    backgroundId: 'rogue'
  });
}

test('回合快照记录行动前状态，且不会嵌套 lastTurn', () => {
  const state = makeState();
  state.turn = 3;
  state.summary = '旧前情';
  const record = captureTurn(state, { userText: '我推门而入', extraInstruction: '重新描写' });
  assert.equal(record.userText, '我推门而入');
  assert.equal(record.extraInstruction, '重新描写');
  assert.equal(record.state.turn, 3);
  assert.equal(record.state.summary, '旧前情');
  assert.equal(record.state.lastTurn, undefined);
  assert.equal(state.lastTurn, record);
});

test('生成失败清理只丢弃当前回合快照', () => {
  const state = makeState();
  clearTurnStack(state.id);
  state.turn = 0;
  captureTurn(state, { userText: '第一回合' });
  state.turn = 1;
  captureTurn(state, { userText: '第二回合' });
  state.turn = 2;

  // 第二回合生成失败：回合数先退回 1，再清理当前回合快照
  state.turn = 1;
  popTurn(state, state.turn);

  assert.equal(peekTurn(state)?.userText, '第一回合');
});

test('重生成前可还原快照并保留存档标识', () => {
  const state = makeState();
  state.turn = 3;
  state.summary = '旧前情';
  captureTurn(state, { userText: '我推门而入' });
  const id = state.id;

  state.turn = 4;
  state.summary = '新前情';
  state.name = '改名道子';

  const record = peekTurn(state);
  assert.equal(record.userText, '我推门而入');
  const restored = restoreTurn(state, record);
  assert.equal(restored.id, id);
  assert.equal(restored.name, '改名道子');
  assert.equal(restored.turn, 3);
  assert.equal(restored.summary, '旧前情');
  assert.equal(restored.lastTurn, undefined);
});

test('持久化后的 lastTurn 可在重启后继续重生成', () => {
  const state = makeState();
  state.turn = 1;
  captureTurn(state, { userText: '静坐吐纳' });
  state.turn = 2;

  clearTurnStack(state.id);
  const loaded = JSON.parse(JSON.stringify(state));
  assert.equal(loaded.lastTurn.state.lastTurn, undefined);

  const record = peekTurn(loaded);
  assert.ok(record);
  assert.equal(record.userText, '静坐吐纳');
  assert.equal(restoreTurn(loaded, record).turn, 1);
});

test('popTurn 清理最近快照，损坏的 lastTurn 会被丢弃', () => {
  const state = makeState();
  state.turn = 0;
  captureTurn(state, { userText: '环顾四周' });
  assert.equal(popTurn(state).userText, '环顾四周');
  assert.equal(state.lastTurn, undefined);
  assert.equal(peekTurn(state), null);

  state.lastTurn = { userText: '缺少状态' };
  ensureStateDefaults(state);
  assert.equal(state.lastTurn, undefined);
});

test('内存快照最多保留十二回合，可连续回退', () => {
  const state = makeState();
  for (let i = 0; i < 15; i += 1) {
    state.turn = i;
    captureTurn(state, { userText: `行动 ${i}` });
  }
  state.turn = 15;
  assert.equal(peekTurn(state).userText, '行动 14');

  let current = state;
  let count = 0;
  let record = peekTurn(current);
  while (record && count < 20) {
    const restored = restoreTurn(current, record);
    popTurn(current);
    current = restored;
    count += 1;
    record = peekTurn(current);
  }
  assert.equal(count, 12);
  assert.equal(current.turn, 3);
});
