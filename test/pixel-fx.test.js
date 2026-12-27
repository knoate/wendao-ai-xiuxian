import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PIXEL_EFFECTS,
  applyFrameTraits,
  pickPixelFx,
  skillImpactDelay,
  skillImpactProfile,
  paletteFromColor,
  paletteForSkill,
  seedFromName
} from '../src/renderer/js/ui/pixel-fx.js';
import {
  createFrame,
  clearFrame,
  createFx,
  composite
} from '../src/renderer/vendor/pixelfx/core/index.js';
import { SKILL_VISUAL_IDS } from '../src/renderer/js/game/skill-visuals.js';

test('AI 指定的专属演出优先于意象自动匹配', () => {
  assert.equal(pickPixelFx({ visual: 'flamePillar', signature: 'sword' }), PIXEL_EFFECTS.flamePillar);
  assert.equal(pickPixelFx({ visual: 'not-a-visual', signature: 'sword' }), PIXEL_EFFECTS.swordSlash);
});

test('AI 可选的演出模组全部有本地 pixelfx 实现', () => {
  for (const id of SKILL_VISUAL_IDS) {
    assert.ok(PIXEL_EFFECTS[id], `缺少 ${id} 的本地特效`);
  }
});

test('技能意象与演出预设会选中对应像素特效', () => {
  assert.equal(pickPixelFx({ signature: 'sword', preset: 'burst' }), PIXEL_EFFECTS.swordSlash);
  assert.equal(pickPixelFx({ signature: 'sword-ice', preset: 'beam' }), PIXEL_EFFECTS.swordSlash);
  assert.equal(pickPixelFx({ signature: 'thunder', preset: 'burst', hit: true }), PIXEL_EFFECTS.thunderclap);
  assert.equal(pickPixelFx({ signature: 'thunder', preset: 'burst', hit: false }), PIXEL_EFFECTS.lightningStrike);
  assert.equal(pickPixelFx({ signature: 'flame', preset: 'burst' }), PIXEL_EFFECTS.fireball);
  assert.equal(pickPixelFx({ signature: 'ice', preset: 'beam' }), PIXEL_EFFECTS.iceLance);
  assert.equal(pickPixelFx({ signature: 'generic', preset: 'shield' }), PIXEL_EFFECTS.divineShield);
  assert.equal(pickPixelFx({ signature: 'generic', preset: 'bloom' }), PIXEL_EFFECTS.healingBloom);
  assert.equal(pickPixelFx({ signature: 'wind', preset: 'burst' }), PIXEL_EFFECTS.leafStorm);
  assert.equal(pickPixelFx({ signature: 'earth', preset: 'burst' }), PIXEL_EFFECTS.earthSpike);
  assert.equal(pickPixelFx({ signature: 'generic', preset: 'burst' }), PIXEL_EFFECTS.arcaneOrb);
});

test('命中时刻取模块打击表，缺失时按时长估算并限制在合理区间', () => {
  assert.equal(skillImpactDelay({ visual: 'swordSlash' }), 0.24);
  assert.equal(skillImpactDelay({ visual: 'fireRing' }), 0.32);
  const fireball = skillImpactDelay({ visual: 'fireball' });
  assert.ok(fireball > 0.24 && fireball < 0.4, `火球命中时刻应接近起手阶段，实际 ${fireball}`);
  for (const id of SKILL_VISUAL_IDS) {
    const value = skillImpactDelay({ visual: id });
    assert.ok(Number.isFinite(value), `${id} 命中时刻不是有限数`);
    assert.ok(value >= 0.24 && value <= 0.7, `${id} 命中时刻越界：${value}`);
  }
});

test('命中数据给出震屏档位，没有打击表的模组不震屏', () => {
  const heavy = skillImpactProfile({ visual: 'heavyCleave' });
  assert.equal(heavy.delay, 0.335);
  assert.equal(heavy.shake, 2);
  assert.equal(skillImpactProfile({ visual: 'chainLightning' }).shake, 1);
  assert.equal(skillImpactProfile({ visual: 'fireball' }).shake, 0);
  assert.equal(skillImpactProfile({ visual: 'fireball' }).hits, 0);
});

test('修饰层：命中星芒按时刻出现，残影保留上一帧', () => {
  const width = 40;
  const height = 40;
  const star = new Uint8ClampedArray(width * height * 4);
  applyFrameTraits(star, {
    width,
    height,
    traits: ['star'],
    elapsed: 0.1,
    impact: 0.1,
    starX: 20,
    starY: 20
  });
  assert.ok(star[(20 * width + 20) * 4 + 3] > 200, '命中点应有星芒核心');
  assert.ok(star[(20 * width + 28) * 4 + 3] > 0, '应有向外的光臂');

  const late = new Uint8ClampedArray(width * height * 4);
  applyFrameTraits(late, {
    width,
    height,
    traits: ['star'],
    elapsed: 0.6,
    impact: 0.1,
    starX: 20,
    starY: 20
  });
  assert.equal(late.reduce((sum, value) => sum + value, 0), 0, '远离命中时刻不应再有星芒');

  const missed = new Uint8ClampedArray(width * height * 4);
  applyFrameTraits(missed, {
    width,
    height,
    traits: ['star'],
    hit: false,
    elapsed: 0.1,
    impact: 0.1,
    starX: 20,
    starY: 20
  });
  assert.equal(missed.reduce((sum, value) => sum + value, 0), 0, '未命中不应出现星芒');

  const trail = new Uint8ClampedArray(width * height * 4);
  const first = new Uint8ClampedArray(width * height * 4);
  const index = (10 * width + 10) * 4;
  first[index] = 255;
  first[index + 1] = 80;
  first[index + 2] = 20;
  first[index + 3] = 255;
  applyFrameTraits(first, { width, height, traits: ['afterimage'], trail });
  const second = new Uint8ClampedArray(width * height * 4);
  applyFrameTraits(second, { width, height, traits: ['afterimage'], trail });
  assert.ok(second[index + 3] > 0 && second[index + 3] < 255, '下一帧应保留衰减后的残影');
});

test('前后双层分别承载模块的背层与前景', () => {
  const opaqueFrames = (entry, layer) => {
    const frame = createFrame(420, 320);
    const out = new Uint8ClampedArray(420 * 320 * 4);
    const fx = createFx(entry.mod, { x: 210, y: 280, seed: 7 });
    let frames = 0;
    for (let step = 0; step < 40; step += 1) {
      fx.update(1 / 30);
      clearFrame(frame);
      fx.draw(frame, layer);
      composite(frame, out, null);
      for (let index = 3; index < out.length; index += 4) {
        if (out[index] > 0) {
          frames += 1;
          break;
        }
      }
      out.fill(0);
    }
    return frames;
  };
  assert.ok(opaqueFrames(PIXEL_EFFECTS.waterOrb, 'back') > 0, '水球应在地面留下背层光晕');
  assert.ok(opaqueFrames(PIXEL_EFFECTS.waterOrb, 'front') > 0, '水球本体应在前景');
  assert.equal(opaqueFrames(PIXEL_EFFECTS.swordSlash, 'back'), 0, '剑光不应画在角色身后');
});

test('术法颜色会生成由暗到亮的七段色阶', () => {
  const palette = paletteFromColor('#ff8a4a');
  assert.equal(palette.length, 7);
  for (const color of palette) assert.match(color, /^#[0-9a-f]{6}$/);
  const luminance = (hex) => {
    const value = parseInt(hex.slice(1), 16);
    return ((value >> 16) & 255) * 0.299 + ((value >> 8) & 255) * 0.587 + (value & 255) * 0.114;
  };
  assert.ok(luminance(palette[0]) < luminance(palette[3]));
  assert.ok(luminance(palette[3]) < luminance(palette[6]));
  assert.deepEqual(paletteForSkill({ element: 'fire', color: '#ff8a4a' }), palette);
  assert.equal(paletteForSkill({ element: 'water' }).length, 7);
});

test('同一术法名的随机种子稳定，不同术法不同', () => {
  assert.equal(seedFromName('青锋剑诀'), seedFromName('青锋剑诀'));
  assert.notEqual(seedFromName('青锋剑诀'), seedFromName('烈焰掌'));
  assert.ok(seedFromName('') >= 0);
});

test('全部接入的 pixelfx 特效都能绘制出像素', () => {
  for (const [key, entry] of Object.entries(PIXEL_EFFECTS)) {
    const frame = createFrame(420, 320);
    const out = new Uint8ClampedArray(420 * 320 * 4);
    const fx = createFx(entry.mod, {
      x: 210,
      y: 280,
      palette: paletteFromColor('#ff8a4a'),
      seed: 7
    });
    let painted = false;
    for (let step = 0; step < 60 && !painted; step += 1) {
      fx.update(1 / 30);
      clearFrame(frame);
      fx.draw(frame, 'front');
      composite(frame, out, null);
      for (let index = 3; index < out.length; index += 4) {
        if (out[index] > 0) {
          painted = true;
          break;
        }
      }
    }
    assert.ok(painted, `${key} 应当绘制出可见像素`);
  }
});

import {preferLite} from '../src/renderer/js/ui/battle-quality.js';
test('安卓默认流畅，桌面默认精致，手动选择优先',()=>{
  assert.equal(preferLite(null,true),true);
  assert.equal(preferLite(null,false),false);
  assert.equal(preferLite('0',true),false);
  assert.equal(preferLite('1',false),true);
});

test('精致斗法只上传变化区域，旧像素消失时同步擦除', async () => {
  const { uploadChanges } = await import('../src/renderer/js/ui/pixel-fx.js');
  const calls = [];
  const layer = {
    pixels: new Uint32Array(12), previous: new Uint32Array(12),
    image: { width: 4, height: 3 },
    ctx: { putImageData: (...args) => calls.push(args.slice(3)) }
  };
  uploadChanges(layer);
  layer.pixels[6] = 0xff003366;
  uploadChanges(layer);
  uploadChanges(layer);
  layer.pixels.fill(0);
  layer.pixels[8] = 0xffffffff;
  uploadChanges(layer);
  layer.pixels.fill(0);
  uploadChanges(layer);
  assert.deepEqual(calls, [[2,1,1,1], [0,1,3,2], [0,2,1,1]]);
});

test('快速合成与逐通道合成的颜色、透明度及光晕一致', async () => {
  const { createFrame, composite } = await import('../src/renderer/vendor/pixelfx/core/fx.js');
  const frame = createFrame(5, 1);
  frame.color.set([0, 0x7faa3322, 0xff001234, 0x70aabbcc, 0]);
  frame.light.set([0, 0, 0x224455, 0x887766, 0xffaa33]);
  const expected = new Uint8ClampedArray(21).subarray(1);
  composite(frame, expected);
  assert.deepEqual(composite(frame, new Uint8ClampedArray(20).fill(255)), expected);
});
