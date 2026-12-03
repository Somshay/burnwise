import { respond, errMessage } from "@/lib/apiHelpers";
import { fetchStationSeries, stationMeta, supabaseConfigured } from "@/lib/sources/stationSupabase";
import type { SourceInfo, StationSeries } from "@/lib/types";

const source = (): SourceInfo => (stationMeta().test ? { name: "สถานีทดสอบ (ข้อมูลจำลอง)", kind: "sample" } : { name: "สถานีตรวจวัดภาคสนาม (Supabase)", kind: "observed" });

export async function GET(request: Request) {
  if (!supabaseConfigured()) return respond<StationSeries>(source(), { status: "not_configured", message: "ยังไม่ได้ตั้งค่า SUPABASE_URL และ SUPABASE_ANON_KEY" });
  const h = Number(new URL(request.url).searchParams.get("hours"));
  const hours = Number.isFinite(h) ? Math.min(24, Math.max(1, h)) : 6;
  const m = stationMeta();
  try {
    const points = await fetchStationSeries(hours);
    return respond<StationSeries>(source(), { status: "ok", data: { station: { id: String(m.origin), name: m.name, lat: m.lat, lon: m.lon, locationConfirmed: m.confirmed, isTest: m.test || undefined }, points } }, 60);
  } catch (e) {
    return respond<StationSeries>(source(), { status: "error", message: errMessage(e) });
  }
}
