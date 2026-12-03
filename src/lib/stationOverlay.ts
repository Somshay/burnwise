import "server-only";
import { STATION_RADIUS_KM, STATION_STALE_MIN } from "./criteria";
import { fetchStationLatest, supabaseConfigured } from "./sources/stationSupabase";
import type { Station, ZoneCondition } from "./types";
import { haversineKm, type BurnZone } from "./zones";

let cache: { at: number; st: Station | null } | null = null;

async function latest(): Promise<Station | null> {
  if (cache && Date.now() - cache.at < 60_000) return cache.st;
  const st = await fetchStationLatest();
  cache = { at: Date.now(), st };
  return st;
}

/**
 * Replaces model humidity / PM2.5 / sea-level pressure with the station's measured values for plots within
 * STATION_RADIUS_KM, but ONLY when the station reading is fresh and its coordinates are confirmed.
 * Wind always stays from the model (the station has no wind sensor). Any failure falls back to the model.
 */
export async function applyStation(conds: ZoneCondition[], zones: BurnZone[]): Promise<ZoneCondition[]> {
  if (!supabaseConfigured()) return conds;
  try {
    const st = await latest();
    if (!st || !st.locationConfirmed || st.isTest) return conds; // test/simulated data never judges plots
    if (Date.now() - new Date(st.observedAt).getTime() > STATION_STALE_MIN * 60_000) return conds;
    const byId = new Map(zones.map((z) => [z.id, z]));
    return conds.map((c) => {
      const z = byId.get(c.id);
      if (!z) return c;
      const km = haversineKm(z, st);
      if (km > STATION_RADIUS_KM) return c;
      const sources: NonNullable<ZoneCondition["sources"]> = {};
      const out: ZoneCondition = { ...c, stationKm: Math.round(km * 10) / 10, sources };
      if (st.humidity !== undefined) { out.humidity = st.humidity; sources.humidity = "station"; }
      if (st.pm25 !== undefined) { out.pm25 = st.pm25; sources.pm25 = "station"; }
      if (st.pressureMsl !== undefined) { out.pressureMsl = st.pressureMsl; sources.pressureMsl = "station"; }
      return out;
    });
  } catch {
    return conds;
  }
}
