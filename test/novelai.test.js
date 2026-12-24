import test from 'node:test';
import assert from 'node:assert/strict';
import { deflateRawSync } from 'node:zlib';
import {
  buildNovelAiPayload,
  extractImageFromZip,
  generateNovelAIImage
} from '../src/main/image.js';

const PNG_BYTES = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d
]);

function makeZip(name, data, method) {
  const nameBytes = new TextEncoder().encode(name);
  const compressed = method === 8 ? new Uint8Array(deflateRawSync(data)) : data;
  const local = new Uint8Array(30 + nameBytes.length + compressed.length);
  const localView = new DataView(local.buffer);
  localView.setUint32(0, 0x04034b50, true);
  localView.setUint16(4, 20, true);
  localView.setUint16(8, method, true);
  localView.setUint32(18, compressed.length, true);
  localView.setUint32(22, data.length, true);
  localView.setUint16(26, nameBytes.length, true);
  local.set(nameBytes, 30);
  local.set(compressed, 30 + nameBytes.length);

  const central = new Uint8Array(46 + nameBytes.length);
  const centralView = new DataView(central.buffer);
  centralView.setUint32(0, 0x02014b50, true);
  centralView.setUint16(4, 20, true);
  centralView.setUint16(6, 20, true);
  centralView.setUint16(10, method, true);
  centralView.setUint32(20, compressed.length, true);
  centralView.setUint32(24, data.length, true);
  centralView.setUint16(28, nameBytes.length, true);
  centralView.setUint32(42, 0, true);
  central.set(nameBytes, 46);

  const eocd = new Uint8Array(22);
  const eocdView = new DataView(eocd.buffer);
  eocdView.setUint32(0, 0x06054b50, true);
  eocdView.setUint16(8, 1, true);
  eocdView.setUint16(10, 1, true);
  eocdView.setUint32(12, central.length, true);
  eocdView.setUint32(16, local.length, true);

  const out = new Uint8Array(local.length + central.length + eocd.length);
  out.set(local, 0);
  out.set(central, local.length);
  out.set(eocd, local.length + central.length);
  return out;
}

test('NovelAI 请求体拼接固定前后置提示词', () => {
  const payload = buildNovelAiPayload({
    prompt: '白衣修士',
    negative: 'lowres',
    prefix: '1.2::artist:test::',
    suffix: 'best quality',
    seed: 12,
    width: 832,
    height: 1216,
    steps: 28,
    scale: 5
  });
  assert.equal(payload.input, '1.2::artist:test::, 白衣修士, best quality');
  assert.equal(payload.model, 'nai-diffusion-4-5-full');
  assert.equal(payload.action, 'generate');
  assert.equal(payload.parameters.seed, 12);
  assert.equal(payload.parameters.width, 832);
  assert.equal(payload.parameters.height, 1216);
  assert.equal(payload.parameters.steps, 28);
  assert.equal(payload.parameters.scale, 5);
  assert.equal(payload.parameters.negative_prompt, 'lowres');
  assert.equal(payload.parameters.v4_prompt.caption.base_caption, payload.input);
  assert.equal(payload.parameters.v4_negative_prompt.caption.base_caption, 'lowres');
});

test('NovelAI 高级参数写入请求体', () => {
  const payload = buildNovelAiPayload({
    prompt: '云海',
    noise: 'native',
    cfgRescale: 0.05,
    ucPreset: 1,
    quality: true,
    variety: true,
    useCoords: true
  });
  assert.equal(payload.parameters.noise_schedule, 'native');
  assert.equal(payload.parameters.cfg_rescale, 0.05);
  assert.equal(payload.parameters.ucPreset, 1);
  assert.equal(payload.parameters.qualityToggle, true);
  assert.equal(payload.parameters.variety_boost, 1);
  assert.equal(payload.parameters.use_coords, true);
  assert.equal(payload.parameters.v4_prompt.use_coords, true);
});

test('默认不传多样性开关，参数为保守值', () => {
  const payload = buildNovelAiPayload({ prompt: '云海' });
  assert.equal(payload.parameters.noise_schedule, 'karras');
  assert.equal(payload.parameters.cfg_rescale, 0);
  assert.equal(payload.parameters.ucPreset, 3);
  assert.equal(payload.parameters.qualityToggle, false);
  assert.equal(payload.parameters.variety_boost, undefined);
  assert.equal(payload.parameters.use_coords, false);
});

test('V3 模型不带 v4 提示词结构，未指定种子时随机', () => {  const payload = buildNovelAiPayload({ prompt: '云海', model: 'nai-diffusion-3', seed: -1 });
  assert.equal(payload.parameters.v4_prompt, undefined);
  assert.ok(payload.parameters.seed >= 0);
  assert.equal(payload.input, '云海');
});

test('zip 内不再压缩的图片可直接取出', async () => {
  const zip = makeZip('image_0.png', PNG_BYTES, 0);
  const result = await extractImageFromZip(zip);
  assert.equal(result.mime, 'image/png');
  assert.deepEqual([...result.bytes], [...PNG_BYTES]);
});

test('zip 内 deflate 压缩的图片可解压取出', async () => {
  const zip = makeZip('image_1.png', PNG_BYTES, 8);
  const result = await extractImageFromZip(zip);
  assert.equal(result.mime, 'image/png');
  assert.deepEqual([...result.bytes], [...PNG_BYTES]);
});

test('非 zip 的 PNG 直接返回，非法数据报错', async () => {
  const direct = await extractImageFromZip(PNG_BYTES);
  assert.equal(direct.mime, 'image/png');
  await assert.rejects(() => extractImageFromZip(new Uint8Array([1, 2, 3, 4, 5])), /NovelAI/);
});

test('NovelAI 生图走 /ai/generate-image 并返回 dataUrl', async () => {
  const zip = makeZip('image_0.png', PNG_BYTES, 0);
  let captured = null;
  const result = await generateNovelAIImage({
    baseURL: 'https://dangao.iisbo.com/',
    apiKey: 'tok-1',
    prompt: '云海飞舟',
    negative: 'lowres',
    model: 'nai-diffusion-4-5-full',
    width: 832,
    height: 1216,
    steps: 28,
    cfg: 5,
    sampler: 'k_euler_ancestral',
    seed: 7,
    prefix: 'cinematic',
    suffix: 'best quality',
    fetchImpl: async (url, options) => {
      captured = { url, options };
      return { ok: true, arrayBuffer: async () => zip.buffer };
    }
  });

  assert.equal(captured.url, 'https://dangao.iisbo.com/ai/generate-image');
  assert.equal(captured.options.headers.Authorization, 'Bearer tok-1');
  const body = JSON.parse(captured.options.body);
  assert.equal(body.model, 'nai-diffusion-4-5-full');
  assert.equal(body.input, 'cinematic, 云海飞舟, best quality');
  assert.equal(body.parameters.sampler, 'k_euler_ancestral');
  assert.equal(result.provider, 'novelai');
  assert.equal(result.seed, 7);
  assert.equal(result.prompt, 'cinematic, 云海飞舟, best quality');
  assert.equal(result.negative, 'lowres');
  assert.equal(result.params.model, 'nai-diffusion-4-5-full');
  assert.equal(result.params.sampler, 'k_euler_ancestral');
  assert.equal(result.params.seed, 7);
  assert.match(result.dataUrl, /^data:image\/png;base64,/);
});

test('缺少中央目录的 zip 也能按本地文件头取出图片', async () => {
  const nameBytes = new TextEncoder().encode('image_0.png');
  const local = new Uint8Array(30 + nameBytes.length + PNG_BYTES.length);
  const view = new DataView(local.buffer);
  view.setUint32(0, 0x04034b50, true);
  view.setUint16(4, 20, true);
  view.setUint16(8, 0, true);
  view.setUint32(18, PNG_BYTES.length, true);
  view.setUint32(22, PNG_BYTES.length, true);
  view.setUint16(26, nameBytes.length, true);
  local.set(nameBytes, 30);
  local.set(PNG_BYTES, 30 + nameBytes.length);

  const result = await extractImageFromZip(local);
  assert.equal(result.mime, 'image/png');
  assert.deepEqual([...result.bytes], [...PNG_BYTES]);
});

test('接口返回文本时错误信息带上原文片段', async () => {
  const text = new TextEncoder().encode('{"error":"bad token","detail":"unauthorized"}');
  await assert.rejects(() => extractImageFromZip(text), /bad token/);
});

test('NovelAI 缺少密钥或提示词时报错', async () => {
  await assert.rejects(
    () => generateNovelAIImage({ apiKey: '', prompt: '云海' }),
    /NovelAI API Key/
  );
  await assert.rejects(
    () => generateNovelAIImage({ apiKey: 'tok', prompt: '' }),
    /提示词不能为空/
  );
});
