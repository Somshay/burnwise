import { adminJson, isAdmin, loginLimited, notConfigured, passwordLogin, sameOrigin, setSessionCookies, supabaseConfigured } from "@/lib/adminAuth";

export async function POST(request: Request) {
  if (!supabaseConfigured()) return notConfigured();
  if (!sameOrigin(request)) return adminJson({ status: "error", message: "คำขอไม่ถูกต้อง" }, 403);
  const ip = (request.headers.get("x-forwarded-for") ?? "unknown").split(",")[0].trim();
  if (loginLimited(ip)) return adminJson({ status: "error", message: "ลองเข้าสู่ระบบบ่อยเกินไป รอสักครู่แล้วลองใหม่" }, 429);

  let b: { email?: unknown; password?: unknown };
  try { b = await request.json(); } catch { return adminJson({ status: "error", message: "ข้อมูลไม่ถูกต้อง" }, 400); }
  const email = typeof b.email === "string" ? b.email.trim().toLowerCase() : "";
  const password = typeof b.password === "string" ? b.password : "";
  if (!email || email.length > 254 || !password || password.length > 200) {
    return adminJson({ status: "error", message: "กรุณากรอกอีเมลและรหัสผ่าน" }, 400);
  }

  const t = await passwordLogin(email, password);
  if (!t) return adminJson({ status: "error", message: "อีเมลหรือรหัสผ่านไม่ถูกต้อง" }, 401);
  // A valid Supabase account that is not on the admin list gets no session at all.
  if (!(await isAdmin(t.access_token))) return adminJson({ status: "error", message: "บัญชีนี้ไม่มีสิทธิ์แอดมิน" }, 403);
  await setSessionCookies(t);
  return adminJson({ status: "ok", email });
}
