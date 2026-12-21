import test from 'node:test';
import assert from 'node:assert/strict';
import {
  autoFillWorkflowPlaceholders,
  layoutWorkflow,
  parseWorkflowGraph,
  placeholderForInput
} from '../src/renderer/js/game/comfy-workflow.js';

function sampleWorkflow() {
  return {
    3: {
      class_type: 'KSampler',
      _meta: { title: '采样器' },
      inputs: {
        seed: 123,
        steps: 20,
        cfg: 7,
        sampler_name: 'euler',
        scheduler: 'normal',
        denoise: 1,
        model: ['4', 0],
        positive: ['6', 0],
        negative: ['7', 0],
        latent_image: ['5', 0]
      }
    },
    4: {
      class_type: 'CheckpointLoaderSimple',
      inputs: { ckpt_name: 'model.safetensors' }
    },
    5: {
      class_type: 'EmptyLatentImage',
      inputs: { width: 512, height: 768, batch_size: 1 }
    },
    6: { class_type: 'CLIPTextEncode', inputs: { text: '正面', clip: ['8', 0] } },
    7: { class_type: 'CLIPTextEncode', inputs: { text: '负面', clip: ['8', 0] } },
    8: { class_type: 'CLIPLoader', inputs: { clip_name: 'clip.safetensors' } },
    9: { class_type: 'VAELoader', inputs: { vae_name: 'vae.safetensors' } }
  };
}

test('简易修改：自动替换常用输入为占位符，保留连接与其余字段', () => {
  const result = JSON.parse(autoFillWorkflowPlaceholders(JSON.stringify(sampleWorkflow())));
  assert.equal(result['3'].inputs.seed, '%seed%');
  assert.equal(result['3'].inputs.steps, '%steps%');
  assert.equal(result['3'].inputs.cfg, '%cfg_scale%');
  assert.equal(result['3'].inputs.sampler_name, '%sampler_name%');
  assert.equal(result['3'].inputs.scheduler, '%scheduler%');
  assert.equal(result['3'].inputs.denoise, 1);
  assert.deepEqual(result['3'].inputs.model, ['4', 0]);
  assert.deepEqual(result['3'].inputs.positive, ['6', 0]);
  assert.equal(result['4'].inputs.ckpt_name, '%MODEL_NAME%');
  assert.equal(result['5'].inputs.width, '%width%');
  assert.equal(result['5'].inputs.height, '%height%');
  assert.equal(result['5'].inputs.batch_size, 1);
  assert.equal(result['6'].inputs.text, '%prompt%');
  assert.equal(result['7'].inputs.text, '%negative_prompt%');
  assert.equal(result['8'].inputs.clip_name, '%clip%');
  assert.equal(result['9'].inputs.vae_name, '%vae%');
});

test('简易修改：空工作流或非法 JSON 给出明确错误', () => {
  assert.throws(() => autoFillWorkflowPlaceholders(''), /工作流为空/);
  assert.throws(() => autoFillWorkflowPlaceholders('{ bad json'), /JSON 格式不正确/);
  assert.throws(() => autoFillWorkflowPlaceholders('[]'), /JSON 对象/);
});

test('工作流图：提取节点、标题与有效连接', () => {
  const graph = parseWorkflowGraph(JSON.stringify(sampleWorkflow()));
  assert.equal(graph.nodes.length, 7);
  assert.equal(graph.nodes.find((node) => node.id === '3').title, '采样器');
  assert.equal(graph.connections.length, 6);
  const model = graph.connections.find(
    (connection) => connection.to === '3' && connection.toInput === 'model'
  );
  assert.deepEqual(model, { from: '4', fromOutput: 0, to: '3', toInput: 'model' });
  const invalid = JSON.stringify({
    1: { class_type: 'A', inputs: { model: ['missing', 0] } }
  });
  assert.equal(parseWorkflowGraph(invalid).connections.length, 0);
});

test('工作流布局：按依赖层级从左到右排列', () => {
  const graph = parseWorkflowGraph(JSON.stringify(sampleWorkflow()));
  const layout = layoutWorkflow(graph.nodes, graph.connections);
  assert.ok(layout.positions['4'].x < layout.positions['3'].x);
  assert.ok(layout.positions['8'].x < layout.positions['6'].x);
  assert.equal(layout.levelOf['4'], 0);
  assert.ok(layout.levelOf['6'] > 0);
  assert.ok(layout.levelOf['3'] > 0);
  assert.ok(layout.width > layout.nodeWidth);
  assert.ok(layout.height > layout.nodeHeight);
});

test('占位符映射：常见节点输入', () => {
  assert.equal(placeholderForInput('seed'), '%seed%');
  assert.equal(placeholderForInput('noise_seed'), '%seed%');
  assert.equal(placeholderForInput('steps'), '%steps%');
  assert.equal(placeholderForInput('cfg'), '%cfg_scale%');
  assert.equal(placeholderForInput('ckpt_name'), '%MODEL_NAME%');
  assert.equal(placeholderForInput('clip_name1'), '%clip%');
  assert.equal(placeholderForInput('positive'), '%prompt%');
  assert.equal(placeholderForInput('negative'), '%negative_prompt%');
  assert.equal(placeholderForInput('vae'), '%vae%');
  assert.equal(placeholderForInput('filename_prefix'), '');
});
