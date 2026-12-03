import { NextResponse } from "next/server";
import { PAI_BBOX } from "@/lib/config";
import { supabaseConfigured } from "@/lib/sources/stationSupabase";

/**
 * Anonymous fire report -> Supabase (table fire_reports + private bucket fire-reports).
 * Uses the PUBLIC anon key: it can only INSERT (see supabase/fire_reports.sql). No read-back, no service_role key.
 */
const MAX_PHOTO_BYTES = 1_200_000;
const RATE = { max: 5, windowMs: 10 * 60_000 };
const hits = new Map<string, number[]>(); // best-effort per server instance, not a hard guarantee

function rateLimited(ip: string): boolean {
  const now = Date.now();
  const recent = (hits.get(ip) ?? []).filter((t) => now - t < RATE.windowMs);
  if (recent.length >= RATE.max) { hits.set(ip, recent); return true; }
  recent.push(now);
  hits.set(ip, recent);
  if (hits.size > 5000) hits.clear();
  return false;
}

const json = (status: "ok" | "error" | "not_configured", message: string, code: number) =>
  NextResponse.json({ status, message }, { status: code, headers: { "Cache-Control": "no-store" } });

export async function POST(request: Request) {
  if (!supabaseConfigured()) return json("not_configured", "ระบบรับรายงานยังไม่ได้ตั้งค่า", 503);

  const ip = (request.headers.get("x-forwarded-for") ?? "unknown").split(",")[0].trim();
  if (rateLimited(ip)) return json("error", "ส่งรายงานบ่อยเกินไป รอสักครู่แล้วลองใหม่", 429);

  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return json("error", "ข้อมูลไม่ถูกต้อง", 400); }

  if (typeof body.website === "string" && body.website !== "") return json("ok", "ได้รับรายงานแล้ว", 200); // honeypot: pretend success

  const lat = Number(body.lat), lon = Number(body.lon);
  const description = typeof body.description === "string" ? body.description.trim() : "";
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || lat < PAI_BBOX.south || lat > PAI_BBOX.north || lon < PAI_BBOX.west || lon > PAI_BBOX.east) {
    return json("error", "ตำแหน่งต้องอยู่ในอำเภอปาย", 400);
  }
  if (description.length < 5 || description.length > 500) return json("error", "กรุณาอธิบายเหตุการณ์ 5–500 ตัวอักษร", 400);

  const base = process.env.SUPABASE_URL!.replace(/\/$/, "");
  const key = process.env.SUPABASE_ANON_KEY!;
  const auth = { apikey: key, Authorization: `Bearer ${key}` };

  let photoPath: string | null = null;
  if (typeof body.photo === "string" && body.photo !== "") {
    const m = /^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/.exec(body.photo);
    if (!m) return json("error", "รูปต้องเป็นไฟล์ JPEG", 400);
    const bytes = Buffer.from(m[1], "base64");
    if (bytes.length > MAX_PHOTO_BYTES || bytes[0] !== 0xff || bytes[1] !== 0xd8) return json("error", "รูปใหญ่เกินไปหรือไม่ใช่ JPEG", 400);
    const path = `${crypto.randomUUID()}.jpg`;
    const up = await fetch(`${base}/storage/v1/object/fire-reports/${path}`, {
      method: "POST",
      headers: { ...auth, "Content-Type": "image/jpeg" },
      body: bytes,
      cache: "no-store",
    }).catch(() => null);
    if (!up || !up.ok) return json("error", "อัปโหลดรูปไม่สำเร็จ ลองส่งใหม่หรือส่งโดยไม่แนบรูป", 502);
    photoPath = path;
  }

  const ins = await fetch(`${base}/rest/v1/fire_reports`, {
    method: "POST",
    headers: { ...auth, "Content-Type": "application/json", Prefer: "return=minimal" },
    body: JSON.stringify({ lat, lon, description, photo_path: photoPath }),
    cache: "no-store",
  }).catch(() => null);
  if (!ins || !ins.ok) return json("error", "บันทึกรายงานไม่สำเร็จ ลองใหม่อีกครั้ง", 502);

  return json("ok", "ได้รับรายงานแล้ว", 200);
}
