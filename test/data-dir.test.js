import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  clearDataRoot,
  copyGameData,
  isWritableDir,
  readDataRoot,
  writeDataRoot
} from '../src/main/data-dir.js';

function tempDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'wendao-data-test-'));
}

test('自定义数据目录写入与回退默认', () => {
  const userData = tempDir();
  const custom = tempDir();
  writeDataRoot(userData, custom);
  assert.equal(readDataRoot(userData), path.resolve(custom));
  clearDataRoot(userData);
  assert.equal(readDataRoot(userData), path.resolve(userData));
  fs.rmSync(userData, { recursive: true, force: true });
  fs.rmSync(custom, { recursive: true, force: true });
});

test('空目录可写，存档可复制且不覆盖已有数据', () => {
  const source = tempDir();
  const target = tempDir();
  fs.mkdirSync(path.join(source, 'wendao-data', 'saves'), { recursive: true });
  fs.writeFileSync(path.join(source, 'wendao-data', 'saves', 'a.json'), '{}', 'utf8');
  assert.equal(isWritableDir(target), true);
  assert.equal(copyGameData(source, target), true);
  assert.equal(
    fs.existsSync(path.join(target, 'wendao-data', 'saves', 'a.json')),
    true
  );
  assert.equal(copyGameData(source, target), false);
  fs.rmSync(source, { recursive: true, force: true });
  fs.rmSync(target, { recursive: true, force: true });
});
