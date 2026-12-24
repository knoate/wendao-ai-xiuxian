import { base64ToBytes } from '../../../shared/bytes.js';

function wendao() {
  const plugin = globalThis.Capacitor?.Plugins?.Wendao;
  if (!plugin) throw new Error('原生网络插件未就绪，请重新安装应用');
  return plugin;
}

export { wendao as getWendao };

const BINARY_HINT = /\/view\?|\/ai\/generate-image|\.(png|jpe?g|webp|gif|bmp)(\?|$)/i;

function headerValue(headers, name) {
  if (!headers) return '';
  const key = String(name).toLowerCase();
  for (const [headerName, value] of Object.entries(headers)) {
    if (headerName.toLowerCase() === key) return String(value ?? '');
  }
  return '';
}

/** 通过原生 HTTP 发请求，绕过 WebView 的跨域限制。 */
export async function request({
  url,
  method = 'GET',
  headers,
  body,
  timeoutMs = 120000,
  binary = false
} = {}) {
  const payload = {
    url,
    method,
    headers: headers || {},
    timeoutMs,
    responseType: binary ? 'base64' : 'text'
  };
  if (body !== undefined && body !== null) {
    payload.body = typeof body === 'string' ? body : JSON.stringify(body);
  }
  const result = await wendao().request(payload);
  return {
    status: Number(result?.status) || 0,
    headers: result?.headers || {},
    body: binary ? '' : String(result?.body ?? ''),
    bytes: binary ? base64ToBytes(result?.data || '') : null
  };
}

function abortError() {
  const error = new Error('已中止');
  error.name = 'AbortError';
  return error;
}

/**
 * 兼容 fetch 的最小实现，供 src/main/image.js 这类已有逻辑直接复用。
 * 只覆盖项目实际用到的能力：method/headers/json body/arrayBuffer/json/text。
 */
export function createNativeFetch() {
  return async function nativeFetch(url, options = {}) {
    const { method = 'GET', headers, body, signal } = options;
    if (signal?.aborted) throw abortError();
    const binary = options.binary === true || BINARY_HINT.test(String(url));
    const response = await request({ url, method, headers, body, binary });
    if (signal?.aborted) throw abortError();

    const readBytes = () =>
      binary ? response.bytes : new TextEncoder().encode(response.body);
    return {
      ok: response.status >= 200 && response.status < 300,
      status: response.status,
      headers: {
        get: (name) => headerValue(response.headers, name) || null,
        forEach: (callback) => {
          for (const [name, value] of Object.entries(response.headers)) callback(value, name);
        }
      },
      text: async () =>
        binary ? new TextDecoder().decode(response.bytes) : response.body,
      json: async () => JSON.parse(response.body),
      arrayBuffer: async () => {
        const bytes = readBytes();
        return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
      }
    };
  };
}

/** 读取 OpenAI 兼容接口的模型列表。 */
export async function fetchModels({ baseURL, apiKey }) {
  const base = String(baseURL || '').trim().replace(/\/+$/, '');
  if (!base) throw new Error('请先填写接口地址');
  const response = await request({
    url: `${base}/models`,
    headers: apiKey ? { Authorization: `Bearer ${apiKey}` } : {}
  });
  if (response.status < 200 || response.status >= 300) {
    throw new Error(`接口返回 ${response.status}`);
  }
  let data;
  try {
    data = JSON.parse(response.body);
  } catch {
    throw new Error('模型列表不是合法 JSON');
  }
  const models = Array.isArray(data?.data)
    ? data.data.map((item) => item?.id).filter((id) => typeof id === 'string')
    : [];
  return { models };
}
