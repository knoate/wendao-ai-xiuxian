import { randomUUID } from 'node:crypto';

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
    const buffer = Buffer.from(await imageRes.arrayBuffer());
    base64 = buffer.toString('base64');
    mime = imageRes.headers.get('content-type') || 'image/png';
  }

  if (!base64) throw new Error('生图接口未返回图片数据');
  return { base64, mime, dataUrl: `data:${mime};base64,${base64}`, provider: 'openai' };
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
    const buffer = Buffer.from(await imageRes.arrayBuffer());
    const mime = imageRes.headers.get('content-type') || 'image/png';
    const base64 = buffer.toString('base64');
    return { base64, mime, dataUrl: `data:${mime};base64,${base64}`, provider: 'comfyui', seed: finalSeed };
  }
}

export async function generateImage({ provider, ...options }) {
  if (provider === 'comfyui') return generateComfyUIImage(options);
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
