import test from 'node:test';
import assert from 'node:assert/strict';
import { fetchModels } from '../src/main/llm.js';

function jsonResponse(data) {
  return {
    ok: true,
    status: 200,
    json: async () => data,
    text: async () => JSON.stringify(data)
  };
}

test('拉取模型：拼接 /models 并携带鉴权，去重排序', async () => {
  const calls = [];
  const fake = async (url, options) => {
    calls.push({ url, auth: options.headers.Authorization });
    return jsonResponse({ data: [{ id: 'zeta' }, { id: 'alpha' }, { id: 'alpha' }] });
  };
  const result = await fetchModels({
    baseURL: 'https://api.example.com/v1/',
    apiKey: 'sk-test',
    fetchImpl: fake
  });
  assert.deepEqual(result.models, ['alpha', 'zeta']);
  assert.equal(calls[0].url, 'https://api.example.com/v1/models');
  assert.equal(calls[0].auth, 'Bearer sk-test');
});

test('拉取模型：非 /v1 地址遇到 404 时回退到 /v1/models', async () => {
  let count = 0;
  const urls = [];
  const fake = async (url) => {
    count += 1;
    urls.push(url);
    if (count === 1) return { ok: false, status: 404, text: async () => 'not found' };
    return jsonResponse({ models: [{ name: 'model-b' }, 'model-a'] });
  };
  const result = await fetchModels({
    baseURL: 'https://api.example.com',
    apiKey: 'k',
    fetchImpl: fake
  });
  assert.deepEqual(result.models, ['model-a', 'model-b']);
  assert.equal(urls.length, 2);
  assert.ok(urls[1].endsWith('/v1/models'));
});

test('拉取模型：401 直接报错不重试', async () => {
  let count = 0;
  const fake = async () => {
    count += 1;
    return { ok: false, status: 401, text: async () => 'unauthorized' };
  };
  await assert.rejects(
    () => fetchModels({ baseURL: 'https://api.example.com/v1', apiKey: 'bad', fetchImpl: fake }),
    /401/
  );
  assert.equal(count, 1);
});

test('拉取模型：缺少密钥时报错', async () => {
  await assert.rejects(
    () => fetchModels({ baseURL: 'https://api.example.com/v1', apiKey: '' }),
    /API Key/
  );
});

test('拉取模型：兼容直接返回数组', async () => {
  const fake = async () => jsonResponse(['m2', 'm1']);
  const result = await fetchModels({
    baseURL: 'https://api.example.com/v1/models',
    apiKey: 'k',
    fetchImpl: fake
  });
  assert.deepEqual(result.models, ['m1', 'm2']);
});

test('拉取模型：兼容嵌套结构与对象映射', async () => {
  const nested = async () =>
    jsonResponse({ result: { data: [{ id: 'nested-a' }, { name: 'nested-b' }] } });
  const first = await fetchModels({
    baseURL: 'https://api.example.com/v1',
    apiKey: 'k',
    fetchImpl: nested
  });
  assert.deepEqual(first.models, ['nested-a', 'nested-b']);

  const mapped = async () =>
    jsonResponse({ data: { 'gpt-4o': { owned_by: 'x' }, 'claude-3': { owned_by: 'y' } } });
  const second = await fetchModels({
    baseURL: 'https://api.example.com/v1',
    apiKey: 'k',
    fetchImpl: mapped
  });
  assert.deepEqual(second.models, ['claude-3', 'gpt-4o']);
});

test('拉取模型：首个接口为空时继续尝试备用地址', async () => {
  const urls = [];
  const fake = async (url) => {
    urls.push(url);
    if (urls.length === 1) return jsonResponse({ data: [] });
    return jsonResponse({ data: [{ id: 'fallback-model' }] });
  };
  const result = await fetchModels({
    baseURL: 'https://bufan.example.com/v1',
    apiKey: 'k',
    fetchImpl: fake
  });
  assert.deepEqual(result.models, ['fallback-model']);
  assert.equal(urls.length, 2);
  assert.equal(urls[0], 'https://bufan.example.com/v1/models');
  assert.equal(urls[1], 'https://bufan.example.com/models');
});
