import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildLifeStage,
  completeLifePath,
  resolveLifeFields
} from '../src/renderer/js/game/life-path.js';
import { createGameState } from '../src/renderer/js/game/state.js';
import { buildMessages } from '../src/renderer/js/game/prompt.js';

const BASE = {
  name: '沈青',
  gender: '女',
  rootId: 'dual',
  rootElements: ['wood', 'fire'],
  backgroundId: 'rogue',
  traitId: 'keen'
};

function makeChoices(fields) {
  const choices = [];
  for (let index = 0; index < 5; index += 1) {
    const stage = buildLifeStage(index, {
      fields,
      priorTags: choices.flatMap((choice) => choice.tags || []),
      seed: 20261210
    });
    assert.equal(stage.age, [6, 9, 12, 15, 16][index]);
    assert.equal(stage.options.length, 3);
    assert.equal(new Set(stage.options.map((option) => option.id)).size, 3);
    choices.push(stage.options.find((option) => option.effects?.bond) || stage.options[0]);
  }
  return choices;
}

test('人生字段策略：手动沿用保留核心设定，全自动重新生成', () => {
  const manual = resolveLifeFields(BASE, 'manual', {}, 7);
  assert.equal(manual.name, '沈青');
  assert.equal(manual.gender, '女');
  assert.equal(manual.rootId, 'dual');
  assert.equal(manual.backgroundId, 'rogue');

  const auto = resolveLifeFields(BASE, 'auto', {}, 7);
  assert.ok(auto.name);
  assert.ok(auto.rootId);
  assert.ok(auto.backgroundId);
  assert.equal('fortuneId' in auto, false);
});

test('五轮推演会汇总属性、天赋、羁绊、落脚点与前半生总结', () => {
  const fields = resolveLifeFields(BASE, 'manual', {}, 20261210);
  const choices = makeChoices(fields);
  const result = completeLifePath(fields, choices, { strategy: 'manual' });

  assert.equal(result.choices.length, 5);
  assert.ok(result.summary.includes('岁'));
  assert.ok(result.talent?.name);
  assert.ok(result.talent?.rarityName);
  assert.ok(Object.keys(result.combat).length > 0);
  assert.ok(result.bonds.length > 0);
  assert.ok(result.startSceneId);
});

test('开局状态会写入前半生、天赋与羁绊人物', () => {
  const fields = resolveLifeFields(BASE, 'manual', {}, 20261210);
  const choices = makeChoices(fields);
  const lifePath = completeLifePath(fields, choices, { strategy: 'manual' });

  const plain = createGameState({ ...fields, lifePath: null });
  const state = createGameState({ ...fields, lifePath });

  assert.equal(state.talent?.name, lifePath.talent.name);
  assert.equal(state.lifeSummary, lifePath.summary);
  assert.equal(state.flags.lifePathDone, true);
  assert.ok(state.player.stones >= plain.player.stones);
  assert.ok(state.npcs.length >= lifePath.bonds.length);
  for (const bond of lifePath.bonds) {
    assert.ok(state.npcs.some((npc) => npc.name === bond.name));
  }
});

test('前半生与天赋会进入提示词', () => {
  const fields = resolveLifeFields(BASE, 'manual', {}, 20261210);
  const lifePath = completeLifePath(fields, makeChoices(fields), { strategy: 'manual' });
  const state = createGameState({ ...fields, lifePath });
  const { messages } = buildMessages({ state, loreEntries: [], userInput: '继续赶路' });
  const text = messages.map((message) => message.content).join('\n');
  assert.match(text, /前半生：/);
  assert.match(text, new RegExp(lifePath.talent.name));
  assert.match(text, /【前半生】/);
});
