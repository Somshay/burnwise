"use client";
import { Check, CircleHelp, Flame, Info, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import DataKindBadge from "./DataKindBadge";
import { Meta, SampleBadge } from "./DataMeta";
import PhotoPicker from "./PhotoPicker";
import BurnMonitor from "./BurnMonitor";
import { summarize } from "@/lib/monitor";
import { useApi } from "@/lib/useApi";
import { haversineKm } from "@/lib/zones";
import type { PmSummary } from "@/lib/burnLog";
import type { StationSeries } from "@/lib/types";
import { resizeImage } from "@/lib/burnLog";
import { BURN_HOURS, CRITERIA_ARE_SAMPLE, CRITERIA_NOTE, FORECAST_DAYS } from "@/lib/criteria";
import { STALE_MS } from "@/lib/config";
import { isStale } from "@/lib/useApi";
import { VERDICT_TEXT, type CheckStatus, type Evaluation, type Verdict } from "@/lib/evaluate";
import { dayWord, formatClock, formatNumber, when, whenDay } from "@/lib/format";
import type { SuitableWindow, ZoneForecast } from "@/lib/types";
import { ZONES_ARE_SAMPLE, type BurnZone } from "@/lib/zones";
import type { MarkNotify } from "@/lib/burnMarks";

type Props = {
  zone: BurnZone;
  evaluation: Evaluation;
  time?: string;
  markedAt?: string;
  forecast?: ZoneForecast;
  forecastState: "loading" | "ok" | "error";
  onRetryForecast?: () => void;
  now: number;
  onToggleMark: () => void;
  /** true = marking notifies the admins on LINE; undefined = not known yet */
  lineOn?: boolean;
  notify?: MarkNotify;
  onRetryNotify?: () => void;
  /** Returns an error message, or null when saved. */
  onComplete: (d: { doneAt: string; note: string; photo?: string; pm?: PmSummary }) => string | null;
  onClose: () => void;
};

const ICON: Record<CheckStatus, React.ReactNode> = {
  pass: <Check size={16} strokeWidth={2} aria-label="ผ่าน" />,
  fail: <X size={16} strokeWidth={2} aria-label="ไม่ผ่าน" />,
  unknown: <CircleHelp size={16} strokeWidth={1.75} aria-label="ไม่มีข้อมูล" />,
  info: <Info size={16} strokeWidth={1.75} aria-label="ข้อมูลประกอบ" />,
};
const BIG: Record<Verdict, string> = { suitable: "✓", unsuitable: "✕", unknown: "?" };

function nowLocal(): string {
  const d = new Date();
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
  return d.toISOString().slice(0, 16);
}

function windowText(w: SuitableWindow, now: number): string {
  if (new Date(w.start).getTime() <= now) return `ตอนนี้ ถึง ${formatClock(w.end)}`;
  return `${dayWord(w.start, now)} ${formatClock(w.start)}–${formatClock(w.end)}`;
}

function waitText(w: SuitableWindow, now: number): string | null {
  const ms = new Date(w.start).getTime() - now;
  if (ms <= 0) return null;
  const h = Math.round(ms / 3_600_000);
  return h < 1 ? "อีกไม่ถึง 1 ชั่วโมง" : h < 24 ? `อีกประมาณ ${h} ชั่วโมง` : null;
}

export default function ZoneSheet({ zone, evaluation: ev, time, markedAt, forecast, forecastState, onRetryForecast, now, onToggleMark, lineOn, notify, onRetryNotify, onComplete, onClose }: Props) {
  const titleRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => { titleRef.current?.focus(); }, [zone.id]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  const series = useApi<StationSeries>(markedAt ? "/api/station-series?hours=24" : null);
  const refreshSeries = series.refresh;
  useEffect(() => {
    if (!markedAt) return;
    const id = setInterval(refreshSeries, 120_000);
    return () => clearInterval(id);
  }, [markedAt, refreshSeries]);
  const stationData = series.result?.status === "ok" ? series.result.data : undefined;
  const summary = useMemo(() => (stationData && markedAt ? summarize(stationData.points, new Date(markedAt).getTime(), now) : null), [stationData, markedAt, now]);
  const km = stationData ? haversineKm(zone, stationData.station) : null;
  const monitorState: "loading" | "ok" | "error" | "off" = !markedAt ? "off" : series.result?.status === "not_configured" ? "off" : series.networkError || series.result?.status === "error" ? "error" : series.result ? "ok" : "loading";
  // "ตอนนี้" only when the verdict above is suitable: a started window must not contradict a not-suitable verdict.
  const upcoming = (forecast?.windows ?? []).filter((w) => new Date(w.end).getTime() > now && (ev.verdict === "suitable" || new Date(w.start).getTime() > now));
  const next = upcoming[0];
  const [completing, setCompleting] = useState(false);
  const [doneAt, setDoneAt] = useState("");
  const [note, setNote] = useState("");
  const [photo, setPhoto] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function onFile(f: File | undefined) {
    setError("");
    if (!f) return setPhoto(undefined);
    setBusy(true);
    try { setPhoto(await resizeImage(f)); } catch { setError("อ่านรูปไม่ได้ ลองเลือกรูปอื่น"); }
    setBusy(false);
  }
  function submit(e: React.FormEvent) {
    e.preventDefault();
    const pm: PmSummary | undefined = stationData && summary ? { baseline: summary.baseline, peak: summary.peak, last: summary.current, stationName: stationData.station.name, stationKm: Math.round((km ?? 0) * 10) / 10, confirmed: stationData.station.locationConfirmed, test: stationData.station.isTest || undefined } : undefined;
    const err = onComplete({ doneAt: new Date(doneAt).toISOString(), note: note.trim(), photo, pm });
    if (err) setError(err);
  }

  const stale = isStale(time, now, STALE_MS.weather);
  const usesStation = ev.checks.some((k) => k.source === "station");
  const reason = ev.verdict === "suitable" ? "อยู่ในเกณฑ์ตัวอย่าง (ไม่ใช่การอนุญาตให้เผา)" : ev.reason;

  return (
    <div className="zone-sheet" role="dialog" aria-labelledby="zone-sheet-title">
      <div className="zone-sheet-head">
        <h2 id="zone-sheet-title" ref={titleRef} tabIndex={-1}>{zone.name}</h2>
        {ZONES_ARE_SAMPLE && <SampleBadge text={<><span className="w-full">ข้อมูลตัวอย่าง</span><span className="w-short">ตัวอย่าง</span></>} />}
        <button type="button" className="icon-btn" onClick={onClose} aria-label="ปิด" style={{ marginLeft: "auto" }}><X size={24} strokeWidth={1.75} aria-hidden="true" /></button>
      </div>

      <div className={`verdict-big ${ev.verdict}`} role="status">
        <span className="verdict-mark" aria-hidden="true">{BIG[ev.verdict]}</span>
        <div>
          <div className="verdict-title">{VERDICT_TEXT[ev.verdict]}</div>
          <div className="verdict-reason">{reason}</div>
          {ev.verdict === "unsuitable" && !markedAt && <div className="verdict-reason"><strong>ทบทวนก่อนตัดสินใจเผา</strong></div>}
        </div>
      </div>
      {time && <Meta kind={usesStation ? "observed" : "model"} extra={<SampleBadge />} stale={stale} time={`ข้อมูล ${when(time, now)}`} className="sheet-meta" />}

      {markedAt && !completing && <BurnMonitor state={monitorState} data={stationData} summary={summary} km={km} markedAt={markedAt} now={now} />}

      {!completing && <div className="next-window">
        <div className="next-label">ช่วงที่น่าจะเหมาะถัดไป</div>
        {forecastState === "loading" && <div className="next-value">กำลังคำนวณ…</div>}
        {forecastState === "error" && <div className="next-value small">โหลดพยากรณ์ไม่สำเร็จ {onRetryForecast && <button type="button" className="link-btn" onClick={onRetryForecast}>ลองใหม่</button>}</div>}
        {forecastState === "ok" && (next ? (
          <>
            <div className="next-value">{windowText(next, now)}</div>
            {waitText(next, now) && <div className="next-wait">{waitText(next, now)}</div>}
          </>
        ) : <div className="next-value small">ไม่พบใน {FORECAST_DAYS} วันข้างหน้า</div>)}
        <Meta kind="model" time="พยากรณ์ อาจเปลี่ยนได้" />
      </div>}

      {!completing && (
        markedAt ? (
          <>
            <p className="marked-line"><Flame size={20} strokeWidth={1.75} aria-hidden="true" /> บันทึกแล้วว่าจะเผาที่นี่ ({formatClock(markedAt)} น.)</p>
            {notify?.state === "ok" ? <p className="fine local-note">แจ้งทีมผู้ดูแล BurnWise ทาง LINE แล้ว (ไม่ใช่เจ้าหน้าที่)</p>
              : notify?.state === "sending" ? <p className="fine local-note">กำลังแจ้งทีมผู้ดูแลทาง LINE…</p>
              : notify?.state === "failed" ? <p className="fine local-note" role="alert">แจ้งทีมผู้ดูแลทาง LINE ไม่สำเร็จ <button type="button" className="link-btn" onClick={onRetryNotify}>ลองอีกครั้ง</button></p>
              : <p className="fine local-note">บันทึกไว้ในเครื่องนี้ ยังไม่ได้แจ้งใคร</p>}
            <button type="button" className="big-btn primary" onClick={() => { setCompleting(true); setDoneAt(nowLocal()); }}><Check size={22} strokeWidth={2} aria-hidden="true" />เผาเสร็จแล้ว</button>
            <button type="button" className="big-btn" onClick={onToggleMark}>ยกเลิก ไม่เผาแล้ว</button>
          </>
        ) : (
          <>
            <button type="button" className={`big-btn${ev.verdict === "suitable" ? " primary" : ""}`} onClick={onToggleMark}><Flame size={22} strokeWidth={1.75} aria-hidden="true" />ฉันจะเผาบริเวณนี้</button>
            <p className="fine local-note">{lineOn ? "จะแจ้งทีมผู้ดูแล BurnWise ทาง LINE (ไม่ใช่เจ้าหน้าที่) และไม่ใช่การอนุญาตให้เผา" : "บันทึกไว้ในเครื่องนี้เท่านั้น ไม่ได้แจ้งใคร และไม่ใช่การอนุญาตให้เผา"}</p>
          </>
        )
      )}

      {completing && (
        <form onSubmit={submit} className="done-form" aria-label="บันทึกว่าเผาเสร็จ">
          <div className="field">
            <label htmlFor="done-at">เผาเสร็จเมื่อ</label>
            <div className="row">
              <input id="done-at" type="datetime-local" required value={doneAt} onChange={(e) => setDoneAt(e.target.value)} />
              <button type="button" className="btn" onClick={() => setDoneAt(nowLocal())}>ตอนนี้</button>
            </div>
            {doneAt && !Number.isNaN(new Date(doneAt).getTime()) && <p className="read-back">= {whenDay(new Date(doneAt).toISOString(), now)}</p>}
          </div>
          <PhotoPicker id="done-photo" photo={photo} busy={busy} onFile={onFile} />
          <div className="field">
            <label htmlFor="done-note">หมายเหตุ (ไม่บังคับ)</label>
            <textarea id="done-note" value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} />
          </div>
          {error && <p role="alert" className="state error" style={{ margin: 0 }}>{error}</p>}
          <button type="submit" className="big-btn primary" disabled={busy}>บันทึกว่าเผาเสร็จ</button>
          <button type="button" className="big-btn" onClick={() => { setCompleting(false); setError(""); }}>ยกเลิก</button>
        </form>
      )}

      <details className="more">
        <summary>ดูค่าที่ใช้ตัดสิน</summary>
        <p className="muted">{formatNumber(zone.rai, 1)} ไร่ · {zone.material}{time ? ` · ข้อมูล ${when(time, now)}` : ""}</p>
        <ul className="checks">
          {ev.checks.map((k) => (
            <li key={k.id} className={`check-row ${k.status}`}>
              <span className="check-ico">{ICON[k.status]}</span>
              <span className="check-main"><b>{k.label}</b> {k.value} {k.source && <DataKindBadge kind={k.source === "station" ? "observed" : "model"} />}<small>เกณฑ์ตัวอย่าง: {k.rule}</small></span>
            </li>
          ))}
        </ul>
        {upcoming.length > 1 && (
          <p className="muted"><b>ช่วงที่น่าจะเหมาะ:</b> {upcoming.slice(0, 3).map((w) => windowText(w, now)).join(" · ")}</p>
        )}
        {CRITERIA_ARE_SAMPLE && <p className="muted fine">นับเฉพาะช่วง {BURN_HOURS.fromHour}:00–{BURN_HOURS.toHour}:00 (ตัวอย่าง)</p>}
        {CRITERIA_ARE_SAMPLE && <p className="muted fine">{CRITERIA_NOTE}{usesStation ? " ค่าที่ติดป้าย «ตรวจวัดจริง» มาจากสถานีในพื้นที่ ค่าอื่นมาจากแบบจำลอง" : " ค่าทั้งหมดมาจากแบบจำลอง ไม่ใช่เครื่องวัดในพื้นที่"}</p>}
        <p className="muted fine">{markedAt ? `บันทึกว่าจะเผาเมื่อ ${when(markedAt, now)} · ` : ""}บันทึกในเครื่องคุณเท่านั้น ยังไม่ได้แจ้งหน่วยงานหรือผู้อื่น และไม่ใช่การขออนุญาต</p>
      </details>
    </div>
  );
}
