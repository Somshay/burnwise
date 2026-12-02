"use client";
import { Activity } from "lucide-react";
import { MONITOR_BASELINE_HOURS, MONITOR_RISE_UG, STATION_RADIUS_KM } from "@/lib/criteria";
import { formatClock, formatNumber } from "@/lib/format";
import type { MonitorSummary } from "@/lib/monitor";
import type { StationSeries } from "@/lib/types";

type Props = {
  state: "loading" | "ok" | "error" | "off";
  data?: StationSeries;
  summary: MonitorSummary | null;
  km: number | null;
  markedAt: string;
};

function Chart({ data, markedMs, baseline }: { data: StationSeries; markedMs: number; baseline: number | null }) {
  const from = markedMs - MONITOR_BASELINE_HOURS * 3_600_000;
  const pts = data.points.filter((p) => p.pm25 !== null && new Date(p.t).getTime() >= from).map((p) => ({ t: new Date(p.t).getTime(), v: p.pm25 as number }));
  if (pts.length < 2) return <p className="muted fine">ยังมีข้อมูลไม่พอสำหรับกราฟ</p>;
  const W = 300, H = 90, t0 = pts[0].t, t1 = Math.max(pts[pts.length - 1].t, markedMs + 1);
  const vmax = Math.max(20, ...pts.map((p) => p.v), baseline ?? 0) * 1.1;
  const x = (t: number) => ((t - t0) / (t1 - t0)) * W;
  const y = (v: number) => H - (v / vmax) * H;
  return (
    <svg viewBox={`0 0 ${W} ${H + 18}`} width="100%" role="img" aria-label="กราฟค่า PM2.5 ใกล้สถานี เส้นประคือค่าก่อนเผา เส้นตั้งคือเวลากดจะเผา">
      {baseline !== null && <line x1="0" x2={W} y1={y(baseline)} y2={y(baseline)} stroke="currentColor" strokeDasharray="4 3" opacity="0.6" />}
      <line x1={x(markedMs)} x2={x(markedMs)} y1="0" y2={H} stroke="#b45309" strokeWidth="2" />
      <polyline fill="none" stroke="currentColor" strokeWidth="2.5" points={pts.map((p) => `${x(p.t).toFixed(1)},${y(p.v).toFixed(1)}`).join(" ")} />
      <text x={Math.min(x(markedMs) + 4, W - 40)} y={H + 14} fontSize="11" fill="currentColor">เริ่มเผา</text>
      <text x="0" y="11" fontSize="11" fill="currentColor">{formatNumber(vmax, 0)} µg/m³</text>
    </svg>
  );
}

export default function BurnMonitor({ state, data, summary, km, markedAt }: Props) {
  if (state === "off") return null;
  const markedMs = new Date(markedAt).getTime();
  let tone = "", text = "";
  if (state === "loading") text = "กำลังโหลดค่าฝุ่นจากสถานี…";
  else if (state === "error" || !data || !summary) text = "อ่านค่าฝุ่นจากสถานีไม่ได้ในขณะนี้";
  else if (summary.stale) text = summary.lastAt ? `ข้อมูลสถานีเก่า (ล่าสุด ${formatClock(summary.lastAt)} น.) ยังบอกการเปลี่ยนแปลงไม่ได้` : "สถานียังไม่มีค่าฝุ่น";
  else if (summary.baseline === null) text = `ยังไม่มีค่าก่อนเริ่มเผาไว้เทียบ ฝุ่นตอนนี้ ${formatNumber(summary.current ?? 0, 1)} µg/m³`;
  else if (summary.risen) { tone = "warn"; text = `ฝุ่นใกล้สถานีสูงขึ้น +${formatNumber(summary.delta ?? 0, 1)} µg/m³ จากก่อนเริ่มเผา (${formatNumber(summary.baseline, 1)} → ${formatNumber(summary.current ?? 0, 1)})`; }
  else text = `ฝุ่นใกล้สถานียังไม่สูงขึ้นชัดเจน (ก่อนเผา ${formatNumber(summary.baseline, 1)} → ตอนนี้ ${formatNumber(summary.current ?? 0, 1)} µg/m³)`;

  return (
    <div className={`monitor ${tone}`} role="status" aria-live="polite">
      <div className="monitor-head"><Activity size={18} strokeWidth={1.75} aria-hidden="true" /> มอนิเตอร์ฝุ่นขณะเผา</div>
      <div className="monitor-text">{text}</div>
      {data && (
        <details className="monitor-more">
          <summary>ดูกราฟและรายละเอียด</summary>
          <Chart data={data} markedMs={markedMs} baseline={summary?.baseline ?? null} />
          <p className="muted fine">
            สถานี: {data.station.name}{km !== null ? ` ห่างแปลงนี้ ${formatNumber(km, 1)} กม.` : ""} ·
            เส้นประคือค่ากลางก่อนกด “จะเผา” {MONITOR_BASELINE_HOURS} ชั่วโมง เตือนเมื่อสูงขึ้นตั้งแต่ {MONITOR_RISE_UG} µg/m³ (ค่าตัวอย่าง)
          </p>
          {!data.station.locationConfirmed && <p className="fine monitor-warn">ตำแหน่งสถานียังเป็นค่าชั่วคราว ระยะทางจึงยังไม่แน่นอน</p>}
          {km !== null && km > STATION_RADIUS_KM && <p className="fine monitor-warn">สถานีอยู่ไกลกว่า {STATION_RADIUS_KM} กม. ค่าอาจไม่สะท้อนแปลงนี้</p>}
          <p className="muted fine">ฝุ่นเปลี่ยนได้จากหลายสาเหตุ (ลม สภาพอากาศ แหล่งอื่น) ไม่ยืนยันว่ามาจากการเผานี้ และเซนเซอร์ฝุ่นราคาประหยัดยังไม่ได้ปรับเทียบกับเครื่องอ้างอิง</p>
        </details>
      )}
    </div>
  );
}
