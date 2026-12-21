import fs from 'node:fs';
import path from 'node:path';
import { dialog, BrowserWindow } from 'electron';

export async function exportSaveDialog(event, data, suggestedName) {
  const win = BrowserWindow.fromWebContents(event.sender);
  const { canceled, filePath } = await dialog.showSaveDialog(win, {
    title: '导出存档',
    defaultPath: suggestedName || 'wendao-save.json',
    filters: [{ name: '问道存档', extensions: ['json'] }]
  });
  if (canceled || !filePath) return { ok: false, canceled: true };
  fs.writeFileSync(filePath, JSON.stringify(data, null, 2), 'utf8');
  return { ok: true, filePath };
}

export async function importSaveDialog(event) {
  const win = BrowserWindow.fromWebContents(event.sender);
  const { canceled, filePaths } = await dialog.showOpenDialog(win, {
    title: '导入存档',
    properties: ['openFile'],
    filters: [{ name: '问道存档', extensions: ['json'] }]
  });
  if (canceled || !filePaths?.length) return { ok: false, canceled: true };
  try {
    const data = JSON.parse(fs.readFileSync(filePaths[0], 'utf8'));
    return { ok: true, data, filePath: filePaths[0] };
  } catch (err) {
    return { ok: false, error: `读取失败：${err?.message || err}` };
  }
}

export async function importJsonDialog(event, { title = '导入 JSON 文件' } = {}) {
  const win = BrowserWindow.fromWebContents(event.sender);
  const { canceled, filePaths } = await dialog.showOpenDialog(win, {
    title,
    properties: ['openFile'],
    filters: [{ name: 'JSON 预设', extensions: ['json'] }]
  });
  if (canceled || !filePaths?.length) return { ok: false, canceled: true };
  try {
    const raw = fs.readFileSync(filePaths[0], 'utf8').replace(/^\uFEFF/, '');
    const data = JSON.parse(raw);
    return { ok: true, data, fileName: path.basename(filePaths[0]), filePath: filePaths[0] };
  } catch (err) {
    return { ok: false, error: `读取失败：${err?.message || err}` };
  }
}
