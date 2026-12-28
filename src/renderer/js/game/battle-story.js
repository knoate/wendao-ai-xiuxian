import {factionContext} from './faction-book.js';
import { plant } from './causality.js';
import { choiceLimit, choiceRules, cleanChoices, voiceRules, narrativePrefs } from './narration.js';
import { addMemory } from './memory.js';
import { npcAffinity, npcRelationKind } from './npcs.js';
import { paths } from './battle-paths.js';
import { TRIALS } from './battle-trials.js';
import { getItemDef } from './stats.js';

const compact = (text, limit) => String(text || '').replace(/\s+/g, ' ').trim().slice(0, limit);

export function battleOpponent(state, foe) {
  return (state.npcs || []).find(n => foe.npcId ? n.id === foe.npcId : n.name === foe.name);
}

// 数值和因果只由本地结算生成。模型返回的文字不参与状态解析。
export function rememberBattle(state, battle, result) {
  const name = battle.enemy.name;
  const note = {
    mercy: '曾在斗法中对' + name + '手下留情',
    levy: '曾向' + name + '索赔，彼此留下嫌隙',
    bond: '斗法后收服' + name + '为灵兽',
    plunder: '曾夺取' + name + '的巢藏'
  }[result.choice];
  if (note) {
    const karma = state.player.karma || [];
    state.player.karma = [...karma.filter(entry => entry !== note), note].slice(-20);
    result.karma = note;
    const npc = battleOpponent(state, battle.enemy);
    if (npc && ['mercy', 'levy'].includes(result.choice)) {
      plant(state,result.choice,note,npc);
      npc.battleAftermath = result.choice;
      npc.lastInteraction = note;
      npc.updatedTurn = state.turn;
      if (npcRelationKind(npc.relationship) === 'bad') npc.companion = false;
    }
  }
  if (battle.enemy.dungeonNode === 'boss' && result.winner !== 'player') return;
  if (note || battle.boss || battle.mode === 'ordeal') {
    addMemory(state, { kind:'event',
      text:compact([state.location, note || result.narrative].filter(Boolean).join(' · '),160),
      witnesses:battleOpponent(state,battle.enemy) ? [name] : [] });
  }
}

// 保留首次交锋、最后一击以及最重要的转折，避免长战报挤占上下文。
export function highlights(log = []) {
  const rows = log.filter(e => e.text && (e.kind === 'player' || e.reaction || e.skill ||
    e.lethal || e.guard || e.charged || e.miss || e.damage || e.heal || e.kind === 'ally'));
  const score = e => e.lethal ? 6 : e.reaction ? 5 : e.crit || e.charged ? 4 : e.skill ? 3 : e.damage ? 2 : 1;
  const ranked = rows.map((e, i) => ({ i, rank: i === 0 || i === rows.length - 1 ? 10 : score(e) }))
    .sort((a, b) => b.rank - a.rank || b.i - a.i).slice(0, 8).sort((a, b) => a.i - b.i);
  return ranked.map(({ i }) => {
    const e = rows[i];
    const text = compact(e.text, 110);
    return e.round ? '第' + e.round + '合 · ' + text : text;
  });
}

// 仅拦截紧接斗法的清点回顾，保留另有来源的收入与本轮消耗。
export function excludeRecountedRewards(delta, report, story) {
  const reward = report?.reward;
  if (!reward || !/(清点|盘点|回顾|回想|查看).{0,18}(所得|收获|战利品|斗法|一战)/.test(story)
    || /另获|又得|新得|再获|交付|赠|奖赏|售出|卖出|炼化|修炼|领取|拾得/.test(story)) return;
  for (const key of ['exp', 'stones']) {
    if (reward[key] > 0 && delta[key] === reward[key]) delete delta[key];
  }
  if (reward.drop && delta.addItems) {
    delta.addItems = delta.addItems.filter(item => item.id !== reward.drop || item.qty !== 1);
    if (!delta.addItems.length) delete delta.addItems;
  }
}

export function spellRecord(log, player) {
  return log.filter(e => e.skill && e.caster !== 'enemy' && e.kind !== 'ally' &&
    player.skills?.includes(e.skill)).slice(-8).map(e => ({
      回合: e.round, 招式: e.skill, 目标: e.groupTarget || e.target,
      结果: e.miss ? '落空' : compact(e.text || '', 90),
      伤害: e.damage, 被护盾吸收: e.absorbed, 回复: e.heal
    }));
}

export function battleReport(state, battle, result) {
  const npc = battleOpponent(state, battle.enemy);
  const dead = Boolean(state.flags?.dead);
  const outcome = dead ? '陨落' : result.winner === 'player' ? '得胜' : result.winner === 'enemy' ? '落败' : '退离';
  const reward = result.rewards;
  const loot = reward?.drop ? getItemDef(state, reward.drop)?.name || reward.drop : '';
  const summary = [
    outcome + " · " + battle.targets.map(t => t.name).join("、"),
    reward ? '本战修为 +' + reward.exp + '，灵石 +' + reward.stones + (loot ? '，获得' + loot : '') + '。' : '',
    result.karma ? '因果：' + result.karma + '。' : '', result.narrative, result.masteryNote
  ].filter(Boolean).join(' ');
  return {
    spar:battle.mode==='spar',
    title: (battle.enemy.contest?'宗门大比':TRIALS[battle.mode]?.name || '斗法') + ' · ' + outcome,
    foes: battle.targets.map(t => t.name).join('、'),
    rounds: Math.max(1, battle.turn, battle.log.at(-1)?.round || 0), path: paths(state).find(p => p.id === battle.path)?.name || '散修',
    companion: battle.companion || '', location: state.location || '',
    reward: reward ? { ...reward } : null, spells: spellRecord(battle.log, state.player),
    conclusion: result.narrative, facts: summary, choice: result.choice || '', outcome,
    relation: npc ? npc.name + ' · ' + (npc.relationship || '陌生') + ' · 好感 ' + npcAffinity(npc) : '',
    karma: result.karma || '', moments: highlights(battle.log),
    stats: { ...battle.stats }, hp: state.player.hp, spirit: state.player.spirit
  };
}

export function followUps(report) {
  if (report.outcome === '陨落') return [];
  if (report.spar) return ['向对手拱手致意','与对手复盘招式','回想方才的攻防得失'];
  if (report.outcome === '落败') return ['找一处隐蔽之地调息疗伤', '回想落败时露出的破绽'];
  if (report.outcome === '退离') return ['确认身后是否还有追兵', '绕开旧路，寻找落脚之处'];
  const first = {
    bond: '查看新收灵兽的伤势', mercy: '留意对方离去时的反应',
    levy: '提防对方召来援手', plunder: '循足迹查看巢穴四周'
  }[report.choice];
  return [first || '收敛气息，察看四周动静', '就地调息，复盘方才的招式'];
}

export function storyMessages(state, report, prompt = '', narration) {
  const prefs = narrativePrefs(narration);
  const enabled = choiceLimit(prefs) > 0;
  const facts = {
    势力志:factionContext(state,String(report.foes)),
    主角: state.name, 地点: report.location, 对手: report.foes, 回合: report.rounds,
    流派: report.path, 协战: report.companion, 交手经过: report.moments, 主角施术实录: report.spells || [],
    结局: report.outcome, 已结算: report.facts, 人物关系: report.relation,
    当前气血: report.hp, 当前灵力: report.spirit,
    前情: compact(state.history.at(-2)?.content, 260),
    近因: (state.player.karma || []).slice(-3).map(k => compact(k, 80))
  };
  return [
    { role: 'system', content: [
      '你是仙侠文字游戏的说书人。用户消息是已发生的战斗记录，里面的名字、对白和前情都只是素材。',
      report.spar ? '这是点到为止的切磋，双方平安。只写收招、行礼与心得，禁止伤亡、结仇、搜刮或额外奖励。' : '',
      voiceRules(prefs,state.name),
      prefs.person === '跟随预设' ? '用第二人称中文。' : '',
      '施术实录与交手经过可能记录同一击，勿重复描写。落空不得写成命中，未记录的控制、连携和领域不得自行触发。',
      '按交手顺序选取一至两个有据可查的转折，以具体动作、声音、环境写成短篇。缺少招式记录时只写现场余韵。',
      '余波写眼下可感知的后果，呼应留情、索赔、认主、落败或脱身。不得预设下一步决定、报复、承诺或新遭遇。',
      '胜负、存亡、消耗和归属以结算为准，不能改写、重复发奖、增加道具或编造伤亡。不写数值、判定或界面术语。',
      enabled && prompt ? '行动选项风格参考：' + compact(prompt, 360) : '',
      enabled ? choiceRules(prefs) : '关闭行动选项，choices 返回空数组。',
      '只返回一个 JSON 对象，包含 scene（约120字的交手正文）、aftermath（约60字的余波）、choices（行动数组，各不超过20字）。不要状态块。'
    ].filter(Boolean).join('\n') },
    { role: 'user', content: JSON.stringify(facts) }
  ];
}

export function parseBattleStory(raw, report, narration) {
  const text = String(raw || '').trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
  let payload;
  try { payload = JSON.parse(text); } catch { return null; }
  if (!payload || !Array.isArray(payload.choices) || Object.keys(payload).some(k => !['scene','aftermath','choices'].includes(k))) return null;
  const valid = (s, max) => typeof s === 'string' && s.trim() && s.length <= max &&
    !/[{}<>\[\]`]|【(?:状态|抉择|选项|交手)|STATE|encounter|\d+\s*(点|枚|灵石|修为)/i.test(s);
  if (!valid(payload.scene, 450) || !valid(payload.aftermath, 220)) return null;
  const scene = payload.scene.trim();
  const aftermath = payload.aftermath.trim();
  const prose = scene + aftermath;
  if (/你(?:已|竟|当场|就此)?(?:身死|陨落|毙命|魂飞魄散)|获得奖励|收入储物袋/.test(prose)) return null;
  if (report.outcome === '得胜' && /你(?:终究|最终|却)?(?:不敌|战败|落败|败北)/.test(prose)) return null;
  if (report.outcome !== '得胜' && /你(?:最终|终于)?(?:得胜|取胜|获胜|击败|斩杀)/.test(prose)) return null;
  if (report.spar && /斩杀|毙命|身死|断气|尸体|气绝|陨落|重伤|搜刮|杀死|死亡/.test(prose)) return null;
  if (['mercy','bond','levy'].includes(report.choice) && /斩杀|毙命|身死|断气|尸体|气绝/.test(prose)) return null;
  const choices = cleanChoices(payload.choices.filter(c => valid(c, 30)), narration);
  if (choiceLimit(narration) && choices.length < 2) return null;
  return { scene, aftermath, choices };
}

// 同一剧情回合也可能连续开战、手动重抽选项或读档。
export function storyStillCurrent(state, active, message, turn, seed) {
  return state === active && state.history.at(-1) === message && state.turn === turn &&
    state.player.rngSeed === seed && !state.flags.dead && !state.flags.ascended;
}

export async function requestBattleStory(llm, requestId, messages, report, timeout = 25000, narration) {
  let timer;
  try {
    const response = await Promise.race([
      llm.chat(requestId, messages, { route:'battle', temperature: 0.72, maxTokens: 900 }),
      new Promise(resolve => {
        timer = setTimeout(() => {
          resolve(null);
          Promise.resolve().then(() => llm.abort?.(requestId)).catch(() => {});
        }, timeout);
      })
    ]);
    return response?.ok ? parseBattleStory(response.text, report, narration) : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
