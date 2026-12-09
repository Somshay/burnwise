"use client";
import Link from "next/link";
import { ChevronDown, LocateFixed } from "lucide-react";
import { useCallback, useMemo, useRef, useState } from "react";
import { Meta, SampleBadge } from "@/components/DataMeta";
import PaiMapLazy from "@/components/map/PaiMapLazy";
import { GEO_MESSAGE, useGeolocation } from "@/lib/useGeolocation";
import { compassThai, formatNumber, when } from "@/lib/format";
import { isStale, useApi, useNow } from "@/lib/useApi";
import { useEnvData } from "@/lib/useEnvData";
import type { BoundaryData, FarmlandData, ZoneCondition, ZoneForecast } from "@/lib/types";
import ZoneSheet from "@/components/ZoneSheet";
import { BURN_LOG_KEY, EMPTY_LOG, sendBurnRecord, type BurnLog, type BurnRecord } from "@/lib/burnLog";
import { sendMarkEvent, type MarkNotify } from "@/lib/burnMarks";
import { useLocalStore } from "@/lib/useLocalStore";
import { CRITERIA_ARE_SAMPLE } from "@/lib/criteria";
import { evaluate, VERDICT_TEXT, type Verdict } from "@/lib/evaluate";
import { STALE_MS } from "@/lib/config";
import { STATION_STALE_MIN } from "@/lib/criteria";
import { nearestZone, ZONES, ZONES_ARE_SAMPLE } from "@/lib/zones";
import DashboardView from "./DashboardView";

const VERDICT_COLOR: Record<Verdict, string> = { suitable: "#1864ab", unsuitable: "#b42318", unknown: "#6b7280" };
const compassThaiTo = (deg: number) => compassThai(deg + 180);
const VERDICT_GLYPH: Record<Verdict, string> = { suitable: "✓", unsuitable: "✕", unknown: "?" };

export default function HomeView() {
  const env = useEnvData();
  const boundary = useApi<BoundaryData>("/api/boundary");
  const farmland = useApi<FarmlandData>("/api/farmland");
  const geo = useGeolocation();
  const [layers, setLayers] = useState({ zones: true, farmland: true, wind: true, hotspots: true, station: true });
  const conditions = useApi<ZoneCondition[]>("/api/zone-conditions");
  const forecast = useApi<ZoneForecast[]>("/api/zone-forecast");
  const now = useNow();
  const [marks, setMarks] = useLocalStore<Record<string, string>>("burnwise-burn-marks", {});
  const [log, setLog] = useLocalStore<BurnLog>(BURN_LOG_KEY, EMPTY_LOG);
  const [notify, setNotify] = useLocalStore<Record<string, MarkNotify>>("burnwise-mark-line", {});
  const lineCfg = useApi<{ line: boolean }>("/api/burn-marks");
  const lineOn = lineCfg.result?.status === "ok" ? Boolean(lineCfg.result.data?.line) : undefined;
  /** Sends the "will burn" notice; the sheet shows whether it arrived and offers a retry. */
  const [inflight, setInflight] = useState<string[]>([]); // keys being sent by this page right now
  const notifyMark = useCallback(async (zoneId: string, n: Omit<MarkNotify, "state">) => {
    const write = (state: MarkNotify["state"]) => {
      let cur: Record<string, MarkNotify> = {};
      try { cur = JSON.parse(localStorage.getItem("burnwise-mark-line") ?? "{}"); } catch { /* start fresh */ }
      if (cur[zoneId] && cur[zoneId].key !== n.key) return; // the user cancelled or re-marked meanwhile
      setNotify({ ...cur, [zoneId]: { ...n, state } });
    };
    setInflight((k) => [...k, n.key]);
    write("sending");
    write((await sendMarkEvent("mark", zoneId, n.at, n.key, n.verdict)) ? "ok" : "failed");
    setInflight((k) => k.filter((x) => x !== n.key));
  }, [setNotify]);
  const [doneNotice, setDoneNotice] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selSeq, setSelSeq] = useState(0);
  const locateRef = useRef<HTMLButtonElement>(null);
  const select = useCallback((id: string | null) => { setSelectedId(id); setSelSeq((n) => n + 1); }, []);
  const closeSheet = useCallback(() => { setSelectedId(null); locateRef.current?.focus(); }, []);
  const evals = useMemo(() => {
    const byId = new Map((conditions.result?.data ?? []).map((c) => [c.id, c]));
    return new Map(ZONES.map((z) => {
      const c = byId.get(z.id);
      return [z.id, { cond: c, ev: evaluate(z, c, isStale(c?.time, now, STALE_MS.weather)) }] as const;
    }));
  }, [conditions.result, now]);
  const pins = useMemo(() => ZONES.map((z) => {
    const v: Verdict = evals.get(z.id)?.ev.verdict ?? "unknown";
    return { id: z.id, name: z.name, lat: z.lat, lon: z.lon, color: VERDICT_COLOR[v], glyph: VERDICT_GLYPH[v], marked: Boolean(marks[z.id]), verdict: v, selected: z.id === selectedId };
  }), [evals, marks, selectedId]);
  const counts = useMemo(() => {
    const c: Record<Verdict, number> = { suitable: 0, unsuitable: 0, unknown: 0 };
    evals.forEach((e) => { c[e.ev.verdict]++; });
    return c;
  }, [evals]);
  const stationPins = useMemo(() => (env.stations.result?.data?.stations ?? []).map((st) => ({
    id: st.id, name: st.name, lat: st.lat, lon: st.lon,
    test: st.isTest,
    label: (isStale(st.observedAt, now, STATION_STALE_MIN * 60_000)
      ? [st.isTest ? "ทดสอบ · ข้อมูลทดสอบ ไม่ใช่ค่าจริง" : null, `ยังไม่ส่งข้อมูลใหม่ · ส่งล่าสุด ${when(st.observedAt, now)}`]
      : [st.isTest ? "ทดสอบ · ข้อมูลทดสอบ ไม่ใช่ค่าจริง" : "ตรวจวัดจริง", st.pm25 !== undefined ? `PM2.5 ${st.pm25.toFixed(1)} µg/m³` : null, st.humidity !== undefined ? `ความชื้น ${Math.round(st.humidity)}%` : null, `ข้อมูล ${when(st.observedAt, now)}`]
    ).concat(st.locationConfirmed === false ? ["ตำแหน่งสถานียังเป็นค่าชั่วคราว"] : []).filter(Boolean).join(" · "),
  })), [env.stations.result, now]);
  const selected = ZONES.find((z) => z.id === selectedId) ?? null;
  const near = geo.pos ? nearestZone(geo.pos) : null;
  const cur = env.weather.result?.data?.current;
  const fl = farmland.result;
  const toggle = (k: keyof typeof layers) => setLayers((l) => ({ ...l, [k]: !l[k] }));
  const hs = env.hotspots;
  const hsOff = hs.result?.status === "not_configured" || hs.result?.status === "error" || hs.networkError;
  const hsList = hs.result?.status === "ok" ? hs.result.data?.hotspots ?? [] : null;
  const condTimes = (conditions.result?.data ?? []).map((c) => c.time).sort();
  const condTime = condTimes.at(-1);
  const condStale = isStale(condTime, now, STALE_MS.weather);
  const chip = (k: keyof typeof layers, short: string, full: string, disabled = false) => (
    <button type="button" className="chip" aria-pressed={disabled ? false : layers[k]} aria-label={full} disabled={disabled} onClick={() => toggle(k)}>{short}</button>
  );

  return (
    <>
      <section id="map" aria-labelledby="home-title" className="hero">
        <h1 id="home-title" className="sr-only">BurnWise แผนที่แปลงเผา อำเภอปาย</h1>
        <div className="hero-map">
          <PaiMapLazy
            label="แผนที่พื้นที่การเกษตร อำเภอปาย"
            fill
            user={geo.pos}
            boundary={boundary.result?.data?.geojson}
            farmland={fl?.data?.geojson}
            hotspots={hsList ?? undefined}
            showWind={false}
            zones={layers.zones ? pins : undefined}
            stations={stationPins}
            showStations={layers.station}
            onZoneSelect={select}
            selected={selected ? { lat: selected.lat, lon: selected.lon, seq: selSeq } : null}
            fitTo={ZONES}
            showFarmland={layers.farmland}
            showHotspots={layers.hotspots}
          />
          <div className="hero-chips" role="group" aria-label="ชั้นข้อมูลบนแผนที่">
            {chip("zones", "แปลงเผา", "แปลงเผา (ตัวอย่าง)")}
            {stationPins.length > 0 && chip("station", "สถานี", "สถานีวัดในพื้นที่")}
            {chip("farmland", "เกษตร", "พื้นที่เกษตรจาก OpenStreetMap")}
            {chip("wind", "ลม", "ลมตอนนี้")}
            {chip("hotspots", hsOff ? "จุดร้อน (ยังไม่มีข้อมูล)" : "จุดร้อน", hsOff ? "จุดความร้อนจากดาวเทียม ยังไม่มีข้อมูล" : "จุดความร้อนจากดาวเทียม", Boolean(hsOff))}
          </div>
          {layers.wind && cur && !selected && (
            <div className="wind-badge" role="img" aria-label={`ลมพัดไปทางทิศ${compassThaiTo(cur.windDirection)} ${formatNumber(cur.windSpeed, 1)} กิโลเมตรต่อชั่วโมง แบบจำลอง`}>
              <svg width="30" height="30" viewBox="0 0 24 24" aria-hidden="true" style={{ transform: `rotate(${(cur.windDirection + 180) % 360}deg)`, opacity: cur.windSpeed < 2 ? 0.4 : 1 }}>
                <path d="M12 21V4M6 10l6-6 6 6" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
              <span className="wb-val">{formatNumber(cur.windSpeed, 1)}</span>
              <span className="wb-unit">กม./ชม.</span>
            </div>
          )}
          <button ref={locateRef} type="button" className="locate-btn" onClick={geo.locate} disabled={geo.status === "asking"} aria-label="ใช้ตำแหน่งปัจจุบันของฉัน (GPS)">
            <LocateFixed size={24} strokeWidth={1.75} aria-hidden="true" />
          </button>
          {selected && (
            <ZoneSheet
              key={selected.id}
              zone={selected}
              evaluation={evals.get(selected.id)!.ev}
              time={evals.get(selected.id)?.cond?.time}
              markedAt={marks[selected.id]}
              forecast={forecast.result?.data?.find((f) => f.id === selected.id)}
              forecastState={forecast.networkError || forecast.result?.status === "error" ? "error" : forecast.result ? "ok" : "loading"}
              onRetryForecast={forecast.refresh}
              now={now}
              lineOn={lineOn}
              notify={notify[selected.id]?.state === "sending" && !inflight.includes(notify[selected.id].key) ? { ...notify[selected.id], state: "failed" } : notify[selected.id]}
              onRetryNotify={() => { const n = notify[selected.id]; if (n) void notifyMark(selected.id, n); }}
              onToggleMark={() => {
                const id = selected.id;
                const next = { ...marks };
                const nextNotify = { ...notify };
                if (next[id]) {
                  delete next[id];
                  // only tell the admins about a cancel if they were told about the mark
                  if (nextNotify[id]?.state === "ok") void sendMarkEvent("cancel", id, new Date().toISOString(), crypto.randomUUID());
                  delete nextNotify[id];
                  setMarks(next); setNotify(nextNotify);
                } else {
                  const at = new Date().toISOString();
                  next[id] = at;
                  setMarks(next);
                  if (lineOn) void notifyMark(id, { key: crypto.randomUUID(), at, verdict: VERDICT_TEXT[evals.get(id)?.ev.verdict ?? "unknown"] });
                }
              }}
              onComplete={({ doneAt, note, photo, pm }) => {
                const z = selected;
                const record: BurnRecord = { id: `${z.id}-${Date.now()}`, rid: crypto.randomUUID(), zoneId: z.id, zoneName: z.name, rai: z.rai, material: z.material, markedAt: marks[z.id], doneAt, note, photo, verdictAtDone: VERDICT_TEXT[evals.get(z.id)?.ev.verdict ?? "unknown"], sample: ZONES_ARE_SAMPLE, pm };
                if (!setLog({ records: [record, ...log.records] })) return "บันทึกไม่ได้ พื้นที่เก็บข้อมูลในเครื่องเต็มหรือถูกปิดไว้ ลองลบรายการเก่าหรือไม่แนบรูป";
                void sendBurnRecord(record); // best effort; the list shows whether it arrived and offers a retry
                const next = { ...marks }; delete next[z.id]; setMarks(next);
                if (notify[z.id]) { const nn = { ...notify }; delete nn[z.id]; setNotify(nn); }
                setSelectedId(null);
                setDoneNotice(z.name);
                locateRef.current?.focus();
                return null;
              }}
              onClose={closeSheet}
            />
          )}
          {!selected && <div className="hero-info" role="status" aria-live="polite">
            {doneNotice && <p className="notice"><strong>บันทึกแล้ว: {doneNotice} เผาเสร็จ</strong> · <Link href="/completed" className="link-btn">ดูสถานะการส่ง</Link> <button type="button" className="link-btn" onClick={() => setDoneNotice(null)}>ปิด</button></p>}
            {near && (
              <p>แปลงใกล้คุณ: <button type="button" className="link-btn" onClick={() => select(near.zone.id)}>{near.zone.name} ({near.km < 1 ? `${Math.round(near.km * 1000)} ม.` : `${near.km.toFixed(1)} กม.`})</button></p>
            )}
            {geo.status !== "ok" && geo.status !== "idle" && <p role="alert">{GEO_MESSAGE[geo.status]}</p>}
            {layers.zones && !doneNotice && !near && <p className="hint-line"><span className="w-full">แตะแปลงบนแผนที่ เพื่อดูสภาพตรงนั้น</span><span className="w-short">แตะแปลงเพื่อดูสภาพ</span></p>}
            {layers.zones && conditions.result?.status === "ok" && (
              <>
                <p className="counts" aria-label={`แปลงตัวอย่าง เหมาะสม ${counts.suitable} ไม่เหมาะสม ${counts.unsuitable} ตรวจไม่ได้ ${counts.unknown}`}>
                  <span aria-hidden="true"><span className="dot" style={{ background: VERDICT_COLOR.suitable }}>✓</span><span className="w-full">เหมาะสม</span><span className="w-short">เหมาะ</span> {counts.suitable}</span>
                  <span aria-hidden="true"><span className="dot" style={{ background: VERDICT_COLOR.unsuitable }}>✕</span><span className="w-full">ไม่เหมาะสม</span><span className="w-short">ไม่เหมาะ</span> {counts.unsuitable}</span>
                  <span aria-hidden="true"><span className="dot" style={{ background: VERDICT_COLOR.unknown }}>?</span>ตรวจไม่ได้ {counts.unknown}</span>
                </p>
                {(ZONES_ARE_SAMPLE || CRITERIA_ARE_SAMPLE) && <p className="fine-strong perm-line"><span className="w-full">แปลงและเกณฑ์เป็นตัวอย่าง ไม่ใช่การอนุญาตให้เผา</span><span className="w-short">ตัวอย่าง ไม่ใช่การอนุญาตให้เผา</span></p>}
                <Meta kind="model" extra={<SampleBadge />} stale={condStale} time={condTime ? `สภาพ ${when(condTime, now)}` : undefined} />
              </>
            )}
            {layers.zones && conditions.result?.status !== "ok" && (ZONES_ARE_SAMPLE || CRITERIA_ARE_SAMPLE) && <p className="fine-strong">แปลงและเกณฑ์เป็นตัวอย่าง ไม่ใช่การอนุญาตให้เผา</p>}
            {layers.zones && conditions.loading && !conditions.result && <p>กำลังตรวจสภาพแต่ละแปลง…</p>}
            {layers.zones && (conditions.networkError || conditions.result?.status === "error") && <p>โหลดไม่สำเร็จ <button type="button" className="link-btn" onClick={conditions.refresh}>ลองใหม่</button></p>}
            {(farmland.networkError || fl?.status === "error") && <p>โหลดพื้นที่เกษตรไม่สำเร็จ <button type="button" className="link-btn" onClick={farmland.refresh}>ลองใหม่</button></p>}
            {hsOff && <p className="fine-strong hot-line">ยังไม่มีข้อมูลจุดความร้อนจากดาวเทียม ไม่ได้แปลว่าไม่มีไฟ</p>}
            {layers.hotspots && hsList && hsList.length > 0 && <p className="fine-strong">จุดความร้อนจากดาวเทียม {hsList.length} จุดใน 24 ชม.</p>}
            <details className="more map-key">
              <summary>สัญลักษณ์บนแผนที่</summary>
              <ul>
                <li><span className="key-pin sel-demo" style={{ background: VERDICT_COLOR.suitable }}>✓</span>แปลงตัวอย่าง (สีบอกผลตามเกณฑ์ตัวอย่าง)</li>
                <li><span className="key-cluster">5</span>กลุ่มแปลง (วงสีบอกสัดส่วนผล)</li>
                <li><span className="key-pin marked-demo" style={{ background: VERDICT_COLOR.suitable }}>✓</span>ป้าย “เผา” = แปลงที่คุณบันทึกว่าจะเผา</li>
                <li><span className="key-station" />สถานีวัดในพื้นที่ (เส้นประ = ทดสอบ)</li>
                <li><span className="key-hot" />จุดความร้อนจากดาวเทียม{hsOff ? " (ยังไม่มีข้อมูล ไม่ได้แปลว่าไม่มีไฟ)" : ""}</li>
                <li><span className="key-farm" />พื้นที่เกษตร (OpenStreetMap ไม่ใช่ทะเบียนแปลง)</li>
                <li><span className="key-line" />เขตอำเภอปาย</li>
              </ul>
            </details>
          </div>}
        </div>
        <a href="#dashboard" className="scroll-cue">เลื่อนลงดูสภาพอากาศ <ChevronDown size={20} strokeWidth={1.75} aria-hidden="true" /></a>
      </section>

      <div id="dashboard" className="container">
        <DashboardView env={env} />
      </div>

      <footer className="container site-foot">
        <Link href="/admin">สำหรับผู้ดูแลระบบ</Link>
      </footer>
    </>
  );
}
