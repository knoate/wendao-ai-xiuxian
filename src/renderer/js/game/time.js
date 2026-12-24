export const DAYS_PER_MONTH = 30;
export const MONTHS_PER_YEAR = 12;

const SEASON_BY_MONTH = [
  '春',
  '春',
  '春',
  '夏',
  '夏',
  '夏',
  '秋',
  '秋',
  '秋',
  '冬',
  '冬',
  '冬'
];

function int(value, fallback = 1) {
  const number = Math.round(Number(value));
  return Number.isFinite(number) ? number : fallback;
}

export function seasonOf(time) {
  const month = Math.max(1, Math.min(12, int(time?.month, 1)));
  return SEASON_BY_MONTH[month - 1];
}

export const PERIODS = [
  { name: '子时', range: '23-1点' },
  { name: '丑时', range: '1-3点' },
  { name: '寅时', range: '3-5点' },
  { name: '卯时', range: '5-7点' },
  { name: '辰时', range: '7-9点' },
  { name: '巳时', range: '9-11点' },
  { name: '午时', range: '11-13点' },
  { name: '未时', range: '13-15点' },
  { name: '申时', range: '15-17点' },
  { name: '酉时', range: '17-19点' },
  { name: '戌时', range: '19-21点' },
  { name: '亥时', range: '21-23点' }
];

export function periodOf(timeOrHour) {
  const raw = typeof timeOrHour === 'number' ? timeOrHour : Number(timeOrHour?.hour);
  const hour = Number.isFinite(raw) ? ((Math.round(raw) % 24) + 24) % 24 : 8;
  const index = Math.floor(((hour + 1) % 24) / 2);
  return { ...PERIODS[index], index, hour };
}

export function formatDate(time) {
  return `第 ${int(time?.year, 1)} 年 ${int(time?.month, 1)} 月 ${int(time?.day, 1)} 日`;
}

export function formatTime(time) {
  return `${formatDate(time)} · ${periodOf(time).name} · ${seasonOf(time)}季`;
}

/** 十二时辰序号（0=子时）取一个落在该时辰内的整点，供手动校时使用。 */
export function hourOfPeriodIndex(index) {
  const raw = Math.round(Number(index));
  const safe = (((Number.isFinite(raw) ? raw : 0) % 12) + 12) % 12;
  return (safe * 2 + 23) % 24;
}

/** 把手动输入的时序夹到合法范围，非法或缺省值回退到 fallback。 */
export function normalizeTime(raw, fallback = {}) {
  const base = { year: 1, month: 1, day: 1, hour: 8, ...fallback };
  const pick = (key, min, max) => {
    const source = raw?.[key];
    const missing = source === null || source === undefined || source === '';
    const value = missing ? Number.NaN : Math.round(Number(source));
    if (Number.isFinite(value)) return Math.max(min, Math.min(max, value));
    const backup = Math.round(Number(base[key]));
    return Number.isFinite(backup) ? Math.max(min, Math.min(max, backup)) : min;
  };
  return {
    year: pick('year', 1, 9999),
    month: pick('month', 1, MONTHS_PER_YEAR),
    day: pick('day', 1, DAYS_PER_MONTH),
    hour: pick('hour', 0, 23)
  };
}

/**
 * 推进小时数，返回跨过的天数与日期变化。
 */
export function addHours(time, hours) {
  const total = Math.max(0, Math.min(8760, int(hours, 0)));
  const rawHour = Number(time?.hour);
  time.hour = Number.isFinite(rawHour) ? ((Math.round(rawHour) % 24) + 24) % 24 : 8;
  const next = time.hour + total;
  const days = Math.floor(next / 24);
  time.hour = next % 24;
  return { days, roll: days > 0 ? addDays(time, days) : null };
}

/**
 * 推进天数，返回跨过的月数、年数与季节变化。
 */
export function addDays(time, days) {
  const total = Math.max(0, Math.min(3650, int(days, 0)));
  const beforeSeason = seasonOf(time);
  const beforeYear = int(time?.year, 1);
  time.year = int(time?.year, 1);
  time.month = Math.max(1, Math.min(12, int(time?.month, 1)));
  time.day = Math.max(1, Math.min(DAYS_PER_MONTH, int(time?.day, 1)));

  let months = 0;
  time.day += total;
  while (time.day > DAYS_PER_MONTH) {
    time.day -= DAYS_PER_MONTH;
    time.month += 1;
    months += 1;
    if (time.month > MONTHS_PER_YEAR) {
      time.month = 1;
      time.year += 1;
    }
  }

  const afterSeason = seasonOf(time);
  return {
    months,
    years: time.year - beforeYear,
    beforeSeason,
    season: afterSeason,
    seasonChanged: beforeSeason !== afterSeason
  };
}

/**
 * 舆图赶路耗时：按坐标距离估算，危险之地再多耗一日。
 */
export function travelDays(from, to) {
  const dx = (Number(from?.x) || 0) - (Number(to?.x) || 0);
  const dy = (Number(from?.y) || 0) - (Number(to?.y) || 0);
  let days = Math.max(1, Math.round(Math.hypot(dx, dy) / 25));
  if (Number(to?.danger) >= 3) days += 1;
  return Math.max(1, Math.min(5, days));
}
