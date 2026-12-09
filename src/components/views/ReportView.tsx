"use client";
import { CheckCircle2, LocateFixed, Phone, ShieldAlert } from "lucide-react";
import { useState } from "react";
import { ErrorState } from "@/components/states/states";
import PhotoPicker from "@/components/PhotoPicker";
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
  const [photoBusy, setPhotoBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);
  const [manualOpen, setManualOpen] = useState(false);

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
    setPhotoBusy(true);
    try { setPhoto(await resizeImage(f, 1000, 0.7)); } catch { setError("อ่านรูปไม่ได้ ลองเลือกรูปอื่น"); }
    setPhotoBusy(false);
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    const la = Number(latVal), lo = Number(lonVal);
    if (!latVal || !lonVal || !Number.isFinite(la) || !Number.isFinite(lo)) { setManualOpen(true); return setError("ยังไม่มีตำแหน่ง กด «ใช้ตำแหน่งของฉัน» หรือ «กรอกพิกัดเอง»"); }
    if (la < PAI_BBOX.south || la > PAI_BBOX.north || lo < PAI_BBOX.west || lo > PAI_BBOX.east) { setManualOpen(true); return setError("ตำแหน่งต้องอยู่ในอำเภอปาย"); }
    if (description.trim().length < 5) return setError("เขียนสั้น ๆ ว่าเห็นอะไร (อย่างน้อย 5 ตัวอักษร)");
    setBusy(true);
    try {
      const res = await fetch("/api/reports", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ lat: la, lon: lo, description: description.trim(), photo, website }),
      });
      const r = (await res.json().catch(() => null)) as { status?: string; message?: string } | null;
      if (res.ok && r?.status === "ok") setDone(true);
      else setError(r?.message ?? "ส่งไม่สำเร็จ ลองใหม่อีกครั้ง");
    } catch {
      setError("เชื่อมต่อไม่ได้ ตรวจสอบอินเทอร์เน็ตแล้วลองใหม่");
    }
    setBusy(false);
  }

  if (done) {
    return (
      <div className="narrow-page">
        <div className="page-head"><h1>แจ้งเหตุไฟ</h1></div>
        <div className="state info" role="status">
          <CheckCircle2 size={22} strokeWidth={1.75} aria-hidden="true" />
          <div>
            <strong>ส่งแจ้งเหตุแล้ว</strong>
            <p>เก็บไว้ให้ผู้ดูแลเปิดดูภายหลัง ไม่มีคนเฝ้าตลอดเวลา และไม่มีการตอบกลับ ถ้าไฟลุกลามหรือมีคนเจ็บ <a href="tel:199">โทร 199</a> ทันที</p>
          </div>
        </div>
        <button type="button" className="big-btn" onClick={() => { setDone(false); setDescription(""); setPhoto(undefined); setLat(""); setLon(""); }}>แจ้งอีกเหตุการณ์</button>
      </div>
    );
  }

  return (
    <div className="narrow-page">
      <div className="page-head">
        <h1>แจ้งเหตุไฟ</h1>
        <p>แจ้งไฟหรือควันที่พบในอำเภอปาย</p>
      </div>
      <div className="state warn urgent" role="note">
        <ShieldAlert size={24} strokeWidth={1.75} aria-hidden="true" />
        <div>
          <strong>ไฟลุกลามหรือมีคนเจ็บ โทรก่อน</strong>
          <div className="call-row">
            <a href="tel:199" className="btn primary call-btn"><Phone size={18} strokeWidth={1.75} aria-hidden="true" />โทร 199 ดับเพลิง</a>
            <a href="tel:191" className="btn call-btn"><Phone size={18} strokeWidth={1.75} aria-hidden="true" />โทร 191 ตำรวจ</a>
          </div>
          <p>แจ้งในหน้านี้ = เก็บไว้ให้ผู้ดูแลเปิดดูภายหลัง ไม่มีคนเฝ้าตลอดเวลา และไม่มีการตอบกลับ</p>
        </div>
      </div>

      <form onSubmit={submit} className="panel glass" noValidate>
        <fieldset>
          <legend>ตำแหน่งที่พบเหตุ</legend>
          <button type="button" className="big-btn" onClick={useMyLocation} disabled={geo.status === "asking"}>
            <LocateFixed size={22} strokeWidth={1.75} aria-hidden="true" />{geo.status === "asking" ? "กำลังหาตำแหน่ง…" : "ใช้ตำแหน่งของฉัน"}
          </button>
          {geo.status !== "idle" && geo.status !== "ok" && <p className="hint" role="status">{GEO_MESSAGE[geo.status]}</p>}
          {geo.status === "ok" && geo.pos && <p className="hint" role="status">ได้ตำแหน่งแล้ว (คลาดได้ประมาณ {Math.round(geo.pos.accuracy)} ม.) ถ้าไฟอยู่ไกลจากคุณ กด «กรอกพิกัดเอง»</p>}
          <details className="more" open={manualOpen || (geo.status !== "idle" && geo.status !== "ok" && geo.status !== "asking")} onToggle={(e) => setManualOpen(e.currentTarget.open)}>
            <summary>กรอกพิกัดเอง</summary>
            <div className="row">
              <div className="field">
                <label htmlFor="rep-lat">ละติจูด</label>
                <input id="rep-lat" type="text" inputMode="decimal" value={latVal} onChange={(e) => setLat(e.target.value)} placeholder="เช่น 19.35800" />
              </div>
              <div className="field">
                <label htmlFor="rep-lon">ลองจิจูด</label>
                <input id="rep-lon" type="text" inputMode="decimal" value={lonVal} onChange={(e) => setLon(e.target.value)} placeholder="เช่น 98.44000" />
              </div>
            </div>
          </details>
        </fieldset>

        <div className="field">
          <label htmlFor="rep-desc">เห็นอะไร</label>
          <textarea id="rep-desc" aria-describedby="rep-desc-count" value={description} onChange={(e) => setDescription(e.target.value)} maxLength={500} placeholder="เช่น ไฟลามในแปลงข้าวโพดข้างถนน ควันหนา ใกล้บ้านเรือน" />
          <span className="hint" id="rep-desc-count">{description.length}/500 ตัวอักษร</span>
        </div>

        <PhotoPicker id="rep-photo" photo={photo} busy={photoBusy} onFile={onFile} />
        <p className="fine">รูปถูกย่อก่อนส่ง และไม่ส่งตำแหน่ง GPS ที่ฝังในไฟล์รูป</p>

        {/* honeypot: hidden from people and assistive tech */}
        <div aria-hidden="true" style={{ position: "absolute", left: "-9999px" }}>
          {/* neutral name/label so browser autofill (which keys on "website", "url", "email"…) never fills it for real users */}
          <label>ห้ามกรอก<input type="text" name="hp-trap-7" tabIndex={-1} autoComplete="off" data-lpignore="true" data-1p-ignore="true" value={website} onChange={(e) => setWebsite(e.target.value)} /></label>
        </div>

        {error && <ErrorState title="ส่งไม่สำเร็จ">{error}</ErrorState>}
        <p className="fine">ข้อมูลที่ส่ง: ตำแหน่ง ข้อความ และรูป (ไม่เก็บชื่อหรือเบอร์โทร)</p>
        <button type="submit" className="big-btn primary" disabled={busy || photoBusy}>{busy ? "กำลังส่ง…" : "ส่งแจ้งเหตุ"}</button>
      </form>
    </div>
  );
}
