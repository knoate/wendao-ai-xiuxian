import test from 'node:test';
import assert from 'node:assert/strict';
import { compareVersions, parseUpdateManifest } from '../src/main/update.js';

test('版本号比较', () => {
  assert.equal(compareVersions('1.2.0', '1.1.9'), 1);
  assert.equal(compareVersions('v1.0.0', '1.0.0'), 0);
  assert.equal(compareVersions('0.9.9', '1.0.0'), -1);
  assert.equal(compareVersions('1.0.1', '1.0'), 1);
});

test('解析自建更新清单', () => {
  const info = parseUpdateManifest({
    version: '1.2.0',
    url: 'https://example.com/wendao-1.2.0.exe',
    notes: '新增世界书导入'
  });
  assert.equal(info.version, '1.2.0');
  assert.equal(info.downloadUrl, 'https://example.com/wendao-1.2.0.exe');
  assert.equal(info.canDownload, true);
  assert.equal(info.notes, '新增世界书导入');
});

test('解析 GitHub Releases 清单并选择 exe 资产', () => {
  const info = parseUpdateManifest({
    tag_name: 'v1.3.0',
    html_url: 'https://github.com/example/wendao/releases/tag/v1.3.0',
    body: '修复若干问题',
    assets: [
      { name: 'source.zip', browser_download_url: 'https://example.com/source.zip' },
      { name: 'wendao-1.3.0-portable.exe', browser_download_url: 'https://example.com/wendao.exe' }
    ]
  });
  assert.equal(info.version, '1.3.0');
  assert.equal(info.downloadUrl, 'https://example.com/wendao.exe');
  assert.equal(info.pageUrl, 'https://github.com/example/wendao/releases/tag/v1.3.0');
  assert.equal(info.canDownload, true);
});

test('发布页链接不会被当作 exe 下载地址', () => {
  const info = parseUpdateManifest({
    version: '2.0.0',
    html_url: 'https://example.com/releases/2.0.0'
  });
  assert.equal(info.canDownload, false);
  assert.equal(info.pageUrl, 'https://example.com/releases/2.0.0');
  assert.throws(() => parseUpdateManifest({}), /版本号/);
});
