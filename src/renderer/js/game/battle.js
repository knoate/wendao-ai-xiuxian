import { createRng } from '../util/rng.js';
import { clamp } from '../util/clamp.js';
import {
  ITEMS,
  attackOf,
  defenseOf,
  agilityOf,
  maxHp,
  maxSpirit,
  getItemDef,
  rootSkillMultiplier
} from './stats.js';
import { addItem, addLog, countItem, gainExp, removeItem } from './state.js';
import {
  firstActiveSkill,
  getSkillDef,
  skillCooldown,
  skillRole,
  skillTarget
} from './skills.js';
import { npcAffinity, normalizeNpcSkills } from './npcs.js';
import { healingMultiplier } from './proficiency.js';
import { dropSkillManual } from './learning.js';

/** AI 在正文结尾用该标记表示“到此为止，接下来交给斗法系统”。 */
export const BATTLE_MARKER = '[[交手]]';

const BATTLE_RESULT_MARKERS = [
  '倒地',
  '尸',
  '气绝',
  '毙命',
  '断气',
  '死透',
  '血泊',
  '得胜',
  '战利品',
  '搜刮',
  '斩杀',
  '击杀',
  '击毙',
  '溃败',
  '败退',
  '求饶',
  '缴获'
];

const BATTLE_EXCHANGE_MARKERS = [
  '刺入',
  '刺向',
  '刺穿',
  '斩向',
  '斩落',
  '斩中',
  '劈向',
  '劈落',
  '砍向',
  '砍中',
  '砸向',
  '砸在',
  '轰在',
  '轰向',
  '扑至',
  '扑到',
  '扑向',
  '击中',
  '命中',
  '一拳',
  '一掌',
  '一脚',
  '踢向',
  '掷出',
  '血溅',
  '血花',
  '折断'
];

/**
 * 战斗场景只保留“交手在即”的部分：优先在 [[交手]] 处截断，
 * 并丢弃写到实际交手、胜负、死亡、搜刮的段落，避免 AI 先替斗法系统结算。
 */
export function trimNarrativeBeforeBattle(text, encounter = null) {
  const raw = String(text || '').replace(/\r/g, '').trim();
  if (!raw) return '';
  const markerIndex = raw.indexOf(BATTLE_MARKER);
  const source = markerIndex === -1 ? raw : raw.slice(0, markerIndex);
  const paragraphs = source.split(/\n{2,}/);
  const isBattleText = (paragraph) =>
    BATTLE_RESULT_MARKERS.some((marker) => paragraph.includes(marker)) ||
    BATTLE_EXCHANGE_MARKERS.some((marker) => paragraph.includes(marker));
  const cutIndex = paragraphs.findIndex(isBattleText);
  const kept = (cutIndex === -1 ? paragraphs : paragraphs.slice(0, cutIndex))
    .join('\n\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  if (kept) return kept;
  const name = String(encounter?.name || '').trim();
  return `${name ? `你与${name}` : '双方'}狭路相逢，交手在即。`;
}

export const STATUS_LABELS = {
  poison: '中毒',
  stun: '眩晕',
  shield: '护盾',
  enrage: '增伤'
};

export function statusList(statuses = {}) {
  return Object.entries(statuses)
    .filter(([, status]) => status && status.turns > 0)
    .map(([kind, status]) => ({
      kind,
      label: STATUS_LABELS[kind] || kind,
      turns: Math.max(1, Math.round(Number(status.turns) || 1)),
      value: Math.max(0, Math.round(Number(status.value) || 0))
    }));
}

export function createBattle(state, enemy, extraEnemies = []) {
  const player = state.player;
  player.rngSeed = ((player.rngSeed || 1) + 1) >>> 0;
  const atk = attackOf(player, state);
  const targets = [enemy, ...(Array.isArray(extraEnemies) ? extraEnemies : [])].filter(Boolean);
  const playerRealm = Math.max(0, Math.round(Number(player.realm) || 0));
  const enemyGap = Math.max(0, Math.round(Number(enemy?.realm) || 0) - playerRealm);
  const allies = (state.npcs || [])
    .filter((npc) => npc.companion && npc.name)
    .slice(0, 2)
    .map((npc) => ({
      id: npc.id,
      name: npc.name,
      power: Math.max(1, Math.round(atk * (0.18 + Math.max(0, npcAffinity(npc)) / 500))),
      skills: normalizeNpcSkills(npc.skills)
    }));
  const log = [{ kind: 'system', text: `${enemy.name}拦住了你的去路。` }];
  if (enemyGap > 0) {
    log.push({
      kind: 'system',
      text: `${enemy.name}的境界高出你 ${enemyGap} 重，举手投足间带着境界压制。`
    });
  }
  return {
    enemy,
    targets,
    allies,
    playerRealm,
    turn: 0,
    seed: player.rngSeed,
    rngCount: 0,
    log,
    over: false,
    winner: null,
    equalTurns: false,
    playerHp: player.hp,
    playerMaxHp: maxHp(player, state),
    playerSpirit: player.spirit,
    playerMaxSpirit: maxSpirit(player, state),
    playerStatus: {},
    enemyStatus: {},
    skillCooldowns: {},
    enemySkillCooldowns: targets.map(() => ({})),
    defending: false,
    talismanUsed: false,
    fleeAttempts: 0
  };
}

export function cooldownRemaining(battle, skillName) {
  const status = battle?.skillCooldowns?.[skillName];
  return Math.max(0, Math.round(Number(status?.turns ?? status) || 0));
}

function startCooldown(group, skillName, def) {
  const turns = skillCooldown(def);
  if (turns > 0) group[skillName] = { turns, fresh: true };
}

function enemyCooldownGroup(battle, actor) {
  const targets = battle.targets || [battle.enemy];
  const index = Math.max(0, targets.indexOf(actor));
  if (!Array.isArray(battle.enemySkillCooldowns)) battle.enemySkillCooldowns = [];
  while (battle.enemySkillCooldowns.length < targets.length) battle.enemySkillCooldowns.push({});
  if (!battle.enemySkillCooldowns[index]) battle.enemySkillCooldowns[index] = {};
  return battle.enemySkillCooldowns[index];
}

function enemyCooldownRemaining(battle, actor, skill) {
  const name = skill.name || skill.type;
  const status = enemyCooldownGroup(battle, actor)[name];
  return Math.max(0, Math.round(Number(status?.turns ?? status) || 0));
}

/**
 * 脱身成功率：按存活敌人中最快的身法与最高档位计算追击压力，
 * 每多一个敌人再额外降低成功率；连续尝试与伤势同样影响，最高 90%，最低 5%。
 */
export function fleeChance(state, battle) {
  const targets = (
    battle?.targets || (battle?.enemy ? [battle.enemy] : [])
  ).filter((target) => target && target.hp > 0);
  if (!targets.length) return 0;
  const player = state?.player;
  const agi = agilityOf(player, state);
  const hpRatio =
    (Number(battle.playerHp) || 0) / Math.max(1, Number(battle.playerMaxHp) || 1);
  const attempts = Math.max(0, Number(battle.fleeAttempts) || 0);
  const fastest = Math.max(...targets.map((target) => Number(target.agi) || 0));
  const strictest = Math.max(
    ...targets.map((target) => Math.max(0, Math.min(3, Number(target.tier) || 0)))
  );
  const outnumbered = targets.length - 1;
  let chance = 40 + (agi - fastest) * 4;
  if (hpRatio < 0.35) chance -= 12;
  else if (hpRatio < 0.6) chance -= 5;
  chance -= attempts * 10;
  chance -= strictest * 3;
  chance -= outnumbered * 8;
  return clamp(Math.round(chance), 5, 90);
}

function livingTargets(battle) {
  return (battle.targets || [battle.enemy]).filter((target) => target && target.hp > 0);
}

function activeTarget(battle) {
  return battle.enemy?.hp > 0 ? battle.enemy : livingTargets(battle)[0] || null;
}

/** 主目标沿用 battle.enemyStatus，额外目标各用自己的 status。 */
function statusOf(battle, target) {
  if (!target) return {};
  if (target === battle.enemy) {
    if (!battle.enemyStatus) battle.enemyStatus = {};
    return battle.enemyStatus;
  }
  if (!target.status) target.status = {};
  return target.status;
}

export function battleAction(state, battle, actionId, skillNameOverride, itemId, targetName) {
  if (battle.over) return { events: [] };

  const player = state.player;
  const enemy = battle.enemy;
  const chosenTarget = targetName
    ? (battle.targets || [battle.enemy]).find((target) => target?.name === targetName && target.hp > 0)
    : null;
  const events = [];
  const rng = createRng((battle.seed + battle.rngCount * 2654435761) >>> 0);
  battle.rngCount += 1;
  if (!battle.playerStatus) battle.playerStatus = {};
  if (!battle.enemyStatus) battle.enemyStatus = {};

  const atk = attackOf(player, state);
  const def = defenseOf(player, state);
  const stunned = Number(battle.playerStatus.stun?.turns) > 0;

  if (stunned) {
    battle.defending = false;
    events.push({
      kind: 'bad',
      text: '你神魂未定，身子僵在原地，未能出手。',
      target: 'player',
      status: 'stun'
    });
  } else if (actionId === 'item') {
    useBattleItem(state, battle, itemId, events);
  } else if (actionId === 'flee') {
    const chance = fleeChance(state, battle);
    const roll = rng.d100();
    battle.fleeAttempts = (Number(battle.fleeAttempts) || 0) + 1;
    events.push({ kind: 'system', text: `你拔腿便走（成功率 ${chance}%，掷出 ${roll}）。` });
    if (roll <= chance) {
      battle.over = true;
      battle.winner = 'fled';
      events.push({ kind: 'good', text: '你借着地形摆脱了追击。' });
      syncPlayer(state, battle);
      return { events, over: true };
    }
    events.push({
      kind: 'bad',
      text:
        battle.fleeAttempts > 1
          ? '对方紧咬不放，你步伐已乱，未能脱身。'
          : '对方紧咬不放，你未能脱身，反被抓住破绽。'
    });
  } else if (actionId === 'defend') {
    battle.defending = true;
    battle.playerSpirit = Math.min(battle.playerMaxSpirit, battle.playerSpirit + 8);
    events.push({ kind: 'system', text: '你收敛气息凝神守御，本回合所受伤害减半，灵力 +8。', target: 'player', guard: true });
  } else if (actionId === 'skill') {
    // 演武测试可携带临时功法定义，优先于存档中的同名功法
    const ephemeral = battle.testSkillDef?.name === skillNameOverride ? battle.testSkillDef : null;
    const sandboxDef = battle.sandboxSkillDefs?.[skillNameOverride] || null;
    const requested =
      ephemeral || sandboxDef || (skillNameOverride ? getSkillDef(state, skillNameOverride) : null);
    const active = requested?.active
      ? { name: skillNameOverride, def: requested }
      : skillNameOverride
        ? null
        : firstActiveSkill(state);
    const skillName = active?.name;
    const skill = active?.def || null;
    if (!skill) {
      events.push({ kind: 'bad', text: '你尚未习得可催动的术法，只得挥拳上前。' });
      playerAttack(state, battle, rng, events, atk, enemy);
    } else if (cooldownRemaining(battle, skillName) > 0) {
      events.push({
        kind: 'bad',
        text: `「${skillName}」尚在调息，还需 ${cooldownRemaining(battle, skillName)} 回合。`
      });
    } else if (battle.playerSpirit < skill.active.cost) {
      events.push({ kind: 'bad', text: `灵力不足，无法催动「${skillName}」。` });
      battle.playerSpirit = Math.min(battle.playerMaxSpirit, battle.playerSpirit + 2);
    } else {
      battle.playerSpirit -= skill.active.cost;
      if (!battle.skillCooldowns) battle.skillCooldowns = {};
      startCooldown(battle.skillCooldowns, skillName, skill);
      if (skillRole(skill) === 'support') {
        const value = Math.max(1, Math.round(skill.active.power));
        const turns = 3;
        const current = battle.playerStatus.shield;
        if (current && current.turns > 0) {
          current.value = Math.max(current.value, value);
          current.turns = Math.max(current.turns, turns);
        } else {
          battle.playerStatus.shield = { turns, value };
        }
        events.push({
          kind: 'good',
          text: `你催动「${skillName}」，灵力化罩护住周身，获得 ${value} 点护盾（${turns} 回合）。`,
          target: 'player',
          skill: skillName,
          status: 'shield',
          statusTarget: 'player',
          shield: value
        });
      } else if (skillTarget(skill) === 'all') {
        const targets = livingTargets(battle);
        events.push({
          kind: 'system',
          text: `你催动「${skillName}」，灵光铺展，同时攻向 ${targets.length} 个目标。`,
          skill: skillName
        });
        for (const target of targets) {
          const affinity = rootSkillMultiplier(player, skill.element);
          // 多个目标时每个目标约承受七成；只有一个目标时不衰减
          const spread = targets.length > 1 ? 0.7 : 1;
          const base = (atk * 1.1 + skill.active.power) * affinity * spread;
          const raw = Math.max(
            1,
            Math.round(base * rng.float(0.85, 1.15) - (Number(target.def) || 0) * 0.4)
          );
          const dealt = dealTargetDamage(battle, target, raw);
          events.push({
            kind: 'player',
            text: `「${skillName}」扫过${target.name}，造成 ${dealt.damage} 点伤害${
              dealt.absorbed ? `（护盾抵消 ${dealt.absorbed}）` : ''
            }${affinity > 1 ? '，灵根契合' : ''}。`,
            target: 'enemy',
            groupTarget: target.name,
            damage: dealt.damage,
            absorbed: dealt.absorbed,
            skill: skillName,
            affinity
          });
        }
      } else {
        const target = chosenTarget || activeTarget(battle);
        if (target) {
          const gap = realmGap(battle, target);
          const hit = clamp(60 + (atk - target.def) * 4 - gap * 7, 25, 95);
          const roll = rng.d100();
          if (roll <= hit) {
            const affinity = rootSkillMultiplier(player, skill.element);
            const base = (atk * 1.1 + skill.active.power) * affinity;
            const raw = Math.max(
              1,
              Math.round(base * rng.float(0.85, 1.15) - target.def * 0.4)
            );
            const dealt = dealTargetDamage(battle, target, raw);
            events.push({
              kind: 'player',
              text: `你催动「${skillName}」，命中${target.name}（命中 ${hit}%，掷出 ${roll}），造成 ${
                dealt.damage
              } 点伤害${dealt.absorbed ? `（护盾抵消 ${dealt.absorbed}）` : ''}${
                affinity > 1 ? '，灵根契合' : ''
              }。`,
              target: 'enemy',
              damage: dealt.damage,
              absorbed: dealt.absorbed,
              skill: skillName,
              affinity
            });
          } else {
            events.push({
              kind: 'bad',
              text: `你催动「${skillName}」，却被${target.name}堪堪避开（命中 ${hit}%，掷出 ${roll}）。`,
              target: 'enemy',
              miss: true,
              skill: skillName
            });
          }
        }
      }
    }
  } else {
    const target = chosenTarget || activeTarget(battle);
    if (target) playerAttack(state, battle, rng, events, atk, target);
  }

  if (!battle.over) allyAssist(battle, rng, events);

  if (livingTargets(battle).length === 0) {
    battle.over = true;
    battle.winner = 'player';
    events.push({
      kind: 'good',
      text:
        (battle.targets?.length || 1) > 1
          ? '场中群敌尽数倒下。'
          : `${enemy.name}轰然倒地，再无声息。`
    });
  } else if (!battle.over) {
    // 存活敌人逐个出手；守御对本回合所有来袭都减半
    const wasDefending = battle.defending;
    battle.defending = false;
    for (const actor of livingTargets(battle)) {
      if (battle.over) break;
      enemyTurn(state, battle, rng, events, def, actor, wasDefending);
    }
  }

  if (!battle.over) {
    tickStatuses(state, battle, events);
    tickCooldowns(battle);
  }

  battle.turn += 1;
  if (!battle.over && !battle.testMode && battle.turn >= 30) {
    const playerRatio = battle.playerHp / battle.playerMaxHp;
    const enemyRatio = enemy.hp / enemy.maxHp;
    battle.over = true;
    battle.winner = playerRatio >= enemyRatio ? 'player' : 'enemy';
    battle.equalTurns = true;
    events.push({ kind: 'system', text: '鏖战三十回合，双方气力将尽，各自退开。' });
  }

  syncPlayer(state, battle);
  return { events, over: battle.over, winner: battle.winner };
}

function useBattleItem(state, battle, itemId, events) {
  const def = getItemDef(state, itemId);
  if (!def) {
    events.push({ kind: 'bad', text: '你身上没有这件东西。' });
    return;
  }
  if (countItem(state, itemId) <= 0) {
    events.push({ kind: 'bad', text: `你身上没有${def.name}。` });
    return;
  }
  const boost = healingMultiplier(state);
  const baseHeal = Number(def.effect?.heal ?? (def.type === 'heal' ? def.value : 0));
  const baseSpirit = Number(def.effect?.spirit ?? (def.type === 'spirit' ? def.value : 0));
  const heal = baseHeal > 0 ? Math.max(1, Math.round(baseHeal * boost)) : 0;
  const spirit = baseSpirit > 0 ? Math.max(1, Math.round(baseSpirit * boost)) : 0;
  if (heal <= 0 && spirit <= 0) {
    events.push({ kind: 'bad', text: `${def.name}在斗法中派不上用场。` });
    return;
  }
  const needHeal = heal > 0 && battle.playerHp < battle.playerMaxHp;
  const needSpirit = spirit > 0 && battle.playerSpirit < battle.playerMaxSpirit;
  if (!needHeal && !needSpirit) {
    events.push({ kind: 'bad', text: `你气血与灵力充盈，无需服用${def.name}。` });
    return;
  }
  if (!battle.testMode) removeItem(state, itemId, 1);
  if (heal > 0) {
    const before = battle.playerHp;
    battle.playerHp = Math.min(battle.playerMaxHp, battle.playerHp + heal);
    events.push({
      kind: 'good',
      text: `你服下${def.name}，气血恢复 ${Math.round(battle.playerHp - before)} 点。`,
      target: 'player',
      heal: Math.round(battle.playerHp - before)
    });
  }
  if (spirit > 0) {
    const before = battle.playerSpirit;
    battle.playerSpirit = Math.min(battle.playerMaxSpirit, battle.playerSpirit + spirit);
    events.push({
      kind: 'good',
      text: `药力化开，灵力恢复 ${Math.round(battle.playerSpirit - before)} 点。`,
      target: 'player'
    });
  }
}

function absorbPlayerShield(battle, raw) {
  let damage = Math.max(0, Math.round(raw));
  const shield = battle.playerStatus?.shield;
  let absorbed = 0;
  if (shield && shield.turns > 0 && shield.value > 0) {
    absorbed = Math.min(shield.value, damage);
    shield.value -= absorbed;
    damage -= absorbed;
    if (shield.value <= 0) delete battle.playerStatus.shield;
  }
  return { damage, absorbed };
}

function realmGap(battle, target) {
  return Math.max(0, Math.round(Number(target?.realm) || 0) - (Number(battle.playerRealm) || 0));
}

/** 境界压制：越阶攻击的伤害会被压低，且单次伤害不能超过目标气血的一定比例。 */
function suppressOutgoing(battle, target, amount) {
  const gap = realmGap(battle, target);
  if (!gap) return amount;
  const factor = 0.72 ** gap;
  const capRatio = gap === 1 ? 0.14 : gap === 2 ? 0.1 : 0.06;
  const cap = Math.max(1, Math.round((Number(target.maxHp) || 0) * capRatio));
  return Math.max(1, Math.min(Math.round(amount * factor), cap));
}

/** 境界压制：高境界敌人对玩家的伤害会被放大，并有最低伤害保底。 */
function amplifyIncoming(battle, actor, amount) {
  const gap = Math.max(0, Math.round(Number(actor?.realm) || 0) - (Number(battle.playerRealm) || 0));
  if (!gap) return amount;
  const factor = 1 + gap * 0.3;
  const floorRatio = gap === 1 ? 0.18 : gap === 2 ? 0.18 : 0.24;
  const floor = Math.round((Number(battle.playerMaxHp) || 0) * floorRatio);
  return Math.max(Math.round(amount * factor), floor);
}

function dealTargetDamage(battle, target, raw) {
  if (!target) return { damage: 0, absorbed: 0 };
  const amount = suppressOutgoing(battle, target, Math.max(1, Math.round(raw)));
  const shield = target === battle.enemy ? battle.enemyStatus?.shield : target.status?.shield;
  let absorbed = 0;
  let damage = amount;
  if (shield && shield.turns > 0 && shield.value > 0) {
    absorbed = Math.min(shield.value, damage);
    shield.value -= absorbed;
    damage -= absorbed;
    if (shield.value <= 0) {
      if (target === battle.enemy) delete battle.enemyStatus.shield;
      else if (target.status) delete target.status.shield;
    }
  }
  target.hp = Math.max(0, target.hp - damage);
  return { damage, absorbed };
}

function playerAttack(state, battle, rng, events, atk, enemy) {
  const player = state.player;
  const gap = realmGap(battle, enemy);
  const hit = clamp(Math.round(55 + (atk - enemy.def) * 4 - gap * 7), 20, 95);
  const roll = rng.d100();
  if (roll > hit) {
    events.push({
      kind: 'bad',
      text: `你攻向${enemy.name}，却出手落空（命中 ${hit}%，掷出 ${roll}）。`,
      target: 'enemy',
      miss: true
    });
    return;
  }
  const critChance = clamp(Math.round(3 + (player.attrs.luck || 5) * 0.4), 3, 20);
  const critRoll = rng.d100();
  const crit = critRoll <= critChance;
  const raw = atk * rng.float(0.85, 1.15) - enemy.def * 0.4;
  const dealt = dealTargetDamage(battle, enemy, crit ? raw * 1.6 : raw);
  events.push({
    kind: 'player',
    text: `你欺身而进，攻向${enemy.name}（命中 ${hit}%，掷出 ${roll}），造成 ${dealt.damage} 点伤害${
      dealt.absorbed ? `（护盾抵消 ${dealt.absorbed}）` : ''
    }${crit ? '，正中要害' : ''}。`,
    target: 'enemy',
    damage: dealt.damage,
    absorbed: dealt.absorbed,
    crit
  });
}

function chooseAllySkill(ally, rng) {
  const skills = (ally.skills || []).filter((skill) => skill && skill.type);
  if (!skills.length) return null;
  const skill = skills[rng.int(0, skills.length - 1)];
  const chance = clamp(Math.round(Number(skill.chance) || 30), 5, 95);
  return rng.d100() <= chance ? skill : null;
}

function castAllySkill(battle, ally, skill, events, target = battle.enemy) {
  const enemy = target;
  const label = `「${skill.name}」`;
  if (skill.type === 'poison') {
    const value = Math.max(1, Math.round(Number(skill.value) || 3));
    const turns = clamp(Math.round(Number(skill.turns) || 3), 1, 5);
    applyStatus(statusOf(battle, target), 'poison', { turns, value });
    events.push({
      kind: 'ally',
      text: `同伴${ally.name}催动${label}，${enemy.name}中毒了（每回合 -${value} 气血，${turns} 回合）。`,
      target: 'enemy',
      status: 'poison',
      statusTarget: 'enemy',
      ally: ally.name,
      skill: skill.name,
      element: skill.element,
      effect: skill.effect
    });
    return true;
  }
  if (skill.type === 'stun') {
    applyStatus(statusOf(battle, target), 'stun', { turns: 1 });
    events.push({
      kind: 'ally',
      text: `同伴${ally.name}催动${label}，${enemy.name}神魂一滞，下回合无法出手。`,
      target: 'enemy',
      status: 'stun',
      statusTarget: 'enemy',
      ally: ally.name,
      skill: skill.name,
      element: skill.element,
      effect: skill.effect
    });
    return true;
  }
  if (skill.type === 'heal') {
    const value = Math.max(1, Math.round(Number(skill.value) || 5));
    const before = battle.playerHp;
    battle.playerHp = Math.min(battle.playerMaxHp, battle.playerHp + value);
    events.push({
      kind: 'ally',
      text: `同伴${ally.name}催动${label}，为你回复 ${Math.round(battle.playerHp - before)} 点气血。`,
      target: 'player',
      ally: ally.name,
      skill: skill.name
    });
    return true;
  }
  return false;
}

function allyAssist(battle, rng, events) {
  const allies = battle.allies || [];
  if (!allies.length) return;
  for (const ally of allies) {
    const target = livingTargets(battle)[0];
    if (!target) break;
    const skill = chooseAllySkill(ally, rng);
    if (skill && skill.type !== 'attack' && castAllySkill(battle, ally, skill, events, target)) continue;
    const power =
      ally.power + (skill?.type === 'attack' ? Math.max(0, Number(skill.power) || 0) : 0);
    if (skill?.type === 'attack') {
      events.push({ kind: 'system', text: `同伴${ally.name}催动「${skill.name}」。` });
    }
    const hit = clamp(Math.round(70 + (power - target.def) * 2), 30, 95);
    const roll = rng.d100();
    if (roll > hit) {
      events.push({
        kind: 'bad',
        text: `同伴${ally.name}从旁出手，却被对方避开。`,
        target: 'enemy',
        miss: true,
        ally: ally.name
      });
      continue;
    }
    const dealt = dealTargetDamage(battle, target, power * rng.float(0.75, 1.15));
    events.push({
      kind: 'ally',
      text: `同伴${ally.name}从旁策应，造成 ${dealt.damage} 点伤害${
        dealt.absorbed ? `（护盾抵消 ${dealt.absorbed}）` : ''
      }。`,
      target: 'enemy',
      damage: dealt.damage,
      absorbed: dealt.absorbed,
      ally: ally.name,
      skill: skill?.type === 'attack' ? skill.name : undefined,
      element: skill?.type === 'attack' ? skill.element : undefined,
      effect: skill?.type === 'attack' ? skill.effect : undefined
    });
  }
}

function applyStatus(group, kind, status) {
  const current = group[kind];
  group[kind] = {
    turns: Math.max(Number(current?.turns) || 0, Number(status.turns) || 1),
    value: Math.max(Number(current?.value) || 0, Number(status.value) || 0),
    fresh: true
  };
}

function chooseEnemySkill(battle, rng, actor = battle.enemy) {
  const skills = (actor.skills || []).filter(
    (skill) => skill && skill.type && enemyCooldownRemaining(battle, actor, skill) === 0
  );
  if (!skills.length) return null;
  const skill = skills[rng.int(0, skills.length - 1)];
  const chance = clamp(Math.round(Number(skill.chance) || 24), 5, 100);
  return rng.d100() <= chance ? skill : null;
}

function enemyTurn(state, battle, rng, events, playerDef, actor = battle.enemy, wasDefending = false) {
  if (!actor || actor.hp <= 0) return;
  if (Number(statusOf(battle, actor).stun?.turns) > 0) {
    events.push({
      kind: 'good',
      text: `${actor.name}神魂未定，僵在原地，未能出手。`,
      target: 'enemy',
      status: 'stun'
    });
    return;
  }
  const skill = chooseEnemySkill(battle, rng, actor);
  if (skill) {
    castEnemySkill(state, battle, skill, events, playerDef, wasDefending, actor);
    return;
  }
  enemyBasicAttack(state, battle, rng, events, playerDef, wasDefending, actor);
}

function castEnemySkill(state, battle, skill, events, playerDef = 0, wasDefending = false, actor = battle.enemy) {
  const enemy = actor;
  const name = skill.name || STATUS_LABELS[skill.type] || '妖术';
  events.push({ kind: 'system', text: `${enemy.name}催动「${name}」。` });
  startCooldown(enemyCooldownGroup(battle, actor), skill.name || skill.type, skill);
  if (skill.type === 'attack') {
    const base = Math.max(5, Number(skill.power) || 20) + enemy.atk * 0.3;
    let damage = Math.max(1, Math.round(base - playerDef * 0.3));
    if (wasDefending) damage = Math.max(1, Math.round(damage * 0.5));
    damage = Math.max(1, Math.round(amplifyIncoming(battle, enemy, damage)));
    const shielded = absorbPlayerShield(battle, damage);
    damage = shielded.damage;
    battle.playerHp = Math.max(0, battle.playerHp - damage);
    if (battle.playerHp <= 0 && !tryTalisman(state, battle, events, damage)) {
      battle.over = true;
      battle.winner = 'enemy';
      events.push({
        kind: 'bad',
        text: `${enemy.name}的「${name}」正中要害，你眼前一黑，栽倒在地。`,
        target: 'player',
        damage,
        absorbed: shielded.absorbed,
        lethal: true,
        skill: name,
        caster: 'enemy',
        element: skill.element || undefined,
        effect: skill.effect || undefined
      });
      return;
    }
    events.push({
      kind: 'bad',
      text: `${enemy.name}的「${name}」袭来，${
        shielded.absorbed
          ? `护盾抵消 ${shielded.absorbed} 点，你受到 ${damage} 点伤害`
          : `你受到 ${damage} 点伤害`
      }。`,
      target: 'player',
      damage,
      absorbed: shielded.absorbed,
      skill: name,
      caster: 'enemy',
      element: skill.element || undefined,
      effect: skill.effect || undefined
    });
    return;
  }
  if (skill.type === 'heal') {
    const value = Math.max(1, Math.round(Number(skill.value) || 10));
    const before = enemy.hp;
    enemy.hp = Math.min(enemy.maxHp, enemy.hp + value);
    events.push({
      kind: 'enemy',
      text: `${enemy.name}催动「${name}」，恢复 ${Math.round(enemy.hp - before)} 点气血。`,
      target: 'enemy',
      skill: name,
      caster: 'enemy'
    });
    return;
  }
  if (skill.type === 'poison') {
    const value = Math.max(1, Math.round(Number(skill.value) || 3));
    const turns = clamp(Math.round(Number(skill.turns) || 3), 1, 5);
    applyStatus(battle.playerStatus, 'poison', { turns, value });
    events.push({
      kind: 'bad',
      text: `毒雾侵入经脉，你中毒了（每回合 -${value} 气血，${turns} 回合）。`,
      target: 'player',
      status: 'poison',
      statusTarget: 'player'
    });
    return;
  }
  if (skill.type === 'stun') {
    applyStatus(battle.playerStatus, 'stun', { turns: 1 });
    events.push({
      kind: 'bad',
      text: '你神魂一震，耳目失聪，下回合无法行动。',
      target: 'player',
      status: 'stun',
      statusTarget: 'player'
    });
    return;
  }
  if (skill.type === 'shield') {
    const value = Math.max(1, Math.round(Number(skill.value) || 20));
    const turns = clamp(Math.round(Number(skill.turns) || 3), 1, 5);
    applyStatus(statusOf(battle, actor), 'shield', { turns, value });
    events.push({
      kind: 'enemy',
      text: `${enemy.name}周身妖气凝成护体罡气（护盾 ${value}）。`,
      target: 'enemy',
      status: 'shield',
      statusTarget: 'enemy',
      skill: name,
      caster: 'enemy'
    });
    return;
  }
  if (skill.type === 'enrage') {
    const value = Math.max(1, Math.round(Number(skill.value) || 25));
    const turns = clamp(Math.round(Number(skill.turns) || 3), 1, 5);
    applyStatus(statusOf(battle, actor), 'enrage', { turns, value });
    events.push({
      kind: 'enemy',
      text: `${enemy.name}煞气暴涨，出手更重（增伤 ${value}%）。`,
      status: 'enrage',
      statusTarget: 'enemy',
      skill: name,
      caster: 'enemy'
    });
  }
}

function enemyBasicAttack(state, battle, rng, events, playerDef, wasDefending = false, actor = battle.enemy) {
  const enemy = actor;
  const gap = realmGap(battle, enemy);
  const hit = clamp(Math.round(50 + (enemy.atk - playerDef) * 4 + gap * 10), 15, 90);
  const roll = rng.d100();
  events.push({ kind: 'system', text: `${enemy.name}出手（命中 ${hit}%，掷出 ${roll}）。` });
  if (roll > hit) {
    events.push({ kind: 'good', text: '你侧身避开，衣角只被劲风掀起。', target: 'player', miss: true });
    return;
  }
  const enrage = Number(statusOf(battle, actor).enrage?.value) || 0;
  let raw = enemy.atk * rng.float(0.85, 1.15) - playerDef * 0.4;
  if (enrage > 0) raw *= 1 + enrage / 100;
  let damage = Math.max(1, Math.round(raw));
  if (wasDefending) damage = Math.max(1, Math.round(damage * 0.5));
  damage = Math.max(1, Math.round(amplifyIncoming(battle, enemy, damage)));
  const shielded = absorbPlayerShield(battle, damage);
  damage = shielded.damage;
  battle.playerHp = Math.max(0, battle.playerHp - damage);

  if (battle.playerHp <= 0) {
    if (!tryTalisman(state, battle, events, damage)) {
      battle.over = true;
      battle.winner = 'enemy';
      events.push({
        kind: 'bad',
        text: `你被${enemy.name}击中，眼前一黑，栽倒在地。`,
        target: 'player',
        damage,
        absorbed: shielded.absorbed,
        lethal: true
      });
      return;
    }
  }
  events.push({
    kind: 'enemy',
    text: `${enemy.name}还击，造成 ${damage} 点伤害${
      shielded.absorbed ? `（护盾抵消 ${shielded.absorbed}）` : ''
    }${enrage > 0 ? '（煞气增伤）' : ''}。`,
    target: 'player',
    damage,
    absorbed: shielded.absorbed
  });
}

function tryTalisman(state, battle, events, damage) {
  if (battle.testMode) return false;
  if (battle.talismanUsed || countItem(state, 'talisman') <= 0) return false;
  removeItem(state, 'talisman', 1);
  battle.talismanUsed = true;
  battle.playerHp = 1;
  events.push({
    kind: 'good',
    text: `护身符在怀中碎裂，替你挡下这致命一击（伤害 ${damage}）。`,
    target: 'player',
    damage,
    blocked: true
  });
  return true;
}

function tickStatuses(state, battle, events) {
  const poison = battle.playerStatus?.poison;
  if (poison && poison.turns > 0) {
    const damage = Math.max(1, Math.round(Number(poison.value) || 1));
    battle.playerHp = Math.max(0, battle.playerHp - damage);
    events.push({
      kind: 'bad',
      text: `毒性发作，你损失 ${damage} 点气血。`,
      target: 'player',
      damage,
      status: 'poison'
    });
    if (battle.playerHp <= 0 && !tryTalisman(state, battle, events, damage)) {
      battle.over = true;
      battle.winner = 'enemy';
      events.push({
        kind: 'bad',
        text: '毒力攻心，你眼前一黑，就此倒下。',
        target: 'player',
        damage,
        lethal: true
      });
    }
  }
  for (const target of battle.targets || [battle.enemy]) {
    if (!target || target.hp <= 0) continue;
    const enemyPoison = statusOf(battle, target).poison;
    if (!enemyPoison || enemyPoison.turns <= 0) continue;
    const damage = Math.max(1, Math.round(Number(enemyPoison.value) || 1));
    target.hp = Math.max(0, target.hp - damage);
    events.push({
      kind: 'good',
      text: `毒性在${target.name}体内发作，损失 ${damage} 点气血。`,
      target: 'enemy',
      damage,
      status: 'poison'
    });
    if (target.hp <= 0) {
      events.push({
        kind: 'good',
        text: `${target.name}毒发倒地，再无声息。`,
        target: 'enemy',
        lethal: true
      });
    }
  }
  if (!battle.over && livingTargets(battle).length === 0) {
    battle.over = true;
    battle.winner = 'player';
    if ((battle.targets || [battle.enemy]).length > 1) {
      events.push({ kind: 'good', text: '场中群敌毒发，尽数倒下。' });
    }
  }
  decayStatuses(battle.playerStatus, true);
  for (const target of battle.targets || [battle.enemy]) {
    decayStatuses(statusOf(battle, target), false);
  }
}

function decayStatuses(group, isPlayer) {
  if (!group) return;
  for (const [kind, status] of Object.entries(group)) {
    if (!status) continue;
    if (status.fresh) {
      status.fresh = false;
      if (isPlayer && kind === 'poison') {
        status.turns -= 1;
        if (status.turns <= 0) delete group[kind];
      }
      continue;
    }
    status.turns -= 1;
    if (status.turns <= 0) delete group[kind];
  }
}

/** 新施放设置的冷却本轮只取下新施法标记，从下一轮起逐回合递减。 */
function tickCooldowns(battle) {
  const decay = (group) => {
    if (!group) return;
    for (const [name, status] of Object.entries(group)) {
      if (!status) {
        delete group[name];
      } else if (status.fresh) {
        status.fresh = false;
      } else {
        status.turns = Math.max(0, (Number(status.turns) || 0) - 1);
        if (status.turns <= 0) delete group[name];
      }
    }
  };
  decay(battle.skillCooldowns);
  for (const group of battle.enemySkillCooldowns || []) decay(group);
}

function syncPlayer(state, battle) {
  state.player.hp = Math.round(battle.playerHp);
  state.player.spirit = Math.round(battle.playerSpirit);
}

export function finishBattle(state, battle) {
  const enemy = battle.enemy;
  const targets = battle.targets || [enemy];
  battle.skillCooldowns = {};
  battle.enemySkillCooldowns = [];

  if (battle.winner === 'player') {
    const totalExp = targets.reduce((sum, target) => sum + (Number(target.exp) || 0), 0);
    const totalStones = targets.reduce((sum, target) => sum + (Number(target.stones) || 0), 0);
    const events = gainExp(state, totalExp);
    state.player.stones += totalStones;
    const rng = createRng((battle.seed ^ 0x9e3779b9) >>> 0);
    const manual = dropSkillManual(state, enemy, () => rng.next());
    let drop = manual ? manual.id : null;
    if (!drop && rng.next() < 0.5) drop = 'beast_core';
    else if (!drop && rng.next() < 0.5) drop = 'spirit_herb';
    if (drop && !manual) addItem(state, drop, 1);
    const dropName = drop ? getItemDef(state, drop)?.name || ITEMS[drop]?.name || '' : '';
    const names = targets.map((target) => target.name).filter(Boolean);
    const party = names.length > 1;
    const foeText = party ? names.join('、') : enemy.name;
    const narrative = `你与${foeText}斗法得胜，气机渐平${
      dropName ? `，并从其身上取得${dropName}。` : '。'
    }`;
    const summary = party
      ? `你击退 ${names.length} 名对手，得修为 ${totalExp}、灵石 ${totalStones}${
          dropName ? `、${dropName}×1` : ''
        }。`
      : `你击败了${foeText}，得修为 ${totalExp}、灵石 ${totalStones}${
          dropName ? `、${dropName}×1` : ''
        }。`;
    addLog(state, 'battle', summary);
    return {
      rewards: { exp: totalExp, stones: totalStones, drop },
      events: [...events, summary],
      narrative,
      winner: 'player'
    };
  }

  if (battle.winner === 'enemy') {
    state.player.hp = 1;
    const narrative = `你败在${enemy.name}手下，气血仅余一线，勉强保住性命。`;
    addLog(state, 'danger', `你败于${enemy.name}之手，侥幸保住一条性命。`);
    return { rewards: null, events: [narrative], narrative, winner: 'enemy' };
  }

  const escapeTo = String(state.location || '').replace(/^.*·\s*/, '') || '附近的山林';
  const narrative = `你借地势摆脱了${enemy.name}的追击，退入${escapeTo}，未及分出胜负。`;
  addLog(state, 'system', `你从${enemy.name}手下脱身。`);
  return { rewards: null, events: [narrative], narrative, winner: 'fled' };
}
