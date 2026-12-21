import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  parseDataUrl,
  readIllustrationFiles,
  writeIllustrationFile
} from '../src/main/illustration-store.js';

function tempDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'wendao-ill-'));
}

test('绘卷写入后可按 key 读回', () => {
  const dir = tempDir();
  const dataUrl = `data:image/png;base64,${Buffer.from('png-bytes').toString('base64')}`;
  const saved = writeIllustrationFile(dir, { key: 'ill_abc123', dataUrl });
  assert.equal(saved.key, 'ill_abc123');
  assert.ok(fs.existsSync(path.join(dir, 'ill_abc123.png')));

  const loaded = readIllustrationFiles(dir, ['ill_abc123', 'ill_missing']);
  assert.equal(loaded.ill_abc123, dataUrl);
  assert.equal(loaded.ill_missing, undefined);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('绘卷 key 与数据格式会被校验', () => {
  const dir = tempDir();
  assert.equal(parseDataUrl('not-a-data-url'), null);
  assert.throws(
    () => writeIllustrationFile(dir, { key: '../escape', dataUrl: 'data:image/png;base64,AA==' }),
    /不合法/
  );
  assert.throws(
    () => writeIllustrationFile(dir, { key: 'ill_ok', dataUrl: 'data:text/plain;base64,AA==' }),
    /不是合法图片/
  );
  fs.rmSync(dir, { recursive: true, force: true });
});

test('JPEG 绘卷按 jpg 扩展名保存并还原为 image/jpeg', () => {
  const dir = tempDir();
  const dataUrl = `data:image/jpeg;base64,${Buffer.from('jpg').toString('base64')}`;
  writeIllustrationFile(dir, { key: 'ill_jpeg', dataUrl });
  assert.ok(fs.existsSync(path.join(dir, 'ill_jpeg.jpg')));
  assert.equal(readIllustrationFiles(dir, ['ill_jpeg']).ill_jpeg, dataUrl);
  fs.rmSync(dir, { recursive: true, force: true });
});
