import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const workerDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
async function runSettingsScript(value) {
  let result;
  const source = await readFile(path.resolve(workerDir, '../dist/wloc-settings.js'), 'utf8');
  const context = vm.createContext({
    $environment: { 'stash-version': '3.2.5' }, $script: { startTime: Date.now() },
    $argument: '', $request: { url: 'https://wloc-spoofer.xianggangyx.workers.dev/wloc-settings/save?action=query', method: 'GET', headers: {} },
    $persistentStore: { read: () => JSON.stringify(value), write: () => true },
    $done: payload => { result = payload; }, console: { log() {} }, setTimeout, clearTimeout, Uint8Array, ArrayBuffer,
  });
  vm.runInContext(source, context);
  return result.response;
}
async function queryStored(value) {
  const response = await runSettingsScript(value);
  return JSON.parse(response.body);
}

test('设备管理响应禁止缓存且不虚报 OPTIONS 支持', async () => {
  const response = await runSettingsScript({ longitude: 1, latitude: 2, accuracy: 25 });
  assert.equal(response.headers['Cache-Control'], 'no-store');
  assert.equal(response.headers.Pragma, 'no-cache');
  assert.equal(response.headers['Access-Control-Allow-Methods'], 'GET');
});

test('设备脚本查询保留合法的零坐标', async () => {
  assert.deepEqual(await queryStored({ longitude: 0, latitude: 0, accuracy: 25 }), { success: true, longitude: 0, latitude: 0, accuracy: 25, randomRadius: 0, updatedAt: null });
  assert.deepEqual(await queryStored({ longitude: '0', latitude: '0', accuracy: 25 }), { success: true, longitude: '0', latitude: '0', accuracy: 25, randomRadius: 0, updatedAt: null });
});

test('设备脚本不返回越界或不可解析的持久化坐标', async () => {
  for (const value of [{ longitude: 200, latitude: 0 }, { longitude: 'oops', latitude: 1 }, { longitude: null, latitude: 0 }]) {
    assert.equal((await queryStored(value)).error, '无已保存的坐标');
  }
});
