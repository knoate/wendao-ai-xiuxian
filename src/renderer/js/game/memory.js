import { uid } from '../util/id.js';

export const MEMORY_KINDS = ['event', 'promise', 'clue'];

export const MEMORY_SECTIONS = [
  { key: 'events', kind: 'event', label: '大事' },
  { key: 'promises', kind: 'promise', label: '未了承诺' },
  { key: 'clues', kind: 'clue', label: '未解伏笔' }
];

const LIMITS = { events: 30, promises: 20, clues: 20 };
const KIND_TO_KEY = { event: 'events', promise: 'promises', clue: 'clues' };

function fingerprint(text) {
  return String(text || '')
    .replace(/\s+/g, '')
    .toLowerCase();
}

/**
 * 归一化结构化记忆，兼容旧存档与异常数据。
 */
export function normalizeMemory(state) {
  if (!state || typeof state !== 'object') return;
  const source = state.memory && typeof state.memory === 'object' ? state.memory : {};
  const next = {};
  for (const section of MEMORY_SECTIONS) {
    const list = Array.isArray(source[section.key]) ? source[section.key] : [];
    next[section.key] = list
      .filter((entry) => entry && typeof entry.text === 'string' && entry.text.trim())
      .map((entry) => ({
        id: typeof entry.id === 'string' && entry.id ? entry.id : uid('mem'),
        kind: section.kind,
        text: String(entry.text).trim().slice(0, 160),
        turn: Math.max(0, Math.round(Number(entry.turn) || 0)),
        at: typeof entry.at === 'string' ? entry.at : ''
      }))
      .slice(-LIMITS[section.key]);
  }
  state.memory = next;
}

function ensureMemory(state) {
  if (!state?.memory || typeof state.memory !== 'object' || Array.isArray(state.memory)) {
    normalizeMemory(state);
  }
}

export function memoryCount(state) {
  ensureMemory(state);
  return MEMORY_SECTIONS.reduce((total, section) => total + state.memory[section.key].length, 0);
}

/**
 * 写入一条记忆；同名内容自动去重。
 */
export function addMemory(state, entry) {
  if (!state || !entry || typeof entry.text !== 'string') return null;
  const text = entry.text.trim().slice(0, 160);
  if (!text) return null;
  ensureMemory(state);
  if (!MEMORY_KINDS.includes(entry.kind)) return null;
  const kind = entry.kind;
  const key = KIND_TO_KEY[kind];
  const list = state.memory[key];
  const mark = fingerprint(text);
  if (list.some((item) => fingerprint(item.text) === mark)) return null;

  const record = {
    id: uid('mem'),
    kind,
    text,
    turn: Math.max(0, Math.round(Number(state.turn) || 0)),
    at: new Date().toISOString()
  };
  list.push(record);
  if (list.length > LIMITS[key]) list.splice(0, list.length - LIMITS[key]);
  return record;
}

/**
 * 用关键词勾销未了承诺或未解伏笔，返回被移除的记忆文本。
 */
export function resolveMemory(state, keyword) {
  const needle = fingerprint(keyword);
  if (!state || !needle) return [];
  ensureMemory(state);
  const removed = [];
  for (const section of MEMORY_SECTIONS) {
    if (section.kind === 'event') continue;
    state.memory[section.key] = state.memory[section.key].filter((entry) => {
      if (fingerprint(entry.text).includes(needle)) {
        removed.push(entry.text);
        return false;
      }
      return true;
    });
  }
  return removed;
}

/**
 * 手动抹去一条记忆，key 为 events / promises / clues。
 */
export function forgetMemory(state, key, id) {
  const list = state?.memory?.[key];
  if (!Array.isArray(list) || !id) return '';
  const index = list.findIndex((entry) => entry.id === id);
  if (index < 0) return '';
  const [removed] = list.splice(index, 1);
  return removed?.text || '';
}

/**
 * 生成注入提示词的长期记忆段。
 */
export function memoryText(state, { events = 10, promises = 8, clues = 8 } = {}) {
  const memory = state?.memory;
  if (!memory) return '';
  const line = (label, list, max) => {
    const items = (Array.isArray(list) ? list : [])
      .slice(-max)
      .map((entry) => entry.text)
      .filter(Boolean);
    return items.length ? `${label}：${items.join('；')}` : '';
  };
  const parts = [
    line('大事', memory.events, events),
    line('未了承诺', memory.promises, promises),
    line('未解伏笔', memory.clues, clues)
  ].filter(Boolean);
  return parts.length ? `【长期记忆】\n${parts.join('\n')}` : '';
}
