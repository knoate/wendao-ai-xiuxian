import {limitBond} from './legend.js';
import { makeEnemy, realmTitle } from './stats.js';
import { npcAffinity, normalizeAffinity, relationForAffinity } from './npcs.js';
import { upsertBeast } from './state.js';

export const TRIALS = {
  dragon: { name: '赤蛟伏魔', foe: '千年赤焰蛟', goal: '七成气血召火灵，四成狂暴，残血蓄力自爆。' },
  spar: { name: '擂台切磋', foe: '同门剑客', goal: '八回合内以剩余气血比例决胜。败不掉修为、灵石。' },
  formation: { name: '破阵夺旗', foe: '守阵傀儡', goal: '先毁两处阵眼，再击破傀儡。阵眼存续时傀儡免伤。' },
  escort: { name: '护送灵舟', foe: '截江劫修', goal: '守住灵舟五回合或击退劫修。第二、四回合守御或打断可护舟。' },
  ordeal: { name: '心魔雷劫', foe: '心魔化身', goal: '承受三轮劫雷或战胜心魔。守御可减半雷伤，胜后心魔减五。' },
  race: { name: '争夺机缘', foe: '夺宝散修', goal: '六回合内击败对手，逾时宝物易主。胜后额外得到一枚妖丹。' },
  ambush: { name: '突围之战', foe: '伏击首领', goal: '同时迎战三人，击败首领即可突围。未击败的随从没有奖励。' }
};

export function trialEnemy(player, mode, seed) {
  const trial = TRIALS[mode];
  const enemy = makeEnemy(player.realm, 0, seed, { name: trial.foe, playerStage: player.stage });
  enemy.trial = mode;
  if (mode === 'dragon') {
    enemy.boss = true;
    enemy.element = 'fire';
    enemy.hp = enemy.maxHp = Math.ceil(enemy.hp * 1.8);
    enemy.exp *= 2;
    enemy.stones *= 2;
  }
  if (mode === 'spar') {
    enemy.stones = 0;
    enemy.exp = Math.ceil(enemy.exp / 2);
  }
  return enemy;
}

function minion(leader, name, fraction) {
  const hp = Math.max(1, Math.ceil(leader.maxHp * fraction));
  return { name, hp, maxHp: hp, realm: leader.realm, stage: leader.stage,
    atk: Math.max(1, Math.round(leader.atk * 0.28)), def: Math.ceil(leader.def / 2),
    agi: leader.agi, skills: [], exp: 0, stones: 0, tier: 0 };
}

const PHASES = ['试探', '召灵', '狂暴', '绝境'];
const GATES = [0.7, 0.4, 0.15];

export function prepareTrial(battle) {
  const foe = battle.enemy;
  battle.mode = foe.trial || '';
  if (foe.boss) battle.boss = { phase: 0, entered: 0 };
  if (battle.mode === 'escort') battle.boat = 2;
  const names = battle.mode === 'formation' ? ['离火阵眼', '坎水阵眼']
    : battle.mode === 'ambush' ? ['左翼刀客', '右翼剑客'] : [];
  for (const name of names) battle.targets.push(minion(foe, name, 0.28));
  if (battle.mode === 'formation') {
    battle.targets[1].element = 'fire';
    battle.targets[2].element = 'water';
  }
  if (battle.mode || battle.boss) battle.log.push({ kind: 'system', text: objective(battle) });
}

export function objective(battle) {
  const turn = battle.turn + 1;
  if (battle.boss && battle.enemy.hp <= 0) return '首领已倒下 · 击退残余火灵';
  if (battle.boss) {
    const phase = battle.boss.phase;
    if (phase === 3 && (turn - 1 - battle.boss.entered) % 2) return '绝境 · 自爆被阻止，下一回合将再次蓄力';
    return '第' + (phase + 1) + '阶段 · ' + PHASES[phase] + ' · ' + [
      '气血降至 70% 时召唤火灵', '火灵助战，40% 时狂暴',
      '攻势提升 25%，15% 时蓄力自爆', '自爆将至，优先击杀或截脉！'
    ][phase];
  }
  const trial = TRIALS[battle.mode];
  if (!trial) return '';
  const info = {
    escort: '舟体 ' + battle.boat + '/2 · ' + turn + '/5 回合' + (turn % 2 ? '' : ' · 本轮守御或截脉'),
    spar: '第 ' + turn + '/8 回合 · 比拼剩余气血比例',
    race: '还剩 ' + (7 - turn) + ' 回合夺宝',
    formation: '阵眼剩余 ' + battle.targets.slice(1).filter(t => t.hp > 0).length + ' · 先破阵眼再攻傀儡',
    ordeal: '第 ' + turn + '/3 道劫雷 · 守御减半，截脉无效',
    ambush: '击败伏击首领即可突围'
  };
  return (battle.enemy.contest?'宗门大比':trial.name) + ' · ' + info[battle.mode];
}

// 结算与预览共享阶段下限，防止群攻、追击或持续伤害在一轮内跳过阶段。
export function trialDamage(battle, target, damage) {
  if (target !== battle.enemy) return damage;
  if (battle.mode === 'formation' && battle.targets.slice(1).some(t => t.hp > 0)) return 0;
  const gate = GATES[battle.boss?.phase];
  if (!gate) return damage;
  return Math.max(0, Math.min(damage, target.hp - Math.ceil(target.maxHp * gate)));
}

export function trialIntent(battle, actor) {
  if (actor !== battle.enemy) return null;
  if (battle.mode === 'escort' && battle.turn % 2 === 1) {
    return { type: 'boat', name: '凿舟一击' };
  }
  if (battle.boss?.phase === 3 && (battle.turn - battle.boss.entered) % 2 === 0) {
    return { type: 'burst', name: '焚身自爆' };
  }
  if (battle.boss?.phase === 2 && battle.turn === battle.boss.entered) {
    return { type: 'attack', name: '裂地烈焰', element: 'fire', power: 45 };
  }
  return null;
}

export function advanceTrial(battle, events) {
  const foe = battle.enemy;
  const boss = battle.boss;
  if (boss && boss.phase < GATES.length && foe.hp > 0 && foe.hp <= Math.ceil(foe.maxHp * GATES[boss.phase])) {
    boss.phase++;
    boss.entered = battle.turn;
    if (boss.phase === 1) {
      const spirit = minion(foe, '焚心火灵', 0.2);
      spirit.element = 'fire';
      battle.targets.push(spirit);
    } else if (boss.phase === 2) {
      foe.atk = Math.ceil(foe.atk * 1.25);
      foe.mAtk = Math.ceil((foe.mAtk || 0) * 1.25);
    }
    events.push({ kind: 'bad', reaction: PHASES[boss.phase], text: objective(battle) });
  }
  let outcome;
  if (battle.mode === 'escort' && battle.turn >= 5) outcome = ['player', '灵舟安然抵岸。'];
  if (battle.mode === 'ordeal' && battle.turn >= 3) outcome = ['player', '三道劫雷已过，心魔消散。'];
  if (battle.mode === 'race' && battle.turn >= 6) outcome = ['fled', '对手抢先夺宝离去。'];
  if (battle.mode === 'spar' && battle.turn >= 8) {
    const won = battle.playerHp / battle.playerMaxHp > foe.hp / foe.maxHp;
    outcome = [won ? 'player' : 'enemy', won ? '八招已过，你以余力取胜。' : '八招已过，你未能占得上风。'];
  }
  if (outcome) endTrial(battle, events, ...outcome);
}

export function endTrial(battle, events, winner, text) {
  battle.over = true;
  battle.winner = winner;
  battle.trialEnd = text;
  events.push({ kind: winner === 'player' ? 'good' : 'bad', text });
}

function opponent(state, battle) {
  const foe = battle.enemy;
  return (state.npcs || []).find(n => foe.npcId ? n.id === foe.npcId : n.name === foe.name);
}

export function victoryOptions(state, battle) {
  if (battle.settled || battle.selfDestructed || battle.testMode || battle.winner !== 'player' || battle.equalTurns ||
      (battle.mode && battle.mode !== 'dragon') || battle.enemy.dungeonNode) return [];
  const foe = battle.enemy;
  const npc = opponent(state, battle);
  const beast = !npc && !foe.npcName && (foe.lineage || /狼|虎|蛟|蛇|兽|蝠|猿|山魈|蛛|狐|鹰/.test(foe.name));
  const options = [
    ['normal', '收招离去', foe.wildId && foe.hp<=0 && !battle.mode ? ((state.player.husks?.length||0)>=8?'遗骸已满':'照常结算，收取遗骸') : '照常结算'],
    ['mercy', '留其性命', '舍弃灵石，声望 +2' + (npc ? '，好感 +8' : '')],
    [beast ? 'plunder' : 'levy', beast ? '夺取巢藏宝物' : '索取赔偿', '灵石 +50%，声望 −2' + (npc ? '，好感 −12' : '')]
  ];
  const beasts = state.beasts || [];
  if (beast &&
      (beasts.length < 40 || foe.beastId) && !beasts.some(b => b.name === foe.name && b.status==='bonded')) {
    options.push(['bond', '收为灵兽', state.player?.traits?.includes('natural_dao')?'道法自然 · 保留灵石，灵兽认主':'舍弃灵石与掉落，灵兽认主']);
  }
  if(state.player?.traits?.includes('demon_born') && beasts.length<40 && !beasts.some(b=>b.name===foe.name+'·魔仆')){
    options.push(['enslave','化为魔仆','舍弃灵石与掉落，令敌人随行助战']);
  }
  return options;
}

export function settleChoice(state, battle, choice) {
  const option = victoryOptions(state, battle).find(o => o[0] === choice);
  if (!option || choice === 'normal') return '';
  const name = battle.enemy.name;
  if(choice==='enslave'){
    upsertBeast(state,{name:name+'·魔仆',kind:'puppet',species:name,status:'bonded',location:state.location});
    return name+'化为魔仆，听候差遣。';
  }
  if (choice === 'bond') {
    const existing=(state.beasts||[]).find(b=>b.id===battle.enemy.beastId);
    upsertBeast(state, { id:existing?.id,name,kind:'spirit',species:existing?.species||battle.enemy.lineage?.species||name,rank:existing?.rank||realmTitle(battle.enemy),
      abilities:existing?.abilities?.length?existing.abilities:(battle.enemy.skills||[]).map(s=>s.name),
      status:'bonded',location:state.location });
    return name + '低首认主，成为你的灵兽。';
  }
  const spared = choice === 'mercy';
  state.player.reputation = (Number(state.player.reputation) || 0) + (spared ? 2 : -2);
  const npc = opponent(state, battle);
  if (npc) {
    npc.affinity = normalizeAffinity(npcAffinity(npc) + (spared ? 8 : -12));
    npc.relationship = relationForAffinity(npc.affinity, npc.relationship);
    limitBond(state.player,npc);
  }
  if (choice === 'plunder') return '你搜取了' + name + '巢中的灵石。';
  return spared ? '你放过了' + name + '，未取灵石。' : '你向' + name + '索取赔偿，双方结下嫌隙。';
}
