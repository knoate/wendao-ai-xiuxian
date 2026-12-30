import { arrayPlan } from '../game/runes.js';
import { setLiteEffects } from './battle-quality.js';
import { finisher, follows, FLOW_MAX } from '../game/battle-flow.js';
import { practicedSkill, practiceOf, domainBonus } from '../game/skill-practice.js';
import { playSequence } from './skill-sequence.js';
import { mechanismText } from '../game/skill-design.js';
import { TRIALS, trialEnemy, objective, victoryOptions } from '../game/battle-trials.js';
import { paths, choosePath, companions } from '../game/battle-paths.js';
import { el } from '../util/dom.js';
import {
  ROOT_ELEMENTS,
  attackOf,
  agilityOf,
  defenseOf,
  encounterTier,
  getItemDef,
  makeEnemy,
  maxHp,
  realmTitle,
  staminaOf
} from '../game/stats.js';
import { CHECK_LEVELS } from '../game/dice.js';
import {
  effectForSkill, getSkillDef,
  activeSkillEntries,
  sandboxSkillEntries,
  sandboxPassiveEntries,
  skillCooldown,
  skillGrowthText,
  skillRole,
  skillTarget,
  skillSignature,
  skillVariant,
  swordFormation,
  SKILL_ROLE_LABELS,
  SKILL_TARGET_LABELS,
  SKILL_SIGNATURE_LABELS,
  SKILL_VARIANT_LABELS
} from '../game/skills.js';
import {
  battleCost, enemyIntent, previewStrike, interruptBlock, interruptCost, battleTools,
  createBattle,
  battleAction,
  cooldownRemaining,
  finishBattle,
  fleeChance,
  statusList
} from '../game/battle.js';
import { inventoryList, spendStamina } from '../game/state.js';
import { normalizeNpcSkills, npcEnemyFor } from '../game/npcs.js';
import { isMuted, play as playSfx, playSkillVisual, toggleMuted } from '../sfx.js';
import { openModal, forceClose, toast } from './modal.js';
import { playSkillPixelFx, skillImpactProfile } from './pixel-fx.js';

// 采样一帧耗时中位数，用于判断特效播放期间是否掉帧
const MOUNT_SLOT_ORDER = [
  'topbar',
  'arena',
  'groups',
  'log',
  'test',
  'passive',
  'result',
  'items',
  'commands',
  'hint'
];

function checkCard(check) {
  const level = CHECK_LEVELS.find((item) => item.id === check.level) || CHECK_LEVELS[2];
  const sign = check.modifier >= 0 ? '+' : '-';
  const damageText = check.damage ? `造成 ${check.damage} 点伤害` : level.success ? '未造成伤害' : '未能得手';
  return el(
    'div',
    { class: 'battle-check', style: `border-left:3px solid ${level.color}` },
    el(
      'div',
      { class: 'battle-check-head' },
      el('span', { style: `color:${level.color}` }, `> EVENT_INIT: ${check.title || '斗法判定'}`),
      el('span', { class: 'battle-check-realm' }, `[${check.attackerTitle || '—'}]`)
    ),
    el(
      'div',
      { class: 'battle-check-body' },
      el(
        'div',
        {},
        el('span', { class: 'dim' }, '动作：'),
        `${check.action} vs ${check.targetName || '目标'}`
      ),
      el(
        'div',
        {},
        el('span', { class: 'dim' }, '命中：'),
        `🎲 ${check.die} ${sign} ${Math.abs(check.modifier)} = `,
        el('b', { style: `color:${level.color}` }, String(check.total))
      ),
      el(
        'div',
        {},
        el('span', { class: 'dim' }, '本次难度：'),
        `${check.dc}${check.gap ? `（境界差 ${Math.abs(check.gap)}）` : '（同境）'}`
      )
    ),
    el(
      'div',
      { class: 'battle-check-foot' },
      el('span', { style: `color:${level.color};font-weight:600` }, `${level.mark} 【${level.label}】`),
      el('span', { class: 'dim' }, '|'),
      el('span', { style: 'color:#ff9800' }, damageText)
    )
  );
}

function logLine(entry, latest) {
  const node = el(
    'div',
    { class: `battle-line ${entry.kind || 'system'} ${latest ? 'latest' : ''}` },
    entry.check ? checkCard(entry.check) : null,
    el('div', {}, entry.text)
  );
  return node;
}

// 只追加新增的战斗记录，不重画历史
function appendLog(list, entries, from) {
  if(from>=entries.length) return;
  const prev = list.lastElementChild;
  if (prev) prev.classList.remove('latest');
  for (let index = from; index < entries.length; index += 1) {
    list.append(logLine(entries[index], index === entries.length - 1));
  }
}

// 复用已挂载的战场：同步外观、回合横幅与参战者，保留光效层与浮字
function patchArena(oldArena, newArena) {
  oldArena.className = newArena.className;
  const oldBanner = oldArena.querySelector('.round-banner');
  const newBanner = newArena.querySelector('.round-banner');
  if (oldBanner && newBanner) oldBanner.replaceWith(newBanner);
  else if (newBanner) oldArena.append(newBanner);
  else if (oldBanner) oldBanner.remove();
  const oldFighters = [...oldArena.querySelectorAll('.combatant')];
  const newFighters = [...newArena.querySelectorAll('.combatant')];
  newFighters.forEach((node, index) => {
    if (oldFighters[index]) oldFighters[index].replaceWith(node);
    else oldArena.append(node);
  });
  for (let index = newFighters.length; index < oldFighters.length; index += 1) {
    oldFighters[index].remove();
  }
}

function forecastText(preview) {
  if(preview.summon) return '分身协攻三轮';
  if (preview.heal !== undefined) return '气血 +' + preview.heal;
  if (preview.shield) return '护盾 +' + preview.shield;
  const counter = preview.counter > 1 ? '克制 +20%' : preview.counter < 1 ? '受克 −15%' : '';
  return [preview.min + '–' + preview.max, counter, preview.chain ? '连携 +10%' : '', preview.reaction || preview.mark].filter(Boolean).join(' · ');
}

function battleTerrain(location) {
  if (/雪|冰|寒/.test(location)) return 'snow';
  if (/洞|窟|幽|墓/.test(location)) return 'cave';
  if (/秘境|幻境|遗迹/.test(location)) return 'mystic';
  return 'forest';
}

function flowPanel(state,battle,target,entries,release,pick) {
  const form=finisher(battle);
  const current=battle.flow || 0;
  const afterSpell=follows(battle,'skill');
  const afterRelic=follows(battle,'relic');
  const tips=afterSpell ? '本回合催动法宝少耗 2 灵，合鸣可积 2 势。' :
    afterRelic ? '本回合攻击术法威力 +20%，接术法合鸣可积 2 势。' :
    '首次有效行动积 1 势，换招再积 1 势。术法与法宝相接积 2 势。';
  const preview=form.skill ? forecastText(previewStrike(state,battle,target,form.skill)) :
    '气血 +'+Math.min(battle.playerMaxHp-battle.playerHp,Math.ceil(battle.playerMaxHp*form.heal));
  const panel=el('div',{class:'flow-panel'},
    el('div',{class:'flow-head'},el('strong',{},'万法争锋 · '+form.name),
      el('span',{'aria-label':'斗势 '+current+' / '+FLOW_MAX},
        ...Array.from({length:FLOW_MAX},(_,i)=>el('i',{class:i<current?'lit':''})))),
    el('p',{},form.desc),
    el('button',{class:'flow-release',disabled:Boolean(form.blocked),onclick:release},
      el('b',{},form.blocked || '施展绝式'), el('span',{},(form.all?'群攻 · ':'')+preview)),
    el('small',{},tips)
  );
  const links=[];
  for (const {name,def} of entries) {
    if (cooldownRemaining(battle,name) || battleCost(state.player,def)>battle.playerSpirit) continue;
    const next=previewStrike(state,battle,target,def);
    if (!next.reaction && !next.chain) continue;
    links.push(el('button',{class:'flow-link',onclick:()=>pick(name)},
      '选用'+name+' · '+forecastText(next)+' ›'));
  }
  if (links.length) panel.append(el('small',{},'可接招 · 点击选中，回到出招页施放'),...links);
  return panel;
}

function tacticsPanel(state, battle, target, skill, cooldown) {
  const intent = enemyIntent(battle, target);
  const attack = previewStrike(state, battle, target);
  const spell = skill && previewStrike(state, battle, target, skill);
  const cost = battleCost(state.player, skill);
  const element = ROOT_ELEMENTS[skill?.element]?.name || '';
  const disabled = cooldown ? '调息 ' + cooldown + ' 回合' : cost > battle.playerSpirit ? '灵力不足' : '';
  const stunned = battle.playerStatus?.stun?.turns > 0;
  return el('div', { class: 'battle-tactics', 'aria-live': 'polite' },
    el('div', { class: 'intent' + (intent.skill ? ' casting' : '') },
      el('b', {}, '敌方意图'), target.name + ' · ' + intent.label,
      intent.skill && !stunned ? el('span', {}, interruptBlock(battle, target) || '可截脉') : null
    ),
    stunned ? el('div', { class: 'forecast' }, '眩晕中，本回合无法行动。') :
      el('div', { class: 'forecast' },
        el('span', {}, '普攻 ' + forecastText(attack)),
        spell ? el('span', {}, [follows(battle,'relic') && spell.min!==undefined ? '合鸣 +20%' : '',element + '术 ' + forecastText(spell), cost + ' 灵', mechanismText(skill), disabled].filter(Boolean).join(' · ')) : null
      )
  );
}

function preparation(state, battle, pathsList, redraw) {
  const units = battle.mode==='spar'?[]:companions(state, battle.testMode);
  const path = pathsList.find(p => p.id === battle.path);
  const pathSelect = el('select', {
    'aria-label': '出战流派', disabled: battle.turn > 0,
    onchange: event => {
      choosePath(state, battle, event.target.value, battle.companion);
      redraw();
    }
  }, pathsList.map(p => el('option', { value: p.id, selected: path === p, disabled: !p.unlocked },
    p.unlocked ? p.name : p.name + ' · ' + p.need)));
  const unit = units.find(u => u.name === battle.companion);
  const unitSelect = el('select', {
    'aria-label': '出战灵兽或傀儡', disabled: battle.turn > 0 || !units.length,
    onchange: event => {
      choosePath(state, battle, battle.path, event.target.value);
      redraw();
    }
  }, el('option', { value: '', disabled: path.id === 'beast' }, units.length ? '不出战' : '尚无认主灵兽或傀儡'),
  units.map(u => el('option', { value: u.name, selected: unit === u }, u.name)));
  const assist = unit?.kind === 'puppet' ? '自动结盾护主' : '自主出招，消耗 6 灵力，灵力不足时扑击';
  const wait = Math.max(0, battle.companionReady - battle.turn);
  return el('div', { class: 'battle-prep' },
    el('label', {}, '流派', pathSelect),
    el('label', {}, '协战', unitSelect),
    el('div', {}, '绝式 · '+finisher(battle).name+'：'+finisher(battle).desc),
    el('div', {}, path.desc, unit ? ' ' + unit.name + ' · ' + assist + '，每' +
      (path.id === 'beast' ? '两' : '三') + '回合一次。' + (wait ? '还需 ' + wait + ' 回合。' : '') : ''),
    el('small', {}, battle.turn ? '本场已定，下一场可重新选择。' : '首次行动前可以更换，选择不消耗回合。')
  );
}

function toolsPanel(state, battle, target, use) {
  const tools = battleTools(state, battle, target);
  const panel = el('div', { class: 'battle-tools' });
  for (const tool of tools) {
    const resource = tool.scroll ? (battle.testMode ? '试用' : '×' + tool.qty) : tool.cost + ' 灵'+(!tool.construct && follows(battle,'skill')?' · 合鸣':'');
    const level = tool.slot === 'natal' ? ' · 温养 ' + tool.level + '/10' : '';
    const detail = tool.blocked || tool.effect;
    panel.append(el('button', {
      type: 'button', disabled: Boolean(tool.blocked), title: tool.effect,
      onclick: () => use(tool.key)
    }, el('b', {}, tool.name + ' ' + resource), el('span', {}, detail + level)));
  }
  if (!tools.length) panel.append(el('div', {}, '在储物袋炼制并装备法宝，或前往坊市购买战符。护身符遇险自动触发。'));
  return panel;
}

export function openBattle({
  state,
  onChanged,
  onFinished,
  onClosed,
  encounter = null,
  sandbox = false,
  testSkillName = null,
  testSkillDef = null
} = {}) {
  let battle = null;
  let commandTab = 'action';
  let finished = false;
  let fxMode = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 2 : 0;
  const modes = ['完整演出', '快速演出', '跳过演出'];
  let lastResult = null;
  let selectedSkillName = null;
  let selectedTargetName = null;
  let testMode = Boolean(sandbox);
  let introPlayed = false;
  let bannerRound = 0;
  // 已挂载的斗法界面，用于逐回合增量更新，避免整块重建造成的顿挫
  let mounted = null;
  const sandboxExtraSkill = testSkillName || null;
  const sandboxExtraDef = testSkillDef?.name === sandboxExtraSkill ? testSkillDef : null;
  const originalVitals = { hp: state.player.hp, spirit: state.player.spirit };
  const currentTarget = () => {
    const targets = battle?.targets || (battle ? [battle.enemy] : []);
    const alive = targets.filter((target) => target && target.hp > 0);
    const fallback = battle?.mode === 'formation' ? alive.find(t => t !== battle.enemy) : null;
    return alive.find((target) => target.name === selectedTargetName) || fallback || alive[0] || null;
  };
  const TEST_DUMMY_NAMES = ['甲', '乙', '丙', '丁', '戊'];
  const TARGET_TIER_LABELS = ['同境', '高阶', '强敌', '死斗'];
  const dummyHp = Math.max(100, Math.round(maxHp(state.player, state) * 1.5));
  const makeTestDummy = (suffix) => ({
    name: `试炼木人·${suffix}`,
    realm: state.player.realm,
    stage: state.player.stage,
    hp: dummyHp,
    maxHp: dummyHp,
    atk: 1,
    def: 2,
    agi: 1,
    exp: 0,
    stones: 0,
    tier: 0
  });

  const renderSetup = () => {
    const tiers = [
      { tier: 0, title: '同境试炼', desc: '与同境界的妖兽一战，风险可控。', mark: '试' },
      { tier: 1, title: '越阶强敌', desc: '高出你一个境界，回报更丰厚。', mark: '越' },
      { tier: 2, title: '生死斗', desc: '境界压制明显，败则重伤。', mark: '死' }
    ];
    const grid = el('div', { class: 'option-grid battle-setup-grid' });
    for (const item of tiers) {
      const enemy = makeEnemy(state.player.realm, item.tier, (Date.now() ^ Math.floor(Math.random() * 1e9)) >>> 0, {
        playerStage: state.player.stage
      });
      grid.append(
        el(
          'button',
          {
            class: `option-card battle-setup-card tier-${item.tier}`,
            onclick: () => {
              if (!testMode) {
                if (staminaOf(state.player) < 8) {
                  toast('精力不足，先打坐调息再历练。', 'warn');
                  return;
                }
                spendStamina(state, 8);
              }
              battle = createBattle(state, enemy);
              if (testMode) {
                battle.testMode = true;
                battle.allies = [];
                if (sandboxExtraDef) battle.testSkillDef = sandboxExtraDef;
                selectedSkillName = sandboxExtraSkill || null;
              }
              onChanged?.();
              renderBattle();
            }
          },
          el(
            'div',
            { class: 'setup-head' },
            el('span', { class: 'setup-mark' }, item.mark),
            el('div', { class: 'setup-title' }, item.title),
            el('span', { class: 'setup-realm' }, realmTitle({ realm: enemy.realm, stage: enemy.stage }))
          ),
          el('div', { class: 'option-desc' }, item.desc),
          el(
            'div',
            { class: 'setup-enemy' },
            el(
              'div',
              { class: 'setup-avatar' },
              el('span', {}, enemy.name.slice(0, 1))
            ),
            el(
              'div',
              { class: 'setup-enemy-info' },
              el('b', {}, enemy.name),
              el(
                'span',
                {},
                `气血 ${enemy.maxHp} · 攻 ${enemy.atk} · 防 ${enemy.def} · 速 ${enemy.agi}${
                  ROOT_ELEMENTS[enemy.element]?.name ? ` · ${ROOT_ELEMENTS[enemy.element].name}属` : ''
                }`
              )
            )
          )
        )
      );
    }

    const trials = el('div', { class: 'trial-grid' },
      Object.entries(TRIALS).map(([mode, trial]) => el('button', {
        class: 'option-card', onclick: () => {
          if (staminaOf(state.player) < 8) return toast('精力不足，先打坐调息。', 'warn');
          spendStamina(state, 8);
          const enemy = trialEnemy(state.player, mode, (state.player.rngSeed + 13) >>> 0);
          battle = createBattle(state, enemy);
          if (mode === 'formation') selectedTargetName = battle.targets[1].name;
          onChanged?.();
          renderBattle();
        }
      }, el('b', {}, trial.name), el('span', {}, trial.goal)))
    );

    openModal({
      title: '历练寻敌',
      body: el(
        'div',
        { class: 'form' },
        el(
          'p',
          { class: 'muted' },
          '战斗会消耗气血与灵力。胜利可获得修为、灵石与战利品；败北则气血仅余一线。'
        ),
        grid,
        el('h4', { class: 'trial-title' }, '特殊挑战 · 同境界，每场消耗 8 精力'),
        trials,
        el(
          'div',
          { class: 'battle-test-entry' },
          el(
            'div',
            { class: 'battle-test-info' },
            el('b', {}, '演武测试'),
            el('span', {}, '试炼木人不会重伤你，此战不结算、不耗时，可反复试用术法。')
          ),
          el('button', { class: 'ghost small', onclick: () => startTest() }, '进入演武场')
        )
      ),
      footer: el(
        'div',
        { class: 'modal-actions' },
        el('button', { class: 'ghost', onclick: () => forceClose() }, '离开')
      ),
      width: '820px',
      onClose: () => onChanged?.()
    });
  };

  const startTest = () => {
    testMode = true;
    battle = createBattle(state, makeTestDummy('甲'));
    battle.testMode = true;
    battle.allies = [];
    if (sandboxExtraDef) battle.testSkillDef = sandboxExtraDef;
    battle.playerHp = battle.playerMaxHp;
    battle.playerSpirit = battle.playerMaxSpirit;
    battle.log = [
      {
        kind: 'system',
        text: '一具试炼木人缓缓立起。此战不结算、不耗时，气血与灵力已补满；需要测试群攻时可手动添加木人。'
      }
    ];
    lastResult = null;
    finished = false;
    selectedSkillName = sandboxExtraSkill || null;
    selectedTargetName = battle.targets?.[0]?.name || null;
    renderBattle();
  };

  const addTestDummy = () => {
    if (!battle || !testMode) return;
    const targets = battle.targets || (battle.targets = [battle.enemy]);
    if (targets.length >= TEST_DUMMY_NAMES.length) {
      toast(`最多同时测试 ${TEST_DUMMY_NAMES.length} 具木人`, 'warn');
      return;
    }
    const suffix = TEST_DUMMY_NAMES[targets.length] || String(targets.length + 1);
    const dummy = makeTestDummy(suffix);
    targets.push(dummy);
    if (battle.over) {
      battle.over = false;
      battle.winner = null;
    }
    battle.log.push({
      kind: 'system',
      text: `一具新的${dummy.name}立起。当前共有 ${targets.length} 具木人。`
    });
    renderBattle();
  };

  const removeTestDummy = () => {
    if (!battle || !testMode) return;
    const targets = battle.targets || [battle.enemy];
    if (targets.length <= 1) return;
    const removed = targets.pop();
    battle.log.push({
      kind: 'system',
      text: `${removed.name}退场。当前共有 ${targets.length} 具木人。`
    });
    renderBattle();
  };

  const resetTest = () => {
    if (!battle || !testMode) return;
    battle.playerHp = battle.playerMaxHp;
    battle.playerSpirit = battle.playerMaxSpirit;
    for (const target of battle.targets || [battle.enemy]) {
      target.hp = target.maxHp;
    }
    battle.turn = 0;
    delete battle.clone;
    delete battle.construct;
    delete battle.puppetUsed;
    battle.lastStrikes = {};
    battle.domain = null;
    battle.relicReady = {};
    battle.swordIntent = 0;
    battle.companionReady = 0;
    battle.interruptReady = 0;
    battle.charge = null;
    for (const target of battle.targets) target.status = {};
    commandTab = 'action';
    battle.over = false;
    battle.winner = null;
    battle.defending = false;
    battle.talismanUsed = false;
    battle.playerStatus = {};
    battle.enemyStatus = {};
    battle.skillCooldowns = {};
    battle.enemySkillCooldowns = (battle.targets || [battle.enemy]).map(() => ({}));
    lastResult = null;
    selectedTargetName = battle.targets?.[0]?.name || null;
    battle.log.push({ kind: 'system', text: '木人复位，气血与灵力恢复如初。' });
    renderBattle();
  };

  const renderBattle = (before = null, fx = null) => {
    if (!battle) return renderSetup();
    const allTargets = battle.targets || [battle.enemy];
    const target = currentTarget();
    if (target && selectedTargetName !== target.name) selectedTargetName = target.name;
    const enemy = target || battle.enemy;
    const skillEntries = testMode
      ? sandboxSkillEntries(state, sandboxExtraSkill, sandboxExtraDef)
      : activeSkillEntries(state);
    for (const entry of skillEntries) {
      entry.def = practicedSkill(state.player, entry.name, entry.def);
    }
    const passiveEntries = testMode
      ? sandboxPassiveEntries(state, sandboxExtraSkill, sandboxExtraDef)
      : [];
    if (testMode) {
      for (const [element, name] of Object.entries({
        water: '凝水诀', ice: '寒霜引', thunder: '惊雷落', metal: '破锋诀',
        wood: '缠藤术', fire: '离火诀', wind: '清风引'
      })) {
        if (skillEntries.some(entry => entry.name === name ||
          (entry.def.element === element && skillRole(entry.def) === 'attack'))) continue;
        const def = { name, element, active: { cost: 4, power: 12 } };
        skillEntries.push({ name, def, temp: true, sample: true });
      }
    }
    if (!selectedSkillName || !skillEntries.some((entry) => entry.name === selectedSkillName)) {
      selectedSkillName = skillEntries[0]?.name || null;
    }
    const activeSkill = skillEntries.find((entry) => entry.name === selectedSkillName) || null;
    const skillName = activeSkill?.name;
    const skill = activeSkill?.def;
    const skillTemp = Boolean(activeSkill?.temp);
    const skillCooldownLeft = skillName ? cooldownRemaining(battle, skillName) : 0;
    const skillBaseCooldown = skill ? skillCooldown(skill) : 0;
    const skillRoleLabel = skill ? SKILL_ROLE_LABELS[skillRole(skill)] || '术法' : '术法';
    const skillGrowth = skillGrowthText(battle.playerRealm);
    const skillTargetText =
      skill && skillRole(skill) === 'attack'
        ? skillTarget(skill) === 'all'
          ? ' · 群攻 · 全部目标'
          : ` · 单体 · ${currentTarget()?.name || '当前目标'}`
        : '';
    if (testMode) {
      battle.sandboxSkillDefs = {};
      for (const entry of skillEntries) {
        if (entry.temp && entry.def) battle.sandboxSkillDefs[entry.name] = entry.def;
      }
    }
    const battleItems = testMode
      ? []
      : inventoryList(state).filter((item) => {
          if (item.kind !== 'consumable') return false;
          const heal = Number(item.effect?.heal ?? (item.type === 'heal' ? item.value : 0));
          const spirit = Number(item.effect?.spirit ?? (item.type === 'spirit' ? item.value : 0));
          return heal > 0 || spirit > 0;
        });
    const over = battle.over;
    const lowPlayer = battle.playerHp <= battle.playerMaxHp * 0.28;
    const lowEnemy = enemy.hp <= enemy.maxHp * 0.28;
    const groupTargets = allTargets.length > 1 ? allTargets : null;
    const roundNow = battle.turn + 1;
    const intro = !introPlayed;
    introPlayed = true;
    const showRound = !over && !intro && roundNow !== bannerRound;
    bannerRound = roundNow;

    const chips = [];
    if(battle.clone) chips.push(['分身 · 余 '+battle.clone.turns+' 轮','ally']);
    if(battle.construct) chips.push([battle.construct.name+' · 余 '+battle.construct.turns+' 轮','ally']);
    const formation = !battle.arrayUsed && arrayPlan(state);
    if (formation) chips.push([formation.name+(formation.ready?' · 待发':' · 缺符'),formation.ready?'ally':'test']);
    if (battle.domain?.end >= battle.turn) {
      chips.push([battle.domain.title + ' · ' + (battle.domain.end - battle.turn + 1) + ' 回合' +
        (domainBonus(battle, skill) > 1 ? ' · 增幅 15%' : ''), 'ally']);
    }
    const pet=battle.testMode?battle.practicePet:state.beasts?.find(b=>b.name===battle.companion && b.status==='bonded');
    if(pet?.care) chips.push([pet.care.hp?'兽血 '+pet.care.hp+' · 兽灵 '+pet.care.spirit:'负伤退场','ally']);
    if (battle.companion && (!pet?.care || pet.care.hp)) chips.push([battle.companion + ' · ' + (battle.companionReady > battle.turn ? '调息 ' + (battle.companionReady - battle.turn) : '待命'), 'ally']);
    if (testMode) chips.push(['演武', 'test']);
    if (!testMode && (state.inventory || []).some((item) => item.id === 'talisman' && (item.qty || 0) > 0)) {
      chips.push(['护身符', 'charm']);
    }
    if ((state.player.heartDemon || 0) >= 50) chips.push(['心魔', 'demon']);
    if (!testMode && battle.allies?.length) {
      chips.push([`同伴 ${battle.allies.length} 人助战`, 'ally']);
    }
    for (const status of statusList(battle.playerStatus)) {
      const value = status.kind === 'shield' || status.kind === 'poison' ? ` ${status.value}` : '';
      chips.push([`${status.label}${value}`, status.kind === 'poison' ? 'danger' : 'status']);
    }
    const displayedEnemyStatus = enemy === battle.enemy ? battle.enemyStatus : enemy.status || {};
    for (const status of statusList(displayedEnemyStatus)) {
      const value =
        status.kind === 'shield' ? ` ${status.value}` : status.kind === 'enrage' ? ` +${status.value}%` : '';
      chips.push([`敌·${status.label}${value}`, 'enemy-status']);
    }
    if (lowPlayer) chips.push(['气血垂危', 'danger']);
    if (lowEnemy) chips.push(['敌·生机将绝', 'enemy']);

    const roundText = over ? '斗法已毕' : `第 ${battle.turn + 1} 回合`;
    const statusText = testMode
      ? '演武 · 不结算'
      : battle.defending
        ? '守御中'
        : over
          ? '气机渐定'
          : '气机流转';

    const reuseBattle = Boolean(mounted && mounted.battle === battle && mounted.body.isConnected);
    let logList = el(
      'div',
      { class: 'battle-log' },
      ...(reuseBattle ? [] : battle.log.map((entry, index) => logLine(entry, index === battle.log.length - 1)))
    );

    const arenaClass = [
      'battle-arena',
      battle.domain?.end >= battle.turn && !over ? 'domain-active' : '',
      battle.boss ? 'boss-phase-' + battle.boss.phase : '',
      'terrain-' + battleTerrain(state.location),
      'fx-mode-' + fxMode,
      `realm-${Math.min(8, Math.max(0, Number(enemy.realm) || 0))}`,
      intro ? 'intro' : '',
      over ? 'over' : '',
      lowPlayer ? 'danger-aura' : '',
      lowEnemy ? 'enemy-low' : ''
    ]
      .filter(Boolean)
      .join(' ');

    let arena = el(
      'div',
      { class: arenaClass },
      el('div', { class: 'battle-sky' }),
      el('span', { class: 'battle-place' }, state.location || '荒野'),
      el('div', { class: 'battle-moon' }),
      el('div', { class: 'battle-mountains back' }),
      el('div', { class: 'battle-mountains front' }),
      el('div', { class: 'battle-ground' }),
      showRound ? el('div', { class: 'round-banner' }, el('span', {}, `第 ${roundNow} 回合`)) : null,
      combatant({
        side: 'enemy',
        name: enemy.name,
        subtitle: enemySubtitle(enemy),
        hp: enemy.hp,
        maxHp: enemy.maxHp,
        prevHp: before?.targetName === enemy.name ? before.targetHp : undefined,
        stats: { atk: enemy.atk, def: enemy.def, agi: enemy.agi },
        statuses: statusList(displayedEnemyStatus),
        low: lowEnemy,
        down: battle.mode!=='spar' && over && battle.winner === 'player'
      }),
      el(
        'div',
        { class: 'versus' },
        el('span', { class: 'versus-mark' }, '斗'),
        el('span', { class: 'versus-round' }, over ? '终' : `${battle.turn + 1}`)
      ),
      combatant({
        side: 'player',
        name: state.name,
        subtitle: realmTitle(state.player),
        hp: battle.playerHp,
        maxHp: battle.playerMaxHp,
        prevHp: before?.playerHp,
        spirit: battle.playerSpirit,
        maxSpirit: battle.playerMaxSpirit,
        prevSpirit: before?.playerSpirit,
        stats: {
          atk: Math.round(attackOf(state.player, state)),
          def: Math.round(defenseOf(state.player, state)),
          agi: Math.round(agilityOf(state.player, state))
        },
        statuses: [
          ...statusList(battle.playerStatus),
          ...(battle.charge
            ? [{ kind: 'charge', label: `蓄势 ×${battle.charge.mult}`, turns: 1, value: 0 }]
            : [])
        ],
        low: lowPlayer,
        down: battle.mode!=='spar' && over && battle.winner === 'enemy'
      }),
      over
        ? el(
            'div',
            { class: `battle-verdict ${battle.winner === 'player' ? 'victory' : battle.winner === 'enemy' ? 'defeat' : 'neutral'}` },
            battle.winner === 'player' ? '胜' : battle.winner === 'enemy' ? '败' : '退'
          )
        : null
    );

    const fleeRate = over ? 0 : fleeChance(state, battle);
    const blocked = over ? '' : interruptBlock(battle, enemy);
    const stunned = battle.playerStatus?.stun?.turns > 0;
    const actions = over
      ? null
      : el(
          'div',
          { class: 'battle-actions' },
          actionButton(
            '剑',
            '攻击',
            '近身出招',
            () => doAction('attack'),
            true
          ),
          actionButton(
            '术',
            skillName || '术法',
            skill
              ? skillCooldownLeft > 0
                ? `调息中 · ${skillCooldownLeft} 回合 · 可切换其他术法`
                : `${battleCost(state.player, skill)} 灵 · ${skillRoleLabel}${skillTargetText}${
                    skillBaseCooldown > 0 ? ` · 冷却 ${skillBaseCooldown} 回合` : ''
                  }${skillGrowth ? ` · ${skillGrowth}` : ''}${skillTemp ? ' · 演武试用' : ''}`
              : '尚无主动术法，被动只提供常驻属性',
            () => doAction('skill'),
            false,
            !skill || skillCooldownLeft > 0 || battle.playerSpirit < battleCost(state.player, skill)
          ),
          actionButton(
            '蓄',
            battle.charge ? `蓄势 ×${battle.charge.mult}` : '蓄势',
            battle.charge
              ? `再凝一层，下一击 ×${Math.min(2.2, battle.charge.mult + 0.2).toFixed(1)} · 被控会散势`
              : '下一击 ×1.8',
            () => doAction('charge')
          ),
          actionButton('截', '截脉', blocked || (interruptCost(battle) + ' 灵 · 打断'), () => doAction('interrupt'), false, Boolean(blocked)),
          actionButton('守', '守御', '减伤半 · +8灵', () => doAction('defend')),
          actionButton(
            battle.mode==='spar'?'礼':'遁',
            battle.mode==='spar'?'认输':'脱身',
            battle.mode==='spar'?'收招行礼':`成功率 ${fleeRate}%`,
            () => doAction('flee')
          )
        );

    const commands = over ? null : el('div', { class: 'battle-commands' });

    const picker =
      !over && skillEntries.length > 1
        ? el(
            'div',
            { class: 'battle-skill-picker' },
            el('span', { class: 'picker-label' }, '换术'),
            ...skillEntries.map((entry) => {
              const remaining = cooldownRemaining(battle, entry.name);
              const element = ROOT_ELEMENTS[entry.def.element]?.name;
              const price = battleCost(state.player, entry.def);
              const scope = entry.def.mechanic==='summonClone'?'影':skillRole(entry.def) === 'support' ? (entry.def.mechanic === 'heal' || entry.def.mechanic === 'cleanse' ? '疗' : '盾') : skillTarget(entry.def) === 'all' ? '群' : '';
              return el(
                'button',
                {
                  class: `tag ${entry.name === skillName ? 'active' : ''} ${
                    remaining > 0 ? 'cooling' : ''
                  }`,
                  disabled: remaining > 0,
                  title:
                    remaining > 0
                      ? `「${entry.name}」调息中，还需 ${remaining} 回合`
                      : `切换为「${entry.name}」`,
                  onclick: () => {
                    selectedSkillName = entry.name;
                    renderBattle();
                  }
                },
                [entry.name, element, scope, remaining ? '调息 ' + remaining : price + '灵',
                  entry.sample ? '试' : ''].filter(Boolean).join(' · ')
              );
            })
          )
        : null;

    if (commands) {
      const goal = objective(battle);
      if (goal) commands.append(el('div', { class: 'trial-objective', 'aria-live': 'polite' },
        goal, battle.enemy.dungeonNode === 'boss' ? el('b', {}, ' · 败退或关闭即陨落') : null));
      const list = paths(state, testMode);
      const path = list.find(p => p.id === battle.path);
      const pathLabel = path.id === 'sword' ? '剑意 '+battle.swordIntent+'/2' : '流派·'+path.name;
      const tabs = [['action', '出招'], ['tools', state.beasts?.some(b=>b.construct)?'法宝召唤':'法宝符箓'], ['path', pathLabel], ['flow', '绝式 '+(battle.flow || 0)+'/'+FLOW_MAX]];
      commands.append(el('nav', { class: 'battle-command-tabs', 'aria-label': '斗法指令' },
        tabs.map(([key, label]) => el('button', {
          type: 'button', class: key==='flow' && battle.flow===FLOW_MAX?'flow-ready':'', 'aria-pressed': String(commandTab === key),
          onclick: () => { commandTab = key; renderBattle(); }
        }, label))
      ));
      if (commandTab === 'flow' && !stunned) {
        commands.append(flowPanel(state,battle,enemy,skillEntries,()=>doAction('finisher'),name=>{
          selectedSkillName=name;
          commandTab='action';
          renderBattle();
        }));
      } else if (commandTab === 'path') commands.append(preparation(state, battle, list, () => renderBattle()));
      else {
        if (picker && !stunned && commandTab === 'action') commands.append(picker);
        commands.append(tacticsPanel(state, battle, enemy, commandTab === 'action' ? skill : null, skillCooldownLeft));
        if (stunned) commands.append(actionButton('定', '凝神待醒', '跳过本回合', () => doAction('wait')));
        else if (commandTab === 'tools') commands.append(toolsPanel(state, battle, enemy, key => doAction('tool', key)));
        else commands.append(actions);
      }
    }

    const itemPicker =
      !over && battleItems.length
        ? el(
            'div',
            { class: 'battle-item-picker' },
            el('span', { class: 'picker-label' }, '丹药'),
            ...battleItems.map((item) =>
              el(
                'button',
                {
                  class: 'tag battle-item-tag',
                  title: item.desc,
                  onclick: () => doAction('item', item.id)
                },
                `${item.name} ×${item.qty}`
              )
            )
          )
        : null;

    const choices = finished ? [] : victoryOptions(state, battle);
    const resultBox = choices.length ? el('div', { class: 'battle-fate' },
      el('strong', {}, '胜负已分 · 如何处置' + battle.enemy.name + '？'),
      el('small', {}, '直接关闭将按「收招离去」结算。'),
      el('div', { class: 'fate-grid' }, choices.map(([id, label, hint]) =>
        el('button', { class: 'option-card', onclick: () => {
          if (finished) return;
          completeBattle(id);
          renderBattle();
        } }, el('b', {}, label), el('span', {}, hint))))
    ) : over ? buildResult(battle, lastResult) : null;

    const passiveNote =
      testMode && passiveEntries.length
        ? el(
            'div',
            { class: 'battle-passive-note' },
            el('span', { class: 'picker-label' }, '被动常驻'),
            ...passiveEntries.map((entry) =>
              el(
                'span',
                { class: 'tag mini' },
                `${entry.name}${
                  entry.def?.passive ? ` · ${passiveSummary(entry.def)}` : ''
                }${entry.temp ? ' · 未习得' : ''}`
              )
            )
          )
        : null;

    const testTargetCount = battle.targets?.length || 1;
    const testBar = testMode
      ? el(
          'div',
          { class: 'battle-test-bar' },
          el(
            'div',
            { class: 'battle-test-info' },
            el('b', { class: 'battle-test-title' }, `演武测试 · ${testTargetCount} 具木人`),
            el(
              'span',
              { class: 'battle-test-desc' },
              '不结算伤害、不耗时，可反复试招；功法与被动只提供常驻属性'
            )
          ),
          el(
            'div',
            { class: 'battle-test-actions' },
            el(
              'button',
              {
                class: 'ghost small',
                onclick: addTestDummy,
                disabled: testTargetCount >= TEST_DUMMY_NAMES.length
              },
              '添加木人'
            ),
            el(
              'button',
              {
                class: 'ghost small',
                onclick: removeTestDummy,
                disabled: testTargetCount <= 1
              },
              '减少木人'
            ),
            el('button', { class: 'ghost small', onclick: () => resetTest() }, '重置木人')
          )
        )
      : null;

    const builtBody = el(
      'div',
      { class: 'battle' },
      el(
        'div',
        { class: 'battle-topbar' },
          el('span', { class: 'battle-round' }, roundText),
          el('button', { class: 'ghost small battle-speed', onclick: () => {
            clearCast(arena);
            fxMode = (fxMode + 1) % modes.length;
            renderBattle();
          } }, modes[fxMode]),
          el('button',{class:'ghost small battle-quality',title:'切换斗法画质',
            'aria-pressed':String(document.body.classList.contains('fx-lite')),
            onclick:event=>{
              const lite=!document.body.classList.contains('fx-lite');
              setLiteEffects(lite);
              event.currentTarget.textContent=lite?'流畅':'精致';
              event.currentTarget.setAttribute('aria-pressed',String(lite));
              clearCast(arena);
            }},document.body.classList.contains('fx-lite')?'流畅':'精致'),
          el('span', { class: 'battle-status' }, statusText),
          chips.length
            ? el(
                'div',
                { class: 'battle-chips' },
                ...chips.map(([text, kind]) => el('span', { class: `battle-chip ${kind}` }, text))
              )
            : null,
          el(
            'span',
            { class: 'battle-enemy-title' },
            groupTargets
              ? `${testMode ? '群攻靶场' : '群战'} · ${groupTargets.length} 个目标`
              : `${enemy.name} · ${enemySubtitle(enemy)}`
          ),
          el(
            'button',
            {
              class: 'ghost small battle-sound-toggle',
              title: '战斗音效开关',
              onclick: (event) => {
                const nextMuted = toggleMuted();
                event.currentTarget.textContent = nextMuted ? '音效 关' : '音效 开';
              }
            },
            isMuted() ? '音效 关' : '音效 开'
          )
        ),
        arena,
        groupTargets
          ? el(
              'div',
              { class: 'battle-group-targets' },
              el(
                'span',
                { class: 'picker-label' },
                testMode ? '目标选择 · 点击木人切换单体目标' : '目标选择 · 点击敌人切换单体目标'
              ),
              ...groupTargets.map((item) => {
                const isTarget = item.name === target?.name;
                const rowHit =
                  fx?.groupHits?.find((entry) => entry.name === item.name) ||
                  (fx && !fx.groupHits?.length && before?.targetName === item.name
                    ? { damage: fx.enemyDamage, miss: fx.missEnemy }
                    : null);
                const hitClass = rowHit ? (rowHit.miss ? 'just-miss' : 'just-hit') : '';
                const rowStatuses = statusList(
                  item === battle.enemy ? battle.enemyStatus : item.status || {}
                );
                const rowTier =
                  TARGET_TIER_LABELS[Math.max(0, Math.min(3, Number(item.tier) || 0))];
                return el(
                  'div',
                  {
                    class: `battle-group-target ${item.hp <= 0 ? 'down' : ''} ${
                      isTarget ? 'selected' : ''
                    } ${item.hp > 0 ? 'selectable' : ''} ${hitClass}`,
                    dataset: { name: item.name },
                    onclick:
                      item.hp > 0
                        ? () => {
                            selectedTargetName = item.name;
                            renderBattle();
                          }
                        : undefined
                  },
                  el(
                    'div',
                    { class: 'battle-group-head' },
                    el('span', { class: 'battle-group-name' }, item.name),
                    el(
                      'span',
                      { class: 'battle-group-meta' },
                      `${realmTitle({ realm: item.realm, stage: item.stage })} · ${rowTier}`
                    )
                  ),
                  el(
                    'div',
                    { class: 'battle-group-bar' },
                    el('i', { style: `width:${percent(item.hp, item.maxHp)}%` })
                  ),
                  el(
                    'span',
                    { class: 'battle-group-hp' },
                    `${Math.max(0, Math.round(item.hp))}/${item.maxHp}`
                  ),
                  item.hp > 0 && !over ? el('span', { class: 'enemy-plan' }, enemyIntent(battle, item).label) : null,
                  item.hp <= 0
                    ? el(
                        'div',
                        { class: 'battle-group-status' },
                        el('span', { class: 'battle-group-tag down' }, '已败')
                      )
                    : rowStatuses.length
                      ? el(
                          'div',
                          { class: 'battle-group-status' },
                          ...rowStatuses.map((status) =>
                            el(
                              'span',
                              { class: `battle-group-tag ${status.kind}` },
                              status.kind === 'shield'
                                ? `护盾 ${status.value}`
                                : status.kind === 'poison'
                                  ? `中毒 ${status.value}`
                                  : status.kind === 'enrage'
                                    ? `增伤 +${status.value}%`
                                    : status.label
                            )
                          )
                        )
                      : null
                );
              })
            )
          : null,
        el(
          'div',
          { class: 'battle-log-wrap' },
          el('details', { class: 'battle-guide' },
            el('summary', {}, '斗法纪事 · 查看相克与连招'),
            el('p', {}, '万法争锋：换招攒满 3 点斗势，可花一回合施展本流派绝式。攻击绝式必中，消耗蓄势，照常计算护盾、境界压制和试炼限制。重复同招、落空、眩晕、逃跑不积势。'),
            el('p', {}, '相邻回合术法接法宝，法宝少耗 2 灵；法宝接攻击术法，威力提高 20%。成功衔接可积 2 势，战符不算作法宝。'),
            el('p', {}, '金克木，木克土，土克水，水克火，火克金。雷属火、冰属水、风属木。契合灵根的术法威力 +15%，耗灵九折取整。'),
            el('p', {}, '水→雷触发雷暴，五成几率震慑。水→冰冻结，普攻碎冰。金→普攻破甲追击。木→火焚藤，毒→火毒爆，火→风蔓延灼烧。需穿透护盾才附加状态。')
          ),
          logList
        ),
        testBar,
        passiveNote,
        resultBox,
        itemPicker,
        commands,
        !over
          ? el(
              'div',
              { class: 'battle-hint' },
              `${
                battle.allies?.length
                  ? `同伴 ${battle.allies.map((ally) => ally.name).join('、')} 每回合从旁策应 · `
                  : ''
              }预估为当前目标普通命中、扣盾后伤害，不含暴击和持续伤害。法宝催动后充能三回合，战符每次消耗一张。`
            )
          : null
    );

    // 给每个板块打槽位标记，便于逐回合就地替换变化的小块
    const claimSlot = (node, key) => {
      if (node && node.nodeType === 1) node.dataset.slot = key;
    };
    claimSlot(builtBody.querySelector('.battle-topbar'), 'topbar');
    claimSlot(arena, 'arena');
    claimSlot(builtBody.querySelector('.battle-group-targets'), 'groups');
    claimSlot(builtBody.querySelector('.battle-log-wrap'), 'log');
    claimSlot(testBar, 'test');
    claimSlot(passiveNote, 'passive');
    claimSlot(resultBox, 'result');
    claimSlot(itemPicker, 'items');
    claimSlot(commands, 'commands');
    claimSlot(builtBody.querySelector('.battle-hint'), 'hint');

    // 同一场斗法逐回合更新：复用战场与纪事列表，只替换变化的小块
    if (reuseBattle) {
      const host = mounted.body;
      const oldArena = mounted.arena;
      const oldLog = mounted.logList;
      // 记下当前滚动位置，更新完再还原，避免纪事变长变短时整块界面上跳
      const scroller = host.closest('.modal-body') || host;
      const keepScroll = scroller.scrollTop;
      const pickerScroll = host.querySelector('.battle-skill-picker')?.scrollLeft || 0;
      const incoming = new Map();
      for (const node of builtBody.children) {
        if (node.dataset?.slot) incoming.set(node.dataset.slot, node);
      }
      const desired = [];
      for (const key of MOUNT_SLOT_ORDER) {
        const node = incoming.get(key);
        if (!node) continue;
        desired.push(key === 'arena' ? oldArena : key === 'log' ? oldLog.parentElement : node);
      }
      // 先清掉上一轮的旧板块，避免出现重复的技能按钮与顶栏
      for (const child of [...host.children]) {
        if (!desired.includes(child)) child.remove();
      }
      let cursor = host.firstElementChild;
      for (const node of desired) {
        if (node === cursor) {
          cursor = cursor.nextElementSibling;
          continue;
        }
        host.insertBefore(node, cursor);
        cursor = node.nextElementSibling;
      }
      patchArena(oldArena, arena);
      oldArena.querySelector('.versus')?.replaceWith(arena.querySelector('.versus'));
      oldArena.querySelector('.battle-verdict')?.remove();
      const verdict = arena.querySelector('.battle-verdict');
      if (verdict) oldArena.append(verdict);
      appendLog(oldLog, battle.log, mounted.logCount);
      arena = oldArena;
      logList = oldLog;
      mounted.logCount = battle.log.length;
      scroller.scrollTop = over ? scroller.scrollHeight : keepScroll;
      if (picker) {
        picker.scrollLeft = pickerScroll;
        const active = picker.querySelector('.active');
        if (active) {
          const visible = picker.getBoundingClientRect();
          const bounds = active.getBoundingClientRect();
          if (bounds.left < visible.left) picker.scrollLeft += bounds.left - visible.left;
          else if (bounds.right > visible.right) picker.scrollLeft += bounds.right - visible.right;
        }
      }
    } else {
      mounted = { battle, body: builtBody, arena, logList, logCount: battle.log.length };
      openModal({
        title: battle.mode==='spar' ? (battle.enemy.contest?'宗门大比':'切磋')+' · 点到为止' : '斗法',
        body: builtBody,
        footer: el(
          'div',
          { class: 'modal-actions' },
          el('button', { class: 'ghost', onclick: () => forceClose() }, testMode ? '结束测试' : battle.mode==='spar' && !battle.over ? '认输离场' : '离开')
        ),
        width: '960px',
        onClose: () => {
          clearCast(mounted?.arena);
          mounted = null;
          if (testMode) {
            state.player.hp = originalVitals.hp;
            state.player.spirit = originalVitals.spirit;
            onChanged?.();
            return;
          }
          if (battle?.over && !finished) completeBattle();
          if (battle && !battle.over && !finished) {
            battle.over = true;
            battle.winner = battle.mode==='spar' ? 'enemy' : 'fled';
            completeBattle();
          }
          onChanged?.();
          onClosed?.(lastResult);
        }
      });
    }

    logList.scrollTop = logList.scrollHeight;
    if (fx && fxMode !== 2) {
      if (fx.reactions.length) {
        const seal = el('div', { class: 'reaction-seal' }, [...new Set(fx.reactions)].join(' · '));
        arena.append(seal);
        setTimeout(() => seal.remove(), fxMode ? 550 : 1400);
      }
      if (fxMode === 1) {
        const damage = fx.groupHits.length
          ? fx.groupHits.find(hit => hit.name === enemy.name)?.damage
          : before?.targetName === enemy.name ? fx.enemyDamage : 0;
        if (damage) spawnFloat(arena.querySelector('.combatant.enemy'), '-' + damage, 'enemy-damage');
        if (fx.playerDamage) spawnFloat(arena.querySelector('.combatant.player'), '-' + fx.playerDamage, 'player-damage');
      } else animateFx(arena, fx, state, sandboxExtraDef, {
        targetName: enemy.name,
        struckName: before?.targetName || null,
        targetMaxHp: enemy.maxHp,
        playerMaxHp: battle.playerMaxHp
      });
      if (fx.groupHits?.length) {
        const groupDef = sandboxExtraDef?.name === fx.skill ? sandboxExtraDef : null;
        const groupColor = fx.skill ? effectForSkill(state, fx.skill, groupDef)?.color : null;
        const scope = bodyScope();
        for (const row of scope.querySelectorAll('.battle-group-target')) {
          const hit = fx.groupHits.find((entry) => entry.name === row.dataset.name);
          if (!hit) continue;
          if (hit.miss) {
            spawnFloat(row, '落空', 'miss');
            continue;
          }
          const heavy = hit.damage >= Math.max(24, enemy.maxHp * 0.16) ? ' heavy' : '';
          spawnFloat(row, `-${hit.damage}`, `enemy-damage row-hit${heavy}`, groupColor);
        }
      }
    }
    animateBars(bodyScope());
  };

  const doAction = (action, itemId = null) => {
    if (!battle || battle.over) return;
    const actionSound = {
      attack: 'swing',
      finisher: 'cast',
      skill: null,
      charge: 'cast',
      defend: 'guard',
      flee: 'flee',
      item: 'guard'
    }[action];
    if (actionSound) playSfx(actionSound);
    const activeTarget = currentTarget();
    const before = {
      playerHp: battle.playerHp,
      playerSpirit: battle.playerSpirit,
      targetName: activeTarget?.name || null,
      targetHp: activeTarget?.hp
    };
    const result = battleAction(
      state,
      battle,
      action,
      action === 'skill' ? selectedSkillName : undefined,
      itemId,
      ['attack', 'skill', 'interrupt', 'tool', 'finisher'].includes(action) ? activeTarget?.name : undefined
    );
    clearCast(mounted?.arena);
    commandTab = 'action';
    const fx = collectFx(result.events);
    scheduleCombatSounds(fx, battle);
    if (battle.over && !testMode && !victoryOptions(state, battle).length) completeBattle();
    // 弹窗覆盖主界面。回合内只更新战场，结算或离开时再刷新角色和世界。
    renderBattle(before, fx);
  };

  const completeBattle = (choice = 'normal') => {
    if (finished) return;
    finished = true;
    lastResult = finishBattle(state, battle, choice);
    onFinished?.(lastResult, battle);
    onChanged?.(true);
  };

  const bodyScope = () => document.querySelector('#modal-body') || document.body;

  if (encounter?.name) {
    const tier = Math.max(0, Math.min(3, Math.round(Number(encounter.tier) || 0)));
    const makeEncounterEnemy = (info, index) => {
      // 具名人物直接按人物档案参战：战力来自 npcCombat，命格与手段都属于他自己
      const fromNpc = npcEnemyFor(state, info.name);
      if (fromNpc) {
        fromNpc.desc = fromNpc.desc || info.desc || '';
        return fromNpc;
      }
      const records=(state.beasts||[]).filter(b=>b.kind==='spirit' && b.name===info.name && b.status!=='lost');
      const beast=records.find(b=>b.location===state.location || b.location===state.map?.nodes?.find(n=>n.id===state.map.currentId)?.name) ||
        (records.length===1 ? records[0] : undefined);
      const infoTier = encounterTier(
        { ...info, desc:[beast?.rank,info.desc].filter(Boolean).join(' '), tier: info.tier ?? tier },
        state.player.realm
      );
      const enemy = makeEnemy(
        state.player.realm,
        infoTier,
        ((Date.now() ^ Math.floor(Math.random() * 1e9)) + index * 104729) >>> 0,
        { name: info.name, desc: info.desc, playerStage: state.player.stage, beast }
      );
      const encounterSkills = normalizeNpcSkills(info.skills);
      if (beast) enemy.beastId=beast.id;
      if (encounterSkills.length && !enemy.lineage) {
        enemy.skills = encounterSkills;
        enemy.npcName = info.name;
        enemy.npcSkills = encounterSkills;
      }
      return enemy;
    };
    const enemy = encounter.dungeonNode || encounter.wildId ? { ...encounter } : makeEncounterEnemy({ ...encounter, tier }, 0);
    if (encounter.spar) Object.assign(enemy,{trial:'spar',storySpar:true,contest:encounter.contest,boss:false});
    if (encounter.boss === true) enemy.boss = true;
    const takenNames = new Set([enemy.name]);
    const extras = [];
    for (const [index, raw] of (encounter.enemies || []).entries()) {
      if (extras.length >= 2) break;
      const info = typeof raw === 'string' ? { name: raw } : raw || {};
      let enemyName = String(info.name || '').trim().slice(0, 20);
      if (!enemyName) continue;
      if (takenNames.has(enemyName)) {
        enemyName = `${enemyName}·${['二', '三'][extras.length] || extras.length + 2}`;
      }
      while (takenNames.has(enemyName)) enemyName = `${enemyName}·`;
      takenNames.add(enemyName);
      const extra = makeEncounterEnemy({ ...info, name: enemyName, tier: info.tier ?? tier }, index + 1);
      // 同伙比主敌弱一些，避免 1v3 直接被围杀
      extra.maxHp = Math.max(1, Math.round(extra.maxHp * 0.65));
      extra.hp = extra.maxHp;
      extra.atk = Math.max(1, Math.round(extra.atk * 0.7));
      extra.exp = Math.round((Number(extra.exp) || 0) * 0.6);
      extra.stones = Math.round((Number(extra.stones) || 0) * 0.5);
      extras.push(extra);
    }
    battle = createBattle(state, enemy, extras);
    if (!testMode) spendStamina(state, 8);
    if (encounter.desc) battle.log.push({ kind: 'system', text: encounter.desc });
    if (enemy.npcTraits?.length) {
      battle.log.push({
        kind: 'system',
        text: `${enemy.name}命格「${enemy.npcTraits.join('、')}」，此战按他自己的修为与命格结算。`
      });
    }
    if (!encounter.spar && enemy.npcEdge > 0) {
      battle.log.push({
        kind: 'system',
        text: `${enemy.name}境界压你一头，出手却留着几分——他要拦你，未必真要杀你。`
      });
    }
    if (extras.length) {
      battle.log.push({
        kind: 'system',
        text: `${extras.map((item) => item.name).join('、')}也围了上来，共 ${extras.length + 1} 个敌人。`
      });
    }
    renderBattle();
  } else if (sandbox) startTest();
  else renderSetup();
}

function percent(value, max) {
  return Math.max(0, Math.min(100, Math.round((Number(value) || 0) / Math.max(1, Number(max) || 1) * 100)));
}

function bar(label, value, max, kind, prevValue) {
  const now = percent(value, max);
  const from = prevValue === undefined ? now : percent(prevValue, max);
  return el(
    'div',
    { class: 'bar-group' },
    el(
      'div',
      { class: 'bar-head' },
      el('span', {}, label),
      el('span', {}, `${Math.round(value)} / ${Math.round(max)}`)
    ),
    el(
      'div',
      { class: 'bar-track' },
      el('div', {
        class: `bar-ghost ${kind}`,
        style: `width:${from}%`,
        'data-from': from,
        'data-to': now
      }),
      el('div', {
        class: `bar-fill ${kind} ${now <= 30 ? 'low' : ''}`,
        style: `width:${from}%`,
        'data-from': from,
        'data-to': now
      })
    )
  );
}

/** 敌人副标题：境界之后带上属性与具名人物的命格，一眼看出对手是谁。 */
function enemySubtitle(enemy) {
  const realm = realmTitle({ realm: enemy?.realm, stage: enemy?.stage });
  const elementName = ROOT_ELEMENTS[enemy?.element]?.name;
  const traits = (enemy?.npcTraits || []).slice(0, 2);
  const parts = [realm];
  if (elementName) parts.push(`${elementName}属`);
  if (traits.length) parts.push(traits.join('、'));
  return parts.join(' · ');
}

function combatant({
  side,
  name,
  subtitle,
  hp,
  maxHp,
  prevHp,
  spirit,
  maxSpirit,
  prevSpirit,
  stats,
  statuses = [],
  low = false,
  down = false
}) {
  const glyph = name.includes('·') ? name.split('·').pop().slice(0, 1) : name.slice(0, 1);
  const auraKinds = new Set(statuses.map((status) => status.kind));
  return el(
    'div',
    { class: `combatant ${side} ${low ? 'low' : ''} ${down ? 'down' : ''}`.trim() },
    el('div', { class: 'combatant-tag' }, side === 'enemy' ? '敌' : '我'),
    el(
      'div',
      { class: 'combatant-avatar' },
      el('span', { class: 'avatar-halo' }),
      el('span', { class: 'avatar-rune' }, glyph),
      auraKinds.has('shield') ? el('span', { class: 'combatant-aura aura-shield' }) : null,
      auraKinds.has('poison') ? el('span', { class: 'combatant-aura aura-poison' }) : null,
      auraKinds.has('enrage') ? el('span', { class: 'combatant-aura aura-enrage' }) : null
    ),
    el('div', { class: 'combatant-name' }, name),
    el('div', { class: 'combatant-sub' }, subtitle),
    el(
      'div',
      { class: 'combatant-stats' },
      el('span', {}, `攻 ${stats.atk}`),
      el('span', {}, `防 ${stats.def}`),
      el('span', {}, `速 ${stats.agi}`)
    ),
    bar('气血', hp, maxHp, side === 'enemy' ? 'hp-enemy' : 'hp', prevHp),
    spirit !== undefined ? bar('灵力', spirit, maxSpirit, 'spirit', prevSpirit) : null,
    statuses.length
      ? el(
          'div',
          { class: 'combatant-status' },
          ...statuses.map((status) => {
            const detail =
              status.kind === 'shield'
                ? ` ${status.value}`
                : status.kind === 'enrage'
                  ? ` +${status.value}%`
                  : status.kind === 'poison'
                    ? ` -${status.value}`
                    : '';
            const turns = status.turns > 1 ? ` · ${status.turns}` : '';
            return el(
              'span',
              { class: `combat-status-tag ${status.kind}` },
              `${status.label}${detail}${turns}`
            );
          })
        )
      : null
  );
}

function actionButton(glyph, name, sub, onclick, primary = false, disabled = false) {
  const button = el(
    'button',
    {
      class: `battle-action ${primary ? 'primary' : ''}`,
      title: sub,
      disabled,
      onclick: () => {
        if (button.dataset.busy === '1') return;
        button.dataset.busy = '1';
        button.classList.add('pressed');
        // 先让按下态绘制一帧，再结算并播放特效，避免点击瞬间看起来像没反应
        requestAnimationFrame(() => {
          requestAnimationFrame(() => {
            button.classList.remove('pressed');
            if (button.isConnected) onclick();
          });
        });
      }
    },
    el('span', { class: 'action-glyph' }, glyph),
    el(
      'span',
      { class: 'action-text' },
      el('span', { class: 'action-name' }, name),
      el('span', { class: 'action-sub' }, sub)
    )
  );
  return button;
}

const PASSIVE_LABELS = {
  atk: '攻击',
  def: '防御',
  hp: '气血',
  spirit: '灵力',
  agi: '身法'
};

function passiveSummary(def) {
  return Object.entries(def?.passive || {})
    .map(([key, value]) => `${PASSIVE_LABELS[key] || key} +${value}`)
    .join('，');
}

function collectFx(events) {
  const fx = {
    enemyDamage: 0,
    playerDamage: 0,
    crit: false,
    missEnemy: false,
    missPlayer: false,
    guard: false,
    charge: false,
    charged: false,
    lethal: false,
    skill: null,
    element: null,
    effect: null,
    enemySkill: null,
    enemySkillElement: null,
    enemySkillEffect: null,
    reactions: [],
    groupHits: []
  };
  for (const event of events) {
    if (event.reaction) fx.reactions.push(event.reaction);
    if (event.tickTarget) continue;
    if (event.charge) fx.charge = true;
    if (event.charged) fx.charged = true;
    if (event.target === 'enemy') {
      if (event.absorbed && !event.damage && !fx.reactions.includes('破盾')) fx.reactions.push('护盾抵御');
      if (event.damage) fx.enemyDamage += event.damage;
      if (event.segments && !event.groupTarget) fx.segments = event.segments;
      if (event.groupTarget) {
        fx.groupHits.push({
          segments: event.segments,
          name: event.groupTarget,
          damage: Number(event.damage) || 0,
          absorbed: Number(event.absorbed) || 0,
          miss: Boolean(event.miss)
        });
      }
      if (event.crit) fx.crit = true;
      if (event.miss) fx.missEnemy = true;
      if (event.skill && !fx.skill && event.caster !== 'enemy') {
        fx.skill = event.skill;
        fx.element = event.element || null;
        fx.effect = event.effect || null;
      }
    }
    if (event.target === 'player') {
      if (event.skill && event.caster !== 'enemy' && (event.shield || event.heal !== undefined)) {
        fx.skill = event.skill;
        fx.selfCast = true;
      }
      if (event.heal) fx.heal = (fx.heal || 0) + event.heal;
      if (event.damage) fx.playerDamage += event.damage;
      if (event.miss) fx.missPlayer = true;
      if (event.guard) fx.guard = true;
      if (event.lethal) fx.lethal = true;
      if (event.skill && event.caster === 'enemy' && !fx.enemySkill) {
        fx.enemySkill = event.skill;
        fx.enemySkillElement = event.element || null;
        fx.enemySkillEffect = event.effect || null;
      }
    }
  }
  return fx;
}

function scheduleCombatSounds(fx, battle) {
  const impactDelay = fx.enemySkill ? (fx.skill ? 900 : 520) : fx.skill ? 500 : 120;
  if (fx.enemyDamage) {
    setTimeout(() => playSfx(fx.crit ? 'crit' : 'hit'), impactDelay);
  } else if (fx.missEnemy) {
    setTimeout(() => playSfx('miss'), impactDelay);
  }

  if (fx.playerDamage) {
    setTimeout(() => playSfx('hurt'), impactDelay + 280);
  } else if (fx.missPlayer) {
    setTimeout(() => playSfx('miss'), impactDelay + 280);
  }

  if (battle.over) {
    if (battle.winner === 'player') setTimeout(() => playSfx('victory'), impactDelay + 480);
    else if (battle.winner === 'enemy') setTimeout(() => playSfx('defeat'), impactDelay + 480);
    else setTimeout(() => playSfx('flee'), 220);
  }
}

function hexToRgba(hex, alpha) {
  const value = String(hex || '').replace('#', '');
  const r = parseInt(value.slice(0, 2), 16) || 255;
  const g = parseInt(value.slice(2, 4), 16) || 217;
  const b = parseInt(value.slice(4, 6), 16) || 138;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function appendSwordAccent(layer, variant) {
  if (variant === 'sword-ice') {
    for (let i = 1; i <= 4; i += 1) layer.append(el('div', { class: `ice-shard shard-${i}` }));
    layer.append(el('div', { class: 'ice-mist' }));
  } else if (variant === 'sword-thunder') {
    layer.append(el('div', { class: 'thunder-arc' }), el('div', { class: 'thunder-sky-flash' }));
  } else if (variant === 'sword-flame') {
    for (let i = 0; i < 8; i += 1) {
      const ember = el('span', { class: 'ember' });
      ember.style.left = `${18 + Math.random() * 16}%`;
      ember.style.setProperty('--tx', `${Math.round((Math.random() * 2 - 1) * 26)}px`);
      ember.style.setProperty('--delay', `${0.5 + Math.random() * 0.35}s`);
      layer.append(ember);
    }
    layer.append(el('div', { class: 'flame-haze' }));
  } else if (variant === 'sword-leaf' || variant === 'sword-wind') {
    for (let i = 1; i <= 3; i += 1) layer.append(el('div', { class: `wind-crescent wind-${i}` }));
  } else if (variant === 'sword-demon') {
    for (let i = 1; i <= 2; i += 1) layer.append(el('div', { class: `demon-claw claw-${i}` }));
  } else if (variant === 'sword-light') {
    layer.append(el('div', { class: 'light-rays' }), el('div', { class: 'light-halo' }));
  } else if (variant === 'sword-earth') {
    for (let i = 1; i <= 4; i += 1) layer.append(el('div', { class: `rock-spike spike-${i}` }));
  } else if (variant === 'sword-water') {
    layer.append(el('div', { class: 'water-wave wave-1' }), el('div', { class: 'water-wave wave-2' }));
  }
}

function appendSignature(layer, signature, variant = signature, formation = '') {
  if (signature === 'sword') {
    if (formation === 'pierce') {
      layer.append(el('div', { class: 'skill-sword sword-1 sword-heavy' }));
      for (let i = 1; i <= 3; i += 1) layer.append(el('div', { class: `sword-rain rain-${i}` }));
    } else if (formation === 'cross') {
      for (let i = 1; i <= 2; i += 1) layer.append(el('div', { class: `skill-sword sword-${i}` }));
      layer.append(
        el('div', { class: 'sword-cross cross-1' }),
        el('div', { class: 'sword-cross cross-2' })
      );
    } else {
      for (let i = 1; i <= 3; i += 1) layer.append(el('div', { class: `skill-sword sword-${i}` }));
      for (let i = 1; i <= 5; i += 1) layer.append(el('div', { class: `sword-rain rain-${i}` }));
    }
    appendSwordAccent(layer, variant);
  } else if (signature === 'thunder') {
    layer.append(el('div', { class: 'thunder-arc' }));
    for (let i = 1; i <= 3; i += 1) layer.append(el('div', { class: `thunder-strike strike-${i}` }));
    layer.append(el('div', { class: 'thunder-sky-flash' }));
  } else if (signature === 'flame') {
    for (let i = 1; i <= 3; i += 1) layer.append(el('div', { class: `flame-pillar pillar-${i}` }));
    for (let i = 0; i < 10; i += 1) {
      const ember = el('span', { class: 'ember' });
      ember.style.left = `${18 + Math.random() * 16}%`;
      ember.style.setProperty('--tx', `${Math.round((Math.random() * 2 - 1) * 26)}px`);
      ember.style.setProperty('--delay', `${0.5 + Math.random() * 0.35}s`);
      layer.append(ember);
    }
    layer.append(el('div', { class: 'flame-haze' }));
  } else if (signature === 'ice') {
    for (let i = 1; i <= 5; i += 1) layer.append(el('div', { class: `ice-shard shard-${i}` }));
    for (let i = 0; i < 6; i += 1) {
      const splinter = el('div', { class: 'ice-splinter' });
      splinter.style.setProperty('--tx', `${Math.round((Math.random() * 2 - 1) * 72)}px`);
      splinter.style.setProperty('--ty', `${Math.round((Math.random() * 2 - 1) * 52)}px`);
      splinter.style.setProperty('--delay', `${0.55 + Math.random() * 0.2}s`);
      layer.append(splinter);
    }
    layer.append(el('div', { class: 'ice-mist' }));
  } else if (signature === 'vine') {
    for (let i = 1; i <= 3; i += 1) layer.append(el('div', { class: `vine-whip whip-${i}` }));
    layer.append(el('div', { class: 'vine-bind' }));
  } else if (signature === 'demon') {
    for (let i = 1; i <= 3; i += 1) layer.append(el('div', { class: `demon-claw claw-${i}` }));
    layer.append(el('div', { class: 'demon-vortex' }));
  } else if (signature === 'light') {
    layer.append(el('div', { class: 'light-rays' }), el('div', { class: 'light-halo' }));
  } else if (signature === 'wind') {
    for (let i = 1; i <= 3; i += 1) layer.append(el('div', { class: `wind-crescent wind-${i}` }));
  } else if (signature === 'earth') {
    for (let i = 1; i <= 6; i += 1) layer.append(el('div', { class: `rock-spike spike-${i}` }));
  } else if (signature === 'water') {
    layer.append(el('div', { class: 'water-wave wave-1' }), el('div', { class: 'water-wave wave-2' }));
  }
}

function clearCast(arena){
  if(!arena) return;
  arena.__castGeneration=(arena.__castGeneration||0)+1;
  arena.__pixelFxCancel?.();
  for(const node of arena.querySelectorAll('.lite-cast,.skill-fx,.skill-vignette,.fx-residue,.arena-element-tint,.reaction-seal')) node.remove();
}

// 位置只在起手时读取一次。移动与淡出由浏览器合成，不逐帧读写像素。
function liteCast(arena,name,effect,fromEnemy,self,hit,profile){
  arena.querySelectorAll(".lite-cast").forEach(node=>node.remove());
  const source=arena.querySelector(fromEnemy?'.enemy .combatant-avatar':'.player .combatant-avatar');
  const target=self?source:arena.querySelector(fromEnemy?'.player .combatant-avatar':'.enemy .combatant-avatar');
  if(!source || !target) return;
  const box=arena.getBoundingClientRect();
  const point=node=>{
    const r=node.getBoundingClientRect();
    return [r.left+r.width/2-box.left,r.top+r.height/2-box.top];
  };
  const [x,y]=point(source),[tx,ty]=point(target);
  const layer=el('div',{class:'lite-cast','aria-hidden':'true'});
  layer.style.color=effect.color;
  const label=el('span',{},name);
  const bolt=el('i'),ring=el('b');
  layer.append(label,bolt,ring);
  arena.append(layer);
  const ms=Math.round(profile.delay*1000);
  const angle=Math.atan2(ty-y,tx-x);
  const move=(a,b)=>'translate3d('+a+'px,'+b+'px,0) rotate('+angle+'rad)';
  label.animate([{opacity:0},{opacity:1,offset:0.18},{opacity:1,offset:0.72},{opacity:0}],{duration:ms+260,fill:'both'});
  if(!self) bolt.animate([
    {transform:move(x,y)+' scaleX(.2)',opacity:0},
    {opacity:1,offset:.25},
    {transform:move(tx,hit?ty:ty-28)+' scaleX(1)',opacity:0.85}
  ],{duration:ms,easing:'ease-in'});
  if(hit) ring.animate([
    {transform:move(tx,ty)+' scale(.3)',opacity:1},
    {transform:move(tx,ty)+' scale(1.5)',opacity:0}
  ],{duration:320,delay:ms,easing:'ease-out'});
  setTimeout(()=>layer.remove(),ms+350);
}

export function animateSkill(arena, skillName, hit, state, extraDef = null, options = {}) {
  const effect = effectForSkill(state, skillName, extraDef?.name === skillName ? extraDef : null);
  const def = extraDef?.name === skillName ? extraDef : getSkillDef(state, skillName);
  const sequence = options.from !== 'enemy' && def?.choreography;
  const signature = skillSignature(skillName, effect);
  const variant = skillVariant(skillName, effect);
  if(document.body.classList.contains('fx-lite')){
    const profile=skillImpactProfile({visual:effect.visual,preset:effect.preset,signature:variant,hit});
    if(!document.body.classList.contains('reduce-motion')){
      liteCast(arena,skillName,effect,options.from==='enemy',options.selfCast || effect.preset==='shield',hit,profile);
    }
    if(!options.silent) playSkillVisual(effect.visual,effect.element,{delay:profile.delay});
    return {...profile,shake:0};
  }
  if (document.documentElement.classList.contains('native-app')) {
    arena.querySelectorAll('.skill-fx,.skill-vignette,.fx-residue,.arena-element-tint').forEach(node=>node.remove());
    arena.__pixelFxCancel?.();
  }
  const formation = signature === 'sword' ? swordFormation(skillName) : '';
  const fromEnemy = options.from === 'enemy';
  const layer = el('div', {
    class: `skill-fx skill-${effect.element} preset-${effect.preset} projectile-${effect.projectile} sig-${signature} variant-${variant} ${
      formation ? `formation-${formation} ` : ''
    }${hit ? '' : 'miss'}${fromEnemy ? ' from-enemy' : ''}`
  });
  layer.style.setProperty('--fx-color', effect.color);
  layer.style.setProperty('--fx-glow', hexToRgba(effect.color, 0.55));
  layer.append(el('div', { class: 'skill-calligraphy' }, skillName));
  const signatureLabel = SKILL_VARIANT_LABELS[variant] || SKILL_SIGNATURE_LABELS[signature];
  if (signatureLabel) {
    layer.append(el('div', { class: 'skill-sig-label' }, `· ${signatureLabel} ·`));
  }

  // 特效主体放进可整体镜像的舞台层，敌方施法时左右翻转，文字仍保持正向
  const stage = el('div', { class: 'skill-stage' });
  // 蓄势：施法者灵光与脚下法阵
  stage.append(
    el('div', { class: 'skill-cast-aura' }),
    el('div', { class: 'skill-rune' })
  );

  if (effect.preset === 'shield') {
    stage.append(el('div', { class: 'skill-shield' }));
  }

  if (!sequence && effect.projectile === 'blade') {
    stage.append(el('div', { class: 'skill-blade' }));
  } else if (!sequence && effect.projectile !== 'none') {
    stage.append(el('div', { class: `skill-orb projectile-${effect.projectile}` }));
  }

  // 飞行拖尾：直线飞行的光球/光弹额外留两道残影
  if (!sequence && effect.projectile !== 'none' && effect.projectile !== 'blade' && !['storm', 'shield'].includes(effect.preset)) {
    stage.append(
      el('div', { class: 'skill-trail trail-1' }),
      el('div', { class: 'skill-trail trail-2' })
    );
  }

  if (hit && effect.preset === 'slash') {
    for (let i = 1; i <= 3; i += 1) stage.append(el('div', { class: `skill-slash slash-${i}` }));
  }

  if (effect.preset === 'beam') stage.append(el('div', { class: 'skill-beam' }));

  if (hit && effect.preset === 'storm') {
    stage.append(
      el('div', { class: 'skill-bolt bolt-1' }),
      el('div', { class: 'skill-bolt bolt-2' }),
      el('div', { class: 'skill-bolt bolt-3' })
    );
  }

  if (!sequence && effect.preset !== 'shield') appendSignature(stage, signature, variant, formation);

  if (hit && !sequence && effect.preset !== 'shield') {
    stage.append(
      el('div', { class: 'skill-impact-core' }),
      el('div', { class: 'skill-impact-wave' }),
      el('div', { class: 'skill-ring ring-one' }),
      el('div', { class: 'skill-ring ring-two' })
    );
    if (effect.preset === 'bloom' || effect.preset === 'storm') {
      stage.append(el('div', { class: 'skill-ring ring-three' }));
    }

    const sparkCount = { slash: 18, storm: 32, bloom: 30, beam: 20, shield: 12, burst: 26 }[
      effect.preset
    ] || 20;
    for (let i = 0; i < sparkCount; i += 1) {
      const sizeClass = i % 5 === 0 ? ' spark-lg' : i % 3 === 0 ? ' spark-sm' : '';
      const spark = el('span', { class: `skill-spark${sizeClass}` });
      spark.style.setProperty('--tx', `${Math.round((Math.random() * 2 - 1) * 96)}px`);
      spark.style.setProperty('--ty', `${Math.round((Math.random() * 2 - 1) * 72)}px`);
      spark.style.setProperty('--delay', `${0.6 + Math.random() * 0.18}s`);
      stage.append(spark);
    }
  }
  layer.append(stage);

  arena.style.setProperty('--fx-color', effect.color);
  arena.style.setProperty('--fx-glow', hexToRgba(effect.color, 0.55));
  arena.classList.add('skill-casting');
  clearTimeout(arena.__castingTimer);
  arena.__castingTimer = setTimeout(() => arena.classList.remove('skill-casting'), 1500);

  const vignette = el('div', { class: 'skill-vignette' });
  arena.append(vignette);
  setTimeout(() => vignette.remove(), 1750);

  arena.append(layer);
  // 命中时刻与震屏档位由所选的 pixelfx 模块决定，音效、飘字与冲击帧都对齐到这一刻
  const profile = skillImpactProfile({
    visual: effect.visual,
    preset: effect.preset,
    signature: variant,
    hit
  });
  if (sequence || (!fromEnemy && def?.active && (state.player?.realm >= 2 || practiceOf(state.player,skillName).stage))) {
    playSequence(layer, { ...def, effect, realm:state.player?.realm || 0,
      practiceStage:practiceOf(state.player,skillName).stage,
      choreography:def.choreography || {circle:'rune',residue:'ring'} }, profile.delay * 1000, hit);
  }
  layer.style.setProperty('--impact-time', `${profile.delay}s`);
  if (!options.silent) playSkillVisual(effect.visual, effect.element, { delay: profile.delay });
  if (hit || !sequence) playSkillPixelFx(arena, {
    signature: variant,
    preset: effect.preset,
    projectile: effect.projectile,
    element: effect.element,
    color: effect.color,
    visual: effect.visual || '',
    hit,
    crit: Boolean(options.crit),
    name: skillName,
    from: options.from || ''
  });
  if (effect.color) {
    const tint = el('div', { class: 'arena-element-tint' });
    tint.style.setProperty('--tint', effect.color);
    tint.style.setProperty('--tint-glow', hexToRgba(effect.color, 0.22));
    arena.append(tint);
    setTimeout(() => tint.remove(), 1500);
  }
  const residue = el('div', { class: `fx-residue sig-${signature}` });
  residue.style.setProperty('--fx-color', effect.color);
  if (hit && !sequence && effect.preset !== 'shield') arena.append(residue);
  setTimeout(() => residue.remove(), 2600);
  setTimeout(() => layer.classList.add('impact'), Math.round(profile.delay * 1000));
  setTimeout(() => layer.remove(), 1900);
  return profile;
}

function spawnFloat(target, text, kind, color = null) {
  if (!target?.isConnected) return;
  const node = el('span', { class: `damage-float ${kind}` }, text);
  if (color) node.style.color = color;
  target.append(node);
  setTimeout(() => node.remove(), 1100);
}

function animateFx(arena, fx, state, extraDef = null, opts = {}) {
  const enemy = arena.querySelector('.combatant.enemy');
  const player = arena.querySelector('.combatant.player');
  if (!enemy || !player) return;

  const generation=arena.__castGeneration;
  const current=()=>arena.isConnected && arena.__castGeneration===generation;
  const lite=document.body.classList.contains('fx-lite');
  const groupHits = fx.groupHits || [];
  const ownHit = opts.targetName
    ? groupHits.find((hit) => hit.name === opts.targetName)
    : null;
  let enemyDamage = groupHits.length ? ownHit?.damage || 0 : fx.enemyDamage;
  let missEnemy = groupHits.length ? Boolean(ownHit?.miss) : Boolean(fx.missEnemy);
  if (!groupHits.length && opts.struckName && opts.targetName && opts.struckName !== opts.targetName) {
    // 原目标已倒下并自动切换，飘字只留在目标列表，不在新目标身上误飘
    enemyDamage = 0;
    missEnemy = false;
  }
  const heavyEnemy = enemyDamage >= Math.max(24, (Number(opts.targetMaxHp) || 0) * 0.16);
  const playerHeavy = fx.playerDamage >= Math.max(20, (Number(opts.playerMaxHp) || 0) * 0.15);

  const eventDef =
    fx.skill && (fx.element || fx.effect)
      ? { name: fx.skill, element: fx.element || undefined, effect: fx.effect || undefined }
      : null;
  const skillDef = extraDef?.name === fx.skill ? extraDef : eventDef;
  const skillColor = fx.skill
    ? effectForSkill(state, fx.skill, skillDef)?.color
    : null;
  const skillSig = fx.skill
    ? skillSignature(fx.skill, effectForSkill(state, fx.skill, skillDef))
    : '';

  const enemySkillDef =
    fx.enemySkill && (fx.enemySkillElement || fx.enemySkillEffect)
      ? {
          name: fx.enemySkill,
          element: fx.enemySkillElement || undefined,
          effect: fx.enemySkillEffect || undefined
        }
      : null;
  const enemySkillEffect = fx.enemySkill ? effectForSkill(state, fx.enemySkill, enemySkillDef) : null;
  const enemySkillProfile = enemySkillEffect
    ? skillImpactProfile({
        visual: enemySkillEffect.visual,
        preset: enemySkillEffect.preset,
        signature: skillVariant(fx.enemySkill, enemySkillEffect),
        hit: true
      })
    : null;

  // 先按选定特效算出命中时刻与震屏档位，再让飘字与受击表现使用同一时刻
  const profile = fx.skill
    ? animateSkill(arena, fx.skill, fx.selfCast || !missEnemy, state, skillDef, { crit: fx.crit, selfCast:fx.selfCast })
    : null;
  const skillDelay = profile ? Math.round(profile.delay * 1000) : 0;
  const impactShake = fx.selfCast ? 0 : profile ? profile.shake : 0;
  if (fx.heal) setTimeout(() => spawnFloat(player, '+' + fx.heal, 'heal', '#94efbd'), skillDelay);

  // 敌方术法排在玩家技能结算之后起手，两套演出不叠在一起
  const enemyCastStart = fx.enemySkill ? skillDelay + (fx.skill ? 420 : 0) : 0;
  const enemyCastDelay =
    enemyCastStart + Math.round((enemySkillProfile?.delay || 0.5) * 1000);

  if (!fx.skill && (enemyDamage || missEnemy)) {
    player.classList.add('lunging');
    setTimeout(() => player.classList.remove('lunging'), 460);
  }

  if (fx.guard) {
    player.classList.add('guarding');
    spawnFloat(player, '守', 'guard');
    setTimeout(() => player.classList.remove('guarding'), 700);
  }

  if (fx.charge) {
    player.classList.add('charging');
    spawnFloat(player, '蓄势', 'charge');
    setTimeout(() => player.classList.remove('charging'), 900);
  }

  if (fx.skill) {
    player.classList.add('casting');
    setTimeout(() => player.classList.remove('casting'), 900);
  }

  if (fx.enemySkill) {
    enemy.classList.add('casting');
    setTimeout(() => enemy.classList.remove('casting'), 900);
    setTimeout(() => {
      if(!current()) return;
      animateSkill(arena, fx.enemySkill, true, state, enemySkillDef, { from: 'enemy' });
      if(lite) return;
      if (enemySkillProfile?.shake >= 2) {
        arena.classList.add('shake');
        setTimeout(() => arena.classList.remove('shake'), 420);
      } else if (enemySkillProfile?.shake >= 1) {
        arena.classList.add('shake-soft');
        setTimeout(() => arena.classList.remove('shake-soft'), 360);
      }
    }, enemyCastStart);
  }

  const enemyImpact = () => {
    if(!current()) return;
    if (enemyDamage) {
      enemy.classList.add('hit');
      if (skillSig) enemy.classList.add(`hit-${skillSig}`);
      if (fx.skill && skillColor) {
        enemy.style.setProperty('--fx-color', skillColor);
        enemy.style.setProperty('--fx-glow', hexToRgba(skillColor, 0.55));
        enemy.classList.add('skill-hit');
        setTimeout(() => enemy.classList.remove('skill-hit'), 650);
      }
      const parts = ownHit?.segments || fx.segments;
      const amounts = parts?.length && parts.reduce((a, b) => a + b, 0) === enemyDamage
        ? parts : [enemyDamage];
      const kind = (fx.crit ? 'crit' : fx.skill ? 'enemy-damage skill-hit' : 'enemy-damage') +
        (heavyEnemy ? ' heavy' : '');
      amounts.forEach((amount, i) => {
        const show = () => spawnFloat(enemy, '-' + amount, kind, fx.crit ? null : skillColor);
        if (i) setTimeout(show, i * 115);
        else show();
      });
      setTimeout(() => {
        enemy.classList.remove('hit');
        if (skillSig) enemy.classList.remove(`hit-${skillSig}`);
      }, skillSig ? 900 : 520);
      if (!lite && fx.charged) {
        arena.classList.add('shake');
        setTimeout(() => arena.classList.remove('shake'), 520);
      }
    } else if (missEnemy) {
      spawnFloat(enemy, '落空', 'miss');
    }

    // 震屏强度由模块打击表与暴击决定，群攻只保底轻震
    if (lite || missEnemy || fx.selfCast) return;
    if (fx.crit || impactShake >= 2) {
      arena.classList.add('shake');
      if (fx.crit) arena.classList.add('crit-flash');
      setTimeout(() => arena.classList.remove('crit-flash', 'shake'), 520);
    } else if (groupHits.length >= 2 || impactShake >= 1) {
      arena.classList.add('shake-soft');
      setTimeout(() => arena.classList.remove('shake-soft'), 380);
    }
  };

  if (skillDelay) setTimeout(enemyImpact, skillDelay);
  else enemyImpact();

  setTimeout(() => {
    if (fx.playerDamage) {
      if (!fx.skill && !fx.enemySkill) {
        enemy.classList.add('lunging');
        setTimeout(() => enemy.classList.remove('lunging'), 460);
      }
      player.classList.add('hit');
      spawnFloat(player, `-${fx.playerDamage}`, `player-damage${playerHeavy ? ' heavy' : ''}`);
      setTimeout(() => player.classList.remove('hit'), 520);
      if (fx.lethal) {
        arena.classList.add('lethal-flash');
        setTimeout(() => arena.classList.remove('lethal-flash'), 900);
      }
    } else if (fx.missPlayer) {
      spawnFloat(player, '避开', 'miss');
    }
  }, fx.enemySkill ? enemyCastDelay + 260 : skillDelay + 300);
}

function animateBars(scope) {
  const bars = scope.querySelectorAll('.bar-fill[data-from], .bar-ghost[data-from]');
  const native=document.documentElement.classList.contains('native-app');
  const updates=[];
  for(const fill of bars){
    const from=Math.max(0,Math.min(100,Number(fill.dataset.from)||0));
    const to=Math.max(0,Math.min(100,Number(fill.dataset.to)||0));
    if(native){
      fill.classList.add('bar-scale');
      fill.style.width='100%';
    }
    const key=native?'transform':'width';
    const value=n=>native?'scaleX('+n/100+')':n+'%';
    fill.style[key]=value(from);
    updates.push([fill,key,value(to)]);
  }
  if(!updates.length) return;
  // 批量提交起始值，所有血条和灵力条共用一次布局。
  void updates[0][0].offsetWidth;
  for(const [fill,key,to] of updates) fill.style[key]=to;
}

function buildResult(battle, lastResult) {
  const victory = battle.winner === 'player';
  const defeat = battle.winner === 'enemy';
  const title = battle.mode==='spar' ? (victory?'切磋得胜':'切磋落败') : victory ? '斗法得胜' : defeat ? '斗法落败' : '全身而退';
  const mark = victory ? '胜' : defeat ? '败' : '退';
  const rewards = lastResult?.rewards;

  const cells = rewards
    ? [
        ['修为', `+${rewards.exp}`],
        ['灵石', `+${rewards.stones}`],
        ['战利品', rewards.drop ? getItemDef(state, rewards.drop)?.name || '一件' : '无']
      ]
    : [];
  const stats = battle.stats;
  const statCells = stats
    ? [
        ['回合', `${battle.turn}`],
        ['造成伤害', `${stats.dealt}`],
        ['承受伤害', `${stats.taken}`],
        ['最高单击', `${stats.maxHit}`],
        ['大成功', `${stats.crits}`]
      ]
    : [];
  // 败北代价单独列出，让玩家一眼看到损失
  const costCells =
    defeat && (lastResult?.lostStones || lastResult?.lostExp)
      ? [
          lastResult.lostStones ? ['遗失灵石', `-${lastResult.lostStones}`] : null,
          lastResult.lostExp ? ['修为倒退', `-${lastResult.lostExp}`] : null
        ].filter(Boolean)
      : [];

  return el(
    'div',
    { class: `battle-result ${victory ? 'victory' : defeat ? 'defeat' : 'neutral'}` },
    el('div', { class: 'result-mark' }, mark),
    el('div', { class: 'battle-result-title' }, title),
    lastResult?.karma ? el('div', { class: 'battle-result-sub' }, '因果 · ' + lastResult.karma) : null,
    lastResult?.masteryNote ? el('div', { class: 'battle-result-sub' }, lastResult.masteryNote) : null,
    el(
      'div',
      { class: 'battle-result-sub' },
      battle.mode==='spar' ? '点到为止 · 双方平安' : victory
        ? '气机平复，战利入囊。'
        : defeat
          ? battle.mode === 'spar' || battle.boat === 0 ? '本场挑战未能取胜。' : '你气血仅余一线，需尽快调息。'
          : '你收敛气息，退出了这场争斗。'
    ),
    lastResult?.narrative
      ? el('div', { class: 'battle-result-narrative' }, lastResult.narrative)
      : null,
    cells.length
      ? el(
          'div',
          { class: 'reward-grid' },
          ...cells.map(([label, value]) =>
            el(
              'div',
              { class: 'reward-cell' },
              el('span', {}, label),
              el('b', {}, value)
            )
          )
        )
      : null,
    costCells.length
      ? el(
          'div',
          { class: 'reward-grid battle-cost-grid' },
          ...costCells.map(([label, value]) =>
            el(
              'div',
              { class: 'reward-cell' },
              el('span', {}, label),
              el('b', {}, value)
            )
          )
        )
      : null,
    statCells.length
      ? el(
          'div',
          { class: 'reward-grid battle-stat-grid' },
          ...statCells.map(([label, value]) =>
            el(
              'div',
              { class: 'reward-cell' },
              el('span', {}, label),
              el('b', {}, value)
            )
          )
        )
      : null,
    el('button', { class: 'primary', onclick: () => forceClose() }, '收功')
  );
}
