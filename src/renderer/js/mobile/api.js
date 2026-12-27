import { createNativeFs } from './fs.js';
import { createStore } from './store.js';
import { createNativeFetch, fetchModels, getWendao } from './http.js';
import { createLlm } from './llm.js';
import { pickJsonFile, shareFile, shareJson, openExternal } from './transfer.js';
import { createUpdate } from './update.js';
import { generateImage, generateImageBatch, fetchComfyOptions } from '../../../main/image.js';
import { textToBase64, base64ToText } from '../../../shared/bytes.js';

const IMAGE_JOBS = new Map();

function errorText(error) {
  return error?.message || String(error);
}

/** 组装与桌面 preload 完全一致的 window.api，渲染层代码无需分平台。 */
export async function installMobileApi() {
  const fs = createNativeFs();
  const plugin = getWendao();

  const cipher = {
    encrypt: async (value) => {
      if (!value) return '';
      try {
        const result = await plugin.encrypt({ value });
        if (result?.value) return result.value;
      } catch {
        /* 降级为本地编码存储 */
      }
      return `plain:${textToBase64(value)}`;
    },
    decrypt: async (value) => {
      if (!value) return '';
      if (value.startsWith('plain:')) return base64ToText(value.slice(5));
      try {
        const result = await plugin.decrypt({ value });
        return result?.value || '';
      } catch {
        return '';
      }
    }
  };

  const store = createStore({ fs, cipher });
  await store.init();

  let appInfoCache = null;
  async function appInfo() {
    if (!appInfoCache) {
      const info = await plugin.appInfo();
      appInfoCache = { ...info, platform: 'android' };
    }
    return appInfoCache;
  }

  const llm = createLlm({ store, fs });
  const update = createUpdate({ store, getVersion: () => appInfoCache?.version || '' });
  const nativeFetch = createNativeFetch();

  const NAI_PROMPT_CACHE = new Map();
  const NAI_TRANSLATE_SYSTEM = [
    '你是 Danbooru 标签写手，把中文仙侠剧情画面转写成 NovelAI 可用的英文 tag。',
    '只输出英文 tag，用英文逗号分隔；不要句子、解释、引号、编号或换行。',
    '必须覆盖：人数与性别（1girl/1boy/2girls 等）、发型发色、服饰、动作姿势、表情、手持道具、场景建筑、天气、光线、镜头构图。',
    '把抽象描写落成看得见的元素：「包袱」「灵石」「客栈柜台」「油纸包」这类具体物必须出现。',
    '仙侠概念用英文奇幻词：immortal cultivator, flying sword, spirit stone, ancient chinese inn, hanfu, ink wash painting。',
    '风格词最多 3 个，不要盖过人物与场景；不要输出 best quality 一类质量词，系统会自动追加。',
    '至少 18 个 tag，最多 60 个。'
  ].join('\n');

  function cleanNovelAiTags(raw) {
    return String(raw || '')
      .replace(/<state>[\s\S]*$/i, '')
      .replace(/^\s*(english|tags?|prompt)\s*[:：]\s*/i, '')
      .replace(/^["'`\s]+|["'`\s]+$/g, '')
      .replace(/\s*\n+\s*/g, ', ')
      .replace(/[.;。]\s*$/g, '')
      .replace(/\s*,\s*/g, ', ')
      .replace(/\s+/g, ' ')
      .slice(0, 900)
      .trim();
  }

  function countNovelAiTags(tags) {
    return String(tags || '')
      .split(',')
      .map((tag) => tag.trim())
      .filter(Boolean).length;
  }

  /** 把中文生图提示词转成英文 tag，标签过少时补一次，失败则退回原文。 */
  async function novelAiEnglishPrompt(prompt, onProgress) {
    const text = String(prompt || '').trim();
    if (!text || !/[\u4e00-\u9fff]/.test(text)) return text;
    const cached = NAI_PROMPT_CACHE.get(text);
    if (cached) return cached;
    onProgress?.('正在把提示词转成英文……');
    const messages = [
      { role: 'system', content: NAI_TRANSLATE_SYSTEM },
      { role: 'user', content: text }
    ];
    let cleaned = '';
    for (let attempt = 0; attempt < 2; attempt += 1) {
      let result;
      try {
        result = await llm.chat(
          `nai-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
          messages,
          { route:'mobileTags', temperature: attempt === 0 ? 0.3 : 0.5, maxTokens: 500 }
        );
      } catch {
        return text;
      }
      if (!result?.ok) return attempt === 0 ? text : cleaned || text;
      const candidate = cleanNovelAiTags(result.text);
      if (countNovelAiTags(candidate) > countNovelAiTags(cleaned)) cleaned = candidate;
      if (countNovelAiTags(cleaned) >= 10) break;
      messages.push(
        { role: 'assistant', content: String(result.text || '').slice(0, 600) },
        {
          role: 'user',
          content: `tag 太少（只有 ${countNovelAiTags(candidate)} 个）。请补全为 18-60 个具体 tag，必须写出人物、服饰、动作、场景道具、光线与构图。`
        }
      );
    }
    if (!cleaned) return text;
    if (NAI_PROMPT_CACHE.size >= 60) NAI_PROMPT_CACHE.clear();
    NAI_PROMPT_CACHE.set(text, cleaned);
    return cleaned;
  }

  function imageJobConfig(config) {
    return {
      provider: config.provider,
      baseURL: config.baseURL,
      apiKey: config.apiKey,
      model: config.provider === 'novelai' ? config.naiModel || config.model : config.model,
      size: config.size,
      count: config.count,
      width: config.width,
      height: config.height,
      steps: config.steps,
      cfg: config.cfg,
      sampler: config.provider === 'novelai' ? config.naiSampler || 'k_euler_ancestral' : config.sampler,
      noise: config.naiNoise,
      cfgRescale: config.naiCfgRescale,
      ucPreset: config.naiUcPreset,
      quality: config.naiQuality === true,
      variety: config.naiVariety === true,
      useCoords: config.naiUseCoords === true,
      scheduler: config.scheduler,
      vae: config.vae,
      clip: config.clip,
      checkpoint: config.checkpoint,
      workflow: config.workflow,
      seed: config.seed,
      negative: config.negative,
      prefix: config.naiPrefix,
      suffix: config.naiSuffix,
      naiTranslate: config.naiTranslate !== false,
      fetchImpl: nativeFetch
    };
  }

  async function runImageJob(jobId, payload, { test = false } = {}) {
    const base = await store.getImageConfig();
    const config = test ? { ...base, ...(payload.config || {}) } : base;
    const controller = new AbortController();
    IMAGE_JOBS.set(jobId, controller);
    const startedAt = Date.now();
    try {
      const rawPrompt =
        String(payload.prompt || '').trim() ||
        (test
          ? '仙侠插画，白衣修士立于云海飞舟船头，衣袂翻飞，灵光成罩，晨晖云海，画面细节丰富'
          : '');
      const prompt =
        config.provider === 'novelai' && config.naiTranslate !== false
          ? await novelAiEnglishPrompt(rawPrompt, (text) =>
              notifyImageProgress({ jobId, stage: 'prompt', text })
            )
          : rawPrompt;
      const options = {
        ...imageJobConfig(config),
        apiKey: String(payload.apiKey || '').trim() || config.apiKey,
        size: payload.size || config.size,
        width: payload.width || config.width,
        height: payload.height || config.height,
        prompt,
        negative: payload.negative ?? config.negative,
        signal: controller.signal,
        timeoutMs: Math.max(1000, (Number(config.timeout) || 1800) * 1000),
        onProgress: (info) => notifyImageProgress({ jobId, ...info })
      };
      const result = test
        ? await generateImage(options)
        : await generateImageBatch({
            ...options,
            count: payload.count || config.count,
            negative: payload.negative ?? config.negative
          });
      return { ok: true, ...result, elapsedMs: Date.now() - startedAt };
    } catch (error) {
      if (error?.name === 'AbortError' || controller.signal.aborted) {
        return { ok: false, aborted: true, error: test ? '已中止生图测试' : '已中止图片生成' };
      }
      return { ok: false, error: errorText(error) };
    } finally {
      IMAGE_JOBS.delete(jobId);
    }
  }

  const imageProgressListeners = new Set();
  function notifyImageProgress(payload) {
    for (const callback of imageProgressListeners) {
      try {
        callback(payload);
      } catch {
        /* 忽略单个订阅异常 */
      }
    }
  }

  async function dataUrlToShare(dataUrl, suggestedName) {
    const match = /^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/.exec(String(dataUrl || ''));
    if (!match) return { ok: false, error: '图片数据无效' };
    const extension = match[1].includes('jpeg') ? 'jpg' : match[1].includes('webp') ? 'webp' : 'png';
    return shareFile({
      fileName: suggestedName || `wendao-${Date.now()}.${extension}`,
      base64: match[2],
      mime: match[1],
      title: '保存画卷'
    });
  }

  const api = {
    appInfo,

    settings: {
      get: () => store.getSettings(),
      set: (patch) => store.setSettings(patch),
      clearKey: () => store.clearKey()
    },

    models: {
      fetch: async (baseURL, apiKey) => {
        try {
          const config = await store.getApiConfig();
          const result = await fetchModels({
            baseURL: String(baseURL || '').trim() || config.baseURL,
            apiKey: String(apiKey || '').trim() || config.apiKey
          });
          return { ...result, ok: true };
        } catch (error) {
          return { ok: false, error: errorText(error) };
        }
      }
    },

    profiles: {
      list: () => store.listProfiles(),
      save: async (payload) => {
        try {
          return { ok: true, profile: await store.saveProfile(payload), list: await store.listProfiles() };
        } catch (error) {
          return { ok: false, error: errorText(error) };
        }
      },
      remove: async (id) => {
        await store.deleteProfile(id);
        return { ok: true, list: await store.listProfiles() };
      },
      apply: async (id) => {
        try {
          return { ok: true, settings: await store.applyProfile(id), list: await store.listProfiles() };
        } catch (error) {
          return { ok: false, error: errorText(error) };
        }
      }
    },

    images: {
      generate: (jobId, payload = {}) => runImageJob(jobId, payload),
      test: (jobId, payload = {}) => runImageJob(jobId, payload, { test: true }),
      abort: (jobId) => {
        IMAGE_JOBS.get(jobId)?.abort();
        return true;
      },
      save: ({ dataUrl, suggestedName } = {}) => dataUrlToShare(dataUrl, suggestedName),
      comfyOptions: async (payload = {}) => {
        try {
          const config = await store.getImageConfig();
          return await fetchComfyOptions({
            baseURL: String(payload.baseURL || '').trim() || config.baseURL,
            apiKey: String(payload.apiKey || '').trim() || config.apiKey,
            fetchImpl: nativeFetch
          });
        } catch (error) {
          return { ok: false, error: errorText(error) };
        }
      },
      onProgress: (callback) => {
        imageProgressListeners.add(callback);
        return () => imageProgressListeners.delete(callback);
      }
    },

    illustrations: {
      save: async (key, dataUrl) => {
        try {
          return { ok: true, ...(await store.saveIllustration({ key, dataUrl })) };
        } catch (error) {
          return { ok: false, error: errorText(error) };
        }
      },
      load: async (keys) => {
        try {
          return { ok: true, images: await store.loadIllustrations(keys) };
        } catch (error) {
          return { ok: false, images: {}, error: errorText(error) };
        }
      }
    },

    legacy: {
      get: () => store.getLegacy(),
      award: (payload) => store.awardLegacy(payload),
      spend: (cost) => store.spendLegacy(cost)
    },

    saves: {
      list: () => store.listSaves(),
      get: (id) => store.getSave(id),
      put: (state) => store.putSave(state),
      remove: (id) => store.deleteSave(id),
      exportSave: async (id) => {
        const data = await store.getSave(id);
        if (!data) return { ok: false, error: '存档不存在' };
        return shareJson({ fileName: `${data.name || 'wendao'}-${id}.json`, data, title: '导出存档' });
      },
      importSave: async () => {
        const picked = await pickJsonFile();
        if (!picked.ok) return picked;
        try {
          return { ok: true, save: await store.importSaveData(picked.data) };
        } catch (error) {
          return { ok: false, error: errorText(error) };
        }
      }
    },

    lore: {
      list: () => store.listKind('lore'),
      activeEntries: () => store.listActiveLore(),
      save: (item) => store.saveKind('lore', item),
      remove: (id) => store.deleteKind('lore', id),
      importSillyTavern: () => pickJsonFile(),
      books: () => store.listLoreBooks(),
      saveBook: async (payload) => {
        try {
          return await store.saveLoreBook(payload);
        } catch (error) {
          return { ok: false, error: errorText(error) };
        }
      },
      deleteBook: async (id) => {
        try {
          return await store.deleteLoreBook(id);
        } catch (error) {
          return { ok: false, error: errorText(error) };
        }
      },
      setActiveBook: async (id) => {
        try {
          return await store.setActiveLoreBook(id);
        } catch (error) {
          return { ok: false, error: errorText(error) };
        }
      }
    },

    presets: {
      list: () => store.listKind('presets'),
      save: (item) => store.saveKind('presets', item),
      remove: (id) => store.deleteKind('presets', id),
      importSillyTavern: () => pickJsonFile()
    },

    llm,

    data: {
      info: async () => {
        const info = await appInfo();
        return {
          ok: true,
          root: info.dataPath,
          dataDir: info.dataPath,
          userData: '',
          custom: false
        };
      },
      chooseDir: async () => ({
        ok: false,
        error: '手机端数据固定保存在应用私有目录，无需更改'
      }),
      resetDir: async () => ({ ok: false, error: '手机端不支持恢复默认目录' }),
      restart: async () => {
        location.reload();
        return { ok: true };
      }
    },

    update
  };

  window.api = api;
  window.__wendaoMobile = true;
  return api;
}
