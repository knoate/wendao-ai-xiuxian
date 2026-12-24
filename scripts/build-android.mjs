#!/usr/bin/env node
/**
 * 一键构建 Android 发布包。
 * - 版本号取自 package.json（versionName = version，versionCode = 主*10000+次*100+修订）
 * - 首次运行自动生成固定签名 signing/wendao-release.jks，之后一直复用，保证可覆盖安装
 * - 产物复制到 release/wendao-ai-xiuxian-<version>-android.apk
 */
import { execFileSync, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ANDROID = path.join(ROOT, 'android');
const SIGNING_DIR = path.join(ROOT, 'signing');
const KEYSTORE = path.join(SIGNING_DIR, 'wendao-release.jks');
const KEYSTORE_PROPERTIES = path.join(ANDROID, 'keystore.properties');
const KEY_ALIAS = 'wendao';
const RELEASE_DIR = path.join(ROOT, 'release');

const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));

function fail(message) {
  console.error(`\n构建中止：${message}\n`);
  process.exit(1);
}

function javaHome() {
  const candidates = [process.env.JAVA_HOME, '/root/.local/share/mise/installs/java/21.0.13.1+2.0.LTS'];
  for (const candidate of candidates) {
    if (candidate && fs.existsSync(path.join(candidate, 'bin', 'java'))) return candidate;
  }
  return '';
}

const JAVA_HOME = javaHome();
if (!JAVA_HOME) fail('未找到 JDK 21，请先设置 JAVA_HOME 指向 JDK 17 及以上版本。');

const ANDROID_HOME = process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT || '';
if (!ANDROID_HOME || !fs.existsSync(ANDROID_HOME)) {
  fail('未找到 Android SDK，请设置 ANDROID_HOME 指向包含 platforms/build-tools 的目录。');
}

const env = {
  ...process.env,
  JAVA_HOME,
  ANDROID_HOME,
  ANDROID_SDK_ROOT: ANDROID_HOME,
  PATH: `${path.join(JAVA_HOME, 'bin')}:${process.env.PATH || ''}`
};

function randomPassword() {
  return randomBytes(18).toString('base64url');
}

function ensureKeystore() {
  if (fs.existsSync(KEYSTORE) && fs.existsSync(KEYSTORE_PROPERTIES)) return;
  fs.mkdirSync(SIGNING_DIR, { recursive: true });
  const password = randomPassword();
  execFileSync(
    path.join(JAVA_HOME, 'bin', 'keytool'),
    [
      '-genkeypair',
      '-v',
      '-keystore',
      KEYSTORE,
      '-alias',
      KEY_ALIAS,
      '-keyalg',
      'RSA',
      '-keysize',
      '2048',
      '-validity',
      '10000',
      '-storepass',
      password,
      '-keypass',
      password,
      '-dname',
      'CN=Wendao, OU=Wendao, O=Wendao, L=Beijing, ST=Beijing, C=CN'
    ],
    { stdio: 'inherit' }
  );
  fs.writeFileSync(
    KEYSTORE_PROPERTIES,
    [
      'storeFile=../signing/wendao-release.jks',
      `storePassword=${password}`,
      `keyAlias=${KEY_ALIAS}`,
      `keyPassword=${password}`,
      ''
    ].join('\n'),
    'utf8'
  );
  console.log('已生成固定发布签名：signing/wendao-release.jks（请与 android/keystore.properties 一起备份）');
}

function run(command, args, options = {}) {
  console.log(`\n$ ${command} ${args.join(' ')}`);
  const result = spawnSync(command, args, { stdio: 'inherit', env, cwd: options.cwd || ROOT });
  if (result.status !== 0) fail(`${path.basename(command)} 执行失败`);
}

ensureKeystore();

run('npx', ['cap', 'sync', 'android']);
run('./gradlew', ['assembleRelease', '--no-daemon'], { cwd: ANDROID });

const apkPath = path.join(ANDROID, 'app', 'build', 'outputs', 'apk', 'release', 'app-release.apk');
if (!fs.existsSync(apkPath)) fail(`未生成 APK：${apkPath}`);

fs.mkdirSync(RELEASE_DIR, { recursive: true });
const target = path.join(RELEASE_DIR, `wendao-ai-xiuxian-${pkg.version}-android.apk`);
fs.copyFileSync(apkPath, target);
const sizeMb = (fs.statSync(target).size / 1024 / 1024).toFixed(1);
console.log(`\n构建完成：${path.relative(ROOT, target)}（${sizeMb} MB）`);
console.log(`版本：${pkg.version} · 包名：com.wendao.ai.xiuxian`);
console.log('升级时递增 package.json 的 version，并用同一签名重新构建即可覆盖安装。');
