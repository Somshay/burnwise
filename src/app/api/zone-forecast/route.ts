import { respond, errMessage } from "@/lib/apiHelpers";
import { fetchZoneForecast } from "@/lib/sources/zoneForecast";
import type { SourceInfo, ZoneForecast } from "@/lib/types";
import { ZONES } from "@/lib/zones";

const source: SourceInfo = { name: "Open-Meteo (พยากรณ์จากแบบจำลอง)", url: "https://open-meteo.com", kind: "model" };

export async function GET() {
  try {
    return respond<ZoneForecast[]>(source, { status: "ok", data: await fetchZoneForecast(ZONES) }, 600);
  } catch (e) {
    return respond<ZoneForecast[]>(source, { status: "error", message: errMessage(e) });
  }
}
