import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createGameState,
  ensureStateDefaults,
  upsertBeast,
  removeBeast,
  applyStateDelta
} from '../src/renderer/js/game/state.js';
import { normalizeBeasts, beastStatusLabel } from '../src/renderer/js/game/beasts.js';
import { parseStateDelta } from '../src/renderer/js/game/protocol.js';
import { buildSnapshot } from '../src/renderer/js/game/prompt.js';

function makeState() {
  return createGameState({
    name: '灵兽测试',
    gender: '男',
    rootId: 'dual',
    backgroundId: 'sect',
    cardId: '',
    presetId: ''
  });
}

test('upsertBeast 收录、更新状态并保留已有字段', () => {
  const state = makeState();
  const first = upsertBeast(state, {
    name: '小青',
    kind: 'spirit',
    species: '青狐',
    status: 'wild',
    abilities: ['吐纳', '追踪', '灵嗅', '疾行', '多余'],
    note: '山道旁出现'
  });

  assert.equal(first.created, true);
  assert.equal(state.beasts.length, 1);
  assert.equal(first.beast.id.length > 0, true);
  assert.equal(first.beast.status, 'wild');
  assert.equal(first.beast.abilities.length, 4);
  assert.equal(first.beast.firstMetTurn, 0);

  const updated = upsertBeast(state, { name: '小青', status: 'bonded' });
  assert.equal(updated.created, false);
  assert.equal(updated.statusChanged, true);
  assert.equal(updated.beast.status, 'bonded');
  assert.equal(updated.beast.species, '青狐');
  assert.equal(updated.beast.abilities.length, 4);
  assert.equal(updated.beast.location, state.location);

  assert.equal(removeBeast(state, '小青').name, '小青');
  assert.equal(state.beasts.length, 0);
});

test('normalizeBeasts 兼容旧存档并去重', () => {
  const list = normalizeBeasts(
    [
      { name: '铁卫', kind: 'puppet', status: 'bonded' },
      { name: '铁卫', kind: 'spirit' },
      { name: '' },
      null
    ],
    3
  );

  assert.equal(list.length, 1);
  assert.equal(list[0].kind, 'puppet');
  assert.equal(beastStatusLabel(list[0]), '已炼化');
  assert.ok(list[0].id);
  assert.equal(list[0].firstMetTurn, 3);
});

test('parseStateDelta 解析灵兽与傀儡并限制能力数量', () => {
  const { delta, errors } = parseStateDelta(
    JSON.stringify({
      beasts: [
        {
          name: '小青',
          kind: 'spirit',
          species: '青狐',
          rank: '一阶',
          status: 'bonded',
          location: '青牛山',
          abilities: ['吐纳', '追踪', '灵嗅', '疾行', '多余'],
          note: '认主'
        },
        { name: '铁卫', kind: 'puppet', status: 'bonded', material: '未知字段' }
      ]
    })
  );

  assert.deepEqual(errors, []);
  assert.equal(delta.beasts.length, 2);
  assert.equal(delta.beasts[0].status, 'bonded');
  assert.equal(delta.beasts[0].abilities.length, 4);
  assert.equal(delta.beasts[1].kind, 'puppet');
  assert.equal(delta.beasts[1].material, undefined);
});

test('applyStateDelta 会写入灵兽记录并生成变更提示', () => {
  const state = makeState();
  const applied = applyStateDelta(state, {
    beasts: [{ name: '小青', kind: 'spirit', status: 'bonded' }]
  });

  assert.equal(state.beasts.length, 1);
  assert.ok(applied.changes.some((change) => change.includes('收录灵兽「小青」')));
});

test('状态快照包含灵兽与傀儡，旧存档自动补字段', () => {
  const state = makeState();
  upsertBeast(state, {
    name: '小青',
    kind: 'spirit',
    species: '青狐',
    rank: '一阶',
    status: 'bonded'
  });
  const snapshot = buildSnapshot(state);
  assert.match(snapshot, /灵兽与傀儡：灵兽「小青」/);
  assert.match(snapshot, /认主/);

  state.beasts = undefined;
  ensureStateDefaults(state);
  assert.deepEqual(state.beasts, []);
});
