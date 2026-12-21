/**
 * mulberry32 伪随机数生成器，用于战斗/突破掷骰的可复现记录。
 */
export function createRng(seed) {
  let state = (Number(seed) >>> 0) || 1;

  const next = () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  return {
    next,
    float(min, max) {
      return min + next() * (max - min);
    },
    int(min, max) {
      return Math.floor(min + next() * (max - min + 1));
    },
    d100() {
      return Math.floor(next() * 100) + 1;
    }
  };
}
