import fs from 'node:fs';
import path from 'node:path';

const KEY_PATTERN = /^[A-Za-z0-9_-]{1,80}$/;
const EXTENSIONS = ['png', 'jpg', 'webp', 'gif', 'svg'];
const DATA_URL_PATTERN = /^data:(image\/[a-z0-9.+-]+);base64,([\s\S]+)$/i;

/** 把 data URL 拆成 mime 与二进制，非图片数据直接拒绝。 */
export function parseDataUrl(dataUrl) {
  const match = DATA_URL_PATTERN.exec(String(dataUrl || ''));
  if (!match) return null;
  return { mime: match[1].toLowerCase(), buffer: Buffer.from(match[2], 'base64') };
}

function extensionOf(mime) {
  if (mime === 'image/jpeg') return 'jpg';
  if (mime === 'image/svg+xml') return 'svg';
  return mime.split('/')[1] || 'png';
}

/** 将绘卷写入数据目录，返回可存入存档的引用 key。 */
export function writeIllustrationFile(dir, { key, dataUrl } = {}) {
  const name = String(key || '');
  if (!KEY_PATTERN.test(name)) throw new Error('绘卷 id 不合法');
  const parsed = parseDataUrl(dataUrl);
  if (!parsed) throw new Error('绘卷数据不是合法图片');
  const file = path.join(dir, `${name}.${extensionOf(parsed.mime)}`);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(file, parsed.buffer);
  return { key: name, file: path.basename(file) };
}

/** 按存档里的 key 批量读回 data URL，缺失的 key 自动忽略。 */
export function readIllustrationFiles(dir, keys = []) {
  const result = {};
  for (const key of (Array.isArray(keys) ? keys : []).slice(0, 12)) {
    const name = String(key || '');
    if (!KEY_PATTERN.test(name)) continue;
    for (const ext of EXTENSIONS) {
      const file = path.join(dir, `${name}.${ext}`);
      if (!fs.existsSync(file)) continue;
      const mime = ext === 'jpg' ? 'image/jpeg' : `image/${ext}`;
      result[name] = `data:${mime};base64,${fs.readFileSync(file).toString('base64')}`;
      break;
    }
  }
  return result;
}
