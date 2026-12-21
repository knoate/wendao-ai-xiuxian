import test from 'node:test';
import assert from 'node:assert/strict';
import { hasSound, playSkillVisual, skillVisualSound } from '../src/renderer/js/sfx.js';
import { SKILL_VISUAL_IDS } from '../src/renderer/js/game/skill-visuals.js';

test('每个视觉模组都有可用音效', () => {
  for (const id of SKILL_VISUAL_IDS) {
    const sound = skillVisualSound(id, 'fire');
    assert.ok(hasSound(sound), `${id} 映射到了不存在的音效 ${sound}`);
  }
});

test('未知视觉模组回退到元素音色，再回退到通用术法音', () => {
  assert.equal(skillVisualSound('unknown', 'ice'), 'ice');
  assert.equal(skillVisualSound('unknown', 'unknown'), 'skill');
  assert.equal(skillVisualSound('flamePillar', 'ice'), 'fire');
});

test('起手音已注册，预约命中播放不会在无声卡环境报错', () => {
  assert.ok(hasSound('cast'));
  assert.doesNotThrow(() => playSkillVisual('fireball', 'fire', { delay: 0.4 }));
  assert.doesNotThrow(() => playSkillVisual('fireball', 'fire'));
});
