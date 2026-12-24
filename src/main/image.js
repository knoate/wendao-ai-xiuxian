import { bytesToBase64 } from '../shared/bytes.js';

/** 桌面 Node 与手机 WebView 都能生成请求 id。 */
function randomUUID() {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  const bytes = new Uint8Array(16);
  globalThis.crypto.getRandomValues(bytes);
  return [...bytes].map((item) => item.toString(16).padStart(2, '0')).join('');
}

export const DEFAULT_COMFY_WORKFLOW = {
  3: {
    class_type: 'KSampler',
    inputs: {
      seed: '{{SEED}}',
      steps: '{{STEPS}}',
      cfg: '{{CFG}}',
      sampler_name: '{{SAMPLER}}',
      scheduler: '{{SCHEDULER}}',
      denoise: 1,
      model: ['4', 0],
      positive: ['6', 0],
      negative: ['7', 0],
      latent_image: ['5', 0]
    }
  },
  4: {
    class_type: 'CheckpointLoaderSimple',
    inputs: { ckpt_name: '{{CHECKPOINT}}' }
  },
  5: {
    class_type: 'EmptyLatentImage',
    inputs: { width: '{{WIDTH}}', height: '{{HEIGHT}}', batch_size: 1 }
  },
  6: {
    class_type: 'CLIPTextEncode',
    inputs: { text: '{{PROMPT}}', clip: ['4', 1] }
  },
  7: {
    class_type: 'CLIPTextEncode',
    inputs: { text: '{{NEGATIVE}}', clip: ['4', 1] }
  },
  8: {
    class_type: 'VAEDecode',
    inputs: { samples: ['3', 0], vae: ['4', 2] }
  },
  9: {
    class_type: 'SaveImage',
    inputs: { filename_prefix: 'wendao', images: ['8', 0] }
  }
};

function truncate(text, size) {
  const value = String(text || '');
  return value.length > size ? `${value.slice(0, size)}…` : value;
}

function abortError() {
  const error = new Error('已中止图片生成');
  error.name = 'AbortError';
  return error;
}

function delay(ms, signal) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(abortError());
      return;
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(abortError());
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

function imagesEndpoint(baseURL) {
  let url = String(baseURL || '').trim().replace(/\/+$/, '');
  if (!url) throw new Error('请先在设置中填写生图接口 Base URL');
  if (/\/images\/generations$/.test(url)) return url;
  return `${url}/images/generations`;
}

function comfyBase(baseURL) {
  const url = String(baseURL || '').trim().replace(/\/+$/, '');
  if (!url) throw new Error('请先在设置中填写 ComfyUI 地址');
  return url;
}

function varValue(vars, key) {
  if (!key) return undefined;
  if (key in vars) return vars[key];
  const upper = key.toUpperCase();
  if (upper in vars) return vars[upper];
  const lower = key.toLowerCase();
  if (lower in vars) return vars[lower];
  return undefined;
}

function replaceVars(node, vars) {
  if (Array.isArray(node)) return node.map((item) => replaceVars(item, vars));
  if (node && typeof node === 'object') {
    const result = {};
    for (const [key, value] of Object.entries(node)) result[key] = replaceVars(value, vars);
    return result;
  }
  if (typeof node === 'string') {
    // 同时兼容本项目的 {{KEY}} 与常见 ComfyUI 工作流的 %key% 占位符
    const exact = node.match(/^(?:\{\{([A-Za-z0-9_]+)\}\}|%([A-Za-z0-9_]+)%)$/);
    if (exact) {
      const value = varValue(vars, exact[1] || exact[2]);
      return value === undefined ? node : value;
    }
    return node.replace(/\{\{([A-Za-z0-9_]+)\}\}|%([A-Za-z0-9_]+)%/g, (_match, a, b) => {
      const value = varValue(vars, a || b);
      return value === undefined ? '' : String(value);
    });
  }
  return node;
}

function normalizeWorkflowVars(vars = {}) {
  const checkpoint = vars.CHECKPOINT ?? vars.MODEL_NAME ?? '';
  const sampler = vars.SAMPLER ?? vars.SAMPLER_NAME ?? 'euler';
  const scheduler = vars.SCHEDULER ?? 'normal';
  const cfg = vars.CFG ?? vars.CFG_SCALE ?? 7;
  const negative = vars.NEGATIVE ?? vars.NEGATIVE_PROMPT ?? '';
  return {
    ...vars,
    PROMPT: vars.PROMPT ?? '',
    NEGATIVE: negative,
    NEGATIVE_PROMPT: negative,
    CHECKPOINT: checkpoint,
    MODEL_NAME: checkpoint,
    SAMPLER: sampler,
    SAMPLER_NAME: sampler,
    SCHEDULER: scheduler,
    CFG: cfg,
    CFG_SCALE: cfg,
    VAE: vars.VAE ?? vars.vae ?? '',
    CLIP: vars.CLIP ?? vars.clip ?? ''
  };
}

export function buildComfyWorkflow(template, vars) {
  const merged = normalizeWorkflowVars(vars);
  let source = template;
  if (typeof source === 'string') {
    const trimmed = source.trim();
    if (!trimmed) {
      source = null;
    } else {
      try {
        source = JSON.parse(trimmed);
      } catch {
        throw new Error('ComfyUI 工作流不是合法 JSON');
      }
    }
  }
  if (!source || typeof source !== 'object' || Array.isArray(source)) {
    source = DEFAULT_COMFY_WORKFLOW;
  }
  return replaceVars(JSON.parse(JSON.stringify(source)), merged);
}

function comfyErrorDetail(raw) {
  const text = String(raw || '').trim();
  if (!text) return '';
  try {
    const data = JSON.parse(text);
    const parts = [];
    if (data?.error?.message) parts.push(data.error.message);
    if (data?.error?.details) parts.push(data.error.details);
    if (data?.node_errors && typeof data.node_errors === 'object') {
      for (const [nodeId, node] of Object.entries(data.node_errors)) {
        for (const item of node?.errors || []) {
          if (item?.message) parts.push(`节点 ${nodeId}：${item.message}`);
        }
      }
    }
    if (parts.length) return parts.join('；').slice(0, 500);
  } catch {
    /* 非 JSON 错误直接截断 */
  }
  return truncate(text, 500);
}

function optionList(spec) {
  const value = Array.isArray(spec) ? spec[0] : spec;
  return Array.isArray(value) ? value.filter((item) => typeof item === 'string') : [];
}

function objectInfoInput(data, nodeName) {
  const info = data?.[nodeName];
  return info?.input?.required || info?.input || {};
}

/** 读取 ComfyUI 的模型、采样器、调度器、VAE 与 CLIP 列表。 */
export async function fetchComfyOptions({ baseURL, apiKey, fetchImpl = fetch } = {}) {
  const base = comfyBase(baseURL);
  const headers = {};
  if (apiKey) headers.Authorization = `Bearer ${apiKey}`;
  const res = await fetchImpl(`${base}/object_info`, { headers });
  if (!res.ok) {
    let detail = '';
    try {
      detail = await res.text();
    } catch {
      /* ignore */
    }
    throw new Error(`读取 ComfyUI 配置失败（HTTP ${res.status}）${detail ? `：${truncate(detail, 300)}` : ''}`);
  }
  let data;
  try {
    data = await res.json();
  } catch {
    throw new Error('ComfyUI /object_info 返回的不是合法 JSON');
  }
  const unique = (list) => [...new Set(list)];
  const checkpoints = unique([
    ...optionList(objectInfoInput(data, 'CheckpointLoaderSimple').ckpt_name),
    ...optionList(objectInfoInput(data, 'CheckpointLoader').ckpt_name)
  ]);
  const samplerInput = objectInfoInput(data, 'KSampler');
  const samplers = unique(optionList(samplerInput.sampler_name));
  const schedulers = unique(optionList(samplerInput.scheduler));
  const vaes = unique(optionList(objectInfoInput(data, 'VAELoader').vae_name));
  const clipInput = objectInfoInput(data, 'CLIPLoader');
  const dualClip = objectInfoInput(data, 'DualCLIPLoader');
  const clips = unique([
    ...optionList(clipInput.clip_name),
    ...optionList(dualClip.clip_name1),
    ...optionList(dualClip.clip_name2)
  ]);
  return { ok: true, checkpoints, samplers, schedulers, vaes, clips };
}

export async function generateOpenAIImage({
  baseURL,
  apiKey,
  model = 'gpt-image-1',
  prompt,
  size = '1024x1024',
  signal,
  fetchImpl = fetch
}) {
  if (!apiKey) throw new Error('尚未配置生图 API Key（可使用文本模型密钥）');
  if (!String(prompt || '').trim()) throw new Error('生图提示词不能为空');

  const endpoint = imagesEndpoint(baseURL);
  const headers = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${apiKey}`
  };
  const body = {
    model,
    prompt,
    n: 1,
    size,
    response_format: 'b64_json'
  };

  const request = () =>
    fetchImpl(endpoint, { method: 'POST', headers, body: JSON.stringify(body), signal });

  let res = await request();
  if (!res.ok) {
    let detail = '';
    try {
      detail = await res.text();
    } catch {
      /* ignore */
    }
    if (/response_format/i.test(detail) && 'response_format' in body) {
      delete body.response_format;
      res = await request();
    } else {
      throw new Error(`生图接口返回 ${res.status}${detail ? `：${truncate(detail, 300)}` : ''}`);
    }
  }
  if (!res.ok) {
    let detail = '';
    try {
      detail = await res.text();
    } catch {
      /* ignore */
    }
    throw new Error(`生图接口返回 ${res.status}${detail ? `：${truncate(detail, 300)}` : ''}`);
  }

  let data;
  try {
    data = await res.json();
  } catch {
    throw new Error('生图接口返回的不是合法 JSON');
  }
  const item = data?.data?.[0] || data?.images?.[0] || data;
  let base64 = item?.b64_json || item?.base64 || item?.b64 || '';
  let mime = 'image/png';

  if (!base64 && item?.url) {
    const imageRes = await fetchImpl(item.url, { signal });
    if (!imageRes.ok) throw new Error(`下载生成图片失败（HTTP ${imageRes.status}）`);
    base64 = bytesToBase64(new Uint8Array(await imageRes.arrayBuffer()));
    mime = imageRes.headers.get('content-type') || 'image/png';
  }

  if (!base64) throw new Error('生图接口未返回图片数据');
  return {
    base64,
    mime,
    dataUrl: `data:${mime};base64,${base64}`,
    provider: 'openai',
    prompt: String(prompt || ''),
    negative: '',
    params: { model, size, n: 1 }
  };
}

function findComfyImage(historyEntry) {
  const outputs = historyEntry?.outputs || {};
  for (const node of Object.values(outputs)) {
    if (Array.isArray(node?.images) && node.images.length) return node.images[0];
  }
  return null;
}

export async function generateComfyUIImage({
  baseURL,
  apiKey,
  prompt,
  negative = '',
  width = 768,
  height = 512,
  steps = 20,
  cfg = 7,
  sampler = 'euler',
  scheduler = 'normal',
  vae = '',
  clip = '',
  checkpoint = 'v1-5-pruned-emaonly.safetensors',
  workflow,
  seed,
  signal,
  onProgress,
  fetchImpl = fetch,
  pollIntervalMs = 1000,
  timeoutMs = 1800000
}) {
  if (!String(prompt || '').trim()) throw new Error('生图提示词不能为空');
  const base = comfyBase(baseURL);
  const headers = { 'Content-Type': 'application/json' };
  if (apiKey) headers.Authorization = `Bearer ${apiKey}`;

  const seedNumber = Number(seed);
  const finalSeed =
    Number.isFinite(seedNumber) && seedNumber >= 0
      ? Math.floor(seedNumber)
      : Math.floor(Math.random() * 2 ** 32);
  const built = buildComfyWorkflow(workflow, {
    PROMPT: prompt,
    NEGATIVE: negative,
    WIDTH: Math.round(width),
    HEIGHT: Math.round(height),
    STEPS: Math.round(steps),
    CFG: Number(cfg),
    SEED: finalSeed,
    CHECKPOINT: checkpoint || 'v1-5-pruned-emaonly.safetensors',
    SAMPLER: sampler || 'euler',
    SCHEDULER: scheduler || 'normal',
    VAE: vae || '',
    CLIP: clip || ''
  });

  const submit = await fetchImpl(`${base}/prompt`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ prompt: built, client_id: randomUUID() }),
    signal
  });
  if (!submit.ok) {
    let detail = '';
    try {
      detail = await submit.text();
    } catch {
      /* ignore */
    }
    throw new Error(
      `ComfyUI 提交失败（HTTP ${submit.status}）${detail ? `：${comfyErrorDetail(detail)}` : ''}`
    );
  }
  const submitted = await submit.json();
  const promptId = submitted?.prompt_id;
  if (!promptId) throw new Error('ComfyUI 未返回 prompt_id');

  onProgress?.({ stage: 'queued', text: '已提交工作流，等待 ComfyUI 生成……' });
  const startedAt = Date.now();

  while (true) {
    if (Date.now() - startedAt > timeoutMs) throw new Error('ComfyUI 生成超时');
    await delay(pollIntervalMs, signal);
    const historyRes = await fetchImpl(`${base}/history/${encodeURIComponent(promptId)}`, {
      headers,
      signal
    });
    if (!historyRes.ok) {
      if (historyRes.status >= 500) continue;
      throw new Error(`ComfyUI 查询失败（HTTP ${historyRes.status}）`);
    }
    const history = await historyRes.json();
    const entry = history?.[promptId];
    if (!entry) {
      onProgress?.({
        stage: 'running',
        text: `生成中……已等待 ${Math.round((Date.now() - startedAt) / 1000)} 秒`
      });
      continue;
    }
    if (entry.status?.status_str === 'error') {
      const detail =
        entry.status.exception_message ||
        (Array.isArray(entry.status.messages)
          ? entry.status.messages
              .map((message) => (Array.isArray(message) ? message[1] : message))
              .filter(Boolean)
              .join('；')
          : '');
      throw new Error(
        `ComfyUI 执行工作流失败${detail ? `：${truncate(detail, 400)}` : '，请检查工作流与模型'}`
      );
    }
    const image = findComfyImage(entry);
    if (!image) {
      onProgress?.({ stage: 'running', text: '工作流已执行，正在取回图片……' });
      continue;
    }
    const viewUrl = `${base}/view?filename=${encodeURIComponent(image.filename)}&subfolder=${encodeURIComponent(
      image.subfolder || ''
    )}&type=${encodeURIComponent(image.type || 'output')}`;
    const imageRes = await fetchImpl(viewUrl, { headers, signal });
    if (!imageRes.ok) throw new Error(`取回 ComfyUI 图片失败（HTTP ${imageRes.status}）`);
    const mime = imageRes.headers.get('content-type') || 'image/png';
    const base64 = bytesToBase64(new Uint8Array(await imageRes.arrayBuffer()));
    return {
      base64,
      mime,
      dataUrl: `data:${mime};base64,${base64}`,
      provider: 'comfyui',
      seed: finalSeed,
      prompt: String(prompt || ''),
      negative: String(negative || ''),
      params: {
        checkpoint: checkpoint || '',
        width: Math.round(width),
        height: Math.round(height),
        steps: Math.round(steps),
        cfg: Number(cfg),
        sampler: sampler || 'euler',
        scheduler: scheduler || 'normal',
        seed: finalSeed
      }
    };
  }
}

const NOVELAI_OFFICIAL_BASE = 'https://api.novelai.net';

function novelAiBase(baseURL) {
  const url = String(baseURL || '').trim().replace(/\/+$/, '');
  return url || NOVELAI_OFFICIAL_BASE;
}

function imageMimeOf(bytes) {
  if (bytes.length > 8 && bytes[0] === 0x89 && bytes[1] === 0x50) return 'image/png';
  if (bytes.length > 3 && bytes[0] === 0xff && bytes[1] === 0xd8) return 'image/jpeg';
  if (
    bytes.length > 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45
  ) {
    return 'image/webp';
  }
  return '';
}

async function inflateRaw(bytes) {
  if (typeof DecompressionStream === 'undefined') {
    throw new Error('当前环境不支持 ZIP 解压，无法读取 NovelAI 图片');
  }
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/**
 * NovelAI 的 /ai/generate-image 返回一个 zip，这里取出其中第一张图片。
 */
export async function extractImageFromZip(buffer) {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  const direct = imageMimeOf(bytes);
  if (direct) return { bytes, mime: direct };
  if (bytes.length < 22) throw new Error('NovelAI 返回的数据不完整');

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

  // 中央目录缺失或损坏时，按本地文件头顺序扫描
  const scanLocalEntries = async () => {
    let cursor = 0;
    while (cursor + 30 <= bytes.length) {
      if (view.getUint32(cursor, true) !== 0x04034b50) {
        cursor += 1;
        continue;
      }
      const method = view.getUint16(cursor + 8, true);
      const compressedSize = view.getUint32(cursor + 18, true);
      const nameLen = view.getUint16(cursor + 26, true);
      const extraLen = view.getUint16(cursor + 28, true);
      const name = new TextDecoder().decode(bytes.subarray(cursor + 30, cursor + 30 + nameLen));
      const start = cursor + 30 + nameLen + extraLen;
      if (compressedSize && /\.(png|jpe?g|webp)$/i.test(name)) {
        try {
          const data = bytes.subarray(start, start + compressedSize);
          const raw = method === 0 ? data : await inflateRaw(data);
          const mime = imageMimeOf(raw);
          if (mime) return { bytes: raw, mime };
        } catch {
          /* 单个条目损坏时继续找下一个 */
        }
      }
      cursor = start + compressedSize;
    }
    return null;
  };

  const textHint = () => {
    try {
      const head = new TextDecoder().decode(bytes.subarray(0, 240)).trim();
      if (head && /^[[{]|error|message|html/i.test(head)) return `：${head.slice(0, 200)}`;
    } catch {
      /* ignore */
    }
    return '';
  };

  const min = Math.max(0, bytes.length - 66000);
  let eocd = -1;
  for (let index = bytes.length - 22; index >= min; index -= 1) {
    if (view.getUint32(index, true) === 0x06054b50) {
      eocd = index;
      break;
    }
  }
  if (eocd < 0) {
    const fallback = await scanLocalEntries();
    if (fallback) return fallback;
    throw new Error(
      `NovelAI 返回的不是图片或 zip${textHint() || '，请检查接口地址是否为 NovelAI API'}`
    );
  }

  const total = view.getUint16(eocd + 10, true);
  let offset = view.getUint32(eocd + 16, true);
  for (let index = 0; index < total; index += 1) {
    if (offset + 46 > bytes.length || view.getUint32(offset, true) !== 0x02014b50) break;
    const method = view.getUint16(offset + 10, true);
    const compressedSize = view.getUint32(offset + 20, true);
    const nameLen = view.getUint16(offset + 28, true);
    const extraLen = view.getUint16(offset + 30, true);
    const commentLen = view.getUint16(offset + 32, true);
    const localOffset = view.getUint32(offset + 42, true);
    const name = new TextDecoder().decode(bytes.subarray(offset + 46, offset + 46 + nameLen));
    offset += 46 + nameLen + extraLen + commentLen;
    if (!/\.(png|jpe?g|webp)$/i.test(name)) continue;
    if (localOffset + 30 > bytes.length) continue;
    const localNameLen = view.getUint16(localOffset + 26, true);
    const localExtraLen = view.getUint16(localOffset + 28, true);
    const start = localOffset + 30 + localNameLen + localExtraLen;
    const data = bytes.subarray(start, start + compressedSize);
    try {
      const raw = method === 0 ? data : await inflateRaw(data);
      const mime = imageMimeOf(raw) || 'image/png';
      if (raw.length) return { bytes: raw, mime };
    } catch {
      /* 该条目解压失败时继续找下一个 */
    }
  }

  const fallback = await scanLocalEntries();
  if (fallback) return fallback;
  throw new Error(`NovelAI 返回的压缩包中没有找到图片${textHint() || '，请检查站点是否返回了图片 zip'}`);
}

/** 组装 NovelAI 生图请求体，便于复用与测试。 */
export function buildNovelAiPayload({
  prompt,
  negative = '',
  model = 'nai-diffusion-4-5-full',
  width = 832,
  height = 1216,
  steps = 28,
  scale = 5,
  sampler = 'k_euler_ancestral',
  noise = 'karras',
  cfgRescale = 0,
  ucPreset = 3,
  quality = false,
  variety = false,
  useCoords = false,
  seed = -1,
  prefix = '',
  suffix = ''
} = {}) {
  const input = [String(prefix || '').trim(), String(prompt || '').trim(), String(suffix || '').trim()]
    .filter(Boolean)
    .join(', ');
  const seedNumber = Number(seed);
  const finalSeed =
    Number.isFinite(seedNumber) && seedNumber >= 0
      ? Math.floor(seedNumber)
      : Math.floor(Math.random() * 2 ** 32);
  const parameters = {
    params_version: 3,
    width: Math.round(width),
    height: Math.round(height),
    scale: Number(scale) || 5,
    sampler: sampler || 'k_euler_ancestral',
    steps: Math.round(steps) || 28,
    n_samples: 1,
    ucPreset: Math.min(3, Math.max(0, Math.round(Number(ucPreset) || 0))),
    qualityToggle: Boolean(quality),
    dynamic_thresholding: false,
    controlnet_strength: 1,
    legacy: false,
    add_original_image: false,
    cfg_rescale: Math.min(1, Math.max(0, Number(cfgRescale) || 0)),
    noise_schedule: noise || 'karras',
    negative_prompt: String(negative || ''),
    seed: finalSeed,
    sm: false,
    sm_dyn: false,
    use_coords: Boolean(useCoords)
  };
  // 多样性为新版接口的可选开关，未开启时不传，避免旧后端不识别
  if (variety) parameters.variety_boost = 1;
  if (/^nai-diffusion-4/.test(model)) {
    parameters.v4_prompt = {
      caption: { base_caption: input, char_captions: [] },
      use_coords: Boolean(useCoords),
      use_order: true
    };
    parameters.v4_negative_prompt = {
      caption: { base_caption: String(negative || ''), char_captions: [] },
      legacy_uc: false
    };
  }
  return { input, model, action: 'generate', parameters, seed: finalSeed };
}

export async function generateNovelAIImage({
  baseURL,
  apiKey,
  model = 'nai-diffusion-4-5-full',
  prompt,
  negative = '',
  prefix = '',
  suffix = '',
  width = 832,
  height = 1216,
  steps = 28,
  cfg = 5,
  sampler = 'k_euler_ancestral',
  noise = 'karras',
  cfgRescale = 0,
  ucPreset = 3,
  quality = false,
  variety = false,
  useCoords = false,
  seed,
  signal,
  onProgress,
  fetchImpl = fetch
} = {}) {
  if (!apiKey) throw new Error('尚未配置 NovelAI API Key');
  if (!String(prompt || '').trim()) throw new Error('生图提示词不能为空');
  const base = novelAiBase(baseURL);
  const payload = buildNovelAiPayload({
    prompt,
    negative,
    model,
    width,
    height,
    steps,
    scale: cfg,
    sampler,
    noise,
    cfgRescale,
    ucPreset,
    quality,
    variety,
    useCoords,
    seed,
    prefix,
    suffix
  });

  onProgress?.({ stage: 'request', text: '正在请求 NovelAI 生图……' });
  const res = await fetchImpl(`${base}/ai/generate-image`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: '*/*',
      Authorization: `Bearer ${apiKey}`
    },
    body: JSON.stringify({
      input: payload.input,
      model: payload.model,
      action: payload.action,
      parameters: payload.parameters
    }),
    binary: true,
    signal
  });

  if (!res.ok) {
    let detail = '';
    try {
      detail = await res.text();
    } catch {
      /* ignore */
    }
    let message = truncate(detail, 300);
    try {
      const parsed = JSON.parse(detail);
      message = parsed?.message || parsed?.error?.message || message;
    } catch {
      /* 非 JSON 直接截断 */
    }
    throw new Error(`NovelAI 生图失败（HTTP ${res.status}）${message ? `：${message}` : ''}`);
  }

  onProgress?.({ stage: 'decoding', text: '正在解析 NovelAI 图片……' });
  const buffer = new Uint8Array(await res.arrayBuffer());
  const image = await extractImageFromZip(buffer);
  const base64 = bytesToBase64(image.bytes);
  return {
    base64,
    mime: image.mime,
    dataUrl: `data:${image.mime};base64,${base64}`,
    provider: 'novelai',
    seed: payload.seed,
    prompt: payload.input,
    negative: String(negative || ''),
    params: {
      model,
      width: Math.round(width),
      height: Math.round(height),
      steps: Math.round(steps),
      scale: Number(cfg),
      sampler: sampler || 'k_euler_ancestral',
      seed: payload.seed
    }
  };
}

export async function generateImage({ provider, ...options }) {
  if (provider === 'comfyui') return generateComfyUIImage(options);
  if (provider === 'novelai') return generateNovelAIImage(options);
  return generateOpenAIImage(options);
}

/** 同一场景连续生成多个方案；固定种子按序号递增，避免得到完全相同的图片。 */
export async function generateImageBatch(
  { provider, count = 1, ...options },
  generate = generateImage
) {
  const total = Math.min(4, Math.max(1, Math.round(Number(count) || 1)));
  const images = [];
  const seed = Number(options.seed);
  for (let index = 0; index < total; index += 1) {
    const itemSeed =
      Number.isFinite(seed) && seed >= 0 ? Math.floor(seed) + index : options.seed;
    const result = await generate({
      provider,
      ...options,
      seed: itemSeed,
      onProgress: (info) => {
        options.onProgress?.({
          ...info,
          current: index + 1,
          total,
          text: total > 1 ? `第 ${index + 1}/${total} 张 · ${info.text || '生成中……'}` : info.text
        });
      }
    });
    images.push(result);
  }
  return { ...images[0], images, count: images.length };
}
