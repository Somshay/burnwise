import "server-only";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { supabaseConfigured } from "./sources/stationSupabase";

/**
 * Admin sign-in through Supabase Auth (email + password), using the PUBLIC anon key only.
 * The user's own access token is kept in httpOnly cookies and sent to Supabase, so the DATABASE decides
 * what an admin may read or change (see supabase/admin.sql). There is no service_role key anywhere.
 */
const AT = "bw_at";
const RT = "bw_rt";
const REFRESH_DAYS = 7;

export const sbBase = () => process.env.SUPABASE_URL!.replace(/\/$/, "");
const anonKey = () => process.env.SUPABASE_ANON_KEY!;
export const anonHeaders = (token?: string) => ({ apikey: anonKey(), Authorization: `Bearer ${token ?? anonKey()}` });

export type Session = { token: string; email: string };
type Tokens = { access_token: string; refresh_token: string; expires_in: number };

export const adminJson = (body: Record<string, unknown>, status = 200) =>
  NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });

export const notConfigured = () => adminJson({ status: "not_configured", message: "ระบบยังไม่ได้ตั้งค่า" }, 503);
export { supabaseConfigured };

/** Cookies are SameSite=Strict; for changes we also require the request to come from this site. */
export function sameOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  return origin !== null && origin === new URL(request.url).origin;
}

export async function setSessionCookies(t: Tokens) {
  const jar = await cookies();
  const base = { httpOnly: true, sameSite: "strict" as const, secure: process.env.NODE_ENV === "production", path: "/" };
  jar.set(AT, t.access_token, { ...base, maxAge: Math.max(60, t.expires_in) });
  jar.set(RT, t.refresh_token, { ...base, maxAge: REFRESH_DAYS * 86400 });
}

export async function clearSessionCookies() {
  const jar = await cookies();
  jar.delete(AT);
  jar.delete(RT);
}

export async function passwordLogin(email: string, password: string): Promise<Tokens | null> {
  const res = await fetch(`${sbBase()}/auth/v1/token?grant_type=password`, {
    method: "POST",
    headers: { apikey: anonKey(), "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
    cache: "no-store",
  }).catch(() => null);
  if (!res || !res.ok) return null;
  const t = (await res.json().catch(() => null)) as Partial<Tokens> | null;
  return t?.access_token && t.refresh_token && t.expires_in ? (t as Tokens) : null;
}

async function userEmail(token: string): Promise<string | null> {
  const res = await fetch(`${sbBase()}/auth/v1/user`, { headers: anonHeaders(token), cache: "no-store" }).catch(() => null);
  if (!res || !res.ok) return null;
  const u = (await res.json().catch(() => null)) as { email?: string } | null;
  return typeof u?.email === "string" ? u.email.toLowerCase() : null;
}

/** Valid session from the cookies (refreshing the access token when it has expired), or null. */
export async function getSession(): Promise<Session | null> {
  const jar = await cookies();
  const at = jar.get(AT)?.value;
  if (at) {
    const email = await userEmail(at);
    if (email) return { token: at, email };
  }
  const rt = jar.get(RT)?.value;
  if (!rt) return null;
  const res = await fetch(`${sbBase()}/auth/v1/token?grant_type=refresh_token`, {
    method: "POST",
    headers: { apikey: anonKey(), "Content-Type": "application/json" },
    body: JSON.stringify({ refresh_token: rt }),
    cache: "no-store",
  }).catch(() => null);
  if (!res || !res.ok) return null;
  const t = (await res.json().catch(() => null)) as Partial<Tokens> | null;
  if (!t?.access_token || !t.refresh_token || !t.expires_in) return null;
  await setSessionCookies(t as Tokens);
  const email = await userEmail(t.access_token);
  return email ? { token: t.access_token, email } : null;
}

export async function isAdmin(token: string): Promise<boolean> {
  const res = await fetch(`${sbBase()}/rest/v1/rpc/is_admin`, {
    method: "POST",
    headers: { ...anonHeaders(token), "Content-Type": "application/json" },
    body: "{}",
    cache: "no-store",
  }).catch(() => null);
  return !!res && res.ok && (await res.json().catch(() => false)) === true;
}

/** For admin data routes: the signed-in admin, or the error response to return. */
export async function requireAdmin(): Promise<Session | NextResponse> {
  if (!supabaseConfigured()) return notConfigured();
  const s = await getSession();
  if (!s) return adminJson({ status: "error", message: "กรุณาเข้าสู่ระบบ" }, 401);
  if (!(await isAdmin(s.token))) return adminJson({ status: "error", message: "บัญชีนี้ไม่มีสิทธิ์แอดมิน" }, 403);
  return s;
}

// Best-effort limit on sign-in attempts per server instance (Supabase applies its own limits too).
const attempts = new Map<string, number[]>();
export function loginLimited(ip: string): boolean {
  const now = Date.now();
  const recent = (attempts.get(ip) ?? []).filter((t) => now - t < 10 * 60_000);
  if (recent.length >= 10) { attempts.set(ip, recent); return true; }
  recent.push(now);
  attempts.set(ip, recent);
  if (attempts.size > 2000) attempts.clear();
  return false;
}
