import { nearby } from '../game/local-scene.js';
import {workshop} from '../game/summons.js';
import { sceneLocation } from '../game/npc-scene.js';
import {present} from '../game/npc-turn.js';
import {living} from '../game/npc-destiny.js';
import {bulletin} from '../game/regional-events.js';
import {petText} from '../game/spirit-care.js';
import {ecologyPanel,ecologyNews} from './ecology.js';
import {fieldGuide,lineageText} from '../game/bestiary.js';
import {ensembleEntry} from './ensemble.js';
import { tempestEntry } from './tempest.js';
import { lifePlan } from '../game/npc-destiny.js';
import { sagaOffers, sagaChoices, sagaRewards, frontText } from '../game/quest-sagas.js';
import { questLeads } from '../game/quest-director.js';
import { pending, questDay, objectiveLabel, nextGoal, questDestination } from '../game/quest-progress.js';
import { el, clear } from '../util/dom.js';
import { renderCharPanel } from './char-panel.js';
import {
  REALMS,
  backgroundOf,
  combatOf,
  currentCombatOf,
  COMBAT_KEYS,
  COMBAT_LABELS,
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
import { npcAffinity, npcRelationKind, npcTraitNames } from '../game/npcs.js';
import { MEMORY_SECTIONS, memoryCount, originMemory, PIN_LIMIT } from '../game/memory.js';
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
import { daoPanel } from './dao.js';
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
  renderCharPanel(container, state, handlers);
}

function meta(label, value) {
  return el('div', { class: 'meta-item' }, el('span', {}, label), el('b', {}, value));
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
      onOpenWorld: handlers.onOpenWorldMap,
      onFactions: handlers.onFactions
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
    container.append(tempestEntry(state,handlers.onTempest));
    if(state.lifeNews?.length) container.append(livesPanel(state,handlers));
    if(state.ecology?.news?.length) container.append(ecologyNews(state));
    renderPulse(container, state, handlers);
    return;
  }
  renderWorld(container, state, handlers);
}

function renderWorld(container, state, handlers) {
  container.append(tempestEntry(state,handlers.onTempest));
  container.append(ensembleEntry(state,handlers.onEnsemble));
  container.append(el('button',{class:'karma-entry',id:'faction-open',onclick:()=>handlers.onFactions?.()},
    el('strong',{},'势力志'),el('span',{},(state.factionBook?.length||0)+' 方势力 ›')));
  const ready=(state.threads || []).filter(r=>r.status==='ready').length;
  const active=(state.threads || []).filter(r=>r.status!=='done').length;
  container.append(el('button',{class:'karma-entry',onclick:handlers.onLedger},
    el('strong',{},'因果簿'), el('span',{},ready?ready+' 封待回复 ›':active+' 桩未了 ›')));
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

  const spots=nearby(state);
  if(spots.length) container.append(el('div',{class:'panel-section'},
    el('h4',{},'周边见闻 · 今日'),
    ...spots.map(p=>el('button',{class:'karma-entry',onclick:()=>handlers.onExplore?.(p)},
      el('strong',{},p.dir+' · '+p.name),el('span',{},p.quote+' · 探查 ›')))));
  const activeQuests = (state.quests || []).filter(pending).sort((a,b)=>Number(b.id===state.trackedQuestId)-Number(a.id===state.trackedQuestId));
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
              nextGoal(quest)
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
      el('h4', {}, '往昔因果'),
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

export function questBook(state,handlers={},initial='all'){
  const book=el('section',{class:'quest-book'});
  const tabs=el('div',{class:'quest-tabs'});
  const list=el('div',{class:'quest-list'});
  const quests=state.quests || [];
  const groups={all:'在途',...QUEST_KINDS,ready:'待交付',closed:'已了结'};
  const select=key=>{
    for(const btn of tabs.children) btn.setAttribute('aria-pressed',String(btn.dataset.group===key));
    const shown=quests.filter(q=>key==='closed'?!pending(q):key==='ready'?q.status==='ready':pending(q)&&(key==='all'||key===q.kind));
    if(key==='closed') shown.reverse();
    else shown.sort((a,b)=>Number(b.id===state.trackedQuestId)-Number(a.id===state.trackedQuestId));
    list.replaceChildren(...shown.map(q=>renderQuestCard(q,state,handlers)));
    if(!shown.length) list.append(el('div',{class:'empty-hint'},'此卷暂无任务'));
  };
  for(const [key,label] of Object.entries(groups)){
    tabs.append(el('button',{class:'ghost small',dataset:{group:key},onclick:()=>select(key)},label));
  }
  const leads=handlers.onLead && !state.flags.dead && !state.flags.ascended?questLeads(state):[];
  if(leads.length) book.append(el('details',{class:'region-news quest-leads'},
    el('summary',{},'寻访委托 · '+leads.length+' 条线索'),
    el('p',{class:'quest-note'},'点选后将用一个正文回合打听并尝试接取，谈妥后记入任务簿。'),
    ...leads.map(lead=>el('button',{class:'ghost',onclick:()=>handlers.onLead(lead)},
      el('b',{},lead.title),el('span',{},lead.reason),
      el('span',{},lead.objectives[0].text+(lead.objectives[0].count>1?' ×'+lead.objectives[0].count:'')+' · 前往洽谈 ›')))));
  if(handlers.onSaga){
    const offers=sagaOffers(state);
    const saga=el('details',{class:'region-news saga-board'},
      el('summary',{},'九州榜 · '+offers.length+' 道令 · 本区功绩 '+(state.map.merit||0)),
      el('p',{class:'quest-note'},frontText(state)),
      el('p',{class:'quest-note'},'揭榜后自动追踪。守境成败影响道路，完成可得本区功绩 2 点。'),
      ...offers.map(a=>el('button',{class:'ghost',dataset:{offer:a.key},onclick:()=>handlers.onSaga(a)},
        el('b',{},a.title+' · '+a.steps.length+' 环'+(a.days?' · 限 '+a.days+' 日':'')),
        el('span',{},a.desc),el('span',{},questRewardText(sagaRewards(a))+' · 揭榜 ›'))));
    book.append(saga);
  }
  book.append(tabs,list);
  select(initial);
  return book;
}

function renderQuests(container, state, handlers = {}) {
  container.append(el('h4',{class:'right-title'},'仙途任务簿'),questBook(state,handlers));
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

  container.append(el('h4', { class: 'right-title' }, '势力声望'),
    el('button',{class:'ghost small',onclick:()=>handlers.onFactions?.()},'查看势力志'));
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
              el('button',{class:'ghost small',onclick:()=>handlers.onFactions?.(faction.name)},faction.name),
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

}

function renderQuestCard(quest,state,handlers) {
  const live=pending(quest);
  const pinned=quest.id===state.trackedQuestId;
  const destination=questDestination(state,quest);
  const days=quest.deadline?quest.deadline-questDay(state):null;
  const progress=quest.objectives?.length?Math.round(100*quest.objectives.reduce((v,o)=>v+(o.done?1:o.type?(o.progress||0)/o.count:0),0)/quest.objectives.length):null;
  const button=(label,action)=>el('button',{class:'ghost small',dataset:{questAction:action},onclick:()=>handlers.onQuest?.(quest,action)},label);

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
      el('span', { class: 'quest-title' }, (pinned?'◆ ':'')+quest.title),
      quest.faction ? el('span', { class: 'tag mini' }, quest.faction) : null,
      el('span', { class: `tag mini quest-status ${statusKind}` }, quest.arc && quest.status==='ready'?'待了结':QUEST_STATUS[quest.status] || '进行中')
    ),
    quest.desc ? el('div', { class: 'quest-desc' }, quest.desc) : null,
    quest.npc?el('div',{class:'quest-note'},'委托人 · '+quest.npc):null,
    live && days!==null?el('div',{class:days<=3?'quest-urgent':'quest-note'},'期限 · 余 '+days+' 日'):null,
    live && progress!==null?el('progress',{max:100,value:progress,'aria-label':'任务进度 '+progress+'%' }):null,
    (quest.objectives || []).length
      ? el(
          'div',
          { class: 'quest-objectives' },
          ...quest.objectives.map((objective) =>
            el(
              'div',
              { class: `quest-objective ${objective.done ? 'done' : ''}` },
              el('span', { class: 'quest-check' }, objective.done ? '✓' : '○'),
              objectiveLabel(objective)
            )
          )
        )
      : null,
    rewards ? el('div', { class: 'quest-rewards' }, `奖励：${rewards}`) : null,
    quest.feedback?el('div',{class:'quest-note'},quest.feedback):null,
    quest.note ? el('div', { class: 'quest-note' }, quest.note) : null,
    live?el('div',{class:'quest-actions'},
      button(pinned?'取消追踪':'置顶追踪','track'),
      destination?button('舆图 · '+destination,'route'):null,
      ...(quest.arc?sagaChoices(state,quest).map(([key,label])=>button(label,key)):[]),
      !quest.arc && quest.status==='ready'?button('交付任务','deliver'):null,
      quest.kind!=='main'?button('放弃','abandon'):null):null
  );
}

function renderAchievements(container, state, handlers = {}) {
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

  if(!state.ending && (state.flags?.dead||state.flags?.ascended)){
    container.append(el('button',{class:'primary',onclick:handlers.onRetryEnding},'重试终章与传承结算'));
  }
  container.append(daoPanel(state,handlers));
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

function renderPulse(container, state, handlers) {
  const entries = (state.worldPulse || []).slice().reverse();
  const done=entries.some(e=>e.ai && e.turn===state.turn);
  const button=el('button',{class:'ghost small',onclick:async()=>{
    button.disabled=true;
    button.textContent='推演中…';
    try { await handlers.onWorldNews(); }
    finally { button.disabled=false; button.textContent='推演风云'; }
  }},'推演风云');
  container.append(el('div',{class:'news-heading'},
    el('h4',{class:'right-title'},`世界动态 ${entries.length}`),
    done ? el('small',{},'本回合已推演') : handlers.onWorldNews ? button : null));
  const reports=bulletin(state);
  const tales=(state.ensemble?.chronicle||[]).slice().reverse();
  if(reports.length) container.append(el('details',{class:'field-guide regional-feed'},
    el('summary',{},'本旬地讯 · '+reports.length+' 处'),
    ...reports.map(({node,event})=>el('article',{},
      el('small',{},node.name+' · '+event.title+' · 余 '+event.remaining+' 日'),el('div',{},event.effect)))));
  if(tales.length) container.append(el('details',{class:'field-guide rumor-feed'},
    el('summary',{},'修士传闻 · '+tales.length+' 则'),
    ...tales.map(t=>el('article',{},el('small',{},t.date),el('div',{},t.text)))));
  if (!entries.length) {
    if(reports.length || tales.length) return;
    container.append(
      el('div', { class: 'empty-hint' }, '四海尚静。你行走修行之际，远方的消息会陆续传来。')
    );
    return;
  }
  const list = el('div', { class: 'timeline-list' });
  for (const entry of entries) {
    const prior=entry.parentId && entries.find(e=>e.id===entry.parentId);
    list.append(
      el(
        'div',
        { class: `timeline-item ${entry.ai?'news-story ':''}kind-${entry.kind || 'world'}` },
        el(
          'div',
          { class: 'timeline-head' },
          el('span', { class: 'tag mini' }, PULSE_KINDS[entry.kind] || '见闻'),
          entry.location ? el('span', { class: 'timeline-time' }, entry.location) : null,
          el('span', { class: 'timeline-time' }, `第 ${entry.turn} 回合`)
        ),
        entry.ai ? el('strong',{},entry.title) : null,
        el('div', { class: 'timeline-text' }, entry.text),
        entry.ai ? el('small',{},'AI 推演 · '+entry.source) : null,
        entry.clue ? el('div',{class:'news-clue'},'可追查 · '+entry.clue) : null,
        prior ? el('details',{},el('summary',{},'前情 · 第'+prior.turn+'回合'),prior.text) : null
      )
    );
  }
  container.append(list);
}

function livesPanel(state,handlers){
  const rows=(state.lifeNews||[]).slice().reverse();
  const box=el('details',{class:'field-guide lives-panel'},
    el('summary',{},'众生行迹 · '+rows.length+(rows.length?'':' · 每旬更新')));
  if(!rows.length) box.append(el('article',{},'每月初十、二十、三十，修士依身世、所在和交情行事。'));
  for(const r of rows){
    const persons=r.people.map(name=>state.npcs.find(n=>n.name===name)).filter(Boolean);
    box.append(el('article',{},el('small',{},[r.date,r.location,r.kind].filter(Boolean).join(' · ')),
      el('div',{},r.text),...persons.map(n=>el('button',{class:'text-btn',onclick:()=>handlers.onOpenNpc?.(n)},n.name+' ›'))));
  }
  return box;
}

function renderNpcs(container, state, handlers = {}) {
  const npcs = state.npcs || [];
  container.append(el('h4', { class: 'right-title' }, `人物志 ${npcs.length}`));
  const search=el('input',{type:'search',class:'input',placeholder:'搜索姓名、称呼、关系或所在地', 'aria-label':'搜索人物'});
  const only=el('input',{type:'checkbox'});
  const groups=el('div',{class:'roster-groups'});
  const thisTurn=n=>n.turnLife?.turn===state.turn;
  const done=n=>thisTurn(n)&&n.turnLife.status!=='失败';
  const count=npcs.filter(done).length;
  container.append(search,el('label',{class:'checkbox-field'},only,'仅看本轮演化人物（'+count+'）'),groups,livesPanel(state,handlers));
  const opened=new Map();
  function render(){
    groups.replaceChildren();
    const query=search.value.trim().toLowerCase();
    const matches=n=>[n.name,n.alias,n.identity,n.relationship,n.location,n.faction].some(x=>x&&String(x).toLowerCase().includes(query));
    function group(title,rows,card,expand=false){
      const list=rows.filter(matches);
      if((query||only.checked)&&!list.length) return;
      const section=el('details',{class:'roster-section',open:query||only.checked?true:opened.get(title)??expand},
        el('summary',{},title+'（'+list.length+'）'),
        el('div',{class:'npc-list'},...list.map(card)));
      section.ontoggle=()=>{if(!query&&!only.checked&&section.isConnected) opened.set(title,section.open);};
      groups.append(section);
    }
    if(!only.checked) group('主角',[state],()=>el('div',{class:'npc-note'},[state.name,realmTitle(state.player),state.location].join(' · ')));
    const filtered=npcs.filter(n=>!only.checked||done(n));
    const here=filtered.filter(n=>living(n)&&present(state,n)).sort((a,b)=>Number(!!b.companion)-Number(!!a.companion));
    group('在场人物',here,card,true);
    group('离场人物',filtered.filter(n=>living(n)&&!present(state,n)),card,!here.length);
    group('已故人物',filtered.filter(n=>!living(n)),card);
    if(!only.checked) group('妖兽与灵兽',state.beasts||[],n=>el('button',{class:'npc-item',onclick:()=>handlers.onOpenBeast?.(n)},[n.name,n.species,n.location].filter(Boolean).join(' · ')));
    if(!groups.children.length) groups.append(el('div',{class:'empty-hint'},'暂无符合条件的人物。'));
  }
  search.oninput=render;
  only.onchange=render;
  render();
  function card(npc){
    const relation = npc.relationship || '陌生';
    const kind = npcRelationKind(relation);
    const affinity = npcAffinity(npc);
    const meta = [npc.realm, npc.identity].filter(Boolean).join(' · ') || '来历不明';
    const traits = npcTraitNames(npc);
    return el(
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
              el('div', { class: 'npc-name' }, npc.name+((state.quests||[]).some(q=>q.npc===npc.name && q.status==='ready')?' · 可交付':(state.quests||[]).some(q=>q.npc===npc.name && pending(q))?' · 委托':'')),
              npc.companion ? el('span', { class: 'npc-companion' }, '同行') : null
            ),
            el(
              'div',
              { class: 'npc-sub' },
              `${meta} · 好感 ${affinity}${traits.length ? ` · ${traits[0]}` : ''}`
            )
          ),
          el('span', { class: `tag mini rel-${kind}` }, relation)
        ),
        el('div',{class:'npc-plan'},lifePlan(npc,state.time)),
        el('small',{class:'roster-state'},[sceneLocation(state,npc),thisTurn(npc)?'本轮 · '+npc.turnLife.status:''].filter(Boolean).join(' · ')),
        npc.destiny?.episode?.text || npc.note ? el('div', { class: 'npc-note' }, npc.destiny?.episode?.text || npc.note) : null
      );
  }
}

function renderBeasts(container, state, handlers = {}) {
  const beasts = state.beasts || [];
  const pets=beasts.filter(b=>b.status==='bonded'&&b.kind==='spirit');
  if(pets.length) {
    const list=el('div',{class:'eco'},el('strong',{},'灵兽养成 · '+pets.length));
    for(const pet of pets) list.append(el('div',{class:'eco-row'},
      el('span',{},pet.name,el('small',{},petText(pet))),
      el('button',{class:'ghost small',onclick:()=>handlers.onOpenBeast?.(pet)},'养成')));
    container.append(list);
  }
  const forge=el('details',{class:'eco'},el('summary',{},'分身与尸傀 · 遗骸 '+(state.player.husks?.length||0)+'/8'),
    el('p',{},'追踪野生妖兽，实战击败后选择「收招离去」取得遗骸。每具遗骸只能炼制一次。'),
    el('small',{},'灵石 '+state.player.stones+' · 一阶妖丹 '+(state.inventory.find(r=>r.id==='beast_core')?.qty||0)));
  for(const row of workshop(state)){
    forge.append(el('div',{class:'eco-row'},el('span',{},row.name,el('small',{},row.desc)),
      el('button',{class:'ghost small',disabled:!!row.blocked,onclick:()=>handlers.onSummonCraft?.(row)},row.blocked|| (row.body?'炼制':'参悟'))));
  }
  if(state.player.husks?.length) forge.append(el('button',{class:'ghost small',onclick:()=>handlers.onDiscardHusk?.(state.player.husks[0])},'舍弃最早遗骸 · '+state.player.husks[0].name));
  container.append(forge,ecologyPanel(state,handlers));
  container.append(el('h4', { class: 'right-title' }, `灵兽与傀儡 ${beasts.length}`));
  const guide=el('details',{class:'field-guide'},el('summary',{},'万妖谱 · 六种妖兽'));
  for (const [name,tip] of fieldGuide) {
    guide.append(el('article',{},el('strong',{},name),el('small',{},lineageText({name})),el('div',{},tip)));
  }
  container.append(guide);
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
  const total = memoryCount(state) + state.memory.archive.length;
  container.append(el('h4', {class:'right-title'}, '忆海 · ' + total));
  if (!total) {
    container.append(el('div', {class:'empty-hint'}, '尚未留下值得铭记的旧事。'));
    return;
  }
  const search = el('input', {type:'search',class:'input',placeholder:'搜旧事、地点或知情人','aria-label':'搜索忆海'});
  const content = el('div');
  const origin=originMemory(state);
  const sections = [...MEMORY_SECTIONS,{key:'archive',label:'旧卷'}];
  function draw() {
    const term = search.value.trim().toLowerCase();
    content.replaceChildren();
    if(origin && ('今生身世 '+origin).toLowerCase().includes(term)){
      content.append(el('section',{class:'panel-section memory-section origin-memory'},
        el('h4',{},'今生身世'),
        el('div',{class:'memory-item pinned'},el('div',{class:'memory-main'},
          el('div',{class:'memory-text',style:'white-space:pre-line'},origin),
          el('div',{class:'memory-meta'},'永久保留 · 不占铭记名额')))));
    }
    for (const {key,label} of sections) {
      const rows = state.memory[key].filter(m=>[m.text,m.location,...(m.witnesses || [])]
        .some(value=>value?.toLowerCase().includes(term)))
        .reverse().sort((a,b)=>Number(Boolean(b.pinned))-Number(Boolean(a.pinned)));
      if (!rows.length) continue;
      const list = el('div',{class:'memory-list'});
      for (const m of rows) {
        const closed = m.closedTurn != null;
        const meta = ['第 ' + m.turn + ' 回合',m.location,
          closed ? '第 ' + m.closedTurn + ' 回合已了结' : '',
          m.witnesses?.length ? '知情：' + m.witnesses.join('、') : ''].filter(Boolean);
        list.append(el('div',{class:'memory-item memory-' + m.kind + (m.pinned ? ' pinned' : '')},
          el('div',{class:'memory-main'},
            el('div',{class:'memory-text'},m.text),
            el('div',{class:'memory-meta'},meta.join(' · ')),
            el('div',{class:'memory-tools'},
              el('button',{class:'ghost small',onclick:()=>handlers.onPinMemory?.(key,m.id)},m.pinned?'取消铭记':'铭记'),
              !closed && m.kind !== 'event' ? el('button',{class:'ghost small',
                onclick:()=>handlers.onResolveMemory?.(m)},m.kind === 'promise' ? '已履约':'已揭晓') : null)),
          el('button',{class:'memory-forget',title:'从记忆中抹去','aria-label':'抹去此条记忆',
            onclick:()=>handlers.onForgetMemory?.(key,m.id)},'×')));
      }
      const archive = key === 'archive';
      content.append(el(archive?'details':'div',{class:'panel-section memory-section',open:archive && Boolean(term)},
        el(archive?'summary':'h4',{},label + ' ' + rows.length),list));
    }
    if (!content.children.length) content.append(el('p',{class:'empty-hint'},'未找到相关旧事。'));
  }
  container.append(search,el('p',{class:'memory-meta'},'最多铭记 ' + PIN_LIMIT + ' 条，优先带入正文。已了结的承诺与伏笔可在旧卷查看。'),content);
  search.addEventListener('input',draw);
  draw();
}

function infoRow(label, value) {
  return el('div', { class: 'info-row' }, el('span', {}, label), el('b', {}, value));
}
