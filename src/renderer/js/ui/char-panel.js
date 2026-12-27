import {legendControls} from './legend.js';
import {miracleControls} from './mythic.js';
import {stoneText} from '../game/mythic.js';
import {lifeRecord} from './biography.js';
import { workshopDoors } from './workshop.js';
import { studySummary } from '../game/story-study.js';
import { el, clear } from '../util/dom.js';
import {
  REALMS,
  backgroundOf,
  combatOf,
  currentCombatOf,
  COMBAT_KEYS,
  COMBAT_LABELS,
  ITEM_SLOTS,
  ITEM_SLOT_LABELS,
  ITEM_KIND_LABELS,
  getItemDef,
  itemStatText,
  equipmentLoad,
  equipmentCapacity,
  maxHp,
  maxSpirit,
  stageNeed,
  realmTitle,
  stageNameOf,
  maxStageOf,
  rootOf,
  rootTitle,
  rootElementsOf,
  isReadyToBreakthrough,
  findTrait,
  traitSummary,
  STAMINA_MAX,
  staminaOf
} from '../game/stats.js';
import { inventoryList } from '../game/state.js';
import {
  effectForSkill,
  getSkillDef,
  skillGrowthText,
  skillRole,
  SKILL_ROLE_LABELS
} from '../game/skills.js';
import { ARTS, artInfo } from '../game/proficiency.js';
import { formatTime } from '../game/time.js';

const ELEMENT_LABELS = {
  fire: '火',
  water: '水',
  wood: '木',
  thunder: '雷',
  wind: '风',
  earth: '土',
  dark: '暗',
  light: '光'
};

const CHAR_TABS = [
  { id: 'attrs', label: '属性' },
  { id: 'bag', label: '行囊' },
  { id: 'skills', label: '技能' },
  { id: 'arts', label: '百艺' },
  { id: 'origin', label: '道基' },
  { id: 'fate', label: '命格' }
];

/** 记住上次停留的分页，回合刷新时不会跳回「属性」。 */
let activeTab = 'attrs';

function percentOf(value, max) {
  const safeMax = Math.max(1, Number(max) || 0);
  return Math.max(0, Math.min(100, Math.round((Number(value) || 0) / safeMax * 100)));
}

function statCard({ label, value, max = 0, kind = '', lines = [], note = '' }) {
  const percent = max > 0 ? percentOf(value, max) : 0;
  return el(
    'div',
    { class: `stat-card ${kind}` },
    el(
      'div',
      { class: 'stat-head' },
      el('span', { class: 'stat-label' }, label),
      el(
        'b',
        { class: 'stat-value' },
        max > 0 ? `${Math.round(value)} / ${Math.round(max)}` : String(Math.round(value))
      )
    ),
    ...lines.map((text) => el('p', { class: 'stat-line' }, text)),
    max > 0
      ? el(
          'div',
          { class: 'stat-track' },
          el('div', { class: `stat-fill ${kind}`, style: `width:${percent}%` })
        )
      : null,
    note ? el('p', { class: 'stat-note' }, note) : null
  );
}

function tabHead(title, action) {
  return el(
    'div',
    { class: 'tab-head' },
    el('h4', { class: 'tab-title' }, title),
    action || null
  );
}

function metaChip(label, value) {
  return el('div', { class: 'meta-item' }, el('span', {}, label), el('b', {}, value));
}

function renderAttrsTab(body, ctx) {
  const { state, player, handlers } = ctx;
  const hpMax = maxHp(player, state);
  const spiritMax = maxSpirit(player, state);
  const need = stageNeed(player);
  const remaining = Math.max(0, Math.ceil(need - player.exp));
  const realmInfo = REALMS[player.realm] || REALMS[0];
  const atMaxStage = player.stage >= maxStageOf(player.realm);
  const nextRealm = REALMS[player.realm + 1];
  const progressNote = player.mortal
    ? '尚未引气入体，需在剧情中寻得修行法门后才开始累积修为。'
    : ctx.ready
      ? '修为已圆满，可冲击瓶颈。'
      : atMaxStage
        ? `距冲击${nextRealm?.name || '飞升'}还需 ${remaining} 修为。`
        : `距${realmInfo.name}${realmInfo.suffix || ''}${stageNameOf(
            player.realm,
            player.stage + 1
          )}还需 ${remaining} 修为。`;

  body.append(
    tabHead(
      '战斗属性',
      el('button', { class: 'text-btn', onclick: () => handlers.onSandbox?.() }, '演武')
    ),
    el(
      'div',
      { class: 'stat-stack' },
      statCard({
        label: '气血',
        value: player.hp,
        max: hpMax,
        kind: 'hp',
        lines: ['当前气血，会因疲惫与伤势临时降低。', `容量基准：${realmTitle(player)}`]
      }),
      statCard({
        label: '灵力',
        value: player.spirit,
        max: spiritMax,
        kind: 'spirit',
        lines: ['施法与御器的余量，打坐可缓缓补回。', `容量基准：${realmTitle(player)}`]
      }),
      player.mortal
        ? null
        : statCard({
            label: '修为',
            value: player.exp,
            max: need,
            kind: 'exp',
            lines: [progressNote]
          }),
      el(
        'div',
        { class: 'stat-row' },
        statCard({
          label: '精力',
          value: staminaOf(player),
          max: STAMINA_MAX,
          kind: 'stamina',
          lines: ['赶路与苦修都会消耗。']
        }),
        statCard({
          label: '心魔',
          value: player.heartDemon || 0,
          max: 100,
          kind: 'demon',
          lines: ['过百即道心失守。']
        })
      )
    )
  );

  const normalCombat = combatOf(player, state);
  const currentCombat = currentCombatOf(player, state);
  const grid = el('div', { class: 'attr-grid' });
  for (const key of COMBAT_KEYS) {
    if (key === 'hp') continue;
    const current = currentCombat[key];
    const normal = normalCombat[key];
    grid.append(
      el(
        'div',
        { class: `attr-item ${current < normal ? 'debuffed' : ''}` },
        el('span', {}, COMBAT_LABELS[key]),
        el('b', {}, current < normal ? `${current} / ${normal}` : String(normal))
      )
    );
  }
  for (const [label, value] of [
    ['气运', player.luck ?? 5],
    ['魅力', player.charm ?? 5]
  ]) {
    grid.append(el('div', { class: 'attr-item' }, el('span', {}, label), el('b', {}, value)));
  }

  const other = el(
    'div',
    { class: 'panel-section stat-section' },
    tabHead('其余属性'),
    grid,
    el(
      'p',
      { class: 'panel-note' },
      '属性由境界决定，命格、传承与前半生会在此之上加成；「当前 / 正常」表示因疲惫或伤势导致的临时降低。'
    ),
    el(
      'div',
      { class: 'meta-grid' },
      metaChip('寿元', `${player.age} / ${player.lifespan}`),
      metaChip('灵石', stoneText(player)),
      metaChip('声望', player.reputation)
    ),
    el('p', { class: 'panel-note' }, `当前时序：${formatTime(state.time)}`)
  );
  body.append(other);
}

function renderSkillsTab(body, ctx) {
  const { state, player, handlers } = ctx;
  const growthText = skillGrowthText(player.realm);
  const skills = (player.skills || []).map((name) => {
    const def = getSkillDef(state, name);
    return {
      name,
      def,
      role: skillRole(def),
      effect: effectForSkill(state, name),
      isAI: Boolean(state.customSkills?.[name])
    };
  });
  const arts = skills.filter((item) => item.role === 'art');
  const actives = skills.filter((item) => item.role === 'attack' || item.role === 'support');
  const passives = skills.filter((item) => item.role === 'passive');
  const attackCount = actives.filter((item) => item.role === 'attack').length;
  const supportCount = actives.length - attackCount;
  const aiCount = skills.filter((item) => item.isAI).length;

  const passiveText = (def) => {
    const labels = { spirit: '灵力', agi: '身法', atk: '攻击', hp: '气血', def: '防御' };
    return Object.entries(def?.passive || {})
      .map(([key, value]) => `${labels[key] || key} +${value}`)
      .join('，');
  };

  const skillTag = (item, glyph) => {
    const tip = [
      SKILL_ROLE_LABELS[item.role] || '未明',
      `${ELEMENT_LABELS[item.effect.element] || '光'}属性`,
      item.def?.active
        ? `耗灵 ${item.def.active.cost}，威力 ${item.def.active.power}${
            growthText ? `（${growthText}）` : ''
          }`
        : '',
      item.def?.passive ? passiveText(item.def) : '',
      item.def?.desc || ''
    ]
      .filter(Boolean)
      .join('\n');
    const filter = item.role === 'art' ? 'art' : item.role === 'passive' ? 'passive' : 'active';
    return el(
      'span',
      {
        class: `tag skill-tag ${item.def?.active ? 'active' : 'passive'} ${
          item.role === 'support' ? 'support' : ''
        } ${item.def?.active && item.def?.passive ? 'both' : ''} ${item.isAI ? 'ai' : ''}`,
        title: tip,
        onclick: () => handlers.onSkills?.(filter)
      },
      el('span', { class: 'skill-tag-kind' }, glyph),
      item.name
    );
  };

  const wrapFor = (list, empty, glyph) => {
    const wrap = el('div', { class: 'tag-list' });
    if (!list.length) wrap.append(el('span', { class: 'muted' }, empty));
    for (const item of list) wrap.append(skillTag(item, glyph(item)));
    return wrap;
  };

  const studies=studySummary(state);
  if(studies.length) body.append(el('div',{class:'panel-section stat-section'},
    el('h4',{},'参悟中 · 尚未习得'),
    ...studies.map(row=>el('p',{class:'panel-note'},row.name+' · '+row.progress+'%'+(row.block?' · '+row.block:'')))));
  body.append(
    el(
      'div',
      { class: 'panel-section stat-section' },
      tabHead(
        `功法 ${arts.length}`,
        el('button', { class: 'text-btn', onclick: () => handlers.onSkills?.('art') }, '管理')
      ),
      el('div', { class: 'skill-counts' }, el('span', {}, '修行心法')),
      wrapFor(arts, '尚无功法', () => '法')
    ),
    el(
      'div',
      { class: 'panel-section stat-section' },
      tabHead(
        `主动技能 ${actives.length}`,
        el('button', { class: 'text-btn', onclick: () => handlers.onSkills?.('active') }, '管理')
      ),
      el(
        'div',
        { class: 'skill-counts' },
        el('span', {}, `攻击 ${attackCount}`),
        el('span', {}, `辅助 ${supportCount}`),
        aiCount ? el('span', { class: 'ai' }, `AI ${aiCount}`) : null
      ),
      wrapFor(actives, '尚无主动技能', (item) => (item.role === 'support' ? '辅' : '攻'))
    ),
    el(
      'div',
      { class: 'panel-section stat-section' },
      tabHead(
        `被动技能 ${passives.length}`,
        el('button', { class: 'text-btn', onclick: () => handlers.onSkills?.('passive') }, '管理')
      ),
      el('div', { class: 'skill-counts' }, el('span', {}, '常驻被动加成')),
      wrapFor(passives, '尚无被动技能', () => '被')
    ),
    el(
      'div',
      { class: 'panel-section stat-section' },
      tabHead('演练'),
      el(
        'div',
        { class: 'action-row' },
        el('button', { class: 'ghost', onclick: () => handlers.onSandbox?.() }, '演武测试'),
        el('button', { class: 'ghost', onclick: () => handlers.onSkills?.() }, '功法与技能')
      ),
      el('p', { class: 'panel-note' }, '演武不结算伤害，可试用主动术法；功法与技能在此统一管理。')
    )
  );
}

function renderArtsTab(body, ctx) {
  body.append(workshopDoors(ctx.state, ctx.handlers.onBag));
  const { player } = ctx;
  const grid = el('div', { class: 'art-grid' });
  for (const art of ARTS) {
    const info = artInfo(player.proficiency?.[art.id]);
    grid.append(
      el(
        'div',
        {
          class: `art-item ${info.levelIndex > 0 ? 'unlocked' : ''}`,
          title: `${art.name}：${art.effect}`
        },
        el(
          'div',
          { class: 'art-head' },
          el('b', {}, art.name),
          el('span', { class: 'art-level' }, `${info.levelName} · ${info.percent}%`)
        ),
        el('div', { class: 'art-track' }, el('div', { class: 'art-fill', style: `width:${info.percent}%` })),
        el('div', { class: 'art-effect' }, info.desc)
      )
    );
  }
  body.append(
    el(
      'div',
      { class: 'panel-section stat-section' },
      tabHead(
        '百艺',
        el(
          'button',
          {
            class: 'ghost small',
            onclick: () => window.dispatchEvent(new CustomEvent('wendao:open-arts'))
          },
          '修习'
        )
      ),
      grid
    )
  );
}

function renderOriginTab(body, ctx) {
  const { player } = ctx;
  const root = rootOf(player);
  const bg = backgroundOf(player.backgroundId || '');
  body.append(
    el(
      'div',
      { class: 'panel-section stat-section' },
      tabHead('道基'),
      el(
        'div',
        { class: 'origin-block' },
        el(
          'div',
          { class: 'origin-head' },
          el('b', {}, rootTitle(player)),
          el('span', { class: 'tag mini' }, `修为 ×${root.exp}`),
          root.chance ? el('span', { class: 'tag mini' }, `突破 +${root.chance}%`) : null,
          ...rootElementsOf(player).map((element) =>
            el(
              'span',
              { class: 'tag mini root-element', style: `color:${element.color}` },
              `${element.name}灵根`
            )
          ),
          el('span', { class: 'tag mini' }, '同属性术法 +15%')
        ),
        el('p', { class: 'origin-desc' }, root.desc),
        el(
          'p',
          { class: 'origin-desc' },
          rootElementsOf(player)
            .map((element) => `${element.name}：${element.desc}`)
            .join('　')
        ),
        el(
          'div',
          { class: 'origin-head' },
          el('b', {}, bg?.name || '散修'),
          el('span', { class: 'tag mini' }, `初始声望 ${bg?.reputation ?? 0}`)
        ),
        el('p', { class: 'origin-desc' }, bg?.desc || '来历不明，独行于仙途。')
      )
    )
  );
  if(ctx.state.biography) body.append(lifeRecord(ctx.state));
}

function renderFateTab(body, ctx) {
  const { state, player } = ctx;
  const custom = player.customTraits || {};
  const traits = (player.traits || [])
    .map((id) => findTrait(id, Object.values(custom)))
    .filter(Boolean);

  if (state.talent) {
    body.append(
      el(
        'div',
        { class: 'panel-section stat-section' },
        tabHead('天赋'),
        el(
          'p',
          { class: 'panel-note' },
          `${state.talent.name}（${state.talent.rarityName || '凡品'}）：${state.talent.desc}`
        )
      )
    );
  }

  const list = el('div', { class: 'fate-list' });
  if (!traits.length) {
    list.append(el('p', { class: 'muted' }, '此身并无特殊命格，一切皆由己身挣来。'));
  }
  for (const trait of traits) {
    const summary = traitSummary(trait);
    list.append(
      el(
        'div',
        { class: 'fate-card' },
        el(
          'div',
          { class: 'fate-head' },
          el('b', {}, trait.name),
          trait.rarityName ? el('span', { class: 'tag mini' }, trait.rarityName) : null
        ),
        summary ? el('p', { class: 'fate-effect' }, summary) : null,
        trait.desc ? el('p', { class: 'fate-desc' }, trait.desc) : null,
        trait.tier==='legend' && legendControls(state,trait.id,ctx.handlers.onLegend),
        trait.tier==='mythic' && miracleControls(state,trait.id,ctx.handlers.onMiracle)
      )
    );
  }
  body.append(
    el(
      'div',
      { class: 'panel-section stat-section' },
      tabHead(`命格 ${traits.length}`),
      list
    )
  );
}

/** 行囊：已装备与随身物品，管理仍在储物袋里做。 */
function renderBagTab(body, ctx) {
  const { state, player, handlers } = ctx;
  const equipment = player.equipment || {};
  const worn = el('div', { class: 'bag-list' });
  let wornCount = 0;
  for (const slot of ITEM_SLOTS) {
    const def = getItemDef(state, equipment[slot]);
    if (!def) continue;
    wornCount += 1;
    worn.append(
      el(
        'div',
        { class: 'bag-row' },
        el('span', { class: 'bag-slot' }, ITEM_SLOT_LABELS[slot] || slot),
        el('b', { class: 'bag-name' }, def.name || equipment[slot]),
        el('span', { class: 'bag-meta' }, itemStatText(def))
      )
    );
  }
  if (!wornCount) worn.append(el('p', { class: 'muted' }, '身上未着寸缕，也未佩兵刃。'));

  const items = inventoryList(state);
  const list = el('div', { class: 'bag-list' });
  if (!items.length) list.append(el('p', { class: 'muted' }, '储物袋空空如也。'));
  for (const item of items) {
    const extra = [ITEM_KIND_LABELS[item.kind] || '', itemStatText(item.def)]
      .filter(Boolean)
      .join(' · ');
    list.append(
      el(
        'div',
        { class: 'bag-row' },
        el('b', { class: 'bag-name' }, item.name),
        item.qty > 1 ? el('span', { class: 'tag mini' }, `×${item.qty}`) : null,
        el('span', { class: 'bag-meta' }, extra || item.desc)
      )
    );
  }

  body.append(
    el(
      'div',
      { class: 'panel-section stat-section' },
      tabHead(
        `装备 ${wornCount}`,
        el('button', { class: 'ghost small', onclick: () => handlers.onBag?.() }, '整理')
      ),
      el(
        'p',
        { class: 'panel-note' },
        `神识负重 ${equipmentLoad(player, state)} / ${equipmentCapacity(player)}`
      ),
      worn
    ),
    el(
      'div',
      { class: 'panel-section stat-section' },
      tabHead(`储物 ${items.length}`),
      list,
      el('p', { class: 'panel-note' }, '使用、炼器与买卖仍在储物袋中进行。')
    )
  );
}

/** 角色页：头部 + 分页 + 常驻操作。 */
export function renderCharPanel(container, state, handlers = {}) {
  clear(container);
  const player = state.player;
  if (!CHAR_TABS.some((tab) => tab.id === activeTab)) activeTab = 'attrs';

  const root = rootOf(player);
  const bg = backgroundOf(player.backgroundId || '');
  const dead = Boolean(state.flags?.dead);
  const ascended = Boolean(state.flags?.ascended);
  const ready = isReadyToBreakthrough(player);
  const hpMax = maxHp(player, state);
  const hpPercent = hpMax > 0 ? player.hp / hpMax : 0;
  const statuses = [];
  if (ascended) statuses.push(['已飞升', 'ascended']);
  else if (dead) statuses.push(['寿元已尽', 'dead']);
  else {
    if (ready) statuses.push(['修为圆满', 'ready']);
    if (hpPercent <= 0.25) statuses.push(['濒死', 'danger']);
    else if (hpPercent < 0.7) statuses.push(['负伤', 'warn']);
    else statuses.push(['气血充盈', 'good']);
    if ((player.heartDemon || 0) >= 50) statuses.push(['心魔缠身', 'demon']);
    if (player.lifespan - player.age <= 10) statuses.push(['寿元将尽', 'warn']);
  }

  const need = stageNeed(player);
  const realmPercent = player.mortal
    ? 0
    : Math.max(0, Math.min(100, Math.round((player.exp / Math.max(1, need)) * 100)));

  container.append(
    el(
      'div',
      { class: 'panel-section char-card' },
      el(
        'div',
        { class: 'char-head' },
        el(
          'div',
          { class: 'char-avatar' },
          el('span', { class: 'char-avatar-main' }, (state.name || '道').slice(0, 1)),
          el('i', {}, '道')
        ),
        el(
          'div',
          { class: 'char-id' },
          el(
            'div',
            { class: 'char-name-row' },
            el('div', { class: 'char-name' }, state.name),
            el(
              'button',
              { class: 'text-btn char-rename', title: '更改道号', onclick: () => handlers.onRename?.() },
              '改名'
            )
          ),
          el(
            'div',
            { class: 'char-sub' },
            el('strong', { class: 'char-realm' }, realmTitle(player)),
            `${rootTitle(player)} · ${bg?.name || '散修'}`
          )
        )
      ),
      player.mortal ? null : el('div', { class: 'realm-progress' },
        el('span', {}, '境界进度'),
        el('progress', { max: 100, value: realmPercent, 'aria-label': '境界进度' }),
        el('b', {}, `${realmPercent}%`)
      ),
      el(
        'div',
        { class: 'char-status' },
        ...statuses.map(([text, kind]) => el('span', { class: `tag mini status-${kind}` }, text))
      )
    )
  );

  const tabs = el('div', { class: 'char-tabs' });
  for (const tab of CHAR_TABS) {
    tabs.append(
      el(
        'button',
        {
          class: `char-tab ${activeTab === tab.id ? 'active' : ''}`,
          onclick: () => {
            if (activeTab === tab.id) return;
            activeTab = tab.id;
            renderCharPanel(container, state, handlers);
          }
        },
        tab.label
      )
    );
  }
  container.append(tabs);

  const body = el('div', { class: 'char-tab-body' });
  container.append(body);

  const ctx = { state, player, handlers, ready };
  if (activeTab === 'bag') renderBagTab(body, ctx);
  else if (activeTab === 'skills') renderSkillsTab(body, ctx);
  else if (activeTab === 'arts') renderArtsTab(body, ctx);
  else if (activeTab === 'origin') renderOriginTab(body, ctx);
  else if (activeTab === 'fate') renderFateTab(body, ctx);
  else renderAttrsTab(body, ctx);

  container.append(
    el(
      'div',
      { class: 'panel-section panel-actions char-actions' },
      el('button',{class:'ghost',onclick:()=>handlers.onLives?.()},'百世长生 · 第 '+((state.lineage?.count||0)+1)+' 世'),
      el(
        'button',
        {
          class: 'primary',
          disabled: dead || ascended,
          onclick: () => handlers.onBreakthrough?.()
        },
        ready ? '逆天问道 · 冲击瓶颈' : '逆天问道 · 预演'
      ),
      el(
        'div',
        { class: 'action-row' },
        el('button', { class: 'ghost', onclick: () => handlers.onBag?.() }, '储物袋'),
        el(
          'button',
          { class: 'ghost', onclick: () => handlers.onMeditate?.(), disabled: dead || ascended },
          '打坐修炼'
        )
      )
    )
  );
}
