import { el, clear } from '../util/dom.js';
import { uid } from '../util/id.js';
import { getApi } from '../core/api.js';
import { openModal, forceClose, toast } from './modal.js';

export function openImageGen({ state, settings, onNeedSettings } = {}) {
  const api = getApi();
  const image = settings?.image || {};
  const provider = image.provider || 'openai';

  if (provider === 'openai' && !image.hasKey && !settings?.hasKey) {
    toast('请先在设置中填写生图 API Key（或文本模型密钥）', 'warn', 3600);
    forceClose();
    onNeedSettings?.();
    return;
  }
  if (provider === 'novelai' && !image.hasKey) {
    toast('请先在设置中填写 NovelAI API Key', 'warn', 3600);
    forceClose();
    onNeedSettings?.();
    return;
  }

  const lastNarrative =
    [...(state?.history || [])].reverse().find((message) => message.role === 'assistant')?.content ||
    state?.summary ||
    '';
  const scene = lastNarrative
    .split('【抉择】')[0]
    .replace(/<state>[\s\S]*?<\/state>/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 600);
  const defaultPrompt = [image.style, scene ? `场景：${scene}` : ''].filter(Boolean).join('\n');

  const prompt = el('textarea', { class: 'input', id: 'imagegen-prompt', rows: '6' });
  prompt.value = defaultPrompt;

  const negative = el('textarea', { class: 'input', id: 'imagegen-negative', rows: '2' });
  negative.value = image.negative || '';

  const sizes = ['1024x1024', '1536x1024', '1024x1536', '1792x1024', '1024x1792'];
  const size = el(
    'select',
    { class: 'input', id: 'imagegen-size' },
    ...sizes.map((value) => el('option', { value }, value))
  );
  size.value = sizes.includes(image.size) ? image.size : '1024x1024';

  const width = el('input', {
    class: 'input',
    id: 'imagegen-width',
    type: 'number',
    min: '256',
    max: '2048',
    step: '64',
    value: image.width ?? 768
  });
  const height = el('input', {
    class: 'input',
    id: 'imagegen-height',
    type: 'number',
    min: '256',
    max: '2048',
    step: '64',
    value: image.height ?? 512
  });
  const count = el('input', {
    class: 'input',
    id: 'imagegen-count',
    type: 'number',
    min: '1',
    max: '4',
    step: '1',
    value: 1
  });

  const status = el('div', { class: 'field-hint', id: 'imagegen-status' }, '准备就绪。');
  const imageArea = el('div', { class: 'image-area', id: 'imagegen-area' });

  let running = false;
  let jobId = null;
  let generateBtn = null;
  let abortBtn = null;

  const setBusy = (value) => {
    running = value;
    if (generateBtn) generateBtn.disabled = value;
    if (abortBtn) abortBtn.classList.toggle('hidden', !value);
  };

  const generate = async () => {
    if (running) return;
    const text = prompt.value.trim();
    if (!text) {
      toast('请先填写生图提示词', 'warn');
      return;
    }
    clear(imageArea);
    jobId = uid('img');
    setBusy(true);
    status.className = 'field-hint';
    status.textContent =
      provider === 'comfyui'
        ? '正在提交 ComfyUI 工作流……'
        : provider === 'novelai'
          ? '正在请求 NovelAI 生图……'
          : '正在请求生图接口……';

    const off = api.images.onProgress((payload) => {
      if (payload?.jobId === jobId && payload.text) {
        status.textContent = payload.text;
      }
    });

    let result;
    try {
      result = await api.images.generate(jobId, {
        prompt: text,
        negative: negative.value.trim(),
        size: size.value,
        width: Math.round(Number(width.value) || image.width || 768),
        height: Math.round(Number(height.value) || image.height || 512),
        count: Math.min(4, Math.max(1, Math.round(Number(count.value) || 1)))
      });
    } catch (error) {
      result = { ok: false, error: error.message };
    }

    off();
    jobId = null;
    setBusy(false);

    if (!result.ok) {
      if (result.aborted) {
        status.textContent = '已中止图片生成。';
      } else {
        status.className = 'field-hint error';
        status.textContent = result.error || '生成失败。';
        toast(result.error || '生成失败', 'error', 5000);
      }
      return;
    }

    const generated = Array.isArray(result.images) && result.images.length ? result.images : [result];
    status.className = 'field-hint ok';
    status.textContent = `已绘成 ${generated.length} 张${
      result.seed !== undefined ? `（首张 seed ${result.seed}）` : ''
    }。`;

    const results = el('div', { class: 'image-results' });
    generated.forEach((item, index) => {
      const used = item?.prompt || result.prompt || text;
      const promptBox = el(
        'div',
        { class: 'field-hint image-used-prompt hidden' },
        `实际提交：${used}`
      );
      results.append(
        el(
          'div',
          { class: 'image-result' },
          el(
            'div',
            { class: 'image-stage' },
            el('img', { src: item.dataUrl, alt: `生成的画卷 ${index + 1}` })
          ),
          el(
            'div',
            { class: 'image-actions' },
            el(
              'button',
              {
                class: 'ghost small',
                onclick: () => promptBox.classList.toggle('hidden')
              },
              '提示词'
            ),
            el(
              'button',
              {
                class: 'ghost small',
                onclick: async () => {
                  const saved = await api.images.save({
                    dataUrl: item.dataUrl,
                    suggestedName: `wendao-${Date.now()}-${index + 1}.png`
                  });
                  if (saved.ok) toast(`已保存到 ${saved.filePath}`, 'success');
                  else if (!saved.canceled) toast(saved.error || '保存失败', 'error');
                }
              },
              generated.length > 1 ? `保存第 ${index + 1} 张` : '保存画卷'
            )
          ),
          promptBox
        )
      );
    });
    imageArea.append(
      results,
      el(
        'div',
        { class: 'image-actions' },
        el('button', { class: 'ghost small', onclick: () => generate() }, '重新生成')
      ),
      el(
        'div',
        { class: 'field-hint' },
        `实际提交的提示词：${String(result.prompt || text).slice(0, 160)}${
          String(result.prompt || text).length > 160 ? '…' : ''
        }`
      )
    );
  };

  generateBtn = el('button', { class: 'primary', id: 'imagegen-generate', onclick: () => generate() }, '生成画卷');
  abortBtn = el(
    'button',
    {
      class: 'ghost hidden',
      id: 'imagegen-abort',
      onclick: async () => {
        if (jobId) {
          await api.images.abort(jobId);
          status.textContent = '正在中止……';
        }
      }
    },
    '中止'
  );

  const body = el(
    'div',
    { class: 'form imagegen-form' },
    el(
      'div',
      { class: 'field' },
      el('span', {}, '提示词'),
      prompt,
      el(
        'small',
        { class: 'field-hint' },
        provider === 'comfyui'
          ? '当前使用 ComfyUI，正面提示词会替换工作流中的 {{PROMPT}}。'
          : '当前使用 OpenAI 兼容生图接口。'
      )
    ),
    provider === 'openai'
      ? el('label', { class: 'field' }, el('span', {}, '尺寸'), size)
      : el(
          'div',
          { class: 'form-grid' },
          el('label', { class: 'field' }, el('span', {}, '宽度'), width),
          el('label', { class: 'field' }, el('span', {}, '高度'), height)
        ),
    el(
      'label',
      { class: 'field' },
      el('span', {}, '本次生成数量'),
      count,
      el('small', { class: 'field-hint' }, '1–4 张；点击「重新生成」会按当前数量重画整组。')
    ),
    provider === 'comfyui'
      ? el('label', { class: 'field' }, el('span', {}, '负面提示词'), negative)
      : null,
    status,
    imageArea
  );

  const footer = el(
    'div',
    { class: 'modal-actions' },
    el(
      'button',
      {
        class: 'ghost',
        onclick: () => {
          if (running && jobId) api.images.abort(jobId);
          forceClose();
        }
      },
      '关闭'
    ),
    abortBtn,
    generateBtn
  );

  openModal({
    title: '绘制画卷',
    body,
    footer,
    width: '780px',
    onClose: () => {
      if (running && jobId) api.images.abort(jobId);
    }
  });
}
