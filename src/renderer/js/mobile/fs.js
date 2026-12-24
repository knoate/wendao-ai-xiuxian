/**
 * 手机端文件访问：底层是 Capacitor Filesystem，数据放在 App 私有目录（卸载才会清除）。
 * 所有路径都相对于 Data 目录，例如 "wendao-data/settings.json"。
 */
const ROOT = 'wendao-data';
const DIRECTORY = 'DATA';

function plugin() {
  const filesystem = globalThis.Capacitor?.Plugins?.Filesystem;
  if (!filesystem) throw new Error('文件系统插件未就绪');
  return filesystem;
}

function fullPath(relative) {
  return relative ? `${ROOT}/${relative}` : ROOT;
}

function errorCode(error) {
  return String(error?.code || error?.message || error || '');
}

function isMissing(error) {
  return /NOT_FOUND|does not exist|not exist/i.test(errorCode(error));
}

export function createNativeFs() {
  return {
    async readText(relative) {
      try {
        const result = await plugin().readFile({
          path: fullPath(relative),
          directory: DIRECTORY,
          encoding: 'utf8'
        });
        return typeof result?.data === 'string' ? result.data : null;
      } catch (error) {
        if (isMissing(error)) return null;
        return null;
      }
    },

    async writeText(relative, text) {
      await plugin().writeFile({
        path: fullPath(relative),
        data: String(text ?? ''),
        directory: DIRECTORY,
        encoding: 'utf8',
        recursive: true
      });
    },

    async readBase64(relative) {
      try {
        const result = await plugin().readFile({
          path: fullPath(relative),
          directory: DIRECTORY
        });
        return typeof result?.data === 'string' && result.data ? result.data : null;
      } catch {
        return null;
      }
    },

    async writeBase64(relative, base64) {
      await plugin().writeFile({
        path: fullPath(relative),
        data: String(base64 || ''),
        directory: DIRECTORY,
        recursive: true
      });
    },

    async list(relativeDir) {
      try {
        const result = await plugin().readdir({
          path: fullPath(relativeDir),
          directory: DIRECTORY
        });
        return (result?.files || [])
          .filter((entry) => entry.type !== 'directory')
          .map((entry) => entry.name);
      } catch {
        return [];
      }
    },

    async remove(relative) {
      try {
        await plugin().deleteFile({ path: fullPath(relative), directory: DIRECTORY });
      } catch {
        /* 文件不存在时忽略 */
      }
    },

    async exists(relative) {
      try {
        await plugin().stat({ path: fullPath(relative), directory: DIRECTORY });
        return true;
      } catch {
        return false;
      }
    },

    async mkdir(relativeDir) {
      try {
        await plugin().mkdir({ path: fullPath(relativeDir), directory: DIRECTORY, recursive: true });
      } catch {
        /* 目录已存在时忽略 */
      }
    },

    label: '应用私有目录/wendao-data'
  };
}
