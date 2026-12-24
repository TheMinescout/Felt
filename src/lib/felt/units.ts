import type { Units } from "./types";

export function cToF(c: number): number {
  return (c * 9) / 5 + 32;
}

export function fToC(f: number): number {
  return ((f - 32) * 5) / 9;
}

export function kmhToMph(k: number): number {
  return k * 0.621371;
}

export function mphToKmh(m: number): number {
  return m / 0.621371;
}

export function mmToIn(mm: number): number {
  return mm / 25.4;
}

export function inToMm(inches: number): number {
  return inches * 25.4;
}

export function hpaToInHg(hpa: number): number {
  return hpa * 0.029529983;
}

export function inHgToHpa(inhg: number): number {
  return inhg / 0.029529983;
}

function inHg(value: number): number {
  return value;
}

export function localDate(d = new Date()): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function formatWeekday(d: Date): string {
  return new Intl.DateTimeFormat("en", { weekday: "long" }).format(d);
}

export function formatMonthDay(d: Date): string {
  return new Intl.DateTimeFormat("en", { month: "long", day: "numeric" }).format(d);
}

export function formatDay(isoDate: string): string {
  const [y, m, d] = isoDate.split("-").map(Number);
  return new Intl.DateTimeFormat("en", {
    weekday: "long",
    month: "long",
    day: "numeric",
  }).format(new Date(y, (m ?? 1) - 1, d ?? 1));
}

export function formatShortDay(isoDate: string): string {
  const [y, m, d] = isoDate.split("-").map(Number);
  return new Intl.DateTimeFormat("en", {
    weekday: "short",
    month: "short",
    day: "numeric",
  }).format(new Date(y, (m ?? 1) - 1, d ?? 1));
}

export function formatClock(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return new Intl.DateTimeFormat("en", { hour: "numeric", minute: "2-digit" }).format(d);
}

export function formatTemp(c: number | null, units: Units): string {
  if (c == null || Number.isNaN(c)) return "—";
  const v = units === "imperial" ? cToF(c) : c;
  return `${Math.round(v)}°`;
}

export function formatWind(kmh: number | null, units: Units): string {
  if (kmh == null || Number.isNaN(kmh)) return "—";
  const v = units === "imperial" ? kmhToMph(kmh) : kmh;
  const unit = units === "imperial" ? "mph" : "km/h";
  return `${Math.round(v)} ${unit}`;
}

export function formatPrecip(mm: number | null, units: Units): string {
  if (mm == null || Number.isNaN(mm)) return "—";
  if (units === "imperial") {
    const inches = mmToIn(mm);
    if (inches > 0 && inches < 0.01) return "<0.01 in";
    return `${inches.toFixed(2)} in`;
  }
  if (mm > 0 && mm < 0.1) return "<0.1 mm";
  return `${mm.toFixed(1)} mm`;
}

export function formatPressure(hpa: number | null, units: Units): string {
  if (hpa == null || Number.isNaN(hpa)) return "—";
  if (units === "imperial") return `${hpaToInHg(hpa).toFixed(2)} inHg`;
  return `${Math.round(hpa)} hPa`;
}

export function formatPercent(n: number | null): string {
  if (n == null || Number.isNaN(n)) return "—";
  return `${Math.round(n)}%`;
}

export function formatUv(n: number | null): string {
  if (n == null || Number.isNaN(n)) return "—";
  const rounded = Math.round(n * 10) / 10;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
}

export function uvWord(n: number | null): string | null {
  if (n == null || Number.isNaN(n)) return null;
  if (n < 3) return "low";
  if (n < 6) return "moderate";
  if (n < 8) return "high";
  if (n < 11) return "very high";
  return "extreme";
}

export function windDirLabel(deg: number | null): string | null {
  if (deg == null || Number.isNaN(deg)) return null;
  const dirs = ["N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE", "S", "SSW", "SW", "WSW", "W", "WNW", "NW", "NNW"];
  const i = Math.round((((deg % 360) + 360) % 360) / 22.5) % 16;
  return dirs[i] ?? null;
}

export function tempUnit(units: Units): string {
  return units === "imperial" ? "°F" : "°C";
}

export function windUnit(units: Units): string {
  return units === "imperial" ? "mph" : "km/h";
}

export function precipUnit(units: Units): string {
  return units === "imperial" ? "in" : "mm";
}

export function pressureUnit(units: Units): string {
  return units === "imperial" ? "inHg" : "hPa";
}
