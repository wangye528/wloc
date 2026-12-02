import { GCJ_BROWSER_JS } from "./gcj-browser.js";
import { SOURCE_URL, MODULE_LINKS } from "./project.js";

export function getPageHtml() {
  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no">
<title>WLOC 虚拟定位</title>
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-title" content="WLOC">
<!-- 内联图标: 没有它浏览器每次加载都会去要 /favicon.ico 并拿到 404 -->
<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Ctext y='26' font-size='26'%3E%F0%9F%93%8D%3C/text%3E%3C/svg%3E">
<!-- integrity 为 Leaflet 官方在 leafletjs.com/download.html 公布的 SRI 值,
     可自行核对。CDN 被篡改时浏览器会拒绝执行, 下面的 typeof L 检查会给出提示。 -->
<link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css"
      integrity="sha256-p4NxAoJBhIIN+hmNHrzRCf9tD/miZyoHS5obTRR9BMY=" crossorigin="anonymous"/>
<script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"
        integrity="sha256-20nQCchB9co0qIjJZRGuk2/Z9VM+kNiyxNV1lvTlZBo=" crossorigin="anonymous"><\/script>
<style>
:root { --blue:#007aff; --green:#34c759; --red:#ff3b30; --gray:#8e8e93; --bg:#f2f2f7; --orange:#ff9500; }
* { margin:0; padding:0; box-sizing:border-box; }
body { font-family:-apple-system,system-ui,"SF Pro","Helvetica Neue",sans-serif; background:var(--bg); }
#map { height:50vh; width:100%; min-height:250px; }
.panel { padding:16px; max-width:600px; margin:0 auto; }
.card { background:#fff; border-radius:12px; padding:16px; margin-bottom:12px; box-shadow:0 1px 3px rgba(0,0,0,.08); }
.card h3 { font-size:15px; font-weight:600; margin-bottom:10px; }
.coords { font-family:"SF Mono",monospace; font-size:14px; color:#333; padding:8px 12px; background:var(--bg); border-radius:8px; word-break:break-all; }
.row { display:flex; gap:8px; margin-top:10px; flex-wrap:wrap; }
.btn { flex:1; min-width:100px; padding:12px 16px; border:none; border-radius:10px; font-size:14px; font-weight:500; cursor:pointer; transition:all .15s; }
.btn-primary { background:var(--blue); color:#fff; }
.btn-primary:active { background:#005bb5; transform:scale(.97); }
.btn-secondary { background:#e5e5ea; color:#333; }
.btn-secondary:active { background:#d1d1d6; transform:scale(.97); }
.btn-danger { background:var(--red); color:#fff; }
.btn-danger:active { background:#d63027; transform:scale(.97); }
.btn.success { background:var(--green); color:#fff; }
.btn-sm { flex:none; min-width:auto; padding:6px 12px; font-size:12px; border-radius:8px; }
.input-row { display:flex; gap:8px; margin-top:10px; }
.input-row input { flex:1; padding:10px 12px; border:1px solid #d1d1d6; border-radius:8px; font-size:14px; outline:none; min-width:0; }
.input-row input:focus { border-color:var(--blue); }
.status { font-size:12px; color:var(--gray); margin-top:8px; text-align:center; }
.error-banner { background:var(--red); color:#fff; padding:14px 16px; border-radius:12px; margin-bottom:12px; font-size:14px; line-height:1.5; display:none; }
.error-banner b { display:block; margin-bottom:4px; }
.toast { position:fixed; top:60px; left:50%; transform:translateX(-50%); background:rgba(0,0,0,.8); color:#fff; padding:10px 20px; border-radius:20px; font-size:14px; opacity:0; transition:opacity .3s; pointer-events:none; z-index:9999; max-width:90vw; text-align:center; }
.toast.show { opacity:1; }
.active-loc { background:var(--bg); border-radius:8px; padding:10px 12px; font-size:13px; color:#333; }
.active-loc .label { font-size:11px; color:var(--gray); margin-bottom:4px; }
.active-loc .value { font-family:"SF Mono",monospace; font-size:13px; }
.fav-list { max-height:240px; overflow-y:auto; }
.fav-item { display:flex; align-items:center; gap:8px; padding:10px 12px; background:var(--bg); border-radius:8px; margin-bottom:6px; cursor:pointer; transition:background .15s; }
.fav-item:active { background:#e0e0e5; }
.fav-item .fav-info { flex:1; min-width:0; }
.fav-item .fav-name { font-size:14px; font-weight:500; color:#333; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
.fav-item .fav-coords { font-size:11px; color:var(--gray); font-family:"SF Mono",monospace; margin-top:2px; }
.fav-item .fav-active { font-size:10px; color:var(--green); font-weight:600; }
.fav-item .fav-del { flex:none; width:28px; height:28px; border:none; border-radius:50%; background:transparent; color:var(--red); font-size:16px; cursor:pointer; display:flex; align-items:center; justify-content:center; transition:background .15s; }
.fav-item .fav-del:hover { background:rgba(255,59,48,.1); }
.fav-empty { text-align:center; color:var(--gray); font-size:13px; padding:16px 0; }
.fav-header { display:flex; justify-content:space-between; align-items:center; margin-bottom:10px; }
.fav-header h3 { margin-bottom:0; }
.modal-overlay { position:fixed; top:0; left:0; right:0; bottom:0; background:rgba(0,0,0,.4); z-index:10000; display:none; align-items:center; justify-content:center; padding:20px; }
.modal-overlay.show { display:flex; }
.modal { background:#fff; border-radius:16px; padding:20px; width:100%; max-width:340px; }
.modal h3 { font-size:17px; font-weight:600; margin-bottom:16px; text-align:center; }
.modal input { width:100%; padding:12px; border:1px solid #d1d1d6; border-radius:10px; font-size:15px; outline:none; margin-bottom:12px; }
.modal input:focus { border-color:var(--blue); }
.modal .modal-btns { display:flex; gap:8px; }
.modal .modal-btns .btn { padding:12px; }
.layer-switch { position:absolute; top:10px; right:10px; z-index:1000; display:flex; gap:4px; background:rgba(255,255,255,.92); border-radius:8px; padding:4px; box-shadow:0 2px 8px rgba(0,0,0,.15); }
.layer-btn { border:none; background:transparent; padding:6px 10px; border-radius:6px; font-size:12px; font-weight:500; color:#333; cursor:pointer; transition:all .15s; white-space:nowrap; }
.layer-btn.active { background:var(--blue); color:#fff; }
.layer-btn:active { transform:scale(.95); }
@media(max-width:480px) { #map { height:44vh; } .panel { padding:12px; } .layer-btn { padding:5px 7px; font-size:11px; } }
</style>
</head>
<body>
<div style="position:relative">
<div id="map"></div>
<div class="layer-switch">
  <button class="layer-btn active" data-layer="satellite" onclick="switchLayer('satellite')">卫星</button>
  <button class="layer-btn" data-layer="wgs84" onclick="switchLayer('wgs84')">WGS84</button>
  <button class="layer-btn" data-layer="amap" onclick="switchLayer('amap')" title="高德为 GCJ-02 偏移图源，选点已自动换算回 WGS84">高德</button>
  <button class="layer-btn" data-layer="voyager" onclick="switchLayer('voyager')">彩色</button>
  <button class="layer-btn" data-layer="standard" onclick="switchLayer('standard')">标准</button>
  <button class="layer-btn" data-layer="dark" onclick="switchLayer('dark')">暗色</button>
</div>
</div>
<div class="panel">
  <div class="error-banner" id="errorBanner">
    <b>模块未生效</b>
    请检查以下配置：<br>
    1. 已安装并启用 WLOC 定位模块<br>
    2. MITM 已开启且信任证书<br>
    3. MITM 主机名包含 gs-loc.apple.com<br>
    4. 当前网络已走代理
  </div>
  <div class="card">
    <h3>选择目标位置</h3>
    <div class="coords" id="coords">点击地图或使用下方工具选择位置</div>
    <div class="input-row" style="margin-top:10px">
      <label style="font-size:13px;color:var(--gray);display:flex;align-items:center;gap:6px;white-space:nowrap">扰动半径(米)
        <input id="radiusInput" type="number" min="0" max="5000" step="1" value="0" style="width:80px;flex:none" />
      </label>
      <span style="font-size:11px;color:var(--gray);line-height:1.3">每次定位在目标点周围随机偏移，0=关闭</span>
    </div>
    <div class="row">
      <button class="btn btn-primary" id="saveBtn" onclick="save()">储存到设备</button>
      <button class="btn btn-secondary" onclick="addFav()">收藏位置</button>
      <button class="btn btn-secondary" onclick="locateMe()">当前位置</button>
    </div>
  </div>
  <div class="card">
    <div class="fav-header">
      <h3>收藏的位置</h3>
      <button class="btn btn-sm btn-secondary" onclick="clearAllFav()" id="clearAllBtn" style="display:none">清空全部</button>
    </div>
    <div id="favList" class="fav-list"></div>
  </div>
  <div class="card">
    <h3>当前生效坐标</h3>
    <div class="active-loc" id="activeLoc">
      <div class="label">设备持久化数据 (wloc_settings)</div>
      <div class="value" id="activeValue">查询中...</div>
    </div>
    <div class="row">
      <button class="btn btn-sm btn-secondary" onclick="queryActive()">刷新</button>
      <button class="btn btn-sm btn-danger" id="clearActiveBtn" onclick="clearActive()">清除数据</button>
    </div>
  </div>
  <div class="card">
    <h3>粘贴地图链接</h3>
    <div class="input-row">
      <input id="urlInput" placeholder="Apple/Google/高德地图链接 或 经纬度" />
      <button class="btn btn-secondary" style="flex:none;min-width:56px" onclick="parseUrl()">解析</button>
    </div>
    <div style="font-size:11px;color:var(--gray);margin-top:6px">支持 Apple Maps · Google Maps · 高德 · 百度 · 坐标文本</div>
  </div>
  <div class="card">
    <h3>搜索地点</h3>
    <div class="input-row">
      <input id="searchInput" placeholder="输入地名（如: 上海外滩）" />
      <button class="btn btn-secondary" style="flex:none;min-width:56px" onclick="searchPlace()">搜索</button>
    </div>
  </div>
  <div class="status" id="status">选好位置后点击「储存到设备」写入代理工具</div>
</div>
<div class="toast" id="toast"></div>
<div class="modal-overlay" id="favModal">
  <div class="modal">
    <h3>收藏此位置</h3>
    <input id="favNameInput" placeholder="输入备注名称（如: 公司、家）" maxlength="30" />
    <div style="font-size:12px;color:var(--gray);margin-bottom:12px;text-align:center" id="favModalCoords"></div>
    <div class="modal-btns">
      <button class="btn btn-secondary" onclick="closeFavModal()">取消</button>
      <button class="btn btn-primary" onclick="confirmFav()">保存</button>
    </div>
  </div>
</div>
<script>
if (typeof L === 'undefined') {
  document.getElementById('map').innerHTML =
    '<div style="padding:24px;text-align:center;font-size:14px;color:#8e8e93;line-height:1.6">' +
    '地图库加载失败<br>unpkg.com 不可达, 请检查网络或代理后刷新<\\/div>';
  throw new Error('leaflet unavailable');
}
${GCJ_BROWSER_JS}
// 设备接口默认随 Command 在同一本地部署；也兼容直接请求 Apple wloc-settings/save。附近无 Cloudflare DNS 时改用本地本机代理。
const SAVE_API = location.origin + '/wloc-settings/save';
const FAV_KEY = 'wloc_favorites';
// lat/lon 恒为 WGS84 —— 这是写进设备、也是 wloc 唯一认的坐标系。
// 底图可能是 GCJ-02 图源, 屏幕上的经纬度与它并不相等, 换算集中在 toDisplay/
// fromDisplay 两个函数里, 其它地方一律不碰。
let lat = 22.544577, lon = 113.94114;
let selected = false;
let activeLon = null, activeLat = null;
let layerIsGcj = false;
let operationVersion = 0, writeBusy = false;
let positionVersion = 0;
let favSnapshot = null, saveFeedbackTimer = null;

// 只接受完整的十进制数，避免 Number(null)、parseFloat('12abc') 等宽松转换。
function numberValue(value) {
  if (typeof value === 'string') {
    value = value.trim();
    if (!/^[+-]?(?:\\d+(?:\\.\\d*)?|\\.\\d+)(?:[eE][+-]?\\d+)?$/.test(value)) return null;
    value = Number(value);
  }
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function positionValue(la, lo) {
  la = numberValue(la); lo = numberValue(lo);
  return la !== null && lo !== null && Math.abs(la) <= 90 && Math.abs(lo) <= 180
    ? { lat: la, lon: lo } : null;
}

function radiusValue(value) {
  const radius = numberValue(value);
  if (radius === null || !Number.isInteger(radius) || radius < 0 || radius > 5000) {
    throw new Error('扰动半径必须是 0 到 5000 的整数');
  }
  return radius;
}

async function fetchJson(url, options) {
  const response = await fetch(url, options);
  if (!response.ok) throw new Error('HTTP ' + response.status);
  try { return await response.json(); }
  catch (e) { throw new Error('响应不是有效的 JSON'); }
}

async function deviceRequest(params, allowEmpty) {
  const data = await fetchJson(SAVE_API + params, { method:'GET', mode:'cors', cache:'no-store' });
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('设备响应格式错误');
  if (data.success === true) return data;
  if (allowEmpty && data.success === false && data.error === '无已保存的坐标') return null;
  throw new Error(typeof data.error === 'string' && data.error ? data.error : '设备未返回 success: true');
}

// 高德瓦片画的是 GCJ-02 地物, 而 Leaflet 按 WGS84 算「像素 -> 经纬度」。所以在
// 高德图层上点中的那个读数, 其实是目标点的 GCJ-02 值; 不反算就直接存, 深圳一带
// 会偏 500 米左右 —— 对一个定位工具来说这是致命的。反过来, 要把一个 WGS84 点
// 画在高德图层上, 得先正算成 GCJ-02, 否则 marker 会落在错误的楼上。
function toDisplay(la, lo) { return layerIsGcj ? wgs84ToGcj02(la, lo) : { lat: la, lon: lo }; }
function fromDisplay(la, lo) { return layerIsGcj ? gcj02ToWgs84(la, lo) : { lat: la, lon: lo }; }

const map = L.map('map').setView([lat, lon], 13);
const tiles = {
  satellite: L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {maxZoom:19, attribution:'ArcGIS'}),
  wgs84: L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}', {maxZoom:19, attribution:'ArcGIS WGS84'}),
  standard: L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {maxZoom:19, attribution:'\\u00a9 OSM'}),
  dark: L.tileLayer('https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png', {maxZoom:19, attribution:'\\u00a9 Carto'}),
  amap: L.tileLayer('https://webst0{s}.is.autonavi.com/appmaptile?style=6&x={x}&y={y}&z={z}', {maxZoom:18, subdomains:'1234', attribution:'\\u00a9 高德'}),
  voyager: L.tileLayer('https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png', {maxZoom:19, attribution:'\\u00a9 Carto'})
};
let currentLayer = tiles.satellite;
currentLayer.addTo(map);
function switchLayer(name) {
  map.removeLayer(currentLayer);
  currentLayer = tiles[name];
  currentLayer.addTo(map);
  layerIsGcj = (name === 'amap');
  // 底图坐标系变了, 同一个 WGS84 点对应的屏幕位置也就变了, marker 必须重摆,
  // 否则切换图层后它会停在旧图源的像素位置上, 看起来像是坐标被改掉了。
  const d = toDisplay(lat, lon);
  marker.setLatLng([d.lat, d.lon]);
  map.setView([d.lat, d.lon], map.getZoom());
  document.querySelectorAll('.layer-btn').forEach(b => b.classList.toggle('active', b.dataset.layer === name));
}
let marker = L.marker([lat, lon], {draggable:true}).addTo(map);

// 地图交互给出的都是「屏幕坐标系」的读数, 一律先过 fromDisplay 再进 setPos。
marker.on('dragend', e => { const p=e.target.getLatLng(); setPosFromDisplay(p.lat, p.lng); });
map.on('click', e => { setPosFromDisplay(e.latlng.lat, e.latlng.lng); });

function setPosFromDisplay(dLat, dLon) {
  const p = positionValue(dLat, dLon);
  if (!p) return setPos(dLat, dLon);
  const w = fromDisplay(p.lat, p.lon);
  return setPos(w.lat, w.lon);
}

// 参数恒为 WGS84。成功选点也会使此前的解析、搜索和浏览器定位失效。
function setPos(newLat, newLon) {
  const p = positionValue(newLat, newLon);
  if (!p) { toast('坐标无效：纬度须在 -90 到 90、经度须在 -180 到 180 之间', 3000); return false; }
  lat = p.lat; lon = p.lon; selected = true;
  ++positionVersion;
  resetSaveFeedback();
  const d = toDisplay(lat, lon);
  marker.setLatLng([d.lat, d.lon]);
  document.getElementById('coords').textContent = '经度 ' + lon.toFixed(6) + '  纬度 ' + lat.toFixed(6);
  return true;
}

function moveTo(newLat, newLon, zoom) {
  if (!setPos(newLat, newLon)) return false;
  const d = toDisplay(lat, lon);
  map.setView([d.lat, d.lon], zoom || 15);
  return true;
}

function toast(msg, ms) {
  const t = document.getElementById('toast');
  t.textContent = msg; t.classList.add('show');
  setTimeout(() => t.classList.remove('show'), ms || 2500);
}

function showError(show) {
  document.getElementById('errorBanner').style.display = show ? 'block' : 'none';
}

/* ---- Favorites (localStorage) ---- */
function validatedFavs(favs) {
  if (!Array.isArray(favs)) throw new Error('收藏数据必须是数组');
  return favs.map(f => {
    const p = f && typeof f === 'object' && !Array.isArray(f) ? positionValue(f.lat, f.lon) : null;
    if (!p || typeof f.name !== 'string' || !f.name.trim() || f.name.length > 30 ||
        (f.time !== undefined && (typeof f.time !== 'string' || !Number.isFinite(Date.parse(f.time))))) {
      throw new Error('收藏数据格式或坐标无效');
    }
    return { ...f, lat: p.lat, lon: p.lon };
  });
}
function getFavs() {
  try {
    const value = localStorage.getItem(FAV_KEY);
    return value === null ? [] : validatedFavs(JSON.parse(value));
  } catch(e) { toast('读取收藏失败: ' + e.message, 3500); return null; }
}
function saveFavs(favs) {
  try {
    localStorage.setItem(FAV_KEY, JSON.stringify(validatedFavs(favs)));
    return true;
  } catch(e) { toast('保存收藏失败: ' + e.message, 3500); return false; }
}

function renderFavs() {
  const favs = getFavs();
  const el = document.getElementById('favList');
  const clearBtn = document.getElementById('clearAllBtn');
  clearBtn.style.display = favs && favs.length ? '' : 'none';
  if (!favs) {
    el.innerHTML = '<div class="fav-empty">收藏读取失败，请检查浏览器存储或清空收藏后重试</div>';
    clearBtn.style.display = '';
    return;
  }
  if (!favs.length) {
    el.innerHTML = '<div class="fav-empty">暂无收藏，选好位置后点击「收藏位置」</div>';
    return;
  }
  el.innerHTML = favs.map((f, i) => {
    const isActive = activeLon !== null && Math.abs(f.lon - activeLon) < 0.000001 && Math.abs(f.lat - activeLat) < 0.000001;
    return '<div class="fav-item" onclick="loadFav(' + i + ')">' +
      '<div class="fav-info">' +
        '<div class="fav-name">' + escHtml(f.name) + '<\\/div>' +
        '<div class="fav-coords">' + f.lon.toFixed(6) + ', ' + f.lat.toFixed(6) + '<\\/div>' +
        (isActive ? '<div class="fav-active">\\u2713 当前生效<\\/div>' : '') +
      '<\\/div>' +
      '<button class="fav-del" onclick="event.stopPropagation();delFav(' + i + ')" title="删除">\\u00d7<\\/button>' +
    '<\\/div>';
  }).join('');
}

function escHtml(s) {
  return s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}

function addFav() {
  if (!selected) { toast('请先在地图上选择一个位置'); return; }
  favSnapshot = { lat, lon };
  document.getElementById('favModalCoords').textContent = favSnapshot.lon.toFixed(6) + ', ' + favSnapshot.lat.toFixed(6);
  document.getElementById('favNameInput').value = '';
  document.getElementById('favModal').classList.add('show');
  setTimeout(() => document.getElementById('favNameInput').focus(), 100);
}

function closeFavModal() {
  document.getElementById('favModal').classList.remove('show');
  favSnapshot = null;
}

function confirmFav() {
  const name = document.getElementById('favNameInput').value.trim();
  if (!name || name.length > 30) { toast('请输入 1 到 30 字的备注名称'); return; }
  if (!favSnapshot) { toast('请重新选择要收藏的位置'); return; }
  const favs = getFavs();
  if (!favs) return;
  favs.push({ name, ...favSnapshot, time: new Date().toISOString() });
  if (!saveFavs(favs)) return;
  closeFavModal();
  renderFavs();
  toast('已收藏: ' + name);
}

function loadFav(i) {
  const favs = getFavs();
  if (!favs || !favs[i]) return;
  moveTo(favs[i].lat, favs[i].lon, 15);
  toast(favs[i].name + ' (' + favs[i].lon.toFixed(4) + ', ' + favs[i].lat.toFixed(4) + ')');
}

function delFav(i) {
  const favs = getFavs();
  if (!favs || !favs[i]) return;
  const name = favs[i].name;
  favs.splice(i, 1);
  if (!saveFavs(favs)) return;
  renderFavs();
  toast('已删除: ' + name);
}

function clearAllFav() {
  if (!confirm('确定清空所有收藏？')) return;
  if (!saveFavs([])) return;
  renderFavs();
  toast('已清空所有收藏');
}

/* ---- Device operation state ---- */
function resetSaveFeedback() {
  clearTimeout(saveFeedbackTimer);
  saveFeedbackTimer = null;
  const btn = document.getElementById('saveBtn');
  btn.className = 'btn btn-primary';
  btn.textContent = writeBusy ? '储存中...' : '储存到设备';
}

function setWriteBusy(busy) {
  writeBusy = busy;
  document.getElementById('saveBtn').disabled = busy;
  document.getElementById('clearActiveBtn').disabled = busy;
}

function invalidateActive(message) {
  activeLon = null; activeLat = null;
  resetSaveFeedback();
  document.getElementById('activeValue').textContent = message;
  document.getElementById('status').textContent = '设备状态尚未确认，请刷新或重新储存';
  renderFavs();
}

function displayActive(p, radius, accuracy) {
  activeLon = p.lon; activeLat = p.lat;
  document.getElementById('activeValue').textContent = '经度 ' + p.lon.toFixed(6) + '  纬度 ' + p.lat.toFixed(6) +
    (accuracy !== null ? '  精度 ' + accuracy + 'm' : '') + (radius ? '  扰动 ' + radius + 'm' : '');
  renderFavs();
}

/* ---- Active location query ---- */
async function queryActive() {
  // 写入期间不发查询，避免从设备读回尚未提交的旧值。
  if (writeBusy) { toast('设备操作进行中，请稍后刷新'); return; }
  const version = ++operationVersion;
  invalidateActive('查询中...');
  try {
    const data = await deviceRequest('?action=query', true);
    if (version !== operationVersion) return;
    if (data === null) {
      document.getElementById('activeValue').textContent = '无已保存的坐标';
    } else {
      const p = positionValue(data.latitude, data.longitude);
      if (!p) throw new Error('设备返回的坐标无效');
      const radius = radiusValue(data.randomRadius === undefined ? 0 : data.randomRadius);
      const accuracy = data.accuracy === undefined ? null : numberValue(data.accuracy);
      if (data.accuracy !== undefined && (accuracy === null || accuracy < 0)) throw new Error('设备返回的精度无效');
      displayActive(p, radius, accuracy);
      document.getElementById('radiusInput').value = radius;
    }
    showError(false);
    document.getElementById('status').textContent = '选好位置后点击「储存到设备」写入代理工具';
  } catch(e) {
    if (version !== operationVersion) return;
    invalidateActive('查询失败: ' + e.message);
    showError(true);
  }
}

async function clearActive() {
  if (writeBusy) { toast('设备操作进行中，请稍后重试'); return; }
  if (!confirm('确定清除设备上已保存的坐标？清除后将使用模块默认参数或停止修改定位。')) return;
  const version = ++operationVersion;
  invalidateActive('清除中...');
  setWriteBusy(true);
  showError(false);
  try {
    await deviceRequest('?action=clear');
    if (version !== operationVersion) return;
    document.getElementById('activeValue').textContent = '已清除';
    document.getElementById('status').textContent = '已清除设备坐标';
    toast('已清除设备坐标');
  } catch(e) {
    if (version !== operationVersion) return;
    invalidateActive('清除失败: ' + e.message);
    showError(true);
    toast('清除失败: ' + e.message, 3500);
  } finally {
    setWriteBusy(false);
    resetSaveFeedback();
  }
}

/* ---- Save to device ---- */
async function save() {
  if (writeBusy) { toast('设备操作进行中，请稍后重试'); return; }
  if (!selected) { toast('请先在地图上选择一个位置'); return; }
  const version = ++operationVersion;
  // 点击时截取坐标和半径，响应回来后不能读取用户后来选择的点。
  const snapshot = { lat, lon, radius: document.getElementById('radiusInput').value };
  const btn = document.getElementById('saveBtn');
  invalidateActive('储存中...');
  setWriteBusy(true);
  btn.textContent = '储存中...';
  showError(false);
  try {
    const radius = radiusValue(snapshot.radius);
    const p = positionValue(snapshot.lat, snapshot.lon);
    if (!p) throw new Error('坐标无效');
    await deviceRequest('?lon=' + p.lon + '&lat=' + p.lat + '&acc=25&randomRadius=' + radius);
    if (version !== operationVersion) return;
    displayActive(p, radius, 25);
    document.getElementById('status').textContent = '\\u2713 已写入: ' + p.lon.toFixed(6) + ', ' + p.lat.toFixed(6) + ' \\u00b7 ' + new Date().toLocaleTimeString('zh-CN');
    // 用户已换点时只更新设备状态，不将新选点的按钮标成已储存。
    if (lat === p.lat && lon === p.lon) {
      btn.textContent = '\\u2713 已储存'; btn.className = 'btn btn-primary success';
      saveFeedbackTimer = setTimeout(() => {
        if (version === operationVersion) resetSaveFeedback();
      }, 2500);
    } else resetSaveFeedback();
    toast('\\u2713 坐标已写入设备，下次定位生效');
  } catch(e) {
    if (version !== operationVersion) return;
    invalidateActive('储存失败: ' + e.message);
    showError(true);
    toast('\\u2717 储存失败: ' + e.message, 4000);
  } finally {
    setWriteBusy(false);
    if (!btn.classList.contains('success')) resetSaveFeedback();
  }
}

function locateMe() {
  if (!navigator.geolocation) return toast('浏览器不支持定位');
  const version = ++positionVersion;
  toast('获取位置中...');
  navigator.geolocation.getCurrentPosition(
    pos => {
      if (version !== positionVersion) return;
      if (moveTo(pos.coords.latitude, pos.coords.longitude, 16)) toast('已获取当前位置');
    },
    err => { if (version === positionVersion) toast('定位失败: ' + err.message, 3000); },
    { enableHighAccuracy:true, timeout:10000 }
  );
}

function parseMapUrl(text) {
  if (typeof text !== 'string') return null;
  const m = text.trim().match(/^([+-]?(?:\\d+(?:\\.\\d*)?|\\.\\d+))(?:\\s*[,，]\\s*|\\s+)([+-]?(?:\\d+(?:\\.\\d*)?|\\.\\d+))$/);
  if (!m) return null;
  const a = numberValue(m[1]), b = numberValue(m[2]);
  // 维持裸数对的经纬顺序推断；两个数都可能是纬度时按纬度、经度解释。
  return Math.abs(a) > 90 ? positionValue(b, a) : positionValue(a, b);
}

// 含链接的输入交给服务端 /api/parse: 浏览器读不到跨域 302 的 Location 头, 短链
// 只能由 worker 展开; 服务端还认 coordinate= 并按来源做 GCJ-02->WGS84 换算。
// 纯坐标文本本地直接解析 —— 它也是唯一不需要坐标系换算的输入, 免去一次往返。
async function parseUrl() {
  const input = document.getElementById('urlInput').value.trim();
  if (!input) return toast('请粘贴地图链接或坐标');

  const version = ++positionVersion;
  const result = parseMapUrl(input);
  if (result) {
    moveTo(result.lat, result.lon, 15);
    toast('已解析: ' + result.lon.toFixed(4) + ', ' + result.lat.toFixed(4));
    return;
  }

  // 所有非裸坐标输入（包括 URL 和分享文本）统一交给 Worker 识别来源和坐标系。
  toast('解析中...');
  try {
    const data = await fetchJson('/api/parse?format=json&u=' + encodeURIComponent(input));
    if (version !== positionVersion) return;
    if (!data || typeof data !== 'object' || Array.isArray(data) || data.error) {
      throw new Error(data && typeof data.error === 'string' ? data.error : '无法解析坐标，请检查链接格式');
    }
    const p = positionValue(data.lat, data.lon);
    if (!p) throw new Error('解析服务返回的坐标无效');
    moveTo(p.lat, p.lon, 15);
    toast(typeof data.name === 'string' && data.name ? '已解析: ' + data.name : '已解析: ' + p.lon.toFixed(4) + ', ' + p.lat.toFixed(4));
  } catch (e) {
    if (version === positionVersion) toast('解析失败: ' + e.message, 3000);
  }
}

async function searchPlace() {
  const q = document.getElementById('searchInput').value.trim();
  if (!q) return toast('请输入地名');
  const version = ++positionVersion;
  toast('搜索中...');
  try {
    const results = await fetchJson('https://nominatim.openstreetmap.org/search?format=json&limit=1&q='+encodeURIComponent(q));
    if (version !== positionVersion) return;
    if (!Array.isArray(results)) throw new Error('搜索服务响应格式错误');
    if (!results.length) { toast('未找到: ' + q, 3000); return; }
    const first = results[0];
    const p = first && positionValue(first.lat, first.lon);
    if (!p) throw new Error('搜索服务返回的坐标无效');
    moveTo(p.lat, p.lon, 15);
    toast(typeof first.display_name === 'string' ? first.display_name.slice(0, 40) : '已找到坐标');
  } catch(e) { if (version === positionVersion) toast('搜索失败: ' + e.message, 3000); }
}

document.addEventListener('paste', e => {
  const text = (e.clipboardData||window.clipboardData).getData('text');
  if (!text) return;
  if (!(text.includes('map') || text.includes('loc') || text.includes('lnglat') || parseMapUrl(text))) return;
  const input = document.getElementById('urlInput');
  // 粘贴目标本来就是这个输入框时, 让浏览器原生插入即可; 此处再赋一次值,
  // 原生插入会叠加在后面, 结果是同一段文本出现两遍。
  if (e.target !== input) input.value = text;
  const version = positionVersion;
  setTimeout(() => { if (version === positionVersion) parseUrl(); }, 200);
});
document.getElementById('searchInput').addEventListener('keydown', e => { if(e.key==='Enter') searchPlace(); });
document.getElementById('urlInput').addEventListener('keydown', e => { if(e.key==='Enter') parseUrl(); });
document.getElementById('favNameInput').addEventListener('keydown', e => { if(e.key==='Enter') confirmFav(); });

renderFavs();
queryActive();
<\/script>
<section class="panel" aria-labelledby="module-links-title">
  <div class="card">
    <h2 id="module-links-title" style="font-size:16px;margin-bottom:8px">模块订阅地址</h2>
    <p style="font-size:13px;color:var(--gray);margin-bottom:12px">长按对应地址复制，在代理客户端中添加模块订阅。Stash 使用原生覆写。</p>
    ${MODULE_LINKS.map(({ name, url }) => `<div style="margin-top:12px">
      <h3>${name}</h3>
      <a href="${url}" target="_blank" rel="noopener noreferrer" style="display:block;overflow-wrap:anywhere;font-size:13px;line-height:1.6">${url}</a>
    </div>`).join('')}
  </div>
</section>
<footer style="padding:16px;text-align:center;font-size:13px;color:#666">
  WLOC 社区维护版 · <a href="${SOURCE_URL}" target="_blank" rel="noopener noreferrer">源码与许可证</a>
</footer>
</body>
</html>`;
}
