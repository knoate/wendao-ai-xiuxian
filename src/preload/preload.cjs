const { contextBridge, ipcRenderer } = require('electron');

function on(channel, callback) {
  const handler = (_event, payload) => callback(payload);
  ipcRenderer.on(channel, handler);
  return () => ipcRenderer.removeListener(channel, handler);
}

contextBridge.exposeInMainWorld('api', {
  appInfo: () => ipcRenderer.invoke('app:info'),

  settings: {
    get: () => ipcRenderer.invoke('settings:get'),
    set: (patch) => ipcRenderer.invoke('settings:set', patch),
    clearKey: () => ipcRenderer.invoke('settings:clearKey')
  },

  models: {
    fetch: (baseURL, apiKey) => ipcRenderer.invoke('models:fetch', { baseURL, apiKey })
  },

  profiles: {
    list: () => ipcRenderer.invoke('profile:list'),
    save: (payload) => ipcRenderer.invoke('profile:save', payload),
    remove: (id) => ipcRenderer.invoke('profile:delete', id),
    apply: (id) => ipcRenderer.invoke('profile:apply', id)
  },

  images: {
    generate: (jobId, payload) => ipcRenderer.invoke('image:generate', { jobId, ...payload }),
    test: (jobId, payload) => ipcRenderer.invoke('image:test', { jobId, ...payload }),
    abort: (jobId) => ipcRenderer.invoke('image:abort', { jobId }),
    save: (payload) => ipcRenderer.invoke('image:save', payload),
    comfyOptions: (payload) => ipcRenderer.invoke('image:comfy-options', payload),
    onProgress: (callback) => on('image:progress', callback)
  },

  illustrations: {
    save: (key, dataUrl) => ipcRenderer.invoke('illustration:save', { key, dataUrl }),
    load: (keys) => ipcRenderer.invoke('illustration:load', { keys })
  },

  legacy: {
    get: () => ipcRenderer.invoke('legacy:get'),
    award: (payload) => ipcRenderer.invoke('legacy:award', payload),
    spend: (cost) => ipcRenderer.invoke('legacy:spend', cost)
  },

  saves: {
    list: () => ipcRenderer.invoke('save:list'),
    get: (id) => ipcRenderer.invoke('save:get', id),
    put: (state) => ipcRenderer.invoke('save:put', state),
    remove: (id) => ipcRenderer.invoke('save:delete', id),
    exportSave: (id) => ipcRenderer.invoke('save:export', id),
    importSave: () => ipcRenderer.invoke('save:import')
  },

  lore: {
    list: () => ipcRenderer.invoke('lore:list'),
    activeEntries: () => ipcRenderer.invoke('lore:active'),
    save: (item) => ipcRenderer.invoke('lore:save', item),
    remove: (id) => ipcRenderer.invoke('lore:delete', id),
    importSillyTavern: () => ipcRenderer.invoke('lore:import-st'),
    books: () => ipcRenderer.invoke('lore:books'),
    saveBook: (payload) => ipcRenderer.invoke('lore:book-save', payload),
    deleteBook: (id) => ipcRenderer.invoke('lore:book-delete', id),
    setActiveBook: (id) => ipcRenderer.invoke('lore:book-active', id)
  },

  presets: {
    list: () => ipcRenderer.invoke('preset:list'),
    save: (item) => ipcRenderer.invoke('preset:save', item),
    remove: (id) => ipcRenderer.invoke('preset:delete', id),
    importSillyTavern: () => ipcRenderer.invoke('preset:import-st')
  },

  llm: {
    chat: (reqId, messages, opts) => ipcRenderer.invoke('llm:chat', { reqId, messages, opts }),
    abort: (reqId) => ipcRenderer.invoke('llm:abort', { reqId }),
    onDelta: (callback) => on('llm:delta', callback),
    logs: () => ipcRenderer.invoke('llm:logs'),
    clearLogs: () => ipcRenderer.invoke('llm:logs:clear')
  },

  data: {
    info: () => ipcRenderer.invoke('data:info'),
    chooseDir: () => ipcRenderer.invoke('data:choose'),
    resetDir: () => ipcRenderer.invoke('data:reset'),
    restart: () => ipcRenderer.invoke('data:restart')
  },

  update: {
    check: (feedURL) => ipcRenderer.invoke('update:check', { feedURL }),
    download: (payload) => ipcRenderer.invoke('update:download', payload),
    open: (url) => ipcRenderer.invoke('update:open', { url }),
    run: (filePath) => ipcRenderer.invoke('update:run', { filePath }),
    onAvailable: (callback) => on('update:available', callback)
  }
});
