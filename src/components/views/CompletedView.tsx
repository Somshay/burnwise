"use client";
import { Check, CloudOff, CloudUpload, Trash2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { TestBadge } from "@/components/DataMeta";
import { EmptyState } from "@/components/states/states";
import { BURN_LOG_KEY, EMPTY_LOG, sendBurnRecord, type BurnLog } from "@/lib/burnLog";
import { formatNumber, whenDay } from "@/lib/format";
import { useNow } from "@/lib/useApi";
import { useLocalStore } from "@/lib/useLocalStore";

export default function CompletedView() {
  const [log, setLog] = useLocalStore<BurnLog>(BURN_LOG_KEY, EMPTY_LOG);
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [sending, setSending] = useState<string | null>(null);
  const [sendErr, setSendErr] = useState<Record<string, string>>({});
  const now = useNow();
  const confirmRef = useRef<HTMLButtonElement>(null);
  const headRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => { if (confirmId) confirmRef.current?.focus(); }, [confirmId]);
  async function retry(id: string) {
    const r = log.records.find((x) => x.id === id);
    if (!r) return;
    setSending(id);
    const res = await sendBurnRecord(r);
    setSendErr((e) => ({ ...e, [id]: res.ok ? "" : res.message ?? "ส่งไม่สำเร็จ" }));
    setSending(null);
  }
  const records = [...log.records].sort((a, b) => b.doneAt.localeCompare(a.doneAt));
  const totalRai = records.reduce((a, r) => a + r.rai, 0);

  return (
    <div className="narrow-page">
      <div className="page-head">
        <h1 ref={headRef} tabIndex={-1}>รายการเผาเสร็จ</h1>
        <p>รายการที่คุณบันทึกว่าเผาเสร็จ เก็บในเครื่องนี้ และส่งสำเนาเข้าระบบให้ผู้ดูแลอ่าน</p>
        <p className="fine">เป็นข้อมูลที่คุณบอกเอง ยังไม่มีการตรวจสอบ และไม่มีเจ้าหน้าที่เฝ้าดูตลอดเวลา</p>
      </div>

      {records.length === 0 ? (
        <EmptyState title="ยังไม่มีรายการเผาเสร็จ">บนแผนที่ แตะแปลง กด «ฉันจะเผาบริเวณนี้» และเมื่อเผาเสร็จกด «เผาเสร็จแล้ว» รายการจะมาอยู่ที่นี่</EmptyState>
      ) : (
        <>
          <p className="muted">ทั้งหมด {records.length} รายการ · รวม {formatNumber(totalRai, 1)} ไร่</p>
          <ul className="done-list">
            {records.map((r) => (
              <li key={r.id} className="panel glass">
                <div className="done-head">
                  <strong>{r.zoneName}</strong>
                  {r.sample && <span className="badge sample">ข้อมูลตัวอย่าง</span>}
                  {r.sentAt
                    ? <span className="badge sent"><Check size={14} strokeWidth={2.2} aria-hidden="true" />ส่งเข้าระบบแล้ว</span>
                    : <span className="badge unsent"><CloudOff size={14} strokeWidth={2} aria-hidden="true" />ยังไม่ได้ส่ง (อยู่ในเครื่องนี้เท่านั้น)</span>}
                </div>
                <p className="muted" style={{ margin: "2px 0 6px" }}>เผาเสร็จ {whenDay(r.doneAt, now)}</p>
                <dl className="done-dl">
                  <dt>ขนาด</dt><dd>{formatNumber(r.rai, 1)} ไร่</dd>
                  <dt>วัสดุ</dt><dd>{r.material}</dd>
                  {r.markedAt && <><dt>บันทึกว่าจะเผา</dt><dd>{whenDay(r.markedAt, now)}</dd></>}
                  <dt>เงื่อนไขตอนบันทึก</dt><dd>{r.verdictAtDone} <span className="muted">(เกณฑ์ตัวอย่าง)</span></dd>
                </dl>
                {r.pm && (
                  <p className="muted" style={{ margin: "6px 0", fontSize: "0.9rem" }}>
                    {r.pm.test && <><TestBadge /> ข้อมูลทดสอบ ไม่ใช่ค่าจริง · </>}ฝุ่น PM2.5 ใกล้สถานี{r.pm.stationName ? ` (${r.pm.stationName} ห่าง ${formatNumber(r.pm.stationKm, 1)} กม.)` : ""}: ก่อนเผา {r.pm.baseline !== null ? formatNumber(r.pm.baseline, 1) : "ไม่มีข้อมูล"} · สูงสุด {r.pm.peak !== null ? formatNumber(r.pm.peak, 1) : "ไม่มีข้อมูล"} · ล่าสุด {r.pm.last !== null ? formatNumber(r.pm.last, 1) : "ไม่มีข้อมูล"} µg/m³{!r.pm.confirmed ? " (ตำแหน่งสถานียังเป็นค่าชั่วคราว)" : ""} ไม่ยืนยันว่าเกิดจากการเผานี้
                  </p>
                )}
                {r.note && <p style={{ margin: "6px 0" }}>{r.note}</p>}
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {r.photo && <img src={r.photo} alt={`รูปถ่ายที่แนบกับ ${r.zoneName}`} className="done-photo" />}
                {sendErr[r.id] && <p role="alert" className="muted" style={{ margin: "4px 0" }}>{sendErr[r.id]}</p>}
                <div className="actions" style={{ marginTop: 8 }}>
                  {!r.sentAt && (
                    <button type="button" className="btn" disabled={sending === r.id} onClick={() => retry(r.id)}>
                      <CloudUpload size={18} strokeWidth={1.75} aria-hidden="true" />{sending === r.id ? "กำลังส่ง…" : "ส่งอีกครั้ง"}
                    </button>
                  )}
                  {confirmId === r.id ? (
                    <>
                      <button ref={confirmRef} type="button" className="btn" style={{ color: "var(--danger)" }} onClick={() => { setLog({ records: log.records.filter((x) => x.id !== r.id) }); setConfirmId(null); headRef.current?.focus(); }}>ลบจากเครื่องนี้</button>
                      <button type="button" className="btn" onClick={() => { setConfirmId(null); headRef.current?.focus(); }}>ไม่ลบ</button>
                      {r.sentAt && <p className="fine" style={{ flexBasis: "100%", margin: 0 }}>สำเนาที่ส่งเข้าระบบแล้วจะยังอยู่</p>}
                    </>
                  ) : (
                    <button type="button" className="btn" onClick={() => setConfirmId(r.id)}><Trash2 size={18} strokeWidth={1.75} aria-hidden="true" />ลบ</button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
