"use client";
import { Camera } from "lucide-react";

/** Big Thai photo button in place of the browser's English "Choose File". The real input stays for keyboard and screen readers. */
export default function PhotoPicker({ id, photo, busy, onFile }: { id: string; photo?: string; busy?: boolean; onFile: (f: File | undefined) => void }) {
  return (
    <div className="field photo-field">
      <span className="field-label" id={`${id}-label`}>รูปถ่าย (ไม่บังคับ)</span>
      <input id={id} type="file" accept="image/*" className="sr-only" aria-labelledby={`${id}-label ${id}-btn`} onChange={(e) => { onFile(e.target.files?.[0]); e.target.value = ""; }} />
      <label htmlFor={id} id={`${id}-btn`} className="big-btn photo-btn">
        <Camera size={22} strokeWidth={1.75} aria-hidden="true" />{busy ? "กำลังเตรียมรูป…" : photo ? "เปลี่ยนรูป" : "ถ่ายรูป / เลือกรูป"}
      </label>
      {photo ? (
        <div className="photo-picked">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={photo} alt="รูปที่แนบ" />
          <span>แนบรูปแล้ว</span>
          <button type="button" className="btn" onClick={() => onFile(undefined)}>เอารูปออก</button>
        </div>
      ) : (
        <span className="hint">ยังไม่ได้เลือกรูป</span>
      )}
    </div>
  );
}
