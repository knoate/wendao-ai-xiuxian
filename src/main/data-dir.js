import fs from 'node:fs';
import path from 'node:path';

const POINTER = 'data-location.json';

export function defaultUserDataPath() {
  return path.join(process.env.APPDATA || '', 'wendao-ai-xiuxian');
}

function pointerPath(userData) {
  return path.join(userData, POINTER);
}

export function readDataRoot(userData) {
  try {
    const config = JSON.parse(fs.readFileSync(pointerPath(userData), 'utf8'));
    const dir = typeof config?.dataDir === 'string' ? config.dataDir.trim() : '';
    if (dir && path.isAbsolute(dir) && fs.existsSync(dir)) return path.resolve(dir);
  } catch {
    /* 使用默认目录 */
  }
  return path.resolve(userData);
}

export function writeDataRoot(userData, dataDir) {
  fs.mkdirSync(userData, { recursive: true });
  fs.writeFileSync(
    pointerPath(userData),
    JSON.stringify({ dataDir: path.resolve(dataDir) }, null, 2),
    'utf8'
  );
}

export function clearDataRoot(userData) {
  try {
    fs.unlinkSync(pointerPath(userData));
  } catch {
    /* 原本就不存在 */
  }
}

export function isWritableDir(dir) {
  try {
    fs.mkdirSync(dir, { recursive: true });
    const probe = path.join(dir, `.wendao-write-${Date.now()}`);
    fs.writeFileSync(probe, 'ok', 'utf8');
    fs.unlinkSync(probe);
    return true;
  } catch {
    return false;
  }
}

export function copyGameData(fromRoot, toRoot) {
  const source = path.join(fromRoot, 'wendao-data');
  const target = path.join(toRoot, 'wendao-data');
  if (!fs.existsSync(source) || path.resolve(source) === path.resolve(target)) return false;
  if (path.resolve(target).startsWith(`${path.resolve(source)}${path.sep}`)) return false;
  try {
    if (fs.existsSync(target) && fs.readdirSync(target).length > 0) return false;
    fs.cpSync(source, target, { recursive: true });
    return true;
  } catch {
    return false;
  }
}
