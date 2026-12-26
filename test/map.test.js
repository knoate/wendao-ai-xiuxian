import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createGameState,
  applyStateDelta,
  enterMapPlace,
  leaveMapPlace,
  travelTo,
  ensureStateDefaults
} from '../src/renderer/js/game/state.js';
import {
  currentMapNode,
  currentMapPlace,
  findMapNode,
  findMapPlace,
  layoutMapNodes,
  normalizeMapPlaces,
  pickStartScene,
  startSceneFromNode,
  travelTargets
} from '../src/renderer/js/game/map.js';
import { buildSnapshot } from '../src/renderer/js/game/prompt.js';
import { WORLD_POIS } from '../src/renderer/js/game/worldmap.js';
import {
  createWorldBirthMap,
  startSceneFromWorldStart,
  worldStartOfPoi
} from '../src/renderer/js/game/worldstart.js';

function makeState(extra = {}) {
  return createGameState({
    name: '行脚道人',
    gender: '男',
    rootId: 'dual',
    backgroundId: 'rogue',
    startSceneId: 'qixuanmen_gate',
    ...extra
  });
}

test('开局落脚点由出身决定并匹配开场场景', () => {
  assert.equal(pickStartScene('sect').name, '七玄门');
  assert.equal(pickStartScene('herbalist').name, '神手谷');
  assert.equal(pickStartScene('merchant').name, '青牛镇坊市');
  assert.equal(pickStartScene('outcast').name, '落霞谷');
  assert.equal(pickStartScene('rogue', 0).name, '青牛镇');
  assert.equal(pickStartScene('rogue', 1).name, '彩霞山外围');

  const herbalist = createGameState({
    name: '药童',
    gender: '男',
    rootId: 'dual',
    backgroundId: 'herbalist',
    startSceneId: 'shenshou_valley'
  });
  assert.equal(herbalist.map.currentId, 'shenshou_valley');
  assert.ok(herbalist.location.includes('神手谷'));
  assert.equal(findMapNode(herbalist.map, '神手谷').discovered, true);
  assert.equal(herbalist.startScene.title, '药谷晨露');

  const outcast = createGameState({
    name: '遗孤',
    gender: '男',
    rootId: 'variant',
    backgroundId: 'outcast',
    startSceneId: 'sunset_valley'
  });
  assert.equal(outcast.map.currentId, 'sunset_valley');
  assert.equal(findMapNode(outcast.map, '落霞谷').discovered, true);
  assert.ok(outcast.location.includes('落霞谷'));
});

test('新游戏初始化舆图与可前往地点', () => {
  const state = makeState();
  assert.ok(state.map.nodes.length >= 8);
  assert.equal(currentMapNode(state.map)?.name, '七玄门');
  const targets = travelTargets(state.map).map((node) => node.name);
  assert.deepEqual(targets, ['神手谷', '彩霞山外围', '青牛镇']);
  assert.equal(findMapNode(state.map, '落霞谷')?.discovered, false);
});

test('旧存档会补入新版越国地点并连好道路', () => {
  const state = makeState();
  const oldIds = new Set([
    'qixuanmen_gate',
    'shenshou_valley',
    'caixia_wilds',
    'qingniu_town',
    'qingniu_market',
    'sunset_valley',
    'ancient_cave',
    'blackwind_stockade'
  ]);
  state.map.nodes = state.map.nodes
    .filter((node) => oldIds.has(node.id))
    .map((node) => ({
      ...node,
      links: (node.links || []).filter((id) => oldIds.has(id))
    }));
  ensureStateDefaults(state);
  assert.ok(findMapNode(state.map, '黄枫谷'));
  assert.ok(findMapNode(state.map, '镜洲城'));
  assert.ok(findMapNode(state.map, '血色禁地'));
  const town = findMapNode(state.map, '青牛镇');
  assert.ok(town.links.includes('wuligou'));
  const wuligou = findMapNode(state.map, '五里沟');
  assert.ok(wuligou.links.includes('qingniu_town'));
});

test('越国地点已加入舆图，且所有道路双向连通', () => {
  const state = makeState();
  for (const name of [
    '五里沟',
    '镜洲城',
    '越京',
    '百莽山',
    '太南山',
    '黄枫谷',
    '灵矿山',
    '血色禁地',
    '掩月宗',
    '化刀坞',
    '巨剑门',
    '天阙堡'
  ]) {
    assert.ok(findMapNode(state.map, name), `缺少地点：${name}`);
  }
  const ids = new Set(state.map.nodes.map((node) => node.id));
  for (const node of state.map.nodes) {
    for (const linkId of node.links || []) {
      assert.ok(ids.has(linkId), `${node.name} 指向不存在的地点 ${linkId}`);
      const target = state.map.nodes.find((item) => item.id === linkId);
      assert.ok(
        (target.links || []).includes(node.id),
        `${node.name} 与 ${target.name} 的道路不是双向的`
      );
    }
  }
});

test('越国舆图任意地点可作为出生点', () => {
  const scene = startSceneFromNode('huangfeng_valley');
  assert.equal(scene.id, 'huangfeng_valley');
  assert.equal(scene.name, '黄枫谷');
  assert.equal(scene.region, '越国');
  assert.ok(scene.text.includes('黄枫谷'));
  assert.equal(startSceneFromNode(''), null);
  assert.equal(startSceneFromNode('no_such_node'), null);

  const state = createGameState({
    name: '谷中客',
    gender: '女',
    rootId: 'dual',
    backgroundId: 'rogue',
    startSceneId: 'huangfeng_valley'
  });
  assert.equal(state.map.currentId, 'huangfeng_valley');
  assert.equal(state.startScene.title, '黄枫谷落脚');
  assert.ok(state.location.includes('黄枫谷'));
  assert.ok(state.visited.includes('huangfeng_valley'));
  assert.equal(findMapNode(state.map, '黄枫谷').discovered, true);
});

test('世界地图任意地点可作为出生点并生成对应地区舆图', () => {
  const poi = WORLD_POIS.find((item) => item.name === '黄枫谷');
  const start = worldStartOfPoi(poi);
  assert.ok(start);
  const scene = startSceneFromWorldStart(start);
  assert.equal(scene.name, '黄枫谷');
  assert.equal(scene.region, '天南 · 越国');
  assert.equal(scene.world.index, start.index);

  const state = createGameState({
    name: '域外来客',
    gender: '男',
    rootId: 'dual',
    backgroundId: 'rogue',
    startScene: scene,
    startSceneId: scene.id
  });
  assert.equal(state.map.currentId, scene.id);
  assert.equal(currentMapNode(state.map)?.name, '黄枫谷');
  assert.ok(state.map.worldStart);
  assert.ok(state.map.nodes.length >= 10);
  assert.ok(state.location.includes('越国'));
  assert.ok(state.visited.includes(scene.id));
  assert.ok(travelTargets(state.map).length > 0);
  const known = state.map.nodes.filter((node) => node.discovered !== false);
  const startNode = state.map.nodes.find((node) => node.id === state.map.currentId);
  assert.equal(known.length, 1 + (startNode?.links.length || 0));
  assert.ok(known.length < state.map.nodes.length);

  const ids = new Set(state.map.nodes.map((node) => node.id));
  for (const node of state.map.nodes) {
    for (const linkId of node.links || []) {
      assert.ok(ids.has(linkId), `${node.name} 指向不存在的地点`);
      const target = state.map.nodes.find((item) => item.id === linkId);
      assert.ok((target.links || []).includes(node.id), `${node.name} 的道路不是双向的`);
    }
  }
});

test('世界地图非越国地点也会生成可游玩的地区舆图', () => {
  const poi = WORLD_POIS.find((item) => item.name === '华云镇');
  assert.ok(poi);
  const scene = startSceneFromWorldStart(worldStartOfPoi(poi));
  assert.equal(scene.name, '华云镇');
  assert.ok(scene.region.includes('大晋帝国'));
  const map = createWorldBirthMap(scene);
  assert.ok(map.nodes.length > 1);
  assert.ok(map.nodes.length <= 26);
  assert.equal(currentMapNode(map)?.name, '华云镇');
  assert.ok(travelTargets(map).length > 0);
  const known = map.nodes.filter((node) => node.discovered !== false);
  assert.ok(known.length >= 2);
  assert.ok(known.length < map.nodes.length);
  assert.equal(startSceneFromWorldStart(null), null);
  assert.equal(worldStartOfPoi(null), null);
});

test('旧版世界开局存档的全图探明会收敛回出生点与相邻地点', () => {
  const poi = WORLD_POIS.find((item) => item.name === '黄枫谷');
  const scene = startSceneFromWorldStart(worldStartOfPoi(poi));
  const state = createGameState({
    name: '旧档旅人',
    gender: '男',
    rootId: 'dual',
    backgroundId: 'rogue',
    startScene: scene,
    startSceneId: scene.id
  });
  for (const node of state.map.nodes) node.discovered = true;
  state.visited = [scene.id];
  ensureStateDefaults(state);
  const start = state.map.nodes.find((node) => node.id === state.map.currentId);
  const known = state.map.nodes.filter((node) => node.discovered !== false);
  assert.equal(start.discovered, true);
  assert.equal(known.length, 1 + (start.links || []).length);
  assert.ok(known.length < state.map.nodes.length);
});

test('舆图渲染会把重叠地点错开且当前地点保持原位', () => {
  const nodes = [
    { id: 'a', name: '开隆府', x: 47.5, y: 62.6 },
    { id: 'b', name: '鸣剑宗', x: 48.1, y: 61.1 },
    { id: 'c', name: '剑鸣峰', x: 50, y: 60 },
    { id: 'd', name: '火狱', x: 58.9, y: 77 }
  ];
  const layout = layoutMapNodes(nodes, 'c');
  assert.deepEqual(layout.get('c'), { x: 50, y: 60 });

  const placed = nodes.map((node) => layout.get(node.id));
  for (let i = 0; i < placed.length; i += 1) {
    for (let j = i + 1; j < placed.length; j += 1) {
      const distance = Math.hypot(
        placed[i].x - placed[j].x,
        (placed[i].y - placed[j].y) * 1.15
      );
      assert.ok(distance >= 11, `地点 ${i} 与 ${j} 仍然重叠：${distance}`);
    }
  }

  const again = layoutMapNodes(nodes, 'c');
  assert.deepEqual([...again.entries()], [...layout.entries()]);
});

test('动态从属地点会自动归入宗门内部', () => {
  const state = makeState();
  const sect = findMapNode(state.map, '七玄门');
  const town = findMapNode(state.map, '青牛镇');
  const child = {
    id: 'map_99_0',
    name: '剑鸣峰',
    type: 'sect',
    desc: '鸣剑宗的试剑之地。',
    danger: 2,
    status: 'normal',
    discovered: true,
    changedTurn: 0,
    x: 30,
    y: 30,
    links: [sect.id, town.id]
  };
  state.map.nodes.push(child);
  sect.links.push(child.id);
  state.map.currentId = child.id;
  state.map.currentPlaceId = null;
  state.location = '剑鸣峰';

  ensureStateDefaults(state);

  assert.equal(findMapNode(state.map, '剑鸣峰'), null);
  assert.equal(state.map.currentId, sect.id);
  assert.ok(state.map.currentPlaceId);
  assert.match(state.location, /七玄门 · 剑鸣峰/);
  assert.ok((sect.places || []).some((place) => place.name === '剑鸣峰'));
  assert.ok(findMapNode(state.map, '青牛镇').links.includes(sect.id));
});

test('移动：只能前往已发现且相连的地点', () => {
  const state = makeState();
  const hidden = travelTo(state, 'sunset_valley');
  assert.equal(hidden.ok, false);

  const result = travelTo(state, 'qingniu_town');
  assert.equal(result.ok, true);
  assert.equal(state.map.currentId, 'qingniu_town');
  assert.equal(state.location, '青牛镇');
  assert.equal(state.time.day, 2);
  assert.ok(state.visited.includes('qingniu_town'));
  assert.ok(state.log.some((entry) => entry.type === 'map' && entry.text.includes('青牛镇')));
});

test('动态舆图：新增、更新与发现', () => {
  const state = makeState();
  const applied = applyStateDelta(state, {
    mapAdd: [
      {
        name: '听雨亭',
        type: 'town',
        desc: '镇外长亭，檐下挂着旧灯笼。',
        danger: 1,
        links: ['青牛镇'],
        x: 60,
        y: 82
      }
    ],
    mapUpdate: [{ target: '青牛镇', desc: '镇口戒严，墙上贴着缉捕告示。', danger: 3, status: 'occupied' }],
    mapDiscover: ['落霞谷']
  });

  const added = findMapNode(state.map, '听雨亭');
  assert.ok(added);
  assert.equal(added.discovered, true);
  assert.equal(added.changedTurn, state.turn);
  assert.ok(added.links.includes('qingniu_town'));
  assert.ok(findMapNode(state.map, '青牛镇').links.includes(added.id));

  const town = findMapNode(state.map, '青牛镇');
  assert.equal(town.status, 'occupied');
  assert.equal(town.danger, 3);
  assert.ok(town.desc.includes('戒严'));

  assert.equal(findMapNode(state.map, '落霞谷').discovered, true);
  assert.ok(applied.changes.some((text) => text.includes('听雨亭')));
  assert.ok(applied.changes.some((text) => text.includes('舆图发现「落霞谷」')));
});

test('动态舆图：道路连通/阻断与剧情位移', () => {
  const state = makeState();
  applyStateDelta(state, {
    mapUpdate: [{ target: '七玄门', links: ['青牛镇坊市'], unlink: ['神手谷'] }]
  });
  const gate = findMapNode(state.map, '七玄门');
  const market = findMapNode(state.map, '青牛镇坊市');
  const valley = findMapNode(state.map, '神手谷');
  assert.ok(gate.links.includes(market.id));
  assert.ok(market.links.includes(gate.id));
  assert.ok(!gate.links.includes(valley.id));
  assert.ok(!valley.links.includes(gate.id));

  applyStateDelta(state,{mapMove:'古修洞府'});
  assert.equal(state.map.currentId,gate.id);
  applyStateDelta(state, { mapMove: '古修洞府' }, {narrative:'你失足坠入古修洞府。'});
  const cave = findMapNode(state.map, '古修洞府');
  assert.equal(state.map.currentId, 'ancient_cave');
  assert.equal(state.location, '古修洞府');
  assert.equal(cave.discovered, true);
  assert.ok(Number.isFinite(cave.changedTurn));
  assert.ok(state.log.some((entry) => entry.type === 'map' && entry.text.includes('古修洞府')));
});

test('动态新增地点可被前往', () => {
  const state = makeState();
  applyStateDelta(state, {
    mapAdd: [
      { name: '听雨亭', type: 'town', danger: 1, links: ['青牛镇'] },
      { name: '竹溪小径', type: 'wilds', danger: 2, links: ['听雨亭'] }
    ]
  });
  travelTo(state, 'qingniu_town');
  const result = travelTo(state, '听雨亭');
  assert.equal(result.ok, true);
  assert.equal(state.location, '听雨亭');
});

test('宗门与城镇会自动生成内部小地点', () => {
  const state = makeState();
  const node = currentMapNode(state.map);
  assert.ok(Array.isArray(node.places));
  assert.ok(node.places.length >= 3);
  assert.ok(node.places.some((place) => place.name === '藏经阁'));
  assert.ok(node.places.every((place) => place.id && place.name));

  const custom = { id: 'test_place_node', type: 'sect', places: [] };
  const places = normalizeMapPlaces(custom);
  assert.ok(places.some((place) => place.name === '演武堂'));
});

test('进入与离开内部小地点会更新当前位置', () => {
  const state = makeState();
  const node = currentMapNode(state.map);
  const entered = enterMapPlace(state, '藏经阁');
  assert.equal(entered.ok, true);
  assert.equal(currentMapPlace(state.map).name, '藏经阁');
  assert.ok(state.location.includes('藏经阁'));
  assert.match(buildSnapshot(state), /内部地点：.*藏经阁/);

  const left = leaveMapPlace(state);
  assert.equal(left.ok, true);
  assert.equal(state.map.currentPlaceId, null);
  assert.equal(state.location, node.name);
});

test('外出赶路会清空内部小地点', () => {
  const state = makeState();
  const node = currentMapNode(state.map);
  enterMapPlace(state, '藏经阁');
  const target = travelTargets(state.map)[0];
  assert.ok(target);
  const result = travelTo(state, target.id);
  assert.equal(result.ok, true);
  assert.equal(state.map.currentPlaceId, null);
  assert.equal(state.location, target.name);
  assert.ok(!state.location.includes(node.name));
});

test('placeAdd 增量会为指定地点补充内部小地点', () => {
  const state = makeState();
  const node = findMapNode(state.map, '黄枫谷');
  assert.ok(node);
  node.places = [];
  const applied = applyStateDelta(state, {
    placeAdd: [
      {
        node: '黄枫谷',
        places: [
          { name: '药园', type: 'garden', desc: '灵草成畦。' },
          { name: '炼器坊', type: 'forge' }
        ]
      }
    ]
  });
  assert.equal(findMapPlace(node, '药园').type, 'garden');
  assert.ok(findMapPlace(node, '炼器坊'));
  assert.ok(applied.changes.some((change) => change.includes('黄枫谷 · 药园')));
});
