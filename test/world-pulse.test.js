import test from 'node:test';
import assert from 'node:assert/strict';
import { createGameState, ensureStateDefaults } from '../src/renderer/js/game/state.js';
import { advanceWorldPulse, PULSE_LIMIT } from '../src/renderer/js/game/world-pulse.js';
import { buildMessages, buildSnapshot } from '../src/renderer/js/game/prompt.js';

function makeState() {
  const state = createGameState({
    name: '观澜',
    gender: '男',
    rootId: 'dual',
    backgroundId: 'rogue',
    startSceneId: 'caixia_wilds'
  });
  state.id = 'pulse-test-save';
  state.turn = 5;
  state.npcs = [
    { name: '韩立', location: '青牛镇', relationship: '友善', affinity: 20, note: '' },
    { name: '墨大夫', location: '神手谷', relationship: '陌生', affinity: 0, note: '' }
  ];
  state.worldPulse = [];
  return state;
}

function plain(entries) {
  return entries.map((entry) => ({
    kind: entry.kind,
    text: entry.text,
    npc: entry.npc,
    location: entry.location,
    turn: entry.turn
  }));
}

test('世界动态按回合并用确定性随机生成，同一回合不重复', () => {
  const first = makeState();
  const second = makeState();
  const a = advanceWorldPulse(first);
  const b = advanceWorldPulse(second);

  assert.ok(a.length >= 1 && a.length <= 2);
  assert.deepEqual(plain(a), plain(b));
  assert.equal(first.worldPulse.length, a.length);

  const again = advanceWorldPulse(first);
  assert.deepEqual(again, []);
  assert.equal(first.worldPulse.length, a.length);
});

test('人物动向会让远方人物改变位置并留下动态', () => {
  const state = makeState();
  const npc = state.npcs[0];
  const before = npc.location;
  // next 恒为 0 让每回合产生两条；int 取最大值让首个事件落在 travel 分支。
  const rng = { next: () => 0, int: (min, max) => max };

  const events = advanceWorldPulse(state, { rng, force: true });
  const travel = events.find((entry) => entry.kind === 'travel');
  assert.ok(travel, '应生成行踪动态');
  assert.match(travel.text, /离开/);
  assert.notEqual(npc.location, before);
  assert.equal(npc.location, travel.location);
  assert.equal(npc.updatedTurn, state.turn);
});

test('善意人物捎来口信时好感小幅提升', () => {
  const state = makeState();
  // 第一个 int 选人物（韩立），第二个 int 选到 tidings 分支。
  const values = [0, 2];
  let index = 0;
  const rng = {
    next: () => 0,
    int: (min, max) => {
      const value = values[Math.min(index++, values.length - 1)];
      return Math.max(min, Math.min(max, value));
    }
  };

  const events = advanceWorldPulse(state, { rng, force: true });
  const tidings = events.find((entry) => entry.kind === 'tidings');
  assert.ok(tidings, '应生成音讯动态');
  assert.match(tidings.text, /捎来口信/);
  assert.equal(state.npcs[0].affinity, 21);
  assert.equal(state.npcs[0].relationship, '友善');
});

test('世界动态最多保留上限条数', () => {
  const state = makeState();
  state.worldPulse = Array.from({ length: PULSE_LIMIT }, (_, index) => ({
    id: `old_${index}`,
    kind: 'world',
    text: `旧闻 ${index}`,
    turn: index + 1,
    time: { year: 1, month: 1, day: 1, hour: 8 }
  }));
  state.turn = PULSE_LIMIT + 1;

  advanceWorldPulse(state, { rng: { next: () => 0, int: () => 0 } });
  assert.equal(state.worldPulse.length, PULSE_LIMIT);
  assert.equal(state.worldPulse.at(-1).turn, PULSE_LIMIT + 1);
});

test('旧存档会清洗世界动态并补齐默认字段', () => {
  const state = makeState();
  state.worldPulse = [
    null,
    { text: '   ' },
    { text: '有异光冲霄', kind: 'omen', turn: '3', location: '青牛镇' },
    { text: 'x'.repeat(300), turn: -2 }
  ];

  ensureStateDefaults(state);
  assert.equal(state.worldPulse.length, 2);
  const entry = state.worldPulse[0];
  assert.equal(entry.kind, 'omen');
  assert.equal(entry.turn, 3);
  assert.equal(entry.location, '青牛镇');
  assert.ok(state.worldPulse[1].text.length <= 120);
  assert.equal(state.worldPulse[1].turn, 0);
  assert.equal(state.worldPulse[1].kind, 'world');
});

test('提示词快照与规则包含世界动态', () => {
  const state = makeState();
  state.worldPulse = [
    {
      id: 'p1',
      kind: 'travel',
      text: '韩立离开青牛镇，动身往神手谷去了。',
      npc: '韩立',
      location: '神手谷',
      turn: 4,
      time: { year: 1, month: 1, day: 2, hour: 9 }
    }
  ];

  const snapshot = buildSnapshot(state);
  assert.match(snapshot, /世界动态：/);
  assert.match(snapshot, /韩立离开青牛镇/);

  const { messages } = buildMessages({
    state,
    loreEntries: [],
    userInput: '我继续赶路。'
  });
  assert.ok(messages.some((message) => message.content.includes('【世界动态】')));
  assert.ok(messages.some((message) => message.content.includes('韩立离开青牛镇')));
});
