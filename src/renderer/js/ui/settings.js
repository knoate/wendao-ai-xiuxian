import { el, clear } from '../util/dom.js';
import { uid } from '../util/id.js';
import { getApi } from '../core/api.js';
import { DEFAULT_CHOICE_PROMPT } from '../game/prompt.js';
import {
  autoFillWorkflowPlaceholders,
  parseWorkflowGraph
} from '../game/comfy-workflow.js';
import { openModal, toast, forceClose, confirmDialog } from './modal.js';
import { openWorkflowEditor } from './workflow-viz.js';
import { openLlmLog } from './llm-log.js';

const SAMPLE_COMFY_WORKFLOW = {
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
  4: { class_type: 'CheckpointLoaderSimple', inputs: { ckpt_name: '{{CHECKPOINT}}' } },
  5: { class_type: 'EmptyLatentImage', inputs: { width: '{{WIDTH}}', height: '{{HEIGHT}}', batch_size: 1 } },
  6: { class_type: 'CLIPTextEncode', inputs: { text: '{{PROMPT}}', clip: ['4', 1] } },
  7: { class_type: 'CLIPTextEncode', inputs: { text: '{{NEGATIVE}}', clip: ['4', 1] } },
  8: { class_type: 'VAEDecode', inputs: { samples: ['3', 0], vae: ['4', 2] } },
  9: { class_type: 'SaveImage', inputs: { filename_prefix: 'wendao', images: ['8', 0] } }
};

export async function openSettings({ onSaved } = {}) {
  const api = getApi();
  const [info, settings] = await Promise.all([api.appInfo(), api.settings.get()]);
  let dataInfo = null;
  try {
    dataInfo = await api.data.info();
  } catch {
    dataInfo = null;
  }

  const baseURL = el('input', {
    class: 'input',
    id: 'settings-base-url',
    type: 'text',
    value: settings.baseURL
  });
  const model = el('input', {
    class: 'input',
    id: 'settings-model',
    type: 'text',
    value: settings.model,
    list: 'model-options'
  });
  const modelOptions = el('datalist', { id: 'model-options' });
  const fetchModelsBtn = el(
    'button',
    { class: 'ghost', id: 'settings-fetch-models' },
    '拉取模型'
  );
  const modelStatus = el('div', { class: 'field-hint', id: 'settings-model-status' }, '可从接口拉取可用模型列表。');
  const apiKey = el('input', {
    class: 'input',
    id: 'settings-api-key',
    type: 'password',
    placeholder: settings.hasKey ? `已保存 ${settings.keyHint}（留空则不修改）` : 'sk-...'
  });
  const temperature = el('input', {
    class: 'input',
    id: 'settings-temperature',
    type: 'number',
    step: '0.05',
    min: '0',
    max: '2',
    value: settings.gen.temperature ?? 0.9
  });
  const topP = el('input', {
    class: 'input',
    id: 'settings-top-p',
    type: 'number',
    step: '0.05',
    min: '0',
    max: '1',
    value: settings.gen.topP ?? 1
  });
  const maxTokens = el('input', {
    class: 'input',
    id: 'settings-max-tokens',
    type: 'number',
    step: '50',
    min: '128',
    max: '8000',
    value: settings.gen.maxTokens ?? 1200
  });
  const choicePrompt = el('textarea', {
    class: 'input',
    id: 'settings-choice-prompt',
    rows: '3',
    placeholder: DEFAULT_CHOICE_PROMPT
  });
  choicePrompt.value = settings.gen?.choicePrompt || '';

  const summaryCfg = settings.summary || {};
  const summaryEnabled = el('input', { type: 'checkbox', id: 'settings-summary-enabled' });
  summaryEnabled.checked = summaryCfg.enabled !== false;
  const summaryBase = el('input', {
    class: 'input',
    id: 'settings-summary-base',
    type: 'text',
    value: summaryCfg.baseURL || '',
    placeholder: '留空则跟随叙事模型'
  });
  const summaryModel = el('input', {
    class: 'input',
    id: 'settings-summary-model',
    type: 'text',
    value: summaryCfg.model || '',
    placeholder: '留空则跟随叙事模型'
  });
  const summaryKey = el('input', {
    class: 'input',
    id: 'settings-summary-key',
    type: 'password',
    placeholder: summaryCfg.hasKey ? `已保存 ${summaryCfg.keyHint}（留空则不修改）` : '可选：留空则复用叙事密钥'
  });

  const updateCfg = settings.update || {};
  const updateEnabled = el('input', { type: 'checkbox', id: 'settings-update-enabled' });
  updateEnabled.checked = updateCfg.enabled !== false;
  const updateURL = el('input', {
    class: 'input',
    id: 'settings-update-url',
    type: 'text',
    value: updateCfg.checkURL || '',
    placeholder: 'https://example.com/wendao-latest.json'
  });

  const readingCfg = settings.reading || {};
  const readingFont = el(
    'select',
    { class: 'input', id: 'settings-reading-font' },
    el('option', { value: 'small' }, '小'),
    el('option', { value: 'medium' }, '中'),
    el('option', { value: 'large' }, '大')
  );
  readingFont.value = readingCfg.fontSize || 'medium';
  const readingLine = el(
    'select',
    { class: 'input', id: 'settings-reading-line' },
    el('option', { value: 'compact' }, '紧凑'),
    el('option', { value: 'normal' }, '标准'),
    el('option', { value: 'loose' }, '宽松')
  );
  readingLine.value = readingCfg.lineHeight || 'normal';
  const readingWidth = el(
    'select',
    { class: 'input', id: 'settings-reading-width' },
    el('option', { value: 'narrow' }, '窄'),
    el('option', { value: 'normal' }, '中'),
    el('option', { value: 'wide' }, '宽')
  );
  readingWidth.value = readingCfg.width || 'normal';
  const readingTheme = el(
    'select',
    { class: 'input', id: 'settings-reading-theme' },
    el('option', { value: 'ink' }, '墨夜'),
    el('option', { value: 'amber' }, '暖褐')
  );
  readingTheme.value = readingCfg.theme || 'ink';
  const readingBackground = el(
    'select',
    { class: 'input', id: 'settings-reading-bg' },
    el('option', { value: 'ink' }, '墨夜'),
    el('option', { value: 'paper' }, '宣纸'),
    el('option', { value: 'jade' }, '青竹'),
    el('option', { value: 'sunset' }, '落霞')
  );
  readingBackground.value = readingCfg.background || 'ink';
  const readingMotion = el('input', { type: 'checkbox', id: 'settings-reading-motion' });
  readingMotion.checked = Boolean(readingCfg.reduceMotion);
  const updateStatus = el(
    'div',
    { class: 'field-hint', id: 'settings-update-status' },
    updateCfg.checkURL ? '启动时会自动检查更新。' : '填写更新源地址后，启动时自动检查更新。'
  );
  const updateActions = el('div', { class: 'inline-row', id: 'settings-update-actions' });
  const checkUpdateBtn = el(
    'button',
    {
      class: 'ghost',
      id: 'settings-check-update',
      onclick: async () => {
        checkUpdateBtn.disabled = true;
        updateActions.replaceChildren();
        updateStatus.className = 'field-hint';
        updateStatus.textContent = '正在检查更新……';
        try {
          const result = await api.update.check(updateURL.value.trim());
          if (!result.ok) {
            updateStatus.className = 'field-hint error';
            updateStatus.textContent = result.error || '检查更新失败。';
            return;
          }
          if (!result.hasUpdate) {
            updateStatus.className = 'field-hint ok';
            updateStatus.textContent = `已是最新版本 v${result.currentVersion}。`;
            return;
          }
          updateStatus.className = 'field-hint ok';
          updateStatus.textContent = `发现新版本 v${result.version}（当前 v${
            result.currentVersion
          }）${result.notes ? `：${result.notes.slice(0, 100)}` : ''}`;
          if (result.canDownload) {
            const downloadBtn = el(
              'button',
              {
                class: 'primary',
                onclick: async () => {
                  downloadBtn.disabled = true;
                  updateStatus.textContent = '正在下载更新……';
                  const downloaded = await api.update.download({
                    url: result.downloadUrl,
                    version: result.version
                  });
                  if (!downloaded.ok) {
                    updateStatus.className = 'field-hint error';
                    updateStatus.textContent = downloaded.error || '下载失败。';
                    downloadBtn.disabled = false;
                    return;
                  }
                  updateStatus.className = 'field-hint ok';
                  updateStatus.textContent = `更新已下载：${downloaded.filePath}`;
                  updateActions.append(
                    el(
                      'button',
                      {
                        class: 'ghost',
                        onclick: async () => {
                          const run = await api.update.run(downloaded.filePath);
                          if (run.ok) {
                            toast('已启动新版本，请关闭当前窗口。', 'success', 6000);
                          } else {
                            toast(run.error || '启动更新失败', 'error', 5000);
                          }
                        }
                      },
                      '运行更新'
                    )
                  );
                }
              },
              '下载更新'
            );
            updateActions.append(downloadBtn);
          } else if (result.pageUrl) {
            updateActions.append(
              el(
                'button',
                { class: 'ghost', onclick: () => api.update.open(result.pageUrl) },
                '打开发布页'
              )
            );
          }
        } catch (error) {
          updateStatus.className = 'field-hint error';
          updateStatus.textContent = `检查更新失败：${error.message}`;
        } finally {
          checkUpdateBtn.disabled = false;
        }
      }
    },
    '检查更新'
  );

  const dataDirLabel = el(
    'div',
    { class: 'field-hint', id: 'settings-data-dir' },
    dataInfo?.dataDir || info.dataPath || ''
  );
  const dataStatus = el(
    'div',
    { class: 'field-hint', id: 'settings-data-status' },
    dataInfo?.custom ? '当前使用自定义数据目录。' : '当前使用默认数据目录。'
  );
  const dataActions = el('div', { class: 'inline-row' });
  const chooseDataDir = async () => {
    const result = await api.data.chooseDir();
    if (!result.ok) {
      if (!result.canceled) toast(result.error || '更改数据目录失败', 'error', 5000);
      return;
    }
    dataDirLabel.textContent = result.dataDir;
    dataStatus.className = 'field-hint ok';
    dataStatus.textContent = result.copied
      ? '数据目录已更改，并已复制现有存档；需要重启生效。'
      : '数据目录已更改；需要重启生效。';
    const restart = await confirmDialog({
      title: '需要重启',
      message: '数据目录已更改，是否立即重启应用？',
      okText: '立即重启'
    });
    if (restart) await api.data.restart();
  };
  dataActions.append(
    el(
      'button',
      { class: 'ghost', id: 'settings-data-choose', onclick: chooseDataDir },
      '更改数据目录'
    )
  );
  if (dataInfo?.custom) {
    dataActions.append(
      el(
        'button',
        {
          class: 'ghost',
          id: 'settings-data-reset',
          onclick: async () => {
            const ok = await confirmDialog({
              title: '恢复默认目录',
              message: '将改回默认数据目录，现有自定义目录中的文件不会被删除。是否继续？',
              okText: '恢复默认'
            });
            if (!ok) return;
            const result = await api.data.resetDir();
            if (!result.ok) {
              toast(result.error || '恢复默认失败', 'error', 5000);
              return;
            }
            dataStatus.className = 'field-hint ok';
            dataStatus.textContent = '已恢复默认数据目录，需要重启生效。';
            const restart = await confirmDialog({
              title: '需要重启',
              message: '是否立即重启应用？',
              okText: '立即重启'
            });
            if (restart) await api.data.restart();
          }
        },
        '恢复默认'
      )
    );
  }

  const status = el('div', { class: 'status-line' }, settings.hasKey ? '已配置密钥。' : '尚未配置密钥。');

  const profileName = el('input', {
    class: 'input',
    id: 'settings-profile-name',
    type: 'text',
    placeholder: '例如：DeepSeek 官方'
  });
  const profileListBox = el('div', { class: 'list', id: 'settings-profile-list' });

  const imageCfg = settings.image || {};
  const imageSizes = ['1024x1024', '1536x1024', '1024x1536', '1792x1024', '1024x1792'];
  const imageProvider = el(
    'select',
    { class: 'input', id: 'settings-image-provider' },
    el('option', { value: 'openai' }, 'OpenAI 兼容（/images/generations）'),
    el('option', { value: 'comfyui' }, 'ComfyUI（本地 /prompt）')
  );
  imageProvider.value = imageCfg.provider || 'openai';
  const imageBase = el('input', {
    class: 'input',
    id: 'settings-image-base',
    type: 'text',
    value: imageCfg.baseURL || ''
  });
  const imageModel = el('input', {
    class: 'input',
    id: 'settings-image-model',
    type: 'text',
    value: imageCfg.model || 'gpt-image-1'
  });
  const imageSize = el(
    'select',
    { class: 'input', id: 'settings-image-size' },
    ...imageSizes.map((size) => el('option', { value: size }, size))
  );
  imageSize.value = imageSizes.includes(imageCfg.size) ? imageCfg.size : '1024x1024';
  const imageKey = el('input', {
    class: 'input',
    id: 'settings-image-key',
    type: 'password',
    placeholder: imageCfg.hasKey ? `已保存 ${imageCfg.keyHint}（留空则不修改）` : '可选：sk-...'
  });
  const imageStyle = el('textarea', { class: 'input', id: 'settings-image-style', rows: '3' });
  imageStyle.value = imageCfg.style || '';
  const imageAutoScene = el('input', {
    type: 'checkbox',
    id: 'settings-image-auto-scene'
  });
  imageAutoScene.checked = Boolean(imageCfg.autoScene);
  const imageSceneMode = el(
    'select',
    { class: 'input', id: 'settings-image-scene-mode' },
    el('option', { value: 'key' }, '仅关键场景（三回合冷却）'),
    el('option', { value: 'relaxed' }, '放宽场景（日常与氛围画面也可配图）')
  );
  imageSceneMode.value = imageCfg.sceneMode === 'relaxed' ? 'relaxed' : 'key';
  const imageCount = el('input', {
    class: 'input',
    id: 'settings-image-count',
    type: 'number',
    min: '1',
    max: '4',
    step: '1',
    value: Math.min(4, Math.max(1, Math.round(Number(imageCfg.count) || 1)))
  });
  const imageNegative = el('textarea', { class: 'input', id: 'settings-image-negative', rows: '2' });
  imageNegative.value = imageCfg.negative || '';
  const imageCheckpoint = el('input', {
    class: 'input',
    id: 'settings-image-checkpoint',
    type: 'text',
    list: 'settings-image-checkpoint-list',
    value: imageCfg.checkpoint || ''
  });
  const comfyCheckpointList = el('datalist', { id: 'settings-image-checkpoint-list' });
  const comfySamplerList = el('datalist', { id: 'settings-image-sampler-list' });
  const comfySchedulerList = el('datalist', { id: 'settings-image-scheduler-list' });
  const comfyVaeList = el('datalist', { id: 'settings-image-vae-list' });
  const comfyClipList = el('datalist', { id: 'settings-image-clip-list' });
  const imageSampler = el('input', {
    class: 'input',
    id: 'settings-image-sampler',
    type: 'text',
    list: 'settings-image-sampler-list',
    value: imageCfg.sampler || 'euler'
  });
  const imageScheduler = el('input', {
    class: 'input',
    id: 'settings-image-scheduler',
    type: 'text',
    list: 'settings-image-scheduler-list',
    value: imageCfg.scheduler || 'normal'
  });
  const imageVae = el('input', {
    class: 'input',
    id: 'settings-image-vae',
    type: 'text',
    list: 'settings-image-vae-list',
    value: imageCfg.vae || ''
  });
  const imageClip = el('input', {
    class: 'input',
    id: 'settings-image-clip',
    type: 'text',
    list: 'settings-image-clip-list',
    value: imageCfg.clip || ''
  });
  const imageSeed = el('input', {
    class: 'input',
    id: 'settings-image-seed',
    type: 'number',
    min: '-1',
    step: '1',
    value: imageCfg.seed ?? -1
  });
  const imageTimeout = el('input', {
    class: 'input',
    id: 'settings-image-timeout',
    type: 'number',
    min: '30',
    step: '10',
    value: imageCfg.timeout ?? 1800
  });
  const imageSteps = el('input', {
    class: 'input',
    id: 'settings-image-steps',
    type: 'number',
    min: '1',
    max: '150',
    value: imageCfg.steps ?? 20
  });
  const imageCfgValue = el('input', {
    class: 'input',
    id: 'settings-image-cfg',
    type: 'number',
    step: '0.5',
    min: '1',
    max: '30',
    value: imageCfg.cfg ?? 7
  });
  const imageWidth = el('input', {
    class: 'input',
    id: 'settings-image-width',
    type: 'number',
    min: '256',
    max: '2048',
    step: '64',
    value: imageCfg.width ?? 768
  });
  const imageHeight = el('input', {
    class: 'input',
    id: 'settings-image-height',
    type: 'number',
    min: '256',
    max: '2048',
    step: '64',
    value: imageCfg.height ?? 512
  });
  const imageWorkflow = el('textarea', {
    class: 'input',
    id: 'settings-image-workflow',
    rows: '8',
    placeholder: '留空则使用内置 SD1.5 示例工作流（API 格式 JSON）'
  });
  imageWorkflow.value = imageCfg.workflow || '';
  const readTextFile = (file) =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(reader.error || new Error('文件读取失败'));
      reader.readAsText(file);
    });
  const imageWorkflowFile = el('input', {
    id: 'settings-image-workflow-file',
    type: 'file',
    accept: '.json,application/json',
    style: 'display:none'
  });
  imageWorkflowFile.addEventListener('change', async () => {
    const file = imageWorkflowFile.files?.[0];
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      imageWorkflowFile.value = '';
      toast('工作流 JSON 不能超过 2MB', 'warn', 4200);
      return;
    }
    try {
      const raw = await readTextFile(file);
      const graph = parseWorkflowGraph(raw);
      imageWorkflow.value = JSON.stringify(graph.workflow, null, 2);
      toast(
        `已导入工作流：${graph.nodes.length} 个节点，${graph.connections.length} 条连接`,
        'success',
        4200
      );
    } catch (error) {
      toast(error.message || '工作流导入失败', 'warn', 5200);
    } finally {
      imageWorkflowFile.value = '';
    }
  });
  const imageStatus = el(
    'div',
    { class: 'field-hint', id: 'settings-image-status' },
    '可选功能。OpenAI 未填生图密钥时会复用文本模型密钥；ComfyUI 通常无需密钥。'
  );

  const IMAGE_TEST_PROMPT =
    '仙侠插画，白衣修士立于云海飞舟船头，衣袂翻飞，灵光成罩，晨曦映照云海，画面细节丰富';
  let imageTestJobId = null;
  const imageTestImage = el('img', { class: 'image-test-image', alt: '生图测试预览' });
  const imageTestPreview = el('div', { class: 'image-test-preview hidden' }, imageTestImage);
  const imageTestStatus = el(
    'div',
    { class: 'field-hint', id: 'settings-image-test-status' },
    '用当前填写的配置生成一张测试图，不保存设置。'
  );
  const imageTestAbortBtn = el(
    'button',
    {
      class: 'ghost small hidden',
      onclick: async () => {
        if (!imageTestJobId) return;
        imageTestStatus.textContent = '正在中止测试……';
        await api.images.abort(imageTestJobId);
      }
    },
    '中止测试'
  );
  const imageTestBtn = el(
    'button',
    {
      class: 'primary small',
      onclick: async () => {
        if (imageTestJobId) return;
        const config = collectImage();
        if (!config.baseURL) {
          toast('请先填写生图 Base URL', 'warn');
          return;
        }
        if (config.provider === 'openai' && !config.model) {
          toast('请先填写生图模型', 'warn');
          return;
        }
        if (config.provider === 'comfyui' && !config.checkpoint) {
          toast('请先填写 Checkpoint 文件名', 'warn');
          return;
        }
        const jobId = `test-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
        imageTestJobId = jobId;
        imageTestBtn.disabled = true;
        imageTestBtn.textContent = '生成中…';
        imageTestAbortBtn.classList.remove('hidden');
        imageTestPreview.classList.add('hidden');
        imageTestStatus.className = 'field-hint';
        imageTestStatus.textContent = `正在用 ${
          config.provider === 'comfyui' ? 'ComfyUI' : config.model
        } 生成测试图，请稍候……`;
        try {
          const result = await api.images.test(jobId, {
            config,
            apiKey: imageKey.value.trim(),
            prompt: IMAGE_TEST_PROMPT
          });
          if (!result?.ok) {
            if (result?.aborted) {
              imageTestStatus.textContent = '已中止生图测试。';
              toast('已中止生图测试', 'info');
            } else {
              imageTestStatus.className = 'field-hint error';
              imageTestStatus.textContent = result?.error || '生图测试失败';
              toast(result?.error || '生图测试失败', 'error', 6000);
            }
            return;
          }
          imageTestImage.src = result.dataUrl;
          imageTestPreview.classList.remove('hidden');
          imageTestStatus.className = 'field-hint ok';
          const seconds = ((Number(result.elapsedMs) || 0) / 1000).toFixed(1);
          imageTestStatus.textContent = `测试成功 · ${seconds} 秒 · ${
            config.provider === 'comfyui'
              ? `${config.checkpoint} · ${config.width}×${config.height}`
              : `${config.model} · ${config.size}`
          }`;
          toast('生图测试成功', 'success', 4200);
        } catch (error) {
          imageTestStatus.className = 'field-hint error';
          imageTestStatus.textContent = error.message || '生图测试失败';
          toast(error.message || '生图测试失败', 'error', 6000);
        } finally {
          imageTestJobId = null;
          imageTestBtn.disabled = false;
          imageTestBtn.textContent = '生图测试';
          imageTestAbortBtn.classList.add('hidden');
        }
      }
    },
    '生图测试'
  );
  const imageTestBlock = el(
    'div',
    { class: 'field image-test-block' },
    el(
      'div',
      { class: 'inline-row field-label-row' },
      el('span', {}, '生图测试'),
      imageTestBtn,
      imageTestAbortBtn
    ),
    imageTestStatus,
    el('small', { class: 'field-hint' }, `测试提示词：${IMAGE_TEST_PROMPT}`),
    imageTestPreview
  );

  let lastComfyOptions = null;
  const populateDatalist = (list, items) => {
    clear(list);
    for (const item of items || []) list.append(el('option', { value: item }));
  };

  const imageComfyFetchBtn = el(
    'button',
    {
      class: 'ghost small',
      onclick: async () => {
        const base = imageBase.value.trim();
        if (!base) {
          toast('请先填写 ComfyUI 地址', 'warn');
          return;
        }
        imageComfyFetchBtn.disabled = true;
        imageComfyFetchBtn.textContent = '读取中…';
        try {
          const result = await api.images.comfyOptions({ baseURL: base });
          if (!result?.ok) {
            toast(result?.error || '读取 ComfyUI 配置失败', 'error', 5000);
            return;
          }
          lastComfyOptions = result;
          populateDatalist(comfyCheckpointList, result.checkpoints);
          populateDatalist(comfySamplerList, result.samplers);
          populateDatalist(comfySchedulerList, result.schedulers);
          populateDatalist(comfyVaeList, result.vaes);
          populateDatalist(comfyClipList, result.clips);
          if (!imageCheckpoint.value.trim() && result.checkpoints[0]) {
            imageCheckpoint.value = result.checkpoints[0];
          }
          if (!imageSampler.value.trim() && result.samplers[0]) {
            imageSampler.value = result.samplers[0];
          }
          if (!imageScheduler.value.trim() && result.schedulers[0]) {
            imageScheduler.value = result.schedulers[0];
          }
          if (!imageVae.value.trim() && result.vaes[0]) {
            imageVae.value = result.vaes[0];
          }
          if (!imageClip.value.trim() && result.clips[0]) {
            imageClip.value = result.clips[0];
          }
          imageStatus.className = 'field-hint ok';
          imageStatus.textContent = `已读取 ComfyUI 配置：模型 ${result.checkpoints.length}，采样器 ${result.samplers.length}，调度器 ${result.schedulers.length}，VAE ${result.vaes.length}，CLIP ${result.clips.length}。`;
          toast('ComfyUI 配置已刷新', 'success');
        } catch (error) {
          toast(error.message || '读取 ComfyUI 配置失败', 'error', 6000);
        } finally {
          imageComfyFetchBtn.disabled = false;
          imageComfyFetchBtn.textContent = '连接并读取配置';
        }
      }
    },
    '连接并读取配置'
  );

  const imageOpenaiGroup = el(
    'div',
    { class: 'form' },
    el('label', { class: 'field' }, el('span', {}, '生图模型'), imageModel),
    el('label', { class: 'field' }, el('span', {}, '尺寸'), imageSize)
  );
  const imageComfyGroup = el(
    'div',
    { class: 'form hidden' },
    el(
      'div',
      { class: 'inline-row field-label-row' },
      el('span', {}, 'ComfyUI 连接'),
      imageComfyFetchBtn
    ),
    el('label', { class: 'field' }, el('span', {}, 'Checkpoint 文件名'), imageCheckpoint),
    el(
      'div',
      { class: 'form-grid' },
      el('label', { class: 'field' }, el('span', {}, '采样器'), imageSampler),
      el('label', { class: 'field' }, el('span', {}, '调度器'), imageScheduler)
    ),
    el(
      'div',
      { class: 'form-grid' },
      el('label', { class: 'field' }, el('span', {}, 'VAE（可选）'), imageVae),
      el('label', { class: 'field' }, el('span', {}, 'CLIP（可选）'), imageClip)
    ),
    el(
      'div',
      { class: 'form-grid three' },
      el('label', { class: 'field' }, el('span', {}, '步数'), imageSteps),
      el('label', { class: 'field' }, el('span', {}, 'CFG'), imageCfgValue),
      el('div', { class: 'field align-end' })
    ),
    el(
      'div',
      { class: 'form-grid' },
      el('label', { class: 'field' }, el('span', {}, '宽度'), imageWidth),
      el('label', { class: 'field' }, el('span', {}, '高度'), imageHeight)
    ),
    el(
      'div',
      { class: 'form-grid' },
      el('label', { class: 'field' }, el('span', {}, '种子（-1 随机）'), imageSeed),
      el('label', { class: 'field' }, el('span', {}, '超时（秒）'), imageTimeout)
    ),
    el('label', { class: 'field' }, el('span', {}, '负面提示词'), imageNegative),
    el(
      'div',
      { class: 'field' },
      el(
        'div',
        { class: 'inline-row field-label-row' },
        el('span', {}, '工作流（API 格式 JSON）'),
        el(
          'button',
          {
            class: 'ghost small',
            onclick: () => imageWorkflowFile.click()
          },
          '导入 JSON'
        ),
        el(
          'button',
          {
            class: 'ghost small',
            onclick: () => {
              imageWorkflow.value = JSON.stringify(SAMPLE_COMFY_WORKFLOW, null, 2);
            }
          },
          '填入示例'
        ),
        el(
          'button',
          {
            class: 'ghost small',
            onclick: () => {
              try {
                const source =
                  imageWorkflow.value.trim() ||
                  JSON.stringify(SAMPLE_COMFY_WORKFLOW, null, 2);
                imageWorkflow.value = autoFillWorkflowPlaceholders(source);
                toast('已自动填入常用占位符，可再点「可视化」检查', 'success', 4200);
              } catch (error) {
                toast(error.message, 'warn', 5200);
              }
            }
          },
          '简易修改'
        ),
        el(
          'button',
          {
            class: 'ghost small',
            onclick: () => {
              const source = imageWorkflow.value.trim();
              if (!source) {
                toast('请先填入示例或粘贴工作流 JSON', 'warn', 4000);
                return;
              }
              openWorkflowEditor({
                workflowText: source,
                options: lastComfyOptions || {},
                onSave: (next) => {
                  imageWorkflow.value = next;
                }
              });
            }
          },
          '可视化'
        )
      ),
      imageWorkflow,
      el(
        'small',
        { class: 'field-hint' },
        '支持 {{PROMPT}}、{{NEGATIVE}}、{{WIDTH}}、{{HEIGHT}}、{{STEPS}}、{{CFG}}、{{SEED}}、{{CHECKPOINT}}、{{SAMPLER}}、{{SCHEDULER}}、{{VAE}}、{{CLIP}}，也兼容常见 ComfyUI 工作流的 %prompt%、%negative_prompt%、%MODEL_NAME%、%steps%、%cfg_scale%、%sampler_name%、%scheduler%、%vae%、%clip% 占位。'
      )
    ),
    comfyCheckpointList,
    comfySamplerList,
    comfySchedulerList,
    comfyVaeList,
    comfyClipList,
    imageWorkflowFile
  );

  const toggleImageProvider = () => {
    const provider = imageProvider.value;
    imageOpenaiGroup.classList.toggle('hidden', provider !== 'openai');
    imageComfyGroup.classList.toggle('hidden', provider !== 'comfyui');
    imageBase.placeholder = provider === 'comfyui' ? 'http://127.0.0.1:8188' : 'https://api.openai.com/v1';
  };
  imageProvider.addEventListener('change', () => {
    const provider = imageProvider.value;
    if (provider === 'comfyui' && /openai\.com/.test(imageBase.value)) {
      imageBase.value = 'http://127.0.0.1:8188';
    } else if (provider === 'openai' && /8188/.test(imageBase.value)) {
      imageBase.value = 'https://api.openai.com/v1';
    }
    toggleImageProvider();
  });
  toggleImageProvider();

  const collectGen = () => ({
    temperature: Number(temperature.value) || 0.9,
    topP: Number(topP.value) || 1,
    maxTokens: Math.round(Number(maxTokens.value) || 1200),
    choicePrompt: choicePrompt.value.trim()
  });

  const collectSummary = () => ({
    enabled: summaryEnabled.checked,
    baseURL: summaryBase.value.trim(),
    model: summaryModel.value.trim()
  });

  const collectUpdate = () => ({
    enabled: updateEnabled.checked,
    checkURL: updateURL.value.trim()
  });

  const collectReading = () => ({
    fontSize: readingFont.value,
    lineHeight: readingLine.value,
    width: readingWidth.value,
    theme: readingTheme.value,
    background: readingBackground.value,
    reduceMotion: readingMotion.checked
  });

  const collectImage = () => {
    const seed = Number(imageSeed.value);
    return {
      provider: imageProvider.value,
      baseURL: imageBase.value.trim(),
      model: imageModel.value.trim(),
      size: imageSize.value,
      style: imageStyle.value.trim(),
      negative: imageNegative.value.trim(),
      autoScene: imageAutoScene.checked,
      sceneMode: imageSceneMode.value,
      count: Math.min(4, Math.max(1, Math.round(Number(imageCount.value) || 1))),
      checkpoint: imageCheckpoint.value.trim(),
      sampler: imageSampler.value.trim() || 'euler',
      scheduler: imageScheduler.value.trim() || 'normal',
      vae: imageVae.value.trim(),
      clip: imageClip.value.trim(),
      seed: Number.isFinite(seed) ? Math.round(seed) : -1,
      timeout: Math.round(Number(imageTimeout.value) || 1800),
      steps: Math.round(Number(imageSteps.value) || 20),
      cfg: Number(imageCfgValue.value) || 7,
      width: Math.round(Number(imageWidth.value) || 768),
      height: Math.round(Number(imageHeight.value) || 512),
      workflow: imageWorkflow.value.trim()
    };
  };

  const setKeyPlaceholder = (next) => {
    apiKey.value = '';
    apiKey.placeholder = next.hasKey ? `已保存 ${next.keyHint}（留空则不修改）` : 'sk-...';
  };

  const setImageKeyPlaceholder = (next) => {
    const image = next?.image || {};
    imageKey.value = '';
    imageKey.placeholder = image.hasKey ? `已保存 ${image.keyHint}（留空则不修改）` : '可选：sk-...';
  };

  const setSummaryKeyPlaceholder = (next) => {
    const summary = next?.summary || {};
    summaryKey.value = '';
    summaryKey.placeholder = summary.hasKey
      ? `已保存 ${summary.keyHint}（留空则不修改）`
      : '可选：留空则复用叙事密钥';
  };

  const applyImageForm = (image) => {
    if (!image) return;
    imageProvider.value = image.provider || 'openai';
    imageBase.value = image.baseURL || '';
    imageModel.value = image.model || 'gpt-image-1';
    imageSize.value = imageSizes.includes(image.size) ? image.size : '1024x1024';
    imageStyle.value = image.style || '';
    imageNegative.value = image.negative || '';
    imageAutoScene.checked = Boolean(image.autoScene);
    imageSceneMode.value = image.sceneMode === 'relaxed' ? 'relaxed' : 'key';
    imageCount.value = Math.min(4, Math.max(1, Math.round(Number(image.count) || 1)));
    imageCheckpoint.value = image.checkpoint || '';
    imageSampler.value = image.sampler || 'euler';
    imageScheduler.value = image.scheduler || 'normal';
    imageVae.value = image.vae || '';
    imageClip.value = image.clip || '';
    imageSeed.value = image.seed ?? -1;
    imageTimeout.value = image.timeout ?? 1800;
    imageSteps.value = image.steps ?? 20;
    imageCfgValue.value = image.cfg ?? 7;
    imageWidth.value = image.width ?? 768;
    imageHeight.value = image.height ?? 512;
    imageWorkflow.value = image.workflow || '';
    setImageKeyPlaceholder({ image });
    toggleImageProvider();
  };

  const applyForm = (next) => {
    baseURL.value = next.baseURL || '';
    model.value = next.model || '';
    temperature.value = next.gen?.temperature ?? 0.9;
    topP.value = next.gen?.topP ?? 1;
    maxTokens.value = next.gen?.maxTokens ?? 1200;
    choicePrompt.value = next.gen?.choicePrompt || '';
    summaryEnabled.checked = next.summary?.enabled !== false;
    summaryBase.value = next.summary?.baseURL || '';
    summaryModel.value = next.summary?.model || '';
    updateEnabled.checked = next.update?.enabled !== false;
    updateURL.value = next.update?.checkURL || '';
    setKeyPlaceholder(next);
    setSummaryKeyPlaceholder(next);
    applyImageForm(next.image);
  };

  const save = async () => {
    const patch = {
      baseURL: baseURL.value.trim(),
      model: model.value.trim(),
      gen: collectGen(),
      reading: collectReading(),
      summary: collectSummary(),
      update: collectUpdate(),
      image: collectImage()
    };
    if (apiKey.value.trim()) patch.apiKey = apiKey.value.trim();
    if (summaryKey.value.trim()) patch.summary.apiKey = summaryKey.value.trim();
    if (imageKey.value.trim()) patch.image.apiKey = imageKey.value.trim();
    if (!patch.baseURL || !patch.model) {
      toast('Base URL 与模型名不能为空', 'warn');
      return null;
    }
    const next = await api.settings.set(patch);
    setKeyPlaceholder(next);
    setSummaryKeyPlaceholder(next);
    setImageKeyPlaceholder(next);
    status.textContent = next.hasKey ? '设置已保存。' : '设置已保存，但尚未配置密钥。';
    status.className = 'status-line';
    onSaved?.(next);
    return next;
  };

  const renderProfiles = (list) => {
    clear(profileListBox);
    if (!list?.length) {
      profileListBox.append(el('div', { class: 'empty-hint' }, '还没有保存的方案。'));
      return;
    }
    for (const profile of list) {
      profileListBox.append(
        el(
          'div',
          { class: 'list-item' },
          el(
            'div',
            { class: 'list-main' },
            el(
              'div',
              { class: 'list-title' },
              profile.name,
              profile.hasKey ? el('span', { class: 'mini-tag' }, '密钥已存') : null
            ),
            el('div', { class: 'list-sub' }, `${profile.baseURL} · ${profile.model}`)
          ),
          el(
            'div',
            { class: 'list-actions' },
            el(
              'button',
              {
                class: 'ghost small',
                onclick: async () => {
                  const result = await api.profiles.apply(profile.id);
                  if (!result.ok) {
                    toast(result.error || '载入失败', 'error');
                    return;
                  }
                  applyForm(result.settings);
                  status.textContent = `已载入方案「${profile.name}」。`;
                  status.className = 'status-line ok';
                  onSaved?.(result.settings);
                  toast(`已载入「${profile.name}」`, 'success');
                }
              },
              '载入'
            ),
            el(
              'button',
              {
                class: 'ghost small danger-text',
                onclick: async () => {
                  const ok = await confirmDialog({
                    title: '删除方案',
                    message: `确定删除「${profile.name}」吗？当前接口设置不会被改变。`,
                    okText: '删除',
                    danger: true
                  });
                  if (!ok) return;
                  const result = await api.profiles.remove(profile.id);
                  renderProfiles(result.list);
                  toast('方案已删除', 'success');
                }
              },
              '删除'
            )
          )
        )
      );
    }
  };

  const loadProfiles = async () => {
    try {
      renderProfiles(await api.profiles.list());
    } catch (error) {
      renderProfiles([]);
      toast(`方案读取失败：${error.message}`, 'error');
    }
  };

  fetchModelsBtn.addEventListener('click', async () => {
    const base = baseURL.value.trim();
    if (!base) {
      modelStatus.className = 'field-hint error';
      modelStatus.textContent = '请先填写 Base URL。';
      return;
    }
    fetchModelsBtn.disabled = true;
    modelStatus.className = 'field-hint';
    modelStatus.textContent = '正在拉取模型……';
    try {
      const result = await api.models.fetch(base, apiKey.value.trim());
      if (!result.ok) {
        modelStatus.className = 'field-hint error';
        modelStatus.textContent = result.error || '拉取模型失败。';
        return;
      }
      clear(modelOptions);
      for (const id of result.models) modelOptions.append(el('option', { value: id }));
      modelStatus.className = 'field-hint ok';
      modelStatus.textContent = `已拉取 ${result.models.length} 个模型，点击「模型名」输入框即可选择。`;
    } catch (error) {
      modelStatus.className = 'field-hint error';
      modelStatus.textContent = `拉取失败：${error.message}`;
    } finally {
      fetchModelsBtn.disabled = false;
    }
  });

  const footer = el(
    'div',
    { class: 'modal-actions' },
    el(
      'button',
      {
        class: 'ghost',
        onclick: async () => {
          const next = await api.settings.clearKey();
          setKeyPlaceholder(next);
          status.textContent = '密钥已清除（已保存的方案不受影响）。';
          status.className = 'status-line';
          onSaved?.(next);
        }
      },
      '清除密钥'
    ),
    el(
      'button',
      {
        class: 'ghost',
        onclick: async () => {
          const saved = await save();
          if (!saved) return;
          status.textContent = '正在测试连接……';
          const result = await api.llm.chat(
            uid('test'),
            [{ role: 'user', content: '只回复四个字：连接成功' }],
            { maxTokens: 32, temperature: 0 }
          );
          if (result.ok) {
            status.textContent = `连接成功：${(result.text || '').trim().slice(0, 40) || '（空回复）'}`;
            status.className = 'status-line ok';
          } else {
            status.textContent = `连接失败：${result.error}`;
            status.className = 'status-line error';
          }
        }
      },
      '保存并测试'
    ),
    el('button', { class: 'ghost', onclick: () => forceClose() }, '关闭'),
    el(
      'button',
      {
        class: 'primary',
        onclick: async () => {
          const saved = await save();
          if (saved) {
            toast('设置已保存', 'success');
            forceClose();
          }
        }
      },
      '保存'
    )
  );

  const body = el(
    'div',
    { class: 'form' },
    el('h4', { class: 'form-title' }, '叙事模型（OpenAI 兼容）'),
    el(
      'label',
      { class: 'field' },
      el('span', {}, 'Base URL'),
      baseURL,
      el('small', { class: 'field-hint' }, '例如 https://api.deepseek.com/v1 或 https://api.openai.com/v1')
    ),
    el(
      'div',
      { class: 'field' },
      el('span', {}, '模型名'),
      el('div', { class: 'inline-row' }, model, fetchModelsBtn),
      modelStatus
    ),
    el(
      'label',
      { class: 'field' },
      el('span', {}, 'API Key'),
      apiKey,
      el('small', { class: 'field-hint' }, '密钥仅保存在本机，使用系统安全存储加密。')
    ),
    el('h4', { class: 'form-title' }, '生成参数'),
    el(
      'div',
      { class: 'form-grid three' },
      el('label', { class: 'field' }, el('span', {}, '温度'), temperature),
      el('label', { class: 'field' }, el('span', {}, 'Top P'), topP),
      el('label', { class: 'field' }, el('span', {}, '最大 Tokens'), maxTokens)
    ),
    el(
      'label',
      { class: 'field' },
      el('span', {}, '行动选项提示词'),
      choicePrompt,
      el(
        'small',
        { class: 'field-hint' },
        '用于生成与「重新生成选项」；留空使用默认提示词。输出格式由系统保证，无需在提示词中重复。'
      )
    ),
    status,
    el('h4', { class: 'form-title' }, '阅读体验'),
    el(
      'p',
      { class: 'field-hint' },
      '只影响正文排版与界面动效，保存后立即生效。'
    ),
    el(
      'div',
      { class: 'form-grid three' },
      el('label', { class: 'field' }, el('span', {}, '正文字号'), readingFont),
      el('label', { class: 'field' }, el('span', {}, '正文行距'), readingLine),
      el('label', { class: 'field' }, el('span', {}, '正文宽度'), readingWidth)
    ),
    el(
      'div',
      { class: 'form-grid' },
      el('label', { class: 'field' }, el('span', {}, '界面主题'), readingTheme),
      el('label', { class: 'field' }, el('span', {}, '阅读背景'), readingBackground)
    ),
    el(
      'label',
      { class: 'checkbox-field' },
      readingMotion,
      '减少界面动画'
    ),
    el('h4', { class: 'form-title' }, '摘要模型（可选）'),
    el(
      'p',
      { class: 'field-hint' },
      '用于自动整理前情提要、修正状态块等轻量任务。Base URL 与模型名留空时，自动复用叙事模型与密钥。'
    ),
    el(
      'label',
      { class: 'field' },
      el('span', {}, '摘要 Base URL'),
      summaryBase,
      el('small', { class: 'field-hint' }, '留空则跟随叙事模型的 Base URL。')
    ),
    el(
      'label',
      { class: 'field' },
      el('span', {}, '摘要模型名'),
      summaryModel,
      el('small', { class: 'field-hint' }, '例如 deepseek-chat、gpt-4o-mini；留空则跟随叙事模型。')
    ),
    el(
      'label',
      { class: 'field' },
      el('span', {}, '摘要 API Key'),
      summaryKey,
      el('small', { class: 'field-hint' }, '留空时复用叙事模型密钥。')
    ),
    el(
      'label',
      { class: 'checkbox-field' },
      summaryEnabled,
      '每 5 回合自动整理前情提要（由摘要模型执行）'
    ),
    el('h4', { class: 'form-title' }, '接口方案'),
    el(
      'div',
      { class: 'inline-row' },
      profileName,
      el(
        'button',
        {
          class: 'ghost',
          id: 'settings-save-profile',
          onclick: async () => {
            const name = profileName.value.trim();
            if (!name) {
              toast('请先填写方案名称', 'warn');
              return;
            }
            const result = await api.profiles.save({
              name,
              baseURL: baseURL.value.trim(),
              model: model.value.trim(),
              apiKey: apiKey.value.trim(),
              gen: collectGen()
            });
            if (!result.ok) {
              toast(result.error || '保存方案失败', 'error');
              return;
            }
            profileName.value = '';
            renderProfiles(result.list);
            status.textContent = `方案「${result.profile.name}」已保存。`;
            status.className = 'status-line ok';
            toast('方案已保存', 'success');
          }
        },
        '保存当前为方案'
      )
    ),
    el('small', { class: 'field-hint' }, '保存当前接口、密钥与生成参数；同名方案会被覆盖。'),
    profileListBox,
    el('h4', { class: 'form-title' }, '模型调用日志'),
    el(
      'p',
      { class: 'field-hint' },
      '记录每次调用大模型时实际发送的完整提示词与参数，方便核对系统规则、状态快照与用户输入。日志仅保存在本机数据目录，最多保留最近 60 次。'
    ),
    el(
      'div',
      { class: 'inline-row' },
      el(
        'button',
        {
          class: 'ghost small',
          onclick: () => openLlmLog({ onClose: () => openSettings({ onSaved }) })
        },
        '查看 LLM 调用日志'
      )
    ),
    el('h4', { class: 'form-title' }, '生图接口（可选）'),
    el('label', { class: 'field' }, el('span', {}, '生图服务'), imageProvider),
    el(
      'label',
      { class: 'field' },
      el('span', {}, '生图 Base URL'),
      imageBase,
      el(
        'small',
        { class: 'field-hint' },
        'OpenAI 兼容填写到 /v1；ComfyUI 填写本机地址，如 http://127.0.0.1:8188'
      )
    ),
    imageOpenaiGroup,
    imageComfyGroup,
    el(
      'label',
      { class: 'field' },
      el('span', {}, '生图 API Key'),
      imageKey,
      el('small', { class: 'field-hint' }, 'OpenAI 未填写时自动复用文本模型密钥；ComfyUI 仅在反向代理鉴权时需要。')
    ),
    el(
      'label',
      { class: 'field' },
      el('span', {}, '风格提示词'),
      imageStyle,
      el('small', { class: 'field-hint' }, '绘制时会将风格提示词与当前剧情片段组合成生图提示词。')
    ),
    imageTestBlock,
    el(
      'div',
      { class: 'form-grid' },
      el(
        'label',
        { class: 'field' },
        el('span', {}, '每回合最少配图'),
        imageCount,
        el(
          'small',
          { class: 'field-hint' },
          '1–4 个场景；每回合至少为这么多不同段落配图，场景不足时由系统补齐。数量越多，耗时与额度消耗越高。'
        )
      ),
      el('label', { class: 'field' }, el('span', {}, '自动配图范围'), imageSceneMode)
    ),
    el(
      'label',
      { class: 'checkbox-field' },
      imageAutoScene,
      '剧情自动配图（按上方范围与数量生成，消耗生图额度）'
    ),
    imageStatus,
    el('h4', { class: 'form-title' }, '软件更新'),
    el(
      'label',
      { class: 'checkbox-field' },
      updateEnabled,
      '启动时自动检查更新（发现新版本时会提示）'
    ),
    el(
      'label',
      { class: 'field' },
      el('span', {}, '更新源地址'),
      updateURL,
      el(
        'small',
        { class: 'field-hint' },
        '填写返回版本信息的 JSON 地址，例如 GitHub Releases API 或自建 latest.json；留空则关闭自动检查。'
      )
    ),
    el('div', { class: 'inline-row' }, checkUpdateBtn),
    updateStatus,
    updateActions,
    el('h4', { class: 'form-title' }, '数据目录'),
    dataDirLabel,
    dataActions,
    dataStatus,
    el(
      'small',
      { class: 'field-hint' },
      '切换目录后需重启应用；若新目录尚无存档，会自动复制当前数据。'
    ),
    el(
      'div',
      { class: 'info-block' },
      el('div', {}, `版本 ${info.version} · Electron ${info.electron}`),
      el('div', {}, `数据目录：${info.dataPath}`),
      el('div', {}, `密钥加密：${info.encryption ? '系统安全存储' : '本地文件（系统不支持安全存储）'}`)
    ),
    modelOptions
  );

  openModal({ title: '设置', body, footer, width: '780px' });
  await loadProfiles();
}
