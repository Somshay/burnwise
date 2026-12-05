import { NextResponse } from "next/server";
import { adminJson, anonHeaders, requireAdmin, sbBase } from "@/lib/adminAuth";

const BUCKETS = { burn: "burn-photos", report: "fire-reports" } as const;
const PATH = /^[0-9a-f-]{36}\.jpg$/;

/** Short-lived signed link to a private photo. Needs an admin session; the bucket policy checks it again. */
export async function GET(request: Request) {
  const s = await requireAdmin();
  if (s instanceof NextResponse) return s;
  const sp = new URL(request.url).searchParams;
  const kind = sp.get("kind"), path = sp.get("path") ?? "";
  if ((kind !== "burn" && kind !== "report") || !PATH.test(path)) return adminJson({ status: "error", message: "ข้อมูลไม่ถูกต้อง" }, 400);

  const res = await fetch(`${sbBase()}/storage/v1/object/sign/${BUCKETS[kind]}/${path}`, {
    method: "POST",
    headers: { ...anonHeaders(s.token), "Content-Type": "application/json" },
    body: JSON.stringify({ expiresIn: 300 }),
    cache: "no-store",
  }).catch(() => null);
  if (!res || !res.ok) return adminJson({ status: "error", message: "เปิดรูปไม่สำเร็จ" }, 502);
  const j = (await res.json().catch(() => null)) as { signedURL?: string } | null;
  if (!j?.signedURL) return adminJson({ status: "error", message: "เปิดรูปไม่สำเร็จ" }, 502);
  return adminJson({ status: "ok", url: `${sbBase()}/storage/v1${j.signedURL}` });
}
