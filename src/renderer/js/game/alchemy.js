import { ITEMS, getItemDef } from './stats.js';
import { applyCodexDelta } from './codex.js';
import { alchemyBonusChance } from './proficiency.js';

export const grades = {
  low: ['下品', .7, 12], common: ['凡品', 1, 6], superior: ['上品', 1.3, 3],
  exquisite: ['极品', 1.6, 0], veins: ['丹纹', 2, 0], cloud: ['丹云', 2.5, 0]
};
export const effects = { heal: '恢复气血', spirit: '恢复灵力', breakthrough: '突破加成', detox: '消解丹毒' };
export const methods = {
  main: ['投药','凝露草','一阶妖丹'],
  refine: ['提纯','常炼','精炼 +5 灵石'],
  fire: ['控火','文火','武火','灵火 +8 灵石'],
  finish: ['凝丹','稳固','冲品']
};
export const detoxRecipe = { id:'craft_detox', kind:'alchemy', name:'清毒丹', desc:'消解 30 点丹毒，不累积耐药。',
  stones:12, inputs:[{id:'spirit_herb',qty:3}], fixed:{id:'clean_pill',qty:1} };

export function formula(state, raw) {
  const type = Object.hasOwn(effects,raw.type) ? raw.type : 'heal';
  const core = raw.main === 'beast_core';
  const name = String(raw.name || '').trim().slice(0,10);
  const value = ({heal:55,spirit:50,breakthrough:19,detox:38})[type] + (core ? (type==='breakthrough'?1:8) : 0);
  const inputs = [{id:'spirit_herb',qty:core?1:3},{id:'beast_core',qty:core?2:1}];
  return { id:'craft_' + raw.id, kind:'alchemy', name, type, value,
    desc: effects[type] + ' ' + value + (type==='breakthrough'?'%':'') + '。' + String(raw.lore||'').slice(0,60),
    stones:type==='breakthrough'?75:18, inputs, fixed:{id:raw.id,qty:1} };
}
export function formulas(state) {
  return (state.player.danFang || []).map(raw => formula(state,raw));
}
export function registerFormula(state, raw) {
  const list = state.player.danFang ??= [];
  let index = list.length + 1;
  while (state.customItems['own_pill_'+index] || list.some(r=>r.id==='own_pill_'+index)) index++;
  const draft = {...raw,id:'own_pill_'+index};
  const recipe = formula(state,draft);
  if (list.length >= 24) return {ok:false,message:'自创丹方已满 24 卷。'};
  if (!/^[\p{L}\p{N}·]{2,10}$/u.test(recipe.name)) return {ok:false,message:'丹名需 2 至 10 个字。'};
  if ([...Object.values(ITEMS),...Object.values(state.customItems),...formulas(state)].some(d=>d.name===recipe.name))
    return {ok:false,message:'此名已用，请另取丹名。'};
  list.push({id:draft.id,name:recipe.name,type:recipe.type,main:draft.main,lore:String(draft.lore||'').slice(0,60)});
  applyCodexDelta(state,[{kind:'formula',name:recipe.name,effect:recipe.desc,source:'自创丹方',
    materials:recipe.inputs.map(i=>({name:getItemDef(state,i.id).name,qty:i.qty}))}]);
  return {ok:true,message:'已收入丹房与万物谱 · '+recipe.name};
}

export function furnace(state, recipe, manual) {
  const chance = alchemyBonusChance(state);
  const odds = {low:0,common:1-chance,superior:chance*.8,exquisite:chance*.2,veins:0,cloud:0};
  if (!manual) return {recipe,odds};
  const {main,refine,fire,finish} = manual;
  const hot = fire===1, spirit = fire===2, risk = finish===1;
  const extra = (refine?5:0)+(spirit?8:0);
  const inputs = recipe.inputs.map(i=>({...i}));
  const catalyst = main===1 ? 'beast_core' : 'spirit_herb';
  const existing = inputs.find(i=>i.id===catalyst);
  if (existing) existing.qty++;
  else inputs.push({id:catalyst,qty:1});
  const power = Math.min(.85,chance+.08+(refine ? 0.1:0)+(spirit ? 0.15:hot ? 0.1:0)+(risk ? 0.13:0)+(main===1 ? 0.06:0));
  const low = Math.max(0,(hot ? 0.12:0)+(risk ? 0.16:0)-(refine ? 0.05:0)-(main===1?0:.04));
  const high = Math.min(power,1-low);
  const cloud = risk && spirit ? high*.04 : 0;
  const veins = risk ? high*.12 : 0;
  return {recipe:{...recipe,inputs,stones:recipe.stones+extra},
    odds:{low,common:Math.max(0,1-low-high),superior:high*.68,exquisite:high*.32-veins-cloud,veins,cloud}};
}

export function rollGrade(odds,roll) {
  for (const grade of ['cloud','veins','exquisite','superior','low']) {
    roll -= odds[grade] || 0;
    if (roll < 0) return grade;
  }
  return 'common';
}

export function pillDef(recipe,grade) {
  const base = recipe.fixed.id;
  const [label,mult,tox] = grades[grade];
  const type = recipe.type || ITEMS[base].type;
  const value = Math.round((recipe.value || ITEMS[base].effect?.[type] || ITEMS[base].value)*mult + 1e-9);
  const id = grade==='common' ? base : base+'_'+grade;
  const name = (grade==='common'?'':label+'·') + recipe.name;
  const toxicity = type==='detox'?0:tox;
  return {id,name,kind:'consumable',type,quality:grade,formulaId:base,toxicity,
    effect:{[type]:value},value:1,desc:effects[type]+' '+value+(type==='breakthrough'?'%':'')+' · 丹毒 +'+toxicity};
}
