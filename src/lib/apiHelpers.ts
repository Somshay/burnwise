import "server-only";
import { NextResponse } from "next/server";
import { PAI_BBOX, PAI_CENTER } from "./config";
import type { ApiResult, SourceInfo } from "./types";

/**
 * `cacheSeconds` lets the CDN share one upstream call between many visitors (Open-Meteo is a free,
 * rate-limited service). Only successful responses are cached; errors and "not configured" never are.
 */
export function respond<T>(source: SourceInfo, body: Omit<ApiResult<T>, "source" | "fetchedAt">, cacheSeconds = 0) {
  const result: ApiResult<T> = { ...body, source, fetchedAt: new Date().toISOString() };
  const cache = body.status === "ok" && cacheSeconds > 0
    ? `public, max-age=0, s-maxage=${cacheSeconds}, stale-while-revalidate=${cacheSeconds * 2}`
    : "no-store";
  return NextResponse.json(result, { headers: { "Cache-Control": cache } });
}

export function errMessage(e: unknown): string {
  // Adapter errors are short, but low-level fetch errors can echo the full URL (which may hold a key). Never send URLs out.
  const m = e instanceof Error ? e.message : "unknown error";
  return m.replace(/https?:\/\/\S+/gi, "[url]").slice(0, 120);
}


/** Optional ?lat=&lon= query, accepted only inside the Pai bounding box (else the district centre). Rounded for cache friendliness. */
export function pointFromUrl(url: string): { lat: number; lon: number } {
  const sp = new URL(url).searchParams;
  const lat = Number(sp.get("lat")), lon = Number(sp.get("lon"));
  const ok = sp.has("lat") && sp.has("lon") && Number.isFinite(lat) && Number.isFinite(lon)
    && lat >= PAI_BBOX.south && lat <= PAI_BBOX.north && lon >= PAI_BBOX.west && lon <= PAI_BBOX.east;
  return ok ? { lat: Math.round(lat * 1000) / 1000, lon: Math.round(lon * 1000) / 1000 } : { ...PAI_CENTER };
}
