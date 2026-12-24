import test from 'node:test';
import assert from 'node:assert/strict';
import { createGameState, ensureStateDefaults, applyStateDelta } from '../src/renderer/js/game/state.js';
import {
  defaultSkillDefFromName,
  extractLearnedSkills
} from '../src/renderer/js/game/skills.js';
import { buildMessages } from '../src/renderer/js/game/prompt.js';

function makeState() {
  return createGameState({
    name: '技能试炼者',
    gender: '男',
    rootId: 'dual',
    backgroundId: 'rogue',
    startSceneId: 'caixia_wilds'
  });
}

const FIREBALL_STORY = `专心研读火弹术玉简，争取当场入门
你在角落的木桌前坐下，将火弹术玉简贴在额头。火弹术的原理不复杂：将灵力聚于掌心，压缩成球，点燃外层。
第七次，一颗拇指大小的火球在你掌心成形，火球脱手而出，啪地撞在树干上。`;

test('技能提取：明确练成的火弹术会进入补学候选', () => {
  assert.deepEqual(extractLearnedSkills(FIREBALL_STORY), ['火弹术']);
});

test('技能提取：只展示术法名录或敌人施法时不会误学', () => {
  assert.deepEqual(
    extractLearnedSkills('宋拙：「火弹术，控物术，轻身术。炼气期最实用的三门。」'),
    []
  );
  assert.deepEqual(
    extractLearnedSkills('妖兽张口喷出火弹术。你闪身避开，它又一道火弹术打来，炸开了石壁。'),
    []
  );
});

test('技能提取：明确的学会句式可以识别', () => {
  assert.deepEqual(extractLearnedSkills('你终于学会了火弹术，掌心腾起一团火光。'), ['火弹术']);
});

test('技能默认定义：火弹术为火属性主动术法', () => {
  const def = defaultSkillDefFromName('火弹术');
  assert.equal(def.name, '火弹术');
  assert.equal(def.element, 'fire');
  assert.equal(def.active.power > 0, true);
  assert.equal(def.effect.preset, 'burst');
  assert.equal(def.effect.projectile, 'orb');
  const step = defaultSkillDefFromName('疾风步');
  assert.equal(step.element, 'wind');
  assert.equal(step.active, undefined);
  assert.equal(step.passive.agi, 1);
});

test('技能增量：只给名称也会自动补齐技能定义', () => {
  const state = makeState();
  applyStateDelta(state, { skills: ['火弹术'] });
  assert.ok(state.player.skills.includes('火弹术'));
  assert.equal(state.customSkills['火弹术'].element, 'fire');
  assert.equal(state.customSkills['火弹术'].active.power > 0, true);
});

test('旧存档会从剧情补学遗漏的火弹术，且不会重复', () => {
  const state = makeState();
  state.flags.autoSkillsMigrated = false;
  state.history = [
    { role: 'user', content: '专心研读火弹术玉简，争取当场入门' },
    {
      role: 'assistant',
      content:
        '你将火弹术玉简贴在额头，按照指引反复练习。第七次，火弹术终于成形，火球脱手而出。'
    }
  ];
  ensureStateDefaults(state);
  assert.ok(state.player.skills.includes('火弹术'));
  assert.equal(state.customSkills['火弹术'].element, 'fire');

  ensureStateDefaults(state);
  assert.equal(state.player.skills.filter((name) => name === '火弹术').length, 1);
});

test('技能协议明确包含玉简研读与成功施展的授予条件', () => {
  const state = makeState();
  const { messages } = buildMessages({
    state,
    card: null,
    loreEntries: [],
    preset: null,
    userInput: '继续练功。'
  });
  const system = messages
    .filter((message) => message.role === 'system')
    .map((message) => message.content)
    .join('\n');
  assert.match(system, /藏经阁研读玉简/);
  assert.match(system, /反复练习并成功施展/);
  assert.match(system, /不要只写旁白而漏掉 skillDefs/);
  assert.match(system, /"visual":"特效id"/);
  assert.match(system, /flamePillar（火柱）/);
  assert.match(system, /magicCircle（法阵）/);
  assert.match(system, /cost 至少约为 power 的四成/);
  assert.match(system, /单门被动最多两项、功法最多三项/);
});
