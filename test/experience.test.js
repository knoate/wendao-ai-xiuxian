import test from 'node:test';
import assert from 'node:assert/strict';
import { countItem, createGameState } from '../src/renderer/js/game/state.js';
import {
  WEATHER_IDS,
  advanceWeather,
  initialWeather,
  rollWeather,
  weatherOf,
  weatherTravelFactor
} from '../src/renderer/js/game/weather.js';
import { rollTravelEvent } from '../src/renderer/js/game/travel-events.js';
import {
  gatherAtNode,
  locationActions,
  meditateRest,
  restAtInn
} from '../src/renderer/js/game/location-actions.js';
import { travelTo } from '../src/renderer/js/game/state.js';
import { STAMINA_MAX, staminaOf } from '../src/renderer/js/game/stats.js';

function makeState(startSceneId) {
  return createGameState({
    name: '试炼者',
    gender: '男',
    rootId: 'dual',
    backgroundId: 'rogue',
    startSceneId
  });
}

test('天气按季节生成并随天数变化', () => {
  const ids = new Set(WEATHER_IDS);
  for (const season of ['春', '夏', '秋', '冬']) {
    const weather = rollWeather(season, () => 0.5);
    assert.ok(ids.has(weather.id));
  }
  const state = makeState('caixia_wilds');
  state.weather = { id: 'clear', daysLeft: 1 };
  const changes = advanceWeather(state, 1, () => 0.99);
  assert.equal(changes.length, 1);
  assert.ok(ids.has(changes[0].id));
  assert.ok(state.weather.daysLeft >= 2);
  assert.equal(weatherOf({}).id, 'clear');
  assert.ok(weatherTravelFactor({ weather: { id: 'storm' } }) > 1);
  assert.ok(ids.has(initialWeather('冬', () => 0.9).id));
});

test('赶路事件按危险度触发并可生成战斗遭遇', () => {
  const none = rollTravelEvent({
    from: { danger: 0 },
    to: { danger: 0 },
    weather: { travel: 1 },
    random: () => 0.99
  });
  assert.equal(none, null);

  const event = rollTravelEvent({
    from: { danger: 5 },
    to: { danger: 5 },
    weather: { travel: 1 },
    random: () => 0
  });
  assert.ok(event);
  assert.equal(event.kind, 'ambush');
  assert.ok(event.text.includes('拦住去路'));
  assert.ok(event.encounter?.name);
  assert.equal(event.encounter.tier, 1);
});

test('赶路与采集消耗精力，精力耗尽无法远行，歇息可恢复', () => {
  const town = makeState('qingniu_town');
  const current = town.map.nodes.find((node) => node.id === town.map.currentId);
  const target = town.map.nodes.find(
    (node) => node.id !== current.id && current.links.includes(node.id) && node.discovered !== false
  );
  assert.ok(target, '青牛镇应有相邻的已发现地点');
  const before = staminaOf(town.player);
  const moved = travelTo(town, target.id);
  assert.equal(moved.ok, true);
  assert.ok(staminaOf(town.player) < before);

  town.player.stamina = 0;
  const blocked = travelTo(town, current.id);
  assert.equal(blocked.ok, false);

  const inn = makeState('qingniu_town');
  inn.player.stamina = 10;
  const rested = restAtInn(inn);
  assert.equal(rested.ok, true);
  assert.equal(staminaOf(inn.player), STAMINA_MAX);

  const wilds = makeState('caixia_wilds');
  wilds.player.stamina = 5;
  assert.equal(gatherAtNode(wilds).ok, false);
  wilds.player.stamina = 100;
  const gathered = gatherAtNode(wilds);
  assert.equal(gathered.ok, true);
  assert.ok(staminaOf(wilds.player) < 100);

  wilds.player.stamina = 20;
  const meditated = meditateRest(wilds);
  assert.equal(meditated.ok, true);
  assert.ok(staminaOf(wilds.player) > 20);
});

test('地点互动随舆图地点变化，客栈与采集会结算', () => {
  const town = makeState('qingniu_town');
  assert.ok(locationActions(town).some((action) => action.id === 'rest'));
  town.player.hp = 1;
  town.player.spirit = 0;
  const stonesBefore = town.player.stones;
  const rest = restAtInn(town);
  assert.equal(rest.ok, true);
  assert.ok(town.player.hp > 1);
  assert.ok(town.player.stones < stonesBefore);
  assert.equal(town.time.day, 2);

  const market = makeState('qingniu_market');
  assert.ok(locationActions(market).some((action) => action.kind === 'market'));
  const sect = makeState('qixuanmen_gate');
  assert.ok(locationActions(sect).some((action) => action.kind === 'sect-mission'));

  const wilds = makeState('caixia_wilds');
  assert.ok(locationActions(wilds).some((action) => action.id === 'gather'));
  const herbsBefore = countItem(wilds, 'spirit_herb');
  const gather = gatherAtNode(wilds);
  assert.equal(gather.ok, true);
  assert.ok(countItem(wilds, 'spirit_herb') > herbsBefore);
  assert.equal(wilds.time.day, 2);
  assert.equal(gatherAtNode(wilds).ok, false);
});
