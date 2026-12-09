import { NextResponse } from "next/server";
import { ZONES, ZONES_ARE_SAMPLE } from "@/lib/zones";
import { VERDICT_TEXT } from "@/lib/evaluate";
import { lineConfigured, lineTime, mapLink, pushLine } from "@/lib/sources/line";

/**
 * "ฉันจะเผาบริเวณนี้" / "ยกเลิก" -> LINE message to the BurnWise admins. Nothing is stored.
 * The plot's name, size and position come from the server's own zone list, never from the request,
 * so a caller cannot put arbitrary text in front of the admins (except the verdict, checked against a fixed list).
 */
const RATE = { max: 10, windowMs: 10 * 60_000 };
const hits = new Map<string, number[]>(); // best-effort per server instance
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const VERDICTS = new Set(Object.values(VERDICT_TEXT));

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

/** Lets the app say truthfully whether marking a plot notifies anyone. */
export async function GET() {
  return NextResponse.json({ status: "ok", data: { line: lineConfigured() } }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: Request) {
  if (!lineConfigured()) return json("not_configured", "ยังไม่ได้ตั้งค่าการแจ้งเตือนทาง LINE", 503);

  const ip = (request.headers.get("x-forwarded-for") ?? "unknown").split(",")[0].trim();
  if (rateLimited(ip)) return json("error", "ส่งบ่อยเกินไป รอสักครู่แล้วลองใหม่", 429);

  let b: Record<string, unknown>;
  try { b = await request.json(); } catch { return json("error", "ข้อมูลไม่ถูกต้อง", 400); }

  const event = b.event === "mark" || b.event === "cancel" ? b.event : null;
  const key = typeof b.key === "string" && UUID.test(b.key) ? b.key : null;
  const zone = ZONES.find((z) => z.id === b.zoneId);
  const at = typeof b.at === "string" && Number.isFinite(Date.parse(b.at)) ? new Date(b.at).toISOString() : null;
  if (!event || !key || !zone || !at || Math.abs(Date.now() - Date.parse(at)) > 24 * 3600_000) return json("error", "ข้อมูลไม่ถูกต้อง", 400);
  const verdict = typeof b.verdict === "string" && VERDICTS.has(b.verdict) ? b.verdict : null;

  const text = [
    event === "mark" ? "🔥 มีผู้ใช้กด “ฉันจะเผาบริเวณนี้”" : "↩️ ผู้ใช้ยกเลิก ไม่เผาแล้ว",
    `แปลง: ${zone.name}${ZONES_ARE_SAMPLE ? " (แปลงตัวอย่าง)" : ""}`,
    `ขนาด ${zone.rai} ไร่ · ${zone.material}`,
    `เวลา: ${lineTime(at)}`,
    ...(event === "mark" && verdict ? [`ผลตอนกด: ${verdict} (เกณฑ์ตัวอย่าง)`] : []),
    `แผนที่: ${mapLink(zone.lat, zone.lon)}`,
    "— BurnWise · ไม่ใช่คำขออนุญาตเผา ผู้ใช้ไม่ได้ระบุตัวตน",
  ].join("\n");

  const ok = await pushLine(text, key);
  return ok ? json("ok", "แจ้งทีมผู้ดูแลทาง LINE แล้ว", 200) : json("error", "แจ้งทาง LINE ไม่สำเร็จ", 502);
}
