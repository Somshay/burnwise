import "server-only";
import { PAI_CENTER, USER_AGENT } from "../config";
import type { Station, StationPoint } from "../types";

/**
 * Field station data from Supabase, through two READ-ONLY views (see supabase/station_public_views.sql).
 * Uses the public anon key on the server. NEVER use the service_role key here.
 * Env: SUPABASE_URL, SUPABASE_ANON_KEY, STATION_ORIGIN, STATION_NAME, STATION_LAT, STATION_LON,
 *      STATION_ALT_M, STATION_LOCATION_CONFIRMED, STATION_TEST (true = simulated/bench data).
 */
export function supabaseConfigured(): boolean {
  return Boolean(process.env.SUPABASE_URL && process.env.SUPABASE_ANON_KEY);
}

export function stationMeta() {
  const num = (v: string | undefined, d: number | null) => (v !== undefined && v !== "" && Number.isFinite(Number(v)) ? Number(v) : d);
  return {
    origin: Math.round(num(process.env.STATION_ORIGIN, 1) ?? 1),
    name: process.env.STATION_NAME || "สถานีตรวจวัดภาคสนาม",
    // Placeholder = district centre until the real coordinates are provided.
    lat: num(process.env.STATION_LAT, PAI_CENTER.lat) as number,
    lon: num(process.env.STATION_LON, PAI_CENTER.lon) as number,
    altM: num(process.env.STATION_ALT_M, null),
    confirmed: process.env.STATION_LOCATION_CONFIRMED === "true",
    test: process.env.STATION_TEST === "true",
  };
}

// The node firmware sends -99 when a sensor is missing; treat it (and nonsense values) as no data.
const clean = (v: unknown, min = -50, max = 2000): number | null => {
  const n = typeof v === "number" ? v : Number(v);
  return v === null || v === undefined || !Number.isFinite(n) || n <= min || n > max ? null : n;
};

/** Station-level pressure to sea level (barometric formula). Needs altitude in metres. */
export function toMsl(pHpa: number, tempC: number, altM: number): number {
  return pHpa * Math.pow(1 - (0.0065 * altM) / (tempC + 0.0065 * altM + 273.15), -5.257);
}

async function rest<T>(path: string): Promise<T> {
  const base = process.env.SUPABASE_URL!.replace(/\/$/, "");
  const key = process.env.SUPABASE_ANON_KEY!;
  let res: Response;
  try {
    res = await fetch(`${base}/rest/v1/${path}`, {
      headers: { apikey: key, Authorization: `Bearer ${key}`, "User-Agent": USER_AGENT, Accept: "application/json" },
      signal: AbortSignal.timeout(10_000),
      cache: "no-store",
    });
  } catch {
    throw new Error("Supabase unreachable or SUPABASE_URL is invalid");
  }
  if (!res.ok) throw new Error(`Supabase HTTP ${res.status}`); // never echo the URL or key
  return (await res.json()) as T;
}

type Row = { ts: string; temperature?: number | null; bmp_temp?: number | null; humidity?: number | null; pressure?: number | null; pm2_5?: number | null; battery?: number | null };

export async function fetchStationLatest(): Promise<Station | null> {
  const m = stationMeta();
  const rows = await rest<Row[]>(`station_latest_public?origin=eq.${m.origin}&select=ts,temperature,bmp_temp,humidity,pressure,pm2_5,battery&limit=1`);
  const r = rows[0];
  if (!r) return null;
  const pressure = clean(r.pressure, 300, 1200);
  const temp = clean(r.bmp_temp) ?? clean(r.temperature);
  return {
    id: String(m.origin), name: m.name, lat: m.lat, lon: m.lon, observedAt: new Date(r.ts).toISOString(),
    pm25: clean(r.pm2_5, -1, 1000) ?? undefined,
    temperature: clean(r.temperature) ?? undefined,
    humidity: clean(r.humidity, -1, 100) ?? undefined,
    pressure: pressure ?? undefined,
    pressureMsl: pressure !== null && m.altM !== null && temp !== null ? Math.round(toMsl(pressure, temp, m.altM) * 10) / 10 : undefined,
    battery: clean(r.battery, -1, 100) ?? undefined,
    locationConfirmed: m.confirmed,
    isTest: m.test || undefined,
  };
}

export async function fetchStationSeries(hours: number): Promise<StationPoint[]> {
  const m = stationMeta();
  const since = new Date(Date.now() - hours * 3_600_000).toISOString();
  const rows = await rest<Row[]>(`station_series_public?origin=eq.${m.origin}&ts=gte.${encodeURIComponent(since)}&select=ts,temperature,humidity,pressure,pm2_5&order=ts.asc&limit=2000`);
  return rows.map((r) => ({
    t: new Date(r.ts).toISOString(),
    pm25: clean(r.pm2_5, -1, 1000), humidity: clean(r.humidity, -1, 100), temperature: clean(r.temperature), pressure: clean(r.pressure, 300, 1200),
  }));
}
