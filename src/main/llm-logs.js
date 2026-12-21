import fs from 'node:fs';
import path from 'node:path';

export const LLM_LOG_LIMIT = 60;
const MAX_CONTENT = 20000;
const MAX_ERROR = 600;

/** 请求 id 前缀对应的调用用途，便于在日志里分辨是哪一类请求。 */
const PREFIX_LABELS = {
  req: '主叙事',
  choice: '行动选项',
  sum: '前情提要',
  supp: '状态补全',
  fix: '状态修正',
  audit: '状态审查',
  test: '连接测试'
};

export function llmCallLabel(reqId, route = '') {
  const prefix = String(reqId || '').split('_')[0];
  if (PREFIX_LABELS[prefix]) return PREFIX_LABELS[prefix];
  return route === 'summary' ? '摘要模型' : '模型调用';
}

function clampText(value, limit) {
  const text = String(value ?? '');
  if (text.length <= limit) return text;
  return `${text.slice(0, limit)}\n…（已截断，原文共 ${text.length} 字）`;
}

function normalizeMessages(messages) {
  const source = Array.isArray(messages) ? messages : [];
  const list = [];
  for (const message of source.slice(0, 40)) {
    if (!message || typeof message !== 'object') continue;
    const role = ['system', 'user', 'assistant'].includes(message.role) ? message.role : 'user';
    list.push({ role, content: clampText(message.content, MAX_CONTENT) });
  }
  return list;
}

/** 粗略估算 token：中日韩字符约 1 token，其余按 4 字符 1 token。 */
export function estimateTokens(text) {
  const source = String(text ?? '');
  let cjk = 0;
  for (const ch of source) {
    if (/[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/.test(ch)) cjk += 1;
  }
  return Math.max(0, Math.round(cjk + (source.length - cjk) / 4));
}

export function estimateMessagesTokens(messages = []) {
  const list = Array.isArray(messages) ? messages : [];
  return list.reduce((sum, message) => sum + estimateTokens(message?.content), 0);
}

function normalizeUsage(raw, messages, replyChars) {
  const source = raw && typeof raw === 'object' ? raw : null;
  const promptTokens =
    Math.max(0, Math.round(Number(source?.promptTokens) || 0)) ||
    estimateMessagesTokens(messages);
  const completionTokens =
    Math.max(0, Math.round(Number(source?.completionTokens) || 0)) ||
    Math.max(0, Math.round(Number(replyChars) / 2));
  const totalTokens =
    Math.max(0, Math.round(Number(source?.totalTokens) || 0)) || promptTokens + completionTokens;
  return {
    promptTokens,
    completionTokens,
    totalTokens,
    estimated: source ? Boolean(source.estimated) : true
  };
}

/** 规整单条日志，缺少消息内容时视为无效记录。 */
export function normalizeLlmLog(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const messages = normalizeMessages(raw.messages);
  if (!messages.length) return null;
  const status = ['ok', 'error', 'aborted'].includes(raw.status) ? raw.status : 'ok';
  return {
    id: String(raw.id || ''),
    time: String(raw.time || ''),
    label: String(raw.label || '模型调用').slice(0, 20),
    route: String(raw.route || '').slice(0, 20),
    model: String(raw.model || '').slice(0, 80),
    temperature: Number(raw.temperature) || 0,
    topP: Number(raw.topP) || 0,
    maxTokens: Math.max(0, Math.round(Number(raw.maxTokens) || 0)),
    messages,
    status,
    error: clampText(raw.error || '', MAX_ERROR),
    durationMs: Math.max(0, Math.round(Number(raw.durationMs) || 0)),
    replyChars: Math.max(0, Math.round(Number(raw.replyChars) || 0)),
    usage: normalizeUsage(raw.usage, messages, raw.replyChars)
  };
}

export function readLlmLogs(filePath) {
  try {
    const data = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    if (!Array.isArray(data)) return [];
    return data.map(normalizeLlmLog).filter(Boolean).slice(0, LLM_LOG_LIMIT);
  } catch {
    return [];
  }
}

/** 新记录插在最前，超出上限时丢弃最旧的一条；写入失败不影响调用。 */
export function appendLlmLog(filePath, entry, limit = LLM_LOG_LIMIT) {
  const next = normalizeLlmLog(entry);
  if (!next) return readLlmLogs(filePath);
  const max = Math.max(1, Math.round(Number(limit) || LLM_LOG_LIMIT));
  const logs = [next, ...readLlmLogs(filePath)].slice(0, max);
  try {
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(filePath, JSON.stringify(logs, null, 2), 'utf8');
  } catch {
    /* 忽略写入异常 */
  }
  return logs;
}

export function clearLlmLogs(filePath) {
  try {
    fs.unlinkSync(filePath);
  } catch {
    /* 原本就不存在 */
  }
  return [];
}
