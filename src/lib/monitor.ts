import { MONITOR_BASELINE_HOURS, MONITOR_RISE_UG, STATION_STALE_MIN } from "./criteria";
import type { StationPoint } from "./types";

export type MonitorSummary = {
  baseline: number | null;
  current: number | null;
  peak: number | null;
  delta: number | null;
  lastAt: string | null;
  stale: boolean;
  risen: boolean;
};

const median = (a: number[]) => {
  const s = [...a].sort((x, y) => x - y);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const r1 = (n: number) => Math.round(n * 10) / 10;

/** PM2.5 now vs the median of the hours before the user said "will burn". Needs at least 3 readings before. */
export function summarize(points: StationPoint[], markedAtMs: number, nowMs: number): MonitorSummary {
  const valid = points.filter((p) => p.pm25 !== null).map((p) => ({ t: new Date(p.t).getTime(), v: p.pm25 as number, iso: p.t }));
  const pre = valid.filter((p) => p.t < markedAtMs && p.t >= markedAtMs - MONITOR_BASELINE_HOURS * 3_600_000);
  const since = valid.filter((p) => p.t >= markedAtMs);
  const last = valid[valid.length - 1];
  const baseline = pre.length >= 3 ? r1(median(pre.map((p) => p.v))) : null;
  const current = last ? r1(last.v) : null;
  const peak = since.length ? r1(Math.max(...since.map((p) => p.v))) : null;
  const delta = baseline !== null && current !== null ? r1(current - baseline) : null;
  const stale = !last || nowMs - last.t > STATION_STALE_MIN * 60_000;
  return { baseline, current, peak, delta, lastAt: last?.iso ?? null, stale, risen: !stale && delta !== null && delta >= MONITOR_RISE_UG };
}
