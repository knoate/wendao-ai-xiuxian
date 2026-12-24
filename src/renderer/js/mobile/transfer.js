import { textToBase64 } from '../../../shared/bytes.js';
import { getWendao } from './http.js';

function filesystem() {
  const plugin = globalThis.Capacitor?.Plugins?.Filesystem;
  if (!plugin) throw new Error('文件系统插件未就绪');
  return plugin;
}

/** 用系统文件选择器读取 JSON；用户取消时返回 canceled。 */
export function pickJsonFile() {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.json,application/json';
    input.style.position = 'fixed';
    input.style.left = '-9999px';
    document.body.appendChild(input);

    let settled = false;
    const finish = (value) => {
      if (settled) return;
      settled = true;
      input.remove();
      resolve(value);
    };

    input.addEventListener('change', async () => {
      const file = input.files?.[0];
      if (!file) {
        finish({ ok: false, canceled: true });
        return;
      }
      try {
        const text = (await file.text()).replace(/^\uFEFF/, '');
        finish({ ok: true, data: JSON.parse(text), fileName: file.name });
      } catch (error) {
        finish({ ok: false, error: `读取失败：${error?.message || error}` });
      }
    });
    input.addEventListener('cancel', () => finish({ ok: false, canceled: true }));
    input.click();
  });
}

/** 写进缓存目录并交给系统分享，用户可保存到文件、发送给好友。 */
export async function shareFile({ fileName, base64, mime = 'application/octet-stream', title } = {}) {
  const path = `wendao-share/${fileName}`;
  await filesystem().writeFile({
    path,
    data: String(base64 || ''),
    directory: 'CACHE',
    recursive: true
  });
  const { uri } = await filesystem().getUri({ path, directory: 'CACHE' });
  const share = globalThis.Capacitor?.Plugins?.Share;
  if (!share) {
    return { ok: false, error: `已生成文件：${uri}，但系统分享不可用` };
  }
  await share.share({ title: title || fileName, url: uri, dialogTitle: '导出问道数据' });
  return { ok: true, filePath: uri, mime };
}

export function shareJson({ fileName, data, title }) {
  return shareFile({
    fileName,
    base64: textToBase64(JSON.stringify(data, null, 2)),
    mime: 'application/json',
    title
  });
}

export function openExternal(url) {
  return getWendao().openUrl({ url });
}
