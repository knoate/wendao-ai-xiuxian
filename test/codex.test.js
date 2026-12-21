import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyCodexDelta,
  codexSnapshot,
  normalizeCodex,
  sanitizeCodexEntry
} from '../src/renderer/js/game/codex.js';
import { parseStateDelta } from '../src/renderer/js/game/protocol.js';
import {
  applyStateDelta,
  createGameState,
  ensureStateDefaults
} from '../src/renderer/js/game/state.js';
import { buildMessages, buildSnapshot } from '../src/renderer/js/game/prompt.js';

function makeState() {
  const state = createGameState({
    name: '万物谱测试',
    gender: '男',
    rootId: 'dual',
    backgroundId: 'rogue',
    startSceneId: 'caixia_wilds'
  });
  state.turn = 12;
  return state;
}

function entryOf(state, name) {
  return (state.codex || []).find((entry) => entry.name === name);
}

test('万物谱条目：校验类型与名称，限制丹方材料数量', () => {
  assert.equal(sanitizeCodexEntry({ kind: 'herb', name: '凝露草' }).kind, 'herb');
  assert.equal(sanitizeCodexEntry({ kind: 'unknown', name: '凝露草' }), null);
  assert.equal(sanitizeCodexEntry({ kind: 'herb', name: '   ' }), null);

  const formula = sanitizeCodexEntry({
    kind: 'formula',
    name: '聚气散',
    effect: '恢复灵力',
    materials: [
      { name: '凝露草', qty: 2 },
      { name: '一阶妖丹', qty: 1 },
      '凝露草'
    ]
  });
  assert.deepEqual(formula.materials, [
    { name: '凝露草', qty: 3 },
    { name: '一阶妖丹', qty: 1 }
  ]);
});

test('状态协议：解析 codexAdd 并忽略无效条目', () => {
  const { delta, warnings } = parseStateDelta(
    JSON.stringify({
      codexAdd: [
        { kind: 'herb', name: '凝露草', effect: '凝聚灵气' },
        { kind: 'herb', name: '' },
        { kind: 'unknown', name: '怪东西' },
        { kind: 'formula', name: '聚气散', materials: [{ name: '凝露草', qty: 2 }] }
      ]
    })
  );
  assert.equal(delta.codexAdd.length, 2);
  assert.equal(delta.codexAdd[0].name, '凝露草');
  assert.equal(delta.codexAdd[1].materials.length, 1);
  assert.ok(warnings.some((text) => text.includes('万物谱')));
});

test('应用增量：收录灵草与丹方，丹方材料自动补条目', () => {
  const state = makeState();
  state.codex = [];
  const result = applyStateDelta(state, {
    codexAdd: [
      {
        kind: 'formula',
        name: '聚气散',
        effect: '恢复灵力四十点',
        materials: [
          { name: '凝露草', qty: 2 },
          { name: '一阶妖丹', qty: 1 }
        ]
      }
    ]
  });
  assert.equal(state.codex.length, 3);
  assert.equal(entryOf(state, '聚气散').kind, 'formula');
  assert.equal(entryOf(state, '凝露草').kind, 'material');
  assert.match(entryOf(state, '凝露草').effect, /聚气散/);
  assert.ok(result.changes.some((text) => text.includes('收录丹方「聚气散」')));
  assert.ok(result.changes.some((text) => text.includes('收录材料「一阶妖丹」')));
});

test('应用增量：同名灵草升级并补充功效，不重复收录', () => {
  const state = makeState();
  state.codex = [];
  applyStateDelta(state, {
    codexAdd: [
      {
        kind: 'formula',
        name: '聚气散',
        materials: [{ name: '凝露草', qty: 2 }]
      }
    ]
  });
  applyStateDelta(state, {
    codexAdd: [{ kind: 'herb', name: '凝露草', effect: '凝聚灵气，清心明目', source: '彩霞山' }]
  });
  assert.equal(state.codex.filter((entry) => entry.name === '凝露草').length, 1);
  const herb = entryOf(state, '凝露草');
  assert.equal(herb.kind, 'herb');
  assert.equal(herb.effect, '凝聚灵气，清心明目');
  assert.equal(herb.updatedTurn, 12);
});

test('应用增量：获得物品时自动记入万物谱', () => {
  const state = makeState();
  state.codex = [];
  applyStateDelta(state, { addItems: [{ id: 'spirit_herb', qty: 2 }] });
  const herb = entryOf(state, '凝露草');
  assert.ok(herb);
  assert.equal(herb.kind, 'material');
  assert.match(herb.desc, /常见灵草/);
});

test('应用增量：获得物品不会覆盖剧情已写明的灵草信息', () => {
  const state = makeState();
  state.codex = [];
  applyStateDelta(state, {
    codexAdd: [
      { kind: 'herb', name: '凝露草', effect: '凝聚灵气', desc: '生于阴湿石缝' }
    ]
  });
  applyStateDelta(state, { addItems: [{ id: 'spirit_herb', qty: 1 }] });
  const herb = entryOf(state, '凝露草');
  assert.equal(herb.effect, '凝聚灵气');
  assert.equal(herb.desc, '生于阴湿石缝');
});

test('旧存档迁移：去重并保留合法条目', () => {
  const state = makeState();
  state.codex = [
    { kind: 'herb', name: '凝露草', effect: '凝聚灵气' },
    { kind: 'material', name: '凝露草', effect: '可入药' },
    { kind: 'invalid', name: '不存在' }
  ];
  ensureStateDefaults(state);
  assert.equal(state.codex.length, 1);
  assert.equal(state.codex[0].kind, 'herb');
  assert.equal(state.codex[0].effect, '可入药');
  assert.ok(state.codex[0].id);
});

test('提示词：包含万物谱协议与当前收录摘要', () => {
  const state = makeState();
  state.codex = [];
  applyCodexDelta(state, [
    { kind: 'herb', name: '凝露草', effect: '凝聚灵气' },
    { kind: 'formula', name: '聚气散', effect: '恢复灵力', materials: [{ name: '凝露草', qty: 2 }] }
  ]);
  state.turn = 12;

  const snapshot = buildSnapshot(state);
  assert.match(snapshot, /万物谱：/);
  assert.match(snapshot, /丹方「聚气散」：恢复灵力（需凝露草）/);

  const { messages } = buildMessages({
    state,
    card: null,
    loreEntries: [],
    preset: null,
    userInput: '继续。'
  });
  const system = messages
    .filter((message) => message.role === 'system')
    .map((message) => message.content)
    .join('\n');
  assert.match(system, /【万物谱协议】/);
  assert.match(system, /"codexAdd"/);
  assert.match(system, /每回合最多三条/);
});

test('万物谱摘要：只列最近条目并提示省略数量', () => {
  const list = Array.from({ length: 10 }, (_, index) => ({
    kind: 'herb',
    name: `灵草${index}`,
    effect: `功效${index}`,
    updatedTurn: index
  }));
  const snapshot = codexSnapshot({ codex: normalizeCodex(list) }, 8);
  assert.match(snapshot, /灵草9/);
  assert.ok(!snapshot.includes('灵草0'));
  assert.match(snapshot, /等2条/);
});
