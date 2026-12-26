import { routePanel, mapControls } from './journey.js';
import { zoneOf, worldStartOfPoi } from '../game/worldstart.js';
import { el, clear } from '../util/dom.js';
import {
  MAIN_BY_NAME,
  SUB_BY_KEY,
  WORLD_MAIN_REGIONS,
  WORLD_MAP_DATA,
  WORLD_POIS,
  WORLD_SUB_REGIONS,
  bboxOfPoints,
  centroidOf,
  mainBBox,
  poiType,
  poisOfMain,
  poisOfSub,
  subBBox,
  subRegionsOf,
  terrainOfRegion,
  TERRAIN_GROUPS
} from '../game/worldmap.js';
import { openModal, forceClose } from './modal.js';

const FOCUS_ALIASES = {
  彩霞山外围: '彩霞山',
  青牛镇坊市: '青牛镇'
};

const SVG_NS = 'http://www.w3.org/2000/svg';

function svgEl(tag, attrs = {}) {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (value === undefined || value === null) continue;
    node.setAttribute(key, String(value));
  }
  return node;
}

function pointsText(points = []) {
  return points.map(([x, y]) => `${x},${y}`).join(' ');
}

function unionBox(boxes) {
  const valid = boxes.filter(Boolean);
  if (!valid.length) return null;
  const minX = Math.min(...valid.map((box) => box.minX));
  const minY = Math.min(...valid.map((box) => box.minY));
  const maxX = Math.max(...valid.map((box) => box.maxX));
  const maxY = Math.max(...valid.map((box) => box.maxY));
  return { minX, minY, maxX, maxY, width: maxX - minX, height: maxY - minY };
}

function viewBoxOf(box, padRatio = 0.06) {
  if (!box) return `0 0 ${WORLD_MAP_DATA.width} ${WORLD_MAP_DATA.height}`;
  const pad = Math.max(40, Math.max(box.width, box.height) * padRatio);
  return `${box.minX - pad} ${box.minY - pad} ${box.width + pad * 2} ${box.height + pad * 2}`;
}

function labelSize(box, divisor = 30) {
  return Math.max(4, Math.round((box?.height || 1000) / divisor));
}

function overlaps(a, b) {
  return !(a.right < b.left || a.left > b.right || a.bottom < b.top || a.top > b.bottom);
}

function placeLabel(x, y, width, height, candidates, placed) {
  for (const candidate of candidates) {
    const left =
      candidate.anchor === 'start'
        ? candidate.x
        : candidate.anchor === 'end'
          ? candidate.x - width
          : candidate.x - width / 2;
    const rect = {
      left,
      right: left + width,
      top: candidate.y - height / 2,
      bottom: candidate.y + height / 2
    };
    if (!placed.some((item) => overlaps(rect, item))) {
      placed.push(rect);
      return candidate;
    }
  }
  const fallback = candidates[0];
  placed.push({
    left: fallback.x - width / 2,
    right: fallback.x + width / 2,
    top: fallback.y - height / 2,
    bottom: fallback.y + height / 2
  });
  return fallback;
}

export function openWorldMap({
  state,
  mode = 'view',
  focusName = '',
  focusPoi = null,
  onPick,
  onTravel,
  onCancel
} = {}) {
  const isBirth = mode === 'birth';
  const localNames = new Set((state?.map?.nodes || []).map((node) => node.name));
  let level = isBirth ? 'sub' : 'world';
  let terrainName = '人界大陆';
  let mainName = isBirth ? '天南' : '';
  let subName = isBirth ? '越国' : '';
  let poiName = '';

  let focus = null;
  if (focusPoi) {
    focus =
      (Number.isInteger(focusPoi.index) ? WORLD_POIS[focusPoi.index] : null) ||
      WORLD_POIS.find((poi) => poi.name === focusPoi.name) ||
      null;
  }
  if (!focus && focusName) {
    const target = FOCUS_ALIASES[focusName] || focusName;
    focus = WORLD_POIS.find((poi) => poi.name === target) || null;
  }
  if (focus) {
    mainName = focus.main_region || '';
    const region = MAIN_BY_NAME.get(mainName);
    if (region) terrainName = terrainOfRegion(region);
    const hasSub = Boolean(focus.sub_region && SUB_BY_KEY.has(`${mainName}::${focus.sub_region}`));
    subName = hasSub ? focus.sub_region : '';
    level = hasSub ? 'sub' : 'main';
    poiName = focus.name;
  } else if (isBirth) {
    const region = MAIN_BY_NAME.get(mainName);
    if (region) terrainName = terrainOfRegion(region);
    if (!SUB_BY_KEY.has(`${mainName}::${subName}`)) level = 'main';
  }

  const locate = poi => {
    if (!poi) return goWorld();
    goToRegion(poi);
    poiName=poi.name;
    render();
  };
  function goToRegion(poi) {
    mainName=poi.main_region || '';
    subName=poi.sub_region || '';
    const region=MAIN_BY_NAME.get(mainName);
    if (region) terrainName=terrainOfRegion(region);
    level=subName && SUB_BY_KEY.has(mainName+'::'+subName)?'sub':'main';
  }
  const currentPoi = () => {
    if (!poiName) return null;
    const pool = level === 'sub' ? poisOfSub(mainName, subName) : poisOfMain(mainName);
    return pool.find((poi) => poi.name === poiName) || null;
  };

  const goWorld = () => {
    level = 'world';
    mainName = '';
    subName = '';
    poiName = '';
    render();
  };

  const goTerrain = (name) => {
    terrainName = name;
    goWorld();
  };

  const goMain = (name) => {
    level = 'main';
    mainName = name;
    const region = MAIN_BY_NAME.get(name);
    if (region) terrainName = terrainOfRegion(region);
    subName = '';
    poiName = '';
    render();
  };

  const goSub = (name) => {
    level = 'sub';
    subName = name;
    poiName = '';
    render();
  };

  const pickPoi = (poi, { drill = false } = {}) => {
    if (drill && poi.sub_region && level === 'main') {
      level = 'sub';
      subName = poi.sub_region;
    }
    poiName = poi.name;
    render();
  };

  const renderRootCanvas = () => {
    const terrain =
      WORLD_MAP_DATA.terrains.find((item) => item.name === terrainName) ||
      WORLD_MAP_DATA.terrains[WORLD_MAP_DATA.terrains.length - 1];
    terrainName = terrain.name;
    const group = TERRAIN_GROUPS.find((item) => item.name === terrain.name);
    const regions = group?.regions || [];
    const box = unionBox([
      bboxOfPoints(terrain.points || []),
      ...regions.map((region) => bboxOfPoints(region.points || []))
    ]);
    const viewBox = viewBoxOf(box, 0.04);
    const svg = svgEl('svg', { viewBox, preserveAspectRatio: 'xMidYMid meet' });
    svg.append(svgEl('rect', { x: box.minX, y: box.minY, width: box.width, height: box.height, class: 'worldmap-sea' }));
    svg.append(
      svgEl('polygon', {
        points: pointsText(terrain.points),
        fill: terrain.color,
        class: 'worldmap-terrain'
      })
    );
    const size = labelSize(box, 26);
    for (const region of regions) {
      const polygon = svgEl('polygon', {
        points: pointsText(region.points),
        fill: region.color || 'rgba(201,169,106,.18)',
        class: 'worldmap-poly'
      });
      const title = svgEl('title');
      title.textContent = `${region.name}：${region.description || ''}`;
      polygon.append(title);
      polygon.addEventListener('click', () => goMain(region.name));
      svg.append(polygon);
      const center = centroidOf(region.points || []);
      const label = svgEl('text', {
        x: center.x,
        y: center.y,
        'font-size': size,
        class: 'worldmap-label',
        'text-anchor': 'middle'
      });
      label.textContent = region.name;
      svg.append(label);
    }
    return svg;
  };

  const renderMainCanvas = () => {
    const box = mainBBox(mainName);
    const viewBox = viewBoxOf(box, 0.08);
    const svg = svgEl('svg', { viewBox, preserveAspectRatio: 'xMidYMid meet' });
    if (box) {
      svg.append(
        svgEl('rect', {
          x: box.minX,
          y: box.minY,
          width: box.width,
          height: box.height,
          class: 'worldmap-sea'
        })
      );
    }
    const region = MAIN_BY_NAME.get(mainName);
    if (region?.points) {
      svg.append(
        svgEl('polygon', {
          points: pointsText(region.points),
          fill: region.color || 'rgba(201,169,106,.12)',
          class: 'worldmap-poly worldmap-region-base'
        })
      );
    }

    const subs = subRegionsOf(mainName);
    const pois = poisOfMain(mainName);
    const poiRadius = Math.max(8, Math.round((box?.width || 1000) / 150));
    const size = labelSize(box, 28);

    for (const sub of subs) {
      if (sub.points) {
        const polygon = svgEl('polygon', {
          points: pointsText(sub.points),
          fill: sub.color || 'rgba(121,184,161,.2)',
          class: `worldmap-poly ${subName === sub.name ? 'active' : ''}`
        });
        polygon.addEventListener('click', () => goSub(sub.name));
        svg.append(polygon);
      }
      const center = sub.points
        ? centroidOf(sub.points)
        : centroidOf(
            pois
              .filter((poi) => (poi.sub_region || '未划分地点') === sub.name)
              .map((poi) => [poi.x, poi.y])
          );
      const label = svgEl('text', {
        x: center.x,
        y: center.y,
        'font-size': size,
        class: 'worldmap-label',
        'text-anchor': 'middle'
      });
      label.textContent = sub.name;
      svg.append(label);
    }

    for (const poi of pois) {
      const active = poi.name === poiName;
      const dot = svgEl('circle', {
        cx: poi.x,
        cy: poi.y,
        r: active ? poiRadius * 1.5 : poiRadius,
        class: `worldmap-poi ${active ? 'active' : ''}`,
        'data-name': poi.name
      });
      const title = svgEl('title');
      title.textContent = `${poi.name}：${poi.description || ''}`;
      dot.append(title);
      dot.addEventListener('click', (event) => {
        event.stopPropagation();
        pickPoi(poi, { drill: true });
      });
      svg.append(dot);
      if (active) {
        const label = svgEl('text', {
          x: poi.x,
          y: poi.y - poiRadius * 2.2,
          'font-size': size,
          class: 'worldmap-label',
          'text-anchor': 'middle'
        });
        label.textContent = poi.name;
        svg.append(label);
      }
    }
    return svg;
  };

  const renderSubCanvas = () => {
    const box = subBBox(mainName, subName);
    const viewBox = viewBoxOf(box, 0.12);
    const svg = svgEl('svg', { viewBox, preserveAspectRatio: 'xMidYMid meet' });
    if (box) {
      svg.append(
        svgEl('rect', {
          x: box.minX,
          y: box.minY,
          width: box.width,
          height: box.height,
          class: 'worldmap-sea'
        })
      );
    }
    const sub = WORLD_SUB_REGIONS.find(
      (item) => item.main_region === mainName && item.name === subName
    );
    if (sub?.points) {
      svg.append(
        svgEl('polygon', {
          points: pointsText(sub.points),
          fill: sub.color || 'rgba(121,184,161,.18)',
          class: 'worldmap-poly worldmap-region-base'
        })
      );
    }
    const pois = poisOfSub(mainName, subName);
    const radius = Math.max(6, Math.round((box?.width || 800) / 70));
    const size = labelSize(box, 28);
    const placed = [];
    pois.forEach((poi) => {
      const active = poi.name === poiName;
      const dot = svgEl('circle', {
        cx: poi.x,
        cy: poi.y,
        r: active ? radius * 1.5 : radius,
        class: `worldmap-poi ${active ? 'active' : ''}`,
        'data-name': poi.name
      });
      const title = svgEl('title');
      title.textContent = `${poi.name}：${poi.description || ''}`;
      dot.append(title);
      dot.addEventListener('click', () => pickPoi(poi));
      svg.append(dot);
      const width = Math.max(size, poi.name.length * size);
      const height = size * 1.25;
      const candidates = [
        { x: poi.x, y: poi.y - radius - height * 0.7, anchor: 'middle' },
        { x: poi.x, y: poi.y + radius + height * 0.8, anchor: 'middle' },
        { x: poi.x + radius + size * 0.4, y: poi.y, anchor: 'start' },
        { x: poi.x - radius - size * 0.4, y: poi.y, anchor: 'end' }
      ];
      const spot = placeLabel(poi.x, poi.y, width, height, candidates, placed);
      const label = svgEl('text', {
        x: spot.x,
        y: spot.y,
        'font-size': size,
        class: 'worldmap-label',
        'text-anchor': spot.anchor
      });
      label.textContent = poi.name;
      svg.append(label);
    });
    return svg;
  };

  const renderBreadcrumb = () => {
    const wrap = el('div', { class: 'worldmap-breadcrumb' });
    wrap.append(
      el(
        'button',
        {
          class: `worldmap-crumb ${level === 'world' ? 'active' : ''}`,
          onclick: goWorld
        },
        '世界'
      )
    );
    wrap.append(el('span', { class: 'worldmap-crumb-sep' }, '/'));
    wrap.append(
      el(
        'button',
        {
          class: `worldmap-crumb ${level === 'world' ? 'active' : ''}`,
          onclick: () => goTerrain(terrainName)
        },
        terrainName
      )
    );
    if (mainName) {
      wrap.append(el('span', { class: 'worldmap-crumb-sep' }, '/'));
      wrap.append(
        el(
          'button',
          {
            class: `worldmap-crumb ${level === 'main' ? 'active' : ''}`,
            onclick: () => goMain(mainName)
          },
          mainName
        )
      );
    }
    if (subName) {
      wrap.append(el('span', { class: 'worldmap-crumb-sep' }, '/'));
      wrap.append(
        el(
          'button',
          {
            class: `worldmap-crumb ${level === 'sub' ? 'active' : ''}`,
            onclick: () => goSub(subName)
          },
          subName
        )
      );
    }
    return wrap;
  };

  const renderDetail = (poi) => {
    if (!poi) return null;
    return el(
      'div',
      { class: 'worldmap-detail' },
      el(
        'div',
        { class: 'worldmap-detail-head' },
        el('b', {}, poi.name),
        el('span', { class: 'tag mini' }, poiType(poi)),
        localNames.has(poi.name) ? el('span', { class: 'tag mini worldmap-local' }, '本地舆图') : null
      ),
      el(
        'div',
        { class: 'worldmap-detail-meta' },
        `${poi.main_region || '未知区域'} · ${poi.sub_region || '未划分地点'}`
      ),
      el('p', { class: 'worldmap-detail-desc' }, poi.description || '此地尚无更多记载。')
    );
  };

  const renderSide = () => {
    const side = el('div', { class: 'worldmap-side' });
    if (isBirth) {
      side.append(
        el(
          'p',
          { class: 'field-hint worldmap-birth-hint' },
          '点击地图上的地点圆点或下方列表，选定后即可从该地开局。'
        )
      );
    }
    if (level === 'world') {
      side.append(
        el('h4', { class: 'worldmap-title' }, '世界层级'),
        el(
          'div',
          { class: 'worldmap-stats' },
          el('span', {}, `${WORLD_MAIN_REGIONS.length} 区域`),
          el('span', {}, `${WORLD_SUB_REGIONS.length} 国家/州`),
          el('span', {}, `${WORLD_POIS.length} 地点`)
        )
      );
      const tabs = el('div', { class: 'worldmap-terrain-tabs' });
      for (const group of TERRAIN_GROUPS) {
        tabs.append(
          el(
            'button',
            {
              class: `worldmap-terrain-tab ${group.name === terrainName ? 'active' : ''}`,
              onclick: () => goTerrain(group.name)
            },
            group.name,
            el('span', {}, `${group.regions.length}`)
          )
        );
      }
      side.append(tabs);
      const group = TERRAIN_GROUPS.find((item) => item.name === terrainName);
      if (group?.regions.length) {
        side.append(el('div', { class: 'worldmap-subhead' }, '区域'));
        for (const region of group.regions) {
          side.append(
            el(
              'button',
              { class: 'worldmap-item', onclick: () => goMain(region.name) },
              el('span', {}, region.name),
              el(
                'span',
                { class: 'worldmap-count' },
                `${WORLD_POIS.filter((poi) => poi.main_region === region.name).length} 地点`
              )
            )
          );
        }
      } else {
        side.append(el('div', { class: 'field-hint' }, '此界暂无已收录区域。'));
      }
      return side;
    }

    if (level === 'main') {
      const region = MAIN_BY_NAME.get(mainName);
      const subs = subRegionsOf(mainName);
      const pois = poisOfMain(mainName);
      side.append(
        el('h4', { class: 'worldmap-title' }, mainName),
        el('p', { class: 'worldmap-desc' }, region?.description || ''),
        el(
          'div',
          { class: 'worldmap-stats' },
          el('span', {}, `${subs.length} 国家/州`),
          el('span', {}, `${pois.length} 地点`),
          el('span', {}, terrainOfRegion(region || {}))
        )
      );
      const detail = renderDetail(currentPoi());
      if (detail) side.append(detail);
      if (subs.length) {
        side.append(el('div', { class: 'worldmap-subhead' }, '国家 / 州'));
        for (const sub of subs) {
          side.append(
            el(
              'button',
              { class: 'worldmap-item', onclick: () => goSub(sub.name) },
              el('span', {}, sub.name),
              el('span', { class: 'worldmap-count' }, `${sub.poiCount} 地点`)
            )
          );
        }
      }
      if (!subs.length) {
        side.append(el('div', { class: 'worldmap-subhead' }, '地点'));
        for (const poi of pois) {
          side.append(
            el(
              'button',
              {
                class: `worldmap-item ${poi.name === poiName ? 'active' : ''}`,
                onclick: () => pickPoi(poi)
              },
              el('span', {}, poi.name),
              el('span', { class: 'worldmap-count' }, poiType(poi))
            )
          );
        }
      }
      return side;
    }

    const sub = WORLD_SUB_REGIONS.find(
      (item) => item.main_region === mainName && item.name === subName
    );
    const pois = poisOfSub(mainName, subName);
    side.append(
      el('h4', { class: 'worldmap-title' }, subName),
      el('p', { class: 'worldmap-desc' }, sub?.description || ''),
      el(
        'div',
        { class: 'worldmap-stats' },
        el('span', {}, `${pois.length} 地点`),
        el('span', {}, mainName)
      )
    );
    const detail = renderDetail(currentPoi());
    if (detail) side.append(detail);
    side.append(el('div', { class: 'worldmap-subhead' }, '地点'));
    for (const poi of pois) {
      side.append(
        el(
          'button',
          {
            class: `worldmap-item ${poi.name === poiName ? 'active' : ''}`,
            onclick: () => pickPoi(poi)
          },
          el('span', {}, poi.name),
          el('span', { class: 'worldmap-count' }, poiType(poi))
        )
      );
    }
    return side;
  };

  const render = () => {
    const canvas = el('div', { class: 'worldmap-canvas' });
    if (level === 'world') canvas.append(renderRootCanvas());
    else if (level === 'main') canvas.append(renderMainCanvas());
    else canvas.append(renderSubCanvas());

    const selected = currentPoi();
    const body = el(
      'div',
      { class: 'worldmap-wrap' },
      mapControls(canvas,WORLD_POIS.map(p=>({name:p.name,label:zoneOf(p)+' · '+p.name,poi:p})),
        row=>locate(row.poi),()=>locate(focus)),
      renderBreadcrumb(),
      el('div', { class: 'worldmap-layout' }, canvas, renderSide()),
      !isBirth && selected ? routePanel(state,worldStartOfPoi(selected),onTravel) : null
    );
    const footer = el(
      'div',
      { class: 'modal-actions' },
      level !== 'world'
        ? el(
            'button',
            {
              class: 'ghost',
              onclick: () => {
                if (level === 'sub') goMain(mainName);
                else goWorld();
              }
            },
            '返回上一层'
          )
        : null,
      isBirth
        ? el(
            'button',
            {
              class: 'primary',
              disabled: !selected,
              onclick: () => {
                if (!selected) return;
                onPick?.({
                  index: WORLD_POIS.indexOf(selected),
                  name: selected.name,
                  mainRegion: selected.main_region || '',
                  subRegion: selected.sub_region || ''
                });
              }
            },
            selected ? `出生在${selected.name}` : '选定出生点'
          )
        : null,
      el(
        'button',
        {
          class: 'ghost',
          onclick: () => {
            if (isBirth) onCancel?.();
            else forceClose();
          }
        },
        isBirth ? '取消' : '关闭'
      )
    );

    openModal({
      title: isBirth ? '在世界地图上选择出生点' : '世界地图',
      body,
      footer,
      width: '980px',
      onClose: isBirth ? () => onCancel?.() : null
    });
  };

  render();
}
