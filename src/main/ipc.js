import fs from 'node:fs';
import path from 'node:path';
import { ipcMain, app, safeStorage, dialog, BrowserWindow, shell } from 'electron';
import * as store from './store.js';
import { streamChat, fetchModels } from './llm.js';
import {
  appendLlmLog,
  readLlmLogs,
  clearLlmLogs,
  llmCallLabel,
  estimateMessagesTokens,
  estimateTokens
} from './llm-logs.js';
import { generateImage, generateImageBatch, fetchComfyOptions } from './image.js';
import { exportSaveDialog, importSaveDialog, importJsonDialog } from './dialogs.js';
import {
  readDataRoot,
  writeDataRoot,
  clearDataRoot,
  isWritableDir,
  copyGameData
} from './data-dir.js';
import { checkForUpdate, downloadUpdate } from './update.js';

function userDataRoot() {
  return path.join(app.getPath('appData'), 'wendao-ai-xiuxian');
}

function llmLogPath() {
  return path.join(store.getDataPath(), 'llm-logs.json');
}

const controllers = new Map();
const imageJobs = new Map();

const KIND_MAP = {
  lore: 'lore',
  preset: 'presets'
};

export function registerIpc() {
  ipcMain.handle('app:info', () => ({
    version: app.getVersion(),
    name: app.getName(),
    electron: process.versions.electron,
    chrome: process.versions.chrome,
    node: process.versions.node,
    dataPath: store.getDataPath(),
    encryption: (() => {
      try {
        return safeStorage.isEncryptionAvailable();
      } catch {
        return false;
      }
    })()
  }));

  ipcMain.handle('settings:get', () => store.getSettings());
  ipcMain.handle('settings:set', (event, patch) => store.setSettings(patch));
  ipcMain.handle('settings:clearKey', () => store.clearKey());

  ipcMain.handle('models:fetch', async (event, payload = {}) => {
    try {
      const cfg = store.getApiConfig();
      const baseURL = String(payload.baseURL || '').trim() || cfg.baseURL;
      const apiKey = String(payload.apiKey || '').trim() || cfg.apiKey;
      const result = await fetchModels({ baseURL, apiKey });
      return { ...result, ok: true };
    } catch (error) {
      return { ok: false, error: error?.message || String(error) };
    }
  });

  ipcMain.handle('profile:list', () => store.listProfiles());
  ipcMain.handle('profile:save', (event, payload) => {
    try {
      return { ok: true, profile: store.saveProfile(payload), list: store.listProfiles() };
    } catch (error) {
      return { ok: false, error: error?.message || String(error) };
    }
  });
  ipcMain.handle('profile:delete', (event, id) => {
    store.deleteProfile(id);
    return { ok: true, list: store.listProfiles() };
  });
  ipcMain.handle('profile:apply', (event, id) => {
    try {
      return { ok: true, settings: store.applyProfile(id), list: store.listProfiles() };
    } catch (error) {
      return { ok: false, error: error?.message || String(error) };
    }
  });

  ipcMain.handle('image:generate', async (event, payload = {}) => {
    const { jobId, prompt, negative, width, height, size, count } = payload;
    if (!jobId) return { ok: false, error: '缺少任务 id' };
    const config = store.getImageConfig();
    const controller = new AbortController();
    imageJobs.set(jobId, controller);
    try {
      const result = await generateImageBatch({
        provider: config.provider,
        baseURL: config.baseURL,
        apiKey: config.apiKey,
        model: config.provider === 'novelai' ? config.naiModel || config.model : config.model,
        size: size || config.size,
        count: count || config.count,
        prompt,
        negative: negative ?? config.negative,
        width: width || config.width,
        height: height || config.height,
        steps: config.steps,
        cfg: config.cfg,
        sampler: config.provider === 'novelai' ? config.naiSampler : config.sampler,
        prefix: config.naiPrefix,
        suffix: config.naiSuffix,
        scheduler: config.scheduler,
        vae: config.vae,
        clip: config.clip,
        checkpoint: config.checkpoint,
        workflow: config.workflow,
        seed: config.seed,
        timeoutMs: Math.max(1000, (Number(config.timeout) || 1800) * 1000),
        signal: controller.signal,
        onProgress: (info) => {
          if (!event.sender.isDestroyed()) {
            event.sender.send('image:progress', { jobId, ...info });
          }
        }
      });
      return { ok: true, ...result };
    } catch (error) {
      if (error?.name === 'AbortError' || controller.signal.aborted) {
        return { ok: false, aborted: true, error: '已中止图片生成' };
      }
      return { ok: false, error: error?.message || String(error) };
    } finally {
      imageJobs.delete(jobId);
    }
  });

  ipcMain.handle('image:test', async (event, payload = {}) => {
    const { jobId, config: overrides = {}, apiKey, prompt } = payload;
    if (!jobId) return { ok: false, error: '缺少任务 id' };
    const config = { ...store.getImageConfig(), ...(overrides || {}) };
    const controller = new AbortController();
    imageJobs.set(jobId, controller);
    const startedAt = Date.now();
    try {
      const result = await generateImage({
        provider: config.provider,
        baseURL: config.baseURL,
        apiKey: String(apiKey || '').trim() || config.apiKey,
        model: config.provider === 'novelai' ? config.naiModel || config.model : config.model,
        size: config.size,
        prompt:
          String(prompt || '').trim() ||
          '仙侠插画，白衣修士立于云海飞舟船头，衣袂翻飞，灵光成罩，晨曦云海，画面细节丰富',
        negative: config.negative,
        width: config.width,
        height: config.height,
        steps: config.steps,
        cfg: config.cfg,
        sampler: config.provider === 'novelai' ? config.naiSampler : config.sampler,
        prefix: config.naiPrefix,
        suffix: config.naiSuffix,
        scheduler: config.scheduler,
        vae: config.vae,
        clip: config.clip,
        checkpoint: config.checkpoint,
        workflow: config.workflow,
        seed: config.seed,
        timeoutMs: Math.max(1000, (Number(config.timeout) || 1800) * 1000),
        signal: controller.signal,
        onProgress: (info) => {
          if (!event.sender.isDestroyed()) {
            event.sender.send('image:progress', { jobId, ...info });
          }
        }
      });
      return { ok: true, ...result, elapsedMs: Date.now() - startedAt };
    } catch (error) {
      if (error?.name === 'AbortError' || controller.signal.aborted) {
        return { ok: false, aborted: true, error: '已中止生图测试' };
      }
      return { ok: false, error: error?.message || String(error) };
    } finally {
      imageJobs.delete(jobId);
    }
  });

  ipcMain.handle('illustration:save', (event, { key, dataUrl } = {}) => {
    try {
      return { ok: true, ...store.saveIllustration({ key, dataUrl }) };
    } catch (error) {
      return { ok: false, error: error?.message || String(error) };
    }
  });

  ipcMain.handle('illustration:load', (event, { keys } = {}) => {
    try {
      return { ok: true, images: store.loadIllustrations(keys) };
    } catch (error) {
      return { ok: false, images: {}, error: error?.message || String(error) };
    }
  });

  ipcMain.handle('image:abort', (event, { jobId } = {}) => {
    imageJobs.get(jobId)?.abort();
    return true;
  });

  ipcMain.handle('image:comfy-options', async (event, payload = {}) => {
    const config = store.getImageConfig();
    try {
      const result = await fetchComfyOptions({
        baseURL: String(payload.baseURL || '').trim() || config.baseURL,
        apiKey: String(payload.apiKey || '').trim() || config.apiKey
      });
      return result;
    } catch (error) {
      return { ok: false, error: error?.message || String(error) };
    }
  });

  ipcMain.handle('image:save', async (event, { dataUrl, suggestedName } = {}) => {
    const match = /^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/.exec(String(dataUrl || ''));
    if (!match) return { ok: false, error: '图片数据无效' };
    const extension = match[1].includes('jpeg') ? 'jpg' : match[1].includes('webp') ? 'webp' : 'png';
    const win = BrowserWindow.fromWebContents(event.sender);
    const { canceled, filePath } = await dialog.showSaveDialog(win, {
      title: '保存画卷',
      defaultPath: suggestedName || `wendao-${Date.now()}.${extension}`,
      filters: [{ name: '图片', extensions: ['png', 'jpg', 'webp'] }]
    });
    if (canceled || !filePath) return { ok: false, canceled: true };
    try {
      fs.writeFileSync(filePath, Buffer.from(match[2], 'base64'));
      return { ok: true, filePath };
    } catch (error) {
      return { ok: false, error: `保存失败：${error?.message || error}` };
    }
  });

  ipcMain.handle('save:list', () => store.listSaves());
  ipcMain.handle('save:get', (event, id) => store.getSave(id));
  ipcMain.handle('save:put', (event, state) => store.putSave(state));
  ipcMain.handle('save:delete', (event, id) => store.deleteSave(id));
  ipcMain.handle('save:export', async (event, id) => {
    const data = store.saveExportData(id);
    if (!data) return { ok: false, error: '存档不存在' };
    return exportSaveDialog(event, data, `${data.name || 'wendao'}-${id}.json`);
  });
  ipcMain.handle('save:import', async (event) => {
    const result = await importSaveDialog(event);
    if (!result.ok) return result;
    try {
      const saved = store.importSaveData(result.data);
      return { ok: true, save: saved };
    } catch (err) {
      return { ok: false, error: err?.message || String(err) };
    }
  });

  for (const [prefix, kind] of Object.entries(KIND_MAP)) {
    ipcMain.handle(`${prefix}:list`, () => store.listKind(kind));
    ipcMain.handle(`${prefix}:save`, (event, item) => store.saveKind(kind, item));
    ipcMain.handle(`${prefix}:delete`, (event, id) => store.deleteKind(kind, id));
  }

  ipcMain.handle('legacy:get', () => store.getLegacy());
  ipcMain.handle('legacy:award', (event, payload) => store.awardLegacy(payload));
  ipcMain.handle('legacy:spend', (event, cost) => store.spendLegacy(cost));

  ipcMain.handle('lore:books', () => store.listLoreBooks());
  ipcMain.handle('lore:active', () => store.listActiveLore());
  ipcMain.handle('lore:book-save', (event, payload) => {
    try {
      return store.saveLoreBook(payload);
    } catch (error) {
      return { ok: false, error: error?.message || String(error) };
    }
  });
  ipcMain.handle('lore:book-delete', (event, id) => {
    try {
      return store.deleteLoreBook(id);
    } catch (error) {
      return { ok: false, error: error?.message || String(error) };
    }
  });
  ipcMain.handle('lore:book-active', (event, id) => {
    try {
      return store.setActiveLoreBook(id);
    } catch (error) {
      return { ok: false, error: error?.message || String(error) };
    }
  });

  ipcMain.handle('preset:import-st', (event) =>
    importJsonDialog(event, { title: '导入 SillyTavern 预设' })
  );

  ipcMain.handle('lore:import-st', (event) =>
    importJsonDialog(event, { title: '导入 SillyTavern 世界书' })
  );

  ipcMain.handle('data:info', () => {
    const userData = userDataRoot();
    const root = readDataRoot(userData);
    return {
      ok: true,
      root,
      dataDir: path.join(root, 'wendao-data'),
      userData,
      custom: path.resolve(root) !== path.resolve(userData)
    };
  });

  ipcMain.handle('data:choose', async (event) => {
    const win = BrowserWindow.fromWebContents(event.sender);
    const { canceled, filePaths } = await dialog.showOpenDialog(win, {
      title: '选择数据目录',
      properties: ['openDirectory', 'createDirectory']
    });
    if (canceled || !filePaths?.length) return { ok: false, canceled: true };
    const chosen = path.resolve(filePaths[0]);
    if (!isWritableDir(chosen)) return { ok: false, error: '该目录不可写' };
    const userData = userDataRoot();
    const current = readDataRoot(userData);
    if (chosen === path.resolve(userData)) {
      clearDataRoot(userData);
      return {
        ok: true,
        root: path.resolve(userData),
        dataDir: path.join(userData, 'wendao-data'),
        custom: false,
        copied: false,
        restart: true
      };
    }
    const copied = copyGameData(current, chosen);
    writeDataRoot(userData, chosen);
    return {
      ok: true,
      root: chosen,
      dataDir: path.join(chosen, 'wendao-data'),
      custom: true,
      copied,
      restart: true
    };
  });

  ipcMain.handle('data:reset', () => {
    clearDataRoot(userDataRoot());
    return { ok: true, restart: true };
  });

  ipcMain.handle('data:restart', () => {
    app.relaunch();
    app.exit(0);
    return { ok: true };
  });

  ipcMain.handle('update:check', async (event, { feedURL } = {}) => {
    try {
      const config = store.getSettings().update || {};
      const url = String(feedURL || config.checkURL || '').trim();
      return await checkForUpdate({ feedURL: url, currentVersion: app.getVersion() });
    } catch (error) {
      return { ok: false, error: error?.message || String(error) };
    }
  });

  ipcMain.handle('update:download', async (event, { url, version } = {}) => {
    try {
      return await downloadUpdate({
        url,
        version,
        downloadDir: app.getPath('downloads')
      });
    } catch (error) {
      return { ok: false, error: error?.message || String(error) };
    }
  });

  ipcMain.handle('update:open', async (event, { url } = {}) => {
    if (!/^https?:\/\//i.test(String(url || ''))) return { ok: false, error: '链接无效' };
    await shell.openExternal(String(url));
    return { ok: true };
  });

  ipcMain.handle('update:run', async (event, { filePath } = {}) => {
    if (!filePath || !fs.existsSync(filePath)) return { ok: false, error: '更新文件不存在' };
    const error = await shell.openPath(filePath);
    return error ? { ok: false, error } : { ok: true };
  });

  ipcMain.handle('llm:chat', async (event, { reqId, messages, opts = {} }) => {
    const cfg = store.getApiConfig(opts.route || 'narrative');
    if (cfg.error) return {ok:false,error:cfg.error};
    if (!cfg.apiKey) {
      return { ok: false, error: '尚未配置 API Key，请先在「设置」中填写。' };
    }
    const controller = new AbortController();
    controllers.set(reqId, controller);
    const startedAt = Date.now();
    const model = opts.model || cfg.model;
    const temperature = opts.temperature ?? cfg.temperature;
    const topP = opts.topP ?? cfg.topP;
    const maxTokens = opts.maxTokens ?? cfg.maxTokens;
    let status = 'ok';
    let errorText = '';
    let replyChars = 0;
    let replyText = '';
    let usage = null;
    try {
      const result = await streamChat({
        baseURL: cfg.baseURL,
        apiKey: cfg.apiKey,
        model,
        messages,
        temperature,
        topP,
        maxTokens,
        signal: controller.signal,
        onDelta: (text) => {
          if (!event.sender.isDestroyed()) {
            event.sender.send('llm:delta', { reqId, text });
          }
        }
      });
      replyText = String(result.text || '');
      replyChars = replyText.length;
      usage = result.usage || null;
      return { ok: true, text: result.text };
    } catch (err) {
      if (err?.name === 'AbortError' || controller.signal.aborted) {
        status = 'aborted';
        errorText = '已中止生成';
        return { ok: false, aborted: true, error: '已中止生成' };
      }
      status = 'error';
      errorText = err?.message || String(err);
      return { ok: false, error: errorText };
    } finally {
      controllers.delete(reqId);
      appendLlmLog(llmLogPath(), {
        id: reqId,
        time: new Date().toISOString(),
        label: llmCallLabel(reqId, opts.route),
        route: opts.route || 'narrative',
        model,
        temperature,
        topP,
        maxTokens,
        messages,
        status,
        error: errorText,
        durationMs: Date.now() - startedAt,
        replyChars,
        usage:
          usage || {
            promptTokens: estimateMessagesTokens(messages),
            completionTokens: estimateTokens(replyText),
            totalTokens: estimateMessagesTokens(messages) + estimateTokens(replyText),
            estimated: true
          }
      });
    }
  });

  ipcMain.handle('llm:logs', () => ({ ok: true, logs: readLlmLogs(llmLogPath()) }));

  ipcMain.handle('llm:logs:clear', () => ({ ok: true, logs: clearLlmLogs(llmLogPath()) }));

  ipcMain.handle('llm:abort', (event, { reqId }) => {
    const controller = controllers.get(reqId);
    if (controller) controller.abort();
    return true;
  });
}
