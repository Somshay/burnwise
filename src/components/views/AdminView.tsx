"use client";
import { Camera, ChevronDown, Download, ExternalLink, Eye, EyeOff, LogOut, RefreshCw, ShieldCheck } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { EmptyState, ErrorState, LoadingState } from "@/components/states/states";
import { TIMEZONE } from "@/lib/config";
import { downloadCsv, toCsv } from "@/lib/csv";
import { formatNumber, formatThaiDateTime } from "@/lib/format";

type Kind = "burn" | "report";
type Row = {
  id: string; created_at: string; status: string; admin_note: string | null; reviewed_by: string | null; reviewed_at: string | null;
  photo_path: string | null; lat: number | null; lon: number | null;
  // burn_records
  zone_name?: string; rai?: number; material?: string; marked_at?: string | null; done_at?: string; note?: string;
  verdict_at_done?: string | null; sample?: boolean;
  pm?: { baseline: number | null; peak: number | null; last: number | null; stationName: string; stationKm: number | null; confirmed: boolean; test?: boolean } | null;
  // fire_reports
  description?: string;
  _rank?: number; // sort position fixed when the list was loaded, so a row does not jump after you save it
};
type Auth = { state: "loading" } | { state: "out" } | { state: "in"; email: string } | { state: "denied"; email: string } | { state: "off" };

const LABEL: Record<string, string> = { new: "ใหม่", followup: "ต้องติดตาม", checked: "ตรวจแล้ว", spam: "ก่อกวน/ไม่จริง", closed: "ปิดเรื่อง" };
const CHOICES: Record<Kind, string[]> = { burn: ["new", "followup", "checked"], report: ["new", "followup", "checked", "spam"] };
const RANK: Record<string, number> = { new: 0, followup: 1, checked: 2, closed: 3, spam: 4 };
const TABS: { kind: Kind; label: string }[] = [{ kind: "burn", label: "บันทึกการเผา" }, { kind: "report", label: "แจ้งเหตุไฟ" }];
const KINDS: Kind[] = ["burn", "report"];

async function call<T>(url: string, init?: RequestInit): Promise<{ ok: boolean; status: number; body: T & { message?: string } }> {
  try {
    const res = await fetch(url, init);
    return { ok: res.ok, status: res.status, body: ((await res.json().catch(() => ({}))) as T & { message?: string }) };
  } catch {
    return { ok: false, status: 0, body: { message: "เชื่อมต่อไม่ได้ ตรวจสอบอินเทอร์เน็ตแล้วลองใหม่" } as T & { message?: string } };
  }
}

async function fetchAuth(): Promise<Auth> {
  const r = await call<{ signedIn?: boolean; email?: string; isAdmin?: boolean }>("/api/admin/session");
  if (r.status === 503) return { state: "off" };
  if (!r.body.signedIn) return { state: "out" };
  return { state: r.body.isAdmin ? "in" : "denied", email: r.body.email ?? "" };
}

/** Short Thai date for list rows: "5 ธ.ค. 21:25" (with the year only when it is not the current one). */
function shortDate(iso: string | undefined, nowMs: number): string {
  const d = iso ? new Date(iso) : null;
  if (!d || Number.isNaN(d.getTime())) return "ไม่ทราบเวลา";
  const sameYear = new Date(nowMs).getFullYear() === d.getFullYear();
  return new Intl.DateTimeFormat("th-TH", { timeZone: TIMEZONE, day: "numeric", month: "short", ...(sameYear ? {} : { year: "2-digit" }), hour: "2-digit", minute: "2-digit" }).format(d);
}

/** "2026-12-05 21:28" in Bangkok time, plain Gregorian year, so spreadsheets can sort it. */
function sheetTime(iso: string | null | undefined): string {
  const d = iso ? new Date(iso) : null;
  if (!d || Number.isNaN(d.getTime())) return "";
  return new Intl.DateTimeFormat("sv-SE", { timeZone: TIMEZONE, dateStyle: "short", timeStyle: "short" }).format(d);
}

function exportRows(kind: Kind, rows: Row[]) {
  const stamp = new Intl.DateTimeFormat("sv-SE", { timeZone: TIMEZONE, dateStyle: "short" }).format(new Date()).replace(/-/g, "");
  if (kind === "burn") {
    const header = ["รหัส", "ส่งเข้าระบบ", "เผาเสร็จเมื่อ", "บันทึกว่าจะเผา", "แปลง", "ไร่", "วัสดุ", "ละติจูด", "ลองจิจูด", "หมายเหตุจากเกษตรกร", "เงื่อนไขตอนบันทึก (เกณฑ์ตัวอย่าง)", "แปลงเป็นข้อมูลตัวอย่าง", "สถานีใกล้เคียง", "PM2.5 ก่อนเผา", "PM2.5 สูงสุด", "PM2.5 ล่าสุด", "ค่าฝุ่นจากสถานีทดสอบ", "มีรูป", "สถานะ", "โน้ตภายใน", "แก้ล่าสุดโดย", "แก้ล่าสุดเมื่อ"];
    const body = rows.map((r) => [r.id, sheetTime(r.created_at), sheetTime(r.done_at), sheetTime(r.marked_at), r.zone_name, r.rai, r.material, r.lat, r.lon, r.note, r.verdict_at_done, r.sample ? "ใช่" : "ไม่ใช่", r.pm?.stationName, r.pm?.baseline, r.pm?.peak, r.pm?.last, r.pm ? (r.pm.test ? "ใช่" : "ไม่ใช่") : "", r.photo_path ? "มี" : "ไม่มี", LABEL[r.status] ?? r.status, r.admin_note, r.reviewed_by, sheetTime(r.reviewed_at)]);
    downloadCsv(`burnwise-burn-records-${stamp}.csv`, toCsv(header, body));
  } else {
    const header = ["รหัส", "ส่งเมื่อ", "ละติจูด", "ลองจิจูด", "ข้อความที่แจ้ง", "มีรูป", "สถานะ", "โน้ตภายใน", "แก้ล่าสุดโดย", "แก้ล่าสุดเมื่อ"];
    const body = rows.map((r) => [r.id, sheetTime(r.created_at), r.lat, r.lon, r.description, r.photo_path ? "มี" : "ไม่มี", LABEL[r.status] ?? r.status, r.admin_note, r.reviewed_by, sheetTime(r.reviewed_at)]);
    downloadCsv(`burnwise-fire-reports-${stamp}.csv`, toCsv(header, body));
  }
}

const clockTime = () => new Intl.DateTimeFormat("th-TH", { timeZone: TIMEZONE, hour: "2-digit", minute: "2-digit" }).format(new Date());

export default function AdminView() {
  const [auth, setAuth] = useState<Auth>({ state: "loading" });
  const refreshSession = useCallback(async () => setAuth(await fetchAuth()), []);
  useEffect(() => {
    let live = true;
    fetchAuth().then((a) => { if (live) setAuth(a); });
    return () => { live = false; };
  }, []);

  async function logout() {
    await call("/api/admin/logout", { method: "POST" });
    setAuth({ state: "out" });
  }

  return (
    <>
      <div className="page-head adm-head">
        <h1>ผู้ดูแลระบบ</h1>
        <p className="muted">{auth.state === "in" ? "ผู้ส่งเป็นผู้บอกเอง ยังไม่ยืนยันตัวตน · «ตรวจแล้ว» หมายถึงผู้ดูแลเปิดดูแล้ว ไม่ใช่การอนุมัติ" : "สำหรับเจ้าหน้าที่ที่ดูแลข้อมูลการเผาและการแจ้งเหตุ"}</p>
      </div>
      {auth.state === "loading" && <LoadingState label="กำลังตรวจสอบการเข้าสู่ระบบ…" />}
      {auth.state === "off" && <ErrorState title="ระบบยังไม่ได้ตั้งค่า">ยังไม่ได้ตั้งค่าการเชื่อมต่อฐานข้อมูลบนเซิร์ฟเวอร์</ErrorState>}
      {auth.state === "out" && <LoginForm onDone={refreshSession} />}
      {auth.state === "denied" && (
        <>
          <ErrorState title="บัญชีนี้ไม่มีสิทธิ์ผู้ดูแล">{auth.email} เข้าสู่ระบบได้ แต่ยังไม่อยู่ในรายชื่อผู้ดูแล ให้ผู้ดูแลฐานข้อมูลเพิ่มอีเมลนี้ในตาราง admins</ErrorState>
          <button type="button" className="btn" style={{ marginTop: 12 }} onClick={logout}><LogOut size={18} strokeWidth={1.75} aria-hidden="true" />ออกจากระบบ</button>
        </>
      )}
      {auth.state === "in" && <Records email={auth.email} onLogout={logout} onExpired={() => setAuth({ state: "out" })} />}
    </>
  );
}

function LoginForm({ onDone }: { onDone: () => void }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    if (!email.trim() || !password) return setError("กรุณากรอกอีเมลและรหัสผ่าน");
    setBusy(true);
    const r = await call<{ status?: string }>("/api/admin/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email, password }) });
    setBusy(false);
    if (r.ok) { setPassword(""); onDone(); } else setError(r.body.message ?? "เข้าสู่ระบบไม่สำเร็จ");
  }
  return (
    <form onSubmit={submit} className="panel glass adm-login" noValidate>
      <h2 style={{ margin: 0, display: "flex", gap: 8, alignItems: "center" }}><ShieldCheck size={22} strokeWidth={1.75} aria-hidden="true" />เข้าสู่ระบบผู้ดูแล</h2>
      <div className="field">
        <label htmlFor="adm-email">อีเมล</label>
        <input id="adm-email" type="text" inputMode="email" autoComplete="username" autoCapitalize="none" spellCheck={false} value={email} onChange={(e) => setEmail(e.target.value)} />
      </div>
      <div className="field">
        <label htmlFor="adm-pass">รหัสผ่าน</label>
        <div className="adm-pw">
          <input id="adm-pass" type={showPw ? "text" : "password"} autoComplete="current-password" autoCapitalize="none" spellCheck={false} value={password} onChange={(e) => setPassword(e.target.value)} />
          <button type="button" className="btn adm-small" onClick={() => setShowPw((v) => !v)} aria-pressed={showPw}>{showPw ? <EyeOff size={16} strokeWidth={1.75} aria-hidden="true" /> : <Eye size={16} strokeWidth={1.75} aria-hidden="true" />}{showPw ? "ซ่อน" : "แสดง"}</button>
        </div>
      </div>
      {error && <ErrorState title="เข้าสู่ระบบไม่สำเร็จ">{error}</ErrorState>}
      <button type="submit" className="big-btn primary" disabled={busy}>{busy ? "กำลังเข้าสู่ระบบ…" : "เข้าสู่ระบบ"}</button>
    </form>
  );
}

function Records({ email, onLogout, onExpired }: { email: string; onLogout: () => void; onExpired: () => void }) {
  const [kind, setKind] = useState<Kind>("burn");
  const [data, setData] = useState<Partial<Record<Kind, Row[]>>>({});
  const [errors, setErrors] = useState<Partial<Record<Kind, string>>>({});
  const [truncated, setTruncated] = useState(false);
  const [now, setNow] = useState(0); // time of the last load, so date filtering stays pure
  const [statusF, setStatusF] = useState("all");
  const [daysF, setDaysF] = useState(30);
  const [q, setQ] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);
  const [reloads, setReloads] = useState(0);

  // Load both lists, so the tab labels can show how many NEW items each one has.
  useEffect(() => {
    let live = true;
    for (const k of KINDS) {
      call<{ rows?: Row[]; truncated?: boolean }>(`/api/admin/records?kind=${k}`).then((r) => {
        if (!live) return;
        if (r.status === 401) return onExpired();
        if (r.ok && r.body.rows) {
          setData((d) => ({ ...d, [k]: r.body.rows!.map((x) => ({ ...x, _rank: RANK[x.status] ?? 9 })) }));
          setErrors((e) => ({ ...e, [k]: undefined }));
          if (k === "burn") setTruncated(!!r.body.truncated);
          setNow(Date.now());
        } else {
          setErrors((e) => ({ ...e, [k]: r.body.message ?? "โหลดข้อมูลไม่สำเร็จ" }));
        }
      });
    }
    return () => { live = false; };
  }, [reloads, onExpired]);
  const loading = data[kind] === undefined && !errors[kind];
  const error = errors[kind] ?? "";

  const rows = useMemo(() => data[kind] ?? [], [data, kind]);
  const counts = useMemo(() => {
    const c: Record<string, number> = {};
    for (const r of rows) c[r.status] = (c[r.status] ?? 0) + 1;
    return c;
  }, [rows]);
  const newCount = (k: Kind) => (data[k] ?? []).filter((r) => r.status === "new").length;
  const shown = useMemo(() => {
    const since = now - daysF * 86400_000;
    const needle = q.trim().toLowerCase();
    return rows
      .filter((r) =>
        (statusF === "all" || r.status === statusF) &&
        Date.parse(r.created_at) >= since &&
        (!needle || (kind === "burn" ? r.zone_name : r.description)?.toLowerCase().includes(needle)))
      .sort((a, b) => (a._rank ?? 9) - (b._rank ?? 9) || b.created_at.localeCompare(a.created_at));
  }, [rows, statusF, daysF, q, kind, now]);
  const filtered = statusF !== "all" || q.trim() !== "";

  function patchRow(row: Row) { setData((d) => ({ ...d, [kind]: (d[kind] ?? []).map((x) => (x.id === row.id ? row : x)) })); }

  return (
    <>
      <div className="adm-bar">
        <span className="muted adm-email" title={email}>{email}</span>
        <button type="button" className="btn adm-small" onClick={() => { setData({}); setErrors({}); setReloads((n) => n + 1); }} aria-label="โหลดรายการใหม่"><RefreshCw size={16} strokeWidth={1.75} aria-hidden="true" />โหลดใหม่</button>
        <button type="button" className="btn adm-small" onClick={onLogout}><LogOut size={16} strokeWidth={1.75} aria-hidden="true" />ออกจากระบบ</button>
      </div>

      <div className="adm-tabs" role="tablist" aria-label="ประเภทข้อมูล">
        {TABS.map((t) => (
          <button key={t.kind} type="button" role="tab" aria-selected={kind === t.kind} className="adm-tab" onClick={() => { setKind(t.kind); setStatusF("all"); setQ(""); setOpenId(null); }}>
            {t.label}
            {newCount(t.kind) > 0 && <span className="adm-bubble" aria-label={`ใหม่ ${newCount(t.kind)} รายการ`}>{newCount(t.kind)}</span>}
          </button>
        ))}
      </div>

      <div className="adm-chips" role="group" aria-label="กรองตามสถานะ">
        <button type="button" className="adm-chip" aria-pressed={statusF === "all"} onClick={() => setStatusF("all")}>ทั้งหมด {rows.length}</button>
        {CHOICES[kind].map((s) => (
          <button key={s} type="button" className="adm-chip" aria-pressed={statusF === s} onClick={() => setStatusF(statusF === s ? "all" : s)}>{LABEL[s]} {counts[s] ?? 0}</button>
        ))}
      </div>

      <div className="adm-filters">
        <input type="text" value={q} onChange={(e) => setQ(e.target.value)} placeholder={kind === "burn" ? "ค้นหาชื่อแปลง" : "ค้นหาในข้อความ"} aria-label={kind === "burn" ? "ค้นหาชื่อแปลง" : "ค้นหาในข้อความ"} />
        <select value={daysF} onChange={(e) => setDaysF(Number(e.target.value))} aria-label="ช่วงเวลา">
          <option value={7}>7 วัน</option><option value={30}>30 วัน</option><option value={90}>90 วัน</option>
        </select>
      </div>

      {shown.length > 0 && (
        <div className="adm-exportbar">
          <span className="muted" role="status">{shown.length} รายการ</span>
          <button type="button" className="btn adm-small" onClick={() => exportRows(kind, shown)}>
            <Download size={16} strokeWidth={1.75} aria-hidden="true" />ดาวน์โหลดตาราง (CSV)
          </button>
        </div>
      )}

      {loading && <LoadingState />}
      {error && (
        <>
          <ErrorState>{error}</ErrorState>
          <button type="button" className="btn" style={{ margin: "10px 0" }} onClick={() => { setErrors((e) => ({ ...e, [kind]: undefined })); setReloads((n) => n + 1); }}>ลองใหม่</button>
        </>
      )}
      {!loading && !error && shown.length === 0 && (
        <>
          <EmptyState title="ไม่พบรายการ">{rows.length === 0 ? "ยังไม่มีรายการในช่วง 90 วันที่ผ่านมา" : `ไม่มีรายการที่ตรงกับตัวกรองในช่วง ${daysF} วัน ลองขยายช่วงเวลา หรือล้างตัวกรอง`}</EmptyState>
          {filtered && <button type="button" className="btn" style={{ margin: "10px 0" }} onClick={() => { setStatusF("all"); setQ(""); }}>ล้างตัวกรอง</button>}
        </>
      )}
      {truncated && <p className="muted" role="status">แสดงเฉพาะ 500 รายการล่าสุด</p>}
      {shown.length > 0 && <p className="muted adm-fine" style={{ margin: "0 0 10px" }}>ไฟล์ CSV มีเฉพาะรายการที่กรองอยู่ ไม่รวมรูปถ่าย และมีพิกัดของเกษตรกร เก็บและส่งต่อด้วยความระมัดระวัง</p>}

      <ul className="adm-list">
        {shown.map((r) => {
          const open = openId === r.id;
          const title = kind === "burn" ? (r.zone_name ?? "").replace(/\s*\(ตัวอย่าง\)\s*$/, "") : (r.description ?? "");
          return (
            <li key={r.id} className={`panel glass adm-item adm-st-${r.status}${open ? " open" : ""}`}>
              <button type="button" className="adm-row" aria-expanded={open} onClick={() => setOpenId(open ? null : r.id)}>
                <span className="adm-top">
                  <span className="adm-title">{title}</span>
                  <span className="adm-end">
                    <span className={`badge adm-s-${r.status}`}>{LABEL[r.status] ?? r.status}</span>
                    <ChevronDown size={18} strokeWidth={1.75} aria-hidden="true" className="adm-chev" />
                  </span>
                </span>
                <span className="muted adm-sub">
                  {kind === "burn" && <>{r.material} · {formatNumber(r.rai ?? 0, 1)} ไร่ · </>}
                  {shortDate(kind === "burn" ? r.done_at : r.created_at, now)}
                  {r.photo_path && <Camera size={14} strokeWidth={1.75} aria-label="มีรูป" className="adm-cam" />}
                  {kind === "burn" && r.sample && <span className="badge sample adm-tiny">ตัวอย่าง</span>}
                </span>
              </button>
              {open && <Detail kind={kind} row={r} now={now} onSaved={patchRow} onExpired={onExpired} />}
            </li>
          );
        })}
      </ul>
    </>
  );
}

function Detail({ kind, row, now, onSaved, onExpired }: { kind: Kind; row: Row; now: number; onSaved: (r: Row) => void; onExpired: () => void }) {
  const [status, setStatus] = useState(row.status);
  const [note, setNote] = useState(row.admin_note ?? "");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const dirty = status !== row.status || note.trim() !== (row.admin_note ?? "");

  async function save() {
    setBusy(true);
    setMsg(null);
    const r = await call<{ row?: Pick<Row, "status" | "admin_note" | "reviewed_by" | "reviewed_at"> }>("/api/admin/records", {
      method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ kind, id: row.id, status, note }),
    });
    setBusy(false);
    if (r.status === 401) return onExpired();
    if (r.ok && r.body.row) { onSaved({ ...row, ...r.body.row }); setMsg({ ok: true, text: `บันทึกแล้ว เมื่อ ${clockTime()}` }); }
    else setMsg({ ok: false, text: r.body.message ?? "บันทึกไม่สำเร็จ" });
  }

  const mapUrl = row.lat !== null && row.lon !== null ? `https://www.openstreetmap.org/?mlat=${row.lat}&mlon=${row.lon}#map=16/${row.lat}/${row.lon}` : null;
  return (
    <div className={`adm-detail${row.photo_path ? " has-photo" : ""}`}>
      <div className="adm-facts">
        <dl className="adm-dl">
          {kind === "burn" ? (
            <>
              <dt>เผาเสร็จเมื่อ</dt><dd>{formatThaiDateTime(row.done_at)}</dd>
              {row.marked_at && <><dt>บันทึกว่าจะเผา</dt><dd>{formatThaiDateTime(row.marked_at)}</dd></>}
              <dt>ขนาด / วัสดุ</dt><dd>{formatNumber(row.rai ?? 0, 1)} ไร่ · {row.material}</dd>
              {row.sample && <><dt>แปลง</dt><dd><span className="badge sample">ข้อมูลตัวอย่าง</span></dd></>}
              {row.verdict_at_done && <><dt>เงื่อนไขตอนนั้น</dt><dd>{row.verdict_at_done} <span className="muted">(เกณฑ์ตัวอย่าง ไม่ใช่เกณฑ์ทางการ)</span></dd></>}
            </>
          ) : (
            <><dt>ส่งเมื่อ</dt><dd>{formatThaiDateTime(row.created_at)}</dd></>
          )}
          <dt>พิกัด</dt>
          <dd>{row.lat !== null && row.lon !== null ? `${row.lat.toFixed(5)}, ${row.lon.toFixed(5)}` : "ไม่มีพิกัด"}{mapUrl && <> · <a href={mapUrl} target="_blank" rel="noopener noreferrer">เปิดแผนที่ <ExternalLink size={14} aria-hidden="true" style={{ verticalAlign: "-2px" }} /></a></>}</dd>
        </dl>
        {kind === "report" && <><h3 className="adm-h">ข้อความที่แจ้ง</h3><p className="adm-text">{row.description}</p></>}
        {kind === "burn" && row.note && <><h3 className="adm-h">หมายเหตุจากเกษตรกร</h3><p className="adm-text">{row.note}</p></>}
        {kind === "burn" && row.pm && (
          <>
            <h3 className="adm-h">PM2.5 ใกล้สถานี {row.pm.test && <span className="badge sample">ทดสอบ</span>}</h3>
            {row.pm.test && <p className="test-line">ข้อมูลทดสอบ ไม่ใช่ค่าจริง</p>}
            <p className="adm-text">
              {row.pm.stationName ? `${row.pm.stationName}${row.pm.stationKm !== null ? ` (ห่าง ${formatNumber(row.pm.stationKm, 1)} กม.)` : ""}: ` : ""}ก่อนเผา {row.pm.baseline !== null ? formatNumber(row.pm.baseline, 1) : "ไม่มีข้อมูล"} · สูงสุด {row.pm.peak !== null ? formatNumber(row.pm.peak, 1) : "ไม่มีข้อมูล"} · ล่าสุด {row.pm.last !== null ? formatNumber(row.pm.last, 1) : "ไม่มีข้อมูล"} µg/m³
            </p>
            <p className="muted adm-fine">ไม่ยืนยันว่าเกิดจากการเผานี้</p>
          </>
        )}
      </div>
      {row.photo_path && <div className="adm-photo"><AdminPhoto kind={kind} path={row.photo_path} /></div>}

      <div className="adm-edit">
        <div className="adm-group">
          <span id={`st-${row.id}`} className="adm-label">สถานะ</span>
          <div className="adm-seg" role="group" aria-labelledby={`st-${row.id}`}>
            {CHOICES[kind].map((s) => (
              <button key={s} type="button" className="adm-choice" aria-pressed={status === s} onClick={() => { setStatus(s); setMsg(null); }}>{LABEL[s]}</button>
            ))}
          </div>
        </div>
        <div className="field">
          <label htmlFor={`note-${row.id}`}>โน้ตภายใน (เกษตรกรมองไม่เห็น)</label>
          <textarea id={`note-${row.id}`} value={note} maxLength={500} onChange={(e) => { setNote(e.target.value); setMsg(null); }} />
          {note.length >= 400 && <span className="hint" style={{ textAlign: "right" }}>{note.length}/500</span>}
        </div>
        <div className="adm-savebar">
          <button type="button" className="btn primary adm-save" disabled={busy || !dirty} onClick={save}>{busy ? "กำลังบันทึก…" : "บันทึก"}</button>
          {dirty && !busy && <span className="muted" role="status">ยังไม่ได้บันทึก</span>}
          {msg && <span role={msg.ok ? "status" : "alert"} style={{ color: msg.ok ? "var(--ink)" : "var(--danger)" }}>{msg.ok ? "✓ " : ""}{msg.text}</span>}
        </div>
        {row.reviewed_by && <p className="muted adm-fine">แก้ล่าสุดโดย {row.reviewed_by} เมื่อ {shortDate(row.reviewed_at ?? undefined, now)}</p>}
      </div>
    </div>
  );
}

function AdminPhoto({ kind, path }: { kind: Kind; path: string }) {
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let live = true;
    call<{ url?: string }>(`/api/admin/photo?kind=${kind}&path=${encodeURIComponent(path)}`).then((r) => {
      if (!live) return;
      if (r.ok && r.body.url) setUrl(r.body.url); else setFailed(true);
    });
    return () => { live = false; };
  }, [kind, path]);
  if (failed) return <p className="muted">เปิดรูปไม่สำเร็จ</p>;
  if (!url) return <p className="muted" role="status">กำลังโหลดรูป…</p>;
  return (
    <a href={url} target="_blank" rel="noopener noreferrer" aria-label="เปิดรูปขนาดเต็ม (ลิงก์หมดอายุใน 5 นาที)">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={url} alt="รูปถ่ายที่แนบมากับรายการนี้" className="adm-img" />
    </a>
  );
}
