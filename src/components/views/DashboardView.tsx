"use client";
import { CloudFog, Compass, Droplets, Flame, Gauge, Thermometer, Wind } from "lucide-react";
import MetricCard from "@/components/MetricCard";
import { compassThai, formatNumber } from "@/lib/format";
import { STATION_STALE_MIN } from "@/lib/criteria";
import { isStale, useNow } from "@/lib/useApi";
import type { useEnvData } from "@/lib/useEnvData";

const I = { size: 20, strokeWidth: 1.75, "aria-hidden": true } as const;
const NONE = "ไม่มีข้อมูล";

export default function DashboardView({ env }: { env: ReturnType<typeof useEnvData> }) {
  const { weather, air, hotspots, stations } = env;
  const now = useNow();
  const w = weather.result?.data?.current;
  const pm = air.result?.data?.pm25;
  const hs = hotspots.result;
  const failed = (weather.networkError || weather.result?.status === "error") ? "โหลดข้อมูลสภาพอากาศไม่สำเร็จ" : null;

  return (
    <>
      <h2 style={{ fontSize: "1.4rem" }}>แดชบอร์ด</h2>
      {failed && <p role="alert" className="muted">{failed}</p>}
      {stations.result?.status === "ok" && stations.result.data?.stations.some((st) => st.isTest) && (
        <p role="status" className="state warn" style={{ marginTop: 8 }}>ค่าที่ติดป้าย “สถานี (ทดสอบ)” เป็นข้อมูลจำลองหรือจากสถานีตั้งโต๊ะ ไม่ใช่ค่าจากพื้นที่จริง และไม่ถูกนำไปตัดสินว่าเผาได้หรือไม่</p>
      )}
      <section aria-label="ค่าสภาพอากาศ" className="grid cards compact" style={{ marginTop: 10 }}>
        <MetricCard icon={<Thermometer {...I} />} title="อุณหภูมิ" value={w ? formatNumber(w.temperature, 1) : NONE} unit={w ? "°C" : undefined} />
        <MetricCard icon={<Wind {...I} />} title="ความเร็วลม" value={w ? formatNumber(w.windSpeed, 1) : NONE} unit={w ? "กม./ชม." : undefined} />
        <MetricCard
          icon={<Compass {...I} />}
          title="ทิศทางลม"
          value={w ? <span className="wind-dir"><span aria-hidden="true" className="wind-dir-arrow" style={{ transform: `rotate(${(w.windDirection + 180) % 360}deg)` }}>↑</span><span className="wind-dir-name">{compassThai(w.windDirection)}</span></span> : NONE}
          unit={w ? `${Math.round(w.windDirection)}°` : undefined}
        />
        <MetricCard icon={<Droplets {...I} />} title="ความชื้น" value={w ? formatNumber(w.humidity) : NONE} unit={w ? "%" : undefined} />
        <MetricCard icon={<Gauge {...I} />} title="ความกดอากาศ" value={w ? formatNumber(w.pressure, 1) : NONE} unit={w ? "hPa" : undefined} />
        <MetricCard icon={<CloudFog {...I} />} title="PM2.5" value={typeof pm === "number" ? formatNumber(pm, 1) : NONE} unit={typeof pm === "number" ? "µg/m³" : undefined} />
        <MetricCard icon={<Flame {...I} />} title="จุดความร้อน" value={hs?.status === "ok" && hs.data ? formatNumber(hs.data.hotspots.length) : NONE} unit={hs?.status === "ok" ? "จุด" : undefined} />
        {stations.result?.status === "ok" && stations.result.data?.stations.map((st) => {
          const stale = isStale(st.observedAt, now, STATION_STALE_MIN * 60_000);
          return (
            <MetricCard key={`${st.id}-pm`} icon={<CloudFog {...I} />} title={st.isTest ? "PM2.5 สถานี (ทดสอบ)" : "PM2.5 สถานี"} value={stale ? "ข้อมูลเก่า" : st.pm25 !== undefined ? formatNumber(st.pm25, 1) : NONE} unit={!stale && st.pm25 !== undefined ? "µg/m³" : undefined} />
          );
        })}
        {stations.result?.status === "ok" && stations.result.data?.stations.map((st) => {
          const stale = isStale(st.observedAt, now, STATION_STALE_MIN * 60_000);
          return (
            <MetricCard key={`${st.id}-rh`} icon={<Droplets {...I} />} title={st.isTest ? "ความชื้น สถานี (ทดสอบ)" : "ความชื้น สถานี"} value={stale ? "ข้อมูลเก่า" : st.humidity !== undefined ? formatNumber(st.humidity) : NONE} unit={!stale && st.humidity !== undefined ? "%" : undefined} />
          );
        })}
      </section>
    </>
  );
}
