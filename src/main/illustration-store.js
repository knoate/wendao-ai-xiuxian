import fs from 'node:fs';
import path from 'node:path';
import {
  ILLUSTRATION_EXTENSIONS,
  extensionOf,
  isValidIllustrationKey,
  mimeOfExtension,
  parseDataUrl
} from '../shared/illustration-core.js';

export { parseDataUrl };

/** 将绘卷写入数据目录，返回可存入存档的引用 key。 */
export function writeIllustrationFile(dir, { key, dataUrl } = {}) {
  const name = String(key || '');
  if (!isValidIllustrationKey(name)) throw new Error('绘卷 id 不合法');
  const parsed = parseDataUrl(dataUrl);
  if (!parsed) throw new Error('绘卷数据不是合法图片');
  const file = path.join(dir, `${name}.${extensionOf(parsed.mime)}`);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(file, parsed.bytes);
  return { key: name, file: path.basename(file) };
}

/** 按存档里的 key 批量读回 data URL，缺失的 key 自动忽略。 */
export function readIllustrationFiles(dir, keys = []) {
  const result = {};
  for (const key of (Array.isArray(keys) ? keys : []).slice(0, 12)) {
    const name = String(key || '');
    if (!isValidIllustrationKey(name)) continue;
    for (const ext of ILLUSTRATION_EXTENSIONS) {
      const file = path.join(dir, `${name}.${ext}`);
      if (!fs.existsSync(file)) continue;
      result[name] = `data:${mimeOfExtension(ext)};base64,${fs.readFileSync(file).toString('base64')}`;
      break;
    }
  }
  return result;
}
