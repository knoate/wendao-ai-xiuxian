/**
 * 斗法像素特效层：从 pixelfx 中挑选特效，按术法意象与元素取用。
 * 只画特效，不使用 pixelfx 的像素小人，避免与现有水墨武侠画风冲突。
 */
import { createFrame, clearFrame, createFx, composite } from '../../vendor/pixelfx/core/index.js';
import * as fireball from '../../vendor/pixelfx/fx/fire/fireball.js';
import * as fireRing from '../../vendor/pixelfx/fx/fire/fire-ring.js';
import * as flamePillar from '../../vendor/pixelfx/fx/fire/flame-pillar.js';
import * as plasmaExplosion from '../../vendor/pixelfx/fx/explosions/plasma-explosion.js';
import * as frostNova from '../../vendor/pixelfx/fx/ice/frost-nova.js';
import * as iceLance from '../../vendor/pixelfx/fx/ice/ice-lance.js';
import * as iceSpikes from '../../vendor/pixelfx/fx/ice/ice-spikes.js';
import * as thunderclap from '../../vendor/pixelfx/fx/lightning/thunderclap.js';
import * as lightningStrike from '../../vendor/pixelfx/fx/lightning/lightning-strike.js';
import * as ballLightning from '../../vendor/pixelfx/fx/lightning/ball-lightning.js';
import * as waterOrb from '../../vendor/pixelfx/fx/water/water-orb.js';
import * as waterJet from '../../vendor/pixelfx/fx/water/water-jet.js';
import * as doubleSlash from '../../vendor/pixelfx/fx/melee/double-slash.js';
import * as heavyCleave from '../../vendor/pixelfx/fx/melee/heavy-cleave.js';
import * as smite from '../../vendor/pixelfx/fx/holy/smite.js';
import * as divineShield from '../../vendor/pixelfx/fx/holy/divine-shield.js';
import * as sunburst from '../../vendor/pixelfx/fx/holy/sunburst.js';
import * as healAoe from '../../vendor/pixelfx/fx/holy/heal-aoe.js';
import * as darkExplosion from '../../vendor/pixelfx/fx/shadow/dark-explosion.js';
import * as blackHole from '../../vendor/pixelfx/fx/shadow/black-hole.js';
import * as healingBloom from '../../vendor/pixelfx/fx/nature/healing-bloom.js';
import * as earthSpike from '../../vendor/pixelfx/fx/nature/earth-spike.js';
import * as vineWhip from '../../vendor/pixelfx/fx/nature/vine-whip.js';
import * as leafStorm from '../../vendor/pixelfx/fx/nature/leaf-storm.js';
import * as arcaneBeam from '../../vendor/pixelfx/fx/arcane/arcane-beam.js';
import * as arcaneOrb from '../../vendor/pixelfx/fx/arcane/arcane-orb.js';
import * as magicCircle from '../../vendor/pixelfx/fx/arcane/magic-circle-cast.js';
import * as storm from '../../vendor/pixelfx/fx/weather/storm.js';
import * as fireBreath from '../../vendor/pixelfx/fx/fire/fire-breath.js';
import * as meteor from '../../vendor/pixelfx/fx/fire/meteor.js';
import * as fireTornado from '../../vendor/pixelfx/fx/fire/fire-tornado.js';
import * as spiritFlame from '../../vendor/pixelfx/fx/fire/spirit-flame.js';
import * as blizzardVortex from '../../vendor/pixelfx/fx/ice/blizzard-vortex.js';
import * as icicleFall from '../../vendor/pixelfx/fx/ice/icicle-fall.js';
import * as iceShatter from '../../vendor/pixelfx/fx/ice/ice-shatter.js';
import * as chainLightning from '../../vendor/pixelfx/fx/lightning/chain-lightning.js';
import * as plasmaBall from '../../vendor/pixelfx/fx/lightning/plasma-ball.js';
import * as geyser from '../../vendor/pixelfx/fx/water/geyser.js';
import * as whirlpool from '../../vendor/pixelfx/fx/water/whirlpool.js';
import * as waveCrash from '../../vendor/pixelfx/fx/water/wave-crash.js';
import * as rootSnare from '../../vendor/pixelfx/fx/nature/root-snare.js';
import * as thorns from '../../vendor/pixelfx/fx/nature/thorns.js';
import * as poisonCloud from '../../vendor/pixelfx/fx/nature/poison-cloud.js';
import * as holyPillar from '../../vendor/pixelfx/fx/holy/holy-pillar.js';
import * as halo from '../../vendor/pixelfx/fx/holy/halo.js';
import * as graspingHands from '../../vendor/pixelfx/fx/shadow/grasping-hands.js';
import * as shadowTendrils from '../../vendor/pixelfx/fx/shadow/shadow-tendrils.js';
import * as necroSkulls from '../../vendor/pixelfx/fx/shadow/necro-skulls.js';
import * as arcaneMissiles from '../../vendor/pixelfx/fx/arcane/arcane-missiles.js';
import * as runeCircle from '../../vendor/pixelfx/fx/arcane/rune-circle.js';
import * as starFall from '../../vendor/pixelfx/fx/arcane/star-fall.js';
import * as godRays from '../../vendor/pixelfx/fx/weather/god-rays.js';
import * as cherryBlossoms from '../../vendor/pixelfx/fx/weather/cherry-blossoms.js';
import * as spearSweep from '../../vendor/pixelfx/fx/melee/spear-sweep.js';
import * as scytheReap from '../../vendor/pixelfx/fx/melee/scythe-reap.js';
import * as groundSlam from '../../vendor/pixelfx/fx/impacts/ground-slam.js';
import * as implosion from '../../vendor/pixelfx/fx/explosions/implosion.js';
import { ELEMENT_COLORS } from '../game/skills.js';
import { normalizeSkillVisual } from '../game/skill-visuals.js';

/** 每个特效的落点、是否贴地、是否横向飞行，以及相对尺寸。 */
export const PIXEL_EFFECTS = {
  fireball: { mod: fireball, anchor: 'player', ground: false, travel: true, flip: true },
  fireRing: { mod: fireRing, anchor: 'enemy', ground: true, scale: 0.85, alpha: 0.85 },
  flamePillar: { mod: flamePillar, anchor: 'enemy', ground: true, scale: 0.85 },
  plasmaExplosion: { mod: plasmaExplosion, anchor: 'enemy', ground: true, alpha: 0.85 },
  frostNova: { mod: frostNova, anchor: 'enemy', ground: true, scale: 0.72, offsetX: 12, light: 0.95, alpha: 0.85 },
  iceLance: { mod: iceLance, anchor: 'player', ground: false, travel: true, flip: true },
  iceSpikes: { mod: iceSpikes, anchor: 'enemy', ground: true, scale: 0.9 },
  thunderclap: { mod: thunderclap, anchor: 'enemy', ground: true },
  lightningStrike: { mod: lightningStrike, anchor: 'enemy', ground: true, scale: 0.92 },
  ballLightning: { mod: ballLightning, anchor: 'enemy', ground: false, offsetX: 16, offsetY: 90 },
  waterOrb: { mod: waterOrb, anchor: 'mid', ground: false, scale: 0.9, offsetY: 88 },
  waterJet: { mod: waterJet, anchor: 'player', ground: false, flip: true, scale: 0.9, offsetY: 70 },
  swordSlash: { mod: doubleSlash, anchor: 'player', ground: true, flip: true, offsetX: -58, offsetY: 24, traits: ['afterimage'] },
  heavyCleave: { mod: heavyCleave, anchor: 'player', ground: true, flip: true, offsetX: -60, offsetY: 30, traits: ['afterimage'] },
  smite: { mod: smite, anchor: 'enemy', ground: true, scale: 0.95 },
  divineShield: { mod: divineShield, anchor: 'player', ground: true, scale: 1.08 },
  sunburst: { mod: sunburst, anchor: 'player', ground: true, scale: 0.95 },
  healAoe: { mod: healAoe, anchor: 'player', ground: true, scale: 0.9 },
  darkExplosion: { mod: darkExplosion, anchor: 'enemy', ground: true, scale: 0.62, offsetX: 24, light: 1, alpha: 0.9 },
  blackHole: { mod: blackHole, anchor: 'enemy', ground: false, offsetY: 140, scale: 0.9 },
  healingBloom: { mod: healingBloom, anchor: 'player', ground: true },
  earthSpike: { mod: earthSpike, anchor: 'enemy', ground: true, scale: 0.9 },
  vineWhip: { mod: vineWhip, anchor: 'enemy', ground: true, scale: 0.9, offsetX: 8, offsetY: 70 },
  leafStorm: { mod: leafStorm, anchor: 'enemy', ground: true, scale: 1.1, offsetY: 40 },
  arcaneBeam: { mod: arcaneBeam, anchor: 'player', ground: false, flip: true, scale: 1.15, offsetY: 80, light: 0.8, alpha: 0.62 },
  arcaneOrb: { mod: arcaneOrb, anchor: 'player', ground: false, travel: true, flip: true, offsetY: 88 },
  magicCircle: { mod: magicCircle, anchor: 'player', ground: true },
  storm: { mod: storm, anchor: 'enemy', ground: true, scale: 0.9, alpha: 0.7 },
  fireBreath: { mod: fireBreath, anchor: 'player', ground: false, flip: true, offsetY: 10 },
  meteor: { mod: meteor, anchor: 'enemy', ground: true, traits: ['afterimage'] },
  fireTornado: { mod: fireTornado, anchor: 'enemy', ground: true, scale: 0.9 },
  spiritFlame: { mod: spiritFlame, anchor: 'enemy', ground: false, offsetY: 30 },
  blizzardVortex: { mod: blizzardVortex, anchor: 'enemy', ground: true, scale: 0.85 },
  icicleFall: { mod: icicleFall, anchor: 'enemy', ground: true, traits: ['afterimage'] },
  iceShatter: { mod: iceShatter, anchor: 'enemy', ground: true, scale: 0.9 },
  chainLightning: { mod: chainLightning, anchor: 'enemy', ground: false, offsetY: 40 },
  plasmaBall: { mod: plasmaBall, anchor: 'mid', ground: false, offsetY: 140 },
  geyser: { mod: geyser, anchor: 'enemy', ground: true },
  whirlpool: { mod: whirlpool, anchor: 'enemy', ground: true },
  waveCrash: { mod: waveCrash, anchor: 'enemy', ground: true, scale: 0.9 },
  rootSnare: { mod: rootSnare, anchor: 'enemy', ground: true },
  thorns: { mod: thorns, anchor: 'enemy', ground: true },
  poisonCloud: { mod: poisonCloud, anchor: 'enemy', ground: true, offsetY: 30, alpha: 0.85 },
  holyPillar: { mod: holyPillar, anchor: 'enemy', ground: true },
  halo: { mod: halo, anchor: 'player', ground: false, offsetY: 30 },
  graspingHands: { mod: graspingHands, anchor: 'enemy', ground: true },
  shadowTendrils: { mod: shadowTendrils, anchor: 'enemy', ground: true },
  necroSkulls: { mod: necroSkulls, anchor: 'enemy', ground: false, offsetY: 70, scale: 0.9 },
  arcaneMissiles: { mod: arcaneMissiles, anchor: 'player', ground: false, flip: true, offsetY: 20 },
  runeCircle: { mod: runeCircle, anchor: 'player', ground: true },
  starFall: { mod: starFall, anchor: 'enemy', ground: true, traits: ['afterimage'] },
  godRays: { mod: godRays, anchor: 'player', ground: true, scale: 0.9 },
  cherryBlossoms: { mod: cherryBlossoms, anchor: 'player', ground: true, scale: 0.9 },
  spearSweep: { mod: spearSweep, anchor: 'player', ground: true, flip: true, offsetX: -50, offsetY: 20, traits: ['afterimage'] },
  scytheReap: { mod: scytheReap, anchor: 'player', ground: true, flip: true, offsetX: -50, offsetY: 20, traits: ['afterimage'] },
  groundSlam: { mod: groundSlam, anchor: 'enemy', ground: true, scale: 0.9 },
  implosion: { mod: implosion, anchor: 'enemy', ground: true, scale: 0.85 }
};

/**
 * 依据术法意象、演出预设与命中与否选择特效。
 * 剑意、雷法、冰霜等意象优先于通用预设。
 */
export function pickPixelFx({ signature = 'generic', preset = 'burst', hit = true, visual = '' } = {}) {
  const chosen = normalizeSkillVisual(visual);
  if (chosen && PIXEL_EFFECTS[chosen]) return PIXEL_EFFECTS[chosen];
  if (preset === 'shield') return PIXEL_EFFECTS.divineShield;
  if (signature === 'sword' || String(signature).startsWith('sword-')) {
    return PIXEL_EFFECTS.swordSlash;
  }
  if (preset === 'beam') {
    if (signature === 'ice') return PIXEL_EFFECTS.iceLance;
    if (signature === 'water') return PIXEL_EFFECTS.waterOrb;
    return PIXEL_EFFECTS.arcaneBeam;
  }
  if (preset === 'slash') return PIXEL_EFFECTS.swordSlash;
  if (preset === 'storm') return hit ? PIXEL_EFFECTS.lightningStrike : PIXEL_EFFECTS.thunderclap;
  if (preset === 'bloom') {
    if (signature === 'ice') return PIXEL_EFFECTS.frostNova;
    if (signature === 'demon') return PIXEL_EFFECTS.darkExplosion;
    if (signature === 'flame') return PIXEL_EFFECTS.fireRing;
    return PIXEL_EFFECTS.healingBloom;
  }
  if (signature === 'sword') return PIXEL_EFFECTS.swordSlash;
  if (signature === 'thunder') {
    return hit ? PIXEL_EFFECTS.thunderclap : PIXEL_EFFECTS.lightningStrike;
  }
  if (signature === 'ice') return PIXEL_EFFECTS.frostNova;
  if (signature === 'flame') return PIXEL_EFFECTS.fireball;
  if (signature === 'vine') return PIXEL_EFFECTS.healingBloom;
  if (signature === 'demon') return PIXEL_EFFECTS.darkExplosion;
  if (signature === 'light') return PIXEL_EFFECTS.smite;
  if (signature === 'wind') return PIXEL_EFFECTS.leafStorm;
  if (signature === 'earth') return PIXEL_EFFECTS.earthSpike;
  if (signature === 'water') return PIXEL_EFFECTS.waterOrb;
  return PIXEL_EFFECTS.arcaneOrb;
}

function mixHex(a, b, t) {
  const pa = parseHex(a);
  const pb = parseHex(b);
  if (!pa || !pb) return a;
  const mix = (x, y) => Math.round(x + (y - x) * t);
  return `#${[mix(pa[0], pb[0]), mix(pa[1], pb[1]), mix(pa[2], pb[2])]
    .map((value) => value.toString(16).padStart(2, '0'))
    .join('')}`;
}

function parseHex(color) {
  const match = /^#([0-9a-f]{6})$/i.exec(String(color || ''));
  if (!match) return null;
  const value = parseInt(match[1], 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}

const IMPACT_MIN = 0.24;
const IMPACT_MAX = 0.7;

/**
 * 命中时刻（秒）：优先取模块自带的打击时间表，
 * 让音效、飘字与冲击帧和画面峰值落在同一时刻；缺失时按总时长估算。
 */
export function skillImpactDelay({ visual = '', preset = 'burst', signature = 'generic', hit = true } = {}) {
  const mapping = pickPixelFx({ visual, preset, signature, hit });
  const hitTime = Number(mapping?.mod?.act?.hits?.[0]?.t);
  if (Number.isFinite(hitTime) && hitTime > 0) {
    return Math.min(IMPACT_MAX, Math.max(IMPACT_MIN, hitTime));
  }
  const duration = Number(mapping?.mod?.meta?.duration) || 1.2;
  return Math.min(IMPACT_MAX, Math.max(IMPACT_MIN, duration * 0.22));
}

/** 命中表现档位：取模块打击表里的最大震幅，决定震屏强度。 */
export function skillImpactProfile({ visual = '', preset = 'burst', signature = 'generic', hit = true } = {}) {
  const mapping = pickPixelFx({ visual, preset, signature, hit });
  const hits = Array.isArray(mapping?.mod?.act?.hits) ? mapping.mod.act.hits : [];
  const amp = hits.reduce((max, entry) => Math.max(max, Number(entry?.amp) || 0), 0);
  return {
    delay: skillImpactDelay({ visual, preset, signature, hit }),
    shake: amp >= 1.8 ? 2 : amp >= 1 ? 1 : 0,
    hits: hits.length
  };
}

/** 由术法颜色生成由暗到亮的色阶，供 pixelfx 的 palette 使用。 */
export function paletteFromColor(color) {
  return [
    mixHex(color, '#07070c', 0.82),
    mixHex(color, '#07070c', 0.62),
    mixHex(color, '#07070c', 0.36),
    color,
    mixHex(color, '#ffffff', 0.24),
    mixHex(color, '#ffffff', 0.55),
    mixHex(color, '#ffffff', 0.84)
  ];
}

export function paletteForSkill({ element = 'light', color = '' } = {}) {
  if (/^#[0-9a-f]{6}$/i.test(color)) return paletteFromColor(color);
  return paletteFromColor(ELEMENT_COLORS[element] || ELEMENT_COLORS.light);
}

export function seedFromName(name) {
  let hash = 2166136261;
  for (const char of String(name || '')) {
    hash ^= char.codePointAt(0);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0) % 997;
}

function easeOutCubic(value) {
  const t = Math.max(0, Math.min(1, value));
  return 1 - (1 - t) ** 3;
}

function avatarOf(combatant) {
  return combatant?.querySelector?.('.combatant-avatar') || combatant;
}

function anchorPoint(anchor, playerAvatar, enemyAvatar, arenaRect, scale, ground) {
  const playerX = (playerAvatar.left + playerAvatar.right) / 2 - arenaRect.left;
  const enemyX = (enemyAvatar.left + enemyAvatar.right) / 2 - arenaRect.left;
  const playerY = ground ? playerAvatar.bottom - 4 - arenaRect.top : (playerAvatar.top + playerAvatar.bottom) / 2 - arenaRect.top;
  const enemyY = ground ? enemyAvatar.bottom - 4 - arenaRect.top : (enemyAvatar.top + enemyAvatar.bottom) / 2 - arenaRect.top;
  if (anchor === 'enemy') return { x: enemyX / scale, y: enemyY / scale };
  if (anchor === 'mid') {
    return { x: (playerX + enemyX) / 2 / scale, y: ((playerY + enemyY) / 2) / scale };
  }
  return { x: playerX / scale, y: playerY / scale };
}

/** 敌方施法时把落点与飞行方向整体镜像。 */
function mirrorAnchor(anchor) {
  if (anchor === 'player') return 'enemy';
  if (anchor === 'enemy') return 'player';
  return anchor;
}

// 每个战场复用同一组画布与贴图缓冲
const layerCache = new WeakMap();

function stopPixelFx(arena) {
  const cancel = arena?.__pixelFxCancel;
  if (typeof cancel === 'function') {
    cancel();
    return;
  }
  const old = arena?.querySelectorAll?.(':scope > .pixel-fx-layer');
  if (old) for (const node of old) node.remove();
}

function plotPixel(data, width, height, px, py, rgb, alphaValue) {
  if (px < 0 || py < 0 || px >= width || py >= height || alphaValue <= 0) return;
  const index = (py * width + px) * 4;
  const alphaByte = Math.min(255, Math.round(alphaValue));
  if (alphaByte < data[index + 3]) return;
  data[index] = rgb[0];
  data[index + 1] = rgb[1];
  data[index + 2] = rgb[2];
  data[index + 3] = alphaByte;
}

/**
 * 修饰层：对合成后的前景帧做像素级加工。
 * star 在命中时刻画出四向星芒，afterimage 用衰减缓存拖出残影。
 */
export function applyFrameTraits(data, options = {}) {
  const {
    width = 0,
    height = 0,
    traits = [],
    trail = null,
    elapsed = 0,
    impact = 0,
    starX = 0,
    starY = 0,
    starCore = [255, 255, 255],
    starEdge = [255, 255, 255],
    hit = true
  } = options;
  const active = traits instanceof Set ? traits : new Set(traits);
  if (active.has('star') && hit) {
    const q = elapsed - impact;
    if (q >= -0.02 && q <= 0.24) {
      const fade = 1 - Math.max(0, q) / 0.24;
      const centerX = Math.round(starX);
      const centerY = Math.round(starY);
      const span = Math.max(6, Math.round(30 * fade));
      for (let d = 0; d < span; d += 1) {
        const falloff = (1 - d / span) ** 1.3 * fade;
        const color = d > span * 0.45 ? starEdge : starCore;
        plotPixel(data, width, height, centerX + d, centerY, color, 230 * falloff);
        plotPixel(data, width, height, centerX - d, centerY, color, 230 * falloff);
        plotPixel(data, width, height, centerX, centerY + d, color, 230 * falloff);
        plotPixel(data, width, height, centerX, centerY - d, color, 230 * falloff);
      }
      plotPixel(data, width, height, centerX, centerY, starCore, 255);
    }
  }
  if (trail) {
    for (let index = 0; index < data.length; index += 4) {
      const ghost = trail[index + 3] * 0.66;
      if (ghost > data[index + 3] && ghost > 6) {
        data[index] = trail[index];
        data[index + 1] = trail[index + 1];
        data[index + 2] = trail[index + 2];
        data[index + 3] = ghost;
      }
    }
    trail.set(data);
  }
  return data;
}

// 比较最终 RGBA（包括星芒和拖尾），移动、消失的像素也会进入更新范围。
export function uploadChanges(layer) {
  const { pixels, previous, image, ctx } = layer;
  const { width, height } = image;
  let left = width, right = -1, top = height, bottom = -1;
  for (let y = 0, i = 0; y < height; y++) {
    for (let x = 0; x < width; x++, i++) {
      if (pixels[i] === previous[i]) continue;
      previous[i] = pixels[i];
      if (x < left) left = x;
      if (x > right) right = x;
      if (y < top) top = y;
      bottom = y;
    }
  }
  if (right >= 0) ctx.putImageData(image, 0, 0, left, top, right - left + 1, bottom - top + 1);
}

/**
 * 在斗法舞台上播放一次技能像素特效。
 * 返回是否成功开始播放。
 */
export function playSkillPixelFx(arena, options = {}) {
  if (!arena || typeof document === 'undefined') return false;
  if (document.body?.classList?.contains('reduce-motion')) return false;
  // 流畅优先模式下关闭像素光效层，术法演出本身不受影响
  if (document.body?.classList?.contains('fx-lite')) return false;

  const mapping = pickPixelFx(options);
  const player = arena.querySelector('.combatant.player');
  const enemy = arena.querySelector('.combatant.enemy');
  if (!mapping || !player || !enemy) return false;

  const arenaRect = arena.getBoundingClientRect();
  if (arenaRect.width < 40 || arenaRect.height < 40) return false;

  stopPixelFx(arena);

  const scale = 2 * (mapping.scale || 1);
  const width = Math.max(1, Math.round(arenaRect.width / scale));
  const height = Math.max(1, Math.round(arenaRect.height / scale));
  // pixelfx 模块自带 back/front 两层：地面光晕在后，飞行物与斩击在前
  const cached = layerCache.get(arena);
  const reuse = cached && cached.width === width && cached.height === height && cached.back.canvas.isConnected && cached.front.canvas.isConnected;
  if (cached && !reuse) {
    cached.back.canvas.remove();
    cached.front.canvas.remove();
    layerCache.delete(arena);
  }
  const makeLayer = (side) => {
    const canvas = document.createElement('canvas');
    canvas.className = `pixel-fx-layer ${side}`;
    canvas.width = width;
    canvas.height = height;
    arena.append(canvas);
    const layerCtx = canvas.getContext('2d');
    if (!layerCtx) {
      canvas.remove();
      return null;
    }
    const image = layerCtx.createImageData(width, height);
    return {
      canvas,
      ctx: layerCtx,
      frame: createFrame(width, height),
      image,
      pixels: new Uint32Array(image.data.buffer),
      previous: new Uint32Array(width * height)
    };
  };
  // 复用上一次的画布与贴图缓冲，避免每次施法都重建对象触发 GC
  const back = reuse ? cached.back : makeLayer('back');
  const front = reuse ? cached.front : makeLayer('front');
  if (!back || !front) {
    back?.canvas.remove();
    front?.canvas.remove();
    return false;
  }
  layerCache.set(arena, { back, front, width, height });

  const playerAvatar = avatarOf(player).getBoundingClientRect();
  const enemyAvatar = avatarOf(enemy).getBoundingClientRect();
  const fromEnemy = options.from === 'enemy';
  const anchor = fromEnemy ? mirrorAnchor(mapping.anchor) : mapping.anchor;
  const origin = anchorPoint(anchor, playerAvatar, enemyAvatar, arenaRect, scale, mapping.ground);
  if (mapping.offsetX) origin.x += (fromEnemy ? -mapping.offsetX : mapping.offsetX) / scale;
  if (mapping.offsetY) origin.y += mapping.offsetY / scale;
  const palette = paletteForSkill(options);
  const fx = createFx(mapping.mod, {
    x: origin.x,
    y: origin.y,
    flip: fromEnemy ? !mapping.flip : Boolean(mapping.flip),
    seed: seedFromName(options.name || mapping.mod.meta?.name || ''),
    palette,
    light: mapping.light ?? 1.15
  });

  // 修饰层：残影与命中星芒，按模组配置或暴击追加
  const traits = new Set(mapping.traits || (mapping.travel ? ['afterimage'] : []));
  for (const trait of options.traits || []) traits.add(trait);
  if (options.crit) traits.add('star');
  const impact = skillImpactDelay({ ...options });
  const starCore = parseHex(palette[6]) || [255, 255, 255];
  const starEdge = parseHex(palette[5]) || starCore;
  const trail = traits.has('afterimage') ? new Uint8ClampedArray(front.image.data.length) : null;

  const paintLayer = (layer, side) => {
    clearFrame(layer.frame);
    fx.draw(layer.frame, side);
    composite(layer.frame, layer.image.data, null);
    if (side === 'front') {
      applyFrameTraits(layer.image.data, {
        width,
        height,
        traits,
        trail,
        elapsed,
        impact,
        starX: travel ? travel.to : origin.x,
        starY: origin.y,
        starCore,
        starEdge,
        hit: options.hit !== false
      });
    }
    if (isMobile) uploadChanges(layer);
    else layer.ctx.putImageData(layer.image, 0, 0);
  };

  const meta = mapping.mod.meta || {};
  const duration = meta.loop
    ? Math.min(3.2, Math.max(1.2, (meta.duration || 1.2) + 0.4))
    : Math.max(0.8, meta.duration || 1.2);
  const baseAlpha = mapping.alpha == null ? 0.92 : mapping.alpha;
  const alpha = options.hit === false ? 0.5 : baseAlpha;
  const travelTarget = fromEnemy ? playerAvatar : enemyAvatar;
  const travel =
    mapping.travel && options.hit !== false
      ? {
          from: origin.x,
          to: ((travelTarget.left + travelTarget.right) / 2 - arenaRect.left) / scale,
          span: 0.5
        }
      : null;

  let raf = 0;
  let elapsed = 0;
  const startTime = performance.now();
  let last = startTime;
  let lastPaint = 0;
  let stopped = false;
  // 手机端按实测绘制耗时自适应帧率，画面表现不变，只在吃紧时降帧
  const isMobile = document.documentElement.classList.contains('native-app');
  let frameBudget = isMobile ? 1000 / 30 : 0;
  let paintCost = 0;
  let paintFrames = 0;

  const cleanup = () => {
    if (stopped) return;
    stopped = true;
    cancelAnimationFrame(raf);
    // 保留画布以便下次施法复用，只清空画面
    back.ctx.clearRect(0, 0, width, height);
    front.ctx.clearRect(0, 0, width, height);
    back.previous.fill(0);
    front.previous.fill(0);
    back.canvas.style.opacity = '0';
    front.canvas.style.opacity = '0';
    if (arena.__pixelFxCancel === cleanup) delete arena.__pixelFxCancel;
  };
  arena.__pixelFxCancel = cleanup;

  const tick = (now) => {
    if (stopped) return;
    if (!arena.isConnected) {
      cleanup();
      return;
    }
    if (lastPaint && frameBudget && now - lastPaint < frameBudget - 1) {
      raf = requestAnimationFrame(tick);
      return;
    }
    lastPaint = now;
    const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
    last = now;
    elapsed = isMobile ? Math.max(0, now - startTime) / 1000 : elapsed + dt;

    if (travel) {
      const progress = easeOutCubic(elapsed / travel.span);
      fx.options.x = travel.from + (travel.to - travel.from) * progress;
    }
    if (elapsed > duration - 0.35) fx.stop();

    const paintStart = performance.now();
    fx.update(dt);
    paintLayer(back, 'back');
    paintLayer(front, 'front');
    const opacity = String(Math.min(alpha, Math.max(0, ((duration - elapsed) / 0.3) * alpha)));
    back.canvas.style.opacity = opacity;
    front.canvas.style.opacity = opacity;
    const cost = performance.now() - paintStart;
    paintCost = paintCost ? paintCost * 0.75 + cost * 0.25 : cost;
    paintFrames += 1;
    if (isMobile && paintFrames % 10 === 0) {
      // 单帧绘制超预算说明主线程吃紧，降帧换取稳定，画面内容不变
      if (paintCost > 14) frameBudget = 1000 / 24;
      else if (paintCost > 7) frameBudget = 1000 / 30;
      else frameBudget = 1000 / 60;
    }

    if (elapsed >= duration) {
      cleanup();
      return;
    }
    raf = requestAnimationFrame(tick);
  };

  // 首帧先画一次，避免出现一帧空白
  tick(performance.now());
  return true;
}
