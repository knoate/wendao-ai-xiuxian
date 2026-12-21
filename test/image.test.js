import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildComfyWorkflow,
  fetchComfyOptions,
  generateOpenAIImage,
  generateComfyUIImage,
  generateImageBatch,
  DEFAULT_COMFY_WORKFLOW
} from '../src/main/image.js';

test('批量生图按数量逐张生成并递增固定种子', async () => {
  const calls = [];
  const progress = [];
  const result = await generateImageBatch(
    {
      provider: 'comfyui',
      count: 3,
      seed: 40,
      prompt: '云海',
      onProgress: (info) => progress.push(info)
    },
    async (options) => {
      calls.push(options);
      options.onProgress?.({ text: '排队中' });
      return { dataUrl: `data:image/png;base64,${calls.length}`, provider: 'comfyui', seed: options.seed };
    }
  );

  assert.equal(calls.length, 3);
  assert.deepEqual(calls.map((call) => call.seed), [40, 41, 42]);
  assert.equal(result.count, 3);
  assert.equal(result.images.length, 3);
  assert.equal(result.dataUrl, result.images[0].dataUrl);
  assert.deepEqual(progress.map((item) => item.current), [1, 2, 3]);
  assert.ok(progress.every((item) => item.total === 3));
});

test('批量生图数量限制在一至四张', async () => {
  const run = async (count) => {
    let calls = 0;
    await generateImageBatch({ provider: 'openai', count }, async () => {
      calls += 1;
      return { dataUrl: 'data:image/png;base64,x', provider: 'openai' };
    });
    return calls;
  };
  assert.equal(await run(0), 1);
  assert.equal(await run(99), 4);
});

test('工作流占位符替换为正确类型', () => {
  const workflow = buildComfyWorkflow('', {
    PROMPT: '水墨仙山',
    NEGATIVE: '低质量',
    WIDTH: 512,
    HEIGHT: 384,
    STEPS: 24,
    CFG: 6.5,
    SEED: 12345,
    CHECKPOINT: 'sd.safetensors'
  });
  assert.equal(workflow['3'].inputs.seed, 12345);
  assert.equal(workflow['3'].inputs.steps, 24);
  assert.equal(workflow['3'].inputs.cfg, 6.5);
  assert.equal(workflow['4'].inputs.ckpt_name, 'sd.safetensors');
  assert.equal(workflow['5'].inputs.width, 512);
  assert.equal(workflow['6'].inputs.text, '水墨仙山');
  assert.equal(workflow['7'].inputs.text, '低质量');
});

test('兼容常见 ComfyUI 工作流的 %key% 占位符', () => {
  const template = JSON.stringify({
    3: {
      class_type: 'KSampler',
      inputs: {
        seed: '%seed%',
        steps: '%steps%',
        cfg: '%cfg_scale%',
        sampler_name: '%sampler_name%',
        scheduler: '%scheduler%'
      }
    },
    4: { class_type: 'CheckpointLoaderSimple', inputs: { ckpt_name: '%MODEL_NAME%' } },
    6: { class_type: 'CLIPTextEncode', inputs: { text: '前缀 %prompt% 后缀' } },
    7: { class_type: 'CLIPTextEncode', inputs: { text: '%negative_prompt%' } },
    8: { class_type: 'VAELoader', inputs: { vae_name: '%vae%' } },
    9: { class_type: 'CLIPLoader', inputs: { clip_name: '%clip%' } }
  });
  const workflow = buildComfyWorkflow(template, {
    PROMPT: '云海翻涌',
    NEGATIVE: '低质量',
    WIDTH: 512,
    HEIGHT: 384,
    STEPS: 24,
    CFG: 6.5,
    SEED: 12345,
    CHECKPOINT: 'sd.safetensors',
    SAMPLER: 'dpmpp_2m',
    SCHEDULER: 'karras',
    VAE: 'vae.safetensors',
    CLIP: 'clip.safetensors'
  });
  assert.equal(workflow['3'].inputs.seed, 12345);
  assert.equal(workflow['3'].inputs.steps, 24);
  assert.equal(workflow['3'].inputs.cfg, 6.5);
  assert.equal(workflow['3'].inputs.sampler_name, 'dpmpp_2m');
  assert.equal(workflow['3'].inputs.scheduler, 'karras');
  assert.equal(workflow['4'].inputs.ckpt_name, 'sd.safetensors');
  assert.equal(workflow['6'].inputs.text, '前缀 云海翻涌 后缀');
  assert.equal(workflow['7'].inputs.text, '低质量');
  assert.equal(workflow['8'].inputs.vae_name, 'vae.safetensors');
  assert.equal(workflow['9'].inputs.clip_name, 'clip.safetensors');
});

test('空工作流使用内置模板，非法 JSON 报错', () => {
  const workflow = buildComfyWorkflow('', { PROMPT: 'x' });
  assert.ok(workflow['3']);
  assert.deepEqual(Object.keys(DEFAULT_COMFY_WORKFLOW).sort(), Object.keys(workflow).sort());
  assert.throws(() => buildComfyWorkflow('{oops}', {}), /合法 JSON/);
});

test('OpenAI 生图解析 b64_json', async () => {
  const calls = [];
  const fake = async (url, options) => {
    calls.push({ url, body: JSON.parse(options.body), auth: options.headers.Authorization });
    return {
      ok: true,
      status: 200,
      json: async () => ({ data: [{ b64_json: Buffer.from('png-data').toString('base64') }] })
    };
  };
  const result = await generateOpenAIImage({
    baseURL: 'https://api.example.com/v1',
    apiKey: 'sk-img',
    model: 'gpt-image-1',
    prompt: '仙山',
    size: '1024x1024',
    fetchImpl: fake
  });
  assert.equal(result.provider, 'openai');
  assert.equal(result.mime, 'image/png');
  assert.ok(result.dataUrl.startsWith('data:image/png;base64,'));
  assert.equal(calls[0].url, 'https://api.example.com/v1/images/generations');
  assert.equal(calls[0].auth, 'Bearer sk-img');
});

test('OpenAI 生图遇到 response_format 不兼容时自动重试', async () => {
  let count = 0;
  const bodies = [];
  const fake = async (url, options) => {
    count += 1;
    bodies.push(JSON.parse(options.body));
    if (count === 1) {
      return {
        ok: false,
        status: 400,
        text: async () => 'Unknown parameter: response_format'
      };
    }
    return {
      ok: true,
      status: 200,
      json: async () => ({ data: [{ b64_json: 'YWJj' }] })
    };
  };
  const result = await generateOpenAIImage({
    baseURL: 'https://api.example.com/v1',
    apiKey: 'k',
    prompt: 'x',
    fetchImpl: fake
  });
  assert.equal(count, 2);
  assert.ok('response_format' in bodies[0]);
  assert.ok(!('response_format' in bodies[1]));
  assert.ok(result.dataUrl.endsWith('YWJj'));
});

test('OpenAI 生图支持返回 url 后下载', async () => {
  const fake = async (url) => {
    if (url.includes('/images/generations')) {
      return { ok: true, status: 200, json: async () => ({ data: [{ url: 'https://cdn.example.com/a.png' }] }) };
    }
    return {
      ok: true,
      status: 200,
      headers: { get: () => 'image/jpeg' },
      arrayBuffer: async () => Uint8Array.from([1, 2, 3]).buffer
    };
  };
  const result = await generateOpenAIImage({
    baseURL: 'https://api.example.com/v1',
    apiKey: 'k',
    prompt: 'x',
    fetchImpl: fake
  });
  assert.equal(result.mime, 'image/jpeg');
  assert.equal(result.base64, Buffer.from([1, 2, 3]).toString('base64'));
});

test('读取 ComfyUI 的模型、采样器、VAE 与 CLIP 列表', async () => {
  const fake = async (url) => {
    assert.match(url, /\/object_info$/);
    return {
      ok: true,
      status: 200,
      json: async () => ({
        CheckpointLoaderSimple: {
          input: { required: { ckpt_name: [['a.safetensors', 'b.safetensors']] } }
        },
        KSampler: {
          input: {
            required: {
              sampler_name: [['euler', 'dpmpp_2m']],
              scheduler: [['normal', 'karras']]
            }
          }
        },
        VAELoader: { input: { required: { vae_name: [['vae.safetensors']] } } },
        CLIPLoader: { input: { required: { clip_name: [['clip.safetensors']] } } }
      })
    };
  };
  const options = await fetchComfyOptions({ baseURL: 'http://127.0.0.1:8188', fetchImpl: fake });
  assert.deepEqual(options.checkpoints, ['a.safetensors', 'b.safetensors']);
  assert.deepEqual(options.samplers, ['euler', 'dpmpp_2m']);
  assert.deepEqual(options.schedulers, ['normal', 'karras']);
  assert.deepEqual(options.vaes, ['vae.safetensors']);
  assert.deepEqual(options.clips, ['clip.safetensors']);
});

test('ComfyUI 提交、轮询并取回图片', async () => {
  let submitted = null;
  let historyCalls = 0;
  const fake = async (url, options = {}) => {
    if (url.endsWith('/prompt')) {
      submitted = JSON.parse(options.body);
      return { ok: true, status: 200, json: async () => ({ prompt_id: 'p1' }) };
    }
    if (url.includes('/history/')) {
      historyCalls += 1;
      if (historyCalls === 1) return { ok: true, status: 200, json: async () => ({}) };
      return {
        ok: true,
        status: 200,
        json: async () => ({
          p1: { status: { status_str: 'success' }, outputs: { 9: { images: [{ filename: 'a.png', subfolder: '', type: 'output' }] } } }
        })
      };
    }
    if (url.includes('/view?')) {
      return {
        ok: true,
        status: 200,
        headers: { get: () => 'image/png' },
        arrayBuffer: async () => Uint8Array.from([9, 8, 7]).buffer
      };
    }
    throw new Error(`unexpected ${url}`);
  };

  const progress = [];
  const result = await generateComfyUIImage({
    baseURL: 'http://127.0.0.1:8188',
    prompt: '云海',
    negative: '低质量',
    width: 512,
    height: 512,
    steps: 12,
    cfg: 5.5,
    sampler: 'dpmpp_2m',
    scheduler: 'karras',
    checkpoint: 'ckpt.safetensors',
    workflow: '',
    seed: 42,
    fetchImpl: fake,
    pollIntervalMs: 1,
    onProgress: (info) => progress.push(info.stage)
  });

  assert.equal(result.provider, 'comfyui');
  assert.equal(result.seed, 42);
  assert.equal(submitted.prompt['3'].inputs.seed, 42);
  assert.equal(submitted.prompt['3'].inputs.sampler_name, 'dpmpp_2m');
  assert.equal(submitted.prompt['3'].inputs.scheduler, 'karras');
  assert.equal(submitted.prompt['6'].inputs.text, '云海');
  assert.equal(submitted.prompt['7'].inputs.text, '低质量');
  assert.ok(progress.includes('queued'));
  assert.ok(progress.includes('running'));
  assert.ok(result.dataUrl.startsWith('data:image/png;base64,'));
});
