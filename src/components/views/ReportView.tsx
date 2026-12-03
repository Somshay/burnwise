"use client";
import { CheckCircle2, LocateFixed, ShieldAlert } from "lucide-react";
import { useState } from "react";
import { ErrorState } from "@/components/states/states";
import { resizeImage } from "@/lib/burnLog";
import { PAI_BBOX } from "@/lib/config";
import { GEO_MESSAGE, useGeolocation } from "@/lib/useGeolocation";

export default function ReportView() {
  const geo = useGeolocation();
  const [lat, setLat] = useState("");
  const [lon, setLon] = useState("");
  const [description, setDescription] = useState("");
  const [photo, setPhoto] = useState<string | undefined>();
  const [website, setWebsite] = useState(""); // honeypot, real users never fill it
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);

  function useMyLocation() {
    geo.locate();
  }
  // Fill the inputs once GPS answers (derived, no effect needed)
  const gpsLat = geo.pos ? geo.pos.lat.toFixed(5) : "";
  const gpsLon = geo.pos ? geo.pos.lon.toFixed(5) : "";
  const latVal = lat || gpsLat;
  const lonVal = lon || gpsLon;

  async function onFile(f: File | undefined) {
    setError("");
    if (!f) return setPhoto(undefined);
    setBusy(true);
    try { setPhoto(await resizeImage(f, 1000, 0.7)); } catch { setError("อ่านรูปไม่ได้ ลองเลือกรูปอื่น"); }
    setBusy(false);
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    const la = Number(latVal), lo = Number(lonVal);
    if (!latVal || !lonVal || !Number.isFinite(la) || !Number.isFinite(lo)) return setError("กรุณาระบุตำแหน่ง (กดปุ่มใช้ตำแหน่งของฉัน หรือกรอกละติจูด/ลองจิจูด)");
    if (la < PAI_BBOX.south || la > PAI_BBOX.north || lo < PAI_BBOX.west || lo > PAI_BBOX.east) return setError("ตำแหน่งต้องอยู่ในอำเภอปาย");
    if (description.trim().length < 5) return setError("กรุณาอธิบายเหตุการณ์อย่างน้อย 5 ตัวอักษร");
    setBusy(true);
    try {
      const res = await fetch("/api/reports", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ lat: la, lon: lo, description: description.trim(), photo, website }),
      });
      const r = (await res.json().catch(() => null)) as { status?: string; message?: string } | null;
      if (res.ok && r?.status === "ok") setDone(true);
      else setError(r?.message ?? "ส่งรายงานไม่สำเร็จ ลองใหม่อีกครั้ง");
    } catch {
      setError("เชื่อมต่อไม่ได้ ตรวจสอบอินเทอร์เน็ตแล้วลองใหม่");
    }
    setBusy(false);
  }

  if (done) {
    return (
      <>
        <div className="page-head"><h1>รายงานเหตุไฟ</h1></div>
        <div className="state info" role="status">
          <CheckCircle2 size={22} strokeWidth={1.75} aria-hidden="true" />
          <div>
            <strong>ระบบได้รับรายงานของคุณแล้ว</strong>
            <p>รายงานถูกเก็บไว้ในระบบ แต่ยังไม่มีเจ้าหน้าที่เฝ้าดูตลอดเวลา และยังไม่มีการแจ้งกลับ หากเป็นเหตุเร่งด่วนให้โทร 199 (ดับเพลิง) หรือ 191 ทันที</p>
          </div>
        </div>
        <button type="button" className="btn" style={{ marginTop: 14 }} onClick={() => { setDone(false); setDescription(""); setPhoto(undefined); setLat(""); setLon(""); }}>ส่งรายงานอีกรายการ</button>
      </>
    );
  }

  return (
    <>
      <div className="page-head">
        <h1>รายงานเหตุไฟ</h1>
        <p>แจ้งไฟหรือควันที่พบในอำเภอปาย พร้อมตำแหน่งและรูปถ่าย (ถ้ามี)</p>
      </div>
      <div className="state warn" role="note" style={{ marginBottom: 14 }}>
        <ShieldAlert size={22} strokeWidth={1.75} aria-hidden="true" />
        <div>
          <strong>เหตุเร่งด่วนให้โทร 199 หรือ 191 ก่อน</strong>
          <p>ระบบนี้เป็นต้นแบบ รายงานถูกเก็บไว้ให้ตรวจดูภายหลัง ไม่มีเจ้าหน้าที่เฝ้าดูตลอดเวลา และไม่มีการแจ้งกลับ ข้อมูลที่ส่งคือตำแหน่ง ข้อความ และรูป (ไม่เก็บชื่อหรือเบอร์โทร)</p>
        </div>
      </div>

      <form onSubmit={submit} className="panel glass" noValidate>
        <fieldset>
          <legend>ตำแหน่งที่พบเหตุ</legend>
          <div className="field">
            <button type="button" className="btn" onClick={useMyLocation} disabled={geo.status === "asking"}>
              <LocateFixed size={18} strokeWidth={1.75} aria-hidden="true" />ใช้ตำแหน่งของฉัน
            </button>
            {geo.status !== "idle" && geo.status !== "ok" && <p className="hint" role="status">{GEO_MESSAGE[geo.status]}</p>}
            {geo.status === "ok" && geo.pos && <p className="hint" role="status">ได้ตำแหน่งแล้ว (ความแม่นยำประมาณ {Math.round(geo.pos.accuracy)} ม.) ถ้าไฟอยู่ไกลจากจุดที่คุณยืน ให้แก้ค่าด้านล่าง</p>}
          </div>
          <div className="row" style={{ marginTop: 10 }}>
            <div className="field">
              <label htmlFor="rep-lat">ละติจูด</label>
              <input id="rep-lat" type="text" inputMode="decimal" value={latVal} onChange={(e) => setLat(e.target.value)} placeholder="เช่น 19.35800" />
            </div>
            <div className="field">
              <label htmlFor="rep-lon">ลองจิจูด</label>
              <input id="rep-lon" type="text" inputMode="decimal" value={lonVal} onChange={(e) => setLon(e.target.value)} placeholder="เช่น 98.44000" />
            </div>
          </div>
        </fieldset>

        <div className="field">
          <label htmlFor="rep-desc">เกิดอะไรขึ้น</label>
          <textarea id="rep-desc" value={description} onChange={(e) => setDescription(e.target.value)} maxLength={500} placeholder="เช่น ไฟลามในแปลงข้าวโพดข้างถนน ควันหนา ใกล้บ้านเรือน" />
          <span className="hint">{description.length}/500</span>
        </div>

        <div className="field">
          <label htmlFor="rep-photo">รูปถ่าย (ไม่บังคับ)</label>
          <input id="rep-photo" type="file" accept="image/*" onChange={(e) => onFile(e.target.files?.[0])} />
          <span className="hint">รูปจะถูกย่อก่อนส่ง และตำแหน่ง GPS ในไฟล์รูปจะไม่ถูกส่งไปด้วย</span>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {photo && <img src={photo} alt="ตัวอย่างรูปที่แนบ" style={{ maxWidth: 200, borderRadius: 10 }} />}
        </div>

        {/* honeypot: hidden from people and assistive tech */}
        <div aria-hidden="true" style={{ position: "absolute", left: "-9999px" }}>
          {/* neutral name/label so browser autofill (which keys on "website", "url", "email"…) never fills it for real users */}
          <label>ห้ามกรอก<input type="text" name="hp-trap-7" tabIndex={-1} autoComplete="off" data-lpignore="true" data-1p-ignore="true" value={website} onChange={(e) => setWebsite(e.target.value)} /></label>
        </div>

        {error && <ErrorState title="ส่งไม่สำเร็จ">{error}</ErrorState>}
        <button type="submit" className="btn primary" disabled={busy}>{busy ? "กำลังส่ง…" : "ส่งรายงาน"}</button>
      </form>
    </>
  );
}
