import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addDays,
  addHours,
  formatTime,
  hourOfPeriodIndex,
  normalizeTime,
  periodOf,
  seasonOf,
  travelDays
} from '../src/renderer/js/game/time.js';

test('日期推进可跨月、跨季与跨年', () => {
  const time = { year: 1, month: 2, day: 28 };
  const first = addDays(time, 5);
  assert.deepEqual(time, { year: 1, month: 3, day: 3 });
  assert.equal(first.months, 1);
  assert.equal(first.years, 0);
  assert.equal(first.beforeSeason, '春');
  assert.equal(first.season, '春');

  const second = addDays(time, 300);
  assert.deepEqual(time, { year: 2, month: 1, day: 3 });
  assert.equal(second.years, 1);
  assert.equal(second.season, '春');
});

test('季节按月份划分', () => {
  assert.equal(seasonOf({ month: 1 }), '春');
  assert.equal(seasonOf({ month: 4 }), '夏');
  assert.equal(seasonOf({ month: 7 }), '秋');
  assert.equal(seasonOf({ month: 10 }), '冬');
});

test('十二时辰按小时正确对应', () => {
  assert.equal(periodOf(0).name, '子时');
  assert.equal(periodOf(23).name, '子时');
  assert.equal(periodOf(1).name, '丑时');
  assert.equal(periodOf(5).name, '卯时');
  assert.equal(periodOf(7).name, '辰时');
  assert.equal(periodOf(8).name, '辰时');
  assert.equal(periodOf(12).name, '午时');
  assert.equal(periodOf({ hour: 18 }).name, '酉时');
  assert.equal(periodOf(21).name, '亥时');
  assert.equal(periodOf(undefined).name, '辰时');
});

test('时辰推进可跨午夜、跨日与跨月', () => {
  const time = { year: 1, month: 1, day: 1, hour: 8 };
  const sameDay = addHours(time, 4);
  assert.equal(time.hour, 12);
  assert.equal(sameDay.days, 0);
  assert.equal(sameDay.roll, null);

  const crossed = addHours(time, 16);
  assert.deepEqual(time, { year: 1, month: 1, day: 2, hour: 4 });
  assert.equal(crossed.days, 1);
  assert.equal(crossed.roll.months, 0);

  const monthTime = { year: 1, month: 1, day: 30, hour: 20 };
  addHours(monthTime, 6);
  assert.deepEqual(monthTime, { year: 1, month: 2, day: 1, hour: 2 });
});

test('日期格式包含时辰与季节', () => {
  const text = formatTime({ year: 2, month: 4, day: 9, hour: 15 });
  assert.ok(text.includes('第 2 年 4 月 9 日'));
  assert.ok(text.includes('申时'));
  assert.ok(text.includes('夏季'));
});

test('赶路耗时按距离与危险度计算', () => {
  const near = travelDays({ x: 50, y: 28 }, { x: 66, y: 50 });
  assert.equal(near, 1);
  const far = travelDays({ x: 10, y: 10 }, { x: 90, y: 90 });
  assert.ok(far >= 3);
  const dangerous = travelDays({ x: 50, y: 50 }, { x: 55, y: 55, danger: 3 });
  assert.equal(dangerous, 2);
});

test('时辰序号可反推出落在该时辰内的整点', () => {
  for (let index = 0; index < 12; index += 1) {
    const hour = hourOfPeriodIndex(index);
    assert.ok(hour >= 0 && hour <= 23, `hour ${hour} 越界`);
    assert.equal(periodOf(hour).index, index);
  }
  assert.equal(hourOfPeriodIndex(12), hourOfPeriodIndex(0));
  assert.equal(hourOfPeriodIndex(-1), hourOfPeriodIndex(11));
});

test('手动校时会把越界输入夹回合法范围', () => {
  const fixed = normalizeTime({ year: 3, month: 7, day: 15, hour: 12 });
  assert.deepEqual(fixed, { year: 3, month: 7, day: 15, hour: 12 });

  const clamped = normalizeTime({ year: 0, month: 13, day: 31, hour: 26 });
  assert.deepEqual(clamped, { year: 1, month: 12, day: 30, hour: 23 });

  const fallback = normalizeTime({ year: 'x', month: null, day: undefined, hour: 6 }, {
    year: 5,
    month: 2,
    day: 9,
    hour: 8
  });
  assert.deepEqual(fallback, { year: 5, month: 2, day: 9, hour: 6 });
});
