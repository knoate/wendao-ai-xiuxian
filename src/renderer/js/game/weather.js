import { seasonOf } from './time.js';

export const WEATHERS = {
  clear: { name: '晴', desc: '天光清朗，山风平缓。', travel: 1, gather: 1, cultivate: 1 },
  cloudy: { name: '阴', desc: '云层低垂，灵气沉静。', travel: 1.05, gather: 1.05, cultivate: 1.02 },
  rain: { name: '雨', desc: '细雨连绵，山路湿滑，草木却更显精神。', travel: 1.2, gather: 1.15, cultivate: 1.05 },
  storm: { name: '雷雨', desc: '雷声滚滚，灵气翻涌，最利雷属功法。', travel: 1.45, gather: 0.85, cultivate: 1.2 },
  wind: { name: '大风', desc: '山风呼啸，衣袂翻飞，赶路稍显吃力。', travel: 1.1, gather: 0.95, cultivate: 1 },
  snow: { name: '雪', desc: '大雪封山，寒气逼人，灵草难寻。', travel: 1.3, gather: 0.65, cultivate: 0.95 },
  fog: { name: '雾', desc: '雾气弥漫，前路难辨，灵草沾了湿气。', travel: 1.15, gather: 1.1, cultivate: 1 }
};

export const WEATHER_IDS = Object.keys(WEATHERS);

const SEASON_WEIGHTS = {
  春: { clear: 30, cloudy: 20, rain: 30, wind: 12, fog: 8 },
  夏: { clear: 30, cloudy: 15, rain: 22, storm: 20, wind: 8, fog: 5 },
  秋: { clear: 35, cloudy: 20, wind: 25, rain: 10, fog: 10 },
  冬: { clear: 25, cloudy: 25, snow: 35, wind: 10, fog: 5 }
};

export function weatherOf(state) {
  const id = WEATHERS[state?.weather?.id] ? state.weather.id : 'clear';
  return { id, ...WEATHERS[id] };
}

export function rollWeather(season, random = Math.random) {
  const weights = SEASON_WEIGHTS[season] || SEASON_WEIGHTS['春'];
  const entries = Object.entries(weights);
  const total = entries.reduce((sum, [, weight]) => sum + weight, 0);
  let roll = random() * total;
  for (const [id, weight] of entries) {
    roll -= weight;
    if (roll <= 0) return { id, ...WEATHERS[id] };
  }
  return { id: 'clear', ...WEATHERS.clear };
}

/** 生成初始天气与持续天数。 */
export function initialWeather(season, random = Math.random) {
  const weather = rollWeather(season, random);
  return {
    id: weather.id,
    daysLeft: 2 + Math.floor(random() * 4)
  };
}

/** 旧存档补全或修正天气字段。 */
export function normalizeWeather(state, random = Math.random) {
  const raw = state?.weather && typeof state.weather === 'object' ? state.weather : {};
  const id = WEATHERS[raw.id] ? raw.id : rollWeather(seasonOf(state?.time), random).id;
  const daysLeft = Math.max(1, Math.min(7, Math.round(Number(raw.daysLeft) || 3)));
  state.weather = { id, daysLeft };
  return state.weather;
}

/** 推进天气，返回期间发生的天气变化。 */
export function advanceWeather(state, days, random = Math.random) {
  normalizeWeather(state, random);
  const changes = [];
  let left = Math.max(0, Math.round(Number(days) || 0));
  while (left > 0) {
    const step = Math.min(left, Math.max(1, state.weather.daysLeft));
    left -= step;
    state.weather.daysLeft -= step;
    if (state.weather.daysLeft <= 0) {
      const weather = rollWeather(seasonOf(state.time), random);
      state.weather = {
        id: weather.id,
        daysLeft: 2 + Math.floor(random() * 4)
      };
      changes.push(weather);
    }
  }
  return changes;
}

export function weatherTravelFactor(state) {
  return weatherOf(state).travel || 1;
}

export function weatherGatherFactor(state) {
  return weatherOf(state).gather || 1;
}

export function weatherCultivateFactor(state) {
  return weatherOf(state).cultivate || 1;
}
