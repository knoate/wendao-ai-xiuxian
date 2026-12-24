/** AI 悟法可选的像素演出模组。由运行时映射到本地 pixelfx 特效。 */
export const SKILL_VISUALS = {
  fireball: { label: '火球', element: 'fire' },
  fireRing: { label: '火环', element: 'fire' },
  flamePillar: { label: '火柱', element: 'fire' },
  plasmaExplosion: { label: '雷爆', element: 'thunder' },
  frostNova: { label: '霜环', element: 'ice' },
  iceLance: { label: '冰刺', element: 'ice' },
  iceSpikes: { label: '冰棘', element: 'ice' },
  thunderclap: { label: '雷震', element: 'thunder' },
  lightningStrike: { label: '天雷', element: 'thunder' },
  ballLightning: { label: '雷球', element: 'thunder' },
  waterOrb: { label: '水球', element: 'water' },
  waterJet: { label: '水箭', element: 'water' },
  swordSlash: { label: '剑光', element: 'metal' },
  heavyCleave: { label: '重斩', element: 'metal' },
  smite: { label: '圣光', element: 'light' },
  divineShield: { label: '护盾', element: 'light' },
  sunburst: { label: '圣辉', element: 'light' },
  healAoe: { label: '回春', element: 'wood' },
  darkExplosion: { label: '暗爆', element: 'dark' },
  blackHole: { label: '黑洞', element: 'dark' },
  healingBloom: { label: '灵花', element: 'wood' },
  earthSpike: { label: '地刺', element: 'earth' },
  leafStorm: { label: '叶暴', element: 'wind' },
  vineWhip: { label: '藤鞭', element: 'wood' },
  arcaneBeam: { label: '光束', element: 'light' },
  arcaneOrb: { label: '法球', element: 'light' },
  magicCircle: { label: '法阵', element: 'light' },
  storm: { label: '雷云', element: 'thunder' },
  fireBreath: { label: '火息', element: 'fire' },
  meteor: { label: '陨火', element: 'fire' },
  fireTornado: { label: '火旋', element: 'fire' },
  spiritFlame: { label: '幽火', element: 'fire' },
  blizzardVortex: { label: '暴雪', element: 'ice' },
  icicleFall: { label: '冰锥', element: 'ice' },
  iceShatter: { label: '冰碎', element: 'ice' },
  chainLightning: { label: '连锁雷', element: 'thunder' },
  plasmaBall: { label: '电浆球', element: 'thunder' },
  geyser: { label: '泉涌', element: 'water' },
  whirlpool: { label: '漩涡', element: 'water' },
  waveCrash: { label: '浪击', element: 'water' },
  rootSnare: { label: '缠根', element: 'wood' },
  thorns: { label: '荆棘', element: 'wood' },
  poisonCloud: { label: '毒雾', element: 'wood' },
  holyPillar: { label: '圣柱', element: 'light' },
  halo: { label: '光环', element: 'light' },
  graspingHands: { label: '鬼手', element: 'dark' },
  shadowTendrils: { label: '影藤', element: 'dark' },
  necroSkulls: { label: '骷髅', element: 'dark' },
  arcaneMissiles: { label: '奥术飞弹', element: 'light' },
  runeCircle: { label: '符阵', element: 'light' },
  starFall: { label: '星落', element: 'light' },
  godRays: { label: '天光', element: 'light' },
  cherryBlossoms: { label: '落樱', element: 'wood' },
  spearSweep: { label: '横扫', element: 'metal' },
  scytheReap: { label: '镰斩', element: 'metal' },
  groundSlam: { label: '震地', element: 'earth' },
  implosion: { label: '内爆', element: 'dark' }
};

export const SKILL_VISUAL_IDS = Object.keys(SKILL_VISUALS);

/** 校验 AI 给出的演出模组 id；未知 id 返回空字符串。 */
export function normalizeSkillVisual(value) {
  const id = String(value || '').trim();
  return Object.hasOwn(SKILL_VISUALS, id) ? id : '';
}

export function skillVisualLabel(id) {
  return SKILL_VISUALS[id]?.label || '';
}

/** 供提示词使用的一行可选模组清单。 */
export function skillVisualHint() {
  return SKILL_VISUAL_IDS.map((id) => `${id}（${SKILL_VISUALS[id].label}）`).join('、');
}
