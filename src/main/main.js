import { app, BrowserWindow, session, dialog } from 'electron';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { initStore, getSettings } from './store.js';
import { registerIpc } from './ipc.js';
import { readDataRoot } from './data-dir.js';
import { checkForUpdate } from './update.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
let mainWindow = null;

// Electron 配置固定放在默认目录；游戏数据可通过 data-location.json 指向自定义目录。
const USER_DATA = path.join(app.getPath('appData'), 'wendao-ai-xiuxian');
app.setPath('userData', USER_DATA);
const DATA_ROOT = readDataRoot(USER_DATA);

function applyCsp() {
  session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
    callback({
      responseHeaders: {
        ...details.responseHeaders,
        'Content-Security-Policy': [
          "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self' data:; connect-src 'self'"
        ]
      }
    });
  });
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1120,
    minHeight: 700,
    backgroundColor: '#0f0e0c',
    title: '问道 · AI修仙',
    icon: path.join(__dirname, '../../build/icon.png'),
    show: false,
    webPreferences: {
      preload: path.join(__dirname, '../preload/preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false
    }
  });

  mainWindow.setMenuBarVisibility(false);
  mainWindow.loadFile(path.join(__dirname, '../renderer/index.html'));
  mainWindow.once('ready-to-show', () => mainWindow.show());
  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

app.whenReady().then(() => {
  try {
    initStore(DATA_ROOT);
  } catch (error) {
    dialog.showErrorBox(
      '数据目录不可写',
      `无法初始化存档目录：\n${app.getPath('userData')}\n\n${error?.message || error}\n\n请检查该目录的写入权限后重试。`
    );
    app.quit();
    return;
  }
  registerIpc();
  applyCsp();
  createWindow();
  scheduleUpdateCheck();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
}).catch((error) => {
  dialog.showErrorBox('启动失败', String(error?.stack || error));
  app.quit();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

async function scheduleUpdateCheck() {
  try {
    const config = getSettings().update || {};
    if (config.enabled === false || !config.checkURL) return;
    await new Promise((resolve) => setTimeout(resolve, 2000));
    const info = await checkForUpdate({
      feedURL: config.checkURL,
      currentVersion: app.getVersion()
    });
    if (info.ok && info.hasUpdate && mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('update:available', info);
    }
  } catch {
    /* 自动检查失败时保持静默 */
  }
}
