import {puppetStyles} from './summons.js';
import { present, markAtScene } from './npc-scene.js';
import {bonded,initPet,need,petStats} from './spirit-care.js';
import {settleWild} from './ecology.js';
import {lineageText} from './bestiary.js';
import {studyBan} from './legend.js';
import {hasGift,rescue,mythicVictory} from './mythic.js';
import { arrayPlan } from './runes.js';
import { inscription } from './forge.js';
import { finisher, buildFlow, follows } from './battle-flow.js';
import { syncQuests } from './state.js';
import { chronicle } from './relic-history.js';
import { nourishRelic, rememberSpirit } from './heritage.js';
import { doseFactor, takePill } from './story-items.js';
import { practicedSkill, recordPractice, settlePractice, openDomain, domainBonus } from './skill-practice.js';
import { controlChance } from './skill-design.js';
import {
  prepareTrial, trialDamage, trialIntent, advanceTrial, endTrial, settleChoice, TRIALS
} from './battle-trials.js';
import { rememberBattle } from './battle-story.js';
import { createRng } from '../util/rng.js';
import { clamp } from '../util/clamp.js';
import {
  ITEMS, SCROLLS,
  attackOf,
  defenseOf,
  agilityOf,
  elementMult,
  elementMultAgainstPlayer,
  maxHp,
  maxSpirit,
  magicAttackOf,
  magicDefenseOf,
  realmStatRange,
  realmTitle,
  stageNeed,
  getItemDef,
  rootSkillMultiplier
} from './stats.js';
import {
  CHECK_DAMAGE,
  combatDc,
  createFairDicePool,
  drawDie,
  realmGapSteps,
  resolveCheck
} from './dice.js';
import { addItem, addLog, countItem, gainExp, removeItem } from './state.js';
import {
  firstActiveSkill,
  getSkillDef,
  skillCooldown,
  skillGrowthMultiplier,
  skillRole,
  skillTarget
} from './skills.js';
import { npcAffinity, normalizeNpcSkills, npcCombat } from './npcs.js';
import { companions, natalLevel, relics } from './battle-paths.js';
import { artPower, healingMultiplier } from './proficiency.js';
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
  yin:'阴煞', yang:'阳炎', wet: '潮湿', frozen: '冻结', burn: '灼烧', bind: '缠绕', exposed: '破甲',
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
  const targets = [enemy, ...(Array.isArray(extraEnemies) ? extraEnemies : [])].filter(Boolean);
  for (const target of targets) {
    if (target.npcId) markAtScene(state, state.npcs?.find(n => n.id === target.npcId));
  }
  const playerRealm = Math.max(0, Math.round(Number(player.realm) || 0));
  const enemyGap = Math.max(0, Math.round(Number(enemy?.realm) || 0) - playerRealm);
  const allies = (state.npcs || [])
    .filter((npc) => npc.companion && present(state,npc))
    .slice(0, 2)
    .map((npc) => {
      // 同伴出力取决于人物自身战力，不再只按主角攻击折算
      const npcAtk = Math.max(1, Math.round(Number(npcCombat(npc).atk) || 1));
      return {
        id: npc.id,
        name: npc.name,
        power: Math.max(1, Math.round(npcAtk * (0.35 + Math.max(0, npcAffinity(npc)) / 400))),
        skills: normalizeNpcSkills(npc.skills)
      };
    });
  const log = [{ kind: 'system', text: `${enemy.name}拦住了你的去路。` }];
  if (enemyGap > 0) {
    log.push({
      kind: 'system',
      text: `${enemy.name}的境界高出你 ${enemyGap} 重，举手投足间带着境界压制。`
    });
  }
  const battle = {
    annihilation:hasGift(state,'end_body'),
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
    path: 'free',
    flow: 0,
    flowLast: null,
    companion: companions(state)[0]?.name || '',
    companionReady: 0,
    swordIntent: 0,
    relicReady: {},
    defending: false,
    talismanUsed: false,
    fleeAttempts: 0,
    charge: null,
    stats: { dealt: 0, taken: 0, maxHit: 0, crits: 0 }
  };
  for (const target of targets) if (target.lineage) {
    log.push({kind:'system',text:target.name+' · '+lineageText(target)});
  }
  prepareTrial(battle);
  if (battle.mode==='spar') {
    battle.allies=[];
    battle.companion='';
    battle.sparHp=player.hp;
    log[0].text=(enemy.contest?'宗门大比':'切磋')+' · 你与'+enemy.name+'相互行礼，点到为止。';
  }
  battle.golden=hasGift(state,'gold_body');
  const bonded=name=>battle.mode!=='spar' && state.beasts?.some(b=>b.name===name && b.status==='bonded');
  if(hasGift(state,'puppet_lord') && bonded('玄铁傀儡')) grantWard(battle,log,'玄铁傀儡',Math.ceil(battle.playerMaxHp*.25),3);
  if(hasGift(state,'gu_master') && bonded('碧鳞蛊')){
    for(const t of targets) applyStatus(statusOf(battle,t),'poison',{value:Math.ceil(battle.playerMaxHp*.05),turns:3});
    log.push({kind:'good',text:'碧鳞蛊出，群敌中毒三回合。'});
  }
  return battle;
}

/** 记录玩家一方造成的伤害，供战后小结使用。 */
function trackHit(battle, dealt, check) {
  const stats = battle?.stats;
  if (!stats || !dealt) return;
  const damage = Math.max(0, Math.round(Number(dealt.damage) || 0));
  stats.dealt += damage;
  if (damage > stats.maxHit) stats.maxHit = damage;
  if (check?.level === 'great' || check?.level === 'legend') stats.crits += 1;
}

/** 记录玩家一方承受的伤害。 */
function trackTaken(battle, damage) {
  const stats = battle?.stats;
  if (!stats) return;
  stats.taken += Math.max(0, Math.round(Number(damage) || 0));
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
  const index = (battle.targets || [battle.enemy]).indexOf(actor);
  const status = battle.enemySkillCooldowns?.[index]?.[name];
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
  // 脚力按相对差换算，避免高境界数值把成功率顶满
  const relative = (agi - fastest) / Math.max(1, agi + fastest);
  let chance = 40 + relative * 60;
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

function readStatus(battle, target) {
  return (target === battle.enemy ? battle.enemyStatus : target.status) || {};
}

export function battleCost(player, skill) {
  const cost = Number(skill?.active?.cost) || 0;
  return rootSkillMultiplier(player, skill?.element) > 1 ? Math.round(cost * 0.9) : cost;
}

// 每名敌人独立抽取本轮意图。读取意图不移动公平骰池，也不改变战斗状态。
export function enemyIntent(battle, actor) {
  if (readStatus(battle, actor).stun?.turns > 0) return { label: '眩晕 · 无法行动' };
  const index = (battle.targets || [battle.enemy]).indexOf(actor);
  const rng = createRng((battle.seed + Math.imul(battle.turn + 1, 2654435761) + index * 7919) >>> 0);
  const skill = trialIntent(battle, actor) || chooseEnemySkill(battle, rng, actor);
  if (!skill) return { label: '近身攻击' };
  const type = { boat: '袭舟', burst: '自爆', attack: '强攻', heal: '疗伤', shield: '结盾', enrage: '聚气', poison: '施毒', stun: '震慑' };
  return { skill, label: [type[skill.type] || '施法', skill.name].filter(Boolean).join(' · ') };
}

export const INTERRUPT_COST = 6;
export function interruptBlock(battle, actor) {
  if (!actor || !enemyIntent(battle, actor).skill) return '仅可打断施法';
  if (battle.turn < battle.interruptReady) return '调息 ' + (battle.interruptReady - battle.turn) + ' 回合';
  return battle.playerSpirit < interruptCost(battle) ? '灵力不足' : '';
}

export function interruptCost(battle) {
  return battle.path === 'soul' ? 3 : INTERRUPT_COST;
}

// 仅从实装栏、背包和演武样品生成指令。按钮和回合结算都查此表。
export function battleTools(state, battle, target) {
  const tools = relics(state, battle);
  for (const {id,qty} of state.inventory || []) {
    const scroll = state.customItems?.[id]?.scroll;
    if (scroll && qty > 0) tools.push({...scroll,id,qty,cost:0,scroll:true});
  }
  for (const [id, scroll] of Object.entries(SCROLLS)) {
    const qty = countItem(state, id);
    if (qty || battle.testMode) tools.push({ ...scroll, id, qty, cost: 0, scroll: true });
  }
  const arts=[];
  if(battle.mode!=='spar') for(const b of state.beasts||[]){
    if(b.kind!=='puppet'||b.status!=='bonded'||!b.construct) continue;
    const cost=10;
    arts.push({key:'puppet:'+b.id,name:'召唤 · '+b.name,cost,construct:b.construct,
      effect:puppetStyles[b.construct.style].desc+'，每场限一具',
      blocked:battle.puppetUsed?'本场已召唤':battle.playerSpirit<cost?'灵力不足':''});
  }
  if(hasGift(state,'true_word')){
    const cost=Math.ceil(battle.playerMaxSpirit*.4);
    const blocked=battle.playerSpirit<cost?'灵力不足':'';
    arts.push({key:'decree_stop',name:'言出法随 · 止戈',cost,blocked,effect:'本轮群敌无法出手'},
      {key:'decree_heal',name:'言出法随 · 复原',cost,blocked:blocked||(battle.playerHp>=battle.playerMaxHp?'气血已满':''),effect:'气血全复'});
  }
  if(hasGift(state,'dao_copy') && battle.imprint){
    const hpCost=Math.ceil(battle.playerMaxHp*.2);
    arts.push({key:'imprint',name:'摹写 · '+battle.imprint.name,cost:0,hpCost,
      blocked:battle.playerHp<=hpCost?'气血不足':'',effect:'消耗 '+hpCost+' 气血，复现上次目睹的神通'});
  }
  return arts.concat(tools.map(tool => {
    if (!tool.scroll && follows(battle,'skill')) tool.cost = Math.max(0,tool.cost-2);
    const key = tool.slot || tool.id;
    const scale = tool.scroll && battle.path === 'rune' ? 1.35 : 1;
    const skill = tool.element ? {
      element: tool.element, active: { power: tool.power }, source: tool.scroll ? 'scroll' : 'relic'
    } : null;
    const value = Math.max(1, Math.round(battle.playerMaxHp * (tool.ward || tool.heal || 0) * scale));
    let blocked = '';
    if (tool.wait) blocked = '充能 ' + tool.wait + ' 回合';
    else if (battle.playerSpirit < tool.cost) blocked = '灵力不足';
    else if (tool.heal && battle.playerHp >= battle.playerMaxHp) blocked = '气血已满';
    else if (tool.seal && !enemyIntent(battle, target).skill) blocked = '敌方未施法';
    let effect = '封住本轮施法';
    if (skill) {
      const p = previewStrike(state, battle, target, skill);
      effect = [p.min + '–' + p.max + ' 伤害', p.reaction || p.mark].filter(Boolean).join(' · ');
    } else if (tool.ward) effect = '护盾 +' + value;
    else if (tool.heal) effect = '气血 +' + Math.min(value, battle.playerMaxHp - battle.playerHp);
    if (tool.pattern) effect += ' · '+tool.desc;
    if (tool.rune) effect += ' · '+tool.rune;
    if (tool.awake && !battle.spiritAssists?.[tool.id]) effect += ' · 器灵护主';
    return { ...tool, key, blocked, effect, skill, value };
  }));
}

function grantWard(battle, events, source, value, turns = 1) {
  const old = battle.playerStatus.shield;
  battle.playerStatus.shield = {
    turns: Math.max(turns, old?.turns || 0),
    value: Math.max(value, old?.value || 0)
  };
  events.push({ kind: 'good', target: 'player', status: 'shield', reaction: source,
    text: source + '护体，护盾值 ' + battle.playerStatus.shield.value + '。' });
}

function useTool(state, battle, tool, target, rng, events, plans, spread) {
  if(tool.construct){
    battle.playerSpirit-=tool.cost;
    battle.puppetUsed=true;
    battle.construct={...tool.construct,name:tool.name.slice(5),turns:4};
    events.push({kind:'good',text:tool.name+'，持续四轮。'});
    return;
  }
  if(tool.key==='decree_stop'||tool.key==='decree_heal'){
    battle.playerSpirit-=tool.cost;
    if(tool.key==='decree_stop') plans.clear();
    else battle.playerHp=battle.playerMaxHp;
    events.push({kind:'good',text:tool.name+'，'+tool.effect+'。'});
    return;
  }
  if(tool.key==='imprint'){
    const skill=battle.imprint;
    delete battle.imprint;
    battle.playerHp-=tool.hpCost;
    const turns=skill.turns||2;
    const value=skill.value||skill.power||20;
    events.push({kind:'good',text:'耗费 '+tool.hpCost+' 气血，摹写「'+skill.name+'」。'});
    if(skill.type==='heal') battle.playerHp=Math.min(battle.playerMaxHp,battle.playerHp+value);
    else if(skill.type==='shield') grantWard(battle,events,skill.name,value,turns);
    else if(skill.type==='enrage') battle.imprintRage={value,turns};
    else if(skill.type==='stun'||skill.type==='poison') applyStatus(statusOf(battle,target),skill.type,{turns,value});
    else {
      const hit=dealTargetDamage(battle,target,Math.round(magicAttackOf(state.player,state)*(1+value/100)));
      trackHit(battle,hit);
      events.push({kind:'good',target:'enemy',...hit,text:skill.name+'反噬其主，造成 '+hit.damage+' 点伤害。'});
    }
    return;
  }
  if (tool.scroll) {
    if (!battle.testMode) removeItem(state, tool.id, 1);
    if (battle.path === 'rune') battle.playerSpirit = Math.min(battle.playerMaxSpirit, battle.playerSpirit + 4);
  } else {
    battle.playerSpirit -= tool.cost;
    battle.relicReady[tool.slot] = battle.turn + (tool.awake ? 3 : 4);
    if (tool.bonded && !battle.testMode && !battle.equalTurns) (battle.bondsUsed ||= {})[tool.id] = true;
    if (tool.slot === 'natal' && !battle.testMode) battle.natalUsed = tool.id;
    if (tool.awake && !battle.spiritAssists?.[tool.id]) {
      (battle.spiritAssists ||= {})[tool.id] = true;
      const amount = Math.max(1,Math.round(battle.playerMaxHp * ((tool.resonating ? 0.12 : 0.08)+(tool.trust>=70?0.04:0))));
      if (tool.ward) tool.value += amount;
      else grantWard(battle,events,tool.spiritName+'护主',amount,2);
      events.push({kind:'good',reaction:'器灵护主',text:tool.spiritName+'现身，'+
        (tool.resonating?'传承共鸣，':'')+'为你凝出 '+amount+' 点护盾。'});
    }
  }
  if (tool.ward) {
    grantWard(battle, events, tool.name, tool.value, 3);
    if (tool.pattern==='chain') {
      const gain=Math.min(12,battle.playerMaxSpirit-battle.playerSpirit);
      battle.playerSpirit+=gain;
      events.push({kind:'good',text:'回灵纹回复 '+gain+' 点灵力。'});
    } else if (tool.pattern==='bind') {
      runeHit(battle,target,Math.ceil(battle.playerMaxHp*.1),'反震',events);
    }
  }
  else if (tool.heal) {
    const heal = Math.min(tool.value, battle.playerMaxHp - battle.playerHp);
    battle.playerHp += heal;
    events.push({ kind: 'good', target: 'player', heal, reaction: tool.name,
      text: '催动' + tool.name + '，恢复 ' + heal + ' 点气血。' });
  } else if (tool.seal) {
    plans.delete(target);
    events.push({ kind: 'good', reaction: '封禁', text: tool.name + '封住了' + target.name + '的施法。' });
  } else {
    const charge = battle.charge;
    battle.charge = null;
    const hit = strike(state, battle, target, tool.skill, charge, rng, { level: 'success' }, events, spread);
    if (hit.damage && tool.pattern==='chain') {
      for (const other of livingTargets(battle)) if (other!==target)
        runeHit(battle,other,Math.ceil(hit.damage*.45),'连锁',events);
    }
    if (hit.damage && tool.pattern==='bind' && plans.get(target)) {
      plans.delete(target);
      events.push({kind:'good',reaction:'拘束',text:target.name+'本轮施法被打断。'});
    }
    events.push({ kind: 'player', target: 'enemy', skill: tool.name, element: tool.element,
      damage: hit.damage, absorbed: hit.absorbed, charged: Boolean(charge),
      text: tool.name + '击中' + target.name + '，造成 ' + hit.damage + ' 点伤害。' });
  }
}

function runeHit(battle,target,value,name,events) {
  const hit=dealTargetDamage(battle,target,value);
  trackHit(battle,hit);
  events.push({kind:'good',target:'enemy',tickTarget:target.name,reaction:name,...hit,
    text:name+'击中'+target.name+'，造成 '+hit.damage+' 点伤害。'});
}

function triggerArray(state,battle,plans,rng,events,spread) {
  if (battle.arrayUsed || battle.over || !state.player.runeArray) return;
  const enemies=livingTargets(battle);
  const plan=arrayPlan(state);
  if (!plan?.ready || !enemies.length) return;
  const casting=enemies.filter(e=>plans.get(e) && !readStatus(battle,e).stun?.turns);
  if (['禁','雷'].includes(plan.kind) ? !casting.length : battle.turn!==0) return;
  battle.arrayUsed=true;
  if (!battle.testMode) {
    delete state.player.runeArray;
    for (const [id,n] of plan.needs) removeItem(state,id,n,'符阵',plan.name);
  }
  events.push({kind:'good',reaction:plan.name,text:plan.name+'发动，'+(battle.testMode?'演武不耗符。':'三符化尽。')});
  if (plan.kind==='守') grantWard(battle,events,plan.name,Math.ceil(battle.playerMaxHp*.55),3);
  else if (plan.kind==='禁') {
    for (const actor of casting) plans.delete(actor);
    events.push({kind:'good',text:casting.map(e=>e.name).join('、')+'本轮施法被封。'});
  } else {
    const thunder=plan.kind==='雷';
    const skill={source:'scroll',element:thunder?'thunder':'metal',active:{power:thunder?95:65}};
    for (const actor of enemies) {
      const hit=strike(state,battle,actor,skill,null,rng,{level:'success'},events,spread);
      events.push({kind:'good',target:'enemy',tickTarget:actor.name,damage:hit.damage,
        text:plan.name+'击中'+actor.name+'，造成 '+hit.damage+' 点伤害。'});
    }
  }
}

function spiritUnit(state,battle) {
  if (!battle.companion || battle.mode==='spar') return null;
  const unit=companions(state,battle.testMode).find(b=>b.name===battle.companion);
  if(!bonded(unit)) return null;
  if(!battle.testMode) {
    if(!unit.care) initPet(unit);
    return unit;
  }
  if(battle.practicePet?.name!==unit.name) {
    battle.practicePet={...unit,care:{...unit.care}};
    initPet(battle.practicePet);
  }
  return battle.practicePet;
}

// 独立协攻走常规减伤与护盾，不能再触发连击、蓄势或召唤。
function summonAssist(state,battle,focus,events,atk,mAtk){
  for(const key of ['clone','construct']){
    const unit=battle[key];
    if(!unit) continue;
    const target=focus?.hp>0?focus:livingTargets(battle)[0];
    if(!target) break;
    const clone=key==='clone';
    const label=clone?'分身 · '+unit.name:unit.name;
    const factor=clone?unit.ratio:.45+.04*Math.min(unit.realm,battle.playerRealm+1)+.03*artPower(state,'puppet');
    if(unit.style==='guard'){
      grantWard(battle,events,label,Math.ceil(battle.playerMaxHp*Math.min(.22,.24*factor)));
    }else{
      const power=Math.max(atk,mAtk)*factor;
      const hit=dealTargetDamage(battle,target,damageThrough(power,target.def,0,target.realm));
      trackHit(battle,hit);
      events.push({kind:'ally',target:'enemy',tickTarget:target.name,reaction:clone?'分身协击':'破阵突袭',
        ...hit,text:label+'攻向'+target.name+'，造成 '+hit.damage+' 点伤害。'});
    }
    if(--unit.turns===0){
      delete battle[key];
      events.push({kind:'system',text:label+(clone?'随风消散。':'收势归阵。')});
    }
  }
}

function coordinate(state, battle, focus, events) {
  if(battle.mode==='spar') return;
  const unit = companions(state, battle.testMode).find(b => b.name === battle.companion);
  if (!unit || battle.turn < battle.companionReady) return;
  const puppet = unit.kind === 'puppet';
  const factor = 1 + 0.08 * artPower(state, puppet ? 'puppet' : 'beast');
  if (puppet) {
    grantWard(battle, events, unit.name, Math.round(battle.playerMaxHp * 0.12 * factor));
  } else {
    const pet=spiritUnit(state,battle);
    if(!pet?.care.hp) return;
    if(!focus?.hp) focus=livingTargets(battle)[0];
    if(!focus) return;
    const p=pet.care,v=petStats(pet),kit=v.kit;
    const cast=p.spirit>=6;
    const special=cast && p.awake && (battle.petMoves||0)%2===1;
    battle.petMoves=(battle.petMoves||0)+1;
    if(cast) p.spirit-=6;
    const move=special?kit.special:cast?kit.attack:'扑击';
    const force=v.atk*factor*(.38+p.bond/500+p.loyalty/600)*(cast?1:.6);
    const power=special && kit.effect==='enrage'?force*1.6:force;
    const hit=dealTargetDamage(battle,focus,damageThrough(power,focus.def,0,focus.realm));
    trackHit(battle,hit);
    if(special && kit.effect==='shield') grantWard(battle,events,move,Math.ceil(v.hp*.15),2);
    if(special && focus.hp && ['stun','poison'].includes(kit.effect)){
      applyStatus(statusOf(battle,focus),kit.effect,{turns:kit.effect==='stun'?1:3,value:Math.max(1,Math.ceil(v.atk*.12))});
    }
    if(!battle.testMode) p.xp=Math.min(need(p),p.xp+2);
    events.push({kind:'ally',target:'enemy',damage:hit.damage,reaction:'合击',element:kit.element,
      text:unit.name+'施展「'+move+'」，对'+focus.name+'造成 '+hit.damage+' 点伤害。'});
  }
  battle.companionReady = battle.turn + (battle.path === 'beast' ? 2 : 3);
}

function releaseForm(state,battle,focus,rng,events,plans,spread) {
  const form=finisher(battle);
  battle.flow=0;
  battle.flowLast=null;
  events.push({kind:'good',reaction:form.name,text:'万法争锋 · '+form.name+'，斗势耗尽。'});
  if (battle.path==='sword') battle.swordIntent=0;
  if (battle.path==='beast') battle.companionReady=battle.turn;
  if (battle.path==='soul' && plans.get(focus)) {
    plans.delete(focus);
    events.push({kind:'good',reaction:'断念',text:focus.name+'的施法被截断。'});
  }
  if (form.ward) grantWard(battle,events,form.name,Math.ceil(battle.playerMaxHp*form.ward),3);
  if (form.spirit) {
    const recovered=Math.min(form.spirit,battle.playerMaxSpirit-battle.playerSpirit);
    battle.playerSpirit+=recovered;
    events.push({kind:'good',target:'player',text:'灵力恢复 '+recovered+'。'});
  }
  if (form.heal) {
    delete battle.playerStatus.poison;
    const heal=Math.min(battle.playerMaxHp-battle.playerHp,Math.ceil(battle.playerMaxHp*form.heal));
    battle.playerHp+=heal;
    events.push({kind:'good',target:'player',heal,text:'药气涤毒，恢复 '+heal+' 点气血。'});
    return;
  }
  const targets=form.all?livingTargets(battle):[focus];
  const charge=battle.charge;
  battle.charge=null;
  for (const target of targets) {
    const before=target.hp;
    const hit=strike(state,battle,target,form.skill,charge,rng,{level:'success'},events,spread,targets.length>1);
    events.push({kind:'player',target:'enemy',groupTarget:form.all?target.name:undefined,skill:form.name,
      element:form.element,damage:hit.damage,absorbed:hit.absorbed,charged:Boolean(charge),
      text:form.name+'击中'+target.name+'，造成 '+hit.damage+' 点伤害。'});
    if (battle.path==='blood') {
      const heal=Math.min(battle.playerMaxHp-battle.playerHp,Math.round((before-target.hp)*0.35));
      battle.playerHp+=heal;
      if (heal) events.push({kind:'good',target:'player',heal,text:'血气回流，恢复 '+heal+' 点气血。'});
    }
  }
}

export function battleAction(state, battle, actionId, skillNameOverride, itemId, targetName) {
  const round = battle.turn + 1;
  const result = resolveAction(state, battle, actionId, skillNameOverride, itemId, targetName);
  if (battle.mode==='spar' && battle.over) {
    for (const event of result.events) {
      if (event.lethal || /尽数倒下/.test(event.text)) {
        event.lethal=false;
        event.text=battle.winner==='player' ? '你及时收招，对方拱手认输。' : '对方及时收招，你拱手认输。';
      }
    }
  }
  if(battle.over){delete battle.clone;delete battle.construct;}
  for (const event of result.events) battle.log.push({ ...event, round });
  return result;
}

function resolveAction(state, battle, actionId, skillNameOverride, itemId, targetName) {
  if (battle.over) return { events: [] };
  if (battle.mode==='spar' && actionId==='flee') {
    const events=[];
    endTrial(battle,events,'enemy','你主动收招，拱手认输。');
    return {events,over:true,winner:battle.winner};
  }

  const player = state.player;
  const enemy = battle.enemy;
  if(!battle.testMode && actionId==='skill' && skillNameOverride){
    const ban=studyBan(player,skillNameOverride,getSkillDef(state,skillNameOverride));
    if(ban) return {events:[{kind:'bad',text:ban}]};
  }
  const chosenTarget = targetName
    ? (battle.targets || [battle.enemy]).find((target) => target?.name === targetName && target.hp > 0)
    : null;
  const plans = new Map(livingTargets(battle).map(actor => [actor, enemyIntent(battle, actor).skill]));
  const focus = chosenTarget || activeTarget(battle);
  if (actionId==='finisher' && (!focus || (targetName && !chosenTarget) || finisher(battle).blocked)) {
    return {events:[]};
  }
  const tool = actionId === 'tool' && focus
    ? battleTools(state, battle, focus).find(entry => entry.key === itemId) : null;
  if (actionId === 'tool' && (!tool || tool.blocked || (targetName && !chosenTarget))) return { events: [] };
  if (actionId === 'interrupt' && !battle.playerStatus?.stun?.turns && interruptBlock(battle, focus)) {
    return { events: [] };
  }
  const events = [];
  const rng = createRng((battle.seed + battle.rngCount * 2654435761) >>> 0);
  battle.rngCount += 1;
  if (!battle.playerStatus) battle.playerStatus = {};
  if (!battle.enemyStatus) battle.enemyStatus = {};

  const atk = attackOf(player, state);
  const pendingSpread = [];
  const mAtk = magicAttackOf(player, state);
  const def = defenseOf(player, state);
  const stunned = Number(battle.playerStatus.stun?.turns) > 0;

  if (stunned) {
    battle.defending = false;
    const interrupted = Boolean(battle.charge);
    battle.charge = null;
    events.push({
      kind: 'bad',
      text: interrupted
        ? '你神魂未定，蓄起的势被生生震散，未能出手。'
        : '你神魂未定，身子僵在原地，未能出手。',
      target: 'player',
      status: 'stun'
    });
  } else if (actionId==='finisher') {
    releaseForm(state,battle,focus,rng,events,plans,pendingSpread);
    battle.formCount=(battle.formCount||0)+1;
  } else if (actionId === 'interrupt') {
    battle.playerSpirit -= interruptCost(battle);
    battle.interruptReady = battle.turn + (battle.path === 'soul' ? 2 : 3);
    plans.delete(focus);
    events.push({ kind: 'good', reaction: '截脉', text: '你耗费 ' + interruptCost(battle) + ' 点灵力，打断了' + focus.name + '的施法。' });
  } else if (tool) {
    useTool(state, battle, tool, focus, rng, events, plans, pendingSpread);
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
    if (battle.path === 'body') grantWard(battle, events, '金身', Math.ceil(battle.playerMaxHp * 0.1));
    battle.playerSpirit = Math.min(battle.playerMaxSpirit, battle.playerSpirit + 8);
    events.push({ kind: 'system', text: '你收敛气息凝神守御，本回合所受伤害减半，灵力 +8。', target: 'player', guard: true });
  } else if (actionId === 'charge') {
    const before = Number(battle.charge?.mult) || 0;
    const mult = Math.min(2.2, before ? before + 0.2 : 1.8);
    battle.charge = { mult: Math.round(mult * 10) / 10 };
    events.push({
      kind: 'system',
      text: before
        ? `你再度凝势，气机愈发沉凝，下一击威力 ×${battle.charge.mult}。`
        : `你沉腰蓄势，将气机尽数压入下一击（威力 ×${battle.charge.mult}，此回合不出手）。`,
      target: 'player',
      charge: true,
      chargeMult: battle.charge.mult
    });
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
    const skill = practicedSkill(player, skillName, active?.def || null);
    const physical=skill?.physical && !hasGift(state,'arcane_master');
    if (!skill) {
      events.push({ kind: 'bad', text: '你尚未习得可催动的术法，只得挥拳上前。' });
      playerAttack(state, battle, rng, events, atk, enemy);
    } else if (skill.mechanic==='summonClone' && battle.clone && !stunned) {
      return {events:[{kind:'bad',text:'已有分身协战，无法叠加。'}]};
    } else if (cooldownRemaining(battle, skillName) > 0) {
      events.push({
        kind: 'bad',
        text: `「${skillName}」尚在调息，还需 ${cooldownRemaining(battle, skillName)} 回合。`
      });
    } else if (battle.playerSpirit < battleCost(player, skill)) {
      events.push({ kind: 'bad', text: `灵力不足，无法催动「${skillName}」。` });
      battle.playerSpirit = Math.min(battle.playerMaxSpirit, battle.playerSpirit + 2);
    } else {
      battle.playerSpirit -= battleCost(player, skill);
      if (!battle.skillCooldowns) battle.skillCooldowns = {};
      startCooldown(battle.skillCooldowns, skillName, skill);
      recordPractice(player, battle, skillName);
      const castStart = events.length;
      if(skill.mechanic==='summonClone'){
        battle.clone={name:skillName,turns:3,ratio:Math.min(.65,.33+skill.active.power/160)};
        events.push({kind:'good',target:'player',skill:skillName,reaction:'分身',text:'你施展「'+skillName+'」，一道分身凝形，将随你协攻三轮。'});
      } else if (isRestoration(skill)) {
        const { heal } = previewStrike(state, battle, null, skill);
        const cleansed = skill.mechanic === 'cleanse' && battle.playerStatus.poison;
        if (cleansed) delete battle.playerStatus.poison;
        battle.playerHp += heal;
        events.push({ kind: 'good', target: 'player', skill: skillName, heal,
          text: '你催动「' + skillName + '」，' + (cleansed ? '毒性消散，' : '') + '恢复 ' + heal + ' 点气血。' });
      } else if (skillRole(skill) === 'support') {
        const growth = skillGrowthMultiplier(battle.playerRealm);
        const value = Math.max(1, Math.round(skill.active.power * growth * domainBonus(battle,skill)));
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
          shield: value,
          growth
        });
      } else if (skillTarget(skill) === 'all') {
        const targets = livingTargets(battle);
        events.push({
          kind: 'system',
          text: `你催动「${skillName}」，灵光铺展，同时攻向 ${targets.length} 个目标。`,
          skill: skillName
        });
        const charge = battle.charge;
        const split = targets.length > 1;
        if (charge) battle.charge = null;
        const growth = skillGrowthMultiplier(battle.playerRealm);
        for (const target of targets) {
          const check = attackCheck(battle, {
            title: `术法·${skillName}`,
            action: skillName,
            attacker: { realm: battle.playerRealm, stage: player.stage },
            target,
            offense: physical ? atk : mAtk,
            defense: physical ? target.def : target.mDef ?? target.def
          });
          if (!check.success) {
            events.push({
              kind: 'bad',
              text: `「${skillName}」扫向${target.name}，却被其避开（判定 ${check.label}）。`,
              target: 'enemy',
              groupTarget: target.name,
              miss: true,
              skill: skillName,
              check
            });
            continue;
          }
          const { affinity, counter, ...dealt } = strike(state, battle, target, skill, charge, rng, check, events, pendingSpread, split);
          events.push({
            kind: 'player',
            text: `「${skillName}」扫过${target.name}，造成 ${dealt.damage} 点伤害${
              dealt.absorbed ? `（护盾抵消 ${dealt.absorbed}）` : ''
            }${affinity > 1 ? '，灵根契合' : ''}${counter > 1 ? '，属性相克' : counter < 1 ? '，被其属性所抑' : ''}${
              charge ? '，蓄势爆发' : ''
            }。`,
            target: 'enemy',
            groupTarget: target.name,
            segments: dealt.segments,
            damage: dealt.damage,
            absorbed: dealt.absorbed,
            skill: skillName,
            affinity,
            counter,
            growth,
            charged: Boolean(charge),
            check
          });
        }
      } else {
        const target = chosenTarget || activeTarget(battle);
        if (target) {
          const charge = battle.charge;
          if (charge) battle.charge = null;
          const growth = skillGrowthMultiplier(battle.playerRealm);
          const check = attackCheck(battle, {
            title: `术法·${skillName}`,
            action: skillName,
            attacker: { realm: battle.playerRealm, stage: player.stage },
            target,
            offense: physical ? atk : mAtk,
            defense: physical ? target.def : target.mDef ?? target.def
          });
          if (check.success) {
            const { affinity, counter, ...dealt } = strike(state, battle, target, skill, charge, rng, check, events, pendingSpread);
            events.push({
              kind: 'player',
              text: `你催动「${skillName}」，命中${target.name}（判定 ${check.label}），造成 ${
                dealt.damage
              } 点伤害${dealt.absorbed ? `（护盾抵消 ${dealt.absorbed}）` : ''}${
                affinity > 1 ? '，灵根契合' : ''
              }${counter > 1 ? '，属性相克' : counter < 1 ? '，被其属性所抑' : ''}${
                charge ? '，蓄势爆发' : ''
              }。`,
              target: 'enemy',
              damage: dealt.damage,
              segments: dealt.segments,
              absorbed: dealt.absorbed,
              skill: skillName,
              affinity,
              counter,
              growth,
              charged: Boolean(charge),
              crit: check.level === 'great' || check.level === 'legend',
              check
            });
          } else {
            events.push({
              kind: 'bad',
              text: `你催动「${skillName}」，却被${target.name}堪堪避开（判定 ${check.label}）${
                charge ? '，蓄起的势为之一泄' : ''
              }。`,
              target: 'enemy',
              miss: true,
              skill: skillName,
              check
            });
          }
        }
      }
      if (events.slice(castStart).some(e => e.skill === skillName && (e.damage > 0 || e.shield || e.heal !== undefined))) {
        openDomain(battle, skill, skillName, events);
      }
    }
  } else {
    const target = chosenTarget || activeTarget(battle);
    if (target) playerAttack(state, battle, rng, events, atk, target);
  }

  if (!stunned) buildFlow(battle,actionId,tool,events);

  triggerArray(state,battle,plans,rng,events,pendingSpread);
  // 主招结算后才传播灼烧和雷弧，二次伤害不再触发连携。
  for (const source of pendingSpread) {
    for (const other of livingTargets(battle)) {
      if (other === source.target) continue;
      if (source.lightning) {
        const extra = dealTargetDamage(battle, other, source.value);
        trackHit(battle, extra);
        events.push({ kind:'good', reaction:'连锁雷击', target:'enemy', tickTarget:other.name,
          ...extra, text:'雷弧跃向' + other.name + '，造成 ' + extra.damage + ' 点伤害。' });
        break;
      }
      const status = statusOf(battle, other);
      status.burn = { turns: 2, value: Math.max(status.burn?.value || 0, source.value) };
    }
  }
  if (!battle.over && livingTargets(battle).length) {
    if (battle.path === 'array' && battle.turn % 3 === 0) {
      grantWard(battle, events, '护身阵', Math.ceil(battle.playerMaxHp * 0.12));
    }
    // 截脉专注封招，当轮灵兽收势，避免提前打掉首领的绝境阶段。
    if(actionId!=='interrupt' || !spiritUnit(state,battle)) coordinate(state, battle, focus, events);
  }
  if (!battle.over) allyAssist(battle, rng, events);
  if (!battle.over && (battle.clone||battle.construct)) {
    summonAssist(state,battle,focus,events,atk,mAtk);
  }
  const m=player.miracles;
  const prey=activeTarget(battle);
  if(prey && !battle.over && hasGift(state,'shadow_lord') && m?.shadows && !m.resting){
    const hit=dealTargetDamage(battle,prey,Math.ceil(atk*.15*m.shadows));
    trackHit(battle,hit);
    events.push({kind:'good',target:'enemy',...hit,text:m.shadows+' 道暗影合击，造成 '+hit.damage+' 点伤害。'});
  }
  if(battle.imprintRage && --battle.imprintRage.turns<=0) delete battle.imprintRage;

  const guarding = battle.defending;
  if (battle.mode === 'ambush' && enemy.hp <= 0) {
    endTrial(battle, events, 'player', '首领倒下，余众溃散，你已突围。');
  } else if (livingTargets(battle).length === 0) {
    battle.over = true;
    battle.winner = 'player';
    events.push({
      kind: 'good',
      text:
        (battle.targets?.length || 1) > 1
          ? '场中群敌已无力再战。'
          : `${enemy.name}已无力再战。`
    });
  } else if (!battle.over) {
    // 存活敌人逐个出手；守御对本回合所有来袭都减半
    const wasDefending = battle.defending;
    battle.defending = false;
    for (const actor of livingTargets(battle)) {
      if (battle.over) break;
      if (actor.rebound) {
        actor.rebound=false;
        trialHit(state,battle,events,'玄甲反震',.035,wasDefending);
        if (battle.over) break;
      }
      if (plans.has(actor)) enemyTurn(state, battle, rng, events, def, actor, wasDefending, plans.get(actor));
    }
  }

  if (!battle.over && battle.mode === 'ordeal') {
    trialHit(state, battle, events, '劫雷', 0.18 + 0.08 * battle.turn, guarding);
  }
  if (!battle.over) {
    tickStatuses(state, battle, events);
    tickCooldowns(battle);
  }

  if(!battle.over && hasGift(state,'nano_core') && battle.playerHp<battle.playerMaxHp){
    const heal=Math.min(battle.playerMaxHp-battle.playerHp,Math.ceil(battle.playerMaxHp*.05));
    battle.playerHp+=heal;
    events.push({kind:'good',target:'player',heal,text:'纳米战甲修复，气血 +'+heal+'。'});
  }
  if (!battle.over && inscription(state)==='聚灵' && battle.playerSpirit<battle.playerMaxSpirit) {
    const gain=Math.min(3,battle.playerMaxSpirit-battle.playerSpirit);
    battle.playerSpirit+=gain;
    events.push({kind:'good',reaction:'聚灵',text:'聚灵铭文回复 '+gain+' 点灵力。'});
  }
  battle.turn += 1;
  if (!battle.over && battle.mode === 'ambush' && enemy.hp <= 0) {
    endTrial(battle, events, 'player', '首领倒下，余众溃散，你已突围。');
  }
  if (!battle.over) advanceTrial(battle, events);
  if (!battle.over && !battle.testMode && battle.turn >= 30) {
    const playerRatio = battle.playerHp / battle.playerMaxHp;
    const enemyRatio = enemy.hp / enemy.maxHp;
    battle.over = true;
    battle.winner = !battle.mode && !battle.boss && playerRatio >= enemyRatio ? 'player' : 'enemy';
    battle.equalTurns = true;
    events.push({ kind: 'system', text: '鏖战三十回合，双方气力将尽，各自退开。' });
  }

  if (battle.mode === 'spar') {
    battle.playerHp = Math.max(1,battle.playerHp);
    enemy.hp = Math.max(1,enemy.hp);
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
  const boost = healingMultiplier(state) * doseFactor(state.player,def) * (battle.path === 'pill' ? 1.35 : 1);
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
  if (!battle.testMode && removeItem(state, itemId, 1)) takePill(state.player,def);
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
  if(battle.golden) raw*=.5;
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

/**
 * 百分比减伤：以该境界物防中位为尺度，同阶护体约减免五成，最高八成。
 * 穿透按「穿透值 / (穿透值 + 中位防御)」折算为无视比例，天然随境界自洽。
 */
export function mitigationRate(defValue, pen, realmIndex) {
  const [low, high] = realmStatRange(realmIndex, 'def');
  const scale = Math.max(1, (low + high) * 1.5);
  const penValue = Math.max(0, Number(pen) || 0);
  const pierce = Math.min(0.8, penValue / (penValue + scale));
  const effective = Math.max(0, (Number(defValue) || 0) * (1 - pierce));
  return Math.min(0.8, effective / (effective + scale));
}

function damageThrough(amount, defValue, pen, realmIndex, swing = 1) {
  return Math.max(1, Math.round(amount * swing * (1 - mitigationRate(defValue, pen, realmIndex))));
}

/** 命中判定用相对差，避免高境界数值把命中率顶满或压到底。 */
function hitChance(offense, defense, floor = 25, cap = 95) {
  const atk = Math.max(1, Number(offense) || 1);
  const def = Math.max(1, Number(defense) || 1);
  return clamp(Math.round(28 + (atk / (atk + def)) * 80), floor, cap);
}

/** 境界压制：越阶攻击的伤害会被压低，且单次伤害不能超过目标气血的一定比例。 */
function suppressOutgoing(battle, target, amount) {
  if(battle.annihilation) amount*=2;
  if(battle.imprintRage) amount=Math.round(amount*(1+battle.imprintRage.value/100));
  const gap = realmGap(battle, target);
  if (!gap) return amount;
  const factor = 0.85 ** gap;
  const capRatio = gap === 1 ? 0.22 : gap === 2 ? 0.14 : 0.08;
  const cap = Math.max(1, Math.round((Number(target.maxHp) || 0) * capRatio));
  return Math.max(1, Math.min(Math.round(amount * factor), cap));
}

/** 境界压制：高境界敌人对玩家的伤害会被放大，并有最低伤害保底。 */
function amplifyIncoming(battle, actor, amount) {
  const gap = Math.max(0, Math.round(Number(actor?.realm) || 0) - (Number(battle.playerRealm) || 0));
  if (!gap) return amount;
  const factor = 1 + gap * 0.2;
  const floorRatio = gap === 1 ? 0.1 : gap === 2 ? 0.12 : 0.14;
  const floor = Math.round((Number(battle.playerMaxHp) || 0) * floorRatio);
  return Math.max(Math.round(amount * factor), floor);
}

function dealTargetDamage(battle, target, raw, hits = 1) {
  if (!target) return { damage: 0, absorbed: 0 };
  const amount = suppressOutgoing(battle, target, Math.max(1, Math.round(raw)));
  const shield = target === battle.enemy ? battle.enemyStatus?.shield : target.status?.shield;
  let absorbed = 0;
  let damage = amount;
  if (shield && shield.turns > 0 && shield.value > 0) {
    absorbed = Math.min(shield.value, damage);
    shield.value -= absorbed;
    damage -= absorbed;
    if (target.lineage?.talent==='玄甲护体' && absorbed>0) target.rebound=true;
    if (shield.value <= 0) {
      if (target === battle.enemy) delete battle.enemyStatus.shield;
      else if (target.status) delete target.status.shield;
    }
  }
  damage = trialDamage(battle, target, damage);
  // 每个目标只结算一次防御、护盾和试炼上限，余数依次分给前几段。
  if (hits === 2 || hits === 3) {
    const segments = [];
    for (let i = 0; i < hits && target.hp > 0; i++) {
      const part = Math.min(target.hp, Math.floor(damage / hits) + Number(i < damage % hits));
      if (part <= 0) break;
      target.hp -= part;
      segments.push(part);
    }
    return { damage: segments.reduce((sum, part) => sum + part, 0), absorbed, segments };
  }
  target.hp = Math.max(0, target.hp - damage);
  return { damage, absorbed };
}

/**
 * 斗法判定：从公平骰池取一颗 d20，加上攻防修正，对抗按大境界差压制、
 * 同境界内按段差微调的 DC。结果与明细随事件一起返回，供斗法界面绘制判定框。
 */
function attackCheck(battle, { title, action, attacker, target, offense, defense }) {
  if (!battle.dice) battle.dice = createFairDicePool(battle.seed || 1);
  const die = drawDie(battle.dice);
  const atk = Math.max(1, Number(offense) || 1);
  const def = Math.max(1, Number(defense) || 1);
  const modifier = clamp(Math.round(2 + ((atk - def) / (atk + def)) * 16), -8, 12);
  const gap = realmGapSteps(attacker, target);
  const tierGap = (Number(attacker?.realm) || 0) - (Number(target?.realm) || 0);
  const segmentGap = gap - tierGap * 4;
  const result = resolveCheck({ die, modifier, dc: combatDc(tierGap, segmentGap) });
  return {
    ...result,
    gap,
    title: title || '斗法判定',
    action: action || '出手',
    attackerTitle: realmTitle(attacker),
    targetName: target?.name || ''
  };
}

// 预览和实战共用倍率、取整顺序和反应条件。只在命中后写入状态。
function reactionFor(status, element) {
  if (element === 'metal' && status.frozen) return ['碎冰穿甲', 1.6, 'frozen'];
  if (element === 'light' && status.yin) return ['阴阳逆转', 1.35, 'yin'];
  if (element === 'dark' && status.yang) return ['阴阳逆转', 1.35, 'yang'];
  if (element === 'earth' && status.wet) return ['泥沼', 1.2, 'wet'];
  if (!element && status.frozen) return ['碎冰', 1.6, 'frozen'];
  if (!element && status.exposed) return ['破甲追击', 1.35, 'exposed'];
  if (element === 'ice' && status.wet) return ['冻结', 1.15, 'wet'];
  if (element === 'thunder' && status.wet) return ['雷暴', 1.4, 'wet'];
  if (element === 'fire' && status.poison) return ['毒爆', 1.5, 'poison'];
  if (element === 'fire' && status.bind) return ['焚藤', 1.35, 'bind'];
  if (element === 'wind' && status.burn) return ['风助火势', 1.2, 'burn'];
  return ['', 1];
}

const MARKS = { dark:'yin', light:'yang', water: 'wet', wood: 'bind', metal: 'exposed', fire: 'burn' };

function strikeProfile(state, battle, target, skill, charge, split) {
  const player = state.player;
  const element = skill?.element;
  const status = readStatus(battle, target);
  const [reaction, bonus, consume] = reactionFor(status, skill ? element || 'neutral' : null);
  const previous = battle.lastStrikes?.[(battle.targets || [battle.enemy]).indexOf(target)];
  const chain = Boolean(skill && !skill.source && previous?.turn === battle.turn - 1 &&
    previous.element !== element && previous.name !== skill.name);
  const affinity = rootSkillMultiplier(player, element);
  const counter = elementMult(element, target.element);
  const spread = skill && skillTarget(skill) === 'all' && split ? 0.7 : 1;
  const arcane=hasGift(state,'arcane_master');
  const martial = skill?.physical && !arcane;
  const magical = !martial && (skill || arcane);
  const base = martial ? attackOf(player,state)*(1+skill.active.power/100)*counter : skill
    ? magicAttackOf(player, state) * (1 + (Number(skill.active.power) || 0) / 100)
      * affinity * counter * spread * skillGrowthMultiplier(battle.playerRealm)
    : arcane ? magicAttackOf(player,state) : attackOf(player, state);
  const defense = magical ? target.mDef ?? target.def : target.def;
  const pen = magical ? player.combat?.penMagic : player.combat?.penPhys;
  let pathBonus = skill ? domainBonus(battle,skill) : 1;
  if (skill && !skill.source && follows(battle,'relic')) pathBonus *= 1.2;
  if (battle.path === 'sword' && !skill && battle.swordIntent === 2) pathBonus = 1.75;
  if (battle.path === 'mage' && skill && !skill.source && reaction) pathBonus *= 1.25;
  if (battle.path === 'rune' && skill?.source === 'scroll') pathBonus = 1.35;
  if (battle.path === 'blood' && !skill?.source && battle.playerHp < battle.playerMaxHp * 0.4) pathBonus *= 1.3;
  if(hasGift(state,'nano_core') && player.miracles?.assault) pathBonus*=1.25;
  const rune=inscription(state);
  if (rune==='引雷' && element==='thunder') pathBonus*=1.2;
  if (rune==='藏锋' && charge) pathBonus*=1.25;
  if (rune==='破法' && status.shield?.value>0) pathBonus*=1.3;
  if(!magical && hasGift(state,'blade_bone')) pathBonus*=1.5;
  if(hasGift(state,'beast_king')) pathBonus*=.7;
  if(hasGift(state,'ill_star')) pathBonus*=1+Math.min(10,battle.turn)*.1;
  const raw = (swing, level = 'success') => {
    const hit = Math.round(damageThrough(base * bonus * pathBonus * (chain ? 1.1 : 1), defense, pen, target.realm, swing) * CHECK_DAMAGE[level]);
    const detonation = reaction === '毒爆' ? Math.min(hit, (status.poison.value || 0) * status.poison.turns) : 0;
    return (charge ? Math.round(hit * charge.mult) : hit) + detonation;
  };
  const added = { burn: 'burn', sunder: 'exposed', poison: 'poison' }[skill?.mechanic];
  const mark = reaction === '冻结' ? 'frozen' : reaction === '泥沼' ? 'bind' : MARKS[element];
  return { raw, reaction, chain, consume, mark, added, affinity, counter };
}

function isRestoration(skill) {
  return skill?.mechanic === 'heal' || skill?.mechanic === 'cleanse';
}

export function previewStrike(state, battle, target, skill = null) {
  if (skill?.name) skill = practicedSkill(state.player, skill.name, skill);
  if(skill?.mechanic==='summonClone') return {summon:true};
  if (isRestoration(skill)) {
    const power = skill.active.power * skillGrowthMultiplier(battle.playerRealm) * domainBonus(battle,skill) * (hasGift(state,'benevolent_healer')?2:1);
    const value = Math.max(1, Math.round(power * (skill.mechanic === 'cleanse' ? 0.7 : 1)));
    return { heal: Math.max(0, Math.min(value, battle.playerMaxHp - battle.playerHp)) };
  }
  if (skill && skillRole(skill) === 'support') {
    return { shield: Math.max(1, Math.round(skill.active.power * skillGrowthMultiplier(battle.playerRealm) * domainBonus(battle,skill))) };
  }
  const profile = strikeProfile(state, battle, target, skill, battle.charge, livingTargets(battle).length > 1);
  const shield = readStatus(battle, target).shield;
  const net = swing => trialDamage(battle, target, Math.max(0, suppressOutgoing(battle, target, profile.raw(swing))
    - (shield?.turns > 0 ? shield.value : 0)));
  const max = net(1.15);
  return {
    min: net(0.85), max, counter: profile.counter, ...(profile.chain && max ? { chain:true } : {}),
    reaction: max ? profile.reaction : '', mark: max ? [...new Set([profile.mark, profile.added])].map(key => STATUS_LABELS[key]).filter(Boolean).join('、') || undefined : null
  };
}

function strike(state, battle, target, skill, charge, rng, check, events, spread, split = false) {
  const profile = strikeProfile(state, battle, target, skill, charge, split);
  const shield = readStatus(battle, target).shield;
  const beforeHp = target.hp;
  const dealt = dealTargetDamage(battle, target, profile.raw(rng.float(0.85, 1.15), check.level), skill?.hits);
  trackHit(battle, dealt, check);
  check.damage = dealt.damage;
  if (dealt.damage>0 && inscription(state)==='饮血' && battle.drainTurn!==battle.turn) {
    battle.drainTurn=battle.turn;
    const heal=Math.min(battle.playerMaxHp-battle.playerHp, Math.ceil(Math.min(beforeHp,dealt.damage)*.12));
    if (heal>0) {
      battle.playerHp+=heal;
      events.push({kind:'good',target:'player',heal,reaction:'饮血',text:'饮血铭文恢复 '+heal+' 点气血。'});
    }
  }
  if (dealt.absorbed && shield?.value <= 0) {
    events.push({ kind: 'good', reaction: '破盾', text: target.name + '的护盾破碎。' });
  }
  const { reaction, consume, mark } = profile;
  const status = statusOf(battle, target);
  if (!dealt.damage) return { ...dealt, affinity: profile.affinity, counter: profile.counter };
  if (skill && !skill.source) {
    const index = (battle.targets || [battle.enemy]).indexOf(target);
    battle.lastStrikes ||= {};
    battle.lastStrikes[index] = { name:skill.name, element:skill.element, turn:battle.turn };
    if (profile.chain) events.push({ kind:'good', reaction:'异属连携', text:target.name + '遭异属连携，伤害提升 10%。' });
  }
  if (profile.reaction === '阴阳逆转' && battle.playerStatus.poison) {
    delete battle.playerStatus.poison;
    events.push({ kind:'good', text:'阴阳逆转，体内余毒尽散。' });
  }
  if (battle.path === 'sword' && !skill) {
    battle.swordIntent = (battle.swordIntent + 1) % 3;
    if (!battle.swordIntent) events.push({ kind: 'good', reaction: '剑意爆发', text: '剑意贯虹，此击威力提升七成五。' });
  }
  if (battle.path === 'blood' && !skill?.source && battle.playerHp < battle.playerMaxHp * 0.4) {
    const heal = Math.min(battle.playerMaxHp - battle.playerHp, Math.max(1, Math.round(dealt.damage * 0.1)));
    battle.playerHp += heal;
    events.push({ kind: 'good', target: 'player', heal, text: '血煞回流，恢复 ' + heal + ' 点气血。' });
  }
  if (skill?.mechanic === 'drain') {
    const heal = Math.min(battle.playerMaxHp - battle.playerHp, Math.round((beforeHp - target.hp) * 0.2));
    if (heal > 0) {
      battle.playerHp += heal;
      events.push({ kind: 'good', target: 'player', heal, text: '摄取精元，恢复 ' + heal + ' 点气血。' });
    }
  }
  if (consume) delete status[consume];
  if (reaction) events.push({ kind: 'good', reaction, text: target.name + '触发「' + reaction + '」。' });
  if (reaction === '雷暴' && skillTarget(skill) === 'single') {
    spread.push({ target, lightning:true, value:Math.max(1,Math.round(dealt.damage * 0.35)) });
  }
  if (reaction === '风助火势' || reaction === '焚藤') spread.push({ target, value: Math.max(1, Math.round(dealt.damage * 0.2)) });
  if (target.hp > 0) {
    for (const key of new Set([mark, profile.added].filter(Boolean))) {
      status[key] = key === 'burn' || key === 'poison'
        ? { turns: 2, value: Math.max(status[key]?.value || 0, 1, Math.round(dealt.damage * 0.15)) }
        : { turns: 3 };
      events.push({ kind: 'system', text: target.name + '陷入' + STATUS_LABELS[key] + '。' });
    }
    if (reaction === '冻结' || (reaction === '雷暴' && rng.d100() <= 50)) {
      status.stun = { turns: 1 };
    } else if (['freeze', 'stun'].includes(skill?.mechanic) && rng.d100() <= controlChance(skill)) {
      status.stun = { turns: 1 };
      const frozen = skill.mechanic === 'freeze';
      if (frozen) status.frozen = { turns: 2 };
      events.push({ kind: 'good', reaction: frozen ? '冰冻' : '眩晕',
        text: target.name + (frozen ? '被寒冰封住' : '陷入眩晕') + '，无法行动一次。' });
    }
  }
  return { ...dealt, affinity: profile.affinity, counter: profile.counter };
}

function playerAttack(state, battle, rng, events, atk, enemy) {
  const player = state.player;
  const check = attackCheck(battle, {
    title: '近身交锋',
    action: '欺身直取',
    attacker: { realm: battle.playerRealm, stage: player.stage },
    target: enemy,
    offense: hasGift(state,'arcane_master')?magicAttackOf(player,state):atk,
    defense: hasGift(state,'arcane_master')?(enemy.mDef??enemy.def):enemy.def
  });
  // 蓄势只对出手有效：命中与否都会耗尽
  const charge = battle.charge;
  if (charge) battle.charge = null;
  if (!check.success) {
    events.push({
      kind: 'bad',
      text: `你欺身而进，却被${enemy.name}卸开来势（判定 ${check.label}：d20=${check.die}+${check.modifier}=${check.total}，难度 ${check.dc}）${
        charge ? '，蓄起的势为之一泄' : ''
      }。`,
      target: 'enemy',
      miss: true,
      check
    });
    return;
  }
  const dealt = strike(state, battle, enemy, null, charge, rng, check, events, []);
  events.push({
    kind: 'player',
    text: `你欺身而进，攻向${enemy.name}（判定 ${check.label}），造成 ${dealt.damage} 点伤害${
      dealt.absorbed ? `（护盾抵消 ${dealt.absorbed}）` : ''
    }${charge ? '，蓄势爆发' : ''}${
      check.level === 'great' || check.level === 'legend' ? '，正中要害' : ''
    }。`,
    target: 'enemy',
    damage: dealt.damage,
    absorbed: dealt.absorbed,
    crit: check.level === 'great' || check.level === 'legend',
    charged: Boolean(charge),
    check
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
    // 同伴会挑血最少的目标下手
    const target = livingTargets(battle).sort(
      (a, b) => a.hp / Math.max(1, a.maxHp) - b.hp / Math.max(1, b.maxHp)
    )[0];
    if (!target) break;
    const skill = chooseAllySkill(ally, rng);
    if (skill && skill.type !== 'attack' && castAllySkill(battle, ally, skill, events, target)) continue;
    const power =
      ally.power + (skill?.type === 'attack' ? Math.max(0, Number(skill.power) || 0) : 0);
    if (skill?.type === 'attack') {
      events.push({ kind: 'system', text: `同伴${ally.name}催动「${skill.name}」。` });
    }
    const hit = hitChance(power, target.def, 30, 95);
    const roll = rng.d100();
    if (roll > hit) {
      events.push({
        kind: 'bad',
        text: `同伴${ally.name}从旁出手，却被${target.name}避开。`,
        target: 'enemy',
        miss: true,
        ally: ally.name
      });
      continue;
    }
    const dealt = dealTargetDamage(
      battle,
      target,
      damageThrough(power, target.def, 0, target.realm, rng.float(0.75, 1.15))
    );
    events.push({
      kind: 'ally',
      text: `同伴${ally.name}从旁策应，攻向${target.name}，造成 ${dealt.damage} 点伤害${
        dealt.absorbed ? `（护盾抵消 ${dealt.absorbed}）` : ''
      }。`,
      target: 'enemy',
      groupTarget: target.name,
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
  const hpRatio = (Number(actor?.hp) || 0) / Math.max(1, Number(actor?.maxHp) || 1);
  const playerRatio =
    (Number(battle.playerHp) || 0) / Math.max(1, Number(battle.playerMaxHp) || 1);
  const actorStatus = readStatus(battle, actor);
  const playerStatus = battle.playerStatus || {};
  const skills = (actor.skills || []).filter((skill) => {
    if (!skill || !skill.type) return false;
    // 具名人物的疗伤手段在满血时不必浪费一回合
    if (skill.type === 'heal' && hpRatio >= 0.85) return false;
    return enemyCooldownRemaining(battle, actor, skill) === 0;
  });
  if (!skills.length) return null;

  // 按局势加权：自己残血先自保，见你血浅就下狠手，中毒被晕先架盾，毒不叠第二层
  const weights = skills.map((skill) => {
    if (skill.type === 'heal') return hpRatio < 0.5 ? 6 : 1.4;
    if (skill.type === 'shield') return actorStatus.poison || actorStatus.stun ? 3.2 : 1.2;
    if (skill.type === 'attack') return playerRatio <= 0.3 ? 3 : 1;
    if (skill.type === 'poison') return playerStatus.poison ? 0.3 : 1.4;
    if (skill.type === 'enrage') return hpRatio > 0.7 ? 1.4 : 0.6;
    return 1;
  });
  const total = weights.reduce((sum, value) => sum + value, 0);
  let roll = rng.float(0, total);
  let chosen = skills[skills.length - 1];
  for (let index = 0; index < skills.length; index += 1) {
    roll -= weights[index];
    if (roll <= 0) {
      chosen = skills[index];
      break;
    }
  }
  const chance = clamp(Math.round(Number(chosen.chance) || 24), 5, 100);
  return rng.d100() <= chance ? chosen : null;
}

function trialHit(state, battle, events, label, ratio, guarding) {
  const raw = Math.max(1, Math.round(battle.playerMaxHp * ratio * (guarding ? 0.5 : 1)));
  const { damage, absorbed } = absorbPlayerShield(battle, raw);
  battle.playerHp = Math.max(0, battle.playerHp - damage);
  trackTaken(battle, damage);
  events.push({ kind: 'bad', target: 'player', damage, absorbed, reaction: label,
    text: label + '袭来，损失 ' + damage + ' 点气血。' });
  if (battle.playerHp <= 0 && !tryTalisman(state, battle, events, damage)) {
    endTrial(battle, events, 'enemy', '你没能挡住' + label + '。');
  }
}

function enemyTurn(state, battle, rng, events, playerDef, actor, wasDefending, skill) {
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
  if (skill?.type === 'boat') {
    if (!wasDefending) battle.boat--;
    events.push({ kind: wasDefending ? 'good' : 'bad', text: wasDefending ? '你挡下了凿舟一击。' : '灵舟受损，舟体 −1。' });
    if (battle.boat <= 0) endTrial(battle, events, 'enemy', '灵舟倾覆，护送失败。');
    return;
  }
  if (skill?.type === 'burst') {
    trialHit(state, battle, events, '焚身自爆', 0.55, wasDefending);
    battle.selfDestructed = true;
    actor.hp = 0;
    if (!battle.over && !livingTargets(battle).length) endTrial(battle, events, 'player', '你撑过了自爆。');
    return;
  }
  if (skill) {
    castEnemySkill(state, battle, skill, events, playerDef, wasDefending, actor, rng);
    return;
  }
  enemyBasicAttack(state, battle, rng, events, playerDef, wasDefending, actor);
}

function resistElement(state,battle,element,events){
  if(!element) return false;
  if(hasGift(state,'element_body') && element===state.player.immuneElement){
    const gain=Math.min(battle.playerMaxSpirit-battle.playerSpirit,Math.ceil(battle.playerMaxSpirit*.1));
    battle.playerSpirit+=gain;
    events.push({kind:'good',text:'元素圣体吸收攻势，恢复 '+gain+' 点灵力。'});
    return true;
  }
  if(element==='fire' && hasGift(state,'phoenix_line')){
    events.push({kind:'good',text:'凤凰血脉不惧烈火。'});
    return true;
  }
  return false;
}
function incomingFactor(player,element){
  if(player.traits?.includes('element_body') && elementMult(element,player.immuneElement)>1) return 2;
  return elementMultAgainstPlayer(player,element);
}

function castEnemySkill(state, battle, skill, events, playerDef, wasDefending, actor, rng) {
  const enemy = actor;
  const name = skill.name || STATUS_LABELS[skill.type] || '妖术';
  events.push({ kind: 'system', text: `${enemy.name}催动「${name}」。` });
  startCooldown(enemyCooldownGroup(battle, actor), skill.name || skill.type, skill);
  if(hasGift(state,'dao_copy')) battle.imprint={...skill,name};
  if(hasGift(state,'spell_eye') && (/幻|迷魂/.test(name)||rng.next()<.3)){
    events.push({kind:'good',text:'破法之瞳看穿了「'+name+'」，术法消散。'});
    return;
  }
  if(skill.type==='stun' && hasGift(state,'no_emotion')){
    events.push({kind:'good',text:'太上忘情，心神不动。'});
    return;
  }
  if(['attack','stun','poison'].includes(skill.type) && resistElement(state,battle,skill.element,events)) return;
  if(hasGift(state,'primordial_body') && ['poison','stun'].includes(skill.type)){
    events.push({kind:'good',text:'洪荒之体震散了「'+name+'」。'});
    return;
  }
  if (skill.type === 'attack') {
    const check = attackCheck(battle, {
      title: `妖术·${name}`,
      action: name,
      attacker: { realm: enemy.realm, stage: enemy.stage },
      target: { realm: battle.playerRealm, stage: state.player.stage, name: '你' },
      offense: Number(enemy.mAtk) || enemy.atk,
      defense: magicDefenseOf(state.player, state)
    });
    if (!check.success) {
      events.push({
        kind: 'good',
        text: `${enemy.name}的「${name}」擦身而过（判定 ${check.label}）。`,
        target: 'player',
        miss: true,
        skill: name,
        caster: 'enemy',
        element: skill.element || undefined,
        effect: skill.effect || undefined,
        check
      });
      return;
    }
    const pack=enemy.lineage?.talent==='烈焰血脉' && livingTargets(battle).some(t=>t!==enemy && /狼/.test(t.name));
    const base = (pack?1.15:1) * (Number(enemy.mAtk) || enemy.atk) * (1 + (Number(skill.power) || 20) / 100);
    const counter = incomingFactor(state.player, skill.element) * (inscription(state)==='镇魂' ? 0.85:1);
    let damage = Math.round(
      damageThrough(base, magicDefenseOf(state.player, state), enemy.penMagic, battle.playerRealm) *
        CHECK_DAMAGE[check.level] *
        counter
    );
    if (wasDefending) damage = Math.max(1, Math.round(damage * 0.5));
    damage = Math.max(1, Math.round(amplifyIncoming(battle, enemy, damage)));
    if(hasGift(state,'primordial_body')) damage=Math.round(damage*.1);
    if(hasGift(state,'nano_core') && !state.player.miracles?.assault) damage=Math.round(damage*.75);
    const shielded = absorbPlayerShield(battle, damage);
    damage = shielded.damage;
    if (damage>0 && enemy.lineage?.talent==='烈焰血脉' && !hasGift(state,'primordial_body')) {
      battle.playerStatus.burn={turns:2,value:Math.ceil(battle.playerMaxHp*.02)};
    }
    check.damage = damage;
    battle.playerHp = Math.max(0, battle.playerHp - damage);
    trackTaken(battle, damage);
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
        effect: skill.effect || undefined,
        check
      });
      return;
    }
    events.push({
      kind: 'bad',
      text: `${enemy.name}的「${name}」袭来，${
        shielded.absorbed
          ? `护盾抵消 ${shielded.absorbed} 点，你受到 ${damage} 点伤害`
          : `你受到 ${damage} 点伤害`
      }${counter > 1 ? '（属性相克）' : counter < 1 ? '（为你灵根所抑）' : ''}。`,
      target: 'player',
      damage,
      absorbed: shielded.absorbed,
      skill: name,
      caster: 'enemy',
      element: skill.element || undefined,
      effect: skill.effect || undefined,
      check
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
  const check = attackCheck(battle, {
    title: '妖物来袭',
    action: '扑击',
    attacker: { realm: enemy.realm, stage: enemy.stage },
    target: { realm: battle.playerRealm, stage: state.player.stage, name: '你' },
    offense: enemy.atk,
    defense: playerDef
  });
  events.push({
    kind: 'system',
    text: `${enemy.name}出手（判定 ${check.label}：d20=${check.die}+${check.modifier}=${check.total}，难度 ${check.dc}）。`
  });
  if (!check.success) {
    events.push({
      kind: 'good',
      text: '你侧身避开，衣角只被劲风掀起。',
      target: 'player',
      miss: true,
      check
    });
    return;
  }
  const enrage = Number(statusOf(battle, actor).enrage?.value) || 0;
  if(resistElement(state,battle,enemy.element,events)) return;
  const elementFactor = incomingFactor(state.player, enemy.element);
  const fragile=hasGift(state,'paint_immortal');
  let raw =
    damageThrough(enemy.atk, playerDef, enemy.penPhys, battle.playerRealm, rng.float(0.85, 1.15)) *
    CHECK_DAMAGE[check.level] *
    elementFactor*(fragile?1.5:1);
  if (enrage > 0) raw *= 1 + enrage / 100;
  let damage = Math.max(1, Math.round(raw));
  if (wasDefending) damage = Math.max(1, Math.round(damage * 0.5));
  damage = Math.max(1, Math.round(amplifyIncoming(battle, enemy, damage)));
  if(hasGift(state,'nano_core')){
    events.push({kind:'good',target:'player',text:'纳米战甲化解了物理攻击。'});
    return;
  }
  const shielded = absorbPlayerShield(battle, damage);
  damage = shielded.damage;
  const guard=spiritUnit(state,battle);
  if(damage>=4 && guard?.care.hp && guard.care.loyalty>=60 && battle.petGuardTurn!==battle.turn){
    const p=guard.care,v=petStats(guard);
    const share=Math.min(p.hp,Math.floor(damage*(p.temper==='忠勇'?.35:.25)));
    const loss=Math.max(1,Math.round(share/(1+v.def/150)));
    damage-=share;
    p.hp-=loss;
    battle.petGuardTurn=battle.turn;
    if(!p.hp) p.loyalty=Math.max(0,p.loyalty-3);
    events.push({kind:'ally',text:guard.name+'护主，分担 '+share+' 点伤害，自损气血 '+loss+(p.hp?'。':'，负伤退场。')});
  }
  check.damage = damage;
  battle.playerHp = Math.max(0, battle.playerHp - damage);
  trackTaken(battle, damage);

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
        lethal: true,
        check
      });
      return;
    }
  }
  events.push({
    kind: 'enemy',
    text: `${enemy.name}还击，造成 ${damage} 点伤害${
      shielded.absorbed ? `（护盾抵消 ${shielded.absorbed}）` : ''
    }${fragile?'（画中仙肉身脆弱）':''}${enrage > 0 ? '（煞气增伤）' : ''}${
      elementFactor > 1 ? '（属性相克）' : elementFactor < 1 ? '（为你灵根所抑）' : ''
    }。`,
    target: 'player',
    damage,
    absorbed: shielded.absorbed,
    check
  });
}

function tryTalisman(state, battle, events, damage) {
  if (battle.testMode || battle.mode === 'spar') return false;
  const gift=rescue(state,battle);
  if(gift){
    const rewrite=gift==='剧本篡改者';
    if(gift==='凤凰血脉') battle.playerSpirit=battle.playerMaxSpirit;
    battle.playerHp=rewrite||gift==='凤凰血脉'?battle.playerMaxHp:Math.ceil(battle.playerMaxHp*.3);
    if(rewrite){
      battle.playerSpirit=battle.playerMaxSpirit;
      grantWard(battle,events,gift,battle.playerMaxHp,3);
    }
    events.push({kind:'good',target:'player',text:gift+'逆转死局，气血恢复至 '+battle.playerHp+'。'});
    return true;
  }
  if (!battle.runeSaved && inscription(state)==='护主') {
    battle.runeSaved=true;
    battle.playerHp=1;
    events.push({kind:'good',target:'player',reaction:'护主',text:'护主铭文亮起，替你挡下致命一击。'});
    return true;
  }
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
  if (battle.playerStatus?.burn?.turns>0) {
    trialHit(state,battle,events,'灼烧',battle.playerStatus.burn.value/battle.playerMaxHp,false);
    if (battle.over) return;
  }
  const poison = battle.playerStatus?.poison;
  if (poison && poison.turns > 0) {
    const damage = Math.max(1, Math.round((Number(poison.value) || 1)*(battle.golden ? .5:1)));
    battle.playerHp = Math.max(0, battle.playerHp - damage);
    trackTaken(battle, damage);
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
    const burn = statusOf(battle, target).burn;
    if (burn?.turns > 0) {
      const dealt = dealTargetDamage(battle, target, burn.value);
      trackHit(battle, dealt);
      events.push({ kind: 'good', status: 'burn', damage: dealt.damage, target: 'enemy',
        tickTarget: target.name, text: target.name + '受灼烧，损失 ' + dealt.damage + ' 点气血。' });
      if (target.hp <= 0) continue;
    }
    const enemyPoison = statusOf(battle, target).poison;
    if (!enemyPoison || enemyPoison.turns <= 0) continue;
    const damage = trialDamage(battle, target, Math.max(1, Math.round(Number(enemyPoison.value) || 1)));
    target.hp = Math.max(0, target.hp - damage);
    events.push({
      kind: 'good',
      tickTarget: target.name,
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
      events.push({ kind: 'good', text: '场中群敌尽数倒下。' });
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
  if (!battle.enemy.storySpar) state.player.hp = Math.round(battle.playerHp);
  state.player.spirit = Math.round(battle.playerSpirit);
}

export function finishBattle(state, battle, choice = 'normal') {
  if (battle.settled) return battle.settled;
  if (!battle.over || battle.testMode) return null;
  battle.settled = settleBattle(state, battle, choice);
  settleWild(state,battle,battle.settled);
  rememberBattle(state, battle, battle.settled);
  return battle.settled;
}

function settleBattle(state, battle, choice) {
  const enemy = battle.enemy;
  const targets = battle.targets || [enemy];
  battle.skillCooldowns = {};
  battle.enemySkillCooldowns = [];

  if (battle.mode==='spar' && enemy.storySpar) {
    state.player.hp=Math.max(1,battle.sparHp);
    const verdict=battle.trialEnd || (battle.winner==='player' ? enemy.name+'拱手认输。' : '你略逊一筹，拱手认输。');
    const narrative=(enemy.contest?'宗门大比':'切磋')+'中，你与'+enemy.name+'点到为止。'+verdict+'双方平安收招。';
    addLog(state,'battle',narrative);
    return {winner:battle.winner,narrative,rewards:null,events:[narrative]};
  }

  if (battle.winner === 'player') {
    if(!['spar','ordeal'].includes(battle.mode)) {
      for(const target of targets.filter(t=>t.hp<=0)){
        syncQuests(state,{type:'kill',names:[target.name],beast:/妖兽|妖狼|妖物|鳞蟒|岩熊|魂蛛|山猫|野猪|妖禽|妖虎|妖蟒/.test(target.name)});
      }
    }
    const extra = settleChoice(state, battle, choice);
    const bond = extra && choice === 'bond';
    const challenge = TRIALS[battle.mode];
    if (battle.mode === 'ordeal') state.player.heartDemon = Math.max(0, (state.player.heartDemon || 0) - 5);
    if (battle.mode === 'race') addItem(state, 'beast_core', 1);
    const totalExp = targets.reduce((sum, target) => sum + (Number(target.exp) || 0), 0);
    const rate = !extra || (bond && hasGift(state,'natural_dao')) ? 1 : ['levy', 'plunder'].includes(choice) ? 1.5 : 0;
    const totalStones = Math.round(rate * targets.reduce((sum, target) => sum + (Number(target.stones) || 0), 0));
    const events = gainExp(state, totalExp);
    state.player.stones += totalStones;
    const rng = createRng((battle.seed ^ 0x9e3779b9) >>> 0);
    const allowDrop = !bond && !(extra && choice==='enslave') && !['spar', 'escort', 'ordeal'].includes(battle.mode);
    const manual = allowDrop && dropSkillManual(state, enemy, () => rng.next());
    let drop = manual ? manual.id : null;
    if (allowDrop && !drop && rng.next() < 0.5) drop = 'beast_core';
    else if (allowDrop && !drop && rng.next() < 0.5) drop = 'spirit_herb';
    if (drop && !manual) addItem(state, drop, 1);
    const dropName = drop ? getItemDef(state, drop)?.name || ITEMS[drop]?.name || '' : '';
    const names = targets.map((target) => target.name).filter(Boolean);
    const party = names.length > 1;
    const foeText = party ? names.join('、') : enemy.name;
    const detail = battle.mode === 'race' ? '另得一阶妖丹一枚。' : battle.mode === 'ordeal' ? '心魔消退。' : '';
    const narrative = challenge
      ? challenge.name + '得胜。' + (battle.trialEnd || extra || '你击退了' + enemy.name + '。') + detail +
        (dropName ? '另获' + dropName + '。' : '')
      : `你与${foeText}斗法得胜，气机渐平${
      dropName ? `，并从其身上取得${dropName}。` : '。'
    }`;
    const summary = challenge ? narrative + '修为 +' + totalExp + '，灵石 +' + totalStones + '。' : party
      ? `你击退 ${names.length} 名对手，得修为 ${totalExp}、灵石 ${totalStones}${
          dropName ? `、${dropName}×1` : ''
        }。`
      : `你击败了${foeText}，得修为 ${totalExp}、灵石 ${totalStones}${
          dropName ? `、${dropName}×1` : ''
        }。`;
    const practice = [...settlePractice(state, battle),...mythicVictory(state,battle,extra?choice:'normal')];
    if(hasGift(state,'fortune_thief') && !['spar','ordeal'].includes(battle.mode) && state.player.luck<60 && rng.next()<.3){
      state.player.luck++;
      practice.push('窃天者窃得一缕气运，气运 +1。');
    }
    for (const id of Object.keys(battle.bondsUsed || {})) {
      const note = nourishRelic(state,id);
      rememberSpirit(state,id,'第'+state.turn+'回，与主人合力击败'+foeText+'。',5);
      if (note) {
        chronicle(state,id,'实战温养',0,note);
        practice.push(note);
      }
    }
    battle.bondsUsed = {};
    let masteryNote = practice.join('');
    if (masteryNote) {
      events.push(...practice);
      addLog(state,'battle',masteryNote);
    }
    if (battle.natalUsed && !battle.testMode && !battle.equalTurns) {
      const id = battle.natalUsed;
      const level = natalLevel(state, id);
      if (level < 10) {
        state.player.natalMastery = { ...state.player.natalMastery, [id]: level + 1 };
        const natalNote = getItemDef(state, id).name + '温养至第 ' + (level + 1) + ' 层。';
        masteryNote += natalNote;
        events.push(natalNote);
        addLog(state, 'battle', natalNote);
      }
    }
    addLog(state, 'battle', summary + (challenge ? '' : extra));
    return {
      rewards: { exp: totalExp, stones: totalStones, drop },
      masteryNote,
      events: [...events, summary],
      narrative: challenge ? narrative : narrative + extra,
      choice: extra ? choice : 'normal',
      winner: 'player'
    };
  }

  if (battle.trialEnd && (battle.winner === 'fled' || battle.boat === 0 || battle.mode === 'spar')) {
    const narrative = battle.trialEnd;
    addLog(state, 'battle', narrative);
    return { winner: battle.winner, narrative, rewards: null, events: [narrative] };
  }
  if (battle.mode === 'spar' && battle.winner === 'enemy') {
    state.player.hp = Math.max(1, battle.playerHp);
    const narrative = '擂台切磋点到为止，你向同门拱手认输。';
    addLog(state, 'battle', narrative);
    return { winner: 'enemy', narrative, rewards: null, events: [narrative] };
  }
  if (battle.winner === 'enemy') {
    state.player.hp = 1;
    // 败北代价：气血只余一线，慌乱中遗失部分灵石与修为
    const stones = Math.max(0, Math.round(Number(state.player.stones) || 0));
    const lostStones = Math.min(stones, Math.max(5, Math.round(stones * 0.1)));
    state.player.stones = stones - lostStones;
    const exp = Math.max(0, Math.round(Number(state.player.exp) || 0));
    const lostExp = Math.min(exp, Math.max(2, Math.round(stageNeed(state.player) * 0.2)));
    state.player.exp = exp - lostExp;
    const costs = [
      lostStones > 0 ? `遗失灵石 ${lostStones} 枚` : '',
      lostExp > 0 ? `修为倒退 ${lostExp}` : ''
    ].filter(Boolean);
    const costText = costs.length ? `，${costs.join('、')}` : '';
    const narrative = `你败在${enemy.name}手下，气血仅余一线${costText}，勉强保住性命。`;
    addLog(
      state,
      'danger',
      `你败于${enemy.name}之手${costs.length ? `：${costs.join('，')}` : ''}，侥幸保住一条性命。`
    );
    return {
      rewards: null,
      lostStones,
      lostExp,
      events: [narrative],
      narrative,
      winner: 'enemy'
    };
  }

  const escapeTo = String(state.location || '').replace(/^.*·\s*/, '') || '附近的山林';
  const narrative = `你借地势摆脱了${enemy.name}的追击，退入${escapeTo}，未及分出胜负。`;
  addLog(state, 'system', `你从${enemy.name}手下脱身。`);
  return { rewards: null, events: [narrative], narrative, winner: 'fled' };
}
