/**
 * 跨平台二进制与 base64 互转：桌面端有 Buffer，手机 WebView 只有 btoa/atob。
 */
const BASE64_CHUNK = 0x8000;

export function bytesToBase64(bytes) {
  const view = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes || []);
  if (typeof Buffer !== 'undefined') return Buffer.from(view).toString('base64');
  let binary = '';
  for (let index = 0; index < view.length; index += BASE64_CHUNK) {
    binary += String.fromCharCode.apply(null, view.subarray(index, index + BASE64_CHUNK));
  }
  return btoa(binary);
}

export function base64ToBytes(value) {
  const text = String(value || '');
  if (typeof Buffer !== 'undefined') return new Uint8Array(Buffer.from(text, 'base64'));
  const binary = atob(text);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return bytes;
}

export function textToBase64(text) {
  const value = String(text ?? '');
  if (typeof Buffer !== 'undefined') return Buffer.from(value, 'utf8').toString('base64');
  return btoa(unescape(encodeURIComponent(value)));
}

export function base64ToText(value) {
  if (typeof Buffer !== 'undefined') return Buffer.from(String(value || ''), 'base64').toString('utf8');
  return decodeURIComponent(escape(atob(String(value || ''))));
}
