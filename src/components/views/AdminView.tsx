"use client";
import { ExternalLink, LogOut, ShieldCheck } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { EmptyState, ErrorState, LoadingState } from "@/components/states/states";
import { formatNumber, formatThaiDateTime } from "@/lib/format";

type Kind = "burn" | "report";
type Row = {
  id: string; created_at: string; status: string; admin_note: string | null; reviewed_by: string | null; reviewed_at: string | null;
  photo_path: string | null; lat: number | null; lon: number | null;
  // burn_records
  zone_name?: string; rai?: number; material?: string; marked_at?: string | null; done_at?: string; note?: string;
  verdict_at_done?: string | null; sample?: boolean;
  pm?: { baseline: number | null; peak: number | null; last: number | null; stationName: string; stationKm: number | null; confirmed: boolean } | null;
  // fire_reports
  description?: string;
};
type Auth = { state: "loading" } | { state: "out" } | { state: "in"; email: string } | { state: "denied"; email: string } | { state: "off" };

const LABEL: Record<string, string> = { new: "ใหม่", followup: "ต้องติดตาม", checked: "ตรวจแล้ว", spam: "สแปม", closed: "ปิดเรื่อง" };
const CHOICES: Record<Kind, string[]> = { burn: ["new", "followup", "checked"], report: ["new", "followup", "checked", "spam"] };
const TABS: { kind: Kind; label: string }[] = [{ kind: "burn", label: "บันทึกการเผา" }, { kind: "report", label: "รายงานเหตุไฟ" }];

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
      <div className="page-head">
        <h1>ผู้ดูแลระบบ</h1>
        <p>ดูบันทึกการเผาที่เกษตรกรส่งเข้ามา และรายงานเหตุไฟ ติดสถานะและเขียนโน้ตภายในได้ ข้อมูลเป็นคำบอกเล่าของผู้ส่ง ไม่มีการยืนยันตัวตน และสถานะ «ตรวจแล้ว» หมายถึงแอดมินดูรายการแล้วเท่านั้น ไม่ใช่การอนุมัติ</p>
      </div>
      {auth.state === "loading" && <LoadingState label="กำลังตรวจสอบการเข้าสู่ระบบ…" />}
      {auth.state === "off" && <ErrorState title="ระบบยังไม่ได้ตั้งค่า">ยังไม่ได้ตั้งค่าการเชื่อมต่อฐานข้อมูลบนเซิร์ฟเวอร์</ErrorState>}
      {auth.state === "out" && <LoginForm onDone={refreshSession} />}
      {auth.state === "denied" && (
        <>
          <ErrorState title="บัญชีนี้ไม่มีสิทธิ์แอดมิน">{auth.email} เข้าสู่ระบบได้ แต่ยังไม่อยู่ในรายชื่อแอดมิน ให้ผู้ดูแลฐานข้อมูลเพิ่มอีเมลนี้ในตาราง admins</ErrorState>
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
      <h2 style={{ marginTop: 0, display: "flex", gap: 8, alignItems: "center" }}><ShieldCheck size={22} strokeWidth={1.75} aria-hidden="true" />เข้าสู่ระบบแอดมิน</h2>
      <div className="field">
        <label htmlFor="adm-email">อีเมล</label>
        <input id="adm-email" type="text" inputMode="email" autoComplete="username" autoCapitalize="none" spellCheck={false} value={email} onChange={(e) => setEmail(e.target.value)} />
      </div>
      <div className="field">
        <label htmlFor="adm-pass">รหัสผ่าน</label>
        <input id="adm-pass" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
      </div>
      {error && <ErrorState title="เข้าสู่ระบบไม่สำเร็จ">{error}</ErrorState>}
      <button type="submit" className="btn primary" disabled={busy}>{busy ? "กำลังเข้าสู่ระบบ…" : "เข้าสู่ระบบ"}</button>
    </form>
  );
}

function Records({ email, onLogout, onExpired }: { email: string; onLogout: () => void; onExpired: () => void }) {
  const [kind, setKind] = useState<Kind>("burn");
  const [data, setData] = useState<Partial<Record<Kind, Row[]>>>({});
  const [errors, setErrors] = useState<Partial<Record<Kind, string>>>({});
  const [truncated, setTruncated] = useState(false);
  const [now, setNow] = useState(0); // time of the last load, so filtering by date stays pure
  const [statusF, setStatusF] = useState("all");
  const [daysF, setDaysF] = useState(30);
  const [q, setQ] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);
  const [reloads, setReloads] = useState(0);

  useEffect(() => {
    let live = true;
    call<{ rows?: Row[]; truncated?: boolean }>(`/api/admin/records?kind=${kind}`).then((r) => {
      if (!live) return;
      if (r.status === 401) return onExpired();
      if (r.ok && r.body.rows) {
        setData((d) => ({ ...d, [kind]: r.body.rows }));
        setErrors((e) => ({ ...e, [kind]: undefined }));
        setTruncated(!!r.body.truncated);
        setNow(Date.now());
      } else {
        setErrors((e) => ({ ...e, [kind]: r.body.message ?? "โหลดข้อมูลไม่สำเร็จ" }));
      }
    });
    return () => { live = false; };
  }, [kind, reloads, onExpired]);
  const loading = data[kind] === undefined && !errors[kind];
  const error = errors[kind] ?? "";

  const rows = useMemo(() => data[kind] ?? [], [data, kind]);
  const counts = useMemo(() => {
    const c: Record<string, number> = { new: 0, followup: 0, checked: 0 };
    for (const r of rows) c[r.status] = (c[r.status] ?? 0) + 1;
    return c;
  }, [rows]);
  const shown = useMemo(() => {
    const since = now - daysF * 86400_000;
    const needle = q.trim().toLowerCase();
    return rows.filter((r) =>
      (statusF === "all" || r.status === statusF) &&
      Date.parse(r.created_at) >= since &&
      (!needle || (kind === "burn" ? r.zone_name : r.description)?.toLowerCase().includes(needle)));
  }, [rows, statusF, daysF, q, kind, now]);

  function patchRow(row: Row) { setData((d) => ({ ...d, [kind]: (d[kind] ?? []).map((x) => (x.id === row.id ? row : x)) })); }

  return (
    <>
      <div className="adm-bar">
        <span className="muted">เข้าสู่ระบบเป็น {email}</span>
        <button type="button" className="btn" onClick={onLogout}><LogOut size={18} strokeWidth={1.75} aria-hidden="true" />ออกจากระบบ</button>
      </div>

      <div className="adm-tabs" role="tablist" aria-label="ประเภทข้อมูล">
        {TABS.map((t) => (
          <button key={t.kind} type="button" role="tab" aria-selected={kind === t.kind} className="adm-tab" onClick={() => { setKind(t.kind); setStatusF("all"); setOpenId(null); }}>
            {t.label}{data[t.kind] ? <span className="muted"> {data[t.kind]!.length}</span> : null}
          </button>
        ))}
      </div>

      <div className="adm-stats">
        {["new", "followup", "checked"].map((s) => (
          <button key={s} type="button" className="adm-stat" aria-pressed={statusF === s} onClick={() => setStatusF(statusF === s ? "all" : s)}>
            <span className="muted">{LABEL[s]}</span><strong>{counts[s] ?? 0}</strong>
          </button>
        ))}
      </div>

      <div className="row adm-filters">
        <div className="field"><label htmlFor="adm-status">สถานะ</label>
          <select id="adm-status" value={statusF} onChange={(e) => setStatusF(e.target.value)}>
            <option value="all">ทุกสถานะ</option>
            {CHOICES[kind].map((s) => <option key={s} value={s}>{LABEL[s]}</option>)}
          </select>
        </div>
        <div className="field"><label htmlFor="adm-days">ช่วงเวลา</label>
          <select id="adm-days" value={daysF} onChange={(e) => setDaysF(Number(e.target.value))}>
            <option value={7}>7 วันล่าสุด</option><option value={30}>30 วันล่าสุด</option><option value={90}>90 วันล่าสุด</option>
          </select>
        </div>
        <div className="field"><label htmlFor="adm-q">{kind === "burn" ? "ค้นหาชื่อแปลง" : "ค้นหาในข้อความ"}</label>
          <input id="adm-q" type="text" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
      </div>

      {loading && <LoadingState />}
      {error && (<><ErrorState>{error}</ErrorState><button type="button" className="btn" style={{ margin: "10px 0" }} onClick={() => { setErrors((e) => ({ ...e, [kind]: undefined })); setReloads((n) => n + 1); }}>ลองใหม่</button></>)}
      {!loading && !error && shown.length === 0 && <EmptyState title="ไม่มีรายการ">{rows.length === 0 ? "ยังไม่มีรายการในช่วง 90 วันที่ผ่านมา" : "ไม่มีรายการที่ตรงกับตัวกรอง"}</EmptyState>}
      {truncated && <p className="muted" role="status">แสดงเฉพาะ 500 รายการล่าสุด</p>}

      <ul className="adm-list">
        {shown.map((r) => (
          <li key={r.id} className="panel glass">
            <button type="button" className="adm-row" aria-expanded={openId === r.id} onClick={() => setOpenId(openId === r.id ? null : r.id)}>
              <span className="adm-title">{kind === "burn" ? r.zone_name : (r.description ?? "").slice(0, 80)}</span>
              <span className="muted adm-sub">
                {kind === "burn" ? `${r.material} · ${formatNumber(r.rai ?? 0, 1)} ไร่ · ` : ""}{formatThaiDateTime(kind === "burn" ? r.done_at : r.created_at)}{r.photo_path ? " · มีรูป" : ""}
              </span>
              <span className={`badge adm-s-${r.status}`}>{LABEL[r.status] ?? r.status}</span>
            </button>
            {openId === r.id && <Detail kind={kind} row={r} onSaved={patchRow} onExpired={onExpired} />}
          </li>
        ))}
      </ul>
    </>
  );
}

function Detail({ kind, row, onSaved, onExpired }: { kind: Kind; row: Row; onSaved: (r: Row) => void; onExpired: () => void }) {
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
    if (r.ok && r.body.row) { onSaved({ ...row, ...r.body.row }); setMsg({ ok: true, text: "บันทึกแล้ว" }); }
    else setMsg({ ok: false, text: r.body.message ?? "บันทึกไม่สำเร็จ" });
  }

  const mapUrl = row.lat !== null && row.lon !== null ? `https://www.openstreetmap.org/?mlat=${row.lat}&mlon=${row.lon}#map=16/${row.lat}/${row.lon}` : null;
  return (
    <div className="adm-detail">
      {row.photo_path && <AdminPhoto kind={kind} path={row.photo_path} />}
      <dl className="done-dl">
        {kind === "burn" ? (
          <>
            <dt>เผาเสร็จเมื่อ</dt><dd>{formatThaiDateTime(row.done_at)}</dd>
            {row.marked_at && <><dt>บันทึกว่าจะเผา</dt><dd>{formatThaiDateTime(row.marked_at)}</dd></>}
            <dt>ขนาด / วัสดุ</dt><dd>{formatNumber(row.rai ?? 0, 1)} ไร่ · {row.material}</dd>
            {row.sample && <><dt>แปลง</dt><dd><span className="badge sample">ข้อมูลตัวอย่าง</span></dd></>}
            {row.verdict_at_done && <><dt>เงื่อนไขตอนบันทึก</dt><dd>{row.verdict_at_done} <span className="muted">(เกณฑ์ตัวอย่าง ไม่ใช่เกณฑ์ทางการ)</span></dd></>}
          </>
        ) : (
          <><dt>ส่งเมื่อ</dt><dd>{formatThaiDateTime(row.created_at)}</dd></>
        )}
        <dt>พิกัด</dt>
        <dd>{row.lat !== null && row.lon !== null ? `${row.lat.toFixed(5)}, ${row.lon.toFixed(5)}` : "ไม่มีพิกัด"}{mapUrl && <> · <a href={mapUrl} target="_blank" rel="noopener noreferrer">เปิดแผนที่ <ExternalLink size={14} aria-hidden="true" style={{ verticalAlign: "-2px" }} /></a></>}</dd>
      </dl>
      {kind === "report" && <p style={{ margin: "8px 0" }}>{row.description}</p>}
      {kind === "burn" && row.note && <p style={{ margin: "8px 0" }}>{row.note}</p>}
      {kind === "burn" && row.pm && (
        <p className="muted" style={{ margin: "6px 0", fontSize: "0.9rem" }}>
          PM2.5 ใกล้สถานี{row.pm.stationName ? ` (${row.pm.stationName}${row.pm.stationKm !== null ? ` ห่าง ${formatNumber(row.pm.stationKm, 1)} กม.` : ""})` : ""}: ก่อนเผา {row.pm.baseline !== null ? formatNumber(row.pm.baseline, 1) : "ไม่มีข้อมูล"} · สูงสุด {row.pm.peak !== null ? formatNumber(row.pm.peak, 1) : "ไม่มีข้อมูล"} · ล่าสุด {row.pm.last !== null ? formatNumber(row.pm.last, 1) : "ไม่มีข้อมูล"} µg/m³ ไม่ยืนยันว่าเกิดจากการเผานี้
        </p>
      )}

      <div className="field" style={{ marginTop: 10 }}>
        <label htmlFor={`note-${row.id}`}>โน้ตภายใน (เกษตรกรมองไม่เห็น)</label>
        <textarea id={`note-${row.id}`} value={note} maxLength={500} onChange={(e) => { setNote(e.target.value); setMsg(null); }} />
        <span className="hint">{note.length}/500</span>
      </div>
      <div className="adm-actions">
        <div className="adm-choices" role="group" aria-label="สถานะ">
          {CHOICES[kind].map((s) => (
            <button key={s} type="button" className="adm-choice" aria-pressed={status === s} onClick={() => { setStatus(s); setMsg(null); }}>{LABEL[s]}</button>
          ))}
        </div>
        <button type="button" className="btn primary" disabled={busy || !dirty} onClick={save}>{busy ? "กำลังบันทึก…" : "บันทึก"}</button>
      </div>
      {msg && <p role={msg.ok ? "status" : "alert"} style={{ margin: "6px 0", color: msg.ok ? undefined : "var(--danger)" }}>{msg.text}</p>}
      {row.reviewed_by && <p className="muted" style={{ margin: "6px 0", fontSize: "0.85rem" }}>แก้ล่าสุดโดย {row.reviewed_by} เมื่อ {formatThaiDateTime(row.reviewed_at ?? undefined)}</p>}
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
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={url} alt="รูปถ่ายที่แนบมากับรายการนี้" className="done-photo" />;
}
