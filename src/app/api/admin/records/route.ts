import { NextResponse } from "next/server";
import { adminJson, anonHeaders, requireAdmin, sameOrigin, sbBase } from "@/lib/adminAuth";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const TABLES = { burn: "burn_records", report: "fire_reports" } as const;
const STATUSES = {
  burn: ["new", "followup", "checked"],
  report: ["new", "followup", "checked", "spam"],
} as const;
const DAYS = 90, LIMIT = 500;

type Kind = keyof typeof TABLES;
const kindOf = (v: unknown): Kind | null => (v === "burn" || v === "report" ? v : null);

export async function GET(request: Request) {
  const s = await requireAdmin();
  if (s instanceof NextResponse) return s;
  const kind = kindOf(new URL(request.url).searchParams.get("kind"));
  if (!kind) return adminJson({ status: "error", message: "ชนิดข้อมูลไม่ถูกต้อง" }, 400);

  const since = new Date(Date.now() - DAYS * 86400_000).toISOString();
  const res = await fetch(
    `${sbBase()}/rest/v1/${TABLES[kind]}?select=*&created_at=gte.${encodeURIComponent(since)}&order=created_at.desc&limit=${LIMIT}`,
    { headers: anonHeaders(s.token), cache: "no-store" },
  ).catch(() => null);
  if (!res || !res.ok) return adminJson({ status: "error", message: "อ่านข้อมูลไม่สำเร็จ ลองใหม่อีกครั้ง" }, 502);
  const rows = (await res.json().catch(() => null)) as unknown[] | null;
  if (!Array.isArray(rows)) return adminJson({ status: "error", message: "อ่านข้อมูลไม่สำเร็จ ลองใหม่อีกครั้ง" }, 502);
  return adminJson({ status: "ok", rows, days: DAYS, truncated: rows.length >= LIMIT });
}

export async function PATCH(request: Request) {
  if (!sameOrigin(request)) return adminJson({ status: "error", message: "คำขอไม่ถูกต้อง" }, 403);
  const s = await requireAdmin();
  if (s instanceof NextResponse) return s;

  let b: Record<string, unknown>;
  try { b = await request.json(); } catch { return adminJson({ status: "error", message: "ข้อมูลไม่ถูกต้อง" }, 400); }
  const kind = kindOf(b.kind);
  const id = typeof b.id === "string" && UUID.test(b.id) ? b.id : null;
  const status = typeof b.status === "string" && kind && (STATUSES[kind] as readonly string[]).includes(b.status) ? b.status : null;
  const note = b.note === null || b.note === undefined || b.note === "" ? null : typeof b.note === "string" && b.note.length <= 500 ? b.note.trim() || null : undefined;
  if (!kind || !id || !status || note === undefined) return adminJson({ status: "error", message: "ข้อมูลไม่ถูกต้อง" }, 400);

  const res = await fetch(`${sbBase()}/rest/v1/${TABLES[kind]}?id=eq.${id}&select=status,admin_note,reviewed_by,reviewed_at`, {
    method: "PATCH",
    headers: { ...anonHeaders(s.token), "Content-Type": "application/json", Prefer: "return=representation" },
    body: JSON.stringify({ status, admin_note: note }),
    cache: "no-store",
  }).catch(() => null);
  if (!res || !res.ok) return adminJson({ status: "error", message: "บันทึกไม่สำเร็จ ลองใหม่อีกครั้ง" }, 502);
  const rows = (await res.json().catch(() => null)) as Record<string, unknown>[] | null;
  if (!Array.isArray(rows) || rows.length !== 1) return adminJson({ status: "error", message: "ไม่พบรายการนี้" }, 404);
  return adminJson({ status: "ok", row: rows[0] });
}
