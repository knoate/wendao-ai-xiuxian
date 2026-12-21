import test from 'node:test';
import assert from 'node:assert/strict';
import { createGameState } from '../src/renderer/js/game/state.js';
import { buildMessages, buildSnapshot } from '../src/renderer/js/game/prompt.js';

function makeState() {
  const state = createGameState({
    name: '提示词测试者',
    gender: '男',
    rootId: 'dual',
    backgroundId: 'rogue',
    startSceneId: 'caixia_wilds'
  });
  state.turn = 20;
  state.location = '彩霞山外围';
  return state;
}

function snapshotLine(snapshot, prefix) {
  return snapshot.split('\n').find((line) => line.startsWith(prefix)) || '';
}

test('提示词压缩：人物按相关性保留并限制数量', () => {
  const state = makeState();
  const filler = Array.from({ length: 8 }, (_, index) => ({
    name: `路人${index + 1}`,
    relationship: '陌生',
    affinity: 0,
    updatedTurn: 0
  }));
  state.npcs = [
    ...filler,
    { name: '同伴甲', companion: true, updatedTurn: 0 },
    { name: '同地乙', location: state.location, updatedTurn: 0 },
    { name: '高好感丙', affinity: 80, updatedTurn: 0 },
    { name: '新近丁', updatedTurn: state.turn }
  ];

  const line = snapshotLine(buildSnapshot(state), '人物：');
  assert.match(line, /同伴甲/);
  assert.match(line, /同地乙/);
  assert.match(line, /高好感丙/);
  assert.match(line, /新近丁/);
  assert.match(line, /等4人未列/);
  assert.equal((line.match(/（/g) || []).length, 8);
});

test('提示词压缩：背包超量时保留高价值条目并提示省略', () => {
  const state = makeState();
  state.customItems = {};
  state.inventory = [];
  for (let index = 0; index < 30; index += 1) {
    const id = `mat_${index}`;
    state.customItems[id] = {
      name: index === 29 ? '贵重材料' : `材料${index}`,
      kind: 'material',
      type: 'sell',
      value: index === 29 ? 1000 : index
    };
    state.inventory.push({ id, qty: 1 });
  }

  const line = snapshotLine(buildSnapshot(state), '物品：');
  assert.match(line, /贵重材料/);
  assert.match(line, /等12种未列/);
  assert.equal((line.match(/×/g) || []).length, 18);
});

test('提示词压缩：自定义物品 id 限制数量并优先保留已持有物品', () => {
  const state = makeState();
  state.customItems = {};
  for (let index = 0; index < 30; index += 1) {
    const id = `custom_${index}`;
    state.customItems[id] = { name: `自定义物品${index}`, kind: 'material', type: 'sell', value: 1 };
  }
  state.inventory = [{ id: 'custom_25', qty: 1 }];

  const { messages } = buildMessages({
    state,
    card: null,
    loreEntries: [],
    preset: null,
    userInput: '看看四周。'
  });
  const system = messages
    .filter((message) => message.role === 'system')
    .map((message) => message.content)
    .join('\n');
  const line = system.split('\n').find((item) => item.startsWith('【可用物品 id】')) || '';
  assert.match(line, /custom_25（自定义物品25）/);
  assert.match(line, /等10个自定义物品未列/);
  assert.match(line, /heal_pill（疗伤丹）/);
});
