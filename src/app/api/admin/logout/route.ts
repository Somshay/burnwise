import { adminJson, clearSessionCookies, sameOrigin } from "@/lib/adminAuth";

export async function POST(request: Request) {
  if (!sameOrigin(request)) return adminJson({ status: "error", message: "คำขอไม่ถูกต้อง" }, 403);
  await clearSessionCookies();
  return adminJson({ status: "ok" });
}
