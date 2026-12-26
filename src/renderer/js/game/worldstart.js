import {
  WORLD_POIS,
  poiType
} from './worldmap.js';
import { START_SCENES, createInitialMap } from './map.js';

const START_SCENE_ALIASES = {
  彩霞山: 'caixia_wilds'
};

const MAP_TYPE_BY_POI = {
  宗门: 'sect',
  城镇: 'town',
  秘境: 'secret',
  海域: 'wilds',
  山川: 'wilds',
  地点: 'wilds'
};

const MAX_REGION_NODES = 26;

/** 把选择器回传的世界地点整理为可保存的出生点信息。 */
export function worldStartOfPoi(poi) {
  if (!poi || !poi.name) return null;
  const index = WORLD_POIS.indexOf(poi);
  if (index < 0) return null;
  return {
    index,
    name: poi.name,
    mainRegion: poi.main_region || '',
    subRegion: poi.sub_region || ''
  };
}

/** 把出生点信息还原成世界地点数据。 */
export function resolveWorldPoi(start) {
  if (!start) return null;
  const index = Number.isInteger(start.index) ? start.index : -1;
  const byIndex = index >= 0 ? WORLD_POIS[index] : null;
  if (byIndex && (!start.name || byIndex.name === start.name)) return byIndex;
  return (
    WORLD_POIS.find(
      (poi) =>
        poi.name === start.name &&
        (!start.mainRegion || poi.main_region === start.mainRegion) &&
        (!start.subRegion || poi.sub_region === start.subRegion)
    ) || null
  );
}

function nodeIdOf(poi) {
  return `world_${WORLD_POIS.indexOf(poi)}`;
}

function mapTypeOf(poi) {
  const text = `${poi.name}${poi.description || ''}`;
  if (/坊市|集市|交易会/.test(text)) return 'market';
  return MAP_TYPE_BY_POI[poiType(poi)] || 'wilds';
}

function dangerOf(poi) {
  const type = poiType(poi);
  let danger = type === '秘境' ? 4 : type === '山川' || type === '海域' ? 3 : type === '宗门' ? 1 : 2;
  if (/魔|禁地|凶|妖兽|毒|墓/.test(`${poi.name}${poi.description || ''}`)) danger += 1;
  return Math.max(0, Math.min(5, danger));
}

/** 由世界地点生成开局场景，供新游戏直接使用。 */
export function startSceneFromWorldStart(start) {
  const poi = resolveWorldPoi(start);
  if (!poi) return null;
  const aliasId = START_SCENE_ALIASES[poi.name];
  const curated =
    START_SCENES.find((scene) => scene.name === poi.name) ||
    START_SCENES.find((scene) => scene.id === aliasId) ||
    null;
  const region = [poi.main_region, poi.sub_region].filter(Boolean).join(' · ');
  return {
    id: nodeIdOf(poi),
    name: poi.name,
    region,
    title: `${poi.name}落脚`,
    desc: poi.description || '',
    text: curated
      ? curated.text
      : `你几经辗转，来到${poi.main_region ? `${poi.main_region}的` : ''}${poi.name}。${
          poi.description || ''
        }\n\n四下打量片刻，你决定先在此处安顿下来，再慢慢打听修行界的消息。`,
    world: {
      mainRegion: poi.main_region || '',
      subRegion: poi.sub_region || '',
      index: WORLD_POIS.indexOf(poi)
    }
  };
}

/** 选出以出生点为中心的同一地区地点；过大的区域取距离最近的若干处。 */
// 超大区域按经度划成固定分区，入口不会改变地图边界。
const regions = new Map();
const keys = new Map();
for (const poi of WORLD_POIS) {
  const name = [poi.main_region,poi.sub_region].filter(Boolean).join(' · ');
  if (!regions.has(name)) regions.set(name,[]);
  regions.get(name).push(poi);
}
const zones = new Map();
for (const [name,points] of regions) {
  const count = Math.ceil(points.length/MAX_REGION_NODES);
  if (count>1) points.sort((a,b)=>a.x-b.x || a.y-b.y);
  points.forEach((p,i)=>{
    const key = count===1 ? name : name+' · 第'+(1+Math.floor(i*count/points.length))+'区';
    keys.set(p,key);
    if (!zones.has(key)) zones.set(key,[]);
    zones.get(key).push(p);
  });
}

export function zoneOf(poi) {
  return keys.get(poi);
}

export function ensureFerry(map) {
  if (map.nodes.length!==1) return;
  const node = map.nodes[0];
  const id = 'ferry_'+node.id;
  node.links=[id];
  map.nodes.push({id,name:node.name+'渡口',type:'town',desc:'往来行旅在此歇脚，可打开世界地图选择远行目的地。',
    danger:0,status:'normal',discovered:true,x:75,y:65,links:[node.id],places:[]});
}

function normalizePositions(pois) {
  const xs = pois.map((poi) => poi.x);
  const ys = pois.map((poi) => poi.y);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  const spanX = maxX - minX;
  const spanY = maxY - minY;
  const scale = Math.min(spanX > 0 ? 80 / spanX : Infinity, spanY > 0 ? 80 / spanY : Infinity);
  const safeScale = Number.isFinite(scale) ? scale : 1;
  const offsetX = 50 - ((minX + maxX) / 2) * safeScale;
  const offsetY = 50 - ((minY + maxY) / 2) * safeScale;
  return new Map(
    pois.map((poi) => [
      poi,
      {
        x: Math.round((poi.x * safeScale + offsetX) * 10) / 10,
        y: Math.round((poi.y * safeScale + offsetY) * 10) / 10
      }
    ])
  );
}

function linkNodes(nodes) {
  const parent = new Map(nodes.map((node) => [node.id, node.id]));
  const find = (id) => {
    let current = id;
    while (parent.get(current) !== current) {
      parent.set(current, parent.get(parent.get(current)));
      current = parent.get(current);
    }
    return current;
  };
  const union = (a, b) => {
    const rootA = find(a);
    const rootB = find(b);
    if (rootA === rootB) return false;
    parent.set(rootB, rootA);
    return true;
  };
  const connect = (a, b) => {
    if (!a || !b || a.id === b.id) return;
    if (!a.links.includes(b.id)) a.links.push(b.id);
    if (!b.links.includes(a.id)) b.links.push(a.id);
  };
  const pairs = [];
  for (let i = 0; i < nodes.length; i += 1) {
    for (let j = i + 1; j < nodes.length; j += 1) {
      const a = nodes[i];
      const b = nodes[j];
      pairs.push({ a, b, distance: (a.x - b.x) ** 2 + (a.y - b.y) ** 2 });
    }
  }
  pairs.sort((left, right) => left.distance - right.distance);
  for (const pair of pairs) {
    if (union(pair.a.id, pair.b.id)) connect(pair.a, pair.b);
  }
  // 再补两条最近的近邻道路，让地图有多条可走路线。
  for (const node of nodes) {
    const nearest = nodes
      .filter((item) => item.id !== node.id && !node.links.includes(item.id))
      .map((item) => ({ item, distance: (item.x - node.x) ** 2 + (item.y - node.y) ** 2 }))
      .sort((left, right) => left.distance - right.distance)
      .slice(0, 2);
    for (const entry of nearest) connect(node, entry.item);
  }
}

/** 由世界地点生成一张可玩的地区舆图。 */
export function createWorldBirthMap(scene) {
  if (!scene?.world) return createInitialMap(scene?.id);
  const poi = resolveWorldPoi(scene.world);
  if (!poi) return createInitialMap(scene?.id);
  const pois = zones.get(zoneOf(poi));
  const positions = normalizePositions(pois);
  const startId = nodeIdOf(poi);
  const nodes = pois.map((item) => {
    const point = positions.get(item);
    return {
      id: nodeIdOf(item),
      name: item.name,
      type: mapTypeOf(item),
      desc: item.description || '',
      danger: dangerOf(item),
      status: 'normal',
      discovered: false,
      x: point.x,
      y: point.y,
      links: []
    };
  });
  linkNodes(nodes);
  ensureFerry({nodes});
  const startNode = nodes.find((node) => node.id === startId);
  const known = new Set([startId, ...((startNode?.links || []))]);
  for (const node of nodes) node.discovered = known.has(node.id);
  return {
    currentId: startId,
    zone: zoneOf(poi),
    worldStart: {
      mainRegion: poi.main_region || '',
      subRegion: poi.sub_region || ''
    },
    nodes
  };
}
