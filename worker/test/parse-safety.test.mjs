import test from 'node:test';
import assert from 'node:assert/strict';
import { extractFromString, parseCoords } from '../src/parse.js';

test('完整数值对：零、整数、负经度、明确反序与中文逗号', () => {
  for (const [input, lat, lon] of [['0,0', 0, 0], ['90 180', 90, 180], ['-122.009,37.334', 37.334, -122.009], ['+22.5，113.9', 22.5, 113.9], ['.5,-.5', .5, -.5]]) {
    assert.deepEqual(extractFromString(input), { lat, lon, name: '', src: 'text' });
  }
  for (const bad of ['1234.5678,12.3456', '1.2,3.4garbage', 'x=1.2,3.4', '1,2,3', 'NaN,0', '1e2,2', '91,181', '{"view_dir":"-0.8477,0.0000,-0.53"}']) assert.equal(extractFromString(bad), null, bad);
});

test('Google ll/q 的来源由域名决定，针脚优先', () => {
  for (const param of ['ll', 'q', 'query', 'center']) assert.equal(extractFromString('https://www.google.com/maps/?' + param + '=22.284774,114.159437').src, 'google');
  assert.equal(extractFromString('https://maps.apple.com/?ll=0,0').lat, 0);
  for (const bad of ['https://maps.apple.com.evil.example/?ll=1,2', 'https://x/?ll=1,2', 'https://user:pass@maps.apple.com/?ll=1,2', 'https://maps.apple.com:444/?ll=1,2', 'https://www.google.com/mapsfoo?ll=1,2', 'https://maps.apple.com/?ll=1,2bad']) assert.equal(extractFromString(bad), null, bad);
});

test('非地图输入不会发起请求，包括真实设备清除动作', async () => {
  const original = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => { calls++; throw new Error('unexpected network'); };
  try {
    for (const input of ['https://gs-loc.apple.com/wloc-settings/save?action=clear', 'https://example.com/', 'https://127.0.0.1/', 'https://maps.apple.com.evil.example/']) await assert.rejects(() => parseCoords(input));
    assert.equal(calls, 0);
  } finally { globalThis.fetch = original; }
});

test('地图短链跳到动作接口时中止，跳转响应被释放', async () => {
  const original = globalThis.fetch;
  let calls = 0, cancelled = false;
  globalThis.fetch = async () => {
    calls++;
    return { status: 302, headers: new Headers({ location: 'https://gs-loc.apple.com/wloc-settings/save?action=clear&ll=1,2' }), body: { cancel: async () => { cancelled = true; } } };
  };
  try {
    await assert.rejects(() => parseCoords('https://surl.amap.com/example'), /跳转/);
    assert.equal(calls, 1);
    assert.equal(cancelled, true);
  } finally { globalThis.fetch = original; }
});

test('可信地图跳转的零坐标不需要再请求', async () => {
  const original = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => { calls++; return new Response('', { status: 302, headers: { location: 'https://maps.apple.com/?ll=0,0' } }); };
  try {
    assert.deepEqual(await parseCoords('https://surl.amap.com/example'), { lat: 0, lon: 0, name: '', src: 'apple' });
    assert.equal(calls, 1);
  } finally { globalThis.fetch = original; }
});

test('正文严格限制为512KB：单个大块尾部的坐标不会被读取', async () => {
  const original = globalThis.fetch;
  let cancelled = false, delivered = false;
  const data = new TextEncoder().encode(' '.repeat(512 * 1024) + '"x":"12686385.66","y":"2560876.53"');
  globalThis.fetch = async () => ({ status: 200, ok: true, url: 'https://map.baidu.com/place/uid', headers: new Headers(), body: { getReader: () => ({ read: async () => delivered ? { done: true } : (delivered = true, { done: false, value: data }), cancel: async () => { cancelled = true; } }) } });
  try {
    await assert.rejects(() => parseCoords('https://map.baidu.com/place/uid'));
    assert.equal(cancelled, true);
  } finally { globalThis.fetch = original; }
});
