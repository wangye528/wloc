import type { ActiveLocation } from "../types";

/** 只接受完整的十进制数，避免把空值或带垃圾后缀的字符串当作坐标。 */
export function finiteNumber(value: unknown): number | null {
  if (typeof value !== "number" && typeof value !== "string") return null;
  if (typeof value === "string" && !/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(value.trim())) return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

export function isValidCoordinate(latitude: number, longitude: number): boolean {
  return Number.isFinite(latitude) && Number.isFinite(longitude) &&
    Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180;
}

export function readActiveLocation(value: unknown): ActiveLocation | null {
  if (!value || typeof value !== "object") return null;
  const data = value as Record<string, unknown>;
  const latitude = finiteNumber(data.latitude);
  const longitude = finiteNumber(data.longitude);
  if (latitude == null || longitude == null || !isValidCoordinate(latitude, longitude)) return null;
  const accuracy = finiteNumber(data.accuracy);
  if (data.accuracy != null && (accuracy == null || accuracy <= 0)) return null;
  return accuracy == null ? { latitude, longitude } : { latitude, longitude, accuracy };
}
