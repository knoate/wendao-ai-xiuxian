import test from 'node:test';
import assert from 'node:assert/strict';
import { PIXEL_EFFECTS, pickPixelFx } from '../src/renderer/js/ui/pixel-fx.js';
import { SKILL_VISUAL_IDS } from '../src/renderer/js/game/skill-visuals.js';
import { hasSound, skillVisualSound } from '../src/renderer/js/sfx.js';

const SIGNATURES = [
  'sword',
  'sword-ice',
  'sword-flame',
  'thunder',
  'flame',
  'ice',
  'vine',
  'demon',
  'light',
  'wind',
  'earth',
  'water',
  'generic'
];
const PRESETS = ['burst', 'slash', 'bloom', 'beam', 'storm', 'shield'];
const TRAITS = new Set(['afterimage', 'star']);

test('特效契约：演出白名单与本地特效一一对应', () => {
  assert.deepEqual(
    Object.keys(PIXEL_EFFECTS).sort(),
    [...SKILL_VISUAL_IDS].sort(),
    '本地特效与 AI 可选演出必须完全一致'
  );
});

test('特效契约：每个模组的元数据与落点合法', () => {
  for (const [key, entry] of Object.entries(PIXEL_EFFECTS)) {
    assert.ok(entry.mod?.meta, `${key} 缺少 meta`);
    assert.ok(Number(entry.mod.meta.duration) > 0, `${key} 的 duration 非法`);
    assert.ok(Array.isArray(entry.mod.meta.size) && entry.mod.meta.size.length === 2, `${key} 缺少尺寸`);
    assert.ok(['player', 'enemy', 'mid'].includes(entry.anchor), `${key} 的落点非法`);
    assert.ok(Number(entry.scale ?? 1) > 0, `${key} 的缩放非法`);
    for (const trait of entry.traits || []) {
      assert.ok(TRAITS.has(trait), `${key} 使用了未注册的修饰 ${trait}`);
    }
  }
});

test('特效契约：任意意象、预设与命中与否都有可用演出', () => {
  const values = new Set(Object.values(PIXEL_EFFECTS));
  for (const signature of SIGNATURES) {
    for (const preset of PRESETS) {
      for (const hit of [true, false]) {
        const picked = pickPixelFx({ signature, preset, hit });
        assert.ok(picked, `${signature}/${preset}/${hit} 没有选中特效`);
        assert.ok(values.has(picked), `${signature}/${preset}/${hit} 选中的不是已注册特效`);
      }
    }
  }
});

test('特效契约：每个演出模组都有可用音效', () => {
  for (const id of SKILL_VISUAL_IDS) {
    const sound = skillVisualSound(id);
    assert.ok(hasSound(sound), `${id} 缺少音效 ${sound}`);
  }
});
