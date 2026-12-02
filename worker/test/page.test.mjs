import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { getPageHtml } from '../src/page.js';
import { SETTINGS_API_URL } from '../src/project.js';

function deferred() { let resolve; const promise = new Promise(r => { resolve = r; }); return { promise, resolve }; }
function page() {
  const elements = new Map(), pending = [], storage = new Map();
  function element(id) {
    if (!elements.has(id)) {
      const classes = new Set();
      elements.set(id, { value: id === 'radiusInput' ? '0' : '', textContent: '', innerHTML: '', style: {}, disabled: false, className: '', classList: { add: x => classes.add(x), remove: x => classes.delete(x), contains: x => classes.has(x), toggle: () => {} }, addEventListener() {}, focus() {} });
    }
    return elements.get(id);
  }
  const map = { setView() { return this; }, on() { return this; }, removeLayer() {}, getZoom() { return 15; } };
  const marker = { addTo() { return this; }, on() { return this; }, setLatLng() {} };
  const sandbox = {
    document: { getElementById: element, querySelectorAll: () => [], addEventListener() {} },
    L: { map: () => map, marker: () => marker, tileLayer: () => ({ addTo() {} }) },
    navigator: {}, window: {}, console,
    localStorage: { getItem: k => storage.has(k) ? storage.get(k) : null, setItem: (k,v) => storage.set(k,v) },
    confirm: () => true, setTimeout: () => 1, clearTimeout() {},
    fetch: (url, options) => { const task = deferred(); pending.push({ url, options, ...task }); return task.promise; },
    location: { origin: 'https://wloc-spoofer.xianggangyx.workers.dev' },
  };
  const context = vm.createContext(sandbox);
  const script = [...getPageHtml().matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g)].map(x=>x[1]).filter(x=>x.trim()).join('\n');
  vm.runInContext(script, context);
  const run = code => vm.runInContext(code, context);
  const respond = (i,data,status=200) => pending[i].resolve({ ok: status >= 200 && status < 300, status, json: async () => data });
  return { run, respond, pending, element, storage, sandbox };
}
const tick = async () => { for (let i=0;i<12;i++) await Promise.resolve(); };

test('网页设备请求发到配置的 HTTPS 管理地址且禁用缓存', async () => {
  const p = page(); p.respond(0, { success: true, latitude: 1, longitude: 2 }); await tick();
  assert.ok(p.pending[0].url.startsWith(SETTINGS_API_URL + '?action=query'));
  assert.equal(new URL(p.pending[0].url).protocol, 'https:');
  assert.equal(p.pending[0].options.cache, 'no-store');
});

test('网页设备查询接受数值零与字符串零', async () => {
  const p = page(); p.respond(0,{ success:true, latitude:'0', longitude:0, accuracy:25 }); await tick();
  assert.ok(p.element('activeValue').textContent.includes('经度 0.000000  纬度 0.000000'));
});

test('网页仅将明确空记录显示为空，错误和非布尔成功不能冒充成功', async () => {
  for (const data of [{ success:'true',latitude:1,longitude:2 }, { success:false,error:'存储损坏' }, { success:true,latitude:'1bad',longitude:2 }]) {
    const p=page(); p.respond(0,data); await tick(); assert.ok(p.element('activeValue').textContent.startsWith('查询失败:'));
  }
  const p=page(); p.respond(0,{success:false,error:'无已保存的坐标'}); await tick(); assert.equal(p.element('activeValue').textContent,'无已保存的坐标');
});

test('网页保存使用点击时坐标，旧查询不能覆盖保存结果', async () => {
  const p=page(); p.run('setPos(1,2)'); const save=p.run('save()');
  assert.ok(p.pending[1].url.includes('lon=2&lat=1'));
  p.run('setPos(3,4)'); p.respond(1,{success:true}); await save;
  p.respond(0,{success:true,latitude:8,longitude:9}); await tick();
  assert.ok(p.element('activeValue').textContent.includes('经度 2.000000  纬度 1.000000'));
  assert.ok(p.element('coords').textContent.includes('经度 4.000000  纬度 3.000000'));
});

test('网页写操作串行，非法半径不会出网', async () => {
  const p=page(); p.run('setPos(0,0)'); p.element('radiusInput').value='12bad'; await p.run('save()'); assert.equal(p.pending.length,1);
  p.element('radiusInput').value='0'; const save=p.run('save()'); await p.run('clearActive()'); await p.run('queryActive()'); assert.equal(p.pending.length,2);
  p.respond(1,{success:'true'}); await save; assert.ok(p.element('activeValue').textContent.startsWith('储存失败:'));
});

test('网页裸坐标严格匹配，远程解析不能覆盖后来选点', async () => {
  const p=page();
  for (const bad of ['1,2junk','1000.12,2.3','x1.2,2.3','1,2,3']) assert.equal(p.run('parseMapUrl('+JSON.stringify(bad)+')'),null);
  assert.equal(p.run('parseMapUrl("0，0").lat'),0);
  p.element('urlInput').value='https://maps.apple.com/?ll=1,2'; const parse=p.run('parseUrl()'); p.run('setPos(3,4)'); p.respond(1,{lat:1,lon:2}); await parse;
  assert.ok(p.element('coords').textContent.includes('经度 4.000000  纬度 3.000000'));
});

test('网页收藏弹窗保存快照，存储失败有反馈', () => {
  const p=page(); p.run('setPos(1,2); addFav(); setPos(3,4)'); p.element('favNameInput').value='测试'; p.run('confirmFav()');
  assert.equal(JSON.parse(p.storage.get('wloc_favorites'))[0].lat,1);
  p.sandbox.localStorage.setItem=()=>{throw new Error('storage unavailable');};
  p.run('addFav()'); p.element('favNameInput').value='失败'; p.run('confirmFav()'); assert.ok(p.element('toast').textContent.includes('保存收藏失败'));
});
