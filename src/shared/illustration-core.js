import { base64ToBytes } from './bytes.js';

const KEY_PATTERN = /^[A-Za-z0-9_-]{1,80}$/;
const DATA_URL_PATTERN = /^data:(image\/[a-z0-9.+-]+);base64,([\s\S]+)$/i;

export const ILLUSTRATION_EXTENSIONS = ['png', 'jpg', 'webp', 'gif', 'svg'];

export function isValidIllustrationKey(value) {
  return KEY_PATTERN.test(String(value || ''));
}

/** 把 data URL 拆成 mime 与二进制，非图片数据直接返回 null。 */
export function parseDataUrl(dataUrl) {
  const match = DATA_URL_PATTERN.exec(String(dataUrl || ''));
  if (!match) return null;
  return { mime: match[1].toLowerCase(), bytes: base64ToBytes(match[2]) };
}

export function extensionOf(mime) {
  if (mime === 'image/jpeg') return 'jpg';
  if (mime === 'image/svg+xml') return 'svg';
  return mime.split('/')[1] || 'png';
}

export function mimeOfExtension(ext) {
  return ext === 'jpg' ? 'image/jpeg' : `image/${ext}`;
}
