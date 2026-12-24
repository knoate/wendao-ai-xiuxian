import fs from 'node:fs';
import path from 'node:path';
import {
  LLM_LOG_LIMIT,
  llmCallLabel,
  estimateMessagesTokens,
  estimateTokens,
  normalizeLlmLog,
  mergeLlmLog,
  normalizeLlmLogList
} from '../shared/llm-log-core.js';

export {
  LLM_LOG_LIMIT,
  llmCallLabel,
  estimateTokens,
  estimateMessagesTokens,
  normalizeLlmLog
};

export function readLlmLogs(filePath) {
  try {
    const data = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    return normalizeLlmLogList(data);
  } catch {
    return [];
  }
}

/** 新记录插在最前，超出上限时丢弃最旧的一条；写入失败不影响调用。 */
export function appendLlmLog(filePath, entry, limit = LLM_LOG_LIMIT) {
  const logs = mergeLlmLog(entry, readLlmLogs(filePath), limit);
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
