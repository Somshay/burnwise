import "server-only";
import { TIMEZONE } from "../config";
import { BURN_HOURS, FORECAST_DAYS } from "../criteria";
import { evaluate } from "../evaluate";
import type { SuitableWindow, ZoneForecast } from "../types";
import type { BurnZone } from "../zones";
import { getJson, toIso } from "./openMeteo";

const TTL_MS = 30 * 60 * 1000;
const HOUR_MS = 3_600_000;
let cache: { at: number; key: string; data: ZoneForecast[] } | null = null;

type Hourly = { time: string[] } & Record<string, (number | string | null)[]>;
type Loc = { hourly?: Hourly };
const asArray = <T,>(j: unknown): T[] => (Array.isArray(j) ? (j as T[]) : [j as T]);

/**
 * For every zone, the next hour-ranges where the (sample) criteria all pass, inside the burn hours.
 * A forecast from the model, not a promise: it can change as the forecast updates.
 */
export async function fetchZoneForecast(zones: BurnZone[]): Promise<ZoneForecast[]> {
  const key = zones.map((z) => z.id).join(",");
  if (cache && cache.key === key && Date.now() - cache.at < TTL_MS) return cache.data;

  const lat = zones.map((z) => z.lat.toFixed(3)).join(",");
  const lon = zones.map((z) => z.lon.toFixed(3)).join(",");
  const days = String(FORECAST_DAYS);
  const wq = new URLSearchParams({ latitude: lat, longitude: lon, hourly: "relative_humidity_2m,pressure_msl,wind_speed_10m,wind_direction_10m", wind_speed_unit: "kmh", timezone: TIMEZONE, forecast_days: days });
  const aq = new URLSearchParams({ latitude: lat, longitude: lon, hourly: "pm2_5", timezone: TIMEZONE, forecast_days: days });
  const [wj, aj] = await Promise.all([
    getJson(`https://api.open-meteo.com/v1/forecast?${wq}`),
    getJson(`https://air-quality-api.open-meteo.com/v1/air-quality?${aq}`),
  ]);
  const w = asArray<Loc>(wj);
  const a = asArray<Loc>(aj);
  if (w.length !== zones.length) throw new Error("Open-Meteo returned an unexpected number of locations");

  const nowHour = Math.floor(Date.now() / HOUR_MS) * HOUR_MS;
  const data = zones.map((z, i) => {
    const h = w[i].hourly;
    if (!h) throw new Error("Open-Meteo response missing fields");
    const air = a[i]?.hourly;
    const pmByTime = new Map<string, number | null>((air?.time ?? []).map((t, j) => [t, (air?.pm2_5?.[j] as number | null) ?? null]));
    const windows: SuitableWindow[] = [];
    let open: SuitableWindow | null = null;
    let prevOk = false;
    h.time.forEach((t, j) => {
      const iso = toIso(t);
      const ms = new Date(iso).getTime();
      if (ms < nowHour) return;
      const hour = Number(t.slice(11, 13));
      const inHours = hour >= BURN_HOURS.fromHour && hour < BURN_HOURS.toHour;
      const ok = inHours && evaluate(z, {
        id: z.id, time: iso,
        windSpeed: Number(h.wind_speed_10m[j]), windDirection: Number(h.wind_direction_10m[j]),
        humidity: Number(h.relative_humidity_2m[j]), pressureMsl: Number(h.pressure_msl[j]),
        pm25: pmByTime.get(t) ?? null,
      }, false).verdict === "suitable";
      const end = new Date(ms + HOUR_MS).toISOString();
      if (ok && prevOk && open) open.end = end;
      else if (ok) { open = { start: new Date(ms).toISOString(), end }; windows.push(open); }
      prevOk = ok;
    });
    return { id: z.id, windows: windows.slice(0, 4) };
  });
  cache = { at: Date.now(), key, data };
  return data;
}
