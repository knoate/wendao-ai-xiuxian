import {chatPayload} from '../shared/chat-options.js';
function normalizeEndpoint(baseURL) {
  let url = String(baseURL || '').trim().replace(/\/+$/, '');
  if (!url) throw new Error('请先在设置中填写 API Base URL');
  if (/\/chat\/completions$/.test(url)) return url;
  return `${url}/chat/completions`;
}

function truncate(text, size) {
  const s = String(text || '');
  return s.length > size ? `${s.slice(0, size)}…` : s;
}

/**
 * 调用 OpenAI 兼容接口并流式回调正文。
 * 不依赖 Electron API，便于独立测试。
 */
export async function streamChat({
  baseURL,
  apiKey,
  model,
  messages,
  temperature = 0.9,
  topP = 1,
  maxTokens = 1200, stream=true, body, headers, retry=()=>true,
  signal,
  onDelta
}) {
  const endpoint = normalizeEndpoint(baseURL);
  if (!apiKey) throw new Error('尚未配置 API Key');

  const payload=chatPayload({model,messages,temperature,topP,maxTokens,stream,body});
  const request = (body) =>
    fetch(endpoint, {
      method: 'POST',
      redirect:'error',
      headers: {
        ...headers,
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`
      },
      body: JSON.stringify(body),
      signal
    });

  let res = await request(payload);
  if (stream && [400,422].includes(res.status) && retry()) {
    const { stream_options: ignored, ...fallback } = payload;
    res = await request(fallback);
    if ([400,422].includes(res.status) && retry()) res=await request({...fallback,stream:false});
  }

  if (!res.ok) {
    let detail = '';
    try {
      detail = await res.text();
    } catch {
      /* ignore */
    }
    throw new Error(`模型接口返回 ${res.status}${detail ? `：${truncate(detail, 300)}` : ''}`);
  }

  const contentType = res.headers.get('content-type') || '';

  if (contentType.includes('application/json')) {
    const data = await res.json();
    const text = data?.choices?.[0]?.message?.content ?? '';
    if (text) onDelta?.(text);
    return { text, usage: normalizeUsage(data?.usage) };
  }

  if (!res.body) throw new Error('接口未返回内容');

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let full = '';
  let usage = null;
  let done = false;

  const consumeLine = (rawLine) => {
    const line = rawLine.replace(/\r$/, '').trim();
    if (!line || line.startsWith(':')) return;
    if (!line.startsWith('data:')) return;
    const payload = line.slice(5).trim();
    if (!payload) return;
    if (payload === '[DONE]') {
      done = true;
      return;
    }
    try {
      const json = JSON.parse(payload);
      const delta =
        json?.choices?.[0]?.delta?.content ??
        json?.choices?.[0]?.message?.content ??
        '';
      if (delta) {
        full += delta;
        onDelta?.(delta);
      }
      const parsedUsage = normalizeUsage(json?.usage);
      if (parsedUsage) usage = parsedUsage;
    } catch {
      /* 忽略无法解析的行 */
    }
  };

  while (!done) {
    const { done: streamDone, value } = await reader.read();
    if (streamDone) break;
    buffer += decoder.decode(value, { stream: true });
    let index;
    while (!done && (index = buffer.indexOf('\n')) >= 0) {
      const line = buffer.slice(0, index);
      buffer = buffer.slice(index + 1);
      consumeLine(line);
    }
  }

  if (!done && buffer.trim()) consumeLine(buffer);

  return { text: full, usage };
}

/** 统一不同接口的用量字段；没有有效数字时返回 null。 */
export function normalizeUsage(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const promptTokens = Math.max(
    0,
    Math.round(Number(raw.prompt_tokens ?? raw.input_tokens) || 0)
  );
  const completionTokens = Math.max(
    0,
    Math.round(Number(raw.completion_tokens ?? raw.output_tokens) || 0)
  );
  const totalTokens =
    Math.max(0, Math.round(Number(raw.total_tokens) || 0)) || promptTokens + completionTokens;
  if (!promptTokens && !completionTokens && !totalTokens) return null;
  return { promptTokens, completionTokens, totalTokens };
}

function modelsEndpoints(baseURL) {
  let url = String(baseURL || '').trim().replace(/\/+$/, '');
  if (!url) throw new Error('请先填写 API Base URL');
  if (/\/chat\/completions$/.test(url)) {
    url = url.slice(0, -'/chat/completions'.length);
  }
  if (/\/models$/.test(url)) return [url];
  const list = [`${url}/models`];
  if (/\/v1$/.test(url)) {
    list.push(`${url.slice(0, -3)}/models`);
  } else {
    list.push(`${url}/v1/models`);
  }
  return [...new Set(list)];
}

function collectModelNames(data) {
  const found = new Set();
  const addModel = (value) => {
    if (typeof value === 'string' && value.trim()) {
      found.add(value.trim());
      return true;
    }
    if (value && typeof value === 'object') {
      for (const key of ['id', 'name', 'model', 'model_name', 'modelName']) {
        if (typeof value[key] === 'string' && value[key].trim()) {
          found.add(value[key].trim());
          return true;
        }
      }
    }
    return false;
  };
  const walk = (node, depth, context = '') => {
    if (node == null || depth > 5) return;
    if (Array.isArray(node)) {
      for (const item of node) {
        if (!addModel(item)) walk(item, depth + 1);
      }
      return;
    }
    if (typeof node !== 'object') return;
    const hasContainer = [
      'data',
      'models',
      'model_list',
      'modelList',
      'list',
      'result',
      'items',
      'available'
    ].some((key) => node[key] !== undefined);
    if (!hasContainer && addModel(node)) return;
    const keys = [
      'data',
      'models',
      'model_list',
      'modelList',
      'list',
      'result',
      'items',
      'available'
    ];
    let walked = false;
    for (const key of keys) {
      if (node[key] !== undefined && node[key] !== node) {
        walk(node[key], depth + 1, key);
        walked = true;
      }
    }
    if (!walked && context) {
      // 兼容 {data: {"gpt-4": {...}, "claude": {...}}} 这类对象映射
      for (const [key, value] of Object.entries(node)) {
        if (value && typeof value === 'object' && /^[\w./:@-]{2,100}$/.test(key)) {
          found.add(key);
        }
      }
    }
  };
  walk(data, 0);
  return [...found];
}

/**
 * 从 OpenAI 兼容接口拉取可用模型列表。不依赖 Electron API，便于独立测试。
 */
export async function fetchModels({ baseURL, apiKey, timeoutMs = 15000, fetchImpl = fetch }) {
  if (!apiKey) throw new Error('尚未配置 API Key');
  const endpoints = modelsEndpoints(baseURL);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  let lastError = '';

  try {
    for (const endpoint of endpoints) {
      let res;
      try {
        res = await fetchImpl(endpoint, {
          method: 'GET',
          headers: { Authorization: `Bearer ${apiKey}` },
          signal: controller.signal
        });
      } catch (error) {
        if (error?.name === 'AbortError') throw new Error('拉取模型超时，请检查接口地址');
        throw new Error(`无法连接模型接口：${error?.message || error}`);
      }

      if (res.ok) {
        let data;
        try {
          data = await res.json();
        } catch {
          throw new Error('模型列表不是合法 JSON');
        }
        const models = collectModelNames(data).sort((a, b) => a.localeCompare(b));
        if (!models.length) {
          lastError = `接口返回的模型列表为空（${endpoint}）`;
          continue;
        }
        return { ok: true, models, endpoint };
      }

      let detail = '';
      try {
        detail = await res.text();
      } catch {
        /* ignore */
      }
      lastError = `HTTP ${res.status}${detail ? `：${truncate(detail, 200)}` : ''}`;
      if (res.status === 404 || res.status === 405) continue;
      throw new Error(`拉取模型失败（${lastError}）`);
    }
    throw new Error(`拉取模型失败（${lastError || '接口不可用'}）`);
  } finally {
    clearTimeout(timer);
  }
}
