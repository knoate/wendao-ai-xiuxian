import test from 'node:test';
import assert from 'node:assert/strict';
import {
  advanceHours,
  advanceTime,
  applyStateDelta,
  createGameState,
  gainExp,
  upsertNpc,
  ensureStateDefaults
} from '../src/renderer/js/game/state.js';
import { attackOf, stageNeed, maxHp } from '../src/renderer/js/game/stats.js';

function makeState() {
  return createGameState({
    name: '测试道子',
    gender: '男',
    rootId: 'heaven',
    backgroundId: 'sect',
    cardId: '',
    presetId: ''
  });
}

test('时间推进恢复气血、记录季节并累计年龄', () => {
  const state = makeState();
  state.player.hp = 10;
  state.player.spirit = 0;
  state.time = { year: 1, month: 1, day: 1 };
  const events = advanceTime(state, 100);
  assert.ok(state.player.hp > 10);
  assert.ok(state.player.spirit > 0);
  assert.equal(state.time.month, 4);
  assert.equal(state.time.day, 11);
  assert.equal(state.player.age, 16);
  assert.ok(events.some((text) => text.includes('静养')));
  assert.ok((state.timeline || []).some((entry) => entry.title.includes('季')));

  advanceTime(state, 370);
  assert.equal(state.player.age, 17);
});

test('时辰推进更新小时，跨午夜时推进日期', () => {
  const state = makeState();
  state.time = { year: 1, month: 1, day: 1, hour: 8 };

  assert.deepEqual(advanceHours(state, 4), []);
  assert.deepEqual(state.time, { year: 1, month: 1, day: 1, hour: 12 });

  advanceHours(state, 16);
  assert.deepEqual(state.time, { year: 1, month: 1, day: 2, hour: 4 });

  assert.deepEqual(advanceHours(state, 0), []);
  assert.equal(state.time.hour, 4);
});

test('旧存档缺少小时时补为辰时', () => {
  const state = makeState();
  state.time = { year: 1, month: 3, day: 5 };
  ensureStateDefaults(state);
  assert.equal(state.time.hour, 8);
});

test('applyStateDelta 支持 timeHours 与 timeAdvance', () => {
  const state = makeState();
  state.time = { year: 1, month: 1, day: 1, hour: 8 };

  applyStateDelta(state, { timeHours: 5 });
  assert.deepEqual(state.time, { year: 1, month: 1, day: 1, hour: 13 });

  applyStateDelta(state, { timeAdvance: 2 });
  assert.deepEqual(state.time, { year: 1, month: 1, day: 3, hour: 13 });
});

test('旧存档中的 SillyTavern XML 包装会在加载时清理', () => {
  const state = makeState();
  state.history = [
    {
      role: 'assistant',
      content:
        '<dream_scene><date>第1年</date></dream_scene><dream_plot><dream_body>旧日正文。</dream_body></dream_plot>'
    },
    { role: 'user', content: '我推门而入。' }
  ];
  ensureStateDefaults(state);
  assert.equal(state.history[0].content, '旧日正文。');
  assert.equal(state.history[1].content, '我推门而入。');
});

test('新角色数值合法', () => {
  const state = makeState();
  assert.equal(state.player.realm, 0);
  assert.equal(state.player.stage, 0);
  assert.equal(state.player.hp, maxHp(state.player));
  assert.ok(state.player.stones > 0);
  assert.ok(state.player.skills.includes('引气诀'));
});

test('修为累积会自动晋升小境界并封顶炼气十三层', () => {
  const state = makeState();
  const events = gainExp(state, 5000);
  assert.ok(events.length > 0);
  assert.equal(state.player.stage, 12);
  assert.ok(state.player.exp <= stageNeed(state.player));
});

test('剧情单回合修为增量受当前层需求约束，不会一回合连跳', () => {
  const state = makeState();
  const need = stageNeed(state.player);
  const before = state.player.exp;
  applyStateDelta(state, { exp: need * 5 });
  const gained = state.player.exp - before;
  assert.equal(state.player.stage, 0);
  assert.ok(state.player.exp < need);
  assert.ok(gained <= Math.ceil(need * 0.5), `单回合修为增长过多：${gained}/${need}`);
});

test('mapMove 可定位宗门内部的小地点', () => {
  const state = makeState();
  const counts = new Map();
  for (const node of state.map.nodes) {
    for (const place of node.places || []) {
      counts.set(place.name, (counts.get(place.name) || 0) + 1);
    }
  }
  const nodeNames = new Set(state.map.nodes.map((node) => node.name));
  const host = state.map.nodes.find((node) =>
    (node.places || []).some(
      (place) =>
        place.discovered !== false && counts.get(place.name) === 1 && !nodeNames.has(place.name)
    )
  );
  assert.ok(host, '测试地图应包含唯一的内部地点');
  const place = host.places.find(
    (item) =>
      item.discovered !== false && counts.get(item.name) === 1 && !nodeNames.has(item.name)
  );

  applyStateDelta(state, { mapMove: '青牛镇' });
  const applied = applyStateDelta(state, { mapDiscover:[host.name], mapMove: place.name });
  assert.equal(state.map.currentId, host.id);
  assert.equal(state.map.currentPlaceId, place.id);
  assert.equal(state.location, `${host.name} · ${place.name}`);
  assert.ok(applied.changes.some((item) => item.includes(place.name)));
});

test('精力不足会削弱战力并降低修炼收益', () => {
  const state = makeState();
  const fullAtk = attackOf(state.player, state);
  state.player.stamina = 0;
  assert.ok(attackOf(state.player, state) < fullAtk);
  const before = state.player.exp;
  gainExp(state, 10);
  assert.ok(state.player.exp - before <= 9);
});

test('天灵根获得修为加成', () => {
  const state = makeState();
  const before = state.player.exp;
  gainExp(state, 10);
  assert.equal(state.player.exp - before, 15);
});

test('upsertNpc 按姓名合并并保留初识回合', () => {
  const state = makeState();
  state.turn = 3;
  assert.equal(upsertNpc(state, { name: '韩立', realm: '炼气三层', relationship: '友善' }), true);
  const npc = state.npcs[0];
  assert.ok(npc.id);
  assert.equal(npc.firstMetTurn, 3);

  state.turn = 5;
  assert.equal(upsertNpc(state, { name: '韩立', realm: '炼气五层', note: '近况有变' }), true);
  assert.equal(state.npcs.length, 1);
  assert.equal(state.npcs[0].id, npc.id);
  assert.equal(state.npcs[0].realm, '炼气五层');
  assert.equal(state.npcs[0].relationship, '友善');
  assert.equal(state.npcs[0].firstMetTurn, 3);
  assert.equal(state.npcs[0].updatedTurn, 5);
});

test('upsertNpc 限制人物总数与空姓名', () => {
  const state = makeState();
  assert.equal(upsertNpc(state, { name: '   ' }), false);
  for (let i = 0; i < 61; i += 1) upsertNpc(state, { name: `人物${i}` });
  assert.equal(state.npcs.length, 60);
});
