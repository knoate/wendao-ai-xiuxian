import {stoneText} from '../game/mythic.js';
import { el } from '../util/dom.js';
import { dangerLabel } from '../game/map.js';
import {
  CAVE_FIELD_DAYS, fieldWait, fieldSpeed,
  CAVE_ROOMS,
  CAVE_ROOM_MAX,
  CAVE_VEINS,
  caveAlchemyBonus,
  caveBreakthroughBonus,
  caveCultivationMultiplier,
  caveDefenseBreakdown,
  caveDefenseLabel,
  caveDefenseScore,
  caveFieldStatus,
  caveFieldYield,
  caveForgeBonus,
  caveRoomCost,
  normalizeCave
} from '../game/cave.js';
import {
  caveRaidInfo,
  checkCaveRaid,
  caveSiteInfo,
  exploreCave,
  harvestCaveField,
  plantCaveField,
  renameCave,
  startClosedCultivation,
  upgradeCaveRoom
} from '../game/cave-actions.js';
import { countItem } from '../game/state.js';
import { stageNeed } from '../game/stats.js';
import { openModal, forceClose, toast, promptDialog } from './modal.js';

const TABS = [
  ['overview', '总览'],
  ['rooms', '设施'],
  ['field', '灵田'],
  ['defense', '防御'],
  ['history', '纪事']
];

const CULTIVATE_DAYS = [3, 7, 15, 30];

function statCard(label, value, hint = '') {
  return el(
    'div',
    { class: 'cave-stat' },
    el('span', { class: 'cave-stat-label' }, label),
    el('b', { class: 'cave-stat-value' }, value),
    hint ? el('span', { class: 'cave-stat-hint' }, hint) : null
  );
}

function progressBar(percent) {
  return el(
    'div',
    { class: 'bar-track' },
    el('div', { class: 'bar-fill exp', style: `width:${Math.max(0, Math.min(100, percent))}%` })
  );
}

export function openCave({ state, onChanged, onEncounter, onNarrate } = {}) {
  if (!state) return;
  let tab = 'overview';
  let cultivateDays = 7;

  const narrate = (messages, kind = 'info') => {
    for (const message of messages || []) onNarrate?.(message, kind);
  };

  const afterChange = () => {
    onChanged?.();
    render();
  };

  const renderOverview = (cave) => {
    const multiplier = caveCultivationMultiplier(state);
    const field = caveFieldStatus(state);
    const recent = [...(cave.history || [])].slice(-3).reverse();
    const stage = Math.max(1, stageNeed(state.player));
    const planned = Math.max(
      1,
      Math.round(stage * cultivateDays * 0.035 * multiplier)
    );
    const plannedPercent = Math.max(1, Math.round((planned / stage) * 100));

    return el(
      'div',
      { class: 'form cave-page' },
      el(
        'div',
        { class: 'cave-stats' },
        statCard('修炼加成', `+${Math.round((multiplier - 1) * 100)}%`, '闭关所得'),
        statCard('突破加成', `+${caveBreakthroughBonus(state)}%`, '冲击瓶颈'),
        statCard('炼丹加成', `+${(caveAlchemyBonus(state) * 100).toFixed(1)}%`, '额外成丹'),
        statCard('炼器加成', `+${(caveForgeBonus(state) * 100).toFixed(1)}%`, '高品质'),
        statCard(
          '灵田',
          `${cave.rooms.field} 阶`,
          field.state === 'mature' ? '可收获' : `基础 ${caveFieldYield(state)} 株`
        ),
        statCard('防御', `${caveDefenseScore(state)}`, caveDefenseLabel(caveDefenseScore(state)))
      ),
      el(
        'div',
        { class: 'cave-block' },
        el('h4', {}, '闭关修炼'),
        el(
          'p',
          { class: 'cave-note' },
          '闭关会推进时间、消耗灵石维持聚灵阵，期间灵田照常生长，也可能遭遇劫掠。'
        ),
        el(
          'div',
          { class: 'cave-duration' },
          ...CULTIVATE_DAYS.map((days) =>
            el(
              'button',
              {
                class: `ghost small ${cultivateDays === days ? 'active' : ''}`,
                onclick: () => {
                  cultivateDays = days;
                  render();
                }
              },
              `${days} 日`
            )
          )
        ),
        el(
          'div',
          { class: 'cave-close-info' },
          el('span', {}, `耗灵石 ${cultivateDays} 枚`),
          el('span', {}, `预计修为 +${planned}（约当前层 ${plannedPercent}%）`)
        ),
        el(
          'button',
          {
            class: 'primary',
            disabled: Boolean(state.flags?.dead || state.flags?.ascended),
            onclick: () => {
              const result = startClosedCultivation(state, cultivateDays);
              if (!result.ok) {
                toast(result.message, 'warn', 3500);
                return;
              }
              toast(`闭关 ${result.days} 日，修为 +${result.expGain}`, 'success', 4200);
              narrate(result.messages, result.raid && !result.raid.success ? 'warn' : 'info');
              afterChange();
            }
          },
          '开始闭关'
        )
      ),
      el(
        'div',
        { class: 'cave-block' },
        el('h4', {}, '灵田'),
        el(
          'p',
          { class: 'cave-note' },
          field.state === 'empty'
            ? '灵田空着，可播下凝露草种子。'
            : field.state === 'growing'
              ? `灵草生长中，还需 ${fieldWait(field)}。`
              : `灵草已经成熟，预计可收 ${field.yield} 株以上。`
        ),
        el(
          'div',
          { class: 'cave-actions' },
          field.state === 'empty'
            ? el(
                'button',
                {
                  class: 'ghost small',
                  onclick: () => {
                    const result = plantCaveField(state);
                    toast(result.message, result.ok ? 'success' : 'warn');
                    if (result.ok) afterChange();
                  }
                },
                `播种（凝露草×1，持有 ${countItem(state, 'spirit_herb')}）`
              )
            : null,
          field.state === 'mature'
            ? el(
                'button',
                {
                  class: 'primary',
                  onclick: () => {
                    const result = harvestCaveField(state);
                    toast(result.message, result.ok ? 'success' : 'warn');
                    if (result.ok) afterChange();
                  }
                },
                '收获灵田'
              )
            : null,
          el('button', { class: 'ghost small', onclick: () => { tab = 'field'; render(); } }, '查看灵田')
        )
      ),
      el(
        'div',
        { class: 'cave-block' },
        el('h4', {}, '最近纪事'),
        recent.length
          ? el(
              'div',
              { class: 'cave-history' },
              ...recent.map((entry) => el('div', { class: 'cave-history-item' }, entry.text))
            )
          : el('p', { class: 'muted' }, '洞府初立，尚无纪事。')
      )
    );
  };

  const renderRooms = (cave) => {
    const wrap = el('div', { class: 'form cave-page' });
    for (const room of CAVE_ROOMS) {
      const level = cave.rooms[room.id] || 0;
      const cost = caveRoomCost(room.id, level);
      const maxed = level >= CAVE_ROOM_MAX;
      const enough =
        !maxed &&
        (state.player.stones || 0) >= cost.stones &&
        countItem(state, 'spirit_herb') >= cost.spirit_herb &&
        countItem(state, 'beast_core') >= cost.beast_core;
      wrap.append(
        el(
          'div',
          { class: 'cave-room' },
          el(
            'div',
            { class: 'cave-room-main' },
            el(
              'div',
              { class: 'cave-room-head' },
              el('b', {}, room.name),
              el('span', { class: 'tag mini' }, `${level} / ${CAVE_ROOM_MAX} 阶`),
              maxed ? el('span', { class: 'tag mini on' }, '已至顶阶') : null
            ),
            el('div', { class: 'cave-note' }, room.desc),
            el(
              'div',
              { class: 'cave-room-effect' },
              `当前：${level ? room.effect(level) : '尚未修建'}${
                maxed ? '' : `　下一阶：${room.effect(level + 1)}`
              }`
            )
          ),
          el(
            'div',
            { class: 'cave-room-side' },
            maxed
              ? el('span', { class: 'tag mini on' }, '圆满')
              : el(
                  'div',
                  { class: 'cave-cost' },
                  el(
                    'span',
                    { class: `tag mini ${(state.player.stones || 0) >= cost.stones ? '' : 'warn'}` },
                    `灵石 ${stoneText(state.player)}/${cost.stones}`
                  ),
                  cost.spirit_herb
                    ? el(
                        'span',
                        {
                          class: `tag mini ${
                            countItem(state, 'spirit_herb') >= cost.spirit_herb ? '' : 'warn'
                          }`
                        },
                        `凝露草 ${countItem(state, 'spirit_herb')}/${cost.spirit_herb}`
                      )
                    : null,
                  cost.beast_core
                    ? el(
                        'span',
                        {
                          class: `tag mini ${
                            countItem(state, 'beast_core') >= cost.beast_core ? '' : 'warn'
                          }`
                        },
                        `妖丹 ${countItem(state, 'beast_core')}/${cost.beast_core}`
                      )
                    : null
                ),
            maxed
              ? null
              : el(
                  'button',
                  {
                    class: 'ghost small',
                    disabled: !enough,
                    title: enough ? '' : '材料或灵石不足',
                    onclick: () => {
                      const result = upgradeCaveRoom(state, room.id);
                      toast(result.message, result.ok ? 'success' : 'warn');
                      if (result.ok) {
                        narrate([result.message], 'info');
                        afterChange();
                      }
                    }
                  },
                  `升至 ${level + 1} 阶`
                )
          )
        )
      );
    }
    return wrap;
  };

  const renderField = (cave) => {
    const status = caveFieldStatus(state);
    const fieldLevel = cave.rooms.field || 0;
    const base = caveFieldYield(state);
    return el(
      'div',
      { class: 'form cave-page' },
      el(
        'div',
        { class: 'cave-block' },
        el('h4', {}, `灵田 · ${fieldLevel} 阶`),
        el(
          'p',
          { class: 'cave-note' },
          `${fieldSpeed(state)>1?'掌天瓶催熟 ×500，约 1 小时可采收':'灵田每 '+CAVE_FIELD_DAYS+' 日成熟一次'}，基础产量 ${base} 株，种植熟练度会额外提高收获。`
        ),
        status.state === 'empty'
          ? el(
              'div',
              { class: 'cave-actions' },
              el('span', { class: 'muted' }, `灵田空置 · 凝露草种子 ${countItem(state, 'spirit_herb')} 株`),
              el(
                'button',
                {
                  class: 'primary',
                  disabled: countItem(state, 'spirit_herb') < 1,
                  onclick: () => {
                    const result = plantCaveField(state);
                    toast(result.message, result.ok ? 'success' : 'warn');
                    if (result.ok) afterChange();
                  }
                },
                '播种'
              )
            )
          : el(
              'div',
              { class: 'cave-field-progress' },
              el(
                'div',
                { class: 'cave-field-head' },
                el('span', {}, status.state === 'mature' ? '已成熟' : `生长中 · 还需 ${fieldWait(status)}`),
                el('span', {}, `${Math.min(CAVE_FIELD_DAYS, status.elapsed)} / ${CAVE_FIELD_DAYS} 日`)
              ),
              progressBar((Math.min(CAVE_FIELD_DAYS, status.elapsed) / CAVE_FIELD_DAYS) * 100),
              el(
                'div',
                { class: 'cave-actions' },
                el('span', { class: 'muted' }, `预计产量 ${status.yield} 株以上`),
                status.state === 'mature'
                  ? el(
                      'button',
                      {
                        class: 'primary',
                        onclick: () => {
                          const result = harvestCaveField(state);
                          toast(result.message, result.ok ? 'success' : 'warn');
                          if (result.ok) {
                            narrate([result.message], 'success');
                            afterChange();
                          }
                        }
                      },
                      '收获'
                    )
                  : el('button', { class: 'ghost small', disabled: true }, '尚未成熟')
              )
            )
      ),
      el(
        'div',
        { class: 'cave-block' },
        el('h4', {}, '说明'),
        el(
          'p',
          { class: 'cave-note' },
          '灵田按剧情日期生长，赶路、闭关、等待都会让灵草成熟；成熟后需回洞府收获，久不收获也不会消失。'
        )
      )
    );
  };

  const renderDefense = (cave) => {
    const breakdown = caveDefenseBreakdown(state) || { parts: [], total: 0 };
    const raid = caveRaidInfo(state);
    const bonded = (state.beasts || []).filter((beast) => beast?.status === 'bonded');
    return el(
      'div',
      { class: 'form cave-page' },
      el(
        'div',
        { class: 'cave-block' },
        el(
          'div',
          { class: 'cave-defense-head' },
          el('h4', {}, '洞府防御'),
          el('span', { class: 'cave-defense-score' }, `${breakdown.total} · ${caveDefenseLabel(breakdown.total)}`)
        ),
        breakdown.parts.length
          ? el(
              'div',
              { class: 'cave-defense-parts' },
              ...breakdown.parts.map((part) =>
                el('span', { class: 'tag mini' }, `${part.label} +${part.value}`)
              )
            )
          : el('p', { class: 'muted' }, '尚未布置任何防御。'),
        el(
          'p',
          { class: 'cave-note' },
          '聚灵阵、禁制陷阱、兽栏与驻守的灵兽傀儡都会提高防御；修为越高，镇守洞府也越稳。'
        )
      ),
      el(
        'div',
        { class: 'cave-block' },
        el('h4', {}, '驻守'),
        bonded.length
          ? el(
              'div',
              { class: 'tag-list' },
              ...bonded.map((beast) =>
                el(
                  'span',
                  { class: 'tag mini' },
                  `${beast.name}（${beast.kind === 'puppet' ? '傀儡' : '灵兽'}）`
                )
              )
            )
          : el('p', { class: 'muted' }, '尚无认主的灵兽或傀儡驻守。')
      ),
      el(
        'div',
        { class: 'cave-block' },
        el('h4', {}, '劫掠'),
        el(
          'p',
          { class: 'cave-note' },
          raid
            ? raid.wait > 0
              ? `距下次可能来犯还有约 ${raid.wait} 日。上次：${raid.lastRaidResult || '平安无事'}。`
              : `洞府已久无动静，随时可能有人来犯。上次：${raid.lastRaidResult || '平安无事'}。`
            : '尚未开辟洞府。'
        ),
        el(
          'div',
          { class: 'cave-actions' },
          el('button', { class: 'ghost small', onclick: () => { tab = 'rooms'; render(); } }, '去加固设施')
        )
      )
    );
  };

  const renderHistory = (cave) => {
    const entries = [...(cave.history || [])].reverse();
    return el(
      'div',
      { class: 'form cave-page' },
      entries.length
        ? el(
            'div',
            { class: 'cave-history' },
            ...entries.map((entry) =>
              el(
                'div',
                { class: 'cave-history-item' },
                el('span', { class: 'cave-history-day' }, `第 ${entry.day} 日`),
                el('span', {}, entry.text)
              )
            )
          )
        : el('div', { class: 'empty-hint' }, '洞府尚无纪事。')
    );
  };

  const renderExplore = () => {
    const site = caveSiteInfo(state);
    if (!site) {
      return el(
        'div',
        { class: 'form cave-page' },
        el(
          'div',
          { class: 'cave-block' },
          el('h4', {}, '寻觅洞府'),
          el(
            'p',
            { class: 'cave-note' },
            '需身处山野、秘境或遗迹，才能寻找废弃洞府。找到后需破开残存禁制，方可占据灵脉、开府立基。'
          ),
          el('p', { class: 'muted' }, `当前位置：${state.location || '未知之地'}`)
        )
      );
    }
    const vein = CAVE_VEINS[site.vein - 1];
    return el(
      'div',
      { class: 'form cave-page' },
      el(
        'div',
        { class: 'cave-explore' },
        el(
          'div',
          { class: 'cave-explore-head' },
          el('h4', {}, `${site.node.name} · 废弃洞府`),
          el('span', { class: 'tag mini' }, `危险 ${dangerLabel(site.danger)}`)
        ),
        el(
          'p',
          { class: 'cave-note' },
          site.node.desc || '一处被藤蔓与碎石掩住的旧洞府，残存禁制仍在暗处明灭。'
        ),
        el(
          'div',
          { class: 'cave-explore-stats' },
          statCard('探查成功率', `${site.chance}%`, '修为越高越稳'),
          statCard('灵脉预估', `${vein.name}以上`, '占据后确定'),
          statCard('可能收获', '灵石 · 灵草 · 妖丹', '洞府旧藏')
        ),
        el(
          'p',
          { class: 'cave-note' },
          '探查失败会受伤，并可能惊动守洞妖兽。伤势过重时不宜强行探查。'
        ),
        el(
          'button',
          {
            class: 'primary',
            onclick: () => {
              const result = exploreCave(state);
              if (!result.ok) {
                toast(result.message, 'warn', 3500);
                return;
              }
              onChanged?.();
              narrate(result.messages, result.claimed ? 'success' : 'warn');
              if (result.claimed) {
                toast('洞府已开辟', 'success', 3200);
                tab = 'overview';
                render();
              } else if (result.encounter) {
                forceClose();
                window.setTimeout(() => onEncounter?.(result.encounter), 180);
              } else {
                toast(result.messages[0], 'warn', 4200);
                render();
              }
            }
          },
          '探查洞府'
        )
      )
    );
  };

  const renderOwned = (cave) => {
    const node = (state.map?.nodes || []).find((item) => item.id === cave.nodeId);
    const head = el(
      'div',
      { class: 'cave-head' },
      el(
        'div',
        { class: 'cave-head-main' },
        el(
          'div',
          { class: 'cave-head-title' },
          el('b', {}, cave.name),
          el('span', { class: 'tag mini' }, CAVE_VEINS[cave.vein - 1].name),
          el('span', { class: 'tag mini' }, caveDefenseLabel(caveDefenseScore(state)))
        ),
        el(
          'div',
          { class: 'cave-note' },
          `所在：${node?.name || '未知之地'} · 第 ${cave.claimedAtTurn || 0} 回合开辟`
        )
      ),
      el(
        'button',
        {
          class: 'ghost small',
          onclick: async () => {
            const next = await promptDialog({
              title: '洞府改名',
              label: '洞府名称',
              value: cave.name
            });
            if (!next) return;
            const result = renameCave(state, next);
            toast(result.message, result.ok ? 'success' : 'warn');
            if (result.ok) afterChange();
          }
        },
        '改名'
      )
    );

    const tabsEl = el(
      'div',
      { class: 'cave-tabs' },
      ...TABS.map(([id, label]) =>
        el(
          'button',
          {
            class: `ghost small cave-tab ${tab === id ? 'active' : ''}`,
            onclick: () => {
              tab = id;
              render();
            }
          },
          label
        )
      )
    );

    let content;
    if (tab === 'rooms') content = renderRooms(cave);
    else if (tab === 'field') content = renderField(cave);
    else if (tab === 'defense') content = renderDefense(cave);
    else if (tab === 'history') content = renderHistory(cave);
    else content = renderOverview(cave);

    return el('div', { class: 'form cave-page' }, head, tabsEl, content);
  };

  const openingRaid = checkCaveRaid(state);
  if (openingRaid) {
    const kind = openingRaid.success ? 'info' : 'warn';
    narrate(openingRaid.messages, kind);
    toast(openingRaid.messages[0], openingRaid.success ? 'success' : 'warn', 5000);
    onChanged?.();
  }

  const render = () => {
    const cave = normalizeCave(state.cave);
    state.cave = cave;
    const body = cave.owned ? renderOwned(cave) : renderExplore();
    const footer = el(
      'div',
      { class: 'modal-actions' },
      el(
        'span',
        { class: 'cave-foot-hint' },
        cave.owned ? '洞府收益与剧情时间同步，离线期间也会发生劫掠。' : '洞府独立于每个存档。'
      ),
      el('button', { class: 'ghost', onclick: () => forceClose() }, '关闭')
    );
    openModal({
      title: cave.owned ? `洞府 · ${cave.name}` : '洞府 · 寻觅',
      body,
      footer,
      width: '860px'
    });
  };

  render();
}
