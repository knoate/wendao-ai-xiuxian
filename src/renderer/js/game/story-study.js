import {studyBan} from './legend.js';
import { getItemDef, REALMS, ROOT_ELEMENTS, rootElementKeysOf, SKILLS } from './stats.js';
import { createSkillDef, defaultSkillDefFromName, extractLearnedSkills, getSkillDef, inferElement, learnedInStory } from './skills.js';
import { inheritSkill, practiceOf } from './skill-practice.js';

export const STUDY_RULE = [
  '仅主角明确学成才给 skills 或 skillDefs。实际研习尚未入门或温习旧法写 study 数组，每项含 name，可附与 skillDefs 相同的技能设计。',
  '只有正文明示门槛，才附 minRealm（境界名）、root（单一灵根属性，如 fire）、prerequisite（已需掌握的前置术法名）。',
  '推演变异或融合需在新技能条目附 parents（正文点名的一至两门已习主动技，主法在前）。不得自己结算进度、熟练度或授予领域。'
].join('\n');

const effects = [
  [/解毒|净化/, 'cleanse'], [/疗伤|治愈|回春|恢复气血|回血/, 'heal'],
  [/护盾|护体|屏障|结界/, 'shield'], [/冰冻|冻结|冻住/, 'freeze'],
  [/眩晕|震晕|麻痹/, 'stun'], [/中毒|施毒|毒雾/, 'poison'],
  [/吸血|汲取气血/, 'drain'], [/破甲|碎甲/, 'sunder'], [/灼烧|点燃|焚烧/, 'burn']
];
const clean = s => typeof s === 'string' ? s.trim().slice(0,16) : '';
export function studySpec(raw) {
  const name = clean(raw?.name);
  if (!name || name.length < 2 || Object.hasOwn(Object.prototype,name)) return null;
  const realm = REALMS.findIndex(r=>r.name === raw.minRealm || r.name+'期' === raw.minRealm);
  const root = Object.hasOwn(ROOT_ELEMENTS,raw.root) ? raw.root : '';
  const parents = Array.isArray(raw.parents) ? raw.parents.slice(0,2).map(clean).filter(Boolean) : [];
  return {name, ...(realm > 0 ? {realm} : {}), ...(root ? {root} : {}),
    ...(clean(raw.prerequisite) ? {prerequisite:clean(raw.prerequisite)} : {}),
    ...(parents.length ? {parents} : {})};
}

// 保留明确的设计，缺省时从名称和描述补全机制，最终交给现有战斗技能校验器。
export function storySkill(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const text = clean(raw.name) + ' ' + String(raw.desc || '').slice(0,120);
  if (raw.passive || ['art','passive'].includes(raw.kind) || raw.category === 'art') return createSkillDef(raw);
  const inferred = effects.find(([pattern])=>pattern.test(text))?.[1];
  const mechanic = raw.mechanic || inferred || (raw.kind === 'support' || raw.effect?.preset === 'shield' ? 'shield' : 'direct');
  const element = raw.element || inferElement(/雷|霆|闪电/.test(text) ? '雷' : text);
  const target = raw.target || (/群攻|全体|所有敌|范围伤害|横扫众敌/.test(text) ? 'all' : 'single');
  return createSkillDef({...raw, mechanic, target, element});
}

export function studyBlock(state,row) {
  const p = state.player;
  const ban=studyBan(p,row.name,SKILLS[row.name]||row.def);
  if(ban) return ban;
  const needs = [];
  if (row.requiresManual) needs.push('在储物袋集齐残卷后合卷研习');
  if (p.traits?.includes('all_paths')) return needs.join('、');
  if (row.realm > p.realm) needs.push('境界需达' + REALMS[row.realm]?.name);
  if (row.root && !rootElementKeysOf(p).includes(row.root)) needs.push('需' + ROOT_ELEMENTS[row.root]?.name + '灵根');
  if (row.prerequisite && !p.skills.includes(row.prerequisite)) needs.push('先习「'+row.prerequisite+'」');
  if (row.parents?.length) {
    for (const name of row.parents) {
      if (!p.skills.includes(name) || !getSkillDef(state,name)?.active) needs.push('需掌握主动技「'+name+'」');
      else if (row.parents.length===1 && practiceOf(p,name).stage<2) needs.push('「'+name+'」需登堂入室');
    }
  }
  return needs.join('，');
}

export function studySummary(state) {
  return Object.values(state.player.skillStudy || {}).filter(row=>row && !state.player.skills.includes(row.name))
    .map(row=>({name:row.name,progress:row.progress,block:studyBlock(state,row),parents:row.parents || []}));
}

export function studyText(state) {
  return studySummary(state).slice(-12).map(r=>r.name+' '+r.progress+'%'+(r.block?'（'+r.block+'）':'')+
    (r.parents.length?'，源自'+r.parents.join('、'):'')).join('；') || '无';
}

function inferRequirements(row,relevant,state) {
  if (!row.realm) {
    const realm = REALMS.findIndex(r=>['需','须','达到','至少','踏入','方至','至少要'].some(word=>relevant.includes(word+r.name)));
    if (realm>0) row.realm=realm;
  }
  if (!row.root) {
    const root = Object.keys(ROOT_ELEMENTS).find(key=>['需','须','具备','身具','需要','要求'].some(word=>relevant.includes(word+ROOT_ELEMENTS[key].name+'灵根')));
    if (root) row.root=root;
  }
  const prior = relevant.match(/(?:须先|需先|必须先|要求先)(?:学会|习得|掌握|练成)[《「【]([^》」】]{2,16})[》」】]/);
  if (prior && prior[1]!==row.name && !row.prerequisite) row.prerequisite=prior[1];
  if (row.parents || !/融合|推演|变异|融会|合创/.test(relevant)) return;
  const sources = [...relevant.matchAll(/[《「【]([^》」】]{2,16})[》」】]/g)]
    .map(m=>m[1]).filter(name=>name!==row.name && state.player.skills.includes(name));
  const unique = [...new Set(sources)];
  if (unique.length === (/融合|融会|合创/.test(relevant) ? 2 : 1)) row.parents=unique;
}

function evidence(story,hero,name) {
  const lines = story.replace(/“[^”]*”/g,'').split(/[。！？；\n]/);
  return lines.find(line=>{
    const s = line.trim();
    if (!s.includes(name) || ![hero,'你','我','主角'].some(n=>n && s.startsWith(n))) return false;
    if (/未能|失败|毫无|一无所获|并未|没能|不曾|未曾|无法|打算|准备|计划|旁观|目睹|看着|看见|看到|听说|听闻|注视|指点|教导|教会|教习|指导|传授|替人|演示|督促|让他|让她|想要|试图|如果|若是|尝试未果/.test(s)) return false;
    const i = s.indexOf(name);
    const before = s.slice(0,i);
    if (/看|观摩|命令|吩咐|要求|督导|说[：:]|问[：:]|请求|他在|她在/.test(before)) return false;
    if (/[,，]/.test(before) && !/^(你|我|主角)/.test(before.split(/[,，]/).at(-1))) {
      if (!/^(继续|反复|开始|随后|终于|再次|专心|认真|静心|闭关|研习|研读|修炼|参悟|苦练|练习|温习|演练)/.test(before.split(/[,，]/).at(-1))) return false;
    }
    return /(?:研习|研读|参悟|修炼|演练|练习|温习|苦练|推演|融合|钻研|反复施展|修习)(?:了|着|起|这门|一门|起了|其中的)?[《「【]?$/.test(before) ||
      /(?:将|把|对)[《「【]?$/.test(before) && /参悟|演练|修炼|苦练|有所领会|略有心得|反复练习/.test(s.slice(i));
  }) || '';
}

function storyCandidate(name,description) {
  const base = defaultSkillDefFromName(name);
  if (!base?.active && !effects.some(([pattern])=>pattern.test(name))) return base;
  return storySkill({name,desc:description || '剧情中参悟所得。'});
}

// 事件记忆必须明示主角本人已学成，不把旁人的经历、计划或物品当成技能。
export function eventSkills(text,hero){
  const names=[];
  for(const sentence of String(text||'').split(/[。！？；，,\n]/)){
    const line=sentence.trim();
    const actor=[hero,'主角','你','我'].find(a=>a && line.startsWith(a));
    if(!actor || /未能|未曾|尚未|并未|无法|未入门|失败|还差|仍差|只差|准备|打算|计划|尝试|如果|有望|即将|差点|看见|旁观|目睹|见证|听说|指点|传授给|教会|他人|弟子|师父|说道|声称|[：:]/.test(line)) continue;
    const body=line.slice(actor.length);
    const learned=body.match(/^(?:在[^，。；]{1,16}?(?:内|中|里|后|时)|于[^，。；]{1,12}?(?:内|中|后)|经过.{1,14}?后)?(?:已然|已经|已|初步|终于|成功|正式|顺利|独自|初次|首次|彻底|初窥){0,4}(?:参悟并入门|参悟并掌握|参悟成功|学会|习得|领悟|掌握|悟得|修成|练成|入门|学成|悟出|创出|自创)(?:了|出|并入门)?(?:这门|一门|一招|新|杀伐|攻击|辅助|防御|雷系|雷属性|主动|被动|术法|技能|功法|法术|秘术|神通|剑招){0,5}\s*[「《【“]([\u3400-\u9fff·]{2,16})[」》】”](?!的|秘籍|玉简|残卷)/);
    if(learned) names.push(learned[1]);
  }
  return names;
}

function contradicts(story,name,hero){
  const mentions=story.split(/[。！？；\n]/).filter(line=>line.includes(name));
  return mentions.length>0 && mentions.some(raw=>{
    const line=raw.trim();
    if(/尚未|未能|未曾|没能|未入门|未掌握|未学成|未练成|还没|没有学会|毫无进展|并未|并非|失败|未学会|还差|仍差|无法|若能|打算|准备|计划|试图|目睹|旁观|看到|看见|听说|观摩|买下|购得|秘籍|玉简|仅得|传授给|指点他|[：:]「/.test(line)) return true;
    const own=[hero,'你','我','主角'].some(a=>a && line.includes(a));
    return !own && /学会|习得|领悟|掌握|入门|练成|施展|使出|修成/.test(line);
  });
}

// 只生成待写入的变化，重试或审计不能在同一回合重复修习。
export function reconcileSkills(delta,state,story,{completedOnly=false}={}) {
  const declared=new Set(delta.skills||[]);
  const memories=(delta.memoryAdd||[]).filter(m=>m.kind==='event');
  const fromEvents=new Set(memories.flatMap(m=>eventSkills(m.text,state.name)));
  const confirmed=[...new Set([...extractLearnedSkills(story,state.name),...eventSkills(story,state.name)])];
  if(completedOnly && !confirmed.length) return;
  const p = state.player;
  const pending = p.skillStudy || {};
  const specs = new Map((delta.study || []).map(s=>[s.name,s]));
  const defs = new Map((delta.skillDefs || []).map(d=>[d.name,d]));
  const names = new Set([...(delta.skills || []),...defs.keys(),...specs.keys(),...confirmed,...fromEvents]);
  for (const m of story.matchAll(/[《「【]([^《》「」【】\n]{2,16})[》」】]/g)) {
    if (/(术|诀|法|功|步|神通|经|典|掌|剑|印)$/.test(m[1])) names.add(m[1]);
  }
  for (const name of [...Object.keys(pending),...p.skills]) if (story.includes(name)) names.add(name);
  delete delta.skills;
  delete delta.skillDefs;
  delete delta.study;
  for (const name of names) {
    if (completedOnly && (!confirmed.includes(name) || p.skills.includes(name))) continue;
    if (!studySpec({name})) continue;
    const line = evidence(story,state.name,name);
    if (p.skills.includes(name)) {
      if (!line || !getSkillDef(state,name)?.active || p.skillPractice?.[name]?.storyTurn===state.turn) continue;
      const gain = /闭关|苦练|反复|数日|整夜/.test(line) ? 2 : 1;
      (delta.storyPractice ||= []).push({name,gain});
      continue;
    }
    const corroborated=fromEvents.has(name) || (declared.has(name) && defs.has(name));
    const success = confirmed.includes(name) || learnedInStory(story,name,state.name) ||
      (corroborated && !contradicts(story,name,state.name));
    if (!success && !line) continue;
    const old = pending[name];
    if (old?.turn===state.turn && !success) continue;
    const {candidate,...spec} = specs.get(name) || {};
    const row = {...spec,...old,name,turn:state.turn};
    const fragment = (state.inventory || []).some(i=>{
      const d = getItemDef(state,i.id);
      return d?.volume && d.skill.name===name;
    });
    if (fragment || story.split(/[。！？；\n]/).some(s=>s.includes(name) && /残卷|上卷|下卷/.test(s))) row.requiresManual=true;
    const relevant = [story,...memories.map(m=>m.text)].join('。').split(/[。！？；\n]/).filter(s=>s.includes(name)).join(' ');
    inferRequirements(row,relevant,state);
    if (!old?.parents && /融合|融会|合创/.test(relevant) && row.parents?.length !== 2) continue;
    if (!row.parents && /推演|变异/.test(relevant) && success) continue;
    if (!old?.parents && row.parents && (!/推演|融合|变异|融会|合创/.test(relevant) ||
        row.parents.some(parent=>!story.includes(parent) || parent===name))) continue;
    if (!old?.realm && row.realm && !story.includes(REALMS[row.realm].name)) delete row.realm;
    if (!old?.root && row.root && !story.includes(ROOT_ELEMENTS[row.root].name+'灵根')) delete row.root;
    if (!old?.prerequisite && row.prerequisite && !story.includes(row.prerequisite)) delete row.prerequisite;
    const def = defs.get(name) || candidate || old?.def || state.customSkills?.[name] || (row.parents ? storySkill({name}) : storyCandidate(name));
    if (row.parents && (!def?.active || SKILLS[name] || new Set(row.parents).size !== row.parents.length)) continue;
    if (!def && !SKILLS[name]) continue;
    if (def) row.def = def;
    const block = studyBlock(state,row);
    const gain = /闭关|苦练|反复|数日|整夜/.test(line) ? 40 : 25;
    const bonus = !success && !block && !delta.insightUsed && (old?.progress || 0)+gain<100 ? p.insightBonus || 0 : 0;
    if (bonus) delta.insightUsed = bonus;
    const progress = success ? 100 : (old?.progress || 0) + gain + bonus;
    const incomplete = !success && /尚未|未入门|未掌握|未学成|仍差|还差|未竟/.test(line);
    if (!block && progress>=100 && !incomplete) {
      if (SKILLS[name]) (delta.skills ||= []).push(name);
      else {
        const final = row.parents ? def?.active && inheritSkill(state,def,row.parents) : def;
        if (!final) continue;
        (delta.skillDefs ||= []).push(final);
      }
    } else {
      row.progress = Math.min(99,progress);
      (delta.studyUpdates ||= []).push(row);
    }
  }
}

export function applyStudy(state,delta,changes) {
  const p = state.player;
  if (delta.insightUsed && p.insightBonus) {
    changes.push('悟道药力化开 · 参悟 +'+delta.insightUsed);
    delete p.insightBonus;
  }
  for (const row of delta.studyUpdates || []) {
    if (p.skills.includes(row.name) || p.skillStudy?.[row.name]?.turn === state.turn) continue;
    p.skillStudy = {...p.skillStudy,[row.name]:row};
    const block = studyBlock(state,row);
    changes.push('参悟「'+row.name+'」'+row.progress+'%'+(block?' · '+block:''));
  }
  for (const {name,gain} of delta.storyPractice || []) {
    if (!p.skills.includes(name) || p.skillPractice?.[name]?.storyTurn===state.turn) continue;
    const before = practiceOf(p,name);
    if (before.uses>=30) continue;
    const uses = Math.min(30,before.uses+gain);
    const memory = before.memory || (uses>=6 ? '于'+(state.location || '静室')+'潜修「'+name+'」，悟得变化之机。' : '');
    p.skillPractice = {...p.skillPractice,[name]:{...p.skillPractice?.[name],uses,memory,storyTurn:state.turn}};
    const after = practiceOf(p,name);
    changes.push('「'+name+'」熟练 +'+(uses-before.uses)+(after.stage>before.stage?' · '+after.title:'')+
      (before.stage<2 && after.stage>=2?' · 可在悟法阁推演变异':''));
  }
}
