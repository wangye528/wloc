// 地图链接与坐标文本统一转换为 WGS-84。
import { fetch } from "scripting";
import type { ParsedCoord } from "../types";
import { isInsideChina, DEFAULT_PARSE_API } from "../constants";
import { finiteNumber, isValidCoordinate } from "./validation";

export function safeDecode(value: string | null | undefined): string {
  try { return decodeURIComponent(String(value || "").replace(/\+/g, " ")); }
  catch { return String(value || ""); }
}

export function round6(number: number): number {
  return Math.round(number * 1e6) / 1e6;
}

function mapSource(url: URL): string | null {
  const host = url.hostname.toLowerCase();
  if (url.username || url.password || url.port || !["http:", "https:"].includes(url.protocol)) return null;
  if (host === "maps.apple.com") return "apple";
  if (["amap.com", "www.amap.com", "surl.amap.com", "uri.amap.com", "ditu.amap.com"].includes(host)) return "amap";
  if (host === "map.baidu.com" || host === "j.map.baidu.com") return "baidu";
  if (host === "maps.app.goo.gl" || host === "share.google" || (host === "goo.gl" && url.pathname.startsWith("/maps/"))) return "google";
  const domains = ["google.com", "google.cn", "google.com.hk", "google.com.tw", "google.co.jp", "google.co.uk", "google.de", "google.fr", "google.ca", "google.com.au", "google.co.in"];
  if (domains.some(domain => host === domain || host === `www.${domain}` || host === `maps.${domain}`) &&
      (url.pathname === "/maps" || url.pathname.startsWith("/maps/") || host.startsWith("maps."))) return "google";
  return null;
}

function inputTarget(raw: string): string {
  const text = String(raw || "").trim();
  return text.match(/https?:\/\/[^\s'"<>]+/i)?.[0] || text;
}

function coordinatePair(value: string, reverse = false, autoOrder = false): ParsedCoord | null {
  const match = value.trim().match(/^([+-]?(?:\d+(?:\.\d+)?|\.\d+))\s*(?:[,，]|\s)\s*([+-]?(?:\d+(?:\.\d+)?|\.\d+))$/);
  if (!match) return null;
  let latitude = Number(match[reverse ? 2 : 1]);
  let longitude = Number(match[reverse ? 1 : 2]);
  if (!isValidCoordinate(latitude, longitude) && autoOrder && isValidCoordinate(longitude, latitude)) {
    [latitude, longitude] = [longitude, latitude];
  }
  return isValidCoordinate(latitude, longitude) ? { latitude, longitude, src: "text" } : null;
}

export function extractFromString(raw: string): ParsedCoord | null {
  const target = inputTarget(raw);
  if (!/^https?:\/\//i.test(target)) return coordinatePair(target, false, true);
  let url: URL;
  try { url = new URL(target); } catch { return null; }
  const source = mapSource(url);
  if (!source || source === "baidu") return null;
  const name = url.searchParams.get("name") || "";
  const finish = (pair: ParsedCoord | null, label = name): ParsedCoord | null => pair ? { ...pair, src: source, name: label } : null;
  if (source === "google") {
    const pin = target.match(/!3d([+-]?\d+(?:\.\d+)?)!4d([+-]?\d+(?:\.\d+)?)(?=!|\/|[?&#]|$)/);
    if (pin) return finish(coordinatePair(`${pin[1]},${pin[2]}`));
  }
  for (const key of ["coordinate", "ll", "sll"]) {
    const value = url.searchParams.get(key);
    if (value != null) return finish(coordinatePair(value));
  }
  if (source === "amap") {
    for (const key of ["lnglat", "position"]) {
      const value = url.searchParams.get(key);
      if (value != null) return finish(coordinatePair(value, true));
    }
    const p = url.searchParams.get("p");
    if (p) {
      const values = p.split(",");
      return finish(coordinatePair(values.slice(1, 3).join(",")), values[3] || name);
    }
  }
  const query = url.searchParams.get("q") || url.searchParams.get("query");
  if (query) {
    const parts = query.split(",");
    const pair = coordinatePair(parts.slice(0, 2).join(","));
    if (pair) return finish(pair, parts[2] || name);
  }
  if (source === "google") {
    const center = url.searchParams.get("center");
    if (center != null) return finish(coordinatePair(center));
    const camera = url.pathname.match(/@([+-]?\d+(?:\.\d+)?),([+-]?\d+(?:\.\d+)?)(?=,|\/|$)/);
    if (camera) return finish(coordinatePair(`${camera[1]},${camera[2]}`));
  }
  return null;
}

/** 原生 fetch 使用 handleRedirect；每次跳转都校验地址，不访问设备动作接口。 */
export async function expandShortUrl(raw: string): Promise<string> {
  const target = inputTarget(raw);
  let url: URL;
  try { url = new URL(target); } catch { return raw; }
  if (!mapSource(url)) return raw;
  let hops = 0;
  let blocked = false;
  try {
    const response = await fetch(target, {
      method: "HEAD",
      timeout: 8,
      handleRedirect: async request => {
        let allowed = false;
        try { allowed = ++hops <= 5 && mapSource(new URL(request.url)) != null; } catch {}
        if (!allowed) { blocked = true; return null; }
        return request;
      },
    });
    if (blocked || !response.url) return raw;
    const finalUrl = new URL(response.url);
    return mapSource(finalUrl) ? finalUrl.toString() : raw;
  } catch { return raw; }
}

export function parseCoordsSync(raw: string): ParsedCoord {
  const hit = extractFromString(raw);
  if (!hit) throw new Error("未能解析出有效坐标，请使用完整地图链接或纬度,经度文本");
  return hit;
}

export async function parseCoordsAsync(raw: string): Promise<ParsedCoord> {
  const text = String(raw || "").trim();
  if (!text) throw new Error("请输入地图链接或坐标");
  const direct = extractFromString(text);
  if (direct) return direct;
  const target = inputTarget(text);
  let source: string | null = null;
  try { source = mapSource(new URL(target)); } catch {}
  if (!source) throw new Error("仅支持 Apple、Google、高德、百度地图链接，或完整的纬度,经度文本");
  // 复杂分享链和百度坐标统一由自己的 Worker 处理，避免在手机端扫描任意网页。
  const api = new URL(DEFAULT_PARSE_API);
  api.searchParams.set("u", target);
  api.searchParams.set("format", "json");
  const response = await fetch(api.toString(), { timeout: 20, handleRedirect: async () => null });
  const body = await response.json() as Record<string, unknown>;
  if (!response.ok) throw new Error(typeof body.error === "string" ? body.error : `解析服务返回 HTTP ${response.status}`);
  const latitude = finiteNumber(body.lat);
  const longitude = finiteNumber(body.lon);
  if (latitude == null || longitude == null || !isValidCoordinate(latitude, longitude)) throw new Error("解析服务返回了无效坐标");
  return { latitude, longitude, name: typeof body.name === "string" ? body.name : "", src: "wgs84" };
}

const GCJ_A = 6378245.0;
const GCJ_EE = 0.00669342162296594323;
function gcjDeltaLat(x: number, y: number): number {
  let r = -100 + 2 * x + 3 * y + 0.2 * y * y + 0.1 * x * y + 0.2 * Math.sqrt(Math.abs(x));
  r += (20 * Math.sin(6 * x * Math.PI) + 20 * Math.sin(2 * x * Math.PI)) * 2 / 3;
  r += (20 * Math.sin(y * Math.PI) + 40 * Math.sin(y / 3 * Math.PI)) * 2 / 3;
  r += (160 * Math.sin(y / 12 * Math.PI) + 320 * Math.sin(y * Math.PI / 30)) * 2 / 3;
  return r;
}
function gcjDeltaLon(x: number, y: number): number {
  let r = 300 + x + 2 * y + 0.1 * x * x + 0.1 * x * y + 0.1 * Math.sqrt(Math.abs(x));
  r += (20 * Math.sin(6 * x * Math.PI) + 20 * Math.sin(2 * x * Math.PI)) * 2 / 3;
  r += (20 * Math.sin(x * Math.PI) + 40 * Math.sin(x / 3 * Math.PI)) * 2 / 3;
  r += (150 * Math.sin(x / 12 * Math.PI) + 300 * Math.sin(x / 30 * Math.PI)) * 2 / 3;
  return r;
}
export function wgs84ToGcj02(latitude: number, longitude: number): { latitude: number; longitude: number } {
  if (!isInsideChina(longitude, latitude)) return { latitude, longitude };
  let dLat = gcjDeltaLat(longitude - 105, latitude - 35);
  let dLon = gcjDeltaLon(longitude - 105, latitude - 35);
  const radLat = latitude / 180 * Math.PI;
  const magic = 1 - GCJ_EE * Math.sin(radLat) ** 2;
  const sqrt = Math.sqrt(magic);
  dLat = dLat * 180 / ((GCJ_A * (1 - GCJ_EE) / (magic * sqrt)) * Math.PI);
  dLon = dLon * 180 / (GCJ_A / sqrt * Math.cos(radLat) * Math.PI);
  return { latitude: latitude + dLat, longitude: longitude + dLon };
}
export function gcj02ToWgs84(latitude: number, longitude: number): { latitude: number; longitude: number } {
  if (!isInsideChina(longitude, latitude)) return { latitude, longitude };
  let lat = latitude, lon = longitude;
  for (let i = 0; i < 6; i++) {
    const shifted = wgs84ToGcj02(lat, lon);
    const dLat = shifted.latitude - latitude, dLon = shifted.longitude - longitude;
    if (Math.abs(dLat) < 1e-9 && Math.abs(dLon) < 1e-9) break;
    lat -= dLat; lon -= dLon;
  }
  return { latitude: lat, longitude: lon };
}
function pointInPolygon(latitude: number, longitude: number, polygon: number[][]): boolean {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [xi, yi] = polygon[i], [xj, yj] = polygon[j];
    if ((yi > latitude) !== (yj > latitude) && longitude < (xj - xi) * (latitude - yi) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
export async function parseAndConvert(raw: string): Promise<ParsedCoord> {
  const hit = await parseCoordsAsync(raw);
  const inHongKong = pointInPolygon(hit.latitude, hit.longitude, [
    [113.8, 22.1], [113.8, 22.43], [113.9, 22.455], [113.98, 22.487],
    [114.05, 22.507], [114.11, 22.527], [114.17, 22.543], [114.24, 22.552],
    [114.32, 22.545], [114.5, 22.45], [114.5, 22.1],
  ]);
  const inMacau = hit.latitude >= 22.1 && hit.latitude <= 22.215 && hit.longitude >= 113.525 && hit.longitude <= 113.605;
  const inTaiwan = hit.latitude >= 21.85 && hit.latitude <= 25.35 && hit.longitude >= 119.3 && hit.longitude <= 122.1;
  const mainlandSource = (hit.src === "apple" || hit.src === "google") && !inHongKong && !inMacau && !inTaiwan;
  const result = hit.src === "amap" || mainlandSource ? gcj02ToWgs84(hit.latitude, hit.longitude) : hit;
  if (!isValidCoordinate(result.latitude, result.longitude)) throw new Error("坐标转换结果无效");
  return { ...hit, latitude: round6(result.latitude), longitude: round6(result.longitude) };
}
