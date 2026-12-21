import test from 'node:test';
import assert from 'node:assert/strict';
import { buildScenePrompt, isKeyScene, shouldAutoIllustrate } from '../src/renderer/js/game/scene.js';

test('关键场景识别：遭遇与突破类描写', () => {
  assert.equal(isKeyScene('寻常赶路。', {}), false);
  assert.equal(isKeyScene('前方林中有妖兽扑出。', {}), true);
  assert.equal(isKeyScene('你盘膝坐下。', { encounter: { name: '妖狼', tier: 1 } }), true);
  assert.equal(isKeyScene('雷云汇聚，你开始冲击瓶颈。', {}), true);
});

test('自动配图开关与冷却', () => {
  const state = { turn: 5, flags: {}, location: '彩霞山', name: '韩立' };
  const off = { image: { autoScene: false } };
  const on = { image: { autoScene: true, style: '水墨风' } };
  assert.equal(shouldAutoIllustrate(state, off, '妖兽扑出。', {}), false);
  assert.equal(shouldAutoIllustrate(state, on, '寻常赶路。', {}), false);
  assert.equal(shouldAutoIllustrate(state, on, '妖兽扑出。', {}), true);

  state.flags.lastAutoImageTurn = 4;
  assert.equal(shouldAutoIllustrate(state, on, '妖兽扑出。', {}), false);
  state.flags.lastAutoImageTurn = 2;
  assert.equal(shouldAutoIllustrate(state, on, '妖兽扑出。', {}), true);
});

test('AI 标了插图位置时不受冷却限制', () => {
  const state = { turn: 10, flags: { lastAutoImageTurn: 10 } };
  assert.equal(
    shouldAutoIllustrate(state, { image: { autoScene: true } }, '普通对话', {}, [
      { description: '飞舟破空' }
    ]),
    true
  );
  assert.equal(
    shouldAutoIllustrate(state, { image: { autoScene: true } }, '普通对话', {}, []),
    false
  );
});

test('放宽配图场景后日常画面可触发，冷却缩短为一回合', () => {
  const state = { turn: 5, flags: {}, location: '彩霞山', name: '韩立' };
  const relaxed = { image: { autoScene: true, sceneMode: 'relaxed' } };
  assert.equal(shouldAutoIllustrate(state, relaxed, '暮色落在青石小径上，竹影随风摇晃。', {}), true);

  state.flags.lastAutoImageTurn = 5;
  assert.equal(shouldAutoIllustrate(state, relaxed, '暮色落在青石小径上，竹影随风摇晃。', {}), false);
  state.turn = 6;
  assert.equal(shouldAutoIllustrate(state, relaxed, '暮色落在青石小径上，竹影随风摇晃。', {}), true);
});

test('场景提示词包含风格、剧情、地点与人物', () => {
  const prompt = buildScenePrompt(
    { image: { style: '水墨风' } },
    { location: '彩霞山', name: '韩立' },
    '林间妖兽扑出。\n\n【抉择】1. 拔剑'
  );
  assert.ok(prompt.includes('水墨风'));
  assert.ok(prompt.includes('林间妖兽扑出。'));
  assert.ok(!prompt.includes('【抉择】'));
  assert.ok(prompt.includes('彩霞山'));
  assert.ok(prompt.includes('韩立'));
});
