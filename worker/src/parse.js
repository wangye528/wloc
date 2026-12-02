// 坐标解析: 仅接受 Apple / Google / 高德 / 百度地图链接与完整坐标文本。
// 高德为 GCJ-02; 苹果地图在中国大陆同为 GCJ-02。两者都转 WGS84 再喂给 wloc;
// gcj02ToWgs84 内含 out_of_china 判断, 境外坐标原样返回(无操作)。

export function safeDecode(s) {
  if (!s) return "";
  try {
    return decodeURIComponent(String(s).replace(/\+/g, " "));
  } catch (e) {
    return String(s);
  }
}

export function inRange(lat, lon) {
  return Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180;
}

// 参数必须由完整十进制数组成；仅裸文本允许在原顺序越界时自动交换经纬度。
function coordinatePair(value, reverse = false, autoOrder = false) {
  const m = String(value).trim().match(/^([+-]?(?:\d+(?:\.\d+)?|\.\d+))\s*(?:[,，]|\s)\s*([+-]?(?:\d+(?:\.\d+)?|\.\d+))$/);
  if (!m) return null;
  let lat = Number(m[reverse ? 2 : 1]), lon = Number(m[reverse ? 1 : 2]);
  if (!inRange(lat, lon) && autoOrder && inRange(lon, lat)) [lat, lon] = [lon, lat];
  return inRange(lat, lon) ? { lat, lon } : null;
}

// 所有出网请求及跳转都使用同一份地图来源名单。非地图动作接口不会被访问。
function mapSource(url) {
  if (!["http:", "https:"].includes(url.protocol) || url.username || url.password || url.port) return null;
  const h = url.hostname.toLowerCase();
  if (h === "maps.apple.com") return "apple";
  if (["amap.com", "www.amap.com", "surl.amap.com", "uri.amap.com", "ditu.amap.com"].includes(h)) return "amap";
  if (h === "map.baidu.com" || h === "j.map.baidu.com") return "baidu";
  if (h === "maps.app.goo.gl" || h === "share.google" || (h === "goo.gl" && url.pathname.startsWith("/maps/"))) return "google";
  const domains = ["google.com", "google.cn", "google.com.hk", "google.com.tw", "google.co.jp", "google.co.uk", "google.de", "google.fr", "google.ca", "google.com.au", "google.co.in"];
  if (domains.some(d => h === d || h === `www.${d}` || h === `maps.${d}`) &&
      (url.pathname === "/maps" || url.pathname.startsWith("/maps/") || h.startsWith("maps."))) return "google";
  return null;
}

export function extractFromString(raw, opts = {}) {
  const str = String(raw || "").trim();
  if (!/^https?:\/\//i.test(str)) {
    const pair = opts.allowBare === false ? null : coordinatePair(str, false, true);
    return pair ? { ...pair, name: "", src: "text" } : null;
  }
  let url;
  try { url = new URL(str); } catch { return null; }
  const src = mapSource(url);
  if (!src) return null;
  const name = url.searchParams.get("name") || "";
  const finish = (pair, label = name) => pair && inRange(pair.lat, pair.lon) ? { ...pair, name: label, src } : null;
  if (src === "google") {
    // 地点针脚优先于视口中心。
    const pin = str.match(/!3d([+-]?\d+(?:\.\d+)?)!4d([+-]?\d+(?:\.\d+)?)(?=!|\/|[?&#]|$)/);
    if (pin) return finish(coordinatePair(`${pin[1]},${pin[2]}`), googleName(url.pathname) || name);
  }
  if (src === "baidu") {
    const mc = url.pathname.match(/@(-?\d{6,9}(?:\.\d+)?),(-?\d{6,9}(?:\.\d+)?)(?=,|\/|$)/);
    if (mc) return finish(bd09mcToBd09(Number(mc[1]), Number(mc[2])), baiduPathName(url.pathname));
    for (const key of ["location", "latlng"]) {
      if (url.searchParams.has(key)) return finish(coordinatePair(url.searchParams.get(key)));
    }
    return null;
  }
  for (const key of ["coordinate", "ll", "sll"]) {
    if (url.searchParams.has(key)) return finish(coordinatePair(url.searchParams.get(key)));
  }
  if (src === "amap") {
    for (const key of ["lnglat", "position"]) {
      if (url.searchParams.has(key)) return finish(coordinatePair(url.searchParams.get(key), true));
    }
    const p = url.searchParams.get("p");
    if (p) {
      const parts = p.split(",");
      return finish(coordinatePair(parts.slice(1, 3).join(",")), parts[3] || name);
    }
  }
  for (const key of src === "google" ? ["q", "query", "center"] : ["q"]) {
    const q = url.searchParams.get(key);
    if (q) {
      const parts = q.split(",");
      const pair = coordinatePair(src === "amap" ? parts.slice(0, 2).join(",") : q);
      if (pair) return finish(pair, src === "amap" ? parts[2] || name : googleName(url.pathname) || name);
    }
  }
  if (src === "google") {
    const camera = url.pathname.match(/@([+-]?\d+(?:\.\d+)?),([+-]?\d+(?:\.\d+)?)(?=,|\/|$)/);
    if (camera) return finish(coordinatePair(`${camera[1]},${camera[2]}`), googleName(url.pathname) || name);
  }
  return null;
}

function baiduPathName(str) {
  return safeDecode(str.match(/\/poi\/([^/@?]+)/)?.[1]).trim();
}
function googleName(str) {
  return safeDecode(str.match(/\/maps\/place\/([^/@?]+)/)?.[1]).trim();
}

// 短链展开同时限制来源、跳转次数、单次时长和页面字节数。
const FETCH_TIMEOUT_MS = 8000;
const MAX_BODY_BYTES = 512 * 1024;

function isFetchable(u) {
  try { return mapSource(new URL(u)) !== null; } catch { return false; }
}

async function cancelBody(resp) {
  try { await resp.body?.cancel(); } catch {}
}

// 只读前 MAX_BODY_BYTES, 读满就掐掉连接。坐标总在页面靠前的位置, 读全文没有收益。
async function readCapped(resp) {
  if (!resp.body) return "";
  if (typeof resp.body.getReader !== "function") throw new Error("地图响应无法限量读取");
  const reader = resp.body.getReader();
  const buf = new Uint8Array(MAX_BODY_BYTES);
  let total = 0;
  try {
    while (total < MAX_BODY_BYTES) {
      const { done, value } = await reader.read();
      if (done) break;
      const part = value.subarray(0, MAX_BODY_BYTES - total);
      buf.set(part, total);
      total += part.byteLength;
    }
  } finally {
    try { await reader.cancel(); } catch {}
  }
  return new TextDecoder("utf-8", { fatal: false }).decode(buf.subarray(0, total));
}

function isBaiduHost(u) {
  try {
    return /(^|\.)baidu\.com$/i.test(new URL(u).hostname);
  } catch (e) {
    return false;
  }
}

// 接受原文(可能含中文地名+链接), 抠出 URL, 必要时跟随重定向展开短链, 提取坐标。
export async function parseCoords(raw) {
  const text = String(raw || "").trim();
  if (!text) throw new Error("空输入");

  const urlMatch = text.match(/https?:\/\/[^\s'"<>]+/i);
  let target = urlMatch ? urlMatch[0] : text;

  let hit = extractFromString(target);
  if (hit) return hit;

  if (urlMatch) {
    if (!isFetchable(target)) throw new Error("仅支持 Apple、Google、高德、百度地图链接或完整坐标文本");
    let cur = target;
    for (let i = 0; i < 5; i++) {
      if (!isFetchable(cur)) break;
      let resp;
      try {
        resp = await fetch(cur, {
          redirect: "manual",
          signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
          headers: {
            "user-agent":
              "Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.0 Mobile/24A5370h Safari/604.1",
            accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
            "accept-language": "zh-CN,zh-Hans;q=0.9",
          },
        });
      } catch (e) {
        break;
      }
      const loc = resp.headers.get("location");
      if ([301, 302, 303, 307, 308].includes(resp.status) && loc) {
        await cancelBody(resp);
        let next;
        try { next = new URL(loc, cur).toString(); } catch { break; }
        // 在读取跳转地址里的坐标之前验证来源。
        if (!isFetchable(next)) throw new Error("地图链接跳转到了不支持的地址");
        hit = extractFromString(next);
        if (hit) return hit;
        cur = next;
        continue;
      }
      if (!resp.ok || (resp.url && !isFetchable(resp.url))) { await cancelBody(resp); break; }
      hit = extractFromString(resp.url || cur);
      if (hit) { await cancelBody(resp); return hit; }
      try {
        const body = await readCapped(resp);
        // 仅识别页面内的完整地图链接，不扫描任意数值对或无来源的 q/ll 参数。
        const decoded = body.replace(/&amp;/g, "&").replace(/\\\//g, "/").replace(/\\u0026/gi, "&");
        for (const link of decoded.match(/https?:\/\/[^\s'"<>]+/gi) || []) {
          hit = extractFromString(link, { allowBare: false });
          if (hit) return hit;
        }
        if (isBaiduHost(cur)) {
          hit = extractBaiduFromBody(body);
          if (hit) return hit;
        }
      } catch (e) {}
      break;
    }
  }
  // 百度对大陆 POI 会把坐标直出在移动版页面里, 港澳台的则不会 —— 那边要靠页面
  // 脚本带 auth/seckey 反爬令牌去查 detailConInfo, 服务端无法复现。与其只说一句
  // "解析不了", 不如告诉用户那条确实走得通的路。
  if (urlMatch && isBaiduHost(target)) {
    throw new Error(
      "百度这条链接的坐标要靠网页脚本才能取到(港澳台的 POI 多为此类)。" +
        "请在浏览器打开该链接, 等地址栏变成 map.baidu.com/poi/名称/@数字,数字,19z 之后, 复制整条地址再粘贴。"
    );
  }
  throw new Error("未能从链接中解析出经纬度");
}

export function round6(n) {
  return Math.round(Number(n) * 1e6) / 1e6;
}

// ---- 百度: BD09MC(墨卡托米制) -> BD09(经纬度) ----
// 百度用的不是标准 Web 墨卡托, 而是按纬度分 6 段的高次多项式拟合。
// 用标准墨卡托逆算会差约 10 公里, 必须用下面这张系数表。
const MCBAND = [12890594.86, 8362377.87, 5591021, 3481989.83, 1678043.12, 0];
const MC2LL = [
  [1.410526172116255e-8, 8.98305509648872e-6, -1.9939833816331, 200.9824383106796, -187.2403703815547, 91.6087516669843, -23.38765649603339, 2.57121317296198, -0.03801003308653, 1.73379812e7],
  [-7.435856389565537e-9, 8.983055097726239e-6, -0.78625201886289, 96.32687599759846, -1.85204757529826, -59.36935905485877, 47.40033549296737, -16.50741931063887, 2.28786674699375, 1.026014486e7],
  [-3.030883460898826e-8, 8.98305509983578e-6, 0.30071316287616, 59.74293618442277, 7.357984074871, -25.38371002664745, 13.45380521110908, -3.29883767235584, 0.32710905363475, 6.85681737e6],
  [-1.981981304930552e-8, 8.983055099779535e-6, 0.03278182852591, 40.31678527705744, 0.65659298677277, -4.44255534477492, 0.85341911805263, 0.12923347998204, -0.04625736007561, 4.48277706e6],
  [3.09191371068437e-9, 8.983055096812155e-6, 6.995724062e-5, 23.10934304144901, -0.00023663490511, -0.6321817810242, -0.00663494467273, 0.03430082397953, -0.00466043876332, 2.5551644e6],
  [2.890871144776878e-9, 8.983055095805407e-6, -3.068298e-8, 7.47137025468032, -3.53937994e-6, -0.02145144861037, -1.234426596e-5, 0.00010322952773, -3.23890364e-6, 8.260885e5],
];

export function bd09mcToBd09(x, y) {
  const ax = Math.abs(x), ay = Math.abs(y);
  let f = null;
  for (let i = 0; i < MCBAND.length; i++) {
    if (ay >= MCBAND[i]) { f = MC2LL[i]; break; }
  }
  if (!f) return null;
  const c = ay / f[9];
  let lon = f[0] + f[1] * ax;
  let lat = f[2] + f[3] * c + f[4] * c ** 2 + f[5] * c ** 3 + f[6] * c ** 4 + f[7] * c ** 5 + f[8] * c ** 6;
  lon *= x < 0 ? -1 : 1;
  lat *= y < 0 ? -1 : 1;
  return { lat, lon };
}

// BD09 -> GCJ02 (百度在 GCJ 之上再加了一层自有偏移)
const X_PI = (Math.PI * 3000) / 180;
export function bd09ToGcj02(lat, lon) {
  const x = lon - 0.0065, y = lat - 0.006;
  const z = Math.sqrt(x * x + y * y) - 0.00002 * Math.sin(y * X_PI);
  const t = Math.atan2(y, x) - 0.000003 * Math.cos(x * X_PI);
  return { lat: z * Math.sin(t), lon: z * Math.cos(t) };
}

// ---- 港澳台: 苹果/Google 在这三地发的是 WGS84 ----
//
// GCJ-02 的偏移只施加于中国大陆, 但 gcjOutOfChina 是个粗矩形, 把港澳台整个圈在
// 里面, 于是对本来就是 WGS84 的坐标白做一次反算, 实测偏约 570~600 米。
//
// 关键在于: 这不是一个纯地理判断, 必须按来源区分。高德在香港的瓦片实测仍是
// GCJ-02(把卫星图和高德图放在同一坐标上比对, 差 596 米, 与大陆同量级), 百度的
// BD-09 建在 GCJ 之上同理。所以只有 apple/google 才在港澳台跳过换算。
//
// 实测基准(链接原始值即真值, 与设备 GPS 逐位相同):
//   香港 ifc mall       22.284774, 114.159437
//   澳门 Galaxy Macau   22.148148, 113.555399
//   台北 101            25.033626, 121.564215

// 香港必须用多边形而不是矩形: 任何包住香港的矩形都会把深圳南山/福田一起圈进去,
// 而深圳正是本项目最常用的坐标区域。北界沿深圳河与深圳湾, 自西向东抬升。
// 这条线是近似的, 口岸一带(罗湖/落马洲/沙头角)两侧约 1 公里内可能判错 ——
// 那些地方本身就骑在边界上, 无法用几个折点分清。
const HK_POLY = [
  [113.8, 22.1],
  [113.8, 22.43],
  [113.9, 22.455],
  [113.98, 22.487],
  [114.05, 22.507],
  [114.11, 22.527],
  [114.17, 22.543],
  [114.24, 22.552],
  [114.32, 22.545],
  [114.5, 22.45],
  [114.5, 22.1],
];

// 射线法。poly 的点是 [经度, 纬度]。
function pointInPoly(lat, lon, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i];
    const [xj, yj] = poly[j];
    if (yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

// 澳门与珠海拱北只隔一道关闸(约 250 米), 矩形分不开; 北界取关闸纬度, 误判范围
// 限于口岸那一小片。
function inMacau(lat, lon) {
  return lat >= 22.1 && lat <= 22.215 && lon >= 113.525 && lon <= 113.605;
}

// 台湾本岛 + 澎湖。金门/马祖紧贴厦门与福州, 用矩形圈会误伤大陆, 故不含。
function inTaiwan(lat, lon) {
  return lat >= 21.85 && lat <= 25.35 && lon >= 119.3 && lon <= 122.1;
}

// 该来源在该位置是否直接提供 WGS84(即不需要做 GCJ 反算)。
export function usesWgs84Locally(lat, lon, src) {
  if (src !== "apple" && src !== "google") return false;
  return inMacau(lat, lon) || inTaiwan(lat, lon) || pointInPoly(lat, lon, HK_POLY);
}

// 按来源把坐标统一换算到 WGS84。text 源(用户直接输入的裸坐标)视为已是 WGS84。
//
// 注意换算与分派的分工: gcj02ToWgs84 回答"这两个坐标系在此处相差多少", 这个关系
// 在香港同样成立(高德就在用), 所以港澳台的例外不能塞进那个函数里 —— 否则就没法
// 让苹果走一条路、高德走另一条路了。
export function toWgs84(lat, lon, src) {
  if (src === "baidu") {
    const g = bd09ToGcj02(lat, lon);
    return gcj02ToWgs84(g.lat, g.lon);
  }
  if (src === "amap" || src === "apple" || src === "google") {
    if (usesWgs84Locally(lat, lon, src)) return { lat, lon };
    return gcj02ToWgs84(lat, lon);
  }
  return { lat, lon };
}

// 百度页面正文里的 "x":"12686385.66","y":"2560876.53" —— BD09MC 米制。
// 量级校验用于把它和页面里其它同名字段(像素坐标等)区分开。
export function extractBaiduFromBody(body) {
  const m = String(body).match(/"x"\s*:\s*"?(-?\d+(?:\.\d+)?)"?\s*,\s*"y"\s*:\s*"?(-?\d+(?:\.\d+)?)"?/);
  if (!m) return null;
  const x = +m[1], y = +m[2];
  if (!(Math.abs(x) > 1e5 && Math.abs(y) > 1e5)) return null;
  const bd = bd09mcToBd09(x, y);
  if (!bd || Math.abs(bd.lat) > 90 || Math.abs(bd.lon) > 180) return null;
  const nm = String(body).match(/<title>[^<]*?【([^】]{1,40})】/);
  return { lat: bd.lat, lon: bd.lon, name: nm ? nm[1] : "", src: "baidu" };
}

const GCJ_A = 6378245.0;
const GCJ_EE = 0.00669342162296594323;

function gcjOutOfChina(lng, la) {
  return lng < 72.004 || lng > 137.8347 || la < 0.8293 || la > 55.8271;
}

function gcjDeltaLat(x, y) {
  let r = -100.0 + 2.0 * x + 3.0 * y + 0.2 * y * y + 0.1 * x * y + 0.2 * Math.sqrt(Math.abs(x));
  r += ((20.0 * Math.sin(6.0 * x * Math.PI) + 20.0 * Math.sin(2.0 * x * Math.PI)) * 2.0) / 3.0;
  r += ((20.0 * Math.sin(y * Math.PI) + 40.0 * Math.sin((y / 3.0) * Math.PI)) * 2.0) / 3.0;
  r += ((160.0 * Math.sin((y / 12.0) * Math.PI) + 320 * Math.sin((y * Math.PI) / 30.0)) * 2.0) / 3.0;
  return r;
}

function gcjDeltaLon(x, y) {
  let r = 300.0 + x + 2.0 * y + 0.1 * x * x + 0.1 * x * y + 0.1 * Math.sqrt(Math.abs(x));
  r += ((20.0 * Math.sin(6.0 * x * Math.PI) + 20.0 * Math.sin(2.0 * x * Math.PI)) * 2.0) / 3.0;
  r += ((20.0 * Math.sin(x * Math.PI) + 40.0 * Math.sin((x / 3.0) * Math.PI)) * 2.0) / 3.0;
  r += ((150.0 * Math.sin((x / 12.0) * Math.PI) + 300.0 * Math.sin((x / 30.0) * Math.PI)) * 2.0) / 3.0;
  return r;
}

// WGS84 -> GCJ-02 (正向偏移), 与高德/苹果中国所用偏移一致。
export function wgs84ToGcj02(lat, lon) {
  if (gcjOutOfChina(lon, lat)) return { lat, lon };
  let dLat = gcjDeltaLat(lon - 105.0, lat - 35.0);
  let dLon = gcjDeltaLon(lon - 105.0, lat - 35.0);
  const radLat = (lat / 180.0) * Math.PI;
  let magic = Math.sin(radLat);
  magic = 1 - GCJ_EE * magic * magic;
  const sqrtMagic = Math.sqrt(magic);
  dLat = (dLat * 180.0) / (((GCJ_A * (1 - GCJ_EE)) / (magic * sqrtMagic)) * Math.PI);
  dLon = (dLon * 180.0) / ((GCJ_A / sqrtMagic) * Math.cos(radLat) * Math.PI);
  return { lat: lat + dLat, lon: lon + dLon };
}

// GCJ-02 -> WGS84 (迭代反算, 亚米级)。
// 单程反算在偏移梯度大的地区会残留 1~2m, 这里用不动点迭代收敛到 <0.1m,
// 与高德自身的 WGS84->GCJ 逆运算严格对齐, 消除回看时的残差。
export function gcj02ToWgs84(lat, lon) {
  if (gcjOutOfChina(lon, lat)) return { lat, lon };
  let wgsLat = lat;
  let wgsLon = lon;
  for (let i = 0; i < 6; i++) {
    const g = wgs84ToGcj02(wgsLat, wgsLon);
    const errLat = g.lat - lat;
    const errLon = g.lon - lon;
    if (Math.abs(errLat) < 1e-9 && Math.abs(errLon) < 1e-9) break;
    wgsLat -= errLat;
    wgsLon -= errLon;
  }
  return { lat: wgsLat, lon: wgsLon };
}
