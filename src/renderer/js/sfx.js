const STORAGE_KEY = 'wendao.sfx.muted';
const VOLUME = 0.55;

let ctx = null;
let master = null;
let noiseBuffer = null;
let muted = false;
let lastResume = 0;
/** 预约播放的时间偏移（秒），用于把命中音色对齐到画面峰值 */
let startOffset = 0;

try {
  muted = localStorage.getItem(STORAGE_KEY) === '1';
} catch {
  muted = false;
}

function ensureContext() {
  try {
    if (!ctx) {
      const AudioCtor = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtor) return null;
      ctx = new AudioCtor();
      master = ctx.createGain();
      master.gain.value = muted ? 0 : VOLUME;
      master.connect(ctx.destination);
    }
    // 每次播放都 resume 会在安卓上反复触发音频焦点切换，限制为每秒最多一次
    if (ctx.state === 'suspended' && performance.now() - lastResume > 1000) {
      lastResume = performance.now();
      ctx.resume().catch(() => {});
    }
    return ctx;
  } catch {
    return null;
  }
}

function getNoiseBuffer() {
  if (!ctx) return null;
  if (!noiseBuffer) {
    const length = Math.floor(ctx.sampleRate * 0.6);
    noiseBuffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    for (let i = 0; i < length; i += 1) data[i] = Math.random() * 2 - 1;
  }
  return noiseBuffer;
}

function tone({ freq, endFreq, start = 0, duration = 0.2, gain = 0.12, type = 'sine' }) {
  const audio = ensureContext();
  if (!audio || !master) return;
  const at = audio.currentTime + startOffset + start;
  const osc = audio.createOscillator();
  const envelope = audio.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, at);
  if (endFreq) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), at + duration);
  }
  envelope.gain.setValueAtTime(0.0001, at);
  envelope.gain.exponentialRampToValueAtTime(gain, at + 0.012);
  envelope.gain.exponentialRampToValueAtTime(0.0001, at + duration);
  osc.connect(envelope).connect(master);
  osc.start(at);
  osc.stop(at + duration + 0.03);
}

function noise({
  start = 0,
  duration = 0.16,
  gain = 0.12,
  freq = 1200,
  endFreq = 600,
  q = 1,
  type = 'bandpass'
}) {
  const audio = ensureContext();
  const buffer = getNoiseBuffer();
  if (!audio || !buffer || !master) return;
  const at = audio.currentTime + startOffset + start;
  const source = audio.createBufferSource();
  source.buffer = buffer;
  const filter = audio.createBiquadFilter();
  filter.type = type;
  filter.Q.value = q;
  filter.frequency.setValueAtTime(freq, at);
  if (endFreq) filter.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), at + duration);
  const envelope = audio.createGain();
  envelope.gain.setValueAtTime(0.0001, at);
  envelope.gain.exponentialRampToValueAtTime(gain, at + 0.02);
  envelope.gain.exponentialRampToValueAtTime(0.0001, at + duration);
  source.connect(filter).connect(envelope).connect(master);
  source.start(at);
  source.stop(at + duration + 0.03);
}

const sounds = {
  swing() {
    noise({ duration: 0.18, gain: 0.09, freq: 1100, endFreq: 3200, q: 1.2 });
    tone({ freq: 220, endFreq: 110, duration: 0.12, gain: 0.04, type: 'triangle' });
  },
  hit() {
    noise({ duration: 0.12, gain: 0.2, freq: 700, endFreq: 220, q: 0.8, type: 'lowpass' });
    tone({ freq: 120, endFreq: 46, duration: 0.22, gain: 0.2, type: 'sine' });
  },
  hurt() {
    noise({ duration: 0.14, gain: 0.16, freq: 520, endFreq: 160, q: 0.8, type: 'lowpass' });
    tone({ freq: 96, endFreq: 40, duration: 0.26, gain: 0.16, type: 'sine' });
  },
  crit() {
    noise({ duration: 0.16, gain: 0.24, freq: 900, endFreq: 260, q: 0.9, type: 'lowpass' });
    tone({ freq: 130, endFreq: 42, duration: 0.28, gain: 0.24, type: 'sine' });
    tone({ freq: 1240, endFreq: 1180, duration: 0.32, gain: 0.07, type: 'triangle' });
    tone({ freq: 1860, endFreq: 1800, duration: 0.26, gain: 0.05, type: 'sine' });
  },
  miss() {
    noise({ duration: 0.22, gain: 0.07, freq: 520, endFreq: 1900, q: 1.4 });
  },
  guard() {
    tone({ freq: 110, endFreq: 84, duration: 0.5, gain: 0.16, type: 'sine' });
    tone({ freq: 220, endFreq: 216, duration: 0.36, gain: 0.05, type: 'triangle' });
    noise({ duration: 0.2, gain: 0.035, freq: 380, endFreq: 180, type: 'lowpass' });
  },
  skill() {
    [523, 659, 784].forEach((freq, index) =>
      tone({ freq, duration: 0.42, gain: 0.07, type: 'triangle', start: index * 0.05 })
    );
    noise({ duration: 0.36, gain: 0.05, freq: 420, endFreq: 2800, q: 1.5 });
  },
  // 起手：短短一道聚气，随后命中音色再接上
  cast() {
    noise({ duration: 0.2, gain: 0.045, freq: 380, endFreq: 1900, q: 1.5 });
    tone({ freq: 300, endFreq: 560, duration: 0.18, gain: 0.03, type: 'sine' });
  },
  fire() {
    noise({ duration: 0.42, gain: 0.11, freq: 380, endFreq: 1400, q: 1.1 });
    tone({ freq: 150, endFreq: 52, duration: 0.34, gain: 0.12, type: 'sawtooth' });
    tone({ freq: 820, endFreq: 1500, duration: 0.2, gain: 0.045, type: 'triangle', start: 0.05 });
  },
  ice() {
    noise({ duration: 0.3, gain: 0.08, freq: 2400, endFreq: 800, q: 1.6 });
    [1320, 1760, 2200].forEach((freq, index) =>
      tone({ freq, endFreq: freq * 0.9, duration: 0.28, gain: 0.05, type: 'triangle', start: index * 0.04 })
    );
    tone({ freq: 320, endFreq: 140, duration: 0.24, gain: 0.05, type: 'sine' });
  },
  thunder() {
    noise({ duration: 0.5, gain: 0.2, freq: 1400, endFreq: 120, q: 0.6, type: 'lowpass' });
    tone({ freq: 90, endFreq: 30, duration: 0.55, gain: 0.18, type: 'sawtooth' });
    noise({ duration: 0.08, gain: 0.12, freq: 3200, endFreq: 1200, q: 1.2, start: 0.02 });
  },
  storm() {
    noise({ duration: 0.7, gain: 0.1, freq: 900, endFreq: 200, q: 0.5, type: 'lowpass' });
    noise({ duration: 0.55, gain: 0.035, freq: 4000, endFreq: 2000, q: 0.7, type: 'highpass' });
    tone({ freq: 70, endFreq: 32, duration: 0.7, gain: 0.12, type: 'sine' });
  },
  water() {
    noise({ duration: 0.36, gain: 0.09, freq: 420, endFreq: 1100, q: 1.2 });
    tone({ freq: 300, endFreq: 120, duration: 0.32, gain: 0.06, type: 'sine' });
    tone({ freq: 640, endFreq: 880, duration: 0.22, gain: 0.04, type: 'triangle', start: 0.08 });
  },
  blade() {
    noise({ duration: 0.16, gain: 0.12, freq: 1600, endFreq: 4200, q: 1.5 });
    tone({ freq: 1300, endFreq: 520, duration: 0.2, gain: 0.05, type: 'triangle' });
    tone({ freq: 260, endFreq: 120, duration: 0.14, gain: 0.05, type: 'sawtooth', start: 0.08 });
  },
  holy() {
    [523, 659, 784, 1046].forEach((freq, index) =>
      tone({ freq, duration: 0.5, gain: 0.05, type: 'sine', start: index * 0.06 })
    );
    tone({ freq: 1568, duration: 0.6, gain: 0.03, type: 'triangle', start: 0.12 });
    noise({ duration: 0.4, gain: 0.025, freq: 1800, endFreq: 3600, q: 1.2, start: 0.05 });
  },
  shield() {
    tone({ freq: 220, duration: 0.6, gain: 0.1, type: 'sine' });
    tone({ freq: 330, duration: 0.55, gain: 0.06, type: 'triangle', start: 0.03 });
    noise({ duration: 0.3, gain: 0.04, freq: 600, endFreq: 300, q: 0.8, type: 'lowpass' });
  },
  dark() {
    tone({ freq: 80, endFreq: 34, duration: 0.6, gain: 0.14, type: 'sawtooth' });
    tone({ freq: 150, endFreq: 70, duration: 0.5, gain: 0.05, type: 'triangle', start: 0.06 });
    noise({ duration: 0.5, gain: 0.06, freq: 500, endFreq: 120, q: 0.7, type: 'lowpass' });
  },
  nature() {
    noise({ duration: 0.34, gain: 0.06, freq: 900, endFreq: 2200, q: 1.3 });
    [660, 880].forEach((freq, index) =>
      tone({ freq, duration: 0.36, gain: 0.04, type: 'sine', start: index * 0.06 })
    );
  },
  heal() {
    [523, 659, 784].forEach((freq, index) =>
      tone({ freq, duration: 0.5, gain: 0.045, type: 'sine', start: index * 0.08 })
    );
    tone({ freq: 1046, duration: 0.6, gain: 0.035, type: 'triangle', start: 0.18 });
  },
  earth() {
    noise({ duration: 0.42, gain: 0.14, freq: 260, endFreq: 90, q: 0.7, type: 'lowpass' });
    tone({ freq: 64, endFreq: 28, duration: 0.5, gain: 0.16, type: 'sine' });
    noise({ duration: 0.1, gain: 0.1, freq: 1200, endFreq: 400, q: 1.1, start: 0.05 });
  },
  arcane() {
    [440, 554, 659, 880].forEach((freq, index) =>
      tone({ freq, duration: 0.34, gain: 0.045, type: 'triangle', start: index * 0.05 })
    );
    noise({ duration: 0.3, gain: 0.035, freq: 1200, endFreq: 3600, q: 1.4 });
  },
  flee() {
    noise({ duration: 0.3, gain: 0.09, freq: 760, endFreq: 2400, q: 1.2 });
  },
  victory() {
    [392, 523, 659, 784].forEach((freq, index) =>
      tone({ freq, duration: 0.55, gain: 0.08, type: 'triangle', start: index * 0.11 })
    );
    tone({ freq: 784, duration: 0.9, gain: 0.05, type: 'sine', start: 0.44 });
  },
  defeat() {
    [330, 294, 247].forEach((freq, index) =>
      tone({ freq, duration: 0.55, gain: 0.09, type: 'sine', start: index * 0.16 })
    );
  },
  toggle() {
    tone({ freq: 880, duration: 0.08, gain: 0.04, type: 'sine' });
  }
};

const VISUAL_SFX = {
  fireball: 'fire',
  fireRing: 'fire',
  flamePillar: 'fire',
  plasmaExplosion: 'thunder',
  frostNova: 'ice',
  iceLance: 'ice',
  iceSpikes: 'ice',
  thunderclap: 'thunder',
  lightningStrike: 'thunder',
  ballLightning: 'thunder',
  storm: 'storm',
  waterOrb: 'water',
  waterJet: 'water',
  swordSlash: 'blade',
  heavyCleave: 'blade',
  smite: 'holy',
  sunburst: 'holy',
  divineShield: 'shield',
  healAoe: 'heal',
  healingBloom: 'heal',
  darkExplosion: 'dark',
  blackHole: 'dark',
  earthSpike: 'earth',
  leafStorm: 'nature',
  vineWhip: 'nature',
  arcaneBeam: 'arcane',
  arcaneOrb: 'arcane',
  magicCircle: 'arcane',
  fireBreath: 'fire',
  meteor: 'fire',
  fireTornado: 'fire',
  spiritFlame: 'fire',
  blizzardVortex: 'ice',
  icicleFall: 'ice',
  iceShatter: 'ice',
  chainLightning: 'thunder',
  plasmaBall: 'thunder',
  geyser: 'water',
  whirlpool: 'water',
  waveCrash: 'water',
  rootSnare: 'nature',
  thorns: 'nature',
  poisonCloud: 'nature',
  holyPillar: 'holy',
  halo: 'holy',
  graspingHands: 'dark',
  shadowTendrils: 'dark',
  necroSkulls: 'dark',
  arcaneMissiles: 'arcane',
  runeCircle: 'arcane',
  starFall: 'arcane',
  godRays: 'holy',
  cherryBlossoms: 'nature',
  spearSweep: 'blade',
  scytheReap: 'blade',
  groundSlam: 'earth',
  implosion: 'dark'
};

const ELEMENT_SFX = {
  fire: 'fire',
  ice: 'ice',
  thunder: 'thunder',
  water: 'water',
  metal: 'blade',
  light: 'holy',
  wood: 'nature',
  wind: 'nature',
  earth: 'earth',
  dark: 'dark'
};

/** 按视觉模组选择音色；未知模组回退到元素音色。 */
export function skillVisualSound(visual, element) {
  return VISUAL_SFX[visual] || ELEMENT_SFX[element] || 'skill';
}

export function hasSound(name) {
  return Boolean(sounds[name]);
}

/** 按视觉模组播放对应术法音色。 */
/** 在预约偏移内执行一次发声，不改动其余调用的即时播放。 */
function scheduleAt(delay, run) {
  const previous = startOffset;
  startOffset = Math.max(0, Number(delay) || 0);
  try {
    run();
  } finally {
    startOffset = previous;
  }
}

/**
 * 术法音色：起手音立即播放，命中音色按特效命中时刻预约，
 * 让声音峰值与画面冲击落在同一刻。
 */
export function playSkillVisual(visual, element, options = {}) {
  const delay = Math.max(0, Number(options.delay) || 0);
  if (delay >= 0.12) play('cast');
  if (delay <= 0) {
    play(skillVisualSound(visual, element));
    return;
  }
  scheduleAt(delay, () => play(skillVisualSound(visual, element)));
}

export function play(name) {
  if (muted) return;
  const sound = sounds[name];
  if (!sound) return;
  try {
    sound();
  } catch {
    /* 音频失败不影响战斗 */
  }
}

export function isMuted() {
  return muted;
}

export function setMuted(value) {
  muted = Boolean(value);
  try {
    localStorage.setItem(STORAGE_KEY, muted ? '1' : '0');
  } catch {
    /* ignore */
  }
  if (master) master.gain.value = muted ? 0 : VOLUME;
  if (!muted) play('toggle');
}

export function toggleMuted() {
  setMuted(!muted);
  return muted;
}
