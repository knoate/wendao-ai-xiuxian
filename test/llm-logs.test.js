import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  LLM_LOG_LIMIT,
  appendLlmLog,
  clearLlmLogs,
  estimateMessagesTokens,
  estimateTokens,
  llmCallLabel,
  normalizeLlmLog,
  readLlmLogs
} from '../src/main/llm-logs.js';

function tempFile() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wendao-llm-log-'));
  return path.join(dir, 'llm-logs.json');
}

function sampleEntry(overrides = {}) {
  return {
    id: 'req_1',
    time: '2026-12-12T08:00:00.000Z',
    label: '主叙事',
    model: 'deepseek-chat',
    temperature: 0.9,
    topP: 1,
    maxTokens: 1200,
    messages: [
      { role: 'system', content: '你是叙事者。' },
      { role: 'user', content: '我去后山采药。' }
    ],
    status: 'ok',
    durationMs: 1200,
    replyChars: 300,
    ...overrides
  };
}

test('调用用途按请求前缀与 route 推断', () => {
  assert.equal(llmCallLabel('req_abc_1'), '主叙事');
  assert.equal(llmCallLabel('choice_abc_1'), '行动选项');
  assert.equal(llmCallLabel('sum_abc_1'), '前情提要');
  assert.equal(llmCallLabel('fix_abc_1'), '状态修正');
  assert.equal(llmCallLabel('mystery_1'), '模型调用');
  assert.equal(llmCallLabel('mystery_1', 'summary'), '摘要模型');
});

test('日志按最新在前写入，并保留完整提示词', () => {
  const file = tempFile();
  appendLlmLog(file, sampleEntry());
  appendLlmLog(file, sampleEntry({ id: 'req_2', label: '行动选项' }));
  const logs = readLlmLogs(file);
  assert.equal(logs.length, 2);
  assert.equal(logs[0].id, 'req_2');
  assert.equal(logs[1].id, 'req_1');
  assert.deepEqual(
    logs[1].messages.map((message) => message.role),
    ['system', 'user']
  );
  assert.equal(logs[1].messages[0].content, '你是叙事者。');
});

test('日志数量受上限约束，最旧记录被丢弃', () => {
  const file = tempFile();
  for (let index = 0; index < LLM_LOG_LIMIT + 5; index += 1) {
    appendLlmLog(file, sampleEntry({ id: `req_${index}` }));
  }
  const logs = readLlmLogs(file);
  assert.equal(logs.length, LLM_LOG_LIMIT);
  assert.equal(logs[0].id, `req_${LLM_LOG_LIMIT + 4}`);
  assert.equal(
    logs.some((log) => log.id === 'req_0'),
    false
  );
});

test('缺少消息的日志会被忽略，未知状态回退为成功', () => {
  const file = tempFile();
  appendLlmLog(file, sampleEntry({ messages: [] }));
  assert.equal(readLlmLogs(file).length, 0);
  const logs = appendLlmLog(file, sampleEntry({ status: 'weird' }));
  assert.equal(logs[0].status, 'ok');
});

test('日志优先记录接口返回的 token 用量', () => {
  const log = normalizeLlmLog(
    sampleEntry({ usage: { promptTokens: 1200, completionTokens: 300, totalTokens: 1500 } })
  );
  assert.deepEqual(log.usage, {
    promptTokens: 1200,
    completionTokens: 300,
    totalTokens: 1500,
    estimated: false
  });
});

test('缺少用量时按字符估算并标记为估算', () => {
  const log = normalizeLlmLog(sampleEntry({ replyChars: 200 }));
  assert.equal(log.usage.estimated, true);
  assert.ok(log.usage.promptTokens > 0);
  assert.equal(log.usage.totalTokens, log.usage.promptTokens + log.usage.completionTokens);
  assert.equal(estimateTokens('你好世界'), 4);
  assert.equal(estimateTokens('abcdefgh'), 2);
  assert.equal(estimateMessagesTokens([{ content: '你好' }, { content: '世界' }]), 4);
});

test('损坏的日志文件按空列表处理，清空后重新开始', () => {
  const file = tempFile();
  fs.writeFileSync(file, '{ not json', 'utf8');
  assert.deepEqual(readLlmLogs(file), []);
  appendLlmLog(file, sampleEntry());
  assert.equal(readLlmLogs(file).length, 1);
  clearLlmLogs(file);
  assert.equal(fs.existsSync(file), false);
  assert.deepEqual(readLlmLogs(file), []);
});
