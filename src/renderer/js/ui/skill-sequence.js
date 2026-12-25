import { skillGrade } from '../game/skill-workshop.js';

// 所有节点都挂在当前施法层，切换战场或回合时随之释放。
export function playSequence(layer, def, impact, hit) {
  const c = def?.choreography;
  if (!c || !layer.animate || document.body.matches('.reduce-motion') ||
      globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
  const lite = document.body.matches('.fx-lite');
  const self = def.effect.preset === 'shield';
  const count = Math.min(3, Math.max(1, Number(def.hits) || 1));
  const accent = /^#[0-9a-f]{6}$/i.test(c.accent) ? c.accent : '#fff2c9';
  const bounds = layer.getBoundingClientRect?.();
  function anchor(side, fallback) {
    const avatar = layer.parentElement?.querySelector('.combatant.' + side + ' .combatant-avatar');
    if (!avatar || !bounds?.width || !bounds.height) return [fallback, 54];
    const box = avatar.getBoundingClientRect();
    return [(box.left + box.width / 2 - bounds.left) * 100 / bounds.width,
      (box.top + box.height / 2 - bounds.top) * 100 / bounds.height];
  }
  const [sourceX, sourceY] = anchor('player', 72);
  const [target, targetY] = self ? [sourceX, sourceY] : anchor('enemy', 28);
  const at = (x, y, angle = 0, scale = 1) =>
    'translate(' + x + 'px,' + y + 'px) translate(-50%,-50%) rotate(' + angle + 'deg) scale(' + scale + ')';
  const w = layer.clientWidth / 100;
  const h = layer.clientHeight / 100;
  const point = (x, y, a, s) => at(x * w, y * h, a, s);
  function part(style, frames, duration, delay = 0) {
    const node = document.createElement('i');
    node.style.cssText = 'position:absolute;top:0;left:0;opacity:0;box-sizing:border-box;' +
      'color:var(--fx-color);box-shadow:0 0 10px currentColor,inset 0 0 6px currentColor;' + style;
    node.style.setProperty('--accent', accent);
    layer.append(node);
    node.animate(frames, { duration, delay, easing: 'ease-out' });
    return node;
  }
  const ring = 'border:1px solid var(--accent);border-radius:50%;';
  const sigil = part(ring + 'width:80px;height:80px;border-style:dashed;', [
    { transform: point(sourceX,sourceY,-50,0.25), opacity: 0 },
    { transform: point(sourceX,sourceY,0,1), opacity: 1, offset: 0.45 },
    { transform: point(sourceX,sourceY,65,1.2), opacity: 0 }
  ], impact + 150);
  const rank = Math.min(6, (skillGrade(def)?.rank || 0) + Math.floor((def.realm || 0) / 2)
    + Math.floor((def.practiceStage || 0) / 2));
  if (hit && !lite && (def.lineage || def.practiceStage === 5)) {
    part(ring + 'width:80%;height:46%;border-style:double;border-width:4px;', [
      {transform:point(50,70,-4,0.1),opacity:0},
      {transform:point(50,70,0,1),opacity:0.95,offset:0.42},
      {transform:point(50,70,4,1.18),opacity:0}
    ], 850, impact);
  }
  if (!lite && rank >= 3) {
    part(ring + 'width:106px;height:106px;border-style:double;border-width:3px;', [
      { transform: point(sourceX, sourceY, 0, 0.4), opacity: 0 },
      { transform: point(sourceX, sourceY, 30, 1), opacity: 0.8 },
      { transform: point(sourceX, sourceY, 90, 1.3), opacity: 0 }
    ], impact + 240);
  }
  const petals = lite ? 4 : rank >= 5 ? 12 : rank >= 1 ? 8 : 4;
  for (let i = 0; i < petals; i++) {
    const petal = document.createElement('i');
    petal.style.cssText = 'position:absolute;bottom:50%;left:50%;transform-origin:bottom;border:1px solid currentColor;' +
      'transform:translateX(-50%) rotate(' + i * 360 / petals + 'deg);' +
      (c.circle === 'lotus' ? 'width:19px;height:35px;border-radius:100% 0;' :
       c.circle === 'sword' ? 'width:5px;height:46px;background:var(--accent);clip-path:polygon(50% 0,100% 30%,60% 100%,40% 100%,0 30%);' :
       'width:36px;height:36px;');
    sigil.append(petal);
  }
  for (let i = 0; i < count; i++) {
    const t = impact + i * 115;
    const drift = (i - (count - 1) / 2) * 7;
    const rain = c.path === 'rain';
    const angle = rain ? 90 : 0;
    if (!self && def.effect.projectile !== 'none') {
      const shape = def.effect.projectile === 'orb' ? 'width:14px;height:14px;' : 'width:48px;height:4px;';
      part(shape + 'border-radius:50%;background:linear-gradient(90deg,var(--accent),currentColor);', [
        { transform: point(rain ? target + drift : sourceX, rain ? 2 : sourceY + drift, angle, 0.25), opacity: 0 },
        { transform: point(rain ? target + drift / 2 : (target + sourceX) / 2, rain ? targetY / 2 : c.path === 'arc' ? 20 + drift : (sourceY + targetY) / 2 + drift, angle), opacity: 1 },
        { transform: point(hit ? target : 10, hit ? targetY : 30, angle), opacity: hit ? 1 : 0 }
      ], impact * 0.72, t - impact * 0.72);
    }
    if (!hit) continue;
    part(ring + 'width:64px;height:64px;', [
      { transform: point(target,targetY,0,0.1), opacity: 1 },
      { transform: point(target,targetY,0,1.7), opacity: 0 }
    ], 315, t);
  }
  if (!hit || lite) return;
  const mist = c.residue === 'mist';
  const wave = c.residue === 'ring';
  for (let i = -2; i <= 2; i++) {
    const style = wave ? ring + 'width:90px;height:24px;' :
      (mist ? 'width:42px;height:20px;filter:blur(7px);' : 'width:4px;height:6px;') +
      'background:currentColor;border-radius:50%;';
    part(style, [
      { transform: point(target,targetY + 10,0,0.4), opacity: mist ? 0.45 : 1 },
      { transform: point(target + (wave ? 0 : i * 6), wave ? targetY + 14 : targetY - 22 + i * i * 5, 0, wave || mist ? 1.6 : 0.2), opacity: 0 }
    ], 560, impact + (count - 1) * 115 + (i + 2) * 45);
  }
}
