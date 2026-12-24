import { request, getWendao } from './http.js';
import { openExternal } from './transfer.js';

/** 比较版本号，返回 1 / 0 / -1。 */
export function compareVersions(a, b) {
  const left = String(a || '0').replace(/^v/i, '').split(/[.+-]/).map((part) => parseInt(part, 10) || 0);
  const right = String(b || '0').replace(/^v/i, '').split(/[.+-]/).map((part) => parseInt(part, 10) || 0);
  const length = Math.max(left.length, right.length);
  for (let i = 0; i < length; i += 1) {
    const diff = (left[i] || 0) - (right[i] || 0);
    if (diff !== 0) return diff > 0 ? 1 : -1;
  }
  return 0;
}

function isApk(url) {
  return /^https?:\/\//i.test(url) && /\.apk($|\?)/i.test(url);
}

/** 解析更新清单：优先取 .apk 资源，兼容 version / latest 等常见写法。 */
export function parseUpdateManifest(data) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw new Error('更新清单格式无效');
  }
  const latest = data.latest && typeof data.latest === 'object' ? data.latest : null;
  const version = String(
    data.version ?? data.latestVersion ?? data.tag_name ?? latest?.version ?? data.name ?? ''
  )
    .trim()
    .replace(/^v/i, '');
  if (!version) throw new Error('更新清单缺少版本号');

  let downloadUrl = String(
    data.downloadUrl ?? data.apk ?? data.url ?? latest?.downloadUrl ?? latest?.url ?? ''
  ).trim();
  let pageUrl = String(
    data.pageUrl ?? data.html_url ?? data.releaseUrl ?? latest?.pageUrl ?? ''
  ).trim();
  const notes = String(data.notes ?? data.body ?? data.changelog ?? latest?.notes ?? '').slice(
    0,
    2000
  );

  if (Array.isArray(data.assets)) {
    const asset = data.assets.find((item) => isApk(String(item?.browser_download_url || item?.url || '')));
    if (asset) downloadUrl = String(asset.browser_download_url || asset.url).trim();
  }

  const canDownload = isApk(downloadUrl);
  if (!pageUrl && !canDownload && /^https?:\/\//i.test(downloadUrl)) pageUrl = downloadUrl;

  return { version, downloadUrl: canDownload ? downloadUrl : '', pageUrl, notes, canDownload };
}

export function createUpdate({ store, getVersion }) {
  const listeners = new Set();

  async function check(feedURL) {
    const settings = await store.getSettings();
    const url = String(feedURL || settings.update?.checkURL || '').trim();
    if (!url) throw new Error('尚未配置更新源地址');
    if (!/^https?:\/\//i.test(url)) throw new Error('更新源地址必须以 http(s):// 开头');

    const response = await request({
      url,
      headers: { Accept: 'application/json' },
      timeoutMs: 15000
    });
    if (response.status < 200 || response.status >= 300) {
      throw new Error(`更新源返回 ${response.status}`);
    }
    let data;
    try {
      data = JSON.parse(response.body);
    } catch {
      throw new Error('更新清单不是合法 JSON');
    }
    const info = parseUpdateManifest(data);
    const currentVersion = String(getVersion() || '');
    return {
      ok: true,
      ...info,
      currentVersion,
      hasUpdate: compareVersions(info.version, currentVersion) > 0
    };
  }

  async function download({ url, version } = {}) {
    if (!isApk(String(url || ''))) return { ok: false, error: '下载地址必须是 .apk 文件' };
    return getWendao().downloadApk({ url, version });
  }

  async function run(filePath) {
    return getWendao().installApk({ filePath });
  }

  function onAvailable(callback) {
    listeners.add(callback);
    return () => listeners.delete(callback);
  }

  async function checkInBackground() {
    try {
      const settings = await store.getSettings();
      if (settings.update?.enabled === false || !settings.update?.checkURL) return;
      const info = await check('');
      if (!info.hasUpdate) return;
      for (const callback of listeners) {
        try {
          callback(info);
        } catch {
          /* 忽略单个订阅异常 */
        }
      }
    } catch {
      /* 自动检查失败保持静默 */
    }
  }

  return { check, download, run, open: openExternal, onAvailable, checkInBackground };
}
