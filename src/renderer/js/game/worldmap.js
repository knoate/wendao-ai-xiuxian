import { WORLD_MAP_DATA } from './world-map-data.js';

export { WORLD_MAP_DATA };

export const WORLD_TERRAINS = WORLD_MAP_DATA.terrains || [];
export const WORLD_MAIN_REGIONS = WORLD_MAP_DATA.main_regions || [];
export const WORLD_SUB_REGIONS = WORLD_MAP_DATA.sub_regions || [];
export const WORLD_POIS = WORLD_MAP_DATA.points_of_interest || [];

export const MAIN_BY_NAME = new Map(WORLD_MAIN_REGIONS.map((region) => [region.name, region]));
export const SUB_BY_KEY = new Map(
  WORLD_SUB_REGIONS.map((region) => [`${region.main_region}::${region.name}`, region])
);

function range(points = []) {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const [x, y] of points) {
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
  }
  if (!Number.isFinite(minX)) return null;
  return { minX, minY, maxX, maxY, width: maxX - minX, height: maxY - minY };
}

export function bboxOfPoints(points) {
  return range(points);
}

export function centroidOf(points = []) {
  if (!points.length) return { x: 0, y: 0 };
  const total = points.reduce(
    (acc, [x, y]) => ({ x: acc.x + x, y: acc.y + y }),
    { x: 0, y: 0 }
  );
  return { x: total.x / points.length, y: total.y / points.length };
}

export function pointInPolygon(point, polygon = []) {
  if (!polygon.length) return false;
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i, i += 1) {
    const [xi, yi] = polygon[i];
    const [xj, yj] = polygon[j];
    const intersect =
      yi > point.y !== yj > point.y &&
      point.x < ((xj - xi) * (point.y - yi)) / (yj - yi || 1e-6) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

export function terrainOfRegion(region) {
  const center = centroidOf(region.points || []);
  for (const terrain of WORLD_TERRAINS) {
    if (pointInPolygon(center, terrain.points || [])) return terrain.name;
  }
  if (center.y < -200) return '灵界大陆';
  if (center.y < 700) return '空间乱流';
  return '人界大陆';
}

export const TERRAIN_GROUPS = WORLD_TERRAINS.map((terrain) => ({
  ...terrain,
  regions: WORLD_MAIN_REGIONS.filter((region) => terrainOfRegion(region) === terrain.name)
}));

export const MAIN_REGION_STATS = WORLD_MAIN_REGIONS.map((region) => {
  const subs = WORLD_SUB_REGIONS.filter((sub) => sub.main_region === region.name);
  const pois = WORLD_POIS.filter((poi) => poi.main_region === region.name);
  return { ...region, subCount: subs.length, poiCount: pois.length };
});

export function subRegionsOf(mainName) {
  const list = WORLD_SUB_REGIONS.filter((sub) => sub.main_region === mainName).map((sub) => ({
    ...sub,
    poiCount: WORLD_POIS.filter(
      (poi) => poi.main_region === mainName && poi.sub_region === sub.name
    ).length
  }));
  const extraNames = new Set(
    WORLD_POIS.filter(
      (poi) =>
        poi.main_region === mainName &&
        (!poi.sub_region || !SUB_BY_KEY.has(`${poi.main_region}::${poi.sub_region}`))
    ).map((poi) => poi.sub_region || '未划分地点')
  );
  for (const name of extraNames) {
    list.push({
      name,
      description: '',
      main_region: mainName,
      points: null,
      poiCount: WORLD_POIS.filter(
        (poi) => poi.main_region === mainName && (poi.sub_region || '未划分地点') === name
      ).length
    });
  }
  return list;
}

export function poisOfSub(mainName, subName) {
  return WORLD_POIS.filter(
    (poi) => poi.main_region === mainName && (poi.sub_region || '未划分地点') === subName
  );
}

export function poisOfMain(mainName) {
  return WORLD_POIS.filter((poi) => poi.main_region === mainName);
}

export function subBBox(mainName, subName) {
  const sub = SUB_BY_KEY.get(`${mainName}::${subName}`);
  const pois = poisOfSub(mainName, subName);
  const points = [];
  if (sub?.points) points.push(...sub.points);
  for (const poi of pois) points.push([poi.x, poi.y]);
  return range(points);
}

export function mainBBox(mainName) {
  const region = MAIN_BY_NAME.get(mainName);
  const points = [];
  if (region?.points) points.push(...region.points);
  for (const sub of WORLD_SUB_REGIONS.filter((item) => item.main_region === mainName)) {
    if (sub.points) points.push(...sub.points);
  }
  for (const poi of poisOfMain(mainName)) points.push([poi.x, poi.y]);
  return range(points);
}

export function poiType(poi) {
  const name = String(poi?.name || '');
  const text = `${name}${poi?.description || ''}`;
  if (/宗$|门$|派$|谷$|堡$|坞$|阁$|殿$|宫$|观$/.test(name)) return '宗门';
  if (/城$|镇$|村$|京$|关$|州$|府$/.test(name)) return '城镇';
  if (/禁地|秘境|洞府|遗迹|古墓|遗址/.test(text)) return '秘境';
  if (/海$|岛$|洋$|湾$|滩$|渊$/.test(name)) return '海域';
  if (/山$|岭$|峰$|林$|原$|漠$|泽$|湖$/.test(name)) return '山川';
  return '地点';
}
