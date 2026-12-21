import fs from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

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
    data.downloadUrl ?? data.url ?? data.exe ?? latest?.url ?? latest?.downloadUrl ?? ''
  ).trim();
  let pageUrl = String(
    data.pageUrl ?? data.html_url ?? data.releaseUrl ?? latest?.pageUrl ?? ''
  ).trim();
  const notes = String(data.notes ?? data.body ?? data.changelog ?? latest?.notes ?? '').slice(
    0,
    2000
  );

  if (Array.isArray(data.assets)) {
    const asset = data.assets.find((item) => {
      const url = String(item?.browser_download_url || item?.url || item?.name || '');
      return /\.exe($|\?)/i.test(url);
    });
    if (asset) downloadUrl = String(asset.browser_download_url || asset.url || downloadUrl).trim();
  }

  const canDownload = /^https?:\/\//i.test(downloadUrl) && /\.exe($|\?)/i.test(downloadUrl);
  if (!pageUrl && /^https?:\/\//i.test(downloadUrl) && !canDownload) pageUrl = downloadUrl;
  if (!pageUrl && typeof data.html_url === 'string') pageUrl = data.html_url;

  return {
    version,
    downloadUrl: canDownload ? downloadUrl : '',
    pageUrl,
    notes,
    canDownload
  };
}

export async function checkForUpdate({
  feedURL,
  currentVersion,
  timeoutMs = 12000,
  fetchImpl = fetch
}) {
  const url = String(feedURL || '').trim();
  if (!url) throw new Error('尚未配置更新源地址');
  if (!/^https?:\/\//i.test(url)) throw new Error('更新源地址必须以 http(s):// 开头');
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetchImpl(url, {
      headers: { Accept: 'application/json' },
      signal: controller.signal
    });
    if (!response.ok) throw new Error(`更新源返回 ${response.status}`);
    const info = parseUpdateManifest(await response.json());
    return {
      ok: true,
      ...info,
      currentVersion: String(currentVersion || ''),
      hasUpdate: compareVersions(info.version, currentVersion) > 0
    };
  } catch (error) {
    if (error?.name === 'AbortError') throw new Error('检查更新超时');
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

export async function downloadUpdate({
  url,
  version,
  downloadDir,
  fetchImpl = fetch
}) {
  const source = String(url || '').trim();
  if (!/^https?:\/\//i.test(source) || !/\.exe($|\?)/i.test(source)) {
    throw new Error('更新地址不是可下载的 exe 文件');
  }
  const directory = downloadDir || process.cwd();
  fs.mkdirSync(directory, { recursive: true });
  const safeVersion = String(version || 'latest').replace(/[^\w.-]/g, '');
  const filePath = path.join(directory, `wendao-ai-xiuxian-${safeVersion}-update.exe`);
  const response = await fetchImpl(source);
  if (!response.ok || !response.body) throw new Error(`下载失败：${response.status}`);
  await pipeline(Readable.fromWeb(response.body), fs.createWriteStream(filePath));
  return { ok: true, filePath };
}
