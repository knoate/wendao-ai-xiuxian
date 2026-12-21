import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MAIN_REGION_STATS,
  TERRAIN_GROUPS,
  WORLD_MAIN_REGIONS,
  WORLD_POIS,
  WORLD_SUB_REGIONS,
  WORLD_TERRAINS,
  mainBBox,
  poiType,
  poisOfSub,
  subRegionsOf
} from '../src/renderer/js/game/worldmap.js';

test('世界地图数据完整载入', () => {
  assert.equal(WORLD_TERRAINS.length, 3);
  assert.equal(WORLD_MAIN_REGIONS.length, 15);
  assert.equal(WORLD_SUB_REGIONS.length, 56);
  assert.equal(WORLD_POIS.length, 285);
  assert.equal(
    TERRAIN_GROUPS.reduce((total, group) => total + group.regions.length, 0),
    WORLD_MAIN_REGIONS.length
  );
});

test('天南与越国层级下的地点数量正确', () => {
  const tiannan = MAIN_REGION_STATS.find((region) => region.name === '天南');
  assert.ok(tiannan);
  assert.ok(tiannan.poiCount >= 70);
  const subs = subRegionsOf('天南');
  const yue = subs.find((sub) => sub.name === '越国');
  assert.ok(yue);
  assert.equal(yue.poiCount, 22);
  const pois = poisOfSub('天南', '越国');
  assert.equal(pois.length, 22);
  assert.ok(pois.some((poi) => poi.name === '黄枫谷'));
  assert.ok(pois.some((poi) => poi.name === '七玄门'));
});

test('地点能推断类型，区域有可绘制的包围盒', () => {
  assert.equal(poiType({ name: '黄枫谷', description: '' }), '宗门');
  assert.equal(poiType({ name: '青牛镇', description: '' }), '城镇');
  assert.equal(poiType({ name: '血色禁地', description: '试炼之地' }), '秘境');
  const box = mainBBox('天南');
  assert.ok(box && box.width > 0 && box.height > 0);
});
