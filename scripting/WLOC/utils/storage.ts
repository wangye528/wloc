// 持久化存储层：校验所有读取数据，并显式报告写入失败。
import type { AppSettings, FavoriteLocation, ActiveLocation } from "../types";
import { DEFAULT_SETTINGS, LEGACY_SAVE_API, STORAGE_KEYS } from "../constants";
import { isValidCoordinate, readActiveLocation } from "./validation";

type ActiveCacheRecord = {
  saveApi: string;
  location: ActiveLocation;
  verifiedAt: string;
};

function normalizeApi(saveApi: string): string | null {
  try {
    const url = new URL(saveApi.trim());
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    url.hash = "";
    return url.toString();
  } catch {
    return null;
  }
}

function validFavorite(value: unknown): FavoriteLocation | null {
  if (!value || typeof value !== "object") return null;
  const item = value as Record<string, unknown>;
  if (typeof item.id !== "string" || !item.id || typeof item.name !== "string" || !item.name.trim()) return null;
  if (typeof item.latitude !== "number" || typeof item.longitude !== "number" || !isValidCoordinate(item.latitude, item.longitude)) return null;
  if (typeof item.createdAt !== "string" || !Number.isFinite(Date.parse(item.createdAt))) return null;
  return { id: item.id, name: item.name, latitude: item.latitude, longitude: item.longitude, createdAt: item.createdAt };
}

// ── 收藏位置 ───────────────────────────────────────────────────────
export function loadFavorites(): FavoriteLocation[] {
  try {
    const stored = Storage.get<unknown>(STORAGE_KEYS.favorites);
    if (!Array.isArray(stored)) return [];
    return stored.map(validFavorite).filter((item): item is FavoriteLocation => item != null);
  } catch {
    return [];
  }
}

export function saveFavorites(favorites: FavoriteLocation[]): boolean {
  try {
    return Storage.set(STORAGE_KEYS.favorites, favorites);
  } catch {
    return false;
  }
}

export function addFavorite(name: string, latitude: number, longitude: number): FavoriteLocation[] {
  if (!name.trim() || !isValidCoordinate(latitude, longitude)) throw new Error("收藏名称或坐标无效");
  const list = loadFavorites();
  list.push({
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    name: name.trim(),
    latitude,
    longitude,
    createdAt: new Date().toISOString(),
  });
  if (!saveFavorites(list)) throw new Error("收藏写入本地存储失败");
  return list;
}

export function removeFavorite(id: string): FavoriteLocation[] {
  const list = loadFavorites().filter((item) => item.id !== id);
  if (!saveFavorites(list)) throw new Error("删除收藏失败：本地存储不可写");
  return list;
}

export function clearFavorites(): boolean {
  return saveFavorites([]);
}

// ── 应用设置 ───────────────────────────────────────────────────────
export function loadSettings(): AppSettings {
  try {
    const saved = Storage.get<unknown>(STORAGE_KEYS.settings);
    if (!saved || typeof saved !== "object") return { ...DEFAULT_SETTINGS };
    const data = saved as Record<string, unknown>;
    const normalized = typeof data.saveApi === "string" ? normalizeApi(data.saveApi) : null;
    // 旧版本把设备接口写成 Apple 原站地址; 该地址在部分系统上会被证书校验拒绝, 迁移到当前同源管理地址。
    const saveApi = normalized && normalized !== DEFAULT_SETTINGS.saveApi && normalized === normalizeApi(LEGACY_SAVE_API)
      ? DEFAULT_SETTINGS.saveApi
      : normalized ?? DEFAULT_SETTINGS.saveApi;
    const defaultLayer = data.defaultLayer === "standard" || data.defaultLayer === "imagery" || data.defaultLayer === "hybrid"
      ? data.defaultLayer
      : DEFAULT_SETTINGS.defaultLayer;
    const accuracy = typeof data.accuracy === "number" && Number.isInteger(data.accuracy) && data.accuracy >= 5 && data.accuracy <= 200
      ? data.accuracy
      : DEFAULT_SETTINGS.accuracy;
    return { saveApi, defaultLayer, accuracy };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(settings: AppSettings): boolean {
  // 保存时若仍是旧 Apple 地址, 也一并迁移, 避免用户再次遇到证书校验失败。
  if (settings.saveApi.trim() === LEGACY_SAVE_API) settings = { ...settings, saveApi: DEFAULT_SETTINGS.saveApi };
  if (!normalizeApi(settings.saveApi) || !Number.isInteger(settings.accuracy) || settings.accuracy < 5 || settings.accuracy > 200) return false;
  try {
    return Storage.set(STORAGE_KEYS.settings, settings);
  } catch {
    return false;
  }
}

// ── 当前设备坐标缓存 ───────────────────────────────────────────────
// 缓存绑定 saveApi；切换设备接口时绝不把其它接口的旧坐标显示为当前状态。
export function loadActiveCache(saveApi: string): ActiveLocation | null {
  const apiKey = normalizeApi(saveApi);
  if (!apiKey) return null;
  try {
    const stored = Storage.get<unknown>(STORAGE_KEYS.activeCache);
    if (!stored || typeof stored !== "object") return null;
    const record = stored as Record<string, unknown>;
    if (record.saveApi !== apiKey || typeof record.verifiedAt !== "string") return null;
    return readActiveLocation(record.location);
  } catch {
    return null;
  }
}

export function saveActiveCache(loc: ActiveLocation | null, saveApi: string): boolean {
  const apiKey = normalizeApi(saveApi);
  if (!apiKey) return false;
  try {
    if (loc == null) {
      const stored = Storage.get<unknown>(STORAGE_KEYS.activeCache);
      if (stored && typeof stored === "object" && (stored as Record<string, unknown>).saveApi !== apiKey) return true;
      Storage.remove(STORAGE_KEYS.activeCache);
      return Storage.get<unknown>(STORAGE_KEYS.activeCache) == null;
    }
    const validated = readActiveLocation(loc);
    if (!validated) return false;
    const record: ActiveCacheRecord = { saveApi: apiKey, location: validated, verifiedAt: new Date().toISOString() };
    return Storage.set(STORAGE_KEYS.activeCache, record);
  } catch {
    return false;
  }
}
