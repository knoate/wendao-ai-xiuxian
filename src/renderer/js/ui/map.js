import { pending, questDestination, questNode } from '../game/quest-progress.js';
import { bulletin } from '../game/regional-events.js';
import { siteInfo, fieldOptions } from '../game/exploration.js';
import { roadRoute } from '../game/journey.js';
import { weatherOf } from '../game/weather.js';
import { el, clear } from '../util/dom.js';
import {
  MAP_TYPES,
  currentMapNode,
  currentMapPlace,
  dangerLabel,
  findMapNode,
  findMapPlace,
  layoutMapNodes,
  mapPlaceTypeLabel,
  mapStatusLabel,
  mapTypeLabel,
  travelTargets
} from '../game/map.js';
import { routePanel, mapControls } from './journey.js';
import { mapZone } from '../game/journey.js';
import { openModal, forceClose, toast } from './modal.js';

const SVG_NS = 'http://www.w3.org/2000/svg';

function svgEl(tag, attrs = {}) {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, String(value));
  return node;
}

function npcsAtNode(npcs, node) {
  const name = String(node?.name || '').trim();
  if (!name) return [];
  return (npcs || []).filter((npc) => {
    const where = String(npc?.location || '').trim();
    return Boolean(where) && (where.includes(name) || name.includes(where));
  });
}

function missionMarkers(state){
  const names=new Set(state.quests?.filter(pending).map(q=>questDestination(state,q)).filter(Boolean));
  return new Set([...names].map(name=>questNode(state,name)?.id).filter(Boolean));
}

function buildCanvas(map, { markers, route = [], selectedId, onSelect, compact = false, turn = null, npcs = [] } = {}) {
  const wrapper = el('div', { class: `map-canvas ${compact ? 'compact' : ''}` });
  const svg = svgEl('svg', {
    viewBox: '0 0 100 100',
    preserveAspectRatio: 'none',
    class: 'map-links'
  });

  const visible = map.nodes.filter((node) => node.discovered !== false);
  const visibleIds = new Set(visible.map((node) => node.id));
  const layout = layoutMapNodes(visible, map.currentId, selectedId, compact ? 16.5 : 12.5);
  const posOf = (node) =>
    layout.get(node?.id) || { x: Number(node?.x) || 50, y: Number(node?.y) || 50 };
  const drawn = new Set();
  const pathway = new Set(route.slice(1).map((n,i)=>[route[i].id,n.id].sort().join('|')));

  for (const node of visible) {
    for (const linkId of node.links || []) {
      if (!visibleIds.has(linkId)) continue;
      const key = [node.id, linkId].sort().join('|');
      if (drawn.has(key)) continue;
      drawn.add(key);
      const target = findMapNode(map, linkId);
      if (!target) continue;
      const from = posOf(node);
      const to = posOf(target);
      svg.append(
        svgEl('line', {
          x1: from.x,
          y1: from.y,
          x2: to.x,
          y2: to.y,
          class: pathway.has(key) ? 'map-link planned' : 'map-link'
        })
      );
    }
  }
  wrapper.append(svg);

  for (const node of visible) {
    const recent =
      turn !== null && Number.isFinite(node.changedTurn) && turn - node.changedTurn <= 1;
    const locals = npcsAtNode(npcs, node);
    const classes = [
      'map-node',
      `type-${node.type}`,
      `status-${node.status}`,
      node.id === map.currentId ? 'current' : '',
      node.id === selectedId ? 'selected' : '',
      recent ? 'recent' : ''
    ]
      .filter(Boolean)
      .join(' ');
    const pos = posOf(node);
    wrapper.append(
      el(
        'button',
        {
          class: classes,
          style: `left:${pos.x}%;top:${pos.y}%`,
          title: `${node.name}：${node.desc || ''}`,
          onclick: () => onSelect?.(node)
        },
        el('span', { class: 'map-dot' }),
        el('span', { class: 'map-node-name' }, (markers?.has(node.id)?'◇ 任务 · ':'')+(map.treasureId===node.id?'◆ 藏 · ':'')+node.name),
        locals.length
          ? el(
              'span',
              {
                class: 'map-node-npcs',
                title: locals.map((npc) => `${npc.name}${npc.companion ? '（同行）' : ''}`).join('、')
              },
              locals
                .slice(0, 3)
                .map((npc) => npc.name.slice(0, 1))
                .join('')
            )
          : null
      )
    );
  }
  return wrapper;
}

function buildPlaceCanvas(
  node,
  { selectedPlaceId = null, currentPlaceId = null, onSelectPlace } = {}
) {
  const wrapper = el('div', { class: 'map-canvas map-place-canvas' });
  const svg = svgEl('svg', {
    viewBox: '0 0 100 100',
    preserveAspectRatio: 'none',
    class: 'map-links'
  });
  const places = (node.places || []).filter((place) => place.discovered !== false);
  const points = places.map((place, index) => {
    const angle = -Math.PI / 2 + (Math.PI * 2 * index) / Math.max(1, places.length);
    return {
      place,
      x: 50 + Math.cos(angle) * 33,
      y: 50 + Math.sin(angle) * 30
    };
  });
  for (const point of points) {
    svg.append(
      svgEl('line', { x1: 50, y1: 50, x2: point.x, y2: point.y, class: 'map-link' })
    );
  }
  wrapper.append(svg);
  wrapper.append(
    el(
      'div',
      { class: 'map-center-node' },
      el('span', { class: 'map-center-dot' }),
      el('span', { class: 'map-center-name' }, node.name)
    )
  );
  for (const { place, x, y } of points) {
    const classes = [
      'map-node',
      'place-node',
      `ptype-${place.type}`,
      place.id === currentPlaceId ? 'current' : '',
      place.id === selectedPlaceId ? 'selected' : ''
    ]
      .filter(Boolean)
      .join(' ');
    wrapper.append(
      el(
        'button',
        {
          class: classes,
          style: `left:${x}%;top:${y}%`,
          title: `${place.name}：${place.desc || ''}`,
          onclick: () => onSelectPlace?.(place)
        },
        el('span', { class: 'map-dot' }),
        el('span', { class: 'map-node-name' }, place.name)
      )
    );
  }
  return wrapper;
}

function detailPanel(state, selected, ctx) {
  const {
    onTravel,
    onSelect,
    onOpenMarket,
    onEnterPlace,
    onLeavePlace,
    onSelectPlace,
    selectedPlaceId,
    insideNodeId,
    onOpenInside
  } = ctx;
  const map = state.map;
  const current = currentMapNode(map);
  const herePlace = currentMapPlace(map);
  const selectedPlace =
    selected && selectedPlaceId && (selected.id === current?.id || selected.id === insideNodeId)
      ? findMapPlace(selected, selectedPlaceId)
      : null;
  const targets = travelTargets(map);
  const locals = npcsAtNode(state.npcs, selected);


  const body = el('div', { class: 'map-detail' });
  if (!selected) {
    body.append(el('div', { class: 'empty-hint' }, '选择一处地点查看详情。'));
    return body;
  }

  const field = () => {
    const local=selected.id===current?.id;
    const options=local && ctx.onExplore ? fieldOptions(state) : [];
    const work=a=>['ally','ward','post'].includes(a.id);
    const controls=items=>el('div',{class:'field-actions'},...items.map(a=>
      el('button',{class:'ghost',disabled:a.disabled,dataset:{field:a.id},onclick:()=>ctx.onExplore(a.id)},a.label)));
    const fog=(selected.links || []).filter(id=>findMapNode(map,id)?.discovered===false).length;
    return el('section',{class:'field-guide'},
      el('b',{},'山川志 · '+(selected.exploration?.scanned?'已探查':'尚未探查')+(fog?' · 迷雾 '+fog+' 处':'')),
      el('p',{class:'map-desc'},siteInfo(state,selected)),
      ...(state.quests||[]).filter(q=>pending(q) && questNode(state,questDestination(state,q))?.id===selected.id)
        .map(q=>el('p',{class:'map-desc'},'◇ '+q.title+(q.status==='ready'?' · 待交付':''))),
      map.treasureId && selected.id!==map.treasureId && findMapNode(map,map.treasureId)
        ? el('button',{class:'ghost',onclick:()=>ctx.onSelect(findMapNode(map,map.treasureId))},'查看藏宝路线') : null,
      options.length ? controls(options.filter(a=>!work(a))) : null,
      options.some(work) ? el('details',{class:'region-news local-works'},
        el('summary',{},'地方营建 · '+(map.merit || 0)+' 功绩'),
        el('p',{class:'map-desc'},'除妖得 1 功绩，解药荒或平兽潮得 2 功绩。可在宗门约定协守，每旬可换一次。协守声望随功绩增长，达到 10 后每项少付 4 灵石。'),
        el('p',{class:'map-desc'},'巡道阵降低此地两级危险。灵驿让从此地出发的旅途少耗 4 精力，至少消耗 1 点。'),
        controls(options.filter(work))) : null
    );
  };
  if (selectedPlace) {
    const isCurrentPlace = herePlace?.id === selectedPlace.id && selected.id === current?.id;
    const atNode = selected.id === current?.id;
    const siblings = (selected.places || []).filter((place) => place.discovered !== false);
    body.append(
      el('div', { class: 'map-breadcrumb' }, `${selected.name} / ${selectedPlace.name}`),
      el('h3', { class: 'map-detail-name' }, selectedPlace.name),
      el(
        'div',
        { class: 'map-tags' },
        el('span', { class: 'tag' }, mapPlaceTypeLabel(selectedPlace.type)),
        el('span', { class: 'tag' }, '内部地点'),
        isCurrentPlace ? el('span', { class: 'tag status-normal' }, '当前所在') : null
      ),
      el('p', { class: 'map-desc' }, selectedPlace.desc || '此处尚无更多记载。'),
      isCurrentPlace ? field() : null,
      el(
        'div',
        { class: 'map-info' },
        el('div', { class: 'info-row' }, el('span', {}, '所在'), el('b', {}, selected.name)),
        el(
          'div',
          { class: 'info-row' },
          el('span', {}, '状态'),
          el('b', {}, isCurrentPlace ? '你正在此处' : '可进入')
        )
      ),
      el(
        'button',
        {
          class: 'primary map-travel-btn',
          disabled: isCurrentPlace || !atNode,
          onclick: () => {
            if (isCurrentPlace || !atNode) return;
            const result = onEnterPlace?.(selected, selectedPlace);
            if (result?.ok) {
              toast(result.message || `你走进${selectedPlace.name}。`, 'success');
              onSelectPlace?.(selected, selectedPlace);
            } else if (result?.message) {
              toast(result.message, 'warn');
            }
          }
        },
        isCurrentPlace
          ? '你正在此处'
          : atNode
            ? `进入${selectedPlace.name}`
            : `需先前往${selected.name}`
      ),
      el(
        'button',
        {
          class: 'ghost map-place-back',
          onclick: () => {
            if (isCurrentPlace) {
              const result = onLeavePlace?.();
              if (result?.ok) {
                toast(result.message || `你回到${selected.name}。`, 'success');
                onSelectPlace?.(selected, null);
              } else if (result?.message) {
                toast(result.message, 'warn');
              }
              return;
            }
            onSelectPlace?.(selected, null);
          }
        },
        isCurrentPlace ? `离开并返回${selected.name}` : `返回${selected.name}`
      ),
      siblings.length > 1
        ? el('h4', { class: 'map-subtitle' }, '其他内部地点')
        : null,
      siblings.length > 1
        ? el(
            'div',
            { class: 'tag-list map-place-list' },
            ...siblings
              .filter((place) => place.id !== selectedPlace.id)
              .map((place) =>
                el(
                  'button',
                  { class: 'tag', onclick: () => onSelectPlace?.(selected, place) },
                  `${place.name} · ${mapPlaceTypeLabel(place.type)}`
                )
              )
          )
        : null
    );
    return body;
  }

  const places = (selected.places || []).filter((place) => place.discovered !== false);
  body.append(
    el('h3', { class: 'map-detail-name' }, selected.name),
    el(
      'div',
      { class: 'map-tags' },
      el('span', { class: 'tag' }, mapTypeLabel(selected.type)),
      el('span', { class: `tag status-${selected.status}` }, mapStatusLabel(selected.status)),
      el('span', { class: 'tag danger' }, `凶险 · ${dangerLabel(selected.danger)}`)
    ),
    el('p', { class: 'map-desc' }, selected.desc || '此地尚无更多记载。'),
    el(
      'div',
      { class: 'map-info' },
      el('div', { class: 'info-row' }, el('span', {}, '所在'), el('b', {}, selected.id === current?.id ? '当前所在' : '异地')),
      el(
        'div',
        { class: 'info-row' },
        el('span', {}, '人物'),
        el(
          'b',
          {},
          locals.length
            ? locals.map((npc) => `${npc.name}${npc.companion ? '（同行）' : ''}`).join('、')
            : '暂未遇见'
        )
      ),
      Number.isFinite(selected.changedTurn)
        ? el(
            'div',
            { class: 'info-row' },
            el('span', {}, '近况'),
            el('b', {}, `第 ${selected.changedTurn + 1} 回合有变`)
          )
        : null,
      el(
        'div',
        { class: 'info-row' },
        el('span', {}, '相邻'),
        el(
          'b',
          {},
          (selected.links || [])
            .map((id) => findMapNode(map, id))
            .filter((node) => node && node.discovered !== false)
            .map((node) => node.name)
            .join('、') || '未知'
        )
      )
    ),
    selected.id === current?.id
      ? el('div',{class:'map-hint'},herePlace ? '当前所在 · '+herePlace.name : '你正在此处')
      : routePanel(state,selected,onTravel),
    field(),
    selected.type === 'market' && selected.id === current?.id
      ? el(
          'button',
          {
            class: 'primary map-market-btn',
            onclick: () => {
              forceClose();
              onOpenMarket?.();
            }
          },
          '进入坊市'
        )
      : '',
    places.length && selected.id !== insideNodeId
      ? el(
          'button',
          { class: 'ghost map-inside-btn', onclick: () => onOpenInside?.(selected) },
          `进入内部舆图（${places.length} 处）`
        )
      : null,
    places.length
      ? el('h4', { class: 'map-subtitle' }, '内部地点')
      : null,
    places.length
      ? el(
          'div',
          { class: 'tag-list map-place-list' },
          ...places.map((place) =>
            el(
              'button',
              {
                class: `tag ${
                  herePlace?.id === place.id && selected.id === current?.id ? 'active' : ''
                }`,
                onclick: () => onSelectPlace?.(selected, place)
              },
              `${place.name} · ${mapPlaceTypeLabel(place.type)}`
            )
          )
        )
      : null,
    el('h4', { class: 'map-subtitle' }, '由此可往'),
    el(
      'div',
      { class: 'map-target-list' },
      targets.length
        ? el(
            'div',
            { class: 'tag-list' },
            ...targets.map((node) =>
              el(
                'button',
                {
                  class: `tag ${node.id === selected.id ? 'active' : ''}`,
                  onclick: () => onSelect?.(node)
                },
                `${node.name}${node.status !== 'normal' ? ` · ${mapStatusLabel(node.status)}` : ''}`
              )
            )
          )
        : el('p', { class: 'muted' }, '附近暂无可去之处。')
    )
  );

  return body;
}

export function openMap({
  state,
  selectedId,
  selectedPlaceId = null,
  insideNodeId = null,
  onWorld,
  onTravel,
  onOpenMarket,
  onEnterPlace,
  onLeavePlace, onExplore
} = {}) {
  if (!state?.map) return;
  const map = state.map;
  const selected = findMapNode(map, selectedId) || currentMapNode(map) || map.nodes[0];
  const current = currentMapNode(map);
  const herePlace = currentMapPlace(map);
  const insideNode = insideNodeId ? findMapNode(map, insideNodeId) : null;
  const inside =
    insideNode && (insideNode.places || []).some((place) => place.discovered !== false)
      ? insideNode
      : null;
  const insidePlace =
    inside && selectedPlaceId
      ? (inside.places || []).find(
          (place) => place.id === selectedPlaceId || place.name === selectedPlaceId
        ) || null
      : null;
  const reopen = (nextSelectedId, nextPlaceId = null, nextInsideId = insideNodeId) =>
    openMap({
      state,
      selectedId: nextSelectedId,
      selectedPlaceId: nextPlaceId,
      insideNodeId: nextInsideId,
      onWorld,
      onTravel,
      onOpenMarket,
      onEnterPlace,
      onLeavePlace, onExplore
    });
  const discoveredCount = map.nodes.filter((node) => node.discovered !== false).length;
  const recentNames = map.nodes
    .filter(
      (node) =>
        node.discovered !== false &&
        Number.isFinite(node.changedTurn) &&
        state.turn - node.changedTurn <= 3
    )
    .map((node) => node.name);

  const legend = el(
    'div',
    { class: 'map-legend' },
    ...Object.entries(MAP_TYPES).map(([type, label]) =>
      el('span', { class: `legend-item type-${type}` }, el('span', { class: 'legend-dot' }), label)
    )
  );

  const placesOfInside = inside
    ? (inside.places || []).filter((place) => place.discovered !== false)
    : [];
  const canvasView = inside
    ? buildPlaceCanvas(inside, {
        selectedPlaceId: insidePlace?.id || selectedPlaceId,
        currentPlaceId: map.currentId === inside.id ? map.currentPlaceId : null,
        onSelectPlace: (place) => reopen(inside.id, place.id, inside.id)
      })
    : buildCanvas(map, {
        route: roadRoute(map,selected,weatherOf(state))?.path || [],
        selectedId: selected?.id,
        turn: state.turn,
        markers:missionMarkers(state),
        npcs: state.npcs,
        onSelect: (node) => reopen(node.id, null, null)
      });
  const built=inside?[]:map.nodes.filter(n=>n.discovered!==false && (n.exploration?.ward || n.exploration?.post));
  const reports=inside?[]:bulletin(state);
  const news=reports.length ? el('details',{class:'region-news'},
    el('summary',{},'九州风闻 · 本区 '+reports.length+' 则 · 距换旬 '+reports[0].event.remaining+' 日'),
    ...reports.map(({node,event})=>el('button',{class:'ghost',onclick:()=>reopen(node.id,null,null)},
      el('b',{},event.title+' · '+node.name),el('span',{},event.effect)))
  ):null;
  const breadcrumb = inside
    ? el(
        'div',
        { class: 'map-breadcrumb-bar' },
        el(
          'button',
          {
            class: 'ghost small',
            onclick: () =>
              selectedPlaceId ? reopen(inside.id, null, inside.id) : reopen(inside.id, null, null)
          },
          selectedPlaceId ? `← 返回${inside.name}` : '← 返回舆图'
        ),
        el(
          'span',
          {},
          selectedPlaceId ? `${inside.name} / ${insidePlace?.name || ''}` : `${inside.name} 内部`
        )
      )
    : null;

  const body = el(
    'div',
    { class: 'map-layout' },
    el(
      'div',
      { class: 'map-main' },
      breadcrumb,
      news,
      built.length ? el('details',{class:'region-news'},
        el('summary',{},'本区营建 · '+built.length+' 处'),
        ...built.map(n=>el('button',{class:'ghost',onclick:()=>reopen(n.id,null,null)},
          n.name+' · '+[n.exploration.ward && '巡道阵',n.exploration.post && '灵驿',n.status==='ruined' && '失效'].filter(Boolean).join('、')))) : null,
      inside ? null : mapControls(canvasView,map.nodes.filter(n=>n.discovered!==false).map(n=>({...n,label:n.name})),
        n=>reopen(n.id,null,null),()=>reopen(current.id,null,null)),
      canvasView,
      el(
        'div',
        { class: 'map-hint' },
        inside
          ? `内部舆图：${inside.name} · 已探明 ${placesOfInside.length} 处 · 点击内部地点查看详情`
          : `当前所在：${current ? `${current.name}${herePlace ? ` · ${herePlace.name}` : ''}` : state.location}　·　已探明 ${discoveredCount}/${map.nodes.length}　·　点击节点查看详情`
      ),
      recentNames.length
        ? el('div', { class: 'map-recent' }, `近三回合变动：${recentNames.join('、')}`)
        : null,
      legend
    ),
    detailPanel(state, selected, { onExplore,
      onTravel,
      onOpenMarket,
      onEnterPlace,
      onLeavePlace,
      selectedPlaceId,
      insideNodeId: inside?.id || null,
      onOpenInside: (node) => reopen(node.id, null, node.id),
      onSelect: (node) => reopen(node.id, null, null),
      onSelectPlace: (node, place) =>
        place ? reopen(node.id, place.id, node.id) : reopen(node.id, null, null)
    })
  );

  openModal({
    title: '舆图 · '+mapZone(map),
    body,
    footer: el(
      'div',
      { class: 'modal-actions' },
      onWorld ? el('button',{class:'ghost',onclick:onWorld},'世界远行') : null,
      el('button', { class: 'ghost', onclick: () => forceClose() }, '关闭')
    ),
    width: '920px'
  });
}

export function renderMapTab(container, state, { onOpen, onOpenWorld, onFactions } = {}) {
  clear(container);
  if (!state?.map) {
    container.append(el('div', { class: 'empty-hint' }, '尚未开局。'));
    return;
  }
  const map = state.map;
  const current = currentMapNode(map);
  const targets = travelTargets(map);
  const discoveredCount = map.nodes.filter((node) => node.discovered !== false).length;
  const recentNames = map.nodes
    .filter(
      (node) =>
        node.discovered !== false &&
        Number.isFinite(node.changedTurn) &&
        state.turn - node.changedTurn <= 3
    )
    .map((node) => node.name);

  container.append(
    el('h4', { class: 'right-title' }, '舆图'),
    el(
      'div',
      { class: 'map-current' },
      `当前：${current?.name || state.location}　·　已探明 ${discoveredCount}/${map.nodes.length}`
    ),
    recentNames.length
      ? el('div', { class: 'map-recent compact' }, `近变：${recentNames.join('、')}`)
      : '',
    buildCanvas(map, {
      markers:missionMarkers(state),
      selectedId: current?.id,
      compact: true,
      turn: state.turn,
      npcs: state.npcs,
      onSelect: (node) => onOpen?.(node.id)
    }),
    el('div', { class: 'map-target-list' }, el('h4', { class: 'map-subtitle' }, '可前往')),
    el(
      'div',
      { class: 'tag-list' },
      targets.length
        ? targets.map((node) =>
            el(
              'button',
              { class: 'tag', onclick: () => onOpen?.(node.id) },
              node.name
            )
          )
        : el('span', { class: 'muted' }, '无')
    ),
    el(
      'div',
      { class: 'inline-row' },
      el(
        'button',
        { class: 'ghost small map-open-btn', onclick: () => onOpen?.() },
        '展开舆图'
      ),
      el(
        'button',
        { class: 'ghost small map-open-btn', onclick: () => onOpenWorld?.() },
        '世界地图'
      )
    ),
    el('button',{class:'ghost small map-open-btn',onclick:()=>onFactions?.(current?.name)},'势力志')
  );
}
