import { respond, errMessage } from "@/lib/apiHelpers";
import { applyStation } from "@/lib/stationOverlay";
import { fetchZoneConditions } from "@/lib/sources/zoneConditions";
import type { SourceInfo, ZoneCondition } from "@/lib/types";
import { ZONES } from "@/lib/zones";

const source: SourceInfo = { name: "Open-Meteo (แบบจำลองสภาพอากาศ + CAMS)", url: "https://open-meteo.com", kind: "model" };

export async function GET() {
  try {
    return respond<ZoneCondition[]>(source, { status: "ok", data: await applyStation(await fetchZoneConditions(ZONES), ZONES) }, 300);
  } catch (e) {
    return respond<ZoneCondition[]>(source, { status: "error", message: errMessage(e) });
  }
}
