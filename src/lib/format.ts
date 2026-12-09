import { TIMEZONE } from "./config";

export function formatThaiDateTime(iso: string | undefined): string {
  if (!iso) return "ไม่ทราบเวลา";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "ไม่ทราบเวลา";
  return new Intl.DateTimeFormat("th-TH", {
    timeZone: TIMEZONE,
    dateStyle: "medium",
    timeStyle: "short",
  }).format(d);
}

const COMPASS = ["เหนือ", "ตะวันออกเฉียงเหนือ", "ตะวันออก", "ตะวันออกเฉียงใต้", "ใต้", "ตะวันตกเฉียงใต้", "ตะวันตก", "ตะวันตกเฉียงเหนือ"];

/** Direction the wind blows FROM, in Thai. */
export function compassThai(deg: number): string {
  return COMPASS[Math.round((((deg % 360) + 360) % 360) / 45) % 8];
}

export function formatNumber(n: number, digits = 0): string {
  return new Intl.NumberFormat("th-TH", {
    maximumFractionDigits: digits,
    minimumFractionDigits: digits,
  }).format(n);
}

const dayKey = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: TIMEZONE, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);

export function formatClock(iso: string): string {
  return new Intl.DateTimeFormat("th-TH", { timeZone: TIMEZONE, hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(iso));
}

/** วันนี้ / พรุ่งนี้ / มะรืนนี้ / date, in Bangkok time. */
export function dayWord(iso: string, nowMs: number): string {
  const d = new Date(iso);
  const diff = Math.round((new Date(dayKey(d)).getTime() - new Date(dayKey(new Date(nowMs))).getTime()) / 86_400_000);
  if (diff === 0) return "วันนี้";
  if (diff === 1) return "พรุ่งนี้";
  if (diff === 2) return "มะรืนนี้";
  return new Intl.DateTimeFormat("th-TH", { timeZone: TIMEZONE, day: "numeric", month: "short" }).format(d);
}

/** "14:05 น." today, otherwise "4 ธ.ค. 14:15 น." (year only when it is not this year). `now` 0 = unknown. */
export function when(iso: string | undefined, now: number): string {
  if (!iso) return "ไม่ทราบเวลา";
  if (!now || dayWord(iso, now) === "วันนี้") return `${formatClock(iso)} น.`;
  const sameYear = new Date(iso).getFullYear() === new Date(now).getFullYear();
  const day = new Intl.DateTimeFormat("th-TH", { timeZone: TIMEZONE, day: "numeric", month: "short", ...(sameYear ? {} : { year: "numeric" }) }).format(new Date(iso));
  return `${day} ${formatClock(iso)} น.`;
}

/** Like when(), but says "วันนี้" for today: for lists and read-backs where the day matters. */
export function whenDay(iso: string | undefined, now: number): string {
  const s = when(iso, now);
  return iso && now && dayWord(iso, now) === "วันนี้" ? `วันนี้ ${s}` : s;
}
