import { respond, errMessage } from "@/lib/apiHelpers";
import { fetchStations, stationsConfigured } from "@/lib/sources/stations";
import { stationMeta, supabaseConfigured } from "@/lib/sources/stationSupabase";
import type { SourceInfo, StationData } from "@/lib/types";

const source = (): SourceInfo =>
  supabaseConfigured() && stationMeta().test
    ? { name: "สถานีทดสอบ (ข้อมูลจำลอง)", kind: "sample" }
    : { name: "สถานีตรวจวัด (STATION_API_URL)", kind: "observed" };

export async function GET() {
  if (!stationsConfigured()) {
    return respond<StationData>(source(), { status: "not_configured", message: "ยังไม่ได้ตั้งค่า STATION_API_URL" });
  }
  try {
    return respond<StationData>(source(), { status: "ok", data: { stations: await fetchStations() } }, 60);
  } catch (e) {
    return respond<StationData>(source(), { status: "error", message: errMessage(e) });
  }
}
