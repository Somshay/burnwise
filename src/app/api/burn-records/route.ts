import { after, NextResponse } from "next/server";
import { PAI_BBOX } from "@/lib/config";
import { stationMeta, supabaseConfigured } from "@/lib/sources/stationSupabase";
import { lineConfigured, lineTime, mapLink, pushLine } from "@/lib/sources/line";

/**
 * Copy of a "burn finished" record -> Supabase (table burn_records + private bucket burn-photos).
 * PUBLIC anon key, INSERT only (see supabase/burn_records.sql). The id comes from the user's device,
 * so sending the same record twice is safe: a duplicate id is treated as "already received".
 */
const MAX_PHOTO_BYTES = 1_200_000;
const RATE = { max: 20, windowMs: 10 * 60_000 };
const hits = new Map<string, number[]>(); // best-effort per server instance
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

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

const str = (v: unknown, max: number, min = 0): string | null =>
  typeof v === "string" && v.trim().length >= min && v.length <= max ? v.trim() : null;
const iso = (v: unknown): string | null => {
  if (typeof v !== "string") return null;
  const t = Date.parse(v);
  return Number.isFinite(t) ? new Date(t).toISOString() : null;
};
const numOrNull = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);

export async function POST(request: Request) {
  if (!supabaseConfigured()) return json("not_configured", "ระบบรับข้อมูลยังไม่ได้ตั้งค่า", 503);

  const ip = (request.headers.get("x-forwarded-for") ?? "unknown").split(",")[0].trim();
  if (rateLimited(ip)) return json("error", "ส่งบ่อยเกินไป รอสักครู่แล้วลองใหม่", 429);

  let b: Record<string, unknown>;
  try { b = await request.json(); } catch { return json("error", "ข้อมูลไม่ถูกต้อง", 400); }

  const id = typeof b.id === "string" && UUID.test(b.id) ? b.id : null;
  const zoneId = str(b.zoneId, 80, 1), zoneName = str(b.zoneName, 120, 1), material = str(b.material, 60, 1);
  const note = str(b.note ?? "", 300) ?? null;
  const doneAt = iso(b.doneAt), markedAt = b.markedAt ? iso(b.markedAt) : null;
  const rai = Number(b.rai);
  if (!id || !zoneId || !zoneName || !material || note === null || !doneAt || !Number.isFinite(rai) || rai <= 0 || rai > 10000) {
    return json("error", "ข้อมูลบันทึกไม่ครบหรือไม่ถูกต้อง", 400);
  }
  let lat = numOrNull(b.lat), lon = numOrNull(b.lon);
  if (lat === null || lon === null || lat < PAI_BBOX.south || lat > PAI_BBOX.north || lon < PAI_BBOX.west || lon > PAI_BBOX.east) { lat = null; lon = null; }

  // PM summary: keep only known numeric fields so nothing arbitrary is stored.
  let pm: Record<string, unknown> | null = null;
  if (b.pm && typeof b.pm === "object") {
    const p = b.pm as Record<string, unknown>;
    pm = {
      baseline: numOrNull(p.baseline), peak: numOrNull(p.peak), last: numOrNull(p.last),
      stationName: str(p.stationName, 120) ?? "", stationKm: numOrNull(p.stationKm), confirmed: p.confirmed === true,
      // the server knows whether the station is a TEST station; never let simulated values pass as real
      test: p.test === true || stationMeta().test,
    };
  }

  const base = process.env.SUPABASE_URL!.replace(/\/$/, "");
  const key = process.env.SUPABASE_ANON_KEY!;
  const auth = { apikey: key, Authorization: `Bearer ${key}` };

  let photoPath: string | null = null;
  if (typeof b.photo === "string" && b.photo !== "") {
    const m = /^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/.exec(b.photo);
    if (!m) return json("error", "รูปต้องเป็นไฟล์ JPEG", 400);
    const bytes = Buffer.from(m[1], "base64");
    if (bytes.length > MAX_PHOTO_BYTES || bytes[0] !== 0xff || bytes[1] !== 0xd8) return json("error", "รูปใหญ่เกินไปหรือไม่ใช่ JPEG", 400);
    const path = `${id}.jpg`;
    const up = await fetch(`${base}/storage/v1/object/burn-photos/${path}`, {
      method: "POST", headers: { ...auth, "Content-Type": "image/jpeg" }, body: bytes, cache: "no-store",
    }).catch(() => null);
    // 400/409 with "Duplicate" = this photo was already uploaded by an earlier attempt; fine.
    if (!up || (!up.ok && up.status !== 409 && !(up.status === 400 && /duplicate/i.test(await up.text().catch(() => ""))))) {
      return json("error", "อัปโหลดรูปไม่สำเร็จ ลองส่งใหม่อีกครั้ง", 502);
    }
    photoPath = path;
  }

  const ins = await fetch(`${base}/rest/v1/burn_records`, {
    method: "POST",
    headers: { ...auth, "Content-Type": "application/json", Prefer: "return=minimal" },
    body: JSON.stringify({
      id, zone_id: zoneId, zone_name: zoneName, lat, lon, rai, material,
      marked_at: markedAt, done_at: doneAt, note,
      verdict_at_done: str(b.verdictAtDone, 80), sample: b.sample !== false, pm, photo_path: photoPath,
    }),
    cache: "no-store",
  }).catch(() => null);
  if (!ins) return json("error", "เชื่อมต่อระบบไม่ได้ ลองใหม่อีกครั้ง", 502);
  if (ins.status === 409) return json("ok", "ระบบได้รับรายการนี้ไว้แล้ว", 200); // duplicate id = already received
  if (!ins.ok) return json("error", "บันทึกไม่สำเร็จ ลองใหม่อีกครั้ง", 502);

  // Tell the admins on LINE after the response, so a slow or failed LINE call never fails the record.
  // Only on first receipt (a duplicate returned above), and the record id doubles as LINE's retry key.
  if (lineConfigured()) {
    const p = pm as { peak?: number | null; baseline?: number | null; stationName?: string; test?: boolean } | null;
    const text = [
      "✅ บันทึกเผาเสร็จ",
      `แปลง: ${zoneName}${b.sample !== false ? " (แปลงตัวอย่าง)" : ""}`,
      `ขนาด ${rai} ไร่ · ${material}`,
      `เผาเสร็จ: ${lineTime(doneAt)}`,
      ...(markedAt ? [`กดว่าจะเผา: ${lineTime(markedAt)}`] : []),
      ...(str(b.verdictAtDone, 80) ? [`ผลตอนบันทึก: ${str(b.verdictAtDone, 80)} (เกณฑ์ตัวอย่าง)`] : []),
      ...(p && p.peak != null ? [`ฝุ่น PM2.5 สูงสุดช่วงเผา ${p.peak} µg/m³${p.baseline != null ? ` (ก่อนเผา ${p.baseline})` : ""}${p.stationName ? ` · ${p.stationName}` : ""}${p.test ? " · สถานีทดสอบ ไม่ใช่ค่าจริง" : ""}`] : []),
      ...(note ? [`หมายเหตุ: ${note}`] : []),
      ...(photoPath ? ["มีรูปแนบ (ดูในหน้าผู้ดูแล)"] : []),
      ...(lat !== null && lon !== null ? [`แผนที่: ${mapLink(lat, lon)}`] : []),
      "— BurnWise · ผู้ใช้ไม่ได้ระบุตัวตน",
    ].join("\n");
    after(() => pushLine(text, id));
  }

  return json("ok", "ส่งเข้าระบบแล้ว", 200);
}
