// 设备代理 API：WLOC 模块拦截 gs-loc.apple.com 的 save/query/clear 请求。
import { fetch } from "scripting";
import type { ActiveLocation, DeviceApiResponse } from "../types";
import { isValidCoordinate, readActiveLocation } from "../utils/validation";

function buildUrl(saveApi: string, params: Record<string, string>): string {
  let url: URL;
  try {
    url = new URL(saveApi.trim());
  } catch {
    throw new Error("设备接口地址无效，请填写完整的 HTTP/HTTPS 地址");
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") {
    throw new Error("设备接口仅支持 HTTP/HTTPS 地址");
  }
  url.hash = "";
  // 清理旧动作和坐标，保留自建接口需要的其它查询参数。
  for (const key of ["action", "lon", "lat", "acc", "longitude", "latitude", "accuracy"]) {
    url.searchParams.delete(key);
  }
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
  return url.toString();
}

async function requestDevice(saveApi: string, params: Record<string, string>): Promise<DeviceApiResponse> {
  const resp = await fetch(buildUrl(saveApi, params), {
    method: "GET",
    timeout: 10,
    headers: { "Cache-Control": "no-cache, no-store", Pragma: "no-cache" },
  });
  if (!resp.ok) throw new Error(`设备接口返回 HTTP ${resp.status}，请检查代理与 WLOC 模块`);
  let value: unknown;
  try {
    value = await resp.json();
  } catch {
    throw new Error("设备接口未返回 JSON，请检查 WLOC 模块是否启用及 MITM 证书是否受信任");
  }
  if (!value || typeof value !== "object" || typeof (value as Record<string, unknown>).success !== "boolean") {
    throw new Error("设备接口返回格式不正确，请检查 WLOC 模块是否拦截此请求");
  }
  return value as DeviceApiResponse;
}

function responseError(data: DeviceApiResponse, fallback: string): string {
  return typeof data.error === "string" && data.error.trim() ? data.error : fallback;
}

export async function saveToDevice(
  saveApi: string,
  latitude: number,
  longitude: number,
  accuracy: number,
): Promise<ActiveLocation> {
  if (!isValidCoordinate(latitude, longitude)) throw new Error("经纬度无效或超出合法范围");
  if (!Number.isInteger(accuracy) || accuracy <= 0) throw new Error("定位精度必须为正整数（米）");
  const data = await requestDevice(saveApi, {
    lon: String(longitude), lat: String(latitude), acc: String(accuracy),
  });
  if (data.success !== true) throw new Error(responseError(data, "写入失败"));
  if (data.latitude == null && data.longitude == null) return { longitude, latitude, accuracy };
  const location = readActiveLocation(data);
  if (!location) throw new Error("设备返回了无效的已保存坐标");
  return { ...location, accuracy: location.accuracy ?? accuracy };
}

export async function queryDevice(saveApi: string): Promise<ActiveLocation | null> {
  const data = await requestDevice(saveApi, { action: "query" });
  if (data.success !== true) {
    // 官方 wloc-settings.js 用这一错误表示空记录，其它失败保留为错误。
    if (data.error === "无已保存的坐标") return null;
    throw new Error(responseError(data, "查询设备坐标失败"));
  }
  const location = readActiveLocation(data);
  if (!location) throw new Error("设备返回了无效的已保存坐标");
  return location;
}

export async function clearDevice(saveApi: string): Promise<void> {
  const data = await requestDevice(saveApi, { action: "clear" });
  if (data.success !== true) throw new Error(responseError(data, "清除失败"));
}
