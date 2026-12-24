import test from 'node:test';
import assert from 'node:assert/strict';
import { createGameState } from '../src/renderer/js/game/state.js';
import {
  autoCheckFor,
  formatCheckForPrompt,
  modifierBreakdown,
  rollCheck
} from '../src/renderer/js/game/check.js';
import { buildMessages } from '../src/renderer/js/game/prompt.js';

function makeState() {
  const state = createGameState({
    name: '检定者',
    gender: '女',
    rootId: 'dual',
    backgroundId: 'rogue'
  });
  state.player.combat = { ...state.player.combat, atk: 50, spd: 60, def: 50, sense: 10, mp: 100 };
  state.player.luck = 5;
  state.player.proficiency = { alchemy: 70 };
  return state;
}

test('自动检定：按动作词推断属性与难度', () => {
  assert.equal(autoCheckFor('我悄悄潜行到屋后，屏息观察').attribute, 'spd');
  assert.equal(autoCheckFor('我强行推开那扇石门').attribute, 'atk');
  assert.equal(autoCheckFor('我强行推开那扇石门').difficulty, 'hard');
  assert.equal(autoCheckFor('我盘膝坐下，运功压制体内寒毒').attribute, 'def');
  assert.equal(autoCheckFor('我推演这座阵法的生门所在').attribute, 'mp');
  assert.equal(autoCheckFor('我赌一把，把灵石全押上去').attribute, 'luck');
  assert.equal(autoCheckFor('我小心地观察前方的动静').difficulty, 'easy');
  assert.equal(autoCheckFor('我拼死扛起那块断龙石').difficulty, 'extreme');
});

test('自动检定：纯对话与日常动作不触发', () => {
  assert.equal(autoCheckFor('多谢前辈指点'), null);
  assert.equal(autoCheckFor('我说：「前面好像有人悄悄跟着。」'), null);
  assert.equal(autoCheckFor('我盘膝坐下，缓缓吐纳灵气。'), null);
  assert.equal(autoCheckFor('好'), null);
});

test('检定修正会叠加属性、百艺与境界', () => {
  const state = makeState();
  const breakdown = modifierBreakdown(state, 'atk', 'alchemy');
  assert.equal(breakdown.attrMod, 5);
  assert.equal(breakdown.artMod, 6);
  assert.equal(breakdown.realmMod, 0);
  assert.ok(breakdown.total >= 11);

  state.player.realm = 2;
  assert.equal(modifierBreakdown(state, 'atk').realmMod, 4);
});

test('气运检定按气运数值换算加值', () => {
  const state = makeState();
  state.player.luck = 8;
  assert.equal(modifierBreakdown(state, 'luck').attrMod, 3);
});

test('自然 20 必大成功，自然 1 必大失败', () => {
  const state = makeState();
  const success = rollCheck(state, {
    attribute: 'atk',
    artId: 'alchemy',
    difficulty: 'hard',
    label: '推开石门',
    rng: { int: () => 20 }
  });
  assert.equal(success.roll, 20);
  assert.equal(success.critical, 'success');
  assert.equal(success.success, true);
  assert.match(success.text, /大成功/);

  const failure = rollCheck(state, {
    attribute: 'atk',
    artId: 'alchemy',
    difficulty: 'easy',
    rng: { int: () => 1 }
  });
  assert.equal(failure.roll, 1);
  assert.equal(failure.critical, 'fail');
  assert.equal(failure.success, false);
  assert.match(failure.text, /大失败/);
});

test('普通掷骰按总值与难度判定成败', () => {
  const state = makeState();
  const check = rollCheck(state, {
    attribute: 'spd',
    difficulty: 'normal',
    rng: { int: () => 10 }
  });
  assert.equal(check.total, 10 + check.modifier);
  assert.equal(check.success, check.total >= check.dc);
});

test('检定结果会作为强约束写入提示词', () => {
  const state = makeState();
  const check = rollCheck(state, {
    attribute: 'sense',
    difficulty: 'normal',
    label: '偷听长老谈话',
    rng: { int: () => 12 }
  });
  const prompt = formatCheckForPrompt(check);
  assert.match(prompt, /【行动检定】/);
  assert.match(prompt, /不得反转检定结果/);

  const { messages } = buildMessages({
    state,
    loreEntries: [],
    userInput: '我屏息靠近窗下。',
    check
  });
  assert.ok(messages.some((message) => message.content.includes('【行动检定】')));
  assert.ok(messages.some((message) => message.content.includes(check.text)));
});
