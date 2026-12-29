import { present, sceneLocation } from './npc-scene.js';
import {biographyText} from './biography.js';
import { lifeContext } from './npc-destiny.js';
import { uid } from '../util/id.js';

export const MEMORY_KINDS = ['event','promise','clue'];
export const MEMORY_SECTIONS = [
  {key:'events',kind:'event',label:'大事'},
  {key:'promises',kind:'promise',label:'未了承诺'},
  {key:'clues',kind:'clue',label:'未解伏笔'}
];
const limits = {events:30,promises:80,clues:80,archive:180};
export const PIN_LIMIT = 6;
const fingerprint = text => String(text || '').replace(/\s+/g,'').toLowerCase();

export const MEMORY_RULES = [
  '【长期记忆协议】只记录正文明确发生且值得保留的事实，每轮至多三条。不要把设想、选项或猜测当作事实。',
  '"memoryAdd":[{"kind":"event|promise|clue","text":"简短事实","witnesses":["实际知情的人名"]}]',
  'event 记大事，promise 记明确承诺，clue 记待查疑点。witnesses 仅列正文明确亲历或获告该事实的人，主角独知或证据不足用空数组。被提及、同地或同行不等于知情。不同人所知不同时分条写。',
  '"memoryResolve":["待办原编号"]。只在本轮确实履约或查明真相时填写，同时以 event 记录具体结果及知情人；提及、接近、猜测均不得结清。',
  '人物字段 npcs 可另给 voice（稳定的说话方式）、habit（动作习惯）、mood（当前情绪），仅在正文有依据时更新。'
].join('\n');

export function witnessList(value) {
  if (!Array.isArray(value)) return [];
  return [...new Set(value.filter(n=>typeof n === 'string').map(n=>n.trim())
    .filter(n=>n && n.length <= 40 && !/[\n<>【】]/.test(n)))].slice(0,6);
}

function normalizeRecord(entry,kind) {
  if (typeof entry === 'string') entry = {text:entry};
  if (typeof entry?.text !== 'string' || !entry.text.trim()) return null;
  const item = {
    id:typeof entry.id === 'string' && /^[\w-]{1,60}$/.test(entry.id) ? entry.id : uid('mem'),
    kind, text:entry.text.trim().slice(0,160),
    turn:Math.max(0,Math.round(Number(entry.turn)||0)),
    at:typeof entry.at === 'string' ? entry.at : '',
    location:typeof entry.location === 'string' ? entry.location.slice(0,60) : '',
    witnesses:witnessList(entry.witnesses)
  };
  if (entry.pinned === true) item.pinned = true;
  if (Number.isInteger(entry.closedTurn) && entry.closedTurn >= 0) item.closedTurn = entry.closedTurn;
  return item;
}

function trim(memory,key) {
  const list = memory[key];
  while (list.length > limits[key]) {
    const i = list.findIndex(m=>!m.pinned);
    const [old] = list.splice(Math.max(0,i),1);
    if (key !== 'archive') memory.archive.push(old);
  }
  if (key !== 'archive') trim(memory,'archive');
}

export function normalizeMemory(state) {
  if (!state || typeof state !== 'object') return;
  const source = state.memory || {};
  let pins = 0;
  const ids = new Set();
  const next = {};
  for (const {key,kind} of [...MEMORY_SECTIONS,{key:'archive'}]) {
    next[key] = [];
    for (const row of Array.isArray(source[key]) ? source[key] : []) {
      const item = normalizeRecord(row,kind || (MEMORY_KINDS.includes(row?.kind) ? row.kind : 'event'));
      if (!item) continue;
      if (ids.has(item.id)) item.id = uid('mem');
      ids.add(item.id);
      if (item.pinned && ++pins > PIN_LIMIT) delete item.pinned;
      if (kind) delete item.closedTurn;
      next[key].push(item);
    }
  }
  for (const key of Object.keys(limits)) trim(next,key);
  state.memory = next;
}

function ensureMemory(state) {
  if (Object.keys(limits).some(key=>!Array.isArray(state?.memory?.[key]))) normalizeMemory(state);
}

// 身世以原始命卷为唯一来源，旧档无需迁移，不参与事件淘汰、铭记限额或技能补录。
export function originMemory(state){
  const b=state?.biography;
  return b?.source==='ai' && b.prose?.trim() ? biographyText(state) : '';
}

export function memoryCount(state) {
  ensureMemory(state);
  return MEMORY_SECTIONS.reduce((n,s)=>n + state.memory[s.key].length,originMemory(state)?1:0);
}

export function allMemories(state) {
  return Object.keys(limits).flatMap(key=>state?.memory?.[key] || []);
}

export function toggleMemoryPin(state,key,id) {
  if (!Object.hasOwn(limits,key)) return false;
  const item = state.memory?.[key]?.find(row=>row.id === id);
  if (!item) return false;
  if (item.pinned) delete item.pinned;
  else {
    if (allMemories(state).filter(m=>m.pinned).length >= PIN_LIMIT) return false;
    item.pinned = true;
  }
  return true;
}

export function addMemory(state,entry) {
  if (!state || !MEMORY_KINDS.includes(entry?.kind)) return null;
  const record = normalizeRecord({text:entry.text,turn:state.turn,at:new Date().toISOString(),
    location:state.location,witnesses:entry.witnesses},entry.kind);
  if (!record) return null;
  ensureMemory(state);
  const key = MEMORY_SECTIONS.find(s=>s.kind === record.kind).key;
  const match = allMemories(state).find(m=>m.kind === record.kind && m.closedTurn == null &&
    fingerprint(m.text) === fingerprint(record.text));
  if (match) {
    match.witnesses = witnessList([...(match.witnesses || []),...record.witnesses]);
    return null;
  }
  state.memory[key].push(record);
  trim(state.memory,key);
  return record;
}

// 新协议按编号精确结清。兼容旧模型时，关键词必须唯一，不模糊批量删除。
export function resolveMemory(state,keyword) {
  const needle = fingerprint(keyword);
  if (!state || !needle) return [];
  ensureMemory(state);
  const open = allMemories(state).filter(m=>m.kind !== 'event' && m.closedTurn == null);
  let item = open.find(m=>m.id === keyword);
  if (!item && !needle.startsWith('mem_') && needle.length >= 2) {
    const matches = open.filter(m=>fingerprint(m.text).includes(needle));
    if (matches.length === 1) item = matches[0];
  }
  if (!item) return [];
  for (const key of ['clues','promises','archive']) {
    const list = state.memory[key];
    const index = list.indexOf(item);
    if (index >= 0) list.splice(index,1);
  }
  item.closedTurn = Math.max(0,Math.round(Number(state.turn)||0));
  state.memory.archive.push(item);
  trim(state.memory,'archive');
  return [item.text];
}

export function forgetMemory(state,key,id) {
  if (!Object.hasOwn(limits,key)) return '';
  const list = state?.memory?.[key];
  if (!Array.isArray(list) || !id) return '';
  const i = list.findIndex(m=>m.id === id);
  return i < 0 ? '' : list.splice(i,1)[0].text;
}

// 本地按本轮行动、人物、地点和最近两段剧情排序；不修改存档，不引入额外模型请求。
function terms(text) {
  const out = new Set();
  for (const word of String(text || '').match(/[\p{L}\d]{2,}/gu) || []) {
    for (let i=1;i<word.length;i++) out.add(word.slice(i-1,i+1));
  }
  return out;
}
export function recallMemories(state,input='',recent='') {
  input = String(input || '');
  const action = terms(input);
  const backdrop = terms(recent.slice(-900));
  const people = (state.npcs || []).filter(n=>n.name && input.includes(n.name)).map(n=>n.name);
  const overlap = (words,query)=>words.filter(w=>query.has(w)).length;
  return allMemories(state).map(item=>{
    const words = [...terms(item.text)];
    const direct = people.some(n=>item.text.includes(n) || item.witnesses?.includes(n));
    const location = state.location && (item.location === state.location || item.text.includes(state.location));
    const relevance = (direct ? 16 : 0) + Math.min(16,overlap(words,action)*4) +
      Math.min(5,overlap(words,backdrop)) + (location ? 2 : 0);
    return {item,relevance,score:relevance + (item.pinned ? 100 : 0)};
  }).reverse().sort((a,b)=>b.score-a.score || b.item.turn-a.item.turn);
}

export function memoryText(state,{events=10,promises=8,clues=8,input='',recent='',pendingOnly=false}={}) {
  const origin=pendingOnly?'':originMemory(state);
  if (!state?.memory && !origin) return '';
  const ranks = recallMemories(state,input,recent);
  // 留出空间给当下相关的承诺，避免大量近事把旧约挤掉。
  const priority=({item,relevance})=>item.pinned?3:item.closedTurn==null && item.kind!=='event' && relevance>=4?2:relevance>=4?1:0;
  ranks.sort((a,b)=>priority(b)-priority(a));
  const lines = [];
  if(origin){
    const direct=/身世|家门|故人|童年|幼时|旧事|来历|往事|小时候/.test(input) ||
      [...terms(input)].some(word=>origin.includes(word));
    lines.push('【今生身世 · 永久记忆】'+(direct?'本轮涉及旧事，优先核对下列原文。':'仅在相关时自然呼应。')+
      '这是开局前的经历，后续变化以当前状态及已发生的剧情为准。不得重演、重复发奖或假定旁人知道全部往事。\n'+origin);
  }
  const selected = new Set();
  const format = item=>{
    const open = item.kind !== 'event' && item.closedTurn == null;
    const names = (item.witnesses || []).map(n=>n.slice(0,16));
    const audience = names.length ? '知情：'+names.join('、') : '未确认他人知情';
    return item.text + '（' + [item.pinned ? '铭记' : '',open ? item.id : '',
      item.closedTurn != null ? '已了结，不再推进' : '',audience].filter(Boolean).join('，') + '）';
  };
  // 跨类别分配篇幅，先保留铭记与切题旧事，再以新近记录补足。
  const caps = {event:events,promise:promises,clue:clues,closed:6};
  const buckets = {event:[],promise:[],clue:[],closed:[]};
  let remaining = pendingOnly ? 1600 : 2800;
  for (const {item,score} of ranks) {
    const closed = item.closedTurn != null;
    const key = closed ? 'closed' : item.kind;
    if (pendingOnly && (closed || key === 'event')) continue;
    if (closed && !item.pinned && score < 4) continue;
    if (!score && state.memory?.archive?.includes(item)) continue;
    if (buckets[key].length >= caps[key]) continue;
    const text = format(item);
    if (text.length > remaining && !item.pinned) continue;
    remaining -= text.length + 1;
    selected.add(item);
    buckets[key].push(text);
  }
  for (const section of MEMORY_SECTIONS) {
    const items = buckets[section.kind];
    if (items.length) lines.push(section.label + '：' + items.join('；'));
  }
  if (!pendingOnly) {
    if (buckets.closed.length) lines.push('已了旧事：'+buckets.closed.join('；'));
    const hook = ranks.find(({item,relevance})=>selected.has(item) && item.closedTurn==null && item.kind !== 'event' &&
      relevance >= 4 && Number(state.turn)-item.turn >= 3);
    if (hook) lines.push('可呼应的旧线索：'+hook.item.text.slice(0,60)+'。有契机时推进一步；玩家正在休整或另有明确目标时暂缓。不得直接宣布真相或代为履约。');
  }
  return lines.length ? '【长期记忆】\n'+lines.join('\n') : '';
}

export function pastLifeContext(state,input=''){
  const history=state.lineage?.history;
  if(!Array.isArray(history)||!history.length) return '';
  const recent=history[0];
  const linked=history.slice(1).filter(h=>h?.name && String(input).includes(h.name)).slice(0,2);
  const facts=[recent,...linked].map(h=>[h.life+'世',h.name,h.realm,h.ending].map(v=>String(v||'').replace(/[\r\n]/g,'').slice(0,24)).join('·'));
  return '前尘私忆（仅主角知晓，非今生身份，旁人不可无故认出；仅在相关时提及，不重复发奖）'+facts.join('；');
}

export function knownFacts(state,name) {
  return allMemories(state).filter(m=>m.witnesses?.includes(name))
    .sort((a,b)=>b.turn-a.turn);
}

export function npcContext(state,input='',recent='') {
  input = String(input || '');
  const focus = (state.npcs || []).map(npc=>{
    const weight = (input.includes(npc.name) ? 30 : 0) + (recent.slice(-800).includes(npc.name) ? 12 : 0)
      + (npc.companion ? 8 : 0) + (present(state,npc) ? 2 : 0);
    return {npc,weight};
  }).filter(row=>row.weight).sort((a,b)=>b.weight-a.weight).slice(0,4);
  const rules = [
    '【人物视角】主角的经历、物品、记忆、秘密及其他人的想法不自动共享。只凭亲历、明确告知或公开消息说话。传闻保留不确定性，不许用猜测说破真相。',
    '人物被提到不表示在场。旧事只在切题时自然提及。按身份、关系、所求区分用词和行事，不机械重复口癖。记忆编号及知情标注不得写进故事。'
  ];
  const ranked=recallMemories(state,input,recent);
  for (const {npc:n} of focus) {
    const facts = ranked.filter(({item})=>item.witnesses?.includes(n.name)).slice(0,3).map(({item:m})=>
      (m.closedTurn != null ? '旧时所知，未必知道结局：' : '') + m.text.slice(0,54));
    const data = [
      n.identity,n.relationship,lifeContext(n,state.time),'上次所在：'+sceneLocation(state,n),
      n.personality && '性格：'+String(n.personality).slice(0,48),
      n.voice && '口吻：'+n.voice,n.habit && '习惯：'+n.habit,
      n.mood && '上次情绪：'+n.mood,n.life?.goal && '所求：'+String(n.life.goal).slice(0,40),
      n.lastInteraction && '最近往来：'+String(n.lastInteraction).slice(0,60),
      facts.length ? '确认知情：'+facts.join('；') : '暂无额外知情记录'
    ];
    rules.push(n.name+'（'+data.filter(Boolean).join('，')+'）');
  }
  return rules.join('\n');
}
