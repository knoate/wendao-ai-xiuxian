import { el, clear } from '../util/dom.js';
import {
  REALMS,
  backgroundOf,
  attrsOf,
  attackOf,
  agilityOf,
  defenseOf,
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
  STAMINA_MAX,
  staminaOf
} from '../game/stats.js';
import {
  effectForSkill,
  getSkillDef,
  skillRole,
  SKILL_ROLE_LABELS
} from '../game/skills.js';
import { beastKindLabel, beastStatusLabel } from '../game/beasts.js';
import { ARTS, artInfo } from '../game/proficiency.js';
import { ATTR_NAMES } from '../game/state.js';
import { npcAffinity, npcRelationKind } from '../game/npcs.js';
import { MEMORY_SECTIONS, memoryCount } from '../game/memory.js';
import {
  QUEST_KINDS,
  QUEST_STATUS,
  FACTION_TYPES,
  TIMELINE_KINDS,
  SECT_RANKS,
  factionStanding,
  nextSectRank,
  questRewardText
} from '../game/quests.js';
import { ACHIEVEMENTS } from '../game/achievements.js';
import { SECT_EXCHANGE, sectRankIndex } from '../game/sect.js';
import { caveSummary } from '../game/cave.js';
import { PULSE_KINDS } from '../game/world-pulse.js';
import { formatTime } from '../game/time.js';
import { renderLogList } from './log.js';
import { renderMapTab } from './map.js';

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

export function renderLeftPanel(container, state, handlers = {}) {
  clear(container);
  if (!state) {
    container.append(
      el(
        'div',
        { class: 'empty-panel' },
        el('div', { class: 'empty-seal' }, '道'),
        el('p', {}, '尚未开局'),
        el('p', { class: 'muted' }, '点击「新游戏」，踏入仙途。')
      )
    );
    return;
  }

  const player = state.player;
  const root = rootOf(player);
  const bg = backgroundOf(player.backgroundId || '');
  const dead = Boolean(state.flags?.dead);
  const ascended = Boolean(state.flags?.ascended);
  const ready = isReadyToBreakthrough(player);
  const attrs = attrsOf(player, state);

  const hpMax = maxHp(player, state);
  const hpPercent = hpMax > 0 ? player.hp / hpMax : 0;
  const statuses = [];
  if (ascended) {
    statuses.push(['已飞升', 'ascended']);
  } else if (dead) {
    statuses.push(['寿元已尽', 'dead']);
  } else {
    if (ready) statuses.push(['修为圆满', 'ready']);
    if (hpPercent <= 0.25) statuses.push(['濒死', 'danger']);
    else if (hpPercent < 0.7) statuses.push(['负伤', 'warn']);
    else statuses.push(['气血充盈', 'good']);
    if ((player.heartDemon || 0) >= 50) statuses.push(['心魔缠身', 'demon']);
    if (player.lifespan - player.age <= 10) statuses.push(['寿元将尽', 'warn']);
  }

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
          el('div', { class: 'char-name' }, state.name),
          el(
            'div',
            { class: 'char-sub' },
            `${player.gender || '—'} · ${rootTitle(player)} · ${bg?.name || '散修'}`
          )
        )
      ),
      el(
        'div',
        { class: 'realm-row' },
        el('span', { class: 'realm-title' }, realmTitle(player)),
        el(
          'span',
          { class: `realm-tag ${ready ? 'ready' : ''} ${dead ? 'dead' : ''}` },
          ascended ? '已飞升' : dead ? '寿元已尽' : ready ? '修为圆满' : '修行中'
        )
      ),
      el(
        'div',
        { class: 'char-status' },
        ...statuses.map(([text, kind]) =>
          el('span', { class: `tag mini status-${kind}` }, text)
        )
      )
    )
  );

  if (state.talent) {
    container.append(
      el(
        'div',
        { class: 'panel-section' },
        el('div', { class: 'panel-section-head' }, el('h4', {}, '天赋')),
        el(
          'p',
          { class: 'panel-note' },
          `${state.talent.name}（${state.talent.rarityName || '凡品'}）：${state.talent.desc}`
        )
      )
    );
  }

  const need = stageNeed(player);
  const remaining = Math.max(0, Math.ceil(need - player.exp));
  const realmInfo = REALMS[player.realm] || REALMS[0];
  const atMaxStage = player.stage >= maxStageOf(player.realm);
  const nextRealm = REALMS[player.realm + 1];
  const progressNote = ready
    ? '修为已圆满，可在下方冲击瓶颈。'
    : atMaxStage
      ? `距冲击${nextRealm?.name || '飞升'}还需 ${remaining} 修为。`
      : `距${realmInfo.name}${realmInfo.suffix || ''}${stageNameOf(player.realm, player.stage + 1)}还需 ${remaining} 修为。`;

  container.append(
    el(
      'div',
      { class: 'panel-section' },
      bar('气血', player.hp, hpMax, 'hp'),
      bar('灵力', player.spirit, maxSpirit(player, state), 'spirit'),
      bar('精力', staminaOf(player), STAMINA_MAX, 'stamina'),
      bar('修为', player.exp, need, 'exp'),
      bar('心魔', player.heartDemon || 0, 100, 'demon'),
      el('p', { class: 'panel-note' }, progressNote)
    )
  );

  const atk = attackOf(player, state);
  const def = defenseOf(player, state);
  const agi = agilityOf(player, state);
  const power = Math.round(atk * 2 + def * 1.5 + agi * 1.2 + hpMax * 0.12 + (player.realm + 1) * 20);

  container.append(
    el(
      'div',
      { class: 'panel-section' },
      el(
        'div',
        { class: 'panel-section-head' },
        el('h4', {}, '斗法'),
        el(
          'button',
          { class: 'text-btn', onclick: () => handlers.onSandbox?.() },
          '演武'
        )
      ),
      el(
        'div',
        { class: 'combat-grid' },
        combatItem('攻伐', atk),
        combatItem('护体', def),
        combatItem('身法', agi),
        combatItem('战力', power)
      )
    )
  );

  container.append(
    el(
      'div',
      { class: 'panel-section meta-grid' },
      meta('寿元', `${player.age} / ${player.lifespan}`),
      meta('灵石', player.stones),
      meta('声望', player.reputation),
      meta('气运', attrs.luck)
    )
  );
  container.append(
    el('p', { class: 'panel-note' }, `当前时序：${formatTime(state.time)}`)
  );

  const attrGrid = el('div', { class: 'attr-grid' });
  for (const [key, label] of Object.entries(ATTR_NAMES)) {
    attrGrid.append(el('div', { class: 'attr-item' }, el('span', {}, label), el('b', {}, attrs[key])));
  }
  container.append(el('div', { class: 'panel-section' }, el('h4', {}, '根骨资质'), attrGrid));

  const artGrid = el('div', { class: 'art-grid' });
  for (const art of ARTS) {
    const info = artInfo(player.proficiency?.[art.id]);
    artGrid.append(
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
        el(
          'div',
          { class: 'art-track' },
          el('div', { class: 'art-fill', style: `width:${info.percent}%` })
        ),
        el('div', { class: 'art-effect' }, info.desc)
      )
    );
  }
  container.append(
    el(
      'div',
      { class: 'panel-section' },
      el(
        'div',
        { class: 'panel-section-head' },
        el('h4', {}, '百艺'),
        el(
          'button',
          {
            class: 'ghost small',
            onclick: () => window.dispatchEvent(new CustomEvent('wendao:open-arts'))
          },
          '修习'
        )
      ),
      artGrid
    )
  );

  container.append(
    el(
      'div',
      { class: 'panel-section' },
      el('h4', {}, '道基'),
      el(
        'div',
        { class: 'origin-block' },
        el(
          'div',
          { class: 'origin-head' },
          el('b', {}, rootTitle(player)),
          el('span', { class: 'tag mini' }, `修为 ×${root.exp}`),
          root.chance ? el('span', { class: 'tag mini' }, `突破 +${root.chance}%`) : null,
          root.wit ? el('span', { class: 'tag mini' }, `悟性 +${root.wit}`) : null,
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
      item.def?.active ? `耗灵 ${item.def.active.cost}，威力 ${item.def.active.power}` : '',
      item.def?.passive ? passiveText(item.def) : '',
      item.def?.desc || ''
    ]
      .filter(Boolean)
      .join('\n');
    const filter =
      item.role === 'art' ? 'art' : item.role === 'passive' ? 'passive' : 'active';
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

  const artsWrap = el('div', { class: 'tag-list' });
  if (!arts.length) artsWrap.append(el('span', { class: 'muted' }, '尚无功法'));
  for (const item of arts) artsWrap.append(skillTag(item, '法'));

  container.append(
    el(
      'div',
      { class: 'panel-section' },
      el(
        'div',
        { class: 'panel-section-head' },
        el('h4', {}, `功法 ${arts.length}`),
        el('button', { class: 'text-btn', onclick: () => handlers.onSkills?.('art') }, '管理')
      ),
      el('div', { class: 'skill-counts' }, el('span', {}, '修行心法')),
      artsWrap
    )
  );

  const activeWrap = el('div', { class: 'tag-list' });
  if (!actives.length) activeWrap.append(el('span', { class: 'muted' }, '尚无主动技能'));
  for (const item of actives) {
    activeWrap.append(skillTag(item, item.role === 'support' ? '辅' : '攻'));
  }

  container.append(
    el(
      'div',
      { class: 'panel-section' },
      el(
        'div',
        { class: 'panel-section-head' },
        el('h4', {}, `主动技能 ${actives.length}`),
        el('button', { class: 'text-btn', onclick: () => handlers.onSkills?.('active') }, '管理')
      ),
      el(
        'div',
        { class: 'skill-counts' },
        el('span', {}, `攻击 ${attackCount}`),
        el('span', {}, `辅助 ${supportCount}`),
        aiCount ? el('span', { class: 'ai' }, `AI ${aiCount}`) : null
      ),
      activeWrap
    )
  );

  const passiveWrap = el('div', { class: 'tag-list' });
  if (!passives.length) passiveWrap.append(el('span', { class: 'muted' }, '尚无被动技能'));
  for (const item of passives) passiveWrap.append(skillTag(item, '被'));

  container.append(
    el(
      'div',
      { class: 'panel-section' },
      el(
        'div',
        { class: 'panel-section-head' },
        el('h4', {}, `被动技能 ${passives.length}`),
        el('button', { class: 'text-btn', onclick: () => handlers.onSkills?.('passive') }, '管理')
      ),
      el('div', { class: 'skill-counts' }, el('span', {}, '常驻被动加成')),
      passiveWrap
    )
  );

  container.append(
    el(
      'div',
      { class: 'panel-section panel-actions' },
      el(
        'button',
        {
          class: 'primary',
          disabled: !ready || dead || ascended,
          onclick: () => handlers.onBreakthrough?.()
        },
        ready ? '冲击瓶颈' : '修为未满'
      ),
      el(
        'div',
        { class: 'action-row' },
        el('button', { class: 'ghost', onclick: () => handlers.onBag?.() }, '储物袋'),
        el('button', { class: 'ghost', onclick: () => handlers.onMeditate?.(), disabled: dead || ascended }, '打坐修炼')
      )
    )
  );
}

function bar(label, value, max, kind) {
  const safeMax = Math.max(1, Math.round(max));
  const percent = Math.max(0, Math.min(100, Math.round((value / safeMax) * 100)));
  return el(
    'div',
    { class: 'bar-block' },
    el(
      'div',
      { class: 'bar-head' },
      el('span', {}, label),
      el('span', {}, `${Math.round(value)} / ${safeMax}`)
    ),
    el('div', { class: 'bar-track' }, el('div', { class: `bar-fill ${kind}`, style: `width:${percent}%` }))
  );
}

function meta(label, value) {
  return el('div', { class: 'meta-item' }, el('span', {}, label), el('b', {}, value));
}

function combatItem(label, value) {
  return el('div', { class: 'combat-item' }, el('span', {}, label), el('b', {}, value));
}

export function renderRightPanel(container, state, tab, handlers = {}) {
  clear(container);
  if (!state) {
    container.append(el('div', { class: 'empty-hint' }, '尚未开局。'));
    return;
  }
  if (tab === 'log') {
    renderLogList(container, state);
    return;
  }
  if (tab === 'map') {
    renderMapTab(container, state, {
      onOpen: handlers.onOpenMap,
      onOpenWorld: handlers.onOpenWorldMap
    });
    return;
  }
  if (tab === 'npcs') {
    renderNpcs(container, state, handlers);
    return;
  }
  if (tab === 'beasts') {
    renderBeasts(container, state, handlers);
    return;
  }
  if (tab === 'quests') {
    renderQuests(container, state, handlers);
    return;
  }
  if (tab === 'achievements') {
    renderAchievements(container, state, handlers);
    return;
  }
  if (tab === 'memory') {
    renderMemory(container, state, handlers);
    return;
  }
  if (tab === 'timeline') {
    renderTimeline(container, state);
    return;
  }
  if (tab === 'pulse') {
    renderPulse(container, state);
    return;
  }
  renderWorld(container, state, handlers);
}

function renderWorld(container, state) {
  const player = state.player;
  container.append(
    el(
      'div',
      { class: 'panel-section' },
      el('h4', {}, '行迹'),
      infoRow('所在', state.location || '未知之地'),
      caveSummary(state) ? infoRow('洞府', caveSummary(state)) : null,
      infoRow('纪年', formatTime(state.time)),
      infoRow('回合', `第 ${state.turn} 回合`)
    )
  );

  const activeQuests = (state.quests || []).filter((quest) => quest.status === 'active');
  if (activeQuests.length) {
    container.append(
      el(
        'div',
        { class: 'panel-section' },
        el('h4', {}, '当前目标'),
        ...activeQuests.slice(0, 2).map((quest) =>
          el(
            'div',
            { class: 'quest-brief' },
            el('div', { class: 'quest-brief-title' }, quest.title),
            el(
              'div',
              { class: 'quest-brief-goal' },
              (quest.objectives || []).find((item) => !item.done)?.text || '等待下一步'
            )
          )
        )
      )
    );
  }

  container.append(
    el(
      'div',
      { class: 'panel-section' },
      el('h4', {}, '前情'),
      el('p', { class: 'summary-text' }, state.summary || '初入仙途，前路未卜。')
    )
  );

  const karma = player.karma || [];
  container.append(
    el(
      'div',
      { class: 'panel-section' },
      el('h4', {}, '因果'),
      karma.length
        ? el('div', { class: 'tag-list' }, ...karma.map((entry) => el('span', { class: 'tag karma' }, entry)))
        : el('p', { class: 'muted' }, '尚无因果缠身。')
    )
  );

  const recent = (state.log || []).filter((entry) => entry.type !== 'state').slice(0, 4);
  container.append(
    el(
      'div',
      { class: 'panel-section' },
      el('h4', {}, '近事'),
      recent.length
        ? el('div', { class: 'recent-list' }, ...recent.map((entry) => el('div', { class: 'recent-item' }, entry.text)))
        : el('p', { class: 'muted' }, '一切如常。')
    )
  );
}

function renderQuests(container, state, handlers = {}) {
  const quests = state.quests || [];
  const active = quests.filter((quest) => quest.status === 'active');
  const finished = quests
    .filter((quest) => quest.status !== 'active')
    .slice()
    .reverse()
    .slice(0, 8);

  container.append(el('h4', { class: 'right-title' }, `任务 ${active.length}`));
  if (!active.length) {
    container.append(el('div', { class: 'empty-hint' }, '暂无进行中的任务。'));
  } else {
    container.append(el('div', { class: 'quest-list' }, ...active.map(renderQuestCard)));
  }

  container.append(el('h4', { class: 'right-title' }, '门派'));
  const sect = state.player.sect;
  if (!sect?.name) {
    container.append(el('div', { class: 'empty-hint' }, '无门无派，孑然一身。'));
  } else {
    const contribution = Math.max(0, Number(sect.contribution) || 0);
    const next = nextSectRank(contribution);
    const currentRank =
      SECT_RANKS.filter((entry) => contribution >= entry.min).pop() || SECT_RANKS[0];
    const percent = next
      ? Math.max(
          0,
          Math.min(
            100,
            Math.round(((contribution - currentRank.min) / (next.min - currentRank.min)) * 100)
          )
        )
      : 100;
    container.append(
      el(
        'div',
        { class: 'sect-card' },
        el(
          'div',
          { class: 'sect-head' },
          el('b', {}, sect.name),
          el('span', { class: 'tag mini' }, sect.rank || currentRank.name),
          el('span', { class: 'sect-contribution' }, `贡献 ${contribution}`)
        ),
        next
          ? el(
              'div',
              { class: 'bar-block' },
              el(
                'div',
                { class: 'bar-head' },
                el('span', {}, `距${next.name}`),
                el('span', {}, `${contribution} / ${next.min}`)
              ),
              el(
                'div',
                { class: 'bar-track' },
                el('div', { class: 'bar-fill', style: `width:${percent}%` })
              )
            )
          : el('div', { class: 'sect-max' }, '已至门派高位'),
        sect.note ? el('div', { class: 'quest-note' }, sect.note) : null
      )
    );
  }

  if (sect?.name) {
    const rankIndex = Math.max(0, sectRankIndex(state));
    const contribution = Math.max(0, Number(sect.contribution) || 0);
    container.append(el('h4', { class: 'right-title' }, '宗门兑换'));
    const shop = el('div', { class: 'sect-shop' });
    for (const entry of SECT_EXCHANGE) {
      const locked = rankIndex < entry.rank;
      const owned = entry.kind === 'skill' && state.player.skills.includes(entry.skill);
      shop.append(
        el(
          'div',
          { class: 'sect-shop-item' },
          el(
            'div',
            { class: 'sect-shop-main' },
            el(
              'div',
              { class: 'sect-shop-name' },
              entry.name,
              locked
                ? el('span', { class: 'mini-tag off' }, `需${SECT_RANKS[entry.rank]?.name || '更高位阶'}`)
                : null,
              owned ? el('span', { class: 'mini-tag' }, '已习得') : null
            ),
            el('div', { class: 'quest-note' }, entry.desc)
          ),
          el(
            'button',
            {
              class: 'ghost small',
              disabled: locked || owned || contribution < entry.cost,
              onclick: () => handlers.onSectExchange?.(entry.id)
            },
            `贡献 ${entry.cost}`
          )
        )
      );
    }
    container.append(shop);

    container.append(el('h4', { class: 'right-title' }, '宗门任务'));
    const missions = state.sectBoard?.missions || [];
    if (!missions.length) {
      container.append(el('div', { class: 'empty-hint' }, '本旬宗门任务已领完，过些时日再来。'));
    } else {
      const list = el('div', { class: 'sect-missions' });
      for (const mission of missions) {
        list.append(
          el(
            'div',
            { class: 'sect-mission' },
            el(
              'div',
              { class: 'sect-mission-main' },
              el('div', { class: 'sect-shop-name' }, mission.title),
              el('div', { class: 'quest-note' }, mission.desc),
              el(
                'div',
                { class: 'sect-mission-rewards' },
                `贡献 ${mission.contribution} · 灵石 ${mission.stones} · 修为 ${mission.exp}`
              )
            ),
            el(
              'button',
              {
                class: 'ghost small',
                onclick: () => handlers.onSectMission?.(mission.boardId)
              },
              '接取'
            )
          )
        );
      }
      container.append(list);
    }
  }

  container.append(el('h4', { class: 'right-title' }, '势力声望'));
  const factions = state.factions || [];
  if (!factions.length) {
    container.append(el('div', { class: 'empty-hint' }, '尚未与任何势力打交道。'));
  } else {
    const list = el('div', { class: 'faction-list' });
    for (const faction of factions) {
      const standing = factionStanding(faction.reputation);
      list.append(
        el(
          'div',
          { class: 'faction-item' },
          el(
            'div',
            { class: 'faction-main' },
            el(
              'div',
              { class: 'faction-name-row' },
              el('b', {}, faction.name),
              el('span', { class: 'tag mini' }, FACTION_TYPES[faction.type] || '势力'),
              el('span', { class: `tag mini faction-standing ${standing.kind}` }, standing.label)
            ),
            faction.note ? el('div', { class: 'quest-note' }, faction.note) : null
          ),
          el('span', { class: 'faction-reputation' }, faction.reputation || 0)
        )
      );
    }
    container.append(list);
  }

  if (finished.length) {
    container.append(el('h4', { class: 'right-title' }, '已了结'));
    container.append(el('div', { class: 'quest-list finished' }, ...finished.map(renderQuestCard)));
  }
}

function renderQuestCard(quest) {
  const statusKind =
    quest.status === 'done' ? 'done' : quest.status === 'failed' ? 'failed' : 'active';
  const rewards = questRewardText(quest.rewards);
  return el(
    'div',
    { class: `quest-card ${statusKind}` },
    el(
      'div',
      { class: 'quest-head' },
      el('span', { class: `tag mini kind-${quest.kind}` }, QUEST_KINDS[quest.kind] || '任务'),
      el('span', { class: 'quest-title' }, quest.title),
      quest.faction ? el('span', { class: 'tag mini' }, quest.faction) : null,
      el('span', { class: `tag mini quest-status ${statusKind}` }, QUEST_STATUS[quest.status] || '进行中')
    ),
    quest.desc ? el('div', { class: 'quest-desc' }, quest.desc) : null,
    (quest.objectives || []).length
      ? el(
          'div',
          { class: 'quest-objectives' },
          ...quest.objectives.map((objective) =>
            el(
              'div',
              { class: `quest-objective ${objective.done ? 'done' : ''}` },
              el('span', { class: 'quest-check' }, objective.done ? '✓' : '○'),
              objective.text
            )
          )
        )
      : null,
    rewards ? el('div', { class: 'quest-rewards' }, `奖励：${rewards}`) : null,
    quest.note ? el('div', { class: 'quest-note' }, quest.note) : null
  );
}

function renderAchievements(container, state, handlers = {}) {
  const unlocked = new Map((state.achievements || []).map((item) => [item.id, item]));
  const points = [...unlocked.values()].reduce((total, item) => total + (Number(item.points) || 0), 0);

  container.append(
    el('h4', { class: 'right-title' }, `道途成就 ${unlocked.size} / ${ACHIEVEMENTS.length}`)
  );
  container.append(
    el(
      'div',
      { class: 'panel-section achievement-stats' },
      infoRow('成就点', `${points}`),
      infoRow('斗法胜场', `${Number(state.flags?.battlesWon) || 0}`),
      infoRow('秘境通关', `${Number(state.flags?.dungeonClears) || 0}`),
      infoRow('任务完成', `${(state.quests || []).filter((quest) => quest.status === 'done').length}`)
    )
  );

  if (state.ending) {
    container.append(
      el(
        'div',
        { class: 'ending-entry' },
        el('div', { class: 'ending-entry-title' }, state.ending.title),
        el(
          'div',
          { class: 'quest-note' },
          `本轮传承点 +${state.ending.legacyEarned || 0}，累计 ${state.ending.legacyTotal || 0}。`
        ),
        el(
          'button',
          { class: 'ghost small', onclick: () => handlers.onOpenEnding?.() },
          '查看终章'
        )
      )
    );
  }

  const list = el('div', { class: 'achievement-list' });
  for (const item of ACHIEVEMENTS) {
    const record = unlocked.get(item.id);
    list.append(
      el(
        'div',
        { class: `achievement-item ${record ? 'unlocked' : ''}` },
        el('span', { class: 'achievement-mark' }, record ? '成' : '未'),
        el(
          'div',
          { class: 'achievement-main' },
          el(
            'div',
            { class: 'achievement-name' },
            item.name,
            record ? el('span', { class: 'mini-tag' }, `+${item.points}`) : null
          ),
          el('div', { class: 'quest-note' }, item.desc)
        )
      )
    );
  }
  container.append(list);
}

function renderTimeline(container, state) {
  const entries = (state.timeline || []).slice(-100).reverse();
  container.append(el('h4', { class: 'right-title' }, `纪事 ${entries.length}`));
  if (!entries.length) {
    container.append(el('div', { class: 'empty-hint' }, '尚无值得记入时间线的旧事。'));
    return;
  }
  const list = el('div', { class: 'timeline-list' });
  for (const entry of entries) {
    const date = entry.time
      ? `第 ${entry.time.year} 年 ${entry.time.month} 月 ${entry.time.day} 日`
      : '';
    list.append(
      el(
        'div',
        { class: `timeline-item kind-${entry.kind}` },
        el(
          'div',
          { class: 'timeline-head' },
          el('span', { class: 'tag mini' }, TIMELINE_KINDS[entry.kind] || '事件'),
          el('span', { class: 'timeline-time' }, `${date} · 第 ${entry.turn} 回合`)
        ),
        el('div', { class: 'timeline-title' }, entry.title),
        entry.text ? el('div', { class: 'timeline-text' }, entry.text) : null
      )
    );
  }
  container.append(list);
}

function renderPulse(container, state) {
  const entries = (state.worldPulse || []).slice().reverse();
  container.append(el('h4', { class: 'right-title' }, `世界动态 ${entries.length}`));
  if (!entries.length) {
    container.append(
      el('div', { class: 'empty-hint' }, '四海尚静。你行走修行之际，远方的消息会陆续传来。')
    );
    return;
  }
  const list = el('div', { class: 'timeline-list' });
  for (const entry of entries) {
    list.append(
      el(
        'div',
        { class: `timeline-item kind-${entry.kind || 'world'}` },
        el(
          'div',
          { class: 'timeline-head' },
          el('span', { class: 'tag mini' }, PULSE_KINDS[entry.kind] || '见闻'),
          entry.location ? el('span', { class: 'timeline-time' }, entry.location) : null,
          el('span', { class: 'timeline-time' }, `第 ${entry.turn} 回合`)
        ),
        el('div', { class: 'timeline-text' }, entry.text)
      )
    );
  }
  container.append(list);
}

function renderNpcs(container, state, handlers = {}) {
  const npcs = state.npcs || [];
  container.append(el('h4', { class: 'right-title' }, `人物志 ${npcs.length}`));
  if (!npcs.length) {
    container.append(el('div', { class: 'empty-hint' }, '尚未结识人物。'));
    return;
  }
  const list = el('div', { class: 'npc-list' });
  const ordered = [...npcs].sort((a, b) => Number(Boolean(b.companion)) - Number(Boolean(a.companion)));
  for (const npc of ordered) {
    const relation = npc.relationship || '陌生';
    const kind = npcRelationKind(relation);
    const affinity = npcAffinity(npc);
    const meta = [npc.realm, npc.identity].filter(Boolean).join(' · ') || '来历不明';
    list.append(
      el(
        'button',
        { class: 'npc-item', onclick: () => handlers.onOpenNpc?.(npc) },
        el(
          'div',
          { class: 'npc-head' },
          el(
            'span',
            { class: `npc-avatar rel-${kind} ${npc.portrait ? 'has-portrait' : ''}` },
            npc.portrait
              ? el('img', { src: npc.portrait, alt: `${npc.name}立绘` })
              : npc.name.slice(0, 1)
          ),
          el(
            'div',
            { class: 'npc-main' },
            el(
              'div',
              { class: 'npc-name-row' },
              el('div', { class: 'npc-name' }, npc.name),
              npc.companion ? el('span', { class: 'npc-companion' }, '同行') : null
            ),
            el('div', { class: 'npc-sub' }, `${meta} · 好感 ${affinity}`)
          ),
          el('span', { class: `tag mini rel-${kind}` }, relation)
        ),
        npc.note ? el('div', { class: 'npc-note' }, npc.note) : null
      )
    );
  }
  container.append(list);
}

function renderBeasts(container, state, handlers = {}) {
  const beasts = state.beasts || [];
  container.append(el('h4', { class: 'right-title' }, `灵兽与傀儡 ${beasts.length}`));
  if (!beasts.length) {
    container.append(
      el('div', { class: 'empty-hint' }, '尚未收服灵兽，也未炼制傀儡。剧情中出现后会记录在此。')
    );
    return;
  }
  const ordered = [...beasts].sort((a, b) => {
    const statusRank = (item) => (item.status === 'bonded' ? 0 : item.status === 'friendly' ? 1 : 2);
    return statusRank(a) - statusRank(b) || Number(b.updatedTurn || 0) - Number(a.updatedTurn || 0);
  });
  const list = el('div', { class: 'npc-list beast-list' });
  for (const beast of ordered) {
    const meta =
      [beast.species, beast.rank].filter(Boolean).join(' · ') || '来历不明';
    list.append(
      el(
        'button',
        { class: 'npc-item beast-item', onclick: () => handlers.onOpenBeast?.(beast) },
        el(
          'div',
          { class: 'npc-head' },
          el(
            'span',
            { class: `npc-avatar beast-avatar kind-${beast.kind}` },
            beast.name.slice(0, 1)
          ),
          el(
            'div',
            { class: 'npc-main' },
            el(
              'div',
              { class: 'npc-name-row' },
              el('div', { class: 'npc-name' }, beast.name),
              el('span', { class: `tag mini beast-kind kind-${beast.kind}` }, beastKindLabel(beast))
            ),
            el('div', { class: 'npc-sub' }, `${meta} · ${beast.location || '行踪不明'}`)
          ),
          el(
            'span',
            { class: `tag mini beast-status status-${beast.status || 'wild'}` },
            beastStatusLabel(beast)
          )
        ),
        beast.note ? el('div', { class: 'npc-note' }, beast.note) : null
      )
    );
  }
  container.append(list);
}

function renderMemory(container, state, handlers = {}) {
  const total = memoryCount(state);
  container.append(el('h4', { class: 'right-title' }, `忆海 ${total}`));
  if (!total) {
    container.append(el('div', { class: 'empty-hint' }, '尚未留下值得铭记的旧事。'));
    return;
  }
  for (const section of MEMORY_SECTIONS) {
    const entries = state.memory?.[section.key] || [];
    if (!entries.length) continue;
    const list = el('div', { class: 'memory-list' });
    for (const entry of [...entries].reverse()) {
      list.append(
        el(
          'div',
          { class: `memory-item memory-${section.kind}` },
          el(
            'div',
            { class: 'memory-main' },
            el('div', { class: 'memory-text' }, entry.text),
            el('div', { class: 'memory-meta' }, `第 ${entry.turn} 回合`)
          ),
          el(
            'button',
            {
              class: 'memory-forget',
              title: '从记忆中抹去',
              onclick: () => handlers.onForgetMemory?.(section.key, entry.id)
            },
            '×'
          )
        )
      );
    }
    container.append(
      el(
        'div',
        { class: 'panel-section memory-section' },
        el('h4', {}, `${section.label} ${entries.length}`),
        list
      )
    );
  }
}

function infoRow(label, value) {
  return el('div', { class: 'info-row' }, el('span', {}, label), el('b', {}, value));
}
