import { adminJson, getSession, isAdmin, notConfigured, supabaseConfigured } from "@/lib/adminAuth";

export async function GET() {
  if (!supabaseConfigured()) return notConfigured();
  const s = await getSession();
  if (!s) return adminJson({ status: "ok", signedIn: false });
  return adminJson({ status: "ok", signedIn: true, email: s.email, isAdmin: await isAdmin(s.token) });
}
